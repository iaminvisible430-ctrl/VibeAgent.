import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert';
import { normalizeIncomingMessage, shouldProcessMessage } from '../src/whatsapp/messages.js';
import { checkSensitiveEscalation } from '../src/ai/generate.js';
import { MessageDeduplicator, RateLimiter } from '../src/security/validator.js';
import { loadPersona } from '../src/persona/loader.js';

describe('WhatsApp AI Persona Integration Suite', () => {
  let persona: ReturnType<typeof loadPersona>;
  let deduplicator: MessageDeduplicator;
  let rateLimiter: RateLimiter;

  beforeEach(() => {
    persona = loadPersona();
    deduplicator = new MessageDeduplicator(500, 60);
    rateLimiter = new RateLimiter();
  });

  test('normalizes raw Baileys WhatsApp message structure', () => {
    const raw = {
      key: {
        id: 'BAILEYS_MSG_12345',
        remoteJid: '15551234567@s.whatsapp.net',
        fromMe: false,
      },
      pushName: 'Jordan Smith',
      message: {
        conversation: 'Are you free for coffee tomorrow at 2pm?',
      },
      messageTimestamp: 1730000000,
    };

    const norm = normalizeIncomingMessage(raw);
    assert.ok(norm);
    assert.strictEqual(norm.id, 'BAILEYS_MSG_12345');
    assert.strictEqual(norm.senderName, 'Jordan Smith');
    assert.strictEqual(norm.text, 'Are you free for coffee tomorrow at 2pm?');
    assert.strictEqual(norm.isGroup, false);
    assert.strictEqual(norm.isFromMe, false);
  });

  test('drops group messages when configured to ignore groups', () => {
    const rawGroup = {
      key: {
        id: 'GROUP_MSG_999',
        remoteJid: '12036302918273645@g.us',
        fromMe: false,
      },
      pushName: 'Chatter',
      message: { conversation: 'Hello everyone in group' },
    };

    const norm = normalizeIncomingMessage(rawGroup)!;
    const filter = shouldProcessMessage(norm, {
      ignoreGroups: true,
      autoReplyEnabled: true,
      emergencyStop: false,
    });

    assert.strictEqual(filter.process, false);
    assert.ok(filter.dropReason?.includes('Group chat'));
  });

  test('drops messages authored by bot itself', () => {
    const selfMsg = {
      key: {
        id: 'SELF_MSG_001',
        remoteJid: '15551234567@s.whatsapp.net',
        fromMe: true,
      },
      message: { conversation: 'I sent this myself' },
    };

    const norm = normalizeIncomingMessage(selfMsg)!;
    const filter = shouldProcessMessage(norm, {
      ignoreGroups: true,
      autoReplyEnabled: true,
      emergencyStop: false,
    });

    assert.strictEqual(filter.process, false);
    assert.ok(filter.dropReason?.includes('from owner/bot'));
  });

  test('end-to-end: validates inbound chat, runs escalation check, and enforces cooldown', () => {
    // 1. Incoming message
    const rawMsg = {
      key: {
        id: 'INBOUND_TEST_01',
        remoteJid: '15559876543@s.whatsapp.net',
        fromMe: false,
      },
      pushName: 'Sam Friend',
      message: { conversation: 'Hey Alex, do you like hiking?' },
      messageTimestamp: 1730000100,
    };

    const norm = normalizeIncomingMessage(rawMsg)!;
    assert.strictEqual(deduplicator.isUnique(norm.id), true);

    const rateCheck = rateLimiter.checkLimit(norm.remoteJid, {
      perMinutePerContact: 5,
      globalPerMinute: 20,
      cooldownSeconds: 60,
      maxStreak: 3,
    });
    assert.strictEqual(rateCheck.allowed, true);

    // AI escalation check
    const escalation = checkSensitiveEscalation(norm.text, persona);
    assert.strictEqual(escalation.shouldEscalate, false);

    // Record reply
    rateLimiter.recordReply(norm.remoteJid);

    // Immediate repeat message should be held in cooldown
    const secondCheck = rateLimiter.checkLimit(norm.remoteJid, {
      perMinutePerContact: 5,
      globalPerMinute: 20,
      cooldownSeconds: 60,
      maxStreak: 3,
    });
    assert.strictEqual(secondCheck.allowed, false);
    assert.ok(secondCheck.reason?.includes('cooldown'));
  });

  test('held conversation appends emergency follow-up and clears cleanly on owner action', async () => {
    const { agentStore } = await import('../src/dashboard/store.js');
    const jid = 'test_hold_contact_999@s.whatsapp.net';
    const holdId = `test_hold_${Date.now()}`;
    const prevLogs = [...agentStore.logs];

    agentStore.recordActivityMessage({
      id: holdId,
      direction: 'held',
      holdCategory: 'financial',
      senderName: 'Test Contact',
      senderPhone: '999000',
      remoteJid: jid,
      chatType: 'direct',
      groupName: '',
      body: 'আমাকে ২০০০ টাকা ধার দাও',
      suggestedReply: 'Held for review',
      status: 'held',
      reason: 'Money/financial request auto-held',
      timestamp: Date.now(),
    });

    const active = agentStore.getActiveHoldForJid(jid);
    assert.ok(active);
    assert.strictEqual(active.id, holdId);

    const updated = agentStore.appendToHeldConversation(
      holdId,
      'Urgent help please!',
      'Still held on priority emergency review.',
      true
    );
    assert.ok(updated);
    assert.strictEqual(updated.holdCategory, 'emergency');
    assert.ok(updated.body.includes('[Follow-up]: Urgent help please!'));

    agentStore.updateActivityMessageStatus(holdId, { direction: 'held', status: 'logged' });
    const afterClear = agentStore.getActiveHoldForJid(jid);
    assert.strictEqual(afterClear, null);

    // Cleanup synthetic test record from singleton disk ledger
    const idx = agentStore.activityMessages.findIndex((m) => m.id === holdId);
    if (idx >= 0) {
      agentStore.activityMessages.splice(idx, 1);
    }
    agentStore.logs = prevLogs;
    agentStore.persistNow();
  });

  test('pausing automation with scheduled turn-on holds incoming messages without replying and resumes cleanly', async () => {
    const { agentStore } = await import('../src/dashboard/store.js');
    const { processIncomingMessage } = await import('../src/dashboard/routes.js');

    const prevEnabled = agentStore.isAutoReplyEnabled;
    const prevStop = agentStore.isEmergencyStop;
    const prevReceiveOnly = agentStore.isReceiveOnlyMode;
    const prevResumeAt = agentStore.autoResumeAt;
    const prevLogs = [...agentStore.logs];

    const testMsgId = `PAUSE_TEST_${Date.now()}`;
    const jid = 'test_pause_999@s.whatsapp.net';

    try {
      const paused = agentStore.setAutomationState({
        enabled: false,
        receiveOnly: false,
        resumeAfterMinutes: 15,
      });
      assert.strictEqual(paused.isAutoReplyEnabled, false);
      assert.ok(paused.autoResumeAt && paused.autoResumeAt > Date.now());

      const outcome = await processIncomingMessage({
        key: { id: testMsgId, remoteJid: jid, fromMe: false },
        pushName: 'Pause Tester',
        message: { conversation: 'Hello, are you available?' },
        messageTimestamp: Math.floor(Date.now() / 1000),
      });

      assert.strictEqual(outcome.processed, false);
      assert.strictEqual(outcome.actionTaken, 'paused_queued_for_manual');
      assert.strictEqual(outcome.replyText, undefined);

      const held = agentStore.getActiveHoldForJid(jid);
      assert.ok(held);
      assert.strictEqual(held.body, 'Hello, are you available?');

      const resumed = agentStore.setAutomationState({ enabled: true });
      assert.strictEqual(resumed.isAutoReplyEnabled, true);
      assert.strictEqual(resumed.autoResumeAt, null);
    } finally {
      // Cleanup synthetic test messages and restore previous automation state
      agentStore.activityMessages = agentStore.activityMessages.filter(
        (m) => !m.id.includes(testMsgId)
      );
      agentStore.contacts.delete(jid);
      agentStore.conversationHistory.delete(jid);
      agentStore.logs = prevLogs;
      agentStore.setAutomationState({
        enabled: prevEnabled,
        emergencyStop: prevStop,
        receiveOnly: prevReceiveOnly,
        autoResumeAt: prevResumeAt,
      });
      agentStore.persistNow();
    }
  });
});

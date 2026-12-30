import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  extractWorkflowEntrySummary,
  findMatchingWorkflows,
  type CustomWorkflow,
} from '../src/workflows/engine.js';
import { normalizeIncomingMessage } from '../src/whatsapp/messages.js';

describe('Custom Workflows & #Homework Bot Suite', () => {
  const sampleWorkflow: CustomWorkflow = {
    id: 'wf_hw_unit',
    name: 'Homework Tracker Bot',
    description: 'Silent #Homework watcher for selected group',
    enabled: true,
    pattern: 'homework',
    audience: 'private_owner',
    replyMode: 'silent',
    targetMode: 'selected_chats',
    selectedChats: [
      {
        jid: '1203630111223344@g.us',
        name: 'CS Batch 2026',
        isGroup: true,
      },
    ],
    triggerMode: 'hashtags',
    triggerTags: ['#Homework'],
    instructionPrompt: 'Extract subject, date, time, info, and full summary for #Homework posts.',
    captureOwnMessages: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  test('matches #Homework case-insensitively on selected WhatsApp group JID or resolved group name', () => {
    const rawGroupMsg = {
      key: {
        id: 'HW_MATCH_1',
        remoteJid: '1203630111223344@g.us',
        fromMe: false,
      },
      pushName: 'Class Rep',
      message: {
        conversation: '#homework Subject: Mathematics — Solve exercise 3.4 problems 1 to 10 due Friday',
      },
      messageTimestamp: 1730000000,
    };

    const norm = normalizeIncomingMessage(rawGroupMsg)!;
    const matches = findMatchingWorkflows([sampleWorkflow], norm, 'CS Batch 2026');
    assert.strictEqual(matches.length, 1);
    assert.strictEqual(matches[0].triggerMatched, '#Homework');

    // Matches by group name even if JID suffix differs
    const byNameNorm = {
      ...norm,
      remoteJid: '1203630999999999@g.us',
    };
    const byNameMatches = findMatchingWorkflows([sampleWorkflow], byNameNorm, 'CS Batch 2026');
    assert.strictEqual(byNameMatches.length, 1);
  });

  test('ignores messages from unselected groups or without matching trigger', () => {
    const otherGroup = normalizeIncomingMessage({
      key: { id: 'HW_OTHER_GRP', remoteJid: '1203639998887776@g.us', fromMe: false },
      pushName: 'Friend',
      message: { conversation: '#Homework Math page 10' },
    })!;
    assert.strictEqual(findMatchingWorkflows([sampleWorkflow], otherGroup, 'Random Chat').length, 0);

    const noTrigger = normalizeIncomingMessage({
      key: { id: 'HW_NO_TRIG', remoteJid: '1203630111223344@g.us', fromMe: false },
      pushName: 'Friend',
      message: { conversation: 'Good morning everyone, class starts at 9!' },
    })!;
    assert.strictEqual(findMatchingWorkflows([sampleWorkflow], noTrigger, 'CS Batch 2026').length, 0);
  });

  test('extracts Group, Date, Time, Subject, Info, and Full Summary silently', async () => {
    const norm = normalizeIncomingMessage({
      key: { id: 'HW_EXTRACT_1', remoteJid: '1203630111223344@g.us', fromMe: false },
      pushName: 'Teacher',
      message: {
        conversation:
          '#Homework Subject: Physics — Complete Chapter 4 motion problems 1-8 and bring lab notebook due tomorrow.',
      },
      messageTimestamp: 1730000500,
    })!;

    const result = await extractWorkflowEntrySummary({
      workflow: sampleWorkflow,
      norm,
      groupName: 'CS Batch 2026',
      triggerMatched: '#Homework',
    });

    assert.strictEqual(result.replyText, undefined);
    assert.strictEqual(result.entryData.groupName, 'CS Batch 2026');
    assert.strictEqual(result.entryData.subject, 'Physics');
    assert.ok(result.entryData.date.length > 0);
    assert.ok(result.entryData.time.length > 0);
    assert.ok(result.entryData.dueDate.toLowerCase().includes('tomorrow'));
    assert.ok(result.entryData.info.includes('Chapter 4'));
    assert.ok(result.entryData.fullSummary.includes('CS Batch 2026'));
  });

  test('processIncomingMessage captures silent #Homework workflow even when auto-reply is paused and without sending any WhatsApp reply', async () => {
    const { agentStore } = await import('../src/dashboard/store.js');
    const { processIncomingMessage } = await import('../src/dashboard/routes.js');

    const prevEnabled = agentStore.isAutoReplyEnabled;
    const prevStop = agentStore.isEmergencyStop;
    const prevResumeAt = agentStore.autoResumeAt;
    const prevLogs = [...agentStore.logs];
    const prevEntries = [...agentStore.workflowEntries];

    const testGroupJid = `1203630999888${Math.floor(Math.random() * 900 + 100)}@g.us`;
    const testMsgId = `WF_E2E_MSG_${Date.now()}`;
    const testWorkflowId = `wf_e2e_${Date.now()}`;

    agentStore.directory.set(testGroupJid, {
      jid: testGroupJid,
      name: 'Science Class 10',
      phone: testGroupJid.replace('@g.us', ''),
      isGroup: true,
      participantCount: 32,
      lastUpdated: Date.now(),
    });

    agentStore.upsertWorkflow({
      id: testWorkflowId,
      name: 'Science Homework Watcher',
      description: 'Private homework tracker',
      enabled: true,
      pattern: 'homework',
      audience: 'private_owner',
      replyMode: 'silent',
      targetMode: 'selected_chats',
      selectedChats: [{ jid: testGroupJid, name: 'Science Class 10', isGroup: true }],
      triggerMode: 'hashtags',
      triggerTags: ['#Homework'],
      instructionPrompt: 'Summarize science homework silently.',
      captureOwnMessages: false,
    });

    try {
      // Pause normal auto-replies to verify private silent workflow capture still works
      agentStore.setAutomationState({ enabled: false });

      const outcome = await processIncomingMessage({
        key: { id: testMsgId, remoteJid: testGroupJid, fromMe: false },
        pushName: 'Class Monitor',
        message: {
          conversation:
            '#Homework Chemistry: Memorize periodic table groups 1-18 and complete worksheet 2 by Monday.',
        },
        messageTimestamp: Math.floor(Date.now() / 1000),
      });

      assert.strictEqual(outcome.processed, true);
      assert.strictEqual(outcome.actionTaken, 'workflow_captured_silent');
      assert.strictEqual(outcome.replyText, undefined);

      const captured = agentStore.workflowEntries.find((e) => e.workflowId === testWorkflowId);
      assert.ok(captured, 'Captured workflow entry should exist in agentStore');
      assert.strictEqual(captured.groupName, 'Science Class 10');
      assert.ok(captured.subject.toLowerCase().includes('chemistry'));
      assert.ok(captured.date.length > 0);
      assert.ok(captured.time.length > 0);
      assert.ok(captured.fullSummary.includes('Science Class 10'));
    } finally {
      agentStore.deleteWorkflow(testWorkflowId);
      agentStore.workflowEntries = prevEntries.filter(
        (e) => e.workflowId !== testWorkflowId && !e.id.includes(testMsgId)
      );
      agentStore.activityMessages = agentStore.activityMessages.filter(
        (m) => !m.id.includes(testMsgId)
      );
      agentStore.logs = prevLogs;
      agentStore.directory.delete(testGroupJid);
      agentStore.contacts.delete(testGroupJid);
      agentStore.conversationHistory.delete(testGroupJid);
      agentStore.setAutomationState({
        enabled: prevEnabled,
        emergencyStop: prevStop,
        autoResumeAt: prevResumeAt,
      });
      agentStore.persistNow();
    }
  });

  test('+8801938463001 bot: pre-configured workflows, Receive & Save Only mode, Save Notes capture, and #LatestHomework reply', async () => {
    const { agentStore } = await import('../src/dashboard/store.js');
    const { processIncomingMessage } = await import('../src/dashboard/routes.js');
    const { DEFAULT_8801938463001_WORKFLOWS, findWorkflowQueryMatches } = await import(
      '../src/workflows/engine.js'
    );

    const prevEnabled = agentStore.isAutoReplyEnabled;
    const prevStop = agentStore.isEmergencyStop;
    const prevReceiveOnly = agentStore.isReceiveOnlyMode;
    const prevResumeAt = agentStore.autoResumeAt;
    const prevLogs = [...agentStore.logs];
    const hadPresetBefore = agentStore.workflows.some((w) => w.id === 'wf_hw_8801938463001');

    // Gated by default until user adds/activates an account on +8801938463001
    agentStore.syncHomeworkBot880AccountState(false);
    assert.strictEqual(
      agentStore.workflows.some((w) => w.id === 'wf_hw_8801938463001'),
      false,
      'Expected Homework Bot workflow to stay hidden when no +8801938463001 account is active'
    );

    // Adding/selecting an account on +8801938463001 activates Homework Bot + Receive-Only mode
    agentStore.syncHomeworkBot880AccountState(true);

    const hwWf = agentStore.workflows.find((w) => w.id === 'wf_hw_8801938463001');
    const notesWf = agentStore.workflows.find((w) => w.id === 'wf_notes_8801938463001');
    assert.ok(hwWf, 'Expected default wf_hw_8801938463001 workflow to activate on +8801938463001');
    assert.ok(notesWf, 'Expected default wf_notes_8801938463001 workflow to activate on +8801938463001');
    assert.strictEqual(DEFAULT_8801938463001_WORKFLOWS.length, 2);

    const testGroupJid = `1203630777666${Math.floor(Math.random() * 900 + 100)}@g.us`;
    const suffix = Date.now();
    const generalMsgId = `BOT880_GEN_${suffix}`;
    const hwMsgId = `BOT880_HW_${suffix}`;
    const noteMsgId = `BOT880_NOTE_${suffix}`;
    const latestQueryMsgId = `BOT880_LATEST_${suffix}`;

    agentStore.directory.set(testGroupJid, {
      jid: testGroupJid,
      name: 'HSC Science 2026',
      phone: testGroupJid.replace('@g.us', ''),
      isGroup: true,
      participantCount: 40,
      lastUpdated: Date.now(),
    });

    try {
      agentStore.setAutomationState({ enabled: true, receiveOnly: true });

      // 1. Regular message -> saved silently with ZERO reply
      const genOutcome = await processIncomingMessage({
        key: { id: generalMsgId, remoteJid: testGroupJid, fromMe: false },
        pushName: 'Rafi',
        message: { conversation: 'Class notes will be uploaded tonight.' },
        messageTimestamp: Math.floor(Date.now() / 1000),
      });
      assert.strictEqual(genOutcome.processed, true);
      assert.strictEqual(genOutcome.actionTaken, 'receive_only_saved');
      assert.strictEqual(genOutcome.replyText, undefined);

      // 2. #Homework -> saved silently without replying
      const hwOutcome = await processIncomingMessage({
        key: { id: hwMsgId, remoteJid: testGroupJid, fromMe: false },
        pushName: 'Nadia',
        message: {
          conversation:
            '#Homework Subject: Physics — Solve Vector Mechanics chapter 2 questions 1 to 15 due Tomorrow.',
        },
        messageTimestamp: Math.floor(Date.now() / 1000) + 1,
      });
      assert.strictEqual(hwOutcome.processed, true);
      assert.strictEqual(hwOutcome.actionTaken, 'workflow_captured_silent');
      assert.strictEqual(hwOutcome.replyText, undefined);

      // 3. Save notes -> saved to workflowEntries AND savedNotes with ZERO reply
      const noteOutcome = await processIncomingMessage({
        key: { id: noteMsgId, remoteJid: '8801711002233@s.whatsapp.net', fromMe: false },
        pushName: 'Self Note',
        message: {
          conversation: 'Save notes: Physics extra class moved to Room 402 at 3 PM Friday.',
        },
        messageTimestamp: Math.floor(Date.now() / 1000) + 2,
      });
      assert.strictEqual(noteOutcome.processed, true);
      assert.strictEqual(noteOutcome.actionTaken, 'workflow_captured_silent');
      assert.strictEqual(noteOutcome.replyText, undefined);

      const savedNote = agentStore.savedNotes.find((n) => n.id.includes(String(suffix)));
      assert.ok(savedNote, 'Expected Save notes message to create a website-visible note');
      assert.strictEqual(savedNote.source, 'whatsapp');
      assert.ok(savedNote.content.includes('Room 402'));

      // 4. #LatestHomework -> replies immediately with latest saved homework info
      const queryMatches = findWorkflowQueryMatches(
        agentStore.workflows,
        normalizeIncomingMessage({
          key: { id: latestQueryMsgId, remoteJid: testGroupJid, fromMe: false },
          pushName: 'Tanvir',
          message: { conversation: '#LatestHomework' },
        })!,
        'HSC Science 2026'
      );
      assert.strictEqual(queryMatches.length, 1);

      const latestOutcome = await processIncomingMessage({
        key: { id: latestQueryMsgId, remoteJid: testGroupJid, fromMe: false },
        pushName: 'Tanvir',
        message: { conversation: '#LatestHomework' },
        messageTimestamp: Math.floor(Date.now() / 1000) + 3,
      });
      assert.strictEqual(latestOutcome.processed, true);
      assert.strictEqual(latestOutcome.actionTaken, 'workflow_latest_replied');
      assert.ok(latestOutcome.replyText?.includes('*Latest Homework*'));
      assert.ok(latestOutcome.replyText?.includes('Physics'));
      assert.ok(latestOutcome.replyText?.includes('HSC Science 2026'));
    } finally {
      const cleanupIds = [generalMsgId, hwMsgId, noteMsgId, latestQueryMsgId];
      agentStore.workflowEntries = agentStore.workflowEntries.filter(
        (e) => !cleanupIds.some((id) => e.id.includes(id))
      );
      agentStore.savedNotes = agentStore.savedNotes.filter(
        (n) => !n.id.includes(String(suffix))
      );
      agentStore.activityMessages = agentStore.activityMessages.filter(
        (m) => !cleanupIds.some((id) => m.id.includes(id))
      );
      agentStore.directory.delete(testGroupJid);
      agentStore.contacts.delete(testGroupJid);
      agentStore.contacts.delete('8801711002233@s.whatsapp.net');
      agentStore.conversationHistory.delete(testGroupJid);
      agentStore.conversationHistory.delete('8801711002233@s.whatsapp.net');
      agentStore.logs = prevLogs;
      agentStore.setAutomationState({
        enabled: prevEnabled,
        emergencyStop: prevStop,
        receiveOnly: prevReceiveOnly,
        autoResumeAt: prevResumeAt,
      });
      agentStore.syncHomeworkBot880AccountState(hadPresetBefore);
      agentStore.persistNow();
    }
  });
});

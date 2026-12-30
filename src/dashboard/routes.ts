import { Router, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { agentStore } from './store.js';
import { normalizeIncomingMessage, shouldProcessMessage } from '../whatsapp/messages.js';
import {
  buildHeldConversationReply,
  checkSensitiveEscalation,
  generatePersonaResponse,
} from '../ai/generate.js';
import { validatePersonaYamlString, savePersona, saveAppConfig } from '../persona/loader.js';
import { redactPhone, redactJid, redactText } from '../security/redactor.js';
import { detectGreetingIntent } from '../greetings/detector.js';
import { getGreetingResponse } from '../greetings/responses.js';
import { detectIdentityIntent } from '../identity/detector.js';
import { getIdentityResponse } from '../identity/identity-response.js';
import { imageRegistry } from '../media/image-registry.js';
import { groupManager } from '../groups/manager.js';
import { userProfilesManager } from '../persona/profiles.js';
import {
  buildLatestHomeworkReply,
  extractWorkflowEntrySummary,
  findMatchingWorkflows,
  findWorkflowQueryMatches,
  HOMEWORK_BOT_DIGITS_880,
  WORKFLOW_PATTERN_TEMPLATES,
  type WorkflowEntry,
  type WorkflowEntryStatus,
} from '../workflows/engine.js';
import {
  ALLOWED_GEMINI_MODEL_IDS,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GROQ_MODEL,
  DEFAULT_GROQ_VISION_MODEL,
  DEPRECATED_GEMINI_MODELS,
  GEMINI_MODELS,
  GROQ_MODELS,
  type AIProviderType,
} from '../ai/provider.js';

import { mcpDashboardRouter } from '../mcp/server.js';

export const dashboardRouter = Router();
dashboardRouter.use('/mcp', mcpDashboardRouter);

/**
 * Shared message pipeline processor for live Baileys WhatsApp messages.
 */
export async function processIncomingMessage(
  rawMsg: any,
  source = 'live'
): Promise<{
  processed: boolean;
  replyText?: string;
  actionTaken: string;
  reason?: string;
  details?: any;
}> {
  const norm = normalizeIncomingMessage(rawMsg);
  if (!norm) {
    agentStore.log('whatsapp', 'warn', 'Ignored malformed or empty incoming message.');
    return { processed: false, actionTaken: 'dropped', reason: 'Malformed message' };
  }

  const contact = agentStore.getOrCreateContact(norm.remoteJid, norm.senderName);
  contact.messageCount++;
  const resolvedGroupName = norm.isGroup ? agentStore.resolveGroupName(norm.remoteJid) : '';
  const trimmedIncoming = (norm.text || '').trim();
  const isOwnBotQueryLoop =
    norm.isFromMe &&
    (trimmedIncoming.startsWith('*Latest Homework*') ||
      trimmedIncoming.startsWith('No homework has been saved yet.'));

  // 0a. Workflow Query Responder (e.g. #LatestHomework replies with latest saved homework info)
  const queryMatches =
    !agentStore.isEmergencyStop && !isOwnBotQueryLoop
      ? findWorkflowQueryMatches(agentStore.workflows, norm, resolvedGroupName)
      : [];

  if (queryMatches.length > 0) {
    if (!agentStore.deduplicator.isUnique(norm.id)) {
      return { processed: false, actionTaken: 'dedup_dropped', reason: 'Duplicate message ID' };
    }

    const replyText = buildLatestHomeworkReply(
      agentStore.workflowEntries,
      norm.text,
      norm,
      resolvedGroupName
    );
    const safeQueryKey = (norm.id || `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`).replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );

    let delivered = false;
    try {
      if (agentStore.client.status === 'connected') {
        await agentStore.client.sendMessage(norm.remoteJid, replyText);
        delivered = true;
        agentStore.rateLimiter.recordReply(norm.remoteJid);
      }
    } catch (err: any) {
      agentStore.log('whatsapp', 'error', `Failed to send #LatestHomework reply: ${redactText(err.message)}`);
    }

    agentStore.recordConversation(norm.remoteJid, {
      role: 'user',
      content: norm.text,
      timestamp: norm.timestamp,
      senderName: norm.senderName,
    });
    agentStore.recordConversation(norm.remoteJid, {
      role: 'assistant',
      content: replyText,
      timestamp: Date.now(),
    });

    agentStore.recordActivityMessage({
      id: `msg_${safeQueryKey}_recv`,
      direction: 'received',
      senderName: contact.name,
      senderPhone: contact.phone,
      remoteJid: norm.remoteJid,
      chatType: norm.isGroup ? 'group' : 'direct',
      groupName: resolvedGroupName,
      body: norm.text,
      suggestedReply: '',
      status: 'logged',
      reason: `Workflow query triggered (${queryMatches[0].triggerMatched})`,
      timestamp: norm.timestamp,
    });

    agentStore.recordActivityMessage({
      id: `msg_${safeQueryKey}_sent`,
      direction: 'sent',
      senderName: contact.name,
      senderPhone: contact.phone,
      remoteJid: norm.remoteJid,
      chatType: norm.isGroup ? 'group' : 'direct',
      groupName: resolvedGroupName,
      body: norm.text,
      suggestedReply: replyText,
      status: delivered ? 'delivered' : 'logged',
      reason: `Replied with latest info (${queryMatches[0].workflow.name})`,
      timestamp: Date.now(),
    });

    agentStore.log(
      'persona',
      'info',
      `WORKFLOW_QUERY_REPLIED [${queryMatches[0].triggerMatched}]: Replied to ${contact.name} (${resolvedGroupName || 'direct'}) with latest homework info.`
    );

    return {
      processed: true,
      replyText,
      actionTaken: 'workflow_latest_replied',
      details: {
        queryTrigger: queryMatches[0].triggerMatched,
        workflowId: queryMatches[0].workflow.id,
      },
    };
  }

  // Match active Custom Workflows (e.g. #Homework tracker, Save notes, info collectors)
  const workflowMatches = !agentStore.isEmergencyStop
    ? findMatchingWorkflows(agentStore.workflows, norm, resolvedGroupName)
    : [];

  // 0. Never reply to own messages unless captured by a matching workflow with captureOwnMessages
  if (norm.isFromMe && workflowMatches.length === 0) {
    return { processed: false, actionTaken: 'filtered', reason: 'Message is from owner/bot itself.' };
  }

  let dedupAlreadyChecked = false;
  let capturedWorkflowEntries: WorkflowEntry[] = [];
  let workflowInstructionBoost = '';

  if (workflowMatches.length > 0) {
    if (!agentStore.deduplicator.isUnique(norm.id)) {
      return { processed: false, actionTaken: 'dedup_dropped', reason: 'Duplicate message ID' };
    }
    dedupAlreadyChecked = true;

    const ownerName = agentStore.persona.assistant?.owner_name || 'Owner';
    const safeWfKey = (norm.id || `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`).replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );

    let ackReplyToSend: string | undefined;
    let shouldContinueToAiReply = false;

    for (const match of workflowMatches) {
      const extracted = await extractWorkflowEntrySummary({
        workflow: match.workflow,
        norm,
        groupName: resolvedGroupName,
        triggerMatched: match.triggerMatched,
        provider: agentStore.provider,
        ownerName,
      });

      const entry = agentStore.recordWorkflowEntry({
        id: `wfe_${safeWfKey}_${match.workflow.id}`.slice(0, 120),
        workflowId: match.workflow.id,
        workflowName: match.workflow.name,
        pattern: match.workflow.pattern,
        audience: match.workflow.audience,
        ...extracted.entryData,
        replySent: extracted.replyText || '',
        status: 'new',
      });
      capturedWorkflowEntries.push(entry);

      if (match.workflow.id === 'wf_notes_8801938463001' || match.workflow.pattern === 'save_info') {
        agentStore.upsertNote({
          id: `note_${safeWfKey}`,
          title: entry.subject || 'WhatsApp Note',
          content: entry.fullSummary || entry.rawMessage,
          source: 'whatsapp',
          sourceName: resolvedGroupName || contact.name,
          pinned: false,
        });
      }

      agentStore.log(
        'persona',
        'info',
        `WORKFLOW_CAPTURED [${match.workflow.name}]: Summarized "${entry.subject}" from ${entry.sourceName} (${entry.date} ${entry.time}).`
      );

      if (match.workflow.replyMode === 'acknowledge' && !ackReplyToSend && extracted.replyText) {
        ackReplyToSend = extracted.replyText;
      } else if (match.workflow.replyMode === 'ai_reply') {
        shouldContinueToAiReply = true;
        if (match.workflow.instructionPrompt) {
          workflowInstructionBoost += `\n[Active Workflow "${match.workflow.name}"]: ${match.workflow.instructionPrompt}`;
        }
      }
    }

    agentStore.recordActivityMessage({
      id: `msg_${safeWfKey}_recv`,
      direction: 'received',
      senderName: contact.name,
      senderPhone: contact.phone,
      remoteJid: norm.remoteJid,
      chatType: norm.isGroup ? 'group' : 'direct',
      groupName: resolvedGroupName,
      body: norm.text,
      suggestedReply: '',
      status: 'logged',
      reason: `Workflow captured: ${workflowMatches.map((m) => m.workflow.name).join(', ')}`,
      timestamp: norm.timestamp,
    });

    // Silent collector workflows (e.g. "not for users" Homework Bot) save & exit cleanly with zero WhatsApp replies
    if (!shouldContinueToAiReply && (!ackReplyToSend || !agentStore.isAutoReplyEnabled || norm.isFromMe)) {
      return {
        processed: true,
        actionTaken: 'workflow_captured_silent',
        reason: `Captured by ${workflowMatches.map((m) => m.workflow.name).join(', ')}`,
        details: { entries: capturedWorkflowEntries },
      };
    }

    if (!shouldContinueToAiReply && ackReplyToSend && agentStore.isAutoReplyEnabled && !norm.isFromMe) {
      let delivered = false;
      try {
        if (agentStore.client.status === 'connected') {
          await agentStore.client.sendMessage(norm.remoteJid, ackReplyToSend);
          delivered = true;
          agentStore.rateLimiter.recordReply(norm.remoteJid);
        }
      } catch (err: any) {
        agentStore.log('whatsapp', 'error', `Failed to send workflow confirmation: ${redactText(err.message)}`);
      }

      agentStore.recordActivityMessage({
        id: `msg_${safeWfKey}_sent`,
        direction: 'sent',
        senderName: contact.name,
        senderPhone: contact.phone,
        remoteJid: norm.remoteJid,
        chatType: norm.isGroup ? 'group' : 'direct',
        groupName: resolvedGroupName,
        body: norm.text,
        suggestedReply: ackReplyToSend,
        status: delivered ? 'delivered' : 'logged',
        reason: `Workflow acknowledgment (${workflowMatches[0].workflow.name})`,
        timestamp: Date.now(),
      });

      return {
        processed: true,
        replyText: ackReplyToSend,
        actionTaken: 'workflow_acknowledged',
        details: { entries: capturedWorkflowEntries },
      };
    }
  }

  // Receive & Save Only mode (+8801938463001 Homework & Notes Bot): save everything silently, never auto-reply except #LatestHomework
  const isConnected880Bot = Boolean(
    agentStore.client.connectedUser?.id?.includes(HOMEWORK_BOT_DIGITS_880)
  );
  if (!agentStore.isEmergencyStop && (agentStore.isReceiveOnlyMode || isConnected880Bot)) {
    if (!dedupAlreadyChecked && !agentStore.deduplicator.isUnique(norm.id)) {
      return { processed: false, actionTaken: 'dedup_dropped', reason: 'Duplicate message ID' };
    }
    const safeRecvKey = (norm.id || `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`).replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );
    if (!dedupAlreadyChecked && (norm.text || norm.imageUrl)) {
      agentStore.recordConversation(norm.remoteJid, {
        role: 'user',
        content: norm.text,
        timestamp: norm.timestamp,
        senderName: norm.senderName,
      });
      agentStore.recordActivityMessage({
        id: `msg_${safeRecvKey}_recv`,
        direction: 'received',
        senderName: contact.name,
        senderPhone: contact.phone,
        remoteJid: norm.remoteJid,
        chatType: norm.isGroup ? 'group' : 'direct',
        groupName: resolvedGroupName,
        body: norm.text,
        suggestedReply: '',
        status: 'logged',
        reason: 'Receive & Save Only Mode (+8801938463001) — saved with zero reply',
        timestamp: norm.timestamp,
      });
    }
    agentStore.log(
      'persona',
      'info',
      `RECEIVE_ONLY_SAVED: Logged inbound message from ${contact.name} (${norm.isGroup ? resolvedGroupName || 'group' : 'direct'}) with ZERO reply sent.`
    );
    return {
      processed: true,
      actionTaken: 'receive_only_saved',
      reason: 'Receive & Save Only mode active — saved silently with zero unsolicited replies.',
    };
  }

  if (agentStore.isEmergencyStop || !agentStore.isAutoReplyEnabled) {
    if (!dedupAlreadyChecked && !agentStore.deduplicator.isUnique(norm.id)) {
      return { processed: false, actionTaken: 'dedup_dropped', reason: 'Duplicate message ID' };
    }

    const pauseReason = agentStore.isEmergencyStop
      ? 'Emergency Stop active — awaiting manual reply'
      : 'Automation paused — awaiting your manual reply';

    const safePausedKey = (norm.id || `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`).replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );

    if (norm.text || norm.imageUrl) {
      const escalation = checkSensitiveEscalation(norm.text, agentStore.persona);
      const holdCat = escalation.category || 'sensitive';

      agentStore.recordConversation(norm.remoteJid, {
        role: 'user',
        content: norm.text,
        timestamp: norm.timestamp,
        senderName: norm.senderName,
      });

      agentStore.recordActivityMessage({
        id: `msg_${safePausedKey}_recv`,
        direction: 'received',
        senderName: contact.name,
        senderPhone: contact.phone,
        remoteJid: norm.remoteJid,
        chatType: norm.isGroup ? 'group' : 'direct',
        groupName: resolvedGroupName,
        body: norm.text,
        suggestedReply: '',
        status: 'logged',
        reason: pauseReason,
        timestamp: norm.timestamp,
      });

      agentStore.recordActivityMessage({
        id: `msg_${safePausedKey}_held`,
        direction: 'held',
        holdCategory: holdCat,
        senderName: contact.name,
        senderPhone: contact.phone,
        remoteJid: norm.remoteJid,
        chatType: norm.isGroup ? 'group' : 'direct',
        groupName: resolvedGroupName,
        body: norm.text,
        suggestedReply: escalation.cannedReply || '',
        status: 'held',
        reason: escalation.shouldEscalate ? (escalation.reason || pauseReason) : pauseReason,
        timestamp: Date.now(),
      });
    }

    agentStore.log(
      'security',
      'info',
      `Held inbound message from ${contact.name} with ZERO reply sent (${pauseReason}).`
    );
    return { processed: false, actionTaken: 'paused_queued_for_manual', reason: pauseReason };
  }

  // 1. Group Chat Handling & Trigger Filtering
  if (norm.isGroup) {
    agentStore.log('whatsapp', 'info', `GROUP_MESSAGE_RECEIVED: Group message from ${contact.name} in ${resolvedGroupName || redactJid(norm.remoteJid)}.`);

    const groupCfg = agentStore.persona.group_chat || {
      enabled: true,
      introduction_enabled: true,
      introduce_once_per_group: true,
      respond_to_direct_mentions: true,
      respond_to_hashtags: true,
      supported_hashtags: ['#Mahmud', '#Nil'],
      respond_to_replies: true,
      respond_to_every_message: false,
      group_memory_isolated: true,
    };

    if (!groupCfg.enabled) {
      agentStore.log('whatsapp', 'info', `GROUP_MESSAGE_IGNORED: Group chat mode is disabled.`);
      return { processed: false, actionTaken: 'group_disabled', reason: 'Group chat mode is disabled.' };
    }

    if (groupManager.isGroupDisabled(norm.remoteJid)) {
      agentStore.log('whatsapp', 'info', `GROUP_MESSAGE_IGNORED: Group ${redactJid(norm.remoteJid)} is disabled.`);
      return { processed: false, actionTaken: 'group_disabled', reason: 'Group is disabled individually.' };
    }

    // Send introduction if enabled and first time
    if (groupCfg.introduction_enabled && !groupManager.isGroupIntroduced(norm.remoteJid)) {
      const introMsg = groupManager.getGroupIntroductionMessage(norm.text);
      groupManager.markGroupIntroduced(norm.remoteJid);
      agentStore.log('whatsapp', 'info', `GROUP_INTRODUCTION_SENT: Sent introduction to group ${redactJid(norm.remoteJid)}.`);

      try {
        if (agentStore.client.status === 'connected') {
          await agentStore.client.sendMessage(norm.remoteJid, introMsg);
        }
      } catch (err: any) {
        agentStore.log('whatsapp', 'error', `Failed to send group intro: ${redactText(err.message)}`);
      }

      agentStore.recordConversation(norm.remoteJid, {
        role: 'assistant',
        content: introMsg,
        timestamp: Date.now(),
      });
    }

    // Check triggers
    const triggerResult = groupManager.analyzeGroupTrigger(norm.text, Boolean(norm.isReplyToBot), groupCfg);
    if (!triggerResult.shouldRespond && !workflowInstructionBoost) {
      agentStore.log('whatsapp', 'info', `GROUP_MESSAGE_IGNORED: No trigger (#Mahmud, #Nil) matched in group.`);
      return { processed: false, actionTaken: 'group_ignored', reason: 'No trigger (#Mahmud, #Nil) or mention.' };
    }

    agentStore.log('whatsapp', 'info', `GROUP_TRIGGER_DETECTED: Trigger (${triggerResult.triggerType}) matched in group ${redactJid(norm.remoteJid)}.`);
  }

  // 2. Contact Enable/Disable Switch & Drop Filters
  if (contact.enabled === false) {
    agentStore.log('security', 'info', `Skipped message from ${contact.name}: Agent auto-reply is disabled for this contact.`);
    return { processed: false, actionTaken: 'contact_disabled', reason: 'Agent is disabled for this specific contact.' };
  }

  const filterResult = shouldProcessMessage(norm, {
    ignoreGroups: false, // Managed above for controlled participation
    autoReplyEnabled: agentStore.isAutoReplyEnabled,
    emergencyStop: agentStore.isEmergencyStop,
    blacklistJids: Array.from(agentStore.contacts.values())
      .filter(c => c.policy === 'blacklist')
      .map(c => c.jid),
  });

  if (!filterResult.process) {
    agentStore.log('security', 'info', `Skipped message from ${redactJid(norm.remoteJid)}: ${filterResult.dropReason}`);
    return { processed: false, actionTaken: 'filtered', reason: filterResult.dropReason };
  }

  // 3. Deduplication
  if (!dedupAlreadyChecked && !agentStore.deduplicator.isUnique(norm.id)) {
    agentStore.log('security', 'warn', `Duplicate message detected (${norm.id}). Dropped.`);
    return { processed: false, actionTaken: 'dedup_dropped', reason: 'Duplicate message ID' };
  }

  // 4. Rate limiting & Cooldown
  const cooldownSec = contact.customCooldownSeconds ?? agentStore.persona.automation.cooldown_seconds_per_contact ?? 0;
  const rateLimitResult = agentStore.rateLimiter.checkLimit(norm.remoteJid, {
    perMinutePerContact: agentStore.appConfig.safety.rate_limit_per_minute_per_contact,
    globalPerMinute: agentStore.appConfig.safety.global_rate_limit_per_minute,
    cooldownSeconds: cooldownSec,
    maxStreak: agentStore.appConfig.safety.max_unanswered_streak_per_contact,
  });

  if (!rateLimitResult.allowed) {
    agentStore.log('security', 'warn', `Rate limit for ${redactJid(norm.remoteJid)}: ${rateLimitResult.reason}`);
    return { processed: false, actionTaken: 'rate_limited', reason: rateLimitResult.reason };
  }

  // 5. Record user turn & persistent received activity
  agentStore.recordConversation(norm.remoteJid, {
    role: 'user',
    content: norm.text,
    timestamp: norm.timestamp,
    senderName: norm.senderName,
  });

  const safeMsgKey = (norm.id || `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`).replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );

  if (!dedupAlreadyChecked) {
    agentStore.recordActivityMessage({
      id: `msg_${safeMsgKey}_recv`,
      direction: 'received',
      senderName: contact.name,
      senderPhone: contact.phone,
      remoteJid: norm.remoteJid,
      chatType: norm.isGroup ? 'group' : 'direct',
      groupName: resolvedGroupName,
      body: norm.text,
      suggestedReply: '',
      status: 'logged',
      reason: norm.imageUrl ? 'Image attachment received' : '',
      timestamp: norm.timestamp,
    });
  }

  // 6. Auto-Hold & Emergency Held-Conversation Return (Money, Item/Asset Requests, Emergency/Help)
  const escalation = checkSensitiveEscalation(norm.text, agentStore.persona);
  const existingHold = agentStore.getActiveHoldForJid(norm.remoteJid);
  const ownerName = agentStore.persona.assistant?.owner_name || 'Mahmud Nil';

  const shouldReturnToHeldConversation = Boolean(
    existingHold &&
      (existingHold.holdCategory === 'emergency' ||
        escalation.category === 'emergency' ||
        escalation.isHelpRequest ||
        escalation.shouldEscalate)
  );

  if (shouldReturnToHeldConversation && existingHold) {
    const promotedEmergency = Boolean(
      escalation.category === 'emergency' || existingHold.holdCategory === 'emergency'
    );
    const holdReply = buildHeldConversationReply(
      promotedEmergency ? 'emergency' : (escalation.category || existingHold.holdCategory || 'sensitive'),
      ownerName,
      norm.text,
      true
    );

    const updatedHold = agentStore.appendToHeldConversation(
      existingHold.id,
      norm.text,
      holdReply,
      promotedEmergency
    );

    agentStore.log(
      'security',
      'security',
      `HELD_CONVERSATION_RETURNED: Returned ${contact.name} to held ${
        promotedEmergency ? 'EMERGENCY' : 'inquiry'
      } conversation (${existingHold.id}): "${redactText(norm.text).slice(0, 120)}"`
    );

    const matchingReview = agentStore.reviewQueue.find(
      (r) => r.messageId === existingHold.id && r.status === 'pending'
    );
    if (matchingReview) {
      matchingReview.incomingText = updatedHold?.body || matchingReview.incomingText;
      matchingReview.suggestedReply = holdReply;
      if (promotedEmergency && !matchingReview.reason.includes('Emergency')) {
        matchingReview.reason = `Emergency follow-up on held conversation`;
      }
      agentStore.persistNow();
      agentStore.events.emit('review', matchingReview);
    }

    try {
      if (agentStore.client.status === 'connected') {
        await agentStore.client.sendMessage(norm.remoteJid, holdReply);
        agentStore.rateLimiter.recordReply(norm.remoteJid);
      }
      agentStore.recordConversation(norm.remoteJid, {
        role: 'assistant',
        content: holdReply,
        timestamp: Date.now(),
      });
    } catch (sendErr: any) {
      agentStore.log('whatsapp', 'error', `Failed to send held continuation reply: ${redactText(sendErr.message)}`);
    }

    return {
      processed: true,
      replyText: holdReply,
      actionTaken: 'returned_to_held_conversation',
      reason: updatedHold?.reason || 'Returned to active held conversation',
    };
  }

  if (escalation.shouldEscalate) {
    const holdCategory = escalation.category || 'sensitive';
    const holdReason =
      escalation.reason || `Auto-held (${holdCategory}): "${escalation.matchedKeyword || 'policy'}"`;
    const tag = holdCategory.toUpperCase();

    agentStore.log(
      'security',
      'security',
      `AUTO_HELD [${tag}]: Held message from ${contact.name} (${holdReason}): "${redactText(norm.text).slice(0, 120)}"`
    );

    const cannedReply =
      escalation.cannedReply ||
      buildHeldConversationReply(holdCategory, ownerName, norm.text, false);
    const heldEntryId = `msg_${safeMsgKey}_held`;

    agentStore.recordActivityMessage({
      id: heldEntryId,
      direction: 'held',
      holdCategory,
      senderName: contact.name,
      senderPhone: contact.phone,
      remoteJid: norm.remoteJid,
      chatType: norm.isGroup ? 'group' : 'direct',
      groupName: norm.isGroup ? norm.remoteJid.replace('@g.us', '') : '',
      body: norm.text,
      suggestedReply: cannedReply,
      status: 'held',
      reason: holdReason,
      timestamp: Date.now(),
    });

    agentStore.addReviewItem({
      messageId: heldEntryId,
      contactJid: norm.remoteJid,
      contactPhone: contact.phone,
      senderName: contact.name,
      incomingText: norm.text,
      suggestedReply: cannedReply,
      reason: holdReason,
    });

    try {
      if (agentStore.client.status === 'connected') {
        await agentStore.client.sendMessage(norm.remoteJid, cannedReply);
        agentStore.rateLimiter.recordReply(norm.remoteJid);
      }
      agentStore.recordConversation(norm.remoteJid, {
        role: 'assistant',
        content: cannedReply,
        timestamp: Date.now(),
      });
    } catch (sendErr: any) {
      agentStore.log('whatsapp', 'error', `Failed to send escalation message: ${redactText(sendErr.message)}`);
    }

    return {
      processed: true,
      replyText: cannedReply,
      actionTaken: holdCategory === 'emergency' ? 'emergency_held' : 'escalated_to_human',
      reason: holdReason,
    };
  }

  // 7. Identity Intent Detection
  const identityResult = detectIdentityIntent(norm.text);
  if (identityResult.isIdentityQuery && agentStore.persona.identity_system?.enabled !== false) {
    agentStore.log('persona', 'info', `IDENTITY_INTENT_DETECTED: Query (${identityResult.matchedPattern}) from ${contact.name}.`);
    const identityReply = getIdentityResponse(identityResult);
    agentStore.log('persona', 'info', `IDENTITY_RESPONSE_GENERATED: Identity disclosure generated.`);

    const sendImages = agentStore.persona.identity_system?.send_images_on_identity ?? true;
    let sentImage = false;

    if (sendImages) {
      const selectedImg = imageRegistry.selectRandomImage();
      if (selectedImg) {
        agentStore.log('persona', 'info', `IDENTITY_IMAGE_SELECTED: Selected image ${selectedImg.filename}.`);
        try {
          if (agentStore.client.status === 'connected') {
            await agentStore.client.sendImageMessage(norm.remoteJid, selectedImg.absolutePath, identityReply);
            agentStore.log('whatsapp', 'info', `IDENTITY_IMAGE_SENT: Sent identity image ${selectedImg.filename} to ${contact.name}.`);
            sentImage = true;
          }
        } catch (imgErr: any) {
          agentStore.log('whatsapp', 'error', `IDENTITY_IMAGE_SEND_FAILED: Failed to send image: ${redactText(imgErr.message)}`);
        }
      }
    } else {
      agentStore.log('persona', 'info', `IDENTITY_IMAGE_FEATURE_DISABLED: Identity image feature is disabled.`);
    }

    if (!sentImage) {
      try {
        if (agentStore.client.status === 'connected') {
          await agentStore.client.sendMessage(norm.remoteJid, identityReply);
        }
      } catch (err: any) {
        agentStore.log('whatsapp', 'error', `Failed to send identity reply: ${redactText(err.message)}`);
      }
    }

    agentStore.rateLimiter.recordReply(norm.remoteJid);
    agentStore.recordConversation(norm.remoteJid, {
      role: 'assistant',
      content: identityReply,
      timestamp: Date.now(),
    });
    agentStore.recordActivityMessage({
      id: `msg_${safeMsgKey}_sent`,
      direction: 'sent',
      senderName: contact.name,
      senderPhone: contact.phone,
      remoteJid: norm.remoteJid,
      chatType: norm.isGroup ? 'group' : 'direct',
      groupName: norm.isGroup ? norm.remoteJid.replace('@g.us', '') : '',
      body: norm.text,
      suggestedReply: identityReply,
      status: 'delivered',
      reason: sentImage ? 'Identity disclosure + image sent' : 'Identity disclosure sent',
      timestamp: Date.now(),
    });

    return {
      processed: true,
      replyText: identityReply,
      actionTaken: 'identity_replied',
      details: { sentImage },
    };
  }

  // 8. Greeting Intent Detection
  const greetingResult = detectGreetingIntent(norm.text);
  if (greetingResult.isGreeting && agentStore.persona.greetings?.enabled !== false) {
    agentStore.log('persona', 'info', `GREETING_DETECTED: Greeting detected from ${contact.name}.`);
    agentStore.log('persona', 'info', `GREETING_LANGUAGE_DETECTED: Language detected: ${greetingResult.language.toUpperCase()}.`);

    const isFirst = !agentStore.hasBeenGreeted(norm.remoteJid);
    agentStore.markGreeted(norm.remoteJid);

    if (greetingResult.isOnlyGreeting) {
      const greetingReply = getGreetingResponse(greetingResult.language, isFirst, false);
      agentStore.log('persona', 'info', `GREETING_RESPONSE_GENERATED: Generated professional ${greetingResult.language.toUpperCase()} greeting response.`);

      const sendImagesOnGreeting =
        agentStore.persona.identity_system?.send_images_on_greetings || agentStore.persona.identity_system?.send_images_on_both;
      let sentImg = false;

      if (sendImagesOnGreeting) {
        const selectedImg = imageRegistry.selectRandomImage();
        if (selectedImg) {
          agentStore.log('persona', 'info', `IDENTITY_IMAGE_SELECTED: Selected image ${selectedImg.filename} for greeting.`);
          try {
            if (agentStore.client.status === 'connected') {
              await agentStore.client.sendImageMessage(norm.remoteJid, selectedImg.absolutePath, greetingReply);
              agentStore.log('whatsapp', 'info', `IDENTITY_IMAGE_SENT: Sent greeting image ${selectedImg.filename}.`);
              sentImg = true;
            }
          } catch (err: any) {
            agentStore.log('whatsapp', 'error', `IDENTITY_IMAGE_SEND_FAILED: ${redactText(err.message)}`);
          }
        }
      }

      if (!sentImg) {
        try {
          if (agentStore.client.status === 'connected') {
            await agentStore.client.sendMessage(norm.remoteJid, greetingReply);
          }
        } catch (err: any) {
          agentStore.log('whatsapp', 'error', `Failed to send greeting message: ${redactText(err.message)}`);
        }
      }

      agentStore.rateLimiter.recordReply(norm.remoteJid);
      agentStore.recordConversation(norm.remoteJid, {
        role: 'assistant',
        content: greetingReply,
        timestamp: Date.now(),
      });
      agentStore.recordActivityMessage({
        id: `msg_${safeMsgKey}_sent`,
        direction: 'sent',
        senderName: contact.name,
        senderPhone: contact.phone,
        remoteJid: norm.remoteJid,
        chatType: norm.isGroup ? 'group' : 'direct',
        groupName: norm.isGroup ? norm.remoteJid.replace('@g.us', '') : '',
        body: norm.text,
        suggestedReply: greetingReply,
        status: 'delivered',
        reason: `Greeting reply (${greetingResult.language.toUpperCase()})`,
        timestamp: Date.now(),
      });

      return {
        processed: true,
        replyText: greetingReply,
        actionTaken: 'greeting_replied',
      };
    }
  }

  // 9. Substantive Question / Groq AI Generation
  const isHumanReviewOnly =
    agentStore.persona.automation.human_review_mode || contact.policy === 'human_review';

  try {
    agentStore.log('ai', 'info', `Generating persona response for ${contact.name}...`);

    const history = agentStore.conversationHistory.get(norm.remoteJid) || [];
    
    // Resolve assigned user profile if assigned
    const assignedUser = contact.assignedUserId ? userProfilesManager.getById(contact.assignedUserId) : userProfilesManager.findForJid(norm.remoteJid);
    let effectivePersona = agentStore.persona;
    let effectiveRule = `${contact.customPrompt || ''}${workflowInstructionBoost}`;

    if (assignedUser) {
      effectiveRule = `${assignedUser.customPrompt ? `[Assigned Persona for ${assignedUser.name} (${assignedUser.agentIdentity})]: ${assignedUser.customPrompt}\n` : ''}${effectiveRule}`;
      agentStore.log('persona', 'info', `Using assigned profile "${assignedUser.name}" (${assignedUser.agentIdentity}) for ${contact.name}.`);
    }

    let replyText = await generatePersonaResponse({
      persona: effectivePersona,
      provider: agentStore.provider,
      incomingText: norm.text,
      senderName: norm.senderName,
      imageUrl: norm.imageUrl,
      history: history.slice(0, -1),
      customContactRule: effectiveRule.trim() || undefined,
    });

    if (norm.isGroup) {
      agentStore.log('whatsapp', 'info', `GROUP_RESPONSE_GENERATED: Generated group reply for ${redactJid(norm.remoteJid)}.`);
    }

    if (isHumanReviewOnly) {
      agentStore.log('persona', 'info', `Human-Review mode active. Draft saved to review queue for ${contact.name}.`);
      const heldEntryId = `msg_${safeMsgKey}_held`;
      agentStore.recordActivityMessage({
        id: heldEntryId,
        direction: 'held',
        senderName: contact.name,
        senderPhone: contact.phone,
        remoteJid: norm.remoteJid,
        chatType: norm.isGroup ? 'group' : 'direct',
        groupName: norm.isGroup ? norm.remoteJid.replace('@g.us', '') : '',
        body: norm.text,
        suggestedReply: replyText,
        status: 'held',
        reason: 'Configured for Human-Review mode.',
        timestamp: Date.now(),
      });
      agentStore.addReviewItem({
        messageId: heldEntryId,
        contactJid: norm.remoteJid,
        contactPhone: contact.phone,
        senderName: contact.name,
        incomingText: norm.text,
        suggestedReply: replyText,
        reason: 'Configured for Human-Review mode.',
      });

      return {
        processed: true,
        replyText,
        actionTaken: 'queued_for_review',
        details: { humanReview: true },
      };
    }

    let delivered = false;
    if (agentStore.client.status === 'connected') {
      await agentStore.client.sendMessage(norm.remoteJid, replyText);
      delivered = true;
      agentStore.rateLimiter.recordReply(norm.remoteJid);
      if (norm.isGroup) {
        agentStore.log('whatsapp', 'info', `GROUP_RESPONSE_SENT: Delivered group response to ${redactJid(norm.remoteJid)}.`);
      } else {
        agentStore.log('whatsapp', 'info', `Sent persona reply to ${contact.name}: "${redactText(replyText)}"`);
      }
    } else {
      agentStore.log('whatsapp', 'warn', `Client not connected; persona reply generated but not delivered.`);
    }

    agentStore.recordConversation(norm.remoteJid, {
      role: 'assistant',
      content: replyText,
      timestamp: Date.now(),
    });

    agentStore.recordActivityMessage({
      id: `msg_${safeMsgKey}_sent`,
      direction: 'sent',
      senderName: contact.name,
      senderPhone: contact.phone,
      remoteJid: norm.remoteJid,
      chatType: norm.isGroup ? 'group' : 'direct',
      groupName: norm.isGroup ? norm.remoteJid.replace('@g.us', '') : '',
      body: norm.text,
      suggestedReply: replyText,
      status: delivered ? 'delivered' : 'logged',
      reason: `AI reply (${agentStore.provider.getModel()})`,
      timestamp: Date.now(),
    });

    return {
      processed: true,
      replyText,
      actionTaken: 'auto_replied',
    };
  } catch (err: any) {
    agentStore.log('ai', 'error', `Failed to generate persona reply: ${redactText(err.message)}`);
    return {
      processed: false,
      actionTaken: 'ai_error',
      reason: redactText(err.message),
    };
  }
}

// Hook incoming messages from active client into pipeline
function setupStoreClientListener() {
  agentStore.client.on('message', async (msg) => {
    try {
      await processIncomingMessage(msg, 'live');
    } catch (err: any) {
      agentStore.log('whatsapp', 'error', `Error handling live message: ${redactText(err.message)}`);
    }
  });
}
setupStoreClientListener();

// =====================================================================
// Dashboard REST APIs
// =====================================================================

function buildProviderPayload() {
  return {
    type: agentStore.provider.getProviderType(),
    model: agentStore.provider.getModel(),
    visionModel: agentStore.provider.getVisionModel(),
    baseUrl: agentStore.provider.getBaseUrl(),
    hasKey: agentStore.provider.hasApiKey(),
    hasGeminiKey: agentStore.provider.hasGeminiKey(),
    hasGroqKey: agentStore.provider.hasGroqKey(),
    availableModels: {
      gemini: GEMINI_MODELS,
      groq: GROQ_MODELS,
    },
  };
}

function hasSavedWhatsAppSession(): boolean {
  try {
    const credsPath = path.resolve(
      process.cwd(),
      agentStore.appConfig.whatsapp.session_dir,
      'creds.json'
    );
    return fs.existsSync(credsPath);
  } catch {
    return false;
  }
}

// 1. Status
dashboardRouter.get('/status', (req: Request, res: Response) => {
  res.json({
    status: agentStore.client.status,
    connectorType: agentStore.connectorType,
    connectedUser: agentStore.client.connectedUser,
    hasSavedSession: hasSavedWhatsAppSession(),
    isAutoReplyEnabled: agentStore.isAutoReplyEnabled,
    isEmergencyStop: agentStore.isEmergencyStop,
    isReceiveOnlyMode: agentStore.isReceiveOnlyMode,
    autoResumeAt: agentStore.autoResumeAt,
    provider: buildProviderPayload(),
    persona: {
      name: agentStore.persona.assistant.name,
      owner: agentStore.persona.assistant.owner_name,
      tone: agentStore.persona.communication.tone,
      preferredLanguage: agentStore.persona.communication.preferred_language,
      cooldownSeconds: agentStore.persona.automation.cooldown_seconds_per_contact,
      humanReviewMode: agentStore.persona.automation.human_review_mode,
    },
    stats: {
      uptimeSeconds: Math.floor((Date.now() - agentStore.serverStartTime) / 1000),
      totalContacts: agentStore.contacts.size,
      pendingReviews: agentStore.reviewQueue.filter(r => r.status === 'pending').length,
      logCount: agentStore.logs.length,
    },
  });
});

// Switch active reply provider & model dynamically
dashboardRouter.post('/config/ai-provider', (req: Request, res: Response) => {
  const { type, model, visionModel } = req.body ?? {};
  const validTypes: AIProviderType[] = ['gemini', 'groq', 'openai-compatible'];

  if (!type || !validTypes.includes(type)) {
    res.status(400).json({ error: 'Invalid AI provider type.' });
    return;
  }

  let resolvedModel = typeof model === 'string' ? model.trim() : '';
  let resolvedVisionModel = typeof visionModel === 'string' ? visionModel.trim() : '';

  if (type === 'gemini') {
    const requested = resolvedModel || DEFAULT_GEMINI_MODEL;
    if (DEPRECATED_GEMINI_MODELS.has(requested)) {
      res.status(400).json({ error: `Gemini model "${requested}" is deprecated.` });
      return;
    }
    if (!ALLOWED_GEMINI_MODEL_IDS.has(requested)) {
      res.status(400).json({
        error: `Unsupported Gemini model "${requested}". Choose one of: ${Array.from(ALLOWED_GEMINI_MODEL_IDS).join(', ')}.`,
      });
      return;
    }
    resolvedModel = requested;
    resolvedVisionModel = requested;
  } else {
    resolvedModel = resolvedModel || DEFAULT_GROQ_MODEL;
    resolvedVisionModel = resolvedVisionModel || DEFAULT_GROQ_VISION_MODEL;
  }

  agentStore.provider.setProviderConfig({
    providerType: type,
    model: resolvedModel,
    visionModel: resolvedVisionModel,
  });

  agentStore.appConfig.ai.provider = type;
  agentStore.appConfig.ai.model = resolvedModel;
  agentStore.appConfig.ai.vision_model = resolvedVisionModel;

  try {
    saveAppConfig(agentStore.appConfig);
  } catch (err: any) {
    agentStore.log('ai', 'warn', `Could not persist config/app.yml: ${redactText(err.message)}`);
  }

  agentStore.log(
    'ai',
    'info',
    `AI reply provider switched to ${type === 'gemini' ? 'Google AI Studio Gemini' : type} (${resolvedModel}).`
  );

  res.json({ success: true, provider: buildProviderPayload() });
});

// Update or set LLM / Groq API key dynamically
dashboardRouter.post('/config/ai-key', async (req: Request, res: Response) => {
  const { apiKey } = req.body;
  if (!apiKey || typeof apiKey !== 'string' || !apiKey.trim()) {
    res.status(400).json({ error: 'API key is required.' });
    return;
  }
  const cleanKey = apiKey.trim();
  process.env.GROQ_API_KEY = cleanKey;
  process.env.LLM_API_KEY = cleanKey;
  agentStore.provider.setApiKey(cleanKey);

  // Persist to .env
  try {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const envPath = path.resolve(process.cwd(), '.env');
    let envContent = '';
    if (fs.existsSync(envPath)) {
      envContent = fs.readFileSync(envPath, 'utf8');
      if (envContent.includes('GROQ_API_KEY=')) {
        envContent = envContent.replace(/GROQ_API_KEY=.*/, `GROQ_API_KEY="${cleanKey}"`);
      } else {
        envContent += `\nGROQ_API_KEY="${cleanKey}"`;
      }
      if (envContent.includes('LLM_API_KEY=')) {
        envContent = envContent.replace(/LLM_API_KEY=.*/, `LLM_API_KEY="${cleanKey}"`);
      } else {
        envContent += `\nLLM_API_KEY="${cleanKey}"`;
      }
    } else {
      envContent = `PORT=3000\nGROQ_API_KEY="${cleanKey}"\nLLM_API_KEY="${cleanKey}"\nLLM_BASE_URL="https://api.groq.com/openai/v1"\nLLM_MODEL="openai/gpt-oss-120b"\nLLM_VISION_MODEL="qwen/qwen3.8-27b"\n`;
    }
    fs.writeFileSync(envPath, envContent, 'utf8');
  } catch {
    // Ignore file write error
  }

  agentStore.log('ai', 'info', 'Groq / LLM API key updated successfully.');
  res.json({ success: true, hasKey: true });
});

// 2. Connection Controls
dashboardRouter.post('/connect', async (req: Request, res: Response) => {
  try {
    await agentStore.client.connect();
    res.json({ success: true, status: agentStore.client.status });
  } catch (err: any) {
    res.status(500).json({ error: redactText(err.message) });
  }
});

dashboardRouter.post('/disconnect', async (req: Request, res: Response) => {
  try {
    await agentStore.client.disconnect();
    res.json({ success: true, status: agentStore.client.status });
  } catch (err: any) {
    res.status(500).json({ error: redactText(err.message) });
  }
});

dashboardRouter.post('/unlink', async (req: Request, res: Response) => {
  try {
    await agentStore.client.unlink();
    res.json({ success: true, status: agentStore.client.status, message: 'Session files wiped.' });
  } catch (err: any) {
    res.status(500).json({ error: redactText(err.message) });
  }
});

dashboardRouter.get('/qr', (req: Request, res: Response) => {
  res.json({
    qrDataUrl: agentStore.client.qrDataUrl,
    expiry: agentStore.client.qrExpiry,
    pairingCode: agentStore.client.pairingCode,
    pairingCodeExpiry: agentStore.client.pairingCodeExpiry,
    status: agentStore.client.status,
  });
});

dashboardRouter.post('/pairing-code', async (req: Request, res: Response) => {
  const { phoneNumber, replaceExisting } = req.body ?? {};
  if (!phoneNumber || typeof phoneNumber !== 'string') {
    res.status(400).json({ error: 'Phone number with country code is required.' });
    return;
  }
  try {
    const result = await agentStore.client.requestPairingCode(phoneNumber, {
      replaceExisting: Boolean(replaceExisting),
    });
    res.json({
      success: true,
      pairingCode: result.code,
      expiry: result.expiry,
      status: agentStore.client.status,
    });
  } catch (err: any) {
    res.status(400).json({ error: redactText(err.message) });
  }
});

// 3. Persona Configuration APIs
dashboardRouter.get('/persona', (req: Request, res: Response) => {
  res.json({
    yaml: YAML.stringify(agentStore.persona),
    parsed: agentStore.persona,
  });
});

dashboardRouter.put('/persona', (req: Request, res: Response) => {
  const { yaml } = req.body;
  if (!yaml || typeof yaml !== 'string') {
    res.status(400).json({ error: 'Field "yaml" must be a non-empty string.' });
    return;
  }

  const validation = validatePersonaYamlString(yaml);
  if (!validation.valid || !validation.parsed) {
    res.status(400).json({
      error: 'Persona validation failed',
      errors: validation.errors,
    });
    return;
  }

  try {
    savePersona(yaml);
    agentStore.persona = validation.parsed;
    agentStore.isAutoReplyEnabled = agentStore.persona.automation.enabled;
    agentStore.log('persona', 'info', `Persona configuration updated for "${agentStore.persona.assistant.name}".`);
    res.json({ success: true, parsed: agentStore.persona });
  } catch (err: any) {
    res.status(500).json({ error: redactText(err.message) });
  }
});

// 4. Feature Flags, Session Pause & Scheduled Resume
dashboardRouter.post('/emergency-stop', (req: Request, res: Response) => {
  const { enabled } = req.body ?? {};
  const nextStop = typeof enabled === 'boolean' ? enabled : !agentStore.isEmergencyStop;
  const result = agentStore.setAutomationState({
    emergencyStop: nextStop,
    logCategory: 'security',
    logLevel: nextStop ? 'warn' : 'info',
    logMessage: `Emergency Stop turned ${nextStop ? 'ON - all bot messaging halted.' : 'OFF - normal operations resumed.'}`,
  });
  res.json(result);
});

dashboardRouter.post('/ai/toggle', (req: Request, res: Response) => {
  const { enabled, resumeAfterMinutes, autoResumeAt } = req.body ?? {};
  const nextEnabled =
    typeof enabled === 'boolean' ? enabled : !agentStore.isAutoReplyEnabled;
  const mins =
    typeof resumeAfterMinutes === 'number' && Number.isFinite(resumeAfterMinutes)
      ? resumeAfterMinutes
      : resumeAfterMinutes === null
      ? null
      : undefined;
  const targetTs =
    typeof autoResumeAt === 'number' && Number.isFinite(autoResumeAt)
      ? autoResumeAt
      : autoResumeAt === null
      ? null
      : undefined;

  const result = agentStore.setAutomationState({
    enabled: nextEnabled,
    resumeAfterMinutes: nextEnabled ? null : mins,
    autoResumeAt: nextEnabled ? null : targetTs,
    logCategory: 'persona',
    logLevel: nextEnabled ? 'info' : 'warn',
    logMessage: nextEnabled
      ? 'AI automation RESUMED — automatic replies are active.'
      : mins && mins > 0
      ? `AI automation PAUSED for ${mins} minutes — incoming messages held for manual management.`
      : 'AI automation PAUSED — incoming messages held for manual management until resumed.',
  });

  res.json(result);
});

dashboardRouter.post('/automation/schedule', (req: Request, res: Response) => {
  const { resumeAfterMinutes, autoResumeAt } = req.body ?? {};
  const mins =
    typeof resumeAfterMinutes === 'number' && Number.isFinite(resumeAfterMinutes) && resumeAfterMinutes > 0
      ? resumeAfterMinutes
      : null;
  const targetTs =
    typeof autoResumeAt === 'number' && Number.isFinite(autoResumeAt) && autoResumeAt > Date.now()
      ? autoResumeAt
      : null;

  const result = agentStore.setAutomationState({
    enabled: false,
    resumeAfterMinutes: mins,
    autoResumeAt: mins ? undefined : targetTs,
    logCategory: 'persona',
    logLevel: 'info',
    logMessage: mins
      ? `Scheduled automation to turn back ON in ${mins} minutes.`
      : targetTs
      ? `Scheduled automation to turn back ON at ${new Date(targetTs).toLocaleTimeString()}.`
      : 'Cleared auto-resume timer; automation remains manually paused.',
  });

  res.json(result);
});

dashboardRouter.post('/automation/receive-only', (req: Request, res: Response) => {
  const { enabled } = req.body ?? {};
  const nextReceiveOnly =
    typeof enabled === 'boolean' ? enabled : !agentStore.isReceiveOnlyMode;
  const result = agentStore.setAutomationState({
    receiveOnly: nextReceiveOnly,
    logCategory: 'persona',
    logLevel: 'info',
    logMessage: nextReceiveOnly
      ? 'Receive & Save Only Mode ENABLED — bot saves messages, #Homework & Save Notes silently and replies only to #LatestHomework.'
      : 'Receive & Save Only Mode DISABLED — normal auto-reply automation restored.',
  });
  res.json(result);
});

dashboardRouter.post('/automation/homework-bot-880', (req: Request, res: Response) => {
  const active = Boolean(req.body?.active);
  const rawAcc = req.body?.account;
  const accountCtx =
    rawAcc && typeof rawAcc === 'object'
      ? {
          accountId: typeof rawAcc.accountId === 'string' ? rawAcc.accountId.trim().slice(0, 120) : undefined,
          accountName: typeof rawAcc.accountName === 'string' ? rawAcc.accountName.trim().slice(0, 120) : undefined,
          ownerDisplayName:
            typeof rawAcc.ownerDisplayName === 'string' ? rawAcc.ownerDisplayName.trim().slice(0, 120) : undefined,
          phoneNumber: typeof rawAcc.phoneNumber === 'string' ? rawAcc.phoneNumber.trim().slice(0, 40) : undefined,
        }
      : null;
  const state = agentStore.syncHomeworkBot880AccountState(active, accountCtx);
  res.json({ success: true, ...state });
});

// 5. Contacts & Policies
dashboardRouter.get('/contacts', (req: Request, res: Response) => {
  const list = Array.from(agentStore.contacts.values()).map(c => ({
    ...c,
    phoneMasked: redactPhone(c.phone),
  }));
  res.json({ contacts: list });
});

dashboardRouter.post('/contacts/policy', (req: Request, res: Response) => {
  const { jid, policy, customPrompt, customCooldownSeconds, enabled, assignedUserId } = req.body;
  if (!jid) {
    res.status(400).json({ error: 'Contact jid is required.' });
    return;
  }

  const contact = agentStore.getOrCreateContact(jid);
  if (['auto', 'whitelist', 'blacklist', 'human_review'].includes(policy)) {
    contact.policy = policy;
  }
  if (customPrompt !== undefined) {
    contact.customPrompt = customPrompt;
  }
  if (customCooldownSeconds !== undefined) {
    contact.customCooldownSeconds = Number(customCooldownSeconds);
  }
  if (typeof enabled === 'boolean') {
    contact.enabled = enabled;
  }
  if (assignedUserId !== undefined) {
    contact.assignedUserId = assignedUserId || undefined;
  }

  agentStore.log('security', 'info', `Updated policy for contact ${contact.name}: ${contact.policy} (Agent: ${contact.enabled ? 'ON' : 'OFF'})`);
  res.json({ success: true, contact });
});

dashboardRouter.post('/contacts/toggle', (req: Request, res: Response) => {
  const { jid, enabled } = req.body;
  if (!jid) {
    res.status(400).json({ error: 'Contact jid is required.' });
    return;
  }

  const contact = agentStore.getOrCreateContact(jid);
  contact.enabled = typeof enabled === 'boolean' ? enabled : !contact.enabled;
  agentStore.log('persona', 'info', `Agent for contact ${contact.name} switched ${contact.enabled ? 'ON' : 'OFF'}.`);
  res.json({ success: true, contact });
});

// 6. Human Review Queue
dashboardRouter.get('/review-queue', (req: Request, res: Response) => {
  res.json({ items: agentStore.reviewQueue });
});

dashboardRouter.post('/review-queue/:id/action', async (req: Request, res: Response) => {
  const { id } = req.params;
  const { action, customText } = req.body; // 'approve', 'reject', 'send_custom'

  const item = agentStore.reviewQueue.find(r => r.id === id);
  if (!item) {
    res.status(404).json({ error: 'Review item not found.' });
    return;
  }

  if (action === 'reject') {
    agentStore.updateReviewItemStatus(item.id, 'rejected');
    if (item.messageId) {
      agentStore.updateActivityMessageStatus(item.messageId, { status: 'rejected' });
    }
    agentStore.log('persona', 'info', `Owner rejected automated reply to ${item.senderName}.`);
    res.json({ success: true, item });
    return;
  }

  const textToSend = action === 'send_custom' && customText ? customText : item.suggestedReply;

  try {
    if (agentStore.client.status === 'connected') {
      await agentStore.client.sendMessage(item.contactJid, textToSend);
      agentStore.rateLimiter.recordReply(item.contactJid);
      agentStore.log('whatsapp', 'info', `Owner approved and sent reply to ${item.senderName}: "${redactText(textToSend)}"`);
    } else {
      agentStore.log('whatsapp', 'warn', `Client not connected; approved reply not delivered.`);
    }

    agentStore.updateReviewItemStatus(item.id, 'approved');
    if (item.messageId) {
      agentStore.updateActivityMessageStatus(item.messageId, {
        direction: 'sent',
        status: 'approved',
        suggestedReply: textToSend,
      });
    }
    agentStore.recordConversation(item.contactJid, {
      role: 'assistant',
      content: textToSend,
      timestamp: Date.now(),
    });

    res.json({ success: true, item, sentText: textToSend });
  } catch (err: any) {
    res.status(500).json({ error: redactText(err.message) });
  }
});

// 7. Realtime SSE Stream & Persistent Activity Snapshot
dashboardRouter.get('/activity', (req: Request, res: Response) => {
  res.json({
    messages: agentStore.activityMessages,
    logs: agentStore.logs,
    reviewQueue: agentStore.reviewQueue,
    contacts: Array.from(agentStore.contacts.values()),
  });
});

dashboardRouter.post('/activity/:id/resolve', async (req: Request, res: Response) => {
  const { id } = req.params;
  const { action, editedReply } = req.body ?? {};
  const cleanId = id.startsWith('srv_') ? id.slice(4) : id;
  const targetStatus =
    action === 'reject' ? 'rejected' : action === 'clear' ? 'logged' : 'approved';

  const msg = agentStore.activityMessages.find((m) => m.id === cleanId);
  if (!msg) {
    res.status(404).json({ error: 'Activity message not found.' });
    return;
  }

  const finalReply =
    typeof editedReply === 'string' && editedReply.trim() ? editedReply.trim() : msg.suggestedReply;

  if (action === 'approve' && agentStore.client.status === 'connected' && msg.remoteJid && finalReply) {
    try {
      await agentStore.client.sendMessage(msg.remoteJid, finalReply);
      agentStore.log('whatsapp', 'info', `Owner approved and delivered reply to ${msg.senderName}.`);
    } catch (err: any) {
      agentStore.log('whatsapp', 'error', `Failed delivering approved reply: ${redactText(err.message)}`);
    }
  }

  const updated = agentStore.updateActivityMessageStatus(cleanId, {
    direction: action === 'approve' ? 'sent' : 'held',
    status: targetStatus,
    suggestedReply: finalReply,
  });

  const matchingReview = agentStore.reviewQueue.find((r) => r.messageId === cleanId);
  if (matchingReview) {
    agentStore.updateReviewItemStatus(
      matchingReview.id,
      action === 'reject' ? 'rejected' : 'approved'
    );
  }

  agentStore.log(
    'persona',
    action === 'reject' ? 'warn' : 'info',
    action === 'clear'
      ? `Owner cleared held conversation from ${msg.senderName} (${cleanId}).`
      : `Owner ${targetStatus} held inquiry from ${msg.senderName}.`
  );

  res.json({ success: true, message: updated });
});

dashboardRouter.get('/events', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      // Client disconnected
    }
  };

  // Initial full persisted snapshot for immediate hydration on connect/reload
  sendEvent('init', {
    status: agentStore.client.status,
    connectedUser: agentStore.client.connectedUser,
    hasSavedSession: hasSavedWhatsAppSession(),
    isAutoReplyEnabled: agentStore.isAutoReplyEnabled,
    isEmergencyStop: agentStore.isEmergencyStop,
    isReceiveOnlyMode: agentStore.isReceiveOnlyMode,
    autoResumeAt: agentStore.autoResumeAt,
    messages: agentStore.activityMessages,
    logs: agentStore.logs,
    reviewQueue: agentStore.reviewQueue,
    workflows: agentStore.workflows,
    workflowEntries: agentStore.workflowEntries,
    savedNotes: agentStore.savedNotes,
    whatsappDirectory: agentStore.getWhatsAppDirectory(),
    timestamp: Date.now(),
  });

  const onActivity = (record: unknown) => sendEvent('activity', record);
  const onLog = (entry: unknown) => sendEvent('log', entry);
  const onReview = (item: unknown) => sendEvent('review', item);
  const onStatus = (payload: unknown) => sendEvent('status', payload);
  const onAutomation = (payload: unknown) => sendEvent('automation', payload);
  const onLogsCleared = (payload: unknown) => sendEvent('logs_cleared', payload);
  const onWorkflow = (payload: unknown) => sendEvent('workflow', payload);
  const onWorkflowEntry = (payload: unknown) => sendEvent('workflow_entry', payload);
  const onWorkflowEntryDeleted = (payload: unknown) => sendEvent('workflow_entry_deleted', payload);
  const onNote = (payload: unknown) => sendEvent('note', payload);
  const onNoteDeleted = (payload: unknown) => sendEvent('note_deleted', payload);
  const onDirectory = (payload: unknown) => sendEvent('directory', payload);

  agentStore.events.on('activity', onActivity);
  agentStore.events.on('log', onLog);
  agentStore.events.on('review', onReview);
  agentStore.events.on('status', onStatus);
  agentStore.events.on('automation', onAutomation);
  agentStore.events.on('logs_cleared', onLogsCleared);
  agentStore.events.on('workflow', onWorkflow);
  agentStore.events.on('workflow_entry', onWorkflowEntry);
  agentStore.events.on('workflow_entry_deleted', onWorkflowEntryDeleted);
  agentStore.events.on('note', onNote);
  agentStore.events.on('note_deleted', onNoteDeleted);
  agentStore.events.on('directory', onDirectory);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(heartbeat);
    agentStore.events.off('activity', onActivity);
    agentStore.events.off('log', onLog);
    agentStore.events.off('review', onReview);
    agentStore.events.off('status', onStatus);
    agentStore.events.off('automation', onAutomation);
    agentStore.events.off('logs_cleared', onLogsCleared);
    agentStore.events.off('workflow', onWorkflow);
    agentStore.events.off('workflow_entry', onWorkflowEntry);
    agentStore.events.off('workflow_entry_deleted', onWorkflowEntryDeleted);
    agentStore.events.off('note', onNote);
    agentStore.events.off('note_deleted', onNoteDeleted);
    agentStore.events.off('directory', onDirectory);
  });
});

// 8. Sanitized Operational Logs
dashboardRouter.get('/logs', (req: Request, res: Response) => {
  const level = req.query.level as string | undefined;
  let filtered = agentStore.logs;
  if (level && level !== 'all') {
    filtered = filtered.filter(l => l.level === level);
  }
  res.json({ logs: filtered });
});

dashboardRouter.delete('/logs', (req: Request, res: Response) => {
  agentStore.clearLogs();
  res.json({ success: true, message: 'Logs cleared.' });
});

// 9. Wipe History & State
dashboardRouter.delete('/history', (req: Request, res: Response) => {
  agentStore.clearHistory();
  res.json({ success: true, message: 'Conversation history cleared.' });
});

// 10. Identity Images API (account/person scoping, metadata, binary streaming & uploads)
dashboardRouter.get('/identity/images', (req: Request, res: Response) => {
  const accountId = typeof req.query.accountId === 'string' ? req.query.accountId : undefined;
  const ownerName = typeof req.query.ownerName === 'string' ? req.query.ownerName : undefined;
  const includeBuiltIn = req.query.includeBuiltIn === '1' || req.query.includeBuiltIn === 'true';
  const includeInline = req.query.inline === '1';

  const scoped = imageRegistry.getImagesForAccount({ accountId, ownerName, includeBuiltIn });
  const images = scoped.map((img) => ({
    filename: img.filename,
    relativePath: img.relativePath,
    sizeBytes: img.sizeBytes,
    mimeType: img.mimeType,
    accountId: img.accountId,
    personName: img.personName,
    personPhone: img.personPhone,
    targetJid: img.targetJid,
    caption: img.caption,
    uploadedAt: img.uploadedAt,
    isBuiltIn: img.isBuiltIn,
    url: `/api/identity/images/${encodeURIComponent(img.filename)}`,
    ...(includeInline ? { dataUrl: imageRegistry.getImageDataUrl(img.filename) } : {}),
  }));

  res.json({
    count: images.length,
    lastSelected: imageRegistry.getLastSelected(),
    images,
  });
});

dashboardRouter.post('/identity/images', (req: Request, res: Response) => {
  const { dataUrl, originalFilename, accountId, personName, personPhone, targetJid, caption } = req.body ?? {};
  if (!dataUrl || typeof dataUrl !== 'string') {
    res.status(400).json({ error: 'Image dataUrl is required.' });
    return;
  }
  if (!personName || typeof personName !== 'string' || !personName.trim()) {
    res.status(400).json({ error: 'Person name is required.' });
    return;
  }

  try {
    const uploaded = imageRegistry.addUploadedImage({
      dataUrl,
      originalFilename,
      accountId,
      personName,
      personPhone,
      targetJid,
      caption,
    });

    agentStore.log(
      'persona',
      'info',
      `IDENTITY_IMAGE_UPLOADED: Added photo for "${uploaded.personName}" (${Math.round(uploaded.sizeBytes / 1024)} KB, ${uploaded.filename}).`
    );

    res.status(201).json({
      success: true,
      image: {
        ...uploaded,
        url: `/api/identity/images/${encodeURIComponent(uploaded.filename)}`,
      },
      images: imageRegistry.getAvailableImages().map((img) => ({
        ...img,
        url: `/api/identity/images/${encodeURIComponent(img.filename)}`,
      })),
    });
  } catch (err: any) {
    res.status(400).json({ error: redactText(err.message || 'Failed to upload image.') });
  }
});

dashboardRouter.patch('/identity/images/:filename', (req: Request, res: Response) => {
  const { filename } = req.params;
  const patch = req.body ?? {};
  const updated = imageRegistry.updateImageAssignment(filename, patch);
  if (!updated) {
    res.status(404).json({ error: 'Identity image not found.' });
    return;
  }
  res.json({
    success: true,
    image: {
      ...updated,
      url: `/api/identity/images/${encodeURIComponent(updated.filename)}`,
    },
  });
});

dashboardRouter.delete('/identity/images/:filename', (req: Request, res: Response) => {
  const { filename } = req.params;
  const ok = imageRegistry.removeUploadedImage(filename);
  if (!ok) {
    res.status(404).json({ error: 'Identity image not found or cannot delete built-in sample.' });
    return;
  }
  agentStore.log('persona', 'info', `IDENTITY_IMAGE_DELETED: Removed image ${filename}.`);
  res.json({ success: true });
});

dashboardRouter.get('/identity/images/:filename', (req: Request, res: Response) => {
  const file = imageRegistry.getImageFile(req.params.filename);
  if (!file) {
    res.status(404).json({ error: 'Identity image not found.' });
    return;
  }

  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Length', String(file.sizeBytes));
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(file.absolutePath);
});

// 11. Greetings & Identity Previews
dashboardRouter.get('/greetings/preview', (req: Request, res: Response) => {
  const ownerName = typeof req.query.ownerName === 'string' ? req.query.ownerName : undefined;
  const agentIdentity = typeof req.query.agentIdentity === 'string' ? req.query.agentIdentity : undefined;
  const ownerOpts = ownerName || agentIdentity ? { ownerName, agentIdentity } : undefined;

  res.json({
    english: {
      full: getGreetingResponse('en', true, false, ownerOpts),
      subsequent: getGreetingResponse('en', false, false, ownerOpts),
      withQuestion: getGreetingResponse('en', true, true, ownerOpts) + "APIs (Application Programming Interfaces) are protocols for software communication...",
    },
    bengali: {
      full: getGreetingResponse('bn', true, false, ownerOpts),
      subsequent: getGreetingResponse('bn', false, false, ownerOpts),
      withQuestion: getGreetingResponse('bn', true, true, ownerOpts) + "API হলো সফটওয়্যার মডিউলসমূহের মধ্যে যোগাযোগের নিয়মাবলী...",
    },
  });
});

// 12. Group Chat Management API
dashboardRouter.get('/groups', (req: Request, res: Response) => {
  res.json({
    config: agentStore.persona.group_chat || {
      enabled: true,
      introduction_enabled: true,
      introduce_once_per_group: true,
      respond_to_direct_mentions: true,
      respond_to_hashtags: true,
      supported_hashtags: ['#Mahmud', '#Nil'],
      respond_to_replies: true,
      respond_to_every_message: false,
      group_memory_isolated: true,
    },
    introducedGroups: groupManager.getIntroducedGroupsList(),
    disabledGroups: groupManager.getDisabledGroupsList(),
  });
});

dashboardRouter.post('/groups/reset-intro', (req: Request, res: Response) => {
  const { groupId } = req.body;
  if (groupId) {
    groupManager.resetGroupIntroduction(groupId);
  } else {
    for (const g of groupManager.getIntroducedGroupsList()) {
      groupManager.resetGroupIntroduction(g);
    }
  }
  res.json({ success: true, introducedGroups: groupManager.getIntroducedGroupsList() });
});

// Toggle group chat globally (ON / OFF)
dashboardRouter.post('/groups/toggle', (req: Request, res: Response) => {
  const { enabled } = req.body;
  if (!agentStore.persona.group_chat) {
    agentStore.persona.group_chat = {
      enabled: true,
      introduction_enabled: true,
      introduce_once_per_group: true,
      respond_to_direct_mentions: true,
      respond_to_hashtags: true,
      supported_hashtags: ['#Mahmud', '#Nil'],
      respond_to_replies: true,
      respond_to_every_message: false,
      group_memory_isolated: true,
    };
  }

  const newState = typeof enabled === 'boolean' ? enabled : !agentStore.persona.group_chat.enabled;
  agentStore.persona.group_chat.enabled = newState;
  try {
    savePersona(agentStore.persona);
  } catch {
    // In-memory fallback
  }

  agentStore.log(
    'persona',
    'info',
    `Group Chat Agent globally switched ${newState ? 'ON - responding to triggers/mentions.' : 'OFF - all group chat messages ignored.'}`
  );
  res.json({ success: true, enabled: newState, config: agentStore.persona.group_chat });
});

// Toggle group chat for a specific group JID
dashboardRouter.post('/groups/toggle-group', (req: Request, res: Response) => {
  const { groupId, disabled } = req.body;
  if (!groupId) {
    res.status(400).json({ error: 'groupId is required' });
    return;
  }

  const isCurrentlyDisabled = groupManager.isGroupDisabled(groupId);
  const targetDisabled = typeof disabled === 'boolean' ? disabled : !isCurrentlyDisabled;
  groupManager.setGroupDisabled(groupId, targetDisabled);

  agentStore.log(
    'persona',
    'info',
    `Group ${redactJid(groupId)} agent responses switched ${targetDisabled ? 'OFF' : 'ON'}.`
  );
  res.json({
    success: true,
    groupId,
    disabled: targetDisabled,
    disabledGroups: groupManager.getDisabledGroupsList(),
  });
});

// 13. Multiple Assigned Users & Device Management API
dashboardRouter.get('/user-profiles', (req: Request, res: Response) => {
  res.json({
    profiles: userProfilesManager.getAll(),
  });
});

dashboardRouter.post('/user-profiles', (req: Request, res: Response) => {
  const { id, name, phone, agentIdentity, deviceLabel, customPrompt, tone, assignedJids } = req.body;
  if (!name || !phone) {
    res.status(400).json({ error: 'Name and phone are required for a user profile.' });
    return;
  }

  const saved = userProfilesManager.createOrUpdate({
    id,
    name,
    phone,
    agentIdentity: agentIdentity || `${name}'s Agent`,
    deviceLabel: deviceLabel || 'Primary Device',
    customPrompt: customPrompt || `You are ${agentIdentity || `${name}'s Agent`}, assisting ${name}.`,
    tone: tone || 'friendly and professional',
    assignedJids: Array.isArray(assignedJids) ? assignedJids : [],
  });

  agentStore.log('persona', 'info', `USER_PROFILE_SAVED: Saved persona profile for ${name} (${phone}) on ${saved.deviceLabel}.`);
  res.json({ success: true, profile: saved, profiles: userProfilesManager.getAll() });
});

dashboardRouter.delete('/user-profiles/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const deleted = userProfilesManager.deleteProfile(id);
  if (!deleted) {
    res.status(400).json({ error: 'Cannot delete primary or non-existent profile.' });
    return;
  }
  agentStore.log('persona', 'info', `USER_PROFILE_DELETED: Removed profile ${id}.`);
  res.json({ success: true, profiles: userProfilesManager.getAll() });
});

// 14. Connected WhatsApp Directory (Live Groups & Contacts Pull)
dashboardRouter.get('/whatsapp/directory', (req: Request, res: Response) => {
  res.json({
    connected: agentStore.client.status === 'connected',
    status: agentStore.client.status,
    ...agentStore.getWhatsAppDirectory(),
  });
});

dashboardRouter.post('/whatsapp/directory/sync', async (req: Request, res: Response) => {
  try {
    await agentStore.client.syncWhatsAppDirectory();
    const dir = agentStore.getWhatsAppDirectory();
    agentStore.events.emit('directory', dir);
    res.json({
      success: true,
      connected: agentStore.client.status === 'connected',
      status: agentStore.client.status,
      ...dir,
    });
  } catch (err: any) {
    res.status(500).json({ error: redactText(err.message) });
  }
});

// 15. Custom Workflows & Homework Tracker APIs
dashboardRouter.get('/workflows', (req: Request, res: Response) => {
  res.json({
    workflows: agentStore.workflows,
    entries: agentStore.workflowEntries,
    templates: WORKFLOW_PATTERN_TEMPLATES,
  });
});

dashboardRouter.post('/workflows', (req: Request, res: Response) => {
  const body = req.body ?? {};
  if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
    res.status(400).json({ error: 'Workflow name is required.' });
    return;
  }

  const wf = agentStore.upsertWorkflow({
    id: typeof body.id === 'string' ? body.id : undefined,
    accountId: typeof body.accountId === 'string' ? body.accountId.trim().slice(0, 120) : undefined,
    accountPhone: typeof body.accountPhone === 'string' ? body.accountPhone.trim().slice(0, 40) : undefined,
    name: body.name,
    description: typeof body.description === 'string' ? body.description : '',
    enabled: typeof body.enabled === 'boolean' ? body.enabled : true,
    pattern: ['homework', 'save_info', 'collect_list', 'custom_instruction'].includes(body.pattern)
      ? body.pattern
      : 'custom_instruction',
    audience: body.audience === 'for_users' ? 'for_users' : 'private_owner',
    replyMode: ['silent', 'acknowledge', 'ai_reply'].includes(body.replyMode)
      ? body.replyMode
      : 'silent',
    targetMode: ['selected_chats', 'all_groups', 'all_chats'].includes(body.targetMode)
      ? body.targetMode
      : 'selected_chats',
    selectedChats: Array.isArray(body.selectedChats)
      ? body.selectedChats
          .filter((c: any) => c && typeof c.jid === 'string' && typeof c.name === 'string')
          .map((c: any) => ({
            jid: c.jid.trim(),
            name: c.name.trim(),
            isGroup: Boolean(c.isGroup || c.jid.endsWith('@g.us')),
          }))
      : [],
    triggerMode: ['hashtags', 'keywords', 'all_messages'].includes(body.triggerMode)
      ? body.triggerMode
      : 'hashtags',
    triggerTags: Array.isArray(body.triggerTags)
      ? body.triggerTags.map((t: any) => String(t).trim()).filter(Boolean)
      : [],
    queryTags: Array.isArray(body.queryTags)
      ? body.queryTags.map((t: any) => String(t).trim()).filter(Boolean)
      : [],
    instructionPrompt: typeof body.instructionPrompt === 'string' ? body.instructionPrompt : '',
    captureOwnMessages: Boolean(body.captureOwnMessages),
  });

  agentStore.log(
    'persona',
    'info',
    `WORKFLOW_SAVED: "${wf.name}" (${wf.pattern}, ${wf.audience === 'private_owner' ? 'Private/Owner' : 'For Users'}, ${wf.replyMode}).`
  );
  res.json({ success: true, workflow: wf, workflows: agentStore.workflows });
});

dashboardRouter.patch('/workflows/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const existing = agentStore.workflows.find((w) => w.id === id);
  if (!existing) {
    res.status(404).json({ error: 'Workflow not found.' });
    return;
  }
  const patch = req.body ?? {};
  const updated = agentStore.upsertWorkflow({
    ...existing,
    ...patch,
    id: existing.id,
  });
  agentStore.log(
    'persona',
    'info',
    `WORKFLOW_UPDATED: "${updated.name}" (${updated.enabled ? 'ENABLED' : 'PAUSED'}).`
  );
  res.json({ success: true, workflow: updated, workflows: agentStore.workflows });
});

dashboardRouter.delete('/workflows/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const ok = agentStore.deleteWorkflow(id);
  if (!ok) {
    res.status(404).json({ error: 'Workflow not found.' });
    return;
  }
  agentStore.log('persona', 'info', `WORKFLOW_DELETED: Removed workflow ${id}.`);
  res.json({ success: true, workflows: agentStore.workflows });
});

dashboardRouter.get('/workflows/entries', (req: Request, res: Response) => {
  res.json({ entries: agentStore.workflowEntries });
});

dashboardRouter.patch('/workflows/entries/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const { status } = req.body ?? {};
  const validStatuses: WorkflowEntryStatus[] = ['new', 'reviewed', 'completed', 'archived'];
  if (!validStatuses.includes(status)) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  const updated = agentStore.updateWorkflowEntryStatus(id, status);
  if (!updated) {
    res.status(404).json({ error: 'Workflow entry not found.' });
    return;
  }
  res.json({ success: true, entry: updated });
});

dashboardRouter.delete('/workflows/entries/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const ok = agentStore.deleteWorkflowEntry(id);
  if (!ok) {
    res.status(404).json({ error: 'Workflow entry not found.' });
    return;
  }
  res.json({ success: true });
});

dashboardRouter.post('/workflows/:id/test', async (req: Request, res: Response) => {
  const { id } = req.params;
  const wf = agentStore.workflows.find((w) => w.id === id);
  if (!wf) {
    res.status(404).json({ error: 'Workflow not found.' });
    return;
  }
  const { messageText, senderName, chatJid, chatName } = req.body ?? {};
  if (!messageText || typeof messageText !== 'string' || !messageText.trim()) {
    res.status(400).json({ error: 'Sample messageText is required.' });
    return;
  }

  const target =
    (chatJid && wf.selectedChats.find((c) => c.jid === chatJid)) || wf.selectedChats[0];
  const jid = target?.jid || (typeof chatJid === 'string' && chatJid) || 'sample_group@g.us';
  const resolvedName =
    target?.name ||
    (typeof chatName === 'string' && chatName.trim()) ||
    agentStore.resolveGroupName(jid);

  const syntheticNorm = {
    id: `WF_TEST_${Date.now()}`,
    remoteJid: jid,
    senderPhone: '0000000000',
    senderName: typeof senderName === 'string' && senderName.trim() ? senderName.trim() : 'Classmate',
    text: messageText.trim(),
    timestamp: Date.now(),
    isGroup: jid.endsWith('@g.us') || Boolean(target?.isGroup),
    isFromMe: false,
  };

  const matches = findMatchingWorkflows([wf], syntheticNorm, resolvedName);
  const triggerMatched = matches[0]?.triggerMatched || wf.triggerTags[0] || 'manual_run';

  const extracted = await extractWorkflowEntrySummary({
    workflow: wf,
    norm: syntheticNorm,
    groupName: resolvedName,
    triggerMatched,
    provider: agentStore.provider,
    ownerName: agentStore.persona.assistant?.owner_name || 'Owner',
  });

  const savedEntry = agentStore.recordWorkflowEntry({
    accountId: wf.accountId,
    accountPhone: wf.accountPhone,
    workflowId: wf.id,
    workflowName: wf.name,
    pattern: wf.pattern,
    audience: wf.audience,
    ...extracted.entryData,
    replySent: extracted.replyText || '',
    status: 'new',
  });

  if (wf.id === 'wf_notes_8801938463001' || wf.pattern === 'save_info') {
    agentStore.upsertNote({
      id: `note_${savedEntry.id}`,
      accountId: wf.accountId,
      accountPhone: wf.accountPhone,
      title: savedEntry.subject || 'WhatsApp Note',
      content: savedEntry.fullSummary || savedEntry.rawMessage,
      source: 'whatsapp',
      sourceName: resolvedName || savedEntry.senderName,
      pinned: false,
    });
  }

  res.json({
    success: true,
    matchedTrigger: matches.length > 0,
    entry: savedEntry,
    replyText: extracted.replyText,
  });
});

// 16. Save Notes APIs (Website + WhatsApp Save Notes Storage)
dashboardRouter.get('/notes', (req: Request, res: Response) => {
  res.json({ notes: agentStore.savedNotes });
});

dashboardRouter.post('/notes', (req: Request, res: Response) => {
  const { id, accountId, accountPhone, title, content, source, sourceName, pinned } = req.body ?? {};
  if (
    (!title || typeof title !== 'string' || !title.trim()) &&
    (!content || typeof content !== 'string' || !content.trim())
  ) {
    res.status(400).json({ error: 'Note title or content is required.' });
    return;
  }

  const note = agentStore.upsertNote({
    id: typeof id === 'string' ? id : undefined,
    accountId: typeof accountId === 'string' ? accountId.trim().slice(0, 120) : undefined,
    accountPhone: typeof accountPhone === 'string' ? accountPhone.trim().slice(0, 40) : undefined,
    title: typeof title === 'string' && title.trim() ? title : String(content).slice(0, 60),
    content: typeof content === 'string' && content.trim() ? content : String(title),
    source: source === 'whatsapp' ? 'whatsapp' : 'website',
    sourceName: typeof sourceName === 'string' ? sourceName : 'Website Console',
    pinned: typeof pinned === 'boolean' ? pinned : undefined,
  });

  agentStore.log('persona', 'info', `NOTE_SAVED: "${note.title}" (${note.source}).`);
  res.json({ success: true, note, notes: agentStore.savedNotes });
});

dashboardRouter.patch('/notes/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const existing = agentStore.savedNotes.find((n) => n.id === id);
  if (!existing) {
    res.status(404).json({ error: 'Note not found.' });
    return;
  }
  const { title, content, pinned } = req.body ?? {};
  const updated = agentStore.upsertNote({
    id: existing.id,
    title: typeof title === 'string' ? title : existing.title,
    content: typeof content === 'string' ? content : existing.content,
    source: existing.source,
    sourceName: existing.sourceName,
    pinned: typeof pinned === 'boolean' ? pinned : existing.pinned,
  });
  res.json({ success: true, note: updated, notes: agentStore.savedNotes });
});

dashboardRouter.delete('/notes/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const ok = agentStore.deleteNote(id);
  if (!ok) {
    res.status(404).json({ error: 'Note not found.' });
    return;
  }
  agentStore.log('persona', 'info', `NOTE_DELETED: Removed note ${id}.`);
  res.json({ success: true, notes: agentStore.savedNotes });
});

// 17. Workspace Accounts & Per-Account Ledger Disk Persistence
function getWorkspaceDbPath(): string {
  const custom = process.env.WORKSPACE_DB_FILE;
  return custom
    ? path.resolve(process.cwd(), custom)
    : path.resolve(process.cwd(), 'data', 'workspace_db.json');
}

function readWorkspaceDbFromDisk(): Record<string, unknown> | null {
  try {
    const filePath = getWorkspaceDbPath();
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

dashboardRouter.get('/workspace/db', (_req: Request, res: Response) => {
  const db = readWorkspaceDbFromDisk();
  res.json({ exists: Boolean(db), db });
});

dashboardRouter.put('/workspace/db', (req: Request, res: Response) => {
  const body = req.body ?? {};
  const payload = body.db && typeof body.db === 'object' ? body.db : body;
  if (!payload || typeof payload !== 'object' || typeof payload.accounts !== 'object') {
    res.status(400).json({ error: 'Valid workspace database object is required.' });
    return;
  }

  const sanitized = {
    users: payload.users && typeof payload.users === 'object' ? payload.users : {},
    accounts: payload.accounts && typeof payload.accounts === 'object' ? payload.accounts : {},
    messages: payload.messages && typeof payload.messages === 'object' ? payload.messages : {},
    logs: payload.logs && typeof payload.logs === 'object' ? payload.logs : {},
    contactRules: payload.contactRules && typeof payload.contactRules === 'object' ? payload.contactRules : {},
    workflows: payload.workflows && typeof payload.workflows === 'object' ? payload.workflows : {},
    workflowEntries:
      payload.workflowEntries && typeof payload.workflowEntries === 'object' ? payload.workflowEntries : {},
    notes: payload.notes && typeof payload.notes === 'object' ? payload.notes : {},
    deletedAccountIds:
      payload.deletedAccountIds && typeof payload.deletedAccountIds === 'object'
        ? payload.deletedAccountIds
        : {},
    savedAt: Date.now(),
  };

  try {
    const filePath = getWorkspaceDbPath();
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(sanitized, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
    res.json({ success: true, savedAt: sanitized.savedAt });
  } catch (err: any) {
    res.status(500).json({ error: redactText(err?.message || 'Failed to save workspace database.') });
  }
});





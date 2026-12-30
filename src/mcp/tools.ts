import { agentStore } from '../dashboard/store.js';
import { checkSensitiveEscalation, generatePersonaResponse } from '../ai/generate.js';
import {
  ALLOWED_GEMINI_MODEL_IDS,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GROQ_MODEL,
  DEFAULT_GROQ_VISION_MODEL,
  GEMINI_MODELS,
  GROQ_MODELS,
  type AIProviderType,
} from '../ai/provider.js';
import { detectGreetingIntent } from '../greetings/detector.js';
import { getGreetingResponse } from '../greetings/responses.js';
import { detectIdentityIntent } from '../identity/detector.js';
import { getIdentityResponse } from '../identity/identity-response.js';
import { imageRegistry } from '../media/image-registry.js';
import { groupManager } from '../groups/manager.js';
import { userProfilesManager } from '../persona/profiles.js';
import { saveAppConfig, savePersona } from '../persona/loader.js';
import { redactPhone, redactText } from '../security/redactor.js';
import {
  buildLatestHomeworkReply,
  WORKFLOW_PATTERN_TEMPLATES,
  type WorkflowEntryStatus,
} from '../workflows/engine.js';
import type { AuthorizedAccountSnapshot, McpScope } from './oauth.js';

export interface McpToolExecutionContext {
  account: AuthorizedAccountSnapshot;
  grantedScopes: McpScope[];
  clientName: string;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  requiredScope: McpScope;
  accessibilityTier: 'read' | 'standard' | 'elevated';
  category:
    | 'Dashboard & Status'
    | 'Messages & Chats'
    | 'Messaging Actions'
    | 'VibeAgent AI'
    | 'Workflows & Homework'
    | 'Save Notes'
    | 'Automation & Safety';
  inputSchema: {
    type: 'object';
    properties: Record<string, any>;
    required?: string[];
  };
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
  };
  handler: (args: Record<string, any>, ctx: McpToolExecutionContext) => Promise<any> | any;
}

function normalizeTargetJid(jidOrPhone: unknown): string {
  const raw = String(jidOrPhone ?? '').trim();
  if (!raw) return '';
  if (raw.includes('@')) return raw;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return `${digits}@s.whatsapp.net`;
}

function safeLimit(val: unknown, def = 25, max = 100): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return def;
  return Math.min(max, Math.floor(n));
}

function findMessageByIdOrPrefix(id: string) {
  const clean = id.startsWith('srv_') ? id.slice(4) : id;
  return agentStore.activityMessages.find((m) => m.id === id || m.id === clean);
}

export const MCP_TOOLS: McpToolDefinition[] = [
  // =========================================================================
  // GROUP A (1–10): mcp:read · Dashboard, Telemetry & Configuration
  // =========================================================================
  {
    name: 'get_account_dashboard',
    description:
      'Get the complete live dashboard overview for the authorized VibeAgent WhatsApp account, including WhatsApp connection state, automation toggles, message counters, workflows, notes, and active AI model.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Dashboard & Status',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (_args, ctx) => {
      const msgs = agentStore.activityMessages;
      const receivedCount = msgs.filter((m) => m.direction === 'received').length;
      const sentCount = msgs.filter((m) => m.direction === 'sent').length;
      const heldCount = msgs.filter((m) => m.direction === 'held' && m.status === 'held').length;
      return {
        authorizedAccount: ctx.account,
        whatsapp: {
          status: agentStore.client.status,
          connectedUser: agentStore.client.connectedUser,
          directoryGroups: agentStore.getWhatsAppDirectory().groups.length,
          directoryContacts: agentStore.getWhatsAppDirectory().contacts.length,
        },
        automation: {
          isAutoReplyEnabled: agentStore.isAutoReplyEnabled,
          isEmergencyStop: agentStore.isEmergencyStop,
          isReceiveOnlyMode: agentStore.isReceiveOnlyMode,
          autoResumeAt: agentStore.autoResumeAt,
        },
        aiProvider: {
          type: agentStore.provider.getProviderType(),
          model: agentStore.provider.getModel(),
          visionModel: agentStore.provider.getVisionModel(),
          hasApiKey: agentStore.provider.hasApiKey(),
        },
        stats: {
          receivedMessages: receivedCount,
          sentMessages: sentCount,
          activeHeldMessages: heldCount,
          pendingReviewQueue: agentStore.reviewQueue.filter((r) => r.status === 'pending').length,
          totalTrackedContacts: agentStore.contacts.size,
          activeWorkflows: agentStore.workflows.filter((w) => w.enabled).length,
          capturedWorkflowEntries: agentStore.workflowEntries.length,
          savedNotesCount: agentStore.savedNotes.length,
        },
        grantedScopes: ctx.grantedScopes,
        timestamp: Date.now(),
      };
    },
  },
  {
    name: 'get_whatsapp_connection_status',
    description:
      'Inspect real Baileys WhatsApp WebSocket link status, connected phone JID, QR/pairing state, and synced directory counts.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Dashboard & Status',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: () => {
      const dir = agentStore.getWhatsAppDirectory();
      return {
        connectorType: agentStore.connectorType,
        status: agentStore.client.status,
        connectedUser: agentStore.client.connectedUser,
        hasQrPending: Boolean(agentStore.client.qrDataUrl),
        hasPairingCodePending: Boolean(agentStore.client.pairingCode),
        groupsCached: dir.groups.length,
        contactsCached: dir.contacts.length,
      };
    },
  },
  {
    name: 'get_automation_state',
    description:
      'Read current auto-reply pause state, Emergency Stop flag, Receive & Save Only Mode flag, and scheduled auto-resume timestamp.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Dashboard & Status',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: () => ({
      isAutoReplyEnabled: agentStore.isAutoReplyEnabled,
      isEmergencyStop: agentStore.isEmergencyStop,
      isReceiveOnlyMode: agentStore.isReceiveOnlyMode,
      autoResumeAt: agentStore.autoResumeAt,
      autoResumeIso: agentStore.autoResumeAt
        ? new Date(agentStore.autoResumeAt).toISOString()
        : null,
    }),
  },
  {
    name: 'get_message_statistics',
    description:
      'Get breakdown of received, sent, held, approved, rejected, direct vs group messages, and top active senders.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Dashboard & Status',
    inputSchema: {
      type: 'object',
      properties: {
        hoursBack: {
          type: 'number',
          description: 'Optional rolling time window in hours (default: all persisted history).',
        },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const hoursBack = Number(args.hoursBack);
      const cutoff =
        Number.isFinite(hoursBack) && hoursBack > 0 ? Date.now() - hoursBack * 3_600_000 : 0;
      const items = cutoff
        ? agentStore.activityMessages.filter((m) => m.timestamp >= cutoff)
        : agentStore.activityMessages;
      const topContacts = Array.from(agentStore.contacts.values())
        .sort((a, b) => b.messageCount - a.messageCount)
        .slice(0, 10)
        .map((c) => ({
          jid: c.jid,
          name: c.name,
          phoneMasked: redactPhone(c.phone),
          policy: c.policy,
          enabled: c.enabled,
          messageCount: c.messageCount,
          lastSeen: c.lastSeen,
        }));
      return {
        windowHours: cutoff ? hoursBack : 'all',
        total: items.length,
        received: items.filter((m) => m.direction === 'received').length,
        sent: items.filter((m) => m.direction === 'sent').length,
        held: items.filter((m) => m.direction === 'held' && m.status === 'held').length,
        approved: items.filter((m) => m.status === 'approved').length,
        rejected: items.filter((m) => m.status === 'rejected').length,
        directMessages: items.filter((m) => m.chatType === 'direct').length,
        groupMessages: items.filter((m) => m.chatType === 'group').length,
        topContacts,
      };
    },
  },
  {
    name: 'get_persona_configuration',
    description:
      'Retrieve VibeAgent persona identity, communication style, tone, language, greeting config, and group chat behavior.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Dashboard & Status',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: () => ({
      assistant: agentStore.persona.assistant,
      communication: agentStore.persona.communication,
      automation: agentStore.persona.automation,
      greetings: agentStore.persona.greetings,
      identity_system: agentStore.persona.identity_system,
      group_chat: agentStore.persona.group_chat,
    }),
  },
  {
    name: 'get_ai_provider_status',
    description:
      'Check which VibeAgent Provided AI backend and model is currently active (Gemini / Groq) and list supported models.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Dashboard & Status',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: () => ({
      activeProvider: agentStore.provider.getProviderType(),
      activeModel: agentStore.provider.getModel(),
      visionModel: agentStore.provider.getVisionModel(),
      hasKey: agentStore.provider.hasApiKey(),
      hasGeminiKey: agentStore.provider.hasGeminiKey(),
      hasGroqKey: agentStore.provider.hasGroqKey(),
      availableModels: { gemini: GEMINI_MODELS, groq: GROQ_MODELS },
    }),
  },
  {
    name: 'list_audit_logs',
    description:
      'List VibeAgent operational, WhatsApp, AI, and security audit logs filtered by level or category.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Dashboard & Status',
    inputSchema: {
      type: 'object',
      properties: {
        level: { type: 'string', enum: ['all', 'info', 'warn', 'error', 'security'] },
        category: { type: 'string', enum: ['all', 'whatsapp', 'ai', 'security', 'persona', 'system'] },
        limit: { type: 'number', description: 'Max logs to return (default 30, max 100).' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const limit = safeLimit(args.limit, 30, 100);
      const level = args.level && args.level !== 'all' ? String(args.level) : null;
      const category = args.category && args.category !== 'all' ? String(args.category) : null;
      const filtered = agentStore.logs.filter((l) => {
        if (level && l.level !== level) return false;
        if (category && l.category !== category) return false;
        return true;
      });
      return {
        totalMatched: filtered.length,
        logs: filtered.slice(0, limit),
      };
    },
  },
  {
    name: 'list_user_profiles',
    description: 'List multi-user / multi-device persona profiles stored on this VibeAgent workspace.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Dashboard & Status',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: () => ({
      profiles: userProfilesManager.getAll(),
    }),
  },
  {
    name: 'list_identity_images',
    description: 'List available identity disclosure image filenames and per-person metadata.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Dashboard & Status',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: () => {
      const images = imageRegistry.getAvailableImages().map((img) => ({
        filename: img.filename,
        sizeBytes: img.sizeBytes,
        mimeType: img.mimeType,
        accountId: img.accountId,
        personName: img.personName,
        personPhone: img.personPhone,
        targetJid: img.targetJid,
        caption: img.caption,
        isBuiltIn: img.isBuiltIn,
        url: `/api/identity/images/${encodeURIComponent(img.filename)}`,
      }));
      return {
        count: images.length,
        lastSelected: imageRegistry.getLastSelected(),
        images,
      };
    },
  },
  {
    name: 'get_agent_health_snapshot',
    description: 'Inspect server uptime, start time, active event listeners, and workflow/note storage metrics.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Dashboard & Status',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: () => ({
      healthy: true,
      uptimeSeconds: Math.floor((Date.now() - agentStore.serverStartTime) / 1000),
      serverStartTime: agentStore.serverStartTime,
      activityLedgerSize: agentStore.activityMessages.length,
      conversationThreads: agentStore.conversationHistory.size,
      workflowsCount: agentStore.workflows.length,
      savedNotesCount: agentStore.savedNotes.length,
    }),
  },

  // =========================================================================
  // GROUP B (11–20): mcp:read · WhatsApp Messages, Chats & Contacts Read
  // =========================================================================
  {
    name: 'list_received_messages',
    description:
      'List WhatsApp messages received on the connected account, optionally filtered by sender/contact JID, chatType (direct/group), or keyword.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Messages & Chats',
    inputSchema: {
      type: 'object',
      properties: {
        chatType: { type: 'string', enum: ['all', 'direct', 'group'] },
        remoteJid: { type: 'string' },
        search: { type: 'string' },
        limit: { type: 'number' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const limit = safeLimit(args.limit, 25, 100);
      const q = String(args.search || '').trim().toLowerCase();
      const targetJid = args.remoteJid ? String(args.remoteJid).trim() : '';
      const chatType = args.chatType && args.chatType !== 'all' ? String(args.chatType) : '';

      const list = agentStore.activityMessages.filter((m) => {
        if (m.direction !== 'received') return false;
        if (chatType && m.chatType !== chatType) return false;
        if (targetJid && !m.remoteJid.includes(targetJid)) return false;
        if (q) {
          const hay = `${m.senderName} ${m.groupName} ${m.body} ${m.reason}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      return { totalMatched: list.length, messages: list.slice(0, limit) };
    },
  },
  {
    name: 'list_sent_messages',
    description: 'List replies and messages sent from the authorized VibeAgent WhatsApp account.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Messages & Chats',
    inputSchema: {
      type: 'object',
      properties: {
        remoteJid: { type: 'string' },
        search: { type: 'string' },
        limit: { type: 'number' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const limit = safeLimit(args.limit, 25, 100);
      const q = String(args.search || '').trim().toLowerCase();
      const targetJid = args.remoteJid ? String(args.remoteJid).trim() : '';
      const list = agentStore.activityMessages.filter((m) => {
        if (m.direction !== 'sent') return false;
        if (targetJid && !m.remoteJid.includes(targetJid)) return false;
        if (q) {
          const hay = `${m.senderName} ${m.groupName} ${m.body} ${m.suggestedReply}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      return { totalMatched: list.length, messages: list.slice(0, limit) };
    },
  },
  {
    name: 'list_held_messages',
    description:
      'List all held WhatsApp messages (emergencies, money requests, item requests, or messages held while automation is paused).',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Messages & Chats',
    inputSchema: {
      type: 'object',
      properties: {
        includeResolved: { type: 'boolean', description: 'Include cleared/approved/rejected holds.' },
        limit: { type: 'number' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const limit = safeLimit(args.limit, 30, 100);
      const includeResolved = Boolean(args.includeResolved);
      const list = agentStore.activityMessages.filter((m) => {
        if (includeResolved) {
          return m.direction === 'held' || m.status === 'held';
        }
        return m.direction === 'held' && m.status === 'held';
      });
      return { totalMatched: list.length, messages: list.slice(0, limit) };
    },
  },
  {
    name: 'search_messages',
    description: 'Search across all received, sent, and held messages by text query, phone, sender, or group name.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Messages & Chats',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Keyword or phrase to search for.' },
        direction: { type: 'string', enum: ['all', 'received', 'sent', 'held'] },
        limit: { type: 'number' },
      },
      required: ['query'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const q = String(args.query || '').trim().toLowerCase();
      const limit = safeLimit(args.limit, 25, 100);
      const dir = args.direction && args.direction !== 'all' ? String(args.direction) : '';
      const list = agentStore.activityMessages.filter((m) => {
        if (dir && m.direction !== dir) return false;
        if (!q) return true;
        return `${m.senderName} ${m.senderPhone} ${m.groupName} ${m.body} ${m.suggestedReply} ${m.reason}`
          .toLowerCase()
          .includes(q);
      });
      return { query: args.query, totalMatched: list.length, messages: list.slice(0, limit) };
    },
  },
  {
    name: 'get_conversation_thread',
    description:
      'Retrieve full conversation history turns and activity records for a specific WhatsApp contact or group JID/phone.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Messages & Chats',
    inputSchema: {
      type: 'object',
      properties: {
        jidOrPhone: { type: 'string', description: 'WhatsApp JID or phone number.' },
        limit: { type: 'number' },
      },
      required: ['jidOrPhone'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const jid = normalizeTargetJid(args.jidOrPhone);
      const limit = safeLimit(args.limit, 40, 100);
      const turns = (agentStore.conversationHistory.get(jid) || []).slice(-limit);
      const activity = agentStore.activityMessages
        .filter((m) => m.remoteJid === jid || m.remoteJid.includes(String(args.jidOrPhone)))
        .slice(0, limit);
      const contact = agentStore.contacts.get(jid) || null;
      return { jid, contact, turns, activity };
    },
  },
  {
    name: 'list_chats_and_contacts',
    description: 'List merged WhatsApp contacts & chats connected to this account with policy & message counts.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Messages & Chats',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string' },
        onlyGroups: { type: 'boolean' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const dir = agentStore.getWhatsAppDirectory();
      const q = String(args.search || '').trim().toLowerCase();
      const onlyGroups = Boolean(args.onlyGroups);
      let items = onlyGroups ? dir.groups : dir.all;
      if (q) {
        items = items.filter(
          (i) =>
            i.name.toLowerCase().includes(q) ||
            i.phone.toLowerCase().includes(q) ||
            i.jid.toLowerCase().includes(q)
        );
      }
      const enriched = items.map((item) => {
        const policy = agentStore.contacts.get(item.jid);
        return {
          ...item,
          enabled: policy?.enabled ?? true,
          policy: policy?.policy ?? 'auto',
          messageCount: policy?.messageCount ?? 0,
        };
      });
      return { total: enriched.length, chats: enriched };
    },
  },
  {
    name: 'list_whatsapp_groups',
    description: 'List all known WhatsApp groups connected to the account, participant counts, and group agent flags.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Messages & Chats',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: () => {
      const groups = agentStore.getWhatsAppDirectory().groups.map((g) => ({
        ...g,
        introduced: groupManager.isGroupIntroduced(g.jid),
        disabled: groupManager.isGroupDisabled(g.jid),
      }));
      return {
        globalEnabled: agentStore.persona.group_chat?.enabled ?? true,
        supportedHashtags: agentStore.persona.group_chat?.supported_hashtags ?? ['#Mahmud', '#Nil'],
        groups,
      };
    },
  },
  {
    name: 'get_contact_details',
    description: 'Inspect policy, custom prompt, cooldown, and active hold info for a specific contact.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Messages & Chats',
    inputSchema: {
      type: 'object',
      properties: { jidOrPhone: { type: 'string' } },
      required: ['jidOrPhone'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const jid = normalizeTargetJid(args.jidOrPhone);
      const contact = agentStore.contacts.get(jid);
      const directoryEntry = agentStore.directory.get(jid) || agentStore.client.directory.get(jid);
      const activeHold = agentStore.getActiveHoldForJid(jid);
      const assignedProfile = contact?.assignedUserId
        ? userProfilesManager.getById(contact.assignedUserId)
        : userProfilesManager.findForJid(jid);
      return {
        jid,
        contact: contact || null,
        directoryEntry: directoryEntry || null,
        activeHold,
        assignedProfile: assignedProfile || null,
      };
    },
  },
  {
    name: 'list_review_queue',
    description: 'List items in the owner human-review queue.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Messages & Chats',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['all', 'pending', 'approved', 'rejected'] },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const status = args.status && args.status !== 'all' ? String(args.status) : null;
      const items = status
        ? agentStore.reviewQueue.filter((r) => r.status === status)
        : agentStore.reviewQueue;
      return { total: items.length, items };
    },
  },
  {
    name: 'get_recent_activity_feed',
    description:
      'Combined live snapshot of recent inbound/outbound/held messages, captured workflow entries, and saved notes.',
    requiredScope: 'mcp:read',
    accessibilityTier: 'read',
    category: 'Messages & Chats',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number' } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const limit = safeLimit(args.limit, 15, 50);
      return {
        messages: agentStore.activityMessages.slice(0, limit),
        workflowEntries: agentStore.workflowEntries.slice(0, limit),
        savedNotes: agentStore.savedNotes.slice(0, limit),
        logs: agentStore.logs.slice(0, limit),
      };
    },
  },

  // =========================================================================
  // GROUP C (21–30): mcp:messages · Messaging, Replies & Contact Management
  // =========================================================================
  {
    name: 'send_whatsapp_message',
    description:
      'Send a text message from the authorized WhatsApp account to a contact JID, group JID, or phone number.',
    requiredScope: 'mcp:messages',
    accessibilityTier: 'standard',
    category: 'Messaging Actions',
    inputSchema: {
      type: 'object',
      properties: {
        to: { type: 'string', description: 'Recipient WhatsApp JID or phone number with country code.' },
        message: { type: 'string', description: 'Message text to send.' },
        reason: { type: 'string', description: 'Optional audit reason label.' },
      },
      required: ['to', 'message'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    handler: async (args, ctx) => {
      const jid = normalizeTargetJid(args.to);
      const text = String(args.message || '').trim();
      if (!jid || !text) {
        throw new Error('Both recipient ("to") and non-empty "message" are required.');
      }
      if (agentStore.isEmergencyStop) {
        throw new Error('Emergency Stop is active — outbound MCP messaging is paused.');
      }

      const contact = agentStore.getOrCreateContact(jid);
      let delivered = false;
      if (agentStore.client.status === 'connected') {
        await agentStore.client.sendMessage(jid, text);
        agentStore.rateLimiter.recordReply(jid);
        delivered = true;
      }

      agentStore.recordConversation(jid, {
        role: 'assistant',
        content: text,
        timestamp: Date.now(),
      });

      const entry = agentStore.recordActivityMessage({
        id: `mcp_sent_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        direction: 'sent',
        senderName: contact.name,
        senderPhone: contact.phone,
        remoteJid: jid,
        chatType: jid.endsWith('@g.us') ? 'group' : 'direct',
        groupName: jid.endsWith('@g.us') ? agentStore.resolveGroupName(jid) : '',
        body: '[MCP Agent Outbound]',
        suggestedReply: text,
        status: delivered ? 'delivered' : 'logged',
        reason: String(args.reason || `Sent via MCP client (${ctx.clientName})`),
      });

      agentStore.log(
        'whatsapp',
        'info',
        `MCP_MESSAGE_SENT [${ctx.clientName}]: Sent message to ${contact.name} (${delivered ? 'delivered via Baileys' : 'logged while offline'}).`
      );

      return {
        success: true,
        delivered,
        whatsappStatus: agentStore.client.status,
        remoteJid: jid,
        record: entry,
      };
    },
  },
  {
    name: 'reply_to_contact',
    description:
      'Reply to a contact/group. Provide explicit "replyText", or pass "incomingPrompt" to generate a VibeAgent AI reply and send it immediately.',
    requiredScope: 'mcp:messages',
    accessibilityTier: 'standard',
    category: 'Messaging Actions',
    inputSchema: {
      type: 'object',
      properties: {
        jidOrPhone: { type: 'string' },
        replyText: { type: 'string', description: 'Exact text to send (optional if incomingPrompt provided).' },
        incomingPrompt: {
          type: 'string',
          description: 'If replyText is omitted, generate a persona AI reply for this prompt/message.',
        },
        customInstruction: { type: 'string' },
      },
      required: ['jidOrPhone'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    handler: async (args, ctx) => {
      const jid = normalizeTargetJid(args.jidOrPhone);
      if (!jid) throw new Error('Valid jidOrPhone is required.');
      if (agentStore.isEmergencyStop) {
        throw new Error('Emergency Stop is active — cannot send replies.');
      }
      const contact = agentStore.getOrCreateContact(jid);
      let finalReply = String(args.replyText || '').trim();
      if (!finalReply) {
        const prompt = String(args.incomingPrompt || '').trim();
        if (!prompt) {
          throw new Error('Provide either replyText or incomingPrompt.');
        }
        finalReply = await generatePersonaResponse({
          persona: agentStore.persona,
          provider: agentStore.provider,
          incomingText: prompt,
          senderName: contact.name,
          history: agentStore.conversationHistory.get(jid) || [],
          customContactRule: args.customInstruction ? String(args.customInstruction) : contact.customPrompt,
        });
      }

      let delivered = false;
      if (agentStore.client.status === 'connected') {
        await agentStore.client.sendMessage(jid, finalReply);
        agentStore.rateLimiter.recordReply(jid);
        delivered = true;
      }

      agentStore.recordConversation(jid, {
        role: 'assistant',
        content: finalReply,
        timestamp: Date.now(),
      });

      const entry = agentStore.recordActivityMessage({
        id: `mcp_reply_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        direction: 'sent',
        senderName: contact.name,
        senderPhone: contact.phone,
        remoteJid: jid,
        chatType: jid.endsWith('@g.us') ? 'group' : 'direct',
        groupName: jid.endsWith('@g.us') ? agentStore.resolveGroupName(jid) : '',
        body: String(args.incomingPrompt || '[MCP Direct Reply]'),
        suggestedReply: finalReply,
        status: delivered ? 'delivered' : 'logged',
        reason: `MCP reply (${ctx.clientName})`,
      });

      return { success: true, delivered, replyText: finalReply, record: entry };
    },
  },
  {
    name: 'approve_held_message',
    description: 'Approve a held message (with optional editedReply) and send it to the contact.',
    requiredScope: 'mcp:messages',
    accessibilityTier: 'standard',
    category: 'Messaging Actions',
    inputSchema: {
      type: 'object',
      properties: {
        messageId: { type: 'string' },
        editedReply: { type: 'string' },
      },
      required: ['messageId'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    handler: async (args) => {
      const msg = findMessageByIdOrPrefix(String(args.messageId || ''));
      if (!msg) throw new Error('Held activity message not found.');
      const finalReply =
        typeof args.editedReply === 'string' && args.editedReply.trim()
          ? args.editedReply.trim()
          : msg.suggestedReply;
      let delivered = false;
      if (agentStore.client.status === 'connected' && msg.remoteJid && finalReply) {
        await agentStore.client.sendMessage(msg.remoteJid, finalReply);
        delivered = true;
      }
      const updated = agentStore.updateActivityMessageStatus(msg.id, {
        direction: 'sent',
        status: 'approved',
        suggestedReply: finalReply,
      });
      const review = agentStore.reviewQueue.find((r) => r.messageId === msg.id);
      if (review) agentStore.updateReviewItemStatus(review.id, 'approved');
      return { success: true, delivered, message: updated };
    },
  },
  {
    name: 'reject_held_message',
    description: 'Reject a held message or suggested reply without delivering anything to WhatsApp.',
    requiredScope: 'mcp:messages',
    accessibilityTier: 'standard',
    category: 'Messaging Actions',
    inputSchema: {
      type: 'object',
      properties: { messageId: { type: 'string' } },
      required: ['messageId'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const msg = findMessageByIdOrPrefix(String(args.messageId || ''));
      if (!msg) throw new Error('Held activity message not found.');
      const updated = agentStore.updateActivityMessageStatus(msg.id, { status: 'rejected' });
      const review = agentStore.reviewQueue.find((r) => r.messageId === msg.id);
      if (review) agentStore.updateReviewItemStatus(review.id, 'rejected');
      return { success: true, message: updated };
    },
  },
  {
    name: 'clear_held_conversation',
    description: 'Mark an active held conversation thread as resolved/logged so follow-ups resume normal handling.',
    requiredScope: 'mcp:messages',
    accessibilityTier: 'standard',
    category: 'Messaging Actions',
    inputSchema: {
      type: 'object',
      properties: { messageId: { type: 'string' } },
      required: ['messageId'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const msg = findMessageByIdOrPrefix(String(args.messageId || ''));
      if (!msg) throw new Error('Held conversation not found.');
      const updated = agentStore.updateActivityMessageStatus(msg.id, {
        direction: 'held',
        status: 'logged',
      });
      return { success: true, message: updated };
    },
  },
  {
    name: 'sync_whatsapp_directory',
    description: 'Pull fresh groups and contacts from the live connected Baileys WhatsApp session.',
    requiredScope: 'mcp:messages',
    accessibilityTier: 'standard',
    category: 'Messaging Actions',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    handler: async () => {
      await agentStore.client.syncWhatsAppDirectory();
      const dir = agentStore.getWhatsAppDirectory();
      agentStore.events.emit('directory', dir);
      return {
        connected: agentStore.client.status === 'connected',
        groupsCount: dir.groups.length,
        contactsCount: dir.contacts.length,
        groups: dir.groups,
      };
    },
  },
  {
    name: 'set_contact_policy',
    description:
      'Set per-contact reply policy (auto, whitelist, blacklist, human_review), custom instruction prompt, cooldown seconds, or assigned user profile.',
    requiredScope: 'mcp:messages',
    accessibilityTier: 'standard',
    category: 'Messaging Actions',
    inputSchema: {
      type: 'object',
      properties: {
        jidOrPhone: { type: 'string' },
        policy: { type: 'string', enum: ['auto', 'whitelist', 'blacklist', 'human_review'] },
        customPrompt: { type: 'string' },
        customCooldownSeconds: { type: 'number' },
        assignedUserId: { type: 'string' },
        enabled: { type: 'boolean' },
      },
      required: ['jidOrPhone'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const jid = normalizeTargetJid(args.jidOrPhone);
      if (!jid) throw new Error('Valid jidOrPhone is required.');
      const contact = agentStore.getOrCreateContact(jid);
      if (['auto', 'whitelist', 'blacklist', 'human_review'].includes(String(args.policy))) {
        contact.policy = args.policy;
      }
      if (args.customPrompt !== undefined) contact.customPrompt = String(args.customPrompt);
      if (args.customCooldownSeconds !== undefined) {
        contact.customCooldownSeconds = Math.max(0, Number(args.customCooldownSeconds) || 0);
      }
      if (typeof args.enabled === 'boolean') contact.enabled = args.enabled;
      if (args.assignedUserId !== undefined) {
        contact.assignedUserId = String(args.assignedUserId) || undefined;
      }
      agentStore.persistNow();
      return { success: true, contact };
    },
  },
  {
    name: 'toggle_contact_agent',
    description: 'Turn automated VibeAgent replies ON or OFF for one specific contact JID or phone number.',
    requiredScope: 'mcp:messages',
    accessibilityTier: 'standard',
    category: 'Messaging Actions',
    inputSchema: {
      type: 'object',
      properties: {
        jidOrPhone: { type: 'string' },
        enabled: { type: 'boolean' },
      },
      required: ['jidOrPhone'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const jid = normalizeTargetJid(args.jidOrPhone);
      if (!jid) throw new Error('Valid jidOrPhone is required.');
      const contact = agentStore.getOrCreateContact(jid);
      contact.enabled = typeof args.enabled === 'boolean' ? args.enabled : !contact.enabled;
      agentStore.persistNow();
      return { success: true, contact };
    },
  },
  {
    name: 'send_identity_intro',
    description: 'Send VibeAgent official identity disclosure message (and optional identity image) to a WhatsApp chat.',
    requiredScope: 'mcp:messages',
    accessibilityTier: 'standard',
    category: 'Messaging Actions',
    inputSchema: {
      type: 'object',
      properties: {
        jidOrPhone: { type: 'string' },
        includeImage: { type: 'boolean' },
      },
      required: ['jidOrPhone'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    handler: async (args) => {
      const jid = normalizeTargetJid(args.jidOrPhone);
      if (!jid) throw new Error('Valid jidOrPhone is required.');
      const intent = detectIdentityIntent('who are you');
      const reply = getIdentityResponse(intent);
      const img = args.includeImage !== false ? imageRegistry.selectRandomImage() : null;
      let delivered = false;
      if (agentStore.client.status === 'connected') {
        if (img) {
          await agentStore.client.sendImageMessage(jid, img.absolutePath, reply);
        } else {
          await agentStore.client.sendMessage(jid, reply);
        }
        delivered = true;
      }
      return {
        success: true,
        delivered,
        sentImage: img?.filename || null,
        replyText: reply,
      };
    },
  },
  {
    name: 'batch_mark_reviews',
    description: 'Approve (status-only or with send) or reject multiple pending human-review items.',
    requiredScope: 'mcp:messages',
    accessibilityTier: 'standard',
    category: 'Messaging Actions',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['approve_log_only', 'reject'] },
        reviewIds: { type: 'array', items: { type: 'string' } },
      },
      required: ['action'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const action = args.action === 'reject' ? 'rejected' : 'approved';
      const ids = Array.isArray(args.reviewIds) ? new Set(args.reviewIds.map(String)) : null;
      let updatedCount = 0;
      for (const item of agentStore.reviewQueue) {
        if (ids ? !ids.has(item.id) : item.status !== 'pending') continue;
        agentStore.updateReviewItemStatus(item.id, action);
        if (item.messageId) {
          agentStore.updateActivityMessageStatus(item.messageId, { status: action });
        }
        updatedCount++;
      }
      return { success: true, action, updatedCount };
    },
  },

  // =========================================================================
  // GROUP D (31–38): mcp:ai · VibeAgent Provided AI & Intelligence
  // =========================================================================
  {
    name: 'generate_ai_reply',
    description:
      'Use VibeAgent Provided AI + persona engine to draft a contextual WhatsApp reply without sending it.',
    requiredScope: 'mcp:ai',
    accessibilityTier: 'standard',
    category: 'VibeAgent AI',
    inputSchema: {
      type: 'object',
      properties: {
        incomingText: { type: 'string' },
        senderName: { type: 'string' },
        jidOrPhone: { type: 'string', description: 'Optional contact JID to include conversation history.' },
        customInstruction: { type: 'string' },
      },
      required: ['incomingText'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false },
    handler: async (args) => {
      const incomingText = String(args.incomingText || '').trim();
      if (!incomingText) throw new Error('incomingText is required.');
      const jid = args.jidOrPhone ? normalizeTargetJid(args.jidOrPhone) : '';
      const history = jid ? agentStore.conversationHistory.get(jid) || [] : [];
      const reply = await generatePersonaResponse({
        persona: agentStore.persona,
        provider: agentStore.provider,
        incomingText,
        senderName: String(args.senderName || 'Contact'),
        history,
        customContactRule: args.customInstruction ? String(args.customInstruction) : undefined,
      });
      return {
        model: agentStore.provider.getModel(),
        provider: agentStore.provider.getProviderType(),
        draftReply: reply,
      };
    },
  },
  {
    name: 'ask_vibeagent_ai',
    description:
      'Ask VibeAgent Provided AI (Gemini / Groq) any request — summarize account messages, answer user questions, draft outreach, or analyze homework & notes with optional live account context.',
    requiredScope: 'mcp:ai',
    accessibilityTier: 'standard',
    category: 'VibeAgent AI',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Your question or instruction for VibeAgent AI.' },
        includeAccountContext: {
          type: 'boolean',
          description: 'Inject recent messages, held queue, homework entries, and saved notes into context (default true).',
        },
        systemInstruction: { type: 'string' },
      },
      required: ['prompt'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false },
    handler: async (args, ctx) => {
      const prompt = String(args.prompt || '').trim();
      if (!prompt) throw new Error('prompt is required.');
      const includeContext = args.includeAccountContext !== false;

      let contextBlock = '';
      if (includeContext) {
        const recentMsgs = agentStore.activityMessages
          .slice(0, 12)
          .map((m) => `[${m.direction.toUpperCase()}] ${m.senderName} (${m.groupName || 'Direct'}): ${m.body}${m.suggestedReply ? ` -> Reply: ${m.suggestedReply}` : ''}`)
          .join('\n');
        const recentHw = agentStore.workflowEntries
          .slice(0, 6)
          .map((e) => `[${e.workflowName} | ${e.subject} | ${e.date} ${e.time}] ${e.fullSummary}`)
          .join('\n');
        const notes = agentStore.savedNotes
          .slice(0, 6)
          .map((n) => `- ${n.title}: ${n.content}`)
          .join('\n');
        contextBlock =
          `\n\nLive Account Context (${ctx.account.accountName} ${ctx.account.phoneNumber}):\n` +
          `WhatsApp: ${agentStore.client.status} | Auto-reply: ${agentStore.isAutoReplyEnabled} | Receive-Only: ${agentStore.isReceiveOnlyMode}\n` +
          (recentMsgs ? `Recent Messages:\n${recentMsgs}\n` : '') +
          (recentHw ? `Recent Workflow/Homework Entries:\n${recentHw}\n` : '') +
          (notes ? `Saved Notes:\n${notes}\n` : '');
      }

      const sys =
        (args.systemInstruction ? `${String(args.systemInstruction)}\n` : '') +
        `You are VibeAgent Provided AI assisting an authorized MCP AI client (${ctx.clientName}) for WhatsApp account "${ctx.account.accountName}" (${ctx.account.phoneNumber || 'unpaired'}). Provide clear, accurate, actionable answers.` +
        contextBlock;

      const answer = await agentStore.provider.generateChat([
        { role: 'system', content: sys },
        { role: 'user', content: prompt },
      ]);

      return {
        provider: agentStore.provider.getProviderType(),
        model: agentStore.provider.getModel(),
        answer: redactText(answer.content || ''),
        usage: answer.usage,
      };
    },
  },
  {
    name: 'summarize_chat_thread',
    description:
      'Summarize a WhatsApp contact or group conversation thread using VibeAgent AI (with deterministic fallback if offline).',
    requiredScope: 'mcp:ai',
    accessibilityTier: 'standard',
    category: 'VibeAgent AI',
    inputSchema: {
      type: 'object',
      properties: {
        jidOrPhone: { type: 'string' },
        limit: { type: 'number' },
      },
      required: ['jidOrPhone'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: async (args) => {
      const jid = normalizeTargetJid(args.jidOrPhone);
      const limit = safeLimit(args.limit, 25, 60);
      const activity = agentStore.activityMessages
        .filter((m) => m.remoteJid === jid || m.remoteJid.includes(String(args.jidOrPhone)))
        .slice(0, limit);
      const turns = (agentStore.conversationHistory.get(jid) || []).slice(-limit);
      const transcript =
        activity.length > 0
          ? activity
              .map((m) => `[${new Date(m.timestamp).toISOString()}] (${m.direction}) ${m.senderName}: ${m.body}`)
              .join('\n')
          : turns.map((t) => `[${t.role}] ${t.content}`).join('\n');

      if (!transcript.trim()) {
        return { jid, summary: 'No messages found for this contact or group yet.', messageCount: 0 };
      }

      try {
        const aiSummary = await agentStore.provider.generateChat([
          {
            role: 'system',
            content:
              'Summarize the WhatsApp conversation into: 1) Key Topics, 2) Open Questions/Requests, 3) Recommended Next Action. Be concise.',
          },
          { role: 'user', content: transcript },
        ]);
        return { jid, messageCount: activity.length || turns.length, summary: aiSummary.content };
      } catch {
        return {
          jid,
          messageCount: activity.length || turns.length,
          summary: `Thread has ${activity.length || turns.length} messages. Latest: ${(activity[0]?.body || turns[turns.length - 1]?.content || '').slice(0, 220)}`,
        };
      }
    },
  },
  {
    name: 'draft_reply_suggestions',
    description:
      'Generate 3 candidate WhatsApp reply options (Concise, Warm, Formal) via VibeAgent AI for an incoming message.',
    requiredScope: 'mcp:ai',
    accessibilityTier: 'standard',
    category: 'VibeAgent AI',
    inputSchema: {
      type: 'object',
      properties: {
        incomingText: { type: 'string' },
        senderName: { type: 'string' },
      },
      required: ['incomingText'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: async (args) => {
      const incoming = String(args.incomingText || '').trim();
      const sender = String(args.senderName || 'Contact');
      if (!incoming) throw new Error('incomingText is required.');
      try {
        const raw = await agentStore.provider.generateChat([
          {
            role: 'system',
            content:
              'Return valid JSON object with keys "concise", "warm", "formal" representing 3 WhatsApp reply drafts acting as the owner assistant.',
          },
          { role: 'user', content: `Sender (${sender}): ${incoming}` },
        ]);
        const cleaned = (raw.content || '').replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
        const parsed = JSON.parse(cleaned);
        return { suggestions: parsed, model: agentStore.provider.getModel() };
      } catch {
        const fallback = await generatePersonaResponse({
          persona: agentStore.persona,
          provider: agentStore.provider,
          incomingText: incoming,
          senderName: sender,
          history: [],
        });
        return {
          suggestions: { concise: fallback, warm: fallback, formal: fallback },
          model: agentStore.provider.getModel(),
        };
      }
    },
  },
  {
    name: 'check_message_escalation',
    description:
      'Classify whether a WhatsApp message triggers VibeAgent sensitive auto-hold rules (emergency/help, money/financial, or item/file request).',
    requiredScope: 'mcp:ai',
    accessibilityTier: 'read',
    category: 'VibeAgent AI',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string' } },
      required: ['text'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (args) => checkSensitiveEscalation(String(args.text || ''), agentStore.persona),
  },
  {
    name: 'detect_greeting_and_identity_intent',
    description: 'Detect greeting intent/language (EN/BN/etc.) and identity disclosure questions on message text.',
    requiredScope: 'mcp:ai',
    accessibilityTier: 'read',
    category: 'VibeAgent AI',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string' } },
      required: ['text'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const text = String(args.text || '');
      const greeting = detectGreetingIntent(text);
      const identity = detectIdentityIntent(text);
      return {
        greeting,
        suggestedGreetingReply: greeting.isGreeting
          ? getGreetingResponse(greeting.language, true, !greeting.isOnlyGreeting)
          : null,
        identity,
        suggestedIdentityReply: identity.isIdentityQuery ? getIdentityResponse(identity) : null,
      };
    },
  },
  {
    name: 'switch_ai_provider_model',
    description: 'Switch the active VibeAgent Provided AI provider (gemini or groq) and model.',
    requiredScope: 'mcp:ai',
    accessibilityTier: 'elevated',
    category: 'VibeAgent AI',
    inputSchema: {
      type: 'object',
      properties: {
        providerType: { type: 'string', enum: ['gemini', 'groq'] },
        model: { type: 'string' },
      },
      required: ['providerType'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const type: AIProviderType = args.providerType === 'groq' ? 'groq' : 'gemini';
      let model = String(args.model || '').trim();
      let vision = model;
      if (type === 'gemini') {
        model = model || DEFAULT_GEMINI_MODEL;
        if (!ALLOWED_GEMINI_MODEL_IDS.has(model)) {
          throw new Error(
            `Unsupported Gemini model "${model}". Allowed: ${Array.from(ALLOWED_GEMINI_MODEL_IDS).join(', ')}`
          );
        }
        vision = model;
      } else {
        model = model || DEFAULT_GROQ_MODEL;
        vision = DEFAULT_GROQ_VISION_MODEL;
      }
      agentStore.provider.setProviderConfig({ providerType: type, model, visionModel: vision });
      agentStore.appConfig.ai.provider = type;
      agentStore.appConfig.ai.model = model;
      agentStore.appConfig.ai.vision_model = vision;
      try {
        saveAppConfig(agentStore.appConfig);
      } catch {
        // Ignore RO filesystem
      }
      return {
        success: true,
        providerType: agentStore.provider.getProviderType(),
        model: agentStore.provider.getModel(),
      };
    },
  },
  {
    name: 'rewrite_or_translate_message',
    description: 'Use VibeAgent AI to translate or change the tone of a WhatsApp draft before sending.',
    requiredScope: 'mcp:ai',
    accessibilityTier: 'read',
    category: 'VibeAgent AI',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        targetLanguage: { type: 'string', description: 'e.g. English, Bengali, Spanish' },
        tone: { type: 'string', description: 'e.g. polite, concise, casual' },
      },
      required: ['text'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: async (args) => {
      const text = String(args.text || '').trim();
      if (!text) throw new Error('text is required.');
      const lang = args.targetLanguage ? `Translate into ${args.targetLanguage}. ` : '';
      const tone = args.tone ? `Use a ${args.tone} tone. ` : '';
      const rewritten = await agentStore.provider.generateChat([
        {
          role: 'system',
          content: `Rewrite this WhatsApp message cleanly. ${lang}${tone}Return only the final message text.`,
        },
        { role: 'user', content: text },
      ]);
      return { original: text, rewritten: rewritten.content };
    },
  },

  // =========================================================================
  // GROUP E (39–45): mcp:workflows · Custom Workflows & Homework Tracker
  // =========================================================================
  {
    name: 'list_workflows',
    description: 'List all configured custom workflows (including Homework Bot if active) and workflow pattern templates.',
    requiredScope: 'mcp:workflows',
    accessibilityTier: 'read',
    category: 'Workflows & Homework',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: () => ({
      workflows: agentStore.workflows,
      templates: WORKFLOW_PATTERN_TEMPLATES,
    }),
  },
  {
    name: 'create_or_update_workflow',
    description: 'Create or update a custom WhatsApp workflow (silent collector, acknowledgement, or AI reply).',
    requiredScope: 'mcp:workflows',
    accessibilityTier: 'standard',
    category: 'Workflows & Homework',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        description: { type: 'string' },
        enabled: { type: 'boolean' },
        pattern: { type: 'string', enum: ['homework', 'save_info', 'collect_list', 'custom_instruction'] },
        audience: { type: 'string', enum: ['private_owner', 'for_users'] },
        replyMode: { type: 'string', enum: ['silent', 'acknowledge', 'ai_reply'] },
        targetMode: { type: 'string', enum: ['selected_chats', 'all_groups', 'all_chats'] },
        triggerMode: { type: 'string', enum: ['hashtags', 'keywords', 'all_messages'] },
        triggerTags: { type: 'array', items: { type: 'string' } },
        queryTags: { type: 'array', items: { type: 'string' } },
        instructionPrompt: { type: 'string' },
        captureOwnMessages: { type: 'boolean' },
      },
      required: ['name'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const saved = agentStore.upsertWorkflow({
        id: args.id ? String(args.id) : undefined,
        name: String(args.name),
        description: String(args.description || ''),
        enabled: typeof args.enabled === 'boolean' ? args.enabled : true,
        pattern: ['homework', 'save_info', 'collect_list', 'custom_instruction'].includes(args.pattern)
          ? args.pattern
          : 'custom_instruction',
        audience: args.audience === 'for_users' ? 'for_users' : 'private_owner',
        replyMode: ['silent', 'acknowledge', 'ai_reply'].includes(args.replyMode)
          ? args.replyMode
          : 'silent',
        targetMode: ['selected_chats', 'all_groups', 'all_chats'].includes(args.targetMode)
          ? args.targetMode
          : 'all_chats',
        selectedChats: [],
        triggerMode: ['hashtags', 'keywords', 'all_messages'].includes(args.triggerMode)
          ? args.triggerMode
          : 'hashtags',
        triggerTags: Array.isArray(args.triggerTags) ? args.triggerTags.map(String) : ['#Save'],
        queryTags: Array.isArray(args.queryTags) ? args.queryTags.map(String) : [],
        instructionPrompt: String(args.instructionPrompt || ''),
        captureOwnMessages: Boolean(args.captureOwnMessages),
      });
      return { success: true, workflow: saved };
    },
  },
  {
    name: 'toggle_workflow',
    description: 'Enable or pause a workflow by ID.',
    requiredScope: 'mcp:workflows',
    accessibilityTier: 'standard',
    category: 'Workflows & Homework',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        enabled: { type: 'boolean' },
      },
      required: ['id'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const existing = agentStore.workflows.find((w) => w.id === String(args.id));
      if (!existing) throw new Error('Workflow not found.');
      const updated = agentStore.upsertWorkflow({
        ...existing,
        enabled: typeof args.enabled === 'boolean' ? args.enabled : !existing.enabled,
      });
      return { success: true, workflow: updated };
    },
  },
  {
    name: 'delete_workflow',
    description: 'Delete a workflow by ID.',
    requiredScope: 'mcp:workflows',
    accessibilityTier: 'elevated',
    category: 'Workflows & Homework',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    handler: (args) => {
      const ok = agentStore.deleteWorkflow(String(args.id || ''));
      if (!ok) throw new Error('Workflow not found.');
      return { success: true };
    },
  },
  {
    name: 'list_workflow_entries',
    description: 'List captured workflow summaries (#Homework assignments, info items, user submissions).',
    requiredScope: 'mcp:workflows',
    accessibilityTier: 'read',
    category: 'Workflows & Homework',
    inputSchema: {
      type: 'object',
      properties: {
        workflowId: { type: 'string' },
        status: { type: 'string', enum: ['all', 'new', 'reviewed', 'completed', 'archived'] },
        search: { type: 'string' },
        limit: { type: 'number' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const limit = safeLimit(args.limit, 25, 100);
      const q = String(args.search || '').trim().toLowerCase();
      const status = args.status && args.status !== 'all' ? String(args.status) : null;
      const wfId = args.workflowId ? String(args.workflowId) : null;
      const list = agentStore.workflowEntries.filter((e) => {
        if (wfId && e.workflowId !== wfId) return false;
        if (status && e.status !== status) return false;
        if (q) {
          const hay = `${e.subject} ${e.groupName} ${e.sourceName} ${e.fullSummary} ${e.rawMessage}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      return { totalMatched: list.length, entries: list.slice(0, limit) };
    },
  },
  {
    name: 'update_workflow_entry_status',
    description: 'Update status of a captured workflow/homework entry (new, reviewed, completed, archived).',
    requiredScope: 'mcp:workflows',
    accessibilityTier: 'standard',
    category: 'Workflows & Homework',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        status: { type: 'string', enum: ['new', 'reviewed', 'completed', 'archived'] },
      },
      required: ['id', 'status'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const valid: WorkflowEntryStatus[] = ['new', 'reviewed', 'completed', 'archived'];
      if (!valid.includes(args.status)) throw new Error('Invalid status.');
      const updated = agentStore.updateWorkflowEntryStatus(String(args.id), args.status);
      if (!updated) throw new Error('Workflow entry not found.');
      return { success: true, entry: updated };
    },
  },
  {
    name: 'query_latest_homework',
    description:
      'Retrieve formatted #LatestHomework summary across saved homework entries, optionally filtered by group or subject.',
    requiredScope: 'mcp:workflows',
    accessibilityTier: 'read',
    category: 'Workflows & Homework',
    inputSchema: {
      type: 'object',
      properties: {
        filterText: { type: 'string', description: 'Optional subject or group filter (e.g. "Physics").' },
        groupName: { type: 'string' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (args, ctx) => {
      const filter = args.filterText ? `#LatestHomework ${args.filterText}` : '#LatestHomework';
      const groupName = args.groupName ? String(args.groupName) : '';
      const formatted = buildLatestHomeworkReply(
        agentStore.workflowEntries,
        filter,
        {
          id: 'mcp_query_latest_homework',
          remoteJid: '',
          senderPhone: ctx.account.phoneNumber || '',
          senderName: ctx.clientName || 'MCP Client',
          text: filter,
          timestamp: Date.now(),
          isGroup: Boolean(groupName),
          isFromMe: true,
        },
        groupName
      );
      return { formattedReply: formatted };
    },
  },

  // =========================================================================
  // GROUP F (46–48): mcp:notes · Save Notes Read & Write
  // =========================================================================
  {
    name: 'list_saved_notes',
    description: 'List all Save Notes stored on this account (captured from WhatsApp or saved on the website).',
    requiredScope: 'mcp:notes',
    accessibilityTier: 'read',
    category: 'Save Notes',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string' },
        source: { type: 'string', enum: ['all', 'whatsapp', 'website'] },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    handler: (args) => {
      const q = String(args.search || '').trim().toLowerCase();
      const source = args.source && args.source !== 'all' ? String(args.source) : null;
      const list = agentStore.savedNotes.filter((n) => {
        if (source && n.source !== source) return false;
        if (q) {
          return `${n.title} ${n.content} ${n.sourceName}`.toLowerCase().includes(q);
        }
        return true;
      });
      return { total: list.length, notes: list };
    },
  },
  {
    name: 'save_note',
    description: 'Create or update a Save Note on the account so it displays in the website Save Notes panel.',
    requiredScope: 'mcp:notes',
    accessibilityTier: 'standard',
    category: 'Save Notes',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        content: { type: 'string' },
        pinned: { type: 'boolean' },
      },
      required: ['title', 'content'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    handler: (args, ctx) => {
      const note = agentStore.upsertNote({
        id: args.id ? String(args.id) : undefined,
        title: String(args.title || ''),
        content: String(args.content || ''),
        source: 'website',
        sourceName: `MCP (${ctx.clientName})`,
        pinned: typeof args.pinned === 'boolean' ? args.pinned : undefined,
      });
      return { success: true, note };
    },
  },
  {
    name: 'delete_note',
    description: 'Delete a saved note by ID.',
    requiredScope: 'mcp:notes',
    accessibilityTier: 'elevated',
    category: 'Save Notes',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    handler: (args) => {
      const ok = agentStore.deleteNote(String(args.id || ''));
      if (!ok) throw new Error('Note not found.');
      return { success: true };
    },
  },

  // =========================================================================
  // GROUP G (49–50): mcp:admin · High-Privilege Automation & Safety Controls
  // =========================================================================
  {
    name: 'set_automation_pause_or_receive_only',
    description:
      'Pause/resume WhatsApp AI automation (with optional resumeAfterMinutes auto-turn-on timer) or toggle Receive & Save Only Mode.',
    requiredScope: 'mcp:admin',
    accessibilityTier: 'elevated',
    category: 'Automation & Safety',
    inputSchema: {
      type: 'object',
      properties: {
        autoReplyEnabled: { type: 'boolean' },
        resumeAfterMinutes: { type: 'number' },
        receiveOnlyMode: { type: 'boolean' },
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    handler: (args, ctx) => {
      const next = agentStore.setAutomationState({
        enabled: typeof args.autoReplyEnabled === 'boolean' ? args.autoReplyEnabled : undefined,
        resumeAfterMinutes:
          typeof args.resumeAfterMinutes === 'number' ? args.resumeAfterMinutes : undefined,
        receiveOnly: typeof args.receiveOnlyMode === 'boolean' ? args.receiveOnlyMode : undefined,
        logCategory: 'persona',
        logLevel: 'warn',
        logMessage: `MCP Admin update by ${ctx.clientName}: autoReply=${args.autoReplyEnabled ?? 'unchanged'}, receiveOnly=${args.receiveOnlyMode ?? 'unchanged'}.`,
      });
      return { success: true, ...next };
    },
  },
  {
    name: 'set_emergency_stop_or_group_toggle',
    description:
      'Toggle global Emergency Stop OR toggle automated group-chat handling globally or for a specific groupId.',
    requiredScope: 'mcp:admin',
    accessibilityTier: 'elevated',
    category: 'Automation & Safety',
    inputSchema: {
      type: 'object',
      properties: {
        emergencyStop: { type: 'boolean' },
        globalGroupChatEnabled: { type: 'boolean' },
        groupId: { type: 'string' },
        groupDisabled: { type: 'boolean' },
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    handler: (args, ctx) => {
      if (typeof args.emergencyStop === 'boolean') {
        agentStore.setAutomationState({
          emergencyStop: args.emergencyStop,
          logCategory: 'security',
          logLevel: args.emergencyStop ? 'warn' : 'info',
          logMessage: `MCP Emergency Stop turned ${args.emergencyStop ? 'ON' : 'OFF'} by ${ctx.clientName}.`,
        });
      }
      if (typeof args.globalGroupChatEnabled === 'boolean' && agentStore.persona.group_chat) {
        agentStore.persona.group_chat.enabled = args.globalGroupChatEnabled;
        try {
          savePersona(agentStore.persona);
        } catch {
          // Ignore RO FS
        }
      }
      if (args.groupId && typeof args.groupDisabled === 'boolean') {
        groupManager.setGroupDisabled(String(args.groupId), args.groupDisabled);
      }
      return {
        success: true,
        isEmergencyStop: agentStore.isEmergencyStop,
        globalGroupChatEnabled: agentStore.persona.group_chat?.enabled ?? true,
        disabledGroups: groupManager.getDisabledGroupsList(),
      };
    },
  },
];

export const MCP_TOOLS_BY_NAME = new Map<string, McpToolDefinition>(
  MCP_TOOLS.map((t) => [t.name, t])
);

export function serializeMcpToolForProtocol(tool: McpToolDefinition) {
  return {
    name: tool.name,
    description: `[Scope: ${tool.requiredScope} | ${tool.category}] ${tool.description}`,
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
  };
}

export function serializeMcpToolCatalogItem(tool: McpToolDefinition) {
  return {
    name: tool.name,
    description: tool.description,
    requiredScope: tool.requiredScope,
    accessibilityTier: tool.accessibilityTier,
    category: tool.category,
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
  };
}

import {
  phonesMatch,
  timestampToMillis,
  type AccountLog,
  type AccountMessage,
  type AccountNote,
  type ContactRule,
  type CustomWorkflow,
  type VibeAccount,
  type VibeUserProfile,
  type WorkflowEntry,
} from './types.ts';

export const LEGACY_SHARED_SESSION_PHONE = '8801782242874';

export interface LegacyDbState {
  users: Record<string, VibeUserProfile>;
  accounts: Record<string, VibeAccount>;
  messages: Record<string, Record<string, AccountMessage>>;
  logs: Record<string, Record<string, AccountLog>>;
  contactRules: Record<string, Record<string, ContactRule>>;
  workflows: Record<string, Record<string, CustomWorkflow & { ownerId?: string }>>;
  workflowEntries: Record<string, Record<string, WorkflowEntry & { ownerId?: string }>>;
  notes: Record<string, Record<string, AccountNote>>;
  deletedAccountIds?: Record<string, number>;
}

export function isTestStubEntry(id: string, entry: Partial<WorkflowEntry>): boolean {
  if (/WF_E2E_MSG|BOT880_/.test(id)) return true;
  if (
    entry.groupName === 'Science Class 10' &&
    entry.senderName === 'Class Monitor' &&
    (entry.rawMessage || '').includes('Memorize periodic table groups 1-18')
  ) {
    return true;
  }
  return false;
}

export function isLeakedLegacy8801782242874Message(msg: Partial<AccountMessage>): boolean {
  const id = msg.id || '';
  if (!id.startsWith('srv_msg_')) return false;
  if (msg.senderName === 'Afrin Ara' || (msg.senderPhone || '').includes('225838205264028')) {
    return true;
  }
  return false;
}

export function isLeakedLegacy8801782242874Log(log: Partial<AccountLog>): boolean {
  const id = log.id || '';
  if (!id.startsWith('srv_log_')) return false;
  const msg = log.message || '';
  return (
    msg.includes('Connected to WhatsApp as Mahmud Nil') ||
    msg.includes('Initializing WhatsApp connection socket') ||
    msg.includes('VibeAgent WhatsApp engine initialized') ||
    msg.includes('PERSONA_INITIALIZED') ||
    msg.includes('WORKFLOW_SAVED: "Important Info Collector"') ||
    msg.includes('Afrin Ara') ||
    msg.includes('225838205264028')
  );
}

export function isTestStubLog(log: Partial<AccountLog>): boolean {
  return /Science Homework Watcher|Science Class 10|HSC Science 2026|Claude Desktop Test Client/.test(
    log?.message || ''
  );
}

export function sanitizeDbState(parsed: Partial<LegacyDbState>): { db: LegacyDbState; mutated: boolean } {
  let mutated = false;
  const deletedAccountIds: Record<string, number> = { ...(parsed.deletedAccountIds ?? {}) };
  const accounts: Record<string, VibeAccount> = {};
  for (const [accId, acc] of Object.entries(parsed.accounts ?? {})) {
    if (deletedAccountIds[accId]) {
      mutated = true;
      continue;
    }
    accounts[accId] = acc;
  }

  const cleanedMessages: LegacyDbState['messages'] = {};
  for (const [accId, map] of Object.entries(parsed.messages ?? {})) {
    const acc = accounts[accId];
    const isLegacySessionOwner = Boolean(acc && phonesMatch(acc.phoneNumber, LEGACY_SHARED_SESSION_PHONE));
    const nextMap: Record<string, AccountMessage> = {};
    let removedFromAcc = false;
    for (const [msgId, msg] of Object.entries(map ?? {})) {
      if (!isLegacySessionOwner && isLeakedLegacy8801782242874Message({ ...msg, id: msgId })) {
        mutated = true;
        removedFromAcc = true;
        continue;
      }
      nextMap[msgId] = msg;
    }
    cleanedMessages[accId] = nextMap;

    if (removedFromAcc && acc) {
      const remaining = Object.values(nextMap);
      acc.queriesCount = remaining.length;
      acc.receivedCount = remaining.filter((m) => m.direction === 'received').length;
      acc.sentCount = remaining.filter((m) => m.direction === 'sent').length;
      acc.heldCount = remaining.filter((m) => m.direction === 'held' && m.status === 'held').length;
    }
  }

  const cleanedEntries: LegacyDbState['workflowEntries'] = {};
  for (const [accId, map] of Object.entries(parsed.workflowEntries ?? {})) {
    const nextMap: Record<string, WorkflowEntry & { ownerId?: string }> = {};
    for (const [entryId, entry] of Object.entries(map ?? {})) {
      if (isTestStubEntry(entryId, entry)) {
        mutated = true;
        continue;
      }
      nextMap[entryId] = entry;
    }
    cleanedEntries[accId] = nextMap;
  }

  const cleanedLogs: LegacyDbState['logs'] = {};
  for (const [accId, map] of Object.entries(parsed.logs ?? {})) {
    const acc = accounts[accId];
    const isLegacySessionOwner = Boolean(acc && phonesMatch(acc.phoneNumber, LEGACY_SHARED_SESSION_PHONE));
    const nextMap: Record<string, AccountLog> = {};
    for (const [logId, log] of Object.entries(map ?? {})) {
      if (isTestStubLog(log)) {
        mutated = true;
        continue;
      }
      if (!isLegacySessionOwner && isLeakedLegacy8801782242874Log({ ...log, id: logId })) {
        mutated = true;
        continue;
      }
      nextMap[logId] = log;
    }
    cleanedLogs[accId] = nextMap;
  }

  return {
    db: {
      users: parsed.users ?? {},
      accounts,
      messages: cleanedMessages,
      logs: cleanedLogs,
      contactRules: parsed.contactRules ?? {},
      workflows: parsed.workflows ?? {},
      workflowEntries: cleanedEntries,
      notes: parsed.notes ?? {},
      deletedAccountIds,
    },
    mutated,
  };
}

export function sortByNewestTimestamp<T extends { createdAt?: unknown; updatedAt?: unknown }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) =>
      Math.max(timestampToMillis(b.updatedAt), timestampToMillis(b.createdAt)) -
      Math.max(timestampToMillis(a.updatedAt), timestampToMillis(a.createdAt))
  );
}

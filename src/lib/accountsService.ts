import {
  CLIENT_DEFAULT_880_WORKFLOWS,
  HOMEWORK_BOT_PHONE,
  phonesMatch,
  timestampToMillis,
  type AccountLog,
  type AccountMessage,
  type AccountNote,
  type ContactPermission,
  type ContactRule,
  type CreateVibeAccountInput,
  type CustomWorkflow,
  type LogLevel,
  type MessageDirection,
  type MessageStatus,
  type VibeAccount,
  type VibeUserProfile,
  type WhatsAppLinkStatus,
  type WorkflowEntry,
  type WorkflowEntryStatus,
} from './types.ts';

export type Unsubscribe = () => void;

export interface LocalWorkspaceUserInput {
  uid: string;
  displayName?: string;
  email?: string;
  photoURL?: string;
}

interface LocalDbState {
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

const LOCAL_DB_STORAGE_KEY = 'vibeagent_local_db_v1';
const LEGACY_SHARED_SESSION_PHONE = '8801782242874';

function createEmptyDb(): LocalDbState {
  return {
    users: {},
    accounts: {},
    messages: {},
    logs: {},
    contactRules: {},
    workflows: {},
    workflowEntries: {},
    notes: {},
    deletedAccountIds: {},
  };
}

let memoryDb: LocalDbState | null = null;
const topicListeners = new Map<string, Set<() => void>>();
let serverHydrationPromise: Promise<void> | null = null;
let serverSaveTimer: ReturnType<typeof setTimeout> | null = null;

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function isBrowserRuntime(): boolean {
  return typeof window !== 'undefined' && typeof fetch === 'function';
}

function isTestStubEntry(id: string, entry: Partial<WorkflowEntry>): boolean {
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

function isLeakedLegacy8801782242874Message(msg: Partial<AccountMessage>): boolean {
  const id = msg.id || '';
  if (!id.startsWith('srv_msg_')) return false;
  if (msg.senderName === 'Afrin Ara' || (msg.senderPhone || '').includes('225838205264028')) {
    return true;
  }
  return false;
}

function isLeakedLegacy8801782242874Log(log: Partial<AccountLog>): boolean {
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

export function sanitizeDbState(parsed: Partial<LocalDbState>): { db: LocalDbState; mutated: boolean } {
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

  const cleanedMessages: LocalDbState['messages'] = {};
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

  const cleanedEntries: LocalDbState['workflowEntries'] = {};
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

  const cleanedLogs: LocalDbState['logs'] = {};
  for (const [accId, map] of Object.entries(parsed.logs ?? {})) {
    const acc = accounts[accId];
    const isLegacySessionOwner = Boolean(acc && phonesMatch(acc.phoneNumber, LEGACY_SHARED_SESSION_PHONE));
    const nextMap: Record<string, AccountLog> = {};
    for (const [logId, log] of Object.entries(map ?? {})) {
      if (
        /Science Homework Watcher|Science Class 10|HSC Science 2026|Claude Desktop Test Client/.test(
          log?.message || ''
        )
      ) {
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

function mergeRecordByUpdatedAt<T extends { updatedAt?: unknown; createdAt?: unknown }>(
  base: Record<string, T>,
  incoming: Record<string, T>
): Record<string, T> {
  const merged: Record<string, T> = { ...base };
  for (const [id, item] of Object.entries(incoming)) {
    const existing = merged[id];
    if (!existing) {
      merged[id] = item;
      continue;
    }
    const existingTs = Math.max(timestampToMillis(existing.updatedAt), timestampToMillis(existing.createdAt));
    const incomingTs = Math.max(timestampToMillis(item.updatedAt), timestampToMillis(item.createdAt));
    if (incomingTs > existingTs) {
      merged[id] = item;
    }
  }
  return merged;
}

function mergeNestedByAccount<T extends { updatedAt?: unknown; createdAt?: unknown; capturedAt?: number }>(
  base: Record<string, Record<string, T>>,
  incoming: Record<string, Record<string, T>>,
  deletedAccounts: Record<string, number>
): Record<string, Record<string, T>> {
  const accIds = new Set([...Object.keys(base), ...Object.keys(incoming)]);
  const out: Record<string, Record<string, T>> = {};
  for (const accId of accIds) {
    if (deletedAccounts[accId]) continue;
    const baseMap = base[accId] ?? {};
    const incMap = incoming[accId] ?? {};
    const mergedMap: Record<string, T> = { ...baseMap };
    for (const [recId, item] of Object.entries(incMap)) {
      const existing = mergedMap[recId];
      if (!existing) {
        mergedMap[recId] = item;
        continue;
      }
      const existingTs = Math.max(
        timestampToMillis(existing.updatedAt),
        timestampToMillis(existing.createdAt),
        Number(existing.capturedAt || 0)
      );
      const incomingTs = Math.max(
        timestampToMillis(item.updatedAt),
        timestampToMillis(item.createdAt),
        Number(item.capturedAt || 0)
      );
      if (incomingTs > existingTs) {
        mergedMap[recId] = item;
      }
    }
    out[accId] = mergedMap;
  }
  return out;
}

function mergeDbStates(serverDb: LocalDbState, localDb: LocalDbState): LocalDbState {
  const deletedAccountIds: Record<string, number> = {
    ...(serverDb.deletedAccountIds ?? {}),
    ...(localDb.deletedAccountIds ?? {}),
  };
  const mergedAccountsRaw = mergeRecordByUpdatedAt(serverDb.accounts, localDb.accounts);
  const accounts: Record<string, VibeAccount> = {};
  for (const [id, acc] of Object.entries(mergedAccountsRaw)) {
    if (!deletedAccountIds[id]) accounts[id] = acc;
  }

  return sanitizeDbState({
    users: mergeRecordByUpdatedAt(serverDb.users, localDb.users),
    accounts,
    messages: mergeNestedByAccount(serverDb.messages, localDb.messages, deletedAccountIds),
    logs: mergeNestedByAccount(serverDb.logs, localDb.logs, deletedAccountIds),
    contactRules: mergeNestedByAccount(serverDb.contactRules, localDb.contactRules, deletedAccountIds),
    workflows: mergeNestedByAccount(serverDb.workflows, localDb.workflows, deletedAccountIds),
    workflowEntries: mergeNestedByAccount(serverDb.workflowEntries, localDb.workflowEntries, deletedAccountIds),
    notes: mergeNestedByAccount(serverDb.notes, localDb.notes, deletedAccountIds),
    deletedAccountIds,
  }).db;
}

async function persistDbToServer(db: LocalDbState): Promise<void> {
  if (!isBrowserRuntime()) return;
  try {
    await fetch('/api/workspace/db', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ db }),
      keepalive: true,
    });
  } catch {
    // Ignore transient network errors; localStorage retains the state
  }
}

function scheduleServerPersist(db: LocalDbState): void {
  if (!isBrowserRuntime()) return;
  if (serverSaveTimer) clearTimeout(serverSaveTimer);
  serverSaveTimer = setTimeout(() => {
    serverSaveTimer = null;
    void persistDbToServer(db);
  }, 120);
}

function ensureServerHydrated(): void {
  if (!isBrowserRuntime() || serverHydrationPromise) return;
  serverHydrationPromise = (async () => {
    try {
      const resp = await fetch('/api/workspace/db');
      if (!resp.ok) return;
      const payload = (await resp.json()) as { exists?: boolean; db?: Partial<LocalDbState> | null };
      const localCurrent = readDb();

      if (payload?.exists && payload.db) {
        const sanitizedServer = sanitizeDbState(payload.db).db;
        const merged = mergeDbStates(sanitizedServer, localCurrent);
        memoryDb = merged;
        if (hasLocalStorage()) {
          try {
            window.localStorage.setItem(LOCAL_DB_STORAGE_KEY, JSON.stringify(merged));
          } catch {
            // Ignore quota errors
          }
        }
        notifyAllTopics();
        // Push merged diff back if local had newer or extra items
        if (JSON.stringify(merged) !== JSON.stringify(sanitizedServer)) {
          void persistDbToServer(merged);
        }
      } else if (
        Object.keys(localCurrent.accounts).length > 0 ||
        Object.keys(localCurrent.users).length > 0
      ) {
        await persistDbToServer(localCurrent);
      }
    } catch {
      // Offline / static hosting fallback uses localStorage cleanly
    }
  })();
}

function readDb(): LocalDbState {
  ensureServerHydrated();
  if (memoryDb) {
    return memoryDb;
  }
  if (hasLocalStorage()) {
    try {
      const raw = window.localStorage.getItem(LOCAL_DB_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LocalDbState>;
        const { db, mutated } = sanitizeDbState(parsed);
        memoryDb = db;
        if (mutated) {
          writeDb(db);
        }
        return memoryDb;
      }
    } catch {
      // Fall back to memoryDb if JSON parsing fails
    }
  }
  if (!memoryDb) {
    memoryDb = createEmptyDb();
  }
  return memoryDb;
}

function writeDb(db: LocalDbState, immediateServerSync = false): void {
  memoryDb = db;
  if (hasLocalStorage()) {
    try {
      window.localStorage.setItem(LOCAL_DB_STORAGE_KEY, JSON.stringify(db));
    } catch {
      // Ignore quota errors in restricted environments
    }
  }
  if (immediateServerSync) {
    if (serverSaveTimer) {
      clearTimeout(serverSaveTimer);
      serverSaveTimer = null;
    }
    void persistDbToServer(db);
  } else {
    scheduleServerPersist(db);
  }
}

function notifyTopic(topic: string): void {
  const listeners = topicListeners.get(topic);
  if (!listeners) return;
  for (const fn of Array.from(listeners)) {
    try {
      fn();
    } catch {
      // Isolate subscriber errors
    }
  }
}

function notifyAllTopics(): void {
  for (const listeners of Array.from(topicListeners.values())) {
    for (const fn of Array.from(listeners)) {
      try {
        fn();
      } catch {
        // Isolate subscriber errors
      }
    }
  }
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (event) => {
    if (event.key === LOCAL_DB_STORAGE_KEY) {
      memoryDb = null;
      notifyAllTopics();
    }
  });
}

function subscribeTopic(topic: string, emit: () => void): Unsubscribe {
  let set = topicListeners.get(topic);
  if (!set) {
    set = new Set();
    topicListeners.set(topic, set);
  }
  set.add(emit);
  emit();

  return () => {
    const current = topicListeners.get(topic);
    if (!current) return;
    current.delete(emit);
    if (current.size === 0) {
      topicListeners.delete(topic);
    }
  };
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function cleanStringList(items: string[], maxItems: number, maxLen: number): string[] {
  const out: string[] = [];
  for (const raw of items) {
    const trimmed = raw.trim().slice(0, maxLen);
    if (trimmed && !out.includes(trimmed)) {
      out.push(trimmed);
    }
    if (out.length >= maxItems) break;
  }
  return out;
}

function trimMapByTimestamp<T>(
  map: Record<string, T>,
  maxItems: number,
  getTime: (item: T) => number
): Record<string, T> {
  const entries = Object.entries(map);
  if (entries.length <= maxItems) return map;
  entries.sort((a, b) => getTime(b[1]) - getTime(a[1]));
  return Object.fromEntries(entries.slice(0, maxItems));
}

export async function upsertUserProfile(user: LocalWorkspaceUserInput): Promise<void> {
  const db = readDb();
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Workspace Owner').slice(0, 80);
  const email = (user.email || '').slice(0, 160);
  const photoURL = (user.photoURL || '').slice(0, 500);
  const existing = db.users[user.uid];
  const now = Date.now();

  db.users[user.uid] = {
    userId: user.uid,
    displayName,
    email,
    photoURL,
    plan: 'free',
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  writeDb(db);
}

export function subscribeUserAccounts(
  ownerId: string,
  onData: (accounts: VibeAccount[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return subscribeTopic('accounts', () => {
    try {
      const db = readDb();
      const items = Object.values(db.accounts)
        .filter((acc) => acc.ownerId === ownerId)
        .map((acc) => ({ ...acc }))
        .sort((a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt))
        .slice(0, 100);
      onData(items);
    } catch (err) {
      if (onError && err instanceof Error) onError(err);
    }
  });
}

export async function createVibeAccount(
  ownerId: string,
  input: CreateVibeAccountInput
): Promise<VibeAccount> {
  const db = readDb();
  const accountId = generateId('acc');
  const now = Date.now();

  const payload: VibeAccount = {
    id: accountId,
    ownerId,
    accountName: input.accountName.trim().slice(0, 80),
    ownerDisplayName: (input.ownerDisplayName.trim() || 'Account Owner').slice(0, 80),
    phoneNumber: input.phoneNumber.trim().slice(0, 32),
    deviceLabel: (input.deviceLabel.trim() || 'Primary Device').slice(0, 60),
    agentResponseStyle: input.agentResponseStyle.trim().slice(0, 1200),
    managementMode: input.managementMode,
    permittedAccountsMode: input.permittedAccountsMode,
    permittedAccounts: cleanStringList(input.permittedAccounts, 50, 80),
    groupMessagesMode: input.groupMessagesMode,
    groupHashtags: cleanStringList(input.groupHashtags, 15, 40),
    permittedGroups: cleanStringList(input.permittedGroups, 50, 80),
    customInstructions: input.customInstructions.trim().slice(0, 2000),
    tone: (input.tone.trim() || 'friendly and professional').slice(0, 80),
    preferredLanguage: (input.preferredLanguage.trim() || 'en').slice(0, 16),
    cooldownSeconds: Math.max(0, Math.min(3600, Math.round(Number(input.cooldownSeconds) || 0))),
    autoReplyEnabled: true,
    emergencyStop: false,
    whatsappStatus: 'unlinked' as WhatsAppLinkStatus,
    queriesCount: 0,
    receivedCount: 0,
    sentCount: 0,
    heldCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  db.accounts[accountId] = payload;
  const logId = generateId('log');
  db.logs[accountId] = {
    ...(db.logs[accountId] ?? {}),
    [logId]: {
      id: logId,
      ownerId,
      accountId,
      level: 'info',
      category: 'account',
      message: `Created VibeAgent account "${payload.accountName}" on device "${payload.deviceLabel}" (${payload.managementMode} mode).`,
      createdAt: now,
    },
  };

  writeDb(db, true);
  notifyTopic('accounts');
  notifyTopic(`account:${accountId}:logs`);
  return payload;
}

export type UpdateVibeAccountPatch = Partial<
  Pick<
    VibeAccount,
    | 'accountName'
    | 'ownerDisplayName'
    | 'phoneNumber'
    | 'deviceLabel'
    | 'agentResponseStyle'
    | 'managementMode'
    | 'permittedAccountsMode'
    | 'permittedAccounts'
    | 'groupMessagesMode'
    | 'groupHashtags'
    | 'permittedGroups'
    | 'customInstructions'
    | 'tone'
    | 'preferredLanguage'
    | 'cooldownSeconds'
    | 'autoReplyEnabled'
    | 'emergencyStop'
    | 'whatsappStatus'
  >
>;

export async function updateVibeAccount(
  accountId: string,
  ownerId: string,
  patch: UpdateVibeAccountPatch,
  logSummary?: string
): Promise<void> {
  const db = readDb();
  const existing = db.accounts[accountId];
  if (!existing) return;

  const updated: VibeAccount = {
    ...existing,
    updatedAt: Date.now(),
  };

  if (patch.accountName !== undefined) updated.accountName = patch.accountName.trim().slice(0, 80);
  if (patch.ownerDisplayName !== undefined) updated.ownerDisplayName = patch.ownerDisplayName.trim().slice(0, 80);
  if (patch.phoneNumber !== undefined) updated.phoneNumber = patch.phoneNumber.trim().slice(0, 32);
  if (patch.deviceLabel !== undefined) updated.deviceLabel = patch.deviceLabel.trim().slice(0, 60);
  if (patch.agentResponseStyle !== undefined) updated.agentResponseStyle = patch.agentResponseStyle.trim().slice(0, 1200);
  if (patch.managementMode !== undefined) updated.managementMode = patch.managementMode;
  if (patch.permittedAccountsMode !== undefined) updated.permittedAccountsMode = patch.permittedAccountsMode;
  if (patch.permittedAccounts !== undefined) updated.permittedAccounts = cleanStringList(patch.permittedAccounts, 50, 80);
  if (patch.groupMessagesMode !== undefined) updated.groupMessagesMode = patch.groupMessagesMode;
  if (patch.groupHashtags !== undefined) updated.groupHashtags = cleanStringList(patch.groupHashtags, 15, 40);
  if (patch.permittedGroups !== undefined) updated.permittedGroups = cleanStringList(patch.permittedGroups, 50, 80);
  if (patch.customInstructions !== undefined) updated.customInstructions = patch.customInstructions.trim().slice(0, 2000);
  if (patch.tone !== undefined) updated.tone = patch.tone.trim().slice(0, 80);
  if (patch.preferredLanguage !== undefined) updated.preferredLanguage = patch.preferredLanguage.trim().slice(0, 16);
  if (patch.cooldownSeconds !== undefined) {
    updated.cooldownSeconds = Math.max(0, Math.min(3600, Math.round(Number(patch.cooldownSeconds) || 0)));
  }
  if (typeof patch.autoReplyEnabled === 'boolean') updated.autoReplyEnabled = patch.autoReplyEnabled;
  if (typeof patch.emergencyStop === 'boolean') updated.emergencyStop = patch.emergencyStop;
  if (patch.whatsappStatus !== undefined) updated.whatsappStatus = patch.whatsappStatus;

  db.accounts[accountId] = updated;
  writeDb(db, true);
  notifyTopic('accounts');

  if (logSummary) {
    await addAccountLog(
      accountId,
      ownerId,
      patch.emergencyStop === true ? 'security' : 'info',
      patch.emergencyStop !== undefined ? 'security' : 'settings',
      logSummary
    );
  }
}

export async function deleteVibeAccount(accountId: string): Promise<void> {
  const db = readDb();
  db.deletedAccountIds = {
    ...(db.deletedAccountIds ?? {}),
    [accountId]: Date.now(),
  };
  delete db.accounts[accountId];
  delete db.messages[accountId];
  delete db.logs[accountId];
  delete db.contactRules[accountId];
  delete db.workflows[accountId];
  delete db.workflowEntries[accountId];
  delete db.notes[accountId];
  writeDb(db, true);

  notifyTopic('accounts');
  notifyTopic(`account:${accountId}:messages`);
  notifyTopic(`account:${accountId}:logs`);
  notifyTopic(`account:${accountId}:rules`);
  notifyTopic(`account:${accountId}:workflows`);
  notifyTopic(`account:${accountId}:entries`);
  notifyTopic(`account:${accountId}:notes`);
}

export function subscribeAccountMessages(
  accountId: string,
  ownerId: string,
  onData: (messages: AccountMessage[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return subscribeTopic(`account:${accountId}:messages`, () => {
    try {
      const db = readDb();
      const map = db.messages[accountId] ?? {};
      const items = Object.values(map)
        .filter((m) => m.ownerId === ownerId)
        .map((m) => ({ ...m }))
        .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt))
        .slice(0, 100);
      onData(items);
    } catch (err) {
      if (onError && err instanceof Error) onError(err);
    }
  });
}

export async function addAccountMessage(
  accountId: string,
  ownerId: string,
  input: {
    direction: MessageDirection;
    senderName: string;
    senderPhone: string;
    chatType: 'direct' | 'group';
    groupName?: string;
    body: string;
    suggestedReply?: string;
    status?: MessageStatus;
    reason?: string;
  }
): Promise<void> {
  const db = readDb();
  const now = Date.now();
  const msgId = generateId('msg');
  const logId = generateId('log');
  const status: MessageStatus =
    input.status || (input.direction === 'held' ? 'held' : input.direction === 'sent' ? 'delivered' : 'logged');

  const msg: AccountMessage = {
    id: msgId,
    ownerId,
    accountId,
    direction: input.direction,
    senderName: (input.senderName.trim() || 'Unknown Contact').slice(0, 80),
    senderPhone: input.senderPhone.trim().slice(0, 32),
    chatType: input.chatType,
    groupName: (input.groupName || '').trim().slice(0, 80),
    body: input.body.trim().slice(0, 2000),
    suggestedReply: (input.suggestedReply || '').trim().slice(0, 2000),
    status,
    reason: (input.reason || '').trim().slice(0, 240),
    createdAt: now,
    updatedAt: now,
  };

  const nextMessages = { ...(db.messages[accountId] ?? {}), [msgId]: msg };
  db.messages[accountId] = trimMapByTimestamp(nextMessages, 200, (m) => timestampToMillis(m.createdAt));

  const acc = db.accounts[accountId];
  if (acc) {
    acc.queriesCount = (acc.queriesCount || 0) + 1;
    if (input.direction === 'received') acc.receivedCount = (acc.receivedCount || 0) + 1;
    if (input.direction === 'sent') acc.sentCount = (acc.sentCount || 0) + 1;
    if (input.direction === 'held') acc.heldCount = (acc.heldCount || 0) + 1;
    acc.updatedAt = now;
  }

  const nextLogs = {
    ...(db.logs[accountId] ?? {}),
    [logId]: {
      id: logId,
      ownerId,
      accountId,
      level: (input.direction === 'held' ? 'warn' : 'info') as LogLevel,
      category: 'message',
      message: `Recorded ${input.direction} ${input.chatType} message for ${input.senderName.trim() || 'contact'}.`,
      createdAt: now,
    },
  };
  db.logs[accountId] = trimMapByTimestamp(nextLogs, 200, (l) => timestampToMillis(l.createdAt));

  writeDb(db, true);
  notifyTopic('accounts');
  notifyTopic(`account:${accountId}:messages`);
  notifyTopic(`account:${accountId}:logs`);
}

export async function resolveHeldMessage(
  accountId: string,
  messageId: string,
  ownerId: string,
  action: 'approve' | 'reject' | 'clear',
  editedReply?: string
): Promise<void> {
  const db = readDb();
  const now = Date.now();
  const acc = db.accounts[accountId];
  const msgMap = db.messages[accountId] ?? {};
  const msg = msgMap[messageId];
  const logId = generateId('log');

  if (!msg) {
    const nextLogs = {
      ...(db.logs[accountId] ?? {}),
      [logId]: {
        id: logId,
        ownerId,
        accountId,
        level: (action === 'reject' ? 'warn' : 'info') as LogLevel,
        category: 'review',
        message:
          action === 'clear'
            ? 'Cleared held conversation from review queue.'
            : action === 'approve'
            ? 'Approved held reply and moved to Sent ledger.'
            : 'Rejected held reply draft.',
        createdAt: now,
      },
    };
    db.logs[accountId] = trimMapByTimestamp(nextLogs, 200, (l) => timestampToMillis(l.createdAt));
    writeDb(db);
    notifyTopic(`account:${accountId}:logs`);
    return;
  }

  const wasHeld = msg.status === 'held';
  const shouldDecrementHeld = wasHeld && (acc?.heldCount ?? 0) > 0;

  if (action === 'approve') {
    msg.direction = 'sent';
    msg.status = 'approved';
    msg.updatedAt = now;
    if (editedReply !== undefined) {
      msg.suggestedReply = editedReply.trim().slice(0, 2000);
    }
    if (acc) {
      acc.sentCount = (acc.sentCount || 0) + 1;
      if (shouldDecrementHeld) acc.heldCount = Math.max(0, (acc.heldCount || 0) - 1);
      acc.updatedAt = now;
    }
    db.logs[accountId] = {
      ...(db.logs[accountId] ?? {}),
      [logId]: {
        id: logId,
        ownerId,
        accountId,
        level: 'info',
        category: 'review',
        message: 'Approved held reply and moved to Sent ledger.',
        createdAt: now,
      },
    };
  } else if (action === 'clear') {
    msg.direction = 'held';
    msg.status = 'logged';
    msg.updatedAt = now;
    if (acc && shouldDecrementHeld) {
      acc.heldCount = Math.max(0, (acc.heldCount || 0) - 1);
      acc.updatedAt = now;
    }
    db.logs[accountId] = {
      ...(db.logs[accountId] ?? {}),
      [logId]: {
        id: logId,
        ownerId,
        accountId,
        level: 'info',
        category: 'review',
        message: 'Cleared held conversation and archived in audit log.',
        createdAt: now,
      },
    };
  } else {
    msg.status = 'rejected';
    msg.updatedAt = now;
    if (acc && shouldDecrementHeld) {
      acc.heldCount = Math.max(0, (acc.heldCount || 0) - 1);
      acc.updatedAt = now;
    }
    db.logs[accountId] = {
      ...(db.logs[accountId] ?? {}),
      [logId]: {
        id: logId,
        ownerId,
        accountId,
        level: 'warn',
        category: 'review',
        message: 'Rejected held reply draft.',
        createdAt: now,
      },
    };
  }

  db.messages[accountId] = msgMap;
  writeDb(db, true);
  notifyTopic('accounts');
  notifyTopic(`account:${accountId}:messages`);
  notifyTopic(`account:${accountId}:logs`);
}

export function subscribeAccountLogs(
  accountId: string,
  ownerId: string,
  onData: (logs: AccountLog[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return subscribeTopic(`account:${accountId}:logs`, () => {
    try {
      const db = readDb();
      const map = db.logs[accountId] ?? {};
      const items = Object.values(map)
        .filter((l) => l.ownerId === ownerId)
        .map((l) => ({ ...l }))
        .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt))
        .slice(0, 100);
      onData(items);
    } catch (err) {
      if (onError && err instanceof Error) onError(err);
    }
  });
}

export async function addAccountLog(
  accountId: string,
  ownerId: string,
  level: LogLevel,
  category: string,
  message: string
): Promise<void> {
  const db = readDb();
  const logId = generateId('log');
  const nextLogs = {
    ...(db.logs[accountId] ?? {}),
    [logId]: {
      id: logId,
      ownerId,
      accountId,
      level,
      category: category.trim().slice(0, 40),
      message: message.trim().slice(0, 500),
      createdAt: Date.now(),
    },
  };
  db.logs[accountId] = trimMapByTimestamp(nextLogs, 200, (l) => timestampToMillis(l.createdAt));
  writeDb(db);
  notifyTopic(`account:${accountId}:logs`);
}

export function subscribeContactRules(
  accountId: string,
  ownerId: string,
  onData: (rules: ContactRule[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return subscribeTopic(`account:${accountId}:rules`, () => {
    try {
      const db = readDb();
      const map = db.contactRules[accountId] ?? {};
      const items = Object.values(map)
        .filter((r) => r.ownerId === ownerId)
        .map((r) => ({ ...r }))
        .sort((a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt))
        .slice(0, 100);
      onData(items);
    } catch (err) {
      if (onError && err instanceof Error) onError(err);
    }
  });
}

export async function saveContactRule(
  accountId: string,
  ownerId: string,
  input: {
    id?: string;
    contactName: string;
    contactPhone: string;
    permission: ContactPermission;
    customInstruction: string;
  }
): Promise<void> {
  const db = readDb();
  const now = Date.now();
  const ruleId = input.id || generateId('rule');
  const existing = db.contactRules[accountId]?.[ruleId];

  db.contactRules[accountId] = {
    ...(db.contactRules[accountId] ?? {}),
    [ruleId]: {
      id: ruleId,
      ownerId,
      accountId,
      contactName: input.contactName.trim().slice(0, 80),
      contactPhone: input.contactPhone.trim().slice(0, 40),
      permission: input.permission,
      customInstruction: input.customInstruction.trim().slice(0, 1200),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    },
  };

  writeDb(db, true);
  notifyTopic(`account:${accountId}:rules`);

  await addAccountLog(
    accountId,
    ownerId,
    'info',
    'permissions',
    `Saved rule for ${input.contactName.trim()} (${input.permission}).`
  );
}

export async function deleteContactRule(
  accountId: string,
  ruleId: string,
  ownerId: string,
  contactName: string
): Promise<void> {
  const db = readDb();
  if (db.contactRules[accountId]) {
    delete db.contactRules[accountId][ruleId];
  }
  writeDb(db, true);
  notifyTopic(`account:${accountId}:rules`);
  await addAccountLog(accountId, ownerId, 'info', 'permissions', `Removed contact rule for ${contactName}.`);
}

function toSafeRecordId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `srv_${cleaned}`.slice(0, 120);
}

/**
 * Idempotently persists a real WhatsApp server activity message into local workspace storage.
 */
export async function syncServerMessageToFirestore(
  accountId: string,
  ownerId: string,
  msg: {
    id: string;
    direction: MessageDirection;
    senderName: string;
    senderPhone: string;
    chatType: 'direct' | 'group';
    groupName?: string;
    body: string;
    suggestedReply?: string;
    status: MessageStatus;
    reason?: string;
  }
): Promise<boolean> {
  try {
    const db = readDb();
    const docId = toSafeRecordId(msg.id);
    const map = db.messages[accountId] ?? {};
    if (map[docId]) return false;

    const now = Date.now();
    map[docId] = {
      id: docId,
      ownerId,
      accountId,
      direction: msg.direction,
      senderName: (msg.senderName?.trim() || 'Unknown Contact').slice(0, 80),
      senderPhone: (msg.senderPhone || '').trim().slice(0, 32),
      chatType: msg.chatType === 'group' ? 'group' : 'direct',
      groupName: (msg.groupName || '').trim().slice(0, 80),
      body: (msg.body?.trim() || '[empty message]').slice(0, 2000),
      suggestedReply: (msg.suggestedReply || '').trim().slice(0, 2000),
      status: msg.status,
      reason: (msg.reason || '').trim().slice(0, 240),
      createdAt: now,
      updatedAt: now,
    };
    db.messages[accountId] = trimMapByTimestamp(map, 200, (m) => timestampToMillis(m.createdAt));

    const acc = db.accounts[accountId];
    if (acc) {
      acc.queriesCount = (acc.queriesCount || 0) + 1;
      if (msg.direction === 'received') acc.receivedCount = (acc.receivedCount || 0) + 1;
      if (msg.direction === 'sent') acc.sentCount = (acc.sentCount || 0) + 1;
      if (msg.direction === 'held') acc.heldCount = (acc.heldCount || 0) + 1;
      acc.updatedAt = now;
    }

    writeDb(db);
    notifyTopic('accounts');
    notifyTopic(`account:${accountId}:messages`);
    return true;
  } catch {
    return false;
  }
}

/**
 * Idempotently persists a real WhatsApp server audit log entry into local workspace storage.
 */
export async function syncServerLogToFirestore(
  accountId: string,
  ownerId: string,
  entry: {
    id: string;
    level: LogLevel;
    category: string;
    message: string;
  }
): Promise<boolean> {
  try {
    const db = readDb();
    const docId = toSafeRecordId(entry.id);
    const map = db.logs[accountId] ?? {};
    if (map[docId]) return false;

    map[docId] = {
      id: docId,
      ownerId,
      accountId,
      level: entry.level,
      category: (entry.category || 'system').trim().slice(0, 40),
      message: (entry.message?.trim() || 'Event logged').slice(0, 500),
      createdAt: Date.now(),
    };
    db.logs[accountId] = trimMapByTimestamp(map, 200, (l) => timestampToMillis(l.createdAt));
    writeDb(db);
    notifyTopic(`account:${accountId}:logs`);
    return true;
  } catch {
    return false;
  }
}

function toSafeWorkflowDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_');
  return (cleaned || `wf_${Date.now()}`).slice(0, 120);
}

export function subscribeAccountWorkflows(
  accountId: string,
  ownerId: string,
  onData: (workflows: CustomWorkflow[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return subscribeTopic(`account:${accountId}:workflows`, () => {
    try {
      const db = readDb();
      const map = db.workflows[accountId] ?? {};
      const items: CustomWorkflow[] = Object.values(map)
        .filter((wf) => !wf.ownerId || wf.ownerId === ownerId)
        .map(({ ownerId: _ignored, ...rest }) => ({ ...rest }))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 50);
      onData(items);
    } catch (err) {
      if (onError && err instanceof Error) onError(err);
    }
  });
}

export async function saveAccountWorkflow(
  accountId: string,
  ownerId: string,
  workflow: CustomWorkflow
): Promise<void> {
  const db = readDb();
  const docId = toSafeWorkflowDocId(workflow.id);
  const existing = db.workflows[accountId]?.[docId];
  const now = Date.now();

  const selectedChats = (workflow.selectedChats || [])
    .filter((c) => Boolean(c.jid?.trim()))
    .slice(0, 50)
    .map((c) => ({
      jid: c.jid.trim().slice(0, 128),
      name: (c.name || c.jid.replace('@g.us', '').replace('@s.whatsapp.net', '') || 'Chat').trim().slice(0, 120),
      isGroup: Boolean(c.isGroup || c.jid.endsWith('@g.us')),
    }));

  const triggerTags = cleanStringList(workflow.triggerTags || [], 20, 60);
  const queryTags = cleanStringList(workflow.queryTags || [], 15, 60);

  db.workflows[accountId] = {
    ...(db.workflows[accountId] ?? {}),
    [docId]: {
      id: docId,
      ownerId,
      name: (workflow.name.trim() || 'Untitled Workflow').slice(0, 80),
      description: (workflow.description || '').trim().slice(0, 240),
      enabled: Boolean(workflow.enabled),
      pattern: workflow.pattern,
      audience: workflow.audience,
      replyMode: workflow.replyMode,
      targetMode: workflow.targetMode,
      selectedChats,
      triggerMode: workflow.triggerMode,
      triggerTags,
      queryTags,
      instructionPrompt: (workflow.instructionPrompt || '').trim().slice(0, 2000),
      captureOwnMessages: Boolean(workflow.captureOwnMessages),
      createdAt: existing?.createdAt || workflow.createdAt || now,
      updatedAt: now,
    },
  };

  writeDb(db, true);
  notifyTopic(`account:${accountId}:workflows`);
}

export async function deleteAccountWorkflow(
  accountId: string,
  workflowId: string
): Promise<void> {
  const db = readDb();
  const docId = toSafeWorkflowDocId(workflowId);
  if (db.workflows[accountId]) {
    delete db.workflows[accountId][docId];
  }
  writeDb(db, true);
  notifyTopic(`account:${accountId}:workflows`);
}

export function subscribeWorkflowEntries(
  accountId: string,
  ownerId: string,
  onData: (entries: WorkflowEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return subscribeTopic(`account:${accountId}:entries`, () => {
    try {
      const db = readDb();
      const map = db.workflowEntries[accountId] ?? {};
      const items: WorkflowEntry[] = Object.values(map)
        .filter((entry) => !entry.ownerId || entry.ownerId === ownerId)
        .map(({ ownerId: _ignored, ...rest }) => ({ ...rest }))
        .sort((a, b) => b.capturedAt - a.capturedAt)
        .slice(0, 150);
      onData(items);
    } catch (err) {
      if (onError && err instanceof Error) onError(err);
    }
  });
}

export async function syncWorkflowEntryToFirestore(
  accountId: string,
  ownerId: string,
  entry: WorkflowEntry
): Promise<boolean> {
  try {
    const db = readDb();
    const docId = toSafeWorkflowDocId(entry.id);
    const map = db.workflowEntries[accountId] ?? {};
    if (map[docId]) return false;

    map[docId] = {
      id: docId,
      ownerId,
      workflowId: (entry.workflowId || 'wf').slice(0, 80),
      workflowName: (entry.workflowName?.trim() || 'Workflow').slice(0, 80),
      pattern: entry.pattern,
      audience: entry.audience,
      sourceJid: (entry.sourceJid?.trim() || 'chat').slice(0, 128),
      sourceName: (entry.sourceName?.trim() || 'Chat').slice(0, 120),
      groupName: (entry.groupName || '').trim().slice(0, 120),
      isGroup: Boolean(entry.isGroup),
      senderName: (entry.senderName?.trim() || 'Unknown').slice(0, 80),
      senderPhone: (entry.senderPhone || '').trim().slice(0, 40),
      triggerMatched: (entry.triggerMatched || '').trim().slice(0, 60),
      rawMessage: (entry.rawMessage?.trim() || '[empty]').slice(0, 2000),
      capturedAt: Math.max(0, Math.round(Number(entry.capturedAt) || Date.now())),
      date: (entry.date?.trim() || new Date().toLocaleDateString()).slice(0, 60),
      time: (entry.time?.trim() || new Date().toLocaleTimeString()).slice(0, 40),
      dueDate: (entry.dueDate || '').trim().slice(0, 80),
      subject: (entry.subject?.trim() || 'General').slice(0, 120),
      info: (entry.info || '').trim().slice(0, 500),
      fullSummary: (entry.fullSummary?.trim() || entry.rawMessage?.trim() || 'Captured entry').slice(0, 1200),
      replySent: (entry.replySent || '').trim().slice(0, 500),
      status: entry.status || 'new',
    };
    db.workflowEntries[accountId] = trimMapByTimestamp(map, 200, (e) => e.capturedAt);
    writeDb(db);
    notifyTopic(`account:${accountId}:entries`);
    return true;
  } catch {
    return false;
  }
}

export async function updateWorkflowEntryStatusFirestore(
  accountId: string,
  entryId: string,
  status: WorkflowEntryStatus
): Promise<void> {
  const db = readDb();
  const docId = toSafeWorkflowDocId(entryId);
  const existing = db.workflowEntries[accountId]?.[docId];
  if (!existing) return;
  existing.status = status;
  writeDb(db, true);
  notifyTopic(`account:${accountId}:entries`);
}

export async function deleteWorkflowEntryFirestore(
  accountId: string,
  entryId: string
): Promise<void> {
  const db = readDb();
  const docId = toSafeWorkflowDocId(entryId);
  if (db.workflowEntries[accountId]) {
    delete db.workflowEntries[accountId][docId];
  }
  writeDb(db, true);
  notifyTopic(`account:${accountId}:entries`);
}

export function subscribeAccountNotes(
  accountId: string,
  ownerId: string,
  onData: (notes: AccountNote[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return subscribeTopic(`account:${accountId}:notes`, () => {
    try {
      const db = readDb();
      const map = db.notes[accountId] ?? {};
      const items = Object.values(map)
        .filter((n) => n.ownerId === ownerId)
        .map((n) => ({ ...n }))
        .sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt);
        })
        .slice(0, 150);
      onData(items);
    } catch (err) {
      if (onError && err instanceof Error) onError(err);
    }
  });
}

export async function saveAccountNote(
  accountId: string,
  ownerId: string,
  input: {
    id?: string;
    title: string;
    content: string;
    source?: 'whatsapp' | 'website';
    sourceName?: string;
    pinned?: boolean;
  }
): Promise<string> {
  const db = readDb();
  const cleanId = input.id ? toSafeWorkflowDocId(input.id) : generateId('note');
  const existing = db.notes[accountId]?.[cleanId];
  const now = Date.now();
  const title = (input.title.trim() || input.content.trim().slice(0, 60) || 'Saved Note').slice(0, 120);
  const content = (input.content.trim() || title).slice(0, 2000);

  db.notes[accountId] = {
    ...(db.notes[accountId] ?? {}),
    [cleanId]: {
      id: cleanId,
      ownerId,
      accountId,
      title,
      content,
      source: existing?.source ?? (input.source === 'whatsapp' ? 'whatsapp' : 'website'),
      sourceName: existing?.sourceName ?? (input.sourceName?.trim() || 'Website Console').slice(0, 120),
      pinned: typeof input.pinned === 'boolean' ? input.pinned : Boolean(existing?.pinned),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    },
  };

  writeDb(db, true);
  notifyTopic(`account:${accountId}:notes`);
  return cleanId;
}

export async function syncServerNoteToFirestore(
  accountId: string,
  ownerId: string,
  note: {
    id: string;
    title: string;
    content: string;
    source: 'whatsapp' | 'website';
    sourceName: string;
    pinned: boolean;
  }
): Promise<boolean> {
  try {
    const db = readDb();
    const docId = toSafeWorkflowDocId(note.id);
    const map = db.notes[accountId] ?? {};
    if (map[docId]) return false;

    const now = Date.now();
    const title = (note.title.trim() || 'Saved Note').slice(0, 120);
    const content = (note.content.trim() || title).slice(0, 2000);
    map[docId] = {
      id: docId,
      ownerId,
      accountId,
      title,
      content,
      source: note.source === 'whatsapp' ? 'whatsapp' : 'website',
      sourceName: (note.sourceName?.trim() || 'WhatsApp').slice(0, 120),
      pinned: Boolean(note.pinned),
      createdAt: now,
      updatedAt: now,
    };
    db.notes[accountId] = map;
    writeDb(db);
    notifyTopic(`account:${accountId}:notes`);
    return true;
  } catch {
    return false;
  }
}

export async function deleteAccountNote(
  accountId: string,
  noteId: string
): Promise<void> {
  const db = readDb();
  const docId = toSafeWorkflowDocId(noteId);
  if (db.notes[accountId]) {
    delete db.notes[accountId][docId];
  }
  writeDb(db, true);
  notifyTopic(`account:${accountId}:notes`);
}

export async function seedHomeworkBotWorkflowsForAccount(
  accountId: string,
  ownerId: string
): Promise<void> {
  await Promise.all(
    CLIENT_DEFAULT_880_WORKFLOWS.map((wf) => saveAccountWorkflow(accountId, ownerId, wf))
  );

  await saveAccountNote(accountId, ownerId, {
    id: 'note_welcome_8801938463001',
    title: 'Homework & Save Notes Bot (+8801938463001) Ready',
    content:
      'Pair WhatsApp number +8801938463001 in the WhatsApp Link tab when ready. Send #Homework in any group to save assignments silently, send #LatestHomework to reply with the latest saved homework info, and send "Save notes: ..." or #SaveNote in WhatsApp (or type notes here) to store notes on your account and view them on this website.',
    source: 'website',
    sourceName: 'Website Console',
    pinned: true,
  }).catch(() => {});
}

export async function provisionHomeworkBot880Account(
  ownerId: string,
  ownerDisplayName: string
): Promise<VibeAccount> {
  const created = await createVibeAccount(ownerId, {
    accountName: `Homework Bot (${HOMEWORK_BOT_PHONE})`,
    ownerDisplayName: ownerDisplayName.trim() || 'Mahmud Nil',
    phoneNumber: HOMEWORK_BOT_PHONE,
    deviceLabel: 'Homework & Save Notes Bot',
    agentResponseStyle:
      'Receive & Save Only Mode. Saves incoming WhatsApp messages, #Homework posts, and Save Notes silently. Replies ONLY when someone triggers #LatestHomework with the latest saved homework summary.',
    managementMode: 'auto',
    permittedAccountsMode: 'all',
    permittedAccounts: [],
    groupMessagesMode: 'triggers',
    groupHashtags: ['#Homework', '#LatestHomework', '#SaveNote'],
    permittedGroups: [],
    customInstructions:
      'Receive and save only bot for +8801938463001. Save every #Homework assignment and Save notes message silently to the account and show on the website. Reply only when #LatestHomework is triggered.',
    tone: 'concise and helpful',
    preferredLanguage: 'en',
    cooldownSeconds: 0,
  });

  await seedHomeworkBotWorkflowsForAccount(created.id, ownerId);

  return created;
}

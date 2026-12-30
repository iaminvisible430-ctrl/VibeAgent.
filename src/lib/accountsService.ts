import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';
import {
  isLeakedLegacy8801782242874Log,
  isLeakedLegacy8801782242874Message,
  isTestStubEntry,
  isTestStubLog,
  LEGACY_SHARED_SESSION_PHONE,
  sanitizeDbState,
} from './isolation.ts';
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
  type HoldCategory,
  type LogLevel,
  type MessageDirection,
  type MessageStatus,
  type VibeAccount,
  type WhatsAppLinkStatus,
  type WorkflowEntry,
  type WorkflowEntryStatus,
} from './types.ts';

export { sanitizeDbState };
export type Unsubscribe = () => void;

export interface WorkspaceUserInput {
  uid: string;
  displayName?: string | null;
  email?: string | null;
  photoURL?: string | null;
}

const VALID_HOLD_CATEGORIES = new Set<HoldCategory>([
  'emergency',
  'financial',
  'item_request',
  'sensitive',
]);

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function toSafeDocId(raw: string, fallbackPrefix = 'doc'): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  const resolved = cleaned || `${fallbackPrefix}_${Date.now()}`;
  return resolved.slice(0, 120);
}

function toSafeServerId(raw: string): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `srv_${cleaned || Date.now()}`.slice(0, 120);
}

function cleanStringList(items: string[], maxItems: number, maxLen: number): string[] {
  const out: string[] = [];
  for (const raw of items) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim().slice(0, maxLen);
    if (trimmed && !out.includes(trimmed)) {
      out.push(trimmed);
    }
    if (out.length >= maxItems) break;
  }
  return out;
}

function nonEmpty(value: string | undefined | null, fallback: string, maxLen: number): string {
  const cleaned = (value || '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function forwardSnapshotError(
  err: unknown,
  op: OperationType,
  path: string,
  onError?: (err: Error) => void
): void {
  try {
    handleFirestoreError(err, op, path);
  } catch (wrapped) {
    if (onError && wrapped instanceof Error) {
      onError(wrapped);
    }
  }
}

export async function upsertUserProfile(user: WorkspaceUserInput): Promise<void> {
  const path = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const displayName = nonEmpty(user.displayName || user.email?.split('@')[0], 'Workspace Owner', 80);
  const email = (user.email || '').trim().slice(0, 160);
  const photoURL = (user.photoURL || '').trim().slice(0, 500);

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (existingSnap.exists()) {
    const existing = existingSnap.data();
    if (existing.displayName === displayName && (existing.photoURL || '') === photoURL) {
      return;
    }
    try {
      await updateDoc(userRef, {
        displayName,
        photoURL,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    return;
  }

  try {
    await setDoc(userRef, {
      userId: user.uid,
      displayName,
      email,
      photoURL,
      plan: 'free',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeUserAccounts(
  ownerId: string,
  onData: (accounts: VibeAccount[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'vibeAccounts'), where('ownerId', '==', ownerId), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => {
          const data = d.data() as VibeAccount;
          const pendingNow = d.metadata.hasPendingWrites ? Date.now() : 0;
          return {
            ...data,
            id: d.id,
            createdAt: data.createdAt ?? pendingNow,
            updatedAt: data.updatedAt ?? pendingNow,
          };
        })
        .sort(
          (a, b) =>
            Math.max(timestampToMillis(b.updatedAt), timestampToMillis(b.createdAt)) -
            Math.max(timestampToMillis(a.updatedAt), timestampToMillis(a.createdAt))
        );
      onData(items);
    },
    (err) => forwardSnapshotError(err, OperationType.LIST, 'vibeAccounts', onError)
  );
}

export async function createVibeAccount(
  ownerId: string,
  input: CreateVibeAccountInput
): Promise<VibeAccount> {
  const accountId = generateId('acc');
  const logId = generateId('log');
  const now = Date.now();

  const accountName = nonEmpty(input.accountName, 'VibeAgent Account', 80);
  const ownerDisplayName = nonEmpty(input.ownerDisplayName, 'Account Owner', 80);
  const phoneNumber = (input.phoneNumber || '').trim().slice(0, 32);
  const deviceLabel = nonEmpty(input.deviceLabel, 'Primary Device', 60);
  const agentResponseStyle = (input.agentResponseStyle || '').trim().slice(0, 1200);
  const permittedAccounts = cleanStringList(input.permittedAccounts || [], 50, 80);
  const groupHashtags = cleanStringList(input.groupHashtags || [], 15, 40);
  const permittedGroups = cleanStringList(input.permittedGroups || [], 50, 80);
  const customInstructions = (input.customInstructions || '').trim().slice(0, 2000);
  const tone = nonEmpty(input.tone, 'friendly and professional', 80);
  const preferredLanguage = nonEmpty(input.preferredLanguage, 'en', 16);
  const cooldownSeconds = Math.max(0, Math.min(3600, Math.round(Number(input.cooldownSeconds) || 0)));

  const firestorePayload = {
    id: accountId,
    ownerId,
    accountName,
    ownerDisplayName,
    phoneNumber,
    deviceLabel,
    agentResponseStyle,
    managementMode: input.managementMode,
    permittedAccountsMode: input.permittedAccountsMode,
    permittedAccounts,
    groupMessagesMode: input.groupMessagesMode,
    groupHashtags,
    permittedGroups,
    customInstructions,
    tone,
    preferredLanguage,
    cooldownSeconds,
    autoReplyEnabled: true,
    emergencyStop: false,
    whatsappStatus: 'unlinked' as WhatsAppLinkStatus,
    queriesCount: 0,
    receivedCount: 0,
    sentCount: 0,
    heldCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'vibeAccounts', accountId), firestorePayload);
  batch.set(doc(db, 'vibeAccounts', accountId, 'logs', logId), {
    ownerId,
    accountId,
    level: 'info',
    category: 'account',
    message: `Created VibeAgent account "${accountName}" on device "${deviceLabel}" (${input.managementMode} mode).`.slice(
      0,
      500
    ),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `vibeAccounts/${accountId}`);
  }

  return {
    ...firestorePayload,
    createdAt: now,
    updatedAt: now,
  };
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
  const path = `vibeAccounts/${accountId}`;
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.accountName !== undefined) {
    updatePayload.accountName = nonEmpty(patch.accountName, 'VibeAgent Account', 80);
  }
  if (patch.ownerDisplayName !== undefined) {
    updatePayload.ownerDisplayName = nonEmpty(patch.ownerDisplayName, 'Account Owner', 80);
  }
  if (patch.phoneNumber !== undefined) {
    updatePayload.phoneNumber = patch.phoneNumber.trim().slice(0, 32);
  }
  if (patch.deviceLabel !== undefined) {
    updatePayload.deviceLabel = nonEmpty(patch.deviceLabel, 'Primary Device', 60);
  }
  if (patch.agentResponseStyle !== undefined) {
    updatePayload.agentResponseStyle = patch.agentResponseStyle.trim().slice(0, 1200);
  }
  if (patch.managementMode !== undefined) {
    updatePayload.managementMode = patch.managementMode;
  }
  if (patch.permittedAccountsMode !== undefined) {
    updatePayload.permittedAccountsMode = patch.permittedAccountsMode;
  }
  if (patch.permittedAccounts !== undefined) {
    updatePayload.permittedAccounts = cleanStringList(patch.permittedAccounts, 50, 80);
  }
  if (patch.groupMessagesMode !== undefined) {
    updatePayload.groupMessagesMode = patch.groupMessagesMode;
  }
  if (patch.groupHashtags !== undefined) {
    updatePayload.groupHashtags = cleanStringList(patch.groupHashtags, 15, 40);
  }
  if (patch.permittedGroups !== undefined) {
    updatePayload.permittedGroups = cleanStringList(patch.permittedGroups, 50, 80);
  }
  if (patch.customInstructions !== undefined) {
    updatePayload.customInstructions = patch.customInstructions.trim().slice(0, 2000);
  }
  if (patch.tone !== undefined) {
    updatePayload.tone = patch.tone.trim().slice(0, 80);
  }
  if (patch.preferredLanguage !== undefined) {
    updatePayload.preferredLanguage = patch.preferredLanguage.trim().slice(0, 16);
  }
  if (patch.cooldownSeconds !== undefined) {
    updatePayload.cooldownSeconds = Math.max(
      0,
      Math.min(3600, Math.round(Number(patch.cooldownSeconds) || 0))
    );
  }
  if (typeof patch.autoReplyEnabled === 'boolean') {
    updatePayload.autoReplyEnabled = patch.autoReplyEnabled;
  }
  if (typeof patch.emergencyStop === 'boolean') {
    updatePayload.emergencyStop = patch.emergencyStop;
  }
  if (patch.whatsappStatus !== undefined) {
    updatePayload.whatsappStatus = patch.whatsappStatus;
  }

  try {
    await updateDoc(doc(db, 'vibeAccounts', accountId), updatePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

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

export async function deleteVibeAccount(accountId: string, ownerId?: string): Promise<void> {
  const path = `vibeAccounts/${accountId}`;
  const uid = ownerId || auth.currentUser?.uid || '';
  const subcollections = [
    'messages',
    'logs',
    'contactRules',
    'workflows',
    'workflowEntries',
    'notes',
  ];

  if (uid) {
    for (const sub of subcollections) {
      try {
        const snap = await getDocs(
          query(collection(db, 'vibeAccounts', accountId, sub), where('ownerId', '==', uid), limit(100))
        );
        if (!snap.empty) {
          const batch = writeBatch(db);
          for (const d of snap.docs) {
            batch.delete(d.ref);
          }
          await batch.commit();
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `${path}/${sub}`);
      }
    }
  }

  try {
    await deleteDoc(doc(db, 'vibeAccounts', accountId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeAccountMessages(
  accountId: string,
  ownerId: string,
  onData: (messages: AccountMessage[]) => void,
  onError?: (err: Error) => void,
  accountPhone?: string
): Unsubscribe {
  const path = `vibeAccounts/${accountId}/messages`;
  const q = query(collection(db, 'vibeAccounts', accountId, 'messages'), where('ownerId', '==', ownerId), limit(100));
  const isLegacyOwner =
    accountPhone === undefined ? true : phonesMatch(accountPhone, LEGACY_SHARED_SESSION_PHONE);

  return onSnapshot(
    q,
    (snapshot) => {
      const items: AccountMessage[] = [];
      for (const d of snapshot.docs) {
        const msg = { ...(d.data() as Omit<AccountMessage, 'id'>), id: d.id };
        if (!isLegacyOwner && isLeakedLegacy8801782242874Message(msg)) {
          continue;
        }
        items.push(msg);
      }
      items.sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
      onData(items);
    },
    (err) => forwardSnapshotError(err, OperationType.LIST, path, onError)
  );
}

export async function addAccountMessage(
  accountId: string,
  ownerId: string,
  input: {
    direction: MessageDirection;
    holdCategory?: HoldCategory;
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
  const msgId = generateId('msg');
  const logId = generateId('log');
  const status: MessageStatus =
    input.status || (input.direction === 'held' ? 'held' : input.direction === 'sent' ? 'delivered' : 'logged');

  const senderName = nonEmpty(input.senderName, 'Unknown Contact', 80);
  const body = nonEmpty(input.body, '[empty message]', 2000);

  const msgPayload: Record<string, unknown> = {
    ownerId,
    accountId,
    direction: input.direction,
    senderName,
    senderPhone: (input.senderPhone || '').trim().slice(0, 32),
    chatType: input.chatType === 'group' ? 'group' : 'direct',
    groupName: (input.groupName || '').trim().slice(0, 80),
    body,
    suggestedReply: (input.suggestedReply || '').trim().slice(0, 2000),
    status,
    reason: (input.reason || '').trim().slice(0, 240),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.holdCategory && VALID_HOLD_CATEGORIES.has(input.holdCategory)) {
    msgPayload.holdCategory = input.holdCategory;
  }

  const accUpdate: Record<string, unknown> = {
    queriesCount: increment(1),
    updatedAt: serverTimestamp(),
  };
  if (input.direction === 'received') accUpdate.receivedCount = increment(1);
  if (input.direction === 'sent') accUpdate.sentCount = increment(1);
  if (input.direction === 'held') accUpdate.heldCount = increment(1);

  const batch = writeBatch(db);
  batch.set(doc(db, 'vibeAccounts', accountId, 'messages', msgId), msgPayload);
  batch.update(doc(db, 'vibeAccounts', accountId), accUpdate);
  batch.set(doc(db, 'vibeAccounts', accountId, 'logs', logId), {
    ownerId,
    accountId,
    level: input.direction === 'held' ? 'warn' : 'info',
    category: 'message',
    message: `Recorded ${input.direction} ${input.chatType} message for ${senderName}.`.slice(0, 500),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `vibeAccounts/${accountId}/messages/${msgId}`);
  }
}

export async function resolveHeldMessage(
  accountId: string,
  messageId: string,
  ownerId: string,
  action: 'approve' | 'reject' | 'clear',
  editedReply?: string
): Promise<void> {
  const cleanMsgId = toSafeDocId(messageId, 'msg');
  const msgRef = doc(db, 'vibeAccounts', accountId, 'messages', cleanMsgId);
  const accRef = doc(db, 'vibeAccounts', accountId);
  const logId = generateId('log');

  let msgSnap;
  let accSnap;
  try {
    [msgSnap, accSnap] = await Promise.all([getDoc(msgRef), getDoc(accRef)]);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `vibeAccounts/${accountId}/messages/${cleanMsgId}`);
  }

  const batch = writeBatch(db);
  const currentHeld = Number(accSnap.data()?.heldCount ?? 0);

  if (msgSnap.exists()) {
    const existing = msgSnap.data();
    const wasHeld = existing?.status === 'held';
    const shouldDecrementHeld = wasHeld && currentHeld > 0;

    if (action === 'approve') {
      const patch: Record<string, unknown> = {
        direction: 'sent',
        status: 'approved',
        updatedAt: serverTimestamp(),
      };
      if (editedReply !== undefined) {
        patch.suggestedReply = editedReply.trim().slice(0, 2000);
      }
      batch.update(msgRef, patch);
      batch.update(accRef, {
        sentCount: increment(1),
        ...(shouldDecrementHeld ? { heldCount: increment(-1) } : {}),
        updatedAt: serverTimestamp(),
      });
    } else if (action === 'clear') {
      batch.update(msgRef, {
        direction: 'held',
        status: 'logged',
        updatedAt: serverTimestamp(),
      });
      if (shouldDecrementHeld) {
        batch.update(accRef, {
          heldCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      batch.update(msgRef, {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
      if (shouldDecrementHeld) {
        batch.update(accRef, {
          heldCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  batch.set(doc(db, 'vibeAccounts', accountId, 'logs', logId), {
    ownerId,
    accountId,
    level: action === 'reject' ? 'warn' : 'info',
    category: 'review',
    message:
      action === 'clear'
        ? 'Cleared held conversation and archived in audit log.'
        : action === 'approve'
        ? 'Approved held reply and moved to Sent ledger.'
        : 'Rejected held reply draft.',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `vibeAccounts/${accountId}/messages/${cleanMsgId}`);
  }
}

export function subscribeAccountLogs(
  accountId: string,
  ownerId: string,
  onData: (logs: AccountLog[]) => void,
  onError?: (err: Error) => void,
  accountPhone?: string
): Unsubscribe {
  const path = `vibeAccounts/${accountId}/logs`;
  const q = query(collection(db, 'vibeAccounts', accountId, 'logs'), where('ownerId', '==', ownerId), limit(100));
  const isLegacyOwner =
    accountPhone === undefined ? true : phonesMatch(accountPhone, LEGACY_SHARED_SESSION_PHONE);

  return onSnapshot(
    q,
    (snapshot) => {
      const items: AccountLog[] = [];
      for (const d of snapshot.docs) {
        const log = { ...(d.data() as Omit<AccountLog, 'id'>), id: d.id };
        if (isTestStubLog(log)) continue;
        if (!isLegacyOwner && isLeakedLegacy8801782242874Log(log)) continue;
        items.push(log);
      }
      items.sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
      onData(items);
    },
    (err) => forwardSnapshotError(err, OperationType.LIST, path, onError)
  );
}

export async function addAccountLog(
  accountId: string,
  ownerId: string,
  level: LogLevel,
  category: string,
  message: string
): Promise<void> {
  const logId = generateId('log');
  const path = `vibeAccounts/${accountId}/logs/${logId}`;
  try {
    await setDoc(doc(db, 'vibeAccounts', accountId, 'logs', logId), {
      ownerId,
      accountId,
      level,
      category: nonEmpty(category, 'system', 40),
      message: nonEmpty(message, 'Event logged', 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeContactRules(
  accountId: string,
  ownerId: string,
  onData: (rules: ContactRule[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `vibeAccounts/${accountId}/contactRules`;
  const q = query(
    collection(db, 'vibeAccounts', accountId, 'contactRules'),
    where('ownerId', '==', ownerId),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => ({ ...(d.data() as Omit<ContactRule, 'id'>), id: d.id }))
        .sort((a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt));
      onData(items);
    },
    (err) => forwardSnapshotError(err, OperationType.LIST, path, onError)
  );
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
  const ruleId = input.id ? toSafeDocId(input.id, 'rule') : generateId('rule');
  const ruleRef = doc(db, 'vibeAccounts', accountId, 'contactRules', ruleId);
  const path = `vibeAccounts/${accountId}/contactRules/${ruleId}`;

  const contactName = nonEmpty(input.contactName, 'Contact', 80);
  const contactPhone = (input.contactPhone || '').trim().slice(0, 40);
  const customInstruction = (input.customInstruction || '').trim().slice(0, 1200);

  let exists = false;
  if (input.id) {
    try {
      exists = (await getDoc(ruleRef)).exists();
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
  }

  try {
    if (exists) {
      await updateDoc(ruleRef, {
        contactName,
        contactPhone,
        permission: input.permission,
        customInstruction,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ruleRef, {
        ownerId,
        accountId,
        contactName,
        contactPhone,
        permission: input.permission,
        customInstruction,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }

  await addAccountLog(
    accountId,
    ownerId,
    'info',
    'permissions',
    `Saved rule for ${contactName} (${input.permission}).`
  );
}

export async function deleteContactRule(
  accountId: string,
  ruleId: string,
  ownerId: string,
  contactName: string
): Promise<void> {
  const cleanId = toSafeDocId(ruleId, 'rule');
  const path = `vibeAccounts/${accountId}/contactRules/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'vibeAccounts', accountId, 'contactRules', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
  await addAccountLog(accountId, ownerId, 'info', 'permissions', `Removed contact rule for ${contactName}.`);
}

/**
 * Idempotently persists a real WhatsApp server activity message into Firestore.
 */
export async function syncServerMessageToFirestore(
  accountId: string,
  ownerId: string,
  msg: {
    id: string;
    direction: MessageDirection;
    holdCategory?: HoldCategory;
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
  const docId = toSafeServerId(msg.id);
  const msgRef = doc(db, 'vibeAccounts', accountId, 'messages', docId);
  const accRef = doc(db, 'vibeAccounts', accountId);
  const path = `vibeAccounts/${accountId}/messages/${docId}`;

  try {
    const existingSnap = await getDoc(msgRef);
    if (existingSnap.exists()) return false;

    const payload: Record<string, unknown> = {
      ownerId,
      accountId,
      direction: msg.direction,
      senderName: nonEmpty(msg.senderName, 'Unknown Contact', 80),
      senderPhone: (msg.senderPhone || '').trim().slice(0, 32),
      chatType: msg.chatType === 'group' ? 'group' : 'direct',
      groupName: (msg.groupName || '').trim().slice(0, 80),
      body: nonEmpty(msg.body, '[empty message]', 2000),
      suggestedReply: (msg.suggestedReply || '').trim().slice(0, 2000),
      status: msg.status,
      reason: (msg.reason || '').trim().slice(0, 240),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (msg.holdCategory && VALID_HOLD_CATEGORIES.has(msg.holdCategory)) {
      payload.holdCategory = msg.holdCategory;
    }

    const accUpdate: Record<string, unknown> = {
      queriesCount: increment(1),
      updatedAt: serverTimestamp(),
    };
    if (msg.direction === 'received') accUpdate.receivedCount = increment(1);
    if (msg.direction === 'sent') accUpdate.sentCount = increment(1);
    if (msg.direction === 'held') accUpdate.heldCount = increment(1);

    const batch = writeBatch(db);
    batch.set(msgRef, payload);
    batch.update(accRef, accUpdate);
    await batch.commit();
    return true;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, path);
    } catch {
      // Structured Firestore error already logged; prevent unhandled promise rejection in background sync
    }
    return false;
  }
}

/**
 * Idempotently persists a real WhatsApp server audit log entry into Firestore.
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
  const docId = toSafeServerId(entry.id);
  const logRef = doc(db, 'vibeAccounts', accountId, 'logs', docId);
  const path = `vibeAccounts/${accountId}/logs/${docId}`;

  try {
    const existingSnap = await getDoc(logRef);
    if (existingSnap.exists()) return false;

    await setDoc(logRef, {
      ownerId,
      accountId,
      level: entry.level,
      category: nonEmpty(entry.category, 'system', 40),
      message: nonEmpty(entry.message, 'Event logged', 500),
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.CREATE, path);
    } catch {
      // Already logged cleanly
    }
    return false;
  }
}

export function subscribeAccountWorkflows(
  accountId: string,
  ownerId: string,
  onData: (workflows: CustomWorkflow[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `vibeAccounts/${accountId}/workflows`;
  const q = query(
    collection(db, 'vibeAccounts', accountId, 'workflows'),
    where('ownerId', '==', ownerId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: CustomWorkflow[] = snapshot.docs
        .map((d) => {
          const raw = d.data() as Record<string, any>;
          const jids = Array.isArray(raw.selectedChatJids) ? (raw.selectedChatJids as string[]) : [];
          const names = Array.isArray(raw.selectedChatNames) ? (raw.selectedChatNames as string[]) : [];
          return {
            id: d.id,
            accountId,
            name: String(raw.name || 'Untitled Workflow'),
            description: String(raw.description || ''),
            enabled: Boolean(raw.enabled),
            pattern: raw.pattern,
            audience: raw.audience,
            replyMode: raw.replyMode,
            targetMode: raw.targetMode,
            selectedChats: jids.map((jid, idx) => ({
              jid,
              name: names[idx] || jid,
              isGroup: jid.endsWith('@g.us'),
            })),
            triggerMode: raw.triggerMode,
            triggerTags: Array.isArray(raw.triggerTags) ? raw.triggerTags : [],
            queryTags: Array.isArray(raw.queryTags) ? raw.queryTags : [],
            instructionPrompt: String(raw.instructionPrompt || ''),
            captureOwnMessages: Boolean(raw.captureOwnMessages),
            createdAt: timestampToMillis(raw.createdAt) || Date.now(),
            updatedAt: timestampToMillis(raw.updatedAt) || Date.now(),
          } satisfies CustomWorkflow;
        })
        .sort((a, b) => b.updatedAt - a.updatedAt);
      onData(items);
    },
    (err) => forwardSnapshotError(err, OperationType.LIST, path, onError)
  );
}

export async function saveAccountWorkflow(
  accountId: string,
  ownerId: string,
  workflow: CustomWorkflow
): Promise<void> {
  const docId = toSafeDocId(workflow.id, 'wf');
  const wfRef = doc(db, 'vibeAccounts', accountId, 'workflows', docId);
  const path = `vibeAccounts/${accountId}/workflows/${docId}`;

  const cleanChats = (workflow.selectedChats || [])
    .filter((c) => Boolean(c.jid?.trim()))
    .slice(0, 50)
    .map((c) => ({
      jid: c.jid.trim().slice(0, 128),
      name: nonEmpty(c.name || c.jid.replace('@g.us', '').replace('@s.whatsapp.net', ''), 'Chat', 120),
    }));

  const selectedChatJids = cleanChats.map((c) => c.jid);
  const selectedChatNames = cleanChats.map((c) => c.name);
  const triggerTags = cleanStringList(workflow.triggerTags || [], 20, 60);
  const queryTags = cleanStringList(workflow.queryTags || [], 15, 60);

  let exists = false;
  try {
    exists = (await getDoc(wfRef)).exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  const mutableFields = {
    name: nonEmpty(workflow.name, 'Untitled Workflow', 80),
    description: (workflow.description || '').trim().slice(0, 240),
    enabled: Boolean(workflow.enabled),
    pattern: workflow.pattern,
    audience: workflow.audience,
    replyMode: workflow.replyMode,
    targetMode: workflow.targetMode,
    selectedChatJids,
    selectedChatNames,
    triggerMode: workflow.triggerMode,
    triggerTags,
    queryTags,
    instructionPrompt: (workflow.instructionPrompt || '').trim().slice(0, 2000),
    captureOwnMessages: Boolean(workflow.captureOwnMessages),
    updatedAt: serverTimestamp(),
  };

  try {
    if (exists) {
      await updateDoc(wfRef, mutableFields);
    } else {
      await setDoc(wfRef, {
        ownerId,
        accountId,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteAccountWorkflow(
  accountId: string,
  workflowId: string
): Promise<void> {
  const docId = toSafeDocId(workflowId, 'wf');
  const path = `vibeAccounts/${accountId}/workflows/${docId}`;
  try {
    await deleteDoc(doc(db, 'vibeAccounts', accountId, 'workflows', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeWorkflowEntries(
  accountId: string,
  ownerId: string,
  onData: (entries: WorkflowEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `vibeAccounts/${accountId}/workflowEntries`;
  const q = query(
    collection(db, 'vibeAccounts', accountId, 'workflowEntries'),
    where('ownerId', '==', ownerId),
    limit(150)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: WorkflowEntry[] = [];
      for (const d of snapshot.docs) {
        const raw = d.data() as Record<string, any>;
        const entry: WorkflowEntry = {
          id: d.id,
          accountId,
          workflowId: String(raw.workflowId || 'wf'),
          workflowName: String(raw.workflowName || 'Workflow'),
          pattern: raw.pattern,
          audience: raw.audience,
          sourceJid: String(raw.sourceJid || 'chat'),
          sourceName: String(raw.sourceName || 'Chat'),
          groupName: String(raw.groupName || ''),
          isGroup: Boolean(raw.isGroup),
          senderName: String(raw.senderName || 'Unknown'),
          senderPhone: String(raw.senderPhone || ''),
          triggerMatched: String(raw.triggerMatched || ''),
          rawMessage: String(raw.rawMessage || ''),
          capturedAt: Number(raw.capturedAt) || timestampToMillis(raw.createdAt) || Date.now(),
          date: String(raw.date || ''),
          time: String(raw.time || ''),
          dueDate: String(raw.dueDate || ''),
          subject: String(raw.subject || 'General'),
          info: String(raw.info || ''),
          fullSummary: String(raw.fullSummary || ''),
          replySent: String(raw.replySent || ''),
          status: raw.status || 'new',
        };
        if (isTestStubEntry(d.id, entry)) continue;
        items.push(entry);
      }
      items.sort((a, b) => b.capturedAt - a.capturedAt);
      onData(items);
    },
    (err) => forwardSnapshotError(err, OperationType.LIST, path, onError)
  );
}

export async function syncWorkflowEntryToFirestore(
  accountId: string,
  ownerId: string,
  entry: WorkflowEntry
): Promise<boolean> {
  const docId = toSafeDocId(entry.id, 'wfe');
  const entryRef = doc(db, 'vibeAccounts', accountId, 'workflowEntries', docId);
  const path = `vibeAccounts/${accountId}/workflowEntries/${docId}`;

  try {
    const existingSnap = await getDoc(entryRef);
    if (existingSnap.exists()) return false;

    const rawMessage = nonEmpty(entry.rawMessage, '[empty]', 2000);
    await setDoc(entryRef, {
      ownerId,
      accountId,
      workflowId: nonEmpty(entry.workflowId, 'wf', 80),
      workflowName: nonEmpty(entry.workflowName, 'Workflow', 80),
      pattern: entry.pattern,
      audience: entry.audience,
      sourceJid: nonEmpty(entry.sourceJid, 'chat', 128),
      sourceName: nonEmpty(entry.sourceName, 'Chat', 120),
      groupName: (entry.groupName || '').trim().slice(0, 120),
      isGroup: Boolean(entry.isGroup),
      senderName: nonEmpty(entry.senderName, 'Unknown', 80),
      senderPhone: (entry.senderPhone || '').trim().slice(0, 40),
      triggerMatched: (entry.triggerMatched || '').trim().slice(0, 60),
      rawMessage,
      capturedAt: Math.max(0, Math.round(Number(entry.capturedAt) || Date.now())),
      date: nonEmpty(entry.date, new Date().toLocaleDateString(), 60),
      time: nonEmpty(entry.time, new Date().toLocaleTimeString(), 40),
      dueDate: (entry.dueDate || '').trim().slice(0, 80),
      subject: nonEmpty(entry.subject, 'General', 120),
      info: (entry.info || '').trim().slice(0, 500),
      fullSummary: nonEmpty(entry.fullSummary || rawMessage, 'Captured entry', 1200),
      replySent: (entry.replySent || '').trim().slice(0, 500),
      status: entry.status || 'new',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.CREATE, path);
    } catch {
      // Already logged
    }
    return false;
  }
}

export async function updateWorkflowEntryStatusFirestore(
  accountId: string,
  entryId: string,
  status: WorkflowEntryStatus
): Promise<void> {
  const docId = toSafeDocId(entryId, 'wfe');
  const path = `vibeAccounts/${accountId}/workflowEntries/${docId}`;
  try {
    await updateDoc(doc(db, 'vibeAccounts', accountId, 'workflowEntries', docId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteWorkflowEntryFirestore(
  accountId: string,
  entryId: string
): Promise<void> {
  const docId = toSafeDocId(entryId, 'wfe');
  const path = `vibeAccounts/${accountId}/workflowEntries/${docId}`;
  try {
    await deleteDoc(doc(db, 'vibeAccounts', accountId, 'workflowEntries', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeAccountNotes(
  accountId: string,
  ownerId: string,
  onData: (notes: AccountNote[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `vibeAccounts/${accountId}/notes`;
  const q = query(
    collection(db, 'vibeAccounts', accountId, 'notes'),
    where('ownerId', '==', ownerId),
    limit(150)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: AccountNote[] = snapshot.docs
        .map((d) => {
          const raw = d.data() as Record<string, any>;
          return {
            id: d.id,
            ownerId: String(raw.ownerId || ownerId),
            accountId,
            title: String(raw.title || 'Saved Note'),
            content: String(raw.content || ''),
            source: raw.source === 'whatsapp' ? 'whatsapp' : 'website',
            sourceName: String(raw.sourceName || 'Website Console'),
            pinned: Boolean(raw.pinned),
            createdAt: timestampToMillis(raw.createdAt) || Date.now(),
            updatedAt: timestampToMillis(raw.updatedAt) || Date.now(),
          } satisfies AccountNote;
        })
        .sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return b.updatedAt - a.updatedAt;
        });
      onData(items);
    },
    (err) => forwardSnapshotError(err, OperationType.LIST, path, onError)
  );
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
  const cleanId = input.id ? toSafeDocId(input.id, 'note') : generateId('note');
  const noteRef = doc(db, 'vibeAccounts', accountId, 'notes', cleanId);
  const path = `vibeAccounts/${accountId}/notes/${cleanId}`;

  const title = nonEmpty(input.title || input.content?.slice(0, 60), 'Saved Note', 120);
  const content = nonEmpty(input.content, title, 2000);

  let existingSnap = null;
  if (input.id) {
    try {
      existingSnap = await getDoc(noteRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
  }

  try {
    if (existingSnap && existingSnap.exists()) {
      const existingData = existingSnap.data();
      await updateDoc(noteRef, {
        title,
        content,
        pinned: typeof input.pinned === 'boolean' ? input.pinned : Boolean(existingData?.pinned),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(noteRef, {
        ownerId,
        accountId,
        title,
        content,
        source: input.source === 'whatsapp' ? 'whatsapp' : 'website',
        sourceName: (input.sourceName?.trim() || 'Website Console').slice(0, 120),
        pinned: Boolean(input.pinned),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      existingSnap?.exists() ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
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
  const docId = toSafeDocId(note.id, 'note');
  const noteRef = doc(db, 'vibeAccounts', accountId, 'notes', docId);
  const path = `vibeAccounts/${accountId}/notes/${docId}`;

  try {
    const existingSnap = await getDoc(noteRef);
    if (existingSnap.exists()) return false;

    const title = nonEmpty(note.title, 'Saved Note', 120);
    const content = nonEmpty(note.content, title, 2000);
    await setDoc(noteRef, {
      ownerId,
      accountId,
      title,
      content,
      source: note.source === 'whatsapp' ? 'whatsapp' : 'website',
      sourceName: (note.sourceName?.trim() || 'WhatsApp').slice(0, 120),
      pinned: Boolean(note.pinned),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.CREATE, path);
    } catch {
      // Already logged cleanly
    }
    return false;
  }
}

export async function deleteAccountNote(
  accountId: string,
  noteId: string
): Promise<void> {
  const docId = toSafeDocId(noteId, 'note');
  const path = `vibeAccounts/${accountId}/notes/${docId}`;
  try {
    await deleteDoc(doc(db, 'vibeAccounts', accountId, 'notes', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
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

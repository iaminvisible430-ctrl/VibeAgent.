import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import {
  CLIENT_DEFAULT_880_WORKFLOWS,
  HOMEWORK_BOT_PHONE,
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
  type WhatsAppLinkStatus,
  type WorkflowEntry,
  type WorkflowEntryStatus,
} from './types.ts';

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

export async function upsertUserProfile(user: User): Promise<void> {
  const userRef = doc(db, 'users', user.uid);
  const path = `users/${user.uid}`;
  try {
    const snap = await getDoc(userRef);
    const displayName = (user.displayName || user.email?.split('@')[0] || 'VibeAgent User').slice(0, 80);
    const email = (user.email || '').slice(0, 160);
    const photoURL = (user.photoURL || '').slice(0, 500);

    if (!snap.exists()) {
      await setDoc(userRef, {
        userId: user.uid,
        displayName,
        email,
        photoURL,
        plan: 'free',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        photoURL,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserAccounts(
  ownerId: string,
  onData: (accounts: VibeAccount[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'vibeAccounts';
  // Query without composite orderBy to avoid requiring manual Firestore index; sort client-side
  const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<VibeAccount, 'id'>),
        id: d.id,
      }));
      items.sort((a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt));
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function createVibeAccount(
  ownerId: string,
  input: CreateVibeAccountInput
): Promise<VibeAccount> {
  const colRef = collection(db, 'vibeAccounts');
  const accountRef = doc(colRef);
  const logRef = doc(collection(db, 'vibeAccounts', accountRef.id, 'logs'));
  const path = `vibeAccounts/${accountRef.id}`;

  const payload = {
    id: accountRef.id,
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
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(accountRef, payload);
    batch.set(logRef, {
      ownerId,
      accountId: accountRef.id,
      level: 'info',
      category: 'account',
      message: `Created VibeAgent account "${payload.accountName}" on device "${payload.deviceLabel}" (${payload.managementMode} mode).`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return { ...payload, createdAt: Date.now(), updatedAt: Date.now() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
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
  const accountRef = doc(db, 'vibeAccounts', accountId);
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (patch.accountName !== undefined) sanitized.accountName = patch.accountName.trim().slice(0, 80);
  if (patch.ownerDisplayName !== undefined) sanitized.ownerDisplayName = patch.ownerDisplayName.trim().slice(0, 80);
  if (patch.phoneNumber !== undefined) sanitized.phoneNumber = patch.phoneNumber.trim().slice(0, 32);
  if (patch.deviceLabel !== undefined) sanitized.deviceLabel = patch.deviceLabel.trim().slice(0, 60);
  if (patch.agentResponseStyle !== undefined) sanitized.agentResponseStyle = patch.agentResponseStyle.trim().slice(0, 1200);
  if (patch.managementMode !== undefined) sanitized.managementMode = patch.managementMode;
  if (patch.permittedAccountsMode !== undefined) sanitized.permittedAccountsMode = patch.permittedAccountsMode;
  if (patch.permittedAccounts !== undefined) sanitized.permittedAccounts = cleanStringList(patch.permittedAccounts, 50, 80);
  if (patch.groupMessagesMode !== undefined) sanitized.groupMessagesMode = patch.groupMessagesMode;
  if (patch.groupHashtags !== undefined) sanitized.groupHashtags = cleanStringList(patch.groupHashtags, 15, 40);
  if (patch.permittedGroups !== undefined) sanitized.permittedGroups = cleanStringList(patch.permittedGroups, 50, 80);
  if (patch.customInstructions !== undefined) sanitized.customInstructions = patch.customInstructions.trim().slice(0, 2000);
  if (patch.tone !== undefined) sanitized.tone = patch.tone.trim().slice(0, 80);
  if (patch.preferredLanguage !== undefined) sanitized.preferredLanguage = patch.preferredLanguage.trim().slice(0, 16);
  if (patch.cooldownSeconds !== undefined) {
    sanitized.cooldownSeconds = Math.max(0, Math.min(3600, Math.round(Number(patch.cooldownSeconds) || 0)));
  }
  if (typeof patch.autoReplyEnabled === 'boolean') sanitized.autoReplyEnabled = patch.autoReplyEnabled;
  if (typeof patch.emergencyStop === 'boolean') sanitized.emergencyStop = patch.emergencyStop;
  if (patch.whatsappStatus !== undefined) sanitized.whatsappStatus = patch.whatsappStatus;

  try {
    await updateDoc(accountRef, sanitized);
    if (logSummary) {
      await addAccountLog(
        accountId,
        ownerId,
        patch.emergencyStop === true ? 'security' : 'info',
        patch.emergencyStop !== undefined ? 'security' : 'settings',
        logSummary
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVibeAccount(accountId: string): Promise<void> {
  const path = `vibeAccounts/${accountId}`;
  try {
    await deleteDoc(doc(db, 'vibeAccounts', accountId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeAccountMessages(
  accountId: string,
  ownerId: string,
  onData: (messages: AccountMessage[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `vibeAccounts/${accountId}/messages`;
  const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<AccountMessage, 'id'>),
        id: d.id,
      }));
      items.sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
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
  const path = `vibeAccounts/${accountId}/messages`;
  const msgRef = doc(collection(db, path));
  const accountRef = doc(db, 'vibeAccounts', accountId);
  const logRef = doc(collection(db, `vibeAccounts/${accountId}/logs`));

  const status: MessageStatus =
    input.status || (input.direction === 'held' ? 'held' : input.direction === 'sent' ? 'delivered' : 'logged');

  const counterUpdate: Record<string, unknown> = {
    queriesCount: increment(1),
    updatedAt: serverTimestamp(),
  };
  if (input.direction === 'received') counterUpdate.receivedCount = increment(1);
  if (input.direction === 'sent') counterUpdate.sentCount = increment(1);
  if (input.direction === 'held') counterUpdate.heldCount = increment(1);

  try {
    const batch = writeBatch(db);
    batch.set(msgRef, {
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(accountRef, counterUpdate);
    batch.set(logRef, {
      ownerId,
      accountId,
      level: input.direction === 'held' ? 'warn' : 'info',
      category: 'message',
      message: `Recorded ${input.direction} ${input.chatType} message for ${input.senderName.trim() || 'contact'}.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function resolveHeldMessage(
  accountId: string,
  messageId: string,
  ownerId: string,
  action: 'approve' | 'reject' | 'clear',
  editedReply?: string
): Promise<void> {
  const path = `vibeAccounts/${accountId}/messages/${messageId}`;
  const msgRef = doc(db, `vibeAccounts/${accountId}/messages`, messageId);
  const accountRef = doc(db, 'vibeAccounts', accountId);
  const logRef = doc(collection(db, `vibeAccounts/${accountId}/logs`));

  try {
    const [msgSnap, accSnap] = await Promise.all([getDoc(msgRef), getDoc(accountRef)]);
    if (!msgSnap.exists()) {
      // Server-only record resolved on backend before Firestore sync; record audit entry only
      await setDoc(logRef, {
        ownerId,
        accountId,
        level: action === 'reject' ? 'warn' : 'info',
        category: 'review',
        message:
          action === 'clear'
            ? 'Cleared held conversation from review queue.'
            : action === 'approve'
            ? 'Approved held reply and moved to Sent ledger.'
            : 'Rejected held reply draft.',
        createdAt: serverTimestamp(),
      });
      return;
    }

    const wasHeld = msgSnap.data()?.status === 'held';
    const currentHeldCount = Number(accSnap.data()?.heldCount ?? 0);
    const shouldDecrementHeld = wasHeld && currentHeldCount > 0;

    const batch = writeBatch(db);
    if (action === 'approve') {
      const updates: Record<string, unknown> = {
        direction: 'sent',
        status: 'approved',
        updatedAt: serverTimestamp(),
      };
      if (editedReply !== undefined) {
        updates.suggestedReply = editedReply.trim().slice(0, 2000);
      }
      batch.update(msgRef, updates);
      const accountPatch: Record<string, unknown> = {
        sentCount: increment(1),
        updatedAt: serverTimestamp(),
      };
      if (shouldDecrementHeld) accountPatch.heldCount = increment(-1);
      batch.update(accountRef, accountPatch);
      batch.set(logRef, {
        ownerId,
        accountId,
        level: 'info',
        category: 'review',
        message: 'Approved held reply and moved to Sent ledger.',
        createdAt: serverTimestamp(),
      });
    } else if (action === 'clear') {
      batch.update(msgRef, {
        direction: 'held',
        status: 'logged',
        updatedAt: serverTimestamp(),
      });
      if (shouldDecrementHeld) {
        batch.update(accountRef, {
          heldCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(logRef, {
        ownerId,
        accountId,
        level: 'info',
        category: 'review',
        message: 'Cleared held conversation and archived in audit log.',
        createdAt: serverTimestamp(),
      });
    } else {
      batch.update(msgRef, {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
      if (shouldDecrementHeld) {
        batch.update(accountRef, {
          heldCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(logRef, {
        ownerId,
        accountId,
        level: 'warn',
        category: 'review',
        message: 'Rejected held reply draft.',
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeAccountLogs(
  accountId: string,
  ownerId: string,
  onData: (logs: AccountLog[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `vibeAccounts/${accountId}/logs`;
  const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<AccountLog, 'id'>),
        id: d.id,
      }));
      items.sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export async function addAccountLog(
  accountId: string,
  ownerId: string,
  level: LogLevel,
  category: string,
  message: string
): Promise<void> {
  const path = `vibeAccounts/${accountId}/logs`;
  const logRef = doc(collection(db, path));
  try {
    await setDoc(logRef, {
      ownerId,
      accountId,
      level,
      category: category.trim().slice(0, 40),
      message: message.trim().slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeContactRules(
  accountId: string,
  ownerId: string,
  onData: (rules: ContactRule[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `vibeAccounts/${accountId}/contactRules`;
  const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<ContactRule, 'id'>),
        id: d.id,
      }));
      items.sort((a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt));
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
    }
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
  const colPath = `vibeAccounts/${accountId}/contactRules`;
  const ref = input.id ? doc(db, colPath, input.id) : doc(collection(db, colPath));
  try {
    if (input.id) {
      await updateDoc(ref, {
        contactName: input.contactName.trim().slice(0, 80),
        contactPhone: input.contactPhone.trim().slice(0, 40),
        permission: input.permission,
        customInstruction: input.customInstruction.trim().slice(0, 1200),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId,
        accountId,
        contactName: input.contactName.trim().slice(0, 80),
        contactPhone: input.contactPhone.trim().slice(0, 40),
        permission: input.permission,
        customInstruction: input.customInstruction.trim().slice(0, 1200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await addAccountLog(
      accountId,
      ownerId,
      'info',
      'permissions',
      `Saved rule for ${input.contactName.trim()} (${input.permission}).`
    );
  } catch (error) {
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, colPath);
  }
}

export async function deleteContactRule(
  accountId: string,
  ruleId: string,
  ownerId: string,
  contactName: string
): Promise<void> {
  const path = `vibeAccounts/${accountId}/contactRules/${ruleId}`;
  try {
    await deleteDoc(doc(db, `vibeAccounts/${accountId}/contactRules`, ruleId));
    await addAccountLog(accountId, ownerId, 'info', 'permissions', `Removed contact rule for ${contactName}.`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function toSafeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `srv_${cleaned}`.slice(0, 120);
}

/**
 * Idempotently persists a real WhatsApp server activity message into Firestore.
 * Safe to invoke on reload/reconnect: skips writes when the deterministic doc already exists.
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
  const docId = toSafeFirestoreId(msg.id);
  const msgRef = doc(db, `vibeAccounts/${accountId}/messages`, docId);
  const accountRef = doc(db, 'vibeAccounts', accountId);

  try {
    const existing = await getDoc(msgRef);
    if (existing.exists()) {
      return false;
    }

    const counterUpdate: Record<string, unknown> = {
      queriesCount: increment(1),
      updatedAt: serverTimestamp(),
    };
    if (msg.direction === 'received') counterUpdate.receivedCount = increment(1);
    if (msg.direction === 'sent') counterUpdate.sentCount = increment(1);
    if (msg.direction === 'held') counterUpdate.heldCount = increment(1);

    const batch = writeBatch(db);
    batch.set(msgRef, {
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(accountRef, counterUpdate);
    await batch.commit();
    return true;
  } catch {
    // Non-fatal: server disk ledger still holds the message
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
  const docId = toSafeFirestoreId(entry.id);
  const logRef = doc(db, `vibeAccounts/${accountId}/logs`, docId);
  try {
    const existing = await getDoc(logRef);
    if (existing.exists()) {
      return false;
    }
    await setDoc(logRef, {
      ownerId,
      accountId,
      level: entry.level,
      category: (entry.category || 'system').trim().slice(0, 40),
      message: (entry.message?.trim() || 'Event logged').slice(0, 500),
      createdAt: serverTimestamp(),
    });
    return true;
  } catch {
    // Non-fatal: server disk ledger still holds the log
    return false;
  }
}

function toSafeWorkflowDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_');
  return (cleaned || `wf_${Date.now()}`).slice(0, 120);
}

interface FirestoreWorkflowDoc {
  ownerId: string;
  accountId: string;
  name: string;
  description?: string;
  enabled: boolean;
  pattern: CustomWorkflow['pattern'];
  audience: CustomWorkflow['audience'];
  replyMode: CustomWorkflow['replyMode'];
  targetMode: CustomWorkflow['targetMode'];
  selectedChatJids: string[];
  selectedChatNames: string[];
  triggerMode: CustomWorkflow['triggerMode'];
  triggerTags: string[];
  queryTags?: string[];
  instructionPrompt: string;
  captureOwnMessages: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function subscribeAccountWorkflows(
  accountId: string,
  ownerId: string,
  onData: (workflows: CustomWorkflow[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `vibeAccounts/${accountId}/workflows`;
  const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: CustomWorkflow[] = snapshot.docs.map((d) => {
        const data = d.data() as FirestoreWorkflowDoc;
        const jids = Array.isArray(data.selectedChatJids) ? data.selectedChatJids : [];
        const names = Array.isArray(data.selectedChatNames) ? data.selectedChatNames : [];
        const selectedChats = jids.map((jid, idx) => ({
          jid,
          name: names[idx] || jid.replace('@g.us', '').replace('@s.whatsapp.net', ''),
          isGroup: jid.endsWith('@g.us'),
        }));
        return {
          id: d.id,
          name: data.name,
          description: data.description || '',
          enabled: Boolean(data.enabled),
          pattern: data.pattern,
          audience: data.audience,
          replyMode: data.replyMode,
          targetMode: data.targetMode,
          selectedChats,
          triggerMode: data.triggerMode,
          triggerTags: Array.isArray(data.triggerTags) ? data.triggerTags : [],
          queryTags: Array.isArray(data.queryTags) ? data.queryTags : [],
          instructionPrompt: data.instructionPrompt || '',
          captureOwnMessages: Boolean(data.captureOwnMessages),
          createdAt: timestampToMillis(data.createdAt) || Date.now(),
          updatedAt: timestampToMillis(data.updatedAt) || Date.now(),
        };
      });
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export async function saveAccountWorkflow(
  accountId: string,
  ownerId: string,
  workflow: CustomWorkflow
): Promise<void> {
  const docId = toSafeWorkflowDocId(workflow.id);
  const path = `vibeAccounts/${accountId}/workflows/${docId}`;
  const ref = doc(db, `vibeAccounts/${accountId}/workflows`, docId);

  const selectedChats = (workflow.selectedChats || [])
    .filter((c) => Boolean(c.jid?.trim()))
    .slice(0, 50);
  const selectedChatJids = selectedChats.map((c) => c.jid.trim().slice(0, 128));
  const selectedChatNames = selectedChats.map((c, idx) =>
    (c.name || selectedChatJids[idx] || 'Chat').trim().slice(0, 120)
  );
  const triggerTags = cleanStringList(workflow.triggerTags || [], 20, 60);
  const queryTags = cleanStringList(workflow.queryTags || [], 15, 60);

  const basePayload = {
    name: (workflow.name.trim() || 'Untitled Workflow').slice(0, 80),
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
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, basePayload);
    } else {
      await setDoc(ref, {
        ownerId,
        accountId,
        ...basePayload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAccountWorkflow(
  accountId: string,
  workflowId: string
): Promise<void> {
  const docId = toSafeWorkflowDocId(workflowId);
  const path = `vibeAccounts/${accountId}/workflows/${docId}`;
  try {
    await deleteDoc(doc(db, `vibeAccounts/${accountId}/workflows`, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeWorkflowEntries(
  accountId: string,
  ownerId: string,
  onData: (entries: WorkflowEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `vibeAccounts/${accountId}/workflowEntries`;
  const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(150));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: WorkflowEntry[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          workflowId: String(data.workflowId || ''),
          workflowName: String(data.workflowName || 'Workflow'),
          pattern: (data.pattern as WorkflowEntry['pattern']) || 'custom_instruction',
          audience: (data.audience as WorkflowEntry['audience']) || 'private_owner',
          sourceJid: String(data.sourceJid || ''),
          sourceName: String(data.sourceName || 'Chat'),
          groupName: String(data.groupName || ''),
          isGroup: Boolean(data.isGroup),
          senderName: String(data.senderName || 'Unknown'),
          senderPhone: String(data.senderPhone || ''),
          triggerMatched: String(data.triggerMatched || ''),
          rawMessage: String(data.rawMessage || ''),
          capturedAt: Number(data.capturedAt || timestampToMillis(data.createdAt) || Date.now()),
          date: String(data.date || ''),
          time: String(data.time || ''),
          dueDate: String(data.dueDate || ''),
          subject: String(data.subject || 'General'),
          info: String(data.info || ''),
          fullSummary: String(data.fullSummary || ''),
          replySent: String(data.replySent || ''),
          status: (data.status as WorkflowEntryStatus) || 'new',
        };
      });
      items.sort((a, b) => b.capturedAt - a.capturedAt);
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export async function syncWorkflowEntryToFirestore(
  accountId: string,
  ownerId: string,
  entry: WorkflowEntry
): Promise<boolean> {
  const docId = toSafeWorkflowDocId(entry.id);
  const entryRef = doc(db, `vibeAccounts/${accountId}/workflowEntries`, docId);
  try {
    const existing = await getDoc(entryRef);
    if (existing.exists()) {
      return false;
    }
    await setDoc(entryRef, {
      ownerId,
      accountId,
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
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
  const docId = toSafeWorkflowDocId(entryId);
  const path = `vibeAccounts/${accountId}/workflowEntries/${docId}`;
  const ref = doc(db, `vibeAccounts/${accountId}/workflowEntries`, docId);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) return;
    await updateDoc(ref, {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWorkflowEntryFirestore(
  accountId: string,
  entryId: string
): Promise<void> {
  const docId = toSafeWorkflowDocId(entryId);
  const path = `vibeAccounts/${accountId}/workflowEntries/${docId}`;
  try {
    await deleteDoc(doc(db, `vibeAccounts/${accountId}/workflowEntries`, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeAccountNotes(
  accountId: string,
  ownerId: string,
  onData: (notes: AccountNote[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `vibeAccounts/${accountId}/notes`;
  const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(150));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: AccountNote[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          ownerId: String(data.ownerId || ownerId),
          accountId: String(data.accountId || accountId),
          title: String(data.title || 'Saved Note'),
          content: String(data.content || ''),
          source: data.source === 'whatsapp' ? 'whatsapp' : 'website',
          sourceName: String(data.sourceName || 'Website Console'),
          pinned: Boolean(data.pinned),
          createdAt: timestampToMillis(data.createdAt) || Date.now(),
          updatedAt: timestampToMillis(data.updatedAt) || Date.now(),
        };
      });
      items.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      });
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
    }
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
  const colPath = `vibeAccounts/${accountId}/notes`;
  const cleanId = input.id ? toSafeWorkflowDocId(input.id) : doc(collection(db, colPath)).id;
  const ref = doc(db, colPath, cleanId);
  const title = (input.title.trim() || input.content.trim().slice(0, 60) || 'Saved Note').slice(0, 120);
  const content = (input.content.trim() || title).slice(0, 2000);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        title,
        content,
        pinned: typeof input.pinned === 'boolean' ? input.pinned : Boolean(existing.data()?.pinned),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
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
    return cleanId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${colPath}/${cleanId}`);
  }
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
  const docId = toSafeWorkflowDocId(note.id);
  const ref = doc(db, `vibeAccounts/${accountId}/notes`, docId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) return false;
    const title = (note.title.trim() || 'Saved Note').slice(0, 120);
    const content = (note.content.trim() || title).slice(0, 2000);
    await setDoc(ref, {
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
  } catch {
    return false;
  }
}

export async function deleteAccountNote(
  accountId: string,
  noteId: string
): Promise<void> {
  const docId = toSafeWorkflowDocId(noteId);
  const path = `vibeAccounts/${accountId}/notes/${docId}`;
  try {
    await deleteDoc(doc(db, `vibeAccounts/${accountId}/notes`, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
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



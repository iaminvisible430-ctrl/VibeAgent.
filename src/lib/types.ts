export type ManagementMode = 'auto' | 'human_review' | 'hybrid';
export type PermittedAccountsMode = 'all' | 'allowlist' | 'blocklist';
export type GroupMessagesMode = 'triggers' | 'all' | 'disabled';
export type WhatsAppLinkStatus =
  | 'unlinked'
  | 'awaiting_qr'
  | 'awaiting_pairing_code'
  | 'connected'
  | 'disconnected';
export type MessageDirection = 'received' | 'sent' | 'held';
export type MessageStatus = 'delivered' | 'held' | 'approved' | 'rejected' | 'logged';
export type LogLevel = 'info' | 'warn' | 'error' | 'security';
export type ContactPermission = 'permit' | 'hold' | 'block';
export type HoldCategory = 'emergency' | 'financial' | 'item_request' | 'sensitive';

export interface VibeUserProfile {
  userId: string;
  displayName: string;
  email: string;
  photoURL: string;
  plan: 'free';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VibeAccount {
  id: string;
  ownerId: string;
  accountName: string;
  ownerDisplayName: string;
  phoneNumber: string;
  deviceLabel: string;
  agentResponseStyle: string;
  managementMode: ManagementMode;
  permittedAccountsMode: PermittedAccountsMode;
  permittedAccounts: string[];
  groupMessagesMode: GroupMessagesMode;
  groupHashtags: string[];
  permittedGroups: string[];
  customInstructions: string;
  tone: string;
  preferredLanguage: string;
  cooldownSeconds: number;
  autoReplyEnabled: boolean;
  emergencyStop: boolean;
  whatsappStatus: WhatsAppLinkStatus;
  queriesCount: number;
  receivedCount: number;
  sentCount: number;
  heldCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreateVibeAccountInput {
  accountName: string;
  ownerDisplayName: string;
  phoneNumber: string;
  deviceLabel: string;
  agentResponseStyle: string;
  managementMode: ManagementMode;
  permittedAccountsMode: PermittedAccountsMode;
  permittedAccounts: string[];
  groupMessagesMode: GroupMessagesMode;
  groupHashtags: string[];
  permittedGroups: string[];
  customInstructions: string;
  tone: string;
  preferredLanguage: string;
  cooldownSeconds: number;
}

export interface AccountMessage {
  id: string;
  ownerId: string;
  accountId: string;
  direction: MessageDirection;
  holdCategory?: HoldCategory;
  senderName: string;
  senderPhone: string;
  chatType: 'direct' | 'group';
  groupName: string;
  body: string;
  suggestedReply: string;
  status: MessageStatus;
  reason: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function getHoldCategoryMeta(
  reason?: string,
  holdCategory?: HoldCategory
): { category: HoldCategory; label: string; badgeClass: string } {
  const r = (reason || '').toLowerCase();
  const resolved: HoldCategory =
    holdCategory ||
    (r.includes('emergency') || r.includes('help')
      ? 'emergency'
      : r.includes('money') || r.includes('financial') || r.includes('taka')
      ? 'financial'
      : r.includes('item') || r.includes('request')
      ? 'item_request'
      : 'sensitive');

  if (resolved === 'emergency') {
    return {
      category: 'emergency',
      label: 'Emergency / Help',
      badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300',
    };
  }
  if (resolved === 'financial') {
    return {
      category: 'financial',
      label: 'Money Request',
      badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300',
    };
  }
  if (resolved === 'item_request') {
    return {
      category: 'item_request',
      label: 'Item / Request',
      badgeClass: 'bg-teal-100 text-teal-800 dark:bg-teal-950/80 dark:text-teal-300',
    };
  }
  return {
    category: 'sensitive',
    label: 'Held Review',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300',
  };
}

export interface AccountLog {
  id: string;
  ownerId: string;
  accountId: string;
  level: LogLevel;
  category: string;
  message: string;
  createdAt?: unknown;
}

export interface ContactRule {
  id: string;
  ownerId: string;
  accountId: string;
  contactName: string;
  contactPhone: string;
  permission: ContactPermission;
  customInstruction: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WhatsAppDirectoryItem {
  jid: string;
  name: string;
  phone: string;
  isGroup: boolean;
  participantCount?: number;
  lastUpdated: number;
}

export interface WhatsAppDirectory {
  groups: WhatsAppDirectoryItem[];
  contacts: WhatsAppDirectoryItem[];
  all: WhatsAppDirectoryItem[];
}

export type WorkflowPattern = 'homework' | 'save_info' | 'collect_list' | 'custom_instruction';
export type WorkflowAudience = 'private_owner' | 'for_users';
export type WorkflowReplyMode = 'silent' | 'acknowledge' | 'ai_reply';
export type WorkflowTargetMode = 'selected_chats' | 'all_groups' | 'all_chats';
export type WorkflowTriggerMode = 'hashtags' | 'keywords' | 'all_messages';
export type WorkflowEntryStatus = 'new' | 'reviewed' | 'completed' | 'archived';

export interface WorkflowTargetChat {
  jid: string;
  name: string;
  isGroup: boolean;
}

export interface CustomWorkflow {
  id: string;
  accountId?: string;
  accountPhone?: string;
  name: string;
  description: string;
  enabled: boolean;
  pattern: WorkflowPattern;
  audience: WorkflowAudience;
  replyMode: WorkflowReplyMode;
  targetMode: WorkflowTargetMode;
  selectedChats: WorkflowTargetChat[];
  triggerMode: WorkflowTriggerMode;
  triggerTags: string[];
  queryTags?: string[];
  instructionPrompt: string;
  captureOwnMessages: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AccountNote {
  id: string;
  ownerId: string;
  accountId: string;
  accountPhone?: string;
  title: string;
  content: string;
  source: 'whatsapp' | 'website';
  sourceName: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface WorkflowEntry {
  id: string;
  accountId?: string;
  accountPhone?: string;
  workflowId: string;
  workflowName: string;
  pattern: WorkflowPattern;
  audience: WorkflowAudience;
  sourceJid: string;
  sourceName: string;
  groupName: string;
  isGroup: boolean;
  senderName: string;
  senderPhone: string;
  triggerMatched: string;
  rawMessage: string;
  capturedAt: number;
  date: string;
  time: string;
  dueDate: string;
  subject: string;
  info: string;
  fullSummary: string;
  replySent: string;
  status: WorkflowEntryStatus;
}

export const HOMEWORK_BOT_PHONE = '+8801938463001';
export const HOMEWORK_BOT_DIGITS = '8801938463001';

export function normalizePhoneDigits(val?: string | null): string {
  if (!val) return '';
  const noDomain = val.split('@')[0].split(':')[0];
  return noDomain.replace(/\D/g, '');
}

export function phonesMatch(a?: string | null, b?: string | null): boolean {
  const da = normalizePhoneDigits(a);
  const db = normalizePhoneDigits(b);
  if (!da || !db) return false;
  if (da === db) return true;
  if (da.length >= 10 && db.length >= 10) {
    return da.endsWith(db.slice(-10)) && db.endsWith(da.slice(-10));
  }
  return false;
}

export function isHomeworkBot880Account(account?: { phoneNumber?: string } | null): boolean {
  if (!account?.phoneNumber) return false;
  return normalizePhoneDigits(account.phoneNumber).includes(HOMEWORK_BOT_DIGITS);
}

export const CLIENT_DEFAULT_880_WORKFLOWS: CustomWorkflow[] = [
  {
    id: 'wf_hw_8801938463001',
    name: 'Homework Bot (+8801938463001)',
    description:
      'Receives & saves #Homework silently. Replies with the latest saved homework whenever someone sends #LatestHomework.',
    enabled: true,
    pattern: 'homework',
    audience: 'private_owner',
    replyMode: 'silent',
    targetMode: 'all_groups',
    selectedChats: [],
    triggerMode: 'hashtags',
    triggerTags: ['#Homework', '#HW', '#Assignment'],
    queryTags: ['#LatestHomework', '#LatestHW'],
    instructionPrompt:
      'Personal homework tracker for +8801938463001. Receive and silently save every #Homework message with Group, Date, Time, Due Date, Subject, Info, and Full Summary. Never reply except when someone triggers #LatestHomework.',
    captureOwnMessages: true,
    createdAt: 1735500000000,
    updatedAt: 1735500000000,
  },
  {
    id: 'wf_notes_8801938463001',
    name: 'Save Notes (+8801938463001)',
    description:
      'Receives & saves notes (#SaveNote, #SaveNotes, Save notes:) directly to your account and displays them on the website.',
    enabled: true,
    pattern: 'save_info',
    audience: 'private_owner',
    replyMode: 'silent',
    targetMode: 'all_chats',
    selectedChats: [],
    triggerMode: 'keywords',
    triggerTags: ['Save notes', 'Save note', '#SaveNote', '#SaveNotes', '#Note'],
    queryTags: [],
    instructionPrompt:
      'Receive and save notes silently whenever someone posts Save notes, Save note, #SaveNote, #SaveNotes, or #Note. Store title, key details, date/time, and sync to Save Notes on the website.',
    captureOwnMessages: true,
    createdAt: 1735500000000,
    updatedAt: 1735500000000,
  },
];

export function timestampToMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'object' && value !== null) {
    const ts = value as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof ts.toMillis === 'function') return ts.toMillis();
    if (typeof ts.seconds === 'number') return ts.seconds * 1000 + Math.floor((ts.nanoseconds ?? 0) / 1e6);
  }
  return 0;
}

export function formatRelativeTime(value: unknown): string {
  const ms = timestampToMillis(value);
  if (!ms) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ms).toLocaleDateString();
}

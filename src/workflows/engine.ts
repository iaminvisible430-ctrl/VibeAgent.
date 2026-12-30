import type { LLMProvider } from '../ai/provider.js';
import type { NormalizedMessage } from '../whatsapp/messages.js';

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

export interface SavedNoteItem {
  id: string;
  accountId?: string;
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

export interface WorkflowMatchResult {
  workflow: CustomWorkflow;
  triggerMatched: string;
}

export const WORKFLOW_PATTERN_TEMPLATES: Array<{
  pattern: WorkflowPattern;
  label: string;
  subtitle: string;
  defaultName: string;
  defaultAudience: WorkflowAudience;
  defaultReplyMode: WorkflowReplyMode;
  defaultTargetMode: WorkflowTargetMode;
  defaultTriggerMode: WorkflowTriggerMode;
  defaultTags: string[];
  defaultInstruction: string;
}> = [
  {
    pattern: 'homework',
    label: 'Homework Tracker (#Homework)',
    subtitle: 'Silently watches selected WhatsApp group(s) for #Homework and extracts Group, Date, Time, Subject, Info, and Full Summary.',
    defaultName: 'Homework Tracker Bot',
    defaultAudience: 'private_owner',
    defaultReplyMode: 'silent',
    defaultTargetMode: 'selected_chats',
    defaultTriggerMode: 'hashtags',
    defaultTags: ['#Homework'],
    defaultInstruction:
      'Watch messages triggered by #Homework in the selected WhatsApp group. Extract the group name, date, time, academic subject, key assignment info (pages, tasks, deadlines, links), and write a clear full summary. Save silently for owner review without replying to the group.',
  },
  {
    pattern: 'save_info',
    label: 'Save & Summarize Info',
    subtitle: 'Collects important announcements, links, addresses, or instructions into structured summaries.',
    defaultName: 'Important Info Collector',
    defaultAudience: 'private_owner',
    defaultReplyMode: 'silent',
    defaultTargetMode: 'selected_chats',
    defaultTriggerMode: 'hashtags',
    defaultTags: ['#Save', '#Info'],
    defaultInstruction:
      'Capture and summarize key announcements, dates, locations, links, or notes whenever a trigger tag appears. Organize by Topic/Subject, Info, and Full Summary.',
  },
  {
    pattern: 'collect_list',
    label: 'Collect Orders, Tasks or Items',
    subtitle: 'Collects user submissions, requests, or checklists from chats and replies if configured.',
    defaultName: 'User Submission Collector',
    defaultAudience: 'for_users',
    defaultReplyMode: 'acknowledge',
    defaultTargetMode: 'all_chats',
    defaultTriggerMode: 'hashtags',
    defaultTags: ['#Collect', '#Request'],
    defaultInstruction:
      'Collect the user request or checklist items, extract the subject/category, date, time, and bullet details, summarize cleanly, and confirm receipt to the user if reply mode is enabled.',
  },
  {
    pattern: 'custom_instruction',
    label: 'Custom Instruction Workflow',
    subtitle: 'Write your own custom instruction pattern for what to watch, extract, save, or reply.',
    defaultName: 'Custom Workflow',
    defaultAudience: 'private_owner',
    defaultReplyMode: 'silent',
    defaultTargetMode: 'selected_chats',
    defaultTriggerMode: 'keywords',
    defaultTags: ['#Note'],
    defaultInstruction:
      'Follow these custom instructions whenever matching messages arrive: identify the subject/category, extract key facts and dates/times, and save a concise full summary.',
  },
];

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeTagMatch(text: string, tags: string[]): string | null {
  if (!text) return null;
  for (const rawTag of tags) {
    const tag = rawTag.trim();
    if (tag.length < 2 || tag === '#') continue;
    const escaped = escapeRegExp(tag);
    // Match tag whether preceded by start/whitespace/punctuation and followed by whitespace/punctuation/end
    const regex = new RegExp(`(?:^|[\\s(\\[{"'])${escaped}(?=$|[\\s.,:;!?\\])}"'\\-])`, 'i');
    if (regex.test(text) || text.toLowerCase().includes(tag.toLowerCase())) {
      return tag;
    }
  }
  return null;
}

function chatMatchesTarget(
  wf: CustomWorkflow,
  norm: NormalizedMessage,
  resolvedGroupName?: string
): boolean {
  if (wf.targetMode === 'all_chats') return true;
  if (wf.targetMode === 'all_groups') return norm.isGroup;

  // selected_chats mode
  if (!wf.selectedChats || wf.selectedChats.length === 0) return false;

  const incomingJid = (norm.remoteJid || '').toLowerCase();
  const incomingBase = incomingJid.split('@')[0];
  const incomingGroupLower = (resolvedGroupName || '').trim().toLowerCase();
  const incomingSenderLower = (norm.senderName || '').trim().toLowerCase();

  return wf.selectedChats.some((target) => {
    const targetJid = (target.jid || '').trim().toLowerCase();
    const targetBase = targetJid.split('@')[0];
    const targetName = (target.name || '').trim().toLowerCase();

    if (targetJid && targetJid === incomingJid) return true;
    if (targetBase && incomingBase && targetBase === incomingBase) return true;
    if (targetName && incomingGroupLower && targetName === incomingGroupLower) return true;
    if (!norm.isGroup && targetName && incomingSenderLower && targetName === incomingSenderLower) {
      return true;
    }
    return false;
  });
}

export function findMatchingWorkflows(
  workflows: CustomWorkflow[],
  norm: NormalizedMessage,
  resolvedGroupName?: string
): WorkflowMatchResult[] {
  const matches: WorkflowMatchResult[] = [];
  const text = (norm.text || '').trim();
  if (!text && !norm.imageUrl) return matches;

  for (const wf of workflows) {
    if (!wf.enabled) continue;
    if (norm.isFromMe && !wf.captureOwnMessages) continue;
    if (!chatMatchesTarget(wf, norm, resolvedGroupName)) continue;

    if (wf.triggerMode === 'all_messages') {
      matches.push({ workflow: wf, triggerMatched: 'all_messages' });
      continue;
    }

    const matched = normalizeTagMatch(text, wf.triggerTags || []);
    if (matched) {
      matches.push({ workflow: wf, triggerMatched: matched });
    }
  }

  return matches;
}

export const HOMEWORK_BOT_PHONE_880 = '+8801938463001';
export const HOMEWORK_BOT_DIGITS_880 = '8801938463001';

export const DEFAULT_8801938463001_WORKFLOWS: CustomWorkflow[] = [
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

export function findWorkflowQueryMatches(
  workflows: CustomWorkflow[],
  norm: NormalizedMessage,
  resolvedGroupName?: string
): WorkflowMatchResult[] {
  const matches: WorkflowMatchResult[] = [];
  const text = (norm.text || '').trim();
  if (!text) return matches;

  for (const wf of workflows) {
    if (!wf.enabled) continue;
    const qTags = (wf.queryTags || []).map((t) => t.trim()).filter((t) => t.length >= 2 && t !== '#');
    if (qTags.length === 0) continue;
    if (!chatMatchesTarget(wf, norm, resolvedGroupName)) {
      continue;
    }
    const matched = normalizeTagMatch(text, qTags);
    if (matched) {
      matches.push({ workflow: wf, triggerMatched: matched });
    }
  }
  return matches;
}

export function buildLatestHomeworkReply(
  entries: WorkflowEntry[],
  queryText: string,
  norm: NormalizedMessage,
  resolvedGroupName?: string
): string {
  const hwEntries = entries.filter((e) => e.pattern === 'homework');
  if (hwEntries.length === 0) {
    return 'No homework has been saved yet. Send a message with #Homework to save an assignment first.';
  }

  // Extract optional subject filter after #LatestHomework (e.g. "#LatestHomework Physics")
  const cleanedFilter = queryText
    .replace(/#latesthomework|#latesthw/gi, '')
    .replace(/[:\-–,]+/g, ' ')
    .trim()
    .toLowerCase();

  const sameGroupEntries = norm.isGroup
    ? hwEntries.filter(
        (e) =>
          e.sourceJid === norm.remoteJid ||
          (resolvedGroupName &&
            e.groupName &&
            e.groupName.toLowerCase() === resolvedGroupName.toLowerCase())
      )
    : [];

  let pool = sameGroupEntries.length > 0 ? sameGroupEntries : hwEntries;
  if (cleanedFilter) {
    const keywordMatches = pool.filter(
      (e) =>
        e.subject.toLowerCase().includes(cleanedFilter) ||
        e.info.toLowerCase().includes(cleanedFilter) ||
        e.fullSummary.toLowerCase().includes(cleanedFilter)
    );
    if (keywordMatches.length > 0) {
      pool = keywordMatches;
    }
  }

  const sorted = [...pool].sort((a, b) => (b.capturedAt || 0) - (a.capturedAt || 0));
  const latest = sorted[0];
  const lines = [
    `*Latest Homework*${latest.subject ? ` — ${latest.subject}` : ''}`,
    `• *Group:* ${latest.groupName || latest.sourceName}`,
    `• *Posted:* ${latest.date} at ${latest.time} (by ${latest.senderName})`,
  ];
  if (latest.dueDate) {
    lines.push(`• *Due:* ${latest.dueDate}`);
  }
  if (latest.info) {
    lines.push(`• *Info:* ${latest.info}`);
  }
  lines.push(`• *Summary:* ${latest.fullSummary}`);
  return lines.join('\n');
}

const KNOWN_SUBJECTS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Mathematics', regex: /\b(math|maths|mathematics|algebra|calculus|geometry|trigonometry|গণিত)\b/i },
  { label: 'Physics', regex: /\b(physics|mechanics|optics|thermodynamics|পদার্থবিজ্ঞান|পদার্থ)\b/i },
  { label: 'Chemistry', regex: /\b(chemistry|organic|inorganic|রসায়ন)\b/i },
  { label: 'Biology', regex: /\b(biology|botany|zoology|জীববিজ্ঞান)\b/i },
  { label: 'Computer Science / ICT', regex: /\b(cs|cse|ict|programming|coding|python|java|javascript|algorithm|data structure|computer)\b/i },
  { label: 'English', regex: /\b(english|grammar|essay|literature|comprehension|ইংরেজি)\b/i },
  { label: 'Bangla', regex: /\b(bangla|bengali|বাংলা)\b/i },
  { label: 'History / Social Science', regex: /\b(history|geography|social|civics|economics|ইতিহাস|ভূগোল|অর্থনীতি)\b/i },
  { label: 'Accounting / Business', regex: /\b(accounting|finance|business|management|হিসাববিজ্ঞান)\b/i },
];

function detectSubjectFallback(text: string, pattern: WorkflowPattern): string {
  // Explicit "Subject: Math" or "Sub - Physics"
  const explicitMatch = /\b(?:subject|sub|course|topic|class|বিষয়)\s*[:\-–]\s*([^\n,;.—–\-]{2,45})/i.exec(text);
  if (explicitMatch && explicitMatch[1]?.trim()) {
    return explicitMatch[1].trim();
  }

  for (const subj of KNOWN_SUBJECTS) {
    if (subj.regex.test(text)) {
      return subj.label;
    }
  }

  // Course code like CSE-201, MAT 102, ENG101
  const courseCode = /\b([A-Z]{2,5}[\s-]?\d{3,4})\b/.exec(text);
  if (courseCode) {
    return courseCode[1];
  }

  if (pattern === 'homework') return 'General Homework';
  if (pattern === 'collect_list') return 'Collected Item';
  return 'Saved Info';
}

function extractDueDateFallback(text: string): string {
  const dueLine = /\b(?:due|deadline|submit\s+by|submission|last\s+date|জমা)\s*[:\-–]?\s*([^\n]{2,40})/i.exec(text);
  if (dueLine && dueLine[1]?.trim()) {
    return dueLine[1].trim();
  }
  const dayMatch = /\b(tomorrow|today|tonight|next\s+\w+|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2})\b/i.exec(text);
  return dayMatch ? dayMatch[1].trim() : '';
}

export function formatCapturedDateTime(timestampMs: number): { date: string; time: string } {
  const d = new Date(timestampMs || Date.now());
  const date = d.toLocaleDateString('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const time = d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return { date, time };
}

function cleanBodyWithoutTrigger(text: string, triggerMatched: string): string {
  if (!triggerMatched || triggerMatched === 'all_messages') return text.trim();
  const stripped = text
    .replace(new RegExp(escapeRegExp(triggerMatched), 'ig'), '')
    .replace(/^\s*[:\-–|,]+/, '')
    .trim();
  return stripped || text.trim();
}

function buildFallbackExtraction(
  workflow: CustomWorkflow,
  norm: NormalizedMessage,
  groupName: string,
  triggerMatched: string
): Omit<
  WorkflowEntry,
  'id' | 'workflowId' | 'workflowName' | 'pattern' | 'audience' | 'replySent' | 'status'
> {
  const capturedAt = norm.timestamp || Date.now();
  const { date, time } = formatCapturedDateTime(capturedAt);
  const cleanedText = cleanBodyWithoutTrigger(norm.text, triggerMatched);
  const dueDate = extractDueDateFallback(cleanedText);
  const subject = detectSubjectFallback(cleanedText, workflow.pattern);
  const sourceLabel = norm.isGroup ? groupName || norm.remoteJid.replace('@g.us', '') : norm.senderName;

  const infoParts: string[] = [];
  if (dueDate) infoParts.push(`Due: ${dueDate}`);
  const compactText = cleanedText.replace(/\s+/g, ' ').trim();
  infoParts.push(compactText.length > 220 ? `${compactText.slice(0, 217)}...` : compactText);

  const summaryHeader =
    workflow.pattern === 'homework'
      ? `${subject} homework posted in ${sourceLabel}`
      : `${subject} logged from ${sourceLabel}`;

  const fullSummary = `${summaryHeader} on ${date} at ${time}${
    dueDate ? ` (Deadline: ${dueDate})` : ''
  }. Details: ${compactText}`;

  return {
    sourceJid: norm.remoteJid,
    sourceName: sourceLabel,
    groupName: norm.isGroup ? groupName || norm.remoteJid.replace('@g.us', '') : '',
    isGroup: norm.isGroup,
    senderName: norm.senderName,
    senderPhone: norm.senderPhone,
    triggerMatched,
    rawMessage: norm.text,
    capturedAt,
    date,
    time,
    dueDate,
    subject,
    info: infoParts.join(' · ').slice(0, 500),
    fullSummary: fullSummary.slice(0, 1200),
  };
}

function parseJsonFromLlm(raw: string): Record<string, any> | null {
  if (!raw) return null;
  let trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenced && fenced[1]) {
    trimmed = fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    trimmed = trimmed.slice(firstBrace, lastBrace + 1);
  }
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export async function extractWorkflowEntrySummary(options: {
  workflow: CustomWorkflow;
  norm: NormalizedMessage;
  groupName: string;
  triggerMatched: string;
  provider?: LLMProvider;
  ownerName?: string;
}): Promise<{
  entryData: Omit<
    WorkflowEntry,
    'id' | 'workflowId' | 'workflowName' | 'pattern' | 'audience' | 'replySent' | 'status'
  >;
  replyText?: string;
}> {
  const { workflow, norm, groupName, triggerMatched, provider, ownerName = 'Owner' } = options;
  const fallback = buildFallbackExtraction(workflow, norm, groupName, triggerMatched);

  if (!provider || !provider.hasApiKey()) {
    const fallbackAck =
      workflow.replyMode === 'acknowledge'
        ? `Saved ${workflow.pattern === 'homework' ? 'homework' : 'entry'} (${fallback.subject}) from ${fallback.sourceName} for ${ownerName}.`
        : undefined;
    return { entryData: fallback, replyText: fallbackAck };
  }

  const systemPrompt = `You are a structured information extractor for a personal WhatsApp automation workflow ("${workflow.name}", pattern: ${workflow.pattern}).
Follow the user's custom workflow instructions strictly:
${workflow.instructionPrompt || 'Extract subject, key info, any due date/time, and provide a clear full summary.'}

Return ONLY a valid JSON object (no markdown commentary) with these keys:
- "subject": string (concise subject, course, topic, or category, e.g. "Mathematics", "Physics", "Lab Report", "Schedule Update")
- "dueDate": string (explicit deadline/due date mentioned in the message, or "")
- "info": string (concise structured bullet/phrase highlights: chapter, page numbers, tasks, links, amounts, or requirements; <= 280 chars)
- "fullSummary": string (complete, clear, thorough plain-English summary covering which group/sender posted it, date/time, subject, and every important detail; <= 650 chars)
- "replyText": string (${
    workflow.replyMode === 'silent'
      ? 'always empty string "" because this workflow is silent/owner-only'
      : 'a brief polite confirmation message acknowledging what was saved/collected'
  })`;

  const userPrompt = `Source Chat: ${fallback.sourceName} (${norm.isGroup ? 'WhatsApp Group' : 'Direct Message'})
Sender: ${norm.senderName}
Received Date: ${fallback.date}
Received Time: ${fallback.time}
Trigger Matched: ${triggerMatched}
Raw Message:
"""
${norm.text}
"""`;

  try {
    const res = await provider.generateChat(
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { maxTokens: 450, timeoutMs: 12000 }
    );

    const parsed = parseJsonFromLlm(res.content);
    if (parsed) {
      const subject =
        typeof parsed.subject === 'string' && parsed.subject.trim()
          ? parsed.subject.trim().slice(0, 100)
          : fallback.subject;
      const dueDate =
        typeof parsed.dueDate === 'string' ? parsed.dueDate.trim().slice(0, 80) : fallback.dueDate;
      const info =
        typeof parsed.info === 'string' && parsed.info.trim()
          ? parsed.info.trim().slice(0, 500)
          : fallback.info;
      const fullSummary =
        typeof parsed.fullSummary === 'string' && parsed.fullSummary.trim()
          ? parsed.fullSummary.trim().slice(0, 1200)
          : fallback.fullSummary;
      const replyText =
        workflow.replyMode !== 'silent' && typeof parsed.replyText === 'string' && parsed.replyText.trim()
          ? parsed.replyText.trim().slice(0, 500)
          : workflow.replyMode === 'acknowledge'
          ? `Saved ${subject} update from ${fallback.sourceName} (${fallback.date} · ${fallback.time}).`
          : undefined;

      return {
        entryData: {
          ...fallback,
          dueDate,
          subject,
          info,
          fullSummary,
        },
        replyText,
      };
    }
  } catch {
    // Fall back gracefully to deterministic extraction
  }

  return {
    entryData: fallback,
    replyText:
      workflow.replyMode === 'acknowledge'
        ? `Saved ${fallback.subject} from ${fallback.sourceName}.`
        : undefined,
  };
}

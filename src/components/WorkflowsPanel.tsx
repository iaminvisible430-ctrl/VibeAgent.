import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  Archive,
  BookOpen,
  Calendar,
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  ClipboardList,
  Edit3,
  Eye,
  EyeOff,
  FlaskConical,
  Hash,
  Info,
  ListChecks,
  Lock,
  MessageSquare,
  NotebookPen,
  Pause,
  Pin,
  PinOff,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  isHomeworkBot880Account,
  type AccountNote,
  type CustomWorkflow,
  type WhatsAppDirectory,
  type WhatsAppDirectoryItem,
  type WorkflowAudience,
  type WorkflowEntry,
  type WorkflowEntryStatus,
  type WorkflowPattern,
  type WorkflowReplyMode,
  type WorkflowTargetChat,
  type WorkflowTargetMode,
  type WorkflowTriggerMode,
} from '../lib/types.ts';

interface WorkflowsPanelProps {
  workflows: CustomWorkflow[];
  entries: WorkflowEntry[];
  notes: AccountNote[];
  whatsappDirectory: WhatsAppDirectory;
  whatsappConnected: boolean;
  isReceiveOnlyMode: boolean;
  activeAccountPhone?: string;
  onToggleReceiveOnly: () => Promise<void>;
  onSyncDirectory: () => Promise<void>;
  onSaveWorkflow: (input: {
    id?: string;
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
  }) => Promise<CustomWorkflow | void>;
  onToggleWorkflow: (wf: CustomWorkflow) => Promise<void>;
  onDeleteWorkflow: (id: string) => Promise<void>;
  onTestWorkflow: (
    workflowId: string,
    payload: { messageText: string; senderName?: string; chatJid?: string; chatName?: string }
  ) => Promise<{ entry?: WorkflowEntry; replyText?: string } | void>;
  onUpdateEntryStatus: (id: string, status: WorkflowEntryStatus) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
  onSaveNote: (input: {
    id?: string;
    title: string;
    content: string;
    pinned?: boolean;
  }) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
}

const PATTERN_PRESETS: Array<{
  pattern: WorkflowPattern;
  label: string;
  badge: string;
  subtitle: string;
  defaultName: string;
  defaultAudience: WorkflowAudience;
  defaultReplyMode: WorkflowReplyMode;
  defaultTargetMode: WorkflowTargetMode;
  defaultTriggerMode: WorkflowTriggerMode;
  defaultTags: string;
  defaultInstruction: string;
  sampleMessage: string;
}> = [
  {
    pattern: 'homework',
    label: 'Homework Tracker',
    badge: 'Private · #Homework',
    subtitle:
      'Silently watches selected WhatsApp group(s) for #Homework and summarizes Group, Date, Time, Subject, Info & Full Summary.',
    defaultName: 'Homework Tracker Bot',
    defaultAudience: 'private_owner',
    defaultReplyMode: 'silent',
    defaultTargetMode: 'selected_chats',
    defaultTriggerMode: 'hashtags',
    defaultTags: '#Homework',
    defaultInstruction:
      'Watch messages triggered by #Homework in the selected WhatsApp group. Extract the group name, date, time, academic subject, key assignment info (chapters, pages, tasks, deadlines, links), and write a thorough full summary. Save silently for owner review without replying to the group.',
    sampleMessage:
      '#Homework Subject: Physics — Complete Chapter 4 motion problems (ex 1 to 12) and submit the lab notebook tomorrow by 9:00 AM.',
  },
  {
    pattern: 'save_info',
    label: 'Save & Summarize Info',
    badge: 'Private · Notes & Links',
    subtitle:
      'Captures announcements, schedules, links, or important instructions silently into structured owner notes.',
    defaultName: 'Important Info Collector',
    defaultAudience: 'private_owner',
    defaultReplyMode: 'silent',
    defaultTargetMode: 'selected_chats',
    defaultTriggerMode: 'hashtags',
    defaultTags: '#Save, #Info',
    defaultInstruction:
      'Capture and summarize key announcements, dates, locations, links, or notes whenever a trigger tag appears. Organize by Topic/Subject, Info, and Full Summary.',
    sampleMessage:
      '#Info Notice: Room changed to 304 for Thursday seminar at 2:30 PM. Bring project slides.',
  },
  {
    pattern: 'collect_list',
    label: 'User Info Collector',
    badge: 'For Users · Collects Items',
    subtitle:
      'Collects requests, orders, RSVPs, or task items from users in chats and optionally sends a confirmation reply.',
    defaultName: 'User Submission Collector',
    defaultAudience: 'for_users',
    defaultReplyMode: 'acknowledge',
    defaultTargetMode: 'all_chats',
    defaultTriggerMode: 'hashtags',
    defaultTags: '#Collect, #Request',
    defaultInstruction:
      'Collect the user request or checklist items, extract the subject/category, date, time, and key details, summarize cleanly, and acknowledge receipt if reply mode is enabled.',
    sampleMessage:
      '#Request Need 2 printed handout packets and project outline notes before Friday afternoon.',
  },
  {
    pattern: 'custom_instruction',
    label: 'Custom Instruction',
    badge: 'Flexible Pattern',
    subtitle:
      'Define your own workflow rules to save items, collect user info, or run tailored instructions.',
    defaultName: 'Custom Workflow',
    defaultAudience: 'private_owner',
    defaultReplyMode: 'silent',
    defaultTargetMode: 'selected_chats',
    defaultTriggerMode: 'keywords',
    defaultTags: '#Note',
    defaultInstruction:
      'Follow these custom instructions whenever matching messages arrive: identify the subject/category, extract key facts and dates/times, and save a clear full summary.',
    sampleMessage:
      '#Note Client confirmed Friday 4 PM review call and requested updated invoice summary.',
  },
];

function getPatternLabel(pattern: WorkflowPattern): string {
  return PATTERN_PRESETS.find((p) => p.pattern === pattern)?.label || 'Custom Workflow';
}

export function WorkflowsPanel({
  workflows,
  entries,
  notes,
  whatsappDirectory,
  whatsappConnected,
  isReceiveOnlyMode,
  activeAccountPhone,
  onToggleReceiveOnly,
  onSyncDirectory,
  onSaveWorkflow,
  onToggleWorkflow,
  onDeleteWorkflow,
  onTestWorkflow,
  onUpdateEntryStatus,
  onDeleteEntry,
  onSaveNote,
  onDeleteNote,
}: WorkflowsPanelProps) {
  const isHomeworkBotAccount = useMemo(
    () => isHomeworkBot880Account({ phoneNumber: activeAccountPhone }),
    [activeAccountPhone]
  );
  const visiblePatternPresets = useMemo(
    () =>
      isHomeworkBotAccount
        ? PATTERN_PRESETS
        : PATTERN_PRESETS.filter((p) => p.pattern !== 'homework'),
    [isHomeworkBotAccount]
  );
  const defaultPreset = visiblePatternPresets[0] || PATTERN_PRESETS[1];

  // Builder state
  const [isBuilderOpen, setIsBuilderOpen] = useState<boolean>(workflows.length === 0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState(defaultPreset.defaultName);
  const [description, setDescription] = useState(defaultPreset.subtitle);
  const [pattern, setPattern] = useState<WorkflowPattern>(defaultPreset.pattern);
  const [audience, setAudience] = useState<WorkflowAudience>(defaultPreset.defaultAudience);
  const [replyMode, setReplyMode] = useState<WorkflowReplyMode>(defaultPreset.defaultReplyMode);
  const [targetMode, setTargetMode] = useState<WorkflowTargetMode>(defaultPreset.defaultTargetMode);
  const [selectedChats, setSelectedChats] = useState<WorkflowTargetChat[]>([]);
  const [triggerMode, setTriggerMode] = useState<WorkflowTriggerMode>(defaultPreset.defaultTriggerMode);
  const [triggerTagsText, setTriggerTagsText] = useState(defaultPreset.defaultTags);
  const [queryTagsText, setQueryTagsText] = useState(
    defaultPreset.pattern === 'homework' ? '#LatestHomework' : ''
  );
  const [instructionPrompt, setInstructionPrompt] = useState(defaultPreset.defaultInstruction);
  const [captureOwnMessages, setCaptureOwnMessages] = useState(true);
  const [savingWorkflow, setSavingWorkflow] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [togglingReceiveOnly, setTogglingReceiveOnly] = useState(false);

  // Save Notes composer state
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [notePinned, setNotePinned] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [noteSearch, setNoteSearch] = useState('');

  // Connected WhatsApp Dropdown Picker state
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [syncingDir, setSyncingDir] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);

  // Test drawer state
  const [testingWorkflowId, setTestingWorkflowId] = useState<string | null>(null);
  const [testMessageText, setTestMessageText] = useState(defaultPreset.sampleMessage);
  const [testSenderName, setTestSenderName] = useState('Class Representative');
  const [runningTest, setRunningTest] = useState(false);

  // Entries Feed filter state
  const [entrySearch, setEntrySearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | WorkflowEntryStatus>('all');
  const [workflowFilter, setWorkflowFilter] = useState<string>('all');

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setIsPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const applyPreset = (presetPattern: WorkflowPattern) => {
    const preset = PATTERN_PRESETS.find((p) => p.pattern === presetPattern) || PATTERN_PRESETS[0];
    setEditingId(null);
    setPattern(preset.pattern);
    setName(preset.defaultName);
    setDescription(preset.subtitle);
    setAudience(preset.defaultAudience);
    setReplyMode(preset.defaultReplyMode);
    setTargetMode(preset.defaultTargetMode);
    setTriggerMode(preset.defaultTriggerMode);
    setTriggerTagsText(preset.defaultTags);
    setQueryTagsText(presetPattern === 'homework' ? '#LatestHomework' : '');
    setInstructionPrompt(preset.defaultInstruction);
    setCaptureOwnMessages(preset.defaultAudience === 'private_owner');
    setIsBuilderOpen(true);
  };

  const startEditing = (wf: CustomWorkflow) => {
    setEditingId(wf.id);
    setName(wf.name);
    setDescription(wf.description || '');
    setPattern(wf.pattern);
    setAudience(wf.audience);
    setReplyMode(wf.replyMode);
    setTargetMode(wf.targetMode);
    setSelectedChats(wf.selectedChats || []);
    setTriggerMode(wf.triggerMode);
    setTriggerTagsText((wf.triggerTags || []).join(', '));
    setQueryTagsText((wf.queryTags || []).join(', '));
    setInstructionPrompt(wf.instructionPrompt || '');
    setCaptureOwnMessages(Boolean(wf.captureOwnMessages));
    setIsBuilderOpen(true);
  };

  const handleSyncDirectoryClick = async () => {
    setSyncingDir(true);
    try {
      await onSyncDirectory();
    } finally {
      setSyncingDir(false);
    }
  };

  const toggleChatSelection = (item: WhatsAppDirectoryItem) => {
    setSelectedChats((prev) => {
      const exists = prev.some((c) => c.jid === item.jid);
      if (exists) {
        return prev.filter((c) => c.jid !== item.jid);
      }
      return [...prev, { jid: item.jid, name: item.name, isGroup: item.isGroup }];
    });
  };

  const filteredDirectory = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    const filterList = (items: WhatsAppDirectoryItem[]) =>
      q
        ? items.filter(
            (i) =>
              i.name.toLowerCase().includes(q) ||
              i.phone.toLowerCase().includes(q) ||
              i.jid.toLowerCase().includes(q)
          )
        : items;

    return {
      groups: filterList(whatsappDirectory.groups || []),
      contacts: filterList(whatsappDirectory.contacts || []),
    };
  }, [whatsappDirectory, pickerSearch]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSavingWorkflow(true);
    setSavedNotice(false);
    try {
      const parsedTags = triggerTagsText
        .split(/[\n,]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const parsedQueryTags = queryTagsText
        .split(/[\n,]+/)
        .map((t) => t.trim())
        .filter(Boolean);

      await onSaveWorkflow({
        id: editingId || undefined,
        name: name.trim(),
        description: description.trim(),
        enabled: true,
        pattern,
        audience,
        replyMode,
        targetMode,
        selectedChats,
        triggerMode,
        triggerTags: parsedTags,
        queryTags: parsedQueryTags,
        instructionPrompt: instructionPrompt.trim(),
        captureOwnMessages,
      });
      setEditingId(null);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } finally {
      setSavingWorkflow(false);
    }
  };

  const handleSaveNoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() && !noteContent.trim()) return;
    setSavingNote(true);
    try {
      await onSaveNote({
        id: editingNoteId || undefined,
        title: noteTitle.trim() || noteContent.trim().slice(0, 60),
        content: noteContent.trim() || noteTitle.trim(),
        pinned: notePinned,
      });
      setEditingNoteId(null);
      setNoteTitle('');
      setNoteContent('');
      setNotePinned(false);
    } finally {
      setSavingNote(false);
    }
  };

  const filteredNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase();
    const list = q
      ? notes.filter(
          (n) =>
            n.title.toLowerCase().includes(q) ||
            n.content.toLowerCase().includes(q) ||
            n.sourceName.toLowerCase().includes(q)
        )
      : notes;
    return [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  }, [notes, noteSearch]);

  const handleRunTest = async (wf: CustomWorkflow) => {
    if (!testMessageText.trim()) return;
    setRunningTest(true);
    try {
      const firstChat = wf.selectedChats?.[0];
      await onTestWorkflow(wf.id, {
        messageText: testMessageText.trim(),
        senderName: testSenderName.trim() || 'Classmate',
        chatJid: firstChat?.jid,
        chatName: firstChat?.name,
      });
      setTestingWorkflowId(null);
    } finally {
      setRunningTest(false);
    }
  };

  const filteredEntries = useMemo(() => {
    const q = entrySearch.trim().toLowerCase();
    return entries.filter((entry) => {
      if (statusFilter !== 'all' && entry.status !== statusFilter) return false;
      if (workflowFilter !== 'all' && entry.workflowId !== workflowFilter) return false;
      if (!q) return true;
      return (
        entry.subject.toLowerCase().includes(q) ||
        entry.sourceName.toLowerCase().includes(q) ||
        entry.groupName.toLowerCase().includes(q) ||
        entry.senderName.toLowerCase().includes(q) ||
        entry.info.toLowerCase().includes(q) ||
        entry.fullSummary.toLowerCase().includes(q) ||
        entry.rawMessage.toLowerCase().includes(q)
      );
    });
  }, [entries, entrySearch, statusFilter, workflowFilter]);

  const newEntriesCount = useMemo(
    () => entries.filter((e) => e.status === 'new').length,
    [entries]
  );

  return (
    <div className="space-y-5">
      {/* Receive & Save Only Mode + LatestHomework Responder Status Banner (only shown for +8801938463001 Homework Bot account) */}
      {isHomeworkBotAccount && (
        <div
          className={`rounded-3xl p-4 sm:p-5 border flex flex-wrap items-center justify-between gap-3 ${
            isReceiveOnlyMode
              ? 'bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-400/70 dark:border-emerald-700/80'
              : 'bg-white/85 dark:bg-[#0C1913] border-emerald-950/10 dark:border-emerald-900/50'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <span
              className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${
                isReceiveOnlyMode
                  ? 'bg-[#15803D] text-white'
                  : 'bg-emerald-100 text-[#15803D] dark:bg-emerald-950 dark:text-emerald-300'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
            </span>
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs sm:text-sm font-bold text-[#063724] dark:text-white flex flex-wrap items-center gap-2">
                <span>
                  {isReceiveOnlyMode
                    ? 'Receive & Save Only Mode Active'
                    : 'Standard Agent + Workflow Mode'}
                </span>
                {activeAccountPhone && (
                  <span className="text-[11px] font-mono font-semibold text-[#15803D] dark:text-emerald-400">
                    {activeAccountPhone}
                  </span>
                )}
                {!whatsappConnected && (
                  <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                    · Ready to pair in WhatsApp Link tab
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-300">
                {isReceiveOnlyMode
                  ? 'Saves incoming messages, #Homework posts, and Save Notes silently with ZERO auto-replies — replies ONLY when someone sends #LatestHomework.'
                  : 'Turn on Receive & Save Only if you want this bot to silently save messages and reply strictly to #LatestHomework queries.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={togglingReceiveOnly}
            onClick={async () => {
              setTogglingReceiveOnly(true);
              try {
                await onToggleReceiveOnly();
              } finally {
                setTogglingReceiveOnly(false);
              }
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0 ${
              isReceiveOnlyMode ? 'btn-3d-outline' : 'btn-3d-green-sm'
            }`}
          >
            <span className="relative z-10">
              {isReceiveOnlyMode ? 'Disable Receive-Only' : 'Enable Receive & Save Only'}
            </span>
          </button>
        </div>
      )}

      {/* Header + Quick Presets */}
      <div className="glow-outline rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#063724] dark:text-white flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-[#15803D] dark:text-emerald-400" />
              <span>
                {isHomeworkBotAccount
                  ? 'Custom Workflows & Homework Bot (+8801938463001)'
                  : 'Custom Workflows & Automation'}
              </span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {isHomeworkBotAccount
                ? 'Private #Homework tracker, #LatestHomework instant responder, Save Notes, and custom workflows with live WhatsApp chat dropdowns.'
                : 'Build private personal workflows or user-facing collection instructions with live WhatsApp group & contact dropdowns.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSyncDirectoryClick()}
              disabled={syncingDir}
              className="btn-3d-outline px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingDir ? 'animate-spin' : ''}`} />
              <span>{syncingDir ? 'Syncing...' : 'Refresh WhatsApp Chats'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (isBuilderOpen && !editingId) {
                  setIsBuilderOpen(false);
                } else {
                  applyPreset(isHomeworkBotAccount ? 'homework' : 'save_info');
                }
              }}
              className="btn-3d-green-sm px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">{isBuilderOpen ? 'Hide Builder' : 'New Workflow'}</span>
            </button>
          </div>
        </div>

        {/* One-Click Pattern Preset Strip */}
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 ${
            visiblePatternPresets.length >= 4 ? 'xl:grid-cols-4' : 'xl:grid-cols-3'
          } gap-3`}
        >
          {visiblePatternPresets.map((preset) => {
            const selected = isBuilderOpen && pattern === preset.pattern && !editingId;
            return (
              <button
                key={preset.pattern}
                type="button"
                onClick={() => applyPreset(preset.pattern)}
                className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer space-y-1.5 ${
                  selected
                    ? 'bg-emerald-50/90 dark:bg-emerald-950/60 border-[#15803D] dark:border-emerald-500 shadow-xs'
                    : 'bg-white/80 dark:bg-[#0C1913] border-emerald-950/10 dark:border-emerald-900/50 hover:border-emerald-400/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#063724] dark:text-white flex items-center gap-1.5">
                    {preset.pattern === 'homework' ? (
                      <BookOpen className="w-3.5 h-3.5 text-[#15803D] dark:text-emerald-400" />
                    ) : preset.pattern === 'save_info' ? (
                      <Info className="w-3.5 h-3.5 text-[#15803D] dark:text-emerald-400" />
                    ) : preset.pattern === 'collect_list' ? (
                      <ListChecks className="w-3.5 h-3.5 text-[#15803D] dark:text-emerald-400" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-[#15803D] dark:text-emerald-400" />
                    )}
                    <span>{preset.label}</span>
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-[#15803D] dark:text-emerald-400">
                  {preset.badge}
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed line-clamp-2">
                  {preset.subtitle}
                </p>
              </button>
            );
          })}
        </div>

        {/* Workflow Builder Form */}
        {isBuilderOpen && (
          <form
            onSubmit={handleSave}
            className="p-4 sm:p-5 rounded-2xl bg-emerald-50/55 dark:bg-[#0C1913] border border-emerald-200/80 dark:border-emerald-900/60 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-[#063724] dark:text-white">
                {editingId ? `Edit Workflow: ${name}` : `Configure ${getPatternLabel(pattern)}`}
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setIsBuilderOpen(false);
                  }}
                  className="text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
              <label className="space-y-1.5">
                <span className="font-bold text-zinc-700 dark:text-zinc-300">Workflow Name *</span>
                <input
                  required
                  type="text"
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Homework Tracker Bot"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
                />
              </label>

              <label className="space-y-1.5">
                <span className="font-bold text-zinc-700 dark:text-zinc-300">Audience Mode</span>
                <select
                  value={audience}
                  onChange={(e) => {
                    const next = e.target.value as WorkflowAudience;
                    setAudience(next);
                    if (next === 'private_owner') {
                      setReplyMode('silent');
                    }
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
                >
                  <option value="private_owner">Private Owner Only (Not for Users)</option>
                  <option value="for_users">For Users (Collect / Assist Users)</option>
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="font-bold text-zinc-700 dark:text-zinc-300">Reply Behavior</span>
                <select
                  value={replyMode}
                  onChange={(e) => setReplyMode(e.target.value as WorkflowReplyMode)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
                >
                  <option value="silent">Silent Capture (Save Only, No Reply)</option>
                  <option value="acknowledge">Acknowledge Saved to Chat</option>
                  <option value="ai_reply">Save + Continue AI Reply</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
              <label className="space-y-1.5">
                <span className="font-bold text-zinc-700 dark:text-zinc-300">Target Scope</span>
                <select
                  value={targetMode}
                  onChange={(e) => setTargetMode(e.target.value as WorkflowTargetMode)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
                >
                  <option value="selected_chats">Selected WhatsApp Groups / Contacts</option>
                  <option value="all_groups">All WhatsApp Groups</option>
                  <option value="all_chats">All Direct &amp; Group Chats</option>
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="font-bold text-zinc-700 dark:text-zinc-300">Trigger Mode</span>
                <select
                  value={triggerMode}
                  onChange={(e) => setTriggerMode(e.target.value as WorkflowTriggerMode)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
                >
                  <option value="hashtags">Hashtags (e.g. #Homework)</option>
                  <option value="keywords">Keywords / Phrases</option>
                  <option value="all_messages">Every Message in Target</option>
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="font-bold text-zinc-700 dark:text-zinc-300">
                  Trigger Hashtags / Keywords
                </span>
                <input
                  type="text"
                  disabled={triggerMode === 'all_messages'}
                  value={triggerTagsText}
                  onChange={(e) => setTriggerTagsText(e.target.value)}
                  placeholder="#Homework, #Assignment"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60 disabled:opacity-50 font-mono"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
              <label className="space-y-1.5">
                <span className="font-bold text-zinc-700 dark:text-zinc-300">
                  Reply Trigger Tag (e.g. #LatestHomework)
                </span>
                <input
                  type="text"
                  value={queryTagsText}
                  onChange={(e) => setQueryTagsText(e.target.value)}
                  placeholder="#LatestHomework, #LatestHW"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60 font-mono"
                />
                <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                  Whenever anyone sends this tag, the bot automatically replies with the latest saved homework info.
                </span>
              </label>
            </div>

            {/* Connected WhatsApp Groups & Contacts Multi-Select Dropdown */}
            {targetMode === 'selected_chats' && (
              <div className="space-y-2 text-xs" ref={pickerRef}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#15803D] dark:text-emerald-400" />
                    <span>
                      Select WhatsApp Group(s) or Contacts ({selectedChats.length} selected)
                    </span>
                  </span>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {whatsappDirectory.groups.length} groups · {whatsappDirectory.contacts.length} contacts loaded
                  </span>
                </div>

                {/* Selected chat chips */}
                {selectedChats.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedChats.map((chat) => (
                      <span
                        key={chat.jid}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/80 text-[#063724] dark:text-emerald-200 border border-emerald-300/70 dark:border-emerald-700/60 font-semibold"
                      >
                        <span className="text-[10px] uppercase tracking-wider opacity-75">
                          {chat.isGroup ? 'Group' : 'Contact'}
                        </span>
                        <span>{chat.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedChats((prev) => prev.filter((c) => c.jid !== chat.jid))
                          }
                          className="p-0.5 rounded hover:bg-emerald-200/70 dark:hover:bg-emerald-800 cursor-pointer"
                          aria-label={`Remove ${chat.name}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {/* Dropdown trigger + menu */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsPickerOpen((prev) => !prev)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60 flex items-center justify-between gap-2 text-left cursor-pointer hover:border-emerald-500"
                  >
                    <span className="text-zinc-700 dark:text-zinc-200 truncate">
                      {selectedChats.length > 0
                        ? `Choose more groups/contacts (${selectedChats.length} attached)`
                        : 'Select WhatsApp groups or contacts from connected account...'}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-zinc-400 transition-transform ${
                        isPickerOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {isPickerOpen && (
                    <div className="absolute z-30 mt-1.5 w-full rounded-2xl bg-white dark:bg-[#0A140F] border border-emerald-950/15 dark:border-emerald-800/70 shadow-xl overflow-hidden">
                      <div className="p-2.5 border-b border-emerald-950/10 dark:border-emerald-900/50 flex items-center gap-2">
                        <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        <input
                          type="text"
                          value={pickerSearch}
                          onChange={(e) => setPickerSearch(e.target.value)}
                          placeholder="Search WhatsApp groups or contacts..."
                          className="flex-1 bg-transparent text-xs focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSyncDirectoryClick()}
                          className="text-[11px] font-bold text-[#15803D] dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <RefreshCw className={`w-3 h-3 ${syncingDir ? 'animate-spin' : ''}`} />
                          Sync
                        </button>
                      </div>

                      <div className="max-h-64 overflow-y-auto p-1.5 space-y-2">
                        {filteredDirectory.groups.length === 0 &&
                        filteredDirectory.contacts.length === 0 ? (
                          <div className="p-4 text-center space-y-2">
                            <p className="text-xs text-zinc-500 dark:text-zinc-400">
                              {whatsappConnected
                                ? 'No WhatsApp groups or contacts pulled yet. Click Sync to fetch participating groups.'
                                : 'Connect WhatsApp in the Link tab (or click Sync once connected) to load groups and contacts automatically.'}
                            </p>
                          </div>
                        ) : (
                          <>
                            {filteredDirectory.groups.length > 0 && (
                              <div>
                                <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                                  WhatsApp Groups ({filteredDirectory.groups.length})
                                </div>
                                <div className="space-y-0.5">
                                  {filteredDirectory.groups.map((item) => {
                                    const checked = selectedChats.some((c) => c.jid === item.jid);
                                    return (
                                      <button
                                        key={item.jid}
                                        type="button"
                                        onClick={() => toggleChatSelection(item)}
                                        className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left cursor-pointer ${
                                          checked
                                            ? 'bg-emerald-50 dark:bg-emerald-950/70 text-[#063724] dark:text-emerald-200'
                                            : 'hover:bg-emerald-50/50 dark:hover:bg-emerald-950/35 text-zinc-700 dark:text-zinc-200'
                                        }`}
                                      >
                                        <div className="min-w-0">
                                          <div className="font-semibold truncate">{item.name}</div>
                                          <div className="text-[10px] text-zinc-400 font-mono truncate">
                                            {item.participantCount
                                              ? `${item.participantCount} members · `
                                              : ''}
                                            {item.jid}
                                          </div>
                                        </div>
                                        <span
                                          className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                                            checked
                                              ? 'bg-[#15803D] border-[#15803D] text-white'
                                              : 'border-zinc-300 dark:border-emerald-800'
                                          }`}
                                        >
                                          {checked && <Check className="w-3 h-3" />}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {filteredDirectory.contacts.length > 0 && (
                              <div>
                                <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                                  Contacts ({filteredDirectory.contacts.length})
                                </div>
                                <div className="space-y-0.5">
                                  {filteredDirectory.contacts.map((item) => {
                                    const checked = selectedChats.some((c) => c.jid === item.jid);
                                    return (
                                      <button
                                        key={item.jid}
                                        type="button"
                                        onClick={() => toggleChatSelection(item)}
                                        className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left cursor-pointer ${
                                          checked
                                            ? 'bg-emerald-50 dark:bg-emerald-950/70 text-[#063724] dark:text-emerald-200'
                                            : 'hover:bg-emerald-50/50 dark:hover:bg-emerald-950/35 text-zinc-700 dark:text-zinc-200'
                                        }`}
                                      >
                                        <div className="min-w-0">
                                          <div className="font-semibold truncate">{item.name}</div>
                                          <div className="text-[10px] text-zinc-400 font-mono truncate">
                                            {item.phone}
                                          </div>
                                        </div>
                                        <span
                                          className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                                            checked
                                              ? 'bg-[#15803D] border-[#15803D] text-white'
                                              : 'border-zinc-300 dark:border-emerald-800'
                                          }`}
                                        >
                                          {checked && <Check className="w-3 h-3" />}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            <label className="block space-y-1.5 text-xs">
              <span className="font-bold text-zinc-700 dark:text-zinc-300">
                Custom Workflow Instructions (What to extract, save, or reply)
              </span>
              <textarea
                rows={3}
                maxLength={2000}
                value={instructionPrompt}
                onChange={(e) => setInstructionPrompt(e.target.value)}
                placeholder="Describe what this workflow should capture, summarize, and store..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60 resize-none"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={captureOwnMessages}
                  onChange={(e) => setCaptureOwnMessages(e.target.checked)}
                  className="rounded border-zinc-300 text-[#15803D] focus:ring-emerald-500"
                />
                <span>Also capture messages I post myself (great for personal #Homework notes)</span>
              </label>

              <button
                type="submit"
                disabled={savingWorkflow}
                className="btn-3d-green-sm px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">
                  {savingWorkflow
                    ? 'Saving...'
                    : savedNotice
                    ? 'Saved!'
                    : editingId
                    ? 'Update Workflow'
                    : 'Save & Activate Workflow'}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Active & Saved Workflows */}
      <div className="glow-outline rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-bold text-[#063724] dark:text-white flex items-center gap-2">
            <Hash className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
            <span>Configured Workflows ({workflows.length})</span>
          </h3>
        </div>

        {workflows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-emerald-300/70 dark:border-emerald-800/70 p-6 text-center space-y-2">
            <p className="text-xs font-semibold text-[#063724] dark:text-emerald-200">
              No custom workflows created yet.
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Use the Homework Tracker (#Homework) preset above, pick your WhatsApp group from the dropdown, and save to start tracking automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {workflows.map((wf) => {
              const targetSummary =
                wf.targetMode === 'all_chats'
                  ? 'All chats'
                  : wf.targetMode === 'all_groups'
                  ? 'All groups'
                  : wf.selectedChats.length > 0
                  ? wf.selectedChats.map((c) => c.name).join(', ')
                  : 'No chats selected yet';
              const isTesting = testingWorkflowId === wf.id;

              return (
                <div
                  key={wf.id}
                  className="p-4 rounded-2xl bg-white/85 dark:bg-[#0C1913] border border-emerald-950/10 dark:border-emerald-900/50 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#063724] dark:text-white">
                          {wf.name}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                            wf.enabled
                              ? 'text-[#15803D] dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              wf.enabled ? 'bg-emerald-500' : 'bg-amber-400'
                            }`}
                          />
                          {wf.enabled ? 'Watching' : 'Paused'}
                        </span>
                      </div>

                      <div className="text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="inline-flex items-center gap-1 font-medium text-zinc-700 dark:text-zinc-300">
                          {wf.audience === 'private_owner' ? (
                            <>
                              <Lock className="w-3 h-3" />
                              Private (Not for Users)
                            </>
                          ) : (
                            <>
                              <Users className="w-3 h-3" />
                              For Users
                            </>
                          )}
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          {wf.replyMode === 'silent' ? (
                            <>
                              <EyeOff className="w-3 h-3" />
                              Silent capture
                            </>
                          ) : wf.replyMode === 'acknowledge' ? (
                            <>
                              <MessageSquare className="w-3 h-3" />
                              Acknowledge reply
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-3 h-3" />
                              AI follow-up
                            </>
                          )}
                        </span>
                        <span>·</span>
                        <span>Target: {targetSummary}</span>
                        {wf.triggerMode !== 'all_messages' && wf.triggerTags.length > 0 && (
                          <>
                            <span>·</span>
                            <span className="font-mono text-[#15803D] dark:text-emerald-400">
                              Save: {wf.triggerTags.join(', ')}
                            </span>
                          </>
                        )}
                        {wf.queryTags && wf.queryTags.length > 0 && (
                          <>
                            <span>·</span>
                            <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">
                              Replies to: {wf.queryTags.join(', ')}
                            </span>
                          </>
                        )}
                      </div>

                      {wf.instructionPrompt && (
                        <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed pt-0.5">
                          {wf.instructionPrompt}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onToggleWorkflow(wf)}
                        className="btn-3d-outline px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        title={wf.enabled ? 'Pause workflow' : 'Resume workflow'}
                      >
                        {wf.enabled ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                        <span>{wf.enabled ? 'Pause' : 'Resume'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (isTesting) {
                            setTestingWorkflowId(null);
                          } else {
                            const preset = PATTERN_PRESETS.find((p) => p.pattern === wf.pattern);
                            setTestMessageText(preset?.sampleMessage || '#Homework Physics Chapter 4');
                            setTestingWorkflowId(wf.id);
                          }
                        }}
                        className="btn-3d-outline px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <FlaskConical className="w-3 h-3" />
                        <span>Test</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditing(wf)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-[#15803D] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                        title="Edit workflow"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteWorkflow(wf.id)}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        title="Delete workflow"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Inline Sample Test Drawer */}
                  {isTesting && (
                    <div className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-[#09120E] border border-emerald-200/80 dark:border-emerald-900/60 space-y-2.5 text-xs">
                      <div className="font-bold text-[#063724] dark:text-emerald-200">
                        Test Extraction &amp; Summary for &ldquo;{wf.name}&rdquo;
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input
                          type="text"
                          value={testSenderName}
                          onChange={(e) => setTestSenderName(e.target.value)}
                          placeholder="Sender name"
                          className="px-3 py-2 rounded-lg bg-white dark:bg-[#0C1913] border border-zinc-300 dark:border-emerald-900/60"
                        />
                        <input
                          type="text"
                          value={testMessageText}
                          onChange={(e) => setTestMessageText(e.target.value)}
                          placeholder="Paste a sample #Homework WhatsApp message..."
                          className="sm:col-span-2 px-3 py-2 rounded-lg bg-white dark:bg-[#0C1913] border border-zinc-300 dark:border-emerald-900/60"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setTestingWorkflowId(null)}
                          className="px-3 py-1.5 rounded-lg text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={runningTest}
                          onClick={() => void handleRunTest(wf)}
                          className="btn-3d-green-sm px-3.5 py-1.5 rounded-lg font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <FlaskConical className="w-3 h-3 relative z-10" />
                          <span className="relative z-10">
                            {runningTest ? 'Summarizing...' : 'Run & Save Summary'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Captured Summaries Feed */}
      <div className="glow-outline rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#063724] dark:text-white flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
              <span>
                Captured Summaries &amp; Homework Log{' '}
                <span className="tabular-nums">({entries.length})</span>
              </span>
              {newEntriesCount > 0 && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-[#15803D] dark:bg-emerald-950 dark:text-emerald-300 tabular-nums">
                  {newEntriesCount} new
                </span>
              )}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Automatically organized with Group, Date, Time, Subject, Info, and Full Summary.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={entrySearch}
                onChange={(e) => setEntrySearch(e.target.value)}
                placeholder="Search subject, group, info..."
                className="pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
              />
            </div>

            {workflows.length > 0 && (
              <select
                value={workflowFilter}
                onChange={(e) => setWorkflowFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
              >
                <option value="all">All Workflows</option>
                {workflows.map((wf) => (
                  <option key={wf.id} value={wf.id}>
                    {wf.name}
                  </option>
                ))}
              </select>
            )}

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | WorkflowEntryStatus)}
              className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
            >
              <option value="all">All Statuses</option>
              <option value="new">New</option>
              <option value="reviewed">Reviewed</option>
              <option value="completed">Completed</option>
              <option value="archived">Archived</option>
            </select>
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-emerald-300/70 dark:border-emerald-800/70 p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
            {entries.length === 0
              ? 'No messages captured yet. Send a message matching your workflow trigger (e.g. #Homework) in a selected WhatsApp group or click Test above.'
              : 'No captured entries match your current filter.'}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredEntries.map((entry) => (
              <div
                key={entry.id}
                className="p-4 rounded-2xl bg-white/90 dark:bg-[#0C1913] border border-emerald-950/10 dark:border-emerald-900/50 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#063724] dark:text-white">
                        {entry.subject}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${
                          entry.status === 'new'
                            ? 'bg-emerald-100 text-[#15803D] dark:bg-emerald-950 dark:text-emerald-300'
                            : entry.status === 'completed'
                            ? 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
                            : entry.status === 'reviewed'
                            ? 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                            : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-900 dark:text-zinc-500'
                        }`}
                      >
                        {entry.status}
                      </span>
                    </div>

                    {/* Structured metadata row: Group · Sender · Date · Time · Due */}
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                      <span className="inline-flex items-center gap-1 font-semibold text-zinc-700 dark:text-zinc-300">
                        {entry.isGroup ? <Users className="w-3 h-3" /> : <User className="w-3 h-3" />}
                        {entry.groupName || entry.sourceName}
                      </span>
                      <span>·</span>
                      <span>From {entry.senderName}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {entry.date}
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {entry.time}
                      </span>
                      {entry.dueDate && (
                        <>
                          <span>·</span>
                          <span className="font-semibold text-amber-700 dark:text-amber-400">
                            Due: {entry.dueDate}
                          </span>
                        </>
                      )}
                      {entry.triggerMatched && (
                        <>
                          <span>·</span>
                          <span className="font-mono text-[#15803D] dark:text-emerald-400">
                            {entry.triggerMatched}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Quick Entry Actions */}
                  <div className="flex items-center gap-1 shrink-0">
                    {entry.status === 'new' && (
                      <button
                        type="button"
                        onClick={() => void onUpdateEntryStatus(entry.id, 'reviewed')}
                        className="btn-3d-outline px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        title="Mark Reviewed"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Reviewed</span>
                      </button>
                    )}
                    {entry.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => void onUpdateEntryStatus(entry.id, 'completed')}
                        className="btn-3d-green-sm px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        title="Mark Completed"
                      >
                        <CheckCheck className="w-3 h-3 relative z-10" />
                        <span className="relative z-10">Done</span>
                      </button>
                    )}
                    {entry.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={() => void onUpdateEntryStatus(entry.id, 'archived')}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/60 cursor-pointer"
                        title="Archive"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void onDeleteEntry(entry.id)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      title="Delete summary"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Info + Full Summary */}
                {entry.info && (
                  <div className="text-xs px-3 py-2 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/35 border border-emerald-200/60 dark:border-emerald-900/50 text-[#063724] dark:text-emerald-200">
                    <span className="font-bold">Info: </span>
                    <span>{entry.info}</span>
                  </div>
                )}

                <div className="text-xs text-zinc-700 dark:text-zinc-200 leading-relaxed">
                  <span className="font-bold text-[#063724] dark:text-white">Full Summary: </span>
                  <span>{entry.fullSummary}</span>
                </div>

                {entry.replySent && (
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span className="font-semibold">Reply Sent: </span>
                    {entry.replySent}
                  </div>
                )}

                <details className="text-[11px] text-zinc-500 dark:text-zinc-400 pt-0.5">
                  <summary className="cursor-pointer font-semibold hover:text-[#15803D] dark:hover:text-emerald-400">
                    View original message ({entry.workflowName})
                  </summary>
                  <p className="mt-1.5 p-2.5 rounded-xl bg-zinc-50 dark:bg-[#09120E] border border-zinc-200/70 dark:border-emerald-900/40 whitespace-pre-wrap text-zinc-600 dark:text-zinc-300">
                    {entry.rawMessage}
                  </p>
                </details>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Save Notes Panel (Saved on Account + Shown on Website) */}
      <div className="glow-outline rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#063724] dark:text-white flex items-center gap-2">
              <NotebookPen className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
              <span>
                Save Notes <span className="tabular-nums">({notes.length})</span>
              </span>
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Notes saved directly from WhatsApp (<span className="font-mono">Save notes:</span> / <span className="font-mono">#SaveNote</span>) or written here on your account stay visible on the website.
            </p>
          </div>
          <div className="relative text-xs">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={noteSearch}
              onChange={(e) => setNoteSearch(e.target.value)}
              placeholder="Search saved notes..."
              className="pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
            />
          </div>
        </div>

        {/* Add / Edit Note Composer */}
        <form
          onSubmit={handleSaveNoteSubmit}
          className="p-4 rounded-2xl bg-emerald-50/55 dark:bg-[#0C1913] border border-emerald-200/80 dark:border-emerald-900/60 space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              maxLength={120}
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Note title (e.g. Exam Syllabus, Important Formula)"
              className="sm:col-span-2 px-3.5 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
            />
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60 cursor-pointer">
              <input
                type="checkbox"
                checked={notePinned}
                onChange={(e) => setNotePinned(e.target.checked)}
                className="rounded border-zinc-300 text-[#15803D] focus:ring-emerald-500"
              />
              <span className="font-semibold text-zinc-700 dark:text-zinc-200">Pin note</span>
            </label>
          </div>
          <textarea
            rows={2}
            maxLength={2000}
            value={noteContent}
            onChange={(e) => setNoteContent(e.target.value)}
            placeholder="Write a personal note to save on your account..."
            className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60 resize-none"
          />
          <div className="flex items-center justify-end gap-2">
            {editingNoteId && (
              <button
                type="button"
                onClick={() => {
                  setEditingNoteId(null);
                  setNoteTitle('');
                  setNoteContent('');
                  setNotePinned(false);
                }}
                className="px-3 py-1.5 rounded-lg text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 font-semibold cursor-pointer"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={savingNote || (!noteTitle.trim() && !noteContent.trim())}
              className="btn-3d-green-sm px-4 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">
                {savingNote ? 'Saving...' : editingNoteId ? 'Update Note' : 'Save Note'}
              </span>
            </button>
          </div>
        </form>

        {/* Notes Grid */}
        {filteredNotes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-emerald-300/70 dark:border-emerald-800/70 p-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
            No saved notes yet. Send &ldquo;Save notes: ...&rdquo; or #SaveNote on WhatsApp, or write a note above to save it to your account.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredNotes.map((note) => (
              <div
                key={note.id}
                className={`p-4 rounded-2xl border space-y-2 ${
                  note.pinned
                    ? 'bg-emerald-50/75 dark:bg-emerald-950/40 border-emerald-400/70 dark:border-emerald-700/70'
                    : 'bg-white/90 dark:bg-[#0C1913] border-emerald-950/10 dark:border-emerald-900/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#063724] dark:text-white truncate">
                      {note.title}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-[#15803D] dark:text-emerald-400">
                        {note.source === 'whatsapp' ? `WhatsApp (${note.sourceName})` : 'Website Note'}
                      </span>
                      <span>·</span>
                      <span className="tabular-nums">
                        {new Date(note.updatedAt || note.createdAt || Date.now()).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        void onSaveNote({
                          id: note.id,
                          title: note.title,
                          content: note.content,
                          pinned: !note.pinned,
                        })
                      }
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-[#15803D] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                      title={note.pinned ? 'Unpin note' : 'Pin note'}
                    >
                      {note.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNoteId(note.id);
                        setNoteTitle(note.title);
                        setNoteContent(note.content);
                        setNotePinned(note.pinned);
                      }}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-[#15803D] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                      title="Edit note"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteNote(note.id)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      title="Delete note"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-zinc-700 dark:text-zinc-200 whitespace-pre-wrap leading-relaxed">
                  {note.content}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

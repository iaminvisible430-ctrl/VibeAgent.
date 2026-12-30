import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  MessageSquare,
  NotebookPen,
  Pause,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Timer,
  Users,
  X,
} from 'lucide-react';
import {
  formatRelativeTime,
  getHoldCategoryMeta,
  timestampToMillis,
  type AccountLog,
  type AccountMessage,
  type AccountNote,
  type ContactRule,
  type VibeAccount,
} from '../lib/types.ts';

interface AccountDashboardProps {
  account: VibeAccount;
  messages: AccountMessage[];
  logs: AccountLog[];
  contactRules: ContactRule[];
  notes?: AccountNote[];
  whatsappStatus: string;
  hasSavedSession?: boolean;
  isAutoReplyEnabled: boolean;
  isEmergencyStop: boolean;
  isReceiveOnlyMode?: boolean;
  autoResumeAt?: number | null;
  activeModelLabel?: string;
  isRealtimeConnected?: boolean;
  onNavigateTab: (tab: 'dashboard' | 'messages' | 'workflows' | 'permissions' | 'connection' | 'logs' | 'settings') => void;
  onToggleAutoReply: () => Promise<void>;
  onPauseWithSchedule?: (resumeAfterMinutes: number | null) => Promise<void>;
  onResumeSession?: () => Promise<void>;
  onToggleEmergencyStop: () => Promise<void>;
  onToggleReceiveOnly?: () => Promise<void>;
  onQuickSaveNote?: (input: { title: string; content: string }) => Promise<void>;
  onApproveHeld: (msg: AccountMessage) => Promise<void>;
  onRejectHeld: (msg: AccountMessage) => Promise<void>;
  onClearHeld?: (msg: AccountMessage) => Promise<void>;
  onOpenEdit: () => void;
  onOpenCreateNew: () => void;
}

const DAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const TURN_ON_LATER_PRESETS = [
  { label: '15m', minutes: 15 },
  { label: '30m', minutes: 30 },
  { label: '1h', minutes: 60 },
  { label: '3h', minutes: 180 },
] as const;

export function AccountDashboard({
  account,
  messages,
  logs,
  contactRules,
  notes = [],
  whatsappStatus,
  hasSavedSession = false,
  isAutoReplyEnabled,
  isEmergencyStop,
  isReceiveOnlyMode = false,
  autoResumeAt = null,
  activeModelLabel,
  isRealtimeConnected,
  onNavigateTab,
  onToggleAutoReply,
  onPauseWithSchedule,
  onResumeSession,
  onToggleEmergencyStop,
  onToggleReceiveOnly,
  onQuickSaveNote,
  onApproveHeld,
  onRejectHeld,
  onClearHeld,
  onOpenEdit,
  onOpenCreateNew,
}: AccountDashboardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [togglingPause, setTogglingPause] = useState(false);
  const [quickNoteText, setQuickNoteText] = useState('');
  const [savingQuickNote, setSavingQuickNote] = useState(false);

  useEffect(() => {
    if (!autoResumeAt || isAutoReplyEnabled) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [autoResumeAt, isAutoReplyEnabled]);

  const resumeRemainingLabel = useMemo(() => {
    if (!autoResumeAt || isAutoReplyEnabled) return null;
    const sec = Math.max(0, Math.ceil((autoResumeAt - nowMs) / 1000));
    if (sec <= 0) return 'Turning on now...';
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const remSec = sec % 60;
    if (hrs > 0) return `${hrs}h ${mins}m ${String(remSec).padStart(2, '0')}s`;
    return `${mins}m ${String(remSec).padStart(2, '0')}s`;
  }, [autoResumeAt, nowMs, isAutoReplyEnabled]);
  // Compute real 7-day capsule analytics from Firestore messages
  const weeklyBars = useMemo(() => {
    const now = new Date();
    const buckets: { label: string; count: number; isToday: boolean }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(now.getDate() - i);
      const nextD = new Date(d);
      nextD.setDate(d.getDate() + 1);
      const count = messages.filter((m) => {
        const ms = timestampToMillis(m.createdAt);
        return ms >= d.getTime() && ms < nextD.getTime();
      }).length;
      buckets.push({
        label: DAY_LABELS[d.getDay()],
        count,
        isToday: i === 0,
      });
    }
    const maxVal = Math.max(1, ...buckets.map((b) => b.count));
    return buckets.map((b) => ({
      ...b,
      pct: b.count > 0 ? Math.max(22, Math.round((b.count / maxVal) * 100)) : 52,
    }));
  }, [messages]);

  const receivedCount = messages.filter((m) => m.direction === 'received').length;
  const sentCount = messages.filter((m) => m.direction === 'sent').length;
  const heldCount = messages.filter((m) => m.direction === 'held' && m.status === 'held').length;
  const totalQueries = messages.length;

  const heldMessages = messages.filter((m) => m.direction === 'held' && m.status === 'held');
  const recentMessages = messages.slice(0, 5);

  const responseRate = useMemo(() => {
    const denom = sentCount + heldCount;
    if (denom <= 0) return 0;
    return Math.round((sentCount / denom) * 100);
  }, [sentCount, heldCount]);

  // Semi-circular arc lengths (radius 74, circumference pi * 74 ≈ 232.5)
  const arcTotal = Math.PI * 74;
  const sentArc = denomSafe(sentCount + heldCount + receivedCount)
    ? (sentCount / Math.max(1, sentCount + heldCount + receivedCount)) * arcTotal
    : 0;
  const receivedArc = denomSafe(sentCount + heldCount + receivedCount)
    ? (receivedCount / Math.max(1, sentCount + heldCount + receivedCount)) * arcTotal
    : 0;

  return (
    <div className="space-y-5">
      {/* Receive & Save Only Mode Status Strip */}
      {isReceiveOnlyMode && !isEmergencyStop && (
        <div className="rounded-2xl p-4 border bg-emerald-50/90 dark:bg-emerald-950/45 border-emerald-400/70 dark:border-emerald-700/75 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-emerald-400 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#063724] dark:text-white">
                Receive &amp; Save Only Mode Active ({account.phoneNumber || '+8801938463001'})
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-0.5">
                Receiving &amp; saving #Homework and Save Notes silently. Replies ONLY when someone triggers <span className="font-mono font-semibold">#LatestHomework</span>.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab('workflows')}
              className="btn-3d-green-sm px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer"
            >
              <span className="relative z-10">Open Homework &amp; Notes</span>
            </button>
            {onToggleReceiveOnly && (
              <button
                type="button"
                onClick={() => void onToggleReceiveOnly()}
                className="btn-3d-outline px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer"
              >
                Turn Off Receive-Only
              </button>
            )}
          </div>
        </div>
      )}

      {/* Live Automation Pause / Stop Status Strip so manual-reply mode is always unmistakable */}
      {(isEmergencyStop || !isAutoReplyEnabled) && (
        <div
          className={`rounded-2xl p-4 border flex flex-wrap items-center justify-between gap-3 ${
            isEmergencyStop
              ? 'bg-rose-50/90 dark:bg-rose-950/35 border-rose-300 dark:border-rose-800/70'
              : 'bg-amber-50/90 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800/70'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {isEmergencyStop ? (
              <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
            ) : (
              <Pause className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#063724] dark:text-white flex flex-wrap items-center gap-2">
                <span>
                  {isEmergencyStop
                    ? 'Emergency Stop Active — All Automatic Replies Halted'
                    : 'Automation Paused — You Are Managing Replies Manually'}
                </span>
                {resumeRemainingLabel && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200">
                    <Timer className="w-3 h-3" />
                    Turns back on in {resumeRemainingLabel}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-0.5">
                Incoming WhatsApp messages are safely held in Messages &amp; Audit Logs with zero auto-replies sent until you resume or clear them.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {!isEmergencyStop && onPauseWithSchedule && (
              <>
                {TURN_ON_LATER_PRESETS.map((preset) => (
                  <button
                    key={preset.minutes}
                    type="button"
                    disabled={togglingPause}
                    onClick={async () => {
                      setTogglingPause(true);
                      try {
                        await onPauseWithSchedule(preset.minutes);
                      } finally {
                        setTogglingPause(false);
                      }
                    }}
                    className="btn-3d-outline px-2.5 py-1.5 rounded-lg text-[10px] font-bold cursor-pointer disabled:opacity-50"
                    title={`Auto-resume automation after ${preset.label}`}
                  >
                    Turn on in {preset.label}
                  </button>
                ))}
                {autoResumeAt && (
                  <button
                    type="button"
                    disabled={togglingPause}
                    onClick={async () => {
                      setTogglingPause(true);
                      try {
                        await onPauseWithSchedule(null);
                      } finally {
                        setTogglingPause(false);
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-[10px] font-semibold text-zinc-600 dark:text-zinc-300 hover:underline cursor-pointer"
                  >
                    Stay Manual
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              disabled={togglingPause}
              onClick={async () => {
                setTogglingPause(true);
                try {
                  if (isEmergencyStop) {
                    await onToggleEmergencyStop();
                  } else {
                    await onToggleAutoReply();
                  }
                } finally {
                  setTogglingPause(false);
                }
              }}
              className="btn-3d-green-sm px-3.5 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3 h-3 relative z-10" />
              <span className="relative z-10">
                {isEmergencyStop ? 'Clear Stop & Resume' : 'Resume Automation Now'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Top 4 KPI Bento Row (Donezo hero card + crisp obsidian-emerald dark mode) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Forest-to-Emerald Hero KPI Card */}
        <button
          type="button"
          onClick={() => onNavigateTab('messages')}
          className="text-left rounded-3xl glow-outline-forest surface-shine text-white p-5 sm:p-6 flex flex-col justify-between min-h-[146px] transition-transform hover:-translate-y-0.5 cursor-pointer group"
        >
          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-emerald-100">Total Queries</span>
            <span className="w-8 h-8 rounded-full bg-white text-[#063724] flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <ArrowUpRight className="w-4 h-4" />
            </span>
          </div>
          <div className="relative z-10 mt-4 flex items-end justify-between gap-2">
            <div className="font-mono tabular-nums text-4xl font-bold tracking-tight">
              {totalQueries}
            </div>
            {/* Signature mini dot-matrix accent inspired by dark obsidian reference */}
            <div className="grid grid-cols-4 gap-1 pb-1 opacity-80" aria-hidden="true">
              {Array.from({ length: 12 }).map((_, i) => (
                <span
                  key={i}
                  className={`w-1.5 h-1.5 rounded-full ${
                    i % 3 === 0 ? 'bg-emerald-300' : i % 2 === 0 ? 'bg-white/60' : 'bg-emerald-500/50'
                  }`}
                />
              ))}
            </div>
          </div>
          <div className="relative z-10 mt-2 text-[11px] text-emerald-200/90 flex items-center gap-1.5">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-300" />
            <span>{account.deviceLabel}</span>
          </div>
        </button>

        {/* Card 2: Received Messages */}
        <button
          type="button"
          onClick={() => onNavigateTab('messages')}
          className="text-left rounded-3xl glow-outline glow-card-hover p-5 sm:p-6 flex flex-col justify-between min-h-[146px] cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">Received Messages</span>
            <span className="w-8 h-8 rounded-full border border-emerald-950/15 dark:border-emerald-800/80 text-[#063724] dark:text-emerald-300 flex items-center justify-center group-hover:bg-emerald-50 dark:group-hover:bg-emerald-950/60 transition-colors">
              <ArrowUpRight className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-4 font-mono tabular-nums text-4xl font-bold text-[#063724] dark:text-white">
            {receivedCount}
          </div>
          <div className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            Inbound direct &amp; group logs
          </div>
        </button>

        {/* Card 3: Sent Replies */}
        <button
          type="button"
          onClick={() => onNavigateTab('messages')}
          className="text-left rounded-3xl glow-outline glow-card-hover p-5 sm:p-6 flex flex-col justify-between min-h-[146px] cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">Sent Replies</span>
            <span className="w-8 h-8 rounded-full border border-emerald-950/15 dark:border-emerald-800/80 text-[#063724] dark:text-emerald-300 flex items-center justify-center group-hover:bg-emerald-50 dark:group-hover:bg-emerald-950/60 transition-colors">
              <ArrowUpRight className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-4 font-mono tabular-nums text-4xl font-bold text-[#063724] dark:text-white">
            {sentCount}
          </div>
          <div className="mt-2 text-[11px] text-[#15803D] dark:text-emerald-400 font-medium">
            {account.managementMode === 'auto'
              ? 'Auto-reply mode active'
              : account.managementMode === 'human_review'
              ? 'Owner-approved replies'
              : 'Hybrid approval mode'}
          </div>
        </button>

        {/* Card 4: Held for Review */}
        <button
          type="button"
          onClick={() => onNavigateTab('messages')}
          className="text-left rounded-3xl glow-outline glow-card-hover p-5 sm:p-6 flex flex-col justify-between min-h-[146px] cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">Held for Review</span>
            <span className="w-8 h-8 rounded-full border border-emerald-950/15 dark:border-emerald-800/80 text-[#063724] dark:text-emerald-300 flex items-center justify-center group-hover:bg-emerald-50 dark:group-hover:bg-emerald-950/60 transition-colors">
              <ArrowUpRight className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-4 font-mono tabular-nums text-4xl font-bold text-[#063724] dark:text-white">
            {heldCount}
          </div>
          <div className="mt-2 text-[11px] text-amber-700 dark:text-amber-400 font-medium">
            {heldCount > 0 ? 'Waiting for your action' : 'Queue is clear'}
          </div>
        </button>
      </div>

      {/* Middle Analytics & Actions Row (3-column bento matching reference) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Capsule Bar Chart Analytics */}
        <div className="xl:col-span-5 rounded-3xl glow-outline p-5 sm:p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-5">
            <div>
              <h3 className="text-sm font-bold text-[#063724] dark:text-white flex items-center gap-2">
                <span>Message Analytics</span>
                {isRealtimeConnected && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#15803D] dark:text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Live
                  </span>
                )}
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                7-day query volume for {account.accountName}
              </p>
            </div>
            <span className="text-[10px] font-mono font-bold text-[#15803D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/70 px-2.5 py-1 rounded-full">
              {messages.length} total
            </span>
          </div>

          <svg width="0" height="0" className="absolute" aria-hidden="true">
            <defs>
              <pattern
                id="hatch-idle-light"
                width="8"
                height="8"
                patternTransform="rotate(45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(16, 87, 56, 0.22)" strokeWidth="2.5" />
              </pattern>
            </defs>
          </svg>

          <div className="grid grid-cols-7 gap-2 sm:gap-3 items-end h-[170px] pt-4">
            {weeklyBars.map((bar, idx) => (
              <div key={idx} className="flex flex-col items-center gap-2 h-full justify-end">
                {bar.count > 0 && (
                  <span className="text-[10px] font-mono font-bold text-[#15803D] dark:text-emerald-300">
                    {bar.count}
                  </span>
                )}
                <div
                  className={`w-full max-w-[38px] rounded-full transition-all overflow-hidden relative ${
                    bar.count === 0
                      ? 'border border-emerald-950/10 dark:border-emerald-800/40 bg-[repeating-linear-gradient(-45deg,transparent,transparent_5px,rgba(21,128,61,0.11)_5px,rgba(21,128,61,0.11)_8px)] dark:bg-[repeating-linear-gradient(-45deg,transparent,transparent_5px,rgba(74,222,128,0.12)_5px,rgba(74,222,128,0.12)_8px)]'
                      : bar.isToday
                      ? 'bg-gradient-to-b from-[#22c55e] to-[#063724] shadow-[0_8px_18px_-6px_rgba(22,163,74,0.55)]'
                      : 'bg-gradient-to-b from-[#34d399] to-[#15803d]'
                  }`}
                  style={{ height: `${bar.pct}%` }}
                  title={`${bar.count} messages`}
                />
                <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  {bar.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Account Controls & Quick Pair Card */}
        <div className="xl:col-span-3 rounded-3xl glow-outline p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#063724] dark:text-white">Agent Status</h3>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                  isEmergencyStop
                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                    : !isAutoReplyEnabled
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                    : 'bg-emerald-100 text-[#15803D] dark:bg-emerald-950/70 dark:text-emerald-300'
                }`}
              >
                {isEmergencyStop ? 'Stopped' : !isAutoReplyEnabled ? 'Paused' : 'Auto Active'}
              </span>
            </div>
            <div className="text-base font-bold text-[#063724] dark:text-emerald-100 leading-snug">
              {isEmergencyStop
                ? 'Emergency Stop Active'
                : !isAutoReplyEnabled
                ? 'Paused (Manual Replies)'
                : whatsappStatus === 'connected'
                ? 'Linked & Replying'
                : hasSavedSession
                ? 'Session Saved (Disconnected)'
                : 'Ready to Pair Phone'}
            </div>
            {resumeRemainingLabel && (
              <div className="text-[11px] font-mono font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
                <Timer className="w-3 h-3" />
                <span>Auto-resumes in {resumeRemainingLabel}</span>
              </div>
            )}
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
              {account.ownerDisplayName} · {account.phoneNumber || 'Phone not set yet'}
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1 text-[10px] font-semibold">
              <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200/80 dark:border-emerald-800/60 text-[#15803D] dark:text-emerald-300 capitalize">
                {account.permittedAccountsMode} contacts
              </span>
              <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200/80 dark:border-emerald-800/60 text-[#15803D] dark:text-emerald-300 capitalize">
                Groups: {account.groupMessagesMode}
              </span>
              {activeModelLabel && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('settings')}
                  className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200/80 dark:border-emerald-800/60 text-[#063724] dark:text-emerald-200 hover:border-emerald-500 transition-colors cursor-pointer inline-flex items-center gap-1"
                  title="Change AI reply provider & model"
                >
                  <Sparkles className="w-2.5 h-2.5 text-[#15803D] dark:text-emerald-400" />
                  <span>{activeModelLabel}</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2.5">
            {whatsappStatus !== 'connected' && hasSavedSession && onResumeSession ? (
              <button
                onClick={async () => {
                  setTogglingPause(true);
                  try {
                    await onResumeSession();
                  } finally {
                    setTogglingPause(false);
                  }
                }}
                disabled={togglingPause}
                className="btn-3d-green w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 relative z-10 ${togglingPause ? 'animate-spin' : ''}`} />
                <span className="relative z-10">Resume Saved WhatsApp Session</span>
              </button>
            ) : (
              <button
                onClick={() => onNavigateTab('connection')}
                className="btn-3d-green w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">
                  {whatsappStatus === 'connected' ? 'Manage Baileys Link' : 'Pair via WhatsApp QR'}
                </span>
              </button>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                disabled={togglingPause}
                onClick={async () => {
                  setTogglingPause(true);
                  try {
                    await onToggleAutoReply();
                  } finally {
                    setTogglingPause(false);
                  }
                }}
                className={`py-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  !isAutoReplyEnabled ? 'btn-3d-green-sm' : 'btn-3d-outline'
                }`}
              >
                {isAutoReplyEnabled ? (
                  <>
                    <Pause className="w-3 h-3" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3 relative z-10" />
                    <span className="relative z-10">Resume</span>
                  </>
                )}
              </button>
              <button
                disabled={togglingPause}
                onClick={async () => {
                  setTogglingPause(true);
                  try {
                    await onToggleEmergencyStop();
                  } finally {
                    setTogglingPause(false);
                  }
                }}
                className={`py-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  isEmergencyStop ? 'btn-3d-rose' : 'btn-3d-outline'
                }`}
              >
                <ShieldAlert className="w-3 h-3" />
                <span>{isEmergencyStop ? 'Clear Stop' : 'Stop'}</span>
              </button>
            </div>

            {/* Quick Turn-On-Later Pause Presets */}
            {onPauseWithSchedule && isAutoReplyEnabled && (
              <div className="flex items-center justify-between gap-1 pt-0.5 text-[10px]">
                <span className="text-zinc-500 dark:text-zinc-400 font-medium">Pause for:</span>
                <div className="flex items-center gap-1">
                  {TURN_ON_LATER_PRESETS.map((preset) => (
                    <button
                      key={preset.minutes}
                      type="button"
                      disabled={togglingPause}
                      onClick={async () => {
                        setTogglingPause(true);
                        try {
                          await onPauseWithSchedule(preset.minutes);
                        } finally {
                          setTogglingPause(false);
                        }
                      }}
                      className="px-2 py-0.5 rounded-md bg-emerald-50/80 dark:bg-[#0D1A13] border border-emerald-950/12 dark:border-emerald-900/60 text-[#063724] dark:text-emerald-300 font-bold hover:border-emerald-500 cursor-pointer disabled:opacity-50"
                      title={`Pause automation and turn back on after ${preset.label}`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Agent Policy & Contact Rules List */}
        <div className="xl:col-span-4 rounded-3xl glow-outline p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-bold text-[#063724] dark:text-white">
              Rules &amp; Custom Prompts
            </h3>
            <button
              onClick={() => onNavigateTab('permissions')}
              className="btn-3d-outline !px-2.5 !py-1 !text-[11px] rounded-lg font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Manage</span>
            </button>
          </div>

          <div className="space-y-2.5 flex-1">
            {contactRules.length > 0 ? (
              contactRules.slice(0, 4).map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-emerald-50/45 dark:bg-[#0D1A13] border border-emerald-950/8 dark:border-emerald-900/50"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#063724] dark:text-white truncate">
                      {rule.contactName}
                    </div>
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                      {rule.customInstruction || rule.contactPhone || 'Default account rule'}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-[10px] font-bold capitalize px-2 py-0.5 rounded-md ${
                      rule.permission === 'permit'
                        ? 'bg-emerald-100 text-[#15803D] dark:bg-emerald-950/80 dark:text-emerald-300'
                        : rule.permission === 'hold'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300'
                        : 'bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300'
                    }`}
                  >
                    {rule.permission}
                  </span>
                </div>
              ))
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-4 rounded-2xl border border-dashed border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/25 dark:bg-[#0A140F]">
                <Users className="w-5 h-5 text-[#15803D]/70 dark:text-emerald-400/70 mb-1.5" />
                <p className="text-xs font-semibold text-[#063724] dark:text-white">
                  No per-contact instructions yet
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Add personalized prompts for specific contacts or groups.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Bento Row: Recent Queries / Held Queue + Semi-Arc Gauge + Dark Emerald Plan Card */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Recent Queries & Held Queue */}
        <div className="xl:col-span-5 rounded-3xl glow-outline p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-[#063724] dark:text-white">
                Recent Queries &amp; Held Queue
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Latest received, sent, and pending approvals
              </p>
            </div>
            <button
              onClick={() => onNavigateTab('messages')}
              className="text-[11px] font-bold text-[#15803D] dark:text-emerald-400 hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>

          <div className="space-y-2.5 flex-1">
            {heldMessages.length > 0 &&
              heldMessages.slice(0, 3).map((msg) => {
                const meta = getHoldCategoryMeta(msg.reason, msg.holdCategory);
                return (
                  <div
                    key={msg.id}
                    className={`p-3 rounded-2xl border space-y-2 ${
                      meta.category === 'emergency'
                        ? 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800/70'
                        : 'bg-amber-50/75 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-[#063724] dark:text-amber-200 truncate">
                          {msg.senderName}
                        </span>
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {onClearHeld && (
                          <button
                            onClick={() => void onClearHeld(msg)}
                            className="px-2 py-1 rounded-lg border border-zinc-300 dark:border-emerald-800 bg-white dark:bg-[#0D1A13] text-[10px] font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 cursor-pointer inline-flex items-center gap-1"
                            title="Clear hold so normal chat can resume"
                          >
                            <CheckCircle2 className="w-3 h-3 text-[#15803D] dark:text-emerald-400" />
                            <span>Clear</span>
                          </button>
                        )}
                        <button
                          onClick={() => void onApproveHeld(msg)}
                          className="p-1.5 rounded-lg bg-[#15803D] text-white hover:bg-[#166534] cursor-pointer"
                          title="Approve & send reply"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => void onRejectHeld(msg)}
                          className="p-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                          title="Reject held inquiry"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] text-amber-950/85 dark:text-amber-100/85 whitespace-pre-wrap line-clamp-3">
                      {msg.body}
                    </p>
                  </div>
                );
              })}

            {recentMessages.length > 0 ? (
              recentMessages.slice(0, heldMessages.length > 0 ? 3 : 5).map((msg) => (
                <div
                  key={msg.id}
                  className="flex items-start justify-between gap-3 p-2.5 rounded-xl bg-emerald-50/35 dark:bg-[#0D1A13] border border-emerald-950/8 dark:border-emerald-900/50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#063724] dark:text-white truncate">
                        {msg.senderName}
                      </span>
                      <span className="text-[10px] text-zinc-400 shrink-0">
                        {formatRelativeTime(msg.createdAt)}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate mt-0.5">
                      {msg.body}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-[10px] font-bold capitalize px-2 py-0.5 rounded-md ${
                      msg.direction === 'sent'
                        ? 'bg-emerald-100 text-[#15803D] dark:bg-emerald-950/80 dark:text-emerald-300'
                        : msg.direction === 'held'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300'
                        : 'bg-sky-100 text-sky-800 dark:bg-sky-950/80 dark:text-sky-300'
                    }`}
                  >
                    {msg.direction}
                  </span>
                </div>
              ))
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6 rounded-2xl border border-dashed border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/20 dark:bg-[#0A140F]">
                <MessageSquare className="w-6 h-6 text-[#15803D]/70 dark:text-emerald-400/70 mb-2" />
                <p className="text-xs font-bold text-[#063724] dark:text-white">
                  No queries recorded yet
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 max-w-xs">
                  Pair your WhatsApp phone via Baileys QR or log real entries inside the Messages tab.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Semi-Circular Arc Automation Efficiency Gauge */}
        <div className="xl:col-span-4 rounded-3xl glow-outline p-5 sm:p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#063724] dark:text-white">
              Reply Efficiency
            </h3>
            <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
              {logs.length} logs
            </span>
          </div>

          <div className="relative flex items-center justify-center py-3">
            <svg viewBox="0 0 200 116" className="w-full max-w-[230px] overflow-visible">
              <defs>
                <linearGradient id="emeraldArcGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#16a34a" />
                  <stop offset="100%" stopColor="#4ade80" />
                </linearGradient>
              </defs>
              {/* Background Track */}
              <path
                d="M 26 100 A 74 74 0 0 1 174 100"
                fill="none"
                stroke="currentColor"
                strokeWidth="18"
                strokeLinecap="round"
                className="text-emerald-950/10 dark:text-emerald-500/15"
              />
              {/* Received Segment */}
              {receivedArc > 0 && (
                <path
                  d="M 26 100 A 74 74 0 0 1 174 100"
                  fill="none"
                  stroke="#0b4a32"
                  strokeWidth="18"
                  strokeLinecap="round"
                  strokeDasharray={`${receivedArc + sentArc} ${arcTotal}`}
                />
              )}
              {/* Sent Segment */}
              {sentArc > 0 && (
                <path
                  d="M 26 100 A 74 74 0 0 1 174 100"
                  fill="none"
                  stroke="url(#emeraldArcGrad)"
                  strokeWidth="18"
                  strokeLinecap="round"
                  strokeDasharray={`${sentArc} ${arcTotal}`}
                />
              )}
            </svg>
            <div className="absolute bottom-2 inset-x-0 text-center">
              <div className="font-mono tabular-nums text-4xl font-bold text-[#063724] dark:text-white leading-none">
                {responseRate}%
              </div>
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mt-1">
                Approval &amp; Reply Rate
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-zinc-600 dark:text-zinc-300 pt-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#16a34a]" />
              Sent ({sentCount})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#0b4a32]" />
              Received ({receivedCount})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-zinc-300 dark:bg-zinc-600" />
              Held ({heldCount})
            </span>
          </div>
        </div>

        {/* Dark Obsidian-Emerald Plan & Multi-Device Feature Card */}
        <div className="xl:col-span-3 rounded-3xl glow-outline-forest surface-shine text-white p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="relative z-10 space-y-2">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Free Plan Active</span>
            </div>
            <div className="font-mono text-2xl font-bold shimmer-text-on-dark leading-tight">
              Unlimited Accounts
            </div>
            <p className="text-[11px] text-emerald-100/80 leading-relaxed">
              Create separate VibeAgent dashboards for every personal phone, team device, or workflow with zero account cap.
            </p>
          </div>

          <div className="relative z-10 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-emerald-200 border-t border-white/12 pt-3">
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5" />
                {account.deviceLabel}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {account.cooldownSeconds}s
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={onOpenCreateNew}
                className="btn-3d-mint py-2 px-3 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span className="relative z-10">New Agent</span>
              </button>
              <button
                onClick={onOpenEdit}
                className="py-2 px-3 rounded-xl text-[11px] font-bold bg-white/10 hover:bg-white/20 border border-white/20 text-white flex items-center justify-center gap-1 cursor-pointer transition-colors"
              >
                <Send className="w-3 h-3" />
                <span>Edit Rules</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Save Notes Website Preview & Quick Save Card */}
      <div className="rounded-3xl glow-outline p-5 sm:p-6 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#063724] dark:text-white flex items-center gap-2">
              <NotebookPen className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
              <span>Saved Notes ({notes.length})</span>
            </h3>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Notes saved via WhatsApp (<span className="font-mono">Save notes:</span> / <span className="font-mono">#SaveNote</span>) or added here on your account.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('workflows')}
            className="text-[11px] font-bold text-[#15803D] dark:text-emerald-400 hover:underline cursor-pointer"
          >
            Manage all notes &amp; homework
          </button>
        </div>

        {onQuickSaveNote && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!quickNoteText.trim()) return;
              setSavingQuickNote(true);
              try {
                await onQuickSaveNote({
                  title: quickNoteText.trim().slice(0, 60),
                  content: quickNoteText.trim(),
                });
                setQuickNoteText('');
              } finally {
                setSavingQuickNote(false);
              }
            }}
            className="flex flex-col sm:flex-row gap-2 text-xs"
          >
            <input
              type="text"
              value={quickNoteText}
              onChange={(e) => setQuickNoteText(e.target.value)}
              placeholder="Quick save note to your account (shown on website)..."
              className="flex-1 px-3.5 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
            />
            <button
              type="submit"
              disabled={savingQuickNote || !quickNoteText.trim()}
              className="btn-3d-green-sm px-4 py-2 rounded-xl font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">{savingQuickNote ? 'Saving...' : 'Save Note'}</span>
            </button>
          </form>
        )}

        {notes.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {notes.slice(0, 3).map((note) => (
              <div
                key={note.id}
                className="p-3 rounded-2xl bg-emerald-50/45 dark:bg-[#0D1A13] border border-emerald-950/10 dark:border-emerald-900/50 space-y-1"
              >
                <div className="text-xs font-bold text-[#063724] dark:text-white truncate">
                  {note.title}
                </div>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-300 line-clamp-2 whitespace-pre-wrap">
                  {note.content}
                </p>
                <div className="text-[10px] text-zinc-400">
                  {note.source === 'whatsapp' ? `WhatsApp · ${note.sourceName}` : 'Website Note'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function denomSafe(n: number): boolean {
  return n > 0;
}

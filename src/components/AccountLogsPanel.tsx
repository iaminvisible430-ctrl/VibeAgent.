import React, { useState } from 'react';
import { Check, CheckCircle2, FileText, Search, ShieldAlert, X } from 'lucide-react';
import {
  formatRelativeTime,
  getHoldCategoryMeta,
  type AccountLog,
  type AccountMessage,
  type LogLevel,
  type VibeAccount,
} from '../lib/types.ts';
import { LogsViewer } from './LogsViewer.tsx';

interface AccountLogsPanelProps {
  account: VibeAccount;
  logs: AccountLog[];
  messages?: AccountMessage[];
  onApproveHeld?: (msg: AccountMessage) => Promise<void>;
  onRejectHeld?: (msg: AccountMessage) => Promise<void>;
  onClearHeld?: (msg: AccountMessage) => Promise<void>;
}

export function AccountLogsPanel({
  account,
  logs,
  messages = [],
  onApproveHeld,
  onRejectHeld,
  onClearHeld,
}: AccountLogsPanelProps) {
  const [source, setSource] = useState<'account' | 'baileys'>('account');
  const [levelFilter, setLevelFilter] = useState<'all' | LogLevel>('all');
  const [query, setQuery] = useState('');

  const heldPending = messages.filter((m) => m.direction === 'held' && m.status === 'held');

  const filtered = logs.filter((l) => {
    if (levelFilter !== 'all' && l.level !== levelFilter) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      return (
        l.message.toLowerCase().includes(q) ||
        l.category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setSource('account')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
              source === 'account' ? 'btn-3d-green-sm' : 'btn-3d-outline'
            }`}
          >
            <span className="relative z-10">
              Account Activity ({logs.length}{heldPending.length > 0 ? ` · ${heldPending.length} held` : ''})
            </span>
          </button>
          <button
            onClick={() => setSource('baileys')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
              source === 'baileys' ? 'btn-3d-green-sm' : 'btn-3d-outline'
            }`}
          >
            <span className="relative z-10">Baileys Socket Logs</span>
          </button>
        </div>
      </div>

      {source === 'baileys' ? (
        <LogsViewer />
      ) : (
        <div className="space-y-4">
          {heldPending.length > 0 && (
            <div className="glow-outline rounded-3xl p-5 sm:p-6 space-y-3 border-amber-300/70 dark:border-amber-800/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#063724] dark:text-white flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>Held Conversations Log ({heldPending.length})</span>
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Requests for money, items, or emergency help are held automatically until you clear or reply.
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {heldPending.map((msg) => {
                  const meta = getHoldCategoryMeta(msg.reason, msg.holdCategory);
                  return (
                    <div
                      key={msg.id}
                      className={`p-3.5 rounded-2xl border space-y-2 ${
                        meta.category === 'emergency'
                          ? 'bg-rose-50/75 dark:bg-rose-950/25 border-rose-300 dark:border-rose-800/70'
                          : 'bg-amber-50/75 dark:bg-amber-950/25 border-amber-200 dark:border-amber-800/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-bold text-[#063724] dark:text-white truncate">
                            {msg.senderName}
                          </span>
                          {msg.senderPhone && (
                            <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                              {msg.senderPhone}
                            </span>
                          )}
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                          {formatRelativeTime(msg.updatedAt || msg.createdAt)}
                        </span>
                      </div>

                      <p className="text-xs text-zinc-800 dark:text-zinc-100 whitespace-pre-wrap leading-relaxed">
                        {msg.body}
                      </p>

                      {msg.reason && (
                        <div className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                          {msg.reason}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        {onClearHeld && (
                          <button
                            onClick={() => void onClearHeld(msg)}
                            className="btn-3d-outline px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Clear Hold</span>
                          </button>
                        )}
                        {onRejectHeld && (
                          <button
                            onClick={() => void onRejectHeld(msg)}
                            className="btn-3d-rose px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                            <span>Reject</span>
                          </button>
                        )}
                        {onApproveHeld && (
                          <button
                            onClick={() => void onApproveHeld(msg)}
                            className="btn-3d-green-sm px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3 h-3 relative z-10" />
                            <span className="relative z-10">Approve &amp; Send</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="glow-outline rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#063724] dark:text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
                  <span>Audit Logs — {account.accountName}</span>
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Chronological history of permission changes, held messages, and account events.
                </p>
              </div>
              <div className="relative min-w-[200px] max-w-xs w-full sm:w-auto">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter logs..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-200 dark:border-emerald-900/60"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(['all', 'info', 'warn', 'security', 'error'] as const).map((lvl) => (
                <button
                  key={lvl}
                  onClick={() => setLevelFilter(lvl)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold capitalize cursor-pointer ${
                    levelFilter === lvl
                      ? 'bg-[#15803D] text-white'
                      : 'bg-emerald-50 dark:bg-[#0D1A13] text-zinc-600 dark:text-zinc-300 border border-emerald-950/10 dark:border-emerald-900/60'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              {filtered.length === 0 ? (
                <div className="text-center py-8 text-xs text-zinc-500 dark:text-zinc-400">
                  No matching log entries yet.
                </div>
              ) : (
                filtered.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-start justify-between gap-3 p-3 rounded-xl bg-emerald-50/35 dark:bg-[#0C1913] border border-emerald-950/8 dark:border-emerald-900/50 text-xs"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {entry.level === 'security' || entry.level === 'warn' ? (
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                      ) : (
                        <span
                          className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                            entry.level === 'error'
                              ? 'bg-rose-500'
                              : 'bg-[#16a34a]'
                          }`}
                        />
                      )}
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] uppercase font-bold text-[#15803D] dark:text-emerald-400 mr-2">
                          {entry.category}
                        </span>
                        <span className="text-zinc-800 dark:text-zinc-200 break-words">
                          {entry.message}
                        </span>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                      {formatRelativeTime(entry.createdAt)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

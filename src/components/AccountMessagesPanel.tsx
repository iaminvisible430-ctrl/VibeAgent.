import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  MessageSquare,
  Plus,
  Search,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  formatRelativeTime,
  getHoldCategoryMeta,
  type AccountMessage,
  type MessageDirection,
  type VibeAccount,
} from '../lib/types.ts';

interface AccountMessagesPanelProps {
  account: VibeAccount;
  messages: AccountMessage[];
  onAddMessage: (input: {
    direction: MessageDirection;
    senderName: string;
    senderPhone: string;
    chatType: 'direct' | 'group';
    groupName?: string;
    body: string;
    suggestedReply?: string;
    reason?: string;
  }) => Promise<void>;
  onApproveHeld: (msg: AccountMessage, editedReply?: string) => Promise<void>;
  onRejectHeld: (msg: AccountMessage) => Promise<void>;
  onClearHeld?: (msg: AccountMessage) => Promise<void>;
}

export function AccountMessagesPanel({
  account,
  messages,
  onAddMessage,
  onApproveHeld,
  onRejectHeld,
  onClearHeld,
}: AccountMessagesPanelProps) {
  const [filter, setFilter] = useState<'all' | MessageDirection>('all');
  const [search, setSearch] = useState('');
  const [showComposer, setShowComposer] = useState(false);

  const [direction, setDirection] = useState<MessageDirection>('received');
  const [chatType, setChatType] = useState<'direct' | 'group'>('direct');
  const [senderName, setSenderName] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [groupName, setGroupName] = useState('');
  const [body, setBody] = useState('');
  const [suggestedReply, setSuggestedReply] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState('');

  const filtered = messages.filter((m) => {
    if (filter !== 'all' && m.direction !== filter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        m.senderName.toLowerCase().includes(q) ||
        m.body.toLowerCase().includes(q) ||
        m.suggestedReply.toLowerCase().includes(q) ||
        m.groupName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() || !senderName.trim()) return;
    setSaving(true);
    try {
      await onAddMessage({
        direction,
        senderName: senderName.trim(),
        senderPhone: senderPhone.trim(),
        chatType,
        groupName: chatType === 'group' ? groupName.trim() : '',
        body: body.trim(),
        suggestedReply: suggestedReply.trim(),
        reason: reason.trim(),
      });
      setSenderName('');
      setSenderPhone('');
      setGroupName('');
      setBody('');
      setSuggestedReply('');
      setReason('');
      setShowComposer(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="glow-outline rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#063724] dark:text-white">
              Messages &amp; Held Queue — {account.accountName}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Track received queries, sent replies, and held drafts awaiting your review.
            </p>
          </div>
          <button
            onClick={() => setShowComposer((prev) => !prev)}
            className="btn-3d-green-sm px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 relative z-10" />
            <span className="relative z-10">Log Entry</span>
          </button>
        </div>

        {/* Inline Entry Composer */}
        {showComposer && (
          <form
            onSubmit={handleCreate}
            className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/45 dark:bg-[#0C1913] space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-semibold text-zinc-700 dark:text-zinc-300">Bucket</span>
                <select
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as MessageDirection)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
                >
                  <option value="received">Received</option>
                  <option value="sent">Sent</option>
                  <option value="held">Held for Review</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-zinc-700 dark:text-zinc-300">Chat Type</span>
                <select
                  value={chatType}
                  onChange={(e) => setChatType(e.target.value as 'direct' | 'group')}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
                >
                  <option value="direct">Direct Message</option>
                  <option value="group">Group Chat</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-zinc-700 dark:text-zinc-300">Sender Name *</span>
                <input
                  required
                  type="text"
                  maxLength={80}
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder="Contact name"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-zinc-700 dark:text-zinc-300">Phone / JID</span>
                <input
                  type="text"
                  maxLength={32}
                  value={senderPhone}
                  onChange={(e) => setSenderPhone(e.target.value)}
                  placeholder="+880..."
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
                />
              </label>
            </div>
            {chatType === 'group' && (
              <input
                type="text"
                maxLength={80}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Group name"
                className="w-full text-xs px-3 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
              />
            )}
            <textarea
              required
              rows={2}
              maxLength={2000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Message content..."
              className="w-full text-xs px-3 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60 resize-none"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                maxLength={2000}
                value={suggestedReply}
                onChange={(e) => setSuggestedReply(e.target.value)}
                placeholder="Reply text or held draft (optional)"
                className="w-full text-xs px-3 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
              />
              <input
                type="text"
                maxLength={240}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason / tag (optional)"
                className="w-full text-xs px-3 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowComposer(false)}
                className="btn-3d-outline px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-3d-green-sm px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <span className="relative z-10 flex items-center gap-1.5">
                  <Send className="w-3 h-3" />
                  {saving ? 'Saving...' : 'Save Entry'}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* Filter Chips & Search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(['all', 'received', 'sent', 'held'] as const).map((k) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold capitalize cursor-pointer whitespace-nowrap ${
                  filter === k ? 'btn-3d-green-sm' : 'btn-3d-outline'
                }`}
              >
                <span className="relative z-10">{k}</span>
              </button>
            ))}
          </div>
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search sender, text, group..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-200 dark:border-emerald-900/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/35"
            />
          </div>
        </div>

        {/* Message List */}
        <div className="space-y-3">
          {filtered.length === 0 ? (
            <div className="p-10 text-center rounded-2xl border border-dashed border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/20 dark:bg-[#0A140F]">
              <MessageSquare className="w-7 h-7 mx-auto text-[#15803D]/60 dark:text-emerald-400/60 mb-2" />
              <div className="text-sm font-bold text-[#063724] dark:text-white">
                No {filter === 'all' ? '' : `${filter} `}messages found
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                Real WhatsApp activity synced to this account will appear here.
              </p>
            </div>
          ) : (
            filtered.map((msg) => {
              const isHeldPending = msg.direction === 'held' && msg.status === 'held';
              const isEditing = editingDraftId === msg.id;
              return (
                <div
                  key={msg.id}
                  className={`rounded-2xl p-4 border space-y-2.5 ${
                    isHeldPending
                      ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/60'
                      : 'bg-emerald-50/30 dark:bg-[#0C1913] border-emerald-950/10 dark:border-emerald-900/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-bold text-[#063724] dark:text-white truncate">
                        {msg.senderName}
                      </span>
                      {msg.senderPhone && (
                        <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                          {msg.senderPhone}
                        </span>
                      )}
                      {msg.chatType === 'group' && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-100/80 dark:bg-emerald-950 text-[#15803D] dark:text-emerald-300">
                          Group{msg.groupName ? `: ${msg.groupName}` : ''}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[10px]">
                      {msg.direction === 'held' && (
                        <span
                          className={`font-bold px-2 py-0.5 rounded-md ${
                            getHoldCategoryMeta(msg.reason, msg.holdCategory).badgeClass
                          }`}
                        >
                          {getHoldCategoryMeta(msg.reason, msg.holdCategory).label}
                        </span>
                      )}
                      <span
                        className={`font-bold capitalize px-2 py-0.5 rounded-md ${
                          msg.direction === 'sent'
                            ? 'bg-emerald-100 text-[#15803D] dark:bg-emerald-950 dark:text-emerald-300'
                            : msg.direction === 'held'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                            : 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                        }`}
                      >
                        {msg.direction} · {msg.status}
                      </span>
                      <span className="text-zinc-400">{formatRelativeTime(msg.createdAt)}</span>
                    </div>
                  </div>

                  <p className="text-xs text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                    {msg.body}
                  </p>

                  {msg.reason && (
                    <div className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                      <ShieldAlert className="w-3 h-3" />
                      <span>{msg.reason}</span>
                    </div>
                  )}

                  {(msg.suggestedReply || isEditing) && (
                    <div className="rounded-xl p-3 bg-white dark:bg-[#09120E] border border-emerald-200/70 dark:border-emerald-900/60 space-y-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#15803D] dark:text-emerald-400">
                        {msg.direction === 'held' ? 'Draft Reply' : 'Agent Reply'}
                      </div>
                      {isEditing ? (
                        <textarea
                          rows={2}
                          value={draftText}
                          onChange={(e) => setDraftText(e.target.value)}
                          className="w-full text-xs p-2 rounded-lg bg-emerald-50/40 dark:bg-[#0D1A13] border border-emerald-300 dark:border-emerald-800 resize-none"
                        />
                      ) : (
                        <p className="text-xs text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap">
                          {msg.suggestedReply}
                        </p>
                      )}
                    </div>
                  )}

                  {isHeldPending && (
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      {!isEditing ? (
                        <button
                          onClick={() => {
                            setEditingDraftId(msg.id);
                            setDraftText(msg.suggestedReply);
                          }}
                          className="btn-3d-outline px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer"
                        >
                          Edit Draft
                        </button>
                      ) : (
                        <button
                          onClick={() => setEditingDraftId(null)}
                          className="px-3 py-1.5 text-[11px] text-zinc-500 cursor-pointer"
                        >
                          Cancel Edit
                        </button>
                      )}
                      {onClearHeld && (
                        <button
                          onClick={() => void onClearHeld(msg)}
                          className="btn-3d-outline px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          title="Clear hold and archive to audit log"
                        >
                          <CheckCircle2 className="w-3 h-3 text-[#15803D] dark:text-emerald-400" />
                          <span>Clear Hold</span>
                        </button>
                      )}
                      <button
                        onClick={() => void onRejectHeld(msg)}
                        className="btn-3d-rose px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        <span>Reject</span>
                      </button>
                      <button
                        onClick={async () => {
                          await onApproveHeld(msg, isEditing ? draftText : undefined);
                          setEditingDraftId(null);
                        }}
                        className="btn-3d-green-sm px-3.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3 h-3 relative z-10" />
                        <span className="relative z-10">Approve &amp; Mark Sent</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Send,
  Edit3,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import { redactPhone } from '../security/redactor.js';

interface ReviewItem {
  id: string;
  contactJid: string;
  contactPhone: string;
  senderName: string;
  incomingText: string;
  suggestedReply: string;
  timestamp: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
}

export function ReviewQueue() {
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [customText, setCustomText] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const fetchQueue = async () => {
    try {
      const res = await fetch('/api/review-queue');
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
      }
    } catch {
      // Ignored
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchQueue();
    const interval = setInterval(fetchQueue, 5000);
    return () => clearInterval(interval);
  }, []);

  const handleAction = async (id: string, action: 'approve' | 'reject' | 'send_custom') => {
    try {
      const res = await fetch(`/api/review-queue/${id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          customText: action === 'send_custom' ? customText : undefined,
        }),
      });
      if (res.ok) {
        setEditingId(null);
        await fetchQueue();
      }
    } catch {
      // Handled
    }
  };

  const pendingItems = items.filter((i) => i.status === 'pending');

  return (
    <div className="glow-outline surface-shine rounded-3xl p-6">
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-emerald-950/10 dark:border-emerald-900/40">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-100 via-white to-emerald-50 dark:from-amber-900/50 dark:via-[#1b1a11] dark:to-emerald-950 border border-amber-200/90 dark:border-amber-700/60 shadow-[0_6px_14px_-8px_rgba(217,119,6,0.4)] flex items-center justify-center text-amber-600 dark:text-amber-300 shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-zinc-950 dark:text-white">
              Human Review &amp;{' '}
              <span className="font-serif-accent shimmer-text-emerald font-normal">
                Escalation
              </span>{' '}
              Queue
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Incoming messages matching sensitive keywords or flagged contacts paused for owner authorization.
            </p>
          </div>
        </div>

        <span
          className={`text-xs font-bold px-3 py-1.5 rounded-xl border ${
            pendingItems.length > 0
              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300/80 dark:border-amber-800/70 text-amber-800 dark:text-amber-300'
              : 'bg-emerald-50/70 dark:bg-emerald-950/50 border-emerald-200/90 dark:border-emerald-800/60 text-[#15803D] dark:text-emerald-300'
          }`}
        >
          {pendingItems.length} Pending
        </span>
      </div>

      <div className="relative z-10 mt-5 space-y-4">
        {pendingItems.length === 0 ? (
          <div className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400 bg-emerald-50/30 dark:bg-[#0B120E]/70 border border-dashed border-emerald-950/15 dark:border-emerald-900/60 rounded-2xl">
            {isLoading ? 'Checking queue...' : 'No pending messages requiring human authorization. All quiet!'}
          </div>
        ) : (
          pendingItems.map((item) => (
            <div
              key={item.id}
              className="glow-card-hover p-5 rounded-2xl border border-amber-200/90 dark:border-amber-800/60 bg-gradient-to-br from-amber-50/50 via-white to-emerald-50/20 dark:from-amber-950/25 dark:via-[#111914] dark:to-[#0B120E] space-y-3.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm text-zinc-950 dark:text-white">{item.senderName}</span>
                  <span className="text-zinc-500 dark:text-zinc-400 font-mono text-[11px]">{redactPhone(item.contactPhone)}</span>
                </div>
                <div className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold bg-amber-100/80 dark:bg-amber-900/45 border border-amber-300/70 dark:border-amber-800/70 px-2.5 py-1 rounded-lg">
                  {item.reason}
                </div>
              </div>

              {/* Received Message */}
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-500 dark:text-zinc-400 mb-1.5">
                  Received Message
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-[#0B120E] border border-emerald-950/10 dark:border-emerald-900/50 text-zinc-800 dark:text-zinc-200 leading-relaxed">
                  {item.incomingText}
                </div>
              </div>

              {/* Draft / Suggested Reply */}
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-500 dark:text-zinc-400 mb-1.5">
                  {editingId === item.id ? 'Edit Outgoing Reply' : 'Suggested Draft Reply'}
                </div>
                {editingId === item.id ? (
                  <textarea
                    rows={3}
                    value={customText}
                    onChange={(e) => setCustomText(e.target.value)}
                    className="w-full text-xs p-3 rounded-xl bg-white dark:bg-[#0B120E] border border-[#15803D] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                ) : (
                  <div className="p-3 rounded-xl bg-emerald-50/40 dark:bg-[#0B120E]/80 border border-emerald-950/10 dark:border-emerald-900/50 text-zinc-700 dark:text-zinc-300 italic leading-relaxed">
                    {item.suggestedReply}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                <button
                  onClick={() => handleAction(item.id, 'reject')}
                  className="btn-3d-outline !text-rose-700 dark:!text-rose-300 flex items-center gap-1.5"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Reject &amp; Ignore</span>
                </button>

                {editingId === item.id ? (
                  <>
                    <button
                      onClick={() => setEditingId(null)}
                      className="btn-3d-outline !px-3 !py-1.5 text-xs"
                    >
                      Cancel Edit
                    </button>
                    <button
                      onClick={() => handleAction(item.id, 'send_custom')}
                      className="btn-3d-green-sm flex items-center gap-1.5"
                    >
                      <span className="relative z-10 flex items-center gap-1.5">
                        <Send className="w-3.5 h-3.5" />
                        <span>Send Custom Reply</span>
                      </span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => {
                        setEditingId(item.id);
                        setCustomText(item.suggestedReply);
                      }}
                      className="btn-3d-outline flex items-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit Reply</span>
                    </button>
                    <button
                      onClick={() => handleAction(item.id, 'approve')}
                      className="btn-3d-green-sm flex items-center gap-1.5"
                    >
                      <span className="relative z-10 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve &amp; Send</span>
                      </span>
                    </button>
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { Users, Hash, AtSign, RefreshCcw, CheckCircle2, ShieldAlert } from 'lucide-react';

export function GroupChatManagementCard() {
  const [config, setConfig] = useState<any>(null);
  const [introducedGroups, setIntroducedGroups] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [disabledGroups, setDisabledGroups] = useState<string[]>([]);

  const fetchGroups = async () => {
    try {
      const res = await fetch('/api/groups');
      if (res.ok) {
        const data = await res.json();
        setConfig(data.config);
        setIntroducedGroups(data.introducedGroups || []);
        setDisabledGroups(data.disabledGroups || []);
      }
    } catch {
      // Ignored
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchGroups();
  }, []);

  const handleToggleGroupGlobal = async () => {
    try {
      const res = await fetch('/api/groups/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !config?.enabled }),
      });
      if (res.ok) {
        const data = await res.json();
        setConfig(data.config);
      }
    } catch {
      // Ignored
    }
  };

  const handleResetIntro = async () => {
    try {
      await fetch('/api/groups/reset-intro', { method: 'POST' });
      await fetchGroups();
    } catch {
      // Ignored
    }
  };

  return (
    <div className="glow-outline surface-shine rounded-3xl p-6 space-y-6">
      {/* Header */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-emerald-950/10 dark:border-emerald-900/40">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-100 via-white to-emerald-50 dark:from-emerald-900/70 dark:via-[#11241a] dark:to-emerald-950 border border-emerald-200/90 dark:border-emerald-700/60 shadow-[0_6px_14px_-8px_rgba(21,128,61,0.45)] flex items-center justify-center text-[#15803D] dark:text-emerald-300 shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-zinc-950 dark:text-white">
              Group Chat{' '}
              <span className="font-serif-accent shimmer-text-emerald font-normal">
                Agent
              </span>{' '}
              Management
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Turn Group Chat Agent ON or OFF globally or individually. Participate via triggers (
              <code className="font-mono font-semibold text-[#15803D] dark:text-emerald-300">#Mahmud</code>,{' '}
              <code className="font-mono font-semibold text-[#15803D] dark:text-emerald-300">#Nil</code>, direct mentions, replies).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 text-xs">
          {/* Main Global Group Chat Agent ON/OFF Button */}
          <button
            onClick={handleToggleGroupGlobal}
            className={
              config?.enabled
                ? 'btn-3d-green-sm flex items-center gap-2'
                : 'btn-3d-outline flex items-center gap-2'
            }
            title="Toggle Group Chat Agent ON/OFF globally"
          >
            <span className="relative z-10 flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  config?.enabled ? 'bg-emerald-200 shadow-[0_0_8px_rgba(187,247,208,0.9)]' : 'bg-zinc-400'
                }`}
              />
              <span>Group Chat Agent: {config?.enabled ? 'ENABLED (ON)' : 'DISABLED (OFF)'}</span>
            </span>
          </button>
        </div>
      </div>

      {/* Grid Settings */}
      <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        {/* Trigger Hashtags */}
        <div className="glow-card-hover p-4 rounded-2xl bg-emerald-50/35 dark:bg-[#0B120E]/80 border border-emerald-950/10 dark:border-emerald-900/50 space-y-2.5">
          <div className="font-bold text-zinc-900 dark:text-white uppercase tracking-[0.12em] text-[10px] flex items-center justify-between">
            <span>Trigger Hashtags</span>
            <Hash className="w-3.5 h-3.5 text-[#15803D] dark:text-emerald-400" />
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {(config?.supported_hashtags || ['#Mahmud', '#Nil']).map((ht: string, idx: number) => (
              <span
                key={idx}
                className="font-mono font-semibold text-[#15803D] dark:text-emerald-300 bg-gradient-to-r from-emerald-100/90 via-white to-emerald-50 dark:from-emerald-950/90 dark:via-[#11261a] dark:to-emerald-950/80 px-2.5 py-1 rounded-lg text-xs border border-emerald-300/80 dark:border-emerald-700/70"
              >
                {ht}
              </span>
            ))}
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 pt-1 leading-relaxed">
            Include any of these hashtags in a group message to ask Mahmud&apos;s Agent for a response.
          </div>
        </div>

        {/* Mentions & Reply Controls */}
        <div className="glow-card-hover p-4 rounded-2xl bg-emerald-50/35 dark:bg-[#0B120E]/80 border border-emerald-950/10 dark:border-emerald-900/50 space-y-2.5">
          <div className="font-bold text-zinc-900 dark:text-white uppercase tracking-[0.12em] text-[10px] flex items-center justify-between">
            <span>Direct Triggers</span>
            <AtSign className="w-3.5 h-3.5 text-[#15803D] dark:text-emerald-400" />
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-zinc-500 dark:text-zinc-400">Direct Mentions:</span>
            <span className="font-semibold text-[#15803D] dark:text-emerald-400">
              {config?.respond_to_direct_mentions ? 'Enabled (@Mahmud)' : 'Disabled'}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-zinc-500 dark:text-zinc-400">Reply-to-Bot:</span>
            <span className="font-semibold text-[#15803D] dark:text-emerald-400">
              {config?.respond_to_replies ? 'Enabled' : 'Disabled'}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-zinc-500 dark:text-zinc-400">Memory Isolation:</span>
            <span className="font-semibold text-[#15803D] dark:text-emerald-400">
              Isolated per group
            </span>
          </div>
        </div>

        {/* Introduction Controls */}
        <div className="glow-card-hover p-4 rounded-2xl bg-emerald-50/35 dark:bg-[#0B120E]/80 border border-emerald-950/10 dark:border-emerald-900/50 space-y-2.5">
          <div className="font-bold text-zinc-900 dark:text-white uppercase tracking-[0.12em] text-[10px] flex items-center justify-between">
            <span>Group Introductions</span>
            <Users className="w-3.5 h-3.5 text-[#15803D] dark:text-emerald-400" />
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-zinc-500 dark:text-zinc-400">Introduced Groups:</span>
            <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
              {introducedGroups.length} groups
            </span>
          </div>
          <div className="pt-2">
            <button
              onClick={handleResetIntro}
              className="btn-3d-outline w-full flex items-center justify-center gap-1.5"
            >
              <RefreshCcw className="w-3.5 h-3.5" />
              <span>Reset Introduction Status</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

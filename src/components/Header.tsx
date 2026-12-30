import React from 'react';
import {
  Bot,
  ShieldAlert,
  Power,
  Moon,
  Sun,
  Activity,
  Radio,
} from 'lucide-react';

interface HeaderProps {
  status: string;
  connectorType: 'baileys' | 'mock';
  isAutoReplyEnabled: boolean;
  isEmergencyStop: boolean;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  onToggleAutoReply: () => void;
  onToggleEmergencyStop: () => void;
  pendingReviewsCount: number;
  uptimeSeconds: number;
}

export function Header({
  status,
  connectorType,
  isAutoReplyEnabled,
  isEmergencyStop,
  isDarkMode,
  onToggleDarkMode,
  onToggleAutoReply,
  onToggleEmergencyStop,
  pendingReviewsCount,
  uptimeSeconds,
}: HeaderProps) {
  const formatUptime = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const hours = Math.floor(mins / 60);
    if (hours > 0) return `${hours}h ${mins % 60}m`;
    return `${mins}m ${sec % 60}s`;
  };

  const getStatusColor = (s: string) => {
    switch (s) {
      case 'connected':
        return 'bg-emerald-500';
      case 'awaiting_qr':
        return 'bg-amber-500 animate-pulse';
      case 'connecting':
      case 'reconnecting':
        return 'bg-blue-500 animate-pulse';
      case 'error':
        return 'bg-rose-500';
      default:
        return 'bg-zinc-400 dark:bg-zinc-600';
    }
  };

  return (
    <header className="border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
        {/* Logo and Identity */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-emerald-600 flex items-center justify-center text-white font-semibold shadow-sm">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
                WhatsApp AI Persona Agent
              </h1>
              <span className="text-xs uppercase tracking-wider font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                {connectorType}
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${getStatusColor(status)}`} />
                <span className="capitalize">{status.replace('_', ' ')}</span>
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <Activity className="w-3 h-3 text-zinc-400" />
                Uptime: {formatUptime(uptimeSeconds)}
              </span>
            </div>
          </div>
        </div>

        {/* Global Controls & Emergency Stop */}
        <div className="flex items-center flex-wrap gap-2.5">
          {pendingReviewsCount > 0 && (
            <span className="text-xs font-medium text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-2.5 py-1 rounded">
              {pendingReviewsCount} Review{pendingReviewsCount > 1 ? 's' : ''} Pending
            </span>
          )}

          {/* AI Auto-Reply Switch */}
          <button
            onClick={onToggleAutoReply}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
              isAutoReplyEnabled
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/50'
                : 'bg-zinc-100 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700'
            }`}
            title="Toggle automated WhatsApp replies"
          >
            <Radio className={`w-3.5 h-3.5 ${isAutoReplyEnabled ? 'text-emerald-600' : 'text-zinc-400'}`} />
            <span>AI Auto-Reply: {isAutoReplyEnabled ? 'ON' : 'PAUSED'}</span>
          </button>

          {/* Emergency Stop Button */}
          <button
            onClick={onToggleEmergencyStop}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border transition-colors ${
              isEmergencyStop
                ? 'bg-rose-600 border-rose-700 text-white animate-pulse'
                : 'bg-zinc-100 dark:bg-zinc-800 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-700 dark:text-rose-400 border-zinc-300 dark:border-zinc-700 hover:border-rose-400'
            }`}
            title="Immediately halt all automated WhatsApp messaging"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>{isEmergencyStop ? 'EMERGENCY STOP ACTIVE' : 'Emergency Stop'}</span>
          </button>

          {/* Theme Toggle */}
          <button
            onClick={onToggleDarkMode}
            className="p-1.5 rounded border border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            title="Toggle dark/light theme"
            aria-label="Toggle theme"
          >
            {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}

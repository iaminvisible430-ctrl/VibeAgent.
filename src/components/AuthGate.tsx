import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Lock, ShieldCheck, Smartphone, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';

interface AuthGateProps {
  onBack: () => void;
}

export function AuthGate({ onBack }: AuthGateProps) {
  const { signInWorkspace, signingIn, authError, clearAuthError } = useAuth();
  const [displayName, setDisplayName] = useState('Workspace Owner');
  const [email, setEmail] = useState('owner@vibeagent.local');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await signInWorkspace(displayName, email);
  };

  return (
    <div className="min-h-screen bg-[#F4FBF7] dark:bg-[#060C09] text-[#0B1712] dark:text-[#F0F5F2] relative flex items-center justify-center p-4 sm:p-6 overflow-hidden">
      {/* Ambient emerald glow */}
      <div className="fixed inset-0 green-white-luster pointer-events-none" />
      <div className="fixed inset-0 bg-dot-subtle opacity-45 pointer-events-none" />
      <div className="fixed -top-32 left-1/2 -translate-x-1/2 w-[560px] h-[360px] rounded-full bg-emerald-400/20 dark:bg-emerald-500/14 blur-3xl pointer-events-none" />

      <div className="relative z-10 w-full max-w-lg glow-outline surface-shine rounded-[2rem] p-6 sm:p-9 space-y-6">
        <div className="relative z-10 flex items-center justify-between">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-[#063724] dark:hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to home</span>
          </button>
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#15803D] dark:text-emerald-300">
            Free · Unlimited
          </span>
        </div>

        <div className="relative z-10 text-center space-y-2.5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-[#16a34a] to-[#063724] border border-emerald-300/60 shadow-[0_14px_30px_-10px_rgba(22,163,74,0.55)] flex items-center justify-center text-white">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#063724] dark:text-white">
            Open{' '}
            <span className="font-serif-accent shimmer-text-emerald">VibeAgent</span> Workspace
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 max-w-sm mx-auto leading-relaxed">
            Set your local workspace name to create and manage unlimited WhatsApp AI agent accounts with no external login required.
          </p>
        </div>

        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
          <div className="rounded-xl p-3 bg-emerald-50/70 dark:bg-[#0C1812] border border-emerald-200/70 dark:border-emerald-900/60 space-y-1">
            <Sparkles className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
            <div className="font-bold text-[#063724] dark:text-white">Unlimited</div>
            <div className="text-zinc-500 dark:text-zinc-400">Free accounts</div>
          </div>
          <div className="rounded-xl p-3 bg-emerald-50/70 dark:bg-[#0C1812] border border-emerald-200/70 dark:border-emerald-900/60 space-y-1">
            <Smartphone className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
            <div className="font-bold text-[#063724] dark:text-white">Multi-Device</div>
            <div className="text-zinc-500 dark:text-zinc-400">Real Baileys QR</div>
          </div>
          <div className="rounded-xl p-3 bg-emerald-50/70 dark:bg-[#0C1812] border border-emerald-200/70 dark:border-emerald-900/60 space-y-1">
            <Lock className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
            <div className="font-bold text-[#063724] dark:text-white">Instant Access</div>
            <div className="text-zinc-500 dark:text-zinc-400">Zero OAuth gates</div>
          </div>
        </div>

        {authError && (
          <div className="relative z-10 rounded-xl p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-700 dark:text-rose-300 flex items-start justify-between gap-2">
            <span>{authError}</span>
            <button
              onClick={clearAuthError}
              className="text-rose-500 hover:text-rose-700 font-bold shrink-0 cursor-pointer"
            >
              ×
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="relative z-10 space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">Owner Name</span>
              <input
                type="text"
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Workspace Owner"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">Label / Email</span>
              <input
                type="text"
                maxLength={120}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@vibeagent.local"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={signingIn}
            className="btn-3d-green w-full py-3.5 px-5 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            <span className="relative z-10">
              {signingIn ? 'Opening Workspace...' : 'Continue to Workspace'}
            </span>
            <ArrowRight className="w-4 h-4 relative z-10" />
          </button>

          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <Check className="w-3 h-3 text-[#15803D] dark:text-emerald-400" />
              No 2FA or OAuth required
            </span>
            <span className="inline-flex items-center gap-1">
              <Check className="w-3 h-3 text-[#15803D] dark:text-emerald-400" />
              Unlimited agent accounts
            </span>
            <span className="inline-flex items-center gap-1">
              <Check className="w-3 h-3 text-[#15803D] dark:text-emerald-400" />
              Works on any domain
            </span>
          </div>
        </form>
      </div>
    </div>
  );
}

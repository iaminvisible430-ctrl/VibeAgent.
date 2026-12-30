import React from 'react';
import { ArrowLeft, Check, Cloud, Lock, ShieldCheck, Smartphone, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';

interface AuthGateProps {
  onBack: () => void;
}

export function AuthGate({ onBack }: AuthGateProps) {
  const { signInWithGoogle, signingIn, authError, clearAuthError } = useAuth();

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
            Sign in to{' '}
            <span className="font-serif-accent shimmer-text-emerald">VibeAgent</span>
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 max-w-sm mx-auto leading-relaxed">
            Sign in with your Google account to sync unlimited WhatsApp AI agents, pairing settings, workflows, and Save Notes persistently in Cloud Firestore.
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
            <div className="text-zinc-500 dark:text-zinc-400">8-Digit Code &amp; QR</div>
          </div>
          <div className="rounded-xl p-3 bg-emerald-50/70 dark:bg-[#0C1812] border border-emerald-200/70 dark:border-emerald-900/60 space-y-1">
            <Cloud className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
            <div className="font-bold text-[#063724] dark:text-white">Firebase Sync</div>
            <div className="text-zinc-500 dark:text-zinc-400">Persistent cloud DB</div>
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

        <div className="relative z-10 space-y-3 text-xs">
          <button
            type="button"
            disabled={signingIn}
            onClick={() => void signInWithGoogle()}
            className="btn-3d-green w-full py-3.5 px-5 rounded-2xl text-sm font-bold flex items-center justify-center gap-3 disabled:opacity-60 cursor-pointer"
          >
            <span className="w-6 h-6 rounded-full bg-white flex items-center justify-center shrink-0 relative z-10 shadow-xs">
              <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 5c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.77 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5 12 5z"
                />
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
              </svg>
            </span>
            <span className="relative z-10">
              {signingIn ? 'Connecting with Google...' : 'Continue with Google'}
            </span>
          </button>

          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <Check className="w-3 h-3 text-[#15803D] dark:text-emerald-400" />
              Built-in Google OAuth
            </span>
            <span className="inline-flex items-center gap-1">
              <Check className="w-3 h-3 text-[#15803D] dark:text-emerald-400" />
              Unlimited free accounts
            </span>
            <span className="inline-flex items-center gap-1">
              <Lock className="w-3 h-3 text-[#15803D] dark:text-emerald-400" />
              Owner-isolated Cloud Firestore
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  KeyRound,
  Lock,
  ShieldCheck,
  Smartphone,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { subscribeUserAccounts } from '../lib/accountsService.ts';
import type { VibeAccount } from '../lib/types.ts';
import { AuthGate } from './AuthGate.tsx';

const SCOPE_OPTIONS = [
  {
    scope: 'mcp:read',
    label: 'Dashboard, Chats & Messages (Read)',
    toolCount: 20,
    desc: 'Read account dashboard, WhatsApp connection status, received/sent/held messages, contacts, groups & audit logs.',
  },
  {
    scope: 'mcp:messages',
    label: 'Send WhatsApp Replies & Manage Contacts',
    toolCount: 10,
    desc: 'Send messages, reply to contacts/groups, approve or reject held drafts, sync chats, and update contact policies.',
  },
  {
    scope: 'mcp:ai',
    label: 'VibeAgent Provided AI & Reasoning',
    toolCount: 8,
    desc: 'Use VibeAgent Provided AI (ask_vibeagent_ai, generate_ai_reply, summarize chats, draft options, switch models).',
  },
  {
    scope: 'mcp:workflows',
    label: 'Workflows, Homework Bot & Summaries',
    toolCount: 7,
    desc: 'Inspect or create custom workflows, read captured entries, and query #LatestHomework.',
  },
  {
    scope: 'mcp:notes',
    label: 'Save Notes Read & Write',
    toolCount: 3,
    desc: 'Read, save, pin, and delete account Save Notes.',
  },
  {
    scope: 'mcp:admin',
    label: 'Automation & Emergency Stop Controls',
    toolCount: 2,
    desc: 'Pause/resume auto-replies, toggle Receive & Save Only mode, or toggle Emergency Stop & group rules.',
  },
] as const;

export function OAuthConsentPage({ onBackToApp }: { onBackToApp: () => void }) {
  const { user, authReady } = useAuth();
  const params = useMemo(() => new URLSearchParams(window.location.search), []);

  const responseType = params.get('response_type') || 'code';
  const clientId = params.get('client_id') || '';
  const redirectUri = params.get('redirect_uri') || '';
  const state = params.get('state') || '';
  const codeChallenge = params.get('code_challenge') || '';
  const codeChallengeMethod = params.get('code_challenge_method') || '';
  const requestedScopeStr = params.get('scope') || 'mcp:read mcp:messages mcp:ai';

  const [accounts, setAccounts] = useState<VibeAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [selectedScopes, setSelectedScopes] = useState<string[]>(() => {
    const parsed = requestedScopeStr
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter((s) => SCOPE_OPTIONS.some((opt) => opt.scope === s));
    return parsed.length > 0 ? parsed : ['mcp:read', 'mcp:messages', 'mcp:ai'];
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady || !user) return;
    const unsub = subscribeUserAccounts(
      user.uid,
      (items) => {
        setAccounts(items);
        if (items.length > 0) {
          setSelectedAccountId((prev) =>
            prev && items.some((a) => a.id === prev) ? prev : items[0].id
          );
        }
      },
      (err) => setError(err.message)
    );
    return unsub;
  }, [authReady, user]);

  const paramError = useMemo(() => {
    if (responseType !== 'code') return 'Unsupported response_type (must be "code").';
    if (!clientId) return 'Missing client_id in OAuth 2.0 request.';
    if (!redirectUri) return 'Missing redirect_uri in OAuth 2.0 request.';
    if (codeChallengeMethod !== 'S256') {
      return 'PKCE code_challenge_method="S256" is strictly required.';
    }
    if (!codeChallenge || codeChallenge.length < 43) {
      return 'Invalid or missing PKCE code_challenge.';
    }
    return null;
  }, [responseType, clientId, redirectUri, codeChallenge, codeChallengeMethod]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4FBF7] dark:bg-[#060C09] flex items-center justify-center p-6">
        <div className="text-sm font-semibold text-[#063724] dark:text-emerald-300 animate-pulse">
          Verifying session for OAuth 2.0 PKCE consent...
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthGate onBack={onBackToApp} />;
  }

  const toggleScope = (scope: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const unlockedToolCount = SCOPE_OPTIONS.reduce(
    (sum, opt) => (selectedScopes.includes(opt.scope) ? sum + opt.toolCount : sum),
    0
  );

  const handleApprove = async () => {
    const account = accounts.find((a) => a.id === selectedAccountId);
    if (!account) {
      setError('Please select a WhatsApp account to authorize.');
      return;
    }
    if (selectedScopes.length === 0) {
      setError('Select at least one permission scope.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const idToken = await user.getIdToken();
      const resp = await fetch('/api/mcp/oauth/approve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          ownerUid: user.uid,
          ownerEmail: user.email,
          ownerName: user.displayName,
          clientId,
          redirectUri,
          codeChallenge,
          codeChallengeMethod,
          state,
          scopes: selectedScopes,
          account: {
            accountId: account.id,
            accountName: account.accountName,
            phoneNumber: account.phoneNumber,
            deviceLabel: account.deviceLabel,
          },
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.redirectTo) {
        throw new Error(data.error || 'OAuth PKCE approval failed.');
      }
      window.location.href = data.redirectTo;
    } catch (err: any) {
      setError(err?.message || 'Failed to authorize AI client.');
      setSubmitting(false);
    }
  };

  const handleDeny = () => {
    try {
      const target = new URL(redirectUri);
      target.searchParams.set('error', 'access_denied');
      target.searchParams.set('error_description', 'Owner denied MCP OAuth request.');
      if (state) target.searchParams.set('state', state);
      window.location.href = target.toString();
    } catch {
      onBackToApp();
    }
  };

  return (
    <div className="min-h-screen bg-[#E9F5EE] dark:bg-[#050806] text-[#0B1712] dark:text-[#F0F5F2] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-2xl glow-outline rounded-3xl p-6 sm:p-8 space-y-6 bg-white/95 dark:bg-[#0B1510]/95 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-emerald-950/10 dark:border-emerald-900/50 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#16a34a] to-[#063724] text-white flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-[#063724] dark:text-white">
                Authorize MCP AI Client (PKCE OAuth 2.0)
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Signed in as <span className="font-semibold">{user.email}</span>
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono font-bold text-[#15803D] dark:text-emerald-400 flex items-center gap-1 shrink-0">
            <Lock className="w-3.5 h-3.5" />
            PKCE S256
          </span>
        </div>

        {paramError ? (
          <div className="rounded-2xl p-4 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-2">
              <div className="font-bold">Invalid OAuth 2.0 PKCE Request</div>
              <p>{paramError}</p>
              <button
                type="button"
                onClick={onBackToApp}
                className="btn-3d-outline px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
              >
                Return to VibeAgent
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="rounded-2xl p-3.5 bg-emerald-50/70 dark:bg-[#0C1913] border border-emerald-950/10 dark:border-emerald-900/50 text-xs space-y-1">
              <div>
                <span className="text-zinc-500">Client ID:</span>{' '}
                <span className="font-mono font-bold text-[#063724] dark:text-white">{clientId}</span>
              </div>
              <div className="truncate">
                <span className="text-zinc-500">Callback URI:</span>{' '}
                <span className="font-mono text-zinc-700 dark:text-zinc-300">{redirectUri}</span>
              </div>
            </div>

            {error && (
              <div className="rounded-xl p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            {/* Account Picker */}
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-[#15803D] dark:text-emerald-400 flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5" />
                <span>1. Select WhatsApp Account to Share</span>
              </label>
              {accounts.length === 0 ? (
                <div className="rounded-2xl p-4 border border-amber-300/70 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200 space-y-2">
                  <p>You haven&apos;t added a VibeAgent WhatsApp account yet.</p>
                  <button
                    type="button"
                    onClick={onBackToApp}
                    className="btn-3d-green-sm px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    <span className="relative z-10">Open Console to Add Account</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {accounts.map((acc) => {
                    const selected = acc.id === selectedAccountId;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => setSelectedAccountId(acc.id)}
                        className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                          selected
                            ? 'bg-emerald-50 dark:bg-emerald-950/70 border-[#15803D] dark:border-emerald-500'
                            : 'bg-white/80 dark:bg-[#0A140F] border-zinc-200 dark:border-emerald-900/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#063724] dark:text-white flex items-center gap-1.5">
                            <Bot className="w-3.5 h-3.5 text-[#15803D] dark:text-emerald-400" />
                            {acc.accountName}
                          </span>
                          {selected && <Check className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 mt-1">
                          {acc.phoneNumber || 'Unpaired device'} · {acc.deviceLabel}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Scope Selector */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold uppercase tracking-wider text-[#15803D] dark:text-emerald-400 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>2. Accessibility Scopes ({unlockedToolCount} / 50 Tools)</span>
                </span>
                <span className="text-[11px] font-semibold text-zinc-500 tabular-nums">
                  {selectedScopes.length} scopes enabled
                </span>
              </div>
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {SCOPE_OPTIONS.map((opt) => {
                  const checked = selectedScopes.includes(opt.scope);
                  return (
                    <label
                      key={opt.scope}
                      className={`flex items-start gap-3 p-3 rounded-2xl border cursor-pointer transition-all ${
                        checked
                          ? 'bg-emerald-50/80 dark:bg-emerald-950/50 border-[#15803D]/50 dark:border-emerald-700'
                          : 'bg-white/70 dark:bg-[#0A140F] border-zinc-200 dark:border-emerald-900/40'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleScope(opt.scope)}
                        className="mt-1 accent-[#15803D]"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#063724] dark:text-white">
                          <span>{opt.label}</span>
                          <span className="font-mono text-[11px] text-[#15803D] dark:text-emerald-400 tabular-nums">
                            {opt.scope} ({opt.toolCount} tools)
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                          {opt.desc}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-emerald-950/10 dark:border-emerald-900/50">
              <button
                type="button"
                onClick={handleDeny}
                className="btn-3d-outline px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Deny Access</span>
              </button>
              <button
                type="button"
                disabled={submitting || !selectedAccountId || selectedScopes.length === 0}
                onClick={() => void handleApprove()}
                className="btn-3d-green px-6 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">
                  {submitting
                    ? 'Issuing PKCE Code...'
                    : `Authorize (${unlockedToolCount} Tools)`}
                </span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  KeyRound,
  Lock,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import type { VibeAccount } from '../lib/types.ts';

interface McpScopeItem {
  scope: string;
  label: string;
  tier: 'read' | 'standard' | 'elevated';
  description: string;
}

interface McpToolItem {
  name: string;
  description: string;
  requiredScope: string;
  accessibilityTier: 'read' | 'standard' | 'elevated';
  category: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, any>;
    required?: string[];
  };
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
  };
}

interface McpTokenSummary {
  id: string;
  clientId: string;
  clientName: string;
  scopes: string[];
  account: {
    accountId: string;
    accountName: string;
    phoneNumber: string;
  };
  createdAt: number;
  expiresAt: number;
  lastUsedAt: number | null;
  revoked: boolean;
  callCount: number;
}

interface McpAuditItem {
  id: string;
  timestamp: number;
  clientName: string;
  accountName: string;
  toolName: string;
  requiredScope: string;
  status: 'ok' | 'error' | 'denied';
  summary: string;
}

interface McpStatusPayload {
  protocolVersion: string;
  totalTools: number;
  endpoints: {
    mcpEndpoint: string;
    oauthProtectedResource: string;
    oauthAuthorizationServer: string;
    authorizeEndpoint: string;
    tokenEndpoint: string;
    registrationEndpoint: string;
    revocationEndpoint: string;
  };
  scopes: McpScopeItem[];
  tools: McpToolItem[];
  tokens: McpTokenSummary[];
  auditLog: McpAuditItem[];
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function generatePkcePair(): Promise<{ verifier: string; challenge: string }> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const verifier = toBase64Url(bytes);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = toBase64Url(new Uint8Array(digest));
  return { verifier, challenge };
}

export function McpServerPanel({ activeAccount }: { activeAccount: VibeAccount }) {
  const { user } = useAuth();
  const [status, setStatus] = useState<McpStatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Interactive PKCE OAuth 2.0 Tester state
  const [pkceScopes, setPkceScopes] = useState<string[]>([
    'mcp:read',
    'mcp:messages',
    'mcp:ai',
    'mcp:workflows',
    'mcp:notes',
  ]);
  const [runningPkce, setRunningPkce] = useState(false);
  const [pkceTrace, setPkceTrace] = useState<{
    verifier: string;
    challenge: string;
    accessToken: string;
    refreshToken: string;
    grantedScope: string;
  } | null>(null);
  const [pkceError, setPkceError] = useState<string | null>(null);

  // Live Tool Explorer state
  const [scopeFilter, setScopeFilter] = useState<string>('all');
  const [toolSearch, setToolSearch] = useState('');
  const [expandedTool, setExpandedTool] = useState<string | null>('ask_vibeagent_ai');
  const [toolArgsByName, setToolArgsByName] = useState<Record<string, string>>({
    ask_vibeagent_ai: JSON.stringify(
      {
        prompt: 'Summarize my recent received messages and latest homework or held alerts.',
        includeAccountContext: true,
      },
      null,
      2
    ),
    send_whatsapp_message: JSON.stringify(
      { to: activeAccount.phoneNumber || '+8801938463001', message: 'Hello from MCP Agent!' },
      null,
      2
    ),
  });
  const [runningTool, setRunningTool] = useState<string | null>(null);
  const [toolOutput, setToolOutput] = useState<{
    toolName: string;
    viaPkce: boolean;
    payload: string;
    isError: boolean;
  } | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const qs = user ? `?ownerUid=${encodeURIComponent(user.uid)}` : '';
      const res = await fetch(`/api/mcp/status${qs}`);
      if (res.ok) {
        const data = (await res.json()) as McpStatusPayload;
        setStatus(data);
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  const copyText = (key: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const clientConfigSnippet = useMemo(() => {
    if (!status) return '';
    return JSON.stringify(
      {
        mcpServers: {
          vibeagent: {
            url: status.endpoints.mcpEndpoint,
            transport: 'streamable-http',
            oauth: {
              discovery: status.endpoints.oauthProtectedResource,
              authorizationServer: status.endpoints.oauthAuthorizationServer,
              pkce: 'S256',
              scopes: ['mcp:read', 'mcp:messages', 'mcp:ai', 'mcp:workflows', 'mcp:notes'],
            },
          },
        },
      },
      null,
      2
    );
  }, [status]);

  const handleRunPkceFlow = async () => {
    if (!user) return;
    setRunningPkce(true);
    setPkceError(null);
    try {
      const { verifier, challenge } = await generatePkcePair();
      const redirectUri = `${window.location.origin}/oauth/callback`;

      // Step 1: Authorize & receive single-use PKCE authorization code
      const idToken = await user.getIdToken();
      const approveResp = await fetch('/api/mcp/oauth/approve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          ownerUid: user.uid,
          ownerEmail: user.email,
          ownerName: user.displayName,
          clientId: 'vibeagent-mcp-playground',
          redirectUri,
          codeChallenge: challenge,
          codeChallengeMethod: 'S256',
          state: 'playground_state',
          scopes: pkceScopes,
          account: {
            accountId: activeAccount.id,
            accountName: activeAccount.accountName,
            phoneNumber: activeAccount.phoneNumber,
            deviceLabel: activeAccount.deviceLabel,
          },
        }),
      });
      const approveData = await approveResp.json();
      if (!approveResp.ok || !approveData.code) {
        throw new Error(approveData.error || 'Failed to issue PKCE authorization code.');
      }

      // Step 2: Exchange code + PKCE code_verifier for Bearer access token at /oauth/token
      const tokenResp = await fetch('/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          code: approveData.code,
          redirect_uri: redirectUri,
          client_id: 'vibeagent-mcp-playground',
          code_verifier: verifier,
        }),
      });
      const tokenData = await tokenResp.json();
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || 'PKCE token exchange failed.');
      }

      setPkceTrace({
        verifier,
        challenge,
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        grantedScope: tokenData.scope,
      });
      await fetchStatus();
    } catch (err: any) {
      setPkceError(err?.message || 'PKCE authorization failed.');
    } finally {
      setRunningPkce(false);
    }
  };

  const handleRevokeToken = async (tokenId: string) => {
    await fetch(`/api/mcp/tokens/${encodeURIComponent(tokenId)}`, { method: 'DELETE' });
    await fetchStatus();
  };

  const handleRunTool = async (tool: McpToolItem) => {
    setRunningTool(tool.name);
    let parsedArgs: Record<string, any> = {};
    try {
      const raw = toolArgsByName[tool.name];
      if (raw && raw.trim()) {
        parsedArgs = JSON.parse(raw);
      }
    } catch (e: any) {
      setToolOutput({
        toolName: tool.name,
        viaPkce: false,
        isError: true,
        payload: `Invalid JSON arguments: ${e.message}`,
      });
      setRunningTool(null);
      return;
    }

    try {
      if (pkceTrace?.accessToken) {
        // Real Streamable HTTP /mcp JSON-RPC call using live OAuth 2.0 PKCE Bearer token
        const resp = await fetch('/mcp', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${pkceTrace.accessToken}`,
          },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: Date.now(),
            method: 'tools/call',
            params: { name: tool.name, arguments: parsedArgs },
          }),
        });
        const rpcData = await resp.json();
        const textOut =
          rpcData?.result?.content?.[0]?.text ||
          JSON.stringify(rpcData.error || rpcData, null, 2);
        setToolOutput({
          toolName: tool.name,
          viaPkce: true,
          isError: Boolean(rpcData?.result?.isError || rpcData?.error),
          payload: textOut,
        });
        await fetchStatus();
      } else {
        // Owner Console direct test route
        const resp = await fetch(`/api/mcp/tools/${encodeURIComponent(tool.name)}/test`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            arguments: parsedArgs,
            account: {
              accountId: activeAccount.id,
              accountName: activeAccount.accountName,
              phoneNumber: activeAccount.phoneNumber,
            },
          }),
        });
        const data = await resp.json();
        setToolOutput({
          toolName: tool.name,
          viaPkce: false,
          isError: !resp.ok || !data.success,
          payload: JSON.stringify(data.result ?? data, null, 2),
        });
      }
    } catch (err: any) {
      setToolOutput({
        toolName: tool.name,
        viaPkce: Boolean(pkceTrace?.accessToken),
        isError: true,
        payload: err?.message || 'Execution failed.',
      });
    } finally {
      setRunningTool(null);
    }
  };

  const filteredTools = useMemo(() => {
    if (!status) return [];
    const q = toolSearch.trim().toLowerCase();
    return status.tools.filter((t) => {
      if (scopeFilter !== 'all' && t.requiredScope !== scopeFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.requiredScope.toLowerCase().includes(q)
      );
    });
  }, [status, scopeFilter, toolSearch]);

  if (loading || !status) {
    return (
      <div className="glow-outline rounded-3xl p-8 text-center text-xs font-semibold text-zinc-500">
        Loading MCP Server &amp; OAuth 2.0 PKCE configuration...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Discovery Endpoints */}
      <div className="glow-outline rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#063724] dark:text-white flex items-center gap-2">
              <Terminal className="w-5 h-5 text-[#15803D] dark:text-emerald-400" />
              <span>MCP Server ({status.totalTools} Tools) &amp; PKCE OAuth 2.0</span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Connect Claude Desktop, Cursor, VS Code, or custom AI agents to{' '}
              <span className="font-semibold text-[#063724] dark:text-emerald-300">
                {activeAccount.accountName}
              </span>{' '}
              ({activeAccount.phoneNumber || 'WhatsApp account'}) using OAuth 2.0 with mandatory{' '}
              <span className="font-mono font-semibold">S256</span> PKCE.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-bold text-[#15803D] dark:text-emerald-400 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              MCP {status.protocolVersion} · {status.totalTools} Tools
            </span>
            <button
              type="button"
              onClick={() => void fetchStatus()}
              className="btn-3d-outline p-2 rounded-xl cursor-pointer"
              aria-label="Refresh MCP status"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Endpoint Table + Client Config */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl p-4 bg-white/80 dark:bg-[#0C1913] border border-emerald-950/10 dark:border-emerald-900/50 space-y-2.5 text-xs">
            <div className="font-bold text-[#063724] dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
              <span>OAuth 2.0 PKCE &amp; Streamable HTTP Endpoints</span>
            </div>
            {(
              [
                ['mcpEndpoint', 'MCP Server (Streamable HTTP / SSE)', status.endpoints.mcpEndpoint],
                ['oauthProtectedResource', 'RFC 9728 Protected Resource', status.endpoints.oauthProtectedResource],
                ['oauthAuthorizationServer', 'RFC 8414 OAuth Discovery', status.endpoints.oauthAuthorizationServer],
                ['authorizeEndpoint', 'Authorization Endpoint (PKCE S256)', status.endpoints.authorizeEndpoint],
                ['tokenEndpoint', 'OAuth Token Endpoint', status.endpoints.tokenEndpoint],
                ['registrationEndpoint', 'Dynamic Client Registration (RFC 7591)', status.endpoints.registrationEndpoint],
              ] as const
            ).map(([k, label, url]) => (
              <div
                key={k}
                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#F6FAF7] dark:bg-[#09120E]"
              >
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">
                    {label}
                  </div>
                  <div className="font-mono text-[11px] text-[#063724] dark:text-emerald-300 truncate">
                    {url}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(k, url)}
                  className="btn-3d-outline px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer inline-flex items-center gap-1"
                >
                  {copiedKey === k ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === k ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            ))}
          </div>

          <div className="rounded-2xl p-4 bg-white/80 dark:bg-[#0C1913] border border-emerald-950/10 dark:border-emerald-900/50 space-y-2.5 text-xs flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#063724] dark:text-white flex items-center gap-1.5">
                <Bot className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
                <span>AI Client Configuration Snippet</span>
              </span>
              <button
                type="button"
                onClick={() => copyText('snippet', clientConfigSnippet)}
                className="btn-3d-outline px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
              >
                {copiedKey === 'snippet' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === 'snippet' ? 'Copied JSON' : 'Copy JSON'}</span>
              </button>
            </div>
            <pre className="flex-1 p-3 rounded-xl bg-[#07110C] text-emerald-300 font-mono text-[11px] overflow-x-auto leading-relaxed">
              {clientConfigSnippet}
            </pre>
          </div>
        </div>
      </div>

      {/* Interactive OAuth 2.0 PKCE Authorization & Live Session Tester */}
      <div className="glow-outline rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#063724] dark:text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
              <span>Authorize &amp; Test PKCE OAuth 2.0 Token</span>
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Choose which accessibility scopes to grant, generate a cryptographic PKCE{' '}
              <span className="font-mono font-semibold">S256</span> code challenge, and mint a live MCP Bearer token for{' '}
              <span className="font-semibold">{activeAccount.accountName}</span>.
            </p>
          </div>
          <button
            type="button"
            disabled={runningPkce || pkceScopes.length === 0}
            onClick={() => void handleRunPkceFlow()}
            className="btn-3d-green-sm px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5 relative z-10" />
            <span className="relative z-10">
              {runningPkce ? 'Authorizing PKCE...' : 'Authorize via PKCE S256'}
            </span>
          </button>
        </div>

        {/* Scope Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {status.scopes.map((sc) => {
            const active = pkceScopes.includes(sc.scope);
            return (
              <label
                key={sc.scope}
                className={`flex items-start gap-2.5 p-3 rounded-2xl border cursor-pointer transition-all ${
                  active
                    ? 'bg-emerald-50/85 dark:bg-emerald-950/55 border-[#15803D]/60 dark:border-emerald-600'
                    : 'bg-white/70 dark:bg-[#0C1913] border-emerald-950/10 dark:border-emerald-900/40'
                }`}
              >
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() =>
                    setPkceScopes((prev) =>
                      prev.includes(sc.scope)
                        ? prev.filter((x) => x !== sc.scope)
                        : [...prev, sc.scope]
                    )
                  }
                  className="mt-0.5 accent-[#15803D]"
                />
                <div className="min-w-0">
                  <div className="font-bold text-[#063724] dark:text-white flex items-center gap-1.5">
                    <span>{sc.label}</span>
                  </div>
                  <div className="font-mono text-[10px] text-[#15803D] dark:text-emerald-400">
                    {sc.scope} · {sc.tier} access
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 line-clamp-2">
                    {sc.description}
                  </p>
                </div>
              </label>
            );
          })}
        </div>

        {pkceError && (
          <div className="rounded-xl p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            {pkceError}
          </div>
        )}

        {pkceTrace && (
          <div className="rounded-2xl p-4 bg-[#07110C] text-emerald-200 text-xs space-y-2 border border-emerald-800/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                <Check className="w-4 h-4" />
                Live PKCE Bearer Token Active — Explorer below now executes through /mcp!
              </span>
              <button
                type="button"
                onClick={() => copyText('bearer', pkceTrace.accessToken)}
                className="px-2.5 py-1 rounded-lg bg-emerald-900/70 hover:bg-emerald-800 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
              >
                {copiedKey === 'bearer' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === 'bearer' ? 'Copied Bearer Token' : 'Copy Bearer Token'}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono text-[11px] text-emerald-300/90">
              <div className="truncate">Granted Scope: {pkceTrace.grantedScope}</div>
              <div className="truncate">PKCE Challenge (S256): {pkceTrace.challenge}</div>
            </div>
          </div>
        )}

        {/* Active Authorized Clients */}
        {status.tokens.length > 0 && (
          <div className="space-y-2 pt-2">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              Issued OAuth 2.0 Client Tokens ({status.tokens.length})
            </div>
            <div className="space-y-2">
              {status.tokens.slice(0, 8).map((tok) => (
                <div
                  key={tok.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-white/80 dark:bg-[#0C1913] border border-emerald-950/10 dark:border-emerald-900/50 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-bold text-[#063724] dark:text-white flex items-center gap-2">
                      <span>{tok.clientName}</span>
                      <span
                        className={`text-[10px] font-mono ${
                          tok.revoked ? 'text-rose-500' : 'text-[#15803D] dark:text-emerald-400'
                        }`}
                      >
                        {tok.revoked ? 'REVOKED' : 'ACTIVE'} · {tok.callCount} calls
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Account: {tok.account.accountName} ({tok.account.phoneNumber || 'Unpaired'}) · Scopes:{' '}
                      <span className="font-mono">{tok.scopes.join(', ')}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRevokeToken(tok.id)}
                    className="btn-3d-outline px-3 py-1.5 rounded-xl text-[11px] font-bold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Revoke</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 50-Tool Accessibility Catalog & Interactive Executor */}
      <div className="glow-outline rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#063724] dark:text-white flex items-center gap-2">
              <Wrench className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
              <span>All {status.totalTools} MCP Tools Explorer</span>
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Test WhatsApp reads, replies, VibeAgent Provided AI (`ask_vibeagent_ai`), workflows, Save Notes, or safety switches across every accessibility scope.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={toolSearch}
                onChange={(e) => setToolSearch(e.target.value)}
                placeholder="Search 50 tools..."
                className="pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60 text-xs w-44"
              />
            </div>
            <select
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60 text-xs font-semibold"
            >
              <option value="all">All 50 Tools</option>
              {status.scopes.map((sc) => (
                <option key={sc.scope} value={sc.scope}>
                  {sc.scope} ({status.tools.filter((t) => t.requiredScope === sc.scope).length})
                </option>
              ))}
            </select>
          </div>
        </div>

        {toolOutput && (
          <div
            className={`rounded-2xl p-4 border text-xs space-y-2 ${
              toolOutput.isError
                ? 'bg-rose-950/90 border-rose-700 text-rose-200'
                : 'bg-[#07110C] border-emerald-800/80 text-emerald-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2 font-bold">
              <span>
                Result: <span className="font-mono">{toolOutput.toolName}</span> (
                {toolOutput.viaPkce ? 'Executed via /mcp PKCE Bearer Token' : 'Owner Console Test'})
              </span>
              <button
                type="button"
                onClick={() => setToolOutput(null)}
                className="text-[11px] opacity-80 hover:opacity-100 cursor-pointer"
              >
                Clear
              </button>
            </div>
            <pre className="font-mono text-[11px] overflow-x-auto max-h-64 whitespace-pre-wrap leading-relaxed">
              {toolOutput.payload}
            </pre>
          </div>
        )}

        <div className="space-y-2">
          {filteredTools.map((tool, index) => {
            const isOpen = expandedTool === tool.name;
            const argsText = toolArgsByName[tool.name] ?? '{}';
            return (
              <div
                key={tool.name}
                className="rounded-2xl bg-white/85 dark:bg-[#0C1913] border border-emerald-950/10 dark:border-emerald-900/50 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedTool(isOpen ? null : tool.name)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                        #{String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="font-mono font-bold text-[#063724] dark:text-white">
                        {tool.name}
                      </span>
                      <span className="font-mono text-[10px] font-bold text-[#15803D] dark:text-emerald-400">
                        {tool.requiredScope}
                      </span>
                      <span className="text-[10px] text-zinc-500">· {tool.category}</span>
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {tool.description}
                    </p>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-zinc-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                  )}
                </button>

                {isOpen && (
                  <div className="px-4 pb-4 pt-2 border-t border-emerald-950/10 dark:border-emerald-900/40 space-y-2.5 text-xs">
                    <p className="text-zinc-600 dark:text-zinc-300">{tool.description}</p>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold text-zinc-500">
                        JSON Arguments (Schema keys:{' '}
                        {Object.keys(tool.inputSchema.properties || {}).join(', ') || 'none'})
                      </span>
                      <textarea
                        rows={4}
                        value={argsText}
                        onChange={(e) =>
                          setToolArgsByName((prev) => ({ ...prev, [tool.name]: e.target.value }))
                        }
                        className="w-full p-2.5 rounded-xl bg-[#07110C] text-emerald-300 font-mono text-[11px] border border-emerald-900/70"
                      />
                    </label>
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        disabled={runningTool === tool.name}
                        onClick={() => void handleRunTool(tool)}
                        className="btn-3d-green-sm px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5 relative z-10" />
                        <span className="relative z-10">
                          {runningTool === tool.name
                            ? 'Executing...'
                            : pkceTrace
                            ? 'Run via PKCE /mcp'
                            : 'Test Tool'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Live MCP Audit Log */}
      {status.auditLog.length > 0 && (
        <div className="glow-outline rounded-3xl p-5 sm:p-6 space-y-3">
          <div className="text-sm font-bold text-[#063724] dark:text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
            <span>Recent MCP Tool Invocations</span>
          </div>
          <div className="space-y-1.5 max-h-60 overflow-y-auto text-xs">
            {status.auditLog.slice(0, 20).map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white/80 dark:bg-[#0C1913] border border-emerald-950/10 dark:border-emerald-900/40"
              >
                <div className="min-w-0">
                  <span className="font-mono font-bold text-[#063724] dark:text-white">
                    {entry.toolName}
                  </span>{' '}
                  <span className="text-zinc-500">by {entry.clientName}</span>
                  <div className="text-[11px] text-zinc-500 truncate">{entry.summary}</div>
                </div>
                <span
                  className={`font-mono text-[10px] font-bold uppercase ${
                    entry.status === 'ok'
                      ? 'text-[#15803D] dark:text-emerald-400'
                      : 'text-rose-500'
                  }`}
                >
                  {entry.status} · {new Date(entry.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

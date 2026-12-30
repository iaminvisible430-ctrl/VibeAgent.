import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const MCP_SCOPES = [
  'mcp:read',
  'mcp:messages',
  'mcp:ai',
  'mcp:workflows',
  'mcp:notes',
  'mcp:admin',
] as const;

export type McpScope = (typeof MCP_SCOPES)[number];

export interface McpScopeDefinition {
  scope: McpScope;
  label: string;
  tier: 'read' | 'standard' | 'elevated';
  description: string;
}

export const MCP_SCOPE_CATALOG: McpScopeDefinition[] = [
  {
    scope: 'mcp:read',
    label: 'Dashboard, Chats & Messages (Read)',
    tier: 'read',
    description:
      'View account dashboard stats, WhatsApp connection status, received/sent/held messages, contacts, groups, audit logs, and review queue.',
  },
  {
    scope: 'mcp:messages',
    label: 'Send Messages & Manage Contacts (Write)',
    tier: 'standard',
    description:
      'Send WhatsApp replies via the authorized account, approve/reject held messages, sync directory, and update per-contact agent policies.',
  },
  {
    scope: 'mcp:ai',
    label: 'VibeAgent Provided AI & Reasoning',
    tier: 'standard',
    description:
      'Ask VibeAgent Provided AI (Gemini / Groq) questions, summarize threads, draft suggestions, run escalation/intent checks, or rewrite replies.',
  },
  {
    scope: 'mcp:workflows',
    label: 'Workflows, Homework Tracker & Summaries',
    tier: 'standard',
    description:
      'Read/create/toggle custom workflows, inspect captured #Homework / info entries, and query #LatestHomework.',
  },
  {
    scope: 'mcp:notes',
    label: 'Save Notes Access',
    tier: 'standard',
    description: 'Read, create, update, pin, and delete account Save Notes synced with the website.',
  },
  {
    scope: 'mcp:admin',
    label: 'Safety & Automation Controls',
    tier: 'elevated',
    description:
      'Toggle Emergency Stop, pause/resume automation timers, switch Receive & Save Only Mode, and toggle group chat automation.',
  },
];

export interface AuthorizedAccountSnapshot {
  accountId: string;
  accountName: string;
  phoneNumber: string;
  deviceLabel?: string;
}

export interface RegisteredOAuthClient {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  grantTypes: string[];
  tokenEndpointAuthMethod: 'none';
  scope: string;
  createdAt: number;
}

export interface AuthorizationCodeRecord {
  codeHash: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
  scopes: McpScope[];
  ownerUid: string;
  ownerEmail: string;
  ownerName: string;
  account: AuthorizedAccountSnapshot;
  createdAt: number;
  expiresAt: number;
  used: boolean;
}

export interface OAuthTokenRecord {
  id: string;
  accessTokenHash: string;
  refreshTokenHash: string;
  clientId: string;
  clientName: string;
  scopes: McpScope[];
  ownerUid: string;
  ownerEmail: string;
  ownerName: string;
  account: AuthorizedAccountSnapshot;
  createdAt: number;
  expiresAt: number;
  refreshExpiresAt: number;
  lastUsedAt: number | null;
  revoked: boolean;
  callCount: number;
}

export interface PublicTokenSummary {
  id: string;
  clientId: string;
  clientName: string;
  scopes: McpScope[];
  ownerUid: string;
  ownerEmail: string;
  ownerName: string;
  account: AuthorizedAccountSnapshot;
  createdAt: number;
  expiresAt: number;
  lastUsedAt: number | null;
  revoked: boolean;
  callCount: number;
}

export interface McpCallAuditEntry {
  id: string;
  timestamp: number;
  tokenId: string;
  clientName: string;
  accountName: string;
  toolName: string;
  requiredScope: McpScope;
  status: 'ok' | 'error' | 'denied';
  summary: string;
}

interface PersistedOAuthMcpState {
  version: number;
  clients: RegisteredOAuthClient[];
  tokens: OAuthTokenRecord[];
  audit: McpCallAuditEntry[];
}

export const PLAYGROUND_CLIENT_ID = 'vibeagent-mcp-playground';

const ACCESS_TOKEN_TTL_MS = 60 * 60 * 1000 * 4; // 4 hours
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const AUTH_CODE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_AUDIT_ENTRIES = 150;

function sha256Base64Url(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('base64url');
}

function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

function randomToken(prefix: string, bytes = 32): string {
  return `${prefix}${crypto.randomBytes(bytes).toString('base64url')}`;
}

export function computeS256CodeChallenge(codeVerifier: string): string {
  return sha256Base64Url(codeVerifier);
}

export function isValidCodeVerifier(verifier: string): boolean {
  return /^[A-Za-z0-9\-._~]{43,128}$/.test(verifier);
}

export function verifyPkceS256(codeVerifier: string, expectedChallenge: string): boolean {
  if (!isValidCodeVerifier(codeVerifier) || !expectedChallenge) return false;
  const computed = computeS256CodeChallenge(codeVerifier);
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(expectedChallenge, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isValidRedirectUri(uri: string): boolean {
  if (!uri || typeof uri !== 'string') return false;
  try {
    const parsed = new URL(uri);
    const scheme = parsed.protocol.toLowerCase();
    if (scheme === 'https:') {
      return Boolean(parsed.hostname);
    }
    if (scheme === 'http:') {
      const host = parsed.hostname.toLowerCase();
      return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    }
    // Allow explicit native desktop client callback schemes (e.g. cursor://, claude://, vscode://, mcp://)
    if (['cursor:', 'claude:', 'vscode:', 'mcp:', 'vibeagent:'].includes(scheme)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function parseScopes(scopeInput?: string | string[] | null): McpScope[] {
  const rawList = Array.isArray(scopeInput)
    ? scopeInput
    : typeof scopeInput === 'string'
    ? scopeInput.split(/[\s,]+/)
    : [];
  const validSet = new Set<string>(MCP_SCOPES);
  const picked: McpScope[] = [];
  for (const item of rawList) {
    const clean = item.trim();
    if (validSet.has(clean) && !picked.includes(clean as McpScope)) {
      picked.push(clean as McpScope);
    }
  }
  return picked.length > 0 ? picked : ['mcp:read'];
}

function loadFirebaseProjectId(): string {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      if (parsed.projectId) return parsed.projectId;
    }
  } catch {
    // Fallback below
  }
  return (
    process.env.FIREBASE_PROJECT_ID ||
    'ai-studio-personaconnectai-b529832e-2522-408f-8c7a-c090a00cd9c5'
  );
}

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (Object.keys(cachedCerts).length > 0 && Date.now() < certsExpiresAt) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase public keys (${resp.status}).`);
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = Date.now() + Math.max(60, maxAgeSec) * 1000;
  return cachedCerts;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<{
  uid: string;
  email: string;
  name: string;
}> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    name?: string;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid Firebase token algorithm or key ID.');
  }

  const projectId = loadFirebaseProjectId();
  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.sub || payload.sub.length > 128) {
    throw new Error('Invalid Firebase token subject.');
  }
  if (payload.aud !== projectId) {
    throw new Error('Firebase token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Firebase token issuer mismatch.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase ID token has expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Firebase token issued-at timestamp invalid.');
  }

  const certs = await getFirebasePublicCerts();
  const pem = certs[header.kid];
  if (!pem) {
    throw new Error('Signing certificate not found for Firebase token.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigBuf = Buffer.from(sigB64, 'base64url');
  const validSig = verifier.verify(pem, sigBuf);
  if (!validSig) {
    throw new Error('Firebase ID token signature verification failed.');
  }

  return {
    uid: payload.sub,
    email: payload.email || '',
    name: payload.name || payload.email || 'VibeAgent User',
  };
}

class McpOAuthManager {
  private clients = new Map<string, RegisteredOAuthClient>();
  private authCodes = new Map<string, AuthorizationCodeRecord>();
  private tokens = new Map<string, OAuthTokenRecord>();
  private auditLog: McpCallAuditEntry[] = [];
  private stateFilePath: string;

  constructor() {
    const customPath = process.env.MCP_OAUTH_STATE_FILE;
    this.stateFilePath = customPath
      ? path.resolve(process.cwd(), customPath)
      : path.resolve(process.cwd(), 'data', 'oauth_mcp_state.json');
    this.loadState();
    this.ensureBuiltinPlaygroundClient();
  }

  private ensureBuiltinPlaygroundClient(): void {
    if (!this.clients.has(PLAYGROUND_CLIENT_ID)) {
      this.clients.set(PLAYGROUND_CLIENT_ID, {
        clientId: PLAYGROUND_CLIENT_ID,
        clientName: 'VibeAgent Built-in PKCE Tester',
        redirectUris: [],
        grantTypes: ['authorization_code', 'refresh_token'],
        tokenEndpointAuthMethod: 'none',
        scope: MCP_SCOPES.join(' '),
        createdAt: Date.now(),
      });
    }
  }

  private loadState(): void {
    try {
      if (!fs.existsSync(this.stateFilePath)) return;
      const raw = fs.readFileSync(this.stateFilePath, 'utf8');
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw) as Partial<PersistedOAuthMcpState>;
      if (Array.isArray(parsed.clients)) {
        for (const c of parsed.clients) {
          if (c?.clientId) this.clients.set(c.clientId, c);
        }
      }
      if (Array.isArray(parsed.tokens)) {
        for (const t of parsed.tokens) {
          if (t?.id && t.accessTokenHash) this.tokens.set(t.id, t);
        }
      }
      if (Array.isArray(parsed.audit)) {
        this.auditLog = parsed.audit.slice(0, MAX_AUDIT_ENTRIES);
      }
    } catch {
      // Corrupt state file falls back to clean store
    }
  }

  public persistNow(): void {
    try {
      const dir = path.dirname(this.stateFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const snapshot: PersistedOAuthMcpState = {
        version: 1,
        clients: Array.from(this.clients.values()),
        tokens: Array.from(this.tokens.values()),
        audit: this.auditLog.slice(0, MAX_AUDIT_ENTRIES),
      };
      const tmp = `${this.stateFilePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(snapshot, null, 2), 'utf8');
      fs.renameSync(tmp, this.stateFilePath);
    } catch {
      // Ignore write failures in read-only runtimes
    }
  }

  public registerClient(input: {
    clientName?: string;
    redirectUris: string[];
    scope?: string;
  }): RegisteredOAuthClient {
    const cleanUris = (input.redirectUris || []).map((u) => u.trim()).filter(isValidRedirectUri);
    if (cleanUris.length === 0) {
      throw new Error(
        'At least one valid redirect_uri (https://, http://localhost, http://127.0.0.1, or desktop client scheme) is required.'
      );
    }
    const client: RegisteredOAuthClient = {
      clientId: randomToken('mcp_client_', 14),
      clientName: (input.clientName || 'External AI MCP Client').trim().slice(0, 80),
      redirectUris: cleanUris.slice(0, 10),
      grantTypes: ['authorization_code', 'refresh_token'],
      tokenEndpointAuthMethod: 'none',
      scope: parseScopes(input.scope || MCP_SCOPES.join(' ')).join(' '),
      createdAt: Date.now(),
    };
    this.clients.set(client.clientId, client);
    this.persistNow();
    return client;
  }

  public getClient(clientId: string): RegisteredOAuthClient | undefined {
    return this.clients.get(clientId);
  }

  public validateClientRedirect(clientId: string, redirectUri: string): RegisteredOAuthClient {
    if (!isValidRedirectUri(redirectUri)) {
      throw new Error('Invalid redirect_uri format.');
    }
    const existing = this.clients.get(clientId);
    if (!existing) {
      // Support ad-hoc public MCP clients that pass a valid loopback/https/native redirect URI
      // and register them cleanly once bound
      const autoRegistered: RegisteredOAuthClient = {
        clientId: clientId.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 100) || PLAYGROUND_CLIENT_ID,
        clientName: `AI Client (${clientId.slice(0, 28)})`,
        redirectUris: [redirectUri],
        grantTypes: ['authorization_code', 'refresh_token'],
        tokenEndpointAuthMethod: 'none',
        scope: MCP_SCOPES.join(' '),
        createdAt: Date.now(),
      };
      this.clients.set(autoRegistered.clientId, autoRegistered);
      this.persistNow();
      return autoRegistered;
    }

    if (
      existing.clientId !== PLAYGROUND_CLIENT_ID &&
      existing.redirectUris.length > 0 &&
      !existing.redirectUris.includes(redirectUri)
    ) {
      throw new Error('redirect_uri does not match registered client redirect URIs.');
    }
    return existing;
  }

  public createAuthorizationCode(input: {
    clientId: string;
    redirectUri: string;
    codeChallenge: string;
    codeChallengeMethod: string;
    scopes: McpScope[];
    ownerUid: string;
    ownerEmail: string;
    ownerName: string;
    account: AuthorizedAccountSnapshot;
  }): { code: string; expiresIn: number } {
    if (input.codeChallengeMethod !== 'S256') {
      throw new Error('PKCE code_challenge_method must be S256.');
    }
    if (!input.codeChallenge || !/^[A-Za-z0-9\-_]{43,128}$/.test(input.codeChallenge)) {
      throw new Error('Invalid PKCE S256 code_challenge.');
    }
    this.validateClientRedirect(input.clientId, input.redirectUri);

    const rawCode = randomToken('vaco_', 28);
    const codeHash = sha256Hex(rawCode);
    const now = Date.now();

    this.authCodes.set(codeHash, {
      codeHash,
      clientId: input.clientId,
      redirectUri: input.redirectUri,
      codeChallenge: input.codeChallenge,
      codeChallengeMethod: 'S256',
      scopes: input.scopes.length > 0 ? input.scopes : ['mcp:read'],
      ownerUid: input.ownerUid,
      ownerEmail: input.ownerEmail,
      ownerName: input.ownerName,
      account: {
        accountId: input.account.accountId,
        accountName: input.account.accountName.slice(0, 80),
        phoneNumber: input.account.phoneNumber.slice(0, 32),
        deviceLabel: input.account.deviceLabel?.slice(0, 60),
      },
      createdAt: now,
      expiresAt: now + AUTH_CODE_TTL_MS,
      used: false,
    });

    // Clean expired codes
    for (const [k, rec] of this.authCodes.entries()) {
      if (rec.expiresAt < now || rec.used) {
        this.authCodes.delete(k);
      }
    }

    return { code: rawCode, expiresIn: Math.floor(AUTH_CODE_TTL_MS / 1000) };
  }

  public exchangeAuthorizationCode(input: {
    code: string;
    clientId: string;
    redirectUri: string;
    codeVerifier: string;
  }): {
    access_token: string;
    token_type: 'Bearer';
    expires_in: number;
    refresh_token: string;
    scope: string;
    account: AuthorizedAccountSnapshot;
    tokenSummary: PublicTokenSummary;
  } {
    const codeHash = sha256Hex(input.code);
    const rec = this.authCodes.get(codeHash);
    if (!rec) {
      throw new Error('Authorization code not found or already consumed.');
    }
    if (rec.used) {
      this.authCodes.delete(codeHash);
      throw new Error('Authorization code replay rejected.');
    }
    if (Date.now() > rec.expiresAt) {
      this.authCodes.delete(codeHash);
      throw new Error('Authorization code expired.');
    }
    if (rec.clientId !== input.clientId) {
      throw new Error('client_id does not match authorization code.');
    }
    if (rec.redirectUri !== input.redirectUri) {
      throw new Error('redirect_uri does not match authorization code.');
    }
    if (!verifyPkceS256(input.codeVerifier, rec.codeChallenge)) {
      throw new Error('PKCE code_verifier verification failed.');
    }

    // Consume authorization code immediately (single-use)
    rec.used = true;
    this.authCodes.delete(codeHash);

    const client = this.clients.get(rec.clientId);
    const accessToken = randomToken('vamcp_at_', 32);
    const refreshToken = randomToken('vamcp_rt_', 32);
    const now = Date.now();

    const tokenRecord: OAuthTokenRecord = {
      id: `tok_${now}_${crypto.randomBytes(4).toString('hex')}`,
      accessTokenHash: sha256Hex(accessToken),
      refreshTokenHash: sha256Hex(refreshToken),
      clientId: rec.clientId,
      clientName: client?.clientName || rec.clientId,
      scopes: rec.scopes,
      ownerUid: rec.ownerUid,
      ownerEmail: rec.ownerEmail,
      ownerName: rec.ownerName,
      account: rec.account,
      createdAt: now,
      expiresAt: now + ACCESS_TOKEN_TTL_MS,
      refreshExpiresAt: now + REFRESH_TOKEN_TTL_MS,
      lastUsedAt: null,
      revoked: false,
      callCount: 0,
    };

    this.tokens.set(tokenRecord.id, tokenRecord);
    this.persistNow();

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
      refresh_token: refreshToken,
      scope: tokenRecord.scopes.join(' '),
      account: tokenRecord.account,
      tokenSummary: this.toPublicTokenSummary(tokenRecord),
    };
  }

  public refreshAccessToken(input: {
    refreshToken: string;
    clientId?: string;
  }): {
    access_token: string;
    token_type: 'Bearer';
    expires_in: number;
    refresh_token: string;
    scope: string;
    account: AuthorizedAccountSnapshot;
  } {
    const rtHash = sha256Hex(input.refreshToken);
    const found = Array.from(this.tokens.values()).find((t) => t.refreshTokenHash === rtHash);
    if (!found || found.revoked) {
      throw new Error('Refresh token is invalid or revoked.');
    }
    if (Date.now() > found.refreshExpiresAt) {
      throw new Error('Refresh token expired.');
    }
    if (input.clientId && input.clientId !== found.clientId) {
      throw new Error('client_id mismatch on refresh_token grant.');
    }

    const nextAccess = randomToken('vamcp_at_', 32);
    const nextRefresh = randomToken('vamcp_rt_', 32);
    const now = Date.now();
    found.accessTokenHash = sha256Hex(nextAccess);
    found.refreshTokenHash = sha256Hex(nextRefresh);
    found.expiresAt = now + ACCESS_TOKEN_TTL_MS;
    found.refreshExpiresAt = now + REFRESH_TOKEN_TTL_MS;
    this.persistNow();

    return {
      access_token: nextAccess,
      token_type: 'Bearer',
      expires_in: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
      refresh_token: nextRefresh,
      scope: found.scopes.join(' '),
      account: found.account,
    };
  }

  public verifyAccessToken(rawToken: string): OAuthTokenRecord | null {
    if (!rawToken || typeof rawToken !== 'string') return null;
    const hash = sha256Hex(rawToken.trim());
    const found = Array.from(this.tokens.values()).find((t) => t.accessTokenHash === hash);
    if (!found || found.revoked) return null;
    if (Date.now() > found.expiresAt) return null;
    return found;
  }

  public markTokenUsed(tokenId: string): void {
    const found = this.tokens.get(tokenId);
    if (!found) return;
    found.lastUsedAt = Date.now();
    found.callCount = (found.callCount || 0) + 1;
    this.persistNow();
  }

  public revokeToken(tokenOrId: string): boolean {
    if (!tokenOrId) return false;
    const direct = this.tokens.get(tokenOrId);
    if (direct) {
      direct.revoked = true;
      this.persistNow();
      return true;
    }
    const hash = sha256Hex(tokenOrId.trim());
    const bySecret = Array.from(this.tokens.values()).find(
      (t) => t.accessTokenHash === hash || t.refreshTokenHash === hash
    );
    if (!bySecret) return false;
    bySecret.revoked = true;
    this.persistNow();
    return true;
  }

  public deleteTokenRecord(tokenId: string): boolean {
    const removed = this.tokens.delete(tokenId);
    if (removed) this.persistNow();
    return removed;
  }

  public toPublicTokenSummary(t: OAuthTokenRecord): PublicTokenSummary {
    return {
      id: t.id,
      clientId: t.clientId,
      clientName: t.clientName,
      scopes: t.scopes,
      ownerUid: t.ownerUid,
      ownerEmail: t.ownerEmail,
      ownerName: t.ownerName,
      account: t.account,
      createdAt: t.createdAt,
      expiresAt: t.expiresAt,
      lastUsedAt: t.lastUsedAt,
      revoked: t.revoked,
      callCount: t.callCount,
    };
  }

  public listTokens(ownerUid?: string): PublicTokenSummary[] {
    return Array.from(this.tokens.values())
      .filter((t) => (!ownerUid ? true : t.ownerUid === ownerUid))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((t) => this.toPublicTokenSummary(t));
  }

  public listClients(): RegisteredOAuthClient[] {
    return Array.from(this.clients.values()).sort((a, b) => b.createdAt - a.createdAt);
  }

  public recordAudit(entry: Omit<McpCallAuditEntry, 'id' | 'timestamp'>): McpCallAuditEntry {
    const rec: McpCallAuditEntry = {
      ...entry,
      id: `mcpa_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      timestamp: Date.now(),
    };
    this.auditLog.unshift(rec);
    if (this.auditLog.length > MAX_AUDIT_ENTRIES) {
      this.auditLog.pop();
    }
    this.persistNow();
    return rec;
  }

  public getAuditLog(): McpCallAuditEntry[] {
    return this.auditLog.slice(0, MAX_AUDIT_ENTRIES);
  }
}

export const mcpOAuthManager = new McpOAuthManager();

export function buildAuthorizationServerMetadata(origin: string) {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return {
    issuer: cleanOrigin,
    authorization_endpoint: `${cleanOrigin}/oauth/authorize`,
    token_endpoint: `${cleanOrigin}/oauth/token`,
    registration_endpoint: `${cleanOrigin}/oauth/register`,
    revocation_endpoint: `${cleanOrigin}/oauth/revoke`,
    scopes_supported: [...MCP_SCOPES],
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    service_documentation: `${cleanOrigin}/mcp`,
  };
}

export function buildProtectedResourceMetadata(origin: string) {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return {
    resource: `${cleanOrigin}/mcp`,
    authorization_servers: [cleanOrigin],
    scopes_supported: [...MCP_SCOPES],
    bearer_methods_supported: ['header'],
    resource_name: 'VibeAgent WhatsApp & AI MCP Server (50 Tools)',
  };
}

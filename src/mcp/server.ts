import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { redactText } from '../security/redactor.js';
import {
  buildAuthorizationServerMetadata,
  buildProtectedResourceMetadata,
  mcpOAuthManager,
  MCP_SCOPE_CATALOG,
  MCP_SCOPES,
  parseScopes,
  PLAYGROUND_CLIENT_ID,
  verifyFirebaseIdToken,
  type OAuthTokenRecord,
} from './oauth.js';
import {
  MCP_TOOLS,
  MCP_TOOLS_BY_NAME,
  serializeMcpToolCatalogItem,
  serializeMcpToolForProtocol,
} from './tools.js';
import { agentStore } from '../dashboard/store.js';

const MCP_PROTOCOL_VERSION = '2025-03-26';

const activeSseSessions = new Map<
  string,
  {
    sessionId: string;
    tokenId: string;
    res: Response;
  }
>();

function resolveRequestOrigin(req: Request): string {
  const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined)
    ?.split(',')[0]
    ?.trim();
  const hostHeader = (req.headers['x-forwarded-host'] as string | undefined)
    ?.split(',')[0]
    ?.trim();
  const proto = protoHeader || req.protocol || 'http';
  const host = hostHeader || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function mcpCorsMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Accept'
  );
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Mcp-Session-Id, WWW-Authenticate, Cache-Control'
  );
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

function sendJsonRpcResult(id: any, result: unknown) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    result,
  };
}

function sendJsonRpcError(id: any, code: number, message: string, data?: unknown) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: {
      code,
      message,
      ...(data !== undefined ? { data } : {}),
    },
  };
}

async function handleJsonRpcMessage(
  msg: any,
  token: OAuthTokenRecord,
  origin: string
): Promise<any | null> {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return sendJsonRpcError(msg?.id, -32600, 'Invalid JSON-RPC 2.0 request.');
  }

  const { id, method, params } = msg;

  // Notifications without id do not require a JSON-RPC response body
  if (id === undefined && method.startsWith('notifications/')) {
    return null;
  }

  if (method === 'notifications/initialized') {
    return id !== undefined ? sendJsonRpcResult(id, {}) : null;
  }

  if (method === 'ping') {
    return sendJsonRpcResult(id, {});
  }

  if (method === 'initialize') {
    return sendJsonRpcResult(id, {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {
        tools: { listChanged: false },
        resources: { subscribe: false, listChanged: false },
        prompts: { listChanged: false },
      },
      serverInfo: {
        name: 'vibeagent-whatsapp-mcp',
        version: '1.0.0',
        title: 'VibeAgent WhatsApp & AI MCP Server (50 Tools)',
      },
      instructions:
        `Authorized via OAuth 2.0 + PKCE for VibeAgent account "${token.account.accountName}" (${token.account.phoneNumber || 'unpaired'}). Granted scopes: ${token.scopes.join(', ')}. Use ask_vibeagent_ai for VibeAgent Provided AI, list_received_messages/list_sent_messages/get_account_dashboard for telemetry & messages, and send_whatsapp_message/reply_to_contact to reply after authorization.`,
      _meta: {
        account: token.account,
        grantedScopes: token.scopes,
        toolCount: MCP_TOOLS.length,
        oauthIssuer: origin,
      },
    });
  }

  if (method === 'tools/list') {
    return sendJsonRpcResult(id, {
      tools: MCP_TOOLS.map(serializeMcpToolForProtocol),
      _meta: {
        totalTools: MCP_TOOLS.length,
        grantedScopes: token.scopes,
      },
    });
  }

  if (method === 'tools/call') {
    const toolName = String(params?.name || '').trim();
    const args = (params?.arguments && typeof params.arguments === 'object'
      ? params.arguments
      : {}) as Record<string, any>;

    const tool = MCP_TOOLS_BY_NAME.get(toolName);
    if (!tool) {
      mcpOAuthManager.recordAudit({
        tokenId: token.id,
        clientName: token.clientName,
        accountName: token.account.accountName,
        toolName: toolName || 'unknown',
        requiredScope: 'mcp:read',
        status: 'error',
        summary: `Unknown tool requested: ${toolName}`,
      });
      return sendJsonRpcError(id, -32601, `Unknown MCP tool "${toolName}".`);
    }

    if (!token.scopes.includes(tool.requiredScope)) {
      mcpOAuthManager.recordAudit({
        tokenId: token.id,
        clientName: token.clientName,
        accountName: token.account.accountName,
        toolName: tool.name,
        requiredScope: tool.requiredScope,
        status: 'denied',
        summary: `Insufficient OAuth scope (requires ${tool.requiredScope}; granted: ${token.scopes.join(', ')})`,
      });
      return sendJsonRpcResult(id, {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                error: 'insufficient_scope',
                tool: tool.name,
                requiredScope: tool.requiredScope,
                grantedScopes: token.scopes,
                message: `Your OAuth 2.0 token lacks scope "${tool.requiredScope}" required for tool "${tool.name}". Re-authorize via /oauth/authorize including "${tool.requiredScope}".`,
              },
              null,
              2
            ),
          },
        ],
        isError: true,
      });
    }

    try {
      mcpOAuthManager.markTokenUsed(token.id);
      const output = await tool.handler(args, {
        account: token.account,
        grantedScopes: token.scopes,
        clientName: token.clientName,
      });
      mcpOAuthManager.recordAudit({
        tokenId: token.id,
        clientName: token.clientName,
        accountName: token.account.accountName,
        toolName: tool.name,
        requiredScope: tool.requiredScope,
        status: 'ok',
        summary: `Executed successfully (${tool.category})`,
      });
      return sendJsonRpcResult(id, {
        content: [
          {
            type: 'text',
            text: typeof output === 'string' ? output : JSON.stringify(output, null, 2),
          },
        ],
        isError: false,
      });
    } catch (err: any) {
      const errMsg = redactText(err?.message || 'Tool execution error');
      mcpOAuthManager.recordAudit({
        tokenId: token.id,
        clientName: token.clientName,
        accountName: token.account.accountName,
        toolName: tool.name,
        requiredScope: tool.requiredScope,
        status: 'error',
        summary: errMsg,
      });
      return sendJsonRpcResult(id, {
        content: [{ type: 'text', text: JSON.stringify({ error: errMsg }, null, 2) }],
        isError: true,
      });
    }
  }

  if (method === 'resources/list') {
    return sendJsonRpcResult(id, {
      resources: [
        {
          uri: 'vibeagent://account/dashboard',
          name: 'Account Live Dashboard',
          description: 'Live snapshot of authorized WhatsApp account status, stats, and automation flags.',
          mimeType: 'application/json',
        },
        {
          uri: 'vibeagent://messages/received',
          name: 'Received WhatsApp Messages',
          description: 'Recent inbound WhatsApp messages received on this account.',
          mimeType: 'application/json',
        },
        {
          uri: 'vibeagent://messages/sent',
          name: 'Sent WhatsApp Messages',
          description: 'Recent replies sent from this account.',
          mimeType: 'application/json',
        },
        {
          uri: 'vibeagent://notes/saved',
          name: 'Saved Account Notes',
          description: 'Notes captured from WhatsApp Save Notes or saved on the website.',
          mimeType: 'application/json',
        },
      ],
    });
  }

  if (method === 'resources/read') {
    const uri = String(params?.uri || '');
    if (!token.scopes.includes('mcp:read')) {
      return sendJsonRpcError(id, -32003, 'Scope mcp:read is required to read MCP resources.');
    }
    let payload: unknown = null;
    if (uri === 'vibeagent://account/dashboard') {
      payload = await MCP_TOOLS_BY_NAME.get('get_account_dashboard')!.handler({}, {
        account: token.account,
        grantedScopes: token.scopes,
        clientName: token.clientName,
      });
    } else if (uri === 'vibeagent://messages/received') {
      payload = await MCP_TOOLS_BY_NAME.get('list_received_messages')!.handler(
        { limit: 50 },
        { account: token.account, grantedScopes: token.scopes, clientName: token.clientName }
      );
    } else if (uri === 'vibeagent://messages/sent') {
      payload = await MCP_TOOLS_BY_NAME.get('list_sent_messages')!.handler(
        { limit: 50 },
        { account: token.account, grantedScopes: token.scopes, clientName: token.clientName }
      );
    } else if (uri === 'vibeagent://notes/saved') {
      payload = { notes: agentStore.savedNotes };
    } else {
      return sendJsonRpcError(id, -32602, `Resource not found: ${uri}`);
    }
    return sendJsonRpcResult(id, {
      contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(payload, null, 2) }],
    });
  }

  if (method === 'prompts/list') {
    return sendJsonRpcResult(id, {
      prompts: [
        {
          name: 'triage_whatsapp_inbox',
          description: 'Review received, held, and urgent messages on the authorized WhatsApp account.',
          arguments: [],
        },
        {
          name: 'reply_with_vibeagent_ai',
          description: 'Ask VibeAgent Provided AI to draft a context-aware reply before sending.',
          arguments: [
            { name: 'contact', description: 'Phone or name of recipient', required: true },
            { name: 'goal', description: 'What you want the reply to communicate', required: true },
          ],
        },
      ],
    });
  }

  if (method === 'prompts/get') {
    const pName = String(params?.name || '');
    if (pName === 'triage_whatsapp_inbox') {
      return sendJsonRpcResult(id, {
        description: 'Triage unread, held, and important WhatsApp conversations.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: 'Inspect get_account_dashboard, list_held_messages, and list_received_messages to summarize urgent items, homework captures, and suggest next actions.',
            },
          },
        ],
      });
    }
    if (pName === 'reply_with_vibeagent_ai') {
      const contact = String(params?.arguments?.contact || 'contact');
      const goal = String(params?.arguments?.goal || 'helpful response');
      return sendJsonRpcResult(id, {
        description: 'Draft and send a reply using VibeAgent Provided AI or direct WhatsApp delivery.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Look up get_conversation_thread for "${contact}", draft a reply with generate_ai_reply matching goal "${goal}", then deliver with send_whatsapp_message if appropriate.`,
            },
          },
        ],
      });
    }
    return sendJsonRpcError(id, -32602, `Unknown prompt: ${pName}`);
  }

  return sendJsonRpcError(id, -32601, `Unsupported MCP method "${method}".`);
}

function authenticateMcpBearer(req: Request, res: Response): OAuthTokenRecord | null {
  const origin = resolveRequestOrigin(req);
  const auth = req.headers.authorization || '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  const rawToken = match?.[1]?.trim();

  if (!rawToken) {
    res.setHeader(
      'WWW-Authenticate',
      `Bearer realm="VibeAgent MCP", resource_metadata="${origin}/.well-known/oauth-protected-resource", error="invalid_token"`
    );
    res.status(401).json({
      error: 'unauthorized',
      error_description: 'Missing OAuth 2.0 PKCE Bearer access token.',
      authorization_server_metadata: `${origin}/.well-known/oauth-authorization-server`,
      protected_resource_metadata: `${origin}/.well-known/oauth-protected-resource`,
    });
    return null;
  }

  const record = mcpOAuthManager.verifyAccessToken(rawToken);
  if (!record) {
    res.setHeader(
      'WWW-Authenticate',
      `Bearer realm="VibeAgent MCP", resource_metadata="${origin}/.well-known/oauth-protected-resource", error="invalid_token"`
    );
    res.status(401).json({
      error: 'invalid_token',
      error_description: 'Access token is invalid, expired, or revoked.',
    });
    return null;
  }

  return record;
}

// =========================================================================
// Public OAuth Discovery + PKCE Token + Streamable HTTP MCP Router
// =========================================================================
export const mcpPublicRouter = Router();
mcpPublicRouter.use(mcpCorsMiddleware);

mcpPublicRouter.get('/.well-known/oauth-protected-resource', (req: Request, res: Response) => {
  res.json(buildProtectedResourceMetadata(resolveRequestOrigin(req)));
});

mcpPublicRouter.get('/.well-known/oauth-protected-resource/mcp', (req: Request, res: Response) => {
  res.json(buildProtectedResourceMetadata(resolveRequestOrigin(req)));
});

mcpPublicRouter.get('/.well-known/oauth-authorization-server', (req: Request, res: Response) => {
  res.json(buildAuthorizationServerMetadata(resolveRequestOrigin(req)));
});

mcpPublicRouter.post('/oauth/register', (req: Request, res: Response) => {
  try {
    const body = req.body ?? {};
    const redirectUris = Array.isArray(body.redirect_uris)
      ? body.redirect_uris.map(String)
      : [];
    const client = mcpOAuthManager.registerClient({
      clientName: typeof body.client_name === 'string' ? body.client_name : undefined,
      redirectUris,
      scope: typeof body.scope === 'string' ? body.scope : undefined,
    });
    res.status(201).json({
      client_id: client.clientId,
      client_name: client.clientName,
      redirect_uris: client.redirectUris,
      grant_types: client.grantTypes,
      token_endpoint_auth_method: client.tokenEndpointAuthMethod,
      scope: client.scope,
      client_id_issued_at: Math.floor(client.createdAt / 1000),
    });
  } catch (err: any) {
    res.status(400).json({
      error: 'invalid_client_metadata',
      error_description: redactText(err?.message || 'Client registration failed.'),
    });
  }
});

mcpPublicRouter.post('/oauth/token', (req: Request, res: Response) => {
  const body = req.body ?? {};
  const grantType = String(body.grant_type || '').trim();

  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');

  if (grantType === 'authorization_code') {
    const code = String(body.code || '').trim();
    const redirectUri = String(body.redirect_uri || '').trim();
    const clientId = String(body.client_id || PLAYGROUND_CLIENT_ID).trim();
    const codeVerifier = String(body.code_verifier || '').trim();

    if (!code || !redirectUri || !codeVerifier) {
      res.status(400).json({
        error: 'invalid_request',
        error_description:
          'code, redirect_uri, client_id, and PKCE code_verifier are all required.',
      });
      return;
    }

    try {
      const result = mcpOAuthManager.exchangeAuthorizationCode({
        code,
        redirectUri,
        clientId,
        codeVerifier,
      });
      agentStore.log(
        'security',
        'info',
        `MCP_OAUTH_AUTHORIZED: Issued PKCE access token to "${result.tokenSummary.clientName}" for account "${result.account.accountName}" (${result.scope}).`
      );
      res.json({
        access_token: result.access_token,
        token_type: result.token_type,
        expires_in: result.expires_in,
        refresh_token: result.refresh_token,
        scope: result.scope,
        account: result.account,
      });
      return;
    } catch (err: any) {
      res.status(400).json({
        error: 'invalid_grant',
        error_description: redactText(err?.message || 'PKCE code exchange failed.'),
      });
      return;
    }
  }

  if (grantType === 'refresh_token') {
    const refreshToken = String(body.refresh_token || '').trim();
    const clientId = typeof body.client_id === 'string' ? body.client_id.trim() : undefined;
    if (!refreshToken) {
      res.status(400).json({
        error: 'invalid_request',
        error_description: 'refresh_token is required.',
      });
      return;
    }
    try {
      const refreshed = mcpOAuthManager.refreshAccessToken({ refreshToken, clientId });
      res.json(refreshed);
      return;
    } catch (err: any) {
      res.status(400).json({
        error: 'invalid_grant',
        error_description: redactText(err?.message || 'Refresh token invalid.'),
      });
      return;
    }
  }

  res.status(400).json({
    error: 'unsupported_grant_type',
    error_description: 'Supported grant_type values: authorization_code (with PKCE S256), refresh_token.',
  });
});

mcpPublicRouter.post('/oauth/revoke', (req: Request, res: Response) => {
  const token = String(req.body?.token || '').trim();
  if (token) {
    mcpOAuthManager.revokeToken(token);
  }
  res.status(200).json({ revoked: true });
});

mcpPublicRouter.post('/mcp', async (req: Request, res: Response) => {
  const token = authenticateMcpBearer(req, res);
  if (!token) return;

  const origin = resolveRequestOrigin(req);
  const incomingSessionId = req.headers['mcp-session-id'] as string | undefined;
  const sessionId = incomingSessionId || `mcps_${crypto.randomBytes(12).toString('hex')}`;
  res.setHeader('Mcp-Session-Id', sessionId);
  res.setHeader('MCP-Protocol-Version', MCP_PROTOCOL_VERSION);

  const payload = req.body;
  if (Array.isArray(payload)) {
    const responses: any[] = [];
    for (const item of payload) {
      const out = await handleJsonRpcMessage(item, token, origin);
      if (out !== null) responses.push(out);
    }
    if (responses.length === 0) {
      res.status(202).end();
      return;
    }
    res.json(responses);
    return;
  }

  const out = await handleJsonRpcMessage(payload, token, origin);
  if (out === null) {
    res.status(202).end();
    return;
  }
  res.json(out);
});

mcpPublicRouter.get('/mcp', (req: Request, res: Response) => {
  const token = authenticateMcpBearer(req, res);
  if (!token) return;

  const sessionId =
    (req.headers['mcp-session-id'] as string | undefined) ||
    `mcps_${crypto.randomBytes(12).toString('hex')}`;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('Mcp-Session-Id', sessionId);
  res.flushHeaders?.();

  activeSseSessions.set(sessionId, { sessionId, tokenId: token.id, res });
  res.write(
    `event: ready\ndata: ${JSON.stringify({
      sessionId,
      protocolVersion: MCP_PROTOCOL_VERSION,
      account: token.account,
      scopes: token.scopes,
      toolCount: MCP_TOOLS.length,
    })}\n\n`
  );

  const ping = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(ping);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(ping);
    activeSseSessions.delete(sessionId);
  });
});

mcpPublicRouter.delete('/mcp', (req: Request, res: Response) => {
  const token = authenticateMcpBearer(req, res);
  if (!token) return;

  const sessionId = req.headers['mcp-session-id'] as string | undefined;
  if (sessionId && activeSseSessions.has(sessionId)) {
    const sess = activeSseSessions.get(sessionId);
    activeSseSessions.delete(sessionId);
    try {
      sess?.res.end();
    } catch {
      // Ignore
    }
  }
  res.status(200).json({ closed: true });
});

// =========================================================================
// Dashboard API Router (/api/mcp/*) for Owner Consent, Audit & Tool Testing
// =========================================================================
export const mcpDashboardRouter = Router();

mcpDashboardRouter.get('/status', (req: Request, res: Response) => {
  const origin = resolveRequestOrigin(req);
  const ownerUid = typeof req.query.ownerUid === 'string' ? req.query.ownerUid : undefined;
  res.json({
    protocolVersion: MCP_PROTOCOL_VERSION,
    totalTools: MCP_TOOLS.length,
    endpoints: {
      mcpEndpoint: `${origin}/mcp`,
      oauthProtectedResource: `${origin}/.well-known/oauth-protected-resource`,
      oauthAuthorizationServer: `${origin}/.well-known/oauth-authorization-server`,
      authorizeEndpoint: `${origin}/oauth/authorize`,
      tokenEndpoint: `${origin}/oauth/token`,
      registrationEndpoint: `${origin}/oauth/register`,
      revocationEndpoint: `${origin}/oauth/revoke`,
    },
    scopes: MCP_SCOPE_CATALOG,
    tools: MCP_TOOLS.map(serializeMcpToolCatalogItem),
    clients: mcpOAuthManager.listClients(),
    tokens: mcpOAuthManager.listTokens(ownerUid),
    auditLog: mcpOAuthManager.getAuditLog(),
  });
});

mcpDashboardRouter.post('/oauth/approve', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization || '';
  const headerToken = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const idToken = headerToken || (typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '');

  const body = req.body ?? {};
  let verifiedUser: { uid: string; email: string; name: string } = {
    uid: String(body.ownerUid || 'vibe_workspace_owner').trim().slice(0, 80) || 'vibe_workspace_owner',
    email: String(body.ownerEmail || 'owner@vibeagent.local').trim().slice(0, 160),
    name: String(body.ownerName || 'Workspace Owner').trim().slice(0, 80),
  };

  if (idToken) {
    try {
      verifiedUser = await verifyFirebaseIdToken(idToken);
    } catch (err: any) {
      res.status(401).json({ error: redactText(err?.message || 'Invalid authorization token.') });
      return;
    }
  }
  const clientId = String(body.clientId || PLAYGROUND_CLIENT_ID).trim();
  const redirectUri = String(body.redirectUri || '').trim();
  const codeChallenge = String(body.codeChallenge || '').trim();
  const codeChallengeMethod = String(body.codeChallengeMethod || '').trim();
  const state = typeof body.state === 'string' ? body.state : '';
  const scopes = parseScopes(Array.isArray(body.scopes) ? body.scopes : body.scope);
  const account = body.account ?? {};

  if (!account?.accountId || !account?.accountName) {
    res.status(400).json({ error: 'Please select a VibeAgent account to grant access to.' });
    return;
  }

  try {
    const issued = mcpOAuthManager.createAuthorizationCode({
      clientId,
      redirectUri,
      codeChallenge,
      codeChallengeMethod,
      scopes,
      ownerUid: verifiedUser.uid,
      ownerEmail: verifiedUser.email,
      ownerName: verifiedUser.name,
      account: {
        accountId: String(account.accountId),
        accountName: String(account.accountName),
        phoneNumber: String(account.phoneNumber || ''),
        deviceLabel: typeof account.deviceLabel === 'string' ? account.deviceLabel : undefined,
      },
    });

    const redirectUrl = new URL(redirectUri);
    redirectUrl.searchParams.set('code', issued.code);
    if (state) redirectUrl.searchParams.set('state', state);

    agentStore.log(
      'security',
      'info',
      `MCP_OAUTH_CODE_ISSUED: User ${verifiedUser.email || verifiedUser.uid} authorized client "${clientId}" on account "${account.accountName}" (${scopes.join(', ')}).`
    );

    res.json({
      success: true,
      code: issued.code,
      expiresIn: issued.expiresIn,
      redirectTo: redirectUrl.toString(),
      scopes,
    });
  } catch (err: any) {
    res.status(400).json({ error: redactText(err?.message || 'Failed to issue authorization code.') });
  }
});

mcpDashboardRouter.delete('/tokens/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const revoked = mcpOAuthManager.revokeToken(id);
  const deleted = mcpOAuthManager.deleteTokenRecord(id);
  if (!revoked && !deleted) {
    res.status(404).json({ error: 'Token not found.' });
    return;
  }
  agentStore.log('security', 'warn', `MCP_TOKEN_REVOKED: Owner revoked MCP OAuth token ${id}.`);
  res.json({ success: true, tokens: mcpOAuthManager.listTokens() });
});

mcpDashboardRouter.post('/tools/:name/test', async (req: Request, res: Response) => {
  const { name } = req.params;
  const tool = MCP_TOOLS_BY_NAME.get(name);
  if (!tool) {
    res.status(404).json({ error: `MCP tool "${name}" not found.` });
    return;
  }

  const args = (req.body?.arguments && typeof req.body.arguments === 'object'
    ? req.body.arguments
    : {}) as Record<string, any>;
  const account = req.body?.account ?? {
    accountId: 'owner_console',
    accountName: 'Owner Console',
    phoneNumber: '',
  };

  try {
    const result = await tool.handler(args, {
      account: {
        accountId: String(account.accountId || 'owner_console'),
        accountName: String(account.accountName || 'Owner Console'),
        phoneNumber: String(account.phoneNumber || ''),
      },
      grantedScopes: [...MCP_SCOPES],
      clientName: 'VibeAgent Owner Console Tester',
    });
    res.json({ success: true, tool: tool.name, requiredScope: tool.requiredScope, result });
  } catch (err: any) {
    res.status(400).json({
      success: false,
      tool: tool.name,
      error: redactText(err?.message || 'Tool execution failed.'),
    });
  }
});

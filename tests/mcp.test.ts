import { describe, test } from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import http from 'node:http';
import express from 'express';
import { MCP_TOOLS, MCP_TOOLS_BY_NAME } from '../src/mcp/tools.js';
import {
  computeS256CodeChallenge,
  mcpOAuthManager,
  MCP_SCOPES,
} from '../src/mcp/oauth.js';
import { mcpPublicRouter } from '../src/mcp/server.js';
import { agentStore } from '../src/dashboard/store.js';

function startTestMcpServer(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(mcpPublicRouter);

  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}

describe('PKCE OAuth 2.0 & 50-Tool MCP Server Suite', () => {
  test('registers exactly 50 unique MCP tools with valid accessibility scopes and schemas', () => {
    assert.strictEqual(MCP_TOOLS.length, 50, `Expected 50 MCP tools, found ${MCP_TOOLS.length}`);
    assert.strictEqual(MCP_TOOLS_BY_NAME.size, 50, 'Expected all 50 MCP tool names to be unique');

    const validScopes = new Set<string>(MCP_SCOPES);
    for (const tool of MCP_TOOLS) {
      assert.ok(tool.name.length > 0);
      assert.ok(tool.description.length > 10);
      assert.ok(
        validScopes.has(tool.requiredScope),
        `Tool ${tool.name} has invalid scope ${tool.requiredScope}`
      );
      assert.strictEqual(tool.inputSchema.type, 'object');
    }
  });

  test('full OAuth 2.0 PKCE S256 discovery, client registration, token exchange, scope enforcement & MCP execution', async () => {
    const srv = await startTestMcpServer();
    const createdTokenIds: string[] = [];
    const createdNoteIds: string[] = [];
    const syntheticMsgMarker = `MCP_TEST_${Date.now()}`;
    const prevLogs = [...agentStore.logs];

    try {
      // 1. OAuth Discovery Metadata (RFC 8414 & RFC 9728)
      const authMetaResp = await fetch(`${srv.baseUrl}/.well-known/oauth-authorization-server`);
      assert.strictEqual(authMetaResp.status, 200);
      const authMeta = (await authMetaResp.json()) as any;
      assert.deepStrictEqual(authMeta.code_challenge_methods_supported, ['S256']);
      assert.ok(authMeta.authorization_endpoint.endsWith('/oauth/authorize'));
      assert.ok(authMeta.token_endpoint.endsWith('/oauth/token'));

      const prMetaResp = await fetch(`${srv.baseUrl}/.well-known/oauth-protected-resource`);
      assert.strictEqual(prMetaResp.status, 200);
      const prMeta = (await prMetaResp.json()) as any;
      assert.strictEqual(prMeta.resource, `${srv.baseUrl}/mcp`);

      // 2. Dynamic Client Registration (reject unsafe scheme, accept loopback)
      const badReg = await fetch(`${srv.baseUrl}/oauth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_name: 'Unsafe Client',
          redirect_uris: ['javascript:alert(1)'],
        }),
      });
      assert.strictEqual(badReg.status, 400);

      const goodReg = await fetch(`${srv.baseUrl}/oauth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_name: 'Claude Desktop Test Client',
          redirect_uris: ['http://localhost:43210/callback'],
        }),
      });
      assert.strictEqual(goodReg.status, 201);
      const regClient = (await goodReg.json()) as { client_id: string };
      assert.ok(regClient.client_id.startsWith('mcp_client_'));

      // 3. Unauthenticated /mcp returns 401 + WWW-Authenticate protected resource header
      const unauthMcp = await fetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });
      assert.strictEqual(unauthMcp.status, 401);
      assert.ok(
        unauthMcp.headers.get('www-authenticate')?.includes('.well-known/oauth-protected-resource')
      );

      // 4. Issue read-only PKCE S256 authorization code and verify wrong verifier fails
      const verifierRead = crypto.randomBytes(32).toString('base64url');
      const challengeRead = computeS256CodeChallenge(verifierRead);
      const readAuth = mcpOAuthManager.createAuthorizationCode({
        clientId: regClient.client_id,
        redirectUri: 'http://localhost:43210/callback',
        codeChallenge: challengeRead,
        codeChallengeMethod: 'S256',
        scopes: ['mcp:read'],
        ownerUid: 'test_owner_uid',
        ownerEmail: 'owner@example.com',
        ownerName: 'Test Owner',
        account: {
          accountId: 'acc_test_1',
          accountName: 'Primary WhatsApp',
          phoneNumber: '+8801938463001',
        },
      });

      const wrongVerifierExchange = await fetch(`${srv.baseUrl}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          code: readAuth.code,
          redirect_uri: 'http://localhost:43210/callback',
          client_id: regClient.client_id,
          code_verifier: crypto.randomBytes(32).toString('base64url'),
        }),
      });
      assert.strictEqual(wrongVerifierExchange.status, 400);

      // Correct verifier succeeds
      const readTokenResp = await fetch(`${srv.baseUrl}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          code: readAuth.code,
          redirect_uri: 'http://localhost:43210/callback',
          client_id: regClient.client_id,
          code_verifier: verifierRead,
        }),
      });
      assert.strictEqual(readTokenResp.status, 200);
      const readTokenData = (await readTokenResp.json()) as any;
      assert.ok(readTokenData.access_token.startsWith('vamcp_at_'));
      const readSummary = mcpOAuthManager.verifyAccessToken(readTokenData.access_token);
      if (readSummary) createdTokenIds.push(readSummary.id);

      // Code replay must fail
      const replayResp = await fetch(`${srv.baseUrl}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          code: readAuth.code,
          redirect_uri: 'http://localhost:43210/callback',
          client_id: regClient.client_id,
          code_verifier: verifierRead,
        }),
      });
      assert.strictEqual(replayResp.status, 400);

      // Read-only token can list 50 tools & call dashboard, but is blocked from send_whatsapp_message
      const listResp = await fetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${readTokenData.access_token}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
      });
      const listJson = (await listResp.json()) as any;
      assert.strictEqual(listJson.result.tools.length, 50);

      const deniedCall = await fetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${readTokenData.access_token}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'send_whatsapp_message',
            arguments: { to: '8801700000001', message: 'Should be denied' },
          },
        }),
      });
      const deniedJson = (await deniedCall.json()) as any;
      assert.strictEqual(deniedJson.result.isError, true);
      assert.ok(deniedJson.result.content[0].text.includes('insufficient_scope'));

      // 5. Full-scope PKCE token executes read, write, AI check, notes, and revocation cleanly
      const verifierFull = crypto.randomBytes(32).toString('base64url');
      const challengeFull = computeS256CodeChallenge(verifierFull);
      const fullAuth = mcpOAuthManager.createAuthorizationCode({
        clientId: regClient.client_id,
        redirectUri: 'http://localhost:43210/callback',
        codeChallenge: challengeFull,
        codeChallengeMethod: 'S256',
        scopes: [...MCP_SCOPES],
        ownerUid: 'test_owner_uid',
        ownerEmail: 'owner@example.com',
        ownerName: 'Test Owner',
        account: {
          accountId: 'acc_test_1',
          accountName: 'Primary WhatsApp',
          phoneNumber: '+8801938463001',
        },
      });

      const fullTokenResp = await fetch(`${srv.baseUrl}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          code: fullAuth.code,
          redirect_uri: 'http://localhost:43210/callback',
          client_id: regClient.client_id,
          code_verifier: verifierFull,
        }),
      });
      assert.strictEqual(fullTokenResp.status, 200);
      const fullTokenData = (await fullTokenResp.json()) as any;
      const fullRec = mcpOAuthManager.verifyAccessToken(fullTokenData.access_token);
      if (fullRec) createdTokenIds.push(fullRec.id);

      // Call get_account_dashboard
      const dashResp = await fetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${fullTokenData.access_token}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 10,
          method: 'tools/call',
          params: { name: 'get_account_dashboard', arguments: {} },
        }),
      });
      const dashJson = (await dashResp.json()) as any;
      assert.strictEqual(dashJson.result.isError, false);
      const parsedDash = JSON.parse(dashJson.result.content[0].text);
      assert.strictEqual(parsedDash.authorizedAccount.accountName, 'Primary WhatsApp');

      // Call send_whatsapp_message (logs outbound while WhatsApp offline)
      const sendResp = await fetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${fullTokenData.access_token}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 11,
          method: 'tools/call',
          params: {
            name: 'send_whatsapp_message',
            arguments: {
              to: '8801711112222',
              message: `${syntheticMsgMarker} hello via MCP`,
              reason: syntheticMsgMarker,
            },
          },
        }),
      });
      const sendJson = (await sendResp.json()) as any;
      assert.strictEqual(sendJson.result.isError, false);
      const parsedSend = JSON.parse(sendJson.result.content[0].text);
      assert.strictEqual(parsedSend.success, true);

      // Call save_note & list_saved_notes
      const noteId = `mcp_note_${Date.now()}`;
      createdNoteIds.push(noteId);
      const noteResp = await fetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${fullTokenData.access_token}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 12,
          method: 'tools/call',
          params: {
            name: 'save_note',
            arguments: { id: noteId, title: 'MCP Note Test', content: 'Saved over PKCE MCP' },
          },
        }),
      });
      const noteJson = (await noteResp.json()) as any;
      assert.strictEqual(noteJson.result.isError, false);

      // Call check_message_escalation (mcp:ai)
      const escResp = await fetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${fullTokenData.access_token}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 13,
          method: 'tools/call',
          params: {
            name: 'check_message_escalation',
            arguments: { text: 'Please send me 2000 taka urgently!' },
          },
        }),
      });
      const escJson = (await escResp.json()) as any;
      assert.strictEqual(escJson.result.isError, false);
      assert.strictEqual(JSON.parse(escJson.result.content[0].text).shouldEscalate, true);

      // Revoke token and confirm /mcp rejects it afterwards
      await fetch(`${srv.baseUrl}/oauth/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: fullTokenData.access_token }),
      });

      const afterRevoke = await fetch(`${srv.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${fullTokenData.access_token}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 14, method: 'ping' }),
      });
      assert.strictEqual(afterRevoke.status, 401);
    } finally {
      for (const id of createdTokenIds) {
        mcpOAuthManager.deleteTokenRecord(id);
      }
      for (const noteId of createdNoteIds) {
        agentStore.deleteNote(noteId);
      }
      agentStore.activityMessages = agentStore.activityMessages.filter(
        (m) => !m.reason.includes(syntheticMsgMarker)
      );
      agentStore.contacts.delete('8801711112222@s.whatsapp.net');
      agentStore.conversationHistory.delete('8801711112222@s.whatsapp.net');
      agentStore.logs = prevLogs;
      agentStore.persistNow();
      await srv.close();
    }
  });
});

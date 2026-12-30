import { test, describe } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { dashboardRouter } from '../src/dashboard/routes.js';
import { phonesMatch, normalizePhoneDigits } from '../src/lib/types.js';
import { sanitizeDbState } from '../src/lib/isolation.js';
import { BaileysWhatsAppClient } from '../src/whatsapp/client.js';
import { mcpDashboardRouter } from '../src/mcp/server.js';

describe('Workspace Persistence & Per-Account Isolation Suite', () => {
  test('phonesMatch normalizes Baileys JIDs, +country codes, and strictly separates different accounts', () => {
    assert.strictEqual(normalizePhoneDigits('8801782242874:67@s.whatsapp.net'), '8801782242874');
    assert.strictEqual(phonesMatch('+8801782242874', '8801782242874:67@s.whatsapp.net'), true);
    assert.strictEqual(phonesMatch('+880 1938-463001', '8801938463001@s.whatsapp.net'), true);
    assert.strictEqual(phonesMatch('+8801938463001', '8801782242874:67@s.whatsapp.net'), false);
    assert.strictEqual(phonesMatch('', '8801782242874'), false);
  });

  test('sanitizeDbState strips leaked 8801782242874 logs and messages from unrelated accounts while keeping them on 8801782242874', () => {
    const rawState = {
      users: {},
      accounts: {
        acc_main_874: {
          id: 'acc_main_874',
          ownerId: 'local_workspace',
          accountName: 'Main Personal',
          ownerDisplayName: 'Mahmud Nil',
          phoneNumber: '+8801782242874',
          deviceLabel: 'Primary Phone',
          whatsappStatus: 'connected' as const,
          autoReplyEnabled: true,
          emergencyStop: false,
          agentResponseStyle: 'Natural',
          managementMode: 'auto' as const,
          permittedAccountsMode: 'all' as const,
          permittedAccounts: [],
          groupMessagesMode: 'all' as const,
          groupHashtags: [],
          permittedGroups: [],
          customInstructions: '',
          tone: 'warm',
          preferredLanguage: 'en',
          cooldownSeconds: 20,
          queriesCount: 2,
          receivedCount: 1,
          sentCount: 0,
          heldCount: 1,
          createdAt: 1000,
          updatedAt: 1000,
        },
        acc_hw_001: {
          id: 'acc_hw_001',
          ownerId: 'local_workspace',
          accountName: 'Homework Bot (+8801938463001)',
          ownerDisplayName: 'Mahmud Nil',
          phoneNumber: '+8801938463001',
          deviceLabel: 'Homework Bot',
          whatsappStatus: 'disconnected' as const,
          autoReplyEnabled: true,
          emergencyStop: false,
          agentResponseStyle: 'Receive & Save Only',
          managementMode: 'auto' as const,
          permittedAccountsMode: 'all' as const,
          permittedAccounts: [],
          groupMessagesMode: 'triggers' as const,
          groupHashtags: ['#Homework'],
          permittedGroups: [],
          customInstructions: '',
          tone: 'concise',
          preferredLanguage: 'en',
          cooldownSeconds: 0,
          queriesCount: 5,
          receivedCount: 4,
          sentCount: 0,
          heldCount: 1,
          createdAt: 2000,
          updatedAt: 2000,
        },
      },
      messages: {
        acc_main_874: {
          srv_msg_AC999: {
            id: 'srv_msg_AC999',
            ownerId: 'local_workspace',
            accountId: 'acc_main_874',
            direction: 'received' as const,
            senderName: 'Afrin Ara',
            senderPhone: '225838205264028',
            chatType: 'direct' as const,
            groupName: '',
            body: 'Hey!',
            suggestedReply: '',
            status: 'logged' as const,
            reason: '',
            createdAt: 1500,
            updatedAt: 1500,
          },
        },
        acc_hw_001: {
          srv_msg_AC999: {
            id: 'srv_msg_AC999',
            ownerId: 'local_workspace',
            accountId: 'acc_hw_001',
            direction: 'received' as const,
            senderName: 'Afrin Ara',
            senderPhone: '225838205264028',
            chatType: 'direct' as const,
            groupName: '',
            body: 'Hey!',
            suggestedReply: '',
            status: 'logged' as const,
            reason: '',
            createdAt: 1500,
            updatedAt: 1500,
          },
          msg_own_001: {
            id: 'msg_own_001',
            ownerId: 'local_workspace',
            accountId: 'acc_hw_001',
            direction: 'received' as const,
            senderName: 'Study Partner',
            senderPhone: '+8801500000000',
            chatType: 'direct' as const,
            groupName: '',
            body: '#Homework Physics Ch 2',
            suggestedReply: '',
            status: 'logged' as const,
            reason: '',
            createdAt: 2500,
            updatedAt: 2500,
          },
        },
      },
      logs: {
        acc_main_874: {
          srv_log_1: {
            id: 'srv_log_1',
            ownerId: 'local_workspace',
            accountId: 'acc_main_874',
            level: 'info' as const,
            category: 'whatsapp',
            message: 'WhatsApp status: connected. Connected to WhatsApp as Mahmud Nil',
            createdAt: 1500,
          },
        },
        acc_hw_001: {
          srv_log_1: {
            id: 'srv_log_1',
            ownerId: 'local_workspace',
            accountId: 'acc_hw_001',
            level: 'info' as const,
            category: 'whatsapp',
            message: 'WhatsApp status: connected. Connected to WhatsApp as Mahmud Nil',
            createdAt: 1500,
          },
          log_own_001: {
            id: 'log_own_001',
            ownerId: 'local_workspace',
            accountId: 'acc_hw_001',
            level: 'info' as const,
            category: 'account',
            message: 'Created Homework Bot account (+8801938463001).',
            createdAt: 2100,
          },
        },
      },
      contactRules: {},
      workflows: {},
      workflowEntries: {},
      notes: {},
    };

    const { db, mutated } = sanitizeDbState(rawState);
    assert.strictEqual(mutated, true);

    // Main account 8801782242874 retains its own logs and messages
    assert.ok(db.messages.acc_main_874.srv_msg_AC999);
    assert.ok(db.logs.acc_main_874.srv_log_1);

    // Homework bot account +8801938463001 purges leaked Afrin Ara & Connected logs, keeps its own records, and recalculates counters
    assert.strictEqual(db.messages.acc_hw_001.srv_msg_AC999, undefined);
    assert.ok(db.messages.acc_hw_001.msg_own_001);
    assert.strictEqual(db.logs.acc_hw_001.srv_log_1, undefined);
    assert.ok(db.logs.acc_hw_001.log_own_001);
    assert.strictEqual(db.accounts.acc_hw_001.queriesCount, 1);
    assert.strictEqual(db.accounts.acc_hw_001.receivedCount, 1);
    assert.strictEqual(db.accounts.acc_hw_001.heldCount, 0);
  });

  test('GET and PUT /api/workspace/db persist workspace accounts and deletedAccountIds atomically to disk', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibeagent-wsdb-'));
    const dbFile = path.join(tmpDir, 'workspace_db.json');
    const prevEnv = process.env.WORKSPACE_DB_FILE;
    process.env.WORKSPACE_DB_FILE = dbFile;

    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api', dashboardRouter);

    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });

    try {
      const port = (server.address() as { port: number }).port;
      const baseUrl = `http://127.0.0.1:${port}/api/workspace/db`;

      const initialRes = await fetch(baseUrl);
      assert.strictEqual(initialRes.status, 200);
      const initialData = await initialRes.json();
      assert.strictEqual(initialData.exists, false);
      assert.strictEqual(initialData.db, null);

      const sampleDb = {
        users: { local_workspace: { uid: 'local_workspace', displayName: 'Mahmud Nil' } },
        accounts: {
          acc_test_1: {
            id: 'acc_test_1',
            ownerId: 'local_workspace',
            accountName: 'Work Support',
            phoneNumber: '+8801938463001',
            updatedAt: 1700000000000,
          },
        },
        messages: {},
        logs: {},
        contactRules: {},
        workflows: {},
        workflowEntries: {},
        notes: {},
        deletedAccountIds: { acc_old_deleted: 1699999999000 },
      };

      const putRes = await fetch(baseUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ db: sampleDb }),
      });
      assert.strictEqual(putRes.status, 200);
      const putData = await putRes.json();
      assert.strictEqual(putData.success, true);

      const afterRes = await fetch(baseUrl);
      assert.strictEqual(afterRes.status, 200);
      const afterData = await afterRes.json();
      assert.strictEqual(afterData.exists, true);
      assert.strictEqual(afterData.db.accounts.acc_test_1.phoneNumber, '+8801938463001');
      assert.strictEqual(afterData.db.deletedAccountIds.acc_old_deleted, 1699999999000);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      if (prevEnv === undefined) {
        delete process.env.WORKSPACE_DB_FILE;
      } else {
        process.env.WORKSPACE_DB_FILE = prevEnv;
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('BaileysWhatsAppClient.requestPairingCode validates phone digits and guards active sessions unless replaceExisting is set', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibeagent-pair-'));
    try {
      const client = new BaileysWhatsAppClient({ sessionDir: tmpDir });

      await assert.rejects(
        () => client.requestPairingCode('123'),
        /valid phone number with country code/i
      );

      client.status = 'connected';
      await assert.rejects(
        () => client.requestPairingCode('+8801938463001'),
        /already linked and connected/i
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('POST /api/mcp/oauth/approve requires a Firebase ID Bearer token', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/mcp', mcpDashboardRouter);

    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });

    try {
      const port = (server.address() as { port: number }).port;
      const res = await fetch(`http://127.0.0.1:${port}/api/mcp/oauth/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: 'test-client',
          redirect_uri: 'http://localhost/cb',
          code_challenge: 'challenge',
          code_challenge_method: 'S256',
          account_id: 'acc_test',
          scopes: ['whatsapp:read'],
        }),
      });
      assert.strictEqual(res.status, 401);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

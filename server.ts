import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { dashboardRouter } from './src/dashboard/routes.js';
import { mcpPublicRouter } from './src/mcp/server.js';
import { agentStore } from './src/dashboard/store.js';
import { createAuthMiddleware } from './src/security/auth.js';
import { redactText } from './src/security/redactor.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || agentStore.appConfig.server.port || 3000;
  const HOST = agentStore.appConfig.server.host || '0.0.0.0';

  // Body parsing with safe size limit (supports base64 image uploads up to 5 MB binary)
  app.use(express.json({ limit: '8mb' }));
  app.use(express.urlencoded({ extended: true, limit: '8mb' }));

  // Dashboard API authentication
  const authMiddleware = createAuthMiddleware(
    () => process.env.DASHBOARD_SECRET,
    () => Boolean(agentStore.appConfig.server.dashboard_auth_enabled || process.env.DASHBOARD_SECRET)
  );

  // Public OAuth 2.0 PKCE + Streamable HTTP MCP endpoints (authenticated via PKCE Bearer token)
  app.use(mcpPublicRouter);

  // Allow requests from configured external frontend domains (e.g. Vercel deployment)
  const allowedOrigins = new Set(
    [
      'https://vibe-agent-bot.vercel.app',
      ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : []),
      process.env.APP_URL || '',
    ]
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter(Boolean)
  );

  app.use('/api', (req, res, next) => {
    const reqOrigin = typeof req.headers.origin === 'string'
      ? req.headers.origin.trim().replace(/\/+$/, '')
      : '';
    if (reqOrigin && allowedOrigins.has(reqOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Dashboard-Secret');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  // Mount API endpoints
  app.use('/api', authMiddleware, dashboardRouter);

  // Health check endpoint
  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      whatsapp: agentStore.client.status,
      timestamp: Date.now(),
    });
  });

  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    // Development mode: mount Vite dev server middlewares
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Production mode: serve built assets from dist directory
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    } else {
      console.warn('Production build dist/ not found. Run "npm run build" first.');
    }
  }

  const server = app.listen(PORT, HOST, () => {
    console.log(`[WhatsApp Agent Server] Running on http://${HOST}:${PORT}`);
    console.log(`[WhatsApp Agent Server] Active connector: ${agentStore.connectorType.toUpperCase()}`);
    console.log(`[WhatsApp Agent Server] Model: ${agentStore.provider.getModel()}`);

    // Auto-connect if saved credentials exist in session directory
    const credsPath = path.resolve(process.cwd(), agentStore.appConfig.whatsapp.session_dir, 'creds.json');
    if (fs.existsSync(credsPath) && agentStore.connectorType === 'baileys') {
      console.log('[WhatsApp Agent Server] Saved WhatsApp credentials found. Automatically connecting...');
      agentStore.client.connect().catch((err) => {
        console.error('[WhatsApp Agent Server] Auto-connect error:', redactText(err.message));
      });
    }
  });

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    console.log(`\nReceived ${signal}. Shutting down gracefully...`);
    try {
      await agentStore.client.disconnect();
    } catch (e: any) {
      console.error(`Error disconnecting WhatsApp: ${redactText(e.message)}`);
    }
    server.close(() => {
      console.log('Server stopped.');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

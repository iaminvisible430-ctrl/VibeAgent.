import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import pino from 'pino';
import { redactText } from '../security/redactor.js';

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'awaiting_qr'
  | 'awaiting_pairing_code'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface WhatsAppDirectoryItem {
  jid: string;
  name: string;
  phone: string;
  isGroup: boolean;
  participantCount?: number;
  lastUpdated: number;
}

export interface BaileysClientOptions {
  sessionDir?: string;
  qrTimeoutSeconds?: number;
  maxReconnectAttempts?: number;
  reconnectBaseDelayMs?: number;
}

/**
 * Real Baileys WhatsApp Web Client wrapper.
 * Handles socket lifecycle, multi-file auth state, QR generation to Data URL,
 * reconnect backoff, live group/contact directory sync, and safe unlinking.
 */
export class BaileysWhatsAppClient extends EventEmitter {
  public status: ConnectionStatus = 'disconnected';
  public qrDataUrl: string | null = null;
  public qrExpiry: number | null = null;
  public pairingCode: string | null = null;
  public pairingCodeExpiry: number | null = null;
  public connectedUser: { id: string; name: string } | null = null;
  public directory = new Map<string, WhatsAppDirectoryItem>();

  private sessionDir: string;
  private maxReconnectAttempts: number;
  private reconnectBaseDelayMs: number;
  private reconnectAttempts = 0;
  private socket: any = null;
  private isExplicitDisconnect = false;
  private qrTimer: NodeJS.Timeout | null = null;
  private pairingTimer: NodeJS.Timeout | null = null;
  private isPairingCodeFlow = false;

  constructor(options: BaileysClientOptions = {}) {
    super();
    this.sessionDir = options.sessionDir
      ? path.resolve(process.cwd(), options.sessionDir)
      : path.resolve(process.cwd(), 'auth_info_baileys');
    this.maxReconnectAttempts = options.maxReconnectAttempts ?? 5;
    this.reconnectBaseDelayMs = options.reconnectBaseDelayMs ?? 3000;
  }

  private upsertDirectoryItems(items: Array<Partial<WhatsAppDirectoryItem> & { jid: string }>): void {
    const changed: WhatsAppDirectoryItem[] = [];
    const now = Date.now();
    for (const raw of items) {
      if (!raw.jid || typeof raw.jid !== 'string') continue;
      if (raw.jid === 'status@broadcast' || raw.jid.endsWith('@broadcast')) continue;
      const isGroup = raw.isGroup ?? raw.jid.endsWith('@g.us');
      const cleanPhone = raw.jid
        .replace('@s.whatsapp.net', '')
        .replace('@g.us', '')
        .replace('@lid', '')
        .split(':')[0];
      const existing = this.directory.get(raw.jid);
      const nextName = (raw.name || existing?.name || cleanPhone || 'Unknown').trim();
      // Prefer real display names / group subjects over raw numeric IDs
      const resolvedName =
        existing?.name &&
        !/^\d+$/.test(existing.name) &&
        (!raw.name || /^\d+$/.test(raw.name))
          ? existing.name
          : nextName;

      const merged: WhatsAppDirectoryItem = {
        jid: raw.jid,
        name: resolvedName,
        phone: raw.phone || existing?.phone || cleanPhone,
        isGroup,
        participantCount: raw.participantCount ?? existing?.participantCount,
        lastUpdated: now,
      };
      this.directory.set(raw.jid, merged);
      changed.push(merged);
    }
    if (changed.length > 0) {
      this.emit('directory', Array.from(this.directory.values()));
    }
  }

  public async syncWhatsAppDirectory(): Promise<WhatsAppDirectoryItem[]> {
    if (!this.socket || this.status !== 'connected') {
      return Array.from(this.directory.values());
    }

    const discovered: Array<Partial<WhatsAppDirectoryItem> & { jid: string }> = [];

    try {
      if (typeof this.socket.groupFetchAllParticipating === 'function') {
        const participating = await this.socket.groupFetchAllParticipating();
        if (participating && typeof participating === 'object') {
          for (const [jid, meta] of Object.entries<any>(participating)) {
            discovered.push({
              jid,
              name: meta?.subject || jid.replace('@g.us', ''),
              phone: jid.replace('@g.us', ''),
              isGroup: true,
              participantCount: Array.isArray(meta?.participants) ? meta.participants.length : undefined,
            });
          }
        }
      }
    } catch {
      // Non-fatal: continue with already cached contacts/groups
    }

    if (discovered.length > 0) {
      this.upsertDirectoryItems(discovered);
    }
    return Array.from(this.directory.values());
  }

  public async connect(): Promise<void> {
    if (this.status === 'connected') return;

    this.isExplicitDisconnect = false;
    this.setStatus('connecting', 'Initializing WhatsApp connection socket...');

    try {
      // Dynamic import to prevent crash if native crypto or environment issues arise
      const baileys = await import('@whiskeysockets/baileys');
      const {
        default: makeWASocket,
        useMultiFileAuthState,
        DisconnectReason,
        fetchLatestBaileysVersion,
      } = baileys;

      // Ensure session directory exists with restricted permissions
      if (!fs.existsSync(this.sessionDir)) {
        fs.mkdirSync(this.sessionDir, { recursive: true, mode: 0o700 });
      }

      const { state, saveCreds } = await useMultiFileAuthState(this.sessionDir);
      let version: [number, number, number] | undefined;
      try {
        const vResult = await fetchLatestBaileysVersion();
        version = vResult.version;
      } catch {
        // Fallback to internal version if offline
      }

      // Silent logger to prevent raw sensitive handshake logs
      const logger = pino({ level: 'silent' });

      this.socket = makeWASocket({
        version,
        auth: state,
        logger,
        browser: baileys.Browsers?.ubuntu ? baileys.Browsers.ubuntu('Chrome') : ['Ubuntu', 'Chrome', '20.0.04'],
        printQRInTerminal: false, // Never print QR in terminal
        defaultQueryTimeoutMs: 60_000,
        syncFullHistory: false,
      });

      // Save credentials whenever updated
      this.socket.ev.on('creds.update', saveCreds);

      // Sync contacts & groups whenever WhatsApp Web pushes directory updates
      this.socket.ev.on('contacts.upsert', (contactsList: any[]) => {
        if (!Array.isArray(contactsList)) return;
        this.upsertDirectoryItems(
          contactsList
            .filter((c) => c?.id)
            .map((c) => ({
              jid: c.id,
              name: c.name || c.notify || c.verifiedName || c.id.split('@')[0],
              isGroup: String(c.id).endsWith('@g.us'),
            }))
        );
      });

      this.socket.ev.on('contacts.update', (updates: any[]) => {
        if (!Array.isArray(updates)) return;
        this.upsertDirectoryItems(
          updates
            .filter((c) => c?.id)
            .map((c) => ({
              jid: c.id,
              name: c.name || c.notify || c.verifiedName,
              isGroup: String(c.id).endsWith('@g.us'),
            }))
        );
      });

      this.socket.ev.on('chats.upsert', (chatsList: any[]) => {
        if (!Array.isArray(chatsList)) return;
        this.upsertDirectoryItems(
          chatsList
            .filter((ch) => ch?.id)
            .map((ch) => ({
              jid: ch.id,
              name: ch.name || ch.subject || ch.id.split('@')[0],
              isGroup: String(ch.id).endsWith('@g.us'),
            }))
        );
      });

      this.socket.ev.on('groups.upsert', (groupsList: any[]) => {
        if (!Array.isArray(groupsList)) return;
        this.upsertDirectoryItems(
          groupsList
            .filter((g) => g?.id)
            .map((g) => ({
              jid: g.id,
              name: g.subject || g.id.replace('@g.us', ''),
              isGroup: true,
              participantCount: Array.isArray(g.participants) ? g.participants.length : undefined,
            }))
        );
      });

      this.socket.ev.on('groups.update', (groupsList: any[]) => {
        if (!Array.isArray(groupsList)) return;
        this.upsertDirectoryItems(
          groupsList
            .filter((g) => g?.id)
            .map((g) => ({
              jid: g.id,
              name: g.subject,
              isGroup: true,
              participantCount: Array.isArray(g.participants) ? g.participants.length : undefined,
            }))
        );
      });

      this.socket.ev.on('messaging-history.set', (historyPayload: any) => {
        const items: Array<Partial<WhatsAppDirectoryItem> & { jid: string }> = [];
        for (const c of historyPayload?.contacts || []) {
          if (c?.id) {
            items.push({
              jid: c.id,
              name: c.name || c.notify || c.verifiedName || c.id.split('@')[0],
              isGroup: String(c.id).endsWith('@g.us'),
            });
          }
        }
        for (const ch of historyPayload?.chats || []) {
          if (ch?.id) {
            items.push({
              jid: ch.id,
              name: ch.name || ch.subject || ch.id.split('@')[0],
              isGroup: String(ch.id).endsWith('@g.us'),
            });
          }
        }
        if (items.length > 0) {
          this.upsertDirectoryItems(items);
        }
      });

      // Handle connection updates
      this.socket.ev.on('connection.update', async (update: any) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          try {
            // Render to QR Data URL for private dashboard viewing
            const dataUrl = await QRCode.toDataURL(qr, {
              width: 256,
              margin: 2,
              color: { dark: '#0b141a', light: '#ffffff' },
            });
            this.qrDataUrl = dataUrl;
            this.qrExpiry = Date.now() + 60_000;
            if (!this.isPairingCodeFlow) {
              this.setStatus('awaiting_qr', 'Scan QR in WhatsApp > Linked Devices to connect.');
            }
            this.emit('qr', dataUrl, '[PROTECTED_QR]');

            if (process.env.PRINT_QR_IN_TERMINAL === 'true') {
              try {
                const qrcodeTerminal = (await import('qrcode-terminal')).default;
                console.log('\n--- WhatsApp Web Pairing QR ---');
                qrcodeTerminal.generate(qr, { small: true });
                console.log('--------------------------------\n');
              } catch {
                // Ignore terminal display error
              }
            }

            if (this.qrTimer) clearTimeout(this.qrTimer);
            this.qrTimer = setTimeout(() => {
              if (this.status === 'awaiting_qr') {
                this.qrDataUrl = null;
                this.qrExpiry = null;
                this.setStatus('disconnected', 'QR code expired. Click Connect to refresh.');
              }
            }, 60_000);
          } catch (err: any) {
            this.emit('error', new Error(`Failed to render QR: ${err.message}`));
          }
        }

        if (connection === 'close') {
          if (this.qrTimer) clearTimeout(this.qrTimer);
          if (this.pairingTimer) clearTimeout(this.pairingTimer);
          this.qrDataUrl = null;
          this.qrExpiry = null;
          this.pairingCode = null;
          this.pairingCodeExpiry = null;
          this.isPairingCodeFlow = false;
          this.connectedUser = null;

          const statusCode = (lastDisconnect?.error as any)?.output?.statusCode;
          const shouldReconnect =
            !this.isExplicitDisconnect &&
            statusCode !== DisconnectReason?.loggedOut;

          if (statusCode === DisconnectReason?.loggedOut) {
            this.setStatus('disconnected', 'WhatsApp logged out. Session deleted.');
            await this.clearSessionFiles();
          } else if (shouldReconnect) {
            if (this.reconnectAttempts < this.maxReconnectAttempts) {
              this.reconnectAttempts++;
              const delay = this.reconnectBaseDelayMs * Math.pow(1.5, this.reconnectAttempts - 1);
              this.setStatus(
                'reconnecting',
                `Connection lost. Reconnecting in ${Math.round(delay / 1000)}s (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})...`
              );
              setTimeout(() => this.connect(), delay);
            } else {
              this.setStatus('error', 'Max reconnection attempts reached. Please reconnect manually.');
            }
          } else {
            this.setStatus('disconnected', 'Connection closed.');
          }
        } else if (connection === 'open') {
          if (this.qrTimer) clearTimeout(this.qrTimer);
          if (this.pairingTimer) clearTimeout(this.pairingTimer);
          this.qrDataUrl = null;
          this.qrExpiry = null;
          this.pairingCode = null;
          this.pairingCodeExpiry = null;
          this.isPairingCodeFlow = false;
          this.reconnectAttempts = 0;

          const userJid = this.socket?.user?.id || '';
          const userName = this.socket?.user?.name || userJid.split(':')[0] || 'Linked User';
          this.connectedUser = { id: userJid, name: userName };

          this.setStatus('connected', `Connected to WhatsApp as ${userName}`);
          // Pull participating WhatsApp groups immediately after connection opens
          void this.syncWhatsAppDirectory();
        }
      });

      // Handle incoming messages
      this.socket.ev.on('messages.upsert', async (m: any) => {
        if (m.type !== 'notify') return;
        for (const msg of m.messages || []) {
          if (msg?.key?.remoteJid) {
            const jid = String(msg.key.remoteJid);
            if (!jid.endsWith('@g.us') && msg.pushName && !msg.key.fromMe) {
              this.upsertDirectoryItems([{ jid, name: msg.pushName, isGroup: false }]);
            }
          }
          // If message contains imageMessage, download media buffer for multimodal AI analysis
          if (msg.message?.imageMessage && !msg.imageUrl) {
            try {
              const { downloadMediaMessage } = baileys;
              const buffer = await downloadMediaMessage(
                msg,
                'buffer',
                {},
                {
                  logger,
                  reuploadRequest: (update: any) => this.socket?.updateMediaMessage(update),
                }
              );
              if (buffer && Buffer.isBuffer(buffer)) {
                const mime = msg.message.imageMessage.mimetype || 'image/jpeg';
                msg.imageUrl = `data:${mime};base64,${buffer.toString('base64')}`;
              }
            } catch (dlErr: any) {
              // Non-blocking: continue even if download fails
            }
          }
          this.emit('message', msg);
        }
      });
    } catch (err: any) {
      this.setStatus('error', `Failed to initialize WhatsApp: ${redactText(err.message)}`);
      this.emit('error', err);
    }
  }

  private async waitForPairingSocketReady(timeoutMs = 15_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if ((this.status as ConnectionStatus) === 'connected') {
        throw new Error('WhatsApp connected before a pairing code was needed.');
      }
      if (
        this.socket &&
        typeof this.socket.requestPairingCode === 'function' &&
        (this.qrDataUrl || this.socket?.ws?.isOpen)
      ) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  /**
   * Request an 8-character WhatsApp pairing code so single-device mobile users
   * can link via WhatsApp > Linked Devices > Link with phone number instead.
   */
  public async requestPairingCode(
    rawPhone: string,
    options?: { replaceExisting?: boolean }
  ): Promise<{ code: string; expiry: number }> {
    const digits = rawPhone.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      throw new Error('Enter a valid phone number with country code (7–15 digits, e.g. 8801712345678).');
    }

    const replaceExisting = Boolean(options?.replaceExisting);

    if (this.status === 'connected') {
      if (!replaceExisting) {
        throw new Error('WhatsApp is already linked and connected.');
      }
      await this.unlink();
    } else if (
      this.status === 'awaiting_pairing_code' ||
      this.status === 'awaiting_qr' ||
      (replaceExisting && fs.existsSync(path.join(this.sessionDir, 'creds.json')))
    ) {
      if (replaceExisting) {
        await this.unlink();
      } else {
        await this.disconnect();
      }
    }

    this.isPairingCodeFlow = true;
    this.pairingCode = null;
    this.pairingCodeExpiry = null;

    if (!this.socket || this.status === 'disconnected' || this.status === 'error') {
      await this.connect();
    }

    await this.waitForPairingSocketReady(15_000);

    if (!this.socket || typeof this.socket.requestPairingCode !== 'function') {
      this.isPairingCodeFlow = false;
      throw new Error('WhatsApp socket is not ready yet. Please wait a second and try again.');
    }

    if (this.socket.authState?.creds?.registered) {
      if (replaceExisting) {
        await this.unlink();
        this.isPairingCodeFlow = true;
        await this.connect();
        await this.waitForPairingSocketReady(15_000);
      } else {
        this.isPairingCodeFlow = false;
        throw new Error('This session already has registered credentials. Click "Unlink & Wipe Session" to re-pair.');
      }
    }

    try {
      const rawCode: string = await this.socket.requestPairingCode(digits);
      const formatted = rawCode.length === 8 ? `${rawCode.slice(0, 4)}-${rawCode.slice(4)}` : rawCode;
      const expiry = Date.now() + 180_000;
      this.pairingCode = formatted;
      this.pairingCodeExpiry = expiry;
      this.setStatus('awaiting_pairing_code', 'Enter the 8-character pairing code in WhatsApp > Linked Devices.');
      this.emit('pairing_code', formatted);

      if (this.pairingTimer) clearTimeout(this.pairingTimer);
      this.pairingTimer = setTimeout(() => {
        if (this.status === 'awaiting_pairing_code') {
          this.pairingCode = null;
          this.pairingCodeExpiry = null;
          this.isPairingCodeFlow = false;
          this.setStatus('disconnected', 'Pairing code expired. Request a new code to continue.');
        }
      }, 180_000);

      return { code: formatted, expiry };
    } catch (err: any) {
      this.isPairingCodeFlow = false;
      throw new Error(`Could not generate pairing code: ${redactText(err?.message || 'Unknown error')}`);
    }
  }

  public async disconnect(): Promise<void> {
    this.isExplicitDisconnect = true;
    this.isPairingCodeFlow = false;
    if (this.qrTimer) clearTimeout(this.qrTimer);
    if (this.pairingTimer) clearTimeout(this.pairingTimer);
    this.qrDataUrl = null;
    this.qrExpiry = null;
    this.pairingCode = null;
    this.pairingCodeExpiry = null;
    this.connectedUser = null;

    if (this.socket) {
      try {
        this.socket.end(new Error('Explicit owner disconnect'));
      } catch {
        // socket may already be closed
      }
      this.socket = null;
    }
    this.setStatus('disconnected', 'Disconnected by owner.');
  }

  public async unlink(): Promise<void> {
    await this.disconnect();
    await this.clearSessionFiles();
    this.setStatus('disconnected', 'Session wiped. Unlinked from WhatsApp.');
  }

  public async sendMessage(jid: string, text: string): Promise<{ success: boolean; messageId: string }> {
    if (this.status !== 'connected' || !this.socket) {
      throw new Error('Cannot send message: WhatsApp socket is not connected.');
    }

    const sent = await this.socket.sendMessage(jid, { text });
    return {
      success: true,
      messageId: sent?.key?.id || `BAILEYS_${Date.now()}`,
    };
  }

  public async sendImageMessage(
    jid: string,
    imagePath: string,
    caption?: string
  ): Promise<{ success: boolean; messageId: string }> {
    if (this.status !== 'connected' || !this.socket) {
      throw new Error('Cannot send image: WhatsApp socket is not connected.');
    }

    const imageBuffer = fs.readFileSync(imagePath);
    const sent = await this.socket.sendMessage(jid, {
      image: imageBuffer,
      caption: caption || '',
    });
    return {
      success: true,
      messageId: sent?.key?.id || `BAILEYS_IMG_${Date.now()}`,
    };
  }

  private async clearSessionFiles(): Promise<void> {
    try {
      if (fs.existsSync(this.sessionDir)) {
        fs.rmSync(this.sessionDir, { recursive: true, force: true });
      }
    } catch (err: any) {
      // Ignore file removal errors on cleanup
    }
  }

  private setStatus(status: ConnectionStatus, detail?: string): void {
    this.status = status;
    this.emit('status', status, detail);
  }
}

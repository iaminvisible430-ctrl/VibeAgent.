import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { redactText, redactPhone } from '../security/redactor.js';
import { MessageDeduplicator, RateLimiter } from '../security/validator.js';
import { loadPersona, loadAppConfig, type PersonaConfig, type AppConfig } from '../persona/loader.js';
import { LLMProvider, type AIProviderType } from '../ai/provider.js';
import { BaileysWhatsAppClient, type WhatsAppDirectoryItem } from '../whatsapp/client.js';
import {
  DEFAULT_8801938463001_WORKFLOWS,
  type CustomWorkflow,
  type SavedNoteItem,
  type WorkflowEntry,
  type WorkflowEntryStatus,
} from '../workflows/engine.js';

export function normalizeStorePhoneDigits(val?: string | null): string {
  if (!val) return '';
  const noDomain = val.split('@')[0].split(':')[0];
  return noDomain.replace(/\D/g, '');
}

export function storePhonesMatch(a?: string | null, b?: string | null): boolean {
  const da = normalizeStorePhoneDigits(a);
  const db = normalizeStorePhoneDigits(b);
  if (!da || !db) return false;
  if (da === db) return true;
  if (da.length >= 10 && db.length >= 10) {
    return da.endsWith(db.slice(-10)) && db.endsWith(da.slice(-10));
  }
  return false;
}

export interface LogEntry {
  id: string;
  accountId?: string;
  accountPhone?: string;
  timestamp: number;
  level: 'info' | 'warn' | 'error' | 'security';
  category: 'whatsapp' | 'ai' | 'security' | 'persona' | 'system';
  message: string;
  meta?: any;
}

export interface ReviewItem {
  id: string;
  accountId?: string;
  accountPhone?: string;
  messageId?: string;
  contactJid: string;
  contactPhone: string;
  senderName: string;
  incomingText: string;
  suggestedReply: string;
  timestamp: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
}

export interface ActivityMessage {
  id: string;
  accountId?: string;
  accountPhone?: string;
  direction: 'received' | 'sent' | 'held';
  holdCategory?: 'emergency' | 'financial' | 'item_request' | 'sensitive';
  senderName: string;
  senderPhone: string;
  remoteJid: string;
  chatType: 'direct' | 'group';
  groupName: string;
  body: string;
  suggestedReply: string;
  status: 'delivered' | 'held' | 'approved' | 'rejected' | 'logged';
  reason: string;
  timestamp: number;
  updatedAt: number;
}

export interface ContactPolicy {
  jid: string;
  phone: string;
  name: string;
  enabled: boolean; // Agent enable on/off button for this specific contact
  policy: 'auto' | 'whitelist' | 'blacklist' | 'human_review';
  customPrompt?: string;
  customCooldownSeconds?: number;
  assignedUserId?: string; // Assigned persona user ID for this contact
  messageCount: number;
  lastSeen: number;
}

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  senderName?: string;
}

interface PersistedState {
  version: number;
  savedAt: number;
  isAutoReplyEnabled?: boolean;
  isEmergencyStop?: boolean;
  isReceiveOnlyMode?: boolean;
  autoResumeAt?: number | null;
  logs: LogEntry[];
  reviewQueue: ReviewItem[];
  activityMessages: ActivityMessage[];
  contacts: ContactPolicy[];
  directory?: WhatsAppDirectoryItem[];
  workflows?: CustomWorkflow[];
  workflowEntries?: WorkflowEntry[];
  savedNotes?: SavedNoteItem[];
  dismissedPresetWorkflowIds?: string[];
  conversationHistory: Record<string, ConversationTurn[]>;
  greetedContacts: string[];
}

const MAX_ACTIVITY_MESSAGES = 300;
const MAX_REVIEW_ITEMS = 200;
const MAX_WORKFLOW_ENTRIES = 500;
const MAX_SAVED_NOTES = 400;

export class AgentStateStore {
  public persona: PersonaConfig;
  public appConfig: AppConfig;
  public provider: LLMProvider;
  public deduplicator: MessageDeduplicator;
  public rateLimiter: RateLimiter;

  public connectorType: 'baileys' = 'baileys';
  public client: BaileysWhatsAppClient;
  public isEmergencyStop = false;
  public isAutoReplyEnabled = true;
  public isReceiveOnlyMode = false;
  public isHomeworkBot880Active = false;
  public activeAccountContext: {
    accountId?: string;
    accountName?: string;
    ownerDisplayName?: string;
    phoneNumber?: string;
  } | null = null;
  public autoResumeAt: number | null = null;

  public logs: LogEntry[] = [];
  public reviewQueue: ReviewItem[] = [];
  public activityMessages: ActivityMessage[] = [];
  public contacts = new Map<string, ContactPolicy>();
  public directory = new Map<string, WhatsAppDirectoryItem>();
  public workflows: CustomWorkflow[] = [];
  public workflowEntries: WorkflowEntry[] = [];
  public savedNotes: SavedNoteItem[] = [];
  public dismissedPresetWorkflowIds = new Set<string>();
  public conversationHistory = new Map<string, ConversationTurn[]>();
  public greetedContacts = new Set<string>();
  public serverStartTime = Date.now();

  /** Realtime event hub for SSE dashboard streaming */
  public events = new EventEmitter();

  private stateFilePath: string;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private autoResumeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.events.setMaxListeners(100);
    this.persona = loadPersona();
    this.appConfig = loadAppConfig();

    const customFile = process.env.AGENT_STATE_FILE;
    this.stateFilePath = customFile
      ? path.resolve(process.cwd(), customFile)
      : path.resolve(process.cwd(), 'data', 'agent_state.json');

    const configuredProvider = (this.appConfig.ai.provider as AIProviderType) || 'gemini';
    this.provider = new LLMProvider({
      providerType: configuredProvider,
      model: this.appConfig.ai.model,
      visionModel: this.appConfig.ai.vision_model,
      baseUrl: this.appConfig.ai.base_url,
      maxTokens: this.appConfig.ai.max_output_tokens,
      temperature: this.appConfig.ai.temperature,
    });

    this.deduplicator = new MessageDeduplicator(
      this.appConfig.safety.message_dedup_cache_size,
      600
    );
    this.rateLimiter = new RateLimiter();

    this.isAutoReplyEnabled = this.persona.automation.enabled;
    this.isEmergencyStop = this.appConfig.safety.enable_emergency_stop;

    // Load previously persisted logs, messages, review queue, contacts, and history
    this.loadPersistedState();

    // Real Baileys multi-device WebSocket connector only
    this.connectorType = 'baileys';
    this.client = new BaileysWhatsAppClient({
      sessionDir: this.appConfig.whatsapp.session_dir,
      maxReconnectAttempts: this.appConfig.whatsapp.max_reconnect_attempts,
      reconnectBaseDelayMs: this.appConfig.whatsapp.reconnect_base_delay_ms,
    });

    this.bindClientEvents(this.client);
    this.log('persona', 'info', 'PERSONA_INITIALIZED: VibeAgent initialized successfully.');
    this.log('system', 'info', 'VibeAgent WhatsApp engine initialized in real BAILEYS mode.');
  }

  private loadPersistedState(): void {
    try {
      if (!fs.existsSync(this.stateFilePath)) return;
      const raw = fs.readFileSync(this.stateFilePath, 'utf8');
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw) as Partial<PersistedState>;

      if (typeof parsed.isAutoReplyEnabled === 'boolean') {
        this.isAutoReplyEnabled = parsed.isAutoReplyEnabled;
      }
      if (typeof parsed.isEmergencyStop === 'boolean') {
        this.isEmergencyStop = parsed.isEmergencyStop;
      }
      if (typeof parsed.isReceiveOnlyMode === 'boolean') {
        this.isReceiveOnlyMode = parsed.isReceiveOnlyMode;
      }
      if (typeof parsed.autoResumeAt === 'number' && parsed.autoResumeAt > 0) {
        if (!this.isAutoReplyEnabled && !this.isEmergencyStop && parsed.autoResumeAt <= Date.now()) {
          // Scheduled turn-on time already elapsed while server was down -> resume automation now
          this.isAutoReplyEnabled = true;
          this.autoResumeAt = null;
        } else if (!this.isAutoReplyEnabled) {
          this.autoResumeAt = parsed.autoResumeAt;
          this.scheduleAutoResumeTimer();
        } else {
          this.autoResumeAt = null;
        }
      }
      const sessionPhone = this.readSavedSessionPhoneDigits();

      if (Array.isArray(parsed.logs)) {
        this.logs = parsed.logs
          .filter(
            (l) =>
              !/WF_E2E_MSG|Science Homework Watcher|Science Class 10|HSC Science 2026|Claude Desktop Test Client/.test(
                l?.message || ''
              )
          )
          .slice(0, this.appConfig.storage.max_log_entries)
          .map((l) => {
            if (l.accountPhone || l.accountId) return l;
            if (sessionPhone) {
              return { ...l, accountPhone: sessionPhone };
            }
            return l;
          });
      }
      if (Array.isArray(parsed.reviewQueue)) {
        this.reviewQueue = parsed.reviewQueue.slice(0, MAX_REVIEW_ITEMS);
      }
      if (Array.isArray(parsed.activityMessages)) {
        this.activityMessages = parsed.activityMessages
          .filter((m) => !/WF_E2E_MSG|BOT880_|PAUSE_TEST_|MCP_SYNTH_/.test(m?.id || ''))
          .slice(0, MAX_ACTIVITY_MESSAGES)
          .map((m) => {
            if (m.accountPhone || m.accountId) return m;
            if (sessionPhone) {
              return { ...m, accountPhone: sessionPhone };
            }
            return m;
          });
      }
      if (Array.isArray(parsed.contacts)) {
        for (const c of parsed.contacts) {
          if (c && c.jid) this.contacts.set(c.jid, c);
        }
      }
      if (Array.isArray(parsed.directory)) {
        for (const d of parsed.directory) {
          if (d && d.jid) this.directory.set(d.jid, d);
        }
      }
      const preset880Ids = new Set(DEFAULT_8801938463001_WORKFLOWS.map((p) => p.id));
      if (Array.isArray(parsed.workflows)) {
        // Never expose +8801938463001 homework presets on boot until an account with that number activates them
        this.workflows = parsed.workflows
          .filter((w) => !preset880Ids.has(w.id))
          .map((w) => (w.accountPhone || w.accountId || !sessionPhone ? w : { ...w, accountPhone: sessionPhone }));
      }
      if (Array.isArray(parsed.workflowEntries)) {
        this.workflowEntries = parsed.workflowEntries
          .filter(
            (e) =>
              !/WF_E2E_MSG|BOT880_/.test(e?.id || '') &&
              !(e?.groupName === 'Science Class 10' && e?.senderName === 'Class Monitor')
          )
          .slice(0, MAX_WORKFLOW_ENTRIES);
      }
      if (Array.isArray(parsed.savedNotes)) {
        this.savedNotes = parsed.savedNotes.slice(0, MAX_SAVED_NOTES);
      }
      if (Array.isArray(parsed.dismissedPresetWorkflowIds)) {
        for (const id of parsed.dismissedPresetWorkflowIds) {
          if (typeof id === 'string') this.dismissedPresetWorkflowIds.add(id);
        }
      }
      if (parsed.conversationHistory && typeof parsed.conversationHistory === 'object') {
        for (const [jid, turns] of Object.entries(parsed.conversationHistory)) {
          if (Array.isArray(turns)) {
            this.conversationHistory.set(jid, turns);
          }
        }
      }
      if (Array.isArray(parsed.greetedContacts)) {
        for (const jid of parsed.greetedContacts) {
          if (typeof jid === 'string') this.greetedContacts.add(jid);
        }
      }
    } catch {
      // Corrupt or unreadable state file: start clean without crashing server
    }
  }

  private scheduleAutoResumeTimer(): void {
    if (this.autoResumeTimer) {
      clearTimeout(this.autoResumeTimer);
      this.autoResumeTimer = null;
    }
    if (!this.autoResumeAt || this.isAutoReplyEnabled) {
      return;
    }
    const delayMs = Math.max(0, this.autoResumeAt - Date.now());
    this.autoResumeTimer = setTimeout(() => {
      this.autoResumeTimer = null;
      if (this.isEmergencyStop) {
        this.autoResumeAt = null;
        this.persistNow();
        this.emitAutomationState();
        this.log('security', 'warn', 'Scheduled automation resume skipped because Emergency Stop is active.');
        return;
      }
      this.setAutomationState({
        enabled: true,
        autoResumeAt: null,
        logMessage: 'Scheduled timer reached — automation automatically turned back ON.',
      });
    }, delayMs);
    this.autoResumeTimer.unref?.();
  }

  public emitAutomationState(): void {
    this.events.emit('automation', {
      isAutoReplyEnabled: this.isAutoReplyEnabled,
      isEmergencyStop: this.isEmergencyStop,
      isReceiveOnlyMode: this.isReceiveOnlyMode,
      autoResumeAt: this.autoResumeAt,
      timestamp: Date.now(),
    });
  }

  public setAutomationState(opts: {
    enabled?: boolean;
    emergencyStop?: boolean;
    receiveOnly?: boolean;
    resumeAfterMinutes?: number | null;
    autoResumeAt?: number | null;
    logMessage?: string;
    logLevel?: LogEntry['level'];
    logCategory?: LogEntry['category'];
  }): {
    isAutoReplyEnabled: boolean;
    isEmergencyStop: boolean;
    isReceiveOnlyMode: boolean;
    autoResumeAt: number | null;
  } {
    if (this.autoResumeTimer) {
      clearTimeout(this.autoResumeTimer);
      this.autoResumeTimer = null;
    }

    if (typeof opts.emergencyStop === 'boolean') {
      this.isEmergencyStop = opts.emergencyStop;
    }

    if (typeof opts.receiveOnly === 'boolean') {
      this.isReceiveOnlyMode = opts.receiveOnly;
    }

    if (typeof opts.enabled === 'boolean') {
      this.isAutoReplyEnabled = opts.enabled;
    }

    if (this.isAutoReplyEnabled) {
      this.autoResumeAt = null;
    } else if (typeof opts.resumeAfterMinutes === 'number' && opts.resumeAfterMinutes > 0) {
      const clampedMins = Math.min(60 * 24 * 7, Math.max(1, opts.resumeAfterMinutes));
      this.autoResumeAt = Date.now() + clampedMins * 60_000;
      this.scheduleAutoResumeTimer();
    } else if (opts.resumeAfterMinutes === null || opts.autoResumeAt === null) {
      this.autoResumeAt = null;
    } else if (typeof opts.autoResumeAt === 'number' && opts.autoResumeAt > Date.now()) {
      this.autoResumeAt = opts.autoResumeAt;
      this.scheduleAutoResumeTimer();
    }

    if (opts.logMessage) {
      this.log(opts.logCategory || 'persona', opts.logLevel || 'info', opts.logMessage);
    }

    this.persistNow();
    this.emitAutomationState();

    return {
      isAutoReplyEnabled: this.isAutoReplyEnabled,
      isEmergencyStop: this.isEmergencyStop,
      isReceiveOnlyMode: this.isReceiveOnlyMode,
      autoResumeAt: this.autoResumeAt,
    };
  }

  public persistNow(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    try {
      const dir = path.dirname(this.stateFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const snapshot: PersistedState = {
        version: 1,
        savedAt: Date.now(),
        isAutoReplyEnabled: this.isAutoReplyEnabled,
        isEmergencyStop: this.isEmergencyStop,
        isReceiveOnlyMode: this.isReceiveOnlyMode,
        autoResumeAt: this.autoResumeAt,
        logs: this.logs.slice(0, this.appConfig.storage.max_log_entries),
        reviewQueue: this.reviewQueue.slice(0, MAX_REVIEW_ITEMS),
        activityMessages: this.activityMessages.slice(0, MAX_ACTIVITY_MESSAGES),
        contacts: Array.from(this.contacts.values()),
        directory: Array.from(this.directory.values()),
        workflows: this.workflows,
        workflowEntries: this.workflowEntries.slice(0, MAX_WORKFLOW_ENTRIES),
        savedNotes: this.savedNotes.slice(0, MAX_SAVED_NOTES),
        dismissedPresetWorkflowIds: Array.from(this.dismissedPresetWorkflowIds.values()),
        conversationHistory: Object.fromEntries(this.conversationHistory.entries()),
        greetedContacts: Array.from(this.greetedContacts.values()),
      };
      const tmpPath = `${this.stateFilePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.stateFilePath);
    } catch {
      // Non-fatal persistence failure (e.g. read-only FS)
    }
  }

  private schedulePersist(): void {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persistNow();
    }, 120);
  }

  public hasBeenGreeted(jid: string): boolean {
    return this.greetedContacts.has(jid);
  }

  public markGreeted(jid: string): void {
    this.greetedContacts.add(jid);
    this.schedulePersist();
  }

  private bindClientEvents(client: BaileysWhatsAppClient): void {
    client.on('status', (status, detail) => {
      this.log('whatsapp', status === 'error' ? 'error' : 'info', `WhatsApp status: ${status}. ${detail || ''}`);
      this.events.emit('status', {
        status,
        detail: detail || '',
        connectedUser: client.connectedUser,
        timestamp: Date.now(),
      });
    });

    client.on('qr', () => {
      this.log('whatsapp', 'info', 'New WhatsApp QR code generated. Awaiting owner scan.');
    });

    client.on('error', (err) => {
      this.log('whatsapp', 'error', `WhatsApp error: ${redactText(err.message)}`);
    });

    client.on('directory', (items: WhatsAppDirectoryItem[]) => {
      if (!Array.isArray(items)) return;
      for (const item of items) {
        if (!item?.jid) continue;
        this.directory.set(item.jid, item);
        const existingContact = this.contacts.get(item.jid);
        if (existingContact && item.name && !/^\d+$/.test(item.name)) {
          existingContact.name = item.name;
        }
      }
      this.schedulePersist();
      this.events.emit('directory', this.getWhatsAppDirectory());
    });
  }

  public resolveGroupName(jid: string): string {
    const dir = this.directory.get(jid) || this.client.directory.get(jid);
    if (dir?.name) return dir.name;
    return jid.replace('@g.us', '');
  }

  public getWhatsAppDirectory(): {
    groups: WhatsAppDirectoryItem[];
    contacts: WhatsAppDirectoryItem[];
    all: WhatsAppDirectoryItem[];
  } {
    const merged = new Map<string, WhatsAppDirectoryItem>();

    // Seed from existing contacts & activity first
    for (const c of this.contacts.values()) {
      if (!c.jid || c.jid === 'status@broadcast') continue;
      const isGroup = c.jid.endsWith('@g.us');
      merged.set(c.jid, {
        jid: c.jid,
        name: c.name || c.phone || c.jid.split('@')[0],
        phone: c.phone || c.jid.split('@')[0],
        isGroup,
        lastUpdated: c.lastSeen || Date.now(),
      });
    }

    // Overlay persisted directory
    for (const d of this.directory.values()) {
      if (!d.jid || d.jid === 'status@broadcast') continue;
      merged.set(d.jid, d);
    }

    // Overlay freshest live Baileys client directory
    for (const d of this.client.directory.values()) {
      if (!d.jid || d.jid === 'status@broadcast') continue;
      merged.set(d.jid, d);
    }

    const all = Array.from(merged.values()).sort((a, b) => {
      if (a.isGroup !== b.isGroup) return a.isGroup ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    return {
      groups: all.filter((i) => i.isGroup),
      contacts: all.filter((i) => !i.isGroup),
      all,
    };
  }

  private readSavedSessionPhoneDigits(): string {
    try {
      const credsPath = path.resolve(process.cwd(), this.appConfig.whatsapp.session_dir, 'creds.json');
      if (fs.existsSync(credsPath)) {
        const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8')) as { me?: { id?: string } };
        const digits = normalizeStorePhoneDigits(creds?.me?.id);
        if (digits) return digits;
      }
    } catch {
      // Ignore creds read failure
    }
    return '';
  }

  private getAttribution(mode: 'whatsapp' | 'workspace'): { accountId?: string; accountPhone?: string } {
    const connectedDigits = normalizeStorePhoneDigits(this.client.connectedUser?.id);
    const activeDigits = normalizeStorePhoneDigits(this.activeAccountContext?.phoneNumber);
    if (mode === 'whatsapp') {
      const accountPhone = connectedDigits || activeDigits || undefined;
      const accountId =
        this.activeAccountContext?.accountId &&
        (!connectedDigits || !activeDigits || storePhonesMatch(connectedDigits, activeDigits))
          ? this.activeAccountContext.accountId
          : undefined;
      return { accountId, accountPhone };
    }
    const accountPhone = activeDigits || connectedDigits || undefined;
    const accountId = this.activeAccountContext?.accountId || undefined;
    return { accountId, accountPhone };
  }

  public upsertWorkflow(
    input: Omit<CustomWorkflow, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): CustomWorkflow {
    const now = Date.now();
    const safeId = input.id
      ? input.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80)
      : `wf_${now}_${Math.random().toString(36).slice(2, 6)}`;
    const existingIdx = this.workflows.findIndex((w) => w.id === safeId);
    const attr = this.getAttribution('workspace');
    const workflow: CustomWorkflow = {
      ...input,
      id: safeId,
      accountId: input.accountId ?? (existingIdx >= 0 ? this.workflows[existingIdx].accountId : attr.accountId),
      accountPhone: input.accountPhone ?? (existingIdx >= 0 ? this.workflows[existingIdx].accountPhone : attr.accountPhone),
      name: (input.name || 'Untitled Workflow').trim().slice(0, 80),
      description: (input.description || '').trim().slice(0, 240),
      triggerTags: (input.triggerTags || [])
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && t !== '#')
        .slice(0, 20),
      queryTags: (input.queryTags || [])
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && t !== '#')
        .slice(0, 15),
      selectedChats: (input.selectedChats || []).slice(0, 50),
      instructionPrompt: (input.instructionPrompt || '').trim().slice(0, 2000),
      createdAt: existingIdx >= 0 ? this.workflows[existingIdx].createdAt : now,
      updatedAt: now,
    };

    if (existingIdx >= 0) {
      this.workflows[existingIdx] = workflow;
    } else {
      this.workflows.unshift(workflow);
    }
    this.persistNow();
    this.events.emit('workflow', { action: 'upsert', workflow, workflows: this.workflows });
    return workflow;
  }

  public deleteWorkflow(id: string): boolean {
    const before = this.workflows.length;
    this.workflows = this.workflows.filter((w) => w.id !== id);
    if (this.workflows.length === before) return false;
    if (DEFAULT_8801938463001_WORKFLOWS.some((p) => p.id === id)) {
      this.dismissedPresetWorkflowIds.add(id);
    }
    this.persistNow();
    this.events.emit('workflow', { action: 'delete', id, workflows: this.workflows });
    return true;
  }

  public syncHomeworkBot880AccountState(
    active: boolean,
    accountCtx?: {
      accountId?: string;
      accountName?: string;
      ownerDisplayName?: string;
      phoneNumber?: string;
    } | null
  ): {
    active: boolean;
    isReceiveOnlyMode: boolean;
    workflows: CustomWorkflow[];
    workflowEntries: WorkflowEntry[];
    savedNotes: SavedNoteItem[];
  } {
    const presetIds = new Set(DEFAULT_8801938463001_WORKFLOWS.map((p) => p.id));
    let changed = false;
    this.isHomeworkBot880Active = active;
    if (accountCtx !== undefined) {
      this.activeAccountContext = accountCtx;
    }

    if (active) {
      for (const preset of DEFAULT_8801938463001_WORKFLOWS) {
        if (
          !this.dismissedPresetWorkflowIds.has(preset.id) &&
          !this.workflows.some((w) => w.id === preset.id)
        ) {
          this.workflows.push({ ...preset });
          changed = true;
        }
      }
      if (!this.isReceiveOnlyMode) {
        this.isReceiveOnlyMode = true;
        changed = true;
      }
    } else {
      const before = this.workflows.length;
      this.workflows = this.workflows.filter((w) => !presetIds.has(w.id));
      if (this.workflows.length !== before) {
        changed = true;
      }
      if (this.isReceiveOnlyMode) {
        this.isReceiveOnlyMode = false;
        changed = true;
      }
    }

    const visibleWorkflows = this.getVisibleWorkflows();
    const visibleEntries = this.getVisibleWorkflowEntries();
    const visibleNotes = this.getVisibleSavedNotes();

    if (changed) {
      this.persistNow();
      this.events.emit('workflow', { action: 'sync', workflows: visibleWorkflows });
      this.emitAutomationState();
    }

    return {
      active,
      isReceiveOnlyMode: this.isReceiveOnlyMode,
      workflows: visibleWorkflows,
      workflowEntries: visibleEntries,
      savedNotes: visibleNotes,
    };
  }

  public getVisibleWorkflows(): CustomWorkflow[] {
    if (this.isHomeworkBot880Active) return this.workflows;
    const presetIds = new Set(DEFAULT_8801938463001_WORKFLOWS.map((p) => p.id));
    return this.workflows.filter((w) => !presetIds.has(w.id) && w.pattern !== 'homework');
  }

  public getVisibleWorkflowEntries(): WorkflowEntry[] {
    if (this.isHomeworkBot880Active) return this.workflowEntries;
    return this.workflowEntries.filter(
      (e) => e.pattern !== 'homework' && e.workflowId !== 'wf_hw_8801938463001'
    );
  }

  public getVisibleSavedNotes(): SavedNoteItem[] {
    if (this.isHomeworkBot880Active) return this.savedNotes;
    return this.savedNotes.filter((n) => n.id !== 'note_welcome_8801938463001');
  }

  public upsertNote(input: {
    id?: string;
    accountId?: string;
    accountPhone?: string;
    title: string;
    content: string;
    source?: 'whatsapp' | 'website';
    sourceName?: string;
    pinned?: boolean;
  }): SavedNoteItem {
    const now = Date.now();
    const safeId = (
      input.id || `note_${now}_${Math.random().toString(36).slice(2, 6)}`
    )
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 120);
    const existingIdx = this.savedNotes.findIndex((n) => n.id === safeId);
    const existing = existingIdx >= 0 ? this.savedNotes[existingIdx] : undefined;
    const attr = this.getAttribution(input.source === 'whatsapp' ? 'whatsapp' : 'workspace');

    const note: SavedNoteItem = {
      id: safeId,
      accountId: input.accountId ?? existing?.accountId ?? attr.accountId,
      accountPhone: input.accountPhone ?? existing?.accountPhone ?? attr.accountPhone,
      title: (input.title.trim() || 'Saved Note').slice(0, 120),
      content: (input.content.trim() || input.title.trim() || 'Saved note').slice(0, 2000),
      source: existing?.source || input.source || 'website',
      sourceName: (existing?.sourceName || input.sourceName || 'Website Console').slice(0, 120),
      pinned: typeof input.pinned === 'boolean' ? input.pinned : Boolean(existing?.pinned),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    if (existingIdx >= 0) {
      this.savedNotes[existingIdx] = note;
    } else {
      this.savedNotes.unshift(note);
      if (this.savedNotes.length > MAX_SAVED_NOTES) {
        this.savedNotes.pop();
      }
    }
    this.persistNow();
    this.events.emit('note', note);
    return note;
  }

  public deleteNote(id: string): boolean {
    const before = this.savedNotes.length;
    this.savedNotes = this.savedNotes.filter((n) => n.id !== id);
    if (this.savedNotes.length === before) return false;
    this.persistNow();
    this.events.emit('note_deleted', { id });
    return true;
  }

  public recordWorkflowEntry(
    entry: Omit<WorkflowEntry, 'id'> & { id?: string }
  ): WorkflowEntry {
    const safeId = (
      entry.id || `wfe_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    )
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 120);
    const attr = this.getAttribution('whatsapp');
    const fullEntry: WorkflowEntry = {
      ...entry,
      id: safeId,
      accountId: entry.accountId ?? attr.accountId,
      accountPhone: entry.accountPhone ?? attr.accountPhone,
    };
    const existingIdx = this.workflowEntries.findIndex((e) => e.id === safeId);
    if (existingIdx >= 0) {
      this.workflowEntries[existingIdx] = fullEntry;
    } else {
      this.workflowEntries.unshift(fullEntry);
      if (this.workflowEntries.length > MAX_WORKFLOW_ENTRIES) {
        this.workflowEntries.pop();
      }
    }
    this.persistNow();
    this.events.emit('workflow_entry', fullEntry);
    return fullEntry;
  }

  public updateWorkflowEntryStatus(
    id: string,
    status: WorkflowEntryStatus
  ): WorkflowEntry | null {
    const found = this.workflowEntries.find((e) => e.id === id);
    if (!found) return null;
    found.status = status;
    this.persistNow();
    this.events.emit('workflow_entry', found);
    return found;
  }

  public deleteWorkflowEntry(id: string): boolean {
    const before = this.workflowEntries.length;
    this.workflowEntries = this.workflowEntries.filter((e) => e.id !== id);
    if (this.workflowEntries.length === before) return false;
    this.persistNow();
    this.events.emit('workflow_entry_deleted', { id });
    return true;
  }

  public log(
    category: LogEntry['category'],
    level: LogEntry['level'],
    message: string,
    meta?: any
  ): LogEntry {
    const attr = this.getAttribution(category === 'whatsapp' || category === 'ai' ? 'whatsapp' : 'workspace');
    const entry: LogEntry = {
      id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      accountId: attr.accountId,
      accountPhone: attr.accountPhone,
      timestamp: Date.now(),
      category,
      level,
      message: redactText(message),
      meta: meta ? redactText(JSON.stringify(meta)) : undefined,
    };

    this.logs.unshift(entry);
    if (this.logs.length > this.appConfig.storage.max_log_entries) {
      this.logs.pop();
    }

    this.schedulePersist();
    this.events.emit('log', entry);
    return entry;
  }

  public recordActivityMessage(
    entry: Omit<ActivityMessage, 'updatedAt' | 'timestamp'> & { timestamp?: number }
  ): ActivityMessage {
    const safeId = entry.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
    const existingIdx = this.activityMessages.findIndex((m) => m.id === safeId);
    const now = Date.now();
    const attr = this.getAttribution('whatsapp');
    const record: ActivityMessage = {
      ...entry,
      id: safeId,
      accountId: entry.accountId ?? (existingIdx >= 0 ? this.activityMessages[existingIdx].accountId : attr.accountId),
      accountPhone: entry.accountPhone ?? (existingIdx >= 0 ? this.activityMessages[existingIdx].accountPhone : attr.accountPhone),
      senderName: (entry.senderName || 'Unknown Contact').slice(0, 80),
      senderPhone: (entry.senderPhone || '').slice(0, 32),
      groupName: (entry.groupName || '').slice(0, 80),
      body: redactText(entry.body || '').slice(0, 2000),
      suggestedReply: redactText(entry.suggestedReply || '').slice(0, 2000),
      reason: redactText(entry.reason || '').slice(0, 240),
      timestamp: entry.timestamp || now,
      updatedAt: now,
    };

    if (existingIdx >= 0) {
      this.activityMessages[existingIdx] = record;
    } else {
      this.activityMessages.unshift(record);
      if (this.activityMessages.length > MAX_ACTIVITY_MESSAGES) {
        this.activityMessages.pop();
      }
    }

    // Flush immediately for held/sent/received ledger entries so reloads never lose them
    this.persistNow();
    this.events.emit('activity', record);
    return record;
  }

  public getActiveHoldForJid(remoteJid: string): ActivityMessage | null {
    return (
      this.activityMessages.find(
        (m) => m.remoteJid === remoteJid && m.direction === 'held' && m.status === 'held'
      ) || null
    );
  }

  public appendToHeldConversation(
    holdId: string,
    followUpBody: string,
    updatedReply?: string,
    escalateToEmergency?: boolean
  ): ActivityMessage | null {
    const found = this.activityMessages.find((m) => m.id === holdId);
    if (!found) return null;
    const cleanFollowUp = redactText(followUpBody).trim();
    if (cleanFollowUp) {
      found.body = `${found.body}\n[Follow-up]: ${cleanFollowUp}`.slice(0, 2000);
    }
    if (escalateToEmergency) {
      found.holdCategory = 'emergency';
      if (!found.reason.toLowerCase().includes('emergency')) {
        found.reason = `Emergency escalation on held conversation (${found.reason})`.slice(0, 240);
      }
    }
    if (updatedReply) {
      found.suggestedReply = redactText(updatedReply).slice(0, 2000);
    }
    found.updatedAt = Date.now();
    this.persistNow();
    this.events.emit('activity', found);
    return found;
  }

  public updateActivityMessageStatus(
    id: string,
    patch: Partial<Pick<ActivityMessage, 'direction' | 'status' | 'suggestedReply'>>
  ): ActivityMessage | null {
    const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
    const found = this.activityMessages.find((m) => m.id === safeId);
    if (!found) return null;
    if (patch.direction) found.direction = patch.direction;
    if (patch.status) found.status = patch.status;
    if (patch.suggestedReply !== undefined) {
      found.suggestedReply = redactText(patch.suggestedReply).slice(0, 2000);
    }
    found.updatedAt = Date.now();
    this.persistNow();
    this.events.emit('activity', found);
    return found;
  }

  public getOrCreateContact(jid: string, name?: string): ContactPolicy {
    let contact = this.contacts.get(jid);
    if (!contact) {
      const cleanPhone = jid.replace('@s.whatsapp.net', '').replace('@g.us', '');
      contact = {
        jid,
        phone: cleanPhone,
        name: name || redactPhone(cleanPhone),
        enabled: true,
        policy: 'auto',
        messageCount: 0,
        lastSeen: Date.now(),
      };
      this.contacts.set(jid, contact);
    } else {
      if (name && (!contact.name || contact.name.startsWith('+') || contact.name.includes('*'))) {
        contact.name = name;
      }
      contact.lastSeen = Date.now();
    }
    this.schedulePersist();
    return contact;
  }

  public recordConversation(
    jid: string,
    turn: ConversationTurn
  ): void {
    const history = this.conversationHistory.get(jid) || [];
    history.push(turn);

    // Limit retention
    const maxRetain = this.persona.automation.max_history_turns * 2;
    if (history.length > maxRetain) {
      history.splice(0, history.length - maxRetain);
    }

    this.conversationHistory.set(jid, history);
    this.schedulePersist();
  }

  public addReviewItem(item: Omit<ReviewItem, 'id' | 'timestamp' | 'status'>): ReviewItem {
    const reviewItem: ReviewItem = {
      ...item,
      id: `rev_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: Date.now(),
      status: 'pending',
    };
    this.reviewQueue.unshift(reviewItem);
    if (this.reviewQueue.length > MAX_REVIEW_ITEMS) {
      this.reviewQueue.pop();
    }
    this.persistNow();
    this.events.emit('review', reviewItem);
    return reviewItem;
  }

  public updateReviewItemStatus(id: string, status: ReviewItem['status']): ReviewItem | null {
    const found = this.reviewQueue.find((r) => r.id === id);
    if (!found) return null;
    found.status = status;
    this.persistNow();
    this.events.emit('review', found);
    return found;
  }

  public clearHistory(): void {
    this.conversationHistory.clear();
    this.deduplicator.clear();
    this.rateLimiter.clear();
    this.persistNow();
    this.log('system', 'info', 'Cleared all local conversation history and rate limits.');
  }

  public clearLogs(): void {
    this.logs = [];
    this.persistNow();
    this.events.emit('logs_cleared', { timestamp: Date.now() });
  }
}

// Singleton global store
export const agentStore = new AgentStateStore();

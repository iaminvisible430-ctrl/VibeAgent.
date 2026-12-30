import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ArrowLeft,
  Bot,
  ClipboardList,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import { LandingPage } from './components/LandingPage.tsx';
import { LayoutModeToggle, type LayoutMode } from './components/LayoutModeToggle.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { CreateAccountModal } from './components/CreateAccountModal.tsx';
import { AccountDashboard } from './components/AccountDashboard.tsx';
import { AccountMessagesPanel } from './components/AccountMessagesPanel.tsx';
import { AccountPermissionsPanel } from './components/AccountPermissionsPanel.tsx';
import { WorkflowsPanel } from './components/WorkflowsPanel.tsx';
import { McpServerPanel } from './components/McpServerPanel.tsx';
import { OAuthConsentPage } from './components/OAuthConsentPage.tsx';
import { AccountLogsPanel } from './components/AccountLogsPanel.tsx';
import { AccountSettingsPanel } from './components/AccountSettingsPanel.tsx';
import type { ProviderStatusInfo } from './components/AIProviderCard.tsx';
import { ConnectionPanel } from './components/ConnectionPanel.tsx';
import { useAuth } from './contexts/AuthContext.tsx';
import {
  addAccountMessage,
  createVibeAccount,
  deleteAccountNote,
  deleteAccountWorkflow,
  deleteContactRule,
  deleteVibeAccount,
  deleteWorkflowEntryFirestore,
  resolveHeldMessage,
  saveAccountNote,
  saveAccountWorkflow,
  saveContactRule,
  seedHomeworkBotWorkflowsForAccount,
  subscribeAccountLogs,
  subscribeAccountMessages,
  subscribeAccountNotes,
  subscribeAccountWorkflows,
  subscribeContactRules,
  subscribeUserAccounts,
  subscribeWorkflowEntries,
  syncServerLogToFirestore,
  syncServerMessageToFirestore,
  syncServerNoteToFirestore,
  syncWorkflowEntryToFirestore,
  updateVibeAccount,
  updateWorkflowEntryStatusFirestore,
  type UpdateVibeAccountPatch,
} from './lib/accountsService.ts';
import {
  isHomeworkBot880Account,
  phonesMatch,
  timestampToMillis,
  type AccountLog,
  type AccountMessage,
  type AccountNote,
  type ContactRule,
  type CreateVibeAccountInput,
  type CustomWorkflow,
  type VibeAccount,
  type WhatsAppDirectory,
  type WorkflowAudience,
  type WorkflowEntry,
  type WorkflowEntryStatus,
  type WorkflowPattern,
  type WorkflowReplyMode,
  type WorkflowTargetChat,
  type WorkflowTargetMode,
  type WorkflowTriggerMode,
} from './lib/types.ts';

type ConsoleTab =
  | 'dashboard'
  | 'messages'
  | 'workflows'
  | 'mcp'
  | 'permissions'
  | 'connection'
  | 'logs'
  | 'settings';

export default function App() {
  const { user, authReady, signOutUser } = useAuth();

  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const [layoutMode, setLayoutMode] = useState<LayoutMode>(() => {
    const saved = localStorage.getItem('layoutMode');
    if (saved === 'mobile' || saved === 'desktop') return saved;
    return typeof window !== 'undefined' && window.innerWidth < 1024 ? 'mobile' : 'desktop';
  });

  const [view, setView] = useState<'landing' | 'console'>('landing');
  const [activeTab, setActiveTab] = useState<ConsoleTab>('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Workspace user accounts (persisted on server disk + localStorage cache)
  const [accounts, setAccounts] = useState<VibeAccount[]>([]);
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(() => {
    try {
      return typeof window !== 'undefined'
        ? window.localStorage.getItem('vibeagent_selected_account_id')
        : null;
    } catch {
      return null;
    }
  });
  const [accountMessages, setAccountMessages] = useState<AccountMessage[]>([]);
  const [accountLogs, setAccountLogs] = useState<AccountLog[]>([]);
  const [contactRules, setContactRules] = useState<ContactRule[]>([]);
  const [accountWorkflows, setAccountWorkflows] = useState<CustomWorkflow[]>([]);
  const [accountWorkflowEntries, setAccountWorkflowEntries] = useState<WorkflowEntry[]>([]);
  const [accountNotes, setAccountNotes] = useState<AccountNote[]>([]);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);

  // Live persisted server events (SSE stream + disk-backed ledger)
  const [serverMessages, setServerMessages] = useState<
    Array<{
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
    }>
  >([]);
  const [serverLogs, setServerLogs] = useState<
    Array<{
      id: string;
      accountId?: string;
      accountPhone?: string;
      timestamp: number;
      level: 'info' | 'warn' | 'error' | 'security';
      category: string;
      message: string;
    }>
  >([]);
  const [serverWorkflows, setServerWorkflows] = useState<CustomWorkflow[]>([]);
  const [serverWorkflowEntries, setServerWorkflowEntries] = useState<WorkflowEntry[]>([]);
  const [serverNotes, setServerNotes] = useState<
    Array<{
      id: string;
      accountId?: string;
      accountPhone?: string;
      title: string;
      content: string;
      source: 'whatsapp' | 'website';
      sourceName: string;
      pinned: boolean;
      createdAt: number;
      updatedAt: number;
    }>
  >([]);
  const [whatsappDirectory, setWhatsappDirectory] = useState<WhatsAppDirectory>({
    groups: [],
    contacts: [],
    all: [],
  });
  const [isRealtimeConnected, setIsRealtimeConnected] = useState(false);
  const syncedMsgIdsRef = useRef<Set<string>>(new Set());
  const syncedLogIdsRef = useRef<Set<string>>(new Set());
  const syncedWorkflowEntryIdsRef = useRef<Set<string>>(new Set());
  const syncedNoteIdsRef = useRef<Set<string>>(new Set());
  const hydratedWorkflowToServerRef = useRef<Set<string>>(new Set());
  const lastSyncedHomeworkBotKeyRef = useRef<string | null>(null);

  // Create / Edit modal state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<VibeAccount | null>(null);

  // Real Baileys server status (no mock simulator)
  const [statusData, setStatusData] = useState<{
    status: string;
    connectedUser: { id: string; name: string } | null;
    hasSavedSession?: boolean;
    isAutoReplyEnabled: boolean;
    isEmergencyStop: boolean;
    isReceiveOnlyMode?: boolean;
    autoResumeAt?: number | null;
    provider: ProviderStatusInfo;
    persona: {
      name: string;
      owner: string;
      tone: string;
      preferredLanguage: string;
      cooldownSeconds: number;
      humanReviewMode: boolean;
    };
    stats: {
      uptimeSeconds: number;
      totalContacts: number;
      pendingReviews: number;
      logCount: number;
    };
  }>({
    status: 'disconnected',
    connectedUser: null,
    hasSavedSession: false,
    isAutoReplyEnabled: true,
    isEmergencyStop: false,
    isReceiveOnlyMode: false,
    autoResumeAt: null,
    provider: {
      type: 'gemini',
      model: 'gemini-3.5-flash-lite',
      visionModel: 'gemini-3.5-flash-lite',
      baseUrl: 'Google AI Studio (Server-Side)',
      hasKey: true,
      hasGeminiKey: true,
    },
    persona: {
      name: 'VibeAgent',
      owner: 'Owner',
      tone: 'friendly and professional',
      preferredLanguage: 'en',
      cooldownSeconds: 0,
      humanReviewMode: false,
    },
    stats: {
      uptimeSeconds: 0,
      totalContacts: 0,
      pendingReviews: 0,
      logCount: 0,
    },
  });

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDarkMode]);

  useEffect(() => {
    localStorage.setItem('layoutMode', layoutMode);
  }, [layoutMode]);

  const fetchStatus = async () => {
    try {
      const res = await fetch('/api/status');
      if (res.ok) {
        const data = await res.json();
        setStatusData(data);
      }
    } catch {
      // Offline or booting
    }
  };

  useEffect(() => {
    void fetchStatus();
    const interval = setInterval(() => void fetchStatus(), 10000);
    return () => clearInterval(interval);
  }, []);

  // Realtime Server-Sent Events subscription for instant WhatsApp activity & logs
  useEffect(() => {
    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const loadActivityFallback = async () => {
      try {
        const [actRes, wfRes, dirRes, notesRes] = await Promise.all([
          fetch('/api/activity'),
          fetch('/api/workflows'),
          fetch('/api/whatsapp/directory'),
          fetch('/api/notes'),
        ]);
        if (!cancelled && actRes.ok) {
          const data = await actRes.json();
          if (Array.isArray(data.messages)) setServerMessages(data.messages);
          if (Array.isArray(data.logs)) setServerLogs(data.logs);
        }
        if (!cancelled && wfRes.ok) {
          const wfData = await wfRes.json();
          if (Array.isArray(wfData.workflows)) setServerWorkflows(wfData.workflows);
          if (Array.isArray(wfData.entries)) setServerWorkflowEntries(wfData.entries);
        }
        if (!cancelled && notesRes.ok) {
          const notesData = await notesRes.json();
          if (Array.isArray(notesData.notes)) setServerNotes(notesData.notes);
        }
        if (!cancelled && dirRes.ok) {
          const dirData = await dirRes.json();
          if (Array.isArray(dirData.all)) {
            setWhatsappDirectory({
              groups: Array.isArray(dirData.groups) ? dirData.groups : [],
              contacts: Array.isArray(dirData.contacts) ? dirData.contacts : [],
              all: dirData.all,
            });
          }
        }
      } catch {
        // Offline or booting
      }
    };

    const connectSSE = () => {
      if (cancelled) return;
      try {
        es = new EventSource('/api/events');

        es.onopen = () => {
          if (!cancelled) setIsRealtimeConnected(true);
        };

        es.addEventListener('init', (ev) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse((ev as MessageEvent).data);
            setIsRealtimeConnected(true);
            if (Array.isArray(payload.messages)) setServerMessages(payload.messages);
            if (Array.isArray(payload.logs)) setServerLogs(payload.logs);
            if (Array.isArray(payload.workflows)) setServerWorkflows(payload.workflows);
            if (Array.isArray(payload.workflowEntries)) {
              setServerWorkflowEntries(payload.workflowEntries);
            }
            if (Array.isArray(payload.savedNotes)) {
              setServerNotes(payload.savedNotes);
            }
            if (payload.whatsappDirectory && Array.isArray(payload.whatsappDirectory.all)) {
              setWhatsappDirectory({
                groups: Array.isArray(payload.whatsappDirectory.groups)
                  ? payload.whatsappDirectory.groups
                  : [],
                contacts: Array.isArray(payload.whatsappDirectory.contacts)
                  ? payload.whatsappDirectory.contacts
                  : [],
                all: payload.whatsappDirectory.all,
              });
            }
            if (payload.status) {
              setStatusData((prev) => ({
                ...prev,
                status: payload.status,
                connectedUser: payload.connectedUser ?? prev.connectedUser,
                hasSavedSession: payload.hasSavedSession ?? prev.hasSavedSession,
                isAutoReplyEnabled: payload.isAutoReplyEnabled ?? prev.isAutoReplyEnabled,
                isEmergencyStop: payload.isEmergencyStop ?? prev.isEmergencyStop,
                isReceiveOnlyMode: payload.isReceiveOnlyMode ?? prev.isReceiveOnlyMode,
                autoResumeAt: payload.autoResumeAt !== undefined ? payload.autoResumeAt : prev.autoResumeAt,
              }));
            }
          } catch {
            // Ignore malformed init payload
          }
        });

        es.addEventListener('activity', (ev) => {
          if (cancelled) return;
          try {
            const record = JSON.parse((ev as MessageEvent).data);
            setServerMessages((prev) => {
              const idx = prev.findIndex((m) => m.id === record.id);
              if (idx >= 0) {
                const next = prev.slice();
                next[idx] = record;
                return next;
              }
              return [record, ...prev].slice(0, 300);
            });
          } catch {
            // Ignore
          }
        });

        es.addEventListener('log', (ev) => {
          if (cancelled) return;
          try {
            const entry = JSON.parse((ev as MessageEvent).data);
            setServerLogs((prev) => {
              if (prev.some((l) => l.id === entry.id)) return prev;
              return [entry, ...prev].slice(0, 500);
            });
          } catch {
            // Ignore
          }
        });

        es.addEventListener('status', (ev) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse((ev as MessageEvent).data);
            setStatusData((prev) => ({
              ...prev,
              status: payload.status ?? prev.status,
              connectedUser: payload.connectedUser ?? prev.connectedUser,
            }));
          } catch {
            // Ignore
          }
        });

        es.addEventListener('automation', (ev) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse((ev as MessageEvent).data);
            setStatusData((prev) => ({
              ...prev,
              isAutoReplyEnabled:
                typeof payload.isAutoReplyEnabled === 'boolean'
                  ? payload.isAutoReplyEnabled
                  : prev.isAutoReplyEnabled,
              isEmergencyStop:
                typeof payload.isEmergencyStop === 'boolean'
                  ? payload.isEmergencyStop
                  : prev.isEmergencyStop,
              isReceiveOnlyMode:
                typeof payload.isReceiveOnlyMode === 'boolean'
                  ? payload.isReceiveOnlyMode
                  : prev.isReceiveOnlyMode,
              autoResumeAt:
                payload.autoResumeAt !== undefined ? payload.autoResumeAt : prev.autoResumeAt,
            }));
          } catch {
            // Ignore
          }
        });

        es.addEventListener('logs_cleared', () => {
          if (!cancelled) setServerLogs([]);
        });

        es.addEventListener('directory', (ev) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse((ev as MessageEvent).data);
            if (payload && Array.isArray(payload.all)) {
              setWhatsappDirectory({
                groups: Array.isArray(payload.groups) ? payload.groups : [],
                contacts: Array.isArray(payload.contacts) ? payload.contacts : [],
                all: payload.all,
              });
            }
          } catch {
            // Ignore
          }
        });

        es.addEventListener('workflow', (ev) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse((ev as MessageEvent).data);
            if (Array.isArray(payload?.workflows)) {
              setServerWorkflows(payload.workflows);
            }
          } catch {
            // Ignore
          }
        });

        es.addEventListener('workflow_entry', (ev) => {
          if (cancelled) return;
          try {
            const entry = JSON.parse((ev as MessageEvent).data) as WorkflowEntry;
            setServerWorkflowEntries((prev) => {
              const idx = prev.findIndex((e) => e.id === entry.id);
              if (idx >= 0) {
                const next = prev.slice();
                next[idx] = entry;
                return next;
              }
              return [entry, ...prev].slice(0, 300);
            });
          } catch {
            // Ignore
          }
        });

        es.addEventListener('workflow_entry_deleted', (ev) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse((ev as MessageEvent).data);
            if (payload?.id) {
              setServerWorkflowEntries((prev) => prev.filter((e) => e.id !== payload.id));
            }
          } catch {
            // Ignore
          }
        });

        es.addEventListener('note', (ev) => {
          if (cancelled) return;
          try {
            const note = JSON.parse((ev as MessageEvent).data);
            setServerNotes((prev) => {
              const idx = prev.findIndex((n) => n.id === note.id);
              if (idx >= 0) {
                const next = prev.slice();
                next[idx] = note;
                return next;
              }
              return [note, ...prev].slice(0, 400);
            });
          } catch {
            // Ignore
          }
        });

        es.addEventListener('note_deleted', (ev) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse((ev as MessageEvent).data);
            if (payload?.id) {
              setServerNotes((prev) => prev.filter((n) => n.id !== payload.id));
            }
          } catch {
            // Ignore
          }
        });

        es.onerror = () => {
          if (cancelled) return;
          setIsRealtimeConnected(false);
          if (es) {
            es.close();
            es = null;
          }
          reconnectTimer = setTimeout(connectSSE, 3000);
        };
      } catch {
        setIsRealtimeConnected(false);
        reconnectTimer = setTimeout(connectSSE, 3000);
      }
    };

    void loadActivityFallback();
    connectSSE();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (es) es.close();
    };
  }, []);

  // Subscribe to signed-in user's unlimited VibeAgent accounts
  useEffect(() => {
    if (!authReady || !user) {
      setAccounts([]);
      setAccountsLoaded(false);
      setSelectedAccountId(null);
      return;
    }
    setFirestoreError(null);
    const unsub = subscribeUserAccounts(
      user.uid,
      (items) => {
        setAccounts(items);
        setAccountsLoaded(true);
        setSelectedAccountId((prev) => {
          if (prev && items.some((a) => a.id === prev)) return prev;
          return items[0]?.id ?? null;
        });
      },
      (err) => {
        setFirestoreError(err.message);
        setAccountsLoaded(true);
      }
    );
    return unsub;
  }, [authReady, user]);

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) ?? accounts[0] ?? null,
    [accounts, selectedAccountId]
  );

  useEffect(() => {
    try {
      if (typeof window === 'undefined') return;
      if (activeAccount?.id) {
        window.localStorage.setItem('vibeagent_selected_account_id', activeAccount.id);
      } else {
        window.localStorage.removeItem('vibeagent_selected_account_id');
      }
    } catch {
      // Ignore storage errors
    }
  }, [activeAccount?.id]);

  const isActiveHomeworkBotAccount = useMemo(
    () => isHomeworkBot880Account(activeAccount),
    [activeAccount]
  );

  const doesServerRecordBelongToActiveAccount = (record: {
    accountId?: string;
    accountPhone?: string;
  }): boolean => {
    if (!activeAccount) return false;
    if (record.accountId) {
      return record.accountId === activeAccount.id;
    }
    if (record.accountPhone) {
      return phonesMatch(record.accountPhone, activeAccount.phoneNumber);
    }
    const connectedId = statusData.connectedUser?.id;
    return Boolean(connectedId && phonesMatch(connectedId, activeAccount.phoneNumber));
  };

  const isActiveAccountWhatsappMatched = useMemo(() => {
    if (!activeAccount) return false;
    const connectedId = statusData.connectedUser?.id;
    if (!connectedId) return false;
    return phonesMatch(connectedId, activeAccount.phoneNumber);
  }, [activeAccount, statusData.connectedUser?.id]);

  // Sync +8801938463001 Homework Bot & active account context to backend store
  useEffect(() => {
    const syncKey = activeAccount
      ? `${activeAccount.id}:${activeAccount.phoneNumber}:${isActiveHomeworkBotAccount ? '1' : '0'}`
      : 'none:0';
    if (lastSyncedHomeworkBotKeyRef.current === syncKey) return;
    lastSyncedHomeworkBotKeyRef.current = syncKey;
    void fetch('/api/automation/homework-bot-880', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        active: isActiveHomeworkBotAccount,
        account: activeAccount
          ? {
              accountId: activeAccount.id,
              accountName: activeAccount.accountName,
              ownerDisplayName: activeAccount.ownerDisplayName,
              phoneNumber: activeAccount.phoneNumber,
            }
          : null,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        if (typeof data.isReceiveOnlyMode === 'boolean') {
          setStatusData((prev) => ({
            ...prev,
            isReceiveOnlyMode: data.isReceiveOnlyMode,
          }));
        }
        if (Array.isArray(data.workflows)) {
          setServerWorkflows(data.workflows);
        }
      })
      .catch(() => {});
  }, [activeAccount?.id, activeAccount?.phoneNumber, isActiveHomeworkBotAccount]);

  // Subscribe to active account subcollections
  useEffect(() => {
    if (!user || !activeAccount) {
      setAccountMessages([]);
      setAccountLogs([]);
      setContactRules([]);
      setAccountWorkflows([]);
      setAccountWorkflowEntries([]);
      setAccountNotes([]);
      return;
    }
    const handleSubErr = (err: Error) => {
      try {
        const parsed = JSON.parse(err.message) as { error?: string; operationType?: string; path?: string };
        setFirestoreError(
          parsed?.error
            ? `Firestore (${parsed.operationType || 'read'} on ${parsed.path || 'workspace'}): ${parsed.error}`
            : err.message
        );
      } catch {
        setFirestoreError(err.message);
      }
    };

    const unsubMsgs = subscribeAccountMessages(
      activeAccount.id,
      user.uid,
      setAccountMessages,
      handleSubErr,
      activeAccount.phoneNumber
    );
    const unsubLogs = subscribeAccountLogs(
      activeAccount.id,
      user.uid,
      setAccountLogs,
      handleSubErr,
      activeAccount.phoneNumber
    );
    const unsubRules = subscribeContactRules(
      activeAccount.id,
      user.uid,
      setContactRules,
      handleSubErr
    );
    const unsubWorkflows = subscribeAccountWorkflows(
      activeAccount.id,
      user.uid,
      setAccountWorkflows,
      handleSubErr
    );
    const unsubWorkflowEntries = subscribeWorkflowEntries(
      activeAccount.id,
      user.uid,
      setAccountWorkflowEntries,
      handleSubErr
    );
    const unsubNotes = subscribeAccountNotes(
      activeAccount.id,
      user.uid,
      setAccountNotes,
      handleSubErr
    );
    return () => {
      unsubMsgs();
      unsubLogs();
      unsubRules();
      unsubWorkflows();
      unsubWorkflowEntries();
      unsubNotes();
    };
  }, [user, activeAccount?.id, activeAccount?.phoneNumber]);

  // Reset per-account sync cache when switching accounts
  useEffect(() => {
    syncedMsgIdsRef.current.clear();
    syncedLogIdsRef.current.clear();
    syncedWorkflowEntryIdsRef.current.clear();
    syncedNoteIdsRef.current.clear();
  }, [activeAccount?.id]);

  // Hydrate workspace workflows missing from server engine so reloads keep watching seamlessly
  useEffect(() => {
    if (!user || !activeAccount || accountWorkflows.length === 0) return;
    for (const wf of accountWorkflows) {
      if ((wf.id === 'wf_hw_8801938463001' || wf.id === 'wf_notes_8801938463001') && !isActiveHomeworkBotAccount) {
        continue;
      }
      const hydrationKey = `${activeAccount.id}:${wf.id}`;
      if (hydratedWorkflowToServerRef.current.has(hydrationKey)) continue;
      if (serverWorkflows.some((sw) => sw.id === wf.id && doesServerRecordBelongToActiveAccount(sw))) {
        hydratedWorkflowToServerRef.current.add(hydrationKey);
        continue;
      }
      hydratedWorkflowToServerRef.current.add(hydrationKey);
      void fetch('/api/workflows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...wf,
          accountId: wf.accountId || activeAccount.id,
          accountPhone: wf.accountPhone || activeAccount.phoneNumber,
        }),
      }).catch(() => {});
    }
  }, [user, activeAccount, accountWorkflows, serverWorkflows, isActiveHomeworkBotAccount]);

  // Idempotently persist real Baileys messages belonging ONLY to the active account
  useEffect(() => {
    if (!user || !activeAccount || serverMessages.length === 0) return;
    const toSync = serverMessages
      .filter((m) => doesServerRecordBelongToActiveAccount(m))
      .filter(
        (m) => !syncedMsgIdsRef.current.has(m.id) && !accountMessages.some((fm) => fm.id === `srv_${m.id}`)
      );
    if (toSync.length === 0) return;
    for (const msg of toSync.slice(0, 30)) {
      syncedMsgIdsRef.current.add(msg.id);
      void syncServerMessageToFirestore(activeAccount.id, user.uid, msg);
    }
  }, [user, activeAccount, serverMessages, accountMessages, statusData.connectedUser?.id]);

  // Idempotently persist captured workflow summaries belonging ONLY to active account
  useEffect(() => {
    if (!user || !activeAccount || serverWorkflowEntries.length === 0) return;
    const toSync = serverWorkflowEntries
      .filter((e) => doesServerRecordBelongToActiveAccount(e))
      .filter(
        (e) =>
          !syncedWorkflowEntryIdsRef.current.has(e.id) &&
          !accountWorkflowEntries.some((fe) => fe.id === e.id)
      );
    if (toSync.length === 0) return;
    for (const entry of toSync.slice(0, 30)) {
      syncedWorkflowEntryIdsRef.current.add(entry.id);
      void syncWorkflowEntryToFirestore(activeAccount.id, user.uid, entry);
    }
  }, [user, activeAccount, serverWorkflowEntries, accountWorkflowEntries, statusData.connectedUser?.id]);

  // Idempotently persist WhatsApp Save Notes belonging ONLY to active account
  useEffect(() => {
    if (!user || !activeAccount || serverNotes.length === 0) return;
    const toSync = serverNotes
      .filter((n) => doesServerRecordBelongToActiveAccount(n))
      .filter(
        (n) => !syncedNoteIdsRef.current.has(n.id) && !accountNotes.some((fn) => fn.id === n.id)
      );
    if (toSync.length === 0) return;
    for (const note of toSync.slice(0, 30)) {
      syncedNoteIdsRef.current.add(note.id);
      void syncServerNoteToFirestore(activeAccount.id, user.uid, note);
    }
  }, [user, activeAccount, serverNotes, accountNotes, statusData.connectedUser?.id]);

  // Idempotently persist real Baileys audit/security logs belonging ONLY to active account
  useEffect(() => {
    if (!user || !activeAccount || serverLogs.length === 0) return;
    const toSync = serverLogs
      .filter((l) => doesServerRecordBelongToActiveAccount(l))
      .filter((l) => l.level === 'security' || l.level === 'warn' || l.level === 'error' || l.category === 'whatsapp' || l.category === 'ai')
      .filter((l) => !syncedLogIdsRef.current.has(l.id) && !accountLogs.some((fl) => fl.id === `srv_${l.id}`));
    if (toSync.length === 0) return;
    for (const log of toSync.slice(0, 30)) {
      syncedLogIdsRef.current.add(log.id);
      void syncServerLogToFirestore(activeAccount.id, user.uid, log);
    }
  }, [user, activeAccount, serverLogs, accountLogs, statusData.connectedUser?.id]);

  // Merge account + live persisted server messages cleanly (strictly scoped to active account)
  const mergedMessages = useMemo<AccountMessage[]>(() => {
    const map = new Map<string, AccountMessage>();
    for (const m of accountMessages) {
      map.set(m.id, m);
    }
    if (user && activeAccount) {
      for (const sm of serverMessages) {
        if (!doesServerRecordBelongToActiveAccount(sm)) continue;
        const key = `srv_${sm.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`.slice(0, 120);
        const existing = map.get(key);
        if (!existing) {
          map.set(key, {
            id: key,
            ownerId: user.uid,
            accountId: activeAccount.id,
            direction: sm.direction,
            holdCategory: sm.holdCategory,
            senderName: sm.senderName,
            senderPhone: sm.senderPhone,
            chatType: sm.chatType,
            groupName: sm.groupName,
            body: sm.body,
            suggestedReply: sm.suggestedReply,
            status: sm.status,
            reason: sm.reason,
            createdAt: sm.timestamp,
            updatedAt: sm.updatedAt || sm.timestamp,
          });
        } else {
          // Overlay newer follow-ups or hold category updates from backend ledger
          const hasLongerBody = sm.body && sm.body.length > existing.body.length;
          map.set(key, {
            ...existing,
            holdCategory: sm.holdCategory || existing.holdCategory,
            body: hasLongerBody ? sm.body : existing.body,
            reason: hasLongerBody && sm.reason ? sm.reason : existing.reason,
            suggestedReply: hasLongerBody && sm.suggestedReply ? sm.suggestedReply : existing.suggestedReply,
            updatedAt: Math.max(
              typeof existing.updatedAt === 'number' ? existing.updatedAt : 0,
              sm.updatedAt || 0
            ) || existing.updatedAt,
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const am = typeof a.createdAt === 'number' ? a.createdAt : (a.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
      const bm = typeof b.createdAt === 'number' ? b.createdAt : (b.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
      return bm - am;
    });
  }, [accountMessages, serverMessages, user, activeAccount, statusData.connectedUser?.id]);

  const mergedLogs = useMemo<AccountLog[]>(() => {
    const map = new Map<string, AccountLog>();
    for (const l of accountLogs) {
      map.set(l.id, l);
    }
    if (user && activeAccount) {
      for (const sl of serverLogs) {
        if (!doesServerRecordBelongToActiveAccount(sl)) continue;
        const key = `srv_${sl.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`.slice(0, 120);
        if (!map.has(key)) {
          map.set(key, {
            id: key,
            ownerId: user.uid,
            accountId: activeAccount.id,
            level: sl.level,
            category: sl.category,
            message: sl.message,
            createdAt: sl.timestamp,
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const am = typeof a.createdAt === 'number' ? a.createdAt : (a.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
      const bm = typeof b.createdAt === 'number' ? b.createdAt : (b.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
      return bm - am;
    });
  }, [accountLogs, serverLogs, user, activeAccount, statusData.connectedUser?.id]);

  const mergedWorkflows = useMemo<CustomWorkflow[]>(() => {
    const map = new Map<string, CustomWorkflow>();
    const homeworkBotPresetIds = new Set(['wf_hw_8801938463001', 'wf_notes_8801938463001']);
    for (const wf of accountWorkflows) {
      if (!isActiveHomeworkBotAccount && homeworkBotPresetIds.has(wf.id)) continue;
      map.set(wf.id, wf);
    }
    for (const swf of serverWorkflows) {
      if (!isActiveHomeworkBotAccount && homeworkBotPresetIds.has(swf.id)) continue;
      if (!doesServerRecordBelongToActiveAccount(swf) && !homeworkBotPresetIds.has(swf.id)) continue;
      map.set(swf.id, swf);
    }
    return Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }, [accountWorkflows, serverWorkflows, isActiveHomeworkBotAccount, activeAccount, statusData.connectedUser?.id]);

  const mergedWorkflowEntries = useMemo<WorkflowEntry[]>(() => {
    const map = new Map<string, WorkflowEntry>();
    for (const entry of accountWorkflowEntries) {
      map.set(entry.id, entry);
    }
    for (const se of serverWorkflowEntries) {
      if (!doesServerRecordBelongToActiveAccount(se)) continue;
      map.set(se.id, se);
    }
    return Array.from(map.values()).sort((a, b) => b.capturedAt - a.capturedAt);
  }, [accountWorkflowEntries, serverWorkflowEntries, activeAccount, statusData.connectedUser?.id]);

  const mergedNotes = useMemo<AccountNote[]>(() => {
    const map = new Map<string, AccountNote>();
    for (const n of accountNotes) {
      if (!isActiveHomeworkBotAccount && n.id === 'note_welcome_8801938463001') continue;
      map.set(n.id, n);
    }
    if (user && activeAccount) {
      for (const sn of serverNotes) {
        if (!isActiveHomeworkBotAccount && sn.id === 'note_welcome_8801938463001') continue;
        if (!doesServerRecordBelongToActiveAccount(sn)) continue;
        if (!map.has(sn.id)) {
          map.set(sn.id, {
            id: sn.id,
            ownerId: user.uid,
            accountId: activeAccount.id,
            title: sn.title,
            content: sn.content,
            source: sn.source,
            sourceName: sn.sourceName,
            pinned: sn.pinned,
            createdAt: sn.createdAt,
            updatedAt: sn.updatedAt,
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return (
        Math.max(timestampToMillis(b.updatedAt), timestampToMillis(b.createdAt)) -
        Math.max(timestampToMillis(a.updatedAt), timestampToMillis(a.createdAt))
      );
    });
  }, [accountNotes, serverNotes, user, activeAccount, isActiveHomeworkBotAccount, statusData.connectedUser?.id]);

  const handleOpenConsole = (tab: ConsoleTab = 'dashboard') => {
    setActiveTab(tab);
    setView('console');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConnect = async () => {
    await fetch('/api/connect', { method: 'POST' });
    await fetchStatus();
    if (user && activeAccount) {
      await updateVibeAccount(
        activeAccount.id,
        user.uid,
        { whatsappStatus: 'awaiting_qr' },
        'Initiated real Baileys WhatsApp QR pairing.'
      );
    }
  };

  const handleDisconnect = async () => {
    await fetch('/api/disconnect', { method: 'POST' });
    await fetchStatus();
    if (user && activeAccount) {
      await updateVibeAccount(
        activeAccount.id,
        user.uid,
        { whatsappStatus: 'disconnected' },
        'Disconnected Baileys WhatsApp session.'
      );
    }
  };

  const handleUnlink = async () => {
    await fetch('/api/unlink', { method: 'POST' });
    await fetchStatus();
    if (user && activeAccount) {
      await updateVibeAccount(
        activeAccount.id,
        user.uid,
        { whatsappStatus: 'unlinked' },
        'Unlinked and wiped local WhatsApp session credentials.'
      );
    }
  };

  const handleToggleEmergencyStop = async () => {
    const next = !statusData.isEmergencyStop;
    const res = await fetch('/api/emergency-stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: next }),
    });
    if (res.ok) {
      const data = await res.json();
      setStatusData((prev) => ({
        ...prev,
        isEmergencyStop: data.isEmergencyStop ?? next,
        isAutoReplyEnabled: data.isAutoReplyEnabled ?? prev.isAutoReplyEnabled,
        autoResumeAt: data.autoResumeAt !== undefined ? data.autoResumeAt : prev.autoResumeAt,
      }));
    } else {
      await fetchStatus();
    }
    if (user && activeAccount) {
      await updateVibeAccount(
        activeAccount.id,
        user.uid,
        { emergencyStop: next },
        next ? 'Emergency Stop activated — all automated replies halted.' : 'Emergency Stop cleared.'
      );
    }
  };

  const handleToggleAutoReply = async () => {
    const nextEnabled = !statusData.isAutoReplyEnabled;
    const res = await fetch('/api/ai/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: nextEnabled }),
    });
    if (res.ok) {
      const data = await res.json();
      setStatusData((prev) => ({
        ...prev,
        isAutoReplyEnabled: data.isAutoReplyEnabled ?? nextEnabled,
        isEmergencyStop: data.isEmergencyStop ?? prev.isEmergencyStop,
        autoResumeAt: data.autoResumeAt !== undefined ? data.autoResumeAt : null,
      }));
    } else {
      await fetchStatus();
    }
    if (user && activeAccount) {
      await updateVibeAccount(
        activeAccount.id,
        user.uid,
        { autoReplyEnabled: nextEnabled },
        `Auto-reply ${nextEnabled ? 'resumed' : 'paused'} for "${activeAccount.accountName}".`
      );
    }
  };

  const handlePauseWithSchedule = async (resumeAfterMinutes: number | null) => {
    const endpoint = statusData.isAutoReplyEnabled ? '/api/ai/toggle' : '/api/automation/schedule';
    const payload =
      endpoint === '/api/ai/toggle'
        ? { enabled: false, resumeAfterMinutes }
        : { resumeAfterMinutes };
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const data = await res.json();
      setStatusData((prev) => ({
        ...prev,
        isAutoReplyEnabled: data.isAutoReplyEnabled ?? false,
        autoResumeAt: data.autoResumeAt !== undefined ? data.autoResumeAt : null,
      }));
    } else {
      await fetchStatus();
    }
    if (user && activeAccount && activeAccount.autoReplyEnabled !== false) {
      await updateVibeAccount(
        activeAccount.id,
        user.uid,
        { autoReplyEnabled: false },
        resumeAfterMinutes
          ? `Paused automation for "${activeAccount.accountName}" — turning back on in ${resumeAfterMinutes}m.`
          : `Paused automation manually for "${activeAccount.accountName}".`
      );
    }
  };

  const handleCreateOrEditAccount = async (input: CreateVibeAccountInput) => {
    if (!user) return;
    const is880Bot = isHomeworkBot880Account({ phoneNumber: input.phoneNumber });
    if (editingAccount) {
      const was880Bot = isHomeworkBot880Account(editingAccount);
      await updateVibeAccount(
        editingAccount.id,
        user.uid,
        {
          accountName: input.accountName,
          ownerDisplayName: input.ownerDisplayName,
          phoneNumber: input.phoneNumber,
          deviceLabel: input.deviceLabel,
          agentResponseStyle: input.agentResponseStyle,
          managementMode: input.managementMode,
          permittedAccountsMode: input.permittedAccountsMode,
          permittedAccounts: input.permittedAccounts,
          groupMessagesMode: input.groupMessagesMode,
          groupHashtags: input.groupHashtags,
          permittedGroups: input.permittedGroups,
          customInstructions: input.customInstructions,
          tone: input.tone,
          preferredLanguage: input.preferredLanguage,
          cooldownSeconds: input.cooldownSeconds,
        },
        `Updated configuration for "${input.accountName}".`
      );
      if (is880Bot && !was880Bot) {
        await seedHomeworkBotWorkflowsForAccount(editingAccount.id, user.uid);
      }
      setEditingAccount(null);
    } else {
      const created = await createVibeAccount(user.uid, input);
      if (is880Bot) {
        await seedHomeworkBotWorkflowsForAccount(created.id, user.uid);
      }
      setSelectedAccountId(created.id);
      setActiveTab('dashboard');
    }
  };

  const handleUpdateActiveAccount = async (patch: UpdateVibeAccountPatch, logSummary: string) => {
    if (!user || !activeAccount) return;
    const was880 = isHomeworkBot880Account(activeAccount);
    await updateVibeAccount(activeAccount.id, user.uid, patch, logSummary);
    if (
      patch.phoneNumber !== undefined &&
      !was880 &&
      isHomeworkBot880Account({ phoneNumber: patch.phoneNumber })
    ) {
      await seedHomeworkBotWorkflowsForAccount(activeAccount.id, user.uid);
    }
  };

  const handleDeleteActiveAccount = async () => {
    if (!activeAccount) return;
    const deletingId = activeAccount.id;
    await deleteVibeAccount(deletingId);
    setSelectedAccountId(null);
    setActiveTab('dashboard');
  };

  const handleToggleReceiveOnly = async () => {
    const next = !statusData.isReceiveOnlyMode;
    const res = await fetch('/api/automation/receive-only', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: next }),
    });
    if (res.ok) {
      const data = await res.json();
      setStatusData((prev) => ({
        ...prev,
        isReceiveOnlyMode: data.isReceiveOnlyMode ?? next,
      }));
    } else {
      await fetchStatus();
    }
  };

  const handleSaveNote = async (input: {
    id?: string;
    title: string;
    content: string;
    pinned?: boolean;
  }) => {
    const noteId = input.id || `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const res = await fetch('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: noteId,
        accountId: activeAccount?.id,
        accountPhone: activeAccount?.phoneNumber,
        title: input.title,
        content: input.content,
        source: 'website',
        sourceName: 'Website Console',
        pinned: input.pinned,
      }),
    }).catch(() => null);
    if (res && res.ok) {
      const data = await res.json();
      if (Array.isArray(data.notes)) setServerNotes(data.notes);
    }
    if (user && activeAccount) {
      await saveAccountNote(activeAccount.id, user.uid, {
        id: noteId,
        title: input.title,
        content: input.content,
        source: 'website',
        sourceName: 'Website Console',
        pinned: input.pinned,
      }).catch(() => {});
    }
  };

  const handleDeleteNote = async (id: string) => {
    await fetch(`/api/notes/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
    setServerNotes((prev) => prev.filter((n) => n.id !== id));
    if (user && activeAccount) {
      await deleteAccountNote(activeAccount.id, id).catch(() => {});
    }
  };

  const handleSyncDirectory = async () => {
    const res = await fetch('/api/whatsapp/directory/sync', { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      setWhatsappDirectory({
        groups: Array.isArray(data.groups) ? data.groups : [],
        contacts: Array.isArray(data.contacts) ? data.contacts : [],
        all: Array.isArray(data.all) ? data.all : [],
      });
    }
  };

  const handleSaveWorkflow = async (input: {
    id?: string;
    name: string;
    description: string;
    enabled: boolean;
    pattern: WorkflowPattern;
    audience: WorkflowAudience;
    replyMode: WorkflowReplyMode;
    targetMode: WorkflowTargetMode;
    selectedChats: WorkflowTargetChat[];
    triggerMode: WorkflowTriggerMode;
    triggerTags: string[];
    queryTags?: string[];
    instructionPrompt: string;
    captureOwnMessages: boolean;
  }): Promise<CustomWorkflow | void> => {
    const fallbackWorkflow: CustomWorkflow = {
      id: input.id || `wf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      accountId: activeAccount?.id,
      accountPhone: activeAccount?.phoneNumber,
      name: input.name,
      description: input.description,
      enabled: input.enabled,
      pattern: input.pattern,
      audience: input.audience,
      replyMode: input.replyMode,
      targetMode: input.targetMode,
      selectedChats: input.selectedChats,
      triggerMode: input.triggerMode,
      triggerTags: input.triggerTags,
      queryTags: input.queryTags,
      instructionPrompt: input.instructionPrompt,
      captureOwnMessages: input.captureOwnMessages,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const res = await fetch('/api/workflows', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...input,
        id: fallbackWorkflow.id,
        accountId: activeAccount?.id,
        accountPhone: activeAccount?.phoneNumber,
      }),
    }).catch(() => null);

    let saved: CustomWorkflow = fallbackWorkflow;
    if (res && res.ok) {
      const data = await res.json();
      if (Array.isArray(data.workflows)) setServerWorkflows(data.workflows);
      if (data.workflow) saved = data.workflow as CustomWorkflow;
    }
    if (user && activeAccount) {
      await saveAccountWorkflow(activeAccount.id, user.uid, saved).catch(() => {});
    }
    return saved;
  };

  const handleToggleWorkflow = async (wf: CustomWorkflow) => {
    const res = await fetch(`/api/workflows/${encodeURIComponent(wf.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !wf.enabled }),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.workflows)) setServerWorkflows(data.workflows);
      if (data.workflow && user && activeAccount) {
        await saveAccountWorkflow(activeAccount.id, user.uid, data.workflow).catch(() => {});
      }
    }
  };

  const handleDeleteWorkflow = async (id: string) => {
    await fetch(`/api/workflows/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
    setServerWorkflows((prev) => prev.filter((w) => w.id !== id));
    if (user && activeAccount) {
      await deleteAccountWorkflow(activeAccount.id, id).catch(() => {});
    }
  };

  const handleTestWorkflow = async (
    workflowId: string,
    payload: { messageText: string; senderName?: string; chatJid?: string; chatName?: string }
  ) => {
    const res = await fetch(`/api/workflows/${encodeURIComponent(workflowId)}/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.entry) {
      const entry = data.entry as WorkflowEntry;
      setServerWorkflowEntries((prev) => {
        if (prev.some((e) => e.id === entry.id)) return prev;
        return [entry, ...prev];
      });
      if (user && activeAccount) {
        await syncWorkflowEntryToFirestore(activeAccount.id, user.uid, entry).catch(() => {});
      }
    }
    return { entry: data.entry, replyText: data.replyText };
  };

  const handleUpdateWorkflowEntryStatus = async (id: string, status: WorkflowEntryStatus) => {
    await fetch(`/api/workflows/entries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }).catch(() => {});
    setServerWorkflowEntries((prev) =>
      prev.map((e) => (e.id === id ? { ...e, status } : e))
    );
    if (user && activeAccount) {
      await updateWorkflowEntryStatusFirestore(activeAccount.id, id, status).catch(() => {});
    }
  };

  const handleDeleteWorkflowEntry = async (id: string) => {
    await fetch(`/api/workflows/entries/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
    setServerWorkflowEntries((prev) => prev.filter((e) => e.id !== id));
    if (user && activeAccount) {
      await deleteWorkflowEntryFirestore(activeAccount.id, id).catch(() => {});
    }
  };

  const isMobileLayout = layoutMode === 'mobile';
  const [isOAuthAuthorizeRoute, setIsOAuthAuthorizeRoute] = useState<boolean>(
    () => typeof window !== 'undefined' && window.location.pathname === '/oauth/authorize'
  );

  // OAuth 2.0 + PKCE Consent Flow Route (/oauth/authorize)
  if (isOAuthAuthorizeRoute) {
    return (
      <OAuthConsentPage
        onBackToApp={() => {
          window.history.pushState({}, '', '/');
          setIsOAuthAuthorizeRoute(false);
        }}
      />
    );
  }

  // Landing Page View
  if (view === 'landing') {
    return (
      <LandingPage
        onOpenConsole={handleOpenConsole}
        isDarkMode={isDarkMode}
        onToggleDarkMode={() => setIsDarkMode((prev) => !prev)}
        layoutMode={layoutMode}
        onChangeLayoutMode={setLayoutMode}
        whatsappStatus={statusData.status}
        isEmergencyStop={statusData.isEmergencyStop}
        onToggleEmergencyStop={() => void handleToggleEmergencyStop()}
        totalContacts={contactRules.length || statusData.stats.totalContacts}
        pendingReviews={
          activeAccount
            ? activeAccount.heldCount
            : statusData.stats.pendingReviews
        }
      />
    );
  }

  // Auth loading state
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4FBF7] dark:bg-[#060C09] flex items-center justify-center p-6">
        <div className="text-sm font-semibold text-[#063724] dark:text-emerald-300 animate-pulse">
          Loading VibeAgent workspace...
        </div>
      </div>
    );
  }

  // Workspace Gate when entering Console unauthenticated
  if (!user) {
    return <AuthGate onBack={() => setView('landing')} />;
  }

  const heldPendingCount = activeAccount
    ? mergedMessages.filter((m) => m.direction === 'held' && m.status === 'held').length
    : serverMessages.filter((m) => m.direction === 'held' && m.status === 'held').length;

  const newWorkflowEntriesCount = mergedWorkflowEntries.filter((e) => e.status === 'new').length;

  const navItems: {
    key: ConsoleTab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    { key: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
    {
      key: 'messages',
      label: 'Messages & Held',
      shortLabel: 'Msgs',
      icon: MessageSquare,
      badge: heldPendingCount || undefined,
    },
    {
      key: 'workflows',
      label: isActiveHomeworkBotAccount ? 'Homework Bot' : 'Workflows',
      shortLabel: isActiveHomeworkBotAccount ? 'HW Bot' : 'Flows',
      icon: ClipboardList,
      badge: newWorkflowEntriesCount || undefined,
    },
    { key: 'mcp', label: 'MCP & OAuth', shortLabel: 'MCP', icon: Terminal },
    { key: 'permissions', label: 'Permissions & Rules', shortLabel: 'Rules', icon: ShieldCheck },
    { key: 'connection', label: 'WhatsApp Link', shortLabel: 'Link', icon: Smartphone },
    { key: 'logs', label: 'Audit Logs', shortLabel: 'Logs', icon: FileText },
    { key: 'settings', label: 'Settings', shortLabel: 'Setup', icon: Settings },
  ];

  const filteredAccounts = searchQuery.trim()
    ? accounts.filter(
        (a) =>
          a.accountName.toLowerCase().includes(searchQuery.toLowerCase()) ||
          a.deviceLabel.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : accounts;

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className="px-5 h-16 flex items-center justify-between border-b border-emerald-950/10 dark:border-emerald-900/45 shrink-0">
        <button
          onClick={() => setView('landing')}
          className="flex items-center gap-2 text-left cursor-pointer"
        >
          <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#22c55e] to-[#063724] text-white flex items-center justify-center shadow-xs">
            <Bot className="w-4 h-4" />
          </span>
          <span className="font-display text-lg font-bold tracking-tight text-[#063724] dark:text-white">
            Vibe<span className="font-serif-accent shimmer-text-emerald">Agent</span>
          </span>
        </button>
        <button
          onClick={() => setIsSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-zinc-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Unlimited Accounts Switcher */}
      <div className="p-3.5 border-b border-emerald-950/10 dark:border-emerald-900/45 space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Accounts ({accounts.length} · Unlimited)
          </span>
          <button
            onClick={() => {
              setEditingAccount(null);
              setIsCreateModalOpen(true);
            }}
            className="text-[11px] font-bold text-[#15803D] dark:text-emerald-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            New
          </button>
        </div>

        <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
          {filteredAccounts.length === 0 ? (
            <button
              onClick={() => {
                setEditingAccount(null);
                setIsCreateModalOpen(true);
              }}
              className="w-full py-2.5 px-3 rounded-xl border border-dashed border-emerald-300 dark:border-emerald-800 text-[11px] font-semibold text-[#15803D] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
            >
              + Create first account
            </button>
          ) : (
            filteredAccounts.map((acc) => {
              const selected = activeAccount?.id === acc.id;
              return (
                <button
                  key={acc.id}
                  onClick={() => {
                    setSelectedAccountId(acc.id);
                    setIsSidebarOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                    selected
                      ? 'bg-emerald-50 dark:bg-emerald-950/75 border-[#15803D]/60 dark:border-emerald-500/70 text-[#063724] dark:text-white shadow-xs'
                      : 'bg-transparent border-transparent text-zinc-600 dark:text-zinc-400 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/35'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{acc.accountName}</div>
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                      {acc.deviceLabel}
                    </div>
                  </div>
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      acc.emergencyStop
                        ? 'bg-rose-500'
                        : acc.autoReplyEnabled
                        ? 'bg-emerald-500'
                        : 'bg-amber-400'
                    }`}
                  />
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Menu Links (Donezo active emerald bar style) */}
      <nav className="flex-1 p-3.5 space-y-1 overflow-y-auto">
        <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
          Menu
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.key;
          return (
            <button
              key={item.key}
              onClick={() => {
                setActiveTab(item.key);
                setIsSidebarOpen(false);
              }}
              className={`relative w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                isActive
                  ? 'text-[#063724] dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/70'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-[#063724] dark:hover:text-white hover:bg-emerald-50/50 dark:hover:bg-emerald-950/35'
              }`}
            >
              {isActive && (
                <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#15803D] dark:bg-emerald-400" />
              )}
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500 text-white">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Plan Card & Account Actions */}
      <div className="p-3.5 space-y-3 border-t border-emerald-950/10 dark:border-emerald-900/45">
        <div className="rounded-2xl glow-outline-forest p-3.5 text-white space-y-1.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
            <Sparkles className="w-3 h-3" />
            <span>Free Plan</span>
          </div>
          <div className="text-xs font-bold">Unlimited VibeAgent Accounts</div>
          <button
            onClick={() => {
              setEditingAccount(null);
              setIsCreateModalOpen(true);
            }}
            className="btn-3d-mint w-full mt-1 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer"
          >
            <span className="relative z-10">+ Add New Account</span>
          </button>
        </div>

        <div className="flex items-center justify-between text-xs px-1">
          <button
            onClick={() => setView('landing')}
            className="inline-flex items-center gap-1 font-semibold text-zinc-600 dark:text-zinc-400 hover:text-[#063724] dark:hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Home
          </button>
          <button
            onClick={() => void signOutUser()}
            className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );

  const renderAccountBody = () => {
    if (!accountsLoaded) {
      return (
        <div className="glow-outline rounded-3xl p-12 text-center text-sm text-zinc-500 dark:text-zinc-400">
          Syncing your VibeAgent accounts...
        </div>
      );
    }

    if (!activeAccount) {
      return (
        <div className="glow-outline surface-shine rounded-3xl p-8 sm:p-12 text-center space-y-5 max-w-2xl mx-auto">
          <div className="relative z-10 w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-[#22c55e] to-[#063724] text-white flex items-center justify-center shadow-[0_14px_32px_-10px_rgba(22,163,74,0.5)]">
            <Bot className="w-8 h-8" />
          </div>
          <div className="relative z-10 space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#063724] dark:text-white">
              Create your first{' '}
              <span className="font-serif-accent shimmer-text-emerald">VibeAgent</span> account
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
              Your Free plan allows unlimited WhatsApp AI agent accounts. Configure each account&apos;s name, device, response style, permitted contacts, group rules, and personalized instructions.
            </p>
          </div>
          <div className="relative z-10 pt-1">
            <button
              onClick={() => {
                setEditingAccount(null);
                setIsCreateModalOpen(true);
              }}
              className="btn-3d-green px-7 py-3.5 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4 relative z-10" />
              <span className="relative z-10">Create VibeAgent Account</span>
            </button>
          </div>
        </div>
      );
    }

    return (
      <AnimatePresence mode="wait">
        <motion.div
          key={`${activeAccount.id}-${activeTab}`}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
          {activeTab === 'dashboard' && (
            <AccountDashboard
              account={activeAccount}
              messages={mergedMessages}
              logs={mergedLogs}
              contactRules={contactRules}
              notes={mergedNotes}
              whatsappStatus={
                statusData.status === 'connected'
                  ? isActiveAccountWhatsappMatched
                    ? 'connected'
                    : activeAccount.whatsappStatus
                  : statusData.status
              }
              hasSavedSession={isActiveAccountWhatsappMatched && Boolean(statusData.hasSavedSession)}
              isAutoReplyEnabled={statusData.isAutoReplyEnabled}
              isEmergencyStop={statusData.isEmergencyStop}
              isReceiveOnlyMode={Boolean(statusData.isReceiveOnlyMode)}
              autoResumeAt={statusData.autoResumeAt}
              isRealtimeConnected={isRealtimeConnected}
              activeModelLabel={
                statusData.provider.availableModels?.gemini?.find(
                  (m) => m.id === statusData.provider.model
                )?.label || statusData.provider.model
              }
              onNavigateTab={setActiveTab}
              onToggleAutoReply={handleToggleAutoReply}
              onPauseWithSchedule={handlePauseWithSchedule}
              onResumeSession={handleConnect}
              onToggleEmergencyStop={handleToggleEmergencyStop}
              onToggleReceiveOnly={handleToggleReceiveOnly}
              onQuickSaveNote={handleSaveNote}
              onApproveHeld={async (msg) => {
                if (msg.id.startsWith('srv_')) {
                  await fetch(`/api/activity/${encodeURIComponent(msg.id)}/resolve`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'approve' }),
                  }).catch(() => {});
                }
                await resolveHeldMessage(activeAccount.id, msg.id, user.uid, 'approve').catch(() => {});
              }}
              onRejectHeld={async (msg) => {
                if (msg.id.startsWith('srv_')) {
                  await fetch(`/api/activity/${encodeURIComponent(msg.id)}/resolve`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'reject' }),
                  }).catch(() => {});
                }
                await resolveHeldMessage(activeAccount.id, msg.id, user.uid, 'reject').catch(() => {});
              }}
              onClearHeld={async (msg) => {
                if (msg.id.startsWith('srv_')) {
                  await fetch(`/api/activity/${encodeURIComponent(msg.id)}/resolve`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'clear' }),
                  }).catch(() => {});
                }
                await resolveHeldMessage(activeAccount.id, msg.id, user.uid, 'clear').catch(() => {});
              }}
              onOpenEdit={() => {
                setEditingAccount(activeAccount);
                setIsCreateModalOpen(true);
              }}
              onOpenCreateNew={() => {
                setEditingAccount(null);
                setIsCreateModalOpen(true);
              }}
            />
          )}

          {activeTab === 'messages' && (
            <AccountMessagesPanel
              account={activeAccount}
              messages={mergedMessages}
              onAddMessage={async (input) => {
                await addAccountMessage(activeAccount.id, user.uid, input);
              }}
              onApproveHeld={async (msg, editedReply) => {
                if (msg.id.startsWith('srv_')) {
                  await fetch(`/api/activity/${encodeURIComponent(msg.id)}/resolve`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'approve', editedReply }),
                  }).catch(() => {});
                }
                await resolveHeldMessage(activeAccount.id, msg.id, user.uid, 'approve', editedReply).catch(() => {});
              }}
              onRejectHeld={async (msg) => {
                if (msg.id.startsWith('srv_')) {
                  await fetch(`/api/activity/${encodeURIComponent(msg.id)}/resolve`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'reject' }),
                  }).catch(() => {});
                }
                await resolveHeldMessage(activeAccount.id, msg.id, user.uid, 'reject').catch(() => {});
              }}
              onClearHeld={async (msg) => {
                if (msg.id.startsWith('srv_')) {
                  await fetch(`/api/activity/${encodeURIComponent(msg.id)}/resolve`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'clear' }),
                  }).catch(() => {});
                }
                await resolveHeldMessage(activeAccount.id, msg.id, user.uid, 'clear').catch(() => {});
              }}
            />
          )}

          {activeTab === 'workflows' && (
            <WorkflowsPanel
              workflows={mergedWorkflows}
              entries={mergedWorkflowEntries}
              notes={mergedNotes}
              whatsappDirectory={whatsappDirectory}
              whatsappConnected={statusData.status === 'connected'}
              isReceiveOnlyMode={Boolean(statusData.isReceiveOnlyMode)}
              activeAccountPhone={activeAccount.phoneNumber}
              onToggleReceiveOnly={handleToggleReceiveOnly}
              onSyncDirectory={handleSyncDirectory}
              onSaveWorkflow={handleSaveWorkflow}
              onToggleWorkflow={handleToggleWorkflow}
              onDeleteWorkflow={handleDeleteWorkflow}
              onTestWorkflow={handleTestWorkflow}
              onUpdateEntryStatus={handleUpdateWorkflowEntryStatus}
              onDeleteEntry={handleDeleteWorkflowEntry}
              onSaveNote={handleSaveNote}
              onDeleteNote={handleDeleteNote}
            />
          )}

          {activeTab === 'mcp' && (
            <McpServerPanel activeAccount={activeAccount} />
          )}

          {activeTab === 'permissions' && (
            <AccountPermissionsPanel
              account={activeAccount}
              contactRules={contactRules}
              whatsappDirectory={whatsappDirectory}
              onSyncDirectory={handleSyncDirectory}
              onUpdateAccount={handleUpdateActiveAccount}
              onSaveContactRule={async (input) => {
                await saveContactRule(activeAccount.id, user.uid, input);
              }}
              onDeleteContactRule={async (rule) => {
                await deleteContactRule(activeAccount.id, rule.id, user.uid, rule.contactName);
              }}
            />
          )}

          {activeTab === 'connection' && (
            <ConnectionPanel
              status={statusData.status}
              connectedUser={statusData.connectedUser}
              hasSavedSession={statusData.hasSavedSession}
              accountName={activeAccount.accountName}
              deviceLabel={activeAccount.deviceLabel}
              defaultPhone={activeAccount.phoneNumber}
              defaultPairingMode={isMobileLayout ? 'code' : undefined}
              onConnect={handleConnect}
              onDisconnect={handleDisconnect}
              onUnlink={handleUnlink}
            />
          )}

          {activeTab === 'logs' && (
            <AccountLogsPanel
              account={activeAccount}
              logs={mergedLogs}
              messages={mergedMessages}
              onApproveHeld={async (msg) => {
                if (msg.id.startsWith('srv_')) {
                  await fetch(`/api/activity/${encodeURIComponent(msg.id)}/resolve`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'approve' }),
                  }).catch(() => {});
                }
                await resolveHeldMessage(activeAccount.id, msg.id, user.uid, 'approve').catch(() => {});
              }}
              onRejectHeld={async (msg) => {
                if (msg.id.startsWith('srv_')) {
                  await fetch(`/api/activity/${encodeURIComponent(msg.id)}/resolve`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'reject' }),
                  }).catch(() => {});
                }
                await resolveHeldMessage(activeAccount.id, msg.id, user.uid, 'reject').catch(() => {});
              }}
              onClearHeld={async (msg) => {
                if (msg.id.startsWith('srv_')) {
                  await fetch(`/api/activity/${encodeURIComponent(msg.id)}/resolve`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'clear' }),
                  }).catch(() => {});
                }
                await resolveHeldMessage(activeAccount.id, msg.id, user.uid, 'clear').catch(() => {});
              }}
            />
          )}

          {activeTab === 'settings' && (
            <AccountSettingsPanel
              account={activeAccount}
              provider={statusData.provider}
              whatsappDirectory={whatsappDirectory}
              personaSummary={statusData.persona}
              onProviderUpdated={fetchStatus}
              onUpdateAccount={handleUpdateActiveAccount}
              onDeleteAccount={handleDeleteActiveAccount}
            />
          )}
        </motion.div>
      </AnimatePresence>
    );
  };

  // =========================================================================
  // MOBILE PREVIEW & PHONE SHELL
  // =========================================================================
  if (isMobileLayout) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen bg-[#E9F5EE] dark:bg-[#050806] text-[#0B1712] dark:text-[#F0F5F2] relative flex flex-col items-center sm:py-5">
          <div className="fixed inset-0 green-white-luster pointer-events-none" />
          <div className="fixed inset-0 bg-dot-subtle opacity-45 pointer-events-none" />

          <div className="layout-mobile-scope relative z-10 w-full sm:max-w-[430px] min-h-screen sm:min-h-[calc(100vh-2.5rem)] bg-[#F5F9F6] dark:bg-[#070E0A] sm:rounded-[2.25rem] sm:border sm:border-emerald-950/15 dark:sm:border-emerald-800/60 mobile-preview-frame flex flex-col sm:overflow-clip">
            <header className="sticky top-0 z-30 h-14 px-3.5 bg-white/92 dark:bg-[#0B1510]/92 backdrop-blur-md flex items-center justify-between gap-2 border-b border-emerald-950/10 dark:border-emerald-900/45 shrink-0">
              <button
                onClick={() => setView('landing')}
                className="font-display text-base font-bold tracking-tight text-[#063724] dark:text-white cursor-pointer"
              >
                Vibe<span className="font-serif-accent shimmer-text-emerald">Agent</span>
              </button>
              <div className="flex items-center gap-1.5">
                <LayoutModeToggle mode={layoutMode} onChange={setLayoutMode} compact />
                <button
                  onClick={() => setIsDarkMode((prev) => !prev)}
                  className="btn-3d-outline p-1.5 rounded-lg cursor-pointer"
                  aria-label="Toggle theme"
                >
                  {isDarkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                </button>
                <button
                  onClick={() => {
                    setEditingAccount(null);
                    setIsCreateModalOpen(true);
                  }}
                  className="btn-3d-green-sm p-1.5 rounded-lg cursor-pointer"
                  aria-label="Create account"
                >
                  <Plus className="w-3.5 h-3.5 relative z-10" />
                </button>
              </div>
            </header>

            <main className="flex-1 px-3.5 pt-3.5 pb-24 space-y-3.5">
              {/* Compact Mobile Account Switcher Strip */}
              {accounts.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {accounts.map((acc) => (
                    <button
                      key={acc.id}
                      onClick={() => setSelectedAccountId(acc.id)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                        activeAccount?.id === acc.id ? 'btn-3d-green-sm' : 'btn-3d-outline'
                      }`}
                    >
                      <span className="relative z-10">{acc.accountName}</span>
                    </button>
                  ))}
                </div>
              )}

              {firestoreError && (
                <div className="rounded-xl p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {firestoreError}
                </div>
              )}

              {renderAccountBody()}
            </main>

            <nav className="fixed sm:sticky bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#0B1510]/95 backdrop-blur-lg border-t border-emerald-950/10 dark:border-emerald-900/50 px-1 pt-1.5 safe-area-pb">
              <div className="grid grid-cols-8 gap-0.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.key;
                  return (
                    <button
                      key={item.key}
                      onClick={() => setActiveTab(item.key)}
                      className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[9px] font-bold cursor-pointer ${
                        active
                          ? 'bg-emerald-50 dark:bg-emerald-950/80 text-[#15803D] dark:text-emerald-300'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
          </div>
        </div>

        <CreateAccountModal
          key={editingAccount?.id || (isCreateModalOpen ? 'new' : 'closed')}
          isOpen={isCreateModalOpen}
          onClose={() => {
            setIsCreateModalOpen(false);
            setEditingAccount(null);
          }}
          defaultOwnerName={user.displayName || ''}
          editingAccount={editingAccount}
          onSubmit={handleCreateOrEditAccount}
        />
      </MotionConfig>
    );
  }

  // =========================================================================
  // DESKTOP WORKSPACE LAYOUT (Donezo Light + Obsidian-Emerald Dark)
  // =========================================================================
  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F4F7F5] dark:bg-[#060C09] text-[#0B1712] dark:text-[#F0F5F2] flex relative">
        <div className="fixed inset-0 green-white-luster pointer-events-none" />
        <div className="fixed inset-0 bg-dot-subtle opacity-35 pointer-events-none" />

        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-68 shrink-0 border-r border-emerald-950/10 dark:border-emerald-900/45 bg-white/92 dark:bg-[#0B1510]/92 backdrop-blur-md sticky top-0 h-screen z-20">
          {sidebarContent}
        </aside>

        {/* Mobile Drawer for Desktop Mode on narrow viewports */}
        <AnimatePresence>
          {isSidebarOpen && (
            <div className="lg:hidden fixed inset-0 z-50 flex">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 bg-black/45 backdrop-blur-xs"
                onClick={() => setIsSidebarOpen(false)}
              />
              <motion.aside
                initial={{ x: -272 }}
                animate={{ x: 0 }}
                exit={{ x: -272 }}
                transition={{ duration: 0.22 }}
                className="relative w-68 max-w-[85vw] bg-white dark:bg-[#0B1510] h-full z-10 shadow-2xl"
              >
                {sidebarContent}
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Main Content */}
        <div className="relative z-10 flex-1 flex flex-col min-w-0">
          {/* Donezo / Obsidian Top Bar */}
          <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-white/88 dark:bg-[#0B1510]/88 backdrop-blur-md border-b border-emerald-950/10 dark:border-emerald-900/45 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <button
                onClick={() => setIsSidebarOpen(true)}
                className="lg:hidden p-2 -ml-2 rounded-lg text-[#063724] dark:text-white cursor-pointer"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="relative flex-1 max-w-sm hidden sm:block">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search accounts or devices..."
                  className="w-full pl-10 pr-4 py-2 text-xs rounded-full bg-[#F4F7F5] dark:bg-[#102018] border border-emerald-950/10 dark:border-emerald-900/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/35"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <LayoutModeToggle mode={layoutMode} onChange={setLayoutMode} />
              <button
                onClick={() => setIsDarkMode((prev) => !prev)}
                className="btn-3d-outline p-2 rounded-xl cursor-pointer"
                aria-label="Toggle theme"
              >
                {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                onClick={() => void handleToggleEmergencyStop()}
                className={`hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  statusData.isEmergencyStop
                    ? 'btn-3d-rose'
                    : 'btn-3d-outline'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>
                  {statusData.isEmergencyStop ? 'Stopped' : 'Emergency Stop'}
                </span>
              </button>

              {/* Workspace User Avatar Chip */}
              <div className="flex items-center gap-2.5 pl-2 border-l border-emerald-950/10 dark:border-emerald-900/50">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'User'}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full border border-emerald-300 dark:border-emerald-700 object-cover"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#22c55e] to-[#063724] text-white text-xs font-bold flex items-center justify-center">
                    {(user.displayName || user.email || 'U')[0].toUpperCase()}
                  </div>
                )}
                <div className="hidden xl:block text-left leading-tight">
                  <div className="text-xs font-bold text-[#063724] dark:text-white truncate max-w-[140px]">
                    {user.displayName || 'VibeAgent User'}
                  </div>
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate max-w-[140px]">
                    {user.email}
                  </div>
                </div>
              </div>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto space-y-6">
            {/* Page Title + Primary Action Buttons (Donezo Header Style) */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#063724] dark:text-white">
                  {activeAccount ? activeAccount.accountName : 'Dashboard'}
                </h1>
                <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {activeAccount
                    ? `${activeAccount.ownerDisplayName} · ${activeAccount.deviceLabel} · ${activeAccount.managementMode.replace('_', ' ')} mode`
                    : 'Manage unlimited personal WhatsApp AI agents from one workspace.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() => {
                    setEditingAccount(null);
                    setIsCreateModalOpen(true);
                  }}
                  className="btn-3d-green px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 relative z-10" />
                  <span className="relative z-10">Add Account</span>
                </button>
                {activeAccount && (
                  <button
                    onClick={() => {
                      setEditingAccount(activeAccount);
                      setIsCreateModalOpen(true);
                    }}
                    className="btn-3d-outline px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Edit Configuration
                  </button>
                )}
              </div>
            </div>

            {firestoreError && (
              <div className="rounded-2xl p-4 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {firestoreError}
              </div>
            )}

            {renderAccountBody()}
          </main>
        </div>
      </div>

      <CreateAccountModal
        key={editingAccount?.id || (isCreateModalOpen ? 'new' : 'closed')}
        isOpen={isCreateModalOpen}
        onClose={() => {
          setIsCreateModalOpen(false);
          setEditingAccount(null);
        }}
        defaultOwnerName={user.displayName || ''}
        editingAccount={editingAccount}
        onSubmit={handleCreateOrEditAccount}
      />
    </MotionConfig>
  );
}

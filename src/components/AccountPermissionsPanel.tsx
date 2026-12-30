import React, { useState } from 'react';
import {
  Check,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  ContactPermission,
  ContactRule,
  GroupMessagesMode,
  ManagementMode,
  PermittedAccountsMode,
  VibeAccount,
  WhatsAppDirectory,
} from '../lib/types.ts';
import type { UpdateVibeAccountPatch } from '../lib/accountsService.ts';

interface AccountPermissionsPanelProps {
  account: VibeAccount;
  contactRules: ContactRule[];
  whatsappDirectory?: WhatsAppDirectory;
  onSyncDirectory?: () => Promise<void>;
  onUpdateAccount: (patch: UpdateVibeAccountPatch, logSummary: string) => Promise<void>;
  onSaveContactRule: (input: {
    id?: string;
    contactName: string;
    contactPhone: string;
    permission: ContactPermission;
    customInstruction: string;
  }) => Promise<void>;
  onDeleteContactRule: (rule: ContactRule) => Promise<void>;
}

function splitList(text: string): string[] {
  return text
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function AccountPermissionsPanel({
  account,
  contactRules,
  whatsappDirectory,
  onSyncDirectory,
  onUpdateAccount,
  onSaveContactRule,
  onDeleteContactRule,
}: AccountPermissionsPanelProps) {
  const [managementMode, setManagementMode] = useState<ManagementMode>(account.managementMode);
  const [permittedAccountsMode, setPermittedAccountsMode] = useState<PermittedAccountsMode>(
    account.permittedAccountsMode
  );
  const [permittedAccountsText, setPermittedAccountsText] = useState(
    account.permittedAccounts.join(', ')
  );
  const [groupMessagesMode, setGroupMessagesMode] = useState<GroupMessagesMode>(
    account.groupMessagesMode
  );
  const [groupHashtagsText, setGroupHashtagsText] = useState(account.groupHashtags.join(', '));
  const [permittedGroupsText, setPermittedGroupsText] = useState(
    account.permittedGroups.join(', ')
  );
  const [customInstructions, setCustomInstructions] = useState(account.customInstructions);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [syncingDir, setSyncingDir] = useState(false);

  // Per-contact personalized rule form
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [permission, setPermission] = useState<ContactPermission>('permit');
  const [customInstruction, setCustomInstruction] = useState('');
  const [savingRule, setSavingRule] = useState(false);

  const appendUniqueToken = (current: string, token: string): string => {
    const existing = splitList(current);
    if (existing.some((item) => item.toLowerCase() === token.toLowerCase())) return current;
    return [...existing, token].join(', ');
  };

  const handleSyncDir = async () => {
    if (!onSyncDirectory) return;
    setSyncingDir(true);
    try {
      await onSyncDirectory();
    } finally {
      setSyncingDir(false);
    }
  };

  const handleSavePolicies = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    setSavedNotice(false);
    try {
      await onUpdateAccount(
        {
          managementMode,
          permittedAccountsMode,
          permittedAccounts: splitList(permittedAccountsText),
          groupMessagesMode,
          groupHashtags: splitList(groupHashtagsText),
          permittedGroups: splitList(permittedGroupsText),
          customInstructions,
        },
        `Updated permissions & group policy (${managementMode}, contacts: ${permittedAccountsMode}, groups: ${groupMessagesMode}).`
      );
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim()) return;
    setSavingRule(true);
    try {
      await onSaveContactRule({
        contactName: contactName.trim(),
        contactPhone: contactPhone.trim(),
        permission,
        customInstruction: customInstruction.trim(),
      });
      setContactName('');
      setContactPhone('');
      setPermission('permit');
      setCustomInstruction('');
    } finally {
      setSavingRule(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Account-Wide Permission & Group Rules */}
      <form onSubmit={handleSavePolicies} className="glow-outline rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#063724] dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#15803D] dark:text-emerald-400" />
              <span>Permissions &amp; Group Rules</span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Control which accounts &amp; group messages are permitted after WhatsApp linking.
            </p>
          </div>
          <button
            type="submit"
            disabled={savingPolicy}
            className="btn-3d-green-sm px-5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5 relative z-10" />
            <span className="relative z-10">
              {savingPolicy ? 'Saving...' : savedNotice ? 'Saved!' : 'Save Policy'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <label className="space-y-1.5">
            <span className="font-bold text-zinc-700 dark:text-zinc-300">How to Manage Replies</span>
            <select
              value={managementMode}
              onChange={(e) => setManagementMode(e.target.value as ManagementMode)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
            >
              <option value="auto">Auto-Reply permitted chats</option>
              <option value="hybrid">Hybrid (auto safe, hold sensitive)</option>
              <option value="human_review">Human Review (hold all drafts)</option>
            </select>
          </label>
          <label className="space-y-1.5">
            <span className="font-bold text-zinc-700 dark:text-zinc-300">Permitted Accounts Mode</span>
            <select
              value={permittedAccountsMode}
              onChange={(e) => setPermittedAccountsMode(e.target.value as PermittedAccountsMode)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
            >
              <option value="all">All direct accounts</option>
              <option value="allowlist">Allowlist only</option>
              <option value="blocklist">All except blocklist</option>
            </select>
          </label>
          <label className="space-y-1.5">
            <span className="font-bold text-zinc-700 dark:text-zinc-300">Group Messages Mode</span>
            <select
              value={groupMessagesMode}
              onChange={(e) => setGroupMessagesMode(e.target.value as GroupMessagesMode)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
            >
              <option value="triggers">Triggers / hashtags only</option>
              <option value="all">All messages in permitted groups</option>
              <option value="disabled">Disabled in all groups</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="space-y-1.5">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300 block">
              Permitted / Blocked Accounts
            </span>
            {whatsappDirectory && whatsappDirectory.contacts.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) {
                    setPermittedAccountsText((prev) => appendUniqueToken(prev, val));
                  }
                }}
                className="w-full px-3 py-1.5 rounded-xl bg-emerald-50/70 dark:bg-[#0C1913] border border-emerald-300/60 dark:border-emerald-800/60 text-xs"
              >
                <option value="">+ Add from connected WhatsApp contacts...</option>
                {whatsappDirectory.contacts.map((c) => (
                  <option key={c.jid} value={c.name || c.phone}>
                    {c.name} ({c.phone})
                  </option>
                ))}
              </select>
            )}
            <textarea
              rows={2}
              value={permittedAccountsText}
              onChange={(e) => setPermittedAccountsText(e.target.value)}
              placeholder="+88017..., Alex, Client Name"
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60 resize-none"
            />
          </div>
          <label className="space-y-1.5">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">
              Group Trigger Hashtags
            </span>
            <textarea
              rows={2}
              value={groupHashtagsText}
              onChange={(e) => setGroupHashtagsText(e.target.value)}
              placeholder="#Agent, #Help, #Nil"
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60 resize-none"
            />
          </label>
          <div className="space-y-1.5">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300 block">
              Permitted Groups
            </span>
            {whatsappDirectory && whatsappDirectory.groups.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) {
                    setPermittedGroupsText((prev) => appendUniqueToken(prev, val));
                  }
                }}
                className="w-full px-3 py-1.5 rounded-xl bg-emerald-50/70 dark:bg-[#0C1913] border border-emerald-300/60 dark:border-emerald-800/60 text-xs"
              >
                <option value="">+ Add from connected WhatsApp groups...</option>
                {whatsappDirectory.groups.map((g) => (
                  <option key={g.jid} value={g.name}>
                    {g.name}
                  </option>
                ))}
              </select>
            )}
            <textarea
              rows={2}
              value={permittedGroupsText}
              onChange={(e) => setPermittedGroupsText(e.target.value)}
              placeholder="Core Team, Support Desk"
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60 resize-none"
            />
          </div>
        </div>

        <label className="block space-y-1.5 text-xs">
          <span className="font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5 text-[#15803D] dark:text-emerald-400" />
            Account-Wide Custom Message Instructions
          </span>
          <textarea
            rows={3}
            maxLength={2000}
            value={customInstructions}
            onChange={(e) => setCustomInstructions(e.target.value)}
            placeholder="Personalized instructions for how this VibeAgent account responds to messages."
            className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60 resize-none"
          />
        </label>
      </form>

      {/* Per-Contact Personalized Instructions */}
      <div className="glow-outline rounded-3xl p-5 sm:p-6 space-y-5">
        <div>
          <h3 className="text-base font-bold text-[#063724] dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
            <span>Personalized Per-Contact Instructions</span>
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Override permission (permit, hold, or block) and attach unique reply instructions per person.
          </p>
        </div>

        <form
          onSubmit={handleAddRule}
          className="p-4 rounded-2xl bg-emerald-50/45 dark:bg-[#0C1913] border border-emerald-200/80 dark:border-emerald-900/60 space-y-3"
        >
          {whatsappDirectory && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value=""
                onChange={(e) => {
                  const selected = whatsappDirectory.all.find((i) => i.jid === e.target.value);
                  if (selected) {
                    setContactName(selected.name);
                    setContactPhone(selected.phone || selected.jid);
                  }
                }}
                className="flex-1 min-w-[220px] px-3 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-emerald-300/70 dark:border-emerald-800/70"
              >
                <option value="">
                  Pull contact or group directly from connected WhatsApp (no typing)...
                </option>
                {whatsappDirectory.contacts.map((c) => (
                  <option key={c.jid} value={c.jid}>
                    Contact: {c.name} ({c.phone})
                  </option>
                ))}
                {whatsappDirectory.groups.map((g) => (
                  <option key={g.jid} value={g.jid}>
                    Group: {g.name}
                  </option>
                ))}
              </select>
              {onSyncDirectory && (
                <button
                  type="button"
                  onClick={() => void handleSyncDir()}
                  disabled={syncingDir}
                  className="btn-3d-outline px-3 py-2 rounded-xl font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingDir ? 'animate-spin' : ''}`} />
                  <span>{syncingDir ? 'Syncing...' : 'Refresh'}</span>
                </button>
              )}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <input
              required
              type="text"
              maxLength={80}
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Contact name *"
              className="px-3 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
            />
            <input
              type="text"
              maxLength={40}
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="Phone number or JID"
              className="px-3 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
            />
            <select
              value={permission}
              onChange={(e) => setPermission(e.target.value as ContactPermission)}
              className="px-3 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
            >
              <option value="permit">Permit Auto-Reply</option>
              <option value="hold">Hold for Review</option>
              <option value="block">Block / Ignore</option>
            </select>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              maxLength={1200}
              value={customInstruction}
              onChange={(e) => setCustomInstruction(e.target.value)}
              placeholder="Custom instruction for this person (e.g. Reply politely in Bengali, hold pricing questions)"
              className="flex-1 text-xs px-3 py-2 rounded-xl bg-white dark:bg-[#09120E] border border-zinc-300 dark:border-emerald-900/60"
            />
            <button
              type="submit"
              disabled={savingRule}
              className="btn-3d-green-sm px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">{savingRule ? 'Adding...' : 'Add Rule'}</span>
            </button>
          </div>
        </form>

        <div className="space-y-2.5">
          {contactRules.length === 0 ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center py-6">
              No contact-specific rules configured yet.
            </p>
          ) : (
            contactRules.map((rule) => (
              <div
                key={rule.id}
                className="flex flex-wrap items-start justify-between gap-3 p-3.5 rounded-2xl bg-white/80 dark:bg-[#0C1913] border border-emerald-950/10 dark:border-emerald-900/50"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-[#063724] dark:text-white">
                      {rule.contactName}
                    </span>
                    {rule.contactPhone && (
                      <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                        {rule.contactPhone}
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-bold capitalize px-2 py-0.5 rounded-md ${
                        rule.permission === 'permit'
                          ? 'bg-emerald-100 text-[#15803D] dark:bg-emerald-950 dark:text-emerald-300'
                          : rule.permission === 'hold'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                      }`}
                    >
                      {rule.permission}
                    </span>
                  </div>
                  {rule.customInstruction && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                      {rule.customInstruction}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => void onDeleteContactRule(rule)}
                  className="p-2 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  title="Delete rule"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

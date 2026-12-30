import React, { useState } from 'react';
import {
  Bot,
  MessageSquare,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  isHomeworkBot880Account,
  type CreateVibeAccountInput,
  type GroupMessagesMode,
  type ManagementMode,
  type PermittedAccountsMode,
  type VibeAccount,
} from '../lib/types.ts';

interface CreateAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultOwnerName?: string;
  editingAccount?: VibeAccount | null;
  onSubmit: (input: CreateVibeAccountInput) => Promise<void>;
}

function splitCommaOrLines(text: string): string[] {
  return text
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function CreateAccountModal({
  isOpen,
  onClose,
  defaultOwnerName = '',
  editingAccount,
  onSubmit,
}: CreateAccountModalProps) {
  const [accountName, setAccountName] = useState(editingAccount?.accountName || '');
  const [ownerDisplayName, setOwnerDisplayName] = useState(
    editingAccount?.ownerDisplayName || defaultOwnerName
  );
  const [phoneNumber, setPhoneNumber] = useState(editingAccount?.phoneNumber || '');
  const [deviceLabel, setDeviceLabel] = useState(editingAccount?.deviceLabel || 'Primary Phone');
  const [agentResponseStyle, setAgentResponseStyle] = useState(
    editingAccount?.agentResponseStyle || ''
  );
  const [managementMode, setManagementMode] = useState<ManagementMode>(
    editingAccount?.managementMode || 'hybrid'
  );
  const [permittedAccountsMode, setPermittedAccountsMode] = useState<PermittedAccountsMode>(
    editingAccount?.permittedAccountsMode || 'all'
  );
  const [permittedAccountsText, setPermittedAccountsText] = useState(
    editingAccount?.permittedAccounts.join(', ') || ''
  );
  const [groupMessagesMode, setGroupMessagesMode] = useState<GroupMessagesMode>(
    editingAccount?.groupMessagesMode || 'triggers'
  );
  const [groupHashtagsText, setGroupHashtagsText] = useState(
    editingAccount?.groupHashtags.join(', ') || '#Agent, #Help'
  );
  const [permittedGroupsText, setPermittedGroupsText] = useState(
    editingAccount?.permittedGroups.join(', ') || ''
  );
  const [customInstructions, setCustomInstructions] = useState(
    editingAccount?.customInstructions || ''
  );
  const [tone, setTone] = useState(editingAccount?.tone || 'friendly and professional');
  const [preferredLanguage, setPreferredLanguage] = useState(
    editingAccount?.preferredLanguage || 'en'
  );
  const [cooldownSeconds, setCooldownSeconds] = useState(
    editingAccount?.cooldownSeconds ?? 10
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountName.trim()) {
      setError('Please enter an account name.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        accountName: accountName.trim(),
        ownerDisplayName: ownerDisplayName.trim() || defaultOwnerName || 'Account Owner',
        phoneNumber: phoneNumber.trim(),
        deviceLabel: deviceLabel.trim() || 'Primary Device',
        agentResponseStyle: agentResponseStyle.trim(),
        managementMode,
        permittedAccountsMode,
        permittedAccounts: splitCommaOrLines(permittedAccountsText),
        groupMessagesMode,
        groupHashtags: splitCommaOrLines(groupHashtagsText),
        permittedGroups: splitCommaOrLines(permittedGroupsText),
        customInstructions: customInstructions.trim(),
        tone: tone.trim() || 'friendly and professional',
        preferredLanguage: preferredLanguage.trim() || 'en',
        cooldownSeconds: Math.max(0, Math.min(3600, Number(cooldownSeconds) || 0)),
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not save account. Please check your entries.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <div
        className="absolute inset-0 bg-black/55 backdrop-blur-xs"
        onClick={onClose}
      />
      <form
        onSubmit={handleSave}
        className="relative z-10 w-full max-w-3xl max-h-[92vh] overflow-y-auto glow-outline rounded-3xl p-5 sm:p-7 space-y-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-emerald-950/10 dark:border-emerald-900/50">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#16a34a] to-[#063724] text-white flex items-center justify-center shadow-[0_8px_20px_-8px_rgba(22,163,74,0.5)] shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-[#063724] dark:text-white">
                {editingAccount ? 'Edit VibeAgent Account' : 'Create VibeAgent Account'}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Free plan supports unlimited accounts across different phones &amp; devices.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-zinc-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:text-[#063724] dark:hover:text-white cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Section 1: Identity & Device */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#15803D] dark:text-emerald-400">
            <Smartphone className="w-3.5 h-3.5" />
            <span>1. Account Name &amp; Device</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">Account Name *</span>
              <input
                type="text"
                required
                maxLength={80}
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder="e.g. Personal Assistant, Work Phone Agent"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">Owner Display Name</span>
              <input
                type="text"
                maxLength={80}
                value={ownerDisplayName}
                onChange={(e) => setOwnerDisplayName(e.target.value)}
                placeholder="Who this agent represents"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">Device Label</span>
              <input
                type="text"
                maxLength={60}
                value={deviceLabel}
                onChange={(e) => setDeviceLabel(e.target.value)}
                placeholder="e.g. iPhone 15 Pro, Android Work, Tablet"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">WhatsApp Phone Number</span>
              <input
                type="text"
                maxLength={32}
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="e.g. +880 17XX-XXXXXX (optional before QR link)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </label>
          </div>
          {isHomeworkBot880Account({ phoneNumber }) && (
            <div className="rounded-xl p-3 bg-emerald-50/90 dark:bg-emerald-950/60 border border-emerald-400/60 dark:border-emerald-700/70 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-[#15803D] dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Homework &amp; Save Notes Bot (+8801938463001) unlocked:</span> Saving this account will automatically activate Receive &amp; Save Only Mode, <span className="font-mono font-semibold">#Homework</span> &amp; <span className="font-mono font-semibold">#LatestHomework</span> tracking, and Save Notes.
              </div>
            </div>
          )}
        </div>

        {/* Section 2: What the Agent Should Respond */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#15803D] dark:text-emerald-400">
            <Sparkles className="w-3.5 h-3.5" />
            <span>2. What the Agent Should Respond</span>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">
              Response Scope &amp; Core Behavior
            </span>
            <textarea
              rows={3}
              maxLength={1200}
              value={agentResponseStyle}
              onChange={(e) => setAgentResponseStyle(e.target.value)}
              placeholder="Describe what topics this agent should answer, how it introduces itself, and what it should escalate to you."
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 resize-none"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">Tone</span>
              <input
                type="text"
                maxLength={80}
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                placeholder="friendly, concise, formal"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">Language</span>
              <select
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                <option value="en">English</option>
                <option value="bn">Bengali (বাংলা)</option>
                <option value="ar">Arabic (العربية)</option>
                <option value="fr">French</option>
                <option value="es">Spanish</option>
                <option value="de">German</option>
                <option value="auto">Auto-detect</option>
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">Cooldown (sec)</span>
              <input
                type="number"
                min={0}
                max={3600}
                value={cooldownSeconds}
                onChange={(e) => setCooldownSeconds(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </label>
          </div>
        </div>

        {/* Section 3: How to Manage & Permitted Accounts */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#15803D] dark:text-emerald-400">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>3. Management Mode &amp; Permitted Accounts</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                { value: 'auto', label: 'Auto-Reply', desc: 'Send permitted replies automatically' },
                { value: 'hybrid', label: 'Hybrid Mode', desc: 'Auto-reply safe chats, hold sensitive ones' },
                { value: 'human_review', label: 'Human Review', desc: 'Hold every reply draft for approval' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setManagementMode(opt.value)}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                  managementMode === opt.value
                    ? 'bg-emerald-50 dark:bg-emerald-950/70 border-[#15803D] dark:border-emerald-500 shadow-xs'
                    : 'bg-white/70 dark:bg-[#0A140F] border-zinc-200 dark:border-emerald-900/50 hover:border-emerald-400'
                }`}
              >
                <div className="text-xs font-bold text-[#063724] dark:text-white">{opt.label}</div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">{opt.desc}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                Which Accounts to Permit (after linking)
              </span>
              <select
                value={permittedAccountsMode}
                onChange={(e) => setPermittedAccountsMode(e.target.value as PermittedAccountsMode)}
                className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                <option value="all">All direct contacts</option>
                <option value="allowlist">Only allowlisted contacts</option>
                <option value="blocklist">Everyone except blocklisted</option>
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                Contacts List (comma-separated phones or names)
              </span>
              <input
                type="text"
                value={permittedAccountsText}
                onChange={(e) => setPermittedAccountsText(e.target.value)}
                placeholder="+88017..., Alex, Core Team"
                className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </label>
          </div>
        </div>

        {/* Section 4: Group Messages */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#15803D] dark:text-emerald-400">
            <Users className="w-3.5 h-3.5" />
            <span>4. Group Messages to Permit</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">Group Policy</span>
              <select
                value={groupMessagesMode}
                onChange={(e) => setGroupMessagesMode(e.target.value as GroupMessagesMode)}
                className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                <option value="triggers">Triggers / hashtags only</option>
                <option value="all">Respond in permitted groups</option>
                <option value="disabled">Ignore all group messages</option>
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">Trigger Hashtags</span>
              <input
                type="text"
                value={groupHashtagsText}
                onChange={(e) => setGroupHashtagsText(e.target.value)}
                placeholder="#Agent, #Help"
                className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">Permitted Groups</span>
              <input
                type="text"
                value={permittedGroupsText}
                onChange={(e) => setPermittedGroupsText(e.target.value)}
                placeholder="Work Group, Devs"
                className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </label>
          </div>
        </div>

        {/* Section 5: Custom Personalized Instructions */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#15803D] dark:text-emerald-400">
            <MessageSquare className="w-3.5 h-3.5" />
            <span>5. Personalized Custom Message Instructions</span>
          </div>
          <textarea
            rows={3}
            maxLength={2000}
            value={customInstructions}
            onChange={(e) => setCustomInstructions(e.target.value)}
            placeholder="Custom rules personalized for this account (e.g. greeting phrases, business hours, topics to hold, signature style)."
            className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300/90 dark:border-emerald-900/60 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 resize-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-emerald-950/10 dark:border-emerald-900/50">
          <button
            type="button"
            onClick={onClose}
            className="btn-3d-outline px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="btn-3d-green px-6 py-2.5 rounded-xl text-xs font-bold disabled:opacity-60 cursor-pointer"
          >
            <span className="relative z-10">
              {submitting
                ? 'Saving...'
                : editingAccount
                ? 'Save Changes'
                : 'Create VibeAgent Account'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}

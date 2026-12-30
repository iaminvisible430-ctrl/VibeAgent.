import React, { useState } from 'react';
import { Check, Settings, Trash2 } from 'lucide-react';
import type { VibeAccount, WhatsAppDirectory } from '../lib/types.ts';
import type { UpdateVibeAccountPatch } from '../lib/accountsService.ts';
import { AIProviderCard, type ProviderStatusInfo } from './AIProviderCard.tsx';
import { IdentityGreetingCard } from './IdentityGreetingCard.tsx';

interface AccountSettingsPanelProps {
  account: VibeAccount;
  provider: ProviderStatusInfo;
  whatsappDirectory?: WhatsAppDirectory;
  personaSummary: {
    name: string;
    owner: string;
    tone: string;
    preferredLanguage: string;
    cooldownSeconds: number;
    humanReviewMode: boolean;
  };
  onProviderUpdated?: () => Promise<void> | void;
  onUpdateAccount: (patch: UpdateVibeAccountPatch, logSummary: string) => Promise<void>;
  onDeleteAccount: () => Promise<void>;
}

export function AccountSettingsPanel({
  account,
  provider,
  whatsappDirectory,
  personaSummary,
  onProviderUpdated,
  onUpdateAccount,
  onDeleteAccount,
}: AccountSettingsPanelProps) {
  const [accountName, setAccountName] = useState(account.accountName);
  const [ownerDisplayName, setOwnerDisplayName] = useState(account.ownerDisplayName);
  const [deviceLabel, setDeviceLabel] = useState(account.deviceLabel);
  const [phoneNumber, setPhoneNumber] = useState(account.phoneNumber);
  const [agentResponseStyle, setAgentResponseStyle] = useState(account.agentResponseStyle);
  const [tone, setTone] = useState(account.tone);
  const [preferredLanguage, setPreferredLanguage] = useState(account.preferredLanguage);
  const [cooldownSeconds, setCooldownSeconds] = useState(account.cooldownSeconds);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountName.trim()) return;
    setSaving(true);
    setSaved(false);
    try {
      await onUpdateAccount(
        {
          accountName,
          ownerDisplayName,
          deviceLabel,
          phoneNumber,
          agentResponseStyle,
          tone,
          preferredLanguage,
          cooldownSeconds,
        },
        `Updated account settings for "${accountName.trim()}" (${deviceLabel.trim()}).`
      );
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <form onSubmit={handleSave} className="glow-outline rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#063724] dark:text-white flex items-center gap-2">
              <Settings className="w-5 h-5 text-[#15803D] dark:text-emerald-400" />
              <span>Account Settings</span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Rename this VibeAgent account, change its device label, or tune core response style.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="btn-3d-green-sm px-5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5 relative z-10" />
            <span className="relative z-10">{saving ? 'Saving...' : saved ? 'Saved!' : 'Save Changes'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="space-y-1">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">Account Name *</span>
            <input
              required
              type="text"
              maxLength={80}
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">Owner Name</span>
            <input
              type="text"
              maxLength={80}
              value={ownerDisplayName}
              onChange={(e) => setOwnerDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">Device Label</span>
            <input
              type="text"
              maxLength={60}
              value={deviceLabel}
              onChange={(e) => setDeviceLabel(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">Phone Number</span>
            <input
              type="text"
              maxLength={32}
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
            />
          </label>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="font-semibold text-zinc-700 dark:text-zinc-300">
            What This Agent Should Respond
          </span>
          <textarea
            rows={3}
            maxLength={1200}
            value={agentResponseStyle}
            onChange={(e) => setAgentResponseStyle(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60 resize-none"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <label className="space-y-1">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">Tone</span>
            <input
              type="text"
              maxLength={80}
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">Language</span>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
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
          <label className="space-y-1">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">Cooldown (sec)</span>
            <input
              type="number"
              min={0}
              max={3600}
              value={cooldownSeconds}
              onChange={(e) => setCooldownSeconds(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
            />
          </label>
        </div>

        <div className="pt-4 border-t border-emerald-950/10 dark:border-emerald-900/40 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            Delete this account dashboard permanently from your Google workspace.
          </div>
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="btn-3d-outline px-3.5 py-2 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Account</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    await onDeleteAccount();
                  } finally {
                    setDeleting(false);
                    setConfirmDelete(false);
                  }
                }}
                className="btn-3d-rose px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2.5 py-2 text-xs text-zinc-500 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </form>

      <AIProviderCard
        provider={provider}
        onProviderUpdated={onProviderUpdated}
        limits={{
          rateLimitPerContact: 20,
          globalRateLimit: 80,
          cooldownSeconds: account.cooldownSeconds,
          maxStreak: 15,
        }}
      />

      <IdentityGreetingCard
        persona={personaSummary}
        account={account}
        whatsappDirectory={whatsappDirectory}
      />
    </div>
  );
}

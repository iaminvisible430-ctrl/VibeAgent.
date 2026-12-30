import React, { useState, useEffect } from 'react';
import {
  Users,
  UserCheck,
  UserX,
  ShieldAlert,
  Sliders,
  Check,
  Search,
  Power,
  UserPlus,
  Smartphone,
  Trash2,
  Edit2,
} from 'lucide-react';

interface Contact {
  jid: string;
  phone: string;
  phoneMasked: string;
  name: string;
  enabled: boolean;
  policy: 'auto' | 'whitelist' | 'blacklist' | 'human_review';
  customPrompt?: string;
  customCooldownSeconds?: number;
  assignedUserId?: string;
  messageCount: number;
  lastSeen: number;
}

interface UserProfile {
  id: string;
  name: string;
  phone: string;
  agentIdentity: string;
  deviceLabel: string;
  customPrompt: string;
  tone?: string;
  assignedJids?: string[];
}

export function ContactsPanel() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [userProfiles, setUserProfiles] = useState<UserProfile[]>([]);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [editingJid, setEditingJid] = useState<string | null>(null);
  const [customPrompt, setCustomPrompt] = useState<string>('');
  const [customCooldown, setCustomCooldown] = useState<number>(3);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [newPhone, setNewPhone] = useState<string>('');
  const [newName, setNewName] = useState<string>('');

  // Add User Modal / Panel state
  const [showAddUserModal, setShowAddUserModal] = useState<boolean>(false);
  const [userNameInput, setUserNameInput] = useState<string>('');
  const [userPhoneInput, setUserPhoneInput] = useState<string>('');
  const [agentIdentityInput, setAgentIdentityInput] = useState<string>('');
  const [deviceLabelInput, setDeviceLabelInput] = useState<string>('Secondary Device');
  const [personaPromptInput, setPersonaPromptInput] = useState<string>('');
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  const fetchContacts = async () => {
    try {
      const res = await fetch('/api/contacts');
      if (res.ok) {
        const data = await res.json();
        setContacts(data.contacts || []);
      }
    } catch {
      // Ignored
    } finally {
      setIsLoading(false);
    }
  };

  const fetchUserProfiles = async () => {
    try {
      const res = await fetch('/api/user-profiles');
      if (res.ok) {
        const data = await res.json();
        setUserProfiles(data.profiles || []);
      }
    } catch {
      // Ignored
    }
  };

  useEffect(() => {
    fetchContacts();
    fetchUserProfiles();
    const interval = setInterval(() => {
      fetchContacts();
      fetchUserProfiles();
    }, 8000);
    return () => clearInterval(interval);
  }, []);

  const toggleContactEnable = async (jid: string, currentEnabled: boolean) => {
    try {
      const res = await fetch('/api/contacts/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jid, enabled: !currentEnabled }),
      });
      if (res.ok) {
        await fetchContacts();
      }
    } catch {
      // Ignored
    }
  };

  const updatePolicy = async (
    jid: string,
    policy: 'auto' | 'whitelist' | 'blacklist' | 'human_review',
    prompt?: string,
    cooldown?: number,
    assignedId?: string
  ) => {
    try {
      const res = await fetch('/api/contacts/policy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jid,
          policy,
          customPrompt: prompt,
          customCooldownSeconds: cooldown,
          assignedUserId: assignedId,
        }),
      });
      if (res.ok) {
        await fetchContacts();
        setEditingJid(null);
      }
    } catch {
      // Error handling
    }
  };

  const handleAddCustomRule = async () => {
    if (!newPhone.trim()) return;
    const cleanPhone = newPhone.replace(/\D/g, '');
    const jid = `${cleanPhone}@s.whatsapp.net`;
    await updatePolicy(jid, 'auto', customPrompt, customCooldown);
    setNewPhone('');
    setNewName('');
    setCustomPrompt('');
  };

  const handleCreateUserProfile = async () => {
    if (!userNameInput.trim() || !userPhoneInput.trim()) return;
    try {
      const res = await fetch('/api/user-profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: userNameInput.trim(),
          phone: userPhoneInput.trim(),
          agentIdentity: agentIdentityInput.trim() || `${userNameInput.trim()}'s Agent`,
          deviceLabel: deviceLabelInput.trim() || 'Secondary Device',
          customPrompt: personaPromptInput.trim(),
        }),
      });
      if (res.ok) {
        await fetchUserProfiles();
        setShowAddUserModal(false);
        setUserNameInput('');
        setUserPhoneInput('');
        setAgentIdentityInput('');
        setDeviceLabelInput('Secondary Device');
        setPersonaPromptInput('');
      }
    } catch {
      // Ignored
    }
  };

  const handleDeleteUserProfile = async (id: string) => {
    try {
      const res = await fetch(`/api/user-profiles/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setConfirmDeleteUserId(null);
        await fetchUserProfiles();
      }
    } catch {
      // Ignored
    }
  };

  const filtered = contacts.filter(
    (c) =>
      c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.phone.includes(searchTerm) ||
      c.phoneMasked.includes(searchTerm)
  );

  return (
    <div className="space-y-6">
      {/* SECTION 1: Assigned Users & Multiple Devices */}
      <div className="glow-outline surface-shine rounded-3xl p-6">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-emerald-950/10 dark:border-emerald-900/40">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-100 via-white to-emerald-50 dark:from-emerald-900/70 dark:via-[#11241a] dark:to-emerald-950 border border-emerald-200/90 dark:border-emerald-700/60 shadow-[0_6px_14px_-8px_rgba(21,128,61,0.45)] flex items-center justify-center text-[#15803D] dark:text-emerald-300 shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold tracking-tight text-zinc-950 dark:text-white">
                Assigned Users,{' '}
                <span className="font-serif-accent shimmer-text-emerald font-normal">
                  Personas
                </span>{' '}
                &amp; Devices
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Assign other users with their own dedicated phone numbers, customized persona prompts, and target devices.
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowAddUserModal(!showAddUserModal)}
            className={showAddUserModal ? 'btn-3d-outline flex items-center gap-1.5' : 'btn-3d-green-sm flex items-center gap-1.5'}
          >
            <span className="relative z-10 flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5" />
              <span>{showAddUserModal ? 'Cancel' : 'Assign Another User'}</span>
            </span>
          </button>
        </div>

        {/* Add User Modal / Inline Form */}
        {showAddUserModal && (
          <div className="relative z-10 my-5 p-5 rounded-2xl bg-gradient-to-br from-emerald-50/60 via-white to-emerald-50/30 dark:from-emerald-950/40 dark:via-[#0F1B14] dark:to-[#0B120E] border border-emerald-300/80 dark:border-emerald-800/70 space-y-4 text-xs shadow-[0_12px_28px_-16px_rgba(21,128,61,0.35)]">
            <div className="font-bold text-zinc-950 dark:text-white flex items-center gap-2 text-sm">
              <UserCheck className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
              <span>Assign New User / Device Profile</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  User Full Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Tasnim Rahman, Alex Miller"
                  value={userNameInput}
                  onChange={(e) => setUserNameInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0B120E] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-[#15803D]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Phone Number
                </label>
                <input
                  type="text"
                  placeholder="e.g. 8801700000000 or 15551234567"
                  value={userPhoneInput}
                  onChange={(e) => setUserPhoneInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0B120E] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-zinc-100 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-[#15803D]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Agent Identity Title
                </label>
                <input
                  type="text"
                  placeholder="e.g. Tasnim's Agent, Tech Support Agent"
                  value={agentIdentityInput}
                  onChange={(e) => setAgentIdentityInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0B120E] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-[#15803D]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Device Label / Destination
                </label>
                <input
                  type="text"
                  placeholder="e.g. Secondary Mobile, Work Tablet, Raspberry Pi"
                  value={deviceLabelInput}
                  onChange={(e) => setDeviceLabelInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0B120E] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-[#15803D]"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Custom Persona Prompt / System Instructions
              </label>
              <textarea
                rows={3}
                placeholder="e.g. You are Tasnim's Agent. You communicate in a warm, analytical tone. Emphasize full-stack engineering and machine learning. Never give financial advice."
                value={personaPromptInput}
                onChange={(e) => setPersonaPromptInput(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0B120E] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-zinc-100 font-sans focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-[#15803D]"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-1">
              <button
                onClick={() => setShowAddUserModal(false)}
                className="btn-3d-outline"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateUserProfile}
                disabled={!userNameInput.trim() || !userPhoneInput.trim()}
                className="btn-3d-green-sm disabled:opacity-50"
              >
                <span className="relative z-10">Save Assigned User Profile</span>
              </button>
            </div>
          </div>
        )}

        {/* Assigned Users Grid */}
        <div className="relative z-10 mt-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {userProfiles.map((p) => (
            <div
              key={p.id}
              className="glow-card-hover p-4 rounded-2xl border border-emerald-950/10 dark:border-emerald-900/50 bg-emerald-50/35 dark:bg-[#0B120E]/80 flex flex-col justify-between space-y-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-zinc-950 dark:text-white text-sm">{p.name}</div>
                  <span className="text-[10px] uppercase font-mono font-semibold px-2 py-0.5 rounded-lg bg-gradient-to-r from-emerald-100/90 via-white to-emerald-50 dark:from-emerald-950/90 dark:via-[#11261a] dark:to-emerald-950/80 text-[#15803D] dark:text-emerald-300 border border-emerald-300/80 dark:border-emerald-700/70">
                    {p.deviceLabel}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 pt-1">
                  Phone: {p.phone} • Identity:{' '}
                  <span className="font-semibold text-[#15803D] dark:text-emerald-400">{p.agentIdentity}</span>
                </div>
                <div className="mt-2.5 text-[11px] text-zinc-600 dark:text-zinc-300 bg-white dark:bg-[#0F1B14] p-2.5 rounded-xl border border-emerald-950/10 dark:border-emerald-900/50 italic leading-relaxed">
                  &quot;{p.customPrompt || 'Standard persona prompt applies.'}&quot;
                </div>
              </div>
              <div className="flex items-center justify-between pt-2.5 border-t border-emerald-950/10 dark:border-emerald-900/40 text-[11px]">
                <span className="font-medium text-zinc-500 dark:text-zinc-400">
                  {p.id === 'user_mahmud_primary' ? 'Primary Owner' : 'Secondary Profile'}
                </span>
                {p.id !== 'user_mahmud_primary' && (
                  confirmDeleteUserId === p.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setConfirmDeleteUserId(null)}
                        className="px-2 py-1 rounded-lg text-[10px] font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => handleDeleteUserProfile(p.id)}
                        className="btn-3d-rose !px-2.5 !py-1 !text-[10px]"
                      >
                        <span className="relative z-10">Confirm</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmDeleteUserId(p.id)}
                      className="text-rose-600 dark:text-rose-400 hover:text-rose-700 flex items-center gap-1 font-semibold"
                      title="Remove assigned user"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 2: Available Contacts with ON/OFF Buttons & Rule Settings */}
      <div className="glow-outline surface-shine rounded-3xl p-6">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-emerald-950/10 dark:border-emerald-900/40">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-100 via-white to-emerald-50 dark:from-emerald-900/70 dark:via-[#11241a] dark:to-emerald-950 border border-emerald-200/90 dark:border-emerald-700/60 shadow-[0_6px_14px_-8px_rgba(21,128,61,0.45)] flex items-center justify-center text-[#15803D] dark:text-emerald-300 shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold tracking-tight text-zinc-950 dark:text-white">
                WhatsApp Contacts &amp;{' '}
                <span className="font-serif-accent shimmer-text-emerald font-normal">
                  Agent Controls
                </span>
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Toggle the Agent ON or OFF for certain contacts. Assign customized personas or prompt rules per contact.
              </p>
            </div>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-zinc-400" />
            <input
              type="text"
              placeholder="Search contact or phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="text-xs pl-8 pr-3 py-2 rounded-xl bg-emerald-50/35 dark:bg-[#0B120E] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-[#15803D] w-56"
            />
          </div>
        </div>

        {/* Manual Contact Add Rule Bar */}
        <div className="relative z-10 mt-5 p-4 rounded-2xl bg-emerald-50/40 dark:bg-[#0B120E]/80 border border-emerald-950/10 dark:border-emerald-900/50 flex flex-wrap items-center gap-2.5 text-xs">
          <span className="font-bold text-zinc-800 dark:text-zinc-200 mr-1">Preemptive Contact Rule:</span>
          <input
            type="text"
            placeholder="Phone (e.g. 15551234567)"
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white dark:bg-[#0F1B14] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-[#15803D] w-48 font-mono"
          />
          <input
            type="text"
            placeholder="Optional Friend/Colleague Name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white dark:bg-[#0F1B14] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-[#15803D] w-48"
          />
          <button
            onClick={handleAddCustomRule}
            disabled={!newPhone.trim()}
            className="btn-3d-green-sm disabled:opacity-50"
          >
            <span className="relative z-10">Add Contact</span>
          </button>
        </div>

        {/* Contacts List with ON/OFF Switches */}
        <div className="relative z-10 mt-5 divide-y divide-emerald-950/10 dark:divide-emerald-900/40 border-t border-b border-emerald-950/10 dark:border-emerald-900/40">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
              {isLoading
                ? 'Loading contact rules...'
                : 'No contacts recorded yet. They will appear here once incoming WhatsApp messages or test simulations arrive.'}
            </div>
          ) : (
            filtered.map((contact) => (
              <div key={contact.jid} className="py-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="min-w-[200px]">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-zinc-950 dark:text-white text-sm">{contact.name}</span>
                    {contact.assignedUserId && (
                      <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-[#15803D] dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70">
                        Assigned: {userProfiles.find((u) => u.id === contact.assignedUserId)?.name || contact.assignedUserId}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono mt-0.5">
                    {contact.phoneMasked} • {contact.messageCount} msg{contact.messageCount === 1 ? '' : 's'}
                  </div>
                  {contact.customPrompt && (
                    <div className="text-[11px] text-[#15803D] dark:text-emerald-400 italic mt-0.5">
                      Prompt Rule: &quot;{contact.customPrompt}&quot;
                    </div>
                  )}
                </div>

                {/* Right controls: ON/OFF Button + Policy Selectors + Prompt edit */}
                <div className="flex items-center gap-2 flex-wrap">
                  {/* Contact Agent ON / OFF Toggle Button */}
                  <button
                    onClick={() => toggleContactEnable(contact.jid, contact.enabled !== false)}
                    className={
                      contact.enabled !== false
                        ? 'btn-3d-mint !px-3 !py-1.5 !text-[11px] flex items-center gap-1.5'
                        : 'btn-3d-outline !px-3 !py-1.5 !text-[11px] flex items-center gap-1.5'
                    }
                    title="Enable or disable automated replies for this specific contact"
                  >
                    <Power className="w-3 h-3" />
                    <span>Agent: {contact.enabled !== false ? 'ON' : 'OFF'}</span>
                  </button>

                  {/* Policy selector buttons */}
                  <button
                    onClick={() => updatePolicy(contact.jid, 'auto')}
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-colors ${
                      contact.policy === 'auto'
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-[#15803D] dark:text-emerald-300'
                        : 'border-emerald-950/10 dark:border-emerald-900/50 text-zinc-600 dark:text-zinc-400 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30'
                    }`}
                  >
                    Auto
                  </button>
                  <button
                    onClick={() => updatePolicy(contact.jid, 'whitelist')}
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-colors ${
                      contact.policy === 'whitelist'
                        ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-300 dark:border-blue-800 text-blue-800 dark:text-blue-300'
                        : 'border-emerald-950/10 dark:border-emerald-900/50 text-zinc-600 dark:text-zinc-400 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30'
                    }`}
                  >
                    Whitelist
                  </button>
                  <button
                    onClick={() => updatePolicy(contact.jid, 'human_review')}
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-colors ${
                      contact.policy === 'human_review'
                        ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                        : 'border-emerald-950/10 dark:border-emerald-900/50 text-zinc-600 dark:text-zinc-400 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30'
                    }`}
                  >
                    Human Review
                  </button>
                  <button
                    onClick={() => updatePolicy(contact.jid, 'blacklist')}
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-colors ${
                      contact.policy === 'blacklist'
                        ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-300'
                        : 'border-emerald-950/10 dark:border-emerald-900/50 text-zinc-600 dark:text-zinc-400 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30'
                    }`}
                  >
                    Block
                  </button>

                  <button
                    onClick={() => {
                      setEditingJid(editingJid === contact.jid ? null : contact.jid);
                      setCustomPrompt(contact.customPrompt || '');
                      setCustomCooldown(contact.customCooldownSeconds || 0);
                      setSelectedUserId(contact.assignedUserId || '');
                    }}
                    className="btn-3d-outline !px-2.5 !py-1.5 !text-[11px] flex items-center gap-1"
                  >
                    <Edit2 className="w-3 h-3" />
                    <span>{editingJid === contact.jid ? 'Close' : 'Persona & Prompt'}</span>
                  </button>
                </div>

                {/* Expanded custom editor */}
                {editingJid === contact.jid && (
                  <div className="w-full mt-3 p-4 rounded-2xl bg-gradient-to-br from-emerald-50/60 via-white to-emerald-50/30 dark:from-emerald-950/35 dark:via-[#0F1B14] dark:to-[#0B120E] border border-emerald-200/90 dark:border-emerald-800/60 space-y-3.5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                          Assign User Persona
                        </label>
                        <select
                          value={selectedUserId}
                          onChange={(e) => setSelectedUserId(e.target.value)}
                          className="w-full text-xs px-3 py-2 rounded-xl bg-white dark:bg-[#0B120E] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-[#15803D]"
                        >
                          <option value="">Default (Mahmud Nil - Primary Agent)</option>
                          {userProfiles.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name} ({u.agentIdentity} • {u.phone})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                          Per-Contact Cooldown (seconds)
                        </label>
                        <input
                          type="number"
                          value={customCooldown}
                          onChange={(e) => setCustomCooldown(Number(e.target.value))}
                          className="w-full text-xs px-3 py-2 rounded-xl bg-white dark:bg-[#0B120E] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-[#15803D]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Specific Custom Instructions for {contact.name}
                      </label>
                      <input
                        type="text"
                        value={customPrompt}
                        onChange={(e) => setCustomPrompt(e.target.value)}
                        placeholder="e.g. Always speak in Bengali. Focus on frontend design."
                        className="w-full text-xs px-3 py-2 rounded-xl bg-white dark:bg-[#0B120E] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-[#15803D]"
                      />
                    </div>

                    <div className="flex justify-end pt-1">
                      <button
                        onClick={() =>
                          updatePolicy(
                            contact.jid,
                            contact.policy,
                            customPrompt,
                            customCooldown,
                            selectedUserId || undefined
                          )
                        }
                        className="btn-3d-green-sm"
                      >
                        <span className="relative z-10">Save Contact Policy &amp; Assigned Persona</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

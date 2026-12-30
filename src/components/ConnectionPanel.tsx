import React, { useState, useEffect } from 'react';
import {
  QrCode,
  Wifi,
  WifiOff,
  RefreshCw,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Smartphone,
  ShieldCheck,
  KeyRound,
  Copy,
  Check,
} from 'lucide-react';
import { phonesMatch } from '../lib/types';

interface ConnectionPanelProps {
  status: string;
  connectedUser: { id: string; name: string } | null;
  hasSavedSession?: boolean;
  accountName?: string;
  deviceLabel?: string;
  defaultPhone?: string;
  defaultPairingMode?: 'code' | 'qr';
  onConnect: () => Promise<void>;
  onDisconnect: () => Promise<void>;
  onUnlink: () => Promise<void>;
}

export function ConnectionPanel({
  status,
  connectedUser,
  hasSavedSession = false,
  accountName,
  deviceLabel,
  defaultPhone = '',
  defaultPairingMode,
  onConnect,
  onDisconnect,
  onUnlink,
}: ConnectionPanelProps) {
  const [pairingMode, setPairingMode] = useState<'code' | 'qr'>(() => {
    if (defaultPairingMode) return defaultPairingMode;
    return typeof window !== 'undefined' && window.innerWidth < 768 ? 'code' : 'qr';
  });
  const [phoneInput, setPhoneInput] = useState<string>(defaultPhone);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrExpiry, setQrExpiry] = useState<number | null>(null);
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [pairingExpiry, setPairingExpiry] = useState<number | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [confirmUnlink, setConfirmUnlink] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isConnectedToOtherPhone = Boolean(
    status === 'connected' &&
      defaultPhone &&
      connectedUser?.id &&
      !phonesMatch(connectedUser.id, defaultPhone)
  );
  const isConnectedToThisPhone = status === 'connected' && !isConnectedToOtherPhone;

  useEffect(() => {
    if (defaultPhone) {
      setPhoneInput(defaultPhone);
    }
  }, [defaultPhone]);

  // Poll QR / Pairing Code status when connecting or awaiting pairing
  useEffect(() => {
    let timer: NodeJS.Timeout;

    const fetchPairing = async () => {
      try {
        const res = await fetch('/api/qr');
        if (res.ok) {
          const data = await res.json();
          setQrDataUrl(data.qrDataUrl || null);
          setQrExpiry(data.expiry || null);
          setPairingCode(data.pairingCode || null);
          setPairingExpiry(data.pairingCodeExpiry || null);
        }
      } catch {
        // Handled silently
      }
    };

    if (
      status === 'awaiting_qr' ||
      status === 'awaiting_pairing_code' ||
      status === 'connecting'
    ) {
      void fetchPairing();
      timer = setInterval(() => void fetchPairing(), 2500);
    } else if (status === 'connected' || status === 'disconnected') {
      setQrDataUrl(null);
      setQrExpiry(null);
      if (status === 'connected') {
        setPairingCode(null);
        setPairingExpiry(null);
      }
    }

    return () => clearInterval(timer);
  }, [status]);

  // Active countdown timer for whichever pairing method is active
  const activeExpiry = pairingMode === 'code' && pairingExpiry ? pairingExpiry : qrExpiry;

  useEffect(() => {
    if (!activeExpiry) {
      setSecondsRemaining(0);
      return;
    }
    const updateCountdown = () => {
      const diff = Math.max(0, Math.ceil((activeExpiry - Date.now()) / 1000));
      setSecondsRemaining(diff);
    };
    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, [activeExpiry]);

  const handleAction = async (action: () => Promise<void>) => {
    setErrorMsg(null);
    setIsLoading(true);
    try {
      await action();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Action failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRequestPairingCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = phoneInput.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      setErrorMsg('Please include your country code (e.g. +8801712345678 or +15551234567).');
      return;
    }

    setErrorMsg(null);
    setIsLoading(true);
    setCopiedCode(false);
    try {
      const res = await fetch('/api/pairing-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneNumber: digits,
          replaceExisting: isConnectedToOtherPhone || hasSavedSession || Boolean(pairingCode),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not generate pairing code.');
        return;
      }
      setPairingCode(data.pairingCode);
      setPairingExpiry(data.expiry);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Network error while requesting pairing code.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyCode = async () => {
    if (!pairingCode) return;
    try {
      await navigator.clipboard.writeText(pairingCode.replace('-', ''));
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      // Fallback selection handled by user
    }
  };

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return mins > 0 ? `${mins}:${String(rem).padStart(2, '0')}` : `${rem}s`;
  };

  return (
    <div className="glow-outline surface-shine rounded-3xl p-5 sm:p-6 space-y-5">
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-emerald-950/10 dark:border-emerald-900/40">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-100 via-white to-emerald-50 dark:from-emerald-900/70 dark:via-[#11241a] dark:to-emerald-950 border border-emerald-200/90 dark:border-emerald-700/60 shadow-[0_6px_14px_-8px_rgba(21,128,61,0.45)] flex items-center justify-center text-[#15803D] dark:text-emerald-300 shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-[#063724] dark:text-white">
              WhatsApp Connection{' '}
              <span className="font-serif-accent shimmer-text-emerald">Manager</span>
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              Pair with an 8-digit phone code on a single phone, or scan a QR code from a second device
              {accountName ? ` · ${accountName}` : ''}
              {deviceLabel ? ` (${deviceLabel})` : ''}.
            </p>
          </div>
        </div>

        {/* Pairing Method Switcher */}
        <div className="flex items-center gap-1 p-1 bg-emerald-50/90 dark:bg-[#0B1610] rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 text-xs">
          <button
            type="button"
            onClick={() => {
              setPairingMode('code');
              setErrorMsg(null);
            }}
            className={`px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              pairingMode === 'code'
                ? 'btn-3d-green-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-[#063724] dark:hover:text-white'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5 relative z-10" />
            <span className="relative z-10">Phone Code (1 Device)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPairingMode('qr');
              setErrorMsg(null);
            }}
            className={`px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              pairingMode === 'qr'
                ? 'btn-3d-green-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-[#063724] dark:hover:text-white'
            }`}
          >
            <QrCode className="w-3.5 h-3.5 relative z-10" />
            <span className="relative z-10">Scan QR (2 Devices)</span>
          </button>
        </div>
      </div>

      {/* Main Connection Area */}
      <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        {/* Left Side: Status & Controls */}
        <div className="space-y-4">
          <div className="p-4 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-gradient-to-br from-emerald-50/60 via-white to-white dark:from-[#0F1B15] dark:via-[#111915] dark:to-[#0C1410]">
            <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mb-1.5">
              Current State
            </div>
            <div className="flex items-center gap-2 text-sm font-bold text-[#063724] dark:text-white">
              {isConnectedToThisPhone ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
                  <span>Linked &amp; Connected</span>
                </>
              ) : isConnectedToOtherPhone ? (
                <>
                  <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Not Linked to This Number</span>
                </>
              ) : status === 'awaiting_pairing_code' ? (
                <>
                  <KeyRound className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
                  <span>Awaiting Pairing Code Entry</span>
                </>
              ) : status === 'awaiting_qr' ? (
                <>
                  <QrCode className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Awaiting QR Code Scan</span>
                </>
              ) : status === 'connecting' || status === 'reconnecting' ? (
                <>
                  <RefreshCw className="w-4 h-4 text-[#15803D] dark:text-emerald-400 animate-spin" />
                  <span>{status === 'reconnecting' ? 'Reconnecting...' : 'Handshaking...'}</span>
                </>
              ) : status === 'error' ? (
                <>
                  <AlertCircle className="w-4 h-4 text-rose-500" />
                  <span>Connection Error</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-4 h-4 text-zinc-400" />
                  <span>Disconnected</span>
                </>
              )}
            </div>

            {connectedUser && (
              <div className="mt-3 pt-3 border-t border-emerald-950/8 dark:border-emerald-900/40 text-xs text-zinc-600 dark:text-zinc-300 space-y-1.5">
                <div>
                  <span className="font-semibold text-[#063724] dark:text-emerald-200">
                    {isConnectedToOtherPhone ? 'Bridge Currently Linked To:' : 'Linked Account:'}
                  </span>{' '}
                  {connectedUser.name} ({connectedUser.id.replace('@s.whatsapp.net', '')})
                </div>
                {isConnectedToOtherPhone && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
                    The active WhatsApp session is paired to another phone number, not{' '}
                    <span className="font-mono font-semibold">{defaultPhone}</span>. Logs and messages
                    for that number remain isolated. Unlink the current bridge below to pair this account.
                  </p>
                )}
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Resume Existing Saved WhatsApp Session */}
          {status !== 'connected' && status !== 'connecting' && status !== 'reconnecting' && hasSavedSession && (
            <div className="p-4 rounded-2xl border border-emerald-300/90 dark:border-emerald-700/70 bg-emerald-50/75 dark:bg-emerald-950/35 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#063724] dark:text-emerald-200">
                  Saved WhatsApp Session Found
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/70 text-[#15803D] dark:text-emerald-300">
                  No Re-scan Needed
                </span>
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Your previously linked WhatsApp session keys are stored securely. Resume the connection directly or wipe the session below to pair a different phone.
              </p>
              <button
                type="button"
                onClick={() => handleAction(onConnect)}
                disabled={isLoading}
                className="btn-3d-green-sm px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 relative z-10 ${isLoading ? 'animate-spin' : ''}`} />
                <span className="relative z-10">
                  {isLoading ? 'Resuming Session...' : 'Resume Saved WhatsApp Session'}
                </span>
              </button>
            </div>
          )}

          {/* Phone Code Request Form (Single-Device Friendly) */}
          {!isConnectedToThisPhone && pairingMode === 'code' && (
            <form onSubmit={handleRequestPairingCode} className="space-y-3">
              <label className="block space-y-1.5 text-xs">
                <span className="font-bold text-[#063724] dark:text-emerald-100">
                  Your WhatsApp Phone Number (with country code)
                </span>
                <input
                  type="tel"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="e.g. +880 1712 345678 or +1 555 123 4567"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-emerald-300/90 dark:border-emerald-800/70 text-zinc-900 dark:text-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
                <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                  {isConnectedToOtherPhone
                    ? 'Clicking below replaces the other linked bridge session and generates a fresh 8-digit pairing code for this number.'
                    : 'Best for single-device mobile users — no camera or screenshot needed.'}
                </span>
              </label>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="submit"
                  disabled={isLoading || !phoneInput.trim()}
                  className="btn-3d-green disabled:opacity-50 px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="relative z-10 flex items-center gap-1.5">
                    {isLoading ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <KeyRound className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isLoading
                        ? 'Generating Code...'
                        : isConnectedToOtherPhone
                        ? 'Switch & Get 8-Digit Code'
                        : pairingCode
                        ? 'Generate New Code'
                        : 'Get 8-Digit Pairing Code'}
                    </span>
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* Classic QR Connect Controls */}
          {status !== 'connected' && pairingMode === 'qr' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={() => handleAction(onConnect)}
                  disabled={isLoading || status === 'connecting' || status === 'awaiting_qr'}
                  className="btn-3d-green disabled:opacity-50 px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="relative z-10 flex items-center gap-1.5">
                    <Wifi className="w-3.5 h-3.5" />
                    <span>{isLoading ? 'Connecting...' : 'Generate Pairing QR'}</span>
                  </span>
                </button>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Only have one mobile device?{' '}
                <button
                  type="button"
                  onClick={() => setPairingMode('code')}
                  className="font-bold text-[#15803D] dark:text-emerald-400 underline underline-offset-2 cursor-pointer"
                >
                  Use Phone Code instead
                </button>
                .
              </p>
            </div>
          )}

          {/* Connected / Unlink Controls */}
          <div className="flex flex-wrap gap-2.5 pt-1">
            {status === 'connected' && (
              <button
                onClick={() => handleAction(onDisconnect)}
                disabled={isLoading}
                className="btn-3d-outline disabled:opacity-50 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <WifiOff className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
            )}

            {!confirmUnlink ? (
              <button
                onClick={() => setConfirmUnlink(true)}
                disabled={isLoading}
                className="btn-3d-outline px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 hover:text-rose-600 cursor-pointer"
                title="Disconnect and delete auth session files"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Unlink &amp; Wipe Session</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    await handleAction(onUnlink);
                    setPairingCode(null);
                    setPairingExpiry(null);
                    setConfirmUnlink(false);
                  }}
                  disabled={isLoading}
                  className="btn-3d-rose px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Confirm Wipe
                </button>
                <button
                  onClick={() => setConfirmUnlink(false)}
                  className="px-2.5 py-2 text-xs font-medium text-zinc-500 hover:text-[#063724] dark:hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          <div className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed pt-1">
            <span className="font-semibold text-[#063724] dark:text-emerald-300">
              Privacy &amp; Security:
            </span>{' '}
            Both Phone Code and QR pairing happen directly over Baileys&apos; encrypted multi-device
            WebSocket. Your session keys stay local and are never logged.
          </div>
        </div>

        {/* Right Side: Pairing Code Display / QR Viewer / Connected Shield */}
        <div className="relative flex flex-col items-center justify-center p-6 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-gradient-to-br from-emerald-50/75 via-white to-emerald-50/40 dark:from-[#0C1D15] dark:via-[#111915] dark:to-[#0A140F] min-h-[290px] overflow-hidden">
          <div className="absolute inset-0 bg-dot-subtle opacity-45 pointer-events-none" />
          <div className="relative z-10 w-full flex flex-col items-center justify-center">
            {isConnectedToThisPhone ? (
              <div className="text-center space-y-3">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-100 via-white to-emerald-50 dark:from-emerald-900/80 dark:to-emerald-950 border border-emerald-300 dark:border-emerald-700 text-[#15803D] dark:text-emerald-300 flex items-center justify-center mx-auto shadow-[0_10px_24px_-8px_rgba(22,163,74,0.45)]">
                  <ShieldCheck className="w-8 h-8" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-[#063724] dark:text-white">
                    Active WhatsApp Session
                  </h4>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 max-w-xs leading-relaxed">
                    Connected to WhatsApp Web. Your agent is actively listening according to your
                    rules.
                  </p>
                </div>
              </div>
            ) : isConnectedToOtherPhone ? (
              <div className="text-center space-y-3 max-w-xs">
                <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-600 dark:text-amber-300 flex items-center justify-center mx-auto shadow-xs">
                  <WifiOff className="w-8 h-8" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-[#063724] dark:text-white">
                    Different Number Linked
                  </h4>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                    Currently linked to{' '}
                    <span className="font-mono font-semibold">
                      +{connectedUser?.id.replace(/:.*$/, '').replace(/@.*$/, '')}
                    </span>
                    . Unlink the current bridge on the left to pair{' '}
                    <span className="font-mono font-semibold">{defaultPhone}</span>.
                  </p>
                </div>
              </div>
            ) : pairingMode === 'code' && pairingCode ? (
              <div className="w-full max-w-sm text-center space-y-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#15803D] dark:text-emerald-400">
                  Your 8-Character Link Code
                </div>

                <div className="p-4 rounded-2xl bg-white dark:bg-[#08120D] border-2 border-[#16a34a] shadow-[0_12px_28px_-10px_rgba(22,163,74,0.38)] select-all">
                  <div className="font-mono text-3xl sm:text-4xl font-extrabold tracking-[0.18em] text-[#063724] dark:text-emerald-300">
                    {pairingCode}
                  </div>
                </div>

                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="btn-3d-green-sm px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      {copiedCode ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copied Code!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Code</span>
                        </>
                      )}
                    </span>
                  </button>
                  {secondsRemaining > 0 && (
                    <span className="text-xs font-mono font-bold text-zinc-600 dark:text-zinc-300">
                      Expires in{' '}
                      <span className="text-[#15803D] dark:text-emerald-400">
                        {formatTimer(secondsRemaining)}
                      </span>
                    </span>
                  )}
                </div>

                <ol className="text-left text-[11px] text-zinc-700 dark:text-zinc-300 space-y-1.5 bg-white/75 dark:bg-[#0A140F]/80 p-3.5 rounded-xl border border-emerald-200/70 dark:border-emerald-900/50">
                  <li>
                    <span className="font-bold text-[#063724] dark:text-emerald-300">1.</span> Open{' '}
                    <strong>WhatsApp</strong> on this phone → <strong>Linked Devices</strong> →{' '}
                    <strong>Link a Device</strong>.
                  </li>
                  <li>
                    <span className="font-bold text-[#063724] dark:text-emerald-300">2.</span> Tap{' '}
                    <strong>&quot;Link with phone number instead&quot;</strong> at the bottom.
                  </li>
                  <li>
                    <span className="font-bold text-[#063724] dark:text-emerald-300">3.</span> Paste
                    the code above — your WhatsApp links immediately.
                  </li>
                </ol>
              </div>
            ) : pairingMode === 'code' ? (
              <div className="text-center space-y-2.5 text-zinc-500 dark:text-zinc-400 max-w-xs">
                <div className="w-16 h-16 rounded-2xl mx-auto bg-white/85 dark:bg-zinc-900/70 border border-emerald-200/70 dark:border-emerald-900/60 flex items-center justify-center shadow-xs">
                  <KeyRound className="w-8 h-8 stroke-1.5 text-[#15803D]/70 dark:text-emerald-400/70" />
                </div>
                <div className="text-sm font-bold text-[#063724] dark:text-white">
                  Single-Device Phone Pairing
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Enter your phone number with country code and tap{' '}
                  <strong>Get 8-Digit Pairing Code</strong>. Copy it right into WhatsApp on the same
                  phone.
                </p>
              </div>
            ) : status === 'awaiting_qr' && qrDataUrl ? (
              <div className="text-center space-y-3">
                <div className="p-2.5 bg-white rounded-2xl shadow-lg border border-emerald-200 inline-block">
                  <img
                    src={qrDataUrl}
                    alt="WhatsApp Pairing QR Code"
                    className="w-48 h-48 rounded-lg"
                  />
                </div>
                <div className="text-xs space-y-1">
                  <div className="font-semibold text-[#063724] dark:text-white">
                    Expires in{' '}
                    <span className="text-[#15803D] dark:text-emerald-400 font-mono tabular-nums font-bold">
                      {formatTimer(secondsRemaining)}
                    </span>
                  </div>
                  <p className="text-zinc-500 dark:text-zinc-400 max-w-xs">
                    WhatsApp &gt; Linked Devices &gt; Link a Device
                  </p>
                </div>
              </div>
            ) : (
              <div className="text-center space-y-2.5 text-zinc-500 dark:text-zinc-400">
                <div className="w-16 h-16 rounded-2xl mx-auto bg-white/85 dark:bg-zinc-900/70 border border-emerald-200/70 dark:border-emerald-900/60 flex items-center justify-center shadow-xs">
                  <QrCode className="w-9 h-9 stroke-1.5 text-[#15803D]/60 dark:text-emerald-400/50" />
                </div>
                <div className="text-sm font-bold text-[#063724] dark:text-white">
                  No Active QR Session
                </div>
                <p className="text-xs max-w-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Click &quot;Generate Pairing QR&quot; to link from a second phone, or switch to{' '}
                  <strong>Phone Code (1 Device)</strong> above.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

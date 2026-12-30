import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cpu,
  Eye,
  MessageSquare,
  Sparkles,
} from 'lucide-react';

export interface ModelCatalogItem {
  id: string;
  label: string;
  description: string;
  badge?: string;
  multimodal?: boolean;
  default?: boolean;
}

export interface ProviderStatusInfo {
  type?: string;
  model: string;
  visionModel?: string;
  baseUrl: string;
  hasKey: boolean;
  hasGeminiKey?: boolean;
  hasGroqKey?: boolean;
  availableModels?: {
    gemini: ModelCatalogItem[];
    groq: ModelCatalogItem[];
  };
}

interface AIProviderCardProps {
  provider: ProviderStatusInfo;
  limits: {
    rateLimitPerContact: number;
    globalRateLimit: number;
    cooldownSeconds: number;
    maxStreak: number;
  };
  onProviderUpdated?: () => Promise<void> | void;
}

const FALLBACK_GEMINI_MODELS: ModelCatalogItem[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    description: 'Fast, lightweight general reply model with image comprehension.',
    badge: 'Default',
    multimodal: true,
    default: true,
  },
  {
    id: 'gemini-helium',
    label: 'Gemini Helium (4 Flash)',
    description: 'Balanced next-gen flash model for richer replies and multimodal context.',
    badge: 'Balanced',
    multimodal: true,
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'High-capability general reasoning for detailed technical chats.',
    badge: 'Powerful',
    multimodal: true,
  },
];

export function AIProviderCard({
  provider,
  limits,
  onProviderUpdated,
}: AIProviderCardProps) {
  const isGemini = (provider.type || 'gemini') === 'gemini';
  const geminiModels = provider.availableModels?.gemini?.length
    ? provider.availableModels.gemini
    : FALLBACK_GEMINI_MODELS;

  const [isUpdating, setIsUpdating] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Optional key input strictly for Groq / OpenAI-compatible provider (never shown for Gemini)
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [isSavingKey, setIsSavingKey] = useState(false);
  const [keySuccess, setKeySuccess] = useState<string | null>(null);

  const activeGeminiModel =
    geminiModels.find((m) => m.id === provider.model) || geminiModels[0];

  const switchProviderAndModel = async (
    nextType: 'gemini' | 'groq',
    nextModel?: string,
    nextVisionModel?: string
  ) => {
    setIsUpdating(true);
    setFeedback(null);
    if (nextType === 'gemini') {
      setShowKeyInput(false);
    }

    try {
      const res = await fetch('/api/config/ai-provider', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: nextType,
          model: nextModel,
          visionModel: nextVisionModel,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          kind: 'error',
          text: data.error || 'Could not update AI reply provider.',
        });
        return;
      }

      const label =
        nextType === 'gemini'
          ? geminiModels.find((m) => m.id === data.provider?.model)?.label || data.provider?.model
          : `Groq (${data.provider?.model || 'openai/gpt-oss-120b'})`;

      setFeedback({
        kind: 'success',
        text: `Switched to ${label}.`,
      });

      if (onProviderUpdated) {
        await onProviderUpdated();
      }
      setTimeout(() => setFeedback(null), 3000);
    } catch {
      setFeedback({
        kind: 'error',
        text: 'Network error while updating AI provider.',
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSaveKey = async () => {
    if (!keyInput.trim()) return;
    setIsSavingKey(true);
    setKeySuccess(null);
    try {
      const res = await fetch('/api/config/ai-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: keyInput.trim() }),
      });
      if (res.ok) {
        setKeySuccess('Groq API key updated and saved.');
        setKeyInput('');
        if (onProviderUpdated) {
          await onProviderUpdated();
        }
        setTimeout(() => {
          setShowKeyInput(false);
          setKeySuccess(null);
        }, 2000);
      }
    } finally {
      setIsSavingKey(false);
    }
  };

  const hasGroqKey = provider.hasGroqKey ?? (!isGemini && provider.hasKey);
  const hasGeminiReady = provider.hasGeminiKey ?? (isGemini ? provider.hasKey : true);

  return (
    <div className="glow-outline rounded-3xl p-5 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-emerald-950/10 dark:border-emerald-900/40">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-100 via-white to-emerald-50 dark:from-emerald-900/70 dark:via-[#11241a] dark:to-emerald-950 border border-emerald-200/90 dark:border-emerald-700/60 shadow-[0_6px_14px_-8px_rgba(21,128,61,0.45)] flex items-center justify-center text-[#15803D] dark:text-emerald-300 shrink-0">
            {isGemini ? <Sparkles className="w-5 h-5" /> : <Cpu className="w-5 h-5" />}
          </div>
          <div>
            <h2 className="text-base font-bold text-[#063724] dark:text-white">
              Reply Provider:{' '}
              <span className="font-serif-accent shimmer-text-emerald">
                {isGemini ? 'Google AI Studio Gemini' : 'Groq LPU'}
              </span>
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              {isGemini
                ? 'Ready to use with no API key setup needed. Switch Gemini models anytime.'
                : 'OpenAI-compatible fast routing for text and vision queries.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 text-xs">
          {isGemini ? (
            hasGeminiReady ? (
              <span className="flex items-center gap-1 font-semibold text-[#15803D] dark:text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Ready · No key needed
              </span>
            ) : (
              <span className="flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                <AlertCircle className="w-3.5 h-3.5" />
                Unavailable
              </span>
            )
          ) : (
            <>
              {hasGroqKey ? (
                <span className="flex items-center gap-1 font-semibold text-[#15803D] dark:text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Key Active
                </span>
              ) : (
                <span className="flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Key Not Set
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowKeyInput(!showKeyInput)}
                className="btn-3d-outline px-3 py-1.5 rounded-xl font-bold cursor-pointer"
              >
                {showKeyInput ? 'Close' : 'Update Key'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Provider Switcher */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          disabled={isUpdating}
          onClick={() => {
            if (!isGemini) {
              void switchProviderAndModel('gemini', activeGeminiModel.id, activeGeminiModel.id);
            }
          }}
          className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer disabled:opacity-60 flex items-center justify-between gap-3 ${
            isGemini
              ? 'bg-gradient-to-br from-emerald-50 via-white to-emerald-50/40 dark:from-emerald-950/75 dark:via-[#0F1E16] dark:to-[#0B1410] border-[#15803D]/70 dark:border-emerald-500/70 shadow-[0_8px_20px_-12px_rgba(21,128,61,0.45)]'
              : 'bg-white/70 dark:bg-[#0B120E] border-zinc-200 dark:border-emerald-900/45 hover:border-emerald-300 dark:hover:border-emerald-700'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                isGemini
                  ? 'bg-[#15803D] text-white'
                  : 'bg-zinc-100 dark:bg-emerald-950/50 text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#063724] dark:text-white truncate">
                Google AI Studio Gemini
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                Built-in · No key needed
              </div>
            </div>
          </div>
          {isGemini && (
            <Check className="w-4 h-4 text-[#15803D] dark:text-emerald-400 shrink-0" />
          )}
        </button>

        <button
          type="button"
          disabled={isUpdating}
          onClick={() => {
            if (isGemini) {
              void switchProviderAndModel('groq', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b');
            }
          }}
          className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer disabled:opacity-60 flex items-center justify-between gap-3 ${
            !isGemini
              ? 'bg-gradient-to-br from-emerald-50 via-white to-emerald-50/40 dark:from-emerald-950/75 dark:via-[#0F1E16] dark:to-[#0B1410] border-[#15803D]/70 dark:border-emerald-500/70 shadow-[0_8px_20px_-12px_rgba(21,128,61,0.45)]'
              : 'bg-white/70 dark:bg-[#0B120E] border-zinc-200 dark:border-emerald-900/45 hover:border-emerald-300 dark:hover:border-emerald-700'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                !isGemini
                  ? 'bg-[#15803D] text-white'
                  : 'bg-zinc-100 dark:bg-emerald-950/50 text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Cpu className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#063724] dark:text-white truncate">
                Groq LPU / OpenAI
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                Custom API key endpoint
              </div>
            </div>
          </div>
          {!isGemini && (
            <Check className="w-4 h-4 text-[#15803D] dark:text-emerald-400 shrink-0" />
          )}
        </button>
      </div>

      {/* Inline Feedback */}
      {feedback && (
        <div
          className={`text-xs font-semibold px-3.5 py-2 rounded-xl border ${
            feedback.kind === 'success'
              ? 'bg-emerald-50/80 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-[#15803D] dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Optional Groq Key Editor (strictly hidden on Gemini) */}
      {!isGemini && showKeyInput && (
        <div className="p-4 rounded-2xl bg-emerald-50/50 dark:bg-[#0B120E] border border-emerald-200/80 dark:border-emerald-900/50 space-y-2.5 text-xs">
          <div className="font-semibold text-[#063724] dark:text-emerald-200">
            Set Groq API Key
          </div>
          <div className="flex items-center gap-2.5">
            <input
              type="password"
              placeholder="gsk_..."
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-[#111915] border border-zinc-300 dark:border-emerald-900/60 text-[#0B1712] dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 font-mono"
            />
            <button
              type="button"
              onClick={handleSaveKey}
              disabled={isSavingKey || !keyInput.trim()}
              className="btn-3d-green-sm px-4 py-2 disabled:opacity-50 rounded-xl font-bold cursor-pointer"
            >
              <span className="relative z-10">{isSavingKey ? 'Saving...' : 'Save Key'}</span>
            </button>
          </div>
          {keySuccess && (
            <div className="text-[#15803D] dark:text-emerald-400 text-[11px] font-semibold">
              {keySuccess}
            </div>
          )}
        </div>
      )}

      {/* Main Configuration Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        {/* Left: Gemini Model Picker OR Groq Routing Details */}
        {isGemini ? (
          <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50/55 via-white to-white dark:from-[#0E1A14] dark:via-[#111915] dark:to-[#0C1410] border border-emerald-200/70 dark:border-emerald-900/50 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#063724] dark:text-emerald-300 text-[11px]">
                Gemini Model Picker
              </span>
              <span className="font-mono text-[10px] text-[#15803D] dark:text-emerald-400">
                Changeable anytime
              </span>
            </div>

            <label className="block space-y-1">
              <span className="sr-only">Select Gemini Model</span>
              <select
                value={activeGeminiModel.id}
                disabled={isUpdating}
                onChange={(e) => {
                  const chosen = e.target.value;
                  void switchProviderAndModel('gemini', chosen, chosen);
                }}
                className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-emerald-300/80 dark:border-emerald-800/70 text-[#063724] dark:text-white font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/40 cursor-pointer disabled:opacity-60"
              >
                {geminiModels.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.label} ({model.id})
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-2">
              {geminiModels.map((model) => {
                const selected = activeGeminiModel.id === model.id;
                return (
                  <button
                    key={model.id}
                    type="button"
                    disabled={isUpdating}
                    onClick={() => {
                      if (!selected) {
                        void switchProviderAndModel('gemini', model.id, model.id);
                      }
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer disabled:opacity-60 flex items-start justify-between gap-2.5 ${
                      selected
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/65 border-[#15803D]/60 dark:border-emerald-500/70'
                        : 'bg-white dark:bg-[#0B120E] border-emerald-950/10 dark:border-emerald-900/45 hover:border-emerald-300 dark:hover:border-emerald-700'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-[#063724] dark:text-white">
                          {model.label}
                        </span>
                        {model.badge && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100/90 dark:bg-emerald-900/60 text-[#15803D] dark:text-emerald-300">
                            {model.badge}
                          </span>
                        )}
                      </div>
                      <div className="text-[10.5px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {model.description}
                      </div>
                    </div>
                    <span
                      className={`w-4 h-4 rounded-full border shrink-0 mt-0.5 flex items-center justify-center ${
                        selected
                          ? 'bg-[#15803D] border-[#15803D] text-white'
                          : 'border-zinc-300 dark:border-emerald-800'
                      }`}
                    >
                      {selected && <Check className="w-2.5 h-2.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50/55 via-white to-white dark:from-[#0E1A14] dark:via-[#111915] dark:to-[#0C1410] border border-emerald-200/70 dark:border-emerald-900/50 space-y-3">
            <div className="font-bold text-[#063724] dark:text-emerald-300 text-[11px] flex items-center justify-between">
              <span>Dynamic Model Routing</span>
              <span className="font-mono text-[#15803D] dark:text-emerald-400">Auto-Switched</span>
            </div>

            <div className="glow-card-hover p-3 rounded-xl bg-white dark:bg-[#0B120E] border border-emerald-200/70 dark:border-emerald-900/50 flex items-start gap-2.5">
              <MessageSquare className="w-4 h-4 text-[#15803D] dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Non-Vision Text Queries
                </div>
                <div className="font-mono text-xs font-bold text-[#063724] dark:text-white truncate">
                  {provider.model}
                </div>
              </div>
            </div>

            <div className="glow-card-hover p-3 rounded-xl bg-white dark:bg-[#0B120E] border border-emerald-200/70 dark:border-emerald-900/50 flex items-start gap-2.5">
              <Eye className="w-4 h-4 text-[#15803D] dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Vision &amp; Image Attachments
                </div>
                <div className="font-mono text-xs font-bold text-[#063724] dark:text-white truncate">
                  {provider.visionModel || 'qwen/qwen3.8-27b'}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1 text-zinc-500 text-[11px]">
              <span>Provider Endpoint</span>
              <span
                className="font-mono text-[#063724] dark:text-emerald-300 truncate max-w-[200px]"
                title={provider.baseUrl}
              >
                {provider.baseUrl}
              </span>
            </div>
          </div>
        )}

        {/* Right: Safety & Rate Controls */}
        <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50/55 via-white to-white dark:from-[#0E1A14] dark:via-[#111915] dark:to-[#0C1410] border border-emerald-200/70 dark:border-emerald-900/50 space-y-3 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="font-bold text-[#063724] dark:text-emerald-300 text-[11px]">
              Safety &amp; Rate Controls
            </div>
            <div className="divide-y divide-emerald-950/8 dark:divide-emerald-900/40">
              <div className="py-2 flex items-center justify-between">
                <span className="text-zinc-600 dark:text-zinc-400">Active Model</span>
                <span className="font-mono font-semibold text-[#063724] dark:text-emerald-300 truncate max-w-[170px]">
                  {isGemini ? activeGeminiModel.id : provider.model}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-zinc-600 dark:text-zinc-400">Contact Cooldown</span>
                <span className="font-mono tabular-nums font-semibold text-[#063724] dark:text-white">
                  {limits.cooldownSeconds}s
                </span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-zinc-600 dark:text-zinc-400">Max Reply Streak</span>
                <span className="font-mono tabular-nums font-semibold text-[#063724] dark:text-white">
                  {limits.maxStreak} replies
                </span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-zinc-600 dark:text-zinc-400">Rate Limit</span>
                <span className="font-mono tabular-nums font-semibold text-[#063724] dark:text-white">
                  {limits.rateLimitPerContact}/m · {limits.globalRateLimit}/m global
                </span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-emerald-950/8 dark:border-emerald-900/40 text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
            {isGemini ? (
              <>
                <span className="font-semibold text-[#063724] dark:text-emerald-300">
                  Built-In Gemini Access:
                </span>{' '}
                Replies run directly through Google AI Studio on the server using the model you
                pick above—both text chats and WhatsApp image attachments are supported.
              </>
            ) : (
              <>
                <span className="font-semibold text-[#063724] dark:text-emerald-300">
                  Key Management:
                </span>{' '}
                Optional Groq keys stay on the server side and can be updated anytime, or switch
                back to Google AI Studio Gemini with no key required.
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

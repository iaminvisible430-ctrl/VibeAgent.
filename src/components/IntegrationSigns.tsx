import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';

export interface IntegrationItem {
  id: string;
  name: string;
  role: string;
  detail: string;
  icon: React.ReactNode;
}

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

export const VIBEAGENT_INTEGRATIONS: IntegrationItem[] = [
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    role: 'Personal Account',
    detail: 'Links straight to your personal WhatsApp account via QR code—no Business API approval.',
    icon: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20.5 11.8a8.5 8.5 0 0 1-12.6 7.5L3.5 20.5l1.2-4.2A8.5 8.5 0 1 1 20.5 11.8Z" />
        <path d="M9.4 9.1c.2-.4.5-.5.8-.5h.5c.2 0 .4.2.5.4l.6 1.4c.1.2 0 .5-.1.6l-.4.4c-.1.1-.2.3-.1.5.4.8 1.1 1.5 1.9 1.9.2.1.4 0 .5-.1l.4-.4c.2-.2.4-.2.6-.1l1.4.6c.2.1.4.3.4.5v.5c0 .3-.2.6-.5.8-.6.3-1.4.4-2.2.1-1.9-.7-3.6-2.3-4.3-4.3-.3-.8-.2-1.6.1-2.3Z" />
      </svg>
    ),
  },
  {
    id: 'baileys',
    name: 'Baileys',
    role: 'WebSocket Core',
    detail: 'Headless @whiskeysockets/baileys multi-device session with local multi-file auth & reconnect backoff.',
    icon: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="6" cy="12" r="2.2" />
        <circle cx="18" cy="7" r="2.2" />
        <circle cx="18" cy="17" r="2.2" />
        <path d="M8.1 11.2 15.9 7.8M8.1 12.8l7.8 3.4" />
      </svg>
    ),
  },
  {
    id: 'groq',
    name: 'Groq',
    role: 'Fast Inference',
    detail: 'Sub-second OpenAI-compatible inference endpoint for natural persona replies and low-latency chat.',
    icon: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M13 3 5.5 13h5.2L9.8 21 18.5 10.5h-5.2L13 3Z" />
      </svg>
    ),
  },
  {
    id: 'qwen',
    name: 'Qwen Vision',
    role: 'Image Q&A',
    detail: 'qwen/qwen3.8-27b decodes encrypted WhatsApp photos from memory buffers for accurate visual answers.',
    icon: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
        <circle cx="12" cy="12" r="2.7" />
      </svg>
    ),
  },
  {
    id: 'gemini',
    name: 'Gemini API',
    role: 'Model Support',
    detail: 'Plug in your GEMINI_API_KEY alongside Groq or custom compatible endpoints with zero code changes.',
    icon: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3c.5 5 4 8.5 9 9-5 .5-8.5 4-9 9-.5-5-4-8.5-9-9 5-.5 8.5-4 9-9Z" />
      </svg>
    ),
  },
  {
    id: 'openai-api',
    name: 'OpenAI API',
    role: 'Any Provider',
    detail: 'Works with openai/gpt-oss-120b and any self-hosted Ollama, OpenRouter, or vLLM compatible URL.',
    icon: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3.2 19.6 7.6v8.8L12 20.8 4.4 16.4V7.6L12 3.2Z" />
        <circle cx="12" cy="12" r="3.1" />
      </svg>
    ),
  },
  {
    id: 'nodejs',
    name: 'Node.js',
    role: 'Express Server',
    detail: 'Local Express runtime serving the control console, encrypted session state, and Emergency Stop.',
    icon: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Z" />
        <path d="M9.5 14.5v-5l5 5v-5" />
      </svg>
    ),
  },
  {
    id: 'typescript',
    name: 'TypeScript',
    role: 'Typed Guardrails',
    detail: 'Strict types across contact policies, YAML persona configs, redaction logs, and message queues.',
    icon: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
        <path d="M7.5 10.5h4.5M9.75 10.5v5.5M16.5 10.8c-.4-.3-.9-.5-1.4-.5-.9 0-1.6.4-1.6 1.2 0 .9.8 1.2 1.7 1.5.9.3 1.6.6 1.6 1.5 0 .9-.8 1.5-1.9 1.5-.7 0-1.3-.2-1.8-.6" />
      </svg>
    ),
  },
];

export function IntegrationSignsStrip() {
  const [selectedId, setSelectedId] = useState<string>('baileys');
  const selected =
    VIBEAGENT_INTEGRATIONS.find((item) => item.id === selectedId) || VIBEAGENT_INTEGRATIONS[1];

  return (
    <section
      aria-label="Core stack and integrations"
      className="relative z-10 max-w-7xl mx-auto px-6 -mt-8 pb-6"
    >
      <div className="glow-outline surface-shine rounded-2xl p-5 sm:p-6">
        <div className="relative z-10 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#063724] dark:text-emerald-300 tracking-wide">
              Powered by Open Integrations &amp; Multi-Model Routing
            </span>
            <span className="text-zinc-500 dark:text-zinc-400">
              Select any sign to inspect its role
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            {VIBEAGENT_INTEGRATIONS.map((item) => {
              const isSelected = item.id === selectedId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  onMouseEnter={() => setSelectedId(item.id)}
                  className={`group relative flex flex-col items-center justify-center gap-1.5 px-2.5 py-3 rounded-xl border text-center transition-all duration-200 cursor-pointer ${
                    isSelected
                      ? 'border-emerald-500/80 dark:border-emerald-400/80 bg-gradient-to-b from-emerald-50 via-white to-emerald-50/70 dark:from-emerald-950/80 dark:via-[#12241b] dark:to-emerald-950/60 shadow-[0_6px_20px_-8px_rgba(22,163,74,0.45)] text-[#063724] dark:text-white'
                      : 'border-zinc-200/80 dark:border-zinc-800/90 bg-zinc-50/60 dark:bg-zinc-900/40 text-zinc-600 dark:text-zinc-400 hover:text-[#063724] dark:hover:text-white hover:border-emerald-300 dark:hover:border-emerald-700'
                  }`}
                >
                  <span
                    className={`transition-colors ${
                      isSelected
                        ? 'text-[#15803D] dark:text-emerald-300'
                        : 'text-zinc-500 dark:text-zinc-400 group-hover:text-[#15803D] dark:group-hover:text-emerald-400'
                    }`}
                  >
                    {item.icon}
                  </span>
                  <span className="text-[11.5px] font-semibold leading-tight whitespace-nowrap">
                    {item.name}
                  </span>
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={selected.id}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              className="pt-3 border-t border-emerald-950/8 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2.5 text-[#063724] dark:text-emerald-100">
                <span className="text-[#15803D] dark:text-emerald-400">{selected.icon}</span>
                <span className="font-semibold">{selected.name}</span>
                <span className="text-zinc-400 dark:text-zinc-600" aria-hidden="true">
                  ·
                </span>
                <span className="text-zinc-600 dark:text-zinc-300">{selected.detail}</span>
              </div>
              <span className="font-mono text-[11px] text-[#15803D] dark:text-emerald-400 font-medium">
                {selected.role}
              </span>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}

export function CompactIntegrationBadges() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3 border-t border-white/15">
      {VIBEAGENT_INTEGRATIONS.slice(0, 6).map((item) => (
        <span
          key={item.id}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-100/85 hover:text-white transition-colors"
        >
          <span className="text-emerald-300 scale-90">{item.icon}</span>
          <span>{item.name}</span>
        </span>
      ))}
    </div>
  );
}

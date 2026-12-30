import React from 'react';
import { Monitor, Smartphone } from 'lucide-react';

export type LayoutMode = 'mobile' | 'desktop';

interface LayoutModeToggleProps {
  mode: LayoutMode;
  onChange: (mode: LayoutMode) => void;
  compact?: boolean;
}

export function LayoutModeToggle({ mode, onChange, compact = false }: LayoutModeToggleProps) {
  return (
    <div
      className={`inline-flex items-center rounded-xl bg-emerald-50/80 dark:bg-[#0B120E] border border-emerald-950/12 dark:border-emerald-800/60 p-0.5 shrink-0 ${
        compact ? 'gap-0.5' : 'gap-1'
      }`}
      role="group"
      aria-label="Preview layout mode"
    >
      <button
        type="button"
        onClick={() => onChange('mobile')}
        aria-pressed={mode === 'mobile'}
        title="Switch to Mobile layout"
        className={`inline-flex items-center gap-1 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        } ${
          mode === 'mobile'
            ? 'btn-3d-green-sm !shadow-none !translate-y-0 !border-emerald-600'
            : 'text-zinc-600 dark:text-zinc-400 hover:text-[#063724] dark:hover:text-emerald-200'
        }`}
      >
        <Smartphone className="w-3.5 h-3.5 relative z-10 shrink-0" />
        <span className="relative z-10">Mobile</span>
      </button>
      <button
        type="button"
        onClick={() => onChange('desktop')}
        aria-pressed={mode === 'desktop'}
        title="Switch to Desktop layout"
        className={`inline-flex items-center gap-1 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        } ${
          mode === 'desktop'
            ? 'btn-3d-green-sm !shadow-none !translate-y-0 !border-emerald-600'
            : 'text-zinc-600 dark:text-zinc-400 hover:text-[#063724] dark:hover:text-emerald-200'
        }`}
      >
        <Monitor className="w-3.5 h-3.5 relative z-10 shrink-0" />
        <span className="relative z-10">Desktop</span>
      </button>
    </div>
  );
}

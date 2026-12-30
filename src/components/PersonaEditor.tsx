import React, { useState, useEffect } from 'react';
import {
  FileCode,
  CheckCircle2,
  AlertTriangle,
  Save,
  RotateCcw,
  Shield,
  Sliders,
  Sparkles,
} from 'lucide-react';

interface PersonaEditorProps {
  onSaveSuccess?: () => void;
}

export function PersonaEditor({ onSaveSuccess }: PersonaEditorProps) {
  const [yamlText, setYamlText] = useState<string>('');
  const [parsedPersona, setParsedPersona] = useState<any>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'editor' | 'overview' | 'boundaries'>('editor');

  const fetchPersona = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/persona');
      if (res.ok) {
        const data = await res.json();
        setYamlText(data.yaml);
        setParsedPersona(data.parsed);
        setValidationErrors([]);
      }
    } catch (e: any) {
      setValidationErrors([`Failed to load persona: ${e.message}`]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchPersona();
  }, []);

  const handleSave = async () => {
    setIsSaving(true);
    setSaveMessage(null);
    setValidationErrors([]);

    try {
      const res = await fetch('/api/persona', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ yaml: yamlText }),
      });

      const data = await res.json();
      if (!res.ok) {
        setValidationErrors(data.errors || [data.error || 'Validation failed']);
      } else {
        setParsedPersona(data.parsed);
        setSaveMessage('Persona configuration successfully validated and saved to disk.');
        if (onSaveSuccess) onSaveSuccess();
        setTimeout(() => setSaveMessage(null), 4000);
      }
    } catch (err: any) {
      setValidationErrors([err.message || 'Error communicating with server.']);
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="glow-outline rounded-3xl p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
        Loading persona configuration...
      </div>
    );
  }

  return (
    <div className="glow-outline surface-shine rounded-3xl p-6">
      {/* Header and View Tabs */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-emerald-950/10 dark:border-emerald-900/40">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-100 via-white to-emerald-50 dark:from-emerald-900/70 dark:via-[#11241a] dark:to-emerald-950 border border-emerald-200/90 dark:border-emerald-700/60 shadow-[0_6px_14px_-8px_rgba(21,128,61,0.45)] flex items-center justify-center text-[#15803D] dark:text-emerald-300 shrink-0">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-zinc-950 dark:text-white">
              Persona &amp;{' '}
              <span className="font-serif-accent shimmer-text-emerald font-normal">
                Boundary
              </span>{' '}
              Configuration
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Governs communication tone, language matching, allowed behavior, and sensitive topic escalation.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-emerald-50/60 dark:bg-[#0B120E] border border-emerald-950/10 dark:border-emerald-900/50 p-1.5 rounded-2xl text-xs">
          <button
            onClick={() => setActiveTab('editor')}
            className={
              activeTab === 'editor'
                ? 'btn-3d-green-sm !px-3 !py-1.5 !text-[11px]'
                : 'px-3 py-1.5 rounded-lg font-semibold text-[11px] text-zinc-600 dark:text-zinc-400 hover:text-[#15803D] dark:hover:text-emerald-300 transition-colors'
            }
          >
            <span className="relative z-10">YAML Editor</span>
          </button>
          <button
            onClick={() => setActiveTab('overview')}
            className={
              activeTab === 'overview'
                ? 'btn-3d-green-sm !px-3 !py-1.5 !text-[11px]'
                : 'px-3 py-1.5 rounded-lg font-semibold text-[11px] text-zinc-600 dark:text-zinc-400 hover:text-[#15803D] dark:hover:text-emerald-300 transition-colors'
            }
          >
            <span className="relative z-10">Overview</span>
          </button>
          <button
            onClick={() => setActiveTab('boundaries')}
            className={
              activeTab === 'boundaries'
                ? 'btn-3d-green-sm !px-3 !py-1.5 !text-[11px]'
                : 'px-3 py-1.5 rounded-lg font-semibold text-[11px] text-zinc-600 dark:text-zinc-400 hover:text-[#15803D] dark:hover:text-emerald-300 transition-colors'
            }
          >
            <span className="relative z-10">Safety Boundaries</span>
          </button>
        </div>
      </div>

      {/* Notifications */}
      {validationErrors.length > 0 && (
        <div className="relative z-10 mt-5 glow-outline-rose p-4 rounded-2xl bg-rose-50/80 dark:bg-rose-950/35 text-xs text-rose-800 dark:text-rose-200">
          <div className="font-bold flex items-center gap-1.5 mb-1">
            <AlertTriangle className="w-4 h-4" />
            Configuration Errors:
          </div>
          <ul className="list-disc list-inside space-y-0.5 ml-1">
            {validationErrors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {saveMessage && (
        <div className="relative z-10 mt-5 p-3.5 rounded-2xl bg-gradient-to-r from-emerald-50 via-white to-emerald-50 dark:from-emerald-950/60 dark:via-[#102117] dark:to-emerald-950/60 border border-emerald-300/80 dark:border-emerald-800/70 text-xs text-[#15803D] dark:text-emerald-300 font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{saveMessage}</span>
        </div>
      )}

      {/* Tab 1: YAML Code Editor */}
      {activeTab === 'editor' && (
        <div className="relative z-10 mt-5 space-y-4">
          <div className="relative rounded-2xl overflow-hidden border border-emerald-900/50 shadow-[0_14px_34px_-18px_rgba(5,46,22,0.55)]">
            <div className="flex items-center justify-between px-4 py-2 bg-[#07120C] border-b border-emerald-900/50 text-[11px] font-mono text-emerald-300/80">
              <span className="flex items-center gap-1.5">
                <FileCode className="w-3.5 h-3.5" />
                config/persona.yml
              </span>
              <span className="text-emerald-500/70">YAML Schema Validated</span>
            </div>
            <textarea
              value={yamlText}
              onChange={(e) => setYamlText(e.target.value)}
              rows={16}
              spellCheck={false}
              className="w-full font-mono text-xs p-4 bg-[#0B120E] text-emerald-50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-emerald-500/40 leading-relaxed resize-y"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              Changes are validated against schema before saving to{' '}
              <code className="text-[#15803D] dark:text-emerald-300 font-mono font-semibold">
                config/persona.yml
              </code>
              .
            </div>
            <div className="flex items-center gap-2.5">
              <button
                onClick={fetchPersona}
                disabled={isSaving}
                className="btn-3d-outline flex items-center gap-1.5 disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="btn-3d-green-sm flex items-center gap-1.5 disabled:opacity-50"
              >
                <span className="relative z-10 flex items-center gap-1.5">
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Validating...' : 'Validate & Save'}</span>
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Overview Card */}
      {activeTab === 'overview' && parsedPersona && (
        <div className="relative z-10 mt-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="glow-card-hover p-5 rounded-2xl bg-emerald-50/35 dark:bg-[#0B120E]/80 border border-emerald-950/10 dark:border-emerald-900/50 space-y-2.5">
            <div className="font-bold text-zinc-900 dark:text-white uppercase tracking-[0.12em] text-[10px]">
              Assistant Identity
            </div>
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">Name:</span>{' '}
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">{parsedPersona.assistant?.name}</span>
            </div>
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">Owner:</span>{' '}
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">{parsedPersona.assistant?.owner_name}</span>
            </div>
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">Description:</span>{' '}
              <span className="text-zinc-700 dark:text-zinc-300">{parsedPersona.assistant?.description}</span>
            </div>
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">Profession:</span>{' '}
              <span className="text-zinc-700 dark:text-zinc-300">{parsedPersona.owner_background?.profession || 'Not specified'}</span>
            </div>
          </div>

          <div className="glow-card-hover p-5 rounded-2xl bg-emerald-50/35 dark:bg-[#0B120E]/80 border border-emerald-950/10 dark:border-emerald-900/50 space-y-2.5">
            <div className="font-bold text-zinc-900 dark:text-white uppercase tracking-[0.12em] text-[10px]">
              Communication Style
            </div>
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">Tone:</span>{' '}
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">{parsedPersona.communication?.tone}</span>
            </div>
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">Formality &amp; Humor:</span>{' '}
              <span className="text-zinc-700 dark:text-zinc-300">
                {parsedPersona.communication?.formality} / {parsedPersona.communication?.humor}
              </span>
            </div>
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">Language Matching:</span>{' '}
              <span className="font-semibold text-[#15803D] dark:text-emerald-400">
                {parsedPersona.communication?.language_matching ? 'Auto-match recipient' : parsedPersona.communication?.preferred_language}
              </span>
            </div>
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">Response Target:</span>{' '}
              <span className="text-zinc-700 dark:text-zinc-300">
                {parsedPersona.communication?.typical_response_length} (Max {parsedPersona.communication?.max_generated_length_words} words)
              </span>
            </div>
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">Transparency Notice:</span>{' '}
              <span className="font-mono text-[#15803D] dark:text-emerald-300">
                {parsedPersona.communication?.include_ai_notice ? parsedPersona.communication?.ai_notice_suffix : 'Disabled'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Boundaries & Sensitive Topics */}
      {activeTab === 'boundaries' && parsedPersona && (
        <div className="relative z-10 mt-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {/* Allowed */}
          <div className="glow-card-hover p-5 rounded-2xl border border-emerald-200/90 dark:border-emerald-800/60 bg-gradient-to-br from-emerald-50/70 via-white to-emerald-50/30 dark:from-emerald-950/35 dark:via-[#0F1B14] dark:to-[#0B120E] space-y-2.5">
            <div className="font-bold text-[#15803D] dark:text-emerald-400 flex items-center gap-1.5 uppercase tracking-[0.12em] text-[10px]">
              <CheckCircle2 className="w-4 h-4" />
              Allowed Behaviors
            </div>
            <ul className="space-y-1.5 text-zinc-700 dark:text-zinc-300 list-disc list-inside leading-relaxed">
              {parsedPersona.boundaries?.allowed?.map((item: string, i: number) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>

          {/* Strictly Disallowed */}
          <div className="p-5 rounded-2xl border border-rose-200/90 dark:border-rose-900/60 bg-gradient-to-br from-rose-50/60 via-white to-rose-50/25 dark:from-rose-950/30 dark:via-[#170f12] dark:to-[#0f0a0c] space-y-2.5">
            <div className="font-bold text-rose-700 dark:text-rose-400 flex items-center gap-1.5 uppercase tracking-[0.12em] text-[10px]">
              <Shield className="w-4 h-4" />
              Strict Negative Boundaries
            </div>
            <ul className="space-y-1.5 text-zinc-800 dark:text-zinc-300 list-disc list-inside leading-relaxed">
              {parsedPersona.boundaries?.disallowed?.map((item: string, i: number) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>

          {/* Sensitive Topics Escalation */}
          <div className="md:col-span-2 p-5 rounded-2xl border border-amber-200/90 dark:border-amber-900/60 bg-gradient-to-br from-amber-50/60 via-white to-amber-50/25 dark:from-amber-950/25 dark:via-[#17140d] dark:to-[#0f0d09] space-y-2.5">
            <div className="font-bold text-amber-800 dark:text-amber-400 flex items-center gap-1.5 uppercase tracking-[0.12em] text-[10px]">
              <AlertTriangle className="w-4 h-4" />
              Sensitive Topics Escalation Keywords
            </div>
            <div className="flex flex-wrap gap-1.5">
              {parsedPersona.sensitive_topics?.escalate_to_owner?.map((kw: string, i: number) => (
                <span
                  key={i}
                  className="px-2.5 py-1 rounded-lg bg-amber-100/90 dark:bg-amber-900/40 border border-amber-300/70 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 font-mono text-[11px] font-semibold"
                >
                  {kw}
                </span>
              ))}
            </div>
            <div className="pt-2 text-zinc-600 dark:text-zinc-400">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">Canned Escalation Reply:</span> &quot;
              {parsedPersona.sensitive_topics?.escalation_reply}&quot;
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

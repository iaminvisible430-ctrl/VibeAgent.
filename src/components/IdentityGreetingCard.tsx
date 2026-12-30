import React, { useState, useEffect } from 'react';
import {
  UserCheck,
  ImageIcon,
  CheckCircle2,
  RefreshCw,
  Maximize2,
  X,
  AlertCircle,
} from 'lucide-react';

interface IdentityImageMeta {
  filename: string;
  relativePath: string;
  sizeBytes: number;
  mimeType?: string;
  url: string;
  dataUrl?: string;
}

interface IdentityGreetingCardProps {
  persona: any;
  onUpdatePersonaField?: (path: string, value: any) => void;
}

export function IdentityGreetingCard({ persona }: IdentityGreetingCardProps) {
  const [images, setImages] = useState<IdentityImageMeta[]>([]);
  const [imageCount, setImageCount] = useState<number>(0);
  const [lastSelected, setLastSelected] = useState<string | null>(null);
  const [previews, setPreviews] = useState<any>(null);
  const [previewTab, setPreviewTab] = useState<'en' | 'bn'>('en');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [cacheBust, setCacheBust] = useState<number>(0);
  const [selectedPreview, setSelectedPreview] = useState<IdentityImageMeta | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchData = async (bust = false) => {
    setIsRefreshing(true);
    try {
      const [imgRes, prevRes] = await Promise.all([
        fetch('/api/identity/images'),
        fetch('/api/greetings/preview'),
      ]);
      if (imgRes.ok) {
        const imgData = await imgRes.json();
        setImages(imgData.images || []);
        setImageCount(imgData.count || 0);
        setLastSelected(imgData.lastSelected || null);
        if (bust) {
          setBrokenImages({});
          setCacheBust(Date.now());
        }
      }
      if (prevRes.ok) {
        const prevData = await prevRes.json();
        setPreviews(prevData);
      }
    } catch {
      // Ignored
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    void fetchData(false);
  }, []);

  const getImageSrc = (img: IdentityImageMeta) => {
    const base = img.url || img.dataUrl || `/api/identity/images/${encodeURIComponent(img.filename)}`;
    if (!cacheBust || base.startsWith('data:')) return base;
    return `${base}${base.includes('?') ? '&' : '?'}t=${cacheBust}`;
  };

  return (
    <div className="glow-outline surface-shine rounded-3xl p-6 space-y-6">
      {/* Header */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-emerald-950/10 dark:border-emerald-900/40">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-100 via-white to-emerald-50 dark:from-emerald-900/70 dark:via-[#11241a] dark:to-emerald-950 border border-emerald-200/90 dark:border-emerald-700/60 shadow-[0_6px_14px_-8px_rgba(21,128,61,0.45)] flex items-center justify-center text-[#15803D] dark:text-emerald-300 shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-zinc-950 dark:text-white">
              Agent Identity &amp;{' '}
              <span className="font-serif-accent shimmer-text-emerald font-normal">
                Multilingual
              </span>{' '}
              Greetings
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Configured around Mahmud Nil&apos;s technical preferences and communication style. Transparent AI disclosure.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-[#15803D] dark:text-emerald-300 bg-gradient-to-r from-emerald-50 via-white to-emerald-50 dark:from-emerald-950/70 dark:via-[#102419] dark:to-emerald-950/70 border border-emerald-200/90 dark:border-emerald-800/70 px-3 py-1.5 rounded-xl shadow-[0_4px_12px_-8px_rgba(21,128,61,0.5)]">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Mahmud&apos;s Agent Active
          </span>
        </div>
      </div>

      {/* Grid Specs */}
      <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        {/* Core Specs */}
        <div className="glow-card-hover p-4 rounded-2xl bg-emerald-50/35 dark:bg-[#0B120E]/80 border border-emerald-950/10 dark:border-emerald-900/50 space-y-2.5">
          <div className="font-bold text-zinc-900 dark:text-white uppercase tracking-[0.12em] text-[10px]">
            Agent Specs
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-zinc-500 dark:text-zinc-400">Agent Name:</span>
            <span className="font-semibold text-zinc-950 dark:text-white font-mono">
              {persona?.assistant?.agent_identity || persona?.name || "Mahmud's AI Agent"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-zinc-500 dark:text-zinc-400">Represented Owner:</span>
            <span className="font-medium text-zinc-800 dark:text-zinc-200">
              {persona?.assistant?.owner_name || persona?.owner || 'Mahmud Nil'}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-zinc-500 dark:text-zinc-400">Organization:</span>
            <span className="font-medium text-zinc-700 dark:text-zinc-300 truncate max-w-[150px]" title="AIRCIMPco">
              AIRCIMPco
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-zinc-500 dark:text-zinc-400">Motto:</span>
            <span className="font-medium text-[#15803D] dark:text-emerald-300 italic text-right">
              &quot;If it doesn&apos;t exist, we build it.&quot;
            </span>
          </div>
        </div>

        {/* Feature Toggles */}
        <div className="glow-card-hover p-4 rounded-2xl bg-emerald-50/35 dark:bg-[#0B120E]/80 border border-emerald-950/10 dark:border-emerald-900/50 space-y-2.5">
          <div className="font-bold text-zinc-900 dark:text-white uppercase tracking-[0.12em] text-[10px]">
            Active Identity Features
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-500 dark:text-zinc-400">Multilingual Greetings:</span>
            <span className="font-semibold text-[#15803D] dark:text-emerald-400">
              EN, BN, AR, FR, ES
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-500 dark:text-zinc-400">Identity Image System:</span>
            <span className="font-semibold text-[#15803D] dark:text-emerald-400">
              Active ({imageCount} images)
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-500 dark:text-zinc-400">Random Selection:</span>
            <span className="font-medium text-zinc-700 dark:text-zinc-300">
              No Consecutive Duplicates
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-500 dark:text-zinc-400">AI Provider Cost:</span>
            <span className="font-semibold text-[#15803D] dark:text-emerald-300 bg-emerald-100/80 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800/70 px-2 py-0.5 rounded-md">
              0 Extra LLM Calls
            </span>
          </div>
        </div>

        {/* Greeting Language Preview */}
        <div className="glow-card-hover p-4 rounded-2xl bg-emerald-50/35 dark:bg-[#0B120E]/80 border border-emerald-950/10 dark:border-emerald-900/50 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold text-zinc-900 dark:text-white uppercase tracking-[0.12em] text-[10px]">
              Greeting Previews
            </div>
            <div className="flex items-center gap-1.5 text-[10px]">
              <button
                type="button"
                onClick={() => setPreviewTab('en')}
                className={
                  previewTab === 'en'
                    ? 'btn-3d-green-sm !px-2.5 !py-1 !text-[10px] cursor-pointer'
                    : 'btn-3d-outline !px-2.5 !py-1 !text-[10px] cursor-pointer'
                }
              >
                <span className="relative z-10">English</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('bn')}
                className={
                  previewTab === 'bn'
                    ? 'btn-3d-green-sm !px-2.5 !py-1 !text-[10px] cursor-pointer'
                    : 'btn-3d-outline !px-2.5 !py-1 !text-[10px] cursor-pointer'
                }
              >
                <span className="relative z-10">বাংলা</span>
              </button>
            </div>
          </div>
          <div className="p-3 bg-white dark:bg-[#0F1B14] border border-emerald-950/10 dark:border-emerald-900/50 rounded-xl text-[11px] text-zinc-700 dark:text-zinc-300 leading-relaxed max-h-[92px] overflow-y-auto shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:shadow-none">
            {previews ? previews[previewTab === 'en' ? 'english' : 'bengali']?.full : 'Loading preview...'}
          </div>
        </div>
      </div>

      {/* Local Identity Images Gallery */}
      <div className="relative z-10">
        <div className="flex items-center justify-between mb-3 gap-2">
          <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
            <span>Local Identity Image Registry ({imageCount} available)</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchData(true)}
            disabled={isRefreshing}
            className="btn-3d-outline !px-3 !py-1.5 !text-[11px] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Refresh Images</span>
          </button>
        </div>

        {images.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {images.map((img) => {
              const failed = Boolean(brokenImages[img.filename]);
              const imgSrc = getImageSrc(img);
              return (
                <button
                  key={img.filename}
                  type="button"
                  onClick={() => setSelectedPreview(img)}
                  className={`group text-left glow-card-hover p-2.5 rounded-2xl border transition-colors cursor-pointer ${
                    lastSelected === img.filename
                      ? 'border-[#15803D] bg-gradient-to-b from-emerald-50 via-white to-emerald-50/70 dark:from-emerald-950/50 dark:via-[#102117] dark:to-emerald-950/40 shadow-[0_8px_20px_-10px_rgba(21,128,61,0.45)]'
                      : 'border-emerald-950/10 dark:border-emerald-900/50 bg-emerald-50/25 dark:bg-[#0B120E]/80'
                  }`}
                >
                  <div className="relative w-full aspect-[4/3] rounded-xl overflow-hidden border border-emerald-950/10 dark:border-emerald-900/50 bg-zinc-100 dark:bg-[#09120E]">
                    {!failed ? (
                      <>
                        <img
                          src={imgSrc}
                          alt={img.filename}
                          loading="lazy"
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [img.filename]: true }))
                          }
                          className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                        />
                        <span className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-black/55 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                          <Maximize2 className="w-3 h-3" />
                        </span>
                      </>
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-1 p-2 text-center text-zinc-500 dark:text-zinc-400">
                        <AlertCircle className="w-4 h-4 text-amber-500" />
                        <span className="text-[10px]">Preview failed</span>
                      </div>
                    )}
                  </div>
                  <div className="text-[10px] font-mono font-semibold text-zinc-800 dark:text-zinc-200 truncate mt-1.5">
                    {img.filename}
                  </div>
                  <div className="text-[9px] text-zinc-500 font-mono flex items-center justify-between">
                    <span>{Math.round(img.sizeBytes / 1024)} KB</span>
                    {img.mimeType && (
                      <span className="uppercase">{img.mimeType.replace('image/', '')}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="p-4 text-center text-xs text-zinc-500 dark:text-zinc-400 bg-emerald-50/30 dark:bg-[#0B120E]/70 border border-dashed border-emerald-950/15 dark:border-emerald-900/60 rounded-2xl">
            No local identity images found in <code className="font-mono text-[#15803D] dark:text-emerald-300">assets/agent/identity-images/</code>. (Text fallback active)
          </div>
        )}
      </div>

      {/* Full-size Image Preview Modal */}
      {selectedPreview && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedPreview(null)}
        >
          <div
            className="relative max-w-3xl w-full rounded-2xl bg-[#0B1510] border border-emerald-700/50 p-3 shadow-2xl space-y-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="min-w-0">
                <div className="text-xs font-mono font-bold text-white truncate">
                  {selectedPreview.filename}
                </div>
                <div className="text-[10px] text-emerald-300/80 font-mono">
                  {Math.round(selectedPreview.sizeBytes / 1024)} KB ·{' '}
                  {(selectedPreview.mimeType || 'image').toUpperCase()}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPreview(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                aria-label="Close preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-hidden rounded-xl bg-black flex items-center justify-center">
              <img
                src={getImageSrc(selectedPreview)}
                alt={selectedPreview.filename}
                className="max-h-[75vh] w-auto max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

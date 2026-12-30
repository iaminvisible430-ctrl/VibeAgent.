import React, { useState, useEffect } from 'react';
import {
  UserCheck,
  ImageIcon,
  CheckCircle2,
  RefreshCw,
  Maximize2,
  X,
  AlertCircle,
  Upload,
  Trash2,
  Globe,
  User,
} from 'lucide-react';
import type { VibeAccount, WhatsAppDirectory } from '../lib/types.ts';

interface IdentityImageMeta {
  filename: string;
  relativePath: string;
  sizeBytes: number;
  mimeType?: string;
  accountId?: string;
  personName?: string;
  personPhone?: string;
  targetJid?: string;
  caption?: string;
  uploadedAt?: number;
  isBuiltIn?: boolean;
  url: string;
  dataUrl?: string;
}

interface IdentityGreetingCardProps {
  persona: any;
  account?: VibeAccount;
  whatsappDirectory?: WhatsAppDirectory;
}

export function IdentityGreetingCard({
  persona,
  account,
  whatsappDirectory,
}: IdentityGreetingCardProps) {
  const [images, setImages] = useState<IdentityImageMeta[]>([]);
  const [imageCount, setImageCount] = useState<number>(0);
  const [lastSelected, setLastSelected] = useState<string | null>(null);
  const [previews, setPreviews] = useState<any>(null);
  const [previewTab, setPreviewTab] = useState<'en' | 'bn'>('en');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [cacheBust, setCacheBust] = useState<number>(0);
  const [selectedPreview, setSelectedPreview] = useState<IdentityImageMeta | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Upload Modal state
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadDataUrl, setUploadDataUrl] = useState('');
  const [uploadFilename, setUploadFilename] = useState('');
  const [personNameInput, setPersonNameInput] = useState(
    account?.ownerDisplayName || persona?.owner || ''
  );
  const [captionInput, setCaptionInput] = useState('');
  const [selectedChatTarget, setSelectedChatTarget] = useState<string>('owner');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [includeBuiltInSamples, setIncludeBuiltInSamples] = useState(false);

  const ownerName = account?.ownerDisplayName || persona?.owner || 'Mahmud Nil';
  const agentIdentity = account?.accountName || persona?.assistant?.agent_identity || persona?.name || "AI Agent";
  const isMahmudOwner = ownerName.toLowerCase().includes('mahmud');

  const fetchData = async (bust = false) => {
    setIsRefreshing(true);
    try {
      const qs = new URLSearchParams();
      if (account?.id) qs.set('accountId', account.id);
      if (ownerName) qs.set('ownerName', ownerName);
      if (includeBuiltInSamples) qs.set('includeBuiltIn', '1');

      const prevQs = new URLSearchParams();
      if (ownerName) prevQs.set('ownerName', ownerName);
      if (agentIdentity) prevQs.set('agentIdentity', agentIdentity);

      const [imgRes, prevRes] = await Promise.all([
        fetch(`/api/identity/images?${qs.toString()}`),
        fetch(`/api/greetings/preview?${prevQs.toString()}`),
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
  }, [account?.id, ownerName, includeBuiltInSamples]);

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Image exceeds 5 MB limit.');
      return;
    }
    setUploadError(null);
    setUploadFilename(file.name);

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadDataUrl) {
      setUploadError('Please select an image file.');
      return;
    }
    if (!personNameInput.trim()) {
      setUploadError('Person or account owner name is required.');
      return;
    }

    setUploading(true);
    setUploadError(null);
    try {
      let targetJid: string | undefined;
      let personPhone: string | undefined;
      let finalPersonName = personNameInput.trim();

      if (selectedChatTarget !== 'owner' && whatsappDirectory) {
        const found = [...whatsappDirectory.groups, ...whatsappDirectory.contacts].find(
          (c) => c.jid === selectedChatTarget
        );
        if (found) {
          targetJid = found.jid;
          personPhone = found.phone;
          finalPersonName = found.name;
        }
      }

      const res = await fetch('/api/identity/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataUrl: uploadDataUrl,
          originalFilename: uploadFilename,
          accountId: account?.id,
          personName: finalPersonName,
          personPhone,
          targetJid,
          caption: captionInput.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to upload identity image.');
      }

      setImages(data.images || images);
      setImageCount((data.images || images).length);
      setIsUploadOpen(false);
      setUploadDataUrl('');
      setUploadFilename('');
      setCaptionInput('');
      setCacheBust(Date.now());
    } catch (err: any) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteUploadedImage = async (filename: string) => {
    if (!window.confirm(`Delete uploaded image "${filename}"?`)) return;
    try {
      const res = await fetch(`/api/identity/images/${encodeURIComponent(filename)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setImages((prev) => prev.filter((img) => img.filename !== filename));
        setImageCount((prev) => Math.max(0, prev - 1));
        if (selectedPreview?.filename === filename) {
          setSelectedPreview(null);
        }
      }
    } catch {
      // Ignored
    }
  };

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
              Configured around {ownerName}&apos;s communication preferences. Transparent AI disclosure.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setIsUploadOpen(true)}
            className="btn-3d-green-sm px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 relative z-10" />
            <span className="relative z-10">Add Photo for Person / Account</span>
          </button>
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
              {agentIdentity}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-zinc-500 dark:text-zinc-400">Represented Owner:</span>
            <span className="font-medium text-zinc-800 dark:text-zinc-200">{ownerName}</span>
          </div>
          {isMahmudOwner && (
            <>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500 dark:text-zinc-400">Organization:</span>
                <span className="font-medium text-zinc-700 dark:text-zinc-300">AIRCIMPco</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500 dark:text-zinc-400">Motto:</span>
                <span className="font-medium text-[#15803D] dark:text-emerald-300 italic text-right">
                  &quot;If it doesn&apos;t exist, we build it.&quot;
                </span>
              </div>
            </>
          )}
        </div>

        {/* Feature Toggles */}
        <div className="glow-card-hover p-4 rounded-2xl bg-emerald-50/35 dark:bg-[#0B120E]/80 border border-emerald-950/10 dark:border-emerald-900/50 space-y-2.5">
          <div className="font-bold text-zinc-900 dark:text-white uppercase tracking-[0.12em] text-[10px]">
            Active Identity Features
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-500 dark:text-zinc-400">Multilingual Greetings:</span>
            <span className="font-semibold text-[#15803D] dark:text-emerald-400">
              EN, BN, AR, FR, ES, DE
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-500 dark:text-zinc-400">Identity Image System:</span>
            <span className="font-semibold text-[#15803D] dark:text-emerald-400">
              Active ({imageCount} available)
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
      <div className="relative z-10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
            <span>Identity Images for {ownerName} ({imageCount} available)</span>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300 cursor-pointer text-[11px]">
              <input
                type="checkbox"
                checked={includeBuiltInSamples}
                onChange={(e) => setIncludeBuiltInSamples(e.target.checked)}
                className="rounded border-zinc-300 text-[#15803D] focus:ring-emerald-500"
              />
              <span>Show Starter Samples</span>
            </label>
            <button
              type="button"
              onClick={() => void fetchData(true)}
              disabled={isRefreshing}
              className="btn-3d-outline !px-3 !py-1.5 !text-[11px] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {images.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {images.map((img) => {
              const failed = Boolean(brokenImages[img.filename]);
              const imgSrc = getImageSrc(img);
              return (
                <div
                  key={img.filename}
                  className={`group relative text-left glow-card-hover p-2.5 rounded-2xl border transition-colors ${
                    lastSelected === img.filename
                      ? 'border-[#15803D] bg-gradient-to-b from-emerald-50 via-white to-emerald-50/70 dark:from-emerald-950/50 dark:via-[#102117] dark:to-emerald-950/40 shadow-[0_8px_20px_-10px_rgba(21,128,61,0.45)]'
                      : 'border-emerald-950/10 dark:border-emerald-900/50 bg-emerald-50/25 dark:bg-[#0B120E]/80'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedPreview(img)}
                    className="w-full text-left cursor-pointer"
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
                    <div className="text-[11px] font-bold text-zinc-900 dark:text-zinc-100 truncate mt-1.5">
                      {img.personName || ownerName}
                    </div>
                    <div className="text-[9px] text-zinc-500 dark:text-zinc-400 font-mono flex items-center justify-between mt-0.5">
                      <span className="truncate max-w-[110px]">{img.caption || img.filename}</span>
                      <span className="shrink-0">{Math.round(img.sizeBytes / 1024)} KB</span>
                    </div>
                  </button>

                  {!img.isBuiltIn && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteUploadedImage(img.filename)}
                      className="absolute top-4 right-4 p-1.5 rounded-lg bg-rose-600/90 text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shadow-md"
                      title="Delete uploaded image"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-6 text-center text-xs text-zinc-500 dark:text-zinc-400 bg-emerald-50/30 dark:bg-[#0B120E]/70 border border-dashed border-emerald-950/15 dark:border-emerald-900/60 rounded-2xl space-y-2">
            <p>No custom identity photos added yet for {ownerName}.</p>
            <button
              type="button"
              onClick={() => setIsUploadOpen(true)}
              className="btn-3d-green-sm px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3 h-3 relative z-10" />
              <span className="relative z-10">Upload First Identity Photo</span>
            </button>
          </div>
        )}
      </div>

      {/* Upload Modal */}
      {isUploadOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsUploadOpen(false)}
        >
          <div
            className="relative max-w-lg w-full rounded-3xl bg-white dark:bg-[#0B1510] border border-emerald-950/15 dark:border-emerald-700/60 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-emerald-900/50">
              <h3 className="text-base font-bold text-[#063724] dark:text-white flex items-center gap-2">
                <Upload className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
                <span>Upload Identity Photo for Person / Account</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsUploadOpen(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="space-y-4 text-xs">
              {uploadError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                  {uploadError}
                </div>
              )}

              <label className="block space-y-1">
                <span className="font-bold text-zinc-700 dark:text-zinc-300">Select Image File (PNG, JPEG, WEBP, GIF · Max 5MB) *</span>
                <input
                  required
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleFileSelected}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60 file:mr-4 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-100 file:text-emerald-800 dark:file:bg-emerald-950 dark:file:text-emerald-300 cursor-pointer"
                />
              </label>

              {uploadDataUrl && (
                <div className="relative w-full h-36 rounded-xl overflow-hidden border border-emerald-950/15 dark:border-emerald-900/60 bg-black flex items-center justify-center">
                  <img src={uploadDataUrl} alt="Preview" className="max-h-full w-auto object-contain" />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-bold text-zinc-700 dark:text-zinc-300">Person Name *</span>
                  <input
                    required
                    type="text"
                    maxLength={80}
                    value={personNameInput}
                    onChange={(e) => setPersonNameInput(e.target.value)}
                    placeholder="e.g. Mahmud Nil or Contact Name"
                    className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-bold text-zinc-700 dark:text-zinc-300">Assign To WhatsApp Contact/Group</span>
                  <select
                    value={selectedChatTarget}
                    onChange={(e) => {
                      setSelectedChatTarget(e.target.value);
                      if (e.target.value !== 'owner') {
                        const found = [
                          ...(whatsappDirectory?.groups || []),
                          ...(whatsappDirectory?.contacts || []),
                        ].find((c) => c.jid === e.target.value);
                        if (found) setPersonNameInput(found.name);
                      }
                    }}
                    className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
                  >
                    <option value="owner">General Account Owner ({ownerName})</option>
                    {whatsappDirectory && (
                      <>
                        {whatsappDirectory.groups.length > 0 && (
                          <optgroup label="WhatsApp Groups">
                            {whatsappDirectory.groups.map((g) => (
                              <option key={g.jid} value={g.jid}>
                                Group: {g.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {whatsappDirectory.contacts.length > 0 && (
                          <optgroup label="WhatsApp Contacts">
                            {whatsappDirectory.contacts.map((c) => (
                              <option key={c.jid} value={c.jid}>
                                Contact: {c.name} ({c.phone})
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </>
                    )}
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-bold text-zinc-700 dark:text-zinc-300">Caption / Note (Optional)</span>
                <input
                  type="text"
                  maxLength={180}
                  value={captionInput}
                  onChange={(e) => setCaptionInput(e.target.value)}
                  placeholder="e.g. Official headshot for identity disclosures"
                  className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#0A140F] border border-zinc-300 dark:border-emerald-900/60"
                />
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsUploadOpen(false)}
                  className="px-4 py-2 rounded-xl font-semibold text-zinc-500 hover:text-zinc-800 dark:hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading || !uploadDataUrl}
                  className="btn-3d-green-sm px-5 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5 relative z-10" />
                  <span className="relative z-10">{uploading ? 'Uploading...' : 'Save & Assign Photo'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Full-size Image Preview Modal */}
      {selectedPreview && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedPreview(null)}
        >
          <div
            className="relative max-w-3xl w-full rounded-2xl bg-[#0B1510] border border-emerald-700/50 p-4 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {selectedPreview.personName || ownerName} ({selectedPreview.filename})
                </div>
                <div className="text-[10px] text-emerald-300/80 font-mono">
                  {Math.round(selectedPreview.sizeBytes / 1024)} KB ·{' '}
                  {(selectedPreview.mimeType || 'image').toUpperCase()}
                  {selectedPreview.caption ? ` · ${selectedPreview.caption}` : ''}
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

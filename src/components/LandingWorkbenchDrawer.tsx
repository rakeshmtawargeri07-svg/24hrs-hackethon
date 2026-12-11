import {
  Activity,
  ArrowLeftRight,
  ArrowRight,
  AudioWaveform,
  Check,
  Columns2,
  Copy,
  FileCheck2,
  FileText,
  Film,
  Fingerprint,
  Image as ImageIcon,
  Layers,
  LogIn,
  LogOut,
  RotateCcw,
  ScanSearch,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { analyzeTextStylometry } from '../services/signal/stylometry';
import type { AuthModalMode } from './AuthModal';

export type WorkbenchTab = 'precheck' | 'text' | 'compare' | 'product';

export interface PrecheckInfo {
  filename: string;
  sizeLabel: string;
  mime: string;
  sha256: string;
  kind: 'image' | 'audio' | 'text' | 'other';
  dimensions?: string;
  durationSec?: number;
  waveformPeaks?: number[];
  previewUrl?: string;
  extractedPreview?: string;
}

const SAMPLE_AI_TEXT =
  'Furthermore, the seamless integration of emerging technologies underscores the importance of establishing robust governance frameworks. Moreover, it is worth noting that stakeholders must delve into holistic strategies across this ever-evolving landscape.';

const SAMPLE_HUMAN_TEXT =
  'Honestly, the draft still feels rushed—we cut two charts before noon because Tuesday’s camera timestamps did not match. Leave the raw notes below so Sam can check the files before 4 PM.';

const ENGINE_MODULES = [
  {
    code: '01',
    title: 'Image Spectral & Compression Forensics',
    detail:
      'Inspects 2D-FFT frequency spectra for GAN/diffusion upsampling artifacts alongside Error Level Analysis (ELA) JPEG compression residuals and bounding ROIs.',
    icon: ImageIcon,
  },
  {
    code: '02',
    title: 'Dual-Photo Pixel & Diff Comparison',
    detail:
      'Compares original camera frames against suspect edits using side-by-side ROI callouts, interactive drag-wipe sliders, and amplified 5× pixel difference heatmaps.',
    icon: Columns2,
  },
  {
    code: '03',
    title: 'Audio Waveform, MFCC & Video Frame Audit',
    detail:
      'Decodes real waveforms, inspects spectral cutoffs and MFCC variance on voice clips, and steps through video keyframes with temporal metadata verification.',
    icon: AudioWaveform,
  },
  {
    code: '04',
    title: 'SHA-256 Intake & Certified PDF Dossiers',
    detail:
      'Hashes every asset in-browser via WebCrypto prior to private Supabase vault storage and compiles multi-file cross-modal verdicts into signed PDF case dossiers.',
    icon: FileCheck2,
  },
];

const SUPPORTED_FORMATS = [
  { label: 'JPG · PNG · WEBP', icon: ImageIcon },
  { label: 'MP4 · MOV · AVI', icon: Film },
  { label: 'MP3 · WAV · M4A', icon: AudioWaveform },
  { label: 'PDF · DOCX · TXT', icon: FileText },
  { label: '2D-FFT · ELA', icon: Layers },
  { label: 'SHA-256 CUSTODY', icon: Fingerprint },
];

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (!crypto?.subtle) return 'Unavailable in this browser context';
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function RadialGauge({
  label,
  valuePct,
  displayValue,
  accentHex,
}: {
  label: string;
  valuePct: number;
  displayValue: string;
  accentHex?: string;
}) {
  const clamped = Math.max(0, Math.min(100, valuePct));
  const r = 20;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-[#020C21]/10 bg-white/75 px-3.5 py-2.5">
      <span className="text-xs font-medium text-[#39455F]">{label}</span>
      <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
        <svg className="h-12 w-12 -rotate-90" viewBox="0 0 48 48" aria-hidden="true">
          <circle cx="24" cy="24" r={r} fill="none" stroke="#DDE4EE" strokeWidth="3.5" />
          <circle
            cx="24"
            cy="24"
            r={r}
            fill="none"
            stroke={accentHex || '#4A78B0'}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            className="transition-all duration-300"
          />
        </svg>
        <span className="absolute font-mono text-[10px] font-bold tabular-nums text-[#020C21]">
          {displayValue}
        </span>
      </div>
    </div>
  );
}

interface LandingWorkbenchDrawerProps {
  isOpen: boolean;
  activeTab: WorkbenchTab;
  onSelectTab: (tab: WorkbenchTab) => void;
  onClose: () => void;
  isAuthenticated: boolean;
  onAuthAction: (mode: AuthModalMode) => void;
  onLogout: () => void;
}

export function LandingWorkbenchDrawer({
  isOpen,
  activeTab,
  onSelectTab,
  onClose,
  isAuthenticated,
  onAuthAction,
  onLogout,
}: LandingWorkbenchDrawerProps) {
  const [dragActive, setDragActive] = useState(false);
  const [prechecking, setPrechecking] = useState(false);
  const [precheck, setPrecheck] = useState<PrecheckInfo | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);

  const [liveText, setLiveText] = useState<string>(SAMPLE_AI_TEXT);
  const [photoA, setPhotoA] = useState<{ name: string; url: string } | null>(null);
  const [photoB, setPhotoB] = useState<{ name: string; url: string } | null>(null);
  const [splitPos, setSplitPos] = useState<number>(50);
  const [draggingSplit, setDraggingSplit] = useState<boolean>(false);
  const splitBoxRef = useRef<HTMLDivElement | null>(null);

  const stylometry = useMemo(() => analyzeTextStylometry(liveText), [liveText]);
  const burstinessPct = Math.min(100, Math.round(stylometry.burstiness * 140));
  const ttrPct = Math.min(100, Math.round(stylometry.typeTokenRatio * 100));
  const hapaxPct = Math.min(100, Math.round(stylometry.hapaxRatio * 100));
  const clarityPct = liveText.trim()
    ? Math.max(12, 100 - Math.min(85, stylometry.aiPhraseHits.length * 18))
    : 0;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    return () => {
      if (precheck?.previewUrl) URL.revokeObjectURL(precheck.previewUrl);
      if (photoA?.url) URL.revokeObjectURL(photoA.url);
      if (photoB?.url) URL.revokeObjectURL(photoB.url);
    };
  }, [precheck, photoA, photoB]);

  const handleFilePrecheck = async (file: File) => {
    setPrechecking(true);
    setCopiedHash(false);
    try {
      const buf = await file.arrayBuffer();
      const sha256 = await computeSha256Hex(buf);
      const sizeLabel =
        file.size >= 1024 * 1024
          ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
          : `${Math.max(1, Math.round(file.size / 1024))} KB`;

      if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif)$/i.test(file.name)) {
        const previewUrl = URL.createObjectURL(file);
        const dimensions = await new Promise<string>((resolve) => {
          const img = new Image();
          img.onload = () => resolve(`${img.naturalWidth} × ${img.naturalHeight} px`);
          img.onerror = () => resolve('Dimensions unreadable');
          img.src = previewUrl;
        });
        setPrecheck((prev) => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return {
            filename: file.name,
            sizeLabel,
            mime: file.type || 'image',
            sha256,
            kind: 'image',
            dimensions,
            previewUrl,
          };
        });
      } else if (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg)$/i.test(file.name)) {
        const previewUrl = URL.createObjectURL(file);
        let durationSec = 0;
        const waveformPeaks: number[] = [];
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            const decoded = await ctx.decodeAudioData(buf.slice(0));
            durationSec = Number(decoded.duration.toFixed(2));
            const chan = decoded.getChannelData(0);
            const bucket = Math.max(1, Math.floor(chan.length / 24));
            for (let i = 0; i < 24; i++) {
              let maxVal = 0;
              const start = i * bucket;
              const end = Math.min(chan.length, start + bucket);
              for (let j = start; j < end; j++) {
                const v = Math.abs(chan[j]);
                if (v > maxVal) maxVal = v;
              }
              waveformPeaks.push(Math.max(10, Math.min(100, Math.round(maxVal * 100))));
            }
            void ctx.close().catch(() => {});
          }
        } catch {
          // Audio decode failed in browser; playback element still renders
        }
        setPrecheck((prev) => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return {
            filename: file.name,
            sizeLabel,
            mime: file.type || 'audio',
            sha256,
            kind: 'audio',
            durationSec,
            waveformPeaks,
            previewUrl,
          };
        });
      } else if (
        file.type.startsWith('text/') ||
        /\.(txt|md|csv|json|log)$/i.test(file.name)
      ) {
        const text = new TextDecoder().decode(buf);
        setPrecheck((prev) => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return {
            filename: file.name,
            sizeLabel,
            mime: file.type || 'text/plain',
            sha256,
            kind: 'text',
            extractedPreview: text.slice(0, 600),
          };
        });
        setLiveText(text.slice(0, 8000));
      } else {
        setPrecheck((prev) => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return {
            filename: file.name,
            sizeLabel,
            mime: file.type || 'document/media',
            sha256,
            kind: 'other',
          };
        });
      }
    } finally {
      setPrechecking(false);
    }
  };

  const handleCompareUpload = (slot: 'a' | 'b', file: File) => {
    if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp)$/i.test(file.name)) return;
    const url = URL.createObjectURL(file);
    if (slot === 'a') {
      setPhotoA((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { name: file.name, url };
      });
    } else {
      setPhotoB((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { name: file.name, url };
      });
    }
  };

  const updateSplitFromPointer = (clientX: number) => {
    if (!splitBoxRef.current) return;
    const rect = splitBoxRef.current.getBoundingClientRect();
    const pct = Math.max(5, Math.min(95, Math.round(((clientX - rect.left) / rect.width) * 100)));
    setSplitPos(pct);
  };

  const handleCopyHash = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      // clipboard denied
    }
  };

  const renderHighlightedPhrases = (sourceText: string, hits: string[]) => {
    const trimmed = sourceText.trim();
    if (!trimmed) {
      return (
        <span className="text-[#59627E]">
          Paste or type text to inspect phrasing triggers, sentence burstiness, and vocabulary diversity in real time.
        </span>
      );
    }
    if (hits.length === 0) return <span>{trimmed}</span>;
    const pattern = new RegExp(
      `(${hits.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`,
      'gi'
    );
    return trimmed.split(pattern).map((part, idx) => {
      const hit = hits.some((p) => p.toLowerCase() === part.toLowerCase());
      return hit ? (
        <mark key={idx} className="rounded bg-amber-200/80 px-1 font-medium text-[#020C21]">
          {part}
        </mark>
      ) : (
        <React.Fragment key={idx}>{part}</React.Fragment>
      );
    });
  };

  const tabs: Array<{ id: WorkbenchTab; label: string; icon: typeof UploadCloud }> = [
    { id: 'precheck', label: 'Pre-Check File', icon: UploadCloud },
    { id: 'text', label: 'Live Text Check', icon: FileText },
    { id: 'compare', label: 'Compare Photos', icon: Columns2 },
    { id: 'product', label: 'Platform Suite', icon: ScanSearch },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="workbench-drawer-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#020C21]/30 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 flex max-h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-[28px] border border-white/80 bg-white/88 text-[#020C21] shadow-[0_24px_64px_rgba(11,26,50,0.18)] backdrop-blur-2xl"
          >
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#020C21]/10 bg-white/60 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0F1B31] text-white">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <h2 id="workbench-drawer-title" className="text-sm font-semibold text-[#020C21]">
                    TruthLens Forensics Workbench
                  </h2>
                  <p className="text-[11px] text-[#59627E]">
                    Runs locally in your browser · Full vault &amp; PDF export in workspace
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {isAuthenticated ? (
                  <>
                    <button
                      type="button"
                      onClick={onLogout}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#020C21]/15 bg-white/80 px-3 py-1.5 text-xs font-medium text-[#39455F] hover:bg-white transition-colors whitespace-nowrap"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign out</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAuthAction('signin')}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1B31] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#1A2B45] transition-colors whitespace-nowrap"
                    >
                      <span>Open Workspace</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onAuthAction('signin')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1B31] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#1A2B45] transition-colors whitespace-nowrap"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    <span>Sign In</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close workbench"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#020C21]/10 bg-white/80 text-[#39455F] hover:bg-white hover:text-[#020C21] transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Segmented Tab Bar */}
            <div className="flex flex-wrap items-center gap-1.5 border-b border-[#020C21]/10 bg-[#E6EDF6]/55 px-6 py-2.5">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onSelectTab(tab.id)}
                    className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#0F1B31] text-white shadow-xs'
                        : 'text-[#39455F] hover:bg-white/70 hover:text-[#020C21]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Scrollable Drawer Body */}
            <div className="flex-1 overflow-y-auto p-6">
              {activeTab === 'precheck' && (
                <div className="space-y-4">
                  {!precheck ? (
                    <label
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragActive(true);
                      }}
                      onDragLeave={() => setDragActive(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragActive(false);
                        const f = e.dataTransfer.files?.[0];
                        if (f) void handleFilePrecheck(f);
                      }}
                      className={`flex min-h-[240px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
                        dragActive
                          ? 'border-[#4A78B0] bg-[#4A78B0]/10'
                          : 'border-[#020C21]/15 bg-[#E6EDF6]/45 hover:border-[#4A78B0]'
                      }`}
                    >
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#0F1B31] shadow-xs">
                        <UploadCloud className="h-5 w-5" />
                      </div>
                      <p className="mt-3 text-sm font-semibold text-[#020C21]">
                        {prechecking
                          ? 'Computing SHA-256 & decoding file...'
                          : 'Drop a photo, audio clip, video, or text document'}
                      </p>
                      <p className="mt-1 max-w-md text-xs text-[#59627E]">
                        Computes a local WebCrypto SHA-256 digest, reads image pixel dimensions, and decodes audio waveforms without uploading.
                      </p>
                      <span className="mt-4 inline-flex items-center rounded-full bg-[#0F1B31] px-4 py-2 text-xs font-medium text-white">
                        Select Local File
                      </span>
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,.gif,.mp3,.wav,.m4a,.ogg,.mp4,.mov,.txt,.md,.csv,.pdf,.docx"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleFilePrecheck(f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  ) : (
                    <div className="space-y-3.5">
                      <div className="flex items-start justify-between gap-3 rounded-2xl border border-[#020C21]/10 bg-white/80 p-4">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#020C21]">
                            {precheck.filename}
                          </p>
                          <p className="mt-0.5 font-mono text-xs text-[#59627E]">
                            {precheck.sizeLabel} · {precheck.mime}
                            {precheck.dimensions ? ` · ${precheck.dimensions}` : ''}
                            {precheck.durationSec ? ` · ${precheck.durationSec}s` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPrecheck(null)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#020C21]/15 bg-white px-3 py-1 text-xs font-medium text-[#39455F] hover:text-[#020C21]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Reset</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#020C21]/10 bg-[#E6EDF6]/60 px-4 py-3">
                        <div className="min-w-0">
                          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#4A78B0]">
                            SHA-256 Intake Fingerprint
                          </span>
                          <p className="truncate font-mono text-xs text-[#020C21]">
                            {precheck.sha256}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyHash(precheck.sha256)}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#020C21]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F1B31]"
                        >
                          {copiedHash ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#4A78B0]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>

                      {precheck.kind === 'image' && precheck.previewUrl && (
                        <div className="overflow-hidden rounded-2xl border border-[#020C21]/10 bg-[#020C21] p-2">
                          <img
                            src={precheck.previewUrl}
                            alt={precheck.filename}
                            className="mx-auto max-h-52 w-full object-contain"
                          />
                        </div>
                      )}

                      {precheck.kind === 'audio' && precheck.previewUrl && (
                        <div className="space-y-3 rounded-2xl border border-[#020C21]/10 bg-[#0F1B31] p-4">
                          {precheck.waveformPeaks && precheck.waveformPeaks.length > 0 && (
                            <div className="flex h-14 items-end gap-1">
                              {precheck.waveformPeaks.map((p, idx) => (
                                <span
                                  key={idx}
                                  style={{ height: `${p}%` }}
                                  className="flex-1 rounded-t bg-[#7FA8D9]"
                                />
                              ))}
                            </div>
                          )}
                          <audio src={precheck.previewUrl} controls className="w-full" />
                        </div>
                      )}

                      {precheck.kind === 'text' && precheck.extractedPreview && (
                        <div className="rounded-2xl border border-[#020C21]/10 bg-white/80 p-4 text-xs leading-relaxed text-[#39455F]">
                          {precheck.extractedPreview}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => onAuthAction(isAuthenticated ? 'signin' : 'signup')}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0F1B31] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1A2B45] transition-colors"
                      >
                        <span>
                          {isAuthenticated
                            ? 'Open Full Workspace for 2D-FFT & PDF Dossier'
                            : 'Sign In for 2D-FFT, ELA & PDF Dossier'}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-[#020C21]/10 pt-4 font-mono text-[11px] text-[#59627E]">
                    {SUPPORTED_FORMATS.map((fmt) => {
                      const Icon = fmt.icon;
                      return (
                        <span key={fmt.label} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <Icon className="h-3.5 w-3.5 text-[#4A78B0]" />
                          {fmt.label}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeTab === 'text' && (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-8">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#020C21]">
                        Real-Time Stylometry Input
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setLiveText(SAMPLE_AI_TEXT)}
                          className="rounded-full border border-[#020C21]/15 bg-white px-3 py-1 text-[11px] font-medium text-[#39455F] hover:border-[#4A78B0]"
                        >
                          AI Sample
                        </button>
                        <button
                          type="button"
                          onClick={() => setLiveText(SAMPLE_HUMAN_TEXT)}
                          className="rounded-full border border-[#020C21]/15 bg-white px-3 py-1 text-[11px] font-medium text-[#39455F] hover:border-[#4A78B0]"
                        >
                          Human Sample
                        </button>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-[#020C21]/10 bg-white/80 p-3.5">
                      <textarea
                        rows={5}
                        value={liveText}
                        onChange={(e) => setLiveText(e.target.value)}
                        placeholder="Paste prose, transcript, or correspondence to analyze..."
                        className="w-full resize-none bg-transparent text-xs leading-relaxed text-[#020C21] placeholder-[#59627E]/60 focus:outline-none"
                      />
                      <div className="mt-2 flex items-center justify-between border-t border-[#020C21]/10 pt-2 font-mono text-[11px] text-[#59627E]">
                        <span>{stylometry.sentenceCount} sentences</span>
                        <span className="tabular-nums">
                          {stylometry.wordCount} words · {stylometry.aiPhraseHits.length} phrase hit(s)
                        </span>
                      </div>
                    </div>

                    <div className="max-h-32 overflow-y-auto rounded-2xl border border-[#020C21]/10 bg-[#E6EDF6]/55 p-3.5 text-xs leading-relaxed text-[#0F182F]">
                      {renderHighlightedPhrases(liveText, stylometry.aiPhraseHits)}
                    </div>
                  </div>

                  <div className="flex flex-col justify-between space-y-2.5 lg:col-span-4">
                    <div className="space-y-2.5">
                      <RadialGauge
                        label="Burstiness Index"
                        valuePct={burstinessPct}
                        displayValue={String(stylometry.burstiness)}
                      />
                      <RadialGauge
                        label="Vocabulary Diversity"
                        valuePct={ttrPct}
                        displayValue={`${ttrPct}%`}
                      />
                      <RadialGauge
                        label="Hapax Richness"
                        valuePct={hapaxPct}
                        displayValue={`${hapaxPct}%`}
                      />
                      <RadialGauge
                        label="Template Clarity"
                        valuePct={clarityPct}
                        displayValue={`${clarityPct}%`}
                        accentHex={stylometry.aiPhraseHits.length > 0 ? '#D97706' : '#4A78B0'}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => onAuthAction(isAuthenticated ? 'signin' : 'signup')}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0F1B31] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1A2B45] transition-colors"
                    >
                      <Activity className="h-3.5 w-3.5" />
                      <span>Save Case in Workspace</span>
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'compare' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="flex cursor-pointer items-center justify-between gap-2 rounded-2xl border border-dashed border-[#020C21]/20 bg-white/75 px-4 py-2.5 text-xs hover:border-[#4A78B0]">
                      <span className="truncate font-semibold text-[#020C21]">
                        {photoA ? photoA.name : 'Photo A (Reference Original)'}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-[#4A78B0]">
                        Browse
                      </span>
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleCompareUpload('a', f);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    <label className="flex cursor-pointer items-center justify-between gap-2 rounded-2xl border border-dashed border-[#020C21]/20 bg-white/75 px-4 py-2.5 text-xs hover:border-[#4A78B0]">
                      <span className="truncate font-semibold text-[#020C21]">
                        {photoB ? photoB.name : 'Photo B (Suspect Candidate)'}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-[#4A78B0]">
                        Browse
                      </span>
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleCompareUpload('b', f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  {photoA && photoB ? (
                    <div className="space-y-3">
                      <div
                        ref={splitBoxRef}
                        onPointerDown={(e) => {
                          setDraggingSplit(true);
                          updateSplitFromPointer(e.clientX);
                        }}
                        onPointerMove={(e) => {
                          if (draggingSplit) updateSplitFromPointer(e.clientX);
                        }}
                        onPointerUp={() => setDraggingSplit(false)}
                        onPointerLeave={() => setDraggingSplit(false)}
                        className="relative aspect-[16/9] cursor-ew-resize select-none overflow-hidden rounded-2xl border border-[#020C21]/15 bg-[#020C21] touch-none"
                      >
                        <img
                          src={photoB.url}
                          alt={photoB.name}
                          className="pointer-events-none h-full w-full object-contain"
                        />
                        <div
                          className="pointer-events-none absolute inset-0 overflow-hidden"
                          style={{ clipPath: `inset(0 ${100 - splitPos}% 0 0)` }}
                        >
                          <img
                            src={photoA.url}
                            alt={photoA.name}
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <div
                          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white"
                          style={{ left: `${splitPos}%` }}
                        >
                          <div className="absolute top-1/2 -left-3.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-[#4A78B0] bg-[#0F1B31] text-white shadow-sm">
                            <ArrowLeftRight className="h-3 w-3" />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 text-xs text-[#39455F]">
                        <input
                          type="range"
                          min={5}
                          max={95}
                          value={splitPos}
                          onChange={(e) => setSplitPos(Number(e.target.value))}
                          className="w-full accent-[#0F1B31]"
                        />
                        <span className="font-mono font-semibold tabular-nums">{splitPos}%</span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex min-h-[210px] flex-col items-center justify-center rounded-2xl border border-[#020C21]/10 bg-[#E6EDF6]/50 p-6 text-center">
                      <Columns2 className="h-6 w-6 text-[#4A78B0]" />
                      <p className="mt-2.5 text-sm font-semibold text-[#020C21]">
                        Select two local images to compare pixel-for-pixel
                      </p>
                      <p className="mt-1 max-w-sm text-xs text-[#59627E]">
                        Sign in to unlock automated 5× pixel diff heatmaps, bounding-box region markers, and PDF export.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'product' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    {ENGINE_MODULES.map((mod) => {
                      const Icon = mod.icon;
                      return (
                        <div
                          key={mod.code}
                          className="rounded-2xl border border-[#020C21]/10 bg-white/80 p-4"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-semibold text-[#4A78B0]">
                              {mod.code}
                            </span>
                            <Icon className="h-4 w-4 text-[#0F1B31]" />
                          </div>
                          <h3 className="mt-2.5 text-sm font-semibold text-[#020C21]">
                            {mod.title}
                          </h3>
                          <p className="mt-1.5 text-xs leading-relaxed text-[#4D5B77]">
                            {mod.detail}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#020C21]/10 bg-[#E6EDF6]/75 p-4">
                    <div>
                      <p className="text-sm font-semibold text-[#020C21]">
                        Ready for full case inspection?
                      </p>
                      <p className="mt-0.5 text-xs text-[#4D5B77]">
                        Save multi-file cases to your private Supabase vault and generate explainable PDF dossiers.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAuthAction(isAuthenticated ? 'signin' : 'signup')}
                      className="inline-flex items-center gap-2 rounded-full bg-[#0F1B31] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1A2B45] transition-colors whitespace-nowrap"
                    >
                      <span>{isAuthenticated ? 'Open Workspace' : 'Create Free Account'}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

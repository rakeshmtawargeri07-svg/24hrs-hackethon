import {
  ArrowLeftRight,
  ChevronDown,
  Columns2,
  Eye,
  Layers,
  Loader2,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { useMemo, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, ensureServerReady } from '../../lib/api';
import { EvidenceItem, ImageComparisonResult } from '../../types/forensics';

interface SlotSelection {
  file: File | null;
  previewUrl: string | null;
  existingId: number | null;
  existingName: string | null;
}

const EMPTY_SLOT: SlotSelection = {
  file: null,
  previewUrl: null,
  existingId: null,
  existingName: null,
};

function isAcceptedImage(filename: string): boolean {
  return /\.(jpg|jpeg|png|webp)$/i.test(filename);
}

export function CompareImagesView({
  previousImages,
}: {
  previousImages: EvidenceItem[];
}) {
  const { user } = useAuth();
  const [realSlot, setRealSlot] = useState<SlotSelection>(EMPTY_SLOT);
  const [suspSlot, setSuspSlot] = useState<SlotSelection>(EMPTY_SLOT);
  const [notes, setNotes] = useState('');
  const [dragTarget, setDragTarget] = useState<'real' | 'suspicious' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [progressStage, setProgressStage] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ImageComparisonResult | null>(null);
  const [inspectMode, setInspectMode] = useState<'side-by-side' | 'slider' | 'diff'>('side-by-side');
  const [sliderPos, setSliderPos] = useState(50);
  const [isDraggingSlider, setIsDraggingSlider] = useState(false);
  const [zoom, setZoom] = useState<'fit' | 1.5 | 2>('fit');
  const [activeDiffIdx, setActiveDiffIdx] = useState<number | null>(null);
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);
  const sliderContainerRef = useRef<HTMLDivElement | null>(null);

  const uniquePreviousImages = useMemo(() => {
    const seen = new Set<string>();
    return previousImages.filter((item) => {
      if (item.modality !== 'image') return false;
      const key = `${item.sha256Hash}-${item.filename}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [previousImages]);

  React.useEffect(() => {
    if (!submitting) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [submitting]);

  const setFileForSlot = async (target: 'real' | 'suspicious', file: File) => {
    setErrorMsg(null);
    if (!isAcceptedImage(file.name)) {
      setErrorMsg(`Unsupported format "${file.name}". Please upload JPG, PNG, or WEBP.`);
      return;
    }

    let safeFile = file;
    if (file.size <= 25 * 1024 * 1024) {
      try {
        const buf = await file.arrayBuffer();
        safeFile = new File([buf], file.name, {
          type: file.type,
          lastModified: file.lastModified,
        });
      } catch {
        // Fallback to original handle
      }
    }

    const previewUrl = URL.createObjectURL(safeFile);
    const updater = target === 'real' ? setRealSlot : setSuspSlot;
    updater((prev) => {
      if (prev.previewUrl && prev.file) URL.revokeObjectURL(prev.previewUrl);
      return {
        file: safeFile,
        previewUrl,
        existingId: null,
        existingName: null,
      };
    });
  };

  const selectExistingForSlot = (target: 'real' | 'suspicious', itemIdStr: string) => {
    setErrorMsg(null);
    const id = Number(itemIdStr);
    const item = uniquePreviousImages.find((i) => i.id === id);
    const updater = target === 'real' ? setRealSlot : setSuspSlot;
    if (!item) {
      updater((prev) => {
        if (prev.previewUrl && prev.file) URL.revokeObjectURL(prev.previewUrl);
        return EMPTY_SLOT;
      });
      return;
    }
    updater((prev) => {
      if (prev.previewUrl && prev.file) URL.revokeObjectURL(prev.previewUrl);
      return {
        file: null,
        previewUrl: item.storagePath,
        existingId: item.id,
        existingName: item.filename,
      };
    });
  };

  const clearSlot = (target: 'real' | 'suspicious') => {
    const updater = target === 'real' ? setRealSlot : setSuspSlot;
    updater((prev) => {
      if (prev.previewUrl && prev.file) URL.revokeObjectURL(prev.previewUrl);
      return EMPTY_SLOT;
    });
  };

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if ((!realSlot.file && !realSlot.existingId) || (!suspSlot.file && !suspSlot.existingId)) {
      setErrorMsg('Please select both an Original Photo and a Photo to Check.');
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    setProgressStage('Preparing comparison...');
    setActiveDiffIdx(null);

    try {
      const readiness = await ensureServerReady(12_000);
      if (readiness === 'auth_redirect') {
        throw new Error(
          'Your preview session expired. Please click Reload at the top of the preview bar, then try again.'
        );
      }
      if (readiness === 'timeout') {
        throw new Error(
          'Server is still waking up. Please wait a moment and click Compare Photos again.'
        );
      }

      const formData = new FormData();
      if (realSlot.file) {
        formData.append('realImage', realSlot.file);
      } else if (realSlot.existingId) {
        formData.append('realEvidenceId', String(realSlot.existingId));
      }

      if (suspSlot.file) {
        formData.append('suspiciousImage', suspSlot.file);
      } else if (suspSlot.existingId) {
        formData.append('suspiciousEvidenceId', String(suspSlot.existingId));
      }

      if (notes.trim()) {
        formData.append('notes', notes.trim());
      }

      setProgressStage('Comparing visual details and edits...');
      const res = await apiFetch<{ comparison: ImageComparisonResult }>(
        user,
        '/api/images/compare',
        {
          method: 'POST',
          body: formData,
        }
      );

      setResult(res.comparison);
      setInspectMode('slider');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Comparison failed. Please retry with valid image files.');
    } finally {
      setSubmitting(false);
      setProgressStage('');
    }
  };

  const updateSliderFromPointer = (clientX: number) => {
    const el = sliderContainerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSliderPos(Math.round(Math.max(0, Math.min(100, pct))));
  };

  const verdictStyles = (verdict: ImageComparisonResult['verdict']) => {
    if (verdict === 'AI-GENERATED' || verdict === 'MANIPULATED / EDITED') {
      return {
        border: 'border-rose-200 bg-rose-50/75 dark:border-rose-500/30 dark:bg-rose-500/10',
        text: 'text-rose-700 dark:text-rose-300',
        bar: 'bg-rose-600 dark:bg-rose-500',
      };
    }
    if (verdict === 'REAL / AUTHENTIC') {
      return {
        border: 'border-[#4A78B0]/35 bg-[#4A78B0]/12 dark:border-[#5F88B4]/40 dark:bg-[#5F88B4]/15',
        text: 'text-[#1D4E89] dark:text-[#89B8EA]',
        bar: 'bg-[#0F1B31] dark:bg-[#5F88B4]',
      };
    }
    return {
      border: 'border-amber-200 bg-amber-50/70 dark:border-amber-500/30 dark:bg-amber-500/10',
      text: 'text-amber-800 dark:text-amber-300',
      bar: 'bg-amber-500 dark:bg-amber-400',
    };
  };

  const renderUploadSlot = (
    target: 'real' | 'suspicious',
    slot: SlotSelection,
    stepTitle: string,
    subtitle: string
  ) => {
    const isReal = target === 'real';
    const hasFile = Boolean(slot.previewUrl);

    return (
      <div className="tl-card p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-[#020C21] dark:text-slate-100">
              {stepTitle}
            </h3>
            <p className="mt-1 text-sm text-[#4D5B77] dark:text-slate-400">{subtitle}</p>
          </div>
          {hasFile && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.92 }}
              onClick={() => clearSlot(target)}
              className="rounded-lg border border-[#020C21]/12 p-2 text-[#59627E] hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-white/15 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/10 dark:hover:text-rose-400 transition-colors"
              aria-label={`Remove ${stepTitle}`}
            >
              <Trash2 className="h-4 w-4" />
            </motion.button>
          )}
        </div>

        {hasFile && slot.previewUrl ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            className="overflow-hidden rounded-xl border border-white/80 bg-[#070E1F] dark:border-white/15"
          >
            <img
              src={slot.previewUrl}
              alt={slot.file?.name || slot.existingName || stepTitle}
              className="mx-auto h-64 w-full object-contain"
            />
            <div className="flex items-center justify-between gap-3 border-t border-[#020C21]/10 bg-[#E6EDF6]/90 px-4 py-2.5 text-sm dark:border-white/10 dark:bg-[#081022]">
              <span className="truncate font-semibold text-[#020C21] dark:text-slate-100">
                {slot.file?.name || slot.existingName}
              </span>
              <span className="shrink-0 font-mono text-xs tabular-nums text-[#59627E] dark:text-slate-400">
                {slot.file ? `${(slot.file.size / 1024).toFixed(1)} KB` : 'Saved photo'}
              </span>
            </div>
          </motion.div>
        ) : (
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragTarget(target);
            }}
            onDragLeave={() => setDragTarget(null)}
            onDrop={(e) => {
              e.preventDefault();
              setDragTarget(null);
              const f = e.dataTransfer.files?.[0];
              if (f) void setFileForSlot(target, f);
            }}
            className={`flex h-64 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition-all ${
              dragTarget === target
                ? 'scale-[1.01] border-[#4A78B0] bg-[#4A78B0]/12 dark:border-[#7EB2EB] dark:bg-[#5F88B4]/15'
                : 'border-[#020C21]/18 bg-[#E6EDF6]/55 hover:border-[#4A78B0]/60 hover:bg-[#E6EDF6]/90 dark:border-white/15 dark:bg-[#081022] dark:hover:border-[#7EB2EB]/50'
            }`}
          >
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-full ${
                isReal
                  ? 'bg-[#4A78B0]/14 text-[#1D4E89] dark:bg-[#5F88B4]/20 dark:text-[#89B8EA]'
                  : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400'
              }`}
            >
              <UploadCloud className="h-6 w-6" />
            </div>
            <p className="mt-3.5 text-base font-semibold text-[#020C21] dark:text-slate-100">
              {isReal ? 'Drop your Original photo here' : 'Drop the Photo to Check here'}
            </p>
            <p className="mt-1 text-sm text-[#4D5B77] dark:text-slate-400">
              JPG, PNG, or WEBP · Up to 60 MB
            </p>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void setFileForSlot(target, f);
                e.target.value = '';
              }}
              className="hidden"
            />
          </label>
        )}

        {uniquePreviousImages.length > 0 && (
          <div>
            <label className="block text-xs font-semibold text-[#59627E] dark:text-slate-400">
              Or pick a photo you checked earlier
            </label>
            <select
              value={slot.existingId ? String(slot.existingId) : ''}
              onChange={(e) => selectExistingForSlot(target, e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#020C21]/12 bg-[#E6EDF6]/60 px-3.5 py-2.5 text-sm text-[#020C21] focus:border-[#4A78B0] focus:bg-white focus:outline-none dark:border-white/12 dark:bg-[#081022] dark:text-slate-100 dark:focus:border-[#7EB2EB]"
            >
              <option value="">Choose saved photo...</option>
              {uniquePreviousImages.map((img) => (
                <option key={img.id} value={img.id}>
                  {img.filename}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    );
  };

  const zoomStyle =
    zoom === 'fit'
      ? undefined
      : {
          transform: `scale(${zoom})`,
          transformOrigin: 'center center',
        };

  return (
    <div className="space-y-6">
      <form onSubmit={handleCompare} className="space-y-6">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#020C21] dark:text-slate-50">
            Compare Two Photos
          </h1>
          <p className="mt-1.5 max-w-2xl text-[15px] text-[#4D5B77] dark:text-slate-400">
            Put an original photo side-by-side with another version to spot subtle edits, face swaps, or AI changes.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {renderUploadSlot(
            'real',
            realSlot,
            'Original Photo',
            'The trusted camera photo or starting version.'
          )}
          {renderUploadSlot(
            'suspicious',
            suspSlot,
            'Photo to Check',
            'The version you want to compare for edits or AI.'
          )}
        </div>

        <div className="tl-card p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label className="block text-sm font-semibold text-[#020C21] dark:text-slate-200">
                Focus on anything specific? (Optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Check if the face, sky, or text in the background was changed..."
                className="mt-1.5 w-full rounded-xl border border-[#020C21]/12 bg-[#E6EDF6]/60 px-4 py-2.5 text-[15px] text-[#020C21] placeholder-[#59627E] focus:border-[#4A78B0] focus:bg-white focus:outline-none dark:border-white/12 dark:bg-[#081022] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-[#7EB2EB]"
              />
            </div>

            <motion.button
              type="submit"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.95 }}
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0F1B31] px-7 py-3 text-[15px] font-semibold text-white shadow-[0_8px_20px_rgba(15,27,49,0.22)] hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:text-white dark:hover:bg-[#729BC7] transition-colors disabled:opacity-60 shrink-0"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>
                    {progressStage || 'Comparing...'} ({elapsedSec}s)
                  </span>
                </>
              ) : (
                <>
                  <Columns2 className="h-4 w-4" />
                  <span>Compare Photos</span>
                </>
              )}
            </motion.button>
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/85 p-3.5 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
              {errorMsg}
            </div>
          )}
        </div>
      </form>

      {result && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          {/* Verdict & Probability Summary */}
          {(() => {
            const st = verdictStyles(result.verdict);
            const prob = result.suspiciousAiProbability;
            return (
              <div className={`rounded-[22px] border backdrop-blur-xl p-6 space-y-4 shadow-[0_10px_30px_rgba(24,46,84,0.08)] ${st.border}`}>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#59627E] dark:text-slate-400">
                      Comparison Result
                    </p>
                    <h2 className={`mt-1 text-2xl font-bold tracking-tight ${st.text}`}>
                      {result.verdict}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-6 text-sm">
                    <div>
                      <span className="text-[#59627E] dark:text-slate-400">AI Likelihood</span>
                      <p className="font-mono text-lg font-bold tabular-nums text-[#020C21] dark:text-slate-50">
                        {prob !== null ? `${prob}%` : 'Unavailable'}
                      </p>
                    </div>
                    <div>
                      <span className="text-[#59627E] dark:text-slate-400">Confidence</span>
                      <p className="font-mono text-lg font-bold tabular-nums text-[#020C21] dark:text-slate-50">
                        {result.confidence}%
                      </p>
                    </div>
                    <div>
                      <span className="text-[#59627E] dark:text-slate-400">Visual Match</span>
                      <p className="font-mono text-lg font-bold tabular-nums text-[#020C21] dark:text-slate-50">
                        {result.pixelSimilarityPct}%
                      </p>
                    </div>
                  </div>
                </div>

                {prob !== null && (
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/80 dark:bg-slate-900/80">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.max(3, prob)}%` }}
                      transition={{ duration: 0.7 }}
                      className={`h-full ${st.bar}`}
                    />
                  </div>
                )}

                <p className="text-[15px] leading-relaxed text-[#020C21] dark:text-slate-200">
                  {result.summary}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-sm text-[#4D5B77] dark:text-slate-400">
                  <span className="font-medium">
                    {result.sameSceneOrSubject
                      ? 'Same scene or subject detected'
                      : 'Different scene or framing'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{result.limitations}</span>
                </div>
              </div>
            );
          })()}

          {/* Interactive Comparison View Switcher */}
          <div className="tl-card p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-bold text-[#020C21] dark:text-slate-100">
                Interactive Comparison
              </h3>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1 rounded-full border border-[#020C21]/10 bg-[#E6EDF6]/75 p-1 dark:border-white/10 dark:bg-[#081022]">
                  {(['slider', 'side-by-side', 'diff'] as const).map((mode) => {
                    const active = inspectMode === mode;
                    return (
                      <motion.button
                        key={mode}
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        onClick={() => setInspectMode(mode)}
                        className={`relative rounded-full px-4 py-1.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'text-white'
                            : 'text-[#4D5B77] hover:text-[#020C21] dark:text-slate-400 dark:hover:text-slate-100'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="compare-mode-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-full bg-[#0F1B31] shadow-sm dark:bg-[#5F88B4]"
                          />
                        )}
                        <span className="relative z-10">
                          {mode === 'side-by-side'
                            ? 'Side by Side'
                            : mode === 'slider'
                            ? 'Drag Slider'
                            : 'Difference Map'}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>

                {inspectMode !== 'slider' && (
                  <div className="inline-flex items-center gap-1 rounded-full border border-[#020C21]/10 bg-[#E6EDF6]/75 p-1 dark:border-white/10 dark:bg-[#081022]">
                    {(
                      [
                        { value: 'fit', label: 'Fit' },
                        { value: 1.5, label: '150%' },
                        { value: 2, label: '200%' },
                      ] as const
                    ).map((z) => {
                      const active = zoom === z.value;
                      return (
                        <motion.button
                          key={String(z.value)}
                          type="button"
                          whileTap={{ scale: 0.93 }}
                          onClick={() => setZoom(z.value)}
                          className={`relative rounded-full px-3 py-1 font-mono text-xs font-semibold transition-colors ${
                            active
                              ? 'text-white'
                              : 'text-[#4D5B77] hover:text-[#020C21] dark:text-slate-400 dark:hover:text-slate-100'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="compare-zoom-pill"
                              transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                              className="absolute inset-0 rounded-full bg-[#0F1B31] shadow-sm dark:bg-[#5F88B4]"
                            />
                          )}
                          <span className="relative z-10">{z.label}</span>
                        </motion.button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <AnimatePresence mode="wait">
              {inspectMode === 'slider' && (
                <motion.div
                  key="slider"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-3"
                >
                  <div
                    ref={sliderContainerRef}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setIsDraggingSlider(true);
                      updateSliderFromPointer(e.clientX);
                    }}
                    onPointerMove={(e) => {
                      if (!isDraggingSlider) return;
                      updateSliderFromPointer(e.clientX);
                    }}
                    onPointerUp={() => setIsDraggingSlider(false)}
                    onPointerCancel={() => setIsDraggingSlider(false)}
                    className="relative mx-auto max-w-3xl select-none overflow-hidden rounded-xl border border-white/10 bg-[#070E1F] cursor-ew-resize touch-none"
                  >
                    <img
                      src={result.suspiciousImage.previewUrl}
                      alt={result.suspiciousImage.filename}
                      draggable={false}
                      className="pointer-events-none block max-h-[460px] w-full object-contain"
                    />
                    <div
                      className="pointer-events-none absolute inset-0 overflow-hidden"
                      style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
                    >
                      <img
                        src={result.realImage.previewUrl}
                        alt={result.realImage.filename}
                        draggable={false}
                        className="pointer-events-none block max-h-[460px] w-full object-contain"
                      />
                    </div>
                    <div
                      className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_12px_rgba(126,178,235,0.9)]"
                      style={{ left: `${sliderPos}%` }}
                    >
                      <div className="absolute top-1/2 left-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/80 bg-[#0F1B31]/90 text-white shadow-lg backdrop-blur-md">
                        <ArrowLeftRight className="h-4 w-4" />
                      </div>
                    </div>
                    <div className="pointer-events-none absolute left-3 top-3 rounded-full bg-[#070E1F]/85 px-3 py-1 text-xs font-medium text-[#7EB2EB]">
                      Original Photo
                    </div>
                    <div className="pointer-events-none absolute right-3 top-3 rounded-full bg-[#070E1F]/85 px-3 py-1 text-xs font-medium text-amber-300">
                      Photo to Check
                    </div>
                  </div>

                  <div className="mx-auto flex max-w-3xl items-center gap-3 text-sm text-[#4D5B77] dark:text-slate-300">
                    <span className="text-xs font-semibold">Original</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={sliderPos}
                      onChange={(e) => setSliderPos(Number(e.target.value))}
                      className="w-full accent-[#4A78B0] dark:accent-[#7EB2EB]"
                    />
                    <span className="text-xs font-semibold">Checked</span>
                    <span className="w-12 text-right font-mono tabular-nums">{sliderPos}%</span>
                  </div>
                </motion.div>
              )}

              {inspectMode === 'side-by-side' && (
                <motion.div
                  key="side-by-side"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2 }}
                  className="grid grid-cols-1 gap-5 lg:grid-cols-2"
                >
                  <div className="rounded-xl border border-white/10 bg-[#070E1F] p-3">
                    <div className="mb-2 flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#7EB2EB]">
                        <Eye className="h-3.5 w-3.5" />
                        Original: {result.realImage.filename}
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">
                        {result.realImage.width} × {result.realImage.height}
                      </span>
                    </div>
                    <div className="overflow-auto rounded">
                      <img
                        src={result.realImage.previewUrl}
                        alt={result.realImage.filename}
                        style={zoomStyle}
                        className="mx-auto max-h-[440px] w-full rounded object-contain transition-transform duration-150"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#070E1F] p-3">
                    <div className="mb-2 flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-amber-300">
                        <Eye className="h-3.5 w-3.5" />
                        Photo to Check: {result.suspiciousImage.filename}
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">
                        {result.suspiciousImage.width} × {result.suspiciousImage.height}
                      </span>
                    </div>
                    <div className="overflow-auto rounded">
                      <div
                        style={zoomStyle}
                        className="relative mx-auto w-fit transition-transform duration-150"
                      >
                        <img
                          src={result.suspiciousImage.previewUrl}
                          alt={result.suspiciousImage.filename}
                          className="mx-auto max-h-[440px] w-full object-contain"
                        />
                        {result.differences.map((d, idx) => {
                          if (!d.suspiciousRegion) return null;
                          const r = d.suspiciousRegion;
                          const isActive = activeDiffIdx === idx;
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setActiveDiffIdx(isActive ? null : idx)}
                              title={d.area}
                              style={{
                                left: `${r.x}%`,
                                top: `${r.y}%`,
                                width: `${r.width}%`,
                                height: `${r.height}%`,
                              }}
                              className={`absolute rounded border-2 transition-all ${
                                isActive
                                  ? 'border-[#7EB2EB] bg-[#7EB2EB]/25 ring-2 ring-[#7EB2EB]/70'
                                  : d.significance === 'Suspicious'
                                  ? 'border-rose-400/85 bg-rose-400/10 hover:bg-rose-400/20'
                                  : 'border-amber-400/80 bg-amber-400/10 hover:bg-amber-400/20'
                              }`}
                            >
                              <span className="absolute -top-5 left-0 rounded bg-[#070E1F]/95 px-1.5 py-0.5 text-[10px] font-semibold text-slate-100 whitespace-nowrap">
                                #{idx + 1}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {inspectMode === 'diff' && (
                <motion.div
                  key="diff"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2 }}
                  className="grid grid-cols-1 gap-5 lg:grid-cols-2"
                >
                  <div className="rounded-xl border border-white/10 bg-[#070E1F] p-3">
                    <div className="mb-2 flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#7EB2EB]">
                        <Layers className="h-3.5 w-3.5" />
                        Difference Map
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">
                        {result.meanPixelDiffPct}% Avg Difference
                      </span>
                    </div>
                    {result.diffHeatmapUrl ? (
                      <div className="overflow-auto rounded">
                        <img
                          src={result.diffHeatmapUrl}
                          alt="Difference heatmap"
                          style={zoomStyle}
                          className="mx-auto max-h-[420px] w-full rounded object-contain transition-transform duration-150"
                        />
                      </div>
                    ) : (
                      <div className="flex h-64 items-center justify-center text-xs text-slate-400">
                        Difference map unavailable.
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-[#020C21]/10 bg-[#E6EDF6]/60 p-5 flex flex-col justify-between space-y-4 dark:border-white/10 dark:bg-[#081022]">
                    <div className="space-y-2">
                      <h4 className="text-base font-bold text-[#020C21] dark:text-slate-100">
                        How to read this map
                      </h4>
                      <p className="text-sm leading-relaxed text-[#4D5B77] dark:text-slate-400">
                        Bright spots highlight areas that changed between the two photos. When both photos show the same scene, bright outlines pinpoint edited objects, swapped faces, or airbrushed textures.
                      </p>
                    </div>
                    <dl className="divide-y divide-[#020C21]/10 text-sm dark:divide-white/10">
                      <div className="flex items-center justify-between py-2.5">
                        <dt className="text-[#59627E] dark:text-slate-400">Overall Visual Match</dt>
                        <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                          {result.pixelSimilarityPct}%
                        </dd>
                      </div>
                      <div className="flex items-center justify-between py-2.5">
                        <dt className="text-[#59627E] dark:text-slate-400">Average Pixel Difference</dt>
                        <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                          {result.meanPixelDiffPct}%
                        </dd>
                      </div>
                    </dl>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Observed Differences + Collapsible Technical Details */}
          <div className="tl-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[#020C21] dark:text-slate-100">
                Key Differences Found ({result.differences.length})
              </h3>
              {activeDiffIdx !== null && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => setActiveDiffIdx(null)}
                  className="text-sm font-medium text-[#4A78B0] hover:underline dark:text-[#7EB2EB]"
                >
                  Clear selection
                </motion.button>
              )}
            </div>

            {result.differences.length === 0 ? (
              <p className="text-sm text-[#59627E] dark:text-slate-400">
                No specific regional differences stood out. Check the summary above for overall details.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
                {result.differences.map((diff, idx) => {
                  const active = activeDiffIdx === idx;
                  return (
                    <motion.button
                      key={idx}
                      type="button"
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.985 }}
                      onClick={() => {
                        setActiveDiffIdx(idx);
                        setInspectMode('side-by-side');
                      }}
                      className={`w-full rounded-xl border p-4 text-left transition-colors ${
                        active
                          ? 'border-[#4A78B0]/45 bg-[#4A78B0]/12 dark:border-[#7EB2EB] dark:bg-[#5F88B4]/18'
                          : 'border-[#020C21]/10 bg-[#E6EDF6]/60 hover:border-[#4A78B0]/30 dark:border-white/10 dark:bg-[#081022] dark:hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-bold text-[#020C21] dark:text-slate-100">
                          #{idx + 1} · {diff.area}
                        </span>
                        <span
                          className={`text-xs font-semibold ${
                            diff.significance === 'Suspicious'
                              ? 'text-rose-700 dark:text-rose-300'
                              : diff.significance === 'Consistent'
                              ? 'text-[#1D4E89] dark:text-[#89B8EA]'
                              : 'text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {diff.significance}
                        </span>
                      </div>
                      <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 text-sm">
                        <div>
                          <span className="text-xs font-medium text-[#59627E] dark:text-slate-400">
                            Original Photo
                          </span>
                          <p className="mt-0.5 text-[#4D5B77] dark:text-slate-300">
                            {diff.realObservation}
                          </p>
                        </div>
                        <div>
                          <span className="text-xs font-medium text-[#59627E] dark:text-slate-400">
                            Checked Photo
                          </span>
                          <p className="mt-0.5 text-[#020C21] dark:text-slate-100">
                            {diff.suspiciousObservation}
                          </p>
                        </div>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            )}

            {/* Collapsible Technical Metrics */}
            <div className="border-t border-[#020C21]/10 pt-3 dark:border-white/10">
              <motion.button
                type="button"
                whileTap={{ scale: 0.99 }}
                onClick={() => setShowTechnicalDetails((v) => !v)}
                aria-expanded={showTechnicalDetails}
                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-sm font-semibold text-[#4D5B77] hover:bg-[#E6EDF6]/65 hover:text-[#020C21] dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white transition-colors"
              >
                <span>Technical Details (Pixel, Noise &amp; Camera Info)</span>
                <motion.span
                  animate={{ rotate: showTechnicalDetails ? 180 : 0 }}
                  transition={{ duration: 0.2 }}
                >
                  <ChevronDown className="h-4 w-4" />
                </motion.span>
              </motion.button>

              <AnimatePresence initial={false}>
                {showTechnicalDetails && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.22 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-[#020C21]/10 text-[#59627E] dark:border-white/10 dark:text-slate-400">
                            <th className="pb-2 font-semibold">Metric</th>
                            <th className="pb-2 font-semibold">Original Photo</th>
                            <th className="pb-2 font-semibold">Checked Photo</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#020C21]/10 dark:divide-white/10">
                          <tr>
                            <td className="py-2.5 text-[#59627E] dark:text-slate-400">
                              Dimensions &amp; Type
                            </td>
                            <td className="py-2.5 font-mono tabular-nums text-[#020C21] dark:text-slate-100">
                              {result.realImage.width}×{result.realImage.height} ·{' '}
                              {result.realImage.format.toUpperCase()}
                            </td>
                            <td className="py-2.5 font-mono tabular-nums text-[#020C21] dark:text-slate-100">
                              {result.suspiciousImage.width}×{result.suspiciousImage.height} ·{' '}
                              {result.suspiciousImage.format.toUpperCase()}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2.5 text-[#59627E] dark:text-slate-400">
                              High-Frequency Detail
                            </td>
                            <td className="py-2.5 font-mono tabular-nums text-[#020C21] dark:text-slate-100">
                              {result.realImage.fftMetrics
                                ? `${(result.realImage.fftMetrics.highFreqEnergyRatio * 100).toFixed(1)}%`
                                : 'N/A'}
                            </td>
                            <td className="py-2.5 font-mono tabular-nums text-[#020C21] dark:text-slate-100">
                              {result.suspiciousImage.fftMetrics
                                ? `${(result.suspiciousImage.fftMetrics.highFreqEnergyRatio * 100).toFixed(1)}%`
                                : 'N/A'}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2.5 text-[#59627E] dark:text-slate-400">
                              Upscaling Grid Peak
                            </td>
                            <td className="py-2.5 font-mono tabular-nums text-[#020C21] dark:text-slate-100">
                              {result.realImage.fftMetrics
                                ? `${result.realImage.fftMetrics.periodicGridPeakRatio}x`
                                : 'N/A'}
                            </td>
                            <td className="py-2.5 font-mono tabular-nums text-[#020C21] dark:text-slate-100">
                              {result.suspiciousImage.fftMetrics
                                ? `${result.suspiciousImage.fftMetrics.periodicGridPeakRatio}x`
                                : 'N/A'}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2.5 text-[#59627E] dark:text-slate-400">
                              Pixel Noise Mean
                            </td>
                            <td className="py-2.5 font-mono tabular-nums text-[#020C21] dark:text-slate-100">
                              {result.realImage.laplacianMean ?? 'N/A'}
                            </td>
                            <td className="py-2.5 font-mono tabular-nums text-[#020C21] dark:text-slate-100">
                              {result.suspiciousImage.laplacianMean ?? 'N/A'}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2.5 text-[#59627E] dark:text-slate-400">
                              Compression Score (Avg / Peak)
                            </td>
                            <td className="py-2.5 font-mono tabular-nums text-[#020C21] dark:text-slate-100">
                              {result.realImage.elaMeanDelta} / {result.realImage.elaMaxDelta}
                            </td>
                            <td className="py-2.5 font-mono tabular-nums text-[#020C21] dark:text-slate-100">
                              {result.suspiciousImage.elaMeanDelta} / {result.suspiciousImage.elaMaxDelta}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2.5 text-[#59627E] dark:text-slate-400">
                              Camera Info
                            </td>
                            <td className="py-2.5 text-[#4D5B77] dark:text-slate-300">
                              {result.realImage.cameraLabel || 'Not saved'}
                            </td>
                            <td className="py-2.5 text-[#4D5B77] dark:text-slate-300">
                              {result.suspiciousImage.cameraLabel || 'Not saved'}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2.5 text-[#59627E] dark:text-slate-400">
                              AI Generator Tags
                            </td>
                            <td className="py-2.5 text-[#4D5B77] dark:text-slate-300">
                              {result.realImage.provenance.aiGeneratorSignatures.length > 0
                                ? result.realImage.provenance.aiGeneratorSignatures.join(', ')
                                : 'None'}
                            </td>
                            <td className="py-2.5 text-[#4D5B77] dark:text-slate-300">
                              {result.suspiciousImage.provenance.aiGeneratorSignatures.length > 0
                                ? result.suspiciousImage.provenance.aiGeneratorSignatures.join(', ')
                                : 'None'}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}

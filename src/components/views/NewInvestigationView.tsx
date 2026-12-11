import {
  Columns2,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Layers,
  Loader2,
  Play,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, ensureServerReady } from '../../lib/api';
import {
  extractAudioFeatures,
  ExtractedAudioData,
  ExtractedVideoData,
  extractVideoKeyframes,
} from '../../lib/mediaExtractor';
import { EvidenceModality, InvestigationDetail } from '../../types/forensics';

interface StagedFile {
  id: string;
  file: File;
  modality: EvidenceModality;
  previewUrl: string | null;
  statusText: string;
  videoData?: ExtractedVideoData;
  audioData?: ExtractedAudioData | null;
}

const ACCEPTED_EXTS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.mp4',
  '.mov',
  '.avi',
  '.mp3',
  '.wav',
  '.m4a',
  '.txt',
  '.pdf',
  '.docx',
];

function detectModality(filename: string): EvidenceModality | null {
  const lower = filename.toLowerCase();
  if (/\.(jpg|jpeg|png|webp)$/.test(lower)) return 'image';
  if (/\.(mp4|mov|avi)$/.test(lower)) return 'video';
  if (/\.(mp3|wav|m4a)$/.test(lower)) return 'audio';
  if (/\.(txt|pdf|docx)$/.test(lower)) return 'text';
  return null;
}

function friendlyModalityName(m: EvidenceModality): string {
  if (m === 'image') return 'Photo';
  if (m === 'video') return 'Video';
  if (m === 'audio') return 'Audio';
  return 'Document';
}

export function NewInvestigationView({
  initialFiles = [],
  onConsumedInitialFiles,
  onSwitchToCompare,
  onInvestigationCreated,
}: {
  initialFiles?: File[];
  onConsumedInitialFiles?: () => void;
  onSwitchToCompare?: () => void;
  onInvestigationCreated: (inv: InvestigationDetail) => void;
}) {
  const { user } = useAuth();
  const [title, setTitle] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [progressStage, setProgressStage] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!submitting) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [submitting]);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    setErrorMsg(null);
    const list = Array.from(files);

    for (const file of list) {
      const modality = detectModality(file.name);
      if (!modality) {
        setErrorMsg(
          `Unsupported file "${file.name}". Please choose a photo, video, audio clip, or document.`
        );
        continue;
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
          // Keep original handle
        }
      }

      const id = `${safeFile.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const previewUrl =
        modality === 'image' || modality === 'video' ? URL.createObjectURL(safeFile) : null;

      const initial: StagedFile = {
        id,
        file: safeFile,
        modality,
        previewUrl,
        statusText:
          modality === 'video'
            ? 'Preparing video frames...'
            : modality === 'audio'
            ? 'Preparing audio...'
            : 'Ready to check',
      };

      setStagedFiles((prev) => [...prev, initial]);

      if (modality === 'video') {
        const videoData = await extractVideoKeyframes(safeFile, 6);
        setStagedFiles((prev) =>
          prev.map((s) =>
            s.id === id
              ? {
                  ...s,
                  videoData,
                  statusText:
                    videoData.keyframes.length > 0
                      ? `${videoData.keyframes.length} moments · ${videoData.durationSec.toFixed(1)}s`
                      : 'Video ready',
                }
              : s
          )
        );
      } else if (modality === 'audio') {
        const audioData = await extractAudioFeatures(safeFile);
        setStagedFiles((prev) =>
          prev.map((s) =>
            s.id === id
              ? {
                  ...s,
                  audioData,
                  statusText: audioData
                    ? `${audioData.durationSec.toFixed(1)}s audio`
                    : 'Audio ready',
                }
              : s
          )
        );
      }
    }
  }, []);

  useEffect(() => {
    if (initialFiles && initialFiles.length > 0) {
      void addFiles(initialFiles);
      if (onConsumedInitialFiles) onConsumedInitialFiles();
    }
  }, [initialFiles, addFiles, onConsumedInitialFiles]);

  const removeStagedFile = (id: string) => {
    setStagedFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const clearAllStaged = () => {
    setStagedFiles((prev) => {
      for (const f of prev) {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      }
      return [];
    });
  };

  const handleClearForm = () => {
    setTitle('');
    setPastedText('');
    setErrorMsg(null);
    clearAllStaged();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files?.length) {
      void addFiles(e.dataTransfer.files);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (stagedFiles.length === 0 && !pastedText.trim()) {
      setErrorMsg('Add a file or paste some text before starting a check.');
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    setProgressStage('Uploading your files...');

    try {
      const formData = new FormData();
      formData.append('title', title.trim() || `Media Check (${new Date().toLocaleDateString()})`);
      formData.append('description', '');
      if (pastedText.trim()) {
        formData.append('pastedTextTitle', 'pasted-notes.txt');
        formData.append('pastedText', pastedText.trim());
      }

      const clientMetaPayload = stagedFiles.map((s) => ({
        filename: s.file.name,
        durationSec: s.videoData?.durationSec ?? s.audioData?.durationSec ?? 0,
        width: s.videoData?.width ?? 0,
        height: s.videoData?.height ?? 0,
        keyframes: s.videoData?.keyframes ?? [],
        acousticFeatures: s.audioData ?? null,
      }));
      formData.append('clientMetadata', JSON.stringify(clientMetaPayload));

      for (const item of stagedFiles) {
        formData.append('files', item.file);
      }

      setProgressStage('Connecting to server...');
      const readiness = await ensureServerReady(12_000);
      if (readiness === 'auth_redirect') {
        throw new Error(
          'Your preview session expired. Please click Reload at the top of the preview bar, then try again.'
        );
      }
      if (readiness === 'timeout') {
        throw new Error(
          'Server is still waking up. Please wait a moment and click Check Now again.'
        );
      }

      setProgressStage('Checking for signs of AI or editing...');
      const res = await apiFetch<{ investigation: InvestigationDetail }>(
        user,
        '/api/investigations/analyze',
        {
          method: 'POST',
          body: formData,
        }
      );

      onInvestigationCreated(res.investigation);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Check failed. Please verify your files and try again.');
    } finally {
      setSubmitting(false);
      setProgressStage('');
    }
  };

  const iconForModality = (m: EvidenceModality) => {
    if (m === 'image') return FileImage;
    if (m === 'video') return FileVideo;
    if (m === 'audio') return FileAudio;
    return FileText;
  };

  const totalItemsQueued = stagedFiles.length + (pastedText.trim() ? 1 : 0);

  return (
    <form onSubmit={handleSubmit} className="space-y-7">
      {/* Header & Mode Switcher */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#020C21] dark:text-slate-50">
            Check Media &amp; Text
          </h1>
          <p className="mt-1.5 max-w-2xl text-[15px] text-[#4D5B77] dark:text-slate-400">
            Drop a photo, video, voice clip, document, or paste text to see if it looks genuine or AI-generated.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-white/85 bg-white/75 backdrop-blur-xl p-1.5 shadow-[0_8px_24px_rgba(28,52,92,0.06)] dark:border-white/10 dark:bg-[#0D172E]/85">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#0F1B31] px-4 py-2 text-sm font-semibold text-white dark:bg-[#5F88B4] dark:text-white whitespace-nowrap shrink-0">
            <Layers className="h-4 w-4" />
            <span>Check Any Files</span>
          </span>
          {onSwitchToCompare && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={onSwitchToCompare}
              className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-[#4D5B77] hover:bg-white hover:text-[#020C21] dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Columns2 className="h-4 w-4" />
              <span>Compare Two Photos</span>
            </motion.button>
          )}
        </div>
      </div>

      {/* Balanced Two-Column Studio Canvas */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* Left Column: Upload Dropzone & Staged Files */}
        <div className="tl-card flex flex-col justify-between p-6 sm:p-7 lg:col-span-7">
          <div className="flex flex-1 flex-col">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-[#020C21] dark:text-slate-100">
                Upload Files
              </h2>
              {stagedFiles.length > 0 && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={clearAllStaged}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#59627E] hover:text-rose-700 dark:text-slate-400 dark:hover:text-rose-300 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Remove all</span>
                </motion.button>
              )}
            </div>

            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`mt-4 flex flex-1 min-h-[280px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-all ${
                dragActive
                  ? 'scale-[1.01] border-[#4A78B0] bg-[#4A78B0]/12 dark:border-[#7EB2EB] dark:bg-[#5F88B4]/15'
                  : 'border-[#020C21]/18 bg-[#E6EDF6]/55 hover:border-[#4A78B0]/60 hover:bg-[#E6EDF6]/90 dark:border-white/15 dark:bg-[#081022] dark:hover:border-[#7EB2EB]/50'
              }`}
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#4A78B0]/14 text-[#1D4E89] dark:bg-[#5F88B4]/20 dark:text-[#89B8EA]">
                <UploadCloud className="h-7 w-7" />
              </div>
              <p className="mt-4 text-lg font-semibold text-[#020C21] dark:text-slate-100">
                Drop files here or click to browse
              </p>
              <p className="mt-1.5 text-[15px] text-[#4D5B77] dark:text-slate-400">
                Photos, videos, voice clips, or documents
              </p>
              <input
                type="file"
                multiple
                accept={ACCEPTED_EXTS.join(',')}
                onChange={(e) => {
                  if (e.target.files?.length) void addFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
          </div>

          {/* Only display queued files once the user adds something */}
          <AnimatePresence initial={false}>
            {stagedFiles.length > 0 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <div className="mt-5 space-y-2.5 border-t border-[#020C21]/10 pt-5 dark:border-white/10">
                  <p className="text-sm font-semibold text-[#020C21] dark:text-slate-200">
                    Added ({stagedFiles.length})
                  </p>
                  <div className="max-h-60 space-y-2.5 overflow-y-auto pr-1">
                    {stagedFiles.map((item) => {
                      const Icon = iconForModality(item.modality);
                      return (
                        <motion.div
                          key={item.id}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.16 }}
                          className="flex items-center gap-3.5 rounded-2xl border border-[#020C21]/10 bg-[#E6EDF6]/65 p-3 dark:border-white/10 dark:bg-[#081022]"
                        >
                          {item.modality === 'image' && item.previewUrl ? (
                            <img
                              src={item.previewUrl}
                              alt={item.file.name}
                              className="h-11 w-11 shrink-0 rounded-xl border border-white/80 object-cover dark:border-white/15"
                            />
                          ) : (
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#020C21]/10 bg-white text-[#1D4E89] dark:border-white/10 dark:bg-[#0D172E] dark:text-[#7EB2EB]">
                              <Icon className="h-5 w-5" />
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[15px] font-semibold text-[#020C21] dark:text-slate-100">
                              {item.file.name}
                            </p>
                            <p className="text-xs text-[#4D5B77] dark:text-slate-400">
                              {friendlyModalityName(item.modality)} · {item.statusText}
                            </p>
                          </div>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.9 }}
                            onClick={() => removeStagedFile(item.id)}
                            aria-label={`Remove ${item.file.name}`}
                            className="rounded-lg p-2 text-[#59627E] hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-500/15 dark:hover:text-rose-300 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </motion.button>
                        </motion.div>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right Column: Paste Text & Run Check */}
        <div className="tl-card flex flex-col justify-between gap-5 p-6 sm:p-7 lg:col-span-5">
          <div className="space-y-5">
            <div>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-[#020C21] dark:text-slate-100">
                  Or Paste Text
                </h2>
                {pastedText && (
                  <button
                    type="button"
                    onClick={() => setPastedText('')}
                    className="text-sm font-medium text-[#1D4E89] hover:text-[#4A78B0] dark:text-[#7EB2EB] dark:hover:text-[#9FC7F4]"
                  >
                    Clear text
                  </button>
                )}
              </div>
              <textarea
                rows={7}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Paste any article, message, or post caption you want checked..."
                className="mt-3 w-full rounded-2xl border border-[#020C21]/12 bg-[#E6EDF6]/65 px-4 py-3 text-[15px] leading-relaxed text-[#020C21] placeholder-[#59627E] focus:border-[#4A78B0] focus:bg-white focus:outline-none dark:border-white/12 dark:bg-[#081022] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-[#7EB2EB] transition-colors"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#020C21] dark:text-slate-300">
                Title (Optional)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Profile photo or news post"
                className="mt-2 w-full rounded-xl border border-[#020C21]/12 bg-[#E6EDF6]/65 px-4 py-2.5 text-[15px] text-[#020C21] placeholder-[#59627E] focus:border-[#4A78B0] focus:bg-white focus:outline-none dark:border-white/12 dark:bg-[#081022] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-[#7EB2EB] transition-colors"
              />
            </div>
          </div>

          <div className="space-y-3 border-t border-[#020C21]/10 pt-5 dark:border-white/10">
            {errorMsg && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/85 p-3.5 text-sm text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <motion.button
                type="submit"
                whileHover={{ y: -1.5 }}
                whileTap={{ scale: 0.96 }}
                disabled={submitting}
                className="flex flex-1 items-center justify-center gap-2 rounded-full bg-[#0F1B31] px-6 py-3.5 text-[15px] font-semibold text-white shadow-[0_10px_24px_rgba(15,27,49,0.22)] hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:text-white dark:hover:bg-[#729BC7] transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4.5 w-4.5 animate-spin" />
                    <span className="truncate">
                      {progressStage || 'Checking...'} ({elapsedSec}s)
                    </span>
                  </>
                ) : (
                  <>
                    <Play className="h-4.5 w-4.5 fill-current" />
                    <span>
                      {totalItemsQueued > 0
                        ? `Check ${totalItemsQueued} ${totalItemsQueued === 1 ? 'Item' : 'Items'}`
                        : 'Check Now'}
                    </span>
                  </>
                )}
              </motion.button>

              {(totalItemsQueued > 0 || title.trim().length > 0) && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  disabled={submitting}
                  onClick={handleClearForm}
                  className="rounded-full border border-[#020C21]/12 bg-[#E6EDF6]/65 px-5 py-3.5 text-sm font-semibold text-[#020C21] hover:bg-white disabled:opacity-50 dark:border-white/15 dark:bg-[#081022] dark:text-slate-200 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
                >
                  Clear
                </motion.button>
              )}
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}

import { ChevronDown, Clock, Film, Pause, Play } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EvidenceItem, ForensicFinding } from '../../types/forensics';
import { AiProbabilityMeter, ClassificationBadge, ExplainableFindingCard } from '../ForensicBadges';

export function VideoForensicsView({
  videos,
  onGoToUpload,
}: {
  videos: Array<EvidenceItem & { findings?: ForensicFinding[] }>;
  onGoToUpload: () => void;
}) {
  const [selectedId, setSelectedId] = useState<number | null>(videos[0]?.id ?? null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.25 | 1.5>(1);
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);
  const [activeFindingId, setActiveFindingId] = useState<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (videos.length > 0 && !videos.some((v) => v.id === selectedId)) {
      setSelectedId(videos[0].id);
    }
  }, [videos, selectedId]);

  const current = videos.find((v) => v.id === selectedId) ?? videos[0];

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, current?.id]);

  const keyframes = useMemo(() => {
    const raw = current?.metadataJson?.keyframes;
    return Array.isArray(raw)
      ? (raw as Array<{
          frameIndex: number;
          timestampSec: number;
          dataUrl: string;
        }>)
      : [];
  }, [current]);

  const activeFrameIndex = useMemo(() => {
    if (keyframes.length === 0) return null;
    let closest = keyframes[0];
    let minDiff = Math.abs(currentTime - keyframes[0].timestampSec);
    for (const f of keyframes) {
      const diff = Math.abs(currentTime - f.timestampSec);
      if (diff < minDiff) {
        minDiff = diff;
        closest = f;
      }
    }
    return closest.frameIndex;
  }, [keyframes, currentTime]);

  if (videos.length === 0 || !current) {
    return (
      <div className="tl-card border-dashed p-12 text-center">
        <h3 className="text-lg font-bold text-[#020C21] dark:text-slate-100">No Videos Yet</h3>
        <p className="mt-2 text-[15px] text-[#4D5B77] dark:text-slate-400">
          Upload MP4, MOV, or AVI videos in a new check to inspect individual frames, facial movement, and unusual moments.
        </p>
        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.95 }}
          onClick={onGoToUpload}
          className="mt-6 rounded-full bg-[#0F1B31] px-6 py-3 text-[15px] font-semibold text-white shadow-[0_8px_20px_rgba(15,27,49,0.2)] hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:text-white dark:hover:bg-[#729BC7] transition-colors"
        >
          Upload Videos
        </motion.button>
      </div>
    );
  }

  const findings = current.findings ?? [];
  const meta = current.metadataJson ?? {};
  const detectionLabel = typeof meta.detectionLabel === 'string' ? meta.detectionLabel : undefined;
  const aiProbability = typeof meta.aiProbability === 'number' ? meta.aiProbability : null;
  const temporalSignals = (meta.temporalSignals as Record<string, any> | undefined) ?? null;
  const frameAnalysis = Array.isArray(meta.frameAnalysis)
    ? (meta.frameAnalysis as Array<{
        frameIndex: number;
        timestampSec: number;
        observation: string;
        suspicious: boolean;
      }>)
    : [];
  const provenance = (meta.provenance as Record<string, any> | undefined) ?? null;

  const seekTo = (sec?: number) => {
    if (typeof sec !== 'number' || !videoRef.current) return;
    videoRef.current.currentTime = Math.max(0, sec);
    setCurrentTime(Math.max(0, sec));
    void videoRef.current.play().catch(() => {});
  };

  const togglePlayPause = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  return (
    <div className="space-y-5">
      {videos.length > 1 && (
        <div className="tl-card flex flex-wrap items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-3">
            <label className="text-sm font-semibold text-[#4D5B77] dark:text-slate-300">
              Video File
            </label>
            <select
              value={current.id}
              onChange={(e) => {
                setSelectedId(Number(e.target.value));
                setCurrentTime(0);
                setActiveFindingId(null);
              }}
              className="rounded-xl border border-[#020C21]/12 bg-[#E6EDF6]/60 px-3.5 py-2 text-[15px] font-medium text-[#020C21] focus:border-[#4A78B0] focus:bg-white focus:outline-none dark:border-white/12 dark:bg-[#081022] dark:text-slate-100 dark:focus:border-[#7EB2EB]"
            >
              {videos.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.filename}
                </option>
              ))}
            </select>
          </div>

          <ClassificationBadge
            classification={current.classification}
            confidence={current.confidence}
            detectionLabel={detectionLabel}
          />
        </div>
      )}

      {/* Authenticity Estimate */}
      <AiProbabilityMeter
        detectionLabel={detectionLabel}
        aiProbability={aiProbability}
        confidence={current.confidence}
      />

      {/* Player & Video Info */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="tl-card p-6 lg:col-span-8">
          <video
            ref={videoRef}
            src={current.storagePath}
            controls
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            className="max-h-[420px] w-full rounded-xl border border-white/10 bg-[#070E1F]"
          />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.94 }}
                onClick={togglePlayPause}
                className="inline-flex items-center gap-2 rounded-full bg-[#0F1B31] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:hover:bg-[#729BC7] transition-colors"
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </motion.button>

              <div className="inline-flex items-center gap-1 rounded-full border border-[#020C21]/10 bg-[#E6EDF6]/75 p-1 dark:border-white/10 dark:bg-[#081022]">
                {([1, 1.25, 1.5] as const).map((rate) => {
                  const active = playbackRate === rate;
                  return (
                    <motion.button
                      key={rate}
                      type="button"
                      whileTap={{ scale: 0.92 }}
                      onClick={() => setPlaybackRate(rate)}
                      className={`relative rounded-full px-3 py-1 font-mono text-xs font-semibold transition-colors ${
                        active
                          ? 'text-white'
                          : 'text-[#4D5B77] hover:text-[#020C21] dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="video-speed-pill"
                          transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                          className="absolute inset-0 rounded-full bg-[#0F1B31] shadow-sm dark:bg-[#5F88B4]"
                        />
                      )}
                      <span className="relative z-10">{rate}×</span>
                    </motion.button>
                  );
                })}
              </div>
            </div>

            <span className="font-mono text-sm tabular-nums text-[#59627E] dark:text-slate-400">
              {currentTime.toFixed(1)}s / {Number(meta.durationSec ?? 0).toFixed(1)}s
            </span>
          </div>

          <p className="mt-4 text-[15px] leading-relaxed text-[#4D5B77] dark:text-slate-300">
            {current.technicalSummary}
          </p>
        </div>

        <div className="space-y-5 lg:col-span-4">
          <div className="tl-card p-6">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#020C21] dark:text-slate-100">
              <Film className="h-4 w-4 text-[#4A78B0] dark:text-[#7EB2EB]" />
              Video Overview
            </h3>
            <dl className="mt-4 divide-y divide-[#020C21]/10 text-sm dark:divide-white/10">
              <div className="flex justify-between py-2.5">
                <dt className="text-[#59627E] dark:text-slate-400">Length</dt>
                <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                  {Number(meta.durationSec ?? 0).toFixed(1)} seconds
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-[#59627E] dark:text-slate-400">Resolution</dt>
                <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                  {Number(meta.width ?? 0)} × {Number(meta.height ?? 0)}
                  {meta.fps ? ` · ${meta.fps} fps` : ''}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-[#59627E] dark:text-slate-400">Frames Checked</dt>
                <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                  {keyframes.length} moments
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-[#59627E] dark:text-slate-400">Content Credentials</dt>
                <dd className="font-medium text-[#020C21] dark:text-slate-200">
                  {provenance?.hasC2paCredentials ? 'Included' : 'Not included'}
                </dd>
              </div>
            </dl>

            <div className="mt-4 border-t border-[#020C21]/10 pt-3 dark:border-white/10">
              <motion.button
                type="button"
                whileTap={{ scale: 0.99 }}
                onClick={() => setShowTechnicalDetails((v) => !v)}
                aria-expanded={showTechnicalDetails}
                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-sm font-semibold text-[#4D5B77] hover:bg-[#E6EDF6]/65 hover:text-[#020C21] dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white transition-colors"
              >
                <span>Technical Details</span>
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
                    <dl className="mt-2 divide-y divide-[#020C21]/10 text-sm dark:divide-white/10">
                      <div className="flex justify-between py-2">
                        <dt className="text-[#59627E] dark:text-slate-400">Container</dt>
                        <dd className="font-mono font-semibold text-[#020C21] dark:text-slate-100">
                          {String(meta.containerType ?? 'Unknown')}
                        </dd>
                      </div>
                      <div className="flex justify-between py-2">
                        <dt className="text-[#59627E] dark:text-slate-400">Frame Jump (Max)</dt>
                        <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                          {temporalSignals ? `${temporalSignals.maxMadJump}` : '—'}
                        </dd>
                      </div>
                      <div className="flex justify-between py-2">
                        <dt className="text-[#59627E] dark:text-slate-400">Lighting Jitter</dt>
                        <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                          {temporalSignals ? `${temporalSignals.luminanceJitter}` : '—'}
                        </dd>
                      </div>
                      <div className="flex justify-between py-2">
                        <dt className="text-[#59627E] dark:text-slate-400">Spectral Variance</dt>
                        <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                          {temporalSignals ? `${temporalSignals.fftRatioVariance}` : '—'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3 py-2">
                        <dt className="text-[#59627E] shrink-0 dark:text-slate-400">Export App</dt>
                        <dd className="truncate font-mono text-[#020C21] dark:text-slate-200">
                          {Array.isArray(meta.detectedEncoderStrings) &&
                          meta.detectedEncoderStrings.length > 0
                            ? (meta.detectedEncoderStrings as string[]).join(', ')
                            : 'None found'}
                        </dd>
                      </div>
                    </dl>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Keyframes Strip */}
      <div className="tl-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#020C21] dark:text-slate-100">
            Key Moments (Click any frame to jump there)
          </h3>
          <span className="text-sm text-[#59627E] dark:text-slate-400">
            {keyframes.length} sampled scenes
          </span>
        </div>

        {keyframes.length === 0 ? (
          <p className="mt-4 text-sm text-[#59627E] dark:text-slate-400">
            Could not preview individual frames for this video format.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-3.5 sm:grid-cols-4">
            {keyframes.map((frame) => {
              const fa = frameAnalysis.find((a) => a.frameIndex === frame.frameIndex);
              const isNearPlayhead = activeFrameIndex === frame.frameIndex;
              return (
                <motion.button
                  key={frame.frameIndex}
                  type="button"
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => seekTo(frame.timestampSec)}
                  className={`group relative overflow-hidden rounded-xl border text-left transition-colors ${
                    isNearPlayhead
                      ? 'border-[#4A78B0] bg-[#4A78B0]/12 ring-2 ring-[#4A78B0]/40 dark:border-[#7EB2EB] dark:bg-[#5F88B4]/18 dark:ring-[#7EB2EB]/40'
                      : fa?.suspicious
                      ? 'border-rose-300 bg-rose-50/60 hover:border-rose-500 dark:border-rose-500/40 dark:bg-rose-500/10 dark:hover:border-rose-400'
                      : 'border-[#020C21]/10 bg-[#E6EDF6]/60 hover:border-[#4A78B0] dark:border-white/10 dark:bg-[#081022] dark:hover:border-[#7EB2EB]'
                  }`}
                >
                  <div className="relative">
                    <img
                      src={frame.dataUrl}
                      alt={`Frame ${frame.frameIndex} at ${frame.timestampSec}s`}
                      className="aspect-video w-full object-cover bg-[#070E1F]"
                    />
                    {isNearPlayhead && (
                      <span className="absolute right-2 top-2 rounded-full bg-[#0F1B31]/90 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                        Current
                      </span>
                    )}
                  </div>
                  <div className="px-3.5 py-2.5">
                    <div className="flex items-center justify-between font-mono text-xs font-semibold tabular-nums text-[#020C21] group-hover:text-[#1D4E89] dark:text-slate-200 dark:group-hover:text-[#7EB2EB]">
                      <span>Frame {frame.frameIndex + 1}</span>
                      <span>{frame.timestampSec.toFixed(2)}s</span>
                    </div>
                    {fa?.observation && (
                      <p className="mt-1 line-clamp-2 text-xs text-[#4D5B77] dark:text-slate-400">
                        {fa.observation}
                      </p>
                    )}
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
      </div>

      {/* Findings */}
      <div className="tl-card p-6">
        <h3 className="flex items-center gap-2 text-base font-bold text-[#020C21] dark:text-slate-100">
          <Clock className="h-4 w-4 text-[#4A78B0] dark:text-[#7EB2EB]" />
          What Was Found in the Video
        </h3>
        <div className="mt-4 space-y-3">
          {findings.length === 0 ? (
            <p className="text-sm text-[#59627E] dark:text-slate-400">
              No unusual video issues found.
            </p>
          ) : (
            findings.map((f) => (
              <ExplainableFindingCard
                key={f.id}
                finding={f}
                active={activeFindingId === f.id}
                onSelect={() => {
                  setActiveFindingId(f.id);
                  if (typeof f.regionJson?.startSec === 'number') {
                    seekTo(f.regionJson.startSec);
                  }
                }}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}

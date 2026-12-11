import { AudioLines, ChevronDown, Pause, Play, Search, Volume2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useRef, useState } from 'react';
import { EvidenceItem, ForensicFinding } from '../../types/forensics';
import { AiProbabilityMeter, ClassificationBadge, ExplainableFindingCard } from '../ForensicBadges';

export function AudioForensicsView({
  audios,
  onGoToUpload,
}: {
  audios: Array<EvidenceItem & { findings?: ForensicFinding[] }>;
  onGoToUpload: () => void;
}) {
  const [selectedId, setSelectedId] = useState<number | null>(audios[0]?.id ?? null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.25 | 1.5>(1);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [transcriptQuery, setTranscriptQuery] = useState('');
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);
  const [activeFindingId, setActiveFindingId] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const waveContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (audios.length > 0 && !audios.some((a) => a.id === selectedId)) {
      setSelectedId(audios[0].id);
    }
  }, [audios, selectedId]);

  const current = audios.find((a) => a.id === selectedId) ?? audios[0];

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, current?.id]);

  if (audios.length === 0 || !current) {
    return (
      <div className="tl-card border-dashed p-12 text-center">
        <h3 className="text-lg font-bold text-[#020C21] dark:text-slate-100">No Audio Yet</h3>
        <p className="mt-2 text-[15px] text-[#4D5B77] dark:text-slate-400">
          Upload MP3, WAV, or M4A recordings in a new check to inspect the waveform, spoken words, and signs of voice cloning.
        </p>
        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.95 }}
          onClick={onGoToUpload}
          className="mt-6 rounded-full bg-[#0F1B31] px-6 py-3 text-[15px] font-semibold text-white shadow-[0_8px_20px_rgba(15,27,49,0.2)] hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:text-white dark:hover:bg-[#729BC7] transition-colors"
        >
          Upload Audio
        </motion.button>
      </div>
    );
  }

  const findings = current.findings ?? [];
  const meta = current.metadataJson ?? {};
  const detectionLabel = typeof meta.detectionLabel === 'string' ? meta.detectionLabel : undefined;
  const aiProbability = typeof meta.aiProbability === 'number' ? meta.aiProbability : null;
  const provenance = (meta.provenance as Record<string, any> | undefined) ?? null;

  const peaks = Array.isArray(meta.waveformPeaks)
    ? (meta.waveformPeaks as number[])
    : Array.from({ length: 64 }, () => 0.2);

  const durationSec = Number(meta.durationSec ?? 0);
  const timedFindings = findings.filter((f) => typeof f.regionJson?.startSec === 'number');

  const seekAudio = (sec: number, autoPlay = true) => {
    const clamped = Math.max(0, durationSec > 0 ? Math.min(durationSec, sec) : sec);
    setCurrentTime(clamped);
    if (!audioRef.current) return;
    audioRef.current.currentTime = clamped;
    if (autoPlay) {
      void audioRef.current.play().catch(() => {});
    }
  };

  const togglePlayPause = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const timeFromPointer = (clientX: number): number | null => {
    const el = waveContainerRef.current;
    if (!el || durationSec <= 0) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * durationSec;
  };

  const handleWavePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const t = timeFromPointer(e.clientX);
    if (t === null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsScrubbing(true);
    seekAudio(t, true);
  };

  const handleWavePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const t = timeFromPointer(e.clientX);
    setHoverTime(t);
    if (isScrubbing && t !== null) {
      seekAudio(t, false);
    }
  };

  const renderTranscript = () => {
    const text = current.extractedText || '';
    if (!text) {
      return (
        <span className="text-[#59627E] dark:text-slate-500">
          No spoken words found in this recording.
        </span>
      );
    }
    const q = transcriptQuery.trim();
    if (!q) return text;
    const lower = text.toLowerCase();
    const qLower = q.toLowerCase();
    const parts: React.ReactNode[] = [];
    let cursor = 0;
    let idx = lower.indexOf(qLower, cursor);
    let key = 0;
    while (idx !== -1) {
      if (idx > cursor) parts.push(text.slice(cursor, idx));
      parts.push(
        <mark
          key={key++}
          className="rounded bg-amber-200 px-1 text-[#020C21] dark:bg-amber-400/35 dark:text-amber-100"
        >
          {text.slice(idx, idx + q.length)}
        </mark>
      );
      cursor = idx + q.length;
      idx = lower.indexOf(qLower, cursor);
    }
    if (cursor < text.length) parts.push(text.slice(cursor));
    return parts;
  };

  const playheadPct = durationSec > 0 ? Math.min(100, Math.max(0, (currentTime / durationSec) * 100)) : 0;

  return (
    <div className="space-y-5">
      {audios.length > 1 && (
        <div className="tl-card flex flex-wrap items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-3">
            <label className="text-sm font-semibold text-[#4D5B77] dark:text-slate-300">
              Recording
            </label>
            <select
              value={current.id}
              onChange={(e) => {
                setSelectedId(Number(e.target.value));
                setCurrentTime(0);
                setActiveFindingId(null);
                setTranscriptQuery('');
              }}
              className="rounded-xl border border-[#020C21]/12 bg-[#E6EDF6]/60 px-3.5 py-2 text-[15px] font-medium text-[#020C21] focus:border-[#4A78B0] focus:bg-white focus:outline-none dark:border-white/12 dark:bg-[#081022] dark:text-slate-100 dark:focus:border-[#7EB2EB]"
            >
              {audios.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.filename}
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

      {/* Interactive Scrubbable Waveform & Player */}
      <div className="tl-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <motion.button
              type="button"
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.92 }}
              onClick={togglePlayPause}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#0F1B31] text-white shadow-sm hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:hover:bg-[#729BC7] transition-colors"
              aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
            </motion.button>
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-[#020C21] dark:text-slate-100">
                <AudioLines className="h-4 w-4 text-[#4A78B0] dark:text-[#7EB2EB]" />
                Interactive Waveform
              </h3>
              <p className="text-xs text-[#59627E] dark:text-slate-400">
                Click or drag anywhere on the bars to jump
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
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
                        layoutId="audio-speed-pill"
                        transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                        className="absolute inset-0 rounded-full bg-[#0F1B31] shadow-sm dark:bg-[#5F88B4]"
                      />
                    )}
                    <span className="relative z-10">{rate}×</span>
                  </motion.button>
                );
              })}
            </div>

            <span className="font-mono text-sm tabular-nums text-[#59627E] dark:text-slate-400">
              {hoverTime !== null ? `${hoverTime.toFixed(1)}s` : `${currentTime.toFixed(1)}s`} /{' '}
              {durationSec > 0 ? `${durationSec.toFixed(1)}s` : '—'}
            </span>
          </div>
        </div>

        <div className="relative mt-4 rounded-xl border border-white/10 bg-[#070E1F] p-4">
          <div
            ref={waveContainerRef}
            onPointerDown={handleWavePointerDown}
            onPointerMove={handleWavePointerMove}
            onPointerUp={() => setIsScrubbing(false)}
            onPointerCancel={() => setIsScrubbing(false)}
            onPointerLeave={() => {
              setHoverTime(null);
              setIsScrubbing(false);
            }}
            className="relative flex h-28 cursor-pointer touch-none select-none items-center gap-[3px]"
          >
            {peaks.map((peak, idx) => {
              const barTime = durationSec > 0 ? (idx / peaks.length) * durationSec : 0;
              const isFlagged = timedFindings.some((f) => {
                const start = f.regionJson?.startSec ?? -1;
                const end = f.regionJson?.endSec ?? start + 1;
                return barTime >= start && barTime <= end;
              });
              const isPlayed = durationSec > 0 && barTime <= currentTime;
              const heightPct = Math.max(10, Math.min(100, Math.round(peak * 100)));

              return (
                <div key={idx} className="flex h-full flex-1 items-center justify-center">
                  <span
                    style={{ height: `${heightPct}%` }}
                    className={`w-full rounded-sm transition-colors ${
                      isFlagged
                        ? 'bg-rose-400'
                        : isPlayed
                        ? 'bg-[#7EB2EB]'
                        : 'bg-white/20 hover:bg-white/35'
                    }`}
                  />
                </div>
              );
            })}

            {durationSec > 0 && (
              <div
                style={{ left: `${playheadPct}%` }}
                className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]"
              />
            )}
          </div>

          <div className="mt-4">
            <audio
              ref={audioRef}
              src={current.storagePath}
              controls
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              className="w-full"
            />
          </div>
        </div>

        <p className="mt-4 text-[15px] leading-relaxed text-[#4D5B77] dark:text-slate-300">
          {current.technicalSummary}
        </p>
      </div>

      {/* Audio Overview + Spoken Words */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="tl-card p-6 lg:col-span-5">
          <h3 className="flex items-center gap-2 text-base font-bold text-[#020C21] dark:text-slate-100">
            <Volume2 className="h-4 w-4 text-[#4A78B0] dark:text-[#7EB2EB]" />
            Recording Overview
          </h3>
          <dl className="mt-4 divide-y divide-[#020C21]/10 text-sm dark:divide-white/10">
            <div className="flex justify-between py-2.5">
              <dt className="text-[#59627E] dark:text-slate-400">Length</dt>
              <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                {durationSec.toFixed(1)} seconds
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-[#59627E] dark:text-slate-400">Quiet Moments</dt>
              <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                {typeof meta.silenceRatio === 'number'
                  ? `${(Number(meta.silenceRatio) * 100).toFixed(0)}% of clip`
                  : '—'}
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-[#59627E] dark:text-slate-400">AI Generator Tags</dt>
              <dd className="font-medium text-[#020C21] dark:text-slate-200">
                {Array.isArray(provenance?.aiGeneratorSignatures) &&
                provenance.aiGeneratorSignatures.length > 0
                  ? provenance.aiGeneratorSignatures.join(', ')
                  : 'None found'}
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
              <span>Technical Details (Audio Frequencies)</span>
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
                      <dt className="text-[#59627E] dark:text-slate-400">Sample Rate</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                        {meta.sampleRate ? `${meta.sampleRate} Hz` : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2">
                      <dt className="text-[#59627E] dark:text-slate-400">Spectral Centroid</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                        {meta.spectralCentroidHz ? `${meta.spectralCentroidHz} Hz` : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2">
                      <dt className="text-[#59627E] dark:text-slate-400">Spectral Flatness</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                        {meta.spectralFlatness !== undefined ? String(meta.spectralFlatness) : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2">
                      <dt className="text-[#59627E] dark:text-slate-400">High-Freq (&gt;6kHz)</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                        {typeof meta.highFreqCutoffRatio === 'number'
                          ? `${(Number(meta.highFreqCutoffRatio) * 100).toFixed(1)}%`
                          : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2">
                      <dt className="text-[#59627E] dark:text-slate-400">Noise Floor</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                        {meta.noiseFloorDb !== undefined ? `${meta.noiseFloorDb} dB` : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2">
                      <dt className="text-[#59627E] dark:text-slate-400">MFCC (C1–C3)</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                        {Array.isArray(meta.mfccMean)
                          ? (meta.mfccMean as number[]).slice(0, 3).join(', ')
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        <div className="tl-card p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-[#020C21] dark:text-slate-100">
              Spoken Words (Transcript)
            </h3>
            {current.extractedText && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#59627E]" />
                <input
                  type="text"
                  value={transcriptQuery}
                  onChange={(e) => setTranscriptQuery(e.target.value)}
                  placeholder="Find word..."
                  className="rounded-full border border-[#020C21]/12 bg-[#E6EDF6]/60 pl-9 pr-8 py-1.5 text-sm text-[#020C21] placeholder-[#59627E] focus:border-[#4A78B0] focus:bg-white focus:outline-none dark:border-white/12 dark:bg-[#081022] dark:text-slate-100 dark:placeholder-slate-500"
                />
                {transcriptQuery && (
                  <button
                    type="button"
                    onClick={() => setTranscriptQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-2 text-[#59627E] hover:text-[#020C21] dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="mt-4 max-h-64 overflow-y-auto rounded-xl border border-[#020C21]/10 bg-[#E6EDF6]/60 p-4 text-[15px] leading-relaxed text-[#020C21] dark:border-white/10 dark:bg-[#081022] dark:text-slate-200">
            {renderTranscript()}
          </div>
        </div>
      </div>

      {/* Findings */}
      <div className="tl-card p-6">
        <h3 className="text-base font-bold text-[#020C21] dark:text-slate-100">
          What Was Found in the Audio
        </h3>
        <div className="mt-4 space-y-3">
          {findings.length === 0 ? (
            <p className="text-sm text-[#59627E] dark:text-slate-400">
              No unusual voice cloning or editing signs stood out.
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
                    seekAudio(f.regionJson.startSec);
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

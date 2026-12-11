import {
  Activity,
  ChevronDown,
  Columns2,
  Eye,
  Focus,
  Image as ImageIcon,
  Layers,
  ShieldAlert,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useTheme } from '../../context/ThemeContext';
import { EvidenceItem, ForensicFinding } from '../../types/forensics';
import { AiProbabilityMeter, ClassificationBadge, ExplainableFindingCard } from '../ForensicBadges';

type InspectorMode = 'side-by-side' | 'original';

export function ImageForensicsView({
  images,
  onGoToUpload,
}: {
  images: Array<EvidenceItem & { findings?: ForensicFinding[] }>;
  onGoToUpload: () => void;
}) {
  const { theme } = useTheme();
  const [selectedId, setSelectedId] = useState<number | null>(images[0]?.id ?? null);
  const [viewMode, setViewMode] = useState<InspectorMode>('side-by-side');
  const [showRois, setShowRois] = useState(true);
  const [activeFindingId, setActiveFindingId] = useState<number | null>(null);
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);

  useEffect(() => {
    if (images.length > 0 && !images.some((i) => i.id === selectedId)) {
      setSelectedId(images[0].id);
    }
  }, [images, selectedId]);

  const current = images.find((i) => i.id === selectedId) ?? images[0];
  const meta = current?.metadataJson ?? {};
  const fft = (meta.fftMetrics as Record<string, any> | undefined) ?? null;

  const spectrumSeries = useMemo(() => {
    if (!fft) return [];
    const hfRatio = Number(fft.highFreqEnergyRatio ?? 0.02);
    const peak = Number(fft.periodicGridPeakRatio ?? 1.2);
    const slope = Math.abs(Number(fft.radialDropoffSlope ?? 1.5));
    return Array.from({ length: 12 }, (_, idx) => {
      const freq = idx + 1;
      const baseEnergy = Math.max(0.03, Math.exp(-slope * (idx / 5)) * (1 + hfRatio * 4));
      const spike = idx === 8 && peak > 2.5 ? Math.min(0.45, (peak - 2) * 0.08) : 0;
      return {
        band: `${Math.round((freq / 12) * 100)}%`,
        energy: Number((baseEnergy + spike).toFixed(3)),
      };
    });
  }, [fft]);

  if (images.length === 0 || !current) {
    return (
      <div className="tl-card border-dashed p-12 text-center">
        <h3 className="text-lg font-bold text-[#020C21] dark:text-slate-100">No Photos Yet</h3>
        <p className="mt-2 text-[15px] text-[#4D5B77] dark:text-slate-400">
          Upload JPG, PNG, or WEBP photos in a new check to see edit heatmaps, highlighted areas, and authenticity signals.
        </p>
        <motion.button
          type="button"
          whileHover={{ y: -1.5 }}
          whileTap={{ scale: 0.96 }}
          onClick={onGoToUpload}
          className="mt-5 rounded-full bg-[#0F1B31] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:text-white dark:hover:bg-[#729BC7] transition-colors"
        >
          Upload Photos
        </motion.button>
      </div>
    );
  }

  const findings = current.findings ?? [];
  const regionFindings = findings.filter(
    (f) => f.regionJson && typeof f.regionJson.x === 'number'
  );

  const detectionLabel = typeof meta.detectionLabel === 'string' ? meta.detectionLabel : undefined;
  const aiProbability = typeof meta.aiProbability === 'number' ? meta.aiProbability : null;
  const noise = (meta.noiseMetrics as Record<string, any> | undefined) ?? null;
  const provenance = (meta.provenance as Record<string, any> | undefined) ?? null;
  const imgWidth = Number(meta.width ?? 0);
  const imgHeight = Number(meta.height ?? 0);

  return (
    <div className="space-y-5">
      {/* Interactive Mode Toolbar */}
      <div className="tl-card flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'side-by-side', label: 'Side by Side', icon: Columns2 },
              { id: 'original', label: 'Photo Only', icon: ImageIcon },
            ] as const
          ).map((mode) => {
            const Icon = mode.icon;
            const active = viewMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setViewMode(mode.id)}
                className={`relative inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'text-white'
                    : 'text-[#4D5B77] hover:bg-white/70 hover:text-[#020C21] dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-slate-100'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="image-mode-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-[#0F1B31] shadow-2xs dark:bg-[#5F88B4]"
                  />
                )}
                <Icon className="relative z-10 h-4 w-4 shrink-0" />
                <span className="relative z-10">{mode.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {images.length > 1 && (
            <select
              value={current.id}
              onChange={(e) => {
                setSelectedId(Number(e.target.value));
                setActiveFindingId(null);
              }}
              className="rounded-xl border border-[#020C21]/12 bg-[#E6EDF6]/65 px-3.5 py-2 text-sm font-medium text-[#020C21] focus:border-[#4A78B0] focus:bg-white focus:outline-none dark:border-white/12 dark:bg-[#081022] dark:text-slate-100 dark:focus:border-[#7EB2EB]"
            >
              {images.map((img) => (
                <option key={img.id} value={img.id}>
                  {img.filename}
                </option>
              ))}
            </select>
          )}

          {regionFindings.length > 0 && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={() => setShowRois((r) => !r)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
                showRois
                  ? 'border-[#4A78B0]/35 bg-[#4A78B0]/14 text-[#1D4E89] dark:border-[#5F88B4]/45 dark:bg-[#5F88B4]/18 dark:text-[#89B8EA]'
                  : 'border-[#020C21]/12 bg-white/75 text-[#4D5B77] hover:bg-white dark:border-white/15 dark:bg-[#081022] dark:text-slate-300 dark:hover:bg-white/5'
              }`}
            >
              <Focus className="h-4 w-4" />
              <span>
                {showRois ? 'Hide' : 'Show'} Highlights ({regionFindings.length})
              </span>
            </motion.button>
          )}
        </div>
      </div>

      {/* Authenticity Estimate Bar */}
      <AiProbabilityMeter
        detectionLabel={detectionLabel}
        aiProbability={aiProbability}
        confidence={current.confidence}
      />

      {/* Interactive Inspection Canvas */}
      <AnimatePresence mode="wait">
        <motion.div
          key={viewMode}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.2 }}
          className={`grid gap-5 ${
            viewMode === 'side-by-side' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          <div className="tl-card p-5 flex flex-col justify-between">
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-base font-semibold text-[#020C21] dark:text-slate-100">
                  <Eye className="h-4.5 w-4.5 text-[#4A78B0] dark:text-[#7EB2EB]" />
                  Uploaded Photo
                </span>
                <ClassificationBadge
                  classification={current.classification}
                  detectionLabel={detectionLabel}
                />
              </div>

              {/* Clean Viewport */}
              <div className="relative overflow-auto rounded-2xl border border-white/10 bg-[#070E1F] p-3">
                <div className="relative mx-auto w-fit">
                  <img
                    src={current.storagePath}
                    alt={current.filename}
                    className="mx-auto max-h-[430px] w-full rounded object-contain"
                  />
                  {showRois &&
                    regionFindings.map((f, idx) => {
                      const r = f.regionJson!;
                      const isActive = activeFindingId === f.id;
                      return (
                        <motion.button
                          key={f.id}
                          type="button"
                          whileHover={{ scale: 1.02 }}
                          onClick={() => setActiveFindingId(isActive ? null : f.id)}
                          title={f.whatDetected}
                          style={{
                            left: `${r.x}%`,
                            top: `${r.y}%`,
                            width: `${r.width}%`,
                            height: `${r.height}%`,
                          }}
                          className={`absolute rounded border-2 transition-colors ${
                            isActive
                              ? 'border-[#7EB2EB] bg-[#7EB2EB]/25 ring-2 ring-[#7EB2EB]/70'
                              : f.classification === 'Suspicious'
                              ? 'border-rose-400/85 bg-rose-400/10 hover:bg-rose-400/20'
                              : 'border-[#7EB2EB]/70 bg-[#7EB2EB]/10 hover:bg-[#7EB2EB]/20'
                          }`}
                        >
                          <span className="absolute -top-5 left-0 rounded bg-[#070E1F]/95 px-2 py-0.5 text-[11px] font-semibold text-[#7EB2EB] whitespace-nowrap">
                            Area {idx + 1}
                          </span>
                        </motion.button>
                      );
                    })}
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-[#425270] dark:text-slate-300">
              <span>
                {regionFindings.length > 0
                  ? `${regionFindings.length} highlighted area${regionFindings.length === 1 ? '' : 's'} — click a box to inspect`
                  : 'No isolated edit regions marked'}
              </span>
              <span className="font-mono text-xs tabular-nums">
                {imgWidth && imgHeight ? `${imgWidth} × ${imgHeight} px` : current.mimeType}
              </span>
            </div>
          </div>

          {viewMode === 'side-by-side' && (
            <div className="tl-card p-5 flex flex-col justify-between">
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-base font-semibold text-[#020C21] dark:text-slate-100">
                    <Layers className="h-4.5 w-4.5 text-[#4A78B0] dark:text-[#7EB2EB]" />
                    Edit &amp; Compression Heatmap
                  </span>
                  <span className="text-sm text-[#425270] dark:text-slate-300">
                    Brighter areas show uneven re-saving
                  </span>
                </div>

                {/* Clean Heatmap Viewport */}
                <div className="relative overflow-auto rounded-2xl border border-white/10 bg-[#070E1F] p-3">
                  {current.elaPath ? (
                    <div className="mx-auto w-fit">
                      <img
                        src={current.elaPath}
                        alt={`Edit heatmap for ${current.filename}`}
                        className="mx-auto max-h-[430px] w-full rounded object-contain"
                      />
                    </div>
                  ) : (
                    <div className="flex h-[320px] items-center justify-center text-sm text-slate-400">
                      Edit heatmap unavailable for this photo format.
                    </div>
                  )}
                </div>
              </div>

              {/* Friendly Heatmap Legend */}
              <div className="mt-3 space-y-1.5">
                <div className="h-2.5 w-full rounded-full bg-gradient-to-r from-[#0F1B31] via-[#4A78B0] via-amber-400 to-rose-600" />
                <div className="flex items-center justify-between text-xs font-medium text-[#425270] dark:text-slate-300">
                  <span>Natural Texture</span>
                  <span className="text-[#1D4E89] dark:text-[#7EB2EB]">Normal Compression</span>
                  <span className="text-rose-700 dark:text-rose-400">Possible Edit / AI</span>
                </div>
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Bottom 2-Column Summary + Photo Info */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Visual Findings */}
        <div className="tl-card p-6 sm:p-7 lg:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2.5 text-[20px] font-bold tracking-[-0.015em] text-[#020C21] dark:text-white">
              <ShieldAlert className="h-5 w-5 text-[#4A78B0] dark:text-[#7EB2EB]" />
              What We Found
            </h3>
            <span className="text-sm font-semibold text-[#1D4E89] dark:text-[#89B8EA]">
              {findings.length} Detail{findings.length === 1 ? '' : 's'}
            </span>
          </div>

          <p className="rounded-2xl border border-[#020C21]/8 bg-[#E6EDF6]/55 px-5 py-4 text-[16px] leading-[1.7] tracking-[-0.005em] text-[#111D35] dark:border-white/8 dark:bg-[#081022]/70 dark:text-slate-100">
            {current.technicalSummary}
          </p>

          <div className="border-t border-[#020C21]/10 pt-5 dark:border-white/10">
            <div className="flex items-center justify-between">
              <h4 className="text-[15px] font-semibold text-[#233252] dark:text-slate-200">
                Breakdown ({findings.length})
              </h4>
              {activeFindingId !== null && (
                <button
                  type="button"
                  onClick={() => setActiveFindingId(null)}
                  className="text-sm font-medium text-[#4A78B0] hover:underline dark:text-[#7EB2EB]"
                >
                  Clear highlight
                </button>
              )}
            </div>
            <div className="mt-3.5 space-y-3">
              {findings.length === 0 ? (
                <p className="rounded-2xl border border-[#020C21]/10 bg-[#E6EDF6]/65 p-4 text-[15px] leading-relaxed text-[#425270] dark:border-white/10 dark:bg-[#081022] dark:text-slate-300">
                  No unusual visual edits or AI signs were spotted in this photo.
                </p>
              ) : (
                findings.map((f) => (
                  <ExplainableFindingCard
                    key={f.id}
                    finding={f}
                    active={activeFindingId === f.id}
                    onSelect={() => setActiveFindingId(activeFindingId === f.id ? null : f.id)}
                  />
                ))
              )}
            </div>
          </div>
        </div>

        {/* Photo Quick Facts + Collapsible Technical Details */}
        <div className="space-y-5 lg:col-span-5">
          <div className="tl-card p-6 sm:p-7">
            <h3 className="flex items-center gap-2.5 text-[20px] font-bold tracking-[-0.015em] text-[#020C21] dark:text-white">
              <Activity className="h-5 w-5 text-[#4A78B0] dark:text-[#7EB2EB]" />
              Photo Info &amp; Provenance
            </h3>

            <dl className="mt-4 divide-y divide-[#020C21]/10 dark:divide-white/10">
              <div className="flex items-center justify-between gap-4 py-3.5">
                <dt className="text-[15px] text-[#465675] dark:text-slate-300">Dimensions &amp; Type</dt>
                <dd className="text-[15.5px] font-semibold tabular-nums text-[#020C21] dark:text-white">
                  {imgWidth && imgHeight
                    ? `${imgWidth} × ${imgHeight} px · ${String(meta.format ?? '').toUpperCase()}`
                    : String(meta.format ?? current.mimeType)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3.5">
                <dt className="text-[15px] text-[#465675] dark:text-slate-300">Camera Details</dt>
                <dd className="text-[15.5px] font-medium text-[#020C21] dark:text-slate-100">
                  {meta.hasCameraHardwareTags
                    ? [meta.make, meta.model].filter(Boolean).join(' ')
                    : 'Not saved in file'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3.5">
                <dt className="text-[15px] text-[#465675] dark:text-slate-300">Content Credentials (C2PA)</dt>
                <dd className="text-[15.5px] font-medium text-[#020C21] dark:text-slate-100">
                  {provenance?.hasC2paCredentials ? 'Included' : 'Not included'}
                </dd>
              </div>
              {Boolean(meta.software) && (
                <div className="flex items-center justify-between gap-4 py-3.5">
                  <dt className="text-[15px] text-[#465675] dark:text-slate-300">Editing App Tag</dt>
                  <dd className="text-[15.5px] font-semibold text-amber-700 dark:text-amber-300">
                    {String(meta.software)}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-4 py-3.5">
                <dt className="text-[15px] text-[#465675] dark:text-slate-300">AI Generator Tags</dt>
                <dd className="text-[15.5px] font-medium text-[#020C21] dark:text-slate-100">
                  {Array.isArray(provenance?.aiGeneratorSignatures) &&
                  provenance.aiGeneratorSignatures.length > 0
                    ? provenance.aiGeneratorSignatures.join(', ')
                    : 'None found'}
                </dd>
              </div>
            </dl>

            <p className="mt-4 rounded-xl bg-[#E6EDF6]/55 px-4 py-3 text-[14px] leading-[1.6] text-[#3F4E6C] dark:bg-[#081022]/65 dark:text-slate-300">
              Social media apps often remove camera details automatically, so missing tags alone never mean a photo is fake.
            </p>

            {/* Collapsible Technical Details Toggle */}
            <div className="mt-5 border-t border-[#020C21]/10 pt-3.5 dark:border-white/10">
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => setShowTechnicalDetails((v) => !v)}
                aria-expanded={showTechnicalDetails}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-[15px] font-semibold text-[#3B4A68] hover:bg-[#E6EDF6]/65 hover:text-[#020C21] dark:text-slate-200 dark:hover:bg-white/5 dark:hover:text-white transition-colors"
              >
                <span>Technical Details (Frequency &amp; Pixel Metrics)</span>
                <motion.span
                  animate={{ rotate: showTechnicalDetails ? 180 : 0 }}
                  transition={{ duration: 0.2 }}
                >
                  <ChevronDown className="h-4.5 w-4.5" />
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
                    <dl className="mt-2 divide-y divide-[#020C21]/10 text-[14.5px] dark:divide-white/10">
                      <div className="flex items-center justify-between gap-4 py-2">
                        <dt className="text-[#59627E] dark:text-slate-400">High-Frequency Energy</dt>
                        <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                          {fft ? `${(Number(fft.highFreqEnergyRatio) * 100).toFixed(2)}%` : 'N/A'}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 py-2">
                        <dt className="text-[#59627E] dark:text-slate-400">Grid Artifact Peak</dt>
                        <dd className="font-mono font-semibold tabular-nums text-[#1D4E89] dark:text-[#7EB2EB]">
                          {fft ? `${fft.periodicGridPeakRatio}x` : 'N/A'}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 py-2">
                        <dt className="text-[#59627E] dark:text-slate-400">Pixel Noise Level</dt>
                        <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                          {noise
                            ? `${noise.laplacianMean} (Uniformity ${noise.blockNoiseUniformity})`
                            : 'N/A'}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 py-2">
                        <dt className="text-[#59627E] dark:text-slate-400">Compression Delta</dt>
                        <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                          {meta.elaMeanDelta !== undefined
                            ? `Avg ${meta.elaMeanDelta} · Peak ${meta.elaMaxDelta ?? '—'}`
                            : 'N/A'}
                        </dd>
                      </div>
                    </dl>

                    {spectrumSeries.length > 0 && (
                      <div className="mt-3 rounded-xl border border-[#020C21]/10 bg-[#E6EDF6]/60 p-3 dark:border-white/10 dark:bg-[#081022]">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-[#59627E] dark:text-slate-400">
                            Frequency Pattern
                          </span>
                          <span
                            className={
                              Number(fft?.periodicGridPeakRatio ?? 0) > 2.5
                                ? 'font-semibold text-rose-700 dark:text-rose-400'
                                : 'font-semibold text-[#1D4E89] dark:text-[#7EB2EB]'
                            }
                          >
                            {Number(fft?.periodicGridPeakRatio ?? 0) > 2.5
                              ? 'Unusual Pattern'
                              : 'Natural Curve'}
                          </span>
                        </div>
                        <div className="mt-2 h-24 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <AreaChart
                              data={spectrumSeries}
                              margin={{ top: 4, right: 4, left: -28, bottom: 0 }}
                            >
                              <defs>
                                <linearGradient id="fftFill" x1="0" y1="0" x2="0" y2="1">
                                  <stop
                                    offset="5%"
                                    stopColor={theme === 'dark' ? '#7EB2EB' : '#4A78B0'}
                                    stopOpacity={0.32}
                                  />
                                  <stop
                                    offset="95%"
                                    stopColor={theme === 'dark' ? '#7EB2EB' : '#4A78B0'}
                                    stopOpacity={0.02}
                                  />
                                </linearGradient>
                              </defs>
                              <XAxis dataKey="band" hide />
                              <YAxis hide />
                              <Tooltip
                                contentStyle={
                                  theme === 'dark'
                                    ? {
                                        backgroundColor: '#0D172E',
                                        borderColor: 'rgba(255,255,255,0.12)',
                                        borderRadius: '8px',
                                        fontSize: '11px',
                                        color: '#F8FAFC',
                                      }
                                    : {
                                        backgroundColor: 'rgba(255,255,255,0.92)',
                                        borderColor: 'rgba(2,12,33,0.12)',
                                        borderRadius: '8px',
                                        fontSize: '11px',
                                        color: '#020C21',
                                      }
                                }
                              />
                              <Area
                                type="monotone"
                                dataKey="energy"
                                stroke={theme === 'dark' ? '#7EB2EB' : '#4A78B0'}
                                strokeWidth={2}
                                fill="url(#fftFill)"
                              />
                            </AreaChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

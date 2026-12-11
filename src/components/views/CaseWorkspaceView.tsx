import {
  AudioLines,
  Download,
  FilePlus2,
  FileText,
  Film,
  GitCompareArrows,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';
import {
  EvidenceModality,
  InvestigationDetail,
  InvestigationSummary,
} from '../../types/forensics';
import { ClassificationBadge } from '../ForensicBadges';
import { AudioForensicsView } from './AudioForensicsView';
import { ImageForensicsView } from './ImageForensicsView';
import { TextAnalysisView } from './TextAnalysisView';
import { VideoForensicsView } from './VideoForensicsView';

const PAIR_LABELS: Record<string, string> = {
  audio_video_sync: 'Audio & Video Timing',
  lip_speech_consistency: 'Lip & Voice Match',
  video_transcript: 'Video & Text Match',
  image_video_similarity: 'Photo & Video Match',
  cross_source_contradiction: 'Conflicting Details',
};

function iconFor(modality: EvidenceModality) {
  if (modality === 'image') return ImageIcon;
  if (modality === 'video') return Film;
  if (modality === 'audio') return AudioLines;
  return FileText;
}

function modalityLabel(m: EvidenceModality): string {
  if (m === 'image') return 'Photo';
  if (m === 'video') return 'Video';
  if (m === 'audio') return 'Audio';
  return 'Document';
}

function cleanReportText(text: string): string {
  if (!text) return '';
  return text
    .replace(
      /\(metadataStripped:\s*true,\s*hasCameraHardwareTags:\s*false\)/gi,
      '(camera details missing)'
    )
    .replace(/\bmetadataStripped:\s*true\b/gi, 'camera details missing')
    .replace(/\bhasCameraHardwareTags:\s*false\b/gi, 'no camera info')
    .replace(/,\s*modality:\s*(image|video|audio|text)/gi, ' ($1)')
    .replace(/\s*\(ELA mean delta [^)]+\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function CaseWorkspaceView({
  investigations,
  activeInvestigation,
  analystOrg,
  includeLimitations,
  onSelectInvestigation,
  onInvestigationUpdated,
  onDownloadPdf,
  onNewInvestigation,
}: {
  investigations: InvestigationSummary[];
  activeInvestigation: InvestigationDetail | null;
  analystOrg: string;
  includeLimitations: boolean;
  onSelectInvestigation: (id: number) => void;
  onInvestigationUpdated: (inv: InvestigationDetail) => void;
  onDownloadPdf: (inv: InvestigationDetail) => void;
  onNewInvestigation: () => void;
}) {
  const { user } = useAuth();
  const [subTab, setSubTab] = useState<'summary' | 'evidence' | 'report'>('evidence');
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<number | null>(null);
  const [rerunning, setRerunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (activeInvestigation && activeInvestigation.evidenceItems.length > 0) {
      if (!activeInvestigation.evidenceItems.some((e) => e.id === selectedEvidenceId)) {
        setSelectedEvidenceId(activeInvestigation.evidenceItems[0].id);
      }
    } else {
      setSelectedEvidenceId(null);
    }
  }, [activeInvestigation, selectedEvidenceId]);

  if (investigations.length === 0) {
    return (
      <div className="tl-card border-dashed p-14 text-center">
        <h2 className="text-xl font-bold text-[#020C21] dark:text-slate-100">
          No saved checks yet
        </h2>
        <p className="mx-auto mt-2.5 max-w-md text-[15px] text-[#4D5B77] dark:text-slate-400">
          Start a new check to inspect photos, videos, audio clips, and documents together.
        </p>
        <motion.button
          type="button"
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.96 }}
          onClick={onNewInvestigation}
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#0F1B31] px-6 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(15,27,49,0.22)] hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:text-white dark:hover:bg-[#729BC7] transition-colors"
        >
          <FilePlus2 className="h-4.5 w-4.5" />
          <span>Check Media</span>
        </motion.button>
      </div>
    );
  }

  const handleRerunCorrelation = async () => {
    if (!user || !activeInvestigation) return;
    setRerunning(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ investigation: InvestigationDetail }>(
        user,
        `/api/investigations/${activeInvestigation.id}/correlate`,
        { method: 'POST' }
      );
      onInvestigationUpdated(res.investigation);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to refresh comparison.');
    } finally {
      setRerunning(false);
    }
  };

  const selectedEvidence =
    activeInvestigation?.evidenceItems.find((e) => e.id === selectedEvidenceId) ??
    activeInvestigation?.evidenceItems[0] ??
    null;

  const resolveFilenames = (ids: number[]): string => {
    if (!activeInvestigation) return '';
    return ids
      .map((id) => activeInvestigation.evidenceItems.find((i) => i.id === id)?.filename || `File ${id}`)
      .join(', ');
  };

  return (
    <div className="space-y-5">
      {/* Check Selector & Navigation */}
      <div className="tl-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <select
              aria-label="Choose a saved check"
              value={activeInvestigation?.id ?? investigations[0].id}
              onChange={(e) => onSelectInvestigation(Number(e.target.value))}
              className="max-w-md rounded-xl border border-[#020C21]/12 bg-[#E6EDF6]/70 px-3.5 py-2 text-[15px] font-semibold text-[#020C21] focus:border-[#4A78B0] focus:bg-white focus:outline-none dark:border-white/12 dark:bg-[#081022] dark:text-slate-100 dark:focus:border-[#7EB2EB]"
            >
              {investigations.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.title} ({new Date(inv.updatedAt).toLocaleDateString()})
                </option>
              ))}
            </select>

            {activeInvestigation && (
              <ClassificationBadge
                classification={activeInvestigation.overallAssessment}
                confidence={activeInvestigation.overallConfidence}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 rounded-full border border-[#020C21]/10 bg-[#E6EDF6]/70 p-1 dark:border-white/10 dark:bg-[#081022]">
              {(
                [
                  { id: 'evidence', label: 'Inspect Files' },
                  { id: 'summary', label: 'Summary & Comparison' },
                  { id: 'report', label: 'Full Report' },
                ] as const
              ).map((tab) => {
                const active = subTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSubTab(tab.id)}
                    className={`relative rounded-full px-4 py-1.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'text-white'
                        : 'text-[#4D5B77] hover:text-[#020C21] dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="case-subtab-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-full bg-[#0F1B31] shadow-2xs dark:bg-[#5F88B4]"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {activeInvestigation && (
              <motion.button
                type="button"
                whileHover={{ y: -1.5 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => onDownloadPdf(activeInvestigation)}
                className="inline-flex items-center gap-2 rounded-full border border-[#020C21]/12 bg-white/85 px-4 py-2 text-sm font-semibold text-[#020C21] hover:border-[#4A78B0]/40 hover:bg-[#4A78B0]/10 hover:text-[#1D4E89] dark:border-white/15 dark:bg-[#081022] dark:text-slate-100 dark:hover:border-[#7EB2EB]/50 dark:hover:bg-[#5F88B4]/15 dark:hover:text-[#89B8EA] transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4 text-[#4A78B0] dark:text-[#7EB2EB]" />
                <span>Download PDF</span>
              </motion.button>
            )}
          </div>
        </div>

        {/* File Switcher + Simple Plain-English Info Line */}
        {activeInvestigation && activeInvestigation.evidenceItems.length > 0 && (
          <div className="border-t border-[#020C21]/10 pt-3.5 dark:border-white/10 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {activeInvestigation.evidenceItems.map((item) => {
                const Icon = iconFor(item.modality);
                const isSelected = selectedEvidence?.id === item.id;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => {
                      setSelectedEvidenceId(item.id);
                      if (subTab !== 'evidence') setSubTab('evidence');
                    }}
                    className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-all ${
                      isSelected
                        ? 'border-[#4A78B0]/45 bg-[#4A78B0]/14 text-[#1D4E89] font-semibold ring-2 ring-[#4A78B0]/15 dark:border-[#5F88B4]/50 dark:bg-[#5F88B4]/20 dark:text-[#89B8EA]'
                        : 'border-[#020C21]/10 bg-[#E6EDF6]/65 text-[#4D5B77] hover:border-[#4A78B0]/30 hover:bg-white hover:text-[#020C21] dark:border-white/10 dark:bg-[#081022] dark:text-slate-400 dark:hover:border-white/20 dark:hover:text-slate-200'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isSelected
                          ? 'text-[#1D4E89] dark:text-[#7EB2EB]'
                          : 'text-[#59627E] dark:text-slate-500'
                      }`}
                    />
                    <span className="max-w-[220px] truncate">{item.filename}</span>
                  </motion.button>
                );
              })}
            </div>

            {selectedEvidence && subTab === 'evidence' && (
              <p className="text-sm text-[#59627E] dark:text-slate-400">
                Viewing <strong className="text-[#020C21] dark:text-slate-200">{selectedEvidence.filename}</strong>
                {' · '}
                {modalityLabel(selectedEvidence.modality)}
                {' · '}
                {selectedEvidence.fileSize >= 1024 * 1024
                  ? `${(selectedEvidence.fileSize / (1024 * 1024)).toFixed(1)} MB`
                  : `${(selectedEvidence.fileSize / 1024).toFixed(0)} KB`}
              </p>
            )}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/85 p-3.5 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {!activeInvestigation ? (
        <div className="h-64 animate-pulse rounded-2xl border border-white/80 bg-white/60 dark:border-white/10 dark:bg-[#0D172E]/85" />
      ) : (
        <AnimatePresence mode="wait">
          {subTab === 'evidence' ? (
            <motion.div
              key={`evidence-${selectedEvidence?.id ?? 'none'}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              className="space-y-5"
            >
              {selectedEvidence && selectedEvidence.modality === 'image' && (
                <ImageForensicsView
                  images={[selectedEvidence]}
                  onGoToUpload={onNewInvestigation}
                />
              )}
              {selectedEvidence && selectedEvidence.modality === 'video' && (
                <VideoForensicsView
                  videos={[selectedEvidence]}
                  onGoToUpload={onNewInvestigation}
                />
              )}
              {selectedEvidence && selectedEvidence.modality === 'audio' && (
                <AudioForensicsView
                  audios={[selectedEvidence]}
                  onGoToUpload={onNewInvestigation}
                />
              )}
              {selectedEvidence && selectedEvidence.modality === 'text' && (
                <TextAnalysisView
                  textItems={[selectedEvidence]}
                  onGoToUpload={onNewInvestigation}
                />
              )}
              {!selectedEvidence && (
                <div className="tl-card p-10 text-center">
                  <p className="text-base font-semibold text-[#020C21] dark:text-slate-100">
                    No completed file results for this check yet
                  </p>
                  <p className="mt-2 text-sm text-[#4D5B77] dark:text-slate-400">
                    {activeInvestigation.summary || 'This check did not finish saving file results.'}
                  </p>
                  <motion.button
                    type="button"
                    whileHover={{ y: -1.5 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={onNewInvestigation}
                    className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#0F1B31] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:text-white dark:hover:bg-[#729BC7]"
                  >
                    <FilePlus2 className="h-4 w-4" />
                    <span>Run New Check</span>
                  </motion.button>
                </div>
              )}
            </motion.div>
          ) : subTab === 'summary' ? (
            <motion.div
              key="summary"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              className="space-y-5"
            >
              <div className="tl-card p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-bold text-[#020C21] dark:text-slate-100">
                    Overall Summary
                  </h2>
                  <motion.button
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={handleRerunCorrelation}
                    disabled={rerunning}
                    className="inline-flex items-center gap-2 rounded-full border border-[#020C21]/12 bg-[#E6EDF6]/70 px-4 py-2 text-sm font-semibold text-[#020C21] hover:border-[#4A78B0]/40 hover:bg-[#4A78B0]/12 hover:text-[#1D4E89] disabled:opacity-60 dark:border-white/15 dark:bg-[#081022] dark:text-slate-200 dark:hover:border-[#7EB2EB]/50 dark:hover:bg-[#5F88B4]/15 dark:hover:text-[#89B8EA] transition-colors"
                  >
                    {rerunning ? (
                      <Loader2 className="h-4 w-4 animate-spin text-[#4A78B0] dark:text-[#7EB2EB]" />
                    ) : (
                      <RefreshCw className="h-4 w-4 text-[#4A78B0] dark:text-[#7EB2EB]" />
                    )}
                    <span>Refresh Comparison</span>
                  </motion.button>
                </div>

                <p className="mt-3 text-[15px] leading-relaxed text-[#4D5B77] dark:text-slate-300">
                  {cleanReportText(activeInvestigation.summary)}
                </p>

                <div className="mt-5 grid grid-cols-1 gap-5 border-t border-[#020C21]/10 pt-5 dark:border-white/10 md:grid-cols-2">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#59627E] dark:text-slate-400">
                      Important Notes
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#4D5B77] dark:text-slate-400">
                      {cleanReportText(activeInvestigation.limitations)}
                    </p>
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#59627E] dark:text-slate-400">
                      Suggested Next Steps
                    </h3>
                    <ul className="mt-2 space-y-2 text-sm text-[#4D5B77] dark:text-slate-400">
                      {activeInvestigation.recommendations.slice(0, 3).map((rec, idx) => (
                        <li key={idx}>• {cleanReportText(rec)}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              <div className="tl-card p-6">
                <h2 className="flex items-center gap-2 text-base font-bold text-[#020C21] dark:text-slate-100">
                  <GitCompareArrows className="h-4.5 w-4.5 text-[#4A78B0] dark:text-[#7EB2EB]" />
                  How Your Files Compare
                </h2>
                {activeInvestigation.correlations.length === 0 ? (
                  <p className="mt-3 text-sm text-[#4D5B77] dark:text-slate-400">
                    Upload 2 or more related files together (like a video and its transcript) to check whether they match.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {activeInvestigation.correlations.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-2xl border border-[#020C21]/10 bg-[#E6EDF6]/65 p-4 dark:border-white/10 dark:bg-[#081022]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-wider text-[#4A78B0] dark:text-[#7EB2EB]">
                              {PAIR_LABELS[c.pairType] || c.pairType}
                            </p>
                            <h3 className="mt-0.5 text-base font-semibold text-[#020C21] dark:text-slate-100">
                              {c.title}
                            </h3>
                          </div>
                          <ClassificationBadge
                            classification={c.consistencyStatus}
                            confidence={c.confidence}
                          />
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-[#4D5B77] dark:text-slate-300">
                          {c.findingSummary}
                        </p>
                        <p className="mt-2 text-xs text-[#59627E] dark:text-slate-400">
                          Compared: {resolveFilenames(c.sourceEvidenceIds)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="report"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              className="space-y-5"
            >
              <div className="tl-card p-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#020C21]/10 pb-4 dark:border-white/10">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#4A78B0] dark:text-[#7EB2EB]">
                      Summary Report · {analystOrg}
                    </p>
                    <h2 className="mt-1 text-xl font-bold text-[#020C21] dark:text-slate-50">
                      {activeInvestigation.title}
                    </h2>
                  </div>
                  <motion.button
                    type="button"
                    whileHover={{ y: -1.5 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => onDownloadPdf(activeInvestigation)}
                    className="inline-flex items-center gap-2 rounded-full bg-[#0F1B31] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(15,27,49,0.2)] hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:text-white dark:hover:bg-[#729BC7] transition-colors"
                  >
                    <Download className="h-4 w-4" />
                    <span>Download PDF Report</span>
                  </motion.button>
                </div>

                <div className="mt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-[#020C21] dark:text-slate-100">
                      What We Found
                    </h3>
                    <span className="text-sm tabular-nums text-[#59627E] dark:text-slate-400">
                      Overall Confidence: {activeInvestigation.overallConfidence}%
                    </span>
                  </div>
                  <p className="mt-2 text-[15px] leading-relaxed text-[#4D5B77] dark:text-slate-300">
                    {cleanReportText(activeInvestigation.summary)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <div className="tl-card p-6">
                  <h3 className="text-base font-bold text-[#020C21] dark:text-slate-100">
                    Files Checked ({activeInvestigation.evidenceItems.length})
                  </h3>
                  <p className="mt-0.5 text-xs text-[#59627E] dark:text-slate-400">
                    Click any file to inspect it in detail.
                  </p>
                  <div className="mt-3.5 space-y-2.5">
                    {activeInvestigation.evidenceItems.map((item) => {
                      const Icon = iconFor(item.modality);
                      const detectionLabel =
                        typeof item.metadataJson?.detectionLabel === 'string'
                          ? item.metadataJson.detectionLabel
                          : undefined;
                      const aiProb =
                        typeof item.metadataJson?.aiProbability === 'number'
                          ? item.metadataJson.aiProbability
                          : null;
                      return (
                        <motion.button
                          key={item.id}
                          type="button"
                          whileHover={{ y: -1.5 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => {
                            setSelectedEvidenceId(item.id);
                            setSubTab('evidence');
                          }}
                          className="w-full rounded-2xl border border-[#020C21]/10 bg-[#E6EDF6]/65 p-4 text-left hover:border-[#4A78B0]/40 hover:bg-white transition-colors dark:border-white/10 dark:bg-[#081022] dark:hover:border-white/25"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Icon className="h-4.5 w-4.5 shrink-0 text-[#4A78B0] dark:text-[#7EB2EB]" />
                              <span className="truncate text-[15px] font-semibold text-[#020C21] dark:text-slate-100">
                                {item.filename}
                              </span>
                            </div>
                            <ClassificationBadge
                              classification={item.classification}
                              confidence={item.confidence}
                              detectionLabel={detectionLabel}
                            />
                          </div>
                          <div className="mt-2.5 flex items-center justify-between text-sm text-[#59627E] dark:text-slate-400">
                            <span>
                              {modalityLabel(item.modality)}
                              {aiProb !== null ? ` · AI likelihood ${aiProb}%` : ''}
                            </span>
                            <span className="font-semibold text-[#1D4E89] dark:text-[#7EB2EB]">
                              Inspect →
                            </span>
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                <div className="tl-card p-6">
                  <h3 className="text-base font-bold text-[#020C21] dark:text-slate-100">Highlights</h3>
                  <div className="mt-3.5 space-y-2.5">
                    {activeInvestigation.evidenceItems.every((i) => i.findings.length === 0) &&
                    activeInvestigation.correlations.length === 0 ? (
                      <p className="text-sm text-[#59627E] dark:text-slate-400">
                        No unusual issues recorded.
                      </p>
                    ) : (
                      <>
                        {activeInvestigation.evidenceItems.flatMap((i) =>
                          i.findings.map((f) => (
                            <div
                              key={f.id}
                              className="rounded-2xl border border-[#020C21]/10 bg-[#E6EDF6]/65 p-3.5 text-sm dark:border-white/10 dark:bg-[#081022]"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-semibold text-[#020C21] dark:text-slate-100">
                                  {f.whatDetected}
                                </p>
                                <span className="shrink-0 font-mono text-xs tabular-nums text-[#59627E] dark:text-slate-400">
                                  {f.confidence}%
                                </span>
                              </div>
                              <p className="mt-1 text-[13px] text-[#4D5B77] dark:text-slate-400">
                                {i.filename} · {f.whereDetected}
                              </p>
                            </div>
                          ))
                        )}
                        {activeInvestigation.correlations.map((c) => (
                          <div
                            key={c.id}
                            className="rounded-2xl border border-[#020C21]/10 bg-[#E6EDF6]/65 p-3.5 text-sm dark:border-white/10 dark:bg-[#081022]"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-semibold text-[#020C21] dark:text-slate-100">
                                {c.title}
                              </p>
                              <span className="shrink-0 font-mono text-xs tabular-nums text-[#59627E] dark:text-slate-400">
                                {c.confidence}%
                              </span>
                            </div>
                            <p className="mt-1 text-[13px] text-[#4D5B77] dark:text-slate-400">
                              {c.consistencyStatus}
                            </p>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <div className="tl-card p-6">
                  <h3 className="text-base font-bold text-[#020C21] dark:text-slate-100">
                    Important Notes
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#4D5B77] dark:text-slate-300">
                    {includeLimitations
                      ? cleanReportText(activeInvestigation.limitations)
                      : 'Detailed notes hidden per your Settings.'}
                  </p>
                </div>

                <div className="tl-card p-6">
                  <h3 className="text-base font-bold text-[#020C21] dark:text-slate-100">
                    Suggested Next Steps
                  </h3>
                  <ul className="mt-2.5 space-y-2 text-sm leading-relaxed text-[#4D5B77] dark:text-slate-300">
                    {activeInvestigation.recommendations.slice(0, 4).map((r, idx) => (
                      <li key={idx}>• {cleanReportText(r)}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );
}

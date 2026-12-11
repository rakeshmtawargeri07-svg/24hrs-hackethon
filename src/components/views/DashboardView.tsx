import {
  Activity,
  AlertTriangle,
  ArrowRight,
  AudioLines,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FilePlus2,
  FileText,
  Film,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { useMemo, useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useTheme } from '../../context/ThemeContext';
import {
  DashboardData,
  EvidenceItem,
  EvidenceModality,
  ForensicClassification,
  InvestigationSummary,
} from '../../types/forensics';
import { ClassificationBadge } from '../ForensicBadges';

type TimeWindow = '24H' | '7D' | '30D' | 'ALL';

const FILTER_OPTIONS: Array<{ value: 'All' | ForensicClassification; label: string }> = [
  { value: 'All', label: 'All Checks' },
  { value: 'Suspicious', label: 'Suspicious' },
  { value: 'No Significant Indicators Detected', label: 'Looks Real' },
  { value: 'Inconclusive', label: 'Needs Review' },
];

const MODALITY_COLORS: Record<EvidenceModality, string> = {
  image: '#0F1B31',
  video: '#4A78B0',
  audio: '#5F88B4',
  text: '#8AAED6',
};

const PAGE_SIZE = 6;

function modalityIcon(m: EvidenceModality) {
  if (m === 'image') return ImageIcon;
  if (m === 'video') return Film;
  if (m === 'audio') return AudioLines;
  return FileText;
}

function downloadAuditCsv(investigations: InvestigationSummary[]) {
  const headers = [
    'Case Code',
    'Title',
    'Overall Assessment',
    'Confidence (%)',
    'Files Checked',
    'Modalities',
    'Created At',
  ];
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = investigations.map((inv) =>
    [
      inv.caseCode,
      inv.title,
      inv.overallAssessment,
      inv.overallConfidence,
      inv.evidenceCount,
      Array.isArray(inv.modalities) ? inv.modalities.join(' | ') : '',
      new Date(inv.createdAt).toISOString(),
    ]
      .map(escape)
      .join(',')
  );
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `truthlens-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function DashboardView({
  data,
  loading,
  externalSearch = '',
  onExternalSearchChange,
  onNewInvestigation,
  onQuickDropFiles,
  onOpenInvestigation,
  onExportInvestigation,
  onDeleteInvestigation,
}: {
  data: DashboardData | null;
  loading: boolean;
  externalSearch?: string;
  onExternalSearchChange?: (val: string) => void;
  onNewInvestigation: () => void;
  onQuickDropFiles: (files: FileList | File[]) => void;
  onOpenInvestigation: (id: number) => void;
  onExportInvestigation: (id: number) => void;
  onDeleteInvestigation: (id: number) => void;
}) {
  const { theme } = useTheme();
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('ALL');
  const [localSearch, setLocalSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ForensicClassification>('All');
  const [modalityFilter, setModalityFilter] = useState<'ALL' | EvidenceModality>('ALL');
  const [page, setPage] = useState(1);
  const [dragActive, setDragActive] = useState(false);
  const [spotlightId, setSpotlightId] = useState<number | null>(null);
  const [spotlightShowHeatmap, setSpotlightShowHeatmap] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const searchQuery = externalSearch || localSearch;

  const handleSearchInput = (val: string) => {
    setLocalSearch(val);
    setPage(1);
    if (onExternalSearchChange) onExternalSearchChange(val);
  };

  const toggleModalityFilter = (mod: EvidenceModality) => {
    setModalityFilter((prev) => (prev === mod ? 'ALL' : mod));
    setPage(1);
  };

  const allInvestigations = data?.investigations ?? [];
  const allEvidence = data?.evidenceItems ?? [];

  const timeCutoffMs = useMemo(() => {
    const now = Date.now();
    if (timeWindow === '24H') return now - 24 * 60 * 60 * 1000;
    if (timeWindow === '7D') return now - 7 * 24 * 60 * 60 * 1000;
    if (timeWindow === '30D') return now - 30 * 24 * 60 * 60 * 1000;
    return 0;
  }, [timeWindow]);

  const timeFilteredInvestigations = useMemo(() => {
    if (timeCutoffMs === 0) return allInvestigations;
    return allInvestigations.filter((inv) => new Date(inv.createdAt).getTime() >= timeCutoffMs);
  }, [allInvestigations, timeCutoffMs]);

  const timeFilteredInvIds = useMemo(
    () => new Set(timeFilteredInvestigations.map((i) => i.id)),
    [timeFilteredInvestigations]
  );

  const timeFilteredEvidence = useMemo(() => {
    if (timeCutoffMs === 0) return allEvidence;
    return allEvidence.filter((e) => timeFilteredInvIds.has(e.investigationId));
  }, [allEvidence, timeCutoffMs, timeFilteredInvIds]);

  const computedStats = useMemo(() => {
    if (timeWindow === 'ALL' && data?.stats) {
      return {
        totalFiles: data.stats.totalFiles,
        suspiciousFiles: data.stats.suspiciousFiles,
        verifiedLowRiskFiles: data.stats.verifiedLowRiskFiles,
        inconclusiveFiles: data.stats.classificationCounts.Inconclusive ?? 0,
        unavailableFiles: data.stats.classificationCounts['Analysis Unavailable'] ?? 0,
        totalInvestigations: data.stats.totalInvestigations,
        modalityCounts: data.stats.modalityCounts,
      };
    }
    const modalityCounts: Record<EvidenceModality, number> = {
      image: 0,
      video: 0,
      audio: 0,
      text: 0,
    };
    let suspiciousFiles = 0;
    let verifiedLowRiskFiles = 0;
    let inconclusiveFiles = 0;
    let unavailableFiles = 0;
    for (const item of timeFilteredEvidence) {
      if (item.modality in modalityCounts) {
        modalityCounts[item.modality] += 1;
      }
      if (item.classification === 'Suspicious') suspiciousFiles += 1;
      else if (item.classification === 'No Significant Indicators Detected')
        verifiedLowRiskFiles += 1;
      else if (item.classification === 'Inconclusive') inconclusiveFiles += 1;
      else if (item.classification === 'Analysis Unavailable') unavailableFiles += 1;
    }
    return {
      totalFiles: timeFilteredEvidence.length,
      suspiciousFiles,
      verifiedLowRiskFiles,
      inconclusiveFiles,
      unavailableFiles,
      totalInvestigations: timeFilteredInvestigations.length,
      modalityCounts,
    };
  }, [timeWindow, data?.stats, timeFilteredEvidence, timeFilteredInvestigations.length]);

  const filteredInvestigations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return timeFilteredInvestigations.filter((inv) => {
      const matchesStatus =
        statusFilter === 'All' || inv.overallAssessment === statusFilter;
      const matchesModality =
        modalityFilter === 'ALL' ||
        (Array.isArray(inv.modalities) && inv.modalities.includes(modalityFilter));
      const matchesQuery =
        !q ||
        inv.title.toLowerCase().includes(q) ||
        inv.caseCode.toLowerCase().includes(q) ||
        inv.description.toLowerCase().includes(q);
      return matchesStatus && matchesModality && matchesQuery;
    });
  }, [timeFilteredInvestigations, statusFilter, modalityFilter, searchQuery]);

  const statusCounts = useMemo(() => {
    const counts = {
      All: timeFilteredInvestigations.length,
      Suspicious: 0,
      'No Significant Indicators Detected': 0,
      Inconclusive: 0,
      'Analysis Unavailable': 0,
    };
    for (const inv of timeFilteredInvestigations) {
      if (inv.overallAssessment in counts) {
        counts[inv.overallAssessment] += 1;
      }
    }
    return counts;
  }, [timeFilteredInvestigations]);

  const totalPages = Math.max(1, Math.ceil(filteredInvestigations.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedInvestigations = filteredInvestigations.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const evidenceByInvId = useMemo(() => {
    const map = new Map<number, EvidenceItem[]>();
    for (const item of allEvidence) {
      const arr = map.get(item.investigationId) ?? [];
      arr.push(item);
      map.set(item.investigationId, arr);
    }
    return map;
  }, [allEvidence]);

  const spotlightInv =
    filteredInvestigations.find((i) => i.id === spotlightId) ??
    filteredInvestigations[0] ??
    timeFilteredInvestigations[0] ??
    null;

  const spotlightItems = spotlightInv ? evidenceByInvId.get(spotlightInv.id) ?? [] : [];
  const spotlightImage = spotlightItems.find((i) => i.modality === 'image') ?? null;

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl border border-white/80 bg-white/60 backdrop-blur-xl dark:border-white/10 dark:bg-[#0D172E]/85"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-64 animate-pulse rounded-2xl border border-white/80 bg-white/60 backdrop-blur-xl dark:border-white/10 dark:bg-[#0D172E]/85"
            />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-2xl border border-white/80 bg-white/60 backdrop-blur-xl dark:border-white/10 dark:bg-[#0D172E]/85" />
      </div>
    );
  }

  const totalModalities =
    computedStats.modalityCounts.image +
    computedStats.modalityCounts.video +
    computedStats.modalityCounts.audio +
    computedStats.modalityCounts.text;

  const modalityBreakdown: Array<{
    key: EvidenceModality;
    label: string;
    count: number;
    pct: number;
    color: string;
  }> = [
    {
      key: 'image',
      label: 'Images',
      count: computedStats.modalityCounts.image,
      pct:
        totalModalities > 0
          ? Math.round((computedStats.modalityCounts.image / totalModalities) * 100)
          : 0,
      color: MODALITY_COLORS.image,
    },
    {
      key: 'video',
      label: 'Videos',
      count: computedStats.modalityCounts.video,
      pct:
        totalModalities > 0
          ? Math.round((computedStats.modalityCounts.video / totalModalities) * 100)
          : 0,
      color: MODALITY_COLORS.video,
    },
    {
      key: 'audio',
      label: 'Audio / Voice',
      count: computedStats.modalityCounts.audio,
      pct:
        totalModalities > 0
          ? Math.round((computedStats.modalityCounts.audio / totalModalities) * 100)
          : 0,
      color: MODALITY_COLORS.audio,
    },
    {
      key: 'text',
      label: 'Text / Doc',
      count: computedStats.modalityCounts.text,
      pct:
        totalModalities > 0
          ? Math.round((computedStats.modalityCounts.text / totalModalities) * 100)
          : 0,
      color: MODALITY_COLORS.text,
    },
  ];

  const nonZeroChartData = modalityBreakdown.filter((m) => m.count > 0);
  const topModality = [...modalityBreakdown].sort((a, b) => b.count - a.count)[0];

  const threatRate =
    computedStats.totalFiles > 0
      ? ((computedStats.suspiciousFiles / computedStats.totalFiles) * 100).toFixed(1)
      : '0.0';
  const authRate =
    computedStats.totalFiles > 0
      ? ((computedStats.verifiedLowRiskFiles / computedStats.totalFiles) * 100).toFixed(1)
      : '0.0';

  const suspiciousByModality = (['image', 'video', 'audio', 'text'] as EvidenceModality[]).map(
    (mod) => {
      const items = timeFilteredEvidence.filter((e) => e.modality === mod);
      const susp = items.filter((e) => e.classification === 'Suspicious').length;
      return {
        mod,
        label:
          mod === 'image'
            ? 'Photos'
            : mod === 'video'
            ? 'Videos'
            : mod === 'audio'
            ? 'Audio & Voice'
            : 'Documents & Text',
        total: items.length,
        suspicious: susp,
        pct:
          computedStats.suspiciousFiles > 0
            ? Math.round((susp / computedStats.suspiciousFiles) * 100)
            : 0,
      };
    }
  );

  const tooltipStyle =
    theme === 'dark'
      ? {
          backgroundColor: '#0D172E',
          borderColor: 'rgba(255,255,255,0.12)',
          borderRadius: '10px',
          fontSize: '12px',
          color: '#F8FAFC',
        }
      : {
          backgroundColor: 'rgba(255,255,255,0.94)',
          borderColor: 'rgba(2,12,33,0.12)',
          borderRadius: '10px',
          fontSize: '12px',
          color: '#020C21',
        };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#020C21] dark:text-slate-50">
            Overview
          </h1>
          <p className="mt-1 text-[15px] text-[#4D5B77] dark:text-slate-400">
            Review your recent file checks, click any card to filter results, or upload new media.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center rounded-full border border-white/85 bg-white/75 p-1 backdrop-blur-xl shadow-[0_6px_18px_rgba(28,52,92,0.06)] dark:border-white/10 dark:bg-[#0D172E]/85">
            {(['24H', '7D', '30D', 'ALL'] as TimeWindow[]).map((win) => {
              const active = timeWindow === win;
              return (
                <button
                  key={win}
                  type="button"
                  onClick={() => {
                    setTimeWindow(win);
                    setPage(1);
                  }}
                  className={`relative rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? 'text-white'
                      : 'text-[#4D5B77] hover:text-[#020C21] dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="dashboard-time-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-[#0F1B31] shadow-xs dark:bg-[#5F88B4]"
                    />
                  )}
                  <span className="relative z-10">{win === 'ALL' ? 'All Time' : win}</span>
                </button>
              );
            })}
          </div>

          <motion.button
            type="button"
            whileHover={{ y: -1.5 }}
            whileTap={{ scale: 0.95 }}
            disabled={filteredInvestigations.length === 0}
            onClick={() => downloadAuditCsv(filteredInvestigations)}
            className="inline-flex items-center gap-2 rounded-full border border-white/85 bg-white/75 px-4 py-2 text-sm font-semibold text-[#020C21] backdrop-blur-xl shadow-[0_6px_18px_rgba(28,52,92,0.06)] hover:bg-white disabled:opacity-50 dark:border-white/10 dark:bg-[#0D172E]/85 dark:text-slate-200 dark:hover:border-white/20 dark:hover:bg-[#13203E] transition-colors"
          >
            <Download className="h-4 w-4 text-[#4A78B0] dark:text-[#7EB2EB]" />
            <span>Export CSV</span>
          </motion.button>
        </div>
      </div>

      {/* 4-Column Interactive KPI Row (click any card to filter table) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => {
            setStatusFilter('All');
            setModalityFilter('ALL');
            setPage(1);
          }}
          className={`tl-card p-5 text-left transition-all ${
            statusFilter === 'All' && modalityFilter === 'ALL'
              ? '!border-[#4A78B0]/55 !bg-white/90 ring-2 ring-[#4A78B0]/18 dark:!border-[#7EB2EB]/55 dark:!bg-[#0D172E]'
              : 'hover:!border-[#4A78B0]/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-[#59627E] dark:text-slate-400">
              Files Checked
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#4A78B0]/12 text-[#1D4E89] dark:bg-[#5F88B4]/20 dark:text-[#7EB2EB]">
              <Layers className="h-4.5 w-4.5" />
            </div>
          </div>
          <p className="mt-3 font-mono text-[34px] font-bold leading-none tabular-nums text-[#020C21] dark:text-slate-50">
            {computedStats.totalFiles}
          </p>
          <p className="mt-2.5 text-[13px] text-[#4D5B77] dark:text-slate-400">
            Across{' '}
            <span className="font-semibold text-[#020C21] dark:text-slate-200 tabular-nums">
              {computedStats.totalInvestigations}
            </span>{' '}
            {computedStats.totalInvestigations === 1 ? 'saved check' : 'saved checks'}
          </p>
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => {
            setStatusFilter((prev) => (prev === 'Suspicious' ? 'All' : 'Suspicious'));
            setPage(1);
          }}
          className={`tl-card p-5 text-left transition-all ${
            statusFilter === 'Suspicious'
              ? '!border-rose-400/75 !bg-white/95 ring-2 ring-rose-400/25 dark:!border-rose-400/60 dark:!bg-[#0D172E]'
              : 'hover:!border-rose-300/70'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-[#59627E] dark:text-slate-400">
              Suspicious / AI Found
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/10 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400">
              <AlertTriangle className="h-4.5 w-4.5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <p className="font-mono text-[34px] font-bold leading-none tabular-nums text-rose-700 dark:text-rose-400">
              {computedStats.suspiciousFiles}
            </p>
            <span className="font-mono text-[13px] font-medium tabular-nums text-rose-600 dark:text-rose-300">
              {threatRate}% flagged
            </span>
          </div>
          <p className="mt-2.5 text-[13px] text-[#4D5B77] dark:text-slate-400">
            Click to show flagged checks
          </p>
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => {
            setStatusFilter((prev) =>
              prev === 'No Significant Indicators Detected'
                ? 'All'
                : 'No Significant Indicators Detected'
            );
            setPage(1);
          }}
          className={`tl-card p-5 text-left transition-all ${
            statusFilter === 'No Significant Indicators Detected'
              ? '!border-[#4A78B0]/60 !bg-white/95 ring-2 ring-[#4A78B0]/22 dark:!border-[#7EB2EB]/60 dark:!bg-[#0D172E]'
              : 'hover:!border-[#4A78B0]/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-[#59627E] dark:text-slate-400">
              Looks Real
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#4A78B0]/12 text-[#1D4E89] dark:bg-[#5F88B4]/20 dark:text-[#7EB2EB]">
              <CheckCircle2 className="h-4.5 w-4.5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <p className="font-mono text-[34px] font-bold leading-none tabular-nums text-[#020C21] dark:text-slate-50">
              {computedStats.verifiedLowRiskFiles}
            </p>
            <span className="font-mono text-[13px] font-medium tabular-nums text-[#1D4E89] dark:text-[#7EB2EB]">
              {authRate}% clear
            </span>
          </div>
          <p className="mt-2.5 text-[13px] text-[#4D5B77] dark:text-slate-400">
            Click to show verified checks
          </p>
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => {
            setStatusFilter((prev) => (prev === 'Inconclusive' ? 'All' : 'Inconclusive'));
            setPage(1);
          }}
          className={`tl-card p-5 text-left transition-all ${
            statusFilter === 'Inconclusive'
              ? '!border-amber-400/60 !bg-white/95 ring-2 ring-amber-400/22 dark:!border-amber-400/50 dark:!bg-[#0D172E]'
              : 'hover:!border-[#4A78B0]/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-[#59627E] dark:text-slate-400">
              Needs Review
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#020C21]/6 text-[#4D5B77] dark:bg-white/10 dark:text-slate-300">
              <HelpCircle className="h-4.5 w-4.5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <p className="font-mono text-[34px] font-bold leading-none tabular-nums text-[#020C21] dark:text-slate-50">
              {computedStats.inconclusiveFiles}
            </p>
            {computedStats.unavailableFiles > 0 && (
              <span className="text-[13px] tabular-nums text-amber-700 dark:text-amber-300">
                +{computedStats.unavailableFiles} unreadable
              </span>
            )}
          </div>
          <p className="mt-2.5 text-[13px] text-[#4D5B77] dark:text-slate-400">
            Click to show unclear results
          </p>
        </motion.button>
      </div>

      {/* Empty State or 3-Column Bento Analytics + Quick Dropzone */}
      {allInvestigations.length === 0 ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="tl-card p-8 lg:col-span-7 flex flex-col justify-between">
            <div>
              <h2 className="text-xl font-bold text-[#020C21] dark:text-slate-100">
                Welcome to TruthLens
              </h2>
              <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-[#4D5B77] dark:text-slate-400">
                Upload photos, videos, voice clips, or text documents in one place to check whether they look authentic or show signs of AI generation or editing.
              </p>
            </div>
            <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="rounded-2xl border border-[#020C21]/10 bg-[#E6EDF6]/65 p-4 dark:border-white/10 dark:bg-[#081022]">
                <p className="text-sm font-semibold text-[#020C21] dark:text-slate-100">
                  Photo &amp; Edit Check
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-[#4D5B77] dark:text-slate-400">
                  Visual heatmaps and highlighted areas show where a photo may have been edited.
                </p>
              </div>
              <div className="rounded-2xl border border-[#020C21]/10 bg-[#E6EDF6]/65 p-4 dark:border-white/10 dark:bg-[#081022]">
                <p className="text-sm font-semibold text-[#020C21] dark:text-slate-100">
                  Video, Voice &amp; Text
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-[#4D5B77] dark:text-slate-400">
                  Interactive frame timeline, voice waveform, and clear explanations for every file.
                </p>
              </div>
            </div>
            <div className="mt-6">
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.96 }}
                onClick={onNewInvestigation}
                className="inline-flex items-center gap-2 rounded-full bg-[#0F1B31] px-6 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(15,27,49,0.22)] hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:text-white dark:hover:bg-[#7098C4] transition-colors"
              >
                <FilePlus2 className="h-4.5 w-4.5" />
                <span>Start New Check</span>
              </motion.button>
            </div>
          </div>

          <div className="tl-card p-6 lg:col-span-5 flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#020C21] dark:text-slate-100">
                Quick File Check
              </h3>
              <span className="text-sm font-medium text-[#4A78B0] dark:text-[#7EB2EB]">
                Drag &amp; Drop
              </span>
            </div>
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                if (e.dataTransfer.files?.length) onQuickDropFiles(e.dataTransfer.files);
              }}
              className={`mt-4 flex flex-1 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition-all ${
                dragActive
                  ? 'scale-[1.01] border-[#4A78B0] bg-[#4A78B0]/10 dark:border-[#7EB2EB] dark:bg-[#5F88B4]/15'
                  : 'border-[#020C21]/15 bg-[#E6EDF6]/60 hover:border-[#4A78B0] hover:bg-[#4A78B0]/5 dark:border-white/15 dark:bg-[#081022] dark:hover:border-[#7EB2EB]/60'
              }`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#4A78B0]/12 text-[#1D4E89] dark:bg-[#5F88B4]/20 dark:text-[#7EB2EB]">
                <UploadCloud className="h-5.5 w-5.5" />
              </div>
              <p className="mt-3 text-[15px] font-semibold text-[#020C21] dark:text-slate-100">
                Drop any file to begin
              </p>
              <p className="mt-1 text-sm text-[#4D5B77] dark:text-slate-400">
                Photos, Videos, Audio clips, or Documents
              </p>
              <span className="mt-4 inline-flex items-center rounded-full bg-[#0F1B31] px-5 py-2 text-sm font-semibold text-white shadow-sm dark:bg-[#5F88B4] dark:text-white">
                Choose File
              </span>
              <input
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp,.mp4,.mov,.avi,.mp3,.wav,.m4a,.txt,.pdf,.docx"
                onChange={(e) => {
                  if (e.target.files?.length) onQuickDropFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
          </div>
        </div>
      ) : (
        <>
          {/* Middle 3-Column Bento Grid */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* 1. Interactive Files by Type Donut */}
            <div className="tl-card p-6 lg:col-span-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[#020C21] dark:text-slate-100">
                    Files by Type
                  </h2>
                  <p className="text-[13px] text-[#4D5B77] dark:text-slate-400">
                    Click any type below to filter checks
                  </p>
                </div>
                <span className="font-mono text-[13px] tabular-nums text-[#59627E] dark:text-slate-400">
                  {totalModalities} files
                </span>
              </div>

              <div className="relative mx-auto my-2 h-44 w-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={
                        nonZeroChartData.length > 0
                          ? nonZeroChartData
                          : [
                              {
                                key: 'empty',
                                label: 'No files',
                                count: 1,
                                color: theme === 'dark' ? '#162447' : '#D5E0EE',
                              },
                            ]
                      }
                      dataKey="count"
                      nameKey="label"
                      innerRadius={52}
                      outerRadius={72}
                      paddingAngle={nonZeroChartData.length > 1 ? 3 : 0}
                      stroke="none"
                      onClick={(entry) => {
                        if (entry?.key && entry.key !== 'empty') {
                          toggleModalityFilter(entry.key as EvidenceModality);
                        }
                      }}
                    >
                      {(nonZeroChartData.length > 0
                        ? nonZeroChartData
                        : [
                            {
                              key: 'empty',
                              color: theme === 'dark' ? '#162447' : '#D5E0EE',
                            },
                          ]
                      ).map((entry) => (
                        <Cell
                          key={entry.key}
                          fill={entry.color}
                          opacity={
                            modalityFilter === 'ALL' || modalityFilter === entry.key ? 1 : 0.35
                          }
                          className={entry.key !== 'empty' ? 'cursor-pointer transition-opacity' : ''}
                        />
                      ))}
                    </Pie>
                    {nonZeroChartData.length > 0 && <Tooltip contentStyle={tooltipStyle} />}
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-mono text-[26px] font-bold tabular-nums text-[#020C21] dark:text-slate-50">
                    {totalModalities > 0 ? `${topModality.pct}%` : '0%'}
                  </span>
                  <span className="text-xs font-semibold text-[#59627E] dark:text-slate-400">
                    {totalModalities > 0 ? topModality.label : 'No Data'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {modalityBreakdown.map((m) => {
                  const selected = modalityFilter === m.key;
                  return (
                    <motion.button
                      key={m.key}
                      type="button"
                      whileHover={{ y: -1.5 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => toggleModalityFilter(m.key)}
                      className={`rounded-xl border px-3 py-2.5 text-left transition-all ${
                        selected
                          ? 'border-[#4A78B0] bg-[#4A78B0]/14 ring-2 ring-[#4A78B0]/20 dark:border-[#7EB2EB] dark:bg-[#5F88B4]/20'
                          : 'border-[#020C21]/10 bg-[#E6EDF6]/65 hover:border-[#4A78B0]/40 dark:border-white/10 dark:bg-[#081022]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: m.color }}
                        />
                        <span className="truncate text-[13px] font-semibold text-[#020C21] dark:text-slate-200">
                          {m.label}: <span className="font-mono tabular-nums">{m.count}</span>
                        </span>
                      </div>
                      <p className="mt-0.5 pl-4 font-mono text-xs tabular-nums text-[#4D5B77] dark:text-slate-400">
                        {m.pct}% share
                      </p>
                    </motion.button>
                  );
                })}
              </div>
            </div>

            {/* 2. Interactive Issues by File Type */}
            <div className="tl-card p-6 lg:col-span-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-base font-semibold text-[#020C21] dark:text-slate-100">
                    <Activity className="h-4.5 w-4.5 text-[#4A78B0] dark:text-[#7EB2EB]" />
                    <span>Flagged Issues by Type</span>
                  </h2>
                  <span className="font-mono text-[13px] font-semibold tabular-nums text-rose-700 dark:text-rose-300">
                    {computedStats.suspiciousFiles} flagged
                  </span>
                </div>
                <p className="mt-0.5 text-[13px] text-[#4D5B77] dark:text-slate-400">
                  Click any category to filter matching checks
                </p>

                <div className="mt-5 space-y-3">
                  {suspiciousByModality.map((row) => {
                    const selected = modalityFilter === row.mod;
                    return (
                      <motion.button
                        key={row.mod}
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        onClick={() => toggleModalityFilter(row.mod)}
                        className={`w-full rounded-xl p-2.5 text-left transition-colors ${
                          selected
                            ? 'bg-[#4A78B0]/14 dark:bg-[#5F88B4]/18'
                            : 'hover:bg-[#E6EDF6]/70 dark:hover:bg-white/5'
                        }`}
                      >
                        <div className="flex items-center justify-between text-sm">
                          <span className="truncate font-medium text-[#020C21] dark:text-slate-200">
                            {row.label}
                          </span>
                          <span className="font-mono text-[13px] font-semibold tabular-nums text-[#1D4E89] dark:text-[#7EB2EB] shrink-0">
                            {row.suspicious}/{row.total} flagged
                          </span>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#020C21]/10 dark:bg-white/10">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${row.pct}%` }}
                            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                            className="h-full rounded-full bg-[#0F1B31] dark:bg-[#7EB2EB]"
                          />
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between rounded-xl border border-[#020C21]/10 bg-[#E6EDF6]/65 px-3.5 py-2.5 text-sm dark:border-white/10 dark:bg-[#081022]">
                <span className="text-[#59627E] dark:text-slate-400">Active Type Filter</span>
                {modalityFilter === 'ALL' ? (
                  <span className="font-semibold text-[#020C21] dark:text-slate-200">All Types</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setModalityFilter('ALL')}
                    className="font-semibold capitalize text-[#1D4E89] hover:underline dark:text-[#7EB2EB]"
                  >
                    {modalityFilter} · Clear
                  </button>
                )}
              </div>
            </div>

            {/* 3. Quick Upload */}
            <div className="tl-card p-6 lg:col-span-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#020C21] dark:text-slate-100">
                  Quick Check
                </h2>
                <span className="text-[13px] font-medium text-[#4A78B0] dark:text-[#7EB2EB]">
                  Instant Start
                </span>
              </div>

              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  if (e.dataTransfer.files?.length) onQuickDropFiles(e.dataTransfer.files);
                }}
                className={`my-3 flex flex-1 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition-all ${
                  dragActive
                    ? 'scale-[1.01] border-[#4A78B0] bg-[#4A78B0]/10 dark:border-[#7EB2EB] dark:bg-[#5F88B4]/15'
                    : 'border-[#020C21]/15 bg-[#E6EDF6]/60 hover:border-[#4A78B0] hover:bg-[#4A78B0]/5 dark:border-white/15 dark:bg-[#081022] dark:hover:border-[#7EB2EB]/60'
                }`}
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#4A78B0]/12 text-[#1D4E89] dark:bg-[#5F88B4]/20 dark:text-[#7EB2EB]">
                  <UploadCloud className="h-5.5 w-5.5" />
                </div>
                <p className="mt-3 text-[15px] font-semibold text-[#020C21] dark:text-slate-100">
                  Drop file or click to check
                </p>
                <p className="mt-1 text-[13px] text-[#4D5B77] dark:text-slate-400">
                  Photos, Videos, Audio, or Documents
                </p>
                <span className="mt-4 inline-flex items-center rounded-full bg-[#0F1B31] px-5 py-2 text-sm font-semibold text-white shadow-sm dark:bg-[#5F88B4] dark:text-white">
                  Choose File
                </span>
                <input
                  type="file"
                  multiple
                  accept=".jpg,.jpeg,.png,.webp,.mp4,.mov,.avi,.mp3,.wav,.m4a,.txt,.pdf,.docx"
                  onChange={(e) => {
                    if (e.target.files?.length) onQuickDropFiles(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>

              <p className="border-t border-[#020C21]/10 pt-3 text-center text-[13px] text-[#59627E] dark:border-white/10 dark:text-slate-400">
                Files stay private in your account workspace.
              </p>
            </div>
          </div>

          {/* Bottom Split: Saved Checks Table + Interactive Quick Preview */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Saved Checks Table */}
            <div className="tl-card xl:col-span-8 flex flex-col justify-between overflow-hidden">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#020C21]/10 px-5 py-4 dark:border-white/10">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {FILTER_OPTIONS.map((opt) => {
                      const count = statusCounts[opt.value] ?? 0;
                      const active = statusFilter === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            setStatusFilter(opt.value);
                            setPage(1);
                          }}
                          className={`relative rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'text-white'
                              : 'text-[#4D5B77] hover:bg-white/60 hover:text-[#020C21] dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-100'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="dashboard-filter-pill"
                              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                              className="absolute inset-0 rounded-full bg-[#0F1B31] dark:bg-[#5F88B4]"
                            />
                          )}
                          <span className="relative z-10">
                            {opt.label}{' '}
                            <span
                              className={`ml-1 font-mono tabular-nums ${
                                active
                                  ? 'text-white/80'
                                  : 'text-[#59627E] dark:text-slate-500'
                              }`}
                            >
                              ({count})
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative min-w-[210px] flex-1 max-w-xs">
                    <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-[#59627E]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => handleSearchInput(e.target.value)}
                      placeholder="Filter checks by name..."
                      className="w-full rounded-full border border-[#020C21]/12 bg-[#E6EDF6]/65 pl-10 pr-4 py-2 text-sm text-[#020C21] placeholder-[#59627E] focus:border-[#4A78B0] focus:bg-white focus:outline-none dark:border-white/15 dark:bg-[#081022] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-[#7EB2EB]"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[#020C21]/10 bg-[#E6EDF6]/70 text-xs font-semibold text-[#59627E] dark:border-white/10 dark:bg-[#081022]/85 dark:text-slate-400">
                      <tr>
                        <th className="px-5 py-3.5">Check Title</th>
                        <th className="px-4 py-3.5">Types</th>
                        <th className="px-4 py-3.5">Result</th>
                        <th className="px-4 py-3.5">Files</th>
                        <th className="px-4 py-3.5">Date</th>
                        <th className="px-5 py-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#020C21]/8 dark:divide-white/10">
                      {pagedInvestigations.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="px-5 py-10 text-center text-[#4D5B77] dark:text-slate-400"
                          >
                            No saved checks match your current filter.
                          </td>
                        </tr>
                      ) : (
                        pagedInvestigations.map((inv) => {
                          const items = evidenceByInvId.get(inv.id) ?? [];
                          const thumb = items.find((i) => i.modality === 'image');
                          const firstMod = (inv.modalities?.[0] ?? 'text') as EvidenceModality;
                          const Icon = modalityIcon(firstMod);
                          const isSpotlight = spotlightInv?.id === inv.id;

                          return (
                            <tr
                              key={inv.id}
                              onClick={() => onOpenInvestigation(inv.id)}
                              onMouseEnter={() => {
                                setSpotlightId(inv.id);
                                setSpotlightShowHeatmap(false);
                              }}
                              className={`cursor-pointer transition-colors ${
                                isSpotlight
                                  ? 'bg-[#4A78B0]/10 dark:bg-[#5F88B4]/15'
                                  : 'hover:bg-white/60 dark:hover:bg-white/[0.03]'
                              }`}
                            >
                              <td className="px-5 py-4">
                                <div className="flex items-center gap-3">
                                  {thumb ? (
                                    <img
                                      src={thumb.storagePath}
                                      alt={inv.title}
                                      className="h-10 w-10 shrink-0 rounded-xl border border-[#020C21]/10 object-cover dark:border-white/15"
                                    />
                                  ) : (
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#020C21]/10 bg-[#E6EDF6]/80 text-[#1D4E89] dark:border-white/10 dark:bg-[#081022] dark:text-[#7EB2EB]">
                                      <Icon className="h-4.5 w-4.5" />
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <p className="truncate text-[15px] font-semibold text-[#020C21] dark:text-slate-100 max-w-[220px]">
                                      {inv.title}
                                    </p>
                                    <p className="mt-0.5 text-xs text-[#59627E] dark:text-slate-400">
                                      {inv.caseCode}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-4 text-[#4D5B77] dark:text-slate-300 capitalize">
                                {Array.isArray(inv.modalities) && inv.modalities.length > 0
                                  ? inv.modalities.join(', ')
                                  : '—'}
                              </td>
                              <td className="px-4 py-4">
                                <ClassificationBadge
                                  classification={inv.overallAssessment}
                                  confidence={inv.overallConfidence}
                                />
                              </td>
                              <td className="px-4 py-4 font-mono tabular-nums text-[#020C21] dark:text-slate-200">
                                {inv.evidenceCount}
                              </td>
                              <td className="px-4 py-4 font-mono tabular-nums text-[#59627E] dark:text-slate-400 whitespace-nowrap">
                                {new Date(inv.createdAt).toLocaleDateString()}
                              </td>
                              <td
                                className="px-5 py-4"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="flex items-center justify-end gap-1.5">
                                  <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.9 }}
                                    onClick={() => onExportInvestigation(inv.id)}
                                    title="Download PDF Report"
                                    className="rounded-lg p-2 text-[#59627E] hover:bg-[#4A78B0]/12 hover:text-[#1D4E89] dark:hover:bg-white/10 dark:hover:text-[#7EB2EB] transition-colors"
                                  >
                                    <Download className="h-4 w-4" />
                                  </motion.button>
                                  {confirmDeleteId === inv.id ? (
                                    <div className="flex items-center gap-1.5">
                                      <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.94 }}
                                        onClick={() => {
                                          onDeleteInvestigation(inv.id);
                                          setConfirmDeleteId(null);
                                        }}
                                        className="rounded-full bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                                      >
                                        Delete
                                      </motion.button>
                                      <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.94 }}
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="rounded-full border border-[#020C21]/15 px-2.5 py-1 text-xs text-[#4D5B77] hover:bg-white dark:border-white/15 dark:text-slate-300"
                                      >
                                        Cancel
                                      </motion.button>
                                    </div>
                                  ) : (
                                    <motion.button
                                      type="button"
                                      whileTap={{ scale: 0.9 }}
                                      onClick={() => setConfirmDeleteId(inv.id)}
                                      title="Delete Check"
                                      className="rounded-lg p-2 text-[#59627E] hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-500/15 dark:hover:text-rose-300 transition-colors"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </motion.button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[#020C21]/10 px-5 py-3.5 text-sm text-[#4D5B77] dark:border-white/10 dark:text-slate-400">
                <span className="font-mono tabular-nums">
                  Showing{' '}
                  {filteredInvestigations.length === 0
                    ? 0
                    : (safePage - 1) * PAGE_SIZE + 1}
                  –{Math.min(safePage * PAGE_SIZE, filteredInvestigations.length)} of{' '}
                  {filteredInvestigations.length}
                </span>
                <div className="flex items-center gap-2">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-full border border-[#020C21]/12 bg-white/85 px-3.5 py-1.5 text-sm font-medium text-[#020C21] hover:bg-white disabled:opacity-40 dark:border-white/15 dark:bg-[#081022] dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>Prev</span>
                  </motion.button>
                  <span className="px-2 font-mono text-sm tabular-nums text-[#020C21] dark:text-slate-200">
                    {safePage} / {totalPages}
                  </span>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 rounded-full border border-[#020C21]/12 bg-white/85 px-3.5 py-1.5 text-sm font-medium text-[#020C21] hover:bg-white disabled:opacity-40 dark:border-white/15 dark:bg-[#081022] dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-4 w-4" />
                  </motion.button>
                </div>
              </div>
            </div>

            {/* Interactive Quick Preview */}
            <div className="tl-card p-6 xl:col-span-4 flex flex-col justify-between">
              <AnimatePresence mode="wait">
                {spotlightInv ? (
                  <motion.div
                    key={spotlightInv.id}
                    initial={{ opacity: 0.4, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0.4, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className="flex h-full flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-base font-semibold text-[#020C21] dark:text-slate-100">
                          Quick Preview
                        </h2>
                        {spotlightImage?.elaPath ? (
                          <div className="inline-flex items-center rounded-full border border-[#020C21]/10 bg-[#E6EDF6]/80 p-0.5 text-xs dark:border-white/10 dark:bg-[#081022]">
                            <button
                              type="button"
                              onClick={() => setSpotlightShowHeatmap(false)}
                              className={`relative rounded-full px-3 py-1 font-medium transition-colors ${
                                !spotlightShowHeatmap
                                  ? 'text-white'
                                  : 'text-[#4D5B77] dark:text-slate-400'
                              }`}
                            >
                              {!spotlightShowHeatmap && (
                                <motion.span
                                  layoutId="spotlight-mode-pill"
                                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                  className="absolute inset-0 rounded-full bg-[#0F1B31] dark:bg-[#5F88B4]"
                                />
                              )}
                              <span className="relative z-10">Photo</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSpotlightShowHeatmap(true)}
                              className={`relative rounded-full px-3 py-1 font-medium transition-colors ${
                                spotlightShowHeatmap
                                  ? 'text-white'
                                  : 'text-[#4D5B77] dark:text-slate-400'
                              }`}
                            >
                              {spotlightShowHeatmap && (
                                <motion.span
                                  layoutId="spotlight-mode-pill"
                                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                  className="absolute inset-0 rounded-full bg-[#0F1B31] dark:bg-[#5F88B4]"
                                />
                              )}
                              <span className="relative z-10">Heatmap</span>
                            </button>
                          </div>
                        ) : (
                          <span className="text-[13px] font-medium text-[#59627E] dark:text-slate-400">
                            {spotlightInv.caseCode}
                          </span>
                        )}
                      </div>

                      <div className="mt-4 overflow-hidden rounded-2xl border border-[#020C21]/12 bg-[#070E1F] dark:border-white/10">
                        {spotlightImage ? (
                          <div className="relative">
                            <img
                              src={
                                spotlightShowHeatmap && spotlightImage.elaPath
                                  ? spotlightImage.elaPath
                                  : spotlightImage.storagePath
                              }
                              alt={spotlightInv.title}
                              className="h-44 w-full object-cover opacity-95 transition-opacity duration-200"
                            />
                            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-[#070E1F]/85 px-3.5 py-2 text-xs backdrop-blur-xs">
                              <span className="truncate font-medium text-slate-200">
                                {spotlightImage.filename}
                              </span>
                              <span className="text-[#7EB2EB] shrink-0">
                                {spotlightShowHeatmap && spotlightImage.elaPath
                                  ? 'Edit Heatmap'
                                  : 'Original'}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div className="flex h-44 flex-col items-center justify-center p-5 text-center">
                            <p className="text-sm font-medium capitalize text-[#7EB2EB]">
                              {spotlightInv.modalities?.join(' · ') || 'Summary'}
                            </p>
                            <p className="mt-2 line-clamp-2 text-base font-semibold text-slate-100">
                              {spotlightInv.title}
                            </p>
                            <p className="mt-1 font-mono text-sm tabular-nums text-slate-400">
                              {spotlightInv.evidenceCount} file(s)
                            </p>
                          </div>
                        )}
                      </div>

                      <dl className="mt-4 divide-y divide-[#020C21]/8 text-sm dark:divide-white/10">
                        <div className="flex items-center justify-between py-2.5">
                          <dt className="text-[#59627E] dark:text-slate-400">Result</dt>
                          <dd className="font-semibold text-[#020C21] dark:text-slate-100">
                            {spotlightInv.overallAssessment === 'No Significant Indicators Detected'
                              ? 'Looks Real'
                              : spotlightInv.overallAssessment}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between py-2.5">
                          <dt className="text-[#59627E] dark:text-slate-400">Confidence</dt>
                          <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                            {spotlightInv.overallConfidence}%
                          </dd>
                        </div>
                        <div className="flex items-center justify-between py-2.5 gap-3">
                          <dt className="text-[#59627E] dark:text-slate-400 shrink-0">Title</dt>
                          <dd className="truncate font-medium text-[#020C21] dark:text-slate-200">
                            {spotlightInv.title}
                          </dd>
                        </div>
                      </dl>

                      <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-[#4D5B77] dark:text-slate-400">
                        {spotlightInv.summary}
                      </p>
                    </div>

                    <motion.button
                      type="button"
                      whileHover={{ y: -1.5 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => onOpenInvestigation(spotlightInv.id)}
                      className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[#0F1B31] px-4 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(15,27,49,0.2)] hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:text-white dark:hover:bg-[#7098C4] transition-colors"
                    >
                      <span>Open Full Results</span>
                      <ArrowRight className="h-4 w-4" />
                    </motion.button>
                  </motion.div>
                ) : (
                  <div className="flex h-full items-center justify-center py-10 text-center text-sm text-[#4D5B77] dark:text-slate-400">
                    Hover or select any check to preview details.
                  </div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

import { AlertTriangle, CheckCircle2, ChevronDown, HelpCircle, Slash } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { ForensicClassification, ForensicFinding } from '../types/forensics';

export function ClassificationBadge({
  classification,
  confidence,
  detectionLabel,
}: {
  classification: ForensicClassification;
  confidence?: number;
  detectionLabel?: string;
}) {
  const config: Record<
    ForensicClassification,
    { icon: typeof AlertTriangle; color: string; bg: string; border: string }
  > = {
    Suspicious: {
      icon: AlertTriangle,
      color: 'text-rose-700 dark:text-rose-300',
      bg: 'bg-rose-50 dark:bg-rose-500/10',
      border: 'border-rose-200 dark:border-rose-500/30',
    },
    'No Significant Indicators Detected': {
      icon: CheckCircle2,
      color: 'text-[#1D4E89] dark:text-[#89B8EA]',
      bg: 'bg-[#4A78B0]/10 dark:bg-[#5F88B4]/15',
      border: 'border-[#4A78B0]/30 dark:border-[#5F88B4]/35',
    },
    Inconclusive: {
      icon: HelpCircle,
      color: 'text-slate-700 dark:text-slate-300',
      bg: 'bg-slate-100 dark:bg-white/10',
      border: 'border-slate-200 dark:border-white/15',
    },
    'Analysis Unavailable': {
      icon: Slash,
      color: 'text-amber-800 dark:text-amber-300',
      bg: 'bg-amber-50 dark:bg-amber-500/10',
      border: 'border-amber-200 dark:border-amber-500/30',
    },
  };

  const c = config[classification] ?? config.Inconclusive;
  const Icon = c.icon;
  const displayText =
    detectionLabel && classification !== 'Analysis Unavailable'
      ? detectionLabel
      : classification === 'No Significant Indicators Detected'
      ? 'Looks Real'
      : classification === 'Analysis Unavailable'
      ? 'Could Not Read'
      : classification;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-[13px] font-semibold whitespace-nowrap shrink-0 ${c.bg} ${c.border} ${c.color}`}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span>{displayText}</span>
      {typeof confidence === 'number' && classification !== 'Analysis Unavailable' && (
        <span className="font-mono tabular-nums opacity-85">· {confidence}%</span>
      )}
    </span>
  );
}

export function AiProbabilityMeter({
  detectionLabel,
  aiProbability,
  confidence,
}: {
  detectionLabel?: string;
  aiProbability?: number | null;
  confidence: number;
}) {
  const prob = typeof aiProbability === 'number' ? Math.max(0, Math.min(100, aiProbability)) : null;
  const barColor =
    prob === null
      ? 'bg-slate-300 dark:bg-slate-600'
      : prob >= 65
      ? 'bg-rose-600 dark:bg-rose-400'
      : prob <= 35
      ? 'bg-[#4A78B0] dark:bg-[#6D9BD1]'
      : 'bg-amber-500 dark:bg-amber-400';

  const textAccent =
    prob === null
      ? 'text-slate-700 dark:text-slate-300'
      : prob >= 65
      ? 'text-rose-700 dark:text-rose-300'
      : prob <= 35
      ? 'text-[#1D4E89] dark:text-[#89B8EA]'
      : 'text-amber-700 dark:text-amber-300';

  const ringStroke =
    prob === null ? '#64748B' : prob >= 65 ? '#F43F5E' : prob <= 35 ? '#4A78B0' : '#F59E0B';
  const r = 16;
  const c = 2 * Math.PI * r;
  const offset = c - ((prob ?? 0) / 100) * c;

  return (
    <div className="tl-card p-5">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-semibold text-[#020C21] dark:text-white">
              {detectionLabel || 'Authenticity Estimate'}
            </span>
            <div className="flex items-center gap-4 tabular-nums">
              <span className={`font-semibold ${textAccent}`}>
                AI Likelihood: {prob !== null ? `${prob}%` : 'Unavailable'}
              </span>
              <span className="text-[#59627E] dark:text-slate-400">
                Confidence: {confidence}%
              </span>
            </div>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#DDE4EE] dark:bg-white/10">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${prob ?? 0}%` }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className={`h-full rounded-full ${barColor}`}
            />
          </div>
        </div>

        <div className="hidden sm:flex relative h-12 w-12 shrink-0 items-center justify-center">
          <svg className="h-12 w-12 -rotate-90" viewBox="0 0 40 40">
            <circle
              cx="20"
              cy="20"
              r={r}
              fill="none"
              stroke="currentColor"
              strokeWidth="3.2"
              className="text-[#DDE4EE] dark:text-white/10"
            />
            <motion.circle
              cx="20"
              cy="20"
              r={r}
              fill="none"
              stroke={ringStroke}
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeDasharray={c}
              initial={{ strokeDashoffset: c }}
              animate={{ strokeDashoffset: offset }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            />
          </svg>
          <span className="absolute font-mono text-xs font-bold tabular-nums text-[#020C21] dark:text-white">
            {prob !== null ? `${prob}%` : '—'}
          </span>
        </div>
      </div>
    </div>
  );
}

export function ExplainableFindingCard({
  finding,
  active,
  onSelect,
}: {
  finding: ForensicFinding;
  active?: boolean;
  onSelect?: () => void;
}) {
  const [expanded, setExpanded] = useState(finding.classification === 'Suspicious');

  const handleToggle = () => {
    setExpanded((prev) => !prev);
    if (onSelect) onSelect();
  };

  return (
    <motion.div
      whileHover={{ y: -1.5 }}
      transition={{ duration: 0.16 }}
      className={`rounded-2xl border transition-all duration-150 ${
        active
          ? 'border-[#4A78B0] bg-[#4A78B0]/12 ring-2 ring-[#4A78B0]/20 backdrop-blur-xl dark:border-[#6D9BD1] dark:bg-[#132240] dark:ring-[#6D9BD1]/25'
          : 'border-[#020C21]/10 bg-white/80 hover:border-[#4A78B0]/40 dark:border-white/12 dark:bg-[#0D1A36]/75 dark:hover:border-white/25'
      }`}
    >
      <motion.button
        type="button"
        whileTap={{ scale: 0.985 }}
        onClick={handleToggle}
        className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <h4 className="text-[16px] font-semibold leading-snug tracking-[-0.01em] text-[#020C21] dark:text-white">
            {finding.whatDetected}
          </h4>
          <p className="text-[14.5px] leading-relaxed text-[#425270] dark:text-slate-300">
            {finding.whereDetected}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 pt-0.5">
          <ClassificationBadge
            classification={finding.classification}
            confidence={finding.confidence}
          />
          <ChevronDown
            className={`h-4.5 w-4.5 text-[#59627E] dark:text-slate-300 transition-transform duration-200 ${
              expanded ? 'rotate-180' : ''
            }`}
          />
        </div>
      </motion.button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="space-y-3 rounded-b-2xl border-t border-[#020C21]/10 bg-[#E6EDF6]/65 px-5 py-4 text-[15px] leading-[1.7] dark:border-white/10 dark:bg-[#071024]/80">
              <p className="text-[#111D35] dark:text-slate-100">
                <span className="font-semibold text-[#020C21] dark:text-white">Why it stood out: </span>
                {finding.whyFlagged}
              </p>
              {finding.limitations && (
                <p className="text-[14px] leading-[1.65] text-[#425270] dark:text-slate-300">
                  <span className="font-semibold text-[#233252] dark:text-slate-200">Keep in mind: </span>
                  {finding.limitations}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

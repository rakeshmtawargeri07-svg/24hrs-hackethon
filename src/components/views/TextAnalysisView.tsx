import { ChevronDown, FileText, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EvidenceItem, ForensicFinding } from '../../types/forensics';
import { AiProbabilityMeter, ClassificationBadge, ExplainableFindingCard } from '../ForensicBadges';

export function TextAnalysisView({
  textItems,
  onGoToUpload,
}: {
  textItems: Array<EvidenceItem & { findings?: ForensicFinding[] }>;
  onGoToUpload: () => void;
}) {
  const [selectedId, setSelectedId] = useState<number | null>(textItems[0]?.id ?? null);
  const [highlightExcerpt, setHighlightExcerpt] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);
  const firstMatchRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (textItems.length > 0 && !textItems.some((t) => t.id === selectedId)) {
      setSelectedId(textItems[0].id);
    }
  }, [textItems, selectedId]);

  const current = textItems.find((t) => t.id === selectedId) ?? textItems[0];
  const fullText = current?.extractedText || '';
  const needle = (highlightExcerpt || searchTerm).trim();

  const matchCount = useMemo(() => {
    if (!fullText || !needle) return 0;
    const lowerText = fullText.toLowerCase();
    const lowerNeedle = needle.toLowerCase();
    let count = 0;
    let pos = lowerText.indexOf(lowerNeedle);
    while (pos !== -1) {
      count += 1;
      pos = lowerText.indexOf(lowerNeedle, pos + lowerNeedle.length);
    }
    return count;
  }, [fullText, needle]);

  useEffect(() => {
    if (needle && firstMatchRef.current) {
      firstMatchRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [needle, current?.id]);

  if (textItems.length === 0 || !current) {
    return (
      <div className="tl-card border-dashed p-12 text-center">
        <h3 className="text-lg font-bold text-[#020C21] dark:text-slate-100">
          No Text or Documents Yet
        </h3>
        <p className="mt-2 text-[15px] text-[#4D5B77] dark:text-slate-400">
          Upload TXT, PDF, or DOCX files—or paste text—to check writing patterns, repetition, and whether it sounds AI-written.
        </p>
        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.95 }}
          onClick={onGoToUpload}
          className="mt-6 rounded-full bg-[#0F1B31] px-6 py-3 text-[15px] font-semibold text-white shadow-[0_8px_20px_rgba(15,27,49,0.2)] hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:text-white dark:hover:bg-[#729BC7] transition-colors"
        >
          Upload Text
        </motion.button>
      </div>
    );
  }

  const findings = current.findings ?? [];
  const meta = current.metadataJson ?? {};
  const detectionLabel = typeof meta.detectionLabel === 'string' ? meta.detectionLabel : undefined;
  const aiProbability = typeof meta.aiProbability === 'number' ? meta.aiProbability : null;
  const stylometry = (meta.stylometry as Record<string, any> | undefined) ?? null;

  // Map raw writing signals to easy 0-100% gauges for everyday clarity
  const sentenceVarietyPct = stylometry
    ? Math.min(100, Math.max(8, Math.round(Number(stylometry.burstiness ?? 0.35) * 140)))
    : null;
  const vocabularyRichnessPct = stylometry
    ? Math.min(100, Math.max(10, Math.round(Number(stylometry.typeTokenRatio ?? 0.5) * 110)))
    : null;
  const repetitionPct = stylometry
    ? Math.min(
        100,
        Math.max(
          4,
          Math.round(
            (Number(stylometry.bigramRepetitionRate ?? 0) * 2.5 +
              Number(stylometry.trigramRepetitionRate ?? 0) * 4) *
              100
          )
        )
      )
    : null;

  const renderHighlightedText = () => {
    if (!fullText) {
      return (
        <span className="text-[#59627E] dark:text-slate-500">
          No readable text extracted from this file.
        </span>
      );
    }
    if (!needle) {
      return fullText;
    }
    const lowerText = fullText.toLowerCase();
    const lowerNeedle = needle.toLowerCase();
    const parts: React.ReactNode[] = [];
    let cursor = 0;
    let idx = lowerText.indexOf(lowerNeedle, cursor);
    let key = 0;
    while (idx !== -1) {
      if (idx > cursor) parts.push(fullText.slice(cursor, idx));
      const isFirst = key === 0;
      parts.push(
        <mark
          key={key++}
          ref={isFirst ? firstMatchRef : undefined}
          className="rounded bg-amber-200 px-1 text-[#020C21] dark:bg-amber-400/35 dark:text-amber-100"
        >
          {fullText.slice(idx, idx + needle.length)}
        </mark>
      );
      cursor = idx + needle.length;
      idx = lowerText.indexOf(lowerNeedle, cursor);
    }
    if (cursor < fullText.length) parts.push(fullText.slice(cursor));
    return parts.length > 0 ? parts : fullText;
  };

  return (
    <div className="space-y-5">
      {textItems.length > 1 && (
        <div className="tl-card flex flex-wrap items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-3">
            <label className="text-sm font-semibold text-[#4D5B77] dark:text-slate-300">
              Document
            </label>
            <select
              value={current.id}
              onChange={(e) => {
                setSelectedId(Number(e.target.value));
                setHighlightExcerpt('');
                setSearchTerm('');
              }}
              className="rounded-xl border border-[#020C21]/12 bg-[#E6EDF6]/60 px-3.5 py-2 text-[15px] font-medium text-[#020C21] focus:border-[#4A78B0] focus:bg-white focus:outline-none dark:border-white/12 dark:bg-[#081022] dark:text-slate-100 dark:focus:border-[#7EB2EB]"
            >
              {textItems.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.filename}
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

      {(stylometry?.isShortPassage || stylometry?.lowReliabilityShortText) && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-sm leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          Short text note: This sample only has {stylometry.wordCount} words. Short snippets give fewer clues, so results are best used alongside full context.
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Document Viewer with Interactive Search & Auto-Scroll */}
        <div className="tl-card p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#020C21] dark:text-slate-100">
              <FileText className="h-4 w-4 text-[#4A78B0] dark:text-[#7EB2EB]" />
              Document Text
            </h3>
            <div className="flex items-center gap-2">
              {needle && (
                <span className="text-xs font-medium text-[#59627E] dark:text-slate-400">
                  {matchCount} match{matchCount === 1 ? '' : 'es'}
                </span>
              )}
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#59627E]" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setHighlightExcerpt('');
                  }}
                  placeholder="Find in text..."
                  className="rounded-full border border-[#020C21]/12 bg-[#E6EDF6]/60 pl-9 pr-8 py-1.5 text-sm text-[#020C21] placeholder-[#59627E] focus:border-[#4A78B0] focus:bg-white focus:outline-none dark:border-white/12 dark:bg-[#081022] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-[#7EB2EB]"
                />
                {(searchTerm || highlightExcerpt) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      setHighlightExcerpt('');
                    }}
                    aria-label="Clear highlight"
                    className="absolute right-2.5 top-2 text-[#59627E] hover:text-[#020C21] dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="mt-4 max-h-[400px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-[#020C21]/10 bg-[#E6EDF6]/60 p-4 text-[15px] leading-relaxed text-[#020C21] dark:border-white/10 dark:bg-[#081022] dark:text-slate-200">
            {renderHighlightedText()}
          </div>

          <p className="mt-4 text-[15px] leading-relaxed text-[#4D5B77] dark:text-slate-300">
            {current.technicalSummary}
          </p>
        </div>

        {/* Friendly Writing Style Check + Findings */}
        <div className="space-y-5 lg:col-span-5">
          <div className="tl-card p-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[#020C21] dark:text-slate-100">
                Writing Style Patterns
              </h3>
              <span className="text-sm font-medium text-[#59627E] dark:text-slate-400">
                {String(stylometry?.wordCount ?? meta.wordCount ?? 0)} words ·{' '}
                {String(stylometry?.sentenceCount ?? '—')} sentences
              </span>
            </div>

            {stylometry ? (
              <div className="mt-4 space-y-4 text-sm">
                <div>
                  <div className="flex justify-between font-medium text-[#020C21] dark:text-slate-200">
                    <span>Sentence Variety</span>
                    <span className="text-[#4D5B77] dark:text-slate-400">
                      {sentenceVarietyPct! >= 45 ? 'Natural mix' : 'Uniform rhythm'}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#E6EDF6] dark:bg-slate-800">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${sentenceVarietyPct}%` }}
                      transition={{ duration: 0.55 }}
                      className="h-full rounded-full bg-[#4A78B0] dark:bg-[#7EB2EB]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between font-medium text-[#020C21] dark:text-slate-200">
                    <span>Vocabulary Richness</span>
                    <span className="text-[#4D5B77] dark:text-slate-400">
                      {vocabularyRichnessPct! >= 50 ? 'Varied word choice' : 'Repetitive words'}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#E6EDF6] dark:bg-slate-800">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${vocabularyRichnessPct}%` }}
                      transition={{ duration: 0.55, delay: 0.06 }}
                      className="h-full rounded-full bg-[#1D4E89] dark:bg-[#5F88B4]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between font-medium text-[#020C21] dark:text-slate-200">
                    <span>Repeated Phrasing</span>
                    <span className="text-[#4D5B77] dark:text-slate-400">
                      {repetitionPct! >= 35 ? 'High repetition' : 'Low repetition'}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#E6EDF6] dark:bg-slate-800">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${repetitionPct}%` }}
                      transition={{ duration: 0.55, delay: 0.12 }}
                      className={`h-full rounded-full ${
                        repetitionPct! >= 35 ? 'bg-amber-500' : 'bg-[#0F1B31] dark:bg-slate-400'
                      }`}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-[#59627E] dark:text-slate-400">
                Style metrics unavailable for this text snippet.
              </p>
            )}

            <div className="mt-4 border-t border-[#020C21]/10 pt-3 dark:border-white/10">
              <motion.button
                type="button"
                whileTap={{ scale: 0.99 }}
                onClick={() => setShowTechnicalDetails((v) => !v)}
                aria-expanded={showTechnicalDetails}
                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-sm font-semibold text-[#4D5B77] hover:bg-[#E6EDF6]/65 hover:text-[#020C21] dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white transition-colors"
              >
                <span>Technical Details (Writing Statistics)</span>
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
                        <dt className="text-[#59627E] dark:text-slate-400">Sentence Burstiness</dt>
                        <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                          {stylometry ? `${stylometry.burstiness} (avg ${stylometry.avgSentenceLength}w)` : '—'}
                        </dd>
                      </div>
                      <div className="flex justify-between py-2">
                        <dt className="text-[#59627E] dark:text-slate-400">Lexical Diversity</dt>
                        <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                          {stylometry ? `${stylometry.typeTokenRatio} · Hapax ${stylometry.hapaxRatio}` : '—'}
                        </dd>
                      </div>
                      <div className="flex justify-between py-2">
                        <dt className="text-[#59627E] dark:text-slate-400">Phrase Repetition</dt>
                        <dd className="font-mono font-semibold tabular-nums text-[#020C21] dark:text-slate-100">
                          {stylometry
                            ? `${(Number(stylometry.bigramRepetitionRate) * 100).toFixed(1)}% / ${(Number(stylometry.trigramRepetitionRate) * 100).toFixed(1)}%`
                            : '—'}
                        </dd>
                      </div>
                      <div className="flex justify-between py-2">
                        <dt className="text-[#59627E] dark:text-slate-400">Reader Format</dt>
                        <dd className="font-mono font-semibold text-[#020C21] dark:text-slate-100">
                          {String(meta.parser ?? 'Text')}
                        </dd>
                      </div>
                    </dl>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className="tl-card p-6">
            <h3 className="text-base font-bold text-[#020C21] dark:text-slate-100">
              What Was Found in the Text
            </h3>
            <p className="mt-1 text-xs text-[#59627E] dark:text-slate-400">
              Click any item with a quoted snippet to highlight and jump to it.
            </p>
            <div className="mt-4 space-y-3">
              {findings.length === 0 ? (
                <p className="text-sm text-[#59627E] dark:text-slate-400">
                  No unusual AI phrasing or contradictions stood out.
                </p>
              ) : (
                findings.map((f) => (
                  <ExplainableFindingCard
                    key={f.id}
                    finding={f}
                    active={Boolean(highlightExcerpt && f.regionJson?.excerpt === highlightExcerpt)}
                    onSelect={
                      f.regionJson?.excerpt
                        ? () =>
                            setHighlightExcerpt(
                              highlightExcerpt === f.regionJson!.excerpt! ? '' : f.regionJson!.excerpt!
                            )
                        : undefined
                    }
                  />
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

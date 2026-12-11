import {
  Columns2,
  FolderSearch,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  PlusCircle,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { ThemeToggle } from '../context/ThemeContext';
import { apiFetch } from '../lib/api';
import { exportForensicPdfReport } from '../lib/pdfReport';
import { DashboardData, InvestigationDetail } from '../types/forensics';
import { CaseWorkspaceView } from './views/CaseWorkspaceView';
import { CompareImagesView } from './views/CompareImagesView';
import { DashboardView } from './views/DashboardView';
import { NewInvestigationView } from './views/NewInvestigationView';
import { SettingsView } from './views/SettingsView';

export type SimpleTab = 'overview' | 'case' | 'new' | 'compare' | 'settings';

const NAV_ITEMS: Array<{
  id: SimpleTab;
  label: string;
  breadcrumb: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', breadcrumb: 'Overview', icon: LayoutDashboard },
  { id: 'case', label: 'My Results', breadcrumb: 'Results & Inspector', icon: FolderSearch },
  { id: 'new', label: 'Check Media', breadcrumb: 'New Check', icon: PlusCircle },
  { id: 'compare', label: 'Compare Photos', breadcrumb: 'Compare Photos', icon: Columns2 },
  { id: 'settings', label: 'Settings', breadcrumb: 'Settings', icon: SlidersHorizontal },
];

export function WorkspaceShell({ onBackToLanding }: { onBackToLanding: () => void }) {
  const { user, dbUser, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<SimpleTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const [activeInvestigation, setActiveInvestigation] = useState<InvestigationDetail | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [queuedQuickFiles, setQueuedQuickFiles] = useState<File[]>([]);

  const loadInvestigation = useCallback(
    async (id: number) => {
      if (!user) return;
      try {
        const res = await apiFetch<{ investigation: InvestigationDetail }>(
          user,
          `/api/investigations/${id}`
        );
        setActiveInvestigation(res.investigation);
      } catch (err: any) {
        setWorkspaceError(err?.message || 'Failed to load investigation.');
      }
    },
    [user]
  );

  const loadDashboard = useCallback(async () => {
    if (!user) return;
    setLoadingDashboard(true);
    setWorkspaceError(null);
    try {
      const data = await apiFetch<DashboardData>(user, '/api/dashboard');
      const investigations = Array.isArray(data?.investigations) ? data.investigations : [];
      const normalizedData: DashboardData = {
        stats: data?.stats ?? {
          totalFiles: 0,
          suspiciousFiles: 0,
          verifiedLowRiskFiles: 0,
          totalInvestigations: investigations.length,
          modalityCounts: { image: 0, video: 0, audio: 0, text: 0 },
          classificationCounts: {
            Suspicious: 0,
            'No Significant Indicators Detected': 0,
            Inconclusive: 0,
            'Analysis Unavailable': 0,
          },
        },
        investigations,
        recentActivity: Array.isArray(data?.recentActivity) ? data.recentActivity : [],
        evidenceItems: Array.isArray(data?.evidenceItems) ? data.evidenceItems : [],
      };
      setDashboardData(normalizedData);
      if (investigations.length > 0) {
        setActiveInvestigation((prev) => {
          const targetId =
            prev && investigations.some((i) => i.id === prev.id)
              ? prev.id
              : investigations[0].id;
          void loadInvestigation(targetId);
          return prev;
        });
      } else {
        setActiveInvestigation(null);
      }
    } catch (err: any) {
      setWorkspaceError(err?.message || 'Failed to load dashboard.');
    } finally {
      setLoadingDashboard(false);
    }
  }, [user, loadInvestigation]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleInvestigationCreated = (inv: InvestigationDetail) => {
    setActiveInvestigation(inv);
    setQueuedQuickFiles([]);
    setDashboardData((prev) => {
      if (!prev) return prev;
      const summary = {
        ...inv,
        evidenceCount: inv.evidenceItems.length,
        modalities: Array.from(new Set(inv.evidenceItems.map((e) => e.modality))),
      };
      return {
        ...prev,
        investigations: [summary, ...prev.investigations.filter((i) => i.id !== inv.id)],
      };
    });
    void loadDashboard();
    setActiveTab('case');
  };

  const handleOpenInvestigation = (id: number) => {
    void loadInvestigation(id);
    setActiveTab('case');
  };

  const handleQuickStageFiles = (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (arr.length === 0) return;
    setQueuedQuickFiles(arr);
    setActiveTab('new');
  };

  const handleExportPdf = async (invOrId: InvestigationDetail | number) => {
    if (!user) return;
    let target: InvestigationDetail | null = null;
    if (typeof invOrId === 'number') {
      const res = await apiFetch<{ investigation: InvestigationDetail }>(
        user,
        `/api/investigations/${invOrId}`
      );
      target = res.investigation;
    } else {
      target = invOrId;
    }
    if (!target) return;
    exportForensicPdfReport(
      target,
      dbUser?.displayName || user?.displayName || 'TruthLens User',
      dbUser?.includeLimitationsInExports ?? true
    );
    await apiFetch(user, `/api/investigations/${target.id}/log-export`, {
      method: 'POST',
    }).catch(() => {});
  };

  const handleDeleteInvestigation = async (id: number) => {
    if (!user) return;
    try {
      await apiFetch(user, `/api/investigations/${id}`, { method: 'DELETE' });
      if (activeInvestigation?.id === id) {
        setActiveInvestigation(null);
      }
      await loadDashboard();
    } catch (err: any) {
      setWorkspaceError(err?.message || 'Failed to delete check.');
    }
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];
  const displayName = dbUser?.displayName || user?.displayName || 'TruthLens Member';
  const avatarInitials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('') || 'TL';

  const searchMatches = (dashboardData?.investigations ?? [])
    .filter((inv) => {
      const q = globalSearch.trim().toLowerCase();
      if (!q) return false;
      return (
        inv.title.toLowerCase().includes(q) || inv.caseCode.toLowerCase().includes(q)
      );
    })
    .slice(0, 4);

  return (
    <MotionConfig reducedMotion="user">
      <div className="tl-workspace tl-workspace-bg relative flex min-h-screen text-[15px] text-[#020C21] dark:text-slate-100 transition-colors">
        {/* Dynamic Studio Atmospheric Backdrop */}
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="tl-forest-grid absolute inset-0" />
          <div className="tl-workspace-dots absolute inset-0" />
          <div className="tl-orb-a absolute -left-24 -top-24 h-[520px] w-[580px] rounded-full bg-[#6898D4]/25 blur-[110px] dark:bg-[#4A78B0]/28" />
          <div className="tl-orb-b absolute right-[-8%] top-[18%] h-[480px] w-[520px] rounded-full bg-white/80 blur-[110px] dark:bg-[#2F5B9E]/24" />
          <div className="tl-orb-c absolute bottom-[-10%] left-[32%] h-[440px] w-[560px] rounded-full bg-[#8CB4E4]/22 blur-[120px] dark:bg-[#1E3B6E]/32" />
        </div>

        {/* Floating Frosted Glass Sidebar */}
        <aside className="relative z-10 hidden w-72 shrink-0 p-3.5 pr-0 lg:block">
          <div className="sticky top-3.5 flex h-[calc(100vh-1.75rem)] flex-col rounded-[26px] border border-white/85 bg-white/68 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_18px_46px_rgba(22,44,82,0.08)] dark:border-white/12 dark:bg-[#0B1730]/75 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_20px_54px_rgba(2,8,23,0.5)]">
            <div className="border-b border-[#020C21]/10 px-5 py-5 dark:border-white/10">
              <motion.button
                type="button"
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.96 }}
                onClick={onBackToLanding}
                className="flex items-center gap-3 text-left group"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0F1B31] text-white shadow-[0_6px_16px_rgba(15,27,49,0.22)] group-hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:text-white dark:group-hover:bg-[#729BC7] transition-colors">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <span className="block text-base font-bold tracking-tight text-[#020C21] dark:text-white">
                    TruthLens
                  </span>
                  <span className="block text-xs font-medium text-[#4A78B0] dark:text-[#7EB2EB]">
                    Authenticity Studio
                  </span>
                </div>
              </motion.button>
            </div>

            <div className="flex-1 overflow-y-auto px-3.5 py-5">
              <p className="px-3.5 pb-2.5 text-xs font-semibold uppercase tracking-wider text-[#59627E] dark:text-slate-400">
                Workspace
              </p>
              <nav className="space-y-1.5">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <motion.button
                      key={item.id}
                      type="button"
                      whileHover={{ x: active ? 0 : 3 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => setActiveTab(item.id)}
                      className={`relative flex w-full items-center gap-3 rounded-full px-4 py-3 text-left text-[15px] transition-colors whitespace-nowrap ${
                        active
                          ? 'font-semibold text-white'
                          : 'font-medium text-[#4D5B77] hover:bg-white/75 hover:text-[#020C21] dark:text-slate-300 dark:hover:bg-white/8 dark:hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="workspace-nav-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-full bg-[#0F1B31] shadow-[0_10px_24px_rgba(15,27,49,0.22)] dark:bg-[#5F88B4] dark:shadow-[0_10px_24px_rgba(95,136,180,0.28)]"
                        />
                      )}
                      <Icon
                        className={`relative z-10 h-[18px] w-[18px] shrink-0 ${
                          active ? 'text-white' : 'text-[#59627E] dark:text-slate-400'
                        }`}
                      />
                      <span className="relative z-10 truncate">{item.label}</span>
                    </motion.button>
                  );
                })}
              </nav>
            </div>

            {/* Bottom User Account */}
            <div className="border-t border-[#020C21]/10 p-4 dark:border-white/10">
              <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-white/85 bg-white/75 p-3 backdrop-blur-md dark:border-white/10 dark:bg-[#0F1B35]/80">
                <div className="flex min-w-0 items-center gap-2.5">
                  {user?.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={displayName}
                      className="h-9 w-9 shrink-0 rounded-full object-cover border border-white/80 dark:border-white/15"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0F1B31] font-mono text-xs font-semibold text-white dark:bg-[#5F88B4]">
                      {avatarInitials}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#020C21] dark:text-white">
                      {displayName}
                    </p>
                    <p className="truncate text-xs text-[#59627E] dark:text-slate-400">
                      {user?.email}
                    </p>
                  </div>
                </div>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.9 }}
                  onClick={() => void logout()}
                  title="Sign Out"
                  aria-label="Sign Out"
                  className="shrink-0 rounded-full p-2 text-[#59627E] hover:bg-[#E6EDF6] hover:text-[#020C21] dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white transition-colors"
                >
                  <LogOut className="h-4 w-4" />
                </motion.button>
              </div>
            </div>
          </div>
        </aside>

        {/* Mobile Navigation Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <div className="fixed inset-0 z-50 flex lg:hidden">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 bg-[#020C21]/35 backdrop-blur-md dark:bg-black/75"
                onClick={() => setMobileMenuOpen(false)}
              />
              <motion.aside
                initial={{ x: -280 }}
                animate={{ x: 0 }}
                exit={{ x: -280 }}
                transition={{ type: 'spring', stiffness: 360, damping: 34 }}
                className="relative z-10 flex w-72 flex-col border-r border-white/80 bg-white/90 backdrop-blur-2xl dark:border-white/10 dark:bg-[#0A1328]/95"
              >
                <div className="flex items-center justify-between border-b border-[#020C21]/10 px-5 py-4 dark:border-white/10">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0F1B31] text-white dark:bg-[#5F88B4]">
                      <ShieldCheck className="h-4 w-4" />
                    </div>
                    <span className="text-base font-bold text-[#020C21] dark:text-white">
                      TruthLens
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-full p-1.5 text-[#59627E] hover:bg-[#E6EDF6] hover:text-[#020C21] dark:hover:bg-white/10 dark:hover:text-white"
                    aria-label="Close navigation menu"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <nav className="flex-1 space-y-1.5 p-3.5">
                  {NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`flex w-full items-center gap-3 rounded-full px-4 py-3 text-left text-sm font-medium ${
                          active
                            ? 'bg-[#0F1B31] font-semibold text-white dark:bg-[#5F88B4]'
                            : 'text-[#4D5B77] hover:bg-white/75 hover:text-[#020C21] dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white'
                        }`}
                      >
                        <Icon className="h-4.5 w-4.5 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
                <div className="space-y-2.5 border-t border-[#020C21]/10 p-4 dark:border-white/10">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-[#59627E] dark:text-slate-400">Theme</span>
                    <ThemeToggle />
                  </div>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="flex w-full items-center justify-center gap-2 rounded-full border border-[#020C21]/15 px-3 py-2.5 text-sm font-medium text-[#020C21] hover:bg-white dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Main Content Shell */}
        <div className="relative z-10 flex min-w-0 flex-1 flex-col">
          {/* Floating Frosted Glass Top Utility Bar */}
          <div className="sticky top-3.5 z-20 px-4 pt-3.5 sm:px-6 lg:px-8">
            <header className="mx-auto flex w-full max-w-[1680px] items-center justify-between gap-4 rounded-[22px] border border-white/85 bg-white/72 px-5 py-3 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_12px_32px_rgba(22,44,82,0.07)] dark:border-white/12 dark:bg-[#0B1730]/78 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_14px_38px_rgba(2,8,23,0.45)]">
              <div className="flex min-w-0 items-center gap-3">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  onClick={() => setMobileMenuOpen(true)}
                  className="rounded-full border border-white/80 bg-white/75 p-2 text-[#0F1B31] hover:bg-white dark:border-white/10 dark:bg-[#0F1B35] dark:text-slate-200 dark:hover:bg-white/10 lg:hidden"
                  aria-label="Open menu"
                >
                  <Menu className="h-4.5 w-4.5" />
                </motion.button>
                <div className="flex items-center gap-2 text-sm font-medium">
                  <span className="text-[#59627E] dark:text-slate-400">TruthLens</span>
                  <span className="text-[#A7B4C6] dark:text-slate-600">/</span>
                  <span className="font-semibold text-[#020C21] dark:text-white truncate">
                    {currentNav.breadcrumb}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="relative hidden sm:block w-60 md:w-76">
                  <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-[#59627E]" />
                  <input
                    type="text"
                    value={globalSearch}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
                    onChange={(e) => setGlobalSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && activeTab !== 'overview') {
                        setActiveTab('overview');
                        setSearchFocused(false);
                      }
                    }}
                    placeholder="Search saved checks..."
                    className="w-full rounded-full border border-white/85 bg-white/75 pl-10 pr-8 py-2 text-sm text-[#020C21] placeholder-[#59627E] focus:border-[#4A78B0] focus:bg-white focus:outline-none dark:border-white/15 dark:bg-[#0F1B35]/80 dark:text-slate-100 dark:placeholder-slate-400 dark:focus:border-[#6D9BD1] transition-colors"
                  />
                  {globalSearch && (
                    <button
                      type="button"
                      onClick={() => setGlobalSearch('')}
                      aria-label="Clear search"
                      className="absolute right-3 top-2.5 rounded-full p-0.5 text-[#59627E] hover:text-[#020C21] dark:hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}

                  <AnimatePresence>
                    {searchFocused && globalSearch.trim().length > 0 && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.98 }}
                        transition={{ duration: 0.16 }}
                        className="absolute left-0 right-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-white/85 bg-white/95 p-1.5 shadow-[0_18px_44px_rgba(15,27,49,0.18)] backdrop-blur-2xl dark:border-white/15 dark:bg-[#0D172E]/95"
                      >
                        {searchMatches.map((inv) => (
                          <button
                            key={inv.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleOpenInvestigation(inv.id);
                              setSearchFocused(false);
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left text-sm hover:bg-[#E6EDF6]/80 dark:hover:bg-white/10 transition-colors"
                          >
                            <span className="truncate font-medium text-[#020C21] dark:text-slate-100">
                              {inv.title}
                            </span>
                            <span className="shrink-0 text-xs font-semibold text-[#4A78B0] dark:text-[#7EB2EB]">
                              Open
                            </span>
                          </button>
                        ))}
                        {searchMatches.length === 0 && (
                          <p className="px-3.5 py-2.5 text-sm text-[#59627E] dark:text-slate-400">
                            No matching checks found
                          </p>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <ThemeToggle />

                {activeTab !== 'new' && (
                  <motion.button
                    type="button"
                    whileHover={{ y: -1, scale: 1.02 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setActiveTab('new')}
                    className="inline-flex items-center gap-2 rounded-full bg-[#0F1B31] px-4.5 py-2 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(15,27,49,0.2)] hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:text-white dark:hover:bg-[#729BC7] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Check Media</span>
                  </motion.button>
                )}

                <motion.button
                  type="button"
                  whileHover={{ scale: 1.06 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={() => setActiveTab('settings')}
                  title={`${displayName} — Settings`}
                  className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/85 bg-white/80 text-xs font-semibold text-[#0F1B31] hover:border-[#4A78B0] dark:border-white/15 dark:bg-[#0F1B35] dark:text-slate-200 dark:hover:border-[#6D9BD1] overflow-hidden"
                >
                  {user?.photoURL ? (
                    <img src={user.photoURL} alt={displayName} className="h-full w-full object-cover" />
                  ) : (
                    avatarInitials
                  )}
                </motion.button>
              </div>
            </header>
          </div>

          <main className="mx-auto w-full max-w-[1680px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
            {workspaceError && (
              <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-sm text-rose-800 backdrop-blur-md dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
                <span>{workspaceError}</span>
                <button
                  type="button"
                  onClick={() => void loadDashboard()}
                  className="shrink-0 rounded-full border border-rose-300 bg-white px-3.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-400/40 dark:bg-transparent dark:text-rose-100 dark:hover:bg-rose-500/20"
                >
                  Retry
                </button>
              </div>
            )}

            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 12, scale: 0.995 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.995 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeTab === 'overview' && (
                  <DashboardView
                    data={dashboardData}
                    loading={loadingDashboard}
                    externalSearch={globalSearch}
                    onExternalSearchChange={setGlobalSearch}
                    onNewInvestigation={() => setActiveTab('new')}
                    onQuickDropFiles={handleQuickStageFiles}
                    onOpenInvestigation={handleOpenInvestigation}
                    onExportInvestigation={(id) => void handleExportPdf(id)}
                    onDeleteInvestigation={(id) => void handleDeleteInvestigation(id)}
                  />
                )}

                {activeTab === 'new' && (
                  <NewInvestigationView
                    initialFiles={queuedQuickFiles}
                    onConsumedInitialFiles={() => setQueuedQuickFiles([])}
                    onSwitchToCompare={() => setActiveTab('compare')}
                    onInvestigationCreated={handleInvestigationCreated}
                  />
                )}

                {activeTab === 'compare' && (
                  <CompareImagesView
                    previousImages={(dashboardData?.evidenceItems ?? []).filter(
                      (item) => item.modality === 'image'
                    )}
                  />
                )}

                {activeTab === 'case' && (
                  <CaseWorkspaceView
                    investigations={dashboardData?.investigations ?? []}
                    activeInvestigation={activeInvestigation}
                    analystOrg={dbUser?.displayName || user?.displayName || 'TruthLens'}
                    includeLimitations={dbUser?.includeLimitationsInExports ?? true}
                    onSelectInvestigation={(id) => void loadInvestigation(id)}
                    onInvestigationUpdated={(inv) => {
                      setActiveInvestigation(inv);
                      void loadDashboard();
                    }}
                    onDownloadPdf={(inv) => void handleExportPdf(inv)}
                    onNewInvestigation={() => setActiveTab('new')}
                  />
                )}

                {activeTab === 'settings' && <SettingsView />}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>
    </MotionConfig>
  );
}

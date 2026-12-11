import { Check, Loader2, Moon, Sun } from 'lucide-react';
import { motion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { apiFetch } from '../../lib/api';

export function SettingsView() {
  const { user, dbUser, refreshProfile } = useAuth();
  const { theme, setTheme } = useTheme();
  const [displayName, setDisplayName] = useState(dbUser?.displayName || '');
  const [includeNotesInExports, setIncludeNotesInExports] = useState(
    dbUser?.includeLimitationsInExports ?? true
  );
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (dbUser) {
      setDisplayName(dbUser.displayName || '');
      setIncludeNotesInExports(dbUser.includeLimitationsInExports ?? true);
    }
  }, [dbUser]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setSavedBanner(false);
    setErrorMsg(null);
    try {
      await apiFetch(user, '/api/me/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName,
          includeLimitationsInExports: includeNotesInExports,
        }),
      });
      await refreshProfile();
      setSavedBanner(true);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-[#020C21] dark:text-slate-50">
          Settings
        </h1>
        <p className="mt-1 text-[15px] text-[#4D5B77] dark:text-slate-400">
          Customize your workspace appearance, display name, and PDF report preferences.
        </p>
      </div>

      {/* Appearance Theme Switcher */}
      <div className="tl-card p-6">
        <h2 className="text-lg font-bold text-[#020C21] dark:text-slate-100">Appearance</h2>
        <p className="mt-1 text-sm text-[#4D5B77] dark:text-slate-400">
          Switch between Studio Light and Midnight Navy mode.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3.5">
          <motion.button
            type="button"
            whileHover={{ y: -1.5 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => setTheme('light')}
            className={`flex items-center justify-center gap-2 rounded-full border px-4 py-3 text-sm font-semibold transition-all ${
              theme === 'light'
                ? 'border-[#4A78B0]/40 bg-[#0F1B31] text-white shadow-[0_8px_20px_rgba(15,27,49,0.2)]'
                : 'border-[#020C21]/12 bg-[#E6EDF6]/65 text-[#4D5B77] hover:bg-white dark:border-white/12 dark:bg-[#081022] dark:text-slate-300 dark:hover:bg-white/5'
            }`}
          >
            <Sun className="h-4.5 w-4.5 text-amber-400" />
            <span>Studio Light</span>
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ y: -1.5 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => setTheme('dark')}
            className={`flex items-center justify-center gap-2 rounded-full border px-4 py-3 text-sm font-semibold transition-all ${
              theme === 'dark'
                ? 'border-[#5F88B4]/50 bg-[#5F88B4] text-white shadow-[0_8px_20px_rgba(95,136,180,0.28)]'
                : 'border-[#020C21]/12 bg-[#E6EDF6]/65 text-[#4D5B77] hover:bg-white dark:border-white/12 dark:bg-[#081022] dark:text-slate-300 dark:hover:bg-white/5'
            }`}
          >
            <Moon className="h-4.5 w-4.5 text-[#4A78B0] dark:text-white" />
            <span>Midnight Navy</span>
          </motion.button>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <div className="tl-card p-6 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-[#020C21] dark:text-slate-100">
              Account &amp; Report Preferences
            </h2>
            <p className="mt-1 text-sm text-[#4D5B77] dark:text-slate-400">
              Your name appears in the workspace and on downloaded PDF reports.
            </p>
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#020C21] dark:text-slate-300">
              Email Address
            </label>
            <input
              type="text"
              disabled
              value={dbUser?.email || user?.email || ''}
              className="mt-2 w-full rounded-xl border border-[#020C21]/10 bg-[#E6EDF6]/80 px-4 py-2.5 text-[15px] text-[#59627E] dark:border-white/10 dark:bg-[#081022]/80 dark:text-slate-400"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#020C21] dark:text-slate-300">
              Your Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Enter your name"
              className="mt-2 w-full rounded-xl border border-[#020C21]/12 bg-[#E6EDF6]/65 px-4 py-2.5 text-[15px] text-[#020C21] focus:border-[#4A78B0] focus:bg-white focus:outline-none dark:border-white/12 dark:bg-[#081022] dark:text-slate-100 dark:focus:border-[#7EB2EB]"
            />
          </div>

          <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#020C21]/10 bg-[#E6EDF6]/60 px-4 py-3.5 dark:border-white/10 dark:bg-[#081022]">
            <div>
              <p className="text-sm font-semibold text-[#020C21] dark:text-slate-100">
                Include context notes in PDF reports
              </p>
              <p className="mt-0.5 text-[13px] text-[#59627E] dark:text-slate-400">
                Adds helpful reminders about what each check can and cannot prove.
              </p>
            </div>
            <motion.button
              type="button"
              role="switch"
              whileTap={{ scale: 0.92 }}
              aria-checked={includeNotesInExports}
              onClick={() => setIncludeNotesInExports((v) => !v)}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                includeNotesInExports
                  ? 'bg-[#0F1B31] dark:bg-[#5F88B4]'
                  : 'bg-[#020C21]/20 dark:bg-white/20'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  includeNotesInExports ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </motion.button>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3.5 text-sm text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
              {errorMsg}
            </div>
          )}

          {savedBanner && (
            <div className="flex items-center gap-2 rounded-xl border border-[#4A78B0]/30 bg-[#4A78B0]/12 p-3.5 text-sm text-[#1D4E89] dark:border-[#5F88B4]/40 dark:bg-[#5F88B4]/15 dark:text-[#89B8EA]">
              <Check className="h-4.5 w-4.5" />
              <span>Preferences saved.</span>
            </div>
          )}

          <motion.button
            type="submit"
            whileHover={{ y: -1.5 }}
            whileTap={{ scale: 0.96 }}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-full bg-[#0F1B31] px-6 py-3 text-[15px] font-semibold text-white shadow-[0_10px_24px_rgba(15,27,49,0.22)] hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:text-white dark:hover:bg-[#729BC7] transition-colors disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4.5 w-4.5 animate-spin" />}
            <span>Save Changes</span>
          </motion.button>
        </div>
      </form>
    </div>
  );
}

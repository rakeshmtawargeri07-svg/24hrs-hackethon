import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import { formatSupabaseAuthError, useAuth } from '../context/AuthContext';
import { signInWithGoogle, supabase } from '../supabaseClient.js';

export type AuthModalMode = 'signin' | 'signup';

interface AuthModalProps {
  isOpen: boolean;
  initialMode: AuthModalMode;
  onClose: () => void;
  onAuthenticated: () => void;
}

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.08.72-2.46 1.15-4.23 1.15-3.25 0-6-2.19-6.98-5.14H1.01v3.14C3.03 21.15 7.21 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.02 14c-.25-.72-.39-1.49-.39-2.29s.14-1.57.39-2.29V6.28H1.01A11.98 11.98 0 0 0 0 11.71c0 1.93.46 3.75 1.01 5.43L5.02 14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.79 0 3.4.62 4.67 1.83l3.5-3.5C18.07 1.19 15.3 0 12 0 7.21 0 3.03 2.85 1.01 6.28l4.01 3.14C6 6.94 8.75 4.75 12 4.75Z"
      />
    </svg>
  );
}

export function AuthModal({
  isOpen,
  initialMode,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const { applySession, authError, clearAuthError } = useAuth();
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const busy = submitting || googleLoading;
  const displayedError = errorMsg || authError;

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setErrorMsg(null);
      setInfoMsg(null);
    }
  }, [isOpen, initialMode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, busy, onClose]);

  const switchMode = (next: AuthModalMode) => {
    setMode(next);
    setErrorMsg(null);
    setInfoMsg(null);
    clearAuthError();
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);
    clearAuthError();

    try {
      const result = await signInWithGoogle();
      if (result.redirected) {
        return;
      }
      if (result.error) {
        setErrorMsg(formatSupabaseAuthError(result.error));
        return;
      }
      if (!result.session) {
        setErrorMsg('Google sign-in did not establish a session. Please try again.');
        return;
      }

      await applySession(result.session);
      onAuthenticated();
    } catch (err: unknown) {
      setErrorMsg(formatSupabaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMsg('Please enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
        });

        if (error) {
          setErrorMsg(formatSupabaseAuthError(error));
          return;
        }

        if (!data.session) {
          setInfoMsg('Check your email and confirm your account before logging in.');
          return;
        }

        await applySession(data.session);
        onAuthenticated();
        return;
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        setErrorMsg(formatSupabaseAuthError(error));
        return;
      }

      if (!data.session) {
        setErrorMsg('Check your email and confirm your account before logging in.');
        return;
      }

      await applySession(data.session);
      onAuthenticated();
    } catch (err: unknown) {
      setErrorMsg(formatSupabaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => {
              if (!busy) onClose();
            }}
            className="fixed inset-0 bg-[#020C21]/35 backdrop-blur-md dark:bg-black/75"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-md rounded-[28px] border border-white/85 bg-white/90 p-6 text-[#020C21] shadow-[0_24px_64px_rgba(11,26,50,0.18)] backdrop-blur-2xl dark:border-white/15 dark:bg-[#0B152A]/95 dark:text-slate-100"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="auth-modal-title"
                  className="text-lg font-bold tracking-tight text-slate-900 dark:text-white"
                >
                  {mode === 'signin' ? 'Sign in to TruthLens' : 'Create your TruthLens account'}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {mode === 'signin'
                    ? 'Access your saved checks, visual comparisons, and PDF reports.'
                    : 'Start checking photos, videos, audio, and text in seconds.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  onClose();
                }}
                disabled={busy}
                aria-label="Close"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-1 rounded-full border border-[#020C21]/10 bg-[#E6EDF6]/80 p-1 dark:border-white/10 dark:bg-[#060D1E]">
              <button
                type="button"
                onClick={() => switchMode('signin')}
                disabled={busy}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'signin'
                    ? 'bg-[#0F1B31] text-white dark:bg-[#5F88B4] dark:text-white'
                    : 'text-[#4D5B77] hover:text-[#020C21] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                disabled={busy}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'signup'
                    ? 'bg-[#0F1B31] text-white dark:bg-[#5F88B4] dark:text-white'
                    : 'text-[#4D5B77] hover:text-[#020C21] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Sign Up
              </button>
            </div>

            <div className="mt-5">
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-2.5 rounded-full border border-[#020C21]/15 bg-white/90 px-4 py-2.5 text-sm font-semibold text-[#020C21] hover:bg-white dark:border-white/15 dark:bg-[#0F1B35] dark:text-slate-100 dark:hover:bg-[#17284A] transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                {googleLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <GoogleIcon />
                )}
                <span>{googleLoading ? 'Connecting with Google...' : 'Continue with Google'}</span>
              </button>
            </div>

            <div className="my-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
              <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap">
                or with email
              </span>
              <div className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="you@example.com"
                  className="mt-1.5 w-full rounded-xl border border-[#020C21]/12 bg-[#E6EDF6]/65 px-3.5 py-2.5 text-sm text-[#020C21] placeholder-[#59627E]/70 focus:border-[#4A78B0] focus:bg-white focus:outline-none dark:border-white/15 dark:bg-[#060D1E] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-[#5F88B4]"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                    className="w-full rounded-xl border border-[#020C21]/12 bg-[#E6EDF6]/65 px-3.5 py-2.5 pr-10 text-sm text-[#020C21] placeholder-[#59627E]/70 focus:border-[#4A78B0] focus:bg-white focus:outline-none dark:border-white/15 dark:bg-[#060D1E] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-[#5F88B4]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0F1B31] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1A2B45] dark:bg-[#5F88B4] dark:text-white dark:hover:bg-[#729BC7] transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>
                  {submitting
                    ? mode === 'signin'
                      ? 'Signing in...'
                      : 'Creating account...'
                    : mode === 'signin'
                    ? 'Sign in'
                    : 'Create account'}
                </span>
              </button>

              {displayedError && (
                <p
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{displayedError}</span>
                </p>
              )}

              {infoMsg && (
                <p
                  role="status"
                  className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300"
                >
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{infoMsg}</span>
                </p>
              )}
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

import type { Session, User as SupabaseUser } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { getInitialOAuthError, supabase } from '../supabaseClient.js';
import { UserProfile } from '../types/forensics';

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  getIdToken: () => Promise<string>;
}

const inFlightProfileSync = new Map<string, Promise<UserProfile>>();

function toAuthUser(supaUser: SupabaseUser, initialToken: string): AuthUser {
  const meta = (supaUser.user_metadata ?? {}) as Record<string, unknown>;
  const displayName =
    typeof meta.full_name === 'string' && meta.full_name.trim()
      ? meta.full_name.trim()
      : typeof meta.name === 'string' && meta.name.trim()
      ? meta.name.trim()
      : supaUser.email
      ? supaUser.email.split('@')[0]
      : null;
  const photoURL =
    typeof meta.avatar_url === 'string' && meta.avatar_url.trim()
      ? meta.avatar_url.trim()
      : null;

  return {
    uid: supaUser.id,
    email: supaUser.email ?? null,
    displayName,
    photoURL,
    getIdToken: async () => {
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token || initialToken;
    },
  };
}

export function formatSupabaseAuthError(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof (err as { message?: unknown })?.message === 'string'
      ? String((err as { message?: unknown }).message)
      : '';
  const lower = raw.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. Please try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address using the link sent to your inbox before signing in.';
  }
  if (lower.includes('user already registered')) {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (lower.includes('password should be at least')) {
    return 'Password must be at least 6 characters long.';
  }
  if (lower.includes('unable to validate email address') || lower.includes('invalid email')) {
    return 'Please enter a valid email address.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'Google sign-in is not enabled in your Supabase project yet. Enable the Google provider in Supabase Authentication -> Providers.';
  }
  if (lower.includes('redirect_uri_mismatch') || lower.includes('redirect url')) {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return origin
      ? `Add "${origin}/auth/callback" to your Supabase Authentication -> URL Configuration -> Redirect URLs and try again.`
      : 'This deployment URL is not in your Supabase Redirect URLs allowlist.';
  }
  if (lower.includes('code verifier') || lower.includes('bad_oauth_state')) {
    return 'Google sign-in session verification failed. Ensure this deployment URL is listed in Supabase Redirect URLs and try again.';
  }
  if (lower.includes('access_denied')) {
    return 'Google sign-in was cancelled or denied.';
  }

  return raw || 'Authentication failed. Please try again.';
}

interface AuthContextValue {
  user: AuthUser | null;
  dbUser: UserProfile | null;
  loading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  applySession: (session: Session | null) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [dbUser, setDbUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(() => {
    const initialErr = getInitialOAuthError();
    return initialErr ? formatSupabaseAuthError(new Error(initialErr)) : null;
  });

  const syncProfile = useCallback(async (authUser: AuthUser | null, throwOnError = false) => {
    if (!authUser) {
      setDbUser(null);
      return;
    }
    try {
      let profilePromise = inFlightProfileSync.get(authUser.uid);
      if (!profilePromise) {
        profilePromise = (async () => {
          const res = await apiFetch<{ user: UserProfile }>(authUser, '/api/me');
          return res.user;
        })().finally(() => {
          inFlightProfileSync.delete(authUser.uid);
        });
        inFlightProfileSync.set(authUser.uid, profilePromise);
      }
      const syncedUser = await profilePromise;
      setDbUser(syncedUser);
      setAuthError(null);
    } catch (err: unknown) {
      setAuthError(formatSupabaseAuthError(err));
      if (throwOnError) {
        throw err;
      }
    }
  }, []);

  const applySession = useCallback(
    async (session: Session | null) => {
      if (session?.user && session.access_token) {
        const mapped = toAuthUser(session.user, session.access_token);
        setUser(mapped);
        await syncProfile(mapped, false);
      } else {
        setUser(null);
        setDbUser(null);
      }
    },
    [syncProfile]
  );

  useEffect(() => {
    let mounted = true;

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!mounted) return;
        await applySession(data.session ?? null);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      void applySession(session).finally(() => {
        if (mounted) setLoading(false);
      });
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [applySession]);

  const logout = useCallback(async () => {
    await supabase.auth.signOut();
    setUser(null);
    setDbUser(null);
    setAuthError(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    await syncProfile(user, true);
  }, [syncProfile, user]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        dbUser,
        loading,
        authError,
        clearAuthError,
        applySession,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

import { createClient } from '@supabase/supabase-js';

// Replace these values with your Supabase project URL and publishable/anon public key.
export const SUPABASE_URL = 'https://qfvehklpeeihvclkafra.supabase.co/rest/v1/';
export const SUPABASE_PUBLIC_KEY = 'sb_publishable_HLs5rJdGCwZsacg6WtNKWQ_J_ORKqrB';

// Supabase JS expects the base project URL (without /rest/v1/).
export const supabaseProjectUrl = SUPABASE_URL.replace(/\/rest\/v1\/?$/, '');

const OAUTH_CHANNEL_NAME = 'truthlens_supabase_oauth';
const OAUTH_STORAGE_KEY = 'truthlens_supabase_oauth_result';
const OAUTH_PENDING_KEY = 'truthlens_oauth_pending';

// Capture URL OAuth parameters before GoTrueClient._initialize() cleans them via history.replaceState
const INITIAL_LOCATION =
  typeof window !== 'undefined'
    ? {
        pathname: window.location.pathname || '/',
        search: window.location.search || '',
        hash: window.location.hash || '',
      }
    : { pathname: '/', search: '', hash: '' };

const INITIAL_SEARCH_PARAMS = new URLSearchParams(INITIAL_LOCATION.search);
const INITIAL_HASH_PARAMS = new URLSearchParams(INITIAL_LOCATION.hash.replace(/^#/, ''));

const INITIAL_OAUTH_ERROR =
  INITIAL_SEARCH_PARAMS.get('error_description') ||
  INITIAL_SEARCH_PARAMS.get('error') ||
  INITIAL_HASH_PARAMS.get('error_description') ||
  INITIAL_HASH_PARAMS.get('error') ||
  null;

const HAD_INITIAL_OAUTH_SUCCESS =
  !INITIAL_OAUTH_ERROR &&
  (INITIAL_SEARCH_PARAMS.has('code') || INITIAL_HASH_PARAMS.has('access_token'));

const IS_CALLBACK_POPUP_WINDOW =
  typeof window !== 'undefined' &&
  INITIAL_LOCATION.pathname.startsWith('/auth/callback') &&
  (Boolean(window.opener && !window.opener.closed) ||
    window.name === 'truthlens_google_oauth');

export function getInitialOAuthError() {
  return INITIAL_OAUTH_ERROR;
}

export function hasInitialOAuthSuccessParams() {
  return HAD_INITIAL_OAUTH_SUCCESS;
}

function setPendingOAuthFlag() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(OAUTH_PENDING_KEY, '1');
  } catch {
    // ignore
  }
  try {
    window.localStorage.setItem(OAUTH_PENDING_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}

export function clearPendingOAuthFlag() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(OAUTH_PENDING_KEY);
  } catch {
    // ignore
  }
  try {
    window.localStorage.removeItem(OAUTH_PENDING_KEY);
  } catch {
    // ignore
  }
}

export function consumePendingOAuthRedirect() {
  if (typeof window === 'undefined') return false;
  let pending = false;
  try {
    if (window.sessionStorage.getItem(OAUTH_PENDING_KEY) === '1') {
      pending = true;
    }
  } catch {
    // ignore
  }
  try {
    const tsRaw = window.localStorage.getItem(OAUTH_PENDING_KEY);
    if (tsRaw && Date.now() - Number(tsRaw) < 5 * 60 * 1000) {
      pending = true;
    }
  } catch {
    // ignore
  }
  clearPendingOAuthFlag();
  return pending || HAD_INITIAL_OAUTH_SUCCESS;
}

export const supabase = createClient(supabaseProjectUrl, SUPABASE_PUBLIC_KEY, {
  auth: {
    flowType: 'pkce',
    detectSessionInUrl: !IS_CALLBACK_POPUP_WINDOW,
    persistSession: true,
    autoRefreshToken: true,
  },
});

function createRelayId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '');
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Initiates Google OAuth via Supabase.
 * - In normal standalone browser tabs (deployed URLs, Cloud Run, localhost): uses full-page redirect
 *   so browser popup blockers, COOP window.opener severing, and storage partitioning never break sign-in.
 * - Inside embedded iframes (where Google blocks iframe framing): synchronously opens a popup window
 *   and listens across postMessage, BroadcastChannel, localStorage, and the server OAuth relay.
 *
 * @returns {Promise<{ session: import('@supabase/supabase-js').Session | null; error: Error | null; redirected?: boolean }>}
 */
export async function signInWithGoogle() {
  if (typeof window === 'undefined') {
    return { session: null, error: new Error('Google sign-in must run in a browser.') };
  }

  const redirectTo = `${window.location.origin}/auth/callback`;

  try {
    window.localStorage.removeItem(OAUTH_STORAGE_KEY);
  } catch {
    // ignore storage access issues
  }

  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }

  // Standalone deployed / direct browser tab: use standard full-page OAuth redirect.
  if (!inIframe) {
    setPendingOAuthFlag();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });

    if (error) {
      clearPendingOAuthFlag();
      return { session: null, error };
    }

    const authUrl = data?.url;
    if (!authUrl) {
      clearPendingOAuthFlag();
      return { session: null, error: new Error('Unable to generate Google sign-in URL.') };
    }

    window.location.assign(authUrl);
    return { session: null, error: null, redirected: true };
  }

  // Embedded iframe: open the popup synchronously before awaiting signInWithOAuth so popup blockers allow it.
  const relayId = createRelayId();
  const width = 520;
  const height = 640;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));

  const popup = window.open(
    `/auth/oauth-popup?relay=${encodeURIComponent(relayId)}`,
    'truthlens_google_oauth',
    `width=${width},height=${height},left=${left},top=${top},scrollbars=yes,resizable=yes`
  );

  if (!popup) {
    return {
      session: null,
      error: new Error('Popup was blocked by your browser. Please allow popups and try again.'),
    };
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      queryParams: {
        prompt: 'select_account',
      },
    },
  });

  if (error) {
    try {
      popup.close();
    } catch {
      // ignore
    }
    return { session: null, error };
  }

  const authUrl = data?.url;
  if (!authUrl) {
    try {
      popup.close();
    } catch {
      // ignore
    }
    return { session: null, error: new Error('Unable to generate Google sign-in URL.') };
  }

  try {
    popup.location.replace(authUrl);
  } catch {
    popup.location.href = authUrl;
  }

  return await new Promise((resolve) => {
    let settled = false;
    let relaySupported = true;
    /** @type {BroadcastChannel | null} */
    let channel = null;
    /** @type {ReturnType<typeof setInterval> | null} */
    let closePoll = null;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let closeGraceTimer = null;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('storage', onStorage);
      if (channel) {
        try {
          channel.close();
        } catch {
          // ignore
        }
        channel = null;
      }
      if (closePoll) {
        clearInterval(closePoll);
        closePoll = null;
      }
      if (closeGraceTimer) {
        clearTimeout(closeGraceTimer);
        closeGraceTimer = null;
      }
      try {
        window.localStorage.removeItem(OAUTH_STORAGE_KEY);
      } catch {
        // ignore
      }
    };

    const fetchRelayPayload = async () => {
      if (!relaySupported || settled) return null;
      try {
        const res = await fetch(`/api/auth/oauth-relay/${encodeURIComponent(relayId)}`, {
          method: 'GET',
          cache: 'no-store',
        });
        if (!res.ok) {
          if (res.status === 404 || res.status === 405) relaySupported = false;
          return null;
        }
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) {
          relaySupported = false;
          return null;
        }
        const json = await res.json();
        if (json?.ready) {
          return {
            type: 'SUPABASE_OAUTH_CALLBACK',
            search: json.search || '',
            hash: json.hash || '',
          };
        }
      } catch {
        // ignore transient poll error
      }
      return null;
    };

    /**
     * @param {{ type?: string; search?: string; hash?: string }} payload
     */
    const handleCallbackPayload = async (payload) => {
      if (settled || !payload || payload.type !== 'SUPABASE_OAUTH_CALLBACK') return;
      settled = true;
      cleanup();

      try {
        popup.close();
      } catch {
        // ignore
      }

      try {
        const searchParams = new URLSearchParams(payload.search || '');
        const hashParams = new URLSearchParams((payload.hash || '').replace(/^#/, ''));

        const oauthError =
          searchParams.get('error_description') ||
          searchParams.get('error') ||
          hashParams.get('error_description') ||
          hashParams.get('error');

        if (oauthError) {
          resolve({ session: null, error: new Error(oauthError) });
          return;
        }

        const code = searchParams.get('code');
        if (code) {
          const { data: sessionData, error: exchangeError } =
            await supabase.auth.exchangeCodeForSession(code);
          if (sessionData?.session) {
            resolve({ session: sessionData.session, error: null });
            return;
          }
          const { data: fallbackData } = await supabase.auth.getSession();
          if (fallbackData?.session) {
            resolve({ session: fallbackData.session, error: null });
            return;
          }
          resolve({
            session: null,
            error: exchangeError ?? new Error('Google sign-in did not return an active session.'),
          });
          return;
        }

        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken && refreshToken) {
          const { data: sessionData, error: setError } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          resolve({
            session: sessionData?.session ?? null,
            error: setError ?? null,
          });
          return;
        }

        const { data: existingData } = await supabase.auth.getSession();
        if (existingData?.session) {
          resolve({ session: existingData.session, error: null });
          return;
        }

        resolve({
          session: null,
          error: new Error('Google sign-in did not return an active session.'),
        });
      } catch (err) {
        resolve({
          session: null,
          error: err instanceof Error ? err : new Error('Google sign-in failed.'),
        });
      }
    };

    /**
     * @param {MessageEvent} event
     */
    const onMessage = (event) => {
      if (
        event.origin !== window.location.origin &&
        !event.origin.endsWith('.run.app')
      ) {
        return;
      }
      if (event.data?.type === 'SUPABASE_OAUTH_CALLBACK') {
        void handleCallbackPayload(event.data);
      }
    };

    /**
     * @param {StorageEvent} event
     */
    const onStorage = (event) => {
      if (event.key !== OAUTH_STORAGE_KEY || !event.newValue) return;
      try {
        const parsed = JSON.parse(event.newValue);
        if (parsed?.type === 'SUPABASE_OAUTH_CALLBACK') {
          void handleCallbackPayload(parsed);
        }
      } catch {
        // ignore malformed storage payload
      }
    };

    window.addEventListener('message', onMessage);
    window.addEventListener('storage', onStorage);

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(OAUTH_CHANNEL_NAME);
        channel.onmessage = (event) => {
          if (event.data?.type === 'SUPABASE_OAUTH_CALLBACK') {
            void handleCallbackPayload(event.data);
          }
        };
      } catch {
        channel = null;
      }
    }

    closePoll = setInterval(() => {
      if (settled) return;

      try {
        const storedRaw = window.localStorage.getItem(OAUTH_STORAGE_KEY);
        if (storedRaw) {
          const parsed = JSON.parse(storedRaw);
          if (parsed?.type === 'SUPABASE_OAUTH_CALLBACK') {
            void handleCallbackPayload(parsed);
            return;
          }
        }
      } catch {
        // ignore
      }

      void fetchRelayPayload().then((relayPayload) => {
        if (relayPayload && !settled) {
          void handleCallbackPayload(relayPayload);
        }
      });

      if (popup.closed && !settled && !closeGraceTimer) {
        closeGraceTimer = setTimeout(async () => {
          if (settled) return;
          const relayPayload = await fetchRelayPayload();
          if (relayPayload && !settled) {
            await handleCallbackPayload(relayPayload);
            return;
          }
          try {
            const { data: sessionData } = await supabase.auth.getSession();
            if (sessionData?.session) {
              settled = true;
              cleanup();
              resolve({ session: sessionData.session, error: null });
              return;
            }
          } catch {
            // ignore
          }
          settled = true;
          cleanup();
          resolve({
            session: null,
            error: new Error('Google sign-in window was closed before completing.'),
          });
        }, 900);
      }
    }, 450);
  });
}

export const loginWithGoogle = signInWithGoogle;

export default supabase;

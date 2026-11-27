import { createClient } from '@supabase/supabase-js';

// Replace these values with your Supabase project URL and publishable/anon public key.
export const SUPABASE_URL = 'https://qfvehklpeeihvclkafra.supabase.co/rest/v1/';
export const SUPABASE_PUBLIC_KEY = 'sb_publishable_HLs5rJdGCwZsacg6WtNKWQ_J_ORKqrB';

// Supabase JS expects the base project URL (without /rest/v1/).
export const supabaseProjectUrl = SUPABASE_URL.replace(/\/rest\/v1\/?$/, '');

export const supabase = createClient(supabaseProjectUrl, SUPABASE_PUBLIC_KEY, {
  auth: {
    flowType: 'pkce',
    detectSessionInUrl: true,
    persistSession: true,
    autoRefreshToken: true,
  },
});

const OAUTH_CHANNEL_NAME = 'truthlens_supabase_oauth';

/**
 * Initiates Google OAuth via Supabase using a popup window (required inside
 * embedded preview iframes where Google blocks direct iframe redirects).
 *
 * @returns {Promise<{ session: import('@supabase/supabase-js').Session | null; error: Error | null; redirected?: boolean }>}
 */
export async function signInWithGoogle() {
  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : undefined;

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
    return { session: null, error };
  }

  const authUrl = data?.url;
  if (!authUrl) {
    return { session: null, error: new Error('Unable to generate Google sign-in URL.') };
  }

  if (typeof window === 'undefined') {
    return { session: null, error: new Error('Google sign-in must run in a browser.') };
  }

  const inIframe = window.self !== window.top;
  const width = 520;
  const height = 640;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));

  const popup = window.open(
    authUrl,
    'truthlens_google_oauth',
    `width=${width},height=${height},left=${left},top=${top},scrollbars=yes,resizable=yes`
  );

  if (!popup) {
    if (!inIframe) {
      window.location.assign(authUrl);
      return { session: null, error: null, redirected: true };
    }
    return {
      session: null,
      error: new Error('Popup was blocked by your browser. Please allow popups and try again.'),
    };
  }

  return await new Promise((resolve) => {
    let settled = false;
    /** @type {BroadcastChannel | null} */
    let channel = null;
    /** @type {ReturnType<typeof setInterval> | null} */
    let closePoll = null;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let closeGraceTimer = null;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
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
          resolve({
            session: sessionData?.session ?? null,
            error: exchangeError ?? null,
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
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === 'SUPABASE_OAUTH_CALLBACK') {
        void handleCallbackPayload(event.data);
      }
    };

    window.addEventListener('message', onMessage);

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
      if (popup.closed && !settled && !closeGraceTimer) {
        closeGraceTimer = setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve({
            session: null,
            error: new Error('Google sign-in window was closed before completing.'),
          });
        }, 500);
      }
    }, 350);
  });
}

export default supabase;

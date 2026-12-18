import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { WorkspaceShell } from './components/WorkspaceShell';
import {
  clearPendingOAuthFlag,
  consumePendingOAuthRedirect,
  getInitialOAuthError,
  hasInitialOAuthSuccessParams,
  supabase,
} from './supabaseClient.js';

const PRIVATE_PATHS = new Set([
  '/dashboard',
  '/workspace',
  '/cases',
  '/new',
  '/compare',
  '/settings',
]);

function ProtectedWorkspace({
  onRedirectToLogin,
  onBackToLanding,
}: {
  onRedirectToLogin: () => void;
  onBackToLanding: () => void;
}) {
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasValidSession, setHasValidSession] = useState(false);

  useEffect(() => {
    let active = true;

    const verifySession = async () => {
      const { data } = await supabase.auth.getSession();
      if (!active) return;

      if (!data.session) {
        setHasValidSession(false);
        setCheckingSession(false);
        onRedirectToLogin();
        return;
      }

      setHasValidSession(true);
      setCheckingSession(false);
    };

    void verifySession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (!session) {
        setHasValidSession(false);
        onRedirectToLogin();
      } else {
        setHasValidSession(true);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [onRedirectToLogin]);

  if (checkingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#E6EDF6] text-sm font-medium text-[#4D5B77] dark:bg-[#060D1E] dark:text-slate-300">
        Verifying session...
      </div>
    );
  }

  if (!hasValidSession) {
    return null;
  }

  return <WorkspaceShell onBackToLanding={onBackToLanding} />;
}

function TruthLensRoot() {
  const { user, loading, authError, clearAuthError } = useAuth();
  const handledInitialOAuthErrorRef = useRef(false);
  const [pathname, setPathname] = useState<string>(() => window.location.pathname || '/');
  const [showWorkspace, setShowWorkspace] = useState<boolean>(() =>
    PRIVATE_PATHS.has(window.location.pathname)
  );

  const navigate = useCallback((path: string, replace = false) => {
    if (window.location.pathname !== path) {
      if (replace) {
        window.history.replaceState(null, '', path);
      } else {
        window.history.pushState(null, '', path);
      }
    }
    setPathname(path);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const current = window.location.pathname || '/';
      setPathname(current);
      if (PRIVATE_PATHS.has(current)) {
        setShowWorkspace(true);
      } else if (current === '/login' || current === '/signup') {
        setShowWorkspace(false);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const redirectToLogin = useCallback(() => {
    setShowWorkspace(false);
    navigate('/login', true);
  }, [navigate]);

  useEffect(() => {
    const isPopup =
      Boolean(window.opener && !window.opener.closed) ||
      window.name === 'truthlens_google_oauth';
    const hasOAuthParams =
      window.location.search.includes('code=') ||
      window.location.search.includes('error=') ||
      window.location.hash.includes('access_token=');

    if (isPopup && hasOAuthParams) {
      const payload = {
        type: 'SUPABASE_OAUTH_CALLBACK',
        search: window.location.search || '',
        hash: window.location.hash || '',
      };
      try {
        window.localStorage.setItem('truthlens_supabase_oauth_result', JSON.stringify(payload));
      } catch {
        // ignore
      }
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const ch = new BroadcastChannel('truthlens_supabase_oauth');
          ch.postMessage(payload);
          ch.close();
        }
      } catch {
        // ignore
      }
      if (window.opener && !window.opener.closed) {
        try {
          window.opener.postMessage(payload, '*');
        } catch {
          // ignore
        }
      }
      setTimeout(() => window.close(), 150);
      return;
    }

    if (loading) return;

    if (
      !user &&
      authError &&
      !handledInitialOAuthErrorRef.current &&
      (Boolean(getInitialOAuthError()) || pathname === '/auth/callback')
    ) {
      handledInitialOAuthErrorRef.current = true;
      clearPendingOAuthFlag();
      window.history.replaceState(null, '', '/login');
      setPathname('/login');
      return;
    }

    if (!user && (showWorkspace || PRIVATE_PATHS.has(pathname))) {
      redirectToLogin();
      return;
    }

    const returningFromOAuth =
      user &&
      (hasOAuthParams ||
        hasInitialOAuthSuccessParams() ||
        consumePendingOAuthRedirect() ||
        pathname.startsWith('/auth/callback'));

    if (returningFromOAuth) {
      window.history.replaceState(null, '', '/');
      setPathname('/');
      setShowWorkspace(true);
    }
  }, [loading, user, authError, showWorkspace, pathname, redirectToLogin]);

  const enterWorkspace = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      redirectToLogin();
      return;
    }
    navigate('/', true);
    setShowWorkspace(true);
  }, [navigate, redirectToLogin]);

  if (pathname.startsWith('/auth/oauth-popup')) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-2 bg-[#0B1120] text-sm font-medium text-slate-100">
        <span>Connecting to Google...</span>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#E6EDF6] text-sm font-medium text-[#4D5B77] dark:bg-[#060D1E] dark:text-slate-300">
        Loading TruthLens...
      </div>
    );
  }

  if (showWorkspace || PRIVATE_PATHS.has(pathname)) {
    return (
      <ProtectedWorkspace
        onRedirectToLogin={redirectToLogin}
        onBackToLanding={() => {
          setShowWorkspace(false);
          navigate('/', true);
        }}
      />
    );
  }

  const initialAuthModal =
    pathname === '/login' ? 'signin' : pathname === '/signup' ? 'signup' : null;

  return (
    <LandingPage
      initialAuthModal={initialAuthModal}
      onCloseAuthModal={() => {
        clearAuthError();
        if (pathname === '/login' || pathname === '/signup') {
          navigate('/', true);
        }
      }}
      onEnterWorkspace={() => {
        void enterWorkspace();
      }}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <TruthLensRoot />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

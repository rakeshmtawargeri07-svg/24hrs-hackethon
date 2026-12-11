import { MotionConfig } from 'motion/react';
import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { AuthModal, AuthModalMode } from './AuthModal';
import { LandingWorkbenchDrawer, WorkbenchTab } from './LandingWorkbenchDrawer';

const HERO_POSTER_URL =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260912_105822_bf7c2d53-9957-4521-bbbf-7c1ab7a70130.png';
const HERO_VIDEO_URL =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260912_105953_21ad8049-9088-4a00-bad3-aee6b5575a2b.mp4';

const PANEL_ENGINES: Array<{
  id: 'fft' | 'ela' | 'mfcc' | 'sha';
  label: string;
  title: string;
  lines: [string, string, string];
  prog: string;
  drawerTab: WorkbenchTab;
}> = [
  {
    id: 'fft',
    label: '2D-FFT',
    title: 'Multi-Modal',
    lines: ['Image, Video', 'Audio & Text', 'Forensics Lab'],
    prog: '31%',
    drawerTab: 'compare',
  },
  {
    id: 'ela',
    label: 'ELA',
    title: 'Pixel Delta',
    lines: ['JPEG Error', 'Compression', 'Residual Map'],
    prog: '56%',
    drawerTab: 'compare',
  },
  {
    id: 'mfcc',
    label: 'MFCC',
    title: 'Voice Audit',
    lines: ['Spectral Cutoff', '& Stylometry', 'Signal Check'],
    prog: '79%',
    drawerTab: 'text',
  },
  {
    id: 'sha',
    label: 'SHA',
    title: 'SHA-256 Lab',
    lines: ['WebCrypto Hash', 'Signed Vault', '& PDF Dossier'],
    prog: '100%',
    drawerTab: 'precheck',
  },
];

const cssVars = (vars: Record<string, string | number>): React.CSSProperties =>
  vars as unknown as React.CSSProperties;

function ChevronSvg() {
  return (
    <svg viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path
        d="m6.6 3.6 6 5.4-6 5.4"
        stroke="#fff"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function LandingPage({
  onEnterWorkspace,
  initialAuthModal = null,
  onCloseAuthModal,
}: {
  onEnterWorkspace: () => void;
  initialAuthModal?: AuthModalMode | null;
  onCloseAuthModal?: () => void;
}) {
  const { user, dbUser, logout, refreshProfile, authError, clearAuthError } = useAuth();
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode | null>(initialAuthModal);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<WorkbenchTab>('precheck');
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeEngineIdx, setActiveEngineIdx] = useState(0);
  const [manualEnginePick, setManualEnginePick] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const burgerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAuthModalMode(initialAuthModal);
  }, [initialAuthModal]);

  const handleAuthAction = async (mode: AuthModalMode) => {
    clearAuthError();
    setMenuOpen(false);
    if (user) {
      if (!dbUser) {
        await refreshProfile().catch(() => {});
      }
      onEnterWorkspace();
      return;
    }
    setAuthModalMode(mode);
  };

  const openDrawer = (tab: WorkbenchTab) => {
    setMenuOpen(false);
    setDrawerTab(tab);
    setDrawerOpen(true);
  };

  // Portrait burger menu interactions: outside click, Escape, and landscape resize
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (!menuOpen) return;
      const target = e.target as Node | null;
      if (
        burgerRef.current &&
        menuRef.current &&
        target &&
        !burgerRef.current.contains(target) &&
        !menuRef.current.contains(target)
      ) {
        setMenuOpen(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && menuOpen) {
        setMenuOpen(false);
        burgerRef.current?.focus();
      }
    };

    const mq = window.matchMedia('(min-aspect-ratio: 1/1)');
    const onMediaChange = (ev: MediaQueryListEvent) => {
      if (ev.matches) setMenuOpen(false);
    };

    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    mq.addEventListener('change', onMediaChange);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
      mq.removeEventListener('change', onMediaChange);
    };
  }, [menuOpen]);

  // Background video plate: respect reduced motion & tab visibility
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const q = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      if (q.matches) {
        v.pause();
        v.currentTime = 0;
      } else {
        v.play().catch(() => {});
      }
    };
    q.addEventListener('change', sync);
    const onVisibility = () => {
      if (!document.hidden) sync();
    };
    document.addEventListener('visibilitychange', onVisibility);
    v.addEventListener('canplay', sync);
    sync();
    return () => {
      q.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', onVisibility);
      v.removeEventListener('canplay', sync);
    };
  }, []);

  // Auto-cycle panel engines subtly until the user interacts directly
  useEffect(() => {
    if (manualEnginePick) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveEngineIdx((prev) => (prev + 1) % PANEL_ENGINES.length);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [manualEnginePick]);

  // WAAPI entrance choreography (runs reliably per mount unless reduced-motion is preferred)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    if (!('animate' in Element.prototype)) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    stage.classList.add('pre');
    const healTimer = window.setTimeout(() => {
      stage.classList.remove('pre');
    }, 4000);

    const running: Animation[] = [];
    let cancelled = false;
    const rafId = window.requestAnimationFrame(() => {
      if (cancelled) return;
      const EXPO = 'cubic-bezier(.16,1,.3,1)';
      const SOFT = 'cubic-bezier(.22,.7,.25,1)';
      const GLASS = 'cubic-bezier(.2,.75,.28,1)';
      const s = window.matchMedia('(max-width: 640px)').matches ? 0.86 : 1;

      const anim = (
        el: Element | null | undefined,
        keyframes: Keyframe[],
        dur: number,
        delay: number,
        easing: string
      ) => {
        if (!el) return;
        const a = el.animate(keyframes, {
          duration: dur * s,
          delay: delay * s,
          easing,
          fill: 'both',
        });
        running.push(a);
      };

      const rise = (el: Element | null | undefined, delay: number, dur: number) =>
        anim(
          el,
          [
            { clipPath: 'inset(100% 0 -14% 0)', translate: '0 .16em' },
            { clipPath: 'inset(-18% 0 -14% 0)', translate: '0 0' },
          ],
          dur,
          delay,
          EXPO
        );

      const lift = (el: Element | null | undefined, delay: number, dist = '.7em', dur = 560) =>
        anim(
          el,
          [
            { opacity: 0, translate: `0 ${dist}` },
            { opacity: 1, translate: '0 0' },
          ],
          dur,
          delay,
          SOFT
        );

      const settle = (
        el: Element | null | undefined,
        delay: number,
        dur = 760,
        from = 0.985,
        dist = '1.1em'
      ) =>
        anim(
          el,
          [
            { opacity: 0, scale: String(from), translate: `0 ${dist}` },
            { opacity: 1, scale: '1', translate: '0 0' },
          ],
          dur,
          delay,
          GLASS
        );

      const q = (sel: string) => stage.querySelector(sel);
      const qAll = (sel: string) => Array.from(stage.querySelectorAll(sel));

      const h1Lines = qAll('h1 .sx');
      const nums = qAll('.num');
      const lbls = qAll('.lbl');

      lift(q('.brand'), 60, '.55em', 600);
      settle(q('.nav'), 150, 700, 0.99, '.5em');
      settle(q('.cta'), 200, 700, 0.985, '.5em');
      settle(q('.burger'), 150, 700, 0.9, '.4em');
      lift(q('.eyebrow'), 300, '.8em', 520);
      rise(h1Lines[0], 380, 980);
      rise(h1Lines[1], 470, 980);
      settle(q('.play'), 720, 640, 0.88, '.3em');
      lift(q('.tag'), 770, '.7em', 560);
      settle(q('.panel'), 800, 880, 0.982, '1.4em');
      anim(q('.shield'), [{ scale: '0.86' }, { scale: '1' }], 700, 1020, EXPO);
      anim(q('.dot'), [{ scale: '0' }, { scale: '1' }], 520, 1080, EXPO);
      anim(q('.track i'), [{ scale: '0 1' }, { scale: '1 1' }], 820, 1120, EXPO);
      rise(nums[0], 920, 860);
      rise(nums[1], 990, 860);
      lift(lbls[0], 1030, '.6em', 520);
      lift(lbls[1], 1075, '.6em', 520);
      anim(q('.slash'), [{ scale: '1 0' }, { scale: '1 1' }], 700, 1010, EXPO);
      settle(q('.meet'), 1140, 820, 0.985, '1.2em');

      Promise.all(running.map((a) => a.finished.catch(() => {}))).then(() => {
        if (cancelled) return;
        stage.classList.remove('pre');
        running.forEach((a) => a.cancel());
        running.length = 0;
      });
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(healTimer);
      stage.classList.remove('pre');
      running.forEach((a) => a.cancel());
    };
  }, []);

  const currentEngine = PANEL_ENGINES[activeEngineIdx] ?? PANEL_ENGINES[0];

  return (
    <MotionConfig reducedMotion="user">
      <div ref={stageRef} className="tl-hero-stage">
      <div className="card">
        <video
          ref={videoRef}
          className="bg"
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          disablePictureInPicture
          aria-hidden="true"
          poster={HERO_POSTER_URL}
          src={HERO_VIDEO_URL}
        />
        <div className="tint" />

        <div className="stack">
          {/* Header Row */}
          <div className="row">
            <button
              type="button"
              onClick={() => openDrawer('precheck')}
              className="brand l t"
              style={cssVars({ '--x': 68, '--y': 47 })}
              aria-label="TruthLens Workbench"
            >
              <svg className="mark" viewBox="0 0 40 40" fill="none" aria-hidden="true">
                <defs>
                  <clipPath id="tl-gclip">
                    <circle cx="20" cy="20" r="18.2" />
                  </clipPath>
                </defs>
                <circle cx="20" cy="20" r="18.4" stroke="#0d1b30" strokeWidth="1.1" />
                <g
                  clipPath="url(#tl-gclip)"
                  stroke="#0d1b30"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M13.2 4.6c3-.9 6.2-1 9.2-.1" strokeWidth="1.7" />
                  <path
                    d="M5.6 9.2c3.8-1.9 8-2.4 11.7-1.2 2.5.8 4.3 2.1 6.6 2.3 2 .2 4.2-.4 6.4-1.5"
                    strokeWidth="2.3"
                  />
                  <path
                    d="M2.6 13.9c4.4-2.4 9.4-3 13.6-1.5 2.4.9 4.1 2.3 6.4 2.4 2.3.1 4.7-1 7.1-2.4 1.6-.9 3.4-1.4 5.3-1.4"
                    strokeWidth="2.7"
                  />
                  <path
                    d="M1.6 18.7c4.8-2.7 10.1-3.2 14.4-1.6 1.8.7 3.2 1.6 4.7 2.1-1.7 1.3-3.4 2.2-5.1 2.6 2.9.5 5.9-.1 8.8-1.5 1.5-.7 2.9-1.6 4.4-2.3 1.9-.9 3.9-1.3 5.9-1.1"
                    strokeWidth="2.9"
                  />
                  <path
                    d="M1.9 24.1c4.5-2.4 9.6-3 13.9-1.6 2.3.7 4 1.9 6.2 2 2.4.1 5-.9 7.5-2.3 1.6-.9 3.3-1.4 5-1.4"
                    strokeWidth="2.8"
                  />
                  <path
                    d="M3.7 28.8c4.1-2 8.7-2.5 12.6-1.3 2.2.7 3.8 1.8 5.9 1.8 2.3.1 4.8-.8 7.1-2.1 1.2-.7 2.5-1.1 3.8-1.2"
                    strokeWidth="2.4"
                  />
                  <path
                    d="M7.6 32.9c3.5-1.5 7.4-1.9 10.6-.9 1.9.6 3.3 1.4 5 1.5 1.6.1 3.3-.3 5-1.1"
                    strokeWidth="1.9"
                  />
                  <path d="M13.6 35.8c2.8-.9 5.8-1 8.6-.2" strokeWidth="1.5" />
                </g>
              </svg>
              <b className="sx" style={cssVars({ '--sx': 0.894 })}>
                TruthLens
              </b>
            </button>

            <button
              ref={burgerRef}
              type="button"
              className="burger"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="site-menu"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((prev) => !prev);
              }}
            >
              <i />
              <i />
            </button>

            <div
              ref={menuRef}
              id="site-menu"
              className="menu"
              data-open={menuOpen ? 'true' : undefined}
            >
              <nav className="nav" aria-label="Primary">
                <button
                  type="button"
                  onClick={() => openDrawer('precheck')}
                  className="nav-action nav-action-explore"
                >
                  <i className="n-home">
                    <svg viewBox="0 0 20 21" fill="none" aria-hidden="true">
                      <path
                        d="M2 8.4 10 2l8 6.4V18a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"
                        stroke="#202940"
                        strokeWidth="1.7"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </i>
                  <span>Explore</span>
                </button>

                <hr className="n-div" />

                <button
                  type="button"
                  onClick={() => openDrawer('product')}
                  className="nav-action nav-action-product"
                >
                  <i className="n-grid">
                    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                      <rect
                        x="1"
                        y="1"
                        width="7.4"
                        height="7.4"
                        rx="1.7"
                        stroke="#202940"
                        strokeWidth="1.7"
                      />
                      <rect
                        x="11.6"
                        y="1"
                        width="7.4"
                        height="7.4"
                        rx="1.7"
                        stroke="#202940"
                        strokeWidth="1.7"
                      />
                      <rect
                        x="1"
                        y="11.6"
                        width="7.4"
                        height="7.4"
                        rx="1.7"
                        stroke="#202940"
                        strokeWidth="1.7"
                      />
                      <rect
                        x="11.6"
                        y="11.6"
                        width="7.4"
                        height="7.4"
                        rx="1.7"
                        stroke="#202940"
                        strokeWidth="1.7"
                      />
                    </svg>
                  </i>
                  <span>Product</span>
                </button>
              </nav>

              <button
                type="button"
                onClick={() => void handleAuthAction(user ? 'signin' : 'signup')}
                className="cta l t r"
                style={cssVars({ '--x': 58, '--y': 30 })}
              >
                <span>{user ? 'Open Workspace' : 'Get started'}</span>
                <span className="knob">
                  <ChevronSvg />
                </span>
              </button>
            </div>
          </div>

          {/* Center Hero Block + Glass Telemetry Panel */}
          <div className="hero-blk">
            <p
              className="eyebrow l c sx"
              style={cssVars({ '--x': 65.7, '--y': -209.2, '--sx': 0.9293 })}
            >
              Multimodal Digital Forensics
            </p>

            <h1 className="l c" style={cssVars({ '--x': 62.6, '--y': -167.3 })}>
              <span className="sx" style={cssVars({ '--sx': 0.9431 })}>
                Verify Media
              </span>
              <br />
              <span className="sx" style={cssVars({ '--sx': 0.9792 })}>
                Before You Trust.
              </span>
            </h1>

            <div className="tagrow">
              <button
                type="button"
                onClick={() => openDrawer('precheck')}
                className="play l c"
                style={cssVars({ '--x': 66, '--y': 34 })}
                aria-label="Open interactive browser forensics workbench"
              >
                <svg viewBox="0 0 13 14" fill="none" aria-hidden="true">
                  <path d="M1.4 1.3 11.6 7 1.4 12.7z" fill="#0b1526" />
                </svg>
              </button>

              <button
                type="button"
                onClick={() => openDrawer('text')}
                className="tag l c sx"
                style={cssVars({ '--x': 131, '--y': 48.7, '--sx': 0.8973 })}
              >
                Inspect pixels, audio, video, and prose.
              </button>
            </div>

            {authError && (
              <div
                role="alert"
                className="l c rounded-full border border-rose-300/80 bg-white/90 px-4 py-1.5 text-xs font-medium text-rose-700 shadow-sm backdrop-blur-md"
                style={cssVars({ '--x': 66, '--y': 98 })}
              >
                {authError}
              </div>
            )}

            <aside
              className="panel l c r cursor-pointer"
              style={cssVars({ '--x': 58, '--y': -165 })}
              onClick={() => openDrawer(currentEngine.drawerTab)}
              role="button"
              tabIndex={0}
              aria-label={`Inspect ${currentEngine.label}: ${currentEngine.title}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openDrawer(currentEngine.drawerTab);
                }
              }}
            >
              <span className="p-title sx" style={cssVars({ '--sx': 0.8707 })}>
                {currentEngine.title}
              </span>
              <span className="dot" aria-hidden="true" />
              <span className="shield" aria-hidden="true">
                <svg viewBox="0 0 30 39" fill="none" aria-hidden="true">
                  <path
                    d="M15 1.2 1.6 6.6v13.1c0 6.6 5.1 12.6 13.4 17.9 8.3-5.3 13.4-11.3 13.4-17.9V6.6z"
                    stroke="#101c33"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M2.1 18.9c4.6-1.1 8.9-1.6 12.9-1.6s8.3.5 12.9 1.6"
                    stroke="#101c33"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <p className="p-sub sx" style={cssVars({ '--sx': 0.8899 })}>
                {currentEngine.lines[0]}
                <br />
                {currentEngine.lines[1]}
                <br />
                {currentEngine.lines[2]}
              </p>
              <div className="scale" onClick={(e) => e.stopPropagation()}>
                {PANEL_ENGINES.map((eng, idx) => (
                  <button
                    key={eng.id}
                    type="button"
                    data-active={idx === activeEngineIdx ? 'true' : undefined}
                    onClick={() => {
                      setManualEnginePick(true);
                      setActiveEngineIdx(idx);
                    }}
                  >
                    {eng.label}
                  </button>
                ))}
              </div>
              <div className="track">
                <i style={cssVars({ '--prog': currentEngine.prog })} />
              </div>
            </aside>
          </div>

          {/* Bottom Stats + Meet Pill Row */}
          <div className="row">
            <div className="stats">
              <div className="stat">
                <span className="num l b sx" style={cssVars({ '--x': 64, '--y': 60.4, '--sx': 1 })}>
                  04
                </span>
                <span
                  className="lbl l b sx"
                  style={cssVars({ '--x': 202, '--y': 73.2, '--sx': 0.9634 })}
                >
                  Forensic
                  <br />
                  Modalities
                  <br />
                  Analyzed
                </span>
              </div>

              <span className="slash l b" style={cssVars({ '--x': 342, '--y': 76 })} />

              <div className="stat">
                <span
                  className="num l b sx"
                  style={cssVars({ '--x': 396, '--y': 60.4, '--sx': 0.9858 })}
                >
                  256
                </span>
                <span
                  className="lbl l b sx"
                  style={cssVars({ '--x': 592, '--y': 96.7, '--sx': 0.9209 })}
                >
                  SHA-256 Bit
                  <br />
                  Custody Hash
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleAuthAction('signin')}
              className="meet l b r"
              style={cssVars({ '--x': 59, '--y': 66 })}
            >
              <span className="thumb">
                <img
                  alt=""
                  style={{ objectPosition: '60% 50%' }}
                  src={HERO_POSTER_URL}
                />
              </span>
              <b>{user ? 'Enter Lab' : 'Meet TruthLens'}</b>
              <span className="knob">
                <ChevronSvg />
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Browser Workbench & Product Drawer */}
      <LandingWorkbenchDrawer
        isOpen={drawerOpen}
        activeTab={drawerTab}
        onSelectTab={setDrawerTab}
        onClose={() => setDrawerOpen(false)}
        isAuthenticated={Boolean(user)}
        onAuthAction={(mode) => {
          setDrawerOpen(false);
          void handleAuthAction(mode);
        }}
        onLogout={() => {
          setDrawerOpen(false);
          void logout();
        }}
      />

      {/* Real Supabase Email / Password + Google OAuth Modal */}
      <AuthModal
        isOpen={authModalMode !== null}
        initialMode={authModalMode ?? 'signin'}
        onClose={() => {
          setAuthModalMode(null);
          onCloseAuthModal?.();
        }}
        onAuthenticated={() => {
          setAuthModalMode(null);
          onEnterWorkspace();
        }}
      />
      </div>
    </MotionConfig>
  );
}

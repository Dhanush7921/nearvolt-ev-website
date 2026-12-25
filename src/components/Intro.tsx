// The intro film: when it may play, which file it uses, and the player.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { calmMotion } from '../lib/prefs';

/** Stand-in for a film that was asked for with "Replay intro film" but cannot play. */
const LogoIntro = lazy(() => import('./LogoIntro'));

export const KEY = 'gpev-intro';
export const INTRO_DONE = 'gpev:intro-done';
export const SCENE_PROGRESS = 'gpev:scene-progress';

function isHome() {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  if (import.meta.env.VITE_ROUTER === 'hash') return (window.location.hash.replace(/^#/, '') || '/').split(/[?#]/)[0].replace(/\/$/, '') === '';
  let p = window.location.pathname;
  if (base && p.startsWith(base)) p = p.slice(base.length);
  return p.replace(/\/+$/, '') === '';
}

export function introActive() {
  return document.documentElement.classList.contains('intro-active') || document.documentElement.classList.contains('intro-pending');
}

/** Only on a first home visit, on a capable device with a fast connection, and never with reduced motion or ?nointro. */
export function shouldPlayIntro() {
  let play = false;
  try {
    play = isHome() && !calmMotion() && !sessionStorage.getItem(KEY) && !new URLSearchParams(window.location.search).has('nointro');
  } catch {
    play = false;
  }
  if (!play) document.documentElement.classList.remove('intro-pending');
  return play;
}

export const REPLAY_INTRO = 'gpev:replay-intro';
/** True only for a film whose last frame matches the hero: the page then continues from that state. */
export const introHandoff = { seamless: false };
const FILM_SECONDS = 18;
const START_LIMIT = 2500;

/**
 * Adaptive source for the Home Plug film: a separately composed 9:16 cut on portrait screens (1080x1920, or
 * 720x1280 on small / slow / data-saver connections); landscape 1440p60 on large screens with a fast connection,
 * 1080p60 otherwise, 720p30 when slow. MP4 (H.264) where supported, WebM (VP9) elsewhere.
 */
type Conn = { saveData?: boolean; effectiveType?: string; downlink?: number };
/** Set once the 1440p cut (from the native 4K render) is published in public/media. */
const HAS_1440 = false;
export function filmSource(base: string) {
  const c = (navigator as Navigator & { connection?: Conn }).connection;
  const slow = !!c?.saveData || /(^|-)(2g|3g)$/.test(c?.effectiveType || '');
  const port = window.innerHeight > window.innerWidth * 1.05;
  const px = Math.max(window.innerWidth, window.innerHeight) * Math.min(window.devicePixelRatio || 1, 3);
  const probe = document.createElement('video');
  const ext = probe.canPlayType('video/mp4; codecs="avc1.640028"') ? 'mp4' : 'webm';
  let name: string;
  if (port) name = slow || px < 1500 || (c?.downlink ?? 10) < 5 ? 'port-720' : 'port-1080';
  else if (slow || px < 1100) name = 'land-720';
  else name = HAS_1440 && px >= 2300 && (c?.downlink ?? 10) >= 8 ? 'land-1440' : 'land-1080';
  return { src: `${base}media/home-plug-${name}.${ext}`, poster: `${base}media/home-plug-poster-${port ? 'port' : 'land'}.jpg`, port };
}

/**
 * The 18 s NEARVOLT EV "Home Plug" film: low on charge in a residential street, the app shows nearby home
 * chargers, a slot is reserved, the car pulls into the host's driveway and plugs into a wall charger, the
 * neighbourhood's charging network rises into view, then the logo (end card: scripts/film). Plays muted (sound toggle), once per session.
 * It never holds the page: scrolling, tapping, Esc or Skip opens the page at once, and so does a film that is not playing within START_LIMIT.
 */
export function IntroFilm({ onDone, replay = false }: { onDone: () => void; replay?: boolean }) {
  const [fallback, setFallback] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const skipRef = useRef<HTMLButtonElement>(null);
  const [progress, setProgress] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [muted, setMuted] = useState(true);
  const base = import.meta.env.BASE_URL || '/';
  const [film] = useState(() => filmSource(base));

  useEffect(() => {
    if (fallback) return;
    const html = document.documentElement;
    html.classList.remove('intro-pending');
    html.classList.add('intro-active');
    introHandoff.seamless = false;
    try {
      sessionStorage.setItem(KEY, '1');
    } catch {
      /* private mode: may replay */
    }
    skipRef.current?.focus({ preventScroll: true });
    const v = video.current!;
    let finished = false;
    let started = false;
    let leavingNow = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      onDone();
    };
    const leave = (seamless: boolean) => {
      if (finished || leavingNow) return;
      leavingNow = true;
      introHandoff.seamless = seamless;
      // hand over now, so the hero is already in its matching state while the film dissolves away
      html.classList.remove('intro-active');
      window.dispatchEvent(new Event(INTRO_DONE));
      setLeaving(true);
      window.setTimeout(finish, seamless ? 450 : 600);
    };
    const toFallback = () => {
      if (started || finished || leavingNow) return;
      if (!replay) return leave(false); // nobody asked for it: show the page instead of a second animation
      finished = true;
      setFallback(true);
    };
    const onPlaying = () => (started = true);
    let lastT = -1;
    let lastMove = performance.now();
    const onTime = () => {
      if (v.currentTime !== lastT) {
        lastT = v.currentTime;
        lastMove = performance.now();
      }
      if (v.duration) setProgress(v.currentTime / v.duration);
    };
    const onEnded = () => leave(false); // the film ends on the logo, so the hero then plays its own entrance
    v.addEventListener('playing', onPlaying);
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('ended', onEnded);
    v.addEventListener('error', toFallback);
    v.play().catch(toFallback);
    // slow connection: don't keep visitors waiting
    const startGuard = window.setTimeout(toFallback, replay ? 4000 : START_LIMIT);
    // never hold the site hostage: leave if playback stalls for 5 s, or after a hard cap
    const watchdog = window.setInterval(() => {
      if (started && !v.ended && performance.now() - lastMove > 5000) leave(false);
    }, 1000);
    const safety = window.setTimeout(() => leave(false), FILM_SECONDS * 2.5 * 1000);
    const onKey = (e: KeyboardEvent) => ['Escape', 'ArrowDown', 'PageDown', 'End'].includes(e.key) && leave(false);
    window.addEventListener('keydown', onKey);
    // anyone who starts to use the page gets it straight away
    const el = root.current!;
    const onUse = (e: Event) => !(e.target as Element).closest?.('.if-controls') && leave(false);
    const USES = ['wheel', 'touchmove', 'click'];
    USES.forEach((t) => el.addEventListener(t, onUse, { passive: true }));
    (el as HTMLDivElement & { __skip?: () => void }).__skip = () => leave(false);
    return () => {
      window.clearTimeout(startGuard);
      window.clearTimeout(safety);
      window.clearInterval(watchdog);
      window.removeEventListener('keydown', onKey);
      USES.forEach((t) => el.removeEventListener(t, onUse));
      v.removeEventListener('playing', onPlaying);
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('ended', onEnded);
      v.removeEventListener('error', toFallback);
      v.pause();
      if (!leavingNow) html.classList.remove('intro-active');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fallback]);

  if (fallback)
    return (
      <Suspense fallback={null}>
        <LogoIntro onDone={onDone} />
      </Suspense>
    );
  const skip = () => (root.current as (HTMLDivElement & { __skip?: () => void }) | null)?.__skip?.();
  const toggleSound = () => {
    const v = video.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
  };
  return (
    <div className={`intro-film${leaving ? ' is-leaving' : ''}`} ref={root} role="dialog" aria-modal="true" aria-label="NEARVOLT EV introduction film" data-testid="intro-film">
      <video ref={video} className={`if-video${film.port ? ' is-port' : ''}`} src={film.src} poster={film.poster} muted playsInline preload="auto" aria-hidden="true" />
      <p className="if-label">Illustrative concept film. Sample data, not live locations.</p>
      <div className="if-bar" aria-hidden="true">
        <span style={{ transform: `scaleX(${progress})` }} />
      </div>
      <div className="if-controls">
        <button type="button" className="if-btn if-sound" onClick={toggleSound} aria-pressed={!muted} aria-label={muted ? 'Turn sound on' : 'Turn sound off'}>
          <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
            {muted ? <path d="m16 9.5 5 5m0-5-5 5" /> : <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />}
          </svg>
          <span>{muted ? 'Sound' : 'Mute'}</span>
        </button>
        <button ref={skipRef} type="button" className="if-btn if-skip" onClick={skip}>
          Skip intro <kbd>Esc</kbd>
        </button>
      </div>
    </div>
  );
}

// Cinematic brand intro (10 s), once per browser session on the home page. It is a layer under the navigation bar:
// the page is ready behind it, and Skip, Esc, scrolling, tabbing into the page or opening another page ends it.
// The film is a pre-rendered video (scripts/film/intro). Its file is requested only after the page has loaded.
// Devices that should not play it get two still pictures with a light CSS animation, or one still picture.
import { useEffect, useRef, useState } from 'react';
import { introTier, plays1080p60, type IntroTier } from '../lib/introTier';

const KEY = 'gpev-intro';
export const INTRO_DONE = 'gpev:intro-done';
export const REPLAY_INTRO = 'gpev:replay-intro';
/** True only for a film whose last frame matches the hero: the page then continues from that state. */
export const introHandoff = { seamless: false };

const LITE_MS = 3600;
const STATIC_MS = 2200;
/** How long the first picture may wait for the film before the light version takes over. */
const START_MS = 5000;

function isHome() {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  if (import.meta.env.VITE_ROUTER === 'hash') return (window.location.hash.replace(/^#/, '') || '/').split(/[?#]/)[0].replace(/\/$/, '') === '';
  let p = window.location.pathname;
  if (base && p.startsWith(base)) p = p.slice(base.length);
  return p.replace(/\/+$/, '') === '';
}

export const introActive = () => document.documentElement.classList.contains('intro-active');

export function shouldPlayIntro() {
  let play = false;
  try {
    play = isHome() && !window.location.hash.replace(/^#\/?/, '') && !sessionStorage.getItem(KEY) && !new URLSearchParams(window.location.search).has('nointro');
  } catch {
    play = false;
  }
  // set before the page renders, so the hero waits for the intro
  if (play) document.documentElement.classList.add('intro-active');
  return play;
}

/** The film file for this screen: an upright cut on upright screens, otherwise 1080p or 720p. */
function filmFile(tier: IntroTier, portrait: boolean) {
  const ext = document.createElement('video').canPlayType('video/mp4; codecs="avc1.64002a"') ? 'mp4' : 'webm';
  return `intro-${portrait ? 'port-720' : tier === 'high' ? 'land-1080' : 'land-720'}.${ext}`;
}

export function IntroFilm({ onDone }: { onDone: () => void }) {
  const [tier, setTier] = useState<IntroTier>(introTier);
  const [portrait] = useState(() => window.innerHeight > window.innerWidth * 1.05);
  const [leaving, setLeaving] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const leaveRef = useRef<() => void>(() => {});
  const media = `${import.meta.env.BASE_URL || '/'}media/`;
  const shape = portrait ? 'port' : 'land';
  const film = tier === 'high' || tier === 'medium';

  // ---- ending the intro ----
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add('intro-active');
    introHandoff.seamless = false;
    try {
      sessionStorage.setItem(KEY, '1');
    } catch {
      /* private mode: may replay */
    }
    let timer = 0;
    let left = false;
    const leave = () => {
      if (left) return;
      left = true;
      video.current?.pause();
      // hand over now, so the page is already moving while the intro dissolves
      html.classList.remove('intro-active');
      window.dispatchEvent(new Event(INTRO_DONE));
      setLeaving(true);
      timer = window.setTimeout(onDone, 450);
    };
    leaveRef.current = leave;
    const start = window.location.pathname + window.location.hash;
    const startY = window.scrollY;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && leave();
    const onScroll = () => Math.abs(window.scrollY - startY) > 8 && leave();
    const onFocus = (e: FocusEvent) => {
      const el = e.target as Element;
      if (!root.current?.contains(el) && !el.closest?.('.nav, .skip-link')) leave();
    };
    // the router changes the address inside the click, so look right after it
    const onNavigate = () => window.setTimeout(() => window.location.pathname + window.location.hash !== start && leave());
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('click', onNavigate);
    window.addEventListener('popstate', onNavigate);
    document.addEventListener('focusin', onFocus);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('click', onNavigate);
      window.removeEventListener('popstate', onNavigate);
      document.removeEventListener('focusin', onFocus);
      html.classList.remove('intro-active');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- still versions: they end by themselves ----
  useEffect(() => {
    if (film) return;
    const t = window.setTimeout(() => leaveRef.current(), tier === 'lite' ? LITE_MS : STATIC_MS);
    return () => window.clearTimeout(t);
  }, [film, tier]);

  // ---- film ----
  useEffect(() => {
    if (!film) return;
    const v = video.current!;
    let off = false;
    let started = false;
    let guard = 0;
    let idle = 0;
    let lastT = 0;
    let lastMove = 0;
    const toLite = () => !off && !started && setTier('lite');
    const play = () => v.play().catch((e: DOMException) => e.name !== 'AbortError' && toLite());
    const load = async () => {
      const use = tier === 'high' && !portrait && !(await plays1080p60()) ? 'medium' : tier;
      if (off) return;
      guard = window.setTimeout(toLite, START_MS);
      v.src = media + filmFile(use, portrait);
      if (!document.hidden) play();
    };
    const afterLoad = () => {
      if (off) return;
      if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(() => void load(), { timeout: 1500 });
      else guard = window.setTimeout(() => void load(), 200);
    };
    const onPlaying = () => {
      started = true;
      lastMove = performance.now();
      window.clearTimeout(guard);
    };
    // about four times a second; the bar moves with a CSS transition, no React state
    const onTime = () => {
      if (v.currentTime !== lastT) lastMove = performance.now();
      lastT = v.currentTime;
      if (v.duration && bar.current) bar.current.style.transform = `scaleX(${v.currentTime / v.duration})`;
    };
    const onEnd = () => leaveRef.current();
    const onVisible = () => {
      if (document.hidden) v.pause();
      else if (v.src && !v.ended) {
        lastMove = performance.now();
        play();
      }
    };
    // never keep the page waiting on a stalled download
    const watchdog = window.setInterval(() => {
      if (started && !v.paused && !v.ended && performance.now() - lastMove > 4000) leaveRef.current();
    }, 1000);
    v.addEventListener('playing', onPlaying);
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('ended', onEnd);
    v.addEventListener('error', toLite);
    document.addEventListener('visibilitychange', onVisible);
    if (document.readyState === 'complete') afterLoad();
    else window.addEventListener('load', afterLoad, { once: true });
    return () => {
      off = true;
      window.clearTimeout(guard);
      window.clearInterval(watchdog);
      if (idle) window.cancelIdleCallback(idle);
      window.removeEventListener('load', afterLoad);
      document.removeEventListener('visibilitychange', onVisible);
      v.removeEventListener('playing', onPlaying);
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('ended', onEnd);
      v.removeEventListener('error', toLite);
      v.pause();
      v.removeAttribute('src'); // stops the download
      v.load();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [film]);

  return (
    <div className={`intro-film is-${tier}${leaving ? ' is-leaving' : ''}`} ref={root} role="region" aria-label="NEARVOLT EV introduction" data-testid="intro-film" data-tier={tier}>
      {film ? (
        <video ref={video} className="if-pic" poster={`${media}intro-start-${shape}.webp`} muted playsInline preload="metadata" aria-hidden="true" tabIndex={-1} />
      ) : (
        <>
          {tier === 'lite' && (
            <>
              <img className="if-pic if-start" src={`${media}intro-start-${shape}.webp`} alt="" />
              <span className="if-ring" aria-hidden="true" />
              <span className="if-route" aria-hidden="true" />
            </>
          )}
          <img className="if-pic if-end" src={`${media}intro-end-${shape}.webp`} alt="NEARVOLT EV. Emergency EV charging, closer to you." />
        </>
      )}
      {film && (
        <>
          <p className="if-label">Illustrative film</p>
          <div className="if-bar" aria-hidden="true">
            <span ref={bar} />
          </div>
        </>
      )}
      <button type="button" className="if-btn if-skip" onClick={() => leaveRef.current()}>
        Skip intro <kbd>Esc</kbd>
      </button>
    </div>
  );
}

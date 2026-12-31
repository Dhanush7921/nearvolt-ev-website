// The page's own scroll listener: one passive listener, shared by the header, the hero and the pointer effects.
// <html> carries .is-scrolling while the page moves, so CSS can hold decorative loops still.
import { isLite, prefersReducedMotion, setLite } from './prefs';

const IDLE_MS = 140;
/** Frames measured while scrolling before the device is judged, and the share of slow ones that turns light mode on. */
const SAMPLE = 90;
const SLOW_FRAME_MS = 34;
const SLOW_SHARE = 0.3;

type Move = (y: number, down: boolean) => void;
const moves = new Set<Move>();
const states = new Set<(scrolling: boolean) => void>();
let scrolling = false;
let lastY = 0;
let timer = 0;
let judged = false;
let frames = 0;
let slow = 0;

export const isScrolling = () => scrolling;

function setScrolling(on: boolean) {
  scrolling = on;
  document.documentElement.classList.toggle('is-scrolling', on);
  states.forEach((f) => f(on));
}

/** Runs only during the first seconds of scrolling, then never again on this page load. */
function measure(last: number) {
  requestAnimationFrame((now) => {
    if (!scrolling || document.hidden) return;
    frames++;
    if (now - last > SLOW_FRAME_MS) slow++;
    if (frames < SAMPLE) return measure(now);
    judged = true;
    if (slow / frames > SLOW_SHARE) setLite();
  });
}

function onScroll() {
  if (!scrolling) {
    setScrolling(true);
    if (!judged && !isLite() && !prefersReducedMotion()) measure(performance.now());
  }
  window.clearTimeout(timer);
  timer = window.setTimeout(() => setScrolling(false), IDLE_MS);
  const y = window.scrollY;
  if (y === lastY) return;
  const down = y > lastY;
  lastY = y;
  moves.forEach((f) => f(y, down));
}

let users = 0;
function use() {
  if (!users++) {
    lastY = window.scrollY;
    window.addEventListener('scroll', onScroll, { passive: true });
  }
  return () => {
    if (--users) return;
    window.removeEventListener('scroll', onScroll);
    window.clearTimeout(timer);
    if (scrolling) setScrolling(false);
  };
}

/** Calls back with the position and direction on every scroll event. */
export function onScrollMove(f: Move) {
  moves.add(f);
  const stop = use();
  return () => {
    moves.delete(f);
    stop();
  };
}

/** Calls back when scrolling starts and when it has come to rest. */
export function onScrollState(f: (scrolling: boolean) => void) {
  states.add(f);
  const stop = use();
  return () => {
    states.delete(f);
    stop();
  };
}

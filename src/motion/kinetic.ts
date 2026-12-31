// Page-level motion vocabulary, applied declaratively with data attributes:
//   data-kinetic, data-scan, data-rise   one block fades in and rises a little
//   data-depth-panels                    the same for each child, with a short stagger
//   data-depth                           background parallax: CSS only, see styles/glow.css
// Entrances run once, with transform and opacity only, on the browser's compositor (Web Animations). Nothing here
// listens to scrolling, and content that is on screen when the page opens is never hidden.
import { useLayoutEffect, type RefObject } from 'react';
import { calmMotion } from '../lib/prefs';

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const DURATION = 320;
const STAGGER = 50;

/** Fades one element in from slightly below. Its final look is its normal CSS, so an interrupted run leaves no trace. */
export function enter(el: Element, delay = 0, y = 16) {
  if (typeof el.animate !== 'function') return;
  const h = el as HTMLElement;
  h.style.willChange = 'transform, opacity';
  const a = el.animate([{ opacity: 0, transform: `translate3d(0, ${y}px, 0)` }, {}], { duration: DURATION, delay, easing: EASE, fill: 'backwards' });
  const done = () => void (h.style.willChange = '');
  a.onfinish = done;
  a.oncancel = done;
}

export function useMotion(scope: RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useLayoutEffect(() => {
    const root = scope.current;
    if (!root || calmMotion() || typeof IntersectionObserver === 'undefined') return;
    const items = Array.from(root.querySelectorAll<HTMLElement>('[data-kinetic]:not([data-manual]), [data-scan], [data-rise], [data-depth-panels] > *'));
    const show = (el: Element, i = 0) => {
      if (!el.classList.contains('m-wait')) return;
      el.classList.remove('m-wait');
      enter(el, Math.min(i, 3) * STAGGER);
    };
    let first = true;
    const io = new IntersectionObserver((entries) => {
      window.clearTimeout(net);
      if (first) {
        // what is already on screen (or above it) stays as it is; only the rest waits for its entrance
        first = false;
        for (const e of entries) {
          if (e.boundingClientRect.top > window.innerHeight) e.target.classList.add('m-wait');
          else io.unobserve(e.target);
        }
        return;
      }
      let i = 0;
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        show(e.target, i++);
      }
    });
    // an embedded view may never report: then nothing has been hidden either
    const net = window.setTimeout(() => io.disconnect(), 4000);
    items.forEach((el) => io.observe(el));
    return () => {
      window.clearTimeout(net);
      io.disconnect();
      items.forEach((el) => el.classList.remove('m-wait'));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

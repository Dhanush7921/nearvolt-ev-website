import { useEffect, useRef, useState, type ComponentType } from 'react';
import { flushSync } from 'react-dom';
import { pageMeta, site } from '../config/site';
import { ScrollTrigger } from '../lib/gsap';
import { calmMotion, prefersReducedMotion } from '../lib/prefs';
import { useLocation, type AppLocation } from '../lib/router';

function scrollToHash(hash: string) {
  if (!hash) return;
  const el = document.getElementById(decodeURIComponent(hash.slice(1)));
  if (el) el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
}
/** Keeps the title and search tags right after a page change. The first load already has them from scripts/build.mjs. */
function setHead(pathname: string) {
  const page = pageMeta[pathname];
  document.title = `${page?.title ?? 'Page not found'} | ${site.name}`;
  const set = (selector: string, name: string, value: string) => document.head.querySelector(selector)?.setAttribute(name, value);
  set('meta[name="robots"]', 'content', page && !page.noindex ? 'index, follow, max-image-preview:large' : 'noindex, follow');
  if (!page) return;
  set('meta[name="description"]', 'content', page.description);
  const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical) canonical.href = new URL(pathname === '/' ? '/' : `${pathname}/`, canonical.href).href;
}

/** Page transition: the new page is there at once and fades in briefly. */
export function RouteView({ routes, fallback }: { routes: Record<string, ComponentType>; fallback: ComponentType }) {
  const location = useLocation();
  const [shown, setShown] = useState<AppLocation>(location);
  const view = useRef<HTMLDivElement>(null);

  useEffect(() => setHead(shown.pathname), [shown.pathname]);
  useEffect(() => {
    const t = window.setTimeout(() => scrollToHash(location.hash), 450);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (location.key === shown.key) return;
    if (location.pathname === shown.pathname) {
      setShown(location);
      if (location.hash) scrollToHash(location.hash);
      else if (location.search === shown.search) window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      return;
    }
    if (routes[location.pathname] && routes[location.pathname] === routes[shown.pathname]) {
      setShown(location); // two addresses of one page: no transition
      return;
    }
    const swap = () => {
      flushSync(() => setShown(location));
      window.scrollTo(0, 0);
      ScrollTrigger.refresh();
      document.getElementById('main')?.focus({ preventScroll: true });
    };
    swap();
    // opacity only: a transform here would break sticky parts of the new page while it runs
    const page = view.current;
    if (page && !calmMotion() && typeof page.animate === 'function') page.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    scrollToHash(location.hash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location]);

  const Page = routes[shown.pathname] ?? fallback;
  return (
    <div ref={view}>
      <Page />
    </div>
  );
}

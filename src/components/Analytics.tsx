import { useEffect } from 'react';
import { PLAY_STORE_URL, playLive, site } from '../config/site';
import { analyticsAvailable, setAnalyticsChoice, track, trackPage, useAnalyticsChoice } from '../lib/analytics';
import { useLocation } from '../lib/router';

/** Counts page views and app download clicks, and asks once whether the visitor allows it. See lib/analytics.ts. */
export function Analytics({ ask }: { ask: boolean }) {
  const { pathname } = useLocation();
  const choice = useAnalyticsChoice();
  useEffect(() => trackPage(pathname), [pathname]);
  useEffect(() => {
    if (!analyticsAvailable) return;
    const on = (e: MouseEvent) => {
      if (e.type === 'auxclick' && e.button !== 1) return;
      const link = (e.target as Element | null)?.closest?.('a');
      if (link?.href.startsWith(PLAY_STORE_URL)) track('app_download_click', { listing: playLive ? 'public' : 'not_public' });
    };
    document.addEventListener('click', on);
    document.addEventListener('auxclick', on); // middle button
    return () => {
      document.removeEventListener('click', on);
      document.removeEventListener('auxclick', on);
    };
  }, []);

  if (!analyticsAvailable || choice !== null || !ask) return null;
  return (
    <section className="choice-bar" aria-label="Analytics choice">
      <p>
        May we use Google Analytics cookies to count visits and improve this site?{' '}
        <a className="text-link" href={`${site.base}privacy.html#analytics`}>
          Privacy Policy
        </a>
      </p>
      <div>
        <button type="button" onClick={() => setAnalyticsChoice(false)}>
          No thanks
        </button>
        <button type="button" onClick={() => setAnalyticsChoice(true)}>
          Allow
        </button>
      </div>
    </section>
  );
}

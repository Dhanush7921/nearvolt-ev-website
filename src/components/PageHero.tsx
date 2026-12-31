import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { calmMotion } from '../lib/prefs';
import { enter } from '../motion/kinetic';
import { Icon, type IconName } from './Icon';

/**
 * Secondary-page hero: title on the left, a still "energy orbit" emblem on the right. Both fade in once, briefly.
 */
export function PageHero({ kicker, title, lede, icon, children }: { kicker: string; title: ReactNode; lede: ReactNode; icon: IconName; children?: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (calmMotion()) return;
    ref.current?.querySelectorAll('.page-title, .kicker, .lede, .page-hero-extra > *, .orbit').forEach((el, i) => enter(el, Math.min(i, 4) * 30));
  }, []);
  return (
    <header className="page-hero" ref={ref}>
      <div className="page-hero-bg" aria-hidden="true" />
      <div className="container page-hero-grid">
        <div className="page-hero-copy">
          <span className="kicker">{kicker}</span>
          <h1 className="h1 page-title" data-manual>
            {title}
          </h1>
          <p className="lede">{lede}</p>
          {children && <div className="page-hero-extra">{children}</div>}
        </div>
        <div className="orbit" aria-hidden="true">
          <svg viewBox="0 0 320 320">
            <g className="orbit-ring-a">
              <circle className="orbit-ring" cx="160" cy="160" r="150" strokeDasharray="2 10" />
              <circle className="orbit-sat" cx="160" cy="10" r="5" />
            </g>
            <circle className="orbit-ring orbit-ring-b" cx="160" cy="160" r="122" strokeDasharray="40 14 4 14" />
            <circle className="orbit-track" cx="160" cy="160" r="96" />
            <circle className="orbit-charge" cx="160" cy="160" r="96" pathLength={1} strokeDasharray="1 1" strokeDashoffset={0.28} transform="rotate(-90 160 160)" />
          </svg>
          <span className="orbit-core">
            <Icon name={icon} strokeWidth={1.5} />
          </span>
        </div>
      </div>
    </header>
  );
}

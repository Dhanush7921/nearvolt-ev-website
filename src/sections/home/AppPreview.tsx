import { useRef } from 'react';
import mapDark from '../../assets/maps/phone-dark.webp';
import mapLight from '../../assets/maps/phone-light.webp';
import map from '../../assets/maps/phone-routes.json';
import { Icon } from '../../components/Icon';
import { LogoMark } from '../../components/Logo';
import { MapCredit } from '../../components/MapCredit';
import { gsap, useGSAP } from '../../lib/gsap';
import { prefersReducedMotion } from '../../lib/prefs';
import { useTheme } from '../../lib/theme';

// A real map of MVP Colony, with an example route along real roads (scripts/assets/build_maps.mjs). The pin is not a real charger.
const [W, H] = map.size;
const POINTS = map.routes[0];
const START = POINTS[0];
const END = POINTS[POINTS.length - 1];
const ROUTE = `M${POINTS.map((p) => p.join(' ')).join(' L')}`;

/** Illustrative app concept. Every value on these screens is example data, labelled as a preview. */
export function AppPreview() {
  const ref = useRef<HTMLElement>(null);
  const { theme } = useTheme();

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      const mm = gsap.matchMedia();
      mm.add('(min-width: 900px)', () => {
        const tl = gsap.timeline({ scrollTrigger: { trigger: '.preview-track', start: 'top top', end: 'bottom bottom', scrub: 0.8 } });
        tl.fromTo('.phone', { rotationY: -28, rotationX: 14, rotationZ: -4, y: 80, scale: 0.88 }, { rotationY: 0, rotationX: 0, rotationZ: 0, y: 0, scale: 1, duration: 1, ease: 'power2.out' })
          .fromTo('.phone', { '--rim': 0.2 }, { '--rim': 1, duration: 0.6 }, 0.3)
          .fromTo('.pv-card', { x: 0, y: 0, z: -200, scale: 0.6, autoAlpha: 0 }, { x: (i: number) => [-330, 330, -300, 310][i], y: (i: number) => [-150, -70, 130, 170][i], z: 0, scale: 1, autoAlpha: 1, stagger: 0.12, duration: 0.8, ease: 'back.out(1.3)' }, 0.55)
          .fromTo('.screen-list li', { x: 40, autoAlpha: 0 }, { x: 0, autoAlpha: 1, stagger: 0.08, duration: 0.4 }, 0.5)
          .fromTo('.screen-route', { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.8 }, 0.7);
      });
      mm.add('(max-width: 899px)', () => {
        gsap.from('.phone', { y: 60, rotationX: 12, transformPerspective: 900, autoAlpha: 0, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: '.phone', start: 'top 85%', once: true } });
        gsap.from('.pv-card', { y: 40, autoAlpha: 0, stagger: 0.1, duration: 0.9, ease: 'expo.out', scrollTrigger: { trigger: '.pv-cards', start: 'top 85%', once: true } });
      });
      return () => mm.revert();
    },
    [],
    ref,
  );

  return (
    <section className="preview" ref={ref} aria-labelledby="preview-title">
      <div className="preview-track">
        <div className="preview-sticky container">
          <div className="section-head center">
            <span className="kicker">App preview</span>
            <h2 className="h1" id="preview-title" data-kinetic>
              Designed for a quick glance at the kerb.
            </h2>
            <span className="badge">
              Illustration · sample data, not a live app
            </span>
            <MapCredit />
          </div>
          <div className="preview-stage">
            <div className="phone" data-gloss>
              <div className="phone-screen">
                <div className="screen-top">
                  <span>9:41</span>
                  <span className="screen-island" />
                  <span>
                    <Icon name="battery-medium" />
                  </span>
                </div>
                <div className="screen-brand">
                  <LogoMark />
                  <span>NEARVOLT EV</span>
                </div>
                <div className="screen-search">
                  <Icon name="search" />
                  <span>Example area · Car · CCS2</span>
                </div>
                <div className="screen-map" aria-hidden="true">
                  <img src={theme === 'dark' ? mapDark : mapLight} alt="" width={W} height={H} loading="lazy" decoding="async" />
                  <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
                    <path className="screen-route-edge" d={ROUTE} />
                    <path className="screen-route" pathLength={1} strokeDasharray="1 1" d={ROUTE} />
                    <circle cx={START[0]} cy={START[1]} r="13" className="screen-halo" />
                    <circle cx={START[0]} cy={START[1]} r="6" className="screen-you" />
                    <path className="screen-pin" transform={`translate(${END[0]} ${END[1]})`} d="M0 0C-3.4 -5.6 -9 -9.6 -9 -16.4A9 9 0 0 1 9 -16.4C9 -9.6 3.4 -5.6 0 0Z" />
                    <circle cx={END[0]} cy={END[1] - 16.4} r="3.4" className="screen-pin-dot" />
                  </svg>
                </div>
                <ul className="screen-list" role="list">
                  <li>
                    <span className="sl-ico">
                      <Icon name="zap" />
                    </span>
                    <span>
                      <strong>Example EV charger</strong>
                      <small>CCS2 (DC fast) · 60 kW</small>
                    </span>
                    <em>est.</em>
                  </li>
                  <li>
                    <span className="sl-ico">
                      <Icon name="house" />
                    </span>
                    <span>
                      <strong>Example home host</strong>
                      <small>Type 2 (AC) · 7.4 kW</small>
                    </span>
                    <em>est.</em>
                  </li>
                  <li>
                    <span className="sl-ico">
                      <Icon name="store" />
                    </span>
                    <span>
                      <strong>Example shop socket</strong>
                      <small>15 A socket · bikes only</small>
                    </span>
                    <em>n/a</em>
                  </li>
                </ul>
              </div>
            </div>
            <div className="pv-cards">
              <div className="pv-card glass" data-gloss>
                <Icon name="plug-zap" />
                <div>
                  <strong>Fits your car</strong>
                  <small>Connector check (example)</small>
                </div>
              </div>
              <div className="pv-card glass" data-gloss>
                <Icon name="timer" />
                <div>
                  <strong>About 45 min to 80%</strong>
                  <small>Example estimate</small>
                </div>
              </div>
              <div className="pv-card glass" data-gloss>
                <Icon name="clock" />
                <div>
                  <strong>Open until 10 pm</strong>
                  <small>Host-set hours (example)</small>
                </div>
              </div>
              <div className="pv-card glass" data-gloss>
                <Icon name="route" />
                <div>
                  <strong>2 fallbacks nearby</strong>
                  <small>If this one is busy (example)</small>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// Logo animation (~5.3 s), shown only when a visitor asks for the intro film and the film cannot play.
// Sequence: baseline draws → a light streak sweeps round and uncovers the symbol → wordmark outlines rise out of
// the baseline and charge to solid → the blue "EV" drops in → a specular sweep crosses the logo
// over a floor reflection → tagline settles → the logo collapses into a glowing point that opens
// as an iris onto the page. Skippable (button / Esc) and silent.
import { useEffect, useRef, useState } from 'react';
import { EV, LAYOUT, WORD } from '../brand/brandPaths';
import symbol from '../brand/symbol-large.webp';
import { gsap } from '../lib/gsap';
import { INTRO_DONE, KEY, SCENE_PROGRESS } from './Intro';

// a wide ring through the symbol's body: stroking it from the lower tip round to the plug uncovers the artwork
const { mark: M } = LAYOUT;
const SWEEP = `M${M.w * 0.48} ${M.y + M.h * 0.98}C${-M.w * 0.1} ${M.h * 0.62} ${-M.w * 0.02} ${M.h * 0.08} ${M.w * 0.5} ${M.h * 0.1}S${M.w * 1.12} ${M.h * 0.6} ${M.w * 0.48} ${M.y + M.h * 0.98}`;

const TAGLINE = 'Charging, found closer.';

export default function LogoIntro({ onDone }: { onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const skipRef = useRef<HTMLButtonElement>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove('intro-pending');
    html.classList.add('intro-active');
    try {
      sessionStorage.setItem(KEY, '1');
    } catch {
      /* private mode: the intro may replay, which is harmless */
    }
    skipRef.current?.focus({ preventScroll: true });
    const onProgress = (e: Event) => setProgress(Math.round((e as CustomEvent<number>).detail * 100));
    window.addEventListener(SCENE_PROGRESS, onProgress);

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      html.classList.remove('intro-active');
      window.dispatchEvent(new Event(INTRO_DONE));
      onDone();
    };

    const el = root.current!;
    const q = (s: string) => el.querySelectorAll(s);
    const glyphs = q('.ii-glyph');
    const tl = gsap.timeline({ onComplete: finish, defaults: { ease: 'power3.out' } });
    gsap.set(glyphs, { yPercent: 0, y: 34 });
    gsap.set(q('.ii-glyph'), { fillOpacity: 0, strokeDashoffset: 1 });
    tl.fromTo('.ii-base', { scaleX: 0 }, { scaleX: 1, duration: 0.9, ease: 'expo.inOut' }, 0.1)
      // the comet sweeps round the symbol and uncovers it
      .fromTo('.ii-arc', { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.1, ease: 'power2.inOut' }, 0.35)
      .fromTo('.ii-comet', { strokeDashoffset: 1.12 }, { strokeDashoffset: -0.02, duration: 1.1, ease: 'power2.inOut' }, 0.35)
      .to('.ii-comet', { autoAlpha: 0, duration: 0.3 }, 1.35)
      .fromTo('.ii-mark', { scale: 0.9, svgOrigin: `${M.w / 2} 32` }, { scale: 1, duration: 1.2, ease: 'expo.out' }, 0.5)
      // letters rise out of the baseline as outlines
      .to(glyphs, { y: 0, duration: 0.9, stagger: { each: 0.07, from: 'start' }, ease: 'expo.out' }, 0.95)
      .to(glyphs, { strokeDashoffset: 0, duration: 0.9, stagger: 0.07, ease: 'power2.inOut' }, 0.95)
      // ...then charge to solid
      .to(glyphs, { fillOpacity: 1, strokeOpacity: 0, duration: 0.5, stagger: 0.05, ease: 'power1.inOut' }, 2.0)
      .fromTo('.ii-glow', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.8 }, 2.0)
      .to('.ii-base', { autoAlpha: 0.25, duration: 0.6 }, 2.2)
      // EV drops in and lands
      .fromTo('.ii-ev', { y: -40, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.75, ease: 'back.out(1.4)' }, 2.45)
      .fromTo('.ii-reflect', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.8 }, 2.2)
      // specular sweep
      .fromTo('.ii-sweep', { attr: { x: -160 } }, { attr: { x: LAYOUT.total + 40 }, duration: 1.0, ease: 'power2.inOut' }, 3.0)
      .fromTo('.ii-flare', { xPercent: -60, autoAlpha: 0 }, { xPercent: 60, autoAlpha: 1, duration: 1.0, ease: 'power2.inOut' }, 3.0)
      .to('.ii-flare', { autoAlpha: 0, duration: 0.3 }, 3.75)
      // tagline: letters condense from wide tracking
      .fromTo('.ii-tag .c', { autoAlpha: 0, x: (i: number) => (i - TAGLINE.length / 2) * 6, filter: 'blur(6px)' }, { autoAlpha: 1, x: 0, filter: 'blur(0px)', duration: 0.9, stagger: 0.015, ease: 'expo.out' }, 3.15)
      // exit: collapse to a point, iris opens onto the hero
      .to('.ii-stage', { scale: 0.04, autoAlpha: 0, duration: 0.55, ease: 'power3.in' }, 4.25)
      .to('.ii-tag, .ii-loading', { autoAlpha: 0, y: 10, duration: 0.3 }, 4.2)
      .fromTo('.ii-dot', { scale: 0, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.3, ease: 'power2.out' }, 4.6)
      .call(() => el.classList.add('is-iris'), undefined, 4.74)
      .fromTo(el, { '--iris': '0px' }, { '--iris': '150vmax', duration: 0.85, ease: 'power3.in' }, 4.75)
      .to('.ii-dot', { scale: 6, autoAlpha: 0, duration: 0.6, ease: 'power2.in' }, 4.75)
      .to('.ii-skip', { autoAlpha: 0, duration: 0.3 }, 4.75);
    tlRef.current = tl;

    const skip = () => {
      if (finished) return;
      tl.pause();
      gsap.to(el, { autoAlpha: 0, duration: 0.35, ease: 'power2.out', onComplete: finish });
    };
    (el as HTMLDivElement & { __skip?: () => void }).__skip = skip;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && skip();
    window.addEventListener('keydown', onKey);
    // never hold the site hostage: on a slow device the intro is cut short after 8 s
    const safety = window.setTimeout(skip, 8000);
    return () => {
      window.clearTimeout(safety);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(SCENE_PROGRESS, onProgress);
      tl.kill();
      if (!finished) html.classList.remove('intro-active');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const skip = () => (root.current as (HTMLDivElement & { __skip?: () => void }) | null)?.__skip?.();
  const W = LAYOUT.total;

  return (
    <div className="intro" ref={root} role="dialog" aria-modal="true" aria-label="NEARVOLT EV introduction">
      <div className="ii-atmos" aria-hidden="true" />
      <div className="ii-stage">
        <svg className="ii-logo" viewBox={`-10 -6 ${W + 20} 118`} aria-hidden="true">
          <defs>
            <linearGradient id="ii-comet-g" x1="0" x2="1">
              <stop offset="0" stopColor="#d6f7ea" stopOpacity="0" />
              <stop offset="1" stopColor="#ffffff" />
            </linearGradient>
            <linearGradient id="ii-sweep-g" x1="0" x2="1">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset="0.5" stopColor="#fff" stopOpacity="0.85" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="ii-fade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff" stopOpacity="0.32" />
              <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <mask id="ii-reflect-mask" maskUnits="userSpaceOnUse" x="-10" y="46" width={W + 20} height="60">
              <rect x="-10" y="46" width={W + 20} height="60" fill="url(#ii-fade)" />
            </mask>
            <clipPath id="ii-above">
              <rect x="-10" y="-20" width={W + 20} height={LAYOUT.baseline + 20.6} />
            </clipPath>
            <clipPath id="ii-shapes">
              {WORD.map((g, i) => (
                <path key={i} d={g.d} transform={`translate(${LAYOUT.wordX} ${LAYOUT.baseline})`} />
              ))}
              {EV.map((g, i) => (
                <path key={`e${i}`} d={g.d} transform={`translate(${LAYOUT.wordX} ${LAYOUT.baseline})`} />
              ))}
            </clipPath>
            <mask id="ii-reveal" maskUnits="userSpaceOnUse" x="-10" y="-10" width={M.w + 20} height="84">
              <path className="ii-arc" d={SWEEP} pathLength={1} strokeDasharray="1 1" fill="none" stroke="#fff" strokeWidth={M.w * 0.75} />
            </mask>
            <filter id="ii-blur" x="-20%" y="-50%" width="140%" height="200%">
              <feGaussianBlur stdDeviation="5" />
            </filter>
          </defs>
          <g id="ii-main">
            <g className="ii-glow" filter="url(#ii-blur)" opacity="0.55">
              {WORD.map((g, i) => (
                <path key={i} d={g.d} transform={`translate(${LAYOUT.wordX} ${LAYOUT.baseline})`} fill="#45cf98" />
              ))}
            </g>
            <g className="ii-mark">
              <image href={symbol} x="0" y={M.y} width={M.w} height={M.h} mask="url(#ii-reveal)" />
              <path className="ii-comet" d={SWEEP} pathLength={1} strokeDasharray="0.12 1.2" fill="none" stroke="url(#ii-comet-g)" strokeWidth="5" strokeLinecap="round" />
            </g>
            <g clipPath="url(#ii-above)">
              <g transform={`translate(${LAYOUT.wordX} ${LAYOUT.baseline})`}>
                {WORD.map((g, i) => (
                  <path key={i} className="ii-glyph" d={g.d} pathLength={1} strokeDasharray="1 1" fill="#F2FBF7" stroke="#8EECCB" strokeWidth="0.7" />
                ))}
              </g>
            </g>
            <g className="ii-ev" fill="#58B0F5">
              <g transform={`translate(${LAYOUT.wordX} ${LAYOUT.baseline})`}>
                {EV.map((g, i) => (
                  <path key={i} d={g.d} />
                ))}
              </g>
            </g>
            <g clipPath="url(#ii-shapes)">
              <rect className="ii-sweep" x="-160" y="-10" width="110" height="80" fill="url(#ii-sweep-g)" transform="skewX(-20)" />
            </g>
          </g>
          <rect className="ii-base" x={LAYOUT.wordX - 6} y={LAYOUT.baseline + 0.6} width={LAYOUT.fullW + 12} height="1.2" fill="#45cf98" />
          <g className="ii-reflect" mask="url(#ii-reflect-mask)">
            <use href="#ii-main" transform={`matrix(1 0 0 -1 0 ${2 * LAYOUT.baseline + 3})`} />
          </g>
        </svg>
        <span className="ii-flare" aria-hidden="true" />
      </div>
      <p className="ii-tag" aria-hidden="true">
        {TAGLINE.split('').map((c, i) => (
          <span className="c" key={i}>
            {c === ' ' ? ' ' : c}
          </span>
        ))}
      </p>
      <span className="ii-dot" aria-hidden="true" />
      <p className="ii-loading" aria-live="off">
        {progress > 0 && progress < 100 ? `Preparing the 3D scene · ${progress}%` : ' '}
      </p>
      <button ref={skipRef} type="button" className="ii-skip" onClick={skip}>
        Skip intro <kbd>Esc</kbd>
      </button>
    </div>
  );
}

// The light hero scene: inline SVG animated with CSS transforms and opacity only (src/styles/hero2d.css).
// Used when the 3D scene is unsuitable or fails, and as the picture behind a slow 3D load.
import { useEffect, useRef, useState } from 'react';
import symbol from '../../brand/symbol.webp';
import type { PinFilter } from '../../three/ChargingScene';

/** placeholder: still, while 3D loads. animated: the 2D experience. static: motion is switched off. */
export type Hero2DState = 'placeholder' | 'animated' | 'static';

// The energy pulses in hero2d.css follow this path: change both together.
const CABLE = 'M734 350C690 352 704 474 660 474C612 474 640 392 602 390';

function Wheel({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 456)`}>
      <circle r="44" fill="#0a211f" />
      <circle r="33" fill="url(#h2-rim)" />
      {[0, 72, 144, 216, 288].map((a) => (
        <path key={a} d="M-5-9-9-29A31 31 0 0 1 9-29L5-9Z" fill="#14403a" transform={`rotate(${a + 36})`} />
      ))}
      <circle r="8" fill="#f2fbf7" />
      <circle r="4" fill="#0a7a4e" />
    </g>
  );
}

function Pin({ x, y, s, kind, delay }: { x: number; y: number; s: number; kind: 'car' | 'bike'; delay: number }) {
  const d = { animationDelay: `${delay}s` };
  return (
    <g className="h2-pin" data-kind={kind} transform={`translate(${x} ${y}) scale(${s})`}>
      <g transform="scale(1 .42)">
        <circle className="h2-ring" r="34" style={d} />
        <circle className="h2-ring" r="34" style={{ animationDelay: `${delay + 1.2}s` }} />
        <circle r="8" fill="#0a7a4e" opacity=".55" />
      </g>
      <g className="h2-bob" style={d}>
        <path d="M0 0C-7-16-27-29-27-51A27 27 0 0 1 27-51C27-29 7-16 0 0Z" fill="url(#h2-brand)" />
        <circle cy="-51" r="18" fill="#fff" />
        <path d="M3-64-9-49H-1L-4-38 9-53H1Z" fill="#0a7a4e" />
      </g>
    </g>
  );
}

export function Hero2D({ state, play, filter }: { state: Hero2DState; play: boolean; filter: PinFilter }) {
  const root = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);

  // no work while the hero is scrolled away or the tab is in the background
  useEffect(() => {
    if (state !== 'animated' || !root.current) return;
    let inView = true;
    const sync = () => setVisible(inView && !document.hidden);
    const io = new IntersectionObserver((entries) => {
      inView = entries[entries.length - 1].isIntersecting;
      sync();
    });
    io.observe(root.current);
    document.addEventListener('visibilitychange', sync);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [state]);

  return (
    <div className="hero2d" ref={root} data-state={state} data-running={(state === 'animated' && play && visible) || undefined} data-filter={filter}>
      <div className="h2-glow h2-glow-green" aria-hidden="true" />
      <div className="h2-glow h2-glow-blue" aria-hidden="true" />
      <svg
        viewBox="0 0 960 560"
        role={state === 'placeholder' ? undefined : 'img'}
        aria-hidden={state === 'placeholder' || undefined}
        aria-label={state === 'placeholder' ? undefined : 'Illustration: an electric car charging from a post outside a home, with an electric scooter beside it and example location pins'}
      >
        <defs>
          <linearGradient id="h2-brand" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#23b57a" />
            <stop offset="1" stopColor="#167cc6" />
          </linearGradient>
          <linearGradient id="h2-body" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff" />
            <stop offset=".5" stopColor="#eaf6f1" />
            <stop offset=".72" stopColor="#bfdcd5" />
            <stop offset="1" stopColor="#8fb9b4" />
          </linearGradient>
          <linearGradient id="h2-glass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2c6b6d" />
            <stop offset=".45" stopColor="#123c3b" />
            <stop offset="1" stopColor="#0a2725" />
          </linearGradient>
          <linearGradient id="h2-rim" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f4fbf8" />
            <stop offset="1" stopColor="#9dbdb6" />
          </linearGradient>
          <linearGradient id="h2-post" x1="0" x2="1">
            <stop offset="0" stopColor="#dcebe6" />
            <stop offset=".35" stopColor="#fff" />
            <stop offset="1" stopColor="#b5d2cb" />
          </linearGradient>
          <linearGradient id="h2-floor" x1="0" x2="1">
            <stop offset="0" stopColor="#45cf98" stopOpacity="0" />
            <stop offset=".45" stopColor="#45cf98" stopOpacity=".7" />
            <stop offset=".75" stopColor="#58b0f5" stopOpacity=".7" />
            <stop offset="1" stopColor="#58b0f5" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="h2-hill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3aa99a" stopOpacity=".34" />
            <stop offset="1" stopColor="#3aa99a" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="h2-shadow">
            <stop offset="0" stopColor="#04191a" stopOpacity=".5" />
            <stop offset=".6" stopColor="#04191a" stopOpacity=".22" />
            <stop offset="1" stopColor="#04191a" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* hills, and the route between the example pins */}
        <path d="M-40 500C40 400 110 262 230 300C310 215 400 200 500 268C580 222 660 214 740 262C820 230 910 240 1000 300C1070 350 1110 430 1150 500Z" fill="url(#h2-hill)" />
        <path className="h2-route" d="M236 266C280 220 340 214 394 258C480 190 720 160 868 232" />

        {/* home */}
        <g>
          <path d="M786 500V318H950V500Z" fill="var(--h2-wall)" />
          <path d="M768 326 868 240 968 326H944L868 262 792 326Z" fill="var(--h2-roof)" />
          <path d="M792 326 868 262 944 326Z" fill="var(--h2-wall)" />
          <rect x="876" y="348" width="54" height="46" rx="6" fill="var(--h2-window)" />
          <path d="M903 348v46M876 371h54" stroke="var(--h2-wall)" strokeWidth="4" />
        </g>
        <rect y="499" width="960" height="2.5" fill="url(#h2-floor)" />

        {/* charging post */}
        <ellipse cx="768" cy="502" rx="66" ry="10" fill="url(#h2-shadow)" />
        <rect x="734" y="488" width="68" height="13" rx="5" fill="#133e39" />
        <rect x="738" y="258" width="60" height="234" rx="17" fill="url(#h2-post)" />
        <rect x="746" y="270" width="44" height="92" rx="10" fill="#0b2e2a" />
        <image href={symbol} x="755.5" y="280" width="25" height="30" />
        <rect x="754" y="322" width="28" height="5" rx="2.5" fill="#d6f7ea" opacity=".3" />
        <rect className="h2-led" x="754" y="322" width="28" height="5" rx="2.5" fill="#45cf98" />
        <rect x="754" y="335" width="18" height="4" rx="2" fill="#d6f7ea" opacity=".45" />
        <rect x="754" y="345" width="23" height="4" rx="2" fill="#d6f7ea" opacity=".25" />
        <rect x="728" y="340" width="14" height="20" rx="5" fill="#133e39" />

        {/* scooter */}
        <ellipse cx="884" cy="502" rx="76" ry="8" fill="url(#h2-shadow)" />
        <path d="M798 420C822 420 812 476 838 470S862 446 868 444" fill="none" stroke="#0f322e" strokeWidth="4" strokeLinecap="round" />
        <circle cx="840" cy="480" r="20" fill="#0a211f" />
        <circle cx="840" cy="480" r="10" fill="url(#h2-rim)" />
        <circle cx="930" cy="480" r="20" fill="#0a211f" />
        <circle cx="930" cy="480" r="10" fill="url(#h2-rim)" />
        <path d="M930 480 912 398" stroke="#9dbdb6" strokeWidth="7" strokeLinecap="round" />
        <path d="M815 462C815 436 834 426 860 426H876C886 426 886 462 898 462H908L904 408C903 398 919 394 923 404L938 452C931 451 912 456 909 480H862C860 456 836 450 815 462Z" fill="url(#h2-body)" stroke="#133e39" strokeOpacity=".25" />
        <path d="M826 424C828 414 846 412 872 415C881 416 884 420 883 427H829Z" fill="#133e39" />
        <path d="M912 398 900 384M909 386 894 390" stroke="#133e39" strokeWidth="6" strokeLinecap="round" />
        <circle cx="926" cy="414" r="5" fill="#d6f7ea" />

        {/* car: drawn facing right, mirrored so it faces the headline */}
        <ellipse cx="364" cy="503" rx="292" ry="15" fill="url(#h2-shadow)" />
        <g transform="translate(730 0) scale(-1 1)">
          <path d="M150 400H590V470H150Z" fill="#071c1a" />
          <path
            d="M120 464C109 442 106 404 116 380C121 366 138 357 160 349C200 318 250 296 318 292C384 289 430 312 474 349C530 355 582 366 603 385C619 400 622 432 616 458C614 467 608 470 598 470H564A51 51 0 1 0 466 470H254A51 51 0 1 0 156 470H131C125 470 122 468 120 464Z"
            fill="url(#h2-body)"
          />
          <path d="M196 347C232 319 270 305 316 304C372 302 412 319 450 350C364 354 280 353 196 347Z" fill="url(#h2-glass)" />
          <path d="M232 325C262 311 288 305 316 304L292 351 214 348Z" fill="#fff" opacity=".1" />
          <path d="M325 303 330 353" stroke="#eaf6f1" strokeWidth="7" />
          <path d="M122 384C230 366 400 372 596 383" fill="none" stroke="#fff" strokeWidth="3" opacity=".9" />
          <path d="M126 391C240 376 400 381 600 391" fill="none" stroke="#5c918b" strokeWidth="1.5" opacity=".5" />
          <path d="M330 353 334 456M236 352C238 384 250 400 262 424M452 351C462 380 460 420 456 456" fill="none" stroke="#5c918b" strokeWidth="1.6" opacity=".65" />
          <path d="M262 456H458L464 470H256Z" fill="#133e39" />
          <path d="M278 459H446" stroke="url(#h2-floor)" strokeWidth="3" />
          <path d="M290 392h24M404 392h24" stroke="#5c918b" strokeWidth="4" strokeLinecap="round" />
          <path d="M452 346C462 336 478 340 478 350L458 354Z" fill="#dcebe6" stroke="#5c918b" strokeWidth="1" />
          <path d="M572 378C592 381 606 389 612 402" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
          <path d="M572 378C592 381 606 389 612 402" fill="none" stroke="#58b0f5" strokeWidth="2" strokeLinecap="round" />
          <path d="M113 392C117 380 128 372 142 368" fill="none" stroke="#e0483e" strokeWidth="6" strokeLinecap="round" />
          <path d="M596 446H616M113 446H128" stroke="#133e39" strokeWidth="7" strokeLinecap="round" />
          <Wheel x={205} />
          <Wheel x={515} />
        </g>

        {/* inlet, cable and energy pulses */}
        <circle cx="592" cy="390" r="12" fill="#0b2e2a" />
        <circle className="h2-port" cx="592" cy="390" r="18" fill="none" stroke="#45cf98" strokeWidth="3" />
        <path className="h2-cable" d={CABLE} pathLength={1} fill="none" stroke="#0f322e" strokeWidth="9" strokeLinecap="round" />
        <path className="h2-cable" d={CABLE} pathLength={1} fill="none" stroke="#45cf98" strokeWidth="2" strokeLinecap="round" opacity=".55" />
        <g className="h2-plug">
          <rect x="590" y="381" width="26" height="18" rx="6" fill="#133e39" />
          <rect x="596" y="387" width="10" height="4" rx="2" fill="#45cf98" />
        </g>
        {[0, 1, 2].map((i) => (
          <g key={i} className="h2-pulse" style={{ animationDelay: `${1.6 + i * 0.8}s` }}>
            <circle r="11" fill="#45cf98" opacity=".35" />
            <circle r="5" fill="#eafff6" />
          </g>
        ))}

        {/* battery */}
        <g transform="translate(518 184)">
          <rect width="150" height="66" rx="20" fill="var(--h2-chip)" stroke="var(--h2-chip-edge)" />
          <path d="M31 17 18 36H27L24 49 38 30H29Z" fill="url(#h2-brand)" />
          <rect x="48" y="18" width="80" height="30" rx="8" fill="none" stroke="var(--text)" strokeWidth="2.5" opacity=".75" />
          <rect x="130" y="27" width="5" height="12" rx="2.5" fill="var(--text)" opacity=".75" />
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i} transform={`translate(${53 + i * 14.4} 23)`}>
              <rect width="12.4" height="20" rx="3.5" fill="#45cf98" opacity=".18" />
              {i < 4 && <rect className={i === 3 ? 'h2-cell h2-cell-now' : 'h2-cell'} width="12.4" height="20" rx="3.5" fill="url(#h2-brand)" />}
            </g>
          ))}
          <path d="M66 65.5 75 78 84 65.5Z" fill="var(--h2-chip)" />
        </g>

        <Pin x={868} y={232} s={1.15} kind="car" delay={0} />
        <Pin x={236} y={266} s={0.72} kind="car" delay={0.7} />
        <Pin x={394} y={262} s={0.72} kind="bike" delay={1.4} />
      </svg>
    </div>
  );
}

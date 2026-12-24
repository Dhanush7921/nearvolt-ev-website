import { forwardRef } from 'react';
import { EV, LAYOUT, WORD } from '../brand/brandPaths';
import symbol from '../brand/symbol.webp';

/**
 * The final NEARVOLT EV logo: the supplied green-to-blue symbol (transparent cut-out) with the wordmark as outlines.
 * Regenerate every file with scripts/assets/build_logo.py. Wordmark colours come from theme tokens (--logo-word,
 * --logo-ev), so one component serves light and dark backgrounds. Static files live in public/brand/.
 */
export const Logo = forwardRef<SVGSVGElement, { className?: string; decorative?: boolean }>(function Logo({ className = 'logo', decorative = false }, ref) {
  const { mark, wordX, baseline, total } = LAYOUT;
  return (
    <svg ref={ref} className={className} viewBox={`0 0 ${total} 64`} role={decorative ? undefined : 'img'} aria-hidden={decorative || undefined} aria-label={decorative ? undefined : 'NEARVOLT EV'}>
      <image className="logo-symbol" href={symbol} x="0" y={mark.y} width={mark.w} height={mark.h} />
      <g className="logo-word" transform={`translate(${wordX} ${baseline})`}>
        {WORD.map((g, i) => (
          <path key={i} className="glyph" d={g.d} data-x={g.x} data-w={g.w} />
        ))}
      </g>
      <g className="logo-ev" transform={`translate(${wordX} ${baseline})`}>
        {EV.map((g, i) => (
          <path key={i} d={g.d} />
        ))}
      </g>
    </svg>
  );
});

export function LogoMark({ className = 'logo-mark-svg', label }: { className?: string; label?: string }) {
  const { mark } = LAYOUT;
  return (
    <svg className={className} viewBox="0 0 64 64" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <image className="logo-symbol" href={symbol} x={32 - mark.w / 2} y={mark.y} width={mark.w} height={mark.h} />
    </svg>
  );
}

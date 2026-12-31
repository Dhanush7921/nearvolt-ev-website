import phoneDark from '../assets/maps/focus-phone-dark.webp';
import phoneLight from '../assets/maps/focus-phone-light.webp';
import wideDark from '../assets/maps/focus-wide-dark.webp';
import wideLight from '../assets/maps/focus-wide-light.webp';
import { FOCUS_AREA } from '../config/site';
import { useTheme } from '../lib/theme';

/** Size and zoom of the pictures: must match MAPS in scripts/assets/build_maps.mjs. Both are centred on FOCUS_AREA. */
const VIEW = { wide: { w: 960, h: 432, zoom: 8.55 }, phone: { w: 400, h: 300, zoom: 8.35 } } as const;
const PICTURES = { light: { wide: wideLight, phone: phoneLight }, dark: { wide: wideDark, phone: phoneDark } };

/** The planned radius in picture pixels, so the ring is true to scale (Web Mercator, 512 px world tiles). */
const ringRadius = (zoom: number) => (FOCUS_AREA.radiusKm * 1000 * 2 ** zoom) / (78271.517 * Math.cos((FOCUS_AREA.center.lat * Math.PI) / 180));

/** A real map (a ready-made picture, nothing is requested from a map service) with the planned focus area drawn to scale. */
export function FocusMap() {
  const { theme } = useTheme();
  const pic = PICTURES[theme];
  return (
    <>
      <picture>
        <source media="(max-width: 760px)" srcSet={pic.phone} />
        <img className="focus-map" src={pic.wide} alt={`Map of ${FOCUS_AREA.name} and the towns around it, with a ring of ${FOCUS_AREA.radiusKm} km around the centre of the planned focus area.`} width={VIEW.wide.w} height={VIEW.wide.h} decoding="async" />
      </picture>
      {(['wide', 'phone'] as const).map((k) => {
        const { w, h, zoom } = VIEW[k];
        const r = ringRadius(zoom);
        return (
          <svg key={k} className={`focus-ring focus-ring-${k}`} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <circle cx={w / 2} cy={h / 2} r={r} className="focus-area" />
            <circle cx={w / 2} cy={h / 2} r="6" className="schem-centre" />
          </svg>
        );
      })}
    </>
  );
}

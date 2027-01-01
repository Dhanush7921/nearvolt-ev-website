import routes from './routes.json';

// Central, replaceable brand + integration settings.
// Public values come from build-time variables (see .env.example). No secrets belong here.
const env = import.meta.env;

/** Name of the variable that holds the Google Apps Script web app URL. An unset value or this literal means "not configured". */
export const SHEETS_URL_PLACEHOLDER = 'GOOGLE_SHEETS_WEB_APP_URL';
const sheetsUrl = (env.GOOGLE_SHEETS_WEB_APP_URL || SHEETS_URL_PLACEHOLDER).trim();

export const site = {
  name: 'NEARVOLT EV',
  region: 'Andhra Pradesh',
  city: 'Visakhapatnam',
  contactEmail: (env.VITE_CONTACT_EMAIL || '').trim(),
  /** Only a deployed Apps Script web app (…/exec on script.google.com) counts as configured. */
  sheetsUrl: /^https:\/\/script\.google\.com\/(?:[\w.-]+\/)*s\/[\w-]+\/exec$/.test(sheetsUrl) ? sheetsUrl : '',
  base: env.BASE_URL || '/',
};

/**
 * Store links. Every "Get the App" button opens the Google Play URL below.
 * `playLive` stays false until the listing is confirmed public: checked on 24 Dec 2026, the URL answered
 * "Not found" (HTTP 404). Set VITE_PLAY_STORE_LIVE=true after the listing opens in a signed-out browser;
 * that switches every availability statement on the site.
 */
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.nearvolt.ev';
export const playLive = env.VITE_PLAY_STORE_LIVE === 'true';

export const EMERGENCY_DISCLAIMER = 'NEARVOLT EV is not a replacement for emergency services, towing or guaranteed roadside assistance. In a real emergency, call 112.';

/** The only customer-facing pricing statements. Internal calculations must never be added to this repository: it is public. */
export const PRICING = {
  title: 'Simple, all-inclusive EV charging',
  rate: '₹8–₹12 per kWh (electricity unit)',
  min: 8,
  max: 12,
  confirm: 'Final rate shown before confirmation',
  noFee: 'No separate NEARVOLT EV platform fee',
} as const;

/** Planned initial focus area. A fixed value, not live service data. */
export const FOCUS_AREA = { name: 'Visakhapatnam', center: { lat: 17.6868, lng: 83.2185 }, radiusKm: 30 } as const;

export type PageMeta = { path: string; title: string; description: string; noindex?: boolean };
export const pageMeta: Record<string, PageMeta> = Object.fromEntries((routes as PageMeta[]).map((r) => [r.path, r]));
export const modelUrl = `${site.base}models/ev-concept.glb`;

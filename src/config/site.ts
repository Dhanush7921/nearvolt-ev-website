import routes from './routes.json';

// Central, replaceable brand + integration settings.
// Public values come from VITE_* variables at build time (see .env.example). No secrets belong here.
const env = import.meta.env;

/** Name of the variable that holds the Google Apps Script web app URL. An unset value or this literal means "not configured". */
export const SHEETS_URL_PLACEHOLDER = 'GOOGLE_SHEETS_WEB_APP_URL';
const sheetsUrl = (env.GOOGLE_SHEETS_WEB_APP_URL || SHEETS_URL_PLACEHOLDER).trim();

export const site = {
  name: 'NEARVOLT EV',
  region: 'Andhra Pradesh',
  contactEmail: (env.VITE_CONTACT_EMAIL || '').trim(),
  /** Only a deployed Apps Script web app (.../exec on script.google.com) counts as configured. */
  sheetsUrl: /^https:\/\/script\.google\.com\/(?:[\w.-]+\/)*s\/[\w-]+\/exec$/.test(sheetsUrl) ? sheetsUrl : '',
  // Public NEARVOLT EV API (Render). Only unauthenticated /public endpoints are called from the website.
  // Set VITE_API_BASE to an empty string to disable the live service-area check.
  apiBase: (env.VITE_API_BASE ?? 'https://nearvolt-api-0rxa.onrender.com').trim().replace(/\/$/, ''),
  base: env.BASE_URL || '/',
};

/**
 * App store links. Both apps are unpublished: while a URL is empty the store card shows a
 * "Coming soon" state. Add the real listing URLs here (or via the VITE_* variables) once they exist.
 */
export const stores = {
  play: { label: 'Google Play', url: (env.VITE_PLAY_STORE_URL || '').trim() },
  apple: { label: 'App Store', url: (env.VITE_APP_STORE_URL || '').trim() },
};

export type NavItem = { to: string; label: string; short?: string };
export const navItems: NavItem[] = [
  { to: '/how-it-works', label: 'How it works' },
  { to: '/drivers', label: 'For drivers', short: 'Drivers' },
  { to: '/hosts', label: 'For hosts', short: 'Hosts' },
  { to: '/safety', label: 'Safety and trust', short: 'Safety' },
  { to: '/faq', label: 'FAQ' },
  { to: '/contact', label: 'Contact', short: 'Contact' },
];

export const pageTitles: Record<string, string> = Object.fromEntries(routes.map((r) => [r.path, r.title]));
export const modelUrl = `${site.base}models/ev-concept.glb`;

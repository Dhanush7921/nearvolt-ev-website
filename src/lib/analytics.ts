// Google Analytics 4. Off unless VITE_GA_MEASUREMENT_ID is set, the page is on the live domain and the visitor allowed it.
// Before that, no Google script is loaded and no cookie is set.
// Events carry only the fixed values typed below: never form input, account details or a full address.
import { useSyncExternalStore } from 'react';
import { pageMeta, site } from '../config/site';

const LIVE_HOST = 'nearvoltev.com'; // as in public/CNAME. Any other host (admin, staging, localhost) is never measured.
const KEY = 'nv-analytics';
const COOKIE_DAYS = 180; // stated in web/static/privacy.html

const given = (import.meta.env.VITE_GA_MEASUREMENT_ID || '').trim();
const ID = /^G-[A-Z0-9]{6,15}$/.test(given) ? given : '';
/** This build has Google Analytics, on any host. */
export const hasAnalytics = !!ID;
/** The measurement ID is set and this is the live website. */
export const analyticsAvailable = !!ID && import.meta.env.PROD && window.location.protocol === 'https:' && window.location.hostname === LIVE_HOST;

export type Role = 'driver' | 'host' | 'driver_and_host';
type Events = {
  /** The first saved profile of an account. */
  sign_up: { role: Role };
  login: { method: 'google' | 'email' | 'phone' };
  early_access_signup: { role: 'driver' | 'host' };
  contact_submit: Record<string, never>;
  app_download_click: { listing: 'public' | 'not_public' };
};

type Choice = 'granted' | 'denied' | null;
const w = window as unknown as Record<string, unknown> & { dataLayer?: unknown[] };

function readChoice(): Choice {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'granted' || v === 'denied') return v;
  } catch {
    /* storage unavailable: ask, and keep the answer for this visit */
  }
  return (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl ? 'denied' : null;
}
let choice: Choice = analyticsAvailable ? readChoice() : 'denied';
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useAnalyticsChoice = () => useSyncExternalStore(subscribe, () => choice);

// gtag.js reads the `arguments` object itself, so this cannot be an arrow function with a rest parameter.
const gtag: (...args: unknown[]) => void = function () {
  // eslint-disable-next-line prefer-rest-params
  (w.dataLayer ||= []).push(arguments);
};

/**
 * Google builds gtag.js from the switches in Google Analytics. Enhanced measurement sends raw addresses and counts pages
 * twice, and automatic collection of user-provided data looks for emails and phone numbers on the page. The website
 * cannot switch these off, so it reads the script first and does not run it while one of them is on.
 */
const UNSAFE = /"function":"__ccd_em_|"vtp_(?:enable(?:OutboundClick|Scroll|Download|HistoryEvents|Form|Video)|historyEvents|isAutoEnabled)":true/;

let started = false;
function start() {
  if (started) return;
  started = true;
  w.dataLayer = [];
  gtag('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  gtag('consent', 'update', { analytics_storage: 'granted' });
  // Google's script configures itself as soon as it sees 'js' and then ignores fields given to 'config': everything
  // must be set before. cookie_domain "none": the cookies stay on this host and are not sent to admin or API subdomains.
  gtag('set', {
    ...pageFields(),
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    cookie_domain: 'none',
    cookie_expires: COOKIE_DAYS * 86400,
    cookie_flags: 'SameSite=Lax;Secure',
  });
  gtag('js', new Date());
  gtag('config', ID);
  const load = async () => {
    const src = `https://www.googletagmanager.com/gtag/js?id=${ID}`;
    const code = await fetch(src, { credentials: 'omit' }).then((r) => (r.ok ? r.text() : ''), () => '');
    if (!code || choice !== 'granted') {
      // blocked, offline or switched off meanwhile: the next page view tries again
      started = false;
      counted = countedUrl = '';
      return;
    }
    if (UNSAFE.test(code)) return console.warn('Google Analytics did not start: turn off Enhanced measurement and automatic user-provided data collection in Google Analytics.');
    const s = document.createElement('script');
    s.async = true;
    s.crossOrigin = 'anonymous'; // the same request as above, so it comes from the browser cache
    s.src = src;
    document.head.append(s);
  };
  // After the page has loaded, so it never competes with the first paint or the 3D scene. Earlier events wait in dataLayer.
  const later = () => ('requestIdleCallback' in window ? window.requestIdleCallback(load, { timeout: 3000 }) : setTimeout(load, 1500));
  if (document.readyState === 'complete') later();
  else window.addEventListener('load', later, { once: true });
}

const CAMPAIGN = ['utm_source', 'utm_medium', 'utm_campaign'];
/** Campaign tags of the landing address. Anything that could hold an email address or a phone number is dropped. */
const campaign = (() => {
  const from = new URLSearchParams(window.location.search);
  const keep = CAMPAIGN.map((k) => [k, from.get(k) || '']).filter(([, v]) => /^[\w .-]{1,60}$/.test(v) && v.replace(/\D/g, '').length < 9);
  return keep.length ? `?${new URLSearchParams(keep)}` : '';
})();

const origin = window.location.origin;
/** Other sites: only their origin. */
const cameFrom = (() => {
  try {
    return document.referrer ? `${new URL(document.referrer).origin}/` : '';
  } catch {
    return '';
  }
})();

let current = '/'; // route on screen
let counted = ''; // route of the last page view
let countedUrl = '';
/** Address and title from our own route list, never the address bar: it can hold anything a visitor typed or was sent. */
function pageFields() {
  const page = pageMeta[current];
  const url = `${origin}${!page ? '/404' : current === '/' ? '/' : `${current}/`}${counted && counted !== current ? '' : campaign}`;
  return { page_location: url, page_referrer: countedUrl || cameFrom, page_title: `${page?.title ?? 'Page not found'} | ${site.name}` };
}

function countPage() {
  if (choice !== 'granted' || counted === current) return;
  const fields = pageFields();
  start();
  gtag('set', fields); // also for the events that Google's script sends by itself
  gtag('event', 'page_view', fields);
  counted = current;
  countedUrl = fields.page_location.split('?')[0];
}

/** Called for every location. A new hash, query or repeated render of the same page is not a new page view. */
export function trackPage(pathname: string) {
  current = pathname;
  countPage();
}

export function track<K extends keyof Events>(name: K, params: Events[K]) {
  if (choice !== 'granted') return;
  start();
  gtag('event', name, params);
}

function apply(next: Choice) {
  if (next === choice) return;
  choice = next;
  w[`ga-disable-${ID}`] = next !== 'granted';
  if (started) gtag('consent', 'update', { analytics_storage: next === 'granted' ? 'granted' : 'denied' });
  if (next === 'granted') countPage();
  else
    for (const name of document.cookie.split(';').map((c) => c.split('=')[0].trim()))
      if (name === '_ga' || name.startsWith('_ga_')) for (const d of ['', `; Domain=${LIVE_HOST}`]) document.cookie = `${name}=; Max-Age=0; Path=/${d}`;
  listeners.forEach((l) => l());
}

export function setAnalyticsChoice(allow: boolean) {
  if (!analyticsAvailable) return;
  const next = allow ? 'granted' : 'denied';
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* storage unavailable: kept for this visit only */
  }
  apply(next);
}

if (analyticsAvailable) {
  // The same choice in other open tabs.
  window.addEventListener('storage', (e) => (e.key === KEY || e.key === null) && apply(readChoice()));
}

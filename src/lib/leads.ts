// Website forms -> Google Apps Script web app -> Google Sheets (see google-apps-script/Code.gs). There is no other backend.
// Without a valid GOOGLE_SHEETS_WEB_APP_URL nothing is sent, and the forms say so.
import { site } from '../config/site';
import { track } from './analytics';

/** Matches the Apps Script: early-access -> "Customer Leads", host-interest -> "Host Interest", contact -> "Contact Messages". */
export type SheetForm = 'early-access' | 'host-interest' | 'contact';
/** Field names match FORMS in Code.gs. */
export type Lead = { name: string; email: string } & Record<string, string>;
export type SubmitResult = { status: 'saved' } | { status: 'unconfigured' } | { status: 'duplicate' } | { status: 'error'; message: string };

export const formsConfigured = !!site.sheetsUrl;
export const NOT_CONFIGURED = 'This form is not available right now, so your details cannot be sent. Please try again later.';

const SENT_KEY = 'gpev-sent-v1';
const DAY = 24 * 60 * 60 * 1000;

function fnv1a(str: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function fingerprint(form: SheetForm, lead: Lead) {
  const norm = Object.entries(lead)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ')}`)
    .join('&');
  return fnv1a(`${form}|${norm}`);
}

function readSent(): Record<string, number> {
  try {
    const raw = localStorage.getItem(SENT_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    const now = Date.now();
    for (const k of Object.keys(map)) if (now - map[k] > DAY) delete map[k];
    return map;
  } catch {
    return {};
  }
}

function markSent(fp: string) {
  try {
    const map = readSent();
    map[fp] = Date.now();
    localStorage.setItem(SENT_KEY, JSON.stringify(map));
  } catch {
    /* storage unavailable: the script's own duplicate check still applies */
  }
}

/** Passwords, one-time codes, access tokens and card numbers must never reach the sheet. Same rule as looksSensitive_ in Code.gs. */
export function looksSensitive(text: string) {
  if (/\beyJ[\w-]{8,}\.[\w-]{8,}|\bbearer\s+[\w.~+/-]{16,}/i.test(text)) return true;
  if (/\b(?:otp|cvv|upi pin|atm pin)\b\s*(?:is|:|=|-)?\s*\d{3,8}\b/i.test(text)) return true;
  if (/\b(?:password|passcode)\b\s*(?:[:=]\s*\S+|is\s+\S*\d\S*)/i.test(text)) return true;
  return (text.match(/\d(?:[ -]?\d){12,18}/g) || []).some((m) => {
    const d = m.replace(/\D/g, '');
    let sum = 0;
    for (let i = 0; i < d.length; i++) {
      let n = Number(d[d.length - 1 - i]);
      if (i % 2) n = n > 4 ? n * 2 - 9 : n * 2;
      sum += n;
    }
    return sum % 10 === 0;
  });
}
export const SENSITIVE_MESSAGE = 'Please remove any password, one-time code, access token or card number. We never need these.';

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
// The same details keep the same id, so a retry after a timeout cannot create a second row.
const ids = new Map<string, string>();
const inFlight = new Map<string, Promise<SubmitResult>>();

export function submitLead(form: SheetForm, lead: Lead, honeypot = ''): Promise<SubmitResult> {
  if (honeypot) return Promise.resolve({ status: 'error', message: 'This submission was blocked by our spam filter. If you are a person, reload the page and try again.' });
  if (Object.values(lead).some((v) => v && looksSensitive(v))) return Promise.resolve({ status: 'error', message: SENSITIVE_MESSAGE });
  if (!site.sheetsUrl) return Promise.resolve({ status: 'unconfigured' });
  const fp = fingerprint(form, lead);
  if (readSent()[fp]) return Promise.resolve({ status: 'duplicate' });
  const running = inFlight.get(fp);
  if (running) return running;
  const id = ids.get(fp) ?? newId();
  ids.set(fp, id);
  const source = window.location.pathname.slice(site.base.length).replace(/^\/+|\/+$/g, '');
  const p = post(fp, { form, submissionId: id, ...lead, consent: true, source: `/${source}`, website: '' }).finally(() => inFlight.delete(fp));
  void p.then((r) => r.status === 'saved' && (form === 'contact' ? track('contact_submit', {}) : track('early_access_signup', { role: form === 'early-access' ? 'driver' : 'host' })));
  inFlight.set(fp, p);
  return p;
}

/** Sends one request to the Apps Script web app. Throws an Error with a message for people when there is no usable answer. */
export async function callScript(payload: object): Promise<{ ok?: boolean; error?: string; profile?: unknown }> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 20000);
  try {
    // text/plain avoids a CORS preflight, which Apps Script web apps do not answer.
    const res = await fetch(site.sheetsUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
      credentials: 'omit',
      redirect: 'follow',
    });
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      throw Object.assign(new Error('The form service sent an unexpected response.'), { name: 'BadResponse' });
    }
  } catch (e) {
    if ((e as Error).name === 'BadResponse') throw e;
    throw new Error((e as Error).name === 'AbortError' ? 'The form service took too long to answer.' : 'We could not reach the form service. Check your connection.');
  } finally {
    window.clearTimeout(timer);
  }
}

async function post(fp: string, payload: object): Promise<SubmitResult> {
  try {
    const json = await callScript(payload);
    if (!json.ok) return { status: 'error', message: json.error || 'The form service could not save your details. Please try again.' };
    markSent(fp);
    return { status: 'saved' };
  } catch (e) {
    return { status: 'error', message: `${(e as Error).message} We could not confirm that your details were saved. It is safe to press send again: the same details are only recorded once.` };
  }
}

/**
 * NEARVOLT EV website forms -> Google Sheets (Google Apps Script web app).
 * Setup steps: google-apps-script/README.md
 *
 * - This script only appends rows. It never returns sheet data. Keep the spreadsheet itself private.
 * - The web app URL is public by design (it ships in the website), so every request is validated again here.
 * - Passwords, OTPs, payment details and sign-in data are never accepted: only the columns below are written.
 * - Apps Script cannot see visitor IP addresses, so rate limits are per email address and global.
 *
 * @OnlyCurrentDoc
 */

const HEADERS = ['Timestamp', 'Name', 'Email', 'Phone', 'City', 'Vehicle type/model', 'Connector', 'Message', 'Consent', 'Status'];

// form id sent by the website -> sheet tab and required fields (keep in sync with src/lib/leads.ts)
const FORMS = {
  'early-access': { tab: 'Customer Leads', required: ['name', 'email', 'city', 'vehicle'] },
  'host-interest': { tab: 'Host Interest', required: ['name', 'email', 'phone', 'city', 'message'] },
  contact: { tab: 'Contact Messages', required: ['name', 'email', 'message'] },
};
const MAX = { name: 80, email: 120, phone: 20, city: 60, vehicle: 140, connector: 60, message: 3000 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$/;
const LIMITS = { perEmailHour: 5, globalTenMin: 40, globalDay: 600 };

/** Run once from the editor: creates the three tabs with their header rows and asks for authorisation. */
function setup() {
  Object.keys(FORMS).forEach((f) => sheetFor_(FORMS[f].tab));
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    let body;
    try {
      body = JSON.parse(e.postData.contents);
    } catch (bad) {
      return fail_('Invalid request.');
    }
    if (!body || typeof body !== 'object') return fail_('Invalid request.');
    if (body.website) return fail_('Rejected.'); // honeypot: people never see this field
    const form = Object.prototype.hasOwnProperty.call(FORMS, body.form) ? FORMS[body.form] : null;
    if (!form) return fail_('Unknown form.');
    if (body.consent !== true) return fail_('Consent is required.');

    const data = {};
    for (const f in MAX) {
      data[f] = String(body[f] == null ? '' : body[f]).trim();
      if (data[f].length > MAX[f]) return fail_('This field is too long: ' + f + '.');
      if (looksSensitive_(data[f])) return fail_('Please remove any password, one-time code or card number. We never need these.');
    }
    for (const f of form.required) if (!data[f]) return fail_('This field is required: ' + f + '.');
    if (!EMAIL_RE.test(data.email)) return fail_('Invalid email address.');
    if (data.phone && !PHONE_RE.test(data.phone)) return fail_('Invalid phone number.');

    lock.waitLock(10000);
    locked = true;
    const cache = CacheService.getScriptCache();
    const id = String(body.submissionId || '').slice(0, 64);
    if (id && cache.get('sub:' + id)) return json_({ ok: true, duplicate: true }); // a retry of a saved submission

    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, data.email.toLowerCase());
    if (!bump_(cache, 'em:' + Utilities.base64EncodeWebSafe(digest), LIMITS.perEmailHour, 3600)) return fail_('Too many submissions for this email address. Please try again later.');
    if (!bump_(cache, 'g10:' + Math.floor(Date.now() / 600000), LIMITS.globalTenMin, 900)) return fail_('The form is busy. Please try again in a few minutes.');
    if (!bump_(cache, 'gday:' + new Date().toISOString().slice(0, 10), LIMITS.globalDay, 21600)) return fail_('The form is busy. Please try again tomorrow.');

    sheetFor_(form.tab).appendRow([new Date(), cell_(data.name), cell_(data.email), cell_(data.phone), cell_(data.city), cell_(data.vehicle), cell_(data.connector), cell_(data.message), 'Yes', 'New']);
    SpreadsheetApp.flush(); // the row is written before we report success
    if (id) cache.put('sub:' + id, '1', 21600);
    return json_({ ok: true });
  } catch (err) {
    console.error(err);
    return fail_('The form service had a problem. Please try again later.');
  } finally {
    if (locked) lock.releaseLock();
  }
}

/** Health check: opening the web app URL in a browser shows this message and no sheet data. */
function doGet() {
  return json_({ ok: true, service: 'NEARVOLT EV website forms' });
}

/** Count one use of a key; false once the limit is reached. */
function bump_(cache, key, limit, ttl) {
  const n = Number(cache.get(key) || 0);
  if (n >= limit) return false;
  cache.put(key, String(n + 1), ttl);
  return true;
}

function sheetFor_(tab) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(tab) || ss.insertSheet(tab);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/** Neutralise values that a spreadsheet would run as a formula (this also keeps +91 numbers as text). */
function cell_(s) {
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

/** Same rule as looksSensitive in src/lib/leads.ts. */
function looksSensitive_(text) {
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

function fail_(error) {
  return json_({ ok: false, error: error });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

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

// Header rows, in column order.
const TABS = {
  'Customer Leads': ['Timestamp', 'Name', 'Email', 'Phone', 'City', 'Vehicle type', 'Vehicle model', 'Connector', 'Requirements', 'Consent', 'Source', 'Status'],
  'Host Interest': ['Timestamp', 'Name', 'Email', 'Phone', 'City', 'Property type', 'Charger type', 'Availability', 'Expected price', 'Permission status', 'Consent', 'Source', 'Status'],
  'Contact Messages': ['Timestamp', 'Name', 'Email', 'Phone', 'Enquiry category', 'Message', 'Consent', 'Source', 'Status'],
  // Header rows only. No website form can write to these two tabs.
  'Charging Sessions': ['Session ID', 'Date', 'Driver reference', 'Host reference', 'City', 'Vehicle type', 'Connector', 'Start time', 'End time', 'Energy (kWh)', 'Status', 'Notes'],
  'Internal Pricing': ['Effective date', 'City', 'Charger type', 'Item', 'Amount (INR)', 'Unit', 'Approved by', 'Status', 'Notes'],
};

// Form id sent by the website -> tab, fields in column order (between Timestamp and Consent) and required fields.
// Keep the field names in sync with src/lib/leads.ts.
const FORMS = {
  'early-access': {
    tab: 'Customer Leads',
    fields: ['name', 'email', 'phone', 'city', 'vehicleType', 'vehicleModel', 'connector', 'requirements'],
    required: ['name', 'email', 'city', 'vehicleType'],
  },
  'host-interest': {
    tab: 'Host Interest',
    fields: ['name', 'email', 'phone', 'city', 'propertyType', 'chargerType', 'availability', 'expectedPrice', 'permissionStatus'],
    required: ['name', 'email', 'phone', 'city', 'propertyType', 'chargerType', 'availability', 'permissionStatus'],
  },
  contact: {
    tab: 'Contact Messages',
    fields: ['name', 'email', 'phone', 'category', 'message'],
    required: ['name', 'email', 'category', 'message'],
  },
};
const MAX = { name: 80, email: 120, phone: 20, expectedPrice: 12, requirements: 1000, message: 2500 };
const MAX_DEFAULT = 80; // every other field
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PRICE_RE = /^\d{1,3}(?:\.\d{1,2})?$/;
const PHONE_RE = /^(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$/;
const LIMITS = { perEmailHour: 5, globalTenMin: 40, globalDay: 600 };

/** Run once from the editor: creates every tab with its header row and asks for authorisation. */
function setup() {
  SpreadsheetApp.getActiveSpreadsheet().setSpreadsheetTimeZone('Asia/Kolkata');
  Object.keys(TABS).forEach(sheetFor_);
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    const body = parse_(e);
    if (!body) return fail_('Invalid request.');
    if (body.website) return fail_('Rejected.'); // honeypot: people never see this field
    const form = Object.prototype.hasOwnProperty.call(FORMS, body.form) ? FORMS[body.form] : null;
    if (!form) return fail_('Unknown form.');
    if (body.consent !== true) return fail_('Consent is required.');

    const data = {};
    for (const f of form.fields) {
      data[f] = String(body[f] == null ? '' : body[f]).trim();
      if (data[f].length > (MAX[f] || MAX_DEFAULT)) return fail_('This field is too long: ' + f + '.');
      if (looksSensitive_(data[f])) return fail_('Please remove any password, one-time code, access token or card number. We never need these.');
    }
    for (const f of form.required) if (!data[f]) return fail_('This field is required: ' + f + '.');
    if (!EMAIL_RE.test(data.email)) return fail_('Invalid email address.');
    if (data.phone && !PHONE_RE.test(data.phone)) return fail_('Invalid phone number.');
    if (data.expectedPrice && !PRICE_RE.test(data.expectedPrice)) return fail_('Invalid expected price.');
    const source = 'Website ' + (/^\/[\w\/-]{0,80}$/.test(String(body.source || '')) ? body.source : '');

    lock.waitLock(10000);
    locked = true;
    const cache = CacheService.getScriptCache();
    const id = String(body.submissionId || '').slice(0, 64);
    if (id && cache.get('sub:' + id)) return json_({ ok: true, duplicate: true }); // a retry of a saved submission

    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, data.email.toLowerCase());
    if (!bump_(cache, 'em:' + Utilities.base64EncodeWebSafe(digest), LIMITS.perEmailHour, 3600)) return fail_('Too many submissions for this email address. Please try again later.');
    if (!bump_(cache, 'g10:' + Math.floor(Date.now() / 600000), LIMITS.globalTenMin, 900)) return fail_('The form is busy. Please try again in a few minutes.');
    if (!bump_(cache, 'gday:' + new Date().toISOString().slice(0, 10), LIMITS.globalDay, 21600)) return fail_('The form is busy. Please try again tomorrow.');

    sheetFor_(form.tab).appendRow([new Date()].concat(form.fields.map((f) => cell_(f, data[f])), ['Yes', source.trim(), 'New']));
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

/** The tab with its header row. Stops if the header was changed, so a row never lands in the wrong columns. */
function sheetFor_(tab) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const headers = TABS[tab];
  const sheet = ss.getSheetByName(tab) || ss.insertSheet(tab);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  } else if (sheet.getRange(1, 1, 1, headers.length).getValues()[0].join('|') !== headers.join('|')) {
    throw new Error('The header row of "' + tab + '" does not match Code.gs.');
  }
  return sheet;
}

/** Reads a JSON body (sent by the website) or ordinary form data. Returns null when neither is valid. */
function parse_(e) {
  if (!e || !e.postData) return null;
  if (/^(?:application\/x-www-form-urlencoded|multipart\/form-data)/i.test(e.postData.type || '')) {
    const p = Object.assign({}, e.parameter);
    p.consent = /^(?:true|yes|on)$/i.test(p.consent || '');
    return p;
  }
  try {
    const body = JSON.parse(e.postData.contents);
    return body && typeof body === 'object' ? body : null;
  } catch (bad) {
    return null;
  }
}

/** Keep text as text: a leading apostrophe stops formulas, and stops phone numbers turning into numbers or dates. */
function cell_(field, s) {
  if (field === 'expectedPrice' && s) return Number(s);
  return /^[=+\-@\d]/.test(s) ? "'" + s : s;
}

/** Same rule as looksSensitive in src/lib/leads.ts. */
function looksSensitive_(text) {
  if (/\beyJ[\w-]{8,}\.[\w-]{8,}|\bbearer\s+[\w.~+\/-]{16,}/i.test(text)) return true;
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

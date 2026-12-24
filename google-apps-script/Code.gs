/**
 * NEARVOLT EV website forms -> Google Sheets (Google Apps Script web app).
 * Setup steps: google-apps-script/README.md
 *
 * - Forms only append rows and never return sheet data. Keep the spreadsheet itself private.
 * - "User Profiles" is different: a signed-in person can save and read their own row, and no other. The website sends a
 *   Firebase ID token, which is checked with Firebase on every request and never stored or logged. The user ID and email
 *   always come from Firebase, never from the request.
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
  'User Profiles': ['Timestamp', 'Firebase user ID', 'Name', 'Email', 'Phone number', 'City', 'Vehicle type', 'Vehicle model', 'Connector', 'Account role', 'Consent', 'Account status'],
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
// Profile fields sent by the website. Keep in sync with src/lib/profile.ts. Admin is never a role a person can choose.
const PROFILE_FIELDS = ['name', 'phone', 'city', 'vehicleType', 'vehicleModel', 'connector', 'role'];
const ROLES = ['Driver', 'Host', 'Driver and host'];
const MAX = { name: 80, email: 120, phone: 20, expectedPrice: 12, requirements: 1000, message: 2500 };
const MAX_DEFAULT = 80; // every other field
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PRICE_RE = /^\d{1,3}(?:\.\d{1,2})?$/;
const PHONE_RE = /^(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$/;
const LIMITS = { perEmailHour: 5, globalTenMin: 40, globalDay: 600, perUserHour: 60, lookupsTenMin: 300 };
const SIGN_IN_AGAIN = 'Your session could not be confirmed. Please sign in again.';

/** Run once from the editor: creates every tab with its header row and asks for authorisation. */
function setup() {
  // Google lets people untick single permissions. This asks again until all of them are granted.
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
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
    if (body.form === 'profile-get' || body.form === 'profile-save') return profile_(body, lock);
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
    if (locked || lock.hasLock()) lock.releaseLock();
  }
}

/** Saves or returns the profile row of the person the ID token belongs to. */
function profile_(body, lock) {
  const cache = CacheService.getScriptCache();
  const user = signedInUser_(body.idToken, cache);
  if (user.error) return fail_(user.error);
  if (!bump_(cache, 'uid:' + user.uid, LIMITS.perUserHour, 3600)) return fail_('Too many requests. Please try again later.');
  const save = body.form === 'profile-save';
  const data = {};
  if (save) {
    if (body.consent !== true) return fail_('Consent is required.');
    for (const f of PROFILE_FIELDS) {
      data[f] = String(body[f] == null ? '' : body[f]).trim();
      if (data[f].length > (MAX[f] || MAX_DEFAULT)) return fail_('This field is too long: ' + f + '.');
      if (looksSensitive_(data[f])) return fail_('Please remove any password, one-time code, access token or card number. We never need these.');
    }
    if (ROLES.indexOf(data.role) < 0) return fail_('Choose an account role.');
    const required = ['name', 'city'].concat(data.role === 'Host' ? [] : ['vehicleType'], data.role === 'Driver' ? [] : ['phone']);
    for (const f of required) if (!data[f]) return fail_('This field is required: ' + f + '.');
    if (data.phone && !PHONE_RE.test(data.phone)) return fail_('Invalid phone number.');
  }

  lock.waitLock(10000); // released by doPost
  const headers = TABS['User Profiles'];
  const sheet = sheetFor_('User Profiles');
  const count = sheet.getLastRow() - 1;
  const ids = count > 0 ? sheet.getRange(2, 2, count, 1).getValues().map((r) => text_(r[0])) : [];
  const at = ids.indexOf(user.uid);
  let row = at < 0 ? null : sheet.getRange(at + 2, 1, 1, headers.length).getValues()[0];
  if (save) {
    // The status is only ever set here or by hand in the sheet, never by the website.
    const status = (row && text_(row[11])) || 'Active';
    row = [new Date(), "'" + user.uid, cell_('name', data.name), cell_('email', user.email), cell_('phone', data.phone), cell_('city', data.city), cell_('vehicleType', data.vehicleType), cell_('vehicleModel', data.vehicleModel), cell_('connector', data.connector), data.role, 'Yes', status];
    if (at < 0) sheet.appendRow(row);
    else sheet.getRange(at + 2, 1, 1, headers.length).setValues([row]);
    SpreadsheetApp.flush();
  }
  if (!row) return json_({ ok: true, profile: null });
  const v = row.map(text_);
  return json_({ ok: true, profile: { name: v[2], phone: v[4], city: v[5], vehicleType: v[6], vehicleModel: v[7], connector: v[8], role: v[9], status: v[11] } });
}

/** Asks Firebase who the token belongs to. Returns { uid, email } or { error }. */
function signedInUser_(token, cache) {
  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('FIREBASE_WEB_API_KEY');
  const project = props.getProperty('FIREBASE_PROJECT_ID');
  if (!key || !project) return { error: 'Website profiles are not connected yet.' };
  // Cheap checks first, so junk never uses up the daily quota for outside requests. They prove nothing by themselves.
  const claims = claims_(token);
  if (!claims || claims.aud !== project || claims.iss !== 'https://securetoken.google.com/' + project || !(claims.exp * 1000 > Date.now())) return { error: SIGN_IN_AGAIN };
  if (!bump_(cache, 'lookup:' + Math.floor(Date.now() / 600000), LIMITS.lookupsTenMin, 900)) return { error: 'The profile service is busy. Please try again in a few minutes.' };
  const res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(key), {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ idToken: token }),
    muteHttpExceptions: true,
  });
  const reply = JSON.parse(res.getContentText() || '{}');
  if (res.getResponseCode() !== 200) {
    const reason = String((reply.error && reply.error.message) || res.getResponseCode());
    console.error('Firebase lookup: ' + reason);
    return { error: /TOKEN|USER/.test(reason) ? SIGN_IN_AGAIN : 'The profile service had a problem. Please try again later.' };
  }
  const user = (reply.users || [])[0];
  if (!user || user.disabled || user.localId !== claims.sub) return { error: SIGN_IN_AGAIN };
  if (user.email) return user.emailVerified ? { uid: user.localId, email: user.email } : { error: 'Please confirm your email address first.' };
  // Some Google accounts have no address of their own, only the one Google confirmed on their Google entry.
  const google = (user.providerUserInfo || []).find((p) => p.providerId === 'google.com' && p.email);
  return google ? { uid: user.localId, email: google.email } : { error: 'This account has no email address. Please sign in another way.' };
}

/** The unverified contents of a token, or null. */
function claims_(token) {
  try {
    const part = String(token).split('.')[1];
    if (String(token).length > 4096) return null;
    return JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(part + '==='.slice((part.length + 3) % 4))).getDataAsString());
  } catch (bad) {
    return null;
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

/** A cell as text, without the apostrophe that cell_ adds. */
function text_(v) {
  return String(v == null ? '' : v).replace(/^'/, '');
}

function fail_(error) {
  return json_({ ok: false, error: error });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

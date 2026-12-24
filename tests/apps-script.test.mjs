import test from 'node:test';
import assert from 'node:assert/strict';
import { loadScript } from './sheets-mock.mjs';

const HEADERS = {
  'Customer Leads': ['Timestamp', 'Name', 'Email', 'Phone', 'City', 'Vehicle type', 'Vehicle model', 'Connector', 'Requirements', 'Consent', 'Source', 'Status'],
  'Host Interest': ['Timestamp', 'Name', 'Email', 'Phone', 'City', 'Property type', 'Charger type', 'Availability', 'Expected price', 'Permission status', 'Consent', 'Source', 'Status'],
  'Contact Messages': ['Timestamp', 'Name', 'Email', 'Phone', 'Enquiry category', 'Message', 'Consent', 'Source', 'Status'],
};
const PROFILE_HEADER = ['Timestamp', 'Firebase user ID', 'Name', 'Email', 'Phone number', 'City', 'Vehicle type', 'Vehicle model', 'Connector', 'Account role', 'Consent', 'Account status'];
const driver = { form: 'early-access', submissionId: 'a1', name: 'Test Rider', email: 'rider@example.com', phone: '+91 98765 43210', city: 'Visakhapatnam', vehicleType: 'Electric car', vehicleModel: 'Test model', connector: 'Type 2 (AC)', requirements: 'Hello', consent: true, source: '/contact', website: '' };
const host = { form: 'host-interest', submissionId: 'h1', name: 'Test Host', email: 'host@example.com', phone: '9876543210', city: 'Visakhapatnam', propertyType: 'Independent house', chargerType: 'No charger yet', availability: 'Any time', expectedPrice: '9.50', permissionStatus: 'I own the property', consent: true, source: '/contact', website: '' };
const contact = { form: 'contact', submissionId: 'c1', name: 'Test', email: 'c@example.com', category: 'General Enquiry', message: 'A question', consent: true, source: '/contact', website: '' };

test('setup creates the six tabs with their headers, and can be run twice', () => {
  const s = loadScript();
  s.setup();
  s.setup();
  assert.deepEqual([...s.sheets.keys()], ['Customer Leads', 'Host Interest', 'Contact Messages', 'User Profiles', 'Charging Sessions', 'Internal Pricing']);
  for (const [tab, h] of Object.entries(HEADERS)) assert.deepEqual(s.sheets.get(tab).rows, [h]);
  for (const sh of s.sheets.values()) assert.equal(sh.rows.length, 1);
});

test('each form is written to its own tab, in column order', () => {
  const s = loadScript();
  s.setup();
  for (const b of [driver, host, contact]) assert.deepEqual(s.post(b), { ok: true });
  const row = (tab) => s.sheets.get(tab).rows[1];
  for (const tab of Object.keys(HEADERS)) {
    assert.equal(Object.prototype.toString.call(row(tab)[0]), '[object Date]');
    assert.equal(row(tab).length, HEADERS[tab].length);
  }
  assert.deepEqual(row('Customer Leads').slice(1), ['Test Rider', 'rider@example.com', "'+91 98765 43210", 'Visakhapatnam', 'Electric car', 'Test model', 'Type 2 (AC)', 'Hello', 'Yes', 'Website /contact', 'New']);
  assert.deepEqual(row('Host Interest').slice(1), ['Test Host', 'host@example.com', "'9876543210", 'Visakhapatnam', 'Independent house', 'No charger yet', 'Any time', 9.5, 'I own the property', 'Yes', 'Website /contact', 'New']);
  assert.deepEqual(row('Contact Messages').slice(1), ['Test', 'c@example.com', '', 'General Enquiry', 'A question', 'Yes', 'Website /contact', 'New']);
  assert.equal(s.sheets.get('Charging Sessions').rows.length, 1);
  assert.equal(s.sheets.get('Internal Pricing').rows.length, 1);
});

test('ordinary form data is accepted and validated too', () => {
  const s = loadScript();
  assert.deepEqual(s.postForm({ ...contact, consent: 'on' }), { ok: true });
  assert.equal(s.postForm({ ...contact, submissionId: 'c2', consent: '' }).ok, false);
});

test('a changed header row stops the write instead of misplacing data', () => {
  const s = loadScript();
  s.setup();
  s.sheets.get('Contact Messages').rows[0][4] = 'Renamed';
  assert.equal(s.post(contact).ok, false);
  assert.equal(s.sheets.get('Contact Messages').rows.length, 1);
});

test('invalid requests are rejected and write nothing', () => {
  const s = loadScript();
  const bad = [undefined, 'not json', 'null', '[]', { ...driver, form: 'nope' }, { ...driver, form: 'constructor' }, { ...driver, consent: false }, { ...driver, consent: 'true' }, { ...driver, website: 'spam' }, { ...driver, name: ' ' }, { ...driver, email: 'nope' }, { ...driver, phone: '12345' }, { ...driver, city: '' }, { ...host, phone: '' }, { ...contact, message: '' }, { ...contact, message: 'x'.repeat(2501) }, { ...host, expectedPrice: 'ten' }, { ...host, permissionStatus: '' }, { ...driver, form: 'Internal Pricing' }];
  for (const b of bad) {
    const r = s.post(b);
    assert.equal(r.ok, false, JSON.stringify(b)?.slice(0, 80));
    assert.ok(r.error);
  }
  assert.equal(s.sheets.size, 0);
});

test('passwords, one-time codes and card numbers are rejected; ordinary text is not', () => {
  const s = loadScript();
  for (const m of ['my password: hunter2', 'password is abc123', 'OTP 482913', 'otp is 4821', 'cvv: 123', 'card 4111 1111 1111 1111', 'Bearer abcdefghij0123456789', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.x']) assert.equal(s.post({ ...contact, message: m }).ok, false, m);
  ['The OTP is not arriving', 'my password is not accepted', 'PIN: 530016, call 98765 43210'].forEach((m, i) => assert.equal(s.post({ ...contact, submissionId: `t${i}`, message: m }).ok, true, m));
});

test('unknown fields are ignored', () => {
  const s = loadScript();
  s.post({ ...driver, password: 'x', token: 'y', address: 'z' });
  assert.equal(s.sheets.get('Customer Leads').rows[1].length, HEADERS['Customer Leads'].length);
});

test('a retry with the same submission id is recorded once', () => {
  const s = loadScript();
  assert.deepEqual(s.post(driver), { ok: true });
  assert.deepEqual(s.post(driver), { ok: true, duplicate: true });
  assert.equal(s.sheets.get('Customer Leads').rows.length, 2);
});

test('formulas are neutralised', () => {
  const s = loadScript();
  s.post({ ...contact, name: '=IMPORTXML("x")', message: '@SUM(1)' });
  const row = s.sheets.get('Contact Messages').rows[1];
  assert.ok(row[1].startsWith("'=") && row[5].startsWith("'@"));
});

test('one email address is limited to five submissions an hour', () => {
  const s = loadScript();
  const r = Array.from({ length: 6 }, (_, i) => s.post({ ...contact, submissionId: `r${i}` }).ok);
  assert.deepEqual(r, [true, true, true, true, true, false]);
});

test('a sheet failure is reported as an error and releases the lock', () => {
  const s = loadScript();
  s.ss.insertSheet = () => {
    throw new Error('secret detail');
  };
  const r = s.post(driver);
  assert.equal(r.ok, false);
  assert.ok(!r.error.includes('secret'));
  assert.equal(s.isLocked(), false);
});

test('GET returns a health message and no data', () => {
  assert.deepEqual(loadScript().health(), { ok: true, service: 'NEARVOLT EV website forms' });
});

// ---------- User Profiles ----------
const PROJECT = 'demo-project';
const props = { FIREBASE_WEB_API_KEY: 'test-key', FIREBASE_PROJECT_ID: PROJECT };
const token = (uid, over = {}) => `h.${Buffer.from(JSON.stringify({ sub: uid, aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, exp: Date.now() / 1000 + 3600, ...over })).toString('base64url')}.s`;
const people = {
  u1: { localId: 'u1', email: 'one@example.com', emailVerified: true },
  12345: { localId: '12345', email: 'two@example.com', emailVerified: true },
  unverified: { localId: 'unverified', email: 'x@example.com', emailVerified: false },
  off: { localId: 'off', email: 'off@example.com', emailVerified: true, disabled: true },
  google: { localId: 'google', providerUserInfo: [{ providerId: 'google.com', email: 'g@example.com' }] },
  googleUnverified: { localId: 'googleUnverified', email: 'y@example.com', emailVerified: false, providerUserInfo: [{ providerId: 'google.com', email: 'g@example.com' }] },
  noEmail: { localId: 'noEmail', providerUserInfo: [{ providerId: 'password', email: 'p@example.com' }, { providerId: 'google.com' }] },
};
/** Stands in for Firebase: only tokens it "issued" are accepted. */
const issued = new Map(Object.keys(people).map((u) => [token(u), people[u]]));
const firebase = (t) => (issued.has(t) ? { status: 200, body: { users: [issued.get(t)] } } : { status: 400, body: { error: { message: 'INVALID_ID_TOKEN' } } });
const load = () => loadScript({ props, firebase });
const tokens = Object.fromEntries([...issued].map(([t, u]) => [u.localId, t]));
const profile = (uid, over = {}) => ({ form: 'profile-save', idToken: tokens[uid], name: 'Test Rider', phone: '+91 98765 43210', city: 'Visakhapatnam', vehicleType: 'Electric car', vehicleModel: 'Test model', connector: 'Type 2 (AC)', role: 'Driver', consent: true, ...over });
const get = (uid) => ({ form: 'profile-get', idToken: tokens[uid] });

test('profile: saved in column order, with the user ID and email taken from Firebase', () => {
  const s = load();
  const r = s.post(profile('u1', { uid: 'u2', email: 'attacker@example.com', status: 'Admin', localId: 'u2' }));
  assert.equal(r.ok, true);
  const rows = s.sheets.get('User Profiles').rows;
  assert.deepEqual(rows[0], PROFILE_HEADER);
  assert.deepEqual(rows[1].slice(1), ["'u1", 'Test Rider', 'one@example.com', "'+91 98765 43210", 'Visakhapatnam', 'Electric car', 'Test model', 'Type 2 (AC)', 'Driver', 'Yes', 'Active']);
  assert.ok(!JSON.stringify(rows).includes(tokens.u1));
  assert.equal(s.isLocked(), false);
});

test('profile: saving again updates the same row and keeps a status set in the sheet', () => {
  const s = load();
  s.post(profile('u1'));
  s.post(profile('12345', { name: 'Second' }));
  s.sheets.get('User Profiles').rows[1][11] = 'On hold';
  const r = s.post(profile('u1', { name: 'New Name', role: 'Driver and host' }));
  assert.equal(r.profile.status, 'On hold');
  const rows = s.sheets.get('User Profiles').rows;
  assert.equal(rows.length, 3);
  assert.equal(rows[1][2], 'New Name');
  assert.equal(rows[2][2], 'Second');
});

test('profile: a person reads their own row only', () => {
  const s = load();
  assert.deepEqual(s.post(get('u1')), { ok: true, profile: null });
  s.post(profile('u1', { name: 'First' }));
  s.post(profile('12345', { name: 'Second' }));
  assert.deepEqual(s.post({ ...get('12345'), uid: 'u1' }).profile, { name: 'Second', phone: '+91 98765 43210', city: 'Visakhapatnam', vehicleType: 'Electric car', vehicleModel: 'Test model', connector: 'Type 2 (AC)', role: 'Driver', status: 'Active' });
});

test('profile: missing, forged, foreign, expired, unconfirmed and disabled accounts are refused', () => {
  const s = load();
  const bad = [undefined, '', 'abc', 'a.b.c', token('u1', { extra: 1 }), token('u1', { aud: 'other' }), token('u1', { iss: 'https://example.com' }), token('u1', { exp: 1 }), 'x'.repeat(5000), tokens.unverified, tokens.off];
  for (const idToken of bad) for (const form of ['profile-save', 'profile-get']) assert.equal(s.post({ ...profile('u1'), form, idToken }).ok, false, String(idToken).slice(0, 40));
  assert.equal(s.sheets.size, 0);
  assert.equal(s.lookups.length, 6); // only well-formed tokens reach Firebase: forged, unconfirmed and disabled
});

test('profile: a Google account with no address of its own uses the one Google confirmed', () => {
  const s = load();
  assert.equal(s.post(profile('google', { email: 'attacker@example.com' })).ok, true);
  assert.equal(s.sheets.get('User Profiles').rows[1][3], 'g@example.com');
  for (const uid of ['googleUnverified', 'noEmail']) assert.equal(s.post(profile(uid)).ok, false, uid);
  assert.equal(s.sheets.get('User Profiles').rows.length, 2);
});

test('profile: roles, required fields, consent and private data are checked', () => {
  const s = load();
  for (const over of [{ role: 'Admin' }, { role: '' }, { consent: false }, { name: '' }, { city: '' }, { vehicleType: '' }, { role: 'Host', phone: '' }, { phone: '123' }, { name: 'password: hunter2' }, { name: 'x'.repeat(81) }, { website: 'spam' }]) assert.equal(s.post(profile('u1', over)).ok, false, JSON.stringify(over).slice(0, 60));
  assert.equal(s.sheets.size, 0);
  assert.equal(s.post(profile('u1', { role: 'Host', vehicleType: '', name: '=1+1' })).ok, true);
  assert.equal(s.sheets.get('User Profiles').rows[1][2], "'=1+1");
});

test('profile: without the script properties nothing is looked up or saved; the forms still work', () => {
  const s = loadScript({ firebase });
  assert.match(s.post(profile('u1')).error, /not connected/);
  assert.equal(s.lookups.length, 0);
  assert.equal(s.post(contact).ok, true);
});

test('profile: a Firebase outage is reported without details', () => {
  const s = loadScript({ props, firebase: () => ({ status: 503, body: { error: { message: 'backend secret' } } }) });
  const r = s.post(profile('u1'));
  assert.equal(r.ok, false);
  assert.ok(!/secret|session/.test(r.error));
});

test('profile: one account is limited to 60 requests an hour', () => {
  const s = load();
  for (let i = 0; i < 60; i++) assert.equal(s.post(get('u1')).ok, true);
  assert.equal(s.post(get('u1')).ok, false);
  assert.equal(s.post(get('12345')).ok, true);
});

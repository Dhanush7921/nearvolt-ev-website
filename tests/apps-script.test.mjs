import test from 'node:test';
import assert from 'node:assert/strict';
import { loadScript } from './sheets-mock.mjs';

const HEADERS = {
  'Customer Leads': ['Timestamp', 'Name', 'Email', 'Phone', 'City', 'Vehicle type', 'Vehicle model', 'Connector', 'Requirements', 'Consent', 'Source', 'Status'],
  'Host Interest': ['Timestamp', 'Name', 'Email', 'Phone', 'City', 'Property type', 'Charger type', 'Availability', 'Expected price', 'Permission status', 'Consent', 'Source', 'Status'],
  'Contact Messages': ['Timestamp', 'Name', 'Email', 'Phone', 'Enquiry category', 'Message', 'Consent', 'Source', 'Status'],
};
const driver = { form: 'early-access', submissionId: 'a1', name: 'Test Rider', email: 'rider@example.com', phone: '+91 98765 43210', city: 'Visakhapatnam', vehicleType: 'Electric car', vehicleModel: 'Test model', connector: 'Type 2 (AC)', requirements: 'Hello', consent: true, source: '/contact', website: '' };
const host = { form: 'host-interest', submissionId: 'h1', name: 'Test Host', email: 'host@example.com', phone: '9876543210', city: 'Visakhapatnam', propertyType: 'Independent house', chargerType: 'No charger yet', availability: 'Any time', expectedPrice: '9.50', permissionStatus: 'I own the property', consent: true, source: '/contact', website: '' };
const contact = { form: 'contact', submissionId: 'c1', name: 'Test', email: 'c@example.com', category: 'General Enquiry', message: 'A question', consent: true, source: '/contact', website: '' };

test('setup creates the five tabs with their headers, and can be run twice', () => {
  const s = loadScript();
  s.setup();
  s.setup();
  assert.deepEqual([...s.sheets.keys()], ['Customer Leads', 'Host Interest', 'Contact Messages', 'Charging Sessions', 'Internal Pricing']);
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

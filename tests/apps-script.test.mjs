import test from 'node:test';
import assert from 'node:assert/strict';
import { loadScript } from './sheets-mock.mjs';

const HEADERS = ['Timestamp', 'Name', 'Email', 'Phone', 'City', 'Vehicle type/model', 'Connector', 'Message', 'Consent', 'Status'];
const driver = { form: 'early-access', submissionId: 'a1', name: 'Test Rider', email: 'rider@example.com', phone: '+91 98765 43210', city: 'Visakhapatnam', vehicle: 'Electric car - Test model', connector: 'Type 2 (AC)', message: 'Hello', consent: true, website: '' };
const host = { ...driver, form: 'host-interest', submissionId: 'h1', message: 'Type of place: Independent house' };
const contact = { form: 'contact', submissionId: 'c1', name: 'Test', email: 'c@example.com', message: 'A question', consent: true, website: '' };

test('setup creates the three tabs with the ten headers', () => {
  const s = loadScript();
  s.setup();
  assert.deepEqual([...s.sheets.keys()], ['Customer Leads', 'Host Interest', 'Contact Messages']);
  for (const sh of s.sheets.values()) assert.deepEqual(sh.rows, [HEADERS]);
});

test('each form is written to its own tab, in column order', () => {
  const s = loadScript();
  for (const b of [driver, host, contact]) assert.deepEqual(s.post(b), { ok: true });
  const row = s.sheets.get('Customer Leads').rows[1];
  assert.ok(Object.prototype.toString.call(row[0]) === '[object Date]');
  assert.deepEqual(row.slice(1), ['Test Rider', 'rider@example.com', "'+91 98765 43210", 'Visakhapatnam', 'Electric car - Test model', 'Type 2 (AC)', 'Hello', 'Yes', 'New']);
  assert.equal(s.sheets.get('Host Interest').rows.length, 2);
  assert.equal(s.sheets.get('Contact Messages').rows.length, 2);
});

test('invalid requests are rejected and write nothing', () => {
  const s = loadScript();
  const bad = [undefined, 'not json', 'null', '[]', { ...driver, form: 'nope' }, { ...driver, form: 'constructor' }, { ...driver, consent: false }, { ...driver, consent: 'true' }, { ...driver, website: 'spam' }, { ...driver, name: ' ' }, { ...driver, email: 'nope' }, { ...driver, phone: '12345' }, { ...driver, city: '' }, { ...host, phone: '' }, { ...contact, message: '' }, { ...driver, message: 'x'.repeat(3001) }];
  for (const b of bad) {
    const r = s.post(b);
    assert.equal(r.ok, false, JSON.stringify(b)?.slice(0, 80));
    assert.ok(r.error);
  }
  assert.equal(s.sheets.size, 0);
});

test('passwords, one-time codes and card numbers are rejected; ordinary text is not', () => {
  const s = loadScript();
  for (const m of ['my password: hunter2', 'password is abc123', 'OTP 482913', 'otp is 4821', 'cvv: 123', 'card 4111 1111 1111 1111']) assert.equal(s.post({ ...contact, message: m }).ok, false, m);
  ['The OTP is not arriving', 'my password is not accepted', 'PIN: 530016, call 98765 43210'].forEach((m, i) => assert.equal(s.post({ ...contact, submissionId: `t${i}`, message: m }).ok, true, m));
});

test('unknown fields are ignored', () => {
  const s = loadScript();
  s.post({ ...driver, password: 'x', token: 'y' });
  assert.equal(s.sheets.get('Customer Leads').rows[1].length, HEADERS.length);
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
  assert.ok(row[1].startsWith("'=") && row[7].startsWith("'@"));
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

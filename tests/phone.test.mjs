import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const code = transformSync(fs.readFileSync(new URL('../src/lib/phone.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'esm' }).code;
const { readPhone, DEFAULT_COUNTRY_CODE } = await import(`data:text/javascript,${encodeURIComponent(code)}`);
const IN = `6${'0'.repeat(9)}`; // only checks the format; nothing in this file contacts Firebase

test('Mobile number: +91 is the default', () => assert.equal(DEFAULT_COUNTRY_CODE, '+91'));

for (const [cc, nr, want] of [
  ['+91', IN, `+91${IN}`],
  ['91', `${IN.slice(0, 5)} ${IN.slice(5)}`, `+91${IN}`],
  ['+91', `0${IN}`, `+91${IN}`],
  ['+91', `+91 ${IN}`, `+91${IN}`],
  ['+91', '+1 (650) 555-0101', '+16505550101'],
  ['+1', '650.555‑0101', '+16505550101'],
])
  test(`Mobile number: ${cc} ${nr} is accepted`, () => assert.deepEqual(readPhone(cc, nr), { ok: true, e164: want }));

for (const [cc, nr, field] of [
  ['+91', '', 'number'],
  ['+91', '12345', 'number'],
  ['+91', '5555555555', 'number'],
  ['+91', `${IN}9`, 'number'],
  ['+91', `+91${IN}9`, 'number'],
  ['', '6505550101', 'code'],
  ['+0', '6505550101', 'code'],
  ['+1234', '6505550101', 'code'],
  ['abc', '6505550101', 'code'],
  ['+1', '650-CALL-ME', 'number'],
  ['+1', '123', 'number'],
  ['+1', '1'.repeat(20), 'number'],
  ['+1', '<script>', 'number'],
])
  test(`Mobile number: "${cc}" "${nr}" is refused`, () => {
    const r = readPhone(cc, nr);
    assert.equal(r.ok, false);
    assert.equal(r.field, field);
  });

test('reCAPTCHA cannot be switched off, and no phone number is built in', () => {
  const root = new URL('../src/', import.meta.url);
  for (const f of fs.readdirSync(root, { recursive: true }).filter((n) => /\.tsx?$/.test(n))) {
    const text = fs.readFileSync(new URL(f, root), 'utf8');
    assert.doesNotMatch(text, /appVerificationDisabledForTesting(?! = false;)/, f);
    assert.doesNotMatch(text, /\+\d{1,3}[ -]?\d{8,}/, f);
  }
});

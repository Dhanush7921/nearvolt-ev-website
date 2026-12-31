// The published files must not contain internal notes, unfinished markers or review comments.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = 'dist-test/public-text';
const read = (f) => fs.readFileSync(path.join(root, out, f), 'utf8');
const BANNED = [
  /to be added/i, /square brackets/i, /legal counsel/i, /pending review/i, /preview only/i, /nothing you (?:type|enter)/i, /disabled preview/i,
  /not connected yet/i, /has not been set up/i, /configuration warning/i, /test mode/i, /internal business/i, /lorem ipsum/i, /development note/i,
  /\bTODO\b/, /\bFIXME\b/,
];

const files = () => {
  const r = spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: root, env: { ...process.env, OUT_DIR: out, REQUIRE_PRODUCTION_CONFIG: '' }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  return fs.readdirSync(path.join(root, out), { recursive: true }).map(String).filter((f) => /\.(?:html|js|css|txt|json|svg|xml)$/.test(f));
};

test('No internal note or unfinished marker is in the built files', () => {
  const list = files();
  assert.ok(list.length > 15);
  const found = list.flatMap((f) => BANNED.filter((b) => b.test(read(f))).map((b) => `${f}: ${b}`));
  assert.deepEqual(found, []);
});

test('Static legal pages have no bracketed markers and keep their headings', () => {
  for (const f of ['privacy.html', 'terms.html', 'delete-account.html']) assert.doesNotMatch(read(f).replace(/<[^>]+>/g, ' '), /\[[^\]]*\]|\b(?:draft|placeholder|temporary)\b/i, f);
  const has = (f, list) => list.forEach((h) => assert.ok(read(f).includes(`>${h}</h`), `${f}: ${h}`));
  has('privacy.html', ['Who we are', 'What the website forms collect', 'Website accounts and profiles', 'Why we collect it', 'Consent', 'Where it is stored', 'Who can see it', 'What we never store in the sheet', 'How long we keep it', 'Location check and browser storage', 'Your choices and rights', 'Children', 'Security', 'Changes', 'Contact']);
  has('terms.html', ['The service', 'Emergencies', 'This website', 'No guarantee of availability', 'Pricing', 'Payments', 'Drivers', 'Hosts', 'Acceptable use', 'Disputes and safety reports', 'Liability', 'Account deletion', 'Changes', 'Operator']);
  has('delete-account.html', ['What is deleted', 'What may be kept', 'Send a deletion request']);
});

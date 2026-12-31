// The production build for the custom domain: files load from the root, and the domain is written in one place.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const DOMAIN = 'nearvoltev.com';
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'nv-domain-'));
execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: root, env: { ...process.env, BASE_PATH: '/', OUT_DIR: path.relative(root, dist) }, stdio: 'ignore' });
test.after(() => fs.rmSync(dist, { recursive: true, force: true }));

const files = fs.readdirSync(dist, { recursive: true }).map(String);
const html = files.filter((f) => f.endsWith('.html'));
const read = (f) => fs.readFileSync(path.join(dist, f), 'utf8');

test('the build output has exactly one CNAME file, with only the domain', () => {
  assert.deepEqual(files.filter((f) => path.basename(f) === 'CNAME'), ['CNAME']);
  assert.equal(read('CNAME'), `${DOMAIN}\n`);
});

test('no file points at the old GitHub Pages address', () => {
  for (const f of files.filter((n) => /\.(html|js|css|svg|json)$/.test(n))) assert.doesNotMatch(read(f), /\/nearvolt-ev-website\/|dhanush7921\.github\.io/i, f);
});

test('every local file named in a page exists', () => {
  assert.ok(html.length >= 15);
  for (const f of html) {
    for (const [, ref] of read(f).matchAll(/<(?:script|link|img)[^>]*?(?:src|href)="([^"]+)"/g)) {
      if (/^https:/.test(ref)) continue;
      const file = new URL(ref, `https://${DOMAIN}/${f}`).pathname;
      assert.ok(fs.existsSync(path.join(dist, file)), `${f}: ${ref}`);
    }
    assert.doesNotMatch(read(f), /(?:src|href|content)="http:/, `${f}: mixed content`);
  }
});

test('each page names its own https address as canonical; the not-found page names none', () => {
  for (const f of html) {
    const links = [...read(f).matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((m) => m[1]);
    const own = `https://${DOMAIN}/${f.split(path.sep).join('/').replace(/(^|\/)index\.html$/, '$1')}`;
    assert.deepEqual(links, f === '404.html' ? [] : [own], f);
  }
});

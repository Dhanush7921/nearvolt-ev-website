import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PREFIX = 'AI' + 'za'; // split, so this file does not contain what it looks for
const build = (extra) => {
  const env = { ...process.env, OUT_DIR: 'dist-test/key', VITE_FIREBASE_API_KEY: '', ...extra };
  delete env.ALLOW_MISSING_FIREBASE_KEY;
  return spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: root, env, encoding: 'utf8' });
};

test('No Google API key is written in a tracked file', () => {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter((f) => f && fs.existsSync(path.join(root, f)));
  assert.ok(files.length > 50);
  assert.deepEqual(files.filter((f) => fs.readFileSync(path.join(root, f)).includes(PREFIX)), []);
});

test('The deploy workflow takes the key from the repository secret, without a fallback', () => {
  const lines = fs.readFileSync(path.join(root, '.github/workflows/deploy.yml'), 'utf8').split('\n').filter((l) => /^\s*VITE_FIREBASE_API_KEY:/.test(l));
  assert.deepEqual(lines.map((l) => l.trim()), ['VITE_FIREBASE_API_KEY: ${{ secrets.VITE_FIREBASE_API_KEY }}']);
});

test('The build stops with a clear error when the key is missing', () => {
  for (const value of ['', '   ', 'PLACEHOLDER_FIREBASE_WEB_API_KEY']) {
    const r = build({ VITE_FIREBASE_API_KEY: value });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /VITE_FIREBASE_API_KEY is missing/);
  }
  assert.match(build({ GITHUB_ACTIONS: 'true' }).stderr, /^::error title=Firebase key missing::/);
});

test('The build works when the key is supplied, and does not print it', () => {
  const key = 'test-key-for-the-build-only';
  const r = build({ VITE_FIREBASE_API_KEY: key });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!(r.stdout + r.stderr).includes(key));
});

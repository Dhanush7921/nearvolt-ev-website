import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { buildSync } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
// Made-up values, only to test the build.
const FAKE = {
  VITE_FIREBASE_API_KEY: 'fake-key-for-tests',
  VITE_FIREBASE_AUTH_DOMAIN: 'fake-domain.example',
  VITE_FIREBASE_PROJECT_ID: 'fake-project-for-tests',
  VITE_FIREBASE_APP_ID: 'fake-app-for-tests',
  GOOGLE_SHEETS_WEB_APP_URL: 'https://script.google.com/macros/s/FAKE_FOR_TESTS/exec',
};
const NAMES = Object.keys(FAKE);
const placeholders = Object.fromEntries(read('.env.example').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => l.split(/=(.*)/).slice(0, 2)));
const out = 'dist-test/config';
const build = (extra) => {
  const env = { ...process.env, ...placeholders, OUT_DIR: out, GITHUB_ACTIONS: '', REQUIRE_PRODUCTION_CONFIG: '', ...extra };
  const r = spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: root, env, encoding: 'utf8' });
  return { status: r.status, log: r.stdout + r.stderr };
};
const bundle = () => fs.readdirSync(path.join(root, out, 'assets')).filter((f) => f.endsWith('.js')).map((f) => read(`${out}/assets/${f}`)).join('\n');

test('No configuration value is written in a tracked file', () => {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter((f) => f && fs.existsSync(path.join(root, f)));
  assert.ok(files.length > 50);
  // Google API key, Firebase web app ID, Firebase auth domain, Apps Script deployment, private key, service-account file. Built from parts, so this file does not match.
  const real = new RegExp(['AI' + 'za', '1:\\d{9,}:' + 'web:', '[a-z0-9-]+\\.firebaseapp' + '\\.com', 'AK' + 'fycb', 'BEGIN [A-Z ]*PRIVATE' + ' KEY', '"type": *"service_' + 'account"'].join('|'));
  assert.deepEqual(files.filter((f) => real.test(fs.readFileSync(path.join(root, f), 'latin1'))), []);
});

test('The publishing workflow only refers to names, without fallbacks, and requires them', () => {
  const yml = read('.github/workflows/deploy.yml');
  for (const n of [...NAMES, 'VITE_CONTACT_EMAIL']) assert.match(yml, new RegExp(`^ +${n}: \\$\\{\\{ secrets\\.${n} \\}\\}`, 'm'));
  assert.match(yml, /^ +VITE_PLAY_STORE_LIVE: \$\{\{ vars\.VITE_PLAY_STORE_LIVE \}\}$/m);
  assert.match(yml, /^ +VITE_ENABLE_PHONE_AUTH: \$\{\{ vars\.VITE_ENABLE_PHONE_AUTH \}\}$/m);
  assert.match(yml, /^ +BASE_PATH: \/$/m);
  assert.match(yml, /^ +REQUIRE_PRODUCTION_CONFIG: '1'$/m);
  assert.ok(!yml.includes('||'));
});

test('Placeholders: the build works, with sign-in and forms off, and names what is not set', () => {
  const r = build({});
  assert.equal(r.status, 0, r.log);
  assert.match(r.log, /Switched off in this build: sign-in and forms\./);
  for (const n of NAMES) assert.ok(r.log.includes(n), n);
  assert.ok(!/PLACEHOLDER_/.test(r.log + bundle()));
  assert.match(read(`${out}/nv-config.js`), /"sheetsUrl":""/);
});

test('Phone sign-in: off by default, on only for exactly "true"', () => {
  assert.equal(placeholders.VITE_ENABLE_PHONE_AUTH, 'false');
  const src = buildSync({ entryPoints: [path.join(root, 'src/config/firebase.ts')], bundle: true, write: false, format: 'esm', define: { 'import.meta.env': 'globalThis.__env' } }).outputFiles[0].text;
  const load = async (env) => {
    globalThis.__env = env;
    return (await import(`data:text/javascript,${encodeURIComponent(`${src}\n// ${JSON.stringify(env)}`)}`)).phoneAuthEnabled;
  };
  return (async () => {
    for (const v of [undefined, '', 'false', '0', '1', 'TRUE', 'yes', 'PLACEHOLDER']) assert.equal(await load({ ...FAKE, VITE_ENABLE_PHONE_AUTH: v }), false, String(v));
    assert.equal(await load({ ...FAKE, VITE_ENABLE_PHONE_AUTH: 'true' }), true);
    assert.equal(await load({ VITE_ENABLE_PHONE_AUTH: 'true' }), false, 'without the Firebase values');
  })();
});

test('Publishing: stops and names each missing value, and keeps the previous build', () => {
  const all = build({ REQUIRE_PRODUCTION_CONFIG: '1' });
  assert.equal(all.status, 1);
  for (const n of NAMES) assert.ok(all.log.includes(n), n);
  for (const n of NAMES)
    for (const bad of ['', 'PLACEHOLDER_X']) {
      const r = build({ ...FAKE, REQUIRE_PRODUCTION_CONFIG: '1', GITHUB_ACTIONS: 'true', [n]: bad });
      assert.equal(r.status, 1, n);
      assert.match(r.log, new RegExp(`^::error title=Website configuration missing::.*not valid: ${n}\\. `, 'm'));
    }
  assert.equal(build({ ...FAKE, REQUIRE_PRODUCTION_CONFIG: '1', GOOGLE_SHEETS_WEB_APP_URL: 'https://example.com/exec' }).status, 1);
  assert.ok(fs.existsSync(path.join(root, out, 'index.html')));
});

test('Publishing: works when every value is supplied, and prints none of them', () => {
  const r = build({ ...FAKE, REQUIRE_PRODUCTION_CONFIG: '1', VITE_CONTACT_EMAIL: 'fake@example.com', BASE_PATH: '/fake-base/' });
  assert.equal(r.status, 0, r.log);
  for (const v of [...Object.values(FAKE), 'fake@example.com', 'fake-base']) assert.ok(!r.log.includes(v), 'a value was printed');
  assert.ok(bundle().includes(FAKE.VITE_FIREBASE_API_KEY) && read(`${out}/nv-config.js`).includes('FAKE_FOR_TESTS'));
});

// V1.5 admin control centre release guards (no emulators needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyPublic, assertNoDemoArtifacts, DEMO_MARKERS } from '../../scripts/build.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('demo authentication and synthetic data never ship in the production web build', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'nv-dist-'));
  copyPublic(out);   // throws if any demo marker is present
  assert.ok(fs.existsSync(path.join(out, 'admin', 'admin.js')));
  assert.ok(!fs.existsSync(path.join(out, 'admin-demo')) && !fs.existsSync(path.join(out, 'demo')));
  // The guard itself works.
  const bad = fs.mkdtempSync(path.join(os.tmpdir(), 'nv-bad-')); fs.writeFileSync(path.join(bad, 'x.js'), `// ${DEMO_MARKERS[0]}`);
  assert.throws(() => assertNoDemoArtifacts(bad), /demo artifact/);
});

test('production admin entry keeps App Check, mandatory TOTP and has no demo path', () => {
  const prod = read('web/static/admin/admin.js');
  for (const must of ['initializeAppCheck', 'X-Firebase-AppCheck', "sign_in_second_factor !== \"totp\"", 'claims.admin !== true', 'TotpMultiFactorGenerator.FACTOR_ID']) assert.ok(prod.includes(must), must);
  for (const never of ['demo', 'DEMO_', 'synthetic']) assert.ok(!prod.includes(never), never);
  const views = read('web/static/admin/admin-views.js');
  assert.ok(!/signIn|getAuth|password/i.test(views.replace(/signIn\w*View/g, '')), 'views must not handle authentication');
  assert.ok(!/\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML/.test(views + prod), 'no HTML injection sinks');
});

test('demo server is loopback-only and refuses production', () => {
  const s = read('admin-demo/serve.mjs');
  assert.ok(s.includes("const HOST = '127.0.0.1'") && s.includes("process.env.NODE_ENV === 'production'"));
});

test('admin catalogue/knowledge data is identical to the app assets', () => {
  for (const [a, b] of [['web/static/admin/data/vehicles.json', 'android/app/src/main/assets/catalogue/vehicles.json'],
    ['web/static/admin/data/knowledge.json', 'android/app/src/main/assets/volt/knowledge.json'], ['web/static/admin/data/sources.json', 'android/app/src/main/assets/volt/sources.json']]) {
    assert.equal(read(a), read(b), `${a} drifted from ${b}`);
  }
});

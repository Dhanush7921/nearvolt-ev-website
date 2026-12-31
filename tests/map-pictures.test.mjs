import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('The focus area ring uses the centre, size and zoom the pictures were made with', () => {
  const [, lat, lng] = read('src/config/site.ts').match(/center: \{ lat: ([\d.]+), lng: ([\d.]+) \}/);
  const view = read('src/components/FocusMap.tsx');
  for (const k of ['wide', 'phone']) {
    const m = read('scripts/assets/build_maps.mjs').match(new RegExp(`'focus-${k}': \\{ center: \\[([\\d.]+), ([\\d.]+)\\], zoom: ([\\d.]+), w: (\\d+), h: (\\d+)`));
    assert.deepEqual([m[2], m[1]], [lat, lng]);
    assert.ok(view.includes(`${k}: { w: ${m[4]}, h: ${m[5]}, zoom: ${m[3]} }`), k);
  }
});

test('Every map has its OpenStreetMap credit, and no map key or map service is used', () => {
  for (const f of ['src/pages/Dashboard.tsx', 'src/sections/home/AppPreview.tsx', 'src/sections/home/Cinema.tsx']) assert.match(read(f), /<MapCredit \/>/, f);
  assert.match(read('src/components/MapCredit.tsx'), /OpenStreetMap contributors/);
  for (const f of ['src/components/FocusMap.tsx', 'src/three/cityMap.ts']) assert.doesNotMatch(read(f), /https?:\/\//, f);
});

test('Map files stay small', () => {
  const dir = path.join(root, 'src/assets/maps');
  for (const f of fs.readdirSync(dir)) assert.ok(fs.statSync(path.join(dir, f)).size < (f.startsWith('city') ? 160_000 : 70_000), f);
});

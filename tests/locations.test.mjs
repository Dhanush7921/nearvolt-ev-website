import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { test } from 'node:test';
import { buildSync } from 'esbuild';

const root = new URL('../', import.meta.url).pathname;
const bundle = (contents) => buildSync({ stdin: { contents, resolveDir: root, loader: 'ts' }, bundle: true, write: false, format: 'esm' }).outputFiles[0].text;
const { LOCATIONS, PLANNED_AREAS, searchAreas, areaMapsUrl } = await import(
  `data:text/javascript,${encodeURIComponent(bundle("export * from './src/config/locations'; export * from './src/lib/locations';"))}`
);

// The list Deva asked for on 25 Dec 2026, in that order.
const ASKED = ['MVP Colony', 'Siripuram', 'Dwaraka Nagar', 'Seethammadhara', 'Akkayyapalem', 'Madhurawada', 'Rushikonda', 'Yendada', 'Gajuwaka', 'NAD Junction', 'Gopalapatnam', 'Pendurthi', 'Kancharapalem', 'Arilova', 'Kommadi', 'Bheemili', 'Tagarapuvalasa', 'Kurmannapalem', 'Sheela Nagar', 'Sujatha Nagar'];
const names = (text) => searchAreas(text).map((a) => a.area);

test('Areas: the 20 requested names, in order, all in Visakhapatnam', () => {
  assert.deepEqual(PLANNED_AREAS, ASKED.map((area) => ({ area, city: 'Visakhapatnam' })));
});

test('Areas: the list is stored in one file only', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src', 'web', 'scripts'], { cwd: root, encoding: 'utf8' }).split('\n').filter((f) => /\.(tsx?|mjs|json|html|css)$/.test(f) && fs.existsSync(root + f));
  const found = files.filter((f) => f !== 'scripts/verify-auth.mjs' && ASKED.filter((a) => fs.readFileSync(root + f, 'utf8').includes(a)).length > 1); // a map may name the one place it shows
  assert.deepEqual(found, ['src/config/locations.ts']);
});

test('Areas: the file holds names only, no stations, hosts, prices or distances', () => {
  for (const l of LOCATIONS) {
    assert.deepEqual(Object.keys(l), ['city', 'areas']);
    for (const a of l.areas) assert.match(a, /^[\p{L} ]+$/u);
  }
});

test('Search: filters by any part of the name, whatever the case, spaces or punctuation', () => {
  assert.deepEqual(names('mvp'), ['MVP Colony']);
  assert.deepEqual(names('  MVP-colony '), ['MVP Colony']);
  assert.deepEqual(names('nagar'), ['Dwaraka Nagar', 'Sheela Nagar', 'Sujatha Nagar']);
  assert.deepEqual(names('PALEM'), ['Akkayyapalem', 'Kancharapalem', 'Kurmannapalem']);
  for (const a of ASKED) assert.ok(names(a).includes(a));
});

test('Search: blank text lists every area; unknown or symbol-only text lists none', () => {
  for (const blank of ['', '   ']) assert.equal(searchAreas(blank).length, 20);
  for (const none of ['Hyderabad', '???', '<script>', '.*', '🚗', '\ud83d']) assert.deepEqual(names(none), []);
});

test('Google Maps link: exact address for every area', () => {
  assert.equal(areaMapsUrl(PLANNED_AREAS[0]), 'https://www.google.com/maps/search/?api=1&query=MVP%20Colony%2C%20Visakhapatnam');
  for (const a of PLANNED_AREAS) {
    const u = new URL(areaMapsUrl(a));
    assert.equal(u.origin + u.pathname, 'https://www.google.com/maps/search/');
    assert.deepEqual([...u.searchParams], [['api', '1'], ['query', `${a.area}, Visakhapatnam`]]);
  }
});

test('Google Maps link: special characters in a future name stay inside the query', () => {
  for (const area of ['A&B #5 50% off? a+b=c/d', '"><script>alert(1)</script>', 'మధురవాడ', "O'Brien; Road"]) {
    const u = new URL(areaMapsUrl({ area, city: 'Visakhapatnam' }));
    assert.deepEqual([...u.searchParams], [['api', '1'], ['query', `${area}, Visakhapatnam`]]);
    assert.equal(u.hash, '');
  }
});

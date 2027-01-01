// What search engines read in the production build: tags per page, sitemap.xml, robots.txt and structured data.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const SITE = 'https://nearvoltev.com';
const PRIVATE = ['sign-in/index.html', 'create-account/index.html', 'dashboard/index.html', '404.html'];
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'nv-seo-'));
execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: root, env: { ...process.env, BASE_PATH: '/', OUT_DIR: path.relative(root, dist), REQUIRE_PRODUCTION_CONFIG: '' }, stdio: 'ignore' });
test.after(() => fs.rmSync(dist, { recursive: true, force: true }));

const read = (f) => fs.readFileSync(path.join(dist, f), 'utf8');
const pages = fs.readdirSync(dist, { recursive: true }).map(String).filter((f) => f.endsWith('.html'));
const all = (f, re) => [...read(f).matchAll(re)].map((m) => m[1]);
const meta = (f, key) => all(f, new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`, 'g'));
const address = (f) => `${SITE}/${f.replace(/(^|\/)index\.html$/, '$1')}`;

test('every page has one unique title and description, and matching social tags', () => {
  for (const get of [(f) => all(f, /<title>([^<]+)</g), (f) => meta(f, 'description')]) {
    const values = pages.map((f) => {
      const v = get(f);
      assert.equal(v.length, 1, f);
      return v[0];
    });
    assert.equal(new Set(values).size, pages.length, 'duplicate');
  }
  for (const f of pages) {
    assert.ok(meta(f, 'description')[0].length <= 165, `${f}: description is too long`);
    assert.deepEqual(meta(f, 'og:title'), all(f, /<title>([^<]+)</g), f);
    assert.deepEqual(meta(f, 'og:description'), meta(f, 'description'), f);
    assert.deepEqual(meta(f, 'og:url'), f === '404.html' ? [] : [address(f)], f);
    assert.equal(meta(f, 'og:image')[0], `${SITE}/brand/og-image.png`, f);
    assert.match(read(f), /<link rel="icon"/, f);
    assert.doesNotMatch(read(f), /%[A-Z_]+%|<!--(?:seo|page-links)-->/, f);
  }
});

test('only account pages and the not-found page are noindex', () => {
  const noindex = pages.filter((f) => {
    const v = meta(f, 'robots');
    assert.equal(v.length, 1, f);
    return v[0].includes('noindex');
  });
  assert.deepEqual(noindex.sort(), [...PRIVATE].sort());
});

test('sitemap.xml lists exactly the pages that may be indexed', () => {
  const xml = read('sitemap.xml');
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual([...urls].sort(), pages.filter((f) => !PRIVATE.includes(f)).map(address).sort());
});

test('robots.txt allows crawling and names the sitemap', () => {
  assert.equal(read('robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
});

test('the home page has WebSite and Organization data, without unconfirmed details', () => {
  for (const f of pages) assert.equal(all(f, /<script type="application\/ld\+json">(.+?)<\/script>/g).length, f === 'index.html' ? 1 : 0, f);
  const graph = JSON.parse(all('index.html', /<script type="application\/ld\+json">(.+?)<\/script>/g)[0])['@graph'];
  const [org, web] = ['Organization', 'WebSite'].map((t) => graph.find((n) => n['@type'] === t));
  assert.equal(org.name, 'NEARVOLT EV');
  assert.equal(web.url, `${SITE}/`);
  assert.equal(web.publisher['@id'], org['@id']);
  assert.ok(fs.existsSync(path.join(dist, new URL(org.logo.url).pathname)));
  for (const k of ['address', 'email', 'telephone', 'legalName', 'sameAs', 'foundingDate']) assert.ok(!(k in org), k);
});

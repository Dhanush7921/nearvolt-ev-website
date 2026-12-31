// Renders the website's map pictures from real OpenStreetMap data. Run it by hand when a map has to change; the site
// itself only loads the finished WebP files, so visitors need no key, no map library and contact no map server.
// Usage: npm i --no-save maplibre-gl && node scripts/assets/build_maps.mjs [name ...]     (also needs Playwright and python3 with Pillow)
// Data: OpenFreeMap vector tiles (OpenMapTiles schema, © OpenStreetMap contributors, ODbL) and Terrain Tiles on AWS (hill shading).
// The credit "© OpenStreetMap contributors" has to stay next to every map.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = path.join(root, 'src/assets/maps');
const cache = path.join(os.tmpdir(), 'nv-map-cache');
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(cache, { recursive: true });
const require = createRequire(import.meta.url);
let pw;
try {
  pw = require('playwright');
} catch {
  pw = require('/opt/node22/lib/node_modules/playwright');
}
const lib = process.env.MAPLIBRE_DIST || path.join(root, 'node_modules/maplibre-gl/dist');

// zoom is MapLibre's (512 px world tiles)
const MAPS = {
  // the planned focus area: must match FOCUS_AREA in src/config/site.ts and VIEW in src/components/FocusMap.tsx
  'focus-wide': { center: [83.2185, 17.6868], zoom: 8.55, w: 960, h: 432, dpr: 1.75, quality: 74 },
  'focus-phone': { center: [83.2185, 17.6868], zoom: 8.35, w: 400, h: 300, dpr: 2, quality: 74 },
  // MVP Colony and Lawsons Bay, for the phone in the app preview
  phone: { center: [83.3385, 17.7403], zoom: 13.35, w: 250, h: 190, dpr: 2.4, quality: 76, small: true, stops: [[[48, 146], [170, 94]]] },
  // the same part of the city, as the ground of the 3D discovery scene (56 scene units wide, see src/three/environment.ts)
  city: { center: [83.3385, 17.7372], zoom: 14.8, w: 1024, h: 1024, dpr: 2, quality: 70, ground: true, stops: [[[566, 533], [650, 700]], [[566, 533], [712, 420]], [[566, 533], [352, 690]]] },
};
const THEMES = {
  light: {
    land: '#f1f3ee', town: '#e9ebe6', industry: '#e6e6e8', green: '#cde9cf', wood: '#bfe0c2', sand: '#f3e8c8', water: '#9fd3ec', building: '#dcdfd9', buildingEdge: '#ced2cb',
    major: '#ffd98a', majorEdge: '#e6b455', mid: '#ffffff', midEdge: '#cfd4cd', minor: '#ffffff', minorEdge: '#dadeD8', rail: '#b4b9b3', path: '#d3d8cf', air: '#dfe2ea',
    text: '#33443f', halo: '#ffffff', waterText: '#3b7fa3', greenText: '#35774a', shade: '#51685a', light: '#ffffff', shadeAmount: 0.42, border: '#9aa69f',
  },
  dark: {
    land: '#0f2925', town: '#143029', industry: '#17322f', green: '#13402f', wood: '#12392b', sand: '#2b3a2c', water: '#07202f', building: '#1c3d36', buildingEdge: '#264b43',
    major: '#b58b3d', majorEdge: '#4f4427', mid: '#4a6d65', midEdge: '#102622', minor: '#31524b', minorEdge: '#102622', rail: '#45635c', path: '#25463f', air: '#22403f',
    text: '#d5ebe2', halo: '#0a201d', waterText: '#6fb4d6', greenText: '#7ccb9d', shade: '#020c0a', light: '#3e6f60', shadeAmount: 0.6, border: '#4d6c64',
  },
};

function style(t, m) {
  const src = { source: 'osm' };
  const cls = (...c) => ['in', ['get', 'class'], ['literal', c]];
  const w = (...stops) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops];
  const name = ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']];
  const label = (id, layer, filter, size, color, extra = {}, font = 'Noto Sans Regular', minzoom = 0) => ({
    id, type: 'symbol', ...src, 'source-layer': layer, filter, minzoom,
    layout: { 'text-field': name, 'text-font': [font], 'text-size': size, 'text-max-width': 8, 'text-padding': 6, ...extra },
    paint: { 'text-color': color, 'text-halo-color': t.halo, 'text-halo-width': 1.4 },
  });
  const road = (id, filter, fill, edge, width, casing) => [
    { id: `${id}-edge`, type: 'line', ...src, 'source-layer': 'transportation', filter, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': edge, 'line-width': width, 'line-gap-width': 0, ...(casing ?? {}) } },
    { id, type: 'line', ...src, 'source-layer': 'transportation', filter, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': fill, 'line-width': width } },
  ];
  const roads = [
    ['minor', cls('minor', 'service'), t.minor, t.minorEdge, [11, 0.3, 13, 1.4, 14, 3, 16, 11]],
    ['mid', cls('tertiary', 'secondary'), t.mid, t.midEdge, [9, 0.6, 12, 1.8, 14, 4.6, 16, 16]],
    ['major', cls('primary', 'trunk', 'motorway'), t.major, t.majorEdge, [8, 1, 11, 2.4, 14, 6.2, 16, 20]],
  ].map(([id, f, fill, edge, s]) => road(id, f, fill, edge, w(...s), { 'line-width': w(...s.map((v, i) => (i % 2 ? v + (v < 1 ? 0.5 : 1.6) : v))) }));
  const point = ['==', ['geometry-type'], 'Point'];
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      dem: { type: 'raster-dem', encoding: 'terrarium', tileSize: 256, maxzoom: 13, tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'] },
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': t.land } },
      { id: 'town', type: 'fill', ...src, 'source-layer': 'landuse', filter: cls('residential', 'suburb', 'neighbourhood', 'commercial', 'retail'), paint: { 'fill-color': t.town } },
      { id: 'industry', type: 'fill', ...src, 'source-layer': 'landuse', filter: cls('industrial', 'railway', 'military', 'port', 'quarry'), paint: { 'fill-color': t.industry } },
      { id: 'cover', type: 'fill', ...src, 'source-layer': 'landcover', filter: cls('grass', 'wetland', 'farmland'), paint: { 'fill-color': t.green, 'fill-opacity': 0.45 } },
      { id: 'wood', type: 'fill', ...src, 'source-layer': 'landcover', filter: cls('wood'), paint: { 'fill-color': t.wood, 'fill-opacity': 0.8 } },
      { id: 'sand', type: 'fill', ...src, 'source-layer': 'landcover', filter: cls('sand'), paint: { 'fill-color': t.sand } },
      { id: 'park', type: 'fill', ...src, 'source-layer': 'park', filter: ['!', point], paint: { 'fill-color': t.green, 'fill-opacity': 0.7 } },
      { id: 'pitch', type: 'fill', ...src, 'source-layer': 'landuse', filter: cls('pitch', 'stadium', 'cemetery', 'playground', 'zoo'), paint: { 'fill-color': t.green } },
      { id: 'hills', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': t.shadeAmount, 'hillshade-shadow-color': t.shade, 'hillshade-highlight-color': t.light, 'hillshade-accent-color': t.shade } },
      { id: 'water', type: 'fill', ...src, 'source-layer': 'water', paint: { 'fill-color': t.water } },
      { id: 'rivers', type: 'line', ...src, 'source-layer': 'waterway', paint: { 'line-color': t.water, 'line-width': w(8, 0.8, 14, 3) } },
      { id: 'air', type: 'line', ...src, 'source-layer': 'aeroway', minzoom: 8, paint: { 'line-color': t.air, 'line-width': w(9, 1.5, 14, 14) } },
      { id: 'buildings', type: 'fill', ...src, 'source-layer': 'building', minzoom: 13, paint: { 'fill-color': t.building, 'fill-outline-color': t.buildingEdge } },
      { id: 'paths', type: 'line', ...src, 'source-layer': 'transportation', filter: cls('path', 'track'), minzoom: 13, paint: { 'line-color': t.path, 'line-width': 1.2, 'line-dasharray': [3, 2] } },
      ...roads.map((r) => r[0]),
      ...roads.map((r) => r[1]),
      { id: 'rail', type: 'line', ...src, 'source-layer': 'transportation', filter: cls('rail'), paint: { 'line-color': t.rail, 'line-width': w(8, 0.7, 14, 2) } },
      ...(m.ground
        ? []
        : [
...(m.small ? [] : [label('road-names', 'transportation_name', cls('primary', 'trunk', 'motorway', 'secondary', 'tertiary'), 10, t.text, { 'symbol-placement': 'line', 'text-letter-spacing': 0.02 }, 'Noto Sans Regular', 12.5)]),
            label('green-names', 'park', point, 9, t.greenText, {}, 'Noto Sans Italic', 12),
            label('sea', 'water_name', ['in', ['get', 'class'], ['literal', ['ocean', 'sea', 'bay']]], m.small ? 9 : 13, t.waterText, { 'text-letter-spacing': 0.12 }, 'Noto Sans Italic'),
            label('areas', 'place', cls('suburb', 'neighbourhood', 'quarter'), m.small ? 9.5 : 10.5, t.text, {}, 'Noto Sans Bold', m.small ? 12 : 11),
            label('towns', 'place', cls('town', 'village'), ['match', ['get', 'class'], 'town', 12, 10], t.text, { 'symbol-sort-key': ['get', 'rank'], 'text-padding': 14 }),
            label('cities', 'place', cls('city'), 16, t.text, { 'symbol-sort-key': ['get', 'rank'], 'text-offset': [0, -1.1] }, 'Noto Sans Bold'),
          ]),
    ],
  };
}

function get(url) {
  const file = path.join(cache, createHash('sha1').update(url).digest('hex'));
  if (!fs.existsSync(file)) {
    const code = execFileSync('curl', ['-sS', '--compressed', '--retry', '3', '-o', `${file}.part`, '-w', '%{http_code}', url], { encoding: 'utf8' });
    if (code !== '200' && code !== '204') return { status: Number(code), body: Buffer.alloc(0) };
    if (!fs.existsSync(`${file}.part`)) fs.writeFileSync(`${file}.part`, '');
    fs.renameSync(`${file}.part`, file);
  }
  return { status: 200, body: fs.readFileSync(file) };
}

const server = http.createServer((q, r) => {
  const f = path.join(lib, path.basename(q.url));
  if (q.url === '/' || !fs.existsSync(f)) return r.writeHead(q.url === '/' ? 200 : 404, { 'content-type': 'text/html' }).end('<!doctype html><link rel="stylesheet" href="/maplibre-gl.css"><style>body{margin:0}</style><div id="map"></div>');
  r.writeHead(200, { 'content-type': f.endsWith('css') ? 'text/css' : 'text/javascript' }).end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

/**
 * Shortest way along the real roads between picture points, so the drawn sample routes follow streets. Tiles do not keep the
 * junctions between roads, so roads are sampled onto a fine grid where they meet. Main roads are preferred. Runs in the page.
 */
function routeInPage({ stops }) {
  const map = window.map;
  const GRID = 2;
  const nodes = new Map();
  const at = (p) => {
    const k = `${Math.round(p[0] / GRID)},${Math.round(p[1] / GRID)}`;
    if (!nodes.has(k)) nodes.set(k, { p, to: new Map() });
    return k;
  };
  for (const f of map.querySourceFeatures('osm', { sourceLayer: 'transportation', filter: ['in', ['get', 'class'], ['literal', ['minor', 'tertiary', 'secondary', 'primary', 'trunk']]] })) {
    const cost = f.properties.class === 'minor' ? 2 : 1;
    for (const line of f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates) {
      const pts = line.map((p) => Object.values(map.project(p)));
      let last = at(pts[0]);
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1], pts[i]];
        const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / GRID);
        for (let j = 1; j <= n; j++) {
          const k = at([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
          if (k === last) continue;
          const d = GRID * cost;
          nodes.get(last).to.set(k, Math.min(d, nodes.get(last).to.get(k) ?? Infinity));
          nodes.get(k).to.set(last, Math.min(d, nodes.get(k).to.get(last) ?? Infinity));
          last = k;
        }
      }
    }
  }
  const near = ([x, y]) => [...nodes].reduce((b, [k, n]) => { const d = Math.hypot(n.p[0] - x, n.p[1] - y); return d < b[1] ? [k, d] : b; }, ['', Infinity])[0];
  const thin = (pts) => { // Douglas-Peucker
    if (pts.length < 3) return pts;
    const [a, b] = [pts[0], pts.at(-1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let [best, far] = [0, 0];
    pts.forEach((p, i) => { const d = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len; if (d > far) [best, far] = [i, d]; });
    return far < 2.2 ? [a, b] : [...thin(pts.slice(0, best + 1)).slice(0, -1), ...thin(pts.slice(best))];
  };
  return stops.map(([from, to]) => {
    const [a, z] = [near(from), near(to)];
    const dist = new Map([[a, 0]]);
    const prev = new Map();
    const open = new Set([a]);
    const done = new Set();
    while (open.size) {
      const k = [...open].reduce((m, c) => (dist.get(c) < dist.get(m) ? c : m));
      open.delete(k);
      done.add(k);
      if (k === z) break;
      for (const [n, d] of nodes.get(k).to) if (!done.has(n) && dist.get(k) + d < (dist.get(n) ?? Infinity)) { dist.set(n, dist.get(k) + d); prev.set(n, k); open.add(n); }
    }
    if (!dist.has(z)) throw new Error(`No road between ${from} and ${to}`);
    const out = [];
    for (let k = z; k; k = prev.get(k)) out.unshift(nodes.get(k).p.map((v) => Math.round(v * 10) / 10));
    return thin(out);
  });
}
/** Building outlines around the centre of the ground picture, in picture coordinates. Runs in the page. */
function buildingsInPage({ size, radius }) {
  const seen = new Map();
  for (const f of window.map.querySourceFeatures('osm', { sourceLayer: 'building' }))
    for (const poly of f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) {
      const pts = poly[0].slice(0, -1).map((p) => Object.values(window.map.project(p)).map((v) => Math.round(v * 2) / 2));
      const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
      const area = Math.abs(pts.reduce((a, p, i) => a + p[0] * pts[(i + 1) % pts.length][1] - p[1] * pts[(i + 1) % pts.length][0], 0) / 2);
      if (area > 12 && pts.length <= 24 && Math.hypot(c[0] - size / 2, c[1] - size / 2) < radius) seen.set(c.map(Math.round).join(), pts.flat());
    }
  return [...seen.values()];
}

const only = process.argv.slice(2);
for (const [name, m] of Object.entries(MAPS)) {
  if (only.length && !only.includes(name)) continue;
  for (const [themeName, t] of Object.entries(THEMES)) {
    const page = await browser.newPage({ viewport: { width: m.w, height: m.h }, deviceScaleFactor: m.dpr });
    page.on('pageerror', (e) => console.error(e.message));
    page.on('console', (c) => c.type() === 'error' && console.error(c.text()));
    await page.context().route((u) => u.origin !== origin && u.protocol === 'https:', (r) => { const x = get(r.request().url()); return r.fulfill({ status: x.status, body: x.body, headers: { 'access-control-allow-origin': '*' } }); });
    await page.goto(origin);
    await page.addStyleTag({ content: `#map{width:${m.w}px;height:${m.h}px}` });
    await page.evaluate(async ({ style, m }) => {
      const gl = await import('/maplibre-gl.mjs');
      gl.setWorkerUrl?.('/maplibre-gl-worker.mjs');
      const map = (window.map = new gl.Map({ container: 'map', style, center: m.center, zoom: m.zoom, interactive: false, attributionControl: false, fadeDuration: 0, canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true } }));
      await new Promise((ok, no) => { map.once('idle', ok); setTimeout(() => no(new Error('map timed out')), 240000); });
    }, { style: style(t, m), m });
    if (m.stops && themeName === 'light') {
      const routes = await page.evaluate(routeInPage, { stops: m.stops });
      fs.writeFileSync(path.join(outDir, `${name}-routes.json`), `${JSON.stringify({ size: [m.w, m.h], routes })}\n`);
      if (m.ground) fs.writeFileSync(path.join(outDir, `${name}-buildings.json`), `${JSON.stringify(await page.evaluate(buildingsInPage, { size: m.w, radius: 330 }))}\n`);
    }
    const png = path.join(cache, `${name}-${themeName}.png`);
    await page.screenshot({ path: png });
    const file = path.join(outDir, `${name}-${themeName}.webp`);
    execFileSync('python3', ['-c', 'import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2],"WEBP",quality=int(sys.argv[3]),method=6)', png, file, String(m.quality)]);
    console.log(path.relative(root, file), `${(fs.statSync(file).size / 1024).toFixed(0)} kB`);
    await page.close();
  }
}
await browser.close();
server.close();

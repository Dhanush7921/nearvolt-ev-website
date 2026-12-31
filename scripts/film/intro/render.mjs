// Offline renderer for the cinematic intro. Needs ffmpeg and Playwright; runs without a GPU.
//   node scripts/film/intro/render.mjs still out.png --t=5 --size=1280x720
//   node scripts/film/intro/render.mjs film out.mkv --size=3840x2160 --fps=90 --samples=2 --workers=3 [--quality=medium]
// `film` writes a near-lossless intermediate in chunks, so an interrupted render resumes where it stopped.
import * as esbuild from 'esbuild';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  playwright = require('/opt/node22/lib/node_modules/playwright');
}
const [mode, out, ...rest] = process.argv.slice(2);
const arg = Object.fromEntries(rest.map((a) => a.replace(/^--/, '').split('=')));
const [width, height] = (arg.size || '1280x720').split('x').map(Number);
const fps = Number(arg.fps || 60);
const opts = { width, height, samples: Number(arg.samples || 1), quality: arg.quality || 'high' };
const DURATION = 10;

const js = (await esbuild.build({ entryPoints: [path.join(here, 'entry.ts')], bundle: true, write: false, format: 'iife', loader: { '.webp': 'dataurl' } })).outputFiles[0].text;
const html = `<!doctype html><style>@font-face{font-family:Manrope;src:url(/font.ttf);font-weight:200 800}body{margin:0}</style><canvas></canvas><script src="/film.js"></script>`;
const files = {
  '/car.glb': path.join(root, 'public/models/ev-concept.glb'),
  '/symbol.png': path.join(root, 'src/brand/symbol-master.png'),
  '/font.ttf': path.join(here, 'Manrope.ttf'),
};
const sinks = new Map();
const server = http.createServer((q, s) => {
  const u = new URL(q.url, 'http://x');
  if (u.pathname === '/frame') {
    const sink = sinks.get(u.searchParams.get('c'));
    q.on('data', (d) => sink.write(d) || (q.pause(), sink.once('drain', () => q.resume())));
    q.on('end', () => s.end('ok'));
    return;
  }
  if (u.pathname === '/') return s.setHeader('content-type', 'text/html'), s.end(html);
  if (u.pathname === '/film.js') return s.setHeader('content-type', 'text/javascript'), s.end(js);
  if (files[u.pathname]) return fs.createReadStream(files[u.pathname]).pipe(s);
  s.statusCode = 404;
  s.end();
});
await new Promise((r) => server.listen(0, r));
const origin = `http://localhost:${server.address().port}`;

async function open() {
  const browser = await playwright.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'] });
  const page = await browser.newPage();
  page.setDefaultTimeout(0);
  page.on('console', (m) => /error|warn/.test(m.type()) && !/GPU stall|swiftshader|software/i.test(m.text()) && console.log('[page]', m.text().slice(0, 1500)));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(origin);
  await page.evaluate((o) => window.__film.init(o), opts);
  return { browser, page };
}

if (mode === 'still') {
  const { browser, page } = await open();
  for (const t of (arg.t || '5').split(',').map(Number)) {
    const t0 = Date.now();
    const d = await page.evaluate(([a, b]) => window.__film.still(a, b), [t, fps]);
    fs.writeFileSync(out.replace('%t', t.toFixed(2)), Buffer.from(d.split(',')[1], 'base64'));
    console.log(`t=${t} ${Date.now() - t0} ms`);
  }
  await browser.close();
} else {
  const total = Math.round(Number(arg.to || DURATION) * fps);
  const chunk = Number(arg.chunk || 30);
  const dir = `${out}.parts`;
  fs.mkdirSync(dir, { recursive: true });
  const jobs = [];
  for (let f = 0; f < total; f += chunk) jobs.push([f, Math.min(total, f + chunk)]);
  const part = (f) => path.join(dir, `${String(f).padStart(5, '0')}.mkv`);
  const todo = jobs.filter(([f]) => !fs.existsSync(part(f)));
  const t0 = Date.now();
  let done = 0;
  const worker = async () => {
    const { browser, page } = await open();
    for (let j; (j = todo.shift()); ) {
      const [a, b] = j;
      const tmp = `${part(a)}.tmp.mkv`;
      const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(fps), '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv444p', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '6', '-threads', '2', tmp], { stdio: ['pipe', 'inherit', 'inherit'] });
      const closed = new Promise((ok, no) => ff.on('close', (c) => (c ? no(new Error(`ffmpeg ${c}`)) : ok())));
      sinks.set(String(a), ff.stdin);
      const ms = await page.evaluate(([x, y, r, u]) => window.__film.range(x, y, r, u), [a, b, fps, `${origin}/frame?c=${a}`]);
      ff.stdin.end();
      await closed;
      sinks.delete(String(a));
      fs.renameSync(tmp, part(a));
      done += b - a;
      console.log(`${a}-${b} ${Math.round(ms)} ms/frame, ${done} frames in ${Math.round((Date.now() - t0) / 1000)} s`);
    }
    await browser.close();
  };
  await Promise.all(Array.from({ length: Math.min(Number(arg.workers || 2), todo.length) }, worker));
  fs.writeFileSync(path.join(dir, 'list.txt'), jobs.map(([f]) => `file '${path.resolve(part(f))}'`).join('\n'));
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'), '-c', 'copy', out], { stdio: 'inherit' });
  if (r.status) process.exit(r.status);
  console.log('wrote', out);
}
server.close();

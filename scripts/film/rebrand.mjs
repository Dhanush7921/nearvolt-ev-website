// Puts the current NEARVOLT EV logo into the finished "Home Plug" film without re-rendering its 3D scenes:
//   1. a brand chip covers the old logo in the map scene (2.6 s to 5.6 s)
//   2. everything after the last 3D shot (15.6 s to 18 s) is replaced by a new end card
// Usage: node scripts/film/rebrand.mjs <folder with the original home-plug-*.mp4/.webm> <work folder>
// Needs ffmpeg and Playwright. Audio is copied unchanged. Writes public/media/home-plug-*.
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [src, work] = process.argv.slice(2).map((p) => path.resolve(p));
const { chromium } = createRequire(import.meta.url)(path.join(execFileSync('npm', ['root', '-g']).toString().trim(), 'playwright'));
const paths = fs.readFileSync(path.join(root, 'src/brand/brandPaths.ts'), 'utf8');
const pick = (n) => JSON.parse(paths.match(new RegExp(`export const ${n} = (.*?)( as const)?;\\n`))[1]);
const CUT = 15.6;
const LEN = 2.4;
const cuts = {
  land: { w: 1920, h: 1080, chip: { x: 112, y: 103, w: 484, h: 70 } },
  port: { w: 1080, h: 1920, chip: { x: 58, y: 136, w: 484, h: 70 } },
};
const reuse = !!process.env.REUSE_FRAMES;
const browser = await chromium.launch();
for (const [name, c] of reuse ? [] : Object.entries(cuts)) {
  const dir = path.join(work, name);
  fs.mkdirSync(dir, { recursive: true });
  const page = await browser.newPage({ viewport: { width: c.w, height: c.h } });
  const open = async (chip) => {
    await page.goto(pathToFileURL(path.join(root, 'scripts/film/endcard.html')).href);
    await page.evaluate((o) => window.setup(o), { symbol: '../../src/brand/symbol-large.webp', logo: '../../public/brand/logo-on-dark.svg', word: pick('WORD'), ev: pick('EV'), layout: pick('LAYOUT'), port: name === 'port', chip });
    await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth));
    await page.evaluate(() => document.fonts.ready);
  };
  await open(c.chip);
  await page.screenshot({ path: path.join(work, `chip-${name}.png`), omitBackground: true });
  await open(null);
  for (let f = 0; f < LEN * 60; f++) {
    await page.evaluate((t) => window.seek(t), f / 60);
    await page.screenshot({ path: path.join(dir, `${String(f).padStart(4, '0')}.png`) });
  }
  await page.close();
}
await browser.close();
if (process.env.FRAMES_ONLY) process.exit(0);

const jobs = [];
for (const [name, fps, size] of [['land-1080', 60, null], ['land-720', 30, '1280:720'], ['port-1080', 30, null], ['port-720', 30, '720:1280']]) {
  const cut = name.split('-')[0];
  const yuv = 'scale=out_color_matrix=bt601:out_range=tv,format=yuv420p';
  const graph = [
    `[0:v]trim=end=${CUT - 0.004},setpts=PTS-STARTPTS,fps=${fps}[a]`,
    `[1:v]format=rgba,fade=in:st=2.6:d=0.1:alpha=1,fade=out:st=5.46:d=0.12:alpha=1[c]`,
    `[a][c]overlay=enable='between(t,2.6,5.6)':shortest=1,${yuv},setsar=1[m]`,
    `[2:v]fps=${fps},${yuv},setsar=1[e]`,
    `[m][e]concat=n=2:v=1${size ? `,scale=${size}:flags=lanczos` : ''}[v]`,
  ].join(';');
  for (const ext of ['mp4', 'webm']) {
    const codec = ext === 'mp4'
      ? ['-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-profile:v', 'high', '-movflags', '+faststart']
      : ['-c:v', 'libvpx-vp9', '-crf', '33', '-b:v', '0', '-row-mt', '1', '-cpu-used', '3', '-deadline', 'good'];
    jobs.push(() => new Promise((ok, no) => execFile('ffmpeg', ['-y', '-v', 'error', '-i', path.join(src, `home-plug-${cut}-1080.mp4`), '-loop', '1', '-framerate', String(fps), '-t', String(CUT), '-i', path.join(work, `chip-${cut}.png`),
      '-framerate', '60', '-i', path.join(work, cut, '%04d.png'), '-i', path.join(src, `home-plug-${name}.${ext}`), '-filter_complex', graph, '-map', '[v]', '-map', '3:a', '-c:a', 'copy', ...codec, '-colorspace', 'bt470bg', '-color_range', 'tv',
      path.join(root, 'public/media', `home-plug-${name}.${ext}`)], (e, _o, err) => (e ? no(new Error(err || e)) : (console.log('done', name, ext), ok())))));
  }
}
for (const j of jobs) await j();

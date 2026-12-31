// End-to-end checks with Playwright against the production build, served the way GitHub Pages
// serves it (files under BASE_PATH, unknown paths -> 404.html). Screenshots go to test-results/.
// Usage: npm run build && npm run verify
// Parts can run side by side: VERIFY_ONLY=audit,flows VERIFY_PORT=4331 (and VERIFY_VIEWPORT=mobile for the page sweep).
// Set VERIFY_QUICK=1 to skip the slow per-page theme/viewport sweep.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { root, normalizeBase } from './build.mjs';
import { startPreview } from './preview.mjs';

const require = createRequire(import.meta.url);
let playwright;
for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright']) {
  try {
    playwright = require(p);
    break;
  } catch {
    /* try next */
  }
}
if (!playwright) throw new Error('Playwright is required: npm i -D playwright && npx playwright install chromium');

const base = normalizeBase(process.env.BASE_PATH || '/');
const port = Number(process.env.VERIFY_PORT || 4321);
const origin = `http://localhost:${port}`;
const out = path.join(root, 'test-results');
fs.mkdirSync(out, { recursive: true });
const ROUTES = ['/', '/how-it-works', '/drivers', '/hosts', '/safety', '/faq', '/contact', '/legal', '/sign-in', '/create-account', '/dashboard'];
const STATIC = ['/privacy.html', '/terms.html', '/delete-account.html'];
const PLAY = 'https://play.google.com/store/apps/details?id=com.nearvolt.ev';
const DISCLAIMER = 'NEARVOLT EV is not a replacement for emergency services, towing or guaranteed roadside assistance. In a real emergency, call 112.';
const ONLY = (process.env.VERIFY_ONLY || '').split(',').filter(Boolean);
const want = (part) => !ONLY.length || ONLY.includes(part);
const VIEWPORTS = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};
const url = (p) => `${origin}${base}${p.replace(/^\//, '')}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const IGNORE = /KHR_parallel_shader_compile|GPU stall|Automatic fallback to software WebGL|GL_CLOSE_PATH/i;

const server = await startPreview(port);
const browser = await playwright.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function newPage(vp, opts = {}, { lag = true, force3d = true } = {}) {
  const ctx = await browser.newContext({ viewport: VIEWPORTS[vp], deviceScaleFactor: 1, hasTouch: vp === 'mobile', isMobile: vp === 'mobile', ...opts });
  const page = await ctx.newPage();
  page.setDefaultTimeout(180000);
  // software WebGL counts as a low-end device, so the 3D checks have to ask for the 3D hero
  if (force3d) await page.addInitScript(() => void (window.__force3d = true));
  // This container renders WebGL in software (~1 fps), and shader compilation blocks the main
  // thread. Make GSAP follow wall-clock time so animations reach their end states; real browsers
  // do not need this.
  if (lag)
    await page.addInitScript(() => {
      const t = setInterval(() => {
        if (window.__gsap) {
          window.__gsap.ticker.lagSmoothing(0);
          clearInterval(t);
        }
      }, 5);
    });
  const errors = [];
  page.on('console', (m) => {
    if ((m.type() === 'error' || m.type() === 'warning') && !IGNORE.test(m.text())) errors.push(`${m.type()}: ${m.text()}`);
  });
  // this build must not talk to any other server
  page.on('request', (r) => /^https?:/.test(r.url()) && !r.url().startsWith(origin) && errors.push(`external request: ${r.url()}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  // ERR_ABORTED = a download cancelled by navigating away, not a failure
  page.on('requestfailed', (r) => !/ERR_ABORTED/.test(r.failure()?.errorText || '') && errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
  return { ctx, page, errors };
}

/** V1.2 morphing menu: open a group by click (works for mouse, touch and keyboard), then pick a link. */
async function navTo(page, group, label) {
  if (!group) return page.locator('.mm-links a', { hasText: label }).click();
  await page.locator('.mm-trigger', { hasText: group }).click();
  await page.locator(`.mm-panel[data-state="active"] a`, { hasText: label }).first().click();
}

async function waitScene(page) {
  if (!(await page.locator('.cine').count())) return null;
  await page.waitForFunction(() => ['3d', 'fallback'].includes(document.querySelector('.cine')?.dataset.mode), null, { timeout: 300000 });
  return page.getAttribute('.cine', 'data-mode');
}
/** State of the light 2D hero scene. `running` counts its CSS animations that are actually playing. */
const hero2d = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('.hero2d');
    const anims = document.getAnimations().filter((a) => el?.contains(a.effect?.target));
    const b = el?.querySelector('svg')?.getBoundingClientRect();
    return {
      reason: document.querySelector('.cine')?.dataset.fallback,
      state: el?.dataset.state,
      running: anims.filter((a) => a.playState === 'running').length,
      total: anims.length,
      props: [...new Set(anims.filter((a) => a.effect.getTiming().iterations > 1).flatMap((a) => a.effect.getKeyframes().flatMap((k) => Object.keys(k))))].filter((k) => !['offset', 'computedOffset', 'easing', 'composite'].includes(k)),
      svg: !!b && b.width > 150 && b.height > 80 && b.bottom > 0 && b.top < innerHeight && getComputedStyle(el).opacity === '1',
      pct: document.querySelector('.hud-pct')?.textContent,
    };
  });
/** Fast-forward entrance timelines (not scroll-linked or repeating ones). */
async function settle(page, ms = 1500) {
  await page.evaluate(() => {
    const g = window.__gsap;
    if (!g) return;
    g.globalTimeline.getChildren(true, true, true).forEach((t) => {
      let skip = false;
      for (let p = t; p && p !== g.globalTimeline; p = p.parent) if (p.scrollTrigger || p.paused() || p.repeat() === -1) skip = true;
      if (!skip) t.progress(1);
    });
  });
  await wait(ms);
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const diag = (page) => page.evaluate(() => window.__scene?.diagnostics());

try {
  // ---------- 1. logo ----------
  if (want('logo')) {
    const { ctx, page } = await newPage('desktop');
    await page.goto(url('/faq'), { waitUntil: 'load' });
    await wait(1200);
    const nav = await page.evaluate(() => {
      const svg = document.querySelector('.nav .logo');
      const r = svg?.getBoundingClientRect();
      return { glyphs: svg?.querySelectorAll('.glyph').length, ev: svg?.querySelectorAll('.logo-ev path').length, symbol: !!svg?.querySelector('image.logo-symbol'), w: r?.width, h: r?.height, fill: svg && getComputedStyle(svg.querySelector('.logo-word')).fill };
    });
    check('Logo: nav wordmark renders (symbol, 8 glyphs NEARVOLT, blue EV)', nav.symbol && nav.glyphs === 8 && nav.ev === 2 && nav.w > 120 && nav.h > 20, JSON.stringify(nav));
    const footer = await page.locator('.footer-logo .glyph').count();
    check('Logo: footer logo renders', footer === 8);
    for (const f of ['favicon.svg', 'brand/logo-on-light.svg', 'brand/logo-on-dark.svg', 'brand/app-icon.svg', 'brand/mark.svg']) {
      const res = await page.request.get(url(`/${f}`));
      check(`Logo asset ${f} served`, res.ok() && (await res.text()).includes('<svg'));
    }
    await page.locator('.nav-logo').screenshot({ path: path.join(out, 'logo-nav-light.png') });
    await ctx.close();
  }

  // ---------- 2. intro: a layer over the home page, once per session, one version per device level ----------
  if (want('intro')) {
    const film = (page) => page.evaluate(() => { const v = document.querySelector('.intro-film video'); return { tier: document.querySelector('.intro-film')?.dataset.tier, src: v?.currentSrc || '', t: v?.currentTime ?? -1, playing: !!v && !v.paused, muted: v?.muted, inline: v?.playsInline, preload: v?.preload, poster: v?.poster || '' }; });
    const gone = async (page) => (await page.locator('.intro-film').count()) === 0 && !(await page.evaluate(() => document.documentElement.classList.contains('intro-active')));
    const playing = (page) => page.waitForFunction(() => document.querySelector('.intro-film video')?.currentTime > 0.2, null, { timeout: 20000 }).then(() => true, () => false);

    // film levels: the picture is there at once, the video file is requested only after the page has loaded
    for (const [level, device, file] of [['high', 'desktop', /intro-land-1080\.(mp4|webm)$/], ['medium', 'desktop', /intro-land-720\.(mp4|webm)$/], ['medium', 'mobile', /intro-port-720\.(mp4|webm)$/]]) {
      const { ctx, page, errors } = await newPage(device, {}, { lag: false });
      const name = `Intro ${level} (${device})`;
      let loaded = false;
      let early = false;
      page.on('load', () => (loaded = true));
      page.on('request', (r) => /media\/intro-.*\.(mp4|webm)/.test(r.url()) && !loaded && (early = true));
      await page.goto(url(`/?nowebgl&intro=${level}`), { waitUntil: 'commit' });
      await page.waitForSelector('.intro-film');
      const first = await film(page);
      check(`${name}: poster shown before any video`, /intro-start-(land|port)\.webp$/.test(first.poster));
      const ok = await playing(page);
      const f = await film(page);
      check(`${name}: film plays, muted, inline, preload=metadata`, ok && f.playing && f.muted && f.inline && f.preload === 'metadata', JSON.stringify(f));
      check(`${name}: right file, requested after page load`, file.test(f.src) && !early, f.src.split('/').pop());
      check(`${name}: page is not scroll-locked and Skip is visible`, (await page.evaluate(() => getComputedStyle(document.documentElement).overflowY !== 'hidden')) && (await page.locator('.if-skip').isVisible()));
      const ink = await page.evaluate(() => getComputedStyle(document.querySelector('.nav')).getPropertyValue('--logo-word').trim());
      check(`${name}: navigation bar uses light text on the film`, ink === '#f2fbf7', ink);
      await page.screenshot({ path: path.join(out, `intro-${level}-${device}.png`) });
      if (level === 'high') {
        // hidden tab: the film stops, then goes on
        const hide = (h) => page.evaluate((x) => { Object.defineProperty(document, 'hidden', { get: () => x, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, h);
        await hide(true);
        await wait(150);
        const paused = !(await film(page)).playing;
        await hide(false);
        await wait(300);
        check('Intro: pauses in a hidden tab and continues after', paused && (await film(page)).playing);
        await page.locator('.if-skip').click();
        await wait(900);
        check('Intro: Skip removes it', await gone(page));
        await page.reload({ waitUntil: 'load' });
        await wait(800);
        check('Intro does not replay in the same session', await gone(page));
      } else {
        await page.evaluate(() => window.scrollTo(0, 200));
        await wait(900);
        check(`${name}: scrolling the page ends it`, await gone(page));
      }
      check(`${name}: no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
      await ctx.close();
    }

    // the site can be used while the intro plays
    {
      const { ctx, page } = await newPage('desktop', {}, { lag: false });
      await page.goto(url('/?nowebgl&intro=high'), { waitUntil: 'load' });
      await playing(page);
      await page.locator('.nav a[href*="sign-in"]').first().click();
      await wait(1200);
      check('Intro: Sign in opens from the navigation bar while it plays', /sign-in/.test(page.url()) && (await gone(page)), page.url());
      await ctx.close();
    }
    // plays to the end and hands over
    {
      const { ctx, page } = await newPage('desktop', {}, { lag: false });
      await page.goto(url('/?nowebgl&intro=medium'), { waitUntil: 'load' });
      await page.waitForSelector('.intro-film', { state: 'detached', timeout: 30000 }).catch(() => {});
      const s = (await page.evaluate(() => performance.now())) / 1000;
      check('Intro ends by itself and hands over to the page (10 s film)', (await gone(page)) && s > 9 && s < 20, `${s.toFixed(1)} s after navigation`);
      await ctx.close();
    }
    // light versions: no video, no canvas, only transform and opacity move
    for (const [name, opts, init, query, tier] of [
      ['low memory', {}, () => Object.defineProperty(navigator, 'deviceMemory', { get: () => 2 }), '', 'lite'],
      ['no WebGL', {}, () => { HTMLCanvasElement.prototype.getContext = () => null; }, '', 'lite'],
      ['data saver', {}, () => Object.defineProperty(navigator, 'connection', { get: () => ({ saveData: true, effectiveType: '4g' }) }), '', 'lite'],
      ['reduced motion', { reducedMotion: 'reduce' }, null, '', 'static'],
      ['blocked autoplay', {}, () => { HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('blocked', 'NotAllowedError')); }, '&intro=high', 'lite'],
    ]) {
      const { ctx, page, errors } = await newPage('desktop', opts, { lag: false });
      if (init) await page.addInitScript(init);
      const media = [];
      page.on('request', (r) => /\.(mp4|webm)(\?|$)/.test(r.url()) && media.push(r.url()));
      await page.goto(url(`/?nowebgl${query}`), { waitUntil: 'load' });
      await page.waitForSelector(`.intro-film.is-${tier}`, { timeout: 8000 }).catch(() => {});
      const s = await page.evaluate(() => {
        const el = document.querySelector('.intro-film');
        const anims = document.getAnimations().filter((a) => el?.contains(a.effect?.target) && a.animationName);
        return { tier: el?.dataset.tier, heavy: el?.querySelectorAll('video, canvas').length, anims: anims.length, props: [...new Set(anims.flatMap((a) => a.effect.getKeyframes().flatMap((k) => Object.keys(k))))].filter((k) => !['offset', 'computedOffset', 'easing', 'composite'].includes(k)) };
      });
      check(`Intro with ${name}: ${tier} version, no video or canvas`, s.tier === tier && s.heavy === 0 && (query ? true : media.length === 0), JSON.stringify(s));
      check(`Intro with ${name}: ${tier === 'static' ? 'nothing moves' : 'only transform and opacity move'}`, tier === 'static' ? s.anims === 0 : s.anims > 0 && s.props.every((k) => k === 'transform' || k === 'opacity'), s.props.join());
      await wait(tier === 'static' ? 600 : 1500);
      if (name === 'low memory' || tier === 'static') await page.screenshot({ path: path.join(out, `intro-${tier}.png`) });
      await page.waitForSelector('.intro-film', { state: 'detached', timeout: 9000 }).catch(() => {});
      check(`Intro with ${name}: ends by itself`, await gone(page));
      check(`Intro with ${name}: no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
      await ctx.close();
    }
    // light mode for the whole page, not only for the intro
    for (const [name, init] of [
      ['low memory', () => Object.defineProperty(navigator, 'deviceMemory', { get: () => 2 })],
      ['3G connection', () => Object.defineProperty(navigator, 'connection', { get: () => ({ effectiveType: '3g' }) })],
    ]) {
      const u = await newPage('mobile', {}, { lag: false, force3d: false });
      await u.page.addInitScript(init);
      const heavy = [];
      u.page.on('request', (q) => /\.(mp4|webm|glb)$/.test(q.url()) && heavy.push(q.url()));
      await u.page.goto(url('/'), { waitUntil: 'load' });
      await u.page.waitForSelector('.intro-film', { state: 'detached', timeout: 9000 }).catch(() => {});
      await wait(1500);
      const s = await u.page.evaluate(() => ({ lite: document.documentElement.hasAttribute('data-lite'), title: getComputedStyle(document.querySelector('.hero-title')).visibility, blurs: [...document.querySelectorAll('*')].filter((e) => !/^(none|)$/.test(getComputedStyle(e).backdropFilter)).length }));
      check(`${name}: light mode is on, without blurred surfaces, film or model download`, s.lite && !s.blurs && s.title === 'visible' && !heavy.length, JSON.stringify({ ...s, heavy }));
      await u.ctx.close();
    }
    const o = await newPage('desktop');
    await o.page.goto(url('/faq'), { waitUntil: 'load' });
    await wait(800);
    check('Intro does not run on other pages', await gone(o.page));
    await o.page.locator('.replay-intro').click();
    await wait(1200);
    const replayed = (await o.page.locator('.intro-film').count()) === 1;
    await o.page.keyboard.press('Escape');
    await wait(1200);
    check('Footer “Replay intro film” plays it again; Esc closes it', replayed && (await gone(o.page)));
    await o.ctx.close();
  }

  // ---------- 3-9. hero scene, connection, scroll story ----------
  if (want('hero')) {
    const { ctx, page, errors } = await newPage('desktop');
    await page.goto(url('/?nointro'), { waitUntil: 'load' });
    const mode = await waitScene(page);
    check('Hero renders a genuine WebGL scene', mode === '3d', `mode=${mode}`);
    const car = await page.getAttribute('.cine-canvas', 'data-car');
    check('Hero uses the detailed car model (not the fallback car)', car === 'model', car);
    // let the connection play to the end
    await page.evaluate(() => void (window.__tl = window.__scene.replayConnection()).pause().progress(0.15));
    await wait(1500);
    const d1 = await diag(page);
    await page.screenshot({ path: path.join(out, 'connect-early.png') });
    await page.evaluate(() => void (window.__tl = window.__scene.replayConnection()).pause().progress(0.27));
    await wait(1500);
    await page.screenshot({ path: path.join(out, 'connect-aligning.png') });
    await page.evaluate(() => void (window.__tl = window.__scene.replayConnection()).pause().progress(0.36));
    await wait(1500);
    const dIns = await diag(page);
    await page.screenshot({ path: path.join(out, 'connect-inserting.png') });
    await page.evaluate(() => void window.__tl.progress(1).play());
    await wait(4000);
    const d = await diag(page);
    await page.screenshot({ path: path.join(out, 'connect-final.png') });
    check('Connection sequence passes through opening/aligning/inserting', d1 && ['opening', 'aligning'].includes(d1.step) && dIns && ['inserting', 'locked', 'charging'].includes(dIns.step), `${d1?.step} -> ${dIns?.step}`);
    check('Connector seats on the inlet (position)', d && d.seatGap < 0.002, `gap=${d?.seatGap?.toFixed(4)} m`);
    check('Connector aligned with the inlet axis', d && d.axisErrorDeg < 1, `${d?.axisErrorDeg?.toFixed(2)}°`);
    check('Inlet door open in final state', d && d.doorOpen > 1.5, d?.doorOpen?.toFixed(2));
    check('Cable stays attached at both ends', d && d.carCable.endGap < 0.01 && d.carCable.startGap < 0.01, JSON.stringify(d?.carCable));
    check('Cable does not pass through the car body collider or floor', d && d.carCable.inside === 0 && d.carCable.belowGround === 0, `inside=${d?.carCable.inside}, below=${d?.carCable.belowGround}`);
    check('Charging indicator active after connection', d && d.step === 'charging' && d.ledIntensity > 0.5, `step=${d?.step}, led=${d?.ledIntensity?.toFixed(2)}`);
    const hud = await page.getAttribute('.hud', 'data-step');
    const pct = await page.locator('.hud-pct').textContent();
    check('HUD shows charging state (labelled simulation)', hud === 'charging' && /%/.test(pct) && (await page.locator('.hud .badge', { hasText: 'Simulation' }).count()) === 1, `${hud} ${pct}`);
    const anchor = await page.locator('.anchor').first().evaluate((el) => el.style.transform);
    check('Labels anchored to 3D positions', /translate3d\(\d/.test(anchor), anchor);
    const shot = () => page.screenshot({ clip: { x: 500, y: 150, width: 900, height: 600 } });
    const a = await shot();
    await wait(1200);
    const b = await shot();
    check('Energy animation: scene changes between frames while charging', Buffer.compare(a, b) !== 0);
    await page.mouse.move(200, 200);
    await page.mouse.move(1300, 700, { steps: 8 });
    await wait(1200);
    const c = await shot();
    check('Scene responds to pointer (parallax)', Buffer.compare(b, c) !== 0);
    // scroll story
    const vh = 900;
    const shots = [
      ['story-bike', vh * 1.0],
      ['story-energy', vh * 2.0],
      ['story-city', -1],
    ];
    for (const [name, y] of shots) {
      await page.evaluate((v) => {
        const t = document.querySelector('.cine-track');
        window.scrollTo(0, v >= 0 ? v : t.offsetTop + t.offsetHeight - innerHeight - 5);
      }, y);
      await wait(3500);
      await page.screenshot({ path: path.join(out, `${name}.png`) });
    }
    const s = (await diag(page))?.scroll;
    check('Scroll drives the 3D camera through the story', s > 0.95, `scroll=${s?.toFixed(2)}`);
    const chapter = await page.getAttribute('.cine', 'data-chapter');
    check('Story reaches the discovery chapter', chapter === 'city', chapter);
    const mapFiles = () => page.evaluate(() => performance.getEntriesByType('resource').filter((r) => /\/city-(light|dark)-/.test(r.name)).length);
    check('Discovery chapter: the real map picture is loaded', (await mapFiles()) === 1, await mapFiles());
    await page.locator('.seg-btn', { hasText: 'Bike' }).click();
    await wait(1500);
    const activePins = await page.locator('.anchor[data-chapter="city"][data-active]').count();
    check('Vehicle filter updates discovery pins', activePins === 1, `${activePins} active`);
    await page.screenshot({ path: path.join(out, 'story-city-bike.png') });
    // rest of home
    for (const sel of ['#pricing', '.features', '.benefits', '.store-section']) {
      await page.evaluate((q) => document.querySelector(q).scrollIntoView({ block: 'start' }), sel);
      await wait(q(sel));
      await page.screenshot({ path: path.join(out, `home-${sel.slice(1)}.png`) });
    }
    check('Home: sample preview section is removed', (await page.locator('.preview, .pv-card').count()) === 0);
    const store = await page.locator('.store-card').allTextContents();
    check('Store cards: only the Google Play link is shown', store.length === 1 && (await page.locator('a.store-card').getAttribute('href')) === PLAY && !/Planned|App Store/i.test(store.join(' ')));
    check('Home: pricing section shows exactly the approved statements', (await page.locator('#pricing').innerText()).replace(/\s+/g, ' ').trim().toLowerCase() === 'pricing simple, all-inclusive ev charging ₹8–₹12 per kwh (electricity unit) final rate shown before confirmation no separate nearvolt ev platform fee');
    check('Home: no console errors', errors.length === 0, errors.slice(0, 4).join(' | '));
    await ctx.close();
  }

  // ---------- 10. pointer system ----------
  if (want('pointer')) {
    const { ctx, page } = await newPage('desktop');
    await page.goto(url('/how-it-works'), { waitUntil: 'load' });
    await wait(1500);
    await page.mouse.move(300, 300);
    await page.mouse.move(420, 380, { steps: 6 });
    await wait(700);
    check('Custom cursor active on desktop', await page.evaluate(() => document.documentElement.classList.contains('has-cursor')));
    const bead = await page.locator('.cursor-bead').evaluate((el) => el.style.transform);
    check('Glossy cursor follows the pointer', /translate/.test(bead) && /4\d\d/.test(bead), bead);
    const light = await page.locator('.cursor-light').evaluate((el) => el.style.transform);
    check('Mint light tracks the pointer', /translate/.test(light), light);
    const btn = page.locator('.cta-band .btn').first();
    await btn.scrollIntoViewIfNeeded();
    await wait(1200);
    const box = await btn.boundingBox();
    await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.2, { steps: 6 });
    await wait(800);
    const mt = await btn.evaluate((el) => el.style.transform);
    check('Magnetic button pulls toward the pointer', /translate/.test(mt) && !/translate\(0px, 0px\)/.test(mt), mt);
    const gloss = await btn.evaluate((el) => [el.style.getPropertyValue('--mx'), el.style.getPropertyValue('--gloss')]);
    check('Glossy reflection follows the pointer (--mx, --gloss)', gloss[0].endsWith('px') && gloss[1] === '1', gloss.join(' '));
    const bs = await page.locator('.cursor-bead').evaluate((el) => el.style.transform);
    check('Cursor reacts to interactive hover', /scale\(2/.test(bs), bs);
    await page.goto(url('/drivers'), { waitUntil: 'load' });
    await wait(1500);
    const fb = page.locator('[data-tilt]').first();
    await fb.scrollIntoViewIfNeeded();
    await wait(2500);
    const fbb = await fb.boundingBox();
    await page.mouse.move(fbb.x + fbb.width * 0.8, fbb.y + fbb.height * 0.25, { steps: 8 });
    await wait(900);
    const tt = await fb.evaluate((el) => el.style.transform);
    check('3D card tilt responds to the pointer', /rotate[XY]\(-?[1-9]/.test(tt) || /rotateX\(-?\d+\.\d+deg\)/.test(tt), tt);
    await page.screenshot({ path: path.join(out, 'pointer-tilt.png') });
    // Moving the pointer on and off a card while it is still fading in must not stop the fade.
    for (const [route, sel] of [['/', '.feature'], ['/drivers', '[data-depth-panels] > [data-tilt]'], ['/hosts', '.journey-step']]) {
      await page.goto(url(route), { waitUntil: 'load' });
      if (route === '/') await waitScene(page);
      await wait(2000);
      const cards = page.locator(sel);
      const n = await cards.count();
      const partial = [];
      const place = (i, at) => cards.nth(i).evaluate((el, k) => window.scrollBy({ top: el.getBoundingClientRect().top - innerHeight * k, behavior: 'instant' }), at);
      for (let i = 0; i < n; i++) {
        await page.mouse.move(4, 450);
        await place(i, 0.78);
        // the entrance lasts 0.32 s: slow it down as soon as it starts, so the pointer crosses the card half-way
        partial.push(
          await cards.nth(i).evaluate(async (el) => {
            for (let n = 0; n < 60; n++) {
              const a = el.getAnimations().find((x) => x.constructor.name === 'Animation');
              if (a) {
                a.playbackRate = 0.1;
                a.currentTime = Math.max(+a.currentTime, a.effect.getTiming().delay + 40);
                return +getComputedStyle(el).opacity;
              }
              await new Promise((r) => requestAnimationFrame(r));
            }
            return +getComputedStyle(el).opacity;
          }),
        );
        const r = await cards.nth(i).boundingBox();
        await page.mouse.move(r.x + r.width / 2, Math.min(880, r.y + 40), { steps: 4 });
        await wait(300);
        await page.mouse.move(4, 450, { steps: 4 });
        await wait(300);
      }
      const shown = [];
      for (let i = 0; i < n; i++) {
        await place(i, 0.25);
        await wait(2400);
        shown.push(await cards.nth(i).evaluate((el) => (getComputedStyle(el).visibility === 'visible' ? +getComputedStyle(el).opacity : 0)));
      }
      check(`Cards on ${route} appear fully after the pointer crosses them mid-fade`, n > 0 && partial.some((o) => o > 0 && o < 1) && shown.every((o) => o > 0.99), `mid ${partial.map((o) => o.toFixed(2)).join(' ')} · end ${shown.map((o) => o.toFixed(2)).join(' ')}`);
    }
    const mb = page.locator('.cta-band .btn').first();
    await mb.scrollIntoViewIfNeeded();
    await wait(1200);
    const mbb = await mb.boundingBox();
    await mb.evaluate((el) => void window.__gsap.fromTo(el, { autoAlpha: 0.3 }, { autoAlpha: 1, duration: 2 }));
    await page.mouse.move(mbb.x + mbb.width / 2, mbb.y + mbb.height / 2, { steps: 4 });
    await wait(200);
    await page.mouse.move(4, 450, { steps: 4 });
    await wait(2600);
    const mo = await mb.evaluate((el) => [getComputedStyle(el).opacity, el.style.transform]);
    check('Buttons finish their entrance and return to place after the pointer crosses them', +mo[0] === 1 && (!mo[1] || mo[1] === 'none' || /translate(3d)?\(0px, 0px/.test(mo[1])), mo.join(' '));
    await ctx.close();
  }

  // ---------- 11-12, 14. all pages, both themes, both viewports ----------
  if (!process.env.VERIFY_QUICK && want('pages')) {
    for (const vp of Object.keys(VIEWPORTS)) {
      if (process.env.VERIFY_VIEWPORT && vp !== process.env.VERIFY_VIEWPORT) continue;
      for (const theme of ['light', 'dark']) {
        const { ctx, page, errors } = await newPage(vp, { colorScheme: theme });
        for (const r of ROUTES) {
          await page.goto(url(r === '/' ? '/?nointro' : r), { waitUntil: 'load' });
          if (r === '/') await waitScene(page);
          await wait(1200);
          await settle(page, r === '/' ? 3000 : 1000);
          const h1 = (await page.locator('h1').first().textContent())?.trim();
          const t = await page.evaluate(() => document.documentElement.dataset.theme);
          const ox = await overflow(page);
          check(`[${vp}/${theme}] ${r} renders`, h1 && h1.length > 5 && t === theme, `h1="${h1?.slice(0, 40)}"`);
          check(`[${vp}/${theme}] ${r} no horizontal overflow`, ox <= 0, `overflow=${ox}px`);
          const name = `${vp}-${theme}-${r === '/' ? 'home' : r.slice(1)}`;
          await page.screenshot({ path: path.join(out, `${name}.png`) });
          if (r !== '/') {
            await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.4));
            await wait(1800);
            await settle(page, 600);
            await page.screenshot({ path: path.join(out, `${name}-mid.png`) });
            check(`[${vp}/${theme}] ${r} no overflow after scroll`, (await overflow(page)) <= 0);
          }
        }
        check(`[${vp}/${theme}] no console errors`, errors.length === 0, errors.slice(0, 4).join(' | '));
        await ctx.close();
      }
    }
  }

  // ---------- navigation, deep links, base path, mobile menu ----------
  if (want('nav')) {
    const { ctx, page, errors } = await newPage('desktop');
    await page.goto(url('/faq'), { waitUntil: 'load' });
    await wait(1500);
    check('Deep link renders the right page', (await page.locator('h1').textContent())?.includes('Straight answers'));
    for (const [group, label, p] of [
      ['Discover', 'How it works', '/how-it-works'],
      ['Drivers', 'Everything for drivers', '/drivers'],
      ['Hosts', 'Everything for hosts', '/hosts'],
      ['Safety', 'Safety and trust', '/safety'],
      [null, 'Contact', '/contact'],
      ['About', 'FAQ', '/faq'],
    ]) {
      await navTo(page, group, label);
      await wait(2000);
      check(`Nav "${group ? `${group} › ` : ''}${label}" navigates`, page.url() === url(p), page.url());
    }
    await page.goBack();
    await wait(2000);
    check('Browser back works', page.url() === url('/contact'), page.url());
    await page.locator('.nav-logo').click();
    await wait(2500);
    check('Logo returns home', page.url() === url('/'), page.url());
    const assets = await page.evaluate(() => [...document.querySelectorAll('script[src], link[rel="stylesheet"], link[rel="icon"]')].map((e) => e.getAttribute('src') || e.getAttribute('href')));
    check('Asset URLs use the base path', assets.length >= 3 && assets.every((a) => a.startsWith(base)), assets.join(', '));
    check('Navigation: no console errors', errors.length === 0, errors.slice(0, 4).join(' | '));
    // (the browser logs the expected HTTP 404 for an unknown path, so this runs after the error check)
    await page.goto(url('/no-such-page'), { waitUntil: 'load' });
    await wait(1000);
    check('Unknown route shows the not-found page', /not plugged in/.test((await page.locator('h1').textContent()) || ''));
    await ctx.close();

    const m = await newPage('mobile');
    await m.page.goto(url('/drivers'), { waitUntil: 'load' });
    await wait(1500);
    check('Custom cursor disabled on touch devices', (await m.page.locator('.cursor-bead').count()) === 0);
    await m.page.locator('.menu-btn').click();
    await wait(1400);
    await m.page.screenshot({ path: path.join(out, 'mobile-menu.png') });
    check('Mobile menu opens', (await m.page.locator('.mobile-menu').evaluate((el) => getComputedStyle(el).visibility)) === 'visible');
    await m.page.keyboard.press('Escape');
    await wait(1000);
    check('Mobile menu closes with Escape', (await m.page.locator('.menu-btn').getAttribute('aria-expanded')) === 'false');
    await m.page.locator('.menu-btn').click();
    await wait(1400);
    await m.page.locator('.mobile-menu a', { hasText: 'FAQ' }).click();
    await wait(2500);
    check('Mobile menu navigation works', m.page.url() === url('/faq'), m.page.url());
    await m.ctx.close();
  }

  // ---------- theme toggle persistence ----------
  if (want('theme')) {
    const { ctx, page } = await newPage('desktop', { colorScheme: 'light' });
    await page.goto(url('/safety'), { waitUntil: 'load' });
    await wait(1200);
    await page.locator('.nav .theme-toggle').click();
    await wait(1400);
    const t1 = await page.evaluate(() => document.documentElement.dataset.theme);
    await page.reload({ waitUntil: 'load' });
    await wait(800);
    const t2 = await page.evaluate(() => document.documentElement.dataset.theme);
    check('Theme toggle switches and persists after reload', t1 === 'dark' && t2 === 'dark', `${t1} -> ${t2}`);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    check('Dark theme applies a deep-forest background', bg === 'rgb(4, 25, 26)', bg);
    await ctx.close();
  }

  // ---------- keyboard focus ----------
  if (want('focus')) {
    const { ctx, page } = await newPage('desktop');
    await page.goto(url('/contact'), { waitUntil: 'load' });
    await wait(1200);
    await page.keyboard.press('Tab');
    const first = await page.evaluate(() => document.activeElement?.className);
    check('First Tab reaches the skip link', /skip-link/.test(first || ''), first);
    let outline = '';
    for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
    outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
    check('Focused controls show a visible focus ring', outline && outline !== 'none', outline);
    await ctx.close();
  }

  // ---------- 13. forms ----------
  if (want('forms')) {
    const { ctx, page, errors } = await newPage('desktop');
    await page.goto(url('/contact?form=general'), { waitUntil: 'load' });
    await wait(1500);
    const notice = await page.locator('#form-panel .form-notices').textContent();
    check('Form shows a configuration warning when the Google Sheets URL is missing', /not connected yet.*GOOGLE_SHEETS_WEB_APP_URL/.test(notice), notice.slice(0, 70));
    check('Form shows no privacy notice box; the consent checkbox links to the Privacy Policy', !/Privacy notice|How your details are handled/.test(await page.locator('main').textContent()) && (await page.locator('#form-panel .cf-consent a[href$="privacy.html"], #form-panel label.check a[href$="privacy.html"]').count()) === 1);
    await page.locator('#form-panel form button[type="submit"]').click();
    await wait(600);
    const errs = await page.locator('#form-panel .field-error').count();
    check('Empty submit shows validation errors', errs >= 4, `${errs} errors`);
    await page.fill('#f-general-name', 'Test Rider');
    await page.fill('#f-general-email', 'not-an-email');
    await page.locator('#f-general-email').blur();
    await wait(200);
    check('Invalid email rejected', (await page.locator('#form-panel .field-error', { hasText: 'email' }).count()) === 1);
    await page.fill('#f-general-email', 'rider@example.com');
    await page.selectOption('#f-general-topic', { index: 1 });
    await page.fill('#f-general-message', 'Testing the general enquiry form.');
    await page.locator('#form-panel input[name="consent"]').check();
    await page.locator('#form-panel form button[type="submit"]').dblclick();
    await wait(1500);
    const res = await page.locator('#form-panel .result').first().textContent();
    check('Valid submit without a connection says nothing was sent or saved', /Not sent.*nothing you enter is sent or saved/i.test(res), res.slice(0, 80));
    await page.screenshot({ path: path.join(out, 'form-not-connected.png') });
    for (const t of ['driver', 'host', 'partner']) {
      await page.goto(url(`/contact?form=${t}`), { waitUntil: 'load' });
      await wait(1200);
      const sel = await page.locator('.tab[aria-selected="true"]').getAttribute('data-tab');
      const form = await page.locator('#form-panel form .field').count();
      check(`Contact: ${t} form selected from link and rendered`, sel === t && form >= 4, `${sel}, ${form} fields`);
    }
    check('Forms: no console errors', errors.length === 0, errors.slice(0, 4).join(' | '));
    await ctx.close();
  }

  // ---------- reduced motion ----------
  if (want('reduced')) {
    const { ctx, page, errors } = await newPage('desktop', { reducedMotion: 'reduce' });
    await page.goto(url('/'), { waitUntil: 'load' });
    const mode = await waitScene(page);
    await wait(2500);
    const h = await hero2d(page);
    check('Reduced motion: static 2D scene in its charging state, nothing animating', mode === 'fallback' && h.state === 'static' && h.running === 0 && h.svg && h.pct === '64%', JSON.stringify(h));
    check('Reduced motion: custom cursor off', (await page.locator('.cursor-bead').count()) === 0);
    const op = await page.locator('.hero-title').evaluate((el) => getComputedStyle(el).opacity);
    check('Reduced motion: content visible immediately', op === '1');
    await page.screenshot({ path: path.join(out, 'reduced-motion-home.png') });
    await navTo(page, 'About', 'FAQ');
    await wait(700);
    check('Reduced motion: navigation is instant', page.url() === url('/faq'));
    check('Reduced motion: no console errors', errors.length === 0, errors.slice(0, 4).join(' | '));
    await ctx.close();
  }

  // ---------- V1.2: morphing menu, discovery, sign-in without Firebase, protected dashboard, contact ----------
  if (want('flows')) {
    const { ctx, page, errors } = await newPage('desktop');
    await page.goto(url('/drivers'), { waitUntil: 'load' });
    await wait(1500);
    await page.mouse.move(470, 44);
    const trig = page.locator('.mm-trigger', { hasText: 'Discover' });
    await trig.hover();
    await wait(700);
    check('Menu: hover opens the shared dropdown', (await page.locator('.mm-dd.open').count()) === 1 && (await trig.getAttribute('aria-expanded')) === 'true');
    const w1 = await page.locator('.mm-dd').evaluate((e) => e.style.getPropertyValue('--w'));
    await page.locator('.mm-trigger', { hasText: 'Hosts' }).hover();
    await wait(700);
    const w2 = await page.locator('.mm-dd').evaluate((e) => e.style.getPropertyValue('--w'));
    const same = (await page.locator('.mm-dd').count()) === 1 && (await page.locator('.mm-dd.open').count()) === 1;
    check('Menu: switching morphs one container (no close/reopen)', same && w1 !== w2 && (await page.locator('.mm-panel[data-state="active"]').getAttribute('data-panel')) === 'hosts', `${w1} → ${w2}`);
    await page.keyboard.press('Escape');
    await wait(500);
    check('Menu: Escape closes and returns focus to the trigger', (await page.locator('.mm-dd.open').count()) === 0 && (await page.evaluate(() => document.activeElement?.textContent?.trim())) === 'Hosts');
    await page.locator('.mm-trigger', { hasText: 'Safety' }).click();
    await wait(400);
    await page.mouse.click(700, 700);
    await wait(500);
    check('Menu: outside click closes', (await page.locator('.mm-dd.open').count()) === 0);
    await page.locator('.mm-trigger', { hasText: 'About' }).focus();
    await page.keyboard.press('ArrowDown');
    await wait(500);
    check('Menu: keyboard ArrowDown opens and focuses the first link', (await page.evaluate(() => document.activeElement?.closest('.mm-panel')?.getAttribute('data-panel'))) === 'about');
    const hrefs = await page.$$eval('.mm-panel a', (as) => as.map((a) => a.getAttribute('href')));
    const pages = new Set(['/', '/how-it-works', '/drivers', '/hosts', '/safety', '/faq', '/contact', '/legal', '/dashboard', '/sign-in']);
    const bad = hrefs.filter((h) => !pages.has(('/' + (h || '').slice(base.length)).split(/[?#]/)[0].replace(/\/$/, '') || '/'));
    check('Menu: every link targets an existing page', hrefs.length >= 15 && bad.length === 0, bad.join(', '));

    // discovery (runs in the browser only)
    await page.goto(url('/?nointro'), { waitUntil: 'load' });
    await wait(1500);
    await page.locator('#find').scrollIntoViewIfNeeded();
    await page.locator('#find button[type="submit"]').click();
    await wait(400);
    check('Find: asks for a location first (no silent result)', (await page.locator('#find .composer-error').count()) === 1);
    await page.locator('#find .composer-input').fill('Visakhapatnam');
    await page.locator('#find button[type="submit"]').click();
    await page.waitForSelector('#find .result.is-in', { timeout: 20000 });
    const txt = await page.locator('#find .result').textContent();
    check('Find: focus area result is shown without roadmap labels', /focus area.*No hosts are listed yet/i.test(txt || '') && !/planned|in development/i.test(txt || ''), txt?.slice(0, 120));
    check('Find: never lists hosts or addresses on the website', !/rating|₹|km away from host/i.test(txt || '') && (await page.locator('#find .result li').count()) === 0);
    await page.locator('#find .composer-input').fill('Hyderabad');
    await page.locator('#find button[type="submit"]').click();
    await wait(800);
    check('Find: unknown place is not claimed as covered', /could not match/.test((await page.locator('#find .result').textContent()) || ''));
    await page.locator('#find .cswitch').click();
    await page.locator('#find button[type="submit"]').click();
    await wait(800);
    check('Find: low battery shows the emergency disclaimer', ((await page.locator('#find .result').textContent()) || '').includes(DISCLAIMER));
    check('Trust: unfinished roadmap cards and timeline are removed', (await page.locator('#trust .tcard').count()) === 0 && (await page.locator('#session').count()) === 0);
    const trustText = await page.locator('#trust').innerText();
    check('Trust: no roadmap status labels remain', !/planned|in development|illustrative/i.test(trustText), trustText);

    // sign-in without a Firebase configuration: labelled preview, no fake success
    await page.goto(url('/sign-in'), { waitUntil: 'load' });
    await wait(1200);
    await page.locator('.auth-form button[type="submit"]').click();
    check('Sign-in: validation errors shown', (await page.locator('.ferr').count()) >= 2);
    await page.locator('.auth-form input[type="email"]').fill('driver@example.com');
    await page.locator('.auth-form input[autocomplete="current-password"]').fill('secret123');
    await page.locator('.auth-form button[type="submit"]').click();
    await wait(400);
    const note = (await page.locator('.auth-notice').textContent()) || '';
    check('Sign-in: preview never reports success, hands off to the app', /not signed in/.test(note) && !/welcome back,|signed in successfully/i.test(note));
    for (const r of ['/sign-in/', '/create-account/']) {
      await page.goto(url(r), { waitUntil: 'load' });
      await page.waitForSelector('.auth-form');
      const panel = await page.locator('.auth-panel').innerText();
      check(`${r}: Google and email only; phone sign-in is announced, not offered`, /Continue with Google/.test(panel) && /Phone sign-in will be available soon\./.test(panel) && !/Use mobile number|send code/i.test(panel) && (await page.locator('.auth-panel input[type="tel"]').count()) === 0 && (await page.locator('.social-btn').count()) === 1);
      const boxes = await page.locator('.afield input').evaluateAll((els) => els.map((e) => ({ bg: getComputedStyle(e).backgroundImage, h: e.offsetHeight, w: e.offsetWidth })));
      check(`${r}: email and password boxes look like text boxes`, boxes.length >= 2 && boxes.every((b) => b.bg === 'none' && b.h >= 44 && b.w === boxes[0].w), JSON.stringify(boxes));
    }
    check('Sign-in: admin login not exposed', (await page.locator('a[href*="admin"]').count()) === 0);

    // dashboard: protected (the signed-in dashboard is tested by scripts/verify-auth.mjs)
    await page.goto(url('/dashboard#activity'), { waitUntil: 'load' });
    await page.waitForSelector('.auth-form', { timeout: 20000 });
    check('Dashboard: without sign-in, the sign-in page opens and nothing of the dashboard is shown', page.url().startsWith(url('/sign-in')) && (await page.locator('.dash-main').count()) === 0, page.url());

    // contact
    await page.goto(url('/contact'), { waitUntil: 'load' });
    await wait(1200);
    await page.locator('.cf button[type="submit"]').click();
    await wait(300);
    check('Contact: validation on all required fields', (await page.locator('.cf .ferr').count()) >= 5);
    await page.locator('.cf input[autocomplete="name"]').fill('Test Driver');
    await page.locator('.cf input[type="email"]').fill('driver@example.com');
    await page.locator('.cf .chip', { hasText: 'Safety Concern' }).click();
    check('Contact: safety category shows emergency (112) notice', (await page.locator('.cf-urgent').count()) === 1);
    await page.locator('.cf textarea').fill('Testing the contact form validation path.');
    await page.locator('.cf-consent input').check();
    await page.locator('.cf button[type="submit"]').click();
    await wait(800);
    const live = (await page.locator('.cf').textContent()) || '';
    check('Contact: no fake confirmation without a form endpoint', /Not sent\. .*nothing you enter is sent or saved/.test(live) && (await page.locator('.cf-done').count()) === 0);
    await page.goto(url('/contact?category=safety'), { waitUntil: 'load' });
    await wait(1000);
    check('Footer "Report a Concern" preselects Safety Concern', (await page.locator('.cf .chip[aria-checked="true"]').textContent())?.includes('Safety Concern'));
    check('V1.2 flows: no console errors', errors.length === 0, errors.slice(0, 4).join(' | '));
    await ctx.close();
  }
  if (want('flows')) {
    const { ctx, page, errors } = await newPage('mobile');
    for (const r of ['/sign-in', '/dashboard', '/contact']) {
      await page.goto(url(r), { waitUntil: 'load' });
      await wait(1200);
      check(`Mobile ${r}: no horizontal overflow`, (await overflow(page)) <= 0);
    }
    await page.locator('.menu-btn').click();
    await wait(1600);
    const top = await page.locator('.menu-home').boundingBox();
    check('Mobile menu: grouped sheet starts below the bar (not clipped)', !!top && top.y >= 60, JSON.stringify(top));
    check('Mobile V1.2: no console errors', errors.length === 0, errors.slice(0, 4).join(' | '));
    await ctx.close();
  }

  // ---------- site audit: links, anchors, Play Store, wording, accessible names ----------
  if (want('audit')) {
    const { ctx, page, errors } = await newPage('desktop', { reducedMotion: 'reduce' });
    const links = new Map(); // internal target -> page it was found on
    const pages = {};
    const FORBIDDEN = [/demo mode/i, /₹\s?20\b/, /commission/i, /\bGST\b/, /break-?even/i, /processing fee/i, /host share/i, /host margin/i, /80\s?% share/i, /App Check/i, /coming soon/i, /live check/i, /render\.com/i, /15A\b/, /per session/i, /GREEN PLUG/i];
    for (const r of [...ROUTES, ...STATIC]) {
      const res = await page.goto(url(r === '/' ? '/?nointro&nowebgl' : r), { waitUntil: 'load' });
      await wait(900);
      check(`Audit ${r}: served with HTTP 200`, res.status() === 200, res.status());
      const d = await page.evaluate(() => {
        const text = (id) => id.split(' ').map((i) => document.getElementById(i)?.textContent || '').join(' ');
        const name = (e) => (e.getAttribute('aria-label') || (e.getAttribute('aria-labelledby') && text(e.getAttribute('aria-labelledby'))) || [...(e.labels || [])].map((l) => l.textContent).join(' ') || e.textContent || e.getAttribute('title') || '').trim();
        const all = [...document.querySelectorAll('a[href], button, input, select, textarea')].filter((e) => !e.closest('[aria-hidden="true"], .hp') || e.closest('.mobile-menu'));
        return {
          links: [...document.querySelectorAll('a[href]')].map((a) => ({ href: a.href, text: a.textContent.trim(), target: a.target, rel: a.rel, label: a.getAttribute('aria-label') })),
          unnamed: all.filter((e) => !name(e)).map((e) => e.outerHTML.slice(0, 90)),
          noAlt: [...document.querySelectorAll('img:not([alt])')].length,
          h1: document.querySelectorAll('h1').length,
          dup: [...document.querySelectorAll('[id]')].map((e) => e.id).filter((id, i, a) => a.indexOf(id) !== i),
          title: document.title, lang: document.documentElement.lang, text: document.body.innerText + ' ' + document.body.textContent,
        };
      });
      pages[r] = d;
      check(`Audit ${r}: controls have names, images have alt text, one h1, no duplicate ids`, !d.unnamed.length && !d.noAlt && d.h1 === 1 && !d.dup.length && d.title && d.lang, JSON.stringify([d.unnamed, d.noAlt, d.h1, d.dup]));
      const bad = FORBIDDEN.filter((f) => f.test(d.text)).map(String);
      check(`Audit ${r}: no outdated or internal wording`, !bad.length, bad.join(' '));
      for (const l of d.links) if (l.href.startsWith(origin)) links.set(l.href, r);
      const app = d.links.filter((l) => /get the app/i.test(l.text) || /play\.google/.test(l.href));
      check(`Audit ${r}: every “Get the App” link opens Google Play in a new tab`, app.every((l) => l.href === PLAY && l.target === '_blank' && /noopener/.test(l.rel) && l.label) && (STATIC.includes(r) || app.length >= 2), `${app.length} links`);
      if (!STATIC.includes(r)) check(`Audit ${r}: emergency disclaimer present`, d.text.includes(DISCLAIMER));
    }
    check('Audit: Terms contain the disclaimer and the approved pricing', pages['/terms.html'].text.includes(DISCLAIMER) && pages['/terms.html'].text.includes('₹8–₹12 per kWh (electricity unit)'));
    check('Audit: Privacy covers form data, Google Sheets, purpose, access, deletion, consent and excluded data', [/What the website forms collect/, /private Google Sheet/, /Why we collect it/, /Who can see it/, /delete/, /Consent/, /passwords, one-time codes \(OTPs\), payment details/].every((x) => x.test(pages['/privacy.html'].text)));
    check('Audit: Legal lists every required item', ['Legal owner / company name', 'Official address', 'Support email', 'Copyright owner', 'Logo and brand', 'Data retention period', 'Grievance contact', 'Copyright notice', 'confirmed brand owner', 'Font and icon credits', 'Image and 3D model credits', 'Illustrations and film', 'Open-source libraries', 'Firebase JavaScript SDK', 'Services we use'].every((x) => pages['/legal'].text.includes(x)));
    check('Audit: Privacy names Firebase Authentication, Apps Script and the sign-in token check', [/Firebase Authentication/, /Google Apps Script connector/, /temporary sign-in token/, /Phone number sign-in is not available/].every((x) => x.test(pages['/privacy.html'].text)));
    check('Audit: no link to the removed /preview/ copy', ![...links.keys()].some((l) => /\/preview\//.test(l)));
    check('Audit: account deletion form warns while not connected', await page.goto(url('/delete-account.html')).then(() => page.locator('#config').isVisible()));
    check('Audit: no console errors', errors.length === 0, errors.slice(0, 4).join(' | '));
    const broken = [];
    for (const [href, from] of links) {
      const u = new URL(href);
      const res = await page.request.get(u.origin + u.pathname + u.search);
      if (res.status() !== 200) broken.push(`${from} -> ${href} (${res.status()})`);
      else if (u.hash) {
        await page.goto('about:blank');
        await page.goto(u.origin + u.pathname + (u.pathname === base ? '?nointro&nowebgl' : u.search) + u.hash, { waitUntil: 'load' });
        await wait(700);
        // dashboard hashes select a tab, and signed-out visitors go to the sign-in page
        if (!u.pathname.includes('/dashboard') && !(await page.evaluate((h) => !!document.getElementById(h), u.hash.slice(1)))) broken.push(`${from} -> ${href} (no such section)`);
      }
    }
    check('Audit: every internal link and section anchor resolves', !broken.length, broken.length ? broken.join(' | ') : `${links.size} links`);
    await ctx.close();
  }

  // ---------- 15. WebGL unavailable ----------
  if (want('nowebgl')) {
    const { ctx, page, errors } = await newPage('desktop');
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        if (/webgl/.test(type)) return null;
        return orig.call(this, type, ...rest);
      };
    });
    await page.goto(url('/?nointro'), { waitUntil: 'load' });
    await wait(2500);
    const h = await hero2d(page);
    check('No-WebGL: animated 2D scene shown', h.reason === 'no-webgl' && h.state === 'animated' && h.svg && h.running > 5, JSON.stringify(h));
    check('No-WebGL: page content still works', (await page.locator('.hero-title').count()) === 1 && (await overflow(page)) <= 0);
    await page.screenshot({ path: path.join(out, 'webgl-fallback.png') });
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight / 3));
    await wait(1500);
    check('No-WebGL: the 3D map is never downloaded', (await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => /\/city-/.test(r.name)).length)) === 0);
    await page.locator('.chapter-map').scrollIntoViewIfNeeded();
    await wait(1000);
    check('No-WebGL: the discovery chapter shows the light street map', (await page.locator('.chapter-map').evaluate((el) => el.naturalWidth)) > 0);
    check('No-WebGL: no console errors', errors.length === 0, errors.slice(0, 4).join(' | '));
    await ctx.close();
  }

  // ---------- smooth scrolling: what may move, when, and on which devices ----------
  if (want('smooth')) {
    const device = (memory, cores) => [([m, c]) => {
      Object.defineProperty(navigator, 'deviceMemory', { get: () => m });
      Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => c });
    }, [memory, cores]];
    /** Fine-grained scroll through the whole page, noting what runs meanwhile. */
    const travel = (page) =>
      page.evaluate(async () => {
        const frame = () => new Promise((r) => requestAnimationFrame(r));
        const loops = () => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getTiming().iterations > 1 && a.timeline === document.timeline).length;
        let cls = 0;
        const po = new PerformanceObserver((l) => l.getEntries().forEach((e) => (cls += e.hadRecentInput ? 0 : e.value)));
        po.observe({ type: 'layout-shift' });
        let busy = 0;
        let flagged = 0;
        let hidden = false;
        let n = 0;
        const max = document.documentElement.scrollHeight - innerHeight;
        for (let y = 0; y < max; y += 45) {
          window.scrollTo(0, y);
          await frame();
          await frame();
          if (++n < 3) continue;
          busy = Math.max(busy, loops());
          flagged += document.documentElement.classList.contains('is-scrolling') ? 1 : 0;
          hidden ||= document.querySelector('.nav').classList.contains('is-hidden');
        }
        await new Promise((r) => setTimeout(r, 900));
        const rest = !document.documentElement.classList.contains('is-scrolling');
        window.scrollBy(0, -200);
        await new Promise((r) => setTimeout(r, 500));
        const back = !document.querySelector('.nav').classList.contains('is-hidden');
        po.disconnect();
        return { busy, flagged: flagged / (n - 2), hidden, back, rest, cls: +cls.toFixed(4), stuck: document.querySelectorAll('.m-wait').length, held: [...document.querySelectorAll('[style*="will-change"]')].filter((e) => !e.closest('.nav')).length };
      });
    for (const [name, vp, memory, cores, lite] of [['low-end phone', 'mobile', 2, 4, true], ['mid-range phone', 'mobile', 4, 8, false], ['high-end phone', 'mobile', 8, 8, false], ['desktop', 'desktop', 8, 8, false]]) {
      const { ctx, page, errors } = await newPage(vp, {}, { force3d: false });
      await page.addInitScript(...device(memory, cores));
      for (const r of ['/', '/how-it-works', '/hosts']) {
        await page.goto(url(r === '/' ? (lite ? '/?nointro' : '/?nointro&nowebgl') : r), { waitUntil: 'load' });
        await wait(1200);
        if (r === '/') {
          const s = await page.evaluate(() => ({ lite: document.documentElement.hasAttribute('data-lite'), mode: document.querySelector('.cine').dataset.mode, blur: [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).backdropFilter !== 'none').length, endless: document.getAnimations().filter((a) => a.effect.getTiming().iterations === Infinity).length }));
          check(`Smooth, ${name}: light mode ${lite ? 'on' : 'off'}, 2D hero, no blurred glass, no endless animation`, s.lite === lite && s.mode === 'fallback' && !s.blur && !s.endless, JSON.stringify(s));
        }
        const t = await travel(page);
        check(`Smooth, ${name}, ${r}: loops hold still while scrolling, then rest is reported`, t.busy === 0 && t.flagged > 0.95 && t.rest, JSON.stringify(t));
        check(`Smooth, ${name}, ${r}: header hides on the way down and returns`, t.hidden && t.back);
        check(`Smooth, ${name}, ${r}: no layout shift, nothing left hidden or promoted`, t.cls < 0.01 && t.stuck === 0 && t.held === 0, JSON.stringify(t));
      }
      check(`Smooth, ${name}: no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
      await ctx.close();
    }
    // 3D on a capable device: no frame is drawn while the page moves, and the camera arrives afterwards
    for (const vp of ['desktop', 'mobile']) {
      const { ctx, page } = await newPage(vp);
      await page.goto(url('/?nointro'), { waitUntil: 'load' });
      await waitScene(page);
      await wait(1500);
      const s = await page.evaluate(async () => {
        const count = () => window.__scene.renderer.info.render.frame;
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        window.scrollTo(0, 20);
        await wait(60);
        const from = count();
        for (let i = 1; i <= 40; i++) {
          window.scrollTo(0, 20 + i * 45);
          await wait(16);
        }
        const during = count() - from;
        await wait(4000);
        return { during, after: count() - from - during, scroll: window.__scene.diagnostics().scroll };
      });
      check(`Smooth, 3D hero, ${vp}: paused while scrolling, continues at the new place`, s.during <= 1 && s.after > 0 && s.scroll > 0.2, JSON.stringify(s));
      await page.evaluate(() => window.scrollTo(0, 0));
      await wait(24000);
      const frames = () => page.evaluate(() => window.__scene.renderer.info.render.frame);
      const a = await frames();
      await wait(1500);
      const b = await frames();
      await page.keyboard.press('Shift');
      await wait(2500);
      const c = await frames();
      check(`Smooth, 3D hero, ${vp}: rests after 20 s without input and wakes on the next one`, a === b && c > b, JSON.stringify({ a, b, c }));
      await ctx.close();
    }
  }

  // ---------- 16. Light 2D hero: when it is used, what it costs, and that the hero is never empty ----------
  if (want('light')) {
    // the chunk that holds three.js, found by content because chunk names are hashes
    const assets = path.join(root, 'dist', 'assets');
    const chunk = fs.readdirSync(assets).find((f) => f.endsWith('.js') && fs.readFileSync(path.join(assets, f), 'utf8').includes('PMREM'));
    check('Light hero: the 3D code is a separate file', !!chunk && !/^main/.test(chunk), chunk);
    const THREE_FILES = new RegExp(`${chunk}|\\.glb`);
    const cases = [
      ['low memory', () => Object.defineProperty(navigator, 'deviceMemory', { get: () => 2 }), 'low-end', false],
      ['Data Saver', () => Object.defineProperty(navigator, 'connection', { get: () => ({ saveData: true }) }), 'low-end', false],
      ['software-only WebGL', () => {}, 'low-end', false],
      ['3D ran slowly earlier in the session', () => sessionStorage.setItem('nv-hero-slow', '1'), 'slow', false, true],
    ];
    for (const vp of ['desktop', 'mobile']) {
      for (const [name, init, reason, force3d, capable] of cases) {
        const { ctx, page, errors } = await newPage(vp, {}, { force3d });
        await page.addInitScript(init);
        if (name !== 'software-only WebGL' && name !== 'low memory') await page.addInitScript(() => Object.defineProperty(navigator, 'deviceMemory', { get: () => 8, configurable: true }));
        if (capable) await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }));
        const heavy = [];
        page.on('request', (r) => THREE_FILES.test(r.url()) && heavy.push(r.url()));
        await page.goto(url('/?nointro'), { waitUntil: 'load' });
        await wait(1500);
        const h = await hero2d(page);
        check(`Light hero, ${vp}, ${name}: animated 2D scene, no 3D download`, h.reason === reason && h.state === 'animated' && h.svg && h.running > 5 && !heavy.length, JSON.stringify({ ...h, heavy }));
        if (name === 'low memory') {
          check(`Light hero, ${vp}: loops animate transform and opacity only`, h.props.length > 0 && h.props.every((p) => p === 'transform' || p === 'opacity'), h.props.join(', '));
          check(`Light hero, ${vp}: no sideways scrolling`, (await overflow(page)) <= 0);
          await page.screenshot({ path: path.join(out, `hero2d-${vp}.png`) });
          await page.locator('.hud-replay').click();
          await wait(300);
          check(`Light hero, ${vp}: Replay restarts the plug-in`, (await page.locator('.hud').getAttribute('data-step')) !== 'charging');
          await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
          await wait(500);
          const away = await hero2d(page);
          check(`Light hero, ${vp}: animation pauses when scrolled away`, away.total > 5 && away.running === 0, `${away.running}/${away.total} running`);
          await page.evaluate(() => window.scrollTo(0, 0));
          await wait(500);
          check(`Light hero, ${vp}: animation resumes when back in view`, (await hero2d(page)).running > 5);
        }
        check(`Light hero, ${vp}, ${name}: no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
        await ctx.close();
      }
    }
    // the 3D code cannot be downloaded
    {
      const { ctx, page } = await newPage('desktop');
      await page.route(`**/${chunk}`, (r) => r.abort());
      await page.goto(url('/?nointro'), { waitUntil: 'load' });
      await wait(1500);
      const h = await hero2d(page);
      check('Light hero: takes over when the 3D files fail to load', h.reason === 'load-failed' && h.state === 'animated' && h.svg, JSON.stringify(h));
      await ctx.close();
    }
    // the 3D code is slow: the picture is there meanwhile
    {
      const { ctx, page } = await newPage('desktop');
      await page.route(`**/${chunk}`, () => {});
      await page.goto(url('/?nointro'), { waitUntil: 'commit' });
      await page.waitForSelector('.hero2d');
      await wait(2000);
      const h = await hero2d(page);
      check('Light hero: still picture fills the hero while 3D loads', h.state === 'placeholder' && h.svg, JSON.stringify(h));
      await ctx.close();
    }
    // the graphics context dies, and reduced motion is switched on, while 3D is running
    for (const [name, act, reason, state] of [
      ['3D context is lost', (page) => page.evaluate(() => window.__scene.renderer.forceContextLoss()), 'load-failed', 'animated'],
      ['3D reports it is too slow', (page) => page.evaluate(() => ((window.__force3d = false), window.__scene.onTooSlow())), 'slow', 'animated'],
      ['reduced motion is switched on mid-visit', (page) => page.emulateMedia({ reducedMotion: 'reduce' }), 'reduced-motion', 'static'],
    ]) {
      const { ctx, page, errors } = await newPage('mobile');
      await page.goto(url('/?nointro'), { waitUntil: 'load' });
      const before = await waitScene(page);
      await act(page);
      await page.waitForFunction(() => document.querySelector('.cine')?.dataset.mode === 'fallback', null, { timeout: 60000 });
      await wait(1500);
      const h = await hero2d(page);
      const copy = await page.locator('.hero-copy').evaluate((el) => getComputedStyle(el).opacity);
      check(`Light hero: takes over when ${name}`, before === '3d' && h.reason === reason && h.state === state && h.svg && copy === '1', JSON.stringify(h));
      check(`Light hero: no page errors when ${name}`, !errors.some((e) => /^(pageerror|error)/.test(e)), errors.slice(0, 3).join(' | '));
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}

function q(sel) {
  return sel === '.preview' ? 4000 : 2600;
}

const failed = results.filter((r) => !r.ok);
fs.writeFileSync(path.join(out, `results${ONLY.length ? `-${ONLY.join('-')}` : ''}.json`), JSON.stringify({ base, total: results.length, failed: failed.length, results }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `; ${failed.length} failed` : ''}`);
process.exit(failed.length ? 1 : 0);

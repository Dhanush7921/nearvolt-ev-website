// The account links in the header and the phone menu, in every sign-in state, with the real Firebase SDK against the
// official Firebase Auth emulator. No real account or project is contacted.
// Usage: npm run verify:header   (downloads firebase-tools with npx, or set FIREBASE_BIN to an installed copy)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';

const PROJECT = 'demo-nearvolt';
const PORT = 9098; // not the one of verify:auth, so both can run at the same time
const EMU = `http://127.0.0.1:${PORT}`;
const SHOTS = path.resolve('test-results');
fs.mkdirSync(SHOTS, { recursive: true });
process.env.OUT_DIR = 'dist-header-test';
process.env.BASE_PATH = '/';
execFileSync(process.execPath, ['scripts/build.mjs'], {
  env: { ...process.env, GOOGLE_SHEETS_WEB_APP_URL: '', VITE_FIREBASE_API_KEY: 'test-key', VITE_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`, VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_AUTH_EMULATOR_URL: EMU },
  stdio: 'ignore',
});
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nv-header-'));
const emulators = { auth: { port: PORT, host: '127.0.0.1' }, hub: { port: 4410 }, logging: { port: 4510 }, ui: { enabled: false }, singleProjectMode: false };
fs.writeFileSync(path.join(dir, 'firebase.json'), JSON.stringify({ emulators }));
const [cmd, ...pre] = process.env.FIREBASE_BIN ? [process.env.FIREBASE_BIN] : ['npx', '-y', 'firebase-tools@16'];
const emulator = spawn(cmd, [...pre, 'emulators:start', '--only', 'auth', '--project', PROJECT], { cwd: dir, stdio: 'ignore', detached: true });
for (let i = 0; ; i++) {
  if (await fetch(EMU).then((r) => r.ok, () => false)) break;
  if (i > 240) throw new Error('The Firebase Auth emulator did not start');
  await new Promise((r) => setTimeout(r, 500));
}

const { startPreview } = await import('./preview.mjs');
const require = createRequire(import.meta.url);
let pw;
try {
  pw = require('playwright');
} catch {
  pw = require('/opt/node22/lib/node_modules/playwright');
}
const origin = 'http://localhost:4324';
const server = await startPreview(4324);
const browser = await pw.chromium.launch();
let failed = 0;
let total = 0;
const check = (name, ok, detail = '') => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail !== '' ? `  - ${JSON.stringify(detail)}` : ''}`);
};

/** Stands in for Google's window helper (apis.google.com): reports a chosen Google account when the window opens. */
const GAPI = `(() => {
  const claims = encodeURIComponent(JSON.stringify({ sub: 'g-1', email: 'google.user@example.com', email_verified: true, name: 'Google User' }));
  let handler;
  const open = window.open;
  window.open = (url, ...rest) => {
    const eventId = new URL(url, location.href).searchParams.get('eventId');
    setTimeout(() => handler({ type: 'authEvent', authEvent: { type: 'signInViaPopup', eventId, sessionId: 's', postBody: null, tenantId: null, urlResponse: 'http://localhost/?providerId=google.com&id_token=' + claims } }), 300);
    return open.call(window, 'about:blank', ...rest);
  };
  const frame = { ping: (cb) => (cb(), Promise.resolve()), restyle() {}, register: (_, cb) => (handler = cb), send: (_, __, cb) => setTimeout(() => { try { cb([{ webStorageSupport: true }]); } catch { /* the SDK throws after every answer */ } }) };
  window.gapi = { load: (_, o) => o.callback(), iframes: { CROSS_ORIGIN_IFRAMES_FILTER: 1, Iframe: 1, getContext: () => ({ open: (_, cb) => Promise.resolve(cb(frame)) }) } };
  const cb = new URL(document.currentScript.src).searchParams.get('onload');
  if (cb) window[cb]();
})();`;

const errors = [];
async function open(label, opts = {}) {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 }, ...opts });
  ctx.setDefaultTimeout(15000);
  await ctx.route('https://apis.google.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: GAPI }));
  ctx.on('page', (p) => {
    p.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && errors.push(`${label}: ${m.text()} ${m.location().url}`));
  });
  const page = await ctx.newPage();
  return { ctx, page };
}
const go = (page, p) => page.goto(origin + p, { waitUntil: 'load' });
const at = (page) => page.url().slice(origin.length).replace(/\/(?=$|[?#])/, '');
/** Visible account links in the bar, and all of them in the phone menu. */
const read = () => {
  const text = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => e.getAttribute('aria-label') || e.textContent.trim()).join(' | ');
  const menu = [...document.querySelectorAll('#mobile-menu .menu-account li > *, #mobile-menu a[href$="/sign-in"]')].map((e) => e.textContent.trim());
  return { bar: text('.nav-actions .nav-signin'), menu: [...new Set(menu)].join(' | ') };
};
const expectHeader = async (name, page, bar, menu = bar) => {
  const ok = await page.waitForFunction(`(({ bar, menu }) => bar === ${JSON.stringify(bar)} && menu === ${JSON.stringify(menu)})((${read})())`, null, { timeout: 8000 }).then(() => true, () => false);
  check(name, ok, ok ? '' : await page.evaluate(read));
};
const OUT = 'Sign in';
const PENDING = 'Verify email | Sign out';
const IN = 'Dashboard | Account | Sign out';
const PW = '.auth-form input[autocomplete$="-password"]';
const password = 'Test-pass-1234';
const submit = async (page, email) => {
  await page.fill('.auth-form input[type="email"]', email);
  await page.fill(PW, password);
  await page.click('.auth-form button[type="submit"]');
};
const PAGES = ['/', '/how-it-works', '/drivers', '/hosts', '/safety', '/faq', '/contact', '/legal', '/no-such-page'];
const api = (action, body) => fetch(`${EMU}/identitytoolkit.googleapis.com/v1/accounts:${action}?key=test-key`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
const verifyAll = async () => {
  const { oobCodes } = await (await fetch(`${EMU}/emulator/v1/projects/${PROJECT}/oobCodes`)).json();
  for (const c of oobCodes) await fetch(c.oobLink);
};

async function desktop() {
  const { ctx, page } = await open('desktop');
  const sdk = [];
  await go(page, '/');
  await expectHeader('Signed out: “Sign in”', page, OUT);
  check('Signed out: “Get the App” is there', await page.locator('.nav-cta').isVisible());
  await page.screenshot({ path: path.join(SHOTS, 'header-signed-out.png') });
  const other = await ctx.newPage(); // stays open on a public page during the whole run
  await go(other, '/drivers');

  await go(page, '/create-account');
  await submit(page, 'rider@example.com');
  await expectHeader('Account created, email not confirmed: “Verify email” and “Sign out”, at once', page, PENDING);
  await page.screenshot({ path: path.join(SHOTS, 'header-verify-email.png') });
  await expectHeader('The other open tab follows', other, PENDING);
  await other.click('.nav-actions a.nav-signin');
  await other.waitForSelector('text=Confirm your email.');
  check('“Verify email” opens the confirmation page', at(other) === '/sign-in', at(other));
  await go(other, '/drivers');
  await page.click('.nav-signout');
  await expectHeader('Signing out before confirming: “Sign in” again', page, OUT);
  check('… on the sign-in page, with a message', at(page) === '/sign-in' && /You are signed out/.test(await page.textContent('.auth-msg')), at(page));
  await expectHeader('The other open tab is signed out too', other, OUT);

  await verifyAll();
  await submit(page, 'rider@example.com');
  await expectHeader('Email sign-in: “Dashboard”, “Account” and “Sign out”, at once', page, IN);
  await page.waitForSelector('.dash-main');
  await expectHeader('Dashboard header', page, IN);
  await expectHeader('The other open tab is signed in too', other, IN);
  check('Signed in: “Get the App” is there', await page.locator('.nav-cta').isVisible());
  const tab = () => page.locator('.dash-tab[aria-selected="true"]').innerText();
  await page.click('.nav-account');
  await page.waitForSelector('text=Your account');
  check('“Account” opens the account section', /Account/.test(await tab()) && at(page) === '/dashboard#account', await tab());
  await page.click('.nav-actions a.nav-signin >> nth=0');
  await page.waitForFunction(() => /Overview/.test(document.querySelector('.dash-tab[aria-selected="true"]')?.textContent));
  check('“Dashboard” goes back to the overview', true);

  await page.addInitScript(() => {
    window.__seen = new Set();
    const look = () => {
      for (const e of document.querySelectorAll('.nav-actions .nav-signin')) if (e.checkVisibility({ visibilityProperty: true })) window.__seen.add(e.textContent.trim());
      requestAnimationFrame(look);
    };
    look();
  });
  const wrong = [];
  for (const p of PAGES) {
    await go(page, p);
    await page.waitForFunction(() => document.querySelector('.nav-signout'), null, { timeout: 8000 }).catch(() => {});
    const r = await page.evaluate(read);
    const flash = await page.evaluate(() => window.__seen.has('Sign in'));
    if (r.bar !== IN || r.menu !== IN || flash) wrong.push([p, r, flash]);
  }
  check('Every public page after a full load: signed in, and “Sign in” never flashes', !wrong.length, wrong);
  const fresh = await ctx.newPage();
  await go(fresh, '/faq');
  await expectHeader('A new tab: signed in', fresh, IN);
  await fresh.close();

  await go(page, '/');
  await page.waitForSelector('.nav-signout');
  const fits = [];
  for (const place of ['top', 'scrolled'])
    for (let w = 320; w <= 1500; w += 20) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.evaluate((y) => window.scrollTo(0, y), place === 'top' ? 0 : 200);
      await page.evaluate((c) => (document.querySelector('.nav-inner').style.transition = 'none', document.querySelector('.nav').classList.toggle('is-compact', c)), place !== 'top');
      const bad = await page.evaluate(() => {
        const bar = document.querySelector('.nav-inner').getBoundingClientRect();
        const kids = [...document.querySelectorAll('.nav-logo, .mm-links > li, .nav-actions > *')].filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => e.getBoundingClientRect());
        const gap = Math.min(...kids.slice(1).map((k, i) => k.left - kids[i].right));
        const tall = Math.max(...kids.map((k) => k.height));
        return kids.at(-1).right > bar.right || gap < 0 || tall > bar.height || document.documentElement.scrollWidth > innerWidth ? { over: kids.at(-1).right - bar.right, gap, tall } : null;
      });
      if (bad) fits.push([place, w, bad]);
    }
  check('Signed in: the header fits at every width from 320 to 1500 px', !fits.length, fits);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(SHOTS, 'header-signed-in.png') });

  await expectHeader('Before signing out, the other tab is signed in', other, IN);
  await go(page, '/hosts');
  await page.click('.nav-signout');
  await expectHeader('Sign out on a public page: “Sign in”, at once', page, OUT);
  check('… and the sign-in page opens', at(page) === '/sign-in', at(page));
  await expectHeader('The other tab shows “Sign in” too', other, OUT);
  await page.reload();
  await expectHeader('Still signed out after a refresh', page, OUT);
  const left = await page.evaluate(async () => {
    const db = await new Promise((r) => { const o = indexedDB.open('firebaseLocalStorageDb'); o.onsuccess = () => r(o.result); });
    const keys = await new Promise((r) => { const q = db.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAllKeys(); q.onsuccess = () => r(q.result); });
    db.close();
    return [...keys, ...Object.keys(localStorage)].filter((k) => String(k).includes('authUser'));
  });
  check('No saved session is left in the browser', !left.length, left);
  page.on('request', (r) => /firebase-client/.test(r.url()) && sdk.push(r.url()));
  await go(page, '/drivers');
  await expectHeader('Signed-out visitor on a public page: “Sign in”', page, OUT);
  check('… without downloading the Firebase SDK', !sdk.length, sdk);
  await page.goBack();
  await go(page, '/dashboard');
  await page.waitForSelector('.auth-form');
  await expectHeader('The dashboard is closed again', page, OUT);
  await ctx.close();
}

async function google() {
  const { ctx, page } = await open('google', { colorScheme: 'dark' });
  await go(page, '/sign-in');
  await page.locator('.social-btn', { hasText: 'Continue with Google' }).click();
  await expectHeader('Google sign-in: “Dashboard”, “Account” and “Sign out”, at once', page, IN);
  await page.waitForSelector('.dash-main');
  await page.reload();
  await expectHeader('Google: the same after a refresh', page, IN);
  await page.click('.nav-signout');
  await expectHeader('Google: sign out on the dashboard shows “Sign in”', page, OUT);
  await page.waitForSelector('.auth-form');
  check('… and opens the sign-in page', at(page).startsWith('/sign-in') && (await page.locator('.dash-main').count()) === 0, at(page));
  await ctx.close();
}

async function phone() {
  const email = 'phone@example.com';
  const { idToken } = await api('signUp', { email, password, returnSecureToken: true });
  // Animations are on here: the menu has its own opening motion.
  const { ctx, page } = await open('phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'no-preference' });
  const menuOpen = async () => {
    await page.evaluate(() => window.scrollTo(0, 0)); // the header hides while scrolling down
    await page.waitForTimeout(800);
    await page.click('.menu-btn');
    await page.waitForTimeout(1800);
  };
  const shown = () => page.evaluate(() => [...document.querySelectorAll('#mobile-menu .menu-account li > *, #mobile-menu a[href$="/sign-in"]')].filter((e) => { const i = e.querySelector('.menu-link-inner').getBoundingClientRect(); const b = e.getBoundingClientRect(); return Math.abs(i.top - b.top) < 12 && getComputedStyle(e).visibility === 'visible' && b.height >= 36; }).map((e) => e.textContent.trim()).join(' | '));
  await go(page, '/?nointro');
  await expectHeader('Phone, signed out: “Sign in” in the header and the menu', page, OUT);
  await menuOpen();
  check('Phone menu, signed out: “Sign in” and “Get the App” can be seen', (await shown()) === OUT && (await page.locator('.menu-foot .btn').isVisible()), await shown());
  await page.locator('#mobile-menu a[href$="/sign-in"]').click();
  await page.waitForSelector('.auth-form');
  await submit(page, email);
  await expectHeader('Phone, email not confirmed: “Sign out” in the header, both in the menu', page, 'Sign out', PENDING);
  await menuOpen();
  check('Phone menu, email not confirmed: both can be seen', (await shown()) === PENDING, await shown());
  await page.click('.menu-btn');
  await page.waitForTimeout(900);
  await api('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken });
  await verifyAll();
  await page.locator('.auth-submit').click();
  await expectHeader('Phone, signed in: “Sign out” in the header, all three in the menu', page, 'Sign out', IN);
  await page.waitForSelector('.dash-main');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(SHOTS, 'header-phone-signed-in.png') });
  await menuOpen();
  check('Phone menu, signed in: all three can be seen', (await shown()) === IN, await shown());
  await page.screenshot({ path: path.join(SHOTS, 'header-phone-menu.png') });
  await page.locator('.menu-account a', { hasText: 'Account' }).click();
  await page.waitForSelector('text=Your account');
  await page.waitForTimeout(1200);
  check('Phone menu: “Account” opens the account section and closes the menu, also from the dashboard', at(page) === '/dashboard#account' && !(await page.locator('#mobile-menu').isVisible()), at(page));
  await menuOpen();
  await page.click('.menu-signout');
  await expectHeader('Phone menu: sign out shows “Sign in” everywhere', page, OUT);
  await page.waitForSelector('.auth-form');
  await page.waitForTimeout(1200);
  check('… the menu closes and the sign-in page opens', at(page).startsWith('/sign-in') && !(await page.locator('#mobile-menu').isVisible()) && !(await page.evaluate(() => document.documentElement.classList.contains('menu-open'))), at(page));
  check('Phone: no sideways scrolling', (await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
  await ctx.close();
}

const part = async (name, job) => {
  try {
    await job();
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name} stopped: ${e.message}`);
  }
};
await Promise.all([part('desktop', desktop), part('google', google), part('phone', phone)]);
// The unknown address answers 404 on purpose; WebGL notices come from the test browser.
const real = errors.filter((e) => !/no-such-page|favicon/.test(e));
check('No console or page errors', !real.length, real);
await browser.close();
server.close();
try {
  process.kill(-emulator.pid, 'SIGINT');
} catch {
  /* already stopped */
}
console.log(`\n${total - failed}/${total} header checks passed`);
process.exit(failed ? 1 : 0);

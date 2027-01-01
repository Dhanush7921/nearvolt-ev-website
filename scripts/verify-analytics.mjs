// Google Analytics test. Serves a build with a made-up measurement ID as https://nearvoltev.com inside the test browser,
// with simulated answers from Google (tag script, sign-in, form script), and reads what the site hands to the Google tag.
// Nothing leaves this computer. Usage: npm run verify:analytics
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const ID = 'G-TEST000001';
const SHEETS = 'https://script.google.com/macros/s/TEST_DEPLOYMENT/exec';
process.env.OUT_DIR = 'dist-test/analytics';
process.env.BASE_PATH = '/';
const FIREBASE = { VITE_FIREBASE_API_KEY: 'fake-key', VITE_FIREBASE_AUTH_DOMAIN: 'fake.example', VITE_FIREBASE_PROJECT_ID: 'fake', VITE_FIREBASE_APP_ID: 'fake' };
const build = (id) => execFileSync(process.execPath, ['scripts/build.mjs'], { env: { ...process.env, ...FIREBASE, GOOGLE_SHEETS_WEB_APP_URL: SHEETS, VITE_GA_MEASUREMENT_ID: id }, stdio: 'ignore' });
build(ID);
const { startPreview } = await import('./preview.mjs');
const require = createRequire(import.meta.url);
let pw;
try {
  pw = require('playwright');
} catch {
  pw = require('/opt/node22/lib/node_modules/playwright');
}
const LOCAL = 'http://localhost:4326';
const LIVE = 'https://nearvoltev.com';
const server = await startPreview(4326);
const browser = await pw.chromium.launch();
let failed = 0;
let total = 0;
const check = (name, ok, detail) => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail !== undefined ? `  - ${JSON.stringify(detail)}` : ''}`);
};
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const EMAIL = 'rider@example.com';
const PASSWORD = 'hunter2hunter2';
const UID = 'uid-secret-123';
const now = Math.floor(Date.now() / 1000);
const TOKEN = `${b64({ alg: 'none' })}.${b64({ sub: UID, user_id: UID, email: EMAIL, email_verified: true, iat: now, exp: now + 3600, aud: 'fake' })}.x`;
// Parts of the real script with the Google Analytics switches off and on.
const SAFE = '"vtp_enableHistoryEvents":false,"vtp_isAutoEnabled":false';
const UNSAFE = { 'Enhanced measurement': '"vtp_enableHistoryEvents":true', 'site search': '{"function":"__ccd_em_site_search"}', 'automatic user-provided data': '{"function":"__ogt_1p_data_v2","vtp_isAutoEnabled":true}' };
const PRIVATE = /example\.com|%40|@|98765|43210|Test Rider|Test message|hunter2|uid-secret|eyJ/i;

async function open(url, { host = LIVE, referer, gpc, tag = SAFE } = {}) {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 }, ignoreHTTPSErrors: true });
  if (gpc) await ctx.addInitScript(() => Object.defineProperty(navigator, 'globalPrivacyControl', { value: true }));
  const google = [];
  const errors = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await ctx.route(/^https:/, async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const json = (o) => route.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(o) });
    if (u.origin === host) return route.fulfill({ response: await route.fetch({ url: LOCAL + u.pathname + u.search }) });
    if (/google-analytics|googletagmanager/.test(u.hostname)) {
      google.push(req.url());
      // Stands in for gtag.js: sets its cookies, as the real one does after consent.
      return route.fulfill({ contentType: 'text/javascript', headers: cors, body: `/* ${tag} */document.cookie='_ga=GA1.1.1.1; Path=/; Secure';document.cookie='_ga_TEST000001=GS1; Path=/; Domain=nearvoltev.com';` });
    }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (/accounts:signInWithPassword/.test(u.pathname)) return json({ localId: UID, email: EMAIL, idToken: TOKEN, refreshToken: 'r', expiresIn: '3600', registered: true });
    if (/accounts:lookup/.test(u.pathname)) return json({ users: [{ localId: UID, email: EMAIL, emailVerified: true, providerUserInfo: [{ providerId: 'password', email: EMAIL }] }] });
    if (req.url() === SHEETS) {
      const b = JSON.parse(req.postData());
      return json(b.form === 'profile-get' ? { ok: true } : b.form === 'profile-save' ? { ok: true, profile: { ...b, status: 'Active' } } : { ok: true });
    }
    return route.abort();
  });
  await ctx.route('https://play.google.com/**', (r) => r.fulfill({ body: 'store' }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(host + url, { waitUntil: 'load', referer });
  await page.waitForTimeout(500);
  const layer = () => page.evaluate(() => (window.dataLayer || []).map((a) => Array.from(a)));
  const events = async (name) => (await layer()).filter((a) => a[0] === 'event' && (!name || a[1] === name)).map((a) => (name ? a[2] : a[1]));
  const go = async (path) => {
    await page.evaluate((p) => [...document.querySelectorAll('a')].find((a) => a.getAttribute('href') === p).click(), path);
    await page.waitForTimeout(400);
  };
  return { ctx, page, google, errors, layer, events, go, bar: page.locator('.choice-bar'), allow: () => page.click('.choice-bar button:has-text("Allow")') };
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Independent visits, three at a time.
const visits = [
  async () => {
    const t = await open('/?nointro&nowebgl');
    await t.go('/drivers');
    const cookies = (await t.ctx.cookies()).length;
    check('Before a choice: bar shown, no Google request, no cookie, nothing recorded', (await t.bar.isVisible()) && !t.google.length && !cookies && same(await t.layer(), []));
    await t.page.click('.choice-bar button:has-text("No thanks")');
    await t.go('/hosts');
    check('No thanks: bar gone, still no Google request, cookie or event', !(await t.bar.count()) && !t.google.length && !(await t.ctx.cookies()).length && same(await t.layer(), []));
    await t.page.reload();
    await t.page.waitForTimeout(400);
    check('No thanks is remembered', !(await t.bar.count()) && !t.google.length);
    await t.ctx.close();
  },
  async () => {
    const t = await open(`/drivers?utm_source=insta&utm_medium=social&utm_campaign=${EMAIL}&email=${EMAIL}#compat-title`, { referer: 'https://l.instagram.com/?u=someone%40example.com' });
    await t.allow();
    await t.page.waitForFunction(() => document.cookie.includes('_ga'));
    const layer = await t.layer();
    const set = layer.findIndex((a) => a[0] === 'set');
    const given = layer[set][1];
    check('Allow: consent is denied by default, then only analytics is granted', same(layer[0], ['consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }]) && same(layer[1], ['consent', 'update', { analytics_storage: 'granted' }]), layer.slice(0, 2));
    check('Before the tag starts: no automatic page view, no advertising features, 180-day cookies for this host only', set < layer.findIndex((a) => a[0] === 'js') && given.send_page_view === false && given.allow_google_signals === false && given.allow_ad_personalization_signals === false && given.cookie_domain === 'none' && given.cookie_expires === 180 * 86400 && same(layer.find((a) => a[0] === 'config'), ['config', ID]), layer);
    check('The tag script is asynchronous and added once', t.google.length === 2 && t.google.every((u) => u.endsWith(`/gtag/js?id=${ID}`)) && (await t.page.locator('script[src*="googletagmanager"]').count()) === 1 && (await t.page.evaluate(() => document.querySelector('script[src*="googletagmanager"]').async)), t.google);
    const first = (await t.events('page_view'))[0];
    check('First page view: clean address, safe campaign tags only, referrer without its query', same(first, { page_location: `${LIVE}/drivers/?utm_source=insta&utm_medium=social`, page_referrer: 'https://l.instagram.com/', page_title: 'EV Charging for Drivers in Visakhapatnam | NEARVOLT EV' }), first);
    await t.go('/hosts');
    await t.go('/hosts');
    await t.go('/safety#privacy');
    await t.page.evaluate(() => (location.hash = 'equipment'));
    await t.page.waitForTimeout(200);
    await t.page.goBack();
    await t.page.goBack();
    await t.page.waitForTimeout(300);
    const views = (await t.events('page_view')).map((e) => e.page_location.replace(LIVE, ''));
    check('SPA: one page view per page, none for hashes or repeated clicks, Back counted', same(views, ['/drivers/?utm_source=insta&utm_medium=social', '/hosts/', '/safety/', '/hosts/']), views);
    const sw = t.page.locator('.setting:has-text("Visit analytics")');
    check('Footer switch is on', (await sw.getAttribute('aria-checked')) === 'true');
    await sw.click();
    const n = (await t.events()).length;
    await t.go('/faq');
    check('Switching off: tag disabled, cookies deleted, nothing more recorded', (await t.page.evaluate((id) => window[`ga-disable-${id}`], ID)) === true && !(await t.ctx.cookies()).length && (await t.events()).length === n && same((await t.layer()).at(-1), ['consent', 'update', { analytics_storage: 'denied' }]));
    check('No script errors', !t.errors.length, t.errors);
    await t.ctx.close();
  },
  async () => {
    const t = await open('/?nointro&nowebgl');
    await t.allow();
    await t.page.evaluate(() => {
      const a = [...document.querySelectorAll('a[href^="https://play.google.com"]')].at(-1);
      a.querySelector('*').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    check('App download click', same(await t.events('app_download_click'), [{ listing: 'not_public' }]), await t.events('app_download_click'));
    await t.go('/contact?form=driver');
    const submit = '#form-panel form button[type="submit"]';
    await t.page.click(submit);
    check('A form that is not valid records nothing', same(await t.events('early_access_signup'), []));
    await t.page.fill('#f-driver-name', 'Test Rider');
    await t.page.fill('#f-driver-email', EMAIL);
    await t.page.fill('#f-driver-phone', '+91 98765 43210');
    await t.page.selectOption('#f-driver-city', 'Visakhapatnam');
    await t.page.check('#form-panel input[value="Electric car"]', { force: true });
    await t.page.fill('#f-driver-needs', 'Test message');
    await t.page.check('#form-panel input[name="consent"]');
    await t.page.dblclick(submit);
    await t.page.waitForSelector('#form-panel .result[data-kind="saved"]');
    check('Driver early access: once after the save, role only', same(await t.events('early_access_signup'), [{ role: 'driver' }]), await t.events('early_access_signup'));
    await t.page.goto(`${LIVE}/contact?form=host`);
    await t.page.fill('#f-host-name', 'Test Rider');
    await t.page.fill('#f-host-email', EMAIL);
    await t.page.fill('#f-host-phone', '9876543210');
    for (const [k, v] of [['city', 'Visakhapatnam'], ['property', 'Independent house'], ['chargerType', 'Other EV charger'], ['availability', 'Any time'], ['permissionStatus', 'I own the property']]) await t.page.selectOption(`#f-host-${k}`, v);
    await t.page.check('#form-panel input[name="consent"]');
    await t.page.click(submit);
    await t.page.waitForSelector('#form-panel .result[data-kind="saved"]');
    check('Host interest: once, role only', same(await t.events('early_access_signup'), [{ role: 'host' }]), await t.events());
    await t.page.fill('.cf input[autocomplete="name"]', 'Test Rider');
    await t.page.fill('.cf input[type="email"]', EMAIL);
    await t.page.click('.cf .chip:has-text("Technical Support")');
    await t.page.fill('.cf textarea', 'Test message for contact');
    await t.page.check('.cf-consent input');
    await t.page.dblclick('.cf-submit');
    await t.page.waitForSelector('.cf-done');
    check('Contact message: once, no details', same(await t.events('contact_submit'), [{}]), await t.events());
    check('Forms: nothing private in any analytics value', !PRIVATE.test(JSON.stringify(await t.layer())));
    await t.ctx.close();
  },
  async () => {
    const t = await open('/create-account?next=/dashboard');
    await t.allow();
    await t.page.click('.seg-btn:has-text("Sign In")');
    await t.page.fill('input[type="email"]', EMAIL);
    await t.page.fill('input[autocomplete="current-password"]', PASSWORD);
    await t.page.click('.auth-submit');
    await t.page.waitForURL('**/dashboard');
    await t.page.waitForTimeout(600);
    check('Sign-in: once, method only', same(await t.events('login'), [{ method: 'email' }]), await t.events());
    const views = (await t.events('page_view')).map((e) => e.page_location.replace(LIVE, ''));
    check('Account pages: one page view each, without their query', same(views, ['/create-account/', '/sign-in/', '/dashboard/']), views);
    await t.page.goto(`${LIVE}/create-account`);
    await t.page.waitForSelector('[data-testid="profile-form"]');
    check('A kept session is not counted as a sign-in', same(await t.events('login'), []));
    await t.page.check('input[name="role"][value="Driver and host"]', { force: true });
    await t.page.fill('input[name="name"]', 'Test Rider');
    await t.page.fill('input[name="phone"]', '9876543210');
    await t.page.selectOption('select[name="city"]', 'Visakhapatnam');
    await t.page.selectOption('select[name="vehicleType"]', 'Electric car');
    await t.page.check('input[name="consent"]');
    await t.page.click('.auth-submit');
    await t.page.waitForFunction(() => window.dataLayer.some((a) => a[1] === 'sign_up'));
    check('Registration: once when the first profile is saved, role only', same(await t.events('sign_up'), [{ role: 'driver_and_host' }]), await t.events());
    check('Accounts: nothing private in any analytics value', !PRIVATE.test(JSON.stringify(await t.layer())), await t.layer());
    await t.ctx.close();
  },
  ...Object.entries(UNSAFE).map(([name, tag]) => async () => {
    const t = await open('/drivers', { tag });
    await t.allow();
    await t.page.waitForTimeout(3500);
    await t.go('/hosts');
    check(`${name} switched on in Google Analytics: Google's script is not run, no cookie`, t.google.length === 1 && !(await t.page.locator('script[src*="googletagmanager"]').count()) && !(await t.ctx.cookies()).length, t.google);
    await t.ctx.close();
  }),
  async () => {
    const t = await open(`/reset/${EMAIL}`);
    await t.allow();
    const views = await t.events('page_view');
    check('Unknown address: recorded as /404, never as typed', views.length === 1 && views[0].page_location === `${LIVE}/404` && !PRIVATE.test(JSON.stringify(await t.layer())), views);
    await t.ctx.close();
  },
  ...['https://admin.nearvoltev.com', 'https://admin-staging.nearvoltev.com', 'https://nearvolt-ev-v14-staging.web.app'].map((host) => async () => {
    const t = await open('/?nointro&nowebgl', { host });
    await t.page.evaluate(() => localStorage.setItem('nv-analytics', 'granted'));
    await t.page.reload();
    await t.page.waitForTimeout(600);
    check(`${host}: off, even with a stored "allow"`, (await t.page.locator('.footer').count()) === 1 && !(await t.bar.count()) && !(await t.page.locator('.setting:has-text("Visit analytics")').count()) && !t.google.length && same(await t.layer(), []));
    await t.ctx.close();
  }),
  async () => {
    const page = await browser.newPage();
    const google = [];
    page.on('request', (r) => /googletagmanager|google-analytics/.test(r.url()) && google.push(r.url()));
    await page.goto(`${LOCAL}/?nointro&nowebgl`);
    await page.waitForTimeout(600);
    check('localhost: off', !(await page.locator('.choice-bar').count()) && !google.length);
    await page.close();
    const t = await open('/?nointro&nowebgl', { gpc: true });
    check('Global Privacy Control counts as "No thanks"', !(await t.bar.count()) && !t.google.length);
    await t.ctx.close();
  },
  async () => {
    if (!process.env.SHOTS) return;
    fs.mkdirSync(process.env.SHOTS, { recursive: true });
    for (const [name, width, height, theme] of [['desktop-light', 1440, 900, 'light'], ['desktop-dark', 1440, 900, 'dark'], ['phone-light', 390, 844, 'light'], ['phone-small-dark', 320, 640, 'dark']]) {
      const t = await open('/?nointro&nowebgl');
      await t.page.setViewportSize({ width, height });
      await t.page.evaluate((v) => localStorage.setItem('gpev-theme', v), theme);
      await t.page.reload();
      await t.page.waitForTimeout(1500);
      const wide = await t.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(`${name}: bar fits, no sideways scrolling`, wide <= 0 && (await t.bar.boundingBox()).width <= width - 20, wide);
      await t.page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
      await t.ctx.close();
    }
  },
];
try {
  await Promise.all([0, 1, 2].map(async () => {
    for (let run; (run = visits.shift()); ) await run().catch((e) => check(`a visit stopped: ${e.message.split('\n')[0]}`, false));
  }));
  const read = (f) => fs.readFileSync(`${process.env.OUT_DIR}/${f}`, 'utf8');
  check('Privacy Policy 1.4 describes the analytics', /id="analytics"/.test(read('privacy.html')) && /version 1\.4/.test(read('privacy.html')) && !/<!--\/?ga/.test(read('privacy.html')));
  for (const id of ['', 'YOUR_GA4_ID', 'PLACEHOLDER_GA4_MEASUREMENT_ID']) {
    build(id);
    const t = await open('/?nointro&nowebgl');
    check(`ID "${id}": no bar, no Google request, unchanged Privacy Policy`, !(await t.bar.count()) && !t.google.length && !/Google Analytics|<!--\/?ga/.test(read('privacy.html')) && /version 1\.3/.test(read('privacy.html')));
    await t.ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`\n${total - failed}/${total} analytics checks passed`);
process.exit(failed ? 1 : 0);

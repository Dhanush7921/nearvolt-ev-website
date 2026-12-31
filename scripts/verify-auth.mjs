// End-to-end test of website sign-in: the real Firebase SDK against the official Firebase Auth emulator, and the real
// google-apps-script/Code.gs on a simulated sheet. No real account, project or sheet is contacted.
// Usage: npm run verify:auth   (downloads firebase-tools with npx, or set FIREBASE_BIN to an installed copy)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { loadScript } from '../tests/sheets-mock.mjs';

const PROJECT = 'demo-nearvolt';
const EMU = 'http://127.0.0.1:9099';
const SHEETS_URL = 'https://script.google.com/macros/s/TEST_DEPLOYMENT/exec';
const SHOTS = path.resolve('test-results');
fs.mkdirSync(SHOTS, { recursive: true });
process.env.OUT_DIR = 'dist-auth-test';
process.env.BASE_PATH = '/';
const buildEnv = { ...process.env, GOOGLE_SHEETS_WEB_APP_URL: SHEETS_URL, VITE_FIREBASE_API_KEY: 'test-key', VITE_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`, VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_AUTH_EMULATOR_URL: EMU };
// Two builds: mobile number sign-in on (only ever against the emulator), and off as on the live site.
execFileSync(process.execPath, ['scripts/build.mjs'], { env: { ...buildEnv, VITE_ENABLE_PHONE_AUTH: 'true' }, stdio: 'ignore' });
execFileSync(process.execPath, ['scripts/build.mjs'], { env: { ...buildEnv, VITE_ENABLE_PHONE_AUTH: 'false', OUT_DIR: 'dist-auth-test-off' }, stdio: 'ignore' });
const offServer = spawn(process.execPath, ['scripts/preview.mjs'], { env: { ...process.env, OUT_DIR: 'dist-auth-test-off', PORT: '4324' }, stdio: 'ignore' });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nv-auth-'));
fs.writeFileSync(path.join(dir, 'firebase.json'), JSON.stringify({ emulators: { auth: { port: 9099, host: '127.0.0.1' }, ui: { enabled: false }, singleProjectMode: false } }));
const [cmd, ...pre] = process.env.FIREBASE_BIN ? [process.env.FIREBASE_BIN] : ['npx', '-y', 'firebase-tools@16'];
const emulator = spawn(cmd, [...pre, 'emulators:start', '--only', 'auth', '--project', PROJECT], { cwd: dir, stdio: 'ignore', detached: true });
for (let i = 0; ; i++) {
  if (await fetch(EMU).then((r) => r.ok, () => false)) break;
  if (i > 120) throw new Error('The Firebase Auth emulator did not start');
  await new Promise((r) => setTimeout(r, 1000));
}
const codes = async (type) => (await (await fetch(`${EMU}/emulator/v1/projects/${PROJECT}/oobCodes`)).json()).oobCodes?.filter((c) => c.requestType === type) ?? [];

const { startPreview } = await import('./preview.mjs');
const require = createRequire(import.meta.url);
let pw;
try {
  pw = require('playwright');
} catch {
  pw = require('/opt/node22/lib/node_modules/playwright');
}
const origin = 'http://localhost:4323';
const server = await startPreview(4323);
const browser = await pw.chromium.launch();
let failed = 0;
let total = 0;
const check = (name, ok, detail = '') => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail !== '' ? `  - ${JSON.stringify(detail)}` : ''}`);
};

const script = loadScript({
  props: { FIREBASE_WEB_API_KEY: 'test-key', FIREBASE_PROJECT_ID: PROJECT },
  firebase: (idToken) => {
    const out = execFileSync('curl', ['-s', '--noproxy', '*', '-w', '\n%{http_code}', '-H', 'Content-Type: application/json', '-d', JSON.stringify({ idToken }), `${EMU}/identitytoolkit.googleapis.com/v1/accounts:lookup?key=test-key`], { encoding: 'utf8' });
    const cut = out.lastIndexOf('\n');
    return { status: Number(out.slice(cut + 1)), body: JSON.parse(out.slice(0, cut)) };
  },
});
const sheet = { v: 'ok' };
const rows = () => (script.sheets.get('User Profiles')?.rows ?? []).slice(1).map((r) => r.slice(1));

async function open(opts = {}) {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 }, ...opts });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await ctx.route('https://apis.google.com/**', (r) => r.abort());
  await ctx.route('https://www.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: 'maps' }));
  // Stands in for Google's reCAPTCHA script, which must never see the emulator's fake key. The website itself has no
  // switch that turns reCAPTCHA off: these checks have to press the box like a person does.
  await ctx.route('https://www.google.com/recaptcha/**', (r) => (sms.captcha === 'blocked' ? r.abort() : r.fulfill({ contentType: 'text/javascript', body: CAPTCHA })));
  await ctx.route(/accounts:(sendVerificationCode|signInWithPhoneNumber)/, (r) => {
    if (r.request().method() === 'OPTIONS') return r.continue();
    const step = /send/.test(r.request().url()) ? 'send' : 'verify';
    const body = r.request().postDataJSON();
    sms.calls.push({ step, body });
    const fail = sms[step];
    if (!fail) return r.continue();
    if (fail === 'offline') return r.abort();
    return r.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ error: { code: 400, message: fail } }) });
  });
  await ctx.route(SHEETS_URL, async (route) => {
    if (sheet.v === 'offline') return route.abort();
    const reply = script.post(route.request().postData());
    return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(reply) });
  });
  return { ctx, page, errors, go: (p) => page.goto(origin + p, { waitUntil: 'load' }), at: () => page.url().slice(origin.length).replace(/\/(?=$|[?#])/, '') };
}
/** What the header (or the phone menu) offers: account link, sign out, and whether they can be seen. */
const bar = (page) => page.locator('.nav-actions .nav-signin').evaluateAll((els) => els.filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => e.textContent.trim()).join(' | '));
const menu = (page) => page.locator('#mobile-menu :is(.menu-account, section[aria-label^="Contact"]) li').evaluateAll((els) => els.map((e) => e.textContent.trim()).join(' | '));
const barIs = (page, want) => page.waitForFunction((w) => [...document.querySelectorAll('.nav-actions .nav-signin')].filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => e.textContent.trim()).join(' | ') === w, want).then(() => true, () => false);
const MAPS = 'https://www.google.com/maps/search/?api=1&query=';
const sms = { captcha: 'ok', send: '', verify: '', calls: [] };
const CAPTCHA = `(() => { const boxes = []; window.grecaptcha = {
  render(el, p) { const b = document.createElement('button'); b.type = 'button'; b.className = 'fake-captcha'; b.style.cssText = 'width:' + (p.size === 'compact' ? 164 : 304) + 'px;height:' + (p.size === 'compact' ? 144 : 78) + 'px'; b.textContent = 'Test reCAPTCHA (' + p.size + ', ' + p.theme + ')'; b.onclick = () => { boxes[b.i].token = 'test-token'; p.callback('test-token'); }; b.oncontextmenu = (e) => { e.preventDefault(); p['error-callback'](); }; b.i = boxes.push({ token: '' }) - 1; el.append(b); return b.i; },
  getResponse: (i) => boxes[i].token, reset: (i) => { boxes[i].token = ''; }, execute() {} };
  const cb = new URL(document.currentScript.src).searchParams.get('onload'); setTimeout(() => window[cb]()); })();`;
const lastSms = async () => (await (await fetch(`${EMU}/emulator/v1/projects/${PROJECT}/verificationCodes`)).json()).verificationCodes?.at(-1);
/** Fictional numbers only. The emulator sends no SMS; +1 555 01xx numbers are reserved for fiction. */
const FICTIONAL = '+16505550101';
/** Mobile number sign-in from the empty form to the dashboard and out again. */
async function phoneChecks(o, label, shot) {
  const { page, errors } = o;
  const cc = page.getByLabel('Country code');
  const nr = page.getByLabel('Mobile number', { exact: true });
  const otp = page.getByLabel('Verification code');
  const press = (name) => page.locator('.auth-form').getByRole('button', { name, exact: true }).click();
  const box = page.locator('.fake-captcha');
  const said = async (re, kind = 'error') => page.waitForFunction(([src, k]) => [...document.querySelectorAll(`.auth-msg[data-kind="${k}"]`)].some((e) => new RegExp(src).test(e.textContent)), [re.source, kind], { timeout: 12000 }).then(() => true, () => false);
  const stored = () => page.evaluate(() => JSON.stringify([location.href, { ...localStorage }, { ...sessionStorage }, document.cookie]));
  Object.assign(sms, { captcha: 'ok', send: '', verify: '', calls: [] });
  await o.go('/sign-in');
  await page.waitForSelector('.auth-form');
  check(`${label}: Google, mobile number and email are all offered`, (await page.locator('.social-btn').allInnerTexts()).map((t) => t.trim()).join() === 'Continue with Google,Use mobile number' && (await page.locator('.auth-form input[type="email"]').count()) === 1);
  await page.locator('.social-btn', { hasText: 'Use mobile number' }).click();
  check(`${label}: starts with +91, the number box in focus and the SMS notice`, (await cc.inputValue()) === '+91' && (await nr.evaluate((e) => e === document.activeElement)) && (await page.locator('.auth-form').innerText()).includes('By continuing, you may receive an SMS verification code. Standard messaging rates may apply.'));
  await page.screenshot({ path: path.join(SHOTS, shot.replace('.png', '-number.png')) });
  const wrong = [];
  for (const [c, n, want] of [['+91', '', /Enter your mobile number/], ['+91', '12345', /10-digit Indian/], ['+91', '55555 55555', /10-digit Indian/], ['abc', '6505550101', /country code like \+91/], ['+1', '650-CALL-ME', /digits only/], ['+1', '123', /not a complete/]]) {
    await cc.fill(c);
    await nr.fill(n);
    await press('Send code');
    if (!want.test(await page.locator('.auth-form .ferr').innerText().catch(() => ''))) wrong.push([c, n]);
  }
  check(`${label}: wrong numbers are refused before anything is sent`, !wrong.length && !sms.calls.length && !(await box.count()), wrong);
  await cc.fill('+1');
  await nr.fill('(650) 555-0101');
  sms.captcha = 'blocked';
  await press('Send code');
  check(`${label}: a blocked reCAPTCHA is explained and nothing is sent`, (await said(/security check did not load/)) && !sms.calls.length);
  sms.captcha = 'ok';
  await press('Send code');
  await box.waitFor();
  await page.waitForTimeout(400);
  check(`${label}: reCAPTCHA is shown and must be passed before Firebase is asked`, !sms.calls.length && /Complete the security check below/.test(await page.locator('.auth-form').innerText()) && (await overflow(page)) <= 0);
  await page.screenshot({ path: path.join(SHOTS, shot.replace('.png', '-captcha.png')) });
  await press('Cancel');
  check(`${label}: Cancel stops it`, (await said(/Sign-in was cancelled\. You are not signed in/)) && !(await box.count()) && !sms.calls.length);
  await press('Send code');
  await box.click({ button: 'right' });
  check(`${label}: a failed reCAPTCHA is explained`, (await said(/security check did not pass/)) && !sms.calls.length);
  for (const [reply, want] of [['QUOTA_EXCEEDED : Exceeded quota for sending verification codes.', /No more SMS codes can be sent right now/], ['TOO_MANY_ATTEMPTS_TRY_LATER', /Too many attempts/], ['OPERATION_NOT_ALLOWED : SMS unable to be sent until this region enabled by the app developer.', /not available for this country code/], ['OPERATION_NOT_ALLOWED', /Phone sign-in will be available soon\. Please use Google or email/], ['BILLING_NOT_ENABLED', /Phone sign-in will be available soon/], ['SOMETHING_NEW', /SMS code could not be sent/], ['INVALID_PHONE_NUMBER : TOO_SHORT', /number is not valid/], ['CAPTCHA_CHECK_FAILED', /security check did not pass/], ['offline', /could not reach the sign-in service/]]) {
    sms.send = reply;
    await press('Send code');
    await box.click();
    check(`${label}: sending, ${reply.split(' ')[0]}: clear message, still on the number`, (await said(want)) && (await nr.isEnabled()), await page.locator('.auth-msg').allInnerTexts());
  }
  sms.send = '';
  sms.calls = [];
  await press('Send code');
  await box.click();
  await otp.waitFor();
  check(`${label}: the code screen opens for the right number, box in focus`, sms.calls.length === 1 && sms.calls[0].body.phoneNumber === FICTIONAL && !!(sms.calls[0].body.recaptchaToken || sms.calls[0].body.captchaResponse) && /\+16505550101/.test(await page.locator('.auth-form').innerText()) && (await otp.evaluate((e) => e === document.activeElement)), sms.calls);
  const resend = page.getByRole('button', { name: /^Resend code/ });
  const first = await resend.innerText();
  await page.waitForTimeout(2100);
  check(`${label}: Resend counts down and is locked meanwhile`, (await resend.isDisabled()) && /in (60|5\d)s/.test(first) && Number((await resend.innerText()).match(/\d+/)) < Number(first.match(/\d+/)), [first, await resend.innerText()]);
  await page.screenshot({ path: path.join(SHOTS, shot.replace('.png', '-code.png')) });
  await otp.fill('12');
  await press('Verify code');
  check(`${label}: a short code is refused without asking Firebase`, /6-digit code/.test(await page.locator('.ferr').innerText()) && sms.calls.length === 1);
  const good = (await lastSms()).code;
  await otp.fill(good === '000000' ? '111111' : '000000');
  await press('Verify code');
  check(`${label}: a wrong code is refused, nobody is signed in`, (await said(/code is not correct/)) && !(await page.locator('.dash-main').count()));
  for (const [reply, want] of [['TOO_MANY_ATTEMPTS_TRY_LATER', /Too many attempts/], ['offline', /could not reach the sign-in service/]]) {
    sms.verify = reply;
    await otp.fill('123456');
    await press('Verify code');
    check(`${label}: checking, ${reply}: clear message`, await said(want));
  }
  sms.verify = 'SESSION_EXPIRED';
  await otp.fill('123456');
  await press('Verify code');
  check(`${label}: an expired code is explained and Resend is unlocked`, (await said(/code has expired/)) && (await resend.isEnabled()) && (await resend.innerText()).trim() === 'Resend code');
  sms.verify = '';
  await resend.click();
  await box.click();
  check(`${label}: Resend asks for a new reCAPTCHA and starts the countdown again`, (await said(/new code was requested/, 'ok')) && (await resend.isDisabled()) && sms.calls.filter((c) => c.step === 'send').length === 2);
  await press('Change phone number');
  check(`${label}: Change phone number goes back and keeps the number`, (await nr.inputValue()) === '(650) 555-0101' && !(await otp.count()));
  await press('Send code');
  await box.click();
  await otp.waitFor();
  const before = await stored();
  const code = (await lastSms()).code;
  await otp.fill(`${code.slice(0, 3)} ${code.slice(3)}`);
  check(`${label}: the number and code are not in the address, storage or cookies`, (await stored()) === before && !before.includes(code) && !before.includes('5550101'));
  await press('Verify code');
  await page.waitForSelector('.dash-main');
  check(`${label}: the right code opens the dashboard`, o.at() === '/dashboard', o.at());
  const wide = (await page.evaluate(() => innerWidth)) > 560;
  check(`${label}: the header shows Dashboard, Account and Sign out at once`, (!wide || (await barIs(page, 'Dashboard | Account | Sign out'))) && (await menu(page)) === 'Dashboard | Account | Sign out | Contact', [await bar(page), await menu(page)]);
  await page.reload();
  await page.waitForSelector('.dash-main');
  check(`${label}: still signed in after a refresh`, o.at() === '/dashboard');
  const sheetCalls = [];
  page.on('request', (r) => r.url().startsWith('https://script.google.com') && sheetCalls.push(r.url()));
  await o.go('/dashboard#account');
  await page.waitForSelector('text=Your account');
  const account = await page.locator('.dash-shell').innerText();
  check(`${label}: the account shows the number, and says that a profile needs an email address`, /\+16505550101/.test(account) && /Mobile number/.test(account) && /needs an account with an email address/.test(account) && !/did not load|Complete your profile/.test(account), account);
  await page.waitForTimeout(500);
  check(`${label}: nothing goes to the Google Sheet`, !sheetCalls.length && !JSON.stringify([...script.sheets.values()].map((x) => x.rows)).includes('5550101'));
  await page.screenshot({ path: path.join(SHOTS, shot.replace('.png', '-account.png')) });
  await o.go('/create-account');
  await page.waitForSelector('.dash-main');
  check(`${label}: Create Account also continues to the dashboard`, o.at() === '/dashboard', o.at());
  await page.locator('.dash-tool[aria-label="Sign out"]').click();
  await page.waitForSelector('.auth-form');
  await o.go('/dashboard');
  await page.waitForSelector('.auth-form');
  check(`${label}: after Sign out the dashboard is closed`, !(await page.locator('.dash-main').count()));
  check(`${label}: no page errors`, !errors.length, errors);
}
const PLACES = [
  ['RK Beach, Visakhapatnam', 'RK%20Beach%2C%20Visakhapatnam'],
  ['Visakhapatnam Airport', 'Visakhapatnam%20Airport'],
  ['1 Beach Road, Visakhapatnam', '1%20Beach%20Road%2C%20Visakhapatnam'],
  ['  Café & Bar #5, 50% off? a+b=c  ', 'Caf%C3%A9%20%26%20Bar%20%235%2C%2050%25%20off%3F%20a%2Bb%3Dc'],
];
/** The dashboard search icon: panel, checks, keyboard and the Google Maps link, on one page and screen size. */
async function searchChecks(o, label, shot) {
  const { page, ctx } = o;
  const icon = page.locator('.dash-tool[aria-label="Search a destination"]');
  const box = page.getByLabel('Destination', { exact: true });
  const state = () => page.evaluate(() => JSON.stringify([location.href, history.length, { ...localStorage }, { ...sessionStorage }]));
  const before = await state();
  const sent = [];
  const watch = (r) => sent.push(r.url());
  const focused = () => page.evaluate(() => !!document.activeElement.closest('[role="dialog"]'));
  await icon.click();
  await page.waitForSelector('[role="dialog"]');
  await page.waitForTimeout(900);
  check(`${label}: the search icon opens a panel with a labelled box in focus`, (await box.isVisible()) && (await box.evaluate((e) => e === document.activeElement)) && (await page.locator('.modal-close[aria-label="Close"]').isVisible()));
  page.on('request', watch);
  await page.locator('.dest-form button').click();
  check(`${label}: empty search says “Enter a destination.”`, (await page.textContent('.dest .ferr')) === 'Enter a destination.' && !(await page.locator('.dest-card').count()));
  await box.fill('x'.repeat(5000));
  await box.press('Enter');
  check(`${label}: very long text is refused`, /too long/.test(await page.textContent('.dest .ferr')) && !(await page.locator('.dest-card').count()));
  const urls = [];
  for (const [i, [typed, encoded]] of PLACES.entries()) {
    await box.fill(typed);
    if (i % 2) await page.locator('.dest-form button').click();
    else await box.press('Enter');
    const a = page.locator('.dest-card a');
    const got = { href: await a.getAttribute('href'), text: await page.textContent('.dest-text'), target: await a.getAttribute('target'), rel: await a.getAttribute('rel'), card: await page.textContent('.dest-card') };
    urls.push(got.href);
    check(`${label}: ${typed.trim()} -> ${got.href}`, got.href === MAPS + encoded && got.text === typed.trim() && got.target === '_blank' && got.rel === 'noopener noreferrer' && /Destination found/.test(got.card) && /Destination navigation only/.test(got.card), got);
  }
  check(`${label}: searching sends nothing, stores nothing and leaves the page address alone`, !sent.length && (await state()) === before, [sent, await state()]);
  page.off('request', watch);
  const fit = await page.evaluate(() => { const d = document.querySelector('.modal').getBoundingClientRect(); return d.left >= 0 && d.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.modal button, .modal a, .modal input')].every((e) => e.offsetHeight >= 40); });
  check(`${label}: the panel fits the screen`, fit);
  check(`${label}: the Close button covers no text`, await page.evaluate(() => document.querySelector('.modal-close').getBoundingClientRect().bottom <= document.querySelector('.dest').getBoundingClientRect().top));
  await page.screenshot({ path: path.join(SHOTS, shot) });
  const popup = ctx.waitForEvent('page');
  await page.locator('.dest-card a').click();
  const tab = await popup;
  await tab.waitForURL(/google\.com/);
  check(`${label}: the button opens that address in a new tab`, tab.url() === urls.at(-1) && (await tab.evaluate(() => window.opener)) === null && (await page.locator('.dest-card').count()) === 1, tab.url());
  await tab.close();
  await page.bringToFront();
  await box.focus();
  let inside = true;
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); inside &&= await focused(); }
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Shift+Tab'); inside &&= await focused(); }
  check(`${label}: Tab stays inside the panel`, inside);
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]', { state: 'detached' });
  check(`${label}: Escape closes it and returns to the icon`, await icon.evaluate((e) => e === document.activeElement));
  await icon.click();
  check(`${label}: it opens empty again`, (await box.inputValue()) === '' && !(await page.locator('.dest-card').count()));
  await page.waitForTimeout(900);
  await page.click('.modal-close');
  await page.waitForSelector('[role="dialog"]', { state: 'detached' });
  check(`${label}: the Close button closes it`, (await page.evaluate(() => document.documentElement.style.overflow)) === '');
}
/** The planned-area selector: list, filter, keyboard, link, wording and fit, on one page and screen size. */
async function areaChecks(o, label, shot) {
  const { page, ctx } = o;
  const card = page.locator('.area');
  const box = page.getByRole('combobox', { name: 'Search planned areas' });
  const options = () => page.locator('.area-list:not([hidden]) [role="option"]').evaluateAll((els) => els.map((e) => e.querySelector('span').firstChild.textContent.trim()));
  const state = () => page.evaluate(() => JSON.stringify([location.href, history.length, { ...localStorage }, { ...sessionStorage }]));
  const now = () => card.locator('.area-now strong').textContent();
  const expanded = () => box.getAttribute('aria-expanded');
  const activeText = () => page.evaluate(() => { const e = document.querySelector('.area [role="combobox"]'); return document.getElementById(e.getAttribute('aria-activedescendant'))?.textContent ?? null; });
  const before = await state();
  const sent = [];
  const watch = (r) => sent.push(r.url());
  page.on('request', watch);
  const words = await card.innerText();
  check(`${label}: labelled as a planned focus area that is not live`, /Planned focus area/.test(words) && words.includes('Availability is not live yet. We are preparing the NEARVOLT EV network.') && /No area selected/.test(words), words);
  check(`${label}: “Check my location” is a separate button`, (await card.getByRole('link', { name: 'Check my location' }).getAttribute('href')).endsWith('/#find') && (await page.getByRole('link', { name: 'Check my location' }).count()) === 1);
  await box.click();
  check(`${label}: the empty box explains itself and lists every planned area`, (await options()).join() === AREAS.join() && /Type an area name, or choose from 20 planned areas/.test(await card.innerText()) && (await expanded()) === 'true', await options());
  const fit = await page.evaluate(() => { const l = document.querySelector('.area-list').getBoundingClientRect(); const top = document.elementFromPoint(l.left + l.width / 2, Math.min(l.top + 30, innerHeight - 5)); return document.documentElement.scrollWidth <= innerWidth && l.left >= 0 && l.right <= innerWidth && [...document.querySelectorAll('.area button, .area a, .area input, .area li')].every((e) => e.offsetHeight >= 40) && (l.top + 30 > innerHeight - 90 || !!top?.closest('.area-list')); });
  check(`${label}: the open list fits, is on top and is easy to touch`, fit);
  await box.fill('nagar');
  check(`${label}: typing filters the list`, (await options()).join() === 'Dwaraka Nagar,Sheela Nagar,Sujatha Nagar' && /3 planned areas match/.test(await card.innerText()), await options());
  await page.screenshot({ path: path.join(SHOTS, shot.replace('.png', '-open.png')) });
  await box.press('ArrowDown');
  check(`${label}: the arrow keys move the highlight`, /Sheela Nagar/.test(await activeText()), await activeText());
  await box.press('ArrowUp');
  await box.press('ArrowUp');
  check(`${label}: and wrap around`, /Sujatha Nagar/.test(await activeText()), await activeText());
  await box.press('Escape');
  check(`${label}: Escape closes the list and selects nothing`, (await expanded()) === 'false' && !(await options()).length && /No area selected/.test(await now()));
  await box.fill('Hyderabad <b>');
  check(`${label}: no match shows a useful message`, !(await options()).length && /No planned area matches that name\. Check the spelling/.test(await card.innerText()));
  await box.press('Enter');
  check(`${label}: Enter without a match selects nothing`, /No area selected/.test(await now()));
  await box.fill('mvp');
  await box.press('Enter');
  const link = card.locator('a[target="_blank"]');
  check(`${label}: Enter selects the match and the dashboard follows`, (await now()) === 'MVP Colony, Visakhapatnam' && (await box.inputValue()) === '' && (await expanded()) === 'false' && /^MVP Colony · planned focus area/.test((await page.textContent('.schem-label')).trim()) && /Planned radius: 30 km around central Visakhapatnam/.test(await page.textContent('.schem-label')) && /MVP Colony/.test(await page.textContent('.dash-loc')), [await now(), await page.textContent('.schem-label')]);
  check(`${label}: the Google Maps link is exact and safe`, (await link.getAttribute('href')) === `${MAPS}MVP%20Colony%2C%20Visakhapatnam` && (await link.getAttribute('rel')) === 'noopener noreferrer', await link.getAttribute('href'));
  await page.locator('.area-toggle').click();
  await page.locator('.area-list [role="option"]', { hasText: 'Sujatha Nagar' }).click();
  check(`${label}: a click selects too, also at the end of the list`, (await now()) === 'Sujatha Nagar, Visakhapatnam' && (await link.getAttribute('href')) === `${MAPS}Sujatha%20Nagar%2C%20Visakhapatnam`, await now());
  check(`${label}: choosing sends nothing, stores nothing and leaves the page address alone`, !sent.length && (await state()) === before, sent);
  page.off('request', watch);
  const all = await page.locator('.dash-shell').innerText();
  check(`${label}: no invented stations, hosts, prices or distances`, !/₹|\bkm away|\b\d+ (?:hosts?|chargers?|stations?)\b|available now|open now/i.test(all) && /No hosts are listed yet/.test(all) && !(await page.locator('.area [class*="marker"], iframe, canvas').count()), all);
  check(`${label}: nothing overflows with an area selected`, (await overflow(page)) <= 0);
  await page.screenshot({ path: path.join(SHOTS, shot), fullPage: true });
  const popup = ctx.waitForEvent('page');
  await link.click();
  const tab = await popup;
  await tab.waitForURL(/google\.com/);
  check(`${label}: Google Maps opens in a new tab`, tab.url() === `${MAPS}Sujatha%20Nagar%2C%20Visakhapatnam` && (await tab.evaluate(() => window.opener)) === null, tab.url());
  await tab.close();
  await page.bringToFront();
  await card.getByRole('button', { name: 'Clear selection' }).click();
  check(`${label}: Clear selection resets the dashboard and keeps the keyboard focus`, /No area selected/.test(await now()) && !(await link.count()) && /Visakhapatnam · 30 km planned radius/.test(await page.textContent('.schem-label')) && (await box.evaluate((e) => e === document.activeElement)), await now());
  await box.press('ArrowDown');
  await page.keyboard.press('Tab');
  check(`${label}: leaving with Tab closes the list`, (await expanded()) === 'false');
}
const AREAS = ['MVP Colony', 'Siripuram', 'Dwaraka Nagar', 'Seethammadhara', 'Akkayyapalem', 'Madhurawada', 'Rushikonda', 'Yendada', 'Gajuwaka', 'NAD Junction', 'Gopalapatnam', 'Pendurthi', 'Kancharapalem', 'Arilova', 'Kommadi', 'Bheemili', 'Tagarapuvalasa', 'Kurmannapalem', 'Sheela Nagar', 'Sujatha Nagar'];
const PW = '.auth-form input[autocomplete$="-password"]';
const SUBMIT = '.auth-form button[type="submit"]';
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const email = 'rider@example.com';
const password = 'Test-pass-1234';

try {
  const t = await open();
  const { page } = t;

  const sdk = [];
  page.on('response', async (r) => /\.js$/.test(r.url()) && (await r.text().catch(() => '')).includes('identitytoolkit') && sdk.push(r.url()));
  await t.go('/faq');
  check('Header, signed out: “Sign in” and no “Sign out”, also in the phone menu', (await barIs(page, 'Sign in')) && (await menu(page)) === 'Contact | Sign in', [await bar(page), await menu(page)]);
  await page.waitForTimeout(1000);
  check('Header, signed out: other pages do not download the Firebase SDK', !sdk.length, sdk);

  await t.go('/dashboard#activity');
  await page.waitForSelector('.auth-form');
  check('Header, signed out: that check can see the SDK, which the sign-in page does download', sdk.length === 1, sdk);
  check('Signed out: the dashboard redirects to sign-in and shows none of its content', t.at().startsWith('/sign-in?next=') && (await page.locator('.dash-main').count()) === 0, t.at());
  check('Configured: the “Design preview only” notice is gone', (await page.getByText('Design preview only').count()) === 0);

  await page.fill('.auth-form input[type="email"]', email);
  await page.fill(PW, password);
  await page.click(SUBMIT);
  await page.waitForSelector('.auth-msg[data-kind="error"]');
  check('Unknown account: clear error, not signed in', /do not match an account/.test(await page.textContent('.auth-msg')) && t.at().startsWith('/sign-in'));

  await page.locator('.social-btn', { hasText: 'Continue with Google' }).click();
  await page.waitForFunction(() => !/do not match/.test(document.querySelector('.auth-msg')?.textContent || 'do not match'), null, { timeout: 60000 });
  check('Google unreachable: an error is shown and nobody is signed in', (await page.locator('.auth-msg[data-kind="error"]').count()) === 1 && t.at().startsWith('/sign-in'), await page.textContent('.auth-msg'));

  await page.locator('.seg-btn', { hasText: 'Create Account' }).click();
  check('Create Account has its own address and keeps the typed email', t.at().startsWith('/create-account') && (await page.inputValue('.auth-form input[type="email"]')) === email, t.at());
  await page.screenshot({ path: path.join(SHOTS, 'auth-create-desktop.png') });
  await page.fill(PW, 'short');
  await page.click(SUBMIT);
  check('Create account: a short password is refused', /at least 8/.test(await page.textContent('.ferr')));
  await page.fill(PW, password);
  await page.click(SUBMIT);
  check('Create account: loading state', await page.locator(SUBMIT).isDisabled().catch(() => true));
  await page.waitForSelector('text=Confirm your email.');
  check('Create account: a confirmation email is requested', (await codes('VERIFY_EMAIL')).length === 1);
  await t.go('/dashboard');
  await page.waitForSelector('text=Confirm your email.');
  check('Unconfirmed email: the dashboard stays closed', (await page.locator('.dash-main').count()) === 0);
  check('Header, unconfirmed email: “Verify email” and “Sign out” on the sign-in page', t.at().startsWith('/sign-in') && (await barIs(page, 'Verify email | Sign out')) && (await menu(page)) === 'Verify email | Sign out | Contact', [await bar(page), await menu(page)]);
  await page.screenshot({ path: path.join(SHOTS, 'header-verify-desktop.png') });
  await t.go('/faq');
  check('Header, unconfirmed email: the same after opening another page', await barIs(page, 'Verify email | Sign out'), await bar(page));
  await t.go('/sign-in');
  await page.waitForSelector('text=Confirm your email.');
  await page.click('.nav-signout');
  await page.waitForSelector('.auth-form');
  check('Sign out from the sign-in page: stays there, confirms it, header is signed out', t.at() === '/sign-in' && /You are signed out\./.test(await page.textContent('.auth-msg')) && (await barIs(page, 'Sign in')), [t.at(), await bar(page)]);
  await page.screenshot({ path: path.join(SHOTS, 'header-signed-out-desktop.png') });
  await page.reload();
  await page.waitForSelector('.auth-form');
  check('Sign out from the sign-in page: still signed out after a refresh', await barIs(page, 'Sign in'), await bar(page));
  await page.fill('.auth-form input[type="email"]', email);
  await page.fill(PW, password);
  await page.click(SUBMIT);
  await page.waitForSelector('text=Confirm your email.');
  await page.locator('.auth-submit').click();
  await page.waitForSelector('.auth-msg[data-kind="error"]');
  check('Unconfirmed email: “I have confirmed” does not let anyone through', /Not confirmed yet/.test(await page.textContent('.auth-msg')));
  await page.locator('.social-btn', { hasText: 'Send again' }).click();
  await page.waitForSelector('.auth-msg[data-kind="ok"]');
  check('The confirmation email can be sent again', (await codes('VERIFY_EMAIL')).length === 2);

  await fetch((await codes('VERIFY_EMAIL')).at(-1).oobLink);
  await page.locator('.auth-submit').click();
  await page.waitForSelector('.dash-main');
  check('Confirmed email: the dashboard opens and offers to complete the profile', (await page.getByText('Complete your profile').count()) === 1 && /No vehicle added yet/.test(await page.textContent('.dash-rail')));
  await page.locator('a', { hasText: 'Complete profile' }).click();
  await page.waitForSelector('[data-testid="profile-form"]');
  check('Header while completing the profile: “Dashboard”, “Account” and “Sign out”', await barIs(page, 'Dashboard | Account | Sign out'), await bar(page));
  await page.screenshot({ path: path.join(SHOTS, 'auth-profile-desktop.png'), fullPage: true });
  await page.click(SUBMIT);
  check('Profile: required fields and consent are checked', (await page.locator('.ferr').count()) === 5 && !rows().length, await page.locator('.ferr').allTextContents());
  await page.check('input[value="Driver and host"]', { force: true });
  await page.fill('input[name="name"]', 'Test Rider');
  await page.fill('input[name="phone"]', '+91 98765 43210');
  await page.selectOption('select[name="city"]', 'Visakhapatnam');
  await page.selectOption('select[name="vehicleType"]', 'Electric car');
  await page.fill('input[name="vehicleModel"]', 'Test model');
  await page.selectOption('select[name="connector"]', 'CCS2 (DC fast)');
  await page.check('input[name="consent"]');
  sheet.v = 'offline';
  await page.click(SUBMIT);
  await page.waitForSelector('.auth-msg[data-kind="error"]');
  check('Profile: a failed save is reported and the details stay', (await page.inputValue('input[name="name"]')) === 'Test Rider' && !rows().length);
  sheet.v = 'ok';
  await page.click(SUBMIT);
  await page.waitForSelector('.dash-main');
  const row = rows()[0];
  check('Profile: one row with the Firebase user ID and confirmed email', rows().length === 1 && /^'\w{10,}$/.test(row[0]) && JSON.stringify(row.slice(1)) === JSON.stringify(['Test Rider', email, "'+91 98765 43210", 'Visakhapatnam', 'Electric car', 'Test model', 'CCS2 (DC fast)', 'Driver and host', 'Yes', 'Active']), rows());
  check('No password or token is in the sheet', !JSON.stringify([...script.sheets.values()].map((s) => s.rows)).match(/Test-pass|eyJ/));

  await page.reload();
  await page.waitForSelector('.dash-main');
  check('After a refresh the person is still signed in', /Welcome/.test(await page.textContent('.dash-hello')));
  await page.waitForFunction(() => /Test Rider/.test(document.querySelector('.dash-hello')?.textContent || ''));
  check('The profile is read back from the sheet', /Electric car.*Test model.*CCS2/s.test(await page.textContent('.dash-rail')));
  await page.screenshot({ path: path.join(SHOTS, 'auth-dashboard-desktop.png'), fullPage: true });
  await searchChecks(t, 'Search, desktop', 'search-desktop.png');
  await areaChecks(t, 'Areas, desktop', 'area-desktop.png');
  const second = await t.ctx.newPage();
  await second.goto(`${origin}/dashboard#account`);
  await second.waitForSelector('text=Your account');
  await second.waitForSelector('text=Edit profile');
  check('A new tab is signed in too and opens the Account section', /Driver and host/.test(await second.textContent('.dash-main')));
  await second.screenshot({ path: path.join(SHOTS, 'auth-account-desktop.png') });
  await second.locator('a', { hasText: 'Edit profile' }).click();
  await second.waitForSelector('[data-testid="profile-form"]');
  check('Edit profile starts with the saved details', (await second.inputValue('input[name="phone"]')) === '+91 98765 43210');
  await second.fill('input[name="name"]', 'New Name');
  await second.check('input[name="consent"]');
  await second.click(SUBMIT);
  await second.waitForSelector('.dash-main');
  check('Editing updates the same row', rows().length === 1 && rows()[0][1] === 'New Name');
  await second.close();

  await t.go('/faq');
  check('Header, signed in: “Dashboard”, “Account” and “Sign out”, also in the phone menu', (await barIs(page, 'Dashboard | Account | Sign out')) && (await menu(page)) === 'Dashboard | Account | Sign out | Contact', [await bar(page), await menu(page)]);
  await page.addInitScript(() => {
    window.__seen = [];
    const look = () => { const e = document.querySelector('.nav-actions .nav-signin'); if (e?.checkVisibility({ visibilityProperty: true })) window.__seen.push(e.textContent.trim()); requestAnimationFrame(look); };
    look();
  });
  await page.reload();
  check('Header after a refresh: signed in, and “Sign in” never flashes', (await barIs(page, 'Dashboard | Account | Sign out')) && !(await page.evaluate(() => window.__seen.includes('Sign in'))), await page.evaluate(() => [...new Set(window.__seen)]));
  const fits = [];
  for (const scrolled of [false, true])
    for (const width of [1440, 1280, 1240, 1181, 1180, 861, 860, 768, 720, 641, 640, 561]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      if (scrolled)
        for (const y of [60, 120, 200]) {
          await page.evaluate((to) => window.scrollTo(0, to), y);
          await page.waitForTimeout(250);
        }
      await page.waitForTimeout(1400);
      const r = await page.evaluate(() => { const bar = document.querySelector('.nav-inner').getBoundingClientRect(); const kids = [...document.querySelectorAll('.nav-logo, .mm-links, .nav-actions')].filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect()); const links = [...document.querySelectorAll('.mm-links > li, .nav-actions > *')].filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect()); return [kids, links].every((g) => g.at(-1).right <= bar.right && g.every((k, i) => !i || k.left >= g[i - 1].right - 0.5)) && document.documentElement.scrollWidth <= innerWidth; });
      if (!r || (scrolled && !(await page.locator('.nav.is-compact').count())) || (await bar(page)) !== 'Dashboard | Account | Sign out') fits.push([width, scrolled]);
    }
  check('Header, signed in: fits at every width from 561 to 1440 px, also after scrolling', !fits.length, fits);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: path.join(SHOTS, 'header-signed-in-desktop.png') });
  await page.click('.nav-actions a.nav-signin');
  await page.waitForSelector('.dash-main');
  check('Header: “Dashboard” opens the dashboard', t.at().startsWith('/dashboard'), t.at());

  await t.go('/sign-in');
  await page.waitForSelector('.dash-main');
  check('Signed in: the sign-in page continues to the dashboard', t.at().startsWith('/dashboard'));
  await page.click('.dash-tool[aria-label="Sign out"]');
  await page.waitForSelector('.auth-form');
  check('Sign out returns to sign-in with a message', t.at().startsWith('/sign-in') && /signed out/.test(await page.textContent('.auth-msg')));
  await page.goBack().catch(() => {});
  await t.go('/dashboard');
  await page.waitForSelector('.auth-form');
  check('After sign-out the dashboard is closed again, also after a reload', (await page.locator('.dash-main').count()) === 0);

  await page.fill('.auth-form input[type="email"]', '');
  await page.click('.auth-form .text-link');
  check('Forgot password: asks for the email first', /Enter your email address first/.test(await page.textContent('.ferr')));
  const say = async (who) => {
    await page.fill('.auth-form input[type="email"]', who);
    await page.click('.auth-form .text-link');
    await page.waitForFunction((w) => document.querySelector('.auth-msg[data-kind="ok"]')?.textContent.includes(w), who);
    return (await page.textContent('.auth-msg[data-kind="ok"]')).replace(who, '');
  };
  const known = await say(email);
  check('Forgot password: reset email requested', (await codes('PASSWORD_RESET')).length === 1);
  check('Forgot password: the answer does not reveal who has an account', known === (await say('nobody@example.com')));
  const reset = new URL((await codes('PASSWORD_RESET'))[0].oobLink);
  await fetch(`${reset}&newPassword=Changed-pass-99`);
  await page.fill('.auth-form input[type="email"]', email);
  await page.fill(PW, password);
  await page.click(SUBMIT);
  await page.waitForSelector('.auth-msg[data-kind="error"]');
  check('The old password stops working after a reset', /do not match/.test(await page.textContent('.auth-msg')));
  await page.fill(PW, 'Changed-pass-99');
  await page.click(SUBMIT);
  await page.waitForSelector('.dash-main');
  check('Email sign-in opens the dashboard', t.at().startsWith('/dashboard'));

  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  check('No password is kept in browser storage', !/Changed-pass|Test-pass/.test(stored));
  await page.click('.dash-tool[aria-label="Sign out"]');
  await page.waitForSelector('.auth-form');
  await page.locator('.seg-btn', { hasText: 'Create Account' }).click();
  await page.fill('.auth-form input[type="email"]', email);
  await page.fill(PW, password);
  await page.click(SUBMIT);
  await page.waitForSelector('.auth-msg[data-kind="error"]');
  check('Creating an account twice is refused', /already exists/.test(await page.textContent('.auth-msg')));
  await t.go('/sign-in?next=https://evil.example/');
  await page.waitForSelector('.auth-form');
  await page.fill('.auth-form input[type="email"]', email);
  await page.fill(PW, 'Changed-pass-99');
  await page.click(SUBMIT);
  await page.waitForSelector('.dash-main');
  check('A foreign “next” address is ignored', t.at().startsWith('/dashboard'), page.url());
  check('No page errors', !t.errors.length, t.errors);

  // A Google account made while the project kept one account per sign-in method has no address of its own. It stays that
  // way when a password account later takes the same address.
  const api = (p, body, method = 'POST') => fetch(`${EMU}/${p}`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
  const accounts = (action, body) => api(`identitytoolkit.googleapis.com/v1/accounts:${action}?key=test-key`, body);
  const separate = (on) => api(`emulator/v1/projects/${PROJECT}/config`, { signIn: { allowDuplicateEmails: on } }, 'PATCH');
  const old = 'old-google@example.com';
  const google = (claims) => accounts('signInWithIdp', { postBody: `providerId=google.com&id_token=${encodeURIComponent(JSON.stringify(claims))}`, requestUri: 'http://localhost', returnSecureToken: true });
  /** Opens the site with this account's saved session, as after a Google sign-in. */
  const restore = async (s, path, opts) => {
    const g = await open(opts);
    await g.page.addInitScript((v) => sessionStorage.getItem('seeded') || (sessionStorage.setItem('seeded', '1'), localStorage.setItem('firebase:authUser:test-key:[DEFAULT]', v)), JSON.stringify({ uid: s.localId, emailVerified: false, isAnonymous: false, providerData: [], stsTokenManager: { refreshToken: s.refreshToken, accessToken: s.idToken, expirationTime: Date.now() + 3500000 }, createdAt: '1', lastLoginAt: '1', apiKey: 'test-key', appName: '[DEFAULT]' }));
    await g.go(path);
    return g;
  };
  await separate(true);
  await google({ sub: 'g-old', email: old, email_verified: true, name: 'Old Google' });
  const bare = await google({ sub: 'g-bare', name: 'No Address' });
  await separate(false);
  await accounts('signUp', { email: old, password });
  const again = await google({ sub: 'g-old', email: old, email_verified: true, name: 'Old Google' });
  const raw = (await accounts('lookup', { idToken: again.idToken })).users[0];
  check('Older Google account: the test repeats the fault (no address of its own)', !raw.email && raw.providerUserInfo[0].email === old, raw);
  const g = await restore(again, '/create-account?next=%2Fdashboard');
  await g.page.waitForSelector('[data-testid="profile-form"], .auth-submit');
  check('Older Google account: goes to the profile with its Google address, not to “Confirm your email”', (await g.page.locator('[data-testid="profile-form"]').count()) === 1 && (await g.page.locator('#main').innerText()).includes(old), await g.page.locator('#main').innerText());
  await g.page.check('input[value="Driver"]', { force: true });
  await g.page.fill('input[name="name"]', 'Old Google');
  await g.page.selectOption('select[name="city"]', 'Visakhapatnam');
  await g.page.selectOption('select[name="vehicleType"]', 'Electric car');
  await g.page.selectOption('select[name="connector"]', 'CCS2 (DC fast)');
  await g.page.check('input[name="consent"]');
  await g.page.click(SUBMIT);
  await g.page.waitForSelector('.dash-main');
  check('Older Google account: the profile is saved with the Google address', rows().length === 2 && rows()[1][2] === old, rows());
  await g.page.reload();
  await g.page.waitForSelector('.dash-main');
  check('Older Google account: still signed in after a refresh', !g.errors.length, g.errors);

  // Everything above runs with reduced motion, which shows all content at once. Here the fade-ins are on.
  const v = await restore(again, '/create-account?edit=1', { reducedMotion: 'no-preference' });
  const hidden = () => v.page.evaluate(() => [...document.querySelectorAll('#main [data-reveal]')].filter((el) => { const b = el.getBoundingClientRect(); return b.top < innerHeight * 0.8 && b.bottom > 0 && getComputedStyle(el).opacity < 0.9; }).map((el) => `${el.className} ${el.textContent.slice(0, 40)}`));
  await v.page.waitForSelector('[data-testid="profile-form"]');
  await v.page.waitForTimeout(2500);
  check('Animations on: the profile form becomes visible after it loads', !(await hidden()).length, await hidden());
  await v.page.check('input[value="Driver and host"]', { force: true });
  await v.page.waitForTimeout(1500);
  check('Animations on: nothing disappears when a role is picked', !(await hidden()).length, await hidden());
  for (const tab of ['', '#account', '#activity']) {
    await v.go(`/dashboard${tab}`);
    await v.page.reload();
    await v.page.waitForSelector('.dash-main');
    await v.page.waitForTimeout(2500);
    check(`Animations on: dashboard ${tab || 'overview'} is visible`, !(await hidden()).length, await hidden());
  }

  const n = await restore(bare, '/dashboard');
  await n.page.waitForSelector('text=No email address found.');
  await n.page.locator('.auth-submit').click();
  await n.page.waitForSelector('.auth-form');
  check('An account with no address at all gets an explanation and can sign out', !n.errors.length, n.errors);

  const m = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'dark', storageState: await t.ctx.storageState({ indexedDB: true }) });
  const d = await open({ colorScheme: 'dark', storageState: await t.ctx.storageState({ indexedDB: true }) });
  await d.go('/');
  check('Header, signed in, dark theme on the home page: “Dashboard”, “Account” and “Sign out”', await barIs(d.page, 'Dashboard | Account | Sign out'), await bar(d.page));
  await d.page.waitForTimeout(1000);
  await d.page.screenshot({ path: path.join(SHOTS, 'header-signed-in-desktop-dark.png') });
  await d.ctx.close();
  await m.go('/dashboard#account');
  await m.page.waitForSelector('text=Edit profile');
  check('Mobile dashboard: signed in, no sideways scrolling', (await overflow(m.page)) <= 0, await overflow(m.page));
  await m.page.screenshot({ path: path.join(SHOTS, 'auth-dashboard-mobile-dark.png') });
  await searchChecks(m, 'Search, phone, dark theme', 'search-mobile-dark.png');
  const small = await open({ viewport: { width: 320, height: 568 }, reducedMotion: 'no-preference', isMobile: true, hasTouch: true, storageState: await t.ctx.storageState({ indexedDB: true }) });
  await small.go('/dashboard');
  await small.page.waitForSelector('.dash-main');
  await small.page.waitForTimeout(1500);
  await searchChecks(small, 'Search, small phone with animations', 'search-small.png');
  await areaChecks(small, 'Areas, small phone with animations', 'area-small.png');
  const tablet = await open({ viewport: { width: 820, height: 1180 }, hasTouch: true, storageState: await t.ctx.storageState({ indexedDB: true }) });
  await tablet.go('/dashboard');
  await tablet.page.waitForSelector('.area');
  await areaChecks(tablet, 'Areas, tablet', 'area-tablet.png');
  check('Areas, tablet: no page errors', !tablet.errors.length, tablet.errors);
  await tablet.ctx.close();
  check('Search: no page errors', !small.errors.length, small.errors);
  await small.ctx.close();
  await m.go('/dashboard');
  await m.page.waitForSelector('.area');
  await areaChecks(m, 'Areas, phone, dark theme', 'area-mobile-dark.png');
  await m.go('/create-account?edit=1');
  await m.page.waitForSelector('[data-testid="profile-form"]');
  check('Mobile profile form: no sideways scrolling', (await overflow(m.page)) <= 0, await overflow(m.page));
  await m.page.screenshot({ path: path.join(SHOTS, 'auth-profile-mobile-dark.png'), fullPage: true });
  await m.go('/dashboard');
  await m.page.waitForFunction(() => document.querySelector('.focus-map')?.naturalWidth > 0);
  const map = await m.page.evaluate(() => ({ src: document.querySelector('.focus-map').currentSrc, ring: getComputedStyle(document.querySelector('.focus-ring-phone')).display }));
  check('Mobile dashboard: the small dark map is used', /focus-phone-dark/.test(map.src) && map.ring === 'block', map);
  await m.page.screenshot({ path: path.join(SHOTS, 'auth-map-mobile-dark.png') });
  await m.go('/create-account?edit=1');
  await m.page.waitForSelector('[data-testid="profile-form"]');
  await m.page.click('.menu-btn');
  await m.page.waitForTimeout(1500);
  check('Phone menu, signed in, dark theme: “Dashboard”, “Account” and “Sign out”', (await menu(m.page)) === 'Dashboard | Account | Sign out | Contact' && (await m.page.locator('.menu-signout').evaluate((e) => e.getBoundingClientRect().bottom < innerHeight)), await menu(m.page));
  await m.page.screenshot({ path: path.join(SHOTS, 'header-menu-mobile-dark.png') });
  await m.page.click('.menu-signout');
  await m.page.waitForSelector('.auth-form');
  await m.page.waitForFunction(() => document.querySelector('.menu-btn').getAttribute('aria-expanded') === 'false' && !document.documentElement.classList.contains('menu-open'));
  check('Sign out from the phone menu: opens the sign-in page, confirms it, menu closed', m.at() === '/sign-in' && /You are signed out\./.test(await m.page.textContent('.auth-msg')) && (await menu(m.page)) === 'Contact | Sign in', [m.at(), await menu(m.page)]);
  check('Mobile: sign out works and nothing overflows', (await overflow(m.page)) <= 0);
  await m.page.screenshot({ path: path.join(SHOTS, 'auth-signin-mobile-dark.png'), fullPage: true });
  check('Mobile: no page errors', !m.errors.length, m.errors);

  const off = await open();
  const phoneCalls = [];
  off.page.on('request', (r) => /recaptcha|sendVerificationCode|signInWithPhoneNumber/i.test(r.url()) && phoneCalls.push(r.url()));
  for (const p of ['/sign-in/', '/create-account/']) {
    await off.page.goto(origin.replace('4323', '4324') + p, { waitUntil: 'load' });
    await off.page.waitForSelector('.auth-form');
    const panel = await off.page.locator('.auth-panel').innerText();
    check(`Phone sign-in off, ${p}: says it is coming soon and offers only Google and email`, /Phone sign-in will be available soon\./.test(panel) && !/Use mobile number|Send code/.test(panel) && (await off.page.locator('.social-btn').count()) === 1 && !(await off.page.locator('input[type="tel"]').count()), panel);
  }
  await off.page.screenshot({ path: path.join(SHOTS, 'phone-off-desktop.png') });
  await off.page.goto(`${origin.replace('4323', '4324')}/sign-in/`);
  await off.page.fill('.auth-form input[type="email"]', email);
  await off.page.fill(PW, 'Changed-pass-99');
  await off.page.click(SUBMIT);
  await off.page.waitForSelector('.dash-main');
  check('Phone sign-in off: email sign-in works, and the header shows Dashboard, Account and Sign out', await barIs(off.page, 'Dashboard | Account | Sign out'), await bar(off.page));
  check('Phone sign-in off: no reCAPTCHA or SMS request, no page errors', !phoneCalls.length && !off.errors.length, [phoneCalls, off.errors]);
  await off.ctx.close();

  const p1 = await open();
  await phoneChecks(p1, 'Mobile number, desktop', 'phone-desktop.png');
  const made = await (await fetch(`${EMU}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:query`, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: '{}' })).json();
  const mine = made.userInfo.filter((u) => u.phoneNumber);
  check('Mobile number: Firebase holds one account with the number and no email', mine.length === 1 && mine[0].phoneNumber === FICTIONAL && !mine[0].email, mine);
  const p2 = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  await phoneChecks(p2, 'Mobile number, phone, dark theme', 'phone-mobile-dark.png');
  // Low-end phone: small screen, 6x slower processor, light mode, animations on.
  const p3 = await open({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, reducedMotion: 'no-preference' });
  await p3.page.addInitScript(() => { Object.defineProperty(navigator, 'deviceMemory', { value: 2 }); Object.defineProperty(navigator, 'hardwareConcurrency', { value: 2 }); });
  await (await p3.ctx.newCDPSession(p3.page)).send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await phoneChecks(p3, 'Mobile number, low-end phone', 'phone-low-end.png');
  await p3.go('/sign-in');
  check('Mobile number, low-end phone: light mode was on', await p3.page.evaluate(() => 'lite' in document.documentElement.dataset));

  await p1.go('/sign-in');
  await p1.page.locator('.social-btn', { hasText: 'Use mobile number' }).click();
  await p1.page.locator('.social-btn', { hasText: 'Use email instead' }).click();
  await p1.page.fill('.auth-form input[type="email"]', email);
  await p1.page.fill(PW, 'Changed-pass-99');
  await p1.page.click(SUBMIT);
  await p1.page.waitForSelector('.dash-main');
  check('Email sign-in still works after switching back from the mobile number', (await barIs(p1.page, 'Dashboard | Account | Sign out')));
  await p1.page.click('.nav-actions a[href$="/dashboard#account"]');
  await p1.page.waitForSelector('text=Your account');
  check('Header: “Account” opens the account section', p1.at() === '/dashboard#account', p1.at());
} catch (e) {
  failed++;
  console.log(`FAIL  stopped: ${e.message}`);
  for (const p of browser.contexts().flatMap((c) => c.pages())) console.log(p.url(), await p.locator("#main").innerText().catch(() => ""));
} finally {
  await browser.close();
  server.close();
  offServer.kill();
  try {
    process.kill(-emulator.pid, 'SIGINT');
  } catch {
    /* already stopped */
  }
}
console.log(`\n${total - failed}/${total} sign-in checks passed`);
process.exit(failed ? 1 : 0);

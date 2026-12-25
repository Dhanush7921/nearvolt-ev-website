// End-to-end test of every website form. Builds the site with a test script URL into dist-test/, answers that URL
// from the real google-apps-script/Code.gs running on a simulated sheet, and checks the rows. Google is never contacted.
// Usage: npm run verify:forms
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { loadScript } from '../tests/sheets-mock.mjs';

const SHEETS_URL = 'https://script.google.com/macros/s/TEST_DEPLOYMENT/exec';
process.env.OUT_DIR = 'dist-test';
process.env.BASE_PATH = '/';
execFileSync(process.execPath, ['scripts/build.mjs'], { env: { ...process.env, GOOGLE_SHEETS_WEB_APP_URL: SHEETS_URL, ALLOW_MISSING_FIREBASE_KEY: '1' }, stdio: 'ignore' });
const { startPreview } = await import('./preview.mjs');
const require = createRequire(import.meta.url);
let pw;
try {
  pw = require('playwright');
} catch {
  pw = require('/opt/node22/lib/node_modules/playwright');
}

const origin = 'http://localhost:4322';
const server = await startPreview(4322);
const browser = await pw.chromium.launch();
let failed = 0;
let total = 0;
const check = (name, ok, detail = '') => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `  - ${JSON.stringify(detail)}` : ''}`);
};

/** A fresh page and a fresh sheet. `mode.v` switches the simulated service between ok, slow, garbage and offline. */
async function open(url) {
  const script = loadScript();
  const mode = { v: 'ok', requests: [], urls: [] };
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/ERR_FAILED/.test(m.text()) && errors.push(m.text()));
  page.on('request', (r) => mode.urls.push(r.url()));
  page.on('framenavigated', (f) => mode.urls.push(f.url()));
  await page.route(SHEETS_URL, async (route) => {
    const req = route.request();
    mode.requests.push({ method: req.method(), type: req.headers()['content-type'], body: req.postData() });
    if (mode.v === 'offline') return route.abort();
    const reply = script.post(req.postData()); // recorded even when the answer is lost below
    if (mode.v === 'lost') return route.abort();
    if (mode.v === 'slow') await new Promise((r) => setTimeout(r, 900));
    return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: mode.v === 'garbage' ? '<html>Error</html>' : JSON.stringify(reply) });
  });
  await page.goto(origin + url, { waitUntil: 'load' });
  await page.waitForTimeout(700);
  const rows = (tab) => (script.sheets.get(tab)?.rows ?? []).slice(1).map((r) => r.slice(1));
  const close = async () => {
    const leaks = [...mode.urls, page.url()].filter((u) => /example\.com|%40|@|98765|43210|Test(?:%20|\+| )/.test(u));
    check(`${url}: no name, email or phone number in any address`, !leaks.length, leaks);
    await ctx.close();
  };
  return { page, mode, rows, errors, close };
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const P = '#form-panel ';
const submit = P + 'form button[type="submit"]';

async function fillDriver(page) {
  await page.fill('#f-driver-name', 'Test Rider');
  await page.fill('#f-driver-email', 'rider@example.com');
  await page.fill('#f-driver-phone', '+91 98765 43210');
  await page.selectOption('#f-driver-city', 'Visakhapatnam');
  await page.check(P + 'input[value="Electric car"]', { force: true });
  await page.fill('#f-driver-model', 'Test model');
  await page.selectOption('#f-driver-connector', 'CCS2 (DC fast)');
  await page.fill('#f-driver-needs', 'Test message');
}

try {
  {
    const t = await open('/contact?form=driver');
    check('Connected build: no configuration warning or privacy notice, consent links to the Privacy Policy', (await t.page.locator('[data-testid="form-config-warning"]').count()) === 0 && (await t.page.locator(P + '.form-notices').count()) === 0 && (await t.page.locator(P + 'label.check a[href$="privacy.html"]').count()) === 1);
    await t.page.click(submit);
    check('Early Access: required fields and consent are validated, nothing sent', (await t.page.locator(P + '.field-error').count()) === 5 && t.mode.requests.length === 0, await t.page.locator(P + '.field-error').count());
    await fillDriver(t.page);
    await t.page.click(submit);
    check('Early Access: consent is required', (await t.page.locator(P + '.field-error').count()) === 1 && t.mode.requests.length === 0);
    await t.page.check(P + 'input[name="consent"]');
    t.mode.v = 'slow';
    await t.page.dblclick(submit);
    check('Early Access: loading state while sending', (await t.page.locator(submit).isDisabled()) && /Sending/.test(await t.page.locator(submit).textContent()));
    await t.page.waitForSelector(P + '.result[data-kind="saved"]');
    check('Early Access: success message', /Received/.test(await t.page.locator(P + '.result').textContent()));
    check('Early Access: a double click sends once', t.mode.requests.length === 1);
    check('Early Access: request is a simple POST (no CORS preflight)', t.mode.requests[0].method === 'POST' && /^text\/plain/.test(t.mode.requests[0].type));
    check('Early Access: row in “Customer Leads”', same(t.rows('Customer Leads'), [['Test Rider', 'rider@example.com', "'+91 98765 43210", 'Visakhapatnam', 'Electric car', 'Test model', 'CCS2 (DC fast)', 'Test message', 'Yes', 'Website /contact', 'New']]), t.rows('Customer Leads'));
    await t.page.click(P + 'button:has-text("Start a new form")');
    await fillDriver(t.page);
    await t.page.check(P + 'input[name="consent"]');
    await t.page.click(submit);
    await t.page.waitForSelector(P + '.result[data-kind="duplicate"]');
    check('Early Access: the same details are not sent again', t.mode.requests.length === 1);
    check('Early Access: no console errors', !t.errors.length, t.errors);
    await t.close();
  }
  {
    const t = await open('/contact?form=driver');
    await fillDriver(t.page);
    await t.page.check(P + 'input[name="consent"]');
    for (const [mode, re] of [['offline', /could not reach/], ['garbage', /unexpected response/], ['lost', /could not reach/]]) {
      t.mode.v = mode;
      await t.page.click(submit);
      await t.page.waitForFunction(([s, r]) => new RegExp(r).test(document.querySelector(s)?.textContent || ''), [P + '.result[data-kind="error"]', re.source]);
      check(`Error (${mode}): message shown, details kept, no success claimed`, (await t.page.inputValue('#f-driver-name')) === 'Test Rider' && (await t.page.locator(P + '.result[data-kind="saved"]').count()) === 0);
    }
    t.mode.v = 'ok';
    await t.page.click(submit);
    await t.page.waitForSelector(P + '.result[data-kind="saved"]');
    check('Retry after a lost answer is recorded once', t.rows('Customer Leads').length === 1, t.rows('Customer Leads').length);
    await t.close();
  }
  {
    const t = await open('/contact?form=driver');
    await fillDriver(t.page);
    await t.page.fill('#f-driver-needs', 'my password: hunter2');
    await t.page.locator('#f-driver-needs').blur(); // the inline error appears and moves the checkbox
    await t.page.check(P + 'input[name="consent"]');
    await t.page.click(submit);
    check('Passwords typed into a message are refused before sending', /password/.test(await t.page.locator(P + '.field-error').textContent()) && !t.mode.requests.length);
    await t.page.fill('#f-driver-needs', 'ok');
    await t.page.locator('#f-driver-website').evaluate((el) => (el.value = 'spam'));
    await t.page.click(submit);
    await t.page.waitForSelector(P + '.result[data-kind="error"]');
    check('Honeypot blocks the submission', !t.mode.requests.length);
    await t.close();
  }
  {
    const t = await open('/contact?form=host');
    await t.page.fill('#f-host-name', 'Test Host');
    await t.page.fill('#f-host-email', 'host@example.com');
    await t.page.fill('#f-host-phone', '9876543210');
    await t.page.selectOption('#f-host-city', 'Visakhapatnam');
    await t.page.selectOption('#f-host-property', 'Independent house');
    await t.page.selectOption('#f-host-chargerType', 'Other EV charger');
    await t.page.selectOption('#f-host-availability', 'Evenings and nights');
    await t.page.selectOption('#f-host-permissionStatus', 'I own the property');
    await t.page.fill('#f-host-expectedPrice', 'ten');
    await t.page.locator('#f-host-expectedPrice').blur();
    check('Host Interest: expected price must be an amount', /amount in rupees/.test(await t.page.locator(P + '.field-error').textContent()));
    await t.page.fill('#f-host-expectedPrice', '9.50');
    await t.page.check(P + 'input[name="consent"]');
    await t.page.click(submit);
    await t.page.waitForSelector(P + '.result[data-kind="saved"]');
    check('Host Interest: row in “Host Interest”', same(t.rows('Host Interest'), [['Test Host', 'host@example.com', "'9876543210", 'Visakhapatnam', 'Independent house', 'Other EV charger', 'Evenings and nights', 9.5, 'I own the property', 'Yes', 'Website /contact', 'New']]), t.rows('Host Interest'));
    check('Host Interest: no console errors', !t.errors.length, t.errors);
    await t.close();
  }
  {
    const t = await open('/contact?form=partner');
    await t.page.fill('#f-partner-name', 'Test Partner');
    await t.page.fill('#f-partner-organisation', 'Test Org');
    await t.page.fill('#f-partner-email', 'partner@example.com');
    await t.page.selectOption('#f-partner-partnerType', 'Fleet or logistics');
    await t.page.fill('#f-partner-message', 'Hello');
    await t.page.check(P + 'input[name="consent"]');
    await t.page.click(submit);
    await t.page.waitForSelector(P + '.result[data-kind="saved"]');
    check('Partnership: row in “Contact Messages”', same(t.rows('Contact Messages')[0]?.slice(3, 5), ['Business Partnership', 'Organisation: Test Org\nPartnership area: Fleet or logistics\n\nHello']), t.rows('Contact Messages'));
    await t.page.goto(`${origin}/contact?form=general`);
    await t.page.fill('#f-general-name', 'Test General');
    await t.page.fill('#f-general-email', 'general@example.com');
    await t.page.selectOption('#f-general-topic', 'Media');
    await t.page.fill('#f-general-message', 'Hi');
    await t.page.check(P + 'input[name="consent"]');
    await t.page.click(submit);
    await t.page.waitForSelector(P + '.result[data-kind="saved"]');
    check('General enquiry: row in “Contact Messages”', same(t.rows('Contact Messages')[1]?.slice(3, 5), ['Media', 'Hi']), t.rows('Contact Messages'));
    await t.close();
  }
  {
    const t = await open('/contact');
    await t.page.fill('.cf input[autocomplete="name"]', 'Test Driver');
    await t.page.fill('.cf input[type="email"]', 'driver@example.com');
    await t.page.fill('.cf input[type="tel"]', '98765 43210');
    await t.page.click('.cf .chip:has-text("Technical Support")');
    await t.page.fill('.cf textarea', 'Testing the contact form.');
    await t.page.check('.cf-consent input');
    await t.page.dblclick('.cf-submit');
    await t.page.waitForSelector('.cf-done');
    check('Contact: row in “Contact Messages”, sent once', t.mode.requests.length === 1 && same(t.rows('Contact Messages'), [['Test Driver', 'driver@example.com', "'98765 43210", 'Technical Support', 'Testing the contact form.', 'Yes', 'Website /contact', 'New']]), t.rows('Contact Messages'));
    check('Contact: no console errors', !t.errors.length, t.errors);
    await t.close();
  }
  {
    const t = await open('/delete-account.html');
    check('Account deletion: no warning when connected', !(await t.page.locator('#config').isVisible()));
    await t.page.click('button[type="submit"]');
    check('Account deletion: validation', /Enter your name/.test(await t.page.textContent('#msg')) && !t.mode.requests.length);
    await t.page.fill('#name', 'Test Owner');
    await t.page.fill('#email', 'owner@example.com');
    await t.page.check('input[name="consent"]');
    t.mode.v = 'lost';
    await t.page.click('button[type="submit"]');
    await t.page.waitForFunction(() => /could not confirm/.test(document.getElementById('msg').textContent));
    t.mode.v = 'ok';
    await t.page.click('button[type="submit"]');
    await t.page.waitForFunction(() => /Request received/.test(document.getElementById('msg').textContent));
    check('Account deletion: recorded once in “Contact Messages”, also after a retry', t.rows('Contact Messages').length === 1 && same(t.rows('Contact Messages')[0].slice(3), ['Account deletion request', 'Please delete my account.', 'Yes', 'Website /delete-account', 'New']), t.rows('Contact Messages'));
    await t.close();
  }
  {
    // the script file is missing: the form must stay off instead of sending details in the address
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.route('**/delete-account.js', (r) => r.abort());
    await page.goto(`${origin}/delete-account.html`);
    await page.fill('#name', 'Test Owner');
    await page.fill('#email', 'owner@example.com');
    await page.press('#email', 'Enter');
    await page.waitForTimeout(300);
    check('Account deletion: without its script nothing is sent and the address stays clean', page.url() === `${origin}/delete-account.html` && (await page.locator('#f button').isDisabled()), page.url());
    await ctx.close();
  }
  for (const u of ['/contact', '/sign-in']) {
    const t = await open(u);
    check(`${u}: every form falls back to POST, never GET`, await t.page.evaluate(() => document.forms.length > 0 && [...document.forms].every((f) => f.method === 'post')));
    await t.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`\n${total - failed}/${total} form checks passed`);
process.exit(failed ? 1 : 0);

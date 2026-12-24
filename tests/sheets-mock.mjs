// Runs the real google-apps-script/Code.gs against a small in-memory stand-in for the Google services it uses.
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';

export function loadScript() {
  const sheets = new Map();
  const cache = new Map();
  let locked = false;
  const makeSheet = () => {
    const rows = [];
    return { rows, getLastRow: () => rows.length, appendRow: (r) => rows.push([...r]), setFrozenRows() {}, getRange: (r, c, n, m) => ({ getValues: () => rows.slice(r - 1, r - 1 + n).map((x) => x.slice(c - 1, c - 1 + m)) }) };
  };
  const ss = {
    setSpreadsheetTimeZone() {},
    getSheetByName: (n) => sheets.get(n) || null,
    insertSheet: (n) => {
      sheets.set(n, makeSheet());
      return sheets.get(n);
    },
  };
  const ctx = vm.createContext({
    console: { error() {} },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {} },
    LockService: { getScriptLock: () => ({ waitLock() { locked = true; }, releaseLock() { locked = false; } }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v) }) },
    ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: (body) => ({ body, setMimeType(m) { this.mime = m; return this; } }) },
    Utilities: { DigestAlgorithm: { SHA_256: 1 }, computeDigest: (_, s) => crypto.createHash('sha256').update(s).digest(), base64EncodeWebSafe: (b) => Buffer.from(b).toString('base64url') },
  });
  vm.runInContext(fs.readFileSync(new URL('../google-apps-script/Code.gs', import.meta.url), 'utf8'), ctx);
  return {
    sheets,
    ss,
    isLocked: () => locked,
    setup: () => ctx.setup(),
    health: () => JSON.parse(ctx.doGet().body),
    postForm: (parameter) => JSON.parse(ctx.doPost({ parameter, postData: { type: 'application/x-www-form-urlencoded', contents: 'x' } }).body),
    post: (body) => JSON.parse(ctx.doPost(body === undefined ? undefined : { postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).body),
  };
}

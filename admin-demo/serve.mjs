#!/usr/bin/env node
// NV_LOCAL_DEMO_ONLY — local, loopback-only static server for the Admin Control Centre demo. Zero dependencies.
// Serves the real console UI (web/static/admin) with demo.js (synthetic data + test sign-in). Never deploy this.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.NODE_ENV === 'production') { console.error('Refusing to start: the admin demo must never run in production.'); process.exit(1); }
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT || 5178);
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOTS = { '/demo/': here, '/admin/': path.join(here, '..', 'web', 'static', 'admin') };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${HOST}`);
  let file;
  if (url.pathname === '/' || url.pathname === '/index.html') file = path.join(here, 'index.html');
  else {
    const prefix = Object.keys(ROOTS).find((p) => url.pathname.startsWith(p));
    if (prefix && !url.pathname.endsWith('/config.js')) {
      const base = ROOTS[prefix];
      file = path.normalize(path.join(base, decodeURIComponent(url.pathname.slice(prefix.length))));
      if (!file.startsWith(base + path.sep)) file = null;   // path traversal guard
    }
  }
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile() || file.endsWith('serve.mjs')) { res.writeHead(404).end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(file).pipe(res);
});
server.listen(PORT, HOST, () => console.log(`NEARVOLT admin DEMO (synthetic data): http://${HOST}:${PORT}/  — Ctrl+C to stop`));

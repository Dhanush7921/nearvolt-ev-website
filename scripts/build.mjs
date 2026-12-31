// Production build for the NEARVOLT EV website.
// Uses esbuild directly (the same compiler Vite uses internally) and follows Vite's
// conventions: VITE_* variables from .env files, import.meta.env.BASE_URL, index.html template.
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Variables that are allowed into the public bundle. */
const isPublic = (k) => k.startsWith('VITE_') || k === 'GOOGLE_SHEETS_WEB_APP_URL';

export function loadEnv(mode) {
  const env = {};
  for (const name of ['.env', '.env.local', `.env.${mode}`, `.env.${mode}.local`]) {
    const file = path.join(root, name);
    if (!fs.existsSync(file)) continue;
    for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq < 1) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      env[key] = value;
    }
  }
  // Real environment variables win (used by GitHub Actions).
  for (const [k, v] of Object.entries(process.env)) if (isPublic(k) || k === 'BASE_PATH') env[k] = v;
  return env;
}

/** The public address. public/CNAME is the only place that holds the domain. */
export const siteUrl = `https://${fs.readFileSync(path.join(root, 'public', 'CNAME'), 'utf8').trim()}`;
const canonicalLink = (p) => `<link rel="canonical" href="${siteUrl}${p}" />`;

export function normalizeBase(b) {
  if (b === './') return './'; // relative build (hash routing), for hosts without a known path
  if (!b || b === '/') return '/';
  const trimmed = b.replace(/^\/+|\/+$/g, '');
  return trimmed ? `/${trimmed}/` : '/';
}

export function esbuildOptions({ mode, base, outdir, env }) {
  const publicEnv = Object.fromEntries(Object.entries(env).filter(([k]) => isPublic(k)));
  return {
    absWorkingDir: root,
    entryPoints: { main: 'src/main.tsx' },
    bundle: true,
    splitting: true,
    format: 'esm',
    outdir: path.join(outdir, 'assets'),
    entryNames: mode === 'production' ? '[name]-[hash]' : '[name]',
    chunkNames: 'chunk-[hash]',
    assetNames: '[name]-[hash]',
    ...(base === './' ? {} : { publicPath: `${base}assets/` }),
    metafile: true,
    minify: mode === 'production',
    sourcemap: mode === 'production' ? false : 'linked',
    target: ['es2020', 'chrome100', 'safari15', 'firefox100', 'edge100'],
    jsx: 'automatic',
    legalComments: 'none',
    loader: { '.woff': 'file', '.woff2': 'file', '.png': 'file', '.webp': 'file', '.jpg': 'file', '.svg': 'file' },
    define: {
      'import.meta.env': JSON.stringify({ ...publicEnv, BASE_URL: base, MODE: mode, DEV: mode !== 'production', PROD: mode === 'production' }),
      'process.env.NODE_ENV': JSON.stringify(mode === 'production' ? 'production' : 'development'),
    },
    logLevel: 'warning',
  };
}

const routes = JSON.parse(fs.readFileSync(path.join(root, 'src/config/routes.json'), 'utf8'));
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function writeHtml({ outdir, base, metafile, dev = false, brand = 'NEARVOLT EV' }) {
  const outputs = Object.entries(metafile.outputs);
  const entry = outputs.find(([, o]) => o.entryPoint === 'src/main.tsx');
  if (!entry) throw new Error('Entry output not found');
  const rel = (p) => base + path.relative(outdir, path.join(root, p)).split(path.sep).join('/');
  const js = rel(entry[0]);
  const css = entry[1].cssBundle ? rel(entry[1].cssBundle) : null;
  let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  html = html.replaceAll('%BASE_URL%', base).replaceAll('%SITE_URL%', siteUrl);
  const tags = [
    css ? `<link rel="stylesheet" href="${css}">` : '',
    `<script type="module" src="${js}"></script>`,
    dev ? `<script>new EventSource('/esbuild').addEventListener('change', () => location.reload())</script>` : '',
  ].filter(Boolean).join('\n    ');
  html = html.replace('<!--app-assets-->', tags);
  // GitHub Pages serves a route at /name/. The not-found page has no address of its own.
  const canonical = (r) => (r.path ? canonicalLink(r.path === '/' ? '/' : `${r.path}/`) : '');
  const page = (r) => html.replace('<!--canonical-->', canonical(r)).replaceAll('%TITLE%', esc(`${r.title} | ${brand}`)).replaceAll('%DESCRIPTION%', esc(r.description));
  fs.writeFileSync(path.join(outdir, 'index.html'), page(routes[0]));
  if (!dev) {
    // One real HTML file per route so GitHub Pages answers 200 (with the right title) for deep links.
    for (const r of base === './' ? [] : routes.slice(1)) {
      const dir = path.join(outdir, r.path.replace(/^\//, ''));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'index.html'), page(r));
    }
    // Unknown paths get the app too, which renders its not-found page.
    fs.writeFileSync(path.join(outdir, '404.html'), page({ title: 'Page not found', description: routes[0].description }));
    fs.writeFileSync(path.join(outdir, '.nojekyll'), '');
  }
}

export function copyPublic(outdir, env) {
  const pub = path.join(root, 'public');
  if (fs.existsSync(pub)) fs.cpSync(pub, outdir, { recursive: true });
  // Static pages: privacy policy, terms, account deletion.
  const web = path.join(root, 'web', 'static');
  if (fs.existsSync(web)) {
    fs.cpSync(web, outdir, { recursive: true });
    for (const f of fs.readdirSync(web).filter((n) => n.endsWith('.html'))) {
      const file = path.join(outdir, f);
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('</head>', `${canonicalLink(`/${f}`)}</head>`));
    }
  }
  fs.writeFileSync(path.join(outdir, 'nv-config.js'), `window.NV_PUBLIC_CONFIG = ${JSON.stringify({ sheetsUrl: env.GOOGLE_SHEETS_WEB_APP_URL || '' })};\n`);
}

async function main() {
  const mode = 'production';
  const env = loadEnv(mode);
  const base = normalizeBase(env.BASE_PATH ?? '/');
  const outdir = path.join(root, process.env.OUT_DIR || 'dist');
  fs.rmSync(outdir, { recursive: true, force: true });
  fs.mkdirSync(outdir, { recursive: true });
  const t0 = Date.now();
  const result = await esbuild.build(esbuildOptions({ mode, base, outdir, env }));
  copyPublic(outdir, env);
  writeHtml({ outdir, base, metafile: result.metafile, brand: 'NEARVOLT EV' });
  const sizes = Object.entries(result.metafile.outputs)
    .map(([file, o]) => `  ${path.relative(root, file).padEnd(48)} ${(o.bytes / 1024).toFixed(1).padStart(8)} kB`)
    .join('\n');
  console.log(`Built in ${Date.now() - t0} ms  (base: ${base}, Google Sheets forms: ${env.GOOGLE_SHEETS_WEB_APP_URL ? 'URL set' : 'NOT CONFIGURED - set GOOGLE_SHEETS_WEB_APP_URL'})\n${sizes}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

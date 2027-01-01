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
  // A placeholder from .env.example means "not set".
  for (const k of Object.keys(env)) if (/^\s*PLACEHOLDER/i.test(env[k])) env[k] = '';
  return env;
}

/** The public address. public/CNAME is the only place that holds the domain. */
export const siteUrl = `https://${fs.readFileSync(path.join(root, 'public', 'CNAME'), 'utf8').trim()}`;
const pageUrl = (p) => `${siteUrl}${p}`;
const INDEX = 'index, follow, max-image-preview:large';
/** Search tags of one page. `p` is its public address; a page without one (not found) gets no canonical link. */
const seoTags = (p, noindex) =>
  [
    `<meta name="robots" content="${noindex ? 'noindex, follow' : INDEX}" />`,
    p ? `<link rel="canonical" href="${pageUrl(p)}" />` : '',
    p ? `<meta property="og:url" content="${pageUrl(p)}" />` : '',
  ].filter(Boolean).join('\n    ');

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

/** GitHub Pages serves a route at /name/. */
const routeUrl = (r) => (r.path === '/' ? '/' : `${r.path}/`);

/** Only facts that are confirmed in public. Add an address, email or social profiles once they exist; never guess one. */
function structuredData(brand) {
  const organization = `${siteUrl}/#organization`;
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': organization,
        name: brand,
        url: `${siteUrl}/`,
        logo: { '@type': 'ImageObject', url: `${siteUrl}/brand/app-icon-512.png`, width: 512, height: 512 },
        description: routes[0].description,
        areaServed: { '@type': 'City', name: 'Visakhapatnam', containedInPlace: { '@type': 'State', name: 'Andhra Pradesh' } },
        knowsAbout: ['Home EV charging', 'Peer-to-peer EV charging', 'Emergency EV charging'],
      },
      { '@type': 'WebSite', '@id': `${siteUrl}/#website`, name: brand, url: `${siteUrl}/`, inLanguage: 'en-IN', publisher: { '@id': organization } },
    ],
  };
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

/** robots.txt and sitemap.xml. Pages marked noindex stay crawlable, because a crawler must read a page to see its noindex. */
function writeCrawlerFiles(outdir) {
  const urls = [...routes.filter((r) => !r.noindex).map(routeUrl), ...STATIC_PAGES.map((f) => `/${f}`)];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${pageUrl(u)}</loc></url>`).join('\n')}\n</urlset>\n`;
  fs.writeFileSync(path.join(outdir, 'sitemap.xml'), xml);
  fs.writeFileSync(path.join(outdir, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`);
}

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
  // Links for visitors and crawlers without JavaScript.
  html = html.replace('<!--page-links-->', routes.filter((r) => !r.noindex).map((r) => `<a href="${base === './' ? './' : base + routeUrl(r).slice(1)}">${esc(r.title)}</a>`).join(' | '));
  // The not-found page has no address of its own.
  const page = (r) => html.replace('<!--seo-->', seoTags(r.path && routeUrl(r), r.noindex) + (r.path === '/' ? `\n    ${structuredData(brand)}` : '')).replaceAll('%TITLE%', esc(`${r.title} | ${brand}`)).replaceAll('%DESCRIPTION%', esc(r.description));
  fs.writeFileSync(path.join(outdir, 'index.html'), page(routes[0]));
  if (!dev) {
    // One real HTML file per route so GitHub Pages answers 200 (with the right title) for deep links.
    for (const r of base === './' ? [] : routes.slice(1)) {
      const dir = path.join(outdir, r.path.replace(/^\//, ''));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'index.html'), page(r));
    }
    // Unknown paths get the app too, which renders its not-found page.
    fs.writeFileSync(path.join(outdir, '404.html'), page({ title: 'Page not found', description: 'This page does not exist on the NEARVOLT EV website.', noindex: true }));
    fs.writeFileSync(path.join(outdir, '.nojekyll'), '');
    writeCrawlerFiles(outdir);
  }
}

const STATIC_DIR = path.join(root, 'web', 'static');
const STATIC_PAGES = fs.existsSync(STATIC_DIR) ? fs.readdirSync(STATIC_DIR).filter((n) => n.endsWith('.html')) : [];

export function copyPublic(outdir, env) {
  const pub = path.join(root, 'public');
  if (fs.existsSync(pub)) fs.cpSync(pub, outdir, { recursive: true });
  // Static pages: privacy policy, terms, account deletion.
  if (STATIC_PAGES.length) {
    fs.cpSync(STATIC_DIR, outdir, { recursive: true });
    for (const f of STATIC_PAGES) {
      const file = path.join(outdir, f);
      // Passages about Google Analytics are published only when this build has it.
      const text = fs.readFileSync(file, 'utf8').replace(/<!--ga:(on|off)-->([\s\S]*?)<!--\/ga-->/g, (_, when, body) => ((when === 'on') === isGaId(env.VITE_GA_MEASUREMENT_ID) ? body : ''));
      const title = text.match(/<title>([^<]+)</)[1];
      const description = text.match(/<meta name="description" content="([^"]+)"/)[1];
      const og = { type: 'website', locale: 'en_IN', site_name: 'NEARVOLT EV', title, description, image: `${siteUrl}/brand/og-image.png` };
      const tags = Object.entries(og).map(([k, v]) => `<meta property="og:${k}" content="${v}" />`).join('\n');
      fs.writeFileSync(file, text.replace('</head>', () => `${seoTags(`/${f}`)}\n${tags}\n<link rel="apple-touch-icon" href="brand/app-icon-180.png"></head>`));
    }
  }
  fs.writeFileSync(path.join(outdir, 'nv-config.js'), `window.NV_PUBLIC_CONFIG = ${JSON.stringify({ sheetsUrl: isSheetsUrl((env.GOOGLE_SHEETS_WEB_APP_URL || '').trim()) ? env.GOOGLE_SHEETS_WEB_APP_URL.trim() : '' })};\n`);
}

const isSheetsUrl = (v) => /^https:\/\/script\.google\.com\/(?:[\w.-]+\/)*s\/[\w-]+\/exec$/.test(v); // as in src/config/site.ts
const isGaId = (v) => /^G-[A-Z0-9]{6,15}$/.test((v || '').trim()); // as in src/lib/analytics.ts
const REQUIRED = {
  VITE_FIREBASE_API_KEY: 'sign-in',
  VITE_FIREBASE_AUTH_DOMAIN: 'sign-in',
  VITE_FIREBASE_PROJECT_ID: 'sign-in',
  VITE_FIREBASE_APP_ID: 'sign-in',
  GOOGLE_SHEETS_WEB_APP_URL: 'forms',
};
/**
 * Without a required value the build works, with sign-in or the forms switched off. The publishing workflow sets
 * REQUIRE_PRODUCTION_CONFIG=1, which stops the build instead. Only names are printed, never values.
 */
function checkConfig(env) {
  const github = process.env.GITHUB_ACTIONS === 'true';
  const value = (k) => (env[k] || '').trim();
  const missing = Object.keys(REQUIRED).filter((k) => !value(k) || (k === 'GOOGLE_SHEETS_WEB_APP_URL' && !isSheetsUrl(value(k))));
  if (missing.length && process.env.REQUIRE_PRODUCTION_CONFIG === '1') {
    const text = `Nothing was built or published. Missing or not valid: ${missing.join(', ')}. Add them under Settings -> Secrets and variables -> Actions -> Secrets.`;
    console.error(github ? `::error title=Website configuration missing::${text}` : `ERROR: ${text}`);
    process.exit(1);
  }
  const off = [...new Set(missing.map((k) => REQUIRED[k]))];
  if (off.length) console.warn(`Switched off in this build: ${off.join(' and ')}. Not set: ${missing.join(', ')}.`);
  if (!value('VITE_CONTACT_EMAIL')) console.warn('Optional and not set: VITE_CONTACT_EMAIL.');
  if (!isGaId(value('VITE_GA_MEASUREMENT_ID'))) console.warn(`Google Analytics is off: VITE_GA_MEASUREMENT_ID is ${value('VITE_GA_MEASUREMENT_ID') ? 'not a valid G- ID' : 'not set'}.`);
}

async function main() {
  const mode = 'production';
  const env = loadEnv(mode);
  checkConfig(env); // before the previous build is removed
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
  console.log(`Built in ${Date.now() - t0} ms\n${sizes}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

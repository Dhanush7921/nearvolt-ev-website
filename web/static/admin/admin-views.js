// NEARVOLT EV Admin Control Centre V2 — UI module.
// It receives an already-authenticated `api` function: it never signs anyone in, never holds credentials, and every action is
// authorised by the backend (admin claim + MFA + App Check). Rendering uses DOM APIs only (no innerHTML) to prevent XSS.

let api, $app, envName = 'production';

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'class') el.className = v; else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}
export const fmt = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '');
export const pill = (s) => h('span', { class: `pill ${s}` }, s);
export function toast(msg) { const t = h('div', { class: 'toast', role: 'status' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3500); }

// ---------- Theme (per-viewer convenience; storage may be unavailable) ----------
const THEMES = ['system', 'light', 'dark'];
function getTheme() { try { return localStorage.getItem('nv-admin-theme') || 'system'; } catch { return 'system'; } }
export function applyTheme(t = getTheme()) {
  if (t === 'system') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t);
  try { localStorage.setItem('nv-admin-theme', t); } catch { /* storage unavailable */ }
}
export function themeToggle() {
  const sel = h('select', { 'aria-label': 'Theme', class: 'theme' }, THEMES.map((t) => h('option', { value: t, selected: t === getTheme() }, t[0].toUpperCase() + t.slice(1))));
  sel.addEventListener('change', () => applyTheme(sel.value));
  return sel;
}

// ---------- Layout ----------
const NAV = [
  ['Overview', [['overview', 'Dashboard'], ['reports', 'Reports & exports']]],
  ['People', [['users', 'Drivers & hosts'], ['hosts', 'Host verification'], ['deletions', 'Deletion requests']]],
  ['Operations', [['sessions', 'Live sessions'], ['requests', 'Charging requests'], ['complaints', 'Support & complaints'], ['notify', 'Notifications']]],
  ['Content', [['catalogue', 'EV catalogue'], ['images', 'Image licences'], ['knowledge', 'VOLT AI knowledge']]],
  ['Platform', [['settings', 'Service areas & versions'], ['sheets', 'Google Sheets sync'], ['security', 'Security events'], ['audit', 'Audit log'], ['payments', 'Payments']]],
];
const LABEL = Object.fromEntries(NAV.flatMap(([, items]) => items));
let current = (location.hash.slice(1) in LABEL) ? location.hash.slice(1) : 'overview';
let timers = [];

export function startConsole(opts) {
  api = opts.api; $app = opts.root; envName = opts.env || 'production';
  applyTheme();
  shell();
}
function shell() {
  timers.forEach(clearInterval); timers = [];
  const nav = h('nav', { class: 'side', 'aria-label': 'Admin sections' }, NAV.map(([group, items]) => h('div', { class: 'group' }, h('p', { class: 'group-label' }, group),
    items.map(([k, v]) => h('button', { class: 'nav-item', 'aria-current': k === current ? 'page' : null, onclick: () => { current = k; location.hash = k; shell(); } },
      v, k === 'payments' ? h('span', { class: 'tag' }, 'Unavailable') : null)))));
  const body = h('section', { id: 'view', 'aria-live': 'polite' }, h('p', { class: 'muted' }, 'Loading…'));
  const head = h('div', { class: 'view-head' }, h('h1', {}, LABEL[current]), envName === 'demo' ? pill('DEMO') : null);
  $app.replaceChildren(h('div', { class: 'layout' }, nav, h('div', { class: 'content' }, head, body)));
  (VIEWS[current] || VIEWS.overview)(body).catch((e) => body.replaceChildren(h('p', { class: 'err', role: 'alert' }, e.message)));
}
export function table(cols, rows) {
  return h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, cols.map((c) => h('th', {}, c[0])))),
    h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, cols.map((c) => h('td', {}, c[1](r))))) : h('tr', {}, h('td', { colspan: cols.length, class: 'muted' }, 'Nothing here.')))));
}
function pager(load) {
  let cursor = null; const wrap = h('div'); const more = h('button', { class: 'ghost', onclick: () => go() }, 'Load more');
  async function go(reset) { if (reset) { cursor = null; wrap.replaceChildren(); } const d = await load(cursor); wrap.append(d.node); cursor = d.nextCursor; more.hidden = !cursor; }
  return { el: h('div', {}, wrap, more), go };
}
export function modal(title, ...content) {
  const d = h('dialog', { 'aria-label': title }, h('div', { class: 'body' }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, title), h('button', { class: 'ghost', onclick: () => d.close() }, 'Close')), ...content));
  d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); return d;
}
const reasonPrompt = (label) => { const r = prompt(label); return r && r.trim().length >= 5 ? r.trim() : (r != null && toast('Reason must be at least 5 characters.'), null); };
const stat = (v, label, alert) => h('div', { class: 'card stat' + (alert ? ' alert' : '') }, h('b', {}, v ?? '—'), label);
const capPills = (x) => h('span', { class: 'row tight' }, x.capabilities?.driver || x.role === 'customer' ? pill('DRIVER') : null, x.capabilities?.host || x.role === 'host' ? pill('HOST') : null);
async function staticJson(path) { const r = await fetch(new URL(path, import.meta.url), { cache: 'no-cache' }); if (!r.ok) throw new Error(`Could not load ${path}`); return r.json(); }

// ---------- Charts (dependency-free SVG; CSP allows no external scripts) ----------
const SVGNS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };
function funnelChart(a) {
  const W = 720, H = 220, P = { l: 34, r: 8, t: 12, b: 26 }, n = a.series.length;
  const max = Math.max(1, ...a.series.map((d) => d.created));
  const bw = (W - P.l - P.r) / n, y = (v) => H - P.b - (v / max) * (H - P.t - P.b);
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Requests per day for ${n} days: ${a.totals.created} created, ${a.totals.completed} completed`, class: 'chart' });
  for (const t of [0, 0.5, 1]) { const v = Math.round(max * t); svg.append(sv('line', { x1: P.l, x2: W - P.r, y1: y(v), y2: y(v), class: 'grid-line' }), sv('text', { x: P.l - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'axis' }, String(v))); }
  a.series.forEach((d, i) => {
    const x = P.l + i * bw, w = Math.max(3, bw * 0.62);
    const g = sv('g', {}, sv('title', {}, `${d.date}: ${d.created} created, ${d.completed} completed, ${d.lost} expired/declined/cancelled`));
    g.append(sv('rect', { x: x + (bw - w) / 2, y: y(d.created), width: w, height: Math.max(0, H - P.b - y(d.created)), rx: 3, class: 'bar-created' }));
    g.append(sv('rect', { x: x + (bw - w) / 2, y: y(d.completed), width: w, height: Math.max(0, H - P.b - y(d.completed)), rx: 3, class: 'bar-completed' }));
    svg.append(g);
    if (i % Math.ceil(n / 7) === 0 || i === n - 1) svg.append(sv('text', { x: x + bw / 2, y: H - 8, 'text-anchor': 'middle', class: 'axis' }, d.date.slice(5)));
  });
  const rate = a.completionRate == null ? '—' : `${a.completionRate}%`;
  return [h('div', { class: 'row chart-head' }, h('h3', {}, `Requests · last ${n} days`), h('span', { class: 'legend created' }, 'Created'), h('span', { class: 'legend completed' }, 'Completed')),
    svg, h('div', { class: 'row kpis' }, h('span', {}, h('b', {}, a.totals.created), ' created'), h('span', {}, h('b', {}, a.totals.completed), ' completed'),
      h('span', {}, h('b', {}, a.totals.lost), ' expired / declined / cancelled'), h('span', {}, h('b', {}, rate), ' completion rate'))];
}

const IMAGE_LICENCES = ['CC0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'OEM_PRESS_PERMISSION', 'OWNED', 'OTHER'];
const ACTIVE_SESSION = ['ACCEPTED', 'ARRIVED', 'CHARGING'];

// ---------- Views ----------
export const VIEWS = {
  async overview(el) {
    const d = await api('/admin/overview');
    const chartBox = h('div', { class: 'card chart-card' }, h('p', { class: 'muted' }, 'Loading request trend…'));
    el.replaceChildren(h('div', { class: 'grid' },
      stat(d.users, 'Users'), stat(d.hostsApproved, 'Approved hosts'), stat(d.hostsPending, 'Hosts awaiting review', d.hostsPending > 0), stat(d.activeRequests, 'Active requests'),
      stat(d.requestsLast24h, 'Requests (24 h)'), stat(d.completedLast24h, 'Completed (24 h)'), stat(d.openComplaints, 'Open complaints'),
      stat(d.urgentComplaints, 'Urgent safety reports', d.urgentComplaints > 0), stat(d.sheetsPending, 'Sheets rows pending')), chartBox,
      h('p', { class: 'muted' }, `${envName === 'demo' ? 'Synthetic demo data' : 'Live data'} · generated ${fmt(d.generatedAt)}`));
    try { chartBox.replaceChildren(...funnelChart(await api('/admin/analytics?days=14'))); }
    catch (e) { chartBox.replaceChildren(h('p', { class: 'err' }, `Trend unavailable: ${e.message}`)); }
  },
  async users(el) {
    const mode = h('select', { 'aria-label': 'Mode filter' }, [['', 'All accounts'], ['driver', 'Drivers'], ['host', 'Hosts'], ['dual', 'Driver + host']].map(([v, t]) => h('option', { value: v }, t)));
    const has = (x, m) => (m === 'driver' ? x.capabilities?.driver || x.role === 'customer' : x.capabilities?.host || x.role === 'host');
    const p = pager(async (cursor) => {
      const d = await api(`/admin/users?limit=25${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      const items = d.items.filter((x) => !mode.value || (mode.value === 'dual' ? has(x, 'driver') && has(x, 'host') : has(x, mode.value)));
      return { nextCursor: d.nextCursor, node: table([['Name', (x) => x.name || '—'], ['Modes', capPills], ['Primary role', (x) => x.role || '—'],
        ['Contact', (x) => [x.email, x.phone].filter(Boolean).join(' · ')], ['Status', (x) => pill(x.status || 'ACTIVE')], ['Joined', (x) => fmt(x.createdAt)],
        ['', (x) => x.status === 'DISABLED'
          ? h('button', { class: 'ghost', onclick: async () => { await api(`/admin/users/${x.uid}/enable`, { method: 'POST' }); toast('Enabled'); p.go(true); } }, 'Enable')
          : h('button', { class: 'danger', onclick: async () => { const r = reasonPrompt('Reason for disabling this account'); if (r) { await api(`/admin/users/${x.uid}/disable`, { method: 'POST', body: { reason: r } }); toast('Disabled'); p.go(true); } } }, 'Disable')]], items) };
    });
    mode.addEventListener('change', () => p.go(true));
    el.replaceChildren(h('div', { class: 'row' }, h('label', {}, 'Show'), mode,
      h('span', { class: 'muted' }, 'One account per person: Driver and Host modes share the same UID. Host mode alone never approves a listing.')), p.el);
    await p.go(true);
  },
  async hosts(el) {
    const sel = h('select', { 'aria-label': 'Status filter' }, ['PENDING_REVIEW', 'APPROVED', 'SUSPENDED', 'REJECTED', 'DRAFT', ''].map((s) => h('option', { value: s }, s || 'All')));
    const p = pager(async (cursor) => {
      const d = await api(`/admin/hosts?limit=25${sel.value ? `&status=${sel.value}` : ''}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      return { nextCursor: d.nextCursor, node: table([['Host', (x) => x.displayName || x.uid], ['Status', (x) => pill(x.status)], ['Area', (x) => x.serviceAreaId || ''],
        ['Equipment', (x) => x.equipment ? `${x.equipment.powerKw} kW · ${x.equipment.currentA} A · ${x.equipment.phase} · ${x.equipment.connectors.join(', ')}` : '—'],
        ['Socket safety', (x) => socketBadge(x)], ['Files', (x) => `${x.photos.length} photos · ${x.documents.length} docs`],
        ['Updated', (x) => fmt(x.updatedAt)], ['', (x) => h('button', { class: 'ghost', onclick: () => hostDetail(x.uid, () => p.go(true)) }, 'Review')]], d.items) };
    });
    sel.addEventListener('change', () => p.go(true));
    el.replaceChildren(h('div', { class: 'row' }, h('label', {}, 'Status'), sel), p.el); await p.go(true);
  },
  async sessions(el) {
    const box = h('div');
    const load = async () => {
      const lists = await Promise.all(ACTIVE_SESSION.map((s) => api(`/admin/requests?limit=50&status=${s}`)));
      const items = lists.flatMap((l) => l.items);
      const now = Date.now();
      box.replaceChildren(h('div', { class: 'grid' }, ACTIVE_SESSION.map((s, i) => stat(lists[i].items.length, s[0] + s.slice(1).toLowerCase()))),
        table([['Status', (x) => pill(x.status)], ['Driver', (x) => x.customerName], ['Host', (x) => x.hostName], ['Vehicle', (x) => `${x.vehicleType} · ${x.connector}`],
          ['Battery', (x) => x.batteryPercent == null ? '—' : h('span', { class: x.urgent ? 'pill URGENT' : 'pill' }, `${x.batteryPercent}%`)], ['Session PIN', (x) => pill(x.pinState)],
          ['Elapsed', (x) => x.createdAt ? `${Math.max(0, Math.round((now - new Date(x.createdAt)) / 60000))} min` : '—'], ['Timeline', (x) => x.history.map((e) => e.to).join(' → ')]], items),
        h('p', { class: 'muted' }, `Refreshes every 30 s · last update ${new Date().toLocaleTimeString('en-IN')}. Session PINs are never shown to admins.`));
    };
    el.replaceChildren(box); await load();
    timers.push(setInterval(() => load().catch((e) => toast(e.message)), 30000));
  },
  async requests(el) {
    const sel = h('select', { 'aria-label': 'Status filter' }, ['', 'REQUESTED', 'ACCEPTED', 'ARRIVED', 'CHARGING', 'COMPLETED', 'DISPUTED', 'EXPIRED', 'CANCELLED', 'REJECTED'].map((s) => h('option', { value: s }, s || 'All')));
    const p = pager(async (cursor) => {
      const d = await api(`/admin/requests?limit=25${sel.value ? `&status=${sel.value}` : ''}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      return { nextCursor: d.nextCursor, node: table([['Created', (x) => fmt(x.createdAt)], ['Status', (x) => pill(x.status)], ['Driver', (x) => x.customerName], ['Host', (x) => x.hostName],
        ['Vehicle', (x) => `${x.vehicleType} · ${x.connector}`], ['Battery', (x) => x.batteryPercent == null ? '—' : h('span', { class: x.urgent ? 'pill URGENT' : 'pill' }, `${x.batteryPercent}%${x.urgent ? ' · urgent' : ''}`)],
        ['Session PIN', (x) => pill(x.pinState)], ['Distance', (x) => `${x.straightLineKm} km`], ['History', (x) => x.history.map((e) => e.to).join(' → ')],
        ['', (x) => x.status === 'REQUESTED' ? h('button', { class: 'ghost', onclick: async () => { const r = reasonPrompt('Reason for closing this request'); if (r) { await api(`/admin/requests/${x.id}/cancel`, { method: 'POST', body: { reason: r } }); toast('Closed'); p.go(true); } } }, 'Close') : '']], d.items) };
    });
    sel.addEventListener('change', () => p.go(true));
    el.replaceChildren(h('div', { class: 'row' }, h('label', {}, 'Status'), sel), p.el); await p.go(true);
  },
  async complaints(el) {
    const p = pager(async (cursor) => {
      const d = await api(`/admin/complaints?limit=25${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      return { nextCursor: d.nextCursor, node: table([['Created', (x) => fmt(x.createdAt)], ['Priority', (x) => pill(x.priority)], ['Category', (x) => x.category], ['Status', (x) => pill(x.status)],
        ['Message', (x) => x.message], ['Request', (x) => x.requestId || ''], ['', (x) => h('button', { class: 'ghost', onclick: () => complaintEdit(x, () => p.go(true)) }, 'Update')]], d.items) };
    });
    el.replaceChildren(h('p', { class: 'muted' }, 'Tickets from the app, including [Vehicle data], [Bug] and [Feedback] reports. Unsafe-charging reports are URGENT.'), p.el); await p.go(true);
  },
  async deletions(el) {
    const d = await api('/admin/deletion-requests?limit=50');
    el.replaceChildren(h('p', { class: 'muted' }, 'Requests from the public deletion page. Verify ownership with the contact before deleting.'), table([['Received', (x) => fmt(x.createdAt)], ['Contact', (x) => x.contact], ['Details', (x) => x.details], ['Status', (x) => pill(x.status)]], d.items));
  },
  async catalogue(el) {
    const [cat, imgs] = await Promise.all([staticJson('data/vehicles.json'), api('/admin/catalogue/images')]);
    const byVehicle = {}; for (const x of imgs.items) (byVehicle[x.vehicleId] ||= []).push(x);
    const q = h('input', { type: 'search', placeholder: 'Search brand, model or variant', 'aria-label': 'Search catalogue' });
    const out = h('div');
    const nv = (v) => (v == null ? h('span', { class: 'muted' }, 'n/v') : v);
    const render = () => {
      const t = q.value.toLowerCase();
      const rows = cat.vehicles.filter((v) => !t || `${v.brand} ${v.model} ${v.variant || ''}`.toLowerCase().includes(t));
      out.replaceChildren(table([['ID', (v) => v.id], ['Vehicle', (v) => h('span', {}, h('b', {}, v.model), h('br'), h('span', { class: 'muted' }, `${v.brand} · ${v.variant || ''}`))],
        ['Battery', (v) => nv(v.batteryKwh && `${v.batteryKwh} kWh`)], ['AC max', (v) => nv(v.acMaxKw && `${v.acMaxKw} kW`)], ['DC max', (v) => nv(v.dcMaxKw && `${v.dcMaxKw} kW`)],
        ['Inlets', (v) => [v.acConnector, v.dcConnector].filter(Boolean).join(' + ') || h('span', { class: 'muted' }, 'unverified')],
        ['Image', (v) => { const l = byVehicle[v.id] || []; const a = l.find((x) => x.status === 'APPROVED'); return a ? pill('APPROVED') : l.some((x) => x.status === 'PENDING_REVIEW') ? pill('PENDING_REVIEW') : h('span', { class: 'muted' }, 'Illustration'); }],
        ['Source', (v) => v.sourceUrl ? h('a', { href: v.sourceUrl, target: '_blank', rel: 'noopener noreferrer' }, 'source') : '—'],
        ['', (v) => h('button', { class: 'ghost', onclick: () => imageForm(v, () => shell()) }, 'Add image')]], rows));
    };
    q.addEventListener('input', render);
    const c = cat.meta.counts || {};
    el.replaceChildren(h('div', { class: 'grid' }, stat(c.configurations, 'Configurations'), stat(c.models, 'Models'), stat(c.verifiedAcMaxKw, 'Verified AC limits'),
      stat(c.verifiedDcMaxKw, 'Verified DC limits'), stat(imgs.items.filter((x) => x.status === 'APPROVED').length, 'Licensed images')),
      h('p', { class: 'muted' }, `Research cut-off ${cat.meta.researchCutoff}. Read-only here: catalogue data changes go through scripts/build-vehicle-catalogue.py and an app release. "n/v" = not publicly verified.`),
      h('div', { class: 'row' }, q), out);
    render();
  },
  async images(el) {
    const d = await api('/admin/catalogue/images');
    el.replaceChildren(h('p', { class: 'muted' }, 'Only images with confirmed commercial-use rights can be approved. The app keeps labelled illustrations until approved images are shipped in a reviewed build.'),
      table([['Vehicle', (x) => x.vehicleId], ['Status', (x) => pill(x.status)], ['Licence', (x) => x.licence], ['Attribution', (x) => x.attribution || '—'],
        ['Commercial use', (x) => (x.commercialUseConfirmed ? 'Confirmed' : h('span', { class: 'err' }, 'Not confirmed'))],
        ['Links', (x) => h('span', {}, h('a', { href: x.sourceUrl, target: '_blank', rel: 'noopener noreferrer' }, 'source'), ' · ', h('a', { href: x.imageUrl, target: '_blank', rel: 'noopener noreferrer' }, 'image'))],
        ['Decided', (x) => x.decidedAt ? `${fmt(x.decidedAt)} · ${x.decisionReason || ''}` : '—'],
        ['', (x) => x.status === 'PENDING_REVIEW' ? h('span', { class: 'row tight' },
          h('button', { onclick: () => decide(x.id, 'APPROVE') }, 'Approve'), h('button', { class: 'ghost', onclick: () => decide(x.id, 'REJECT') }, 'Reject')) : '']], d.items));
    async function decide(id, decision) {
      const reason = reasonPrompt(decision === 'APPROVE' ? 'Approval note (licence checked, where)' : 'Reason for rejection');
      if (!reason) return;
      try { await api(`/admin/catalogue/images/${id}/decision`, { method: 'POST', body: { decision, reason } }); toast('Saved'); shell(); } catch (e) { toast(e.message); }
    }
  },
  async knowledge(el) {
    const [kb, sources, rev] = await Promise.all([staticJson('data/knowledge.json'), staticJson('data/sources.json'), api('/admin/knowledge/reviews')]);
    const reviews = Object.fromEntries(rev.items.map((x) => [x.id, x]));
    const q = h('input', { type: 'search', placeholder: 'Search id, category or answer', 'aria-label': 'Search knowledge' });
    const cat = h('select', { 'aria-label': 'Category' }, ['', ...new Set(kb.map((x) => x.category))].map((c) => h('option', { value: c }, c || 'All categories')));
    const out = h('div');
    const render = () => {
      const t = q.value.toLowerCase();
      out.replaceChildren(table([['ID', (x) => x.id], ['Category', (x) => x.category], ['Answer', (x) => x.answer], ['Source', (x) => sources[x.source]?.title || x.source],
        ['Bundle status', (x) => pill(x.reviewStatus === 'needs-review' ? 'NEEDS_REVIEW' : 'REVIEWED')],
        ['Admin review', (x) => reviews[x.id] ? h('span', {}, pill(reviews[x.id].status), h('br'), h('span', { class: 'muted' }, fmt(reviews[x.id].updatedAt))) : h('span', { class: 'muted' }, '—')],
        ['', (x) => h('button', { class: 'ghost', onclick: () => knowledgeForm(x, reviews[x.id]) }, 'Review')]],
        kb.filter((x) => (!cat.value || x.category === cat.value) && (!t || `${x.id} ${x.category} ${x.answer}`.toLowerCase().includes(t)))));
    };
    q.addEventListener('input', render); cat.addEventListener('change', render);
    el.replaceChildren(h('div', { class: 'grid' }, stat(kb.length, 'Knowledge records'), stat(kb.filter((x) => x.reviewStatus === 'needs-review').length, 'Excluded (needs review)'),
      stat(rev.items.length, 'Admin review records'), stat(rev.items.filter((x) => x.status !== 'REVIEWED').length, 'Open review items')),
      h('p', { class: 'muted' }, 'VOLT AI is knowledge-based, not generative. Reviews and proposed wording are recorded here and ship only in the next reviewed app build; nothing changes in users\' apps directly.'),
      h('div', { class: 'row' }, q, cat), out);
    render();
  },
  async security(el) {
    const d = await api('/admin/security-events?limit=50');
    const p = d.posture || {};
    const flag = (on, label) => h('div', { class: 'card stat' + (on ? '' : ' alert') }, h('b', {}, on ? 'On' : 'Off'), label);
    el.replaceChildren(h('div', { class: 'grid' }, flag(p.adminMfaRequired, 'Admin two-step verification enforced'), flag(p.appCheckRequired, 'App Check enforced for app traffic'),
        stat(d.activeOtpLockouts, 'Phone numbers locked after failed OTP attempts', d.activeOtpLockouts > 0)),
      h('h3', {}, 'Security-relevant admin actions'),
      table([['When', (x) => fmt(x.at)], ['Action', (x) => x.action], ['Actor', (x) => x.actorUid], ['Target', (x) => x.target]], d.items));
  },
  async audit(el) {
    const p = pager(async (cursor) => {
      const d = await api(`/admin/audit?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      return { nextCursor: d.nextCursor, node: table([['When', (x) => fmt(x.at)], ['Actor', (x) => `${x.actorType}: ${x.actorUid}`], ['Action', (x) => x.action], ['Target', (x) => x.target], ['Details', (x) => JSON.stringify(x.meta || {})]], d.items) };
    });
    el.replaceChildren(p.el); await p.go(true);
  },
  async settings(el) {
    const s = await api('/admin/settings');
    const m = h('input', { type: 'checkbox', id: 'mt' }); m.checked = !!s.maintenance?.enabled;
    const mm = h('input', { value: s.maintenance?.message || '', maxlength: 300 });
    const minV = h('input', { type: 'number', min: 1, value: s.minSupportedVersionCode }); const latest = h('input', { type: 'number', min: 1, value: s.latestVersionCode });
    const flags = h('textarea', { rows: 4 }); flags.value = JSON.stringify(s.featureFlags || {}, null, 2);
    const areas = h('textarea', { rows: 8 }); areas.value = JSON.stringify(s.serviceAreas || [], null, 2);
    const se = h('input', { value: s.supportContact?.email || '' }); const sp = h('input', { value: s.supportContact?.phone || '' });
    const msg = h('p', { role: 'status' });
    const save = h('button', { onclick: async () => {
      if (!confirm('Save platform settings? Version and maintenance changes affect every app user.')) return;
      try {
        await api('/admin/settings', { method: 'PUT', body: { maintenance: { enabled: m.checked, message: mm.value }, minSupportedVersionCode: Number(minV.value), latestVersionCode: Number(latest.value),
          featureFlags: JSON.parse(flags.value), serviceAreas: JSON.parse(areas.value), supportContact: { email: se.value, phone: sp.value } } });
        msg.className = 'ok'; msg.textContent = 'Saved. Apps pick up changes within about a minute.';
      } catch (e) { msg.className = 'err'; msg.textContent = e.message; }
    } }, 'Save settings');
    el.replaceChildren(h('div', { class: 'grid' }, (s.serviceAreas || []).map((a) => h('div', { class: 'card stat' + (a.active ? '' : ' alert') }, h('b', {}, a.active ? 'Live' : 'Off'), `${a.name} · ${a.radiusKm} km`)),
      stat(s.minSupportedVersionCode, 'Minimum Android versionCode'), stat(s.latestVersionCode, 'Latest versionCode')),
      h('div', { class: 'card' },
      h('h3', {}, 'Maintenance'), h('div', { class: 'check' }, m, h('label', { for: 'mt' }, 'Maintenance mode (blocks the app; admin keeps working)')), h('label', {}, 'Message shown to users'), mm,
      h('h3', {}, 'Application versions'), h('label', {}, 'Minimum supported Android versionCode (forces update — use only for critical fixes)'), minV, h('label', {}, 'Latest versionCode (shows optional update)'), latest,
      h('h3', {}, 'Feature flags (JSON)'), flags, h('p', { class: 'muted' }, 'Phone login stays off unless the server also enables the OTP provider. Host registration is not activated by this console.'),
      h('h3', {}, 'Service areas (JSON: id, name, active, center {lat,lng}, radiusKm)'), areas,
      h('h3', {}, 'Support contact'), h('label', {}, 'Email'), se, h('label', {}, 'Phone'), sp, h('p'), save, msg));
  },
  async notify(el) {
    const aud = h('select', {}, [['hosts', 'All hosts'], ['customers', 'All drivers'], ['uid', 'One user (UID)']].map(([v, t]) => h('option', { value: v }, t)));
    const uid = h('input', { placeholder: 'Firebase UID (for one user)' }); const t = h('input', { maxlength: 60 }); const b = h('textarea', { rows: 3, maxlength: 200 }); const msg = h('p', { role: 'status' });
    el.replaceChildren(h('div', { class: 'card' }, h('p', { class: 'muted' }, 'Do not include addresses or personal details: notifications can appear on lock screens. Dual-role users receive a broadcast once.'),
      h('label', {}, 'Audience'), aud, uid, h('label', {}, 'Title'), t, h('label', {}, 'Message'), b, h('p'),
      h('button', { onclick: async () => { if (!confirm('Send this notification?')) return; try { const r = await api('/admin/notifications', { method: 'POST', body: { audience: aud.value, uid: uid.value || undefined, title: t.value, body: b.value } }); msg.className = 'ok'; msg.textContent = `Sent to ${r.sent} user(s).`; } catch (e) { msg.className = 'err'; msg.textContent = e.message; } } }, 'Send'), msg));
  },
  async sheets(el) {
    const d = await api('/admin/sheets/status');
    if (!d.configured) return el.replaceChildren(h('p', { class: 'muted' }, 'Google Sheets sync is not configured (SHEETS_SPREADSHEET_ID unset).'));
    const dupes = Object.values(d.tabs).reduce((n, t) => n + t.duplicateKeys.length, 0);
    el.replaceChildren(h('div', { class: 'grid' }, stat(d.pending, 'Rows waiting to sync', d.pending > 500), stat(dupes, 'Duplicate keys', dupes > 0)),
      h('p', { class: 'muted' }, 'Rows are upserted by key (Firebase UID or record ID), so a dual-role user is one USERS row. Pending rows retry automatically.'),
      table([['Tab', (x) => x[0]], ['Rows', (x) => x[1].rows], ['Duplicate keys', (x) => x[1].duplicateKeys.length ? h('span', { class: 'err' }, x[1].duplicateKeys.join(', ')) : 'None']], Object.entries(d.tabs)));
  },
  async reports(el) {
    const days = h('select', {}, [7, 30, 90, 365].map((d) => h('option', { value: d }, `Last ${d} days`)));
    el.replaceChildren(h('div', { class: 'card' }, h('h3', {}, 'Charging requests export (CSV)'), days, h('p'), h('button', { onclick: async () => {
      const r = await api(`/admin/reports/requests.csv?days=${days.value}`, { raw: true });
      const a = h('a', { href: URL.createObjectURL(await r.blob()), download: `nearvolt-requests-${days.value}d.csv` }); a.click(); URL.revokeObjectURL(a.href);
    } }, 'Download CSV')));
  },
  async payments(el) {
    const card = (t, b) => h('div', { class: 'card unavailable' }, h('h3', {}, t), pill('UNAVAILABLE'), h('p', { class: 'muted' }, b));
    el.replaceChildren(h('p', { class: 'warnbox', role: 'note' }, 'Payments are not available. No payment gateway is integrated and no money is collected, held or paid out by NEARVOLT EV. These sections are placeholders only.'),
      h('div', { class: 'grid wide' }, card('Payment gateway', 'Not integrated. Requires gateway onboarding, KYC and a legal/tax review before activation.'),
        card('Host payouts', 'Not available. Needs host KYC, bank verification and payout reconciliation.'),
        card('Commissions & pricing', 'Not available. Pricing and commission policy pending business and regulatory review.'),
        card('Refunds & disputes', 'Not available. Charging disputes are handled through support tickets today.')));
  },
};

function socketBadge(x) {
  const eq = x.equipment || {};
  if (!(eq.connectors || []).some((c) => c === 'DOMESTIC_15A' || c === 'INDUSTRIAL_16A')) return h('span', { class: 'muted' }, 'No socket');
  const rating = (eq.connectors.includes('DOMESTIC_15A') ? { a: 15, kw: 3.45 } : { a: 16, kw: 3.68 });
  const ok = x.selfDeclaration?.dedicatedCircuit === true && eq.phase === 'single' && eq.currentA <= rating.a && eq.powerKw <= rating.kw;
  return ok ? pill('SOCKET_OK') : h('span', { title: 'Socket requests are blocked by the server until a dedicated circuit and a supply within the socket rating are declared.' }, pill('SOCKET_BLOCKED'));
}

const CHECKLIST = [['earthingVerified', 'Earthing verified with tester'], ['rcdTested', 'RCD/ELCB present and trip-tested'], ['circuitRatingAdequate', 'Circuit, breaker and wiring rated for the listed current'],
  ['cablingAndSocketCondition', 'Socket, plug and cable in safe condition'], ['weatherProtection', 'Charging spot protected from rain/water'], ['clearAccessAndParking', 'Safe access and parking'],
  ['fireSafetyClearance', 'No fire hazards near the charging point'], ['documentsReviewed', 'Electrical safety documents reviewed'], ['identityVerified', 'Host identity and property permission verified']];

async function hostDetail(uid, refresh) {
  const x = await api(`/admin/hosts/${uid}`);
  const files = (list, label) => h('div', {}, h('b', {}, label), h('ul', {}, (list || []).map((f) => h('li', {}, h('a', { href: f.url, target: '_blank', rel: 'noopener noreferrer' }, f.path.split('/').pop())))));
  const eq = x.equipment || {};
  const decl = x.selfDeclaration || {};
  const body = [
    h('p', {}, pill(x.status), ' ', x.serviceAreaId || '', ' ', socketBadge(x)),
    h('p', {}, h('b', {}, 'Address: '), x.address || '—', h('br'), h('b', {}, 'Coordinates: '), x.location ? `${x.location.lat}, ${x.location.lng}` : '—'),
    h('p', {}, h('b', {}, 'Equipment: '), `${eq.chargerType || ''} · ${eq.voltageV} V · ${eq.currentA} A · ${eq.phase}-phase · ${eq.powerKw} kW · capacity ${eq.capacity}`, h('br'), `Connectors: ${(eq.connectors || []).join(', ')} · Vehicles: ${(eq.vehicleTypes || []).join(', ')}`),
    h('div', { class: 'row tight' }, h('b', {}, 'Host self-declaration: '), Object.entries(decl).map(([k, v]) => pill(`${k}:${v ? 'YES' : 'NO'}`))),
    x.photoUrls ? files(x.photoUrls, 'Photos') : h('p', { class: 'muted' }, `${x.photos.length} photos (storage not configured for preview)`),
    x.documentUrls ? files(x.documentUrls, 'Documents') : h('p', { class: 'muted' }, `${x.documents.length} documents`),
    x.verification ? h('p', { class: 'muted' }, `Last review: ${fmt(x.verification.reviewedAt)} by ${x.verification.reviewedBy || ''} ${x.verification.inspectorName ? `· inspector ${x.verification.inspectorName} on ${x.verification.inspectionDate}` : ''} ${x.verification.notes ? `· ${x.verification.notes}` : ''}`) : null,
  ];
  const act = async (path, payload) => { try { await api(`/admin/hosts/${uid}/${path}`, { method: 'POST', body: payload }); toast('Saved'); d.close(); refresh(); } catch (e) { toast(e.message); } };
  if (x.status === 'PENDING_REVIEW') {
    const boxes = CHECKLIST.map(([k, l]) => { const i = h('input', { type: 'checkbox', id: `c_${k}` }); return [k, i, h('div', { class: 'check' }, i, h('label', { for: `c_${k}` }, l))]; });
    const insp = h('input', { placeholder: 'Inspector name and licence/qualification' }); const date = h('input', { type: 'date' }); const notes = h('textarea', { rows: 2 });
    body.push(h('div', { class: 'card' }, h('h3', {}, 'Electrical safety verification'), h('p', { class: 'muted' }, 'Approve only after a physical inspection. Every item is required. This is recorded in the audit log.'),
      boxes.map((b) => b[2]), h('label', {}, 'Inspector'), insp, h('label', {}, 'Inspection date'), date, h('label', {}, 'Notes'), notes, h('p'),
      h('div', { class: 'row' },
        h('button', { onclick: () => { if (!boxes.every((b) => b[1].checked)) return toast('Complete every checklist item.'); if (!insp.value.trim() || !date.value) return toast('Inspector and date are required.');
          act('approve', { checklist: Object.fromEntries(boxes.map((b) => [b[0], true])), inspectorName: insp.value.trim(), inspectionDate: date.value, notes: notes.value || undefined }); } }, 'Approve host'),
        h('button', { class: 'ghost', onclick: () => { const r = reasonPrompt('What must the host fix? (shown to the host)'); if (r) act('reject', { reason: r }); } }, 'Request changes'))));
  }
  if (x.status === 'APPROVED' || x.status === 'PENDING_REVIEW') body.push(h('button', { class: 'danger', onclick: () => { const r = reasonPrompt('Reason for suspension'); if (r) act('suspend', { reason: r }); } }, 'Suspend'));
  if (x.status === 'SUSPENDED') body.push(h('button', { onclick: () => { const r = reasonPrompt('Reason for restoring (host returns to review)'); if (r) act('restore', { reason: r }); } }, 'Restore to review'));
  const d = modal(x.displayName || uid, ...body);
}

function complaintEdit(x, refresh) {
  const st = h('select', {}, ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].map((s) => h('option', { value: s, selected: s === x.status }, s)));
  const res = h('textarea', { rows: 3 }); res.value = x.resolution || '';
  const d = modal(`Complaint · ${x.category}`, h('p', {}, x.message), h('label', {}, 'Status'), st, h('label', {}, 'Resolution (visible to the user)'), res, h('p'),
    h('button', { onclick: async () => { try { await api(`/admin/complaints/${x.id}`, { method: 'PATCH', body: { status: st.value, resolution: res.value || undefined } }); toast('Updated'); d.close(); refresh(); } catch (e) { toast(e.message); } } }, 'Save'));
}

function imageForm(v, refresh) {
  const img = h('input', { type: 'url', placeholder: 'https://… (image file URL)' }); const src = h('input', { type: 'url', placeholder: 'https://… (licence / source page)' });
  const lic = h('select', {}, IMAGE_LICENCES.map((l) => h('option', { value: l }, l))); const attr = h('input', { maxlength: 200, placeholder: 'Author / rights holder' });
  const cu = h('input', { type: 'checkbox', id: 'cu' }); const notes = h('textarea', { rows: 2 }); const msg = h('p', { role: 'status' });
  const d = modal(`Image licence · ${v.model}`, h('p', { class: 'muted' }, `${v.id} · ${v.brand} · ${v.variant || ''}`),
    h('label', {}, 'Image URL'), img, h('label', {}, 'Source / licence page'), src, h('label', {}, 'Licence'), lic, h('label', {}, 'Attribution'), attr,
    h('div', { class: 'check' }, cu, h('label', { for: 'cu' }, 'I verified that commercial use is permitted for this exact image')), h('label', {}, 'Notes'), notes, h('p'),
    h('button', { onclick: async () => {
      try { await api('/admin/catalogue/images', { method: 'POST', body: { vehicleId: v.id, imageUrl: img.value.trim(), sourceUrl: src.value.trim(), licence: lic.value, attribution: attr.value.trim(), commercialUseConfirmed: cu.checked, notes: notes.value || undefined } });
        toast('Submitted for review'); d.close(); refresh(); } catch (e) { msg.className = 'err'; msg.textContent = e.message; }
    } }, 'Submit for review'), msg);
}

function knowledgeForm(x, existing) {
  const st = h('select', {}, [['REVIEWED', 'Reviewed — accurate'], ['NEEDS_REVIEW', 'Needs review'], ['RETIRE_PROPOSED', 'Propose retirement']].map(([v, t]) => h('option', { value: v, selected: existing?.status === v }, t)));
  const notes = h('textarea', { rows: 3, placeholder: 'What was checked, against which source' }); notes.value = existing?.notes || '';
  const prop = h('textarea', { rows: 3, maxlength: 600, placeholder: 'Optional proposed wording for the next app build' }); prop.value = existing?.proposedAnswer || '';
  const msg = h('p', { role: 'status' });
  const d = modal(`Knowledge · ${x.id}`, h('p', {}, h('b', {}, 'Current answer: '), x.answer), h('label', {}, 'Review status'), st, h('label', {}, 'Notes'), notes,
    h('label', {}, 'Proposed answer'), prop, h('p'),
    h('button', { onclick: async () => {
      try { await api(`/admin/knowledge/reviews/${x.id}`, { method: 'PUT', body: { status: st.value, notes: notes.value.trim(), proposedAnswer: prop.value.trim() || undefined } }); toast('Review saved'); d.close(); shell(); }
      catch (e) { msg.className = 'err'; msg.textContent = e.message; }
    } }, 'Save review'), msg);
}

// NV_LOCAL_DEMO_ONLY — synthetic data + test authentication for the Admin Control Centre.
// Runs entirely in the browser: no Firebase, no network calls to NEARVOLT, no real records. Lives outside web/static, so the
// production build never contains it (a build guard and a backend test also check this).
import { startConsole, h, themeToggle, applyTheme } from '/admin/admin-views.js';

const DEMO_EMAIL = 'admin.demo@example.test', DEMO_PASSWORD = 'demo-only-password', DEMO_TOTP = '000000';
const $app = document.getElementById('app'), $who = document.getElementById('who');
const iso = (minAgo) => new Date(Date.now() - minAgo * 60000).toISOString();
const clone = (x) => JSON.parse(JSON.stringify(x));
const fail = (status, message) => { const e = new Error(message); e.status = status; throw e; };
applyTheme();

// ---------- Synthetic records (fictional people, example.test addresses) ----------
const decl = (dedicated) => ({ earthing: true, rcdOrElcb: true, dedicatedCircuit: dedicated, ratedCabling: true, dryCoveredArea: true, accurateInformation: true });
const DB = {
  settings: { maintenance: { enabled: false, message: '' }, minSupportedVersionCode: 2, latestVersionCode: 6, featureFlags: { phoneLogin: false },
    serviceAreas: [{ id: 'vizag', name: 'Visakhapatnam', active: true, center: { lat: 17.6868, lng: 83.2185 }, radiusKm: 25 }], supportContact: { email: 'support@example.test', phone: '' } },
  users: [
    { uid: 'demo-d1', name: 'Demo Driver Asha', role: 'customer', capabilities: { driver: true, host: false }, email: 'asha@example.test', status: 'ACTIVE', createdAt: iso(60 * 24 * 9) },
    { uid: 'demo-h1', name: 'Demo Host Ravi', role: 'host', capabilities: { driver: true, host: true }, email: 'ravi@example.test', status: 'ACTIVE', createdAt: iso(60 * 24 * 20) },
    { uid: 'demo-h2', name: 'Demo Host Lakshmi', role: 'customer', capabilities: { driver: true, host: true }, email: 'lakshmi@example.test', status: 'ACTIVE', createdAt: iso(60 * 24 * 3) },
    { uid: 'demo-h3', name: 'Demo Host Kiran', role: 'host', capabilities: { driver: false, host: true }, email: 'kiran@example.test', status: 'ACTIVE', createdAt: iso(60 * 30) },
    { uid: 'demo-d2', name: 'Demo Driver Imran', role: 'customer', capabilities: { driver: true, host: false }, email: 'imran@example.test', status: 'DISABLED', createdAt: iso(60 * 24 * 40) },
  ],
  hosts: [
    { uid: 'demo-h1', displayName: 'Ravi Home Wallbox (demo)', status: 'APPROVED', serviceAreaId: 'vizag', address: 'Synthetic address 1, MVP Colony', location: { lat: 17.74, lng: 83.33 },
      equipment: { chargerType: 'wallbox', connectors: ['TYPE2_AC'], vehicleTypes: ['car'], voltageV: 230, currentA: 32, phase: 'single', powerKw: 7.2, capacity: 1 }, selfDeclaration: decl(true),
      photos: ['p1', 'p2'], documents: ['d1'], verification: { reviewedAt: iso(60 * 24 * 15), reviewedBy: 'demo-admin', inspectorName: 'Demo Inspector', inspectionDate: '2026-11-10' }, updatedAt: iso(60 * 24 * 15) },
    { uid: 'demo-h2', displayName: 'Lakshmi 15 A Socket (demo)', status: 'PENDING_REVIEW', serviceAreaId: 'vizag', address: 'Synthetic address 2, Seethammadhara', location: { lat: 17.73, lng: 83.31 },
      equipment: { chargerType: 'socket', connectors: ['DOMESTIC_15A'], vehicleTypes: ['two_wheeler', 'car'], voltageV: 230, currentA: 13, phase: 'single', powerKw: 3, capacity: 1 }, selfDeclaration: decl(true),
      photos: ['p1', 'p2', 'p3'], documents: ['d1'], verification: null, updatedAt: iso(240) },
    { uid: 'demo-h3', displayName: 'Kiran Garage Socket (demo)', status: 'PENDING_REVIEW', serviceAreaId: 'vizag', address: 'Synthetic address 3, Gajuwaka', location: { lat: 17.69, lng: 83.21 },
      equipment: { chargerType: 'socket', connectors: ['DOMESTIC_15A'], vehicleTypes: ['two_wheeler'], voltageV: 230, currentA: 16, phase: 'single', powerKw: 3.6, capacity: 1 }, selfDeclaration: decl(false),
      photos: ['p1', 'p2'], documents: ['d1'], verification: null, updatedAt: iso(50) },
  ],
  requests: [
    { id: 'demo-r1', status: 'CHARGING', customerName: 'Demo Driver Asha', hostName: 'Ravi Home Wallbox (demo)', vehicleType: 'car', connector: 'TYPE2_AC', batteryPercent: 22, urgent: false, pinState: 'VERIFIED', straightLineKm: 1.2, createdAt: iso(55), history: [{ to: 'REQUESTED' }, { to: 'ACCEPTED' }, { to: 'ARRIVED' }, { to: 'CHARGING' }] },
    { id: 'demo-r2', status: 'ACCEPTED', customerName: 'Demo Host Lakshmi', hostName: 'Ravi Home Wallbox (demo)', vehicleType: 'car', connector: 'TYPE2_AC', batteryPercent: 8, urgent: true, pinState: 'ACTIVE', straightLineKm: 2.4, createdAt: iso(12), history: [{ to: 'REQUESTED' }, { to: 'ACCEPTED' }] },
    { id: 'demo-r3', status: 'REQUESTED', customerName: 'Demo Driver Asha', hostName: 'Ravi Home Wallbox (demo)', vehicleType: 'car', connector: 'TYPE2_AC', batteryPercent: 35, urgent: false, pinState: 'NONE', straightLineKm: 1.2, createdAt: iso(2), history: [{ to: 'REQUESTED' }] },
    { id: 'demo-r4', status: 'COMPLETED', customerName: 'Demo Driver Imran', hostName: 'Ravi Home Wallbox (demo)', vehicleType: 'car', connector: 'TYPE2_AC', batteryPercent: 40, urgent: false, pinState: 'VERIFIED', straightLineKm: 3.1, createdAt: iso(60 * 26), history: [{ to: 'REQUESTED' }, { to: 'ACCEPTED' }, { to: 'ARRIVED' }, { to: 'CHARGING' }, { to: 'COMPLETED' }] },
  ],
  complaints: [
    { id: 'demo-t1', category: 'unsafe_charging', priority: 'URGENT', status: 'OPEN', message: 'Demo: socket felt warm during charging.', requestId: 'demo-r4', createdAt: iso(300) },
    { id: 'demo-t2', category: 'other', priority: 'NORMAL', status: 'IN_PROGRESS', message: '[Vehicle data] IN-EV-031 Tata Harrier.ev: demo correction report.', createdAt: iso(60 * 20) },
    { id: 'demo-t3', category: 'app_issue', priority: 'NORMAL', status: 'RESOLVED', message: '[Bug] v1.4.0 (6) demo bug report.', resolution: 'Fixed in demo build.', createdAt: iso(60 * 50) },
  ],
  deletions: [{ contact: 'someone@example.test', details: 'Demo deletion request', status: 'OPEN', createdAt: iso(60 * 8) }],
  audit: [{ at: iso(60 * 24 * 15), actorType: 'admin', actorUid: 'demo-admin', action: 'host.approve', target: 'hosts/demo-h1', meta: { inspector: 'Demo Inspector' } },
    { at: iso(60 * 24 * 3), actorType: 'customer', actorUid: 'demo-h2', action: 'account.capability.add', target: 'users/demo-h2', meta: { capability: 'host' } }],
  images: [{ id: 'demo-i1', vehicleId: 'IN-EV-026', imageUrl: 'https://images.example.test/punch.jpg', sourceUrl: 'https://licences.example.test/punch', licence: 'CC-BY-4.0',
    attribution: 'Demo Photographer', commercialUseConfirmed: true, status: 'PENDING_REVIEW', createdAt: iso(90) }],
  reviews: [{ id: 'session-pin', status: 'REVIEWED', notes: 'Demo: matches backend PIN rules.', reviewedBy: 'demo-admin', updatedAt: iso(60 * 5) }],
};
const audit = (action, target, meta = {}) => DB.audit.unshift({ at: new Date().toISOString(), actorType: 'admin', actorUid: 'demo-admin', action, target, meta });
function analytics(days) {
  const series = Array.from({ length: days }, (_, i) => { const created = 3 + ((i * 7) % 6), completed = Math.max(0, created - 1 - (i % 3)); const d = new Date(Date.now() - (days - 1 - i) * 864e5);
    return { date: d.toISOString().slice(0, 10), created, completed, lost: created - completed }; });
  const totals = series.reduce((t, d) => ({ created: t.created + d.created, completed: t.completed + d.completed, lost: t.lost + d.lost }), { created: 0, completed: 0, lost: 0 });
  return { series, totals, completionRate: Math.round((totals.completed / totals.created) * 100) };
}

// ---------- In-memory API mirroring the server's validation for the routes the console uses ----------
async function demoApi(pathAndQuery, { method = 'GET', body, raw } = {}) {
  await new Promise((r) => setTimeout(r, 120));
  const u = new URL(pathAndQuery, 'http://demo'); const p = u.pathname; const q = u.searchParams;
  const page = (items) => ({ items: clone(items).slice(0, Number(q.get('limit') || 50)), nextCursor: null });
  const reason = () => { if (!body?.reason || body.reason.trim().length < 5) fail(400, 'Reason must be at least 5 characters.'); return body.reason.trim(); };
  let m;
  if (p === '/admin/overview') return { users: DB.users.length, hostsApproved: DB.hosts.filter((x) => x.status === 'APPROVED').length, hostsPending: DB.hosts.filter((x) => x.status === 'PENDING_REVIEW').length,
    activeRequests: DB.requests.filter((x) => ['REQUESTED', 'ACCEPTED', 'ARRIVED', 'CHARGING'].includes(x.status)).length, requestsLast24h: 3, completedLast24h: 1,
    openComplaints: DB.complaints.filter((x) => x.status === 'OPEN').length, urgentComplaints: DB.complaints.filter((x) => x.priority === 'URGENT' && x.status !== 'RESOLVED').length, sheetsPending: 4, generatedAt: new Date().toISOString() };
  if (p === '/admin/analytics') return analytics(Number(q.get('days') || 14));
  if (p === '/admin/users') return page(DB.users);
  if ((m = p.match(/^\/admin\/users\/([^/]+)\/(disable|enable)$/))) { const x = DB.users.find((y) => y.uid === m[1]); if (m[2] === 'disable') reason(); x.status = m[2] === 'disable' ? 'DISABLED' : 'ACTIVE'; audit(`user.${m[2]}`, `users/${x.uid}`); return { ok: true }; }
  if (p === '/admin/hosts') return page(DB.hosts.filter((x) => !q.get('status') || x.status === q.get('status')));
  if ((m = p.match(/^\/admin\/hosts\/([^/]+)$/))) return clone(DB.hosts.find((x) => x.uid === m[1]) || fail(404, 'Host not found.'));
  if ((m = p.match(/^\/admin\/hosts\/([^/]+)\/(approve|reject|suspend|restore)$/))) {
    const x = DB.hosts.find((y) => y.uid === m[1]); const to = { approve: 'APPROVED', reject: 'REJECTED', suspend: 'SUSPENDED', restore: 'PENDING_REVIEW' }[m[2]];
    if (m[2] === 'approve') { if (!body?.checklist || Object.values(body.checklist).length !== 9 || !body.inspectorName || !body.inspectionDate) fail(400, 'Complete the full inspection checklist.');
      x.verification = { reviewedAt: new Date().toISOString(), reviewedBy: 'demo-admin', inspectorName: body.inspectorName, inspectionDate: body.inspectionDate, notes: body.notes }; } else reason();
    x.status = to; audit(`host.${m[2]}`, `hosts/${x.uid}`); return { status: to };
  }
  if (p === '/admin/requests') return page(DB.requests.filter((x) => !q.get('status') || x.status === q.get('status')));
  if ((m = p.match(/^\/admin\/requests\/([^/]+)\/cancel$/))) { reason(); const x = DB.requests.find((y) => y.id === m[1]); x.status = 'CANCELLED'; x.history.push({ to: 'CANCELLED' }); audit('request.cancel', `requests/${x.id}`); return { ok: true }; }
  if (p === '/admin/complaints') return page(DB.complaints);
  if ((m = p.match(/^\/admin\/complaints\/([^/]+)$/)) && method === 'PATCH') { Object.assign(DB.complaints.find((y) => y.id === m[1]), body); audit('complaint.update', `complaints/${m[1]}`); return { ok: true }; }
  if (p === '/admin/deletion-requests') return page(DB.deletions);
  if (p === '/admin/audit') return page(DB.audit);
  if (p === '/admin/security-events') return { posture: { adminMfaRequired: true, appCheckRequired: true }, activeOtpLockouts: 0, items: clone(DB.audit) };
  if (p === '/admin/settings' && method === 'GET') return clone(DB.settings);
  if (p === '/admin/settings' && method === 'PUT') { if (!(body.minSupportedVersionCode >= 1) || body.latestVersionCode < body.minSupportedVersionCode) fail(400, 'Invalid version codes.'); Object.assign(DB.settings, body); audit('settings.update', 'settings'); return clone(DB.settings); }
  if (p === '/admin/notifications') { if (!body.title || body.title.length < 3) fail(400, 'Title must be at least 3 characters.'); return { sent: body.audience === 'uid' ? 1 : DB.users.length }; }
  if (p === '/admin/sheets/status') return { configured: true, pending: 4, tabs: Object.fromEntries(['USERS', 'HOSTS', 'CHARGING_REQUESTS', 'COMPLAINTS', 'AUDIT_LOGS'].map((t, i) => [t, { rows: [5, 3, 4, 3, 2][i], duplicateKeys: [] }])) };
  if (p === '/admin/reports/requests.csv') { const csv = 'requestId,status\n' + DB.requests.map((x) => `${x.id},${x.status}`).join('\n'); return raw ? new Response(csv, { headers: { 'Content-Type': 'text/csv' } }) : csv; }
  if (p === '/admin/catalogue/images' && method === 'GET') return page(DB.images);
  if (p === '/admin/catalogue/images' && method === 'POST') {
    if (!/^IN-EV-\d{3}$/.test(body.vehicleId || '') || ![body.imageUrl, body.sourceUrl].every((x) => /^https:\/\/.+/.test(x || ''))) fail(400, 'Invalid vehicle or HTTPS URLs.');
    const rec = { id: `demo-i${DB.images.length + 1}`, ...body, status: 'PENDING_REVIEW', createdAt: new Date().toISOString() }; DB.images.unshift(rec); audit('catalogue.image.add', `catalogueImages/${rec.id}`); return { id: rec.id, status: rec.status };
  }
  if ((m = p.match(/^\/admin\/catalogue\/images\/([^/]+)\/decision$/))) {
    const x = DB.images.find((y) => y.id === m[1]); const r = reason();
    if (x.status !== 'PENDING_REVIEW') fail(409, 'This record was already decided.');
    if (body.decision === 'APPROVE') { if (!x.commercialUseConfirmed) fail(400, 'Commercial-use rights are not confirmed.'); if (x.licence === 'OTHER') fail(400, 'Licence must be a recognised licence or written permission.');
      if (x.licence.startsWith('CC-BY') && !x.attribution) fail(400, 'Attribution is required for this licence.'); }
    x.status = body.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED'; x.decisionReason = r; x.decidedAt = new Date().toISOString(); audit(`catalogue.image.${x.status.toLowerCase()}`, `catalogueImages/${x.id}`); return { status: x.status };
  }
  if (p === '/admin/knowledge/reviews') return page(DB.reviews);
  if ((m = p.match(/^\/admin\/knowledge\/reviews\/([a-z0-9-]{2,60})$/))) {
    if (!['REVIEWED', 'NEEDS_REVIEW', 'RETIRE_PROPOSED'].includes(body.status) || !body.notes || body.notes.length < 5) fail(400, 'Status and notes (5+ characters) are required.');
    DB.reviews = DB.reviews.filter((x) => x.id !== m[1]); DB.reviews.unshift({ id: m[1], ...body, reviewedBy: 'demo-admin', updatedAt: new Date().toISOString() }); audit('knowledge.review', `knowledge/${m[1]}`); return { id: m[1], status: body.status };
  }
  fail(404, `Demo has no data for ${method} ${p}`);
}

// ---------- Test authentication (demo only; mirrors the production order: password → authenticator code) ----------
function signIn(err) {
  const email = h('input', { type: 'email', id: 'e', autocomplete: 'off', value: DEMO_EMAIL }); const pw = h('input', { type: 'password', id: 'p', autocomplete: 'off' });
  const form = h('form', { onsubmit: (e) => { e.preventDefault(); if (email.value === DEMO_EMAIL && pw.value === DEMO_PASSWORD) totp(); else signIn('Demo credentials only (shown below).'); } },
    h('label', { for: 'e' }, 'Email address'), email, h('label', { for: 'p' }, 'Password'), pw, h('p'), h('button', { type: 'submit' }, 'Sign in (demo)'));
  $app.replaceChildren(h('div', { class: 'center card' }, h('h1', {}, 'Admin sign-in · demo'),
    h('p', { class: 'muted' }, 'Test authentication only. Production uses Google or email/password plus a mandatory authenticator app, App Check and server-side admin checks.'),
    form, h('p', { class: 'muted' }, `Demo login: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`), err ? h('p', { class: 'err', role: 'alert' }, err) : null));
}
function totp(err) {
  const code = h('input', { inputmode: 'numeric', maxlength: 6, id: 'c', autocomplete: 'off' });
  $app.replaceChildren(h('div', { class: 'center card' }, h('h1', {}, 'Authenticator code · demo'),
    h('form', { onsubmit: (e) => { e.preventDefault(); if (code.value === DEMO_TOTP) open(); else totp('Wrong demo code.'); } }, h('label', { for: 'c' }, '6-digit code'), code, h('p'), h('button', { type: 'submit' }, 'Verify')),
    h('p', { class: 'muted' }, `Demo code: ${DEMO_TOTP}`), err ? h('p', { class: 'err', role: 'alert' }, err) : null));
}
function open() {
  $who.replaceChildren(`${DEMO_EMAIL} (demo)`, themeToggle(), h('button', { class: 'ghost', onclick: () => { $who.replaceChildren(); signIn(); } }, 'Sign out'));
  startConsole({ api: demoApi, root: $app, env: 'demo' });
}
signIn();

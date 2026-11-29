// V1.5 admin control centre: image licence registry, knowledge reviews, access control (admin claim + MFA).
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { db, makeApp, clearAll, tokenFor } from './helpers.js';
import { imageApprovalProblem } from '../src/routes/admin.js';

let app, appMfa;
const bearer = (t) => ({ Authorization: `Bearer ${t}` });
const img = (over = {}) => ({ vehicleId: 'IN-EV-026', imageUrl: 'https://upload.example.org/punch.jpg', sourceUrl: 'https://commons.example.org/File:Punch.jpg',
  licence: 'CC-BY-4.0', attribution: 'Photographer Name', commercialUseConfirmed: true, ...over });
const T = {};
before(async () => { ({ app } = makeApp()); ({ app: appMfa } = makeApp({ REQUIRE_ADMIN_MFA: 'true' })); });
beforeEach(async () => { await clearAll(); T.admin = await tokenFor('admin1', { admin: true }); T.user = await tokenFor('user1', { role: 'customer' }); });

test('new admin endpoints require the admin claim, and MFA when enforced', async () => {
  for (const [m, p] of [['get', '/catalogue/images'], ['get', '/knowledge/reviews']]) {
    await request(app)[m](`/api/v1/admin${p}`).set(bearer(T.user)).expect(403);
    await request(app)[m](`/api/v1/admin${p}`).expect(401);
    await request(appMfa)[m](`/api/v1/admin${p}`).set(bearer(T.admin)).expect(403);   // admin without second factor
  }
  await request(app).post('/api/v1/admin/catalogue/images').set(bearer(T.user)).send(img()).expect(403);
});

test('image licence registry: validation, approval rules, single decision, audit', async () => {
  await request(app).post('/api/v1/admin/catalogue/images').set(bearer(T.admin)).send(img({ imageUrl: 'http://insecure.example/x.jpg' })).expect(400);
  await request(app).post('/api/v1/admin/catalogue/images').set(bearer(T.admin)).send(img({ vehicleId: 'TESLA-1' })).expect(400);
  await request(app).post('/api/v1/admin/catalogue/images').set(bearer(T.admin)).send(img({ extra: 1 })).expect(400);
  const noRights = (await request(app).post('/api/v1/admin/catalogue/images').set(bearer(T.admin)).send(img({ commercialUseConfirmed: false })).expect(201)).body.data.id;
  assert.equal((await request(app).post(`/api/v1/admin/catalogue/images/${noRights}/decision`).set(bearer(T.admin)).send({ decision: 'APPROVE', reason: 'Looks fine' }).expect(400)).body.error.message, 'Commercial-use rights are not confirmed.');
  await request(app).post(`/api/v1/admin/catalogue/images/${noRights}/decision`).set(bearer(T.admin)).send({ decision: 'REJECT', reason: 'No commercial rights' }).expect(200);
  const good = (await request(app).post('/api/v1/admin/catalogue/images').set(bearer(T.admin)).send(img()).expect(201)).body.data.id;
  assert.equal((await request(app).post(`/api/v1/admin/catalogue/images/${good}/decision`).set(bearer(T.admin)).send({ decision: 'APPROVE', reason: 'CC BY 4.0 verified' }).expect(200)).body.data.status, 'APPROVED');
  await request(app).post(`/api/v1/admin/catalogue/images/${good}/decision`).set(bearer(T.admin)).send({ decision: 'REJECT', reason: 'Second decision' }).expect(409);
  const list = (await request(app).get('/api/v1/admin/catalogue/images').set(bearer(T.admin)).expect(200)).body.data.items;
  assert.deepEqual(list.map((x) => x.status).sort(), ['APPROVED', 'REJECTED']);
  const audits = (await db.collection('auditLogs').get()).docs.map((d) => d.data().action);
  for (const a of ['catalogue.image.add', 'catalogue.image.approved', 'catalogue.image.rejected']) assert.ok(audits.includes(a), a);
  assert.equal(imageApprovalProblem({ commercialUseConfirmed: true, licence: 'OTHER' }), 'Licence must be a recognised licence or written permission.');
  assert.equal(imageApprovalProblem({ commercialUseConfirmed: true, licence: 'CC-BY-SA-4.0', attribution: '' }), 'Attribution is required for this licence.');
  assert.equal(imageApprovalProblem({ commercialUseConfirmed: true, licence: 'OWNED', attribution: '' }), null);
});

test('knowledge review records: validated, stored, audited', async () => {
  await request(app).put('/api/v1/admin/knowledge/reviews/Bad_ID!').set(bearer(T.admin)).send({ status: 'REVIEWED', notes: 'Checked source' }).expect(400);
  await request(app).put('/api/v1/admin/knowledge/reviews/session-pin').set(bearer(T.admin)).send({ status: 'APPROVED', notes: 'x' }).expect(400);
  await request(app).put('/api/v1/admin/knowledge/reviews/session-pin').set(bearer(T.admin)).send({ status: 'REVIEWED', notes: 'Matches backend PIN rules' }).expect(200);
  const items = (await request(app).get('/api/v1/admin/knowledge/reviews').set(bearer(T.admin)).expect(200)).body.data.items;
  assert.equal(items[0].id, 'session-pin'); assert.equal(items[0].reviewedBy, 'admin1');
  assert.ok((await db.collection('auditLogs').where('action', '==', 'knowledge.review').get()).size === 1);
});

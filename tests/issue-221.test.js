const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');

async function fixture() {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = async (jar, url, options = {}) => {
    const response = await fetch(base + url, { ...options, headers: { 'Content-Type': 'application/json', ...(jar.cookie ? { Cookie: jar.cookie } : {}), ...(options.headers || {}) } });
    const cookie = response.headers.get('set-cookie'); if (cookie) jar.cookie = cookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  return { runtime, api, close: () => new Promise((resolve) => server.close(async () => { await runtime.close(); resolve(); })) };
}

async function login(api, email) {
  const jar = {};
  const result = await api(jar, '/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password: 'TechPlay123!' }) });
  assert.equal(result.status, 200);
  return jar;
}

async function withFixture(callback) {
  const env = await fixture();
  try { await callback(env); } finally { await env.close(); }
}

test('Issue 221: capacidade read-only declara período, regra de slots e tela isolada', () => withFixture(async ({ api, runtime }) => {
  const tenant = await login(api, 'admin@cocacola.local');
  const org = await get(runtime.db, "SELECT id FROM organizations WHERE type='CUSTOMER' LIMIT 1");
  const customer = await get(runtime.db, "SELECT id FROM customers WHERE slug='coca-cola'");
  const license = await get(runtime.db, 'SELECT id FROM licenses LIMIT 1');
  await run(runtime.db, "UPDATE licenses SET status='ACTIVE',valid_from='2026-01-01T00:00:00.000Z',valid_until='2027-12-31T23:59:59.999Z',expires_at='2027-12-31T23:59:59.999Z' WHERE id=?", [license.id]);
  const terminal = { id: 'issue-221-screen' };
  await run(runtime.db, `INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,'ACTIVE',?,?)`, [terminal.id, customer.id, org.id, license.id, 'Issue 221 screen', new Date().toISOString(), new Date().toISOString()]);
  const result = await api(tenant, `/api/studio/ad-inventory/capacity?from=2026-12-01&to=2026-12-02&terminalId=${terminal.id}&slotSeconds=15`);
  assert.equal(result.status, 200);
  assert.equal(result.body.period.from, '2026-12-01');
  assert.equal(result.body.period.to, '2026-12-02');
  assert.equal(result.body.rules.slot_seconds, 15);
  assert.equal(result.body.screens[0].terminal_id, terminal.id);
  assert.equal(result.body.screens[0].estimated_slots, 11520);
  assert.equal(result.body.rules.billing, false);
}));

test('Issue 221: capacidade não revela tela de outra empresa', () => withFixture(async ({ api, runtime }) => {
  const tenant = await login(api, 'admin@cocacola.local');
  const customer = await get(runtime.db, "SELECT id FROM customers WHERE slug='coca-cola'");
  const foreignOrg = { id: 'issue-221-foreign-org' };
  const license = await get(runtime.db, 'SELECT id FROM licenses LIMIT 1');
  await run(runtime.db, `INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES(?,?,NULL,'CUSTOMER','ACTIVE',?,?)`, [foreignOrg.id, 'Foreign', new Date().toISOString(), new Date().toISOString()]);
  const foreign = { id: 'issue-221-foreign-screen' };
  await run(runtime.db, `INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,'ACTIVE',?,?)`, [foreign.id, customer.id, foreignOrg.id, license.id, 'Foreign screen', new Date().toISOString(), new Date().toISOString()]);
  const result = await api(tenant, `/api/studio/ad-inventory/capacity?from=2026-12-01&to=2026-12-01&terminalId=${foreign.id}`);
  assert.equal(result.status, 404);
  assert.equal(result.body.code, 'TERMINAL_NOT_FOUND');
}));

test('Issue 221: capacidade rejeita data impossível de calendário', () => withFixture(async ({ api }) => {
  const tenant = await login(api, 'admin@cocacola.local');
  const result = await api(tenant, '/api/studio/ad-inventory/capacity?from=2026-02-31&to=2026-03-01');
  assert.equal(result.status, 400);
  assert.equal(result.body.code, 'INVALID_CAPACITY_PERIOD');
}));

test('Issue 221: tela ativa sem licença ACTIVE não gera capacidade estimada', () => withFixture(async ({ api, runtime }) => {
  const tenant = await login(api, 'admin@cocacola.local');
  const org = await get(runtime.db, "SELECT id FROM organizations WHERE type='CUSTOMER' LIMIT 1");
  const customer = await get(runtime.db, "SELECT id FROM customers WHERE slug='coca-cola'");
  const license = await get(runtime.db, 'SELECT id FROM licenses LIMIT 1');
  const terminalId = 'issue-221-expired-license-screen';
  await run(runtime.db, "UPDATE licenses SET status='EXPIRED' WHERE id=?", [license.id]);
  await run(runtime.db, `INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,'ACTIVE',?,?)`, [terminalId, customer.id, org.id, license.id, 'Expired license screen', new Date().toISOString(), new Date().toISOString()]);
  const result = await api(tenant, `/api/studio/ad-inventory/capacity?from=2026-12-01&to=2026-12-02&terminalId=${terminalId}`);
  assert.equal(result.status, 200);
  assert.equal(result.body.screens[0].estimated_slots, 0);
}));

test('Issue 221: capacidade respeita fim exclusivo da licença', () => withFixture(async ({ api, runtime }) => {
  const tenant = await login(api, 'admin@cocacola.local');
  const org = await get(runtime.db, "SELECT id FROM organizations WHERE type='CUSTOMER' LIMIT 1");
  const customer = await get(runtime.db, "SELECT id FROM customers WHERE slug='coca-cola'");
  const license = await get(runtime.db, 'SELECT id FROM licenses LIMIT 1');
  await run(runtime.db, "UPDATE licenses SET status='ACTIVE',valid_from='2026-12-01T03:00:00.000Z',valid_until='2026-12-01T03:00:15.000Z',expires_at=NULL WHERE id=?", [license.id]);
  await run(runtime.db, "INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,'ACTIVE',?,?)", ['boundary-screen', customer.id, org.id, license.id, 'Boundary', new Date().toISOString(), new Date().toISOString()]);
  const result = await api(tenant, '/api/studio/ad-inventory/capacity?from=2026-12-01&to=2026-12-01&terminalId=boundary-screen&slotSeconds=1');
  assert.equal(result.status, 200);
  assert.equal(result.body.screens[0].estimated_slots, 15);
}));

test('alterar senha invalida outras sessões e preserva a atual', () => withFixture(async ({ api }) => {
  const first = await login(api, 'admin@cocacola.local');
  const second = await login(api, 'admin@cocacola.local');
  const changed = await api(first, '/api/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: 'TechPlay123!', password: 'NewTestPassword123!' }) });
  assert.equal(changed.status, 200);
  assert.ok((await api(first, '/api/auth/me')).body.user);
  assert.equal((await api(second, '/api/auth/me')).body.user, null);
}));
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createApp } = require('../src/server');
const { get } = require('../src/db');

test('conta interna entra sem e-mail e altera a própria senha', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (path, body, cookie) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  try {
    const org = await get(runtime.db, "SELECT id FROM organizations WHERE type='CUSTOMER' LIMIT 1");
    const admin = await post('/api/auth/login', { email: 'admin@techplay.local', password: 'TechPlay123!' });
    const cookie = admin.headers.get('set-cookie').split(';')[0];
    const created = await post('/api/admin/organizations/' + org.id + '/users', { name: 'Ecovias', email: 'ecovias capixaba', password: '123', role: 'EDITOR' }, cookie);
    assert.equal(created.status, 200);
    const login = await post('/api/auth/login', { email: 'ECOVIAS CAPiXABA', password: '123' });
    assert.equal(login.status, 200);
    const userCookie = login.headers.get('set-cookie').split(';')[0];
    assert.equal((await post('/api/auth/change-password', { currentPassword: 'wrong', password: '456' }, userCookie)).status, 401);
    assert.equal((await post('/api/auth/change-password', { currentPassword: '123', password: '456' }, userCookie)).status, 200);
    assert.equal((await post('/api/auth/login', { email: 'ecovias capixaba', password: '123' })).status, 401);
    assert.equal((await post('/api/auth/login', { email: 'ecovias capixaba', password: '456' })).status, 200);
    assert.equal((await post('/api/admin/organizations/' + org.id + '/users', { name: 'Duplicado', email: 'ecovias capixaba', password: '123', role: 'EDITOR' }, cookie)).status, 409);
  } finally { await new Promise(resolve => server.close(resolve)); await runtime.close(); }
});

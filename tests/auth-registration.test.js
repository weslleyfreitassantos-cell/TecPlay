const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { test } = require('node:test');
const { createApp } = require('../src/server');
const { all, get } = require('../src/db');

async function setup(options = {}) {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: 'tecplay-registration-test', persistSessions: false, ...options });
  const server = await new Promise((resolve) => {
    const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    runtime,
    api: (path, options = {}) => fetch(`${base}${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
    }),
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await runtime.close();
    }
  };
}

function registration(overrides = {}) {
  return {
    name: 'Ana Silva',
    companyName: 'Mercado Aurora',
    email: 'ana@example.com',
    password: 'AuroraSenha123',
    passwordConfirm: 'AuroraSenha123',
    ...overrides
  };
}

test('cadastro cria conta, empresa, acesso administrativo e inicia a sessão', async () => {
  const app = await setup({ trialDays: 14 });
  try {
    const response = await app.api('/api/auth/register', { method: 'POST', body: JSON.stringify(registration({ email: ' ANA@Example.com ' })) });
    const body = await response.json();
    assert.equal(response.status, 201);
    assert.equal(body.success, true);
    assert.equal(body.user.email, 'ana@example.com');
    assert.equal(body.user.name, 'Ana Silva');
    assert.equal(body.user.role, 'TENANT_ADMIN');
    assert.equal(body.user.organizationName, 'Mercado Aurora');
    assert.ok(body.user.customerId);
    assert.ok(body.user.organizationId);
    assert.ok(response.headers.get('set-cookie'));

    const user = await get(app.runtime.db, 'SELECT * FROM users WHERE email=?', ['ana@example.com']);
    assert.ok(user.password_hash);
    assert.notEqual(user.password_hash, 'AuroraSenha123');
    assert.equal(await bcrypt.compare('AuroraSenha123', user.password_hash), true);
    assert.equal(await get(app.runtime.db, 'SELECT id FROM customers WHERE id=?', [user.customer_id]) !== null, true);

    const membership = await get(app.runtime.db, 'SELECT role FROM memberships WHERE user_id=? AND organization_id=?', [user.id, body.user.organizationId]);
    assert.deepEqual(membership, { role: 'ADMIN' });
    assert.equal((await all(app.runtime.db, 'SELECT feature FROM organization_entitlements WHERE organization_id=? AND enabled=1', [body.user.organizationId])).length, 8);
    assert.ok((await all(app.runtime.db, 'SELECT permission FROM organization_permissions WHERE organization_id=? AND enabled=1', [body.user.organizationId])).length > 0);
    assert.equal((await all(app.runtime.db, 'SELECT id FROM licenses WHERE customer_id=?', [user.customer_id])).length, 1); // licença do período de teste

    const cookie = response.headers.get('set-cookie').split(';')[0];
    const session = await app.api('/api/auth/me', { headers: { Cookie: cookie } });
    assert.equal((await session.json()).user?.email, 'ana@example.com');
  } finally {
    await app.close();
  }
});

test('cadastro rejeita dados inválidos e e-mail duplicado sem criar clientes extras', async () => {
  const app = await setup();
  try {
    for (const invalid of [
      registration({ email: 'sem-email' }),
      registration({ password: '1234567', passwordConfirm: '1234567' }),
      registration({ passwordConfirm: 'senha-diferente' }),
      registration({ companyName: ' ' })
    ]) {
      const response = await app.api('/api/auth/register', { method: 'POST', body: JSON.stringify(invalid) });
      assert.equal(response.status, 400);
    }
    assert.equal((await get(app.runtime.db, 'SELECT COUNT(*) AS count FROM customers')).count, 0);

    const created = await app.api('/api/auth/register', { method: 'POST', body: JSON.stringify(registration()) });
    assert.equal(created.status, 201);
    const duplicate = await app.api('/api/auth/register', { method: 'POST', body: JSON.stringify(registration({ email: 'ANA@example.com', companyName: 'Outra empresa' })) });
    const duplicateBody = await duplicate.json();
    assert.equal(duplicate.status, 409);
    assert.equal(duplicateBody.code, 'EMAIL_IN_USE');
    assert.equal((await get(app.runtime.db, 'SELECT COUNT(*) AS count FROM customers')).count, 1);
    assert.equal((await get(app.runtime.db, 'SELECT COUNT(*) AS count FROM users')).count, 1);
  } finally {
    await app.close();
  }
});

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { createApp } = require('../src/server');

async function setup() {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => {
    const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const api = async (jar, path, options = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(jar.cookie ? { Cookie: jar.cookie } : {}),
        ...(options.headers || {}),
      },
    });
    const cookie = response.headers.get('set-cookie');
    if (cookie) jar.cookie = cookie.split(';')[0];
    return { status: response.status, body: await response.json() };
  };
  return {
    runtime,
    api,
    close: () => new Promise((resolve) => server.close(async () => { await runtime.close(); resolve(); })),
  };
}

test('billing status is scoped to each active company and does not claim checkout is ready', async () => {
  const { api, close } = await setup();
  try {
    const jar = {};
    const login = await api(jar, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }),
    });
    assert.equal(login.status, 200);

    const catalog = await api(jar, '/api/studio/store/catalog');
    assert.equal(catalog.status, 200);
    assert.ok(catalog.body.products.every((product) => product.category === 'modules'));
    assert.equal(catalog.body.products.some((product) => product.id === 'terminal-license'), false);

    const parentStatus = await api(jar, '/api/studio/billing/status');
    assert.equal(parentStatus.status, 200);
    assert.equal(parentStatus.body.organization.name, 'Coca-Cola');
    assert.equal(parentStatus.body.screen.billingScope, 'ORGANIZATION');
    assert.equal(parentStatus.body.screen.billingUnit, 'SCREEN');
    assert.equal(parentStatus.body.screen.checkoutEnabled, false);
    assert.equal(parentStatus.body.screen.priceConfigured, false);

    const created = await api(jar, '/api/org/children', {
      method: 'POST',
      body: JSON.stringify({ name: 'Pepsi - teste cobrança' }),
    });
    assert.equal(created.status, 200);
    const childId = created.body.organization.id;
    const switched = await api(jar, '/api/org/switch', {
      method: 'POST',
      body: JSON.stringify({ organizationId: childId }),
    });
    assert.equal(switched.status, 200);

    const childStatus = await api(jar, '/api/studio/billing/status');
    assert.equal(childStatus.status, 200);
    assert.equal(childStatus.body.organization.id, childId);
    assert.equal(childStatus.body.organization.name, 'Pepsi - teste cobrança');
    assert.equal(childStatus.body.screen.billingScope, 'ORGANIZATION');
  } finally {
    await close();
  }
});

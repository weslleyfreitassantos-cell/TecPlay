const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createApp } = require('../src/server');

async function setup() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tecplay-custom-app-'));
  process.env.WHITE_LABEL_DATA_DIR = dir;
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => {
    const httpServer = runtime.app.listen(0, '127.0.0.1', () => resolve(httpServer));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const jars = {};
  async function api(name, url, options = {}) {
    const headers = { ...(jars[name] ? { Cookie: jars[name] } : {}), ...(options.headers || {}) };
    const response = await fetch(base + url, { ...options, headers });
    const cookie = response.headers.get('set-cookie');
    if (cookie) jars[name] = cookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  }
  return {
    api,
    close: () => new Promise(resolve => server.close(async () => { await runtime.close(); await fs.rm(dir, { recursive: true, force: true }); resolve(); }))
  };
}

async function login(api, name, email) {
  const result = await api(name, '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'TechPlay123!' })
  });
  assert.equal(result.status, 200);
  return result.body.user;
}

test('Aplicativo Personalizado fica restrito ao administrador do cliente principal', async () => {
  const s = await setup();
  try {
    const rootUser = await login(s.api, 'root', 'admin@cocacola.local');
    assert.equal(rootUser.organizationType, 'CUSTOMER');
    assert.equal(rootUser.organizationRole, 'ADMIN');
    assert.equal((await s.api('root', '/api/studio/white-label')).status, 200);

    const child = await s.api('root', '/api/org/children', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Custom App Child' })
    });
    assert.equal(child.status, 200);
    const childUser = await s.api('root', `/api/org/children/${child.body.organization.id}/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Child Admin', email: 'custom.app.child@local.test', password: 'TechPlay123!', role: 'ADMIN' })
    });
    assert.equal(childUser.status, 200);
    const linkedUser = await login(s.api, 'linked', 'custom.app.child@local.test');
    assert.equal(linkedUser.organizationType, 'LINKED');
    assert.equal((await s.api('linked', '/api/studio/white-label')).status, 403);

    await login(s.api, 'super', 'admin@techplay.local');
    assert.equal((await s.api('super', '/api/studio/white-label')).status, 403);
  } finally {
    await s.close();
  }
});

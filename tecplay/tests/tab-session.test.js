const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { createApp } = require('../src/server');

async function fixture() {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const value = runtime.app.listen(0, '127.0.0.1', () => resolve(value)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = async (jar, path, options = {}) => {
    const response = await fetch(base + path, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(jar.cookie ? { Cookie: jar.cookie } : {}),
        ...(options.headers || {})
      }
    });
    const cookie = response.headers.get('set-cookie');
    if (cookie) jar.cookie = cookie.split(';')[0];
    return { status: response.status, body: await response.json() };
  };
  return { runtime, server, api, close: () => new Promise((resolve) => server.close(async () => { await runtime.close(); resolve(); })) };
}

test('mantém usuários diferentes em abas diferentes do mesmo navegador', async () => {
  const fixtureData = await fixture();
  const jar = {};
  const emediaTab = 'tab-emedia-01';
  const techPlayTab = 'tab-techplay-01';
  const withTab = (tab, options = {}) => ({ ...options, headers: { ...(options.headers || {}), 'X-TecPlay-Tab': tab } });

  try {
    const emediaLogin = await fixtureData.api(jar, '/api/auth/login', withTab(emediaTab, {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' })
    }));
    assert.equal(emediaLogin.status, 200);

    const techPlayLogin = await fixtureData.api(jar, '/api/auth/login', withTab(techPlayTab, {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' })
    }));
    assert.equal(techPlayLogin.status, 200);

    const [emediaMe, techPlayMe] = await Promise.all([
      fixtureData.api(jar, '/api/auth/me', withTab(emediaTab)),
      fixtureData.api(jar, '/api/auth/me', withTab(techPlayTab))
    ]);
    assert.equal(emediaMe.body.user.email, 'admin@cocacola.local');
    assert.equal(techPlayMe.body.user.email, 'admin@techplay.local');

    const logout = await fixtureData.api(jar, '/api/auth/logout', withTab(emediaTab, { method: 'POST' }));
    assert.equal(logout.status, 200);
    const [emediaAfterLogout, techPlayAfterLogout] = await Promise.all([
      fixtureData.api(jar, '/api/auth/me', withTab(emediaTab)),
      fixtureData.api(jar, '/api/auth/me', withTab(techPlayTab))
    ]);
    assert.equal(emediaAfterLogout.body.user, null);
    assert.equal(techPlayAfterLogout.body.user.email, 'admin@techplay.local');
  } finally {
    await fixtureData.close();
  }
});

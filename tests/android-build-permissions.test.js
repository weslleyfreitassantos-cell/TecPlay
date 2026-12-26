const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/server');
const { get } = require('../src/db');
const { failReservedBuilds } = require('../src/shared/android-build-quota');

test('geração exige liberação, consome uma tentativa e devolve em caso de falha', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: 'test-build-permissions', seed: true });
  runtime.app.locals.buildWorker.pump = () => {};
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  let cookie = '';
  async function api(url, method = 'GET', body) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${url}`, {
      method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    return { status: response.status, body: await response.json() };
  }
  try {
    const org = await get(runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
    await api('/api/auth/login', 'POST', { email: 'admin@cocacola.local', password: 'TechPlay123!' });
    await api('/api/studio/white-label');
    assert.equal((await api('/api/studio/android-builds', 'POST', {})).status, 403);
    assert.equal((await api(`/api/admin/organizations/${org.id}/android-builds/permission`, 'PUT', { remaining: 1 })).status, 403);
    cookie = '';
    await api('/api/auth/login', 'POST', { email: 'admin@techplay.local', password: 'TechPlay123!' });
    assert.equal((await api(`/api/admin/organizations/${org.id}/android-builds/permission`, 'PUT', { remaining: 1 })).status, 200);
    cookie = '';
    await api('/api/auth/login', 'POST', { email: 'admin@cocacola.local', password: 'TechPlay123!' });
    await api('/api/studio/white-label');
    const build = await api('/api/studio/android-builds', 'POST', {});
    assert.equal(build.status, 200);
    assert.equal((await api('/api/studio/android-builds')).body.permission.remaining, 0);
    await failReservedBuilds(runtime.db, 'id=?', [build.body.job.id], 'test', 'test');
    assert.equal((await api('/api/studio/android-builds')).body.permission.remaining, 1);
    await failReservedBuilds(runtime.db, "id=? AND status='BUILDING'", [build.body.job.id], 'test', 'test');
    assert.equal((await api('/api/studio/android-builds')).body.permission.remaining, 1);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await runtime.close();
  }
});

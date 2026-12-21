const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');

test('exclusão do último acesso permanece após reiniciar o banco', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tecplay-deletion-'));
  const dbPath = path.join(dir, 'test.db');
  let runtime, server;
  async function start(seed) {
    runtime = await createApp({ dbPath, sessionSecret: 'test-persistent-deletion', seed });
    server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  }
  async function stop() {
    if (server) { await new Promise(resolve => server.close(resolve)); server = null; }
    if (runtime) { await runtime.close(); runtime = null; }
  }
  try {
    await start(true);
    let cookie = '';
    async function api(url, method = 'GET', body) {
      const response = await fetch('http://127.0.0.1:' + server.address().port + url, {
        method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
      const session = response.headers.get('set-cookie');
      if (session) cookie = session.split(';')[0];
      return { status: response.status, body: await response.json() };
    }
    assert.equal((await api('/api/auth/login', 'POST', { email: 'admin@techplay.local', password: 'TechPlay123!' })).status, 200);
    const org = await get(runtime.db, "SELECT id FROM organizations WHERE type='CUSTOMER' LIMIT 1");
    const created = await api('/api/admin/organizations/' + org.id + '/users', 'POST', {
      name: 'Teste exclusão', email: 'delete-persistent@local.test', password: 'SenhaTeste123!', role: 'EDITOR'
    });
    assert.equal(created.status, 200);
    const companyPath = '/api/admin/organizations/' + org.id;
    assert.equal((await api(companyPath, 'DELETE', { confirm: true })).status, 200);
    assert.ok((await api('/api/admin/company-directory?status=DELETED')).body.organizations.some(o => o.id === org.id));
    assert.equal((await api(companyPath + '/restore', 'POST')).status, 200);
    assert.ok((await api('/api/admin/company-directory')).body.organizations.some(o => o.id === org.id));
    const userId = created.body.user.id;
    const removed = await api('/api/organizations/' + org.id + '/users/' + userId, 'DELETE');
    assert.equal(removed.status, 200);
    assert.equal(removed.body.deleted, true);
    const legacy = await api('/api/admin/organizations/' + org.id + '/users', 'POST', {
      name: 'Vínculo removido', email: 'removed-membership@local.test', password: 'SenhaTeste123!', role: 'EDITOR'
    });
    assert.equal(legacy.status, 200);
    await run(runtime.db, 'DELETE FROM memberships WHERE user_id=?', [legacy.body.user.id]);
    await stop();
    await start(false);
    assert.equal((await get(runtime.db, 'SELECT COUNT(*) AS total FROM memberships WHERE user_id=?', [legacy.body.user.id])).total, 0, 'migração não recria vínculos removidos');
    assert.ok((await get(runtime.db, 'SELECT deleted_at FROM users WHERE id=?', [userId])).deleted_at);
    assert.equal((await get(runtime.db, 'SELECT COUNT(*) AS total FROM memberships WHERE user_id=?', [userId])).total, 0);
    const deleted = await api('/api/admin/users?status=DELETED');
    assert.ok(deleted.body.users.some(user => user.id === userId));
    assert.equal((await api('/api/organizations/' + org.id + '/users?status=DELETED')).body.users.some(user => user.id === userId), true);
    assert.equal((await api('/api/organizations/' + org.id + '/users/' + userId + '/restore', 'POST')).status, 200);
    assert.equal((await get(runtime.db, 'SELECT COUNT(*) AS total FROM memberships WHERE user_id=?', [userId])).total, 1);
    cookie = '';
    assert.equal((await api('/api/auth/login', 'POST', { email: 'delete-persistent@local.test', password: 'SenhaTeste123!' })).status, 200);
  } finally { await stop(); await fs.rm(dir, { recursive: true, force: true }); }
});

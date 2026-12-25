const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');

test('Conectividade retorna o estado atualizado e respeita a empresa autenticada', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    assert.equal((await fetch(base + '/api/studio/terminals/connectivity')).status, 401);
    const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    assert.equal(login.status, 200);
    const headers = { Cookie: login.headers.get('set-cookie').split(';')[0] };
    const org = await get(runtime.db, "SELECT u.customer_id,m.organization_id FROM users u JOIN memberships m ON m.user_id=u.id WHERE u.email='admin@cocacola.local' LIMIT 1");
    const now = new Date().toISOString();
    await run(runtime.db, "INSERT INTO licenses(id,customer_id,license_number,status,owner_organization_id,allocated_organization_id,created_at,updated_at) VALUES('live-l',?,'LIVE-1','ACTIVE',?,?,?,?)", [org.customer_id,org.organization_id,org.organization_id,now,now]);
    await run(runtime.db, "INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES('live-t',?,?,'live-l','Tela','ACTIVE',?,?)", [org.customer_id,org.organization_id,now,now]);
    await run(runtime.db, "INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,status,last_seen_at,created_at,updated_at) VALUES('live-d',?,?,'live-t','live-u','Lenovo','Tablet','14','AUTHORIZED',?,?,?)", [org.customer_id,org.organization_id,now,now,now]);
    const read = async () => (await (await fetch(base + '/api/studio/terminals/connectivity', { headers })).json()).terminals;
    const initial = await read();
    assert.ok(initial.length > 0);
    const id = initial[0].id;
    const fresh = new Date().toISOString();
    await run(runtime.db, 'UPDATE devices SET last_seen_at=?,app_version=? WHERE terminal_id=?', [fresh, '1.0.14', id]);
    const refreshed = (await read()).find(t => t.id === id);
    assert.equal(refreshed.connection_status, 'ONLINE');
    assert.equal(refreshed.last_seen_at, fresh);
    assert.equal(refreshed.app_version, '1.0.14');
    await run(runtime.db, 'UPDATE devices SET last_seen_at=? WHERE terminal_id=?', ['2020-01-01T00:00:00.000Z', id]);
    assert.equal((await read()).find(t => t.id === id).connection_status, 'OFFLINE');
    assert.equal((await fetch(base + '/api/admin/terminals/connectivity', { headers })).status, 403);
  } finally { await new Promise(resolve => server.close(resolve)); await runtime.close(); }
});

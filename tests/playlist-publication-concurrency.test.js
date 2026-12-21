const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const isolated = path.join(os.tmpdir(), 'tecplay-publication-' + crypto.randomUUID());
for (const [key, name] of Object.entries({ MEDIA_DATA_DIR: 'media', WHITE_LABEL_DATA_DIR: 'white-label',
  STUDIO_BRANDING_DATA_DIR: 'studio', ORGANIZATION_BRANDING_DATA_DIR: 'organizations', DOTENV_CONFIG_PATH: 'absent.env' }))
  process.env[key] = path.join(isolated, name);
const { createApp } = require('../src/server');
const { all, run, withTransaction } = require('../src/db');

test('publicações concorrentes mantêm uma única playlist ativa e manifesto consistente', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  async function call(url, method = 'GET', body, secret) {
    const response = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}), ...(secret ? { Authorization: 'Device ' + secret } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, cookie: response.headers.get('set-cookie'), body: await response.json() };
  }
  try {
    const login = await call('/api/auth/login', 'POST', { email: 'admin@cocacola.local', password: 'TechPlay123!' });
    assert.equal(login.status, 200); cookie = login.cookie.split(';')[0];
    const png = await require('sharp')({ create: { width: 8, height: 8, channels: 3, background: '#234567' } }).png().toBuffer();
    const form = new FormData(); form.append('files', new Blob([png], { type: 'image/png' }), 'fixture.png');
    const upload = await fetch(base + '/api/org/media', { method: 'POST', headers: { Cookie: cookie }, body: form });
    assert.equal(upload.status, 200);
    const asset = (await upload.json()).assets[0];
    const lists = [];
    for (const name of ['A', 'B']) {
      const response = await call('/api/org/playlists', 'POST', { name, items: [{ mediaAssetId: asset.id, durationSeconds: 10 }] });
      assert.equal(response.status, 200); lists.push(response.body.playlist.id);
    }
    const device = (await call('/api/player/register', 'POST', { manufacturer: 'Fixture', model: 'Fixture' })).body;
    const license = (await call('/api/studio/licenses')).body.licenses.find(item => item.status === 'AVAILABLE');
    const activation = await call('/api/studio/activate', 'POST', { activationCode: device.activation.activation_code, terminalName: 'Fixture', licenseId: license.id });
    assert.equal(activation.status, 200);
    const terminal = (await call('/api/studio/terminals')).body.terminals[0];
    const assignmentPath = `/api/org/terminals/${terminal.id}/playlist`;
    assert.equal((await call(assignmentPath, 'PUT', { playlistId: lists[0] })).status, 200);
    const manifestPath = `/api/player/manifest/${device.deviceUuid}`;
    const [responses, observations] = await Promise.all([
      Promise.all(lists.map(playlistId => call(assignmentPath, 'PUT', { playlistId }))),
      Promise.all(Array.from({ length: 4 }, () => call(manifestPath, 'GET', null, device.deviceSecret)))
    ]);
    assert.deepEqual(responses.map(r => r.status), [200, 200]);
    for (const observation of observations) {
      assert.equal(observation.status, 200);
      assert.ok(lists.includes(observation.body.manifest.playlist_id));
      assert.equal(observation.body.manifest.playlist_version, 1);
      assert.equal(observation.body.manifest.items[0].media_id, asset.id);
    }
    const active = await all(runtime.db, 'SELECT playlist_id FROM terminal_playlist_assignments WHERE terminal_id=? AND active=1', [terminal.id]);
    assert.equal(active.length, 1); assert.ok(lists.includes(active[0].playlist_id));
    const manifest = await call(manifestPath, 'GET', null, device.deviceSecret);
    assert.equal(manifest.status, 200);
    assert.equal(manifest.body.manifest.playlist_id, active[0].playlist_id);
    assert.equal(manifest.body.manifest.items[0].media_id, asset.id);
    assert.deepEqual(await all(runtime.db, 'PRAGMA foreign_key_check'), []);
    // A autorização é conferida novamente depois de esperar uma transação concorrente.
    let entered, release;
    const started = new Promise(resolve => { entered = resolve; });
    const gate = new Promise(resolve => { release = resolve; });
    const revocation = withTransaction(runtime.db, async () => {
      entered(); await gate;
      await run(runtime.db, "UPDATE devices SET status='REVOKED' WHERE device_uuid=?", [device.deviceUuid]);
    });
    await started;
    const waitingManifest = call(manifestPath, 'GET', null, device.deviceSecret);
    await new Promise(resolve => setTimeout(resolve, 30));
    release(); await revocation;
    assert.equal((await waitingManifest).status, 403);
  } finally { await new Promise(resolve => server.close(resolve)); await runtime.close(); }
});

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createApp } = require('../src/server');
const { closeDatabase, get, openDatabase, run } = require('../src/db');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

async function startRuntime(dbPath = ':memory:') {
  const runtime = await createApp({ dbPath, sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (url, { method = 'GET', body, cookie, secret } = {}) => {
    const form = body instanceof FormData;
    const response = await fetch(base + url, { method, headers: { ...(form ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...(secret ? { Authorization: `Device ${secret}` } : {}) }, ...(body ? { body: form ? body : JSON.stringify(body) } : {}) });
    return { status: response.status, headers: response.headers, body: await response.json().catch(() => null) };
  };
  return { runtime, server, call };
}

async function login(call, email = 'admin@cocacola.local') {
  const response = await call('/api/auth/login', { method: 'POST', body: { email, password: 'TechPlay123!' } });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.headers.get('set-cookie').split(';')[0];
}

async function createPlaybackFixture(dbPath) {
  const env = await startRuntime(dbPath);
  const cookie = await login(env.call);
  const form = new FormData();
  form.append('files', new Blob([PNG], { type: 'image/png' }), 'historic.png');
  const asset = (await env.call('/api/org/media', { method: 'POST', body: form, cookie })).body.assets[0];
  const playlist = (await env.call('/api/org/playlists', { method: 'POST', cookie, body: { name: 'Playlist histórica', items: [{ mediaAssetId: asset.id, durationSeconds: 10 }] } })).body.playlist;
  const device = (await env.call('/api/player/register', { method: 'POST', body: { deviceUuid: `issue-218-${crypto.randomUUID()}`, manufacturer: 'Test', model: 'TV' } })).body;
  const licenses = (await env.call('/api/studio/licenses', { cookie })).body.licenses;
  const license = licenses.find((item) => item.status === 'AVAILABLE');
  const activated = await env.call('/api/studio/activate', { method: 'POST', cookie, body: { activationCode: device.state.activationCode, terminalName: 'Histórico TV', licenseId: license.id } });
  assert.equal(activated.status, 200, JSON.stringify(activated.body));
  const terminalId = activated.body.activation.terminalId;
  assert.equal((await env.call(`/api/org/terminals/${terminalId}/playlist`, { method: 'PUT', cookie, body: { playlistId: playlist.id } })).status, 200);
  const recorded = await env.call('/api/player/playback', { method: 'POST', secret: device.deviceSecret, body: { deviceUuid: device.deviceUuid, playlistItemId: playlist.items[0].id, mediaAssetId: asset.id, durationSeconds: 10, eventId: `issue-218-${crypto.randomUUID()}` } });
  assert.equal(recorded.status, 200, JSON.stringify(recorded.body));
  return { ...env, cookie, asset, playlist, item: playlist.items[0], device, terminalId };
}

async function makeLegacyDatabase() {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tecplay-issue-218-'));
  const databasePath = path.join(directory, 'legacy.db');
  const db = await openDatabase(databasePath);
  await run(db, 'PRAGMA foreign_keys=OFF');
  await run(db, 'ALTER TABLE playback_events RENAME TO playback_events_current');
  await run(db, `CREATE TABLE playback_events (
    id TEXT PRIMARY KEY, client_event_id TEXT UNIQUE, organization_id TEXT NOT NULL REFERENCES organizations(id),
    terminal_id TEXT NOT NULL REFERENCES terminals(id), device_uuid TEXT NOT NULL,
    playlist_id TEXT NOT NULL REFERENCES playlists(id), playlist_item_id TEXT NOT NULL REFERENCES playlist_items(id),
    media_asset_id TEXT NOT NULL REFERENCES media_assets(id), played_at TEXT NOT NULL, duration_seconds REAL, created_at TEXT NOT NULL
  )`);
  await run(db, `INSERT INTO playback_events(id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,played_at,duration_seconds,created_at)
    SELECT id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,played_at,duration_seconds,created_at FROM playback_events_current`);
  await run(db, 'DROP TABLE playback_events_current');
  await run(db, 'PRAGMA foreign_keys=ON');
  await closeDatabase(db);
  return { directory, databasePath };
}

async function assertRetention(dbPath) {
  const env = await createPlaybackFixture(dbPath);
  try {
    const foreignKeys = await new Promise((resolve, reject) => env.runtime.db.all('PRAGMA foreign_key_list(playback_events)', (error, rows) => error ? reject(error) : resolve(rows)));
    assert.equal(foreignKeys.find((item) => item.from === 'organization_id')?.on_delete, 'CASCADE', 'a política de exclusão da organização permanece inalterada');
    assert.equal(foreignKeys.some((item) => ['playlist_id', 'playlist_item_id', 'media_asset_id'].includes(item.from)), false, 'conteúdo histórico não deve depender de FK destrutiva');
    const beforeResponse = await env.call('/api/studio/reports/playback', { cookie: env.cookie });
    assert.equal(beforeResponse.status, 200, JSON.stringify(beforeResponse.body));
    const before = beforeResponse.body;
    assert.equal(before.summary.total_plays, 1);
    assert.equal(before.content[0].original_filename, 'historic.png');
    assert.equal(before.events[0].playlist_name, 'Playlist histórica');
    const historicalIds = [before.events[0].media_asset_id, before.events[0].playlist_id, env.item.id];

    await run(env.runtime.db, 'DELETE FROM playlist_items WHERE id=?', [env.item.id]);
    const afterItem = (await env.call('/api/studio/reports/playback', { cookie: env.cookie })).body;
    assert.deepEqual(afterItem, before, 'remover o item não pode apagar nem alterar o histórico');

    const deletedMedia = await env.call(`/api/org/media/${env.asset.id}`, { method: 'DELETE', cookie: env.cookie, body: { confirm: true } });
    assert.equal(deletedMedia.status, 200, JSON.stringify(deletedMedia.body));
    const afterMedia = (await env.call('/api/studio/reports/playback', { cookie: env.cookie })).body;
    assert.deepEqual(afterMedia, before, 'remover a mídia deve preservar contagem e identificação histórica');

    const deletedPlaylist = await env.call(`/api/org/playlists/${env.playlist.id}`, { method: 'DELETE', cookie: env.cookie });
    assert.equal(deletedPlaylist.status, 200, JSON.stringify(deletedPlaylist.body));
    const afterPlaylist = (await env.call('/api/studio/reports/playback', { cookie: env.cookie })).body;
    assert.deepEqual(afterPlaylist, before, 'remover a playlist deve preservar contagem e relatório');
    assert.deepEqual([afterPlaylist.events[0].media_asset_id, afterPlaylist.events[0].playlist_id, afterPlaylist.events[0].playlist_item_id], historicalIds, 'os identificadores históricos permanecem estáveis');

    const adminCookie = await login(env.call, 'admin@techplay.local');
    const currentOrg = await get(env.runtime.db, "SELECT organization_id FROM users WHERE email='admin@cocacola.local'");
    const otherOrg = { id: `issue-218-other-${crypto.randomUUID()}` };
    const stamp = new Date().toISOString();
    await run(env.runtime.db, 'INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES(?,?,NULL,\'CUSTOMER\',\'ACTIVE\',?,?)', [otherOrg.id, 'Outra empresa de teste', stamp, stamp]);
    const otherTenantResponse = await env.call(`/api/admin/reports/playback?organizationId=${encodeURIComponent(otherOrg.id)}`, { cookie: adminCookie });
    assert.equal(otherTenantResponse.status, 200, JSON.stringify(otherTenantResponse.body));
    const otherTenantReport = otherTenantResponse.body;
    assert.ok(otherTenantReport && otherTenantReport.summary, JSON.stringify(otherTenantReport));
    assert.equal(otherTenantReport.summary.total_plays, 0, 'o evento não pode atravessar o isolamento de empresa');
  } finally {
    await new Promise((resolve) => env.server.close(resolve));
    await env.runtime.close();
  }
}

test('Issue 218: banco novo preserva eventos, IDs e relatório após excluir item, mídia e playlist', () => assertRetention(':memory:'));

test('Issue 218: banco legado é migrado sem ressuscitar eventos já perdidos', async () => {
  const legacy = await makeLegacyDatabase();
  try { await assertRetention(legacy.databasePath); } finally { await fs.promises.rm(legacy.directory, { recursive: true, force: true }); }
});

test('Issue 218: migração não cria eventos onde o banco legado já não tinha nenhum', async () => {
  const legacy = await makeLegacyDatabase();
  const db = await openDatabase(legacy.databasePath);
  try { assert.equal((await get(db, 'SELECT COUNT(*) AS count FROM playback_events')).count, 0); } finally {
    await closeDatabase(db);
    await fs.promises.rm(legacy.directory, { recursive: true, force: true });
  }
});

test('Issue 219: manifesto e mídia recusam aparelho revogado ou licença vencida', async () => {
  const env = await createPlaybackFixture(':memory:');
  try {
    const manifestPath = `/api/player/manifest/${env.device.deviceUuid}`;
    const mediaPath = `/api/player/media/${env.device.deviceUuid}/${env.asset.id}`;
    assert.equal((await env.call(manifestPath, { secret: env.device.deviceSecret })).status, 200);
    assert.equal((await env.call(mediaPath, { secret: env.device.deviceSecret })).status, 200);

    await run(env.runtime.db, "UPDATE devices SET status='REVOKED' WHERE device_uuid=?", [env.device.deviceUuid]);
    for (const pathName of [manifestPath, mediaPath]) {
      const denied = await env.call(pathName, { secret: env.device.deviceSecret });
      assert.equal(denied.status, 403);
      assert.equal(denied.body.code, 'PLAYER_NOT_AUTHORIZED');
      assert.equal(denied.body.reason, 'DEVICE_REVOKED');
    }

    await run(env.runtime.db, "UPDATE devices SET status='AUTHORIZED' WHERE device_uuid=?", [env.device.deviceUuid]);
    await run(env.runtime.db, "UPDATE licenses SET valid_until=?, expires_at=? WHERE id=(SELECT license_id FROM terminals WHERE id=?)", [new Date(Date.now() - 1000).toISOString(), new Date(Date.now() - 1000).toISOString(), env.terminalId]);
    for (const pathName of [manifestPath, mediaPath]) {
      const denied = await env.call(pathName, { secret: env.device.deviceSecret });
      assert.equal(denied.status, 403);
      assert.equal(denied.body.code, 'PLAYER_NOT_AUTHORIZED');
      assert.equal(denied.body.reason, 'LICENSE_EXPIRED');
    }
  } finally {
    await new Promise((resolve) => env.server.close(resolve));
    await env.runtime.close();
  }
});

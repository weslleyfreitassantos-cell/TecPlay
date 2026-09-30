const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const sharp = require('sharp');
const { createApp } = require('../src/server');
const { get } = require('../src/db');

const source = {
  id: 'source-1',
  name: 'Pasta pública do cliente',
  accessMode: 'public',
  folderId: 'folder-1',
  publicToken: 'private-token-for-server-only',
  files: [{ fileId: 'file-1', name: 'logo.jpg', mimeType: 'image/jpeg', size: 4, width: 10, height: 20, modifiedTime: '2026-01-02T00:00:00Z' }],
  fileCount: 1,
  orderMode: 'sequential',
  status: 'ready'
};
const secondSource = {
  id: 'source-2',
  name: 'Outra pasta pública',
  accessMode: 'public',
  folderId: 'folder-2',
  publicToken: 'private-token-for-server-only-2',
  files: [{ fileId: 'file-2', name: 'segunda.jpg', mimeType: 'image/jpeg', size: 5, width: 20, height: 20, modifiedTime: '2026-01-04T00:00:00Z' }],
  fileCount: 1,
  orderMode: 'sequential',
  status: 'ready'
};

async function setup() {
  const imageBuffer = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#70b300' } }).png().toBuffer();
  const tecredesFetch = async (url, options = {}) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/convert' && options.method === 'POST') return new Response(JSON.stringify({ success: true, videoId: 'live-video-1', token: 'live-token-1', serverUrl: 'https://tecredes.test/neonews/t/live-token-1.m3u8', createdAt: '2026-09-20T12:00:00Z', persistenceOrder: 1, metadata: { title: 'Live de teste', channel: 'Canal teste' } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (parsed.pathname === '/api/monitor/stop/live-video-1' && options.method === 'POST') return new Response(JSON.stringify({ success: true, message: 'Live finalizada com sucesso' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (parsed.pathname === '/api/drive/public-sources' && options.method === 'GET') return new Response(JSON.stringify({ success: true, sources: [source, secondSource] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (parsed.pathname.endsWith('/media/file-1')) return new Response(imageBuffer, { status: 200, headers: { 'Content-Type': 'image/png', 'Content-Length': String(imageBuffer.length) } });
    return new Response(JSON.stringify({ success: true, source }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const runtime = await createApp({ dbPath: ':memory:', seed: true, sessionSecret: crypto.randomUUID(), tecredesBaseUrl: 'https://tecredes.test', tecredesDriveOwner: 'test-owner', tecredesFetch });
  const server = await new Promise((resolve) => { const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const jar = {};
  async function api(path, options = {}) {
    const response = await fetch(base + path, { ...options, headers: { 'Content-Type': 'application/json', ...(jar.cookie ? { Cookie: jar.cookie } : {}), ...(options.headers || {}) } });
    const cookie = response.headers.get('set-cookie');
    if (cookie) jar.cookie = cookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  }
  return { runtime, server, base, api, jar, close: () => new Promise((resolve) => server.close(async () => { await runtime.close(); resolve(); })) };
}

test('Google Drive público reaproveita o servidor Tec Redes com sessão do Tech Play', async () => {
  const fixture = await setup();
  try {
    assert.equal((await fixture.api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) })).status, 200);
    const listed = await fixture.api('/api/org/google-drive/public-sources');
    assert.equal(listed.status, 200);
    assert.match(listed.body.sources[0].files[0].url, /^\/api\/org\/google-drive\/media\/source-1\/file-1(?:\?v=.+)?$/);
    assert.equal(listed.body.sources[0].folder_url, 'https://drive.google.com/drive/folders/folder-1');
    assert.match(listed.body.sources[0].public_url, /\/api\/drive\/public\/private-token-for-server-only\/rss\.xml$/);
    assert.equal(Object.hasOwn(listed.body.sources[0], 'publicToken'), false);
    const imported = await fixture.api('/api/org/google-drive/assets/import', { method: 'POST', body: JSON.stringify({ sourceId: 'source-1', fileId: 'file-1' }) });
    assert.equal(imported.status, 200);
    assert.equal(imported.body.asset.source_type, 'GOOGLE_DRIVE');
    const media = await fetch(fixture.base + imported.body.asset.url, { headers: { Cookie: fixture.jar.cookie } });
    assert.equal(media.status, 200);
    assert.equal(media.headers.get('content-type'), 'image/png');
    const thumbnail = await fetch(fixture.base + '/api/org/google-drive/media/source-1/file-1/thumbnail?width=160', { headers: { Cookie: fixture.jar.cookie } });
    assert.equal(thumbnail.status, 200);
    assert.equal(thumbnail.headers.get('content-type'), 'image/webp');
    const createdPlaylist = await fixture.api('/api/org/playlists', { method: 'POST', body: JSON.stringify({ name: 'Playlist Drive' }) });
    assert.equal(createdPlaylist.status, 200);
    const attached = await fixture.api('/api/org/google-drive/public-sources/source-1/attach-to-playlist', { method: 'POST', body: JSON.stringify({ playlistId: createdPlaylist.body.playlist.id, playbackMode: 'ONE_PER_TURN' }) });
    assert.equal(attached.status, 200);
    assert.equal(attached.body.added, 1);
    assert.equal(attached.body.playbackMode, 'ONE_PER_TURN');
    const contextualSources = await fixture.api(`/api/org/google-drive/public-sources?playlistId=${createdPlaylist.body.playlist.id}`);
    assert.equal(contextualSources.body.sources[0].playlist_attached, true);
    assert.equal(contextualSources.body.sources[0].playlist_playback_mode, 'ONE_PER_TURN');
    const firstDetail = await fixture.api(`/api/org/playlists/${createdPlaylist.body.playlist.id}`);
    assert.equal(firstDetail.body.playlist.items.length, 1);
    const inserted = await fixture.api('/api/org/google-drive/public-sources/source-2/attach-to-playlist', { method: 'POST', body: JSON.stringify({ playlistId: createdPlaylist.body.playlist.id, playbackMode: 'ALL', insertAt: 0 }) });
    assert.equal(inserted.status, 200);
    assert.equal(inserted.body.moved, true);
    const insertedDetail = await fixture.api(`/api/org/playlists/${createdPlaylist.body.playlist.id}`);
    assert.equal(insertedDetail.body.playlist.items[0].original_filename, 'segunda.jpg');
    assert.equal(insertedDetail.body.playlist.items[1].original_filename, 'logo.jpg');
    source.files.push({ fileId: 'file-2', name: 'video.mp4', mimeType: 'video/mp4', size: 8, width: 1920, height: 1080, modifiedTime: '2026-01-03T00:00:00Z' });
    source.fileCount = 2;
    const synced = await fixture.api('/api/org/google-drive/public-sources/source-1/sync', { method: 'POST' });
    assert.equal(synced.status, 200);
    assert.equal(synced.body.playlistSync.added, 1);
    const syncedDetail = await fixture.api(`/api/org/playlists/${createdPlaylist.body.playlist.id}`);
    assert.equal(syncedDetail.body.playlist.items.length, 3);
    const modeChanged = await fixture.api('/api/org/google-drive/public-sources/source-1/playlist-mode', { method: 'PATCH', body: JSON.stringify({ playlistId: createdPlaylist.body.playlist.id, playbackMode: 'ALL' }) });
    assert.equal(modeChanged.status, 200);
    assert.equal(modeChanged.body.playbackMode, 'ALL');
    const modeRestored = await fixture.api('/api/org/google-drive/public-sources/source-1/playlist-mode', { method: 'PATCH', body: JSON.stringify({ playlistId: createdPlaylist.body.playlist.id, playbackMode: 'ONE_PER_TURN' }) });
    assert.equal(modeRestored.status, 200);
    const license = await get(fixture.runtime.db, "SELECT id FROM licenses WHERE license_number='CC-000010'");
    const registered = await fixture.api('/api/player/register', { method: 'POST', body: JSON.stringify({ deviceUuid: 'drive-mode-device', manufacturer: 'Test', model: 'Stick', androidVersion: '14' }) });
    const activated = await fixture.api('/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: registered.body.state.activationCode, terminalName: 'Drive mode terminal', licenseId: license.id }) });
    await fixture.api(`/api/org/terminals/${activated.body.activation.terminalId}/playlist`, { method: 'PUT', body: JSON.stringify({ playlistId: createdPlaylist.body.playlist.id }) });
    const manifest = await fixture.api('/api/player/manifest/drive-mode-device');
    assert.equal(manifest.status, 200);
    assert.equal(manifest.body.manifest.playback_slots.length, 2);
    const onePerTurnSlot = manifest.body.manifest.playback_slots.find((slot) => slot.playback_mode === 'ONE_PER_TURN');
    assert.ok(onePerTurnSlot);
    assert.equal(onePerTurnSlot.items.length, 2);
    const repeatedSync = await fixture.api('/api/org/google-drive/public-sources/source-1/sync', { method: 'POST' });
    assert.equal(repeatedSync.status, 200);
    assert.equal(repeatedSync.body.playlistSync.added, 0);
  } finally { await fixture.close(); }
});

test('Cópias de pasta do Google Drive têm identidade própria na playlist', async () => {
  const fixture = await setup();
  try {
    assert.equal((await fixture.api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) })).status, 200);
    const playlist = await fixture.api('/api/org/playlists', { method: 'POST', body: JSON.stringify({ name: 'Playlist com cópias' }) });
    const first = await fixture.api('/api/org/google-drive/public-sources/source-1/attach-to-playlist', { method: 'POST', body: JSON.stringify({ playlistId: playlist.body.playlist.id }) });
    const second = await fixture.api('/api/org/google-drive/public-sources/source-1/attach-to-playlist', { method: 'POST', body: JSON.stringify({ playlistId: playlist.body.playlist.id }) });
    const sourceFileCount = source.files.length;
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    let detail = await fixture.api(`/api/org/playlists/${playlist.body.playlist.id}`);
    assert.equal(detail.body.playlist.items.length, sourceFileCount * 2);
    assert.equal(detail.body.playlist.google_drive_instances.length, 2);
    assert.equal(new Set(detail.body.playlist.items.map((item) => item.drive_folder_instance_id)).size, 2);
    const copied = await fixture.api(`/api/org/google-drive/playlist-instances/${detail.body.playlist.google_drive_instances[0].id}/copy`, { method: 'POST', body: JSON.stringify({ playlistId: playlist.body.playlist.id }) });
    assert.equal(copied.status, 200);
    detail = await fixture.api(`/api/org/playlists/${playlist.body.playlist.id}`);
    assert.equal(detail.body.playlist.items.length, sourceFileCount * 3);
    assert.equal(detail.body.playlist.google_drive_instances.length, 3);
    const removable = detail.body.playlist.google_drive_instances[1].id;
    assert.equal((await fixture.api(`/api/org/google-drive/playlist-instances/${removable}`, { method: 'DELETE', body: JSON.stringify({ playlistId: playlist.body.playlist.id }) })).status, 200);
    detail = await fixture.api(`/api/org/playlists/${playlist.body.playlist.id}`);
    assert.equal(detail.body.playlist.items.length, sourceFileCount * 2);
    assert.equal(detail.body.playlist.google_drive_instances.length, 2);
    const editable = detail.body.playlist.google_drive_instances[0].id;
    assert.equal((await fixture.api(`/api/org/google-drive/playlist-instances/${editable}`, { method: 'PATCH', body: JSON.stringify({ playlistId: playlist.body.playlist.id, sourceName: 'Pasta renomeada', itemsPerTurn: 1, muted: true }) })).status, 200);
    detail = await fixture.api(`/api/org/playlists/${playlist.body.playlist.id}`);
    assert.equal(detail.body.playlist.google_drive_instances.find((item) => item.id === editable).source_name, 'Pasta renomeada');
  } finally { await fixture.close(); }
});

test('Salvar a playlist remove itens órfãos quando uma cópia de pasta é excluída', async () => {
  const fixture = await setup();
  try {
    assert.equal((await fixture.api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) })).status, 200);
    const playlist = await fixture.api('/api/org/playlists', { method: 'POST', body: JSON.stringify({ name: 'Playlist sem pasta órfã' }) });
    assert.equal((await fixture.api('/api/org/google-drive/public-sources/source-1/attach-to-playlist', { method: 'POST', body: JSON.stringify({ playlistId: playlist.body.playlist.id }) })).status, 200);
    assert.equal((await fixture.api('/api/org/google-drive/public-sources/source-1/attach-to-playlist', { method: 'POST', body: JSON.stringify({ playlistId: playlist.body.playlist.id }) })).status, 200);
    const before = await fixture.api(`/api/org/playlists/${playlist.body.playlist.id}`);
    const retained = before.body.playlist.google_drive_instances[0];
    const items = before.body.playlist.items.map((item) => ({ mediaAssetId: item.media_asset_id, folderInstanceId: item.drive_folder_instance_id, sortOrder: item.sort_order, durationSeconds: item.duration_seconds, muted: item.muted }));
    const saved = await fixture.api(`/api/org/playlists/${playlist.body.playlist.id}`, { method: 'PUT', body: JSON.stringify({ name: 'Playlist sem pasta órfã', playbackMode: 'LOOP', items, folderInstances: [{ id: retained.id, sourceName: retained.source_name, playbackMode: retained.playback_mode, itemsPerTurn: retained.items_per_turn, muted: retained.muted, sortOrder: 0 }] }) });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.playlist.google_drive_instances.length, 1);
    assert.deepEqual([...new Set(saved.body.playlist.items.map((item) => item.drive_folder_instance_id))], [retained.id]);
  } finally { await fixture.close(); }
});

test('Live do YouTube reaproveita o conversor do Tec Redes e mantém cadastro no Tech Player', async () => {
  const fixture = await setup();
  try {
    assert.equal((await fixture.api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) })).status, 200);
    const created = await fixture.api('/api/org/techplay/modules/youtube/lives', { method: 'POST', body: JSON.stringify({ youtubeUrl: 'https://www.youtube.com/watch?v=live-video-1' }) });
    assert.equal(created.status, 200);
    assert.equal(created.body.resource.resource_type, 'live');
    assert.equal(created.body.resource.name, 'Live de teste');
    assert.equal(created.body.resource.config.serverUrl, 'https://tecredes.test/neonews/t/live-token-1.m3u8');
    const listed = await fixture.api('/api/org/techplay/modules/youtube');
    assert.equal(listed.body.resources.length, 1);
    assert.equal(listed.body.resources[0].config.channel, 'Canal teste');
    const stopped = await fixture.api(`/api/org/techplay/modules/youtube/lives/${created.body.resource.id}/stop`, { method: 'POST', body: JSON.stringify({}) });
    assert.equal(stopped.status, 200);
    assert.equal(stopped.body.resource.config.status, 'stopped');
  } finally { await fixture.close(); }
});

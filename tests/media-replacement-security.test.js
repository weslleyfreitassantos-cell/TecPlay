const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-media-security-'));
process.env.MEDIA_DATA_DIR = path.join(scratch, 'media');
process.env.WHITE_LABEL_DATA_DIR = path.join(scratch, 'white-label');
process.env.STUDIO_BRANDING_DATA_DIR = path.join(scratch, 'studio');
process.env.ORGANIZATION_BRANDING_DATA_DIR = path.join(scratch, 'organizations');
process.env.DOTENV_CONFIG_PATH = path.join(scratch, 'absent.env');
const { createApp } = require('../src/server');

test('substituição de mídia rejeita HTML, atualiza playlists e preserva o arquivo em falha', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const png = await require('sharp')({ create: { width: 8, height: 8, channels: 3, background: '#123456' } }).png().toBuffer();
    const upload = new FormData(); upload.append('files', new Blob([png], { type: 'image/png' }), 'fixture.png');
    const created = await fetch(base + '/api/org/media', { method: 'POST', headers: { Cookie: cookie }, body: upload });
    assert.equal(created.status, 200);
    const asset = (await created.json()).assets[0];
    const replacement = new FormData(); replacement.append('file', new Blob(['<script>void 0</script>'], { type: 'text/html' }), 'fixture.html');
    const response = await fetch(base + `/api/org/media/${asset.id}/file`, { method: 'PUT', headers: { Cookie: cookie }, body: replacement });
    assert.equal(response.status, 400);
    const original = await fetch(base + `/api/org/media/${asset.id}/file`, { headers: { Cookie: cookie } });
    assert.match(original.headers.get('content-type'), /^image\/png/);
    assert.deepEqual(Buffer.from(await original.arrayBuffer()), png);
    const playlistResponse = await fetch(base + '/api/org/playlists', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Fixture', items: [{ mediaAssetId: asset.id, durationSeconds: 10 }] }) });
    const playlist = (await playlistResponse.json()).playlist;
    const validUpload = new FormData(); validUpload.append('file', new Blob([png], { type: 'image/png' }), 'updated.png');
    const success = await fetch(base + `/api/org/media/${asset.id}/file`, { method: 'PUT', headers: { Cookie: cookie }, body: validUpload });
    assert.equal(success.status, 200);
    const detail = await fetch(base + `/api/org/playlists/${playlist.id}`, { headers: { Cookie: cookie } });
    assert.ok((await detail.json()).playlist.version > playlist.version);
    // Uma falha de persistência não pode destruir o arquivo anterior.
    const { run } = require('../src/db');
    await run(runtime.db, "CREATE TRIGGER fail_media_replace BEFORE UPDATE OF storage_key ON media_assets BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
    const otherPng = await require('sharp')({ create: { width: 9, height: 9, channels: 3, background: '#654321' } }).png().toBuffer();
    const validReplacement = new FormData(); validReplacement.append('file', new Blob([otherPng], { type: 'image/png' }), 'other.png');
    const failed = await fetch(base + `/api/org/media/${asset.id}/file`, { method: 'PUT', headers: { Cookie: cookie }, body: validReplacement });
    assert.equal(failed.status, 500);
    const preserved = await fetch(base + `/api/org/media/${asset.id}/file`, { headers: { Cookie: cookie } });
    assert.deepEqual(Buffer.from(await preserved.arrayBuffer()), png);
    // Registros legados com MIME não permitido também não devem ser servidos como HTML.
    await require('../src/db').run(runtime.db, 'UPDATE media_assets SET mime_type=? WHERE id=?', ['text/html', asset.id]);
    const legacy = await fetch(base + `/api/org/media/${asset.id}/file`, { headers: { Cookie: cookie } });
    assert.match(legacy.headers.get('content-type'), /^application\/octet-stream/);
    assert.equal(legacy.headers.get('x-content-type-options'), 'nosniff');
  } finally { await new Promise(resolve => server.close(resolve)); await runtime.close(); }
});

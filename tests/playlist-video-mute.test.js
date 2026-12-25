const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const test = require('node:test');
const { createApp } = require('../src/server');

test('controle de mudo aparece apenas em vídeos e marca a playlist como alterada', () => {
  const library = fs.readFileSync('public/js/03-biblioteca.js', 'utf8');
  const editor = fs.readFileSync('public/js/05-editor-de-playlist.js', 'utf8');
  const player = fs.readFileSync('src/routes/07-painel-e-relatorios.js', 'utf8');
  assert.match(library, /if \(item\.media_type === 'VIDEO'\)/);
  assert.match(library, /muteButton\.dataset\.action = 'playlist-item-mute-toggle'/);
  assert.match(editor, /action === 'playlist-item-mute-toggle'[\s\S]*?markPlaylistDraftChanged\(\)/);
  assert.match(library, /muted: row\.dataset\.mediaMuted === '1' \? 1 : 0/);
  assert.match(player, /COALESCE\(pi\.muted,0\) AS item_muted/);
});

test('a playlist item mute setting persists through the standard playlist save', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const value = runtime.app.listen(0, '127.0.0.1', () => resolve(value)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (url, { method = 'GET', body, cookie } = {}) => {
    const form = body instanceof FormData;
    const response = await fetch(base + url, { method, headers: { ...(!form ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: form ? body : JSON.stringify(body) } : {}) });
    return { status: response.status, headers: response.headers, body: await response.json().catch(() => null) };
  };
  try {
    const login = await call('/api/auth/login', { method: 'POST', body: { email: 'admin@cocacola.local', password: 'TechPlay123!' } });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const form = new FormData();
    form.append('files', new Blob([Buffer.from('fake mp4 payload')], { type: 'video/mp4' }), 'item.mp4');
    const uploaded = await call('/api/org/media', { method: 'POST', cookie, body: form });
    const asset = (uploaded.body.assets || uploaded.body.media)[0];
    const created = await call('/api/org/playlists', { method: 'POST', cookie, body: { name: 'Vídeo sem áudio', items: [{ mediaAssetId: asset.id }] } });
    const playlist = created.body.playlist;
    const item = playlist.items[0];
    const saved = await call(`/api/org/playlists/${playlist.id}`, { method: 'PUT', cookie, body: { name: playlist.name, items: [{ playlistItemId: item.id, mediaAssetId: asset.id, durationSeconds: 10, muted: 1, volumePercent: 50 }] } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const detail = await call(`/api/org/playlists/${playlist.id}`, { cookie });
    assert.equal(detail.body.playlist.items[0].muted, 1);
    assert.equal(detail.body.playlist.items[0].volume_percent, 50);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await runtime.close();
  }
});

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { createApp } = require('../src/server');

test('importa vídeo MP4 por link direto, com salvaguardas', async () => {
  const calls = [];
  const mediaImportFetch = async (url) => {
    calls.push(url);
    if (url.includes('grande')) { const e = new Error('x'); e.code = 'RESPONSE_TOO_LARGE'; throw e; }
    if (url.includes('pagina')) return new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.includes('ausente')) return new Response('nope', { status: 404 });
    return new Response(Buffer.from('fake mp4 payload ' + url), { status: 200, headers: { 'content-type': 'video/mp4' } });
  };
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true, mediaImportFetch });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const post = async (url) => { const r = await fetch(`${base}/api/org/media/import-url`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ url }) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };

    const ok = await post('https://cdn.exemplo.com/campanha/promo%20verao.mp4');
    assert.equal(ok.status, 200);
    assert.equal(ok.body.assets[0].media_type, 'VIDEO');
    assert.match(ok.body.assets[0].original_filename, /promo.*verao\.mp4$/);

    assert.equal((await post('http://cdn.exemplo.com/a.mp4')).body.error?.code || (await post('http://cdn.exemplo.com/a.mp4')).body.code, 'INVALID_MEDIA_URL');
    for (const blocked of ['https://www.youtube.com/watch?v=abc', 'https://youtu.be/abc', 'https://vimeo.com/123']) assert.equal((await post(blocked)).status, 400);
    assert.equal((await post('https://cdn.exemplo.com/pagina')).status, 400);
    assert.equal((await post('https://cdn.exemplo.com/ausente.mp4')).status, 400);
    assert.equal((await post('https://cdn.exemplo.com/grande.mp4')).status, 413);
    assert.equal(calls.some((u) => /youtube|youtu\.be|vimeo/.test(u)), false, 'plataformas de vídeo nem são consultadas');
  } finally { await new Promise((r) => server.close(r)); runtime.db?.close?.(); }
});

test('playlist com arte e vídeo em áreas diferentes da diagramação', async () => {
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (url, method = 'GET', body) => {
    const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const upload = async (name, mime, bytes) => { const f = new FormData(); f.append('files', new Blob([bytes], { type: mime }), name); const r = await fetch(`${base}/api/org/media`, { method: 'POST', body: f, headers: { Cookie: cookie } }); return (await r.json()).assets[0]; };
  try {
    await call('/api/auth/login', 'POST', { email: 'admin@cocacola.local', password: 'TechPlay123!' });
    const art = await upload('arte.png', 'image/png', PNG);
    const video = await upload('video.mp4', 'video/mp4', Buffer.from('fake mp4 payload composto'));
    const created = await call('/api/org/playlists', 'POST', { name: 'Arte + vídeo', items: [{ mediaAssetId: art.id, durationSeconds: 15, zoneId: 'main' }, { mediaAssetId: video.id, durationSeconds: -1, zoneId: 'secondary' }] });
    assert.equal(created.status, 200);
    const frame = (await call('/api/org/techplay/modules/frame/resources', 'POST', { name: 'Lado a lado', resourceType: 'layout', config: { layoutKey: 'split' } })).body.resource;
    assert.equal((await call(`/api/org/techplay/modules/frame/resources/${frame.id}/attach-to-playlist`, 'POST', { playlistId: created.body.playlist.id })).status, 200);
    const detail = (await call(`/api/org/playlists/${created.body.playlist.id}`)).body.playlist;
    const byAsset = Object.fromEntries(detail.items.map((item) => [item.media_asset_id, item.zone_id]));
    assert.equal(byAsset[art.id], 'main');
    assert.equal(byAsset[video.id], 'secondary');
    assert.equal(detail.frame.config.layoutKey, 'split');
  } finally { await new Promise((r) => server.close(r)); runtime.db?.close?.(); }
});

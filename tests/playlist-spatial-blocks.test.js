const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');

test('adicionar bloco espacial preserva as colunas e a diagramação compartilhada', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  async function call(url, method = 'GET', body) {
    const response = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    return { status: response.status, body: await response.json() };
  }
  try {
    await call('/api/auth/login', 'POST', { email: 'admin@cocacola.local', password: 'TechPlay123!' });
    const frame = (await call('/api/org/techplay/modules/frame/resources', 'POST', { name: 'Colunas', config: { layoutKey: 'columns-3' } })).body.resource;
    const a = (await call('/api/org/playlists', 'POST', { name: 'A' })).body.playlist;
    const b = (await call('/api/org/playlists', 'POST', { name: 'B' })).body.playlist;
    for (const p of [a, b]) assert.equal((await call('/api/org/techplay/modules/frame/resources/' + frame.id + '/attach-to-playlist', 'POST', { playlistId: p.id })).status, 200);
    const result = await call('/api/org/playlists/' + a.id + '/blocks', 'POST', {});
    assert.equal(result.status, 200);
    const first = (await call('/api/org/playlists/' + a.id)).body.playlist.frame.config;
    const other = (await call('/api/org/playlists/' + b.id)).body.playlist.frame.config;
    assert.equal(first.zones.length, 4);
    assert.equal(first.sequenceMode, undefined);
    assert.equal(first.zones[0].id, 'left');
    assert.equal(first.zones[1].id, 'center');
    assert.equal(first.zones[2].id, 'right');
    assert.equal(first.zones[3].id, result.body.zoneId);
    assert.equal(other.layoutKey, 'columns-3');
    assert.equal(other.zones.length, 3);
  } finally { await new Promise((resolve) => server.close(resolve)); await runtime.close(); }
});

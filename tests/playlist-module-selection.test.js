const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { createApp } = require('../src/server');

test('module rows participate in playlist selection', () => {
  const source = fs.readFileSync('public/js/05-editor-de-playlist.js', 'utf8');
  const selector = source.slice(source.indexOf('function playlistSelectableRows'), source.indexOf('function syncPlaylistClearControl'));
  assert.match(selector, /\[data-playlist-module-resource\]/);
  const click = source.slice(source.indexOf("const row = event.target.closest?.('[data-playlist-items]"), source.indexOf("const rows = playlistSelectableRows(document)"));
  assert.match(click, /\[data-playlist-module-resource\]/);
});

test('removing a selected module association on save is scoped to its playlist', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const call = async (path, method = 'GET', body) => {
    const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    return { status: res.status, body: await res.json() };
  };
  try {
    await call('/api/auth/login', 'POST', { email: 'admin@cocacola.local', password: 'TechPlay123!' });
    const a = (await call('/api/org/playlists', 'POST', { name: 'A' })).body.playlist;
    const b = (await call('/api/org/playlists', 'POST', { name: 'B' })).body.playlist;
    const clock = (await call('/api/org/techplay/modules/clock/resources', 'POST', { name: 'Clock', resourceType: 'timezone', identifier: 'America/Sao_Paulo', config: { timezone: 'America/Sao_Paulo' } })).body.resource;
    for (const p of [a, b]) assert.equal((await call('/api/org/techplay/modules/clock/resources/' + clock.id + '/attach-to-playlist', 'POST', { playlistId: p.id })).status, 200);
    const detail = async p => (await call('/api/org/playlists/' + p.id)).body.playlist;
    const idA = (await detail(a)).module_resources.find(r => r.resource_id === clock.id).id;
    assert.equal((await call('/api/org/playlists/' + b.id, 'PUT', { removedModuleItemIds: [idA] })).status, 400);
    assert.equal((await call('/api/org/playlists/' + a.id, 'PUT', { removedModuleItemIds: [idA] })).status, 200);
    assert.equal((await detail(a)).module_resources.length, 0);
    assert.equal((await detail(b)).module_resources.length, 1);
  } finally { await new Promise(resolve => server.close(resolve)); await runtime.close(); }
});

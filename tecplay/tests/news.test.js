const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { createApp } = require('../src/server');

async function createFixture() {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const jar = {};
  const api = async (url, options = {}) => {
    const response = await fetch(base + url, { ...options, headers: { 'Content-Type': 'application/json', ...(jar.cookie ? { Cookie: jar.cookie } : {}), ...(options.headers || {}) } });
    const cookie = response.headers.get('set-cookie');
    if (cookie) jar.cookie = cookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  return { runtime, api, close: () => new Promise((resolve) => server.close(async () => { await runtime.close(); resolve(); })) };
}

test('cliente cadastra fonte RSS, cria notícia renderizada e adiciona à playlist', async () => {
  const fixture = await createFixture();
  try {
    let result = await fixture.api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    assert.equal(result.status, 200);
    result = await fixture.api('/api/org/external-content/folders', { method: 'POST', body: JSON.stringify({ name: 'RSS' }) });
    assert.equal(result.status, 200);
    const folderId = result.body.folder.id;
    result = await fixture.api('/api/org/external-content/sources', { method: 'POST', body: JSON.stringify({ name: 'G1', url: 'https://g1.globo.com/rss/g1/', folderId }) });
    assert.equal(result.status, 200);
    const sourceId = result.body.source.id;
    result = await fixture.api('/api/org/news', { method: 'POST', body: JSON.stringify({ sourceId, durationSeconds: 20, accentColor: '#70B300' }) });
    assert.equal(result.status, 200);
    assert.ok(result.body.news.title);
    assert.notEqual(result.body.news.title, 'Notícia do canal');
    assert.equal(result.body.news.subtitle, '');
    assert.equal(result.body.news.duration_seconds, 20);
    assert.match(result.body.news.preview_url, /^\/api\/org\/media\/.+\/file$/);
    result = await fixture.api('/api/org/playlists', { method: 'POST', body: JSON.stringify({ name: 'Playlist de notícias' }) });
    assert.equal(result.status, 200);
    const playlistId = result.body.playlist.id;
    result = await fixture.api('/api/org/news/' + result.body.playlist.id + '/add-to-playlist', { method: 'POST', body: JSON.stringify({ playlistId }) });
    assert.equal(result.status, 404);
    const news = (await fixture.api('/api/org/news')).body.news[0];
    result = await fixture.api('/api/org/news/' + news.id + '/add-to-playlist', { method: 'POST', body: JSON.stringify({ playlistId }) });
    assert.equal(result.status, 200);
    result = await fixture.api('/api/org/playlists/' + playlistId);
    assert.equal(result.status, 200);
    assert.equal(result.body.playlist.items.length, 1);
    assert.equal(result.body.playlist.items[0].duration_seconds, 20);
    assert.equal(result.body.playlist.items[0].media_type, 'IMAGE');
  } finally {
    await fixture.close();
  }
});

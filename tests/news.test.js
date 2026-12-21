const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const test = require('node:test');
const { createApp } = require('../src/server');
const { run } = require('../src/db');

async function createFixture(options = {}) {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true, ...options });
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

async function createFeedFixture() {
  const server = http.createServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/rss+xml' });
    response.end(`<?xml version="1.0"?><rss><channel><title>Canal de teste</title><item><title>Primeira matéria</title><link>https://example.com/primeira</link><guid>https://example.com/primeira</guid></item><item><title>Segunda matéria</title><link>https://example.com/segunda</link><guid>https://example.com/segunda</guid></item></channel></rss>`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: 'http://127.0.0.1:' + server.address().port + '/feed.xml', close: () => new Promise((resolve) => server.close(resolve)) };
}

test('cliente cadastra fonte RSS, cria notícia renderizada e adiciona à playlist', async () => {
  const feed = await createFeedFixture();
  const fixture = await createFixture({ externalFetch: globalThis.fetch });
  try {
    let result = await fixture.api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    assert.equal(result.status, 200);
    result = await fixture.api('/api/org/external-content/folders', { method: 'POST', body: JSON.stringify({ name: 'RSS' }) });
    assert.equal(result.status, 200);
    const folderId = result.body.folder.id;
    result = await fixture.api('/api/org/external-content/sources', { method: 'POST', body: JSON.stringify({ name: 'G1', url: feed.url, folderId }) });
    assert.equal(result.status, 200);
    const sourceId = result.body.source.id;
    result = await fixture.api('/api/org/external-content/sources/' + sourceId + '/preview?firstOnly=1');
    assert.equal(result.status, 200);
    assert.match(result.body.content.qrCodeDataUrl, /^data:image\/png;base64,/);
    result = await fixture.api('/api/org/news', { method: 'POST', body: JSON.stringify({ name: 'Notícia G1 Teste', sourceId, durationSeconds: 20, fontSize: 50, logoSize: 56, qrSize: 176, accentColor: '#70B300', titleColor: '#FFFFFF', sourceColor: '#FFD700' }) });
    assert.equal(result.status, 200);
    assert.equal(result.body.news.name, 'Notícia G1 Teste');
    assert.ok(result.body.news.title);
    assert.notEqual(result.body.news.title, 'Notícia do canal');
    assert.equal(result.body.news.subtitle, '');
    assert.equal(result.body.news.duration_seconds, 20);
    assert.equal(result.body.news.font_size, 50);
    assert.equal(result.body.news.logo_size, 56);
    assert.equal(result.body.news.qr_size, 176);
    assert.equal(result.body.news.title_color, '#FFFFFF');
    assert.equal(result.body.news.source_color, '#FFD700');
    assert.equal(result.body.news.logo_asset_id, '');
    assert.match(result.body.news.preview_url, /^\/api\/org\/media\/.+\/file\?v=.+$/);
    result = await fixture.api('/api/org/news?search=Notícia%20G1');
    assert.equal(result.status, 200);
    assert.equal(result.body.news.length, 1);
    assert.equal(result.body.news[0].name, 'Notícia G1 Teste');
    const newsId = result.body.news[0].id;
    result = await fixture.api('/api/org/external-content/sources', { method: 'POST', body: JSON.stringify({ name: 'Canal alternativo', url: feed.url, folderId }) });
    assert.equal(result.status, 200);
    const alternateSourceId = result.body.source.id;
    result = await fixture.api('/api/org/news/' + newsId, { method: 'PUT', body: JSON.stringify({ name: 'Notícia G1 Teste', sourceId: alternateSourceId, durationSeconds: 20, fontSize: 50, logoSize: 56, qrSize: 176, accentColor: '#70B300' }) });
    assert.equal(result.status, 200);
    assert.equal(result.body.news.source_id, alternateSourceId);
    assert.equal(result.body.news.source_name, 'Canal alternativo');
    assert.match(result.body.news.preview_url, /^\/api\/org\/media\/.+\/file\?v=.+$/);
    const legacyAssetId = result.body.news.rendered_asset_id;
    await run(fixture.runtime.db, 'DELETE FROM media_assets WHERE id=?', [legacyAssetId]);
    await run(fixture.runtime.db, 'UPDATE news_items SET rendered_asset_id=NULL WHERE id=?', [newsId]);
    result = await fixture.api('/api/org/news?summary=1');
    assert.equal(result.status, 200);
    assert.match(result.body.news[0].preview_url, /^\/api\/org\/media\/.+\/file\?v=.+$/);
    assert.ok(result.body.news[0].rendered_asset_id);
    const news = result.body.news[0];
    result = await fixture.api('/api/org/playlists', { method: 'POST', body: JSON.stringify({ name: 'Playlist de notícias' }) });
    assert.equal(result.status, 200);
    const playlistId = result.body.playlist.id;
    result = await fixture.api('/api/org/news/' + result.body.playlist.id + '/add-to-playlist', { method: 'POST', body: JSON.stringify({ playlistId }) });
    assert.equal(result.status, 404);
    result = await fixture.api('/api/org/news/' + news.id + '/add-to-playlist', { method: 'POST', body: JSON.stringify({ playlistId }) });
    assert.equal(result.status, 200);
    result = await fixture.api('/api/org/playlists/' + playlistId);
    assert.equal(result.status, 200);
    assert.equal(result.body.playlist.items.length, 1);
    assert.equal(result.body.playlist.items[0].duration_seconds, 20);
    assert.equal(result.body.playlist.items[0].media_type, 'IMAGE');
    result = await fixture.api('/api/org/news/' + news.id, { method: 'DELETE' });
    assert.equal(result.status, 200);
    assert.equal(result.body.removedFromPlaylists, 1);
    result = await fixture.api('/api/org/playlists/' + playlistId);
    assert.equal(result.status, 200);
    assert.equal(result.body.playlist.items.length, 0);
  } finally {
    await fixture.close();
    await feed.close();
  }
});

test('verificação externa explícita do RSS G1 (opt-in)', { skip: !process.env.RUN_EXTERNAL_RSS }, async () => {
  const response = await fetch('https://g1.globo.com/rss/g1/', { headers: { Accept: 'application/rss+xml' } });
  assert.equal(response.ok, true);
  assert.match(response.headers.get('content-type') || '', /xml|rss/i);
  assert.match(await response.text(), /<rss[ >]/i);
});

test('pré-visualização RSS gera um QR Code para cada matéria exibida', async () => {
  // O feed de teste roda em 127.0.0.1, bloqueado por padrao; aqui o fetch comum e injetado.
  const fixture = await createFixture({ externalFetch: globalThis.fetch });
  const feed = await createFeedFixture();
  try {
    let result = await fixture.api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    assert.equal(result.status, 200);
    result = await fixture.api('/api/org/external-content/folders', { method: 'POST', body: JSON.stringify({ name: 'RSS QR' }) });
    assert.equal(result.status, 200);
    result = await fixture.api('/api/org/external-content/sources', { method: 'POST', body: JSON.stringify({ name: 'Canal QR', url: feed.url, folderId: result.body.folder.id }) });
    assert.equal(result.status, 200);
    result = await fixture.api('/api/org/external-content/sources/' + result.body.source.id + '/preview?rotate=1');
    assert.equal(result.status, 200);
    const items = result.body.content.items;
    assert.equal(items.length, 2);
    assert.deepEqual(items.map((item) => item.articleUrl), ['https://example.com/primeira', 'https://example.com/segunda']);
    assert.match(items[0].qrCodeDataUrl, /^data:image\/png;base64,/);
    assert.match(items[1].qrCodeDataUrl, /^data:image\/png;base64,/);
    assert.notEqual(items[0].qrCodeDataUrl, items[1].qrCodeDataUrl);
  } finally {
    await fixture.close();
    await feed.close();
  }
});

test('fonte RSS apontando para a rede interna não é buscada', async () => {
  const fixture = await createFixture();
  let hits = 0;
  const internal = http.createServer((request, response) => { hits += 1; response.end('<rss><channel><item><title>segredo</title></item></channel></rss>'); });
  await new Promise((resolve) => internal.listen(0, '127.0.0.1', resolve));
  try {
    await fixture.api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    let result = await fixture.api('/api/org/external-content/folders', { method: 'POST', body: JSON.stringify({ name: 'Interno' }) });
    result = await fixture.api('/api/org/external-content/sources', { method: 'POST', body: JSON.stringify({ name: 'Interno', url: 'http://127.0.0.1:' + internal.address().port + '/', folderId: result.body.folder.id }) });
    assert.equal(result.status, 200);
    result = await fixture.api('/api/org/external-content/sources/' + result.body.source.id + '/preview');
    assert.equal(hits, 0);
    assert.doesNotMatch(JSON.stringify(result.body), /segredo/);
  } finally {
    await fixture.close();
    await new Promise((resolve) => internal.close(resolve));
  }
});

test('Super Admin gerencia fontes e consulta notícias somente na empresa indicada', async () => {
  const fixture = await createFixture();
  try {
    const login = await fixture.api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' }) });
    assert.equal(login.status, 200);
    const { get } = require('../src/db');
    const customer = await get(fixture.runtime.db, "SELECT id FROM customers WHERE slug='coca-cola'");
    const base = '/api/organizations/customer-' + customer.id;
    const created = await fixture.api(base + '/external-content/sources', { method: 'POST', body: JSON.stringify({ name: 'Fonte exclusiva', url: 'https://g1.globo.com/rss/g1/' }) });
    assert.equal(created.status, 200);
    const sources = await fixture.api(base + '/external-content');
    assert.ok(sources.body.sources.some(source => source.id === created.body.source.id));
    assert.equal((await fixture.api(base + '/news?summary=1')).status, 200);
    assert.equal((await fixture.api('/api/organizations/missing/external-content')).status, 404);
    await fixture.api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    assert.equal((await fixture.api(base + '/external-content')).status, 403);
  } finally { await fixture.close(); }
});

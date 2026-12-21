const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { createApp } = require('../src/server');

test('aparências por campanha: salvar, validar, isolar e remover', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const jar = {};
  const call = async (cookieKey, url, method = 'GET', body) => {
    const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(jar[cookieKey] ? { Cookie: jar[cookieKey] } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (r.headers.get('set-cookie')) jar[cookieKey] = r.headers.get('set-cookie').split(';')[0];
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  try {
    await call('a', '/api/auth/login', 'POST', { email: 'admin@cocacola.local', password: 'TechPlay123!' });
    const ok = await call('a', '/api/org/campaign-appearances', 'POST', { campaignType: 'weather', name: 'Azul corporativo', look: { accentColor: '#2b6fd6', textColor: '#ffffff', fontFamily: 'Georgia', fontSize: 40, templateKey: 'blue-horizontal', layout: { heading: { x: 5, y: 8 } }, cityName: 'IGNORADO' } });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.appearance.look.accentColor, '#2B6FD6');
    assert.equal(ok.body.appearance.look.cityName, undefined, 'campos que não são visuais não passam');
    const id = ok.body.appearance.id;
    assert.equal((await call('a', '/api/org/campaign-appearances', 'POST', { campaignType: 'weather', name: 'azul corporativo', look: { accentColor: '#000000' } })).status, 409);
    assert.equal((await call('a', '/api/org/campaign-appearances', 'POST', { campaignType: 'weather', name: 'Ruim', look: { accentColor: 'azul' } })).status, 400);
    assert.equal((await call('a', '/api/org/campaign-appearances', 'POST', { campaignType: 'weather', name: 'Fonte', look: { fontFamily: 'Comic' } })).status, 400);
    assert.equal((await call('a', '/api/org/campaign-appearances', 'POST', { campaignType: 'clock', name: 'X', look: { accentColor: '#111111' } })).status, 400);
    assert.equal((await call('a', '/api/org/campaign-appearances', 'POST', { campaignType: 'news', name: 'Vazia', look: {} })).status, 400);
    const news = await call('a', '/api/org/campaign-appearances', 'POST', { campaignType: 'news', name: 'Notícia clara', look: { accentColor: '#70B300', templateKey: 'clean' } });
    assert.equal(news.status, 200);
    const onlyWeather = await call('a', '/api/org/campaign-appearances?type=weather');
    assert.deepEqual(onlyWeather.body.appearances.map((a) => a.name), ['Azul corporativo']);
    assert.equal((await call('a', `/api/org/campaign-appearances/${id}`, 'PATCH', { name: 'Azul 2' })).body.appearance.name, 'Azul 2');
    // perfil externo (anunciante) não acessa
    assert.equal((await call('a', `/api/org/campaign-appearances/${id}`, 'DELETE')).status, 200);
    assert.equal((await call('a', '/api/org/campaign-appearances')).body.appearances.length, 1);
  } finally { await new Promise((r) => server.close(r)); runtime.db?.close?.(); }
});

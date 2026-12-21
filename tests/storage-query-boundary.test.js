const test = require('node:test'), assert = require('node:assert/strict');
const path = require('node:path'), crypto = require('node:crypto');
const { MEDIA_ROOT, mediaStoragePath } = require('../src/shared/media-files');
const { createApp } = require('../src/server');

test('chaves de mídia não escapam da raiz de armazenamento', () => {
  assert.ok(mediaStoragePath('tenant/file.png'));
  for (const key of ['../outside.png', '..' + path.sep + 'media-other' + path.sep + 'x',
    path.resolve(MEDIA_ROOT, '..', 'outside.png'), MEDIA_ROOT])
    assert.equal(mediaStoragePath(key), null);
});

test('busca de notícias trata expressão SQL como dado e mantém o banco utilizável', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    const login = await fetch(base + '/api/auth/login', { method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ email:'admin@cocacola.local', password:'TechPlay123!' }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const query = new URLSearchParams({ search: "%' OR 1=1 --" });
    const result = await fetch(base + '/api/org/news?' + query, { headers:{Cookie:cookie} });
    assert.equal(result.status, 200);
    const normal = await fetch(base + '/api/studio/summary', { headers:{Cookie:cookie} });
    assert.equal(normal.status, 200);
  } finally { await new Promise(resolve => server.close(resolve)); await runtime.close(); }
});
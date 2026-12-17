const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');

test('envio de vídeo em partes valida tamanho, aceita repetição e salva na biblioteca', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const call = async (url, method, body, type = 'application/json') => {
    const response = await fetch(origin + url, { method, headers: { 'Content-Type': type, ...(cookie ? { Cookie: cookie } : {}) }, body });
    if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    return { status: response.status, body: await response.json() };
  };
  try {
    assert.equal((await call('/api/auth/login', 'POST', JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }))).status, 200);
    const base = '/api/org/media/uploads';
    const cancelled = await call(base, 'POST', JSON.stringify({ name: 'cancelado.mp4', mimeType: 'video/mp4', size: 10 }));
    const cancelledUrl = base + '/' + cancelled.body.uploadId;
    assert.equal((await call(cancelledUrl + '/parts/0', 'PUT', Buffer.alloc(10), 'application/octet-stream')).status, 200);
    assert.equal((await call(cancelledUrl, 'DELETE')).body.cancelled, true);
    assert.equal((await call(cancelledUrl + '/complete', 'POST', '{}')).status, 404);
    const data = Buffer.alloc(4 * 1024 * 1024 + 17, 7);
    const init = await call(base, 'POST', JSON.stringify({ name: 'video.mp4', mimeType: 'video/mp4', size: data.length }));
    assert.equal(init.status, 200);
    const url = base + '/' + init.body.uploadId;
    assert.equal((await call(url + '/complete', 'POST', '{}')).status, 400);
    assert.equal((await call(url + '/parts/0', 'PUT', data.subarray(0, 12), 'application/octet-stream')).status, 400);
    const first = data.subarray(0, init.body.chunkSize);
    assert.equal((await call(url + '/parts/0', 'PUT', first, 'application/octet-stream')).status, 200);
    assert.equal((await call(url + '/parts/0', 'PUT', first, 'application/octet-stream')).status, 200);
    assert.equal((await call(url + '/parts/1', 'PUT', data.subarray(init.body.chunkSize), 'application/octet-stream')).status, 200);
    const complete = await call(url + '/complete', 'POST', '{}');
    assert.equal(complete.status, 200, JSON.stringify(complete.body));
    assert.equal(complete.body.assets[0].size_bytes, data.length);
    assert.equal(complete.body.assets[0].sha256, crypto.createHash('sha256').update(data).digest('hex'));
  } finally {
    await new Promise(resolve => server.close(resolve));
    await runtime.close();
  }
});

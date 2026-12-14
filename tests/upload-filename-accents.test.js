const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { createApp } = require('../src/server');

const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

test('nome de arquivo com acento é gravado como foi enviado', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    for (const name of ['Horários da Promoção de Verão.png']) {
      const form = new FormData();
      form.append('files', new Blob([PNG_1X1], { type: 'image/png' }), name);
      const response = await fetch(`${base}/api/org/media`, { method: 'POST', body: form, headers: { Cookie: cookie } });
      const body = await response.json();
      assert.equal(response.status, 200, JSON.stringify(body));
      const names = (body.assets || body.media || []).map((asset) => asset.original_filename);
      assert.ok(names.includes(name), JSON.stringify(names));
      assert.ok(!names.some((saved) => /Ã/.test(saved)), JSON.stringify(names));
    }
  } finally { await new Promise((resolve) => server.close(resolve)); await runtime.close(); }
});

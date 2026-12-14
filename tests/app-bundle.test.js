const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createApp } = require('../src/server');
const { appBundle, APP_PARTS_DIR } = require('../src/app-bundle');

test('o painel é servido como um arquivo só, juntando as partes de public/js na ordem do nome', async () => {
  const parts = fs.readdirSync(APP_PARTS_DIR).filter((name) => name.endsWith('.js')).sort();
  assert.ok(parts.length >= 5, 'o painel está dividido em partes');
  const expected = parts.map((name) => fs.readFileSync(path.join(APP_PARTS_DIR, name), 'utf8')).join('');
  assert.equal(appBundle().code, expected);
  assert.doesNotThrow(() => new vm.Script(expected), 'a junção é JavaScript válido');
  for (const name of parts) assert.doesNotThrow(() => new vm.Script(fs.readFileSync(path.join(APP_PARTS_DIR, name), 'utf8')), `${name} termina numa instrução completa`);

  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/app.js?v=teste`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /javascript/);
    assert.equal(await response.text(), expected);
    const again = await fetch(`http://127.0.0.1:${server.address().port}/app.js`, { headers: { 'If-None-Match': response.headers.get('etag') } });
    assert.equal(again.status, 304, 'o navegador reaproveita a cópia que já tem');
  } finally { await new Promise((resolve) => server.close(resolve)); await runtime.close(); }
});

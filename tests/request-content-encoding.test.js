'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const zlib = require('node:zlib');
const { createApp } = require('../src/server');
const { get } = require('../src/db');

let runtime, server, base, token;
test.before(async () => {
  runtime = await createApp({ dbPath: ':memory:', sessionSecret: 'encoding-regression-fixture', seed: true });
  server = await new Promise(resolve => {
    const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  base = `http://127.0.0.1:${server.address().port}`;
  const org = await get(runtime.db, "SELECT id FROM organizations WHERE type='CUSTOMER' LIMIT 1");
  const login = await fetch(base + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' })
  });
  assert.equal(login.status, 200);
  const issued = await fetch(base + `/api/remote/organizations/${org.id}/agent-token`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: login.headers.get('set-cookie').split(';')[0] }, body: '{}'
  });
  assert.equal(issued.status, 200);
  token = (await issued.json()).token;
});
test.after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (runtime) await runtime.close();
});

const paths = [
  ['/api/auth/login', 'application/json', '{}', 401],
  ['/api/studio/branding/login-texts', 'application/json', '{}', 401],
  ['/api/admin/studio-branding/login-texts', 'application/json', '{}', 401],
  ['/api/mcp', 'application/json', '{"jsonrpc":"2.0","id":1,"method":"tools/list"}', 200],
  ['/api/auth/company-handoff/consume', 'application/x-www-form-urlencoded', 'code=invalid', 403]
];
for (const [path, type, payload, plainStatus] of paths) {
  test(`rejects encoded bodies before decoding at ${path}`, async () => {
    const method = path.includes('branding/login-texts') || path.includes('studio-branding/login-texts') ? 'PUT' : 'POST';
    const headers = { 'Content-Type': type, ...(path === '/api/mcp' ? { Authorization: `Bearer ${token}` } : {}) };
    for (const [encoding, compress] of [['gzip', zlib.gzipSync], ['deflate', zlib.deflateSync], ['br', zlib.brotliCompressSync]]) {
      const response = await fetch(base + path, { method, headers: { ...headers, 'Content-Encoding': encoding }, body: compress(Buffer.from(payload)) });
      assert.equal(response.status, 415, encoding);
      assert.equal((await response.json()).code, 'UNSUPPORTED_CONTENT_ENCODING');
      assert.equal((await fetch(base + '/health')).status, 200);
    }
    const plain = await fetch(base + path, { method, headers, body: payload });
    assert.equal(plain.status, plainStatus);
  });
}

test('MCP authentication still runs before the large body parser', async () => {
  const response = await fetch(base + '/api/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' }, body: zlib.gzipSync(Buffer.from('{}')) });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, 'AGENT_AUTH_REQUIRED');
});

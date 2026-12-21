const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
process.env.DOTENV_CONFIG_PATH = require('node:path').join(require('node:os').tmpdir(), crypto.randomUUID() + '.env');
const { createApp } = require('../src/server');
const { normalizeDomainHostname, platformCnameTarget } = require('../src/shared/domains');

test('verificação HTTPS não consulta destino interno mesmo após DNS aparentemente válido', async () => {
  const originalFetch = globalThis.fetch;
  let internalRequests = 0;
  globalThis.fetch = (url, options) => {
    if (String(url).startsWith('https://127.0.0.1/')) {
      internalRequests++;
      return Promise.resolve(Response.json({ app: 'Tech Play', status: 'ok' }));
    }
    return originalFetch(url, options);
  };
  let runtime, server;
  try {
    runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true,
      cnameResolver: async () => [platformCnameTarget()] });
    server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const login = await originalFetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const headers = { Cookie: cookie, 'Content-Type': 'application/json' };
    assert.equal(normalizeDomainHostname('127.0.0.1'), '127.0.0.1');
    const save = await originalFetch(base + '/api/studio/domain', { method: 'PUT', headers, body: JSON.stringify({ hostname: '127.0.0.1', domain_type: 'ROOT' }) });
    assert.equal(save.status, 200);
    const verify = await originalFetch(base + '/api/studio/domain/verify', { method: 'POST', headers });
    assert.equal(verify.status, 200);
    assert.equal((await verify.json()).domain.status, 'PENDING');
    assert.equal(internalRequests, 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (server) await new Promise(resolve => server.close(resolve));
    await runtime?.close();
  }
});

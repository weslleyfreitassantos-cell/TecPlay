const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');

test('recuperação expirada e reutilizada é recusada e invalida sessões anteriores', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => {
    const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  const hash = value => crypto.createHash('sha256').update(value).digest('hex');
  const post = (url, body) => fetch(base + url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  try {
    const user = await get(runtime.db, 'SELECT id FROM users WHERE email=?', ['admin@cocacola.local']);
    const login = await post('/api/auth/login', { email: 'admin@cocacola.local', password: 'TechPlay123!' });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const now = new Date().toISOString();
    const expired = crypto.randomBytes(32).toString('base64url');
    await run(runtime.db, 'INSERT INTO password_reset_tokens(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)',
      [hash(expired), user.id, now, new Date(Date.now() - 60000).toISOString()]);
    const complete = token => post('/api/auth/password-reset/complete', {
      token, password: 'FixtureNewPassword123!', passwordConfirm: 'FixtureNewPassword123!'
    });
    assert.equal((await complete(expired)).status, 400);
    const token = crypto.randomBytes(32).toString('base64url');
    await run(runtime.db, 'INSERT INTO password_reset_tokens(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)',
      [hash(token), user.id, now, new Date(Date.now() + 60000).toISOString()]);
    const attempts = await Promise.all([complete(token), complete(token)]);
    assert.deepEqual(attempts.map(r => r.status).sort(), [200, 400]);
    assert.equal((await complete(token)).status, 400);
    const previous = await fetch(base + '/api/auth/me', { headers: { Cookie: cookie } });
    assert.equal((await previous.json()).user, null);
    const protectedResponse = await fetch(base + '/api/studio/summary', { headers: { Cookie: cookie } });
    assert.equal(protectedResponse.status, 401);
    assert.equal((await post('/api/auth/login', { email: 'admin@cocacola.local', password: 'FixtureNewPassword123!' })).status, 200);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await runtime.close();
  }
});
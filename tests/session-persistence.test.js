const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createApp } = require('../src/server');

async function startRuntime(root, seed) {
  const runtime = await createApp({
    dbPath: path.join(root, 'techplay.db'),
    sessionSecret: 'session-persistence-regression-test',
    sessionStorePath: path.join(root, 'sessions', 'sessions.sqlite'),
    persistSessions: true,
    seed
  });
  const server = await new Promise((resolve) => {
    const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  return {
    runtime,
    server,
    base: `http://127.0.0.1:${server.address().port}`,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await runtime.close();
    }
  };
}

test('login session survives a local server restart', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tecplay-session-persistence-'));
  let first;
  let second;
  try {
    first = await startRuntime(root, true);
    const login = await fetch(`${first.base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' })
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    await first.close();
    first = null;

    second = await startRuntime(root, false);
    const response = await fetch(`${second.base}/api/auth/me`, { headers: { Cookie: cookie } });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.user?.email, 'admin@cocacola.local');
  } finally {
    if (first) await first.close();
    if (second) await second.close();
    await fs.rm(root, { recursive: true, force: true });
  }
});

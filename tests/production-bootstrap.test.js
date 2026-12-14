const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const { createApp } = require('../src/server');
const { all, openDatabase, closeDatabase } = require('../src/db');

const script = path.join(__dirname, '..', 'scripts', 'create-admin.js');
const run = (dbPath, env) => spawnSync(process.execPath, [script], { encoding: 'utf8', env: { ...process.env, DATABASE_PATH: dbPath, DOTENV_CONFIG_PATH: path.join(os.tmpdir(), 'sem-arquivo'), ADMIN_EMAIL: '', ADMIN_PASSWORD: '', ...env } });

test('em produção o servidor não sobe sem segredo de sessão próprio', async () => {
  const previous = { env: process.env.NODE_ENV, secret: process.env.TECHPLAY_SESSION_SECRET };
  process.env.NODE_ENV = 'production';
  try {
    for (const secret of [undefined, 'local-development-secret-change-me', 'curto']) {
      if (secret === undefined) delete process.env.TECHPLAY_SESSION_SECRET; else process.env.TECHPLAY_SESSION_SECRET = secret;
      await assert.rejects(createApp({ dbPath: ':memory:' }), /TECHPLAY_SESSION_SECRET/);
    }
  } finally {
    if (previous.env === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous.env;
    if (previous.secret === undefined) delete process.env.TECHPLAY_SESSION_SECRET; else process.env.TECHPLAY_SESSION_SECRET = previous.secret;
  }
});

test('create-admin cria o primeiro Super Admin numa instalação vazia, sem contas de demonstração', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-admin-'));
  const dbPath = path.join(dir, 'app.db');
  try {
    assert.notEqual(run(dbPath, {}).status, 0, 'sem e-mail e senha falha');
    assert.notEqual(run(dbPath, { ADMIN_EMAIL: 'dono@empresa.com', ADMIN_PASSWORD: 'curta' }).status, 0);
    const created = run(dbPath, { ADMIN_EMAIL: 'Dono@Empresa.com', ADMIN_PASSWORD: 'senha-bem-longa-123' });
    assert.equal(created.status, 0, created.stderr);
    assert.doesNotMatch(created.stdout + created.stderr, /senha-bem-longa-123/, 'a senha não vai para o log');
    assert.notEqual(run(dbPath, { ADMIN_EMAIL: 'dono@empresa.com', ADMIN_PASSWORD: 'outra-senha-longa-456' }).status, 0, 'não troca a senha de quem já existe');
    const db = await openDatabase(dbPath);
    assert.deepEqual((await all(db, 'SELECT email,role FROM users')).map((u) => [u.email, u.role]), [['dono@empresa.com', 'SUPER_ADMIN']]);
    await closeDatabase(db);
    const runtime = await createApp({ dbPath, sessionSecret: 'x'.repeat(40) });
    const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
    const login = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'dono@empresa.com', password: 'senha-bem-longa-123' }) });
    await new Promise((resolve) => server.close(resolve)); await runtime.close();
    assert.equal(login.status, 200);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

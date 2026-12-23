const assert = require('node:assert/strict');
const test = require('node:test');
const { createApp } = require('../src/server');

async function withApp(fn) {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: 'test-secret', seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, { method = 'GET', body, cookie } = {}) => {
    const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, headers: response.headers, body: await response.json().catch(() => null) };
  };
  const login = async (email, password) => {
    const response = await call('/api/auth/login', { method: 'POST', body: { email, password } });
    return { status: response.status, cookie: (response.headers.get('set-cookie') || '').split(';')[0] };
  };
  const admin = () => login('admin@cocacola.local', 'TechPlay123!').then((result) => result.cookie);
  try { await fn({ call, login, admin }); } finally { await new Promise((resolve) => server.close(resolve)); await runtime.close(); }
}
const tokenOf = (path) => path.split('#access=')[1];

test('login aceita nome único e mantém a validação da senha', () => withApp(async ({ login }) => {
  assert.equal((await login('Super Admin', 'TechPlay123!')).status, 200);
  assert.equal((await login('Super Admin', 'senha-incorreta')).status, 401);
}));

test('convite: usuario criado sem senha define a propria pelo link, uma unica vez', () => withApp(async ({ call, login, admin }) => {
  const cookie = await admin();
  const created = await call('/api/org/users', { method: 'POST', cookie, body: { name: 'Nova', email: 'nova@cliente.local', role: 'EDITOR' } });
  assert.equal(created.status, 200);
  assert.match(created.body.accessPath, /^\/#access=.{32,}/);
  const token = tokenOf(created.body.accessPath);
  assert.equal((await call('/api/auth/set-password', { method: 'POST', body: { token, password: 'curta' } })).status, 400);
  assert.equal((await call('/api/auth/set-password', { method: 'POST', body: { token, password: 'senha-nova-123' } })).status, 200);
  assert.equal((await login('nova@cliente.local', 'senha-nova-123')).status, 200);
  assert.equal((await call('/api/auth/set-password', { method: 'POST', body: { token, password: 'outra-senha-123' } })).status, 400);
}));

test('redefinicao: administrador gera link e o anterior deixa de valer', () => withApp(async ({ call, login, admin }) => {
  const cookie = await admin();
  const created = await call('/api/org/users', { method: 'POST', cookie, body: { name: 'Nova', email: 'nova@cliente.local', password: 'senha-antiga-1', role: 'EDITOR' } });
  assert.equal(created.body.accessPath, undefined);
  const userId = created.body.user.id;
  const first = await call(`/api/org/users/${userId}/access-link`, { method: 'POST', cookie });
  const second = await call(`/api/org/users/${userId}/access-link`, { method: 'POST', cookie });
  assert.equal(second.status, 200);
  assert.equal((await call('/api/auth/set-password', { method: 'POST', body: { token: tokenOf(first.body.accessPath), password: 'senha-nova-123' } })).status, 400);
  assert.equal((await call('/api/auth/set-password', { method: 'POST', body: { token: tokenOf(second.body.accessPath), password: 'senha-nova-123' } })).status, 200);
  assert.equal((await login('nova@cliente.local', 'senha-antiga-1')).status, 401);
}));

test('link de acesso exige sessao de administrador e usuario da mesma empresa', () => withApp(async ({ call, login, admin }) => {
  assert.equal((await call('/api/org/users/qualquer/access-link', { method: 'POST' })).status, 401);
  const cookie = await admin();
  assert.equal((await call('/api/org/users/qualquer/access-link', { method: 'POST', cookie })).status, 404);
  await call('/api/org/users', { method: 'POST', cookie, body: { name: 'Ed', email: 'ed@cliente.local', password: 'senha-antiga-1', role: 'EDITOR' } });
  const editor = await login('ed@cliente.local', 'senha-antiga-1');
  assert.equal((await call('/api/org/users/qualquer/access-link', { method: 'POST', cookie: editor.cookie })).status, 403);
}));

test('link de acesso revoga uma sessao ja aberta depois de definir a senha', () => withApp(async ({ call, login, admin }) => {
  const cookie = await admin();
  const created = await call('/api/org/users', { method: 'POST', cookie, body: { name: 'Link ativo', email: 'link-ativo@cliente.local', password: 'senha-antiga-1', role: 'EDITOR' } });
  const userCookie = await login('link-ativo@cliente.local', 'senha-antiga-1');
  const link = await call(`/api/org/users/${created.body.user.id}/access-link`, { method: 'POST', cookie });
  const token = tokenOf(link.body.accessPath);
  assert.equal((await call('/api/auth/set-password', { method: 'POST', body: { token, password: 'senha-nova-123' } })).status, 200);
  assert.equal((await call('/api/studio/summary', { cookie: userCookie.cookie })).status, 401);
}));

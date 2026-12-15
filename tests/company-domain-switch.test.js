const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { test } = require('node:test');
const { createApp } = require('../src/server');
const { run } = require('../src/db');
const { readAppSource } = require('./support/app-source');

test('troca redireciona apenas para outro domínio HTTPS verificado', () => {
  const source = readAppSource().match(/function companyDomainDestination\([\s\S]*?\n\}/)?.[0];
  assert.ok(source);
  const destination = vm.runInNewContext(`${source}\ncompanyDomainDestination`);
  assert.equal(destination('filial.exemplo.com.br', 'VERIFIED', 'atual.exemplo.com.br'), 'https://filial.exemplo.com.br/?trocaEmpresa=1');
  for (const host of ['filial.exemplo.com.br/path', 'evil.test@exemplo.com', '127.0.0.1', 'https://exemplo.com', '']) {
    assert.equal(destination(host, 'VERIFIED', 'atual.exemplo.com.br'), null);
  }
  assert.equal(destination('filial.exemplo.com.br', 'PENDING', 'atual.exemplo.com.br'), null);
  assert.equal(destination('FILIAL.EXEMPLO.COM.BR', 'VERIFIED', 'filial.exemplo.com.br'), null);
});

test('destino autenticado respeita domínio verificado e árvore da conta', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true, persistSessions: false, domainAutoVerify: false });
  const server = await new Promise(resolve => { const listener = runtime.app.listen(0, '127.0.0.1', () => resolve(listener)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  async function login(email) {
    const response = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'TechPlay123!' }) });
    assert.equal(response.status, 200);
    return { cookie: response.headers.get('set-cookie').split(';')[0], body: await response.json() };
  }
  async function resolve(cookie, hostname) {
    return fetch(base + '/api/auth/organization-for-host', { headers: { ...(cookie ? { cookie } : {}), 'x-techplay-host': hostname } });
  }
  try {
    const tenant = await login('admin@cocacola.local');
    const superAdmin = await login('admin@techplay.local');
    const child = await fetch(base + '/api/org/children', { method: 'POST', headers: { cookie: tenant.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Filial de teste' }) });
    assert.equal(child.status, 200);
    const childId = (await child.json()).organization.id;
    const now = new Date().toISOString();
    await run(runtime.db, `INSERT INTO organizations(id,name,type,status,created_at,updated_at) VALUES('outside','Outra empresa','CUSTOMER','ACTIVE',?,?)`, [now, now]);
    for (const [id, host, status] of [[childId, 'filial.example.test', 'VERIFIED'], ['outside', 'outra.example.test', 'VERIFIED']]) {
      await run(runtime.db, `INSERT INTO organization_domains(id,organization_id,hostname,target_host,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)`, [crypto.randomUUID(), id, host, 'app.example.test', status, now, now]);
    }
    assert.equal((await resolve(null, 'filial.example.test')).status, 401);
    const allowed = await resolve(tenant.cookie, 'filial.example.test');
    assert.equal(allowed.status, 200);
    assert.equal((await allowed.json()).organization.id, childId);
    assert.equal((await resolve(tenant.cookie, 'outra.example.test')).status, 403);
    assert.equal((await resolve(superAdmin.cookie, 'outra.example.test')).status, 200);
    await run(runtime.db, `UPDATE organization_domains SET status='PENDING' WHERE organization_id=?`, [childId]);
    assert.equal((await resolve(tenant.cookie, 'filial.example.test')).status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await runtime.close();
  }
});

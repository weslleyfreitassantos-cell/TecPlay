const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');
const { readAppSource } = require('./support/app-source');

test('diretório administrativo inclui subempresas e exige Super Admin', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const root = await get(runtime.db, "SELECT id FROM organizations WHERE type='CUSTOMER' LIMIT 1");
    const child = crypto.randomUUID(), now = new Date().toISOString();
    await run(runtime.db, "INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES(?,?,?,'LINKED','ACTIVE',?,?)", [child, 'Filial Teste', root.id, now, now]);
    assert.equal((await fetch(base + '/api/admin/company-directory')).status, 401);
    const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' }) });
    assert.equal(login.status, 200);
    const response = await fetch(base + '/api/admin/company-directory', { headers: { Cookie: login.headers.get('set-cookie').split(';')[0] } });
    const data = await response.json();
    assert.equal(response.status, 200);
    const filial = data.organizations.find(o => o.id === child);
    assert.equal(filial.parent_organization_id, root.id);
    assert.ok(filial.parent_name);
    assert.ok(data.organizations.some(o => o.id === root.id));
  } finally { await new Promise(resolve => server.close(resolve)); await runtime.close(); }
});

test('diretório ordena a árvore e busca ignora acentos', () => {
  const app = readAppSource();
  const definitions = ['companyDirectoryOrder', 'companyDirectorySearchText'].map(name => app.match(new RegExp('function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}'))[0]).join('\n');
  const result = vm.runInNewContext(definitions + `\nJSON.stringify([companyDirectoryOrder([{id:'child',parent_organization_id:'root'},{id:'root'}]).map(x=>[x.id,x.depth]),companyDirectorySearchText('Emédia')])`);
  assert.deepEqual(JSON.parse(result), [[['root',0],['child',1]],'emedia']);
});

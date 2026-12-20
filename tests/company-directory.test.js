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

test('exclusão recuperável preserva vínculos e permite restaurar empresas', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const now = new Date().toISOString();
    const customer = crypto.randomUUID(), root = 'customer-' + customer, child = crypto.randomUUID();
    await run(runtime.db, "INSERT INTO customers(id,name,slug,status,created_at,updated_at) VALUES(?,?,?,'ACTIVE',?,?)", [customer,'Empresa vazia',customer,now,now]);
    await run(runtime.db, "INSERT INTO organizations(id,name,type,status,created_at,updated_at) VALUES(?,?,'CUSTOMER','ACTIVE',?,?)", [root,'Empresa vazia',now,now]);
    await run(runtime.db, "INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES(?,?,?,'LINKED','ACTIVE',?,?)", [child,'Filial vazia',root,now,now]);
    const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' }) });
    const headers = { 'Content-Type': 'application/json', Cookie: login.headers.get('set-cookie').split(';')[0] };
    const remove = (id, confirm) => fetch(base + '/api/admin/organizations/' + id, { method: 'DELETE', headers, body: JSON.stringify({ confirm }) });
    assert.equal((await fetch(base + '/api/admin/organizations/' + child, { method: 'DELETE' })).status, 401);
    assert.equal((await remove(child, false)).status, 400);
    assert.equal((await remove(root, true)).status, 200);
    await run(runtime.db, 'INSERT INTO media_folders(id,organization_id,name,created_at,updated_at) VALUES(?,?,?,?,?)', [crypto.randomUUID(),child,'Pasta',now,now]);
    assert.equal((await remove(child, true)).status, 200);
    const restore = id => fetch(base + '/api/admin/organizations/' + id + '/restore', { method:'POST', headers });
    assert.equal((await restore(child)).status, 409);
    assert.equal((await restore(root)).status, 200);
    assert.equal((await restore(child)).status, 200);
    assert.equal((await get(runtime.db, 'SELECT COUNT(*) AS n FROM media_folders WHERE organization_id=?', [child])).n, 1);
    assert.equal((await remove(child, true)).status, 200);
    assert.equal((await remove(root, true)).status, 200);
    const directory = await (await fetch(base + '/api/admin/company-directory', { headers })).json();
    assert.ok(!directory.organizations.some(o => o.id === child || o.id === root));
    assert.equal((await get(runtime.db, 'SELECT status FROM customers WHERE id=?', [customer])).status, 'CANCELLED');
  } finally { await new Promise(resolve => server.close(resolve)); await runtime.close(); }
});

test('Super Admin acessa domínio da empresa selecionada sem conceder acesso por cabeçalho a terceiros', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const roots = await require('../src/db').all(runtime.db, "SELECT id FROM organizations WHERE type='CUSTOMER' LIMIT 1");
    const child = crypto.randomUUID(), now = new Date().toISOString();
    await run(runtime.db, "INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES(?,?,?,'LINKED','ACTIVE',?,?)", [child,'Filial',roots[0].id,now,now]);
    roots.push({ id: child });
    assert.equal(roots.length, 2);
    const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    for (const root of roots) {
      const headers = { Cookie: cookie, 'X-TecPlay-Branding-Organization': root.id };
      for (const path of ['/api/studio/domain', '/api/studio/domains', '/api/studio/branding', '/api/studio/system-palette']) {
        const response = await fetch(base + path, { headers });
        assert.equal(response.status, 200, path + ' ' + root.id);
      }
      assert.equal((await fetch(base + '/api/studio/domain', { headers: { 'X-TecPlay-Branding-Organization': root.id } })).status, 401);
    }
    assert.equal((await fetch(base + '/api/studio/domain', { headers: { Cookie: cookie, 'X-TecPlay-Branding-Organization': 'missing' } })).status, 404);
  } finally { await new Promise(resolve => server.close(resolve)); await runtime.close(); }
});

test('Super Admin identifica subempresa e exclui conta com revogação da sessão', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const root = await get(runtime.db, "SELECT id FROM organizations WHERE type='CUSTOMER' LIMIT 1");
    const customer = await get(runtime.db, 'SELECT id FROM customers WHERE ? = \'customer-\' || id', [root.id]);
    const child = crypto.randomUUID(), user = crypto.randomUUID(), now = new Date().toISOString();
    await run(runtime.db, "INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES(?,?,?,'LINKED','ACTIVE',?,?)", [child,'Filial',root.id,now,now]);
    const hash = await require('bcryptjs').hash('SenhaTeste123!', 10);
    await run(runtime.db, "INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES(?,?,?,?,?,?,'TENANT_ADMIN','ACTIVE',?,?)", [user,customer.id,child,'Teste','teste@local.test',hash,now,now]);
    await run(runtime.db, "INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,'ADMIN',?)", [user,child,now]);
    const login = async (email, password) => {
      const response = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      assert.equal(response.status, 200);
      return response.headers.get('set-cookie').split(';')[0];
    };
    const admin = await login('admin@techplay.local', 'TechPlay123!');
    const tenant = await login('teste@local.test', 'SenhaTeste123!');
    const list = await (await fetch(base + '/api/admin/users?q=teste%40local.test', { headers: { Cookie: admin } })).json();
    assert.equal(list.users[0].company_links[0].id, child);
    assert.equal(list.users[0].company_links[0].parent_organization_id, root.id);
    await run(runtime.db, "UPDATE memberships SET role='EDITOR' WHERE user_id=?", [user]);
    const editors = await (await fetch(base + '/api/admin/users?role=EDITOR&q=teste%40local.test', { headers: { Cookie: admin } })).json();
    assert.deepEqual(editors.users.map(account => account.id), [user]);
    const administrators = await (await fetch(base + '/api/admin/users?role=TENANT_ADMIN&q=teste%40local.test', { headers: { Cookie: admin } })).json();
    assert.equal(administrators.users.length, 0);
    const remove = (id, confirm) => fetch(base + '/api/admin/users/' + id, { method: 'DELETE', headers: { Cookie: admin, 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm }) });
    assert.equal((await remove(user, false)).status, 400);
    const self = await get(runtime.db, "SELECT id FROM users WHERE role='SUPER_ADMIN' LIMIT 1");
    assert.equal((await remove(self.id, true)).status, 409);
    assert.equal((await remove(user, true)).status, 200);
    assert.equal((await fetch(base + '/api/auth/me', { headers: { Cookie: tenant } })).status, 401);
    assert.ok((await get(runtime.db, 'SELECT deleted_at FROM users WHERE id=?', [user])).deleted_at);
    const deleted = await (await fetch(base + '/api/admin/users?status=DELETED&q=teste%40local.test', { headers: { Cookie: admin } })).json();
    assert.equal(deleted.users[0].id, user);
    const restored = await fetch(base + '/api/admin/users/' + user + '/restore', { method:'POST', headers: { Cookie: admin } });
    assert.equal(restored.status, 200);
    await login('teste@local.test', 'SenhaTeste123!');
  } finally { await new Promise(resolve => server.close(resolve)); await runtime.close(); }
});

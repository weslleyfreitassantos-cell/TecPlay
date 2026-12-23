'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');
const { get, run, nowIso } = require('../src/db');

test('MCP diferencia Super Admin, administrador e editor por empresa e permissões atuais', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port, db = runtime.db;
  let cookie = '';
  async function post(path, body, token) {
    const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
    if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    return { status: res.status, body: await res.json() };
  }
  const login = email => post('/api/auth/login', { email, password: 'TechPlay123!' });
  const issue = (org, scopes) => post('/api/remote/organizations/' + org + '/agent-token', { scopes });
  const call = (token, name, args = {}) => post('/api/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name, arguments: args } }, token);
  const result = response => { assert.ok(response.body.result, JSON.stringify(response.body)); assert.ok(!response.body.result.isError, JSON.stringify(response.body)); return JSON.parse(response.body.result.content[0].text); };
  try {
    const org = await get(db, "SELECT * FROM organizations WHERE type='CUSTOMER' LIMIT 1");
    const admin = await get(db, "SELECT * FROM users WHERE email='admin@cocacola.local'");
    const stamp = nowIso();
    await run(db, "INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES('child','Filha',?,'LINKED','ACTIVE',?,?)", [org.id,stamp,stamp]);
    await run(db, 'INSERT INTO organization_permissions(organization_id,permission,enabled) SELECT ?,permission,enabled FROM organization_permissions WHERE organization_id=?', ['child',org.id]);
    await run(db, "INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES('editor',?,?, 'Editor','editor@example.test',?,'TENANT_ADMIN','ACTIVE',?,?)", [admin.customer_id,'child',admin.password_hash,stamp,stamp]);
    await run(db, "INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES('editor','child','EDITOR',?)", [stamp]);
    assert.equal((await login('admin@techplay.local')).status, 200);
    const superToken = (await issue(org.id, ['organizations:manage','campaigns:write','campaigns:publish'])).body.token;
    assert.ok(superToken);
    const other = result(await call(superToken, 'create_organization', { name: 'Outra empresa', confirm: true })).organization_id;
    assert.ok(other);
    const grandchild = result(await call(superToken, 'create_organization', { organization_id: 'child', name: 'Neta', confirm: true })).organization_id;
    result(await call(superToken, 'update_organization', { organization_id: other, name: 'Renomeada', confirm: true }));
    assert.equal((await get(db, 'SELECT name FROM organizations WHERE id=?', [other])).name, 'Renomeada');
    assert.ok(result(await call(superToken, 'list_organizations')).organizations.some(o => o.id === other));
    assert.ok((await call(superToken, 'delete_organization', { organization_id: other })).body.result.isError);
    result(await call(superToken, 'delete_organization', { organization_id: other, confirm: true }));
    assert.equal((await get(db, 'SELECT status FROM organizations WHERE id=?', [other])).status, 'CANCELLED');
    assert.equal((await login('admin@cocacola.local')).status, 200);
    const adminToken = (await issue(org.id, ['organizations:manage','campaigns:write'])).body.token;
    assert.ok(adminToken);
    assert.ok((await call(adminToken, 'list_screens', { organization_id: other })).body.error);
    result(await call(adminToken, 'update_organization', { organization_id: 'child', name: 'Filha atualizada', confirm: true }));
    assert.ok((await call(adminToken, 'delete_organization', { organization_id: org.id, confirm: true })).body.error);
    assert.equal((await login('editor@example.test')).status, 200);
    assert.equal((await issue('child', ['organizations:manage'])).status, 403);
    assert.equal((await issue(org.id, ['read'])).status, 403);
    const editorToken = (await issue('child', ['campaigns:write'])).body.token;
    assert.ok(editorToken);
    assert.deepEqual(result(await call(editorToken, 'list_organizations')).organizations.map(o => o.id), ['child']);
    assert.ok((await call(editorToken, 'list_screens', { organization_id: grandchild })).body.error);
    assert.ok((await call(editorToken, 'create_organization', { name: 'No', confirm: true })).body.error);
    const campaign = result(await call(editorToken, 'create_campaign', { name: 'Editor', items: [] })).campaign;
    result(await call(editorToken, 'update_campaign', { campaign_id: campaign.id, name: 'Editada' }));
    result(await call(editorToken, 'delete_campaign', { campaign_id: campaign.id, confirm: true }));
    await run(db, "UPDATE organization_permissions SET enabled=0 WHERE organization_id='child' AND permission='playlists.manage'");
    assert.ok((await call(editorToken, 'create_campaign', { name: 'Bloqueada', items: [] })).body.error);
    await run(db, "UPDATE users SET status='SUSPENDED' WHERE id='editor'");
    assert.equal((await call(editorToken, 'list_screens')).status, 401);
    const superUser = await get(db, "SELECT id FROM users WHERE role='SUPER_ADMIN' LIMIT 1");
    await run(db, "UPDATE users SET status='SUSPENDED' WHERE id=?", [superUser.id]);
    assert.equal((await call(superToken, 'list_organizations')).status, 401);
  } finally { await new Promise(resolve => server.close(resolve)); await runtime.close(); }
});

test('MCP vinculado à conta do usuário funciona sem empresa selecionada, multi-empresa e perfis comerciais', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port, db = runtime.db;
  let cookie = '';
  async function req(method, path, body, token) {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : cookie ? { Cookie: cookie } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    return { status: res.status, body: await res.json() };
  }
  const post = (p, b, t) => req('POST', p, b, t);
  const getJson = (p, t) => req('GET', p, null, t);
  const login = email => post('/api/auth/login', { email, password: 'TechPlay123!' });
  const call = (token, name, args = {}) => post('/api/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, token);
  const result = response => { assert.ok(response.body.result, JSON.stringify(response.body)); assert.ok(!response.body.result.isError, JSON.stringify(response.body)); return JSON.parse(response.body.result.content[0].text); };
  try {
    const orgA = await get(db, "SELECT * FROM organizations WHERE type='CUSTOMER' LIMIT 1");
    const admin = await get(db, "SELECT * FROM users WHERE email='admin@cocacola.local'");
    const stamp = nowIso();
    await run(db, "INSERT INTO customers(id,name,slug,status,created_at,updated_at) VALUES('c2','Empresa B','empresa-b','ACTIVE',?,?)", [stamp, stamp]);
    await run(db, "INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES('customer-c2','Empresa B',NULL,'CUSTOMER','ACTIVE',?,?)", [stamp, stamp]);
    await run(db, 'INSERT INTO organization_permissions(organization_id,permission,enabled) SELECT ?,permission,enabled FROM organization_permissions WHERE organization_id=?', ['customer-c2', orgA.id]);
    await run(db, "INSERT INTO customers(id,name,slug,status,created_at,updated_at) VALUES('c3','Empresa C','empresa-c','ACTIVE',?,?)", [stamp, stamp]);
    await run(db, "INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES('customer-c3','Empresa C',NULL,'CUSTOMER','ACTIVE',?,?)", [stamp, stamp]);
    await run(db, 'INSERT INTO organization_permissions(organization_id,permission,enabled) SELECT ?,permission,enabled FROM organization_permissions WHERE organization_id=?', ['customer-c3', orgA.id]);

    // 1. Super Admin cria token de conta SEM passar nenhuma empresa
    assert.equal((await login('admin@techplay.local')).status, 200);
    const superInfo = await getJson('/api/remote/mcp/tokens');
    assert.equal(superInfo.status, 200);
    assert.equal(superInfo.body.capabilities.isSuperAdmin, true);
    assert.equal(superInfo.body.capabilities.canManageOrgs, true);
    const superIssued = await post('/api/remote/mcp/tokens', { scopes: ['organizations:manage', 'campaigns:write', 'campaigns:publish', 'insights:read', 'devices:command'] });
    assert.equal(superIssued.status, 200);
    const superToken = superIssued.body.token;
    const superOrgs = result(await call(superToken, 'list_organizations')).organizations.map(o => o.id);
    assert.ok(superOrgs.includes(orgA.id) && superOrgs.includes('customer-c2') && superOrgs.includes('customer-c3'));
    const createdBySuper = result(await call(superToken, 'create_organization', { name: 'Nova Global', confirm: true })).organization_id;
    assert.ok(createdBySuper);

    // 2. Usuário multi-empresa: ADMIN na orgA e EDITOR na customer-c2 (sem acesso à customer-c3)
    await run(db, "INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES('multi-user',?,?, 'Multi','multi@example.test',?,'TENANT_ADMIN','ACTIVE',?,?)", [admin.customer_id, orgA.id, admin.password_hash, stamp, stamp]);
    await run(db, "INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES('multi-user',?,'ADMIN',?)", [orgA.id, stamp]);
    await run(db, "INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES('multi-user','customer-c2','EDITOR',?)", [stamp]);
    assert.equal((await login('multi@example.test')).status, 200);
    const multiIssued = await post('/api/remote/mcp/tokens', { scopes: ['campaigns:write', 'organizations:manage'] });
    assert.equal(multiIssued.status, 200);
    const multiToken = multiIssued.body.token;
    const multiOrgs = result(await call(multiToken, 'list_organizations')).organizations.map(o => o.id);
    assert.ok(multiOrgs.includes(orgA.id) && multiOrgs.includes('customer-c2'));
    assert.ok(!multiOrgs.includes('customer-c3'));
    // Pode criar campanha na customer-c2 (EDITOR), mas NÃO pode renomear customer-c2 (exige ADMIN) nem acessar customer-c3
    result(await call(multiToken, 'create_campaign', { organization_id: 'customer-c2', name: 'Campanha B', items: [] }));
    assert.ok((await call(multiToken, 'update_organization', { organization_id: 'customer-c2', name: 'Hack', confirm: true })).body.error);
    assert.ok((await call(multiToken, 'list_screens', { organization_id: 'customer-c3' })).body.error);

    // 3. Anunciante (perfil comercial): só gera token de leitura e não pode escrever/publicar/administrar
    await run(db, "INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES('adv-user',?,?, 'Anunciante','adv@example.test',?,'TENANT_ADMIN','ACTIVE',?,?)", [admin.customer_id, orgA.id, admin.password_hash, stamp, stamp]);
    await run(db, "INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES('adv-user',?,'VIEWER',?)", [orgA.id, stamp]);
    await run(db, "INSERT INTO commercial_profiles(id,organization_id,profile_type,display_name,user_id,status,created_at,updated_at) VALUES('cp-adv',?,'ADVERTISER','Loja X','adv-user','ACTIVE',?,?)", [orgA.id, stamp, stamp]);
    assert.equal((await login('adv@example.test')).status, 200);
    const advInfo = await getJson('/api/remote/mcp/tokens');
    assert.equal(advInfo.status, 200);
    assert.equal(advInfo.body.capabilities.isCommercial, true);
    assert.equal(advInfo.body.capabilities.canWrite, false);
    assert.equal(advInfo.body.capabilities.canManageOrgs, false);
    assert.equal((await post('/api/remote/mcp/tokens', { scopes: ['campaigns:write'] })).status, 403);
    const advIssued = await post('/api/remote/mcp/tokens', { scopes: ['read', 'insights:read'] });
    assert.equal(advIssued.status, 200);
    const advToken = advIssued.body.token;
    assert.deepEqual(result(await call(advToken, 'list_organizations')).organizations.map(o => o.id), [orgA.id]);
    assert.ok((await call(advToken, 'list_campaigns')).body.result);
    assert.ok((await call(advToken, 'list_screens')).body.error);
    assert.ok((await call(advToken, 'list_campaigns', { organization_id: 'customer-c2' })).body.error);
    // Revogação na conta funciona
    assert.equal((await post('/api/remote/mcp/tokens/' + advIssued.body.id + '/revoke', {})).status, 200);
    assert.equal((await call(advToken, 'list_organizations')).status, 401);
  } finally { await new Promise(resolve => server.close(resolve)); await runtime.close(); }
});

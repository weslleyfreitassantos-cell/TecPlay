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

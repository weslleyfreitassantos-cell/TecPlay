'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');
const { get, all, run, nowIso } = require('../src/db');
const { diagnostics } = require('../src/remote-tools');

test('diagnósticos aceitam apenas medições conhecidas e valores finitos', () => {
  assert.deepEqual(diagnostics({ network: 'VPN', networkValidated: true, networkInternet: false,
    networkCaptivePortal: 'false' }), { network: 'VPN', networkValidated: true, networkInternet: false });
  assert.deepEqual(diagnostics({ network: 'WIFI', memoryTotalBytes: 10, heapUsedBytes: -1,
    rxBytes: Infinity, playing: true, token: 'secret', orientation: 'bad' }),
  { memoryTotalBytes: 10, network: 'WIFI', playing: true });
});

test('acesso remoto exige autorização, isola empresas e revoga tokens MCP', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  async function api(url, { method = 'GET', body, authorization, session = true, origin } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (session && cookie) headers.Cookie = cookie;
    if (authorization) headers.Authorization = authorization;
    if (origin) headers.Origin = origin;
    const res = await fetch(base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    return { status: res.status, body: await res.json().catch(() => ({})) };
  }
  try {
    const db = runtime.db, stamp = nowIso();
    const org = await get(db, "SELECT * FROM organizations WHERE type='CUSTOMER' LIMIT 1");
    const customer = await get(db, "SELECT * FROM customers LIMIT 1");
    const licenses = await all(db, 'SELECT id FROM licenses WHERE customer_id=? ORDER BY id LIMIT 2', [customer.id]);
    await run(db, "INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES('other-org','Other',?,'LINKED','ACTIVE',?,?)", [org.id, stamp, stamp]);
    await run(db, "INSERT INTO organization_permissions(organization_id,permission,enabled) VALUES('other-org','playlists.manage',1)");
    for (const key of ['terminals.view','playlists.view','content.view','content.create','content.edit','content.delete','reports.view'])
      await run(db, "INSERT INTO organization_permissions(organization_id,permission,enabled) VALUES('other-org',?,1)", [key]);
    for (const [id, orgId, license] of [['screen-a', org.id, licenses[0]], ['screen-b', 'other-org', licenses[1]]]) {
      await run(db, 'INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,\'ACTIVE\',?,?)',
        [id, customer.id, orgId, license.id, id, stamp, stamp]);
    }
    await run(db, "UPDATE licenses SET status='ACTIVE' WHERE id=?", [licenses[0].id]);
    const secret = crypto.randomBytes(32).toString('base64url');
    const hash = crypto.createHash('sha256').update(secret).digest('hex');
    await run(db, "INSERT INTO devices(id,customer_id,terminal_id,device_uuid,manufacturer,model,android_version,status,secret_hash,created_at,updated_at) VALUES('device-a',?, 'screen-a','uuid-a','test','test','14','AUTHORIZED',?,?,?)",
      [customer.id, hash, stamp, stamp]);
    const path = '/api/remote/organizations/' + org.id;
    const screen = path + '/screens/screen-a';
    assert.equal((await api(screen)).status, 401);
    assert.equal((await api('/api/auth/login', { method: 'POST', body: { email: 'admin@cocacola.local', password: 'TechPlay123!' } })).status, 200);
    assert.equal((await api('/api/remote/organizations/other-org/screens/screen-b')).status, 403);
    assert.equal((await api(path + '/screens/screen-b')).status, 404);
    assert.equal((await api(screen + '/settings', { method: 'POST', body: { enabled: true }, origin: 'https://evil.example' })).status, 403);
    const poll = (authorization, telemetry) => api('/api/player/remote/poll', { method: 'POST', session: false, authorization, body: { deviceUuid: 'uuid-a', telemetry } });
    assert.equal((await poll('Device invalid')).status, 401);
    await run(db, "UPDATE licenses SET status='SUSPENDED' WHERE id=?", [licenses[0].id]);
    assert.equal((await poll('Device ' + secret)).status, 401);
    await run(db, "UPDATE licenses SET status='ACTIVE' WHERE id=?", [licenses[0].id]);
    assert.deepEqual((await poll('Device ' + secret, { network: 'WIFI' })).body, { enabled: false });
    assert.equal((await api(screen + '/commands', { method: 'POST', body: { command: 'status' } })).status, 409);
    assert.equal((await api(screen + '/settings', { method: 'POST', body: { enabled: true } })).status, 200);
    assert.equal((await api(screen + '/commands', { method: 'POST', body: { command: 'sh -c anything' } })).status, 400);
    const queued = await api(screen + '/commands', { method: 'POST', body: { command: 'memory' } });
    assert.equal(queued.status, 200);
    const dispatched = await poll('Device ' + secret, { network: 'WIFI', secret: 'discard' });
    assert.equal(dispatched.body.command.id, queued.body.id);
    assert.equal((await api('/api/player/remote/result', { method: 'POST', session: false, authorization: 'Device ' + secret,
      body: { deviceUuid: 'uuid-a', commandId: queued.body.id, telemetry: { memoryTotalBytes: 100 } } })).status, 200);
    const state = (await api(screen)).body;
    assert.equal(state.commands[0].status, 'COMPLETED');
    assert.deepEqual(state.telemetry, { network: 'WIFI' });
    assert.equal(state.samples.length, 1);
    assert.deepEqual(state.samples[0].telemetry, { network: 'WIFI' });
    const token = (await api(path + '/agent-token', { method: 'POST', body: {} })).body;
    const mcp = (method, params) => api('/api/mcp', { method: 'POST', session: false, authorization: 'Bearer ' + token.token,
      body: { jsonrpc: '2.0', id: 1, method, params } });
    assert.equal((await api('/api/mcp', { method: 'POST', session: false, authorization: 'Bearer ' + token.token,
      origin: 'https://evil.example', body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } })).status, 403);
    assert.equal((await api('/api/mcp', { session: false })).status, 405);
    assert.equal((await mcp('initialize', { protocolVersion: '2025-06-18' })).body.result.serverInfo.name, 'tecplay');
    const readTools = (await mcp('tools/list')).body.result.tools.map(t => t.name);
    assert.ok(readTools.includes('list_screens') && readTools.includes('preview_publication'));
    assert.ok(!readTools.includes('publish_batch') && !readTools.includes('screen_locations'));
    const screens = (await mcp('tools/call', { name: 'list_screens' })).body.result.content[0].text;
    assert.ok(screens.includes('screen-a') && !screens.includes('screen-b'));
    assert.equal((await mcp('tools/call', { name: 'get_screen_diagnostics', arguments: { screen_id: 'screen-b' } })).body.error.code, -32602);
    const call = (name, args = {}) => mcp('tools/call', { name, arguments: args });
    const organizations = JSON.parse((await call('list_organizations')).body.result.content[0].text).organizations;
    assert.ok(organizations.some(o => o.id === org.id) && organizations.some(o => o.id === 'other-org'));
    const childScreens = JSON.parse((await call('list_screens', { organization_id: 'other-org' })).body.result.content[0].text);
    assert.deepEqual(childScreens.map(s => s.id), ['screen-b']);
    assert.equal((await call('request_screen_command', { organization_id: 'other-org', screen_id: 'screen-b', command: 'status', confirm: true })).body.error.code, -32602);
    const commandToken = (await api(path + '/agent-token', { method: 'POST', body: { scopes: ['devices:command'] } })).body.token;
    const commandCall = args => api('/api/mcp', { method: 'POST', session: false, authorization: 'Bearer ' + commandToken,
      body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'request_screen_command', arguments: args } } });
    const commandArgs = { organization_id: 'other-org', screen_id: 'screen-b', command: 'status', confirm: true };
    assert.equal((await commandCall(commandArgs)).body.error.message, 'REMOTE_DISABLED');
    await run(db, "INSERT INTO remote_device_settings(terminal_id,enabled) VALUES('screen-b',1)");
    assert.equal((await commandCall({ ...commandArgs, confirm: false })).body.error.code, -32602);
    assert.equal((await commandCall({ ...commandArgs, command: 'shell' })).body.error.message, 'INVALID_COMMAND');
    assert.equal(JSON.parse((await commandCall(commandArgs)).body.result.content[0].text).success, true);
    assert.equal((await get(db, "SELECT command FROM remote_device_commands WHERE terminal_id='screen-b'")).command, 'status');
    const writeToken = (await api(path + '/agent-token', { method: 'POST', body: { scopes: ['campaigns:write'] } })).body.token;
    const writeCall = (name, args) => api('/api/mcp', { method: 'POST', session: false, authorization: 'Bearer ' + writeToken,
      body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } } });
    const frame = await writeCall('create_frame', { organization_id: 'other-org', name: 'Filha', layout_key: 'split' });
    assert.equal(frame.body.result.isError, undefined);
    assert.ok(await get(db, "SELECT id FROM techplay_module_resources WHERE organization_id='other-org' AND name='Filha'"));
    assert.equal((await writeCall('create_frame', { organization_id: 'unrelated', name: 'No', layout_key: 'split' })).body.error.code, -32602);
    assert.equal((await call('get_screen_diagnostics', { organization_id: 'other-org', screen_id: 'screen-a' })).body.error.code, -32602);
    assert.equal((await call('list_screens', { organization_id: 'unrelated' })).body.error.code, -32602);
    const childToken = 'tp_mcp_' + crypto.randomBytes(32).toString('base64url');
    await run(db, `INSERT INTO remote_agent_tokens(id,organization_id,token_hash,scopes_json,created_by,created_at,expires_at)
      SELECT ?,?,?,'["read"]',created_by,created_at,expires_at FROM remote_agent_tokens WHERE id=?`,
    [crypto.randomUUID(), 'other-org', crypto.createHash('sha256').update(childToken).digest('hex'), token.id]);
    const childCall = (name, args = {}) => api('/api/mcp', { method: 'POST', session: false, authorization: 'Bearer ' + childToken,
      body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } } });
    const childOrgs = JSON.parse((await childCall('list_organizations')).body.result.content[0].text).organizations;
    assert.deepEqual(childOrgs.map(o => o.id), ['other-org']);
    assert.equal(childOrgs[0].parent_organization_id, null);
    assert.equal((await childCall('list_screens', { organization_id: org.id })).body.error.code, -32602);
    await run(db, "UPDATE organizations SET status='SUSPENDED' WHERE id='other-org'");
    assert.equal((await call('list_screens', { organization_id: 'other-org' })).body.error.code, -32602);
    assert.equal((await childCall('list_screens')).status, 401);
    await api(path + '/agent-token/' + token.id + '/revoke', { method: 'POST', body: {} });
    assert.equal((await mcp('tools/list')).status, 401);
    await api(screen + '/settings', { method: 'POST', body: { enabled: false } });
    assert.equal((await api(screen)).body.telemetry, null);
    assert.deepEqual((await api(screen)).body.samples, []);
    assert.equal((await api(screen)).body.commands[0].result, null);
    assert.deepEqual((await poll('Device ' + secret)).body, { enabled: false });
  } finally {
    await new Promise(resolve => server.close(resolve));
    await runtime.close();
  }
});

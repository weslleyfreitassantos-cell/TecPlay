'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-mcp-test-'));
process.env.MEDIA_DATA_DIR = dir;
const { createApp } = require('../src/server');
const { get, run, nowIso } = require('../src/db');
const sharp = require('sharp');

test('MCP envia mídia, cria e publica campanhas com escopos e isolamento', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  async function api(url, body, token) {
    const res = await fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
    if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    return { status: res.status, body: await res.json() };
  }
  try {
    const db = runtime.db, org = await get(db, "SELECT * FROM organizations WHERE type='CUSTOMER' LIMIT 1");
    const customer = await get(db, 'SELECT * FROM customers LIMIT 1');
    const license = await get(db, 'SELECT * FROM licenses WHERE customer_id=? LIMIT 1', [customer.id]);
    const stamp = nowIso();
    await run(db, 'INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
      ['screen-test',customer.id,org.id,license.id,'Tela','ACTIVE',stamp,stamp]);
    assert.equal((await api('/api/auth/login', { email: 'admin@cocacola.local', password: 'TechPlay123!' })).status, 200);
    const tokenPath = '/api/remote/organizations/' + org.id + '/agent-token';
    const read = (await api(tokenPath, {})).body.token;
    const write = (await api(tokenPath, { scopes: ['campaigns:write'] })).body.token;
    const publish = (await api(tokenPath, { scopes: ['campaigns:write','campaigns:publish'] })).body.token;
    assert.ok(read && write && publish);
    assert.equal((await api(tokenPath, { scopes: ['campaigns:publish'] })).status, 400);
    const rpc = (token, method, params) => api('/api/mcp', { jsonrpc: '2.0', id: 1, method, params }, token);
    const call = (token, name, args) => rpc(token, 'tools/call', { name, arguments: args });
    const names = async token => (await rpc(token, 'tools/list')).body.result.tools.map(t => t.name);
    assert.ok(!(await names(read)).includes('create_campaign'));
    assert.ok((await names(write)).includes('create_campaign'));
    assert.ok(!(await names(write)).includes('publish_campaign'));
    assert.ok((await names(publish)).includes('publish_campaign'));
    const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#2244aa' } }).png().toBuffer();
    const upload = await call(write, 'upload_media', { filename: 'banner.png', mime_type: 'image/png', base64: png.toString('base64') });
    const asset = JSON.parse(upload.body.result.content[0].text).assets[0];
    assert.ok(asset.id);
    const begin = await call(write, 'begin_media_upload', { filename: 'partes.png', mime_type: 'image/png', size_bytes: png.length });
    const uploadId = JSON.parse(begin.body.result.content[0].text).upload_id;
    assert.ok((await call(write, 'finish_media_upload', { upload_id: uploadId })).body.result.isError);
    assert.ok((await call(write, 'upload_media_part', { upload_id: uploadId, part: 0, base64: 'YQ==' })).body.result.isError);
    assert.equal((await call(write, 'upload_media_part', { upload_id: uploadId, part: 0, base64: png.toString('base64') })).body.result.isError, undefined);
    const finished = await call(write, 'finish_media_upload', { upload_id: uploadId });
    assert.equal(JSON.parse(finished.body.result.content[0].text).assets[0].id, asset.id);
    assert.ok((await call(write, 'finish_media_upload', { upload_id: uploadId })).body.result.isError);
    const cancelled = await call(write, 'begin_media_upload', { filename: 'cancelar.mp4', mime_type: 'video/mp4', size_bytes: 5 * 1024 * 1024 });
    const cancelId = JSON.parse(cancelled.body.result.content[0].text).upload_id;
    assert.equal(JSON.parse(cancelled.body.result.content[0].text).parts, 2);
    assert.equal((await call(write, 'cancel_media_upload', { upload_id: cancelId })).body.result.isError, undefined);
    const created = await call(write, 'create_campaign', { name: 'Campanha', items: [{ media_asset_id: asset.id, duration_seconds: 10 }] });
    const campaign = JSON.parse(created.body.result.content[0].text).campaign;
    assert.ok(campaign.id);
    assert.equal((await call(write, 'update_campaign', { campaign_id: campaign.id, name: 'Atualizada' })).body.result.isError, undefined);
    assert.ok((await call(write, 'create_campaign', { name: 'Inválida', items: [{ media_asset_id: 'foreign-id' }] })).body.result.isError);
    assert.equal((await call(write, 'publish_campaign', { campaign_id: campaign.id, screen_id: 'screen-test', confirm: true })).body.error.code, -32602);
    assert.ok((await call(publish, 'publish_campaign', { campaign_id: campaign.id, screen_id: 'screen-test' })).body.result.isError);
    assert.equal((await call(publish, 'publish_campaign', { campaign_id: campaign.id, screen_id: 'screen-test', confirm: true })).body.result.isError, undefined);
    assert.ok((await call(write, 'update_campaign', { campaign_id: campaign.id, name: 'Ao vivo' })).body.result.isError);
    await run(db, "UPDATE organization_permissions SET enabled=0 WHERE organization_id=? AND permission='playlists.manage'", [org.id]);
    assert.ok(!(await names(publish)).includes('create_campaign'));
  } finally {
    await new Promise(resolve => server.close(resolve)); await runtime.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

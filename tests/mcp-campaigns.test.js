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
    const restricted = (await api(tokenPath, { scopes: ['campaigns:write'], tools: ['search_media'] })).body.token;
    assert.ok(restricted);
    assert.deepEqual((await rpc(restricted, 'tools/list')).body.result.tools.map(t => t.name), ['search_media']);
    assert.equal((await call(restricted, 'create_campaign', {})).body.error.code, -32602);
    assert.equal((await api(tokenPath, { tools: ['unknown_tool'] })).status, 400);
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
    const data = async (token, name, args) => {
      const response = await call(token, name, args);
      assert.equal(response.body.result?.isError, undefined, JSON.stringify(response.body));
      return JSON.parse(response.body.result.content[0].text);
    };
    const versions = await data(write, 'list_versions', { campaign_id: campaign.id });
    assert.ok(versions.versions.length);
    await data(write, 'restore_version', { campaign_id: campaign.id, version_id: versions.versions[0].id, confirm: true });
    const detail = await data(write, 'get_campaign', { campaign_id: campaign.id });
    assert.equal(detail.name, 'Campanha');
    assert.equal((await data(write, 'search_media', { query: 'banner' })).media[0].id, asset.id);
    const group = await data(write, 'save_group', { name: 'Grupo', media_ids: [asset.id] });
    assert.ok(group);
    assert.ok(await data(write, 'list_groups', {}));
    const frame = await data(write, 'create_frame', { name: 'Duas áreas', layout_key: 'split' });
    assert.ok((await data(write, 'list_frames', {})).frames.some(f => f.id === frame.frame_id));
    const framed = (await data(write, 'create_campaign', { name: 'Multi-frame', items: [{ media_asset_id: asset.id }] })).campaign;
    await data(write, 'attach_frame', { campaign_id: framed.id, frame_id: frame.frame_id });
    const framedDetail = await data(write, 'get_campaign', { campaign_id: framed.id });
    await data(write, 'move_item_to_frame', { campaign_id: framed.id, item_id: framedDetail.items[0].id, zone_id: 'secondary' });
    const weatherList = await data(write, 'list_weather_resources', {});
    assert.ok(Array.isArray(weatherList.weather_resources));
    const richFrame = await data(write, 'create_frame', {
      name: 'Wellness lateral + rodapé rico',
      layout_key: 'side-left-main-footer',
      footer: {
        enabled: true,
        templateKey: 'notice-bar',
        layoutStyle: 'split-banner',
        bannerMessages: ['No nosso app você tem acesso aos treinos.', 'Baixe agora mesmo!'],
        bannerBackgroundColor: '#12395B',
        bannerTextColor: '#FFFFFF',
        bannerRotationSeconds: 10,
        backgroundColor: '#09223B',
        textColor: '#FFFFFF',
        accentColor: '#38BDF8',
        logoAssetId: asset.id,
        logoAccentShape: 'diagonal',
        widgets: ['clock', 'weather', 'logo']
      }
    });
    assert.equal(richFrame.config.layoutKey, 'side-left-main-footer');
    assert.equal(richFrame.config.footer.enabled, true);
    assert.equal(richFrame.config.footer.layoutStyle, 'split-banner');
    assert.equal(richFrame.config.footer.bannerMessages.length, 2);
    assert.equal(richFrame.config.footer.logoAccentShape, 'diagonal');
    const updatedFooter = await data(write, 'configure_frame_footer', {
      campaign_id: framed.id,
      footer_height_percent: 28,
      footer: {
        enabled: true,
        layoutStyle: 'split-banner',
        bannerText: 'Comunicado via MCP no rodapé.',
        widgets: ['clock', 'logo'],
        logoAssetId: asset.id
      }
    });
    assert.equal(updatedFooter.config.footer.enabled, true);
    assert.equal(updatedFooter.config.footer.bannerText, 'Comunicado via MCP no rodapé.');
    assert.ok(updatedFooter.config.zones.some(z => z.id === 'footer' && z.height === 28));
    const framedAfterFooter = await data(write, 'get_campaign', { campaign_id: framed.id });
    assert.equal(framedAfterFooter.frame.footer.bannerText, 'Comunicado via MCP no rodapé.');
    const modularFooter = await data(write, 'configure_frame_footer', {
      campaign_id: framed.id,
      footer: {
        enabled: true,
        layoutStyle: 'modular',
        qrUrl: 'https://tecplayer.grupotec.dev.br',
        qrLabel: 'Acesse',
        blocks: [
          { type: 'ticker', row: 'top', widthPercent: 100, shape: 'flat', align: 'left', backgroundColor: '#12395B', textColor: '#FFFFFF', text: 'Notícias ao vivo no ticker' },
          { type: 'clock', row: 'bottom', widthPercent: 30, shape: 'diagonal-both', align: 'center', backgroundColor: '#17436B', textColor: '#FFFFFF' },
          { type: 'qrcode', row: 'bottom', widthPercent: 30, shape: 'rounded', align: 'center', backgroundColor: '#0E3A5E', textColor: '#FFFFFF', text: 'QR', qrUrl: 'https://tecplayer.grupotec.dev.br' },
          { type: 'logo', row: 'bottom', widthPercent: 40, shape: 'diagonal-left', align: 'center', backgroundColor: '#051322', textColor: '#FFFFFF' }
        ]
      }
    });
    assert.equal(modularFooter.config.footer.layoutStyle, 'modular');
    assert.equal(modularFooter.config.footer.blocks.length, 4);
    assert.equal(modularFooter.config.footer.blocks[0].type, 'ticker');
    assert.equal(modularFooter.config.footer.blocks[2].qrUrl, 'https://tecplayer.grupotec.dev.br/');
    const canvasFooter = await data(write, 'configure_frame_footer', {
      campaign_id: framed.id,
      footer: {
        enabled: true,
        layoutStyle: 'canvas',
        canvasLayers: [
          { id: 'bg', type: 'shape', x: 0, y: 0, width: 100, height: 100, zIndex: 1, clipShape: 'rect', backgroundColor: '#09223B' },
          { id: 'wedge', type: 'shape', x: 74, y: 34, width: 26, height: 66, zIndex: 2, clipShape: 'rising-wedge', backgroundColor: '#051322' },
          { id: 'msg', type: 'text', x: 4, y: 10, width: 68, height: 40, zIndex: 3, text: 'Criado livremente no Canva via MCP', align: 'left', textColor: '#FFFFFF' },
          { id: 'clk', type: 'clock', x: 16, y: 56, width: 20, height: 38, zIndex: 4, textColor: '#FFFFFF' },
          { id: 'qr', type: 'qrcode', x: 56, y: 56, width: 14, height: 38, zIndex: 5, text: 'App', qrUrl: 'https://tecplayer.grupotec.dev.br' }
        ]
      }
    });
    assert.equal(canvasFooter.config.footer.layoutStyle, 'canvas');
    assert.equal(canvasFooter.config.footer.canvasLayers.length, 5);
    assert.equal(canvasFooter.config.footer.canvasLayers[1].clipShape, 'rising-wedge');
    assert.equal(canvasFooter.config.footer.canvasLayers[4].qrUrl, 'https://tecplayer.grupotec.dev.br/');
    const link = await data(write, 'campaign_preview_link', { campaign_id: framed.id });
    assert.equal((await fetch(base + link.path)).status, 401);
    const page = await fetch(base + link.path, { headers: { Cookie: cookie } });
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes('Multi-frame'));
    const file = await fetch(base + link.path + '/media/' + asset.id, { headers: { Cookie: cookie } });
    assert.equal(file.status, 200);
    const preview = await data(write, 'preview_publication', { campaign_id: campaign.id, screen_ids: ['screen-test'] });
    assert.equal(preview.screens[0].unchanged, false);
    assert.ok((await call(write, 'publish_batch', { campaign_id: campaign.id, screen_ids: ['screen-test'], confirm: true })).body.error);
    assert.equal((await data(publish, 'publish_batch', { campaign_id: campaign.id, screen_ids: ['screen-test'], confirm: true })).screens[0].status, 'published');
    assert.equal((await data(publish, 'publish_batch', { campaign_id: campaign.id, screen_ids: ['screen-test'], confirm: true })).screens[0].status, 'unchanged');
    const insights = (await api(tokenPath, { scopes: ['insights:read'] })).body.token;
    assert.ok((await names(insights)).includes('screen_locations'));
    assert.equal((await data(insights, 'screen_locations', {})).gps_history, 'unavailable');
    assert.ok(await data(insights, 'screen_health', {}));
    assert.ok(await data(insights, 'remote_logs', { screen_id: 'screen-test' }));
    assert.ok(await data(insights, 'playback_report', { from: '2026-01-01', to: '2026-01-31' }));
    assert.ok((await call(write, 'schedule_item', { campaign_id: campaign.id, item_id: detail.items[0].id, schedule: { startDate: '2026-01-01' } })).body.result.isError);
    await data(publish, 'schedule_item', { campaign_id: campaign.id, item_id: detail.items[0].id, schedule: { startDate: '2026-01-01' }, confirm: true });
    await data(publish, 'schedule_campaign', { campaign_id: campaign.id, schedule: { startDate: '2026-01-01', endDate: '2026-01-31' }, confirm: true });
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

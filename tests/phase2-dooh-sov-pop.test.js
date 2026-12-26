'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');
const { get, run, nowIso } = require('../src/db');

test('Fase 2 DOOH: injeção SOV no manifesto, PoP auditável com campaign_id, auto-pausa por meta, link público PoP, alertas e MCP Lote 4', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const db = runtime.db;

  const client = () => {
    let cookie = '';
    return async (method, path, body, token) => {
      const res = await fetch(base + path, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: 'Bearer ' + token } : cookie ? { Cookie: cookie } : {})
        },
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
      if (setCookies.length) cookie = setCookies.map((v) => v.split(';')[0]).join('; ');
      return { status: res.status, body: await res.json().catch(() => ({})) };
    };
  };

  try {
    const tenant = client();
    const login = await tenant('POST', '/api/auth/login', { email: 'admin@cocacola.local', password: 'TechPlay123!' });
    assert.equal(login.status, 200);
    const orgId = login.body.user.organizationId || login.body.user.organization_id;
    const customerId = String(orgId).replace(/^customer-/, '');
    const stamp = nowIso();

    // Prepara tela ativa + playlist editorial (3 itens) + criativo de anúncio
    const license = await get(db, 'SELECT id FROM licenses WHERE owner_organization_id=? LIMIT 1', [orgId]);
    await run(db, "UPDATE licenses SET status='ACTIVE', allocated_organization_id=? WHERE id=?", [orgId, license.id]);
    const terminalId = crypto.randomUUID();
    const deviceUuid = 'dev-dooh-' + crypto.randomUUID().slice(0, 8);
    await run(db, `INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,'ACTIVE',?,?)`,
      [terminalId, customerId, orgId, license.id, 'TV Shopping Piso 1', stamp, stamp]);
    await run(db, `INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES(?,?,?,?,?,'TecPlay','Box','13','1.0.0','AUTHORIZED',?,?,?)`,
      [crypto.randomUUID(), customerId, orgId, terminalId, deviceUuid, stamp, stamp, stamp]);

    const playlistId = crypto.randomUUID();
    await run(db, `INSERT INTO playlists(id,organization_id,name,status,version,created_at,updated_at) VALUES(?,?,'Grade Editorial','ACTIVE',1,?,?)`,
      [playlistId, orgId, stamp, stamp]);
    for (let i = 1; i <= 3; i++) {
      const aId = crypto.randomUUID();
      await run(db, `INSERT INTO media_assets(id,organization_id,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,created_at,updated_at) VALUES(?,?,'IMAGE',?,?,'image/png',100,?,?,?)`,
        [aId, orgId, `editorial-${i}.png`, `fake/e-${i}.png`, `sha-ed-${i}`, stamp, stamp]);
      await run(db, `INSERT INTO playlist_items(id,playlist_id,media_asset_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,?,10,0,'main',?,?)`,
        [crypto.randomUUID(), playlistId, aId, i * 1000, stamp, stamp]);
    }
    const assignedAt = new Date(Date.now() - 60_000).toISOString();
    await run(db, `INSERT INTO terminal_playlist_assignments(id,organization_id,terminal_id,playlist_id,assigned_at,active) VALUES(?,?,?,?,?,1)`,
      [crypto.randomUUID(), orgId, terminalId, playlistId, assignedAt]);

    // Cria criativo do anunciante
    const adAssetId = crypto.randomUUID();
    await run(db, `INSERT INTO media_assets(id,organization_id,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,created_at,updated_at) VALUES(?,?,'IMAGE','anuncio-verao.png','fake/ad.png','image/png',120,'sha-ad',?,?)`,
      [adAssetId, orgId, stamp, stamp]);

    // 1. Cria campanha DOOH com SOV 25% e meta = 2 exibições (sem substituir a playlist editorial)
    const today = new Date().toISOString().slice(0, 10);
    const campRes = await tenant('POST', '/api/org/commercial/campaigns', {
      name: 'Campanha SOV Verão',
      status: 'ACTIVE',
      startDate: today,
      endDate: today,
      targetPlays: 2,
      sovPercent: 25,
      terminalIds: [terminalId]
    });
    assert.equal(campRes.status, 200);
    const campId = campRes.body.campaign.id;
    assert.equal(campRes.body.campaign.sov_percent, 25);

    // Envia material (fica PENDING_REVIEW) -> deve disparar alerta proativo no Dashboard
    const matRes = await tenant('POST', `/api/org/commercial/campaigns/${campId}/materials`, {
      title: 'Peça Verão 16:9',
      mediaAssetId: adAssetId
    });
    assert.equal(matRes.status, 200);
    const matId = matRes.body.material.id;

    const alertsRes = await tenant('GET', '/api/studio/dashboard-alerts');
    assert.equal(alertsRes.status, 200);
    assert.ok((alertsRes.body.campaigns || []).some((c) => c.id === campId && c.reason === 'PENDING_APPROVAL'), 'Dashboard deve alertar material pendente');

    // Aprova o material via MCP Lote 4 (exigindo confirm: true)
    const tokRes = await tenant('POST', '/api/remote/mcp/tokens', { scopes: ['campaigns:write', 'insights:read'] });
    assert.equal(tokRes.status, 200);
    const mcpToken = tokRes.body.token;

    const unconfReview = await tenant('POST', '/api/mcp', {
      jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name: 'review_ad_material', arguments: { campaign_id: campId, material_id: matId, decision: 'APPROVED' } }
    }, mcpToken);
    assert.equal(unconfReview.body.result?.isError, true);
    assert.equal(unconfReview.body.result?.content?.[0]?.text, 'CONFIRMATION_REQUIRED');

    const confReview = await tenant('POST', '/api/mcp', {
      jsonrpc: '2.0', id: 2, method: 'tools/call',
      params: { name: 'review_ad_material', arguments: { campaign_id: campId, material_id: matId, decision: 'APPROVED', confirm: true } }
    }, mcpToken);
    assert.ok(!confReview.body.result?.isError, JSON.stringify(confReview.body));

    // 2. Manifesto agora intercala automaticamente o criativo aprovado na playlist editorial
    const man1 = await (await fetch(base + `/api/player/manifest/${encodeURIComponent(deviceUuid)}`)).json();
    const adItems = (man1.manifest?.items || []).filter((it) => it.is_ad_insertion && it.campaign_id === campId);
    assert.ok(adItems.length >= 1, 'Manifesto deve conter inserção SOV da campanha ativa');
    assert.equal((man1.manifest?.items || []).filter((it) => !it.is_ad_insertion).length, 3, 'Itens editoriais devem ser preservados');

    // 3. Player reporta 2 exibições do anúncio injetado via batch -> grava campaign_id e bate a meta (auto-pausa)
    const adItemId = adItems[0].playlist_item_id;
    const nowPlay = new Date().toISOString();
    const batchRes = await fetch(base + '/api/player/playback/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceUuid,
        events: [
          { eventId: 'pop-1-' + crypto.randomUUID(), playlistId, playlistItemId: adItemId, mediaAssetId: adAssetId, campaignId: campId, durationSeconds: 15, playedAt: nowPlay },
          { eventId: 'pop-2-' + crypto.randomUUID(), playlistId, playlistItemId: adItemId, mediaAssetId: adAssetId, campaignId: campId, durationSeconds: 15, playedAt: nowPlay }
        ]
      })
    });
    assert.equal(batchRes.status, 200);
    const batchBody = await batchRes.json();
    assert.equal(batchBody.processed, 2);

    // Próximo manifesto NÃO injeta mais a campanha pois bateu target_plays (auto_pause_on_goal=1)
    const man2 = await (await fetch(base + `/api/player/manifest/${encodeURIComponent(deviceUuid)}`)).json();
    const adItemsAfterGoal = (man2.manifest?.items || []).filter((it) => it.is_ad_insertion && it.campaign_id === campId);
    assert.equal(adItemsAfterGoal.length, 0, 'Campanha deve auto-pausar injeção SOV ao atingir target_plays');

    // 4. Gera link público PoP via MCP Lote 4 e valida JSON + HTML + selo SHA-256 + revogação
    const mcpPopLink = await tenant('POST', '/api/mcp', {
      jsonrpc: '2.0', id: 3, method: 'tools/call',
      params: { name: 'generate_campaign_pop_link', arguments: { campaign_id: campId, confirm: true } }
    }, mcpToken);
    assert.ok(!mcpPopLink.body.result?.isError);
    const popLinkData = JSON.parse(mcpPopLink.body.result.content[0].text);
    assert.ok(popLinkData.public_url.startsWith('/pop/'));

    const pubJson = await (await fetch(base + popLinkData.api_url)).json();
    assert.equal(pubJson.report.reported_plays, 2);
    assert.equal(pubJson.report.attainment_pct, 100);
    assert.equal(pubJson.report.measurement_mode, 'CAMPAIGN_ID_AUDITED');
    assert.match(pubJson.report.integrity_sha256, /^[0-9a-f]{64}$/);

    const pubHtmlRes = await fetch(base + popLinkData.public_url);
    assert.equal(pubHtmlRes.status, 200);
    const pubHtml = await pubHtmlRes.text();
    assert.ok(pubHtml.includes(pubJson.report.integrity_sha256));
    assert.ok(pubHtml.includes('Campanha SOV Verão'));

    // MCP list_ad_campaigns e get_campaign_pop_report
    const mcpList = await tenant('POST', '/api/mcp', {
      jsonrpc: '2.0', id: 4, method: 'tools/call',
      params: { name: 'list_ad_campaigns', arguments: {} }
    }, mcpToken);
    assert.ok(JSON.parse(mcpList.body.result.content[0].text).campaigns.some((c) => c.id === campId && c.reported_plays === 2));

    // Revoga link público -> 404
    const revRes = await tenant('POST', `/api/org/commercial/campaigns/${campId}/pop-link`, { revoke: true });
    assert.equal(revRes.status, 200);
    assert.equal((await fetch(base + popLinkData.api_url)).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await runtime.close();
  }
});

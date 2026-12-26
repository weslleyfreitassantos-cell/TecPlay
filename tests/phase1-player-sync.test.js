'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');
const { get, run, nowIso } = require('../src/db');

test('Fase 1 Player Sync: server_time_ms no heartbeat, ETag/304 no manifesto e POST /api/player/playback/batch idempotente', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const db = runtime.db;

  try {
    const org = await get(db, "SELECT * FROM organizations WHERE type='CUSTOMER' LIMIT 1");
    const customerId = String(org.id).replace(/^customer-/, '');
    const stamp = nowIso();
    const deviceUuid = 'dev-phase1-' + crypto.randomUUID().slice(0, 8);
    const terminalId = crypto.randomUUID();
    const playlistId = crypto.randomUUID();
    const assetId = crypto.randomUUID();
    const itemId = crypto.randomUUID();

    const license = await get(db, 'SELECT id FROM licenses WHERE owner_organization_id=? LIMIT 1', [org.id]);
    assert.ok(license, 'Seed deve ter ao menos 1 licença');
    await run(db, "UPDATE licenses SET status='ACTIVE', allocated_organization_id=? WHERE id=?", [org.id, license.id]);
    await run(db, `INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,'ACTIVE',?,?)`,
      [terminalId, customerId, org.id, license.id, 'TV Fase 1', stamp, stamp]);
    await run(db, `INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES(?,?,?,?,?,'TecPlay','TVBox','13','1.0.0','AUTHORIZED',?,?,?)`,
      [crypto.randomUUID(), customerId, org.id, terminalId, deviceUuid, stamp, stamp, stamp]);
    await run(db, `INSERT INTO playlists(id,organization_id,name,status,version,created_at,updated_at) VALUES(?,?,'PL Fase 1','ACTIVE',1,?,?)`,
      [playlistId, org.id, stamp, stamp]);
    await run(db, `INSERT INTO media_assets(id,organization_id,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,created_at,updated_at) VALUES(?,?,'IMAGE','slide1.png','fake/s1.png','image/png',100,'2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',?,?)`,
      [assetId, org.id, stamp, stamp]);
    await run(db, `INSERT INTO playlist_items(id,playlist_id,media_asset_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,1000,10,0,'main',?,?)`,
      [itemId, playlistId, assetId, stamp, stamp]);
    const assignedAt = new Date(Date.now() - 60_000).toISOString();
    await run(db, `INSERT INTO terminal_playlist_assignments(id,organization_id,terminal_id,playlist_id,assigned_at,active) VALUES(?,?,?,?,?,1)`,
      [crypto.randomUUID(), org.id, terminalId, playlistId, assignedAt]);

    // 1. Heartbeat retorna server_time_ms válido
    const hbRes = await fetch(base + '/api/player/heartbeat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceUuid, appVersion: '1.0.0' })
    });
    assert.equal(hbRes.status, 200);
    const hbBody = await hbRes.json();
    assert.ok(Number.isFinite(hbBody.server_time_ms) && hbBody.server_time_ms > 1_700_000_000_000);

    // 2. Manifesto retorna ETag + server_time_ms e devolve 304 com If-None-Match
    const man1 = await fetch(base + `/api/player/manifest/${encodeURIComponent(deviceUuid)}`);
    assert.equal(man1.status, 200);
    const etag = man1.headers.get('etag');
    assert.ok(etag && etag.startsWith('W/"'), `ETag inválido: ${etag}`);
    const man1Body = await man1.json();
    assert.ok(man1Body.server_time_ms > 1_700_000_000_000);

    const man2 = await fetch(base + `/api/player/manifest/${encodeURIComponent(deviceUuid)}`, {
      headers: { 'If-None-Match': etag }
    });
    assert.equal(man2.status, 304);
    assert.ok(Number(man2.headers.get('x-server-time-ms')) > 1_700_000_000_000);

    // 3. Playback batch: processa novos, deduplica repetidos e descarta inválidos sem abortar lote
    const ev1 = 'batch-ev-1-' + crypto.randomUUID();
    const ev2 = 'batch-ev-2-' + crypto.randomUUID();
    const evBad = 'batch-ev-bad-' + crypto.randomUUID();
    const playedAt = new Date().toISOString();
    const batch1 = await fetch(base + '/api/player/playback/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceUuid,
        events: [
          { eventId: ev1, playlistId, playlistItemId: itemId, mediaAssetId: assetId, durationSeconds: 10, playedAt },
          { eventId: ev2, playlistId, playlistItemId: itemId, mediaAssetId: assetId, durationSeconds: 15, playedAt },
          { eventId: evBad, playlistId, playlistItemId: itemId, mediaAssetId: assetId, durationSeconds: 10, playedAt: '1970-01-01T00:00:00.000Z' }
        ]
      })
    });
    assert.equal(batch1.status, 200);
    const b1 = await batch1.json();
    assert.equal(b1.processed, 2);
    assert.equal(b1.failed, 1);
    assert.deepEqual(b1.accepted_ids, [ev1, ev2]);
    assert.deepEqual(b1.dropped_ids, [evBad]);

    // Reenvio dos mesmos eventos -> 100% deduplicados
    const batch2 = await fetch(base + '/api/player/playback/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceUuid,
        events: [
          { eventId: ev1, playlistId, playlistItemId: itemId, mediaAssetId: assetId, durationSeconds: 10, playedAt }
        ]
      })
    });
    assert.equal(batch2.status, 200);
    const b2 = await batch2.json();
    assert.equal(b2.processed, 0);
    assert.equal(b2.duplicates, 1);
    assert.deepEqual(b2.accepted_ids, [ev1]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await runtime.close();
  }
});

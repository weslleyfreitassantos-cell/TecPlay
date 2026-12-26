'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const { createApp } = require('../src/server');
const { get, run, nowIso } = require('../src/db');

async function login(base, email, password = 'TechPlay123!') {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  assert.equal(res.status, 200);
  return (res.headers.get('set-cookie') || '').split(';')[0];
}

test('Issue #227: Confiabilidade de eventos, deduplicação por empresa, fuso America/Sao_Paulo e LEFT JOIN em tela removida', async () => {
  const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-227-'));
  const runtime = await createApp({ dbPath: ':memory:', mediaRoot: mediaDir, sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const db = runtime.db;

  try {
    const cookie1 = await login(base, 'admin@cocacola.local');
    const org1 = await get(db, "SELECT * FROM organizations WHERE type='CUSTOMER' ORDER BY created_at LIMIT 1");
    const customer1 = String(org1.id).replace(/^customer-/, '');
    const stamp = nowIso();
    const lic1 = await get(db, 'SELECT id FROM licenses WHERE owner_organization_id=? LIMIT 1', [org1.id]);
    await run(db, "UPDATE licenses SET status='ACTIVE', allocated_organization_id=?, valid_until=? WHERE id=?",
      [org1.id, new Date(Date.now() + 86_400_000).toISOString(), lic1.id]);

    const term1 = crypto.randomUUID();
    const dev1Uuid = 'dev227-1-' + crypto.randomUUID().slice(0, 6);
    const pl1 = crypto.randomUUID();
    const asset1 = crypto.randomUUID();
    const item1 = crypto.randomUUID();
    await run(db, `INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,'ACTIVE',?,?)`,
      [term1, customer1, org1.id, lic1.id, 'TV Relatório BRT', stamp, stamp]);
    await run(db, `INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES(?,?,?,?,?,'TecPlay','Box','13','1.0.0','AUTHORIZED',?,?,?)`,
      [crypto.randomUUID(), customer1, org1.id, term1, dev1Uuid, stamp, stamp, stamp]);
    await run(db, `INSERT INTO playlists(id,organization_id,name,status,version,created_at,updated_at) VALUES(?,?,'PL 227','ACTIVE',1,?,?)`,
      [pl1, org1.id, stamp, stamp]);
    await run(db, `INSERT INTO media_assets(id,organization_id,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,created_at,updated_at) VALUES(?,?,'IMAGE','spot227.png','spot227.png','image/png',12,'sha227-1',?,?)`,
      [asset1, org1.id, stamp, stamp]);
    await run(db, `INSERT INTO playlist_items(id,playlist_id,media_asset_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,1000,15,0,'main',?,?)`,
      [item1, pl1, asset1, stamp, stamp]);
    await run(db, `INSERT INTO terminal_playlist_assignments(id,organization_id,terminal_id,playlist_id,assigned_at,active) VALUES(?,?,?,?,?,1)`,
      [crypto.randomUUID(), org1.id, term1, pl1, '2026-12-01T00:00:00.000Z']);

    // 1. Enviar lote com evento às 2026-12-26T01:30:00.000Z (= 2026-12-25 22:30:00 America/Sao_Paulo)
    const sharedEventId = 'evt-shared-cross-org-227';
    const batch1 = await fetch(`${base}/api/player/playback/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceUuid: dev1Uuid,
        events: [
          {
            eventId: sharedEventId,
            playlistId: pl1,
            mediaAssetId: asset1,
            mediaOriginalFilename: 'spot227.png',
            mediaType: 'IMAGE',
            playlistName: 'PL 227',
            durationSeconds: 15,
            playedAt: '2026-12-26T01:30:00.000Z'
          },
          // Duplicado no mesmo lote para a mesma empresa
          {
            eventId: sharedEventId,
            playlistId: pl1,
            mediaAssetId: asset1,
            mediaOriginalFilename: 'spot227.png',
            mediaType: 'IMAGE',
            playlistName: 'PL 227',
            durationSeconds: 15,
            playedAt: '2026-12-26T01:30:00.000Z'
          }
        ]
      })
    });
    assert.equal(batch1.status, 200);
    const b1 = await batch1.json();
    assert.equal(b1.processed, 1);
    assert.equal(b1.duplicates, 1);
    assert.equal(b1.accepted_ids.length, 2);

    // 2. Segunda empresa usando o MESMO client_event_id deve ser aceita (deduplicação escopada por empresa)
    const cust2 = crypto.randomUUID();
    const org2 = `customer-${cust2}`;
    const lic2 = crypto.randomUUID();
    const term2 = crypto.randomUUID();
    const dev2Uuid = 'dev227-2-' + crypto.randomUUID().slice(0, 6);
    const pl2 = crypto.randomUUID();
    const asset2 = crypto.randomUUID();
    const item2 = crypto.randomUUID();
    await run(db, `INSERT INTO customers(id,name,slug,status,created_at,updated_at) VALUES(?,'Empresa 227 B',?,'ACTIVE',?,?)`, [cust2, 'emp-227-' + cust2.slice(0, 6), stamp, stamp]);
    await run(db, `INSERT INTO organizations(id,name,type,status,created_at,updated_at) VALUES(?,'Empresa 227 B','CUSTOMER','ACTIVE',?,?)`, [org2, stamp, stamp]);
    await run(db, `INSERT INTO licenses(id,customer_id,owner_organization_id,allocated_organization_id,license_number,status,valid_until,created_at,updated_at) VALUES(?,?,?,?,?,'ACTIVE',?,?,?)`,
      [lic2, cust2, org2, org2, 'LIC-227-B-' + crypto.randomUUID().slice(0, 6), new Date(Date.now() + 86_400_000).toISOString(), stamp, stamp]);
    await run(db, `INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,'ACTIVE',?,?)`,
      [term2, cust2, org2, lic2, 'TV Org 2', stamp, stamp]);
    await run(db, `INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES(?,?,?,?,?,'TecPlay','Box','13','1.0.0','AUTHORIZED',?,?,?)`,
      [crypto.randomUUID(), cust2, org2, term2, dev2Uuid, stamp, stamp, stamp]);
    await run(db, `INSERT INTO playlists(id,organization_id,name,status,version,created_at,updated_at) VALUES(?,?,'PL 227 B','ACTIVE',1,?,?)`,
      [pl2, org2, stamp, stamp]);
    await run(db, `INSERT INTO media_assets(id,organization_id,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,created_at,updated_at) VALUES(?,?,'IMAGE','spotB.png','spotB.png','image/png',12,'sha227-2',?,?)`,
      [asset2, org2, stamp, stamp]);
    await run(db, `INSERT INTO playlist_items(id,playlist_id,media_asset_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,1000,10,0,'main',?,?)`,
      [item2, pl2, asset2, stamp, stamp]);
    await run(db, `INSERT INTO terminal_playlist_assignments(id,organization_id,terminal_id,playlist_id,assigned_at,active) VALUES(?,?,?,?,?,1)`,
      [crypto.randomUUID(), org2, term2, pl2, '2026-12-01T00:00:00.000Z']);

    const batch2 = await fetch(`${base}/api/player/playback/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceUuid: dev2Uuid,
        events: [{
          eventId: sharedEventId,
          mediaAssetId: asset2,
          mediaOriginalFilename: 'spotB.png',
          mediaType: 'IMAGE',
          durationSeconds: 10,
          playedAt: '2026-12-26T01:30:00.000Z'
        }]
      })
    });
    assert.equal(batch2.status, 200);
    const b2 = await batch2.json();
    assert.equal(b2.processed, 1, 'Mesmo client_event_id em outra empresa deve ser aceito sem colisão');
    assert.equal(b2.duplicates, 0);

    // 3. Validar fuso horário America/Sao_Paulo:
    //    2026-12-26T01:30:00.000Z pertence ao dia 2026-12-25 (22:30 BRT), NÃO a 2026-12-26
    const repDay25 = await fetch(`${base}/api/studio/reports/playback?from=2026-12-25&to=2026-12-25`, { headers: { Cookie: cookie1 } });
    assert.equal(repDay25.status, 200);
    const r25 = await repDay25.json();
    assert.equal(Number(r25.summary.total_plays), 1);
    assert.equal(r25.days.length, 1);
    assert.equal(r25.days[0].day, '2026-12-25');
    assert.equal(r25.hour_counts[22].play_count, 1);

    const repDay26 = await fetch(`${base}/api/studio/reports/playback?from=2026-12-26&to=2026-12-26`, { headers: { Cookie: cookie1 } });
    assert.equal(repDay26.status, 200);
    const r26 = await repDay26.json();
    assert.equal(Number(r26.summary.total_plays), 0, 'Evento 22:30 BRT do dia 25 não deve vazar para o dia 26');

    // 4. Excluir terminal e provar que playbackReport mantém events, terminals e summary coerentes (LEFT JOIN)
    await run(db, 'DELETE FROM devices WHERE terminal_id=?', [term1]);
    await run(db, 'DELETE FROM terminals WHERE id=?', [term1]);
    const repAfterDel = await fetch(`${base}/api/studio/reports/playback?from=2026-12-25&to=2026-12-25`, { headers: { Cookie: cookie1 } });
    assert.equal(repAfterDel.status, 200);
    const rDel = await repAfterDel.json();
    assert.equal(Number(rDel.summary.total_plays), 1);
    assert.equal(rDel.events.length, 1, 'Evento preservado deve continuar visível após exclusão da tela');
    assert.equal(rDel.terminals.length, 1, 'Agregado por tela deve preservar o registro com fallback de ID');
    assert.equal(rDel.terminals[0].terminal_id, term1);
  } finally {
    await new Promise((r) => server.close(r));
    await runtime.close();
    fs.rmSync(mediaDir, { recursive: true, force: true });
  }
});

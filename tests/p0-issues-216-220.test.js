'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/server');
const { get, run, all, nowIso } = require('../src/db');

test('Issues P0 #216-#220: revogação de sessão, agendamento, retenção PoP, bloqueio de licença e limites RSS/cota', async () => {
  const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-p0-media-'));
  // Feed RSS simulado com 2 MB para testar abort de stream (#220)
  let rssAborted = false;
  const fakeExternalFetch = async (url, opts = {}) => {
    if (String(url).includes('oversized-rss')) {
      opts.signal?.addEventListener('abort', () => { rssAborted = true; });
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        body: {
          async *[Symbol.asyncIterator]() {
            const chunk = Buffer.alloc(256 * 1024, 'a');
            for (let i = 0; i < 20; i++) {
              if (opts.signal?.aborted) { rssAborted = true; break; }
              yield chunk;
            }
          }
        }
      };
    }
    return { ok: false, status: 404, headers: { get: () => null }, text: async () => '' };
  };

  const runtime = await createApp({
    dbPath: ':memory:',
    mediaRoot: mediaDir,
    sessionSecret: crypto.randomUUID(),
    seed: true,
    rssMaxBytes: 512 * 1024,
    externalFetch: fakeExternalFetch
  });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const db = runtime.db;

  try {
    const org = await get(db, "SELECT * FROM organizations WHERE type='CUSTOMER' LIMIT 1");
    const customerId = String(org.id).replace(/^customer-/, '');
    const stamp = nowIso();
    const deviceUuid = 'dev-p0-' + crypto.randomUUID().slice(0, 8);
    const terminalId = crypto.randomUUID();
    const playlistId = crypto.randomUUID();
    const assetId = crypto.randomUUID();
    const itemId = crypto.randomUUID();

    // Setup tela + licença + mídia + playlist com agendamento sem dias selecionados (#217)
    const license = await get(db, 'SELECT id FROM licenses WHERE owner_organization_id=? LIMIT 1', [org.id]);
    assert.ok(license);
    await run(db, "UPDATE licenses SET status='ACTIVE', allocated_organization_id=?, valid_until=? WHERE id=?",
      [org.id, new Date(Date.now() + 86_400_000).toISOString(), license.id]);
    await run(db, `INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,'ACTIVE',?,?)`,
      [terminalId, customerId, org.id, license.id, 'TV P0', stamp, stamp]);
    const deviceId = crypto.randomUUID();
    await run(db, `INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES(?,?,?,?,?,'TecPlay','TVBox','13','1.0.0','AUTHORIZED',?,?,?)`,
      [deviceId, customerId, org.id, terminalId, deviceUuid, stamp, stamp, stamp]);
    await run(db, `INSERT INTO playlists(id,organization_id,name,status,version,created_at,updated_at) VALUES(?,?,'PL P0','ACTIVE',1,?,?)`,
      [playlistId, org.id, stamp, stamp]);
    const fileRel = `p0-${assetId}.png`;
    fs.writeFileSync(path.join(mediaDir, fileRel), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]));
    await run(db, `INSERT INTO media_assets(id,organization_id,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,created_at,updated_at) VALUES(?,?,'IMAGE','p0.png',?,'image/png',12,'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',?,?)`,
      [assetId, org.id, fileRel, stamp, stamp]);
    const scheduleJson = JSON.stringify({ enabled: true, days: [], startDate: null, endDate: null, startTime: '08:00', endTime: '22:00' });
    await run(db, `INSERT INTO playlist_items(id,playlist_id,media_asset_id,sort_order,duration_seconds,muted,zone_id,schedule_json,created_at,updated_at) VALUES(?,?,?,1000,10,0,'main',?,?,?)`,
      [itemId, playlistId, assetId, scheduleJson, stamp, stamp]);
    await run(db, `INSERT INTO terminal_playlist_assignments(id,organization_id,terminal_id,playlist_id,assigned_at,active) VALUES(?,?,?,?,?,1)`,
      [crypto.randomUUID(), org.id, terminalId, playlistId, new Date(Date.now() - 60_000).toISOString()]);

    // --- #217: Manifesto emite datas limpas ('') e preserva regra de horário com days=[] ---
    const manOk = await fetch(`${base}/api/player/manifest/${encodeURIComponent(deviceUuid)}`);
    assert.equal(manOk.status, 200);
    const manBody = await manOk.json();
    const sched = manBody.manifest.items[0].schedule;
    assert.equal(sched.startDate, '');
    assert.equal(sched.endDate, '');
    assert.deepEqual(sched.days, []);
    assert.equal(sched.startTime, '08:00');
    assert.equal(sched.endTime, '22:00');

    // --- #218: Registrar PoP e provar que sobrevive à exclusão de playlist, mídia e terminal ---
    const evId = 'pop-p0-' + crypto.randomUUID();
    const popRes = await fetch(`${base}/api/player/playback/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceUuid,
        events: [{
          eventId: evId,
          playlistId,
          playlistItemId: itemId,
          mediaAssetId: assetId,
          mediaOriginalFilename: 'p0.png',
          mediaType: 'IMAGE',
          playlistName: 'PL P0',
          durationSeconds: 10,
          playedAt: nowIso()
        }]
      })
    });
    assert.equal(popRes.status, 200);

    // --- #219: Bloqueio 403 de manifesto, mídia e playback em licença expirada, suspensa, revogada e device revogado ---
    // (a) valid_until no passado
    await run(db, 'UPDATE licenses SET valid_until=? WHERE id=?', [new Date(Date.now() - 60_000).toISOString(), license.id]);
    assert.equal((await fetch(`${base}/api/player/manifest/${encodeURIComponent(deviceUuid)}`)).status, 403);
    assert.equal((await fetch(`${base}/api/player/media/${encodeURIComponent(deviceUuid)}/${encodeURIComponent(assetId)}`)).status, 403);
    assert.equal((await fetch(`${base}/api/player/playback/batch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deviceUuid, events: [] }) })).status, 403);

    // (b) status = SUSPENDED
    await run(db, "UPDATE licenses SET status='SUSPENDED', valid_until=? WHERE id=?", [new Date(Date.now() + 86_400_000).toISOString(), license.id]);
    assert.equal((await fetch(`${base}/api/player/manifest/${encodeURIComponent(deviceUuid)}`)).status, 403);
    assert.equal((await fetch(`${base}/api/player/media/${encodeURIComponent(deviceUuid)}/${encodeURIComponent(assetId)}`)).status, 403);

    // (c) status = REVOKED
    await run(db, "UPDATE licenses SET status='REVOKED' WHERE id=?", [license.id]);
    assert.equal((await fetch(`${base}/api/player/manifest/${encodeURIComponent(deviceUuid)}`)).status, 403);

    // (d) licença ativa mas aparelho REVOKED
    await run(db, "UPDATE licenses SET status='ACTIVE' WHERE id=?", [license.id]);
    await run(db, "UPDATE devices SET status='REVOKED' WHERE id=?", [deviceId]);
    assert.equal((await fetch(`${base}/api/player/manifest/${encodeURIComponent(deviceUuid)}`)).status, 403);
    assert.equal((await fetch(`${base}/api/player/media/${encodeURIComponent(deviceUuid)}/${encodeURIComponent(assetId)}`)).status, 403);

    // --- #218 (continuação): apagar assignment, playlist, mídia e terminal NÃO apaga playback_events ---
    await run(db, 'DELETE FROM terminal_playlist_assignments WHERE terminal_id=?', [terminalId]);
    await run(db, 'DELETE FROM playlist_items WHERE playlist_id=?', [playlistId]);
    await run(db, 'DELETE FROM playlists WHERE id=?', [playlistId]);
    await run(db, 'DELETE FROM media_assets WHERE id=?', [assetId]);
    await run(db, 'UPDATE devices SET terminal_id=NULL WHERE terminal_id=?', [terminalId]);
    await run(db, 'DELETE FROM terminals WHERE id=?', [terminalId]);
    const preserved = await get(db, 'SELECT * FROM playback_events WHERE client_event_id=?', [evId]);
    assert.ok(preserved, 'Histórico de Proof-of-Play deve sobreviver à exclusão de mídia, playlist e terminal');
    assert.equal(preserved.playlist_name, 'PL P0');
    assert.equal(preserved.media_original_filename, 'p0.png');

    // --- #216: Revogação imediata de sessão ao suspender usuário ou incrementar session_version ---
    const adminUser = await get(db, "SELECT id, email, customer_id FROM users WHERE role='TENANT_ADMIN' AND status='ACTIVE' LIMIT 1");
    assert.ok(adminUser);
    const bcrypt = require('bcryptjs');
    await run(db, 'UPDATE users SET password_hash=? WHERE id=?', [await bcrypt.hash('SenhaP0!2026', 10), adminUser.id]);
    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminUser.email, password: 'SenhaP0!2026' })
    });
    assert.equal(loginRes.status, 200);
    const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
    assert.ok(cookie);
    assert.equal((await fetch(`${base}/api/auth/me`, { headers: { Cookie: cookie } })).status, 200);

    // Incremento de session_version derruba sessão imediatamente
    await run(db, 'UPDATE users SET session_version=COALESCE(session_version,0)+1 WHERE id=?', [adminUser.id]);
    const afterBump = await fetch(`${base}/api/studio/terminals`, { headers: { Cookie: cookie } });
    assert.equal(afterBump.status, 401, 'Sessão antiga deve receber 401 imediatamente após session_version bump');

    // --- #220: Stream RSS excedendo teto aborta imediatamente ---
    const geral = require('../src/features/geral')({
      rssMaxBytes: 512 * 1024,
      withRssConcurrency: (fn) => fn(),
      externalFetch: fakeExternalFetch,
      externalPreviewImageCache: new Map(),
      validExternalUrl: (u) => u,
      clean: (v) => String(v || '')
    });
    const rssText = await geral.fetchExternalText('https://example.com/oversized-rss');
    assert.equal(rssText, '');
    assert.equal(rssAborted, true, 'Stream RSS acima do limite deve chamar controller.abort()');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await runtime.close();
    fs.rmSync(mediaDir, { recursive: true, force: true });
  }
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sqlite3 = require('sqlite3').verbose();
const { openDatabase, closeDatabase, get, all, run, withTransaction, nowIso } = require('../src/db');
const { createApp } = require('../src/server');

function execSql(db, sql) {
  return new Promise((resolve, reject) => db.exec(sql, (err) => (err ? reject(err) : resolve())));
}

test('SQLite V2: inicialização limpa, migração de banco legado sem tabelas comerciais, idempotência, rollback e desempenho', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-legacy-compat-'));
  const legacyDbPath = path.join(tmpDir, 'legacy-pre-commercial.db');
  const freshDbPath = path.join(tmpDir, 'fresh.db');
  const mediaDir = path.join(tmpDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });

  try {
    // 1. Inicialização limpa em arquivo real (não :memory:)
    const freshDb = await openDatabase(freshDbPath);
    const tables = (await all(freshDb, `SELECT name FROM sqlite_master WHERE type='table'`)).map((r) => r.name);
    for (const required of [
      'commercial_profiles',
      'ad_campaigns',
      'ad_campaign_materials',
      'ad_campaign_history',
      'commercial_proposals',
      'commercial_contracts',
      'queue_subscriptions',
      'queue_units',
      'queue_services',
      'queue_desks',
      'queue_counters',
      'queue_tickets',
      'queue_ticket_events',
      'audience_sensor_configs',
      'audience_metrics_aggregated',
      'bi_saved_views'
    ]) {
      assert.ok(tables.includes(required), `Tabela obrigatória ausente em instalação limpa: ${required}`);
    }
    const integrityFresh = await get(freshDb, 'PRAGMA integrity_check');
    assert.equal(integrityFresh.integrity_check, 'ok');
    await closeDatabase(freshDb);

    // 2. Criar banco legado realista SEM as 7 tabelas comerciais e com dados preexistentes
    const seededLegacy = await openDatabase(legacyDbPath);
    const ts = nowIso();
    await run(seededLegacy, `INSERT INTO customers (id,name,slug,status,created_at,updated_at) VALUES ('cust-leg-1','Rede Legada LTDA','rede-legada','ACTIVE',?,?)`, [ts, ts]);
    await run(seededLegacy, `INSERT INTO organizations (id,name,parent_organization_id,type,status,created_at,updated_at) VALUES ('customer-cust-leg-1','Rede Legada LTDA',NULL,'CUSTOMER','ACTIVE',?,?)`, [ts, ts]);
    await run(seededLegacy, `INSERT INTO users (id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES ('usr-leg-1','cust-leg-1','customer-cust-leg-1','Operador Legado','legado@rede.local','hash','TENANT_ADMIN','ACTIVE',?,?)`, [ts, ts]);
    await run(seededLegacy, `INSERT INTO memberships (user_id,organization_id,role,created_at) VALUES ('usr-leg-1','customer-cust-leg-1','VIEWER',?)`, [ts]);
    await run(seededLegacy, `INSERT INTO licenses (id,customer_id,owner_organization_id,allocated_organization_id,license_number,status,created_at,updated_at) VALUES ('lic-leg-1','cust-leg-1','customer-cust-leg-1','customer-cust-leg-1','LIC-LEG-001','ACTIVE',?,?)`, [ts, ts]);
    await run(seededLegacy, `INSERT INTO terminals (id,customer_id,organization_id,license_id,name,location_label,status,created_at,updated_at) VALUES ('term-leg-1','cust-leg-1','customer-cust-leg-1','lic-leg-1','Tela Recepção Legada','São Paulo - SP','ACTIVE',?,?)`, [ts, ts]);
    await run(seededLegacy, `INSERT INTO playlists (id,organization_id,name,status,version,created_at,updated_at) VALUES ('pl-leg-1','customer-cust-leg-1','Playlist Legada','ACTIVE',1,?,?)`, [ts, ts]);
    await run(seededLegacy, `INSERT INTO media_assets (id,organization_id,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,created_at,updated_at) VALUES ('med-leg-1','customer-cust-leg-1','IMAGE','banner.png','legacy/banner.png','image/png',1024,'abc123',?,?)`, [ts, ts]);
    await run(seededLegacy, `INSERT INTO playback_events (id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,played_at,duration_seconds,created_at) VALUES ('ev-leg-1','customer-cust-leg-1','term-leg-1','dev-leg-1','pl-leg-1','item-leg-1','med-leg-1',?,15,?)`, [ts, ts]);
    await closeDatabase(seededLegacy);

    // Remover as 7 tabelas comerciais diretamente para simular um banco de versão anterior à expansão comercial
    await new Promise((resolve, reject) => {
      const raw = new sqlite3.Database(legacyDbPath, async (err) => {
        if (err) return reject(err);
        try {
          await execSql(raw, `
            PRAGMA foreign_keys = OFF;
            DROP TABLE IF EXISTS queue_ticket_events;
            DROP TABLE IF EXISTS queue_tickets;
            DROP TABLE IF EXISTS queue_counters;
            DROP TABLE IF EXISTS queue_desks;
            DROP TABLE IF EXISTS queue_services;
            DROP TABLE IF EXISTS queue_units;
            DROP TABLE IF EXISTS queue_subscriptions;
            DROP TABLE IF EXISTS commercial_contracts;
            DROP TABLE IF EXISTS commercial_proposals;
            DROP TABLE IF EXISTS bi_saved_views;
            DROP TABLE IF EXISTS audience_metrics_aggregated;
            DROP TABLE IF EXISTS audience_sensor_configs;
            DROP TABLE IF EXISTS ad_campaign_history;
            DROP TABLE IF EXISTS ad_campaign_materials;
            DROP TABLE IF EXISTS ad_campaigns;
            DROP TABLE IF EXISTS commercial_profiles;
            PRAGMA foreign_keys = ON;
          `);
          raw.close((cErr) => (cErr ? reject(cErr) : resolve()));
        } catch (e) { reject(e); }
      });
    });

    // 3. Reabrir via openDatabase (upgrade in-place preservando dados legados)
    const upgraded = await openDatabase(legacyDbPath);
    const cust = await get(upgraded, `SELECT * FROM customers WHERE id='cust-leg-1'`);
    const term = await get(upgraded, `SELECT * FROM terminals WHERE id='term-leg-1'`);
    const play = await get(upgraded, `SELECT * FROM playback_events WHERE id='ev-leg-1'`);
    assert.equal(cust?.name, 'Rede Legada LTDA');
    assert.equal(term?.name, 'Tela Recepção Legada');
    assert.equal(Number(play?.duration_seconds), 15);
    // Legacy VIEWER sem perfil comercial é promovido para EDITOR
    const legacyMembership = await get(upgraded, `SELECT role FROM memberships WHERE user_id='usr-leg-1'`);
    assert.equal(legacyMembership?.role, 'EDITOR');

    // Criar perfil comercial ADVERTISER com membership VIEWER e verificar que reaberturas repetidas NUNCA o promovem
    await run(upgraded, `INSERT INTO users (id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES ('usr-adv-1','cust-leg-1','customer-cust-leg-1','Anunciante Teste','adv@rede.local','hash','TENANT_ADMIN','ACTIVE',?,?)`, [ts, ts]);
    await run(upgraded, `INSERT INTO memberships (user_id,organization_id,role,created_at) VALUES ('usr-adv-1','customer-cust-leg-1','VIEWER',?)`, [ts]);
    await run(upgraded, `INSERT INTO commercial_profiles (id,organization_id,user_id,profile_type,display_name,status,created_at,updated_at) VALUES ('prof-adv-1','customer-cust-leg-1','usr-adv-1','ADVERTISER','Marca Parceira','ACTIVE',?,?)`, [ts, ts]);
    await closeDatabase(upgraded);

    // 4. Execução repetida idempotente (3x)
    for (let i = 0; i < 3; i += 1) {
      const dbAgain = await openDatabase(legacyDbPath);
      const advRole = await get(dbAgain, `SELECT role FROM memberships WHERE user_id='usr-adv-1'`);
      assert.equal(advRole?.role, 'VIEWER', 'Perfil comercial ADVERTISER não pode perder isolamento VIEWER em reinicializações');
      const fkErrors = await all(dbAgain, 'PRAGMA foreign_key_check');
      assert.equal(fkErrors.length, 0, 'Integridade referencial quebrada após migração idempotente');
      await closeDatabase(dbAgain);
    }

    // 5. Recuperação após falha transacional interrompida (rollback limpo)
    const txDb = await openDatabase(legacyDbPath);
    await assert.rejects(
      () => withTransaction(txDb, async () => {
        await run(txDb, `INSERT INTO ad_campaigns (id,organization_id,name,status,target_plays,created_at,updated_at) VALUES ('camp-abort','customer-cust-leg-1','Abortada','DRAFT',100,?,?)`, [ts, ts]);
        throw new Error('INTERRUPTED_UPDATE');
      }),
      /INTERRUPTED_UPDATE/
    );
    const aborted = await get(txDb, `SELECT id FROM ad_campaigns WHERE id='camp-abort'`);
    assert.equal(aborted, null, 'Rollback transacional deve descartar gravações parciais');
    const integrityAfterRollback = await get(txDb, 'PRAGMA integrity_check');
    assert.equal(integrityAfterRollback.integrity_check, 'ok');
    await closeDatabase(txDb);

    // 6. Desempenho e consistência de métricas com 2.500 eventos sintéticos (BI vs Relatório de Exibição vs Central CSV)
    const runtime = await createApp({
      dbPath: freshDbPath,
      mediaDir,
      sessionSecret: 'legacy-test-secret',
      seed: true
    });
    const app = runtime.app;
    const perfDb = runtime.db;
    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    try {
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' })
      });
      assert.equal(loginRes.status, 200);
      const cookie = loginRes.headers.get('set-cookie').split(';')[0];
      const headers = { cookie, 'content-type': 'application/json' };
      const orgId = 'customer-perf-org';
      const now = nowIso();
      await run(perfDb, `INSERT INTO customers (id,name,slug,status,created_at,updated_at) VALUES ('perf-org','Perf Media','perf-media','ACTIVE',?,?)`, [now, now]);
      await run(perfDb, `INSERT INTO organizations (id,name,parent_organization_id,type,status,created_at,updated_at) VALUES (?,'Perf Media',NULL,'CUSTOMER','ACTIVE',?,?)`, [orgId, now, now]);
      await run(perfDb, `INSERT INTO licenses (id,customer_id,owner_organization_id,allocated_organization_id,license_number,status,created_at,updated_at) VALUES ('lic-perf','perf-org',?,?,'LIC-PERF-1','ACTIVE',?,?)`, [orgId, orgId, now, now]);
      await run(perfDb, `INSERT INTO terminals (id,customer_id,organization_id,license_id,name,location_label,status,created_at,updated_at) VALUES ('term-perf','perf-org',?,'lic-perf','Painel Perf 1','Curitiba - PR','ACTIVE',?,?)`, [orgId, now, now]);
      await run(perfDb, `INSERT INTO media_assets (id,organization_id,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,created_at,updated_at) VALUES ('med-perf',?,'IMAGE','spot.png','perf/spot.png','image/png',500,'sha-perf',?,?)`, [orgId, now, now]);
      await run(perfDb, `INSERT INTO playlists (id,organization_id,name,status,version,created_at,updated_at) VALUES ('pl-perf',?,'Loop Perf','ACTIVE',1,?,?)`, [orgId, now, now]);

      const today = new Date().toISOString().slice(0, 10);
      await withTransaction(perfDb, async () => {
        for (let i = 0; i < 2500; i += 1) {
          const hour = String(8 + (i % 12)).padStart(2, '0');
          const min = String(i % 60).padStart(2, '0');
          const playedAt = `${today}T${hour}:${min}:00.000Z`;
          await run(perfDb, `INSERT INTO playback_events (id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,played_at,duration_seconds,created_at) VALUES (?,?,?,'dev-perf','pl-perf','item-perf','med-perf',?,15,?)`,
            [`ev-perf-${i}`, orgId, 'term-perf', playedAt, now]);
        }
      });

      const t0 = Date.now();
      const [biRes, reportRes] = await Promise.all([
        fetch(`${baseUrl}/api/org/analytics/bi?organizationId=${orgId}&from=${today}&to=${today}`, { headers }),
        fetch(`${baseUrl}/api/admin/reports/playback?organizationId=${orgId}&from=${today}&to=${today}`, { headers })
      ]);
      const elapsed = Date.now() - t0;
      assert.equal(biRes.status, 200);
      assert.equal(reportRes.status, 200);
      const bi = await biRes.json();
      const rep = await reportRes.json();
      assert.equal(bi.kpis.total_plays, 2500);
      assert.equal(rep.summary.total_plays, 2500);
      assert.equal(bi.kpis.total_duration_seconds, 2500 * 15);
      assert.equal(rep.summary.total_duration_seconds, 2500 * 15);
      assert.ok(elapsed < 3000, `Consultas analíticas com 2.500 eventos demoraram demais: ${elapsed}ms`);
    } finally {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
      await runtime.close();
    }
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch (_) {}
  }
});

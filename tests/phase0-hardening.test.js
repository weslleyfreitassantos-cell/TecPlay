'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');
const { get, run, nowIso } = require('../src/db');
const { resolveEditorialLiveData } = require('../src/shared/editorial-live-data');

test('Fase 0 P0: healthcheck DB, clima Open-Meteo, IDOR comercial, shared double-validate e fila 80+ >60 senhas', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const db = runtime.db;

  const client = () => {
    let cookie = '';
    return async (method, path, body) => {
      const res = await fetch(base + path, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(cookie ? { Cookie: cookie } : {})
        },
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
      if (setCookies.length) cookie = setCookies.map((v) => v.split(';')[0]).join('; ');
      return { status: res.status, body: await res.json().catch(() => ({})) };
    };
  };

  try {
    // 1. /health valida banco SQLite
    const health = await fetch(base + '/health');
    assert.equal(health.status, 200);
    const healthBody = await health.json();
    assert.equal(healthBody.status, 'ok');
    assert.equal(healthBody.database, 'local-sqlite');

    // 2. Open-Meteo schema fix em editorial-live-data.js
    const mockCtx = {
      weatherGeocodeLocations: async () => [{ city: 'Vitória', admin1: 'ES', latitude: -20.31, longitude: -40.31 }],
      weatherForecast: async () => ({
        currentTemp: 28.6,
        currentCode: 2,
        days: [
          { date: '2026-12-26', max: 32, min: 23, code: 2 },
          { date: '2026-12-27', max: 31, min: 22, code: 0 },
          { date: '2026-12-28', max: 29, min: 21, code: 61 }
        ]
      })
    };
    const weatherRes = await resolveEditorialLiveData(mockCtx, 'weather-horizon-light', { city: 'Vitória' });
    assert.equal(weatherRes?.weather?.temp, '29°C');
    assert.equal(weatherRes?.weather?.max, '32°C');
    assert.equal(weatherRes?.weather?.min, '23°C');
    assert.equal(weatherRes?.weather?.condition, 'Parcialmente nublado');
    assert.equal(weatherRes?.weather?.iconType, 'partly');

    // 3. Login admin + tenant + anunciante para testar IDOR comercial e double-validate
    const superAdmin = client();
    assert.equal((await superAdmin('POST', '/api/auth/login', { email: 'admin@techplay.local', password: 'TechPlay123!' })).status, 200);

    const tenant = client();
    const tenantLogin = await tenant('POST', '/api/auth/login', { email: 'admin@cocacola.local', password: 'TechPlay123!' });
    assert.equal(tenantLogin.status, 200);
    const orgId = tenantLogin.body.user.organizationId || tenantLogin.body.user.organization_id;

    // Cria 2 anunciantes (A e B) e campanha do B; garante que A não consegue ler/exportar via ?advertiserId=B
    const stamp = nowIso();
    const tenantAdmin = await get(db, "SELECT * FROM users WHERE email='admin@cocacola.local'");
    await run(db, "INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES('adv-a-p0',?,?, 'Adv A','adva-p0@test.local',?,'TENANT_ADMIN','ACTIVE',?,?)", [tenantAdmin.customer_id, orgId, tenantAdmin.password_hash, stamp, stamp]);
    await run(db, "INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES('adv-a-p0',?,'VIEWER',?)", [orgId, stamp]);
    await run(db, "INSERT INTO commercial_profiles(id,organization_id,profile_type,display_name,user_id,status,created_at,updated_at) VALUES('cp-adv-a',?,'ADVERTISER','Anunciante A','adv-a-p0','ACTIVE',?,?)", [orgId, stamp, stamp]);
    await run(db, "INSERT INTO commercial_profiles(id,organization_id,profile_type,display_name,status,created_at,updated_at) VALUES('cp-adv-b',?,'ADVERTISER','Anunciante B','ACTIVE',?,?)", [orgId, stamp, stamp]);
    await run(db, "INSERT INTO ad_campaigns(id,organization_id,advertiser_profile_id,name,status,target_plays,created_at,updated_at) VALUES('camp-adv-b',?,'cp-adv-b','Campanha Secreta B','ACTIVE',500,?,?)", [orgId, stamp, stamp]);

    const advA = client();
    assert.equal((await advA('POST', '/api/auth/login', { email: 'adva-p0@test.local', password: 'TechPlay123!' })).status, 200);
    const biAttempt = await advA('GET', '/api/org/analytics/bi?advertiserId=cp-adv-b');
    assert.equal(biAttempt.status, 200);
    assert.equal(biAttempt.body.kpis?.active_campaigns, 0, 'Anunciante A não pode ver campanhas do Anunciante B via query.advertiserId');

    const csvBlocked = await advA('GET', '/api/org/report-center/export.csv?category=licenses');
    assert.equal(csvBlocked.status, 403, 'Exportação CSV de domínio administrativo bloqueada para perfil comercial');

    const playbackScoped = await advA('GET', '/api/org/report-center/data?category=playback&advertiserId=cp-adv-b');
    assert.equal(playbackScoped.status, 200);
    assert.equal((playbackScoped.body.report?.rows || []).length, 0);

    // 4. Shared content: bloquear duplicate-to-playlist e double-validate (409)
    const c2 = await superAdmin('POST', '/api/admin/customers', { name: 'Origem P0', document: '22222222000199', totalLicenses: 2 });
    assert.equal(c2.status, 200);
    const srcOrg = c2.body.customer.organization_id || `customer-${c2.body.customer.id}`;
    const srcAssetId = crypto.randomUUID();
    await run(db, `INSERT INTO media_assets(id,organization_id,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,created_at,updated_at)
      VALUES(?,?,'IMAGE','p0.png','fake/p0.png','image/png',64,'hashp0',?,?)`, [srcAssetId, srcOrg, stamp, stamp]);
    const plRes = await tenant('POST', '/api/org/playlists', { name: 'PL P0' });
    const plId = plRes.body.playlist.id;

    const shared = await superAdmin('POST', '/api/platform/shared-contents', {
      sourceOrganizationId: srcOrg,
      contentKind: 'MEDIA',
      sourceId: srcAssetId,
      title: 'Item P0 Validação',
      targetScope: 'ORGANIZATION',
      targetOrganizationId: orgId,
      requireValidation: true
    });
    assert.equal(shared.status, 200);
    const useReq = await tenant('POST', `/api/org/shared-contents/${shared.body.item.id}/use`, { playlistId: plId });
    assert.equal(useReq.status, 200);
    const usageId = useReq.body.usageId;

    const val1 = await superAdmin('POST', `/api/platform/shared-contents/usages/${usageId}/validate`, { decision: 'APPROVE' });
    assert.equal(val1.status, 200);
    const val2 = await superAdmin('POST', `/api/platform/shared-contents/usages/${usageId}/validate`, { decision: 'APPROVE' });
    assert.equal(val2.status, 409);
    assert.equal(val2.body.code, 'USAGE_ALREADY_VALIDATED');

    const plAfter = await tenant('GET', `/api/org/playlists/${plId}`);
    const lockedId = plAfter.body.playlist.items[0].media_asset_id;
    const dupPlAttempt = await tenant('POST', `/api/org/media/${lockedId}/duplicate`, { playlistId: plId });
    assert.equal(dupPlAttempt.status, 403);
    assert.equal(dupPlAttempt.body.code, 'SHARED_CONTENT_READ_ONLY');

    // 5. TecPlay Filas: senha 80+ (Lei 13.466/2017) é chamada mesmo após >65 senhas normais na frente + transfer limpa called_at
    const subRes = await superAdmin('PUT', `/api/admin/organizations/${orgId}/queue-subscription`, { status: 'ACTIVE', maxUnits: 5, maxDesks: 10 });
    assert.equal(subRes.status, 200);
    const unitRes = await tenant('POST', '/api/org/queues/units', { name: 'Unidade P0', code: 'UP0' });
    assert.equal(unitRes.status, 200);
    const unitId = unitRes.body.unit.id;
    const svc1 = await tenant('POST', '/api/org/queues/services', { unitId, name: 'Geral', prefix: 'G', priorityPolicy: 'INTERLEAVE_2_TO_1' });
    const svc2 = await tenant('POST', '/api/org/queues/services', { unitId, name: 'Caixa', prefix: 'C', priorityPolicy: 'INTERLEAVE_2_TO_1' });
    const deskRes = await tenant('POST', '/api/org/queues/desks', { unitId, name: 'Guichê 01', status: 'OPEN', serviceIds: [svc1.body.service.id] });
    const deskId = deskRes.body.desk.id;

    // Insere 65 senhas NORMAL antes e 1 senha PRIORITY_80_PLUS depois
    for (let i = 1; i <= 65; i++) {
      const issuedAt = new Date(Date.now() - (100 - i) * 1000).toISOString();
      await run(db, `INSERT INTO queue_tickets(id,organization_id,unit_id,service_id,seq_number,display_code,priority,status,issued_at,created_at,updated_at)
        VALUES(?,?,?,?,?,?,'NORMAL','WAITING',?,?,?)`, [crypto.randomUUID(), orgId, unitId, svc1.body.service.id, i, `G-${String(i).padStart(3, '0')}`, issuedAt, issuedAt, issuedAt]);
    }
    const p80Id = crypto.randomUUID();
    const p80Issued = new Date().toISOString();
    await run(db, `INSERT INTO queue_tickets(id,organization_id,unit_id,service_id,seq_number,display_code,priority,status,issued_at,created_at,updated_at)
      VALUES(?,?,?,?,66,'G-066','PRIORITY_80_PLUS','WAITING',?,?,?)`, [p80Id, orgId, unitId, svc1.body.service.id, p80Issued, p80Issued, p80Issued]);

    const callNext = await tenant('POST', `/api/org/queues/desks/${deskId}/call-next`, {});
    assert.equal(callNext.status, 200);
    assert.equal(callNext.body.ticket?.id, p80Id, 'Idoso 80+ deve ser chamado primeiro mesmo com 65 senhas normais à frente');

    const transferred = await tenant('POST', `/api/org/queues/tickets/${p80Id}/transfer`, { targetServiceId: svc2.body.service.id });
    assert.equal(transferred.status, 200);
    assert.equal(transferred.body.ticket.status, 'WAITING');
    assert.equal(transferred.body.ticket.called_at, null, 'Transferência deve limpar called_at');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await runtime.close();
  }
});

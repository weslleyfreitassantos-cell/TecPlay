'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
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

test('Issue #223: Mobilidade GPS com throttle >=50m, trajetórias, geofencing ENTER/EXIT e isolamento multiempresa', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const db = runtime.db;

  try {
    const cookie = await login(base, 'admin@cocacola.local');
    const org = await get(db, "SELECT * FROM organizations WHERE type='CUSTOMER' ORDER BY created_at LIMIT 1");
    const customerId = String(org.id).replace(/^customer-/, '');
    const stamp = nowIso();
    const lic = await get(db, 'SELECT id FROM licenses WHERE owner_organization_id=? LIMIT 1', [org.id]);
    const terminalId = crypto.randomUUID();
    const deviceId = crypto.randomUUID();
    const deviceUuid = 'mob-' + crypto.randomUUID().slice(0, 8);
    const deviceSecret = 'mobsecret_' + crypto.randomBytes(16).toString('hex');
    const secretHash = crypto.createHash('sha256').update(deviceSecret).digest('hex');
    await run(db, `INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,'ACTIVE',?,?)`,
      [terminalId, customerId, org.id, lic.id, 'Ônibus Linha 500', stamp, stamp]);
    await run(db, `INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,secret_hash,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES(?,?,?,?,?,?,'TecPlay','MobileBox','13','1.0.0','AUTHORIZED',?,?,?)`,
      [deviceId, customerId, org.id, terminalId, deviceUuid, secretHash, stamp, stamp, stamp]);

    // 1. Criar cerca geográfica no Shopping Vitória (-20.3125, -40.2875, raio 250m)
    const gfRes = await fetch(`${base}/api/org/mobility/geofences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        name: 'Shopping Vitória',
        latitude: -20.3125,
        longitude: -40.2875,
        radiusMeters: 250,
        actionType: 'TAG_ALERT'
      })
    });
    assert.equal(gfRes.status, 200);
    const fence = (await gfRes.json()).geofence;
    assert.equal(fence.name, 'Shopping Vitória');
    assert.equal(fence.radius_meters, 250);

    const sendFix = async (lat, lon, capturedAtMs) => {
      const r = await fetch(`${base}/api/player/heartbeat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Device ${deviceSecret}` },
        body: JSON.stringify({
          deviceUuid,
          location: { provider: 'gps', latitude: lat, longitude: lon, accuracy: 12, capturedAt: capturedAtMs }
        })
      });
      assert.equal(r.status, 200);
    };

    const t0 = Date.now() - 180_000;
    // Ponto 1: Fora da cerca (~1.1 km ao sul) -> grava ponto 1, sem ENTER/EXIT
    await sendFix(-20.3225, -40.2875, t0);
    // Ponto 2: Quase parado (5 metros depois, 20s depois) -> THROTTLED (não grava ponto duplicado)
    await sendFix(-20.32245, -40.2875, t0 + 20_000);
    // Ponto 3: Entra na cerca (-20.3126, -40.2875, ~11m do centro) -> grava ponto 2 + dispara ENTER
    await sendFix(-20.3126, -40.2875, t0 + 60_000);
    // Ponto 4: Continua dentro da cerca (moved ~80m, ainda dentro dos 250m) -> grava ponto 3, NÃO duplica ENTER
    await sendFix(-20.3119, -40.2875, t0 + 100_000);
    // Ponto 5: Sai da cerca (~1.2 km ao norte) -> grava ponto 4 + dispara EXIT
    await sendFix(-20.3010, -40.2875, t0 + 140_000);

    // 2. Consultar histórico e validar pontos, distância e transições ENTER/EXIT
    const histRes = await fetch(`${base}/api/org/mobility/terminals/${terminalId}/history`, { headers: { Cookie: cookie } });
    assert.equal(histRes.status, 200);
    const hist = await histRes.json();
    assert.equal(hist.summary.points_count, 4, 'Deve gravar 4 pontos (ponto 2 com ~5m deve ser throttled)');
    assert.ok(hist.summary.total_distance_meters > 2000, 'Distância acumulada deve superar 2 km');
    assert.equal(hist.summary.geofence_events_count, 2, 'Deve registrar exatamente 1 ENTER e 1 EXIT');
    const types = hist.geofence_events.map((e) => e.event_type);
    assert.deepEqual(types, ['EXIT', 'ENTER'], 'Ordenado do mais recente para o mais antigo: EXIT depois ENTER');

    // 3. Atualizar e remover cerca + validar isolamento entre empresas
    const updRes = await fetch(`${base}/api/org/mobility/geofences/${fence.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ radiusMeters: 400, status: 'INACTIVE' })
    });
    assert.equal(updRes.status, 200);
    assert.equal((await updRes.json()).geofence.radius_meters, 400);

    // Segunda empresa não pode ver o histórico nem deletar cerca da primeira empresa
    const otherCustId = crypto.randomUUID();
    const otherOrgId = `customer-${otherCustId}`;
    const otherUserId = crypto.randomUUID();
    const otherEmail = `mob-other-${crypto.randomUUID().slice(0, 6)}@local.test`;
    const bcrypt = require('bcryptjs');
    await run(db, `INSERT INTO customers(id,name,slug,status,created_at,updated_at) VALUES(?,'Outra Frota',?,'ACTIVE',?,?)`, [otherCustId, 'outra-frota-' + otherCustId.slice(0, 6), stamp, stamp]);
    await run(db, `INSERT INTO organizations(id,name,type,status,created_at,updated_at) VALUES(?,'Outra Frota','CUSTOMER','ACTIVE',?,?)`, [otherOrgId, stamp, stamp]);
    await run(db, `INSERT INTO users(id,customer_id,name,email,password_hash,role,organization_id,status,created_at,updated_at) VALUES(?,?,'Outro Admin',?,?,'TENANT_ADMIN',?,'ACTIVE',?,?)`,
      [otherUserId, otherCustId, otherEmail, bcrypt.hashSync('TechPlay123!', 4), otherOrgId, stamp, stamp]);
    await run(db, `INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,'ADMIN',?)`, [otherUserId, otherOrgId, stamp]);

    const otherCookie = await login(base, otherEmail);
    assert.equal((await fetch(`${base}/api/org/mobility/terminals/${terminalId}/history`, { headers: { Cookie: otherCookie } })).status, 404);
    assert.equal((await fetch(`${base}/api/org/mobility/geofences/${fence.id}`, { method: 'DELETE', headers: { Cookie: otherCookie } })).status, 404);

    // Empresa dona deleta com sucesso
    assert.equal((await fetch(`${base}/api/org/mobility/geofences/${fence.id}`, { method: 'DELETE', headers: { Cookie: cookie } })).status, 200);
  } finally {
    await new Promise((r) => server.close(r));
    await runtime.close();
  }
});

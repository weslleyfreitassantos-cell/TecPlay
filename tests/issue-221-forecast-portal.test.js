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

test('Issue #221: Previsão de ocupação SOV (forecast), detecção de overbooking e Portal Público do Anunciante', async () => {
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
    const lic2 = crypto.randomUUID();
    await run(db, `INSERT INTO licenses(id,customer_id,owner_organization_id,allocated_organization_id,license_number,status,valid_until,created_at,updated_at) VALUES(?,?,?,?,?,'ACTIVE',?,?,?)`,
      [lic2, customerId, org.id, org.id, 'LIC-FC-' + crypto.randomUUID().slice(0, 6), new Date(Date.now() + 86_400_000).toISOString(), stamp, stamp]);
    const term1 = crypto.randomUUID();
    const term2 = crypto.randomUUID();
    await run(db, `INSERT INTO terminals(id,customer_id,organization_id,license_id,name,location_label,status,created_at,updated_at) VALUES(?,?,?,?,?,'Vitória - Centro','ACTIVE',?,?)`,
      [term1, customerId, org.id, lic.id, 'TV Forecast 1', stamp, stamp]);
    await run(db, `INSERT INTO terminals(id,customer_id,organization_id,license_id,name,location_label,status,created_at,updated_at) VALUES(?,?,?,?,?,'Vila Velha - Praia','ACTIVE',?,?)`,
      [term2, customerId, org.id, lic2, 'TV Forecast 2', stamp, stamp]);

    // 1. Criar anunciante
    const profRes = await fetch(`${base}/api/org/commercial/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ profileType: 'ADVERTISER', displayName: 'Padaria Sol Nascente', contactEmail: 'contato@padariasol.local' })
    });
    assert.equal(profRes.status, 200);
    const advertiser = (await profRes.json()).profile;
    assert.ok(advertiser?.id);

    // 2. Criar campanha ativa ocupando 50% SOV na TV Forecast 1 (teto de 50% por campanha única)
    const campRes = await fetch(`${base}/api/org/commercial/campaigns`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        name: 'Campanha Verão 50% SOV',
        advertiserProfileId: advertiser.id,
        status: 'ACTIVE',
        startDate: '2026-12-20',
        endDate: '2026-12-30',
        sovPercent: 50,
        targetPlays: 5000,
        terminalIds: [term1]
      })
    });
    assert.equal(campRes.status, 200);
    const campaign = (await campRes.json()).campaign;
    assert.ok(campaign?.id);

    // 3. Previsão SOV viável (pedindo +40% SOV na TV Forecast 1 -> 90% <= 100%)
    const okForecastRes = await fetch(`${base}/api/org/commercial/forecast?startDate=2026-12-22&endDate=2026-12-26&terminalIds=${term1}&requestedSovPercent=40`, {
      headers: { Cookie: cookie }
    });
    assert.equal(okForecastRes.status, 200);
    const okForecast = await okForecastRes.json();
    assert.equal(okForecast.feasible, true);
    assert.equal(okForecast.summary.overbooked_screens, 0);
    assert.equal(okForecast.screens[0].committed_sov_pct, 50);
    assert.equal(okForecast.screens[0].projected_sov_pct, 90);
    assert.equal(okForecast.screens[0].overbooked, false);
    assert.equal(okForecast.daily_forecast.length, 5);
    assert.ok(okForecast.summary.estimated_deliverable_plays > 0);

    // 4. Previsão SOV em overbooking (pedindo +60% SOV na TV Forecast 1 -> 110% > 100%)
    const overRes = await fetch(`${base}/api/org/commercial/forecast?startDate=2026-12-22&endDate=2026-12-26&terminalIds=${term1}&requestedSovPercent=60`, {
      headers: { Cookie: cookie }
    });
    assert.equal(overRes.status, 200);
    const overForecast = await overRes.json();
    assert.equal(overForecast.feasible, false);
    assert.equal(overForecast.summary.overbooked_screens, 1);
    assert.equal(overForecast.screens[0].overbooked, true);
    assert.equal(overForecast.screens[0].projected_sov_pct, 110);

    // 5. Gerar link público do Portal do Anunciante
    const linkRes = await fetch(`${base}/api/org/commercial/profiles/${advertiser.id}/portal-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({})
    });
    assert.equal(linkRes.status, 200);
    const linkBody = await linkRes.json();
    assert.equal(linkBody.enabled, true);
    assert.match(linkBody.public_url, /^\/portal\/advertiser\/[a-f0-9]{48}$/);

    // 6. Consultar Portal Público JSON e HTML (sem login!)
    const pubJsonRes = await fetch(`${base}${linkBody.api_url}`);
    assert.equal(pubJsonRes.status, 200);
    const pubJson = await pubJsonRes.json();
    assert.equal(pubJson.portal.advertiser_name, 'Padaria Sol Nascente');
    assert.equal(pubJson.portal.summary.total_campaigns, 1);
    assert.equal(pubJson.portal.campaigns[0].name, 'Campanha Verão 50% SOV');
    assert.match(pubJson.portal.integrity_sha256, /^[a-f0-9]{64}$/);

    const pubHtmlRes = await fetch(`${base}${linkBody.public_url}`);
    assert.equal(pubHtmlRes.status, 200);
    const html = await pubHtmlRes.text();
    assert.ok(html.includes('Padaria Sol Nascente'));
    assert.ok(html.includes('Campanha Verão 50% SOV'));
    assert.ok(html.includes(pubJson.portal.integrity_sha256));

    // 7. Revogar link -> 404 imediato no JSON e HTML
    const revRes = await fetch(`${base}/api/org/commercial/profiles/${advertiser.id}/portal-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ revoke: true })
    });
    assert.equal(revRes.status, 200);
    assert.equal((await fetch(`${base}${linkBody.api_url}`)).status, 404);
    assert.equal((await fetch(`${base}${linkBody.public_url}`)).status, 404);
  } finally {
    await new Promise((r) => server.close(r));
    await runtime.close();
  }
});

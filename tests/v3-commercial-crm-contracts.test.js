const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tempMediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-v3-comm-media-'));
process.env.MEDIA_DATA_DIR = tempMediaDir;
const { createApp } = require('../src/server');
const { get, run, nowIso } = require('../src/db');

async function loginCookie(base, email, password) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  assert.equal(res.status, 200);
  return res.headers.get('set-cookie').split(';')[0];
}

test('Frente A V3: propostas comerciais, documento white-label, conversão em campanha + contrato, publicação real nas telas e Inventário V3', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const db = runtime.db;
  let server;
  try {
    server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const adminCookie = await loginCookie(base, 'admin@cocacola.local', 'TechPlay123!');
    const me = await (await fetch(`${base}/api/auth/me`, { headers: { Cookie: adminCookie } })).json();
    const orgId = me.user.organizationId;

    // Garantir uma playlist e 2 telas ativas para publicação real
    const pl = (await (await fetch(`${base}/api/org/playlists`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Playlist Comercial V3' })
    })).json()).playlist;

    const custRow = await get(db, 'SELECT id FROM customers LIMIT 1');
    const ts = nowIso();
    for (const [idx, loc] of [['1', 'Shopping Norte — Piso 1'], ['2', 'Shopping Norte — Praça Alimentação']]) {
      await run(db, `INSERT OR IGNORE INTO licenses (id,customer_id,owner_organization_id,allocated_organization_id,license_number,status,created_at,updated_at)
        VALUES (?,?,?,?,?,'ACTIVE',?,?)`, [`lic-v3-${idx}`, custRow.id, orgId, orgId, `LIC-V3-${idx}`, ts, ts]);
      await run(db, `INSERT OR IGNORE INTO terminals (id,customer_id,organization_id,license_id,name,location_label,status,created_at,updated_at)
        VALUES (?,?,?,?,?,?,'ACTIVE',?,?)`, [`term-v3-${idx}`, custRow.id, orgId, `lic-v3-${idx}`, `Tela Comercial ${idx}`, loc, ts, ts]);
    }

    // 1. Criar anunciante
    const profRes = await fetch(`${base}/api/org/commercial/profiles`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileType: 'ADVERTISER', displayName: 'Varejo Prime S.A.', companyDocument: '12.345.678/0001-90', email: 'midia@varejoprime.local' })
    });
    assert.equal(profRes.status, 200);
    const advertiser = (await profRes.json()).profile;

    // 2. Criar proposta comercial
    const propRes = await fetch(`${base}/api/org/commercial/proposals`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Pacote Verão Shopping Norte',
        prospectName: 'Varejo Prime S.A.',
        prospectEmail: 'midia@varejoprime.local',
        advertiserProfileId: advertiser.id,
        commercialOwner: 'Carla Silva',
        stage: 'NEGOTIATION',
        proposedValueCents: 450000,
        targetPlays: 600,
        startDate: '2026-12-20',
        endDate: '2027-01-20',
        validUntil: '2026-12-31',
        terminalIds: ['term-v3-1', 'term-v3-2'],
        conditionsText: 'Veiculação em horário comercial, pagamento sob faturamento externo.'
      })
    });
    assert.equal(propRes.status, 200);
    const proposal = (await propRes.json()).proposal;
    assert.equal(proposal.stage, 'NEGOTIATION');
    assert.equal(proposal.terminal_ids.length, 2);

    // 3. Documento white-label da proposta
    const docRes = await fetch(`${base}/api/org/commercial/proposals/${encodeURIComponent(proposal.id)}/document`, { headers: { Cookie: adminCookie } });
    assert.equal(docRes.status, 200);
    const docData = (await docRes.json()).document;
    assert.ok(docData.branding?.organization_name);
    assert.equal(docData.screens.length, 2);
    assert.ok(docData.disclaimer.toLowerCase().includes('não constitui contrato'));

    // 4. Conversão atômica Proposta -> Campanha + Contrato Rascunho
    const convRes = await fetch(`${base}/api/org/commercial/proposals/${encodeURIComponent(proposal.id)}/convert`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ playlistId: pl.id, createContract: true })
    });
    assert.equal(convRes.status, 200);
    const conv = await convRes.json();
    assert.equal(conv.converted, true);
    assert.ok(conv.campaign_id);
    assert.ok(conv.contract_id);

    // Reconverter a mesma proposta deve retornar 409
    const reconvRes = await fetch(`${base}/api/org/commercial/proposals/${encodeURIComponent(proposal.id)}/convert`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ playlistId: pl.id })
    });
    assert.equal(reconvRes.status, 409);

    // 5. Publicar campanha realmente nas telas autorizadas (terminal_playlist_assignments + playlists.version bump)
    const verBefore = (await get(db, 'SELECT version FROM playlists WHERE id=?', [pl.id])).version;
    const pubRes = await fetch(`${base}/api/org/commercial/campaigns/${encodeURIComponent(conv.campaign_id)}/publish`, {
      method: 'POST',
      headers: { Cookie: adminCookie }
    });
    assert.equal(pubRes.status, 200);
    const pubBody = await pubRes.json();
    // Contrato real (UI e V2): lista das telas ativas que receberam a playlist.
    assert.equal(pubBody.assigned_terminals.length, 2);
    assert.deepEqual(pubBody.assigned_terminals.map((t) => t.id).sort(), ['term-v3-1', 'term-v3-2']);
    assert.equal(pubBody.campaign.status, 'ACTIVE');
    const verAfter = (await get(db, 'SELECT version FROM playlists WHERE id=?', [pl.id])).version;
    assert.equal(verAfter, verBefore + 1);
    const assign1 = await get(db, 'SELECT playlist_id FROM terminal_playlist_assignments WHERE terminal_id=?', ['term-v3-1']);
    const assign2 = await get(db, 'SELECT playlist_id FROM terminal_playlist_assignments WHERE terminal_id=?', ['term-v3-2']);
    assert.equal(assign1?.playlist_id, pl.id);
    assert.equal(assign2?.playlist_id, pl.id);

    // 6. Registrar 3 eventos reais de playback e conferir entrega no contrato
    for (let i = 0; i < 3; i += 1) {
      await run(db, `INSERT INTO playback_events (id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,played_at,duration_seconds,created_at)
        VALUES (?,?,?,?,?,?,?,?,15,?)`, [`ev-v3-${i}`, orgId, 'term-v3-1', 'dev-v3-1', pl.id, 'item-1', 'med-1', ts, ts]);
    }
    const contractsRes = await (await fetch(`${base}/api/org/commercial/contracts`, { headers: { Cookie: adminCookie } })).json();
    const myContract = contractsRes.contracts.find((c) => c.id === conv.contract_id);
    assert.ok(myContract);
    assert.equal(Number(myContract.reported_plays), 3);
    // Contrato real: a UI (25-propostas) lê legal_disclaimer.
    assert.ok(contractsRes.legal_disclaimer.toLowerCase().includes('jurídica'));

    // 7. Inventário V3 (weekly_availability, venues, overbooking_alerts, campaigns_comparison)
    const invRes = await (await fetch(`${base}/api/org/commercial/inventory`, { headers: { Cookie: adminCookie } })).json();
    assert.ok(Array.isArray(invRes.weekly_availability));
    assert.ok(Array.isArray(invRes.venues));
    assert.ok(Array.isArray(invRes.overbooking_alerts));
    assert.ok(Array.isArray(invRes.campaigns_comparison));
    assert.ok(invRes.campaigns_comparison.some((c) => c.id === conv.campaign_id));
  } finally {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    }
    await runtime.close();
    fs.rmSync(tempMediaDir, { recursive: true, force: true });
  }
});

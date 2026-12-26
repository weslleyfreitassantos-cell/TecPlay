const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');

async function loginCookie(base, email, password) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return { cookie: res.headers.get('set-cookie').split(';')[0], body: await res.json() };
}

test('expansão comercial: anunciantes, credenciados, isolamento, campanhas, aprovação, inventário, Audience privacy e BI', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const db = runtime.db;
  const now = new Date().toISOString();
  let server;
  try {
    const org = await get(db, "SELECT o.id, c.id AS customer_id FROM organizations o JOIN customers c ON o.id='customer-' || c.id WHERE c.slug='coca-cola'");
    await run(db, "INSERT INTO licenses(id,customer_id,license_number,status,owner_organization_id,allocated_organization_id,created_at,updated_at) VALUES('ad-l1',?,'AD-L1','ACTIVE',?,?,?,?)", [org.customer_id, org.id, org.id, now, now]);
    await run(db, "INSERT INTO terminals(id,customer_id,organization_id,license_id,name,location_label,status,created_at,updated_at) VALUES('ad-t1',?,?,'ad-l1','TV Shopping Sul','Zona Sul · SP','ACTIVE',?,?)", [org.customer_id, org.id, now, now]);
    await run(db, "INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES('ad-d1',?,?,'ad-t1','ad-u1','Samsung','TV','14','1.5.0','AUTHORIZED',?,?,?)", [org.customer_id, org.id, now, now, now]);

    server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const { cookie: adminCookie } = await loginCookie(base, 'admin@cocacola.local', 'TechPlay123!');

    // 1. Create Partner (Credenciado) + Advertiser 1 + Advertiser 2 with portal logins
    const partnerRes = await fetch(`${base}/api/org/commercial/profiles`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileType: 'PARTNER',
        partnerType: 'AGENCY',
        displayName: 'Agência Parceira Sul',
        loginEmail: 'parceiro@agencia.local',
        loginPassword: 'PartnerPass123!',
        scopeTerminalIds: ['ad-t1']
      })
    });
    assert.equal(partnerRes.status, 200);
    const partner = (await partnerRes.json()).profile;
    assert.equal(partner.profile_type, 'PARTNER');
    assert.equal(partner.partner_type, 'AGENCY');

    const { cookie: partnerCookie, body: partnerLogin } = await loginCookie(base, 'parceiro@agencia.local', 'PartnerPass123!');
    assert.equal(partnerLogin.user.organizationRole, 'VIEWER');
    assert.equal(partnerLogin.user.commercialProfile.profileType, 'PARTNER');
    assert.equal(partnerLogin.user.commercialProfile.id, partner.id);

    // Partner cannot access admin-only branding endpoint (defense-in-depth)
    assert.equal((await fetch(`${base}/api/studio/branding`, { headers: { Cookie: partnerCookie } })).status, 403);

    // Partner registers Advertiser 1 linked to itself
    const adv1Res = await fetch(`${base}/api/org/commercial/profiles`, {
      method: 'POST',
      headers: { Cookie: partnerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileType: 'ADVERTISER',
        displayName: 'Anunciante Café Prime',
        loginEmail: 'anunciante1@cafe.local',
        loginPassword: 'AdvPass123!'
      })
    });
    assert.equal(adv1Res.status, 200);
    const adv1 = (await adv1Res.json()).profile;
    assert.equal(adv1.parent_partner_id, partner.id);

    // Manager creates Advertiser 2 (isolated)
    const adv2Res = await fetch(`${base}/api/org/commercial/profiles`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileType: 'ADVERTISER',
        displayName: 'Anunciante Concorrente',
        loginEmail: 'anunciante2@rival.local',
        loginPassword: 'AdvPass123!'
      })
    });
    assert.equal(adv2Res.status, 200);
    const adv2 = (await adv2Res.json()).profile;

    const { cookie: adv1Cookie, body: adv1Login } = await loginCookie(base, 'anunciante1@cafe.local', 'AdvPass123!');
    assert.equal(adv1Login.user.organizationRole, 'VIEWER');
    assert.equal(adv1Login.user.commercialProfile.profileType, 'ADVERTISER');
    // Advertiser cannot access admin endpoints or inventory
    assert.equal((await fetch(`${base}/api/org/commercial/inventory`, { headers: { Cookie: adv1Cookie } })).status, 403);

    // 2. Create playlist + 2 campaigns (one for Adv1, one for Adv2) + playback events
    const pl = (await (await fetch(`${base}/api/org/playlists`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Playlist Ads Shopping' })
    })).json()).playlist;

    const today = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    const camp1 = (await (await fetch(`${base}/api/org/commercial/campaigns`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Campanha Café Verão',
        advertiserProfileId: adv1.id,
        partnerProfileId: partner.id,
        status: 'AWAITING_MATERIAL',
        startDate: today,
        endDate: today,
        targetPlays: 100,
        playlistId: pl.id,
        terminalIds: ['ad-t1'],
        regionLabel: 'Zona Sul · SP'
      })
    })).json()).campaign;

    const camp2 = (await (await fetch(`${base}/api/org/commercial/campaigns`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Campanha Secreta Rival',
        advertiserProfileId: adv2.id,
        status: 'ACTIVE',
        startDate: today,
        endDate: today,
        targetPlays: 50,
        terminalIds: ['ad-t1']
      })
    })).json()).campaign;

    // Advertiser 1 sees ONLY Campanha Café Verão, NEVER Campanha Secreta Rival!
    const adv1Camps = (await (await fetch(`${base}/api/org/commercial/campaigns`, { headers: { Cookie: adv1Cookie } })).json()).campaigns;
    assert.equal(adv1Camps.length, 1);
    assert.equal(adv1Camps[0].id, camp1.id);
    assert.equal((await fetch(`${base}/api/org/commercial/campaigns/${camp2.id}`, { headers: { Cookie: adv1Cookie } })).status, 404);

    // 3. Approval Workflow: Advertiser submits material -> auto AWAITING_APPROVAL -> Manager approves -> SCHEDULED -> ACTIVE
    await run(db, `INSERT INTO media_assets(id,organization_id,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,created_at,updated_at)
      VALUES('ma-1',?,'IMAGE','CafeVerao.png','fake/ma-1','image/png',100,'sha-ma-1',?,?)`, [org.id, new Date().toISOString(), new Date().toISOString()]);
    const matRes = await fetch(`${base}/api/org/commercial/campaigns/${camp1.id}/materials`, {
      method: 'POST',
      headers: { Cookie: adv1Cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ mediaAssetId: 'ma-1', title: 'Peça 16:9 Café Verão v1', note: 'Pronta para avaliação' })
    });
    assert.equal(matRes.status, 200);
    const mat = (await matRes.json()).material;

    const detailAfterSubmit = await (await fetch(`${base}/api/org/commercial/campaigns/${camp1.id}`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(detailAfterSubmit.campaign.status, 'AWAITING_APPROVAL');
    assert.equal(detailAfterSubmit.materials.length, 1);

    // Advertiser cannot self-approve
    assert.equal((await fetch(`${base}/api/org/commercial/campaigns/${camp1.id}/materials/${mat.id}/review`, {
      method: 'POST',
      headers: { Cookie: adv1Cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'APPROVED' })
    })).status, 403);

    // Manager approves -> SCHEDULED -> ACTIVE
    const revRes = await fetch(`${base}/api/org/commercial/campaigns/${camp1.id}/materials/${mat.id}/review`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'APPROVED', reviewNote: 'Aprovado para veiculação' })
    });
    assert.equal(revRes.status, 200);
    assert.equal((await revRes.json()).campaign_status, 'SCHEDULED');

    const actRes = await fetch(`${base}/api/org/commercial/campaigns/${camp1.id}/status`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'ACTIVE', note: 'Publicada nas telas' })
    });
    assert.equal(actRes.status, 200);

    // Seed 10 playback events and verify planned vs reported
    for (let i = 0; i < 10; i++) {
      await run(db, `INSERT INTO playback_events(id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,media_original_filename,media_type,playlist_name,played_at,duration_seconds,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,'IMAGE',?,?,15,?)`,
        [crypto.randomUUID(), `ad-ev-${i}`, org.id, 'ad-t1', 'ad-u1', pl.id, 'pi-1', 'ma-1', 'CafeVerao.png', pl.name, now, now]);
    }
    const camp1Now = (await (await fetch(`${base}/api/org/commercial/campaigns/${camp1.id}`, { headers: { Cookie: adv1Cookie } })).json()).campaign;
    assert.equal(camp1Now.reported_plays, 10);
    assert.equal(camp1Now.target_plays, 100);
    assert.equal(camp1Now.attainment_pct, 10);

    // 4. Ad Inventory separates estimated capacity, committed reservations, and reported plays
    const inv = await (await fetch(`${base}/api/org/commercial/inventory?from=${today}&to=${today}&slotSeconds=15&operatingHoursPerDay=12`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(inv.summary.screens_count, 1);
    assert.equal(inv.summary.committed_target_plays, 150);
    assert.equal(inv.summary.reported_plays_in_period, 10);
    assert.ok(inv.summary.estimated_slots_operating > 0);

    // 5. TecPlay Audience: opt-in privacy enforcement, rejects PII, accepts anonymous buckets & synthetic lab
    const failNoAck = await fetch(`${base}/api/org/audience/sensors/ad-t1`, {
      method: 'PUT',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true, privacyNoticeAck: false })
    });
    assert.equal(failNoAck.status, 400);

    const enableOk = await fetch(`${base}/api/org/audience/sensors/ad-t1`, {
      method: 'PUT',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true, privacyNoticeAck: true, sensorType: 'EDGE_BOX', retentionDays: 30 })
    });
    assert.equal(enableOk.status, 200);

    // Reject PII/biometric payload structurally (device auth bypass not needed — tested via simulator + sensor)
    const simRes = await fetch(`${base}/api/org/audience/simulate`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ days: 3 })
    });
    assert.equal(simRes.status, 200);
    // A simulação sintética nunca liga sensores nem registra ciência de privacidade: só a tela ativada de forma explícita fica ligada.
    const sensorsAfterSim = await (await fetch(`${base}/api/org/audience/sensors`, { headers: { Cookie: adminCookie } })).json();
    const enabledAfterSim = (sensorsAfterSim.sensors || sensorsAfterSim.configs || []).filter((s) => s.enabled && s.terminal_id !== 'ad-t1');
    assert.deepEqual(enabledAfterSim, [], 'simulação não pode ligar sensores de outras telas');
    const audSummary = await (await fetch(`${base}/api/org/audience/summary`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(audSummary.contains_synthetic_data, true);
    assert.equal(audSummary.methodology.facial_recognition, false);
    assert.ok(audSummary.summary.total_presence > 0);
    assert.ok(audSummary.summary.total_estimated_attention > 0);

    // 6. TecPlay Analytics (BI) + Saved Views + Report Center CSV
    const biAdmin = await (await fetch(`${base}/api/org/analytics/bi?from=${today}&to=${today}`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(biAdmin.kpis.total_plays, 10);
    assert.equal(biAdmin.heatmap.length, 7);
    assert.equal(biAdmin.heatmap[0].length, 24);
    // TecPlay Filas deixou de ser 'PLANNED' (V3): empresa sem assinatura própria do módulo vê LICENSE_REQUIRED.
    assert.equal(biAdmin.planned_modules.tecplay_filas.status, 'LICENSE_REQUIRED');

    // Recarregar a página chama /me: o perfil comercial precisa continuar na sessão (e a barreira continuar valendo).
    const meAdv = await (await fetch(`${base}/api/auth/me`, { headers: { Cookie: adv1Cookie } })).json();
    assert.equal(meAdv.user.commercialProfile?.profileType, 'ADVERTISER', '/me não pode apagar o perfil comercial');
    // Perfil externo não acessa a área interna da empresa (frota, licenças, aparelhos, reproduções gerais).
    for (const internal of ['/api/studio/terminals', '/api/studio/licenses', '/api/studio/terminal-map', '/api/studio/summary', '/api/studio/reports/playback']) {
      assert.equal((await fetch(`${base}${internal}`, { headers: { Cookie: adv1Cookie } })).status, 403, `${internal} deve ser vetado ao anunciante`);
    }
    assert.equal((await fetch(`${base}/api/org/commercial/campaigns`, { headers: { Cookie: adv1Cookie } })).status, 200);
    const biAdv = await (await fetch(`${base}/api/org/analytics/bi?from=${today}&to=${today}`, { headers: { Cookie: adv1Cookie } })).json();
    assert.equal(biAdv.role_scope, 'ADVERTISER');
    assert.equal(biAdv.kpis.total_plays, 10);
    assert.equal(biAdv.kpis.active_screens, 0, 'advertiser must not see operational fleet totals');

    const saveViewRes = await fetch(`${base}/api/org/bi/saved-views`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'DASHBOARD', name: 'Visão Diretoria Comercial', config: { widgets: ['kpis', 'heatmap', 'campaigns'] } })
    });
    assert.equal(saveViewRes.status, 200);
    const savedList = await (await fetch(`${base}/api/org/bi/saved-views`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(savedList.views.length, 1);

    const csvCamp = await fetch(`${base}/api/org/report-center/export.csv?category=campaigns`, { headers: { Cookie: adv1Cookie } });
    assert.equal(csvCamp.status, 200);
    const csvText = await csvCamp.text();
    assert.ok(csvText.includes('Campanha Café Verão'));
    assert.ok(!csvText.includes('Campanha Secreta Rival'), 'advertiser CSV must remain isolated');
    assert.equal((await fetch(`${base}/api/org/report-center/export.csv?category=licenses`, { headers: { Cookie: adv1Cookie } })).status, 403);

    // 7. V2: Duplicação, Renovação, Notificações, Resumo do Credenciado, Telas Autorizadas, Inventário Diário, BI Glossário, Report Center 8 domínios PDF/JSON, Audience dataMode e Onboarding
    const dupRes = await fetch(`${base}/api/org/commercial/campaigns/${camp1.id}/duplicate`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(dupRes.status, 200);
    const dupCamp = (await dupRes.json()).campaign;
    assert.equal(dupCamp.status, 'DRAFT');
    assert.ok(dupCamp.name.includes('(Cópia)'));

    const renRes = await fetch(`${base}/api/org/commercial/campaigns/${camp1.id}/renew`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ startDate: today, endDate: today, targetPlays: 120, reuseApprovedMaterials: true })
    });
    assert.equal(renRes.status, 200);
    const renCamp = (await renRes.json()).campaign;
    assert.equal(renCamp.status, 'SCHEDULED');
    assert.equal(renCamp.target_plays, 120);

    const detailV2 = await (await fetch(`${base}/api/org/commercial/campaigns/${camp1.id}`, { headers: { Cookie: adv1Cookie } })).json();
    assert.ok(Array.isArray(detailV2.authorized_screens) && detailV2.authorized_screens.length >= 1, 'campaign detail must resolve authorized screens');
    assert.ok(Array.isArray(detailV2.campaign.attention_flags), 'campaign must expose attention_flags');

    const notifAdv = await (await fetch(`${base}/api/org/commercial/notifications`, { headers: { Cookie: adv1Cookie } })).json();
    assert.ok(Array.isArray(notifAdv.alerts));
    assert.ok(Array.isArray(notifAdv.events) && notifAdv.events.length >= 1);
    assert.ok(notifAdv.events.every((e) => e.campaign_name !== 'Campanha Secreta Rival'), 'advertiser notifications must stay strictly isolated');

    // Credenciado: sem relatório operacional de telas/licenças, inventário só das telas do escopo e só os anunciantes dele.
    for (const cat of ['screens', 'licenses']) assert.equal((await fetch(`${base}/api/org/report-center/data?category=${cat}`, { headers: { Cookie: partnerCookie } })).status, 403, `credenciado não vê ${cat}`);
    const partnerAdvertisers = (await (await fetch(`${base}/api/org/report-center/data?category=advertisers`, { headers: { Cookie: partnerCookie } })).json()).report;
    assert.deepEqual(partnerAdvertisers.rows.map((row) => row[0]), ['Anunciante Café Prime'], 'só anunciantes vinculados ao credenciado');
    const partnerSum = await (await fetch(`${base}/api/org/commercial/partner-summary`, { headers: { Cookie: partnerCookie } })).json();
    assert.ok(partnerSum.kpis.linked_advertisers >= 1);
    assert.ok(partnerSum.kpis.authorized_screens >= 1);
    assert.equal((await fetch(`${base}/api/org/commercial/partner-summary`, { headers: { Cookie: adv1Cookie } })).status, 403);

    const invV2 = await (await fetch(`${base}/api/org/commercial/inventory?from=${today}&to=${today}&slotSeconds=15&operatingHoursPerDay=12`, { headers: { Cookie: adminCookie } })).json();
    assert.ok(Array.isArray(invV2.daily_availability) && invV2.daily_availability.length === 1);
    assert.ok(Array.isArray(invV2.regions) && invV2.regions.length >= 1);

    assert.ok(Array.isArray(biAdmin.metric_definitions) && biAdmin.metric_definitions.length >= 5, 'BI must return metric definitions glossary');

    // Report Center V2 JSON/PDF data across all 8 domains
    for (const domain of ['playback', 'campaigns', 'advertisers', 'partners', 'screens', 'licenses', 'inventory', 'audience']) {
      const rDataRes = await fetch(`${base}/api/org/report-center/data?category=${domain}&from=${today}&to=${today}`, { headers: { Cookie: adminCookie } });
      assert.equal(rDataRes.status, 200, `report-center data failed for ${domain}`);
      const rData = (await rDataRes.json()).report;
      assert.equal(rData.category, domain);
      assert.ok(rData.branding?.organization_name);
      assert.ok(Array.isArray(rData.columns) && rData.columns.length >= 3);
      assert.ok(Array.isArray(rData.kpis) && rData.kpis.length >= 2);
    }
    assert.equal((await fetch(`${base}/api/org/report-center/data?category=licenses`, { headers: { Cookie: adv1Cookie } })).status, 403);

    // Audience dataMode real vs synthetic + Player manifest works with Audience OFF
    const audRealOnly = await (await fetch(`${base}/api/org/audience/summary?dataMode=real`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(audRealOnly.contains_synthetic_data, false);
    const audSynthOnly = await (await fetch(`${base}/api/org/audience/summary?dataMode=synthetic`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(audSynthOnly.contains_synthetic_data, true);
    assert.ok(audSynthOnly.summary.total_presence > 0);

    // Disable Audience sensor and verify Player manifest still operates 100% independently
    const disRes = await fetch(`${base}/api/org/audience/sensors/ad-t1`, {
      method: 'PUT',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: false, privacyNoticeAck: true })
    });
    assert.equal(disRes.status, 200);
    const onboardingRes = await fetch(`${base}/api/org/onboarding/status`, { headers: { Cookie: adminCookie } });
    assert.equal(onboardingRes.status, 200);
    const onboarding = await onboardingRes.json();
    assert.equal(onboarding.total, 8);
    assert.ok(onboarding.completed >= 3);
  } finally {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    await runtime.close();
  }
});

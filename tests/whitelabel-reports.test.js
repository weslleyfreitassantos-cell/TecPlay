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
  return res.headers.get('set-cookie').split(';')[0];
}

test('relatórios white-label: duração, sincronização, truncamento, branding herdado, CSV seguro e isolamento', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const db = runtime.db;
  const now = new Date();
  const stamp = now.toISOString();
  let server;
  try {
    const orgA = await get(db, "SELECT o.id, c.id AS customer_id FROM organizations o JOIN customers c ON o.id='customer-' || c.id WHERE c.slug='coca-cola'");
    assert.ok(orgA, 'seeded customer coca-cola should exist');

    // Create a second isolated company (Org B) and a linked sub-company (Org A Child) inheriting Org A branding
    await run(db, "INSERT INTO customers(id,name,slug,status,created_at,updated_at) VALUES('wl-b','Empresa B','empresa-b','ACTIVE',?,?)", [stamp, stamp]);
    await run(db, "INSERT INTO organizations(id,name,type,status,created_at,updated_at) VALUES('customer-wl-b','Empresa B','CUSTOMER','ACTIVE',?,?)", [stamp, stamp]);
    await run(db, "INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES('linked-wl-child','Filial A',?,'LINKED','ACTIVE',?,?)", [orgA.id, stamp, stamp]);
    await run(db, "INSERT OR REPLACE INTO organization_branding_settings(id,organization_id,studio_primary_color,site_title,support_email,updated_at) VALUES(?,?,?,?,?,?)",
      ['brand-a', orgA.id, '#D92D20', 'Coca-Cola Indoor', 'suporte@cocacola.local', stamp]);
    await run(db, "INSERT OR REPLACE INTO organization_branding_inheritance(organization_id,source_organization_id,updated_at) VALUES(?,?,?)",
      ['linked-wl-child', orgA.id, stamp]);
    await run(db, "INSERT OR REPLACE INTO organization_branding_settings(id,organization_id,studio_primary_color,site_title,support_email,updated_at) VALUES(?,?,?,?,?,?)",
      ['brand-b', 'customer-wl-b', '#15803D', 'Empresa B Mídia', 'contato@empresab.local', stamp]);

    // Seed terminals (1 online with plays, 1 offline unsynced without plays in Org A, 1 in Org B)
    await run(db, "INSERT INTO licenses(id,customer_id,license_number,status,owner_organization_id,allocated_organization_id,created_at,updated_at) VALUES('wl-lic-1',?,'WL-LIC-1','ACTIVE',?,?,?,?)", [orgA.customer_id, orgA.id, orgA.id, stamp, stamp]);
    await run(db, "INSERT INTO licenses(id,customer_id,license_number,status,owner_organization_id,allocated_organization_id,created_at,updated_at) VALUES('wl-lic-2',?,'WL-LIC-2','ACTIVE',?,?,?,?)", [orgA.customer_id, orgA.id, orgA.id, stamp, stamp]);
    await run(db, "INSERT INTO licenses(id,customer_id,license_number,status,owner_organization_id,allocated_organization_id,created_at,updated_at) VALUES('wl-lic-b','wl-b','WL-LIC-B','ACTIVE','customer-wl-b','customer-wl-b',?,?)", [stamp, stamp]);

    await run(db, "INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES('wl-term-1',?,?,'wl-lic-1','Tela Recepção','ACTIVE',?,?)", [orgA.customer_id, orgA.id, stamp, stamp]);
    await run(db, "INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES('wl-term-2',?,?,'wl-lic-2','Tela Offline','ACTIVE',?,?)", [orgA.customer_id, orgA.id, stamp, stamp]);
    await run(db, "INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES('wl-term-b','wl-b','customer-wl-b','wl-lic-b','Tela B','ACTIVE',?,?)", [stamp, stamp]);

    const recentSeen = new Date(Date.now() - 10_000).toISOString();
    const oldSeen = new Date(Date.now() - 48 * 3600_000).toISOString();
    await run(db, "INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES('wl-dev-1',?,?,'wl-term-1','wl-uuid-1','Samsung','TV','14','1.4.2','AUTHORIZED',?,?,?)", [orgA.customer_id, orgA.id, recentSeen, stamp, stamp]);
    await run(db, "INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES('wl-dev-2',?,?,'wl-term-2','wl-uuid-2','LG','TV','13','1.4.0','AUTHORIZED',?,?,?)", [orgA.customer_id, orgA.id, oldSeen, stamp, stamp]);
    await run(db, "INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES('wl-dev-b','wl-b','customer-wl-b','wl-term-b','wl-uuid-b','TCL','TV','13','1.4.2','AUTHORIZED',?,?,?)", [recentSeen, stamp, stamp]);

    // Insert playback events including a formula-injection filename and one event without duration
    await run(db, `INSERT INTO playback_events(id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,media_original_filename,media_type,playlist_name,played_at,duration_seconds,created_at)
      VALUES('ev-1','c-1',?,'wl-term-1','wl-uuid-1','pl-1','pi-1','ma-1','=SUM(A1:A2) Promoção Verão.png','IMAGE','Playlist Verão',?,15,?)`, [orgA.id, stamp, stamp]);
    await run(db, `INSERT INTO playback_events(id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,media_original_filename,media_type,playlist_name,played_at,duration_seconds,created_at)
      VALUES('ev-2','c-2',?,'wl-term-1','wl-uuid-1','pl-1','pi-1','ma-1','=SUM(A1:A2) Promoção Verão.png','IMAGE','Playlist Verão',?,20,?)`, [orgA.id, stamp, stamp]);
    await run(db, `INSERT INTO playback_events(id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,media_original_filename,media_type,playlist_name,played_at,duration_seconds,created_at)
      VALUES('ev-3','c-3',?,'wl-term-1','wl-uuid-1','pl-1','pi-2','ma-2','Aviso Ação.mp4','VIDEO','Playlist Verão',?,NULL,?)`, [orgA.id, stamp, stamp]);
    await run(db, `INSERT INTO playback_events(id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,media_original_filename,media_type,playlist_name,played_at,duration_seconds,created_at)
      VALUES('ev-b1','cb-1','customer-wl-b','wl-term-b','wl-uuid-b','pl-b','pi-b','ma-b','Segredo Empresa B.png','IMAGE','Playlist B',?,30,?)`, [stamp, stamp]);

    server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const tenantCookie = await loginCookie(base, 'admin@cocacola.local', 'TechPlay123!');
    const adminCookie = await loginCookie(base, 'admin@techplay.local', 'TechPlay123!');

    // 1. Tenant report with limit=2 verifies duration, truncation, fleet_sync, branding, and tenant isolation
    const repRes = await fetch(`${base}/api/studio/reports/playback?limit=2`, { headers: { Cookie: tenantCookie } });
    assert.equal(repRes.status, 200);
    const rep = await repRes.json();
    assert.equal(rep.summary.total_plays, 3);
    assert.equal(rep.summary.total_duration_seconds, 35);
    assert.equal(rep.summary.events_with_duration, 2);
    assert.equal(rep.summary.events_without_duration, 1);
    assert.equal(rep.events_limit, 2);
    assert.equal(rep.events_returned, 2);
    assert.equal(rep.events_truncated, true);
    assert.equal(rep.can_export, true);
    assert.equal(rep.branding.primary_color, '#D92D20');
    assert.equal(rep.branding.support_email, 'suporte@cocacola.local');
    assert.ok(rep.fleet_sync.some((s) => s.terminal_id === 'wl-term-1' && s.is_online === true && s.app_version === '1.4.2'));
    assert.ok(rep.fleet_sync.some((s) => s.terminal_id === 'wl-term-2' && s.unsynced_warning === true));
    assert.ok(!rep.fleet_sync.some((s) => s.terminal_id === 'wl-term-b'), 'must not leak Org B screens');
    assert.ok(!rep.content.some((c) => c.media_asset_id === 'ma-b'), 'must not leak Org B content');

    // 2. CSV summary export preserves UTF-8 accents, neutralizes formula injection, includes branding/metadata
    const csvRes = await fetch(`${base}/api/studio/reports/playback/export.csv?mode=summary&title=Campanha%20Ver%C3%A3o`, { headers: { Cookie: tenantCookie } });
    assert.equal(csvRes.status, 200);
    const csvBuf = Buffer.from(await csvRes.arrayBuffer());
    assert.deepEqual([...csvBuf.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'CSV should include UTF-8 BOM bytes');
    const csvText = csvBuf.toString('utf8');
    assert.ok(csvText.includes('Campanha Verão'), 'CSV should preserve accents');
    assert.ok(csvText.includes('"\'=SUM(A1:A2) Promoção Verão.png"'), 'CSV should neutralize formula injection');
    assert.ok(csvText.includes('America/Sao_Paulo'));
    assert.ok(!csvText.includes('Segredo Empresa B'), 'CSV must remain tenant-isolated');

    // 3. CSV events export with limit=2 includes truncation warning
    const evCsvRes = await fetch(`${base}/api/studio/reports/playback/export.csv?mode=events&limit=2`, { headers: { Cookie: tenantCookie } });
    assert.equal(evCsvRes.status, 200);
    const evCsvText = await evCsvRes.text();
    assert.ok(evCsvText.includes('Aviso de truncamento'));

    // 4. Disable reports.export -> JSON reflects can_export=false and CSV endpoint returns 403
    await run(db, "UPDATE organization_permissions SET enabled=0 WHERE organization_id=? AND permission='reports.export'", [orgA.id]);
    const noExportJson = await (await fetch(`${base}/api/studio/reports/playback`, { headers: { Cookie: tenantCookie } })).json();
    assert.equal(noExportJson.can_export, false);
    const deniedCsv = await fetch(`${base}/api/studio/reports/playback/export.csv?mode=summary`, { headers: { Cookie: tenantCookie } });
    assert.equal(deniedCsv.status, 403);

    // Reports and exports must never fall back to a platform-wide query.
    for (const path of ['/api/admin/reports/playback', '/api/admin/reports/playback/export.csv']) {
      const missingScope = await fetch(base + path, { headers: { Cookie: adminCookie } });
      assert.equal(missingScope.status, 400);
    }
    // A tenant cannot override its session scope with a query parameter or foreign IDs.
    const foreign = await (await fetch(base + '/api/studio/reports/playback?organizationId=customer-wl-b&assetId=ma-b', {
      headers: { Cookie: tenantCookie }
    })).json();
    assert.equal(foreign.summary.total_plays, 0);
    assert.equal(foreign.content.length, 0);
    assert.ok(!JSON.stringify(foreign).includes('Segredo Empresa B'));

    // 5. Super Admin inspecting child organization gets inherited branding from parent Org A
    const childRep = await (await fetch(`${base}/api/admin/reports/playback?organizationId=linked-wl-child`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(childRep.branding.primary_color, '#D92D20');
    assert.equal(childRep.branding.inherited_from_organization_id, orgA.id);
    assert.equal(childRep.branding.organization_name, 'Filial A');

    // 6. Super Admin inspecting Org B gets Org B's branding and CSV
    const bRep = await (await fetch(`${base}/api/admin/reports/playback?organizationId=customer-wl-b`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(bRep.branding.primary_color, '#15803D');
    assert.equal(bRep.summary.total_plays, 1);
    const adminCsv = await fetch(`${base}/api/admin/reports/playback/export.csv?organizationId=customer-wl-b&mode=summary`, { headers: { Cookie: adminCookie } });
    assert.equal(adminCsv.status, 200);
    assert.ok((await adminCsv.text()).includes('Empresa B'));
  } finally {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    await runtime.close();
  }
});

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tempMediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-ops-media-'));
process.env.MEDIA_DATA_DIR = tempMediaDir;
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');
const { seedCommercialDemo } = require('../scripts/seed-commercial-demo');

async function loginCookie(base, email, password) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  assert.equal(res.status, 200);
  return res.headers.get('set-cookie').split(';')[0];
}

test('produtividade operacional: dayparting em lote, playlist_count/is_template, resumo de frota e seeder comercial', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const db = runtime.db;
  let server;
  const demoTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-demo-seed-'));
  try {
    server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const cookie = await loginCookie(base, 'admin@cocacola.local', 'TechPlay123!');
    const me = await (await fetch(`${base}/api/auth/me`, { headers: { Cookie: cookie } })).json();
    const orgId = me.user.organizationId;
    const onboarding = async () => (await (await fetch(`${base}/api/org/onboarding/status?organizationId=${encodeURIComponent(orgId)}`, { headers: { Cookie: cookie } })).json()).steps.find(step => step.key === 'branding');
    const brandingBefore = await onboarding();
    assert.equal(brandingBefore.view, 'tenant-personalization');
    await run(db, "UPDATE organization_branding_settings SET login_background_color='#123456' WHERE organization_id=?", [orgId]);
    assert.equal((await onboarding()).done, true);


    // 1. Create a template and check mediaRows returns is_template=1 and playlist_count=0 -> 1
    const tpl = (await (await fetch(`${base}/api/org/content-templates`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Aviso Operacional', templateKey: 'institutional-notice', orientation: '16:9', fields: { priority: 'INFO', title: 'Teste', body: 'Linha 1' } })
    })).json()).template;

    const mediaBefore = (await (await fetch(`${base}/api/org/media?includeFolders=1`, { headers: { Cookie: cookie } })).json()).assets;
    const tplAssetBefore = mediaBefore.find((a) => a.id === tpl.rendered_asset_id);
    assert.ok(tplAssetBefore);
    assert.equal(Number(tplAssetBefore.is_template), 1);
    assert.equal(Number(tplAssetBefore.playlist_count), 0);

    const pl = (await (await fetch(`${base}/api/org/playlists`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Playlist Dayparting' })
    })).json()).playlist;

    await fetch(`${base}/api/org/media/${encodeURIComponent(tpl.rendered_asset_id)}/add-to-playlist`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ playlistId: pl.id })
    });

    const mediaAfter = (await (await fetch(`${base}/api/org/media?includeFolders=1`, { headers: { Cookie: cookie } })).json()).assets;
    const tplAssetAfter = mediaAfter.find((a) => a.id === tpl.rendered_asset_id);
    assert.equal(Number(tplAssetAfter.playlist_count), 1);

    // 2. Apply batch dayparting schedule -> updates all playlist_items & bumps playlist version
    const verBefore = (await get(db, 'SELECT version FROM playlists WHERE id=?', [pl.id])).version;
    const batchRes = await fetch(`${base}/api/org/playlists/${encodeURIComponent(pl.id)}/schedule-all`, {
      method: 'PUT',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true, days: ['mon', 'tue', 'wed', 'thu', 'fri'], startTime: '08:00', endTime: '18:00' })
    });
    assert.equal(batchRes.status, 200);
    const batchBody = await batchRes.json();
    assert.equal(batchBody.affected, 1);
    const verAfter = (await get(db, 'SELECT version FROM playlists WHERE id=?', [pl.id])).version;
    assert.equal(verAfter, verBefore + 1);

    const detail = (await (await fetch(`${base}/api/org/playlists/${encodeURIComponent(pl.id)}`, { headers: { Cookie: cookie } })).json()).playlist;
    assert.equal(detail.items[0].schedule.startTime, '08:00');
    assert.equal(detail.items[0].schedule.endTime, '18:00');
    assert.deepEqual(detail.items[0].schedule.days, ['mon', 'tue', 'wed', 'thu', 'fri']);

    // Clear batch schedule
    const clearRes = await fetch(`${base}/api/org/playlists/${encodeURIComponent(pl.id)}/schedule-all`, {
      method: 'DELETE',
      headers: { Cookie: cookie }
    });
    assert.equal(clearRes.status, 200);
    const detailCleared = (await (await fetch(`${base}/api/org/playlists/${encodeURIComponent(pl.id)}`, { headers: { Cookie: cookie } })).json()).playlist;
    assert.equal(detailCleared.items[0].schedule, null);

    // 3. Fleet operations summary returns accurate online/offline/without_playlist counts
    const stamp = new Date().toISOString();
    const orgRow = await get(db, 'SELECT id FROM customers WHERE slug=?', ['coca-cola']);
    await run(db, "INSERT INTO licenses(id,customer_id,license_number,status,owner_organization_id,allocated_organization_id,created_at,updated_at) VALUES('ops-l1',?,'OPS-L1','ACTIVE',?,?,?,?)", [orgRow.id, orgId, orgId, stamp, stamp]);
    await run(db, "INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES('ops-t1',?,?,'ops-l1','Tela Sem Playlist','ACTIVE',?,?)", [orgRow.id, orgId, stamp, stamp]);
    await run(db, "INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES('ops-d1',?,?,'ops-t1','ops-u1','LG','TV','14','1.5.1','AUTHORIZED',?,?,?)", [orgRow.id, orgId, stamp, stamp, stamp]);
    const fleetRes = await fetch(`${base}/api/org/fleet/summary`, { headers: { Cookie: cookie } });
    assert.equal(fleetRes.status, 200);
    const fleet = await fleetRes.json();
    assert.ok(fleet.summary.without_playlist >= 1);
    assert.ok(fleet.screens.some((s) => s.id === 'ops-t1' && s.is_online === true && s.has_playlist === false && s.app_version === '1.5.1'));

    // 4. Isolated commercial demo seeder runs cleanly into a disposable DB
    const demoDb = path.join(demoTmpDir, 'demo.db');
    const demoMedia = path.join(demoTmpDir, 'media');
    const seeded = await seedCommercialDemo({ dbPath: demoDb, mediaDir: demoMedia });
    assert.equal(seeded.counts.templates, 5);
    assert.equal(seeded.counts.playlists, 2);
    assert.equal(seeded.counts.screens, 3);
    assert.equal(seeded.counts.campaigns, 3);
    assert.ok(seeded.counts.playbackEvents >= 100);
    assert.ok(fs.existsSync(demoDb));
  } finally {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    await runtime.close();
    fs.rmSync(tempMediaDir, { recursive: true, force: true });
    fs.rmSync(demoTmpDir, { recursive: true, force: true });
  }
});

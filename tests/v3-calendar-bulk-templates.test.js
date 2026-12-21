const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tempMediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-v3-cal-media-'));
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

test('Frentes D, E e Audience V3: calendário central de programação, atribuição em lote, presets de templates e diagnóstico de sensores', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const db = runtime.db;
  let server;
  try {
    server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const adminCookie = await loginCookie(base, 'admin@cocacola.local', 'TechPlay123!');
    const me = await (await fetch(`${base}/api/auth/me`, { headers: { Cookie: adminCookie } })).json();
    const orgId = me.user.organizationId;

    const cust = await get(db, 'SELECT id FROM customers LIMIT 1');
    const ts = nowIso();
    for (const idx of ['1', '2']) {
      await run(db, `INSERT OR IGNORE INTO licenses (id,customer_id,owner_organization_id,allocated_organization_id,license_number,status,created_at,updated_at)
        VALUES (?,?,?,?,?,'ACTIVE',?,?)`, [`lic-cal-${idx}`, cust.id, orgId, orgId, `LIC-CAL-${idx}`, ts, ts]);
      await run(db, `INSERT OR IGNORE INTO terminals (id,customer_id,organization_id,license_id,name,location_label,status,created_at,updated_at)
        VALUES (?,?,?,?,?,?,'ACTIVE',?,?)`, [`term-cal-${idx}`, cust.id, orgId, `lic-cal-${idx}`, `Tela Escala ${idx}`, 'Matriz SP', ts, ts]);
    }

    const pl = (await (await fetch(`${base}/api/org/playlists`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Grade Matriz V3' })
    })).json()).playlist;

    // 1. Calendário central detecta telas sem playlist
    const calBefore = await (await fetch(`${base}/api/org/programming/calendar`, { headers: { Cookie: adminCookie } })).json();
    assert.ok(calBefore.conflicts.some((c) => c.kind === 'SCREEN_WITHOUT_PLAYLIST' && c.terminal_id === 'term-cal-1'));

    // 2. Atribuição em lote (bulk-assign-playlist)
    const verBefore = (await get(db, 'SELECT version FROM playlists WHERE id=?', [pl.id])).version;
    const bulkRes = await fetch(`${base}/api/org/fleet/bulk-assign-playlist`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ terminalIds: ['term-cal-1', 'term-cal-2'], playlistId: pl.id })
    });
    assert.equal(bulkRes.status, 200);
    const bulkBody = await bulkRes.json();
    assert.equal(bulkBody.updated_count, 2);
    const verAfter = (await get(db, 'SELECT version FROM playlists WHERE id=?', [pl.id])).version;
    assert.equal(verAfter, verBefore + 1);

    const auditLog = await get(db, `SELECT action FROM audit_logs WHERE action='TERMINAL_BULK_PLAYLIST_ASSIGNED'`);
    assert.ok(auditLog, 'Atribuição em lote deve gravar auditoria');

    // Conflito de tela sem playlist deve desaparecer para term-cal-1/2
    const calAfter = await (await fetch(`${base}/api/org/programming/calendar?location=Matriz`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(calAfter.screens.length, 2);
    assert.ok(!calAfter.conflicts.some((c) => c.kind === 'SCREEN_WITHOUT_PLAYLIST' && c.terminal_id === 'term-cal-1'));

    // 3. Templates V3: tipografia/alinhamento + presets personalizados da empresa
    const prevRes = await fetch(`${base}/api/org/content-templates/preview`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        templateKey: 'product-catalog-grid',
        orientation: '16:9',
        fontStyle: 'editorial',
        headerAlign: 'center',
        fields: { title: 'Vitrine Especial', item1Name: 'Café Gourmet', item1Price: 'R$ 24,90' }
      })
    });
    assert.equal(prevRes.status, 200);
    const prevJson = await prevRes.json();
    const svgOut = String(prevJson.svg || prevJson.preview_svg || prevJson.preview || '');
    assert.ok(svgOut.includes('Georgia') || svgOut.includes('serif') || svgOut.includes('data:image/svg+xml'));

    const presetCreate = await fetch(`${base}/api/org/content-templates/presets`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Padrão Vitrine Matriz',
        templateKey: 'product-catalog-grid',
        orientation: '16:9',
        fontStyle: 'editorial',
        headerAlign: 'center',
        fields: { title: 'Vitrine Padrão' }
      })
    });
    assert.equal(presetCreate.status, 200);
    const preset = (await presetCreate.json()).preset;
    const presetList = await (await fetch(`${base}/api/org/content-templates/presets`, { headers: { Cookie: adminCookie } })).json();
    assert.ok(presetList.presets.some((p) => p.id === preset.id));

    // 4. Audience V3: sensor ativado sem dados nas últimas 24h aparece no sensor_health
    const sensorRes = await fetch(`${base}/api/org/audience/sensors/term-cal-1`, {
      method: 'PUT',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true, sensorType: 'USB_CAMERA', privacyNoticeAck: true, retentionDays: 30 })
    });
    // Contrato real (UI 24-audience e teste V2): ciência de privacidade em privacyNoticeAck.
    assert.equal(sensorRes.status, 200);
    const audSummary = await (await fetch(`${base}/api/org/audience/summary`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(audSummary.sensor_health.enabled_count, 1);
    assert.equal(audSummary.sensor_health.inactive_over_24h_count, 1);
    assert.ok(audSummary.playback_correlation && typeof audSummary.playback_correlation.reported_playback_events === 'number');
  } finally {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    }
    await runtime.close();
    fs.rmSync(tempMediaDir, { recursive: true, force: true });
  }
});

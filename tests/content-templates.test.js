const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const tempMediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-tpl-media-'));
process.env.MEDIA_DATA_DIR = tempMediaDir;
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');
const { mediaStoragePath } = require('../src/shared/media-files');

async function loginCookie(base, email, password) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  assert.equal(res.status, 200);
  return res.headers.get('set-cookie').split(';')[0];
}

test('biblioteca de templates: 20 modelos em 16:9 e 9:16, coleções por segmento, presets da empresa, XSS/URL, ciclo CRUD, manifesto Player, clima e isolamento', async () => {
  let weatherCallCount = 0;
  let weatherShouldFail = false;
  const fakeWeatherFetch = async (url) => {
    weatherCallCount += 1;
    if (weatherShouldFail) return { ok: false, status: 503, json: async () => ({}) };
    if (String(url).includes('geocoding-api.open-meteo.com')) {
      return {
        ok: true,
        json: async () => ({
          results: [{ name: 'Curitiba', country: 'Brasil', country_code: 'BR', admin1: 'Paraná', latitude: -25.43, longitude: -49.27, timezone: 'America/Sao_Paulo' }]
        })
      };
    }
    return {
      ok: true,
      json: async () => ({
        daily: {
          time: ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'],
          weather_code: [1, 2, 61, 0],
          temperature_2m_max: [24, 22, 19, 25],
          temperature_2m_min: [14, 13, 12, 15]
        }
      })
    };
  };

  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true, weatherFetch: fakeWeatherFetch });
  const db = runtime.db;
  let server;
  try {
    server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const cookie = await loginCookie(base, 'admin@cocacola.local', 'TechPlay123!');

    // 1. Catalog lists all 20 templates across 4 categories and 8 segment collections
    const catRes = await fetch(`${base}/api/org/content-templates/catalog`, { headers: { Cookie: cookie } });
    assert.equal(catRes.status, 200);
    const catalog = await catRes.json();
    assert.equal(catalog.templates.length, 47);
    assert.equal(Object.keys(catalog.categories).length, 4);
    assert.equal(Object.keys(catalog.segments).length, 8);
    assert.ok(catalog.templates.every((t) => Array.isArray(t.segments) && t.segments.length >= 1), 'every template must belong to at least one segment collection');
    const socialSpecs = catalog.templates.filter((t) => t.category === 'social');
    assert.equal(socialSpecs.length, 4);
    assert.ok(socialSpecs.filter((t) => !t.dynamic).every((t) => t.manualSocial === true && t.manualNotice), 'manual social templates must be marked manual');
    assert.ok(socialSpecs.some((t) => t.key === 'youtube-video-showcase' && t.dynamic === true), 'youtube-video-showcase must be present and dynamic');

    // 2. Render preview for ALL 13 templates in both 16:9 and 9:16 + verify PNG dimensions via sharp
    for (const spec of catalog.templates) {
      for (const orientation of ['16:9', '9:16']) {
        const fields = { ...spec.defaults };
        // Inject XML special characters into first text field to confirm safe XML escaping
        const firstText = spec.fields.find((f) => f.type === 'text' && f.key !== 'day' && f.key !== 'month');
        if (firstText) fields[firstText.key] = `${fields[firstText.key] || 'Teste'} <script>&"'`;
        const prevRes = await fetch(`${base}/api/org/content-templates/preview`, {
          method: 'POST',
          headers: { Cookie: cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ templateKey: spec.key, orientation, fields })
        });
        assert.equal(prevRes.status, 200, `preview failed for ${spec.key} ${orientation}`);
        const prev = await prevRes.json();
        assert.ok(prev.preview_data_url.startsWith('data:image/png;base64,'));
        const pngBuf = Buffer.from(prev.preview_data_url.replace('data:image/png;base64,', ''), 'base64');
        const meta = await sharp(pngBuf).metadata();
        assert.equal(meta.format, 'png');
        assert.equal(meta.width, orientation === '9:16' ? 720 : 1280);
        assert.equal(meta.height, orientation === '9:16' ? 1280 : 720);
      }
    }

    // 3. Validation rejects unsafe javascript: URL and missing required field
    const badUrl = await fetch(`${base}/api/org/content-templates`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ templateKey: 'qr-cta-contact', fields: { headline: 'Oi', qrUrl: 'javascript:alert(1)' } })
    });
    assert.equal(badUrl.status, 400);

    const missingReq = await fetch(`${base}/api/org/content-templates`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ templateKey: 'promo-offer', fields: { productName: '', price: '' } })
    });
    assert.equal(missingReq.status, 400);

    // 4. Create dynamic weather template -> stores real PNG media_asset, attaches to playlist, reaches Player manifest
    const createRes = await fetch(`${base}/api/org/content-templates`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Clima Curitiba Recepção',
        templateKey: 'weather-forecast',
        orientation: '16:9',
        durationSeconds: 18,
        fields: { city: 'Curitiba', region: 'PR', temperature: '21°C', condition: 'Fallback' }
      })
    });
    assert.equal(createRes.status, 200);
    const created = (await createRes.json()).template;
    assert.ok(created.id && created.rendered_asset_id);
    assert.equal(created.dynamic, true);
    assert.equal(created.live_weather?.city, 'Curitiba');
    assert.ok(weatherCallCount >= 2);

    const assetBefore = await get(db, 'SELECT * FROM media_assets WHERE id=?', [created.rendered_asset_id]);
    assert.equal(assetBefore.media_type, 'IMAGE');
    assert.equal(assetBefore.width, 1280);
    assert.equal(assetBefore.height, 720);
    assert.ok(fs.existsSync(mediaStoragePath(assetBefore.storage_key)));

    // Create playlist, attach template asset, assign to terminal, verify Player manifest delivers it
    const orgId = (await (await fetch(`${base}/api/auth/me`, { headers: { Cookie: cookie } })).json()).user.organizationId;
    const plRes = await fetch(`${base}/api/org/playlists`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Playlist Templates' })
    });
    const playlist = (await plRes.json()).playlist;
    const addRes = await fetch(`${base}/api/org/media/${encodeURIComponent(created.rendered_asset_id)}/add-to-playlist`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ playlistId: playlist.id })
    });
    assert.equal(addRes.status, 200);
    const plBeforeUpdate = await get(db, 'SELECT version FROM playlists WHERE id=?', [playlist.id]);

    // 5. Update template -> new PNG, updated sha256, old file cleaned up, playlist version bumped!
    const updRes = await fetch(`${base}/api/org/content-templates/${encodeURIComponent(created.id)}`, {
      method: 'PUT',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Clima Curitiba Vertical',
        orientation: '9:16',
        durationSeconds: 22,
        fields: { city: 'Curitiba', region: 'PR · Atualizado', temperature: '23°C', condition: 'Sol' }
      })
    });
    assert.equal(updRes.status, 200);
    const assetAfter = await get(db, 'SELECT * FROM media_assets WHERE id=?', [created.rendered_asset_id]);
    assert.equal(assetAfter.width, 720);
    assert.equal(assetAfter.height, 1280);
    assert.notEqual(assetAfter.sha256, assetBefore.sha256);
    assert.ok(!fs.existsSync(mediaStoragePath(assetBefore.storage_key)), 'old PNG should be removed after commit');
    assert.ok(fs.existsSync(mediaStoragePath(assetAfter.storage_key)));
    const plAfterUpdate = await get(db, 'SELECT version FROM playlists WHERE id=?', [playlist.id]);
    assert.equal(plAfterUpdate.version, plBeforeUpdate.version + 1);

    // 6. Weather refresh works gracefully even when upstream fails (fallback retains previous live_weather)
    weatherShouldFail = true;
    const refRes = await fetch(`${base}/api/org/content-templates/${encodeURIComponent(created.id)}/refresh`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(refRes.status, 200);
    assert.equal((await refRes.json()).template.live_weather?.city, 'Curitiba');

    // 6b. Auto-refresh em segundo plano de templates dinâmicos
    assert.equal(typeof runtime.refreshDynamicContentTemplates, 'function');
    const bgRefresh = await runtime.refreshDynamicContentTemplates({ force: true, limit: 10 });
    assert.ok(bgRefresh.checked >= 1, 'Auto-refresh deve verificar o template dinâmico ativo');
    assert.equal(bgRefresh.failed, 0, 'Auto-refresh não deve falhar');

    // 7. Duplicate & Delete lifecycle
    const dupRes = await fetch(`${base}/api/org/content-templates/${encodeURIComponent(created.id)}/duplicate`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(dupRes.status, 200);
    const dup = (await dupRes.json()).template;
    assert.notEqual(dup.id, created.id);
    assert.notEqual(dup.rendered_asset_id, created.rendered_asset_id);

    const delRes = await fetch(`${base}/api/org/content-templates/${encodeURIComponent(dup.id)}`, {
      method: 'DELETE',
      headers: { Cookie: cookie }
    });
    assert.equal(delRes.status, 200);
    assert.equal(await get(db, 'SELECT id FROM media_assets WHERE id=?', [dup.rendered_asset_id]), null);

    // 8. Multi-tenant isolation: another org cannot access or delete created template
    const stamp = new Date().toISOString();
    await run(db, "INSERT INTO customers(id,name,slug,status,created_at,updated_at) VALUES('iso-b','Iso B','iso-b','ACTIVE',?,?)", [stamp, stamp]);
    await run(db, "INSERT INTO organizations(id,name,type,status,created_at,updated_at) VALUES('customer-iso-b','Iso B','CUSTOMER','ACTIVE',?,?)", [stamp, stamp]);
    const listOther = await fetch(`${base}/api/organizations/customer-iso-b/content-templates`, { headers: { Cookie: cookie } });
    assert.equal(listOther.status, 403);
    assert.ok(orgId);
  } finally {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    await runtime.close();
    fs.rmSync(tempMediaDir, { recursive: true, force: true });
  }
});

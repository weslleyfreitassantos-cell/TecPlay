const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const test = require('node:test');
const path = require('node:path');
const { createApp } = require('../src/server');
const { get } = require('../src/db');

const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

test('Playlist editor exposes reusable diagramação and per-media region selection', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const styles = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  const androidPlayer = fs.readFileSync(path.join(__dirname, '..', 'TecPlayer', 'app', 'src', 'main', 'java', 'com', 'techplay', 'tecplayer', 'MainActivity.kt'), 'utf8');
  const sourceNavigation = app.match(/function programmingSourceTabsMarkup\(\) \{([\s\S]*?)\n\}/)?.[1] || '';
  assert.match(app, /frame: \{ label: 'Diagramação'/);
  assert.match(sourceNavigation, /programming-back-tab[^`]*Voltar/);
  assert.doesNotMatch(sourceNavigation, /Diagramação|\['frame'/);
  assert.doesNotMatch(app, /data-action="playlist-diagram"/);
  assert.doesNotMatch(app, /data-action="playlist-open-frame"/);
  assert.doesNotMatch(app, /data-playlist-section="frame"/);
  assert.match(app, /data-playlist-region/);
  assert.match(app, /zoneId: row\.dataset\.zoneId \|\| 'main'/);
  assert.match(app, /data-action="techplay-module-new" data-module-key="frame" data-resource-type="layout"/);
  assert.match(app, /data-action="techplay-module-edit" data-module-key="frame"/);
  assert.match(app, /playlist-item-primary/);
  assert.match(app, /playlist-item-duration-setting/);
  assert.match(app, /regionNav\.append\(select\)/);
  assert.match(app, /regionWorkspace\.append\(panel\)/);
  assert.match(app, /playlistEditorMarkupWithoutHeaderBack/);
  assert.match(app, /Ações de diagramação/);
  assert.match(app, /const attachToCurrentPlaylist = moduleKey === 'frame' && !resource && state\.view === 'playlists' && state\.playlistId/);
  assert.match(app, /Diagramação criada e associada à playlist\./);
  assert.match(app, /data-frame-layout-card/);
  assert.match(app, /data-frame-live-preview/);
  assert.match(app, /layout\?\.orientation/);
  assert.match(app, /data-frame-custom-editor/);
  assert.match(app, /data-action="frame-zone-add"/);
  assert.match(app, /name="footerEnabled"/);
  assert.match(app, /name="footerWidget"/);
  assert.match(app, /name="footerTemplate"/);
  assert.match(app, /name="footerLogo"/);
  assert.match(app, /name="footerWeather"/);
  assert.match(app, /frame-zone-resize-handle/);
  assert.match(app, /const formElement = document\.querySelector\('#activeModal'\)/);
  assert.match(styles, /\.frame-layout-gallery/);
  assert.match(styles, /\.frame-custom-workspace/);
  assert.match(styles, /\.frame-footer-preview/);
  assert.match(styles, /\.playlist-frame-preview-zone/);
  assert.match(styles, /\.frame-layout-canvas--large\.is-portrait/);
  assert.match(styles, /\.playlist-item-controls/);
  assert.match(androidPlayer, /private val frameZonePlayers = mutableMapOf<String, MediaPlayer>\(\)/);
  const frameVideoRenderer = androidPlayer.match(/private fun playFrameZone\([\s\S]*?\n    private fun downloadBitmap/)[0];
  assert.match(frameVideoRenderer, /TextureView\(this\)/);
  assert.match(frameVideoRenderer, /player\.prepareAsync\(\)/);
  assert.doesNotMatch(frameVideoRenderer, /texture\.setBackgroundColor/);
  assert.doesNotMatch(frameVideoRenderer, /VideoView\(this\)/);
});

async function fixture(options = {}) {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true, ...options });
  const server = await new Promise((resolve) => { const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = async (jar, url, options = {}) => {
    const response = await fetch(base + url, { ...options, headers: { 'Content-Type': 'application/json', ...(jar.cookie ? { Cookie: jar.cookie } : {}), ...(options.headers || {}) } });
    const cookie = response.headers.get('set-cookie'); if (cookie) jar.cookie = cookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  const upload = async (jar, name) => {
    const form = new FormData(); form.append('files', new Blob([PNG_1X1], { type: 'image/png' }), name);
    const response = await fetch(`${base}/api/org/media`, { method: 'POST', body: form, headers: jar.cookie ? { Cookie: jar.cookie } : {} });
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  return { runtime, api, upload, close: () => new Promise((resolve) => server.close(async () => { await runtime.close(); resolve(); })) };
}

test('Custom frame and interactive footer settings reach the player manifest', async () => {
  const currencyFetch = async (url) => {
    const [base, quote] = String(url).split('/').slice(-2);
    return new Response(JSON.stringify({ date: '2026-11-27', base: base.toUpperCase(), quote: quote.toUpperCase(), rate: base.toUpperCase() === 'USD' ? 5.4 : 6.2 }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const env = await fixture({ currencyFetch });
  try {
    const jar = {};
    const login = await env.api(jar, '/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    assert.equal(login.status, 200);
    const logo = (await env.upload(jar, 'company-logo.png')).body.assets[0];
    const mainAsset = (await env.upload(jar, 'custom-main.png')).body.assets[0];
    const weatherResource = await env.api(jar, '/api/org/techplay/modules/weather/resources', { method: 'POST', body: JSON.stringify({
      name: 'São Paulo', resourceType: 'city', identifier: 'São Paulo',
      config: { city: 'São Paulo', country: 'Brasil', countryCode: 'BR', latitude: -23.55, longitude: -46.63, unit: 'CELSIUS', forecast: { days: Array.from({ length: 7 }, (_, index) => ({ date: new Date(Date.now() + index * 86_400_000).toISOString().slice(0, 10), code: 1, max: 28, min: 19 })), fetchedAt: new Date().toISOString() } }
    }) });
    assert.equal(weatherResource.status, 200);
    const playlist = await env.api(jar, '/api/org/playlists', { method: 'POST', body: JSON.stringify({ name: 'Frame personalizado', items: [{ mediaAssetId: mainAsset.id, zoneId: 'main', durationSeconds: 10 }] }) });
    assert.equal(playlist.status, 200);
    const invalidFrame = await env.api(jar, '/api/org/techplay/modules/frame/resources', { method: 'POST', body: JSON.stringify({
      name: 'Geometria inválida', resourceType: 'layout', config: { layoutKey: 'custom', zones: [{ id: 'main', label: 'Tela', x: -1, y: 0, width: 101, height: 100 }] }
    }) });
    assert.equal(invalidFrame.status, 400);
    const emptyFooter = await env.api(jar, '/api/org/techplay/modules/frame/resources', { method: 'POST', body: JSON.stringify({
      name: 'Rodapé sem conteúdo', resourceType: 'layout', config: { layoutKey: 'footer', footer: { enabled: true, widgets: [] } }
    }) });
    assert.equal(emptyFooter.status, 400);
    const frame = await env.api(jar, '/api/org/techplay/modules/frame/resources', { method: 'POST', body: JSON.stringify({
      name: 'Rodapé da empresa', resourceType: 'layout', config: {
        layoutKey: 'custom', orientation: 'landscape',
        zones: [
          { id: 'main', label: 'Tela principal', x: 0, y: 0, width: 100, height: 82 },
          { id: 'footer', label: 'Rodapé', x: 0, y: 82, width: 100, height: 18 }
        ],
        footer: { enabled: true, templateKey: 'company-info', backgroundColor: '#102033', textColor: '#ffffff', accentColor: '#26c281', logoAssetId: logo.id, weatherResourceId: weatherResource.body.resource.id, widgets: ['logo', 'clock', 'weather', 'quotes'], currencyPairs: ['USD/BRL', 'EUR/BRL'] }
      }
    }) });
    assert.equal(frame.status, 200);
    const attached = await env.api(jar, `/api/org/techplay/modules/frame/resources/${frame.body.resource.id}/attach-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: playlist.body.playlist.id }) });
    assert.equal(attached.status, 200);
    const license = await get(env.runtime.db, "SELECT id FROM licenses WHERE status='AVAILABLE' LIMIT 1");
    const deviceUuid = 'custom-frame-device';
    const registered = await env.api({}, '/api/player/register', { method: 'POST', body: JSON.stringify({ deviceUuid, manufacturer: 'Test', model: 'TV', androidVersion: '14' }) });
    const activated = await env.api(jar, '/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: registered.body.state.activationCode, terminalName: 'Custom frame TV', licenseId: license.id }) });
    assert.equal(activated.status, 200);
    await env.api(jar, `/api/org/terminals/${activated.body.activation.terminalId}/playlist`, { method: 'PUT', body: JSON.stringify({ playlistId: playlist.body.playlist.id }) });
    const manifest = await env.api({}, `/api/player/manifest/${deviceUuid}`);
    assert.equal(manifest.status, 200);
    assert.equal(manifest.body.manifest.frame.layout_key, 'custom');
    assert.deepEqual(manifest.body.manifest.frame.zones.map((zone) => [zone.id, zone.x, zone.y, zone.width, zone.height]), [['main', 0, 0, 100, 82], ['footer', 0, 82, 100, 18]]);
    assert.equal(manifest.body.manifest.frame.footer.enabled, true);
    assert.deepEqual(manifest.body.manifest.frame.footer.widgets, ['logo', 'clock', 'weather', 'quotes']);
    assert.match(manifest.body.manifest.frame.footer.logo_url, new RegExp(logo.id));
    assert.equal(manifest.body.manifest.frame.footer.weather.city, 'São Paulo');
    assert.deepEqual(manifest.body.manifest.frame.footer.rates.map((rate) => [rate.base, rate.quote, rate.rate]), [['USD', 'BRL', 5.4], ['EUR', 'BRL', 6.2]]);
  } finally {
    await env.close();
  }
});

test('Frame is reusable across playlists and footer stays free of playlist media', async () => {
  const env = await fixture();
  try {
    const jar = {};
    const login = await env.api(jar, '/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    assert.equal(login.status, 200);
    const frameCatalog = await env.api(jar, '/api/org/techplay/modules/frame');
    assert.equal(frameCatalog.status, 200);
    const availableLayouts = frameCatalog.body.layouts || [];
    for (const layoutKey of ['fullscreen', 'footer', 'split', 'split-footer', 'main-side-footer', 'vertical-split', 'portrait-footer', 'grid-2x2', 'columns-3']) {
      assert.ok(availableLayouts.some((layout) => layout.key === layoutKey), `expected Frame preset ${layoutKey}`);
    }
    const portraitLayout = availableLayouts.find((layout) => layout.key === 'portrait-footer');
    assert.equal(portraitLayout.orientation, 'portrait');
    assert.equal(portraitLayout.aspectRatio, '9:16');
    const mainAsset = (await env.upload(jar, 'main.png')).body.assets[0];
    const footerAsset = (await env.upload(jar, 'footer.png')).body.assets[0];
    const playlistA = await env.api(jar, '/api/org/playlists', { method: 'POST', body: JSON.stringify({ name: 'Recepção', items: [] }) });
    const playlistB = await env.api(jar, '/api/org/playlists', { method: 'POST', body: JSON.stringify({ name: 'Vitrine', items: [] }) });
    assert.equal(playlistA.status, 200);
    assert.equal(playlistB.status, 200);

    const createdFrame = await env.api(jar, '/api/org/techplay/modules/frame/resources', { method: 'POST', body: JSON.stringify({ name: 'Vertical + rodapé', resourceType: 'layout', config: { layoutKey: 'portrait-footer' } }) });
    assert.equal(createdFrame.status, 200);
    assert.equal(createdFrame.body.resource.config.orientation, 'portrait');
    assert.equal(createdFrame.body.resource.config.aspectRatio, '9:16');
    assert.deepEqual(createdFrame.body.resource.config.zones.map((zone) => zone.id), ['main', 'footer']);
    const frameId = createdFrame.body.resource.id;
    for (const playlist of [playlistA.body.playlist, playlistB.body.playlist]) {
      const attached = await env.api(jar, `/api/org/techplay/modules/frame/resources/${frameId}/attach-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: playlist.id }) });
      assert.equal(attached.status, 200);
    }

    const conflictFrame = await env.api(jar, '/api/org/techplay/modules/frame/resources', { method: 'POST', body: JSON.stringify({ name: 'Tela cheia', resourceType: 'layout', config: { layoutKey: 'fullscreen' } }) });
    const conflict = await env.api(jar, `/api/org/techplay/modules/frame/resources/${conflictFrame.body.resource.id}/attach-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: playlistA.body.playlist.id }) });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.code, 'PLAYLIST_FRAME_ALREADY_ASSIGNED');

    const updated = await env.api(jar, `/api/org/playlists/${playlistA.body.playlist.id}`, { method: 'PUT', body: JSON.stringify({ name: 'Recepção', items: [{ mediaAssetId: mainAsset.id, zoneId: 'main', durationSeconds: 10 }, { mediaAssetId: footerAsset.id, zoneId: 'footer', durationSeconds: 10 }] }) });
    assert.equal(updated.status, 200);
    assert.deepEqual(updated.body.playlist.items.map((item) => item.zone_id), ['main', 'main']);
    assert.equal(updated.body.playlist.frame.resource_id, frameId);

    const license = await get(env.runtime.db, "SELECT id FROM licenses WHERE license_number='CC-000010'");
    const registered = await env.api({}, '/api/player/register', { method: 'POST', body: JSON.stringify({ deviceUuid: 'frame-manifest-device', manufacturer: 'Test', model: 'TV', androidVersion: '14' }) });
    const activated = await env.api(jar, '/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: registered.body.state.activationCode, terminalName: 'Frame TV', licenseId: license.id }) });
    await env.api(jar, `/api/org/terminals/${activated.body.activation.terminalId}/playlist`, { method: 'PUT', body: JSON.stringify({ playlistId: playlistA.body.playlist.id }) });
    const manifest = await env.api({}, '/api/player/manifest/frame-manifest-device');
    assert.equal(manifest.status, 200);
    assert.equal(manifest.body.manifest.frame.layout_key, 'portrait-footer');
    assert.equal(manifest.body.manifest.frame.orientation, 'portrait');
    assert.equal(manifest.body.manifest.frame.aspect_ratio, '9:16');
    assert.deepEqual(manifest.body.manifest.frame.zones.map((zone) => [zone.id, zone.items.length]), [['main', 2], ['footer', 0]]);
    assert.ok(manifest.body.manifest.frame.zones[0].items.some((item) => item.media_id === footerAsset.id));
  } finally {
    await env.close();
  }
});

test('playlist updates retain item ids and accept queued playback for retained media', async () => {
  const env = await fixture();
  try {
    const jar = {};
    const login = await env.api(jar, '/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    assert.equal(login.status, 200);
    const asset = (await env.upload(jar, 'playback.png')).body.assets[0];
    const created = await env.api(jar, '/api/org/playlists', { method: 'POST', body: JSON.stringify({ name: 'Playback', items: [{ mediaAssetId: asset.id, durationSeconds: 10 }] }) });
    assert.equal(created.status, 200);
    const playlist = created.body.playlist;
    const existingItemId = playlist.items[0].id;

    const updated = await env.api(jar, `/api/org/playlists/${playlist.id}`, { method: 'PUT', body: JSON.stringify({ name: playlist.name, playbackMode: playlist.playback_mode, items: [{ mediaAssetId: asset.id, durationSeconds: 15 }] }) });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.playlist.items[0].id, existingItemId);

    const license = await get(env.runtime.db, "SELECT id FROM licenses WHERE status='AVAILABLE' LIMIT 1");
    const deviceUuid = 'playback-stale-item-device';
    const registered = await env.api({}, '/api/player/register', { method: 'POST', body: JSON.stringify({ deviceUuid, manufacturer: 'Test', model: 'TV', androidVersion: '14' }) });
    const activated = await env.api(jar, '/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: registered.body.state.activationCode, terminalName: 'Playback TV', licenseId: license.id }) });
    assert.equal(activated.status, 200);
    await env.api(jar, `/api/org/terminals/${activated.body.activation.terminalId}/playlist`, { method: 'PUT', body: JSON.stringify({ playlistId: playlist.id }) });

    const recorded = await env.api({}, '/api/player/playback', { method: 'POST', body: JSON.stringify({
      deviceUuid,
      playlistItemId: 'obsolete-queued-item-id',
      mediaAssetId: asset.id,
      durationSeconds: 15,
      playedAt: new Date().toISOString(),
      eventId: 'queued-event-after-playlist-edit'
    }) });
    assert.equal(recorded.status, 200);
    assert.equal(recorded.body.event.playlist_item_id, existingItemId);
    assert.equal(recorded.body.event.media_asset_id, asset.id);
  } finally {
    await env.close();
  }
});

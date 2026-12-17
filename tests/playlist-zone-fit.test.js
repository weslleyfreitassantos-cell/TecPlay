const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { createApp } = require('../src/server');

test('cada área da tela dividida usa a forma de exibição escolhida; o padrão é ajustar automaticamente', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (url, { method = 'GET', body, cookie, secret } = {}) => {
    const response = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(secret ? { Authorization: `Device ${secret}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, headers: response.headers, body: await response.json().catch(() => null) };
  };
  const login = async (email) => (await call('/api/auth/login', { method: 'POST', body: { email, password: 'TechPlay123!' } })).headers.get('set-cookie').split(';')[0];
  try {
    const cookie = await login('admin@cocacola.local');
    const resource = (await call('/api/org/techplay/modules/frame/resources', { method: 'POST', cookie, body: { name: 'Dividida', config: { layoutKey: 'split' } } })).body.resource;
    const playlist = (await call('/api/org/playlists', { method: 'POST', cookie, body: { name: 'P' } })).body.playlist;
    await call(`/api/org/techplay/modules/frame/resources/${resource.id}/attach-to-playlist`, { method: 'POST', cookie, body: { playlistId: playlist.id } });
    const device = (await call('/api/player/register', { method: 'POST', body: { manufacturer: 'M', model: 'X' } })).body;
    const license = (await call('/api/studio/licenses', { cookie })).body.licenses[0];
    await call('/api/studio/activate', { method: 'POST', cookie, body: { activationCode: device.activation.activation_code, terminalName: 'T', licenseId: license.id } });
    const terminal = (await call('/api/studio/terminals', { cookie })).body.terminals[0];
    await call(`/api/org/terminals/${terminal.id}/playlist`, { method: 'PUT', cookie, body: { playlistId: playlist.id } });
    const zones = async () => Object.fromEntries((await call(`/api/player/manifest/${device.deviceUuid}`, { secret: device.deviceSecret })).body.manifest.frame.zones.map((z) => [z.id, z.fit]));
    const detail = async (id) => (await call(`/api/org/playlists/${id}`, { cookie })).body.playlist;
    const set = (zone, fit, who = cookie) => call(`/api/org/playlists/${playlist.id}/zones/${zone}/fit`, { method: 'PUT', cookie: who, body: { fit } });

    assert.deepEqual(await zones(), { main: 'contain', secondary: 'contain' });
    const before = (await detail(playlist.id)).version;
    assert.equal((await set('secondary', 'contain')).status, 200);
    assert.deepEqual(await zones(), { main: 'contain', secondary: 'contain' });
    assert.ok((await detail(playlist.id)).version > before);
    await call(`/api/org/playlists/${playlist.id}`, { method: 'PUT', cookie, body: { name: 'P2' } });
    assert.deepEqual((await detail(playlist.id)).zone_fit, { secondary: 'contain' });
    const copy = (await call(`/api/org/playlists/${playlist.id}/duplicate`, { method: 'POST', cookie, body: {} })).body.playlist;
    assert.deepEqual((await detail(copy.id)).zone_fit, { secondary: 'contain' });
    const positionResponse = await call(`/api/org/playlists/${playlist.id}/zones/main/fit`, { method: 'PUT', cookie, body: { fit: 'fill', position: { x: 20, y: 90 } } });
    assert.equal(positionResponse.status, 200);
    assert.equal((await detail(playlist.id)).zone_fit.main, 'fill');
    assert.deepEqual((await detail(playlist.id)).zone_positions, { main: { x: 20, y: 90 } });
    const manifest = (await call(`/api/player/manifest/${device.deviceUuid}`, { secret: device.deviceSecret })).body.manifest;
    assert.deepEqual(manifest.frame.zones.find((z) => z.id === 'main').position, { x: 20, y: 90 });
    assert.equal((await call(`/api/org/playlists/${playlist.id}/zones/main/fit`, { method: 'PUT', cookie, body: { fit: 'fill', position: { x: -1, y: 50 } } })).status, 400);
    const positionedCopy = (await call(`/api/org/playlists/${playlist.id}/duplicate`, { method: 'POST', cookie, body: {} })).body.playlist;
    assert.deepEqual((await detail(positionedCopy.id)).zone_positions, { main: { x: 20, y: 90 } });
    await set('main', 'stretch'); await set('secondary', 'fill');
    assert.deepEqual(await zones(), { main: 'stretch', secondary: 'fill' });
    assert.equal((await set('main', 'girar')).status, 400);
    assert.notEqual((await set('main', 'fill', await login('admin@techplay.local'))).status, 200);
    assert.deepEqual(await zones(), { main: 'stretch', secondary: 'fill' });
  } finally { await new Promise((resolve) => server.close(resolve)); await runtime.close(); }
});

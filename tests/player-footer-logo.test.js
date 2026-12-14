const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { createApp } = require('../src/server');

const png = (byte) => Buffer.concat([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'), Buffer.from([byte])]);

test('a TV baixa a logo do rodapé, que não é um item da playlist, e nada além dela', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (url, { method = 'GET', body, cookie, secret } = {}) => {
    const form = body instanceof FormData;
    const response = await fetch(base + url, { method, headers: { ...(form ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...(secret ? { Authorization: `Device ${secret}` } : {}) }, ...(body ? { body: form ? body : JSON.stringify(body) } : {}) });
    const data = (response.headers.get('content-type') || '').includes('json') ? await response.json() : null;
    return { status: response.status, headers: response.headers, body: data };
  };
  try {
    const cookie = (await call('/api/auth/login', { method: 'POST', body: { email: 'admin@cocacola.local', password: 'TechPlay123!' } })).headers.get('set-cookie').split(';')[0];
    const upload = async (name, byte) => {
      const form = new FormData(); form.append('files', new Blob([png(byte)], { type: 'image/png' }), name);
      const data = (await call('/api/org/media', { method: 'POST', body: form, cookie })).body;
      return (data.assets || data.media).find((a) => a.original_filename === name).id;
    };
    const [logo, outra] = [await upload('logo.png', 1), await upload('outra.png', 2)];
    const resource = (await call('/api/org/techplay/modules/frame/resources', { method: 'POST', cookie, body: { name: 'Rodapé', config: { layoutKey: 'footer', footer: { enabled: true, widgets: ['logo', 'clock'], logoAssetId: logo } } } })).body.resource;
    const playlist = (await call('/api/org/playlists', { method: 'POST', cookie, body: { name: 'Com rodapé' } })).body.playlist;
    await call(`/api/org/techplay/modules/frame/resources/${resource.id}/attach-to-playlist`, { method: 'POST', cookie, body: { playlistId: playlist.id } });
    const device = (await call('/api/player/register', { method: 'POST', body: { manufacturer: 'M', model: 'X' } })).body;
    const license = (await call('/api/studio/licenses', { cookie })).body.licenses[0];
    await call('/api/studio/activate', { method: 'POST', cookie, body: { activationCode: device.activation.activation_code, terminalName: 'T', licenseId: license.id } });
    const terminal = (await call('/api/studio/terminals', { cookie })).body.terminals[0];
    await call(`/api/org/terminals/${terminal.id}/playlist`, { method: 'PUT', cookie, body: { playlistId: playlist.id } });
    const manifest = (await call(`/api/player/manifest/${device.deviceUuid}`, { secret: device.deviceSecret })).body.manifest;
    const url = manifest.frame.footer.logo_url;
    assert.ok(url.endsWith(logo));
    assert.equal((await call(url, { secret: device.deviceSecret })).status, 200);
    assert.equal((await call(url.replace(logo, outra), { secret: device.deviceSecret })).status, 404, 'arquivo fora da playlist e do rodapé continua negado');
  } finally { await new Promise((resolve) => server.close(resolve)); await runtime.close(); }
});

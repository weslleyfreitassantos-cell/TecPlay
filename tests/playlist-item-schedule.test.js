const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { createApp } = require('../src/server');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

async function scenario(fn) {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (url, { method = 'GET', body, cookie, secret } = {}) => {
    const form = body instanceof FormData;
    const response = await fetch(base + url, { method, headers: { ...(form ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...(secret ? { Authorization: `Device ${secret}` } : {}) }, ...(body ? { body: form ? body : JSON.stringify(body) } : {}) });
    return { status: response.status, headers: response.headers, body: await response.json().catch(() => null) };
  };
  const login = async (email) => (await call('/api/auth/login', { method: 'POST', body: { email, password: 'TechPlay123!' } })).headers.get('set-cookie').split(';')[0];
  try {
    const cookie = await login('admin@cocacola.local');
    const form = new FormData();
    form.append('files', new Blob([PNG], { type: 'image/png' }), 'promo.png');
    const uploaded = await call('/api/org/media', { method: 'POST', body: form, cookie });
    const asset = (uploaded.body.assets || uploaded.body.media)[0];
    const playlist = (await call('/api/org/playlists', { method: 'POST', cookie, body: { name: 'Vitrine', items: [{ mediaAssetId: asset.id, durationSeconds: 10 }] } })).body.playlist;
    const item = playlist.items[0];
    const schedule = (body, who = cookie, itemId = item.id) => call(`/api/org/playlists/${playlist.id}/items/${itemId}/schedule`, { method: 'PUT', cookie: who, body });
    const detail = async (id = playlist.id) => (await call(`/api/org/playlists/${id}`, { cookie })).body.playlist;
    await fn({ call, login, cookie, asset, playlist, item, schedule, detail });
  } finally { await new Promise((resolve) => server.close(resolve)); await runtime.close(); }
}

const WEEK_LUNCH = { startDate: '2026-12-01', endDate: '2026-12-31', days: [1, 2, 3, 4, 5], startTime: '11:00', endTime: '14:00' };

test('agendamento da mídia chega ao app de TV e sobrevive a salvar a playlist de novo', () => scenario(async ({ call, cookie, asset, playlist, schedule, detail }) => {
  const saved = await schedule(WEEK_LUNCH);
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.ok((await detail()).version > playlist.version, 'a versão muda para a TV atualizar');

  await call(`/api/org/playlists/${playlist.id}`, { method: 'PUT', cookie, body: { name: 'Vitrine 2', items: [{ mediaAssetId: asset.id, durationSeconds: 15 }] } });
  assert.deepEqual((await detail()).items[0].schedule, WEEK_LUNCH);

  const device = (await call('/api/player/register', { method: 'POST', body: { manufacturer: 'M', model: 'X' } })).body;
  const license = (await call('/api/studio/licenses', { cookie })).body.licenses[0];
  const activated = await call('/api/studio/activate', { method: 'POST', cookie, body: { activationCode: device.activation.activation_code, terminalName: 'Balcão', licenseId: license.id } });
  assert.equal(activated.status, 200);
  const terminal = (await call('/api/studio/terminals', { cookie })).body.terminals[0];
  await call(`/api/org/terminals/${terminal.id}/playlist`, { method: 'PUT', cookie, body: { playlistId: playlist.id } });
  const manifest = (await call(`/api/player/manifest/${device.deviceUuid}`, { secret: device.deviceSecret })).body.manifest;
  assert.deepEqual(manifest.items[0].schedule, WEEK_LUNCH);
  assert.deepEqual(manifest.playback_slots[0].items[0].schedule, WEEK_LUNCH);

  const copy = (await call(`/api/org/playlists/${playlist.id}/duplicate`, { method: 'POST', cookie, body: {} })).body.playlist;
  assert.deepEqual((await detail(copy.id)).items[0].schedule, WEEK_LUNCH);
}));

test('agendamento vazio remove a regra; valores inválidos são recusados', () => scenario(async ({ schedule, detail }) => {
  await schedule(WEEK_LUNCH);
  for (const invalid of [{ startDate: '31/12/2026' }, { startDate: '2026-02-30' }, { startDate: '2026-12-10', endDate: '2026-12-01' }, { days: [7] }, { startTime: '25:00' }, { startTime: '10:00', endTime: '10:00' }]) {
    const response = await schedule(invalid);
    assert.equal(response.status, 400, JSON.stringify(invalid));
    assert.equal(response.body.code, 'INVALID_SCHEDULE');
  }
  assert.deepEqual((await detail()).items[0].schedule, WEEK_LUNCH, 'recusa não apaga a regra');
  assert.equal((await schedule({ startDate: '', endDate: '', days: [], startTime: '', endTime: '' })).status, 200);
  assert.equal((await detail()).items[0].schedule, null);
  // todos os dias marcados equivale a não filtrar por dia
  await schedule({ days: [0, 1, 2, 3, 4, 5, 6] });
  assert.equal((await detail()).items[0].schedule, null);
}));

test('outra empresa não agenda mídia alheia', () => scenario(async ({ login, schedule }) => {
  const root = await login('admin@techplay.local');
  assert.notEqual((await schedule(WEEK_LUNCH, root)).status, 200);
  assert.equal((await schedule(WEEK_LUNCH, undefined, 'item-inexistente')).status, 404);
}));

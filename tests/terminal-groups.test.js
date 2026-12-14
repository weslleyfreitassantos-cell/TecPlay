const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { createApp } = require('../src/server');

async function scenario(fn) {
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
    const playlist = async (name) => (await call('/api/org/playlists', { method: 'POST', cookie, body: { name } })).body.playlist.id;
    const screen = async (name) => {
      const device = (await call('/api/player/register', { method: 'POST', body: { manufacturer: 'M', model: name } })).body;
      const license = (await call('/api/studio/licenses', { cookie })).body.licenses.find((l) => l.status === 'AVAILABLE');
      await call('/api/studio/activate', { method: 'POST', cookie, body: { activationCode: device.activation.activation_code, terminalName: name, licenseId: license.id } });
      const terminal = (await call('/api/studio/terminals', { cookie })).body.terminals.find((t) => t.name === name);
      return { id: terminal.id, showing: async () => (await call(`/api/player/manifest/${device.deviceUuid}`, { secret: device.deviceSecret })).body.manifest?.playlist_id || null };
    };
    const groups = async () => (await call('/api/org/terminal-groups', { cookie })).body.groups;
    const save = (body, id) => call(`/api/org/terminal-groups${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', cookie, body });
    await fn({ call, login, cookie, playlist, screen, groups, save });
  } finally { await new Promise((resolve) => server.close(resolve)); await runtime.close(); }
}

test('publicar no grupo muda todas as telas dele de uma vez', () => scenario(async ({ playlist, screen, groups, save }) => {
  const [a, b, promo, menu] = [await screen('Balcão'), await screen('Vitrine'), await playlist('Promo'), await playlist('Cardápio')];
  const created = await save({ name: 'Loja Centro', terminalIds: [a.id, b.id], playlistId: promo });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  assert.deepEqual([await a.showing(), await b.showing()], [promo, promo]);
  await save({ name: 'Loja Centro', terminalIds: [a.id, b.id], playlistId: menu }, created.body.group.id);
  assert.deepEqual([await a.showing(), await b.showing()], [menu, menu]);
  const [group] = await groups();
  assert.deepEqual([group.name, group.playlist_name, group.terminal_ids.length], ['Loja Centro', 'Cardápio', 2]);
}));

test('cada tela fica em um grupo só; sair ou excluir o grupo não apaga o que está passando', () => scenario(async ({ call, cookie, playlist, screen, groups, save }) => {
  const [a, b, promo, menu] = [await screen('Balcão'), await screen('Vitrine'), await playlist('Promo'), await playlist('Cardápio')];
  const first = (await save({ name: 'Um', terminalIds: [a.id, b.id], playlistId: promo })).body.group;
  const second = (await save({ name: 'Dois', terminalIds: [b.id], playlistId: menu })).body.group;
  const byName = Object.fromEntries((await groups()).map((g) => [g.name, g.terminal_ids]));
  assert.deepEqual(byName, { Um: [a.id], Dois: [b.id] });
  await save({ name: 'Um', terminalIds: [], playlistId: promo }, first.id);
  assert.equal(await a.showing(), promo);
  assert.equal((await call(`/api/org/terminal-groups/${second.id}`, { method: 'DELETE', cookie })).status, 200);
  assert.equal(await b.showing(), menu);
}));

test('excluir a playlist não quebra o grupo', () => scenario(async ({ call, cookie, playlist, screen, groups, save }) => {
  const [a, promo] = [await screen('Balcão'), await playlist('Promo')];
  await save({ name: 'Um', terminalIds: [a.id], playlistId: promo });
  assert.equal((await call(`/api/org/playlists/${promo}`, { method: 'DELETE', cookie })).status, 200);
  assert.equal((await groups())[0].playlist_id, null);
}));

test('nome obrigatório; tela ou playlist de outra empresa são recusadas', () => scenario(async ({ call, login, playlist, screen, groups, save }) => {
  const a = await screen('Balcão');
  assert.equal((await save({ name: ' ', terminalIds: [] })).status, 400);
  assert.equal((await save({ name: 'X', terminalIds: ['tela-de-outro'] })).status, 400);
  assert.equal((await save({ name: 'X', terminalIds: [a.id], playlistId: 'playlist-de-outro' })).status, 403);
  assert.equal((await groups()).length, 0);
  const signup = await call('/api/auth/register', { method: 'POST', body: { name: 'Ana', companyName: 'Padaria', email: 'ana@padaria.local', password: 'senha-longa-123', passwordConfirm: 'senha-longa-123' } });
  const other = signup.headers.get('set-cookie').split(';')[0];
  const mine = (await save({ name: 'Meu', terminalIds: [a.id] })).body.group;
  assert.equal((await call(`/api/org/terminal-groups/${mine.id}`, { method: 'PUT', cookie: other, body: { name: 'Invadido', terminalIds: [] } })).status, 404);
  assert.equal((await call(`/api/org/terminal-groups/${mine.id}`, { method: 'DELETE', cookie: other })).status, 404);
  assert.equal((await groups())[0].name, 'Meu');
}));

test('apagar uma playlist que está numa tela funciona e a tela fica sem playlist', () => scenario(async ({ call, cookie, playlist, screen }) => {
  const [a, promo] = [await screen('Balcão'), await playlist('Promo')];
  const terminal = (await call('/api/studio/terminals', { cookie })).body.terminals[0];
  await call(`/api/org/terminals/${terminal.id}/playlist`, { method: 'PUT', cookie, body: { playlistId: promo } });
  assert.equal((await call(`/api/org/playlists/${promo}`, { method: 'DELETE', cookie })).status, 200);
  assert.equal(await a.showing(), null);
}));

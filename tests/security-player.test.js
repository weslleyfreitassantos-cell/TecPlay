const assert = require('node:assert/strict');
const test = require('node:test');
const { createApp } = require('../src/server');
const { run } = require('../src/db');

async function withApp(options, fn) {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: 'test-secret', seed: true, ...options });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, { method = 'GET', body, secret, cookie, headers = {} } = {}) => {
    const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(secret ? { Authorization: `Device ${secret}` } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, headers: response.headers, body: await response.json().catch(() => null) };
  };
  const login = async () => (await call('/api/auth/login', { method: 'POST', body: { email: 'admin@cocacola.local', password: 'TechPlay123!' } })).headers.get('set-cookie').split(';')[0];
  try { await fn({ runtime, call, login, base }); } finally { await new Promise((resolve) => server.close(resolve)); await runtime.close(); }
}
const register = (call, body = {}, secret) => call('/api/player/register', { method: 'POST', body: { manufacturer: 'M', model: 'X', ...body }, secret });

test('codigo de ativacao nao depende de Math.random', () => withApp({}, async ({ call }) => {
  const original = Math.random;
  Math.random = () => 0.5;
  try {
    const first = await register(call);
    assert.match(first.body.activation.activation_code, /^\d{6}$/);
    assert.notEqual(first.body.activation.activation_code, '550000');
  } finally { Math.random = original; }
}));

test('tentativas erradas de ativacao sao limitadas por usuario', () => withApp({}, async ({ call, login }) => {
  const cookie = await login();
  const attempt = () => call('/api/studio/activate', { method: 'POST', cookie, body: { activationCode: '000000', terminalName: 'TV', licenseId: 'x' } });
  for (let index = 0; index < 10; index += 1) assert.equal((await attempt()).status, 404);
  const blocked = await attempt();
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.success, false);
}));

test('registro entrega segredo e passa a exigi-lo apos o primeiro uso', () => withApp({}, async ({ call }) => {
  const created = await register(call);
  const { deviceUuid, deviceSecret } = created.body;
  assert.ok(deviceSecret && deviceSecret.length >= 32);
  assert.equal((await call(`/api/player/activation/${deviceUuid}`)).status, 200, 'player antigo segue funcionando antes do primeiro uso');
  assert.equal((await call(`/api/player/activation/${deviceUuid}`, { secret: deviceSecret })).status, 200);
  assert.equal((await call(`/api/player/activation/${deviceUuid}`)).status, 401);
  assert.equal((await call(`/api/player/activation/${deviceUuid}`, { secret: 'errado' })).status, 401);
  assert.equal((await call(`/api/player/manifest/${deviceUuid}`)).status, 401);
  assert.equal((await call(`/api/player/media/${deviceUuid}/qualquer`)).status, 401);
  assert.equal((await call('/api/player/heartbeat', { method: 'POST', body: { deviceUuid } })).status, 401);
  assert.equal((await call('/api/player/playback', { method: 'POST', body: { deviceUuid } })).status, 401);
  assert.equal((await register(call, { deviceUuid })).status, 401);
  const again = await register(call, { deviceUuid }, deviceSecret);
  assert.equal(again.status, 200);
  assert.equal(again.body.deviceSecret, undefined, 'segredo confirmado nao e reemitido');
}));

test('segredo nao confirmado e reemitido quando a resposta se perde', () => withApp({}, async ({ call }) => {
  const first = await register(call);
  const second = await register(call, { deviceUuid: first.body.deviceUuid });
  assert.ok(second.body.deviceSecret);
  assert.notEqual(second.body.deviceSecret, first.body.deviceSecret);
}));

test('modo strict exige segredo e nao o entrega a dispositivo ja autorizado sem segredo', () => withApp({ deviceAuth: 'strict' }, async ({ runtime, call }) => {
  const created = await register(call);
  const { deviceUuid, deviceSecret } = created.body;
  assert.equal((await call(`/api/player/manifest/${deviceUuid}`)).status, 401);
  assert.equal((await call(`/api/player/manifest/${deviceUuid}`, { secret: deviceSecret })).status, 200);
  await run(runtime.db, "UPDATE devices SET secret_hash=NULL, secret_confirmed_at=NULL, status='AUTHORIZED' WHERE device_uuid=?", [deviceUuid]);
  assert.equal((await register(call, { deviceUuid })).status, 401);
  assert.equal((await call(`/api/player/manifest/${deviceUuid}`)).status, 401);
}));

test('segredo antigo nao trava o dispositivo quando o servidor nao tem mais o hash', () => withApp({}, async ({ runtime, call }) => {
  const { deviceUuid, deviceSecret } = (await register(call)).body;
  await run(runtime.db, 'UPDATE devices SET secret_hash=NULL, secret_confirmed_at=NULL WHERE device_uuid=?', [deviceUuid]);
  assert.equal((await call(`/api/player/activation/${deviceUuid}`, { secret: deviceSecret })).status, 200);
  const again = await register(call, { deviceUuid }, deviceSecret);
  assert.equal(again.status, 200);
  assert.ok(again.body.deviceSecret);
}));

test('escrita autenticada vinda de outra origem e recusada', () => withApp({}, async ({ call, login, base }) => {
  const cookie = await login();
  const post = (headers) => call('/api/org/children', { method: 'POST', cookie, headers, body: { name: 'Filial CSRF' } });
  for (const origin of ['https://atacante.exemplo', 'null']) assert.equal((await post({ Origin: origin })).status, 403, origin);
  assert.equal((await post({ Origin: base })).status, 200);
  assert.equal((await call('/api/org/children', { cookie, headers: { Origin: 'https://atacante.exemplo' } })).status, 200, 'leitura nao muda');
}));

test('respostas trazem cabecalhos de protecao', () => withApp({}, async ({ call }) => {
  const { headers } = await call('/health');
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.equal(headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(headers.get('content-security-policy'), "frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
}));

const assert = require('node:assert/strict');
const test = require('node:test');
const { createApp } = require('../src/server');
const { all, run } = require('../src/db');

const DAY = 24 * 60 * 60 * 1000;
async function withApp(options, fn) {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: 'test-secret', seed: true, ...options });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, { method = 'GET', body, cookie, secret } = {}) => {
    const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(secret ? { Authorization: `Device ${secret}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, headers: response.headers, body: await response.json().catch(() => null) };
  };
  const signup = async (email) => {
    const response = await call('/api/auth/register', { method: 'POST', body: { name: 'Ana', companyName: 'Padaria', email, password: 'senha-longa-123', passwordConfirm: 'senha-longa-123' } });
    assert.equal(response.status, 201);
    return { cookie: response.headers.get('set-cookie').split(';')[0], user: response.body.user };
  };
  try { await fn({ runtime, call, signup }); } finally { await new Promise((resolve) => server.close(resolve)); await runtime.close(); }
}
const licensesOf = (runtime, user) => all(runtime.db, 'SELECT * FROM licenses WHERE customer_id=?', [user.customerId]);

test('cadastro novo recebe 1 tela de teste por 14 dias quando configurado e consegue ativar uma TV', () => withApp({ trialDays: 14 }, async ({ runtime, call, signup }) => {
  const { cookie, user } = await signup('ana@padaria.local');
  const licenses = await licensesOf(runtime, user);
  assert.equal(licenses.length, 1);
  assert.equal(licenses[0].license_type, 'TRIAL');
  assert.equal(licenses[0].status, 'AVAILABLE');
  assert.equal(licenses[0].allocated_organization_id, user.organizationId);
  const days = (Date.parse(licenses[0].expires_at) - Date.now()) / DAY;
  assert.ok(days > 13.9 && days <= 14, String(days));
  assert.equal(licenses[0].valid_until, licenses[0].expires_at);

  const device = await call('/api/player/register', { method: 'POST', body: { manufacturer: 'M', model: 'X' } });
  const activated = await call('/api/studio/activate', { method: 'POST', cookie, body: { activationCode: device.body.activation.activation_code, terminalName: 'Balcão', licenseId: licenses[0].id } });
  assert.equal(activated.status, 200);

  const past = new Date(Date.now() - DAY).toISOString();
  await run(runtime.db, 'UPDATE licenses SET valid_until=?, expires_at=? WHERE id=?', [past, past, licenses[0].id]);
  const state = await call(`/api/player/activation/${device.body.deviceUuid}`, { secret: device.body.deviceSecret });
  assert.equal(state.body.state.status, 'LICENSE_EXPIRED');
}));

test('periodo de teste pode ser desligado', () => withApp({ trialDays: 0 }, async ({ runtime, signup }) => {
  const { user } = await signup('bia@padaria.local');
  assert.equal((await licensesOf(runtime, user)).length, 0);
}));

test('cadastro não concede trial por padrão', () => withApp({}, async ({ runtime, signup }) => {
  const { user } = await signup('bia-sem-trial@padaria.local');
  assert.equal((await licensesOf(runtime, user)).length, 0);
}));

test('super admin encerra o teste: a licença vira definitiva e a TV volta a exibir', () => withApp({ trialDays: 14 }, async ({ runtime, call, signup }) => {
  const { cookie, user } = await signup('caio@padaria.local');
  const [trial] = await licensesOf(runtime, user);
  const device = await call('/api/player/register', { method: 'POST', body: { manufacturer: 'M', model: 'X' } });
  await call('/api/studio/activate', { method: 'POST', cookie, body: { activationCode: device.body.activation.activation_code, terminalName: 'Balcão', licenseId: trial.id } });
  const past = new Date(Date.now() - DAY).toISOString();
  await run(runtime.db, 'UPDATE licenses SET valid_until=?, expires_at=? WHERE id=?', [past, past, trial.id]);
  const playerStatus = async () => (await call(`/api/player/activation/${device.body.deviceUuid}`, { secret: device.body.deviceSecret })).body.state.status;
  assert.equal(await playerStatus(), 'LICENSE_EXPIRED');

  const login = await call('/api/auth/login', { method: 'POST', body: { email: 'admin@techplay.local', password: 'TechPlay123!' } });
  const admin = login.headers.get('set-cookie').split(';')[0];
  const path = `/api/admin/customers/${user.customerId}/licenses`;
  assert.equal((await call(path, { method: 'PATCH', cookie: admin, body: { totalLicenses: 1 } })).status, 200);
  assert.equal(await playerStatus(), 'LICENSE_EXPIRED', 'salvar sem marcar a opção não encerra o teste');
  assert.equal((await call(path, { method: 'PATCH', cookie: admin, body: { totalLicenses: 1, endTrial: 'on' } })).status, 200);
  const [license] = await licensesOf(runtime, user);
  assert.equal(license.license_type, 'STANDARD');
  assert.equal(license.status, 'ACTIVE');
  assert.equal(license.expires_at, null);
  assert.equal(await playerStatus(), 'AUTHORIZED');
}));

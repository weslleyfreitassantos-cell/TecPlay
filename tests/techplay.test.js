const assert = require('node:assert/strict');
const test = require('node:test');
const { createApp } = require('../src/server');
const { run } = require('../src/db');

let runtime;
let baseUrl;
const adminJar = { cookie: '' };
const tenantJar = { cookie: '' };

async function api(jar, path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(jar.cookie ? { Cookie: jar.cookie } : {}), ...(options.headers || {}) }
  });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) jar.cookie = setCookie.split(';')[0];
  const body = await response.json();
  return { status: response.status, body };
}

test.before(async () => {
  runtime = await createApp({ dbPath: ':memory:', sessionSecret: 'test-secret', seed: true });
  await new Promise((resolve) => { runtime.server = runtime.app.listen(0, '127.0.0.1', function onListen() {
    baseUrl = `http://127.0.0.1:${this.address().port}`;
    resolve();
  }); });
});

test.after(async () => {
  await new Promise((resolve) => runtime.server.close(resolve));
  await runtime.close();
});

test('executa o fluxo local de licenca, ativacao, isolamento e suspensao', async () => {
  let result = await api(adminJar, '/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' }) });
  assert.equal(result.status, 200);
  result = await api(adminJar, '/api/admin/summary');
  assert.equal(result.body.summary.total_licenses, 10);

  result = await api(adminJar, '/api/admin/customers', { method: 'POST', body: JSON.stringify({ name: 'Fort Supermercados', adminName: 'Admin Fort', adminEmail: 'admin@fort.local', adminPassword: 'TechPlay123!' }) });
  assert.equal(result.status, 200);

  result = await api(tenantJar, '/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
  assert.equal(result.status, 200);
  result = await api(tenantJar, '/api/admin/customers');
  assert.equal(result.status, 403);
  result = await api(tenantJar, '/api/studio/licenses');
  assert.equal(result.body.licenses.length, 10);
  const licenses = result.body.licenses;

  result = await api({}, '/api/player/register', { method: 'POST', body: JSON.stringify({ manufacturer: 'Intelbras', model: 'Izy Play Stick', androidVersion: '14' }) });
  assert.equal(result.status, 200);
  const firstPlayer = result.body;
  assert.match(firstPlayer.activation.activation_code, /^\d{6}$/);

  result = await api(tenantJar, '/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: firstPlayer.activation.activation_code, terminalName: 'Shopping Barra - TV 01', licenseId: licenses[0].id }) });
  assert.equal(result.status, 200);
  const terminalId = result.body.activation.terminalId;

  result = await api({}, '/api/player/heartbeat', { method: 'POST', body: JSON.stringify({ deviceUuid: firstPlayer.deviceUuid, appVersion: '0.1.0-simulator' }) });
  assert.equal(result.body.authorization, 'AUTHORIZED');

  const customer = (await api(adminJar, '/api/admin/customers')).body.customers.find((item) => item.slug === 'coca-cola');
  result = await api(adminJar, `/api/admin/customers/${customer.id}/suspend`, { method: 'POST', body: JSON.stringify({ reason: 'PAYMENT_OVERDUE' }) });
  assert.equal(result.status, 200);
  result = await api({}, '/api/player/heartbeat', { method: 'POST', body: JSON.stringify({ deviceUuid: firstPlayer.deviceUuid }) });
  assert.equal(result.body.authorization, 'CUSTOMER_SUSPENDED');
  await api(adminJar, `/api/admin/customers/${customer.id}/reactivate`, { method: 'POST' });
  result = await api({}, '/api/player/heartbeat', { method: 'POST', body: JSON.stringify({ deviceUuid: firstPlayer.deviceUuid }) });
  assert.equal(result.body.authorization, 'AUTHORIZED');

  await api(adminJar, `/api/admin/licenses/${licenses[0].id}/suspend`, { method: 'POST' });
  result = await api({}, '/api/player/heartbeat', { method: 'POST', body: JSON.stringify({ deviceUuid: firstPlayer.deviceUuid }) });
  assert.equal(result.body.authorization, 'LICENSE_SUSPENDED');
  await api(adminJar, `/api/admin/licenses/${licenses[0].id}/reactivate`, { method: 'POST' });
  result = await api({}, '/api/player/heartbeat', { method: 'POST', body: JSON.stringify({ deviceUuid: firstPlayer.deviceUuid }) });
  assert.equal(result.body.authorization, 'AUTHORIZED');

  for (const license of licenses.slice(1)) {
    const player = (await api({}, '/api/player/register', { method: 'POST', body: JSON.stringify({ manufacturer: 'Aquário', model: 'STV-3000 Plus', androidVersion: '13' }) })).body;
    result = await api(tenantJar, '/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: player.activation.activation_code, terminalName: `Terminal ${license.license_number}`, licenseId: license.id }) });
    assert.equal(result.status, 200);
  }

  const lastPlayer = (await api({}, '/api/player/register', { method: 'POST', body: JSON.stringify({ manufacturer: 'Genérico', model: 'Teste 11', androidVersion: '12' }) })).body;
  result = await api(tenantJar, '/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: lastPlayer.activation.activation_code, terminalName: 'Terminal 11', licenseId: licenses[0].id }) });
  assert.equal(result.status, 409);
  assert.equal(result.body.code, 'LICENSE_CAPACITY');
  assert.match(result.body.message, /Limite de licenças/);

  result = await api(tenantJar, `/api/studio/terminals/${terminalId}/deactivate`, { method: 'POST', body: JSON.stringify({ reason: 'SUBSTITUTION' }) });
  assert.equal(result.status, 200);
  result = await api({}, '/api/player/heartbeat', { method: 'POST', body: JSON.stringify({ deviceUuid: firstPlayer.deviceUuid }) });
  assert.equal(result.body.authorization, 'REVOKED');
});

test('código inexistente e código expirado são rejeitados', async () => {
  let result = await api(tenantJar, '/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: '000000', terminalName: 'Teste', licenseId: 'nao-existe' }) });
  assert.equal(result.status, 404);
  const player = (await api({}, '/api/player/register', { method: 'POST', body: JSON.stringify({ manufacturer: 'Intelbras', model: 'Izy Play Box', androidVersion: '11' }) })).body;
  await run(runtime.db, `UPDATE activation_requests SET expires_at = ? WHERE activation_code = ?`, [new Date(Date.now() - 1000).toISOString(), player.activation.activation_code]);
  result = await api(tenantJar, '/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: player.activation.activation_code, terminalName: 'Teste', licenseId: 'nao-existe' }) });
  assert.equal(result.status, 409);
  assert.equal(result.body.code, 'ACTIVATION_EXPIRED');
});

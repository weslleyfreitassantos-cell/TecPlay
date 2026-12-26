const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');
const { CONNECTION_WINDOW_MS } = require('../src/shared/http');

async function fixture() {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: `test-${crypto.randomUUID()}`, seed: true });
  const server = await new Promise((resolve) => {
    const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const api = async (jar, path, options = {}) => {
    const response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(jar.cookie ? { Cookie: jar.cookie } : {}), ...(options.headers || {}) }
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) jar.cookie = setCookie.split(';')[0];
    return { status: response.status, body: await response.json() };
  };
  return { runtime, server, api, close: () => new Promise((resolve) => server.close(async () => { await runtime.close(); resolve(); })) };
}

async function login(api, email, password = 'TechPlay123!') {
  const jar = { cookie: '' };
  const result = await api(jar, '/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  assert.equal(result.status, 200);
  return jar;
}

async function register(api, label = 'phase11') {
  const result = await api({}, '/api/player/register', { method: 'POST', body: JSON.stringify({
    deviceUuid: `${label}-${crypto.randomUUID()}`, manufacturer: 'Intelbras', model: 'Izy Play Stick', androidVersion: '14'
  }) });
  assert.equal(result.status, 200);
  return result.body;
}

async function tenantLicenses(api, tenantJar) {
  const result = await api(tenantJar, '/api/studio/licenses');
  assert.equal(result.status, 200);
  return result.body.licenses;
}

async function activate(api, tenantJar, player, licenseId, name = 'Terminal de teste') {
  const result = await api(tenantJar, '/api/studio/activate', { method: 'POST', body: JSON.stringify({
    activationCode: player.activation.activation_code, terminalName: name, licenseId
  }) });
  assert.equal(result.status, 200);
  return result.body;
}

async function withFixture(callback) {
  const env = await fixture();
  try { await callback(env); } finally { await env.close(); }
}

test('login de super admin e resumo inicial retornam o ambiente seed', () => withFixture(async ({ api }) => {
  const admin = await login(api, 'admin@techplay.local');
  const result = await api(admin, '/api/admin/summary');
  assert.equal(result.status, 200);
  assert.equal(result.body.summary.total_licenses, 10);
  assert.equal(result.body.summary.available_licenses, 10);
}));

test('credenciais inválidas são rejeitadas sem criar sessão', () => withFixture(async ({ api }) => {
  const jar = { cookie: '' };
  const result = await api(jar, '/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@techplay.local', password: 'errada' }) });
  assert.equal(result.status, 401);
  assert.equal((await api(jar, '/api/admin/summary')).status, 401);
}));

test('conta suspensa perde imediatamente o acesso de uma sessão já aberta', () => withFixture(async ({ api, runtime }) => {
  const tenant = await login(api, 'admin@cocacola.local');
  const superAdmin = await login(api, 'admin@techplay.local');
  const user = await get(runtime.db, "SELECT id, organization_id FROM users WHERE email='admin@cocacola.local'");
  const changed = await api(superAdmin, `/api/organizations/${user.organization_id}/users/${user.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'SUSPENDED' }) });
  assert.equal(changed.status, 200);
  assert.equal((await api(tenant, '/api/studio/summary')).status, 401);
  assert.equal((await api(tenant, '/api/auth/me')).body.user, null);
}));

test('alterar senha revoga o cookie antigo e a conta tenant não atravessa empresas', () => withFixture(async ({ api, runtime }) => {
  const superAdmin = await login(api, 'admin@techplay.local');
  const organization = await get(runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
  const created = await api(superAdmin, `/api/admin/organizations/${organization.id}/users`, {
    method: 'POST', body: JSON.stringify({ name: 'Conta revogável', email: 'revogavel@cocacola.local', password: 'SenhaInicial123!', role: 'ADMIN' })
  });
  assert.equal(created.status, 200);
  const tenant = await login(api, 'revogavel@cocacola.local', 'SenhaInicial123!');
  const changed = await api(superAdmin, `/api/admin/organizations/${organization.id}/users/${created.body.user.id}`, {
    method: 'PATCH', body: JSON.stringify({ password: 'SenhaNova123!' })
  });
  assert.equal(changed.status, 200);
  assert.equal((await api(tenant, '/api/studio/summary')).status, 401);
  const activeTenant = await login(api, 'revogavel@cocacola.local', 'SenhaNova123!');
  const other = await api(superAdmin, '/api/admin/customers', { method: 'POST', body: JSON.stringify({ name: 'Empresa isolada', adminEmail: 'isolada@local.test', adminPassword: 'SenhaInicial123!' }) });
  assert.equal((await api(activeTenant, `/api/organizations/customer-${other.body.customer.id}/users`)).status, 403);
}));

test('super admin cria cliente e concede licenças', () => withFixture(async ({ api }) => {
  const admin = await login(api, 'admin@techplay.local');
  let result = await api(admin, '/api/admin/customers', { method: 'POST', body: JSON.stringify({ name: 'Cliente Fase 1.1', adminEmail: 'admin@fase11.local', adminPassword: 'TechPlay123!' }) });
  assert.equal(result.status, 200);
  const customerId = result.body.customer.id;
  result = await api(admin, `/api/admin/customers/${customerId}/licenses`, { method: 'POST', body: JSON.stringify({ quantity: 3 }) });
  assert.equal(result.status, 200);
  assert.equal(result.body.customer.total_licenses, 3);
}));

test('super admin edita cliente e credenciais do administrador', () => withFixture(async ({ api, runtime }) => {
  const admin = await login(api, 'admin@techplay.local');
  const created = await api(admin, '/api/admin/customers', { method: 'POST', body: JSON.stringify({ name: 'Cliente Editável', adminName: 'Admin Inicial', adminEmail: 'admin.editavel@local.test', adminPassword: 'SenhaInicial123!' }) });
  assert.equal(created.status, 200);
  const customerId = created.body.customer.id;
  const updated = await api(admin, `/api/admin/customers/${customerId}`, { method: 'PATCH', body: JSON.stringify({ name: 'Cliente Editado', adminName: 'Admin Atualizado', adminEmail: 'admin.atualizado@local.test', adminPassword: 'SenhaNova123!' }) });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.customer.name, 'Cliente Editado');
  const organization = await get(runtime.db, 'SELECT name FROM organizations WHERE id=?', [`customer-${customerId}`]);
  assert.equal(organization.name, 'Cliente Editado');
  const user = await get(runtime.db, 'SELECT name,email FROM users WHERE customer_id=?', [customerId]);
  assert.deepEqual(user, { name: 'Admin Atualizado', email: 'admin.atualizado@local.test' });
  const newLogin = await login(api, 'admin.atualizado@local.test', 'SenhaNova123!');
  assert.equal((await api(newLogin, '/api/studio/summary')).status, 200);
  const oldLogin = { cookie: '' };
  const rejected = await api(oldLogin, '/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin.editavel@local.test', password: 'SenhaInicial123!' }) });
  assert.equal(rejected.status, 401);
}));

test('tenant enxerga somente as próprias licenças', () => withFixture(async ({ api }) => {
  const admin = await login(api, 'admin@techplay.local');
  const created = await api(admin, '/api/admin/customers', { method: 'POST', body: JSON.stringify({ name: 'Outro Cliente', adminEmail: 'admin@outro.local', adminPassword: 'TechPlay123!' }) });
  const tenant = await login(api, 'admin@cocacola.local');
  const other = await api(admin, `/api/admin/customers/${created.body.customer.id}/licenses`, { method: 'POST', body: JSON.stringify({ quantity: 1 }) });
  assert.equal(other.status, 200);
  const otherLicense = (await api(admin, '/api/admin/licenses')).body.licenses.find((item) => item.customer_name === 'Outro Cliente');
  assert.equal((await api(tenant, `/api/studio/licenses/${otherLicense.id}`)).status, 404);
  assert.equal((await api(tenant, '/api/admin/customers')).status, 403);
}));

test('player novo recebe dispositivo pendente e código de seis dígitos', () => withFixture(async ({ api }) => {
  const player = await register(api, 'pending');
  assert.match(player.activation.activation_code, /^\d{6}$/);
  assert.equal(player.state.status, 'PENDING');
  assert.equal(player.state.reason, 'AWAITING_ACTIVATION');
}));

test('ativação consome uma licença e autoriza o player', () => withFixture(async ({ api }) => {
  const tenant = await login(api, 'admin@cocacola.local');
  const player = await register(api, 'activate');
  const licenses = await tenantLicenses(api, tenant);
  const result = await activate(api, tenant, player, licenses[0].id);
  assert.ok(result.activation.terminalId);
  assert.equal(result.device.status, 'AUTHORIZED');
  const after = await tenantLicenses(api, tenant);
  assert.equal(after.find((item) => item.id === licenses[0].id).status, 'ACTIVE');
}));

test('código inexistente é rejeitado', () => withFixture(async ({ api }) => {
  const tenant = await login(api, 'admin@cocacola.local');
  const licenses = await tenantLicenses(api, tenant);
  const result = await api(tenant, '/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: '000000', terminalName: 'Teste', licenseId: licenses[0].id }) });
  assert.equal(result.status, 404);
  assert.equal(result.body.code, 'ACTIVATION_NOT_FOUND');
}));

test('código expirado é marcado e rejeitado', () => withFixture(async ({ api, runtime }) => {
  const tenant = await login(api, 'admin@cocacola.local');
  const player = await register(api, 'expired');
  const licenses = await tenantLicenses(api, tenant);
  await run(runtime.db, 'UPDATE activation_requests SET expires_at = ? WHERE activation_code = ?', [new Date(Date.now() - 1000).toISOString(), player.activation.activation_code]);
  const result = await api(tenant, '/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: player.activation.activation_code, terminalName: 'Expirado', licenseId: licenses[0].id }) });
  assert.equal(result.status, 409);
  assert.equal(result.body.code, 'ACTIVATION_EXPIRED');
  assert.equal((await get(runtime.db, 'SELECT status FROM activation_requests WHERE activation_code = ?', [player.activation.activation_code])).status, 'EXPIRED');
}));

test('código ativado não pode ser reutilizado', () => withFixture(async ({ api }) => {
  const tenant = await login(api, 'admin@cocacola.local');
  const player = await register(api, 'reuse');
  const licenses = await tenantLicenses(api, tenant);
  await activate(api, tenant, player, licenses[0].id);
  const result = await api(tenant, '/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: player.activation.activation_code, terminalName: 'Duplicado', licenseId: licenses[1].id }) });
  assert.equal(result.status, 409);
  assert.equal(result.body.code, 'ACTIVATION_NOT_PENDING');
}));

test('11º dispositivo recebe erro explícito de capacidade', () => withFixture(async ({ api }) => {
  const tenant = await login(api, 'admin@cocacola.local');
  const licenses = await tenantLicenses(api, tenant);
  for (const [index, license] of licenses.entries()) await activate(api, tenant, await register(api, `capacity-${index}`), license.id, `Terminal ${index + 1}`);
  const result = await api(tenant, '/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: (await register(api, 'capacity-11')).activation.activation_code, terminalName: 'Terminal 11', licenseId: licenses[0].id }) });
  assert.equal(result.status, 409);
  assert.equal(result.body.code, 'LICENSE_CAPACITY');
  assert.match(result.body.message, /Limite de licenças/);
}));

test('suspender cliente bloqueia heartbeat e reativar libera novamente', () => withFixture(async ({ api }) => {
  const admin = await login(api, 'admin@techplay.local');
  const tenant = await login(api, 'admin@cocacola.local');
  const customer = (await api(admin, '/api/admin/customers')).body.customers.find((item) => item.slug === 'coca-cola');
  const player = await register(api, 'customer-suspend');
  const licenses = await tenantLicenses(api, tenant);
  await activate(api, tenant, player, licenses[0].id);
  await api(admin, `/api/admin/customers/${customer.id}/suspend`, { method: 'POST', body: JSON.stringify({ reason: 'PAYMENT_OVERDUE' }) });
  let result = await api({}, '/api/player/heartbeat', { method: 'POST', body: JSON.stringify({ deviceUuid: player.deviceUuid }) });
  assert.equal(result.body.authorization, 'CUSTOMER_SUSPENDED');
  await api(admin, `/api/admin/customers/${customer.id}/reactivate`, { method: 'POST' });
  result = await api({}, '/api/player/heartbeat', { method: 'POST', body: JSON.stringify({ deviceUuid: player.deviceUuid }) });
  assert.equal(result.body.authorization, 'AUTHORIZED');
}));

test('suspender licença bloqueia heartbeat e reativar restaura autorização', () => withFixture(async ({ api }) => {
  const admin = await login(api, 'admin@techplay.local');
  const tenant = await login(api, 'admin@cocacola.local');
  const player = await register(api, 'license-suspend');
  const licenses = await tenantLicenses(api, tenant);
  await activate(api, tenant, player, licenses[0].id);
  await api(admin, `/api/admin/licenses/${licenses[0].id}/suspend`, { method: 'POST' });
  let result = await api({}, '/api/player/heartbeat', { method: 'POST', body: JSON.stringify({ deviceUuid: player.deviceUuid }) });
  assert.equal(result.body.authorization, 'LICENSE_SUSPENDED');
  await api(admin, `/api/admin/licenses/${licenses[0].id}/reactivate`, { method: 'POST' });
  result = await api({}, '/api/player/heartbeat', { method: 'POST', body: JSON.stringify({ deviceUuid: player.deviceUuid }) });
  assert.equal(result.body.authorization, 'AUTHORIZED');
}));

test('desativar terminal revoga dispositivo e libera licença', () => withFixture(async ({ api }) => {
  const tenant = await login(api, 'admin@cocacola.local');
  const player = await register(api, 'deactivate');
  const licenses = await tenantLicenses(api, tenant);
  const activation = await activate(api, tenant, player, licenses[0].id);
  const result = await api(tenant, `/api/studio/terminals/${activation.activation.terminalId}/deactivate`, { method: 'POST', body: JSON.stringify({ reason: 'SUBSTITUTION' }) });
  assert.equal(result.status, 200);
  assert.equal((await tenantLicenses(api, tenant)).find((item) => item.id === licenses[0].id).status, 'AVAILABLE');
  assert.equal((await api({}, '/api/player/heartbeat', { method: 'POST', body: JSON.stringify({ deviceUuid: player.deviceUuid }) })).body.authorization, 'REVOKED');
}));

test('reativar terminal preserva terminal e licença e autoriza o novo dispositivo', () => withFixture(async ({ api }) => {
  const tenant = await login(api, 'admin@cocacola.local');
  const first = await register(api, 'reactivate-old');
  const licenses = await tenantLicenses(api, tenant);
  const activated = await activate(api, tenant, first, licenses[0].id, 'Terminal reativado');
  const deactivated = await api(tenant, `/api/studio/terminals/${activated.activation.terminalId}/deactivate`, { method: 'POST', body: JSON.stringify({ reason: 'ADMINISTRATIVE' }) });
  assert.equal(deactivated.status, 200);
  const replacement = await register(api, 'reactivate-new');
  const result = await api(tenant, `/api/studio/terminals/${activated.activation.terminalId}/reactivate`, { method: 'POST', body: JSON.stringify({ activationCode: replacement.activation.activation_code }) });
  assert.equal(result.status, 200);
  assert.equal(result.body.activation.terminalId, activated.activation.terminalId);
  assert.equal(result.body.activation.licenseId, licenses[0].id);
  assert.equal((await api({}, '/api/player/heartbeat', { method: 'POST', body: JSON.stringify({ deviceUuid: replacement.deviceUuid }) })).body.authorization, 'AUTHORIZED');
  const terminals = (await api(tenant, '/api/studio/terminals')).body.terminals.filter((item) => item.id === activated.activation.terminalId);
  assert.equal(terminals.length, 1);
  assert.equal(terminals[0].status, 'ACTIVE');
  assert.equal(terminals[0].device_uuid, replacement.deviceUuid);
  assert.equal((await tenantLicenses(api, tenant)).find((item) => item.id === licenses[0].id).status, 'ACTIVE');
}));

test('substituição mantém o mesmo terminal e licença e revoga o dispositivo anterior', () => withFixture(async ({ api }) => {
  const tenant = await login(api, 'admin@cocacola.local');
  const first = await register(api, 'replace-old');
  const licenses = await tenantLicenses(api, tenant);
  const activated = await activate(api, tenant, first, licenses[0].id, 'Terminal preservado');
  const replacement = await register(api, 'replace-new');
  const result = await api(tenant, `/api/studio/terminals/${activated.activation.terminalId}/replace-device`, { method: 'POST', body: JSON.stringify({ activationCode: replacement.activation.activation_code }) });
  assert.equal(result.status, 200);
  assert.equal(result.body.activation.terminalId, activated.activation.terminalId);
  assert.equal(result.body.activation.licenseId, licenses[0].id);
  assert.equal((await api({}, '/api/player/heartbeat', { method: 'POST', body: JSON.stringify({ deviceUuid: first.deviceUuid }) })).body.authorization, 'REVOKED');
  assert.equal((await api({}, '/api/player/heartbeat', { method: 'POST', body: JSON.stringify({ deviceUuid: replacement.deviceUuid }) })).body.authorization, 'AUTHORIZED');
  const terminals = (await api(tenant, '/api/studio/terminals')).body.terminals;
  assert.equal(terminals.length, 1);
  assert.equal(terminals[0].device_uuid, replacement.deviceUuid);
}));

test('online e offline são derivados da janela de conexão do último heartbeat', () => withFixture(async ({ api, runtime }) => {
  const admin = await login(api, 'admin@techplay.local');
  const tenant = await login(api, 'admin@cocacola.local');
  const player = await register(api, 'connection');
  const licenses = await tenantLicenses(api, tenant);
  const activation = await activate(api, tenant, player, licenses[0].id);
  await api({}, '/api/player/heartbeat', { method: 'POST', body: JSON.stringify({ deviceUuid: player.deviceUuid }) });
  let terminal = (await api(admin, '/api/admin/terminals')).body.terminals.find((item) => item.id === activation.activation.terminalId);
  assert.equal(terminal.connection_status, 'ONLINE');
  assert.equal(terminal.last_ip_address, '127.0.0.1');
  await run(runtime.db, 'UPDATE devices SET last_seen_at = ? WHERE device_uuid = ?', [new Date(Date.now() - CONNECTION_WINDOW_MS - 1000).toISOString(), player.deviceUuid]);
  terminal = (await api(admin, '/api/admin/terminals')).body.terminals.find((item) => item.id === activation.activation.terminalId);
  assert.equal(terminal.connection_status, 'OFFLINE');
}));

test('detalhes de licença e terminal retornam vínculo, dispositivo e histórico', () => withFixture(async ({ api }) => {
  const admin = await login(api, 'admin@techplay.local');
  const tenant = await login(api, 'admin@cocacola.local');
  const player = await register(api, 'details');
  const licenses = await tenantLicenses(api, tenant);
  const activated = await activate(api, tenant, player, licenses[0].id);
  let result = await api(admin, `/api/admin/licenses/${licenses[0].id}`);
  assert.equal(result.status, 200);
  assert.equal(result.body.license.terminal_id, activated.activation.terminalId);
  result = await api(tenant, `/api/studio/terminals/${activated.activation.terminalId}`);
  assert.equal(result.status, 200);
  assert.equal(result.body.terminal.device_uuid, player.deviceUuid);
  assert.ok(result.body.audit.some((item) => item.action === 'TERMINAL_CREATED'));
}));

test('auditoria aceita filtros por cliente e ação', () => withFixture(async ({ api }) => {
  const admin = await login(api, 'admin@techplay.local');
  const customer = (await api(admin, '/api/admin/customers')).body.customers.find((item) => item.slug === 'coca-cola');
  await api(admin, `/api/admin/customers/${customer.id}/suspend`, { method: 'POST', body: JSON.stringify({ reason: 'OTHER' }) });
  const result = await api(admin, `/api/admin/audit?customerId=${customer.id}&action=CUSTOMER_SUSPENDED`);
  assert.equal(result.status, 200);
  assert.ok(result.body.audit.length >= 1);
  assert.ok(result.body.audit.every((item) => item.customer_id === customer.id && item.action === 'CUSTOMER_SUSPENDED'));
}));

test('auditoria oferece categorias para inserções, exclusões e desativações', () => withFixture(async ({ api }) => {
  const admin = await login(api, 'admin@techplay.local');
  const created = await api(admin, '/api/admin/customers', { method: 'POST', body: JSON.stringify({ name: 'Cliente Auditoria', adminEmail: 'auditoria@fase11.local', adminPassword: 'TechPlay123!' }) });
  assert.equal(created.status, 200);
  const customerId = created.body.customer.id;
  await api(admin, `/api/admin/customers/${customerId}/licenses`, { method: 'POST', body: JSON.stringify({ quantity: 1 }) });

  let result = await api(admin, `/api/admin/audit?customerId=${customerId}&actionGroup=insertions`);
  assert.equal(result.status, 200);
  assert.ok(result.body.audit.some((item) => ['CUSTOMER_CREATED', 'LICENSE_CREATED'].includes(item.action)));
  assert.ok(result.body.audit.every((item) => ['CUSTOMER_CREATED', 'LICENSE_CREATED', 'LICENSE_ALLOCATED', 'MEMBERSHIP_CREATED', 'ORGANIZATION_CREATED', 'TERMINAL_CREATED', 'DEVICE_ACTIVATED', 'ACTIVATION_REQUEST_CREATED', 'MEDIA_ASSET_UPLOADED', 'PLAYLIST_CREATED', 'WHITE_LABEL_ASSET_UPLOADED', 'ANDROID_BUILD_QUEUED'].includes(item.action)));

  await api(admin, `/api/admin/customers/${customerId}/suspend`, { method: 'POST', body: JSON.stringify({ reason: 'OTHER' }) });
  result = await api(admin, `/api/admin/audit?customerId=${customerId}&actionGroup=disablements`);
  assert.equal(result.status, 200);
  assert.ok(result.body.audit.some((item) => item.action === 'CUSTOMER_SUSPENDED'));

  result = await api(admin, `/api/admin/audit?customerId=${customerId}&actionGroup=not-a-category`);
  assert.equal(result.status, 400);
  assert.equal(result.body.code, 'INVALID_AUDIT_GROUP');
}));

test('tenant não consegue substituir terminal de outro cliente', () => withFixture(async ({ api }) => {
  const admin = await login(api, 'admin@techplay.local');
  const tenant = await login(api, 'admin@cocacola.local');
  const created = await api(admin, '/api/admin/customers', { method: 'POST', body: JSON.stringify({ name: 'Cliente Isolado', adminEmail: 'isolado@fase11.local', adminPassword: 'TechPlay123!' }) });
  await api(admin, `/api/admin/customers/${created.body.customer.id}/licenses`, { method: 'POST', body: JSON.stringify({ quantity: 1 }) });
  const otherTenant = await login(api, 'isolado@fase11.local');
  const otherPlayer = await register(api, 'other-terminal');
  const otherLicense = (await api(otherTenant, '/api/studio/licenses')).body.licenses[0];
  const otherActivation = await activate(api, otherTenant, otherPlayer, otherLicense.id);
  const newPlayer = await register(api, 'wrong-owner');
  const result = await api(tenant, `/api/studio/terminals/${otherActivation.activation.terminalId}/replace-device`, { method: 'POST', body: JSON.stringify({ activationCode: newPlayer.activation.activation_code }) });
  assert.equal(result.status, 404);
  assert.equal(result.body.code, 'TERMINAL_NOT_FOUND');
}));

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { withStudio, get, run, all } = require('./support/studio-fixture');

const fenceBody = { name: 'Centro', latitude: -23.55, longitude: -46.63, radiusMeters: 300 };

test('anunciante e credenciado não acessam a mobilidade da empresa', () => withStudio({}, async (studio) => {
  const screen = await studio.screen('Ônibus 12');
  const created = await studio.admin('POST', '/api/org/mobility/geofences', fenceBody);
  assert.equal(created.status, 200, created.text);
  const fence = await get(studio.db, 'SELECT id FROM mobility_geofences WHERE organization_id=?', [studio.orgId]);
  for (const profileType of ['ADVERTISER', 'PARTNER']) {
    const { session } = await studio.profile({ profileType, displayName: profileType, partnerType: 'NETWORK_OPERATOR' });
    assert.equal((await session('GET', '/api/org/mobility/geofences')).status, 403, `${profileType} lista cercas`);
    assert.equal((await session('GET', `/api/org/mobility/terminals/${screen.terminalId}/history`)).status, 403, `${profileType} lê trajetos`);
    assert.equal((await session('POST', '/api/org/mobility/geofences', { ...fenceBody, name: 'X' })).status, 403, `${profileType} cria cerca`);
    assert.equal((await session('PATCH', `/api/org/mobility/geofences/${fence.id}`, { name: 'X' })).status, 403, `${profileType} altera cerca`);
    assert.equal((await session('DELETE', `/api/org/mobility/geofences/${fence.id}`)).status, 403, `${profileType} apaga cerca`);
  }
  assert.ok(await get(studio.db, 'SELECT id FROM mobility_geofences WHERE id=?', [fence.id]), 'a cerca da empresa continua existindo');
  assert.equal((await studio.admin('GET', '/api/org/mobility/geofences')).status, 200);
}));

test('usuário só de leitura da empresa vê as cercas, mas não as altera', () => withStudio({}, async (studio) => {
  await studio.admin('POST', '/api/org/mobility/geofences', fenceBody);
  const fence = await get(studio.db, 'SELECT id FROM mobility_geofences LIMIT 1');
  const user = await get(studio.db, "SELECT id FROM users WHERE email='admin@cocacola.local'");
  await run(studio.db, "UPDATE memberships SET role='VIEWER' WHERE user_id=?", [user.id]);
  const viewer = studio.client();
  assert.equal((await viewer('POST', '/api/auth/login', { email: 'admin@cocacola.local', password: 'TechPlay123!' })).status, 200);
  assert.equal((await viewer('GET', '/api/org/mobility/geofences')).status, 200);
  assert.equal((await viewer('DELETE', `/api/org/mobility/geofences/${fence.id}`)).status, 403);
}));

test('anunciante não recebe nomes de telas que não exibem suas campanhas', () => withStudio({}, async (studio) => {
  await studio.screen('TELA-SECRETA');
  const { session } = await studio.profile({ profileType: 'ADVERTISER', displayName: 'Padaria' });
  assert.equal((await session('GET', '/api/org/audience/sensors')).status, 403);
  for (const path of ['/api/org/audience/summary', '/api/org/analytics/bi']) {
    const answer = await session('GET', path);
    assert.equal(answer.status, 200, path);
    assert.ok(!answer.text.includes('TELA-SECRETA'), `${path} revela telas da empresa`);
  }
}));

test('credenciado sem telas definidas não vê nenhuma; com telas, vê só as suas', () => withStudio({}, async (studio) => {
  const own = await studio.screen('TELA-DO-PARCEIRO');
  await studio.screen('TELA-SECRETA');
  const partner = await studio.profile({ profileType: 'PARTNER', partnerType: 'VENUE_MANAGER', displayName: 'Parceiro' });
  const paths = ['/api/org/commercial/partner-summary', '/api/org/commercial/inventory', '/api/org/commercial/forecast', '/api/org/audience/summary', '/api/org/analytics/bi'];
  for (const path of paths) {
    const answer = await partner.session('GET', path);
    assert.equal(answer.status, 200, `${path} ${answer.text}`);
    assert.ok(!answer.text.includes('TELA-'), `${path} revela telas sem escopo definido`);
  }
  const saved = await studio.admin('PATCH', `/api/org/commercial/profiles/${partner.id}`, { scopeTerminalIds: [own.terminalId] });
  assert.equal(saved.status, 200, saved.text);
  const again = studio.client();
  await again('POST', '/api/auth/login', { email: partner.user_email, password: 'portal-teste-1' });
  for (const path of paths) {
    const answer = await again('GET', path);
    assert.ok(!answer.text.includes('TELA-SECRETA'), `${path} revela tela fora do escopo`);
  }
  assert.ok((await again('GET', '/api/org/commercial/inventory')).text.includes('TELA-DO-PARCEIRO'));
}));

test('escopo do credenciado só aceita telas da própria empresa', () => withStudio({}, async (studio) => {
  const partner = await studio.profile({ profileType: 'PARTNER', displayName: 'Parceiro' });
  const answer = await studio.admin('PATCH', `/api/org/commercial/profiles/${partner.id}`, { scopeTerminalIds: ['tela-de-outra-empresa'] });
  assert.equal(answer.status, 400);
}));

test('conhecer o UUID de uma TV autorizada não entrega a credencial dela', () => withStudio({}, async (studio) => {
  const screen = await studio.screen('TV antiga');
  await run(studio.db, 'UPDATE devices SET secret_hash=NULL, secret_confirmed_at=NULL WHERE device_uuid=?', [screen.deviceUuid]);
  const attacker = await studio.anonymous('POST', '/api/player/register', { deviceUuid: screen.deviceUuid });
  assert.equal(attacker.status, 200, 'a TV antiga legítima continua registrando');
  assert.equal(attacker.body.deviceSecret, undefined);
  assert.equal((await studio.anonymous('GET', `/api/player/manifest/${screen.deviceUuid}`)).status, 200, 'a TV antiga continua tocando');
}));

test('modo enroll entrega a credencial às TVs antigas durante a migração', () => withStudio({ deviceAuth: 'enroll' }, async (studio) => {
  const screen = await studio.screen('TV antiga');
  await run(studio.db, 'UPDATE devices SET secret_hash=NULL, secret_confirmed_at=NULL WHERE device_uuid=?', [screen.deviceUuid]);
  assert.ok((await studio.anonymous('POST', '/api/player/register', { deviceUuid: screen.deviceUuid })).body.deviceSecret);
}));

test('cadastro de aparelhos novos tem limite por endereço, sem travar TVs já conhecidas', () => withStudio({}, async (studio) => {
  const known = await studio.screen('TV conhecida');
  let blocked = null;
  for (let index = 0; index < 101; index += 1) blocked = await studio.anonymous('POST', '/api/player/register', { deviceUuid: `novo-${index}` });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.code, 'PLAYER_REGISTER_RATE_LIMITED');
  assert.equal((await all(studio.db, "SELECT id FROM devices WHERE device_uuid LIKE 'novo-%'")).length, 100);
  assert.equal((await studio.anonymous('POST', '/api/player/register', { deviceUuid: known.deviceUuid }, known.auth)).status, 200);
}));

test('links públicos param de abrir com anunciante ou empresa suspensos', () => withStudio({}, async (studio) => {
  const advertiser = await studio.profile({ profileType: 'ADVERTISER', displayName: 'Padaria' });
  const campaign = await studio.campaign({ advertiserProfileId: advertiser.id });
  const portal = (await studio.admin('POST', `/api/org/commercial/profiles/${advertiser.id}/portal-link`, {})).body;
  const proof = (await studio.admin('POST', `/api/org/commercial/campaigns/${campaign.id}/pop-link`, {})).body;
  const links = [portal.public_url, portal.api_url, proof.public_url, proof.api_url];
  const expectAll = async (status, when) => { for (const link of links) assert.equal((await studio.anonymous('GET', link)).status, status, `${when}: ${link}`); };
  await expectAll(200, 'tudo ativo');
  await run(studio.db, "UPDATE commercial_profiles SET status='SUSPENDED' WHERE id=?", [advertiser.id]);
  await expectAll(404, 'anunciante suspenso');
  await run(studio.db, "UPDATE commercial_profiles SET status='ACTIVE' WHERE id=?", [advertiser.id]);
  await run(studio.db, "UPDATE organizations SET status='SUSPENDED' WHERE id=?", [studio.orgId]);
  await expectAll(404, 'empresa suspensa');
}));

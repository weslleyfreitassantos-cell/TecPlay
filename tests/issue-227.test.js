const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');
const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

async function fixture() {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => {
    const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = async (jar, url, options = {}) => {
    const response = await fetch(base + url, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(jar.cookie ? { Cookie: jar.cookie } : {}), ...(options.headers || {}) }
    });
    const cookie = response.headers.get('set-cookie');
    if (cookie) jar.cookie = cookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  return { runtime, base, api, close: () => new Promise((resolve) => server.close(async () => { await runtime.close(); resolve(); })) };
}

async function login(api, email, password = 'TechPlay123!') {
  const jar = {};
  const result = await api(jar, '/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  assert.equal(result.status, 200);
  return jar;
}

async function prepareTenant(env, email, licenseNumber, deviceUuid) {
  const tenant = await login(env.api, email);
  return prepareTenantForJar(env, tenant, licenseNumber, deviceUuid, email);
}

async function prepareTenantForJar(env, tenant, licenseNumber, deviceUuid, label = deviceUuid) {
  const form = new FormData();
  form.append('files', new Blob([PNG_1X1], { type: 'image/png' }), `${deviceUuid}.png`);
  const uploadedResponse = await fetch(env.base + '/api/org/media', { method: 'POST', headers: { Cookie: tenant.cookie }, body: form });
  const uploaded = await uploadedResponse.json();
  assert.ok(uploaded.assets, JSON.stringify(uploaded));
  const asset = uploaded.assets[0];
  const playlist = await env.api(tenant, '/api/org/playlists', { method: 'POST', body: JSON.stringify({ name: `Issue 227 ${label}`, items: [{ mediaAssetId: asset.id, durationSeconds: 10 }] }) });
  const license = await get(env.runtime.db, 'SELECT id FROM licenses WHERE license_number=?', [licenseNumber]);
  const registered = await env.api({}, '/api/player/register', { method: 'POST', body: JSON.stringify({ deviceUuid, manufacturer: 'Test', model: 'Stick', androidVersion: '14' }) });
  const activated = await env.api(tenant, '/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: registered.body.state.activationCode, terminalName: `Issue 227 ${label}`, licenseId: license.id }) });
  const terminalId = activated.body.activation.terminalId;
  await env.api(tenant, `/api/org/terminals/${terminalId}/playlist`, { method: 'PUT', body: JSON.stringify({ playlistId: playlist.body.playlist.id }) });
  const organization = await get(env.runtime.db, 'SELECT organization_id FROM terminals WHERE id=?', [terminalId]);
  return { tenant, organizationId: organization.organization_id, asset, item: playlist.body.playlist.items[0], terminalId, playlistId: playlist.body.playlist.id, deviceUuid };
}

test('issue 227: client_event_id is idempotent within a tenant, not across tenants', async () => {
  const env = await fixture();
  try {
    const coca = await prepareTenant(env, 'admin@cocacola.local', 'CC-000010', 'issue-227-coca');
    const child = (await env.api(coca.tenant, '/api/org/children', { method: 'POST', body: JSON.stringify({ name: 'Issue 227 child' }) })).body.organization;
    await env.api(coca.tenant, `/api/org/children/${child.id}/users`, { method: 'POST', body: JSON.stringify({ name: 'Issue 227 child admin', email: 'issue-227-child@local.test', password: 'SenhaTeste123!', role: 'ADMIN' }) });
    const childTenant = await login(env.api, 'issue-227-child@local.test', 'SenhaTeste123!');
    const license = await get(env.runtime.db, "SELECT id FROM licenses WHERE license_number='CC-000001'");
    await env.api(coca.tenant, `/api/org/children/${child.id}/allocate`, { method: 'POST', body: JSON.stringify({ licenseIds: [license.id] }) });
    const other = await prepareTenantForJar(env, childTenant, 'CC-000001', 'issue-227-child', 'child');
    const payload = (screen) => ({ deviceUuid: screen.deviceUuid, playlistItemId: screen.item.id, mediaAssetId: screen.asset.id, eventId: 'same-client-event-227', durationSeconds: 10, playedAt: '2026-12-18T15:00:00.000Z' });
    const first = await env.api({}, '/api/player/playback', { method: 'POST', body: JSON.stringify(payload(coca)) });
    const secondTenant = await env.api({}, '/api/player/playback', { method: 'POST', body: JSON.stringify(payload(other)) });
    const retry = await env.api({}, '/api/player/playback', { method: 'POST', body: JSON.stringify(payload(other)) });
    assert.equal(first.status, 200);
    assert.equal(secondTenant.status, 200);
    assert.equal(secondTenant.body.duplicate, undefined);
    assert.equal(secondTenant.body.event.organization_id, other.organizationId);
    assert.equal(retry.body.duplicate, true);
    assert.equal(retry.body.event.organization_id, secondTenant.body.event.organization_id);
    assert.notEqual(first.body.event.organization_id, secondTenant.body.event.organization_id);
    const racePayload = { ...payload(coca), eventId: 'same-client-event-227-race' };
    const race = await Promise.all([
      env.api({}, '/api/player/playback', { method: 'POST', body: JSON.stringify(racePayload) }),
      env.api({}, '/api/player/playback', { method: 'POST', body: JSON.stringify(racePayload) })
    ]);
    assert.ok(race.every((result) => result.status === 200));
    const storedRace = await get(env.runtime.db, 'SELECT COUNT(*) AS count FROM playback_events WHERE organization_id=? AND client_event_id=?', [coca.organizationId, racePayload.eventId]);
    assert.equal(storedRace.count, 1);
  } finally { await env.close(); }
});

test('issue 227: report date filters use the application local day', async () => {
  const env = await fixture();
  try {
    const screen = await prepareTenant(env, 'admin@cocacola.local', 'CC-000010', 'issue-227-timezone');
    await run(env.runtime.db, `INSERT INTO playback_events
      (id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,media_original_filename,media_type,playlist_name,played_at,duration_seconds,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
      crypto.randomUUID(), 'issue-227-timezone-event', screen.organizationId,
      screen.terminalId, screen.deviceUuid, screen.playlistId, screen.item.id, screen.asset.id, screen.asset.original_filename, screen.asset.media_type,
      'Issue 227 timezone', '2026-12-19T02:30:00.000Z', 10, '2026-12-19T02:30:00.000Z'
    ]);
    const report = await env.api(screen.tenant, '/api/studio/reports/playback?from=2026-12-19&to=2026-12-19');
    assert.equal(report.status, 200);
    assert.equal(report.body.summary.total_plays, 0);
  } finally { await env.close(); }
});

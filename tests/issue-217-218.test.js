const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { createApp } = require('../src/server');
const { parseSchedule } = require('../src/item-schedule');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

test('Issue 217: parseSchedule preserves a selected screen when no weekdays are set', () => {
  const schedule = parseSchedule(JSON.stringify({
    enabled: true,
    days: [],
    daySchedules: {},
    startDate: '2026-12-19',
    endDate: null,
    startTime: null,
    endTime: null,
    terminalIds: ['screen-1'],
    maxPerHour: null,
    maxPerDay: null,
    maxPerMonth: null
  }));

  assert.equal(schedule.enabled, true);
  assert.equal(schedule.startDate, '2026-12-19');
  assert.deepEqual(schedule.terminalIds, ['screen-1']);
  assert.deepEqual(schedule.days, []);
});

test('Issue 217: Android manifest canonicalizes textual days and null dates', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (url, { method = 'GET', body, cookie, secret } = {}) => {
    const form = body instanceof FormData;
    const response = await fetch(base + url, { method, headers: { ...(form ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...(secret ? { Authorization: `Device ${secret}` } : {}) }, ...(body ? { body: form ? body : JSON.stringify(body) } : {}) });
    return { status: response.status, headers: response.headers, body: await response.json().catch(() => null) };
  };
  try {
    const login = await call('/api/auth/login', { method: 'POST', body: { email: 'admin@cocacola.local', password: 'TechPlay123!' } });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const form = new FormData(); form.append('files', new Blob([PNG], { type: 'image/png' }), 'issue-217.png');
    const asset = (await call('/api/org/media', { method: 'POST', body: form, cookie })).body.assets[0];
    const playlist = (await call('/api/org/playlists', { method: 'POST', cookie, body: { name: 'Issue 217', items: [{ mediaAssetId: asset.id, durationSeconds: 10 }] } })).body.playlist;
    const device = (await call('/api/player/register', { method: 'POST', body: { manufacturer: 'Test', model: 'TV' } })).body;
    const license = (await call('/api/studio/licenses', { cookie })).body.licenses[0];
    const activation = await call('/api/studio/activate', { method: 'POST', cookie, body: { activationCode: device.activation.activation_code, terminalName: 'Issue 217 TV', licenseId: license.id } });
    const terminalId = activation.body.activation.terminalId;
    assert.equal((await call(`/api/org/terminals/${terminalId}/playlist`, { method: 'PUT', cookie, body: { playlistId: playlist.id } })).status, 200);
    const weekday = ({ 0: 'sun', 1: 'mon', 2: 'tue', 3: 'wed', 4: 'thu', 5: 'fri', 6: 'sat' })[new Date().getDay()];
    const saved = await call(`/api/org/media/${asset.id}/schedule`, { method: 'PATCH', cookie, body: { days: [weekday], daySchedules: {}, startDate: null, endDate: null, startTime: null, endTime: null, terminalIds: [terminalId], maxPerHour: null, maxPerDay: null, maxPerMonth: null } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const manifest = (await call(`/api/player/manifest/${device.deviceUuid}`, { secret: device.deviceSecret })).body.manifest;
    const expectedDay = ({ sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 })[weekday];
    assert.deepEqual(manifest.items[0].schedule.days, [expectedDay]);
    assert.equal(manifest.items[0].schedule.startDate, '');
    assert.equal(manifest.items[0].schedule.endDate, '');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await runtime.close();
  }
});

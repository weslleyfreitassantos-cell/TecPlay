const test = require('node:test');
const assert = require('node:assert/strict');
const { createNetworkLocation } = require('../src/shared/network-location');

test('network lookup rejects private addresses and caches approximate results', async () => {
  let calls = 0;
  const locate = createNetworkLocation(async (url) => {
    calls++;
    assert.match(url, /^https:\/\/ipwho\.is\/8\.8\.8\.8\?/);
    return { ok: true, json: async () => ({ success: true, latitude: 12, longitude: -38 }) };
  });
  for (const ip of ['127.0.0.1', '172.22.0.1', '192.168.1.2', 'invalid']) assert.equal(await locate(ip), null);
  assert.deepEqual(await locate('::ffff:8.8.8.8'), { latitude: 12, longitude: -38 });
  await locate('8.8.8.8');
  assert.equal(calls, 1);
});
test('network lookup ignores failed or invalid responses', async () => {
  const locate = createNetworkLocation(async () => ({ ok: true, json: async () => ({ success: true, latitude: 0, longitude: 0 }) }));
  assert.equal(await locate('8.8.4.4'), null);
});

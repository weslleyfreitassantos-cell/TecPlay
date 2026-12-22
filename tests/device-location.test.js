const test = require('node:test');
const assert = require('node:assert/strict');
const { deviceLocationFix } = require('../src/shared/device-location');

test('accepts fresh device coordinates and rounds to six decimals', () => {
  assert.deepEqual(deviceLocationFix({ latitude: -12.1234567, longitude: -38.2, capturedAt: 999000 }, 1000000),
    { latitude: -12.123457, longitude: -38.2, capturedAt: 999000 });
});
test('rejects missing, invalid, stale, future and placeholder fixes', () => {
  for (const fix of [null, {}, {latitude: null, longitude: 1, capturedAt: 1000000},
    {latitude: 91, longitude: 1, capturedAt: 1000000},
    {latitude: 0, longitude: 0, capturedAt: 1000000},
    {latitude: 1, longitude: 1, capturedAt: 699999},
    {latitude: 1, longitude: 1, capturedAt: 1030001}]) assert.equal(deviceLocationFix(fix, 1000000), null);
});

test('uses monotonic fix age when device and server clocks differ', () => {
  assert.deepEqual(deviceLocationFix({ latitude: 1, longitude: 2, capturedAt: 1500000, ageMs: 1200 }, 1000000),
    { latitude: 1, longitude: 2, capturedAt: 998800 });
  for (const ageMs of [-1, 300001, null, '0', Infinity]) {
    assert.equal(deviceLocationFix({ latitude: 1, longitude: 2, capturedAt: 1500000, ageMs }, 1000000), null);
  }
});

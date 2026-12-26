const test = require('node:test');
const assert = require('node:assert/strict');
const { deviceLocationFix } = require('../src/shared/device-location');
const { referenceDeviceLocationFix } = require('../src/shared/device-location');

test('fused positions are accepted only as fresh, accurate references', () => {
  const reference = { latitude: -12.9, longitude: -38.4, provider: 'fused', accuracy: 25, capturedAt: 1000000 };
  assert.equal(deviceLocationFix(reference, 1000000), null);
  assert.equal(referenceDeviceLocationFix(reference, 1000000).accuracy, 25);
  assert.equal(referenceDeviceLocationFix({ ...reference, accuracy: 100 }, 1000000), null);
  assert.equal(referenceDeviceLocationFix({ ...reference, provider: 'network' }, 1000000), null);
  assert.equal(referenceDeviceLocationFix(reference, 1400000), null);
});

const gps = { provider: 'gps', accuracy: 12, latitude: -12.1234567, longitude: -38.2, capturedAt: 999000 };

test('accepts precise fresh GPS coordinates and rounds to six decimals', () => {
  assert.deepEqual(deviceLocationFix(gps, 1000000),
    { latitude: -12.123457, longitude: -38.2, accuracy: 12, capturedAt: 999000 });
});

test('rejects network, missing accuracy and imprecise fixes', () => {
  for (const fix of [{ ...gps, provider: 'network' }, { ...gps, provider: undefined },
    ...[undefined, null, 0, -1, 51, Infinity, '12'].map(accuracy => ({ ...gps, accuracy }))])
    assert.equal(deviceLocationFix(fix, 1000000), null);
  assert.ok(deviceLocationFix({ ...gps, accuracy: 50 }, 1000000));
});

test('rejects missing, invalid, stale, future and placeholder fixes', () => {
  for (const fix of [null, {}, { ...gps, latitude: null }, { ...gps, latitude: 91 },
    { ...gps, latitude: 0, longitude: 0 }, { ...gps, capturedAt: 699999 },
    { ...gps, capturedAt: 1030001 }]) assert.equal(deviceLocationFix(fix, 1000000), null);
});

test('uses monotonic fix age when device and server clocks differ', () => {
  assert.deepEqual(deviceLocationFix({ ...gps, capturedAt: 1500000, ageMs: 1200 }, 1000000),
    { latitude: -12.123457, longitude: -38.2, accuracy: 12, capturedAt: 998800 });
  for (const ageMs of [-1, 300001, null, '0', Infinity])
    assert.equal(deviceLocationFix({ ...gps, ageMs }, 1000000), null);
});

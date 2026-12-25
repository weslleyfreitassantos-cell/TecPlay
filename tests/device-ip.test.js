const test = require('node:test');
const assert = require('node:assert/strict');
const { deviceLocalIp } = require('../src/shared/device-ip');

test('accepts a reported interface address without substituting proxy addresses', () => {
  assert.equal(deviceLocalIp('192.168.100.28'), '192.168.100.28');
  assert.equal(deviceLocalIp('192.168.100.38'), '192.168.100.38');
  assert.equal(deviceLocalIp('fd00::1234'), 'fd00::1234');
  for (const value of [null, '', '127.0.0.1', '169.254.2.1', '::1', 'fe80::1%wlan0', 'not-an-ip', '192.168.1.1, 10.0.0.1']) {
    assert.equal(deviceLocalIp(value), null);
  }
});

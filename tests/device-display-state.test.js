const test = require('node:test');
const assert = require('node:assert/strict');
const { deviceDisplayState } = require('../src/shared/device-display-state');

test('only accepts explicit device display states', () => {
  assert.equal(deviceDisplayState('ON'), 'ON');
  assert.equal(deviceDisplayState('OFF'), 'OFF');
  for (const value of [undefined, null, true, 'online', '', {}, 'DOZE'])
    assert.equal(deviceDisplayState(value), null);
});

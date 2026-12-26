const test = require('node:test');
const assert = require('node:assert/strict');
const { addConnectionStatus } = require('../src/shared/http');

test('inactive terminals do not appear online after recent contact', () => {
  const now = new Date().toISOString();
  const [inactive, active] = addConnectionStatus([
    { status: 'INACTIVE', last_seen_at: now },
    { status: 'ACTIVE', last_seen_at: now }
  ]);
  assert.equal(inactive.connection_status, 'INACTIVE');
  assert.equal(active.connection_status, 'ONLINE');
});

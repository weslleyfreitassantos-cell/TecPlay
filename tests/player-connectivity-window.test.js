const test = require('node:test');
const assert = require('node:assert/strict');
const { connectionStatus, CONNECTION_WINDOW_MS } = require('../src/shared/http');

test('player connectivity expires after the heartbeat grace period', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const seen = new Date(now - CONNECTION_WINDOW_MS).toISOString();
  assert.equal(CONNECTION_WINDOW_MS, 25000);
  assert.equal(connectionStatus(seen, now), 'ONLINE');
  assert.equal(connectionStatus(seen, now + 1), 'OFFLINE');
  assert.equal(connectionStatus(null, now), 'NEVER');
  assert.equal(connectionStatus('invalid', now), 'OFFLINE');
});

const test = require('node:test');
const assert = require('node:assert/strict');
const create = require('../src/features/telas-e-aparelhos');

test('map retains saved references and identifies verified and manual positions', async () => {
  const rows = [
    { id: 'a', latitude: -12, longitude: -38, device_location_method: 'IP', last_seen_at: new Date().toISOString() },
    { id: 'b', latitude: -12, longitude: -38, device_location_method: 'GPS', device_location_accuracy_m: 10 },
    { id: 'c', latitude: -12, longitude: -38, location_source: 'MANUAL' },
    { id: 'd', latitude: -12, longitude: -38, device_location_method: 'GPS', device_location_accuracy_m: 100 }
  ];
  let query;
  const feature = create({ db: {}, all: async (_, sql, params) => { query = { sql, params }; return rows; } });
  const points = await feature.terminalMapForOrganization('org');
  assert.deepEqual(points.map(p => p.location_precision), ['REFERENCE', 'GPS', 'MANUAL', 'REFERENCE']);
  assert.equal(points[0].connection_status, 'ONLINE');
  assert.equal(points[1].connection_status, 'NEVER');
  assert.deepEqual(query.params, ['org']);
  assert.match(query.sql, /t.latitude BETWEEN -90 AND 90/);
  assert.doesNotMatch(query.sql, /location_source='MANUAL' OR/);
});

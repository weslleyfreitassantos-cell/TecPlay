const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({ URL, self: { addEventListener() {} } });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/media-cache-sw.js'), 'utf8'), context);
test('cache persistente aceita somente recursos públicos do mapa', () => {
  const matches = vm.runInContext('publicMapResource', context);
  const origin = 'https://example.com';
  const request = (url, extra = {}) => ({ method: 'GET', credentials: 'same-origin', url, ...extra });
  assert.equal(matches(request(origin + '/brazil-map.svg'), origin), true);
  assert.equal(matches(request('https://tiles.openfreemap.org/planet/v1/3/2/1.pbf'), origin), true);
  assert.equal(matches(request('https://tiles.openfreemap.org/planet'), origin), false);
  assert.equal(matches(request(origin + '/api/org/media/private/file'), origin), false);
  assert.equal(matches(request(origin + '/brazil-map.svg?token=secret'), origin), false);
  assert.equal(matches(request('https://tiles.openfreemap.org/planet/v1/3/2/1.pbf', { credentials: 'include' }), origin), false);
  assert.equal(matches(request('https://example.net/planet/1'), origin), false);
  assert.equal(matches(request(origin + '/brazil-map.svg', { method: 'POST' }), origin), false);
});

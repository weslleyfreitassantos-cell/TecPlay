const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('serializa apenas associações únicas e posicionadas', () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/03-biblioteca.js'), 'utf8');
  const helper = source.slice(source.indexOf('function collectPlaylistModuleOrder('), source.indexOf('function setPlaylistSaveStatus('));
  const collect = vm.runInNewContext(helper + '; collectPlaylistModuleOrder');
  const row = (id, zoneId = 'main') => ({ getAttribute: () => id, dataset: { zoneId } });
  const a = row('a'), duplicate = row('a'), missing = row(''), b = row('b', 'second'), unplaced = row('c');
  const positions = new Map([[a, 0], [duplicate, 1], [missing, 2], [b, 3]]);
  const result = collect({ querySelectorAll: () => [a, duplicate, missing, b, unplaced] }, positions);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), [
    { id: 'a', sortOrder: 0, zoneId: 'main' },
    { id: 'b', sortOrder: 3000, zoneId: 'second' }
  ]);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'public/js/12-cache-de-midias.js'), 'utf8');
test('mapa e biblioteca são servidos localmente', () => {
  for (const file of ['brazil-map.svg', 'vendor/maplibre-4.7.1/maplibre-gl.js', 'vendor/maplibre-4.7.1/maplibre-gl.css', 'vendor/maplibre-4.7.1/liberty-style.json']) {
    assert.ok(fs.statSync(path.join(root, 'public', file)).size > 100);
  }
});
test('fila limita concorrência e descarta mídias ao sair', async () => {
  const context = vm.createContext({
    setTimeout, clearTimeout, Promise, Map, Set,
    organizationBrandingCache: new Map(), organizationBrandingPrefetches: new Map(),
    URL: { revokeObjectURL() {} }
  });
  vm.runInContext(source, context);
  vm.runInContext('var active = 0, peak = 0, releases = []; for (let i = 0; i < 6; i++) queueSystemWarmTask(() => new Promise(resolve => { active++; peak = Math.max(peak, active); releases.push(() => { active--; resolve(); }); }));', context);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(vm.runInContext('peak', context), 3);
  vm.runInContext('clearSystemMediaWarmup(); releases.splice(0).forEach(release => release());', context);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(vm.runInContext('systemWarmQueue.length', context), 0);
  assert.equal(vm.runInContext('systemWarmRunning', context), 0);
});

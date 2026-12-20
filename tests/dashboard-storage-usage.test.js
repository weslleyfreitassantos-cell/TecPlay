const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('public/js/02-navegacao-e-dashboard.js', 'utf8');
const context = vm.createContext({ icon: () => '' });
vm.runInContext(source.slice(source.indexOf('function dashboardStoragePanel('), source.indexOf('let studioBrandingData')), context);
test('storage shows usage beyond the old limit without quota indicators', () => {
  const html = context.dashboardStoragePanel({ storage_used_bytes: 21 * 1024 ** 3 });
  assert.match(html, /21 GB/);
  assert.doesNotMatch(html, /500 MB|progressbar|%/);
  assert.match(context.dashboardStoragePanel({ storage_used_bytes: 0 }), /0 B/);
});

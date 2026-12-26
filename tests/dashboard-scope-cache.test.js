const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('dashboard snapshots are isolated by user and active organization', () => {
  const source = fs.readFileSync('public/js/02-navegacao-e-dashboard.js', 'utf8');
  const section = source.slice(source.indexOf('const dashboardScopeSnapshots'), source.indexOf('function dashboardMapStyleUrl'));
  const state = { user: { id: 'u', role: 'TENANT_ADMIN', organizationId: 'parent' } };
  const context = vm.createContext({ state, Map });
  vm.runInContext(section, context);
  const parentKey = context.dashboardScopeKey();
  context.dashboardScopeSnapshot(parentKey).map = { terminals: ['parent'] };
  state.user.organizationId = 'child';
  assert.notEqual(context.dashboardScopeKey(), parentKey);
  assert.equal(context.dashboardScopeSnapshot(context.dashboardScopeKey()).map, undefined);
  state.user.organizationId = 'parent';
  assert.equal(context.dashboardScopeSnapshot(context.dashboardScopeKey()).map.terminals[0], 'parent');
  state.user.id = 'another-user';
  assert.equal(context.dashboardScopeSnapshot(context.dashboardScopeKey()).map, undefined);
});

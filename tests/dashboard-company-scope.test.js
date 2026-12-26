const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
test('dashboard mantém empresa selecionada após navegação e separa caches', () => {
  const source = fs.readFileSync('public/js/02-navegacao-e-dashboard.js','utf8');
  const scopeFunctions = source.slice(source.indexOf('function dashboardScopeOrganization()'),source.indexOf('function dashboardScopeSnapshot('));
  const context = { state: { user: {id:'admin',role:'SUPER_ADMIN'},organizationId:null }, selectedOperationsCompany:()=>({id:'fortlev'}) };
  vm.createContext(context);
  vm.runInContext(scopeFunctions,context);
  assert.equal(context.dashboardScopeOrganization(),'fortlev');
  const first = context.dashboardScopeKey();
  context.selectedOperationsCompany=()=>({id:'emedia'});
  assert.notEqual(context.dashboardScopeKey(),first);
  context.state.user={id:'tenant',role:'TENANT_ADMIN',organizationId:'child'};
  assert.equal(context.dashboardScopeOrganization(),'child');
});

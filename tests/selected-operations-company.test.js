const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8');
const picker = read('10-empresas-e-filtros.js');
const helper = picker.slice(picker.indexOf('function selectedOperationsCompany()'), picker.indexOf("LANGUAGE_TRANSLATIONS.en['Selecione uma empresa']"));
test('operações do Super Admin exigem a empresa selecionada no cabeçalho', () => {
  let saved = null;
  const context = vm.createContext({ state: { user: { id: 'u1', role: 'SUPER_ADMIN' }, organizationId: 'outra' },
    localStorage: { getItem: key => key === 'tecplay-scoped-organization-u1' ? saved : null } });
  const selected = vm.runInContext(helper + '; selectedOperationsCompany', context);
  assert.equal(selected(), null);
  saved = JSON.stringify({ id: 'customer-santa', name: 'Santa Lúcia' });
  assert.equal(selected().id, 'customer-santa');
  saved = '{invalid';
  assert.equal(selected(), null);
  context.state.user.role = 'TENANT_ADMIN';
  assert.equal(selected(), null);
});
test('telas e pré-carregamento administrativos usam a consulta da empresa', () => {
  const screens = read('03-biblioteca.js').split('async function loadTerminals()')[1].split('function playlistDuration(')[0];
  assert.match(screens, /admin \? selectedOperationsCompany\(\)\?\.id/);
  assert.match(screens, /admin && !scopedOrg\) return/);
  assert.match(screens, /\/api\/admin\/terminals' \+ query/);
  assert.match(read('02-navegacao-e-dashboard.js'), /\/api\/admin\/terminals' \+ query/);
});

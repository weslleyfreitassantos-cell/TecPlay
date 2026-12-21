const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('public/js/10-empresas-e-filtros.js', 'utf8');
const context = vm.createContext({ escapeHtml: String, icon: () => '', badge: () => '', translateText: String });
vm.runInContext(source.slice(source.indexOf('function companyDirectoryRow('), source.indexOf('Object.assign(LANGUAGE_TRANSLATIONS.en', source.indexOf('function companyDirectoryRow('))), context);
test('suspended company has compact reactivation action and delete', () => {
  const row = context.companyDirectoryRow({ id: '1', customer_id: 'c1', name: 'Empresa', status: 'SUSPENDED' });
  assert.match(row, /data-action="reactivate-customer"[^>]*aria-label="Reativar empresa"[^>]*>Suspenso/);
  assert.match(row, /company-directory-actions/);
  assert.match(row, /data-action="directory-delete"/);
  assert.doesNotMatch(row, /Suspenso · Reativar/);
});

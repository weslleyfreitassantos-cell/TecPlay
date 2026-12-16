const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readAppSource } = require('./support/app-source');

const source = readAppSource();
const start = source.indexOf('function dashboardLicenseComparison(');
const end = source.indexOf('function renderAdminOverview(', start);
const context = { translateText: (s) => s, escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;') };
vm.runInNewContext(source.slice(start, end), context);

test('comparacao mostra valores absolutos e escala comum por empresa', () => {
  const html = context.dashboardLicenseComparison([
    { name: 'Empresa A', licenses: 4, used_licenses: 1 },
    { name: 'Empresa B', licenses: 2, used_licenses: 2 },
    { name: '<Empresa C>', licenses: 0, used_licenses: 0 }
  ]);
  assert.match(html, /width:25%/);
  assert.match(html, /width:75%/);
  assert.match(html, /width:50%/);
  assert.match(html, /Contratadas: <b>4<\/b>/);
  assert.match(html, /Disponíveis: <b>3<\/b>/);
  assert.match(html, /&lt;Empresa C>/);
  assert.doesNotMatch(html, /NaN|Infinity|<canvas/);
});

test('sem licencas a escala permanece valida e valores excedentes nao geram saldo negativo', () => {
  const html = context.dashboardLicenseComparison([{ name: 'A', licenses: 0, used_licenses: 0 }, { name: 'B', licenses: 1, used_licenses: 2 }]);
  assert.match(html, /Disponíveis: <b>0<\/b>/);
  assert.doesNotMatch(html, /width:-|NaN|Infinity/);
});


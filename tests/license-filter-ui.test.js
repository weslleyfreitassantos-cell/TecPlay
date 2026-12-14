const { readAppSource } = require('./support/app-source');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');

test('UI de licenças oferece filtro por cliente e mantém o escopo filtrado', async () => {
  const source = readAppSource();
  const styles = await fs.readFile(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  assert.match(source, /data-license-filter="customerId"/);
  assert.match(source, /state\.licenseCustomerId/);
  assert.match(source, /license\.customer_id === state\.licenseCustomerId/);
  assert.match(source, /data-license-search/);
  assert.match(source, /state\.licenseSearch/);
  assert.match(source, /terminal_name/);
  assert.match(source, /applyLicenseSearch/);
  assert.match(source, /Todas as empresas/);
  assert.match(styles, /\.license-filters \{ align-items: flex-end; \}/);
});

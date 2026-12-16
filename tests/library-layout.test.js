const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readAppSource } = require('./support/app-source');

test('biblioteca separa cabeçalho, busca e linha de filtros e ações', () => {
  const app = readAppSource();
  assert.match(app, /panelHeader\.append\(viewModes\)/);
  assert.match(app, /controlRow\.append\(filters\)/);
  assert.match(app, /controlRow\.append\(panelTools\)/);
  assert.match(app, /filterBar\.after\(controlRow\)/);
  assert.match(app, /const filters = panel\.querySelector\('\.media-library-inline-filters'\)/);
  assert.match(app, /data-action="media-create-folder"/);
  assert.match(app, /data-action="media-clear-files"/);
  assert.match(app, /data-action="media-folder-edit"/);
  assert.match(app, /data-action="media-folder-delete"/);
});

test('biblioteca adapta busca e cartões de pasta ao celular', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  assert.match(css, /\.media-library-control-row\s*\{/);
  assert.match(css, /\.media-folder-card-copy strong\s*\{\s*white-space: normal/);
  assert.match(css, /@media \(max-width: 640px\) \{[\s\S]*?\.media-library-control-row[\s\S]*?grid-template-columns: minmax\(0, 1fr\)/);
});

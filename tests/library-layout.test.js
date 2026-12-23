const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readAppSource } = require('./support/app-source');

test('biblioteca preserva busca e acoes sem a barra de filtros', () => {
  const app = readAppSource();
  assert.ok(app.includes('panelHeader.append(viewModes)'));
  assert.ok(app.includes('controlRow.append(panelTools)'));
  assert.ok(app.includes('filterBar.after(controlRow)'));
  assert.ok(app.includes('data-media-library-search'));
  assert.ok(app.includes("panel.querySelectorAll('.media-library-inline-filters, .media-library-type-filters, .media-library-combined-filters, [data-ops-media-filter-bar]')"));
  assert.ok(app.includes('data-action="media-create-folder"'));
  assert.ok(app.includes('data-action="media-clear-files"'));
  assert.ok(app.includes('data-action="media-folder-edit"'));
  assert.ok(app.includes('data-action="media-folder-delete"'));
});

test('biblioteca adapta busca e cartões de pasta ao celular', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  assert.match(css, /\.media-library-control-row\s*\{/);
  assert.match(css, /\.media-folder-card-copy strong\s*\{\s*white-space: normal/);
  assert.match(css, /@media \(max-width: 640px\) \{[\s\S]*?\.media-library-control-row[\s\S]*?grid-template-columns: minmax\(0, 1fr\)/);
});

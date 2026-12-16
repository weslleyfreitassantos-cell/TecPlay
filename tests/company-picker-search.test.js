const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('busca lateral fica oculta no seletor de empresas', () => {
  const read = file => fs.readFileSync(path.join(__dirname, '..', 'public', file), 'utf8');
  assert.match(read('styles.css'), /\.company-picker-mode \.sidebar-menu-search\s*\{\s*display:\s*none/);
  assert.match(read('index.html'), /data-sidebar-search/);
});

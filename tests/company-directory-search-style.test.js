const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('busca de empresas mantém o padrão do menu e a ação à direita', () => {
  const css = fs.readFileSync(path.join(__dirname, '../public/styles.css'), 'utf8');
  assert.match(css, /\.directory-header-actions\s*\{[^}]*display: flex;[^}]*align-items: center;[^}]*flex-wrap: nowrap/);
  assert.match(css, /\.directory-search-field\s*\{[^}]*border-radius: 12px;[^}]*border: 0;/);
  assert.match(css, /\.directory-search-field input:focus\s*\{[^}]*background: transparent !important/);
  assert.match(css, /\.directory-header-actions > \.btn\s*\{[^}]*white-space: nowrap/);
});

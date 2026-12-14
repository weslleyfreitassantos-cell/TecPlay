const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');

test('cartões do Dashboard usam as cores sólidas da produção', () => {
  for (const [tone, color] of [['green', '#00834d'], ['blue', '#007e9e'], ['purple', '#a5362c'], ['amber', '#a85d00']]) {
    assert.match(css, new RegExp(`\\.dashboard-stat-card\\.tone-${tone} \\{ background: ${color};`));
  }
  assert.doesNotMatch(css, /\.dashboard-stat-card \{ --stat-tone/, 'sem a versão discreta');
});

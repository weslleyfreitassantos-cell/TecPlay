const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { readAppSource } = require('./support/app-source');

test('seletor dimensionado distribui contas sem rolagem interna da lista', () => {
  const css=fs.readFileSync('public/styles.css','utf8');
  const list=css.match(/\.user-link-list \{([^}]+)\}/)[1];
  assert.match(list,/grid-template-columns:repeat\(auto-fill/);
  assert.doesNotMatch(list,/overflow|max-height/);
  assert.match(css,/width:min\(1200px, 94vw\)/);
  assert.match(css,/min-height:min\(680px, calc\(100dvh - 32px\)\)/);
  assert.match(readAppSource(),/class="user-link-controls"/);
});

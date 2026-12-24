const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('TV preview defaults to showing the whole media, preserving explicit framing', () => {
  const preview = fs.readFileSync(path.join(__dirname, '../public/js/07-noticias.js'), 'utf8');
  const manifest = fs.readFileSync(path.join(__dirname, '../src/routes/07-painel-e-relatorios.js'), 'utf8');
  assert.match(manifest, /fit: zoneFit\[zone\.id\] \|\| 'contain'/);
  assert.match(preview, /const fit = draft\?\.fit \|\| zoneFits\[id\] \|\| 'contain'/);
  assert.match(preview, /fill: 'cover', contain: 'contain', stretch: 'fill'/);
});

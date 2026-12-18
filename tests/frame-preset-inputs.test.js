const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { FRAME_LAYOUTS, normalizeFrameConfig } = require('../src/frame-layouts');

test('campos aceitam os percentuais fracionários dos modelos prontos', () => {
  const js = fs.readFileSync('public/js/08-modulos-diagramacao-e-rodape.js', 'utf8');
  for (const field of ['x', 'y', 'width', 'height']) {
    const input = js.match(new RegExp(`<input data-zone-${field} type="number"[^>]*>`));
    assert.ok(input, field);
    assert.match(input[0], /step="any"/);
  }
  for (const layout of Object.values(FRAME_LAYOUTS)) {
    assert.ok(normalizeFrameConfig({ layoutKey: 'custom', orientation: layout.orientation, zones: layout.zones }), layout.key);
  }
});

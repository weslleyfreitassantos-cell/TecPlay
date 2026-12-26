const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
test('prévia respeita a barra de progresso do item e da playlist', () => {
  const source = fs.readFileSync('public/js/07-noticias.js','utf8');
  const code = source.slice(source.indexOf('function tvPreviewProgressEnabled('),source.indexOf('function openPlaylistTvPreviewModal('));
  const context = {};
  vm.runInNewContext(code,context);
  const enabled = context.tvPreviewProgressEnabled;
  assert.equal(enabled(null, false), false);
  assert.equal(enabled(undefined, 0), false);
  assert.equal(enabled(null, 1), true);
  assert.equal(enabled(false, true), false);
  assert.equal(enabled(0, 1), false);
  assert.equal(enabled(1, 0), true);
});

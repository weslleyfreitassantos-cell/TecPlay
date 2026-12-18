const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('TV preview keeps its close action in the sticky header', () => {
  const js = fs.readFileSync('public/js/07-noticias.js', 'utf8');
  const css = fs.readFileSync('public/styles.css', 'utf8');
  const preview = js.slice(js.indexOf('function openPlaylistTvPreviewModal('));
  assert.match(preview, /header\.append\(closeButton\)/);
  assert.match(preview, /modal\.querySelector\('\.modal-footer'\)\?\.remove\(\)/);
  assert.match(css, /\.tv-preview-modal \.modal-header\s*\{[^}]*position: sticky/);
});

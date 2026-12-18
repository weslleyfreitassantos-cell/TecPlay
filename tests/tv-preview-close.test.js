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

test('TV preview places audio beside playback controls without a status caption', () => {
  const js = fs.readFileSync('public/js/07-noticias.js', 'utf8');
  const css = fs.readFileSync('public/styles.css', 'utf8');
  const body = js.split('\n').find(line => line.includes('class="tv-preview-shell"'));
  assert.ok(body);
  assert.doesNotMatch(body, /data-tv-preview-status/);
  assert.match(body, /<\/div><button[^>]*data-tv-preview-audio/);
  assert.match(css, /\.tv-preview-controls \[data-tv-preview-audio\]\s*\{[^}]*margin-left: auto/);
});

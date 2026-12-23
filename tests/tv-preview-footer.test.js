const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('prévia identifica as dimensões do rodapé sem borda entre regiões', () => {
  const preview = fs.readFileSync('public/js/07-noticias.js', 'utf8');
  const css = fs.readFileSync('public/styles.css', 'utf8');
  const footer = preview.slice(preview.indexOf('if (zone.id === \'footer\' &&'), preview.indexOf('return `<div class="tv-preview-zone" data-tv-zone-id='));
  assert.match(footer, /is-rich-tvbar[\s\S]*frameZonePixelText\(zone, orientation\)/);
  assert.match(footer, /cleanStage \? ''/);
  assert.match(css, /\.tv-preview-zone\s*\{\s*border: 0;/);
  assert.match(css, /\.tv-preview-zone--footer\.is-rich-tvbar \.tv-preview-footer-frame\s*\{[^}]*box-shadow: none/);
});

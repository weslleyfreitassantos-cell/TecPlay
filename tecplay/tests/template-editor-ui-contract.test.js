const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const styleSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
const indexSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');

test('editor visual de templates expõe presets, zoom, snap e rodapé dinâmico', () => {
  assert.match(appSource, /const TEMPLATE_PRESETS/);
  assert.match(appSource, /data-template-preset/);
  assert.match(appSource, /data-template-zoom-value/);
  assert.match(appSource, /data-template-snap-toggle/);
  assert.match(appSource, /data-action="template-footer-add"/);
  assert.match(appSource, /function addTemplateFooterFrame/);
  assert.match(appSource, /template-footer-object-canvas/);
  assert.match(styleSource, /\.template-studio-editor/);
  assert.match(styleSource, /\.template-design-toolbar/);
  assert.match(styleSource, /\.template-canvas-frame\.is-selected/);
  assert.match(indexSource, /template-studio-v6/);
});

const { loadFeatures } = require('./support/features');
const { readServerSource } = require('./support/server-source');
const { readAppSource } = require('./support/app-source');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const app = readAppSource();
const server = readServerSource();
const css = read('public/styles.css');
const client = new Function('DEFAULT_SYSTEM_PALETTE', `${app.slice(app.indexOf('function withoutOldDefaultGreen('), app.indexOf('function systemSurfaceColor('))}; return normalizedSystemPalette;`)({ sharedPrimary: '#2B6FD6', dark: { primary: '#2B6FD6', secondary: '#70C8F3' }, light: { primary: '#1F63C2', secondary: '#1379AC' } });
const onServer = loadFeatures(['marca', 'geral']).studioSystemPalette;

for (const [where, normalize] of [['navegador', client], ['servidor', onServer]]) {
  test(`${where}: o tamanho de fonte escolhido é guardado; valor estranho é ignorado`, () => {
    for (const size of [1, 1.3, 1.45]) assert.equal(normalize({ fontScale: size }).fontScale, size);
    for (const size of [5, '1.3', null, undefined, 1.15]) assert.equal('fontScale' in normalize({ fontScale: size }), false, String(size));
  });
}

test('toda fonte da folha de estilo acompanha o tamanho geral, que já nasce um pouco maior', () => {
  const loose = (css.match(/font-size:(?!\s*calc\([^;}]*var\(--font-scale\))[^;}]*/g) || []).filter((found) => !/var\(--(news|weather|tvbar)-/.test(found)).filter((found) => !/:\s*(0|inherit|\d+%|var\(--ui-control-font-size\))\s*(!important)?$/.test(found.trim()));
  assert.match(css, /--ui-control-font-size: calc\(13px \* var\(--font-scale\)\)/);
  assert.deepEqual(loose, []);
  assert.match(css, /:root \{[^}]*--font-scale: 1\.15;/);
});

test('prévias do que vai para a TV não mudam de tamanho junto com o painel', () => {
  assert.match(css, /\.news-template-preview,[^{]*\.news-composer-preview,[^{]*\{[^}]*--font-scale: 1;/);
});

test('o logo cabe dentro da caixa de prévia', () => {
  assert.match(css, /\.studio-branding-card:not\(\.studio-background-card\) \.studio-branding-preview img \{[^}]*height: 100%/);
});

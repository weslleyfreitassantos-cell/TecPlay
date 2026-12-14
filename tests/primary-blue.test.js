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

test('azul é a cor principal padrão no navegador e no servidor', () => {
  for (const source of [app, server]) {
    assert.match(source, /sharedPrimary: '#2B6FD6'/);
    assert.match(source, /dark: \{ primary: '#2B6FD6'/);
    assert.match(source, /light: \{ primary: '#1F63C2'/);
    assert.doesNotMatch(source, /(sharedPrimary|primary): '#32D6A0'/); // o verde antigo só aparece para ser convertido
  }
});

test('verde fica só para estados (ativo, online); a cor principal não o substitui', () => {
  const palette = app.slice(app.indexOf('function applySystemPaletteForTheme('), app.indexOf('const menuColor', app.indexOf('function applySystemPaletteForTheme(')));
  assert.doesNotMatch(palette, /setProperty\('--green'/);
  assert.match(css, /\.badge-active, \.badge-authorized \{ color: var\(--green\); border-color: color-mix\(in srgb, var\(--green\)/);
});

const { loadFeatures } = require('./support/features');
const { readServerSource } = require('./support/server-source');
const { readAppSource } = require('./support/app-source');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
// Paleta como está gravada em produção: verde padrão antigo, sem fundo escolhido.
const saved = { sharedPrimary: '#32D6A0', sharedBackground: null, sharedMenu: null, enabled: { dark: false, light: false }, dark: { primary: '#32D6A0', secondary: '#70C8F3' }, light: { primary: '#087D5D', secondary: '#1379AC' } };

function load(source, names) {
  const start = source.indexOf(`function ${names[0]}(`);
  const end = source.indexOf('\n', source.indexOf(names[1], start));
  return source.slice(start, end);
}
const app = readAppSource();
const server = readServerSource();
const clientNormalize = new Function('DEFAULT_SYSTEM_PALETTE', 'OLD_PRIMARIES', `${app.slice(app.indexOf('function withoutOldDefaultGreen('), app.indexOf('function systemSurfaceColor('))}; return normalizedSystemPalette;`);
const serverNormalize = (() => loadFeatures(['marca', 'geral']).studioSystemPalette);
const defaults = { sharedPrimary: '#2B6FD6', sharedMenu: null, enabled: { dark: true, light: true }, dark: { primary: '#2B6FD6', secondary: '#70C8F3' }, light: { primary: '#1F63C2', secondary: '#1379AC' } };

for (const [where, normalize] of [['navegador', clientNormalize(defaults)], ['servidor', serverNormalize()]]) {
  test(`${where}: o verde padrão antigo não vira cor de fundo e passa a ser o azul`, () => {
    const palette = normalize(saved);
    assert.equal(palette.sharedBackground, null);
    assert.equal(palette.sharedPrimary, '#2B6FD6');
    assert.equal(palette.dark.primary, '#2B6FD6');
    assert.equal(palette.light.primary, '#1F63C2');
  });
  test(`${where}: cores escolhidas de verdade continuam valendo`, () => {
    const palette = normalize({ ...saved, sharedPrimary: '#B02A37', dark: { primary: '#B02A37', secondary: '#70C8F3' } });
    assert.equal(palette.sharedBackground, '#B02A37', 'formato antigo em que a cor principal era o fundo');
    assert.equal(palette.dark.primary, '#B02A37');
    assert.equal(normalize({ ...saved, sharedBackground: '#123456' }).sharedBackground, '#123456');
  });
}

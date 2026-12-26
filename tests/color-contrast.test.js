const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', 'public/js', file), 'utf8');
const source = read('00-color-contrast.js');
const rgb = read('02-navegacao-e-dashboard.js').match(/function studioHexToRgb\([^\n]+/)[0];
const { colorContrastRatio, colorContrastForeground } = vm.runInNewContext(rgb + '\n' + source + '\n;({colorContrastRatio,colorContrastForeground})');

test('contraste WCAG usa luminância linear e respeita o mínimo para cores configuráveis', () => {
  assert.equal(colorContrastRatio('#000000', '#FFFFFF'), 21);
  for (let r = 0; r <= 255; r += 17) for (let g = 0; g <= 255; g += 17) for (let b = 0; b <= 255; b += 17) {
    const bg = '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
    const fg = colorContrastForeground(bg);
    assert.ok(colorContrastRatio(fg, bg) >= 4.5, bg + ' / ' + fg);
  }
});

test('a cor de texto considera todas as superfícies fornecidas', () => {
  const backgrounds = ['#081522', '#0E2032', '#132A3E', '#1B3850'];
  const fg = colorContrastForeground(backgrounds);
  for (const bg of backgrounds) assert.ok(colorContrastRatio(fg, bg) >= 4.5);
});

test('paletas de fundo personalizadas mantêm contraste nos dois temas', () => {
  const base = read('01-base-e-idiomas.js');
  const functions = base.slice(base.indexOf('function systemSurfaceColor('), base.indexOf('function applySystemPaletteForTheme('));
  for (const theme of ['light', 'dark']) for (const background of ['#000000', '#FFFFFF', '#777777', '#FF00FF', '#062B36']) {
    const values = {};
    const context = {
      document: { documentElement: { toggleAttribute() {}, style: {
        setProperty: (key, value) => { values[key] = value; }, removeProperty() {}
      } } },
      activeSystemPalette: { enabled: { [theme]: false }, sharedBackground: background },
      DEFAULT_SYSTEM_PALETTE: {}
    };
    vm.runInNewContext(rgb + '\n' + source + '\n' + functions + '\napplySystemBackgroundForTheme(theme);', { ...context, theme });
    for (const key of ['--bg', '--surface', '--surface-2', '--surface-3']) {
      assert.ok(colorContrastRatio(values['--text'], values[key]) >= 4.5, theme + ' ' + background + ' ' + key);
      assert.ok(colorContrastRatio(values['--muted'], values[key]) >= 4.5, theme + ' ' + background + ' ' + key);
    }
  }
});

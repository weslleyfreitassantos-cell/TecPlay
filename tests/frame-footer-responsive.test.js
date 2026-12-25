const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('diagramação mantém ajustes compactos e permite escolher outro rodapé', () => {
  const source = fs.readFileSync('public/js/08-modulos-diagramacao-e-rodape.js', 'utf8');
  const start = source.indexOf('function frameFooterEditorMarkup(');
  const end = source.indexOf('const CHAMPIONSHIP_LEAGUES', start);
  assert.ok(start >= 0 && end > start);
  const ctx = vm.createContext({
    window: {}, frameFooterPresetWidgets: { 'company-info': [] },
    frameFooterColorPresets: [], FOOTER_SIZE_OPTIONS: [],
    escapeHtml: String, icon: () => '', translateText: String,
    localizedText: a => a, footerCityPickerMarkup: () => '<select name="footerWeather"></select>'
  });
  vm.runInContext(source.slice(source.indexOf('const footerBannerFonts'), source.indexOf('function footerHasSplitBanner')), ctx);
  vm.runInContext(source.slice(start, end), ctx);
  const html = ctx.frameFooterEditorMarkup({ footer: { enabled: true } }, [], [], '', {
    footerResources: [{ id: 'saved', name: 'Rodapé salvo' }]
  });
  assert.doesNotMatch(html, /Gerenciar na Biblioteca|data-footer-picker-toggle/);
  for (const field of ['data-frame-footer-library-pick', 'footerBannerMessages', 'footerBannerMode', 'footerBannerFont', 'footerLogo', 'footerTimezone', 'footerWeather', 'data-footer-height-preset']) {
    assert.ok(html.includes(field), field);
  }
});

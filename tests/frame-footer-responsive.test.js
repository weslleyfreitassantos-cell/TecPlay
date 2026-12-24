const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('diagramação mantém os ajustes do rodapé sem controles da biblioteca', () => {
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
  vm.runInContext(source.slice(start, end), ctx);
  const html = ctx.frameFooterEditorMarkup({ footer: { enabled: true } }, [], [], '', {
    footerResources: [{ id: 'saved', name: 'Rodapé salvo' }]
  });
  assert.doesNotMatch(html, /Gerenciar na Biblioteca|Rodapé da Biblioteca|data-footer-picker-toggle/);
  for (const field of ['footerBannerMessages', 'footerBannerMode', 'footerLogo', 'footerTimezone', 'footerWeather', 'data-footer-height-preset']) {
    assert.ok(html.includes(field), field);
  }
});

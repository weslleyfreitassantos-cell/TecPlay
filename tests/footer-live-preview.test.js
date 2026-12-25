const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function canvas() {
  const window = {};
  const context = {
    window,
    document: { addEventListener() {} },
    escapeHtml: value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;'),
    Date, Intl
  };
  const source = fs.readFileSync('public/js/08-modulos-diagramacao-e-rodape.js', 'utf8');
  vm.runInNewContext(source.slice(source.indexOf('function footerWeatherIcon('), source.indexOf('function footerTvBarMarkup(')), context);
  vm.runInNewContext(fs.readFileSync('public/js/34-rodape-canva.js', 'utf8'), context);
  return window;
}

test('prévia do rodapé mostra logo, dia da previsão e somente as moedas selecionadas', () => {
  const api = canvas();
  const html = api.renderFooterCanvasPreview({
    logoThumbUrl: '/media/logo.png',
    weatherLabel: 'Salvador · Bahia',
    weatherForecast: { currentTemp: 30, days: [{ date: '2026-12-24', code: 3, min: 24, max: 32 }, { date: '2026-12-25', code: 61, min: 23, max: 30 }] },
    currencyPairs: ['USD/BRL', 'GBP/BRL'],
    canvasLayers: ['logo', 'weather', 'quotes'].map((type, i) => ({ id: type, type, x: i * 20, y: 0, width: 20, height: 80 }))
  });
  assert.match(html, /src="\/media\/logo.png"/);
  assert.match(html, /30°/);
  assert.match(html, /Temperatura/);
  assert.match(html, /Quinta/);
  assert.match(html, /Sexta/);
  assert.doesNotMatch(html, /Salvador · Bahia/);
  assert.match(html, /USD\/BRL/);
  assert.match(html, /GBP\/BRL/);
  assert.doesNotMatch(html, /EUR\/BRL/);
});

test('prévia não inclui moedas desmarcadas', () => {
  const html = canvas().renderFooterCanvasPreview({ currencyPairs: [], canvasLayers: [{ type: 'quotes' }] });
  assert.doesNotMatch(html, /USD\/BRL|EUR\/BRL|GBP\/BRL/);
});


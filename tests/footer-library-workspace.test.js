const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { normalizeFrameConfig } = require('../src/frame-layouts');

test('previsão semanal mantém os sete dias ao salvar a diagramação', () => {
  const config = normalizeFrameConfig({
    layoutKey: 'footer',
    footer: { enabled: true, widgets: ['weather'], forecastDays: 7 }
  });
  assert.equal(config.footer.forecastDays, 7);
  const bounded = normalizeFrameConfig({
    layoutKey: 'footer',
    footer: { enabled: true, widgets: ['weather'], forecastDays: 99 }
  });
  assert.equal(bounded.footer.forecastDays, 7);
});

test('prévia usa a quantidade de dias configurada', () => {
  const source = fs.readFileSync('public/js/08-modulos-diagramacao-e-rodape.js', 'utf8');
  const start = source.indexOf('function footerWeatherDisplay(');
  const end = source.indexOf('function footerForecastCaption(', start);
  const ctx = vm.createContext({ Intl, Date, footerWeatherIcon: code => String(code) });
  vm.runInContext(source.slice(start, end), ctx);
  const days = Array.from({ length: 7 }, (_, i) => ({ date: '2026-12-' + (20 + i), code: i }));
  const result = ctx.footerWeatherDisplay({ forecastDays: 7, weatherForecast: { days } });
  assert.equal(result.days.length, 7);
  assert.equal(result.days[6].icon, '6');
  assert.equal(ctx.footerWeatherDisplay({ weatherForecast: { days } }).days.length, 2);
});


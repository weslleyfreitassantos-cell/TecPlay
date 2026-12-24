const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('public/js/08-modulos-diagramacao-e-rodape.js', 'utf8');
const context = vm.createContext({ Intl, Date });
vm.runInContext(source.slice(source.indexOf('function footerWeatherIcon'), source.indexOf('function footerHasSplitBanner')), context);

test('previsão mantém temperatura atual e associa datas, códigos e faixas aos dias', () => {
  const result = context.footerWeatherDisplay({weatherForecast: {currentTemp: 31, days: [
    {date: '2026-12-24', code: 3, min: 24, max: 32},
    {date: '2026-12-25', code: 61, min: 23, max: 30}
  ]}});
  assert.equal(result.temp, '31°');
  assert.equal(result.days[0].label, 'Quinta');
  assert.equal(result.days[1].label, 'Sexta');
  assert.equal(context.footerForecastCaption(result.days[1]), 'Sexta · 23° 30°');
  assert.notEqual(result.days[0].icon, result.days[1].icon);
});
test('ícones distinguem sol, nuvens, chuva, neve, neblina e dados ausentes', () => {
  const icons = [0, 2, 3, 45, 61, 71, 95].map(code => context.footerWeatherIcon(code));
  assert.equal(new Set(icons).size, icons.length);
  assert.equal(context.footerWeatherIcon(null), '—');
  assert.equal(context.footerWeatherIcon(999), '—');
  assert.equal(context.footerWeatherDisplay({}).temp, '—');
});

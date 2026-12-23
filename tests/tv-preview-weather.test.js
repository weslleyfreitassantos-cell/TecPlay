const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('prévia consulta a previsão no escopo da empresa da playlist e atualiza os dados', async () => {
  const source = fs.readFileSync('public/js/08-modulos-diagramacao-e-rodape.js', 'utf8');
  const calls = [];
  const context = {
    URLSearchParams, Date, Map,
    request: async path => { calls.push(path); return { forecast: { currentTemp: 29, days: [{ date: '2026-12-23', code: 2 }] } }; }
  };
  vm.runInNewContext(source.slice(source.indexOf('const footerForecastCache'), source.indexOf('function footerWeatherIcon(')), context);
  const scope = { isConnected: true };
  let refreshed = false;
  const item = { id: 'weather', organization_id: 'branch', config: { latitude: -12.97, longitude: -38.5 } };
  const base = '/api/organizations/branch';
  context.footerWeatherPreview(item, scope, () => { refreshed = true; }, base);
  context.footerWeatherPreview(item, scope, () => { refreshed = true; }, base);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 1);
  assert.match(calls[0], /^\/api\/organizations\/branch\/techplay\/modules\/weather\/forecast\?/);
  assert.equal(refreshed, true);
  assert.equal(context.footerWeatherPreview(item, scope, () => {}, base).currentTemp, 29);
});

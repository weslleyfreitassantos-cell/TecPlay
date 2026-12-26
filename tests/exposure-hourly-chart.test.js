const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('public/js/19-relatorios-whitelabel.js', 'utf8');
const section = source.slice(source.indexOf("localizedText('Visualização do gráfico'"), source.indexOf('loadContentExposureReport =', source.indexOf('function exposureHourlyPanel')));
const storage = new Map();
const context = vm.createContext({
  safeReportHexColor: color => /^#[0-9a-f]{6}$/i.test(color) ? color : '#2B6FD6',
  reportPrintOptions: { chart: '' },
  localizedText() {}, translateText: text => text, escapeHtml: text => String(text),
  state: { user: { id: 'test' } },
  localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) }
});
vm.runInContext(section, context);
test('hourly chart offers four views without a rotated axis label', () => {
  const counts = [{ hour: 8, play_count: 3 }, { hour: 9, play_count: 1 }];
  const line = context.exposureHourlyChart(counts, '#7855ff', 'Linha');
  const bars = context.exposureHourlyChart(counts, '#7855ff', 'Barras');
  const pie = context.exposureHourlyChart(counts, '#7855ff', 'Pizza');
  const distribution = context.exposureHourlyChart(counts, '#7855ff', 'Distribuição');
  assert.doesNotMatch(line, /rotate\(-90/);
  assert.match(line, /Exibições/);
  assert.match(bars, /<rect/);
  assert.match(pie, /75%/);
  assert.match(distribution, /width:75%/);
  assert.match(context.exposureHourlyPanel(counts, '#7855ff'), /data-exposure-hour-view="Pizza"/);
});
test('empty distribution and saved preference are handled', () => {
  assert.match(context.exposureHourlyChart([], '#7855ff', 'Pizza'), /Nenhuma exibição/);
  storage.set('exposure-hour-view:test', 'Barras');
  assert.equal(context.selectedExposureHourlyView(), 'Barras');
});

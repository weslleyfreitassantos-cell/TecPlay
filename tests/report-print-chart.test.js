const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('public/js/19-relatorios-whitelabel.js', 'utf8');
const context = vm.createContext({
  safeReportHexColor: color => /^#[0-9a-f]{6}$/i.test(color) ? color : '#2B6FD6',
  buildWhiteLabelReportSvgChart: () => ''
});
vm.runInContext(source.slice(source.indexOf('function buildExposurePrintChart('), source.indexOf('function buildWhiteLabelPrintableReportHtml(')), context);
vm.runInContext(source.slice(source.indexOf('function exposureReportPalette('), source.indexOf('const exposureHourlyViews =')), context);
test('print chart respects chart type and selected color', () => {
  const data = { hour_counts: [{ hour: 8, play_count: 3 }, { hour: 12, play_count: 1 }] };
  assert.match(context.buildExposurePrintChart(data, '#123456', 'Linha'), /<polyline/);
  assert.match(context.buildExposurePrintChart(data, '#123456', 'Barras'), /<rect/);
  assert.match(context.buildExposurePrintChart(data, '#123456', 'Pizza'), /<circle/);
  assert.match(context.buildExposurePrintChart(data, '#123456', 'Distribuição'), /75%/);
  assert.match(context.buildExposurePrintChart(data, '#123456', 'Linha'), /#123456/);
});

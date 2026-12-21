const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../public/js/04-entrada-e-personalizacao.js'), 'utf8');
const start = source.indexOf('function reportCsvCell(');
const end = source.indexOf('function downloadPlaybackReport(', start);
assert.ok(start >= 0 && end > start);
const functions = source.slice(start, end);
test('CSV de relatório neutraliza fórmulas e preserva aspas e valores normais', async () => {
  let blob;
  const state = { reportData: { content: [
    ...['=1+1', '+1', '-1', '@SUM(1)', '  =1', '\tplain', '\r=1', '"arquivo"'].map(original_filename => ({
      original_filename, media_type: 'IMAGE', play_count: 2, terminal_count: 1
    }))
  ] } };
  vm.runInNewContext(functions + '; downloadReportCsv();', {
    state, Blob, Date, translateText: value => value, downloadReportBlob: value => { blob = value; }
  });
  const csv = await blob.text();
  for (const name of ['=1+1', '+1', '-1', '@SUM(1)', '  =1', '\tplain', '\r=1'])
    assert.ok(csv.includes('"' + "'" + name + '"'), 'fórmula deve ser texto');
  assert.ok(csv.includes('"""arquivo"""'));
  assert.ok(csv.includes(';"2";"1";'));
});

test('CSV usa o dia de Brasília para exibições próximas à meia-noite UTC', async () => {
  let blob;
  const state = { reportData: { content: [{ original_filename:'arquivo', media_type:'IMAGE', play_count:1, terminal_count:1,
    first_played_at:'2026-12-19T02:30:00.000Z', last_played_at:'2026-12-19T02:30:00.000Z' }] } };
  vm.runInNewContext(functions + '; downloadReportCsv();', {
    state, Blob, Date, Intl, translateText: value => value, downloadReportBlob: value => { blob = value; }
  });
  const csv = await blob.text();
  assert.ok(csv.includes('"2026-12-18 23:30:00";"2026-12-18 23:30:00"'));
});

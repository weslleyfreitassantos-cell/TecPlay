const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('interface mantém 100% e oferece download ao concluir', () => {
  const source = fs.readFileSync('public/js/05-editor-de-playlist.js', 'utf8');
  const functions = source.slice(source.indexOf('function wlBuildDownloadLink('), source.indexOf('const whiteLabelActivePolls'));
  const phase = {}, percent = {}, track = { firstElementChild: { style: {} }, setAttribute(k,v) { this[k] = v; } };
  const progress = { hidden: true, querySelector: s => s.includes('phase') ? phase : s.includes('percent') ? percent : track };
  const download = { hidden: true }, hint = {}, button = { dataset: {} };
  const card = { dataset: { wlJob: 'job' }, querySelector: s => ({
    '[data-wl-progress]': progress, '[data-wl-download]': download,
    '[data-wl-build-hint]': hint, '[data-wl-build]': button
  })[s] };
  const context = { document: { querySelector: () => card }, canAccessTenantCustomApp: () => false, tabUrl: x => x, escapeHtml: x => x };
  vm.runInNewContext(functions, context);
  context.wlPaintBuildProgress({ id: 'job', status: 'BUILDING', progress_percent: 28, progress_phase: 'Compilando' });
  assert.equal(percent.textContent, '28%'); assert.equal(download.hidden, true);
  context.wlPaintBuildProgress({ id: 'job', status: 'SUCCESS', progress_percent: 100 });
  assert.equal(percent.textContent, '100%'); assert.equal(track['aria-valuenow'], '100');
  assert.equal(download.hidden, false); assert.match(download.innerHTML, /android-builds\/job\/download/);
  assert.equal(button.dataset.status, 'SUCCESS');
});

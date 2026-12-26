const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('interface encerra o progresso e mantém o link de download para o histórico', () => {
  const source = fs.readFileSync('public/js/05-editor-de-playlist.js', 'utf8');
  const functions = source.slice(source.indexOf('function wlBuildDownloadLink('), source.indexOf('const whiteLabelActivePolls'));
  const phase = {}, percent = {}, track = { firstElementChild: { style: {} }, setAttribute(k,v) { this[k] = v; } };
  const progress = { hidden: true, querySelector: s => s.includes('phase') ? phase : s.includes('percent') ? percent : s.includes('eta') ? null : track };
  const download = { hidden: true }, hint = {}, button = { dataset: {} };
  const card = { dataset: { wlJob: 'job' }, querySelector: s => ({
    '[data-wl-progress]': progress, '[data-wl-download]': download,
    '[data-wl-build-hint]': hint, '[data-wl-build]': button
  })[s] };
  const context = { document: { querySelector: () => card }, clearInterval, setInterval, canAccessTenantCustomApp: () => false, tabUrl: x => x, escapeHtml: x => x };
  vm.runInNewContext(functions, context);
  context.wlPaintBuildProgress({ id: 'job', status: 'BUILDING', progress_percent: 28, progress_phase: 'Compilando' });
  assert.equal(percent.textContent, '28%'); assert.equal(download.hidden, true);
  context.wlPaintBuildProgress({ id: 'job', status: 'SUCCESS', progress_percent: 100 });
  assert.equal(progress.hidden, true); assert.equal(download.hidden, true);
  assert.match(context.wlBuildDownloadLink('job'), /android-builds\/job\/download/);
  assert.equal(button.disabled, false);
  assert.equal(button.dataset.status, 'SUCCESS');
});

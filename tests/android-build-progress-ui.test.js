const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('public/js/05-editor-de-playlist.js', 'utf8');
const section = source.slice(source.indexOf('let wlBuildEtaTimer ='), source.indexOf('const whiteLabelActivePolls'));

function createUi() {
  const elements = {
    progress: { hidden: false, querySelector: key => ({
      '[data-wl-progress-phase]': elements.phase,
      '[data-wl-progress-percent]': elements.percent,
      '[role="progressbar"]': elements.track,
      '[data-wl-progress-eta]': elements.eta
    })[key] },
    phase: {}, percent: {}, eta: {}, hint: {}, download: { hidden: false },
    button: { dataset: {} },
    track: { setAttribute() {}, firstElementChild: { style: {} } }
  };
  const card = { dataset: {}, isConnected: true, querySelector: key => ({
    '[data-wl-progress]': elements.progress, '[data-wl-build]': elements.button,
    '[data-wl-download]': elements.download, '[data-wl-build-hint]': elements.hint
  })[key] };
  const context = vm.createContext({ document: { querySelector: () => card }, Intl, Date,
    setInterval: () => 1, clearInterval() {} });
  vm.runInContext(section, context);
  return { elements, context };
}

test('completed build hides progress and enables the next version', () => {
  const { elements, context } = createUi();
  context.wlPaintBuildProgress({ id: 'a', status: 'SUCCESS', progress_percent: 100 });
  assert.equal(elements.progress.hidden, true);
  assert.equal(elements.download.hidden, true);
  assert.equal(elements.button.disabled, false);
  assert.equal(elements.button.dataset.regenerate, 'true');
});

test('building shows progress and estimates remaining time', () => {
  const { elements, context } = createUi();
  context.wlPaintBuildProgress({ status: 'BUILDING', started_at: new Date(Date.now() - 60000).toISOString(), progress_percent: 50 });
  assert.equal(elements.progress.hidden, false);
  assert.equal(elements.percent.textContent, '50%');
  assert.match(elements.eta.textContent, /restante/);
  assert.equal(elements.button.disabled, true);
});

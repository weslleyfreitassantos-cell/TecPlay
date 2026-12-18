const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('custom layout follows the portrait filter and keeps its selection', () => {
  const source = fs.readFileSync('public/js/08-modulos-diagramacao-e-rodape.js', 'utf8');
  const start = source.indexOf('const syncCustomLayoutOrientation');
  const end = source.indexOf("modal?.querySelectorAll('[data-frame-layout-filter]')", start);
  assert.ok(start >= 0 && end > start);
  const orientation = { value: 'landscape' };
  const classes = new Map();
  const canvas = { classList: { toggle: (key, value) => classes.set(key, value) } };
  const stageClasses = new Map();
  const stage = { classList: { toggle: (key, value) => stageClasses.set(key, value) } };
  const makeCard = (value, layoutOrientation, checked = false) => {
    const input = { value, checked, closest: () => card };
    const card = { dataset: { layoutOrientation }, querySelector: key => key === 'input' ? input : canvas };
    return card;
  };
  const portrait = makeCard('portrait-fullscreen', 'portrait');
  const landscape = makeCard('fullscreen', 'landscape');
  const custom = makeCard('custom', 'landscape', true);
  const cards = [portrait, landscape, custom];
  const modal = {
    querySelectorAll: key => key === '[data-frame-layout-card]' ? cards : [],
    querySelector: key => {
      if (key === '[name="frameOrientation"]') return orientation;
      if (key === '[name="frameLayout"]:checked') return custom.querySelector('input');
      if (key === '[data-frame-custom-stage]') return stage;
      return custom.querySelector('input');
    }
  };
  const transitions = [];
  const context = {
    modal, customOrientation: 'landscape',
    rememberCustomDraft: () => transitions.push('remember'),
    restoreCustomDraft: (value) => { context.customOrientation = value; transitions.push(value); },
    renderCustomZones: () => {}
  };
  const filter = vm.runInNewContext(source.slice(start, end) + '\nshowLayoutFilter', context);
  filter('portrait', true);
  assert.equal(orientation.value, 'portrait');
  assert.equal(custom.hidden, false);
  assert.equal(landscape.hidden, true);
  assert.equal(classes.get('is-portrait'), true);
  assert.equal(stageClasses.get('is-portrait'), true);
  filter('landscape', true);
  assert.equal(orientation.value, 'landscape');
  assert.equal(classes.get('is-portrait'), false);
  assert.equal(stageClasses.get('is-portrait'), false);
  assert.deepEqual(transitions, ['remember', 'portrait', 'remember', 'landscape']);
});

test('portrait editor canvas keeps its aspect ratio at the final CSS cascade', () => {
  const css = fs.readFileSync('public/styles.css', 'utf8');
  assert.match(css, /\.frame-custom-stage-wrap \.frame-layout-canvas--large\.is-portrait\s*\{[^}]*aspect-ratio:\s*9\s*\/\s*16/);
});

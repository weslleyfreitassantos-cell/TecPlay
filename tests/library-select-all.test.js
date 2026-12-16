const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readAppSource } = require('./support/app-source');

test('a barra de mídia oferece seleção em lote sem associação à playlist', () => {
  const app = readAppSource();
  const bar = app.match(/bulkBar\.innerHTML = [^\n]+/)?.[0] || '';
  assert.match(bar, /media-bulk-select-all/);
  assert.match(bar, /media-bulk-folder/);
  assert.doesNotMatch(bar, /media-bulk-playlist/);
  assert.match(app, /action === 'media-bulk-select-all'[\s\S]*?closest\('\[data-media-library-asset\]'\)\?\.hidden/);
  assert.match(app, /data-action="library-associate" data-association-kind="asset"/);
  assert.match(app, /\['Selecionar todos', 'Select all', 'Seleccionar todos'\]/);
});

test('a barra considera os arquivos visíveis e mantém a contagem da seleção', () => {
  const app = readAppSource();
  const source = app.slice(app.indexOf('function syncMediaBulkBar('), app.indexOf('async function openBulkMediaPlaylistModal('));
  const render = vm.runInNewContext(source + '; syncMediaBulkBar', { translateText: value => value });
  const boxes = [false, true, false].map((hidden, i) => ({
    checked: i === 0,
    closest: selector => selector === '[data-media-library-asset]' ? { hidden } : { classList: { toggle() {} } }
  }));
  const count = {}, countGroup = {}, actions = {}, label = {}, select = { setAttribute(name, value) { this[name] = value; }, querySelector: () => label };
  const bar = { querySelector: s => ({ '.media-bulk-count': countGroup, '.media-bulk-actions': actions, '[data-action="media-bulk-select-all"]': select })[s] };
  const panel = {
    matches: () => true,
    querySelectorAll: () => boxes,
    querySelector: s => s === '[data-media-bulk-bar]' ? bar : count
  };
  render(panel);
  assert.equal(count.textContent, '1');
  assert.equal(select.disabled, false);
  assert.equal(bar.hidden, false);
  boxes[2].checked = true;
  render(panel);
  assert.equal(select.disabled, false);
  assert.equal(label.textContent, 'Desmarcar todos');
  assert.equal(count.textContent, '2');
  boxes.forEach(box => { box.checked = false; });
  render(panel);
  assert.equal(actions.hidden, true);
  assert.equal(bar.hidden, true);
});

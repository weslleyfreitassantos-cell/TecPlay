const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readAppSource } = require('./support/app-source');

test('Telas vazias não repetem o botão do cabeçalho', () => {
  const app = readAppSource();
  const table = app.slice(app.indexOf('function terminalTable('), app.indexOf('async function loadTerminals('));
  const render = vm.runInNewContext(table + '; terminalTable');
  for (const admin of [false, true]) {
    const html = render([], admin);
    assert.match(html, /Nenhuma tela cadastrada/);
    assert.doesNotMatch(html, /<button|activate-screen/);
  }
  const header = app.slice(app.indexOf('async function loadTerminals('), app.indexOf('function playlistDuration('));
  assert.match(header, /terminal-panel-add-screen[\s\S]*?data-action="activate-screen"/);
});

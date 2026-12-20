const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/03-biblioteca.js'), 'utf8');
const tableSource = source.slice(source.indexOf('function terminalTable('), source.indexOf('async function loadTerminals('));
const context = vm.createContext({
  state: { user: { role: 'SUPER_ADMIN' } },
  escapeHtml: String,
  translateText: String,
  terminalPreview: () => '<span>Prévia</span>',
  terminalConnectionState: () => '<span>OFF</span>',
  terminalPlaylistPicker: (terminal, options) => `<select data-terminal-inline-playlist>${options}</select><button class="terminal-playlist-trigger"></button>`,
  icon: () => ''
});
vm.runInContext(source.slice(source.indexOf('function terminalNameEditor('), source.indexOf("document.addEventListener('click'", source.indexOf('function terminalNameEditor('))), context);
vm.runInContext(tableSource, context);
test('nome editável e código da licença são exibidos juntos', () => {
  const html = context.terminalTable([{ id: 's1', organization_id: 'o1', name: 'Recepção', license_number: 'LIC-001' }], false, []);
  assert.match(html, /data-terminal-name-edit[^>]*>Recepção/);
  assert.match(html, /data-terminal-name-edit data-i18n-ignore/);
  assert.match(html, /data-terminal-name-form/);
  assert.match(html, /class="terminal-name-license">LIC-001/);
});
test('tabela não oferece seleção em lote e mantém o seletor individual', () => {
  const html = context.terminalTable([{ id: 'screen-1', name: 'Recepção', playlist_id: 'p1' }], false, [{ id: 'p1', name: 'Teste' }]);
  assert.doesNotMatch(html, /data-terminal-bulk|terminal-select-col|type="checkbox"/);
  assert.match(html, /data-terminal-inline-playlist/);
  assert.match(html, /terminal-playlist-trigger/);
  assert.match(html, /class="btn btn-ghost icon-btn"[^>]*aria-label="Ferramentas remotas"[^>]*data-action="terminal-remote-tools"/);
  assert.match(html, /value="p1" selected/);
  assert.match(html, /<th>Prévia<\/th>/);
});
test('tabela administrativa mantém as ações disponíveis sem seleção em lote', () => {
  const html = context.terminalTable([{ id: 'screen-1', name: 'Recepção' }], true, []);
  assert.doesNotMatch(html, /data-terminal-bulk|terminal-select-col|type="checkbox"/);
  assert.doesNotMatch(html, /data-action="terminal-playlist"/);
  assert.match(html, /data-terminal-inline-playlist/);
});
test('administrador usa o seletor individual com playlists da empresa da tela', () => {
  const html = context.terminalTable([{ id: 's1', organization_id: 'org-a', playlist_id: 'p1' }], true, [
    { id: 'p1', name: 'A', organization_id: 'org-a' },
    { id: 'p2', name: 'B', organization_id: 'org-b' }
  ]);
  assert.match(html, /data-terminal-inline-playlist/);
  assert.match(html, /value="p1" selected/);
  assert.doesNotMatch(html, /value="p2"/);
});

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
  currentLanguage: () => 'pt',
  terminalPreview: () => '<span>Prévia</span>',
  terminalConnectionState: () => '<span>OFF</span>',
  terminalPlaylistPicker: (terminal, options) => `<select data-terminal-inline-playlist>${options}</select><button class="terminal-playlist-trigger"></button>`,
  icon: () => ''
});
vm.runInContext(source.slice(source.indexOf('function terminalNameEditor('), source.indexOf("document.addEventListener('click'", source.indexOf('function terminalNameEditor('))), context);
vm.runInContext(tableSource, context);
test('nome editável sem exposição do código da licença', () => {
  const html = context.terminalTable([{ id: 's1', organization_id: 'o1', name: 'Recepção', license_number: 'LIC-001' }], false, []);
  assert.match(html, /data-terminal-name-edit[^>]*>Recepção/);
  assert.match(html, /data-terminal-name-edit data-i18n-ignore/);
  assert.match(html, /data-terminal-name-form/);
  assert.doesNotMatch(html, /terminal-name-actions|data-terminal-name-cancel/);
  assert.doesNotMatch(html, /LIC-001|terminal-name-license/);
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

test('exibe a última comunicação antes do aparelho e informa ausência de registro', () => {
  const html = context.terminalTable([{ id: 's1', name: 'Recepção', manufacturer: 'Lenovo', last_seen_at: '2026-12-20T12:30:00Z' }], false);
  assert.match(html, /Última comunicação/);
  assert.match(html, /datetime="2026-12-20T12:30:00.000Z"/);
  assert.ok(html.indexOf('Última comunicação') < html.indexOf('Lenovo'));
  assert.match(context.terminalTable([{ id: 's2', name: 'Sala' }], false), /Sem comunicação registrada/);
});

test('exibe a versão informada pelo aparelho sem inventar versões ausentes', () => {
  const html = context.terminalTable([{ id: 's1', name: 'Sala', app_version: '1.0.14' }], false);
  assert.match(html, /terminal-app-version[^>]*>Versão: 1\.0\.14/);
  assert.ok(html.indexOf('data-label="Tela"') < html.indexOf('terminal-app-version'));
  assert.ok(html.indexOf('terminal-app-version') < html.indexOf('data-label="Aparelho"'));
  assert.doesNotMatch(context.terminalTable([{ id: 's2', name: 'Sala' }], false), /terminal-app-version/);
});

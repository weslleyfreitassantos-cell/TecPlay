const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readAppSource } = require('./support/app-source');
const { attachTerminalFramePreviews } = require('../src/shared/terminals');
const { normalizeFrameConfig } = require('../src/frame-layouts');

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

test('miniatura da tela usa apenas captura real e não repete o nome da playlist', () => {
  const app = readAppSource();
  const source = app.slice(app.indexOf('function terminalCaptureUrl('), app.indexOf('function terminalConnectionState('));
  const render = vm.runInNewContext(source + '; terminalPreview', {
    state: { user: { role: 'ADMIN', organizationId: 'org-1' } },
    escapeHtml: (value) => String(value ?? ''),
    translateText: (value) => value,
    tabUrl: (value) => value,
    icon: (name) => `<i>${name}</i>`
  });
  const terminal = { id: 'terminal-1', playlist_name: 'Playlist MCP', preview_layout: { zones: [] } };
  assert.match(render(terminal), /data-terminal-live-url="\/api\/studio\/terminals\/terminal-1\/live"/);
  const html = render({ ...terminal, capture_at: '2026-12-24T12:00:00Z' });
  assert.ok(html.includes('/api/studio/terminals/terminal-1/capture'));
  assert.match(html, /terminal-preview-media/);
  assert.doesNotMatch(html, /Playlist MCP|terminal-preview-mini-stage/);
});

test('telas recebem preview de layouts prontos normalizados com barra', async () => {
  const config = { layoutKey: 'main-side-footer', footer: { enabled: true, widgets: ['logo'] } };
  const db = {
    all(sql, _params, callback) {
      if (sql.includes('FROM playlist_techplay_module_resources')) {
        callback(null, [{ playlist_id: 'playlist-1', config_json: JSON.stringify(config) }]);
      } else {
        callback(null, [{ playlist_id: 'playlist-1', zone_id: 'main', asset_id: 'media-1', media_type: 'IMAGE', name: 'Natal' }]);
      }
    }
  };
  const terminals = [{ id: 'terminal-1', playlist_id: 'playlist-1' }];
  await attachTerminalFramePreviews(db, terminals, normalizeFrameConfig);
  assert.ok(terminals[0].preview_layout);
  assert.ok(terminals[0].preview_layout.zones.some((zone) => zone.id === 'footer'));
  assert.equal(terminals[0].preview_layout.zone_media.main.asset_id, 'media-1');
});

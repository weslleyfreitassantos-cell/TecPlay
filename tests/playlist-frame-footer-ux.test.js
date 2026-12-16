const { readAppSource } = require('./support/app-source');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { createApp } = require('../src/server');

const app = readAppSource();
const styles = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');

test('Nova playlist oferece modo de reprodução, descrição opcional e formato inicial com rodapé opcional', () => {
  const block = app.slice(app.indexOf("} else if (action === 'playlist-new') {"), app.indexOf("} else if (action === 'playlist-edit') {"));
  assert.match(block, /name="description"/);
  assert.match(block, /name="playbackMode"/);
  assert.match(block, /value="LOOP"/);
  assert.match(block, /value="RANDOM"/);
  assert.match(block, /name="starterLayout"/);
  assert.match(block, /data-playlist-starter-grid/);
  assert.match(block, /data-playlist-starter-footer-wrap/);
  assert.match(block, /name="starterFooterEnabled"/);
  assert.match(block, /\/techplay\/modules\/frame\/resources/);
  assert.match(block, /attach-to-playlist/);
  assert.match(styles, /\.playlist-starter-grid/);
  assert.match(styles, /\.playlist-mode-segmented/);
});

test('estado vazio de playlists mantém a orientação e usa somente o botão do cabeçalho', () => {
  const start = app.indexOf('function playlistTable(');
  const end = app.indexOf('\n', start);
  const emptyState = app.slice(start, end);
  assert.match(emptyState, /Nenhuma playlist criada ainda\./);
  assert.match(emptyState, /Crie uma playlist para começar a programar as telas\./);
  assert.doesNotMatch(emptyState, /data-action="playlist-new"|empty-action/);
  assert.match(app, /class="btn btn-primary playlist-editor-header-action" data-action="playlist-new"/);
});

test('Diagramação unificada traz palco sempre visível, 8 alças, guias, encaixe sem sobrepor e rodapé integrado', () => {
  // Abas trocam modelos prontos e rodapé; o palco (frame-custom-editor) nunca é escondido por elas.
  const tabsCode = app.slice(app.indexOf('function syncFrameEditorTabs('), app.indexOf('\n}\n', app.indexOf('function syncFrameEditorTabs(')));
  assert.match(tabsCode, /data-frame-tab="layout"/);
  assert.doesNotMatch(tabsCode.slice(tabsCode.indexOf('const layoutParts'), tabsCode.indexOf('let tabs')), /frame-custom-editor/);
  assert.doesNotMatch(app, /class="frame-layout-detail"/);
  assert.doesNotMatch(app, /frame-customize-button/);
  assert.match(app, /data-frame-custom-editor>/);
  assert.match(app, /data-frame-layout-filter="all"/);
  assert.match(app, /data-frame-layout-filter="footer"/);
  assert.match(app, /data-frame-layout-filter="landscape"/);
  assert.match(app, /data-frame-layout-filter="portrait"/);
  assert.match(app, /data-action="frame-zones-tidy"/);
  assert.match(app, /data-snap-guide-x/);
  assert.match(app, /data-snap-guide-y/);
  assert.match(app, /data-frame-stage-hud/);
  assert.match(app, /data-resize-dir=/);
  assert.match(app, /Personalização do rodapé/);
  assert.match(app, /frame-toggle-switch/);
  assert.match(app, /syncZoneHighlight/);
  assert.match(app, /is-footer-preview/);
  assert.match(styles, /\.frame-editor-top-row/);
  assert.match(styles, /\.frame-zone-handle--se/);
  assert.match(styles, /\.frame-snap-guide--x/);
  assert.match(styles, /\.frame-toggle-switch/);
  assert.match(styles, /\.frame-custom-zone\.is-active/);
  assert.match(styles, /\.frame-custom-stage \.frame-layout-canvas-zone\.is-active/);
});

test('Rodapé interativo oferece prévia na TV, presets de cor e altura, campos contextuais, contraste e setas', () => {
  assert.match(app, /frame-footer-preview--tv/);
  assert.match(app, /data-footer-color-preset=/);
  assert.match(app, /data-footer-height-preset=/);
  assert.match(app, /data-footer-option-for="logo"/);
  assert.match(app, /data-footer-option-for="weather"/);
  assert.match(app, /data-footer-option-for="clock"/);
  assert.match(app, /data-footer-option-for="quotes"/);
  assert.match(app, /data-frame-footer-contrast-warning/);
  assert.match(app, /data-footer-move="left"/);
  assert.match(app, /data-footer-move="right"/);
  assert.match(styles, /\.frame-footer-color-presets/);
  assert.match(styles, /\.frame-footer-height-preset/);
  assert.match(styles, /\.frame-footer-contrast-warning/);
});

test('API cria playlist com descrição e modo RANDOM e associa diagramação com rodapé interativo', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const jar = {};
  const api = async (url, options = {}) => {
    const response = await fetch(base + url, { ...options, headers: { 'Content-Type': 'application/json', ...(jar.cookie ? { Cookie: jar.cookie } : {}), ...(options.headers || {}) } });
    const cookie = response.headers.get('set-cookie'); if (cookie) jar.cookie = cookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  try {
    const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    assert.equal(login.status, 200);

    const createdPlaylist = await api('/api/org/playlists', {
      method: 'POST',
      body: JSON.stringify({ name: 'Recepção Principal', description: 'Campanhas de boas-vindas', playbackMode: 'RANDOM' })
    });
    assert.equal(createdPlaylist.status, 200);
    assert.equal(createdPlaylist.body.playlist.description, 'Campanhas de boas-vindas');
    assert.equal(createdPlaylist.body.playlist.playback_mode, 'RANDOM');

    const createdFrame = await api('/api/org/techplay/modules/frame/resources', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Recepção Principal · Tela + rodapé',
        resourceType: 'layout',
        config: {
          layoutKey: 'footer',
          layoutLabel: 'Tela + rodapé',
          orientation: 'landscape',
          footer: {
            enabled: true,
            templateKey: 'market-ticker',
            backgroundColor: '#0F172A',
            textColor: '#FFFFFF',
            accentColor: '#2B6FD6',
            logoAssetId: null,
            weatherResourceId: null,
            timezone: 'America/Sao_Paulo',
            widgets: ['clock', 'quotes'],
            currencyPairs: ['USD/BRL', 'EUR/BRL']
          }
        }
      })
    });
    assert.equal(createdFrame.status, 200);

    const attached = await api(`/api/org/techplay/modules/frame/resources/${encodeURIComponent(createdFrame.body.resource.id)}/attach-to-playlist`, {
      method: 'POST',
      body: JSON.stringify({ playlistId: createdPlaylist.body.playlist.id })
    });
    assert.equal(attached.status, 200);

    const detail = await api(`/api/org/playlists/${encodeURIComponent(createdPlaylist.body.playlist.id)}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.playlist.frame.resource_id, createdFrame.body.resource.id);
    assert.equal(detail.body.playlist.frame.config.footer.enabled, true);
  } finally {
    await new Promise((resolve) => server.close(async () => { await runtime.close(); resolve(); }));
  }
});

test('savePlaylistSequenceConfig preserva o rodapé ativo e a zona footer ao alterar blocos', () => {
  const start = app.indexOf('async function savePlaylistSequenceConfig(');
  const end = app.indexOf('async function addPlaylistSequenceBlock(', start);
  const fnSource = app.slice(start, end);
  assert.doesNotMatch(fnSource, /enabled:\s*false/);
  assert.match(fnSource, /footerEnabled/);
  assert.match(fnSource, /existingFooterZone/);
});

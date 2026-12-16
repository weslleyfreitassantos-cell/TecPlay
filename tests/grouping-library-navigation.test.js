const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readAppSource } = require('./support/app-source');

test('orientações de arrastar ficam restritas ao editor da playlist', () => {
  const app = readAppSource();
  assert.ok(app.includes("${state.view === 'contents' ? '' : '<small>Crie pastas de mídia e arraste-as para um bloco da playlist.</small>'}"));
  assert.ok(app.includes("${state.view === 'contents' ? '' : '<small class=\"playlist-grouping-drop-hint\">Arraste um agrupamento para os itens da playlist ou use o botão +.</small>'}"));
});

test('agrupamento da biblioteca carrega mídias e grupos sem abrir playlists', async () => {
  const app = readAppSource();
  assert.match(app, /state\.contentSection === 'grouping' \? await loadContentGroupings\(\)/);
  const start = app.indexOf('async function loadContentGroupings()');
  const end = app.indexOf("document.getElementById('content').addEventListener('change'", start);
  assert.ok(start >= 0 && end > start);
  const state = { user: { role: 'SUPER_ADMIN' } };
  const paths = [];
  const load = new Function('state', 'libraryOrganizationContext', 'playlistBase', 'requestCached', 'escapeHtml', 'translateText', 'playlistGroupingLibraryMarkup',
    app.slice(start, end) + '\nreturn loadContentGroupings;')(state,
    async () => ({ orgId: 'all', customers: [{ id: 'one', name: 'Empresa' }] }),
    (id) => '/org/' + id,
    async (path) => { paths.push(path); return path.includes('groupings') ? { groupings: [{ id: 'g' }] } : { assets: [{ id: 'a' }] }; },
    String, String, () => '<button>Novo agrupamento</button>');
  const html = await load();
  assert.match(html, /Novo agrupamento/);
  assert.equal(state.groupingOrganizationId, 'customer-one');
  assert.equal(state.playlistGroupings[0].id, 'g');
  assert.deepEqual(paths, ['/org/customer-one/playlist-groupings', '/org/customer-one/media?includeFolders=1']);
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readAppSource } = require('./support/app-source');

test('associação em lote envia cada arquivo a cada playlist sem alterar associações existentes', async () => {
  const app = readAppSource();
  const source = app.slice(app.indexOf('async function openBulkMediaPlaylistModal('), app.indexOf('function openPlaylistTvPreviewModal('));
  const calls = [];
  let submit;
  const context = {
    Set, Number, String, JSON, encodeURIComponent,
    mediaOrganizationBase: () => '/org',
    translateText: text => text, escapeHtml: text => text,
    toast() {}, syncMediaBulkBar() {},
    document: { getElementById: () => null, querySelectorAll: () => [] },
    openModal: (_title, _body, _label, callback) => { submit = callback; },
    request: async (url, options) => {
      if (!options) return { playlists: [{ id: 'p1' }, { id: 'p2' }] };
      calls.push({ url, body: JSON.parse(options.body) });
      return { alreadyAttached: calls.length === 1 };
    }
  };
  const open = vm.runInNewContext(source + '; openBulkMediaPlaylistModal', context);
  await open([{ id: 'a', organizationId: 'org' }, { id: 'b', organizationId: 'org' }]);
  assert.equal(await submit({ getAll: () => [], get: () => '10' }), false);
  await submit({ getAll: () => ['0', '1'], get: key => key === 'durationSeconds' ? '10' : 'secondary' });
  assert.equal(calls.length, 4);
  assert.deepEqual(calls.map(call => call.body.playlistId), ['p1', 'p1', 'p2', 'p2']);
  assert.ok(calls.every(call => call.body.preserveExisting && call.body.zoneId === 'main'));
  calls.length = 0;
  await submit({ getAll: () => ['1'], get: key => key === 'durationSeconds' ? '10' : 'secondary' });
  assert.ok(calls.every(call => call.body.zoneId === 'secondary'));
});

test('barra oferece associação apenas junto às ações de seleção', () => {
  const app = readAppSource();
  const bar = app.match(/bulkBar\.innerHTML = [^\n]+/)?.[0] || '';
  assert.match(bar, /media-bulk-playlist/);
  assert.match(bar, /media-bulk-folder/);
  assert.match(bar, /media-bulk-delete/);
  assert.match(app, /bar.hidden = selectedCount === 0/);
});
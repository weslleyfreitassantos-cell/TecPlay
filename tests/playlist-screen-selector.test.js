const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('associa telas selecionadas e preserva as demais no escopo da empresa', async () => {
  const calls = [];
  let submit;
  const context = vm.createContext({
    state: { user: { role: 'SUPER_ADMIN' } },
    document: { getElementById: () => ({ addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] }) },
    escapeHtml: String, translateText: String, toast() {},
    openModal: (_title, _body, _label, callback) => { submit = callback; },
    request: async (url, options) => {
      calls.push([url, options]);
      if (!options?.method) return { terminals: [
        { id: 'a', name: 'A', playlist_id: 'p' },
        { id: 'b', name: 'B', playlist_id: 'other' },
        { id: 'c', name: 'C' }
      ] };
    }
  });
  const source = fs.readFileSync(path.join(__dirname, '../public/js/12-playlist-telas.js'), 'utf8');
  vm.runInContext(source, context);
  await context.openPlaylistScreenSelector({ dataset: { id: 'p', orgId: 'org', name: 'Playlist' } });
  await submit({ getAll: () => ['b'] });
  assert.equal(calls[0][0], '/api/organizations/org/terminals');
  assert.equal(calls.length, 3);
  assert.equal(calls[1][0], '/api/organizations/org/terminals/a/playlist');
  assert.deepEqual(JSON.parse(calls[1][1].body), { playlistId: null });
  assert.equal(calls[2][0], '/api/organizations/org/terminals/b/playlist');
  assert.deepEqual(JSON.parse(calls[2][1].body), { playlistId: 'p' });
});

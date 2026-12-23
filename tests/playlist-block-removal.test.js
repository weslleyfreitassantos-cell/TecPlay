const test = require('node:test');
const assert = require('node:assert/strict');
const create = require('../src/features/diagramacao-e-rodape');
const { normalizeFrameConfig, gridFrameZones } = require('../src/frame-layouts');

function fixture() {
  const writes = [];
  const config = { layoutKey: 'custom', zones: [
    { id: 'main', label: 'Principal', x: 0, y: 0, width: 50, height: 100 },
    { id: 'block-1', label: 'Bloco 2', x: 50, y: 0, width: 50, height: 100 }
  ] };
  const ctx = {
    db: {}, normalizeFrameConfig, gridFrameZones,
    parseModuleConfig: JSON.parse,
    get: async (_, sql, args) => {
      assert.deepEqual(args, ['playlist', 'org', 'org']);
      return { id: 'frame', link_id: 'link', config_json: JSON.stringify(config) };
    },
    run: async (_, sql, args) => { writes.push({ sql, args }); },
    withTransaction: async (_, fn) => fn(), id: () => 'new-frame', nowIso: () => 'now',
    audit: async () => {}, ok: (_, result) => result,
    fail: (_, status, code) => ({ status, code })
  };
  return { api: create(ctx), writes };
}

test('excluir bloco preserva mídias e cria uma diagramação própria da playlist', async () => {
  const { api, writes } = fixture();
  const result = await api.removeSpatialBlock({ params: { playlistId: 'playlist', zoneId: 'block-1' }, session: { user: {} } }, {}, 'org');
  assert.deepEqual(result, { resourceId: 'new-frame', movedTo: 'main' });
  const config = JSON.parse(writes[0].args[1]);
  assert.deepEqual(config.zones.map(z => z.id), ['main']);
  assert.ok(writes.some(w => w.sql.includes('UPDATE playlist_items') && w.args[0] === 'main'));
  assert.ok(writes.some(w => w.sql.includes('UPDATE playlist_techplay_module_resources') && w.args[0] === 'main'));
});

test('bloco inexistente não altera a playlist', async () => {
  const { api, writes } = fixture();
  const result = await api.removeSpatialBlock({ params: { playlistId: 'playlist', zoneId: 'missing' } }, {}, 'org');
  assert.equal(result.status, 400);
  assert.equal(writes.length, 0);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const sqlite3 = require('sqlite3');
const create = require('../src/features/playlists');

test('esvaziar remove mídias, pastas e módulos, preservando a diagramação e outras playlists', async () => {
  const db = new sqlite3.Database(':memory:');
  const exec = sql => new Promise((resolve, reject) => db.exec(sql, e => e ? reject(e) : resolve()));
  const get = (_, sql, args) => new Promise((resolve, reject) => db.get(sql, args, (e, row) => e ? reject(e) : resolve(row)));
  const run = (_, sql, args) => new Promise((resolve, reject) => db.run(sql, args, e => e ? reject(e) : resolve()));
  try {
    await exec(`
      CREATE TABLE playlists(id,organization_id,version,updated_at);
      CREATE TABLE playlist_items(id,playlist_id);
      CREATE TABLE playlist_music_resource_items(playlist_id);
      CREATE TABLE playlist_google_drive_instances(playlist_id,organization_id);
      CREATE TABLE playlist_google_drive_sources(playlist_id,organization_id);
      CREATE TABLE techplay_module_resources(id,organization_id,module_key);
      CREATE TABLE playlist_techplay_module_resources(playlist_id,organization_id,resource_id);
      INSERT INTO playlists VALUES ('p','o',1,''),('other','o',1,'');
      INSERT INTO playlist_items VALUES ('i','p'),('j','other');
      INSERT INTO playlist_music_resource_items VALUES ('p');
      INSERT INTO playlist_google_drive_instances VALUES ('p','o');
      INSERT INTO playlist_google_drive_sources VALUES ('p','o');
      INSERT INTO techplay_module_resources VALUES ('f','o','frame'),('n','o','news');
      INSERT INTO playlist_techplay_module_resources VALUES ('p','o','f'),('p','o','n'),('other','o','n');
    `);
    const api = create({ db, get, run, withTransaction: async (_, fn) => fn(), nowIso: () => 'now',
      audit: async () => {}, ok: (_, value) => value, fail: (_, status) => ({ status }) });
    const req = { session: { user: {} } };
    assert.equal((await api.clearPlaylistContents(req, {}, 'o', 'p')).cleared, true);
    assert.equal((await get(db, 'SELECT COUNT(*) n FROM playlist_items WHERE playlist_id=?', ['p'])).n, 0);
    assert.equal((await get(db, 'SELECT COUNT(*) n FROM playlist_techplay_module_resources WHERE playlist_id=?', ['p'])).n, 1);
    assert.equal((await get(db, 'SELECT resource_id FROM playlist_techplay_module_resources WHERE playlist_id=?', ['p'])).resource_id, 'f');
    assert.equal((await get(db, 'SELECT COUNT(*) n FROM playlist_items WHERE playlist_id=?', ['other'])).n, 1);
    assert.equal((await api.clearPlaylistContents(req, {}, 'wrong', 'p')).status, 404);
  } finally { await new Promise(resolve => db.close(resolve)); }
});

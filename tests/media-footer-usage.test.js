const test = require('node:test');
const assert = require('node:assert/strict');
const sqlite3 = require('sqlite3');
const create = require('../src/features/midias');

test('biblioteca conta playlists distintas que usam a mídia diretamente ou no rodapé', async () => {
  const db = new sqlite3.Database(':memory:');
  const exec = sql => new Promise((resolve, reject) => db.exec(sql, e => e ? reject(e) : resolve()));
  const all = (_, sql, args) => new Promise((resolve, reject) => db.all(sql, args, (e, rows) => e ? reject(e) : resolve(rows)));
  try {
    await exec(`
      CREATE TABLE organizations(id,name);
      CREATE TABLE media_assets(id,organization_id,folder_id,media_type,created_at);
      CREATE TABLE media_folders(id,name);
      CREATE TABLE playlists(id,organization_id,name);
      CREATE TABLE playlist_items(media_asset_id,playlist_id);
      CREATE TABLE news_items(rendered_asset_id);
      CREATE TABLE techplay_module_resources(id,organization_id,module_key,status,config_json);
      CREATE TABLE playlist_techplay_module_resources(playlist_id,organization_id,resource_id);
      INSERT INTO organizations VALUES ('o','Empresa');
      INSERT INTO media_assets VALUES ('logo','o',NULL,'IMAGE','2026'),('unused','o',NULL,'IMAGE','2026');
      INSERT INTO playlists VALUES ('p1','o','Primeira'),('p2','o','Segunda');
      INSERT INTO playlist_items VALUES ('logo','p1');
      INSERT INTO techplay_module_resources VALUES ('f','o','frame','ACTIVE','{"footer":{"enabled":true,"logoAssetId":"logo","widgets":["logo"]}}');
      INSERT INTO playlist_techplay_module_resources VALUES ('p1','o','f'),('p2','o','f');
    `);
    const assets = await create({ db, all }).mediaRows('o');
    const logo = assets.find(a => a.id === 'logo');
    assert.equal(logo.playlist_count, 2);
    assert.deepEqual(logo.playlist_names.split(',').sort(), ['Primeira','Segunda']);
    assert.equal(logo.footer_playlist_count, 2);
    assert.equal(logo.playlist_references, 2);
    assert.equal(assets.find(a => a.id === 'unused').playlist_count, 0);
  } finally { await new Promise(resolve => db.close(resolve)); }
});

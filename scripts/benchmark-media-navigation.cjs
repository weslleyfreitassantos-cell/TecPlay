// Compara a consulta da biblioteca com a revisão indicada, usando apenas SQLite em memória.
// node scripts/benchmark-media-navigation.cjs [revisão-base]
const sqlite3 = require('sqlite3');
const { execFileSync } = require('node:child_process');
const Module = require('node:module');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const db = new sqlite3.Database(':memory:');
const exec = sql => new Promise((resolve, reject) => db.exec(sql, err => err ? reject(err) : resolve()));
const all = (_, sql, params) => new Promise((resolve, reject) => db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows)));
const base = new Module(path.resolve('src/features/midias-baseline.cjs'), module);
base.filename = base.id;
base.paths = module.paths;
base._compile(execFileSync('git', ['show', (process.argv[2] || 'origin/main') + ':src/features/midias.js'], { encoding: 'utf8' }), base.filename);
const current = require('../src/features/midias');
async function measure(label, factory) {
  const feature = factory({ db, all });
  const samples = [];
  let rows;
  for (let i = 0; i < 3; i++) {
    const start = performance.now();
    rows = await feature.mediaRows('org1', null, true);
    samples.push(Math.round(performance.now() - start));
  }
  const start = performance.now();
  await Promise.all(Array.from({ length: 20 }, () => feature.mediaRows('org1', null, true)));
  console.log(JSON.stringify({ label, rows: rows.length, singleMs: samples, requests20Ms: Math.round(performance.now() - start) }));
  return rows.map(r => [r.id, r.playlist_count, r.footer_playlist_count, (r.playlist_names || '').split(',').sort().join(',')].join('|')).sort();
}
(async () => {
  await exec(`
    CREATE TABLE organizations(id TEXT PRIMARY KEY,name TEXT);
    CREATE TABLE media_assets(id TEXT PRIMARY KEY,organization_id TEXT,folder_id TEXT,media_type TEXT,created_at TEXT);
    CREATE TABLE media_folders(id TEXT PRIMARY KEY,name TEXT);
    CREATE TABLE playlists(id TEXT PRIMARY KEY,organization_id TEXT,name TEXT);
    CREATE TABLE playlist_items(media_asset_id TEXT,playlist_id TEXT);
    CREATE INDEX item_asset ON playlist_items(media_asset_id);
    CREATE INDEX item_playlist ON playlist_items(playlist_id);
    CREATE TABLE news_items(rendered_asset_id TEXT);
    CREATE TABLE techplay_module_resources(id TEXT,organization_id TEXT,module_key TEXT,status TEXT,config_json TEXT);
    CREATE TABLE playlist_techplay_module_resources(playlist_id TEXT,organization_id TEXT,resource_id TEXT);
    INSERT INTO organizations VALUES ('org1','Empresa');
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<1500)
      INSERT INTO media_assets SELECT 'a'||i,'org1',NULL,'IMAGE','2026' FROM n;
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<40)
      INSERT INTO playlists SELECT 'p'||i,'org1','Playlist '||i FROM n;
    INSERT INTO playlist_items SELECT ma.id,p.id FROM media_assets ma CROSS JOIN playlists p WHERE (CAST(substr(ma.id,2) AS INTEGER)+CAST(substr(p.id,2) AS INTEGER))%8=0;
  `);
  const before = await measure('base', base.exports);
  const after = await measure('local', current);
  if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error('Resultados divergentes');
})().catch(err => { console.error(err); process.exitCode = 1; }).finally(() => db.close());

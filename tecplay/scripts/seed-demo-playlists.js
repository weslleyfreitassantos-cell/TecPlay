require('dotenv').config({ path: process.env.DOTENV_CONFIG_PATH || '.env.local' });

const crypto = require('node:crypto');
const { all, get, nowIso, openDatabase, run, withTransaction } = require('../src/db');

const DEMO_PLAYLISTS = [
  { name: 'Campanhas da Semana', description: 'Peças promocionais para a área principal do template.', playbackMode: 'LOOP' },
  { name: 'Informativos Institucionais', description: 'Conteúdo institucional para comunicação contínua.', playbackMode: 'RANDOM' },
  { name: 'Ofertas e Produtos', description: 'Vitrine de produtos e ofertas para áreas de destaque.', playbackMode: 'LOOP' },
  { name: 'Rodapé · Notícias e Avisos', description: 'Faixa inferior com avisos, chamadas e informações rápidas.', playbackMode: 'LOOP' },
];

async function main() {
  const db = await openDatabase(process.env.DATABASE_PATH || './data/techplay.db');
  try {
    const organization = await get(db, "SELECT id FROM organizations WHERE name='Coca-Cola' AND status='ACTIVE' LIMIT 1");
    if (!organization) throw new Error('Organização Coca-Cola não encontrada. Execute o seed principal primeiro.');
    const creator = await get(db, "SELECT id FROM users WHERE email='admin@cocacola.local' LIMIT 1");
    const assets = await all(db, 'SELECT id FROM media_assets WHERE organization_id=? ORDER BY created_at, id LIMIT 2', [organization.id]);
    const stamp = nowIso();

    await withTransaction(db, async () => {
      for (const [index, definition] of DEMO_PLAYLISTS.entries()) {
        let playlist = await get(db, 'SELECT id FROM playlists WHERE organization_id=? AND name=? LIMIT 1', [organization.id, definition.name]);
        if (!playlist) {
          playlist = { id: crypto.randomUUID() };
          await run(db, `INSERT INTO playlists
            (id, organization_id, name, description, playback_mode, status, version, created_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 'ACTIVE', 1, ?, ?, ?)`, [playlist.id, organization.id, definition.name, definition.description, definition.playbackMode, creator?.id || null, stamp, stamp]);
        }

        const itemCount = await get(db, 'SELECT COUNT(*) AS count FROM playlist_items WHERE playlist_id=?', [playlist.id]);
        if (Number(itemCount?.count || 0) === 0 && assets.length) {
          const selectedAssets = assets.filter((_, assetIndex) => assetIndex % DEMO_PLAYLISTS.length === index % 2 || index === 0);
          for (const [sortOrder, asset] of selectedAssets.entries()) {
            await run(db, `INSERT INTO playlist_items
              (id, playlist_id, media_asset_id, sort_order, duration_seconds, muted, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, 0, ?, ?)`, [crypto.randomUUID(), playlist.id, asset.id, sortOrder, 10, stamp, stamp]);
          }
        }
      }
    });

    const playlists = await all(db, 'SELECT id, name, playback_mode FROM playlists WHERE organization_id=? AND name IN (?,?,?,?) ORDER BY name', [organization.id, ...DEMO_PLAYLISTS.map((item) => item.name)]);
    console.log(`[TechPlay][Demo] ${playlists.length} playlists prontas para ${organization.id}.`);
    playlists.forEach((playlist) => console.log(`- ${playlist.name} (${playlist.playback_mode})`));
  } finally {
    db.close();
  }
}

if (require.main === module) main().catch((error) => { console.error(error); process.exitCode = 1; });

module.exports = { DEMO_PLAYLISTS };

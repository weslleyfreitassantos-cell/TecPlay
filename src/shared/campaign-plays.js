// O que conta como exibição de uma campanha. Fonte única para comprovante, portal, contratos, BI e relatórios:
//  1. exibições que o player marcou com a campanha;
//  2. sem marca, na playlist (e telas) da campanha: as mídias aprovadas dela;
//  3. sem marca, em campanha publicada como playlist dedicada: a playlist toda, menos mídia de outro anunciante.
// Uma playlist apenas vinculada não basta: ela pode ter conteúdo de outros clientes.
const { get, all } = require('../db');

function idList(raw) {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch (_) { return []; }
}

// `where` usa o apelido `pe` para playback_events; quem chama acrescenta empresa e período.
async function campaignPlaysScope(db, campaign) {
  const direct = { where: 'pe.campaign_id=?', params: [campaign.id], matches: (event) => event.campaign_id === campaign.id };
  if (!campaign.playlist_id) return direct;
  const published = Boolean(await get(db, "SELECT 1 AS found FROM ad_campaign_history WHERE campaign_id=? AND action='CAMPAIGN_PUBLISHED' LIMIT 1", [campaign.id]));
  const media = published
    ? await all(db, `SELECT DISTINCT m.media_asset_id FROM ad_campaign_materials m JOIN ad_campaigns other ON other.id=m.campaign_id
        WHERE m.organization_id=? AND m.media_asset_id IS NOT NULL AND other.id<>? AND COALESCE(other.advertiser_profile_id,'')<>COALESCE(?,'')`,
    [campaign.organization_id, campaign.id, campaign.advertiser_profile_id || null])
    : await all(db, "SELECT DISTINCT media_asset_id FROM ad_campaign_materials WHERE campaign_id=? AND status='APPROVED' AND media_asset_id IS NOT NULL", [campaign.id]);
  const mediaIds = new Set(media.map((row) => row.media_asset_id));
  if (!published && !mediaIds.size) return direct;
  const terminalIds = idList(campaign.terminal_ids_json);
  const marks = (values) => values.map(() => '?').join(',');
  const clauses = ['pe.campaign_id IS NULL', 'pe.playlist_id=?'];
  const params = [campaign.id, campaign.playlist_id];
  if (terminalIds.length) { clauses.push(`pe.terminal_id IN (${marks(terminalIds)})`); params.push(...terminalIds); }
  if (mediaIds.size) { clauses.push(`pe.media_asset_id ${published ? 'NOT IN' : 'IN'} (${marks([...mediaIds])})`); params.push(...mediaIds); }
  return {
    where: `(pe.campaign_id=? OR (${clauses.join(' AND ')}))`,
    params,
    matches: (event) => event.campaign_id === campaign.id || (!event.campaign_id && event.playlist_id === campaign.playlist_id
      && (!terminalIds.length || terminalIds.includes(event.terminal_id)) && mediaIds.has(event.media_asset_id) !== published)
  };
}

module.exports = { campaignPlaysScope };

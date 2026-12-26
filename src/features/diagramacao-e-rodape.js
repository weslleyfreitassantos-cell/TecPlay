// Diagramação, áreas da tela e rodapé interativo.
// Funções que antes ficavam dentro de createApp. ctx dá acesso às demais variáveis e funções de createApp.
module.exports = function create(ctx) {
  async function playlistTargetZoneId(orgId, playlistId, requestedZoneId = '') {
    const frame = await ctx.get(ctx.db, `SELECT r.config_json FROM playlist_techplay_module_resources pmr JOIN techplay_module_resources r ON r.id=pmr.resource_id WHERE pmr.playlist_id=? AND pmr.organization_id=? AND r.module_key='frame' AND r.status='ACTIVE' LIMIT 1`, [playlistId, orgId]);
    let zones = [];
    if (frame) { try { zones = JSON.parse(frame.config_json || '{}').zones || []; } catch (_) {} }
    const playable = Array.isArray(zones) ? zones.filter((zone) => zone?.id && String(zone.id).toLowerCase() !== 'footer') : [];
    const requested = ctx.clean(requestedZoneId, 100);
    if (!playable.length) return 'main';
    return playable.some((zone) => zone.id === requested) ? requested : playable[0].id;
  }

  function parseZoneFit(json) {
    try { return Object.fromEntries(Object.entries(JSON.parse(json || '{}')).filter(([, fit]) => ctx.ZONE_FITS.has(fit))); } catch (_) { return {}; }
  }
  function parseZonePositions(json) {
    try {
      return Object.fromEntries(Object.entries(JSON.parse(json || '{}')).filter(([, p]) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100));
    } catch (_) { return {}; }
  }

  async function addSpatialBlock(req, res, orgId) {
    const playlistId = req.params.playlistId;
    const frame = await ctx.get(ctx.db, `SELECT r.*, pmr.id AS link_id FROM playlist_techplay_module_resources pmr
      JOIN techplay_module_resources r ON r.id=pmr.resource_id
      WHERE pmr.playlist_id=? AND pmr.organization_id=? AND r.organization_id=? AND r.module_key='frame' AND r.status='ACTIVE' LIMIT 1`, [playlistId, orgId, orgId]);
    if (!frame) return ctx.fail(res, 404, 'FRAME_NOT_FOUND', 'Diagramação não encontrada.');
    const config = ctx.parseModuleConfig(frame.config_json);
    const layout = ctx.normalizeFrameConfig(config);
    if (!layout) return ctx.fail(res, 400, 'INVALID_FRAME', 'Diagramação inválida.');
    const zones = layout.zones.map((zone) => ({ ...zone }));
    const playable = zones.filter((zone) => zone.id !== 'footer');
    if (zones.length >= 12) return ctx.fail(res, 400, 'FRAME_BLOCK_LIMIT', 'A diagramação atingiu o limite de blocos.');
    const footer = zones.find((zone) => zone.id === 'footer');
    let number = 1;
    while (zones.some((zone) => zone.id === 'block-' + number)) number++;
    const added = { id: 'block-' + number, label: 'Bloco ' + (playable.length + 1) };
    const grid = ctx.gridFrameZones([...playable, added], footer);
    if (grid.some((zone) => zone.width < 4 || zone.height < 4)) return ctx.fail(res, 400, 'FRAME_BLOCK_LIMIT', 'Não há espaço para adicionar outro bloco.');
    const next = ctx.normalizeFrameConfig({ ...layout, layoutKey: 'custom', baseLayoutKey: layout.layoutKey === 'custom' ? layout.baseLayoutKey : layout.layoutKey, sequenceMode: false, zones: [...grid, ...(footer ? [footer] : [])] });
    if (!next) return ctx.fail(res, 400, 'INVALID_FRAME', 'Diagramação inválida.');
    const newId = ctx.id(), stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      // A diagramação original pode ser compartilhada com outras playlists.
      await ctx.run(ctx.db, `INSERT INTO techplay_module_resources(id,organization_id,module_key,resource_type,name,url,identifier,config_json,status,created_at,updated_at)
        SELECT ?,organization_id,module_key,resource_type,name,url,identifier,?,status,?,? FROM techplay_module_resources WHERE id=? AND organization_id=?`,
        [newId, JSON.stringify(next), stamp, stamp, frame.id, orgId]);
      await ctx.run(ctx.db, 'UPDATE playlist_techplay_module_resources SET resource_id=?,updated_at=? WHERE id=?', [newId, stamp, frame.link_id]);
      await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_BLOCK_ADDED', null, { organizationId: orgId, zoneId: added.id });
    });
    return ctx.ok(res, { zoneId: added.id, resourceId: newId });
  }

  async function removeSpatialBlock(req, res, orgId) {
    const { playlistId, zoneId } = req.params;
    const frame = await ctx.get(ctx.db, `SELECT r.*, pmr.id AS link_id FROM playlist_techplay_module_resources pmr
      JOIN techplay_module_resources r ON r.id=pmr.resource_id
      WHERE pmr.playlist_id=? AND pmr.organization_id=? AND r.organization_id=? AND r.module_key='frame' AND r.status='ACTIVE' LIMIT 1`, [playlistId, orgId, orgId]);
    if (!frame) return ctx.fail(res, 404, 'FRAME_NOT_FOUND', 'Diagramação não encontrada.');
    const layout = ctx.normalizeFrameConfig(ctx.parseModuleConfig(frame.config_json));
    const playable = (layout?.zones || []).filter(zone => zone.id !== 'footer');
    if (playable.length <= 1 || !playable.some(zone => zone.id === zoneId))
      return ctx.fail(res, 400, 'INVALID_FRAME_BLOCK', 'Selecione um bloco válido. A playlist precisa manter pelo menos um bloco.');
    const remaining = playable.filter(zone => zone.id !== zoneId);
    const footer = layout.zones.find(zone => zone.id === 'footer');
    const next = ctx.normalizeFrameConfig({ ...layout, layoutKey: 'custom', baseLayoutKey: layout.layoutKey === 'custom' ? layout.baseLayoutKey : layout.layoutKey, sequenceMode: false, zones: [...ctx.gridFrameZones(remaining, footer), ...(footer ? [footer] : [])] });
    if (!next) return ctx.fail(res, 400, 'INVALID_FRAME', 'Diagramação inválida.');
    const newId = ctx.id(), stamp = ctx.nowIso(), target = remaining[0].id;
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, `INSERT INTO techplay_module_resources(id,organization_id,module_key,resource_type,name,url,identifier,config_json,status,created_at,updated_at)
        SELECT ?,organization_id,module_key,resource_type,name,url,identifier,?,status,?,? FROM techplay_module_resources WHERE id=? AND organization_id=?`,
        [newId, JSON.stringify(next), stamp, stamp, frame.id, orgId]);
      await ctx.run(ctx.db, 'UPDATE playlist_techplay_module_resources SET resource_id=?,updated_at=? WHERE id=?', [newId, stamp, frame.link_id]);
      // Preserve content in the remaining block and leave library assets untouched.
      await ctx.run(ctx.db, 'UPDATE playlist_items SET zone_id=?,updated_at=? WHERE playlist_id=? AND zone_id=?', [target, stamp, playlistId, zoneId]);
      await ctx.run(ctx.db, 'UPDATE playlist_techplay_module_resources SET zone_id=?,updated_at=? WHERE playlist_id=? AND organization_id=? AND zone_id=? AND id<>?', [target, stamp, playlistId, orgId, zoneId, frame.link_id]);
      await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_BLOCK_REMOVED', null, { organizationId: orgId, zoneId });
    });
    return ctx.ok(res, { resourceId: newId, movedTo: target });
  }

  async function saveZoneFit(req, res, orgId) {
    const { playlistId } = req.params;
    const zoneId = ctx.clean(req.params.zoneId, 60), fit = ctx.clean(req.body.fit, 20);
    const playlist = await ctx.get(ctx.db, 'SELECT zone_fit_json,zone_position_json FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
    if (!playlist) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    if (!zoneId || !ctx.ZONE_FITS.has(fit)) return ctx.fail(res, 400, 'INVALID_ZONE_FIT', 'Forma de exibição inválida.');
    const position = req.body.position;
    if (position !== undefined && (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y) || position.x < 0 || position.x > 100 || position.y < 0 || position.y > 100))
      return ctx.fail(res, 400, 'INVALID_ZONE_POSITION', 'Posição inválida.');
    const zoneFit = { ...parseZoneFit(playlist.zone_fit_json), [zoneId]: fit };
    const positions = parseZonePositions(playlist.zone_position_json);
    if (position) {
      if (position.x === 50 && position.y === 50) delete positions[zoneId];
      else positions[zoneId] = { x: position.x, y: position.y };
    }
    // Keep explicit crop choices; an unconfigured area uses automatic fit.
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, 'UPDATE playlists SET zone_fit_json=?,zone_position_json=?,version=version+1,updated_at=? WHERE id=?', [JSON.stringify(zoneFit), JSON.stringify(positions), stamp, playlistId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_ZONE_FIT_CHANGED', null, { organizationId: orgId, zoneId, fit });
    });
    return ctx.ok(res, { zoneFit, positions });
  }

  async function frameCurrencyRate(pair) {
    const [base, quote] = String(pair || '').toUpperCase().split('/');
    if (!['USD', 'EUR', 'GBP'].includes(base) || quote !== 'BRL') return { base, quote, rate: null, date: null, unavailable: true };
    const key = `${base}/${quote}`;
    const cached = ctx.currencyRateCache.get(key);
    if (cached && Date.now() - cached.cachedAt < 60 * 60 * 1000) return { ...cached.value };
    try {
      const response = await ctx.currencyFetch(`https://api.frankfurter.dev/v2/rate/${base}/${quote}`, { headers: { accept: 'application/json', 'user-agent': 'TechPlay/1.0 footer-rates' }, signal: AbortSignal.timeout(6000) });
      if (!response?.ok) throw new Error('Currency rate provider unavailable');
      const payload = await response.json();
      const rate = Number(payload?.rate);
      if (!Number.isFinite(rate) || rate <= 0) throw new Error('Currency rate is invalid');
      const value = { base, quote, rate, date: ctx.clean(payload.date, 20) || null, unavailable: false };
      ctx.currencyRateCache.set(key, { value, cachedAt: Date.now() });
      return value;
    } catch (_) {
      return cached ? { ...cached.value, stale: true } : { base, quote, rate: null, date: null, unavailable: true };
    }
  }

  // A logo do rodapé não é item da playlist, mas a TV que exibe essa diagramação precisa baixá-la.
  async function footerLogoAsset(deviceUuid, assetId) {
    const frames = await ctx.all(ctx.db, `SELECT r.config_json,pmr.organization_id FROM devices d
      JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=d.terminal_id AND tpa.active=1
      JOIN playlist_techplay_module_resources pmr ON pmr.playlist_id=tpa.playlist_id
      JOIN techplay_module_resources r ON r.id=pmr.resource_id AND r.module_key='frame' AND r.status='ACTIVE'
      WHERE d.device_uuid=?`, [deviceUuid]);
    const frame = frames.find((row) => ctx.normalizeFrameConfig(ctx.parseModuleConfig(row.config_json))?.footer?.logoAssetId === assetId);
    return frame ? ctx.get(ctx.db, "SELECT * FROM media_assets WHERE id=? AND organization_id=? AND media_type='IMAGE'", [assetId, frame.organization_id]) : null;
  }

  const qrDataUrlCache = new Map();
  async function playerFrameFooter(footer, orgId, deviceUuid) {
    if (!footer?.enabled) return null;
    const result = { ...footer };
    const QRCode = require('qrcode');
    const makeQrDataUrl = async (url) => {
      if (!url) return null;
      const key = String(url);
      const cached = qrDataUrlCache.get(key);
      if (cached) return cached;
      try {
        const dataUrl = await QRCode.toDataURL(key, { width: 240, margin: 1, errorCorrectionLevel: 'M' });
        qrDataUrlCache.set(key, dataUrl);
        if (qrDataUrlCache.size > 500) qrDataUrlCache.delete(qrDataUrlCache.keys().next().value);
        return dataUrl;
      } catch (_) { return null; }
    };
    if (footer.qrUrl) result.qr_data_url = await makeQrDataUrl(footer.qrUrl);
    if (Array.isArray(footer.blocks) && footer.blocks.length) {
      result.blocks = await Promise.all(footer.blocks.map(async (block) => (
        block.type === 'qrcode' && (block.qrUrl || footer.qrUrl)
          ? { ...block, qr_data_url: await makeQrDataUrl(block.qrUrl || footer.qrUrl) }
          : { ...block }
      )));
    }
    if (Array.isArray(footer.canvasLayers) && footer.canvasLayers.length) {
      result.canvasLayers = await Promise.all(footer.canvasLayers.map(async (layer) => (
        layer.type === 'qrcode' && (layer.qrUrl || footer.qrUrl)
          ? { ...layer, qr_data_url: await makeQrDataUrl(layer.qrUrl || footer.qrUrl) }
          : { ...layer }
      )));
    }
    if (footer.logoAssetId) {
      const logo = await ctx.get(ctx.db, 'SELECT id FROM media_assets WHERE id=? AND organization_id=? AND media_type=?', [footer.logoAssetId, orgId, 'IMAGE']);
      result.logo_url = logo ? `/api/player/media/${encodeURIComponent(deviceUuid)}/${encodeURIComponent(logo.id)}` : null;
    } else result.logo_url = null;
    const needsWeather = footer.widgets?.includes('weather') || (Array.isArray(footer.blocks) && footer.blocks.some((b) => b.type === 'weather')) || (Array.isArray(footer.canvasLayers) && footer.canvasLayers.some((l) => l.type === 'weather'));
    if (needsWeather && footer.weatherResourceId) {
      const resource = await ctx.get(ctx.db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [footer.weatherResourceId, orgId, 'weather', 'ACTIVE']);
      if (resource) {
        try {
          const refreshed = await ctx.refreshWeatherResource(resource);
          const config = ctx.parseModuleConfig(refreshed.config_json);
          result.weather = { city: ctx.clean(config.city || refreshed.identifier || refreshed.name, 120), timezone: ctx.clean(config.timezone, 80) || footer.timezone, unit: config.unit || 'CELSIUS', forecast: config.forecast || null };
        } catch (_) {
          const config = ctx.parseModuleConfig(resource.config_json);
          result.weather = { city: ctx.clean(config.city || resource.identifier || resource.name, 120), timezone: ctx.clean(config.timezone, 80) || footer.timezone, unit: config.unit || 'CELSIUS', forecast: config.forecast || null, unavailable: true };
        }
      } else result.weather = { city: '', forecast: null, unavailable: true };
    }
    const needsQuotes = footer.widgets?.includes('quotes') || (Array.isArray(footer.blocks) && footer.blocks.some((b) => b.type === 'quotes')) || (Array.isArray(footer.canvasLayers) && footer.canvasLayers.some((l) => l.type === 'quotes'));
    if (needsQuotes) result.rates = await Promise.all((footer.currencyPairs || []).map(frameCurrencyRate));
    return result;
  }

  return { playlistTargetZoneId, parseZoneFit, parseZonePositions, saveZoneFit, addSpatialBlock, removeSpatialBlock, frameCurrencyRate, footerLogoAsset, playerFrameFooter };
};

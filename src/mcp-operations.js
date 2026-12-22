'use strict';
const crypto = require('node:crypto');
const { get, all, run, nowIso } = require('./db');
const { FRAME_LAYOUTS } = require('./frame-layouts');
const str = { type: 'string' }, num = { type: 'number' }, yes = { const: true };
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const ids = { type: 'array', items: str, minItems: 1, maxItems: 50 };
const tool = (name, description, properties = {}, required = [], scope = 'read') =>
  ({ name, description, inputSchema: obj(properties, required), scope });
const definitions = [
  tool('delete_campaign', 'Exclui uma campanha. Requer confirmação e permissão de publicação se estiver em uso.', { campaign_id: str, confirm: yes }, ['campaign_id','confirm'], 'write'),
  tool('update_media', 'Renomeia uma mídia da biblioteca.', { media_id: str, name: str, confirm: yes }, ['media_id','name','confirm'], 'write'),
  tool('delete_media', 'Exclui uma mídia. Requer confirmação; mídias em uso também são removidas das playlists.', { media_id: str, confirm: yes }, ['media_id','confirm'], 'write'),
  tool('get_campaign', 'Consulta sequência, blocos e diagramação de uma campanha.', { campaign_id: str }, ['campaign_id']),
  tool('search_media', 'Busca mídias por nome, tipo e duração.', { query: str, type: str, min_duration: num, max_duration: num }),
  tool('list_groups', 'Lista agrupamentos reutilizáveis de mídias.'),
  tool('save_group', 'Cria ou edita agrupamento de mídias.', { group_id: str, name: str, media_ids: ids, duration_seconds: num, confirm: yes }, ['name','media_ids'], 'write'),
  tool('attach_group', 'Adiciona um agrupamento à campanha.', { campaign_id: str, group_id: str, zone_id: str, confirm: yes }, ['campaign_id','group_id'], 'write'),
  tool('list_frames', 'Lista modelos de diagramação e modelos salvos da empresa.'),
  tool('list_weather_resources', 'Lista previsões do tempo cadastradas na empresa para vincular ao rodapé interativo.'),
  tool('create_frame', 'Cria um modelo reutilizável a partir de um layout disponível (ex.: side-left-main-footer) ou customizado (layout_key="custom" com zones), podendo já ativar e personalizar o rodapé interativo (footer) com layoutStyle (classic, split-banner, ticker-bar, cards-bar, qr-promo-bar, modular, canvas), bannerMessages, bannerMode (static/ticker), bannerAlign (left/center/right), qrUrl, qrLabel, blocks[] modulares ou canvasLayers[] livres estilo Canva (x, y, width, height em %, zIndex, rotation, opacity, borderRadius, clipShape rect/diagonal-left/diagonal-both/rising-wedge/pill, backgroundColor, textColor, fontSize, fontWeight, align, type shape/text/ticker/clock/date/weather/quotes/qrcode/logo, text, qrUrl).', {
    name: str,
    layout_key: str,
    orientation: str,
    zones: { type: 'array', items: { type: 'object' }, minItems: 1, maxItems: 12 },
    footer: { type: 'object' }
  }, ['name','layout_key'], 'write'),
  tool('configure_frame_footer', 'Configura ou personaliza o rodapé interativo de uma diagramação existente (por frame_id ou campaign_id): suporta estilos classic, split-banner, ticker-bar, cards-bar, qr-promo-bar, modular (blocks[]) e canvas (canvasLayers[] livres estilo Canva com x/y/width/height em %, zIndex, clipShape, cores, formas, texto, ticker, relógio, data, clima, cotações, QR Code e logo).', {
    frame_id: str,
    campaign_id: str,
    footer: { type: 'object' },
    zones: { type: 'array', items: { type: 'object' }, minItems: 1, maxItems: 12 },
    footer_height_percent: num,
    confirm: yes
  }, ['footer'], 'write'),
  tool('attach_frame', 'Vincula um modelo salvo a uma campanha sem diagramação.', { campaign_id: str, frame_id: str, confirm: yes }, ['campaign_id','frame_id'], 'write'),
  tool('move_item_to_frame', 'Move uma mídia para uma área existente da diagramação.', { campaign_id: str, item_id: str, zone_id: str, confirm: yes }, ['campaign_id','item_id','zone_id'], 'write'),
  tool('schedule_item', 'Define datas e horários de um item da campanha. schedule usa startDate, endDate, startTime, endTime e days.', { campaign_id: str, item_id: str, schedule: { type: 'object' }, confirm: yes }, ['campaign_id','item_id','schedule'], 'write'),
  tool('schedule_campaign', 'Aplica uma janela de reprodução aos itens da campanha.', { campaign_id: str, schedule: { type: 'object' }, confirm: yes }, ['campaign_id','schedule'], 'write'),
  tool('add_frame_block', 'Adiciona bloco à diagramação existente da campanha.', { campaign_id: str, confirm: yes }, ['campaign_id'], 'write'),
  tool('set_frame_fit', 'Ajusta proporção de uma área da campanha.', { campaign_id: str, zone_id: str, fit: str, confirm: yes }, ['campaign_id','zone_id','fit'], 'write'),
  tool('preview_publication', 'Simula atribuição sem alterar telas. Retorna conteúdo e conflitos.', { campaign_id: str, screen_ids: ids }, ['campaign_id','screen_ids']),
  tool('campaign_preview_link', 'Retorna caminho de prévia visual que exige login no Studio.', { campaign_id: str }, ['campaign_id']),
  tool('publish_batch', 'Publica nas telas informadas após confirmação explícita.', { campaign_id: str, screen_ids: ids, confirm: yes }, ['campaign_id','screen_ids','confirm'], 'publish'),
  tool('list_versions', 'Lista versões salvas pelo MCP para campanhas simples.', { campaign_id: str }, ['campaign_id']),
  tool('restore_version', 'Restaura uma versão simples salva pelo MCP.', { campaign_id: str, version_id: str, confirm: yes }, ['campaign_id','version_id','confirm'], 'write'),
  tool('playback_report', 'Consulta comprovantes de reprodução por período.', { from: str, to: str }, ['from','to'], 'insights'),
  tool('screen_health', 'Lista conectividade e diagnósticos autorizados.', {}, [], 'insights'),
  tool('screen_locations', 'Consulta posições manuais cadastradas; não fornece trajetórias GPS.', {}, [], 'insights'),
  tool('remote_logs', 'Consulta resultados sanitizados dos diagnósticos remotos.', { screen_id: str }, ['screen_id'], 'insights')
];
const fail = code => { throw Object.assign(new Error(code), { toolCode: code }); };
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value) ? value : fail('INVALID_ID');
const capture = () => ({ statusCode: 200, data: null, status(n) { this.statusCode = n; return this; }, json(v) { this.data = v; return this; } });
function simpleSnapshot(p) {
  if (p.frame || p.module_resources?.length || p.google_drive_instances?.length || p.items.some(i => i.schedule || i.zone_id && i.zone_id !== 'main')) return null;
  return { name: p.name, description: p.description || '', playbackMode: p.playback_mode,
    items: p.items.map((i, n) => ({ id: i.media_asset_id, playlistItemId: i.id, durationSeconds: i.duration_seconds, muted: !!i.muted, sortOrder: n })) };
}
async function saveVersion(ctx, org, campaign) {
  const p = await ctx.playlistDetail(org, campaign);
  if (!p) fail('CAMPAIGN_NOT_FOUND');
  const snapshot = simpleSnapshot(p);
  if (!snapshot) return;
  await run(ctx.db, 'INSERT INTO mcp_campaign_versions(id,organization_id,playlist_id,snapshot_json,created_at) VALUES(?,?,?,?,?)',
    [crypto.randomUUID(), org, campaign, JSON.stringify(snapshot), nowIso()]);
}
async function execute(ctx, name, a, org, actor, canPublish) {
  const req = { method: 'POST', body: {}, params: {}, session: { user: { id: actor?.id, customerId: actor?.customerId } } };
  const call = async (fn, ...args) => {
    const res = capture(); await fn(req, res, org, ...args);
    if (res.statusCode >= 400 || res.data?.success === false) fail(res.data?.code || 'OPERATION_FAILED');
    return res.data;
  };
  if (['delete_campaign','update_media','delete_media'].includes(name)) {
    if (a.confirm !== true) fail('CONFIRMATION_REQUIRED');
    if (name === 'delete_campaign') {
      const campaignId = id(a.campaign_id);
      const live = await get(ctx.db, 'SELECT 1 FROM terminal_playlist_assignments WHERE organization_id=? AND playlist_id=? AND active=1 LIMIT 1', [org,campaignId]);
      if (live && !canPublish) fail('LIVE_CONFIRMATION_REQUIRED');
      return call(ctx.deletePlaylistForOrganization, campaignId);
    }
    const mediaId = id(a.media_id);
    if (name === 'update_media') {
      if (typeof a.name !== 'string' || !a.name.trim() || a.name.length > 240) fail('INVALID_NAME');
      req.body = { name: a.name.trim() };
      return call(ctx.updateMediaAsset, mediaId);
    }
    const live = await get(ctx.db, `SELECT 1 FROM playlist_items i JOIN terminal_playlist_assignments t ON t.playlist_id=i.playlist_id
      WHERE i.media_asset_id=? AND t.organization_id=? AND t.active=1 LIMIT 1`, [mediaId,org]);
    if (live && !canPublish) fail('LIVE_CONFIRMATION_REQUIRED');
    req.body = { confirm: true };
    return call(ctx.deleteMediaAsset, mediaId);
  }
  const campaign = async () => {
    const p = await ctx.playlistDetail(org, id(a.campaign_id));
    if (!p) fail('CAMPAIGN_NOT_FOUND'); return p;
  };
  const liveGuard = async () => {
    const live = await get(ctx.db, 'SELECT 1 AS live FROM terminal_playlist_assignments WHERE organization_id=? AND playlist_id=? AND active=1 LIMIT 1', [org, id(a.campaign_id)]);
    if (live && (!canPublish || a.confirm !== true)) fail('LIVE_CONFIRMATION_REQUIRED');
  };
  const screens = async () => {
    if (!Array.isArray(a.screen_ids) || !a.screen_ids.length || a.screen_ids.length > 50) fail('INVALID_SCREENS');
    const list = [...new Set(a.screen_ids.map(id))];
    const rows = await all(ctx.db, "SELECT id,name FROM terminals WHERE organization_id=? AND status='ACTIVE' AND id IN (" + list.map(() => '?').join(',') + ')', [org, ...list]);
    if (rows.length !== list.length) fail('SCREEN_NOT_FOUND');
    return rows;
  };
  if (name === 'get_campaign') {
    const p = await campaign();
    return { id: p.id, name: p.name, version: p.version, playback_mode: p.playback_mode,
      items: p.items.map(i => ({ id: i.id, media_id: i.media_asset_id, duration_seconds: i.duration_seconds, zone_id: i.zone_id, schedule: i.schedule })),
      frame: p.frame ? { id: p.frame.resource_id || p.frame.id, name: p.frame.name, layout_key: p.frame.config?.layoutKey || null, zones: p.frame.config?.zones || [], footer: p.frame.config?.footer || null } : null };
  }
  if (name === 'campaign_preview_link') {
    const p = await campaign();
    return { path: '/api/organizations/' + encodeURIComponent(org) + '/mcp-preview/' + encodeURIComponent(p.id), authentication: 'studio_session' };
  }
  if (name === 'search_media') {
    const clauses = ['organization_id=?'], params = [org];
    if (a.query !== undefined) { if (typeof a.query !== 'string' || a.query.length > 160) fail('INVALID_QUERY'); clauses.push('instr(lower(original_filename),lower(?))>0'); params.push(a.query); }
    if (a.type !== undefined) { if (!['IMAGE','VIDEO','AUDIO'].includes(a.type)) fail('INVALID_TYPE'); clauses.push('upper(media_type)=?'); params.push(a.type); }
    for (const [key, op] of [['min_duration','>='],['max_duration','<=']]) if (a[key] !== undefined) {
      if (!Number.isFinite(a[key]) || a[key] < 0) fail('INVALID_DURATION');
      clauses.push('duration' + op + '?'); params.push(a[key]);
    }
    return { media: await all(ctx.db, 'SELECT id,original_filename,media_type,duration,mime_type FROM media_assets WHERE ' + clauses.join(' AND ') + ' ORDER BY created_at DESC LIMIT 500', params) };
  }
  if (name === 'list_groups') return ctx.playlistGroupingRows(org);
  if (name === 'list_frames') return { layouts: Object.values(FRAME_LAYOUTS),
    frames: await all(ctx.db, "SELECT id,name,config_json FROM techplay_module_resources WHERE organization_id=? AND module_key='frame' AND status='ACTIVE' ORDER BY name", [org]) };
  if (name === 'list_weather_resources') {
    const rows = await all(ctx.db, "SELECT id,name,identifier,config_json,updated_at FROM techplay_module_resources WHERE organization_id=? AND module_key='weather' AND status='ACTIVE' ORDER BY name", [org]);
    return { weather_resources: rows };
  }
  const validateFooterRefs = async (footer) => {
    if (!footer || typeof footer !== 'object' || Array.isArray(footer)) return;
    if (footer.logoAssetId) {
      const logo = await get(ctx.db, "SELECT id FROM media_assets WHERE id=? AND organization_id=? AND media_type='IMAGE'", [id(footer.logoAssetId), org]);
      if (!logo) fail('FOOTER_LOGO_NOT_FOUND');
    }
    if (footer.weatherResourceId) {
      const weather = await get(ctx.db, "SELECT id FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key='weather' AND status='ACTIVE'", [id(footer.weatherResourceId), org]);
      if (!weather) fail('FOOTER_WEATHER_NOT_FOUND');
    }
  };
  if (name === 'create_frame') {
    const isCustom = a.layout_key === 'custom';
    if (typeof a.name !== 'string' || !a.name.trim() || a.name.length > 160 || (!isCustom && !Object.hasOwn(FRAME_LAYOUTS, a.layout_key))) fail('INVALID_FRAME');
    if (a.footer) await validateFooterRefs(a.footer);
    const config = ctx.normalizeFrameConfig({
      layoutKey: a.layout_key,
      ...(a.orientation ? { orientation: a.orientation } : {}),
      ...(isCustom ? { zones: a.zones } : {}),
      ...(a.footer ? { footer: a.footer } : {})
    });
    if (!config) fail('INVALID_FRAME');
    const frameId = crypto.randomUUID(), stamp = nowIso();
    await run(ctx.db, "INSERT INTO techplay_module_resources(id,organization_id,module_key,resource_type,name,config_json,status,created_at,updated_at) VALUES(?,?,'frame','layout',?,?,'ACTIVE',?,?)",
      [frameId, org, a.name.trim(), JSON.stringify(config), stamp, stamp]);
    await ctx.audit(ctx.db, actor.id, actor.customerId, 'TECHPLAY_MODULE_RESOURCE', frameId, 'MCP_FRAME_CREATED', null, { organizationId: org });
    return { frame_id: frameId, config };
  }
  if (name === 'configure_frame_footer') {
    if (!a.footer || typeof a.footer !== 'object' || Array.isArray(a.footer)) fail('INVALID_FOOTER');
    let targetFrameId = a.frame_id ? id(a.frame_id) : '';
    if (!targetFrameId && a.campaign_id) {
      const p = await campaign();
      await liveGuard();
      const attachedFrameId = p.frame?.resource_id || p.frame?.id;
      if (!attachedFrameId) fail('FRAME_NOT_FOUND');
      targetFrameId = attachedFrameId;
    }
    if (!targetFrameId) fail('FRAME_NOT_FOUND');
    const frameRow = await get(ctx.db, "SELECT id,name,config_json FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key='frame' AND status='ACTIVE'", [targetFrameId, org]);
    if (!frameRow) fail('FRAME_NOT_FOUND');
    if (!a.campaign_id) {
      const liveUsingFrame = await get(ctx.db, `SELECT 1 AS live FROM playlist_techplay_module_resources pmr
        JOIN terminal_playlist_assignments tpa ON tpa.playlist_id=pmr.playlist_id AND tpa.organization_id=pmr.organization_id AND tpa.active=1
        WHERE pmr.resource_id=? AND pmr.organization_id=? LIMIT 1`, [targetFrameId, org]);
      if (liveUsingFrame && (!canPublish || a.confirm !== true)) fail('LIVE_CONFIRMATION_REQUIRED');
    }
    let currentConfig = {};
    try { currentConfig = JSON.parse(frameRow.config_json || '{}'); } catch (_) { currentConfig = {}; }
    const mergedFooter = { ...(currentConfig.footer || {}), ...a.footer };
    await validateFooterRefs(mergedFooter);
    let nextZones = Array.isArray(a.zones) ? a.zones : (Array.isArray(currentConfig.zones) ? currentConfig.zones.map(z => ({ ...z })) : []);
    let layoutKey = Array.isArray(a.zones) ? 'custom' : (currentConfig.layoutKey || 'footer');
    if (mergedFooter.enabled && !nextZones.some(z => z.id === 'footer')) {
      const footerH = Number.isFinite(a.footer_height_percent) ? Math.min(40, Math.max(10, Number(a.footer_height_percent))) : (mergedFooter.layoutStyle === 'split-banner' || mergedFooter.bannerText || mergedFooter.bannerMessages?.length ? 26 : 18);
      const scale = (100 - footerH) / 100;
      nextZones = nextZones.map(z => ({ ...z, y: Number((z.y * scale).toFixed(3)), height: Number((z.height * scale).toFixed(3)) }));
      nextZones.push({ id: 'footer', label: 'Rodapé', x: 0, y: Number((100 - footerH).toFixed(3)), width: 100, height: footerH });
      layoutKey = 'custom';
    } else if (Number.isFinite(a.footer_height_percent) && nextZones.some(z => z.id === 'footer')) {
      const footerH = Math.min(40, Math.max(10, Number(a.footer_height_percent)));
      const f = nextZones.find(z => z.id === 'footer');
      const oldY = f.y;
      const newY = Number((100 - footerH).toFixed(3));
      const sameSpan = (z) => z.id !== 'footer' && z.x >= f.x - 0.1 && (z.x + z.width) <= (f.x + f.width) + 0.1 && Math.abs((z.y + z.height) - oldY) <= 0.5;
      nextZones = nextZones.map(z => z.id === 'footer'
        ? { ...z, y: newY, height: footerH }
        : sameSpan(z) ? { ...z, height: Number(Math.max(4, newY - z.y).toFixed(3)) } : z);
      layoutKey = 'custom';
    }
    const nextConfig = ctx.normalizeFrameConfig({
      ...currentConfig,
      layoutKey,
      ...(layoutKey === 'custom' ? { baseLayoutKey: currentConfig.baseLayoutKey || currentConfig.layoutKey || 'footer', zones: nextZones } : {}),
      footer: mergedFooter
    });
    if (!nextConfig) fail('INVALID_FOOTER');
    const stamp = nowIso();
    await require('./db').withTransaction(ctx.db, async () => {
      await run(ctx.db, 'UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=?', [JSON.stringify(nextConfig), stamp, targetFrameId, org]);
      await run(ctx.db, `UPDATE playlists SET version=version+1,updated_at=? WHERE organization_id=? AND id IN (SELECT playlist_id FROM playlist_techplay_module_resources WHERE resource_id=? AND organization_id=?)`, [stamp, org, targetFrameId, org]);
      await ctx.audit(ctx.db, actor.id, actor.customerId, 'TECHPLAY_MODULE_RESOURCE', targetFrameId, 'MCP_FRAME_FOOTER_UPDATED', null, { organizationId: org, campaignId: a.campaign_id || null });
    });
    return { frame_id: targetFrameId, config: nextConfig };
  }
  if (name === 'save_group') {
    if (typeof a.name !== 'string' || !a.name.trim() || !Array.isArray(a.media_ids) || !a.media_ids.length || a.media_ids.length > 50) fail('INVALID_GROUP');
    if (a.group_id) {
      const live = await get(ctx.db, `SELECT 1 AS live FROM playlist_google_drive_instances i
        JOIN terminal_playlist_assignments t ON t.playlist_id=i.playlist_id AND t.organization_id=i.organization_id
        WHERE i.organization_id=? AND i.source_id=? AND t.active=1 LIMIT 1`, [org, 'LOCAL_GROUPING:' + id(a.group_id)]);
      if (live && (!canPublish || a.confirm !== true)) fail('LIVE_CONFIRMATION_REQUIRED');
    }
    req.body = { name: a.name, defaultDurationSeconds: a.duration_seconds || 0,
      items: a.media_ids.map(mediaId => ({ mediaAssetId: id(mediaId), durationSeconds: a.duration_seconds || 0 })) };
    return call(ctx.savePlaylistGrouping, a.group_id ? id(a.group_id) : '');
  }
  if (name === 'preview_publication' || name === 'publish_batch') {
    const p = await campaign(), targets = await screens(), results = [];
    if (name === 'publish_batch' && a.confirm !== true) fail('CONFIRMATION_REQUIRED');
    for (const screen of targets) {
      const current = await get(ctx.db, 'SELECT playlist_id FROM terminal_playlist_assignments WHERE organization_id=? AND terminal_id=? AND active=1 LIMIT 1', [org, screen.id]);
      if (name === 'preview_publication') results.push({ screen_id: screen.id, current_campaign_id: current?.playlist_id || null, unchanged: current?.playlist_id === p.id });
      else if (current?.playlist_id === p.id) results.push({ screen_id: screen.id, status: 'unchanged' });
      else {
        req.body = { playlistId: p.id };
        try { await call(ctx.terminalAssignment, screen.id); results.push({ screen_id: screen.id, status: 'published' }); }
        catch (e) { results.push({ screen_id: screen.id, status: 'failed', code: e.toolCode || 'OPERATION_FAILED' }); }
      }
    }
    return { campaign_id: p.id, name: p.name, items: p.items.map(i => ({ media_id: i.media_asset_id, duration_seconds: i.duration_seconds })), screens: results };
  }
  if (name === 'list_versions') {
    await campaign();
    return { versions: await all(ctx.db, 'SELECT id,created_at FROM mcp_campaign_versions WHERE organization_id=? AND playlist_id=? ORDER BY created_at DESC LIMIT 100', [org, a.campaign_id]) };
  }
  if (['schedule_item','schedule_campaign','attach_group','attach_frame','move_item_to_frame','add_frame_block','set_frame_fit','restore_version'].includes(name)) {
    await campaign(); await liveGuard();
    if (name === 'restore_version') {
      if (a.confirm !== true) fail('CONFIRMATION_REQUIRED');
      const v = await get(ctx.db, 'SELECT snapshot_json FROM mcp_campaign_versions WHERE id=? AND organization_id=? AND playlist_id=?', [id(a.version_id), org, a.campaign_id]);
      if (!v || !simpleSnapshot(await campaign())) fail('VERSION_NOT_RESTORABLE');
      const snapshot = JSON.parse(v.snapshot_json);
      // Removed items may have new IDs after restoration. Revalidate all media through the Studio.
      snapshot.items = snapshot.items.map(({ playlistItemId, id: mediaAssetId, ...item }) => ({ ...item, mediaAssetId }));
      await saveVersion(ctx, org, a.campaign_id); req.body = snapshot;
      return call(ctx.updatePlaylistForOrganization, a.campaign_id);
    }
    if (name === 'attach_group') {
      req.body = { groupingId: id(a.group_id), zoneId: a.zone_id ? id(a.zone_id) : undefined };
      return call(ctx.attachPlaylistGrouping, a.campaign_id);
    }
    if (name === 'attach_frame') {
      const p = await campaign();
      if (p.frame) fail('FRAME_ALREADY_ASSIGNED');
      if (p.items.some(i => i.media_type === 'AUDIO')) fail('PLAYLIST_AUDIO_FRAME_UNSUPPORTED');
      const frame = await get(ctx.db, "SELECT id FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key='frame' AND status='ACTIVE'", [id(a.frame_id), org]);
      if (!frame) fail('FRAME_NOT_FOUND');
      const stamp = nowIso();
      await require('./db').withTransaction(ctx.db, async () => {
        await run(ctx.db, 'INSERT INTO playlist_techplay_module_resources(id,playlist_id,organization_id,resource_id,sort_order,duration_seconds,zone_id,created_at,updated_at) VALUES(?,?,?,?,0,10,?,?,?)',
          [crypto.randomUUID(), a.campaign_id, org, frame.id, 'main', stamp, stamp]);
        await run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, a.campaign_id, org]);
        await ctx.audit(ctx.db, actor.id, actor.customerId, 'PLAYLIST', a.campaign_id, 'MCP_FRAME_ATTACHED', null, { organizationId: org, frameId: frame.id });
      });
      return { frame_id: frame.id };
    }
    if (name === 'move_item_to_frame') {
      const p = await campaign();
      if (!p.frame?.config?.zones?.some(z => z.id === a.zone_id && z.id !== 'footer')) fail('INVALID_ZONE');
      const item = await get(ctx.db, 'SELECT id FROM playlist_items WHERE id=? AND playlist_id=?', [id(a.item_id), a.campaign_id]);
      if (!item) fail('ITEM_NOT_FOUND');
      await require('./db').withTransaction(ctx.db, async () => {
        await run(ctx.db, 'UPDATE playlist_items SET zone_id=?,updated_at=? WHERE id=? AND playlist_id=?', [a.zone_id, nowIso(), item.id, a.campaign_id]);
        await run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [nowIso(), a.campaign_id, org]);
        await ctx.audit(ctx.db, actor.id, actor.customerId, 'PLAYLIST', a.campaign_id, 'MCP_ITEM_ZONE_CHANGED', null, { organizationId: org, itemId: item.id, zoneId: a.zone_id });
      });
      return { item_id: item.id, zone_id: a.zone_id };
    }
    if (name === 'schedule_item' || name === 'schedule_campaign') {
      const item = name === 'schedule_item' && await get(ctx.db, 'SELECT id FROM playlist_items WHERE id=? AND playlist_id=?', [id(a.item_id), a.campaign_id]);
      if ((name === 'schedule_item' && !item) || !a.schedule || typeof a.schedule !== 'object' || Array.isArray(a.schedule)) fail('INVALID_SCHEDULE');
      req.body = a.schedule;
      const res = capture(), schedule = await ctx.validateContentSchedule(req, res, org);
      if (!schedule) fail(res.data?.code || 'INVALID_SCHEDULE');
      await saveVersion(ctx, org, a.campaign_id);
      await require('./db').withTransaction(ctx.db, async () => {
        if (item) await run(ctx.db, 'UPDATE playlist_items SET schedule_json=?,updated_at=? WHERE id=? AND playlist_id=?', [JSON.stringify(schedule), nowIso(), item.id, a.campaign_id]);
        else await run(ctx.db, 'UPDATE playlist_items SET schedule_json=?,updated_at=? WHERE playlist_id=?', [JSON.stringify(schedule), nowIso(), a.campaign_id]);
        await run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [nowIso(), a.campaign_id, org]);
      });
      await ctx.audit(ctx.db, actor.id, actor.customerId, 'PLAYLIST', a.campaign_id, 'MCP_ITEM_SCHEDULE', null, { organizationId: org, itemId: a.item_id || null });
      return { schedule };
    }
    req.params = { playlistId: a.campaign_id, zoneId: a.zone_id };
    if (name === 'set_frame_fit') { id(a.zone_id); req.body = { fit: a.fit }; return call(ctx.saveZoneFit); }
    return call(ctx.addSpatialBlock);
  }
  if (name === 'playback_report') {
    if (![a.from,a.to].every(v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))) || a.from > a.to || Date.parse(a.to)-Date.parse(a.from)>31*86400000) fail('INVALID_PERIOD');
    return ctx.playbackReport(org, { from: a.from, to: a.to });
  }
  if (name === 'screen_health') return { screens: await all(ctx.db, "SELECT t.id,t.name,t.status,s.enabled,s.reported_at,s.telemetry_json FROM terminals t LEFT JOIN remote_device_settings s ON s.terminal_id=t.id WHERE t.organization_id=? LIMIT 500", [org]) };
  if (name === 'screen_locations') return { source: 'manual', gps_history: 'unavailable', screens: await all(ctx.db, 'SELECT id,name,location_label,latitude,longitude,location_updated_at FROM terminals WHERE organization_id=? LIMIT 500', [org]) };
  if (name === 'remote_logs') {
    const screen = await get(ctx.db, 'SELECT id FROM terminals WHERE id=? AND organization_id=?', [id(a.screen_id), org]);
    if (!screen) fail('SCREEN_NOT_FOUND');
    return { commands: await all(ctx.db, 'SELECT command,status,created_at,completed_at FROM remote_device_commands WHERE terminal_id=? ORDER BY created_at DESC LIMIT 50', [screen.id]) };
  }
  fail('UNKNOWN_TOOL');
}
module.exports = { definitions, execute, saveVersion };

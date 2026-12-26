// Playlists, agrupamentos e agendamento.
// Funções que antes ficavam dentro de createApp. ctx dá acesso às demais variáveis e funções de createApp.
module.exports = function create(ctx) {
  function playlistViewer(req, res, next) {
    if (req.session.user?.role === 'SUPER_ADMIN') return next();
    return ctx.requireOrganizationRole('ADMIN', 'EDITOR')(req, res, () => ctx.requirePermission('playlists.view')(req, res, next));
  }

  function playlistManager(req, res, next) {
    if (req.session.user?.role === 'SUPER_ADMIN') return next();
    return ctx.requireOrganizationRole('ADMIN', 'EDITOR')(req, res, () => ctx.requirePermission('playlists.manage')(req, res, next));
  }

  async function playlistRows(orgId) {
    const params = orgId ? [orgId] : [];
    const where = orgId ? 'WHERE p.organization_id=?' : '';
    const rows = await ctx.all(ctx.db, `SELECT p.*,o.name AS organization_name,
      (SELECT COUNT(*) FROM playlist_items pi WHERE pi.playlist_id=p.id) AS item_count,
      (SELECT COALESCE(SUM(CASE WHEN COALESCE(pgi.duration_seconds,0)>0 THEN pgi.duration_seconds WHEN pi.duration_seconds > 0 THEN pi.duration_seconds ELSE COALESCE(ma.duration, CASE WHEN ma.media_type='IMAGE' THEN 10 ELSE 0 END) END), 0)
       FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id LEFT JOIN playlist_google_drive_instances pgi ON pgi.id=pi.drive_folder_instance_id AND pgi.playlist_id=pi.playlist_id WHERE pi.playlist_id=p.id) AS duration_seconds,
      (SELECT COUNT(*) FROM terminal_playlist_assignments tpa WHERE tpa.playlist_id=p.id AND tpa.active=1) AS terminal_count
      FROM playlists p JOIN organizations o ON o.id=p.organization_id ${where} ORDER BY p.updated_at DESC, p.name COLLATE NOCASE`, params);
    if (!rows.length) return rows;
    const placeholders = rows.map(() => '?').join(',');
    const previews = await ctx.all(ctx.db, `SELECT pi.playlist_id,COALESCE(NULLIF(pi.zone_id,''),'main') AS zone_id,pi.media_asset_id,ma.media_type,ma.original_filename,ma.mime_type,ma.size_bytes,ma.width,ma.height,ma.source_type
      FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id
      WHERE pi.playlist_id IN (${placeholders})
      ORDER BY pi.playlist_id, CASE WHEN ma.source_type='UPLOAD' THEN 0 WHEN ma.source_type!='GOOGLE_DRIVE' THEN 1 ELSE 2 END, pi.sort_order, pi.created_at`, rows.map((row) => row.id));
    const byPlaylist = new Map();
    const zoneMediaByPlaylist = new Map();
    previews.forEach((item) => {
      if (!byPlaylist.has(item.playlist_id)) byPlaylist.set(item.playlist_id, []);
      const items = byPlaylist.get(item.playlist_id);
      if (items.length < 8) items.push(item);
      if (['IMAGE', 'VIDEO'].includes(item.media_type)) {
        if (!zoneMediaByPlaylist.has(item.playlist_id)) zoneMediaByPlaylist.set(item.playlist_id, {});
        const zMap = zoneMediaByPlaylist.get(item.playlist_id);
        if (!zMap[item.zone_id]) zMap[item.zone_id] = { asset_id: item.media_asset_id, media_type: item.media_type, name: item.original_filename };
      }
    });
    const frames = await ctx.all(ctx.db, `SELECT pmr.playlist_id, r.config_json
      FROM playlist_techplay_module_resources pmr
      JOIN techplay_module_resources r ON r.id = pmr.resource_id
      WHERE pmr.playlist_id IN (${placeholders}) AND r.module_key = 'frame' AND r.status = 'ACTIVE'`, rows.map((row) => row.id));
    const frameByPlaylist = new Map();
    for (const fRow of frames) {
      if (frameByPlaylist.has(fRow.playlist_id)) continue;
      try {
        const raw = JSON.parse(fRow.config_json || '{}');
        const cfg = typeof ctx.normalizeFrameConfig === 'function' ? (ctx.normalizeFrameConfig(raw) || raw) : raw;
        const zones = Array.isArray(cfg.zones) ? cfg.zones : [];
        if (zones.length > 1 || Boolean(cfg.footer?.enabled)) {
          frameByPlaylist.set(fRow.playlist_id, cfg);
        }
      } catch (_) {}
    }
    rows.forEach((row) => {
      row.preview_items = byPlaylist.get(row.id) || [];
      row.zone_fit = ctx.parseZoneFit(row.zone_fit_json);
      row.zone_positions = ctx.parseZonePositions(row.zone_position_json);
      const cfg = frameByPlaylist.get(row.id);
      if (cfg && Array.isArray(cfg.zones) && cfg.zones.length) {
        row.preview_layout = {
          orientation: cfg.orientation === 'portrait' ? 'portrait' : 'landscape',
          layoutLabel: cfg.layoutLabel || '',
          zones: cfg.zones.map((z) => ({ id: z.id, label: z.label, x: Number(z.x) || 0, y: Number(z.y) || 0, width: Number(z.width) || 100, height: Number(z.height) || 100 })),
          footer: cfg.footer?.enabled ? cfg.footer : null,
          zone_fit: row.zone_fit,
          zone_positions: row.zone_positions,
          zone_media: zoneMediaByPlaylist.get(row.id) || {}
        };
      }
    });
    return rows;
  }

  async function playlistDetail(orgId, playlistId) {
    const playlist = await ctx.get(ctx.db, `SELECT p.*,
      (SELECT COUNT(*) FROM terminal_playlist_assignments tpa WHERE tpa.playlist_id=p.id AND tpa.active=1) AS terminal_count
      FROM playlists p WHERE p.id=? AND p.organization_id=?`, [playlistId, orgId]);
    if (!playlist) return null;
    playlist.items = await ctx.all(ctx.db, `SELECT pi.*, ma.media_type, ma.original_filename, ma.mime_type, ma.size_bytes, ma.sha256, ma.width, ma.height, ma.duration AS natural_duration,
      ni.id AS news_item_id,
      COALESCE(pgi.schedule_json,pi.schedule_json,ma.schedule_json) AS effective_schedule_json,
      ma.source_type, ma.remote_source_id, ma.remote_file_id
      FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id
      LEFT JOIN news_items ni ON ni.rendered_asset_id=ma.id AND ni.organization_id=ma.organization_id
      LEFT JOIN playlist_google_drive_instances pgi ON pgi.id=pi.drive_folder_instance_id AND pgi.playlist_id=pi.playlist_id
      WHERE pi.playlist_id=? ORDER BY pi.sort_order, pi.created_at`, [playlistId]);
    const ytTemplates = await ctx.all(ctx.db, `SELECT config_json FROM techplay_module_resources WHERE organization_id=? AND module_key='template' AND resource_type='youtube-video-showcase' AND status='ACTIVE'`, [orgId]);
    const ytByAsset = new Map();
    for (const row of ytTemplates) {
      try {
        const cfg = JSON.parse(row.config_json || '{}');
        if (cfg.renderedAssetId && cfg.youtubeVideoId) {
          ytByAsset.set(cfg.renderedAssetId, {
            video_id: cfg.youtubeVideoId,
            youtube_url: cfg.youtubeUrl || cfg.fields?.youtubeUrl || '',
            header_title: cfg.fields?.headerTitle || 'GOLS DA RODADA',
            badge_text: cfg.fields?.badgeText || '',
            video_title: cfg.fields?.videoTitle || '',
            category_label: cfg.fields?.categoryLabel || '',
            bg_color: cfg.backgroundColor || '#0B3B24',
            accent_color: cfg.accentColor || '#FACC15'
          });
        }
      } catch (_) {}
    }
    playlist.items.forEach((item) => {
      const raw = item.effective_schedule_json || item.schedule_json;
      item.schedule = raw ? (ctx.parseSchedule(raw) || (() => { try { return JSON.parse(raw); } catch (_) { return null; } })()) : null;
      delete item.schedule_json;
      delete item.effective_schedule_json;
      if (ytByAsset.has(item.media_asset_id)) item.youtube_showcase = ytByAsset.get(item.media_asset_id);
    });
    playlist.zone_fit = ctx.parseZoneFit(playlist.zone_fit_json); delete playlist.zone_fit_json;
    playlist.zone_positions = ctx.parseZonePositions(playlist.zone_position_json); delete playlist.zone_position_json;
    playlist.google_drive_sources = await ctx.all(ctx.db, `SELECT id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,created_at,updated_at
      FROM playlist_google_drive_sources WHERE playlist_id=? AND organization_id=? ORDER BY created_at`, [playlistId, orgId]);
    playlist.google_drive_instances = await ctx.all(ctx.db, `SELECT id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,sort_order,duration_seconds,schedule_json,created_at,updated_at
      FROM playlist_google_drive_instances WHERE playlist_id=? AND organization_id=? ORDER BY sort_order,created_at`, [playlistId, orgId]);
    playlist.google_drive_instances.forEach((entry) => { try { entry.schedule = entry.schedule_json ? JSON.parse(entry.schedule_json) : null; } catch (_) { entry.schedule = null; } });
    playlist.module_resources = await ctx.all(ctx.db, `SELECT pmr.id, pmr.playlist_id, pmr.resource_id, pmr.sort_order, pmr.duration_seconds,
      COALESCE(r.schedule_json,pmr.schedule_json) AS schedule_json,
      pmr.zone_id, pmr.created_at, pmr.updated_at, r.organization_id, r.module_key, r.resource_type, r.name, r.url, r.identifier, r.status, r.config_json
      FROM playlist_techplay_module_resources pmr
      JOIN techplay_module_resources r ON r.id=pmr.resource_id
      WHERE pmr.playlist_id=? AND pmr.organization_id=?
      ORDER BY pmr.sort_order, pmr.created_at`, [playlistId, orgId]);
    for (const resource of playlist.module_resources) {
      try { resource.schedule = resource.schedule_json ? JSON.parse(resource.schedule_json) : null; } catch (_) { resource.schedule = null; }
      try { resource.config = JSON.parse(resource.config_json || '{}'); } catch (_) { resource.config = {}; }
      if (resource.module_key === 'weather') {
        try { await ctx.refreshWeatherResource(resource); } catch (error) { resource.weather_error = error.message; }
        try { resource.config = JSON.parse(resource.config_json || '{}'); } catch (_) { resource.config = {}; }
      }
    }
    playlist.frame = playlist.module_resources.find((resource) => resource.module_key === 'frame' && resource.status === 'ACTIVE') || null;
    return playlist;
  }

  async function validateContentSchedule(req, res, orgId) {
    const body = req.body || {};
    const days = [...new Set(Array.isArray(body.days) ? body.days.map((day) => ctx.clean(day, 3).toLowerCase()) : [])];
    const allowedDays = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
    const rawDaySchedules = body.daySchedules && typeof body.daySchedules === 'object' && !Array.isArray(body.daySchedules) ? body.daySchedules : {};
    const daySchedules = {};
    const startDate = ctx.clean(body.startDate, 10) || null, endDate = ctx.clean(body.endDate, 10) || null;
    const startTime = ctx.clean(body.startTime, 5) || null, endTime = ctx.clean(body.endTime, 5) || null;
    const terminalIds = [...new Set(Array.isArray(body.terminalIds) ? body.terminalIds.map((idValue) => ctx.clean(idValue, 100)).filter(Boolean) : [])];
    const optionalLimit = (value) => value === null || value === undefined || String(value).trim() === '' ? null : Number(value);
    const maxPerHour = optionalLimit(body.maxPerHour), maxPerDay = optionalLimit(body.maxPerDay), maxPerMonth = optionalLimit(body.maxPerMonth);
    const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
    const validTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
    if (days.some((day) => !allowedDays.has(day))) { ctx.fail(res, 400, 'PLAYLIST_SCHEDULE_DAYS_INVALID', 'Selecione dias válidos da semana.'); return null; }
    for (const [day, value] of Object.entries(rawDaySchedules)) {
      if (!allowedDays.has(day) || !value || typeof value !== 'object') { ctx.fail(res, 400, 'PLAYLIST_SCHEDULE_DAY_HOURS_INVALID', 'Configure faixas de horário para dias válidos.'); return null; }
      const windows = Array.isArray(value) ? value : [value];
      const normalized = windows.map((window) => {
        if (!window || typeof window !== 'object' || Array.isArray(window)) return null;
        const dayStartTime = ctx.clean(window.startTime, 5) || null, dayEndTime = ctx.clean(window.endTime, 5) || null;
        if ((!dayStartTime && !dayEndTime) || (dayStartTime && !validTime(dayStartTime)) || (dayEndTime && !validTime(dayEndTime)) || (dayStartTime && dayEndTime && dayStartTime >= dayEndTime)) return null;
        return { startTime: dayStartTime, endTime: dayEndTime };
      });
      if (!normalized.length || normalized.some((window) => !window)) { ctx.fail(res, 400, 'PLAYLIST_SCHEDULE_DAY_HOURS_INVALID', 'Informe faixas válidas; o horário final deve ser posterior ao início.'); return null; }
      normalized.sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
      if (normalized.length > 1 && normalized.some((window) => !window.startTime || !window.endTime)) { ctx.fail(res, 400, 'PLAYLIST_SCHEDULE_DAY_HOURS_INVALID', 'Preencha início e fim em todas as faixas quando houver mais de uma.'); return null; }
      if (normalized.some((window, index) => index > 0 && normalized[index - 1].endTime && window.startTime && normalized[index - 1].endTime > window.startTime)) { ctx.fail(res, 400, 'PLAYLIST_SCHEDULE_DAY_HOURS_INVALID', 'As faixas de horário não podem se sobrepor.'); return null; }
      daySchedules[day] = normalized;
    }
    const effectiveDays = days.length ? days : Object.keys(daySchedules);
    if ((startDate && !validDate(startDate)) || (endDate && !validDate(endDate)) || (startDate && endDate && endDate < startDate)) { ctx.fail(res, 400, 'PLAYLIST_SCHEDULE_DATES_INVALID', 'Informe datas válidas; o término deve ser igual ou posterior ao início.'); return null; }
    if ((startTime && !validTime(startTime)) || (endTime && !validTime(endTime)) || (startTime && endTime && startTime >= endTime)) { ctx.fail(res, 400, 'PLAYLIST_SCHEDULE_TIMES_INVALID', 'Informe horários válidos; quando os dois forem preenchidos, o término deve ser posterior ao início.'); return null; }
    if (![ [maxPerHour, 60], [maxPerDay, 1000], [maxPerMonth, 30000] ].every(([value, maximum]) => value === null || (Number.isInteger(value) && value >= 1 && value <= maximum))) { ctx.fail(res, 400, 'PLAYLIST_SCHEDULE_LIMITS_INVALID', 'Deixe o limite vazio ou informe uma quantidade válida.'); return null; }
    if (terminalIds.length) {
      const terminals = await ctx.all(ctx.db, `SELECT id FROM terminals WHERE organization_id=? AND status='ACTIVE' AND id IN (${terminalIds.map(() => '?').join(',')})`, [orgId, ...terminalIds]);
      if (terminals.length !== terminalIds.length) { ctx.fail(res, 400, 'PLAYLIST_SCHEDULE_TERMINALS_INVALID', 'Uma ou mais telas não estão ativas nesta empresa. Atualize a lista e tente novamente.'); return null; }
    }
    if (!effectiveDays.length && !startDate && !endDate && !startTime && !endTime && !terminalIds.length && maxPerHour === null && maxPerDay === null && maxPerMonth === null) { ctx.fail(res, 400, 'PLAYLIST_SCHEDULE_RULE_REQUIRED', 'Defina ao menos uma regra, como dia, data ou horário.'); return null; }
    return { enabled: true, days: effectiveDays, daySchedules, startDate, endDate, startTime, endTime, terminalIds, maxPerHour, maxPerDay, maxPerMonth };
  }

  async function savePlaylistEntrySchedule(req, res, orgId, playlistId, entryType, itemId) {
    const playlist = await ctx.get(ctx.db, 'SELECT id FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
    if (!playlist) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    const target = entryType === 'item'
      ? await ctx.get(ctx.db, 'SELECT id,media_asset_id FROM playlist_items WHERE id=? AND playlist_id=?', [itemId, playlistId])
      : entryType === 'folder'
        ? await ctx.get(ctx.db, 'SELECT id FROM playlist_google_drive_instances WHERE id=? AND playlist_id=? AND organization_id=?', [itemId, playlistId, orgId])
        : entryType === 'module'
          ? await ctx.get(ctx.db, 'SELECT id FROM playlist_techplay_module_resources WHERE id=? AND playlist_id=? AND organization_id=?', [itemId, playlistId, orgId])
          : null;
    const table = entryType === 'item' ? 'playlist_items' : entryType === 'folder' ? 'playlist_google_drive_instances' : 'playlist_techplay_module_resources';
    const scopedWhere = entryType === 'item' ? 'id=? AND playlist_id=?' : 'id=? AND playlist_id=? AND organization_id=?';
    const scopedParams = entryType === 'item' ? [itemId, playlistId] : [itemId, playlistId, orgId];
    const entityLabel = entryType === 'folder' ? 'Agrupamento' : entryType === 'module' ? 'Conteúdo' : 'Item';
    if (!['item', 'folder', 'module'].includes(entryType)) return ctx.fail(res, 400, 'PLAYLIST_ENTRY_TYPE_INVALID', 'Tipo de conteúdo inválido.');
    if (!target) return ctx.fail(res, 404, 'PLAYLIST_ITEM_NOT_FOUND', `${entityLabel} não encontrado nesta playlist.`);
    if (req.method === 'DELETE') {
      if (entryType === 'item') {
        await ctx.run(ctx.db, 'UPDATE media_assets SET schedule_json=NULL,updated_at=? WHERE id=? AND organization_id=?', [ctx.nowIso(), target.media_asset_id, orgId]);
        await ctx.run(ctx.db, 'UPDATE playlist_items SET schedule_json=NULL,updated_at=? WHERE media_asset_id=?', [ctx.nowIso(), target.media_asset_id]);
      } else await ctx.run(ctx.db, `UPDATE ${table} SET schedule_json=NULL,updated_at=? WHERE ${scopedWhere}`, [ctx.nowIso(), ...scopedParams]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST_ITEM', itemId, 'PLAYLIST_ITEM_SCHEDULE_DELETED', null, { organizationId: orgId, playlistId, entryType });
      return ctx.ok(res, { deleted: true });
    }
    const schedule = await validateContentSchedule(req, res, orgId);
    if (!schedule) return undefined;
    if (entryType === 'item') {
      await ctx.run(ctx.db, 'UPDATE media_assets SET schedule_json=?,updated_at=? WHERE id=? AND organization_id=?', [JSON.stringify(schedule), ctx.nowIso(), target.media_asset_id, orgId]);
      await ctx.run(ctx.db, 'UPDATE playlist_items SET schedule_json=NULL,updated_at=? WHERE media_asset_id=?', [ctx.nowIso(), target.media_asset_id]);
    } else await ctx.run(ctx.db, `UPDATE ${table} SET schedule_json=?,updated_at=? WHERE ${scopedWhere}`, [JSON.stringify(schedule), ctx.nowIso(), ...scopedParams]);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST_ITEM', itemId, 'PLAYLIST_ITEM_SCHEDULE_UPDATED', null, { organizationId: orgId, playlistId, entryType, schedule });
    return ctx.ok(res, { schedule });
  }

  async function savePlaylistItemSchedule(req, res, orgId, playlistId, itemId) { return savePlaylistEntrySchedule(req, res, orgId, playlistId, 'item', itemId); }

  async function saveMediaAssetSchedule(req, res, orgId, assetId) {
    const asset = await ctx.get(ctx.db, 'SELECT id FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]);
    if (!asset) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada nesta empresa.');
    if (req.method === 'DELETE') {
      await ctx.run(ctx.db, 'UPDATE media_assets SET schedule_json=NULL,updated_at=? WHERE id=? AND organization_id=?', [ctx.nowIso(), assetId, orgId]);
      await ctx.run(ctx.db, 'UPDATE playlist_items SET schedule_json=NULL,updated_at=? WHERE media_asset_id=?', [ctx.nowIso(), assetId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_SCHEDULE_DELETED', null, { organizationId: orgId });
      return ctx.ok(res, { deleted: true });
    }
    const schedule = await validateContentSchedule(req, res, orgId);
    if (!schedule) return undefined;
    await ctx.run(ctx.db, 'UPDATE media_assets SET schedule_json=?,updated_at=? WHERE id=? AND organization_id=?', [JSON.stringify(schedule), ctx.nowIso(), assetId, orgId]);
    await ctx.run(ctx.db, 'UPDATE playlist_items SET schedule_json=NULL,updated_at=? WHERE media_asset_id=?', [ctx.nowIso(), assetId]);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_SCHEDULE_UPDATED', null, { organizationId: orgId, schedule });
    return ctx.ok(res, { schedule, asset: ctx.mediaPublic(await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=?', [assetId])) });
  }

  const GROUPING_EXCLUDED_MODULES = new Set(['frame', 'footer_preset', 'template_preset']);

  async function listPlayableGroupingResources(orgId) {
    const rows = await ctx.all(ctx.db, `SELECT id,module_key,resource_type,name,url,config_json,updated_at
      FROM techplay_module_resources
      WHERE organization_id=? AND status='ACTIVE'
      ORDER BY updated_at DESC, name COLLATE NOCASE`, [orgId]);
    return rows.filter((row) => !GROUPING_EXCLUDED_MODULES.has(String(row.module_key || '').toLowerCase())).map((row) => {
      const cfg = ctx.parseModuleConfig ? ctx.parseModuleConfig(row.config_json) : {};
      return {
        id: row.id,
        module_key: row.module_key,
        resource_type: row.resource_type,
        name: row.name,
        url: row.url || '',
        rendered_asset_id: cfg?.renderedAssetId || '',
        updated_at: row.updated_at
      };
    });
  }

  async function playlistGroupingRows(orgId) {
    const groups = await ctx.all(ctx.db, `SELECT g.*, COUNT(gi.media_asset_id) AS asset_count
      FROM playlist_groupings g LEFT JOIN playlist_grouping_items gi ON gi.grouping_id=g.id
      WHERE g.organization_id=? GROUP BY g.id ORDER BY g.name COLLATE NOCASE`, [orgId]);
    for (const group of groups) {
      group.items = await ctx.all(ctx.db, `SELECT gi.media_asset_id,gi.sort_order,gi.duration_seconds,ma.media_type,ma.original_filename,ma.mime_type,ma.size_bytes,ma.width,ma.height,ma.duration AS natural_duration
        FROM playlist_grouping_items gi JOIN media_assets ma ON ma.id=gi.media_asset_id WHERE gi.grouping_id=? ORDER BY gi.sort_order`, [group.id]);
      group.resources = await ctx.all(ctx.db, `SELECT gr.resource_id,gr.sort_order,gr.duration_seconds,r.module_key,r.resource_type,r.name,r.url
        FROM playlist_grouping_resources gr JOIN techplay_module_resources r ON r.id=gr.resource_id
        WHERE gr.grouping_id=? AND r.status='ACTIVE' ORDER BY gr.sort_order`, [group.id]);
      group.asset_count = group.items.length + group.resources.length;
    }
    return groups;
  }

  async function syncPlaylistGroupingInstances(orgId, groupingId, groupName, defaultDurationSeconds, items, resources = []) {
    const sourceId = `LOCAL_GROUPING:${groupingId}`;
    const instances = await ctx.all(ctx.db, 'SELECT * FROM playlist_google_drive_instances WHERE organization_id=? AND source_id=?', [orgId, sourceId]);
    for (const instance of instances) {
      const stamp = ctx.nowIso();
      await ctx.withTransaction(ctx.db, async () => {
        await ctx.run(ctx.db, 'UPDATE playlist_google_drive_instances SET source_name=?,updated_at=? WHERE id=?', [groupName, stamp, instance.id]);
        await ctx.run(ctx.db, 'UPDATE playlist_google_drive_sources SET source_name=?,updated_at=? WHERE playlist_id=? AND organization_id=? AND source_id=?', [groupName, stamp, instance.playlist_id, orgId, sourceId]);
        await ctx.run(ctx.db, 'DELETE FROM playlist_items WHERE playlist_id=? AND drive_folder_instance_id=?', [instance.playlist_id, instance.id]);
        let offset = 0;
        for (const item of items) {
          const duration = Number(instance.duration_seconds || defaultDurationSeconds || item.duration_seconds || (item.media_type === 'IMAGE' ? 10 : -1));
          await ctx.run(ctx.db, `INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`, [ctx.id(), instance.playlist_id, item.media_asset_id, instance.id, Number(instance.sort_order || 0) * 1000 + offset++, duration, 0, 'main', stamp, stamp]);
        }
        for (const resItem of resources) {
          const duration = Number(instance.duration_seconds || defaultDurationSeconds || resItem.duration_seconds || 15);
          await ctx.run(ctx.db, `INSERT OR IGNORE INTO playlist_techplay_module_resources(id,playlist_id,organization_id,resource_id,sort_order,duration_seconds,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)`, [ctx.id(), instance.playlist_id, orgId, resItem.resource_id, Number(instance.sort_order || 0) * 1000 + offset++, duration, 'main', stamp, stamp]);
        }
        await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, instance.playlist_id, orgId]);
      });
    }
  }

  async function savePlaylistGrouping(req, res, orgId, groupingId = '') {
    const name = ctx.clean(req.body.name, 140);
    if (!name) return ctx.fail(res, 400, 'INVALID_PLAYLIST_GROUPING', 'Informe o nome do agrupamento.');
    const defaultDurationSeconds = Math.max(0, Math.min(86400, Number(req.body.defaultDurationSeconds ?? req.body.default_duration_seconds) || 0));
    const requestedItems = Array.isArray(req.body.items) ? req.body.items : [];
    const requestedResources = Array.isArray(req.body.resources) ? req.body.resources : [];
    const assetIds = requestedItems.map((item) => ctx.clean(typeof item === 'string' ? item : item.mediaAssetId || item.media_asset_id, 100)).filter(Boolean);
    const resourceIds = requestedResources.map((item) => ctx.clean(typeof item === 'string' ? item : item.resourceId || item.resource_id, 100)).filter(Boolean);
    if (new Set(assetIds).size !== assetIds.length) return ctx.fail(res, 400, 'DUPLICATE_GROUPING_ASSET', 'Um arquivo não pode aparecer duas vezes no mesmo agrupamento.');
    if (new Set(resourceIds).size !== resourceIds.length) return ctx.fail(res, 400, 'DUPLICATE_GROUPING_RESOURCE', 'Um conteúdo não pode aparecer duas vezes no mesmo agrupamento.');
    const assets = assetIds.length ? await ctx.all(ctx.db, `SELECT id,media_type,duration FROM media_assets WHERE organization_id=? AND id IN (${assetIds.map(() => '?').join(',')})`, [orgId, ...assetIds]) : [];
    if (assets.length !== assetIds.length) return ctx.fail(res, 403, 'MEDIA_SCOPE_FORBIDDEN', 'Um arquivo selecionado pertence a outra empresa ou não está mais disponível.');
    if (assets.some((asset) => !['IMAGE', 'VIDEO', 'AUDIO'].includes(asset.media_type))) return ctx.fail(res, 400, 'MEDIA_TYPE_NOT_PLAYABLE', 'Agrupamentos aceitam imagens, vídeos, áudios e conteúdos reproduzíveis.');
    const resRows = resourceIds.length ? await ctx.all(ctx.db, `SELECT id,module_key FROM techplay_module_resources WHERE organization_id=? AND status='ACTIVE' AND id IN (${resourceIds.map(() => '?').join(',')})`, [orgId, ...resourceIds]) : [];
    if (resRows.length !== resourceIds.length) return ctx.fail(res, 403, 'RESOURCE_SCOPE_FORBIDDEN', 'Um conteúdo selecionado pertence a outra empresa ou não está mais disponível.');
    if (resRows.some((row) => GROUPING_EXCLUDED_MODULES.has(String(row.module_key || '').toLowerCase()))) return ctx.fail(res, 400, 'RESOURCE_NOT_PLAYABLE', 'Este tipo de recurso não pode ser adicionado ao agrupamento.');
    const assetById = new Map(assets.map((asset) => [asset.id, asset]));
    const items = assetIds.map((assetId, index) => {
      const requested = requestedItems[index];
      const duration = typeof requested === 'object' ? Number(requested.durationSeconds ?? requested.duration_seconds) || 0 : 0;
      return { media_asset_id: assetId, media_type: assetById.get(assetId).media_type, duration_seconds: duration };
    });
    const resources = resourceIds.map((resourceId, index) => {
      const requested = requestedResources[index];
      const duration = typeof requested === 'object' ? Number(requested.durationSeconds ?? requested.duration_seconds) || 0 : 0;
      return { resource_id: resourceId, duration_seconds: duration };
    });
    const stamp = ctx.nowIso();
    const idValue = groupingId || ctx.id();
    const existing = groupingId ? await ctx.get(ctx.db, 'SELECT * FROM playlist_groupings WHERE id=? AND organization_id=?', [groupingId, orgId]) : null;
    if (groupingId && !existing) return ctx.fail(res, 404, 'PLAYLIST_GROUPING_NOT_FOUND', 'Agrupamento não encontrado.');
    try {
      await ctx.withTransaction(ctx.db, async () => {
        if (existing) await ctx.run(ctx.db, 'UPDATE playlist_groupings SET name=?,default_duration_seconds=?,updated_at=? WHERE id=? AND organization_id=?', [name, defaultDurationSeconds, stamp, idValue, orgId]);
        else await ctx.run(ctx.db, 'INSERT INTO playlist_groupings(id,organization_id,name,default_duration_seconds,created_at,updated_at) VALUES(?,?,?,?,?,?)', [idValue, orgId, name, defaultDurationSeconds, stamp, stamp]);
        await ctx.run(ctx.db, 'DELETE FROM playlist_grouping_items WHERE grouping_id=?', [idValue]);
        for (const [index, item] of items.entries()) await ctx.run(ctx.db, 'INSERT INTO playlist_grouping_items(grouping_id,media_asset_id,sort_order,duration_seconds) VALUES(?,?,?,?)', [idValue, item.media_asset_id, index, item.duration_seconds]);
        await ctx.run(ctx.db, 'DELETE FROM playlist_grouping_resources WHERE grouping_id=?', [idValue]);
        for (const [index, resItem] of resources.entries()) await ctx.run(ctx.db, 'INSERT INTO playlist_grouping_resources(grouping_id,resource_id,sort_order,duration_seconds) VALUES(?,?,?,?)', [idValue, resItem.resource_id, index, resItem.duration_seconds]);
      });
    } catch (error) { if (String(error.message || '').includes('UNIQUE')) return ctx.fail(res, 409, 'PLAYLIST_GROUPING_EXISTS', 'Já existe um agrupamento com esse nome.'); throw error; }
    await syncPlaylistGroupingInstances(orgId, idValue, name, defaultDurationSeconds, items, resources);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST_GROUPING', idValue, existing ? 'PLAYLIST_GROUPING_UPDATED' : 'PLAYLIST_GROUPING_CREATED', existing?.name || null, { organizationId: orgId, name, assetCount: items.length + resources.length });
    return ctx.ok(res, { grouping: { id: idValue, organization_id: orgId, name, default_duration_seconds: defaultDurationSeconds, asset_count: items.length + resources.length, created_at: existing?.created_at || stamp, updated_at: stamp } });
  }

  async function duplicatePlaylistGrouping(req, res, orgId, groupingId) {
    const grouping = await ctx.get(ctx.db, 'SELECT * FROM playlist_groupings WHERE id=? AND organization_id=?', [groupingId, orgId]);
    if (!grouping) return ctx.fail(res, 404, 'PLAYLIST_GROUPING_NOT_FOUND', 'Agrupamento não encontrado.');
    let copyName = ctx.clean(req.body.name, 140) || `${grouping.name} (cópia)`;
    if (!req.body.name) {
      let suffix = 2;
      while (await ctx.get(ctx.db, 'SELECT id FROM playlist_groupings WHERE organization_id=? AND name=? COLLATE NOCASE', [orgId, copyName])) copyName = `${grouping.name} (cópia ${suffix++})`;
    }
    const copyId = ctx.id(), stamp = ctx.nowIso();
    try {
      await ctx.withTransaction(ctx.db, async () => {
        await ctx.run(ctx.db, 'INSERT INTO playlist_groupings(id,organization_id,name,default_duration_seconds,created_at,updated_at) VALUES(?,?,?,?,?,?)', [copyId, orgId, copyName, grouping.default_duration_seconds, stamp, stamp]);
        await ctx.run(ctx.db, 'INSERT INTO playlist_grouping_items(grouping_id,media_asset_id,sort_order,duration_seconds) SELECT ?,media_asset_id,sort_order,duration_seconds FROM playlist_grouping_items WHERE grouping_id=?', [copyId, groupingId]);
        await ctx.run(ctx.db, 'INSERT INTO playlist_grouping_resources(grouping_id,resource_id,sort_order,duration_seconds) SELECT ?,resource_id,sort_order,duration_seconds FROM playlist_grouping_resources WHERE grouping_id=?', [copyId, groupingId]);
      });
    } catch (error) { if (String(error.message || '').includes('UNIQUE')) return ctx.fail(res, 409, 'PLAYLIST_GROUPING_EXISTS', 'Já existe um agrupamento com esse nome.'); throw error; }
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST_GROUPING', copyId, 'PLAYLIST_GROUPING_DUPLICATED', null, { organizationId: orgId, sourceGroupingId: groupingId, name: copyName });
    const itemCount = Number((await ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM playlist_grouping_items WHERE grouping_id=?', [copyId]))?.count || 0)
      + Number((await ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM playlist_grouping_resources WHERE grouping_id=?', [copyId]))?.count || 0);
    return ctx.ok(res, { grouping: { id: copyId, organization_id: orgId, name: copyName, default_duration_seconds: grouping.default_duration_seconds, asset_count: itemCount, created_at: stamp, updated_at: stamp } });
  }

  async function deletePlaylistGrouping(req, res, orgId, groupingId) {
    const grouping = await ctx.get(ctx.db, 'SELECT * FROM playlist_groupings WHERE id=? AND organization_id=?', [groupingId, orgId]);
    if (!grouping) return ctx.fail(res, 404, 'PLAYLIST_GROUPING_NOT_FOUND', 'Agrupamento não encontrado.');
    const sourceId = `LOCAL_GROUPING:${groupingId}`;
    const instances = await ctx.all(ctx.db, 'SELECT id,playlist_id FROM playlist_google_drive_instances WHERE organization_id=? AND source_id=?', [orgId, sourceId]);
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      for (const instance of instances) {
        await ctx.run(ctx.db, 'DELETE FROM playlist_items WHERE playlist_id=? AND drive_folder_instance_id=?', [instance.playlist_id, instance.id]);
        await ctx.run(ctx.db, 'DELETE FROM playlist_google_drive_instances WHERE id=?', [instance.id]);
        await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, instance.playlist_id, orgId]);
      }
      await ctx.run(ctx.db, 'DELETE FROM playlist_google_drive_sources WHERE organization_id=? AND source_id=?', [orgId, sourceId]);
      await ctx.run(ctx.db, 'DELETE FROM playlist_groupings WHERE id=? AND organization_id=?', [groupingId, orgId]);
    });
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST_GROUPING', groupingId, 'PLAYLIST_GROUPING_DELETED', grouping.name, { organizationId: orgId, detachedPlaylistCount: instances.length });
    return ctx.ok(res, { deleted: true, detachedPlaylistCount: instances.length });
  }

  async function attachPlaylistGrouping(req, res, orgId, playlistId) {
    const groupingId = ctx.clean(req.body.groupingId || req.body.grouping_id, 100);
    const playlist = await ctx.get(ctx.db, 'SELECT id FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
    const grouping = await ctx.get(ctx.db, 'SELECT * FROM playlist_groupings WHERE id=? AND organization_id=?', [groupingId, orgId]);
    if (!playlist) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    if (!grouping) return ctx.fail(res, 404, 'PLAYLIST_GROUPING_NOT_FOUND', 'Agrupamento não encontrado.');
    const items = await ctx.all(ctx.db, `SELECT gi.media_asset_id,gi.duration_seconds,ma.media_type,ma.duration
      FROM playlist_grouping_items gi JOIN media_assets ma ON ma.id=gi.media_asset_id
      WHERE gi.grouping_id=? ORDER BY gi.sort_order,ma.created_at`, [groupingId]);
    const resources = await ctx.all(ctx.db, `SELECT gr.resource_id,gr.duration_seconds
      FROM playlist_grouping_resources gr JOIN techplay_module_resources r ON r.id=gr.resource_id
      WHERE gr.grouping_id=? AND r.status='ACTIVE' ORDER BY gr.sort_order`, [groupingId]);
    if (!items.length && !resources.length) return ctx.fail(res, 400, 'EMPTY_PLAYLIST_GROUPING', 'Adicione pelo menos um conteúdo ao agrupamento antes de colocá-lo na playlist.');
    const zoneId = await ctx.playlistTargetZoneId(orgId, playlistId, req.body.zoneId || req.body.zone_id);
    const sourceId = `LOCAL_GROUPING:${groupingId}`, instanceId = ctx.id(), stamp = ctx.nowIso();
    const sortOrder = Number((await ctx.get(ctx.db, 'SELECT COALESCE(MAX(sort_order),-1000) AS value FROM playlist_items WHERE playlist_id=?', [playlistId]))?.value ?? -1000) + 1000;
    const defaultDuration = Number(grouping.default_duration_seconds || 0);
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, 'INSERT OR IGNORE INTO playlist_google_drive_sources(id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', [ctx.id(), playlistId, orgId, sourceId, grouping.name, 'ALL', 0, 0, stamp, stamp]);
      await ctx.run(ctx.db, 'INSERT INTO playlist_google_drive_instances(id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,sort_order,duration_seconds,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', [instanceId, playlistId, orgId, sourceId, grouping.name, 'ALL', 0, 0, Math.floor(sortOrder / 1000), defaultDuration, stamp, stamp]);
      for (const [index, item] of items.entries()) {
        const duration = defaultDuration || Number(item.duration_seconds || (item.media_type === 'IMAGE' ? 10 : -1));
        await ctx.run(ctx.db, 'INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', [ctx.id(), playlistId, item.media_asset_id, instanceId, sortOrder + index, duration, 0, zoneId, stamp, stamp]);
      }
      for (const [index, resItem] of resources.entries()) {
        const duration = defaultDuration || Number(resItem.duration_seconds || 15);
        await ctx.run(ctx.db, 'INSERT OR IGNORE INTO playlist_techplay_module_resources(id,playlist_id,organization_id,resource_id,sort_order,duration_seconds,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', [ctx.id(), playlistId, orgId, resItem.resource_id, sortOrder + items.length + index, duration, zoneId, stamp, stamp]);
      }
      await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
    });
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_GROUPING_ATTACHED', null, { organizationId: orgId, groupingId, instanceId, itemCount: items.length + resources.length });
    return ctx.ok(res, { instanceId, playlistId, groupingId });
  }

  function normalizePlaybackMode(value, fallback = 'LOOP') { return String(value || fallback).toUpperCase() === 'RANDOM' ? 'RANDOM' : 'LOOP'; }

  function normalizePlaylistDuration(mediaType, requestedDuration, fallback) {
    const duration = requestedDuration === null || requestedDuration === undefined || requestedDuration === '' ? fallback : Number(requestedDuration);
    const valid = mediaType === 'VIDEO' || mediaType === 'AUDIO'
      ? duration === -1 || (Number.isFinite(duration) && duration > 0 && duration <= 86400)
      : Number.isFinite(duration) && duration > 0 && duration <= 86400;
    if (!valid) throw Object.assign(new Error('Duração inválida.'), { statusCode: 400, code: 'INVALID_DURATION' });
    return duration;
  }

  async function assertPlaylistItems(orgId, items, playlistId = null) {
    const normalized = Array.isArray(items) ? items : [];
    const ids = normalized.map((item) => ctx.clean(item.mediaAssetId || item.media_asset_id, 100)).filter(Boolean);
    if (ids.length !== normalized.length) throw Object.assign(new Error('Cada item precisa de um media asset válido.'), { statusCode: 400, code: 'MEDIA_REQUIRED' });
    let assets = [];
    if (ids.length) {
      const uniqueIds = [...new Set(ids)];
      assets = await ctx.all(ctx.db, `SELECT id, media_type, duration FROM media_assets WHERE organization_id=? AND id IN (${uniqueIds.map(() => '?').join(',')})`, [orgId, ...uniqueIds]);
      if (assets.length !== uniqueIds.length) throw Object.assign(new Error('Mídia fora do escopo da empresa.'), { statusCode: 403, code: 'MEDIA_SCOPE_FORBIDDEN' });
    }
    const assetsById = new Map(assets.map((asset) => [asset.id, asset]));
    if (assets.some((asset) => asset.media_type === 'FILE')) throw Object.assign(new Error('Este tipo de arquivo pode ser guardado na Biblioteca, mas ainda não pode ser reproduzido em uma playlist.'), { statusCode: 400, code: 'MEDIA_TYPE_NOT_PLAYABLE' });
    const folderInstanceIds = [...new Set(normalized.map((item) => ctx.clean(item.folderInstanceId || item.folder_instance_id, 120)).filter(Boolean))];
    const folderInstances = folderInstanceIds.length
      ? await ctx.all(ctx.db, `SELECT id,playlist_id,organization_id FROM playlist_google_drive_instances WHERE organization_id=? AND ${playlistId ? 'playlist_id=? AND ' : ''}id IN (${folderInstanceIds.map(() => '?').join(',')})`, playlistId ? [orgId, playlistId, ...folderInstanceIds] : [orgId, ...folderInstanceIds])
      : [];
    if (folderInstances.length !== folderInstanceIds.length) throw Object.assign(new Error('A pasta da playlist não pertence a esta playlist.'), { statusCode: 400, code: 'PLAYLIST_FOLDER_INSTANCE_INVALID' });
    const foldersById = new Map(folderInstances.map((folder) => [folder.id, folder]));
    const attachedFrame = playlistId ? await ctx.get(ctx.db, `SELECT r.config_json FROM playlist_techplay_module_resources pmr JOIN techplay_module_resources r ON r.id=pmr.resource_id WHERE pmr.playlist_id=? AND pmr.organization_id=? AND r.module_key='frame' AND r.status='ACTIVE' LIMIT 1`, [playlistId, orgId]) : null;
    if (attachedFrame && assets.some((asset) => asset.media_type === 'AUDIO')) throw Object.assign(new Error('Áudio MP3 pode ser usado em playlists de sequência, mas não em regiões de diagramação.'), { statusCode: 400, code: 'AUDIO_FRAME_UNSUPPORTED' });
    let frameZones = null;
    if (attachedFrame) { try { frameZones = JSON.parse(attachedFrame.config_json || '{}').zones || null; } catch (_) { frameZones = null; } }
    const playableFrameZones = Array.isArray(frameZones) ? frameZones.filter((zone) => String(zone?.id || '').toLowerCase() !== 'footer') : null;
    const defaultPlayableZoneId = playableFrameZones?.[0]?.id || 'main';
    return normalized.map((item, index) => {
      const asset = assetsById.get(ids[index]);
      const requestedDuration = item.durationSeconds ?? item.duration_seconds;
      const duration = normalizePlaylistDuration(asset?.media_type, requestedDuration, ['VIDEO', 'AUDIO'].includes(asset?.media_type) ? -1 : 10);
      const folderInstanceId = ctx.clean(item.folderInstanceId || item.folder_instance_id, 120) || null;
      const requestedZoneId = ctx.clean(item.zoneId || item.zone_id, 60) || defaultPlayableZoneId;
      const zoneId = requestedZoneId.toLowerCase() === 'footer' || (playableFrameZones?.length && !playableFrameZones.some((zone) => zone.id === requestedZoneId)) ? defaultPlayableZoneId : requestedZoneId;
      const rawProgress = item.showProgressBar !== undefined ? item.showProgressBar : item.show_progress_bar;
      const showProgressBar = rawProgress === undefined || rawProgress === null || rawProgress === '' ? null : (ctx.normalizeBooleanFlag(rawProgress, false) ? 1 : 0);
      return { id: ctx.clean(item.mediaAssetId || item.media_asset_id, 100), playlistItemId: ctx.clean(item.playlistItemId || item.playlist_item_id, 100) || null, folderInstanceId, zoneId, sortOrder: Number.isInteger(Number(item.sortOrder ?? item.sort_order)) ? Number(item.sortOrder ?? item.sort_order) : index, duration, muted: ctx.normalizeBooleanFlag(item.muted, false) ? 1 : 0, volume: item.volumePercent != null || item.volume_percent != null ? (Number.isFinite(Number(item.volumePercent ?? item.volume_percent)) ? Math.max(0, Math.min(100, Math.round(Number(item.volumePercent ?? item.volume_percent)))) : null) : null, showProgressBar };
    });
  }

  async function saveItemSchedule(req, res, orgId) {
    const { playlistId, itemId } = req.params;
    const item = await ctx.get(ctx.db, 'SELECT pi.id FROM playlist_items pi JOIN playlists p ON p.id=pi.playlist_id WHERE pi.id=? AND p.id=? AND p.organization_id=?', [itemId, playlistId, orgId]);
    if (!item) return ctx.fail(res, 404, 'PLAYLIST_ITEM_NOT_FOUND', 'Mídia não encontrada nesta playlist.');
    let schedule;
    try { schedule = ctx.normalizeSchedule(req.body || {}); }
    catch (error) { return ctx.fail(res, error.statusCode || 400, error.code || 'INVALID_SCHEDULE', error.message); }
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, 'UPDATE playlist_items SET schedule_json=?,updated_at=? WHERE id=?', [schedule ? JSON.stringify(schedule) : null, stamp, itemId]);
      await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=?', [stamp, playlistId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_ITEM_SCHEDULED', null, { organizationId: orgId, itemId, schedule });
    });
    return ctx.ok(res, { schedule });
  }

  async function createPlaylistForOrganization(req, res, orgId) {
    const org = await ctx.organizationExists(orgId); if (!org) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const name = ctx.clean(req.body.name, 160); if (!name) return ctx.fail(res, 400, 'INVALID_PLAYLIST', 'Informe o nome da playlist.');
    const stamp = ctx.nowIso(); const playlistId = ctx.id(); const playbackMode = normalizePlaybackMode(req.body.playbackMode ?? req.body.playback_mode);
    const showProgressBar = ctx.normalizeBooleanFlag(req.body.showProgressBar ?? req.body.show_progress_bar, false) ? 1 : 0;
    try {
      const items = await assertPlaylistItems(orgId, req.body.items);
      await ctx.withTransaction(ctx.db, async () => {
        await ctx.run(ctx.db, `INSERT INTO playlists(id,organization_id,name,description,playback_mode,show_progress_bar,status,version,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?, 'ACTIVE',1,?,?,?)`, [playlistId, orgId, name, ctx.clean(req.body.description, 500) || null, playbackMode, showProgressBar, req.session.user.id, stamp, stamp]);
        for (const item of items) await ctx.run(ctx.db, `INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,volume_percent,zone_id,show_progress_bar,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, [ctx.id(), playlistId, item.id, item.folderInstanceId, item.sortOrder, item.duration, item.muted, item.volume ?? 100, item.zoneId, item.showProgressBar, stamp, stamp]);
        await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_CREATED', null, { organizationId: orgId, itemCount: items.length });
      });
      return ctx.ok(res, { playlist: await playlistDetail(orgId, playlistId) });
    } catch (error) { return ctx.fail(res, error.statusCode || 500, error.code || 'PLAYLIST_CREATE_FAILED', error.message || 'Não foi possível criar a playlist.'); }
  }

  async function updatePlaylistForOrganization(req, res, orgId, playlistId) {
    const current = await playlistDetail(orgId, playlistId); if (!current) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    const name = ctx.clean(req.body.name ?? current.name, 160); if (!name) return ctx.fail(res, 400, 'INVALID_PLAYLIST', 'Informe o nome da playlist.');
    try {
      const items = await assertPlaylistItems(orgId, req.body.items ?? current.items, playlistId);
      let moduleItems = null;
      let removedModuleItems = [];
      if (req.body.removedModuleItemIds !== undefined) {
        const ids = req.body.removedModuleItemIds;
        if (!Array.isArray(ids) || ids.length > 1000 || ids.some((id) => typeof id !== 'string' || !id || id.length > 120) || new Set(ids).size !== ids.length) {
          throw Object.assign(new Error('A ordem dos conteúdos associados é inválida.'), { statusCode: 400, code: 'PLAYLIST_MODULE_ITEMS_INVALID' });
        }
        if (ids.length) {
          removedModuleItems = await ctx.all(ctx.db, `SELECT id,resource_id FROM playlist_techplay_module_resources
            WHERE playlist_id=? AND organization_id=? AND id IN (${ids.map(() => '?').join(',')})`, [playlistId, orgId, ...ids]);
          if (removedModuleItems.length !== ids.length) throw Object.assign(new Error('Um conteúdo associado não pertence a esta playlist.'), { statusCode: 400, code: 'PLAYLIST_MODULE_ITEM_SCOPE_INVALID' });
        }
      }
      if (req.body.moduleResources !== undefined) {
        if (!Array.isArray(req.body.moduleResources)) throw Object.assign(new Error('A ordem dos conteúdos associados é inválida.'), { statusCode: 400, code: 'PLAYLIST_MODULE_ITEMS_INVALID' });
        const moduleZones = (current.frame?.config?.zones || []).filter((zone) => zone?.id && String(zone.id).toLowerCase() !== 'footer');
        moduleItems = req.body.moduleResources.map((entry) => {
          const requestedZone = ctx.clean(entry?.zoneId ?? entry?.zone_id, 100);
          const zoneId = moduleZones.length ? (moduleZones.some((zone) => zone.id === requestedZone) ? requestedZone : moduleZones[0].id) : requestedZone || 'main';
          return { id: ctx.clean(entry?.id, 120), sortOrder: Number(entry?.sortOrder ?? entry?.sort_order), zoneId };
        });
        if (moduleItems.some((entry) => !entry.id || !Number.isSafeInteger(entry.sortOrder) || entry.sortOrder < 0 || entry.sortOrder > 2000000000)
          || new Set(moduleItems.map((entry) => entry.id)).size !== moduleItems.length) {
          throw Object.assign(new Error('A ordem dos conteúdos associados é inválida.'), { statusCode: 400, code: 'PLAYLIST_MODULE_ITEMS_INVALID' });
        }
        const requestedIds = moduleItems.map((entry) => entry.id);
        const existingModuleItems = requestedIds.length ? await ctx.all(ctx.db, `SELECT id FROM playlist_techplay_module_resources
          WHERE playlist_id=? AND organization_id=? AND id IN (${requestedIds.map(() => '?').join(',')})`, [playlistId, orgId, ...requestedIds]) : [];
        if (existingModuleItems.length !== requestedIds.length) throw Object.assign(new Error('Um conteúdo associado não pertence a esta playlist.'), { statusCode: 400, code: 'PLAYLIST_MODULE_ITEM_SCOPE_INVALID' });
      }
      const matchedCurrentItemIds = new Set();
      const reservedItemIds = new Set(items.map((item) => item.playlistItemId).filter(Boolean));
      const playlistItems = items.map((item) => {
        const existing = current.items.find((candidate) => !matchedCurrentItemIds.has(candidate.id)
          && (item.playlistItemId ? candidate.id === item.playlistItemId : !reservedItemIds.has(candidate.id) && candidate.media_asset_id === item.id && (candidate.drive_folder_instance_id || null) === (item.folderInstanceId || null)));
        if (item.playlistItemId && !existing) throw Object.assign(new Error('Um item informado não pertence a esta playlist.'), { statusCode: 400, code: 'PLAYLIST_ITEM_SCOPE_INVALID' });
        if (existing) matchedCurrentItemIds.add(existing.id);
        return { ...item, volume: item.volume ?? existing?.volume_percent ?? 100, playlistItemId: existing?.id || ctx.id() };
      });
      const playbackMode = normalizePlaybackMode(req.body.playbackMode ?? req.body.playback_mode, current.playback_mode);
      const rawPlaylistProgress = req.body.showProgressBar !== undefined ? req.body.showProgressBar : req.body.show_progress_bar;
      const showProgressBar = rawPlaylistProgress !== undefined
        ? (ctx.normalizeBooleanFlag(rawPlaylistProgress, false) ? 1 : 0)
        : (Number(current.show_progress_bar) === 1 ? 1 : 0);
      const stamp = ctx.nowIso();
      await ctx.withTransaction(ctx.db, async () => {
        if (req.body.expectedVersion !== undefined) {
          const latest = await ctx.get(ctx.db, 'SELECT version FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
          if (!latest || Number(latest.version) !== Number(req.body.expectedVersion)) {
            throw Object.assign(new Error('A playlist foi alterada em outra sessão. Recarregue antes de salvar.'), { statusCode: 409, code: 'PLAYLIST_VERSION_CONFLICT' });
          }
        }
        await ctx.run(ctx.db, 'UPDATE playlists SET name=?,description=?,playback_mode=?,show_progress_bar=?,version=version+1,updated_at=? WHERE id=? AND organization_id=?', [name, ctx.clean(req.body.description ?? current.description, 500) || null, playbackMode, showProgressBar, stamp, playlistId, orgId]);
        if (req.body.items !== undefined) {
          const retainedIds = [];
          for (const item of playlistItems) {
            retainedIds.push(item.playlistItemId);
            if (matchedCurrentItemIds.has(item.playlistItemId)) {
              await ctx.run(ctx.db, `UPDATE playlist_items SET drive_folder_instance_id=?,sort_order=?,duration_seconds=?,muted=?,volume_percent=?,zone_id=?,show_progress_bar=?,updated_at=? WHERE id=? AND playlist_id=?`, [item.folderInstanceId, item.sortOrder, item.duration, item.muted, item.volume, item.zoneId, item.showProgressBar, stamp, item.playlistItemId, playlistId]);
            } else {
              await ctx.run(ctx.db, `INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,volume_percent,zone_id,show_progress_bar,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, [item.playlistItemId, playlistId, item.id, item.folderInstanceId, item.sortOrder, item.duration, item.muted, item.volume, item.zoneId, item.showProgressBar, stamp, stamp]);
            }
          }
          if (retainedIds.length) await ctx.run(ctx.db, `DELETE FROM playlist_items WHERE playlist_id=? AND id NOT IN (${retainedIds.map(() => '?').join(',')})`, [playlistId, ...retainedIds]);
          else await ctx.run(ctx.db, 'DELETE FROM playlist_items WHERE playlist_id=?', [playlistId]);
          if (Array.isArray(req.body.folderInstances)) {
            const folderInstances = req.body.folderInstances
              .map((folder) => ({ id: ctx.clean(folder.id || folder.instanceId || folder.instance_id, 120), sourceName: ctx.clean(folder.sourceName || folder.source_name, 140), playbackMode: ctx.normalizeDrivePlaylistPlaybackMode(folder.playbackMode || folder.playback_mode), itemsPerTurn: ctx.normalizeDriveItemsPerTurn(folder.itemsPerTurn ?? folder.items_per_turn, 0), muted: ctx.normalizeBooleanFlag(folder.muted) ? 1 : 0, sortOrder: Number.isInteger(Number(folder.sortOrder ?? folder.sort_order)) ? Number(folder.sortOrder ?? folder.sort_order) : 0, durationSeconds: Math.max(0, Math.min(86400, Number(folder.durationSeconds ?? folder.duration_seconds) || 0)) }))
              .filter((folder) => folder.id);
            const folderIds = folderInstances.map((folder) => folder.id);
            const existingFolders = folderIds.length ? await ctx.all(ctx.db, `SELECT id,source_id FROM playlist_google_drive_instances WHERE playlist_id=? AND organization_id=? AND id IN (${folderIds.map(() => '?').join(',')})`, [playlistId, orgId, ...folderIds]) : [];
            const existingFolderIds = new Set(existingFolders.map((folder) => folder.id));
            if (existingFolderIds.size !== folderIds.length) throw Object.assign(new Error('Uma pasta da playlist não foi encontrada.'), { statusCode: 400, code: 'PLAYLIST_FOLDER_INSTANCE_INVALID' });
            const sourceByFolderId = new Map(existingFolders.map((folder) => [folder.id, folder.source_id]));
            for (const folder of folderInstances) {
              await ctx.run(ctx.db, 'UPDATE playlist_google_drive_instances SET source_name=?,playback_mode=?,items_per_turn=?,muted=?,sort_order=?,duration_seconds=?,updated_at=? WHERE id=? AND playlist_id=? AND organization_id=?', [folder.sourceName || 'Pasta da playlist', folder.playbackMode, folder.itemsPerTurn, folder.muted, folder.sortOrder, folder.durationSeconds, stamp, folder.id, playlistId, orgId]);
              if (folder.durationSeconds === 0 && String(sourceByFolderId.get(folder.id) || '').startsWith('LOCAL_GROUPING:')) {
                await ctx.run(ctx.db, `UPDATE playlist_items SET duration_seconds=COALESCE(
                  (SELECT NULLIF(g.default_duration_seconds,0) FROM playlist_groupings g WHERE g.id=?),
                  (SELECT NULLIF(gi.duration_seconds,0) FROM playlist_grouping_items gi WHERE gi.grouping_id=? AND gi.media_asset_id=playlist_items.media_asset_id),
                  (SELECT CASE WHEN ma.media_type='IMAGE' THEN 10 WHEN COALESCE(ma.duration,0)>0 THEN ma.duration ELSE -1 END FROM media_assets ma WHERE ma.id=playlist_items.media_asset_id)
                ),updated_at=? WHERE playlist_id=? AND drive_folder_instance_id=?`, [String(sourceByFolderId.get(folder.id)).slice('LOCAL_GROUPING:'.length), String(sourceByFolderId.get(folder.id)).slice('LOCAL_GROUPING:'.length), stamp, playlistId, folder.id]);
              }
            }
            if (folderIds.length) await ctx.run(ctx.db, `DELETE FROM playlist_google_drive_instances WHERE playlist_id=? AND organization_id=? AND id NOT IN (${folderIds.map(() => '?').join(',')})`, [playlistId, orgId, ...folderIds]);
            else await ctx.run(ctx.db, 'DELETE FROM playlist_google_drive_instances WHERE playlist_id=? AND organization_id=?', [playlistId, orgId]);
            await ctx.run(ctx.db, `DELETE FROM playlist_items
              WHERE playlist_id=? AND drive_folder_instance_id IS NOT NULL
              AND NOT EXISTS (
                SELECT 1 FROM playlist_google_drive_instances pgi
                WHERE pgi.id=playlist_items.drive_folder_instance_id
                  AND pgi.playlist_id=playlist_items.playlist_id
                  AND pgi.organization_id=?
              )`, [playlistId, orgId]);
          }
          await ctx.run(ctx.db, `DELETE FROM playlist_google_drive_sources
            WHERE playlist_id=? AND organization_id=?
            AND NOT EXISTS (SELECT 1 FROM playlist_google_drive_instances pgi WHERE pgi.playlist_id=playlist_google_drive_sources.playlist_id AND pgi.organization_id=playlist_google_drive_sources.organization_id AND pgi.source_id=playlist_google_drive_sources.source_id)
            AND NOT EXISTS (
              SELECT 1 FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id
              WHERE pi.playlist_id=playlist_google_drive_sources.playlist_id
                AND ma.organization_id=playlist_google_drive_sources.organization_id
                AND ma.source_type='GOOGLE_DRIVE'
                AND ma.remote_source_id=playlist_google_drive_sources.source_id
            )`, [playlistId, orgId]);
        }
        if (moduleItems) {
          for (const entry of moduleItems) await ctx.run(ctx.db, 'UPDATE playlist_techplay_module_resources SET sort_order=?,zone_id=?,updated_at=? WHERE id=? AND playlist_id=? AND organization_id=?', [entry.sortOrder, entry.zoneId, stamp, entry.id, playlistId, orgId]);
        }
        for (const entry of removedModuleItems) {
          await ctx.run(ctx.db, 'DELETE FROM playlist_techplay_module_resources WHERE id=? AND playlist_id=? AND organization_id=?', [entry.id, playlistId, orgId]);
          const remaining = await ctx.get(ctx.db, 'SELECT id FROM playlist_techplay_module_resources WHERE playlist_id=? AND organization_id=? AND resource_id=?', [playlistId, orgId, entry.resource_id]);
          if (!remaining) await ctx.run(ctx.db, 'DELETE FROM playlist_items WHERE id IN (SELECT playlist_item_id FROM playlist_music_resource_items WHERE playlist_id=? AND resource_id=?) AND playlist_id=?', [playlistId, entry.resource_id, playlistId]);
        }
        await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_UPDATED', null, { organizationId: orgId, itemCount: items.length });
      });
      return ctx.ok(res, { playlist: await playlistDetail(orgId, playlistId) });
    } catch (error) { return ctx.fail(res, error.statusCode || 500, error.code || 'PLAYLIST_UPDATE_FAILED', error.message || 'Não foi possível atualizar a playlist.'); }
  }

  async function clearPlaylistContents(req, res, orgId, playlistId) {
    const playlist = await ctx.get(ctx.db, 'SELECT id FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
    if (!playlist) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, 'DELETE FROM playlist_music_resource_items WHERE playlist_id=?', [playlistId]);
      await ctx.run(ctx.db, 'DELETE FROM playlist_items WHERE playlist_id=?', [playlistId]);
      await ctx.run(ctx.db, 'DELETE FROM playlist_google_drive_instances WHERE playlist_id=? AND organization_id=?', [playlistId, orgId]);
      await ctx.run(ctx.db, 'DELETE FROM playlist_google_drive_sources WHERE playlist_id=? AND organization_id=?', [playlistId, orgId]);
      // Keep the diagram attached, removing all playable module associations.
      await ctx.run(ctx.db, `DELETE FROM playlist_techplay_module_resources WHERE playlist_id=? AND organization_id=?
        AND resource_id IN (SELECT id FROM techplay_module_resources WHERE organization_id=? AND module_key<>'frame')`, [playlistId, orgId, orgId]);
      await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_CONTENTS_CLEARED', null, { organizationId: orgId });
    });
    return ctx.ok(res, { cleared: true });
  }

  async function duplicatePlaylistForOrganization(req, res, orgId, playlistId) {
    const source = await playlistDetail(orgId, playlistId); if (!source) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    const newId = ctx.id(); const stamp = ctx.nowIso(); const name = ctx.clean(req.body.name, 160) || `${source.name} (cópia)`; const playbackMode = normalizePlaybackMode(req.body.playbackMode ?? req.body.playback_mode, source.playback_mode);
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, `INSERT INTO playlists(id,organization_id,name,description,playback_mode,show_progress_bar,status,version,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?, 'ACTIVE',1,?,?,?)`, [newId, orgId, name, source.description || null, playbackMode, Number(source.show_progress_bar) === 1 ? 1 : 0, req.session.user.id, stamp, stamp]);
      const folderInstanceIds = new Map();
      for (const folder of (source.google_drive_instances || [])) {
        const newFolderId = ctx.id();
        folderInstanceIds.set(folder.id, newFolderId);
        await ctx.run(ctx.db, 'INSERT INTO playlist_google_drive_instances(id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,sort_order,duration_seconds,schedule_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', [newFolderId, newId, orgId, folder.source_id, folder.source_name, ctx.normalizeDrivePlaylistPlaybackMode(folder.playback_mode), ctx.normalizeDriveItemsPerTurn(folder.items_per_turn), ctx.normalizeBooleanFlag(folder.muted) ? 1 : 0, Number(folder.sort_order || 0), Number(folder.duration_seconds || 0), folder.schedule_json || null, stamp, stamp]);
      }
      for (const item of source.items) await ctx.run(ctx.db, `INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,volume_percent,zone_id,show_progress_bar,created_at,updated_at,schedule_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`, [ctx.id(), newId, item.media_asset_id, folderInstanceIds.get(item.drive_folder_instance_id) || null, item.sort_order, item.duration_seconds, ctx.normalizeBooleanFlag(item.muted) ? 1 : 0, item.volume_percent ?? 100, item.zone_id || 'main', item.show_progress_bar === null || item.show_progress_bar === undefined ? null : (Number(item.show_progress_bar) === 1 ? 1 : 0), stamp, stamp, item.schedule ? JSON.stringify(item.schedule) : null]);
      if (source.zone_positions) await ctx.run(ctx.db, 'UPDATE playlists SET zone_position_json=? WHERE id=?', [JSON.stringify(source.zone_positions), newId]);
      if (source.zone_fit) await ctx.run(ctx.db, 'UPDATE playlists SET zone_fit_json=? WHERE id=?', [JSON.stringify(source.zone_fit), newId]);
      for (const resource of source.module_resources || []) if (resource.module_key !== 'frame') await ctx.run(ctx.db, `INSERT INTO playlist_techplay_module_resources(id,playlist_id,organization_id,resource_id,sort_order,duration_seconds,zone_id,schedule_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`, [ctx.id(), newId, orgId, resource.resource_id, resource.sort_order, resource.duration_seconds, resource.zone_id || 'main', resource.schedule_json || null, stamp, stamp]);
      if (source.frame) await ctx.run(ctx.db, `INSERT INTO playlist_techplay_module_resources(id,playlist_id,organization_id,resource_id,sort_order,duration_seconds,schedule_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)`, [ctx.id(), newId, orgId, source.frame.resource_id, Number((await ctx.get(ctx.db, 'SELECT COALESCE(MAX(sort_order),-1)+1 AS next_order FROM playlist_techplay_module_resources WHERE playlist_id=?', [newId]))?.next_order || 0), 0, source.frame.schedule_json || null, stamp, stamp]);
      const driveSources = await ctx.all(ctx.db, 'SELECT source_id,source_name,playback_mode,items_per_turn,muted FROM playlist_google_drive_sources WHERE playlist_id=? AND organization_id=?', [source.id, orgId]);
      for (const driveSource of driveSources) await ctx.run(ctx.db, 'INSERT INTO playlist_google_drive_sources(id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', [ctx.id(), newId, orgId, driveSource.source_id, driveSource.source_name, ctx.normalizeDrivePlaylistPlaybackMode(driveSource.playback_mode), ctx.normalizeDriveItemsPerTurn(driveSource.items_per_turn), ctx.normalizeBooleanFlag(driveSource.muted) ? 1 : 0, stamp, stamp]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', newId, 'PLAYLIST_CREATED', null, { organizationId: orgId, duplicatedFrom: source.id });
    });
    return ctx.ok(res, { playlist: await playlistDetail(orgId, newId) });
  }

  async function deletePlaylistForOrganization(req, res, orgId, playlistId) {
    const playlist = await playlistDetail(orgId, playlistId); if (!playlist) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    await ctx.withTransaction(ctx.db, async () => {
      // As linhas (mesmo inativas) seguram a playlist pela chave estrangeira.
      await ctx.run(ctx.db, 'DELETE FROM terminal_playlist_assignments WHERE playlist_id=? AND organization_id=?', [playlistId, orgId]);
      await ctx.run(ctx.db, 'DELETE FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_DELETED', null, { organizationId: orgId });
    });
    return ctx.ok(res, { deleted: true, playlistId });
  }

  async function addMediaAssetToPlaylist(req, res, orgId, assetId) {
    let asset = await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=?', [assetId]);
    if (!asset) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    if (asset.media_type === 'FILE') return ctx.fail(res, 400, 'MEDIA_TYPE_NOT_PLAYABLE', 'Este tipo de arquivo pode ser guardado na Biblioteca, mas ainda não pode ser reproduzido em uma playlist.');
    if (asset.organization_id !== orgId) {
      if (req.session.user?.role !== 'SUPER_ADMIN') return ctx.fail(res, 403, 'MEDIA_SCOPE_FORBIDDEN', 'Mídia fora do escopo da empresa.');
      try { asset = await ctx.importMediaAssetToOrganization(asset, orgId, req.session.user); } catch (error) { return ctx.fail(res, error.statusCode || 500, error.code || 'MEDIA_IMPORT_FAILED', error.message || 'Não foi possível importar a mídia.'); }
    }
    const playlistId = ctx.clean(req.body.playlistId, 100); const playlist = await ctx.get(ctx.db, 'SELECT id, name FROM playlists WHERE id=? AND organization_id=? AND status=\'ACTIVE\'', [playlistId, orgId]); if (!playlist) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    const existingItem = await ctx.get(ctx.db, 'SELECT id,zone_id FROM playlist_items WHERE playlist_id=? AND media_asset_id=?', [playlistId, asset.id]);
    const zoneId = await ctx.playlistTargetZoneId(orgId, playlistId, req.body.zoneId || req.body.zone_id);
    if (existingItem) {
      if (req.body.preserveExisting === true) return ctx.ok(res, { attached: false, alreadyAttached: true, playlistId, assetId: asset.id, zoneId: existingItem.zone_id });
      if (existingItem.zone_id !== zoneId) {
        const stamp = ctx.nowIso();
        await ctx.run(ctx.db, 'UPDATE playlist_items SET zone_id=?,updated_at=? WHERE id=? AND playlist_id=?', [zoneId, stamp, existingItem.id, playlistId]);
        await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      }
      return ctx.ok(res, { attached: false, alreadyAttached: true, playlistId, assetId: asset.id, zoneId });
    }
    const requestedDuration = req.body.durationSeconds ?? req.body.duration_seconds;
    let duration;
    try { duration = normalizePlaylistDuration(asset.media_type, requestedDuration, ['VIDEO', 'AUDIO'].includes(asset.media_type) ? -1 : 10); } catch (error) { return ctx.fail(res, error.statusCode || 400, error.code || 'INVALID_DURATION', error.message || 'Duração inválida.'); }
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, 'UPDATE playlist_items SET sort_order=sort_order+1,updated_at=? WHERE playlist_id=?', [stamp, playlistId]);
      await ctx.run(ctx.db, 'INSERT INTO playlist_items(id,playlist_id,media_asset_id,sort_order,duration_seconds,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)', [ctx.id(), playlistId, asset.id, 0, duration, zoneId, stamp, stamp]);
      await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=?', [stamp, playlistId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'MEDIA_ASSET_ADDED_TO_PLAYLIST', null, { organizationId: orgId, mediaAssetId: asset.id, sourceMediaAssetId: asset.id === assetId ? null : assetId });
    });
    return ctx.ok(res, { playlist: await playlistDetail(orgId, playlistId), importedAssetId: asset.id });
  }

  const wasDeleted = async (organizationId, entityId, action) => {
    const log = await ctx.get(ctx.db, 'SELECT metadata FROM audit_logs WHERE entity_id=? AND action=? LIMIT 1', [entityId, action]);
    try { return Boolean(log) && JSON.parse(log.metadata || '{}').organizationId === organizationId; } catch (_) { return false; }
  };

  // Playlist que a tela já teve e que foi trocada ou excluída: a exibição aconteceu e precisa entrar no comprovante.
  async function formerPlaylist(terminal, playlistId) {
    if (!playlistId) return null;
    const playlist = await ctx.get(ctx.db, 'SELECT organization_id,name FROM playlists WHERE id=?', [playlistId]);
    if (playlist) {
      const assigned = playlist.organization_id === terminal.organization_id && await ctx.get(ctx.db, 'SELECT id FROM terminal_playlist_assignments WHERE terminal_id=? AND playlist_id=? LIMIT 1', [terminal.terminal_id, playlistId]);
      return assigned ? { playlist_id: playlistId, playlist_name: playlist.name } : null;
    }
    const previous = await ctx.get(ctx.db, 'SELECT playlist_name FROM playback_events WHERE terminal_id=? AND playlist_id=? ORDER BY played_at DESC LIMIT 1', [terminal.terminal_id, playlistId]);
    if (!previous && !(await wasDeleted(terminal.organization_id, playlistId, 'PLAYLIST_DELETED'))) return null;
    return { playlist_id: playlistId, playlist_name: previous?.playlist_name || null };
  }

  // Mídia da empresa que saiu da playlist ou foi excluída da biblioteca.
  async function formerMedia(organizationId, mediaAssetId) {
    const media = await ctx.get(ctx.db, 'SELECT organization_id,media_type,original_filename FROM media_assets WHERE id=?', [mediaAssetId]);
    if (media) return media.organization_id === organizationId ? media : null;
    const previous = await ctx.get(ctx.db, 'SELECT media_type,media_original_filename AS original_filename FROM playback_events WHERE media_asset_id=? AND organization_id=? ORDER BY played_at DESC LIMIT 1', [mediaAssetId, organizationId]);
    if (previous) return previous;
    return await wasDeleted(organizationId, mediaAssetId, 'MEDIA_ASSET_DELETED') ? { media_type: null, original_filename: null } : null;
  }

  async function recordSinglePlaybackEvent(terminal, deviceUuid, payload = {}) {
    const playedAt = payload.playedAt || payload.played_at || ctx.nowIso();
    const parsed = new Date(playedAt);
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() > Date.now() + 5 * 60 * 1000 || parsed.getTime() < Date.now() - 90 * 24 * 60 * 60 * 1000) {
      return { ok: false, status: 400, code: 'INVALID_PLAYED_AT', message: 'Horário de reprodução inválido.' };
    }
    const clientEventId = ctx.clean(payload.eventId || payload.clientEventId || payload.client_event_id, 180) || null;
    if (clientEventId) {
      const existing = await ctx.get(ctx.db, 'SELECT * FROM playback_events WHERE organization_id=? AND terminal_id=? AND device_uuid=? AND client_event_id=?', [terminal.organization_id, terminal.terminal_id, deviceUuid, clientEventId]);
      if (existing) return { ok: true, event: existing, duplicate: true, clientEventId };
    }
    const requestedPlaylist = ctx.clean(payload.playlistId || payload.playlist_id, 100);
    let active = await ctx.get(ctx.db, `SELECT a.playlist_id,p.name AS playlist_name FROM terminal_playlist_assignments a
      JOIN playlists p ON p.id=a.playlist_id AND p.organization_id=a.organization_id
      WHERE a.terminal_id=? AND a.organization_id=? AND
      ((a.active=1 AND p.status='ACTIVE' AND (?='' OR (a.playlist_id=? AND a.assigned_at<=?)))
       OR (a.active=0 AND a.unassigned_at IS NOT NULL AND a.playlist_id=? AND a.assigned_at<=? AND a.unassigned_at>?))
      ORDER BY a.assigned_at DESC LIMIT 1`,
      [terminal.terminal_id, terminal.organization_id, requestedPlaylist, requestedPlaylist, parsed.toISOString(), requestedPlaylist, parsed.toISOString(), parsed.toISOString()]);
    let offSchedule = false;
    if (!active) {
      active = await formerPlaylist(terminal, requestedPlaylist);
      if (!active) return { ok: false, status: 400, code: 'PLAYBACK_PLAYLIST_NOT_ASSIGNED', message: 'Playlist nunca atribuída a esta tela.', clientEventId };
      offSchedule = true;
    }
    Object.assign(active, terminal);
    const playlistItemId = ctx.clean(payload.playlistItemId || payload.playlist_item_id, 100);
    const mediaAssetId = ctx.clean(payload.mediaAssetId || payload.media_asset_id, 100);
    if (!mediaAssetId) return { ok: false, status: 400, code: 'PLAYBACK_ITEM_INVALID', message: 'Conteúdo não informado.', clientEventId };
    let campaignId = ctx.clean(payload.campaignId || payload.campaign_id, 100) || null;
    if (!campaignId && playlistItemId.startsWith('ad:')) {
      const parts = playlistItemId.split(':');
      if (parts.length >= 3 && parts[1]) campaignId = parts[1];
    }
    let item = await ctx.get(ctx.db, `SELECT pi.id,pi.media_asset_id,ma.media_type,ma.original_filename,ma.organization_id
      FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id
      WHERE pi.playlist_id=? AND pi.media_asset_id=? AND ma.organization_id=? ORDER BY pi.id=? DESC,pi.sort_order,pi.created_at LIMIT 1`, [active.playlist_id, mediaAssetId, active.organization_id, playlistItemId]);
    if (campaignId) {
      // Só vale para a campanha que usa esta mídia, em qualquer status: o anúncio já foi exibido.
      const ad = await ctx.get(ctx.db, `SELECT m.id,m.status AS material_status,ac.status,ma.media_type,ma.original_filename
        FROM ad_campaign_materials m
        JOIN ad_campaigns ac ON ac.id=m.campaign_id AND ac.organization_id=m.organization_id
        JOIN media_assets ma ON ma.id=m.media_asset_id AND ma.organization_id=m.organization_id
        WHERE m.campaign_id=? AND m.organization_id=? AND m.media_asset_id=? ORDER BY m.status='APPROVED' DESC LIMIT 1`, [campaignId, active.organization_id, mediaAssetId]);
      if (!ad) campaignId = null;
      else if (!item) {
        item = { id: playlistItemId || `ad:${campaignId}:${ad.id}`, media_asset_id: mediaAssetId, media_type: ad.media_type, original_filename: ad.original_filename };
        if (ad.material_status !== 'APPROVED' || !['ACTIVE', 'COMPLETED', 'PAUSED'].includes(ad.status)) offSchedule = true;
      }
    }
    if (!item) {
      const media = await formerMedia(active.organization_id, mediaAssetId);
      if (!media) return { ok: true, event: null, discarded: true, reason: 'MEDIA_NOT_IN_ORGANIZATION', clientEventId };
      item = { id: playlistItemId || mediaAssetId, media_asset_id: mediaAssetId, media_type: media.media_type, original_filename: media.original_filename };
      offSchedule = true;
    }
    const requestedDuration = payload.durationSeconds ?? payload.duration_seconds;
    const duration = requestedDuration === null || requestedDuration === undefined || requestedDuration === '' ? null : Number(requestedDuration);
    if (duration !== null && (!Number.isFinite(duration) || (duration !== -1 && duration < 0) || duration > 86400)) {
      return { ok: false, status: 400, code: 'INVALID_DURATION', message: 'Duração inválida.', clientEventId };
    }
    const eventId = ctx.id();
    try {
      await ctx.run(ctx.db, `INSERT INTO playback_events(id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,media_original_filename,media_type,playlist_name,campaign_id,off_schedule,played_at,duration_seconds,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [eventId, clientEventId, active.organization_id, active.terminal_id, deviceUuid, active.playlist_id, item.id, item.media_asset_id, item.original_filename, item.media_type, active.playlist_name, campaignId, offSchedule ? 1 : 0, parsed.toISOString(), duration, ctx.nowIso()]);
    } catch (error) {
      if (String(error.message || '').includes('UNIQUE') && clientEventId) {
        const existing = await ctx.get(ctx.db, 'SELECT * FROM playback_events WHERE organization_id=? AND terminal_id=? AND device_uuid=? AND client_event_id=?', [active.organization_id, active.terminal_id, deviceUuid, clientEventId]);
        if (existing) return { ok: true, event: existing, duplicate: true, clientEventId };
        return { ok: false, status: 409, code: 'PLAYBACK_EVENT_CONFLICT', message: 'Identificador de reprodução já utilizado.', clientEventId };
      }
      throw error;
    }
    return { ok: true, event: await ctx.get(ctx.db, 'SELECT * FROM playback_events WHERE id=?', [eventId]), clientEventId };
  }

  async function recordPlayback(req, res) {
    const deviceUuid = ctx.clean(req.body.deviceUuid, 100);
    const terminal = await ctx.get(ctx.db, `SELECT d.device_uuid,t.id AS terminal_id,t.organization_id
      FROM devices d JOIN terminals t ON t.id=d.terminal_id
      WHERE d.device_uuid=? AND d.status='AUTHORIZED' AND t.status='ACTIVE'`, [deviceUuid]);
    if (!terminal) return ctx.fail(res, 403, 'PLAYER_NOT_AUTHORIZED', 'Player não está autorizado para registrar reprodução.');
    const outcome = await recordSinglePlaybackEvent(terminal, deviceUuid, req.body || {});
    if (!outcome.ok) return ctx.fail(res, outcome.status, outcome.code, outcome.message);
    if (outcome.duplicate) return ctx.ok(res, { event: outcome.event, duplicate: true });
    if (outcome.discarded) return ctx.ok(res, { event: null, discarded: true, reason: outcome.reason });
    return ctx.ok(res, { event: outcome.event });
  }

  async function recordPlaybackBatch(req, res) {
    const deviceUuid = ctx.clean(req.body?.deviceUuid, 100);
    const events = Array.isArray(req.body?.events) ? req.body.events : null;
    if (!events || !events.length) return ctx.fail(res, 400, 'EVENTS_REQUIRED', 'Informe uma lista de eventos de reprodução.');
    if (events.length > 100) return ctx.fail(res, 400, 'BATCH_TOO_LARGE', 'O lote aceita no máximo 100 eventos por requisição.');
    const terminal = await ctx.get(ctx.db, `SELECT d.device_uuid,t.id AS terminal_id,t.organization_id
      FROM devices d JOIN terminals t ON t.id=d.terminal_id
      WHERE d.device_uuid=? AND d.status='AUTHORIZED' AND t.status='ACTIVE'`, [deviceUuid]);
    if (!terminal) return ctx.fail(res, 403, 'PLAYER_NOT_AUTHORIZED', 'Player não está autorizado para registrar reprodução.');
    let processed = 0, duplicates = 0, discarded = 0, failed = 0;
    const acceptedIds = [], droppedIds = [];
    for (const raw of events) {
      const payload = raw && typeof raw === 'object' ? raw : {};
      const evId = ctx.clean(payload.eventId || payload.clientEventId || payload.client_event_id, 180) || null;
      const outcome = await recordSinglePlaybackEvent(terminal, deviceUuid, payload);
      if (outcome.ok) {
        if (outcome.duplicate) duplicates += 1;
        else if (outcome.discarded) discarded += 1;
        else processed += 1;
        if (evId) acceptedIds.push(evId);
      } else {
        failed += 1;
        if (evId && outcome.status >= 400 && outcome.status < 500 && outcome.status !== 408 && outcome.status !== 429) {
          droppedIds.push(evId);
        }
      }
    }
    return ctx.ok(res, { processed, duplicates, discarded, failed, accepted_ids: acceptedIds, dropped_ids: droppedIds, server_time_ms: Date.now() });
  }

  async function playbackReport(orgId, query = {}) {
    if (!orgId) throw Object.assign(new Error('Selecione uma empresa para consultar o relatório.'), { statusCode: 400, code: 'ORGANIZATION_REQUIRED' });
    const clauses = ['1=1']; const params = [];
    clauses.push('pe.organization_id=?'); params.push(orgId);
    const from = ctx.reportBoundary(query.from); const to = ctx.reportBoundary(query.to, true);
    if (from) { clauses.push('pe.played_at>=?'); params.push(from); }
    if (to) { clauses.push('pe.played_at<=?'); params.push(to); }
    const assetId = ctx.clean(query.assetId || query.mediaAssetId, 100); if (assetId) { clauses.push('pe.media_asset_id=?'); params.push(assetId); }
    const terminalId = ctx.clean(query.terminalId, 100); if (terminalId) { clauses.push('pe.terminal_id=?'); params.push(terminalId); }
    const playlistId = ctx.clean(query.playlistId, 100); if (playlistId) { clauses.push('pe.playlist_id=?'); params.push(playlistId); }
    const where = clauses.join(' AND '); const limit = Math.min(Math.max(Number(query.limit || 200), 1), 5000);
    const summary = await ctx.get(ctx.db, `SELECT COUNT(*) AS total_plays,
      COUNT(DISTINCT pe.media_asset_id) AS unique_assets,
      COUNT(DISTINCT pe.terminal_id) AS unique_terminals,
      COALESCE(SUM(CASE WHEN pe.duration_seconds > 0 THEN pe.duration_seconds ELSE 0 END), 0) AS total_duration_seconds,
      COALESCE(SUM(CASE WHEN pe.duration_seconds > 0 THEN 1 ELSE 0 END), 0) AS events_with_duration,
      COALESCE(SUM(CASE WHEN pe.duration_seconds IS NULL OR pe.duration_seconds <= 0 THEN 1 ELSE 0 END), 0) AS events_without_duration,
      MIN(pe.played_at) AS first_played_at,
      MAX(pe.played_at) AS last_played_at
      FROM playback_events pe WHERE ${where}`, params);
    const content = await ctx.all(ctx.db, `SELECT pe.media_asset_id,
      COALESCE(ma.original_filename,pe.media_original_filename,pe.media_asset_id) AS original_filename,
      COALESCE(ma.media_type,pe.media_type,'UNKNOWN') AS media_type,
      COUNT(*) AS play_count,
      COUNT(DISTINCT pe.terminal_id) AS terminal_count,
      COUNT(DISTINCT substr(pe.played_at,1,13)) AS period_count,
      COALESCE(SUM(CASE WHEN pe.duration_seconds > 0 THEN pe.duration_seconds ELSE 0 END), 0) AS total_duration_seconds,
      MIN(pe.played_at) AS first_played_at,
      MAX(pe.played_at) AS last_played_at
      FROM playback_events pe LEFT JOIN media_assets ma ON ma.id=pe.media_asset_id AND ma.organization_id=pe.organization_id WHERE ${where}
      GROUP BY pe.media_asset_id,COALESCE(ma.original_filename,pe.media_original_filename,pe.media_asset_id),COALESCE(ma.media_type,pe.media_type,'UNKNOWN') ORDER BY play_count DESC,last_played_at DESC`, params);
    const offset = Math.max(0, Math.floor(Number(query.offset) || 0));
    const events = await ctx.all(ctx.db, `SELECT pe.id,pe.client_event_id,pe.media_asset_id,pe.playlist_id,pe.playlist_item_id,COALESCE(ma.original_filename,pe.media_original_filename,pe.media_asset_id) AS original_filename,COALESCE(ma.media_type,pe.media_type,'UNKNOWN') AS media_type,COALESCE(p.name,pe.playlist_name,pe.playlist_id) AS playlist_name,pe.terminal_id,COALESCE(t.name,pe.terminal_id) AS terminal_name,pe.device_uuid,pe.played_at,pe.duration_seconds
      FROM playback_events pe LEFT JOIN media_assets ma ON ma.id=pe.media_asset_id AND ma.organization_id=pe.organization_id LEFT JOIN playlists p ON p.id=pe.playlist_id AND p.organization_id=pe.organization_id LEFT JOIN terminals t ON t.id=pe.terminal_id AND t.organization_id=pe.organization_id
      WHERE ${where} ORDER BY pe.played_at DESC, pe.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
    const terminals = await ctx.all(ctx.db, `SELECT pe.terminal_id, COALESCE(t.name,pe.terminal_id) AS terminal_name, COUNT(*) AS play_count,
      COALESCE(SUM(CASE WHEN pe.duration_seconds > 0 THEN pe.duration_seconds ELSE 0 END), 0) AS total_duration_seconds,
      MIN(pe.played_at) AS first_played_at, MAX(pe.played_at) AS last_played_at
      FROM playback_events pe LEFT JOIN terminals t ON t.id=pe.terminal_id AND t.organization_id=pe.organization_id WHERE ${where} GROUP BY pe.terminal_id,COALESCE(t.name,pe.terminal_id) ORDER BY play_count DESC`, params);
    // Group identical instants in SQL, then resolve calendar days with the same IANA
    // zone used by reportBoundary, including historical daylight-saving offsets.
    const instants = await ctx.all(ctx.db, `SELECT pe.played_at, COUNT(*) AS play_count,
      COALESCE(SUM(CASE WHEN pe.duration_seconds > 0 THEN pe.duration_seconds ELSE 0 END), 0) AS duration_seconds
      FROM playback_events pe WHERE ${where} GROUP BY pe.played_at ORDER BY pe.played_at`, params);
    const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
    const hourFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' });
    const hourCounts = Array.from({ length: 24 }, (_, hour) => ({ hour, play_count: 0 }));
    const dayCounts = new Map();
    const dayDurations = new Map();
    for (const row of instants) {
      const instant = new Date(row.played_at);
      if (Number.isNaN(instant.getTime())) continue;
      const parts = Object.fromEntries(dayFormat.formatToParts(instant).map(part => [part.type, part.value]));
      const day = `${parts.year}-${parts.month}-${parts.day}`;
      hourCounts[Number(hourFormat.format(instant))].play_count += Number(row.play_count);
      dayCounts.set(day, (dayCounts.get(day) || 0) + Number(row.play_count));
      dayDurations.set(day, (dayDurations.get(day) || 0) + Number(row.duration_seconds || 0));
    }
    const days = [...dayCounts].sort(([a], [b]) => a.localeCompare(b)).map(([day, play_count]) => ({ day, play_count }));
    const day_durations = [...dayCounts].sort(([a], [b]) => a.localeCompare(b)).map(([day, play_count]) => ({ day, play_count, total_duration_seconds: dayDurations.get(day) || 0 }));
    const playlists = await ctx.all(ctx.db, `SELECT pe.playlist_id,COALESCE(p.name,pe.playlist_name,pe.playlist_id) AS playlist_name,COUNT(*) AS play_count
      FROM playback_events pe LEFT JOIN playlists p ON p.id=pe.playlist_id AND p.organization_id=pe.organization_id
      WHERE ${where} AND pe.playlist_id IS NOT NULL GROUP BY pe.playlist_id,COALESCE(p.name,pe.playlist_name,pe.playlist_id) ORDER BY playlist_name`, params);

    const fleetClauses = ["t.status IN ('ACTIVE','SUSPENDED')"];
    const fleetParams = [];
    if (orgId) { fleetClauses.push('t.organization_id=?'); fleetParams.push(orgId); }
    if (terminalId) { fleetClauses.push('t.id=?'); fleetParams.push(terminalId); }
    const fleetRows = await ctx.all(ctx.db, `SELECT t.id AS terminal_id, t.name AS terminal_name, t.status AS terminal_status,
      d.device_uuid, d.status AS device_status, d.app_version, d.last_seen_at
      FROM terminals t
      LEFT JOIN devices d ON d.terminal_id=t.id
      WHERE ${fleetClauses.join(' AND ')}
      ORDER BY t.name COLLATE NOCASE`, fleetParams);
    const terminalPlayMap = new Map(terminals.map((row) => [row.terminal_id, Number(row.play_count || 0)]));
    const onlineThreshold = Date.now() - ctx.CONNECTION_WINDOW_MS;
    const toMs = to ? Date.parse(to) : null;
    const fleet_sync = fleetRows.map((row) => {
      const seenMs = row.last_seen_at ? Date.parse(row.last_seen_at) : Number.NaN;
      const is_online = Number.isFinite(seenMs) && seenMs > onlineThreshold;
      const playCount = terminalPlayMap.get(row.terminal_id) || 0;
      const unsynced_warning = row.terminal_status === 'ACTIVE' && (!Number.isFinite(seenMs) || (!is_online && (!toMs || seenMs < toMs)));
      return {
        terminal_id: row.terminal_id,
        terminal_name: row.terminal_name,
        terminal_status: row.terminal_status,
        device_uuid: row.device_uuid || null,
        device_status: row.device_status || null,
        app_version: row.app_version || null,
        last_seen_at: row.last_seen_at || null,
        is_online,
        has_plays_in_period: playCount > 0,
        play_count_in_period: playCount,
        unsynced_warning
      };
    });
    const activeFleet = fleet_sync.filter((row) => row.terminal_status === 'ACTIVE');
    const sync_summary = {
      total_active_screens: activeFleet.length,
      online_screens: activeFleet.filter((row) => row.is_online).length,
      screens_with_plays: Number(summary?.unique_terminals || 0),
      unsynced_screens: activeFleet.filter((row) => row.unsynced_warning).length,
      timezone: 'America/Sao_Paulo',
      event_semantics: 'COMPLETED_PLAYER_EVENTS'
    };

    let branding = null;
    if (orgId) {
      const targetOrg = await ctx.get(ctx.db, 'SELECT id, name FROM organizations WHERE id=?', [orgId]);
      const resolved = await ctx.resolveOrganizationBranding(orgId);
      const pub = resolved?.branding && resolved?.organization ? ctx.publicOrganizationBranding(resolved.branding, resolved.organization.id) : null;
      const domain = await ctx.get(ctx.db, "SELECT hostname FROM organization_domains WHERE organization_id=? AND status='VERIFIED' ORDER BY updated_at DESC LIMIT 1", [orgId]);
      branding = {
        organization_id: orgId,
        organization_name: targetOrg?.name || resolved?.organization?.name || 'Empresa',
        site_title: pub?.site_title || targetOrg?.name || 'Sistema',
        primary_color: pub?.studio_primary_color || '#2B6FD6',
        logo_url: pub?.studio_logo_url || pub?.login_logo_url || null,
        support_email: pub?.support_email || null,
        custom_domain: domain?.hostname || null,
        inherited_from_organization_id: resolved?.organization?.id && resolved.organization.id !== orgId ? resolved.organization.id : null
      };
    } else {
      const studioRow = await ctx.get(ctx.db, 'SELECT * FROM studio_branding_settings WHERE id=1');
      const pub = ctx.publicStudioBranding(studioRow);
      branding = {
        organization_id: null,
        organization_name: pub?.site_title || 'Sistema',
        site_title: pub?.site_title || 'Sistema',
        primary_color: pub?.studio_primary_color || '#2B6FD6',
        logo_url: pub?.studio_logo_url || pub?.login_logo_url || null,
        support_email: pub?.support_email || null,
        custom_domain: null,
        inherited_from_organization_id: null
      };
    }

    const totalPlays = Number(summary?.total_plays || 0);
    return {
      days,
      hour_counts: hourCounts,
      day_durations,
      playlists,
      summary: {
        ...summary,
        total_plays: totalPlays,
        unique_assets: Number(summary?.unique_assets || 0),
        unique_terminals: Number(summary?.unique_terminals || 0),
        total_duration_seconds: Number(summary?.total_duration_seconds || 0),
        events_with_duration: Number(summary?.events_with_duration || 0),
        events_without_duration: Number(summary?.events_without_duration || 0)
      },
      content,
      events,
      events_limit: limit,
      events_returned: events.length,
      events_offset: offset,
      events_truncated: totalPlays > events.length,
      terminals,
      fleet_sync,
      sync_summary,
      branding,
      filters: { from, to, assetId: assetId || null, terminalId: terminalId || null, playlistId: playlistId || null }
    };
  }

  async function assignTerminalPlaylist(req, orgId, terminal, playlistId, stamp) {
    await ctx.run(ctx.db, 'UPDATE terminal_playlist_assignments SET active=0,unassigned_at=? WHERE terminal_id=? AND organization_id=? AND active=1', [stamp, terminal.id, orgId]);
    if (playlistId) await ctx.run(ctx.db, 'INSERT INTO terminal_playlist_assignments(id,organization_id,terminal_id,playlist_id,assigned_at,assigned_by,active) VALUES(?,?,?,?,?,?,1)', [ctx.id(), orgId, terminal.id, playlistId, stamp, req.session.user.id]);
    await ctx.audit(ctx.db, req.session.user.id, terminal.customer_id, 'TERMINAL', terminal.id, playlistId ? 'TERMINAL_PLAYLIST_ASSIGNED' : 'TERMINAL_PLAYLIST_UNASSIGNED', null, { organizationId: orgId, playlistId });
  }

  return { playlistViewer, playlistManager, playlistRows, playlistDetail, validateContentSchedule, savePlaylistEntrySchedule, savePlaylistItemSchedule, saveMediaAssetSchedule, listPlayableGroupingResources, playlistGroupingRows, syncPlaylistGroupingInstances, savePlaylistGrouping, duplicatePlaylistGrouping, deletePlaylistGrouping, attachPlaylistGrouping, normalizePlaybackMode, normalizePlaylistDuration, assertPlaylistItems, saveItemSchedule, createPlaylistForOrganization, updatePlaylistForOrganization, clearPlaylistContents, duplicatePlaylistForOrganization, deletePlaylistForOrganization, addMediaAssetToPlaylist, recordPlayback, recordPlaybackBatch, playbackReport, assignTerminalPlaylist };
};

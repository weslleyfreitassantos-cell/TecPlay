// Rotas: painel e relatorios (10 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  ctx.app.get('/api/admin/analytics', ctx.requireRole('SUPER_ADMIN'), async (req, res) => { const target = ctx.clean(req.query.organizationId, 100) || null; if (target && !(await ctx.organizationExists(target))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return ctx.ok(res, await ctx.analyticsForOrganization(target)); });
  ctx.app.get('/api/admin/terminal-map', ctx.requireRole('SUPER_ADMIN'), async (req, res) => { const target = ctx.clean(req.query.organizationId, 100) || null; if (target && !(await ctx.organizationExists(target))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return ctx.ok(res, { terminals: await ctx.terminalMapForOrganization(target) }); });
  ctx.app.get('/api/studio/analytics', ctx.requireTenant, async (req, res) => ctx.ok(res, await ctx.analyticsForOrganization(ctx.organizationId(req))));
  ctx.app.get('/api/studio/terminal-map', ctx.requireTenant, async (req, res) => ctx.ok(res, { terminals: await ctx.terminalMapForOrganization(ctx.organizationId(req)) }));
  ctx.app.get('/api/admin/reports/playback', ctx.requireRole('SUPER_ADMIN'), async (req, res) => { const target = ctx.clean(req.query.organizationId, 100) || null; if (target && !(await ctx.organizationExists(target))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return ctx.ok(res, await ctx.playbackReport(target, req.query)); });
  ctx.app.get('/api/studio/reports/playback', ctx.requireTenant, ctx.requirePermission('reports.view'), async (req, res) => ctx.ok(res, await ctx.playbackReport(ctx.organizationId(req), req.query)));
  ctx.app.get('/api/organizations/:orgId/reports/playback', ctx.organizationPathMiddleware(), async (req, res) => ctx.ok(res, await ctx.playbackReport(req.params.orgId, req.query)));
  ctx.app.get('/api/player/manifest/:deviceUuid', ctx.deviceAuth.requireDevice, async (req, res) => {
    const deviceUuid = ctx.clean(req.params.deviceUuid, 100);
    const row = await ctx.get(ctx.db, `SELECT d.id AS device_id,d.status AS device_status,t.id AS terminal_id,t.organization_id,
      p.id AS playlist_id,p.name AS playlist_name,p.zone_fit_json,p.zone_position_json,p.playback_mode,p.version,p.updated_at AS playlist_updated_at
      FROM devices d LEFT JOIN terminals t ON t.id=d.terminal_id
      LEFT JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.active=1
      LEFT JOIN playlists p ON p.id=tpa.playlist_id WHERE d.device_uuid=?`, [deviceUuid]);
    if (!row) return ctx.fail(res, 404, 'DEVICE_NOT_FOUND', 'Dispositivo não encontrado.');
    const items = row.playlist_id ? await ctx.all(ctx.db, `SELECT pi.id AS playlist_item_id,ma.id AS media_id,ma.media_type AS type,ma.original_filename AS name,CASE WHEN COALESCE(pgi.duration_seconds,0)>0 THEN pgi.duration_seconds WHEN pi.duration_seconds IS NULL OR pi.duration_seconds < 0 THEN ma.duration ELSE pi.duration_seconds END AS duration,COALESCE(pi.muted,0) AS item_muted,CASE WHEN COALESCE(pgi.muted,pgds.muted,0)=1 THEN 1 ELSE COALESCE(pi.muted,0) END AS muted,COALESCE(pi.zone_id,'main') AS zone_id,ma.sha256,ma.mime_type,ma.remote_source_id AS source_id,pi.drive_folder_instance_id AS folder_instance_id,COALESCE(pgi.source_id,ma.remote_source_id) AS folder_source_id,COALESCE(pgi.playback_mode,pgds.playback_mode,'ALL') AS source_playback_mode,COALESCE(pgi.items_per_turn,pgds.items_per_turn,0) AS source_items_per_turn,COALESCE(pgi.muted,pgds.muted,0) AS source_muted,COALESCE(pgi.schedule_json,pi.schedule_json,ma.schedule_json) AS schedule_json
      FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id LEFT JOIN playlist_google_drive_instances pgi ON pgi.id=pi.drive_folder_instance_id AND pgi.playlist_id=pi.playlist_id LEFT JOIN playlist_google_drive_sources pgds ON pgds.playlist_id=pi.playlist_id AND pgds.organization_id=ma.organization_id AND pgds.source_id=ma.remote_source_id WHERE pi.playlist_id=? ORDER BY pi.sort_order,pi.created_at`, [row.playlist_id]) : [];
    const clock = new Date();
    const localParts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(clock).map((part) => [part.type, part.value]));
    const localDate = `${localParts.year}-${localParts.month}-${localParts.day}`;
    const localTime = `${localParts.hour}:${localParts.minute}`;
    const weekdayCode = ({ Mon: 'mon', Tue: 'tue', Wed: 'wed', Thu: 'thu', Fri: 'fri', Sat: 'sat', Sun: 'sun' })[localParts.weekday];
    const localMidnightUtc = new Date(`${localDate}T00:00:00-03:00`).toISOString();
    const localHourUtc = new Date(`${localDate}T${localParts.hour}:00:00-03:00`).toISOString();
    const localMonthUtc = new Date(`${localDate.slice(0, 7)}-01T00:00:00-03:00`).toISOString();
    const scheduleAllowed = async (item) => {
      let schedule = null;
      if (item.schedule_json) {
        schedule = ctx.parseSchedule(item.schedule_json) || (() => { try { return JSON.parse(item.schedule_json); } catch (_) { return null; } })();
      }
      item.schedule = schedule;
      delete item.schedule_json;
      if (!schedule?.enabled) return true;
      if ((schedule.startDate && localDate < schedule.startDate) || (schedule.endDate && localDate > schedule.endDate) || (schedule.days?.length && !schedule.days.includes(weekdayCode))) return false;
      const dayWindow = schedule.days?.includes(weekdayCode) ? schedule.daySchedules?.[weekdayCode] : null;
      const dayWindows = dayWindow ? (Array.isArray(dayWindow) ? dayWindow : [dayWindow]) : null;
      const inWindow = (window) => (!window.startTime || localTime >= window.startTime) && (!window.endTime || localTime < window.endTime);
      if (dayWindows?.length ? !dayWindows.some(inWindow) : !inWindow({ startTime: schedule.startTime, endTime: schedule.endTime })) return false;
      if (schedule.terminalIds?.length && !schedule.terminalIds.includes(row.terminal_id)) return false;
      if (schedule.maxPerHour == null && schedule.maxPerDay == null && schedule.maxPerMonth == null) return true;
      const counts = await ctx.all(ctx.db, `SELECT
        SUM(CASE WHEN played_at>=? THEN 1 ELSE 0 END) AS day_count,
        SUM(CASE WHEN played_at>=? THEN 1 ELSE 0 END) AS hour_count,
        SUM(CASE WHEN played_at>=? THEN 1 ELSE 0 END) AS month_count
        FROM playback_events WHERE media_asset_id=? AND terminal_id=?`, [localMidnightUtc, localHourUtc, localMonthUtc, item.media_id, row.terminal_id]);
      return (schedule.maxPerDay == null || Number(counts[0]?.day_count || 0) < schedule.maxPerDay)
        && (schedule.maxPerHour == null || Number(counts[0]?.hour_count || 0) < schedule.maxPerHour)
        && (schedule.maxPerMonth == null || Number(counts[0]?.month_count || 0) < schedule.maxPerMonth);
    };
    let manifestItems = [];
    for (const item of items) {
      if (String(item.zone_id || '').toLowerCase() === 'footer' || !await scheduleAllowed(item)) continue;
      manifestItems.push({ ...item, url: `/api/player/media/${encodeURIComponent(deviceUuid)}/${encodeURIComponent(item.media_id)}` });
    }
    const frameResource = row.playlist_id ? await ctx.get(ctx.db, `SELECT r.config_json FROM playlist_techplay_module_resources pmr JOIN techplay_module_resources r ON r.id=pmr.resource_id WHERE pmr.playlist_id=? AND pmr.organization_id=? AND r.module_key='frame' AND r.status='ACTIVE' LIMIT 1`, [row.playlist_id, row.organization_id]) : null;
    let frame = null;
    if (frameResource) {
      const config = ctx.parseModuleConfig(frameResource.config_json);
      const layout = ctx.normalizeFrameConfig(config);
      if (layout) {
        const sequenceMode = layout.sequenceMode === true;
        const playbackZones = sequenceMode ? layout.zones.filter((zone) => /^sequence-\d+$/.test(String(zone.id || ''))).map((zone) => ({ ...zone, x: 0, y: 0, width: 100, height: 100 })) : layout.zones;
        if (sequenceMode) manifestItems = manifestItems.filter((item) => /^sequence-\d+$/.test(String(item.zone_id || '')));
        const zoneFit = ctx.parseZoneFit(row.zone_fit_json);
        const positions = ctx.parseZonePositions(row.zone_position_json);
        const zones = playbackZones.map((zone) => ({ ...zone, fit: zoneFit[zone.id] || 'contain', position: positions[zone.id] || { x: 50, y: 50 }, items: manifestItems.filter((item) => item.zone_id === zone.id) }));
        const footer = await ctx.playerFrameFooter(layout.footer, row.organization_id, deviceUuid);
        const footerZone = layout.zones.find((zone) => zone.id === 'footer');
        if (sequenceMode && footer && footerZone) {
          // O app de TV toca blocos em tela cheia e não desenha rodapé nesse modo: com rodapé ligado,
          // os blocos viram uma área só, tocada em ordem (bloco 1, depois bloco 2...), acima da faixa do rodapé.
          const blockNumber = (item) => Number(String(item.zone_id).split('-')[1]) || 0;
          const ordered = manifestItems.map((item, index) => ({ item, index })).sort((x, y) => blockNumber(x.item) - blockNumber(y.item) || x.index - y.index).map(({ item }) => ({ ...item, zone_fit: zoneFit[item.zone_id] || 'contain', zone_position: positions[item.zone_id] || { x: 50, y: 50 } }));
          const height = Math.min(40, Math.max(5, Number(footerZone.height) || 12));
          const blocks = { id: 'sequence-1', label: 'Blocos', x: 0, y: 0, width: 100, height: 100 - height, fit: zoneFit['sequence-1'] || 'contain', position: positions['sequence-1'] || { x: 50, y: 50 }, items: ordered };
          frame = { layout_key: layout.layoutKey, layout_label: layout.layoutLabel, orientation: layout.orientation, aspect_ratio: layout.aspectRatio, sequence_mode: false, zones: [blocks, { ...footerZone, x: 0, y: 100 - height, width: 100, height, fit: 'fill', items: [] }], footer };
        } else {
          frame = { layout_key: layout.layoutKey, layout_label: layout.layoutLabel, orientation: layout.orientation, aspect_ratio: layout.aspectRatio, sequence_mode: sequenceMode, zones, ...(footer ? { footer } : {}) };
        }
      }
    }
    if (!frame && row.playlist_id && (row.zone_fit_json || row.zone_position_json)) {
      const fit = ctx.parseZoneFit(row.zone_fit_json);
      const positions = ctx.parseZonePositions(row.zone_position_json);
      frame = { sequence_mode: true, zones: [...new Set(manifestItems.map((item) => item.zone_id || 'main'))].map((id) => ({ id, fit: fit[id] || 'contain', position: positions[id] || { x: 50, y: 50 }, items: manifestItems.filter((item) => (item.zone_id || 'main') === id) })) };
    }
    const playbackSlots = [];
    const driveSourceSlots = new Map();
    for (const item of manifestItems) {
      const sourceItemsPerTurn = ctx.normalizeDriveItemsPerTurn(item.source_items_per_turn, item.source_playback_mode === 'ONE_PER_TURN' ? 1 : 0);
      const folderKey = item.folder_instance_id || item.folder_source_id || item.source_id;
      if (folderKey && sourceItemsPerTurn > 0) {
        let slot = driveSourceSlots.get(String(folderKey));
        if (!slot) {
          slot = { slot_id: `google-drive:${folderKey}`, type: 'GOOGLE_DRIVE_SOURCE', source_id: String(item.folder_source_id || item.source_id), folder_instance_id: item.folder_instance_id || null, playback_mode: 'ONE_PER_TURN', items_per_turn: sourceItemsPerTurn, muted: Number(item.source_muted) === 1, items: [] };
          driveSourceSlots.set(String(folderKey), slot);
          playbackSlots.push(slot);
        }
        slot.items.push(item);
      } else {
        playbackSlots.push({ slot_id: item.playlist_item_id, type: 'ITEM', playback_mode: 'ALL', items: [item] });
      }
    }
    return ctx.ok(res, { manifest: row.playlist_id ? { playlist_id: row.playlist_id, playlist_version: row.version, playback_mode: ctx.normalizePlaybackMode(row.playback_mode), updated_at: row.playlist_updated_at, items: manifestItems, playback_slots: playbackSlots, frame } : null });
  });
  ctx.app.post('/api/player/playback', ctx.deviceAuth.requireDevice, async (req, res) => {
    try { return await ctx.recordPlayback(req, res); } catch (error) { return ctx.fail(res, 500, 'PLAYBACK_RECORD_FAILED', 'Não foi possível registrar a reprodução.', { detail: error.message }); }
  });
  ctx.app.get('/api/player/media/:deviceUuid/:assetId', ctx.deviceAuth.requireDevice, async (req, res) => { const asset = await ctx.get(ctx.db, `SELECT ma.* FROM media_assets ma JOIN playlist_items pi ON pi.media_asset_id=ma.id JOIN terminal_playlist_assignments tpa ON tpa.playlist_id=pi.playlist_id AND tpa.active=1 JOIN devices d ON d.terminal_id=tpa.terminal_id WHERE d.device_uuid=? AND ma.id=?`, [ctx.clean(req.params.deviceUuid, 100), ctx.clean(req.params.assetId, 100)]) || await ctx.footerLogoAsset(ctx.clean(req.params.deviceUuid, 100), ctx.clean(req.params.assetId, 100)); if (!asset) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.'); if (ctx.isRemoteMediaAsset(asset)) return ctx.proxyTecRedesDriveMedia(req, res, asset.remote_public_token, asset.remote_file_id); const file = ctx.mediaStoragePath(asset.storage_key); if (!file || !ctx.fs.existsSync(file)) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.'); return res.type(asset.mime_type).sendFile(ctx.path.basename(file), { root: ctx.path.dirname(file) }); });
};

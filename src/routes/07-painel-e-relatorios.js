// Rotas: painel e relatorios (10 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  const requireAuthorizedPlayer = async (req, res, next) => {
    const deviceUuid = ctx.clean(req.params.deviceUuid || req.body?.deviceUuid, 100);
    const state = await ctx.playerState(ctx.db, deviceUuid);
    if (!state) return ctx.fail(res, 404, 'DEVICE_NOT_FOUND', 'Dispositivo não encontrado.');
    if (state.status !== 'AUTHORIZED') {
      const emptyPendingManifest = state.status === 'PENDING' && req.method === 'GET' && req.path.startsWith('/api/player/manifest/');
      if (emptyPendingManifest) {
        const assignment = await ctx.get(ctx.db, `SELECT 1 FROM devices d JOIN terminals t ON t.id=d.terminal_id
          JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.active=1
          WHERE d.device_uuid=? LIMIT 1`, [deviceUuid]);
        if (!assignment) { req.playerState = state; return next(); }
      }
      return ctx.fail(res, 403, 'PLAYER_NOT_AUTHORIZED', 'O aparelho não está autorizado para reproduzir conteúdo.', { reason: state.reason || state.status });
    }
    req.playerState = state;
    return next();
  };
  const { dashboardAlerts, dashboardAlertPermissions } = require('../features/dashboard-alerts')(ctx);
  const { userCanExportPlaybackReport, buildPlaybackReportCsv } = require('../features/whitelabel-reports')(ctx);
  ctx.app.get('/api/admin/dashboard-alerts', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const organizationId = ctx.clean(req.query.organizationId, 100) || null;
    if (organizationId && !(await ctx.organizationExists(organizationId))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    return ctx.ok(res, await dashboardAlerts(ctx.db, { organizationId }));
  });
  ctx.app.get('/api/studio/dashboard-alerts', ctx.requireTenant, async (req, res) => {
    const organizationId = ctx.organizationId(req);
    const permissions = await dashboardAlertPermissions(ctx.db, organizationId);
    return ctx.ok(res, await dashboardAlerts(ctx.db, { organizationId, ...permissions }));
  });
  ctx.app.get('/api/admin/analytics', ctx.requireRole('SUPER_ADMIN'), async (req, res) => { const target = ctx.clean(req.query.organizationId, 100) || null; if (target && !(await ctx.organizationExists(target))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return ctx.ok(res, await ctx.analyticsForOrganization(target)); });
  ctx.app.get('/api/admin/terminal-map', ctx.requireRole('SUPER_ADMIN'), async (req, res) => { const target = ctx.clean(req.query.organizationId, 100) || null; if (target && !(await ctx.organizationExists(target))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return ctx.ok(res, { terminals: await ctx.terminalMapForOrganization(target) }); });
  ctx.app.get('/api/studio/analytics', ctx.requireTenant, async (req, res) => ctx.ok(res, await ctx.analyticsForOrganization(ctx.organizationId(req))));
  ctx.app.get('/api/studio/terminal-map', ctx.requireTenant, async (req, res) => ctx.ok(res, { terminals: await ctx.terminalMapForOrganization(ctx.organizationId(req)) }));
  ctx.app.get('/api/admin/reports/playback', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const target = ctx.clean(req.query.organizationId, 100);
    if (!target) return ctx.fail(res, 400, 'ORGANIZATION_REQUIRED', 'Selecione uma empresa para consultar o relatório.');
    if (!(await ctx.organizationExists(target))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    return ctx.ok(res, { ...(await ctx.playbackReport(target, req.query)), can_export: true });
  });
  ctx.app.get('/api/studio/reports/playback', ctx.requireTenant, ctx.requirePermission('reports.view'), async (req, res) => { const [report, canExport] = await Promise.all([ctx.playbackReport(ctx.organizationId(req), req.query), userCanExportPlaybackReport(req)]); return ctx.ok(res, { ...report, can_export: canExport }); });
  ctx.app.get('/api/admin/reports/playback/export.csv', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const target = ctx.clean(req.query.organizationId, 100);
    if (!target) return ctx.fail(res, 400, 'ORGANIZATION_REQUIRED', 'Selecione uma empresa para consultar o relatório.');
    if (!(await ctx.organizationExists(target))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const { csv, filename } = await buildPlaybackReportCsv(target, req.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(csv);
  });
  ctx.app.get('/api/studio/reports/playback/export.csv', ctx.requireTenant, ctx.requirePermission('reports.view'), ctx.requirePermission('reports.export'), async (req, res) => {
    const { csv, filename } = await buildPlaybackReportCsv(ctx.organizationId(req), req.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(csv);
  });
  ctx.app.get('/api/studio/ad-inventory/capacity', ctx.requireTenant, ctx.requirePermission('reports.view'), async (req, res) => {
    try { return ctx.ok(res, await ctx.advertisingCapacityForOrganization(ctx.organizationId(req), req.query)); }
    catch (error) { return ctx.fail(res, error.statusCode || 500, error.code || 'AD_INVENTORY_CAPACITY_FAILED', error.message || 'Não foi possível consultar a capacidade publicitária.'); }
  });
  ctx.app.get('/api/organizations/:orgId/reports/playback', ctx.organizationPathMiddleware(), async (req, res) => ctx.ok(res, { ...(await ctx.playbackReport(req.params.orgId, req.query)), can_export: await userCanExportPlaybackReport(req) }));
  ctx.app.get('/api/organizations/:orgId/reports/playback/export.csv', ctx.organizationPathMiddleware(), ctx.requirePermission('reports.export'), async (req, res) => {
    const { csv, filename } = await buildPlaybackReportCsv(req.params.orgId, req.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(csv);
  });
  ctx.app.get('/api/player/manifest/:deviceUuid', ctx.deviceAuth.requireDevice, async (req, res) => {
    const deviceUuid = ctx.clean(req.params.deviceUuid, 100);
    // A leitura inteira observa uma única versão, inclusive durante uma troca de playlist.
    const snapshot = await ctx.withTransaction(ctx.db, async () => {
    const row = await ctx.get(ctx.db, `SELECT d.id AS device_id,d.status AS device_status,t.id AS terminal_id,t.organization_id,
      p.id AS playlist_id,p.name AS playlist_name,p.zone_fit_json,p.zone_position_json,p.playback_mode,COALESCE(p.show_progress_bar,0) AS show_progress_bar,p.version,p.updated_at AS playlist_updated_at
      FROM devices d LEFT JOIN terminals t ON t.id=d.terminal_id
      LEFT JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.active=1
      LEFT JOIN playlists p ON p.id=tpa.playlist_id WHERE d.device_uuid=?`, [deviceUuid]);
    if (!row) return null;
    const state = await ctx.playerState(ctx.db, deviceUuid);
    if (!state || (state.status !== 'AUTHORIZED' && !(state.status === 'PENDING' && !row.playlist_id))) {
      return { denied: state?.reason || state?.status || 'DEVICE_NOT_FOUND' };
    }
    const items = row.playlist_id ? await ctx.all(ctx.db, `SELECT pi.id AS playlist_item_id,ma.id AS media_id,ma.media_type AS type,ma.original_filename AS name,CASE WHEN COALESCE(pgi.duration_seconds,0)>0 THEN pgi.duration_seconds WHEN pi.duration_seconds IS NULL OR pi.duration_seconds < 0 THEN ma.duration ELSE pi.duration_seconds END AS duration,COALESCE(pi.muted,0) AS item_muted,COALESCE(pi.volume_percent,100) AS volume_percent,CASE WHEN COALESCE(pgi.muted,pgds.muted,0)=1 THEN 1 ELSE COALESCE(pi.muted,0) END AS muted,COALESCE(pi.zone_id,'main') AS zone_id,pi.show_progress_bar AS item_show_progress_bar,ma.sha256,ma.mime_type,ma.remote_source_id AS source_id,pi.drive_folder_instance_id AS folder_instance_id,COALESCE(pgi.source_id,ma.remote_source_id) AS folder_source_id,COALESCE(pgi.playback_mode,pgds.playback_mode,'ALL') AS source_playback_mode,COALESCE(pgi.items_per_turn,pgds.items_per_turn,0) AS source_items_per_turn,COALESCE(pgi.muted,pgds.muted,0) AS source_muted,COALESCE(pgi.schedule_json,pi.schedule_json,ma.schedule_json) AS schedule_json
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
      if (!schedule || schedule.enabled !== true) return true;
      if (schedule.terminalIds?.length && !schedule.terminalIds.includes(row.terminal_id)) return false;
      if (schedule.maxPerHour == null && schedule.maxPerDay == null && schedule.maxPerMonth == null) return true;
      const counts = await ctx.all(ctx.db, `SELECT
        SUM(CASE WHEN played_at>=? THEN 1 ELSE 0 END) AS day_count,
        SUM(CASE WHEN played_at>=? THEN 1 ELSE 0 END) AS hour_count,
        SUM(CASE WHEN played_at>=? THEN 1 ELSE 0 END) AS month_count
        FROM playback_events WHERE terminal_id=? AND media_asset_id=? AND played_at>=?`, [localMidnightUtc, localHourUtc, localMonthUtc, row.terminal_id, item.media_id, localMonthUtc]);
      return (schedule.maxPerDay == null || Number(counts[0]?.day_count || 0) < schedule.maxPerDay)
        && (schedule.maxPerHour == null || Number(counts[0]?.hour_count || 0) < schedule.maxPerHour)
        && (schedule.maxPerMonth == null || Number(counts[0]?.month_count || 0) < schedule.maxPerMonth);
    };
    const androidSchedule = (schedule) => {
      if (!schedule || schedule.enabled === false) return null;
      const weekdays = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
      const daySchedules = {};
      for (const [day, windows] of Object.entries(schedule.daySchedules || {})) {
        const dayNumber = weekdays[String(day).toLowerCase()];
        if (Number.isInteger(dayNumber)) daySchedules[String(dayNumber)] = (Array.isArray(windows) ? windows : [windows]).map((window) => ({ startTime: window?.startTime || '', endTime: window?.endTime || '' }));
      }
      return {
        startDate: schedule.startDate || '',
        endDate: schedule.endDate || '',
        days: (Array.isArray(schedule.days) ? schedule.days : []).map((day) => typeof day === 'number' ? day : weekdays[String(day).toLowerCase()]).filter((day) => Number.isInteger(day)),
        startTime: schedule.startTime || '',
        endTime: schedule.endTime || '',
        ...(Object.keys(daySchedules).length ? { daySchedules } : {})
      };
    };
    const ytTemplateRows = row.organization_id ? await ctx.all(ctx.db, `SELECT config_json FROM techplay_module_resources WHERE organization_id=? AND module_key='template' AND resource_type='youtube-video-showcase' AND status='ACTIVE'`, [row.organization_id]) : [];
    const ytShowcaseByAsset = new Map();
    for (const tr of ytTemplateRows) {
      try {
        const cfg = JSON.parse(tr.config_json || '{}');
        if (cfg.renderedAssetId && cfg.youtubeVideoId) {
          ytShowcaseByAsset.set(cfg.renderedAssetId, {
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
    const playlistProgressBar = Number(row.show_progress_bar) === 1;
    let manifestItems = [];
    for (const item of items) {
      if (String(item.zone_id || '').toLowerCase() === 'footer' || !await scheduleAllowed(item)) continue;
      const ytShowcase = ytShowcaseByAsset.get(item.media_id) || null;
      const itemProgressBar = item.item_show_progress_bar === null || item.item_show_progress_bar === undefined
        ? playlistProgressBar
        : Number(item.item_show_progress_bar) === 1;
      delete item.item_show_progress_bar;
      manifestItems.push({ ...item, show_progress_bar: itemProgressBar, schedule: androidSchedule(item.schedule), ...(ytShowcase ? { youtube_showcase: ytShowcase } : {}), url: `/api/player/media/${encodeURIComponent(deviceUuid)}/${encodeURIComponent(item.media_id)}` });
    }
    // Motor DOOH (Fase 2): injeção automática por SOV / frequência sem destruir a playlist editorial da tela.
    if (row.organization_id && row.terminal_id && manifestItems.length) {
      const sovCampaigns = await ctx.all(ctx.db, `SELECT id, name, start_date, end_date, target_plays, terminal_ids_json, sov_percent, insert_every_n, auto_pause_on_goal
        FROM ad_campaigns
        WHERE organization_id=? AND status='ACTIVE' AND (COALESCE(sov_percent,0) > 0 OR COALESCE(insert_every_n,0) > 0)
        ORDER BY updated_at ASC`, [row.organization_id]);
      for (const camp of sovCampaigns) {
        if (camp.start_date && camp.start_date > localDate) continue;
        if (camp.end_date && camp.end_date < localDate) continue;
        let targets = [];
        try { targets = JSON.parse(camp.terminal_ids_json || '[]'); } catch (_) { targets = []; }
        if (Array.isArray(targets) && targets.length && !targets.includes(row.terminal_id)) continue;
        if (Number(camp.auto_pause_on_goal ?? 1) !== 0 && Number(camp.target_plays || 0) > 0) {
          const delivered = await ctx.get(ctx.db, 'SELECT COUNT(*) AS cnt FROM playback_events WHERE organization_id=? AND campaign_id=?', [row.organization_id, camp.id]);
          if (Number(delivered?.cnt || 0) >= Number(camp.target_plays)) continue;
        }
        const mats = await ctx.all(ctx.db, `SELECT m.id AS material_id, ma.id AS media_id, ma.media_type AS type, ma.original_filename AS name,
          COALESCE(ma.duration, 15) AS duration, ma.sha256, ma.mime_type
          FROM ad_campaign_materials m
          JOIN media_assets ma ON ma.id=m.media_asset_id AND ma.organization_id=m.organization_id
          WHERE m.campaign_id=? AND m.organization_id=? AND m.status='APPROVED'
          ORDER BY m.created_at ASC`, [camp.id, row.organization_id]);
        if (!mats.length) continue;
        const sov = Math.min(50, Math.max(0, Number(camp.sov_percent || 0)));
        const step = Number(camp.insert_every_n || 0) > 0
          ? Math.max(1, Math.round(Number(camp.insert_every_n)))
          : Math.max(1, Math.round((100 - sov) / Math.max(1, sov)));
        const interleaved = [];
        let editorialCount = 0;
        let adCursor = 0;
        for (const existing of manifestItems) {
          interleaved.push(existing);
          if (!existing.is_ad_insertion && String(existing.zone_id || 'main') === 'main') {
            editorialCount += 1;
            if (editorialCount % step === 0) {
              const mat = mats[adCursor % mats.length];
              adCursor += 1;
              interleaved.push({
                playlist_item_id: `ad:${camp.id}:${mat.material_id}`,
                media_id: mat.media_id,
                type: mat.type,
                name: mat.name,
                duration: Number(mat.duration) > 0 ? Number(mat.duration) : 15,
                item_muted: 0,
                volume_percent: 100,
                muted: 0,
                zone_id: 'main',
                sha256: mat.sha256,
                mime_type: mat.mime_type,
                schedule: null,
                campaign_id: camp.id,
                campaign_name: camp.name,
                is_ad_insertion: true,
                url: `/api/player/media/${encodeURIComponent(deviceUuid)}/${encodeURIComponent(mat.media_id)}`
              });
            }
          }
        }
        if (adCursor === 0) {
          const mat = mats[0];
          interleaved.push({
            playlist_item_id: `ad:${camp.id}:${mat.material_id}`,
            media_id: mat.media_id,
            type: mat.type,
            name: mat.name,
            duration: Number(mat.duration) > 0 ? Number(mat.duration) : 15,
            item_muted: 0,
            volume_percent: 100,
            muted: 0,
            zone_id: 'main',
            sha256: mat.sha256,
            mime_type: mat.mime_type,
            schedule: null,
            campaign_id: camp.id,
            campaign_name: camp.name,
            is_ad_insertion: true,
            url: `/api/player/media/${encodeURIComponent(deviceUuid)}/${encodeURIComponent(mat.media_id)}`
          });
        }
        manifestItems = interleaved;
      }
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
        // A atualização externa do rodapé ocorre após fechar o snapshot do banco.
        const footer = layout.footer?.enabled ? layout.footer : null;
        const footerZone = layout.zones.find((zone) => zone.id === 'footer');
        if (sequenceMode && footer && footerZone) {
          // O app de TV toca blocos em tela cheia e não desenha rodapé nesse modo: com rodapé ligado,
          // os blocos viram uma área só, tocada em ordem (bloco 1, depois bloco 2...), acima da faixa do rodapé.
          const blockNumber = (item) => Number(String(item.zone_id).split('-')[1]) || 0;
          const ordered = manifestItems.map((item, index) => ({ item, index })).sort((x, y) => blockNumber(x.item) - blockNumber(y.item) || x.index - y.index).map(({ item }) => ({ ...item, zone_fit: zoneFit[item.zone_id] || 'contain', zone_position: positions[item.zone_id] || { x: 50, y: 50 } }));
          const height = Math.min(40, Math.max(5, Number(footerZone.height) || 12));
          const blocks = { id: 'sequence-1', label: 'Blocos', x: 0, y: 0, width: 100, height: 100 - height, fit: zoneFit['sequence-1'] || 'contain', position: positions['sequence-1'] || { x: 50, y: 50 }, items: ordered };
          frame = { layout_key: layout.layoutKey, layout_label: layout.layoutLabel, orientation: layout.orientation, aspect_ratio: layout.aspectRatio, sequence_mode: false, show_progress_bar: playlistProgressBar, zones: [blocks, { ...footerZone, x: 0, y: 100 - height, width: 100, height, fit: 'fill', items: [] }], footer };
        } else {
          frame = { layout_key: layout.layoutKey, layout_label: layout.layoutLabel, orientation: layout.orientation, aspect_ratio: layout.aspectRatio, sequence_mode: sequenceMode, show_progress_bar: playlistProgressBar, zones, ...(footer ? { footer } : {}) };
        }
      }
    }
    // Default to automatic framing for ordinary playlists as well as layouts.
    if (!frame && row.playlist_id && manifestItems.length) {
      const fit = ctx.parseZoneFit(row.zone_fit_json);
      const positions = ctx.parseZonePositions(row.zone_position_json);
      frame = { sequence_mode: true, show_progress_bar: playlistProgressBar, zones: [...new Set(manifestItems.map((item) => item.zone_id || 'main'))].map((id) => ({ id, fit: fit[id] || 'contain', position: positions[id] || { x: 50, y: 50 }, items: manifestItems.filter((item) => (item.zone_id || 'main') === id) })) };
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
    return { organizationId: row.organization_id, manifest: row.playlist_id ? { playlist_id: row.playlist_id, playlist_version: row.version, playback_mode: ctx.normalizePlaybackMode(row.playback_mode), updated_at: row.playlist_updated_at, items: manifestItems, playback_slots: playbackSlots, frame } : null };
    }, 'DEFERRED');
    if (!snapshot) return ctx.fail(res, 404, 'DEVICE_NOT_FOUND', 'Dispositivo não encontrado.');
    if (snapshot.denied) return ctx.fail(res, 403, 'PLAYER_NOT_AUTHORIZED', 'O aparelho não está autorizado para reproduzir conteúdo.', { reason: snapshot.denied });
    if (snapshot.manifest?.frame?.footer) snapshot.manifest.frame.footer = await ctx.playerFrameFooter(snapshot.manifest.frame.footer, snapshot.organizationId, deviceUuid);
    const serverTimeMs = Date.now();
    const manifestHash = ctx.crypto.createHash('sha256').update(JSON.stringify(snapshot.manifest || null)).digest('hex').slice(0, 24);
    const etag = `W/"${manifestHash}"`;
    res.setHeader('ETag', etag);
    res.setHeader('X-Server-Time-Ms', String(serverTimeMs));
    res.setHeader('Cache-Control', 'no-cache');
    const ifNoneMatch = String(req.headers['if-none-match'] || '').trim();
    if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === `"${manifestHash}"`)) {
      return res.status(304).end();
    }
    return ctx.ok(res, { manifest: snapshot.manifest, server_time_ms: serverTimeMs, manifest_etag: etag });
  });
  ctx.app.post('/api/player/playback', ctx.deviceAuth.requireDevice, requireAuthorizedPlayer, async (req, res) => {
    try { return await ctx.recordPlayback(req, res); } catch (error) { return ctx.fail(res, 500, 'PLAYBACK_RECORD_FAILED', 'Não foi possível registrar a reprodução.'); }
  });
  ctx.app.post('/api/player/playback/batch', ctx.deviceAuth.requireDevice, requireAuthorizedPlayer, async (req, res) => {
    try { return await ctx.recordPlaybackBatch(req, res); } catch (error) { return ctx.fail(res, 500, 'PLAYBACK_BATCH_FAILED', 'Não foi possível registrar o lote de reproduções.'); }
  });
  ctx.app.get('/api/player/media/:deviceUuid/:assetId', ctx.deviceAuth.requireDevice, requireAuthorizedPlayer, async (req, res) => {
    const devUuid = ctx.clean(req.params.deviceUuid, 100);
    const reqAssetId = ctx.clean(req.params.assetId, 100);
    const asset = await ctx.get(ctx.db, `SELECT ma.* FROM media_assets ma JOIN playlist_items pi ON pi.media_asset_id=ma.id JOIN terminal_playlist_assignments tpa ON tpa.playlist_id=pi.playlist_id AND tpa.active=1 JOIN devices d ON d.terminal_id=tpa.terminal_id WHERE d.device_uuid=? AND ma.id=?`, [devUuid, reqAssetId])
      || await ctx.get(ctx.db, `SELECT ma.* FROM media_assets ma JOIN ad_campaign_materials m ON m.media_asset_id=ma.id AND m.status='APPROVED' JOIN ad_campaigns ac ON ac.id=m.campaign_id AND ac.status='ACTIVE' JOIN devices d ON d.organization_id=ac.organization_id WHERE d.device_uuid=? AND ma.id=? LIMIT 1`, [devUuid, reqAssetId])
      || await ctx.footerLogoAsset(devUuid, reqAssetId);
    if (!asset) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    if (ctx.isRemoteMediaAsset(asset)) return ctx.proxyTecRedesDriveMedia(req, res, asset.remote_public_token, asset.remote_file_id);
    const file = ctx.mediaStoragePath(asset.storage_key);
    if (!file || !ctx.fs.existsSync(file)) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    return res.type(ctx.mediaExtension(asset.mime_type) ? asset.mime_type : 'application/octet-stream').sendFile(ctx.path.basename(file), { root: ctx.path.dirname(file) });
  });
};

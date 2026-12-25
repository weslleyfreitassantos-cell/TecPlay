// Produtividade operacional: dayparting em lote por playlist (compatível com ItemSchedule.kt) e resumo operacional da frota.
// Segue estritamente o contrato de src/features/*.js: não lê propriedades de ctx na criação e exporta apenas funções.
module.exports = function create(ctx) {
  async function savePlaylistBatchSchedule(req, res, orgId, playlistId) {
    const playlist = await ctx.get(ctx.db, 'SELECT id, name, version FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
    if (!playlist) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada nesta empresa.');

    const stamp = ctx.nowIso();
    if (req.method === 'DELETE' || req.body?.enabled === false) {
      let affected = 0;
      await ctx.withTransaction(ctx.db, async () => {
        const result = await ctx.run(ctx.db, 'UPDATE playlist_items SET schedule_json=NULL, updated_at=? WHERE playlist_id=?', [stamp, playlistId]);
        affected = Number(result?.changes || 0);
        await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1, updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
        await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_BATCH_SCHEDULE_CLEARED', null, { organizationId: orgId, affected });
      });
      return ctx.ok(res, { cleared: true, affected, playlist_id: playlistId });
    }

    const schedule = await ctx.validateContentSchedule(req, res, orgId);
    if (!schedule) return undefined;
    const serialized = JSON.stringify(schedule);
    let affected = 0;
    await ctx.withTransaction(ctx.db, async () => {
      const result = await ctx.run(ctx.db, 'UPDATE playlist_items SET schedule_json=?, updated_at=? WHERE playlist_id=?', [serialized, stamp, playlistId]);
      affected = Number(result?.changes || 0);
      await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1, updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_BATCH_SCHEDULE_APPLIED', null, { organizationId: orgId, affected, schedule });
    });
    return ctx.ok(res, { schedule, affected, playlist_id: playlistId });
  }

  async function fleetOperationsSummary(orgId = null) {
    const clauses = ["t.status IN ('ACTIVE','SUSPENDED')"];
    const params = [];
    if (orgId) { clauses.push('t.organization_id=?'); params.push(orgId); }
    const rows = await ctx.all(ctx.db, `SELECT t.id, t.name, t.status, t.organization_id, o.name AS organization_name,
      d.device_uuid, d.status AS device_status, d.app_version, d.last_seen_at,
      tpa.playlist_id AS active_playlist_id, p.name AS active_playlist_name,
      l.status AS license_status, l.valid_until AS license_valid_until, l.expires_at AS license_expires_at
      FROM terminals t
      JOIN organizations o ON o.id=t.organization_id
      LEFT JOIN devices d ON d.terminal_id=t.id
      LEFT JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.organization_id=t.organization_id AND tpa.active=1
      LEFT JOIN playlists p ON p.id=tpa.playlist_id
      LEFT JOIN licenses l ON l.id=t.license_id
      WHERE ${clauses.join(' AND ')}
      ORDER BY t.name COLLATE NOCASE`, params);

    const onlineThreshold = Date.now() - ctx.CONNECTION_WINDOW_MS;
    const screens = rows.map((row) => {
      const seenMs = row.last_seen_at ? Date.parse(row.last_seen_at) : Number.NaN;
      const is_online = Number.isFinite(seenMs) && seenMs > onlineThreshold;
      return {
        id: row.id,
        name: row.name,
        status: row.status,
        organization_id: row.organization_id,
        organization_name: row.organization_name,
        device_uuid: row.device_uuid || null,
        device_status: row.device_status || null,
        app_version: row.app_version || null,
        last_seen_at: row.last_seen_at || null,
        is_online,
        active_playlist_id: row.active_playlist_id || null,
        active_playlist_name: row.active_playlist_name || null,
        has_playlist: Boolean(row.active_playlist_id),
        license_status: row.license_status || null,
        license_valid_until: row.license_valid_until || row.license_expires_at || null
      };
    });

    const active = screens.filter((s) => s.status === 'ACTIVE');
    return {
      summary: {
        total_screens: screens.length,
        active_screens: active.length,
        online_screens: active.filter((s) => s.is_online).length,
        offline_screens: active.filter((s) => !s.is_online).length,
        never_connected: active.filter((s) => !s.last_seen_at).length,
        without_playlist: active.filter((s) => !s.has_playlist).length
      },
      screens
    };
  }

  async function companyOnboardingReadiness(orgId) {
    if (!orgId) return { steps: [], completed: 0, total: 0, completion_pct: 0 };
    const [branding, usersRow, licRow, termRow, mediaRow, assignRow, playlistRow, connectionRow, progress] = await Promise.all([
      ctx.resolveOrganizationBranding(orgId),
      ctx.get(ctx.db, 'SELECT COUNT(*) AS cnt FROM memberships WHERE organization_id=?', [orgId]),
      ctx.get(ctx.db, 'SELECT COUNT(*) AS cnt FROM licenses WHERE allocated_organization_id=?', [orgId]),
      ctx.get(ctx.db, 'SELECT COUNT(*) AS cnt FROM terminals WHERE organization_id=?', [orgId]),
      ctx.get(ctx.db, 'SELECT COUNT(*) AS cnt FROM media_assets WHERE organization_id=?', [orgId]),
      ctx.get(ctx.db, 'SELECT COUNT(*) AS cnt FROM terminal_playlist_assignments WHERE organization_id=? AND active=1', [orgId]),
      ctx.get(ctx.db, 'SELECT COUNT(*) AS cnt FROM playlists WHERE organization_id=?', [orgId]),
      ctx.get(ctx.db, `SELECT MIN(d.last_seen_at) AS connected_at FROM devices d
        JOIN terminals t ON t.id=d.terminal_id WHERE t.organization_id=? AND d.status='AUTHORIZED'
        AND d.last_seen_at IS NOT NULL`, [orgId]),
      ctx.get(ctx.db, 'SELECT * FROM organization_onboarding_progress WHERE organization_id=?', [orgId])
    ]);
    const connectedAt = progress?.first_connected_at || connectionRow?.connected_at || null;
    if (connectedAt && !progress?.first_connected_at) {
      await ctx.run(ctx.db, `INSERT INTO organization_onboarding_progress (organization_id,first_connected_at)
        VALUES (?,?) ON CONFLICT(organization_id) DO UPDATE SET
        first_connected_at=COALESCE(organization_onboarding_progress.first_connected_at,excluded.first_connected_at)`, [orgId, connectedAt]);
    }
    const settings = branding?.branding;
    const hasBranding = Boolean(settings && (
      branding.organization?.id !== orgId || settings.updated_by_user_id ||
      settings.studio_logo_original_path || settings.login_logo_original_path ||
      settings.studio_logo_processed_path || settings.login_logo_processed_path ||
      settings.login_background_image_path || settings.favicon_path || settings.system_palette_json ||
      (settings.site_title && settings.site_title !== 'TecPlay') ||
      (settings.studio_primary_color && settings.studio_primary_color !== '#2B6FD6') ||
      (settings.login_background_color && settings.login_background_color !== '#0A111E') ||
      settings.login_background_mode !== 'SOLID' || settings.login_card_mode === 'SOLID'
    ));
    const steps = [
      { key: 'branding', label: 'Configurar identidade visual', done: hasBranding, view: 'tenant-personalization' },
      { key: 'team', label: 'Cadastrar equipe e usuários', done: Number(usersRow?.cnt || 0) >= 1, view: 'organization-settings' },
      { key: 'licenses', label: 'Alocar licenças de telas', done: Number(licRow?.cnt || 0) >= 1, view: 'licenses' },
      { key: 'screens', label: 'Vincular primeira tela', done: Number(termRow?.cnt || 0) >= 1, view: 'terminals' },
      { key: 'connected', label: 'Conecte a tela ao aplicativo', done: Boolean(connectedAt), view: 'terminals' },
      { key: 'content', label: 'Enviar mídia ou criar template', done: Number(mediaRow?.cnt || 0) >= 1, view: 'library' },
      { key: 'playlist', label: 'Crie sua primeira playlist', done: Number(playlistRow?.cnt || 0) >= 1, view: 'playlists' },
      { key: 'published', label: 'Publicar playlist em uma tela', done: Number(assignRow?.cnt || 0) >= 1, view: 'playlists' }
    ];
    const completed = steps.filter((s) => s.done).length;
    if (completed === steps.length && !progress?.completed_at) {
      await ctx.run(ctx.db, `INSERT INTO organization_onboarding_progress (organization_id,first_connected_at,completed_at)
        VALUES (?,?,?) ON CONFLICT(organization_id) DO UPDATE SET
        completed_at=COALESCE(organization_onboarding_progress.completed_at,excluded.completed_at)`,
        [orgId, connectedAt, ctx.nowIso()]);
    }
    const onboardingComplete = Boolean(progress?.completed_at) || completed === steps.length;
    return {
      organization_id: orgId,
      onboarding_complete: onboardingComplete,
      completed,
      total: steps.length,
      completion_pct: Math.round((completed / steps.length) * 100),
      steps
    };
  }

  async function centralProgrammingCalendar(orgId, query = {}) {
    if (!orgId) return { screens: [], conflicts: [], campaigns: [], playlists: [], summary: {} };
    const locationFilter = ctx.clean(query.location, 80).toLowerCase();
    const versionFilter = ctx.clean(query.version, 40).toLowerCase();
    const todayStr = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

    const [fleet, items, campaigns, playlists] = await Promise.all([
      fleetOperationsSummary(orgId),
      ctx.all(ctx.db, `SELECT pi.playlist_id, pi.schedule_json FROM playlist_items pi JOIN playlists p ON p.id=pi.playlist_id WHERE p.organization_id=?`, [orgId]),
      ctx.all(ctx.db, `SELECT id, name, status, start_date, end_date, playlist_id, terminal_ids_json, region_label FROM ad_campaigns WHERE organization_id=? AND status IN ('ACTIVE','SCHEDULED') ORDER BY start_date`, [orgId]),
      ctx.all(ctx.db, `SELECT id, name, status FROM playlists WHERE organization_id=? AND status='ACTIVE' ORDER BY name COLLATE NOCASE`, [orgId])
    ]);

    const termLocs = await ctx.all(ctx.db, 'SELECT id, location_label FROM terminals WHERE organization_id=?', [orgId]);
    const locMap = new Map(termLocs.map((t) => [t.id, t.location_label || '']));

    // Analisar regras ItemSchedule por playlist
    const scheduleByPlaylist = new Map();
    for (const it of items) {
      if (!scheduleByPlaylist.has(it.playlist_id)) {
        scheduleByPlaylist.set(it.playlist_id, { total_items: 0, scheduled_items: 0, expired_items: 0, days: new Set(), windows: new Set() });
      }
      const entry = scheduleByPlaylist.get(it.playlist_id);
      entry.total_items += 1;
      if (it.schedule_json) {
        try {
          const sc = JSON.parse(it.schedule_json);
          if (sc && sc.enabled !== false) {
            entry.scheduled_items += 1;
            if (Array.isArray(sc.days)) sc.days.forEach((d) => entry.days.add(String(d).toLowerCase()));
            if (sc.startTime || sc.endTime) entry.windows.add(`${sc.startTime || '00:00'}–${sc.endTime || '23:59'}`);
            if (sc.validUntil && String(sc.validUntil).slice(0, 10) < todayStr) entry.expired_items += 1;
          }
        } catch (_) {}
      }
    }

    const conflicts = [];
    const screens = [];
    for (const sc of fleet.screens || []) {
      const locationLabel = locMap.get(sc.id) || '';
      if (locationFilter && !locationLabel.toLowerCase().includes(locationFilter) && !sc.name.toLowerCase().includes(locationFilter)) continue;
      if (versionFilter && !(sc.app_version || '').toLowerCase().includes(versionFilter)) continue;

      const plInfo = sc.active_playlist_id ? scheduleByPlaylist.get(sc.active_playlist_id) : null;
      const screenCampaigns = campaigns.filter((c) => {
        let targets = [];
        try { targets = JSON.parse(c.terminal_ids_json || '[]'); } catch (_) { targets = []; }
        return (targets.length && targets.includes(sc.id)) || (c.playlist_id && c.playlist_id === sc.active_playlist_id);
      }).map((c) => ({ id: c.id, name: c.name, status: c.status, start_date: c.start_date, end_date: c.end_date }));

      if (sc.status === 'ACTIVE' && !sc.has_playlist) {
        conflicts.push({ kind: 'SCREEN_WITHOUT_PLAYLIST', severity: 'warn', terminal_id: sc.id, terminal_name: sc.name, message: 'Tela ativa sem nenhuma playlist atribuída.' });
      }
      if (plInfo?.expired_items > 0) {
        conflicts.push({ kind: 'EXPIRED_PLAYLIST_ITEMS', severity: 'warn', terminal_id: sc.id, terminal_name: sc.name, message: `Playlist "${sc.active_playlist_name}" possui ${plInfo.expired_items} item(ns) com validade expirada.` });
      }
      if (screenCampaigns.length >= 2) {
        conflicts.push({ kind: 'OVERLAPPING_CAMPAIGNS', severity: 'info', terminal_id: sc.id, terminal_name: sc.name, message: `${screenCampaigns.length} campanhas ativas/agendadas concorrendo nesta tela.` });
      }

      screens.push({
        ...sc,
        location_label: locationLabel,
        schedule_days: plInfo && plInfo.days.size ? [...plInfo.days] : ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
        schedule_windows: plInfo && plInfo.windows.size ? [...plInfo.windows] : ['Dia inteiro'],
        scheduled_items: plInfo?.scheduled_items || 0,
        total_items: plInfo?.total_items || 0,
        // Item sem horário toca o dia todo: se existe algum, a tela está "sempre no ar" e as janelas são só destaques.
        always_on: Boolean(plInfo && plInfo.total_items > plInfo.scheduled_items),
        expired_items: plInfo?.expired_items || 0,
        campaigns: screenCampaigns
      });
    }

    return {
      today: todayStr,
      summary: {
        total_screens: screens.length,
        without_playlist: screens.filter((s) => !s.has_playlist).length,
        conflicts_count: conflicts.length,
        active_campaigns: campaigns.length
      },
      screens,
      conflicts,
      campaigns: campaigns.map((c) => ({ id: c.id, name: c.name, status: c.status, start_date: c.start_date, end_date: c.end_date, region_label: c.region_label })),
      playlists
    };
  }

  async function bulkAssignPlaylistToTerminals(req, res, orgId) {
    const body = req.body || {};
    const playlistId = ctx.clean(body.playlistId || body.playlist_id, 100);
    const terminalIds = Array.isArray(body.terminalIds) ? [...new Set(body.terminalIds.map(String).filter(Boolean))] : [];
    if (!playlistId) return ctx.fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist para atribuir.');
    if (!terminalIds.length) return ctx.fail(res, 400, 'TERMINALS_REQUIRED', 'Selecione ao menos uma tela.');

    const playlist = await ctx.get(ctx.db, 'SELECT id, name FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
    if (!playlist) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada nesta empresa.');

    const terminals = await ctx.all(ctx.db, `SELECT id, name FROM terminals WHERE organization_id=? AND status='ACTIVE' AND id IN (${terminalIds.map(() => '?').join(',')})`, [orgId, ...terminalIds]);
    if (!terminals.length) return ctx.fail(res, 400, 'NO_ACTIVE_TERMINALS', 'Nenhuma tela ativa válida selecionada.');

    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      for (const term of terminals) {
        await ctx.run(ctx.db, 'UPDATE terminal_playlist_assignments SET active=0, unassigned_at=? WHERE terminal_id=? AND organization_id=? AND active=1', [stamp, term.id, orgId]);
        await ctx.run(
          ctx.db,
          'INSERT INTO terminal_playlist_assignments(id,organization_id,terminal_id,playlist_id,assigned_at,assigned_by,active) VALUES(?,?,?,?,?,?,1)',
          [ctx.id(), orgId, term.id, playlistId, stamp, req.session.user.id]
        );
      }
      await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1, updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION', orgId, 'TERMINAL_BULK_PLAYLIST_ASSIGNED', null, {
        organizationId: orgId, playlistId, terminalCount: terminals.length, terminalIds: terminals.map((t) => t.id)
      });
    });
    return ctx.ok(res, { updated_count: terminals.length, playlist_id: playlistId, playlist_name: playlist.name, terminals });
  }

  return { savePlaylistBatchSchedule, fleetOperationsSummary, companyOnboardingReadiness, centralProgrammingCalendar, bulkAssignPlaylistToTerminals };
};

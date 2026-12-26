// TecPlay Analytics (BI Integrado) e Central de Relatórios.
// Cross-filtering, comparação entre períodos, mapa de calor 7x24 em America/Sao_Paulo, views salvas e exportação unificada.
// Segue estritamente o contrato de src/features/*.js: não lê propriedades de ctx na criação e exporta apenas funções.
module.exports = function create(ctx) {
  function safeArray(raw) {
    try { const v = JSON.parse(raw || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; }
  }

  function escapeCsvCellBi(value) {
    const text = String(value ?? '');
    const safe = typeof value === 'string' && (/^[\s\u0000-\u001f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text))
      ? `'${text}`
      : text;
    return `"${safe.replaceAll('"', '""')}"`;
  }

  function localDateRangeDefault(query = {}) {
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
    const parts = Object.fromEntries(fmt.formatToParts(new Date()).map((p) => [p.type, p.value]));
    const today = `${parts.year}-${parts.month}-${parts.day}`;
    const to = ctx.clean(query.to, 10) || today;
    const fromDefault = new Date(Date.parse(`${to}T00:00:00Z`) - 29 * 86400_000).toISOString().slice(0, 10);
    const from = ctx.clean(query.from, 10) || fromDefault;
    return { from, to };
  }

  function previousRange(from, to) {
    const startMs = Date.parse(`${from}T00:00:00Z`);
    const endMs = Date.parse(`${to}T00:00:00Z`);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return null;
    const spanDays = Math.max(1, Math.round((endMs - startMs) / 86400_000) + 1);
    const prevEnd = new Date(startMs - 86400_000).toISOString().slice(0, 10);
    const prevStart = new Date(startMs - spanDays * 86400_000).toISOString().slice(0, 10);
    return { from: prevStart, to: prevEnd, days: spanDays };
  }

  async function resolveScopedCampaignConstraints(orgId, user, query = {}) {
    const advertiserId = user?.commercialProfile?.profileType === 'ADVERTISER'
      ? user.commercialProfile.id
      : ctx.clean(query.advertiserId, 100);
    const campaignId = ctx.clean(query.campaignId, 100) || '';
    const partnerId = user?.commercialProfile?.profileType === 'PARTNER' ? user.commercialProfile.id : ctx.clean(query.partnerId, 100);

    let scopedPlaylistIds = null;
    let scopedTerminalIds = null;
    const campClauses = ['ac.organization_id=?'];
    const campParams = [orgId];
    if (advertiserId) { campClauses.push('ac.advertiser_profile_id=?'); campParams.push(advertiserId); }
    if (campaignId) { campClauses.push('ac.id=?'); campParams.push(campaignId); }
    if (partnerId) {
      campClauses.push('(ac.partner_profile_id=? OR ac.advertiser_profile_id IN (SELECT id FROM commercial_profiles WHERE organization_id=? AND parent_partner_id=?))');
      campParams.push(partnerId, orgId, partnerId);
    }

    const campaigns = await ctx.all(ctx.db, `SELECT ac.*, adv.display_name AS advertiser_name, par.display_name AS partner_name
      FROM ad_campaigns ac
      LEFT JOIN commercial_profiles adv ON adv.id=ac.advertiser_profile_id
      LEFT JOIN commercial_profiles par ON par.id=ac.partner_profile_id
      WHERE ${campClauses.join(' AND ')} ORDER BY ac.updated_at DESC`, campParams);

    if (advertiserId || campaignId || partnerId) {
      scopedPlaylistIds = [...new Set(campaigns.map((c) => c.playlist_id).filter(Boolean))];
      scopedTerminalIds = [...new Set(campaigns.flatMap((c) => safeArray(c.terminal_ids_json)))];
      if (user?.commercialProfile?.profileType === 'PARTNER' && Array.isArray(user.commercialProfile.scopeTerminalIds)) {
        scopedTerminalIds = [...new Set([...scopedTerminalIds, ...user.commercialProfile.scopeTerminalIds])];
      }
    }
    return { campaigns, advertiserId, campaignId, partnerId, scopedPlaylistIds, scopedTerminalIds };
  }

  async function biAnalyticsDashboard(req, res, orgId) {
    const user = req.session.user;
    const { from, to } = localDateRangeDefault(req.query);
    const fromIso = ctx.reportBoundary(from);
    const toIso = ctx.reportBoundary(to, true);
    const prev = previousRange(from, to);
    const prevFromIso = prev ? ctx.reportBoundary(prev.from) : null;
    const prevToIso = prev ? ctx.reportBoundary(prev.to, true) : null;

    const scope = orgId
      ? await resolveScopedCampaignConstraints(orgId, user, req.query)
      : { campaigns: [], advertiserId: '', campaignId: '', partnerId: '', scopedPlaylistIds: null, scopedTerminalIds: null };

    const buildEventWhere = (startIso, endIso) => {
      const clauses = ['1=1'];
      const params = [];
      if (orgId) { clauses.push('pe.organization_id=?'); params.push(orgId); }
      if (startIso) { clauses.push('pe.played_at>=?'); params.push(startIso); }
      if (endIso) { clauses.push('pe.played_at<=?'); params.push(endIso); }
      const playlistId = ctx.clean(req.query.playlistId, 100);
      if (playlistId) { clauses.push('pe.playlist_id=?'); params.push(playlistId); }
      const assetId = ctx.clean(req.query.assetId, 100);
      if (assetId) { clauses.push('pe.media_asset_id=?'); params.push(assetId); }
      const terminalId = ctx.clean(req.query.terminalId, 100);
      if (terminalId) { clauses.push('pe.terminal_id=?'); params.push(terminalId); }

      if (scope.advertiserId || scope.campaignId || scope.partnerId) {
        const subClauses = [];
        if (scope.scopedPlaylistIds?.length) {
          subClauses.push(`pe.playlist_id IN (${scope.scopedPlaylistIds.map(() => '?').join(',')})`);
          params.push(...scope.scopedPlaylistIds);
        }
        if (scope.scopedTerminalIds?.length) {
          subClauses.push(`pe.terminal_id IN (${scope.scopedTerminalIds.map(() => '?').join(',')})`);
          params.push(...scope.scopedTerminalIds);
        }
        if (subClauses.length) {
          const isAdvScoped = user?.commercialProfile?.profileType === 'ADVERTISER' || Boolean(scope.advertiserId);
          clauses.push(`(${subClauses.join(isAdvScoped ? ' AND ' : ' OR ')})`);
        } else clauses.push('1=0');
      }
      return { where: clauses.join(' AND '), params };
    };

    const cur = buildEventWhere(fromIso, toIso);
    const hourFrom = req.query.hourFrom !== undefined && req.query.hourFrom !== '' ? Number(req.query.hourFrom) : null;
    const hourTo = req.query.hourTo !== undefined && req.query.hourTo !== '' ? Number(req.query.hourTo) : null;

    const rawEvents = await ctx.all(ctx.db, `SELECT pe.id, pe.played_at, pe.duration_seconds, pe.media_asset_id,
      COALESCE(ma.original_filename, pe.media_original_filename, pe.media_asset_id) AS original_filename,
      COALESCE(ma.media_type, pe.media_type, 'UNKNOWN') AS media_type,
      pe.playlist_id, COALESCE(p.name, pe.playlist_name, pe.playlist_id) AS playlist_name,
      pe.terminal_id, t.name AS terminal_name, t.location_label, t.latitude, t.longitude
      FROM playback_events pe
      LEFT JOIN media_assets ma ON ma.id=pe.media_asset_id
      LEFT JOIN playlists p ON p.id=pe.playlist_id
      JOIN terminals t ON t.id=pe.terminal_id
      WHERE ${cur.where}
      ORDER BY pe.played_at DESC LIMIT 8000`, cur.params);

    const tzFmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', hourCycle: 'h23'
    });
    const weekdayIndex = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

    const filteredEvents = [];
    const dayMap = new Map();
    const heatmap = Array.from({ length: 7 }, () => Array(24).fill(0));
    const contentMap = new Map();
    const terminalMap = new Map();
    const regionMap = new Map();
    let totalDuration = 0;

    for (const ev of rawEvents) {
      const dt = new Date(ev.played_at);
      if (Number.isNaN(dt.getTime())) continue;
      const parts = Object.fromEntries(tzFmt.formatToParts(dt).map((p) => [p.type, p.value]));
      const hour = Number(parts.hour);
      if (hourFrom !== null && Number.isFinite(hourFrom) && hour < hourFrom) continue;
      if (hourTo !== null && Number.isFinite(hourTo) && hour > hourTo) continue;

      const day = `${parts.year}-${parts.month}-${parts.day}`;
      const wd = weekdayIndex[parts.weekday] ?? 0;
      const dur = ev.duration_seconds > 0 ? Number(ev.duration_seconds) : 0;
      totalDuration += dur;
      filteredEvents.push(ev);

      const dCur = dayMap.get(day) || { day, plays: 0, duration_seconds: 0 };
      dCur.plays += 1;
      dCur.duration_seconds += dur;
      dayMap.set(day, dCur);

      heatmap[wd][hour] += 1;

      const cCur = contentMap.get(ev.media_asset_id) || { media_asset_id: ev.media_asset_id, name: ev.original_filename, media_type: ev.media_type, plays: 0, duration_seconds: 0 };
      cCur.plays += 1; cCur.duration_seconds += dur;
      contentMap.set(ev.media_asset_id, cCur);

      const tCur = terminalMap.get(ev.terminal_id) || { terminal_id: ev.terminal_id, name: ev.terminal_name, location_label: ev.location_label || '', plays: 0, duration_seconds: 0 };
      tCur.plays += 1; tCur.duration_seconds += dur;
      terminalMap.set(ev.terminal_id, tCur);

      const regionKey = ev.location_label || 'Sem localização';
      const rCur = regionMap.get(regionKey) || { region: regionKey, plays: 0, screens: new Set() };
      rCur.plays += 1; rCur.screens.add(ev.terminal_id);
      regionMap.set(regionKey, rCur);
    }

    let prevPlays = 0;
    let prevDuration = 0;
    if (prevFromIso && prevToIso) {
      const prv = buildEventWhere(prevFromIso, prevToIso);
      const prevRow = await ctx.get(ctx.db, `SELECT COUNT(*) AS plays, COALESCE(SUM(CASE WHEN pe.duration_seconds > 0 THEN pe.duration_seconds ELSE 0 END), 0) AS duration_seconds FROM playback_events pe WHERE ${prv.where}`, prv.params);
      prevPlays = Number(prevRow?.plays || 0);
      prevDuration = Number(prevRow?.duration_seconds || 0);
    }

    // Agregação SQL exata quando não há filtro horário (elimina distorção do LIMIT 8000 no delta %).
    let totalPlays = filteredEvents.length;
    if (hourFrom === null && hourTo === null) {
      const exactRow = await ctx.get(ctx.db, `SELECT COUNT(*) AS plays, COALESCE(SUM(CASE WHEN pe.duration_seconds > 0 THEN pe.duration_seconds ELSE 0 END), 0) AS duration_seconds FROM playback_events pe WHERE ${cur.where}`, cur.params);
      if (exactRow) {
        totalPlays = Number(exactRow.plays || 0);
        totalDuration = Number(exactRow.duration_seconds || 0);
      }
    }
    const pctDelta = (nowVal, oldVal) => (oldVal > 0 ? Math.round(((nowVal - oldVal) / oldVal) * 1000) / 10 : (nowVal > 0 ? 100 : 0));

    // Operational fleet & licenses (hidden for Advertiser)
    const isAdv = user?.commercialProfile?.profileType === 'ADVERTISER';
    let fleetKpis = { active_screens: 0, online_screens: 0, uptime_pct: 0, licenses_total: 0, licenses_used: 0, license_utilization_pct: 0 };
    if (!isAdv) {
      const fWhere = orgId ? 't.organization_id=?' : '1=1';
      const fParams = orgId ? [orgId] : [];
      const fRows = await ctx.all(ctx.db, `SELECT t.id, t.status, d.last_seen_at FROM terminals t LEFT JOIN devices d ON d.terminal_id=t.id WHERE ${fWhere} AND t.status='ACTIVE'`, fParams);
      const onlineCutoff = Date.now() - ctx.CONNECTION_WINDOW_MS;
      const onlineCount = fRows.filter((r) => r.last_seen_at && Date.parse(r.last_seen_at) > onlineCutoff).length;
      const lWhere = orgId ? 'allocated_organization_id=?' : '1=1';
      const licRow = await ctx.get(ctx.db, `SELECT COUNT(*) AS total, SUM(CASE WHEN status='ACTIVE' THEN 1 ELSE 0 END) AS used FROM licenses WHERE ${lWhere}`, fParams);
      const licTotal = Number(licRow?.total || 0);
      const licUsed = Number(licRow?.used || 0);
      fleetKpis = {
        active_screens: fRows.length,
        online_screens: onlineCount,
        uptime_pct: fRows.length > 0 ? Math.round((onlineCount / fRows.length) * 1000) / 10 : 0,
        licenses_total: licTotal,
        licenses_used: licUsed,
        license_utilization_pct: licTotal > 0 ? Math.round((licUsed / licTotal) * 1000) / 10 : 0
      };
    }

    // Campaign goals progress (planned vs reported)
    const campaignProgress = scope.campaigns.slice(0, 15).map((c) => {
      const termSet = new Set(safeArray(c.terminal_ids_json));
      const matched = filteredEvents.filter((ev) => {
        if (c.playlist_id && ev.playlist_id !== c.playlist_id) return false;
        if (termSet.size && !termSet.has(ev.terminal_id)) return false;
        return true;
      }).length;
      const target = Number(c.target_plays || 0);
      return {
        id: c.id,
        name: c.name,
        advertiser_name: c.advertiser_name || '—',
        status: c.status,
        target_plays: target,
        reported_plays: matched,
        attainment_pct: target > 0 ? Math.min(999, Math.round((matched / target) * 1000) / 10) : null
      };
    });

    const activeAdvertisers = orgId && !isAdv
      ? Number((await ctx.get(ctx.db, "SELECT COUNT(*) AS c FROM commercial_profiles WHERE organization_id=? AND profile_type='ADVERTISER' AND status='ACTIVE'", [orgId]))?.c || 0)
      : 0;
    const activePartners = orgId && !isAdv
      ? Number((await ctx.get(ctx.db, "SELECT COUNT(*) AS c FROM commercial_profiles WHERE organization_id=? AND profile_type='PARTNER' AND status='ACTIVE'", [orgId]))?.c || 0)
      : 0;

    // Audience summary (if orgId)
    const audienceFeature = require('./tecplay-audience')(ctx);
    const audience = orgId ? await audienceFeature.audienceSummaryForOrganization(orgId, { from, to, terminalId: req.query.terminalId, campaignId: req.query.campaignId }, user) : null;

    // TecPlay Filas real analytics (if orgId & not Advertiser/Partner)
    const filasFeature = require('./tecplay-filas')(ctx);
    const queuesAnalytics = orgId && !user?.commercialProfile
      ? await filasFeature.queueAnalyticsSummary(orgId, { from, to })
      : null;

    // Filter options
    const filterTerminals = orgId && !isAdv
      ? await ctx.all(ctx.db, "SELECT id, name FROM terminals WHERE organization_id=? AND status='ACTIVE' ORDER BY name COLLATE NOCASE", [orgId])
      : [...terminalMap.values()].map((t) => ({ id: t.terminal_id, name: t.name }));
    const filterAdvertisers = orgId && !isAdv
      ? await ctx.all(ctx.db, "SELECT id, display_name AS name FROM commercial_profiles WHERE organization_id=? AND profile_type='ADVERTISER' ORDER BY display_name COLLATE NOCASE", [orgId])
      : [];

    return ctx.ok(res, {
      period: { from, to, previous: prev, timezone: 'America/Sao_Paulo' },
      role_scope: user?.commercialProfile?.profileType || user?.organizationRole || user?.role,
      kpis: {
        total_plays: totalPlays,
        previous_plays: prevPlays,
        plays_delta_pct: pctDelta(totalPlays, prevPlays),
        total_duration_seconds: totalDuration,
        previous_duration_seconds: prevDuration,
        duration_delta_pct: pctDelta(totalDuration, prevDuration),
        unique_contents: contentMap.size,
        reporting_screens: terminalMap.size,
        active_campaigns: scope.campaigns.filter((c) => c.status === 'ACTIVE').length,
        total_campaigns: scope.campaigns.length,
        active_advertisers: activeAdvertisers,
        active_partners: activePartners,
        ...fleetKpis
      },
      daily_series: [...dayMap.values()].sort((a, b) => a.day.localeCompare(b.day)),
      heatmap,
      rankings: {
        contents: [...contentMap.values()].sort((a, b) => b.plays - a.plays).slice(0, 15),
        terminals: [...terminalMap.values()].sort((a, b) => b.plays - a.plays).slice(0, 15),
        regions: [...regionMap.values()].map((r) => ({ region: r.region, plays: r.plays, screen_count: r.screens.size })).sort((a, b) => b.plays - a.plays).slice(0, 15),
        campaigns: campaignProgress
      },
      audience,
      queues_analytics: queuesAnalytics,
      drilldown_events: filteredEvents.slice(0, 60),
      filter_options: {
        terminals: filterTerminals,
        advertisers: filterAdvertisers,
        campaigns: scope.campaigns.map((c) => ({ id: c.id, name: c.name, status: c.status }))
      },
      metric_definitions: [
        { key: 'total_plays', label: 'Exibições no período', source: 'playback_events', formula: 'COUNT(eventos reportados no período e filtros ativos)', timezone: 'America/Sao_Paulo', refresh_frequency: 'Tempo real (a cada sync do Player)', caveat: 'Reflete reproduções concluídas enviadas pelo Player; não comprova estado físico do monitor.' },
        { key: 'total_duration_seconds', label: 'Tempo total reportado', source: 'playback_events.duration_seconds', formula: 'SUM(duration_seconds > 0)', timezone: 'America/Sao_Paulo', refresh_frequency: 'Tempo real', caveat: 'Eventos legados sem duração gravada são contabilizados à parte sem inflar a soma.' },
        { key: 'plays_delta_pct', label: 'Variação vs. período anterior', source: 'playback_events', formula: '((atual - anterior) / anterior) × 100 em janela anterior de mesma quantidade de dias', timezone: 'America/Sao_Paulo', refresh_frequency: 'Sob consulta', caveat: 'Quando o período anterior tem 0 eventos, exibe +100% se houver exibições no atual.' },
        { key: 'uptime_pct', label: 'Disponibilidade da frota', source: 'terminals + devices.last_seen_at', formula: '(telas online na janela recente / telas ativas) × 100', timezone: 'UTC / instantâneo', refresh_frequency: 'Heartbeat contínuo', caveat: 'Mede comunicação recente com o servidor (heartbeat), não uptime histórico acumulado.' },
        { key: 'license_utilization_pct', label: 'Utilização de licenças', source: 'licenses', formula: '(licenças ACTIVE / total de licenças alocadas) × 100', timezone: 'Instantâneo', refresh_frequency: 'Instantâneo', caveat: 'Reflete licenças de reprodução de telas alocadas à empresa.' },
        { key: 'attainment_pct', label: 'Atingimento de meta', source: 'ad_campaigns + playback_events', formula: '(exibições reportadas vinculadas / target_plays) × 100', timezone: 'America/Sao_Paulo', refresh_frequency: 'Tempo real', caveat: 'Separa estritamente meta comercial planejada de exibições efetivamente reportadas.' },
        { key: 'queue_avg_wait_seconds', label: 'Tempo médio de espera (TME — Filas)', source: 'queue_tickets', formula: 'AVG(called_at - issued_at) em segundos', timezone: 'America/Sao_Paulo', refresh_frequency: 'Tempo real (módulo Filas)', caveat: 'Disponível apenas quando a assinatura TecPlay Filas está ativa; mede da emissão até a 1ª chamada.' },
        { key: 'queue_avg_service_seconds', label: 'Tempo médio de atendimento (TMA — Filas)', source: 'queue_tickets', formula: 'AVG(finished_at - service_started_at) em segundos (status COMPLETED)', timezone: 'America/Sao_Paulo', refresh_frequency: 'Tempo real (módulo Filas)', caveat: 'Depende do registro de início e conclusão pelo operador no console.' }
      ],
      planned_modules: {
        tecplay_filas: {
          status: queuesAnalytics?.licensed ? 'ACTIVE_WEB_MVP' : 'LICENSE_REQUIRED',
          note: queuesAnalytics?.licensed
            ? 'TecPlay Filas ativo nesta empresa (MVP operacional web + console + indicadores reais; integração nativa no APK Android Player planejada).'
            : 'Módulo TecPlay Filas disponível por assinatura independente das licenças de telas.'
        }
      }
    });
  }

  async function listSavedBiViews(req, res, orgId) {
    const kind = ctx.clean(req.query.kind, 20).toUpperCase();
    const clauses = ['organization_id=?', 'user_id=?'];
    const params = [orgId, req.session.user.id];
    if (kind === 'DASHBOARD' || kind === 'REPORT') { clauses.push('kind=?'); params.push(kind); }
    const rows = await ctx.all(ctx.db, `SELECT * FROM bi_saved_views WHERE ${clauses.join(' AND ')} ORDER BY updated_at DESC`, params);
    return ctx.ok(res, {
      views: rows.map((r) => ({ ...r, config: (() => { try { return JSON.parse(r.config_json || '{}'); } catch (_) { return {}; } })() }))
    });
  }

  async function saveBiView(req, res, orgId) {
    const name = ctx.clean(req.body?.name, 100);
    if (!name) return ctx.fail(res, 400, 'VIEW_NAME_REQUIRED', 'Informe um nome para salvar a visualização.');
    const kind = ctx.clean(req.body?.kind, 20).toUpperCase() === 'REPORT' ? 'REPORT' : 'DASHBOARD';
    const config = req.body?.config && typeof req.body.config === 'object' ? req.body.config : {};
    const viewId = ctx.id();
    const stamp = ctx.nowIso();
    await ctx.run(
      ctx.db,
      'INSERT INTO bi_saved_views(id,organization_id,user_id,kind,name,config_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
      [viewId, orgId, req.session.user.id, kind, name, JSON.stringify(config), stamp, stamp]
    );
    return ctx.ok(res, { view: { id: viewId, organization_id: orgId, user_id: req.session.user.id, kind, name, config, created_at: stamp, updated_at: stamp } });
  }

  async function deleteBiView(req, res, orgId, viewId) {
    await ctx.run(ctx.db, 'DELETE FROM bi_saved_views WHERE id=? AND organization_id=? AND user_id=?', [viewId, orgId, req.session.user.id]);
    return ctx.ok(res, { deleted: true, id: viewId });
  }

  async function resolveReportBranding(orgId) {
    if (!orgId) {
      const studioRow = await ctx.get(ctx.db, 'SELECT * FROM studio_branding_settings WHERE id=1');
      const pub = ctx.publicStudioBranding(studioRow);
      return {
        organization_id: null,
        organization_name: pub?.site_title || 'Sistema',
        site_title: pub?.site_title || 'Sistema',
        primary_color: pub?.studio_primary_color || '#2B6FD6',
        logo_url: pub?.studio_logo_url || pub?.login_logo_url || null,
        support_email: pub?.support_email || null,
        custom_domain: null
      };
    }
    const targetOrg = await ctx.get(ctx.db, 'SELECT id, name FROM organizations WHERE id=?', [orgId]);
    const resolved = await ctx.resolveOrganizationBranding(orgId);
    const pub = resolved?.branding && resolved?.organization ? ctx.publicOrganizationBranding(resolved.branding, resolved.organization.id) : null;
    const domain = await ctx.get(ctx.db, "SELECT hostname FROM organization_domains WHERE organization_id=? AND status='VERIFIED' ORDER BY updated_at DESC LIMIT 1", [orgId]);
    return {
      organization_id: orgId,
      organization_name: targetOrg?.name || resolved?.organization?.name || 'Empresa',
      site_title: pub?.site_title || targetOrg?.name || 'Sistema',
      primary_color: pub?.studio_primary_color || '#2B6FD6',
      logo_url: pub?.studio_logo_url || pub?.login_logo_url || null,
      support_email: pub?.support_email || null,
      custom_domain: domain?.hostname || null
    };
  }

  async function buildReportDomainDataset(orgId, user, category, query = {}) {
    const { from, to } = localDateRangeDefault(query);
    const scope = await resolveScopedCampaignConstraints(orgId, user, query);
    const isAdv = user?.commercialProfile?.profileType === 'ADVERTISER';
    const isPartner = user?.commercialProfile?.profileType === 'PARTNER';
    const partnerScreens = new Set(isPartner ? (user.commercialProfile.scopeTerminalIds || []) : []);
    const branding = await resolveReportBranding(orgId);

    if (category === 'playback') {
      if (isAdv || isPartner) {
        const allowedPl = scope.scopedPlaylistIds || [];
        const allowedTerm = scope.scopedTerminalIds || [];
        const where = ['pe.organization_id=?'];
        const params = [orgId];
        if (from) { where.push('pe.played_at>=?'); params.push(ctx.reportBoundary(from)); }
        if (to) { where.push('pe.played_at<=?'); params.push(ctx.reportBoundary(to, true)); }
        const sub = [];
        if (allowedPl.length) { sub.push(`pe.playlist_id IN (${allowedPl.map(() => '?').join(',')})`); params.push(...allowedPl); }
        if (allowedTerm.length) { sub.push(`pe.terminal_id IN (${allowedTerm.map(() => '?').join(',')})`); params.push(...allowedTerm); }
        where.push(sub.length ? `(${sub.join(isAdv ? ' AND ' : ' OR ')})` : '1=0');
        const scopedRows = await ctx.all(ctx.db, `SELECT pe.media_asset_id, COALESCE(ma.original_filename, pe.media_original_filename, pe.media_asset_id) AS original_filename,
          COALESCE(ma.media_type, pe.media_type, 'IMAGE') AS media_type, COUNT(*) AS play_count, COUNT(DISTINCT pe.terminal_id) AS terminal_count,
          COALESCE(SUM(pe.duration_seconds), 0) AS total_duration_seconds
          FROM playback_events pe LEFT JOIN media_assets ma ON ma.id=pe.media_asset_id
          WHERE ${where.join(' AND ')} GROUP BY pe.media_asset_id ORDER BY play_count DESC LIMIT 200`, params);
        const totalPlays = scopedRows.reduce((acc, r) => acc + Number(r.play_count || 0), 0);
        const totalDur = scopedRows.reduce((acc, r) => acc + Number(r.total_duration_seconds || 0), 0);
        return {
          category,
          title: 'Relatório de Exibição de Conteúdo',
          period: { from, to },
          timezone: 'America/Sao_Paulo',
          branding,
          methodology: 'Baseado apenas nas exibições das suas campanhas/telas autorizadas.',
          truncated: false,
          truncation_note: '',
          kpis: [
            { label: 'Total de exibições', value: String(totalPlays) },
            { label: 'Tempo total (s)', value: String(Math.round(totalDur)) },
            { label: 'Conteúdos exibidos', value: String(scopedRows.length) }
          ],
          columns: ['Conteúdo', 'Tipo', 'Exibições', 'Telas', 'Duração total (s)'],
          rows: scopedRows.map((c) => [c.original_filename || c.media_asset_id, c.media_type || '—', Number(c.play_count || 0), Number(c.terminal_count || 0), Math.round(Number(c.total_duration_seconds || 0))])
        };
      }
      const rep = await ctx.playbackReport(orgId, { ...query, from, to, limit: 200 });
      return {
        category,
        title: 'Relatório de Exibição de Conteúdo',
        period: { from, to },
        timezone: 'America/Sao_Paulo',
        branding: rep.branding || branding,
        methodology: 'Baseado em eventos de reprodução concluídos reportados pelo Player. Não comprova audiência ou estado físico do monitor.',
        truncated: Boolean(rep.events_truncated),
        truncation_note: rep.events_truncated ? `Exibindo ${rep.events_returned} de ${rep.summary.total_plays} eventos no período.` : '',
        kpis: [
          { label: 'Total de exibições', value: String(rep.summary?.total_plays || 0) },
          { label: 'Tempo total (s)', value: String(Math.round(Number(rep.summary?.total_duration_seconds || 0))) },
          { label: 'Telas com exibição', value: `${rep.sync_summary?.screens_with_plays || 0} / ${rep.sync_summary?.total_active_screens || 0}` },
          { label: 'Telas sem sincronizar', value: String(rep.sync_summary?.unsynced_screens || 0) }
        ],
        columns: ['Conteúdo', 'Tipo', 'Exibições', 'Telas', 'Duração total (s)'],
        rows: (rep.content || []).map((c) => [c.original_filename || c.media_asset_id, c.media_type || '—', Number(c.play_count || 0), Number(c.terminal_count || 0), Math.round(Number(c.total_duration_seconds || 0))])
      };
    }

    if (category === 'campaigns') {
      const fromIso = ctx.reportBoundary(from);
      const toIso = ctx.reportBoundary(to, true);
      const outRows = [];
      let totalTarget = 0;
      let totalReported = 0;
      for (const c of scope.campaigns) {
        const termIds = safeArray(c.terminal_ids_json);
        let reported = 0;
        if (c.playlist_id || termIds.length) {
          const w = ['organization_id=?', 'played_at>=?', 'played_at<=?'];
          const p = [orgId, fromIso, toIso];
          if (c.playlist_id) { w.push('playlist_id=?'); p.push(c.playlist_id); }
          if (termIds.length) { w.push(`terminal_id IN (${termIds.map(() => '?').join(',')})`); p.push(...termIds); }
          const r = await ctx.get(ctx.db, `SELECT COUNT(*) AS cnt FROM playback_events WHERE ${w.join(' AND ')}`, p);
          reported = Number(r?.cnt || 0);
        }
        const target = Number(c.target_plays || 0);
        totalTarget += target;
        totalReported += reported;
        const pct = target > 0 ? `${Math.round((reported / target) * 1000) / 10}%` : '—';
        outRows.push([c.name, c.advertiser_name || '—', c.partner_name || '—', c.status, c.start_date || '—', c.end_date || '—', target, reported, pct, c.region_label || '—']);
      }
      return {
        category,
        title: 'Relatório de Campanhas Publicitárias',
        period: { from, to },
        timezone: 'America/Sao_Paulo',
        branding,
        methodology: 'Separa estritamente metas comerciais planejadas (target_plays) de exibições efetivamente reportadas pelos Players no período.',
        truncated: false,
        truncation_note: '',
        kpis: [
          { label: 'Campanhas', value: String(scope.campaigns.length) },
          { label: 'Ativas', value: String(scope.campaigns.filter((c) => c.status === 'ACTIVE').length) },
          { label: 'Meta total', value: String(totalTarget) },
          { label: 'Exibições reportadas', value: String(totalReported) }
        ],
        columns: ['Campanha', 'Anunciante', 'Credenciado', 'Status', 'Início', 'Fim', 'Meta', 'Reportadas', 'Atingimento', 'Região'],
        rows: outRows
      };
    }

    if (category === 'advertisers' || category === 'partners') {
      if (isAdv && category === 'partners') {
        throw Object.assign(new Error('Sem acesso a relatório de credenciados.'), { statusCode: 403, code: 'REPORT_FORBIDDEN' });
      }
      const pType = category === 'partners' ? 'PARTNER' : 'ADVERTISER';
      // Anunciante vê só o próprio cadastro; credenciado vê só a si mesmo e os anunciantes vinculados a ele.
      const scopeClause = isAdv ? 'AND id=?' : (isPartner ? (category === 'partners' ? 'AND id=?' : 'AND parent_partner_id=?') : '');
      const scopeParams = isAdv || isPartner ? [user.commercialProfile.id] : [];
      const list = await ctx.all(ctx.db, `SELECT display_name, partner_type, contact_email, contact_phone, status, created_at FROM commercial_profiles WHERE organization_id=? AND profile_type=? ${scopeClause} ORDER BY display_name COLLATE NOCASE`, [orgId, pType, ...scopeParams]);
      return {
        category,
        title: category === 'partners' ? 'Relatório de Credenciados' : 'Relatório de Anunciantes',
        period: { from, to },
        timezone: 'America/Sao_Paulo',
        branding,
        methodology: 'Carteira comercial vinculada à empresa ativa, respeitando o isolamento de perfis.',
        truncated: false,
        truncation_note: '',
        kpis: [
          { label: 'Total cadastrado', value: String(list.length) },
          { label: 'Ativos', value: String(list.filter((p) => p.status === 'ACTIVE').length) }
        ],
        columns: ['Nome', 'Modalidade', 'E-mail', 'Telefone', 'Status', 'Criado em'],
        rows: list.map((p) => [p.display_name, p.partner_type || pType, p.contact_email || '—', p.contact_phone || '—', p.status, p.created_at])
      };
    }

    if (category === 'screens') {
      if (isAdv || isPartner) throw Object.assign(new Error('Sem acesso ao relatório operacional de telas.'), { statusCode: 403, code: 'REPORT_FORBIDDEN' });
      const ops = require('./operacao-produtividade')(ctx);
      const fleet = await ops.fleetOperationsSummary(orgId);
      return {
        category,
        title: 'Relatório Operacional de Telas',
        period: { from, to },
        timezone: 'America/Sao_Paulo',
        branding,
        methodology: 'Status operacional baseado no último heartbeat recebido pelo servidor. Telas sem comunicação recente constam como Offline.',
        truncated: false,
        truncation_note: '',
        kpis: [
          { label: 'Total de telas', value: String(fleet.summary?.total_screens || 0) },
          { label: 'Online', value: String(fleet.summary?.online_screens || 0) },
          { label: 'Offline', value: String(fleet.summary?.offline_screens || 0) },
          { label: 'Sem playlist', value: String(fleet.summary?.without_playlist || 0) }
        ],
        columns: ['Tela', 'Status', 'Online', 'Versão Player', 'Playlist ativa', 'Último contato'],
        rows: (fleet.screens || []).map((s) => [s.name, s.status, s.is_online ? 'Sim' : 'Não', s.app_version || '—', s.active_playlist_name || 'Sem playlist', s.last_seen_at || 'Nunca conectou'])
      };
    }

    if (category === 'licenses') {
      if (isAdv || isPartner) throw Object.assign(new Error('Sem acesso ao relatório de licenças.'), { statusCode: 403, code: 'REPORT_FORBIDDEN' });
      const lics = await ctx.all(ctx.db, 'SELECT license_number, status, valid_from, valid_until, expires_at FROM licenses WHERE allocated_organization_id=? ORDER BY created_at DESC', [orgId]);
      return {
        category,
        title: 'Relatório de Licenças de Telas',
        period: { from, to },
        timezone: 'America/Sao_Paulo',
        branding,
        methodology: 'Licenças de reprodução alocadas à empresa. Módulos adicionais como TecPlay Filas possuem licenciamento independente (planejado).',
        truncated: false,
        truncation_note: '',
        kpis: [
          { label: 'Total de licenças', value: String(lics.length) },
          { label: 'Ativas', value: String(lics.filter((l) => l.status === 'ACTIVE').length) },
          { label: 'Disponíveis', value: String(lics.filter((l) => l.status === 'AVAILABLE').length) }
        ],
        columns: ['Licença', 'Status', 'Início', 'Validade', 'Expiração'],
        rows: lics.map((l) => [l.license_number, l.status, l.valid_from || '—', l.valid_until || '—', l.expires_at || '—'])
      };
    }

    if (category === 'inventory') {
      if (isAdv) throw Object.assign(new Error('Sem acesso ao inventário comercial.'), { statusCode: 403, code: 'REPORT_FORBIDDEN' });
      const slotSeconds = Math.max(5, Math.min(300, Number(query.slotSeconds || 15) || 15));
      const operatingHours = Math.max(1, Math.min(24, Number(query.operatingHoursPerDay || 14) || 14));
      const cap = await ctx.advertisingCapacityForOrganization(orgId, { from, to, slotSeconds });
      const rows = (cap.screens || []).filter((s) => !isPartner || partnerScreens.has(s.terminal_id)).map((s) => {
        const s24 = Number(s.estimated_slots || 0);
        const sOp = Math.floor(s24 * (operatingHours / 24));
        return [s.terminal_name, s.status, s.playlist_name || '—', sOp, s24];
      });
      const totalOp = rows.reduce((a, r) => a + Number(r[3] || 0), 0);
      return {
        category,
        title: 'Relatório de Inventário Publicitário',
        period: { from, to },
        timezone: 'America/Sao_Paulo',
        branding,
        methodology: `Estimativa de slots para spot de ${slotSeconds}s em ${operatingHours}h operacionais/dia. Estimativas de capacidade não constituem garantia de veiculação.`,
        truncated: false,
        truncation_note: '',
        kpis: [
          { label: 'Telas avaliadas', value: String(rows.length) },
          { label: `Capacidade estimada (${operatingHours}h/dia)`, value: String(totalOp) },
          { label: 'Spot referência', value: `${slotSeconds}s` }
        ],
        columns: ['Tela', 'Status', 'Playlist', `Slots estimados (${operatingHours}h/dia)`, 'Slots teóricos (24h)'],
        rows
      };
    }

    if (category === 'audience') {
      const aud = require('./tecplay-audience')(ctx);
      const summary = await aud.audienceSummaryForOrganization(orgId, { from, to, dataMode: query.dataMode }, user);
      return {
        category,
        title: 'Relatório de Audiência Anônima (Audiência)',
        period: { from, to },
        timezone: 'America/Sao_Paulo',
        branding,
        methodology: `${summary.methodology.disclaimer}${summary.contains_synthetic_data ? ' ATENÇÃO: CONTÉM DADOS SINTÉTICOS DE LABORATÓRIO.' : ''}`,
        truncated: false,
        truncation_note: '',
        contains_synthetic_data: Boolean(summary.contains_synthetic_data),
        kpis: [
          { label: 'Presença estimada', value: String(summary.summary?.total_presence || 0) },
          { label: 'Oportunidades (OTS)', value: String(summary.summary?.total_ots || 0) },
          { label: 'Atenção estimada', value: String(summary.summary?.total_estimated_attention || 0) },
          { label: 'Tempo médio (s)', value: `${summary.summary?.avg_attention_seconds || 0}s` }
        ],
        columns: ['Tela', 'Localização', 'Presença estimada', 'OTS', 'Atenção estimada', 'Tempo médio (s)', 'Exibições'],
        rows: (summary.by_terminal || []).map((t) => [t.terminal_name, t.location_label || '—', t.presence_count, t.ots_count, t.estimated_attention_count, t.avg_attention_seconds, t.plays_in_bucket])
      };
    }

    if (category === 'queues') {
      if (isAdv || user?.commercialProfile) {
        throw Object.assign(new Error('Sem acesso aos relatórios do TecPlay Filas.'), { statusCode: 403, code: 'REPORT_FORBIDDEN' });
      }
      const filas = require('./tecplay-filas')(ctx);
      if (!(await filas.hasActiveQueueSubscription(orgId))) {
        throw Object.assign(new Error('Módulo TecPlay Filas não contratado para esta empresa.'), { statusCode: 403, code: 'QUEUE_MODULE_NOT_LICENSED' });
      }
      const qa = await filas.queueAnalyticsSummary(orgId, { from, to });
      return {
        category,
        title: 'Relatório Operacional de Atendimento (Filas)',
        period: { from, to },
        timezone: 'America/Sao_Paulo',
        branding,
        methodology: 'Métricas calculadas exclusivamente sobre senhas e eventos registrados no TecPlay Filas (TME = emissão até 1ª chamada; TMA = início até conclusão).',
        truncated: false,
        truncation_note: '',
        kpis: [
          { label: 'Senhas emitidas', value: String(qa.summary.issued_count) },
          { label: 'Concluídos', value: String(qa.summary.completed_count) },
          { label: 'Não comparecimentos', value: String(qa.summary.no_show_count) },
          { label: 'TME médio (s)', value: `${qa.summary.avg_wait_seconds}s` },
          { label: 'TMA médio (s)', value: `${qa.summary.avg_service_seconds}s` }
        ],
        columns: ['Serviço', 'Emitidas', 'Concluídas', 'Aguardando', 'Não comparecimentos'],
        rows: (qa.by_service || []).map((s) => [s.service_name, s.issued, s.completed, s.waiting, s.no_show])
      };
    }

    throw Object.assign(new Error('Categoria de relatório inválida.'), { statusCode: 400, code: 'REPORT_CATEGORY_INVALID' });
  }

  async function reportCenterDomainData(req, res, orgId) {
    const category = ctx.clean(req.query.category, 30).toLowerCase() || 'playback';
    try {
      const dataset = await buildReportDomainDataset(orgId, req.session.user, category, req.query);
      return ctx.ok(res, { report: dataset });
    } catch (error) {
      if (error.statusCode) return ctx.fail(res, error.statusCode, error.code || 'REPORT_ERROR', error.message);
      throw error;
    }
  }

  async function exportReportCenterCsv(req, res, orgId) {
    const user = req.session.user;
    const category = ctx.clean(req.query.category, 30).toLowerCase() || 'playback';
    const { from, to } = localDateRangeDefault(req.query);

    if (category === 'playback' && !user?.commercialProfile) {
      const wl = require('./whitelabel-reports')(ctx);
      const { csv, filename } = await wl.buildPlaybackReportCsv(orgId, { ...req.query, from, to });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.status(200).send(csv);
    }

    let dataset;
    try {
      dataset = await buildReportDomainDataset(orgId, user, category, { ...req.query, from, to });
    } catch (error) {
      if (error.statusCode) return ctx.fail(res, error.statusCode, error.code || 'REPORT_ERROR', error.message);
      throw error;
    }

    const rows = [
      ['Central de Relatórios', dataset.title],
      ['Empresa', dataset.branding?.organization_name || orgId],
      ['Período', `${dataset.period.from} até ${dataset.period.to}`],
      ['Fuso horário', dataset.timezone],
      ['Metodologia', dataset.methodology],
      ...(dataset.contains_synthetic_data ? [['Contém dados sintéticos', 'Sim']] : []),
      [],
      dataset.columns,
      ...dataset.rows
    ];

    const csv = '\uFEFF' + rows.map((r) => r.map(escapeCsvCellBi).join(';')).join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="tecplay-relatorio-${category}-${new Date().toISOString().slice(0, 10)}.csv"`);
    return res.status(200).send(csv);
  }

  return {
    biAnalyticsDashboard,
    listSavedBiViews,
    saveBiView,
    deleteBiView,
    reportCenterDomainData,
    exportReportCenterCsv
  };
};

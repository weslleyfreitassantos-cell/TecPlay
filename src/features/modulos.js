// Módulos do TecPlay (YouTube, TikTok, Instagram, música etc.).
// Funções que antes ficavam dentro de createApp. ctx dá acesso às demais variáveis e funções de createApp.
module.exports = function create(ctx) {
  function parseModuleConfig(value) { try { return value && typeof value === 'string' ? JSON.parse(value || '{}') : (value && typeof value === 'object' ? value : {}); } catch (_) { return {}; } }

  function moduleResourceConfig(value, moduleKey = '') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    if (moduleKey === 'frame') {
      return ctx.normalizeFrameConfig(value) || {};
    }
    if (moduleKey === 'footer') {
      const normalized = ctx.normalizeFrameConfig({ layoutKey: 'footer', footer: { ...value, enabled: true } });
      if (!normalized?.footer) return {};
      const { footerResourceId, ...footer } = normalized.footer;
      return footer;
    }
    if (moduleKey === 'music') return { assetIds: [...new Set((Array.isArray(value.assetIds) ? value.assetIds : []).map((assetId) => ctx.clean(assetId, 100)).filter(Boolean))].slice(0, 100), ...(typeof value.orientation === 'string' && ['landscape', 'portrait', 'horizontal', 'vertical'].includes(value.orientation.toLowerCase()) ? { orientation: value.orientation.toLowerCase() } : {}) };
    const allowed = ['displayMode', 'timezone', 'city', 'country', 'countryCode', 'admin1', 'language', 'limit', 'accountType', 'latitude', 'longitude', 'unit', 'fontFamily', 'fontSize', 'textColor', 'titleColor', 'sourceColor', 'accentColor', 'backgroundUrl', 'iconStyle', 'templateKey', 'layout', 'forecast', 'fetchedAt', 'geocodeLabel', 'orientation', 'leagueCode', 'sourceId', 'sourceName', 'refreshPolicy'];
    const output = {};
    for (const key of allowed) {
      if (value[key] === undefined || value[key] === null) continue;
      if (moduleKey === 'weather' && ['forecast', 'layout'].includes(key)) { if (key === 'forecast') { const forecast = value[key] || {}; const numeric = (v) => v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null; output[key] = { days: (Array.isArray(forecast.days) ? forecast.days : []).slice(0, 7).map((day) => ({ date: ctx.clean(day.date, 30), code: numeric(day.code), max: numeric(day.max), min: numeric(day.min) })), currentTemp: numeric(forecast.currentTemp), currentCode: numeric(forecast.currentCode), isDay: forecast.isDay === true, currentTime: ctx.clean(forecast.currentTime, 30), fetchedAt: ctx.clean(forecast.fetchedAt, 60) }; } else output[key] = value[key]; continue; }
      if (['latitude', 'longitude'].includes(key)) { const number = Number(value[key]); if (Number.isFinite(number)) output[key] = number; continue; }
      if (key === 'fontSize') { const number = Math.round(Number(value[key])); if (Number.isFinite(number)) output[key] = Math.max(14, Math.min(96, number)); continue; }
      output[key] = ctx.clean(value[key], 240);
    }
    return output;
  }

  function moduleResourcePublic(resource) {
    if (!resource) return null;
    let config = {};
    try { config = JSON.parse(resource.config_json || '{}'); } catch (_) { config = {}; }
    return {
      id: resource.id,
      organization_id: resource.organization_id,
      module_key: resource.module_key,
      resource_type: resource.resource_type,
      resource_type_label: resource.resource_type_label || resource.resource_type,
      name: resource.name,
      url: resource.url || null,
      rss_url: resource.module_key === 'tiktok' && ['playlist', 'collection'].includes(String(resource.resource_type || '').toLowerCase())
        ? `/api/techplay/public/tiktok/resources/${encodeURIComponent(resource.id)}/rss.xml`
        : null,
      identifier: resource.identifier || null,
      config,
      schedule: (() => { try { return resource.schedule_json ? JSON.parse(resource.schedule_json) : null; } catch (_) { return null; } })(),
      status: resource.status,
      attached: Boolean(Number(resource.attached || 0)),
      playlist_count: Number(resource.playlist_count || 0),
      created_at: resource.created_at,
      updated_at: resource.updated_at
    };
  }

  function moduleResourceType(module, value, fallback = '') {
    const candidate = ctx.clean(value || fallback, 60).toLowerCase();
    return module.resourceTypes.find((type) => type.key === candidate) || null;
  }

  async function syncFrameFooterToLibrary(orgId, frameId, frameName, frameConfig) {
    const footer = frameConfig?.footer;
    if (!footer || !footer.enabled) return frameConfig;
    const stamp = ctx.nowIso();
    let footerId = ctx.clean(footer.footerResourceId, 100);
    if (footerId) {
      const existing = await ctx.get(ctx.db, "SELECT id FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key='footer' AND status='ACTIVE'", [footerId, orgId]);
      if (existing) {
        const { footerResourceId, ...cleanFooter } = footer;
        await ctx.run(ctx.db, "UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key='footer'", [JSON.stringify(cleanFooter), stamp, footerId, orgId]);
        await updateLinkedFrameFooters(orgId, footerId, cleanFooter);
        return frameConfig;
      }
      footerId = '';
    }
    const newFooterId = ctx.id();
    const baseLabel = ctx.clean(frameName, 120) || 'Playlist';
    const footerName = baseLabel.toLowerCase().startsWith('rodap') ? baseLabel : `Rodapé · ${baseLabel}`;
    const storedFooter = { ...footer, enabled: true, footerResourceId: newFooterId };
    const { footerResourceId, ...libraryFooter } = storedFooter;
    await ctx.run(ctx.db, `INSERT INTO techplay_module_resources
      (id,organization_id,module_key,resource_type,name,url,identifier,config_json,status,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`, [newFooterId, orgId, 'footer', 'footer', footerName.slice(0, 160), null, null, JSON.stringify(libraryFooter), 'ACTIVE', stamp, stamp]);
    const updatedFrameConfig = { ...frameConfig, footer: storedFooter };
    if (frameId) {
      await ctx.run(ctx.db, "UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key='frame'", [JSON.stringify(updatedFrameConfig), stamp, frameId, orgId]);
    }
    return updatedFrameConfig;
  }

  async function updateLinkedFrameFooters(orgId, footerId, footer) {
    const frames = await ctx.all(ctx.db, "SELECT id,config_json FROM techplay_module_resources WHERE organization_id=? AND module_key='frame' AND status='ACTIVE'", [orgId]);
    for (const frame of frames) {
      const config = parseModuleConfig(frame.config_json);
      if (config.footer?.footerResourceId !== footerId) continue;
      const next = { ...config, footer: { ...footer, enabled: config.footer.enabled, footerResourceId: footerId } };
      await ctx.run(ctx.db, "UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key='frame'", [JSON.stringify(next), ctx.nowIso(), frame.id, orgId]);
    }
  }

  async function backfillOrphanFrameFooters(orgId) {
    const frames = await ctx.all(ctx.db, `SELECT r.id, r.name, r.config_json,
      (SELECT p.name FROM playlist_techplay_module_resources pmr JOIN playlists p ON p.id=pmr.playlist_id WHERE pmr.resource_id=r.id LIMIT 1) AS playlist_name
      FROM techplay_module_resources r
      WHERE r.organization_id=? AND r.module_key='frame' AND r.status='ACTIVE'`, [orgId]);
    for (const frame of frames) {
      let cfg = {};
      try { cfg = JSON.parse(frame.config_json || '{}'); } catch (_) { continue; }
      if (!cfg?.footer?.enabled) continue;
      const linkedId = ctx.clean(cfg.footer.footerResourceId, 100);
      if (linkedId) {
        const exists = await ctx.get(ctx.db, "SELECT id FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key='footer' AND status='ACTIVE'", [linkedId, orgId]);
        if (exists) continue;
      }
      await syncFrameFooterToLibrary(orgId, frame.id, frame.playlist_name || frame.name || 'Playlist', cfg);
    }
  }

  async function moduleResourceRows(orgId, moduleKey, playlistId = '') {
    const module = ctx.techPlayModule(moduleKey);
    if (!module) return [];
    if (module.key === 'footer') {
      try { await backfillOrphanFrameFooters(orgId); } catch (_) {}
    }
    let resources = await ctx.all(ctx.db, `SELECT r.*,
      EXISTS (SELECT 1 FROM playlist_techplay_module_resources pmr WHERE pmr.resource_id=r.id AND pmr.playlist_id=?) AS attached,
      (SELECT COUNT(*) FROM playlist_techplay_module_resources pmr2 WHERE pmr2.resource_id=r.id) AS playlist_count
      FROM techplay_module_resources r
      WHERE r.organization_id=? AND r.module_key=?
      ORDER BY r.created_at DESC, r.name COLLATE NOCASE`, [playlistId || '', orgId, module.key]);
    if (module.key === 'weather') {
      const refreshed = [];
      for (const resource of resources) {
        try { refreshed.push(await ctx.refreshWeatherResource(resource)); } catch (error) { resource.weather_error = error.message; refreshed.push(resource); }
      }
      resources = refreshed;
    }
    return resources.map((resource) => ({ ...resource, resource_type_label: moduleResourceType(module, resource.resource_type)?.label || resource.resource_type }));
  }

  function moduleRouteOrganizationId(req) { return req.params.orgId || ctx.organizationId(req); }

  function registerTechPlayModuleRoutes(prefix, viewerMiddleware, managerMiddleware, attachExtraMiddleware = []) {
    ctx.app.get(`${prefix}/techplay/modules/weather/resources/:resourceId`, ...viewerMiddleware, async (req, res) => {
      const orgId = moduleRouteOrganizationId(req);
      const resource = await ctx.get(ctx.db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [req.params.resourceId, orgId, 'weather', 'ACTIVE']);
      if (!resource) return ctx.fail(res, 404, 'WEATHER_RESOURCE_NOT_FOUND', 'Previsão não encontrada.');
      try { await ctx.refreshWeatherResource(resource); } catch (_) { /* Retain the last known forecast during provider outages. */ }
      return ctx.ok(res, { resource: moduleResourcePublic(resource) });
    });
    ctx.app.get(`${prefix}/techplay/modules`, ...viewerMiddleware, async (req, res) => {
      const orgId = moduleRouteOrganizationId(req);
      const counts = await ctx.all(ctx.db, 'SELECT module_key, COUNT(*) AS count FROM techplay_module_resources WHERE organization_id=? AND status=? GROUP BY module_key', [orgId, 'ACTIVE']);
      const countByModule = new Map(counts.map((row) => [row.module_key, Number(row.count || 0)]));
      return ctx.ok(res, { modules: ctx.TECHPLAY_MODULES.map((module) => ({ ...ctx.techPlayModulePublic(module), resource_count: countByModule.get(module.key) || 0 })) });
    });
    ctx.app.get(`${prefix}/techplay/modules/:moduleKey`, ...viewerMiddleware, async (req, res) => {
      const module = ctx.techPlayModule(req.params.moduleKey);
      if (!module) return ctx.fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const orgId = moduleRouteOrganizationId(req);
      const playlistId = ctx.clean(req.query.playlistId || req.query.playlist_id, 100);
      if (playlistId && !(await ctx.get(ctx.db, 'SELECT id FROM playlists WHERE id=? AND organization_id=? AND status=?', [playlistId, orgId, 'ACTIVE']))) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
      const resources = await moduleResourceRows(orgId, module.key, playlistId);
      return ctx.ok(res, { module: ctx.techPlayModulePublic(module), playlistId: playlistId || null, resources: resources.map(moduleResourcePublic), ...(module.key === 'frame' ? { layouts: Object.values(ctx.FRAME_LAYOUTS) } : {}) });
    });
    ctx.app.patch(`${prefix}/techplay/modules/:moduleKey/resources/:resourceId/schedule`, ...managerMiddleware, async (req, res) => {
      const module = ctx.techPlayModule(req.params.moduleKey);
      if (!module) return ctx.fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const orgId = moduleRouteOrganizationId(req), resourceId = ctx.clean(req.params.resourceId, 100);
      const resource = await ctx.get(ctx.db, 'SELECT id FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [resourceId, orgId, module.key, 'ACTIVE']);
      if (!resource) return ctx.fail(res, 404, 'TECHPLAY_MODULE_RESOURCE_NOT_FOUND', 'Conteúdo não encontrado nesta empresa.');
      const schedule = await ctx.validateContentSchedule(req, res, orgId);
      if (!schedule) return undefined;
      const stamp = ctx.nowIso();
      await ctx.withTransaction(ctx.db, async () => {
        await ctx.run(ctx.db, 'UPDATE techplay_module_resources SET schedule_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [JSON.stringify(schedule), stamp, resourceId, orgId, module.key]);
        await ctx.run(ctx.db, 'UPDATE playlist_techplay_module_resources SET schedule_json=NULL,updated_at=? WHERE resource_id=? AND organization_id=?', [stamp, resourceId, orgId]);
        await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_MODULE_RESOURCE_SCHEDULE_UPDATED', null, { organizationId: orgId, moduleKey: module.key, schedule });
      });
      return ctx.ok(res, { schedule });
    });
    ctx.app.delete(`${prefix}/techplay/modules/:moduleKey/resources/:resourceId/schedule`, ...managerMiddleware, async (req, res) => {
      const module = ctx.techPlayModule(req.params.moduleKey);
      if (!module) return ctx.fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const orgId = moduleRouteOrganizationId(req), resourceId = ctx.clean(req.params.resourceId, 100);
      const resource = await ctx.get(ctx.db, 'SELECT id FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [resourceId, orgId, module.key, 'ACTIVE']);
      if (!resource) return ctx.fail(res, 404, 'TECHPLAY_MODULE_RESOURCE_NOT_FOUND', 'Conteúdo não encontrado nesta empresa.');
      await ctx.run(ctx.db, 'UPDATE techplay_module_resources SET schedule_json=NULL,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [ctx.nowIso(), resourceId, orgId, module.key]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_MODULE_RESOURCE_SCHEDULE_DELETED', null, { organizationId: orgId, moduleKey: module.key });
      return ctx.ok(res, { deleted: true });
    });
    ctx.app.get(`${prefix}/techplay/modules/music/radios/search`, ...viewerMiddleware, async (req, res) => {
      const name = ctx.clean(req.query.name, 100);
      const countryCode = ctx.clean(req.query.countryCode, 2).toUpperCase();
      const genre = ctx.clean(req.query.genre, 40).toLowerCase();
      const allowedCountries = new Set(['BR', 'PT', 'US', 'AR']);
      const allowedGenres = new Set(['sertanejo', 'pop', 'rock', 'news', 'gospel']);
      if (countryCode && !allowedCountries.has(countryCode)) return ctx.fail(res, 400, 'INVALID_RADIO_COUNTRY', 'País inválido.');
      if (genre && !allowedGenres.has(genre)) return ctx.fail(res, 400, 'INVALID_RADIO_GENRE', 'Gênero inválido.');
      const cacheKey = `${countryCode}|${genre}|${name.toLocaleLowerCase()}`;
      const cached = ctx.radioDirectoryCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) return ctx.ok(res, { stations: cached.stations });
      const query = new URLSearchParams({ hls: 'false', limit: '100' });
      if (countryCode) query.set('country', countryCode.toLowerCase());
      const supportedGenres = new Set(['pop', 'rock', 'news']);
      if (genre && supportedGenres.has(genre)) query.set('genre', genre);
      else if (genre || name) query.set('q', genre || name);
      try {
        const upstream = await fetch(`https://www.onlineradios.app/api/v1/stations?${query}`, {
          headers: { 'User-Agent': 'TecPlay/1.0 (radio search)', Accept: 'application/json' },
          signal: AbortSignal.timeout(9000)
        });
        if (!upstream.ok) throw new Error(`Online radio directory returned ${upstream.status}`);
        const payload = await upstream.json();
        let stations = Array.isArray(payload.stations) ? payload.stations : [];
        if (name) stations = stations.filter((station) => `${station.name} ${(station.tags || []).join(' ')}`.toLocaleLowerCase().includes(name.toLocaleLowerCase()));
        stations = stations.slice(0, 36).filter((station) => ctx.validExternalUrl(station.stream_url)).map((station) => ({
          id: ctx.clean(String(station.id), 100), name: ctx.clean(station.name, 160), country: ctx.clean(station.country, 80), countryCode: ctx.clean(station.country, 2).toUpperCase(),
          tags: ctx.clean(Array.isArray(station.tags) ? station.tags.join(', ') : station.tags, 240), codec: ctx.clean(station.content_type, 20), bitrate: 0, homepage: ctx.validExternalUrl(station.website), stationUrl: ctx.validExternalUrl(station.station_url), streamUrl: ctx.validExternalUrl(station.stream_url), favicon: ctx.validExternalUrl(station.logo_url)
        })).filter((station) => station.name && station.streamUrl);
        if (ctx.radioDirectoryCache.size >= 50) ctx.radioDirectoryCache.delete(ctx.radioDirectoryCache.keys().next().value);
        ctx.radioDirectoryCache.set(cacheKey, { stations, expiresAt: Date.now() + 60 * 60 * 1000 });
        return ctx.ok(res, { stations });
      } catch (_) { return ctx.fail(res, 502, 'RADIO_SEARCH_UNAVAILABLE', 'Não foi possível buscar rádios agora. Tente novamente em instantes.'); }
    });
    ctx.app.post(`${prefix}/techplay/modules/music/upload`, ...managerMiddleware,
      (req, res, next) => ctx.mediaUpload.array('files', 30)(req, res, (error) => error ? ctx.failMediaUpload(res, error) : next()),
      ctx.mediaUploadCleanup,
      async (req, res) => {
        if (!(req.files || []).length || req.files.some((file) => !/\.mp3$/i.test(file.originalname || '') || file.mimetype !== 'audio/mpeg')) return ctx.fail(res, 400, 'MP3_REQUIRED', 'Selecione somente arquivos MP3.');
        return ctx.saveMediaUploads(req, res, moduleRouteOrganizationId(req), prefix === '/api/org' ? '/api/org/media' : `/api/organizations/${encodeURIComponent(moduleRouteOrganizationId(req))}/media`);
      });
    ctx.app.get(`${prefix}/techplay/modules/weather/geocode`, ...viewerMiddleware, async (req, res) => {
      try { const locations = await ctx.weatherGeocodeLocations({ city: req.query.city, countryCode: req.query.countryCode, admin1: req.query.admin1 }); if (!locations.length) throw Object.assign(new Error('Cidade não encontrada. Confira o nome e o estado informados.'), { statusCode: 404, code: 'WEATHER_LOCATION_NOT_FOUND' }); return ctx.ok(res, { locations }); } catch (error) { return ctx.fail(res, error.statusCode || 502, error.code || 'WEATHER_GEOCODE_FAILED', error.message); }
    });
    ctx.app.get(`${prefix}/techplay/modules/weather/reverse-geocode`, ...viewerMiddleware, async (req, res) => {
      try { return ctx.ok(res, { location: await ctx.weatherReverseGeocode({ latitude: req.query.latitude, longitude: req.query.longitude, detail: req.query.detail === '1' }) }); } catch (error) { return ctx.fail(res, error.statusCode || 502, error.code || 'WEATHER_REVERSE_GEOCODE_FAILED', error.message); }
    });
    ctx.app.get(`${prefix}/techplay/modules/weather/forecast`, ...viewerMiddleware, async (req, res) => {
      try {
        const latitude = Number(req.query.latitude); const longitude = Number(req.query.longitude); const unit = String(req.query.unit || 'CELSIUS').toUpperCase();
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return ctx.fail(res, 400, 'WEATHER_COORDINATES_REQUIRED', 'Informe coordenadas válidas.');
        return ctx.ok(res, { forecast: await ctx.weatherForecast({ latitude, longitude }, unit === 'FAHRENHEIT' ? 'FAHRENHEIT' : 'CELSIUS') });
      } catch (error) { return ctx.fail(res, error.statusCode || 502, error.code || 'WEATHER_FORECAST_FAILED', error.message); }
    });
    ctx.app.post(`${prefix}/techplay/modules/youtube/lives`, ...managerMiddleware, async (req, res) => {
      const youtubeUrl = ctx.validExternalUrl(req.body.youtubeUrl || req.body.url);
      if (!youtubeUrl || !/(?:youtube\.com|youtu\.be)\//i.test(youtubeUrl)) return ctx.fail(res, 400, 'INVALID_YOUTUBE_LIVE_URL', 'Informe um link válido de uma live do YouTube.');
      const orgId = moduleRouteOrganizationId(req);
      let remote;
      try {
        remote = await ctx.tecredes.convertLive(youtubeUrl);
      } catch (error) {
        return ctx.fail(res, error.statusCode || 502, error.code || 'TECREDES_LIVE_UNAVAILABLE', error.message || 'Não foi possível gerar a live no servidor do Tec Redes.');
      }
      if (!remote?.videoId || !remote?.serverUrl) return ctx.fail(res, 502, 'TECREDES_LIVE_INVALID_RESPONSE', 'O servidor do Tec Redes não retornou os dados da live.');
      const metadata = remote.metadata && typeof remote.metadata === 'object' ? remote.metadata : {};
      const resourceId = ctx.id(), stamp = ctx.nowIso();
      const title = ctx.clean(metadata.title || remote.videoId, 160);
      const channel = ctx.clean(metadata.channel, 160) || null;
      const config = {
        sourceUrl: youtubeUrl,
        videoId: ctx.clean(remote.videoId, 120),
        token: ctx.clean(remote.token, 240) || null,
        serverUrl: ctx.validExternalUrl(remote.serverUrl) || null,
        title,
        channel,
        status: ctx.clean(remote.status, 40) || 'active',
        remoteOwner: ctx.tecredes.liveOwner,
        remoteCreatedAt: ctx.clean(remote.createdAt, 80) || stamp,
        persistenceOrder: remote.persistenceOrder ?? null
      };
      await ctx.run(ctx.db, `INSERT INTO techplay_module_resources
        (id,organization_id,module_key,resource_type,name,url,identifier,config_json,status,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)`, [resourceId, orgId, 'youtube', 'live', title, youtubeUrl, config.videoId, JSON.stringify(config), 'ACTIVE', stamp, stamp]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_YOUTUBE_LIVE_CREATED', null, { organizationId: orgId, videoId: config.videoId });
      const resource = await moduleResourceRows(orgId, 'youtube').then((rows) => rows.find((row) => row.id === resourceId));
      return ctx.ok(res, { resource: moduleResourcePublic(resource) });
    });
    ctx.app.post(`${prefix}/techplay/modules/youtube/lives/:resourceId/stop`, ...managerMiddleware, async (req, res) => {
      const orgId = moduleRouteOrganizationId(req), resourceId = ctx.clean(req.params.resourceId, 100);
      const resource = await ctx.get(ctx.db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND resource_type=? AND status=?', [resourceId, orgId, 'youtube', 'live', 'ACTIVE']);
      if (!resource) return ctx.fail(res, 404, 'TECHPLAY_YOUTUBE_LIVE_NOT_FOUND', 'Live do YouTube não encontrada.');
      let config = {};
      try { config = JSON.parse(resource.config_json || '{}'); } catch (_) { config = {}; }
      const videoId = ctx.clean(config.videoId || resource.identifier, 120);
      if (!videoId) return ctx.fail(res, 400, 'TECHPLAY_YOUTUBE_LIVE_ID_MISSING', 'A live não possui um identificador válido.');
      try {
        await ctx.tecredes.stopLive(videoId);
      } catch (error) {
        return ctx.fail(res, error.statusCode || 502, error.code || 'TECREDES_LIVE_STOP_FAILED', error.message || 'Não foi possível finalizar a live no servidor do Tec Redes.');
      }
      const nextConfig = { ...config, status: 'stopped', stoppedAt: ctx.nowIso() };
      await ctx.run(ctx.db, 'UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [JSON.stringify(nextConfig), ctx.nowIso(), resourceId, orgId, 'youtube']);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_YOUTUBE_LIVE_STOPPED', null, { organizationId: orgId, videoId });
      const updated = await moduleResourceRows(orgId, 'youtube').then((rows) => rows.find((row) => row.id === resourceId));
      return ctx.ok(res, { resource: moduleResourcePublic(updated) });
    });
    ctx.app.post(`${prefix}/techplay/modules/:moduleKey/resources`, ...managerMiddleware, async (req, res) => {
      const module = ctx.techPlayModule(req.params.moduleKey);
      if (!module) return ctx.fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const name = ctx.clean(req.body.name, 160);
      const type = moduleResourceType(module, req.body.resourceType || req.body.resource_type, module.resourceTypes[0]?.key);
      let resourceUrl = req.body.url ? ctx.validExternalUrl(req.body.url) : null;
      const submittedConfig = req.body.config && typeof req.body.config === 'object' ? req.body.config : {};
      const identifier = ctx.clean(req.body.identifier || req.body.handle || req.body.city || submittedConfig.city || req.body.code, 180) || null;
      const normalizedConfig = moduleResourceConfig(submittedConfig, module.key);
      const orgId = moduleRouteOrganizationId(req);
      if (module.key === 'championships') {
        const source = await ctx.get(ctx.db, 'SELECT id,name,url FROM external_content_sources WHERE id=? AND organization_id=? AND status=?', [ctx.clean(normalizedConfig.sourceId, 100), orgId, 'ACTIVE']);
        if (!source || !normalizedConfig.leagueCode || !['landscape', 'portrait'].includes(normalizedConfig.orientation)) return ctx.fail(res, 400, 'INVALID_CHAMPIONSHIP_SOURCE', 'Selecione um campeonato, uma orientação e uma fonte RSS ativa desta empresa.');
        normalizedConfig.sourceName = source.name;
        resourceUrl = source.url;
      }
      if (!name || !type || (req.body.url && !resourceUrl) || (module.key === 'frame' && !normalizedConfig.layoutKey)) return ctx.fail(res, 400, 'INVALID_TECHPLAY_MODULE_RESOURCE', 'Confira o modelo, as regiões e as opções do rodapé.');
      const resourceId = ctx.id(), stamp = ctx.nowIso();
      await ctx.run(ctx.db, `INSERT INTO techplay_module_resources
        (id,organization_id,module_key,resource_type,name,url,identifier,config_json,status,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)`, [resourceId, orgId, module.key, type.key, name, resourceUrl, identifier, JSON.stringify(normalizedConfig), 'ACTIVE', stamp, stamp]);
      if (module.key === 'frame' && normalizedConfig?.footer?.enabled) {
        await syncFrameFooterToLibrary(orgId, resourceId, name, normalizedConfig);
      }
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_MODULE_RESOURCE_CREATED', null, { organizationId: orgId, moduleKey: module.key, resourceType: type.key });
      const resource = await moduleResourceRows(orgId, module.key).then((rows) => rows.find((row) => row.id === resourceId));
      return ctx.ok(res, { resource: moduleResourcePublic(resource) });
    });
    ctx.app.patch(`${prefix}/techplay/modules/:moduleKey/resources/:resourceId`, ...managerMiddleware, async (req, res) => {
      const module = ctx.techPlayModule(req.params.moduleKey);
      if (!module) return ctx.fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const orgId = moduleRouteOrganizationId(req), resourceId = ctx.clean(req.params.resourceId, 100);
      const current = await ctx.get(ctx.db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=?', [resourceId, orgId, module.key]);
      if (!current) return ctx.fail(res, 404, 'TECHPLAY_MODULE_RESOURCE_NOT_FOUND', 'Recurso não encontrado.');
      if (current.shared_origin_id && req.session?.user?.role !== 'SUPER_ADMIN') return ctx.fail(res, 403, 'SHARED_CONTENT_READ_ONLY', 'Conteúdo compartilhado pela plataforma não pode ser alterado, copiado ou modificado.');
      const name = ctx.clean(req.body.name ?? current.name, 160);
      const type = moduleResourceType(module, req.body.resourceType || req.body.resource_type, current.resource_type);
      let resourceUrl = req.body.url === undefined ? current.url : (req.body.url ? ctx.validExternalUrl(req.body.url) : null);
      const submittedConfig = req.body.config && typeof req.body.config === 'object' ? req.body.config : {};
      const identifier = req.body.identifier === undefined && req.body.handle === undefined ? ctx.clean(submittedConfig.city || current.identifier, 180) || null : ctx.clean(req.body.identifier || req.body.handle, 180) || null;
      const status = ['ACTIVE', 'INACTIVE'].includes(req.body.status) ? req.body.status : current.status;
      const normalizedConfig = req.body.config === undefined ? null : moduleResourceConfig(submittedConfig, module.key);
      if (module.key === 'championships' && normalizedConfig) {
        const source = await ctx.get(ctx.db, 'SELECT id,name,url FROM external_content_sources WHERE id=? AND organization_id=? AND status=?', [ctx.clean(normalizedConfig.sourceId, 100), orgId, 'ACTIVE']);
        if (!source || !normalizedConfig.leagueCode || !['landscape', 'portrait'].includes(normalizedConfig.orientation)) return ctx.fail(res, 400, 'INVALID_CHAMPIONSHIP_SOURCE', 'Selecione um campeonato, uma orientação e uma fonte RSS ativa desta empresa.');
        normalizedConfig.sourceName = source.name;
        resourceUrl = source.url;
      }
      if (!name || !type || (req.body.url && !resourceUrl) || (module.key === 'frame' && req.body.config !== undefined && !normalizedConfig.layoutKey)) return ctx.fail(res, 400, 'INVALID_TECHPLAY_MODULE_RESOURCE', 'Confira o modelo, as regiões e as opções do rodapé.');
      const config = req.body.config === undefined ? current.config_json : JSON.stringify(normalizedConfig);
      await ctx.run(ctx.db, `UPDATE techplay_module_resources SET resource_type=?,name=?,url=?,identifier=?,config_json=?,status=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?`, [type.key, name, resourceUrl, identifier, config, status, ctx.nowIso(), resourceId, orgId, module.key]);
      if (module.key === 'frame' && normalizedConfig?.footer?.enabled) {
        await syncFrameFooterToLibrary(orgId, resourceId, name, normalizedConfig);
      }
      if (module.key === 'footer' && normalizedConfig && status === 'ACTIVE') {
        await updateLinkedFrameFooters(orgId, resourceId, normalizedConfig);
      }
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_MODULE_RESOURCE_UPDATED', null, { organizationId: orgId, moduleKey: module.key });
      const resource = await moduleResourceRows(orgId, module.key).then((rows) => rows.find((row) => row.id === resourceId));
      return ctx.ok(res, { resource: moduleResourcePublic(resource) });
    });
    ctx.app.delete(`${prefix}/techplay/modules/:moduleKey/resources/:resourceId`, ...managerMiddleware, async (req, res) => {
      const module = ctx.techPlayModule(req.params.moduleKey);
      if (!module) return ctx.fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const orgId = moduleRouteOrganizationId(req), resourceId = ctx.clean(req.params.resourceId, 100);
      const resource = await ctx.get(ctx.db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=?', [resourceId, orgId, module.key]);
      if (!resource) return ctx.fail(res, 404, 'TECHPLAY_MODULE_RESOURCE_NOT_FOUND', 'Recurso não encontrado.');
      if (resource.shared_origin_id && req.session?.user?.role !== 'SUPER_ADMIN') return ctx.fail(res, 403, 'SHARED_CONTENT_READ_ONLY', 'Conteúdo compartilhado pela plataforma não pode ser alterado, copiado ou modificado.');
      const musicLinks = module.key === 'music' && resource.resource_type === 'playlist' ? await ctx.all(ctx.db, 'SELECT DISTINCT playlist_id FROM playlist_music_resource_items WHERE resource_id=?', [resourceId]) : [];
      for (const link of musicLinks) {
        await ctx.withTransaction(ctx.db, async () => {
          await ctx.run(ctx.db, 'DELETE FROM playlist_items WHERE id IN (SELECT playlist_item_id FROM playlist_music_resource_items WHERE playlist_id=? AND resource_id=?)', [link.playlist_id, resourceId]);
          await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=?', [ctx.nowIso(), link.playlist_id]);
        });
      }
      await ctx.run(ctx.db, 'DELETE FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=?', [resourceId, orgId, module.key]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_MODULE_RESOURCE_DELETED', null, { organizationId: orgId, moduleKey: module.key });
      return ctx.ok(res, { deleted: true, resourceId });
    });
    ctx.app.post(`${prefix}/techplay/modules/tiktok/resources/:resourceId/videos`, ...managerMiddleware, async (req, res) => {
      const orgId = moduleRouteOrganizationId(req), resourceId = ctx.clean(req.params.resourceId, 100);
      const resource = await ctx.get(ctx.db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [resourceId, orgId, 'tiktok', 'ACTIVE']);
      if (!resource || !['playlist', 'collection'].includes(resource.resource_type)) return ctx.fail(res, 404, 'TIKTOK_PLAYLIST_NOT_FOUND', 'Playlist pública do TikTok não encontrada.');
      const videoUrl = ctx.validExternalUrl(req.body.url);
      if (!videoUrl || !/tiktok\.com/i.test(videoUrl)) return ctx.fail(res, 400, 'INVALID_TIKTOK_VIDEO_URL', 'Informe um link público válido do TikTok.');
      let config = {};
      try { config = JSON.parse(resource.config_json || '{}'); } catch (_) { config = {}; }
      const videoLinks = Array.isArray(config.videoLinks) ? config.videoLinks.filter((item) => item && item.url) : [];
      if (videoLinks.length >= 20) return ctx.fail(res, 400, 'TIKTOK_PLAYLIST_LIMIT', 'Cada playlist pública pode ter até 20 vídeos.');
      const thumbnailUrl = ctx.validExternalUrl(req.body.thumbnailUrl || req.body.thumbnail_url) || null;
      const authorName = ctx.clean(req.body.authorName || req.body.author_name, 180) || null;
      const authorUsername = ctx.clean(req.body.authorUsername || req.body.author_username, 120) || null;
      const caption = ctx.clean(req.body.caption, 500) || null;
      const embeddedVideoId = ctx.clean(req.body.videoId || req.body.video_id || videoUrl.match(/\/video\/(\d+)/i)?.[1], 80) || null;
      const normalizedUrl = ctx.clean(req.body.normalizedUrl || req.body.normalized_url || videoUrl, 500) || videoUrl;
      const metadataStatus = ctx.clean(req.body.metadataStatus || req.body.metadata_status, 40) || (thumbnailUrl || authorName || authorUsername || caption ? 'ready' : 'pending');
      const usernameFromUrl = videoUrl.match(/tiktok\.com\/@([^/]+)/i)?.[1] || null;
      const videoAuthorUsername = authorUsername || usernameFromUrl;
      const video = { id: ctx.id(), url: videoUrl, normalizedUrl, videoId: embeddedVideoId, title: ctx.clean(req.body.title, 180) || caption || videoUrl, caption, authorName: authorName || (videoAuthorUsername ? `@${videoAuthorUsername}` : null), authorUsername: videoAuthorUsername, thumbnailUrl, metadataStatus, active: true, createdAt: ctx.nowIso() };
      if (!thumbnailUrl && !authorName && !authorUsername && !caption) {
        try {
          const metadata = await ctx.resolveTikTokMetadata(normalizedUrl, { force: true });
          if (metadata) {
            video.title = metadata.title || video.title;
            video.authorName = metadata.authorName || null;
            video.authorUsername = metadata.authorUsername || null;
            video.thumbnailUrl = metadata.thumbnailUrl || null;
            video.metadataStatus = metadata.metadataStatus || 'ready';
          } else {
            video.metadataStatus = 'unavailable';
          }
        } catch (_) {
          video.metadataStatus = 'unavailable';
        }
      }
      const nextLinks = [...videoLinks, video];
      const nextConfig = { ...config, videoLinks: nextLinks, videos: nextLinks.length, activeVideos: nextLinks.length };
      await ctx.run(ctx.db, 'UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [JSON.stringify(nextConfig), ctx.nowIso(), resourceId, orgId, 'tiktok']);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_TIKTOK_VIDEO_CREATED', null, { organizationId: orgId, videoId: video.id });
      resource.config_json = JSON.stringify(nextConfig);
      return ctx.ok(res, { video, resource: moduleResourcePublic(resource) });
    });
    ctx.app.post(`${prefix}/techplay/modules/tiktok/resources/:resourceId/metadata/refresh`, ...managerMiddleware, async (req, res) => {
      const orgId = moduleRouteOrganizationId(req), resourceId = ctx.clean(req.params.resourceId, 100);
      const resource = await ctx.get(ctx.db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [resourceId, orgId, 'tiktok', 'ACTIVE']);
      if (!resource || !['playlist', 'collection'].includes(resource.resource_type)) return ctx.fail(res, 404, 'TIKTOK_PLAYLIST_NOT_FOUND', 'Playlist pública do TikTok não encontrada.');
      let config = {};
      try { config = JSON.parse(resource.config_json || '{}'); } catch (_) { config = {}; }
      const videoLinks = Array.isArray(config.videoLinks) ? config.videoLinks.map((item) => ({ ...item })) : [];
      for (const video of videoLinks) {
        const metadata = await ctx.resolveTikTokMetadata(video.normalizedUrl || video.url, { force: true });
        if (metadata) {
          video.title = metadata.title || video.title;
          video.authorName = metadata.authorName || video.authorName || null;
          video.authorUsername = metadata.authorUsername || video.authorUsername || null;
          video.thumbnailUrl = metadata.thumbnailUrl || video.thumbnailUrl || null;
          video.metadataStatus = metadata.metadataStatus || 'ready';
        } else {
          video.metadataStatus = 'unavailable';
        }
      }
      const nextConfig = { ...config, videoLinks, videos: videoLinks.length, activeVideos: videoLinks.filter((item) => item.active !== false).length };
      await ctx.run(ctx.db, 'UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [JSON.stringify(nextConfig), ctx.nowIso(), resourceId, orgId, 'tiktok']);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_TIKTOK_METADATA_REFRESHED', null, { organizationId: orgId, videoCount: videoLinks.length });
      return ctx.ok(res, { resource: moduleResourcePublic({ ...resource, config_json: JSON.stringify(nextConfig) }) });
    });
    ctx.app.delete(`${prefix}/techplay/modules/tiktok/resources/:resourceId/videos/:videoId`, ...managerMiddleware, async (req, res) => {
      const orgId = moduleRouteOrganizationId(req), resourceId = ctx.clean(req.params.resourceId, 100), videoId = ctx.clean(req.params.videoId, 100);
      const resource = await ctx.get(ctx.db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [resourceId, orgId, 'tiktok', 'ACTIVE']);
      if (!resource || !['playlist', 'collection'].includes(resource.resource_type)) return ctx.fail(res, 404, 'TIKTOK_PLAYLIST_NOT_FOUND', 'Playlist pública do TikTok não encontrada.');
      let config = {};
      try { config = JSON.parse(resource.config_json || '{}'); } catch (_) { config = {}; }
      const videoLinks = Array.isArray(config.videoLinks) ? config.videoLinks.filter((item) => item && item.id !== videoId) : [];
      if (videoLinks.length === (Array.isArray(config.videoLinks) ? config.videoLinks.length : 0)) return ctx.fail(res, 404, 'TIKTOK_VIDEO_NOT_FOUND', 'Vídeo não encontrado na playlist.');
      const nextConfig = { ...config, videoLinks, videos: videoLinks.length, activeVideos: videoLinks.filter((item) => item.active !== false).length };
      await ctx.run(ctx.db, 'UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [JSON.stringify(nextConfig), ctx.nowIso(), resourceId, orgId, 'tiktok']);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_TIKTOK_VIDEO_DELETED', null, { organizationId: orgId, videoId });
      return ctx.ok(res, { deleted: true, resourceId, videoId });
    });
    ctx.app.patch(`${prefix}/techplay/modules/tiktok/resources/:resourceId/videos/:videoId`, ...managerMiddleware, async (req, res) => {
      const orgId = moduleRouteOrganizationId(req), resourceId = ctx.clean(req.params.resourceId, 100), videoId = ctx.clean(req.params.videoId, 100);
      const resource = await ctx.get(ctx.db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [resourceId, orgId, 'tiktok', 'ACTIVE']);
      if (!resource || !['playlist', 'collection'].includes(resource.resource_type)) return ctx.fail(res, 404, 'TIKTOK_PLAYLIST_NOT_FOUND', 'Playlist pública do TikTok não encontrada.');
      let config = {};
      try { config = JSON.parse(resource.config_json || '{}'); } catch (_) { config = {}; }
      const videoLinks = Array.isArray(config.videoLinks) ? config.videoLinks.map((item) => ({ ...item })) : [];
      const video = videoLinks.find((item) => item.id === videoId);
      if (!video) return ctx.fail(res, 404, 'TIKTOK_VIDEO_NOT_FOUND', 'Vídeo não encontrado na playlist.');
      if (req.body.active !== undefined) video.active = Boolean(req.body.active);
      if (req.body.title !== undefined) video.title = ctx.clean(req.body.title, 180) || video.title;
      const nextConfig = { ...config, videoLinks, videos: videoLinks.length, activeVideos: videoLinks.filter((item) => item.active !== false).length };
      await ctx.run(ctx.db, 'UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [JSON.stringify(nextConfig), ctx.nowIso(), resourceId, orgId, 'tiktok']);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_TIKTOK_VIDEO_UPDATED', null, { organizationId: orgId, videoId });
      return ctx.ok(res, { video, resource: moduleResourcePublic({ ...resource, config_json: JSON.stringify(nextConfig) }) });
    });
    ctx.app.post(`${prefix}/techplay/modules/tiktok/resources/:resourceId/videos/:videoId/reorder`, ...managerMiddleware, async (req, res) => {
      const orgId = moduleRouteOrganizationId(req), resourceId = ctx.clean(req.params.resourceId, 100), videoId = ctx.clean(req.params.videoId, 100), direction = ctx.clean(req.body.direction, 20).toLowerCase();
      const resource = await ctx.get(ctx.db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [resourceId, orgId, 'tiktok', 'ACTIVE']);
      if (!resource || !['playlist', 'collection'].includes(resource.resource_type)) return ctx.fail(res, 404, 'TIKTOK_PLAYLIST_NOT_FOUND', 'Playlist pública do TikTok não encontrada.');
      if (!['top', 'bottom'].includes(direction)) return ctx.fail(res, 400, 'INVALID_TIKTOK_VIDEO_ORDER', 'Ordem de vídeo inválida.');
      let config = {};
      try { config = JSON.parse(resource.config_json || '{}'); } catch (_) { config = {}; }
      const videoLinks = Array.isArray(config.videoLinks) ? [...config.videoLinks] : [];
      const currentIndex = videoLinks.findIndex((item) => item?.id === videoId);
      if (currentIndex < 0) return ctx.fail(res, 404, 'TIKTOK_VIDEO_NOT_FOUND', 'Vídeo não encontrado na playlist.');
      const [video] = videoLinks.splice(currentIndex, 1);
      videoLinks.splice(direction === 'top' ? 0 : videoLinks.length, 0, video);
      const nextConfig = { ...config, videoLinks, videos: videoLinks.length, activeVideos: videoLinks.filter((item) => item.active !== false).length };
      await ctx.run(ctx.db, 'UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [JSON.stringify(nextConfig), ctx.nowIso(), resourceId, orgId, 'tiktok']);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_TIKTOK_VIDEO_REORDERED', null, { organizationId: orgId, videoId, direction });
      return ctx.ok(res, { resource: moduleResourcePublic({ ...resource, config_json: JSON.stringify(nextConfig) }) });
    });
    ctx.app.post(`${prefix}/techplay/modules/:moduleKey/resources/:resourceId/attach-to-playlist`, ...managerMiddleware, ...attachExtraMiddleware, async (req, res) => {
      const module = ctx.techPlayModule(req.params.moduleKey);
      if (!module) return ctx.fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const orgId = moduleRouteOrganizationId(req), resourceId = ctx.clean(req.params.resourceId, 100), playlistId = ctx.clean(req.body.playlistId || req.body.playlist_id, 100);
      if (!playlistId) return ctx.fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
      const [resource, playlist] = await Promise.all([
        ctx.get(ctx.db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [resourceId, orgId, module.key, 'ACTIVE']),
        ctx.get(ctx.db, 'SELECT id FROM playlists WHERE id=? AND organization_id=? AND status=?', [playlistId, orgId, 'ACTIVE'])
      ]);
      if (!resource) return ctx.fail(res, 404, 'TECHPLAY_MODULE_RESOURCE_NOT_FOUND', 'Recurso não encontrado.');
      if (!playlist) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
      const stamp = ctx.nowIso();
      const zoneId = await ctx.playlistTargetZoneId(orgId, playlistId, req.body.zoneId || req.body.zone_id);
      const existing = await ctx.get(ctx.db, 'SELECT id FROM playlist_techplay_module_resources WHERE playlist_id=? AND resource_id=?', [playlistId, resourceId]);
      if (existing) {
        await ctx.withTransaction(ctx.db, async () => {
          await ctx.run(ctx.db, 'UPDATE playlist_techplay_module_resources SET zone_id=?,updated_at=? WHERE id=?', [zoneId, stamp, existing.id]);
          await ctx.run(ctx.db, 'UPDATE playlist_items SET zone_id=?,updated_at=? WHERE id IN (SELECT playlist_item_id FROM playlist_music_resource_items WHERE playlist_id=? AND resource_id=?)', [zoneId, stamp, playlistId, resourceId]);
          await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
        });
        return ctx.ok(res, { attached: false, alreadyAttached: true, playlistId, resourceId, zoneId });
      }
      if (module.key === 'frame') {
        const audioItem = await ctx.get(ctx.db, `SELECT pi.id FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id WHERE pi.playlist_id=? AND ma.media_type='AUDIO' LIMIT 1`, [playlistId]);
        if (audioItem) return ctx.fail(res, 409, 'PLAYLIST_AUDIO_FRAME_UNSUPPORTED', 'Remova os áudios da playlist antes de configurar uma diagramação por regiões.');
        const currentFrame = await ctx.get(ctx.db, `SELECT r.id FROM playlist_techplay_module_resources pmr JOIN techplay_module_resources r ON r.id=pmr.resource_id WHERE pmr.playlist_id=? AND pmr.organization_id=? AND r.module_key='frame' AND r.status='ACTIVE' LIMIT 1`, [playlistId, orgId]);
        if (currentFrame) return ctx.fail(res, 409, 'PLAYLIST_FRAME_ALREADY_ASSIGNED', 'Esta playlist já tem uma diagramação. Desvincule a atual antes de escolher outra.');
      }
      let musicAssets = [];
      if (module.key === 'music' && resource.resource_type === 'playlist') {
        const frame = await ctx.get(ctx.db, `SELECT r.id FROM playlist_techplay_module_resources pmr JOIN techplay_module_resources r ON r.id=pmr.resource_id WHERE pmr.playlist_id=? AND pmr.organization_id=? AND r.module_key='frame' AND r.status='ACTIVE' LIMIT 1`, [playlistId, orgId]);
        if (frame) return ctx.fail(res, 409, 'PLAYLIST_AUDIO_FRAME_UNSUPPORTED', 'Playlists MP3 usam reprodução em tela cheia; remova a diagramação antes de adicioná-las.');
        const musicConfig = parseModuleConfig(resource.config_json);
        const assetIds = Array.isArray(musicConfig.assetIds) ? musicConfig.assetIds : [];
        musicAssets = assetIds.length ? await ctx.all(ctx.db, `SELECT id,media_type FROM media_assets WHERE organization_id=? AND id IN (${assetIds.map(() => '?').join(',')})`, [orgId, ...assetIds]) : [];
        if (musicAssets.length !== assetIds.length || musicAssets.some((asset) => asset.media_type !== 'AUDIO')) return ctx.fail(res, 400, 'MUSIC_PLAYLIST_MEDIA_INVALID', 'A playlist musical contém arquivos MP3 indisponíveis.');
      }
      const order = await ctx.get(ctx.db, 'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM playlist_techplay_module_resources WHERE playlist_id=?', [playlistId]);
      await ctx.withTransaction(ctx.db, async () => {
        await ctx.run(ctx.db, `INSERT INTO playlist_techplay_module_resources(id,playlist_id,organization_id,resource_id,sort_order,duration_seconds,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)`, [ctx.id(), playlistId, orgId, resourceId, Number(order?.next_order || 0), Number(req.body.durationSeconds || 10), zoneId, stamp, stamp]);
        if (musicAssets.length) {
          let nextOrder = Number((await ctx.get(ctx.db, 'SELECT COALESCE(MAX(sort_order),-1)+1 AS next_order FROM playlist_items WHERE playlist_id=?', [playlistId]))?.next_order || 0);
          for (const asset of musicAssets) {
            const playlistItemId = ctx.id();
            await ctx.run(ctx.db, 'INSERT INTO playlist_items(id,playlist_id,media_asset_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,0,?,?,?)', [playlistItemId, playlistId, asset.id, nextOrder++, -1, zoneId, stamp, stamp]);
            await ctx.run(ctx.db, 'INSERT INTO playlist_music_resource_items(id,playlist_id,resource_id,playlist_item_id) VALUES(?,?,?,?)', [ctx.id(), playlistId, resourceId, playlistItemId]);
          }
        }
        await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
        await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'TECHPLAY_MODULE_RESOURCE_ATTACHED', null, { organizationId: orgId, resourceId, moduleKey: module.key });
      });
      return ctx.ok(res, { attached: true, alreadyAttached: false, playlistId, resourceId });
    });
    ctx.app.post(`${prefix}/techplay/modules/:moduleKey/resources/:resourceId/duplicate-to-playlist`, ...managerMiddleware, ...attachExtraMiddleware, async (req, res) => {
      const module = ctx.techPlayModule(req.params.moduleKey);
      if (!module) return ctx.fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const orgId = moduleRouteOrganizationId(req);
      const resourceId = ctx.clean(req.params.resourceId, 100);
      const playlistId = ctx.clean(req.body.playlistId || req.body.playlist_id, 100);
      const source = await ctx.get(ctx.db, `SELECT pmr.id AS association_id,pmr.sort_order,pmr.duration_seconds,pmr.zone_id,
        COALESCE(r.schedule_json,pmr.schedule_json) AS effective_schedule_json,
        r.id AS resource_id,r.organization_id,r.module_key,r.resource_type,r.name,r.url,r.identifier,r.config_json,r.status,r.shared_origin_id
        FROM playlist_techplay_module_resources pmr
        JOIN techplay_module_resources r ON r.id=pmr.resource_id
        WHERE pmr.playlist_id=? AND pmr.organization_id=? AND pmr.resource_id=? AND r.module_key=? AND r.status='ACTIVE'`, [playlistId, orgId, resourceId, module.key]);
      if (!source) return ctx.fail(res, 404, 'TECHPLAY_MODULE_RESOURCE_NOT_ATTACHED', 'Este conteúdo não está associado à playlist.');
      if (source.shared_origin_id) {
        return ctx.fail(res, 403, 'SHARED_CONTENT_READ_ONLY', 'Conteúdos compartilhados pela plataforma não podem ser copiados ou alterados.');
      }
      const playlist = await ctx.get(ctx.db, 'SELECT id FROM playlists WHERE id=? AND organization_id=? AND status=?', [playlistId, orgId, 'ACTIVE']);
      if (!playlist) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
      const newResourceId = ctx.id();
      const associationId = ctx.id();
      const stamp = ctx.nowIso();
      const copyName = ctx.clean(`${source.name} (cópia)`, 160);
      try {
        await ctx.withTransaction(ctx.db, async () => {
          await ctx.run(ctx.db, `INSERT INTO techplay_module_resources
            (id,organization_id,module_key,resource_type,name,url,identifier,config_json,schedule_json,status,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, [newResourceId, orgId, source.module_key, source.resource_type, copyName, source.url, source.identifier, source.config_json || '{}', source.effective_schedule_json || null, 'ACTIVE', stamp, stamp]);
          await ctx.run(ctx.db, `INSERT INTO playlist_techplay_module_resources
            (id,playlist_id,organization_id,resource_id,sort_order,duration_seconds,zone_id,schedule_json,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?)`, [associationId, playlistId, orgId, newResourceId, Number(source.sort_order || 0) + 1, source.duration_seconds, source.zone_id || 'main', null, stamp, stamp]);
          if (module.key === 'music') {
            const sourceItems = await ctx.all(ctx.db, `SELECT pi.media_asset_id,pi.sort_order,pi.duration_seconds,pi.muted,pi.zone_id
              FROM playlist_music_resource_items pmri JOIN playlist_items pi ON pi.id=pmri.playlist_item_id
              WHERE pmri.playlist_id=? AND pmri.resource_id=? ORDER BY pi.sort_order,pi.created_at`, [playlistId, resourceId]);
            for (const item of sourceItems) {
              const playlistItemId = ctx.id();
              await ctx.run(ctx.db, `INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at)
                VALUES(?,?,?,NULL,?,?,?,?,?,?)`, [playlistItemId, playlistId, item.media_asset_id, Number(item.sort_order || 0), item.duration_seconds, ctx.normalizeBooleanFlag(item.muted) ? 1 : 0, item.zone_id || 'main', stamp, stamp]);
              await ctx.run(ctx.db, 'INSERT INTO playlist_music_resource_items(id,playlist_id,resource_id,playlist_item_id) VALUES(?,?,?,?)', [ctx.id(), playlistId, newResourceId, playlistItemId]);
            }
          }
          await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
          await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'TECHPLAY_MODULE_RESOURCE_DUPLICATED', null, { organizationId: orgId, sourceResourceId: resourceId, resourceId: newResourceId, moduleKey: module.key });
        });
      } catch (error) {
        return ctx.fail(res, error.statusCode || 500, error.code || 'TECHPLAY_MODULE_RESOURCE_DUPLICATE_FAILED', error.message || 'Não foi possível duplicar o conteúdo.');
      }
      return ctx.ok(res, { resourceId: newResourceId, associationId, playlistId });
    });
    ctx.app.delete(`${prefix}/techplay/modules/:moduleKey/resources/:resourceId/from-playlist`, ...managerMiddleware, ...attachExtraMiddleware, async (req, res) => {
      const module = ctx.techPlayModule(req.params.moduleKey);
      if (!module) return ctx.fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const orgId = moduleRouteOrganizationId(req), resourceId = ctx.clean(req.params.resourceId, 100), playlistId = ctx.clean(req.body.playlistId || req.body.playlist_id, 100);
      const link = await ctx.get(ctx.db, `SELECT pmr.id FROM playlist_techplay_module_resources pmr JOIN techplay_module_resources r ON r.id=pmr.resource_id WHERE pmr.playlist_id=? AND pmr.organization_id=? AND pmr.resource_id=? AND r.module_key=?`, [playlistId, orgId, resourceId, module.key]);
      if (!link) return ctx.fail(res, 404, 'TECHPLAY_MODULE_RESOURCE_NOT_ATTACHED', 'Recurso não associado a esta playlist.');
      await ctx.withTransaction(ctx.db, async () => {
        await ctx.run(ctx.db, 'DELETE FROM playlist_items WHERE id IN (SELECT playlist_item_id FROM playlist_music_resource_items WHERE playlist_id=? AND resource_id=?)', [playlistId, resourceId]);
        await ctx.run(ctx.db, 'DELETE FROM playlist_techplay_module_resources WHERE id=?', [link.id]);
        await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [ctx.nowIso(), playlistId, orgId]);
      });
      return ctx.ok(res, { detached: true, playlistId, resourceId });
    });
  }

  function techPlayTikTokXmlEscape(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  return { parseModuleConfig, moduleResourceConfig, moduleResourcePublic, moduleResourceType, moduleResourceRows, moduleRouteOrganizationId, registerTechPlayModuleRoutes, techPlayTikTokXmlEscape };
};

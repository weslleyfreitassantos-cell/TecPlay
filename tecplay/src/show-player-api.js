const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { all, get, nowIso, run, withTransaction } = require('./db');

const PLAYER_EVENT_TYPES = new Set(['PLAY_STARTED', 'PLAY_COMPLETED', 'PLAY_FAILED']);
const weatherCache = new Map();

function clean(value, max = 160) {
  return String(value ?? '').trim().slice(0, max);
}

function fail(res, status, code, message, extra = {}) {
  return res.status(status).json({ success: false, code, message, ...extra });
}

function ok(res, payload = {}) {
  return res.json({ success: true, ...payload });
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

function hashesMatch(actual, expected) {
  if (!actual || !expected || !/^[a-f0-9]{64}$/i.test(actual) || !/^[a-f0-9]{64}$/i.test(expected)) return false;
  return crypto.timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));
}

function requestIpAddress(req) {
  const value = clean(req.socket?.remoteAddress || req.ip || '', 64);
  if (value === '::1') return '127.0.0.1';
  return value.replace(/^::ffff:/, '');
}

function safeMediaPath(mediaRoot, storageKey) {
  const resolvedRoot = path.resolve(mediaRoot);
  const resolved = path.resolve(resolvedRoot, storageKey || '');
  return resolved.startsWith(`${resolvedRoot}${path.sep}`) ? resolved : null;
}

function manifestBaseUrl(req) {
  const forwardedProto = clean(req.get('x-forwarded-proto'), 20);
  const protocol = forwardedProto === 'http' || forwardedProto === 'https' ? forwardedProto : req.protocol;
  return `${protocol}://${req.get('host')}`;
}

function normalizeManifestType(mediaType) {
  return String(mediaType || '').toUpperCase() === 'VIDEO' ? 'video' : 'image';
}

function parseConfig(value) {
  if (!value) return {};
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_) { return {}; }
}

function manifestModule(row) {
  const config = parseConfig(row.config_json);
  const duration = Number(row.duration_seconds);
  return {
    id: row.resource_id,
    moduleKey: row.module_key,
    resourceType: row.resource_type,
    name: row.name,
    url: row.url || null,
    identifier: row.identifier || null,
    durationSeconds: Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 10,
    config,
  };
}

function weatherDescription(code) {
  const descriptions = {
    0: 'Céu limpo', 1: 'Predominantemente limpo', 2: 'Parcialmente nublado', 3: 'Nublado',
    45: 'Neblina', 48: 'Neblina com geada', 51: 'Garoa fraca', 53: 'Garoa moderada', 55: 'Garoa forte',
    56: 'Garoa congelante fraca', 57: 'Garoa congelante forte', 61: 'Chuva fraca', 63: 'Chuva moderada',
    65: 'Chuva forte', 66: 'Chuva congelante fraca', 67: 'Chuva congelante forte', 71: 'Neve fraca',
    73: 'Neve moderada', 75: 'Neve forte', 77: 'Granizo de neve', 80: 'Pancadas fracas',
    81: 'Pancadas moderadas', 82: 'Pancadas fortes', 85: 'Pancadas de neve fracas', 86: 'Pancadas de neve fortes',
    95: 'Trovoada', 96: 'Trovoada com granizo fraco', 99: 'Trovoada com granizo forte',
  };
  return descriptions[Number(code)] || 'Condição não informada';
}

async function currentWeather(latitude, longitude, unit) {
  const normalizedUnit = String(unit || 'celsius').toLowerCase() === 'fahrenheit' ? 'fahrenheit' : 'celsius';
  const key = `${latitude.toFixed(3)}:${longitude.toFixed(3)}:${normalizedUnit}`;
  const cached = weatherCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const temperatureUnit = normalizedUnit === 'fahrenheit' ? 'fahrenheit' : 'celsius';
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}&current=temperature_2m,weather_code&temperature_unit=${temperatureUnit}&timezone=auto`;
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Weather provider HTTP ${response.status}`);
  const payload = await response.json();
  const current = payload?.current || {};
  const weatherCode = Number.isFinite(Number(current.weather_code)) ? Number(current.weather_code) : null;
  const value = {
    temperature: Number.isFinite(Number(current.temperature_2m)) ? Number(current.temperature_2m) : null,
    temperatureUnit: normalizedUnit,
    weatherCode,
    description: weatherDescription(weatherCode),
    observedAt: current.time || nowIso(),
  };
  weatherCache.set(key, { value, expiresAt: Date.now() + 5 * 60 * 1000 });
  return value;
}

function registerShowPlayerRoutes(app, {
  db,
  mediaRoot,
  createActivation,
  playerState,
  audit,
}) {
  async function findDevice(deviceId) {
    return get(db, `SELECT d.*, t.status AS terminal_status, t.name AS terminal_name,
      l.status AS license_status, l.valid_from, l.valid_until, l.expires_at,
      c.status AS customer_status
      FROM devices d
      LEFT JOIN terminals t ON t.id=d.terminal_id
      LEFT JOIN licenses l ON l.id=t.license_id
      LEFT JOIN customers c ON c.id=d.customer_id
      WHERE d.device_uuid=?`, [deviceId]);
  }

  async function authenticate(req, res) {
    const deviceId = clean(req.body?.deviceId, 80);
    const deviceSecret = clean(req.body?.deviceSecret, 256);
    if (!/^[A-Za-z0-9-]{16,80}$/.test(deviceId) || !deviceSecret) {
      fail(res, 400, 'INVALID_DEVICE_CREDENTIALS', 'Credencial local do player inválida.');
      return null;
    }
    const device = await findDevice(deviceId);
    if (!device) {
      fail(res, 404, 'DEVICE_NOT_FOUND', 'Dispositivo não encontrado.');
      return null;
    }
    const actualHash = sha256Hex(deviceSecret);
    if (!hashesMatch(actualHash, device.device_secret_hash)) {
      fail(res, 401, 'DEVICE_AUTH_FAILED', 'Credencial do dispositivo inválida.');
      return null;
    }
    return { device, deviceId };
  }

  async function pendingActivation(device) {
    let activation = await get(db, `SELECT activation_code, expires_at FROM activation_requests
      WHERE device_uuid=? AND status='PENDING' ORDER BY created_at DESC LIMIT 1`, [device.device_uuid]);
    if (!activation || Date.parse(activation.expires_at) <= Date.now()) {
      activation = await createActivation(db, device);
    }
    return activation;
  }

  async function commercialStatus(deviceId) {
    const state = await playerState(deviceId);
    if (!state) return { status: 'DEVICE_NOT_FOUND', reason: 'DEVICE_NOT_FOUND', state: null };
    if (state.status === 'REVOKED') return { status: 'REVOKED', reason: state.reason || 'DEVICE_REVOKED', state };
    if (state.status === 'CUSTOMER_SUSPENDED') return { status: 'BLOCKED', reason: state.reason, state };
    if (state.status === 'LICENSE_SUSPENDED') return { status: 'BLOCKED', reason: state.reason, state };
    if (state.status === 'LICENSE_EXPIRED') return { status: 'BLOCKED', reason: state.reason, state };
    if (state.status !== 'AUTHORIZED') return { status: 'UNPAIRED', reason: state.reason || 'AWAITING_ACTIVATION', state };
    return { status: 'AUTHORIZED', reason: null, state };
  }

  async function assignedManifest(deviceId, req) {
    const row = await get(db, `SELECT d.device_uuid,t.id AS terminal_id,t.organization_id,
      t.status AS terminal_status,tpa.assigned_at,p.id AS playlist_id,p.name AS playlist_name,
      p.playback_mode,p.version,p.updated_at AS playlist_updated_at,
      tta.assigned_at AS template_assigned_at,dt.id AS template_id,dt.name AS template_name,
      dt.width AS template_width,dt.height AS template_height,dt.background_color AS template_background_color,
      dt.version AS template_version,dt.updated_at AS template_updated_at
      FROM devices d
      LEFT JOIN terminals t ON t.id=d.terminal_id
      LEFT JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.active=1
      LEFT JOIN playlists p ON p.id=tpa.playlist_id AND p.status='ACTIVE'
      LEFT JOIN terminal_template_assignments tta ON tta.terminal_id=t.id AND tta.active=1
      LEFT JOIN design_templates dt ON dt.id=tta.template_id AND dt.status='ACTIVE'
      WHERE d.device_uuid=?`, [deviceId]);
    if ((!row?.playlist_id && !row?.template_id) || row.terminal_status !== 'ACTIVE') return null;

    const baseUrl = manifestBaseUrl(req);
    const itemManifest = (item) => ({
      id: item.media_id,
      type: normalizeManifestType(item.media_type),
      mode: 'static',
      url: `${baseUrl}/api/player/show/media/${encodeURIComponent(deviceId)}/${encodeURIComponent(item.media_id)}`,
      sha256: String(item.sha256 || '').toLowerCase(),
      durationSeconds: item.duration_seconds === null || item.duration_seconds === undefined || Number(item.duration_seconds) < 0
        ? (item.media_type === 'IMAGE' ? 10 : null)
        : Math.max(1, Math.round(Number(item.duration_seconds))),
      muted: Number(item.muted ?? 1) !== 0,
      mimeType: item.mime_type || null,
      sizeBytes: Number.isFinite(Number(item.size_bytes)) ? Number(item.size_bytes) : null,
      provider: item.source_type ? String(item.source_type).toLowerCase() : null,
      externalId: item.media_id,
      playlistId: item.playlist_id,
    });
    const playlistItems = async (playlistId) => {
      if (!playlistId) return [];
      const items = await all(db, `SELECT pi.playlist_id,pi.id AS playlist_item_id,ma.id AS media_id,
        ma.media_type,ma.mime_type,ma.size_bytes,ma.sha256,ma.source_type,ma.duration AS natural_duration,
        pi.duration_seconds,COALESCE(pi.muted,1) AS muted
        FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id
        JOIN playlists p ON p.id=pi.playlist_id AND p.organization_id=? AND p.status='ACTIVE'
        WHERE pi.playlist_id=? ORDER BY pi.sort_order,pi.created_at`, [row.organization_id, playlistId]);
      return items.map(itemManifest);
    };

    const playlistModules = async (playlistId) => {
      if (!playlistId) return [];
      const rows = await all(db, `SELECT pmr.resource_id,pmr.duration_seconds,
        r.module_key,r.resource_type,r.name,r.url,r.identifier,r.config_json
        FROM playlist_techplay_module_resources pmr
        JOIN techplay_module_resources r ON r.id=pmr.resource_id
        JOIN playlists p ON p.id=pmr.playlist_id AND p.organization_id=? AND p.status='ACTIVE'
        WHERE pmr.playlist_id=? AND pmr.organization_id=? AND r.status='ACTIVE'
        ORDER BY pmr.sort_order,pmr.created_at`, [row.organization_id, playlistId, row.organization_id]);
      return rows.map(manifestModule);
    };

    const fallbackPlaylist = await playlistItems(row.playlist_id);
    const fallbackModules = await playlistModules(row.playlist_id);
    let template = null;
    const templatePlaylists = [];
    const templateModules = [];
    if (row.template_id) {
      const frames = await all(db, `SELECT id,name,frame_type,x,y,width,height,z_index,background_color,opacity,border_radius,config_json
        FROM template_frames WHERE template_id=? AND organization_id=? ORDER BY z_index,created_at,id`, [row.template_id, row.organization_id]);
      template = {
        id: row.template_id,
        name: row.template_name,
        version: Number(row.template_version || 1),
        width: Number(row.template_width || 1920),
        height: Number(row.template_height || 1080),
        backgroundColor: row.template_background_color || '#0B1320',
        frames: [],
      };
      for (const frame of frames) {
        const config = parseConfig(frame.config_json);
        const playlistId = String(config.playlistId || config.playlist_id || '').trim() || null;
        const playlist = await playlistItems(playlistId);
        const modules = await playlistModules(playlistId);
        const manifestConfig = { ...config };
        const logoAssetId = String(config.logoAssetId || config.logo_asset_id || '').trim();
        if (logoAssetId) {
          const logoAsset = await get(db, `SELECT id,media_type FROM media_assets WHERE id=? AND organization_id=?`, [logoAssetId, row.organization_id]);
          if (logoAsset?.media_type === 'IMAGE') {
            manifestConfig.logoUrl = `${baseUrl}/api/player/show/media/${encodeURIComponent(deviceId)}/${encodeURIComponent(logoAssetId)}`;
          }
        }
        templatePlaylists.push(...playlist);
        templateModules.push(...modules);
        template.frames.push({
          id: frame.id,
          name: frame.name,
          frameType: frame.frame_type,
          role: String(config.role || config.frameRole || 'CONTENT').toUpperCase() === 'FOOTER' ? 'FOOTER' : 'CONTENT',
          x: Number(frame.x), y: Number(frame.y), width: Number(frame.width), height: Number(frame.height),
          zIndex: Number(frame.z_index || 0), backgroundColor: frame.background_color || '#172235',
          opacity: Number(frame.opacity ?? 1), borderRadius: Number(frame.border_radius || 0),
          playlistId, playlistName: manifestConfig.playlistName || manifestConfig.playlist_name || null, playlist, modules,
          config: manifestConfig,
        });
      }
    }

    const playlist = fallbackPlaylist.length ? fallbackPlaylist : templatePlaylists;
    if (!playlist.length && !fallbackModules.length && !templateModules.length) return null;
    const seen = new Set();
    const syncPlaylist = [...fallbackPlaylist, ...templatePlaylists].filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
    const assignedAtRevision = Date.parse(row.assigned_at || '') || 0;
    const playlistUpdatedRevision = Date.parse(row.playlist_updated_at || '') || 0;
    const templateAssignedRevision = Date.parse(row.template_assigned_at || '') || 0;
    const templateUpdatedRevision = Date.parse(row.template_updated_at || '') || 0;
    const playlistRevision = Number(row.version) || 1;
    const templateRevision = Number(row.template_version) || 1;
    const revision = Math.max(1, playlistRevision, templateRevision, assignedAtRevision, playlistUpdatedRevision, templateAssignedRevision, templateUpdatedRevision);
    return {
      schema: template ? 'show.manifest/v3' : 'show.manifest/v2',
      revision,
      screenId: row.terminal_id,
      generatedAt: row.template_updated_at || row.playlist_updated_at || nowIso(),
      playlist,
      modules: fallbackModules,
      ...(template ? { template, syncPlaylist } : {}),
    };
  }

  app.post('/api/player/show/device-register', async (req, res) => {
    const deviceId = clean(req.body?.deviceId, 80);
    const secretHash = clean(req.body?.deviceSecretHash, 64).toLowerCase();
    if (!/^[A-Za-z0-9-]{16,80}$/.test(deviceId) || !/^[a-f0-9]{64}$/.test(secretHash)) {
      return fail(res, 400, 'INVALID_DEVICE_REGISTRATION', 'Dados de registro do player inválidos.');
    }

    try {
      let device = await get(db, 'SELECT * FROM devices WHERE device_uuid=?', [deviceId]);
      if (device?.status === 'REVOKED') return fail(res, 403, 'DEVICE_REVOKED', 'Este dispositivo foi revogado.');
      if (device?.status === 'AUTHORIZED' && device.device_secret_hash && !hashesMatch(secretHash, device.device_secret_hash)) {
        return fail(res, 409, 'DEVICE_ALREADY_PAIRED', 'O dispositivo já está pareado com outra credencial.');
      }

      const stamp = nowIso();
      await withTransaction(db, async () => {
        if (!device) {
          await run(db, `INSERT INTO devices
            (id,device_uuid,manufacturer,model,android_version,app_version,device_secret_hash,status,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?)`, [
            crypto.randomUUID(), deviceId, 'Android', 'Show Player', 'unknown', 'show-player-local', secretHash, 'PENDING', stamp, stamp,
          ]);
        } else {
          await run(db, `UPDATE devices SET device_secret_hash=?,last_ip_address=?,updated_at=? WHERE device_uuid=?`, [secretHash, requestIpAddress(req), stamp, deviceId]);
        }
      });

      device = await get(db, 'SELECT * FROM devices WHERE device_uuid=?', [deviceId]);
      if (device.status === 'AUTHORIZED') return ok(res, { status: 'paired', activationCode: null });
      const activation = await pendingActivation(device);
      await audit(null, device.customer_id, 'ACTIVATION_REQUEST', device.id, 'ACTIVATION_REQUEST_CREATED', null, { deviceUuid: deviceId, source: 'show-player-local' });
      return ok(res, { status: 'unpaired', activationCode: activation.activation_code, activationExpiresAt: activation.expires_at });
    } catch (error) {
      return fail(res, 500, 'PLAYER_REGISTER_FAILED', 'Não foi possível registrar o player local.', { detail: error.message });
    }
  });

  app.post('/api/player/show/player-manifest', async (req, res) => {
    try {
      const auth = await authenticate(req, res);
      if (!auth) return;
      const status = await commercialStatus(auth.deviceId);
      if (status.status === 'DEVICE_NOT_FOUND') return fail(res, 404, 'DEVICE_NOT_FOUND', 'Dispositivo não encontrado.');
      if (status.status === 'UNPAIRED') {
        const device = await get(db, 'SELECT * FROM devices WHERE device_uuid=?', [auth.deviceId]);
        const activation = await pendingActivation(device);
        return ok(res, { status: 'unpaired', reason: status.reason, activationCode: activation.activation_code, manifest: null });
      }
      if (status.status !== 'AUTHORIZED') return ok(res, { status: 'blocked', reason: status.reason, manifest: null });
      const manifest = await assignedManifest(auth.deviceId, req);
      return ok(res, { status: 'paired', manifest });
    } catch (error) {
      return fail(res, 500, 'PLAYER_MANIFEST_FAILED', 'Não foi possível gerar o manifest local.', { detail: error.message });
    }
  });

  app.post('/api/player/show/weather', async (req, res) => {
    try {
      const auth = await authenticate(req, res);
      if (!auth) return;
      const latitude = Number(req.body?.latitude);
      const longitude = Number(req.body?.longitude);
      if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        return fail(res, 400, 'INVALID_WEATHER_COORDINATES', 'Informe latitude e longitude válidas para o clima.');
      }
      const weather = await currentWeather(latitude, longitude, req.body?.unit);
      return ok(res, { weather });
    } catch (error) {
      return fail(res, 502, 'WEATHER_UNAVAILABLE', 'Não foi possível consultar o clima agora.', { detail: error.message });
    }
  });

  app.post('/api/player/show/heartbeat', async (req, res) => {
    try {
      const auth = await authenticate(req, res);
      if (!auth) return;
      const body = req.body || {};
      const stamp = nowIso();
      await run(db, `UPDATE devices SET app_version=?,last_seen_at=?,last_ip_address=?,current_revision=?,desired_revision=?,sync_state=?,player_state=?,storage_free_bytes=?,storage_total_bytes=?,last_error_code=?,last_error_asset_id=?,last_error_message=?,last_sync_at=?,updated_at=? WHERE device_uuid=?`, [
        clean(body.playerVersion || auth.device.app_version || 'show-player-local', 40),
        stamp,
        requestIpAddress(req),
        body.currentRevision === null || body.currentRevision === undefined ? null : Number(body.currentRevision),
        body.targetRevision === null || body.targetRevision === undefined ? null : Number(body.targetRevision),
        clean(body.syncState, 40) || null,
        clean(body.playerState, 60) || null,
        body.storageFreeBytes === null || body.storageFreeBytes === undefined ? null : Number(body.storageFreeBytes),
        body.storageTotalBytes === null || body.storageTotalBytes === undefined ? null : Number(body.storageTotalBytes),
        clean(body.errorCode, 100) || null,
        clean(body.errorAssetId, 100) || null,
        clean(body.errorMessage, 500) || null,
        stamp,
        stamp,
        auth.deviceId,
      ]);
      const status = await commercialStatus(auth.deviceId);
      return ok(res, { status: status.status.toLowerCase(), reason: status.reason, authorization: status.status, state: status.state });
    } catch (error) {
      return fail(res, 500, 'PLAYER_HEARTBEAT_FAILED', 'Não foi possível registrar o heartbeat local.', { detail: error.message });
    }
  });

  app.post('/api/player/show/playback-events', async (req, res) => {
    try {
      const auth = await authenticate(req, res);
      if (!auth) return;
      const events = Array.isArray(req.body?.events) ? req.body.events : [];
      if (events.length > 100) return fail(res, 400, 'TOO_MANY_PLAYBACK_EVENTS', 'Envie no máximo 100 eventos por lote.');
      const assignment = await get(db, `SELECT t.id AS terminal_id,t.organization_id,tpa.playlist_id
        FROM devices d JOIN terminals t ON t.id=d.terminal_id
        LEFT JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.active=1
        LEFT JOIN terminal_template_assignments tta ON tta.terminal_id=t.id AND tta.active=1
        WHERE d.device_uuid=? AND d.status='AUTHORIZED' AND t.status='ACTIVE' AND (tpa.id IS NOT NULL OR tta.id IS NOT NULL)`, [auth.deviceId]);
      if (!assignment) return fail(res, 403, 'PLAYER_NOT_AUTHORIZED', 'Player não está autorizado para registrar reprodução.');

      let accepted = 0;
      let duplicates = 0;
      await withTransaction(db, async () => {
        for (const event of events) {
          const eventId = clean(event?.id, 180);
          const eventType = clean(event?.eventType, 40);
          const assetId = clean(event?.assetId, 100);
          if (!eventId || !assetId || !PLAYER_EVENT_TYPES.has(eventType)) continue;
          const existing = await get(db, 'SELECT id FROM playback_events WHERE client_event_id=?', [eventId]);
          if (existing) {
            duplicates += 1;
            continue;
          }
          const item = await get(db, `SELECT pi.id AS playlist_item_id,pi.media_asset_id,p.id AS playlist_id
            FROM playlist_items pi JOIN playlists p ON p.id=pi.playlist_id
            WHERE pi.media_asset_id=? AND p.organization_id=? ORDER BY p.updated_at DESC LIMIT 1`, [assetId, assignment.organization_id]);
          if (!item) continue;
          const occurredAt = new Date(event.occurredAt || nowIso());
          if (Number.isNaN(occurredAt.getTime())) continue;
          await run(db, `INSERT INTO playback_events
            (id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,event_type,revision,player_version,error_code,error_message,played_at,duration_seconds,created_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
            crypto.randomUUID(), eventId, assignment.organization_id, assignment.terminal_id, auth.deviceId,
            item.playlist_id, item.playlist_item_id, item.media_asset_id, eventType,
            Number.isFinite(Number(event.revision)) ? Number(event.revision) : null,
            clean(req.body?.playerVersion, 40) || null,
            clean(event.errorCode, 100) || null,
            clean(event.errorMessage, 500) || null,
            occurredAt.toISOString(), null, nowIso(),
          ]);
          accepted += 1;
        }
      });
      return ok(res, { accepted, duplicates });
    } catch (error) {
      return fail(res, 500, 'PLAYBACK_EVENTS_FAILED', 'Não foi possível registrar os eventos locais.', { detail: error.message });
    }
  });

  app.get('/api/player/show/media/:deviceUuid/:assetId', async (req, res) => {
    try {
      const deviceId = clean(req.params.deviceUuid, 80);
      const assetId = clean(req.params.assetId, 100);
      const status = await commercialStatus(deviceId);
      if (status.status !== 'AUTHORIZED') return fail(res, 403, 'PLAYER_NOT_AUTHORIZED', 'Player não está autorizado a baixar mídia.');
      let asset = await get(db, `SELECT ma.* FROM media_assets ma
        JOIN playlist_items pi ON pi.media_asset_id=ma.id
        JOIN terminal_playlist_assignments tpa ON tpa.playlist_id=pi.playlist_id AND tpa.active=1
        JOIN devices d ON d.terminal_id=tpa.terminal_id
        WHERE d.device_uuid=? AND ma.id=?`, [deviceId, assetId]);
      if (!asset) {
        const assignments = await all(db, `SELECT tf.config_json
          FROM devices d JOIN terminal_template_assignments tta ON tta.terminal_id=d.terminal_id AND tta.active=1
          JOIN template_frames tf ON tf.template_id=tta.template_id
          WHERE d.device_uuid=?`, [deviceId]);
        const playlistIds = assignments.map((item) => {
          const config = parseConfig(item.config_json);
          return String(config.playlistId || config.playlist_id || '').trim();
        }).filter(Boolean);
        if (playlistIds.length) asset = await get(db, `SELECT ma.* FROM media_assets ma
          JOIN playlist_items pi ON pi.media_asset_id=ma.id
          WHERE ma.id=? AND pi.playlist_id IN (${playlistIds.map(() => '?').join(',')})`, [assetId, ...playlistIds]);
      }
      if (!asset) {
        const logoAssignments = await all(db, `SELECT tf.config_json, t.organization_id
          FROM devices d JOIN terminal_template_assignments tta ON tta.terminal_id=d.terminal_id AND tta.active=1
          JOIN template_frames tf ON tf.template_id=tta.template_id
          JOIN terminals t ON t.id=d.terminal_id
          WHERE d.device_uuid=?`, [deviceId]);
        const logoAssignment = logoAssignments.find((item) => {
          const logoConfig = parseConfig(item.config_json);
          return String(logoConfig.logoAssetId || logoConfig.logo_asset_id || '').trim() === assetId;
        });
        if (logoAssignment) {
          asset = await get(db, `SELECT * FROM media_assets WHERE id=? AND organization_id=? AND media_type='IMAGE'`, [assetId, logoAssignment.organization_id]);
        }
      }
      if (!asset) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada na playlist do player.');
      if (asset.remote_source_id && asset.remote_file_id) return fail(res, 409, 'REMOTE_MEDIA_NOT_LOCAL', 'Esta mídia depende de uma origem remota e não está disponível no modo local.');
      const file = safeMediaPath(mediaRoot, asset.storage_key);
      if (!file || !fs.existsSync(file)) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Arquivo de mídia não encontrado.');
      res.type(asset.mime_type || 'application/octet-stream');
      return res.sendFile(file);
    } catch (error) {
      return fail(res, 500, 'PLAYER_MEDIA_FAILED', 'Não foi possível servir a mídia local.', { detail: error.message });
    }
  });

  return app;
}

module.exports = { registerShowPlayerRoutes };

// Mobilidade: histórico de trajetórias GPS (throttled >=50m) e Geofencing (ENTER/EXIT) por empresa.
// Segue o contrato de src/features/*.js: não lê propriedades de ctx na criação e exporta apenas funções.
module.exports = function create(ctx) {
  const EARTH_RADIUS_M = 6371000;
  const MIN_HISTORY_DISTANCE_M = 50;
  const KEEPALIVE_HISTORY_MS = 60 * 60 * 1000; // 1 hora para manter ponto vivo se estacionário
  const ACTION_TYPES = new Set(['LOG_ONLY', 'TAG_ALERT', 'PLAYLIST_OVERRIDE']);

  function haversineMeters(lat1, lon1, lat2, lon2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(Number(lat2) - Number(lat1));
    const dLon = toRad(Number(lon2) - Number(lon1));
    const a = Math.sin(dLat / 2) ** 2
      + Math.cos(toRad(Number(lat1))) * Math.cos(toRad(Number(lat2))) * Math.sin(dLon / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
    return Math.round(EARTH_RADIUS_M * c * 100) / 100;
  }

  function safeJsonArray(raw) {
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return Array.isArray(parsed) ? parsed.map((v) => String(v)).filter(Boolean) : [];
    } catch (_) { return []; }
  }

  function validCoord(lat, lon) {
    const la = Number(lat);
    const lo = Number(lon);
    return Number.isFinite(la) && Number.isFinite(lo) && la >= -90 && la <= 90 && lo >= -180 && lo <= 180;
  }

  function formatGeofence(row) {
    if (!row) return null;
    return {
      id: row.id,
      organization_id: row.organization_id,
      name: row.name,
      description: row.description || '',
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
      radius_meters: Number(row.radius_meters),
      terminal_ids: safeJsonArray(row.terminal_ids_json),
      action_type: row.action_type || 'LOG_ONLY',
      target_playlist_id: row.target_playlist_id || null,
      status: row.status || 'ACTIVE',
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }

  async function recordLocationAndEvaluateGeofences(entry) {
    const organizationId = String(entry?.organizationId || '');
    const terminalId = String(entry?.terminalId || '');
    const deviceUuid = entry?.deviceUuid ? String(entry.deviceUuid) : null;
    const lat = Number(entry?.latitude);
    const lon = Number(entry?.longitude);
    if (!organizationId || !terminalId || !validCoord(lat, lon)) {
      return { recordedPoint: false, distanceMovedMeters: 0, transitions: [] };
    }
    const accuracy = Number.isFinite(Number(entry?.accuracy)) ? Number(entry.accuracy) : null;
    const method = ctx.clean(entry?.method || 'GPS', 20) || 'GPS';
    const capturedAt = entry?.capturedAt || ctx.nowIso();
    const capturedMs = Date.parse(capturedAt) || Date.now();
    const now = ctx.nowIso();

    const lastPoint = await ctx.get(ctx.db, `SELECT latitude, longitude, captured_at
      FROM device_location_history
      WHERE organization_id=? AND terminal_id=?
      ORDER BY captured_at DESC LIMIT 1`, [organizationId, terminalId]);

    let distanceMovedMeters = 0;
    let shouldRecord = !lastPoint;
    if (lastPoint) {
      distanceMovedMeters = haversineMeters(lastPoint.latitude, lastPoint.longitude, lat, lon);
      const lastMs = Date.parse(lastPoint.captured_at) || 0;
      const elapsedMs = Math.max(0, capturedMs - lastMs);
      if (distanceMovedMeters >= MIN_HISTORY_DISTANCE_M || elapsedMs >= KEEPALIVE_HISTORY_MS) {
        shouldRecord = true;
      }
    }

    if (shouldRecord) {
      await ctx.run(ctx.db, `INSERT INTO device_location_history
        (id, organization_id, terminal_id, device_uuid, latitude, longitude, accuracy_m, method, captured_at, created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [ctx.id(), organizationId, terminalId, deviceUuid, lat, lon, accuracy, method, capturedAt, now]);
    }

    const fences = await ctx.all(ctx.db, `SELECT * FROM mobility_geofences
      WHERE organization_id=? AND status='ACTIVE'`, [organizationId]);

    const transitions = [];
    for (const fence of fences) {
      const targetTerminals = safeJsonArray(fence.terminal_ids_json);
      if (targetTerminals.length > 0 && !targetTerminals.includes(terminalId)) continue;
      const dist = haversineMeters(lat, lon, fence.latitude, fence.longitude);
      const isInside = dist <= Number(fence.radius_meters);
      const lastEv = await ctx.get(ctx.db, `SELECT event_type FROM geofence_events
        WHERE geofence_id=? AND terminal_id=?
        ORDER BY occurred_at DESC, rowid DESC LIMIT 1`, [fence.id, terminalId]);

      let nextType = null;
      if (isInside && lastEv?.event_type !== 'ENTER') nextType = 'ENTER';
      else if (!isInside && lastEv?.event_type === 'ENTER') nextType = 'EXIT';

      if (nextType) {
        const eventId = ctx.id();
        await ctx.run(ctx.db, `INSERT INTO geofence_events
          (id, organization_id, geofence_id, terminal_id, device_uuid, event_type, latitude, longitude, distance_meters, occurred_at, created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          [eventId, organizationId, fence.id, terminalId, deviceUuid, nextType, lat, lon, dist, capturedAt, now]);
        transitions.push({
          event_id: eventId,
          geofence_id: fence.id,
          geofence_name: fence.name,
          event_type: nextType,
          distance_meters: dist,
          occurred_at: capturedAt
        });
      }
    }

    return { recordedPoint: shouldRecord, distanceMovedMeters, transitions };
  }

  async function listGeofences(req, res, orgId) {
    const rows = await ctx.all(ctx.db, `SELECT * FROM mobility_geofences
      WHERE organization_id=? ORDER BY created_at DESC`, [orgId]);
    return ctx.ok(res, { geofences: rows.map(formatGeofence) });
  }

  async function createGeofence(req, res, orgId) {
    const body = req.body || {};
    const name = ctx.clean(body.name, 120);
    if (!name) return ctx.fail(res, 400, 'GEOFENCE_NAME_REQUIRED', 'Informe o nome da cerca geográfica.');
    const lat = Number(body.latitude);
    const lon = Number(body.longitude);
    if (!validCoord(lat, lon)) return ctx.fail(res, 400, 'INVALID_COORDINATES', 'Coordenadas geográficas inválidas.');
    const radius = Number(body.radiusMeters ?? body.radius_meters ?? 200);
    if (!Number.isFinite(radius) || radius < 20 || radius > 50000) {
      return ctx.fail(res, 400, 'INVALID_RADIUS', 'O raio da cerca deve estar entre 20 m e 50.000 m.');
    }
    const actionType = ctx.clean(body.actionType || body.action_type || 'LOG_ONLY', 30).toUpperCase();
    if (!ACTION_TYPES.has(actionType)) return ctx.fail(res, 400, 'INVALID_ACTION_TYPE', 'Tipo de ação inválido.');
    const targetPlaylistId = ctx.clean(body.targetPlaylistId || body.target_playlist_id, 100) || null;
    if (targetPlaylistId) {
      const pl = await ctx.get(ctx.db, 'SELECT id FROM playlists WHERE id=? AND organization_id=?', [targetPlaylistId, orgId]);
      if (!pl) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist alvo não encontrada nesta empresa.');
    }
    const terminalIds = Array.isArray(body.terminalIds || body.terminal_ids)
      ? [...new Set((body.terminalIds || body.terminal_ids).map((v) => ctx.clean(v, 100)).filter(Boolean))]
      : [];
    const status = ctx.clean(body.status || 'ACTIVE', 20).toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const description = ctx.clean(body.description, 300) || null;
    const id = ctx.id();
    const stamp = ctx.nowIso();
    await ctx.run(ctx.db, `INSERT INTO mobility_geofences
      (id, organization_id, name, description, latitude, longitude, radius_meters, terminal_ids_json, action_type, target_playlist_id, status, created_by, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id, orgId, name, description, lat, lon, radius, JSON.stringify(terminalIds), actionType, targetPlaylistId, status, req.session?.user?.id || null, stamp, stamp]);
    await ctx.audit(ctx.db, req.session?.user?.id || null, req.session?.user?.customerId || null, 'ORGANIZATION', orgId, 'MOBILITY_GEOFENCE_CREATED', null, { geofenceId: id, name, radius });
    const row = await ctx.get(ctx.db, 'SELECT * FROM mobility_geofences WHERE id=?', [id]);
    return ctx.ok(res, { geofence: formatGeofence(row) });
  }

  async function updateGeofence(req, res, orgId, geofenceId) {
    const existing = await ctx.get(ctx.db, 'SELECT * FROM mobility_geofences WHERE id=? AND organization_id=?', [geofenceId, orgId]);
    if (!existing) return ctx.fail(res, 404, 'GEOFENCE_NOT_FOUND', 'Cerca geográfica não encontrada.');
    const body = req.body || {};
    const name = body.name !== undefined ? ctx.clean(body.name, 120) : existing.name;
    if (!name) return ctx.fail(res, 400, 'GEOFENCE_NAME_REQUIRED', 'Informe o nome da cerca geográfica.');
    const lat = body.latitude !== undefined ? Number(body.latitude) : Number(existing.latitude);
    const lon = body.longitude !== undefined ? Number(body.longitude) : Number(existing.longitude);
    if (!validCoord(lat, lon)) return ctx.fail(res, 400, 'INVALID_COORDINATES', 'Coordenadas geográficas inválidas.');
    const radius = (body.radiusMeters ?? body.radius_meters) !== undefined ? Number(body.radiusMeters ?? body.radius_meters) : Number(existing.radius_meters);
    if (!Number.isFinite(radius) || radius < 20 || radius > 50000) {
      return ctx.fail(res, 400, 'INVALID_RADIUS', 'O raio da cerca deve estar entre 20 m e 50.000 m.');
    }
    const actionType = (body.actionType || body.action_type) ? ctx.clean(body.actionType || body.action_type, 30).toUpperCase() : existing.action_type;
    if (!ACTION_TYPES.has(actionType)) return ctx.fail(res, 400, 'INVALID_ACTION_TYPE', 'Tipo de ação inválido.');
    const status = body.status ? (ctx.clean(body.status, 20).toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE') : existing.status;
    const description = body.description !== undefined ? (ctx.clean(body.description, 300) || null) : existing.description;
    const terminalIds = (body.terminalIds || body.terminal_ids) !== undefined
      ? JSON.stringify(Array.isArray(body.terminalIds || body.terminal_ids) ? [...new Set((body.terminalIds || body.terminal_ids).map((v) => ctx.clean(v, 100)).filter(Boolean))] : [])
      : existing.terminal_ids_json;
    const targetPlaylistId = (body.targetPlaylistId !== undefined || body.target_playlist_id !== undefined)
      ? (ctx.clean(body.targetPlaylistId ?? body.target_playlist_id, 100) || null)
      : existing.target_playlist_id;
    if (targetPlaylistId) {
      const pl = await ctx.get(ctx.db, 'SELECT id FROM playlists WHERE id=? AND organization_id=?', [targetPlaylistId, orgId]);
      if (!pl) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist alvo não encontrada nesta empresa.');
    }
    const stamp = ctx.nowIso();
    await ctx.run(ctx.db, `UPDATE mobility_geofences
      SET name=?, description=?, latitude=?, longitude=?, radius_meters=?, terminal_ids_json=?, action_type=?, target_playlist_id=?, status=?, updated_at=?
      WHERE id=? AND organization_id=?`,
      [name, description, lat, lon, radius, terminalIds, actionType, targetPlaylistId, status, stamp, geofenceId, orgId]);
    const row = await ctx.get(ctx.db, 'SELECT * FROM mobility_geofences WHERE id=?', [geofenceId]);
    return ctx.ok(res, { geofence: formatGeofence(row) });
  }

  async function deleteGeofence(req, res, orgId, geofenceId) {
    const existing = await ctx.get(ctx.db, 'SELECT id, name FROM mobility_geofences WHERE id=? AND organization_id=?', [geofenceId, orgId]);
    if (!existing) return ctx.fail(res, 404, 'GEOFENCE_NOT_FOUND', 'Cerca geográfica não encontrada.');
    await ctx.run(ctx.db, 'DELETE FROM mobility_geofences WHERE id=? AND organization_id=?', [geofenceId, orgId]);
    await ctx.audit(ctx.db, req.session?.user?.id || null, req.session?.user?.customerId || null, 'ORGANIZATION', orgId, 'MOBILITY_GEOFENCE_DELETED', null, { geofenceId, name: existing.name });
    return ctx.ok(res, { deleted: true, id: geofenceId });
  }

  async function terminalMobilityHistory(req, res, orgId, terminalId) {
    const terminal = await ctx.get(ctx.db, 'SELECT id, name, latitude, longitude, location_label, device_location_at FROM terminals WHERE id=? AND organization_id=?', [terminalId, orgId]);
    if (!terminal) return ctx.fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
    const from = ctx.reportBoundary(req.query.from);
    const to = ctx.reportBoundary(req.query.to, true);
    const limit = Math.min(Math.max(Number(req.query.limit || 500), 1), 2000);

    const ptClauses = ['organization_id=?', 'terminal_id=?'];
    const ptParams = [orgId, terminalId];
    if (from) { ptClauses.push('captured_at>=?'); ptParams.push(from); }
    if (to) { ptClauses.push('captured_at<=?'); ptParams.push(to); }
    const pointsDesc = await ctx.all(ctx.db, `SELECT id, latitude, longitude, accuracy_m, method, captured_at
      FROM device_location_history WHERE ${ptClauses.join(' AND ')}
      ORDER BY captured_at DESC LIMIT ?`, [...ptParams, limit]);
    const points = pointsDesc.reverse();

    let totalDistanceMeters = 0;
    for (let i = 1; i < points.length; i += 1) {
      totalDistanceMeters += haversineMeters(points[i - 1].latitude, points[i - 1].longitude, points[i].latitude, points[i].longitude);
    }
    totalDistanceMeters = Math.round(totalDistanceMeters * 100) / 100;

    const evClauses = ['ge.organization_id=?', 'ge.terminal_id=?'];
    const evParams = [orgId, terminalId];
    if (from) { evClauses.push('ge.occurred_at>=?'); evParams.push(from); }
    if (to) { evClauses.push('ge.occurred_at<=?'); evParams.push(to); }
    const geofenceEvents = await ctx.all(ctx.db, `SELECT ge.id, ge.geofence_id, mg.name AS geofence_name, ge.event_type,
      ge.latitude, ge.longitude, ge.distance_meters, ge.occurred_at
      FROM geofence_events ge
      LEFT JOIN mobility_geofences mg ON mg.id=ge.geofence_id
      WHERE ${evClauses.join(' AND ')}
      ORDER BY ge.occurred_at DESC LIMIT 200`, evParams);

    return ctx.ok(res, {
      terminal,
      summary: {
        points_count: points.length,
        total_distance_meters: totalDistanceMeters,
        total_distance_km: Math.round((totalDistanceMeters / 1000) * 1000) / 1000,
        geofence_events_count: geofenceEvents.length
      },
      points,
      geofence_events: geofenceEvents
    });
  }

  return {
    haversineMeters,
    recordLocationAndEvaluateGeofences,
    listGeofences,
    createGeofence,
    updateGeofence,
    deleteGeofence,
    terminalMobilityHistory
  };
};

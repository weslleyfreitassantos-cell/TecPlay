// Telas, aparelhos, licenças e ativação.
const crypto = require('node:crypto');
const { all, get, nowIso, run, withTransaction } = require('../db');
const { CONNECTION_WINDOW_MS, connectionStatus, id, isActiveDate } = require('./http');
const { audit } = require('./access-control');

const ACTIVATION_TTL_MS = 15 * 60 * 1000;
function terminalPreviewTimingFields() {
  return `(SELECT json_object('itemId', pe.playlist_item_id, 'endedAt', pe.played_at,
      'zoneId', COALESCE(NULLIF(pi.zone_id, ''), 'main'))
    FROM playback_events pe JOIN playlist_items pi ON pi.id=pe.playlist_item_id
    WHERE pe.terminal_id=t.id AND pe.playlist_id=tpa.playlist_id
    ORDER BY pe.played_at DESC, pe.created_at DESC LIMIT 1) AS preview_playback`;
}
function terminalPreviewFields() {
  const latestAsset = "(SELECT pe.media_asset_id FROM playback_events pe JOIN playlist_items pi ON pi.playlist_id=p.id AND pi.media_asset_id=pe.media_asset_id WHERE pe.terminal_id=t.id AND pe.playlist_id=p.id ORDER BY CASE WHEN pi.zone_id='main' THEN 0 ELSE 1 END, pe.played_at DESC, pe.created_at DESC LIMIT 1)";
  const assignedAsset = "(SELECT pi.media_asset_id FROM playlist_items pi WHERE pi.playlist_id=p.id ORDER BY CASE WHEN pi.zone_id='main' THEN 0 ELSE 1 END, pi.sort_order, pi.created_at LIMIT 1)";
  const assetExpression = 'COALESCE(' + latestAsset + ',' + assignedAsset + ')';
  return assetExpression + ' AS preview_asset_id,'
    + '(SELECT ma.media_type FROM media_assets ma WHERE ma.id=' + assetExpression + ') AS preview_media_type,'
    + '(SELECT ma.original_filename FROM media_assets ma WHERE ma.id=' + assetExpression + ') AS preview_media_name,'
    + terminalPreviewTimingFields();
}

async function attachTerminalFramePreviews(db, terminals, normalizeFrameConfig = (config) => config) {
  if (!Array.isArray(terminals) || !terminals.length) return terminals;
  const ids = terminals.map(t => t.id);
  const captures = await all(db, `SELECT d.terminal_id, c.captured_at FROM device_screen_captures c
    JOIN devices d ON d.id=c.device_id WHERE d.status='AUTHORIZED' AND d.terminal_id IN (${ids.map(() => '?').join(',')})`, ids);
  const captureTimes = new Map(captures.map(c => [c.terminal_id, c.captured_at]));
  for (const terminal of terminals) terminal.capture_at = captureTimes.get(terminal.id) || null;
  const playlistIds = [...new Set(terminals.map((t) => t.playlist_id).filter(Boolean))];
  if (!playlistIds.length) return terminals;
  const placeholders = playlistIds.map(() => '?').join(',');
  const frames = await all(db, `SELECT pmr.playlist_id, r.id AS resource_id, r.config_json, p.zone_fit_json, p.zone_position_json
    FROM playlist_techplay_module_resources pmr
    JOIN techplay_module_resources r ON r.id = pmr.resource_id
    JOIN playlists p ON p.id = pmr.playlist_id
    WHERE pmr.playlist_id IN (${placeholders}) AND r.module_key = 'frame' AND r.status = 'ACTIVE'`, playlistIds);
  if (!frames.length) return terminals;
  const frameByPlaylist = new Map();
  for (const row of frames) {
    if (frameByPlaylist.has(row.playlist_id)) continue;
    try {
      const raw = JSON.parse(row.config_json || '{}');
      const cfg = normalizeFrameConfig(raw) || raw;
      const zones = Array.isArray(cfg.zones) ? cfg.zones : [];
      const hasMulti = zones.length > 1 || Boolean(cfg.footer?.enabled);
      if (hasMulti && zones.length) {
        const parseObject = value => { try { const parsed = JSON.parse(value || '{}'); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}; } catch (_) { return {}; } };
        frameByPlaylist.set(row.playlist_id, { ...cfg, previewFit: parseObject(row.zone_fit_json), previewPositions: parseObject(row.zone_position_json) });
      }
    } catch (_) { /* ignore malformed frame json */ }
  }
  if (!frameByPlaylist.size) return terminals;
  const framedIds = [...frameByPlaylist.keys()];
  const itemPlaceholders = framedIds.map(() => '?').join(',');
  const items = await all(db, `SELECT pi.playlist_id, COALESCE(NULLIF(pi.zone_id, ''), 'main') AS zone_id,
    pi.media_asset_id AS asset_id, ma.media_type, ma.original_filename AS name
    FROM playlist_items pi
    JOIN media_assets ma ON ma.id = pi.media_asset_id
    WHERE pi.playlist_id IN (${itemPlaceholders}) AND ma.media_type IN ('IMAGE', 'VIDEO')
    ORDER BY CASE WHEN ma.source_type = 'UPLOAD' THEN 0 WHEN ma.source_type != 'GOOGLE_DRIVE' THEN 1 ELSE 2 END, pi.sort_order, pi.created_at`, framedIds);
  const mediaByPlaylist = new Map();
  for (const item of items) {
    if (!mediaByPlaylist.has(item.playlist_id)) mediaByPlaylist.set(item.playlist_id, {});
    const map = mediaByPlaylist.get(item.playlist_id);
    if (!map[item.zone_id]) map[item.zone_id] = { asset_id: item.asset_id, media_type: item.media_type, name: item.name };
  }
  for (const terminal of terminals) {
    const cfg = terminal.playlist_id ? frameByPlaylist.get(terminal.playlist_id) : null;
    if (!cfg) continue;
    const footer = cfg.footer || {};
    terminal.preview_layout = {
      orientation: cfg.orientation === 'portrait' ? 'portrait' : 'landscape',
      zones: cfg.zones.map((z) => ({ id: z.id, label: z.label, x: Number(z.x) || 0, y: Number(z.y) || 0, width: Number(z.width) || 100, height: Number(z.height) || 100 })),
      footer: footer.enabled ? footer : null,
      zone_fit: cfg.previewFit,
      zone_positions: cfg.previewPositions,
      zone_media: mediaByPlaylist.get(terminal.playlist_id) || {}
    };
  }
  return terminals;
}

async function getCustomer(db, customerId) { return get(db, 'SELECT * FROM customers WHERE id = ?', [customerId]); }
async function getLicense(db, licenseId) { return get(db, 'SELECT * FROM licenses WHERE id = ?', [licenseId]); }

async function customerSummary(db, where = '', params = []) {
  return all(db, `SELECT c.*,
    COUNT(DISTINCT l.id) AS total_licenses,
    COUNT(DISTINCT CASE WHEN l.status = 'ACTIVE' THEN l.id END) AS used_licenses,
    COUNT(DISTINCT CASE WHEN l.status = 'AVAILABLE' THEN l.id END) AS available_licenses,
    COUNT(DISTINCT CASE WHEN l.status = 'SUSPENDED' THEN l.id END) AS suspended_licenses,
    COUNT(DISTINCT CASE WHEN l.status = 'EXPIRED' THEN l.id END) AS expired_licenses,
    COUNT(DISTINCT CASE WHEN t.status = 'ACTIVE' THEN t.id END) AS active_terminals,
    COUNT(DISTINCT t.id) AS total_terminals,
    COUNT(DISTINCT CASE WHEN t.status='ACTIVE' AND d.status='AUTHORIZED' AND d.last_seen_at IS NOT NULL AND d.last_seen_at > ? THEN t.id END) AS online_terminals,
    COUNT(DISTINCT CASE WHEN d.status = 'AUTHORIZED' THEN d.id END) AS authorized_devices,
    COUNT(DISTINCT u.id) AS user_count
    FROM customers c
    LEFT JOIN licenses l ON l.customer_id = c.id
    LEFT JOIN terminals t ON t.customer_id = c.id
    LEFT JOIN devices d ON d.terminal_id = t.id
    LEFT JOIN users u ON u.customer_id = c.id
    ${where ? `WHERE ${where}` : ''}
    GROUP BY c.id ORDER BY c.name COLLATE NOCASE`, [new Date(Date.now() - CONNECTION_WINDOW_MS).toISOString(), ...params]);
}

async function playerState(db, deviceUuid) {
  const device = await get(db, `SELECT d.*, t.name AS terminal_name, t.status AS terminal_status,
    l.id AS license_id, l.license_number, l.status AS license_status, l.valid_from, l.valid_until, l.expires_at,
    o.status AS organization_status, o.type AS organization_type,
    c.id AS customer_id, c.name AS customer_name, c.status AS customer_status
    FROM devices d
    LEFT JOIN terminals t ON t.id = d.terminal_id
    LEFT JOIN licenses l ON l.id = t.license_id
    LEFT JOIN customers c ON c.id = d.customer_id
    LEFT JOIN organizations o ON o.id = t.organization_id
    WHERE d.device_uuid = ?`, [deviceUuid]);
  if (!device) return null;

  const pending = await get(db, `SELECT activation_code, expires_at, status FROM activation_requests
    WHERE device_uuid = ? AND status = 'PENDING' ORDER BY created_at DESC LIMIT 1`, [deviceUuid]);
  if (pending && Date.parse(pending.expires_at) <= Date.now()) {
    await run(db, `UPDATE activation_requests SET status = 'EXPIRED' WHERE activation_code = ? AND status = 'PENDING'`, [pending.activation_code]);
  }

  if (device.license_id && device.expires_at && Date.parse(device.expires_at) <= Date.now() && device.license_status !== 'EXPIRED') { await run(db, `UPDATE licenses SET status='EXPIRED', updated_at=? WHERE id=? AND status IN ('AVAILABLE','ACTIVE')`, [nowIso(), device.license_id]); device.license_status = 'EXPIRED'; }
  let status = device.status;
  let reason = null;
  if (device.status === 'REVOKED') { status = 'REVOKED'; reason = 'DEVICE_REVOKED'; }
  else if (device.customer_status === 'SUSPENDED') { status = 'CUSTOMER_SUSPENDED'; reason = 'CUSTOMER_SUSPENDED'; }
  else if (device.customer_status === 'CANCELLED') { status = 'CUSTOMER_SUSPENDED'; reason = 'CUSTOMER_CANCELLED'; }
  else if (device.organization_type === 'LINKED' && device.organization_status !== 'ACTIVE') { status = 'CUSTOMER_SUSPENDED'; reason = 'ORGANIZATION_SUSPENDED'; }
  else if (device.license_status === 'SUSPENDED') { status = 'LICENSE_SUSPENDED'; reason = 'LICENSE_SUSPENDED'; }
  else if (device.license_status === 'REVOKED') { status = 'LICENSE_REVOKED'; reason = 'LICENSE_REVOKED'; }
  else if (device.license_status === 'EXPIRED' || (device.license_id && !isActiveDate(device))) { status = 'LICENSE_EXPIRED'; reason = 'LICENSE_EXPIRED'; }
  else if (device.terminal_status !== 'ACTIVE' && device.terminal_id) { status = 'REVOKED'; reason = 'TERMINAL_INACTIVE'; }
  else if (device.status === 'AUTHORIZED') { status = 'AUTHORIZED'; }
  else { status = 'PENDING'; reason = 'AWAITING_ACTIVATION'; }

  const activePending = pending && Date.parse(pending.expires_at) > Date.now() ? pending : null;
  return {
    deviceUuid: device.device_uuid, manufacturer: device.manufacturer, model: device.model,
    androidVersion: device.android_version, appVersion: device.app_version, deviceStatus: device.status,
    status, reason, activationCode: status === 'PENDING' ? activePending?.activation_code || null : null,
    activationExpiresAt: status === 'PENDING' ? activePending?.expires_at || null : null,
    customer: device.customer_id ? { id: device.customer_id, name: device.customer_name, status: device.customer_status } : null,
    terminal: device.terminal_id ? { id: device.terminal_id, name: device.terminal_name, status: device.terminal_status } : null,
    license: device.license_id ? { id: device.license_id, number: device.license_number, status: device.license_status } : null,
    lastSeenAt: device.last_seen_at,
    connectionStatus: connectionStatus(device.last_seen_at)
  };
}

async function createActivation(db, device) {
  const existing = await get(db, `SELECT activation_code, expires_at FROM activation_requests
    WHERE device_uuid = ? AND status = 'PENDING' ORDER BY created_at DESC LIMIT 1`, [device.device_uuid]);
  if (existing && Date.parse(existing.expires_at) > Date.now()) return existing;
  if (existing) await run(db, `UPDATE activation_requests SET status = 'EXPIRED' WHERE activation_code = ?`, [existing.activation_code]);
  let activationCode;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = String(crypto.randomInt(100000, 1000000));
    if (!(await get(db, 'SELECT id FROM activation_requests WHERE activation_code = ?', [candidate]))) { activationCode = candidate; break; }
  }
  if (!activationCode) throw new Error('Não foi possível gerar um código de ativação.');
  const createdAt = nowIso();
  const expiresAt = new Date(Date.now() + ACTIVATION_TTL_MS).toISOString();
  await run(db, `INSERT INTO activation_requests
    (id, device_uuid, activation_code, manufacturer, model, android_version, status, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
  [id(), device.device_uuid, activationCode, device.manufacturer, device.model, device.android_version, createdAt, expiresAt]);
  return { activation_code: activationCode, expires_at: expiresAt };
}

async function getLicenseDetail(db, licenseId) {
  const license = await get(db, `SELECT l.*, c.name AS customer_name, c.slug AS customer_slug, c.status AS customer_status,
    t.id AS terminal_id, t.name AS terminal_name, t.status AS terminal_status,
    d.device_uuid, d.manufacturer, d.model, d.android_version, d.app_version,
    d.status AS device_status, d.last_seen_at
    FROM licenses l JOIN customers c ON c.id = l.customer_id
    LEFT JOIN terminals t ON t.license_id = l.id AND t.status != 'INACTIVE'
    LEFT JOIN devices d ON d.terminal_id = t.id
    WHERE l.id = ?`, [licenseId]);
  if (!license) return null;
  return { ...license, connection_status: connectionStatus(license.last_seen_at) };
}

async function getTerminalDetail(db, terminalId) {
  const terminal = await get(db, `SELECT t.*, c.name AS customer_name, c.slug AS customer_slug, c.status AS customer_status,
    l.license_number, l.status AS license_status, l.valid_from, l.valid_until,
    d.id AS device_id, d.device_uuid, d.manufacturer, d.model, d.android_version,
    d.app_version, d.status AS device_status, d.last_seen_at, d.last_ip_address, d.local_ip_address, p.id AS playlist_id, p.name AS playlist_name
    FROM terminals t JOIN customers c ON c.id = t.customer_id
    JOIN licenses l ON l.id = t.license_id
    LEFT JOIN devices d ON d.terminal_id = t.id
    LEFT JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.active=1
    LEFT JOIN playlists p ON p.id=tpa.playlist_id
    WHERE t.id = ?`, [terminalId]);
  if (!terminal) return null;
  return { ...terminal, connection_status: connectionStatus(terminal.last_seen_at) };
}

async function deactivateTerminalRecord(db, terminalId, actorUserId, reason = 'ADMINISTRATIVE') {
  const terminal = await get(db, `SELECT t.*, l.valid_until, c.status AS customer_status
    FROM terminals t JOIN licenses l ON l.id = t.license_id JOIN customers c ON c.id = t.customer_id
    WHERE t.id = ?`, [terminalId]);
  if (!terminal) return null;
  await withTransaction(db, async () => {
    const stamp = nowIso();
    await run(db, `UPDATE terminals SET status = 'INACTIVE', updated_at = ? WHERE id = ?`, [stamp, terminal.id]);
    await run(db, `UPDATE devices SET status = 'REVOKED', terminal_id = NULL, updated_at = ? WHERE terminal_id = ?`, [stamp, terminal.id]);
    const nextLicense = terminal.customer_status === 'ACTIVE' && (!terminal.valid_until || Date.parse(terminal.valid_until) > Date.now()) ? 'AVAILABLE' : 'EXPIRED';
    await run(db, `UPDATE licenses SET status = ?, updated_at = ? WHERE id = ? AND status = 'ACTIVE'`, [nextLicense, stamp, terminal.license_id]);
    await audit(db, actorUserId, terminal.customer_id, 'TERMINAL', terminal.id, 'TERMINAL_DEACTIVATED', reason, { licenseId: terminal.license_id });
  });
  return getTerminalDetail(db, terminal.id);
}

async function reactivateTerminalRecord(db, terminalId, customerId, actorUserId, activationCode) {
  return withTransaction(db, async () => {
    const terminal = await get(db, `SELECT t.*, l.status AS license_status, l.valid_from, l.valid_until,
        c.status AS customer_status
      FROM terminals t JOIN licenses l ON l.id = t.license_id JOIN customers c ON c.id = t.customer_id
      WHERE t.id = ? AND t.customer_id = ?`, [terminalId, customerId]);
    if (!terminal) throw Object.assign(new Error('Tela não encontrada.'), { statusCode: 404, code: 'TERMINAL_NOT_FOUND' });
    if (terminal.status !== 'INACTIVE') throw Object.assign(new Error('A tela já está ativa.'), { statusCode: 409, code: 'TERMINAL_NOT_INACTIVE' });
    if (terminal.customer_status !== 'ACTIVE') throw Object.assign(new Error('A empresa está suspensa e não pode reativar telas.'), { statusCode: 409, code: 'CUSTOMER_SUSPENDED' });
    if (terminal.license_status !== 'AVAILABLE' || !isActiveDate(terminal)) throw Object.assign(new Error('A licença da tela não está disponível.'), { statusCode: 409, code: 'LICENSE_UNAVAILABLE' });

    const request = await get(db, `SELECT a.*, d.id AS device_id, d.customer_id AS device_customer_id,
        d.organization_id AS device_organization_id, d.terminal_id, d.status AS device_status
      FROM activation_requests a JOIN devices d ON d.device_uuid = a.device_uuid
      WHERE a.activation_code = ?`, [activationCode]);
    if (!request) throw Object.assign(new Error('Código de ativação não encontrado.'), { statusCode: 404, code: 'ACTIVATION_NOT_FOUND' });
    if (request.status !== 'PENDING') throw Object.assign(new Error('Este código já foi utilizado ou cancelado.'), { statusCode: 409, code: 'ACTIVATION_NOT_PENDING' });
    if (Date.parse(request.expires_at) <= Date.now()) {
      await run(db, `UPDATE activation_requests SET status = 'EXPIRED' WHERE id = ?`, [request.id]);
      throw Object.assign(new Error('O código de ativação expirou.'), { statusCode: 409, code: 'ACTIVATION_EXPIRED' });
    }
    if (request.device_customer_id && request.device_customer_id !== customerId) throw Object.assign(new Error('Este aparelho pertence a outra empresa.'), { statusCode: 403, code: 'TENANT_MISMATCH' });
    if (request.device_organization_id && request.device_organization_id !== terminal.organization_id) throw Object.assign(new Error('Este aparelho pertence a outra empresa.'), { statusCode: 403, code: 'ORGANIZATION_MISMATCH' });
    if (request.terminal_id || request.device_status === 'AUTHORIZED') throw Object.assign(new Error('O aparelho já está vinculado.'), { statusCode: 409, code: 'DEVICE_ALREADY_LINKED' });

    const stamp = nowIso();
    await run(db, `UPDATE terminals SET status = 'ACTIVE', updated_at = ? WHERE id = ? AND status = 'INACTIVE'`, [stamp, terminal.id]);
    await run(db, `UPDATE licenses SET status = 'ACTIVE', activated_at = COALESCE(activated_at, ?), updated_at = ? WHERE id = ? AND status = 'AVAILABLE'`, [stamp, stamp, terminal.license_id]);
    await run(db, `UPDATE devices SET customer_id = ?, organization_id = ?, terminal_id = ?, status = 'AUTHORIZED', updated_at = ? WHERE id = ?`, [customerId, terminal.organization_id, terminal.id, stamp, request.device_id]);
    await run(db, `UPDATE activation_requests SET status = 'ACTIVATED', activated_at = ? WHERE id = ?`, [stamp, request.id]);
    await audit(db, actorUserId, customerId, 'DEVICE', request.device_id, 'DEVICE_REACTIVATED', 'TERMINAL_REACTIVATION', {
      terminalId: terminal.id, licenseId: terminal.license_id, deviceUuid: request.device_uuid
    });
    await audit(db, actorUserId, customerId, 'TERMINAL', terminal.id, 'TERMINAL_REACTIVATED', 'TERMINAL_REACTIVATION', {
      licenseId: terminal.license_id, deviceUuid: request.device_uuid
    });
    return { terminalId: terminal.id, licenseId: terminal.license_id, deviceUuid: request.device_uuid };
  });
}

async function replaceTerminalDevice(db, terminalId, customerId, actorUserId, activationCode) {
  return withTransaction(db, async () => {
    const terminal = await get(db, `SELECT t.*, l.status AS license_status, l.valid_until, c.status AS customer_status
      FROM terminals t JOIN licenses l ON l.id = t.license_id JOIN customers c ON c.id = t.customer_id
      WHERE t.id = ? AND t.customer_id = ?`, [terminalId, customerId]);
    if (!terminal) throw Object.assign(new Error('Tela não encontrada.'), { statusCode: 404, code: 'TERMINAL_NOT_FOUND' });
    if (terminal.status !== 'ACTIVE' || terminal.customer_status !== 'ACTIVE') throw Object.assign(new Error('A tela ou a empresa não está ativa.'), { statusCode: 409, code: 'TERMINAL_UNAVAILABLE' });
    if (terminal.license_status !== 'ACTIVE' || (terminal.valid_until && Date.parse(terminal.valid_until) <= Date.now())) throw Object.assign(new Error('A licença da tela não está ativa.'), { statusCode: 409, code: 'LICENSE_UNAVAILABLE' });

    const request = await get(db, `SELECT a.*, d.id AS device_id, d.customer_id AS device_customer_id, d.terminal_id, d.status AS device_status
      FROM activation_requests a JOIN devices d ON d.device_uuid = a.device_uuid WHERE a.activation_code = ?`, [activationCode]);
    if (!request) throw Object.assign(new Error('Código de ativação não encontrado.'), { statusCode: 404, code: 'ACTIVATION_NOT_FOUND' });
    if (request.status !== 'PENDING') throw Object.assign(new Error('Este código já foi utilizado ou cancelado.'), { statusCode: 409, code: 'ACTIVATION_NOT_PENDING' });
    if (Date.parse(request.expires_at) <= Date.now()) {
      await run(db, `UPDATE activation_requests SET status = 'EXPIRED' WHERE id = ?`, [request.id]);
      throw Object.assign(new Error('O código de ativação expirou.'), { statusCode: 409, code: 'ACTIVATION_EXPIRED' });
    }
    if (request.device_customer_id && request.device_customer_id !== customerId) throw Object.assign(new Error('Este aparelho pertence a outra empresa.'), { statusCode: 403, code: 'TENANT_MISMATCH' });
    if (request.terminal_id || request.device_status === 'AUTHORIZED') throw Object.assign(new Error('O aparelho já está vinculado.'), { statusCode: 409, code: 'DEVICE_ALREADY_LINKED' });

    const stamp = nowIso();
    await run(db, `UPDATE devices SET status = 'REVOKED', terminal_id = NULL, updated_at = ? WHERE terminal_id = ?`, [stamp, terminal.id]);
    await run(db, `UPDATE devices SET customer_id = ?, terminal_id = ?, status = 'AUTHORIZED', updated_at = ? WHERE id = ?`, [customerId, terminal.id, stamp, request.device_id]);
    await run(db, `UPDATE activation_requests SET status = 'ACTIVATED', activated_at = ? WHERE id = ?`, [stamp, request.id]);
    await audit(db, actorUserId, customerId, 'DEVICE', request.device_id, 'DEVICE_REPLACED', 'SUBSTITUTION', {
      terminalId: terminal.id, licenseId: terminal.license_id, deviceUuid: request.device_uuid
    });
    return { terminalId: terminal.id, licenseId: terminal.license_id, deviceUuid: request.device_uuid };
  });
}

module.exports = { terminalPreviewFields, terminalPreviewTimingFields, attachTerminalFramePreviews, getCustomer, getLicense, customerSummary, playerState, ACTIVATION_TTL_MS, createActivation, getLicenseDetail, getTerminalDetail, deactivateTerminalRecord, reactivateTerminalRecord, replaceTerminalDevice };

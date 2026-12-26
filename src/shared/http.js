// Respostas JSON, limpeza de texto, sessão por aba e estado de conexão.
const crypto = require('node:crypto');

const CONNECTION_WINDOW_MS = 90 * 1000;
const TAB_SESSION_HEADER = 'x-tecplay-tab';
const STATUS = {
  CUSTOMER: ['ACTIVE', 'SUSPENDED', 'CANCELLED'],
  LICENSE: ['AVAILABLE', 'PENDING', 'ACTIVE', 'SUSPENDED', 'EXPIRED', 'REVOKED']
};

function requestTabId(req) {
  const fromQuery = Array.isArray(req.query?.tab) ? req.query.tab[0] : req.query?.tab;
  const value = String(req.get(TAB_SESSION_HEADER) || fromQuery || '').trim();
  return /^[A-Za-z0-9_-]{8,128}$/.test(value) ? value : '';
}

function bindTabSession(req, res, next) {
  const tabId = requestTabId(req);
  if (!tabId || !req.session) return next();

  const sessionData = req.session;
  const legacyUser = sessionData.user;
  if (!sessionData.tabUsers || typeof sessionData.tabUsers !== 'object' || Array.isArray(sessionData.tabUsers)) {
    sessionData.tabUsers = legacyUser ? { [tabId]: legacyUser } : {};
  }
  if (Object.prototype.hasOwnProperty.call(sessionData, 'user')) delete sessionData.user;

  Object.defineProperty(sessionData, 'user', {
    configurable: true,
    enumerable: false,
    get: () => sessionData.tabUsers?.[tabId] || null,
    set: (user) => {
      if (!sessionData.tabUsers || typeof sessionData.tabUsers !== 'object') sessionData.tabUsers = {};
      if (user) sessionData.tabUsers[tabId] = user;
      else delete sessionData.tabUsers[tabId];
    }
  });
  next();
}

function clearTabSession(req, callback) {
  const tabId = requestTabId(req);
  if (!tabId || !req.session?.tabUsers || typeof req.session.tabUsers !== 'object') return req.session.destroy(callback);
  delete req.session.tabUsers[tabId];
  if (!Object.keys(req.session.tabUsers).length) return req.session.destroy(callback);
  return req.session.save(callback);
}

function id() { return crypto.randomUUID(); }
function clean(value, max = 160) { return String(value ?? '').trim().slice(0, max); }
function email(value) { return clean(value, 160).toLowerCase(); }
function normalizeDrivePlaylistPlaybackMode(value, fallback = 'ALL') {
  const normalized = String(value ?? fallback).trim().toUpperCase();
  return normalized === 'ONE_PER_TURN' ? 'ONE_PER_TURN' : 'ALL';
}
function normalizeDriveItemsPerTurn(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return Math.max(0, Number.parseInt(fallback, 10) || 0);
  const normalized = Number.parseInt(value, 10);
  return Number.isFinite(normalized) ? Math.max(0, Math.min(100, normalized)) : Math.max(0, Number.parseInt(fallback, 10) || 0);
}
function normalizeBooleanFlag(value, fallback = false) {
  if (value === undefined || value === null || value === '') return Boolean(fallback);
  return value === true || value === 1 || value === '1' || value === 'true' || value === 'on';
}
function slugify(value) {
  return clean(value, 80).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || `cliente-${Date.now()}`;
}
function publicUser(user) {
  if (!user) return null;
  return { id: user.id, customerId: user.customer_id, organizationId: user.organization_id || null, name: user.name, email: user.email, role: user.role, status: user.status, avatar: user.avatar_data || null };
}
function fail(res, status, code, message, extra = {}) { return res.status(status).json({ success: false, code, message, ...extra }); }
function ok(res, payload = {}) { return res.json({ success: true, ...payload }); }
function isActiveDate(row) {
  const now = Date.now();
  return (!row.valid_from || Date.parse(row.valid_from) <= now) && (!row.valid_until || Date.parse(row.valid_until) > now) && (!row.expires_at || Date.parse(row.expires_at) > now);
}
function parseOptionalDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
function connectionStatus(lastSeenAt, now = Date.now()) {
  if (!lastSeenAt) return 'NEVER';
  const seenAt = Date.parse(lastSeenAt);
  return !Number.isNaN(seenAt) && now - seenAt <= CONNECTION_WINDOW_MS ? 'ONLINE' : 'OFFLINE';
}
function requestIpAddress(req) {
  const value = clean(req.socket?.remoteAddress || req.ip || '', 64);
  if (value === '::1') return '127.0.0.1';
  return value.replace(/^::ffff:/, '');
}
function addConnectionStatus(rows) {
  return rows.map((row) => ({ ...row, connection_status: row.status === 'INACTIVE' ? 'INACTIVE' : connectionStatus(row.last_seen_at) }));
}

module.exports = { TAB_SESSION_HEADER, requestTabId, bindTabSession, clearTabSession, id, clean, email, slugify, publicUser, fail, ok, isActiveDate, parseOptionalDate, normalizeBooleanFlag, requestIpAddress, connectionStatus, addConnectionStatus, normalizeDrivePlaylistPlaybackMode, normalizeDriveItemsPerTurn, STATUS, CONNECTION_WINDOW_MS };

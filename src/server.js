require('dotenv').config({ path: process.env.DOTENV_CONFIG_PATH || '.env.local' });

const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const os = require('node:os');
const { execFile } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const dns = require('node:dns').promises;
const { promisify } = require('node:util');
const multer = require('multer');
const sharp = require('sharp');
const QRCode = require('qrcode');

const { all, closeDatabase, get, nowIso, openDatabase, run, withTransaction } = require('./db');
const { seedDatabase } = require('./seed');
const { registerGoogleLogin } = require('./google-login');
const { createSafeFetch } = require('./safe-fetch');
const { createDeviceAuth } = require('./device-auth');
const { createAccessLinks } = require('./access-links');
const { createBuildWorker } = require('./android-build-worker');
const { createTecRedesClient } = require('./tecredes-client');
const { TECHPLAY_MODULES, techPlayModule, techPlayModulePublic } = require('./techplay-modules');
const { FRAME_LAYOUTS, frameLayout, normalizeFrameConfig } = require('./frame-layouts');
const { createTikTokMetadataResolver } = require('./tiktok-metadata');
const { createPasswordResetMailer } = require('./password-reset-email');
const { normalizeSchedule, parseSchedule } = require('./item-schedule');

const PORT = Number(process.env.PORT || 3100);
const HOST = process.env.HOST || '127.0.0.1';
const ACTIVATION_TTL_MS = 15 * 60 * 1000;
const CONNECTION_WINDOW_MS = 60 * 1000;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MEDIA_ROOT = path.resolve(process.env.MEDIA_DATA_DIR || path.join(__dirname, '..', 'data', 'media'));
const execFileAsync = promisify(execFile);
const TAB_SESSION_HEADER = 'x-tecplay-tab';
const resolveTikTokMetadata = createTikTokMetadataResolver();

const STATUS = {
  CUSTOMER: ['ACTIVE', 'SUSPENDED', 'CANCELLED'],
  LICENSE: ['AVAILABLE', 'PENDING', 'ACTIVE', 'SUSPENDED', 'EXPIRED', 'REVOKED']
};

const NEWS_TEMPLATES = Object.freeze([
  { key: 'editorial', name: 'Verde editorial · horizontal', description: 'Template horizontal · faixa verde, fonte destacada e chamada principal.', aspectRatio: '16:9', orientation: 'horizontal', defaultAccent: '#70B300' },
  { key: 'editorial-vertical', name: 'Verde editorial · vertical', description: 'Template vertical · o mesmo layout editorial adaptado para telas 9:16.', aspectRatio: '9:16', orientation: 'vertical', baseKey: 'editorial', defaultAccent: '#70B300' },
  { key: 'breaking', name: 'Alerta urgente · horizontal', description: 'Template horizontal · visual de alto contraste para notícias importantes.', aspectRatio: '16:9', orientation: 'horizontal', defaultAccent: '#E05252' },
  { key: 'breaking-vertical', name: 'Alerta urgente · vertical', description: 'Template vertical · alerta de alto contraste adaptado para telas 9:16.', aspectRatio: '9:16', orientation: 'vertical', baseKey: 'breaking', defaultAccent: '#E05252' },
  { key: 'clean', name: 'Notícia clean · horizontal', description: 'Template horizontal · composição leve para textos informativos.', aspectRatio: '16:9', orientation: 'horizontal', defaultAccent: '#3C9BDE' },
  { key: 'clean-vertical', name: 'Notícia clean · vertical', description: 'Template vertical · composição clean adaptada para telas 9:16.', aspectRatio: '9:16', orientation: 'vertical', baseKey: 'clean', defaultAccent: '#3C9BDE' },
  { key: 'amber', name: 'Radar · horizontal', description: 'Template horizontal · destaque dourado para avisos e atualizações.', aspectRatio: '16:9', orientation: 'horizontal', defaultAccent: '#E5A83B' },
  { key: 'amber-vertical', name: 'Radar · vertical', description: 'Template vertical · destaque dourado adaptado para telas 9:16.', aspectRatio: '9:16', orientation: 'vertical', baseKey: 'amber', defaultAccent: '#E5A83B' },
  { key: 'auto-sport', name: 'Auto Esporte · horizontal', description: 'Template horizontal · faixa inferior escura, selo Auto Esporte e QR Code no topo.', aspectRatio: '16:9', orientation: 'horizontal', family: 'auto-sport', defaultAccent: '#FFE34F' },
  { key: 'auto-sport-vertical', name: 'Auto Esporte · vertical', description: 'Template vertical · Auto Esporte adaptado para telas 9:16.', aspectRatio: '9:16', orientation: 'vertical', baseKey: 'auto-sport', family: 'auto-sport', defaultAccent: '#FFE34F' },
  { key: 'veja', name: 'Veja · horizontal', description: 'Template horizontal · faixa preta, detalhe rosa, selo Veja e QR Code.', aspectRatio: '16:9', orientation: 'horizontal', family: 'veja', defaultAccent: '#E96FBE' },
  { key: 'veja-vertical', name: 'Veja · vertical', description: 'Template vertical · modelo Veja adaptado para telas 9:16.', aspectRatio: '9:16', orientation: 'vertical', baseKey: 'veja', family: 'veja', defaultAccent: '#E96FBE' }
]);
const NEWS_CREATION_TEMPLATES = Object.freeze(NEWS_TEMPLATES.filter((template) => ['editorial', 'editorial-vertical'].includes(template.key)));
const NEWS_MONTHS = Object.freeze(['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ']);

function isVerticalNewsTemplate(templateKey) {
  return /-vertical$/i.test(String(templateKey || ''));
}

function newsTemplateFamily(templateKey) {
  const baseKey = String(templateKey || '').replace(/-vertical$/i, '');
  return ['auto-sport', 'veja'].includes(baseKey) ? baseKey : 'standard';
}

function newsRenderDimensions(templateKey) {
  return isVerticalNewsTemplate(templateKey) ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
}

const AUDIT_ACTION_GROUPS = Object.freeze({
  insertions: ['CUSTOMER_CREATED', 'LICENSE_CREATED', 'LICENSE_ALLOCATED', 'MEMBERSHIP_CREATED', 'ORGANIZATION_CREATED', 'TERMINAL_CREATED', 'DEVICE_ACTIVATED', 'ACTIVATION_REQUEST_CREATED', 'MEDIA_ASSET_UPLOADED', 'PLAYLIST_CREATED', 'WHITE_LABEL_ASSET_UPLOADED', 'ANDROID_BUILD_QUEUED'],
  updates: ['CUSTOMER_UPDATED', 'MEMBERSHIP_UPDATED', 'PLAYLIST_UPDATED', 'TERMINAL_LOCATION_UPDATED', 'TERMINAL_PLAYLIST_ASSIGNED', 'TERMINAL_PLAYLIST_UNASSIGNED', 'PERMISSION_CHANGED', 'ENTITLEMENT_ENABLED', 'DEVICE_REPLACED', 'WHITE_LABEL_UPDATED'],
  deletions: ['LICENSE_UNALLOCATED', 'PLAYLIST_DELETED', 'MEDIA_ASSET_DELETED', 'ANDROID_BUILD_DELETED', 'DEVICE_REVOKED'],
  disablements: ['CUSTOMER_SUSPENDED', 'LICENSE_SUSPENDED', 'LICENSE_BULK_SUSPENDED', 'ENTITLEMENT_DISABLED', 'LICENSE_EXPIRED', 'TERMINAL_DEACTIVATED'],
  activations: ['CUSTOMER_REACTIVATED', 'LICENSE_REACTIVATED', 'LICENSE_BULK_REACTIVATED', 'DEVICE_ACTIVATED', 'DEVICE_REACTIVATED', 'TERMINAL_CREATED', 'TERMINAL_REACTIVATED'],
  licenses: ['LICENSE_CREATED', 'LICENSE_ALLOCATED', 'LICENSE_UNALLOCATED', 'LICENSE_SUSPENDED', 'LICENSE_REACTIVATED', 'LICENSE_BULK_SUSPENDED', 'LICENSE_BULK_REACTIVATED', 'LICENSE_BULK_VALIDITY_UPDATED', 'LICENSE_EXPIRED'],
  users: ['MEMBERSHIP_CREATED', 'MEMBERSHIP_UPDATED'],
  content: ['MEDIA_ASSET_UPLOADED', 'MEDIA_ASSET_IMPORTED', 'MEDIA_ASSET_DELETED', 'PLAYLIST_CREATED', 'PLAYLIST_UPDATED', 'PLAYLIST_DELETED', 'TERMINAL_PLAYLIST_ASSIGNED', 'TERMINAL_PLAYLIST_UNASSIGNED'],
  personalization: ['WHITE_LABEL_UPDATED', 'WHITE_LABEL_ASSET_UPLOADED', 'WHITE_LABEL_LOGO_BACKGROUND_REMOVED', 'WHITE_LABEL_LOGO_ORIGINAL_RESTORED', 'WHITE_LABEL_RESTORED_DEFAULT', 'WHITE_LABEL_ASSET_DERIVED', 'ANDROID_BUILD_QUEUED', 'ANDROID_BUILD_DELETED', 'ANDROID_APK_DOWNLOADED']
});

function requestTabId(req) {
  const value = String(req.get(TAB_SESSION_HEADER) || req.query?.tab || '').trim();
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
function normalizeDomainHostname(value) {
  let raw = String(value ?? '').trim().toLowerCase();
  if (!raw) return '';
  try {
    if (!raw.includes('://')) raw = `https://${raw}`;
    const parsed = new URL(raw);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.pathname !== '/' || parsed.search || parsed.hash || parsed.port) return '';
    const hostname = parsed.hostname.replace(/\.$/, '');
    const labels = hostname.split('.');
    if (labels.length < 2 || hostname.length > 253 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label) || label.length > 63)) return '';
    return hostname;
  } catch (_) { return ''; }
}
function normalizeOrganizationDomainType(value) {
  const type = String(value ?? 'SUBDOMAIN').trim().toUpperCase();
  return type === 'ROOT' || type === 'SUBDOMAIN' ? type : '';
}
function platformDomainSuffix() {
  return normalizeDomainHostname(process.env.TECPLAY_PLATFORM_DOMAIN || process.env.TEC_PLAY_PLATFORM_DOMAIN || '') || 'grupotec.dev.br';
}
const RESERVED_PLATFORM_SUBDOMAINS = new Set(['admin', 'api', 'app', 'auth', 'mail', 'ns', 'tecplayer', 'www']);
const MULTI_LABEL_PUBLIC_SUFFIXES = new Set([
  'ac.uk', 'co.uk', 'gov.uk', 'ltd.uk', 'me.uk', 'net.uk', 'nhs.uk', 'org.uk', 'plc.uk', 'police.uk', 'sch.uk',
  'com.au', 'edu.au', 'gov.au', 'net.au', 'org.au', 'asn.au', 'id.au',
  'com.br', 'edu.br', 'gov.br', 'mil.br', 'net.br', 'org.br', 'art.br', 'blog.br', 'eco.br', 'emp.br', 'esp.br', 'etc.br', 'far.br', 'imb.br', 'ind.br', 'inf.br', 'jor.br', 'lel.br', 'mus.br', 'odo.br', 'ppg.br', 'pro.br', 'psc.br', 'psi.br', 'qsl.br', 'rec.br', 'slg.br', 'tmp.br', 'tur.br', 'tv.br', 'vet.br', 'zlg.br',
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp', 'co.nz', 'net.nz', 'org.nz', 'govt.nz', 'ac.nz',
  'com.mx', 'org.mx', 'gob.mx', 'edu.mx', 'com.ar', 'com.cn', 'net.cn', 'org.cn', 'com.sg', 'com.tr', 'com.tw', 'co.in', 'firm.in', 'net.in', 'org.in', 'gen.in', 'ind.in'
]);
function isApexOrganizationDomain(hostname) {
  const labels = normalizeDomainHostname(hostname).split('.');
  if (labels.length < 2) return false;
  const lastTwo = labels.slice(-2).join('.');
  return labels.length === (MULTI_LABEL_PUBLIC_SUFFIXES.has(lastTwo) ? 3 : 2);
}
function isPlatformManagedSubdomain(hostname) {
  const normalized = normalizeDomainHostname(hostname);
  const suffix = platformDomainSuffix();
  return Boolean(normalized && normalized.endsWith(`.${suffix}`) && normalized.split('.').length === suffix.split('.').length + 1);
}
function isReservedPlatformSubdomain(hostname) {
  return isPlatformManagedSubdomain(hostname) && RESERVED_PLATFORM_SUBDOMAINS.has(normalizeDomainHostname(hostname).split('.')[0]);
}
function domainHostnameMatchesType(hostname, domainType) {
  const labels = String(hostname || '').split('.').filter(Boolean);
  const normalized = normalizeDomainHostname(hostname);
  const platformSuffix = platformDomainSuffix();
  const usesPlatformDomain = normalized === platformSuffix || normalized.endsWith(`.${platformSuffix}`);
  if (usesPlatformDomain) return domainType === 'SUBDOMAIN' && isPlatformManagedSubdomain(normalized) && !isReservedPlatformSubdomain(normalized);
  if (domainType === 'ROOT') return labels.length >= 2;
  return labels.length >= 3;
}
function normalizeDnsHostname(value) { return String(value ?? '').trim().toLowerCase().replace(/\.$/, ''); }
function platformCnameTarget() {
  const configured = normalizeDomainHostname(process.env.TECPLAY_CNAME_TARGET || process.env.TEC_PLAY_CNAME_TARGET || process.env.PUBLIC_HOSTNAME || '');
  return configured || 'tecplayer.grupotec.dev.br';
}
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
  return rows.map((row) => ({ ...row, connection_status: connectionStatus(row.last_seen_at) }));
}
function terminalPreviewFields() {
  const latestAsset = '(SELECT pe.media_asset_id FROM playback_events pe WHERE pe.terminal_id=t.id ORDER BY pe.played_at DESC, pe.created_at DESC LIMIT 1)';
  const assignedAsset = '(SELECT pi.media_asset_id FROM playlist_items pi WHERE pi.playlist_id=p.id ORDER BY pi.sort_order, pi.created_at LIMIT 1)';
  const assetExpression = 'COALESCE(' + latestAsset + ',' + assignedAsset + ')';
  return assetExpression + ' AS preview_asset_id,'
    + '(SELECT ma.media_type FROM media_assets ma WHERE ma.id=' + assetExpression + ') AS preview_media_type,'
    + '(SELECT ma.original_filename FROM media_assets ma WHERE ma.id=' + assetExpression + ') AS preview_media_name';
}

function mediaStoragePath(storageKey) {
  const resolved = path.resolve(MEDIA_ROOT, storageKey || '');
  return resolved.startsWith(`${MEDIA_ROOT}${path.sep}`) ? resolved : null;
}

function isRemoteMediaAsset(asset) {
  return Boolean(asset?.remote_source_id && asset?.remote_file_id && asset?.remote_public_token);
}

function mediaExtension(mimeType) {
  return ({ 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'video/mp4': '.mp4', 'audio/mpeg': '.mp3' })[mimeType] || null;
}

function mediaTypeForMime(mimeType) {
  return mimeType === 'video/mp4' ? 'VIDEO' : mimeType === 'audio/mpeg' ? 'AUDIO' : ['image/png', 'image/jpeg', 'image/webp'].includes(mimeType) ? 'IMAGE' : 'FILE';
}

function mediaUploadExtension(file, mimeType) {
  const known = mediaExtension(mimeType);
  if (known) return known;
  const extension = path.extname(file?.originalname || '').toLowerCase();
  return /^\.[a-z0-9]{1,16}$/.test(extension) ? extension : '.bin';
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}


function isWithinFullHd(width, height) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return false;
  return (w <= 1920 && h <= 1080) || (w <= 1080 && h <= 1920);
}

async function readVideoMetadata(source) {
  let temporaryFile = '';
  try {
    let input = source;
    if (Buffer.isBuffer(source)) {
      const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tecplay-video-'));
      temporaryFile = path.join(directory, 'source.mp4');
      await fs.promises.writeFile(temporaryFile, source);
      input = temporaryFile;
    }
    const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,duration', '-of', 'json', input], { windowsHide: true, maxBuffer: 1024 * 1024 });
    const stream = JSON.parse(stdout || '{}').streams?.[0] || {};
    return {
      width: Number.isFinite(Number(stream.width)) ? Number(stream.width) : null,
      height: Number.isFinite(Number(stream.height)) ? Number(stream.height) : null,
      duration: Number.isFinite(Number(stream.duration)) ? Number(stream.duration) : null
    };
  } catch (_) {
    return {};
  } finally {
    if (temporaryFile) await fs.promises.rm(path.dirname(temporaryFile), { recursive: true, force: true }).catch(() => {});
  }
}

async function audit(db, actorUserId, customerId, entityType, entityId, action, reason, metadata = {}) {
  await run(db, `INSERT INTO audit_logs
    (actor_user_id, customer_id, entity_type, entity_id, action, reason, metadata, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  [actorUserId || null, customerId || null, entityType, entityId, action, reason || null, JSON.stringify(metadata), nowIso()]);
}

function requireAuth(req, res, next) {
  if (!req.session.user) return fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.');
  next();
}
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session.user) return fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.');
    if (!roles.includes(req.session.user.role)) return fail(res, 403, 'FORBIDDEN', 'Você não tem permissão para esta ação.');
    next();
  };
}
function tenantId(req) { return req.session.user?.customerId || null; }
function organizationId(req) { return req.session.user?.organizationId || (req.session.user?.customerId ? `customer-${req.session.user.customerId}` : null); }
async function sessionOrganization(db, user, sessionUser) {
  const membership = await get(db, 'SELECT organization_id, role FROM memberships WHERE user_id = ? ORDER BY created_at LIMIT 1', [user.id]);
  let effectiveOrganizationId = membership?.organization_id || user.organization_id || null;
  const rootId = sessionUser?.organizationRootId || (effectiveOrganizationId && sessionUser?.organizationRole === 'ADMIN' ? effectiveOrganizationId : null);
  if (rootId && sessionUser?.organizationRootId && sessionUser.organizationId) {
    const selected = await get(db, `WITH RECURSIVE tree(id,name,type) AS (SELECT id,name,type FROM organizations WHERE id=? UNION ALL SELECT o.id,o.name,o.type FROM organizations o JOIN tree t ON o.parent_organization_id=t.id) SELECT id,name,type FROM tree WHERE id=?`, [rootId, sessionUser.organizationId]);
    if (selected) effectiveOrganizationId = selected.id;
  }
  const organization = effectiveOrganizationId ? await get(db, 'SELECT name, type FROM organizations WHERE id=?', [effectiveOrganizationId]) : null;
  return { membership, effectiveOrganizationId, organization, organizationRootId: rootId };
}
async function isSuspendedOrganizationAccess(db, orgId, customerId) {
  if (orgId) {
    const organization = await get(db, 'SELECT type, status FROM organizations WHERE id = ?', [orgId]);
    if (organization?.type === 'LINKED' && organization.status !== 'ACTIVE') return true;
  }
  if (customerId) {
    const customer = await get(db, 'SELECT status FROM customers WHERE id = ?', [customerId]);
    if (customer && customer.status !== 'ACTIVE') return true;
  }
  return false;
}
function suspendedOrganizationResponse(res) {
  return fail(res, 403, 'ORGANIZATION_SUSPENDED', 'O acesso desta empresa está suspenso.');
}
async function requireActiveOrganization(req, res) {
  if (await isSuspendedOrganizationAccess(req.app.locals.db, req.session.user?.organizationId, req.session.user?.customerId)) {
    suspendedOrganizationResponse(res);
    return false;
  }
  return true;
}
async function requireTenant(req, res, next) {
  if (!req.session.user) return fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.');
  if (req.session.user.role !== 'TENANT_ADMIN' || !tenantId(req)) return fail(res, 403, 'TENANT_REQUIRED', 'Esta área exige um administrador da empresa.');
  if (!await requireActiveOrganization(req, res)) return;
  next();
}
function requireOrganizationRole(...roles) {
  return async (req, res, next) => {
    if (!req.session.user) return fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.');
    if (!await requireActiveOrganization(req, res)) return;
    const role = req.session.user.organizationRole || (req.session.user.role === 'TENANT_ADMIN' ? 'ADMIN' : null);
    if (!req.session.user.organizationId || (roles.length && !roles.includes(role))) return fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'Você não tem acesso a esta empresa.');
    next();
  };
}
async function requireTenantOrganizationAdmin(req, res, next) {
  if (!req.session.user) return fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.');
  if (req.session.user.role !== 'TENANT_ADMIN') return fail(res, 403, 'FORBIDDEN', 'Esta área é exclusiva de administradores de empresa.');
  const role = req.session.user.organizationRole || 'ADMIN';
  if (role !== 'ADMIN') return fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'Somente um administrador da empresa pode acessar estas configurações.');
  if (!await requireActiveOrganization(req, res)) return;
  const ownerRootId = req.session.user.customerId ? `customer-${req.session.user.customerId}` : null;
  const org = ownerRootId && await get(req.app.locals.db, `WITH RECURSIVE owned_tree(id) AS (
      SELECT id FROM organizations WHERE id=? AND type='CUSTOMER' AND parent_organization_id IS NULL
      UNION ALL
      SELECT child.id FROM organizations child JOIN owned_tree parent ON child.parent_organization_id=parent.id
      WHERE child.status='ACTIVE'
    )
    SELECT organization.* FROM organizations organization JOIN owned_tree ON owned_tree.id=organization.id
    WHERE organization.id=? AND organization.type IN ('CUSTOMER','LINKED') AND organization.status='ACTIVE'`, [ownerRootId, organizationId(req)]);
  if (!org) return fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'A empresa ativa não pertence à conta deste usuário.');
  req.whiteLabelOrganization = org;
  req.organizationOwnerRootId = ownerRootId;
  next();
}
function requirePermission(permission) { return async (req, res, next) => { if (req.session.user?.role === 'SUPER_ADMIN') return next(); const org = req.session.user?.organizationId; const row = org && await get(req.app.locals.db, 'SELECT enabled FROM organization_permissions WHERE organization_id = ? AND permission = ?', [org, permission]); if (!row?.enabled) return fail(res, 403, 'PERMISSION_DENIED', 'Permissão insuficiente.'); next(); }; }
function requireManageableOrganization(db, parameter = 'orgId') { return async (req, res, next) => { if (!req.session.user) return fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.'); if (req.session.user.role === 'SUPER_ADMIN') return next(); const target = clean(req.params[parameter], 80); const root = organizationId(req); const row = await get(db, `WITH RECURSIVE tree(id) AS (SELECT id FROM organizations WHERE id=? UNION ALL SELECT o.id FROM organizations o JOIN tree t ON o.parent_organization_id=t.id) SELECT id FROM tree WHERE id=?`, [root, target]); if (!row || target === root) return fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'Empresa fora do escopo administrável.'); next(); }; }
function requireManageableOrganizationAdmin(db, parameter = 'orgId') { return (req, res, next) => { if (!req.session.user) return fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.'); if (req.session.user.role !== 'SUPER_ADMIN' && req.session.user.organizationRole !== 'ADMIN') return fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'Somente o administrador pode gerenciar usuários da empresa.'); return requireManageableOrganization(db, parameter)(req, res, next); }; }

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
    c.id AS customer_id, c.name AS customer_name, c.status AS customer_status
    FROM devices d
    LEFT JOIN terminals t ON t.id = d.terminal_id
    LEFT JOIN licenses l ON l.id = t.license_id
    LEFT JOIN customers c ON c.id = d.customer_id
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
  else if (device.license_status === 'SUSPENDED') { status = 'LICENSE_SUSPENDED'; reason = 'LICENSE_SUSPENDED'; }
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
    d.app_version, d.status AS device_status, d.last_seen_at, d.last_ip_address, p.id AS playlist_id, p.name AS playlist_name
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

// Em produção um segredo conhecido permitiria forjar sessões.
function sessionSecret(options) {
  const secret = options.sessionSecret || process.env.TECHPLAY_SESSION_SECRET || '';
  if (process.env.NODE_ENV === 'production' && (secret.length < 16 || secret === 'local-development-secret-change-me')) {
    throw new Error('Defina TECHPLAY_SESSION_SECRET com um valor aleatório de pelo menos 16 caracteres.');
  }
  return secret || 'techplay-local-only';
}

async function createApp(options = {}) {
  const secret = sessionSecret(options); // falha antes de abrir banco ou criar arquivos
  const databasePath = options.dbPath || process.env.DATABASE_PATH || './data/techplay.db';
  const db = await openDatabase(databasePath);
  const passwordResetMailer = options.passwordResetMailer || createPasswordResetMailer(process.env, options.smtpTransport || null);
  const persistSessions = options.persistSessions ?? (process.env.NODE_ENV === 'production' || databasePath !== ':memory:');
  const sessionStorePath = options.sessionStorePath || path.join(path.dirname(path.resolve(databasePath)), 'techplay-sessions.sqlite');
  const sessionStore = persistSessions ? new SQLiteStore({
    dir: path.dirname(sessionStorePath),
    db: path.basename(sessionStorePath),
    table: 'sessions',
    createDirIfNotExists: true
  }) : null;
  if (options.seed) await seedDatabase(db);
  const tecredes = createTecRedesClient({
    baseUrl: options.tecredesBaseUrl,
    driveOwner: options.tecredesDriveOwner,
    fetchImpl: options.tecredesFetch
  });
  // URLs cadastradas por usuarios (RSS e imagens) nunca podem alcancar a rede interna.
  const externalFetch = options.externalFetch || createSafeFetch();
  const weatherFetch = options.weatherFetch || globalThis.fetch;
  const currencyFetch = options.currencyFetch || globalThis.fetch;
  const currencyRateCache = new Map();
  const radioDirectoryCache = new Map();
  const resolveCname = options.cnameResolver || ((hostname) => dns.resolveCname(hostname));
  const resolveIpv4 = options.ipv4Resolver || ((hostname) => dns.resolve4(hostname));
  const resolveIpv6 = options.ipv6Resolver || ((hostname) => dns.resolve6(hostname));
  const domainHttpsFetch = options.domainHttpsFetch || globalThis.fetch;

  const deviceAuth = createDeviceAuth(db, { mode: options.deviceAuth || process.env.TECPLAY_DEVICE_AUTH });

  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'SAMEORIGIN',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Content-Security-Policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'self'"
    });
    if (process.env.NODE_ENV === 'production') res.set('Strict-Transport-Security', 'max-age=15552000');
    next();
  });
  if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
  app.use(['/api/studio/branding/login-texts', '/api/admin/studio-branding/login-texts'], express.json({ limit: '1500kb' }));
  app.use(express.json({ limit: '100kb' }));
  app.use(session({
    secret,
    ...(sessionStore ? { store: sessionStore } : {}),
    resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 8 * 60 * 60 * 1000 }
  }));
  app.use(bindTabSession);
  // CSRF: alem do SameSite=Lax, escrita com sessao so e aceita da propria origem.
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !origin || !req.session.user) return next();
    let originHost = null;
    try { originHost = new URL(origin).host; } catch (_) { /* "null" e valores invalidos sao recusados */ }
    return originHost === req.get('host') ? next() : fail(res, 403, 'CROSS_ORIGIN_FORBIDDEN', 'Origem da requisição não permitida.');
  });
  app.use('/api/auth/login', rateLimit({ windowMs: 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/auth/register', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/auth/password-reset/request', rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/auth/password-reset/complete', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/auth/password-reset/validate', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/auth/password-reset/branding', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/auth/set-password', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false }));
  const accessLinks = createAccessLinks(db);
  // Codigos de ativacao tem 6 digitos: limita tentativas erradas por usuario.
  const activationLimit = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
    skipSuccessfulRequests: true, keyGenerator: (req) => String(req.session.user.id),
    handler: (req, res) => fail(res, 429, 'ACTIVATION_RATE_LIMITED', 'Muitas tentativas de ativação. Aguarde alguns minutos e tente novamente.')
  });
  let publicIndexHtml = null;
  app.get(['/', '/index.html'], async (req, res, next) => {
    try {
      if (publicIndexHtml === null) publicIndexHtml = await fs.promises.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
      const host = req.get('x-techplay-host') || req.hostname;
      const tenantBranding = await verifiedOrganizationBrandingForHostname(host);
      const title = tenantBranding
        ? brandingSiteTitle(tenantBranding.hostname, tenantBranding.organization.name, tenantBranding.branding.site_title)
        : 'TecPlay';
      const safeTitle = String(title).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
      const html = publicIndexHtml.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
      return res.set('Cache-Control', 'no-store').type('html').send(html);
    } catch (error) { return next(error); }
  });
  app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));
  app.locals.db = db;
  let buildCreationLock = Promise.resolve();
  async function serializeBuildCreation(callback) {
    const previous = buildCreationLock;
    let release;
    buildCreationLock = new Promise(resolve => { release = resolve; });
    await previous;
    try { return await callback(); } finally { release(); }
  }

  app.get('/player-simulator', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'player-simulator.html')));
  app.get('/health', (req, res) => ok(res, { app: 'Tech Play', status: 'ok', database: 'local-sqlite', timestamp: nowIso() }));
  app.get('/api/public/platform-host/resolve', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const hostname = normalizeDomainHostname(req.query?.hostname);
    if (!hostname || !isPlatformManagedSubdomain(hostname) || isReservedPlatformSubdomain(hostname)) {
      return ok(res, { managed: false });
    }
    const organization = await get(db, `SELECT o.id FROM organization_domains od
      JOIN organizations o ON o.id=od.organization_id
      WHERE od.hostname=? AND od.domain_type='SUBDOMAIN' AND od.status='VERIFIED' AND o.status='ACTIVE'`, [hostname]);
    return ok(res, { managed: Boolean(organization) });
  });
  app.get('/api/public/branding', async (req, res) => {
    const tenantBranding = await verifiedOrganizationBrandingForHostname(req.get('x-techplay-host') || req.hostname);
    const branding = tenantBranding ? publicOrganizationBranding(tenantBranding.branding, tenantBranding.brandingOrganization.id) : publicStudioBranding(await get(db, 'SELECT * FROM studio_branding_settings WHERE id=1'));
    if (tenantBranding) branding.site_title = brandingSiteTitle(tenantBranding.hostname, tenantBranding.organization.name, branding.site_title);
    return ok(res, { branding });
  });
  app.get('/api/public/branding/assets/:kind', async (req, res) => {
    const kind = clean(req.params.kind, 20);
    if (!['login', 'studio', 'login-background', 'favicon'].includes(kind)) return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    const tenantBranding = await verifiedOrganizationBrandingForHostname(req.get('x-techplay-host') || req.hostname);
    const branding = tenantBranding?.branding || await get(db, 'SELECT * FROM studio_branding_settings WHERE id=1');
    const resolved = tenantBranding ? organizationBrandingActivePath(branding, kind, tenantBranding.brandingOrganization.id) : kind === 'favicon' ? path.join(PUBLIC_DIR, 'techplay-favicon.png') : studioBrandingActivePath(branding, kind);
    if (!resolved) return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    try {
      const stat = await fs.promises.stat(resolved);
      if (!stat.isFile()) return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate').set('Vary', 'Host');
      return await sendOrganizationBrandingAsset(res, resolved, tenantBranding?.branding, kind, requestedFaviconSize(req));
    } catch (_) { return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.'); }
  });

  async function resolveLoginSession(user) {
    const membership = await get(db, 'SELECT organization_id, role FROM memberships WHERE user_id = ? ORDER BY created_at LIMIT 1', [user.id]);
    const effectiveOrganizationId = membership?.organization_id || user.organization_id || null;
    if (await isSuspendedOrganizationAccess(db, effectiveOrganizationId, user.customer_id)) return null;
    const organization = effectiveOrganizationId ? await get(db, 'SELECT name, type FROM organizations WHERE id=?', [effectiveOrganizationId]) : null;
    return { ...publicUser(user), organizationId: effectiveOrganizationId, organizationRootId: user.role === 'TENANT_ADMIN' && organization?.type === 'CUSTOMER' && membership?.role === 'ADMIN' ? effectiveOrganizationId : null, organizationRootName: user.role === 'TENANT_ADMIN' && organization?.type === 'CUSTOMER' && membership?.role === 'ADMIN' ? organization.name : null, organizationName: organization?.name || null, organizationType: organization?.type || null, organizationRole: membership?.role || null };
  }
  registerGoogleLogin(app, { db, resolveLoginSession, createSelfRegisteredAccount, requestTabId, config: options.googleOAuth, fetchImpl: options.googleOAuthFetch });
  app.post('/api/auth/login', async (req, res) => {
    try {
      const user = await get(db, 'SELECT * FROM users WHERE email = ?', [email(req.body.email)]);
      if (!user || user.status !== 'ACTIVE' || !(await bcrypt.compare(String(req.body.password || ''), user.password_hash))) {
        return fail(res, 401, 'INVALID_CREDENTIALS', 'E-mail ou senha inválidos.');
      }
      const loginSession = await resolveLoginSession(user);
      if (!loginSession) return suspendedOrganizationResponse(res);
      req.session.user = loginSession;
      return ok(res, { user: req.session.user });
    } catch (error) { return fail(res, 500, 'LOGIN_FAILED', 'Não foi possível concluir o login.', { detail: error.message }); }
  });
  const PASSWORD_RESET_TTL_MS = 45 * 60 * 1000;
  const passwordResetTokenHash = (token) => crypto.createHash('sha256').update(String(token || '')).digest('hex');
  async function findPasswordReset(token) {
    const value = String(token || '');
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(value)) return null;
    return get(db, `SELECT t.token_hash,t.user_id,t.expires_at,u.email,u.name,u.organization_id,u.status
      FROM password_reset_tokens t JOIN users u ON u.id=t.user_id
      WHERE t.token_hash=? AND t.used_at IS NULL AND t.expires_at>? AND u.status='ACTIVE'`, [passwordResetTokenHash(value), nowIso()]);
  }
  function passwordResetBaseOrigin() {
    const configured = String(options.passwordResetOrigin || process.env.TECPLAY_PUBLIC_ORIGIN || process.env.TECPLAY_CNAME_TARGET || platformCnameTarget() || '').trim();
    try {
      const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(configured) ? configured : `https://${configured}`);
      if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.origin;
    } catch (_) { /* use the local origin for development */ }
    return `http://localhost:${PORT}`;
  }
  function passwordResetOrigin() { return passwordResetBaseOrigin(); }
  async function passwordResetBrandContext(user, token) {
    const assetUrl = (kind) => `/api/auth/password-reset/branding/asset?kind=${encodeURIComponent(kind)}&token=${encodeURIComponent(token)}`;
    let brandingRow = null;
    let branding = null;
    let logoPath = null;
    let backgroundPath = null;
    let brandName = 'Tec Play';
    let accentColor = '#2B83DB';
    if (user.organization_id) {
      const org = await get(db, "SELECT id,name,status FROM organizations WHERE id=? AND status='ACTIVE'", [user.organization_id]);
      if (org) {
        const resolved = await resolveOrganizationBranding(org.id);
        brandingRow = resolved.branding;
        const brandOrgId = resolved.organization.id;
        branding = publicOrganizationBranding(brandingRow, brandOrgId);
        logoPath = organizationBrandingActivePath(brandingRow, 'login', brandOrgId);
        backgroundPath = organizationBrandingActivePath(brandingRow, 'login-background', brandOrgId);
        brandName = org.name || 'Tec Play';
        accentColor = safeStudioColor(brandingRow?.studio_primary_color, '#2B83DB');
      }
    }
    if (!branding) {
      brandingRow = await get(db, 'SELECT * FROM studio_branding_settings WHERE id=1');
      branding = publicStudioBranding(brandingRow);
      logoPath = studioBrandingActivePath(brandingRow, 'login');
      backgroundPath = studioBrandingActivePath(brandingRow, 'login-background');
      brandName = 'Tec Play';
      accentColor = safeStudioColor(brandingRow?.studio_primary_color, '#2B83DB');
    }
    branding.login_logo_url = logoPath ? assetUrl('login') : '/techplay-favicon.png';
    branding.studio_logo_url = branding.login_logo_url;
    branding.login_background = branding.login_background || {};
    branding.login_background.image_url = backgroundPath ? assetUrl('login-background') : null;
    return { branding, logoPath: logoPath || path.join(PUBLIC_DIR, 'techplay-favicon.png'), brandName, accentColor };
  }
  async function passwordResetAssetPath(reset, kind) {
    if (!['login', 'login-background'].includes(kind)) return null;
    if (reset.organization_id) {
      const resolved = await resolveOrganizationBranding(reset.organization_id);
      const asset = organizationBrandingActivePath(resolved.branding, kind, resolved.organization.id);
      if (asset) return asset;
    } else {
      const branding = await get(db, 'SELECT * FROM studio_branding_settings WHERE id=1');
      const asset = studioBrandingActivePath(branding, kind);
      if (asset) return asset;
    }
    return kind === 'login' ? path.join(PUBLIC_DIR, 'techplay-favicon.png') : null;
  }
  app.post('/api/auth/password-reset/request', async (req, res) => {
    const userEmail = email(req.body?.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(userEmail)) return fail(res, 400, 'INVALID_EMAIL', 'Informe um e-mail válido.');
    if (!passwordResetMailer.configured) return fail(res, 503, 'EMAIL_UNAVAILABLE', 'O envio de e-mails de recuperação não está configurado. Tente novamente mais tarde.');
    try {
      const user = await get(db, 'SELECT id,email,name,organization_id,status FROM users WHERE email=?', [userEmail]);
      if (!user || user.status !== 'ACTIVE') return res.status(202).json({ success: true, message: 'Se o e-mail estiver cadastrado, enviaremos um link de recuperação.' });
      const recent = await get(db, 'SELECT created_at FROM password_reset_tokens WHERE user_id=? ORDER BY created_at DESC LIMIT 1', [user.id]);
      if (recent && Date.now() - Date.parse(recent.created_at) < 60 * 1000) return res.status(202).json({ success: true, message: 'Se o e-mail estiver cadastrado, enviaremos um link de recuperação.' });
      const token = crypto.randomBytes(32).toString('base64url');
      const tokenHash = passwordResetTokenHash(token);
      const createdAt = nowIso();
      const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS).toISOString();
      await withTransaction(db, async () => {
        await run(db, 'DELETE FROM password_reset_tokens WHERE expires_at<=? OR used_at IS NOT NULL', [createdAt]);
        await run(db, 'UPDATE password_reset_tokens SET used_at=? WHERE user_id=? AND used_at IS NULL', [createdAt, user.id]);
        await run(db, 'INSERT INTO password_reset_tokens(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)', [tokenHash, user.id, createdAt, expiresAt]);
      });
      try {
        const brand = await passwordResetBrandContext(user, token);
        const origin = passwordResetOrigin();
        const resetUrl = `${origin}/?reset_password=${encodeURIComponent(token)}`;
        await passwordResetMailer.send({ to: user.email, name: user.name, resetUrl, brandName: brand.brandName, accentColor: brand.accentColor, logoPath: brand.logoPath, expiresMinutes: PASSWORD_RESET_TTL_MS / 60000 });
      } catch (error) {
        await run(db, 'DELETE FROM password_reset_tokens WHERE token_hash=?', [tokenHash]);
        console.warn('[Password reset] SMTP delivery failed:', error.code || 'EMAIL_SEND_FAILED');
        return res.status(202).json({ success: true, message: 'Se o e-mail estiver cadastrado, enviaremos um link de recuperação.' });
      }
      return res.status(202).json({ success: true, message: 'Se o e-mail estiver cadastrado, enviaremos um link de recuperação.' });
    } catch (error) {
      console.error('[Password reset] Request failed:', error.code || 'REQUEST_FAILED');
      return fail(res, 500, 'PASSWORD_RESET_FAILED', 'Não foi possível iniciar a recuperação de senha.');
    }
  });
  app.get('/api/auth/password-reset/validate', async (req, res) => {
    const token = String(req.query?.token || '');
    const reset = await findPasswordReset(token);
    if (!reset) return ok(res, { valid: false });
    const brand = await passwordResetBrandContext(reset, token);
    return ok(res, { valid: true, email: reset.email, branding: brand.branding });
  });
  app.get('/api/auth/password-reset/branding/asset', async (req, res) => {
    const reset = await findPasswordReset(req.query?.token);
    const asset = reset ? await passwordResetAssetPath(reset, clean(req.query?.kind, 30)) : null;
    if (!asset) return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    try {
      const stat = await fs.promises.stat(asset);
      if (!stat.isFile()) return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
      res.set('Cache-Control', 'private, no-store, max-age=0');
      res.type(path.extname(asset).slice(1));
      return res.send(await fs.promises.readFile(asset));
    } catch (_) { return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.'); }
  });
  app.post('/api/auth/password-reset/complete', async (req, res) => {
    const token = String(req.body?.token || '');
    const password = String(req.body?.password || '');
    const passwordConfirm = String(req.body?.passwordConfirm || '');
    const passwordLength = Array.from(password).length;
    if (passwordLength < 8 || Buffer.byteLength(password, 'utf8') > 72) return fail(res, 400, 'INVALID_PASSWORD', 'A senha precisa ter ao menos 8 caracteres e no máximo 72 bytes.');
    if (password !== passwordConfirm) return fail(res, 400, 'PASSWORD_MISMATCH', 'As senhas não coincidem.');
    const reset = await findPasswordReset(token);
    if (!reset) return fail(res, 400, 'PASSWORD_RESET_INVALID', 'Este link de recuperação expirou ou já foi usado. Solicite um novo link.');
    const passwordHash = await bcrypt.hash(password, 10);
    const stamp = nowIso();
    try {
      await withTransaction(db, async () => {
        const current = await get(db, "SELECT id FROM users WHERE id=? AND status='ACTIVE'", [reset.user_id]);
        if (!current) throw Object.assign(new Error('PASSWORD_RESET_INVALID'), { code: 'PASSWORD_RESET_INVALID' });
        const consumed = await run(db, 'UPDATE password_reset_tokens SET used_at=? WHERE token_hash=? AND used_at IS NULL AND expires_at>?', [stamp, reset.token_hash, stamp]);
        if (consumed.changes !== 1) throw Object.assign(new Error('PASSWORD_RESET_INVALID'), { code: 'PASSWORD_RESET_INVALID' });
        await run(db, 'UPDATE users SET password_hash=?,updated_at=? WHERE id=?', [passwordHash, stamp, reset.user_id]);
        await run(db, 'DELETE FROM password_reset_tokens WHERE user_id=?', [reset.user_id]);
      });
      return ok(res, { message: 'Senha redefinida. Entre com a nova senha.' });
    } catch (error) {
      if (error.code === 'PASSWORD_RESET_INVALID') return fail(res, 400, 'PASSWORD_RESET_INVALID', 'Este link de recuperação expirou ou já foi usado. Solicite um novo link.');
      console.error('[Password reset] Completion failed:', error.code || 'RESET_FAILED');
      return fail(res, 500, 'PASSWORD_RESET_FAILED', 'Não foi possível redefinir a senha. Tente novamente.');
    }
  });
  const trialDays = Math.max(0, Number(options.trialDays ?? process.env.TECPLAY_TRIAL_DAYS ?? 14) || 0);
  let registrationLock = Promise.resolve();
  async function createSelfRegisteredAccount({name,companyName,userEmail,password,googleSubject}) {
    const passwordHash = await bcrypt.hash(googleSubject ? crypto.randomBytes(48).toString('base64url') : password, 10);
    const customerId = id();
    const userId = id();
    const organizationId = `customer-${customerId}`;
    const stamp = nowIso();
    const features = ['image', 'video', 'instagram', 'youtube', 'google_drive', 'tiktok', 'rss', 'reports'];
    const permissions = ['content.view', 'content.create', 'content.edit', 'content.delete', 'youtube.view', 'youtube.create', 'youtube.edit', 'youtube.delete', 'instagram.view', 'instagram.create', 'instagram.edit', 'instagram.delete', 'drive.view', 'drive.create', 'drive.edit', 'drive.delete', 'reports.view', 'reports.export', 'users.view', 'users.create', 'users.edit', 'users.delete', 'licenses.view', 'players.view', 'terminals.view', 'playlists.view', 'playlists.manage'];
    const previous = registrationLock;
    let release;
    registrationLock = new Promise(resolve => { release = resolve; });
    await previous;
    try {
      await withTransaction(db, async () => {
        if (await get(db, 'SELECT id FROM users WHERE email=?', [userEmail])) throw Object.assign(new Error('Este e-mail já está cadastrado.'), { statusCode: 409, code: 'EMAIL_IN_USE' });
        if (googleSubject && await get(db, 'SELECT user_id FROM google_login_identities WHERE subject=?', [googleSubject])) throw Object.assign(new Error('Conta Google ja vinculada.'), {statusCode:409,code:'GOOGLE_ALREADY_LINKED'});
        const baseSlug = slugify(companyName);
        let customerSlug = baseSlug;
        let suffix = 1;
        while (await get(db, 'SELECT id FROM customers WHERE slug=?', [customerSlug])) customerSlug = `${baseSlug}-${suffix++}`;

        await run(db, `INSERT INTO customers(id,name,slug,status,created_at,updated_at) VALUES(?,?,?,'ACTIVE',?,?)`, [customerId, companyName, customerSlug, stamp, stamp]);
        await run(db, `INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES(?,?,NULL,'CUSTOMER','ACTIVE',?,?)`, [organizationId, companyName, stamp, stamp]);
        await run(db, `INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES(?,?,?,?,?,?, 'TENANT_ADMIN','ACTIVE',?,?)`, [userId, customerId, organizationId, name, userEmail, passwordHash, stamp, stamp]);
        await run(db, 'INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)', [userId, organizationId, 'ADMIN', stamp]);
        for (const feature of features) await run(db, 'INSERT INTO organization_entitlements(organization_id,feature,enabled) VALUES(?,?,1)', [organizationId, feature]);
        for (const permission of permissions) await run(db, 'INSERT INTO organization_permissions(organization_id,permission,enabled) VALUES(?,?,1)', [organizationId, permission]);
        if (googleSubject) await run(db, 'INSERT INTO google_login_identities(subject,user_id,created_at) VALUES(?,?,?)', [googleSubject,userId,stamp]);
        if (trialDays > 0) {
          // Período de teste: 1 tela; vence sozinha e o player passa a LICENSE_EXPIRED.
          const licenseId = id();
          const trialEnd = new Date(Date.parse(stamp) + trialDays * 24 * 60 * 60 * 1000).toISOString();
          const number = `${customerSlug.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'LIC'}-000001`;
          await run(db, `INSERT INTO licenses (id, customer_id, license_number, status, valid_from, valid_until, license_type, expires_at, created_at, updated_at) VALUES (?, ?, ?, 'AVAILABLE', ?, ?, 'TRIAL', ?, ?, ?)`, [licenseId, customerId, number, stamp, trialEnd, trialEnd, stamp, stamp]);
          await run(db, 'UPDATE licenses SET owner_organization_id = ?, allocated_organization_id = ? WHERE id = ?', [organizationId, organizationId, licenseId]);
          await audit(db, null, customerId, 'LICENSE', licenseId, 'LICENSE_CREATED', null, { licenseNumber: number, origin: 'SELF_REGISTRATION_TRIAL' });
        }
        await audit(db, null, customerId, 'CUSTOMER', customerId, 'CUSTOMER_CREATED', null, { name: companyName, origin: googleSubject ? 'GOOGLE_SELF_REGISTRATION' : 'SELF_REGISTRATION' });
      });

      const user = await get(db, 'SELECT * FROM users WHERE id=?', [userId]);
      return { ...publicUser(user), organizationId, organizationRootId: organizationId, organizationRootName: companyName, organizationName: companyName, organizationType: 'CUSTOMER', organizationRole: 'ADMIN' };
    } finally { release(); }
  }
  app.post('/api/auth/register', async (req, res) => {
    const name = clean(req.body?.name, 120);
    const companyName = clean(req.body?.companyName, 120);
    const userEmail = email(req.body?.email);
    const password = String(req.body?.password || '');
    const passwordConfirm = String(req.body?.passwordConfirm || '');
    const passwordLength = Array.from(password).length;

    if (!name || !companyName) return fail(res, 400, 'REGISTRATION_FIELDS_REQUIRED', 'Informe seu nome e o nome da empresa.');
    if (userEmail.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(userEmail)) return fail(res, 400, 'INVALID_EMAIL', 'Informe um e-mail válido.');
    if (passwordLength < 8 || Buffer.byteLength(password, 'utf8') > 72) return fail(res, 400, 'INVALID_PASSWORD', 'A senha precisa ter de 8 a 72 caracteres.');
    if (password !== passwordConfirm) return fail(res, 400, 'PASSWORD_MISMATCH', 'As senhas não coincidem.');

    try {
      req.session.user = await createSelfRegisteredAccount({name,companyName,userEmail,password});
      return res.status(201).json({ success: true, user: req.session.user });
    } catch (error) {
      if (error.statusCode) return fail(res, error.statusCode, error.code, error.message);
      if (error.code === 'SQLITE_CONSTRAINT' && /users\.email/i.test(error.message || '')) return fail(res, 409, 'EMAIL_IN_USE', 'Este e-mail já está cadastrado.');
      return fail(res, 500, 'REGISTRATION_FAILED', 'Não foi possível concluir o cadastro. Tente novamente.');
    }
  });
  app.post('/api/auth/set-password', async (req, res) => {
    const password = String(req.body?.password || '');
    if (Array.from(password).length < 8 || Buffer.byteLength(password, 'utf8') > 72) return fail(res, 400, 'INVALID_PASSWORD', 'A senha precisa ter de 8 a 72 caracteres.');
    const userId = await accessLinks.consume(String(req.body?.token || ''));
    if (!userId) return fail(res, 400, 'ACCESS_LINK_INVALID', 'Este link não é mais válido. Peça um novo ao administrador.');
    await run(db, 'UPDATE users SET password_hash=?, updated_at=? WHERE id=?', [await bcrypt.hash(password, 10), nowIso(), userId]);
    return ok(res);
  });
  // Administrador de empresa vinculada não pode assumir contas que também pertencem a outra empresa.
  async function sendAccessLink(req, res, orgId, userId) {
    const target = await get(db, `SELECT u.id, u.customer_id, u.organization_id, u.role FROM users u JOIN memberships m ON m.user_id=u.id WHERE u.id=? AND m.organization_id=?`, [userId, orgId]);
    if (!target || target.role !== 'TENANT_ADMIN') return fail(res, 404, 'USER_NOT_FOUND', 'Usuário não encontrado.');
    const actor = req.session.user;
    const platform = actor.role === 'SUPER_ADMIN';
    const accountRoot = actor.organizationRootId === `customer-${target.customer_id}`;
    if (!platform && !accountRoot) {
      const elsewhere = await get(db, 'SELECT 1 AS found FROM memberships WHERE user_id=? AND organization_id<>?', [userId, orgId]);
      if (elsewhere || (target.organization_id && target.organization_id !== orgId)) return fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'Peça este link ao administrador da conta principal.');
    }
    const accessPath = await accessLinks.issue(userId);
    await audit(db, actor.id, target.customer_id, 'MEMBERSHIP', userId, 'ACCESS_LINK_CREATED', null, { organizationId: orgId });
    return ok(res, { accessPath });
  }
  app.post('/api/org/users/:id/access-link', requireOrganizationRole('ADMIN'), async (req, res) => sendAccessLink(req, res, organizationId(req), req.params.id));
  app.post('/api/organizations/:orgId/users/:userId/access-link', requireManageableOrganizationAdmin(db), async (req, res) => sendAccessLink(req, res, req.params.orgId, req.params.userId));
  app.post('/api/auth/logout', (req, res) => clearTabSession(req, () => ok(res)));
  app.patch('/api/auth/profile', async (req, res) => {
    if (!req.session.user?.id) return fail(res, 401, 'AUTH_REQUIRED', 'Sessão expirada.');
    const name = clean(req.body?.name, 120);
    const avatar = req.body?.avatar == null || req.body.avatar === '' ? null : String(req.body.avatar);
    if (!name) return fail(res, 400, 'PROFILE_NAME_REQUIRED', 'Informe o nome do perfil.');
    if (avatar && (!/^data:image\/(png|jpeg|webp);base64,/i.test(avatar) || avatar.length > 8 * 1024 * 1024)) return fail(res, 400, 'PROFILE_AVATAR_INVALID', 'A foto deve ser PNG, JPG ou WEBP e ter até 6 MB.');
    await run(db, 'UPDATE users SET name=?, avatar_data=?, updated_at=? WHERE id=?', [name, avatar, nowIso(), req.session.user.id]);
    const user = await get(db, 'SELECT * FROM users WHERE id=?', [req.session.user.id]);
    req.session.user = { ...req.session.user, ...publicUser(user) };
    return ok(res, { user: req.session.user });
  });
  app.get('/api/auth/me', async (req, res) => {
    if (!req.session.user) return ok(res, { user: null });
    const user = await get(db, 'SELECT * FROM users WHERE id = ?', [req.session.user.id]);
    if (!user || user.status !== 'ACTIVE') return clearTabSession(req, () => ok(res, { user: null }));
    const resolved = await sessionOrganization(db, user, req.session.user);
    const membership = resolved.membership;
    const effectiveOrganizationId = resolved.effectiveOrganizationId;
    if (await isSuspendedOrganizationAccess(db, effectiveOrganizationId, user.customer_id)) return clearTabSession(req, () => suspendedOrganizationResponse(res));
    const organization = resolved.organization;
    const root = resolved.organizationRootId ? await get(db, 'SELECT name FROM organizations WHERE id=?', [resolved.organizationRootId]) : null;
    req.session.user = { ...publicUser(user), organizationId: effectiveOrganizationId, organizationRootId: resolved.organizationRootId, organizationRootName: root?.name || null, organizationName: organization?.name || null, organizationType: organization?.type || null, organizationRole: membership?.role || null };
    return ok(res, { user: req.session.user });
  });
  app.post('/api/org/switch', async (req, res) => {
    if (!req.session.user || req.session.user.role !== 'TENANT_ADMIN' || req.session.user.organizationRole !== 'ADMIN' || !req.session.user.organizationRootId) return fail(res, 403, 'ORGANIZATION_SWITCH_FORBIDDEN', 'Este usuário não pode trocar de empresa.');
    const targetId = clean(req.body.organizationId, 100);
    const target = await get(db, `WITH RECURSIVE tree(id,name,type,status,parent_organization_id) AS (SELECT id,name,type,status,parent_organization_id FROM organizations WHERE id=? UNION ALL SELECT o.id,o.name,o.type,o.status,o.parent_organization_id FROM organizations o JOIN tree t ON o.parent_organization_id=t.id) SELECT * FROM tree WHERE id=?`, [req.session.user.organizationRootId, targetId]);
    if (!target || target.status !== 'ACTIVE') return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada ou indisponível.');
    req.session.user.organizationId = target.id;
    req.session.user.organizationName = target.name;
    req.session.user.organizationType = target.type;
    const resolved = await resolveOrganizationBranding(target.id);
    const domain = await get(db, 'SELECT hostname FROM organization_domains WHERE organization_id=?', [target.id]);
    const branding = adminOrganizationBranding(resolved.branding, target.id);
    const assetUrl = kind => organizationBrandingActivePath(resolved.branding, kind, resolved.organization.id)
      ? `/api/studio/branding/assets/${kind}?v=${encodeURIComponent(resolved.branding.updated_at || '1')}`
      : null;
    branding.login_logo_url = assetUrl('login');
    branding.studio_logo_url = assetUrl('studio');
    branding.favicon_url = assetUrl('favicon');
    branding.login_background = { ...branding.login_background, image_url: assetUrl('login-background') };
    branding.site_title = brandingSiteTitle(domain?.hostname, target.name, resolved.branding.site_title);
    return ok(res, { user: req.session.user, branding });
  });

  app.get('/api/admin/summary', requireRole('SUPER_ADMIN'), async (req, res) => {
    const target = clean(req.query.organizationId, 100) || null;
    if (target) {
      const organization = await get(db, 'SELECT * FROM organizations WHERE id=? AND status=\'ACTIVE\'', [target]);
      if (!organization) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
      const licenseColumn = organization.parent_organization_id ? 'allocated_organization_id' : 'owner_organization_id';
      const summary = await get(db, `SELECT
        (SELECT COUNT(*) FROM licenses WHERE customer_id=? AND ${licenseColumn}=?) AS total_licenses,
        (SELECT COUNT(*) FROM licenses WHERE customer_id=? AND ${licenseColumn}=? AND status='ACTIVE') AS used_licenses,
        (SELECT COUNT(*) FROM licenses WHERE customer_id=? AND ${licenseColumn}=? AND status='AVAILABLE') AS available_licenses,
        (SELECT COUNT(*) FROM terminals WHERE organization_id=? AND status='ACTIVE') AS active_terminals,
        (SELECT COUNT(*) FROM terminals WHERE organization_id=? AND status='SUSPENDED') AS suspended_terminals,
        (SELECT COUNT(*) FROM devices d JOIN terminals t ON t.id=d.terminal_id WHERE t.organization_id=? AND d.status='AUTHORIZED' AND d.last_seen_at IS NOT NULL AND d.last_seen_at > ?) AS online_devices`,
        [organization.customer_id, target, organization.customer_id, target, organization.customer_id, target, target, target, target, new Date(Date.now() - CONNECTION_WINDOW_MS).toISOString()]);
      const storage = await get(db, 'SELECT COALESCE(SUM(size_bytes),0) AS used_bytes FROM media_assets WHERE organization_id=?', [target]);
      return ok(res, { customer: organization, summary: { ...summary, active_customers: 1, suspended_customers: 0, pending_activations: 0, storage_used_bytes: Number(storage?.used_bytes || 0), storage_limit_bytes: 500 * 1024 * 1024 } });
    }
    const row = await get(db, `SELECT
      (SELECT COUNT(*) FROM customers WHERE status = 'ACTIVE') AS active_customers,
      (SELECT COUNT(*) FROM customers WHERE status = 'SUSPENDED') AS suspended_customers,
      (SELECT COUNT(*) FROM licenses) AS total_licenses,
      (SELECT COUNT(*) FROM licenses WHERE status = 'ACTIVE') AS used_licenses,
      (SELECT COUNT(*) FROM licenses WHERE status = 'AVAILABLE') AS available_licenses,
      (SELECT COUNT(*) FROM terminals WHERE status = 'ACTIVE') AS active_terminals,
      (SELECT COUNT(*) FROM terminals WHERE status = 'SUSPENDED') AS suspended_terminals,
      (SELECT COUNT(*) FROM activation_requests WHERE status = 'PENDING' AND expires_at > ?) AS pending_activations,
      (SELECT COUNT(*) FROM devices WHERE status = 'AUTHORIZED' AND last_seen_at IS NOT NULL AND last_seen_at > ?) AS online_devices,
      (SELECT COUNT(*) FROM devices WHERE status = 'AUTHORIZED' AND (last_seen_at IS NULL OR last_seen_at <= ?)) AS offline_devices`, [nowIso(), new Date(Date.now() - CONNECTION_WINDOW_MS).toISOString(), new Date(Date.now() - CONNECTION_WINDOW_MS).toISOString()]);
    const playlistCount = await get(db, 'SELECT COUNT(*) AS count FROM playlists');
    return ok(res, { summary: { ...row, total_playlists: Number(playlistCount?.count || 0), total_terminals: Number(row.active_terminals || 0) + Number(row.suspended_terminals || 0) } });
  });

  function playlistViewer(req, res, next) {
    if (req.session.user?.role === 'SUPER_ADMIN') return next();
    return requireOrganizationRole('ADMIN', 'EDITOR')(req, res, () => requirePermission('playlists.view')(req, res, next));
  }
  function playlistManager(req, res, next) {
    if (req.session.user?.role === 'SUPER_ADMIN') return next();
    return requireOrganizationRole('ADMIN', 'EDITOR')(req, res, () => requirePermission('playlists.manage')(req, res, next));
  }
  async function organizationExists(orgId) { return get(db, 'SELECT * FROM organizations WHERE id=? AND status != \'CANCELLED\'', [orgId]); }
  async function playlistRows(orgId) {
    const params = orgId ? [orgId] : [];
    const where = orgId ? 'WHERE p.organization_id=?' : '';
    const rows = await all(db, `SELECT p.*,o.name AS organization_name,
      (SELECT COUNT(*) FROM playlist_items pi WHERE pi.playlist_id=p.id) AS item_count,
      (SELECT COALESCE(SUM(CASE WHEN COALESCE(pgi.duration_seconds,0)>0 THEN pgi.duration_seconds WHEN pi.duration_seconds > 0 THEN pi.duration_seconds ELSE COALESCE(ma.duration, CASE WHEN ma.media_type='IMAGE' THEN 10 ELSE 0 END) END), 0)
       FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id LEFT JOIN playlist_google_drive_instances pgi ON pgi.id=pi.drive_folder_instance_id AND pgi.playlist_id=pi.playlist_id WHERE pi.playlist_id=p.id) AS duration_seconds,
      (SELECT COUNT(*) FROM terminal_playlist_assignments tpa WHERE tpa.playlist_id=p.id AND tpa.active=1) AS terminal_count
      FROM playlists p JOIN organizations o ON o.id=p.organization_id ${where} ORDER BY p.updated_at DESC, p.name COLLATE NOCASE`, params);
    if (!rows.length) return rows;
    const placeholders = rows.map(() => '?').join(',');
    const previews = await all(db, `SELECT pi.playlist_id,pi.media_asset_id,ma.media_type,ma.original_filename,ma.mime_type,ma.size_bytes,ma.width,ma.height
      FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id
      WHERE pi.playlist_id IN (${placeholders}) ORDER BY pi.playlist_id,pi.sort_order,pi.created_at`, rows.map((row) => row.id));
    const byPlaylist = new Map();
    previews.forEach((item) => {
      if (!byPlaylist.has(item.playlist_id)) byPlaylist.set(item.playlist_id, []);
      const items = byPlaylist.get(item.playlist_id);
      if (items.length < 8) items.push(item);
    });
    rows.forEach((row) => { row.preview_items = byPlaylist.get(row.id) || []; });
    return rows;
  }
  async function playlistDetail(orgId, playlistId) {
    const playlist = await get(db, `SELECT p.*,
      (SELECT COUNT(*) FROM terminal_playlist_assignments tpa WHERE tpa.playlist_id=p.id AND tpa.active=1) AS terminal_count
      FROM playlists p WHERE p.id=? AND p.organization_id=?`, [playlistId, orgId]);
    if (!playlist) return null;
    playlist.items = await all(db, `SELECT pi.*, ma.media_type, ma.original_filename, ma.mime_type, ma.size_bytes, ma.sha256, ma.width, ma.height, ma.duration AS natural_duration,
      ni.id AS news_item_id,
      COALESCE(pgi.schedule_json,pi.schedule_json,ma.schedule_json) AS effective_schedule_json,
      ma.source_type, ma.remote_source_id, ma.remote_file_id
      FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id
      LEFT JOIN news_items ni ON ni.rendered_asset_id=ma.id AND ni.organization_id=ma.organization_id
      LEFT JOIN playlist_google_drive_instances pgi ON pgi.id=pi.drive_folder_instance_id AND pgi.playlist_id=pi.playlist_id
      WHERE pi.playlist_id=? ORDER BY pi.sort_order, pi.created_at`, [playlistId]);
    playlist.items.forEach((item) => {
      const raw = item.effective_schedule_json || item.schedule_json;
      item.schedule = raw ? (parseSchedule(raw) || (() => { try { return JSON.parse(raw); } catch (_) { return null; } })()) : null;
      delete item.schedule_json;
      delete item.effective_schedule_json;
    });
    playlist.zone_fit = parseZoneFit(playlist.zone_fit_json); delete playlist.zone_fit_json;
    playlist.google_drive_sources = await all(db, `SELECT id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,created_at,updated_at
      FROM playlist_google_drive_sources WHERE playlist_id=? AND organization_id=? ORDER BY created_at`, [playlistId, orgId]);
    playlist.google_drive_instances = await all(db, `SELECT id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,sort_order,duration_seconds,schedule_json,created_at,updated_at
      FROM playlist_google_drive_instances WHERE playlist_id=? AND organization_id=? ORDER BY sort_order,created_at`, [playlistId, orgId]);
    playlist.google_drive_instances.forEach((entry) => { try { entry.schedule = entry.schedule_json ? JSON.parse(entry.schedule_json) : null; } catch (_) { entry.schedule = null; } });
    playlist.module_resources = await all(db, `SELECT pmr.id, pmr.playlist_id, pmr.resource_id, pmr.sort_order, pmr.duration_seconds,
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
        try { await refreshWeatherResource(resource); } catch (error) { resource.weather_error = error.message; }
        try { resource.config = JSON.parse(resource.config_json || '{}'); } catch (_) { resource.config = {}; }
      }
    }
    playlist.frame = playlist.module_resources.find((resource) => resource.module_key === 'frame' && resource.status === 'ACTIVE') || null;
    return playlist;
  }
  async function validateContentSchedule(req, res, orgId) {
    const body = req.body || {};
    const days = [...new Set(Array.isArray(body.days) ? body.days.map((day) => clean(day, 3).toLowerCase()) : [])];
    const allowedDays = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
    const rawDaySchedules = body.daySchedules && typeof body.daySchedules === 'object' && !Array.isArray(body.daySchedules) ? body.daySchedules : {};
    const daySchedules = {};
    const startDate = clean(body.startDate, 10) || null, endDate = clean(body.endDate, 10) || null;
    const startTime = clean(body.startTime, 5) || null, endTime = clean(body.endTime, 5) || null;
    const terminalIds = [...new Set(Array.isArray(body.terminalIds) ? body.terminalIds.map((idValue) => clean(idValue, 100)).filter(Boolean) : [])];
    const optionalLimit = (value) => value === null || value === undefined || String(value).trim() === '' ? null : Number(value);
    const maxPerHour = optionalLimit(body.maxPerHour), maxPerDay = optionalLimit(body.maxPerDay), maxPerMonth = optionalLimit(body.maxPerMonth);
    const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
    const validTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
    if (days.some((day) => !allowedDays.has(day))) { fail(res, 400, 'PLAYLIST_SCHEDULE_DAYS_INVALID', 'Selecione dias válidos da semana.'); return null; }
    for (const [day, value] of Object.entries(rawDaySchedules)) {
      if (!allowedDays.has(day) || !value || typeof value !== 'object') { fail(res, 400, 'PLAYLIST_SCHEDULE_DAY_HOURS_INVALID', 'Configure faixas de horário para dias válidos.'); return null; }
      const windows = Array.isArray(value) ? value : [value];
      const normalized = windows.map((window) => {
        if (!window || typeof window !== 'object' || Array.isArray(window)) return null;
        const dayStartTime = clean(window.startTime, 5) || null, dayEndTime = clean(window.endTime, 5) || null;
        if ((!dayStartTime && !dayEndTime) || (dayStartTime && !validTime(dayStartTime)) || (dayEndTime && !validTime(dayEndTime)) || (dayStartTime && dayEndTime && dayStartTime >= dayEndTime)) return null;
        return { startTime: dayStartTime, endTime: dayEndTime };
      });
      if (!normalized.length || normalized.some((window) => !window)) { fail(res, 400, 'PLAYLIST_SCHEDULE_DAY_HOURS_INVALID', 'Informe faixas válidas; o horário final deve ser posterior ao início.'); return null; }
      normalized.sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
      if (normalized.length > 1 && normalized.some((window) => !window.startTime || !window.endTime)) { fail(res, 400, 'PLAYLIST_SCHEDULE_DAY_HOURS_INVALID', 'Preencha início e fim em todas as faixas quando houver mais de uma.'); return null; }
      if (normalized.some((window, index) => index > 0 && normalized[index - 1].endTime && window.startTime && normalized[index - 1].endTime > window.startTime)) { fail(res, 400, 'PLAYLIST_SCHEDULE_DAY_HOURS_INVALID', 'As faixas de horário não podem se sobrepor.'); return null; }
      daySchedules[day] = normalized;
    }
    if ((startDate && !validDate(startDate)) || (endDate && !validDate(endDate)) || (startDate && endDate && endDate < startDate)) { fail(res, 400, 'PLAYLIST_SCHEDULE_DATES_INVALID', 'Informe datas válidas; o término deve ser igual ou posterior ao início.'); return null; }
    if ((startTime && !validTime(startTime)) || (endTime && !validTime(endTime)) || (startTime && endTime && startTime >= endTime)) { fail(res, 400, 'PLAYLIST_SCHEDULE_TIMES_INVALID', 'Informe horários válidos; quando os dois forem preenchidos, o término deve ser posterior ao início.'); return null; }
    if (![ [maxPerHour, 60], [maxPerDay, 1000], [maxPerMonth, 30000] ].every(([value, maximum]) => value === null || (Number.isInteger(value) && value >= 1 && value <= maximum))) { fail(res, 400, 'PLAYLIST_SCHEDULE_LIMITS_INVALID', 'Deixe o limite vazio ou informe uma quantidade válida.'); return null; }
    if (terminalIds.length) {
      const terminals = await all(db, `SELECT id FROM terminals WHERE organization_id=? AND status='ACTIVE' AND id IN (${terminalIds.map(() => '?').join(',')})`, [orgId, ...terminalIds]);
      if (terminals.length !== terminalIds.length) { fail(res, 400, 'PLAYLIST_SCHEDULE_TERMINALS_INVALID', 'Uma ou mais telas não estão ativas nesta empresa. Atualize a lista e tente novamente.'); return null; }
    }
    if (!days.length && !Object.keys(daySchedules).length && !startDate && !endDate && !startTime && !endTime && !terminalIds.length && maxPerHour === null && maxPerDay === null && maxPerMonth === null) { fail(res, 400, 'PLAYLIST_SCHEDULE_RULE_REQUIRED', 'Defina ao menos uma regra, como dia, data ou horário.'); return null; }
    return { enabled: true, days, daySchedules, startDate, endDate, startTime, endTime, terminalIds, maxPerHour, maxPerDay, maxPerMonth };
  }
  async function savePlaylistEntrySchedule(req, res, orgId, playlistId, entryType, itemId) {
    const playlist = await get(db, 'SELECT id FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
    if (!playlist) return fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    const target = entryType === 'item'
      ? await get(db, 'SELECT id,media_asset_id FROM playlist_items WHERE id=? AND playlist_id=?', [itemId, playlistId])
      : entryType === 'folder'
        ? await get(db, 'SELECT id FROM playlist_google_drive_instances WHERE id=? AND playlist_id=? AND organization_id=?', [itemId, playlistId, orgId])
        : entryType === 'module'
          ? await get(db, 'SELECT id FROM playlist_techplay_module_resources WHERE id=? AND playlist_id=? AND organization_id=?', [itemId, playlistId, orgId])
          : null;
    const table = entryType === 'item' ? 'playlist_items' : entryType === 'folder' ? 'playlist_google_drive_instances' : 'playlist_techplay_module_resources';
    const scopedWhere = entryType === 'item' ? 'id=? AND playlist_id=?' : 'id=? AND playlist_id=? AND organization_id=?';
    const scopedParams = entryType === 'item' ? [itemId, playlistId] : [itemId, playlistId, orgId];
    const entityLabel = entryType === 'folder' ? 'Agrupamento' : entryType === 'module' ? 'Conteúdo' : 'Item';
    if (!['item', 'folder', 'module'].includes(entryType)) return fail(res, 400, 'PLAYLIST_ENTRY_TYPE_INVALID', 'Tipo de conteúdo inválido.');
    if (!target) return fail(res, 404, 'PLAYLIST_ITEM_NOT_FOUND', `${entityLabel} não encontrado nesta playlist.`);
    if (req.method === 'DELETE') {
      if (entryType === 'item') {
        await run(db, 'UPDATE media_assets SET schedule_json=NULL,updated_at=? WHERE id=? AND organization_id=?', [nowIso(), target.media_asset_id, orgId]);
        await run(db, 'UPDATE playlist_items SET schedule_json=NULL,updated_at=? WHERE media_asset_id=?', [nowIso(), target.media_asset_id]);
      } else await run(db, `UPDATE ${table} SET schedule_json=NULL,updated_at=? WHERE ${scopedWhere}`, [nowIso(), ...scopedParams]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST_ITEM', itemId, 'PLAYLIST_ITEM_SCHEDULE_DELETED', null, { organizationId: orgId, playlistId, entryType });
      return ok(res, { deleted: true });
    }
    const schedule = await validateContentSchedule(req, res, orgId);
    if (!schedule) return undefined;
    if (entryType === 'item') {
      await run(db, 'UPDATE media_assets SET schedule_json=?,updated_at=? WHERE id=? AND organization_id=?', [JSON.stringify(schedule), nowIso(), target.media_asset_id, orgId]);
      await run(db, 'UPDATE playlist_items SET schedule_json=NULL,updated_at=? WHERE media_asset_id=?', [nowIso(), target.media_asset_id]);
    } else await run(db, `UPDATE ${table} SET schedule_json=?,updated_at=? WHERE ${scopedWhere}`, [JSON.stringify(schedule), nowIso(), ...scopedParams]);
    await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST_ITEM', itemId, 'PLAYLIST_ITEM_SCHEDULE_UPDATED', null, { organizationId: orgId, playlistId, entryType, schedule });
    return ok(res, { schedule });
  }
  async function savePlaylistItemSchedule(req, res, orgId, playlistId, itemId) { return savePlaylistEntrySchedule(req, res, orgId, playlistId, 'item', itemId); }
  async function saveMediaAssetSchedule(req, res, orgId, assetId) {
    const asset = await get(db, 'SELECT id FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]);
    if (!asset) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada nesta empresa.');
    if (req.method === 'DELETE') {
      await run(db, 'UPDATE media_assets SET schedule_json=NULL,updated_at=? WHERE id=? AND organization_id=?', [nowIso(), assetId, orgId]);
      await run(db, 'UPDATE playlist_items SET schedule_json=NULL,updated_at=? WHERE media_asset_id=?', [nowIso(), assetId]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_SCHEDULE_DELETED', null, { organizationId: orgId });
      return ok(res, { deleted: true });
    }
    const schedule = await validateContentSchedule(req, res, orgId);
    if (!schedule) return undefined;
    await run(db, 'UPDATE media_assets SET schedule_json=?,updated_at=? WHERE id=? AND organization_id=?', [JSON.stringify(schedule), nowIso(), assetId, orgId]);
    await run(db, 'UPDATE playlist_items SET schedule_json=NULL,updated_at=? WHERE media_asset_id=?', [nowIso(), assetId]);
    await audit(db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_SCHEDULE_UPDATED', null, { organizationId: orgId, schedule });
    return ok(res, { schedule, asset: mediaPublic(await get(db, 'SELECT * FROM media_assets WHERE id=?', [assetId])) });
  }
  async function playlistGroupingRows(orgId) {
    const groups = await all(db, `SELECT g.*, COUNT(gi.media_asset_id) AS asset_count
      FROM playlist_groupings g LEFT JOIN playlist_grouping_items gi ON gi.grouping_id=g.id
      WHERE g.organization_id=? GROUP BY g.id ORDER BY g.name COLLATE NOCASE`, [orgId]);
    for (const group of groups) group.items = await all(db, `SELECT gi.media_asset_id,gi.sort_order,gi.duration_seconds,ma.media_type,ma.original_filename,ma.mime_type,ma.size_bytes,ma.width,ma.height,ma.duration AS natural_duration
      FROM playlist_grouping_items gi JOIN media_assets ma ON ma.id=gi.media_asset_id WHERE gi.grouping_id=? ORDER BY gi.sort_order`, [group.id]);
    return groups;
  }
  async function syncPlaylistGroupingInstances(orgId, groupingId, groupName, defaultDurationSeconds, items) {
    const sourceId = `LOCAL_GROUPING:${groupingId}`;
    const instances = await all(db, 'SELECT * FROM playlist_google_drive_instances WHERE organization_id=? AND source_id=?', [orgId, sourceId]);
    for (const instance of instances) {
      const stamp = nowIso();
      await withTransaction(db, async () => {
        await run(db, 'UPDATE playlist_google_drive_instances SET source_name=?,updated_at=? WHERE id=?', [groupName, stamp, instance.id]);
        await run(db, 'UPDATE playlist_google_drive_sources SET source_name=?,updated_at=? WHERE playlist_id=? AND organization_id=? AND source_id=?', [groupName, stamp, instance.playlist_id, orgId, sourceId]);
        await run(db, 'DELETE FROM playlist_items WHERE playlist_id=? AND drive_folder_instance_id=?', [instance.playlist_id, instance.id]);
        let offset = 0;
        for (const item of items) {
          const duration = Number(instance.duration_seconds || defaultDurationSeconds || item.duration_seconds || (item.media_type === 'IMAGE' ? 10 : -1));
          await run(db, `INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`, [id(), instance.playlist_id, item.media_asset_id, instance.id, Number(instance.sort_order || 0) * 1000 + offset++, duration, 0, 'main', stamp, stamp]);
        }
        await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, instance.playlist_id, orgId]);
      });
    }
  }
  async function savePlaylistGrouping(req, res, orgId, groupingId = '') {
    const name = clean(req.body.name, 140);
    if (!name) return fail(res, 400, 'INVALID_PLAYLIST_GROUPING', 'Informe o nome do agrupamento.');
    const defaultDurationSeconds = Math.max(0, Math.min(86400, Number(req.body.defaultDurationSeconds ?? req.body.default_duration_seconds) || 0));
    const requestedItems = Array.isArray(req.body.items) ? req.body.items : [];
    const assetIds = requestedItems.map((item) => clean(typeof item === 'string' ? item : item.mediaAssetId || item.media_asset_id, 100)).filter(Boolean);
    if (new Set(assetIds).size !== assetIds.length) return fail(res, 400, 'DUPLICATE_GROUPING_ASSET', 'Um arquivo não pode aparecer duas vezes no mesmo agrupamento.');
    const assets = assetIds.length ? await all(db, `SELECT id,media_type,duration FROM media_assets WHERE organization_id=? AND id IN (${assetIds.map(() => '?').join(',')})`, [orgId, ...assetIds]) : [];
    if (assets.length !== assetIds.length) return fail(res, 403, 'MEDIA_SCOPE_FORBIDDEN', 'Um arquivo selecionado pertence a outra empresa ou não está mais disponível.');
    if (assets.some((asset) => !['IMAGE', 'VIDEO'].includes(asset.media_type))) return fail(res, 400, 'MEDIA_TYPE_NOT_PLAYABLE', 'Agrupamentos aceitam imagens e vídeos reproduzíveis.');
    const assetById = new Map(assets.map((asset) => [asset.id, asset]));
    const items = assetIds.map((assetId, index) => {
      const requested = requestedItems[index];
      const duration = typeof requested === 'object' ? Number(requested.durationSeconds ?? requested.duration_seconds) || 0 : 0;
      return { media_asset_id: assetId, media_type: assetById.get(assetId).media_type, duration_seconds: duration };
    });
    const stamp = nowIso();
    const idValue = groupingId || id();
    const existing = groupingId ? await get(db, 'SELECT * FROM playlist_groupings WHERE id=? AND organization_id=?', [groupingId, orgId]) : null;
    if (groupingId && !existing) return fail(res, 404, 'PLAYLIST_GROUPING_NOT_FOUND', 'Agrupamento não encontrado.');
    try {
      await withTransaction(db, async () => {
        if (existing) await run(db, 'UPDATE playlist_groupings SET name=?,default_duration_seconds=?,updated_at=? WHERE id=? AND organization_id=?', [name, defaultDurationSeconds, stamp, idValue, orgId]);
        else await run(db, 'INSERT INTO playlist_groupings(id,organization_id,name,default_duration_seconds,created_at,updated_at) VALUES(?,?,?,?,?,?)', [idValue, orgId, name, defaultDurationSeconds, stamp, stamp]);
        await run(db, 'DELETE FROM playlist_grouping_items WHERE grouping_id=?', [idValue]);
        for (const [index, item] of items.entries()) await run(db, 'INSERT INTO playlist_grouping_items(grouping_id,media_asset_id,sort_order,duration_seconds) VALUES(?,?,?,?)', [idValue, item.media_asset_id, index, item.duration_seconds]);
      });
    } catch (error) { if (String(error.message || '').includes('UNIQUE')) return fail(res, 409, 'PLAYLIST_GROUPING_EXISTS', 'Já existe um agrupamento com esse nome.'); throw error; }
    await syncPlaylistGroupingInstances(orgId, idValue, name, defaultDurationSeconds, items);
    await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST_GROUPING', idValue, existing ? 'PLAYLIST_GROUPING_UPDATED' : 'PLAYLIST_GROUPING_CREATED', existing?.name || null, { organizationId: orgId, name, assetCount: items.length });
    return ok(res, { grouping: { id: idValue, organization_id: orgId, name, default_duration_seconds: defaultDurationSeconds, asset_count: items.length, created_at: existing?.created_at || stamp, updated_at: stamp } });
  }
  async function duplicatePlaylistGrouping(req, res, orgId, groupingId) {
    const grouping = await get(db, 'SELECT * FROM playlist_groupings WHERE id=? AND organization_id=?', [groupingId, orgId]);
    if (!grouping) return fail(res, 404, 'PLAYLIST_GROUPING_NOT_FOUND', 'Agrupamento não encontrado.');
    let copyName = clean(req.body.name, 140) || `${grouping.name} (cópia)`;
    if (!req.body.name) {
      let suffix = 2;
      while (await get(db, 'SELECT id FROM playlist_groupings WHERE organization_id=? AND name=? COLLATE NOCASE', [orgId, copyName])) copyName = `${grouping.name} (cópia ${suffix++})`;
    }
    const copyId = id(), stamp = nowIso();
    try {
      await withTransaction(db, async () => {
        await run(db, 'INSERT INTO playlist_groupings(id,organization_id,name,default_duration_seconds,created_at,updated_at) VALUES(?,?,?,?,?,?)', [copyId, orgId, copyName, grouping.default_duration_seconds, stamp, stamp]);
        await run(db, 'INSERT INTO playlist_grouping_items(grouping_id,media_asset_id,sort_order,duration_seconds) SELECT ?,media_asset_id,sort_order,duration_seconds FROM playlist_grouping_items WHERE grouping_id=?', [copyId, groupingId]);
      });
    } catch (error) { if (String(error.message || '').includes('UNIQUE')) return fail(res, 409, 'PLAYLIST_GROUPING_EXISTS', 'Já existe um agrupamento com esse nome.'); throw error; }
    await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST_GROUPING', copyId, 'PLAYLIST_GROUPING_DUPLICATED', null, { organizationId: orgId, sourceGroupingId: groupingId, name: copyName });
    return ok(res, { grouping: { id: copyId, organization_id: orgId, name: copyName, default_duration_seconds: grouping.default_duration_seconds, asset_count: Number((await get(db, 'SELECT COUNT(*) AS count FROM playlist_grouping_items WHERE grouping_id=?', [copyId]))?.count || 0), created_at: stamp, updated_at: stamp } });
  }
  async function deletePlaylistGrouping(req, res, orgId, groupingId) {
    const grouping = await get(db, 'SELECT * FROM playlist_groupings WHERE id=? AND organization_id=?', [groupingId, orgId]);
    if (!grouping) return fail(res, 404, 'PLAYLIST_GROUPING_NOT_FOUND', 'Agrupamento não encontrado.');
    const sourceId = `LOCAL_GROUPING:${groupingId}`;
    const instances = await all(db, 'SELECT id,playlist_id FROM playlist_google_drive_instances WHERE organization_id=? AND source_id=?', [orgId, sourceId]);
    const stamp = nowIso();
    await withTransaction(db, async () => {
      for (const instance of instances) {
        await run(db, 'DELETE FROM playlist_items WHERE playlist_id=? AND drive_folder_instance_id=?', [instance.playlist_id, instance.id]);
        await run(db, 'DELETE FROM playlist_google_drive_instances WHERE id=?', [instance.id]);
        await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, instance.playlist_id, orgId]);
      }
      await run(db, 'DELETE FROM playlist_google_drive_sources WHERE organization_id=? AND source_id=?', [orgId, sourceId]);
      await run(db, 'DELETE FROM playlist_groupings WHERE id=? AND organization_id=?', [groupingId, orgId]);
    });
    await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST_GROUPING', groupingId, 'PLAYLIST_GROUPING_DELETED', grouping.name, { organizationId: orgId, detachedPlaylistCount: instances.length });
    return ok(res, { deleted: true, detachedPlaylistCount: instances.length });
  }
  async function attachPlaylistGrouping(req, res, orgId, playlistId) {
    const groupingId = clean(req.body.groupingId || req.body.grouping_id, 100);
    const playlist = await get(db, 'SELECT id FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
    const grouping = await get(db, 'SELECT * FROM playlist_groupings WHERE id=? AND organization_id=?', [groupingId, orgId]);
    if (!playlist) return fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    if (!grouping) return fail(res, 404, 'PLAYLIST_GROUPING_NOT_FOUND', 'Agrupamento não encontrado.');
    const items = await all(db, `SELECT gi.media_asset_id,gi.duration_seconds,ma.media_type,ma.duration
      FROM playlist_grouping_items gi JOIN media_assets ma ON ma.id=gi.media_asset_id
      WHERE gi.grouping_id=? ORDER BY gi.sort_order,ma.created_at`, [groupingId]);
    if (!items.length) return fail(res, 400, 'EMPTY_PLAYLIST_GROUPING', 'Adicione imagens ou vídeos ao agrupamento antes de colocá-lo na playlist.');
    const zoneId = await playlistTargetZoneId(orgId, playlistId, req.body.zoneId || req.body.zone_id);
    const sourceId = `LOCAL_GROUPING:${groupingId}`, instanceId = id(), stamp = nowIso();
    const sortOrder = Number((await get(db, 'SELECT COALESCE(MAX(sort_order),-1000) AS value FROM playlist_items WHERE playlist_id=?', [playlistId]))?.value ?? -1000) + 1000;
    const defaultDuration = Number(grouping.default_duration_seconds || 0);
    await withTransaction(db, async () => {
      await run(db, 'INSERT OR IGNORE INTO playlist_google_drive_sources(id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', [id(), playlistId, orgId, sourceId, grouping.name, 'ALL', 0, 0, stamp, stamp]);
      await run(db, 'INSERT INTO playlist_google_drive_instances(id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,sort_order,duration_seconds,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', [instanceId, playlistId, orgId, sourceId, grouping.name, 'ALL', 0, 0, Math.floor(sortOrder / 1000), defaultDuration, stamp, stamp]);
      for (const [index, item] of items.entries()) {
        const duration = defaultDuration || Number(item.duration_seconds || (item.media_type === 'IMAGE' ? 10 : -1));
        await run(db, 'INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', [id(), playlistId, item.media_asset_id, instanceId, sortOrder + index, duration, 0, zoneId, stamp, stamp]);
      }
      await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
    });
    await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_GROUPING_ATTACHED', null, { organizationId: orgId, groupingId, instanceId, itemCount: items.length });
    return ok(res, { instanceId, playlistId, groupingId });
  }
  async function playlistTargetZoneId(orgId, playlistId, requestedZoneId = '') {
    const frame = await get(db, `SELECT r.config_json FROM playlist_techplay_module_resources pmr JOIN techplay_module_resources r ON r.id=pmr.resource_id WHERE pmr.playlist_id=? AND pmr.organization_id=? AND r.module_key='frame' AND r.status='ACTIVE' LIMIT 1`, [playlistId, orgId]);
    let zones = [];
    if (frame) { try { zones = JSON.parse(frame.config_json || '{}').zones || []; } catch (_) {} }
    const playable = Array.isArray(zones) ? zones.filter((zone) => zone?.id && String(zone.id).toLowerCase() !== 'footer') : [];
    const requested = clean(requestedZoneId, 100);
    if (!playable.length) return 'main';
    return playable.some((zone) => zone.id === requested) ? requested : playable[0].id;
  }
  async function mediaRows(orgId, folderId = null, includeFolders = false) {
    const params = [];
    const clauses = [];
    if (orgId) { clauses.push('ma.organization_id=?'); params.push(orgId); }
    if (folderId) { clauses.push('ma.folder_id=?'); params.push(folderId); }
    else if (!includeFolders) clauses.push('ma.folder_id IS NULL');
    clauses.push(`NOT EXISTS (SELECT 1 FROM news_items generated_news WHERE generated_news.rendered_asset_id=ma.id)`);
    const assets = await all(db, `SELECT ma.*, mf.name AS folder_name, o.name AS organization_name,
      (SELECT COUNT(*) FROM playlist_items pi WHERE pi.media_asset_id=ma.id) AS playlist_references
      FROM media_assets ma JOIN organizations o ON o.id=ma.organization_id LEFT JOIN media_folders mf ON mf.id=ma.folder_id
      ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''} ORDER BY ma.created_at DESC, ma.id DESC`, params);
    // Metadata de vídeos antigos não bloqueia mais a abertura da biblioteca.
    // O preenchimento é concluído em segundo plano depois que a grade aparece.
    assets.filter((asset) => asset.media_type === 'VIDEO' && !(asset.width && asset.height)).forEach((asset) => {
      if (videoMetadataPending.has(asset.id)) return;
      videoMetadataPending.add(asset.id);
      void (async () => {
        const file = mediaStoragePath(asset.storage_key);
        if (!file || !fs.existsSync(file)) return;
        const metadata = await readVideoMetadata(file);
        if (!metadata.width || !metadata.height) return;
        await run(db, 'UPDATE media_assets SET width=?,height=?,duration=?,updated_at=? WHERE id=?', [metadata.width, metadata.height, metadata.duration || null, nowIso(), asset.id]);
      })().catch(() => {}).finally(() => videoMetadataPending.delete(asset.id));
    });
    return assets;
  }
  async function mediaAssetsByIds(orgId, assetIds) {
    const ids = [...new Set((assetIds || []).map((value) => clean(value, 100)).filter(Boolean))];
    if (!ids.length) return [];
    const placeholders = ids.map(() => '?').join(',');
    return all(db, `SELECT ma.*, mf.name AS folder_name, o.name AS organization_name,
      (SELECT COUNT(*) FROM playlist_items pi WHERE pi.media_asset_id=ma.id) AS playlist_references
      FROM media_assets ma JOIN organizations o ON o.id=ma.organization_id LEFT JOIN media_folders mf ON mf.id=ma.folder_id
      WHERE ma.organization_id=? AND ma.id IN (${placeholders})`, [orgId, ...ids]);
  }
  function driveFileMediaType(file) {
    return mediaTypeForMime(String(file?.mimeType || file?.mime_type || '').toLowerCase());
  }
  function driveFileVersion(file) {
    return file?.modifiedTime || file?.modified_time || file?.md5Checksum || file?.md5_checksum || file?.size || file?.size_bytes || '';
  }
  function driveFilePublic(source, file, prefix = '/api/org/google-drive/media') {
    const mimeType = String(file?.mimeType || file?.mime_type || '').toLowerCase();
    const mediaType = driveFileMediaType(file);
    if (!source?.id || !file?.fileId || !mediaType || !['image/png', 'image/jpeg', 'image/webp', 'video/mp4'].includes(mimeType)) return null;
    const fileBaseUrl = `${prefix}/${encodeURIComponent(source.id)}/${encodeURIComponent(file.fileId)}`;
    const version = driveFileVersion(file);
    const versionQuery = version ? `?v=${encodeURIComponent(String(version))}` : '';
    const fileUrl = `${fileBaseUrl}${versionQuery}`;
    const addedAt = file.createdTime || file.created_time || null;
    const verifiedAt = file.syncedAt || file.synced_at || source?.lastSyncAt || source?.last_sync_at || null;
    return {
      id: String(file.fileId),
      source_id: String(source.id),
      original_filename: clean(file.name || file.fileId, 240),
      media_type: mediaType,
      mime_type: mimeType,
      size_bytes: Number.isFinite(Number(file.size)) ? Number(file.size) : 0,
      width: Number.isFinite(Number(file.width)) ? Number(file.width) : null,
      height: Number.isFinite(Number(file.height)) ? Number(file.height) : null,
      duration: Number.isFinite(Number(file.duration)) ? Number(file.duration) : null,
      created_at: addedAt,
      added_at: addedAt,
      updated_at: file.modifiedTime || file.modified_time || file.syncedAt || null,
      verified_at: verifiedAt,
      url: fileUrl,
      thumbnail_url: mediaType === 'IMAGE' ? `${fileBaseUrl}/thumbnail?width=320${version ? `&v=${encodeURIComponent(String(version))}` : ''}` : null
    };
  }
  function driveSourcePublic(source, prefix = '/api/org/google-drive/media', options = {}) {
    const folderId = clean(source.folderId || source.folder_id, 240);
    const folderUrl = clean(source.folderUrl || source.folder_url, 600)
      || (folderId ? `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}` : null);
    return {
      id: String(source.id),
      name: clean(source.name || 'Pasta pública', 140),
      access_mode: source.accessMode || 'public',
      folder_url: folderUrl,
      public_url: source.publicToken ? tecredes.publicFeedUrl(source.publicToken) : null,
      file_count: Number(source.fileCount || source.files?.length || 0),
      order_mode: source.orderMode === 'random' ? 'random' : 'sequential',
      status: clean(source.status || 'idle', 40),
      snapshot_at: source.snapshotAt || null,
      last_sync_at: source.lastSyncAt || null,
      last_sync_error: clean(source.lastSyncError || '', 300) || null,
      last_sync_stats: source.lastSyncStats || null,
      playlist_attached: Boolean(options.playlistAttached),
      playlist_playback_mode: options.playlistPlaybackMode ? normalizeDrivePlaylistPlaybackMode(options.playlistPlaybackMode) : null,
      files: (source.files || []).map((file) => driveFilePublic(source, file, prefix)).filter(Boolean)
    };
  }
  async function drivePlaylistModes(orgId, playlistId) {
    if (!playlistId) return new Map();
    const playlist = await get(db, 'SELECT id FROM playlists WHERE id=? AND organization_id=? AND status=\'ACTIVE\'', [playlistId, orgId]);
    if (!playlist) return new Map();
    const rows = await all(db, 'SELECT source_id,playback_mode FROM playlist_google_drive_sources WHERE playlist_id=? AND organization_id=?', [playlistId, orgId]);
    return new Map(rows.map((row) => [String(row.source_id), normalizeDrivePlaylistPlaybackMode(row.playback_mode)]));
  }
  async function loadTecRedesDriveSources() {
    const data = await tecredes.listPublicSources();
    return Array.isArray(data.sources) ? data.sources : [];
  }
  async function findTecRedesDriveFile(sourceId, fileId) {
    const sources = await loadTecRedesDriveSources();
    const source = sources.find((entry) => String(entry.id) === String(sourceId));
    const file = source?.files?.find((entry) => String(entry.fileId) === String(fileId));
    if (!source || !file) throw Object.assign(new Error('Arquivo do Google Drive não encontrado no servidor do Tec Redes.'), { statusCode: 404, code: 'GOOGLE_DRIVE_FILE_NOT_FOUND' });
    const publicFile = driveFilePublic(source, file);
    if (!publicFile) throw Object.assign(new Error('O arquivo do Google Drive não é um formato compatível.'), { statusCode: 400, code: 'GOOGLE_DRIVE_FILE_UNSUPPORTED' });
    return { source, file, publicFile };
  }
  async function importTecRedesDriveFile(orgId, source, file, actorUserId = null, customerId = null) {
    const publicFile = driveFilePublic(source, file);
    if (!publicFile) throw Object.assign(new Error('O arquivo do Google Drive não é um formato compatível.'), { statusCode: 400, code: 'GOOGLE_DRIVE_FILE_UNSUPPORTED' });
    const remoteSourceId = String(source.id), remoteFileId = String(file.fileId);
    const digest = crypto.createHash('sha256').update(`${remoteSourceId}:${remoteFileId}:${publicFile.updated_at || ''}:${publicFile.size_bytes}`).digest('hex');
    const current = await get(db, 'SELECT * FROM media_assets WHERE organization_id=? AND source_type=? AND remote_source_id=? AND remote_file_id=?', [orgId, 'GOOGLE_DRIVE', remoteSourceId, remoteFileId]);
    const stamp = nowIso();
    if (current) {
      await run(db, `UPDATE media_assets SET original_filename=?,mime_type=?,size_bytes=?,sha256=?,width=?,height=?,duration=?,remote_public_token=?,updated_at=? WHERE id=? AND organization_id=?`, [publicFile.original_filename, publicFile.mime_type, publicFile.size_bytes, digest, publicFile.width, publicFile.height, publicFile.duration, source.publicToken, stamp, current.id, orgId]);
      return get(db, 'SELECT * FROM media_assets WHERE id=?', [current.id]);
    }
    const assetId = id();
    const storageKey = `remote/${orgId}/${digest}`;
    await run(db, `INSERT INTO media_assets(id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,remote_source_id,remote_file_id,remote_public_token,created_at,updated_at) VALUES(?,?,NULL,'GOOGLE_DRIVE',?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [assetId, orgId, publicFile.media_type, publicFile.original_filename, storageKey, publicFile.mime_type, publicFile.size_bytes, digest, publicFile.width, publicFile.height, publicFile.duration, remoteSourceId, remoteFileId, source.publicToken, stamp, stamp]);
    if (actorUserId) await audit(db, actorUserId, customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_IMPORTED', null, { organizationId: orgId, sourceType: 'GOOGLE_DRIVE', sourceId: remoteSourceId, fileId: remoteFileId });
    return get(db, 'SELECT * FROM media_assets WHERE id=?', [assetId]);
  }
  async function attachTecRedesDriveSourceToPlaylist(orgId, source, playlistId, playbackMode = 'ALL', actorUserId = null, customerId = null, requestedInsertAt = null, requestedZoneId = '') {
    const playlist = await get(db, 'SELECT id,name FROM playlists WHERE id=? AND organization_id=? AND status=\'ACTIVE\'', [playlistId, orgId]);
    if (!playlist) throw Object.assign(new Error('Playlist não encontrada.'), { statusCode: 404, code: 'PLAYLIST_NOT_FOUND' });
    const sourceId = String(source.id);
    const zoneId = await playlistTargetZoneId(orgId, playlistId, requestedZoneId);
    playbackMode = normalizeDrivePlaylistPlaybackMode(playbackMode);
    const hasRequestedInsertAt = requestedInsertAt !== null && requestedInsertAt !== undefined && requestedInsertAt !== '' && Number.isFinite(Number(requestedInsertAt));
    const supportedFiles = (source.files || []).map((file) => ({ file, publicFile: driveFilePublic(source, file) })).filter((entry) => entry.publicFile);
    const stamp = nowIso();
    let added = 0;
    let linked = false;
    let moved = false;
    let itemsPerTurn = 0;
    let instanceId = id();
    await withTransaction(db, async () => {
      const existingLink = await get(db, 'SELECT id,items_per_turn,muted FROM playlist_google_drive_sources WHERE playlist_id=? AND organization_id=? AND source_id=?', [playlistId, orgId, sourceId]);
      itemsPerTurn = normalizeDriveItemsPerTurn(existingLink?.items_per_turn, playbackMode === 'ONE_PER_TURN' ? 1 : 0);
      const muted = existingLink ? Number(existingLink.muted) === 1 : false;
      if (!existingLink) {
        await run(db, 'INSERT INTO playlist_google_drive_sources(id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', [id(), playlistId, orgId, sourceId, clean(source.name || 'Pasta do Google Drive', 140), playbackMode, itemsPerTurn, muted ? 1 : 0, stamp, stamp]);
        linked = true;
      }
      await run(db, 'INSERT INTO playlist_google_drive_instances(id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,sort_order,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', [instanceId, playlistId, orgId, sourceId, clean(source.name || 'Pasta do Google Drive', 140), playbackMode, itemsPerTurn, muted ? 1 : 0, Number.MAX_SAFE_INTEGER, stamp, stamp]);
      let nextOrder = Number((await get(db, 'SELECT COALESCE(MAX(sort_order),-1) AS value FROM playlist_items WHERE playlist_id=?', [playlistId]))?.value ?? -1) + 1;
      for (const entry of supportedFiles) {
        const asset = await importTecRedesDriveFile(orgId, source, entry.file, actorUserId, customerId);
        const duration = asset.media_type === 'IMAGE' ? 10 : -1;
        await run(db, 'INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', [id(), playlistId, asset.id, instanceId, nextOrder, duration, muted ? 1 : 0, zoneId, stamp, stamp]);
        nextOrder += 1;
        added += 1;
      }
      const currentItems = await all(db, `SELECT pi.id,pi.media_asset_id,pi.drive_folder_instance_id,pi.sort_order,pi.created_at,ma.source_type,ma.remote_source_id
        FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id
        WHERE pi.playlist_id=? ORDER BY pi.sort_order,pi.created_at`, [playlistId]);
      const blocks = [];
      const blockByKey = new Map();
      currentItems.forEach((item) => {
        const key = item.drive_folder_instance_id ? `folder:${item.drive_folder_instance_id}` : `item:${item.id}`;
        let block = blockByKey.get(key);
        if (!block) { block = { key, instanceId: item.drive_folder_instance_id || null, items: [] }; blockByKey.set(key, block); blocks.push(block); }
        block.items.push(item);
      });
      const instanceBlock = blockByKey.get(`folder:${instanceId}`);
      const existingBlockIndex = instanceBlock ? blocks.indexOf(instanceBlock) : -1;
      if (instanceBlock && hasRequestedInsertAt) {
        const otherBlocks = blocks.filter((block) => block !== instanceBlock);
        const insertAt = Math.max(0, Math.min(Math.trunc(Number(requestedInsertAt)), otherBlocks.length));
        otherBlocks.splice(insertAt, 0, instanceBlock);
        blocks.splice(0, blocks.length, ...otherBlocks);
        moved = existingBlockIndex !== insertAt;
      }
      let order = 0;
      for (const block of blocks) {
        const blockStart = order;
        for (const item of block.items) {
          if (Number(item.sort_order) !== order) await run(db, 'UPDATE playlist_items SET sort_order=?,updated_at=? WHERE id=? AND playlist_id=?', [order, stamp, item.id, playlistId]);
          order += 1;
        }
        if (block.instanceId) await run(db, 'UPDATE playlist_google_drive_instances SET sort_order=?,updated_at=? WHERE id=? AND playlist_id=?', [blockStart, stamp, block.instanceId, playlistId]);
      }
      if (!hasRequestedInsertAt) await run(db, 'UPDATE playlist_google_drive_instances SET sort_order=? WHERE id=? AND playlist_id=?', [nextOrder, instanceId, playlistId]);
      if (linked || added || moved) await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      if (linked || added) await audit(db, actorUserId, customerId, 'PLAYLIST', playlistId, 'GOOGLE_DRIVE_SOURCE_ATTACHED', null, { organizationId: orgId, sourceId, itemCount: added });
      if (moved) await audit(db, actorUserId, customerId, 'PLAYLIST', playlistId, 'GOOGLE_DRIVE_SOURCE_REORDERED', null, { organizationId: orgId, sourceId, instanceId, insertAt: Number(requestedInsertAt) });
    });
    return { playlist, added, linked, moved, sourceId, instanceId, playbackMode, itemsPerTurn };
  }
  async function reconcileTecRedesDriveSourcePlaylists(orgId, source, actorUserId = null, customerId = null) {
    const sourceId = String(source.id);
    const links = await all(db, `SELECT pgi.id AS instance_id,pgi.playlist_id,pgi.muted,pgi.items_per_turn
      FROM playlist_google_drive_instances pgi JOIN playlists p ON p.id=pgi.playlist_id
      WHERE pgi.organization_id=? AND pgi.source_id=? AND p.status='ACTIVE'`, [orgId, sourceId]);
    if (!links.length) return { playlists: 0, added: 0, removed: 0 };
    const supportedFiles = (source.files || []).map((file) => ({ file, publicFile: driveFilePublic(source, file) })).filter((entry) => entry.publicFile);
    const remoteFileIds = new Set(supportedFiles.map((entry) => String(entry.file.fileId)));
    const assetsByRemoteFile = new Map();
    let totalAdded = 0;
    let totalRemoved = 0;
    await withTransaction(db, async () => {
      for (const entry of supportedFiles) {
        const asset = await importTecRedesDriveFile(orgId, source, entry.file, actorUserId, customerId);
        assetsByRemoteFile.set(String(entry.file.fileId), asset);
      }
      for (const link of links) {
        const currentItems = await all(db, `SELECT pi.id,pi.media_asset_id,pi.sort_order,ma.remote_file_id
          FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id
          WHERE pi.playlist_id=? AND pi.drive_folder_instance_id=? AND ma.organization_id=? AND ma.source_type='GOOGLE_DRIVE' AND ma.remote_source_id=?`, [link.playlist_id, link.instance_id, orgId, sourceId]);
        const currentByRemoteFile = new Map(currentItems.map((item) => [String(item.remote_file_id), item]));
        let added = 0;
        let removed = 0;
        let nextOrder = Number((await get(db, 'SELECT COALESCE(MAX(sort_order),-1) AS value FROM playlist_items WHERE playlist_id=?', [link.playlist_id]))?.value ?? -1) + 1;
        for (const entry of supportedFiles) {
          const remoteFileId = String(entry.file.fileId);
          if (currentByRemoteFile.has(remoteFileId)) continue;
          const asset = assetsByRemoteFile.get(remoteFileId);
          if (!asset) continue;
          await run(db, 'INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', [id(), link.playlist_id, asset.id, link.instance_id, nextOrder, asset.media_type === 'IMAGE' ? 10 : -1, Number(link.muted) === 1 ? 1 : 0, nowIso(), nowIso()]);
          nextOrder += 1;
          added += 1;
        }
        for (const item of currentItems) {
          if (remoteFileIds.has(String(item.remote_file_id))) continue;
          await run(db, 'DELETE FROM playlist_items WHERE id=? AND playlist_id=?', [item.id, link.playlist_id]);
          removed += 1;
        }
        if (added || removed) {
          totalAdded += added;
          totalRemoved += removed;
          const stamp = nowIso();
          await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, link.playlist_id, orgId]);
          await audit(db, actorUserId, customerId, 'PLAYLIST', link.playlist_id, 'GOOGLE_DRIVE_SOURCE_SYNCED', null, { organizationId: orgId, sourceId, added, removed });
        }
      }
      for (const playlistId of new Set(links.map((link) => link.playlist_id))) {
        const currentItems = await all(db, 'SELECT id,drive_folder_instance_id,sort_order,created_at FROM playlist_items WHERE playlist_id=? ORDER BY sort_order,created_at', [playlistId]);
        const blocks = [];
        const blockByKey = new Map();
        for (const item of currentItems) {
          const key = item.drive_folder_instance_id ? `folder:${item.drive_folder_instance_id}` : `item:${item.id}`;
          let block = blockByKey.get(key);
          if (!block) { block = { instanceId: item.drive_folder_instance_id || null, firstOrder: Number(item.sort_order), items: [] }; blockByKey.set(key, block); blocks.push(block); }
          block.items.push(item);
          block.firstOrder = Math.min(block.firstOrder, Number(item.sort_order));
        }
        blocks.sort((a, b) => a.firstOrder - b.firstOrder);
        let order = 0;
        for (const block of blocks) {
          const blockStart = order;
          for (const item of block.items) await run(db, 'UPDATE playlist_items SET sort_order=?,updated_at=? WHERE id=? AND playlist_id=?', [order++, nowIso(), item.id, playlistId]);
          if (block.instanceId) await run(db, 'UPDATE playlist_google_drive_instances SET sort_order=?,updated_at=? WHERE id=? AND playlist_id=?', [blockStart, nowIso(), block.instanceId, playlistId]);
        }
      }
    });
    return { playlists: new Set(links.map((link) => link.playlist_id)).size, added: totalAdded, removed: totalRemoved };
  }
  const driveThumbnailCache = new Map();
  const driveThumbnailPending = new Map();
  const externalContentCache = new Map();
  const externalContentPending = new Map();
  const externalPreviewImageCache = new Map();
  const externalPreviewImagePending = new Map();
  const mediaThumbnailCache = new Map();
  const mediaThumbnailPending = new Map();
  const videoMetadataPending = new Set();
  const newsRenderRepairLocks = new Map();
  async function proxyTecRedesDriveThumbnail(req, res, publicToken, fileId) {
    const requestedWidth = Number.parseInt(req.query.width, 10);
    const width = Number.isFinite(requestedWidth) ? Math.max(96, Math.min(640, requestedWidth)) : 320;
    const version = String(req.query.v || '').slice(0, 240);
    const cacheKey = `${publicToken}:${fileId}:${width}:${version}`;
    const cached = driveThumbnailCache.get(cacheKey);
    if (cached) {
      res.status(200).set({ 'Content-Type': 'image/webp', 'Content-Length': String(cached.length), 'Cache-Control': 'private, max-age=900' });
      return res.send(cached);
    }
    let thumbnailPromise = driveThumbnailPending.get(cacheKey);
    if (!thumbnailPromise) {
      thumbnailPromise = (async () => {
        const remote = await tecredes.fetchPublicMedia(publicToken, fileId);
        if (!remote.ok) {
          const error = new Error(remote.status === 404 ? 'Mídia não encontrada no Google Drive.' : 'Não foi possível carregar a miniatura do Google Drive.');
          error.statusCode = remote.status === 404 ? 404 : 502;
          error.code = remote.status === 404 ? 'MEDIA_NOT_FOUND' : 'GOOGLE_DRIVE_MEDIA_UNAVAILABLE';
          throw error;
        }
        const input = Buffer.from(await remote.arrayBuffer());
        return sharp(input).rotate().resize({ width, height: Math.round(width * 0.75), fit: 'cover', withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
      })().finally(() => driveThumbnailPending.delete(cacheKey));
      driveThumbnailPending.set(cacheKey, thumbnailPromise);
    }
    const thumbnail = await thumbnailPromise;
    driveThumbnailCache.set(cacheKey, thumbnail);
    if (driveThumbnailCache.size > 128) driveThumbnailCache.delete(driveThumbnailCache.keys().next().value);
    res.status(200).set({ 'Content-Type': 'image/webp', 'Content-Length': String(thumbnail.length), 'Cache-Control': 'private, max-age=900, stale-while-revalidate=3600' });
    return res.send(thumbnail);
  }
  async function proxyTecRedesDriveMedia(req, res, publicToken, fileId) {
    const headers = {};
    if (req.headers.range) headers.Range = req.headers.range;
    const remote = await tecredes.fetchPublicMedia(publicToken, fileId, headers);
    if (!remote.ok) return fail(res, remote.status === 404 ? 404 : 502, remote.status === 404 ? 'MEDIA_NOT_FOUND' : 'GOOGLE_DRIVE_MEDIA_UNAVAILABLE', remote.status === 404 ? 'Mídia não encontrada no Google Drive.' : 'Não foi possível carregar a mídia do Google Drive.');
    res.status(remote.status).set('Cache-Control', 'private, max-age=600, stale-while-revalidate=3600');
    for (const header of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) {
      const value = remote.headers.get(header);
      if (value) res.set(header, value);
    }
    if (req.method === 'HEAD' || !remote.body) return res.end();
    const reader = remote.body.getReader();
    let responseClosed = false;
    const onResponseClose = () => {
      responseClosed = true;
      void reader.cancel().catch(() => {});
    };
    res.once('close', onResponseClose);
    try {
      while (!responseClosed && !res.destroyed) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value?.byteLength || responseClosed || res.destroyed) continue;
        if (!res.write(Buffer.from(value))) {
          await new Promise((resolve) => {
            const resume = () => {
              res.off('drain', resume);
              res.off('close', resume);
              resolve();
            };
            res.once('drain', resume);
            res.once('close', resume);
          });
        }
      }
      if (!responseClosed && !res.destroyed && !res.writableEnded) res.end();
    } catch (error) {
      // Uma aba pode cancelar uma prévia ou o Tec Redes pode atingir o timeout.
      // O erro deve encerrar somente esta resposta, nunca derrubar o servidor.
      if (!responseClosed && !res.destroyed && !['AbortError', 'TimeoutError'].includes(error?.name)) {
        console.warn('[TechPlay][Drive media]', error?.message || error);
      }
      if (!res.destroyed) res.destroy();
    } finally {
      res.off('close', onResponseClose);
      try { await reader.cancel(); } catch (_) { /* o remoto já pode ter encerrado o stream */ }
    }
    return undefined;
  }
  async function mediaFolders(orgId) {
    const params = [];
    const where = orgId ? 'WHERE mf.organization_id=?' : '';
    if (orgId) params.push(orgId);
    return all(db, `SELECT mf.*, o.name AS organization_name,
      (SELECT COUNT(*) FROM media_assets ma WHERE ma.folder_id=mf.id) AS asset_count
      FROM media_folders mf JOIN organizations o ON o.id=mf.organization_id ${where} ORDER BY mf.name COLLATE NOCASE`, params);
  }
  function mediaPublic(asset, prefix = '/api/org/media') {
    if (!asset) return null;
    const { remote_public_token: _remoteToken, remote_source_id: _remoteSourceId, remote_file_id: _remoteFileId, ...safeAsset } = asset;
    try { safeAsset.schedule = asset.schedule_json ? JSON.parse(asset.schedule_json) : null; } catch (_) { safeAsset.schedule = null; }
    delete safeAsset.schedule_json;
    const version = encodeURIComponent(String(asset.updated_at || asset.created_at || ''));
    return { ...safeAsset, url: `${prefix}/${encodeURIComponent(asset.id)}/file`, thumbnail_url: asset.media_type === 'IMAGE' ? `${prefix}/${encodeURIComponent(asset.id)}/thumbnail?width=320&v=${version}` : null, storage_key: undefined };
  }
  async function sendMediaThumbnail(req, res, orgId, assetId) {
    const asset = await get(db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]);
    if (!asset) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    if (asset.media_type !== 'IMAGE') return fail(res, 400, 'MEDIA_THUMBNAIL_UNSUPPORTED', 'Miniaturas estão disponíveis somente para imagens.');
    if (isRemoteMediaAsset(asset)) return proxyTecRedesDriveThumbnail(req, res, asset.remote_public_token, asset.remote_file_id);
    const requestedWidth = Number.parseInt(req.query.width, 10);
    const width = Number.isFinite(requestedWidth) ? Math.max(96, Math.min(640, requestedWidth)) : 320;
    const cacheKey = `${asset.id}:${asset.updated_at || asset.created_at || ''}:${width}`;
    const cached = mediaThumbnailCache.get(cacheKey);
    if (cached) {
      res.set({ 'Content-Type': 'image/webp', 'Content-Length': String(cached.length), 'Cache-Control': 'private, max-age=900, stale-while-revalidate=3600' });
      return res.send(cached);
    }
    let pending = mediaThumbnailPending.get(cacheKey);
    if (!pending) {
      pending = (async () => {
        const file = mediaStoragePath(asset.storage_key);
        if (!file || !fs.existsSync(file)) return null;
        const buffer = await sharp(file).rotate().resize({ width, height: Math.round(width * .75), fit: 'cover', withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
        mediaThumbnailCache.set(cacheKey, buffer);
        while (mediaThumbnailCache.size > 256) mediaThumbnailCache.delete(mediaThumbnailCache.keys().next().value);
        return buffer;
      })().finally(() => mediaThumbnailPending.delete(cacheKey));
      mediaThumbnailPending.set(cacheKey, pending);
    }
    const thumbnail = await pending;
    if (!thumbnail) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    res.set({ 'Content-Type': 'image/webp', 'Content-Length': String(thumbnail.length), 'Cache-Control': 'private, max-age=900, stale-while-revalidate=3600' });
    return res.send(thumbnail);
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
    const ids = normalized.map((item) => clean(item.mediaAssetId || item.media_asset_id, 100)).filter(Boolean);
    if (ids.length !== normalized.length) throw Object.assign(new Error('Cada item precisa de um media asset válido.'), { statusCode: 400, code: 'MEDIA_REQUIRED' });
    let assets = [];
    if (ids.length) {
      const uniqueIds = [...new Set(ids)];
      assets = await all(db, `SELECT id, media_type, duration FROM media_assets WHERE organization_id=? AND id IN (${uniqueIds.map(() => '?').join(',')})`, [orgId, ...uniqueIds]);
      if (assets.length !== uniqueIds.length) throw Object.assign(new Error('Mídia fora do escopo da empresa.'), { statusCode: 403, code: 'MEDIA_SCOPE_FORBIDDEN' });
    }
    const assetsById = new Map(assets.map((asset) => [asset.id, asset]));
    if (assets.some((asset) => asset.media_type === 'FILE')) throw Object.assign(new Error('Este tipo de arquivo pode ser guardado na Biblioteca, mas ainda não pode ser reproduzido em uma playlist.'), { statusCode: 400, code: 'MEDIA_TYPE_NOT_PLAYABLE' });
    const folderInstanceIds = [...new Set(normalized.map((item) => clean(item.folderInstanceId || item.folder_instance_id, 120)).filter(Boolean))];
    const folderInstances = folderInstanceIds.length
      ? await all(db, `SELECT id,playlist_id,organization_id FROM playlist_google_drive_instances WHERE organization_id=? AND ${playlistId ? 'playlist_id=? AND ' : ''}id IN (${folderInstanceIds.map(() => '?').join(',')})`, playlistId ? [orgId, playlistId, ...folderInstanceIds] : [orgId, ...folderInstanceIds])
      : [];
    if (folderInstances.length !== folderInstanceIds.length) throw Object.assign(new Error('A pasta da playlist não pertence a esta playlist.'), { statusCode: 400, code: 'PLAYLIST_FOLDER_INSTANCE_INVALID' });
    const foldersById = new Map(folderInstances.map((folder) => [folder.id, folder]));
    const attachedFrame = playlistId ? await get(db, `SELECT r.config_json FROM playlist_techplay_module_resources pmr JOIN techplay_module_resources r ON r.id=pmr.resource_id WHERE pmr.playlist_id=? AND pmr.organization_id=? AND r.module_key='frame' AND r.status='ACTIVE' LIMIT 1`, [playlistId, orgId]) : null;
    if (attachedFrame && assets.some((asset) => asset.media_type === 'AUDIO')) throw Object.assign(new Error('Áudio MP3 pode ser usado em playlists de sequência, mas não em regiões de diagramação.'), { statusCode: 400, code: 'AUDIO_FRAME_UNSUPPORTED' });
    let frameZones = null;
    if (attachedFrame) { try { frameZones = JSON.parse(attachedFrame.config_json || '{}').zones || null; } catch (_) { frameZones = null; } }
    const playableFrameZones = Array.isArray(frameZones) ? frameZones.filter((zone) => String(zone?.id || '').toLowerCase() !== 'footer') : null;
    const defaultPlayableZoneId = playableFrameZones?.[0]?.id || 'main';
    return normalized.map((item, index) => {
      const asset = assetsById.get(ids[index]);
      const requestedDuration = item.durationSeconds ?? item.duration_seconds;
      const duration = normalizePlaylistDuration(asset?.media_type, requestedDuration, ['VIDEO', 'AUDIO'].includes(asset?.media_type) ? -1 : 10);
      const folderInstanceId = clean(item.folderInstanceId || item.folder_instance_id, 120) || null;
      const requestedZoneId = clean(item.zoneId || item.zone_id, 60) || defaultPlayableZoneId;
      const zoneId = requestedZoneId.toLowerCase() === 'footer' || (playableFrameZones?.length && !playableFrameZones.some((zone) => zone.id === requestedZoneId)) ? defaultPlayableZoneId : requestedZoneId;
      return { id: clean(item.mediaAssetId || item.media_asset_id, 100), playlistItemId: clean(item.playlistItemId || item.playlist_item_id, 100) || null, folderInstanceId, zoneId, sortOrder: Number.isInteger(Number(item.sortOrder ?? item.sort_order)) ? Number(item.sortOrder ?? item.sort_order) : index, duration, muted: normalizeBooleanFlag(item.muted, false) ? 1 : 0 };
    });
  }
  // Como cada área da tela dividida exibe o conteúdo: preencher (corta), inteiro (sobra faixa) ou esticar.
  const ZONE_FITS = new Set(['fill', 'contain', 'stretch']);
  function parseZoneFit(json) {
    try { return Object.fromEntries(Object.entries(JSON.parse(json || '{}')).filter(([, fit]) => ZONE_FITS.has(fit))); } catch (_) { return {}; }
  }
  async function saveZoneFit(req, res, orgId) {
    const { playlistId } = req.params;
    const zoneId = clean(req.params.zoneId, 60), fit = clean(req.body.fit, 20);
    const playlist = await get(db, 'SELECT zone_fit_json FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
    if (!playlist) return fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    if (!zoneId || !ZONE_FITS.has(fit)) return fail(res, 400, 'INVALID_ZONE_FIT', 'Forma de exibição inválida.');
    const zoneFit = { ...parseZoneFit(playlist.zone_fit_json), [zoneId]: fit };
    if (fit === 'fill') delete zoneFit[zoneId];
    const stamp = nowIso();
    await withTransaction(db, async () => {
      await run(db, 'UPDATE playlists SET zone_fit_json=?,version=version+1,updated_at=? WHERE id=?', [JSON.stringify(zoneFit), stamp, playlistId]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_ZONE_FIT_CHANGED', null, { organizationId: orgId, zoneId, fit });
    });
    return ok(res, { zoneFit });
  }
  async function saveItemSchedule(req, res, orgId) {
    const { playlistId, itemId } = req.params;
    const item = await get(db, 'SELECT pi.id FROM playlist_items pi JOIN playlists p ON p.id=pi.playlist_id WHERE pi.id=? AND p.id=? AND p.organization_id=?', [itemId, playlistId, orgId]);
    if (!item) return fail(res, 404, 'PLAYLIST_ITEM_NOT_FOUND', 'Mídia não encontrada nesta playlist.');
    let schedule;
    try { schedule = normalizeSchedule(req.body || {}); }
    catch (error) { return fail(res, error.statusCode || 400, error.code || 'INVALID_SCHEDULE', error.message); }
    const stamp = nowIso();
    await withTransaction(db, async () => {
      await run(db, 'UPDATE playlist_items SET schedule_json=?,updated_at=? WHERE id=?', [schedule ? JSON.stringify(schedule) : null, stamp, itemId]);
      await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=?', [stamp, playlistId]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_ITEM_SCHEDULED', null, { organizationId: orgId, itemId, schedule });
    });
    return ok(res, { schedule });
  }
  async function createPlaylistForOrganization(req, res, orgId) {
    const org = await organizationExists(orgId); if (!org) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const name = clean(req.body.name, 160); if (!name) return fail(res, 400, 'INVALID_PLAYLIST', 'Informe o nome da playlist.');
    const stamp = nowIso(); const playlistId = id(); const playbackMode = normalizePlaybackMode(req.body.playbackMode ?? req.body.playback_mode);
    try {
      const items = await assertPlaylistItems(orgId, req.body.items);
      await withTransaction(db, async () => {
        await run(db, `INSERT INTO playlists(id,organization_id,name,description,playback_mode,status,version,created_by,created_at,updated_at) VALUES(?,?,?,?,?, 'ACTIVE',1,?,?,?)`, [playlistId, orgId, name, clean(req.body.description, 500) || null, playbackMode, req.session.user.id, stamp, stamp]);
        for (const item of items) await run(db, `INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`, [id(), playlistId, item.id, item.folderInstanceId, item.sortOrder, item.duration, item.muted, item.zoneId, stamp, stamp]);
        await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_CREATED', null, { organizationId: orgId, itemCount: items.length });
      });
      return ok(res, { playlist: await playlistDetail(orgId, playlistId) });
    } catch (error) { return fail(res, error.statusCode || 500, error.code || 'PLAYLIST_CREATE_FAILED', error.message || 'Não foi possível criar a playlist.'); }
  }
  async function updatePlaylistForOrganization(req, res, orgId, playlistId) {
    const current = await playlistDetail(orgId, playlistId); if (!current) return fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    const name = clean(req.body.name ?? current.name, 160); if (!name) return fail(res, 400, 'INVALID_PLAYLIST', 'Informe o nome da playlist.');
    try {
      const items = await assertPlaylistItems(orgId, req.body.items ?? current.items, playlistId);
      let moduleItems = null;
      if (req.body.moduleResources !== undefined) {
        if (!Array.isArray(req.body.moduleResources)) throw Object.assign(new Error('A ordem dos conteúdos associados é inválida.'), { statusCode: 400, code: 'PLAYLIST_MODULE_ITEMS_INVALID' });
        const moduleZones = (current.frame?.config?.zones || []).filter((zone) => zone?.id && String(zone.id).toLowerCase() !== 'footer');
        moduleItems = req.body.moduleResources.map((entry) => {
          const requestedZone = clean(entry?.zoneId ?? entry?.zone_id, 100);
          const zoneId = moduleZones.length ? (moduleZones.some((zone) => zone.id === requestedZone) ? requestedZone : moduleZones[0].id) : requestedZone || 'main';
          return { id: clean(entry?.id, 120), sortOrder: Number(entry?.sortOrder ?? entry?.sort_order), zoneId };
        });
        if (moduleItems.some((entry) => !entry.id || !Number.isSafeInteger(entry.sortOrder) || entry.sortOrder < 0 || entry.sortOrder > 2000000000)
          || new Set(moduleItems.map((entry) => entry.id)).size !== moduleItems.length) {
          throw Object.assign(new Error('A ordem dos conteúdos associados é inválida.'), { statusCode: 400, code: 'PLAYLIST_MODULE_ITEMS_INVALID' });
        }
        const requestedIds = moduleItems.map((entry) => entry.id);
        const existingModuleItems = requestedIds.length ? await all(db, `SELECT id FROM playlist_techplay_module_resources
          WHERE playlist_id=? AND organization_id=? AND id IN (${requestedIds.map(() => '?').join(',')})`, [playlistId, orgId, ...requestedIds]) : [];
        if (existingModuleItems.length !== requestedIds.length) throw Object.assign(new Error('Um conteúdo associado não pertence a esta playlist.'), { statusCode: 400, code: 'PLAYLIST_MODULE_ITEM_SCOPE_INVALID' });
      }
      const matchedCurrentItemIds = new Set();
      const playlistItems = items.map((item) => {
        const existing = current.items.find((candidate) => !matchedCurrentItemIds.has(candidate.id)
          && (item.playlistItemId ? candidate.id === item.playlistItemId : candidate.media_asset_id === item.id && (candidate.drive_folder_instance_id || null) === (item.folderInstanceId || null)));
        if (item.playlistItemId && !existing) throw Object.assign(new Error('Um item informado não pertence a esta playlist.'), { statusCode: 400, code: 'PLAYLIST_ITEM_SCOPE_INVALID' });
        if (existing) matchedCurrentItemIds.add(existing.id);
        return { ...item, playlistItemId: existing?.id || id() };
      });
      const playbackMode = normalizePlaybackMode(req.body.playbackMode ?? req.body.playback_mode, current.playback_mode);
      const stamp = nowIso();
      await withTransaction(db, async () => {
        await run(db, 'UPDATE playlists SET name=?,description=?,playback_mode=?,version=version+1,updated_at=? WHERE id=? AND organization_id=?', [name, clean(req.body.description ?? current.description, 500) || null, playbackMode, stamp, playlistId, orgId]);
        if (req.body.items !== undefined) {
          const retainedIds = [];
          for (const item of playlistItems) {
            retainedIds.push(item.playlistItemId);
            if (matchedCurrentItemIds.has(item.playlistItemId)) {
              await run(db, `UPDATE playlist_items SET drive_folder_instance_id=?,sort_order=?,duration_seconds=?,muted=?,zone_id=?,updated_at=? WHERE id=? AND playlist_id=?`, [item.folderInstanceId, item.sortOrder, item.duration, item.muted, item.zoneId, stamp, item.playlistItemId, playlistId]);
            } else {
              await run(db, `INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`, [item.playlistItemId, playlistId, item.id, item.folderInstanceId, item.sortOrder, item.duration, item.muted, item.zoneId, stamp, stamp]);
            }
          }
          if (retainedIds.length) await run(db, `DELETE FROM playlist_items WHERE playlist_id=? AND id NOT IN (${retainedIds.map(() => '?').join(',')})`, [playlistId, ...retainedIds]);
          else await run(db, 'DELETE FROM playlist_items WHERE playlist_id=?', [playlistId]);
          if (Array.isArray(req.body.folderInstances)) {
            const folderInstances = req.body.folderInstances
              .map((folder) => ({ id: clean(folder.id || folder.instanceId || folder.instance_id, 120), sourceName: clean(folder.sourceName || folder.source_name, 140), playbackMode: normalizeDrivePlaylistPlaybackMode(folder.playbackMode || folder.playback_mode), itemsPerTurn: normalizeDriveItemsPerTurn(folder.itemsPerTurn ?? folder.items_per_turn, 0), muted: normalizeBooleanFlag(folder.muted) ? 1 : 0, sortOrder: Number.isInteger(Number(folder.sortOrder ?? folder.sort_order)) ? Number(folder.sortOrder ?? folder.sort_order) : 0, durationSeconds: Math.max(0, Math.min(86400, Number(folder.durationSeconds ?? folder.duration_seconds) || 0)) }))
              .filter((folder) => folder.id);
            const folderIds = folderInstances.map((folder) => folder.id);
            const existingFolders = folderIds.length ? await all(db, `SELECT id,source_id FROM playlist_google_drive_instances WHERE playlist_id=? AND organization_id=? AND id IN (${folderIds.map(() => '?').join(',')})`, [playlistId, orgId, ...folderIds]) : [];
            const existingFolderIds = new Set(existingFolders.map((folder) => folder.id));
            if (existingFolderIds.size !== folderIds.length) throw Object.assign(new Error('Uma pasta da playlist não foi encontrada.'), { statusCode: 400, code: 'PLAYLIST_FOLDER_INSTANCE_INVALID' });
            const sourceByFolderId = new Map(existingFolders.map((folder) => [folder.id, folder.source_id]));
            for (const folder of folderInstances) {
              await run(db, 'UPDATE playlist_google_drive_instances SET source_name=?,playback_mode=?,items_per_turn=?,muted=?,sort_order=?,duration_seconds=?,updated_at=? WHERE id=? AND playlist_id=? AND organization_id=?', [folder.sourceName || 'Pasta da playlist', folder.playbackMode, folder.itemsPerTurn, folder.muted, folder.sortOrder, folder.durationSeconds, stamp, folder.id, playlistId, orgId]);
              if (folder.durationSeconds === 0 && String(sourceByFolderId.get(folder.id) || '').startsWith('LOCAL_GROUPING:')) {
                await run(db, `UPDATE playlist_items SET duration_seconds=COALESCE(
                  (SELECT NULLIF(g.default_duration_seconds,0) FROM playlist_groupings g WHERE g.id=?),
                  (SELECT NULLIF(gi.duration_seconds,0) FROM playlist_grouping_items gi WHERE gi.grouping_id=? AND gi.media_asset_id=playlist_items.media_asset_id),
                  (SELECT CASE WHEN ma.media_type='IMAGE' THEN 10 WHEN COALESCE(ma.duration,0)>0 THEN ma.duration ELSE -1 END FROM media_assets ma WHERE ma.id=playlist_items.media_asset_id)
                ),updated_at=? WHERE playlist_id=? AND drive_folder_instance_id=?`, [String(sourceByFolderId.get(folder.id)).slice('LOCAL_GROUPING:'.length), String(sourceByFolderId.get(folder.id)).slice('LOCAL_GROUPING:'.length), stamp, playlistId, folder.id]);
              }
            }
            if (folderIds.length) await run(db, `DELETE FROM playlist_google_drive_instances WHERE playlist_id=? AND organization_id=? AND id NOT IN (${folderIds.map(() => '?').join(',')})`, [playlistId, orgId, ...folderIds]);
            else await run(db, 'DELETE FROM playlist_google_drive_instances WHERE playlist_id=? AND organization_id=?', [playlistId, orgId]);
            await run(db, `DELETE FROM playlist_items
              WHERE playlist_id=? AND drive_folder_instance_id IS NOT NULL
              AND NOT EXISTS (
                SELECT 1 FROM playlist_google_drive_instances pgi
                WHERE pgi.id=playlist_items.drive_folder_instance_id
                  AND pgi.playlist_id=playlist_items.playlist_id
                  AND pgi.organization_id=?
              )`, [playlistId, orgId]);
          }
          await run(db, `DELETE FROM playlist_google_drive_sources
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
          for (const entry of moduleItems) await run(db, 'UPDATE playlist_techplay_module_resources SET sort_order=?,zone_id=?,updated_at=? WHERE id=? AND playlist_id=? AND organization_id=?', [entry.sortOrder, entry.zoneId, stamp, entry.id, playlistId, orgId]);
        }
        await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_UPDATED', null, { organizationId: orgId, itemCount: items.length });
      });
      return ok(res, { playlist: await playlistDetail(orgId, playlistId) });
    } catch (error) { return fail(res, error.statusCode || 500, error.code || 'PLAYLIST_UPDATE_FAILED', error.message || 'Não foi possível atualizar a playlist.'); }
  }
  async function duplicatePlaylistForOrganization(req, res, orgId, playlistId) {
    const source = await playlistDetail(orgId, playlistId); if (!source) return fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    const newId = id(); const stamp = nowIso(); const name = clean(req.body.name, 160) || `${source.name} (cópia)`; const playbackMode = normalizePlaybackMode(req.body.playbackMode ?? req.body.playback_mode, source.playback_mode);
    await withTransaction(db, async () => {
      await run(db, `INSERT INTO playlists(id,organization_id,name,description,playback_mode,status,version,created_by,created_at,updated_at) VALUES(?,?,?,?,?, 'ACTIVE',1,?,?,?)`, [newId, orgId, name, source.description || null, playbackMode, req.session.user.id, stamp, stamp]);
      const folderInstanceIds = new Map();
      for (const folder of (source.google_drive_instances || [])) {
        const newFolderId = id();
        folderInstanceIds.set(folder.id, newFolderId);
        await run(db, 'INSERT INTO playlist_google_drive_instances(id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,sort_order,duration_seconds,schedule_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', [newFolderId, newId, orgId, folder.source_id, folder.source_name, normalizeDrivePlaylistPlaybackMode(folder.playback_mode), normalizeDriveItemsPerTurn(folder.items_per_turn), normalizeBooleanFlag(folder.muted) ? 1 : 0, Number(folder.sort_order || 0), Number(folder.duration_seconds || 0), folder.schedule_json || null, stamp, stamp]);
      }
      for (const item of source.items) await run(db, `INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at,schedule_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)`, [id(), newId, item.media_asset_id, folderInstanceIds.get(item.drive_folder_instance_id) || null, item.sort_order, item.duration_seconds, normalizeBooleanFlag(item.muted) ? 1 : 0, item.zone_id || 'main', stamp, stamp, item.schedule ? JSON.stringify(item.schedule) : null]);
      if (source.zone_fit) await run(db, 'UPDATE playlists SET zone_fit_json=? WHERE id=?', [JSON.stringify(source.zone_fit), newId]);
      for (const resource of source.module_resources || []) if (resource.module_key !== 'frame') await run(db, `INSERT INTO playlist_techplay_module_resources(id,playlist_id,organization_id,resource_id,sort_order,duration_seconds,zone_id,schedule_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`, [id(), newId, orgId, resource.resource_id, resource.sort_order, resource.duration_seconds, resource.zone_id || 'main', resource.schedule_json || null, stamp, stamp]);
      if (source.frame) await run(db, `INSERT INTO playlist_techplay_module_resources(id,playlist_id,organization_id,resource_id,sort_order,duration_seconds,schedule_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)`, [id(), newId, orgId, source.frame.resource_id, Number((await get(db, 'SELECT COALESCE(MAX(sort_order),-1)+1 AS next_order FROM playlist_techplay_module_resources WHERE playlist_id=?', [newId]))?.next_order || 0), 0, source.frame.schedule_json || null, stamp, stamp]);
      const driveSources = await all(db, 'SELECT source_id,source_name,playback_mode,items_per_turn,muted FROM playlist_google_drive_sources WHERE playlist_id=? AND organization_id=?', [source.id, orgId]);
      for (const driveSource of driveSources) await run(db, 'INSERT INTO playlist_google_drive_sources(id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', [id(), newId, orgId, driveSource.source_id, driveSource.source_name, normalizeDrivePlaylistPlaybackMode(driveSource.playback_mode), normalizeDriveItemsPerTurn(driveSource.items_per_turn), normalizeBooleanFlag(driveSource.muted) ? 1 : 0, stamp, stamp]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', newId, 'PLAYLIST_CREATED', null, { organizationId: orgId, duplicatedFrom: source.id });
    });
    return ok(res, { playlist: await playlistDetail(orgId, newId) });
  }
  async function detachTecRedesDriveSourceFromPlaylist(req, res, orgId, sourceId, playlistId) {
    const playlist = await get(db, 'SELECT id FROM playlists WHERE id=? AND organization_id=? AND status=\'ACTIVE\'', [playlistId, orgId]);
    if (!playlist) return fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    const link = await get(db, 'SELECT id FROM playlist_google_drive_sources WHERE playlist_id=? AND organization_id=? AND source_id=?', [playlistId, orgId, sourceId]);
    if (!link) return fail(res, 404, 'GOOGLE_DRIVE_SOURCE_NOT_ATTACHED', 'Esta pasta não está associada à playlist.');
    const stamp = nowIso();
    await withTransaction(db, async () => {
      await run(db, `DELETE FROM playlist_items WHERE playlist_id=? AND media_asset_id IN (
        SELECT id FROM media_assets WHERE organization_id=? AND source_type='GOOGLE_DRIVE' AND remote_source_id=?
      )`, [playlistId, orgId, sourceId]);
      await run(db, 'DELETE FROM playlist_google_drive_instances WHERE playlist_id=? AND organization_id=? AND source_id=?', [playlistId, orgId, sourceId]);
      await run(db, 'DELETE FROM playlist_google_drive_sources WHERE id=?', [link.id]);
      await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'GOOGLE_DRIVE_SOURCE_DETACHED', null, { organizationId: orgId, sourceId });
    });
    return ok(res, { detached: true, playlistId, sourceId });
  }
  async function deletePlaylistForOrganization(req, res, orgId, playlistId) {
    const playlist = await playlistDetail(orgId, playlistId); if (!playlist) return fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    await withTransaction(db, async () => {
      // As linhas (mesmo inativas) seguram a playlist pela chave estrangeira.
      await run(db, 'DELETE FROM terminal_playlist_assignments WHERE playlist_id=? AND organization_id=?', [playlistId, orgId]);
      await run(db, 'DELETE FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'PLAYLIST_DELETED', null, { organizationId: orgId });
    });
    return ok(res, { deleted: true, playlistId });
  }
  async function saveMediaUploads(req, res, orgId, mediaPrefix = '/api/org/media') {
    const files = req.files || []; if (!files.length) return fail(res, 400, 'MEDIA_REQUIRED', 'Selecione ao menos um arquivo.');
    const org = await organizationExists(orgId); if (!org) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const folderId = clean(req.body.folderId, 100) || null;
    if (folderId && !(await get(db, 'SELECT id FROM media_folders WHERE id=? AND organization_id=?', [folderId, orgId]))) return fail(res, 403, 'MEDIA_FOLDER_SCOPE_FORBIDDEN', 'Pasta fora do escopo da empresa.');
    const saved = []; const written = [];
    try {
      await fs.promises.mkdir(path.join(MEDIA_ROOT, orgId), { recursive: true });
      for (const file of files) {
        const mimeType = clean(file.mimetype, 160) || 'application/octet-stream';
        const supportedExtension = mediaExtension(mimeType);
        if (!supportedExtension) {
          const error = new Error('Formato de arquivo não suportado. Envie uma imagem PNG, JPG, WEBP ou um vídeo MP4.');
          error.statusCode = 400;
          error.code = 'UNSUPPORTED_MEDIA_TYPE';
          throw error;
        }
        const mediaType = mediaTypeForMime(mimeType); const extension = mediaUploadExtension(file, mimeType);
        if (mediaType === 'AUDIO' && !/\.mp3$/i.test(file.originalname || '')) {
          const error = new Error('Envie arquivos de áudio MP3.'); error.statusCode = 400; error.code = 'UNSUPPORTED_AUDIO_FORMAT'; throw error;
        }
        let metadata = {};
        if (mediaType === 'IMAGE') metadata = await sharp(file.path).metadata();
        if (mediaType === 'VIDEO') {
          metadata = await readVideoMetadata(file.path);
        }
        const digest = await sha256File(file.path);
        const originalFilename = path.basename(clean(file.originalname, 240)) || `${id()}${extension}`;
        const existing = await get(db, 'SELECT * FROM media_assets WHERE organization_id=? AND sha256=? AND media_type=? AND folder_id IS ? ORDER BY created_at LIMIT 1', [orgId, digest, mediaType, folderId]);
        if (existing) { saved.push(existing); continue; }
        const assetId = id(); const storageKey = `${orgId}/${assetId}${extension}`; const target = mediaStoragePath(storageKey); if (!target) throw new Error('Caminho de mídia inválido.');
        await fs.promises.copyFile(file.path, target); written.push(target);
        const stamp = nowIso();
        await run(db, `INSERT INTO media_assets(id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,created_at,updated_at) VALUES(?, ?, ?, 'UPLOAD', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [assetId, orgId, folderId, mediaType, originalFilename, storageKey, mimeType, file.size, digest, metadata.width || null, metadata.height || null, metadata.duration || null, stamp, stamp]);
        const asset = await get(db, 'SELECT * FROM media_assets WHERE id=?', [assetId]); saved.push(asset);
        await audit(db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_UPLOADED', null, { organizationId: orgId, sha256: digest, mediaType });
      }
      return ok(res, { assets: saved.map((asset) => mediaPublic(asset, mediaPrefix)) });
    } catch (error) { for (const file of written) await fs.promises.rm(file, { force: true }).catch(() => {}); return fail(res, error.statusCode || 500, error.code || 'MEDIA_UPLOAD_FAILED', error.message || 'Não foi possível salvar a mídia.'); }
  }
  async function createMediaFolder(req, res, orgId) {
    const org = await organizationExists(orgId); if (!org) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const name = clean(req.body.name, 120); if (!name) return fail(res, 400, 'INVALID_MEDIA_FOLDER', 'Informe o nome da pasta.');
    const parentId = clean(req.body.parentId, 100) || null;
    if (parentId && !(await get(db, 'SELECT id FROM media_folders WHERE id=? AND organization_id=?', [parentId, orgId]))) return fail(res, 403, 'MEDIA_FOLDER_SCOPE_FORBIDDEN', 'Pasta pai fora do escopo da empresa.');
    const folderId = id(); const stamp = nowIso();
    try {
      await run(db, 'INSERT INTO media_folders(id,organization_id,parent_id,name,created_at,updated_at) VALUES(?,?,?,?,?,?)', [folderId, orgId, parentId, name, stamp, stamp]);
    } catch (error) { if (String(error.message || '').includes('UNIQUE')) return fail(res, 409, 'MEDIA_FOLDER_EXISTS', 'Já existe uma pasta com esse nome neste local.'); throw error; }
    await audit(db, req.session.user.id, req.session.user.customerId, 'MEDIA_FOLDER', folderId, 'MEDIA_FOLDER_CREATED', null, { organizationId: orgId, name, parentId });
    return ok(res, { folder: await get(db, 'SELECT * FROM media_folders WHERE id=?', [folderId]) });
  }
  async function updateMediaFolder(req, res, orgId, folderId) {
    const folder = await get(db, 'SELECT * FROM media_folders WHERE id=? AND organization_id=?', [folderId, orgId]);
    if (!folder) return fail(res, 404, 'MEDIA_FOLDER_NOT_FOUND', 'Pasta não encontrada.');
    const name = clean(req.body.name, 120);
    if (!name) return fail(res, 400, 'INVALID_MEDIA_FOLDER', 'Informe o nome da pasta.');
    try {
      await run(db, 'UPDATE media_folders SET name=?,updated_at=? WHERE id=? AND organization_id=?', [name, nowIso(), folderId, orgId]);
    } catch (error) { if (String(error.message || '').includes('UNIQUE')) return fail(res, 409, 'MEDIA_FOLDER_EXISTS', 'Já existe uma pasta com esse nome neste local.'); throw error; }
    await audit(db, req.session.user.id, req.session.user.customerId, 'MEDIA_FOLDER', folderId, 'MEDIA_FOLDER_UPDATED', folder.name, { organizationId: orgId, name, parentId: folder.parent_id });
    return ok(res, { folder: await get(db, 'SELECT * FROM media_folders WHERE id=?', [folderId]) });
  }
  async function deleteMediaFolder(req, res, orgId, folderId) {
    const folder = await get(db, 'SELECT * FROM media_folders WHERE id=? AND organization_id=?', [folderId, orgId]);
    if (!folder) return fail(res, 404, 'MEDIA_FOLDER_NOT_FOUND', 'Pasta não encontrada.');
    const assets = await get(db, 'SELECT COUNT(*) AS count FROM media_assets WHERE folder_id=? AND organization_id=?', [folderId, orgId]);
    await withTransaction(db, async () => {
      await run(db, 'UPDATE media_assets SET folder_id=NULL,updated_at=? WHERE folder_id=? AND organization_id=?', [nowIso(), folderId, orgId]);
      await run(db, 'DELETE FROM media_folders WHERE id=? AND organization_id=?', [folderId, orgId]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'MEDIA_FOLDER', folderId, 'MEDIA_FOLDER_DELETED', null, { organizationId: orgId, name: folder.name, releasedAssets: Number(assets?.count || 0) });
    });
    return ok(res, { deleted: true, folderId });
  }
  async function emptyMediaLibrary(req, res, orgId) {
    const confirmed = req.body?.confirm === true || String(req.body?.confirm || '').toLowerCase() === 'true';
    const preview = req.body?.preview === true || String(req.body?.preview || '').toLowerCase() === 'true';
    if (!confirmed && !preview) return fail(res, 409, 'MEDIA_LIBRARY_CLEAR_CONFIRMATION_REQUIRED', 'Confirme o esvaziamento da biblioteca.');
    const allAssets = await all(db, 'SELECT id, storage_key, original_filename FROM media_assets WHERE organization_id=?', [orgId]);
    const assets = await all(db, `SELECT ma.id, ma.storage_key, ma.original_filename
      FROM media_assets ma
      WHERE ma.organization_id=?
        AND NOT EXISTS (SELECT 1 FROM playlist_items pi WHERE pi.media_asset_id=ma.id)
        AND NOT EXISTS (
          SELECT 1 FROM news_items n
          WHERE n.logo_asset_id=ma.id OR n.background_asset_id=ma.id OR n.rendered_asset_id=ma.id
        )`, [orgId]);
    const deletedIds = new Set(assets.map((asset) => asset.id));
    const protectedAssets = allAssets.filter((asset) => !deletedIds.has(asset.id));
    if (preview) return ok(res, { preview: true, deletableCount: assets.length, protectedCount: protectedAssets.length, protectedAssets: protectedAssets.map((asset) => ({ id: asset.id, name: asset.original_filename })) });
    const total = await get(db, 'SELECT COUNT(*) AS count FROM media_assets WHERE organization_id=?', [orgId]);
    const stamp = nowIso();
    await withTransaction(db, async () => {
      for (const asset of assets) await run(db, 'DELETE FROM media_assets WHERE id=? AND organization_id=?', [asset.id, orgId]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'MEDIA_LIBRARY', orgId, 'MEDIA_ASSETS_CLEARED', null, { organizationId: orgId, deletedCount: assets.length, protectedCount: Math.max(0, Number(total?.count || 0) - assets.length) });
    });
    await Promise.all(assets.map((asset) => { const file = mediaStoragePath(asset.storage_key); return file ? fs.promises.rm(file, { force: true }).catch(() => {}) : Promise.resolve(); }));
    return ok(res, { deleted: true, deletedCount: assets.length, protectedCount: protectedAssets.length, protectedAssets: protectedAssets.map((asset) => ({ id: asset.id, name: asset.original_filename })), totalCount: Number(total?.count || 0) });
  }
  async function moveMediaAsset(req, res, orgId, assetId) {
    const asset = await get(db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]); if (!asset) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    const folderId = clean(req.body.folderId, 100) || null;
    if (folderId && !(await get(db, 'SELECT id FROM media_folders WHERE id=? AND organization_id=?', [folderId, orgId]))) return fail(res, 403, 'MEDIA_FOLDER_SCOPE_FORBIDDEN', 'Pasta fora do escopo da empresa.');
    await run(db, 'UPDATE media_assets SET folder_id=?,updated_at=? WHERE id=? AND organization_id=?', [folderId, nowIso(), assetId, orgId]);
    await audit(db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_MOVED', asset.folder_id, { organizationId: orgId, folderId });
    return ok(res, { asset: mediaPublic(await get(db, 'SELECT * FROM media_assets WHERE id=?', [assetId])) });
  }
  async function updateMediaAsset(req, res, orgId, assetId) {
    const asset = await get(db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]);
    if (!asset) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    const name = clean(req.body?.name, 240);
    if (!name) return fail(res, 400, 'INVALID_MEDIA_NAME', 'Informe um nome para o arquivo.');
    const stamp = nowIso();
    await run(db, 'UPDATE media_assets SET original_filename=?,updated_at=? WHERE id=? AND organization_id=?', [name, stamp, assetId, orgId]);
    await audit(db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_RENAMED', asset.original_filename, { organizationId: orgId, name });
    return ok(res, { asset: mediaPublic(await get(db, 'SELECT * FROM media_assets WHERE id=?', [assetId])) });
  }
  async function replaceMediaAssetFile(req, res, orgId, assetId) {
    const asset = await get(db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]);
    if (!asset) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    if (isRemoteMediaAsset(asset)) return fail(res, 409, 'REMOTE_MEDIA_READ_ONLY', 'Arquivos do Google Drive são atualizados pela sincronização da pasta.');
    const file = req.file;
    if (!file) return fail(res, 400, 'MEDIA_REQUIRED', 'Selecione um arquivo para substituir.');
    const mimeType = clean(file.mimetype, 160) || 'application/octet-stream';
    const mediaType = mediaTypeForMime(mimeType);
    const extension = mediaUploadExtension(file, mimeType);
    let metadata = {};
    if (mediaType === 'IMAGE') metadata = await sharp(file.path).metadata();
    if (mediaType === 'VIDEO') {
      metadata = await readVideoMetadata(file.path);
    }
    if (mediaType === 'FILE' && await get(db, 'SELECT id FROM playlist_items WHERE media_asset_id=? LIMIT 1', [assetId])) return fail(res, 400, 'MEDIA_TYPE_NOT_PLAYABLE', 'O arquivo está em uma playlist. Remova-o da playlist antes de substituí-lo por um tipo não reproduzível.');
    const digest = await sha256File(file.path);
    const storageKey = `${orgId}/${assetId}${extension}`;
    const targetPath = mediaStoragePath(storageKey);
    if (!targetPath) return fail(res, 500, 'MEDIA_REPLACE_FAILED', 'Caminho de mídia inválido.');
    const previousPath = mediaStoragePath(asset.storage_key);
    await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
    try {
      await fs.promises.copyFile(file.path, targetPath);
      const stamp = nowIso();
      await run(db, `UPDATE media_assets SET media_type=?,original_filename=?,storage_key=?,mime_type=?,size_bytes=?,sha256=?,width=?,height=?,duration=?,updated_at=? WHERE id=? AND organization_id=?`, [mediaType, path.basename(clean(file.originalname, 240)) || `${assetId}${extension}`, storageKey, mimeType, file.size, digest, metadata.width || null, metadata.height || null, metadata.duration || null, stamp, assetId, orgId]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_REPLACED', asset.original_filename, { organizationId: orgId, sha256: digest, mediaType });
      if (previousPath && previousPath !== targetPath) await fs.promises.rm(previousPath, { force: true }).catch(() => {});
      return ok(res, { asset: mediaPublic(await get(db, 'SELECT * FROM media_assets WHERE id=?', [assetId])) });
    } catch (error) {
      if (previousPath !== targetPath) await fs.promises.rm(targetPath, { force: true }).catch(() => {});
      return fail(res, error.statusCode || 500, error.code || 'MEDIA_REPLACE_FAILED', error.message || 'Não foi possível substituir a mídia.');
    }
  }
  async function deleteMediaAsset(req, res, orgId, assetId) {
    const asset = await get(db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]);
    if (!asset) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    const references = await all(db, 'SELECT DISTINCT playlist_id FROM playlist_items WHERE media_asset_id=?', [assetId]);
    const confirmed = req.body?.confirm === true || String(req.body?.confirm || '').toLowerCase() === 'true';
    if (references.length && !confirmed) return fail(res, 409, 'MEDIA_IN_USE', 'Este arquivo ainda está em uma playlist. Confirme a exclusão para removê-lo também das playlists.', { playlistCount: references.length });
    const storagePath = mediaStoragePath(asset.storage_key);
    const stamp = nowIso();
    await withTransaction(db, async () => {
      if (references.length) {
        await run(db, 'DELETE FROM playlist_items WHERE media_asset_id=?', [assetId]);
        for (const reference of references) await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, reference.playlist_id, orgId]);
      }
      await run(db, 'DELETE FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_DELETED', null, { organizationId: orgId, playlistCount: references.length });
    });
    if (storagePath) await fs.promises.rm(storagePath, { force: true }).catch(() => {});
    return ok(res, { deleted: true, assetId });
  }
  async function duplicateMediaAsset(req, res, orgId, assetId) {
    const source = await get(db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]);
    if (!source) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    const duplicateId = id();
    const parsedName = path.parse(source.original_filename || 'arquivo');
    const duplicateName = `${parsedName.name} (cópia)${parsedName.ext}`.slice(0, 240);
    const extension = path.extname(source.original_filename || source.storage_key).toLowerCase() || mediaExtension(source.mime_type);
    const storageKey = `${orgId}/${duplicateId}${extension}`;
    const sourcePath = isRemoteMediaAsset(source) ? null : mediaStoragePath(source.storage_key);
    const targetPath = sourcePath ? mediaStoragePath(storageKey) : null;
    if (sourcePath && (!fs.existsSync(sourcePath) || !targetPath)) return fail(res, 404, 'MEDIA_NOT_FOUND', 'O arquivo original não está disponível para duplicação.');
    const stamp = nowIso();
    try {
      if (sourcePath) {
        await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
        await fs.promises.copyFile(sourcePath, targetPath);
      }
      await run(db, `INSERT INTO media_assets(id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,remote_source_id,remote_file_id,remote_public_token,schedule_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [duplicateId, orgId, source.folder_id || null, source.source_type, source.media_type, duplicateName, storageKey, source.mime_type, source.size_bytes, source.sha256, source.width, source.height, source.duration, source.remote_source_id || null, source.remote_file_id || null, source.remote_public_token || null, source.schedule_json || null, stamp, stamp]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', duplicateId, 'MEDIA_ASSET_DUPLICATED', source.original_filename, { organizationId: orgId, sourceAssetId: source.id });
      return res.status(201).json({ success: true, asset: mediaPublic(await get(db, 'SELECT * FROM media_assets WHERE id=?', [duplicateId])) });
    } catch (error) {
      if (targetPath) await fs.promises.rm(targetPath, { force: true }).catch(() => {});
      return fail(res, error.statusCode || 500, error.code || 'MEDIA_DUPLICATE_FAILED', error.message || 'Não foi possível duplicar o arquivo.');
    }
  }
  async function importMediaAssetToOrganization(source, orgId, actor) {
    const existing = await get(db, 'SELECT * FROM media_assets WHERE organization_id=? AND sha256=? AND media_type=?', [orgId, source.sha256, source.media_type]);
    if (existing) return existing;
    const sourcePath = mediaStoragePath(source.storage_key);
    if (!sourcePath || !fs.existsSync(sourcePath)) throw Object.assign(new Error('Arquivo de origem não encontrado.'), { statusCode: 404, code: 'MEDIA_NOT_FOUND' });
    const assetId = id();
    const extension = path.extname(source.original_filename || source.storage_key).toLowerCase() || mediaExtension(source.mime_type);
    const storageKey = `${orgId}/${assetId}${extension}`;
    const targetPath = mediaStoragePath(storageKey);
    if (!targetPath) throw Object.assign(new Error('Caminho de mídia inválido.'), { statusCode: 500, code: 'MEDIA_IMPORT_FAILED' });
    await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
    try {
      await fs.promises.copyFile(sourcePath, targetPath);
      const stamp = nowIso();
      await run(db, `INSERT INTO media_assets(id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,created_at,updated_at) VALUES(?, ?, NULL, 'UPLOAD', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [assetId, orgId, source.media_type, source.original_filename, storageKey, source.mime_type, source.size_bytes, source.sha256, source.width || null, source.height || null, source.duration || null, stamp, stamp]);
      await audit(db, actor?.id, actor?.customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_IMPORTED', null, { organizationId: orgId, sourceOrganizationId: source.organization_id, sourceAssetId: source.id });
      return get(db, 'SELECT * FROM media_assets WHERE id=?', [assetId]);
    } catch (error) {
      await fs.promises.rm(targetPath, { force: true }).catch(() => {});
      throw error;
    }
  }
  async function addMediaAssetToPlaylist(req, res, orgId, assetId) {
    let asset = await get(db, 'SELECT * FROM media_assets WHERE id=?', [assetId]);
    if (!asset) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    if (asset.media_type === 'FILE') return fail(res, 400, 'MEDIA_TYPE_NOT_PLAYABLE', 'Este tipo de arquivo pode ser guardado na Biblioteca, mas ainda não pode ser reproduzido em uma playlist.');
    if (asset.organization_id !== orgId) {
      if (req.session.user?.role !== 'SUPER_ADMIN') return fail(res, 403, 'MEDIA_SCOPE_FORBIDDEN', 'Mídia fora do escopo da empresa.');
      try { asset = await importMediaAssetToOrganization(asset, orgId, req.session.user); } catch (error) { return fail(res, error.statusCode || 500, error.code || 'MEDIA_IMPORT_FAILED', error.message || 'Não foi possível importar a mídia.'); }
    }
    const playlistId = clean(req.body.playlistId, 100); const playlist = await get(db, 'SELECT id, name FROM playlists WHERE id=? AND organization_id=? AND status=\'ACTIVE\'', [playlistId, orgId]); if (!playlist) return fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    const existingItem = await get(db, 'SELECT id,zone_id FROM playlist_items WHERE playlist_id=? AND media_asset_id=?', [playlistId, asset.id]);
    const zoneId = await playlistTargetZoneId(orgId, playlistId, req.body.zoneId || req.body.zone_id);
    if (existingItem) {
      if (existingItem.zone_id !== zoneId) {
        const stamp = nowIso();
        await run(db, 'UPDATE playlist_items SET zone_id=?,updated_at=? WHERE id=? AND playlist_id=?', [zoneId, stamp, existingItem.id, playlistId]);
        await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      }
      return ok(res, { attached: false, alreadyAttached: true, playlistId, assetId: asset.id, zoneId });
    }
    const requestedDuration = req.body.durationSeconds ?? req.body.duration_seconds;
    let duration;
    try { duration = normalizePlaylistDuration(asset.media_type, requestedDuration, ['VIDEO', 'AUDIO'].includes(asset.media_type) ? -1 : 10); } catch (error) { return fail(res, error.statusCode || 400, error.code || 'INVALID_DURATION', error.message || 'Duração inválida.'); }
    const stamp = nowIso();
    await withTransaction(db, async () => {
      await run(db, 'UPDATE playlist_items SET sort_order=sort_order+1,updated_at=? WHERE playlist_id=?', [stamp, playlistId]);
      await run(db, 'INSERT INTO playlist_items(id,playlist_id,media_asset_id,sort_order,duration_seconds,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)', [id(), playlistId, asset.id, 0, duration, zoneId, stamp, stamp]);
      await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=?', [stamp, playlistId]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'MEDIA_ASSET_ADDED_TO_PLAYLIST', null, { organizationId: orgId, mediaAssetId: asset.id, sourceMediaAssetId: asset.id === assetId ? null : assetId });
    });
    return ok(res, { playlist: await playlistDetail(orgId, playlistId), importedAssetId: asset.id });
  }
  async function recordPlayback(req, res) {
    const deviceUuid = clean(req.body.deviceUuid, 100);
    const active = await get(db, `SELECT d.device_uuid,t.id AS terminal_id,t.organization_id,t.status AS terminal_status,
      tpa.playlist_id,p.status AS playlist_status
      FROM devices d JOIN terminals t ON t.id=d.terminal_id
      JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.active=1
      JOIN playlists p ON p.id=tpa.playlist_id
      WHERE d.device_uuid=? AND d.status='AUTHORIZED' AND t.status='ACTIVE' AND p.status='ACTIVE'`, [deviceUuid]);
    if (!active) return fail(res, 403, 'PLAYER_NOT_AUTHORIZED', 'Player não está autorizado para registrar reprodução.');
    const playlistItemId = clean(req.body.playlistItemId || req.body.playlist_item_id, 100);
    const mediaAssetId = clean(req.body.mediaAssetId || req.body.media_asset_id, 100);
    let item = await get(db, `SELECT pi.id,pi.media_asset_id,ma.media_type,ma.organization_id
      FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id
      WHERE pi.id=? AND pi.playlist_id=? AND ma.organization_id=?`, [playlistItemId, active.playlist_id, active.organization_id]);
    if (!item && mediaAssetId) item = await get(db, `SELECT pi.id,pi.media_asset_id,ma.media_type,ma.organization_id
      FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id
      WHERE pi.playlist_id=? AND pi.media_asset_id=? AND ma.organization_id=? ORDER BY pi.sort_order,pi.created_at LIMIT 1`, [active.playlist_id, mediaAssetId, active.organization_id]);
    if (!item) return ok(res, { event: null, discarded: true, reason: 'MEDIA_NOT_IN_ACTIVE_PLAYLIST' });
    if (item.media_asset_id !== mediaAssetId) return fail(res, 400, 'PLAYBACK_ITEM_INVALID', 'Conteúdo fora da playlist ativa.');
    const playedAt = req.body.playedAt || req.body.played_at || nowIso(); const parsed = new Date(playedAt);
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() > Date.now() + 5 * 60 * 1000 || parsed.getTime() < Date.now() - 90 * 24 * 60 * 60 * 1000) return fail(res, 400, 'INVALID_PLAYED_AT', 'Horário de reprodução inválido.');
    const requestedDuration = req.body.durationSeconds ?? req.body.duration_seconds;
    const duration = requestedDuration === null || requestedDuration === undefined || requestedDuration === '' ? null : Number(requestedDuration);
    if (duration !== null && (!Number.isFinite(duration) || (duration !== -1 && duration < 0) || duration > 86400)) return fail(res, 400, 'INVALID_DURATION', 'Duração inválida.');
    const clientEventId = clean(req.body.eventId || req.body.clientEventId || req.body.client_event_id, 180) || null;
    if (clientEventId) { const existing = await get(db, 'SELECT * FROM playback_events WHERE client_event_id=?', [clientEventId]); if (existing) return ok(res, { event: existing, duplicate: true }); }
    const eventId = id();
    try {
      await run(db, `INSERT INTO playback_events(id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,played_at,duration_seconds,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`, [eventId, clientEventId, active.organization_id, active.terminal_id, deviceUuid, active.playlist_id, item.id, item.media_asset_id, parsed.toISOString(), duration, nowIso()]);
    } catch (error) { if (String(error.message || '').includes('UNIQUE') && clientEventId) return ok(res, { event: await get(db, 'SELECT * FROM playback_events WHERE client_event_id=?', [clientEventId]), duplicate: true }); throw error; }
    return ok(res, { event: await get(db, 'SELECT * FROM playback_events WHERE id=?', [eventId]) });
  }
  function reportBoundary(value, end = false) {
    if (!value) return null;
    const parsed = String(value).length === 10 ? new Date(`${value}T${end ? '23:59:59.999' : '00:00:00.000'}Z`) : new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  async function playbackReport(orgId, query = {}) {
    const clauses = ['1=1']; const params = [];
    if (orgId) { clauses.push('pe.organization_id=?'); params.push(orgId); }
    const from = reportBoundary(query.from); const to = reportBoundary(query.to, true);
    if (from) { clauses.push('pe.played_at>=?'); params.push(from); }
    if (to) { clauses.push('pe.played_at<=?'); params.push(to); }
    const assetId = clean(query.assetId || query.mediaAssetId, 100); if (assetId) { clauses.push('pe.media_asset_id=?'); params.push(assetId); }
    const terminalId = clean(query.terminalId, 100); if (terminalId) { clauses.push('pe.terminal_id=?'); params.push(terminalId); }
    const playlistId = clean(query.playlistId, 100); if (playlistId) { clauses.push('pe.playlist_id=?'); params.push(playlistId); }
    const where = clauses.join(' AND '); const limit = Math.min(Math.max(Number(query.limit || 200), 1), 1000);
    const summary = await get(db, `SELECT COUNT(*) AS total_plays,COUNT(DISTINCT pe.media_asset_id) AS unique_assets,COUNT(DISTINCT pe.terminal_id) AS unique_terminals,MIN(pe.played_at) AS first_played_at,MAX(pe.played_at) AS last_played_at FROM playback_events pe WHERE ${where}`, params);
    const content = await all(db, `SELECT pe.media_asset_id,ma.original_filename,ma.media_type,COUNT(*) AS play_count,COUNT(DISTINCT pe.terminal_id) AS terminal_count,MIN(pe.played_at) AS first_played_at,MAX(pe.played_at) AS last_played_at
      FROM playback_events pe JOIN media_assets ma ON ma.id=pe.media_asset_id WHERE ${where}
      GROUP BY pe.media_asset_id,ma.original_filename,ma.media_type ORDER BY play_count DESC,last_played_at DESC`, params);
    const events = await all(db, `SELECT pe.id,pe.client_event_id,pe.media_asset_id,ma.original_filename,ma.media_type,pe.playlist_id,p.name AS playlist_name,pe.terminal_id,t.name AS terminal_name,pe.device_uuid,pe.played_at,pe.duration_seconds
      FROM playback_events pe JOIN media_assets ma ON ma.id=pe.media_asset_id JOIN playlists p ON p.id=pe.playlist_id JOIN terminals t ON t.id=pe.terminal_id
      WHERE ${where} ORDER BY pe.played_at DESC LIMIT ?`, [...params, limit]);
    const terminals = await all(db, `SELECT pe.terminal_id, t.name AS terminal_name, COUNT(*) AS play_count, MIN(pe.played_at) AS first_played_at, MAX(pe.played_at) AS last_played_at
      FROM playback_events pe JOIN terminals t ON t.id=pe.terminal_id WHERE ${where} GROUP BY pe.terminal_id,t.name ORDER BY play_count DESC`, params);
    return { summary: { ...summary, total_plays: Number(summary?.total_plays || 0), unique_assets: Number(summary?.unique_assets || 0), unique_terminals: Number(summary?.unique_terminals || 0) }, content, events, terminals, filters: { from, to, assetId: assetId || null, terminalId: terminalId || null, playlistId: playlistId || null } };
  }
  async function assignTerminalPlaylist(req, orgId, terminal, playlistId, stamp) {
    await run(db, 'UPDATE terminal_playlist_assignments SET active=0 WHERE terminal_id=? AND organization_id=? AND active=1', [terminal.id, orgId]);
    if (playlistId) await run(db, 'INSERT INTO terminal_playlist_assignments(id,organization_id,terminal_id,playlist_id,assigned_at,assigned_by,active) VALUES(?,?,?,?,?,?,1)', [id(), orgId, terminal.id, playlistId, stamp, req.session.user.id]);
    await audit(db, req.session.user.id, terminal.customer_id, 'TERMINAL', terminal.id, playlistId ? 'TERMINAL_PLAYLIST_ASSIGNED' : 'TERMINAL_PLAYLIST_UNASSIGNED', null, { organizationId: orgId, playlistId });
  }
  async function terminalGroups(orgId) {
    const groups = await all(db, `SELECT g.id,g.name,g.playlist_id,p.name AS playlist_name FROM terminal_groups g LEFT JOIN playlists p ON p.id=g.playlist_id WHERE g.organization_id=? ORDER BY g.name`, [orgId]);
    const members = await all(db, 'SELECT m.group_id,m.terminal_id FROM terminal_group_members m JOIN terminal_groups g ON g.id=m.group_id WHERE g.organization_id=? ORDER BY m.rowid', [orgId]);
    return groups.map((group) => ({ ...group, terminal_ids: members.filter((member) => member.group_id === group.id).map((member) => member.terminal_id) }));
  }
  async function saveTerminalGroup(req, res, orgId, groupId = null) {
    if (groupId && !(await get(db, 'SELECT id FROM terminal_groups WHERE id=? AND organization_id=?', [groupId, orgId]))) return fail(res, 404, 'GROUP_NOT_FOUND', 'Grupo não encontrado.');
    const name = clean(req.body.name, 80);
    if (!name) return fail(res, 400, 'INVALID_GROUP', 'Informe o nome do grupo.');
    const terminalIds = [...new Set((Array.isArray(req.body.terminalIds) ? req.body.terminalIds : []).map((value) => clean(value, 100)).filter(Boolean))];
    const terminals = [];
    for (const terminalId of terminalIds) {
      const terminal = await get(db, "SELECT t.*, c.id AS customer_id FROM terminals t JOIN customers c ON c.id=t.customer_id WHERE t.id=? AND t.organization_id=? AND t.status!='INACTIVE'", [terminalId, orgId]);
      if (!terminal) return fail(res, 400, 'INVALID_GROUP_TERMINAL', 'Uma das telas escolhidas não está disponível.');
      terminals.push(terminal);
    }
    const playlistId = clean(req.body.playlistId, 100) || null;
    if (playlistId && !(await get(db, "SELECT id FROM playlists WHERE id=? AND organization_id=? AND status='ACTIVE'", [playlistId, orgId]))) return fail(res, 403, 'PLAYLIST_SCOPE_FORBIDDEN', 'Playlist fora do escopo do grupo.');
    const stamp = nowIso();
    const savedId = groupId || id();
    await withTransaction(db, async () => {
      if (groupId) await run(db, 'UPDATE terminal_groups SET name=?,playlist_id=?,updated_at=? WHERE id=?', [name, playlistId, stamp, savedId]);
      else await run(db, 'INSERT INTO terminal_groups(id,organization_id,name,playlist_id,created_at,updated_at) VALUES(?,?,?,?,?,?)', [savedId, orgId, name, playlistId, stamp, stamp]);
      await run(db, 'DELETE FROM terminal_group_members WHERE group_id=?', [savedId]);
      for (const terminal of terminals) {
        await run(db, 'INSERT OR REPLACE INTO terminal_group_members(terminal_id,group_id) VALUES(?,?)', [terminal.id, savedId]);
        // Sem playlist escolhida, cada tela continua com o que já estava passando.
        if (playlistId) await assignTerminalPlaylist(req, orgId, terminal, playlistId, stamp);
      }
      await audit(db, req.session.user.id, req.session.user.customerId, 'TERMINAL_GROUP', savedId, 'TERMINAL_GROUP_SAVED', null, { organizationId: orgId, terminals: terminals.length, playlistId });
    });
    return ok(res, { group: (await terminalGroups(orgId)).find((group) => group.id === savedId) });
  }
  async function deleteTerminalGroup(req, res, orgId, groupId) {
    if (!(await get(db, 'SELECT id FROM terminal_groups WHERE id=? AND organization_id=?', [groupId, orgId]))) return fail(res, 404, 'GROUP_NOT_FOUND', 'Grupo não encontrado.');
    await withTransaction(db, async () => {
      await run(db, 'DELETE FROM terminal_group_members WHERE group_id=?', [groupId]);
      await run(db, 'DELETE FROM terminal_groups WHERE id=?', [groupId]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'TERMINAL_GROUP', groupId, 'TERMINAL_GROUP_DELETED', null, { organizationId: orgId });
    });
    return ok(res, { deleted: true });
  }
  async function terminalAssignment(req, res, orgId, terminalId) {
    const terminal = await get(db, 'SELECT t.*, c.id AS customer_id FROM terminals t JOIN customers c ON c.id=t.customer_id WHERE t.id=? AND t.organization_id=?', [terminalId, orgId]);
    if (!terminal) return fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
    const playlistId = clean(req.body.playlistId, 100) || null;
    if (playlistId) {
      const playlist = await get(db, 'SELECT id FROM playlists WHERE id=? AND organization_id=? AND status=\'ACTIVE\'', [playlistId, orgId]);
      if (!playlist) return fail(res, 403, 'PLAYLIST_SCOPE_FORBIDDEN', 'Playlist fora do escopo da tela.');
    }
    const stamp = nowIso();
    await withTransaction(db, async () => { await assignTerminalPlaylist(req, orgId, terminal, playlistId, stamp); });
    return ok(res, { assignment: playlistId ? await get(db, `SELECT tpa.*, p.name AS playlist_name FROM terminal_playlist_assignments tpa JOIN playlists p ON p.id=tpa.playlist_id WHERE tpa.terminal_id=? AND tpa.active=1`, [terminalId]) : null });
  }
  async function saveTerminalLocation(req, res, orgId, terminalId) {
    const terminal = await get(db, 'SELECT * FROM terminals WHERE id=? AND organization_id=?', [terminalId, orgId]); if (!terminal) return fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
    const label = clean(req.body.locationLabel ?? req.body.location_label, 180) || null;
    const latitude = req.body.latitude === null || req.body.latitude === '' || req.body.latitude === undefined ? null : Number(req.body.latitude);
    const longitude = req.body.longitude === null || req.body.longitude === '' || req.body.longitude === undefined ? null : Number(req.body.longitude);
    if ((latitude === null) !== (longitude === null) || (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180))) return fail(res, 400, 'INVALID_LOCATION', 'Latitude e longitude inválidas.');
    const normalizedLatitude = latitude === null ? null : Number(latitude.toFixed(6));
    const normalizedLongitude = longitude === null ? null : Number(longitude.toFixed(6));
    const stamp = nowIso(); await run(db, 'UPDATE terminals SET location_label=?,latitude=?,longitude=?,location_updated_at=?,location_source=?,updated_at=? WHERE id=? AND organization_id=?', [label, normalizedLatitude, normalizedLongitude, normalizedLatitude === null ? null : stamp, normalizedLatitude === null ? null : 'MANUAL', stamp, terminalId, orgId]);
    await audit(db, req.session.user.id, terminal.customer_id, 'TERMINAL', terminalId, 'TERMINAL_LOCATION_UPDATED', null, { organizationId: orgId, latitude: normalizedLatitude, longitude: normalizedLongitude, label });
    return ok(res, { terminal: await get(db, 'SELECT * FROM terminals WHERE id=?', [terminalId]) });
  }
  function organizationPathMiddleware(parameter = 'orgId') { return (req, res, next) => requireManageableOrganization(db, parameter)(req, res, () => req.session.user?.role === 'SUPER_ADMIN' ? next() : requireOrganizationRole('ADMIN', 'EDITOR')(req, res, next)); }

  async function newsData(orgId, search = '') {
    const query = clean(search, 160);
    const where = ['n.organization_id=?'];
    const params = [orgId];
    if (query) {
      const pattern = `%${query}%`;
      where.push('(n.name LIKE ? COLLATE NOCASE OR n.title LIKE ? COLLATE NOCASE OR s.name LIKE ? COLLATE NOCASE)');
      params.push(pattern, pattern, pattern);
    }
    const rawRows = await all(db, 'SELECT n.*, s.name AS source_name FROM news_items n LEFT JOIN external_content_sources s ON s.id=n.source_id WHERE ' + where.join(' AND ') + ' ORDER BY n.favorite DESC, n.updated_at DESC', params);
    // A listagem precisa responder com os metadados já salvos. A reparação de
    // renders legados fica para o fluxo de playlist/summary, evitando que a
    // abertura de Notícias baixe RSS e gere PNGs antes de mostrar a tela.
    const rows = rawRows;
    const [media, external] = await Promise.all([
      mediaAssetsByIds(orgId, rows.map((row) => row.logo_asset_id).filter(Boolean)),
      Promise.all([
        all(db, 'SELECT * FROM external_content_folders WHERE organization_id=? ORDER BY name COLLATE NOCASE', [orgId]),
        all(db, 'SELECT s.*, f.name AS folder_name FROM external_content_sources s LEFT JOIN external_content_folders f ON f.id=s.folder_id WHERE s.organization_id=? ORDER BY COALESCE(f.name, \'\'), s.name COLLATE NOCASE', [orgId])
      ])
    ]);
    return {
      templates: NEWS_CREATION_TEMPLATES,
      news: rows.map(publicNews),
      assets: media.filter((asset) => !rows.some((row) => row.rendered_asset_id === asset.id)).map((asset) => mediaPublic(asset)),
      externalFolders: external[0],
      externalSources: external[1],
      search: query
    };
  }
  async function newsEditorData(orgId, newsId = '') {
    const selectedId = clean(newsId, 100);
    const rows = selectedId
      ? await all(db, 'SELECT n.*, s.name AS source_name FROM news_items n LEFT JOIN external_content_sources s ON s.id=n.source_id WHERE n.organization_id=? AND n.id=?', [orgId, selectedId])
      : [];
    const logoIds = rows.map((row) => row.logo_asset_id).filter(Boolean);
    const [assets, external] = await Promise.all([
      mediaAssetsByIds(orgId, logoIds),
      Promise.all([
        all(db, 'SELECT * FROM external_content_folders WHERE organization_id=? ORDER BY name COLLATE NOCASE', [orgId]),
        all(db, 'SELECT s.*, f.name AS folder_name FROM external_content_sources s LEFT JOIN external_content_folders f ON f.id=s.folder_id WHERE s.organization_id=? ORDER BY COALESCE(f.name, \'\'), s.name COLLATE NOCASE', [orgId])
      ])
    ]);
    return {
      templates: selectedId ? NEWS_TEMPLATES : NEWS_CREATION_TEMPLATES,
      news: rows.map(publicNews),
      assets: assets.map((asset) => mediaPublic(asset)),
      externalFolders: external[0],
      externalSources: external[1]
    };
  }
  function newsHex(value, fallback) {
    return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value).toUpperCase() : fallback;
  }
  function newsXml(value) {
    return String(value || '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);
  }
  function newsLines(value, maxChars = 44, maxLines = 3) {
    const words = String(value || '').trim().split(/\s+/).filter(Boolean), lines = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? current + ' ' + word : word;
      if (current && candidate.length > maxChars && lines.length < maxLines - 1) { lines.push(current); current = word; } else current = candidate;
    }
    if (current) lines.push(current);
    if (lines.length > maxLines) lines.splice(maxLines - 1, 1, lines[maxLines - 1] + '…');
    return lines.slice(0, maxLines);
  }
  function newsTitleLayout(value, requestedSize, charsBase = 36) {
    const title = String(value || '').trim();
    const numericRequestedSize = Number(requestedSize);
    let fontSize = Number.isFinite(numericRequestedSize) ? Math.max(24, Math.min(96, Math.round(numericRequestedSize))) : newsFontSize(requestedSize);
    const minimumChars = charsBase < 36 ? 22 : 30;
    let maxChars = Math.max(minimumChars, Math.round(charsBase * 38 / fontSize));
    let lines = newsLines(title, maxChars, 3);
    while (fontSize > 24 && lines.some(line => line.length > maxChars)) {
      fontSize -= 1;
      maxChars = Math.max(minimumChars, Math.round(charsBase * 38 / fontSize));
      lines = newsLines(title, maxChars, 3);
    }
    if (lines.some(line => line.length > maxChars)) {
      lines = lines.map((line, index) => index === lines.length - 1 && line.length > maxChars ? line.slice(0, Math.max(1, maxChars - 1)).trimEnd() + '…' : line);
    }
    return { fontSize, maxChars, lines };
  }
  function newsFont(value) {
    const fonts = ['Arial', 'Roboto', 'Georgia', 'Trebuchet MS', 'Verdana'], candidate = clean(value, 40);
    return fonts.includes(candidate) ? candidate : 'Arial';
  }
  function newsFontSize(value) {
    const candidate = Number(value);
    return Number.isInteger(candidate) && candidate >= 24 && candidate <= 56 ? candidate : 38;
  }
  function newsSourceFontSize(value) {
    const candidate = Number(value);
    return Number.isInteger(candidate) && candidate >= 8 && candidate <= 30 ? candidate : 15;
  }
  function newsLogoSize(value) {
    const candidate = Number(value);
    return Number.isInteger(candidate) && candidate >= 32 && candidate <= 112 ? candidate : 48;
  }
  function newsQrSize(value, fallback = 138) {
    const candidate = Number(value);
    return Number.isInteger(candidate) && candidate >= 64 && candidate <= 240 ? candidate : fallback;
  }
  function validExternalUrl(value) {
    try { const parsed = new URL(String(value || '').trim()); return ['http:', 'https:'].includes(parsed.protocol) ? parsed.toString() : null; } catch (_) { return null; }
  }
  function newsDecodeXml(value) {
    return String(value || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
      .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  }
  function newsStripHtml(value) {
    return newsDecodeXml(value).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function newsXmlTag(block, tags) {
    for (const tag of tags) {
      const escapedTag = String(tag).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = String(block || '').match(new RegExp('<' + escapedTag + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + escapedTag + '>', 'i'));
      const value = newsStripHtml(match?.[1]);
      if (value) return value;
    }
    return '';
  }
  function newsXmlAttribute(block, tagPattern, attribute = 'url') {
    const escapedAttribute = String(attribute).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = String(block || '').match(new RegExp(`<${tagPattern}\\b[^>]*\\b${escapedAttribute}\\s*=\\s*["']([^"']+)["'][^>]*>`, 'i'));
    return newsDecodeXml(match?.[1] || '').trim();
  }
  function newsFeedEntries(xml, limit = 20) {
    const pattern = /<item\b[^>]*>[\s\S]*?<\/item\s*>|<entry\b[^>]*>[\s\S]*?<\/entry\s*>/gi;
    return [...String(xml || '').matchAll(pattern)].map((match) => match[0]).slice(0, limit);
  }
  function firstNewsFeedEntry(xml) { return newsFeedEntries(xml, 1)[0] || ''; }
  function newsFeedLink(block, sourceUrl) {
    const links = String(block || '').match(/<link\b[^>]*>[\s\S]*?<\/link\s*>/gi) || [];
    for (const linkTag of links) {
      const href = newsXmlAttribute(linkTag, 'link', 'href') || newsStripHtml(linkTag.replace(/^<link\b[^>]*>/i, '').replace(/<\/link\s*>$/i, ''));
      const rel = (linkTag.match(/\brel\s*=\s*["']([^"']+)["']/i)?.[1] || '').toLowerCase();
      if (rel === 'enclosure') continue;
      const resolved = validExternalUrl(href) || (() => { try { return new URL(href, sourceUrl).toString(); } catch (_) { return null; } })();
      if (resolved) return resolved;
    }
    const selfClosingLinks = String(block || '').match(/<link\b[^>]*\/\s*>/gi) || [];
    for (const linkTag of selfClosingLinks) {
      const rel = (linkTag.match(/\brel\s*=\s*["']([^"']+)["']/i)?.[1] || '').toLowerCase();
      if (rel === 'enclosure') continue;
      const href = newsXmlAttribute(linkTag, 'link', 'href');
      const resolved = validExternalUrl(href) || (() => { try { return new URL(href, sourceUrl).toString(); } catch (_) { return null; } })();
      if (resolved) return resolved;
    }
    const identifier = newsXmlTag(block, ['guid', 'id']);
    if (validExternalUrl(identifier)) return validExternalUrl(identifier);
    return validExternalUrl(sourceUrl);
  }
  function parseNewsFeedEntry(entry, sourceUrl, fallbackTitle) {
    const title = clean(newsXmlTag(entry, ['title']) || fallbackTitle || 'Notícia do canal', 240);
    const xmlDate = newsXmlTag(entry, ['pubDate', 'published', 'updated', 'dc:date', 'date']);
    const parsedDate = xmlDate && !Number.isNaN(Date.parse(xmlDate)) ? new Date(xmlDate).toISOString() : null;
    const imageCandidates = [
      newsXmlAttribute(entry, 'media:(?:content|thumbnail)'),
      newsXmlAttribute(entry, 'enclosure'),
      newsXmlTag(entry, ['image:url', 'media:content', 'media:thumbnail']),
      (entry.match(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/i)?.[1] || '')
    ];
    let imageUrl = null;
    for (const candidate of imageCandidates) {
      const rawCandidate = String(candidate || '').trim();
      if (!rawCandidate) continue;
      const resolved = validExternalUrl(rawCandidate) || (() => { try { return new URL(rawCandidate, sourceUrl).toString(); } catch (_) { return null; } })();
      if (resolved) { imageUrl = resolved; break; }
    }
    return { title, subtitle: null, imageUrl, articleUrl: newsFeedLink(entry, sourceUrl), updatedAt: parsedDate };
  }
  function parseNewsFeed(xml, sourceUrl, fallbackTitle) {
    const entries = newsFeedEntries(xml);
    const channelXml = String(xml || '').replace(/<item\b[^>]*>[\s\S]*?<\/item\s*>|<entry\b[^>]*>[\s\S]*?<\/entry\s*>/gi, '');
    const channelDateValue = newsXmlTag(channelXml, ['lastBuildDate', 'updated', 'pubDate', 'dc:date', 'date']);
    const channelUpdatedAt = channelDateValue && !Number.isNaN(Date.parse(channelDateValue)) ? new Date(channelDateValue).toISOString() : null;
    if (!entries.length) return { title: clean(fallbackTitle, 240) || 'Notícia do canal', subtitle: null, imageUrl: null, articleUrl: validExternalUrl(sourceUrl), updatedAt: channelUpdatedAt, items: [] };
    const items = entries.map((entry) => parseNewsFeedEntry(entry, sourceUrl, fallbackTitle));
    return { ...items[0], articleUrl: items[0].articleUrl || validExternalUrl(sourceUrl), updatedAt: items[0].updatedAt || channelUpdatedAt, channelUpdatedAt, items };
  }
  async function fetchExternalText(sourceUrl) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    try {
      const response = await externalFetch(sourceUrl, { signal: controller.signal, headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.8', 'User-Agent': 'TecPlay RSS reader' } });
      if (!response.ok) return '';
      const contentLength = Number(response.headers.get('content-length') || 0);
      if (contentLength > 2 * 1024 * 1024) return '';
      return (await response.text()).slice(0, 2 * 1024 * 1024);
    } catch (_) { return ''; } finally { clearTimeout(timeout); }
  }
  async function loadExternalSourceContent(source) {
    const fallbackTitle = clean(source?.name, 240) || 'Notícia do canal';
    if (!source?.url) return { title: fallbackTitle, subtitle: null, imageUrl: null, articleUrl: null, items: [] };
    const cacheKey = `${source.id || ''}:${source.updated_at || ''}:${source.url}`;
    const cached = externalContentCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return { ...cached.content, items: cached.content.items.map((item) => ({ ...item })) };
    let pending = externalContentPending.get(cacheKey);
    if (!pending) {
      pending = (async () => {
        const xml = await fetchExternalText(source.url);
        const content = parseNewsFeed(xml, source.url, fallbackTitle);
        externalContentCache.set(cacheKey, { content, expiresAt: Date.now() + (content.items.length ? 45_000 : 8_000) });
        while (externalContentCache.size > 100) externalContentCache.delete(externalContentCache.keys().next().value);
        return content;
      })().finally(() => externalContentPending.delete(cacheKey));
      externalContentPending.set(cacheKey, pending);
    }
    const content = await pending;
    return { ...content, items: content.items.map((item) => ({ ...item })) };
  }
  async function downloadNewsImageAsset(imageUrl) {
    const sourceUrl = validExternalUrl(imageUrl);
    if (!sourceUrl) return null;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    try {
      const response = await externalFetch(sourceUrl, { signal: controller.signal, headers: { Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*;q=0.8', 'User-Agent': 'TecPlay RSS reader' } });
      if (!response.ok) return null;
      const contentLength = Number(response.headers.get('content-length') || 0);
      if (contentLength > 8 * 1024 * 1024) return null;
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length > 8 * 1024 * 1024) return null;
      const metadata = await sharp(buffer).metadata();
      const contentTypeByFormat = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', heif: 'image/avif' };
      const contentType = contentTypeByFormat[metadata.format] || contentTypeByFormat[String(metadata.mediaType || '').replace(/^image\//, '')] || null;
      if (!contentType) return null;
      return { buffer, contentType };
    } catch (_) { return null; } finally { clearTimeout(timeout); }
  }
  async function loadExternalPreviewImage(source, imageIndex, imageUrl, quality = 'thumbnail') {
    const highQuality = quality === 'full';
    const cacheKey = `${source.id}:${source.updated_at || ''}:${imageIndex}:${highQuality ? 'full' : 'thumbnail'}:${imageUrl}`;
    const cached = externalPreviewImageCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.image;
    let pending = externalPreviewImagePending.get(cacheKey);
    if (!pending) {
      pending = (async () => {
        const asset = await downloadNewsImageAsset(imageUrl);
        if (!asset) return null;
        try {
          const buffer = await sharp(asset.buffer).resize({ width: highQuality ? 1920 : 640, height: highQuality ? 1080 : 360, fit: 'cover', withoutEnlargement: true }).webp({ quality: highQuality ? 92 : 78 }).toBuffer();
          const image = { buffer, contentType: 'image/webp' };
          externalPreviewImageCache.set(cacheKey, { image, expiresAt: Date.now() + 300_000 });
          while (externalPreviewImageCache.size > 128) externalPreviewImageCache.delete(externalPreviewImageCache.keys().next().value);
          return image;
        } catch (_) { return null; }
      })().finally(() => externalPreviewImagePending.delete(cacheKey));
      externalPreviewImagePending.set(cacheKey, pending);
    }
    return pending;
  }
  async function downloadNewsImage(imageUrl) {
    const asset = await downloadNewsImageAsset(imageUrl);
    return asset?.buffer || null;
  }
  async function createNewsQrCode(url, type = 'buffer') {
    const targetUrl = validExternalUrl(url);
    if (!targetUrl) return null;
    try {
      return type === 'dataUrl'
        ? await QRCode.toDataURL(targetUrl, { errorCorrectionLevel: 'M', margin: 1, width: 240, color: { dark: '#111827', light: '#FFFFFF' } })
        : await QRCode.toBuffer(targetUrl, { errorCorrectionLevel: 'M', margin: 1, width: 220, color: { dark: '#111827', light: '#FFFFFF' } });
    } catch (_) { return null; }
  }
  function newsStoredConfig(row) {
    try { const value = JSON.parse(row?.config_json || '{}'); return value && typeof value === 'object' ? value : {}; } catch (_) { return {}; }
  }
  function normalizeNewsLayout(value) {
    let candidate = value;
    if (typeof candidate === 'string') {
      try { candidate = JSON.parse(candidate); } catch (_) { candidate = null; }
    }
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return null;
    const layout = {};
    for (const key of ['title', 'source', 'qr', 'logo', 'globe', 'phone', 'sport', 'date']) {
      const position = candidate[key];
      if (!position || typeof position !== 'object') continue;
      const x = Number(position.x), y = Number(position.y), width = Number(position.width), scale = Number(position.scale);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const normalized = { x: Math.max(0, Math.min(100, x)), y: Math.max(0, Math.min(100, y)) };
      if (Number.isFinite(width) && width > 0) normalized.width = Math.max(1, Math.min(100, width));
      if (['title', 'source'].includes(key) && Number.isFinite(scale) && scale > 0) normalized.scale = Math.max(.35, Math.min(2.5, scale));
      if (position.hidden === true) normalized.hidden = true;
      layout[key] = normalized;
    }
    Object.keys(candidate).filter((key) => /^textBox[1-9][0-9]*$/.test(key)).slice(0, 12).forEach((key) => {
      const box = candidate[key];
      if (!box || typeof box !== 'object') return;
      const x = Number(box.x), y = Number(box.y), width = Number(box.width), scale = Number(box.scale);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      layout[key] = {
        x: Math.max(0, Math.min(100, x)),
        y: Math.max(0, Math.min(100, y)),
        width: Number.isFinite(width) && width > 0 ? Math.max(4, Math.min(90, width)) : 28,
        scale: Number.isFinite(scale) && scale > 0 ? Math.max(.35, Math.min(2.5, scale)) : 1,
        text: clean(box.text, 240),
        binding: ['free', 'source', 'title', 'subtitle'].includes(box.binding) ? box.binding : 'free',
        ...(box.hidden === true ? { hidden: true } : {})
      };
    });
    return Object.keys(layout).length ? layout : null;
  }
  async function newsAssetForOrganization(orgId, assetId) {
    if (!assetId) return null;
    const asset = await get(db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]);
    if (!asset || asset.media_type !== 'IMAGE') throw Object.assign(new Error('Selecione uma imagem válida da biblioteca.'), { statusCode: 400, code: 'NEWS_IMAGE_REQUIRED' });
    return asset;
  }
  async function renderNewsImage(fields) {
    const dimensions = newsRenderDimensions(fields.templateKey), width = dimensions.width, height = dimensions.height, vertical = isVerticalNewsTemplate(fields.templateKey), family = newsTemplateFamily(fields.templateKey), backgroundColor = '#0B1320', composites = [];
    if (fields.rssImageBuffer) composites.push({ input: await sharp(fields.rssImageBuffer).resize(width, height, { fit: 'cover' }).toBuffer(), left: 0, top: 0 });
    const accent = newsHex(fields.accentColor, '#70B300'), textColor = newsHex(fields.textColor, '#FFFFFF'), titleColor = newsHex(fields.titleColor, textColor), sourceColor = newsHex(fields.sourceColor, textColor);
    const svgFont = newsXml(fields.fontFamily === 'Georgia' ? "Georgia, 'DejaVu Serif', serif" : `${fields.fontFamily || 'Arial'}, 'DejaVu Sans', 'Liberation Sans', sans-serif`);
    const date = new Date(fields.newsDate || Date.now()), safeDate = Number.isNaN(date.getTime()) ? new Date() : date, month = NEWS_MONTHS[safeDate.getUTCMonth()] || 'JAN', day = String(safeDate.getUTCDate()).padStart(2, '0');
    const layout = normalizeNewsLayout(fields.layout) || {};
    const sourceScale = Number.isFinite(Number(layout.source?.scale)) ? Math.max(.35, Math.min(2.5, Number(layout.source.scale))) : 1;
    const proportionalScale = Math.max(.5, Math.min(2.5, (newsSourceFontSize(fields.sourceFontSize) / 15) * sourceScale));
    const titleScale = Number.isFinite(Number(layout.title?.scale)) ? Math.max(.35, Math.min(2.5, Number(layout.title.scale))) : 1;
    const titleLayout = newsTitleLayout(fields.title, Number(fields.fontSize) * titleScale * proportionalScale, vertical ? 28 : 36);
    const titleX = layout.title ? Math.round((layout.title.x / 100) * width) : vertical ? 150 : 300;
    const titleMaxWidth = Math.max(200, width - titleX - 24);
    const adjustedCharsBase = Math.max(18, Math.round((vertical ? 28 : 36) * (titleMaxWidth / (vertical ? 546 : 956))));
    if (adjustedCharsBase !== (vertical ? 28 : 36)) Object.assign(titleLayout, newsTitleLayout(fields.title, Number(fields.fontSize) * titleScale * proportionalScale, adjustedCharsBase));
    const titleLineGap = Math.round(titleLayout.fontSize * 1.1);
    const titleBaseline = layout.title ? Math.round((layout.title.y / 100) * height + titleLayout.fontSize * .95) : vertical ? height - 138 : 568;
    const maxBottom = height - 20;
    const titleBottom = titleBaseline + (titleLayout.lines.length - 1) * titleLineGap + Math.round(titleLayout.fontSize * .25);
    const safeTitleBaseline = titleBottom > maxBottom ? Math.max(titleLayout.fontSize + 12, titleBaseline - (titleBottom - maxBottom)) : titleBaseline;
    const titleMarkup = layout.title?.hidden ? '' : titleLayout.lines.map((line, index) => '<text x="' + titleX + '" y="' + (safeTitleBaseline + index * titleLineGap) + '" fill="' + titleColor + '" font-family="' + svgFont + '" font-size="' + titleLayout.fontSize + '" font-weight="700">' + newsXml(line) + '</text>').join('');
    const subtitle = String(fields.subtitle || '').trim();
    const subtitleMarkup = subtitle ? '<text x="' + (vertical ? 150 : 300) + '" y="' + (vertical ? height - 32 : 690) + '" fill="' + titleColor + '" opacity=".82" font-family="' + svgFont + '" font-size="20">' + newsXml(newsLines(subtitle, vertical ? 28 : 48, 1)[0]) + '</text>' : '';
    const source = String(fields.sourceLabel || 'Fonte externa').trim();
    // O QR Code tem escala própria e mantém o tamanho solicitado mesmo quando
    // a fonte ou o título são ampliados.
    const qrSize = layout.qr?.width ? newsQrSize(Math.round((layout.qr.width / 100) * width), 138) : newsQrSize(Number(fields.qrSize || 138), 138);
    const qrPosition = layout.qr ? { x: Math.round((layout.qr.x / 100) * width), y: Math.round((layout.qr.y / 100) * height), width: qrSize } : family !== 'standard' ? { x: width - qrSize - 28, y: vertical ? Math.round(height * .055) : 18, width: qrSize } : vertical ? { x: width - qrSize - 28, y: Math.round(height * .08), width: qrSize } : { x: 125, y: 530, width: qrSize };
    const qrScale = qrPosition.width / 138, qrImageSize = Math.max(40, Math.round(130 * qrScale));
    const qrVisible = Boolean(fields.rssQrCodeBuffer && !layout.qr?.hidden);
    const qrMarkup = qrVisible ? '<rect x="' + qrPosition.x + '" y="' + qrPosition.y + '" width="' + qrPosition.width + '" height="' + Math.round(24 * qrScale) + '" rx="' + Math.max(2, Math.round(5 * qrScale)) + '" fill="' + accent + '" opacity=".94"/><text x="' + Math.round(qrPosition.x + qrPosition.width / 2) + '" y="' + Math.round(qrPosition.y + 17 * qrScale) + '" text-anchor="middle" textLength="' + Math.round(116 * qrScale) + '" lengthAdjust="spacingAndGlyphs" fill="#07100A" font-family="' + svgFont + '" font-size="' + Math.max(7, Math.round(12 * qrScale)) + '" font-weight="700">SAIBA MAIS</text><rect x="' + Math.round(qrPosition.x + 2 * qrScale) + '" y="' + Math.round(qrPosition.y + 28 * qrScale) + '" width="' + Math.round(134 * qrScale) + '" height="' + Math.round(145 * qrScale) + '" rx="' + Math.max(2, Math.round(5 * qrScale)) + '" fill="#FFFFFF" opacity=".98"/>' : '';
    const renderedSourceFontSize = Math.max(8, Math.min(56, Math.round(newsSourceFontSize(fields.sourceFontSize) * sourceScale)));
    const sourcePosition = layout.source ? { x: Math.round((layout.source.x / 100) * width), y: Math.round((layout.source.y / 100) * height) } : null;
    const sourceX = sourcePosition ? sourcePosition.x : vertical ? width - 28 : 1230;
    const sourceY = sourcePosition ? sourcePosition.y + renderedSourceFontSize : vertical ? height - 300 : 538;
    const sourceAnchor = sourcePosition ? 'start' : 'end';
    const sourceMarkup = layout.source?.hidden ? '' : '<text x="' + sourceX + '" y="' + sourceY + '" text-anchor="' + sourceAnchor + '" fill="' + sourceColor + '" font-family="' + svgFont + '" font-size="' + renderedSourceFontSize + '" font-weight="700">' + newsXml('Fonte: ' + source) + '</text>';
    const globePosition = layout.globe ? { x: Math.round((layout.globe.x / 100) * width), y: Math.round((layout.globe.y / 100) * height), width: Math.round(((layout.globe.width || 4.16) / 100) * width) } : vertical ? { x: 26, y: 26, width: 56 } : { x: 19, y: 12, width: 44 };
    const globeMarkup = layout.globe?.hidden ? '' : '<g transform="translate(' + globePosition.x + ' ' + globePosition.y + ') scale(' + (globePosition.width / 44).toFixed(4) + ')"><circle cx="22" cy="22" r="20" fill="none" stroke="#F6FFF7" stroke-width="4"/><path d="M0 22h44M22 0c-7 6-10 14-10 22s3 16 10 22M22 0c7 6 10 14 10 22s-3 16-10 22M5 10c10 4 24 4 34 0M5 34c10-4 24-4 34 0" fill="none" stroke="#F6FFF7" stroke-width="2" opacity=".96"/></g>';
    const datePosition = layout.date ? { x: Math.round((layout.date.x / 100) * width), y: Math.round((layout.date.y / 100) * height), width: Math.round(((layout.date.width || 6.4) / 100) * width) } : vertical ? { x: 0, y: height - 115, width: 96 } : { x: 0, y: 625, width: 82 };
    const safeDateY = Math.max(12, Math.min(height - Math.round(68 * (datePosition.width / 82)) - 10, datePosition.y));
    const dateMarkup = layout.date?.hidden ? '' : '<g transform="translate(' + datePosition.x + ' ' + safeDateY + ') scale(' + (datePosition.width / 82).toFixed(4) + ')"><text x="41" y="16" text-anchor="middle" fill="#F6FFF7" font-family="' + svgFont + '" font-size="25" font-weight="800">' + newsXml(month) + '</text><text x="41" y="58" text-anchor="middle" fill="#F6FFF7" font-family="' + svgFont + '" font-size="34" font-weight="800">' + newsXml(day) + '</text></g>';
    const additionalElementMarkup = ['phone', 'sport'].map((key) => {
      if (!layout[key] || layout[key].hidden) return '';
      const position = layout[key] || { x: 12, y: key === 'phone' ? 24 : 36, width: 7 };
      const x = Math.round((position.x / 100) * width), y = Math.round((position.y / 100) * height), size = Math.max(28, Math.round(((position.width || 7) / 100) * width));
      const glyph = key === 'phone' ? '☎' : '⚽';
      return '<g transform="translate(' + x + ' ' + y + ')"><rect width="' + size + '" height="' + size + '" rx="' + Math.max(5, Math.round(size * .14)) + '" fill="' + accent + '" fill-opacity=".82" stroke="#FFFFFF" stroke-opacity=".72" stroke-width="2"/><text x="' + Math.round(size / 2) + '" y="' + Math.round(size * .68) + '" text-anchor="middle" fill="#FFFFFF" font-family="Arial" font-size="' + Math.round(size * .58) + '">' + glyph + '</text></g>';
    }).join('');
    const textBoxMarkup = Object.keys(layout).filter((key) => /^textBox[1-9][0-9]*$/.test(key) && !layout[key]?.hidden).map((key) => {
      const box = layout[key], binding = box.binding || 'free';
      const value = binding === 'source' ? 'Fonte: ' + source : binding === 'title' ? fields.title : binding === 'subtitle' ? (subtitle || fields.title) : (box.text || 'Caixa de texto');
      const boxX = Math.round((box.x / 100) * width), boxY = Math.round((box.y / 100) * height), boxWidth = Math.max(120, Math.round(((box.width || 38) / 100) * width)), fontSize = Math.max(12, Math.min(72, Math.round(28 * (box.scale || 1))));
      const lines = newsLines(value, Math.max(12, Math.round(boxWidth / Math.max(8, fontSize * .55))), 4);
      return lines.map((line, index) => '<text x="' + boxX + '" y="' + (boxY + fontSize + index * Math.round(fontSize * 1.12)) + '" fill="' + (binding === 'source' ? sourceColor : titleColor) + '" font-family="' + svgFont + '" font-size="' + fontSize + '" font-weight="700">' + newsXml(line) + '</text>').join('');
    }).join('');
    if (family !== 'standard') {
      const specialTitleLayout = newsTitleLayout(fields.title, Number(fields.fontSize) * titleScale * proportionalScale, vertical ? 25 : 50);
      const specialTitleX = layout.title ? Math.round((layout.title.x / 100) * width) : vertical ? 34 : 48;
      const specialTitleBaseline = layout.title ? Math.round((layout.title.y / 100) * height + specialTitleLayout.fontSize * .95) : vertical ? height - 170 : height - 64;
      const specialTitleMarkup = layout.title?.hidden ? '' : specialTitleLayout.lines.map((line, index) => '<text x="' + specialTitleX + '" y="' + (specialTitleBaseline + index * Math.round(specialTitleLayout.fontSize * 1.08)) + '" fill="' + titleColor + '" font-family="' + svgFont + '" font-size="' + specialTitleLayout.fontSize + '" font-weight="700">' + newsXml(line) + '</text>').join('');
      const specialCategory = newsXml(source.toUpperCase() || (family === 'auto-sport' ? 'AUTOS' : 'VEJA'));
      const categoryY = vertical ? Math.round(height * .69) + Math.round(renderedSourceFontSize * 1.2) : Math.round(height * .70) + Math.round(renderedSourceFontSize * 1.2);
      const categoryMarkup = family === 'auto-sport' && !layout.source?.hidden ? '<text x="' + (layout.source ? Math.round((layout.source.x / 100) * width) : (vertical ? 34 : 48)) + '" y="' + (layout.source ? Math.round((layout.source.y / 100) * height + renderedSourceFontSize) : categoryY) + '" fill="' + sourceColor + '" font-family="' + svgFont + '" font-size="' + renderedSourceFontSize + '" font-weight="700">' + specialCategory + '</text>' : '';
      const publishedLabel = 'Publicado em: ' + safeDate.toLocaleString('pt-BR', { hour12: false }).replace(',', '');
      const brandX = vertical ? width - 146 : width - 142, brandY = vertical ? height - 142 : height - 112;
      const brandMarkup = family === 'auto-sport'
        ? '<circle cx="' + (brandX + 62) + '" cy="' + (brandY + 62) + '" r="54" fill="#6F8FBF" stroke="#C9D8F1" stroke-width="3"/><text x="' + (brandX + 62) + '" y="' + (brandY + 56) + '" text-anchor="middle" fill="#18243A" font-family="Arial" font-size="24" font-weight="900">AUTO</text><text x="' + (brandX + 62) + '" y="' + (brandY + 82) + '" text-anchor="middle" fill="#E9F0FF" font-family="Arial" font-size="18" font-weight="900">ESPORTE</text>'
        : '<circle cx="' + (brandX + 58) + '" cy="' + (brandY + 58) + '" r="53" fill="#EE302B"/><text x="' + (brandX + 58) + '" y="' + (brandY + 70) + '" text-anchor="middle" fill="#FFFFFF" font-family="Georgia, serif" font-size="34" font-weight="700">veja</text>';
      const logoPath = fields.logoAsset && !layout.logo?.hidden ? mediaStoragePath(fields.logoAsset.storage_key) : null;
      const specialBandY = family === 'auto-sport' ? Math.round(height * (vertical ? .68 : .70)) : Math.round(height * .64);
      const specialOverlay = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '">',
        '<defs><linearGradient id="specialShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".04"/><stop offset=".60" stop-color="#000" stop-opacity=".16"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></linearGradient></defs>',
        '<rect width="' + width + '" height="' + height + '" fill="url(#specialShade)"/>',
        '<rect x="0" y="' + specialBandY + '" width="' + width + '" height="' + (height - specialBandY) + '" fill="#050608" fill-opacity="' + (family === 'auto-sport' ? '.82' : '.94') + '"/>',
        family === 'auto-sport' ? '<rect x="0" y="' + specialBandY + '" width="' + (vertical ? 18 : 22) + '" height="' + (height - specialBandY) + '" fill="' + accent + '"/>' : '<rect x="' + (vertical ? 24 : 8) + '" y="' + (height - (vertical ? 22 : 12)) + '" width="' + (width - (vertical ? 48 : 16)) + '" height="' + (vertical ? 10 : 8) + '" fill="' + accent + '"/>',
        qrMarkup,
        categoryMarkup,
        specialTitleMarkup,
        family === 'veja' && !layout.source?.hidden ? '<text x="' + (vertical ? 34 : 48) + '" y="' + (height - (vertical ? 48 : 26)) + '" fill="' + sourceColor + '" font-family="' + svgFont + '" font-size="' + Math.max(12, Math.round(renderedSourceFontSize * .78)) + '">' + newsXml(publishedLabel) + '</text>' : '',
        !logoPath && !layout.logo?.hidden ? brandMarkup : '',
        '</svg>'
      ].join('');
      composites.push({ input: Buffer.from(specialOverlay), left: 0, top: 0 });
      if (qrVisible) composites.push({ input: await sharp(fields.rssQrCodeBuffer).resize(qrImageSize, qrImageSize, { fit: 'contain', background: '#FFFFFF' }).png().toBuffer(), left: Math.round(qrPosition.x + 6 * qrScale), top: Math.round(qrPosition.y + 35 * qrScale) });
      if (logoPath && fs.existsSync(logoPath)) {
        const logoSize = layout.logo?.width ? Math.max(32, Math.min(640, Math.round((layout.logo.width / 100) * width))) : Math.max(newsLogoSize(fields.logoSize), vertical ? 84 : 76);
        const logoPadding = Math.max(3, Math.round(logoSize * 0.06));
        const logoInnerSize = logoSize - (logoPadding * 2);
        const logoBuffer = await sharp(logoPath).rotate().ensureAlpha().resize({ width: logoInnerSize, height: logoInnerSize, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).extend({ top: logoPadding, bottom: logoPadding, left: logoPadding, right: logoPadding, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
        const logoLeft = layout.logo ? Math.round((layout.logo.x / 100) * width) : width - logoSize - (vertical ? 18 : 22);
        const logoTop = layout.logo ? Math.round((layout.logo.y / 100) * height) : height - logoSize - (vertical ? 22 : 18);
        composites.push({ input: logoBuffer, left: logoLeft, top: logoTop });
      }
      return sharp({ create: { width, height, channels: 4, background: backgroundColor } }).composite(composites).png().toBuffer();
    }
    const overlay = [
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '">',
      '<defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".04"/><stop offset=".58" stop-color="#000" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity=".96"/></linearGradient></defs>',
      '<rect width="' + width + '" height="' + height + '" fill="url(#shade)"/>',
      '<rect x="0" y="0" width="' + (vertical ? 96 : 82) + '" height="' + height + '" fill="' + accent + '"/>',
      '<rect x="' + (vertical ? 96 : 82) + '" y="0" width="5" height="' + height + '" fill="' + accent + '" opacity=".55"/>',
      globeMarkup,
      additionalElementMarkup,
      dateMarkup,
      qrMarkup,
      titleMarkup, subtitleMarkup, textBoxMarkup,
      sourceMarkup,
      '</svg>'
    ].join('');
    composites.push({ input: Buffer.from(overlay), left: 0, top: 0 });
    if (qrVisible) composites.push({ input: await sharp(fields.rssQrCodeBuffer).resize(qrImageSize, qrImageSize, { fit: 'contain', background: '#FFFFFF' }).png().toBuffer(), left: Math.round(qrPosition.x + 6 * qrScale), top: Math.round(qrPosition.y + 35 * qrScale) });
    if (fields.logoAsset && !layout.logo?.hidden) {
      const logoPath = mediaStoragePath(fields.logoAsset.storage_key);
      if (logoPath && fs.existsSync(logoPath)) {
        const logoSize = layout.logo?.width ? Math.max(32, Math.min(640, Math.round((layout.logo.width / 100) * width))) : newsLogoSize(fields.logoSize);
        const logoPadding = Math.max(3, Math.round(logoSize * 0.06));
        const logoInnerSize = logoSize - (logoPadding * 2);
        const logoBuffer = await sharp(logoPath).rotate().ensureAlpha().resize({ width: logoInnerSize, height: logoInnerSize, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).extend({ top: logoPadding, bottom: logoPadding, left: logoPadding, right: logoPadding, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
        const logoLeft = layout.logo ? Math.round((layout.logo.x / 100) * width) : width - logoSize - (vertical ? 20 : 14);
        const logoTop = layout.logo ? Math.round((layout.logo.y / 100) * height) : vertical ? 20 : 14;
        composites.push({ input: logoBuffer, left: logoLeft, top: logoTop });
      }
    }
    return sharp({ create: { width, height, channels: 4, background: backgroundColor } }).composite(composites).png().toBuffer();
  }
  async function ensureNewsRenderedAsset(orgId, row, force = false) {
    if (!row || (row.rendered_asset_id && !force)) return row;
    const lockKey = `${orgId}:${row.id}`;
    const existingLock = newsRenderRepairLocks.get(lockKey);
    if (existingLock) return existingLock;
    const repair = (async () => {
      const current = await get(db, 'SELECT n.*, s.name AS source_name FROM news_items n LEFT JOIN external_content_sources s ON s.id=n.source_id WHERE n.id=? AND n.organization_id=?', [row.id, orgId]);
      if (!current || (current.rendered_asset_id && !force)) return current || row;
      const storedConfig = newsStoredConfig(current);
      const source = current.source_id ? await get(db, 'SELECT * FROM external_content_sources WHERE id=? AND organization_id=?', [current.source_id, orgId]) : null;
      let feedContent = {};
      if (source) feedContent = await loadExternalSourceContent(source);
      const title = clean(feedContent.title || current.title || storedConfig.rssTitle || source?.name || current.source_name, 240) || 'Notícia do canal';
      const sourceLabel = source?.name || current.source_name || 'Fonte externa';
      const firstFeedItem = feedContent.items?.[0] || {};
      const rssImageUrl = validExternalUrl(firstFeedItem.imageUrl) || validExternalUrl(feedContent.imageUrl) || validExternalUrl(storedConfig.rssImageUrl) || null;
      const rssArticleUrl = validExternalUrl(firstFeedItem.articleUrl) || validExternalUrl(feedContent.articleUrl) || validExternalUrl(storedConfig.rssArticleUrl) || validExternalUrl(source?.url) || null;
      const rssImageBuffer = await downloadNewsImage(rssImageUrl);
      const rssQrCodeBuffer = await createNewsQrCode(rssArticleUrl);
      let logoAsset = null;
      if (current.logo_asset_id) {
        try { logoAsset = await newsAssetForOrganization(orgId, current.logo_asset_id); } catch (_) { logoAsset = null; }
      }
      const template = NEWS_TEMPLATES.find((candidate) => candidate.key === current.template_key);
      const renderDimensions = newsRenderDimensions(current.template_key);
      const fields = {
        templateKey: current.template_key,
        title,
        sourceLabel,
        fontFamily: newsFont(current.font_family || storedConfig.fontFamily),
        fontSize: newsFontSize(current.font_size || storedConfig.fontSize),
        sourceFontSize: newsSourceFontSize(storedConfig.sourceFontSize),
        titleColor: newsHex(storedConfig.titleColor, newsHex(current.text_color, '#FFFFFF')),
        sourceColor: newsHex(storedConfig.sourceColor, newsHex(current.text_color, '#FFFFFF')),
        logoSize: newsLogoSize(current.logo_size || storedConfig.logoSize),
        qrSize: newsQrSize(storedConfig.qrSize, storedConfig.layout?.qr?.width ? Math.round((storedConfig.layout.qr.width / 100) * renderDimensions.width) : 138),
        accentColor: newsHex(current.accent_color, template?.defaultAccent || '#70B300'),
        textColor: newsHex(current.text_color, '#FFFFFF'),
        newsDate: storedConfig.newsDate || current.created_at || nowIso(),
        rssImageBuffer,
        rssQrCodeBuffer,
        logoAsset,
        layout: normalizeNewsLayout(storedConfig.layout)
      };
      const buffer = await renderNewsImage(fields);
      const storageKey = `news/${orgId}/${current.id}.png`;
      const filePath = mediaStoragePath(storageKey);
      if (!filePath) throw new Error('Caminho de mídia inválido.');
      const existingAsset = await get(db, 'SELECT id FROM media_assets WHERE organization_id=? AND storage_key=?', [orgId, storageKey]);
      await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
      await fs.promises.writeFile(filePath, buffer);
      const assetId = existingAsset?.id || id(), stamp = nowIso(), digest = crypto.createHash('sha256').update(buffer).digest('hex');
      const nextConfig = {
        ...storedConfig,
        templateKey: current.template_key,
        newsName: storedConfig.newsName || current.name || title,
        rssTitle: storedConfig.rssTitle || current.title || title,
        rssImageUrl: storedConfig.rssImageUrl || rssImageUrl || '',
        rssArticleUrl: storedConfig.rssArticleUrl || rssArticleUrl || '',
        newsDate: storedConfig.newsDate || fields.newsDate,
        fontSize: storedConfig.fontSize || fields.fontSize,
        sourceFontSize: storedConfig.sourceFontSize || fields.sourceFontSize,
        titleColor: storedConfig.titleColor || fields.titleColor,
        sourceColor: storedConfig.sourceColor || fields.sourceColor,
        logoSize: storedConfig.logoSize || fields.logoSize,
        qrSize: storedConfig.qrSize || fields.qrSize,
        layout: fields.layout
      };
      try {
        await withTransaction(db, async () => {
          if (existingAsset) {
            await run(db, 'UPDATE media_assets SET original_filename=?,source_type=?,size_bytes=?,sha256=?,width=?,height=?,updated_at=? WHERE id=? AND organization_id=?', ['noticia-' + slugify(fields.title) + '.png', current.source_id ? 'RSS' : 'OTHER', buffer.length, digest, renderDimensions.width, renderDimensions.height, stamp, assetId, orgId]);
          } else {
            await run(db, 'INSERT INTO media_assets (id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,created_at,updated_at) VALUES (?,?,NULL,?,?,?,?,?,?,?,?,?,?,?,?)', [assetId, orgId, current.source_id ? 'RSS' : 'OTHER', 'IMAGE', 'noticia-' + slugify(fields.title) + '.png', storageKey, 'image/png', buffer.length, digest, renderDimensions.width, renderDimensions.height, null, stamp, stamp]);
          }
          await run(db, 'UPDATE news_items SET rendered_asset_id=?,config_json=?,updated_at=? WHERE id=? AND organization_id=?', [assetId, JSON.stringify(nextConfig), stamp, current.id, orgId]);
        });
      } catch (error) {
        if (!existingAsset) await fs.promises.rm(filePath, { force: true }).catch(() => {});
        throw error;
      }
      return { ...current, rendered_asset_id: assetId, config_json: JSON.stringify(nextConfig) };
    })().finally(() => newsRenderRepairLocks.delete(lockKey));
    newsRenderRepairLocks.set(lockKey, repair);
    return repair;
  }
  async function repairNewsRows(orgId, rows, force = false) {
    return Promise.all(rows.map(async (row) => {
      try { return await ensureNewsRenderedAsset(orgId, row, force); } catch (_) { return row; }
    }));
  }
  async function normalizeNewsInput(req, orgId, current = null) {
    const body = req.body || {}, templateKey = clean(body.templateKey ?? body.template_key ?? current?.template_key ?? 'editorial', 60);
    if (!NEWS_TEMPLATES.some((template) => template.key === templateKey)) throw Object.assign(new Error('Template de notícia inválido.'), { statusCode: 400, code: 'NEWS_TEMPLATE_INVALID' });
    const logoAssetId = clean(body.logoAssetId ?? body.logo_asset_id ?? current?.logo_asset_id, 100) || null;
    const sourceId = clean(body.sourceId ?? body.source_id ?? current?.source_id, 100) || null;
    const logoAsset = await newsAssetForOrganization(orgId, logoAssetId);
    const source = sourceId ? await get(db, 'SELECT * FROM external_content_sources WHERE id=? AND organization_id=? AND status=?', [sourceId, orgId, 'ACTIVE']) : null;
    if (sourceId && !source) throw Object.assign(new Error('Fonte externa fora do escopo da empresa.'), { statusCode: 403, code: 'EXTERNAL_SOURCE_SCOPE_FORBIDDEN' });
    const storedConfig = newsStoredConfig(current), sourceChanged = Boolean(current) && String(sourceId || '') !== String(current.source_id || ''), previousRss = sourceChanged ? {} : storedConfig, layout = normalizeNewsLayout(body.layout ?? storedConfig.layout), feedContent = await loadExternalSourceContent(source);
    const title = clean(feedContent.title || previousRss.rssTitle || (sourceChanged ? '' : current?.title) || source?.name || (sourceChanged ? '' : current?.source_name), 240) || 'Notícia do canal';
    const name = clean(body.name ?? body.newsName ?? current?.name ?? storedConfig.newsName ?? '', 160) || title;
    const subtitle = null;
    const rssImageUrl = validExternalUrl(feedContent.imageUrl) || validExternalUrl(previousRss.rssImageUrl) || null;
    const rssArticleUrl = validExternalUrl(feedContent.articleUrl) || validExternalUrl(source?.url) || validExternalUrl(previousRss.rssArticleUrl) || null;
    const rssImageBuffer = await downloadNewsImage(rssImageUrl);
    const rssQrCodeBuffer = await createNewsQrCode(rssArticleUrl);
    const newsDate = storedConfig.newsDate || nowIso();
    const durationSeconds = Number(body.durationSeconds ?? body.duration_seconds ?? current?.duration_seconds ?? 10);
    if (!Number.isFinite(durationSeconds) || durationSeconds < 1 || durationSeconds > 86400) throw Object.assign(new Error('A duração deve estar entre 1 e 86400 segundos.'), { statusCode: 400, code: 'NEWS_DURATION_INVALID' });
    const favorite = body.favorite === undefined ? Boolean(current?.favorite) : body.favorite === true || body.favorite === 1 || body.favorite === 'true';
    return {
      templateKey, name, title, subtitle, logoAssetId, sourceId, logoAsset, source, rssImageUrl, rssArticleUrl, rssImageBuffer, rssQrCodeBuffer, newsDate,
      sourceLabel: source?.name || current?.source_name || 'Fonte externa',
      fontFamily: newsFont(body.fontFamily ?? body.font_family ?? current?.font_family),
      fontSize: newsFontSize(body.fontSize ?? body.font_size ?? current?.font_size),
      sourceFontSize: newsSourceFontSize(body.sourceFontSize ?? body.source_font_size ?? storedConfig.sourceFontSize),
      titleColor: newsHex(body.titleColor ?? body.title_color ?? storedConfig.titleColor ?? current?.text_color, '#FFFFFF'),
      sourceColor: newsHex(body.sourceColor ?? body.source_color ?? storedConfig.sourceColor ?? current?.text_color, '#FFFFFF'),
      logoSize: newsLogoSize(body.logoSize ?? body.logo_size ?? current?.logo_size),
      qrSize: newsQrSize(body.qrSize ?? body.qr_size ?? storedConfig.qrSize, storedConfig.layout?.qr?.width ? Math.round((storedConfig.layout.qr.width / 100) * newsRenderDimensions(templateKey).width) : 138),
      accentColor: newsHex(body.accentColor ?? body.accent_color ?? current?.accent_color, NEWS_TEMPLATES.find((template) => template.key === templateKey)?.defaultAccent || '#70B300'),
      textColor: newsHex(body.textColor ?? body.text_color ?? current?.text_color, '#FFFFFF'),
      durationSeconds, favorite, layout
    };
  }
  function publicNews(row) {
    const storedConfig = newsStoredConfig(row);
    return {
      id: row.id, template_key: row.template_key, name: row.name || row.title || '', title: row.title, subtitle: row.subtitle || '',
      logo_asset_id: row.logo_asset_id || '', background_asset_id: row.background_asset_id || '',
      rss_title: storedConfig.rssTitle || row.title || '', rss_image_url: storedConfig.rssImageUrl || '', rss_article_url: storedConfig.rssArticleUrl || '', news_date: storedConfig.newsDate || row.created_at || '',
      source_id: row.source_id || '', source_name: row.source_name || '', font_family: row.font_family, font_size: Number(row.font_size || 38), source_font_size: newsSourceFontSize(storedConfig.sourceFontSize), logo_size: Number(row.logo_size || 64), qr_size: newsQrSize(storedConfig.qrSize, storedConfig.layout?.qr?.width ? Math.round((storedConfig.layout.qr.width / 100) * newsRenderDimensions(row.template_key).width) : 138),
      accent_color: row.accent_color, text_color: row.text_color, title_color: newsHex(storedConfig.titleColor, newsHex(row.text_color, '#FFFFFF')), source_color: newsHex(storedConfig.sourceColor, newsHex(row.text_color, '#FFFFFF')), duration_seconds: Number(row.duration_seconds || 10),
      favorite: Boolean(row.favorite), rendered_asset_id: row.rendered_asset_id || '', layout: normalizeNewsLayout(storedConfig.layout),
      preview_url: row.rendered_asset_id ? '/api/org/media/' + encodeURIComponent(row.rendered_asset_id) + '/file?v=' + encodeURIComponent(row.updated_at || row.rendered_asset_id) : null,
      created_at: row.created_at, updated_at: row.updated_at
    };
  }
  async function createNews(req, res, orgId) {
    const fields = await normalizeNewsInput(req, orgId), newsId = id(), stamp = nowIso(), storageKey = 'news/' + orgId + '/' + newsId + '.png', filePath = mediaStoragePath(storageKey);
    try {
      const buffer = await renderNewsImage(fields);
      await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
      await fs.promises.writeFile(filePath, buffer);
      const assetId = id(), filename = 'noticia-' + slugify(fields.title) + '.png', digest = crypto.createHash('sha256').update(buffer).digest('hex');
      await withTransaction(db, async () => {
        const dimensions = newsRenderDimensions(fields.templateKey);
        await run(db, 'INSERT INTO media_assets (id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,created_at,updated_at) VALUES (?,?,NULL,?,?,?,?,?,?,?,?,?,?,?,?)', [assetId, orgId, fields.sourceId ? 'RSS' : 'OTHER', 'IMAGE', filename, storageKey, 'image/png', buffer.length, digest, dimensions.width, dimensions.height, null, stamp, stamp]);
        await run(db, 'INSERT INTO news_items (id,organization_id,template_key,name,title,subtitle,logo_asset_id,background_asset_id,source_id,font_family,font_size,logo_size,accent_color,text_color,duration_seconds,favorite,rendered_asset_id,config_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', [newsId, orgId, fields.templateKey, fields.name, fields.title, fields.subtitle, fields.logoAssetId, null, fields.sourceId, fields.fontFamily, fields.fontSize, fields.logoSize, fields.accentColor, fields.textColor, fields.durationSeconds, fields.favorite ? 1 : 0, assetId, JSON.stringify({ templateKey: fields.templateKey, newsName: fields.name, rssTitle: fields.title, rssImageUrl: fields.rssImageUrl, rssArticleUrl: fields.rssArticleUrl, newsDate: fields.newsDate, fontSize: fields.fontSize, sourceFontSize: fields.sourceFontSize, titleColor: fields.titleColor, sourceColor: fields.sourceColor, logoSize: fields.logoSize, qrSize: fields.qrSize, layout: fields.layout }), stamp, stamp]);
        await audit(db, req.session.user.id, req.session.user.customerId, 'NEWS', newsId, 'NEWS_CREATED', null, { organizationId: orgId, renderedAssetId: assetId, sourceId: fields.sourceId });
      });
      const row = await get(db, 'SELECT n.*, s.name AS source_name FROM news_items n LEFT JOIN external_content_sources s ON s.id=n.source_id WHERE n.id=?', [newsId]);
      return ok(res, { news: publicNews(row) });
    } catch (error) { if (filePath) await fs.promises.rm(filePath, { force: true }).catch(() => {}); throw error; }
  }
  async function updateNews(req, res, orgId, newsId) {
    const current = await get(db, 'SELECT n.*, s.name AS source_name FROM news_items n LEFT JOIN external_content_sources s ON s.id=n.source_id WHERE n.id=? AND n.organization_id=?', [newsId, orgId]);
    if (!current) return fail(res, 404, 'NEWS_NOT_FOUND', 'Notícia não encontrada.');
    const fields = await normalizeNewsInput(req, orgId, current), renderedStorageKey = 'news/' + orgId + '/' + newsId + '.png', filePath = mediaStoragePath(renderedStorageKey);
    const buffer = await renderNewsImage(fields);
    await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
    await fs.promises.writeFile(filePath, buffer);
    const existingRenderedAsset = current.rendered_asset_id ? null : await get(db, 'SELECT id FROM media_assets WHERE organization_id=? AND storage_key=?', [orgId, renderedStorageKey]);
    const digest = crypto.createHash('sha256').update(buffer).digest('hex'), stamp = nowIso(), renderedAssetId = current.rendered_asset_id || existingRenderedAsset?.id || id();
    await withTransaction(db, async () => {
      if (current.rendered_asset_id || existingRenderedAsset) {
        const dimensions = newsRenderDimensions(fields.templateKey);
        await run(db, 'UPDATE media_assets SET original_filename=?,source_type=?,size_bytes=?,sha256=?,width=?,height=?,updated_at=? WHERE id=? AND organization_id=?', ['noticia-' + slugify(fields.title) + '.png', fields.sourceId ? 'RSS' : 'OTHER', buffer.length, digest, dimensions.width, dimensions.height, stamp, renderedAssetId, orgId]);
      } else {
        const dimensions = newsRenderDimensions(fields.templateKey);
        await run(db, 'INSERT INTO media_assets (id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,created_at,updated_at) VALUES (?,?,NULL,?,?,?,?,?,?,?,?,?,?,?,?)', [renderedAssetId, orgId, fields.sourceId ? 'RSS' : 'OTHER', 'IMAGE', 'noticia-' + slugify(fields.title) + '.png', renderedStorageKey, 'image/png', buffer.length, digest, dimensions.width, dimensions.height, null, stamp, stamp]);
      }
      await run(db, 'UPDATE news_items SET template_key=?,name=?,title=?,subtitle=?,logo_asset_id=?,background_asset_id=?,source_id=?,font_family=?,font_size=?,logo_size=?,accent_color=?,text_color=?,duration_seconds=?,favorite=?,rendered_asset_id=?,config_json=?,updated_at=? WHERE id=? AND organization_id=?', [fields.templateKey, fields.name, fields.title, fields.subtitle, fields.logoAssetId, null, fields.sourceId, fields.fontFamily, fields.fontSize, fields.logoSize, fields.accentColor, fields.textColor, fields.durationSeconds, fields.favorite ? 1 : 0, renderedAssetId, JSON.stringify({ templateKey: fields.templateKey, newsName: fields.name, rssTitle: fields.title, rssImageUrl: fields.rssImageUrl, rssArticleUrl: fields.rssArticleUrl, newsDate: fields.newsDate, fontSize: fields.fontSize, sourceFontSize: fields.sourceFontSize, titleColor: fields.titleColor, sourceColor: fields.sourceColor, logoSize: fields.logoSize, qrSize: fields.qrSize, layout: fields.layout }), stamp, newsId, orgId]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'NEWS', newsId, 'NEWS_UPDATED', null, { organizationId: orgId, sourceId: fields.sourceId });
    });
    const row = await get(db, 'SELECT n.*, s.name AS source_name FROM news_items n LEFT JOIN external_content_sources s ON s.id=n.source_id WHERE n.id=?', [newsId]);
    return ok(res, { news: publicNews(row) });
  }
  function failMediaUpload(res, error, singular = false) {
    if (error?.code === 'LIMIT_FILE_COUNT') return fail(res, 400, 'MEDIA_BATCH_TOO_LARGE', 'Envie até 30 arquivos por vez.');
    return fail(res, 400, 'INVALID_MEDIA_UPLOAD', singular ? 'Não foi possível processar o arquivo enviado.' : 'Não foi possível processar os arquivos enviados.');
  }
  const mediaUpload = multer({ defParamCharset: 'utf8',  storage: multer.diskStorage({ destination: (req, file, callback) => { const incoming = path.join(MEDIA_ROOT, '.incoming'); fs.promises.mkdir(incoming, { recursive: true }).then(() => callback(null, incoming), callback); }, filename: (req, file, callback) => callback(null, crypto.randomUUID()) }), limits: { files: 30 }, fileFilter: (req, file, callback) => callback(null, true) });
  function mediaUploadCleanup(req, res, next) {
    res.on('finish', () => { void Promise.all([...(req.files || []), req.file].filter(Boolean).map((file) => file.path ? fs.promises.rm(file.path, { force: true }).catch(() => {}) : Promise.resolve())); });
    next();
  }
  const newsLogoUpload = multer({ defParamCharset: 'utf8',  storage: multer.memoryStorage(), limits: { files: 1, fileSize: 5 * 1024 * 1024 }, fileFilter: (req, file, callback) => callback(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) });
  app.get('/api/org/news', requireOrganizationRole('ADMIN', 'EDITOR'), async (req, res) => {
    try {
      const orgId = organizationId(req);
      if (req.query.editor === '1') {
        return ok(res, await newsEditorData(orgId, req.query.newsId));
      }
      if (req.query.summary === '1') {
        const rawRows = await all(db, 'SELECT n.*, s.name AS source_name FROM news_items n LEFT JOIN external_content_sources s ON s.id=n.source_id WHERE n.organization_id=? ORDER BY n.favorite DESC, n.updated_at DESC', [orgId]);
        const rows = await repairNewsRows(orgId, rawRows);
        const logoIds = new Set(rows.map((row) => row.logo_asset_id).filter(Boolean));
        const assets = logoIds.size ? (await mediaAssetsByIds(orgId, [...logoIds])).map((asset) => mediaPublic(asset)) : [];
        res.set('Cache-Control', 'private, no-cache, no-store, must-revalidate');
        return ok(res, { news: rows.map(publicNews), assets });
      }
      return ok(res, await newsData(orgId, req.query.search));
    } catch (error) { return fail(res, 500, 'NEWS_LIST_FAILED', 'Não foi possível carregar as notícias.'); }
  });
  app.post('/api/org/news/logo', requireOrganizationRole('ADMIN', 'EDITOR'), (req, res, next) => newsLogoUpload.array('file', 1)(req, res, (error) => error ? fail(res, 400, 'INVALID_NEWS_LOGO_UPLOAD', 'Escolha uma imagem PNG, JPG ou WEBP de até 5 MB.') : next()), async (req, res) => {
    const file = req.files?.[0];
    if (!file) return fail(res, 400, 'IMAGE_REQUIRED', 'Envie uma imagem válida para a logo.');
    try {
      const analysis = await transparentCandidate(file.buffer, { preserveDarkForeground: true });
      const normalizedBuffer = await sharp(analysis.buffer || file.buffer).ensureAlpha().trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 4 }).png().toBuffer();
      const originalName = path.basename(file.originalname || 'logo').replace(/\.[^.]+$/, '') || 'logo';
      file.buffer = normalizedBuffer;
      file.size = normalizedBuffer.length;
      file.mimetype = 'image/png';
      file.originalname = `${originalName}.png`;
      return await saveMediaUploads(req, res, organizationId(req), '/api/org/media');
    } catch (_) {
      return fail(res, 400, 'INVALID_NEWS_LOGO_UPLOAD', 'Não foi possível preparar a logo. Escolha uma imagem PNG, JPG ou WEBP válida.');
    }
  });
  app.post('/api/org/news', requireOrganizationRole('ADMIN', 'EDITOR'), async (req, res) => {
    try { return await createNews(req, res, organizationId(req)); } catch (error) { return fail(res, error.statusCode || 500, error.code || 'NEWS_CREATE_FAILED', error.statusCode ? error.message : 'Não foi possível criar a notícia.'); }
  });
  app.put('/api/org/news/:newsId', requireOrganizationRole('ADMIN', 'EDITOR'), async (req, res) => {
    try { return await updateNews(req, res, organizationId(req), clean(req.params.newsId, 100)); } catch (error) { return fail(res, error.statusCode || 500, error.code || 'NEWS_UPDATE_FAILED', error.statusCode ? error.message : 'Não foi possível atualizar a notícia.'); }
  });
  app.delete('/api/org/news/:newsId', requireOrganizationRole('ADMIN', 'EDITOR'), async (req, res) => {
    const orgId = organizationId(req), newsId = clean(req.params.newsId, 100);
    const item = await get(db, 'SELECT * FROM news_items WHERE id=? AND organization_id=?', [newsId, orgId]);
    if (!item) return fail(res, 404, 'NEWS_NOT_FOUND', 'Notícia não encontrada.');
    const references = await all(db, 'SELECT DISTINCT playlist_id FROM playlist_items WHERE media_asset_id=?', [item.rendered_asset_id]);
    const playlistIds = references.map((reference) => reference.playlist_id).filter(Boolean);
    const renderedAsset = item.rendered_asset_id ? await get(db, 'SELECT storage_key FROM media_assets WHERE id=? AND organization_id=?', [item.rendered_asset_id, orgId]) : null;
    const stamp = nowIso();
    await withTransaction(db, async () => {
      if (playlistIds.length) {
        const placeholders = playlistIds.map(() => '?').join(',');
        await run(db, `DELETE FROM playlist_items WHERE media_asset_id=? AND playlist_id IN (${placeholders})`, [item.rendered_asset_id, ...playlistIds]);
        await run(db, `UPDATE playlists SET version=version+1,updated_at=? WHERE organization_id=? AND id IN (${placeholders})`, [stamp, orgId, ...playlistIds]);
      }
      await run(db, 'DELETE FROM news_items WHERE id=? AND organization_id=?', [newsId, orgId]);
      if (item.rendered_asset_id) await run(db, 'DELETE FROM media_assets WHERE id=? AND organization_id=?', [item.rendered_asset_id, orgId]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'NEWS', newsId, 'NEWS_DELETED', null, { organizationId: orgId, playlistCount: playlistIds.length, playlistItemsRemoved: playlistIds.length > 0 });
    });
    if (renderedAsset?.storage_key) await fs.promises.rm(mediaStoragePath(renderedAsset.storage_key), { force: true }).catch(() => {});
    return ok(res, { deleted: true, newsId, removedFromPlaylists: playlistIds.length });
  });
  app.post('/api/org/news/:newsId/add-to-playlist', requireOrganizationRole('ADMIN', 'EDITOR'), async (req, res) => {
    const orgId = organizationId(req), newsId = clean(req.params.newsId, 100);
    let item = await get(db, 'SELECT * FROM news_items WHERE id=? AND organization_id=?', [newsId, orgId]);
    if (!item) return fail(res, 404, 'NEWS_NOT_FOUND', 'Notícia não encontrada.');
    if (!item.rendered_asset_id) item = await ensureNewsRenderedAsset(orgId, item);
    if (!item.rendered_asset_id) return fail(res, 404, 'NEWS_NOT_FOUND', 'Notícia não encontrada.');
    if (req.body?.durationSeconds === undefined) req.body.durationSeconds = item.duration_seconds;
    return addMediaAssetToPlaylist(req, res, orgId, item.rendered_asset_id);
  });
  app.get('/api/org/external-content', requireOrganizationRole('ADMIN', 'EDITOR'), async (req, res) => {
    const orgId = organizationId(req);
    const [folders, sources] = await Promise.all([
      all(db, 'SELECT * FROM external_content_folders WHERE organization_id=? ORDER BY name COLLATE NOCASE', [orgId]),
      all(db, 'SELECT s.*, f.name AS folder_name FROM external_content_sources s LEFT JOIN external_content_folders f ON f.id=s.folder_id WHERE s.organization_id=? ORDER BY COALESCE(f.name, \'\'), s.name COLLATE NOCASE', [orgId])
    ]);
    return ok(res, { folders, sources });
  });
  app.get('/api/org/external-content/sources/:sourceId/preview', requireOrganizationRole('ADMIN', 'EDITOR'), async (req, res) => {
    const orgId = organizationId(req), sourceId = clean(req.params.sourceId, 100);
    const source = await get(db, 'SELECT * FROM external_content_sources WHERE id=? AND organization_id=? AND status=?', [sourceId, orgId, 'ACTIVE']);
    if (!source) return fail(res, 404, 'EXTERNAL_SOURCE_NOT_FOUND', 'Fonte RSS não encontrada.');
    const content = await loadExternalSourceContent(source);
    const previewQuality = req.query.quality === 'full' ? 'full' : 'thumbnail';
    if (req.query.firstOnly === '1') {
      const first = content.items?.[0];
      content.articleUrl = validExternalUrl(content.articleUrl) || validExternalUrl(source.url);
      const version = encodeURIComponent(String(source.updated_at || ''));
      const previewImageUrl = first?.imageUrl ? `/api/org/external-content/sources/${encodeURIComponent(sourceId)}/preview-image/0?v=${version}&quality=${previewQuality}` : null;
      content.items = first ? [{ ...first, previewImageUrl, previewImageDataUrl: null }] : [];
      content.previewImageUrl = previewImageUrl;
      content.previewImageDataUrl = null;
      content.qrCodeDataUrl = await createNewsQrCode(content.articleUrl, 'dataUrl');
      res.set('Cache-Control', 'private, max-age=10, stale-while-revalidate=30');
      return ok(res, { content });
    }
    content.articleUrl = validExternalUrl(content.articleUrl) || validExternalUrl(source.url);
    const version = encodeURIComponent(String(source.updated_at || ''));
    content.items = (content.items || []).map((item, index) => ({
      ...item,
      articleUrl: validExternalUrl(item.articleUrl) || content.articleUrl || validExternalUrl(source.url),
      previewImageUrl: item.imageUrl ? `/api/org/external-content/sources/${encodeURIComponent(sourceId)}/preview-image/${index}?v=${version}&quality=${previewQuality}` : null,
      previewImageDataUrl: null
    }));
    content.previewImageUrl = content.items[0]?.previewImageUrl || null;
    content.previewImageDataUrl = null;
    const qrCodeDataUrl = await createNewsQrCode(content.articleUrl, 'dataUrl');
    if (req.query.rotate === '1') {
      content.items = await Promise.all(content.items.map(async (item) => ({
        ...item,
        qrCodeDataUrl: await createNewsQrCode(item.articleUrl || content.articleUrl, 'dataUrl')
      })));
    }
    content.qrCodeDataUrl = qrCodeDataUrl;
    res.set('Cache-Control', 'private, max-age=10, stale-while-revalidate=30');
    return ok(res, { content });
  });
  app.get('/api/org/external-content/sources/:sourceId/preview-image/:imageIndex', requireOrganizationRole('ADMIN', 'EDITOR'), async (req, res) => {
    const orgId = organizationId(req), sourceId = clean(req.params.sourceId, 100), imageIndex = Number(req.params.imageIndex);
    if (!Number.isInteger(imageIndex) || imageIndex < 0) return fail(res, 400, 'EXTERNAL_PREVIEW_IMAGE_INVALID', 'Miniatura inválida.');
    const source = await get(db, 'SELECT * FROM external_content_sources WHERE id=? AND organization_id=? AND status=?', [sourceId, orgId, 'ACTIVE']);
    if (!source) return fail(res, 404, 'EXTERNAL_SOURCE_NOT_FOUND', 'Fonte RSS não encontrada.');
    const content = await loadExternalSourceContent(source);
    if (imageIndex >= (content.items?.length || 0)) return fail(res, 400, 'EXTERNAL_PREVIEW_IMAGE_INVALID', 'Miniatura inválida.');
    const item = content.items?.[imageIndex];
    const previewQuality = req.query.quality === 'full' ? 'full' : 'thumbnail';
    const image = item?.imageUrl ? await loadExternalPreviewImage(source, imageIndex, item.imageUrl, previewQuality) : null;
    if (!image) return fail(res, 404, 'EXTERNAL_PREVIEW_IMAGE_NOT_FOUND', 'Miniatura não encontrada no RSS.');
    res.set('Content-Type', image.contentType).set('Cache-Control', 'private, max-age=300, stale-while-revalidate=900');
    return res.send(image.buffer);
  });
  app.post('/api/org/external-content/folders', requireOrganizationRole('ADMIN'), async (req, res) => {
    const orgId = organizationId(req), name = clean(req.body.name, 120);
    if (!name) return fail(res, 400, 'INVALID_EXTERNAL_FOLDER', 'Informe o nome da pasta.');
    const folderId = id(), stamp = nowIso();
    try {
      await run(db, 'INSERT INTO external_content_folders(id,organization_id,name,content_type,created_at,updated_at) VALUES(?,?,?,\'RSS\',?,?)', [folderId, orgId, name, stamp, stamp]);
    } catch (error) { if (String(error.message || '').includes('UNIQUE')) return fail(res, 409, 'EXTERNAL_FOLDER_EXISTS', 'Já existe uma pasta com esse nome.'); throw error; }
    await audit(db, req.session.user.id, req.session.user.customerId, 'EXTERNAL_CONTENT_FOLDER', folderId, 'EXTERNAL_CONTENT_FOLDER_CREATED', null, { organizationId: orgId, name });
    return ok(res, { folder: await get(db, 'SELECT * FROM external_content_folders WHERE id=?', [folderId]) });
  });
  app.patch('/api/org/external-content/folders/:folderId', requireOrganizationRole('ADMIN'), async (req, res) => {
    const orgId = organizationId(req), folderId = clean(req.params.folderId, 100), folder = await get(db, 'SELECT * FROM external_content_folders WHERE id=? AND organization_id=?', [folderId, orgId]);
    if (!folder) return fail(res, 404, 'EXTERNAL_FOLDER_NOT_FOUND', 'Pasta RSS não encontrada.');
    const name = clean(req.body.name, 120);
    if (!name) return fail(res, 400, 'INVALID_EXTERNAL_FOLDER', 'Informe o nome da pasta.');
    try { await run(db, 'UPDATE external_content_folders SET name=?,updated_at=? WHERE id=? AND organization_id=?', [name, nowIso(), folderId, orgId]); } catch (error) { if (String(error.message || '').includes('UNIQUE')) return fail(res, 409, 'EXTERNAL_FOLDER_EXISTS', 'Já existe uma pasta com esse nome.'); throw error; }
    return ok(res, { folder: await get(db, 'SELECT * FROM external_content_folders WHERE id=?', [folderId]) });
  });
  app.delete('/api/org/external-content/folders/:folderId', requireOrganizationRole('ADMIN'), async (req, res) => {
    const orgId = organizationId(req), folderId = clean(req.params.folderId, 100), folder = await get(db, 'SELECT * FROM external_content_folders WHERE id=? AND organization_id=?', [folderId, orgId]);
    if (!folder) return fail(res, 404, 'EXTERNAL_FOLDER_NOT_FOUND', 'Pasta RSS não encontrada.');
    await run(db, 'DELETE FROM external_content_folders WHERE id=? AND organization_id=?', [folderId, orgId]);
    await audit(db, req.session.user.id, req.session.user.customerId, 'EXTERNAL_CONTENT_FOLDER', folderId, 'EXTERNAL_CONTENT_FOLDER_DELETED', null, { organizationId: orgId, name: folder.name });
    return ok(res, { deleted: true, folderId });
  });
  app.post('/api/org/external-content/sources', requireOrganizationRole('ADMIN'), async (req, res) => {
    const orgId = organizationId(req), name = clean(req.body.name, 140), sourceUrl = validExternalUrl(req.body.url), folderId = clean(req.body.folderId, 100) || null;
    if (!name || !sourceUrl) return fail(res, 400, 'INVALID_EXTERNAL_SOURCE', 'Informe o nome e um endereço HTTP ou HTTPS válido.');
    if (folderId && !(await get(db, 'SELECT id FROM external_content_folders WHERE id=? AND organization_id=?', [folderId, orgId]))) return fail(res, 403, 'EXTERNAL_FOLDER_SCOPE_FORBIDDEN', 'Pasta RSS fora do escopo da empresa.');
    const sourceId = id(), stamp = nowIso();
    await run(db, 'INSERT INTO external_content_sources(id,organization_id,folder_id,name,url,content_type,status,created_at,updated_at) VALUES(?,?,?,?,?,\'RSS\',\'ACTIVE\',?,?)', [sourceId, orgId, folderId, name, sourceUrl, stamp, stamp]);
    await audit(db, req.session.user.id, req.session.user.customerId, 'EXTERNAL_CONTENT_SOURCE', sourceId, 'EXTERNAL_CONTENT_SOURCE_CREATED', null, { organizationId: orgId, folderId, url: sourceUrl });
    return ok(res, { source: await get(db, 'SELECT * FROM external_content_sources WHERE id=?', [sourceId]) });
  });
  app.patch('/api/org/external-content/sources/:sourceId', requireOrganizationRole('ADMIN'), async (req, res) => {
    const orgId = organizationId(req), sourceId = clean(req.params.sourceId, 100), source = await get(db, 'SELECT * FROM external_content_sources WHERE id=? AND organization_id=?', [sourceId, orgId]);
    if (!source) return fail(res, 404, 'EXTERNAL_SOURCE_NOT_FOUND', 'Fonte RSS não encontrada.');
    const name = clean(req.body.name ?? source.name, 140), sourceUrl = validExternalUrl(req.body.url ?? source.url), folderId = clean(req.body.folderId ?? source.folder_id, 100) || null, status = ['ACTIVE', 'INACTIVE'].includes(req.body.status) ? req.body.status : source.status;
    if (!name || !sourceUrl) return fail(res, 400, 'INVALID_EXTERNAL_SOURCE', 'Informe o nome e um endereço HTTP ou HTTPS válido.');
    if (folderId && !(await get(db, 'SELECT id FROM external_content_folders WHERE id=? AND organization_id=?', [folderId, orgId]))) return fail(res, 403, 'EXTERNAL_FOLDER_SCOPE_FORBIDDEN', 'Pasta RSS fora do escopo da empresa.');
    await run(db, 'UPDATE external_content_sources SET folder_id=?,name=?,url=?,status=?,updated_at=? WHERE id=? AND organization_id=?', [folderId, name, sourceUrl, status, nowIso(), sourceId, orgId]);
    return ok(res, { source: await get(db, 'SELECT * FROM external_content_sources WHERE id=?', [sourceId]) });
  });
  app.delete('/api/org/external-content/sources/:sourceId', requireOrganizationRole('ADMIN'), async (req, res) => {
    const orgId = organizationId(req), sourceId = clean(req.params.sourceId, 100), source = await get(db, 'SELECT * FROM external_content_sources WHERE id=? AND organization_id=?', [sourceId, orgId]);
    if (!source) return fail(res, 404, 'EXTERNAL_SOURCE_NOT_FOUND', 'Fonte RSS não encontrada.');
    await run(db, 'DELETE FROM external_content_sources WHERE id=? AND organization_id=?', [sourceId, orgId]);
    await audit(db, req.session.user.id, req.session.user.customerId, 'EXTERNAL_CONTENT_SOURCE', sourceId, 'EXTERNAL_CONTENT_SOURCE_DELETED', null, { organizationId: orgId, name: source.name });
    return ok(res, { deleted: true, sourceId });
  });

  async function weatherJson(url) {
    if (typeof weatherFetch !== 'function') throw Object.assign(new Error('A integração meteorológica não está disponível.'), { statusCode: 503, code: 'WEATHER_PROVIDER_UNAVAILABLE' });
    const response = await weatherFetch(url, { headers: { accept: 'application/json', 'user-agent': 'TechPlay/1.0 weather-location' } });
    if (!response?.ok) throw Object.assign(new Error('Não foi possível consultar os dados meteorológicos.'), { statusCode: 502, code: 'WEATHER_PROVIDER_ERROR' });
    return response.json();
  }
  function weatherLocationFromResult(match) {
    const latitude = Number(match?.latitude ?? match?.lat), longitude = Number(match?.longitude ?? match?.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    const city = clean(match.name || match.city || match.town || match.village || match.municipality, 120);
    const country = clean(match.country, 120);
    const countryCode = clean(match.country_code || match.countryCode, 4).toUpperCase();
    const admin1 = clean(match.admin1 || match.state, 120);
    if (!city) return null;
    return { city, country, countryCode, admin1, latitude, longitude, timezone: clean(match.timezone, 80) || 'auto', label: [city, admin1, country].filter(Boolean).join(' · ') };
  }
  async function weatherGeocodeLocations({ city, countryCode } = {}) {
    const name = clean(city, 120);
    if (!name) throw Object.assign(new Error('Informe a cidade.'), { statusCode: 400, code: 'WEATHER_CITY_REQUIRED' });
    const params = new URLSearchParams({ name, count: '12', language: 'pt', format: 'json' });
    if (countryCode) params.set('countryCode', clean(countryCode, 4).toUpperCase());
    const data = await weatherJson(`https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`);
    return (Array.isArray(data?.results) ? data.results : []).map(weatherLocationFromResult).filter(Boolean);
  }
  async function weatherGeocode({ city, country, admin1, countryCode } = {}) {
    const locations = await weatherGeocodeLocations({ city, countryCode });
    const normalizedCountry = String(country || '').trim().toLowerCase();
    const normalizedAdmin1 = String(admin1 || '').trim().toLowerCase();
    const match = locations.find((location) => (!normalizedCountry || location.country.toLowerCase() === normalizedCountry) && (!normalizedAdmin1 || location.admin1.toLowerCase() === normalizedAdmin1)) || locations[0];
    if (!match) throw Object.assign(new Error('Cidade não encontrada. Confira o nome informado.'), { statusCode: 404, code: 'WEATHER_LOCATION_NOT_FOUND' });
    return match;
  }
  async function weatherReverseGeocode({ latitude, longitude } = {}) {
    const lat = Number(latitude), lon = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) throw Object.assign(new Error('A localização do navegador é inválida.'), { statusCode: 400, code: 'WEATHER_LOCATION_INVALID' });
    const params = new URLSearchParams({ format: 'jsonv2', zoom: '10', lat: String(lat), lon: String(lon), 'accept-language': 'pt-BR' });
    const data = await weatherJson(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`);
    const address = data?.address || {};
    const location = weatherLocationFromResult({ name: address.city || address.town || address.village || address.municipality, country: address.country, country_code: address.country_code, state: address.state, latitude: data?.lat, longitude: data?.lon });
    if (!location) throw Object.assign(new Error('Não foi possível identificar a cidade da sua localização.'), { statusCode: 404, code: 'WEATHER_LOCATION_NOT_FOUND' });
    return location;
  }
  async function weatherForecast(location, unit = 'CELSIUS') {
    const params = new URLSearchParams({ latitude: String(location.latitude), longitude: String(location.longitude), daily: 'weather_code,temperature_2m_max,temperature_2m_min', forecast_days: '7', timezone: location.timezone || 'auto', temperature_unit: String(unit).toUpperCase() === 'FAHRENHEIT' ? 'fahrenheit' : 'celsius' });
    const data = await weatherJson(`https://api.open-meteo.com/v1/forecast?${params.toString()}`);
    const daily = data?.daily || {};
    const days = (daily.time || []).slice(0, 7).map((dateValue, index) => ({ date: dateValue, code: Number(daily.weather_code?.[index] ?? 0), max: Number(daily.temperature_2m_max?.[index] ?? 0), min: Number(daily.temperature_2m_min?.[index] ?? 0) }));
    if (!days.length) throw Object.assign(new Error('O provedor não retornou a previsão para esta localização.'), { statusCode: 502, code: 'WEATHER_FORECAST_EMPTY' });
    return { days, fetchedAt: nowIso() };
  }
  function parseModuleConfig(value) { try { return value && typeof value === 'string' ? JSON.parse(value || '{}') : (value && typeof value === 'object' ? value : {}); } catch (_) { return {}; } }
  function moduleResourceConfig(value, moduleKey = '') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    if (moduleKey === 'frame') {
      return normalizeFrameConfig(value) || {};
    }
    if (moduleKey === 'music') return { assetIds: [...new Set((Array.isArray(value.assetIds) ? value.assetIds : []).map((assetId) => clean(assetId, 100)).filter(Boolean))].slice(0, 100), ...(typeof value.orientation === 'string' && ['landscape', 'portrait', 'horizontal', 'vertical'].includes(value.orientation.toLowerCase()) ? { orientation: value.orientation.toLowerCase() } : {}) };
    const allowed = ['displayMode', 'timezone', 'city', 'country', 'countryCode', 'admin1', 'language', 'limit', 'accountType', 'latitude', 'longitude', 'unit', 'fontFamily', 'fontSize', 'textColor', 'titleColor', 'sourceColor', 'accentColor', 'backgroundUrl', 'iconStyle', 'templateKey', 'layout', 'forecast', 'fetchedAt', 'geocodeLabel', 'orientation', 'leagueCode', 'sourceId', 'sourceName', 'refreshPolicy'];
    const output = {};
    for (const key of allowed) {
      if (value[key] === undefined || value[key] === null) continue;
      if (moduleKey === 'weather' && ['forecast', 'layout'].includes(key)) { if (key === 'forecast') { const forecast = value[key] || {}; output[key] = { days: (Array.isArray(forecast.days) ? forecast.days : []).slice(0, 7).map((day) => ({ date: clean(day.date, 30), code: Number(day.code || 0), max: Number(day.max || 0), min: Number(day.min || 0) })), fetchedAt: clean(forecast.fetchedAt, 60) }; } else output[key] = value[key]; continue; }
      if (['latitude', 'longitude'].includes(key)) { const number = Number(value[key]); if (Number.isFinite(number)) output[key] = number; continue; }
      if (key === 'fontSize') { const number = Math.round(Number(value[key])); if (Number.isFinite(number)) output[key] = Math.max(14, Math.min(96, number)); continue; }
      output[key] = clean(value[key], 240);
    }
    return output;
  }
  async function refreshWeatherResource(resource, force = false) {
    if (!resource || resource.module_key !== 'weather') return resource;
    const config = parseModuleConfig(resource.config_json);
    let location = { city: config.city, country: config.country, countryCode: config.countryCode, admin1: config.admin1, latitude: Number(config.latitude), longitude: Number(config.longitude), timezone: config.timezone };
    if (!Number.isFinite(location.latitude) || !Number.isFinite(location.longitude)) location = await weatherGeocode(location);
    const today = new Date().toISOString().slice(0, 10);
    const isFresh = !force && config.forecast?.fetchedAt && String(config.forecast.fetchedAt).slice(0, 10) === today && Array.isArray(config.forecast.days) && config.forecast.days.length >= 7;
    if (!isFresh) config.forecast = await weatherForecast(location, config.unit || 'CELSIUS');
    Object.assign(config, { city: location.city, country: location.country, countryCode: location.countryCode, admin1: location.admin1, latitude: location.latitude, longitude: location.longitude, timezone: location.timezone || 'auto', geocodeLabel: location.label || config.geocodeLabel });
    const serialized = JSON.stringify(moduleResourceConfig(config, 'weather'));
    if (serialized !== String(resource.config_json || '{}')) { await run(db, 'UPDATE techplay_module_resources SET identifier=?,config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [location.city || resource.identifier || resource.name, serialized, nowIso(), resource.id, resource.organization_id, 'weather']); resource.config_json = serialized; resource.identifier = location.city || resource.identifier; }
    return resource;
  }
  async function frameCurrencyRate(pair) {
    const [base, quote] = String(pair || '').toUpperCase().split('/');
    if (!['USD', 'EUR', 'GBP'].includes(base) || quote !== 'BRL') return { base, quote, rate: null, date: null, unavailable: true };
    const key = `${base}/${quote}`;
    const cached = currencyRateCache.get(key);
    if (cached && Date.now() - cached.cachedAt < 60 * 60 * 1000) return { ...cached.value };
    try {
      const response = await currencyFetch(`https://api.frankfurter.dev/v2/rate/${base}/${quote}`, { headers: { accept: 'application/json', 'user-agent': 'TechPlay/1.0 footer-rates' }, signal: AbortSignal.timeout(6000) });
      if (!response?.ok) throw new Error('Currency rate provider unavailable');
      const payload = await response.json();
      const rate = Number(payload?.rate);
      if (!Number.isFinite(rate) || rate <= 0) throw new Error('Currency rate is invalid');
      const value = { base, quote, rate, date: clean(payload.date, 20) || null, unavailable: false };
      currencyRateCache.set(key, { value, cachedAt: Date.now() });
      return value;
    } catch (_) {
      return cached ? { ...cached.value, stale: true } : { base, quote, rate: null, date: null, unavailable: true };
    }
  }
  // A logo do rodapé não é item da playlist, mas a TV que exibe essa diagramação precisa baixá-la.
  async function footerLogoAsset(deviceUuid, assetId) {
    const frames = await all(db, `SELECT r.config_json,pmr.organization_id FROM devices d
      JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=d.terminal_id AND tpa.active=1
      JOIN playlist_techplay_module_resources pmr ON pmr.playlist_id=tpa.playlist_id
      JOIN techplay_module_resources r ON r.id=pmr.resource_id AND r.module_key='frame' AND r.status='ACTIVE'
      WHERE d.device_uuid=?`, [deviceUuid]);
    const frame = frames.find((row) => normalizeFrameConfig(parseModuleConfig(row.config_json))?.footer?.logoAssetId === assetId);
    return frame ? get(db, "SELECT * FROM media_assets WHERE id=? AND organization_id=? AND media_type='IMAGE'", [assetId, frame.organization_id]) : null;
  }
  async function playerFrameFooter(footer, orgId, deviceUuid) {
    if (!footer?.enabled) return null;
    const result = { ...footer };
    if (footer.logoAssetId) {
      const logo = await get(db, 'SELECT id FROM media_assets WHERE id=? AND organization_id=? AND media_type=?', [footer.logoAssetId, orgId, 'IMAGE']);
      result.logo_url = logo ? `/api/player/media/${encodeURIComponent(deviceUuid)}/${encodeURIComponent(logo.id)}` : null;
    } else result.logo_url = null;
    if (footer.widgets?.includes('weather') && footer.weatherResourceId) {
      const resource = await get(db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [footer.weatherResourceId, orgId, 'weather', 'ACTIVE']);
      if (resource) {
        try {
          const refreshed = await refreshWeatherResource(resource);
          const config = parseModuleConfig(refreshed.config_json);
          result.weather = { city: clean(config.city || refreshed.identifier || refreshed.name, 120), timezone: clean(config.timezone, 80) || footer.timezone, unit: config.unit || 'CELSIUS', forecast: config.forecast || null };
        } catch (_) {
          const config = parseModuleConfig(resource.config_json);
          result.weather = { city: clean(config.city || resource.identifier || resource.name, 120), timezone: clean(config.timezone, 80) || footer.timezone, unit: config.unit || 'CELSIUS', forecast: config.forecast || null, unavailable: true };
        }
      } else result.weather = { city: '', forecast: null, unavailable: true };
    }
    if (footer.widgets?.includes('quotes')) result.rates = await Promise.all((footer.currencyPairs || []).map(frameCurrencyRate));
    return result;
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
    const candidate = clean(value || fallback, 60).toLowerCase();
    return module.resourceTypes.find((type) => type.key === candidate) || null;
  }
  async function moduleResourceRows(orgId, moduleKey, playlistId = '') {
    const module = techPlayModule(moduleKey);
    if (!module) return [];
    let resources = await all(db, `SELECT r.*,
      EXISTS (SELECT 1 FROM playlist_techplay_module_resources pmr WHERE pmr.resource_id=r.id AND pmr.playlist_id=?) AS attached,
      (SELECT COUNT(*) FROM playlist_techplay_module_resources pmr2 WHERE pmr2.resource_id=r.id) AS playlist_count
      FROM techplay_module_resources r
      WHERE r.organization_id=? AND r.module_key=?
      ORDER BY r.created_at DESC, r.name COLLATE NOCASE`, [playlistId || '', orgId, module.key]);
    if (module.key === 'weather') {
      const refreshed = [];
      for (const resource of resources) {
        try { refreshed.push(await refreshWeatherResource(resource)); } catch (error) { resource.weather_error = error.message; refreshed.push(resource); }
      }
      resources = refreshed;
    }
    return resources.map((resource) => ({ ...resource, resource_type_label: moduleResourceType(module, resource.resource_type)?.label || resource.resource_type }));
  }
  const moduleViewer = [requireOrganizationRole('ADMIN', 'EDITOR'), requirePermission('content.view')];
  const moduleManager = [requireOrganizationRole('ADMIN', 'EDITOR'), requirePermission('content.create')];
  const modulePathViewer = [requireRole('SUPER_ADMIN')];
  const modulePathManager = [requireRole('SUPER_ADMIN')];
  function moduleRouteOrganizationId(req) { return req.params.orgId || organizationId(req); }
  function registerTechPlayModuleRoutes(prefix, viewerMiddleware, managerMiddleware, attachExtraMiddleware = []) {
    app.get(`${prefix}/techplay/modules`, ...viewerMiddleware, async (req, res) => {
      const orgId = moduleRouteOrganizationId(req);
      const counts = await all(db, 'SELECT module_key, COUNT(*) AS count FROM techplay_module_resources WHERE organization_id=? AND status=? GROUP BY module_key', [orgId, 'ACTIVE']);
      const countByModule = new Map(counts.map((row) => [row.module_key, Number(row.count || 0)]));
      return ok(res, { modules: TECHPLAY_MODULES.map((module) => ({ ...techPlayModulePublic(module), resource_count: countByModule.get(module.key) || 0 })) });
    });
    app.get(`${prefix}/techplay/modules/:moduleKey`, ...viewerMiddleware, async (req, res) => {
      const module = techPlayModule(req.params.moduleKey);
      if (!module) return fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const orgId = moduleRouteOrganizationId(req);
      const playlistId = clean(req.query.playlistId || req.query.playlist_id, 100);
      if (playlistId && !(await get(db, 'SELECT id FROM playlists WHERE id=? AND organization_id=? AND status=?', [playlistId, orgId, 'ACTIVE']))) return fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
      const resources = await moduleResourceRows(orgId, module.key, playlistId);
      return ok(res, { module: techPlayModulePublic(module), playlistId: playlistId || null, resources: resources.map(moduleResourcePublic), ...(module.key === 'frame' ? { layouts: Object.values(FRAME_LAYOUTS) } : {}) });
    });
    app.patch(`${prefix}/techplay/modules/:moduleKey/resources/:resourceId/schedule`, ...managerMiddleware, async (req, res) => {
      const module = techPlayModule(req.params.moduleKey);
      if (!module) return fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const orgId = moduleRouteOrganizationId(req), resourceId = clean(req.params.resourceId, 100);
      const resource = await get(db, 'SELECT id FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [resourceId, orgId, module.key, 'ACTIVE']);
      if (!resource) return fail(res, 404, 'TECHPLAY_MODULE_RESOURCE_NOT_FOUND', 'Conteúdo não encontrado nesta empresa.');
      const schedule = await validateContentSchedule(req, res, orgId);
      if (!schedule) return undefined;
      const stamp = nowIso();
      await withTransaction(db, async () => {
        await run(db, 'UPDATE techplay_module_resources SET schedule_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [JSON.stringify(schedule), stamp, resourceId, orgId, module.key]);
        await run(db, 'UPDATE playlist_techplay_module_resources SET schedule_json=NULL,updated_at=? WHERE resource_id=? AND organization_id=?', [stamp, resourceId, orgId]);
        await audit(db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_MODULE_RESOURCE_SCHEDULE_UPDATED', null, { organizationId: orgId, moduleKey: module.key, schedule });
      });
      return ok(res, { schedule });
    });
    app.delete(`${prefix}/techplay/modules/:moduleKey/resources/:resourceId/schedule`, ...managerMiddleware, async (req, res) => {
      const module = techPlayModule(req.params.moduleKey);
      if (!module) return fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const orgId = moduleRouteOrganizationId(req), resourceId = clean(req.params.resourceId, 100);
      const resource = await get(db, 'SELECT id FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [resourceId, orgId, module.key, 'ACTIVE']);
      if (!resource) return fail(res, 404, 'TECHPLAY_MODULE_RESOURCE_NOT_FOUND', 'Conteúdo não encontrado nesta empresa.');
      await run(db, 'UPDATE techplay_module_resources SET schedule_json=NULL,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [nowIso(), resourceId, orgId, module.key]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_MODULE_RESOURCE_SCHEDULE_DELETED', null, { organizationId: orgId, moduleKey: module.key });
      return ok(res, { deleted: true });
    });
    app.get(`${prefix}/techplay/modules/music/radios/search`, ...viewerMiddleware, async (req, res) => {
      const name = clean(req.query.name, 100);
      const countryCode = clean(req.query.countryCode, 2).toUpperCase();
      const genre = clean(req.query.genre, 40).toLowerCase();
      const allowedCountries = new Set(['BR', 'PT', 'US', 'AR']);
      const allowedGenres = new Set(['sertanejo', 'pop', 'rock', 'news', 'gospel']);
      if (countryCode && !allowedCountries.has(countryCode)) return fail(res, 400, 'INVALID_RADIO_COUNTRY', 'País inválido.');
      if (genre && !allowedGenres.has(genre)) return fail(res, 400, 'INVALID_RADIO_GENRE', 'Gênero inválido.');
      const cacheKey = `${countryCode}|${genre}|${name.toLocaleLowerCase()}`;
      const cached = radioDirectoryCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) return ok(res, { stations: cached.stations });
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
        stations = stations.slice(0, 36).filter((station) => validExternalUrl(station.stream_url)).map((station) => ({
          id: clean(String(station.id), 100), name: clean(station.name, 160), country: clean(station.country, 80), countryCode: clean(station.country, 2).toUpperCase(),
          tags: clean(Array.isArray(station.tags) ? station.tags.join(', ') : station.tags, 240), codec: clean(station.content_type, 20), bitrate: 0, homepage: validExternalUrl(station.website), stationUrl: validExternalUrl(station.station_url), streamUrl: validExternalUrl(station.stream_url), favicon: validExternalUrl(station.logo_url)
        })).filter((station) => station.name && station.streamUrl);
        if (radioDirectoryCache.size >= 50) radioDirectoryCache.delete(radioDirectoryCache.keys().next().value);
        radioDirectoryCache.set(cacheKey, { stations, expiresAt: Date.now() + 60 * 60 * 1000 });
        return ok(res, { stations });
      } catch (_) { return fail(res, 502, 'RADIO_SEARCH_UNAVAILABLE', 'Não foi possível buscar rádios agora. Tente novamente em instantes.'); }
    });
    app.post(`${prefix}/techplay/modules/music/upload`, ...managerMiddleware,
      (req, res, next) => mediaUpload.array('files', 30)(req, res, (error) => error ? failMediaUpload(res, error) : next()),
      mediaUploadCleanup,
      async (req, res) => {
        if (!(req.files || []).length || req.files.some((file) => !/\.mp3$/i.test(file.originalname || '') || file.mimetype !== 'audio/mpeg')) return fail(res, 400, 'MP3_REQUIRED', 'Selecione somente arquivos MP3.');
        return saveMediaUploads(req, res, moduleRouteOrganizationId(req), prefix === '/api/org' ? '/api/org/media' : `/api/organizations/${encodeURIComponent(moduleRouteOrganizationId(req))}/media`);
      });
    app.get(`${prefix}/techplay/modules/weather/geocode`, ...viewerMiddleware, async (req, res) => {
      try { const locations = await weatherGeocodeLocations({ city: req.query.city, countryCode: req.query.countryCode }); if (!locations.length) throw Object.assign(new Error('Cidade não encontrada. Confira o nome informado.'), { statusCode: 404, code: 'WEATHER_LOCATION_NOT_FOUND' }); return ok(res, { locations }); } catch (error) { return fail(res, error.statusCode || 502, error.code || 'WEATHER_GEOCODE_FAILED', error.message); }
    });
    app.get(`${prefix}/techplay/modules/weather/reverse-geocode`, ...viewerMiddleware, async (req, res) => {
      try { return ok(res, { location: await weatherReverseGeocode({ latitude: req.query.latitude, longitude: req.query.longitude }) }); } catch (error) { return fail(res, error.statusCode || 502, error.code || 'WEATHER_REVERSE_GEOCODE_FAILED', error.message); }
    });
    app.get(`${prefix}/techplay/modules/weather/forecast`, ...viewerMiddleware, async (req, res) => {
      try {
        const latitude = Number(req.query.latitude); const longitude = Number(req.query.longitude); const unit = String(req.query.unit || 'CELSIUS').toUpperCase();
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return fail(res, 400, 'WEATHER_COORDINATES_REQUIRED', 'Informe coordenadas válidas.');
        return ok(res, { forecast: await weatherForecast({ latitude, longitude }, unit === 'FAHRENHEIT' ? 'FAHRENHEIT' : 'CELSIUS') });
      } catch (error) { return fail(res, error.statusCode || 502, error.code || 'WEATHER_FORECAST_FAILED', error.message); }
    });
    app.post(`${prefix}/techplay/modules/youtube/lives`, ...managerMiddleware, async (req, res) => {
      const youtubeUrl = validExternalUrl(req.body.youtubeUrl || req.body.url);
      if (!youtubeUrl || !/(?:youtube\.com|youtu\.be)\//i.test(youtubeUrl)) return fail(res, 400, 'INVALID_YOUTUBE_LIVE_URL', 'Informe um link válido de uma live do YouTube.');
      const orgId = moduleRouteOrganizationId(req);
      let remote;
      try {
        remote = await tecredes.convertLive(youtubeUrl);
      } catch (error) {
        return fail(res, error.statusCode || 502, error.code || 'TECREDES_LIVE_UNAVAILABLE', error.message || 'Não foi possível gerar a live no servidor do Tec Redes.');
      }
      if (!remote?.videoId || !remote?.serverUrl) return fail(res, 502, 'TECREDES_LIVE_INVALID_RESPONSE', 'O servidor do Tec Redes não retornou os dados da live.');
      const metadata = remote.metadata && typeof remote.metadata === 'object' ? remote.metadata : {};
      const resourceId = id(), stamp = nowIso();
      const title = clean(metadata.title || remote.videoId, 160);
      const channel = clean(metadata.channel, 160) || null;
      const config = {
        sourceUrl: youtubeUrl,
        videoId: clean(remote.videoId, 120),
        token: clean(remote.token, 240) || null,
        serverUrl: validExternalUrl(remote.serverUrl) || null,
        title,
        channel,
        status: clean(remote.status, 40) || 'active',
        remoteOwner: tecredes.liveOwner,
        remoteCreatedAt: clean(remote.createdAt, 80) || stamp,
        persistenceOrder: remote.persistenceOrder ?? null
      };
      await run(db, `INSERT INTO techplay_module_resources
        (id,organization_id,module_key,resource_type,name,url,identifier,config_json,status,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)`, [resourceId, orgId, 'youtube', 'live', title, youtubeUrl, config.videoId, JSON.stringify(config), 'ACTIVE', stamp, stamp]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_YOUTUBE_LIVE_CREATED', null, { organizationId: orgId, videoId: config.videoId });
      const resource = await moduleResourceRows(orgId, 'youtube').then((rows) => rows.find((row) => row.id === resourceId));
      return ok(res, { resource: moduleResourcePublic(resource) });
    });
    app.post(`${prefix}/techplay/modules/youtube/lives/:resourceId/stop`, ...managerMiddleware, async (req, res) => {
      const orgId = moduleRouteOrganizationId(req), resourceId = clean(req.params.resourceId, 100);
      const resource = await get(db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND resource_type=? AND status=?', [resourceId, orgId, 'youtube', 'live', 'ACTIVE']);
      if (!resource) return fail(res, 404, 'TECHPLAY_YOUTUBE_LIVE_NOT_FOUND', 'Live do YouTube não encontrada.');
      let config = {};
      try { config = JSON.parse(resource.config_json || '{}'); } catch (_) { config = {}; }
      const videoId = clean(config.videoId || resource.identifier, 120);
      if (!videoId) return fail(res, 400, 'TECHPLAY_YOUTUBE_LIVE_ID_MISSING', 'A live não possui um identificador válido.');
      try {
        await tecredes.stopLive(videoId);
      } catch (error) {
        return fail(res, error.statusCode || 502, error.code || 'TECREDES_LIVE_STOP_FAILED', error.message || 'Não foi possível finalizar a live no servidor do Tec Redes.');
      }
      const nextConfig = { ...config, status: 'stopped', stoppedAt: nowIso() };
      await run(db, 'UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [JSON.stringify(nextConfig), nowIso(), resourceId, orgId, 'youtube']);
      await audit(db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_YOUTUBE_LIVE_STOPPED', null, { organizationId: orgId, videoId });
      const updated = await moduleResourceRows(orgId, 'youtube').then((rows) => rows.find((row) => row.id === resourceId));
      return ok(res, { resource: moduleResourcePublic(updated) });
    });
    app.post(`${prefix}/techplay/modules/:moduleKey/resources`, ...managerMiddleware, async (req, res) => {
      const module = techPlayModule(req.params.moduleKey);
      if (!module) return fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const name = clean(req.body.name, 160);
      const type = moduleResourceType(module, req.body.resourceType || req.body.resource_type, module.resourceTypes[0]?.key);
      let resourceUrl = req.body.url ? validExternalUrl(req.body.url) : null;
      const submittedConfig = req.body.config && typeof req.body.config === 'object' ? req.body.config : {};
      const identifier = clean(req.body.identifier || req.body.handle || req.body.city || submittedConfig.city || req.body.code, 180) || null;
      const normalizedConfig = moduleResourceConfig(submittedConfig, module.key);
      const orgId = moduleRouteOrganizationId(req);
      if (module.key === 'championships') {
        const source = await get(db, 'SELECT id,name,url FROM external_content_sources WHERE id=? AND organization_id=? AND status=?', [clean(normalizedConfig.sourceId, 100), orgId, 'ACTIVE']);
        if (!source || !normalizedConfig.leagueCode || !['landscape', 'portrait'].includes(normalizedConfig.orientation)) return fail(res, 400, 'INVALID_CHAMPIONSHIP_SOURCE', 'Selecione um campeonato, uma orientação e uma fonte RSS ativa desta empresa.');
        normalizedConfig.sourceName = source.name;
        resourceUrl = source.url;
      }
      if (!name || !type || (req.body.url && !resourceUrl) || (module.key === 'frame' && !normalizedConfig.layoutKey)) return fail(res, 400, 'INVALID_TECHPLAY_MODULE_RESOURCE', 'Confira o modelo, as regiões e as opções do rodapé.');
      const resourceId = id(), stamp = nowIso();
      await run(db, `INSERT INTO techplay_module_resources
        (id,organization_id,module_key,resource_type,name,url,identifier,config_json,status,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)`, [resourceId, orgId, module.key, type.key, name, resourceUrl, identifier, JSON.stringify(normalizedConfig), 'ACTIVE', stamp, stamp]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_MODULE_RESOURCE_CREATED', null, { organizationId: orgId, moduleKey: module.key, resourceType: type.key });
      const resource = await moduleResourceRows(orgId, module.key).then((rows) => rows.find((row) => row.id === resourceId));
      return ok(res, { resource: moduleResourcePublic(resource) });
    });
    app.patch(`${prefix}/techplay/modules/:moduleKey/resources/:resourceId`, ...managerMiddleware, async (req, res) => {
      const module = techPlayModule(req.params.moduleKey);
      if (!module) return fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const orgId = moduleRouteOrganizationId(req), resourceId = clean(req.params.resourceId, 100);
      const current = await get(db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=?', [resourceId, orgId, module.key]);
      if (!current) return fail(res, 404, 'TECHPLAY_MODULE_RESOURCE_NOT_FOUND', 'Recurso não encontrado.');
      const name = clean(req.body.name ?? current.name, 160);
      const type = moduleResourceType(module, req.body.resourceType || req.body.resource_type, current.resource_type);
      let resourceUrl = req.body.url === undefined ? current.url : (req.body.url ? validExternalUrl(req.body.url) : null);
      const submittedConfig = req.body.config && typeof req.body.config === 'object' ? req.body.config : {};
      const identifier = req.body.identifier === undefined && req.body.handle === undefined ? clean(submittedConfig.city || current.identifier, 180) || null : clean(req.body.identifier || req.body.handle, 180) || null;
      const status = ['ACTIVE', 'INACTIVE'].includes(req.body.status) ? req.body.status : current.status;
      const normalizedConfig = req.body.config === undefined ? null : moduleResourceConfig(submittedConfig, module.key);
      if (module.key === 'championships' && normalizedConfig) {
        const source = await get(db, 'SELECT id,name,url FROM external_content_sources WHERE id=? AND organization_id=? AND status=?', [clean(normalizedConfig.sourceId, 100), orgId, 'ACTIVE']);
        if (!source || !normalizedConfig.leagueCode || !['landscape', 'portrait'].includes(normalizedConfig.orientation)) return fail(res, 400, 'INVALID_CHAMPIONSHIP_SOURCE', 'Selecione um campeonato, uma orientação e uma fonte RSS ativa desta empresa.');
        normalizedConfig.sourceName = source.name;
        resourceUrl = source.url;
      }
      if (!name || !type || (req.body.url && !resourceUrl) || (module.key === 'frame' && req.body.config !== undefined && !normalizedConfig.layoutKey)) return fail(res, 400, 'INVALID_TECHPLAY_MODULE_RESOURCE', 'Confira o modelo, as regiões e as opções do rodapé.');
      const config = req.body.config === undefined ? current.config_json : JSON.stringify(normalizedConfig);
      await run(db, `UPDATE techplay_module_resources SET resource_type=?,name=?,url=?,identifier=?,config_json=?,status=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?`, [type.key, name, resourceUrl, identifier, config, status, nowIso(), resourceId, orgId, module.key]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_MODULE_RESOURCE_UPDATED', null, { organizationId: orgId, moduleKey: module.key });
      const resource = await moduleResourceRows(orgId, module.key).then((rows) => rows.find((row) => row.id === resourceId));
      return ok(res, { resource: moduleResourcePublic(resource) });
    });
    app.delete(`${prefix}/techplay/modules/:moduleKey/resources/:resourceId`, ...managerMiddleware, async (req, res) => {
      const module = techPlayModule(req.params.moduleKey);
      if (!module) return fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const orgId = moduleRouteOrganizationId(req), resourceId = clean(req.params.resourceId, 100);
      const resource = await get(db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=?', [resourceId, orgId, module.key]);
      if (!resource) return fail(res, 404, 'TECHPLAY_MODULE_RESOURCE_NOT_FOUND', 'Recurso não encontrado.');
      const musicLinks = module.key === 'music' && resource.resource_type === 'playlist' ? await all(db, 'SELECT DISTINCT playlist_id FROM playlist_music_resource_items WHERE resource_id=?', [resourceId]) : [];
      for (const link of musicLinks) {
        await withTransaction(db, async () => {
          await run(db, 'DELETE FROM playlist_items WHERE id IN (SELECT playlist_item_id FROM playlist_music_resource_items WHERE playlist_id=? AND resource_id=?)', [link.playlist_id, resourceId]);
          await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=?', [nowIso(), link.playlist_id]);
        });
      }
      await run(db, 'DELETE FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=?', [resourceId, orgId, module.key]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_MODULE_RESOURCE_DELETED', null, { organizationId: orgId, moduleKey: module.key });
      return ok(res, { deleted: true, resourceId });
    });
    app.post(`${prefix}/techplay/modules/tiktok/resources/:resourceId/videos`, ...managerMiddleware, async (req, res) => {
      const orgId = moduleRouteOrganizationId(req), resourceId = clean(req.params.resourceId, 100);
      const resource = await get(db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [resourceId, orgId, 'tiktok', 'ACTIVE']);
      if (!resource || !['playlist', 'collection'].includes(resource.resource_type)) return fail(res, 404, 'TIKTOK_PLAYLIST_NOT_FOUND', 'Playlist pública do TikTok não encontrada.');
      const videoUrl = validExternalUrl(req.body.url);
      if (!videoUrl || !/tiktok\.com/i.test(videoUrl)) return fail(res, 400, 'INVALID_TIKTOK_VIDEO_URL', 'Informe um link público válido do TikTok.');
      let config = {};
      try { config = JSON.parse(resource.config_json || '{}'); } catch (_) { config = {}; }
      const videoLinks = Array.isArray(config.videoLinks) ? config.videoLinks.filter((item) => item && item.url) : [];
      if (videoLinks.length >= 20) return fail(res, 400, 'TIKTOK_PLAYLIST_LIMIT', 'Cada playlist pública pode ter até 20 vídeos.');
      const thumbnailUrl = validExternalUrl(req.body.thumbnailUrl || req.body.thumbnail_url) || null;
      const authorName = clean(req.body.authorName || req.body.author_name, 180) || null;
      const authorUsername = clean(req.body.authorUsername || req.body.author_username, 120) || null;
      const caption = clean(req.body.caption, 500) || null;
      const embeddedVideoId = clean(req.body.videoId || req.body.video_id || videoUrl.match(/\/video\/(\d+)/i)?.[1], 80) || null;
      const normalizedUrl = clean(req.body.normalizedUrl || req.body.normalized_url || videoUrl, 500) || videoUrl;
      const metadataStatus = clean(req.body.metadataStatus || req.body.metadata_status, 40) || (thumbnailUrl || authorName || authorUsername || caption ? 'ready' : 'pending');
      const usernameFromUrl = videoUrl.match(/tiktok\.com\/@([^/]+)/i)?.[1] || null;
      const videoAuthorUsername = authorUsername || usernameFromUrl;
      const video = { id: id(), url: videoUrl, normalizedUrl, videoId: embeddedVideoId, title: clean(req.body.title, 180) || caption || videoUrl, caption, authorName: authorName || (videoAuthorUsername ? `@${videoAuthorUsername}` : null), authorUsername: videoAuthorUsername, thumbnailUrl, metadataStatus, active: true, createdAt: nowIso() };
      if (!thumbnailUrl && !authorName && !authorUsername && !caption) {
        try {
          const metadata = await resolveTikTokMetadata(normalizedUrl, { force: true });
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
      await run(db, 'UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [JSON.stringify(nextConfig), nowIso(), resourceId, orgId, 'tiktok']);
      await audit(db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_TIKTOK_VIDEO_CREATED', null, { organizationId: orgId, videoId: video.id });
      resource.config_json = JSON.stringify(nextConfig);
      return ok(res, { video, resource: moduleResourcePublic(resource) });
    });
    app.post(`${prefix}/techplay/modules/tiktok/resources/:resourceId/metadata/refresh`, ...managerMiddleware, async (req, res) => {
      const orgId = moduleRouteOrganizationId(req), resourceId = clean(req.params.resourceId, 100);
      const resource = await get(db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [resourceId, orgId, 'tiktok', 'ACTIVE']);
      if (!resource || !['playlist', 'collection'].includes(resource.resource_type)) return fail(res, 404, 'TIKTOK_PLAYLIST_NOT_FOUND', 'Playlist pública do TikTok não encontrada.');
      let config = {};
      try { config = JSON.parse(resource.config_json || '{}'); } catch (_) { config = {}; }
      const videoLinks = Array.isArray(config.videoLinks) ? config.videoLinks.map((item) => ({ ...item })) : [];
      for (const video of videoLinks) {
        const metadata = await resolveTikTokMetadata(video.normalizedUrl || video.url, { force: true });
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
      await run(db, 'UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [JSON.stringify(nextConfig), nowIso(), resourceId, orgId, 'tiktok']);
      await audit(db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_TIKTOK_METADATA_REFRESHED', null, { organizationId: orgId, videoCount: videoLinks.length });
      return ok(res, { resource: moduleResourcePublic({ ...resource, config_json: JSON.stringify(nextConfig) }) });
    });
    app.delete(`${prefix}/techplay/modules/tiktok/resources/:resourceId/videos/:videoId`, ...managerMiddleware, async (req, res) => {
      const orgId = moduleRouteOrganizationId(req), resourceId = clean(req.params.resourceId, 100), videoId = clean(req.params.videoId, 100);
      const resource = await get(db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [resourceId, orgId, 'tiktok', 'ACTIVE']);
      if (!resource || !['playlist', 'collection'].includes(resource.resource_type)) return fail(res, 404, 'TIKTOK_PLAYLIST_NOT_FOUND', 'Playlist pública do TikTok não encontrada.');
      let config = {};
      try { config = JSON.parse(resource.config_json || '{}'); } catch (_) { config = {}; }
      const videoLinks = Array.isArray(config.videoLinks) ? config.videoLinks.filter((item) => item && item.id !== videoId) : [];
      if (videoLinks.length === (Array.isArray(config.videoLinks) ? config.videoLinks.length : 0)) return fail(res, 404, 'TIKTOK_VIDEO_NOT_FOUND', 'Vídeo não encontrado na playlist.');
      const nextConfig = { ...config, videoLinks, videos: videoLinks.length, activeVideos: videoLinks.filter((item) => item.active !== false).length };
      await run(db, 'UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [JSON.stringify(nextConfig), nowIso(), resourceId, orgId, 'tiktok']);
      await audit(db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_TIKTOK_VIDEO_DELETED', null, { organizationId: orgId, videoId });
      return ok(res, { deleted: true, resourceId, videoId });
    });
    app.patch(`${prefix}/techplay/modules/tiktok/resources/:resourceId/videos/:videoId`, ...managerMiddleware, async (req, res) => {
      const orgId = moduleRouteOrganizationId(req), resourceId = clean(req.params.resourceId, 100), videoId = clean(req.params.videoId, 100);
      const resource = await get(db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [resourceId, orgId, 'tiktok', 'ACTIVE']);
      if (!resource || !['playlist', 'collection'].includes(resource.resource_type)) return fail(res, 404, 'TIKTOK_PLAYLIST_NOT_FOUND', 'Playlist pública do TikTok não encontrada.');
      let config = {};
      try { config = JSON.parse(resource.config_json || '{}'); } catch (_) { config = {}; }
      const videoLinks = Array.isArray(config.videoLinks) ? config.videoLinks.map((item) => ({ ...item })) : [];
      const video = videoLinks.find((item) => item.id === videoId);
      if (!video) return fail(res, 404, 'TIKTOK_VIDEO_NOT_FOUND', 'Vídeo não encontrado na playlist.');
      if (req.body.active !== undefined) video.active = Boolean(req.body.active);
      if (req.body.title !== undefined) video.title = clean(req.body.title, 180) || video.title;
      const nextConfig = { ...config, videoLinks, videos: videoLinks.length, activeVideos: videoLinks.filter((item) => item.active !== false).length };
      await run(db, 'UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [JSON.stringify(nextConfig), nowIso(), resourceId, orgId, 'tiktok']);
      await audit(db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_TIKTOK_VIDEO_UPDATED', null, { organizationId: orgId, videoId });
      return ok(res, { video, resource: moduleResourcePublic({ ...resource, config_json: JSON.stringify(nextConfig) }) });
    });
    app.post(`${prefix}/techplay/modules/tiktok/resources/:resourceId/videos/:videoId/reorder`, ...managerMiddleware, async (req, res) => {
      const orgId = moduleRouteOrganizationId(req), resourceId = clean(req.params.resourceId, 100), videoId = clean(req.params.videoId, 100), direction = clean(req.body.direction, 20).toLowerCase();
      const resource = await get(db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [resourceId, orgId, 'tiktok', 'ACTIVE']);
      if (!resource || !['playlist', 'collection'].includes(resource.resource_type)) return fail(res, 404, 'TIKTOK_PLAYLIST_NOT_FOUND', 'Playlist pública do TikTok não encontrada.');
      if (!['top', 'bottom'].includes(direction)) return fail(res, 400, 'INVALID_TIKTOK_VIDEO_ORDER', 'Ordem de vídeo inválida.');
      let config = {};
      try { config = JSON.parse(resource.config_json || '{}'); } catch (_) { config = {}; }
      const videoLinks = Array.isArray(config.videoLinks) ? [...config.videoLinks] : [];
      const currentIndex = videoLinks.findIndex((item) => item?.id === videoId);
      if (currentIndex < 0) return fail(res, 404, 'TIKTOK_VIDEO_NOT_FOUND', 'Vídeo não encontrado na playlist.');
      const [video] = videoLinks.splice(currentIndex, 1);
      videoLinks.splice(direction === 'top' ? 0 : videoLinks.length, 0, video);
      const nextConfig = { ...config, videoLinks, videos: videoLinks.length, activeVideos: videoLinks.filter((item) => item.active !== false).length };
      await run(db, 'UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [JSON.stringify(nextConfig), nowIso(), resourceId, orgId, 'tiktok']);
      await audit(db, req.session.user.id, req.session.user.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_TIKTOK_VIDEO_REORDERED', null, { organizationId: orgId, videoId, direction });
      return ok(res, { resource: moduleResourcePublic({ ...resource, config_json: JSON.stringify(nextConfig) }) });
    });
    app.post(`${prefix}/techplay/modules/:moduleKey/resources/:resourceId/attach-to-playlist`, ...managerMiddleware, ...attachExtraMiddleware, async (req, res) => {
      const module = techPlayModule(req.params.moduleKey);
      if (!module) return fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const orgId = moduleRouteOrganizationId(req), resourceId = clean(req.params.resourceId, 100), playlistId = clean(req.body.playlistId || req.body.playlist_id, 100);
      if (!playlistId) return fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
      const [resource, playlist] = await Promise.all([
        get(db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key=? AND status=?', [resourceId, orgId, module.key, 'ACTIVE']),
        get(db, 'SELECT id FROM playlists WHERE id=? AND organization_id=? AND status=?', [playlistId, orgId, 'ACTIVE'])
      ]);
      if (!resource) return fail(res, 404, 'TECHPLAY_MODULE_RESOURCE_NOT_FOUND', 'Recurso não encontrado.');
      if (!playlist) return fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
      const stamp = nowIso();
      const zoneId = await playlistTargetZoneId(orgId, playlistId, req.body.zoneId || req.body.zone_id);
      const existing = await get(db, 'SELECT id FROM playlist_techplay_module_resources WHERE playlist_id=? AND resource_id=?', [playlistId, resourceId]);
      if (existing) {
        await withTransaction(db, async () => {
          await run(db, 'UPDATE playlist_techplay_module_resources SET zone_id=?,updated_at=? WHERE id=?', [zoneId, stamp, existing.id]);
          await run(db, 'UPDATE playlist_items SET zone_id=?,updated_at=? WHERE id IN (SELECT playlist_item_id FROM playlist_music_resource_items WHERE playlist_id=? AND resource_id=?)', [zoneId, stamp, playlistId, resourceId]);
          await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
        });
        return ok(res, { attached: false, alreadyAttached: true, playlistId, resourceId, zoneId });
      }
      if (module.key === 'frame') {
        const audioItem = await get(db, `SELECT pi.id FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id WHERE pi.playlist_id=? AND ma.media_type='AUDIO' LIMIT 1`, [playlistId]);
        if (audioItem) return fail(res, 409, 'PLAYLIST_AUDIO_FRAME_UNSUPPORTED', 'Remova os áudios da playlist antes de configurar uma diagramação por regiões.');
        const currentFrame = await get(db, `SELECT r.id FROM playlist_techplay_module_resources pmr JOIN techplay_module_resources r ON r.id=pmr.resource_id WHERE pmr.playlist_id=? AND pmr.organization_id=? AND r.module_key='frame' AND r.status='ACTIVE' LIMIT 1`, [playlistId, orgId]);
        if (currentFrame) return fail(res, 409, 'PLAYLIST_FRAME_ALREADY_ASSIGNED', 'Esta playlist já tem uma diagramação. Desvincule a atual antes de escolher outra.');
      }
      let musicAssets = [];
      if (module.key === 'music' && resource.resource_type === 'playlist') {
        const frame = await get(db, `SELECT r.id FROM playlist_techplay_module_resources pmr JOIN techplay_module_resources r ON r.id=pmr.resource_id WHERE pmr.playlist_id=? AND pmr.organization_id=? AND r.module_key='frame' AND r.status='ACTIVE' LIMIT 1`, [playlistId, orgId]);
        if (frame) return fail(res, 409, 'PLAYLIST_AUDIO_FRAME_UNSUPPORTED', 'Playlists MP3 usam reprodução em tela cheia; remova a diagramação antes de adicioná-las.');
        const musicConfig = parseModuleConfig(resource.config_json);
        const assetIds = Array.isArray(musicConfig.assetIds) ? musicConfig.assetIds : [];
        musicAssets = assetIds.length ? await all(db, `SELECT id,media_type FROM media_assets WHERE organization_id=? AND id IN (${assetIds.map(() => '?').join(',')})`, [orgId, ...assetIds]) : [];
        if (musicAssets.length !== assetIds.length || musicAssets.some((asset) => asset.media_type !== 'AUDIO')) return fail(res, 400, 'MUSIC_PLAYLIST_MEDIA_INVALID', 'A playlist musical contém arquivos MP3 indisponíveis.');
      }
      const order = await get(db, 'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM playlist_techplay_module_resources WHERE playlist_id=?', [playlistId]);
      await withTransaction(db, async () => {
        await run(db, `INSERT INTO playlist_techplay_module_resources(id,playlist_id,organization_id,resource_id,sort_order,duration_seconds,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)`, [id(), playlistId, orgId, resourceId, Number(order?.next_order || 0), Number(req.body.durationSeconds || 10), zoneId, stamp, stamp]);
        if (musicAssets.length) {
          let nextOrder = Number((await get(db, 'SELECT COALESCE(MAX(sort_order),-1)+1 AS next_order FROM playlist_items WHERE playlist_id=?', [playlistId]))?.next_order || 0);
          for (const asset of musicAssets) {
            const playlistItemId = id();
            await run(db, 'INSERT INTO playlist_items(id,playlist_id,media_asset_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,0,?,?,?)', [playlistItemId, playlistId, asset.id, nextOrder++, -1, zoneId, stamp, stamp]);
            await run(db, 'INSERT INTO playlist_music_resource_items(id,playlist_id,resource_id,playlist_item_id) VALUES(?,?,?,?)', [id(), playlistId, resourceId, playlistItemId]);
          }
        }
        await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
        await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'TECHPLAY_MODULE_RESOURCE_ATTACHED', null, { organizationId: orgId, resourceId, moduleKey: module.key });
      });
      return ok(res, { attached: true, alreadyAttached: false, playlistId, resourceId });
    });
    app.post(`${prefix}/techplay/modules/:moduleKey/resources/:resourceId/duplicate-to-playlist`, ...managerMiddleware, ...attachExtraMiddleware, async (req, res) => {
      const module = techPlayModule(req.params.moduleKey);
      if (!module) return fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const orgId = moduleRouteOrganizationId(req);
      const resourceId = clean(req.params.resourceId, 100);
      const playlistId = clean(req.body.playlistId || req.body.playlist_id, 100);
      const source = await get(db, `SELECT pmr.id AS association_id,pmr.sort_order,pmr.duration_seconds,pmr.zone_id,
        COALESCE(r.schedule_json,pmr.schedule_json) AS effective_schedule_json,
        r.id AS resource_id,r.organization_id,r.module_key,r.resource_type,r.name,r.url,r.identifier,r.config_json,r.status
        FROM playlist_techplay_module_resources pmr
        JOIN techplay_module_resources r ON r.id=pmr.resource_id
        WHERE pmr.playlist_id=? AND pmr.organization_id=? AND pmr.resource_id=? AND r.module_key=? AND r.status='ACTIVE'`, [playlistId, orgId, resourceId, module.key]);
      if (!source) return fail(res, 404, 'TECHPLAY_MODULE_RESOURCE_NOT_ATTACHED', 'Este conteúdo não está associado à playlist.');
      const playlist = await get(db, 'SELECT id FROM playlists WHERE id=? AND organization_id=? AND status=?', [playlistId, orgId, 'ACTIVE']);
      if (!playlist) return fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
      const newResourceId = id();
      const associationId = id();
      const stamp = nowIso();
      const copyName = clean(`${source.name} (cópia)`, 160);
      try {
        await withTransaction(db, async () => {
          await run(db, `INSERT INTO techplay_module_resources
            (id,organization_id,module_key,resource_type,name,url,identifier,config_json,schedule_json,status,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, [newResourceId, orgId, source.module_key, source.resource_type, copyName, source.url, source.identifier, source.config_json || '{}', source.effective_schedule_json || null, 'ACTIVE', stamp, stamp]);
          await run(db, `INSERT INTO playlist_techplay_module_resources
            (id,playlist_id,organization_id,resource_id,sort_order,duration_seconds,zone_id,schedule_json,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?)`, [associationId, playlistId, orgId, newResourceId, Number(source.sort_order || 0) + 1, source.duration_seconds, source.zone_id || 'main', null, stamp, stamp]);
          if (module.key === 'music') {
            const sourceItems = await all(db, `SELECT pi.media_asset_id,pi.sort_order,pi.duration_seconds,pi.muted,pi.zone_id
              FROM playlist_music_resource_items pmri JOIN playlist_items pi ON pi.id=pmri.playlist_item_id
              WHERE pmri.playlist_id=? AND pmri.resource_id=? ORDER BY pi.sort_order,pi.created_at`, [playlistId, resourceId]);
            for (const item of sourceItems) {
              const playlistItemId = id();
              await run(db, `INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at)
                VALUES(?,?,?,NULL,?,?,?,?,?,?)`, [playlistItemId, playlistId, item.media_asset_id, Number(item.sort_order || 0), item.duration_seconds, normalizeBooleanFlag(item.muted) ? 1 : 0, item.zone_id || 'main', stamp, stamp]);
              await run(db, 'INSERT INTO playlist_music_resource_items(id,playlist_id,resource_id,playlist_item_id) VALUES(?,?,?,?)', [id(), playlistId, newResourceId, playlistItemId]);
            }
          }
          await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
          await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'TECHPLAY_MODULE_RESOURCE_DUPLICATED', null, { organizationId: orgId, sourceResourceId: resourceId, resourceId: newResourceId, moduleKey: module.key });
        });
      } catch (error) {
        return fail(res, error.statusCode || 500, error.code || 'TECHPLAY_MODULE_RESOURCE_DUPLICATE_FAILED', error.message || 'Não foi possível duplicar o conteúdo.');
      }
      return ok(res, { resourceId: newResourceId, associationId, playlistId });
    });
    app.delete(`${prefix}/techplay/modules/:moduleKey/resources/:resourceId/from-playlist`, ...managerMiddleware, ...attachExtraMiddleware, async (req, res) => {
      const module = techPlayModule(req.params.moduleKey);
      if (!module) return fail(res, 404, 'TECHPLAY_MODULE_NOT_FOUND', 'Módulo não encontrado.');
      const orgId = moduleRouteOrganizationId(req), resourceId = clean(req.params.resourceId, 100), playlistId = clean(req.body.playlistId || req.body.playlist_id, 100);
      const link = await get(db, `SELECT pmr.id FROM playlist_techplay_module_resources pmr JOIN techplay_module_resources r ON r.id=pmr.resource_id WHERE pmr.playlist_id=? AND pmr.organization_id=? AND pmr.resource_id=? AND r.module_key=?`, [playlistId, orgId, resourceId, module.key]);
      if (!link) return fail(res, 404, 'TECHPLAY_MODULE_RESOURCE_NOT_ATTACHED', 'Recurso não associado a esta playlist.');
      await withTransaction(db, async () => {
        await run(db, 'DELETE FROM playlist_items WHERE id IN (SELECT playlist_item_id FROM playlist_music_resource_items WHERE playlist_id=? AND resource_id=?)', [playlistId, resourceId]);
        await run(db, 'DELETE FROM playlist_techplay_module_resources WHERE id=?', [link.id]);
        await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [nowIso(), playlistId, orgId]);
      });
      return ok(res, { detached: true, playlistId, resourceId });
    });
  }
  registerTechPlayModuleRoutes('/api/org', moduleViewer, moduleManager, [playlistManager]);
  registerTechPlayModuleRoutes('/api/organizations/:orgId', modulePathViewer, modulePathManager);
  function techPlayTikTokXmlEscape(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }
  app.get('/api/techplay/public/tiktok/resources/:resourceId/rss.xml', async (req, res) => {
    const resourceId = clean(req.params.resourceId, 100);
    const resource = await get(db, 'SELECT * FROM techplay_module_resources WHERE id=? AND module_key=? AND resource_type IN (?,?) AND status=?', [resourceId, 'tiktok', 'playlist', 'collection', 'ACTIVE']);
    if (!resource) return res.status(404).type('text/plain').send('TikTok playlist not found');
    let config = {};
    try { config = JSON.parse(resource.config_json || '{}'); } catch (_) { config = {}; }
    const videos = Array.isArray(config.videoLinks) ? config.videoLinks.filter((video) => video && video.url && video.active !== false) : [];
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const playlistUrl = `${baseUrl}/api/techplay/public/tiktok/resources/${encodeURIComponent(resource.id)}/rss.xml`;
    const items = videos.map((video, index) => {
      const title = video.caption || video.title || `Vídeo TikTok ${index + 1}`;
      const author = video.authorName || video.authorUsername || '';
      const description = [title, author ? `Autor: ${author}` : '', video.normalizedUrl || video.url].filter(Boolean).join(' · ');
      const videoId = video.videoId || video.video_id || video.id || video.url;
      const thumbnail = validExternalUrl(video.thumbnailUrl || video.thumbnail_url || '') || '';
      const published = video.createdAt || video.created_at || resource.updated_at || resource.created_at;
      return `<item><title>${techPlayTikTokXmlEscape(title)}</title><link>${techPlayTikTokXmlEscape(video.url)}</link><guid isPermaLink="false">${techPlayTikTokXmlEscape(videoId)}</guid><description>${techPlayTikTokXmlEscape(description)}</description>${published ? `<pubDate>${techPlayTikTokXmlEscape(new Date(published).toUTCString())}</pubDate>` : ''}${thumbnail ? `<media:thumbnail url="${techPlayTikTokXmlEscape(thumbnail)}"/>` : ''}<media:content url="${techPlayTikTokXmlEscape(video.url)}" medium="video" type="text/html"/></item>`;
    }).join('');
    const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>${techPlayTikTokXmlEscape(resource.name)}</title><link>${techPlayTikTokXmlEscape(playlistUrl)}</link><description>${techPlayTikTokXmlEscape(`Playlist pública do TikTok ${resource.name}`)}</description><generator>TechPlay</generator><lastBuildDate>${techPlayTikTokXmlEscape(new Date().toUTCString())}</lastBuildDate>${items}</channel></rss>`;
    return res.type('application/rss+xml').set('Cache-Control', 'no-store, max-age=0').send(xml);
  });
  const driveViewer = [requireOrganizationRole('ADMIN', 'EDITOR'), requirePermission('drive.view')];
  const driveManager = [requireOrganizationRole('ADMIN', 'EDITOR'), requirePermission('drive.create')];
  function driveError(res, error, fallback = 'Não foi possível concluir a operação no Google Drive.') {
    const status = Number(error?.statusCode) >= 400 && Number(error?.statusCode) < 500 ? Number(error.statusCode) : 502;
    const code = String(error?.code || '').startsWith('GOOGLE_DRIVE_') ? error.code : 'GOOGLE_DRIVE_INTEGRATION_FAILED';
    return fail(res, status, code, fallback);
  }
  app.get('/api/org/google-drive/public-sources', ...driveViewer, async (req, res) => {
    try {
      const playlistId = clean(req.query.playlistId || req.query.playlist_id, 100);
      const modes = await drivePlaylistModes(organizationId(req), playlistId);
      const sources = await loadTecRedesDriveSources();
      return ok(res, { configured: true, playlistId: playlistId || null, sources: sources.map((source) => driveSourcePublic(source, '/api/org/google-drive/media', { playlistAttached: modes.has(String(source.id)), playlistPlaybackMode: modes.get(String(source.id)) })) });
    } catch (error) { return driveError(res, error, 'Não foi possível carregar as pastas públicas do Google Drive.'); }
  });
  app.post('/api/org/google-drive/public-sources', ...driveManager, async (req, res) => {
    const folderUrl = clean(req.body.folderUrl || req.body.folder_url, 600);
    const name = clean(req.body.name, 140);
    let valid = false;
    try { const parsed = new URL(folderUrl); valid = ['http:', 'https:'].includes(parsed.protocol) && ['drive.google.com', 'www.google.com'].includes(parsed.hostname.toLowerCase()); } catch (_) { valid = false; }
    if (!name || !valid) return fail(res, 400, 'INVALID_GOOGLE_DRIVE_SOURCE', 'Informe um nome e o link completo de uma pasta pública do Google Drive.');
    try {
      const result = await tecredes.createPublicSource({ folderUrl, name });
      await audit(db, req.session.user.id, req.session.user.customerId, 'GOOGLE_DRIVE_SOURCE', result.source?.id || id(), 'GOOGLE_DRIVE_SOURCE_CREATED', null, { organizationId: organizationId(req), name });
      return ok(res, { source: result.source ? driveSourcePublic(result.source) : null });
    } catch (error) { return driveError(res, error, 'Não foi possível cadastrar essa pasta pública. Confirme se o link está compartilhado como leitor.'); }
  });
  app.post('/api/org/google-drive/public-sources/:sourceId/attach-to-playlist', ...driveManager, playlistManager, async (req, res) => {
    const sourceId = clean(req.params.sourceId, 120), playlistId = clean(req.body.playlistId || req.body.playlist_id, 100), playbackMode = normalizeDrivePlaylistPlaybackMode(req.body.playbackMode || req.body.playback_mode);
    const requestedInsertAt = req.body.insertAt ?? req.body.insert_at;
    if (!playlistId) return fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
    try {
      const source = (await loadTecRedesDriveSources()).find((entry) => String(entry.id) === sourceId);
      if (!source) return fail(res, 404, 'GOOGLE_DRIVE_SOURCE_NOT_FOUND', 'Pasta pública não encontrada no servidor do Tec Redes.');
      const result = await attachTecRedesDriveSourceToPlaylist(organizationId(req), source, playlistId, playbackMode, req.session.user.id, req.session.user.customerId, requestedInsertAt, req.body.zoneId || req.body.zone_id);
      return ok(res, { source: driveSourcePublic(source, '/api/org/google-drive/media', { playlistAttached: true, playlistPlaybackMode: result.playbackMode }), playlistId, added: result.added, linked: result.linked, moved: result.moved, playbackMode: result.playbackMode });
    } catch (error) { return driveError(res, error, 'Não foi possível associar essa pasta à playlist.'); }
  });
  app.delete('/api/org/google-drive/public-sources/:sourceId/detach-from-playlist', ...driveManager, playlistManager, async (req, res) => {
    const sourceId = clean(req.params.sourceId, 120), playlistId = clean(req.body.playlistId || req.body.playlist_id, 100);
    if (!playlistId) return fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
    return detachTecRedesDriveSourceFromPlaylist(req, res, organizationId(req), sourceId, playlistId);
  });
  app.post('/api/org/google-drive/playlist-instances/:instanceId/copy', playlistManager, async (req, res) => {
    const instanceId = clean(req.params.instanceId, 120), playlistId = clean(req.body.playlistId || req.body.playlist_id, 100), orgId = organizationId(req);
    if (!playlistId) return fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
    const sourceInstance = await get(db, 'SELECT * FROM playlist_google_drive_instances WHERE id=? AND playlist_id=? AND organization_id=?', [instanceId, playlistId, orgId]);
    if (!sourceInstance) return fail(res, 404, 'GOOGLE_DRIVE_FOLDER_INSTANCE_NOT_FOUND', 'A pasta não está mais disponível nesta playlist.');
    const stamp = nowIso(), newInstanceId = id();
    try {
      await withTransaction(db, async () => {
        await run(db, 'INSERT INTO playlist_google_drive_instances(id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,sort_order,duration_seconds,schedule_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', [newInstanceId, playlistId, orgId, sourceInstance.source_id, sourceInstance.source_name, sourceInstance.playback_mode, sourceInstance.items_per_turn, sourceInstance.muted, Number.MAX_SAFE_INTEGER, Number(sourceInstance.duration_seconds || 0), sourceInstance.schedule_json || null, stamp, stamp]);
        const sourceItems = await all(db, `SELECT pi.*,ma.media_type FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id WHERE pi.playlist_id=? AND pi.drive_folder_instance_id=? ORDER BY pi.sort_order,pi.created_at`, [playlistId, instanceId]);
        const maxOrder = Number((await get(db, 'SELECT COALESCE(MAX(sort_order),-1) AS value FROM playlist_items WHERE playlist_id=?', [playlistId]))?.value ?? -1) + 1;
        for (const item of sourceItems) await run(db, 'INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', [id(), playlistId, item.media_asset_id, newInstanceId, maxOrder + sourceItems.indexOf(item), item.duration_seconds, item.muted, stamp, stamp]);
        const currentItems = await all(db, 'SELECT id,drive_folder_instance_id,sort_order,created_at FROM playlist_items WHERE playlist_id=? ORDER BY sort_order,created_at', [playlistId]);
        const blocks = [];
        const blockByKey = new Map();
        for (const item of currentItems) {
          const key = item.drive_folder_instance_id ? `folder:${item.drive_folder_instance_id}` : `item:${item.id}`;
          let block = blockByKey.get(key);
          if (!block) { block = { key, instanceId: item.drive_folder_instance_id || null, items: [] }; blockByKey.set(key, block); blocks.push(block); }
          block.items.push(item);
        }
        const originalIndex = blocks.findIndex((block) => block.instanceId === instanceId);
        const copyBlock = blocks.find((block) => block.instanceId === newInstanceId);
        if (copyBlock) {
          blocks.splice(blocks.indexOf(copyBlock), 1);
          blocks.splice(Math.max(0, originalIndex + 1), 0, copyBlock);
        }
        let order = 0;
        for (const block of blocks) {
          for (const item of block.items) await run(db, 'UPDATE playlist_items SET sort_order=?,updated_at=? WHERE id=? AND playlist_id=?', [order++, stamp, item.id, playlistId]);
          if (block.instanceId) await run(db, 'UPDATE playlist_google_drive_instances SET sort_order=?,updated_at=? WHERE id=? AND playlist_id=?', [order - block.items.length, stamp, block.instanceId, playlistId]);
        }
        await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      });
      return ok(res, { playlistId, sourceId: sourceInstance.source_id, instanceId: newInstanceId });
    } catch (error) { return fail(res, error.statusCode || 500, error.code || 'GOOGLE_DRIVE_FOLDER_COPY_FAILED', error.message || 'Não foi possível copiar a pasta na playlist.'); }
  });
  app.delete('/api/org/google-drive/playlist-instances/:instanceId', playlistManager, async (req, res) => {
    const instanceId = clean(req.params.instanceId, 120), playlistId = clean(req.body.playlistId || req.body.playlist_id, 100), orgId = organizationId(req);
    if (!playlistId) return fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
    const instance = await get(db, 'SELECT * FROM playlist_google_drive_instances WHERE id=? AND playlist_id=? AND organization_id=?', [instanceId, playlistId, orgId]);
    if (!instance) return fail(res, 404, 'GOOGLE_DRIVE_FOLDER_INSTANCE_NOT_FOUND', 'A pasta não está mais disponível nesta playlist.');
    const stamp = nowIso();
    await withTransaction(db, async () => {
      await run(db, 'DELETE FROM playlist_items WHERE playlist_id=? AND drive_folder_instance_id=?', [playlistId, instanceId]);
      await run(db, 'DELETE FROM playlist_google_drive_instances WHERE id=? AND playlist_id=? AND organization_id=?', [instanceId, playlistId, orgId]);
      const remaining = await get(db, 'SELECT id FROM playlist_google_drive_instances WHERE playlist_id=? AND organization_id=? AND source_id=? LIMIT 1', [playlistId, orgId, instance.source_id]);
      if (!remaining) await run(db, 'DELETE FROM playlist_google_drive_sources WHERE playlist_id=? AND organization_id=? AND source_id=?', [playlistId, orgId, instance.source_id]);
      await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'GOOGLE_DRIVE_FOLDER_INSTANCE_REMOVED', null, { organizationId: orgId, sourceId: instance.source_id, instanceId });
    });
    return ok(res, { removed: true, playlistId, instanceId });
  });
  app.patch('/api/org/google-drive/playlist-instances/:instanceId', playlistManager, async (req, res) => {
    const instanceId = clean(req.params.instanceId, 120), playlistId = clean(req.body.playlistId || req.body.playlist_id, 100), orgId = organizationId(req);
    if (!playlistId) return fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
    const instance = await get(db, 'SELECT * FROM playlist_google_drive_instances WHERE id=? AND playlist_id=? AND organization_id=?', [instanceId, playlistId, orgId]);
    if (!instance) return fail(res, 404, 'GOOGLE_DRIVE_FOLDER_INSTANCE_NOT_FOUND', 'A pasta não está mais disponível nesta playlist.');
    const sourceName = clean(req.body.sourceName ?? req.body.source_name ?? instance.source_name, 140) || 'Pasta do Google Drive';
    const playbackMode = normalizeDrivePlaylistPlaybackMode(req.body.playbackMode ?? req.body.playback_mode, instance.playback_mode);
    const itemsPerTurn = normalizeDriveItemsPerTurn(req.body.itemsPerTurn ?? req.body.items_per_turn, instance.items_per_turn);
    const muted = normalizeBooleanFlag(req.body.muted, Number(instance.muted) === 1);
    const stamp = nowIso();
    await withTransaction(db, async () => {
      await run(db, 'UPDATE playlist_google_drive_instances SET source_name=?,playback_mode=?,items_per_turn=?,muted=?,updated_at=? WHERE id=? AND playlist_id=? AND organization_id=?', [sourceName, playbackMode, itemsPerTurn, muted ? 1 : 0, stamp, instanceId, playlistId, orgId]);
      if (Object.prototype.hasOwnProperty.call(req.body || {}, 'muted')) await run(db, 'UPDATE playlist_items SET muted=? WHERE playlist_id=? AND drive_folder_instance_id=?', [muted ? 1 : 0, playlistId, instanceId]);
      await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
    });
    return ok(res, { playlistId, instanceId, sourceName, playbackMode, itemsPerTurn, muted });
  });
  app.patch('/api/org/google-drive/public-sources/:sourceId/playlist-mode', ...driveManager, playlistManager, async (req, res) => {
    const sourceId = clean(req.params.sourceId, 120), playlistId = clean(req.body.playlistId || req.body.playlist_id, 100), instanceId = clean(req.body.instanceId || req.body.instance_id, 120);
    if (!playlistId) return fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
    const orgId = organizationId(req);
    const playlist = await get(db, 'SELECT id FROM playlists WHERE id=? AND organization_id=? AND status=\'ACTIVE\'', [playlistId, orgId]);
    if (!playlist) return fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    const link = instanceId
      ? await get(db, 'SELECT id,playback_mode,items_per_turn,muted FROM playlist_google_drive_instances WHERE id=? AND playlist_id=? AND organization_id=? AND source_id=?', [instanceId, playlistId, orgId, sourceId])
      : await get(db, 'SELECT id,playback_mode,items_per_turn,muted FROM playlist_google_drive_sources WHERE playlist_id=? AND organization_id=? AND source_id=?', [playlistId, orgId, sourceId]);
    if (!link) return fail(res, 404, 'GOOGLE_DRIVE_SOURCE_NOT_ATTACHED', 'Associe a pasta à playlist antes de configurar o modo de exibição.');
    const requestedPlaybackMode = req.body.playbackMode ?? req.body.playback_mode;
    const playbackMode = normalizeDrivePlaylistPlaybackMode(requestedPlaybackMode, link.playback_mode || 'ALL');
    const hasItemsPerTurn = Object.prototype.hasOwnProperty.call(req.body || {}, 'itemsPerTurn') || Object.prototype.hasOwnProperty.call(req.body || {}, 'items_per_turn');
    const requestedItemsPerTurn = req.body.itemsPerTurn ?? req.body.items_per_turn;
    const legacyItemsFallback = requestedPlaybackMode !== undefined
      ? (playbackMode === 'ONE_PER_TURN' ? (Number(link.items_per_turn) || 1) : 0)
      : Number(link.items_per_turn || 0);
    const itemsPerTurn = normalizeDriveItemsPerTurn(hasItemsPerTurn ? requestedItemsPerTurn : undefined, legacyItemsFallback);
    const hasMuted = Object.prototype.hasOwnProperty.call(req.body || {}, 'muted') || Object.prototype.hasOwnProperty.call(req.body || {}, 'muteFiles');
    const muted = normalizeBooleanFlag(hasMuted ? (req.body.muted ?? req.body.muteFiles) : undefined, Number(link.muted) === 1);
    const stamp = nowIso();
    await withTransaction(db, async () => {
      await run(db, `UPDATE ${instanceId ? 'playlist_google_drive_instances' : 'playlist_google_drive_sources'} SET playback_mode=?,items_per_turn=?,muted=?,updated_at=? WHERE id=?`, [playbackMode, itemsPerTurn, muted ? 1 : 0, stamp, link.id]);
      if (!instanceId) await run(db, 'UPDATE playlist_google_drive_instances SET playback_mode=?,items_per_turn=?,muted=?,updated_at=? WHERE playlist_id=? AND organization_id=? AND source_id=?', [playbackMode, itemsPerTurn, muted ? 1 : 0, stamp, playlistId, orgId, sourceId]);
      if (hasMuted) {
        if (instanceId) await run(db, 'UPDATE playlist_items SET muted=? WHERE playlist_id=? AND drive_folder_instance_id=?', [muted ? 1 : 0, playlistId, instanceId]);
        else await run(db, `UPDATE playlist_items SET muted=? WHERE playlist_id=? AND media_asset_id IN (
            SELECT id FROM media_assets WHERE organization_id=? AND source_type='GOOGLE_DRIVE' AND remote_source_id=?
          )`, [muted ? 1 : 0, playlistId, orgId, sourceId]);
      }
      await run(db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'GOOGLE_DRIVE_SOURCE_PLAYBACK_MODE_UPDATED', null, { organizationId: orgId, sourceId, playbackMode, itemsPerTurn, muted });
    });
    return ok(res, { playlistId, sourceId, instanceId: instanceId || null, playbackMode, itemsPerTurn, muted });
  });
  app.post('/api/org/google-drive/public-sources/:sourceId/sync', ...driveManager, async (req, res) => {
    const sourceId = clean(req.params.sourceId, 120);
    try {
      const result = await tecredes.syncPublicSource(sourceId);
      const source = result.source || (await loadTecRedesDriveSources()).find((entry) => String(entry.id) === sourceId);
      await audit(db, req.session.user.id, req.session.user.customerId, 'GOOGLE_DRIVE_SOURCE', sourceId, 'GOOGLE_DRIVE_SOURCE_SYNCED', null, { organizationId: organizationId(req) });
      const playlistSync = source ? await reconcileTecRedesDriveSourcePlaylists(organizationId(req), source, req.session.user.id, req.session.user.customerId) : { playlists: 0, added: 0, removed: 0 };
      return ok(res, { source: source ? driveSourcePublic(source) : null, changed: Boolean(result.changed), playlistSync });
    } catch (error) { return driveError(res, error, 'Não foi possível sincronizar essa pasta pública.'); }
  });
  app.patch('/api/org/google-drive/public-sources/:sourceId', ...driveManager, async (req, res) => {
    const sourceId = clean(req.params.sourceId, 120), body = {};
    if (req.body.name !== undefined) body.name = clean(req.body.name, 140);
    if (req.body.orderMode !== undefined) body.orderMode = req.body.orderMode === 'random' ? 'random' : 'sequential';
    if ((!body.name && req.body.name !== undefined) || (!Object.keys(body).length)) return fail(res, 400, 'INVALID_GOOGLE_DRIVE_SOURCE', 'Informe uma alteração válida para a pasta.');
    try {
      const result = await tecredes.updatePublicSource(sourceId, body);
      await audit(db, req.session.user.id, req.session.user.customerId, 'GOOGLE_DRIVE_SOURCE', sourceId, 'GOOGLE_DRIVE_SOURCE_UPDATED', null, { organizationId: organizationId(req), ...body });
      return ok(res, { source: result.source ? driveSourcePublic(result.source) : null });
    } catch (error) { return driveError(res, error, 'Não foi possível atualizar essa pasta pública.'); }
  });
  app.delete('/api/org/google-drive/public-sources/:sourceId', ...driveManager, async (req, res) => {
    const sourceId = clean(req.params.sourceId, 120);
    try {
      await tecredes.deletePublicSource(sourceId);
      await audit(db, req.session.user.id, req.session.user.customerId, 'GOOGLE_DRIVE_SOURCE', sourceId, 'GOOGLE_DRIVE_SOURCE_DELETED', null, { organizationId: organizationId(req) });
      return ok(res, { deleted: true, sourceId });
    } catch (error) { return driveError(res, error, 'Não foi possível excluir essa pasta pública.'); }
  });
  app.get('/api/org/google-drive/media/:sourceId/:fileId/thumbnail', ...driveViewer, async (req, res) => {
    try {
      const { source, publicFile } = await findTecRedesDriveFile(clean(req.params.sourceId, 120), clean(req.params.fileId, 240));
      if (publicFile.media_type !== 'IMAGE') return fail(res, 400, 'GOOGLE_DRIVE_THUMBNAIL_UNSUPPORTED', 'Miniaturas estão disponíveis somente para imagens.');
      return proxyTecRedesDriveThumbnail(req, res, source.publicToken, req.params.fileId);
    } catch (error) { return driveError(res, error, 'Não foi possível carregar a miniatura do Google Drive.'); }
  });
  app.get('/api/org/google-drive/media/:sourceId/:fileId', ...driveViewer, async (req, res) => {
    try {
      const { source } = await findTecRedesDriveFile(clean(req.params.sourceId, 120), clean(req.params.fileId, 240));
      return proxyTecRedesDriveMedia(req, res, source.publicToken, req.params.fileId);
    } catch (error) { return driveError(res, error, 'Não foi possível carregar o arquivo do Google Drive.'); }
  });
  app.post('/api/org/google-drive/assets/import', ...driveManager, async (req, res) => {
    try {
      const sourceId = clean(req.body.sourceId || req.body.source_id, 120), fileId = clean(req.body.fileId || req.body.file_id, 240);
      if (!sourceId || !fileId) return fail(res, 400, 'INVALID_GOOGLE_DRIVE_FILE', 'Selecione um arquivo do Google Drive.');
      const { source, file } = await findTecRedesDriveFile(sourceId, fileId);
      const asset = await importTecRedesDriveFile(organizationId(req), source, file, req.session.user.id, req.session.user.customerId);
      return ok(res, { asset: mediaPublic(asset) });
    } catch (error) { return driveError(res, error, 'Não foi possível adicionar o arquivo do Google Drive à biblioteca.'); }
  });
  const currentPlaylistPrefix = '/api/org';
  app.get(`${currentPlaylistPrefix}/playlists`, playlistViewer, async (req, res) => ok(res, { playlists: await playlistRows(organizationId(req)) }));
  app.get(`${currentPlaylistPrefix}/playlist-groupings`, playlistViewer, async (req, res) => ok(res, { groupings: await playlistGroupingRows(organizationId(req)) }));
  app.post(`${currentPlaylistPrefix}/playlist-groupings`, playlistManager, async (req, res) => savePlaylistGrouping(req, res, organizationId(req)));
  app.patch(`${currentPlaylistPrefix}/playlist-groupings/:groupingId`, playlistManager, async (req, res) => savePlaylistGrouping(req, res, organizationId(req), req.params.groupingId));
  app.post(`${currentPlaylistPrefix}/playlist-groupings/:groupingId/duplicate`, playlistManager, async (req, res) => duplicatePlaylistGrouping(req, res, organizationId(req), req.params.groupingId));
  app.delete(`${currentPlaylistPrefix}/playlist-groupings/:groupingId`, playlistManager, async (req, res) => deletePlaylistGrouping(req, res, organizationId(req), req.params.groupingId));
  app.post(`${currentPlaylistPrefix}/playlists`, playlistManager, async (req, res) => createPlaylistForOrganization(req, res, organizationId(req)));
  app.post(`${currentPlaylistPrefix}/playlists/:playlistId/groupings`, playlistManager, async (req, res) => attachPlaylistGrouping(req, res, organizationId(req), req.params.playlistId));
  app.get(`${currentPlaylistPrefix}/playlists/:playlistId`, playlistViewer, async (req, res) => { const playlist = await playlistDetail(organizationId(req), req.params.playlistId); return playlist ? ok(res, { playlist }) : fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.'); });
  app.put(`${currentPlaylistPrefix}/playlists/:playlistId`, playlistManager, async (req, res) => updatePlaylistForOrganization(req, res, organizationId(req), req.params.playlistId));
  app.patch(`${currentPlaylistPrefix}/playlists/:playlistId/items/:itemId/schedule`, playlistManager, async (req, res) => savePlaylistItemSchedule(req, res, organizationId(req), req.params.playlistId, req.params.itemId));
  app.delete(`${currentPlaylistPrefix}/playlists/:playlistId/items/:itemId/schedule`, playlistManager, async (req, res) => savePlaylistItemSchedule(req, res, organizationId(req), req.params.playlistId, req.params.itemId));
  app.patch(`${currentPlaylistPrefix}/playlists/:playlistId/entries/:entryType/:entryId/schedule`, playlistManager, async (req, res) => savePlaylistEntrySchedule(req, res, organizationId(req), req.params.playlistId, req.params.entryType, req.params.entryId));
  app.delete(`${currentPlaylistPrefix}/playlists/:playlistId/entries/:entryType/:entryId/schedule`, playlistManager, async (req, res) => savePlaylistEntrySchedule(req, res, organizationId(req), req.params.playlistId, req.params.entryType, req.params.entryId));
  app.put(`${currentPlaylistPrefix}/playlists/:playlistId/items/:itemId/schedule`, playlistManager, async (req, res) => saveItemSchedule(req, res, organizationId(req)));
  app.put(`${currentPlaylistPrefix}/playlists/:playlistId/zones/:zoneId/fit`, playlistManager, async (req, res) => saveZoneFit(req, res, organizationId(req)));
  app.put('/api/organizations/:orgId/playlists/:playlistId/zones/:zoneId/fit', organizationPathMiddleware(), async (req, res) => saveZoneFit(req, res, req.params.orgId));
  app.put('/api/organizations/:orgId/playlists/:playlistId/items/:itemId/schedule', organizationPathMiddleware(), async (req, res) => saveItemSchedule(req, res, req.params.orgId));
  app.post(`${currentPlaylistPrefix}/playlists/:playlistId/duplicate`, playlistManager, async (req, res) => duplicatePlaylistForOrganization(req, res, organizationId(req), req.params.playlistId));
  app.delete(`${currentPlaylistPrefix}/playlists/:playlistId`, playlistManager, async (req, res) => deletePlaylistForOrganization(req, res, organizationId(req), req.params.playlistId));
  app.get(`${currentPlaylistPrefix}/media/folders`, playlistViewer, async (req, res) => ok(res, { folders: await mediaFolders(organizationId(req)) }));
  app.post(`${currentPlaylistPrefix}/media/folders`, playlistManager, async (req, res) => createMediaFolder(req, res, organizationId(req)));
  app.patch(`${currentPlaylistPrefix}/media/folders/:folderId`, playlistManager, async (req, res) => updateMediaFolder(req, res, organizationId(req), req.params.folderId));
  app.delete(`${currentPlaylistPrefix}/media/folders/:folderId`, playlistManager, async (req, res) => deleteMediaFolder(req, res, organizationId(req), req.params.folderId));
  app.get(`${currentPlaylistPrefix}/media`, playlistViewer, async (req, res) => ok(res, { assets: (await mediaRows(organizationId(req), clean(req.query.folderId, 100) || null, req.query.includeFolders === '1')).map((asset) => mediaPublic(asset)) }));
  app.patch(`${currentPlaylistPrefix}/media/:assetId/schedule`, playlistManager, async (req, res) => saveMediaAssetSchedule(req, res, organizationId(req), req.params.assetId));
  app.delete(`${currentPlaylistPrefix}/media/:assetId/schedule`, playlistManager, async (req, res) => saveMediaAssetSchedule(req, res, organizationId(req), req.params.assetId));
  app.post(`${currentPlaylistPrefix}/media`, playlistManager, (req, res, next) => mediaUpload.array('files', 30)(req, res, (error) => error ? failMediaUpload(res, error) : next()), mediaUploadCleanup, async (req, res) => saveMediaUploads(req, res, organizationId(req), `${currentPlaylistPrefix}/media`));
  app.delete(`${currentPlaylistPrefix}/media/empty`, playlistManager, async (req, res) => emptyMediaLibrary(req, res, organizationId(req)));
  app.patch(`${currentPlaylistPrefix}/media/:assetId`, playlistManager, async (req, res) => updateMediaAsset(req, res, organizationId(req), req.params.assetId));
  app.post(`${currentPlaylistPrefix}/media/:assetId/duplicate`, playlistManager, async (req, res) => duplicateMediaAsset(req, res, organizationId(req), req.params.assetId));
  app.put(`${currentPlaylistPrefix}/media/:assetId/file`, playlistManager, (req, res, next) => mediaUpload.single('file')(req, res, (error) => error ? failMediaUpload(res, error, true) : next()), mediaUploadCleanup, async (req, res) => replaceMediaAssetFile(req, res, organizationId(req), req.params.assetId));
  app.patch(`${currentPlaylistPrefix}/media/:assetId/folder`, playlistManager, async (req, res) => moveMediaAsset(req, res, organizationId(req), req.params.assetId));
  app.delete(`${currentPlaylistPrefix}/media/:assetId`, playlistManager, async (req, res) => deleteMediaAsset(req, res, organizationId(req), req.params.assetId));
  app.post(`${currentPlaylistPrefix}/media/:assetId/add-to-playlist`, playlistManager, async (req, res) => addMediaAssetToPlaylist(req, res, organizationId(req), req.params.assetId));
  app.get(`${currentPlaylistPrefix}/media/:assetId/thumbnail`, playlistViewer, async (req, res) => sendMediaThumbnail(req, res, organizationId(req), req.params.assetId));
  app.get(`${currentPlaylistPrefix}/media/:assetId/file`, playlistViewer, async (req, res) => { const asset = await get(db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [req.params.assetId, organizationId(req)]); if (!asset) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.'); if (isRemoteMediaAsset(asset)) return proxyTecRedesDriveMedia(req, res, asset.remote_public_token, asset.remote_file_id); const file = mediaStoragePath(asset.storage_key); if (!file || !fs.existsSync(file)) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.'); res.set('Cache-Control', 'private, no-cache, must-revalidate'); return res.type(asset.mime_type).sendFile(path.basename(file), { root: path.dirname(file) }); });
  app.get(`${currentPlaylistPrefix}/terminal-groups`, playlistViewer, async (req, res) => ok(res, { groups: await terminalGroups(organizationId(req)) }));
  app.post(`${currentPlaylistPrefix}/terminal-groups`, playlistManager, async (req, res) => saveTerminalGroup(req, res, organizationId(req)));
  app.put(`${currentPlaylistPrefix}/terminal-groups/:groupId`, playlistManager, async (req, res) => saveTerminalGroup(req, res, organizationId(req), req.params.groupId));
  app.delete(`${currentPlaylistPrefix}/terminal-groups/:groupId`, playlistManager, async (req, res) => deleteTerminalGroup(req, res, organizationId(req), req.params.groupId));
  app.put(`${currentPlaylistPrefix}/terminals/:terminalId/playlist`, playlistManager, async (req, res) => terminalAssignment(req, res, organizationId(req), req.params.terminalId));
  app.put(`${currentPlaylistPrefix}/terminals/:terminalId/location`, playlistManager, async (req, res) => saveTerminalLocation(req, res, organizationId(req), req.params.terminalId));

  app.get('/api/admin/playlists', requireRole('SUPER_ADMIN'), async (req, res) => { const target = clean(req.query.organizationId, 100); if (target && !(await organizationExists(target))) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return ok(res, { playlists: await playlistRows(target || null) }); });
  app.post('/api/admin/playlists', requireRole('SUPER_ADMIN'), async (req, res) => { const target = clean(req.body.organizationId, 100); if (!(await organizationExists(target))) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return createPlaylistForOrganization(req, res, target); });
  app.get('/api/admin/media/folders', requireRole('SUPER_ADMIN'), async (req, res) => { const target = clean(req.query.organizationId, 100); if (target && target !== 'all' && !(await organizationExists(target))) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return ok(res, { folders: await mediaFolders(target && target !== 'all' ? target : null) }); });
  app.get('/api/admin/media', requireRole('SUPER_ADMIN'), async (req, res) => { const target = clean(req.query.organizationId, 100); const folderId = clean(req.query.folderId, 100) || null; if (target && target !== 'all' && !(await organizationExists(target))) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); const assets = await mediaRows(target && target !== 'all' ? target : null, folderId, req.query.includeFolders === '1'); return ok(res, { assets: assets.map((asset) => mediaPublic(asset, `/api/organizations/${encodeURIComponent(asset.organization_id)}/media`)) }); });
  app.get('/api/organizations/:orgId/playlists', organizationPathMiddleware(), async (req, res) => ok(res, { playlists: await playlistRows(req.params.orgId) }));
  app.get('/api/organizations/:orgId/external-content', organizationPathMiddleware(), async (req, res) => {
    const sources = await all(db, 'SELECT s.id,s.organization_id,s.name,s.url,s.status,s.updated_at,f.name AS folder_name FROM external_content_sources s LEFT JOIN external_content_folders f ON f.id=s.folder_id WHERE s.organization_id=? ORDER BY COALESCE(f.name, \'\'),s.name COLLATE NOCASE', [req.params.orgId]);
    return ok(res, { sources });
  });
  app.get('/api/organizations/:orgId/playlist-groupings', organizationPathMiddleware(), async (req, res) => ok(res, { groupings: await playlistGroupingRows(req.params.orgId) }));
  app.post('/api/organizations/:orgId/playlist-groupings', organizationPathMiddleware(), async (req, res) => savePlaylistGrouping(req, res, req.params.orgId));
  app.patch('/api/organizations/:orgId/playlist-groupings/:groupingId', organizationPathMiddleware(), async (req, res) => savePlaylistGrouping(req, res, req.params.orgId, req.params.groupingId));
  app.post('/api/organizations/:orgId/playlist-groupings/:groupingId/duplicate', organizationPathMiddleware(), async (req, res) => duplicatePlaylistGrouping(req, res, req.params.orgId, req.params.groupingId));
  app.delete('/api/organizations/:orgId/playlist-groupings/:groupingId', organizationPathMiddleware(), async (req, res) => deletePlaylistGrouping(req, res, req.params.orgId, req.params.groupingId));
  app.post('/api/organizations/:orgId/playlists', organizationPathMiddleware(), async (req, res) => createPlaylistForOrganization(req, res, req.params.orgId));
  app.post('/api/organizations/:orgId/playlists/:playlistId/groupings', organizationPathMiddleware(), async (req, res) => attachPlaylistGrouping(req, res, req.params.orgId, req.params.playlistId));
  app.post('/api/organizations/:orgId/google-drive/public-sources/:sourceId/attach-to-playlist', organizationPathMiddleware(), async (req, res) => {
    const sourceId = clean(req.params.sourceId, 120), playlistId = clean(req.body.playlistId || req.body.playlist_id, 100), playbackMode = normalizeDrivePlaylistPlaybackMode(req.body.playbackMode || req.body.playback_mode);
    const requestedInsertAt = req.body.insertAt ?? req.body.insert_at;
    if (!playlistId) return fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
    try {
      const source = (await loadTecRedesDriveSources()).find((entry) => String(entry.id) === sourceId);
      if (!source) return fail(res, 404, 'GOOGLE_DRIVE_SOURCE_NOT_FOUND', 'Pasta pública não encontrada no servidor do Tec Redes.');
      const result = await attachTecRedesDriveSourceToPlaylist(req.params.orgId, source, playlistId, playbackMode, req.session.user.id, req.session.user.customerId, requestedInsertAt, req.body.zoneId || req.body.zone_id);
      return ok(res, { source: driveSourcePublic(source, `/api/organizations/${encodeURIComponent(req.params.orgId)}/google-drive/media`, { playlistAttached: true, playlistPlaybackMode: result.playbackMode }), playlistId, added: result.added, linked: result.linked, moved: result.moved, playbackMode: result.playbackMode });
    } catch (error) { return driveError(res, error, 'Não foi possível associar essa pasta à playlist.'); }
  });
  app.get('/api/organizations/:orgId/playlists/:playlistId', organizationPathMiddleware(), async (req, res) => { const playlist = await playlistDetail(req.params.orgId, req.params.playlistId); return playlist ? ok(res, { playlist }) : fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.'); });
  app.put('/api/organizations/:orgId/playlists/:playlistId', organizationPathMiddleware(), async (req, res) => updatePlaylistForOrganization(req, res, req.params.orgId, req.params.playlistId));
  app.patch('/api/organizations/:orgId/playlists/:playlistId/items/:itemId/schedule', organizationPathMiddleware(), async (req, res) => savePlaylistItemSchedule(req, res, req.params.orgId, req.params.playlistId, req.params.itemId));
  app.delete('/api/organizations/:orgId/playlists/:playlistId/items/:itemId/schedule', organizationPathMiddleware(), async (req, res) => savePlaylistItemSchedule(req, res, req.params.orgId, req.params.playlistId, req.params.itemId));
  app.patch('/api/organizations/:orgId/playlists/:playlistId/entries/:entryType/:entryId/schedule', organizationPathMiddleware(), async (req, res) => savePlaylistEntrySchedule(req, res, req.params.orgId, req.params.playlistId, req.params.entryType, req.params.entryId));
  app.delete('/api/organizations/:orgId/playlists/:playlistId/entries/:entryType/:entryId/schedule', organizationPathMiddleware(), async (req, res) => savePlaylistEntrySchedule(req, res, req.params.orgId, req.params.playlistId, req.params.entryType, req.params.entryId));
  app.post('/api/organizations/:orgId/playlists/:playlistId/duplicate', organizationPathMiddleware(), async (req, res) => duplicatePlaylistForOrganization(req, res, req.params.orgId, req.params.playlistId));
  app.delete('/api/organizations/:orgId/playlists/:playlistId', organizationPathMiddleware(), async (req, res) => deletePlaylistForOrganization(req, res, req.params.orgId, req.params.playlistId));
  app.get('/api/organizations/:orgId/media/folders', organizationPathMiddleware(), async (req, res) => ok(res, { folders: await mediaFolders(req.params.orgId) }));
  app.post('/api/organizations/:orgId/media/folders', organizationPathMiddleware(), async (req, res) => createMediaFolder(req, res, req.params.orgId));
  app.patch('/api/organizations/:orgId/media/folders/:folderId', organizationPathMiddleware(), async (req, res) => updateMediaFolder(req, res, req.params.orgId, req.params.folderId));
  app.delete('/api/organizations/:orgId/media/folders/:folderId', organizationPathMiddleware(), async (req, res) => deleteMediaFolder(req, res, req.params.orgId, req.params.folderId));
  app.get('/api/organizations/:orgId/media', organizationPathMiddleware(), async (req, res) => ok(res, { assets: (await mediaRows(req.params.orgId, clean(req.query.folderId, 100) || null, req.query.includeFolders === '1')).map((asset) => mediaPublic(asset, `/api/organizations/${encodeURIComponent(req.params.orgId)}/media`)) }));
  app.patch('/api/organizations/:orgId/media/:assetId/schedule', organizationPathMiddleware(), async (req, res) => saveMediaAssetSchedule(req, res, req.params.orgId, req.params.assetId));
  app.delete('/api/organizations/:orgId/media/:assetId/schedule', organizationPathMiddleware(), async (req, res) => saveMediaAssetSchedule(req, res, req.params.orgId, req.params.assetId));
  app.post('/api/organizations/:orgId/media', organizationPathMiddleware(), (req, res, next) => mediaUpload.array('files', 30)(req, res, (error) => error ? failMediaUpload(res, error) : next()), mediaUploadCleanup, async (req, res) => saveMediaUploads(req, res, req.params.orgId, `/api/organizations/${encodeURIComponent(req.params.orgId)}/media`));
  app.delete('/api/organizations/:orgId/media/empty', organizationPathMiddleware(), async (req, res) => emptyMediaLibrary(req, res, req.params.orgId));
  app.patch('/api/organizations/:orgId/media/:assetId', organizationPathMiddleware(), async (req, res) => updateMediaAsset(req, res, req.params.orgId, req.params.assetId));
  app.post('/api/organizations/:orgId/media/:assetId/duplicate', organizationPathMiddleware(), async (req, res) => duplicateMediaAsset(req, res, req.params.orgId, req.params.assetId));
  app.put('/api/organizations/:orgId/media/:assetId/file', organizationPathMiddleware(), (req, res, next) => mediaUpload.single('file')(req, res, (error) => error ? failMediaUpload(res, error, true) : next()), mediaUploadCleanup, async (req, res) => replaceMediaAssetFile(req, res, req.params.orgId, req.params.assetId));
  app.patch('/api/organizations/:orgId/media/:assetId/folder', organizationPathMiddleware(), async (req, res) => moveMediaAsset(req, res, req.params.orgId, req.params.assetId));
  app.delete('/api/organizations/:orgId/media/:assetId', organizationPathMiddleware(), async (req, res) => deleteMediaAsset(req, res, req.params.orgId, req.params.assetId));
  app.post('/api/organizations/:orgId/media/:assetId/add-to-playlist', organizationPathMiddleware(), async (req, res) => addMediaAssetToPlaylist(req, res, req.params.orgId, req.params.assetId));
  app.get('/api/organizations/:orgId/media/:assetId/thumbnail', organizationPathMiddleware(), async (req, res) => sendMediaThumbnail(req, res, req.params.orgId, req.params.assetId));
  app.get('/api/organizations/:orgId/media/:assetId/file', organizationPathMiddleware(), async (req, res) => { const asset = await get(db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [req.params.assetId, req.params.orgId]); if (!asset) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.'); if (isRemoteMediaAsset(asset)) return proxyTecRedesDriveMedia(req, res, asset.remote_public_token, asset.remote_file_id); const file = mediaStoragePath(asset.storage_key); if (!file || !fs.existsSync(file)) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.'); return res.type(asset.mime_type).sendFile(path.basename(file), { root: path.dirname(file) }); });
  app.put('/api/organizations/:orgId/terminals/:terminalId/playlist', organizationPathMiddleware(), async (req, res) => terminalAssignment(req, res, req.params.orgId, req.params.terminalId));
  app.put('/api/organizations/:orgId/terminals/:terminalId/location', organizationPathMiddleware(), async (req, res) => saveTerminalLocation(req, res, req.params.orgId, req.params.terminalId));

  async function analyticsForOrganization(orgId = null) {
    const scopeOrganization = orgId ? await get(db, 'SELECT parent_organization_id FROM organizations WHERE id=?', [orgId]) : null;
    const licenseScopeColumn = scopeOrganization?.parent_organization_id ? 'allocated_organization_id' : 'owner_organization_id';
    const terminalWhere = orgId ? 'WHERE t.organization_id=?' : 'WHERE 1=1'; const licenseWhere = orgId ? `WHERE l.${licenseScopeColumn}=?` : 'WHERE 1=1';
    const summary = await get(db, `SELECT
      (SELECT COUNT(*) FROM playlists p ${orgId ? 'WHERE p.organization_id=?' : ''}) AS playlists,
      (SELECT COUNT(*) FROM terminals t ${terminalWhere}) AS terminals,
      (SELECT COUNT(*) FROM terminals t ${terminalWhere} AND t.status='ACTIVE') AS active_terminals,
      (SELECT COUNT(*) FROM terminals t LEFT JOIN devices d ON d.terminal_id=t.id ${terminalWhere} AND t.status='ACTIVE' AND d.last_seen_at > ${orgId ? '?' : "''"}) AS online_terminals,
      (SELECT COUNT(*) FROM terminals t ${terminalWhere} AND t.latitude IS NOT NULL AND t.longitude IS NOT NULL) AS located_terminals,
      (SELECT COUNT(*) FROM licenses l ${licenseWhere}) AS licenses,
      (SELECT COUNT(*) FROM licenses l ${licenseWhere} AND l.status='ACTIVE') AS used_licenses,
      (SELECT COUNT(*) FROM licenses l ${licenseWhere} AND l.status='AVAILABLE') AS available_licenses`, orgId ? [orgId, orgId, orgId, orgId, new Date(Date.now() - CONNECTION_WINDOW_MS).toISOString(), orgId, orgId, orgId, orgId] : []);
    const organizations = await all(db, `WITH RECURSIVE scope(id) AS (
      SELECT id FROM organizations WHERE (? IS NULL AND parent_organization_id IS NULL) OR id=?
      UNION ALL SELECT child.id FROM organizations child JOIN scope parent ON child.parent_organization_id=parent.id
    ) SELECT o.id,o.name,
      COUNT(DISTINCT CASE WHEN l.owner_organization_id=o.id OR l.allocated_organization_id=o.id THEN l.id END) AS licenses,
      COUNT(DISTINCT CASE WHEN l.status='ACTIVE' AND (l.owner_organization_id=o.id OR l.allocated_organization_id=o.id) THEN l.id END) AS used_licenses,
      COUNT(DISTINCT CASE WHEN t.status='ACTIVE' THEN t.id END) AS active_terminals,
      COUNT(DISTINCT CASE WHEN t.status='ACTIVE' AND d.last_seen_at > ? THEN t.id END) AS online_terminals
      FROM organizations o LEFT JOIN licenses l ON (l.owner_organization_id=o.id OR l.allocated_organization_id=o.id)
      LEFT JOIN terminals t ON t.organization_id=o.id LEFT JOIN devices d ON d.terminal_id=t.id
      WHERE o.type IN ('CUSTOMER','LINKED') AND o.id IN (SELECT id FROM scope) GROUP BY o.id ORDER BY o.name COLLATE NOCASE`, [orgId, orgId, new Date(Date.now() - CONNECTION_WINDOW_MS).toISOString()]);
    return { summary, organizations };
  }
  async function terminalMapForOrganization(orgId = null) {
    const condition = orgId ? 'AND t.organization_id=?' : ''; const params = orgId ? [orgId] : [];
    return all(db, `SELECT t.id,t.name,t.status,t.location_label,t.latitude,t.longitude,d.last_seen_at,l.license_number,
      o.id AS organization_id,o.name AS organization_name,p.name AS playlist_name
      FROM terminals t JOIN licenses l ON l.id=t.license_id JOIN organizations o ON o.id=t.organization_id
      LEFT JOIN devices d ON d.terminal_id=t.id
      LEFT JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.active=1
      LEFT JOIN playlists p ON p.id=tpa.playlist_id
      WHERE t.latitude IS NOT NULL AND t.longitude IS NOT NULL ${condition} ORDER BY t.name COLLATE NOCASE`, params);
  }
  app.get('/api/admin/analytics', requireRole('SUPER_ADMIN'), async (req, res) => { const target = clean(req.query.organizationId, 100) || null; if (target && !(await organizationExists(target))) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return ok(res, await analyticsForOrganization(target)); });
  app.get('/api/admin/terminal-map', requireRole('SUPER_ADMIN'), async (req, res) => { const target = clean(req.query.organizationId, 100) || null; if (target && !(await organizationExists(target))) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return ok(res, { terminals: await terminalMapForOrganization(target) }); });
  app.get('/api/studio/analytics', requireTenant, async (req, res) => ok(res, await analyticsForOrganization(organizationId(req))));
  app.get('/api/studio/terminal-map', requireTenant, async (req, res) => ok(res, { terminals: await terminalMapForOrganization(organizationId(req)) }));
  app.get('/api/admin/reports/playback', requireRole('SUPER_ADMIN'), async (req, res) => { const target = clean(req.query.organizationId, 100) || null; if (target && !(await organizationExists(target))) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return ok(res, await playbackReport(target, req.query)); });
  app.get('/api/studio/reports/playback', requireTenant, requirePermission('reports.view'), async (req, res) => ok(res, await playbackReport(organizationId(req), req.query)));
  app.get('/api/organizations/:orgId/reports/playback', organizationPathMiddleware(), async (req, res) => ok(res, await playbackReport(req.params.orgId, req.query)));
  app.get('/api/player/manifest/:deviceUuid', deviceAuth.requireDevice, async (req, res) => {
    const deviceUuid = clean(req.params.deviceUuid, 100);
    const row = await get(db, `SELECT d.id AS device_id,d.status AS device_status,t.id AS terminal_id,t.organization_id,
      p.id AS playlist_id,p.name AS playlist_name,p.zone_fit_json,p.playback_mode,p.version,p.updated_at AS playlist_updated_at
      FROM devices d LEFT JOIN terminals t ON t.id=d.terminal_id
      LEFT JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.active=1
      LEFT JOIN playlists p ON p.id=tpa.playlist_id WHERE d.device_uuid=?`, [deviceUuid]);
    if (!row) return fail(res, 404, 'DEVICE_NOT_FOUND', 'Dispositivo não encontrado.');
    const items = row.playlist_id ? await all(db, `SELECT pi.id AS playlist_item_id,ma.id AS media_id,ma.media_type AS type,ma.original_filename AS name,CASE WHEN COALESCE(pgi.duration_seconds,0)>0 THEN pgi.duration_seconds WHEN pi.duration_seconds IS NULL OR pi.duration_seconds < 0 THEN ma.duration ELSE pi.duration_seconds END AS duration,COALESCE(pi.muted,0) AS item_muted,CASE WHEN COALESCE(pgi.muted,pgds.muted,0)=1 THEN 1 ELSE COALESCE(pi.muted,0) END AS muted,COALESCE(pi.zone_id,'main') AS zone_id,ma.sha256,ma.mime_type,ma.remote_source_id AS source_id,pi.drive_folder_instance_id AS folder_instance_id,COALESCE(pgi.source_id,ma.remote_source_id) AS folder_source_id,COALESCE(pgi.playback_mode,pgds.playback_mode,'ALL') AS source_playback_mode,COALESCE(pgi.items_per_turn,pgds.items_per_turn,0) AS source_items_per_turn,COALESCE(pgi.muted,pgds.muted,0) AS source_muted,COALESCE(pgi.schedule_json,pi.schedule_json,ma.schedule_json) AS schedule_json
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
        schedule = parseSchedule(item.schedule_json) || (() => { try { return JSON.parse(item.schedule_json); } catch (_) { return null; } })();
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
      const counts = await all(db, `SELECT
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
    const frameResource = row.playlist_id ? await get(db, `SELECT r.config_json FROM playlist_techplay_module_resources pmr JOIN techplay_module_resources r ON r.id=pmr.resource_id WHERE pmr.playlist_id=? AND pmr.organization_id=? AND r.module_key='frame' AND r.status='ACTIVE' LIMIT 1`, [row.playlist_id, row.organization_id]) : null;
    let frame = null;
    if (frameResource) {
      const config = parseModuleConfig(frameResource.config_json);
      const layout = normalizeFrameConfig(config);
      if (layout) {
        const sequenceMode = layout.sequenceMode === true;
        const playbackZones = sequenceMode ? layout.zones.filter((zone) => /^sequence-\d+$/.test(String(zone.id || ''))).map((zone) => ({ ...zone, x: 0, y: 0, width: 100, height: 100 })) : layout.zones;
        if (sequenceMode) manifestItems = manifestItems.filter((item) => /^sequence-\d+$/.test(String(item.zone_id || '')));
        const zoneFit = parseZoneFit(row.zone_fit_json);
        const zones = playbackZones.map((zone) => ({ ...zone, fit: zoneFit[zone.id] || 'fill', items: manifestItems.filter((item) => item.zone_id === zone.id) }));
        const footer = await playerFrameFooter(layout.footer, row.organization_id, deviceUuid);
        frame = { layout_key: layout.layoutKey, layout_label: layout.layoutLabel, orientation: layout.orientation, aspect_ratio: layout.aspectRatio, sequence_mode: sequenceMode, zones, ...(footer ? { footer } : {}) };
      }
    }
    const playbackSlots = [];
    const driveSourceSlots = new Map();
    for (const item of manifestItems) {
      const sourceItemsPerTurn = normalizeDriveItemsPerTurn(item.source_items_per_turn, item.source_playback_mode === 'ONE_PER_TURN' ? 1 : 0);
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
    return ok(res, { manifest: row.playlist_id ? { playlist_id: row.playlist_id, playlist_version: row.version, playback_mode: normalizePlaybackMode(row.playback_mode), updated_at: row.playlist_updated_at, items: manifestItems, playback_slots: playbackSlots, frame } : null });
  });
  app.post('/api/player/playback', deviceAuth.requireDevice, async (req, res) => {
    try { return await recordPlayback(req, res); } catch (error) { return fail(res, 500, 'PLAYBACK_RECORD_FAILED', 'Não foi possível registrar a reprodução.', { detail: error.message }); }
  });
  app.get('/api/player/media/:deviceUuid/:assetId', deviceAuth.requireDevice, async (req, res) => { const asset = await get(db, `SELECT ma.* FROM media_assets ma JOIN playlist_items pi ON pi.media_asset_id=ma.id JOIN terminal_playlist_assignments tpa ON tpa.playlist_id=pi.playlist_id AND tpa.active=1 JOIN devices d ON d.terminal_id=tpa.terminal_id WHERE d.device_uuid=? AND ma.id=?`, [clean(req.params.deviceUuid, 100), clean(req.params.assetId, 100)]) || await footerLogoAsset(clean(req.params.deviceUuid, 100), clean(req.params.assetId, 100)); if (!asset) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.'); if (isRemoteMediaAsset(asset)) return proxyTecRedesDriveMedia(req, res, asset.remote_public_token, asset.remote_file_id); const file = mediaStoragePath(asset.storage_key); if (!file || !fs.existsSync(file)) return fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.'); return res.type(asset.mime_type).sendFile(path.basename(file), { root: path.dirname(file) }); });

  function validApplicationId(value) { return /^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/.test(String(value || '')) && !String(value).includes('..'); }
  function publicBuildErrorSummary(value) {
    const message = clean(value, 300);
    if (/duplicate resources?|duplicate android resource/i.test(message)) return 'Falha ao gerar o APK por conflito em um recurso Android.';
    if (/path|[A-Za-z]:\\|node_modules|gradlew/i.test(message)) return 'Falha ao compilar o APK. Consulte o log técnico.';
    return message || null;
  }
  const buildSnapshotKeys = [
    'organization_id', 'white_label_profile_id', 'display_name', 'slug', 'application_id',
    'version_name', 'version_code', 'primary_color', 'background_color',
    'logo_path', 'logo_source', 'icon_path', 'icon_source',
    'tv_banner_path', 'tv_banner_source', 'splash_path', 'splash_source', 'core_version'
  ];
  function whiteLabelBuildSnapshot(org, profile, userId) {
    return {
      organization_id: org.id,
      white_label_profile_id: profile.id,
      display_name: profile.display_name,
      slug: profile.slug,
      application_id: profile.application_id,
      version_name: profile.version_name,
      version_code: Number(profile.version_code),
      primary_color: profile.primary_color,
      background_color: profile.background_color,
      logo_path: profile.logo_path,
      logo_source: profile.logo_kind,
      icon_path: profile.icon_path,
      icon_source: profile.icon_kind,
      tv_banner_path: profile.tv_banner_path,
      tv_banner_source: profile.tv_banner_kind,
      splash_path: profile.splash_path,
      splash_source: profile.splash_kind,
      core_version: '0.1.0',
      created_by_user_id: userId
    };
  }
  function buildMatchesProfile(job, org, profile) {
    if (job.organization_id !== org.id || job.status !== 'SUCCESS') return false;
    let snapshot;
    try { snapshot = JSON.parse(job.snapshot_json || '{}'); } catch (_) { return false; }
    const current = whiteLabelBuildSnapshot(org, profile, null);
    return buildSnapshotKeys.every(key => String(snapshot[key] ?? '') === String(current[key] ?? ''));
  }
  async function whiteLabelOrganization(req, res) {
    if (req.whiteLabelOrganization) {
      await ensureWhiteLabelProfile(req.whiteLabelOrganization);
      return req.whiteLabelOrganization;
    }
    if (!req.session.user || req.session.user.role !== 'SUPER_ADMIN') return fail(res, 403, 'FORBIDDEN', 'Somente Super Admin pode administrar White Label.');
    const requestedId = clean(req.params.orgId, 100);
    const org = await get(db, 'SELECT * FROM organizations WHERE id=? OR id=?', [requestedId, requestedId.startsWith('customer-') ? requestedId : `customer-${requestedId}`]);
    if (!org) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    await ensureWhiteLabelProfile(org);
    return org;
  }
  function whiteLabelAssetRoot(orgId) { return path.resolve(process.env.WHITE_LABEL_DATA_DIR||path.join(__dirname,'..','data','white-label'),orgId,'assets'); }
  function whiteLabelAssetPath(stored, orgId) { if(!stored)return null; const root=whiteLabelAssetRoot(orgId); const resolved=path.resolve(stored); return resolved.startsWith(`${root}${path.sep}`)?resolved:null; }
  function studioBrandingRoot() { return path.resolve(process.env.STUDIO_BRANDING_DATA_DIR || path.join(__dirname, '..', 'data', 'studio-branding')); }
  function studioBrandingAssetPath(stored) { if (!stored) return null; const root = studioBrandingRoot(); const resolved = path.resolve(stored); return resolved.startsWith(`${root}${path.sep}`) ? resolved : null; }
  function studioBrandingActivePath(row, kind) {
    if (!row) return null;
    if (kind === 'login-background') return studioBrandingAssetPath(row.login_background_image_path);
    const prefix = kind === 'login' ? 'login' : 'studio';
    const variant = row[`${prefix}_logo_active_variant`];
    if (variant === 'TRANSPARENT') return studioBrandingAssetPath(row[`${prefix}_logo_processed_path`]);
    if (variant === 'ORIGINAL') return studioBrandingAssetPath(row[`${prefix}_logo_original_path`]);
    return null;
  }
  function studioBrandingUrl(row, kind) {
    return studioBrandingActivePath(row, kind)
      ? `/api/public/branding/assets/${kind}?v=${encodeURIComponent(row.updated_at || '1')}`
      : null;
  }
  // #2BD576 era o verde padrão antigo; quem nunca escolheu cor passa a ver o azul padrão.
  const DEFAULT_STUDIO_PRIMARY = '#2B6FD6';
  function studioPrimaryOrDefault(value) { const color = safeStudioColor(value, DEFAULT_STUDIO_PRIMARY); return color === '#2BD576' ? DEFAULT_STUDIO_PRIMARY : color; }
  function safeStudioColor(value, fallback) {
    const candidate = String(value || '').trim().toUpperCase();
    return /^#[0-9A-F]{6}$/.test(candidate) ? candidate : fallback;
  }
  // Só os tamanhos de fonte oferecidos são guardados; o padrão (1.15) não precisa ser gravado.
  function fontScaleField(value) {
    return [1, 1.3, 1.45].includes(value?.fontScale) ? { fontScale: value.fontScale } : {};
  }
  function defaultStudioSystemPalette() {
    return { sharedPrimary: '#2B6FD6', sharedMenu: null, enabled: { dark: true, light: true }, dark: { primary: '#2B6FD6', secondary: '#70C8F3' }, light: { primary: '#1F63C2', secondary: '#1379AC' } };
  }
  function studioSystemPalette(value) {
    let saved = value;
    if (typeof saved === 'string') { try { saved = JSON.parse(saved); } catch (_) { saved = null; } }
    const defaults = defaultStudioSystemPalette();
    // Verdes que eram o padrão antigo: passam a ser o azul e nunca são tratados como cor de fundo.
    const swap = (color, fallback) => (['#32D6A0', '#087D5D'].includes(String(color || '').toUpperCase()) ? fallback : color);
    if (saved) saved = { ...saved, sharedPrimary: swap(saved.sharedPrimary, defaults.sharedPrimary), dark: saved.dark && { ...saved.dark, primary: swap(saved.dark.primary, defaults.dark.primary) }, light: saved.light && { ...saved.light, primary: swap(saved.light.primary, defaults.light.primary) } };
    const validSharedBackground = /^#[0-9A-F]{6}$/i.test(String(saved?.sharedBackground || ''));
    const legacySharedBackground = !validSharedBackground && saved?.enabled?.dark === false && saved?.enabled?.light === false && /^#[0-9A-F]{6}$/i.test(String(saved?.sharedPrimary || '')) && String(saved.sharedPrimary).toUpperCase() !== defaults.sharedPrimary;
    return {
      ...fontScaleField(saved),
      sharedPrimary: legacySharedBackground ? defaults.sharedPrimary : safeStudioColor(saved?.sharedPrimary, defaults.sharedPrimary),
      sharedBackground: validSharedBackground ? String(saved.sharedBackground).toUpperCase() : legacySharedBackground ? String(saved.sharedPrimary).toUpperCase() : null,
      sharedMenu: safeStudioColor(saved?.sharedMenu, null),
      enabled: { dark: saved?.enabled?.dark !== false, light: saved?.enabled?.light !== false },
      ...Object.fromEntries(['dark', 'light'].map(theme => [theme, {
      primary: safeStudioColor(saved?.[theme]?.primary, defaults[theme].primary),
      secondary: safeStudioColor(saved?.[theme]?.secondary, defaults[theme].secondary)
      }]))
    };
  }
  function requestedStudioSystemPalette(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    for (const theme of ['dark', 'light']) for (const key of ['primary', 'secondary']) if (!/^#[0-9A-F]{6}$/i.test(String(value?.[theme]?.[key] || ''))) return null;
    if (value.sharedBackground != null && !/^#[0-9A-F]{6}$/i.test(String(value.sharedBackground))) return null;
    if (value.sharedMenu != null && !/^#[0-9A-F]{6}$/i.test(String(value.sharedMenu))) return null;
    return studioSystemPalette(value);
  }
  function studioBackgroundConfig(row) {
    const mode = ['SOLID', 'IMAGE', 'IMAGE_GRADIENT'].includes(row?.login_background_mode) ? row.login_background_mode : 'SOLID';
    const direction = ['to right', 'to left', 'to bottom', 'to top', '45deg', '90deg', '135deg', '180deg'].includes(row?.login_background_direction) ? row.login_background_direction : 'to right';
    const rawOpacity = Number(row?.login_background_overlay_opacity);
    return {
      mode,
      color: safeStudioColor(row?.login_background_color, '#0A111E'),
      color2: safeStudioColor(row?.login_background_color2, '#101114'),
      direction,
      overlay_opacity: Number.isFinite(rawOpacity) ? Math.max(0, Math.min(1, rawOpacity)) : 0.35,
      image_url: studioBrandingUrl(row, 'login-background')
    };
  }
  const LOGIN_LAYOUTS = ['CARD', 'SPLIT', 'SPLIT_RIGHT'], CARD_CORNERS = ['square', 'soft', 'round'], LOGO_SIZES = ['small', 'medium', 'large'];
  function publicLoginTexts(row) {
    return { card_corner: CARD_CORNERS.includes(row?.card_corner) ? row.card_corner : 'round', logo_size: LOGO_SIZES.includes(row?.logo_size) ? row.logo_size : 'medium', login_layout: LOGIN_LAYOUTS.includes(row?.login_layout) ? row.login_layout : 'CARD', login_title: row?.login_title || '', login_message: row?.login_message || '', support_email: row?.support_email || '', favicon: row?.favicon_data || '' };
  }
  // Valida o formulário e devolve as colunas a gravar; o ícone é refeito como PNG 128x128.
  async function loginTextColumns(body) {
    const invalid = (message) => Object.assign(new Error(message), { statusCode: 400, code: 'INVALID_LOGIN_TEXTS' });
    const layout = String(body.layout || 'CARD').toUpperCase();
    if (!LOGIN_LAYOUTS.includes(layout)) throw invalid('Formato de login inválido.');
    const title = String(body.title || '').trim(), message = String(body.message || '').trim();
    if (title.length > 80 || message.length > 200) throw invalid('Use até 80 caracteres no título e 200 na mensagem.');
    const supportEmail = String(body.supportEmail || '').trim().toLowerCase();
    if (supportEmail && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(supportEmail)) throw invalid('E-mail de suporte inválido.');
    const columns = { login_layout: layout, login_title: title || null, login_message: message || null, support_email: supportEmail || null };
    for (const [field, column, allowed, label] of [['corner', 'card_corner', CARD_CORNERS, 'Formato dos cantos'], ['logoSize', 'logo_size', LOGO_SIZES, 'Tamanho da logo']]) {
      if (body[field] === undefined) continue;
      if (!allowed.includes(body[field])) throw invalid(`${label} inválido.`);
      columns[column] = body[field];
    }
    if (body.favicon !== undefined) {
      columns.favicon_data = null;
      if (body.favicon) {
        const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.favicon));
        if (!match) throw invalid('Envie o ícone em PNG, JPG ou WEBP.');
        try { columns.favicon_data = `data:image/png;base64,${(await sharp(Buffer.from(match[2], 'base64')).resize(128, 128, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()).toString('base64')}`; }
        catch (_) { throw invalid('Não foi possível ler a imagem do ícone.'); }
      }
    }
    return columns;
  }
  async function saveLoginTexts(req, res, table, where, value) {
    let columns;
    try { columns = await loginTextColumns(req.body || {}); }
    catch (error) { return fail(res, error.statusCode || 400, error.code || 'INVALID_LOGIN_TEXTS', error.message); }
    const names = Object.keys(columns);
    await run(db, `UPDATE ${table} SET ${names.map((name) => `${name}=?`).join(',')},updated_at=?,updated_by_user_id=? WHERE ${where}=?`, [...names.map((name) => columns[name]), nowIso(), req.session.user.id, value]);
    await audit(db, req.session.user.id, req.session.user.customerId, 'WHITE_LABEL', String(value), 'LOGIN_TEXTS_UPDATED', null, { layout: columns.login_layout });
    return ok(res, publicLoginTexts(await get(db, `SELECT * FROM ${table} WHERE ${where}=?`, [value])));
  }
  function publicStudioBranding(row) {
    return {
      version: row?.updated_at || null,
      login_logo_url: studioBrandingUrl(row, 'login'),
      studio_logo_url: studioBrandingUrl(row, 'studio'),
      favicon_url: '/techplay-favicon.png?v=20261209',
      studio_primary_color: studioPrimaryOrDefault(row?.studio_primary_color),
      login_card_mode: row?.login_card_mode === 'SOLID' ? 'SOLID' : 'TRANSPARENT',
      login_card_color: safeStudioColor(row?.login_card_color, '#E7EDF3'),
      login_background: studioBackgroundConfig(row),
      ...publicLoginTexts(row)
    };
  }
  function adminStudioBranding(row) {
    return {
      ...publicStudioBranding(row),
      login_logo_active_variant: row?.login_logo_active_variant || 'DEFAULT',
      login_logo_transparency_status: row?.login_logo_transparency_status || 'UNKNOWN',
      login_logo_transparency_confidence: row?.login_logo_transparency_confidence ?? null,
      login_logo_has_original: Boolean(row?.login_logo_original_path),
      login_logo_has_processed: Boolean(row?.login_logo_processed_path),
      studio_logo_active_variant: row?.studio_logo_active_variant || 'DEFAULT',
      studio_logo_transparency_status: row?.studio_logo_transparency_status || 'UNKNOWN',
      studio_logo_transparency_confidence: row?.studio_logo_transparency_confidence ?? null,
      studio_logo_has_original: Boolean(row?.studio_logo_original_path),
      studio_logo_has_processed: Boolean(row?.studio_logo_processed_path),
      login_background_mode: studioBackgroundConfig(row).mode,
      login_background_color: studioBackgroundConfig(row).color,
      login_background_color2: studioBackgroundConfig(row).color2,
      login_background_direction: studioBackgroundConfig(row).direction,
      login_background_overlay_opacity: studioBackgroundConfig(row).overlay_opacity,
      login_background_has_image: Boolean(studioBrandingAssetPath(row?.login_background_image_path)),
      studio_primary_color: studioPrimaryOrDefault(row?.studio_primary_color)
    };
  }
  function organizationBrandingRoot(orgId) {
    const base = path.resolve(process.env.ORGANIZATION_BRANDING_DATA_DIR || path.join(__dirname, '..', 'data', 'organization-branding'));
    return path.resolve(base, String(orgId || '').replace(/[^A-Za-z0-9_-]/g, '_'));
  }
  function organizationBrandingAssetPath(stored, orgId) {
    if (!stored) return null;
    const root = organizationBrandingRoot(orgId);
    const resolved = path.resolve(stored);
    return resolved.startsWith(`${root}${path.sep}`) ? resolved : null;
  }
  function organizationBrandingActivePath(row, kind, orgId) {
    if (!row) return null;
    if (kind === 'login-background') return organizationBrandingAssetPath(row.login_background_image_path, orgId);
    if (kind === 'favicon') return organizationBrandingAssetPath(row.favicon_path, orgId) || organizationBrandingActivePath(row, 'login', orgId);
    const prefix = kind === 'login' ? 'login' : 'studio';
    const variant = row[`${prefix}_logo_active_variant`];
    if (variant === 'TRANSPARENT') return organizationBrandingAssetPath(row[`${prefix}_logo_processed_path`], orgId);
    if (variant === 'ORIGINAL') return organizationBrandingAssetPath(row[`${prefix}_logo_original_path`], orgId);
    return null;
  }
  function organizationBrandingUrl(row, kind, orgId) {
    return organizationBrandingActivePath(row, kind, orgId)
      ? `/api/public/branding/assets/${kind}?v=${encodeURIComponent(row.updated_at || '1')}`
      : null;
  }
  function organizationAdminBrandingUrl(row, kind, orgId) {
    return organizationBrandingActivePath(row, kind, orgId)
      ? `/api/studio/branding/assets/${kind}?v=${encodeURIComponent(row.updated_at || '1')}`
      : null;
  }
  function brandingSiteTitle(hostname, fallback = 'Tec Player', customTitle = '') {
    const savedTitle = clean(customTitle, 80);
    if (savedTitle) return savedTitle;
    const normalized = normalizeDomainHostname(hostname);
    const label = normalized?.split('.')[0] || String(fallback || '').trim();
    return label.split(/[-_\s]+/).filter(Boolean).map(part => part.charAt(0).toLocaleUpperCase('pt-BR') + part.slice(1)).join(' ') || 'Tec Player';
  }
  const tintedBrandingImageCache = new Map();
  async function tintedBrandingImage(filePath, color, version = '') {
    const match = String(color || '').match(/^#([0-9A-F]{6})$/i);
    if (!match) return null;
    const stat = await fs.promises.stat(filePath);
    const cacheKey = `${filePath}|${stat.mtimeMs}|${version}|${match[1].toUpperCase()}`;
    if (tintedBrandingImageCache.has(cacheKey)) {
      const cached = tintedBrandingImageCache.get(cacheKey);
      tintedBrandingImageCache.delete(cacheKey);
      tintedBrandingImageCache.set(cacheKey, cached);
      return cached;
    }
    let source = await sharp(await fs.promises.readFile(filePath)).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
    const metadata = await sharp(source).metadata();
    if (!metadata.hasAlpha && metadata.channels !== 4) {
      const transparent = await transparentCandidate(source);
      if (transparent.status === 'REMOVABLE' && transparent.buffer) source = transparent.buffer;
    }
    const raw = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const rgb = [0, 1, 2].map(index => parseInt(match[1].slice(index * 2, index * 2 + 2), 16));
    for (let index = 0; index < raw.data.length; index += 4) {
      raw.data[index] = rgb[0];
      raw.data[index + 1] = rgb[1];
      raw.data[index + 2] = rgb[2];
    }
    const result = await sharp(raw.data, { raw: { width: raw.info.width, height: raw.info.height, channels: 4 } }).png().toBuffer();
    tintedBrandingImageCache.set(cacheKey, result);
    while (tintedBrandingImageCache.size > 16) tintedBrandingImageCache.delete(tintedBrandingImageCache.keys().next().value);
    return result;
  }
  function requestedFaviconSize(req) {
    const size = Number(req.query?.size || 512);
    return [16, 32, 48, 64, 96, 128, 180, 192, 256, 384, 512].includes(size) ? size : 512;
  }
  async function sendOrganizationBrandingAsset(res, filePath, branding, kind, faviconSize = 512) {
    const color = kind === 'login-background' ? null : branding?.logo_color;
    let buffer = color ? await tintedBrandingImage(filePath, color, branding?.updated_at || '') : await fs.promises.readFile(filePath);
    if (kind === 'favicon') {
      buffer = await sharp(buffer).rotate().resize(faviconSize, faviconSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
      res.type('png');
    } else if (color) res.type('png');
    else res.type(path.extname(filePath).slice(1));
    return res.send(buffer);
  }
  function organizationBackgroundConfig(row, orgId) {
    const config = studioBackgroundConfig(row);
    return { ...config, image_url: organizationBrandingUrl(row, 'login-background', orgId) };
  }
  function publicOrganizationBranding(row, orgId) {
    return {
      version: row?.updated_at || null,
      login_logo_url: organizationBrandingUrl(row, 'login', orgId),
      studio_logo_url: organizationBrandingUrl(row, 'studio', orgId),
      favicon_url: organizationBrandingUrl(row, 'favicon', orgId),
      site_title: clean(row?.site_title, 80) || null,
      logo_color: /^#[0-9A-F]{6}$/i.test(row?.logo_color || '') ? row.logo_color : null,
      studio_primary_color: studioPrimaryOrDefault(row?.studio_primary_color),
      login_card_mode: row?.login_card_mode === 'SOLID' ? 'SOLID' : 'TRANSPARENT',
      login_card_color: safeStudioColor(row?.login_card_color, '#E7EDF3'),
      login_background: organizationBackgroundConfig(row, orgId),
      ...publicLoginTexts(row)
    };
  }
  function adminOrganizationBranding(row, orgId) {
    const background = organizationBackgroundConfig(row, orgId);
    return {
      ...publicOrganizationBranding(row, orgId),
      site_title_custom: clean(row?.site_title, 80),
      login_logo_url: organizationAdminBrandingUrl(row, 'login', orgId),
      studio_logo_url: organizationAdminBrandingUrl(row, 'studio', orgId),
      favicon_url: organizationAdminBrandingUrl(row, 'favicon', orgId),
      favicon_has_custom: Boolean(organizationBrandingAssetPath(row?.favicon_path, orgId)),
      login_background: { ...background, image_url: organizationAdminBrandingUrl(row, 'login-background', orgId) },
      login_logo_active_variant: row?.login_logo_active_variant || 'DEFAULT',
      login_logo_transparency_status: row?.login_logo_transparency_status || 'UNKNOWN',
      login_logo_transparency_confidence: row?.login_logo_transparency_confidence ?? null,
      login_logo_has_original: Boolean(row?.login_logo_original_path),
      login_logo_has_processed: Boolean(row?.login_logo_processed_path),
      studio_logo_active_variant: row?.studio_logo_active_variant || 'DEFAULT',
      studio_logo_transparency_status: row?.studio_logo_transparency_status || 'UNKNOWN',
      studio_logo_transparency_confidence: row?.studio_logo_transparency_confidence ?? null,
      studio_logo_has_original: Boolean(row?.studio_logo_original_path),
      studio_logo_has_processed: Boolean(row?.studio_logo_processed_path),
      login_background_mode: background.mode,
      login_background_color: background.color,
      login_background_color2: background.color2,
      login_background_direction: background.direction,
      login_background_overlay_opacity: background.overlay_opacity,
      login_background_has_image: Boolean(organizationBrandingAssetPath(row?.login_background_image_path, orgId)),
      studio_primary_color: studioPrimaryOrDefault(row?.studio_primary_color)
    };
  }
  async function ensureOrganizationBranding(org) {
    const existing = await get(db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [org.id]);
    if (existing) return existing;
    const stamp = nowIso();
    await run(db, `INSERT INTO organization_branding_settings (id,organization_id,updated_at) VALUES(?,?,?)`, [id(), org.id, stamp]);
    return get(db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [org.id]);
  }
  async function organizationAccountRootId(orgId) {
    const root = await get(db, `WITH RECURSIVE ancestors(id,parent_organization_id,path,depth) AS (
        SELECT id,parent_organization_id,'/' || id || '/',0 FROM organizations WHERE id=?
        UNION ALL
        SELECT parent.id,parent.parent_organization_id,ancestors.path || parent.id || '/',ancestors.depth+1
        FROM organizations parent JOIN ancestors ON ancestors.parent_organization_id=parent.id
        WHERE ancestors.depth < 64 AND instr(ancestors.path,'/' || parent.id || '/')=0
      ) SELECT id FROM ancestors WHERE parent_organization_id IS NULL LIMIT 1`, [orgId]);
    return root?.id || null;
  }
  async function resolveOrganizationBranding(orgId) {
    const originalOrganization = await get(db, 'SELECT id,name,status FROM organizations WHERE id=?', [orgId]);
    if (!originalOrganization) return { organization: null, branding: null };
    const originalAccountRootId = await organizationAccountRootId(orgId);
    let currentOrganization = originalOrganization;
    const visited = new Set();
    while (currentOrganization?.id && !visited.has(currentOrganization.id)) {
      visited.add(currentOrganization.id);
      if (currentOrganization.status !== 'ACTIVE') break;
      const inheritance = await get(db, 'SELECT source_organization_id FROM organization_branding_inheritance WHERE organization_id=?', [currentOrganization.id]);
      if (!inheritance?.source_organization_id) {
        return { organization: currentOrganization, branding: await ensureOrganizationBranding(currentOrganization) };
      }
      const source = await get(db, 'SELECT id,name,status FROM organizations WHERE id=?', [inheritance.source_organization_id]);
      if (!source || source.status !== 'ACTIVE' || visited.has(source.id) || await organizationAccountRootId(source.id) !== originalAccountRootId) break;
      currentOrganization = source;
    }
    return { organization: originalOrganization, branding: await ensureOrganizationBranding(originalOrganization) };
  }
  async function requireOwnOrganizationBranding(req, res, org) {
    const inherited = await get(db, 'SELECT source_organization_id FROM organization_branding_inheritance WHERE organization_id=?', [org.id]);
    if (inherited?.source_organization_id) {
      fail(res, 409, 'BRANDING_INHERITED', 'Esta empresa está herdando a identidade visual. Selecione a configuração própria antes de editar.');
      return false;
    }
    return true;
  }
  async function organizationBrandingInheritanceInfo(req) {
    const target = req.whiteLabelOrganization;
    const direct = await get(db, 'SELECT source_organization_id FROM organization_branding_inheritance WHERE organization_id=?', [target.id]);
    const effective = await resolveOrganizationBranding(target.id);
    const canChooseSource = req.session.user?.role === 'TENANT_ADMIN'
      && req.session.user?.organizationRole === 'ADMIN'
      && req.organizationOwnerRootId
      && req.session.user?.organizationRootId === req.organizationOwnerRootId
      && req.organizationOwnerRootId === `customer-${req.session.user.customerId}`;
    const sources = canChooseSource ? await all(db, `WITH RECURSIVE account_orgs(id,name,status) AS (
        SELECT id,name,status FROM organizations WHERE id=? AND type='CUSTOMER' AND parent_organization_id IS NULL
        UNION ALL
        SELECT child.id,child.name,child.status FROM organizations child JOIN account_orgs parent ON child.parent_organization_id=parent.id
      ) SELECT id,name FROM account_orgs WHERE status='ACTIVE' AND id<>? ORDER BY name COLLATE NOCASE`, [req.organizationOwnerRootId, target.id]) : [];
    const source = direct?.source_organization_id ? await get(db, 'SELECT id,name FROM organizations WHERE id=?', [direct.source_organization_id]) : null;
    return {
      inherited: Boolean(direct?.source_organization_id),
      source_organization_id: source?.id || null,
      source_organization_name: source?.name || null,
      effective_organization_id: effective.organization?.id || target.id,
      effective_organization_name: effective.organization?.name || target.name,
      can_choose_source: Boolean(canChooseSource),
      sources
    };
  }
  async function saveOrganizationBrandingInheritance(req, res) {
    const org = req.whiteLabelOrganization;
    const sourceId = clean(req.body?.source_organization_id, 100);
    if (!sourceId) {
      await run(db, 'DELETE FROM organization_branding_inheritance WHERE organization_id=?', [org.id]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION_BRANDING', org.id, 'BRANDING_INHERITANCE_DISABLED', null, { organizationId: org.id });
      return ok(res, { inheritance: await organizationBrandingInheritanceInfo(req) });
    }
    const info = await organizationBrandingInheritanceInfo(req);
    if (!info.can_choose_source) return fail(res, 403, 'BRANDING_INHERITANCE_FORBIDDEN', 'Somente o administrador dono da conta pode escolher outra empresa como origem.');
    if (sourceId === org.id) return fail(res, 400, 'INVALID_BRANDING_SOURCE', 'Selecione outra empresa como origem da identidade visual.');
    const source = await get(db, `WITH RECURSIVE account_orgs(id,name,status) AS (
        SELECT id,name,status FROM organizations WHERE id=? AND type='CUSTOMER' AND parent_organization_id IS NULL
        UNION ALL
        SELECT child.id,child.name,child.status FROM organizations child JOIN account_orgs parent ON child.parent_organization_id=parent.id
      ) SELECT id,name FROM account_orgs WHERE id=? AND status='ACTIVE'`, [req.organizationOwnerRootId, sourceId]);
    if (!source) return fail(res, 403, 'BRANDING_SOURCE_OUT_OF_SCOPE', 'A empresa escolhida não pertence à mesma conta do proprietário.');
    let cursor = source.id;
    const visited = new Set();
    while (cursor) {
      if (cursor === org.id) return fail(res, 409, 'BRANDING_INHERITANCE_CYCLE', 'Essa origem criaria um ciclo de herança.');
      if (visited.has(cursor)) return fail(res, 409, 'BRANDING_INHERITANCE_CYCLE', 'A origem selecionada já possui um ciclo de herança.');
      visited.add(cursor);
      cursor = (await get(db, 'SELECT source_organization_id FROM organization_branding_inheritance WHERE organization_id=?', [cursor]))?.source_organization_id || null;
    }
    await run(db, `INSERT INTO organization_branding_inheritance(organization_id,source_organization_id,updated_at,updated_by_user_id)
      VALUES(?,?,?,?) ON CONFLICT(organization_id) DO UPDATE SET source_organization_id=excluded.source_organization_id,updated_at=excluded.updated_at,updated_by_user_id=excluded.updated_by_user_id`, [org.id, source.id, nowIso(), req.session.user.id]);
    await ensureOrganizationBranding(org);
    await resolveOrganizationBranding(source.id);
    await audit(db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION_BRANDING', org.id, 'BRANDING_INHERITANCE_CHANGED', null, { organizationId: org.id, sourceOrganizationId: source.id });
    return ok(res, { inheritance: await organizationBrandingInheritanceInfo(req) });
  }
  async function verifiedOrganizationBrandingForHostname(hostname) {
    const normalized = normalizeDomainHostname(hostname);
    if (!normalized) return null;
    const domain = await get(db, `SELECT od.organization_id,o.name,o.status FROM organization_domains od
      JOIN organizations o ON o.id=od.organization_id WHERE od.hostname=? AND od.status='VERIFIED'`, [normalized]);
    if (!domain?.organization_id || domain.status !== 'ACTIVE') return null;
    const resolved = await resolveOrganizationBranding(domain.organization_id);
    return { organization: { id: domain.organization_id, name: domain.name }, brandingOrganization: resolved.organization, branding: resolved.branding, hostname: normalized };
  }
  function publicOrganizationDomain(row) {
    const storedType = normalizeOrganizationDomainType(row?.domain_type) || 'SUBDOMAIN';
    const domainType = isPlatformManagedSubdomain(row?.hostname) ? 'SUBDOMAIN' : storedType;
    return {
      hostname: row?.hostname || '',
      domain_type: domainType,
      target_host: row?.target_host || platformCnameTarget(),
      status: row?.status || 'PENDING',
      last_error: row?.last_error || null,
      verified_at: row?.verified_at || null,
      last_checked_at: row?.last_checked_at || null,
      is_active: row?.status === 'VERIFIED',
      access_url: row?.status === 'VERIFIED' && row?.hostname ? `https://${row.hostname}` : null
    };
  }
  async function resolveDomainAddresses(hostname) {
    const answers = await Promise.allSettled([resolveIpv4(hostname), resolveIpv6(hostname)]);
    const records = answers.flatMap((answer) => answer.status === 'fulfilled' ? answer.value || [] : []);
    const missingCodes = /ENOTFOUND|ENODATA|NODATA|ENONAME/i;
    const retryableFailure = answers.find((answer) => answer.status === 'rejected' && !missingCodes.test(answer.reason?.code || ''));
    if (!records.length && retryableFailure) throw retryableFailure.reason;
    return records.map((address) => String(address).trim()).filter(Boolean);
  }
  async function checkOrganizationDomainDns(domain) {
    const domainType = normalizeOrganizationDomainType(domain?.domain_type) || 'SUBDOMAIN';
    if (isPlatformManagedSubdomain(domain?.hostname)) {
      try {
        const addresses = await resolveDomainAddresses(domain.hostname);
        return addresses.length
          ? { status: 'VERIFIED', lastError: null }
          : { status: 'ERROR', lastError: 'O subdomínio da plataforma ainda não está resolvendo no DNS.' };
      } catch (_) {
        return { status: 'ERROR', lastError: 'Não foi possível confirmar o DNS do subdomínio da plataforma agora.' };
      }
    }
    if (isApexOrganizationDomain(domain.hostname)) {
      let domainAddresses = [];
      let targetAddresses = [];
      try {
        [domainAddresses, targetAddresses] = await Promise.all([
          resolveDomainAddresses(domain.hostname),
          resolveDomainAddresses(domain.target_host)
        ]);
      } catch (_) {
        return { status: 'ERROR', lastError: 'Não foi possível consultar os registros de endereço do domínio agora.' };
      }
      if (!targetAddresses.length) return { status: 'ERROR', lastError: 'Não foi possível consultar os endereços do destino do TecPlay.' };
      if (!domainAddresses.length) return { status: 'ERROR', lastError: 'Nenhum registro A ou AAAA foi encontrado para o domínio raiz.' };
      if (domainAddresses.some((address) => targetAddresses.includes(address))) return { status: 'VERIFIED', lastError: null };
      return {
        status: 'ERROR',
        lastError: 'O domínio raiz resolve para ' + domainAddresses.join(', ') + ', mas o destino do TecPlay resolve para ' + targetAddresses.join(', ') + '.'
      };
    }
    let lastError = 'O apontamento CNAME ainda não foi encontrado.';
    try {
      const answers = await resolveCname(domain.hostname);
      const normalizedAnswers = (answers || []).map(normalizeDnsHostname);
      if (normalizedAnswers.includes(normalizeDnsHostname(domain.target_host))) return { status: 'VERIFIED', lastError: null };
      if (normalizedAnswers.length) lastError = 'O CNAME aponta para ' + normalizedAnswers.join(', ') + ', mas deve apontar para ' + domain.target_host + '.';
    } catch (error) {
      lastError = /ENOTFOUND|ENODATA|SERVFAIL|ETIMEOUT/i.test(error.code || '')
        ? 'Nenhum CNAME foi encontrado para este subdomínio.'
        : 'Não foi possível consultar o DNS agora.';
    }
    return { status: 'ERROR', lastError };
  }
  async function checkOrganizationDomainHttps(domain) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await domainHttpsFetch(`https://${domain.hostname}/health`, {
        method: 'GET',
        redirect: 'manual',
        cache: 'no-store',
        signal: controller.signal
      });
      if (!response.ok) return { status: 'PENDING', lastError: `DNS correto; HTTPS ainda não respondeu corretamente (HTTP ${response.status}).` };
      const health = await response.json().catch(() => null);
      if (health?.app === 'Tech Play' && health?.status === 'ok') return { status: 'VERIFIED', lastError: null };
      return { status: 'PENDING', lastError: 'HTTPS respondeu, mas o endereço ainda não está encaminhado ao TecPlay.' };
    } catch (_) {
      return { status: 'PENDING', lastError: 'DNS correto; aguardando a emissão e ativação do certificado HTTPS.' };
    } finally {
      clearTimeout(timeout);
    }
  }
  async function verifyOrganizationDomain(domain) {
    const dnsCheck = await checkOrganizationDomainDns(domain);
    if (dnsCheck.status !== 'VERIFIED' || isPlatformManagedSubdomain(domain.hostname)) return dnsCheck;
    return checkOrganizationDomainHttps(domain);
  }
  async function organizationDomainForProxy(hostname) {
    const normalized = normalizeDomainHostname(hostname);
    if (!normalized) return null;
    const domain = await get(db, `SELECT od.*,o.status AS organization_status FROM organization_domains od
      JOIN organizations o ON o.id=od.organization_id WHERE od.hostname=?`, [normalized]);
    if (!domain || domain.organization_status !== 'ACTIVE') return null;
    const dnsCheck = await checkOrganizationDomainDns(domain);
    return dnsCheck.status === 'VERIFIED' ? domain : null;
  }
  app.get('/api/internal/domain/route', async (req, res) => {
    const hostname = normalizeDomainHostname(req.query.hostname);
    const forwardedHost = normalizeDomainHostname(req.get('x-forwarded-host'));
    const remote = req.socket.remoteAddress?.replace(/^::ffff:/, '');
    if ((remote !== '127.0.0.1' && remote !== '::1' && remote !== '172.22.0.1') || !hostname || forwardedHost !== hostname) return res.sendStatus(404);
    try {
      const domain = await organizationDomainForProxy(hostname);
      res.set('X-TechPlay-Domain', domain ? 'true' : 'false').sendStatus(200);
    } catch (_) {
      res.set('X-TechPlay-Domain', 'false').sendStatus(200);
    }
  });
  app.get('/api/internal/domain/tls-authorize', async (req, res) => {
    const hostname = normalizeDomainHostname(req.query.hostname);
    const remote = req.socket.remoteAddress?.replace(/^::ffff:/, '');
    if (remote !== '172.29.0.3' || !hostname || req.get('x-forwarded-for')) return res.sendStatus(404);
    try {
      const domain = await organizationDomainForProxy(hostname);
      return res.sendStatus(domain ? 200 : 404);
    } catch (_) {
      return res.sendStatus(404);
    }
  });
  async function refreshPlatformManagedOrganizationDomain(domain, organizationId) {
    if (!domain || !isPlatformManagedSubdomain(domain.hostname) || isReservedPlatformSubdomain(domain.hostname)) return domain;
    if (domain.domain_type === 'SUBDOMAIN' && domain.status === 'VERIFIED') return domain;
    const checkedAt = nowIso();
    await run(db, `UPDATE organization_domains SET domain_type='SUBDOMAIN',status='VERIFIED',last_error=NULL,verified_at=COALESCE(verified_at,?),last_checked_at=?,updated_at=? WHERE organization_id=?`, [
      checkedAt,
      checkedAt,
      checkedAt,
      organizationId
    ]);
    return get(db, 'SELECT * FROM organization_domains WHERE organization_id=?', [organizationId]);
  }
  async function ensureWhiteLabelProfile(org) {
    const existing = await get(db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
    if (existing) return existing;
    const slug = slugify(org.name);
    const rawSegment = slug.replace(/-/g, '') || 'cliente';
    const segment = /^[a-z]/.test(rawSegment) ? rawSegment : `client${rawSegment}`;
    const baseApplicationId = `br.com.tecplay.${segment}`;
    const stamp = nowIso();
    for (let suffix = 0; suffix < 1000; suffix += 1) {
      const applicationId = suffix ? `${baseApplicationId}.v${suffix + 1}` : baseApplicationId;
      if (await get(db, 'SELECT id FROM white_label_profiles WHERE application_id=?', [applicationId])) continue;
      try {
        await run(db, `INSERT INTO white_label_profiles
          (id,organization_id,display_name,slug,application_id,created_at,updated_at)
          VALUES(?,?,?,?,?,?,?)`, [id(), org.id, org.name, slug, applicationId, stamp, stamp]);
        return await get(db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
      } catch (error) {
        const concurrent = await get(db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
        if (concurrent) return concurrent;
        if (!/UNIQUE|constraint/i.test(error.message || '')) throw error;
      }
    }
    throw new Error('Não foi possível reservar um Application ID único para a empresa.');
  }
  async function transparentCandidate(buffer, options = {}) {
    const preserveDarkForeground = options.preserveDarkForeground === true;
    const metadata = await sharp(buffer).metadata();
    if (metadata.hasAlpha || metadata.channels === 4) {
      const alpha = await sharp(buffer).ensureAlpha().extractChannel(3).raw().toBuffer();
      if (alpha.some(value => value < 255)) return { status: 'NATIVE', confidence: 1, buffer: null };
    }
    const small = await sharp(buffer).resize(64, 64, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const width = small.info.width;
    const height = small.info.height;
    const channels = small.info.channels;
    const pixel = (x, y) => {
      const i = (y * width + x) * channels;
      return [small.data[i], small.data[i + 1], small.data[i + 2]];
    };
    const samples = [];
    for (let x = 0; x < width; x++) samples.push(pixel(x, 0));
    for (let y = 1; y < height; y++) samples.push(pixel(width - 1, y));
    for (let x = width - 2; x >= 0; x--) samples.push(pixel(x, height - 1));
    for (let y = height - 2; y > 0; y--) samples.push(pixel(0, y));
    const mean = samples.reduce((a, v) => [a[0] + v[0], a[1] + v[1], a[2] + v[2]], [0, 0, 0]).map(v => v / samples.length);
    const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const distances = samples.map(value => distance(value, mean));
    const maxDistance = Math.max(...distances);
    const average = distances.reduce((a, value) => a + value, 0) / distances.length;
    const corners = [pixel(0, 0), pixel(width - 1, 0), pixel(0, height - 1), pixel(width - 1, height - 1)];
    const cornerSpread = Math.max(...corners.flatMap(a => corners.map(b => distance(a, b))));
    const edgeStep = samples.reduce((sum, value, index) => sum + distance(value, samples[(index + 1) % samples.length]), 0) / samples.length;
    const coherentBackground = maxDistance <= 72 && average <= 30 && cornerSpread <= 140 && edgeStep <= 18;
    if (!coherentBackground) return { status: 'ORIGINAL', confidence: Math.max(0, 1 - (Math.max(maxDistance, cornerSpread) / 180)), buffer: null };

    const full = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const fw = full.info.width;
    const fh = full.info.height;
    const fc = full.info.channels;
    const fullPixel = (x, y) => {
      const i = (y * fw + x) * fc;
      return [full.data[i], full.data[i + 1], full.data[i + 2]];
    };
    const fullCorners = [fullPixel(0, 0), fullPixel(fw - 1, 0), fullPixel(0, fh - 1), fullPixel(fw - 1, fh - 1)];
    const backgroundAt = (x, y) => {
      const tx = fw > 1 ? x / (fw - 1) : 0;
      const ty = fh > 1 ? y / (fh - 1) : 0;
      return [0, 1, 2].map(channel => (
        fullCorners[0][channel] * (1 - tx) * (1 - ty) +
        fullCorners[1][channel] * tx * (1 - ty) +
        fullCorners[2][channel] * (1 - tx) * ty +
        fullCorners[3][channel] * tx * ty
      ));
    };
    const total = fw * fh;
    const backgroundMask = new Uint8Array(total);
    const componentSeen = new Uint8Array(total);
    const removeMask = new Uint8Array(total);
    const queue = new Int32Array(total);
    const darkBackground = Math.max(...mean) < 80;
    const hardTolerance = darkBackground
      ? Math.max(48, Math.min(88, maxDistance + 64))
      : Math.max(24, Math.min(42, maxDistance + 8));
    const softTolerance = darkBackground
      ? Math.max(hardTolerance + 16, Math.min(128, hardTolerance + 40))
      : Math.max(hardTolerance + 18, Math.min(82, hardTolerance + 34));
    const pixelDistanceFromBackground = p => {
      const x = p % fw;
      const y = Math.floor(p / fw);
      const i = p * fc;
      return distance([full.data[i], full.data[i + 1], full.data[i + 2]], backgroundAt(x, y));
    };
    for (let p = 0; p < total; p++) if (pixelDistanceFromBackground(p) <= hardTolerance) backgroundMask[p] = 1;

    let externalPixels = 0;
    for (let start = 0; start < total; start++) {
      if (!backgroundMask[start] || componentSeen[start]) continue;
      let head = 0;
      let tail = 0;
      let touchesEdge = false;
      queue[tail++] = start;
      componentSeen[start] = 1;
      while (head < tail) {
        const p = queue[head++];
        const x = p % fw;
        const y = Math.floor(p / fw);
        if (x === 0 || y === 0 || x === fw - 1 || y === fh - 1) touchesEdge = true;
        if (x > 0) { const n = p - 1; if (backgroundMask[n] && !componentSeen[n]) { componentSeen[n] = 1; queue[tail++] = n; } }
        if (x + 1 < fw) { const n = p + 1; if (backgroundMask[n] && !componentSeen[n]) { componentSeen[n] = 1; queue[tail++] = n; } }
        if (y > 0) { const n = p - fw; if (backgroundMask[n] && !componentSeen[n]) { componentSeen[n] = 1; queue[tail++] = n; } }
        if (y + 1 < fh) { const n = p + fw; if (backgroundMask[n] && !componentSeen[n]) { componentSeen[n] = 1; queue[tail++] = n; } }
      }
      const enclosedBackgroundHole = preserveDarkForeground && !darkBackground && tail <= total * 0.05;
      if (touchesEdge || (!preserveDarkForeground && tail <= total * 0.25) || enclosedBackgroundHole) for (let i = 0; i < tail; i++) removeMask[queue[i]] = 1;
      if (touchesEdge) externalPixels += tail;
    }
    if (externalPixels / total < 0.15) return { status: 'ORIGINAL', confidence: Math.max(0, 1 - (Math.max(maxDistance, cornerSpread) / 180)), buffer: null };

    for (let p = 0; p < total; p++) {
      const i = p * fc;
      const x = p % fw;
      const y = Math.floor(p / fw);
      const background = backgroundAt(x, y);
      const color = [full.data[i], full.data[i + 1], full.data[i + 2]];
      const colorDistance = distance(color, background);
      let alpha = full.data[i + 3] / 255;
      const nearRemovedBackground = removeMask[p] || (x > 0 && removeMask[p - 1]) || (x + 1 < fw && removeMask[p + 1]) || (y > 0 && removeMask[p - fw]) || (y + 1 < fh && removeMask[p + fw]);
      if (removeMask[p]) alpha = 0;
      else if (preserveDarkForeground && !darkBackground && colorDistance <= 32) alpha = 0;
      else if (nearRemovedBackground && colorDistance < softTolerance) alpha *= Math.max(0, Math.min(1, (colorDistance - hardTolerance) / (softTolerance - hardTolerance)));
      if (alpha > 0.02 && alpha < 0.96 && colorDistance < softTolerance) {
        for (let channel = 0; channel < 3; channel++) full.data[i + channel] = Math.max(0, Math.min(255, Math.round((color[channel] - background[channel] * (1 - alpha)) / alpha)));
      }
      full.data[i + 3] = Math.round(alpha * 255);
    }
    if (!preserveDarkForeground) {
    const foregroundDistance = new Uint16Array(total);
    foregroundDistance.fill(255);
    for (let p = 0; p < total; p++) {
      const i = p * fc;
      const strongest = Math.max(full.data[i], full.data[i + 1], full.data[i + 2]);
      if (full.data[i + 3] >= 96 && strongest >= 155) foregroundDistance[p] = 0;
    }
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      const p = y * fw + x;
      let best = foregroundDistance[p];
      if (x > 0) best = Math.min(best, foregroundDistance[p - 1] + 1);
      if (y > 0) {
        best = Math.min(best, foregroundDistance[p - fw] + 1);
        if (x > 0) best = Math.min(best, foregroundDistance[p - fw - 1] + 1);
        if (x + 1 < fw) best = Math.min(best, foregroundDistance[p - fw + 1] + 1);
      }
      foregroundDistance[p] = best;
    }
    for (let y = fh - 1; y >= 0; y--) for (let x = fw - 1; x >= 0; x--) {
      const p = y * fw + x;
      let best = foregroundDistance[p];
      if (x + 1 < fw) best = Math.min(best, foregroundDistance[p + 1] + 1);
      if (y + 1 < fh) {
        best = Math.min(best, foregroundDistance[p + fw] + 1);
        if (x > 0) best = Math.min(best, foregroundDistance[p + fw - 1] + 1);
        if (x + 1 < fw) best = Math.min(best, foregroundDistance[p + fw + 1] + 1);
      }
      foregroundDistance[p] = best;
    }
    for (let p = 0; p < total; p++) {
      const i = p * fc;
      const darkest = Math.max(full.data[i], full.data[i + 1], full.data[i + 2]);
      if (darkBackground && darkest < 155) {
        full.data[i + 3] = 0;
        continue;
      }
      if (full.data[i + 3] === 0) continue;
      const distanceToForeground = foregroundDistance[p];
      if (darkBackground && (distanceToForeground > 1 || full.data[i + 3] <= 70)) full.data[i + 3] = 0;
      else if (darkBackground && distanceToForeground === 1) full.data[i + 3] = Math.min(full.data[i + 3], 70);
      else if (distanceToForeground > 4) full.data[i + 3] = 0;
      else if (distanceToForeground === 4) full.data[i + 3] = Math.min(full.data[i + 3], 40);
      else if (distanceToForeground === 3) full.data[i + 3] = Math.min(full.data[i + 3], 80);
      else if (distanceToForeground === 2) full.data[i + 3] = Math.min(full.data[i + 3], 150);
    }
    }
    const output = await sharp(full.data, { raw: { width: fw, height: fh, channels: fc } }).png().toBuffer();
    return { status: 'REMOVABLE', confidence: Math.max(0, Math.min(1, 1 - (Math.max(maxDistance, average * 2) / 120))), buffer: output };
  }
  const studioBrandingUpload = multer({ defParamCharset: 'utf8',
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => cb(null, ['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype))
  });
  const studioBrandingBackgroundUpload = multer({ defParamCharset: 'utf8',
    storage: multer.memoryStorage(),
    limits: { fileSize: 12 * 1024 * 1024 },
    fileFilter: (req, file, cb) => cb(null, ['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype))
  });
  async function saveStudioBrandingAsset(req, res, kind) {
    if (!req.file) return fail(res, 400, 'IMAGE_REQUIRED', 'Envie uma imagem PNG, JPEG ou WEBP.');
    let metadata;
    try { metadata = await sharp(req.file.buffer).metadata(); } catch (_) { return fail(res, 400, 'INVALID_IMAGE', 'Imagem inválida ou corrompida.'); }
    if (!['png', 'jpeg', 'webp'].includes(metadata.format) || !metadata.width || !metadata.height || metadata.width > 8192 || metadata.height > 8192 || metadata.width * metadata.height > 40000000) {
      return fail(res, 400, 'INVALID_IMAGE', 'Formato ou dimensões de imagem inválidos.');
    }
    const prefix = kind === 'login' ? 'login' : 'studio';
    const dir = path.join(studioBrandingRoot(), kind);
    const stamp = `${Date.now()}-${crypto.randomUUID()}`;
    const extension = metadata.format === 'jpeg' ? 'jpg' : metadata.format;
    const originalPath = path.join(dir, `${stamp}-original.${extension}`);
    try {
      fs.mkdirSync(dir, { recursive: true });
      await fs.promises.writeFile(originalPath, req.file.buffer);
      const analysis = await transparentCandidate(req.file.buffer);
      let processedPath = null;
      if (analysis.status === 'REMOVABLE' && analysis.buffer) {
        processedPath = path.join(dir, `${stamp}-transparent.png`);
        await fs.promises.writeFile(processedPath, analysis.buffer);
      }
      const updatedAt = nowIso();
      await run(db, `INSERT INTO studio_branding_settings
        (id,${prefix}_logo_original_path,${prefix}_logo_processed_path,${prefix}_logo_active_variant,${prefix}_logo_transparency_status,${prefix}_logo_transparency_confidence,updated_at,updated_by_user_id)
        VALUES(1,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
          ${prefix}_logo_original_path=excluded.${prefix}_logo_original_path,
          ${prefix}_logo_processed_path=excluded.${prefix}_logo_processed_path,
          ${prefix}_logo_active_variant='ORIGINAL',
          ${prefix}_logo_transparency_status=excluded.${prefix}_logo_transparency_status,
          ${prefix}_logo_transparency_confidence=excluded.${prefix}_logo_transparency_confidence,
          updated_at=excluded.updated_at,
          updated_by_user_id=excluded.updated_by_user_id`,
      [originalPath, processedPath, 'ORIGINAL', analysis.status, analysis.confidence, updatedAt, req.session.user.id]);
      return ok(res, { branding: adminStudioBranding(await get(db, 'SELECT * FROM studio_branding_settings WHERE id=1')) });
    } catch (error) {
      await fs.promises.rm(originalPath, { force: true }).catch(() => {});
      return fail(res, 500, 'BRANDING_ASSET_PROCESSING_FAILED', 'Não foi possível processar a imagem.');
    }
  }
  async function setStudioBrandingVariant(req, res, kind, variant) {
    const prefix = kind === 'login' ? 'login' : 'studio';
    const branding = await get(db, 'SELECT * FROM studio_branding_settings WHERE id=1');
    if (!branding) return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Logo não encontrada.');
    if (variant === 'TRANSPARENT' && !studioBrandingAssetPath(branding[`${prefix}_logo_processed_path`])) return fail(res, 409, 'BRANDING_PROCESSED_NOT_FOUND', 'Não existe uma versão processada para esta logo.');
    if (variant === 'ORIGINAL' && !studioBrandingAssetPath(branding[`${prefix}_logo_original_path`])) return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Logo original não encontrada.');
    await run(db, `UPDATE studio_branding_settings SET ${prefix}_logo_active_variant=?,updated_at=?,updated_by_user_id=? WHERE id=1`, [variant, nowIso(), req.session.user.id]);
    return ok(res, { branding: adminStudioBranding(await get(db, 'SELECT * FROM studio_branding_settings WHERE id=1')) });
  }
  async function saveStudioLoginBackground(req, res) {
    if (!req.file) return fail(res, 400, 'IMAGE_REQUIRED', 'Envie uma imagem PNG, JPEG ou WEBP.');
    let metadata;
    try { metadata = await sharp(req.file.buffer).metadata(); } catch (_) { return fail(res, 400, 'INVALID_IMAGE', 'Imagem inválida ou corrompida.'); }
    if (!['png', 'jpeg', 'webp'].includes(metadata.format) || !metadata.width || !metadata.height || metadata.width > 8192 || metadata.height > 8192 || metadata.width * metadata.height > 40000000) {
      return fail(res, 400, 'INVALID_IMAGE', 'Formato ou dimensões de imagem inválidos.');
    }
    const dir = path.join(studioBrandingRoot(), 'login-background');
    const stamp = `${Date.now()}-${crypto.randomUUID()}`;
    const extension = metadata.format === 'jpeg' ? 'jpg' : metadata.format;
    const originalPath = path.join(dir, `${stamp}-original.${extension}`);
    const processedPath = path.join(dir, `${stamp}-processed.webp`);
    try {
      fs.mkdirSync(dir, { recursive: true });
      await fs.promises.writeFile(originalPath, req.file.buffer);
      await sharp(req.file.buffer).rotate().resize({ width: 4096, height: 4096, fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toFile(processedPath);
      const current = await get(db, 'SELECT * FROM studio_branding_settings WHERE id=1');
      const requestedMode = String(req.body?.mode || '').toUpperCase();
      const mode = requestedMode === 'IMAGE_GRADIENT' ? 'IMAGE_GRADIENT' : requestedMode === 'IMAGE' ? 'IMAGE' : current?.login_background_mode === 'IMAGE_GRADIENT' ? 'IMAGE_GRADIENT' : 'IMAGE';
      const updatedAt = nowIso();
      await run(db, `INSERT INTO studio_branding_settings
        (id,login_background_mode,login_background_image_original_path,login_background_image_path,updated_at,updated_by_user_id)
        VALUES(1,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
          login_background_mode=excluded.login_background_mode,
          login_background_image_original_path=excluded.login_background_image_original_path,
          login_background_image_path=excluded.login_background_image_path,
          updated_at=excluded.updated_at,
          updated_by_user_id=excluded.updated_by_user_id`,
      [mode, originalPath, processedPath, updatedAt, req.session.user.id]);
      return ok(res, { branding: adminStudioBranding(await get(db, 'SELECT * FROM studio_branding_settings WHERE id=1')) });
    } catch (error) {
      await fs.promises.rm(originalPath, { force: true }).catch(() => {});
      await fs.promises.rm(processedPath, { force: true }).catch(() => {});
      return fail(res, 500, 'BRANDING_BACKGROUND_PROCESSING_FAILED', 'Não foi possível processar o fundo da tela de login.');
    }
  }
  async function saveStudioLoginBackgroundConfig(req, res) {
    const current = await get(db, 'SELECT * FROM studio_branding_settings WHERE id=1');
    const mode = String(req.body?.mode || current?.login_background_mode || 'SOLID').toUpperCase();
    if (!['SOLID', 'IMAGE', 'IMAGE_GRADIENT'].includes(mode)) return fail(res, 400, 'INVALID_BACKGROUND_MODE', 'Modo de fundo inválido.');
    const direction = ['to right', 'to left', 'to bottom', 'to top', '45deg', '90deg', '135deg', '180deg'].includes(req.body?.direction) ? req.body.direction : (current?.login_background_direction || 'to right');
    const rawOpacity = req.body?.overlay_opacity ?? req.body?.overlayOpacity ?? current?.login_background_overlay_opacity ?? 0.35;
    const overlayOpacity = Number(rawOpacity);
    if (!Number.isFinite(overlayOpacity) || overlayOpacity < 0 || overlayOpacity > 1) return fail(res, 400, 'INVALID_BACKGROUND_OPACITY', 'A intensidade do degradê deve estar entre 0 e 1.');
    if (mode !== 'SOLID' && !studioBrandingAssetPath(current?.login_background_image_path)) return fail(res, 409, 'BACKGROUND_IMAGE_REQUIRED', 'Envie uma imagem antes de escolher este modo.');
    const color = safeStudioColor(req.body?.color || req.body?.background_color, current?.login_background_color || '#0A111E');
    const color2 = safeStudioColor(req.body?.color2 || req.body?.background_color2, current?.login_background_color2 || '#101114');
    const studioPrimaryColor = safeStudioColor(req.body?.studio_primary_color || req.body?.studioPrimaryColor, current?.studio_primary_color || DEFAULT_STUDIO_PRIMARY);
    const loginCardMode = String(req.body?.login_card_mode || current?.login_card_mode || 'TRANSPARENT').toUpperCase() === 'SOLID' ? 'SOLID' : 'TRANSPARENT';
    const loginCardColor = safeStudioColor(req.body?.login_card_color, current?.login_card_color || '#E7EDF3');
    await run(db, `INSERT INTO studio_branding_settings
      (id,login_background_mode,login_background_color,login_background_color2,login_background_direction,login_background_overlay_opacity,studio_primary_color,login_card_mode,login_card_color,updated_at,updated_by_user_id)
      VALUES(1,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET
        login_background_mode=excluded.login_background_mode,
        login_background_color=excluded.login_background_color,
        login_background_color2=excluded.login_background_color2,
        login_background_direction=excluded.login_background_direction,
        login_background_overlay_opacity=excluded.login_background_overlay_opacity,
        studio_primary_color=excluded.studio_primary_color,
        login_card_mode=excluded.login_card_mode,
        login_card_color=excluded.login_card_color,
        updated_at=excluded.updated_at,
        updated_by_user_id=excluded.updated_by_user_id`,
    [mode, color, color2, direction, overlayOpacity, studioPrimaryColor, loginCardMode, loginCardColor, nowIso(), req.session.user.id]);
    return ok(res, { branding: adminStudioBranding(await get(db, 'SELECT * FROM studio_branding_settings WHERE id=1')) });
  }
  app.get('/api/admin/studio-branding', requireRole('SUPER_ADMIN'), async (req, res) => {
    return ok(res, { branding: adminStudioBranding(await get(db, 'SELECT * FROM studio_branding_settings WHERE id=1')) });
  });
  app.get('/api/admin/studio-system-palette', requireRole('SUPER_ADMIN'), async (req, res) => {
    const row = await get(db, 'SELECT system_palette_json FROM studio_branding_settings WHERE id=1');
    return ok(res, { palette: studioSystemPalette(row?.system_palette_json) });
  });
  app.put('/api/admin/studio-system-palette', requireRole('SUPER_ADMIN'), async (req, res) => {
    const palette = requestedStudioSystemPalette(req.body?.palette);
    if (!palette) return fail(res, 400, 'INVALID_SYSTEM_PALETTE', 'Informe cores HEX válidas para os temas claro e escuro.');
    await run(db, `INSERT INTO studio_branding_settings (id,system_palette_json,updated_at,updated_by_user_id) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET system_palette_json=excluded.system_palette_json,updated_at=excluded.updated_at,updated_by_user_id=excluded.updated_by_user_id`, [JSON.stringify(palette), nowIso(), req.session.user.id]);
    return ok(res, { palette });
  });
  for (const kind of ['login', 'studio']) {
    app.post(`/api/admin/studio-branding/${kind}`, requireRole('SUPER_ADMIN'), (req, res, next) => studioBrandingUpload.single('file')(req, res, error => error ? fail(res, 400, 'INVALID_UPLOAD', 'Upload inválido ou acima do limite.') : next()), async (req, res) => saveStudioBrandingAsset(req, res, kind));
    app.post(`/api/admin/studio-branding/${kind}/save`, requireRole('SUPER_ADMIN'), async (req, res) => setStudioBrandingVariant(req, res, kind, req.body?.variant === 'TRANSPARENT' ? 'TRANSPARENT' : 'ORIGINAL'));
    app.post(`/api/admin/studio-branding/${kind}/use-original`, requireRole('SUPER_ADMIN'), async (req, res) => setStudioBrandingVariant(req, res, kind, 'ORIGINAL'));
    app.post(`/api/admin/studio-branding/${kind}/remove-background`, requireRole('SUPER_ADMIN'), async (req, res) => setStudioBrandingVariant(req, res, kind, 'TRANSPARENT'));
    app.post(`/api/admin/studio-branding/${kind}/restore-default`, requireRole('SUPER_ADMIN'), async (req, res) => {
      const prefix = kind === 'login' ? 'login' : 'studio';
      await run(db, `UPDATE studio_branding_settings SET ${prefix}_logo_original_path=NULL,${prefix}_logo_processed_path=NULL,${prefix}_logo_active_variant='DEFAULT',${prefix}_logo_transparency_status='UNKNOWN',${prefix}_logo_transparency_confidence=NULL,updated_at=?,updated_by_user_id=? WHERE id=1`, [nowIso(), req.session.user.id]);
      return ok(res, { branding: adminStudioBranding(await get(db, 'SELECT * FROM studio_branding_settings WHERE id=1')) });
    });
  }
  app.post('/api/admin/studio-branding/login-background', requireRole('SUPER_ADMIN'), (req, res, next) => studioBrandingBackgroundUpload.single('file')(req, res, error => error ? fail(res, 400, 'INVALID_UPLOAD', 'Upload inválido ou acima do limite.') : next()), async (req, res) => saveStudioLoginBackground(req, res));
  app.put('/api/admin/studio-branding/login-texts', requireRole('SUPER_ADMIN'), async (req, res) => {
    await run(db, 'INSERT OR IGNORE INTO studio_branding_settings(id,updated_at) VALUES(1,?)', [nowIso()]);
    return saveLoginTexts(req, res, 'studio_branding_settings', 'id', 1);
  });
  app.put('/api/admin/studio-branding/login-background', requireRole('SUPER_ADMIN'), async (req, res) => saveStudioLoginBackgroundConfig(req, res));
  app.delete('/api/admin/studio-branding/login-background', requireRole('SUPER_ADMIN'), async (req, res) => {
    const current = await get(db, 'SELECT login_background_image_original_path,login_background_image_path FROM studio_branding_settings WHERE id=1');
    await run(db, 'UPDATE studio_branding_settings SET login_background_mode=?,login_background_image_original_path=NULL,login_background_image_path=NULL,updated_at=?,updated_by_user_id=? WHERE id=1', ['SOLID', nowIso(), req.session.user.id]);
    for (const stored of [current?.login_background_image_original_path, current?.login_background_image_path]) {
      const safePath = studioBrandingAssetPath(stored);
      if (safePath) await fs.promises.rm(safePath, { force: true }).catch(() => {});
    }
    return ok(res, { branding: adminStudioBranding(await get(db, 'SELECT * FROM studio_branding_settings WHERE id=1')) });
  });
  app.get('/api/studio/domain', requireTenantOrganizationAdmin, async (req, res) => {
    const domain = await refreshPlatformManagedOrganizationDomain(
      await get(db, 'SELECT * FROM organization_domains WHERE organization_id=?', [req.whiteLabelOrganization.id]),
      req.whiteLabelOrganization.id
    );
    return ok(res, { domain: publicOrganizationDomain(domain), cname_target: platformCnameTarget(), platform_domain: platformDomainSuffix() });
  });
  app.get('/api/studio/domains', requireTenantOrganizationAdmin, async (req, res) => {
    const rootId = req.session.user.organizationRootId || req.whiteLabelOrganization.id;
    const organizations = await all(db, `WITH RECURSIVE tree(id,name,parent_organization_id,depth) AS (
        SELECT id,name,parent_organization_id,0 FROM organizations WHERE id=? AND status='ACTIVE'
        UNION ALL
        SELECT child.id,child.name,child.parent_organization_id,parent.depth+1
        FROM organizations child JOIN tree parent ON child.parent_organization_id=parent.id
        WHERE child.status='ACTIVE'
      )
      SELECT tree.id AS organization_id,tree.name AS organization_name,tree.parent_organization_id,
        parent.name AS parent_organization_name,tree.depth,domains.hostname,domains.domain_type,
        domains.target_host,domains.status,domains.last_error,domains.verified_at,domains.last_checked_at
      FROM tree
      LEFT JOIN organizations parent ON parent.id=tree.parent_organization_id
      LEFT JOIN organization_domains domains ON domains.organization_id=tree.id
      ORDER BY tree.depth,tree.name COLLATE NOCASE`, [rootId]);
    return ok(res, { organizations: organizations.map((row) => ({
      organization_id: row.organization_id,
      organization_name: row.organization_name,
      parent_organization_name: row.parent_organization_name || null,
      depth: Number(row.depth || 0),
      domain: row.hostname ? publicOrganizationDomain(row) : null,
    })) });
  });
  async function platformSubdomainAvailability(req, res, organizationId) {
    const prefix = String(req.query?.prefix || '').trim().toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(prefix)) {
      return fail(res, 400, 'INVALID_SUBDOMAIN', 'Use um nome de subdomínio válido, sem pontos ou espaços.');
    }
    const hostname = `${prefix}.${platformDomainSuffix()}`;
    const existing = await get(db, 'SELECT organization_id FROM organization_domains WHERE hostname=? AND organization_id<>?', [hostname, organizationId]);
    const reserved = RESERVED_PLATFORM_SUBDOMAINS.has(prefix);
    const available = !reserved && !existing;
    return ok(res, {
      available,
      hostname,
      platform_domain: platformDomainSuffix(),
      message: reserved ? 'Este nome é reservado pela plataforma.' : existing ? 'Este subdomínio já está vinculado a outra empresa.' : 'Este subdomínio está disponível para esta empresa.'
    });
  }
  app.get('/api/studio/domain/availability', requireTenantOrganizationAdmin, async (req, res) => platformSubdomainAvailability(req, res, req.whiteLabelOrganization.id));
  app.put('/api/studio/domain', requireTenantOrganizationAdmin, async (req, res) => {
    const hostname = normalizeDomainHostname(req.body?.hostname);
    const domainType = normalizeOrganizationDomainType(req.body?.domain_type);
    if (!hostname || !domainType || !domainHostnameMatchesType(hostname, domainType)) {
      return fail(res, 400, 'INVALID_DOMAIN', domainType === 'ROOT' ? 'Informe um domínio raiz válido, como suaempresa.com.br.' : 'Informe um subdomínio válido, como painel.suaempresa.com.br.');
    }
    const targetHost = platformCnameTarget();
    const current = await get(db, 'SELECT * FROM organization_domains WHERE organization_id=?', [req.whiteLabelOrganization.id]);
    const conflict = await get(db, 'SELECT organization_id FROM organization_domains WHERE hostname=? AND organization_id<>?', [hostname, req.whiteLabelOrganization.id]);
    if (conflict) return fail(res, 409, 'DOMAIN_ALREADY_IN_USE', 'Este domínio já está cadastrado em outra empresa.');
    const stamp = nowIso();
    let nextStatus = current?.hostname === hostname && current?.domain_type === domainType ? current.status : 'PENDING';
    let nextError = current?.hostname === hostname && current?.domain_type === domainType ? current.last_error : null;
    let nextVerifiedAt = current?.hostname === hostname && current?.domain_type === domainType ? current.verified_at : null;
    let nextCheckedAt = current?.hostname === hostname && current?.domain_type === domainType ? current.last_checked_at : null;
    if (isPlatformManagedSubdomain(hostname)) {
      // Wildcard DNS and the shared Cloudflare Worker are provisioned once for
      // the platform. A tenant prefix needs no per-host DNS validation.
      nextStatus = 'VERIFIED';
      nextError = null;
      nextVerifiedAt = nextVerifiedAt || stamp;
      nextCheckedAt = stamp;
    }
    try {
      await run(db, `INSERT INTO organization_domains
        (id,organization_id,hostname,domain_type,target_host,status,last_error,verified_at,last_checked_at,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(organization_id) DO UPDATE SET
          hostname=excluded.hostname,
          domain_type=excluded.domain_type,
          target_host=excluded.target_host,
          status=excluded.status,
          last_error=excluded.last_error,
          verified_at=excluded.verified_at,
          last_checked_at=excluded.last_checked_at,
          updated_at=excluded.updated_at`,
      [current?.id || id(), req.whiteLabelOrganization.id, hostname, domainType, targetHost, nextStatus, nextError, nextVerifiedAt, nextCheckedAt, current?.created_at || stamp, stamp]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION_DOMAIN', req.whiteLabelOrganization.id, 'DOMAIN_UPDATED', 'TENANT_DOMAIN', { hostname, domainType });
      return ok(res, { domain: publicOrganizationDomain(await get(db, 'SELECT * FROM organization_domains WHERE organization_id=?', [req.whiteLabelOrganization.id])), cname_target: targetHost });
    } catch (error) {
      if (/UNIQUE|constraint/i.test(error.message || '')) return fail(res, 409, 'DOMAIN_ALREADY_IN_USE', 'Este domínio já está cadastrado em outra empresa.');
      return fail(res, 500, 'DOMAIN_SAVE_FAILED', 'Não foi possível salvar o domínio.');
    }
  });
  app.post('/api/studio/domain/verify', requireTenantOrganizationAdmin, async (req, res) => {
    const current = await get(db, 'SELECT * FROM organization_domains WHERE organization_id=?', [req.whiteLabelOrganization.id]);
    if (!current) return fail(res, 409, 'DOMAIN_NOT_CONFIGURED', 'Cadastre um domínio antes de validar.');
    if (isPlatformManagedSubdomain(current.hostname)) {
      const checkedAt = nowIso();
      await run(db, `UPDATE organization_domains SET domain_type='SUBDOMAIN',status='VERIFIED',last_error=NULL,verified_at=COALESCE(verified_at,?),last_checked_at=?,updated_at=? WHERE organization_id=?`, [checkedAt, checkedAt, checkedAt, req.whiteLabelOrganization.id]);
      return ok(res, { domain: publicOrganizationDomain(await get(db, 'SELECT * FROM organization_domains WHERE organization_id=?', [req.whiteLabelOrganization.id])), cname_target: current.target_host });
    }
    const checkedAt = nowIso();
    const { status, lastError } = await verifyOrganizationDomain(current);
    await run(db, `UPDATE organization_domains SET status=?,last_error=?,verified_at=?,last_checked_at=?,updated_at=? WHERE organization_id=?`, [status, lastError, status === 'VERIFIED' ? (current.verified_at || checkedAt) : null, checkedAt, checkedAt, req.whiteLabelOrganization.id]);
    await audit(db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION_DOMAIN', req.whiteLabelOrganization.id, status === 'VERIFIED' ? 'DOMAIN_VERIFIED' : 'DOMAIN_VERIFICATION_FAILED', 'TENANT_DOMAIN', { hostname: current.hostname, domainType: current.domain_type, status });
    return ok(res, { domain: publicOrganizationDomain(await get(db, 'SELECT * FROM organization_domains WHERE organization_id=?', [req.whiteLabelOrganization.id])), cname_target: current.target_host });
  });
  async function getAdminDomainOrganization(req, res) {
    if (req.session.user?.role !== 'SUPER_ADMIN') {
      fail(res, 403, 'FORBIDDEN', 'Somente Super Admin pode configurar o domínio de uma empresa.');
      return null;
    }
    const requestedId = clean(req.params.orgId, 100);
    const organizationId = requestedId.startsWith('customer-') ? requestedId : `customer-${requestedId}`;
    const organization = await get(db, `SELECT * FROM organizations
      WHERE id=? AND type='CUSTOMER' AND parent_organization_id IS NULL`, [organizationId]);
    if (!organization) {
      fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa principal não encontrada.');
      return null;
    }
    return organization;
  }
  app.get('/api/admin/organizations/:orgId/domain', requireRole('SUPER_ADMIN'), async (req, res) => {
    const organization = await getAdminDomainOrganization(req, res);
    if (!organization || res.headersSent) return;
    const domain = await refreshPlatformManagedOrganizationDomain(
      await get(db, 'SELECT * FROM organization_domains WHERE organization_id=?', [organization.id]),
      organization.id
    );
    return ok(res, { domain: publicOrganizationDomain(domain), cname_target: platformCnameTarget(), platform_domain: platformDomainSuffix() });
  });
  app.get('/api/admin/organizations/:orgId/domains', requireRole('SUPER_ADMIN'), async (req, res) => {
    const organizationId = clean(req.params.orgId, 100);
    const root = await get(db, `SELECT id FROM organizations WHERE id=? AND type='CUSTOMER' AND parent_organization_id IS NULL`, [organizationId]);
    if (!root) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa principal não encontrada.');
    const organizations = await all(db, `WITH RECURSIVE tree(id,name,parent_organization_id,depth) AS (
        SELECT id,name,parent_organization_id,0 FROM organizations WHERE id=?
        UNION ALL
        SELECT child.id,child.name,child.parent_organization_id,parent.depth+1
        FROM organizations child JOIN tree parent ON child.parent_organization_id=parent.id
      )
      SELECT tree.id AS organization_id,tree.name AS organization_name,tree.parent_organization_id,
        parent.name AS parent_organization_name,tree.depth,domains.hostname,domains.domain_type,
        domains.target_host,domains.status,domains.last_error,domains.verified_at,domains.last_checked_at
      FROM tree
      LEFT JOIN organizations parent ON parent.id=tree.parent_organization_id
      LEFT JOIN organization_domains domains ON domains.organization_id=tree.id
      ORDER BY tree.depth,tree.name COLLATE NOCASE`, [organizationId]);
    return ok(res, { organizations: organizations.map((row) => ({
      organization_id: row.organization_id,
      organization_name: row.organization_name,
      parent_organization_name: row.parent_organization_name || null,
      depth: Number(row.depth || 0),
      domain: row.hostname ? publicOrganizationDomain(row) : null,
    })) });
  });
  app.get('/api/admin/organizations/:orgId/domain/availability', requireRole('SUPER_ADMIN'), async (req, res) => {
    const organization = await getAdminDomainOrganization(req, res);
    if (!organization || res.headersSent) return;
    return platformSubdomainAvailability(req, res, organization.id);
  });
  app.put('/api/admin/organizations/:orgId/domain', requireRole('SUPER_ADMIN'), async (req, res) => {
    const organization = await getAdminDomainOrganization(req, res);
    if (!organization || res.headersSent) return;
    const hostname = normalizeDomainHostname(req.body?.hostname);
    const domainType = normalizeOrganizationDomainType(req.body?.domain_type);
    if (!hostname || !domainType || !domainHostnameMatchesType(hostname, domainType)) {
      return fail(res, 400, 'INVALID_DOMAIN', domainType === 'ROOT' ? 'Informe um domínio raiz válido, como suaempresa.com.br.' : 'Informe um subdomínio válido, como painel.suaempresa.com.br.');
    }
    const targetHost = platformCnameTarget();
    const current = await get(db, 'SELECT * FROM organization_domains WHERE organization_id=?', [organization.id]);
    const conflict = await get(db, 'SELECT organization_id FROM organization_domains WHERE hostname=? AND organization_id<>?', [hostname, organization.id]);
    if (conflict) return fail(res, 409, 'DOMAIN_ALREADY_IN_USE', 'Este subdomínio já está cadastrado em outra empresa.');
    const stamp = nowIso();
    let nextStatus = current?.hostname === hostname && current?.domain_type === domainType ? current.status : 'PENDING';
    let nextError = current?.hostname === hostname && current?.domain_type === domainType ? current.last_error : null;
    let nextVerifiedAt = current?.hostname === hostname && current?.domain_type === domainType ? current.verified_at : null;
    let nextCheckedAt = current?.hostname === hostname && current?.domain_type === domainType ? current.last_checked_at : null;
    if (isPlatformManagedSubdomain(hostname)) {
      nextStatus = 'VERIFIED';
      nextError = null;
      nextVerifiedAt = nextVerifiedAt || stamp;
      nextCheckedAt = stamp;
    }
    try {
      await run(db, `INSERT INTO organization_domains
        (id,organization_id,hostname,domain_type,target_host,status,last_error,verified_at,last_checked_at,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(organization_id) DO UPDATE SET
          hostname=excluded.hostname,
          domain_type=excluded.domain_type,
          target_host=excluded.target_host,
          status=excluded.status,
          last_error=excluded.last_error,
          verified_at=excluded.verified_at,
          last_checked_at=excluded.last_checked_at,
          updated_at=excluded.updated_at`,
      [current?.id || id(), organization.id, hostname, domainType, targetHost, nextStatus, nextError, nextVerifiedAt, nextCheckedAt, current?.created_at || stamp, stamp]);
      const customerId = organization.id.startsWith('customer-') ? organization.id.slice('customer-'.length) : null;
      await audit(db, req.session.user.id, customerId, 'ORGANIZATION_DOMAIN', organization.id, 'DOMAIN_UPDATED', 'SUPER_ADMIN', { hostname, domainType });
      return ok(res, { domain: publicOrganizationDomain(await get(db, 'SELECT * FROM organization_domains WHERE organization_id=?', [organization.id])), cname_target: targetHost });
    } catch (error) {
      if (/UNIQUE|constraint/i.test(error.message || '')) return fail(res, 409, 'DOMAIN_ALREADY_IN_USE', 'Este subdomínio já está cadastrado em outra empresa.');
      return fail(res, 500, 'DOMAIN_SAVE_FAILED', 'Não foi possível salvar o subdomínio.');
    }
  });
  app.post('/api/admin/organizations/:orgId/domain/verify', requireRole('SUPER_ADMIN'), async (req, res) => {
    const organization = await getAdminDomainOrganization(req, res);
    if (!organization || res.headersSent) return;
    const current = await get(db, 'SELECT * FROM organization_domains WHERE organization_id=?', [organization.id]);
    if (!current) return fail(res, 409, 'DOMAIN_NOT_CONFIGURED', 'Cadastre um domínio antes de validar.');
    if (isPlatformManagedSubdomain(current.hostname)) {
      const checkedAt = nowIso();
      await run(db, `UPDATE organization_domains SET domain_type='SUBDOMAIN',status='VERIFIED',last_error=NULL,verified_at=COALESCE(verified_at,?),last_checked_at=?,updated_at=? WHERE organization_id=?`, [checkedAt, checkedAt, checkedAt, organization.id]);
      return ok(res, { domain: publicOrganizationDomain(await get(db, 'SELECT * FROM organization_domains WHERE organization_id=?', [organization.id])), cname_target: current.target_host });
    }
    const checkedAt = nowIso();
    const { status, lastError } = await verifyOrganizationDomain(current);
    await run(db, `UPDATE organization_domains SET status=?,last_error=?,verified_at=?,last_checked_at=?,updated_at=? WHERE organization_id=?`, [status, lastError, status === 'VERIFIED' ? (current.verified_at || checkedAt) : null, checkedAt, checkedAt, organization.id]);
    const customerId = organization.id.startsWith('customer-') ? organization.id.slice('customer-'.length) : null;
    await audit(db, req.session.user.id, customerId, 'ORGANIZATION_DOMAIN', organization.id, status === 'VERIFIED' ? 'DOMAIN_VERIFIED' : 'DOMAIN_VERIFICATION_FAILED', 'SUPER_ADMIN', { hostname: current.hostname, domainType: current.domain_type, status });
    return ok(res, { domain: publicOrganizationDomain(await get(db, 'SELECT * FROM organization_domains WHERE organization_id=?', [organization.id])), cname_target: current.target_host });
  });
  async function saveOrganizationBrandingAsset(req, res, kind, org) {
    if (!await requireOwnOrganizationBranding(req, res, org)) return;
    if (!req.file) return fail(res, 400, 'IMAGE_REQUIRED', 'Envie uma imagem PNG, JPEG ou WEBP.');
    let metadata;
    try { metadata = await sharp(req.file.buffer).metadata(); } catch (_) { return fail(res, 400, 'INVALID_IMAGE', 'Imagem inválida ou corrompida.'); }
    if (!['png', 'jpeg', 'webp'].includes(metadata.format) || !metadata.width || !metadata.height || metadata.width > 8192 || metadata.height > 8192 || metadata.width * metadata.height > 40000000) return fail(res, 400, 'INVALID_IMAGE', 'Formato ou dimensões de imagem inválidos.');
    const prefix = kind === 'login' ? 'login' : 'studio';
    const dir = path.join(organizationBrandingRoot(org.id), kind);
    const stamp = `${Date.now()}-${crypto.randomUUID()}`;
    const extension = metadata.format === 'jpeg' ? 'jpg' : metadata.format;
    const originalPath = path.join(dir, `${stamp}-original.${extension}`);
    try {
      fs.mkdirSync(dir, { recursive: true });
      await fs.promises.writeFile(originalPath, req.file.buffer);
      const analysis = await transparentCandidate(req.file.buffer);
      let processedPath = null;
      if (analysis.status === 'REMOVABLE' && analysis.buffer) { processedPath = path.join(dir, `${stamp}-transparent.png`); await fs.promises.writeFile(processedPath, analysis.buffer); }
      const current = await ensureOrganizationBranding(org);
      await run(db, `INSERT INTO organization_branding_settings
        (id,organization_id,${prefix}_logo_original_path,${prefix}_logo_processed_path,${prefix}_logo_active_variant,${prefix}_logo_transparency_status,${prefix}_logo_transparency_confidence,updated_at,updated_by_user_id)
        VALUES(?,?,?,?,?,?,?,?,?)
        ON CONFLICT(organization_id) DO UPDATE SET
          ${prefix}_logo_original_path=excluded.${prefix}_logo_original_path,
          ${prefix}_logo_processed_path=excluded.${prefix}_logo_processed_path,
          ${prefix}_logo_active_variant='ORIGINAL',
          ${prefix}_logo_transparency_status=excluded.${prefix}_logo_transparency_status,
          ${prefix}_logo_transparency_confidence=excluded.${prefix}_logo_transparency_confidence,
          updated_at=excluded.updated_at,
          updated_by_user_id=excluded.updated_by_user_id`,
      [current.id, org.id, originalPath, processedPath, 'ORIGINAL', analysis.status, analysis.confidence, nowIso(), req.session.user.id]);
      return ok(res, { branding: adminOrganizationBranding(await get(db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [org.id]), org.id) });
    } catch (_) {
      await fs.promises.rm(originalPath, { force: true }).catch(() => {});
      return fail(res, 500, 'BRANDING_ASSET_PROCESSING_FAILED', 'Não foi possível processar a imagem.');
    }
  }
  async function setOrganizationBrandingVariant(req, res, kind, variant, org) {
    if (!await requireOwnOrganizationBranding(req, res, org)) return;
    const prefix = kind === 'login' ? 'login' : 'studio';
    const branding = await ensureOrganizationBranding(org);
    if (variant === 'TRANSPARENT' && !organizationBrandingAssetPath(branding[`${prefix}_logo_processed_path`], org.id)) return fail(res, 409, 'BRANDING_PROCESSED_NOT_FOUND', 'Não existe uma versão processada para esta logo.');
    if (variant === 'ORIGINAL' && !organizationBrandingAssetPath(branding[`${prefix}_logo_original_path`], org.id)) return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Logo original não encontrada.');
    await run(db, `UPDATE organization_branding_settings SET ${prefix}_logo_active_variant=?,updated_at=?,updated_by_user_id=? WHERE organization_id=?`, [variant, nowIso(), req.session.user.id, org.id]);
    return ok(res, { branding: adminOrganizationBranding(await get(db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [org.id]), org.id) });
  }
  async function saveOrganizationLoginBackground(req, res, org) {
    if (!await requireOwnOrganizationBranding(req, res, org)) return;
    if (!req.file) return fail(res, 400, 'IMAGE_REQUIRED', 'Envie uma imagem PNG, JPEG ou WEBP.');
    let metadata;
    try { metadata = await sharp(req.file.buffer).metadata(); } catch (_) { return fail(res, 400, 'INVALID_IMAGE', 'Imagem inválida ou corrompida.'); }
    if (!['png', 'jpeg', 'webp'].includes(metadata.format) || !metadata.width || !metadata.height || metadata.width > 8192 || metadata.height > 8192 || metadata.width * metadata.height > 40000000) return fail(res, 400, 'INVALID_IMAGE', 'Formato ou dimensões de imagem inválidos.');
    const dir = path.join(organizationBrandingRoot(org.id), 'login-background');
    const stamp = `${Date.now()}-${crypto.randomUUID()}`;
    const extension = metadata.format === 'jpeg' ? 'jpg' : metadata.format;
    const originalPath = path.join(dir, `${stamp}-original.${extension}`);
    const processedPath = path.join(dir, `${stamp}-processed.webp`);
    try {
      fs.mkdirSync(dir, { recursive: true });
      await fs.promises.writeFile(originalPath, req.file.buffer);
      await sharp(req.file.buffer).rotate().resize({ width: 4096, height: 4096, fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toFile(processedPath);
      const current = await ensureOrganizationBranding(org);
      const requestedMode = String(req.body?.mode || '').toUpperCase();
      const mode = requestedMode === 'IMAGE_GRADIENT' ? 'IMAGE_GRADIENT' : 'IMAGE';
      await run(db, `UPDATE organization_branding_settings SET login_background_mode=?,login_background_image_original_path=?,login_background_image_path=?,updated_at=?,updated_by_user_id=? WHERE organization_id=?`, [mode, originalPath, processedPath, nowIso(), req.session.user.id, org.id]);
      return ok(res, { branding: adminOrganizationBranding(await get(db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [org.id]), org.id) });
    } catch (_) {
      await fs.promises.rm(originalPath, { force: true }).catch(() => {}); await fs.promises.rm(processedPath, { force: true }).catch(() => {});
      return fail(res, 500, 'BRANDING_BACKGROUND_PROCESSING_FAILED', 'Não foi possível processar o fundo da tela de login.');
    }
  }
  async function saveOrganizationLoginBackgroundConfig(req, res, org) {
    if (!await requireOwnOrganizationBranding(req, res, org)) return;
    const current = await ensureOrganizationBranding(org);
    const mode = String(req.body?.mode || current.login_background_mode || 'SOLID').toUpperCase();
    if (!['SOLID', 'IMAGE', 'IMAGE_GRADIENT'].includes(mode)) return fail(res, 400, 'INVALID_BACKGROUND_MODE', 'Modo de fundo inválido.');
    const direction = ['to right', 'to left', 'to bottom', 'to top', '45deg', '90deg', '135deg', '180deg'].includes(req.body?.direction) ? req.body.direction : (current.login_background_direction || 'to right');
    const overlayOpacity = Number(req.body?.overlay_opacity ?? current.login_background_overlay_opacity ?? 0.35);
    if (!Number.isFinite(overlayOpacity) || overlayOpacity < 0 || overlayOpacity > 1) return fail(res, 400, 'INVALID_BACKGROUND_OPACITY', 'A intensidade do degradê deve estar entre 0 e 1.');
    if (mode !== 'SOLID' && !organizationBrandingAssetPath(current.login_background_image_path, org.id)) return fail(res, 409, 'BACKGROUND_IMAGE_REQUIRED', 'Envie uma imagem antes de escolher este modo.');
    const color = safeStudioColor(req.body?.color, current.login_background_color || '#0A111E');
    const color2 = safeStudioColor(req.body?.color2, current.login_background_color2 || '#101114');
    const primary = safeStudioColor(req.body?.studio_primary_color, current.studio_primary_color || DEFAULT_STUDIO_PRIMARY);
    const loginCardMode = String(req.body?.login_card_mode || current.login_card_mode || 'TRANSPARENT').toUpperCase() === 'SOLID' ? 'SOLID' : 'TRANSPARENT';
    const loginCardColor = safeStudioColor(req.body?.login_card_color, current.login_card_color || '#E7EDF3');
    const logoColorValue = String(req.body?.logo_color_enabled || '').toLowerCase() === 'true' ? safeStudioColor(req.body?.logo_color, '#0B4A78') : null;
    const siteTitle = clean(req.body?.site_title, 80) || null;
    await run(db, `UPDATE organization_branding_settings SET login_background_mode=?,login_background_color=?,login_background_color2=?,login_background_direction=?,login_background_overlay_opacity=?,studio_primary_color=?,login_card_mode=?,login_card_color=?,logo_color=?,site_title=?,updated_at=?,updated_by_user_id=? WHERE organization_id=?`, [mode, color, color2, direction, overlayOpacity, primary, loginCardMode, loginCardColor, logoColorValue, siteTitle, nowIso(), req.session.user.id, org.id]);
    return ok(res, { branding: adminOrganizationBranding(await get(db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [org.id]), org.id) });
  }
  app.get('/api/studio/branding', requireTenantOrganizationAdmin, async (req, res) => {
    const resolved = await resolveOrganizationBranding(req.whiteLabelOrganization.id);
    const domain = await get(db, 'SELECT hostname FROM organization_domains WHERE organization_id=?', [req.whiteLabelOrganization.id]);
    return ok(res, { branding: { ...adminOrganizationBranding(resolved.branding, resolved.organization.id), site_title: brandingSiteTitle(domain?.hostname, req.whiteLabelOrganization.name, resolved.branding.site_title) }, inheritance: await organizationBrandingInheritanceInfo(req) });
  });
  async function switchableOrganizationForBranding(req, orgId) {
    const rootId = req.session.user?.organizationRootId || req.session.user?.organizationId;
    if (!rootId) return null;
    return await get(db, `WITH RECURSIVE tree(id,name,type,status,parent_organization_id) AS (
      SELECT id,name,type,status,parent_organization_id FROM organizations WHERE id=?
      UNION ALL
      SELECT child.id,child.name,child.type,child.status,child.parent_organization_id
      FROM organizations child JOIN tree parent ON child.parent_organization_id=parent.id
    ) SELECT id,name FROM tree WHERE id=? AND status='ACTIVE'`, [rootId, orgId]);
  }
  app.get('/api/org/branding/:orgId', requireOrganizationRole('ADMIN'), async (req, res) => {
    const organization = await switchableOrganizationForBranding(req, clean(req.params.orgId, 100));
    if (!organization) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada ou indisponível.');
    const resolved = await resolveOrganizationBranding(organization.id);
    const domain = await get(db, 'SELECT hostname FROM organization_domains WHERE organization_id=?', [organization.id]);
    const branding = adminOrganizationBranding(resolved.branding, organization.id);
    const assetUrl = kind => organizationBrandingActivePath(resolved.branding, kind, resolved.organization.id)
      ? `/api/org/branding/${encodeURIComponent(organization.id)}/assets/${kind}?v=${encodeURIComponent(resolved.branding.updated_at || '1')}`
      : null;
    branding.login_logo_url = assetUrl('login');
    branding.studio_logo_url = assetUrl('studio');
    branding.favicon_url = assetUrl('favicon');
    branding.login_background = { ...branding.login_background, image_url: assetUrl('login-background') };
    branding.site_title = brandingSiteTitle(domain?.hostname, organization.name, resolved.branding.site_title);
    return ok(res, { branding });
  });
  app.get('/api/org/branding/:orgId/assets/:kind', requireOrganizationRole('ADMIN'), async (req, res) => {
    const organization = await switchableOrganizationForBranding(req, clean(req.params.orgId, 100));
    if (!organization) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada ou indisponível.');
    const kind = clean(req.params.kind, 20);
    if (!['login', 'studio', 'login-background', 'favicon'].includes(kind)) return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    const resolved = await resolveOrganizationBranding(organization.id);
    const filePath = organizationBrandingActivePath(resolved.branding, kind, resolved.organization.id);
    if (!filePath) return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    try {
      const stat = await fs.promises.stat(filePath);
      if (!stat.isFile()) return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
      res.set('Cache-Control', 'private, max-age=300').set('Vary', 'Cookie');
      return await sendOrganizationBrandingAsset(res, filePath, resolved.branding, kind, requestedFaviconSize(req));
    } catch (_) { return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.'); }
  });
  app.get('/api/admin/organizations/:orgId/studio-branding', requireRole('SUPER_ADMIN'), async (req, res) => {
    const orgId = clean(req.params.orgId, 100);
    const organization = await get(db, 'SELECT id,name,status FROM organizations WHERE id=? AND status=\'ACTIVE\'', [orgId]);
    if (!organization) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada ou indisponível.');
    const resolved = await resolveOrganizationBranding(organization.id);
    const domain = await get(db, 'SELECT hostname FROM organization_domains WHERE organization_id=?', [organization.id]);
    const branding = adminOrganizationBranding(resolved.branding, resolved.organization.id);
    const assetUrl = kind => organizationBrandingActivePath(resolved.branding, kind, resolved.organization.id)
      ? `/api/admin/organizations/${encodeURIComponent(organization.id)}/studio-branding/assets/${kind}?v=${encodeURIComponent(resolved.branding.updated_at || '1')}`
      : null;
    branding.login_logo_url = assetUrl('login');
    branding.studio_logo_url = assetUrl('studio');
    branding.favicon_url = assetUrl('favicon');
    branding.login_background = { ...branding.login_background, image_url: assetUrl('login-background') };
    branding.site_title = brandingSiteTitle(domain?.hostname, organization.name, resolved.branding.site_title);
    return ok(res, { branding });
  });
  app.get('/api/admin/organizations/:orgId/studio-branding/assets/:kind', requireRole('SUPER_ADMIN'), async (req, res) => {
    const orgId = clean(req.params.orgId, 100);
    const kind = clean(req.params.kind, 20);
    if (!['login', 'studio', 'login-background', 'favicon'].includes(kind)) return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    const organization = await get(db, 'SELECT id FROM organizations WHERE id=? AND status=\'ACTIVE\'', [orgId]);
    if (!organization) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada ou indisponível.');
    const resolved = await resolveOrganizationBranding(organization.id);
    const filePath = organizationBrandingActivePath(resolved.branding, kind, resolved.organization.id);
    if (!filePath) return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    try { res.set('Cache-Control', 'private, no-cache, no-store, must-revalidate'); return await sendOrganizationBrandingAsset(res, filePath, resolved.branding, kind, requestedFaviconSize(req)); }
    catch (_) { return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.'); }
  });
  app.get('/api/studio/system-palette', requireTenantOrganizationAdmin, async (req, res) => {
    const row = await ensureOrganizationBranding(req.whiteLabelOrganization);
    return ok(res, { palette: studioSystemPalette(row.system_palette_json) });
  });
  app.put('/api/studio/system-palette', requireTenantOrganizationAdmin, async (req, res) => {
    const palette = requestedStudioSystemPalette(req.body?.palette);
    if (!palette) return fail(res, 400, 'INVALID_SYSTEM_PALETTE', 'Informe cores HEX válidas para os temas claro e escuro.');
    const row = await ensureOrganizationBranding(req.whiteLabelOrganization);
    await run(db, 'UPDATE organization_branding_settings SET system_palette_json=?,updated_at=?,updated_by_user_id=? WHERE organization_id=?', [JSON.stringify(palette), nowIso(), req.session.user.id, req.whiteLabelOrganization.id]);
    return ok(res, { palette: studioSystemPalette((await get(db, 'SELECT system_palette_json FROM organization_branding_settings WHERE organization_id=?', [req.whiteLabelOrganization.id]))?.system_palette_json) });
  });
  app.put('/api/studio/branding/login-texts', requireTenantOrganizationAdmin, async (req, res) => {
    const org = req.whiteLabelOrganization;
    if (!(await requireOwnOrganizationBranding(req, res, org))) return undefined;
    await ensureOrganizationBranding(org);
    return saveLoginTexts(req, res, 'organization_branding_settings', 'organization_id', org.id);
  });
  app.put('/api/studio/branding/inheritance', requireTenantOrganizationAdmin, async (req, res) => saveOrganizationBrandingInheritance(req, res));
  app.get('/api/studio/branding/assets/:kind', requireTenantOrganizationAdmin, async (req, res) => {
    const kind = clean(req.params.kind, 20);
    if (!['login', 'studio', 'login-background', 'favicon'].includes(kind)) return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    const branding = await resolveOrganizationBranding(req.whiteLabelOrganization.id);
    const resolved = organizationBrandingActivePath(branding.branding, kind, branding.organization.id);
    if (!resolved) return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    try { res.set('Cache-Control', 'private, no-cache'); return await sendOrganizationBrandingAsset(res, resolved, branding.branding, kind, requestedFaviconSize(req)); } catch (_) { return fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.'); }
  });
  for (const kind of ['login', 'studio']) {
    app.post(`/api/studio/branding/${kind}`, requireTenantOrganizationAdmin, (req, res, next) => studioBrandingUpload.single('file')(req, res, error => error ? fail(res, 400, 'INVALID_UPLOAD', 'Upload inválido ou acima do limite.') : next()), async (req, res) => saveOrganizationBrandingAsset(req, res, kind, req.whiteLabelOrganization));
    app.post(`/api/studio/branding/${kind}/save`, requireTenantOrganizationAdmin, async (req, res) => setOrganizationBrandingVariant(req, res, kind, req.body?.variant === 'TRANSPARENT' ? 'TRANSPARENT' : 'ORIGINAL', req.whiteLabelOrganization));
    app.post(`/api/studio/branding/${kind}/use-original`, requireTenantOrganizationAdmin, async (req, res) => setOrganizationBrandingVariant(req, res, kind, 'ORIGINAL', req.whiteLabelOrganization));
    app.post(`/api/studio/branding/${kind}/remove-background`, requireTenantOrganizationAdmin, async (req, res) => setOrganizationBrandingVariant(req, res, kind, 'TRANSPARENT', req.whiteLabelOrganization));
    app.post(`/api/studio/branding/${kind}/restore-default`, requireTenantOrganizationAdmin, async (req, res) => {
      if (!await requireOwnOrganizationBranding(req, res, req.whiteLabelOrganization)) return;
      const prefix = kind === 'login' ? 'login' : 'studio';
      await ensureOrganizationBranding(req.whiteLabelOrganization);
      await run(db, `UPDATE organization_branding_settings SET ${prefix}_logo_original_path=NULL,${prefix}_logo_processed_path=NULL,${prefix}_logo_active_variant='DEFAULT',${prefix}_logo_transparency_status='UNKNOWN',${prefix}_logo_transparency_confidence=NULL,updated_at=?,updated_by_user_id=? WHERE organization_id=?`, [nowIso(), req.session.user.id, req.whiteLabelOrganization.id]);
      return ok(res, { branding: adminOrganizationBranding(await get(db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [req.whiteLabelOrganization.id]), req.whiteLabelOrganization.id) });
    });
  }
  app.post('/api/studio/branding/favicon', requireTenantOrganizationAdmin, (req, res, next) => studioBrandingUpload.single('file')(req, res, error => error ? fail(res, 400, 'INVALID_UPLOAD', 'Upload inválido ou acima do limite.') : next()), async (req, res) => {
    const org = req.whiteLabelOrganization;
    if (!await requireOwnOrganizationBranding(req, res, org)) return;
    if (!req.file) return fail(res, 400, 'IMAGE_REQUIRED', 'Selecione uma imagem PNG, JPEG ou WEBP para o favicon.');
    let metadata;
    try { metadata = await sharp(req.file.buffer).metadata(); } catch (_) { return fail(res, 400, 'INVALID_IMAGE', 'Imagem inválida ou corrompida.'); }
    if (!['png', 'jpeg', 'webp'].includes(metadata.format) || !metadata.width || !metadata.height || metadata.width > 8192 || metadata.height > 8192 || metadata.width * metadata.height > 40000000) return fail(res, 400, 'INVALID_IMAGE', 'Formato ou dimensões de imagem inválidos.');
    const dir = path.join(organizationBrandingRoot(org.id), 'favicon');
    const faviconPath = path.join(dir, `${Date.now()}-${crypto.randomUUID()}.png`);
    try {
      fs.mkdirSync(dir, { recursive: true });
      await sharp(req.file.buffer).rotate().resize(1024, 1024, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9, adaptiveFiltering: true }).toFile(faviconPath);
      await ensureOrganizationBranding(org);
      await run(db, 'UPDATE organization_branding_settings SET favicon_path=?,updated_at=?,updated_by_user_id=? WHERE organization_id=?', [faviconPath, nowIso(), req.session.user.id, org.id]);
      return ok(res, { branding: adminOrganizationBranding(await get(db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [org.id]), org.id) });
    } catch (_) {
      await fs.promises.rm(faviconPath, { force: true }).catch(() => {});
      return fail(res, 500, 'FAVICON_PROCESSING_FAILED', 'Não foi possível preparar o favicon.');
    }
  });
  app.post('/api/studio/branding/login-background', requireTenantOrganizationAdmin, (req, res, next) => studioBrandingBackgroundUpload.single('file')(req, res, error => error ? fail(res, 400, 'INVALID_UPLOAD', 'Upload inválido ou acima do limite.') : next()), async (req, res) => saveOrganizationLoginBackground(req, res, req.whiteLabelOrganization));
  app.put('/api/studio/branding/login-background', requireTenantOrganizationAdmin, async (req, res) => saveOrganizationLoginBackgroundConfig(req, res, req.whiteLabelOrganization));
  app.delete('/api/studio/branding/login-background', requireTenantOrganizationAdmin, async (req, res) => {
    const org = req.whiteLabelOrganization;
    if (!await requireOwnOrganizationBranding(req, res, org)) return;
    const current = await ensureOrganizationBranding(org);
    await run(db, 'UPDATE organization_branding_settings SET login_background_mode=?,login_background_image_original_path=NULL,login_background_image_path=NULL,updated_at=?,updated_by_user_id=? WHERE organization_id=?', ['SOLID', nowIso(), req.session.user.id, org.id]);
    for (const stored of [current?.login_background_image_original_path, current?.login_background_image_path]) {
      const safePath = organizationBrandingAssetPath(stored, org.id);
      if (safePath) await fs.promises.rm(safePath, { force: true }).catch(() => {});
    }
    return ok(res, { branding: adminOrganizationBranding(await get(db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [org.id]), org.id) });
  });
  async function composeDerivedIcon(source, backgroundColor) {
    const fill = backgroundColor || '#101114';
    const logo = await sharp(source).resize(360, 360, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    return sharp({ create: { width: 512, height: 512, channels: 4, background: backgroundColor || '#101114' } })
      .composite([{ input: logo, gravity: 'center' }])
      .flatten({ background: fill })
      .png().toBuffer();
  }
  async function writeDerivedFromLogo(base, dir, current, stamp) { const paths={}; if(current.icon_kind!=='CUSTOM'){paths.icon=path.join(dir,`${stamp}-icon.png`);await fs.promises.writeFile(paths.icon,await composeDerivedIcon(base,current.background_color));} if(current.tv_banner_kind!=='CUSTOM'){paths.banner=path.join(dir,`${stamp}-banner.png`);await sharp({create:{width:320,height:180,channels:4,background:current.background_color||'#101114'}}).composite([{input:await sharp(base).resize(260,140,{fit:'contain'}).png().toBuffer(),gravity:'center'}]).png().toFile(paths.banner);} if(current.splash_kind!=='CUSTOM'){paths.splash=path.join(dir,`${stamp}-splash.png`);await sharp({create:{width:1080,height:1920,channels:4,background:current.background_color||'#101114'}}).composite([{input:await sharp(base).resize(700,700,{fit:'contain'}).png().toBuffer(),gravity:'center'}]).png().toFile(paths.splash);} return paths; }
  async function regenerateColorDependentDerived(profile, organizationId, backgroundColor) {
    const base = whiteLabelAssetPath(profile?.logo_path, organizationId);
    if (!base || !fs.existsSync(base)) return {};
    const dir = path.dirname(base), stamp = `${Date.now()}-${crypto.randomUUID()}`, updates = {};
    if (profile.tv_banner_kind !== 'CUSTOM') {
      const output = path.join(dir, `${stamp}-banner.png`);
      await sharp({ create: { width: 320, height: 180, channels: 4, background: backgroundColor || '#101114' } })
        .composite([{ input: await sharp(base).resize(260, 140, { fit: 'contain' }).png().toBuffer(), gravity: 'center' }])
        .png().toFile(output);
      updates.tv_banner_path = output;
    }
    if (profile.icon_kind !== 'CUSTOM') {
      const output = path.join(dir, `${stamp}-icon.png`);
      await fs.promises.writeFile(output, await composeDerivedIcon(base, backgroundColor));
      updates.icon_path = output;
    }
    if (profile.splash_kind !== 'CUSTOM') {
      const output = path.join(dir, `${stamp}-splash.png`);
      await sharp({ create: { width: 1080, height: 1920, channels: 4, background: backgroundColor || '#101114' } })
        .composite([{ input: await sharp(base).resize(700, 700, { fit: 'contain' }).png().toBuffer(), gravity: 'center' }])
        .png().toFile(output);
      updates.splash_path = output;
    }
    return updates;
  }
  const platformCompanyAccessCatalog = {
    entitlements: new Set(['image','video','instagram','youtube','google_drive','tiktok','rss','reports']),
    permissions: new Set(['content.view','content.create','content.edit','content.delete','youtube.view','youtube.create','youtube.edit','youtube.delete','instagram.view','instagram.create','instagram.edit','instagram.delete','drive.view','drive.create','drive.edit','drive.delete','reports.view','reports.export','users.view','users.create','users.edit','users.delete','licenses.view','players.view','terminals.view','playlists.view','playlists.manage'])
  };
  async function platformCustomerOrganization(orgId) {
    return get(db, `SELECT o.id, o.name, c.id AS customer_id
      FROM organizations o JOIN customers c ON o.id = 'customer-' || c.id
      WHERE o.id = ? AND o.type = 'CUSTOMER' AND o.parent_organization_id IS NULL`, [clean(orgId, 100)]);
  }
  app.post('/api/admin/organizations/:orgId/users', requireRole('SUPER_ADMIN'), async (req, res) => {
    const organization = await platformCustomerOrganization(req.params.orgId);
    if (!organization) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const name = clean(req.body?.name, 120);
    const userEmail = email(req.body?.email);
    const invited = !req.body?.password;
    const password = invited ? crypto.randomBytes(32).toString('base64url') : String(req.body.password);
    const role = clean(req.body?.role, 20).toUpperCase();
    if (!name || !userEmail || password.length < 8) return fail(res, 400, 'INVALID_USER', 'Informe nome, e-mail e senha com ao menos 8 caracteres.');
    if (!['ADMIN', 'EDITOR'].includes(role)) return fail(res, 400, 'INVALID_ROLE', 'Selecione um perfil de acesso válido.');
    if (await get(db, 'SELECT id FROM users WHERE email=?', [userEmail])) return fail(res, 409, 'EMAIL_IN_USE', 'Este e-mail já pertence a uma conta do TecPlay.');
    const userId = id();
    const stamp = nowIso();
    try {
      await withTransaction(db, async () => {
        await run(db, `INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at)
          VALUES(?,?,?,?,?,?, 'TENANT_ADMIN','ACTIVE',?,?)`,
        [userId, organization.customer_id, organization.id, name, userEmail, await bcrypt.hash(password, 10), stamp, stamp]);
        await run(db, 'INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)', [userId, organization.id, role, stamp]);
        await audit(db, req.session.user.id, organization.customer_id, 'MEMBERSHIP', userId, 'MEMBERSHIP_CREATED', null, { organizationId: organization.id, role });
      });
      return ok(res, { user: { id: userId, name, email: userEmail, status: 'ACTIVE', role, organization_id: organization.id }, ...(invited ? { accessPath: await accessLinks.issue(userId) } : {}) });
    } catch (_) {
      return fail(res, 500, 'USER_CREATE_FAILED', 'Não foi possível criar o acesso para esta empresa.');
    }
  });
  app.patch('/api/admin/organizations/:orgId/users/:userId', requireRole('SUPER_ADMIN'), async (req, res) => {
    const organization = await platformCustomerOrganization(req.params.orgId);
    if (!organization) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const userId = clean(req.params.userId, 100);
    const member = await get(db, `SELECT m.role AS membership_role, u.id, u.name, u.email, u.status, u.customer_id, u.role AS account_role
      FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.user_id=? AND m.organization_id=?`, [userId, organization.id]);
    if (!member || member.account_role !== 'TENANT_ADMIN') return fail(res, 404, 'USER_NOT_FOUND', 'Acesso não encontrado nesta empresa.');
    if (member.customer_id && member.customer_id !== organization.customer_id) return fail(res, 403, 'USER_SCOPE_FORBIDDEN', 'A conta pertence a outra empresa.');
    if (req.body?.status !== undefined) return fail(res, 400, 'GLOBAL_ACCOUNT_STATUS', 'O status ativa ou suspende a conta em todas as empresas; altere-o na gestão global de usuários.');
    if (req.body?.role !== undefined && !['ADMIN', 'EDITOR'].includes(req.body.role)) return fail(res, 400, 'INVALID_ROLE', 'Perfil de acesso inválido.');
    const name = req.body?.name !== undefined ? clean(req.body.name, 120) : undefined;
    const userEmail = req.body?.email !== undefined ? email(req.body.email) : undefined;
    const password = req.body?.password !== undefined ? String(req.body.password || '') : undefined;
    if (name !== undefined && !name) return fail(res, 400, 'INVALID_USER', 'Informe o nome do usuário.');
    if (userEmail !== undefined && !userEmail) return fail(res, 400, 'INVALID_USER', 'Informe um e-mail válido.');
    if (password !== undefined && password !== '' && password.length < 8) return fail(res, 400, 'INVALID_PASSWORD', 'A senha precisa ter ao menos 8 caracteres.');
    if (userEmail !== undefined) {
      const duplicate = await get(db, 'SELECT id FROM users WHERE email=? AND id<>?', [userEmail, userId]);
      if (duplicate) return fail(res, 409, 'EMAIL_IN_USE', 'Este e-mail já pertence a outra conta.');
    }
    const roleChanged = req.body?.role !== undefined && req.body.role !== member.membership_role;
    const accountFieldsChanged = [name !== undefined, userEmail !== undefined, Boolean(password)].some(Boolean);
    try {
      await withTransaction(db, async () => {
        if (roleChanged) await run(db, 'UPDATE memberships SET role=? WHERE user_id=? AND organization_id=?', [req.body.role, userId, organization.id]);
        const updates = [];
        const params = [];
        if (name !== undefined) { updates.push('name=?'); params.push(name); }
        if (userEmail !== undefined) { updates.push('email=?'); params.push(userEmail); }
        if (password) { updates.push('password_hash=?'); params.push(await bcrypt.hash(password, 10)); }
        if (!member.customer_id) { updates.push('customer_id=?'); params.push(organization.customer_id); }
        if (updates.length) { updates.push('updated_at=?'); params.push(nowIso(), userId); await run(db, `UPDATE users SET ${updates.join(',')} WHERE id=?`, params); }
        if (roleChanged || accountFieldsChanged) {
          await audit(db, req.session.user.id, organization.customer_id, 'MEMBERSHIP', userId, 'MEMBERSHIP_UPDATED', null,
            { organizationId: organization.id, previousRole: member.membership_role, role: req.body?.role ?? member.membership_role, accountFieldsChanged });
        }
      });
      return ok(res, { user: { id: userId, name: name ?? member.name, email: userEmail ?? member.email, status: member.status, role: req.body?.role ?? member.membership_role, organization_id: organization.id } });
    } catch (_) {
      return fail(res, 500, 'USER_UPDATE_FAILED', 'Não foi possível atualizar o acesso desta empresa.');
    }
  });
  app.put('/api/admin/organizations/:orgId/access', requireRole('SUPER_ADMIN'), async (req, res) => {
    const organization = await platformCustomerOrganization(req.params.orgId);
    if (!organization) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const kind = clean(req.body?.kind, 20);
    const table = kind === 'entitlements' ? 'organization_entitlements' : kind === 'permissions' ? 'organization_permissions' : '';
    const field = kind === 'entitlements' ? 'feature' : 'permission';
    const allowed = platformCompanyAccessCatalog[kind];
    const settings = req.body?.settings;
    if (!table || !Array.isArray(settings) || settings.length < 1 || settings.length > allowed.size) {
      return fail(res, 400, 'INVALID_ACCESS_SETTINGS', 'Informe configurações de acesso válidas.');
    }
    const normalized = [];
    const seen = new Set();
    for (const setting of settings) {
      const key = clean(setting?.key, 100);
      if (!allowed.has(key) || seen.has(key) || typeof setting.enabled !== 'boolean') {
        return fail(res, 400, 'INVALID_ACCESS_SETTING', 'Uma ou mais configurações de acesso são inválidas.');
      }
      seen.add(key);
      normalized.push({ key, enabled: setting.enabled });
    }
    try {
      await withTransaction(db, async () => {
        for (const setting of normalized) {
          const previous = await get(db, `SELECT enabled FROM ${table} WHERE organization_id = ? AND ${field} = ?`, [organization.id, setting.key]);
          const previousEnabled = Number(previous?.enabled) === 1;
          if (previousEnabled === setting.enabled) continue;
          await run(db, `INSERT INTO ${table}(organization_id, ${field}, enabled) VALUES(?,?,?)
            ON CONFLICT(organization_id, ${field}) DO UPDATE SET enabled = excluded.enabled`,
          [organization.id, setting.key, setting.enabled ? 1 : 0]);
          await audit(db, req.session.user.id, organization.customer_id, 'ORGANIZATION', organization.id,
            kind === 'entitlements' ? 'ORGANIZATION_ENTITLEMENT_CHANGED' : 'ORGANIZATION_PERMISSION_CHANGED', null,
            { organizationId: organization.id, [field]: setting.key, previousEnabled, enabled: setting.enabled });
        }
      });
      return ok(res, { settings: normalized });
    } catch (_) {
      return fail(res, 500, 'ACCESS_SETTINGS_SAVE_FAILED', 'Não foi possível salvar as configurações da empresa.');
    }
  });
  app.get('/api/admin/organizations/:orgId/white-label', requireRole('SUPER_ADMIN'), async (req,res)=>{ const org=await whiteLabelOrganization(req,res); if(!org||res.headersSent)return; return ok(res,{organization:org,profile:await ensureWhiteLabelProfile(org)}); });
  app.put('/api/admin/organizations/:orgId/white-label', requireRole('SUPER_ADMIN'), async (req,res)=>{ const org=await whiteLabelOrganization(req,res); if(!org||res.headersSent)return; const body=req.body||{}, current=await ensureWhiteLabelProfile(org); const profile={displayName:clean(body.display_name||body.displayName||current.display_name||org.name,120),slug:slugify(body.slug||current.slug||org.name),applicationId:clean(body.application_id||body.applicationId||current.application_id,160),primaryColor:clean(body.primary_color||current.primary_color||'#E31B23',20),backgroundColor:clean(body.background_color||current.background_color||'#101114',20),versionName:clean(body.version_name||current.version_name||'1.0.0',30),versionCode:Number(body.version_code||current.version_code||1)}; if(!validApplicationId(profile.applicationId))return fail(res,400,'INVALID_APPLICATION_ID','Application ID inválido.'); if(current.application_id_locked_at&&current.application_id!==profile.applicationId)return fail(res,409,'APPLICATION_ID_LOCKED','Application ID já está bloqueado.'); if(!Number.isInteger(profile.versionCode)||profile.versionCode<1)return fail(res,400,'INVALID_VERSION_CODE','Version code inválido.'); const duplicate=await get(db,'SELECT organization_id FROM white_label_profiles WHERE application_id=? AND organization_id<>?',[profile.applicationId,org.id]); if(duplicate)return fail(res,409,'APPLICATION_ID_TAKEN','Application ID já está em uso por outra empresa.'); try{const stamp=nowIso(),colorsChanged=current.primary_color!==profile.primaryColor||current.background_color!==profile.backgroundColor; await run(db,`UPDATE white_label_profiles SET display_name=?,slug=?,application_id=?,primary_color=?,background_color=?,version_name=?,version_code=?,updated_at=? WHERE organization_id=?`,[profile.displayName,profile.slug,profile.applicationId,profile.primaryColor,profile.backgroundColor,profile.versionName,profile.versionCode,stamp,org.id]); let saved=await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id]); if(colorsChanged){const derived=await regenerateColorDependentDerived(saved,org.id,profile.backgroundColor); const updates=[]; const params=[]; if(derived.icon_path){updates.push('icon_path=?');params.push(derived.icon_path);} if(derived.tv_banner_path){updates.push('tv_banner_path=?');params.push(derived.tv_banner_path);} if(derived.splash_path){updates.push('splash_path=?');params.push(derived.splash_path);} if(updates.length){updates.push('updated_at=?');params.push(nowIso(),org.id);await run(db,`UPDATE white_label_profiles SET ${updates.join(',')} WHERE organization_id=?`,params);saved=await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id]);}} await audit(db,req.session.user.id,req.session.user.customerId,'WHITE_LABEL',org.id,'WHITE_LABEL_UPDATED',null,{organizationId:org.id,colorsChanged}); return ok(res,{profile:saved});}catch(e){return fail(res,409,'WHITE_LABEL_SAVE_FAILED','Não foi possível salvar o perfil White Label.');}});
  app.post('/api/admin/organizations/:orgId/white-label/restore-default', requireRole('SUPER_ADMIN'), async (req,res)=>{ const org=await whiteLabelOrganization(req,res); if(!org||res.headersSent)return; const current=await ensureWhiteLabelProfile(org); if(current.application_id_locked_at)return fail(res,409,'APPLICATION_ID_LOCKED','Application ID já está bloqueado.'); const stamp=nowIso(); await run(db,`UPDATE white_label_profiles SET display_name=?,slug=?,primary_color=?,background_color=?,version_name=?,version_code=?,logo_path=NULL,icon_path=NULL,tv_banner_path=NULL,splash_path=NULL,logo_kind='DEFAULT',icon_kind='DEFAULT',tv_banner_kind='DEFAULT',splash_kind='DEFAULT',updated_at=? WHERE organization_id=?`,['TecPlay','tec-play','#E31B23','#101114','1.0.0',1,stamp,org.id]); await audit(db,req.session.user.id,req.session.user.customerId,'WHITE_LABEL',org.id,'WHITE_LABEL_RESTORED_DEFAULT',null,{organizationId:org.id}); return ok(res,{profile:await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id])}); });
  app.get('/api/admin/organizations/:orgId/android-builds', requireRole('SUPER_ADMIN'), async (req,res)=>{ const org=await whiteLabelOrganization(req,res); if(!org||res.headersSent)return; const profile=await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id]); const builds=await all(db,'SELECT * FROM android_build_jobs WHERE organization_id=? ORDER BY created_at DESC',[org.id]); return ok(res,{builds:builds.map(job=>({...job,is_current:buildMatchesProfile(job,org,profile),error_summary:publicBuildErrorSummary(job.error_summary)}))}); });
  const uploadAsset = multer({ defParamCharset: 'utf8',  storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (req,file,cb) => cb(null, ['image/png','image/jpeg','image/webp'].includes(file.mimetype)) });
  app.get('/api/admin/organizations/:orgId/white-label/assets/:kind', requireRole('SUPER_ADMIN'), async (req,res)=>{ const org=await whiteLabelOrganization(req,res); if(!org||res.headersSent)return; const column={logo:'logo_path',icon:'icon_path',banner:'tv_banner_path',splash:'splash_path','logo-transparent':'logo_transparent_path'}[req.params.kind]; if(!column)return fail(res,400,'INVALID_ASSET','Asset inválido.'); const profile=await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id]); const resolved=whiteLabelAssetPath(profile?.[column],org.id); if(!resolved)return fail(res,404,'ASSET_NOT_FOUND','Prévia não encontrada.'); try{const stat=await fs.promises.stat(resolved); if(!stat.isFile())return fail(res,404,'ASSET_NOT_FOUND','Prévia não encontrada.'); res.set('Cache-Control','private, no-cache, no-store, must-revalidate'); res.type('png'); return res.send(await fs.promises.readFile(resolved));}catch(e){return fail(res,404,'ASSET_NOT_FOUND','Prévia não encontrada.');} });
  app.post('/api/admin/organizations/:orgId/white-label/logo/analyze-background', requireRole('SUPER_ADMIN'), async (req,res)=>{ const org=await whiteLabelOrganization(req,res); if(!org||res.headersSent)return; const profile=await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id]); const currentLogo=whiteLabelAssetPath(profile?.logo_path,org.id); const previousTransparent=profile?.logo_source==='TRANSPARENT'&&profile.logo_path===profile.logo_transparent_path; const original=whiteLabelAssetPath(previousTransparent?profile.logo_original_path:profile?.logo_path,org.id); if(!original||!currentLogo)return fail(res,404,'LOGO_NOT_FOUND','Logo não encontrada.'); const result=await transparentCandidate(await fs.promises.readFile(original), { preserveDarkForeground: true }); const dir=path.dirname(original); if(result.status==='REMOVABLE'&&result.buffer){const candidate=path.join(dir,`${Date.now()}-${crypto.randomUUID()}-logo-transparent.png`);await fs.promises.writeFile(candidate,result.buffer);await run(db,'UPDATE white_label_profiles SET logo_original_path=?,logo_transparent_path=?,logo_source=\'ORIGINAL\',logo_transparency_status=?,logo_transparency_confidence=?,updated_at=? WHERE organization_id=?',[original,candidate,result.status,result.confidence,nowIso(),org.id]);}else await run(db,'UPDATE white_label_profiles SET logo_original_path=?,logo_transparent_path=NULL,logo_source=\'ORIGINAL\',logo_transparency_status=?,logo_transparency_confidence=?,updated_at=? WHERE organization_id=?',[original,result.status,result.confidence,nowIso(),org.id]); return ok(res,{available:result.status==='REMOVABLE',nativeAlpha:result.status==='NATIVE',status:result.status,confidence:result.confidence,profile:await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id])}); });
  async function applyLogoSource(req,res,source){ const org=await whiteLabelOrganization(req,res); if(!org||res.headersSent)return; const profile=await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id]); const base=source==='TRANSPARENT'?whiteLabelAssetPath(profile?.logo_transparent_path,org.id):whiteLabelAssetPath(profile?.logo_original_path||profile?.logo_path,org.id); if(!base)return fail(res,404,'LOGO_SOURCE_NOT_FOUND','Fonte da logo não encontrada.'); const dir=path.dirname(base),paths=await writeDerivedFromLogo(base,dir,profile,`${Date.now()}-${crypto.randomUUID()}`); const updates=['logo_path=?','logo_source=?','logo_original_path=COALESCE(logo_original_path,?)']; const params=[base,source,profile.logo_original_path||profile.logo_path]; if(paths.icon){updates.push('icon_path=?','icon_kind=CASE WHEN icon_kind=\'CUSTOM\' THEN icon_kind ELSE \'DERIVED\' END');params.push(paths.icon);} if(paths.banner){updates.push('tv_banner_path=?','tv_banner_kind=CASE WHEN tv_banner_kind=\'CUSTOM\' THEN tv_banner_kind ELSE \'DERIVED\' END');params.push(paths.banner);} if(paths.splash){updates.push('splash_path=?','splash_kind=CASE WHEN splash_kind=\'CUSTOM\' THEN splash_kind ELSE \'DERIVED\' END');params.push(paths.splash);} updates.push('updated_at=?');params.push(nowIso(),org.id); await run(db,`UPDATE white_label_profiles SET ${updates.join(',')} WHERE organization_id=?`,params); await audit(db,req.session.user.id,req.session.user.customerId,'WHITE_LABEL',org.id,source==='TRANSPARENT'?'WHITE_LABEL_LOGO_BACKGROUND_REMOVED':'WHITE_LABEL_LOGO_ORIGINAL_RESTORED',null,{organizationId:org.id}); return ok(res,{profile:await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id])}); }
  app.post('/api/admin/organizations/:orgId/white-label/logo/apply-transparent', requireRole('SUPER_ADMIN'), async (req,res)=>applyLogoSource(req,res,'TRANSPARENT'));
  app.post('/api/admin/organizations/:orgId/white-label/logo/use-original', requireRole('SUPER_ADMIN'), async (req,res)=>applyLogoSource(req,res,'ORIGINAL'));
  async function saveWhiteLabelAsset(req,res,kind){ const org=await whiteLabelOrganization(req,res); if(!org||res.headersSent)return; if(!req.file)return fail(res,400,'IMAGE_REQUIRED','Envie uma imagem PNG, JPEG ou WEBP.'); let metadata; try{metadata=await sharp(req.file.buffer).metadata();}catch(e){return fail(res,400,'INVALID_IMAGE','Imagem inválida ou corrompida.');} if(!['png','jpeg','webp'].includes(metadata.format)||!metadata.width||!metadata.height||metadata.width>4096||metadata.height>4096)return fail(res,400,'INVALID_IMAGE','Formato ou dimensões de imagem inválidos.'); const dir=path.resolve(process.env.WHITE_LABEL_DATA_DIR||path.join(__dirname,'..','data','white-label'),org.id,'assets'); fs.mkdirSync(dir,{recursive:true}); const stamp=`${Date.now()}-${crypto.randomUUID()}`; const current=await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id]); const stampIso=nowIso(); try{let output, col, kcol; if(kind==='logo'){output=path.join(dir,`${stamp}-logo.png`);await sharp(req.file.buffer).png().toFile(output);const ip=path.join(dir,`${stamp}-icon.png`),bp=path.join(dir,`${stamp}-banner.png`),sp=path.join(dir,`${stamp}-splash.png`);if(!current||current.icon_kind!=='CUSTOM')await fs.promises.writeFile(ip,await composeDerivedIcon(req.file.buffer,current?.background_color));if(!current||current.tv_banner_kind!=='CUSTOM')await sharp({create:{width:320,height:180,channels:4,background:current?.background_color||'#101114'}}).composite([{input:await sharp(req.file.buffer).resize(260,140,{fit:'contain'}).png().toBuffer(),gravity:'center'}]).png().toFile(bp);if(!current||current.splash_kind!=='CUSTOM')await sharp({create:{width:1080,height:1920,channels:4,background:current?.background_color||'#101114'}}).composite([{input:await sharp(req.file.buffer).resize(700,700,{fit:'contain'}).png().toBuffer(),gravity:'center'}]).png().toFile(sp);await run(db,`INSERT INTO white_label_profiles(id,organization_id,display_name,slug,application_id,primary_color,background_color,version_name,version_code,logo_path,icon_path,tv_banner_path,splash_path,logo_kind,icon_kind,tv_banner_kind,splash_kind,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(organization_id) DO UPDATE SET logo_path=excluded.logo_path,icon_path=excluded.icon_path,tv_banner_path=excluded.tv_banner_path,splash_path=excluded.splash_path,logo_kind='CUSTOM',icon_kind=excluded.icon_kind,tv_banner_kind=excluded.tv_banner_kind,splash_kind=excluded.splash_kind,updated_at=excluded.updated_at`,[current?.id||id(),org.id,current?.display_name||org.name,current?.slug||slugify(org.name),current?.application_id||'br.com.tecplay.player',current?.primary_color||'#E31B23',current?.background_color||'#101114',current?.version_name||'1.0.0',current?.version_code||1,output,current?.icon_kind==='CUSTOM'?current.icon_path:ip,current?.tv_banner_kind==='CUSTOM'?current.tv_banner_path:bp,current?.splash_kind==='CUSTOM'?current.splash_path:sp,'CUSTOM',current?.icon_kind==='CUSTOM'?'CUSTOM':'DERIVED',current?.tv_banner_kind==='CUSTOM'?'CUSTOM':'DERIVED',current?.splash_kind==='CUSTOM'?'CUSTOM':'DERIVED',current?.created_at||stampIso,stampIso]);}else{col=kind==='icon'?'icon_path':kind==='banner'?'tv_banner_path':'splash_path';kcol=kind==='icon'?'icon_kind':kind==='banner'?'tv_banner_kind':'splash_kind';output=path.join(dir,`${stamp}-${kind}.png`);if(kind==='icon')await fs.promises.writeFile(output,await composeDerivedIcon(req.file.buffer,current?.background_color));else{let image=sharp(req.file.buffer);if(kind==='banner')image=image.resize(320,180,{fit:'contain',background:current?.background_color||'#101114'});else image=image.resize(1080,1920,{fit:'contain',background:current?.background_color||'#101114'});await image.png().toFile(output);}await run(db,`INSERT INTO white_label_profiles(id,organization_id,display_name,slug,application_id,primary_color,background_color,version_name,version_code,${col},${kcol},created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(organization_id) DO UPDATE SET ${col}=excluded.${col},${kcol}='CUSTOM',updated_at=excluded.updated_at`,[current?.id||id(),org.id,current?.display_name||org.name,current?.slug||slugify(org.name),current?.application_id||'br.com.tecplay.player',current?.primary_color||'#E31B23',current?.background_color||'#101114',current?.version_name||'1.0.0',current?.version_code||1,output,'CUSTOM',current?.created_at||stampIso,stampIso]);}await audit(db,req.session.user.id,req.session.user.customerId,'WHITE_LABEL',org.id,'WHITE_LABEL_ASSET_UPLOADED',null,{organizationId:org.id,asset:kind});return ok(res,{profile:await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id])});}catch(e){return fail(res,500,'ASSET_PROCESSING_FAILED','Não foi possível processar a imagem.');} }
  for (const kind of ['logo','icon','banner','splash']) app.post(`/api/admin/organizations/:orgId/white-label/assets/${kind}`, requireRole('SUPER_ADMIN'), (req,res,next)=>uploadAsset.single('file')(req,res,(err)=>err?fail(res,400,'INVALID_UPLOAD','Upload inválido ou acima do limite.'):next()), async(req,res)=>saveWhiteLabelAsset(req,res,kind));
  for (const kind of ['icon','banner','splash']) app.post(`/api/admin/organizations/:orgId/white-label/assets/${kind}/derived`, requireRole('SUPER_ADMIN'), async(req,res)=>{const org=await whiteLabelOrganization(req,res);if(!org||res.headersSent)return;const p=await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id]);if(!p?.logo_path||!fs.existsSync(p.logo_path))return fail(res,409,'LOGO_REQUIRED','Faça upload da logo primeiro.');const dir=path.dirname(p.logo_path),out=path.join(dir,`${Date.now()}-${kind}-derived.png`);try{if(kind==='icon')await fs.promises.writeFile(out,await composeDerivedIcon(p.logo_path,p.background_color));else{let image=sharp(p.logo_path);if(kind==='banner')image=image.resize(320,180,{fit:'contain',background:p.background_color||'#101114'});else image=image.resize(1080,1920,{fit:'contain',background:p.background_color||'#101114'});await image.png().toFile(out);}const col=kind==='icon'?'icon':kind==='banner'?'tv_banner':'splash';const kindCol=kind==='icon'?'icon_kind':kind==='banner'?'tv_banner_kind':'splash_kind';await run(db,`UPDATE white_label_profiles SET ${col}_path=?,${kindCol}='DERIVED',updated_at=? WHERE organization_id=?`,[out,nowIso(),org.id]);await audit(db,req.session.user.id,req.session.user.customerId,'WHITE_LABEL',org.id,'WHITE_LABEL_ASSET_DERIVED',null,{organizationId:org.id,asset:kind});return ok(res,{profile:await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id])});}catch(e){return fail(res,400,'DERIVATION_FAILED','Não foi possível gerar o asset.');}});
   async function updateTenantWhiteLabel(req, res) {
     const org = await whiteLabelOrganization(req, res); if (!org || res.headersSent) return;
     const body = req.body || {}, current = await ensureWhiteLabelProfile(org);
     const profile = {
       displayName: clean(body.display_name || body.displayName || current.display_name || org.name, 120),
       slug: slugify(body.slug || current.slug || org.name),
       applicationId: clean(body.application_id || body.applicationId || current.application_id, 160),
       primaryColor: clean(body.primary_color || current.primary_color || '#E31B23', 20),
       backgroundColor: clean(body.background_color || current.background_color || '#101114', 20),
       versionName: clean(body.version_name || current.version_name || '1.0.0', 30),
       versionCode: Number(body.version_code || current.version_code || 1)
     };
     if (!validApplicationId(profile.applicationId)) return fail(res, 400, 'INVALID_APPLICATION_ID', 'Application ID inválido.');
     if (current.application_id_locked_at && current.application_id !== profile.applicationId) return fail(res, 409, 'APPLICATION_ID_LOCKED', 'Application ID já está bloqueado.');
     if (!Number.isInteger(profile.versionCode) || profile.versionCode < 1) return fail(res, 400, 'INVALID_VERSION_CODE', 'Version code inválido.');
     const duplicate = await get(db, 'SELECT organization_id FROM white_label_profiles WHERE application_id=? AND organization_id<>?', [profile.applicationId, org.id]);
     if (duplicate) return fail(res, 409, 'APPLICATION_ID_TAKEN', 'Application ID já está em uso por outra empresa.');
     try {
       const stamp = nowIso();
       const colorsChanged = current.primary_color !== profile.primaryColor || current.background_color !== profile.backgroundColor;
       await run(db, `UPDATE white_label_profiles SET display_name=?,slug=?,application_id=?,primary_color=?,background_color=?,version_name=?,version_code=?,updated_at=? WHERE organization_id=?`, [profile.displayName, profile.slug, profile.applicationId, profile.primaryColor, profile.backgroundColor, profile.versionName, profile.versionCode, stamp, org.id]);
       let saved = await get(db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
       if (colorsChanged) {
         const derived = await regenerateColorDependentDerived(saved, org.id, profile.backgroundColor);
         const updates = [], params = [];
         if (derived.icon_path) { updates.push('icon_path=?'); params.push(derived.icon_path); }
         if (derived.tv_banner_path) { updates.push('tv_banner_path=?'); params.push(derived.tv_banner_path); }
         if (derived.splash_path) { updates.push('splash_path=?'); params.push(derived.splash_path); }
         if (updates.length) { updates.push('updated_at=?'); params.push(nowIso(), org.id); await run(db, `UPDATE white_label_profiles SET ${updates.join(',')} WHERE organization_id=?`, params); saved = await get(db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]); }
       }
       await audit(db, req.session.user.id, req.session.user.customerId, 'WHITE_LABEL', org.id, 'WHITE_LABEL_UPDATED', null, { organizationId: org.id, colorsChanged });
       return ok(res, { profile: saved });
     } catch (_) { return fail(res, 409, 'WHITE_LABEL_SAVE_FAILED', 'Não foi possível salvar o perfil White Label.'); }
   }
   async function restoreTenantWhiteLabel(req, res) {
     const org = await whiteLabelOrganization(req, res); if (!org || res.headersSent) return;
     const current = await ensureWhiteLabelProfile(org);
     if (current.application_id_locked_at) return fail(res, 409, 'APPLICATION_ID_LOCKED', 'Application ID já está bloqueado.');
     const stamp = nowIso();
     await run(db, `UPDATE white_label_profiles SET display_name=?,slug=?,primary_color=?,background_color=?,version_name=?,version_code=?,logo_path=NULL,icon_path=NULL,tv_banner_path=NULL,splash_path=NULL,logo_kind='DEFAULT',icon_kind='DEFAULT',tv_banner_kind='DEFAULT',splash_kind='DEFAULT',updated_at=? WHERE organization_id=?`, ['TecPlay', 'tec-play', '#E31B23', '#101114', '1.0.0', 1, stamp, org.id]);
     await audit(db, req.session.user.id, req.session.user.customerId, 'WHITE_LABEL', org.id, 'WHITE_LABEL_RESTORED_DEFAULT', null, { organizationId: org.id });
     return ok(res, { profile: await get(db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]) });
   }
   async function analyzeTenantLogo(req, res) {
     const org = await whiteLabelOrganization(req, res); if (!org || res.headersSent) return;
     const profile = await get(db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
     const currentLogo = whiteLabelAssetPath(profile?.logo_path, org.id);
     const previousTransparent = profile?.logo_source === 'TRANSPARENT' && profile.logo_path === profile.logo_transparent_path;
     const original = whiteLabelAssetPath(previousTransparent ? profile.logo_original_path : profile?.logo_path, org.id);
     if (!original || !currentLogo) return fail(res, 404, 'LOGO_NOT_FOUND', 'Logo não encontrada.');
     const result = await transparentCandidate(await fs.promises.readFile(original), { preserveDarkForeground: true });
     const dir = path.dirname(original);
     if (result.status === 'REMOVABLE' && result.buffer) {
       const candidate = path.join(dir, `${Date.now()}-${crypto.randomUUID()}-logo-transparent.png`);
       await fs.promises.writeFile(candidate, result.buffer);
       await run(db, `UPDATE white_label_profiles SET logo_original_path=?,logo_transparent_path=?,logo_source='ORIGINAL',logo_transparency_status=?,logo_transparency_confidence=?,updated_at=? WHERE organization_id=?`, [original, candidate, result.status, result.confidence, nowIso(), org.id]);
     } else await run(db, `UPDATE white_label_profiles SET logo_original_path=?,logo_transparent_path=NULL,logo_source='ORIGINAL',logo_transparency_status=?,logo_transparency_confidence=?,updated_at=? WHERE organization_id=?`, [original, result.status, result.confidence, nowIso(), org.id]);
     return ok(res, { available: result.status === 'REMOVABLE', nativeAlpha: result.status === 'NATIVE', status: result.status, confidence: result.confidence, profile: await get(db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]) });
   }
   const tenantWhiteLabelPath = '/api/studio/white-label';
   app.get(tenantWhiteLabelPath, requireTenantOrganizationAdmin, async (req, res) => ok(res, { organization: req.whiteLabelOrganization, profile: await ensureWhiteLabelProfile(req.whiteLabelOrganization) }));
   app.put(tenantWhiteLabelPath, requireTenantOrganizationAdmin, updateTenantWhiteLabel);
   app.post(`${tenantWhiteLabelPath}/restore-default`, requireTenantOrganizationAdmin, restoreTenantWhiteLabel);
   app.get(`${tenantWhiteLabelPath}/assets/:kind`, requireTenantOrganizationAdmin, async (req, res) => {
     const org = req.whiteLabelOrganization;
     const column = { logo: 'logo_path', icon: 'icon_path', banner: 'tv_banner_path', splash: 'splash_path', 'logo-transparent': 'logo_transparent_path' }[req.params.kind];
     if (!column) return fail(res, 400, 'INVALID_ASSET', 'Asset inválido.');
     const profile = await get(db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
     const resolved = whiteLabelAssetPath(profile?.[column], org.id);
     if (!resolved) return fail(res, 404, 'ASSET_NOT_FOUND', 'Prévia não encontrada.');
     try {
       const stat = await fs.promises.stat(resolved);
       if (!stat.isFile()) return fail(res, 404, 'ASSET_NOT_FOUND', 'Prévia não encontrada.');
       res.set('Cache-Control', 'private, no-cache, no-store, must-revalidate'); res.type('png');
       return res.send(await fs.promises.readFile(resolved));
     } catch (_) { return fail(res, 404, 'ASSET_NOT_FOUND', 'Prévia não encontrada.'); }
   });
   app.post(`${tenantWhiteLabelPath}/logo/analyze-background`, requireTenantOrganizationAdmin, analyzeTenantLogo);
   app.post(`${tenantWhiteLabelPath}/logo/apply-transparent`, requireTenantOrganizationAdmin, (req, res) => applyLogoSource(req, res, 'TRANSPARENT'));
   app.post(`${tenantWhiteLabelPath}/logo/use-original`, requireTenantOrganizationAdmin, (req, res) => applyLogoSource(req, res, 'ORIGINAL'));
   for (const kind of ['logo', 'icon', 'banner', 'splash']) app.post(`${tenantWhiteLabelPath}/assets/${kind}`, requireTenantOrganizationAdmin, (req, res, next) => uploadAsset.single('file')(req, res, error => error ? fail(res, 400, 'INVALID_UPLOAD', 'Upload inválido ou acima do limite.') : next()), async (req, res) => saveWhiteLabelAsset(req, res, kind));
   for (const kind of ['icon', 'banner', 'splash']) app.post(`${tenantWhiteLabelPath}/assets/${kind}/derived`, requireTenantOrganizationAdmin, async (req, res) => {
     const org = req.whiteLabelOrganization;
     const profile = await get(db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
     if (!profile?.logo_path || !fs.existsSync(profile.logo_path)) return fail(res, 409, 'LOGO_REQUIRED', 'Faça upload da logo primeiro.');
     const dir = path.dirname(profile.logo_path), output = path.join(dir, `${Date.now()}-${kind}-derived.png`);
     try {
       if (kind === 'icon') await fs.promises.writeFile(output, await composeDerivedIcon(profile.logo_path, profile.background_color));
       else { let image = sharp(profile.logo_path); image = kind === 'banner' ? image.resize(320, 180, { fit: 'contain', background: profile.background_color || '#101114' }) : image.resize(1080, 1920, { fit: 'contain', background: profile.background_color || '#101114' }); await image.png().toFile(output); }
       const column = kind === 'icon' ? 'icon_path' : kind === 'banner' ? 'tv_banner_path' : 'splash_path';
       const kindColumn = kind === 'icon' ? 'icon_kind' : kind === 'banner' ? 'tv_banner_kind' : 'splash_kind';
       await run(db, `UPDATE white_label_profiles SET ${column}=?,${kindColumn}='DERIVED',updated_at=? WHERE organization_id=?`, [output, nowIso(), org.id]);
       await audit(db, req.session.user.id, req.session.user.customerId, 'WHITE_LABEL', org.id, 'WHITE_LABEL_ASSET_DERIVED', null, { organizationId: org.id, asset: kind });
       return ok(res, { profile: await get(db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]) });
     } catch (_) { return fail(res, 400, 'DERIVATION_FAILED', 'Não foi possível gerar o asset.'); }
   });

   app.get('/api/admin/customers', requireRole('SUPER_ADMIN'), async (req, res) => ok(res, { customers: await customerSummary(db) }));
  app.get('/api/admin/users', requireRole('SUPER_ADMIN'), async (req, res) => {
    const query = clean(req.query.q, 120).toLowerCase();
    const requestedRole = clean(req.query.role, 30).toUpperCase();
    const role = ['SUPER_ADMIN', 'TENANT_ADMIN'].includes(requestedRole) ? requestedRole : '';
    const limit = Math.max(1, Math.min(100, Number.parseInt(req.query.limit, 10) || 50));
    const offset = Math.max(0, Number.parseInt(req.query.offset, 10) || 0);
    const conditions = [];
    const params = [];
    if (query) {
      conditions.push(`(LOWER(u.name) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(COALESCE(c.name, '')) LIKE ? OR LOWER(COALESCE(o.name, '')) LIKE ?)`);
      const term = `%${query}%`;
      params.push(term, term, term, term);
    }
    if (role) { conditions.push('u.role = ?'); params.push(role); }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const joins = `FROM users u
      LEFT JOIN customers c ON c.id = u.customer_id
      LEFT JOIN memberships m ON m.user_id = u.id
      LEFT JOIN organizations o ON o.id = m.organization_id`;
    const total = await get(db, `SELECT COUNT(DISTINCT u.id) AS total ${joins} ${where}`, params);
    const users = await all(db, `SELECT u.id, u.name, u.email, u.role, u.status, u.customer_id,
        c.name AS customer_name, u.created_at,
        COALESCE(GROUP_CONCAT(DISTINCT o.name), '') AS organizations,
        COALESCE(GROUP_CONCAT(DISTINCT m.role), '') AS organization_roles
      ${joins} ${where}
      GROUP BY u.id, u.name, u.email, u.role, u.status, u.customer_id, c.name, u.created_at
      ORDER BY u.created_at DESC, u.name COLLATE NOCASE
      LIMIT ? OFFSET ?`, [...params, limit, offset]);
    return ok(res, { users, pagination: { total: Number(total?.total || 0), limit, offset } });
  });
  app.post('/api/admin/customers', requireRole('SUPER_ADMIN'), async (req, res) => {
    const name = clean(req.body.name, 120);
    if (!name) return fail(res, 400, 'INVALID_CUSTOMER', 'Informe o nome da empresa.');
    const customerId = id(); const createdAt = nowIso();
    try {
      await withTransaction(db, async () => {
        let slug = slugify(name); let suffix = 1;
        while (await get(db, 'SELECT id FROM customers WHERE slug = ?', [slug])) slug = `${slugify(name)}-${suffix++}`;
        await run(db, `INSERT INTO customers (id, name, slug, status, created_at, updated_at) VALUES (?, ?, ?, 'ACTIVE', ?, ?)`, [customerId, name, slug, createdAt, createdAt]);
        const organizationId = `customer-${customerId}`;
        await run(db, `INSERT INTO organizations (id,name,parent_organization_id,type,status,created_at,updated_at) VALUES (?, ?, NULL, 'CUSTOMER','ACTIVE',?,?)`, [organizationId, name, createdAt, createdAt]);
        for (const feature of ['image','video','instagram','youtube','google_drive','tiktok','rss','reports']) await run(db, 'INSERT INTO organization_entitlements(organization_id,feature,enabled) VALUES(?,?,1)', [organizationId, feature]);
        for (const permission of ['content.view','content.create','content.edit','content.delete','youtube.view','youtube.create','youtube.edit','youtube.delete','instagram.view','instagram.create','instagram.edit','instagram.delete','drive.view','drive.create','drive.edit','drive.delete','reports.view','reports.export','users.view','users.create','users.edit','users.delete','licenses.view','players.view','terminals.view','playlists.view','playlists.manage']) await run(db, 'INSERT INTO organization_permissions(organization_id,permission,enabled) VALUES(?,?,1)', [organizationId, permission]);
        await audit(db, req.session.user.id, customerId, 'CUSTOMER', customerId, 'CUSTOMER_CREATED', null, { name });
        const adminEmail = email(req.body.adminEmail);
        if (adminEmail) {
          const password = String(req.body.adminPassword || '');
          if (password.length < 8) throw Object.assign(new Error('A senha do administrador precisa ter ao menos 8 caracteres.'), { statusCode: 400, code: 'INVALID_PASSWORD' });
          const adminId = id();
          await run(db, `INSERT INTO users (id, customer_id, name, email, password_hash, role, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 'TENANT_ADMIN', 'ACTIVE', ?, ?)`, [adminId, customerId, clean(req.body.adminName || `Administrador ${name}`), adminEmail, await bcrypt.hash(password, 10), createdAt, createdAt]);
        }
      });
      return ok(res, { customer: await getCustomer(db, customerId) });
    } catch (error) { return fail(res, error.statusCode || 500, error.code || 'CUSTOMER_CREATE_FAILED', error.statusCode ? error.message : 'Não foi possível criar a empresa.', { detail: error.statusCode ? undefined : error.message }); }
  });
  app.get('/api/admin/customers/:id', requireRole('SUPER_ADMIN'), async (req, res) => {
    const customer = await getCustomer(db, req.params.id);
    if (!customer) return fail(res, 404, 'CUSTOMER_NOT_FOUND', 'Empresa não encontrada.');
    const [summary, users, licenses, terminals, auditLogs] = await Promise.all([
      customerSummary(db, 'c.id = ?', [customer.id]),
      all(db, 'SELECT id, name, email, role, status, created_at FROM users WHERE customer_id = ? ORDER BY name', [customer.id]),
      all(db, 'SELECT * FROM licenses WHERE customer_id = ? ORDER BY license_number', [customer.id]),
      all(db, `SELECT t.*, l.license_number, d.device_uuid, d.manufacturer, d.model, d.android_version, d.status AS device_status, d.last_seen_at, d.last_ip_address
        FROM terminals t JOIN licenses l ON l.id = t.license_id LEFT JOIN devices d ON d.terminal_id = t.id
        WHERE t.customer_id = ? ORDER BY t.created_at DESC`, [customer.id]),
      all(db, `SELECT a.*, u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
        WHERE a.customer_id = ? ORDER BY a.created_at DESC LIMIT 100`, [customer.id])
    ]);
    return ok(res, { customer, summary: summary[0], users, licenses, terminals: addConnectionStatus(terminals), audit: auditLogs });
  });
  app.patch('/api/admin/customers/:id', requireRole('SUPER_ADMIN'), async (req, res) => {
    const customer = await getCustomer(db, req.params.id);
    if (!customer) return fail(res, 404, 'CUSTOMER_NOT_FOUND', 'Empresa não encontrada.');
    const name = clean(req.body.name, 120);
    if (!name) return fail(res, 400, 'INVALID_CUSTOMER', 'Informe o nome da empresa.');
    const adminName = clean(req.body.adminName, 120);
    const adminEmail = email(req.body.adminEmail);
    const adminPassword = String(req.body.adminPassword || '');
    if (adminPassword && adminPassword.length < 8) return fail(res, 400, 'INVALID_PASSWORD', 'A senha do administrador precisa ter ao menos 8 caracteres.');
    const adminUsers = await all(db, `SELECT id, name, email FROM users WHERE customer_id = ? AND role = 'TENANT_ADMIN' ORDER BY created_at, id`, [customer.id]);
    const currentAdmin = adminUsers[0] || null;
    const hasAdminChanges = Boolean(adminName || adminEmail || adminPassword);
    if (hasAdminChanges && (!adminName || !adminEmail)) return fail(res, 400, 'INVALID_ADMIN', 'Informe nome e e-mail do administrador.');
    if (adminEmail) {
      const emailOwner = await get(db, 'SELECT id FROM users WHERE email = ? AND id != ?', [adminEmail, currentAdmin?.id || '']);
      if (emailOwner) return fail(res, 409, 'EMAIL_IN_USE', 'E-mail já utilizado.');
    }
    try {
      await withTransaction(db, async () => {
        const stamp = nowIso();
        await run(db, 'UPDATE customers SET name = ?, updated_at = ? WHERE id = ?', [name, stamp, customer.id]);
        await run(db, 'UPDATE organizations SET name = ?, updated_at = ? WHERE id = ? AND parent_organization_id IS NULL', [name, stamp, `customer-${customer.id}`]);
        if (hasAdminChanges && currentAdmin) {
          const passwordHash = adminPassword ? await bcrypt.hash(adminPassword, 10) : null;
          await run(db, `UPDATE users SET name = ?, email = ?, password_hash = COALESCE(?, password_hash), updated_at = ? WHERE id = ?`, [adminName, adminEmail, passwordHash, stamp, currentAdmin.id]);
        } else if (hasAdminChanges) {
          const adminId = id();
          await run(db, `INSERT INTO users (id, customer_id, name, email, password_hash, role, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'TENANT_ADMIN', 'ACTIVE', ?, ?)`, [adminId, customer.id, adminName, adminEmail, await bcrypt.hash(adminPassword, 10), stamp, stamp]);
        }
        await audit(db, req.session.user.id, customer.id, 'CUSTOMER', customer.id, 'CUSTOMER_UPDATED', null, { name, adminUpdated: hasAdminChanges, adminEmail: hasAdminChanges ? adminEmail : undefined });
      });
      return ok(res, { customer: await getCustomer(db, customer.id) });
    } catch (error) {
      return fail(res, error.statusCode || 500, error.code || 'CUSTOMER_UPDATE_FAILED', error.statusCode ? error.message : 'Não foi possível atualizar a empresa.');
    }
  });
  app.post('/api/admin/customers/:id/suspend', requireRole('SUPER_ADMIN'), async (req, res) => {
    const customer = await getCustomer(db, req.params.id);
    if (!customer) return fail(res, 404, 'CUSTOMER_NOT_FOUND', 'Empresa não encontrada.');
    const reason = clean(req.body.reason || 'OTHER', 60); const note = clean(req.body.note, 300);
    await withTransaction(db, async () => {
      await run(db, `UPDATE customers SET status = 'SUSPENDED', updated_at = ? WHERE id = ?`, [nowIso(), customer.id]);
      await run(db, `UPDATE terminals SET status = 'SUSPENDED', updated_at = ? WHERE customer_id = ? AND status = 'ACTIVE'`, [nowIso(), customer.id]);
      await audit(db, req.session.user.id, customer.id, 'CUSTOMER', customer.id, 'CUSTOMER_SUSPENDED', reason, { note });
    });
    return ok(res, { customer: await getCustomer(db, customer.id) });
  });
  app.post('/api/admin/customers/:id/reactivate', requireRole('SUPER_ADMIN'), async (req, res) => {
    const customer = await getCustomer(db, req.params.id);
    if (!customer) return fail(res, 404, 'CUSTOMER_NOT_FOUND', 'Empresa não encontrada.');
    await withTransaction(db, async () => {
      await run(db, `UPDATE customers SET status = 'ACTIVE', updated_at = ? WHERE id = ?`, [nowIso(), customer.id]);
      await run(db, `UPDATE terminals SET status = 'ACTIVE', updated_at = ? WHERE customer_id = ? AND status = 'SUSPENDED'`, [nowIso(), customer.id]);
      await audit(db, req.session.user.id, customer.id, 'CUSTOMER', customer.id, 'CUSTOMER_REACTIVATED', null);
    });
    return ok(res, { customer: await getCustomer(db, customer.id) });
  });
  // Contratação: as licenças de teste deixam de vencer e a TV já ligada segue exibindo.
  async function endTrialLicenses(customerId, validUntil, actorId) {
    const stamp = nowIso();
    const changed = await run(db, `UPDATE licenses SET license_type='STANDARD', valid_until=?, expires_at=NULL, updated_at=?,
      status=CASE WHEN status!='EXPIRED' THEN status WHEN EXISTS(SELECT 1 FROM terminals t WHERE t.license_id=licenses.id AND t.status!='INACTIVE') THEN 'ACTIVE' ELSE 'AVAILABLE' END
      WHERE customer_id=? AND license_type='TRIAL'`, [validUntil, stamp, customerId]);
    if (changed.changes) await audit(db, actorId, customerId, 'CUSTOMER', customerId, 'TRIAL_ENDED', null, { licenses: changed.changes });
  }
  app.post('/api/admin/customers/:id/licenses', requireRole('SUPER_ADMIN'), async (req, res) => {
    const customer = await getCustomer(db, req.params.id);
    const quantity = Math.floor(Number(req.body.quantity));
    if (!customer) return fail(res, 404, 'CUSTOMER_NOT_FOUND', 'Empresa não encontrada.');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500) return fail(res, 400, 'INVALID_QUANTITY', 'A quantidade deve estar entre 1 e 500.');
    const licenseType = String(req.body.type || req.body.licenseType || 'STANDARD').toUpperCase();
    if (!['STANDARD', 'TRIAL'].includes(licenseType)) return fail(res, 400, 'INVALID_LICENSE_TYPE', 'Tipo de licença inválido.');
    const validFrom = parseOptionalDate(req.body.validFrom) || nowIso();
    const validUntil = parseOptionalDate(req.body.validUntil);
    const expiresAt = licenseType === 'TRIAL' ? (parseOptionalDate(req.body.expiresAt) || validUntil) : null;
    if (licenseType === 'TRIAL' && !expiresAt) return fail(res, 400, 'TRIAL_EXPIRY_REQUIRED', 'Licença TRIAL exige validade.');
    if (validUntil && Date.parse(validUntil) <= Date.parse(validFrom)) return fail(res, 400, 'INVALID_VALIDITY', 'A validade final deve ser posterior à data inicial.');
    await withTransaction(db, async () => {
      const last = await get(db, `SELECT MAX(CAST(SUBSTR(license_number, INSTR(license_number, '-') + 1) AS INTEGER)) AS last_number
        FROM licenses WHERE customer_id = ?`, [customer.id]);
      let next = Number(last?.last_number || 0) + 1;
      for (let i = 0; i < quantity; i += 1) {
        const licenseId = id(); const number = `${customer.slug.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'LIC'}-${String(next++).padStart(6, '0')}`;
        await run(db, `INSERT INTO licenses (id, customer_id, license_number, status, valid_from, valid_until, license_type, expires_at, created_at, updated_at)
          VALUES (?, ?, ?, 'AVAILABLE', ?, ?, ?, ?, ?, ?)`, [licenseId, customer.id, number, validFrom, validUntil, licenseType, expiresAt, nowIso(), nowIso()]);
        await run(db, 'UPDATE licenses SET owner_organization_id = ?, allocated_organization_id = ? WHERE id = ?', [`customer-${customer.id}`, `customer-${customer.id}`, licenseId]);
        await audit(db, req.session.user.id, customer.id, 'LICENSE', licenseId, 'LICENSE_CREATED', null, { licenseNumber: number });
      }
    });
    return ok(res, { customer: (await customerSummary(db, 'c.id = ?', [customer.id]))[0] });
  });

  app.patch('/api/admin/customers/:id/licenses', requireRole('SUPER_ADMIN'), async (req, res) => {
    const customer = await getCustomer(db, req.params.id);
    if (!customer) return fail(res, 404, 'CUSTOMER_NOT_FOUND', 'Empresa não encontrada.');
    const hasTotal = req.body.totalLicenses !== null && req.body.totalLicenses !== undefined && String(req.body.totalLicenses).trim() !== '';
    const totalLicenses = hasTotal ? Math.floor(Number(req.body.totalLicenses)) : null;
    const additionalLicenses = Math.floor(Number(req.body.additionalLicenses || 0));
    if (hasTotal && (!Number.isInteger(totalLicenses) || totalLicenses < 0 || totalLicenses > 100000)) return fail(res, 400, 'INVALID_TOTAL_LICENSES', 'O total deve estar entre 0 e 100.000.');
    if (!hasTotal && (!Number.isInteger(additionalLicenses) || additionalLicenses < 1 || additionalLicenses > 500)) return fail(res, 400, 'INVALID_ADDITIONAL_LICENSES', 'A quantidade adicional deve estar entre 1 e 500.');
    if (hasTotal && additionalLicenses > 0) return fail(res, 400, 'LICENSE_UPDATE_MODES_CONFLICT', 'Informe o total existente ou uma quantidade adicional, não os dois.');
    const licenseType = String(req.body.type || req.body.licenseType || 'STANDARD').toUpperCase();
    if (!['STANDARD', 'TRIAL'].includes(licenseType)) return fail(res, 400, 'INVALID_LICENSE_TYPE', 'Tipo de licença inválido.');
    const validFrom = parseOptionalDate(req.body.validFrom) || nowIso();
    const validUntil = parseOptionalDate(req.body.validUntil);
    const expiresAt = licenseType === 'TRIAL' ? (parseOptionalDate(req.body.expiresAt) || validUntil) : null;
    if (licenseType === 'TRIAL' && !expiresAt) return fail(res, 400, 'TRIAL_EXPIRY_REQUIRED', 'Licença TRIAL exige validade.');
    if (validUntil && Date.parse(validUntil) <= Date.parse(validFrom)) return fail(res, 400, 'INVALID_VALIDITY', 'A validade final deve ser posterior à data inicial.');
    await withTransaction(db, async () => {
      if (req.body.endTrial && licenseType !== 'TRIAL') await endTrialLicenses(customer.id, validUntil, req.session.user.id);
      const current = await get(db, 'SELECT COUNT(*) AS total, SUM(CASE WHEN status != \'AVAILABLE\' THEN 1 ELSE 0 END) AS protected_total FROM licenses WHERE customer_id=?', [customer.id]);
      const currentTotal = Number(current?.total || 0);
      const protectedTotal = Number(current?.protected_total || 0);
      const targetTotal = hasTotal ? totalLicenses : currentTotal + additionalLicenses;
      if (targetTotal < protectedTotal) throw Object.assign(new Error(`O total não pode ser menor que ${protectedTotal}, pois existem licenças em uso ou com status protegido.`), { statusCode: 409, code: 'LICENSE_TOTAL_BELOW_PROTECTED' });
      const toRemove = Math.max(0, currentTotal - targetTotal);
      if (toRemove) {
        const removable = await all(db, 'SELECT id FROM licenses WHERE customer_id=? AND status=\'AVAILABLE\' ORDER BY license_number DESC LIMIT ?', [customer.id, toRemove]);
        if (removable.length !== toRemove) throw Object.assign(new Error('Não foi possível reduzir o total sem remover licenças protegidas.'), { statusCode: 409, code: 'LICENSE_REDUCTION_UNAVAILABLE' });
        for (const license of removable) {
          await run(db, 'DELETE FROM licenses WHERE id=? AND customer_id=? AND status=\'AVAILABLE\'', [license.id, customer.id]);
          await audit(db, req.session.user.id, customer.id, 'LICENSE', license.id, 'LICENSE_DELETED', 'TOTAL_ADJUSTMENT', { reason: 'TOTAL_LICENSES_UPDATED' });
        }
      }
      const toAdd = Math.max(0, targetTotal - currentTotal);
      if (toAdd) {
        const last = await get(db, `SELECT MAX(CAST(SUBSTR(license_number, INSTR(license_number, '-') + 1) AS INTEGER)) AS last_number FROM licenses WHERE customer_id = ?`, [customer.id]);
        let next = Number(last?.last_number || 0) + 1;
        for (let i = 0; i < toAdd; i += 1) {
          const licenseId = id(); const number = `${customer.slug.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'LIC'}-${String(next++).padStart(6, '0')}`; const stamp = nowIso();
          await run(db, `INSERT INTO licenses (id, customer_id, license_number, status, valid_from, valid_until, license_type, expires_at, created_at, updated_at) VALUES (?, ?, ?, 'AVAILABLE', ?, ?, ?, ?, ?, ?)`, [licenseId, customer.id, number, validFrom, validUntil, licenseType, expiresAt, stamp, stamp]);
          await run(db, 'UPDATE licenses SET owner_organization_id=?, allocated_organization_id=? WHERE id=?', [`customer-${customer.id}`, `customer-${customer.id}`, licenseId]);
          await audit(db, req.session.user.id, customer.id, 'LICENSE', licenseId, 'LICENSE_CREATED', null, { licenseNumber: number, reason: hasTotal ? 'TOTAL_LICENSES_UPDATED' : 'ADDITIONAL_LICENSES' });
        }
      }
    });
    return ok(res, { customer: (await customerSummary(db, 'c.id = ?', [customer.id]))[0] });
  });

  app.get('/api/admin/licenses', requireRole('SUPER_ADMIN'), async (req, res) => {
    const target = clean(req.query.organizationId, 100);
    const customerId = target && target.startsWith('customer-') ? target.slice('customer-'.length) : null;
    return ok(res, { licenses: await all(db, `SELECT l.*, c.name AS customer_name, t.name AS terminal_name
      FROM licenses l JOIN customers c ON c.id = l.customer_id LEFT JOIN terminals t ON t.license_id = l.id AND t.status != 'INACTIVE'
      ${target ? (customerId ? 'WHERE l.customer_id = ?' : 'WHERE l.allocated_organization_id = ?') : ''}
      ORDER BY c.name COLLATE NOCASE, l.license_number`, target ? [customerId || target] : []) });
  });
  app.get('/api/admin/licenses/:id', requireRole('SUPER_ADMIN'), async (req, res) => {
    const license = await getLicenseDetail(db, req.params.id);
    if (!license) return fail(res, 404, 'LICENSE_NOT_FOUND', 'Licença não encontrada.');
    const auditLogs = await all(db, `SELECT a.*, u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
      WHERE a.entity_type = 'LICENSE' AND a.entity_id = ? ORDER BY a.created_at DESC LIMIT 50`, [license.id]);
    return ok(res, { license, audit: auditLogs });
  });
  app.post('/api/admin/licenses/:id/suspend', requireRole('SUPER_ADMIN'), async (req, res) => {
    const license = await getLicense(db, req.params.id);
    if (!license) return fail(res, 404, 'LICENSE_NOT_FOUND', 'Licença não encontrada.');
    await run(db, `UPDATE licenses SET status = 'SUSPENDED', updated_at = ? WHERE id = ? AND status IN ('AVAILABLE','ACTIVE')`, [nowIso(), license.id]);
    await audit(db, req.session.user.id, license.customer_id, 'LICENSE', license.id, 'LICENSE_SUSPENDED', clean(req.body.reason || 'ADMINISTRATIVE', 60));
    return ok(res, { license: await getLicense(db, license.id) });
  });
  app.post('/api/admin/licenses/:id/reactivate', requireRole('SUPER_ADMIN'), async (req, res) => {
    const license = await getLicense(db, req.params.id);
    if (!license) return fail(res, 404, 'LICENSE_NOT_FOUND', 'Licença não encontrada.');
    const terminal = await get(db, `SELECT id FROM terminals WHERE license_id = ? AND status != 'INACTIVE' LIMIT 1`, [license.id]);
    const nextStatus = terminal ? 'ACTIVE' : 'AVAILABLE';
    await run(db, 'UPDATE licenses SET status = ?, updated_at = ? WHERE id = ? AND status = \'SUSPENDED\'', [nextStatus, nowIso(), license.id]);
    await audit(db, req.session.user.id, license.customer_id, 'LICENSE', license.id, 'LICENSE_REACTIVATED', null);
    return ok(res, { license: await getLicense(db, license.id) });
  });
  app.post('/api/admin/licenses/bulk', requireRole('SUPER_ADMIN'), async (req, res) => {
    const ids = Array.isArray(req.body.licenseIds) ? req.body.licenseIds.map((v) => clean(v, 80)).filter(Boolean) : [];
    const action = clean(req.body.action, 30).toLowerCase();
    if (!ids.length || !['suspend', 'reactivate', 'validity'].includes(action)) return fail(res, 400, 'INVALID_BULK_ACTION', 'Informe licenças e ação válida.');
    const licenses = await all(db, `SELECT l.*, (SELECT COUNT(*) FROM devices d JOIN terminals t ON t.id=d.terminal_id WHERE t.license_id=l.id AND d.status='AUTHORIZED') AS players_affected, (SELECT COUNT(*) FROM terminals t WHERE t.license_id=l.id AND t.status!='INACTIVE') AS terminals_affected FROM licenses l WHERE l.id IN (${ids.map(() => '?').join(',')})`, ids);
    if (licenses.length !== ids.length) return fail(res, 404, 'LICENSE_NOT_FOUND', 'Uma ou mais licenças não foram encontradas.');
    const impact = { players: licenses.reduce((n, l) => n + Number(l.players_affected || 0), 0), terminals: licenses.reduce((n, l) => n + Number(l.terminals_affected || 0), 0) };
    if (req.body.preview === true) return ok(res, { preview: true, licenses: licenses.map((l) => l.id), impact });
    try { await withTransaction(db, async () => { for (const license of licenses) { if (action === 'suspend') { await run(db, "UPDATE licenses SET status='SUSPENDED', updated_at=? WHERE id=? AND status IN ('AVAILABLE','ACTIVE')", [nowIso(), license.id]); await audit(db, req.session.user.id, license.customer_id, 'LICENSE', license.id, 'LICENSE_BULK_SUSPENDED', null, { impact }); } else if (action === 'reactivate') { const terminal = await get(db, "SELECT id FROM terminals WHERE license_id=? AND status!='INACTIVE' LIMIT 1", [license.id]); await run(db, "UPDATE licenses SET status=?, updated_at=? WHERE id=? AND status='SUSPENDED'", [terminal ? 'ACTIVE' : 'AVAILABLE', nowIso(), license.id]); await audit(db, req.session.user.id, license.customer_id, 'LICENSE', license.id, 'LICENSE_BULK_REACTIVATED', null, { impact }); } else { const expiresAt = parseOptionalDate(req.body.expiresAt); if (license.license_type === 'TRIAL' && !expiresAt) throw Object.assign(new Error('TRIAL exige expiresAt.'), { statusCode: 400, code: 'EXPIRY_REQUIRED' }); await run(db, 'UPDATE licenses SET expires_at=?, updated_at=? WHERE id=?', [expiresAt || null, nowIso(), license.id]); await audit(db, req.session.user.id, license.customer_id, 'LICENSE', license.id, 'LICENSE_BULK_VALIDITY_UPDATED', null, { expiresAt: expiresAt || null }); } } }); return ok(res, { updated: ids.length, impact }); } catch (e) { return fail(res, e.statusCode || 500, e.code || 'BULK_FAILED', e.message); }
  });
  app.get('/api/admin/terminals', requireRole('SUPER_ADMIN'), async (req, res) => ok(res, { terminals: addConnectionStatus(await all(db, `SELECT t.*, COALESCE(t.organization_id, 'customer-' || t.customer_id) AS organization_id, c.name AS customer_name, l.license_number,
    d.device_uuid, d.manufacturer, d.model, d.android_version, d.status AS device_status, d.last_seen_at, d.last_ip_address,
    p.id AS playlist_id, p.name AS playlist_name, ${terminalPreviewFields()}
    FROM terminals t JOIN customers c ON c.id = t.customer_id JOIN licenses l ON l.id = t.license_id
    LEFT JOIN devices d ON d.terminal_id = t.id
    LEFT JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.active=1
    LEFT JOIN playlists p ON p.id=tpa.playlist_id ORDER BY c.name COLLATE NOCASE, t.name COLLATE NOCASE`)) }));
  app.get('/api/admin/terminals/:id', requireRole('SUPER_ADMIN'), async (req, res) => {
    const terminal = await getTerminalDetail(db, req.params.id);
    if (!terminal) return fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
    const auditLogs = await all(db, `SELECT a.*, u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
      WHERE a.entity_type = 'TERMINAL' AND a.entity_id = ? ORDER BY a.created_at DESC LIMIT 50`, [terminal.id]);
    return ok(res, { terminal, audit: auditLogs });
  });
  app.get('/api/organizations/:orgId/users', requireManageableOrganizationAdmin(db), async (req,res)=>ok(res,{users:await all(db,'SELECT u.id,u.name,u.email,u.avatar_data,u.status,m.role,m.created_at FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=? ORDER BY u.name',[req.params.orgId])}));
  app.get('/api/organizations/:orgId/available-users', requireManageableOrganizationAdmin(db), async (req,res)=>{const organization=await get(db,'SELECT id,customer_id FROM organizations WHERE id=? AND status=\'ACTIVE\'',[req.params.orgId]);if(!organization)return fail(res,404,'ORGANIZATION_NOT_FOUND','Empresa não encontrada.');return ok(res,{users:await all(db,`SELECT u.id,u.name,u.email,u.avatar_data FROM users u WHERE u.customer_id=? AND u.role='TENANT_ADMIN' AND u.status='ACTIVE' AND NOT EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=u.id AND m.organization_id=?) ORDER BY u.name COLLATE NOCASE`,[organization.customer_id,organization.id])});});
  app.post('/api/organizations/:orgId/users/link', requireManageableOrganizationAdmin(db), async (req,res)=>{const organization=await get(db,'SELECT id,customer_id FROM organizations WHERE id=? AND status=\'ACTIVE\'',[req.params.orgId]);if(!organization)return fail(res,404,'ORGANIZATION_NOT_FOUND','Empresa não encontrada.');const userId=clean(req.body?.userId,100),role=clean(req.body?.role,20).toUpperCase();if(!userId||!['ADMIN','EDITOR'].includes(role))return fail(res,400,'INVALID_MEMBERSHIP','Selecione uma conta e um perfil válido.');const user=await get(db,`SELECT id,name,email,avatar_data,status FROM users WHERE id=? AND customer_id=? AND role='TENANT_ADMIN' AND status='ACTIVE'`,[userId,organization.customer_id]);if(!user)return fail(res,404,'USER_NOT_FOUND','Conta ativa não encontrada nesta empresa.');if(await get(db,'SELECT 1 AS linked FROM memberships WHERE user_id=? AND organization_id=?',[userId,organization.id]))return fail(res,409,'MEMBERSHIP_EXISTS','Esta conta já está vinculada à empresa.');const stamp=nowIso();await withTransaction(db,async()=>{await run(db,'INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)',[userId,organization.id,role,stamp]);await audit(db,req.session.user.id,organization.customer_id,'MEMBERSHIP',userId,'MEMBERSHIP_LINKED',null,{organizationId:organization.id,role});});return ok(res,{user:{...user,role,created_at:stamp}});});
  app.post('/api/organizations/:orgId/users', requireManageableOrganizationAdmin(db), async (req,res)=>{const name=clean(req.body.name,120),userEmail=email(req.body.email),role=['ADMIN','EDITOR'].includes(req.body.role)?req.body.role:'EDITOR',invited=!req.body.password,password=invited?crypto.randomBytes(32).toString('base64url'):String(req.body.password),avatar=req.body.avatar==null||req.body.avatar===''?null:String(req.body.avatar);if(!name||!userEmail||password.length<8)return fail(res,400,'INVALID_USER','Dados de usuário inválidos.');if(avatar&&(!/^data:image\/(png|jpeg|webp);base64,/i.test(avatar)||avatar.length>8*1024*1024))return fail(res,400,'USER_AVATAR_INVALID','A logo deve ser PNG, JPG ou WEBP e ter até 6 MB.');if(await get(db,'SELECT id FROM users WHERE email=?',[userEmail]))return fail(res,409,'EMAIL_IN_USE','E-mail já utilizado.');const userId=id(),stamp=nowIso();await withTransaction(db,async()=>{await run(db,`INSERT INTO users(id,customer_id,organization_id,name,email,avatar_data,password_hash,role,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'TENANT_ADMIN','ACTIVE',?,?)`,[userId,req.session.user.customerId,req.params.orgId,name,userEmail,avatar,await bcrypt.hash(password,10),stamp,stamp]);await run(db,'INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)',[userId,req.params.orgId,role,stamp]);await audit(db,req.session.user.id,req.session.user.customerId,'MEMBERSHIP',userId,'MEMBERSHIP_CREATED',null,{organizationId:req.params.orgId});});return ok(res,{user:await get(db,'SELECT id,name,email,avatar_data,status,organization_id FROM users WHERE id=?',[userId]),...(invited?{accessPath:await accessLinks.issue(userId)}:{})});});
  app.patch('/api/organizations/:orgId/users/:userId', requireManageableOrganizationAdmin(db), async (req, res) => {
    const member = await get(db, 'SELECT * FROM memberships WHERE user_id=? AND organization_id=?', [req.params.userId, req.params.orgId]);
    if (!member) return fail(res, 404, 'USER_NOT_FOUND', 'Usuário não encontrado.');
    if (req.body.role !== undefined && !['ADMIN', 'EDITOR'].includes(req.body.role)) return fail(res, 400, 'INVALID_ROLE', 'Role inválida.');
    if (req.body.status !== undefined && !['ACTIVE', 'SUSPENDED'].includes(req.body.status)) return fail(res, 400, 'INVALID_STATUS', 'Status inválido.');
    const name = req.body.name !== undefined ? clean(req.body.name, 120) : undefined;
    const userEmail = req.body.email !== undefined ? email(req.body.email) : undefined;
    const password = req.body.password !== undefined ? String(req.body.password || '') : undefined;
    const avatar = req.body.avatar !== undefined ? (req.body.avatar ? String(req.body.avatar) : null) : undefined;
    if (name !== undefined && !name) return fail(res, 400, 'INVALID_USER', 'Informe o nome do usuário.');
    if (userEmail !== undefined && !userEmail) return fail(res, 400, 'INVALID_USER', 'Informe um e-mail válido.');
    if (password !== undefined && password !== '' && password.length < 8) return fail(res, 400, 'INVALID_PASSWORD', 'A senha deve ter ao menos 8 caracteres.');
    if (avatar !== undefined && avatar && (!/^data:image\/(png|jpeg|webp);base64,/i.test(avatar) || avatar.length > 8 * 1024 * 1024)) return fail(res, 400, 'USER_AVATAR_INVALID', 'A logo deve ser PNG, JPG ou WEBP e ter até 6 MB.');
    if (userEmail !== undefined) {
      const duplicate = await get(db, 'SELECT id FROM users WHERE email=? AND id<>?', [userEmail, req.params.userId]);
      if (duplicate) return fail(res, 409, 'EMAIL_IN_USE', 'E-mail já utilizado.');
    }
    await withTransaction(db, async () => {
      if (req.body.role !== undefined) await run(db, 'UPDATE memberships SET role=? WHERE user_id=? AND organization_id=?', [req.body.role, req.params.userId, req.params.orgId]);
      if (req.body.status !== undefined) await run(db, 'UPDATE users SET status=?,updated_at=? WHERE id=?', [req.body.status, nowIso(), req.params.userId]);
      const updates = []; const params = [];
      if (name !== undefined) { updates.push('name=?'); params.push(name); }
      if (userEmail !== undefined) { updates.push('email=?'); params.push(userEmail); }
      if (password) { updates.push('password_hash=?'); params.push(await bcrypt.hash(password, 10)); }
      if (avatar !== undefined) { updates.push('avatar_data=?'); params.push(avatar); }
      if (updates.length) { updates.push('updated_at=?'); params.push(nowIso(), req.params.userId); await run(db, `UPDATE users SET ${updates.join(',')} WHERE id=?`, params); }
    });
    return ok(res, { user: await get(db, 'SELECT id,name,email,status,organization_id FROM users WHERE id=?', [req.params.userId]) });
  });
  app.delete('/api/organizations/:orgId/users/:userId', requireManageableOrganizationAdmin(db), async (req, res) => {
    const member = await get(db, 'SELECT m.role,u.status,u.customer_id FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.user_id=? AND m.organization_id=?', [req.params.userId, req.params.orgId]);
    if (!member) return fail(res, 404, 'USER_NOT_FOUND', 'Usuário não encontrado nesta empresa.');
    if (req.session.user.id === req.params.userId) return fail(res, 409, 'CANNOT_REMOVE_SELF', 'Não é possível remover seu próprio acesso.');
    if (member.role === 'ADMIN' && member.status === 'ACTIVE') {
      const admins = await get(db, "SELECT COUNT(*) AS total FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=? AND m.role='ADMIN' AND u.status='ACTIVE'", [req.params.orgId]);
      if (Number(admins?.total || 0) <= 1) return fail(res, 409, 'LAST_ORGANIZATION_ADMIN', 'A empresa precisa manter pelo menos um administrador ativo.');
    }
    await withTransaction(db, async () => {
      await run(db, 'DELETE FROM memberships WHERE user_id=? AND organization_id=?', [req.params.userId, req.params.orgId]);
      await audit(db, req.session.user.id, member.customer_id, 'MEMBERSHIP', req.params.userId, 'MEMBERSHIP_REMOVED', null, { organizationId: req.params.orgId });
    });
    return ok(res, { removed: true });
  });
  app.get('/api/organizations/:orgId/licenses', requireManageableOrganization(db), async(req,res)=>ok(res,{licenses:await all(db,'SELECT * FROM licenses WHERE allocated_organization_id=? ORDER BY license_number',[req.params.orgId])}));
  app.get('/api/organizations/:orgId/entitlements', requireManageableOrganization(db), async(req,res)=>ok(res,{entitlements:await all(db,'SELECT feature,enabled FROM organization_entitlements WHERE organization_id=? ORDER BY feature',[req.params.orgId])}));
  app.get('/api/organizations/:orgId/permissions', requireManageableOrganization(db), async(req,res)=>ok(res,{permissions:await all(db,'SELECT permission,enabled FROM organization_permissions WHERE organization_id=? ORDER BY permission',[req.params.orgId])}));
  app.get('/api/organizations/:orgId/terminals', requireManageableOrganization(db), async(req,res)=>ok(res,{terminals:addConnectionStatus(await all(db,`SELECT t.*,l.license_number,d.device_uuid,d.manufacturer,d.model,d.status AS device_status,d.last_seen_at,d.last_ip_address,p.id AS playlist_id,p.name AS playlist_name FROM terminals t JOIN licenses l ON l.id=t.license_id LEFT JOIN devices d ON d.terminal_id=t.id LEFT JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.active=1 LEFT JOIN playlists p ON p.id=tpa.playlist_id WHERE t.organization_id=? ORDER BY t.name`,[req.params.orgId]))}));
  app.get('/api/organizations/:orgId/audit', requireManageableOrganization(db), async(req,res)=>ok(res,{audit:await all(db,'SELECT * FROM audit_logs WHERE customer_id=? AND metadata LIKE ? ORDER BY created_at DESC LIMIT 100',[req.session.user.customerId,`%${req.params.orgId}%`])}));
  async function targetBulk(req,res,action){const ids=Array.isArray(req.body.licenseIds)?req.body.licenseIds.map(v=>clean(v,80)).filter(Boolean):[];if(!ids.length)return fail(res,400,'LICENSES_REQUIRED','Informe licenças.');const licenses=await all(db,`SELECT * FROM licenses WHERE allocated_organization_id=? AND id IN (${ids.map(()=>'?').join(',')})`,[req.params.orgId,...ids]);if(licenses.length!==ids.length)return fail(res,403,'LICENSE_SCOPE_FORBIDDEN','Licença fora do escopo.');try{await withTransaction(db,async()=>{for(const l of licenses){if(action==='suspend')await run(db,"UPDATE licenses SET status='SUSPENDED',updated_at=? WHERE id=? AND status IN ('AVAILABLE','ACTIVE')",[nowIso(),l.id]);else if(action==='reactivate'){const t=await get(db,"SELECT id FROM terminals WHERE license_id=? AND status!='INACTIVE' LIMIT 1",[l.id]);await run(db,"UPDATE licenses SET status=?,updated_at=? WHERE id=? AND status='SUSPENDED'",[t?'ACTIVE':'AVAILABLE',nowIso(),l.id]);}else{const expiresAt=parseOptionalDate(req.body.expiresAt);if(!expiresAt)return fail(res,400,'EXPIRY_REQUIRED','Informe expiresAt.');await run(db,'UPDATE licenses SET expires_at=?,updated_at=? WHERE id=?',[expiresAt,nowIso(),l.id]);}await audit(db,req.session.user.id,req.session.user.customerId,'LICENSE',l.id,`LICENSE_BULK_${action.toUpperCase()}`,null,{organizationId:req.params.orgId,licenseIds:ids});}});return ok(res,{updated:licenses.length});}catch(e){return fail(res,e.statusCode||500,e.code||'BULK_FAILED',e.message);}}
  app.post('/api/organizations/:orgId/licenses/bulk-suspend',requireManageableOrganization(db),async(req,res)=>targetBulk(req,res,'suspend'));
  app.post('/api/organizations/:orgId/licenses/bulk-reactivate',requireManageableOrganization(db),async(req,res)=>targetBulk(req,res,'reactivate'));
  app.post('/api/organizations/:orgId/licenses/bulk-validity',requireManageableOrganization(db),async(req,res)=>targetBulk(req,res,'validity'));
  app.get('/api/org/children', requireOrganizationRole('ADMIN','EDITOR'), async (req, res) => {
    const parentId = req.session.user.organizationRootId || req.session.user.organizationId;
    const organizations = await all(db, `SELECT o.*, COUNT(DISTINCT l.id) AS total_licenses,
      COUNT(DISTINCT CASE WHEN l.status = 'ACTIVE' THEN l.id END) AS used_licenses,
      COUNT(DISTINCT CASE WHEN l.status = 'AVAILABLE' THEN l.id END) AS available_licenses,
      COUNT(DISTINCT t.id) AS total_terminals,
      COUNT(DISTINCT CASE WHEN t.status = 'ACTIVE' THEN t.id END) AS active_terminals,
      COUNT(DISTINCT CASE WHEN t.status='ACTIVE' AND d.status='AUTHORIZED' AND d.last_seen_at IS NOT NULL AND d.last_seen_at > ? THEN t.id END) AS online_terminals,
      COUNT(DISTINCT u.id) AS users
      FROM organizations o
      LEFT JOIN licenses l ON l.allocated_organization_id = o.id
      LEFT JOIN terminals t ON t.organization_id = o.id
      LEFT JOIN devices d ON d.terminal_id = t.id
      LEFT JOIN memberships m ON m.organization_id=o.id
      LEFT JOIN users u ON u.id=m.user_id
      WHERE o.parent_organization_id = ? GROUP BY o.id ORDER BY o.name`, [new Date(Date.now() - CONNECTION_WINDOW_MS).toISOString(), parentId]);
    const summary = await get(db, `SELECT COUNT(*) AS total_licenses,
      COUNT(CASE WHEN status = 'ACTIVE' THEN 1 END) AS used_licenses,
      COUNT(CASE WHEN status = 'AVAILABLE' AND allocated_organization_id = ? THEN 1 END) AS available_licenses,
      (SELECT COUNT(*) FROM terminals WHERE organization_id = ?) AS total_terminals,
      (SELECT COUNT(*) FROM terminals WHERE organization_id = ? AND status = 'ACTIVE') AS active_terminals,
      (SELECT COUNT(DISTINCT t.id) FROM terminals t JOIN devices d ON d.terminal_id=t.id WHERE t.organization_id = ? AND t.status='ACTIVE' AND d.status='AUTHORIZED' AND d.last_seen_at IS NOT NULL AND d.last_seen_at > ?) AS online_terminals
      FROM licenses WHERE owner_organization_id = ?`, [parentId, parentId, parentId, parentId, new Date(Date.now() - CONNECTION_WINDOW_MS).toISOString(), parentId]);
    return ok(res, { organizations, summary: summary || { total_licenses: 0, used_licenses: 0, available_licenses: 0 } });
  });
  app.get('/api/studio/store/catalog', requireOrganizationRole('ADMIN'), async (req, res) => {
    const account = await get(db, 'SELECT id, name, parent_organization_id FROM organizations WHERE id=?', [req.session.user.organizationId]);
    if (!account || account.parent_organization_id) return fail(res, 403, 'STORE_OWNER_REQUIRED', 'A Loja fica disponível para o administrador da conta principal.');
    const organizations = await all(db, 'SELECT id, name, status FROM organizations WHERE parent_organization_id=? AND type=\'LINKED\' ORDER BY name', [account.id]);
    return ok(res, {
      account: { id: account.id, name: account.name },
      organizations: [{ id: account.id, name: account.name, status: 'ACTIVE', isAccount: true }, ...organizations],
      products: [
        { id: 'crm', name: 'CRM', category: 'modules', icon: 'users', billingScope: 'ACCOUNT', billingUnit: 'ACCOUNT', interval: 'MONTHLY', purchasable: false, priceConfigured: false, providerProductId: null, description: 'Uma assinatura mensal compartilhada por todas as empresas da conta.' },
        { id: 'queue-system', name: 'Sistema de filas', category: 'modules', icon: 'list', billingScope: 'ORGANIZATION', billingUnit: 'ORGANIZATION', interval: 'MONTHLY', purchasable: false, priceConfigured: false, providerProductId: null, description: 'A assinatura é contratada separadamente para cada empresa que usar o módulo.' }
      ],
      payment: { checkoutEnabled: false, provider: null, status: 'NOT_CONFIGURED' }
    });
  });
  app.get('/api/studio/billing/status', requireTenant, async (req, res) => {
    const organizationIdValue = organizationId(req);
    const organization = await get(db, 'SELECT id, name FROM organizations WHERE id=?', [organizationIdValue]);
    return ok(res, {
      organization: organization || { id: organizationIdValue, name: '' },
      screen: { billingScope: 'ORGANIZATION', billingUnit: 'SCREEN', interval: 'MONTHLY', price: null, priceConfigured: false, checkoutEnabled: false },
      payment: { checkoutEnabled: false, provider: null, status: 'NOT_CONFIGURED' }
    });
  });
  app.get('/api/admin/organizations/:orgId/children', requireRole('SUPER_ADMIN'), async (req, res) => { const parentId = clean(req.params.orgId, 100); if (!(await organizationExists(parentId))) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return ok(res, { organizations: await all(db, `SELECT o.*, COUNT(DISTINCT l.id) AS total_licenses, COUNT(DISTINCT CASE WHEN l.status = 'ACTIVE' THEN l.id END) AS used_licenses, COUNT(DISTINCT t.id) AS total_terminals, COUNT(DISTINCT CASE WHEN t.status = 'ACTIVE' THEN t.id END) AS active_terminals, COUNT(DISTINCT CASE WHEN t.status='ACTIVE' AND d.status='AUTHORIZED' AND d.last_seen_at IS NOT NULL AND d.last_seen_at > ? THEN t.id END) AS online_terminals, COUNT(DISTINCT u.id) AS users FROM organizations o LEFT JOIN licenses l ON l.allocated_organization_id = o.id LEFT JOIN terminals t ON t.organization_id=o.id LEFT JOIN devices d ON d.terminal_id=t.id LEFT JOIN memberships m ON m.organization_id=o.id LEFT JOIN users u ON u.id=m.user_id WHERE o.parent_organization_id = ? GROUP BY o.id ORDER BY o.name`, [new Date(Date.now() - CONNECTION_WINDOW_MS).toISOString(), parentId]) }); });
  app.post('/api/org/children', requireOrganizationRole('ADMIN'), async (req, res) => {
    const name = clean(req.body.name, 120); if (!name) return fail(res, 400, 'INVALID_ORGANIZATION', 'Informe o nome da empresa.');
    const licenseQuantity = req.body.licenseQuantity === undefined || req.body.licenseQuantity === null || String(req.body.licenseQuantity).trim() === '' ? 0 : Number(req.body.licenseQuantity);
    if (!Number.isInteger(licenseQuantity) || licenseQuantity < 0 || licenseQuantity > 100000) return fail(res, 400, 'INVALID_LICENSE_QUANTITY', 'Informe uma quantidade inteira de licenças entre 0 e 100.000.');
    const duplicate = await get(db, 'SELECT id FROM organizations WHERE parent_organization_id=? AND lower(name)=lower(?)', [req.session.user.organizationId, name]);
    if (duplicate) return fail(res, 409, 'ORGANIZATION_NAME_IN_USE', 'Já existe uma empresa com esse nome.');
    const childId=id(), stamp=nowIso(), parentId=req.session.user.organizationId;
    try {
      const allocatedIds = await withTransaction(db, async () => {
        await run(db, `INSERT INTO organizations (id,name,parent_organization_id,type,status,created_at,updated_at) VALUES (?, ?, ?, 'LINKED','ACTIVE',?,?)`, [childId,name,parentId,stamp,stamp]);
        for (const feature of ['image','video','instagram','youtube','google_drive','tiktok','rss','reports']) await run(db,'INSERT OR IGNORE INTO organization_entitlements(organization_id,feature,enabled) VALUES(?,?,1)',[childId,feature]);
        for (const permission of ['content.view','content.create','content.edit','content.delete','youtube.view','youtube.create','youtube.edit','youtube.delete','instagram.view','instagram.create','instagram.edit','instagram.delete','drive.view','drive.create','drive.edit','drive.delete','reports.view','reports.export','users.view','users.create','users.edit','users.delete','licenses.view','players.view','terminals.view','playlists.view','playlists.manage']) await run(db,'INSERT OR IGNORE INTO organization_permissions(organization_id,permission,enabled) VALUES(?,?,1)',[childId,permission]);
        const available = await all(db, `SELECT id FROM licenses WHERE owner_organization_id=? AND allocated_organization_id=? AND status='AVAILABLE' ORDER BY license_number LIMIT ?`, [parentId,parentId,licenseQuantity]);
        if (available.length < licenseQuantity) {
          const count = await get(db, `SELECT COUNT(*) AS available FROM licenses WHERE owner_organization_id=? AND allocated_organization_id=? AND status='AVAILABLE'`, [parentId,parentId]);
          throw Object.assign(new Error(`Há somente ${Number(count?.available || 0)} licença(s) disponível(is) para distribuir.`), { statusCode: 409, code: 'INSUFFICIENT_AVAILABLE_LICENSES' });
        }
        for (const license of available) {
          await run(db, 'UPDATE licenses SET allocated_organization_id=?, updated_at=? WHERE id=? AND owner_organization_id=? AND allocated_organization_id=? AND status=\'AVAILABLE\'', [childId,nowIso(),license.id,parentId,parentId]);
          await audit(db,req.session.user.id,req.session.user.customerId,'LICENSE',license.id,'LICENSE_ALLOCATED',null,{organizationId:childId});
        }
        await audit(db,req.session.user.id,req.session.user.customerId,'ORGANIZATION',childId,'ORGANIZATION_CREATED',null,{name,parentOrganizationId:parentId,licenseQuantity:available.length});
        return available.map((license) => license.id);
      });
      return ok(res,{organization:await get(db,'SELECT * FROM organizations WHERE id=?',[childId]),allocatedLicenses:allocatedIds.length});
    } catch (error) {
      return fail(res,error.statusCode||500,error.code||'ORGANIZATION_CREATE_FAILED',error.message);
    }
  });
  app.patch('/api/org/children/:id', requireOrganizationRole('ADMIN'), async (req, res) => {
    const child = await get(db, 'SELECT * FROM organizations WHERE id=? AND parent_organization_id=? AND type=\'LINKED\'', [req.params.id, req.session.user.organizationId]);
    if (!child) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const name = clean(req.body.name, 120);
    if (!name) return fail(res, 400, 'INVALID_ORGANIZATION', 'Informe o nome da empresa.');
    const duplicate = await get(db, 'SELECT id FROM organizations WHERE parent_organization_id=? AND lower(name)=lower(?) AND id<>?', [req.session.user.organizationId, name, child.id]);
    if (duplicate) return fail(res, 409, 'ORGANIZATION_NAME_IN_USE', 'Já existe uma empresa com esse nome.');
    const stamp = nowIso();
    await run(db, 'UPDATE organizations SET name=?, updated_at=? WHERE id=? AND parent_organization_id=?', [name, stamp, child.id, req.session.user.organizationId]);
    await audit(db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION', child.id, 'ORGANIZATION_UPDATED', null, { name, previousName: child.name });
    return ok(res, { organization: await get(db, 'SELECT * FROM organizations WHERE id=?', [child.id]) });
  });
  async function updateChildOrganizationStatus(req, res, status, action) {
    const child = await get(db, 'SELECT * FROM organizations WHERE id=? AND parent_organization_id=? AND type=\'LINKED\'', [req.params.id, req.session.user.organizationId]);
    if (!child) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    if (child.status === 'CANCELLED') return fail(res, 409, 'ORGANIZATION_CANCELLED', 'Esta empresa não está disponível.');
    if (child.status !== status) {
      const stamp = nowIso();
      await run(db, 'UPDATE organizations SET status=?, updated_at=? WHERE id=? AND parent_organization_id=?', [status, stamp, child.id, req.session.user.organizationId]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION', child.id, action, null, { name: child.name, parentOrganizationId: req.session.user.organizationId });
    }
    return ok(res, { organization: await get(db, 'SELECT * FROM organizations WHERE id=?', [child.id]) });
  }
  app.post('/api/org/children/:id/suspend', requireOrganizationRole('ADMIN'), async (req, res) => updateChildOrganizationStatus(req, res, 'SUSPENDED', 'ORGANIZATION_SUSPENDED'));
  app.post('/api/org/children/:id/reactivate', requireOrganizationRole('ADMIN'), async (req, res) => updateChildOrganizationStatus(req, res, 'ACTIVE', 'ORGANIZATION_REACTIVATED'));
  app.delete('/api/org/children/:id', requireOrganizationRole('ADMIN'), async (req, res) => {
    const child = await get(db, 'SELECT * FROM organizations WHERE id=? AND parent_organization_id=? AND type=\'LINKED\'', [req.params.id, req.session.user.organizationId]);
    if (!child) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    if (req.body?.confirm !== true) return fail(res, 400, 'CONFIRMATION_REQUIRED', 'Confirme a exclusão da empresa.');
    const [descendants, licenses, terminals, users, assets, playlists, builds] = await Promise.all([
      get(db, 'SELECT COUNT(*) AS count FROM organizations WHERE parent_organization_id=?', [child.id]),
      get(db, 'SELECT COUNT(*) AS count FROM licenses WHERE owner_organization_id=? OR allocated_organization_id=?', [child.id, child.id]),
      get(db, 'SELECT COUNT(*) AS count FROM terminals WHERE organization_id=?', [child.id]),
      get(db, 'SELECT COUNT(DISTINCT u.id) AS count FROM users u LEFT JOIN memberships m ON m.user_id=u.id WHERE u.organization_id=? OR m.organization_id=?', [child.id, child.id]),
      get(db, 'SELECT COUNT(*) AS count FROM media_assets WHERE organization_id=?', [child.id]),
      get(db, 'SELECT COUNT(*) AS count FROM playlists WHERE organization_id=?', [child.id]),
      get(db, 'SELECT COUNT(*) AS count FROM android_build_jobs WHERE organization_id=?', [child.id])
    ]);
    if ([descendants, licenses, terminals, users, assets, playlists, builds].some((row) => Number(row?.count || 0) > 0)) return fail(res, 409, 'ORGANIZATION_NOT_EMPTY', 'Não é possível excluir uma empresa com usuários, licenças, players ou conteúdos vinculados.');
    await withTransaction(db, async () => {
      await audit(db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION', child.id, 'ORGANIZATION_DELETED', null, { name: child.name, parentOrganizationId: req.session.user.organizationId });
      await run(db, 'DELETE FROM memberships WHERE organization_id=?', [child.id]);
      await run(db, 'DELETE FROM organization_entitlements WHERE organization_id=?', [child.id]);
      await run(db, 'DELETE FROM organization_permissions WHERE organization_id=?', [child.id]);
      await run(db, 'DELETE FROM organizations WHERE id=? AND parent_organization_id=?', [child.id, req.session.user.organizationId]);
    });
    return ok(res, { deleted: true, organizationId: child.id });
  });
  app.post('/api/org/children/:id/allocate', requireOrganizationRole('ADMIN'), async (req, res) => {
    const child = await get(db, 'SELECT * FROM organizations WHERE id=? AND parent_organization_id=?', [req.params.id, req.session.user.organizationId]);
    if (!child) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const licenseIds = Array.isArray(req.body.licenseIds) ? [...new Set(req.body.licenseIds.map((value) => clean(value, 80)).filter(Boolean))] : [];
    const quantity = Number(req.body.quantity);
    if (!licenseIds.length && (!Number.isInteger(quantity) || quantity < 1)) return fail(res, 400, 'LICENSES_REQUIRED', 'Informe uma quantidade de licenças válida.');
    try {
      const allocatedIds = await withTransaction(db, async () => {
        let ids = licenseIds;
        if (!ids.length) {
          const countRow = await get(db, `SELECT COUNT(*) AS available FROM licenses WHERE owner_organization_id=? AND allocated_organization_id=? AND status='AVAILABLE'`, [req.session.user.organizationId, req.session.user.organizationId]);
          const availableCount = Number(countRow?.available || 0);
          if (quantity > availableCount) throw Object.assign(new Error(`Há somente ${availableCount} licença(s) disponível(is) para distribuir.`), { statusCode: 409, code: 'INSUFFICIENT_AVAILABLE_LICENSES' });
          const available = await all(db, `SELECT id FROM licenses WHERE owner_organization_id=? AND allocated_organization_id=? AND status='AVAILABLE' ORDER BY license_number LIMIT ?`, [req.session.user.organizationId, req.session.user.organizationId, quantity]);
          if (available.length !== quantity) throw Object.assign(new Error('A quantidade disponível mudou. Atualize a lista e tente novamente.'), { statusCode: 409, code: 'LICENSE_AVAILABILITY_CHANGED' });
          ids = available.map((license) => license.id);
        }
        for (const licenseId of ids) {
          const license = await get(db, `SELECT id FROM licenses WHERE id=? AND owner_organization_id=? AND allocated_organization_id=? AND status='AVAILABLE'`, [licenseId, req.session.user.organizationId, req.session.user.organizationId]);
          if (!license) throw Object.assign(new Error('Licença indisponível para alocação.'), { statusCode: 409, code: 'LICENSE_UNAVAILABLE' });
          await run(db, `UPDATE licenses SET allocated_organization_id=?, updated_at=? WHERE id=? AND owner_organization_id=? AND allocated_organization_id=? AND status='AVAILABLE'`, [child.id, nowIso(), licenseId, req.session.user.organizationId, req.session.user.organizationId]);
          await audit(db, req.session.user.id, req.session.user.customerId, 'LICENSE', licenseId, 'LICENSE_ALLOCATED', null, { organizationId: child.id });
        }
        return ids;
      });
      return ok(res, { organization: child, quantity: allocatedIds.length, licenseIds: allocatedIds });
    } catch (error) {
      return fail(res, error.statusCode || 500, error.code || 'ALLOCATION_FAILED', error.message);
    }
  });
  app.post('/api/org/children/:id/reclaim', requireOrganizationRole('ADMIN'), async (req, res) => {
    const child = await get(db, 'SELECT * FROM organizations WHERE id=? AND parent_organization_id=?', [req.params.id, req.session.user.organizationId]);
    if (!child) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const quantity = Math.max(0, Math.floor(Number(req.body.quantity || 0)));
    if (!quantity) return fail(res, 400, 'INVALID_QUANTITY', 'Informe a quantidade.');
    const candidates = await all(db, "SELECT l.id,l.status,t.id AS terminal_id,d.device_uuid FROM licenses l LEFT JOIN terminals t ON t.license_id=l.id AND t.status!='INACTIVE' LEFT JOIN devices d ON d.terminal_id=t.id AND d.status='AUTHORIZED' WHERE l.allocated_organization_id=? ORDER BY CASE WHEN l.status='AVAILABLE' THEN 0 ELSE 1 END,l.license_number LIMIT ?", [child.id, quantity]);
    const impact = { licenses: candidates.map((l) => l.id), players: candidates.filter((l) => l.device_uuid).length, terminals: candidates.filter((l) => l.terminal_id).length };
    if (candidates.some((l) => l.status === 'ACTIVE') && req.body.confirm !== true) return ok(res, { preview: true, requiresConfirmation: true, impact });
    if (candidates.length < quantity) return fail(res, 409, 'INSUFFICIENT_LICENSES', 'Licenças insuficientes.');
    await withTransaction(db, async () => { for (const license of candidates) { if (license.status === 'ACTIVE') { await run(db, "UPDATE devices SET status='REVOKED',terminal_id=NULL,updated_at=? WHERE terminal_id IN (SELECT id FROM terminals WHERE license_id=?)", [nowIso(), license.id]); await run(db, "UPDATE terminals SET status='INACTIVE',updated_at=? WHERE license_id=?", [nowIso(), license.id]); } await run(db, "UPDATE licenses SET allocated_organization_id=owner_organization_id,status='AVAILABLE',updated_at=? WHERE id=? AND allocated_organization_id=?", [nowIso(), license.id, child.id]); await audit(db, req.session.user.id, req.session.user.customerId, 'LICENSE', license.id, 'LICENSE_UNALLOCATED', null, { organizationId: child.id, impact }); } });
    return ok(res, { reclaimed: candidates.length, impact });
  });
  app.get('/api/org/licenses', requireOrganizationRole('ADMIN','EDITOR'), async(req,res)=>ok(res,{licenses:await all(db,'SELECT * FROM licenses WHERE allocated_organization_id=? ORDER BY license_number',[req.session.user.organizationId])}));
  app.get('/api/org/entitlements', requireOrganizationRole('ADMIN','EDITOR'), async(req,res)=>ok(res,{entitlements:await all(db,'SELECT feature,enabled FROM organization_entitlements WHERE organization_id=? ORDER BY feature',[req.session.user.organizationId])}));
  app.get('/api/org/permissions', requireOrganizationRole('ADMIN','EDITOR'), async(req,res)=>ok(res,{permissions:await all(db,'SELECT permission,enabled FROM organization_permissions WHERE organization_id=? ORDER BY permission',[req.session.user.organizationId])}));
  app.get('/api/org/audit', requireOrganizationRole('ADMIN','EDITOR'), async(req,res)=>ok(res,{audit:await all(db,'SELECT * FROM audit_logs WHERE customer_id=? AND (metadata LIKE ? OR customer_id=?) ORDER BY created_at DESC LIMIT 100',[req.session.user.customerId,`%${organizationId(req)}%`,req.session.user.customerId])}));
  app.get('/api/org/users', requireOrganizationRole('ADMIN'), async(req,res)=>ok(res,{users:await all(db,`SELECT u.id,u.name,u.email,u.avatar_data,u.status,m.role,m.created_at FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=? ORDER BY u.name`,[req.session.user.organizationId])}));
  app.get('/api/org/users/available', requireOrganizationRole('ADMIN'), async(req,res)=>ok(res,{users:await all(db,`SELECT u.id,u.name,u.email,u.avatar_data FROM users u WHERE u.customer_id=? AND u.role='TENANT_ADMIN' AND u.status='ACTIVE' AND NOT EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=u.id AND m.organization_id=?) ORDER BY u.name COLLATE NOCASE`,[req.session.user.customerId,organizationId(req)])}));
  app.post('/api/org/users/link', requireOrganizationRole('ADMIN'), async(req,res)=>{const org=await get(db,`WITH RECURSIVE tree(id) AS (SELECT id FROM organizations WHERE id=? AND type='CUSTOMER' AND parent_organization_id IS NULL UNION ALL SELECT child.id FROM organizations child JOIN tree parent ON child.parent_organization_id=parent.id WHERE child.status='ACTIVE') SELECT id FROM tree WHERE id=?`,[`customer-${req.session.user.customerId}`,organizationId(req)]);if(!org)return fail(res,403,'ORGANIZATION_FORBIDDEN','A empresa ativa não pertence à conta deste usuário.');const userId=clean(req.body?.userId,100),role=clean(req.body?.role,20).toUpperCase();if(!userId||!['ADMIN','EDITOR'].includes(role))return fail(res,400,'INVALID_MEMBERSHIP','Selecione uma conta e um perfil válido.');const user=await get(db,`SELECT id,name,email,avatar_data,status FROM users WHERE id=? AND customer_id=? AND role='TENANT_ADMIN' AND status='ACTIVE'`,[userId,req.session.user.customerId]);if(!user)return fail(res,404,'USER_NOT_FOUND','Conta ativa não encontrada nesta empresa.');if(await get(db,'SELECT 1 AS linked FROM memberships WHERE user_id=? AND organization_id=?',[userId,organizationId(req)]))return fail(res,409,'MEMBERSHIP_EXISTS','Esta conta já está vinculada à empresa.');const stamp=nowIso();await withTransaction(db,async()=>{await run(db,'INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)',[userId,organizationId(req),role,stamp]);await audit(db,req.session.user.id,req.session.user.customerId,'MEMBERSHIP',userId,'MEMBERSHIP_LINKED',null,{organizationId:organizationId(req),role});});return ok(res,{user:{...user,role,created_at:stamp}});});
  app.patch('/api/org/users/:id', requireOrganizationRole('ADMIN'), async(req,res)=>{const member=await get(db,'SELECT m.*,u.customer_id FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.user_id=? AND m.organization_id=?',[req.params.id,organizationId(req)]);if(!member)return fail(res,404,'USER_NOT_FOUND','Usuário não encontrado.');const role=req.body.role;if(role!==undefined&&!['ADMIN','EDITOR'].includes(role))return fail(res,400,'INVALID_ROLE','Role inválida.');const status=req.body.status;if(status!==undefined&&!['ACTIVE','SUSPENDED'].includes(status))return fail(res,400,'INVALID_STATUS','Status inválido.');await withTransaction(db,async()=>{if(role!==undefined)await run(db,'UPDATE memberships SET role=? WHERE user_id=? AND organization_id=?',[role,req.params.id,organizationId(req)]);if(status!==undefined)await run(db,'UPDATE users SET status=?,updated_at=? WHERE id=?',[status,nowIso(),req.params.id]);await audit(db,req.session.user.id,req.session.user.customerId,'MEMBERSHIP',req.params.id,'MEMBERSHIP_UPDATED',null,{organizationId:organizationId(req),role,status});});return ok(res,{user:await get(db,'SELECT id,name,email,status,organization_id FROM users WHERE id=?',[req.params.id])});});
  app.delete('/api/org/users/:id', requireOrganizationRole('ADMIN'), async(req,res)=>{const orgId=organizationId(req);const member=await get(db,'SELECT m.role,u.status,u.customer_id FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.user_id=? AND m.organization_id=?',[req.params.id,orgId]);if(!member)return fail(res,404,'USER_NOT_FOUND','Usuário não encontrado nesta empresa.');if(req.session.user.id===req.params.id)return fail(res,409,'CANNOT_REMOVE_SELF','Não é possível remover seu próprio acesso.');if(member.role==='ADMIN'&&member.status==='ACTIVE'){const admins=await get(db,"SELECT COUNT(*) AS total FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=? AND m.role='ADMIN' AND u.status='ACTIVE'",[orgId]);if(Number(admins?.total||0)<=1)return fail(res,409,'LAST_ORGANIZATION_ADMIN','A empresa precisa manter pelo menos um administrador ativo.');}await withTransaction(db,async()=>{await run(db,'DELETE FROM memberships WHERE user_id=? AND organization_id=?',[req.params.id,orgId]);await audit(db,req.session.user.id,member.customer_id,'MEMBERSHIP',req.params.id,'MEMBERSHIP_REMOVED',null,{organizationId:orgId});});return ok(res,{removed:true});});
  app.post('/api/org/users', requireOrganizationRole('ADMIN'), async(req,res)=>{const name=clean(req.body.name,120),userEmail=email(req.body.email),role=['ADMIN','EDITOR'].includes(req.body.role)?req.body.role:'EDITOR',invited=!req.body.password,password=invited?crypto.randomBytes(32).toString('base64url'):String(req.body.password);if(!name||!userEmail||password.length<8)return fail(res,400,'INVALID_USER','Nome, e-mail e senha de ao menos 8 caracteres são obrigatórios.');const existing=await get(db,'SELECT id FROM users WHERE email=?',[userEmail]);if(existing)return fail(res,409,'EMAIL_IN_USE','E-mail já utilizado.');const org=await get(db,'SELECT * FROM organizations WHERE id=?',[req.session.user.organizationId]);const userId=id(),stamp=nowIso();await withTransaction(db,async()=>{await run(db,`INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES(?,?,?,?,?,?, 'TENANT_ADMIN','ACTIVE',?,?)`,[userId,org?.parent_organization_id?req.session.user.customerId:req.session.user.customerId,req.session.user.organizationId,name,userEmail,await bcrypt.hash(password,10),stamp,stamp]);await run(db,'INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)',[userId,req.session.user.organizationId,role,stamp]);await audit(db,req.session.user.id,req.session.user.customerId,'MEMBERSHIP',userId,'MEMBERSHIP_CREATED',null,{organizationId:req.session.user.organizationId,role});});return ok(res,{user:await get(db,'SELECT id,name,email,status,organization_id FROM users WHERE id=?',[userId]),...(invited?{accessPath:await accessLinks.issue(userId)}:{})});});
  app.post('/api/org/children/:id/users', requireOrganizationRole('ADMIN'), async(req,res)=>{const child=await get(db,'SELECT * FROM organizations WHERE id=? AND parent_organization_id=?',[req.params.id,req.session.user.organizationId]);if(!child)return fail(res,404,'ORGANIZATION_NOT_FOUND','Empresa não encontrada.');const name=clean(req.body.name,120),userEmail=email(req.body.email),role=['ADMIN','EDITOR'].includes(req.body.role)?req.body.role:'EDITOR',invited=!req.body.password,password=invited?crypto.randomBytes(32).toString('base64url'):String(req.body.password);if(!name||!userEmail||password.length<8)return fail(res,400,'INVALID_USER','Nome, e-mail e senha de ao menos 8 caracteres são obrigatórios.');if(await get(db,'SELECT id FROM users WHERE email=?',[userEmail]))return fail(res,409,'EMAIL_IN_USE','E-mail já utilizado.');const userId=id(),stamp=nowIso();await withTransaction(db,async()=>{await run(db,`INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES(?,?,?,?,?,?, 'TENANT_ADMIN','ACTIVE',?,?)`,[userId,req.session.user.customerId,child.id,name,userEmail,await bcrypt.hash(password,10),stamp,stamp]);await run(db,'INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)',[userId,child.id,role,stamp]);await audit(db,req.session.user.id,req.session.user.customerId,'MEMBERSHIP',userId,'MEMBERSHIP_CREATED',null,{organizationId:child.id,role});});return ok(res,{user:await get(db,'SELECT id,name,email,status,organization_id FROM users WHERE id=?',[userId]),...(invited?{accessPath:await accessLinks.issue(userId)}:{})});});
  app.put('/api/org/children/:id/entitlements', requireOrganizationRole('ADMIN'), async(req,res)=>{const child=await get(db,'SELECT * FROM organizations WHERE id=? AND parent_organization_id=?',[req.params.id,req.session.user.organizationId]);if(!child)return fail(res,404,'ORGANIZATION_NOT_FOUND','Empresa não encontrada.');const feature=clean(req.body.feature,60);const enabled=req.body.enabled===true||req.body.enabled===1;if(!feature)return fail(res,400,'INVALID_FEATURE','Feature inválida.');const parent=await get(db,'SELECT enabled FROM organization_entitlements WHERE organization_id=? AND feature=?',[req.session.user.organizationId,feature]);if(enabled&&!parent?.enabled)return fail(res,403,'ENTITLEMENT_EXCEEDS_PARENT','A empresa filha não pode exceder os módulos do pai.');await run(db,'INSERT INTO organization_entitlements(organization_id,feature,enabled) VALUES(?,?,?) ON CONFLICT(organization_id,feature) DO UPDATE SET enabled=excluded.enabled',[child.id,feature,enabled?1:0]);await audit(db,req.session.user.id,req.session.user.customerId,'ORGANIZATION',child.id,enabled?'ENTITLEMENT_ENABLED':'ENTITLEMENT_DISABLED',null,{feature});return ok(res,{feature,enabled});});
  app.put('/api/org/children/:id/permissions', requireOrganizationRole('ADMIN'), async(req,res)=>{const child=await get(db,'SELECT * FROM organizations WHERE id=? AND parent_organization_id=?',[req.params.id,req.session.user.organizationId]);if(!child)return fail(res,404,'ORGANIZATION_NOT_FOUND','Empresa não encontrada.');const permission=clean(req.body.permission,100);const enabled=req.body.enabled===true||req.body.enabled===1;if(!permission)return fail(res,400,'INVALID_PERMISSION','Permissão inválida.');const parent=await get(db,'SELECT enabled FROM organization_permissions WHERE organization_id=? AND permission=?',[req.session.user.organizationId,permission]);if(enabled&&!parent?.enabled)return fail(res,403,'PERMISSION_EXCEEDS_PARENT','A empresa filha não pode exceder as permissões do pai.');await run(db,'INSERT INTO organization_permissions(organization_id,permission,enabled) VALUES(?,?,?) ON CONFLICT(organization_id,permission) DO UPDATE SET enabled=excluded.enabled',[child.id,permission,enabled?1:0]);await audit(db,req.session.user.id,req.session.user.customerId,'ORGANIZATION',child.id,'PERMISSION_CHANGED',null,{permission,enabled});return ok(res,{permission,enabled});});
  app.post('/api/admin/terminals/:id/deactivate', requireRole('SUPER_ADMIN'), async (req, res) => {
    try {
      const terminal = await deactivateTerminalRecord(db, req.params.id, req.session.user.id, clean(req.body.reason || 'ADMINISTRATIVE', 60));
      if (!terminal) return fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
      return ok(res, { terminal });
    } catch (error) { return fail(res, 500, 'TERMINAL_DEACTIVATE_FAILED', 'Não foi possível desativar a tela.', { detail: error.message }); }
  });
  app.post('/api/admin/terminals/:id/reactivate', requireRole('SUPER_ADMIN'), async (req, res) => {
    const activationCode = clean(req.body.activationCode, 6);
    if (!/^\d{6}$/.test(activationCode)) return fail(res, 400, 'INVALID_ACTIVATION', 'Informe um código de ativação válido.');
    try {
      const customerId = (await get(db, 'SELECT customer_id FROM terminals WHERE id = ?', [req.params.id]))?.customer_id;
      if (!customerId) return fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
      const activation = await reactivateTerminalRecord(db, req.params.id, customerId, req.session.user.id, activationCode);
      return ok(res, { activation, terminal: await getTerminalDetail(db, req.params.id) });
    } catch (error) { return fail(res, error.statusCode || 500, error.code || 'TERMINAL_REACTIVATE_FAILED', error.statusCode ? error.message : 'Não foi possível reativar a tela.', { detail: error.statusCode ? undefined : error.message }); }
  });
  app.get('/api/admin/activations', requireRole('SUPER_ADMIN'), async (req, res) => ok(res, { activations: await all(db, `SELECT a.*, d.status AS device_status, d.customer_id, c.name AS customer_name
    FROM activation_requests a JOIN devices d ON d.device_uuid = a.device_uuid LEFT JOIN customers c ON c.id = d.customer_id
    ORDER BY a.created_at DESC LIMIT 200`) }));
  app.get('/api/admin/audit', requireRole('SUPER_ADMIN'), async (req, res) => {
    const conditions = []; const params = [];
    const customerId = clean(req.query.customerId, 80); const action = clean(req.query.action, 80); const actionGroup = clean(req.query.actionGroup, 40);
    if (customerId) { conditions.push('a.customer_id = ?'); params.push(customerId); }
    if (action) { conditions.push('a.action = ?'); params.push(action); }
    if (actionGroup) {
      const groupActions = AUDIT_ACTION_GROUPS[actionGroup];
      if (!groupActions) return fail(res, 400, 'INVALID_AUDIT_GROUP', 'Categoria de auditoria inválida.');
      conditions.push(`a.action IN (${groupActions.map(() => '?').join(',')})`); params.push(...groupActions);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    return ok(res, { audit: await all(db, `SELECT a.*, u.name AS actor_name, c.name AS customer_name
      FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id LEFT JOIN customers c ON c.id = a.customer_id
      ${where} ORDER BY a.created_at DESC LIMIT 300`, params) });
  });

  app.get('/api/studio/summary', requireTenant, async (req, res) => {
    const customer = await getCustomer(db, tenantId(req));
    const scopeOrganization = await get(db, 'SELECT * FROM organizations WHERE id = ?', [organizationId(req)]);
    const licenseScopeColumn = scopeOrganization?.parent_organization_id ? 'allocated_organization_id' : 'owner_organization_id';
    const counts = await get(db, `SELECT COUNT(*) AS total_licenses,
      SUM(CASE WHEN status = 'ACTIVE' THEN 1 ELSE 0 END) AS used_licenses,
      SUM(CASE WHEN status = 'AVAILABLE' THEN 1 ELSE 0 END) AS available_licenses,
      SUM(CASE WHEN status = 'SUSPENDED' THEN 1 ELSE 0 END) AS suspended_licenses,
      SUM(CASE WHEN status = 'EXPIRED' THEN 1 ELSE 0 END) AS expired_licenses,
      (SELECT COUNT(*) FROM terminals WHERE organization_id = ? AND status = 'ACTIVE') AS active_terminals
      FROM licenses WHERE customer_id = ? AND ${licenseScopeColumn} = ?`, [organizationId(req), customer.id, organizationId(req)]);
    // Cada empresa tem seu próprio ambiente: o armazenamento não inclui o pai
    // nem as subempresas. A troca de empresa precisa iniciar em zero e contar
    // apenas os arquivos pertencentes à empresa atualmente selecionada.
    const storage = await get(db, 'SELECT COALESCE(SUM(size_bytes), 0) AS used_bytes FROM media_assets WHERE organization_id = ?', [organizationId(req)]);
    return ok(res, { customer: scopeOrganization || customer, summary: { ...counts, storage_used_bytes: Number(storage?.used_bytes || 0), storage_limit_bytes: 500 * 1024 * 1024 } });
  });
  // APK genérico: baixa sem login para o endereço ser digitado direto na TV.
  const defaultApkPath = path.resolve(options.defaultApkPath || process.env.TECPLAY_DEFAULT_APK || path.join(__dirname, '..', 'artifacts', 'android', 'default', 'TecPlay.apk'));
  const defaultApkAvailable = () => { try { return fs.statSync(defaultApkPath).isFile(); } catch { return false; } };
  app.get('/download/tecplay.apk', (req, res) => {
    if (!defaultApkAvailable()) return fail(res, 404, 'ARTIFACT_NOT_AVAILABLE', 'APK não disponível.');
    res.type('application/vnd.android.package-archive');
    return res.download(defaultApkPath, 'TecPlay.apk', { dotfiles: 'allow' });
  });
  app.get('/api/studio/default-apk', requireTenant, async (req, res) => ok(res, { available: defaultApkAvailable(), path: '/download/tecplay.apk' }));
  app.get('/api/studio/licenses', requireTenant, async (req, res) => ok(res, { licenses: await all(db, `SELECT l.*, t.name AS terminal_name
    FROM licenses l LEFT JOIN terminals t ON t.license_id = l.id AND t.status != 'INACTIVE'
    WHERE l.customer_id = ? AND l.allocated_organization_id = ? ORDER BY l.license_number`, [tenantId(req), organizationId(req)]) }));
  app.get('/api/studio/licenses/summary', requireTenant, async (req, res) => {
    const summary = await get(db, `SELECT COUNT(*) AS total_licenses,
      COUNT(CASE WHEN status = 'ACTIVE' THEN 1 END) AS used_licenses,
      COUNT(CASE WHEN status = 'AVAILABLE' THEN 1 END) AS available_licenses,
      COUNT(CASE WHEN status = 'SUSPENDED' THEN 1 END) AS suspended_licenses,
      COUNT(CASE WHEN status = 'EXPIRED' THEN 1 END) AS expired_licenses
      FROM licenses WHERE customer_id = ? AND allocated_organization_id = ?`, [tenantId(req), organizationId(req)]);
    return ok(res, { summary: Object.fromEntries(Object.entries(summary || {}).map(([key, value]) => [key, Number(value || 0)])) });
  });
  app.get('/api/studio/licenses/:id', requireTenant, async (req, res) => {
    const license = await getLicenseDetail(db, req.params.id);
    if (!license || license.customer_id !== tenantId(req)) return fail(res, 404, 'LICENSE_NOT_FOUND', 'Licença não encontrada.');
    if (license.allocated_organization_id !== organizationId(req)) return fail(res, 404, 'LICENSE_NOT_FOUND', 'Licença não encontrada.');
    const auditLogs = await all(db, `SELECT a.*, u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
      WHERE a.entity_type = 'LICENSE' AND a.entity_id = ? ORDER BY a.created_at DESC LIMIT 50`, [license.id]);
    return ok(res, { license, audit: auditLogs });
  });
  app.get('/api/studio/terminals', requireTenant, async (req, res) => ok(res, { terminals: addConnectionStatus(await all(db, `SELECT t.*, l.license_number,
    d.device_uuid, d.manufacturer, d.model, d.android_version, d.status AS device_status, d.last_seen_at, d.last_ip_address,
    p.id AS playlist_id, p.name AS playlist_name, ${terminalPreviewFields()}
    FROM terminals t JOIN licenses l ON l.id = t.license_id LEFT JOIN devices d ON d.terminal_id = t.id
    LEFT JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.active=1
    LEFT JOIN playlists p ON p.id=tpa.playlist_id
    WHERE t.customer_id = ? AND t.organization_id = ? ORDER BY t.created_at DESC`, [tenantId(req), organizationId(req)])) }));
  app.get('/api/studio/terminals/:id', requireTenant, async (req, res) => {
    const terminal = await getTerminalDetail(db, req.params.id);
    if (!terminal || terminal.customer_id !== tenantId(req) || terminal.organization_id !== organizationId(req)) return fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
    const auditLogs = await all(db, `SELECT a.*, u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
      WHERE a.entity_type = 'TERMINAL' AND a.entity_id = ? ORDER BY a.created_at DESC LIMIT 50`, [terminal.id]);
    return ok(res, { terminal, audit: auditLogs });
  });
  app.get('/api/studio/activations', requireTenant, async (req, res) => ok(res, { activations: await all(db, `SELECT a.*, d.status AS device_status
    FROM activation_requests a JOIN devices d ON d.device_uuid = a.device_uuid
    WHERE d.customer_id = ? ORDER BY a.created_at DESC LIMIT 100`, [tenantId(req)]) }));
  app.post('/api/studio/activate', requireTenant, activationLimit, async (req, res) => {
    const activationCode = clean(req.body.activationCode, 6);
    const terminalName = clean(req.body.terminalName, 120);
    const licenseId = clean(req.body.licenseId, 80);
    if (!/^\d{6}$/.test(activationCode) || !terminalName || !licenseId) return fail(res, 400, 'INVALID_ACTIVATION', 'Informe o código, a tela e a licença.');
    try {
      const result = await withTransaction(db, async () => {
        const request = await get(db, `SELECT a.*, d.id AS device_id, d.customer_id AS device_customer_id, d.organization_id AS device_organization_id, d.status AS device_status
          FROM activation_requests a JOIN devices d ON d.device_uuid = a.device_uuid WHERE a.activation_code = ?`, [activationCode]);
        if (!request) throw Object.assign(new Error('Código de ativação não encontrado.'), { statusCode: 404, code: 'ACTIVATION_NOT_FOUND' });
        if (request.status !== 'PENDING') throw Object.assign(new Error('Este código já foi utilizado ou cancelado.'), { statusCode: 409, code: 'ACTIVATION_NOT_PENDING' });
        if (Date.parse(request.expires_at) <= Date.now()) {
          await run(db, `UPDATE activation_requests SET status = 'EXPIRED' WHERE id = ?`, [request.id]);
          throw Object.assign(new Error('O código de ativação expirou.'), { statusCode: 409, code: 'ACTIVATION_EXPIRED' });
        }
        if (request.device_customer_id && request.device_customer_id !== tenantId(req)) throw Object.assign(new Error('Este aparelho pertence a outra empresa.'), { statusCode: 403, code: 'TENANT_MISMATCH' });
        const customer = await getCustomer(db, tenantId(req));
        if (!customer || customer.status !== 'ACTIVE') throw Object.assign(new Error('A empresa está suspensa e não pode ativar telas.'), { statusCode: 409, code: 'CUSTOMER_SUSPENDED' });
        const license = await get(db, `SELECT * FROM licenses WHERE id = ? AND customer_id = ? AND allocated_organization_id = ?`, [licenseId, customer.id, organizationId(req)]);
        if (!license || license.status !== 'AVAILABLE' || !isActiveDate(license)) {
          const available = await get(db, `SELECT COUNT(*) AS count FROM licenses WHERE customer_id = ? AND status = 'AVAILABLE' AND (valid_from IS NULL OR valid_from <= ?) AND (valid_until IS NULL OR valid_until > ?)`, [customer.id, nowIso(), nowIso()]);
          if (!Number(available.count)) throw Object.assign(new Error('Limite de licenças atingido: todas as licenças do cliente já estão em uso.'), { statusCode: 409, code: 'LICENSE_CAPACITY' });
          throw Object.assign(new Error('A licença escolhida não está disponível.'), { statusCode: 409, code: 'LICENSE_UNAVAILABLE' });
        }
        const terminalId = id(); const stamp = nowIso();
        await run(db, `INSERT INTO terminals (id, customer_id, organization_id, license_id, name, description, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`, [terminalId, customer.id, request.device_organization_id || license.allocated_organization_id, license.id, terminalName, clean(req.body.description, 300), stamp, stamp]);
        await run(db, `UPDATE licenses SET status = 'ACTIVE', activated_at = ?, updated_at = ? WHERE id = ? AND status = 'AVAILABLE'`, [stamp, stamp, license.id]);
        await run(db, `UPDATE devices SET customer_id = ?, organization_id = ?, terminal_id = ?, status = 'AUTHORIZED', updated_at = ? WHERE id = ?`, [customer.id, license.allocated_organization_id, terminalId, stamp, request.device_id]);
        await run(db, `UPDATE activation_requests SET status = 'ACTIVATED', activated_at = ? WHERE id = ?`, [stamp, request.id]);
        await audit(db, req.session.user.id, customer.id, 'DEVICE', request.device_id, 'DEVICE_ACTIVATED', null, { licenseId: license.id, terminalId });
        await audit(db, req.session.user.id, customer.id, 'TERMINAL', terminalId, 'TERMINAL_CREATED', null, { licenseId: license.id });
        return { terminalId, licenseId: license.id, deviceUuid: request.device_uuid };
      });
      return ok(res, { activation: result, device: await playerState(db, result.deviceUuid) });
    } catch (error) {
      if (error.code === 'ACTIVATION_EXPIRED') await run(db, `UPDATE activation_requests SET status = 'EXPIRED' WHERE activation_code = ? AND status = 'PENDING'`, [activationCode]);
      return fail(res, error.statusCode || 500, error.code || 'ACTIVATION_FAILED', error.statusCode ? error.message : 'Não foi possível ativar a tela.', { detail: error.statusCode ? undefined : error.message });
    }
  });
  app.post('/api/studio/terminals/:id/deactivate', requireTenant, async (req, res) => {
    try {
      const terminal = await get(db, `SELECT id FROM terminals WHERE id = ? AND customer_id = ? AND organization_id = ?`, [req.params.id, tenantId(req), organizationId(req)]);
      if (!terminal) return fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
      return ok(res, { terminal: await deactivateTerminalRecord(db, terminal.id, req.session.user.id, clean(req.body.reason || 'ADMINISTRATIVE', 60)) });
    } catch (error) { return fail(res, 500, 'TERMINAL_DEACTIVATE_FAILED', 'Não foi possível desativar a tela.', { detail: error.message }); }
  });
  app.post('/api/studio/terminals/:id/reactivate', requireTenant, activationLimit, async (req, res) => {
    const activationCode = clean(req.body.activationCode, 6);
    if (!/^\d{6}$/.test(activationCode)) return fail(res, 400, 'INVALID_ACTIVATION', 'Informe um código de ativação válido.');
    try {
      const terminal = await get(db, `SELECT id FROM terminals WHERE id = ? AND customer_id = ? AND organization_id = ?`, [req.params.id, tenantId(req), organizationId(req)]);
      if (!terminal) return fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
      const activation = await reactivateTerminalRecord(db, terminal.id, tenantId(req), req.session.user.id, activationCode);
      return ok(res, { activation, terminal: await getTerminalDetail(db, terminal.id) });
    } catch (error) { return fail(res, error.statusCode || 500, error.code || 'TERMINAL_REACTIVATE_FAILED', error.statusCode ? error.message : 'Não foi possível reativar a tela.', { detail: error.statusCode ? undefined : error.message }); }
  });
  const replaceDeviceHandler = async (req, res) => {
    const activationCode = clean(req.body.activationCode, 6);
    if (!/^\d{6}$/.test(activationCode)) return fail(res, 400, 'INVALID_ACTIVATION', 'Informe um código de ativação válido.');
    try {
      const customerId = req.session.user.role === 'SUPER_ADMIN'
        ? (await get(db, 'SELECT customer_id FROM terminals WHERE id = ?', [req.params.id]))?.customer_id
        : tenantId(req);
      if (!customerId) return fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
      if (req.session.user.role !== 'SUPER_ADMIN' && !(await get(db, 'SELECT id FROM terminals WHERE id=? AND organization_id=?', [req.params.id, organizationId(req)]))) return fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
      const activation = await replaceTerminalDevice(db, req.params.id, customerId, req.session.user.id, activationCode);
      return ok(res, { activation, terminal: await getTerminalDetail(db, req.params.id) });
    } catch (error) { return fail(res, error.statusCode || 500, error.code || 'DEVICE_REPLACEMENT_FAILED', error.statusCode ? error.message : 'Não foi possível substituir o aparelho.', { detail: error.statusCode ? undefined : error.message }); }
  };
  app.post('/api/studio/terminals/:id/replace-device', requireTenant, activationLimit, replaceDeviceHandler);
  app.post('/api/admin/terminals/:id/replace-device', requireRole('SUPER_ADMIN'), replaceDeviceHandler);

  app.post('/api/player/register', async (req, res) => {
    const manufacturer = clean(req.body.manufacturer || 'Genérico', 80);
    const model = clean(req.body.model || 'Dispositivo local', 100);
    const androidVersion = clean(req.body.androidVersion || '14', 30);
    const appVersion = clean(req.body.appVersion || '0.1.0-simulator', 40);
    const requestedUuid = clean(req.body.deviceUuid, 80);
    try {
      const result = await withTransaction(db, async () => {
        let device = requestedUuid ? await get(db, 'SELECT * FROM devices WHERE device_uuid = ?', [requestedUuid]) : null;
        const credential = await deviceAuth.registrationCredential(req, device);
        if (!credential.allowed) return { rejected: true };
        if (!device) {
          device = { id: id(), device_uuid: requestedUuid || crypto.randomUUID(), manufacturer, model, android_version: androidVersion, app_version: appVersion };
          await run(db, `INSERT INTO devices (id, device_uuid, manufacturer, model, android_version, app_version, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`, [device.id, device.device_uuid, manufacturer, model, androidVersion, appVersion, nowIso(), nowIso()]);
        } else {
          await run(db, `UPDATE devices SET manufacturer = ?, model = ?, android_version = ?, app_version = ?, updated_at = ? WHERE id = ?`, [manufacturer, model, androidVersion, appVersion, nowIso(), device.id]);
        }
        const issued = credential.issue ? { deviceSecret: await deviceAuth.issueSecret(device.id) } : {};
        if (device.status === 'AUTHORIZED') return { deviceUuid: device.device_uuid, activation: null, ...issued };
        const activation = await createActivation(db, device);
        await audit(db, null, device.customer_id, 'ACTIVATION_REQUEST', device.id, 'ACTIVATION_REQUEST_CREATED', null, { deviceUuid: device.device_uuid });
        return { deviceUuid: device.device_uuid, activation, ...issued };
      });
      if (result.rejected) return fail(res, 401, 'DEVICE_AUTH_REQUIRED', 'Credencial do aparelho ausente ou inválida.');
      return ok(res, { ...result, state: await playerState(db, result.deviceUuid) });
    } catch (error) { return fail(res, 500, 'PLAYER_REGISTER_FAILED', 'Não foi possível registrar o aparelho.', { detail: error.message }); }
  });
  app.get('/api/player/activation/:deviceUuid', deviceAuth.requireDevice, async (req, res) => {
    const state = await playerState(db, clean(req.params.deviceUuid, 80));
    if (!state) return fail(res, 404, 'DEVICE_NOT_FOUND', 'Aparelho não encontrado.');
    return ok(res, { state });
  });
  app.post('/api/player/heartbeat', deviceAuth.requireDevice, async (req, res) => {
    const deviceUuid = clean(req.body.deviceUuid, 80);
    const device = await get(db, 'SELECT * FROM devices WHERE device_uuid = ?', [deviceUuid]);
    if (!device) return fail(res, 404, 'DEVICE_NOT_FOUND', 'Aparelho não encontrado.');
    await run(db, `UPDATE devices SET app_version = ?, manufacturer = ?, model = ?, android_version = ?, last_seen_at = ?, last_ip_address = ?, updated_at = ? WHERE device_uuid = ?`,
      [clean(req.body.appVersion || device.app_version, 40), clean(req.body.manufacturer || device.manufacturer, 80), clean(req.body.model || device.model, 100), clean(req.body.androidVersion || device.android_version, 30), nowIso(), requestIpAddress(req), nowIso(), deviceUuid]);
    const state = await playerState(db, deviceUuid);
    return ok(res, { authorization: state.status, reason: state.reason, state });
  });

  app.post('/api/admin/organizations/:orgId/android-builds', requireRole('SUPER_ADMIN'), async (req, res) => {
    const org = await whiteLabelOrganization(req, res); if (!org || res.headersSent) return;
    const profile = await get(db, 'SELECT * FROM white_label_profiles WHERE organization_id = ?', [org.id]);
    if (!profile) return fail(res, 409, 'WHITE_LABEL_REQUIRED', 'Salve o perfil White Label antes de gerar o APK.');
    const versionCode = Number(profile.version_code);
    if (!Number.isInteger(versionCode) || versionCode < 1) return fail(res, 400, 'INVALID_VERSION_CODE', 'Version code inválido.');
    const applicationId = clean(profile.application_id, 160);
    if (!validApplicationId(applicationId)) return fail(res, 400, 'INVALID_APPLICATION_ID', 'Application ID inválido.');
    try {
      const job = await serializeBuildCreation(() => withTransaction(db, async () => {
        const regenerate = req.body?.regenerate === true;
        const active = await get(db, "SELECT id FROM android_build_jobs WHERE application_id=? AND version_code=? AND status IN ('QUEUED','BUILDING')", [applicationId, versionCode]);
        if (active) throw Object.assign(new Error('Já existe um build em andamento para este applicationId e versionCode.'), { statusCode: 409, code: 'BUILD_ALREADY_IN_PROGRESS' });
        const completed = await all(db, "SELECT * FROM android_build_jobs WHERE organization_id=? AND application_id=? AND version_code=? AND status='SUCCESS' ORDER BY created_at DESC", [org.id, applicationId, versionCode]);
        if (!regenerate && completed.some(job => buildMatchesProfile(job, org, profile))) throw Object.assign(new Error('Já existe uma versão SUCCESS para esta configuração.'), { statusCode: 409, code: 'BUILD_ALREADY_EXISTS' });
        const snapshot = whiteLabelBuildSnapshot(org, profile, req.session.user.id);
        const jobId = id(), createdAt = nowIso();
        await run(db, `INSERT INTO android_build_jobs(id,organization_id,white_label_profile_id,status,application_id,display_name,version_name,version_code,core_version,snapshot_json,created_by_user_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, [jobId, org.id, profile.id, 'QUEUED', applicationId, profile.display_name, profile.version_name, versionCode, '0.1.0', JSON.stringify(snapshot), req.session.user.id, createdAt]);
        await audit(db, req.session.user.id, req.session.user.customerId, 'ANDROID_BUILD', org.id, 'ANDROID_BUILD_QUEUED', null, { jobId, applicationId, versionName: profile.version_name, versionCode });
        return get(db, 'SELECT * FROM android_build_jobs WHERE id=?', [jobId]);
      }));
      if (app.locals.buildWorker) app.locals.buildWorker.pump();
      return ok(res, { job });
    } catch (error) {
      if (error.statusCode) return fail(res, error.statusCode, error.code, error.message);
      return fail(res, 500, 'BUILD_CREATE_FAILED', 'Não foi possível criar a versão do aplicativo.');
    }
  });
  app.delete('/api/admin/organizations/:orgId/android-builds/:buildId', requireRole('SUPER_ADMIN'), async (req, res) => {
    const org = await whiteLabelOrganization(req, res); if (!org || res.headersSent) return;
    const buildId = clean(req.params.buildId, 100);
    const job = await get(db, 'SELECT * FROM android_build_jobs WHERE id=? AND organization_id=?', [buildId, org.id]);
    if (!job) return fail(res, 404, 'BUILD_NOT_FOUND', 'Tentativa de build não encontrada.');
    if (!['FAILED', 'SUCCESS'].includes(job.status)) return fail(res, 409, 'BUILD_DELETE_FORBIDDEN', 'Versões em andamento não podem ser excluídas.');
    const artifactsRoot = path.resolve(path.join(__dirname, '..', 'artifacts', 'android'));
    const logsRoot = path.join(artifactsRoot, 'logs');
    const artifactPath = job.artifact_path ? path.resolve(job.artifact_path) : null;
    const logPath = job.build_log_path ? path.resolve(job.build_log_path) : null;
    const workPath = path.join(artifactsRoot, '.work', job.id);
    const safeArtifactPath = artifactPath && artifactPath.startsWith(`${artifactsRoot}${path.sep}`) ? artifactPath : null;
    const safeLogPath = logPath && logPath.startsWith(`${logsRoot}${path.sep}`) ? logPath : null;
    await withTransaction(db, async () => {
      await run(db, "DELETE FROM android_build_jobs WHERE id=? AND organization_id=? AND status IN ('FAILED','SUCCESS')", [job.id, org.id]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'ANDROID_BUILD', org.id, 'ANDROID_BUILD_DELETED', null, { jobId: job.id, status: job.status });
    });
    if (safeArtifactPath) await fs.promises.rm(safeArtifactPath, { force: true }).catch(() => {});
    if (safeLogPath) await fs.promises.rm(safeLogPath, { force: true }).catch(() => {});
    if (workPath.startsWith(`${artifactsRoot}${path.sep}`)) await fs.promises.rm(workPath, { recursive: true, force: true }).catch(() => {});
    return ok(res, { deleted: true, jobId: job.id });
  });
  async function queueTenantAndroidBuild(req, res) {
    const org = req.whiteLabelOrganization;
    const profile = await get(db, 'SELECT * FROM white_label_profiles WHERE organization_id = ?', [org.id]);
    if (!profile) return fail(res, 409, 'WHITE_LABEL_REQUIRED', 'Salve o perfil White Label antes de gerar o APK.');
    const versionCode = Number(profile.version_code), applicationId = clean(profile.application_id, 160);
    if (!Number.isInteger(versionCode) || versionCode < 1) return fail(res, 400, 'INVALID_VERSION_CODE', 'Version code inválido.');
    if (!validApplicationId(applicationId)) return fail(res, 400, 'INVALID_APPLICATION_ID', 'Application ID inválido.');
    try {
      const job = await serializeBuildCreation(() => withTransaction(db, async () => {
        const regenerate = req.body?.regenerate === true;
        const active = await get(db, "SELECT id FROM android_build_jobs WHERE application_id=? AND version_code=? AND status IN ('QUEUED','BUILDING')", [applicationId, versionCode]);
        if (active) throw Object.assign(new Error('Já existe um build em andamento para este applicationId e versionCode.'), { statusCode: 409, code: 'BUILD_ALREADY_IN_PROGRESS' });
        const completed = await all(db, "SELECT * FROM android_build_jobs WHERE organization_id=? AND application_id=? AND version_code=? AND status='SUCCESS' ORDER BY created_at DESC", [org.id, applicationId, versionCode]);
        if (!regenerate && completed.some(job => buildMatchesProfile(job, org, profile))) throw Object.assign(new Error('Já existe uma versão SUCCESS para esta configuração.'), { statusCode: 409, code: 'BUILD_ALREADY_EXISTS' });
        const snapshot = whiteLabelBuildSnapshot(org, profile, req.session.user.id), jobId = id(), createdAt = nowIso();
        await run(db, `INSERT INTO android_build_jobs(id,organization_id,white_label_profile_id,status,application_id,display_name,version_name,version_code,core_version,snapshot_json,created_by_user_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, [jobId, org.id, profile.id, 'QUEUED', applicationId, profile.display_name, profile.version_name, versionCode, '0.1.0', JSON.stringify(snapshot), req.session.user.id, createdAt]);
        await audit(db, req.session.user.id, req.session.user.customerId, 'ANDROID_BUILD', org.id, 'ANDROID_BUILD_QUEUED', null, { jobId, applicationId, versionName: profile.version_name, versionCode });
        return get(db, 'SELECT * FROM android_build_jobs WHERE id=?', [jobId]);
      }));
      if (app.locals.buildWorker) app.locals.buildWorker.pump();
      return ok(res, { job });
    } catch (error) {
      if (error.statusCode) return fail(res, error.statusCode, error.code, error.message);
      return fail(res, 500, 'BUILD_CREATE_FAILED', 'Não foi possível criar a versão do aplicativo.');
    }
  }
  app.get('/api/studio/android-builds', requireTenantOrganizationAdmin, async (req, res) => {
    const org = req.whiteLabelOrganization, profile = await get(db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
    const builds = await all(db, 'SELECT * FROM android_build_jobs WHERE organization_id=? ORDER BY created_at DESC', [org.id]);
    return ok(res, { builds: builds.map(job => ({ ...job, is_current: buildMatchesProfile(job, org, profile), error_summary: publicBuildErrorSummary(job.error_summary) })) });
  });
  app.post('/api/studio/android-builds', requireTenantOrganizationAdmin, queueTenantAndroidBuild);
  app.delete('/api/studio/android-builds/:buildId', requireTenantOrganizationAdmin, async (req, res) => {
    const org = req.whiteLabelOrganization;
    const job = await get(db, 'SELECT * FROM android_build_jobs WHERE id=? AND organization_id=?', [clean(req.params.buildId, 100), org.id]);
    if (!job) return fail(res, 404, 'BUILD_NOT_FOUND', 'Tentativa de build não encontrada.');
    if (!['FAILED', 'SUCCESS'].includes(job.status)) return fail(res, 409, 'BUILD_DELETE_FORBIDDEN', 'Versões em andamento não podem ser excluídas.');
    const artifactsRoot = path.resolve(path.join(__dirname, '..', 'artifacts', 'android'));
    const logsRoot = path.join(artifactsRoot, 'logs');
    const artifactPath = job.artifact_path ? path.resolve(job.artifact_path) : null;
    const logPath = job.build_log_path ? path.resolve(job.build_log_path) : null;
    const workPath = path.join(artifactsRoot, '.work', job.id);
    const safeArtifactPath = artifactPath && artifactPath.startsWith(`${artifactsRoot}${path.sep}`) ? artifactPath : null;
    const safeLogPath = logPath && logPath.startsWith(`${logsRoot}${path.sep}`) ? logPath : null;
    await withTransaction(db, async () => {
      await run(db, "DELETE FROM android_build_jobs WHERE id=? AND organization_id=? AND status IN ('FAILED','SUCCESS')", [job.id, org.id]);
      await audit(db, req.session.user.id, req.session.user.customerId, 'ANDROID_BUILD', org.id, 'ANDROID_BUILD_DELETED', null, { jobId: job.id, status: job.status });
    });
    if (safeArtifactPath) await fs.promises.rm(safeArtifactPath, { force: true }).catch(() => {});
    if (safeLogPath) await fs.promises.rm(safeLogPath, { force: true }).catch(() => {});
    if (workPath.startsWith(`${artifactsRoot}${path.sep}`)) await fs.promises.rm(workPath, { recursive: true, force: true }).catch(() => {});
    return ok(res, { deleted: true, jobId: job.id });
  });
  app.get('/api/studio/android-builds/:id', requireTenantOrganizationAdmin, async (req, res) => {
    const job = await get(db, 'SELECT * FROM android_build_jobs WHERE id=? AND organization_id=?', [clean(req.params.id, 100), req.whiteLabelOrganization.id]);
    if (!job) return fail(res, 404, 'BUILD_NOT_FOUND', 'Build não encontrado.');
    return ok(res, { job: { ...job, error_summary: publicBuildErrorSummary(job.error_summary) } });
  });
  app.get('/api/studio/android-builds/:id/download', requireTenantOrganizationAdmin, async (req, res) => {
    const job = await get(db, 'SELECT * FROM android_build_jobs WHERE id=? AND organization_id=?', [clean(req.params.id, 100), req.whiteLabelOrganization.id]);
    if (!job || job.status !== 'SUCCESS' || !job.artifact_path) return fail(res, 404, 'ARTIFACT_NOT_AVAILABLE', 'APK não disponível.');
    const base = path.resolve(path.join(__dirname, '..', 'artifacts', 'android')), artifact = path.resolve(job.artifact_path);
    if (!artifact.startsWith(base + path.sep) || !fs.existsSync(artifact)) return fail(res, 404, 'ARTIFACT_NOT_AVAILABLE', 'APK não disponível.');
    await audit(db, req.session.user.id, req.session.user.customerId, 'ANDROID_BUILD', job.organization_id, 'ANDROID_APK_DOWNLOADED', null, { jobId: job.id });
    return res.download(artifact, job.artifact_filename, { dotfiles: 'allow' });
  });
  app.get('/api/admin/android-builds/:id', requireRole('SUPER_ADMIN'), async (req,res)=>{const job=await get(db,'SELECT * FROM android_build_jobs WHERE id=?',[clean(req.params.id,100)]);if(!job)return fail(res,404,'BUILD_NOT_FOUND','Build não encontrado.');return ok(res,{job:{...job,error_summary:publicBuildErrorSummary(job.error_summary)}});});
  app.get('/api/admin/android-builds/:id/download', requireRole('SUPER_ADMIN'), async(req,res)=>{const job=await get(db,'SELECT * FROM android_build_jobs WHERE id=?',[clean(req.params.id,100)]);if(!job||job.status!=='SUCCESS'||!job.artifact_path)return fail(res,404,'ARTIFACT_NOT_AVAILABLE','APK não disponível.');const base=path.resolve(path.join(__dirname,'..','artifacts','android'));const artifact=path.resolve(job.artifact_path);if(!artifact.startsWith(base+path.sep)||!fs.existsSync(artifact))return fail(res,404,'ARTIFACT_NOT_AVAILABLE','APK não disponível.');await audit(db,req.session.user.id,req.session.user.customerId,'ANDROID_BUILD',job.organization_id,'ANDROID_APK_DOWNLOADED',null,{jobId:job.id});return res.download(artifact,job.artifact_filename,{dotfiles:'allow'});});

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    console.error('[TechPlay][HTTP]', error);
    return fail(res, 500, 'INTERNAL_ERROR', 'Erro interno local.');
  });
  const buildWorker = createBuildWorker(db); app.locals.buildWorker = buildWorker; await buildWorker.start();
  let domainVerificationTimer = null;
  let domainVerificationRunning = false;
  const refreshPendingOrganizationDomains = async () => {
    if (domainVerificationRunning) return;
    domainVerificationRunning = true;
    try {
      const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
      const domains = await all(db, `SELECT od.*,o.status AS organization_status FROM organization_domains od
        JOIN organizations o ON o.id=od.organization_id WHERE o.status='ACTIVE'
        AND (od.last_checked_at IS NULL OR od.last_checked_at<? OR od.status<>'VERIFIED')
        ORDER BY COALESCE(od.last_checked_at,'') ASC LIMIT 25`, [staleBefore]);
      for (const domain of domains) {
        if (isPlatformManagedSubdomain(domain.hostname)) continue;
        const checkedAt = nowIso();
        const result = await verifyOrganizationDomain(domain);
        await run(db, `UPDATE organization_domains SET status=?,last_error=?,verified_at=?,last_checked_at=?,updated_at=? WHERE id=?`, [
          result.status, result.lastError, result.status === 'VERIFIED' ? checkedAt : null, checkedAt, checkedAt, domain.id
        ]);
      }
    } catch (error) {
      console.error('[TechPlay][DOMAIN_AUTO_VERIFY]', error);
    } finally {
      domainVerificationRunning = false;
    }
  };
  if (process.env.NODE_ENV === 'production' && options.domainAutoVerify !== false) {
    domainVerificationTimer = setInterval(() => void refreshPendingOrganizationDomains(), 60_000);
    domainVerificationTimer.unref?.();
    void refreshPendingOrganizationDomains();
  }
  return {
    app,
    db,
    close: async () => {
      if (domainVerificationTimer) clearInterval(domainVerificationTimer);
      if (sessionStore?.db?.close) await new Promise((resolve, reject) => sessionStore.db.close((error) => error ? reject(error) : resolve()));
      await closeDatabase(db);
    }
  };
}

async function start() {
  const { app } = await createApp({ seed: false });
  app.listen(PORT, HOST, () => console.log(`[TechPlay] http://${HOST}:${PORT}`));
}

if (require.main === module) start().catch((error) => { console.error('[TechPlay][Startup]', error); process.exitCode = 1; });

module.exports = { ACTIVATION_TTL_MS, createApp, playerState };

'use strict';

const crypto = require('node:crypto');
const rateLimit = require('express-rate-limit');
const { get, all, run, nowIso } = require('./db');
const { requireActiveOrganization } = require('./shared/access-control');
const { definitions: campaignTools, scopesOf, executeCampaign } = require('./mcp-campaigns');
const operations = require('./mcp-operations');
const organizationTools = require('./mcp-organizations');
const managementTools = require('./mcp-management');
const mcpAccess = require('./mcp-access');
const { playerState } = require('./shared/terminals');

const COMMANDS = Object.freeze(['status', 'memory', 'storage', 'network', 'refresh']);
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const safeId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value) ? value : '';
const numericFields = ['uptimeSeconds', 'processCpuPercent', 'memoryTotalBytes', 'memoryAvailableBytes',
  'heapUsedBytes', 'storageTotalBytes', 'storageAvailableBytes', 'rxBytes', 'txBytes'];
function diagnostics(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const key of numericFields) {
    const value = input[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER) out[key] = value;
  }
  if (['WIFI', 'ETHERNET', 'CELLULAR', 'VPN', 'OTHER', 'OFFLINE'].includes(input.network)) out.network = input.network;
  for (const key of ['networkInternet', 'networkValidated', 'networkCaptivePortal']) {
    if (typeof input[key] === 'boolean') out[key] = input[key];
  }
  if (['landscape', 'portrait'].includes(input.orientation)) out.orientation = input.orientation;
  if (typeof input.playing === 'boolean') out.playing = input.playing;
  return out;
}
function deviceMatches(secret, stored) {
  if (!secret || typeof stored !== 'string' || !/^[a-f0-9]{64}$/.test(stored)) return false;
  return crypto.timingSafeEqual(Buffer.from(hash(secret), 'hex'), Buffer.from(stored, 'hex'));
}
function sameOrigin(req) {
  if (!req.get('origin')) return true;
  try { return new URL(req.get('origin')).host === req.get('host'); } catch { return false; }
}
function registerRemoteTools(ctx) {
  const { app, db } = ctx;
  const { mediaStoragePath, isRemoteMediaAsset, mediaExtension } = require('./shared/media-files');
  const fs = require('node:fs'), path = require('node:path');
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const previewBase = '/api/organizations/:orgId/mcp-preview/:campaignId';
  const previewAccess = (req, res, next) => {
    if (req.session?.user?.role !== 'SUPER_ADMIN' && req.session?.user && ctx.organizationId(req) === req.params.orgId)
      return ctx.playlistViewer(req, res, next);
    return ctx.organizationPathMiddleware()(req, res, next);
  };
  app.get(previewBase, previewAccess, async (req, res) => {
    const { orgId, campaignId } = req.params;
    const p = await ctx.playlistDetail(orgId, campaignId);
    if (!p) return rejectPreview(res);
    const prefix = '/api/organizations/' + encodeURIComponent(orgId) + '/mcp-preview/' + encodeURIComponent(campaignId) + '/media/';
    const media = i => {
      const src = prefix + encodeURIComponent(i.media_asset_id);
      const label = escapeHtml(i.original_filename);
      return i.source_type !== 'UPLOAD' ? '<p>' + label + ' · prévia remota indisponível</p>' :
        i.media_type === 'IMAGE' ? '<img src="' + src + '" alt="' + label + '">' :
        i.media_type === 'VIDEO' ? '<video controls preload="metadata" src="' + src + '"></video>' :
        i.media_type === 'AUDIO' ? '<audio controls src="' + src + '"></audio>' : '<p>' + label + '</p>';
    };
    const zones = p.frame?.config?.zones || [];
    const frame = zones.length ? '<section class="frame">' + zones.filter(z => [z.x,z.y,z.width,z.height].every(n => Number.isFinite(n) && n >= 0 && n <= 100)).map(z => {
      const item = p.items.find(i => (i.zone_id || 'main') === z.id);
      return '<div class="zone" style="left:' + z.x + '%;top:' + z.y + '%;width:' + z.width + '%;height:' + z.height + '%">' + (item ? media(item) : escapeHtml(z.label)) + '</div>';
    }).join('') + '</section>' : '';
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'" });
    return res.type('html').send('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Prévia da campanha</title><style>body{font:16px system-ui;background:#eef2f6;color:#16324b;margin:2rem}main{max-width:1000px;margin:auto}img,video{max-width:100%;max-height:300px;object-fit:contain}.frame{position:relative;aspect-ratio:16/9;background:#142639;overflow:hidden}.zone{position:absolute;overflow:hidden;display:grid;place-items:center;color:white;border:1px solid #64748b}.zone img,.zone video{width:100%;height:100%;object-fit:contain}li{margin:1rem 0}</style><main><h1>' + escapeHtml(p.name) + '</h1><p>Prévia visual · a programação determina a reprodução efetiva.</p>' + frame + '<ol>' + p.items.map(i => '<li>' + media(i) + '<p>' + escapeHtml(i.original_filename) + '</p></li>').join('') + '</ol></main></html>');
  });
  function rejectPreview(res) { return res.status(404).end(); }
  app.get(previewBase + '/media/:assetId', previewAccess, async (req, res) => {
    const asset = await get(db, `SELECT m.* FROM media_assets m JOIN playlist_items i ON i.media_asset_id=m.id
      JOIN playlists p ON p.id=i.playlist_id WHERE m.id=? AND m.organization_id=? AND p.id=? AND p.organization_id=? LIMIT 1`,
      [req.params.assetId, req.params.orgId, req.params.campaignId, req.params.orgId]);
    if (!asset || isRemoteMediaAsset(asset)) return rejectPreview(res);
    const file = mediaStoragePath(asset.storage_key);
    if (!file || !fs.existsSync(file)) return rejectPreview(res);
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    return res.type(mediaExtension(asset.mime_type) ? asset.mime_type : 'application/octet-stream').sendFile(path.basename(file), { root: path.dirname(file) });
  });
  const limit = rateLimit({ windowMs: 60_000, limit: 180, standardHeaders: true, legacyHeaders: false });
  const deviceIngressLimit = rateLimit({ windowMs: 60_000, limit: 3000, standardHeaders: true, legacyHeaders: false });
  const deviceLimit = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false,
    keyGenerator: req => req.remoteTerminalId });
  const reject = (res, status, code) => res.status(status).json({ success: false, code });
  const admin = async (req, res, next) => {
    const user = req.session?.user;
    if (!user) return reject(res, 401, 'AUTH_REQUIRED');
    if (!sameOrigin(req) || (req.method !== 'GET' && !req.is('application/json'))) return reject(res, 403, 'FORBIDDEN');
    if (user.role !== 'SUPER_ADMIN') {
      if (user.role !== 'TENANT_ADMIN' || (user.organizationRole || 'ADMIN') !== 'ADMIN' ||
          ctx.organizationId(req) !== req.params.orgId) return reject(res, 403, 'FORBIDDEN');
      if (!await requireActiveOrganization(req, res)) return;
    }
    const org = await get(db, "SELECT id FROM organizations WHERE id=? AND status='ACTIVE'", [req.params.orgId]);
    if (!org) return reject(res, 404, 'ORGANIZATION_NOT_FOUND');
    next();
  };
  const screen = async (org, id) => get(db, `SELECT t.id,t.name FROM terminals t WHERE t.id=? AND t.organization_id=? AND t.status='ACTIVE'`, [id, org]);
  const device = async (req, res, next) => {
    const uuid = safeId(req.body?.deviceUuid);
    const match = /^Device ([A-Za-z0-9_-]{43})$/.exec(req.get('authorization') || '');
    const row = uuid && match && await get(db, `SELECT d.terminal_id,d.secret_hash FROM devices d
      JOIN terminals t ON t.id=d.terminal_id JOIN organizations o ON o.id=t.organization_id
      WHERE d.device_uuid=? AND d.status='AUTHORIZED' AND t.status='ACTIVE' AND o.status='ACTIVE'`, [uuid]);
    if (!row || !deviceMatches(match[1], row.secret_hash)) return reject(res, 401, 'DEVICE_AUTH_REQUIRED');
    const state = await playerState(db, uuid);
    if (state?.status !== 'AUTHORIZED' || state.license?.status !== 'ACTIVE') return reject(res, 401, 'DEVICE_AUTH_REQUIRED');
    req.remoteTerminalId = row.terminal_id;
    next();
  };
  app.post('/api/player/remote/poll', deviceIngressLimit, device, deviceLimit, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const id = req.remoteTerminalId;
    const settings = await get(db, 'SELECT enabled FROM remote_device_settings WHERE terminal_id=?', [id]);
    if (!settings?.enabled) return res.json({ enabled: false });
    if (req.body.telemetry && typeof req.body.telemetry === 'object') {
      const payload = JSON.stringify(diagnostics(req.body.telemetry)), stamp = nowIso();
      await run(db, 'UPDATE remote_device_settings SET telemetry_json=?,reported_at=? WHERE terminal_id=? AND enabled=1', [payload, stamp, id]);
      await run(db, `INSERT INTO remote_device_samples(terminal_id,telemetry_json,reported_at)
        SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM remote_device_settings WHERE terminal_id=? AND enabled=1)`, [id, payload, stamp, id]);
      await run(db, 'DELETE FROM remote_device_samples WHERE terminal_id=? AND reported_at<?', [id, new Date(Date.now() - 300_000).toISOString()]);
      await run(db, `DELETE FROM remote_device_samples WHERE terminal_id=? AND id NOT IN
        (SELECT id FROM remote_device_samples WHERE terminal_id=? ORDER BY id DESC LIMIT 40)`, [id, id]);
    }
    const command = await get(db, `SELECT id,command FROM remote_device_commands WHERE terminal_id=? AND status='PENDING'
      AND expires_at>? ORDER BY created_at LIMIT 1`, [id, nowIso()]);
    if (command) {
      const claimed = await run(db, "UPDATE remote_device_commands SET status='DISPATCHED',dispatched_at=? WHERE id=? AND status='PENDING' AND expires_at>? AND EXISTS (SELECT 1 FROM remote_device_settings WHERE terminal_id=? AND enabled=1)",
        [nowIso(), command.id, nowIso(), id]);
      if (claimed.changes) return res.json({ enabled: true, command });
    }
    return res.json({ enabled: true });
  });
  app.post('/api/player/remote/result', deviceIngressLimit, device, deviceLimit, async (req, res) => {
    const id = safeId(req.body.commandId);
    const result = JSON.stringify(diagnostics(req.body.telemetry));
    const updated = await run(db, `UPDATE remote_device_commands SET status='COMPLETED',result_json=?,completed_at=?
      WHERE id=? AND terminal_id=? AND status='DISPATCHED' AND expires_at>?
      AND EXISTS (SELECT 1 FROM remote_device_settings WHERE terminal_id=? AND enabled=1)`,
    [result, nowIso(), id, req.remoteTerminalId, nowIso(), req.remoteTerminalId]);
    return res.status(updated.changes ? 200 : 404).json({ success: !!updated.changes });
  });
  const base = '/api/remote/organizations/:orgId';
  app.get(base + '/screens/:id', admin, async (req, res) => {
    const terminal = await screen(req.params.orgId, req.params.id);
    if (!terminal) return reject(res, 404, 'SCREEN_NOT_FOUND');
    const settings = await get(db, 'SELECT * FROM remote_device_settings WHERE terminal_id=?', [terminal.id]);
    const commands = await all(db, `SELECT id,command,status,result_json,created_at,expires_at FROM remote_device_commands
      WHERE terminal_id=? ORDER BY created_at DESC LIMIT 20`, [terminal.id]);
    const samples = settings?.enabled ? await all(db, `SELECT telemetry_json,reported_at FROM remote_device_samples
      WHERE terminal_id=? AND reported_at>? ORDER BY id DESC LIMIT 40`, [terminal.id, new Date(Date.now() - 300_000).toISOString()]) : [];
    res.set('Cache-Control', 'no-store').json({ terminal, enabled: !!settings?.enabled,
      telemetry: settings?.telemetry_json ? JSON.parse(settings.telemetry_json) : null, reportedAt: settings?.reported_at || null,
      samples: samples.reverse().map(s => ({ at: s.reported_at, telemetry: JSON.parse(s.telemetry_json) })),
      commands: commands.map(c => ({ ...c, result: c.result_json ? JSON.parse(c.result_json) : null, result_json: undefined })) });
  });
  app.post(base + '/screens/:id/settings', admin, async (req, res) => {
    const terminal = await screen(req.params.orgId, req.params.id);
    if (!terminal) return reject(res, 404, 'SCREEN_NOT_FOUND');
    if (typeof req.body.enabled !== 'boolean') return reject(res, 400, 'INVALID_SETTING');
    await run(db, `INSERT INTO remote_device_settings(terminal_id,enabled) VALUES(?,?)
      ON CONFLICT(terminal_id) DO UPDATE SET enabled=excluded.enabled,
      telemetry_json=CASE WHEN excluded.enabled=0 THEN NULL ELSE telemetry_json END,
      reported_at=CASE WHEN excluded.enabled=0 THEN NULL ELSE reported_at END`, [terminal.id, Number(req.body.enabled)]);
    if (!req.body.enabled) {
      await run(db, "UPDATE remote_device_commands SET status='CANCELLED' WHERE terminal_id=? AND status IN ('PENDING','DISPATCHED')", [terminal.id]);
      await run(db, 'UPDATE remote_device_commands SET result_json=NULL WHERE terminal_id=?', [terminal.id]);
      await run(db, 'DELETE FROM remote_device_samples WHERE terminal_id=?', [terminal.id]);
    }
    await ctx.audit(db, req.session.user.id, req.session.user.customerId, 'TERMINAL', terminal.id, 'REMOTE_TOOLS_SETTINGS', null, { enabled: req.body.enabled });
    return res.json({ success: true });
  });
  async function queueScreenCommand(orgId, screenId, command, actor) {
    const terminal = await screen(orgId, screenId);
    if (!terminal) return { status: 404, code: 'SCREEN_NOT_FOUND' };
    if (!COMMANDS.includes(command)) return { status: 400, code: 'INVALID_COMMAND' };
    const settings = await get(db, 'SELECT enabled FROM remote_device_settings WHERE terminal_id=?', [terminal.id]);
    if (!settings?.enabled) return { status: 409, code: 'REMOTE_DISABLED' };
    const id = crypto.randomUUID(), stamp = nowIso();
    const inserted = await run(db, `INSERT INTO remote_device_commands(id,terminal_id,command,status,created_at,expires_at)
      SELECT ?,?,?,'PENDING',?,? WHERE EXISTS (SELECT 1 FROM remote_device_settings WHERE terminal_id=? AND enabled=1)`,
      [id, terminal.id, command, stamp, new Date(Date.now() + 90_000).toISOString(), terminal.id]);
    if (!inserted.changes) return { status: 409, code: 'REMOTE_DISABLED' };
    await run(db, 'DELETE FROM remote_device_commands WHERE terminal_id=? AND created_at<?', [terminal.id, new Date(Date.now() - 86400_000).toISOString()]);
    await ctx.audit(db, actor.id, actor.customerId, 'TERMINAL', terminal.id, 'REMOTE_DIAGNOSTIC_COMMAND', null, { command, id });
    return { success: true, id };
  }
  app.post(base + '/screens/:id/commands', admin, async (req, res) => {
    const result = await queueScreenCommand(req.params.orgId, req.params.id, req.body.command,
      { id: req.session.user.id, customerId: req.session.user.customerId });
    return result.success ? res.json(result) : reject(res, result.status, result.code);
  });
  const accountTokenAuth = async (req, res, next) => {
    const user = await mcpAccess.principal(db, req.session?.user?.id);
    if (!user) return reject(res, 401, 'AUTH_REQUIRED');
    if (!sameOrigin(req) || (req.method !== 'GET' && !req.is('application/json'))) return reject(res, 403, 'FORBIDDEN');
    const capabilities = await mcpAccess.userCapabilities(db, user);
    if (!capabilities || (!capabilities.isSuperAdmin && !capabilities.organizations.length) || !capabilities.canRead) {
      return reject(res, 403, 'FORBIDDEN');
    }
    req.mcpPrincipal = user;
    req.mcpCapabilities = capabilities;
    next();
  };
  const superAdminOnlyTools = new Set(['share_platform_content', 'validate_shared_content_usage']);
  const allMcpTools = () => [...tools, commandTool, ...organizationTools.definitions, ...campaignTools, ...operations.definitions, ...managementTools.definitions];
  const toolCatalogForCapabilities = (cap) => {
    const allowed = new Set(['list_organizations']);
    if (!cap.isCommercial) {
      allowed.add('list_screens');
      allowed.add('get_screen_diagnostics');
    }
    for (const t of campaignTools) {
      if (['list_campaigns', 'list_media'].includes(t.name)) allowed.add(t.name);
      else if (cap.canWrite && (t.name !== 'publish_campaign' || cap.canPublish)) allowed.add(t.name);
    }
    for (const t of operations.definitions) {
      if (t.scope === 'read' && (!cap.isCommercial || !['list_screens', 'screen_health', 'screen_locations', 'remote_logs'].includes(t.name))) allowed.add(t.name);
      else if (t.scope === 'write' && cap.canWrite) allowed.add(t.name);
      else if (t.scope === 'publish' && cap.canPublish) allowed.add(t.name);
      else if (t.scope === 'insights' && cap.canInsights && !cap.isCommercial) allowed.add(t.name);
    }
    for (const t of managementTools.definitions) {
      if (superAdminOnlyTools.has(t.name) && !cap.isSuperAdmin) continue;
      if (t.scope === 'read' && (!cap.isCommercial || ['get_whoami', 'get_commercial_overview', 'list_ad_campaigns', 'get_campaign_pop_report'].includes(t.name))) allowed.add(t.name);
      else if (t.scope === 'write' && cap.canWrite) allowed.add(t.name);
      else if (t.scope === 'publish' && cap.canPublish) allowed.add(t.name);
    }
    if (cap.canManageOrgs) for (const t of organizationTools.definitions) allowed.add(t.name);
    if (cap.canDeviceCommand) allowed.add(commandTool.name);
    return allMcpTools().map(t => t.name).filter(n => allowed.has(n));
  };
  app.get('/api/remote/mcp/tokens', accountTokenAuth, async (req, res) => {
    const tokens = await all(db, `SELECT id,organization_id,created_at,expires_at,scopes_json,tools_json FROM remote_agent_tokens
      WHERE created_by=? AND revoked_at IS NULL AND expires_at>?
      ORDER BY created_at DESC`, [req.mcpPrincipal.id, nowIso()]);
    const cap = req.mcpCapabilities;
    return res.set('Cache-Control', 'no-store').json({
      tokens,
      toolCatalog: toolCatalogForCapabilities(cap),
      capabilities: {
        role: cap.role,
        isSuperAdmin: cap.isSuperAdmin,
        isCommercial: cap.isCommercial,
        canWrite: cap.canWrite,
        canPublish: cap.canPublish,
        canInsights: cap.canInsights,
        canDeviceCommand: cap.canDeviceCommand,
        canManageOrgs: cap.canManageOrgs,
        organizationCount: cap.organizations.length
      },
      organizations: cap.organizations.map(o => ({ id: o.id, name: o.name, role: o.role }))
    });
  });
  app.post('/api/remote/mcp/tokens', accountTokenAuth, async (req, res) => {
    const cap = req.mcpCapabilities;
    const requested = req.body?.scopes ?? ['read'];
    const validScopes = ['read', 'campaigns:write', 'campaigns:publish', 'insights:read', 'devices:command', 'organizations:manage'];
    if (!Array.isArray(requested) || requested.some(s => !validScopes.includes(s)) ||
      (requested.includes('campaigns:publish') && !requested.includes('campaigns:write'))) return reject(res, 400, 'INVALID_SCOPES');
    if (requested.includes('campaigns:write') && !cap.canWrite) return reject(res, 403, 'PERMISSION_REQUIRED');
    if (requested.includes('campaigns:publish') && !cap.canPublish) return reject(res, 403, 'PERMISSION_REQUIRED');
    if (requested.includes('insights:read') && !cap.canInsights) return reject(res, 403, 'PERMISSION_REQUIRED');
    if (requested.includes('devices:command') && !cap.canDeviceCommand) return reject(res, 403, 'FORBIDDEN');
    if (requested.includes('organizations:manage') && !cap.canManageOrgs) return reject(res, 403, 'FORBIDDEN');
    const scopes = [...new Set(['read', 'user:account', ...requested])];
    if (cap.isSuperAdmin) scopes.push('platform:all');
    const selected = req.body?.tools ?? null;
    const allowedCatalog = toolCatalogForCapabilities(cap);
    if (selected !== null && (!Array.isArray(selected) || !selected.length || selected.some(t => !allowedCatalog.includes(t))))
      return reject(res, 400, 'INVALID_TOOLS');
    const token = 'tp_mcp_' + crypto.randomBytes(32).toString('base64url'), id = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 90 * 86400_000).toISOString();
    await run(db, 'INSERT INTO remote_agent_tokens(id,organization_id,token_hash,scopes_json,tools_json,created_by,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?)',
      [id, null, hash(token), JSON.stringify(scopes), selected ? JSON.stringify([...new Set(selected)]) : null, req.mcpPrincipal.id, nowIso(), expiresAt]);
    await ctx.audit(db, req.mcpPrincipal.id, req.mcpPrincipal.customer_id || null, 'USER', req.mcpPrincipal.id, 'REMOTE_AGENT_TOKEN_CREATED', null, { id, scopes, accountScoped: true });
    return res.set('Cache-Control', 'no-store').json({ success: true, token, id, expiresAt, scopes });
  });
  app.post('/api/remote/mcp/tokens/:id/revoke', accountTokenAuth, async (req, res) => {
    const result = await run(db, `UPDATE remote_agent_tokens SET revoked_at=? WHERE id=? AND created_by=? AND revoked_at IS NULL`,
      [nowIso(), req.params.id, req.mcpPrincipal.id]);
    if (!result.changes) return reject(res, 404, 'TOKEN_NOT_FOUND');
    await ctx.audit(db, req.mcpPrincipal.id, req.mcpPrincipal.customer_id || null, 'USER', req.mcpPrincipal.id, 'REMOTE_AGENT_TOKEN_REVOKED', null, { id: req.params.id, accountScoped: true });
    return res.json({ success: true });
  });
  const tokenAdmin = async (req, res, next) => {
    const user = await mcpAccess.principal(db, req.session?.user?.id);
    if (!user) return reject(res, 401, 'AUTH_REQUIRED');
    if (!sameOrigin(req) || (req.method !== 'GET' && !req.is('application/json'))) return reject(res, 403, 'FORBIDDEN');
    const role = await mcpAccess.organizationRole(db, user, req.params.orgId);
    if (!['SUPER_ADMIN','ADMIN','EDITOR'].includes(role)) return reject(res, 403, 'FORBIDDEN');
    if (role === 'EDITOR' && !await mcpAccess.permission(db, role, req.params.orgId, 'playlists.view')) return reject(res, 403, 'FORBIDDEN');
    req.mcpRole = role;
    next();
  };
  app.post(base + '/agent-token', tokenAdmin, async (req, res) => {
    const requested = req.body?.scopes ?? ['read'];
    if (!Array.isArray(requested) || requested.some(s => !['read','campaigns:write','campaigns:publish','insights:read','devices:command','organizations:manage'].includes(s)) ||
      (requested.includes('campaigns:publish') && !requested.includes('campaigns:write'))) return reject(res, 400, 'INVALID_SCOPES');
    if (req.mcpRole === 'EDITOR' && requested.some(s => ['organizations:manage','devices:command'].includes(s)))
      return reject(res, 403, 'FORBIDDEN');
    if (requested.includes('organizations:manage') && !['SUPER_ADMIN','ADMIN'].includes(req.mcpRole))
      return reject(res, 403, 'FORBIDDEN');
    if (req.mcpRole === 'EDITOR' && requested.includes('campaigns:publish') &&
        !await mcpAccess.permission(db, req.mcpRole, req.params.orgId, 'terminals.view')) return reject(res, 403, 'FORBIDDEN');
    const scopes = [...new Set(['read', ...requested])];
    if (req.mcpRole === 'SUPER_ADMIN') scopes.push('platform:all');
    const selected = req.body?.tools ?? null;
    const catalog = allMcpTools().filter(t => req.mcpRole === 'SUPER_ADMIN' || !superAdminOnlyTools.has(t.name)).map(t => t.name);
    if (selected !== null && (!Array.isArray(selected) || !selected.length || selected.some(t => !catalog.includes(t))))
      return reject(res, 400, 'INVALID_TOOLS');
    for (const [scope, permission] of [['campaigns:write','playlists.manage'], ['campaigns:publish','terminals.view'],
      ['insights:read','reports.view'], ['devices:command','terminals.view']]) {
      if (scopes.includes(scope) && !await mcpAccess.permission(db, req.mcpRole, req.params.orgId, permission))
        return reject(res, 403, 'PERMISSION_REQUIRED');
    }
    const token = 'tp_mcp_' + crypto.randomBytes(32).toString('base64url'), id = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 90 * 86400_000).toISOString();
    await run(db, 'INSERT INTO remote_agent_tokens(id,organization_id,token_hash,scopes_json,tools_json,created_by,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?)',
      [id, req.params.orgId, hash(token), JSON.stringify(scopes), selected ? JSON.stringify([...new Set(selected)]) : null, req.session.user.id, nowIso(), expiresAt]);
    await ctx.audit(db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION', req.params.orgId, 'REMOTE_AGENT_TOKEN_CREATED', null, { id, scopes });
    return res.set('Cache-Control', 'no-store').json({ success: true, token, id, expiresAt, scopes });
  });
  app.get(base + '/agent-token', tokenAdmin, async (req, res) => {
    const tokens = await all(db, `SELECT id,created_at,expires_at,scopes_json,tools_json FROM remote_agent_tokens
      WHERE organization_id=? AND revoked_at IS NULL AND expires_at>? AND (? <> 'EDITOR' OR created_by=?)
      AND (?='SUPER_ADMIN' OR NOT EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(scopes_json) THEN scopes_json ELSE '[]' END) WHERE value='platform:all'))
      ORDER BY created_at DESC`, [req.params.orgId, nowIso(), req.mcpRole, req.session.user.id, req.mcpRole]);
    return res.set('Cache-Control', 'no-store').json({ tokens, toolCatalog: allMcpTools().filter(t => req.mcpRole === 'SUPER_ADMIN' || !superAdminOnlyTools.has(t.name)).map(t => t.name) });
  });
  app.post(base + '/agent-token/:id/revoke', tokenAdmin, async (req, res) => {
    const result = await run(db, `UPDATE remote_agent_tokens SET revoked_at=? WHERE id=? AND organization_id=? AND revoked_at IS NULL
      AND (? <> 'EDITOR' OR created_by=?)
      AND (?='SUPER_ADMIN' OR NOT EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(scopes_json) THEN scopes_json ELSE '[]' END) WHERE value='platform:all'))`,
      [nowIso(), req.params.id, req.params.orgId, req.mcpRole, req.session.user.id, req.mcpRole]);
    if (!result.changes) return reject(res, 404, 'TOKEN_NOT_FOUND');
    await ctx.audit(db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION', req.params.orgId, 'REMOTE_AGENT_TOKEN_REVOKED', null, { id: req.params.id });
    return res.json({ success: true });
  });
  const tools = [
    { name: 'list_organizations', description: 'Lista a empresa autorizada e suas subempresas ativas, com seus IDs para uso em organization_id.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
    { name: 'list_screens', description: 'Lista telas da empresa autorizada e o estado da conexão.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
    { name: 'get_screen_diagnostics', description: 'Lê o último diagnóstico autorizado de uma tela.', inputSchema: { type: 'object', properties: { screen_id: { type: 'string' } }, required: ['screen_id'], additionalProperties: false } }
  ];
  const commandTool = { name: 'request_screen_command', description: 'Solicita um comando remoto permitido a uma tela com acesso remoto habilitado. Requer confirmação explícita.',
    inputSchema: { type: 'object', properties: { screen_id: { type: 'string' }, command: { type: 'string', enum: COMMANDS }, confirm: { const: true } },
      required: ['screen_id','command','confirm'], additionalProperties: false } };
  const allowedMcpOrigins = new Set((process.env.TECPLAY_MCP_ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean));
  app.all('/api/mcp', (req, res, next) => {
    const origin = req.get('origin');
    if (origin && !allowedMcpOrigins.has(origin)) return reject(res, 403, 'ORIGIN_FORBIDDEN');
    if (origin) {
      res.vary('Origin');
      res.set('Access-Control-Allow-Origin', origin);
      if (req.method === 'OPTIONS') return res.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
        .set('Access-Control-Allow-Headers', 'Authorization, Content-Type, MCP-Protocol-Version').status(204).end();
    }
    if (req.method === 'POST') return next();
    return res.set('Allow', 'POST').status(405).end();
  });
  app.post('/api/mcp', limit, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const match = /^Bearer (tp_mcp_[A-Za-z0-9_-]{43})$/.exec(req.get('authorization') || '');
    const token = match && await get(db, `SELECT a.organization_id,a.created_by,a.scopes_json,a.tools_json FROM remote_agent_tokens a
      WHERE a.token_hash=? AND a.revoked_at IS NULL AND a.expires_at>?`, [hash(match[1]), nowIso()]);
    if (!token) return reject(res, 401, 'AGENT_AUTH_REQUIRED');
    const scopes = scopesOf(token.scopes_json);
    const user = await mcpAccess.principal(db, token.created_by);
    const global = scopes.includes('platform:all');
    const accountScoped = scopes.includes('user:account') || !token.organization_id;
    const rootRole = token.organization_id ? await mcpAccess.organizationRole(db, user, token.organization_id) : null;
    const userCap = user ? await mcpAccess.userCapabilities(db, user) : null;
    if (!user || !userCap || (global ? user.role !== 'SUPER_ADMIN' : (accountScoped ? (!userCap.organizations.length || !userCap.canRead) : !rootRole))) {
      return reject(res, 401, 'AGENT_AUTH_REQUIRED');
    }
    const actor = { id: user.id, customerId: user.customer_id, commercialProfile: user.commercialProfile || null };
    const canWrite = scopes.includes('campaigns:write') && (accountScoped
      ? userCap.canWrite
      : await mcpAccess.permission(db, rootRole || (global ? 'SUPER_ADMIN' : null), token.organization_id, 'playlists.manage'));
    const canPublish = canWrite && scopes.includes('campaigns:publish') && (!accountScoped || userCap.canPublish);
    const manage = scopes.includes('organizations:manage') && (global || (accountScoped ? userCap.canManageOrgs : rootRole === 'ADMIN'));
    const canCmd = scopes.includes('devices:command') && (global || (accountScoped ? userCap.canDeviceCommand : rootRole === 'ADMIN'));
    const isCommercial = Boolean(user.commercialProfile);
    let availableTools = [
      ...tools.filter(t => t.name === 'list_organizations' || !isCommercial),
      ...(manage ? organizationTools.definitions : []),
      ...(canCmd ? [commandTool] : []),
      ...campaignTools.filter(t => ['list_campaigns','list_media'].includes(t.name) || (canWrite && (t.name !== 'publish_campaign' || canPublish))),
      ...operations.definitions.filter(t => (t.scope === 'read' && (!isCommercial || !['screen_health','screen_locations','remote_logs'].includes(t.name))) ||
        (t.scope === 'write' && canWrite) ||
        (t.scope === 'publish' && canPublish) ||
        (t.scope === 'insights' && scopes.includes('insights:read') && !isCommercial))
        .map(({ scope, ...definition }) => definition),
      ...managementTools.definitions.filter(t => (!superAdminOnlyTools.has(t.name) || (global && user.role === 'SUPER_ADMIN')) && (
        (t.scope === 'read' && (!isCommercial || ['get_whoami', 'get_commercial_overview', 'list_ad_campaigns', 'get_campaign_pop_report'].includes(t.name))) ||
        (t.scope === 'write' && canWrite) ||
        (t.scope === 'publish' && canPublish)))
        .map(({ scope, accountLevel, ...definition }) => definition)
    ];
    availableTools = availableTools.map(t => ['list_organizations', 'get_whoami'].includes(t.name) ? t : ({
      ...t,
      description: t.description + (accountScoped
        ? ' Use organization_id retornado por list_organizations para escolher a empresa (obrigatório quando a conta acessa múltiplas empresas).'
        : ' Use organization_id para selecionar uma subempresa; por padrão usa a empresa do token.'),
      inputSchema: { ...t.inputSchema, properties: { ...t.inputSchema.properties,
        organization_id: { type: 'string', description: 'ID retornado por list_organizations.' } } }
    }));
    if (token.tools_json) {
      let selected = [];
      try { selected = JSON.parse(token.tools_json); } catch { /* fail closed */ }
      availableTools = availableTools.filter(t => Array.isArray(selected) && selected.includes(t.name));
    }
    const body = req.body || {}, id = body.id ?? null;
    const error = (code, message) => res.json({ jsonrpc: '2.0', id, error: { code, message } });
    if (body.jsonrpc !== '2.0' || typeof body.method !== 'string') return error(-32600, 'Invalid Request');
    if (!Object.hasOwn(body, 'id')) return res.status(202).end();
    let result;
    if (body.method === 'initialize') {
      const version = ['2025-03-26', '2025-06-18'].includes(body.params?.protocolVersion) ? body.params.protocolVersion : '2025-06-18';
      result = { protocolVersion: version, capabilities: { tools: {} }, serverInfo: { name: 'tecplay', version: '1.0.0' } };
    } else if (body.method === 'ping') result = {};
    else if (body.method === 'tools/list') result = { tools: availableTools };
    else if (body.method === 'tools/call') {
      const name = body.params?.name, args = body.params?.arguments || {};
      if (!availableTools.some(t => t.name === name)) return error(-32602, 'Unknown or unauthorized tool');
      if (!args || typeof args !== 'object' || Array.isArray(args)) return error(-32602, 'Invalid arguments');
      if (name === 'list_organizations' && Object.keys(args).length) return error(-32602, 'Invalid arguments');
      const orgTool = organizationTools.definitions.some(t => t.name === name);
      const mgmtTool = managementTools.definitions.find(t => t.name === name);
      const rootCreation = global && name === 'create_organization' && args.organization_id === undefined;
      const listingOrgs = name === 'list_organizations' || name === 'get_whoami' || (Boolean(mgmtTool?.accountLevel) && args.organization_id === undefined);
      let target = null;
      if (!rootCreation && !listingOrgs) {
        if (args.organization_id !== undefined) {
          target = safeId(args.organization_id);
        } else if (token.organization_id) {
          target = token.organization_id;
        } else if (userCap.organizations.length === 1) {
          target = userCap.organizations[0].id;
        } else {
          return error(-32602, 'Organization required: call list_organizations and pass organization_id');
        }
      }
      if (!target && !rootCreation && !listingOrgs) return error(-32602, 'Organization not authorized');
      const authorized = rootCreation || listingOrgs || (global
        ? await get(db, "SELECT id FROM organizations WHERE id=? AND type IN ('CUSTOMER','LINKED') AND status='ACTIVE'", [target])
        : (accountScoped
          ? userCap.organizations.some(o => o.id === target)
          : await get(db, `WITH RECURSIVE tree(id) AS (
              SELECT id FROM organizations WHERE id=? AND status='ACTIVE'
              UNION SELECT o.id FROM organizations o JOIN tree t ON o.parent_organization_id=t.id WHERE o.status='ACTIVE'
            ) SELECT id FROM tree WHERE id=?`, [token.organization_id, target])));
      if (!authorized) return error(-32602, 'Organization not authorized');
      const role = rootCreation || listingOrgs ? (global ? 'SUPER_ADMIN' : userCap.role) : await mcpAccess.organizationRole(db, user, target);
      if (!role) return error(-32602, 'Organization permission required');
      const operation = operations.definitions.find(t => t.name === name);
      const campaignCall = campaignTools.some(t => t.name === name);
      const readTools = ['list_campaigns','list_media'];
      const permissionKey = ['list_organizations', 'get_whoami', 'get_network_overview'].includes(name) || orgTool || (Boolean(mgmtTool?.accountLevel) && !target) ? null :
        ['list_screens','get_screen_diagnostics','get_screen_detail','list_operational_alerts','get_licenses_summary','screen_health','screen_locations','remote_logs','request_screen_command','unassign_screen_playlist'].includes(name) ? 'terminals.view' :
        ['list_media','search_media','get_media_usage','list_footers','list_templates'].includes(name) ? 'content.view' :
        name === 'update_media' ? 'content.edit' : name === 'delete_media' ? 'content.delete' :
        ['upload_media','begin_media_upload','upload_media_part','finish_media_upload','cancel_media_upload'].includes(name) ? 'content.create' :
        ['playback_report','list_audit_events','get_commercial_overview','list_ad_campaigns','get_campaign_pop_report'].includes(name) ? 'reports.view' : (operation?.scope === 'insights' ? 'terminals.view' :
          (readTools.includes(name) || operation?.scope === 'read' || mgmtTool?.scope === 'read' ? 'playlists.view' : 'playlists.manage'));
      if (permissionKey && !await mcpAccess.permission(db, role, target, permissionKey))
        return error(-32602, 'Organization permission required');
      if ((orgTool && !['SUPER_ADMIN','ADMIN'].includes(role)) ||
          (name === 'request_screen_command' && !['SUPER_ADMIN','ADMIN'].includes(role)))
        return error(-32602, 'Organization permission required');
      if (!global && name === 'delete_organization' && token.organization_id && target === token.organization_id)
        return error(-32602, 'Cannot delete token organization');
      const targetActor = actor;
      const targetCanPublish = canPublish && await mcpAccess.permission(db, role, target, 'playlists.manage') &&
        await mcpAccess.permission(db, role, target, 'terminals.view');
      const targetArgs = { ...args };
      delete targetArgs.organization_id;
      await ctx.audit(db, token.created_by, user.customer_id || null, target ? 'ORGANIZATION' : 'USER', target || user.id, 'MCP_TOOL_CALLED', null, { tool: name, tokenOrganizationId: token.organization_id || null, accountScoped });
      let data;
      if (name === 'list_organizations') {
        data = { organizations: await mcpAccess.visibleOrganizations(db, user, accountScoped ? null : token.organization_id, global) };
      } else if (orgTool) {
        try { data = await organizationTools.execute(ctx, name, targetArgs, target, targetActor, global); }
        catch (failure) { return res.json({ jsonrpc: '2.0', id, result: { isError: true,
          content: [{ type: 'text', text: failure.toolCode || 'ORGANIZATION_OPERATION_FAILED' }] } }); }
      } else if (mgmtTool) {
        try {
          if (mgmtTool.scope === 'publish' && !targetCanPublish) throw Object.assign(new Error('PUBLISH_FORBIDDEN'), { toolCode: 'PUBLISH_FORBIDDEN' });
          data = await managementTools.execute(ctx, name, targetArgs, { orgId: target, actor: targetActor, user, userCap, scopes, global });
        } catch (failure) {
          return res.json({ jsonrpc: '2.0', id, result: { isError: true,
            content: [{ type: 'text', text: failure.toolCode || 'MANAGEMENT_OPERATION_FAILED' }] } });
        }
      } else if (operation) {
        try { data = await operations.execute(ctx, name, targetArgs, target, targetActor, targetCanPublish); }
        catch (failure) {
          return res.json({ jsonrpc: '2.0', id, result: { isError: true,
            content: [{ type: 'text', text: failure.toolCode || 'OPERATION_FAILED' }] } });
        }
      } else if (campaignTools.some(t => t.name === name)) {
        try { data = await executeCampaign(ctx, name, targetArgs, target, targetActor, targetCanPublish); }
        catch (failure) {
          return res.json({ jsonrpc: '2.0', id, result: { isError: true,
            content: [{ type: 'text', text: failure.toolCode || 'CAMPAIGN_OPERATION_FAILED' }] } });
        }
      } else if (name === 'request_screen_command') {
        if (targetArgs.confirm !== true || !safeId(targetArgs.screen_id)) return error(-32602, 'Confirmation and screen required');
        const queued = await queueScreenCommand(target, targetArgs.screen_id, targetArgs.command, targetActor);
        if (!queued.success) return error(-32602, queued.code);
        data = queued;
      } else if (name === 'list_screens') {
        data = await all(db, `SELECT t.id,t.name,s.enabled,s.reported_at FROM terminals t LEFT JOIN remote_device_settings s ON s.terminal_id=t.id
          WHERE t.organization_id=? AND t.status='ACTIVE' ORDER BY t.name LIMIT 500`, [target]);
      } else {
        const screenId = safeId(args.screen_id);
        if (!screenId || !await screen(target, screenId)) return error(-32602, 'Screen not found');
        const row = await get(db, 'SELECT enabled,telemetry_json,reported_at FROM remote_device_settings WHERE terminal_id=?', [screenId]);
        data = { enabled: !!row?.enabled, reportedAt: row?.reported_at || null, telemetry: row?.enabled && row.telemetry_json ? JSON.parse(row.telemetry_json) : null };
      }
      result = { content: [{ type: 'text', text: JSON.stringify(data) }] };
    } else return error(-32601, 'Method not found');
    return res.json({ jsonrpc: '2.0', id, result });
  });
}
module.exports = { COMMANDS, diagnostics, registerRemoteTools };

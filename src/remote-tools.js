'use strict';

const crypto = require('node:crypto');
const rateLimit = require('express-rate-limit');
const { get, all, run, nowIso } = require('./db');
const { requireActiveOrganization } = require('./shared/access-control');
const { definitions: campaignTools, scopesOf, campaignActor, executeCampaign } = require('./mcp-campaigns');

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
  if (['WIFI', 'ETHERNET', 'CELLULAR', 'OTHER', 'OFFLINE'].includes(input.network)) out.network = input.network;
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
  app.post(base + '/screens/:id/commands', admin, async (req, res) => {
    const terminal = await screen(req.params.orgId, req.params.id);
    if (!terminal) return reject(res, 404, 'SCREEN_NOT_FOUND');
    const command = req.body.command;
    if (!COMMANDS.includes(command)) return reject(res, 400, 'INVALID_COMMAND');
    const settings = await get(db, 'SELECT enabled FROM remote_device_settings WHERE terminal_id=?', [terminal.id]);
    if (!settings?.enabled) return reject(res, 409, 'REMOTE_DISABLED');
    const id = crypto.randomUUID(), stamp = nowIso();
    const inserted = await run(db, `INSERT INTO remote_device_commands(id,terminal_id,command,created_at,expires_at)
      SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM remote_device_settings WHERE terminal_id=? AND enabled=1)`,
      [id, terminal.id, command, stamp, new Date(Date.now() + 90_000).toISOString(), terminal.id]);
    if (!inserted.changes) return reject(res, 409, 'REMOTE_DISABLED');
    await run(db, "DELETE FROM remote_device_commands WHERE terminal_id=? AND created_at<?", [terminal.id, new Date(Date.now() - 86400_000).toISOString()]);
    await ctx.audit(db, req.session.user.id, req.session.user.customerId, 'TERMINAL', terminal.id, 'REMOTE_DIAGNOSTIC_COMMAND', null, { command, id });
    return res.json({ success: true, id });
  });
  app.post(base + '/agent-token', admin, async (req, res) => {
    const requested = req.body?.scopes ?? ['read'];
    if (!Array.isArray(requested) || requested.some(s => !['read','campaigns:write','campaigns:publish'].includes(s)) ||
      (requested.includes('campaigns:publish') && !requested.includes('campaigns:write'))) return reject(res, 400, 'INVALID_SCOPES');
    const scopes = [...new Set(['read', ...requested])];
    if (scopes.includes('campaigns:write') && !await campaignActor(db, req.session.user.id, req.params.orgId))
      return reject(res, 403, 'CAMPAIGN_PERMISSION_REQUIRED');
    const token = 'tp_mcp_' + crypto.randomBytes(32).toString('base64url'), id = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 90 * 86400_000).toISOString();
    await run(db, 'INSERT INTO remote_agent_tokens(id,organization_id,token_hash,scopes_json,created_by,created_at,expires_at) VALUES(?,?,?,?,?,?,?)',
      [id, req.params.orgId, hash(token), JSON.stringify(scopes), req.session.user.id, nowIso(), expiresAt]);
    await ctx.audit(db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION', req.params.orgId, 'REMOTE_AGENT_TOKEN_CREATED', null, { id, scopes });
    return res.set('Cache-Control', 'no-store').json({ success: true, token, id, expiresAt, scopes });
  });
  app.get(base + '/agent-token', admin, async (req, res) => {
    const tokens = await all(db, 'SELECT id,created_at,expires_at,scopes_json FROM remote_agent_tokens WHERE organization_id=? AND revoked_at IS NULL AND expires_at>? ORDER BY created_at DESC', [req.params.orgId, nowIso()]);
    return res.set('Cache-Control', 'no-store').json({ tokens });
  });
  app.post(base + '/agent-token/:id/revoke', admin, async (req, res) => {
    const result = await run(db, 'UPDATE remote_agent_tokens SET revoked_at=? WHERE id=? AND organization_id=? AND revoked_at IS NULL', [nowIso(), req.params.id, req.params.orgId]);
    if (!result.changes) return reject(res, 404, 'TOKEN_NOT_FOUND');
    await ctx.audit(db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION', req.params.orgId, 'REMOTE_AGENT_TOKEN_REVOKED', null, { id: req.params.id });
    return res.json({ success: true });
  });
  const tools = [
    { name: 'list_screens', description: 'Lista telas da empresa autorizada e o estado da conexão.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
    { name: 'get_screen_diagnostics', description: 'Lê o último diagnóstico autorizado de uma tela.', inputSchema: { type: 'object', properties: { screen_id: { type: 'string' } }, required: ['screen_id'], additionalProperties: false } }
  ];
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
    const token = match && await get(db, `SELECT a.organization_id,a.created_by,a.scopes_json FROM remote_agent_tokens a JOIN organizations o ON o.id=a.organization_id
      WHERE a.token_hash=? AND a.revoked_at IS NULL AND a.expires_at>? AND o.status='ACTIVE'`, [hash(match[1]), nowIso()]);
    if (!token) return reject(res, 401, 'AGENT_AUTH_REQUIRED');
    const scopes = scopesOf(token.scopes_json);
    const actor = scopes.includes('campaigns:write') ? await campaignActor(db, token.created_by, token.organization_id) : null;
    const canPublish = !!actor && scopes.includes('campaigns:publish');
    const availableTools = [...tools, ...(actor ? campaignTools.filter(t => t.name !== 'publish_campaign' || canPublish) : [])];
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
      let data;
      if (campaignTools.some(t => t.name === name)) {
        try { data = await executeCampaign(ctx, name, args, token.organization_id, actor, canPublish); }
        catch (failure) {
          return res.json({ jsonrpc: '2.0', id, result: { isError: true,
            content: [{ type: 'text', text: failure.toolCode || 'CAMPAIGN_OPERATION_FAILED' }] } });
        }
      } else if (name === 'list_screens') {
        data = await all(db, `SELECT t.id,t.name,s.enabled,s.reported_at FROM terminals t LEFT JOIN remote_device_settings s ON s.terminal_id=t.id
          WHERE t.organization_id=? AND t.status='ACTIVE' ORDER BY t.name LIMIT 500`, [token.organization_id]);
      } else {
        const screenId = safeId(args.screen_id);
        if (!screenId || !await screen(token.organization_id, screenId)) return error(-32602, 'Screen not found');
        const row = await get(db, 'SELECT enabled,telemetry_json,reported_at FROM remote_device_settings WHERE terminal_id=?', [screenId]);
        data = { enabled: !!row?.enabled, reportedAt: row?.reported_at || null, telemetry: row?.enabled && row.telemetry_json ? JSON.parse(row.telemetry_json) : null };
      }
      result = { content: [{ type: 'text', text: JSON.stringify(data) }] };
    } else return error(-32601, 'Method not found');
    return res.json({ jsonrpc: '2.0', id, result });
  });
}
module.exports = { COMMANDS, diagnostics, registerRemoteTools };

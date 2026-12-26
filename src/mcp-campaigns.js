'use strict';
const fs = require('node:fs/promises');
const streams = require('node:fs');
const { pipeline } = require('node:stream/promises');
const crypto = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const { get, all } = require('./db');

const string = { type: 'string' };
const item = { type: 'object', properties: {
  media_asset_id: string, duration_seconds: { type: 'number' }, muted: { type: 'boolean' }
}, required: ['media_asset_id'], additionalProperties: false };
const items = { type: 'array', items: item, maxItems: 200 };
const schema = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const definitions = [
  { name: 'list_campaigns', description: 'Lista campanhas (playlists) da empresa.', inputSchema: schema({}) },
  { name: 'list_media', description: 'Lista mídias da biblioteca da empresa.', inputSchema: schema({}) },
  { name: 'upload_media', description: 'Envia mídia à biblioteca. Máximo de 6 MiB por arquivo em base64.',
    inputSchema: schema({ filename: string, mime_type: string, base64: string, folder_id: string }, ['filename','mime_type','base64']) },
  { name: 'begin_media_upload', description: 'Inicia envio em partes de arquivos de até 512 MiB.',
    inputSchema: schema({ filename: string, mime_type: string, size_bytes: { type: 'integer' }, folder_id: string }, ['filename','mime_type','size_bytes']) },
  { name: 'upload_media_part', description: 'Envia uma parte base64 do arquivo iniciado.',
    inputSchema: schema({ upload_id: string, part: { type: 'integer' }, base64: string }, ['upload_id','part','base64']) },
  { name: 'finish_media_upload', description: 'Valida e adiciona a mídia completa à biblioteca.',
    inputSchema: schema({ upload_id: string }, ['upload_id']) },
  { name: 'cancel_media_upload', description: 'Descarta um envio em partes ainda não concluído.',
    inputSchema: schema({ upload_id: string }, ['upload_id']) },
  { name: 'create_campaign', description: 'Cria uma campanha como playlist, sem atribuí-la a telas.',
    inputSchema: schema({ name: string, description: string, items, playback_mode: { type: 'string', enum: ['LOOP','RANDOM'] } }, ['name','items']) },
  { name: 'update_campaign', description: 'Atualiza uma campanha existente. items substitui a sequência de mídias.',
    annotations: { destructiveHint: true },
    inputSchema: schema({ campaign_id: string, name: string, description: string, items, confirm: { const: true },
      playback_mode: { type: 'string', enum: ['LOOP','RANDOM'] } }, ['campaign_id']) },
  { name: 'publish_campaign', description: 'Atribui uma campanha à tela e altera sua reprodução.',
    annotations: { destructiveHint: true }, inputSchema: schema({ campaign_id: string, screen_id: string, confirm: { const: true } },
      ['campaign_id','screen_id','confirm']) }
];
const safeId = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(v) ? v : '';
const fail = code => { throw Object.assign(new Error(code), { toolCode: code }); };
const CHUNK = 4 * 1024 * 1024;
const MAX_FILE = 512 * 1024 * 1024;
const finishing = new Set();
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function mediaName(filename, mime) {
  return typeof filename === 'string' && filename.length > 0 && filename.length <= 200 &&
    path.win32.basename(path.posix.basename(filename)) === filename && !/[\x00-\x1f]/.test(filename) &&
    ['image/png','image/jpeg','image/webp','video/mp4','audio/mpeg'].includes(mime);
}
function decodePart(encoded, max) {
  if (typeof encoded !== 'string' || !encoded.length || encoded.length > Math.ceil(max / 3) * 4 ||
      encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) fail('INVALID_MEDIA');
  const data = Buffer.from(encoded, 'base64');
  if (!data.length || data.length > max) fail('INVALID_MEDIA');
  return data;
}
async function uploadLocation(ctx, orgId, actor, uploadId) {
  if (typeof uploadId !== 'string' || !uuid.test(uploadId)) fail('UPLOAD_NOT_FOUND');
  const dir = path.join(ctx.MEDIA_ROOT, '.mcp-uploads', uploadId);
  let meta;
  try { meta = JSON.parse(await fs.readFile(path.join(dir, 'meta.json'), 'utf8')); } catch { fail('UPLOAD_NOT_FOUND'); }
  if (meta.orgId !== orgId || meta.userId !== actor.id || Date.now() - meta.createdAt > 86400000) fail('UPLOAD_NOT_FOUND');
  return { dir, meta };
}
function scopesOf(value) {
  try { const scopes = JSON.parse(value || '["read"]'); return Array.isArray(scopes) ? scopes : ['read']; }
  catch { return ['read']; }
}
async function campaignActor(db, userId, orgId) {
  const user = userId && await get(db, "SELECT id,role,customer_id FROM users WHERE id=? AND status='ACTIVE'", [userId]);
  if (!user) return null;
  if (user.role === 'SUPER_ADMIN') return { id: user.id, customerId: user.customer_id };
  if (user.role !== 'TENANT_ADMIN' || !user.customer_id) return null;
  const allowed = await get(db, `WITH RECURSIVE tree(id) AS (
      SELECT id FROM organizations WHERE id=? AND type='CUSTOMER' AND status='ACTIVE'
      UNION ALL SELECT o.id FROM organizations o JOIN tree t ON o.parent_organization_id=t.id WHERE o.status='ACTIVE'
    ) SELECT 1 AS allowed FROM tree WHERE id=?`, ['customer-' + user.customer_id, orgId]);
  if (!allowed) return null;
  const membership = await get(db, `SELECT 1 AS allowed FROM memberships WHERE user_id=? AND
    ((organization_id=? AND role IN ('ADMIN','EDITOR')) OR (organization_id=? AND role='ADMIN')) LIMIT 1`,
    [user.id, orgId, 'customer-' + user.customer_id]);
  const permission = await get(db, "SELECT enabled FROM organization_permissions WHERE organization_id=? AND permission='playlists.manage'", [orgId]);
  const customer = await get(db, "SELECT id FROM customers WHERE id=? AND status='ACTIVE'", [user.customer_id]);
  return membership && permission?.enabled && customer ? { id: user.id, customerId: user.customer_id } : null;
}
function capture() {
  return { statusCode: 200, data: null, status(code) { this.statusCode = code; return this; },
    json(body) { this.data = body; return this; } };
}
function playlistBody(args, creating) {
  const body = {};
  if (args.name !== undefined) {
    if (typeof args.name !== 'string' || !args.name.trim() || args.name.length > 160) fail('INVALID_NAME');
    body.name = args.name;
  } else if (creating) fail('NAME_REQUIRED');
  if (args.description !== undefined) {
    if (typeof args.description !== 'string' || args.description.length > 500) fail('INVALID_DESCRIPTION');
    body.description = args.description;
  }
  if (args.playback_mode !== undefined) {
    if (!['LOOP','RANDOM'].includes(args.playback_mode)) fail('INVALID_PLAYBACK_MODE');
    body.playbackMode = args.playback_mode;
  }
  if (args.items !== undefined) {
    if (!Array.isArray(args.items) || args.items.length > 200) fail('INVALID_ITEMS');
    body.items = args.items.map((entry, index) => {
      if (!entry || !safeId(entry.media_asset_id) || (entry.duration_seconds !== undefined &&
        (!Number.isFinite(entry.duration_seconds) || entry.duration_seconds <= 0 || entry.duration_seconds > 86400)) ||
        (entry.muted !== undefined && typeof entry.muted !== 'boolean')) fail('INVALID_ITEMS');
      return { mediaAssetId: entry.media_asset_id, durationSeconds: entry.duration_seconds, muted: entry.muted, sortOrder: index };
    });
  } else if (creating) fail('ITEMS_REQUIRED');
  return body;
}
async function executeCampaign(ctx, name, args, orgId, actor, canPublish) {
  const req = { body: {}, params: {}, session: { user: { id: actor.id, customerId: actor.customerId } } };
  const res = capture();
  const finish = () => {
    if (res.statusCode >= 400 || res.data?.success === false) fail(res.data?.code || 'CAMPAIGN_OPERATION_FAILED');
    return res.data;
  };
  async function saveFile(file, filename, mime, size, folderId) {
    req.body = { folderId: folderId || null };
    req.files = [{ path: file, originalname: filename, mimetype: mime, size }];
    await ctx.saveMediaUploads(req, res, orgId);
    const result = finish();
    return { assets: result.assets.map(a => ({ id: a.id, filename: a.original_filename, type: a.media_type })) };
  }
  if (name === 'list_campaigns') {
    if (actor?.commercialProfile) {
      const cp = actor.commercialProfile;
      const col = cp.profile_type === 'PARTNER' ? 'partner_profile_id' : 'advertiser_profile_id';
      return {
        campaigns: await all(ctx.db,
          `SELECT DISTINCT p.id,p.name,p.description,p.playback_mode,p.status,p.version,p.updated_at
           FROM playlists p
           JOIN ad_campaigns c ON c.playlist_id=p.id AND c.organization_id=p.organization_id
           WHERE p.organization_id=? AND c.${col}=?
           ORDER BY p.updated_at DESC LIMIT 500`, [orgId, cp.id])
      };
    }
    return { campaigns: await all(ctx.db,
      "SELECT id,name,description,playback_mode,status,version,updated_at FROM playlists WHERE organization_id=? ORDER BY updated_at DESC LIMIT 500", [orgId]) };
  }
  if (name === 'list_media') {
    if (actor?.commercialProfile) {
      const cp = actor.commercialProfile;
      const col = cp.profile_type === 'PARTNER' ? 'partner_profile_id' : 'advertiser_profile_id';
      return {
        media: await all(ctx.db,
          `SELECT DISTINCT ma.id,ma.original_filename,ma.media_type,ma.mime_type,ma.size_bytes,ma.duration
           FROM media_assets ma
           JOIN ad_campaign_materials m ON m.media_asset_id=ma.id
           JOIN ad_campaigns c ON c.id=m.campaign_id AND c.organization_id=ma.organization_id
           WHERE ma.organization_id=? AND c.${col}=?
           ORDER BY ma.created_at DESC LIMIT 500`, [orgId, cp.id])
      };
    }
    return { media: await all(ctx.db,
      "SELECT id,original_filename,media_type,mime_type,size_bytes,duration FROM media_assets WHERE organization_id=? ORDER BY created_at DESC LIMIT 500", [orgId]) };
  }
  if (name === 'create_campaign') {
    req.body = playlistBody(args, true);
    await ctx.createPlaylistForOrganization(req, res, orgId);
    const p = finish().playlist; return { campaign: { id: p.id, name: p.name, version: p.version } };
  }
  if (name === 'update_campaign') {
    if (!safeId(args.campaign_id)) fail('INVALID_CAMPAIGN_ID');
    const live = await get(ctx.db, `SELECT 1 AS live FROM terminal_playlist_assignments
      WHERE organization_id=? AND playlist_id=? AND active=1 LIMIT 1`, [orgId, args.campaign_id]);
    if (live && (!canPublish || args.confirm !== true)) fail('LIVE_CONFIRMATION_REQUIRED');
    await require('./mcp-operations').saveVersion(ctx, orgId, args.campaign_id);
    req.body = playlistBody(args, false);
    await ctx.updatePlaylistForOrganization(req, res, orgId, args.campaign_id);
    const p = finish().playlist; return { campaign: { id: p.id, name: p.name, version: p.version } };
  }
  if (name === 'publish_campaign') {
    if (!safeId(args.campaign_id) || !safeId(args.screen_id) || args.confirm !== true) fail('CONFIRMATION_REQUIRED');
    const current = await get(ctx.db, 'SELECT playlist_id FROM terminal_playlist_assignments WHERE organization_id=? AND terminal_id=? AND active=1 LIMIT 1', [orgId, args.screen_id]);
    if (current?.playlist_id === args.campaign_id) return { campaign_id: args.campaign_id, screen_id: args.screen_id, unchanged: true };
    req.body = { playlistId: args.campaign_id };
    await ctx.terminalAssignment(req, res, orgId, args.screen_id);
    finish(); return { campaign_id: args.campaign_id, screen_id: args.screen_id };
  }
  if (name === 'begin_media_upload') {
    if (!mediaName(args.filename, args.mime_type) || !Number.isSafeInteger(args.size_bytes) ||
        args.size_bytes < 1 || args.size_bytes > MAX_FILE || (args.folder_id && !safeId(args.folder_id))) fail('INVALID_MEDIA');
    if (args.folder_id && !await get(ctx.db, 'SELECT id FROM media_folders WHERE id=? AND organization_id=?', [args.folder_id, orgId]))
      fail('INVALID_FOLDER');
    const root = path.join(ctx.MEDIA_ROOT, '.mcp-uploads');
    await fs.mkdir(root, { recursive: true, mode: 0o700 });
    let pending = 0;
    for (const entry of await fs.readdir(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || !uuid.test(entry.name)) continue;
      const dir = path.join(root, entry.name);
      const meta = await fs.readFile(path.join(dir, 'meta.json'), 'utf8').then(JSON.parse).catch(() => null);
      if (!meta || Date.now() - meta.createdAt > 86400000) {
        const stat = await fs.stat(dir).catch(() => null);
        if (stat && Date.now() - stat.mtimeMs > 86400000 && !finishing.has(entry.name)) await fs.rm(dir, { recursive: true, force: true });
      } else if (meta.orgId === orgId) pending++;
    }
    if (pending >= 3) fail('TOO_MANY_UPLOADS');
    const id = crypto.randomUUID(), dir = path.join(root, id);
    await fs.mkdir(dir, { mode: 0o700 });
    await fs.writeFile(path.join(dir, 'meta.json'), JSON.stringify({ orgId, userId: actor.id,
      filename: args.filename, mime: args.mime_type, size: args.size_bytes, folderId: args.folder_id || null, createdAt: Date.now() }), { mode: 0o600 });
    return { upload_id: id, chunk_bytes: CHUNK, parts: Math.ceil(args.size_bytes / CHUNK) };
  }
  if (['upload_media_part', 'finish_media_upload', 'cancel_media_upload'].includes(name)) {
    const { dir, meta } = await uploadLocation(ctx, orgId, actor, args.upload_id);
    if (finishing.has(args.upload_id)) fail('UPLOAD_BUSY');
    if (name === 'cancel_media_upload') {
      await fs.rm(dir, { recursive: true, force: true }); return { cancelled: true };
    }
    const count = Math.ceil(meta.size / CHUNK);
    if (name === 'upload_media_part') {
      if (!Number.isSafeInteger(args.part) || args.part < 0 || args.part >= count) fail('INVALID_PART');
      const data = decodePart(args.base64, CHUNK);
      if (data.length !== Math.min(CHUNK, meta.size - args.part * CHUNK)) fail('INVALID_PART');
      const temp = path.join(dir, crypto.randomUUID() + '.tmp');
      try {
        await fs.writeFile(temp, data, { mode: 0o600 });
        if (finishing.has(args.upload_id)) fail('UPLOAD_BUSY');
        await fs.rename(temp, path.join(dir, args.part + '.part'));
      } finally { await fs.unlink(temp).catch(() => {}); }
      return { part: args.part };
    }
    finishing.add(args.upload_id);
    const assembled = path.join(dir, 'assembled');
    try {
      for (let i = 0; i < count; i++) {
        const stat = await fs.stat(path.join(dir, i + '.part')).catch(() => null);
        if (!stat || stat.size !== Math.min(CHUNK, meta.size - i * CHUNK)) fail('UPLOAD_INCOMPLETE');
      }
      async function* parts() {
        for (let i = 0; i < count; i++) yield* streams.createReadStream(path.join(dir, i + '.part'));
      }
      await pipeline(parts(), streams.createWriteStream(assembled, { mode: 0o600 }));
      const result = await saveFile(assembled, meta.filename, meta.mime, meta.size, meta.folderId);
      await fs.rm(dir, { recursive: true, force: true });
      return result;
    } finally { finishing.delete(args.upload_id); await fs.unlink(assembled).catch(() => {}); }
  }
  if (name === 'upload_media') {
    const filename = args.filename, mime = args.mime_type, encoded = args.base64;
    if (typeof filename !== 'string' || !filename || filename.length > 200 ||
      path.win32.basename(path.posix.basename(filename)) !== filename || /[\x00-\x1f]/.test(filename) ||
      !['image/png','image/jpeg','image/webp','video/mp4','audio/mpeg'].includes(mime) ||
      typeof encoded !== 'string' || !encoded.length || encoded.length > 8 * 1024 * 1024 ||
      encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) fail('INVALID_MEDIA');
    const data = Buffer.from(encoded, 'base64');
    if (!data.length || data.length > 6 * 1024 * 1024) fail('INVALID_MEDIA');
    if (args.folder_id && !safeId(args.folder_id)) fail('INVALID_FOLDER');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tecplay-mcp-'));
    const file = path.join(dir, 'upload');
    try {
      await fs.writeFile(file, data, { mode: 0o600 });
      return await saveFile(file, filename, mime, data.length, args.folder_id);
    } finally { await fs.unlink(file).catch(() => {}); await fs.rmdir(dir).catch(() => {}); }
  }
  fail('UNKNOWN_TOOL');
}
module.exports = { definitions, scopesOf, campaignActor, executeCampaign };

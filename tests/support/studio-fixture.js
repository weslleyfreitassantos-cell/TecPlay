'use strict';
// Servidor real em banco temporário, com atalhos para criar telas, mídias, playlists e campanhas.
const crypto = require('node:crypto');
const { createApp } = require('../../src/server');
const { get, all, run, nowIso } = require('../../src/db');

const uid = () => crypto.randomUUID();
const brazilDate = (offsetDays = 0) => new Date(Date.now() - 3 * 3600_000 + offsetDays * 86400_000).toISOString().slice(0, 10);

async function startStudio(options = {}) {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: uid(), seed: true, ...options });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const db = runtime.db;
  const client = () => {
    let cookie = '';
    return async (method, path, body, headers = {}) => {
      const response = await fetch(base + path, {
        method,
        headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      const received = response.headers.getSetCookie();
      if (received.length) cookie = received.map((value) => value.split(';')[0]).join('; ');
      const text = await response.text();
      let parsed = null;
      try { parsed = JSON.parse(text); } catch (_) { /* página HTML */ }
      return { status: response.status, body: parsed, text };
    };
  };
  const admin = client();
  const login = await admin('POST', '/api/auth/login', { email: 'admin@cocacola.local', password: 'TechPlay123!' });
  const orgId = login.body.user.organizationId;
  const customerId = orgId.replace(/^customer-/, '');

  const studio = { runtime, base, db, client, admin, anonymous: client(), orgId, customerId };
  studio.media = async (name = 'peca.png', organizationId = orgId) => {
    const id = uid(); const stamp = nowIso();
    await run(db, `INSERT INTO media_assets(id,organization_id,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,created_at,updated_at)
      VALUES(?,?,'IMAGE',?,?,'image/png',100,?,?,?)`, [id, organizationId, name, `fake/${id}`, `sha-${id}`, stamp, stamp]);
    return id;
  };
  studio.screen = async (name = 'Tela', { deviceStatus = 'AUTHORIZED' } = {}) => {
    const stamp = nowIso(); const licenseId = uid(); const terminalId = uid();
    const deviceUuid = `dev-${uid()}`; const secret = crypto.randomBytes(24).toString('hex');
    await run(db, `INSERT INTO licenses(id,customer_id,owner_organization_id,allocated_organization_id,license_number,status,valid_until,created_at,updated_at)
      VALUES(?,?,?,?,?,'ACTIVE',?,?,?)`, [licenseId, customerId, orgId, orgId, `L-${licenseId.slice(0, 8)}`, new Date(Date.now() + 864e6).toISOString(), stamp, stamp]);
    await run(db, `INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at)
      VALUES(?,?,?,?,?,'ACTIVE',?,?)`, [terminalId, customerId, orgId, licenseId, name, stamp, stamp]);
    await run(db, `INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,secret_hash,secret_confirmed_at,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,'T','B','13','1',?,?,?,?)`, [uid(), customerId, orgId, terminalId, deviceUuid, crypto.createHash('sha256').update(secret).digest('hex'), stamp, deviceStatus, stamp, stamp, stamp]);
    return { terminalId, licenseId, deviceUuid, name, auth: { Authorization: `Device ${secret}` } };
  };
  studio.playlist = async (mediaIds, name = 'Grade') => {
    const id = uid(); const stamp = nowIso(); const items = [];
    await run(db, "INSERT INTO playlists(id,organization_id,name,status,version,created_at,updated_at) VALUES(?,?,?,'ACTIVE',1,?,?)", [id, orgId, name, stamp, stamp]);
    for (const [index, mediaId] of mediaIds.entries()) {
      const itemId = uid();
      await run(db, `INSERT INTO playlist_items(id,playlist_id,media_asset_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at)
        VALUES(?,?,?,?,10,0,'main',?,?)`, [itemId, id, mediaId, (index + 1) * 1000, stamp, stamp]);
      items.push({ id: itemId, mediaId });
    }
    return { id, name, items };
  };
  studio.assign = (screen, playlist, assignedAt = new Date(Date.now() - 3600_000).toISOString()) => run(db,
    'INSERT INTO terminal_playlist_assignments(id,organization_id,terminal_id,playlist_id,assigned_at,active) VALUES(?,?,?,?,?,1)',
    [uid(), orgId, screen.terminalId, playlist.id, assignedAt]);
  studio.campaign = async (fields = {}) => {
    const created = await admin('POST', '/api/org/commercial/campaigns', { name: 'Campanha', status: 'AWAITING_MATERIAL', startDate: brazilDate(), endDate: brazilDate(), targetPlays: 100, ...fields });
    if (created.status !== 200) throw new Error(`campanha: ${created.text}`);
    return created.body.campaign;
  };
  studio.approvedMaterial = async (campaignId, mediaAssetId) => {
    const sent = await admin('POST', `/api/org/commercial/campaigns/${campaignId}/materials`, { title: 'Peça', mediaAssetId });
    const reviewed = await admin('POST', `/api/org/commercial/campaigns/${campaignId}/materials/${sent.body.material.id}/review`, { status: 'APPROVED' });
    if (reviewed.status !== 200) throw new Error(`material: ${reviewed.text}`);
    return sent.body.material.id;
  };
  studio.setStatus = (campaignId, status) => admin('POST', `/api/org/commercial/campaigns/${campaignId}/status`, { status });
  studio.profile = async (fields) => {
    const email = `${uid()}@portal.test`;
    const created = await admin('POST', '/api/org/commercial/profiles', { loginEmail: email, loginPassword: 'portal-teste-1', ...fields });
    if (created.status !== 200) throw new Error(`perfil: ${created.text}`);
    const session = client();
    const entered = await session('POST', '/api/auth/login', { email, password: 'portal-teste-1' });
    if (entered.status !== 200) throw new Error(`login: ${entered.text}`);
    return { ...created.body.profile, session };
  };
  studio.play = async (fields) => {
    const stamp = nowIso();
    const row = { campaign_id: null, playlist_item_id: 'item', device_uuid: 'device', ...fields };
    await run(db, `INSERT INTO playback_events(id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,media_original_filename,media_type,campaign_id,played_at,duration_seconds,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,'IMAGE',?,?,10,?)`, [uid(), uid(), orgId, row.terminal_id, row.device_uuid, row.playlist_id, row.playlist_item_id, row.media_asset_id, row.name || null, row.campaign_id, stamp, stamp]);
  };
  studio.manifest = async (screen) => (await studio.anonymous('GET', `/api/player/manifest/${screen.deviceUuid}`, undefined, screen.auth)).body.manifest;
  studio.sendPlays = async (screen, events) => (await studio.anonymous('POST', '/api/player/playback/batch', { deviceUuid: screen.deviceUuid, events }, screen.auth)).body;
  studio.close = async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await runtime.close();
  };
  return studio;
}

async function withStudio(options, run_) {
  const studio = await startStudio(options);
  try { await run_(studio); } finally { await studio.close(); }
}

module.exports = { withStudio, uid, brazilDate, get, all, run, nowIso };

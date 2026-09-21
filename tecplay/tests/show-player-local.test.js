const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');

const { createApp } = require('../src/server');
const { get, run } = require('../src/db');

async function setup() {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => {
    const httpServer = runtime.app.listen(0, '127.0.0.1', () => resolve(httpServer));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const jars = { admin: '', tenant: '' };
  async function api(jarName, endpoint, options = {}) {
    const response = await fetch(base + endpoint, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(jars[jarName] ? { Cookie: jars[jarName] } : {}),
        ...(options.headers || {}),
      },
    });
    const cookie = response.headers.get('set-cookie');
    if (cookie) jars[jarName] = cookie.split(';')[0];
    return { status: response.status, body: await response.json() };
  }
  return {
    runtime,
    server,
    base,
    api,
    close: () => new Promise((resolve) => server.close(async () => { await runtime.close(); resolve(); })),
  };
}

test('player Show local registra, ativa, sincroniza, baixa mídia e envia playback', async () => {
  const app = await setup();
  const mediaRoot = path.resolve(__dirname, '..', 'data', 'media');
  const storageKey = `tests/${crypto.randomUUID()}.png`;
  const mediaPath = path.join(mediaRoot, storageKey);
  const content = Buffer.from('show-player-local-fixture');
  const sha256 = crypto.createHash('sha256').update(content).digest('hex');
  try {
    assert.equal((await app.api('tenant', '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }),
    })).status, 200);

    const deviceId = crypto.randomUUID();
    const deviceSecret = 'a'.repeat(64);
    const deviceSecretHash = crypto.createHash('sha256').update(deviceSecret).digest('hex');
    let result = await app.api('', '/api/player/show/device-register', {
      method: 'POST',
      body: JSON.stringify({ deviceId, activationCode: '000000', deviceSecretHash }),
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.status, 'unpaired');
    assert.match(result.body.activationCode, /^\d{6}$/);

    const license = await get(app.runtime.db, `SELECT l.id FROM licenses l
      JOIN organizations o ON o.id=l.allocated_organization_id
      WHERE o.name='Coca-Cola' AND l.status='AVAILABLE' LIMIT 1`);
    assert.ok(license);
    result = await app.api('tenant', '/api/studio/activate', {
      method: 'POST',
      body: JSON.stringify({ activationCode: result.body.activationCode, terminalName: 'Show Local TV', licenseId: license.id }),
    });
    assert.equal(result.status, 200);
    const terminalId = result.body.activation.terminalId;

    await fs.mkdir(path.dirname(mediaPath), { recursive: true });
    await fs.writeFile(mediaPath, content);
    const organization = await get(app.runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
    const playlistId = crypto.randomUUID();
    const assetId = crypto.randomUUID();
    const itemId = crypto.randomUUID();
    const stamp = new Date().toISOString();
    await run(app.runtime.db, `INSERT INTO media_assets
      (id,organization_id,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)`, [assetId, organization.id, 'IMAGE', 'fixture.png', storageKey, 'image/png', content.length, sha256, stamp, stamp]);
    await run(app.runtime.db, `INSERT INTO playlists
      (id,organization_id,name,playback_mode,status,version,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?)`, [playlistId, organization.id, 'Show Local Playlist', 'LOOP', 'ACTIVE', 2, stamp, stamp]);
    await run(app.runtime.db, `INSERT INTO playlist_items
      (id,playlist_id,media_asset_id,sort_order,duration_seconds,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?)`, [itemId, playlistId, assetId, 0, 7, stamp, stamp]);
    await run(app.runtime.db, `INSERT INTO terminal_playlist_assignments
      (id,organization_id,terminal_id,playlist_id,assigned_at,active)
      VALUES(?,?,?,?,?,1)`, [crypto.randomUUID(), organization.id, terminalId, playlistId, stamp]);

    result = await app.api('', '/api/player/show/player-manifest', {
      method: 'POST',
      body: JSON.stringify({ deviceId, deviceSecret }),
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.status, 'paired');
    assert.equal(result.body.manifest.schema, 'show.manifest/v2');
    assert.equal(result.body.manifest.playlist[0].id, assetId);
    assert.equal(result.body.manifest.playlist[0].durationSeconds, 7);
    assert.match(result.body.manifest.playlist[0].url, /\/api\/player\/show\/media\//);

    result = await app.api('tenant', '/api/org/templates', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Template Show Local',
        width: 1920,
        height: 1080,
        frames: [
          { name: 'Conteúdo principal', frameType: 'MEDIA', x: 0, y: 0, width: 1920, height: 900, zIndex: 0, config: { playlistId } },
          { name: 'Rodapé', frameType: 'MEDIA', x: 0, y: 900, width: 1920, height: 180, zIndex: 1, config: { playlistId, role: 'FOOTER' } },
        ],
      }),
    });
    assert.equal(result.status, 200);
    const templateId = result.body.template.id;
    result = await app.api('tenant', `/api/org/terminals/${terminalId}/template`, {
      method: 'PUT',
      body: JSON.stringify({ templateId }),
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.assignment.template_id, templateId);

    result = await app.api('', '/api/player/show/player-manifest', {
      method: 'POST',
      body: JSON.stringify({ deviceId, deviceSecret }),
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.manifest.schema, 'show.manifest/v3');
    assert.equal(result.body.manifest.template.id, templateId);
    assert.equal(result.body.manifest.template.frames.length, 2);
    assert.equal(result.body.manifest.template.frames[1].role, 'FOOTER');
    assert.equal(result.body.manifest.template.frames[0].playlist[0].playlistId, playlistId);
    assert.equal(result.body.manifest.template.frames[1].playlist[0].playlistId, playlistId);
    assert.ok(result.body.manifest.syncPlaylist.length >= 1);

    const terminalDetail = await app.api('tenant', `/api/studio/terminals/${terminalId}`);
    assert.equal(terminalDetail.status, 200);
    assert.equal(terminalDetail.body.terminal.template_id, templateId);

    const media = await fetch(result.body.manifest.playlist[0].url);
    assert.equal(media.status, 200);
    assert.equal(Buffer.from(await media.arrayBuffer()).toString(), content.toString());

    result = await app.api('', '/api/player/show/playback-events', {
      method: 'POST',
      body: JSON.stringify({
        deviceId,
        deviceSecret,
        playerVersion: 'local-test',
        events: [{ id: crypto.randomUUID(), revision: result.body.manifest.revision, assetId, eventType: 'PLAY_COMPLETED', occurredAt: stamp }],
      }),
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.accepted, 1);

    result = await app.api('', '/api/player/show/heartbeat', {
      method: 'POST',
      body: JSON.stringify({ deviceId, deviceSecret, currentRevision: 2, targetRevision: 2, syncState: 'ACTIVE', playerState: 'PLAYING', storageFreeBytes: 10, storageTotalBytes: 20 }),
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.authorization, 'AUTHORIZED');
    const storedDevice = await get(app.runtime.db, 'SELECT current_revision, sync_state, player_state FROM devices WHERE device_uuid=?', [deviceId]);
    assert.equal(storedDevice.current_revision, 2);
    assert.equal(storedDevice.sync_state, 'ACTIVE');
    assert.equal(storedDevice.player_state, 'PLAYING');
  } finally {
    await fs.rm(mediaPath, { force: true });
    await app.close();
  }
});

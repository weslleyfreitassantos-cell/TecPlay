'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/server');
const { get, run, nowIso } = require('../src/db');

test('Issues #224 e #222: Drill de backup online (VACUUM INTO) + restore com integridade, /health e Studio progress bar opcional', async () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-224-drill-'));
  const origDbPath = path.join(workDir, 'live.sqlite');
  const backupDbPath = path.join(workDir, 'backup-restored.sqlite');
  const mediaDir = path.join(workDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });

  const runtime1 = await createApp({ dbPath: origDbPath, mediaRoot: mediaDir, sessionSecret: crypto.randomUUID(), seed: true });
  const server1 = await new Promise((resolve) => { const s = runtime1.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base1 = `http://127.0.0.1:${server1.address().port}`;

  try {
    // 1. /health responde OK
    const healthRes = await fetch(`${base1}/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');

    // 2. Autenticar e criar dados de negócio (playlist com showProgressBar=false default + geofence + PoP)
    const loginRes = await fetch(`${base1}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' })
    });
    assert.equal(loginRes.status, 200);
    const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];

    const plRes = await fetch(`${base1}/api/org/playlists`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'Playlist Homologação Drill', items: [] })
    });
    assert.equal(plRes.status, 200);
    const pl = (await plRes.json()).playlist;
    assert.equal(Number(pl.show_progress_bar || 0), 0, 'Barra de progresso deve iniciar desligada por padrão (#222)');

    const gfRes = await fetch(`${base1}/api/org/mobility/geofences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'Cerca Backup Drill', latitude: -20.315, longitude: -40.312, radiusMeters: 300 })
    });
    assert.equal(gfRes.status, 200);

    // 3. Executar backup online quente via VACUUM INTO (sem derrubar servidor)
    const escapedBackup = backupDbPath.replace(/'/g, "''");
    await run(runtime1.db, `VACUUM INTO '${escapedBackup}'`);
    assert.ok(fs.existsSync(backupDbPath));
    assert.ok(fs.statSync(backupDbPath).size > 16384);
  } finally {
    await new Promise((r) => server1.close(r));
    await runtime1.close();
  }

  // 4. Simular rollback/restore subindo um novo servidor exclusivamente a partir do backup restaurado
  const runtime2 = await createApp({ dbPath: backupDbPath, mediaRoot: mediaDir, sessionSecret: crypto.randomUUID(), seed: false });
  const server2 = await new Promise((resolve) => { const s = runtime2.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base2 = `http://127.0.0.1:${server2.address().port}`;
  try {
    const integrity = await get(runtime2.db, 'PRAGMA integrity_check');
    assert.equal(integrity.integrity_check, 'ok', 'Banco restaurado deve passar no PRAGMA integrity_check');
    const restoredPl = await get(runtime2.db, 'SELECT name, show_progress_bar FROM playlists WHERE name=?', ['Playlist Homologação Drill']);
    assert.ok(restoredPl, 'Playlist criada antes do backup deve existir após restore');
    assert.equal(Number(restoredPl.show_progress_bar), 0);
    const restoredGf = await get(runtime2.db, 'SELECT name, radius_meters FROM mobility_geofences WHERE name=?', ['Cerca Backup Drill']);
    assert.ok(restoredGf, 'Geofence criada antes do backup deve existir após restore');
    assert.equal(Number(restoredGf.radius_meters), 300);
    assert.equal((await fetch(`${base2}/health`)).status, 200);
  } finally {
    await new Promise((r) => server2.close(r));
    await runtime2.close();
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});

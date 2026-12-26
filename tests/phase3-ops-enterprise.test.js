'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/server');
const { openDatabase, closeDatabase, get } = require('../src/db');
const { runOnlineSqliteBackup, pruneAndroidArtifacts, validateMediaSignature } = require('../src/shared/ops-maintenance');

test('Fase 3 Ops Enterprise: VACUUM INTO + retenção, /metrics Prometheus, /ops/health, magic bytes e revogação de sessão', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-phase3-'));
  const dbPath = path.join(tmpRoot, 'tecplay.sqlite');
  const backupDir = path.join(tmpRoot, 'backups');
  const runtime = await createApp({ dbPath, backupDir, sessionSecret: crypto.randomUUID(), seed: true, dynamicTemplatesAutoRefresh: false });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;

  const client = () => {
    let cookie = '';
    return async (method, urlPath, body) => {
      const res = await fetch(base + urlPath, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(cookie ? { Cookie: cookie } : {})
        },
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
      if (setCookies.length) cookie = setCookies.map((v) => v.split(';')[0]).join('; ');
      return { status: res.status, text: await res.text() };
    };
  };

  try {
    // 1. /metrics bloqueado para anônimo (401)
    assert.equal((await fetch(base + '/metrics')).status, 401);

    // 2. Super Admin acessa /metrics e /api/admin/ops/health + dispara backup online VACUUM INTO
    const admin = client();
    assert.equal((await admin('POST', '/api/auth/login', { email: 'admin@techplay.local', password: 'TechPlay123!' })).status, 200);

    const backupRes = await admin('POST', '/api/admin/ops/backup', {});
    assert.equal(backupRes.status, 200);
    const backupBody = JSON.parse(backupRes.text);
    assert.equal(backupBody.backup.skipped, false);
    assert.ok(fs.existsSync(backupBody.backup.path), 'Arquivo de backup VACUUM INTO deve existir');
    assert.ok(backupBody.backup.sizeBytes > 4096);

    // Verifica que o backup SQLite é 100% íntegro e legível
    const verifyDb = await openDatabase(backupBody.backup.path);
    try {
      const u = await get(verifyDb, "SELECT email FROM users WHERE role='SUPER_ADMIN' LIMIT 1");
      assert.equal(u.email, 'admin@techplay.local');
    } finally {
      await closeDatabase(verifyDb);
    }

    // Retenção automática: mantém somente os 2 mais recentes
    await new Promise((r) => setTimeout(r, 15));
    await runOnlineSqliteBackup(runtime.db, { dbPath, backupDir, retentionCount: 2 });
    await new Promise((r) => setTimeout(r, 15));
    const third = await runOnlineSqliteBackup(runtime.db, { dbPath, backupDir, retentionCount: 2 });
    assert.equal(third.retainedCount, 2);
    assert.equal(third.deletedOld, 1);

    // /metrics Prometheus + /api/admin/ops/health
    const metricsRes = await admin('GET', '/metrics');
    assert.equal(metricsRes.status, 200);
    assert.ok(metricsRes.text.includes('tecplay_http_requests_total{status="2xx"}'));
    assert.ok(metricsRes.text.includes('tecplay_sqlite_size_bytes'));
    assert.ok(metricsRes.text.includes('tecplay_backups_total 1'));

    const opsHealth = await admin('GET', '/api/admin/ops/health');
    assert.equal(opsHealth.status, 200);
    const opsData = JSON.parse(opsHealth.text).ops;
    assert.ok(opsData.sqlite.size_bytes > 0);
    assert.equal(opsData.backups.total_runs, 1);

    // 3. Retenção de artefatos Android (.work e logs antigos)
    const artRoot = path.join(tmpRoot, 'android-art');
    const staleWork = path.join(artRoot, '.work', 'stale-job');
    const freshWork = path.join(artRoot, '.work', 'fresh-job');
    const logsDir = path.join(artRoot, 'logs');
    fs.mkdirSync(staleWork, { recursive: true });
    fs.mkdirSync(freshWork, { recursive: true });
    fs.mkdirSync(logsDir, { recursive: true });
    const oldDate = new Date(Date.now() - 40 * 86400_000);
    fs.utimesSync(staleWork, oldDate, oldDate);
    const staleLog = path.join(logsDir, 'old.log');
    const freshLog = path.join(logsDir, 'new.log');
    fs.writeFileSync(staleLog, 'old');
    fs.utimesSync(staleLog, oldDate, oldDate);
    fs.writeFileSync(freshLog, 'new');
    const pruned = await pruneAndroidArtifacts({ artifactsRoot: artRoot, maxWorkAgeMs: 3600_000, maxLogAgeDays: 30 });
    assert.equal(pruned.removedWorkDirs, 1);
    assert.equal(pruned.removedLogs, 1);
    assert.ok(fs.existsSync(freshWork) && fs.existsSync(freshLog));

    // 4. Magic bytes: bloqueia HTML/script disfarçado de MP4 no upload e valida modo estrito
    const xssFile = path.join(tmpRoot, 'evil.mp4');
    fs.writeFileSync(xssFile, '<html><script>alert(1)</script></html>');
    assert.equal((await validateMediaSignature(xssFile, 'video/mp4', { strict: false })).ok, false);

    const validMp4 = path.join(tmpRoot, 'real.mp4');
    fs.writeFileSync(validMp4, Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]));
    assert.equal((await validateMediaSignature(validMp4, 'video/mp4', { strict: true })).ok, true);
    const badMp4 = path.join(tmpRoot, 'bad.mp4');
    fs.writeFileSync(badMp4, Buffer.from('not a real mp4 file'));
    assert.equal((await validateMediaSignature(badMp4, 'video/mp4', { strict: true })).ok, false);

    // 5. Troca de senha via PATCH /api/admin/users/:id revoga imediatamente sessão ativa do usuário
    const tenant = client();
    const tLogin = await tenant('POST', '/api/auth/login', { email: 'admin@cocacola.local', password: 'TechPlay123!' });
    assert.equal(tLogin.status, 200);
    const tUser = JSON.parse(tLogin.text).user;
    assert.equal((await tenant('GET', '/api/auth/me')).status, 200);

    const pwdUpdate = await admin('PATCH', `/api/admin/users/${encodeURIComponent(tUser.id)}`, {
      name: tUser.name, email: tUser.email, status: 'ACTIVE', password: 'NewStrongPassword99!'
    });
    assert.equal(pwdUpdate.status, 200);
    assert.equal((await tenant('GET', '/api/studio/analytics')).status, 401, 'Sessão antiga deve ser revogada (401) após troca de senha');
    const meAfter = await tenant('GET', '/api/auth/me');
    assert.equal(JSON.parse(meAfter.text).user, null, '/api/auth/me deve retornar user: null após revogação');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await runtime.close();
    try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch (_) {}
  }
});

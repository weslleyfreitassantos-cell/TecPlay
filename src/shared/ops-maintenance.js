'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { get, run } = require('../db');

function logStructured(level, event, fields = {}) {
  if (process.env.TECPLAY_LOG_JSON === '1' || process.env.NODE_ENV === 'production') {
    const line = JSON.stringify({ ts: new Date().toISOString(), level, event, ...fields });
    if (level === 'error') console.error(line);
    else console.log(line);
  }
}

async function readHeadBytes(filePath, length = 32) {
  const fh = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(length);
    const { bytesRead } = await fh.read(buf, 0, length, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

async function validateMediaSignature(filePath, mimeType, { strict = process.env.NODE_ENV === 'production' || process.env.TECPLAY_STRICT_MAGIC_BYTES === '1' } = {}) {
  const head = await readHeadBytes(filePath, 32);
  if (!head.length) return { ok: false, reason: 'EMPTY_FILE' };
  const textHead = head.toString('utf8').trimStart().toLowerCase();
  const isBlockedExecutableOrMarkup =
    textHead.startsWith('<!doctype') ||
    textHead.startsWith('<html') ||
    textHead.startsWith('<script') ||
    textHead.startsWith('<svg') ||
    textHead.startsWith('<?php') ||
    textHead.startsWith('#!') ||
    (head.length >= 2 && head[0] === 0x4d && head[1] === 0x5a) || // MZ (PE/EXE)
    (head.length >= 4 && head[0] === 0x7f && head[1] === 0x45 && head[2] === 0x4c && head[3] === 0x46); // ELF
  if (isBlockedExecutableOrMarkup) return { ok: false, reason: 'DISGUISED_ACTIVE_CONTENT' };
  if (!strict) return { ok: true };

  const mime = String(mimeType || '').toLowerCase();
  if (mime === 'image/png') {
    const ok = head.length >= 8 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
    return ok ? { ok: true } : { ok: false, reason: 'INVALID_PNG_MAGIC' };
  }
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    const ok = head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    return ok ? { ok: true } : { ok: false, reason: 'INVALID_JPEG_MAGIC' };
  }
  if (mime === 'image/webp') {
    const ok = head.length >= 12 && head.subarray(0, 4).toString('ascii') === 'RIFF' && head.subarray(8, 12).toString('ascii') === 'WEBP';
    return ok ? { ok: true } : { ok: false, reason: 'INVALID_WEBP_MAGIC' };
  }
  if (mime === 'video/mp4') {
    const ok = head.length >= 12 && head.subarray(4, 8).toString('ascii') === 'ftyp';
    return ok ? { ok: true } : { ok: false, reason: 'INVALID_MP4_MAGIC' };
  }
  if (mime === 'audio/mpeg' || mime === 'audio/mp3') {
    const isId3 = head.length >= 3 && head.subarray(0, 3).toString('ascii') === 'ID3';
    const isSync = head.length >= 2 && head[0] === 0xff && (head[1] & 0xe0) === 0xe0;
    return (isId3 || isSync) ? { ok: true } : { ok: false, reason: 'INVALID_MP3_MAGIC' };
  }
  return { ok: true };
}

async function runOnlineSqliteBackup(db, { dbPath, backupDir, retentionCount = 14 } = {}) {
  if (!dbPath || dbPath === ':memory:') {
    return { skipped: true, reason: 'IN_MEMORY_DB' };
  }
  const targetDir = backupDir || path.join(path.dirname(dbPath), 'backups');
  await fs.promises.mkdir(targetDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `tecplay-backup-${stamp}.sqlite`;
  const tmpPath = path.join(targetDir, `${fileName}.tmp`);
  const finalPath = path.join(targetDir, fileName);
  const escapedTmp = tmpPath.replaceAll("'", "''");
  try {
    await run(db, `VACUUM INTO '${escapedTmp}'`);
    await fs.promises.rename(tmpPath, finalPath);
  } catch (error) {
    await fs.promises.rm(tmpPath, { force: true }).catch(() => {});
    throw error;
  }
  const stat = await fs.promises.stat(finalPath);
  const keep = Math.max(1, Number(retentionCount) || 14);
  const allBackups = (await fs.promises.readdir(targetDir))
    .filter((f) => f.startsWith('tecplay-backup-') && f.endsWith('.sqlite'))
    .sort()
    .reverse();
  let deletedOld = 0;
  for (const stale of allBackups.slice(keep)) {
    await fs.promises.rm(path.join(targetDir, stale), { force: true }).catch(() => {});
    deletedOld += 1;
  }
  const result = {
    skipped: false,
    filename: fileName,
    path: finalPath,
    sizeBytes: stat.size,
    retainedCount: Math.min(allBackups.length, keep),
    deletedOld,
    createdAt: new Date().toISOString()
  };
  logStructured('info', 'sqlite_online_backup', result);
  return result;
}

async function pruneAndroidArtifacts({ artifactsRoot, maxWorkAgeMs = 2 * 3600_000, maxLogAgeDays = 30 } = {}) {
  if (!artifactsRoot || !fs.existsSync(artifactsRoot)) return { removedWorkDirs: 0, removedLogs: 0 };
  const now = Date.now();
  let removedWorkDirs = 0;
  let removedLogs = 0;
  const workDir = path.join(artifactsRoot, '.work');
  if (fs.existsSync(workDir)) {
    const entries = await fs.promises.readdir(workDir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const full = path.join(workDir, entry.name);
      const st = await fs.promises.stat(full).catch(() => null);
      if (st && (now - st.mtimeMs) > maxWorkAgeMs) {
        await fs.promises.rm(full, { recursive: true, force: true }).catch(() => {});
        removedWorkDirs += 1;
      }
    }
  }
  const logsDir = path.join(artifactsRoot, 'logs');
  const maxLogMs = Math.max(1, Number(maxLogAgeDays) || 30) * 86400_000;
  if (fs.existsSync(logsDir)) {
    const entries = await fs.promises.readdir(logsDir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const full = path.join(logsDir, entry.name);
      const st = await fs.promises.stat(full).catch(() => null);
      if (st && (now - st.mtimeMs) > maxLogMs) {
        await fs.promises.rm(full, { force: true }).catch(() => {});
        removedLogs += 1;
      }
    }
  }
  return { removedWorkDirs, removedLogs };
}

function createOpsController({ db, dbPath, backupDir, artifactsRoot, requireRole, connectionWindowMs = 90_000 }) {
  const startedAtMs = Date.now();
  const statusCounts = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
  const latencies = [];
  let inFlight = 0;
  let backupsTotal = 0;
  let lastBackup = null;
  let backupTimer = null;

  const middleware = (req, res, next) => {
    const t0 = process.hrtime.bigint();
    inFlight += 1;
    res.on('finish', () => {
      inFlight = Math.max(0, inFlight - 1);
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      latencies.push(ms);
      if (latencies.length > 500) latencies.shift();
      const cls = `${Math.floor(res.statusCode / 100)}xx`;
      if (Object.hasOwn(statusCounts, cls)) statusCounts[cls] += 1;
    });
    next();
  };

  function p95LatencyMs() {
    if (!latencies.length) return 0;
    const sorted = [...latencies].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
    return Math.round(sorted[idx] * 100) / 100;
  }

  function fileSizeSafe(p) {
    try { return p && p !== ':memory:' && fs.existsSync(p) ? fs.statSync(p).size : 0; } catch (_) { return 0; }
  }

  function validMetricsToken(req) {
    const expected = String(process.env.TECPLAY_METRICS_TOKEN || '').trim();
    if (!expected) return false;
    const auth = String(req.get('authorization') || '');
    const m = /^Bearer\s+(.+)$/i.exec(auth);
    if (!m) return false;
    const a = Buffer.from(m[1]);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  async function collectSnapshot() {
    const mem = process.memoryUsage();
    const cutoff = new Date(Date.now() - connectionWindowMs).toISOString();
    const fleet = await get(db, `SELECT
      COUNT(*) AS total_screens,
      SUM(CASE WHEN EXISTS (SELECT 1 FROM devices d WHERE d.terminal_id=t.id AND d.status='AUTHORIZED' AND d.last_seen_at>=?) THEN 1 ELSE 0 END) AS online_screens
      FROM terminals t WHERE t.status='ACTIVE'`, [cutoff]).catch(() => ({ total_screens: 0, online_screens: 0 }));
    return {
      uptime_seconds: Math.round((Date.now() - startedAtMs) / 1000),
      memory: { rss_bytes: mem.rss, heap_used_bytes: mem.heapUsed, heap_total_bytes: mem.heapTotal },
      http: { in_flight: inFlight, counts: { ...statusCounts }, p95_latency_ms: p95LatencyMs() },
      sqlite: {
        path: dbPath === ':memory:' ? ':memory:' : path.basename(dbPath),
        size_bytes: fileSizeSafe(dbPath),
        wal_size_bytes: fileSizeSafe(dbPath && dbPath !== ':memory:' ? `${dbPath}-wal` : null)
      },
      fleet: { total_screens: Number(fleet?.total_screens || 0), online_screens: Number(fleet?.online_screens || 0) },
      backups: { total_runs: backupsTotal, last_backup: lastBackup }
    };
  }

  async function runMaintenance() {
    const retention = Number(process.env.TECPLAY_BACKUP_RETENTION || 14);
    const backup = await runOnlineSqliteBackup(db, { dbPath, backupDir, retentionCount: retention });
    if (!backup.skipped) {
      backupsTotal += 1;
      lastBackup = backup;
    }
    const artifacts = await pruneAndroidArtifacts({ artifactsRoot });
    return { backup, artifacts };
  }

  function registerRoutes(app) {
    app.get('/metrics', async (req, res) => {
      const allowed = validMetricsToken(req) || req.session?.user?.role === 'SUPER_ADMIN';
      if (!allowed) return res.status(401).type('text/plain').send('Unauthorized\n');
      const snap = await collectSnapshot();
      const lines = [
        '# HELP tecplay_http_requests_total Total HTTP requests by status class',
        '# TYPE tecplay_http_requests_total counter',
        `tecplay_http_requests_total{status="2xx"} ${snap.http.counts['2xx']}`,
        `tecplay_http_requests_total{status="3xx"} ${snap.http.counts['3xx']}`,
        `tecplay_http_requests_total{status="4xx"} ${snap.http.counts['4xx']}`,
        `tecplay_http_requests_total{status="5xx"} ${snap.http.counts['5xx']}`,
        '# HELP tecplay_http_in_flight Current in-flight HTTP requests',
        '# TYPE tecplay_http_in_flight gauge',
        `tecplay_http_in_flight ${snap.http.in_flight}`,
        '# HELP tecplay_http_latency_p95_ms Rolling p95 HTTP latency in milliseconds',
        '# TYPE tecplay_http_latency_p95_ms gauge',
        `tecplay_http_latency_p95_ms ${snap.http.p95_latency_ms}`,
        '# HELP tecplay_process_resident_memory_bytes Resident set size in bytes',
        '# TYPE tecplay_process_resident_memory_bytes gauge',
        `tecplay_process_resident_memory_bytes ${snap.memory.rss_bytes}`,
        '# HELP tecplay_process_uptime_seconds Process uptime in seconds',
        '# TYPE tecplay_process_uptime_seconds gauge',
        `tecplay_process_uptime_seconds ${snap.uptime_seconds}`,
        '# HELP tecplay_sqlite_size_bytes Main SQLite database file size in bytes',
        '# TYPE tecplay_sqlite_size_bytes gauge',
        `tecplay_sqlite_size_bytes ${snap.sqlite.size_bytes}`,
        '# HELP tecplay_sqlite_wal_size_bytes SQLite WAL file size in bytes',
        '# TYPE tecplay_sqlite_wal_size_bytes gauge',
        `tecplay_sqlite_wal_size_bytes ${snap.sqlite.wal_size_bytes}`,
        '# HELP tecplay_screens_total Active screens count',
        '# TYPE tecplay_screens_total gauge',
        `tecplay_screens_total ${snap.fleet.total_screens}`,
        '# HELP tecplay_screens_online Online screens count',
        '# TYPE tecplay_screens_online gauge',
        `tecplay_screens_online ${snap.fleet.online_screens}`,
        '# HELP tecplay_backups_total Successful online backups in this process',
        '# TYPE tecplay_backups_total counter',
        `tecplay_backups_total ${snap.backups.total_runs}`
      ];
      return res.status(200).type('text/plain; version=0.0.4; charset=utf-8').send(lines.join('\n') + '\n');
    });

    app.get('/api/admin/ops/health', requireRole('SUPER_ADMIN'), async (req, res) => {
      return res.status(200).json({ success: true, ops: await collectSnapshot() });
    });

    app.post('/api/admin/ops/backup', requireRole('SUPER_ADMIN'), async (req, res) => {
      try {
        const result = await runMaintenance();
        return res.status(200).json({ success: true, ...result });
      } catch (error) {
        logStructured('error', 'sqlite_online_backup_failed', { error: error.message });
        return res.status(500).json({ success: false, code: 'OPS_BACKUP_FAILED', message: 'Falha ao executar backup online do banco.' });
      }
    });
  }

  function startTimers() {
    if (dbPath && dbPath !== ':memory:' && (process.env.NODE_ENV === 'production' || process.env.TECPLAY_AUTO_BACKUP_INTERVAL_MS)) {
      const intervalMs = Math.max(60_000, Number(process.env.TECPLAY_AUTO_BACKUP_INTERVAL_MS || 6 * 3600_000));
      backupTimer = setInterval(() => void runMaintenance().catch((err) => logStructured('error', 'scheduled_backup_failed', { error: err.message })), intervalMs);
      backupTimer.unref?.();
    }
  }

  function stopTimers() {
    if (backupTimer) {
      clearInterval(backupTimer);
      backupTimer = null;
    }
  }

  return { middleware, registerRoutes, runMaintenance, collectSnapshot, startTimers, stopTimers };
}

module.exports = {
  logStructured,
  validateMediaSignature,
  runOnlineSqliteBackup,
  pruneAndroidArtifacts,
  createOpsController
};

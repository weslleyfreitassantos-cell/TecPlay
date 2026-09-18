const crypto = require('node:crypto');
const fs = require('node:fs');
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');

function request(base, jar, route, options = {}) {
  return fetch(base + route, { ...options, headers: { 'content-type': 'application/json', ...(options.headers || {}), ...(jar.cookie ? { cookie: jar.cookie } : {}) } }).then(async r => {
    const set = r.headers.get('set-cookie'); if (set) jar.cookie = set.split(';')[0];
    const text = await r.text(); let body; try { body = JSON.parse(text); } catch { body = text; }
    return { status: r.status, body, headers: r.headers };
  });
}

async function build(base, jar, orgId, expectedPackage, expectedLabel, versionCode) {
  const save = await request(base, jar, `/api/admin/organizations/${orgId}/white-label`, { method: 'PUT', body: JSON.stringify({ application_id: expectedPackage, display_name: expectedLabel, version_name: `1.0.${versionCode}`, version_code: versionCode }) });
  if (save.status !== 200) throw new Error(`profile ${expectedLabel}: ${save.status} ${JSON.stringify(save.body)}`);
  const created = await request(base, jar, `/api/admin/organizations/${orgId}/android-builds`, { method: 'POST', body: '{}' });
  if (created.status !== 200) throw new Error(`queue ${expectedLabel}: ${created.status} ${JSON.stringify(created.body)}`);
  const id = created.body.job.id; const seen = [];
  for (let i = 0; i < 180; i++) {
    const result = await request(base, jar, `/api/admin/android-builds/${id}`); const job = result.body.job; if (!job) throw new Error(`job lookup failed: ${JSON.stringify(result.body)}`);
    if (!seen.includes(job.status)) seen.push(job.status);
    if (job.status === 'SUCCESS') {
      const downloaded = await fetch(base + `/api/admin/android-builds/${id}/download`, { headers: { cookie: jar.cookie } });
      if (!downloaded.ok) throw new Error(`download ${expectedLabel}: ${downloaded.status}`);
      const bytes = Buffer.from(await downloaded.arrayBuffer()); const downloadedSha = crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase();
      if (downloadedSha !== job.artifact_sha256) throw new Error(`sha mismatch ${expectedLabel}`);
      return { id, status: job.status, seen, package: expectedPackage, label: expectedLabel, versionName: job.version_name, versionCode: job.version_code, artifact: job.artifact_path, size: job.artifact_size, sha: job.artifact_sha256, downloadSha: downloadedSha };
    }
    if (job.status === 'FAILED') throw new Error(`worker failed ${expectedLabel}: ${job.error_summary}`);
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw new Error(`timeout ${expectedLabel}`);
}

(async () => {
  const runtime = await createApp({ dbPath: ':memory:', seed: true, sessionSecret: 'homologation-only' });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`; const jar = {};
  try {
    const login = await request(base, jar, '/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' }) });
    if (login.status !== 200) throw new Error(`login failed ${JSON.stringify(login.body)}`);
    const coca = await get(runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
    const createdOrg = await request(base, jar, '/api/admin/customers', { method: 'POST', body: JSON.stringify({ name: 'Tec Play' }) });
    if (createdOrg.status !== 200) throw new Error(JSON.stringify(createdOrg.body));
    const tec = await get(runtime.db, "SELECT id FROM organizations WHERE name='Tec Play'");
    const results = [await build(base, jar, tec.id, 'com.techplay.tecplayer', 'Tec Play', 101), await build(base, jar, coca.id, 'br.com.tecplay.cocacola', 'Coca-Cola', 101)];
    const audits = await new Promise((resolve, reject) => runtime.db.all("SELECT action FROM audit_logs WHERE action='ANDROID_APK_DOWNLOADED'", (e, rows) => e ? reject(e) : resolve(rows)));
    console.log(JSON.stringify({ results, downloadAudits: audits.length }, null, 2));
  } finally { await new Promise(resolve => server.close(resolve)); await runtime.close(); }
})().catch(error => { console.error(error.stack || error); process.exitCode = 1; });

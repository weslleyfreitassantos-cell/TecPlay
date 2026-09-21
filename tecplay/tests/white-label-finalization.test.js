const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const sharp = require('sharp');
const { createApp } = require('../src/server');
const { run } = require('../src/db');

async function scalar(db, sql, params = []) {
  return new Promise((resolve, reject) => db.get(sql, params, (error, row) => error ? reject(error) : resolve(row)));
}

async function setup() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tecplay-wl-finalization-'));
  process.env.WHITE_LABEL_DATA_DIR = dir;
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => {
    const httpServer = runtime.app.listen(0, '127.0.0.1', () => resolve(httpServer));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const jar = {};
  async function api(url, options = {}) {
    const headers = { ...(jar.cookie ? { Cookie: jar.cookie } : {}), ...(options.headers || {}) };
    const response = await fetch(base + url, { ...options, headers });
    const cookie = response.headers.get('set-cookie');
    if (cookie) jar.cookie = cookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  }
  return {
    runtime,
    server,
    dir,
    base,
    jar,
    api,
    close: () => new Promise(resolve => server.close(async () => { await runtime.close(); await fs.rm(dir, { recursive: true, force: true }); resolve(); }))
  };
}

async function insertJob(db, values) {
  await run(db, `INSERT INTO android_build_jobs
    (id,organization_id,white_label_profile_id,status,application_id,display_name,version_name,version_code,core_version,snapshot_json,created_at,build_log_path,artifact_path)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
    values.id, values.organizationId, values.profileId, values.status, values.applicationId,
    values.displayName, values.versionName, values.versionCode, '0.1.0', '{}',
    new Date().toISOString(), values.logPath || null, values.artifactPath || null
  ]);
}

test('exclusão remove somente FAILED, protege SUCCESS e bloqueia cross-org', async () => {
  const s = await setup();
  const files = [];
  try {
    assert.equal((await s.api('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' }) })).status, 200);
    const org = await scalar(s.runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
    const profile = await scalar(s.runtime.db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]) || (await s.api(`/api/admin/organizations/${org.id}/white-label`)).body.profile;
    const failedId = crypto.randomUUID();
    const successId = crypto.randomUUID();
    const sibling = await s.api('/api/admin/customers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Delete Fixture' }) });
    assert.equal(sibling.status, 200);
    const siblingId = `customer-${sibling.body.customer.id}`;
    const siblingProfile = (await s.api(`/api/admin/organizations/${siblingId}/white-label`)).body.profile;
    const logsRoot = path.join(__dirname, '..', 'artifacts', 'android', 'logs');
    await fs.mkdir(logsRoot, { recursive: true });
    const failedLog = path.join(logsRoot, `${failedId}.log`);
    files.push(failedLog);
    await fs.writeFile(failedLog, 'fixture');
    await insertJob(s.runtime.db, { id: failedId, organizationId: org.id, profileId: profile.id, status: 'FAILED', applicationId: profile.application_id, displayName: profile.display_name, versionName: '8.0.0', versionCode: 800, logPath: failedLog });
    await insertJob(s.runtime.db, { id: successId, organizationId: org.id, profileId: profile.id, status: 'SUCCESS', applicationId: profile.application_id, displayName: profile.display_name, versionName: '8.0.1', versionCode: 801 });
    const siblingJobId = crypto.randomUUID();
    await insertJob(s.runtime.db, { id: siblingJobId, organizationId: siblingId, profileId: siblingProfile.id, status: 'FAILED', applicationId: siblingProfile.application_id, displayName: siblingProfile.display_name, versionName: '8.0.0', versionCode: 800 });

    const deleted = await s.api(`/api/admin/organizations/${org.id}/android-builds/${failedId}`, { method: 'DELETE' });
    assert.equal(deleted.status, 200);
    assert.equal(await scalar(s.runtime.db, 'SELECT id FROM android_build_jobs WHERE id=?', [failedId]), undefined);
    assert.equal(await fs.stat(failedLog).then(() => true).catch(() => false), false);
    assert.ok(await scalar(s.runtime.db, "SELECT id FROM audit_logs WHERE action='ANDROID_BUILD_DELETED' AND entity_id=?", [org.id]));

    const protectedSuccess = await s.api(`/api/admin/organizations/${org.id}/android-builds/${successId}`, { method: 'DELETE' });
    assert.equal(protectedSuccess.status, 200);
    assert.equal(await scalar(s.runtime.db, 'SELECT id FROM android_build_jobs WHERE id=?', [successId]), undefined);

    const crossOrg = await s.api(`/api/admin/organizations/${org.id}/android-builds/${siblingJobId}`, { method: 'DELETE' });
    assert.equal(crossOrg.status, 404);
    assert.ok(await scalar(s.runtime.db, 'SELECT id FROM android_build_jobs WHERE id=?', [siblingJobId]));
  } finally {
    for (const file of files) await fs.rm(file, { force: true }).catch(() => {});
    await s.close();
  }
});

test('ícone DERIVED usa canvas quadrado preenchido pela cor de fundo e regenera ao mudar a cor', async () => {
  const s = await setup();
  try {
    assert.equal((await s.api('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' }) })).status, 200);
    const org = await scalar(s.runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
    const initial = (await s.api(`/api/admin/organizations/${org.id}/white-label`)).body.profile;
    const saved = await s.api(`/api/admin/organizations/${org.id}/white-label`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ display_name: initial.display_name, slug: initial.slug, application_id: initial.application_id, version_name: initial.version_name, version_code: initial.version_code, primary_color: initial.primary_color, background_color: '#123456' }) });
    assert.equal(saved.status, 200);
    const logo = await sharp({ create: { width: 120, height: 40, channels: 4, background: { r: 240, g: 240, b: 240, alpha: 1 } } }).png().toBuffer();
    const form = new FormData();
    form.append('file', new Blob([logo], { type: 'image/png' }), 'logo.png');
    const uploaded = await fetch(`${s.base}/api/admin/organizations/${org.id}/white-label/assets/logo`, { method: 'POST', headers: { Cookie: s.jar?.cookie || '' }, body: form });
    assert.equal(uploaded.status, 200);
    const profile = (await s.api(`/api/admin/organizations/${org.id}/white-label`)).body.profile;
    const meta = await sharp(profile.icon_path).metadata();
    assert.deepEqual({ width: meta.width, height: meta.height }, { width: 512, height: 512 });
    const raw = await sharp(profile.icon_path).raw().toBuffer();
    assert.deepEqual([...raw.subarray(0, 3)], [18, 52, 86]);
    assert.equal(raw[3], 255, 'o canvas inteiro do ícone deve ser preenchido, sem faixas transparentes');
    assert.deepEqual([...raw.subarray((256 * 512 + 10) * 4, (256 * 512 + 10) * 4 + 4)], [18, 52, 86, 255]);
    let opaqueBlackPixels = 0;
    for (let i = 0; i < raw.length; i += 4) if (raw[i] < 8 && raw[i + 1] < 8 && raw[i + 2] < 8 && raw[i + 3] > 240) opaqueBlackPixels += 1;
    assert.equal(opaqueBlackPixels, 0);
    const beforePath = profile.icon_path;
    const recolored = await s.api(`/api/admin/organizations/${org.id}/white-label`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ display_name: profile.display_name, slug: profile.slug, application_id: profile.application_id, version_name: profile.version_name, version_code: profile.version_code, primary_color: profile.primary_color, background_color: '#654321' }) });
    assert.equal(recolored.status, 200);
    assert.notEqual(recolored.body.profile.icon_path, beforePath);
    const recoloredRaw = await sharp(recolored.body.profile.icon_path).raw().toBuffer();
    assert.deepEqual([...recoloredRaw.subarray(0, 3)], [101, 67, 33]);
  } finally {
    await s.close();
  }
});

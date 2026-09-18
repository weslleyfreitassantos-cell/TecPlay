const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');
const { safeArtifactPart } = require('../src/android-build-worker');

async function scalar(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => error ? reject(error) : resolve(row));
  });
}

async function setup() {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => {
    const httpServer = runtime.app.listen(0, '127.0.0.1', () => resolve(httpServer));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  async function api(url, options = {}) {
    const response = await fetch(base + url, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) }
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return { response, status: response.status, body: await response.json().catch(() => ({})) };
  }
  return {
    runtime,
    server,
    base,
    api,
    getCookie: () => cookie,
    close: () => new Promise(resolve => server.close(async () => { await runtime.close(); resolve(); }))
  };
}

test('filename do APK normaliza acentos, espaços e caracteres inválidos sem alterar o nome visível', () => {
  assert.equal(safeArtifactPart('Nike'), 'Nike');
  assert.equal(safeArtifactPart('Maria Antônia'), 'Maria-Antonia');
  assert.equal(safeArtifactPart('Cliente / Teste'), 'Cliente-Teste');
  assert.equal(safeArtifactPart(' Cliente   --   Teste '), 'Cliente-Teste');
  assert.doesNotMatch(safeArtifactPart('Cliente / Teste:*?"<>|'), /[\\/:*?"<>|]/);
  assert.equal(safeArtifactPart(''), 'build');
});

test('snapshot preserva display name, applicationId e versionamento independentes do filename', async () => {
  const s = await setup();
  try {
    assert.equal((await s.api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' }) })).status, 200);
    const org = await scalar(s.runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
    const saved = await s.api(`/api/admin/organizations/${org.id}/white-label`, {
      method: 'PUT',
      body: JSON.stringify({ display_name: 'Maria Antônia', application_id: 'br.com.filename.snapshot', version_name: '1.0.0', version_code: 100 })
    });
    assert.equal(saved.status, 200);
    const queued = await s.api(`/api/admin/organizations/${org.id}/android-builds`, { method: 'POST' });
    assert.equal(queued.status, 200);
    const snapshot = JSON.parse(queued.body.job.snapshot_json);
    assert.equal(snapshot.display_name, 'Maria Antônia');
    assert.equal(snapshot.application_id, 'br.com.filename.snapshot');
    assert.equal(snapshot.version_name, '1.0.0');
    assert.equal(snapshot.version_code, 100);
    assert.equal(`${safeArtifactPart(snapshot.display_name, 'Tec-Play')}-v${safeArtifactPart(snapshot.version_name, '1.0.0')}.apk`, 'Maria-Antonia-v1.0.0.apk');
  } finally {
    await s.close();
  }
});

test('artifact_filename é persistido, usado no download e builds antigos não são renomeados', async () => {
  const s = await setup();
  const artifactsRoot = path.resolve(path.join(__dirname, '..', 'artifacts', 'android'));
  const fixtureDir = path.join(artifactsRoot, `filename-test-${crypto.randomUUID()}`);
  const artifactPath = path.join(fixtureDir, 'Nike-v1.0.0.apk');
  try {
    assert.equal((await s.api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' }) })).status, 200);
    const org = await scalar(s.runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
    const profile = await scalar(s.runtime.db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id])
      || (await s.api(`/api/admin/organizations/${org.id}/white-label`)).body.profile;
    await fs.mkdir(fixtureDir, { recursive: true });
    await fs.writeFile(artifactPath, Buffer.from('fixture-apk'));
    const jobId = crypto.randomUUID();
    await run(s.runtime.db, `INSERT INTO android_build_jobs
      (id,organization_id,white_label_profile_id,status,application_id,display_name,version_name,version_code,core_version,snapshot_json,artifact_path,artifact_filename,artifact_size,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
      jobId, org.id, profile.id, 'SUCCESS', 'br.com.filename.download', 'Nike', '1.0.0', 1, '0.1.0',
      JSON.stringify({ display_name: 'Nike', application_id: 'br.com.filename.download', version_name: '1.0.0' }),
      artifactPath, 'Nike-v1.0.0.apk', 11, new Date().toISOString()
    ]);
    assert.equal((await fs.stat(artifactPath)).size, 11);
    const stored = await scalar(s.runtime.db, 'SELECT artifact_path,artifact_filename FROM android_build_jobs WHERE id=?', [jobId]);
    assert.deepEqual(stored, { artifact_path: artifactPath, artifact_filename: 'Nike-v1.0.0.apk' });
    const downloadResponse = await fetch(`${s.base}/api/admin/android-builds/${jobId}/download`, { headers: { Cookie: s.getCookie() } });
    assert.equal(downloadResponse.status, 200);
    assert.match(downloadResponse.headers.get('content-disposition') || '', /filename="?Nike-v1\.0\.0\.apk"?/i);
    assert.equal(Buffer.from(await downloadResponse.arrayBuffer()).toString(), 'fixture-apk');

    const before = await scalar(s.runtime.db, 'SELECT artifact_filename,display_name FROM android_build_jobs WHERE id=?', [jobId]);
    await run(s.runtime.db, 'UPDATE white_label_profiles SET display_name=?,version_name=?,updated_at=? WHERE organization_id=?', ['Nike Player', '1.1.0', new Date().toISOString(), org.id]);
    const after = await scalar(s.runtime.db, 'SELECT artifact_filename,display_name FROM android_build_jobs WHERE id=?', [jobId]);
    assert.deepEqual(after, before);
    assert.equal(after.artifact_filename, 'Nike-v1.0.0.apk');
    assert.equal(after.display_name, 'Nike');
  } finally {
    await s.close();
    await fs.rm(fixtureDir, { recursive: true, force: true });
  }
});

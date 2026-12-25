const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');

test('link público do APK é opaco, limitado ao build e revogado ao excluí-lo', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const fixture = path.resolve('artifacts/android', 'share-test-' + crypto.randomUUID());
  try {
    const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const org = await get(runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
    const profileResponse = await fetch(base + '/api/admin/organizations/' + org.id + '/white-label', { headers: { Cookie: cookie } });
    const profile = (await profileResponse.json()).profile;
    const id = crypto.randomUUID(), artifact = path.join(fixture, 'fixture.apk');
    await fs.mkdir(fixture, { recursive: true }); await fs.writeFile(artifact, 'apk-fixture');
    await run(runtime.db, `INSERT INTO android_build_jobs
      (id,organization_id,white_label_profile_id,status,application_id,display_name,version_name,version_code,artifact_path,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)`, [id, org.id, profile.id, 'SUCCESS', 'test.share', 'Test', '99.0.0', 9900, artifact, new Date().toISOString()]);
    const endpoint = base + '/api/admin/organizations/' + org.id + '/install-app/android/share';
    assert.notEqual((await fetch(endpoint, { method: 'POST' })).status, 200);
    const response = await fetch(endpoint, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(response.status, 200);
    const { path: share } = await response.json();
    assert.match(share, /^\/d\/[A-Za-z0-9_-]{43}$/);
    const download = await fetch(base + share);
    assert.equal(download.status, 200); assert.equal(await download.text(), 'apk-fixture');
    assert.match(download.headers.get('content-disposition'), /aplicativo\.apk/);
    assert.equal((await fetch(base + '/d/' + 'x'.repeat(43))).status, 404);
    await run(runtime.db, 'DELETE FROM android_build_jobs WHERE id=?', [id]);
    assert.equal((await fetch(base + share)).status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve)); await runtime.close();
    await fs.rm(fixture, { recursive: true, force: true });
  }
});

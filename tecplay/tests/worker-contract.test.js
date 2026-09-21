const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createApp } = require('../src/server');
const { get } = require('../src/db');
const { prepareWorkspaceResources, validateAndroidResourceNames } = require('../src/android-build-worker');

test('applicationId fica bloqueado depois que o perfil registra sucesso', async () => {
  const runtime = await createApp({ dbPath: ':memory:', seed: true, sessionSecret: 'worker-contract' });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`; let cookie = '';
  const api = async (url, options = {}) => { const r = await fetch(base + url, { ...options, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return { status: r.status, body: await r.json().catch(() => ({})) }; };
  try {
    assert.equal((await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' }) })).status, 200);
    const org = await get(runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
    assert.equal((await api(`/api/admin/organizations/${org.id}/white-label`, { method: 'PUT', body: JSON.stringify({ application_id: 'br.com.lock.contract', version_name: '1.0.0', version_code: 1 }) })).status, 200);
    await new Promise((resolve, reject) => runtime.db.run('UPDATE white_label_profiles SET application_id_locked_at=? WHERE organization_id=?', [new Date().toISOString(), org.id], e => e ? reject(e) : resolve()));
    const result = await api(`/api/admin/organizations/${org.id}/white-label`, { method: 'PUT', body: JSON.stringify({ application_id: 'br.com.changed.contract' }) });
    assert.equal(result.status, 409); assert.equal(result.body.code, 'APPLICATION_ID_LOCKED');
  } finally { await new Promise(resolve => server.close(resolve)); await runtime.close(); }
});

test('startup marca BUILDING stale como FAILED e preserva o histórico', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tecplay-recovery-')); const dbPath = path.join(dir, 'recovery.db');
  const first = await createApp({ dbPath, seed: true, sessionSecret: 'recovery-1' });
  try {
    const org = await get(first.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
    await new Promise((resolve, reject) => first.db.run("INSERT INTO white_label_profiles (id,organization_id,display_name,slug,application_id,created_at,updated_at) VALUES ('recovery-profile',?,'Recovery','recovery','br.com.recovery',datetime('now'),datetime('now'))", [org.id], e => e ? reject(e) : resolve()));
    await new Promise((resolve, reject) => first.db.run("INSERT INTO android_build_jobs (id,organization_id,white_label_profile_id,status,application_id,display_name,version_name,version_code,core_version,created_at) VALUES ('stale-job',?,'recovery-profile','BUILDING','br.com.stale','Stale','1.0.0',1,'0.1.0',datetime('now'))", [org.id], e => e ? reject(e) : resolve()));
  } finally { await first.close(); }
  const second = await createApp({ dbPath, seed: false, sessionSecret: 'recovery-2' });
  try { const row = await get(second.db, "SELECT status,error_summary,finished_at FROM android_build_jobs WHERE id='stale-job'"); assert.equal(row.status, 'FAILED'); assert.match(row.error_summary, /reinício/i); assert.ok(row.finished_at); } finally { await second.close(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('preparador rejeita colisão de resource name entre XML e imagem', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tecplay-resources-'));
  try {
    const drawable = path.join(dir, 'app', 'src', 'main', 'res', 'drawable');
    await fs.mkdir(drawable, { recursive: true });
    await fs.writeFile(path.join(drawable, 'tv_banner.xml'), '<shape/>');
    await fs.writeFile(path.join(drawable, 'tv_banner.png'), Buffer.from('fixture'));
    assert.throws(() => validateAndroidResourceNames(dir), /Duplicate Android resource names/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('preparador substitui o ícone Android padrão pelo asset White Label', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tecplay-icon-resources-'));
  const previousDataDir = process.env.WHITE_LABEL_DATA_DIR;
  process.env.WHITE_LABEL_DATA_DIR = dir;
  try {
    const organizationId = 'fixture-org';
    const work = path.join(dir, 'work');
    const drawable = path.join(work, 'app', 'src', 'main', 'res', 'drawable');
    const mipmap = path.join(work, 'app', 'src', 'main', 'res', 'mipmap');
    const adaptive = path.join(work, 'app', 'src', 'main', 'res', 'mipmap-anydpi-v26');
    const assetDir = path.join(dir, organizationId, 'assets');
    await Promise.all([fs.mkdir(drawable, { recursive: true }), fs.mkdir(mipmap, { recursive: true }), fs.mkdir(adaptive, { recursive: true }), fs.mkdir(assetDir, { recursive: true })]);
    await fs.writeFile(path.join(drawable, 'ic_launcher.xml'), '<vector/>');
    await fs.writeFile(path.join(mipmap, 'ic_launcher.xml'), '<vector/>');
    await fs.writeFile(path.join(adaptive, 'ic_launcher.xml'), '<adaptive-icon/>');
    const iconPath = path.join(assetDir, 'icon.png');
    await fs.writeFile(iconPath, Buffer.from('custom-icon'));
    await prepareWorkspaceResources(work, { icon_path: iconPath }, organizationId);
    assert.ok((await fs.stat(path.join(drawable, 'ic_launcher.png'))).isFile());
    assert.ok((await fs.stat(path.join(mipmap, 'ic_launcher.png'))).isFile());
    await assert.rejects(() => fs.stat(path.join(drawable, 'ic_launcher.xml')));
    await assert.rejects(() => fs.stat(path.join(mipmap, 'ic_launcher.xml')));
    assert.ok((await fs.stat(path.join(adaptive, 'ic_launcher.xml'))).isFile());
  } finally {
    if (previousDataDir === undefined) delete process.env.WHITE_LABEL_DATA_DIR; else process.env.WHITE_LABEL_DATA_DIR = previousDataDir;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('preparador substitui logo, splash e banner pelos assets White Label sem colisões', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tecplay-brand-resources-'));
  const previousDataDir = process.env.WHITE_LABEL_DATA_DIR;
  process.env.WHITE_LABEL_DATA_DIR = dir;
  try {
    const organizationId = 'fixture-brand-org';
    const work = path.join(dir, 'work');
    const drawable = path.join(work, 'app', 'src', 'main', 'res', 'drawable');
    const assetDir = path.join(dir, organizationId, 'assets');
    await fs.mkdir(drawable, { recursive: true });
    await fs.mkdir(assetDir, { recursive: true });
    await Promise.all([
      fs.writeFile(path.join(drawable, 'logo.xml'), '<vector/>'),
      fs.writeFile(path.join(drawable, 'splash.xml'), '<layer-list/>'),
      fs.writeFile(path.join(drawable, 'tv_banner.xml'), '<shape/>'),
    ]);
    const assets = {
      logo_path: path.join(assetDir, 'logo.png'),
      splash_path: path.join(assetDir, 'splash.png'),
      tv_banner_path: path.join(assetDir, 'banner.png'),
    };
    await Promise.all(Object.values(assets).map(file => fs.writeFile(file, Buffer.from(path.basename(file)))));

    await prepareWorkspaceResources(work, assets, organizationId);

    for (const file of ['logo.png', 'splash.png', 'tv_banner.png']) assert.ok((await fs.stat(path.join(drawable, file))).isFile());
    for (const file of ['logo.xml', 'splash.xml', 'tv_banner.xml']) await assert.rejects(() => fs.stat(path.join(drawable, file)));
    assert.equal(validateAndroidResourceNames(work), true);
  } finally {
    if (previousDataDir === undefined) delete process.env.WHITE_LABEL_DATA_DIR; else process.env.WHITE_LABEL_DATA_DIR = previousDataDir;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('um job ativo bloqueia uma segunda tentativa e FAILED permite retry explícito', async () => {
  const workerRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'tecplay-build-contract-'));
  const previousRoot = process.env.TECPLAY_ROOT;
  process.env.TECPLAY_ROOT = workerRoot;
  const runtime = await createApp({ dbPath: ':memory:', seed: true, sessionSecret: 'build-duplicate-contract' });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`; let cookie = '';
  const api = async (url, options = {}) => {
    const response = await fetch(base + url, { ...options, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } });
    const setCookie = response.headers.get('set-cookie'); if (setCookie) cookie = setCookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  try {
    assert.equal((await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' }) })).status, 200);
    const org = await get(runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
    const profile = await api(`/api/admin/organizations/${org.id}/white-label`, { method: 'PUT', body: JSON.stringify({ application_id: 'br.com.duplicate.contract', version_name: '8.0.0', version_code: 800 }) });
    assert.equal(profile.status, 200);
    const [first, second] = await Promise.all([
      api(`/api/admin/organizations/${org.id}/android-builds`, { method: 'POST' }),
      api(`/api/admin/organizations/${org.id}/android-builds`, { method: 'POST' })
    ]);
    assert.equal([first.status, second.status].filter(status => status === 200).length, 1, JSON.stringify({ first, second }));
    assert.equal([first.status, second.status].filter(status => status === 409).length, 1, JSON.stringify({ first, second }));
    const jobs = await new Promise((resolve, reject) => runtime.db.all("SELECT id,status FROM android_build_jobs WHERE application_id='br.com.duplicate.contract' AND version_code=800", (error, rows) => error ? reject(error) : resolve(rows)));
    assert.equal(jobs.length, 1);
    await new Promise((resolve, reject) => runtime.db.run("UPDATE android_build_jobs SET status='FAILED',finished_at=?,error_summary=? WHERE application_id='br.com.duplicate.contract'", [new Date().toISOString(), 'fixture'], error => error ? reject(error) : resolve()));
    const retry = await api(`/api/admin/organizations/${org.id}/android-builds`, { method: 'POST' });
    assert.equal(retry.status, 200);
    assert.notEqual(retry.body.job.id, jobs[0].id);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await runtime.close();
    if (previousRoot === undefined) delete process.env.TECPLAY_ROOT; else process.env.TECPLAY_ROOT = previousRoot;
    await fs.rm(workerRoot, { recursive: true, force: true });
  }
});

test('versões SUCCESS e FAILED podem ser excluídas, mas builds em andamento não', async () => {
  const runtime = await createApp({ dbPath: ':memory:', seed: true, sessionSecret: 'build-delete-contract' });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`; let cookie = '';
  const api = async (url, options = {}) => {
    const response = await fetch(base + url, { ...options, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } });
    const setCookie = response.headers.get('set-cookie'); if (setCookie) cookie = setCookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  try {
    assert.equal((await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' }) })).status, 200);
    const org = await get(runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
    const profile = await api(`/api/admin/organizations/${org.id}/white-label`, { method: 'PUT', body: JSON.stringify({ application_id: 'br.com.delete.contract', version_name: '1.0.0', version_code: 1 }) });
    assert.equal(profile.status, 200);
    const insert = (id, status) => new Promise((resolve, reject) => runtime.db.run(
      `INSERT INTO android_build_jobs (id,organization_id,white_label_profile_id,status,application_id,display_name,version_name,version_code,core_version,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [id, org.id, profile.body.profile.id, status, 'br.com.delete.contract', 'Delete contract', '1.0.0', id === 'success-delete' ? 1 : 2, '0.1.0', new Date().toISOString()],
      error => error ? reject(error) : resolve()
    ));
    await insert('success-delete', 'SUCCESS');
    await insert('failed-delete', 'FAILED');
    await insert('building-delete', 'BUILDING');
    const deleted = await api(`/api/admin/organizations/${org.id}/android-builds/success-delete`, { method: 'DELETE' });
    assert.equal(deleted.status, 200);
    const successRow = await get(runtime.db, "SELECT id FROM android_build_jobs WHERE id='success-delete'");
    assert.equal(successRow, null);
    const deletedFailed = await api(`/api/admin/organizations/${org.id}/android-builds/failed-delete`, { method: 'DELETE' });
    assert.equal(deletedFailed.status, 200);
    const active = await api(`/api/admin/organizations/${org.id}/android-builds/building-delete`, { method: 'DELETE' });
    assert.equal(active.status, 409);
    assert.equal(active.body.code, 'BUILD_DELETE_FORBIDDEN');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await runtime.close();
  }
});



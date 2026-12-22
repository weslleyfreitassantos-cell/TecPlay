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
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tecplay-wl-persistence-'));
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
    close: () => new Promise(resolve => server.close(async () => {
      await runtime.close();
      await fs.rm(dir, { recursive: true, force: true });
      resolve();
    }))
  };
}

test('somente a empresa principal pode gerar o aplicativo', async () => {
  const s = await setup();
  try {
    const root = await scalar(s.runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
    const child = { id: 'linked-test' };
    await run(s.runtime.db, "INSERT INTO organizations(id,name,type,parent_organization_id,status,created_at,updated_at) VALUES(?,?,'LINKED',?,'ACTIVE',?,?)",
      [child.id, 'Subempresa de teste', root.id, new Date().toISOString(), new Date().toISOString()]);
    await s.api('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' }) });
    const branding = id => s.api(`/api/admin/organizations/${id}/studio-branding`);
    assert.equal((await branding(root.id)).body.branding.can_generate_app, true);
    assert.equal((await branding(child.id)).body.branding.can_generate_app, false);
    const build = await s.api(`/api/admin/organizations/${child.id}/android-builds`, { method: 'POST' });
    assert.equal(build.status, 403);
  } finally { await s.close(); }
});

test('configuração de cores e identidade persiste após salvar e recarregar o White Label', async () => {
  const s = await setup();
  try {
    const login = await s.api('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' })
    });
    assert.equal(login.status, 200);
    const organization = await scalar(s.runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
    const saved = await s.api(`/api/admin/organizations/${organization.id}/white-label`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        display_name: 'Persistência Fixture',
        slug: 'persistencia-fixture',
        version_name: '2.4.0',
        version_code: 240,
        primary_color: '#12ABEF',
        background_color: '#101820'
      })
    });
    assert.equal(saved.status, 200);
    const loaded = await s.api(`/api/admin/organizations/${organization.id}/white-label`);
    assert.equal(loaded.status, 200);
    assert.equal(loaded.body.profile.display_name, 'Persistência Fixture');
    assert.equal(loaded.body.profile.slug, 'persistencia-fixture');
    assert.equal(loaded.body.profile.version_name, '2.4.0');
    assert.equal(loaded.body.profile.version_code, 240);
    assert.equal(loaded.body.profile.primary_color, '#12ABEF');
    assert.equal(loaded.body.profile.background_color, '#101820');
  } finally {
    await s.close();
  }
});

test('salvar cores regenera derivados dependentes e preserva banner CUSTOM', async () => {
  const s = await setup();
  try {
    const login = await s.api('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' })
    });
    assert.equal(login.status, 200);
    const organization = await scalar(s.runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
    const logo = await sharp({ create: { width: 80, height: 60, channels: 4, background: { r: 20, g: 100, b: 220, alpha: 0.85 } } }).png().toBuffer();
    const logoForm = new FormData();
    logoForm.append('file', new Blob([logo], { type: 'image/png' }), 'logo.png');
    const uploaded = await fetch(`${s.base}/api/admin/organizations/${organization.id}/white-label/assets/logo`, { method: 'POST', headers: { Cookie: s.jar.cookie }, body: logoForm });
    assert.equal(uploaded.status, 200);
    const before = await scalar(s.runtime.db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [organization.id]);
    const saved = await s.api(`/api/admin/organizations/${organization.id}/white-label`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ display_name: before.display_name, slug: before.slug, application_id: before.application_id, version_name: before.version_name, version_code: before.version_code, primary_color: '#20C66B', background_color: '#050505' })
    });
    assert.equal(saved.status, 200);
    assert.notEqual(saved.body.profile.tv_banner_path, before.tv_banner_path);
    assert.notEqual(saved.body.profile.splash_path, before.splash_path);
    const bannerPixel = await sharp(saved.body.profile.tv_banner_path).raw().toBuffer();
    assert.deepEqual([...bannerPixel.subarray(0, 3)], [5, 5, 5]);

    const customBanner = await sharp({ create: { width: 32, height: 18, channels: 3, background: { r: 210, g: 40, b: 70 } } }).png().toBuffer();
    const bannerForm = new FormData();
    bannerForm.append('file', new Blob([customBanner], { type: 'image/png' }), 'banner.png');
    const customUpload = await fetch(`${s.base}/api/admin/organizations/${organization.id}/white-label/assets/banner`, { method: 'POST', headers: { Cookie: s.jar.cookie }, body: bannerForm });
    assert.equal(customUpload.status, 200);
    const customProfile = await scalar(s.runtime.db, 'SELECT tv_banner_path,tv_banner_kind FROM white_label_profiles WHERE organization_id=?', [organization.id]);
    const afterCustomSave = await s.api(`/api/admin/organizations/${organization.id}/white-label`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ display_name: before.display_name, slug: before.slug, application_id: before.application_id, version_name: before.version_name, version_code: before.version_code, primary_color: '#73571C', background_color: '#101010' })
    });
    assert.equal(afterCustomSave.status, 200);
    assert.equal(customProfile.tv_banner_kind, 'CUSTOM');
    assert.equal(afterCustomSave.body.profile.tv_banner_kind, 'CUSTOM');
    assert.equal(afterCustomSave.body.profile.tv_banner_path, customProfile.tv_banner_path);
  } finally {
    await s.close();
  }
});

test('organização nova sem perfil faz bootstrap completo no primeiro uso, sem exigir build', async () => {
  const s = await setup();
  try {
    const login = await s.api('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' })
    });
    assert.equal(login.status, 200);
    const created = await s.api('/api/admin/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Medo' })
    });
    assert.equal(created.status, 200);
    const organizationId = `customer-${created.body.customer.id}`;
    const before = await scalar(s.runtime.db, 'SELECT id FROM white_label_profiles WHERE organization_id=?', [organizationId]);
    assert.equal(before, undefined);

    const initial = await s.api(`/api/admin/organizations/${organizationId}/white-label`);
    assert.equal(initial.status, 200);
    assert.equal(initial.body.profile.organization_id, organizationId);
    assert.match(initial.body.profile.application_id, /^br\.com\.tecplay\.[a-z][a-z0-9]*(\.v[0-9]+)?$/);
    assert.notEqual(initial.body.profile.application_id, 'br.com.tecplay.player');
    assert.equal(initial.body.profile.application_id_locked_at, null);
    assert.equal(initial.body.profile.logo_kind, 'DEFAULT');
    assert.equal(initial.body.profile.icon_kind, 'DEFAULT');
    assert.equal(initial.body.profile.tv_banner_kind, 'DEFAULT');
    assert.equal(initial.body.profile.splash_kind, 'DEFAULT');

    const firstSave = await s.api(`/api/admin/organizations/${organizationId}/white-label`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ display_name: 'Medo Player', version_name: '1.0.1', version_code: 2 })
    });
    assert.equal(firstSave.status, 200);
    const editable = await s.api(`/api/admin/organizations/${organizationId}/white-label`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ application_id: 'br.com.medo.player', display_name: 'Medo Player', version_name: '1.0.2', version_code: 3 })
    });
    assert.equal(editable.status, 200);
    assert.equal(editable.body.profile.application_id, 'br.com.medo.player');

    const logo = await sharp({ create: { width: 48, height: 48, channels: 4, background: { r: 30, g: 120, b: 220, alpha: 1 } } }).png().toBuffer();
    const form = new FormData();
    form.append('file', new Blob([logo], { type: 'image/png' }), 'medo-logo.png');
    const uploaded = await fetch(`${s.base}/api/admin/organizations/${organizationId}/white-label/assets/logo`, {
      method: 'POST',
      headers: { Cookie: s.jar.cookie },
      body: form
    });
    assert.equal(uploaded.status, 200, await uploaded.text());
    const profile = await scalar(s.runtime.db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [organizationId]);
    assert.ok(profile.logo_path);
    assert.ok(profile.icon_path);
    assert.ok(profile.tv_banner_path);
    assert.ok(profile.splash_path);
    assert.equal(profile.logo_kind, 'CUSTOM');
    assert.equal(profile.icon_kind, 'DERIVED');
    assert.equal(profile.tv_banner_kind, 'DERIVED');
    assert.equal(profile.splash_kind, 'DERIVED');
    for (const asset of ['logo_path', 'icon_path', 'tv_banner_path', 'splash_path']) assert.ok((await fs.stat(profile[asset])).isFile());

    const builds = await s.api(`/api/admin/organizations/${organizationId}/android-builds`);
    assert.equal(builds.status, 200);
    assert.deepEqual(builds.body.builds, []);
    const reloaded = await s.api(`/api/admin/organizations/${organizationId}/white-label`);
    assert.equal(reloaded.status, 200);
    assert.equal(reloaded.body.profile.application_id, 'br.com.medo.player');
    assert.equal(reloaded.body.profile.display_name, 'Medo Player');
  } finally {
    await s.close();
  }
});

test('primeiro uso de organizações homônimas reserva Application IDs distintos e preserva perfis existentes', async () => {
  const s = await setup();
  try {
    assert.equal((await s.api('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' })
    })).status, 200);
    const existingId = (await scalar(s.runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'")).id;
    assert.equal((await s.api(`/api/admin/organizations/${existingId}/white-label`)).status, 200);
    const existingBefore = await scalar(s.runtime.db, 'SELECT application_id FROM white_label_profiles WHERE organization_id=?', [existingId]);
    const first = await s.api('/api/admin/customers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Medo' }) });
    const second = await s.api('/api/admin/customers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Medo' }) });
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    const a = await s.api(`/api/admin/organizations/customer-${first.body.customer.id}/white-label`);
    const b = await s.api(`/api/admin/organizations/customer-${second.body.customer.id}/white-label`);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.notEqual(a.body.profile.application_id, b.body.profile.application_id);
    assert.equal((await scalar(s.runtime.db, 'SELECT application_id FROM white_label_profiles WHERE organization_id=?', [existingId])).application_id, existingBefore.application_id);
  } finally {
    await s.close();
  }
});

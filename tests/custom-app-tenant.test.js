const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createApp } = require('../src/server');

async function setup() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tecplay-custom-app-'));
  process.env.WHITE_LABEL_DATA_DIR = dir;
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => {
    const httpServer = runtime.app.listen(0, '127.0.0.1', () => resolve(httpServer));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const jars = {};
  async function api(name, url, options = {}) {
    const headers = { ...(jars[name] ? { Cookie: jars[name] } : {}), ...(options.headers || {}) };
    const response = await fetch(base + url, { ...options, headers });
    const cookie = response.headers.get('set-cookie');
    if (cookie) jars[name] = cookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  }
  return {
    api,
    runtime,
    close: () => new Promise(resolve => server.close(async () => { await runtime.close(); await fs.rm(dir, { recursive: true, force: true }); resolve(); }))
  };
}

async function login(api, name, email) {
  const result = await api(name, '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'TechPlay123!' })
  });
  assert.equal(result.status, 200);
  return result.body.user;
}

test('cada empresa gerencia seu aplicativo e pode herdar identidade de qualquer empresa da mesma conta', async () => {
  const s = await setup();
  try {
    const rootUser = await login(s.api, 'root', 'admin@cocacola.local');
    assert.equal(rootUser.organizationType, 'CUSTOMER');
    assert.equal(rootUser.organizationRole, 'ADMIN');
    assert.equal((await s.api('root', '/api/studio/white-label')).status, 200);

    const child = await s.api('root', '/api/org/children', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Custom App Child A' })
    });
    assert.equal(child.status, 200);
    const sibling = await s.api('root', '/api/org/children', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Custom App Child B' })
    });
    assert.equal(sibling.status, 200);
    const childUser = await s.api('root', `/api/org/children/${child.body.organization.id}/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Child Admin', email: 'custom.app.child@local.test', password: 'TechPlay123!', role: 'ADMIN' })
    });
    assert.equal(childUser.status, 200);
    await s.api('root', '/api/org/switch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ organizationId: child.body.organization.id })
    });
    const refreshedSession = await s.api('root', '/api/auth/me');
    assert.equal(refreshedSession.status, 200, 'a sessão continua válida após atualizar a empresa selecionada');
    assert.equal(refreshedSession.body.user.organizationId, child.body.organization.id);
    const childProfile = (await s.api('root', '/api/studio/white-label')).body.profile;
    await s.api('root', '/api/org/switch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ organizationId: sibling.body.organization.id })
    });
    const siblingProfile = (await s.api('root', '/api/studio/white-label')).body.profile;
    assert.notEqual(childProfile.application_id, siblingProfile.application_id, 'cada empresa mantém seu próprio app personalizado');
    await s.api('root', '/api/org/switch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ organizationId: child.body.organization.id })
    });
    const linkedUser = await login(s.api, 'linked', 'custom.app.child@local.test');
    assert.equal(linkedUser.organizationType, 'LINKED');
    assert.equal((await s.api('linked', '/api/studio/white-label')).status, 200);
    assert.equal((await s.api('linked', '/api/studio/domain')).status, 200);
    assert.equal((await s.api('linked', '/api/studio/branding')).status, 200);
    assert.equal((await s.api('linked', '/api/studio/branding/inheritance', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source_organization_id: sibling.body.organization.id })
    })).status, 403, 'administrador de uma empresa vinculada não escolhe herança de outra empresa');

    const switchedSibling = await s.api('root', '/api/org/switch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ organizationId: sibling.body.organization.id })
    });
    assert.equal(switchedSibling.status, 200);
    assert.equal((await s.api('root', '/api/studio/branding/login-background', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'SOLID', color: '#112233', color2: '#223344', direction: 'to right', overlay_opacity: 0.35, studio_primary_color: '#123456', login_card_mode: 'SOLID', login_card_color: '#DDEEFF' })
    })).status, 200);
    const switchedChild = await s.api('root', '/api/org/switch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ organizationId: child.body.organization.id })
    });
    assert.equal(switchedChild.status, 200);
    const inheritanceOptions = await s.api('root', '/api/studio/branding');
    assert.equal(inheritanceOptions.status, 200);
    assert.ok(inheritanceOptions.body.inheritance.sources.some(item => item.id === sibling.body.organization.id));
    const foreignOrganizationId = 'customer-outside-account';
    await new Promise((resolve, reject) => s.runtime.db.run(
      `INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES(?,? ,NULL,'CUSTOMER','ACTIVE',?,?)`,
      [foreignOrganizationId, 'Empresa de outra conta', new Date().toISOString(), new Date().toISOString()],
      error => error ? reject(error) : resolve()
    ));
    const crossAccount = await s.api('root', '/api/studio/branding/inheritance', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source_organization_id: foreignOrganizationId })
    });
    assert.equal(crossAccount.status, 403, 'não permite herdar de empresa de outro proprietário');
    const inherited = await s.api('root', '/api/studio/branding/inheritance', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source_organization_id: sibling.body.organization.id })
    });
    assert.equal(inherited.status, 200);
    assert.equal(inherited.body.inheritance.source_organization_name, 'Custom App Child B');
    const effectiveBranding = await s.api('root', '/api/studio/branding');
    assert.equal(effectiveBranding.body.branding.studio_primary_color, '#123456');
    assert.equal(effectiveBranding.body.branding.login_card_mode, 'SOLID');
    assert.equal(effectiveBranding.body.branding.login_card_color, '#DDEEFF');
    assert.equal(effectiveBranding.body.inheritance.effective_organization_id, sibling.body.organization.id);
    assert.equal((await s.api('root', '/api/studio/branding/login-background', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'SOLID', color: '#445566' })
    })).status, 409, 'herdado fica somente para leitura até a empresa voltar à própria configuração');

    const unlinked = await s.api('root', '/api/studio/branding/inheritance', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source_organization_id: null })
    });
    assert.equal(unlinked.status, 200);
    assert.equal(unlinked.body.inheritance.inherited, false);
    const ownBranding = await s.api('root', '/api/studio/branding');
    assert.equal(ownBranding.body.branding.studio_primary_color, '#2B6FD6');
    assert.equal(ownBranding.body.branding.login_card_mode, 'TRANSPARENT');
    assert.equal(ownBranding.body.branding.login_card_color, '#E7EDF3');
    const reconnected = await s.api('root', '/api/studio/branding/inheritance', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source_organization_id: sibling.body.organization.id })
    });
    assert.equal(reconnected.status, 200);
    await new Promise((resolve, reject) => s.runtime.db.run(
      'UPDATE organizations SET parent_organization_id=? WHERE id=?',
      [foreignOrganizationId, sibling.body.organization.id],
      error => error ? reject(error) : resolve()
    ));
    const afterOwnershipChange = await s.api('root', '/api/studio/branding');
    assert.equal(afterOwnershipChange.body.inheritance.effective_organization_id, child.body.organization.id, 'não compartilha identidade se a empresa de origem mudar para outra conta');
    assert.equal(afterOwnershipChange.body.branding.studio_primary_color, '#2B6FD6');

    await login(s.api, 'super', 'admin@techplay.local');
    const selectedChildId = child.body.organization.id;
    const adminProfile = await s.api('super', `/api/admin/organizations/${selectedChildId}/white-label`);
    assert.equal(adminProfile.status, 200);
    assert.equal(adminProfile.body.profile.organization_id, selectedChildId);
    const adminBuilds = await s.api('super', `/api/admin/organizations/${selectedChildId}/android-builds`);
    assert.equal(adminBuilds.status, 200);
    assert.ok(Array.isArray(adminBuilds.body.builds));
    assert.equal((await s.api('linked', `/api/admin/organizations/${selectedChildId}/white-label`)).status, 403);
    assert.equal((await s.api('super', '/api/studio/white-label')).status, 403);
  } finally {
    await s.close();
  }
});

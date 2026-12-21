const { readAppSource } = require('./support/app-source');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const sqlite3 = require('sqlite3');
const { createApp } = require('../src/server');
const { all, closeDatabase, openDatabase, run } = require('../src/db');

async function setup(options = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tecplay-domain-wizard-'));
  const previousBrandingDir = process.env.WHITE_LABEL_DATA_DIR;
  process.env.WHITE_LABEL_DATA_DIR = dir;
  let cnameTarget = 'app.tecplayer.com';
  const missingIpv6 = async () => {
    const error = new Error('No AAAA record');
    error.code = 'ENODATA';
    throw error;
  };
  const runtime = await createApp({
    dbPath: ':memory:',
    sessionSecret: crypto.randomUUID(),
    seed: true,
    cnameResolver: async () => [cnameTarget],
    ipv4Resolver: options.ipv4Resolver || (async () => ['203.0.113.18']),
    ipv6Resolver: options.ipv6Resolver || missingIpv6,
    domainHttpsFetch: options.domainHttpsFetch || (async () => ({ ok: true, status: 200 }))
  });
  const server = await new Promise(resolve => {
    const httpServer = runtime.app.listen(0, '127.0.0.1', () => resolve(httpServer));
  });
  const base = 'http://127.0.0.1:' + server.address().port;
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
    setCnameTarget(value) { cnameTarget = value; },
    async close() {
      await new Promise(resolve => server.close(resolve));
      await runtime.close();
      await fs.rm(dir, { recursive: true, force: true });
      if (previousBrandingDir === undefined) delete process.env.WHITE_LABEL_DATA_DIR;
      else process.env.WHITE_LABEL_DATA_DIR = previousBrandingDir;
    }
  };
}

test('subdomínio da plataforma ativa sem DNS individual e o resolvedor público só anuncia domínios ativos', async () => {
  const missingAddress = async () => {
    const error = new Error('No address record');
    error.code = 'ENODATA';
    throw error;
  };
  const app = await setup({ ipv4Resolver: missingAddress, ipv6Resolver: missingAddress });
  try {
    const login = await app.api('super', '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' })
    });
    assert.equal(login.status, 200);
    const organizations = await app.api('super', '/api/admin/customers');
    const org = organizations.body.customers.find(customer => customer.name === 'Coca-Cola');
    assert.ok(org);
    const save = await app.api('super', `/api/admin/organizations/customer-${org.id}/domain`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostname: 'automatico.grupotec.dev.br', domain_type: 'SUBDOMAIN' })
    });
    assert.equal(save.status, 200);
    assert.equal(save.body.domain.status, 'VERIFIED');
    const resolution = await app.api('anonymous', '/api/public/platform-host/resolve?hostname=automatico.grupotec.dev.br');
    assert.equal(resolution.status, 200);
    assert.deepEqual(resolution.body, { success: true, managed: true });
    const unknown = await app.api('anonymous', '/api/public/platform-host/resolve?hostname=nao-cadastrado.grupotec.dev.br');
    assert.deepEqual(unknown.body, { success: true, managed: false });
  } finally {
    await app.close();
  }
});

test('Super Admin lista domínio da organização e subempresas sem misturar outras contas', async () => {
  const app = await setup();
  try {
    const superLogin = await app.api('super', '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' })
    });
    assert.equal(superLogin.status, 200);
    const tenantLogin = await app.api('tenant', '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' })
    });
    assert.equal(tenantLogin.status, 200);
    const childResult = await app.api('tenant', '/api/org/children', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Subempresa de teste' })
    });
    assert.equal(childResult.status, 200);
    const rootId = childResult.body.organization.parent_organization_id;
    const childId = childResult.body.organization.id;
    await run(app.runtime.db, `INSERT INTO organization_domains
      (id,organization_id,hostname,domain_type,target_host,status,created_at,updated_at)
      VALUES(?,?,'emedia.example.com.br','ROOT','app.tecplayer.com','PENDING',?,?)`, [crypto.randomUUID(), rootId, new Date().toISOString(), new Date().toISOString()]);
    await run(app.runtime.db, `INSERT INTO organization_domains
      (id,organization_id,hostname,domain_type,target_host,status,created_at,updated_at)
      VALUES(?,?,'sub.emedia.example.com.br','SUBDOMAIN','app.tecplayer.com','VERIFIED',?,?)`, [crypto.randomUUID(), childId, new Date().toISOString(), new Date().toISOString()]);

    const scoped = await app.api('super', `/api/admin/organizations/${encodeURIComponent(rootId)}/domains`);
    assert.equal(scoped.status, 200);
    assert.equal(scoped.body.organizations.length, 2);
    assert.deepEqual(scoped.body.organizations.map((item) => item.organization_id).sort(), [childId, rootId].sort());
    assert.equal(scoped.body.organizations.find((item) => item.organization_id === rootId).domain.domain_type, 'ROOT');
    assert.equal(scoped.body.organizations.find((item) => item.organization_id === childId).domain.status, 'VERIFIED');

    const selected = await app.api('super', `/api/admin/organizations/${encodeURIComponent(childId)}/domains`);
    assert.equal(selected.status, 200);
    assert.deepEqual(selected.body.organizations.map(item => item.organization_id), [childId]);
    assert.equal(selected.body.organizations[0].domain.hostname, 'sub.emedia.example.com.br');
    const selectedDomain = await app.api('super', `/api/admin/organizations/${encodeURIComponent(childId)}/domain`);
    assert.equal(selectedDomain.status, 200);
    assert.equal(selectedDomain.body.domain.hostname, 'sub.emedia.example.com.br');
    const childForbidden = await app.api('tenant', `/api/admin/organizations/${encodeURIComponent(childId)}/domains`);
    assert.equal(childForbidden.status, 403);

    const forbidden = await app.api('tenant', `/api/admin/organizations/${encodeURIComponent(rootId)}/domains`);
    assert.equal(forbidden.status, 403);
  } finally {
    await app.close();
  }
});

test('admin principal vê os domínios da própria árvore e admin de subempresa não vê irmãs', async () => {
  const app = await setup();
  try {
    const parentLogin = await app.api('parent', '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' })
    });
    assert.equal(parentLogin.status, 200);
    const childResult = await app.api('parent', '/api/org/children', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Filial com domínio' })
    });
    assert.equal(childResult.status, 200);
    const child = childResult.body.organization;
    const createdUser = await app.api('parent', `/api/org/children/${encodeURIComponent(child.id)}/users`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Admin da filial', email: 'admin.filial@local.test', password: 'SenhaTeste123!', role: 'ADMIN' })
    });
    assert.equal(createdUser.status, 200);
    const rootId = child.parent_organization_id;
    const stamp = new Date().toISOString();
    await run(app.runtime.db, `INSERT INTO organization_domains
      (id,organization_id,hostname,domain_type,target_host,status,created_at,updated_at)
      VALUES(?,?,'raiz.example.com.br','ROOT','app.tecplayer.com','PENDING',?,?)`, [crypto.randomUUID(), rootId, stamp, stamp]);
    await run(app.runtime.db, `INSERT INTO organization_domains
      (id,organization_id,hostname,domain_type,target_host,status,created_at,updated_at)
      VALUES(?,?,'filial.example.com.br','SUBDOMAIN','app.tecplayer.com','VERIFIED',?,?)`, [crypto.randomUUID(), child.id, stamp, stamp]);

    const parentDomains = await app.api('parent', '/api/studio/domains');
    assert.equal(parentDomains.status, 200);
    assert.equal(parentDomains.body.organizations.length, 2);
    assert.ok(parentDomains.body.organizations.some((item) => item.domain?.hostname === 'filial.example.com.br'));

    const childLogin = await app.api('child', '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin.filial@local.test', password: 'SenhaTeste123!' })
    });
    assert.equal(childLogin.status, 200);
    const childDomains = await app.api('child', '/api/studio/domains');
    assert.equal(childDomains.status, 200);
    assert.equal(childDomains.body.organizations.length, 1);
    assert.equal(childDomains.body.organizations[0].organization_id, child.id);
    assert.equal(childDomains.body.organizations[0].domain.hostname, 'filial.example.com.br');
  } finally {
    await app.close();
  }
});

test('cadastro de domínio salva subdomínio e raiz e valida o DNS por tipo', async () => {
  let httpsAvailable = true;
  const app = await setup({ domainHttpsFetch: async () => {
    if (httpsAvailable) return { ok: true, status: 200, json: async () => ({ app: 'Tech Play', status: 'ok' }) };
    throw new Error('certificate pending');
  } });
  try {
    const login = await app.api('tenant', '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' })
    });
    assert.equal(login.status, 200);

    const config = await app.api('tenant', '/api/studio/domain');
    app.setCnameTarget(config.body.cname_target);
    assert.equal(config.body.platform_domain, 'grupotec.dev.br');

    const platformSubdomainAvailability = await app.api('tenant', '/api/studio/domain/availability?prefix=fortlev');
    assert.equal(platformSubdomainAvailability.status, 200);
    assert.equal(platformSubdomainAvailability.body.available, true);
    assert.equal(platformSubdomainAvailability.body.hostname, 'fortlev.grupotec.dev.br');
    const reservedPlatformSubdomain = await app.api('tenant', '/api/studio/domain/availability?prefix=tecplayer');
    assert.equal(reservedPlatformSubdomain.status, 200);
    assert.equal(reservedPlatformSubdomain.body.available, false);

    const rootSave = await app.api('tenant', '/api/studio/domain', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostname: 'cocacola.example.com.br', domain_type: 'ROOT' })
    });
    assert.equal(rootSave.status, 200);
    assert.equal(rootSave.body.domain.domain_type, 'ROOT');
    assert.equal(rootSave.body.domain.status, 'PENDING');

    const rootCheck = await app.api('tenant', '/api/studio/domain/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert.equal(rootCheck.status, 200);
    assert.equal(rootCheck.body.domain.status, 'VERIFIED');

    const subdomainSave = await app.api('tenant', '/api/studio/domain', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostname: 'painel.cocacola.example.com.br', domain_type: 'SUBDOMAIN' })
    });
    assert.equal(subdomainSave.status, 200);
    assert.equal(subdomainSave.body.domain.domain_type, 'SUBDOMAIN');
    assert.equal(subdomainSave.body.domain.status, 'PENDING');

    const subdomainCheck = await app.api('tenant', '/api/studio/domain/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert.equal(subdomainCheck.status, 200);
    assert.equal(subdomainCheck.body.domain.status, 'VERIFIED');

    const ownSubdomainSave = await app.api('tenant', '/api/studio/domain', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostname: 'painel.wstecnologiaaplicada.com.br', domain_type: 'ROOT' })
    });
    assert.equal(ownSubdomainSave.status, 200);
    assert.equal(ownSubdomainSave.body.domain.domain_type, 'ROOT');
    const ownSubdomainCheck = await app.api('tenant', '/api/studio/domain/verify', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({})
    });
    assert.equal(ownSubdomainCheck.body.domain.status, 'VERIFIED');

    httpsAvailable = false;
    const pendingSave = await app.api('tenant', '/api/studio/domain', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostname: 'painel.cliente.example.com.br', domain_type: 'ROOT' })
    });
    assert.equal(pendingSave.status, 200);
    const pendingCheck = await app.api('tenant', '/api/studio/domain/verify', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({})
    });
    assert.equal(pendingCheck.body.domain.status, 'PENDING');
    assert.match(pendingCheck.body.domain.last_error, /HTTPS/);
    httpsAvailable = true;

    const invalidSubdomain = await app.api('tenant', '/api/studio/domain', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostname: 'example.com', domain_type: 'SUBDOMAIN' })
    });
    assert.equal(invalidSubdomain.status, 400);

    for (const invalidDomain of [
      { hostname: 'tecplayer.grupotec.dev.br', domain_type: 'SUBDOMAIN' },
      { hostname: 'area.interna.grupotec.dev.br', domain_type: 'SUBDOMAIN' },
      { hostname: 'fortlev.grupotec.dev.br', domain_type: 'ROOT' }
    ]) {
      const response = await app.api('tenant', '/api/studio/domain', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(invalidDomain)
      });
      assert.equal(response.status, 400);
    }

    const platformSubdomainSave = await app.api('tenant', '/api/studio/domain', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostname: 'fortlev.grupotec.dev.br', domain_type: 'SUBDOMAIN' })
    });
    assert.equal(platformSubdomainSave.status, 200);
    assert.equal(platformSubdomainSave.body.domain.domain_type, 'SUBDOMAIN');
    assert.equal(platformSubdomainSave.body.domain.status, 'VERIFIED');
    await run(app.runtime.db, `UPDATE organization_domains SET domain_type='ROOT',status='ERROR',last_error='mensagem antiga de domínio raiz',verified_at=NULL WHERE organization_id='customer-coca-cola'`);
    const refreshedLegacyPlatformDomain = await app.api('tenant', '/api/studio/domain');
    assert.equal(refreshedLegacyPlatformDomain.body.domain.domain_type, 'SUBDOMAIN');
    assert.equal(refreshedLegacyPlatformDomain.body.domain.status, 'VERIFIED');
    assert.equal(refreshedLegacyPlatformDomain.body.domain.last_error, null);

    const superAdminLogin = await app.api('super', '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@techplay.local', password: 'TechPlay123!' })
    });
    assert.equal(superAdminLogin.status, 200);
    const customers = await app.api('super', '/api/admin/customers');
    const cocaCola = customers.body.customers.find(customer => customer.name === 'Coca-Cola');
    assert.ok(cocaCola);
    const adminPlatformSave = await app.api('super', `/api/admin/organizations/customer-${cocaCola.id}/domain`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostname: 'cocacola.grupotec.dev.br', domain_type: 'SUBDOMAIN' })
    });
    assert.equal(adminPlatformSave.status, 200);
    assert.equal(adminPlatformSave.body.domain.status, 'VERIFIED');
  } finally {
    await app.close();
  }
});

test('personalização e troca de empresa mostram o endereço da empresa ativa', async () => {
  const app = await setup();
  try {
    const login = await app.api('tenant', '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' })
    });
    assert.equal(login.status, 200);

    const rootConfig = await app.api('tenant', '/api/studio/domain');
    app.setCnameTarget(rootConfig.body.cname_target);
    const rootSave = await app.api('tenant', '/api/studio/domain', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostname: 'cocacola.exemplo.test', domain_type: 'SUBDOMAIN' })
    });
    assert.equal(rootSave.status, 200);
    const child = await app.api('tenant', '/api/org/children', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Unidade de teste' })
    });
    assert.equal(child.status, 200);
    const switchedChild = await app.api('tenant', '/api/org/switch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ organizationId: child.body.organization.id })
    });
    assert.equal(switchedChild.status, 200);
    const childConfig = await app.api('tenant', '/api/studio/domain');
    app.setCnameTarget(childConfig.body.cname_target);
    const childSave = await app.api('tenant', '/api/studio/domain', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostname: 'unidade.exemplo.test', domain_type: 'SUBDOMAIN' })
    });
    assert.equal(childSave.status, 200);
    const childBranding = await app.api('tenant', '/api/studio/branding');
    assert.equal(childBranding.body.branding.domain_hostname, 'unidade.exemplo.test');
    assert.equal(childBranding.body.branding.domain_status, 'PENDING');
    assert.equal(childBranding.body.branding.site_title, 'Unidade');

    const switchedRoot = await app.api('tenant', '/api/org/switch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ organizationId: switchedChild.body.user.organizationRootId })
    });
    assert.equal(switchedRoot.status, 200, JSON.stringify(switchedRoot.body));
    assert.equal(switchedRoot.body.branding.domain_hostname, 'cocacola.exemplo.test');
    assert.equal(switchedRoot.body.branding.domain_status, 'PENDING');
    const rootBranding = await app.api('tenant', '/api/studio/branding');
    assert.equal(rootBranding.body.branding.domain_hostname, 'cocacola.exemplo.test');
  } finally {
    await app.close();
  }
});

test('troca de empresa não falha se a marca for inicializada em duas requisições simultâneas', async () => {
  const app = await setup();
  try {
    const login = await app.api('tenant', '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' })
    });
    assert.equal(login.status, 200);
    const child = await app.api('tenant', '/api/org/children', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Unidade para troca concorrente' })
    });
    assert.equal(child.status, 200);
    const organizationId = child.body.organization.id;
    await run(app.runtime.db, 'DELETE FROM organization_branding_settings WHERE organization_id=?', [organizationId]);

    const [branding, switched] = await Promise.all([
      app.api('tenant', `/api/org/branding/${organizationId}`),
      app.api('tenant', '/api/org/switch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ organizationId })
      })
    ]);
    assert.equal(branding.status, 200, JSON.stringify(branding.body));
    assert.equal(switched.status, 200, JSON.stringify(switched.body));
    assert.ok(await all(app.runtime.db, 'SELECT organization_id FROM organization_branding_settings WHERE organization_id=?', [organizationId]));
  } finally {
    await app.close();
  }
});

test('assistente de domínio apresenta endereço, DNS, marca e revisão', async () => {
  const appSource = readAppSource();
  assert.ok(appSource.includes('PASSO ' + '$' + '{step + 1}/4'));
  assert.match(appSource, /data-domain-type=\"ROOT\"/);
  assert.match(appSource, /data-tenant-domain-prefix/);
  assert.match(appSource, /data-tenant-domain-availability/);
  assert.match(appSource, /DNS gerenciado pela plataforma/);
  assert.match(appSource, /ALIAS \/ ANAME/);
  assert.match(appSource, /Abrir Personalização/);
  assert.match(appSource, /brandingPreviewUrl\(brand\.studio_logo_url\) \|\| brandingPreviewUrl\(brand\.login_logo_url\)/);
  assert.match(appSource, /data-tenant-domain-brand-upload/);
  assert.match(appSource, /Logo salva na identidade da empresa/);
  assert.match(appSource, /Cadastrar domínio/);
  assert.match(appSource, /renderTenantExistingDomainNotice/);
  assert.match(appSource, /tenantDomainWizardOrganizationId/);
  assert.match(appSource, /Domínios da empresa/);
  assert.match(appSource, /if \(domain\.hostname && tenantDomainWizard && !tenantDomainWizard\.hostname\) tenantDomainWizard = createTenantDomainDraft\(domain\)/);
});

test('migração preserva domínios existentes como subdomínios', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tecplay-domain-migration-'));
  const databasePath = path.join(dir, 'legacy.db');
  let legacy;
  try {
    legacy = await new Promise((resolve, reject) => {
      let db;
      db = new sqlite3.Database(databasePath, error => error ? reject(error) : resolve(db));
    });
    const legacySchema = [
      'CREATE TABLE organization_domains (',
      'id TEXT PRIMARY KEY, organization_id TEXT NOT NULL UNIQUE, hostname TEXT NOT NULL UNIQUE,',
      "target_host TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PENDING', last_error TEXT,",
      'verified_at TEXT, last_checked_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL',
      '); INSERT INTO organization_domains (id,organization_id,hostname,target_host,created_at,updated_at)',
      "VALUES ('domain-1','org-1','painel.example.com','app.tecplayer.com','2026-01-01','2026-01-01');"
    ].join(' ');
    await new Promise((resolve, reject) => legacy.exec(legacySchema, error => error ? reject(error) : resolve()));
    await new Promise((resolve, reject) => legacy.close(error => error ? reject(error) : resolve()));
    legacy = null;
    const db = await openDatabase(databasePath);
    try {
      const rows = await all(db, 'SELECT hostname,domain_type FROM organization_domains');
      assert.deepEqual(rows, [{ hostname: 'painel.example.com', domain_type: 'SUBDOMAIN' }]);
    } finally {
      await closeDatabase(db);
    }
  } finally {
    if (legacy) await new Promise(resolve => legacy.close(() => resolve()));
    await fs.rm(dir, { recursive: true, force: true });
  }
});

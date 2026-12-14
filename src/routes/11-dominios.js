// Rotas: dominios (5 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  ctx.app.get('/api/admin/organizations/:orgId/domain', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const organization = await ctx.getAdminDomainOrganization(req, res);
    if (!organization || res.headersSent) return;
    const domain = await ctx.refreshPlatformManagedOrganizationDomain(
      await ctx.get(ctx.db, 'SELECT * FROM organization_domains WHERE organization_id=?', [organization.id]),
      organization.id
    );
    return ctx.ok(res, { domain: ctx.publicOrganizationDomain(domain), cname_target: ctx.platformCnameTarget(), platform_domain: ctx.platformDomainSuffix() });
  });
  ctx.app.get('/api/admin/organizations/:orgId/domains', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const organizationId = ctx.clean(req.params.orgId, 100);
    const root = await ctx.get(ctx.db, `SELECT id FROM organizations WHERE id=? AND type='CUSTOMER' AND parent_organization_id IS NULL`, [organizationId]);
    if (!root) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa principal não encontrada.');
    const organizations = await ctx.all(ctx.db, `WITH RECURSIVE tree(id,name,parent_organization_id,depth) AS (
        SELECT id,name,parent_organization_id,0 FROM organizations WHERE id=?
        UNION ALL
        SELECT child.id,child.name,child.parent_organization_id,parent.depth+1
        FROM organizations child JOIN tree parent ON child.parent_organization_id=parent.id
      )
      SELECT tree.id AS organization_id,tree.name AS organization_name,tree.parent_organization_id,
        parent.name AS parent_organization_name,tree.depth,domains.hostname,domains.domain_type,
        domains.target_host,domains.status,domains.last_error,domains.verified_at,domains.last_checked_at
      FROM tree
      LEFT JOIN organizations parent ON parent.id=tree.parent_organization_id
      LEFT JOIN organization_domains domains ON domains.organization_id=tree.id
      ORDER BY tree.depth,tree.name COLLATE NOCASE`, [organizationId]);
    return ctx.ok(res, { organizations: organizations.map((row) => ({
      organization_id: row.organization_id,
      organization_name: row.organization_name,
      parent_organization_name: row.parent_organization_name || null,
      depth: Number(row.depth || 0),
      domain: row.hostname ? ctx.publicOrganizationDomain(row) : null,
    })) });
  });
  ctx.app.get('/api/admin/organizations/:orgId/domain/availability', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const organization = await ctx.getAdminDomainOrganization(req, res);
    if (!organization || res.headersSent) return;
    return ctx.platformSubdomainAvailability(req, res, organization.id);
  });
  ctx.app.put('/api/admin/organizations/:orgId/domain', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const organization = await ctx.getAdminDomainOrganization(req, res);
    if (!organization || res.headersSent) return;
    const hostname = ctx.normalizeDomainHostname(req.body?.hostname);
    const domainType = ctx.normalizeOrganizationDomainType(req.body?.domain_type);
    if (!hostname || !domainType || !ctx.domainHostnameMatchesType(hostname, domainType)) {
      return ctx.fail(res, 400, 'INVALID_DOMAIN', domainType === 'ROOT' ? 'Informe um domínio raiz válido, como suaempresa.com.br.' : 'Informe um subdomínio válido, como painel.suaempresa.com.br.');
    }
    const targetHost = ctx.platformCnameTarget();
    const current = await ctx.get(ctx.db, 'SELECT * FROM organization_domains WHERE organization_id=?', [organization.id]);
    const conflict = await ctx.get(ctx.db, 'SELECT organization_id FROM organization_domains WHERE hostname=? AND organization_id<>?', [hostname, organization.id]);
    if (conflict) return ctx.fail(res, 409, 'DOMAIN_ALREADY_IN_USE', 'Este subdomínio já está cadastrado em outra empresa.');
    const stamp = ctx.nowIso();
    let nextStatus = current?.hostname === hostname && current?.domain_type === domainType ? current.status : 'PENDING';
    let nextError = current?.hostname === hostname && current?.domain_type === domainType ? current.last_error : null;
    let nextVerifiedAt = current?.hostname === hostname && current?.domain_type === domainType ? current.verified_at : null;
    let nextCheckedAt = current?.hostname === hostname && current?.domain_type === domainType ? current.last_checked_at : null;
    if (ctx.isPlatformManagedSubdomain(hostname)) {
      nextStatus = 'VERIFIED';
      nextError = null;
      nextVerifiedAt = nextVerifiedAt || stamp;
      nextCheckedAt = stamp;
    }
    try {
      await ctx.run(ctx.db, `INSERT INTO organization_domains
        (id,organization_id,hostname,domain_type,target_host,status,last_error,verified_at,last_checked_at,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(organization_id) DO UPDATE SET
          hostname=excluded.hostname,
          domain_type=excluded.domain_type,
          target_host=excluded.target_host,
          status=excluded.status,
          last_error=excluded.last_error,
          verified_at=excluded.verified_at,
          last_checked_at=excluded.last_checked_at,
          updated_at=excluded.updated_at`,
      [current?.id || ctx.id(), organization.id, hostname, domainType, targetHost, nextStatus, nextError, nextVerifiedAt, nextCheckedAt, current?.created_at || stamp, stamp]);
      const customerId = organization.id.startsWith('customer-') ? organization.id.slice('customer-'.length) : null;
      await ctx.audit(ctx.db, req.session.user.id, customerId, 'ORGANIZATION_DOMAIN', organization.id, 'DOMAIN_UPDATED', 'SUPER_ADMIN', { hostname, domainType });
      return ctx.ok(res, { domain: ctx.publicOrganizationDomain(await ctx.get(ctx.db, 'SELECT * FROM organization_domains WHERE organization_id=?', [organization.id])), cname_target: targetHost });
    } catch (error) {
      if (/UNIQUE|constraint/i.test(error.message || '')) return ctx.fail(res, 409, 'DOMAIN_ALREADY_IN_USE', 'Este subdomínio já está cadastrado em outra empresa.');
      return ctx.fail(res, 500, 'DOMAIN_SAVE_FAILED', 'Não foi possível salvar o subdomínio.');
    }
  });
  ctx.app.post('/api/admin/organizations/:orgId/domain/verify', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const organization = await ctx.getAdminDomainOrganization(req, res);
    if (!organization || res.headersSent) return;
    const current = await ctx.get(ctx.db, 'SELECT * FROM organization_domains WHERE organization_id=?', [organization.id]);
    if (!current) return ctx.fail(res, 409, 'DOMAIN_NOT_CONFIGURED', 'Cadastre um domínio antes de validar.');
    if (ctx.isPlatformManagedSubdomain(current.hostname)) {
      const checkedAt = ctx.nowIso();
      await ctx.run(ctx.db, `UPDATE organization_domains SET domain_type='SUBDOMAIN',status='VERIFIED',last_error=NULL,verified_at=COALESCE(verified_at,?),last_checked_at=?,updated_at=? WHERE organization_id=?`, [checkedAt, checkedAt, checkedAt, organization.id]);
      return ctx.ok(res, { domain: ctx.publicOrganizationDomain(await ctx.get(ctx.db, 'SELECT * FROM organization_domains WHERE organization_id=?', [organization.id])), cname_target: current.target_host });
    }
    const checkedAt = ctx.nowIso();
    const { status, lastError } = await ctx.verifyOrganizationDomain(current);
    await ctx.run(ctx.db, `UPDATE organization_domains SET status=?,last_error=?,verified_at=?,last_checked_at=?,updated_at=? WHERE organization_id=?`, [status, lastError, status === 'VERIFIED' ? (current.verified_at || checkedAt) : null, checkedAt, checkedAt, organization.id]);
    const customerId = organization.id.startsWith('customer-') ? organization.id.slice('customer-'.length) : null;
    await ctx.audit(ctx.db, req.session.user.id, customerId, 'ORGANIZATION_DOMAIN', organization.id, status === 'VERIFIED' ? 'DOMAIN_VERIFIED' : 'DOMAIN_VERIFICATION_FAILED', 'SUPER_ADMIN', { hostname: current.hostname, domainType: current.domain_type, status });
    return ctx.ok(res, { domain: ctx.publicOrganizationDomain(await ctx.get(ctx.db, 'SELECT * FROM organization_domains WHERE organization_id=?', [organization.id])), cname_target: current.target_host });
  });
};

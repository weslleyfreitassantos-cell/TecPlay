// Rotas: dominios (3 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  ctx.app.get('/api/studio/domain/availability', ctx.requireTenantOrganizationAdmin, async (req, res) => ctx.platformSubdomainAvailability(req, res, req.whiteLabelOrganization.id));
  ctx.app.put('/api/studio/domain', ctx.requireTenantOrganizationAdmin, async (req, res) => {
    const hostname = ctx.normalizeDomainHostname(req.body?.hostname);
    const domainType = ctx.normalizeOrganizationDomainType(req.body?.domain_type);
    if (!hostname || !domainType || !ctx.domainHostnameMatchesType(hostname, domainType)) {
      return ctx.fail(res, 400, 'INVALID_DOMAIN', domainType === 'ROOT' ? 'Informe um domínio raiz válido, como suaempresa.com.br.' : 'Informe um subdomínio válido, como painel.suaempresa.com.br.');
    }
    const targetHost = ctx.platformCnameTarget();
    const current = await ctx.get(ctx.db, 'SELECT * FROM organization_domains WHERE organization_id=?', [req.whiteLabelOrganization.id]);
    const conflict = await ctx.get(ctx.db, 'SELECT organization_id FROM organization_domains WHERE hostname=? AND organization_id<>?', [hostname, req.whiteLabelOrganization.id]);
    if (conflict) return ctx.fail(res, 409, 'DOMAIN_ALREADY_IN_USE', 'Este domínio já está cadastrado em outra empresa.');
    const stamp = ctx.nowIso();
    let nextStatus = current?.hostname === hostname && current?.domain_type === domainType ? current.status : 'PENDING';
    let nextError = current?.hostname === hostname && current?.domain_type === domainType ? current.last_error : null;
    let nextVerifiedAt = current?.hostname === hostname && current?.domain_type === domainType ? current.verified_at : null;
    let nextCheckedAt = current?.hostname === hostname && current?.domain_type === domainType ? current.last_checked_at : null;
    if (ctx.isPlatformManagedSubdomain(hostname)) {
      // Wildcard DNS and the shared Cloudflare Worker are provisioned once for
      // the platform. A tenant prefix needs no per-host DNS validation.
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
      [current?.id || ctx.id(), req.whiteLabelOrganization.id, hostname, domainType, targetHost, nextStatus, nextError, nextVerifiedAt, nextCheckedAt, current?.created_at || stamp, stamp]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION_DOMAIN', req.whiteLabelOrganization.id, 'DOMAIN_UPDATED', 'TENANT_DOMAIN', { hostname, domainType });
      return ctx.ok(res, { domain: ctx.publicOrganizationDomain(await ctx.get(ctx.db, 'SELECT * FROM organization_domains WHERE organization_id=?', [req.whiteLabelOrganization.id])), cname_target: targetHost });
    } catch (error) {
      if (/UNIQUE|constraint/i.test(error.message || '')) return ctx.fail(res, 409, 'DOMAIN_ALREADY_IN_USE', 'Este domínio já está cadastrado em outra empresa.');
      return ctx.fail(res, 500, 'DOMAIN_SAVE_FAILED', 'Não foi possível salvar o domínio.');
    }
  });
  ctx.app.post('/api/studio/domain/verify', ctx.requireTenantOrganizationAdmin, async (req, res) => {
    const current = await ctx.get(ctx.db, 'SELECT * FROM organization_domains WHERE organization_id=?', [req.whiteLabelOrganization.id]);
    if (!current) return ctx.fail(res, 409, 'DOMAIN_NOT_CONFIGURED', 'Cadastre um domínio antes de validar.');
    if (ctx.isPlatformManagedSubdomain(current.hostname)) {
      const checkedAt = ctx.nowIso();
      await ctx.run(ctx.db, `UPDATE organization_domains SET domain_type='SUBDOMAIN',status='VERIFIED',last_error=NULL,verified_at=COALESCE(verified_at,?),last_checked_at=?,updated_at=? WHERE organization_id=?`, [checkedAt, checkedAt, checkedAt, req.whiteLabelOrganization.id]);
      return ctx.ok(res, { domain: ctx.publicOrganizationDomain(await ctx.get(ctx.db, 'SELECT * FROM organization_domains WHERE organization_id=?', [req.whiteLabelOrganization.id])), cname_target: current.target_host });
    }
    const checkedAt = ctx.nowIso();
    const { status, lastError } = await ctx.verifyOrganizationDomain(current);
    await ctx.run(ctx.db, `UPDATE organization_domains SET status=?,last_error=?,verified_at=?,last_checked_at=?,updated_at=? WHERE organization_id=?`, [status, lastError, status === 'VERIFIED' ? (current.verified_at || checkedAt) : null, checkedAt, checkedAt, req.whiteLabelOrganization.id]);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION_DOMAIN', req.whiteLabelOrganization.id, status === 'VERIFIED' ? 'DOMAIN_VERIFIED' : 'DOMAIN_VERIFICATION_FAILED', 'TENANT_DOMAIN', { hostname: current.hostname, domainType: current.domain_type, status });
    return ctx.ok(res, { domain: ctx.publicOrganizationDomain(await ctx.get(ctx.db, 'SELECT * FROM organization_domains WHERE organization_id=?', [req.whiteLabelOrganization.id])), cname_target: current.target_host });
  });
};

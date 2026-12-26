// Rotas: publico (5 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  ctx.app.get('/player-simulator', (req, res) => res.sendFile(ctx.path.join(ctx.PUBLIC_DIR, 'player-simulator.html')));
  ctx.app.get('/health', async (req, res) => {
    try {
      await ctx.get(ctx.db, 'SELECT 1 AS ok');
      return ctx.ok(res, { app: 'Sistema', status: 'ok', database: 'local-sqlite', timestamp: ctx.nowIso() });
    } catch (error) {
      return res.status(503).json({ app: 'Sistema', status: 'error', database: 'unavailable', timestamp: ctx.nowIso() });
    }
  });
  ctx.app.get('/api/public/platform-host/resolve', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const hostname = ctx.normalizeDomainHostname(req.query?.hostname);
    if (!hostname || !ctx.isPlatformManagedSubdomain(hostname) || ctx.isReservedPlatformSubdomain(hostname)) {
      return ctx.ok(res, { managed: false });
    }
    const organization = await ctx.get(ctx.db, `SELECT o.id FROM organization_domains od
      JOIN organizations o ON o.id=od.organization_id
      WHERE od.hostname=? AND od.domain_type='SUBDOMAIN' AND od.status='VERIFIED' AND o.status='ACTIVE'`, [hostname]);
    return ctx.ok(res, { managed: Boolean(organization) });
  });
  ctx.app.get('/api/public/branding', async (req, res) => {
    const tenantBranding = await ctx.verifiedOrganizationBrandingForHostname(req.get('x-techplay-host') || req.hostname);
    const branding = tenantBranding ? ctx.publicOrganizationBranding(tenantBranding.branding, tenantBranding.brandingOrganization.id) : ctx.publicStudioBranding(await ctx.get(ctx.db, 'SELECT * FROM studio_branding_settings WHERE id=1'));
    if (tenantBranding) {
      branding.site_title = ctx.brandingSiteTitle(tenantBranding.hostname, tenantBranding.organization.name, branding.site_title);
      branding.organization_name = tenantBranding.organization.name;
    }
    if (tenantBranding) branding.host_tenant = true;
    return ctx.ok(res, { branding });
  });
  ctx.app.get('/api/public/branding/assets/:kind', async (req, res) => {
    const kind = ctx.clean(req.params.kind, 20);
    if (!['login', 'studio', 'login-background', 'favicon'].includes(kind)) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    const tenantBranding = await ctx.verifiedOrganizationBrandingForHostname(req.get('x-techplay-host') || req.hostname);
    const branding = tenantBranding?.branding || await ctx.get(ctx.db, 'SELECT * FROM studio_branding_settings WHERE id=1');
    const resolved = tenantBranding ? ctx.organizationBrandingActivePath(branding, kind, tenantBranding.brandingOrganization.id) : kind === 'favicon' ? ctx.path.join(ctx.PUBLIC_DIR, 'techplay-favicon.png') : ctx.studioBrandingActivePath(branding, kind);
    if (!resolved) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    try {
      const stat = await ctx.fs.promises.stat(resolved);
      if (!stat.isFile()) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
      // Versioned public branding can be reused by the HTML preload and later
      // visits. Unversioned or stale URLs must always be revalidated.
      const version = String(branding.updated_at || '1');
      const currentVersion = typeof req.query.v === 'string' && req.query.v === version;
      res.set('Cache-Control', currentVersion ? 'private, max-age=300' : 'no-store');
      res.vary('Host');
      res.vary('X-TechPlay-Host');
      const assetBranding = req.query.original === '1' ? null : tenantBranding?.branding;
      return await ctx.sendOrganizationBrandingAsset(res, resolved, assetBranding, kind, ctx.requestedFaviconSize(req));
    } catch (_) { return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.'); }
  });
};

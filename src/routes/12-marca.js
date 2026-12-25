// Rotas: marca (9 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  // Read-only branding for the organization in the authenticated session.
  ctx.app.get('/api/active-branding', ctx.requireAuth, async (req, res) => {
    const id = req.session.user.organizationId;
    if (!id || (req.query.org && req.query.org !== id)) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa indisponível.');
    const resolved = await ctx.resolveOrganizationBranding(id);
    const branding = ctx.publicOrganizationBranding(resolved.branding, resolved.organization.id);
    const asset = kind => ctx.organizationBrandingActivePath(resolved.branding, kind, resolved.organization.id)
      ? `/api/active-branding/assets/${kind}?org=${encodeURIComponent(id)}&v=${encodeURIComponent(resolved.branding.updated_at || '1')}` : null;
    branding.studio_logo_url = asset('studio');
    branding.login_logo_url = asset('login');
    res.set('Cache-Control', 'no-store');
    return ctx.ok(res, { branding, palette: ctx.studioSystemPalette(resolved.branding.system_palette_json) });
  });
  ctx.app.get('/api/active-branding/assets/:kind', ctx.requireAuth, async (req, res) => {
    const id = req.session.user.organizationId;
    const kind = ctx.clean(req.params.kind, 20);
    if (!id || req.query.org !== id || !['studio', 'login'].includes(kind)) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset indisponível.');
    const resolved = await ctx.resolveOrganizationBranding(id);
    const file = ctx.organizationBrandingActivePath(resolved.branding, kind, resolved.organization.id);
    if (!file) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset indisponível.');
    try {
      res.set('Cache-Control', 'private, no-cache');
      return await ctx.sendOrganizationBrandingAsset(res, file, resolved.branding, kind, 512, req.query.avatar === '1');
    } catch (_) { return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset indisponível.'); }
  });

  ctx.app.get('/api/org/branding/:orgId', ctx.requireOrganizationRole('ADMIN'), async (req, res) => {
    const organization = await ctx.switchableOrganizationForBranding(req, ctx.clean(req.params.orgId, 100));
    if (!organization) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada ou indisponível.');
    const resolved = await ctx.resolveOrganizationBranding(organization.id);
    const domain = await ctx.get(ctx.db, 'SELECT hostname FROM organization_domains WHERE organization_id=?', [organization.id]);
    const branding = ctx.adminOrganizationBranding(resolved.branding, organization.id);
    const assetUrl = kind => ctx.organizationBrandingActivePath(resolved.branding, kind, resolved.organization.id)
      ? `/api/org/branding/${encodeURIComponent(organization.id)}/assets/${kind}?v=${encodeURIComponent(resolved.branding.updated_at || '1')}`
      : null;
    branding.login_logo_url = assetUrl('login');
    branding.studio_logo_url = assetUrl('studio');
    branding.favicon_url = assetUrl('favicon');
    branding.login_background = { ...branding.login_background, image_url: assetUrl('login-background') };
    branding.site_title = ctx.brandingSiteTitle(domain?.hostname, organization.name, resolved.branding.site_title);
    branding.domain_hostname = domain?.hostname || null;
    branding.can_generate_app = organization.type === 'CUSTOMER' && !organization.parent_organization_id;
    return ctx.ok(res, { branding });
  });
  ctx.app.get('/api/org/branding/:orgId/assets/:kind', ctx.requireOrganizationRole('ADMIN'), async (req, res) => {
    const organization = await ctx.switchableOrganizationForBranding(req, ctx.clean(req.params.orgId, 100));
    if (!organization) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada ou indisponível.');
    const kind = ctx.clean(req.params.kind, 20);
    if (!['login', 'studio', 'login-background', 'favicon'].includes(kind)) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    const resolved = await ctx.resolveOrganizationBranding(organization.id);
    const filePath = ctx.organizationBrandingActivePath(resolved.branding, kind, resolved.organization.id);
    if (!filePath) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    try {
      const stat = await ctx.fs.promises.stat(filePath);
      if (!stat.isFile()) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
      res.set('Cache-Control', 'private, max-age=300').set('Vary', 'Cookie');
      return await ctx.sendOrganizationBrandingAsset(res, filePath, req.query.original === '1' ? { ...resolved.branding, logo_color: null } : resolved.branding, kind, ctx.requestedFaviconSize(req), req.query.avatar === '1');
    } catch (_) { return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.'); }
  });
  ctx.app.get('/api/admin/organizations/:orgId/studio-branding', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const orgId = ctx.clean(req.params.orgId, 100);
    const organization = await ctx.get(ctx.db, 'SELECT id,name,status,type,parent_organization_id FROM organizations WHERE id=? AND status=\'ACTIVE\'', [orgId]);
    if (!organization) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada ou indisponível.');
    const resolved = await ctx.resolveOrganizationBranding(organization.id);
    const domain = await ctx.get(ctx.db, 'SELECT hostname FROM organization_domains WHERE organization_id=?', [organization.id]);
    const branding = ctx.adminOrganizationBranding(resolved.branding, resolved.organization.id);
    const assetUrl = kind => ctx.organizationBrandingActivePath(resolved.branding, kind, resolved.organization.id)
      ? `/api/admin/organizations/${encodeURIComponent(organization.id)}/studio-branding/assets/${kind}?v=${encodeURIComponent(resolved.branding.updated_at || '1')}`
      : null;
    branding.login_logo_url = assetUrl('login');
    branding.studio_logo_url = assetUrl('studio');
    branding.favicon_url = assetUrl('favicon');
    branding.login_background = { ...branding.login_background, image_url: assetUrl('login-background') };
    branding.site_title = ctx.brandingSiteTitle(domain?.hostname, organization.name, resolved.branding.site_title);
    branding.domain_hostname = domain?.hostname || null;
    branding.can_generate_app = organization.type === 'CUSTOMER' && !organization.parent_organization_id;
    return ctx.ok(res, { branding });
  });
  ctx.app.get('/api/admin/organizations/:orgId/studio-branding/assets/:kind', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const orgId = ctx.clean(req.params.orgId, 100);
    const kind = ctx.clean(req.params.kind, 20);
    if (!['login', 'studio', 'login-background', 'favicon'].includes(kind)) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    const organization = await ctx.get(ctx.db, 'SELECT id FROM organizations WHERE id=? AND status=\'ACTIVE\'', [orgId]);
    if (!organization) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada ou indisponível.');
    const resolved = await ctx.resolveOrganizationBranding(organization.id);
    const filePath = ctx.organizationBrandingActivePath(resolved.branding, kind, resolved.organization.id);
    if (!filePath) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    try { res.set('Cache-Control', 'private, no-cache, no-store, must-revalidate'); return await ctx.sendOrganizationBrandingAsset(res, filePath, req.query.original === '1' ? { ...resolved.branding, logo_color: null } : resolved.branding, kind, ctx.requestedFaviconSize(req), req.query.avatar === '1'); }
    catch (_) { return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.'); }
  });
  ctx.app.get('/api/admin/organizations/:orgId/system-palette', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const org = await ctx.whiteLabelOrganization(req, res);
    if (!org || res.headersSent) return;
    const row = await ctx.ensureOrganizationBranding(org);
    return ctx.ok(res, { palette: ctx.studioSystemPalette(row.system_palette_json) });
  });
  ctx.app.put('/api/admin/organizations/:orgId/system-palette', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const org = await ctx.whiteLabelOrganization(req, res);
    if (!org || res.headersSent) return;
    const palette = ctx.requestedStudioSystemPalette(req.body?.palette);
    if (!palette) return ctx.fail(res, 400, 'INVALID_SYSTEM_PALETTE', 'Informe cores HEX válidas para os temas claro e escuro.');
    await ctx.ensureOrganizationBranding(org);
    await ctx.run(ctx.db, 'UPDATE organization_branding_settings SET system_palette_json=?,updated_at=?,updated_by_user_id=? WHERE organization_id=?', [JSON.stringify(palette), ctx.nowIso(), req.session.user.id, org.id]);
    return ctx.ok(res, { palette });
  });
  ctx.app.get('/api/studio/system-palette', ctx.requireTenantOrganizationAdmin, async (req, res) => {
    const row = await ctx.ensureOrganizationBranding(req.whiteLabelOrganization);
    return ctx.ok(res, { palette: ctx.studioSystemPalette(row.system_palette_json) });
  });
  ctx.app.put('/api/studio/system-palette', ctx.requireTenantOrganizationAdmin, async (req, res) => {
    const palette = ctx.requestedStudioSystemPalette(req.body?.palette);
    if (!palette) return ctx.fail(res, 400, 'INVALID_SYSTEM_PALETTE', 'Informe cores HEX válidas para os temas claro e escuro.');
    const row = await ctx.ensureOrganizationBranding(req.whiteLabelOrganization);
    await ctx.run(ctx.db, 'UPDATE organization_branding_settings SET system_palette_json=?,updated_at=?,updated_by_user_id=? WHERE organization_id=?', [JSON.stringify(palette), ctx.nowIso(), req.session.user.id, req.whiteLabelOrganization.id]);
    return ctx.ok(res, { palette: ctx.studioSystemPalette((await ctx.get(ctx.db, 'SELECT system_palette_json FROM organization_branding_settings WHERE organization_id=?', [req.whiteLabelOrganization.id]))?.system_palette_json) });
  });
  ctx.app.put('/api/studio/branding/login-texts', ctx.requireCompanyBrandingAdmin, async (req, res) => {
    const org = req.whiteLabelOrganization;
    if (!(await ctx.requireOwnOrganizationBranding(req, res, org))) return undefined;
    await ctx.ensureOrganizationBranding(org);
    return ctx.saveLoginTexts(req, res, 'organization_branding_settings', 'organization_id', org.id);
  });
  ctx.app.put('/api/studio/branding/inheritance', ctx.requireCompanyBrandingAdmin, async (req, res) => ctx.saveOrganizationBrandingInheritance(req, res));
  ctx.app.get('/api/studio/branding/assets/:kind', ctx.requireCompanyBrandingAdmin, async (req, res) => {
    const kind = ctx.clean(req.params.kind, 20);
    if (!['login', 'studio', 'login-background', 'favicon'].includes(kind)) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    const branding = await ctx.resolveOrganizationBranding(req.whiteLabelOrganization.id);
    const resolved = ctx.organizationBrandingActivePath(branding.branding, kind, branding.organization.id);
    if (!resolved) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    try { res.set('Cache-Control', 'private, no-cache'); return await ctx.sendOrganizationBrandingAsset(res, resolved, req.query.original === '1' ? { ...branding.branding, logo_color: null } : branding.branding, kind, ctx.requestedFaviconSize(req), req.query.avatar === '1'); } catch (_) { return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.'); }
  });
};

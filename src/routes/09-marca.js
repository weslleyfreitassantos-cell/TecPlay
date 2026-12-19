// Rotas: marca (6 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  ctx.app.post('/api/admin/studio-branding/login-background', ctx.requireRole('SUPER_ADMIN'), (req, res, next) => ctx.studioBrandingBackgroundUpload.single('file')(req, res, error => error ? ctx.fail(res, 400, 'INVALID_UPLOAD', 'Upload inválido ou acima do limite.') : next()), async (req, res) => ctx.saveStudioLoginBackground(req, res));
  ctx.app.put('/api/admin/studio-branding/login-texts', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    await ctx.run(ctx.db, 'INSERT OR IGNORE INTO studio_branding_settings(id,updated_at) VALUES(1,?)', [ctx.nowIso()]);
    return ctx.saveLoginTexts(req, res, 'studio_branding_settings', 'id', 1);
  });
  ctx.app.put('/api/admin/studio-branding/login-background', ctx.requireRole('SUPER_ADMIN'), async (req, res) => ctx.saveStudioLoginBackgroundConfig(req, res));
  ctx.app.delete('/api/admin/studio-branding/login-background', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const current = await ctx.get(ctx.db, 'SELECT login_background_image_original_path,login_background_image_path FROM studio_branding_settings WHERE id=1');
    await ctx.run(ctx.db, 'UPDATE studio_branding_settings SET login_background_mode=?,login_background_image_original_path=NULL,login_background_image_path=NULL,updated_at=?,updated_by_user_id=? WHERE id=1', ['SOLID', ctx.nowIso(), req.session.user.id]);
    for (const stored of [current?.login_background_image_original_path, current?.login_background_image_path]) {
      const safePath = ctx.studioBrandingAssetPath(stored);
      if (safePath) await ctx.fs.promises.rm(safePath, { force: true }).catch(() => {});
    }
    return ctx.ok(res, { branding: ctx.adminStudioBranding(await ctx.get(ctx.db, 'SELECT * FROM studio_branding_settings WHERE id=1')) });
  });
  ctx.app.get('/api/studio/domain', ctx.requireTenantOrganizationAdmin, async (req, res) => {
    const domain = await ctx.refreshPlatformManagedOrganizationDomain(
      await ctx.get(ctx.db, 'SELECT * FROM organization_domains WHERE organization_id=?', [req.whiteLabelOrganization.id]),
      req.whiteLabelOrganization.id
    );
    return ctx.ok(res, { domain: ctx.publicOrganizationDomain(domain), cname_target: ctx.platformCnameTarget(), platform_domain: ctx.platformDomainSuffix() });
  });
  ctx.app.get('/api/studio/domains', ctx.requireTenantOrganizationAdmin, async (req, res) => {
    const rootId = req.session.user.role === 'SUPER_ADMIN'
      ? req.organizationOwnerRootId || req.whiteLabelOrganization.id
      : req.session.user.organizationRootId || req.whiteLabelOrganization.id;
    const organizations = await ctx.all(ctx.db, `WITH RECURSIVE tree(id,name,parent_organization_id,depth) AS (
        SELECT id,name,parent_organization_id,0 FROM organizations WHERE id=? AND status='ACTIVE'
        UNION ALL
        SELECT child.id,child.name,child.parent_organization_id,parent.depth+1
        FROM organizations child JOIN tree parent ON child.parent_organization_id=parent.id
        WHERE child.status='ACTIVE'
      )
      SELECT tree.id AS organization_id,tree.name AS organization_name,tree.parent_organization_id,
        parent.name AS parent_organization_name,tree.depth,domains.hostname,domains.domain_type,
        domains.target_host,domains.status,domains.last_error,domains.verified_at,domains.last_checked_at
      FROM tree
      LEFT JOIN organizations parent ON parent.id=tree.parent_organization_id
      LEFT JOIN organization_domains domains ON domains.organization_id=tree.id
      ORDER BY tree.depth,tree.name COLLATE NOCASE`, [rootId]);
    return ctx.ok(res, { organizations: organizations.map((row) => ({
      organization_id: row.organization_id,
      organization_name: row.organization_name,
      parent_organization_name: row.parent_organization_name || null,
      depth: Number(row.depth || 0),
      domain: row.hostname ? ctx.publicOrganizationDomain(row) : null,
    })) });
  });
};

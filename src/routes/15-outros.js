// Rotas: outros (7 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  ctx.app.get(ctx.tenantWhiteLabelPath, ctx.requireTenantOrganizationAdmin, async (req, res) => ctx.ok(res, { organization: req.whiteLabelOrganization, profile: await ctx.ensureWhiteLabelProfile(req.whiteLabelOrganization) }));
   ctx.app.put(ctx.tenantWhiteLabelPath, ctx.requireTenantOrganizationAdmin, ctx.updateTenantWhiteLabel);
   ctx.app.post(`${ctx.tenantWhiteLabelPath}/restore-default`, ctx.requireTenantOrganizationAdmin, ctx.restoreTenantWhiteLabel);
   ctx.app.get(`${ctx.tenantWhiteLabelPath}/assets/:kind`, ctx.requireTenantOrganizationAdmin, async (req, res) => {
     const org = req.whiteLabelOrganization;
     const column = { logo: 'logo_path', icon: 'icon_path', banner: 'tv_banner_path', splash: 'splash_path', 'logo-transparent': 'logo_transparent_path' }[req.params.kind];
     if (!column) return ctx.fail(res, 400, 'INVALID_ASSET', 'Asset inválido.');
     const profile = await ctx.get(ctx.db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
     const resolved = ctx.whiteLabelAssetPath(profile?.[column], org.id);
     if (!resolved) return ctx.fail(res, 404, 'ASSET_NOT_FOUND', 'Prévia não encontrada.');
     try {
       const stat = await ctx.fs.promises.stat(resolved);
       if (!stat.isFile()) return ctx.fail(res, 404, 'ASSET_NOT_FOUND', 'Prévia não encontrada.');
       res.set('Cache-Control', 'private, no-cache, no-store, must-revalidate'); res.type('png');
       return res.send(await ctx.fs.promises.readFile(resolved));
     } catch (_) { return ctx.fail(res, 404, 'ASSET_NOT_FOUND', 'Prévia não encontrada.'); }
   });
   ctx.app.post(`${ctx.tenantWhiteLabelPath}/logo/analyze-background`, ctx.requireTenantOrganizationAdmin, ctx.analyzeTenantLogo);
   ctx.app.post(`${ctx.tenantWhiteLabelPath}/logo/apply-transparent`, ctx.requireTenantOrganizationAdmin, (req, res) => ctx.applyLogoSource(req, res, 'TRANSPARENT'));
   ctx.app.post(`${ctx.tenantWhiteLabelPath}/logo/use-original`, ctx.requireTenantOrganizationAdmin, (req, res) => ctx.applyLogoSource(req, res, 'ORIGINAL'));
};

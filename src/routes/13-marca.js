// Rotas: marca (4 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  ctx.app.post('/api/studio/branding/favicon', ctx.requireTenantOrganizationAdmin, (req, res, next) => ctx.studioBrandingUpload.single('file')(req, res, error => error ? ctx.fail(res, 400, 'INVALID_UPLOAD', 'Upload inválido ou acima do limite.') : next()), async (req, res) => {
    const org = req.whiteLabelOrganization;
    if (!await ctx.requireOwnOrganizationBranding(req, res, org)) return;
    if (!req.file) return ctx.fail(res, 400, 'IMAGE_REQUIRED', 'Selecione uma imagem PNG, JPEG ou WEBP para o favicon.');
    let metadata;
    try { metadata = await ctx.sharp(req.file.buffer).metadata(); } catch (_) { return ctx.fail(res, 400, 'INVALID_IMAGE', 'Imagem inválida ou corrompida.'); }
    if (!['png', 'jpeg', 'webp'].includes(metadata.format) || !metadata.width || !metadata.height || metadata.width > 8192 || metadata.height > 8192 || metadata.width * metadata.height > 40000000) return ctx.fail(res, 400, 'INVALID_IMAGE', 'Formato ou dimensões de imagem inválidos.');
    const dir = ctx.path.join(ctx.organizationBrandingRoot(org.id), 'favicon');
    const faviconPath = ctx.path.join(dir, `${Date.now()}-${ctx.crypto.randomUUID()}.png`);
    try {
      ctx.fs.mkdirSync(dir, { recursive: true });
      await ctx.sharp(req.file.buffer).rotate().trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 8 }).resize(1024, 1024, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9, adaptiveFiltering: true }).toFile(faviconPath);
      await ctx.ensureOrganizationBranding(org);
      await ctx.run(ctx.db, 'UPDATE organization_branding_settings SET favicon_path=?,favicon_file_info=?,updated_at=?,updated_by_user_id=? WHERE organization_id=?', [faviconPath, JSON.stringify({ name: ctx.path.basename(req.file.originalname || 'favicon'), format: metadata.format.toUpperCase(), width: metadata.width, height: metadata.height }), ctx.nowIso(), req.session.user.id, org.id]);
      return ctx.ok(res, { branding: ctx.adminOrganizationBranding(await ctx.get(ctx.db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [org.id]), org.id) });
    } catch (_) {
      await ctx.fs.promises.rm(faviconPath, { force: true }).catch(() => {});
      return ctx.fail(res, 500, 'FAVICON_PROCESSING_FAILED', 'Não foi possível preparar o favicon.');
    }
  });
  ctx.app.post('/api/studio/branding/login-background', ctx.requireTenantOrganizationAdmin, (req, res, next) => ctx.studioBrandingBackgroundUpload.single('file')(req, res, error => error ? ctx.fail(res, 400, 'INVALID_UPLOAD', 'Upload inválido ou acima do limite.') : next()), async (req, res) => ctx.saveOrganizationLoginBackground(req, res, req.whiteLabelOrganization));
  ctx.app.put('/api/studio/branding/login-background', ctx.requireTenantOrganizationAdmin, async (req, res) => ctx.saveOrganizationLoginBackgroundConfig(req, res, req.whiteLabelOrganization));
  ctx.app.delete('/api/studio/branding/login-background', ctx.requireTenantOrganizationAdmin, async (req, res) => {
    const org = req.whiteLabelOrganization;
    if (!await ctx.requireOwnOrganizationBranding(req, res, org)) return;
    const current = await ctx.ensureOrganizationBranding(org);
    await ctx.run(ctx.db, 'UPDATE organization_branding_settings SET login_background_mode=?,login_background_image_original_path=NULL,login_background_image_path=NULL,updated_at=?,updated_by_user_id=? WHERE organization_id=?', ['SOLID', ctx.nowIso(), req.session.user.id, org.id]);
    for (const stored of [current?.login_background_image_original_path, current?.login_background_image_path]) {
      const safePath = ctx.organizationBrandingAssetPath(stored, org.id);
      if (safePath) await ctx.fs.promises.rm(safePath, { force: true }).catch(() => {});
    }
    return ctx.ok(res, { branding: ctx.adminOrganizationBranding(await ctx.get(ctx.db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [org.id]), org.id) });
  });
};

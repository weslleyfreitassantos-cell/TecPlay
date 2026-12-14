// Rotas: marca (3 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  ctx.app.get('/api/admin/studio-branding', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    return ctx.ok(res, { branding: ctx.adminStudioBranding(await ctx.get(ctx.db, 'SELECT * FROM studio_branding_settings WHERE id=1')) });
  });
  ctx.app.get('/api/admin/studio-system-palette', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const row = await ctx.get(ctx.db, 'SELECT system_palette_json FROM studio_branding_settings WHERE id=1');
    return ctx.ok(res, { palette: ctx.studioSystemPalette(row?.system_palette_json) });
  });
  ctx.app.put('/api/admin/studio-system-palette', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const palette = ctx.requestedStudioSystemPalette(req.body?.palette);
    if (!palette) return ctx.fail(res, 400, 'INVALID_SYSTEM_PALETTE', 'Informe cores HEX válidas para os temas claro e escuro.');
    await ctx.run(ctx.db, `INSERT INTO studio_branding_settings (id,system_palette_json,updated_at,updated_by_user_id) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET system_palette_json=excluded.system_palette_json,updated_at=excluded.updated_at,updated_by_user_id=excluded.updated_by_user_id`, [JSON.stringify(palette), ctx.nowIso(), req.session.user.id]);
    return ctx.ok(res, { palette });
  });
};

module.exports = function createLicenseValidity(ctx) {
  function registerLicenseValidity() {
  const route = '/api/admin/organizations/:orgId/license-validity';
  async function organization(req, res) {
    const org = await ctx.get(ctx.db, 'SELECT * FROM organizations WHERE id=?', [ctx.clean(req.params.orgId, 100)]);
    if (!org) ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    return org;
  }
  ctx.app.get(route, ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const org = await organization(req, res); if (!org) return;
    const licenses = await ctx.all(ctx.db, `SELECT l.id,l.license_number,l.status,l.license_type,l.valid_from,l.valid_until,l.expires_at,t.name AS terminal_name
      FROM licenses l LEFT JOIN terminals t ON t.license_id=l.id AND t.status!='INACTIVE'
      WHERE l.allocated_organization_id=? ORDER BY l.license_number`, [org.id]);
    return ctx.ok(res, { licenses });
  });
  ctx.app.patch(route, ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const org = await organization(req, res); if (!org) return;
    const { all, licenseIds, type } = req.body;
    const ids = Array.isArray(licenseIds) ? [...new Set(licenseIds.map(x => ctx.clean(x,100)).filter(Boolean))] : [];
    if (!['TRIAL','STANDARD'].includes(type) || (all !== true && (!ids.length || ids.length > 5000)))
      return ctx.fail(res, 400, 'INVALID_SELECTION', 'Selecione licenças válidas.');
    const from = ctx.parseOptionalDate(req.body.validFrom), until = ctx.parseOptionalDate(req.body.validUntil);
    if (!from || (type === 'TRIAL' && !until) || (req.body.validUntil && !until) || (until && Date.parse(until) <= Date.parse(from)))
      return ctx.fail(res, 400, 'INVALID_VALIDITY', 'Informe um período de validade válido.');
    try {
      const count = await ctx.withTransaction(ctx.db, async () => {
        const rows = await ctx.all(ctx.db, 'SELECT id,customer_id,license_number,license_type,valid_from,valid_until,expires_at FROM licenses WHERE allocated_organization_id=?', [org.id]);
        const selected = all === true ? rows : rows.filter(row => ids.includes(row.id));
        if (!selected.length || (all !== true && selected.length !== ids.length))
          throw Object.assign(new Error('Licença fora da empresa selecionada ou inexistente.'), {statusCode:409});
        const stamp = ctx.nowIso();
        for (const l of selected) {
          await ctx.run(ctx.db, `UPDATE licenses SET license_type=?,valid_from=?,valid_until=?,expires_at=?,updated_at=?, status=CASE WHEN status='EXPIRED' THEN CASE WHEN EXISTS(SELECT 1 FROM terminals t WHERE t.license_id=licenses.id AND t.status!='INACTIVE') THEN 'ACTIVE' ELSE 'AVAILABLE' END ELSE status END WHERE id=?`,
            [type, from, until, type === 'TRIAL' ? until : null, stamp, l.id]);
          await ctx.audit(ctx.db, req.session.user.id, l.customer_id, 'LICENSE', l.id, 'LICENSE_VALIDITY_CHANGED', null,
            {organizationId:org.id, licenseNumber:l.license_number, previous:{type:l.license_type,from:l.valid_from,until:l.valid_until,expiresAt:l.expires_at}, type, validFrom:from, validUntil:until});
        }
        return selected.length;
      });
      return ctx.ok(res, {updated:count});
    } catch (error) { return ctx.fail(res, error.statusCode || 500, 'VALIDITY_UPDATE_FAILED', error.message); }
  });
  }
  return { registerLicenseValidity };
};

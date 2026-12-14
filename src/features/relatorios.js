// Relatórios e indicadores.
// Funções que antes ficavam dentro de createApp. ctx dá acesso às demais variáveis e funções de createApp.
module.exports = function create(ctx) {
  function reportBoundary(value, end = false) {
    if (!value) return null;
    const parsed = String(value).length === 10 ? new Date(`${value}T${end ? '23:59:59.999' : '00:00:00.000'}Z`) : new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  async function analyticsForOrganization(orgId = null) {
    const scopeOrganization = orgId ? await ctx.get(ctx.db, 'SELECT parent_organization_id FROM organizations WHERE id=?', [orgId]) : null;
    const licenseScopeColumn = scopeOrganization?.parent_organization_id ? 'allocated_organization_id' : 'owner_organization_id';
    const terminalWhere = orgId ? 'WHERE t.organization_id=?' : 'WHERE 1=1'; const licenseWhere = orgId ? `WHERE l.${licenseScopeColumn}=?` : 'WHERE 1=1';
    const summary = await ctx.get(ctx.db, `SELECT
      (SELECT COUNT(*) FROM playlists p ${orgId ? 'WHERE p.organization_id=?' : ''}) AS playlists,
      (SELECT COUNT(*) FROM terminals t ${terminalWhere}) AS terminals,
      (SELECT COUNT(*) FROM terminals t ${terminalWhere} AND t.status='ACTIVE') AS active_terminals,
      (SELECT COUNT(*) FROM terminals t LEFT JOIN devices d ON d.terminal_id=t.id ${terminalWhere} AND t.status='ACTIVE' AND d.last_seen_at > ${orgId ? '?' : "''"}) AS online_terminals,
      (SELECT COUNT(*) FROM terminals t ${terminalWhere} AND t.latitude IS NOT NULL AND t.longitude IS NOT NULL) AS located_terminals,
      (SELECT COUNT(*) FROM licenses l ${licenseWhere}) AS licenses,
      (SELECT COUNT(*) FROM licenses l ${licenseWhere} AND l.status='ACTIVE') AS used_licenses,
      (SELECT COUNT(*) FROM licenses l ${licenseWhere} AND l.status='AVAILABLE') AS available_licenses`, orgId ? [orgId, orgId, orgId, orgId, new Date(Date.now() - ctx.CONNECTION_WINDOW_MS).toISOString(), orgId, orgId, orgId, orgId] : []);
    const organizations = await ctx.all(ctx.db, `WITH RECURSIVE scope(id) AS (
      SELECT id FROM organizations WHERE (? IS NULL AND parent_organization_id IS NULL) OR id=?
      UNION ALL SELECT child.id FROM organizations child JOIN scope parent ON child.parent_organization_id=parent.id
    ) SELECT o.id,o.name,
      COUNT(DISTINCT CASE WHEN l.owner_organization_id=o.id OR l.allocated_organization_id=o.id THEN l.id END) AS licenses,
      COUNT(DISTINCT CASE WHEN l.status='ACTIVE' AND (l.owner_organization_id=o.id OR l.allocated_organization_id=o.id) THEN l.id END) AS used_licenses,
      COUNT(DISTINCT CASE WHEN t.status='ACTIVE' THEN t.id END) AS active_terminals,
      COUNT(DISTINCT CASE WHEN t.status='ACTIVE' AND d.last_seen_at > ? THEN t.id END) AS online_terminals
      FROM organizations o LEFT JOIN licenses l ON (l.owner_organization_id=o.id OR l.allocated_organization_id=o.id)
      LEFT JOIN terminals t ON t.organization_id=o.id LEFT JOIN devices d ON d.terminal_id=t.id
      WHERE o.type IN ('CUSTOMER','LINKED') AND o.id IN (SELECT id FROM scope) GROUP BY o.id ORDER BY o.name COLLATE NOCASE`, [orgId, orgId, new Date(Date.now() - ctx.CONNECTION_WINDOW_MS).toISOString()]);
    return { summary, organizations };
  }

  return { reportBoundary, analyticsForOrganization };
};

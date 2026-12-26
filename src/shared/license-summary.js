const licenseAvailability = "l.status='AVAILABLE' AND (l.valid_from IS NULL OR l.valid_from<=?) AND (l.valid_until IS NULL OR l.valid_until>?) AND (l.expires_at IS NULL OR l.expires_at>?)";

// A root's contracted total includes its transfers. Only licenses still allocated
// to that root can be distributed again.
async function organizationLicenseSummary(ctx, organization, { individual = false } = {}) {
  const root = !organization.parent_organization_id;
  const column = root && !individual ? 'owner_organization_id' : 'allocated_organization_id';
  const now = ctx.nowIso();
  return ctx.get(ctx.db, `SELECT COUNT(*) AS total_licenses,
    COUNT(CASE WHEN l.status='ACTIVE' THEN 1 END) AS used_licenses,
    COUNT(CASE WHEN l.allocated_organization_id=? AND ${licenseAvailability} THEN 1 END) AS available_licenses,
    COUNT(CASE WHEN l.allocated_organization_id<>? THEN 1 END) AS distributed_licenses,
    COUNT(CASE WHEN l.status='SUSPENDED' THEN 1 END) AS suspended_licenses,
    COUNT(CASE WHEN l.status='EXPIRED' THEN 1 END) AS expired_licenses
    FROM licenses l WHERE l.${column}=?`,
    [organization.id,now,now,now,organization.id,organization.id]);
}
module.exports = { organizationLicenseSummary };

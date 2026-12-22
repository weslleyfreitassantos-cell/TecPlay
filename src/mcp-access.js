'use strict';
const { get, all } = require('./db');

// Resolve current privileges on every request. Only an ADMIN membership extends
// to descendants. An EDITOR membership applies to its own organization.
async function principal(db, userId) {
  const user = userId && await get(db, "SELECT id,role,customer_id FROM users WHERE id=? AND status='ACTIVE' AND deleted_at IS NULL", [userId]);
  if (!user) return null;
  if (user.role === 'SUPER_ADMIN') return { ...user, access: 'SUPER_ADMIN' };
  if (user.role !== 'TENANT_ADMIN' || !user.customer_id) return null;
  const customer = await get(db, "SELECT id FROM customers WHERE id=? AND status='ACTIVE'", [user.customer_id]);
  return customer ? user : null;
}

async function organizationRole(db, user, orgId) {
  if (!user) return null;
  const active = await get(db, `WITH RECURSIVE ancestors(id,parent_organization_id,status) AS (
    SELECT id,parent_organization_id,status FROM organizations WHERE id=?
    UNION SELECT o.id,o.parent_organization_id,o.status FROM organizations o JOIN ancestors a ON o.id=a.parent_organization_id
  ) SELECT COUNT(*) AS total, SUM(CASE WHEN status!='ACTIVE' THEN 1 ELSE 0 END) AS blocked FROM ancestors`, [orgId]);
  if (!active?.total || active.blocked) return null;
  if (user.role === 'SUPER_ADMIN') return 'SUPER_ADMIN';
  const row = await get(db, `WITH RECURSIVE ancestors(id,parent_organization_id) AS (
    SELECT id,parent_organization_id FROM organizations WHERE id=?
    UNION SELECT o.id,o.parent_organization_id FROM organizations o JOIN ancestors a ON o.id=a.parent_organization_id
  ) SELECT m.role FROM memberships m JOIN ancestors a ON a.id=m.organization_id
    WHERE m.user_id=? AND (m.organization_id=? OR m.role='ADMIN')
    ORDER BY CASE m.role WHEN 'ADMIN' THEN 0 WHEN 'EDITOR' THEN 1 ELSE 2 END LIMIT 1`, [orgId, user.id, orgId]);
  return row?.role || null;
}

async function permission(db, role, orgId, key) {
  if (role === 'SUPER_ADMIN') return true;
  if (!['ADMIN','EDITOR'].includes(role)) return false;
  const row = await get(db, 'SELECT enabled FROM organization_permissions WHERE organization_id=? AND permission=?', [orgId, key]);
  return !!row?.enabled;
}

async function visibleOrganizations(db, user, rootId, global) {
  if (global && user?.role === 'SUPER_ADMIN') {
    const rows = await all(db, "SELECT id,name,parent_organization_id,type,status FROM organizations WHERE type IN ('CUSTOMER','LINKED') AND status='ACTIVE' ORDER BY name");
    const result = [];
    for (const row of rows) if (await organizationRole(db, user, row.id)) result.push(row);
    return result;
  }
  const rows = await all(db, `WITH RECURSIVE tree(id,name,parent_organization_id,type) AS (
    SELECT id,name,parent_organization_id,type FROM organizations WHERE id=? AND status='ACTIVE'
    UNION SELECT o.id,o.name,o.parent_organization_id,o.type FROM organizations o JOIN tree t ON o.parent_organization_id=t.id WHERE o.status='ACTIVE'
  ) SELECT * FROM tree ORDER BY name`, [rootId]);
  const result = [];
  for (const row of rows) if (await organizationRole(db, user, row.id))
    result.push({ ...row, parent_organization_id: row.id === rootId ? null : row.parent_organization_id });
  return result;
}
module.exports = { principal, organizationRole, permission, visibleOrganizations };

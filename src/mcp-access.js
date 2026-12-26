'use strict';
const { get, all } = require('./db');

// Resolve current privileges on every request. Only an ADMIN membership extends
// to descendants. An EDITOR membership applies to its own organization.
// Commercial profiles (ADVERTISER / PARTNER) are scoped to their own organization with read-only access.
async function principal(db, userId) {
  const user = userId && await get(db, "SELECT id,name,email,role,customer_id,organization_id FROM users WHERE id=? AND status='ACTIVE' AND deleted_at IS NULL", [userId]);
  if (!user) return null;
  if (user.role === 'SUPER_ADMIN') return { ...user, access: 'SUPER_ADMIN', commercialProfile: null };
  if (user.role !== 'TENANT_ADMIN' || !user.customer_id) return null;
  const customer = await get(db, "SELECT id FROM customers WHERE id=? AND status='ACTIVE'", [user.customer_id]);
  if (!customer) return null;
  let commercialProfile = null;
  try {
    commercialProfile = await get(db, "SELECT id,organization_id,profile_type,display_name FROM commercial_profiles WHERE user_id=? AND status='ACTIVE' LIMIT 1", [user.id]) || null;
  } catch (_) {
    commercialProfile = null;
  }
  return { ...user, access: commercialProfile ? commercialProfile.profile_type : 'TENANT', commercialProfile };
}

async function organizationRole(db, user, orgId) {
  if (!user || !orgId) return null;
  const active = await get(db, `WITH RECURSIVE ancestors(id,parent_organization_id,status) AS (
    SELECT id,parent_organization_id,status FROM organizations WHERE id=?
    UNION SELECT o.id,o.parent_organization_id,o.status FROM organizations o JOIN ancestors a ON o.id=a.parent_organization_id
  ) SELECT COUNT(*) AS total, SUM(CASE WHEN status!='ACTIVE' THEN 1 ELSE 0 END) AS blocked FROM ancestors`, [orgId]);
  if (!active?.total || active.blocked) return null;
  if (user.role === 'SUPER_ADMIN') return 'SUPER_ADMIN';
  if (user.commercialProfile) {
    return user.commercialProfile.organization_id === orgId ? user.commercialProfile.profile_type : null;
  }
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
  if (['ADVERTISER', 'PARTNER'].includes(role)) {
    return ['playlists.view', 'reports.view', 'content.view'].includes(key);
  }
  if (!['ADMIN', 'EDITOR'].includes(role)) return false;
  const row = await get(db, 'SELECT enabled FROM organization_permissions WHERE organization_id=? AND permission=?', [orgId, key]);
  return !!row?.enabled;
}

async function visibleOrganizations(db, user, rootId, global) {
  if (!user) return [];
  if ((global || !rootId) && user.role === 'SUPER_ADMIN') {
    const rows = await all(db, "SELECT id,name,parent_organization_id,type,status FROM organizations WHERE type IN ('CUSTOMER','LINKED') AND status='ACTIVE' ORDER BY name");
    const result = [];
    for (const row of rows) {
      const r = await organizationRole(db, user, row.id);
      if (r) result.push({ ...row, role: r });
    }
    return result;
  }
  if (!rootId) {
    if (user.commercialProfile) {
      const org = await get(db, "SELECT id,name,parent_organization_id,type,status FROM organizations WHERE id=? AND status='ACTIVE'", [user.commercialProfile.organization_id]);
      if (!org) return [];
      const r = await organizationRole(db, user, org.id);
      return r ? [{ ...org, parent_organization_id: null, role: r }] : [];
    }
    const memberships = await all(db, `SELECT m.organization_id, m.role FROM memberships m
      JOIN organizations o ON o.id=m.organization_id
      WHERE m.user_id=? AND o.status='ACTIVE'`, [user.id]);
    const byId = new Map();
    for (const m of memberships) {
      if (m.role === 'ADMIN') {
        const tree = await all(db, `WITH RECURSIVE tree(id,name,parent_organization_id,type) AS (
          SELECT id,name,parent_organization_id,type FROM organizations WHERE id=? AND status='ACTIVE'
          UNION SELECT o.id,o.name,o.parent_organization_id,o.type FROM organizations o JOIN tree t ON o.parent_organization_id=t.id WHERE o.status='ACTIVE'
        ) SELECT * FROM tree ORDER BY name`, [m.organization_id]);
        for (const row of tree) {
          const r = await organizationRole(db, user, row.id);
          if (r && !byId.has(row.id)) byId.set(row.id, { ...row, role: r });
        }
      } else {
        const row = await get(db, "SELECT id,name,parent_organization_id,type FROM organizations WHERE id=? AND status='ACTIVE'", [m.organization_id]);
        const r = row && await organizationRole(db, user, row.id);
        if (r && !byId.has(row.id)) byId.set(row.id, { ...row, role: r });
      }
    }
    return [...byId.values()].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }
  const rows = await all(db, `WITH RECURSIVE tree(id,name,parent_organization_id,type) AS (
    SELECT id,name,parent_organization_id,type FROM organizations WHERE id=? AND status='ACTIVE'
    UNION SELECT o.id,o.name,o.parent_organization_id,o.type FROM organizations o JOIN tree t ON o.parent_organization_id=t.id WHERE o.status='ACTIVE'
  ) SELECT * FROM tree ORDER BY name`, [rootId]);
  const result = [];
  for (const row of rows) {
    const r = await organizationRole(db, user, row.id);
    if (r) result.push({ ...row, parent_organization_id: row.id === rootId ? null : row.parent_organization_id, role: r });
  }
  return result;
}

async function userCapabilities(db, user) {
  if (!user) return null;
  const isSuperAdmin = user.role === 'SUPER_ADMIN';
  const isCommercial = Boolean(user.commercialProfile);
  const organizations = await visibleOrganizations(db, user, null, isSuperAdmin);
  let canRead = isSuperAdmin || isCommercial;
  let canWrite = isSuperAdmin;
  let canPublish = isSuperAdmin;
  let canInsights = isSuperAdmin;
  let canDeviceCommand = isSuperAdmin;
  let canManageOrgs = isSuperAdmin;

  if (!isSuperAdmin) {
    for (const org of organizations) {
      const r = org.role;
      if (['ADMIN', 'EDITOR'].includes(r)) {
        if (await permission(db, r, org.id, 'playlists.view')) canRead = true;
        if (await permission(db, r, org.id, 'playlists.manage')) canWrite = true;
        if (await permission(db, r, org.id, 'playlists.manage') && await permission(db, r, org.id, 'terminals.view')) canPublish = true;
        if (await permission(db, r, org.id, 'reports.view')) canInsights = true;
      } else if (['ADVERTISER', 'PARTNER'].includes(r)) {
        canRead = true;
        canInsights = true;
      }
      if (r === 'ADMIN') {
        canManageOrgs = true;
        if (await permission(db, r, org.id, 'terminals.view')) canDeviceCommand = true;
      }
    }
  }
  return {
    role: isSuperAdmin ? 'SUPER_ADMIN' : (isCommercial ? user.commercialProfile.profile_type : (canManageOrgs ? 'ADMIN' : 'EDITOR')),
    isSuperAdmin,
    isCommercial,
    organizations,
    canRead,
    canWrite,
    canPublish,
    canInsights,
    canDeviceCommand,
    canManageOrgs
  };
}

module.exports = { principal, organizationRole, permission, visibleOrganizations, userCapabilities };

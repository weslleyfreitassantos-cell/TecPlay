// Auditoria e middlewares de acesso (login, papel, empresa, permissão).
const { get, nowIso, run } = require('../db');
const { clean, fail, clearTabSession } = require('./http');

const AUDIT_ACTION_GROUPS = Object.freeze({
  insertions: ['CUSTOMER_CREATED', 'LICENSE_CREATED', 'LICENSE_ALLOCATED', 'MEMBERSHIP_CREATED', 'ORGANIZATION_CREATED', 'TERMINAL_CREATED', 'DEVICE_ACTIVATED', 'ACTIVATION_REQUEST_CREATED', 'MEDIA_ASSET_UPLOADED', 'PLAYLIST_CREATED', 'WHITE_LABEL_ASSET_UPLOADED', 'ANDROID_BUILD_QUEUED'],
  updates: ['CUSTOMER_UPDATED', 'MEMBERSHIP_UPDATED', 'PLAYLIST_UPDATED', 'TERMINAL_LOCATION_UPDATED', 'TERMINAL_PLAYLIST_ASSIGNED', 'TERMINAL_PLAYLIST_UNASSIGNED', 'PERMISSION_CHANGED', 'ENTITLEMENT_ENABLED', 'DEVICE_REPLACED', 'WHITE_LABEL_UPDATED'],
  deletions: ['LICENSE_UNALLOCATED', 'PLAYLIST_DELETED', 'MEDIA_ASSET_DELETED', 'ANDROID_BUILD_DELETED', 'DEVICE_REVOKED'],
  disablements: ['CUSTOMER_SUSPENDED', 'LICENSE_SUSPENDED', 'LICENSE_BULK_SUSPENDED', 'ENTITLEMENT_DISABLED', 'LICENSE_EXPIRED', 'TERMINAL_DEACTIVATED'],
  activations: ['CUSTOMER_REACTIVATED', 'LICENSE_REACTIVATED', 'LICENSE_BULK_REACTIVATED', 'DEVICE_ACTIVATED', 'DEVICE_REACTIVATED', 'TERMINAL_CREATED', 'TERMINAL_REACTIVATED'],
  licenses: ['LICENSE_ISSUED_TO_ORGANIZATION', 'LICENSE_DISTRIBUTION_CHANGED', 'LICENSE_QUANTITY_ADJUSTED', 'LICENSE_DELETED', 'LICENSE_CREATED', 'LICENSE_ALLOCATED', 'LICENSE_UNALLOCATED', 'LICENSE_SUSPENDED', 'LICENSE_REACTIVATED', 'LICENSE_BULK_SUSPENDED', 'LICENSE_BULK_REACTIVATED', 'LICENSE_BULK_VALIDITY_UPDATED', 'LICENSE_EXPIRED'],
  users: ['MEMBERSHIP_CREATED', 'MEMBERSHIP_UPDATED'],
  content: ['MEDIA_ASSET_UPLOADED', 'MEDIA_ASSET_IMPORTED', 'MEDIA_ASSET_DELETED', 'PLAYLIST_CREATED', 'PLAYLIST_UPDATED', 'PLAYLIST_DELETED', 'TERMINAL_PLAYLIST_ASSIGNED', 'TERMINAL_PLAYLIST_UNASSIGNED'],
  personalization: ['WHITE_LABEL_UPDATED', 'WHITE_LABEL_ASSET_UPLOADED', 'WHITE_LABEL_LOGO_BACKGROUND_REMOVED', 'WHITE_LABEL_LOGO_ORIGINAL_RESTORED', 'WHITE_LABEL_RESTORED_DEFAULT', 'WHITE_LABEL_ASSET_DERIVED', 'ANDROID_BUILD_QUEUED', 'ANDROID_BUILD_DELETED', 'ANDROID_APK_DOWNLOADED', 'ANDROID_APK_LINK_CREATED']
});

async function audit(db, actorUserId, customerId, entityType, entityId, action, reason, metadata = {}) {
  await run(db, `INSERT INTO audit_logs
    (actor_user_id, customer_id, entity_type, entity_id, action, reason, metadata, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  [actorUserId || null, customerId || null, entityType, entityId, action, reason || null, JSON.stringify(metadata), nowIso()]);
}

function requireAuth(req, res, next) {
  if (!req.session.user) return fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.');
  next();
}
async function validateSession(req, res, next) {
  const sessionUser = req.session?.user;
  if (!sessionUser) return next();
  const publicRequest = req.path === '/' || req.path === '/index.html' || req.path === '/app.js'
    || (!req.path.startsWith('/api/') && ['GET', 'HEAD'].includes(req.method))
    || ['/api/auth/login', '/api/auth/register', '/api/auth/set-password', '/api/auth/password-reset/request',
      '/api/auth/password-reset/complete', '/api/auth/password-reset/validate', '/api/auth/password-reset/branding',
      '/api/auth/organization-for-host'].includes(req.path)
    || req.path.startsWith('/api/auth/google/');
  if (req.path === '/api/auth/logout' || req.path.startsWith('/api/auth/google/')) return next();
  const db = req.app.locals.db;
  const user = await get(db, 'SELECT id, role, status, customer_id, session_version, deleted_at FROM users WHERE id=?', [sessionUser.id]);
  let organizationSuspended = false;
  // Conta excluída (exclusão recuperável da main #286) perde a sessão na hora.
  let valid = Boolean(user && !user.deleted_at && user.status === 'ACTIVE' && user.role === sessionUser.role
    && Number(user.session_version || 0) === Number(sessionUser.sessionVersion || 0));
  if (valid && user.role === 'TENANT_ADMIN') {
    if (!sessionUser.customerId || sessionUser.customerId !== user.customer_id) valid = false;
    if (valid && sessionUser.organizationRootId) {
      const root = await get(db, `SELECT m.role FROM memberships m JOIN organizations o ON o.id=m.organization_id
        WHERE m.user_id=? AND m.organization_id=? AND m.role='ADMIN' AND o.type='CUSTOMER' AND o.parent_organization_id IS NULL AND o.status='ACTIVE'`,
      [user.id, sessionUser.organizationRootId]);
      const selected = await get(db, `WITH RECURSIVE tree(id,status) AS (
        SELECT id,status FROM organizations WHERE id=?
        UNION ALL SELECT child.id,child.status FROM organizations child JOIN tree parent ON child.parent_organization_id=parent.id
      ) SELECT id,status FROM tree WHERE id=?`, [sessionUser.organizationRootId, sessionUser.organizationId]);
      organizationSuspended = Boolean(root && selected && selected.status !== 'ACTIVE');
      valid = Boolean(root && selected && selected.status === 'ACTIVE' && sessionUser.organizationRole === root.role);
    } else if (valid && sessionUser.organizationId) {
      const membership = await get(db, `SELECT m.role,o.status FROM memberships m JOIN organizations o ON o.id=m.organization_id
        WHERE m.user_id=? AND m.organization_id=?`, [user.id, sessionUser.organizationId]);
      organizationSuspended = Boolean(membership && membership.status !== 'ACTIVE');
      valid = Boolean(membership && membership.status === 'ACTIVE' && membership.role === sessionUser.organizationRole);
      if (valid && sessionUser.commercialProfile?.id) {
        const cp = await get(db, "SELECT status FROM commercial_profiles WHERE id=? AND user_id=? AND organization_id=?", [sessionUser.commercialProfile.id, user.id, sessionUser.organizationId]);
        if (!cp || cp.status !== 'ACTIVE') valid = false;
      }
    } else if (valid) {
      const customer = await get(db, 'SELECT status FROM customers WHERE id=?', [user.customer_id]);
      organizationSuspended = Boolean(customer && customer.status !== 'ACTIVE');
      valid = Boolean(customer && customer.status === 'ACTIVE');
    }
  }
  if (valid) return next();
  if (publicRequest) return clearTabSession(req, next);
  return clearTabSession(req, () => {
    if (req.path === '/api/auth/me') {
      if (!user || user.deleted_at) return fail(res, 401, 'AUTH_REQUIRED', 'Sessão expirada.');
      return res.json({ success: true, user: null });
    }
    return fail(res, organizationSuspended ? 403 : 401, organizationSuspended ? 'ORGANIZATION_SUSPENDED' : 'AUTH_REQUIRED', organizationSuspended ? 'O acesso desta empresa está suspenso.' : 'Sessão expirada.');
  });
}
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session.user) return fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.');
    if (!roles.includes(req.session.user.role)) return fail(res, 403, 'FORBIDDEN', 'Você não tem permissão para esta ação.');
    next();
  };
}
function tenantId(req) { return req.screenScope?.customerId || req.session.user?.customerId || null; }
function organizationId(req) { return req.screenScope?.organizationId || req.session.user?.organizationId || (req.session.user?.customerId ? `customer-${req.session.user.customerId}` : null); }
async function sessionOrganization(db, user, sessionUser) {
  const membership = await get(db, 'SELECT organization_id, role FROM memberships WHERE user_id = ? ORDER BY created_at LIMIT 1', [user.id]);
  let effectiveOrganizationId = membership?.organization_id || user.organization_id || null;
  const rootId = sessionUser?.organizationRootId || null;
  if (rootId && sessionUser?.organizationRootId && sessionUser.organizationId) {
    const selected = await get(db, `WITH RECURSIVE tree(id,name,type) AS (SELECT id,name,type FROM organizations WHERE id=? UNION ALL SELECT o.id,o.name,o.type FROM organizations o JOIN tree t ON o.parent_organization_id=t.id) SELECT id,name,type FROM tree WHERE id=?`, [rootId, sessionUser.organizationId]);
    if (selected) effectiveOrganizationId = selected.id;
  }
  const organization = effectiveOrganizationId ? await get(db, 'SELECT name, type FROM organizations WHERE id=?', [effectiveOrganizationId]) : null;
  return { membership, effectiveOrganizationId, organization, organizationRootId: rootId };
}
async function isSuspendedOrganizationAccess(db, orgId, customerId) {
  if (orgId) {
    const blocked = await get(db, `WITH RECURSIVE ancestors(id,parent_organization_id,status) AS (
      SELECT id,parent_organization_id,status FROM organizations WHERE id=?
      UNION ALL SELECT o.id,o.parent_organization_id,o.status FROM organizations o JOIN ancestors a ON o.id=a.parent_organization_id
    ) SELECT id FROM ancestors WHERE status!='ACTIVE' LIMIT 1`, [orgId]);
    if (blocked) return true;
  }
  if (customerId) {
    const customer = await get(db, 'SELECT status FROM customers WHERE id = ?', [customerId]);
    if (customer && customer.status !== 'ACTIVE') return true;
  }
  return false;
}
function suspendedOrganizationResponse(res) {
  return fail(res, 403, 'ORGANIZATION_SUSPENDED', 'Esta empresa está suspensa. Procure a administração para obter ajuda.');
}
async function requireActiveOrganization(req, res) {
  if (await isSuspendedOrganizationAccess(req.app.locals.db, req.session.user?.organizationId, req.session.user?.customerId)) {
    suspendedOrganizationResponse(res);
    return false;
  }
  return true;
}
async function requireTenant(req, res, next) {
  if (!req.session.user) return fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.');
  if (req.session.user.role !== 'TENANT_ADMIN' || !tenantId(req)) return fail(res, 403, 'TENANT_REQUIRED', 'Esta área exige um administrador da empresa.');
  if (!await requireActiveOrganization(req, res)) return;
  next();
}
function requireOrganizationRole(...roles) {
  return async (req, res, next) => {
    if (!req.session.user) return fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.');
    if (!await requireActiveOrganization(req, res)) return;
    const role = req.session.user.organizationRole || (req.session.user.role === 'TENANT_ADMIN' ? 'ADMIN' : null);
    if (!req.session.user.organizationId || (roles.length && !roles.includes(role))) return fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'Você não tem acesso a esta empresa.');
    next();
  };
}
async function requireTenantOrganizationAdmin(req, res, next) {
  if (!req.session.user) return fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.');
  if (req.session.user.role !== 'TENANT_ADMIN') return fail(res, 403, 'FORBIDDEN', 'Esta área é exclusiva de administradores de empresa.');
  const role = req.session.user.organizationRole || 'ADMIN';
  if (role !== 'ADMIN') return fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'Somente um administrador da empresa pode acessar estas configurações.');
  if (!await requireActiveOrganization(req, res)) return;
  const ownerRootId = req.session.user.customerId ? `customer-${req.session.user.customerId}` : null;
  const org = ownerRootId && await get(req.app.locals.db, `WITH RECURSIVE owned_tree(id) AS (
      SELECT id FROM organizations WHERE id=? AND type='CUSTOMER' AND parent_organization_id IS NULL
      UNION ALL
      SELECT child.id FROM organizations child JOIN owned_tree parent ON child.parent_organization_id=parent.id
      WHERE child.status='ACTIVE'
    )
    SELECT organization.* FROM organizations organization JOIN owned_tree ON owned_tree.id=organization.id
    WHERE organization.id=? AND organization.type IN ('CUSTOMER','LINKED') AND organization.status='ACTIVE'`, [ownerRootId, organizationId(req)]);
  if (!org) return fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'A empresa ativa não pertence à conta deste usuário.');
  req.whiteLabelOrganization = org;
  req.organizationOwnerRootId = ownerRootId;
  next();
}
function requirePermission(permission) { return async (req, res, next) => { if (req.session.user?.role === 'SUPER_ADMIN') return next(); const org = req.session.user?.organizationId; const row = org && await get(req.app.locals.db, 'SELECT enabled FROM organization_permissions WHERE organization_id = ? AND permission = ?', [org, permission]); if (!row?.enabled) return fail(res, 403, 'PERMISSION_DENIED', 'Permissão insuficiente.'); next(); }; }
function requireManageableOrganization(db, parameter = 'orgId') { return async (req, res, next) => { if (!req.session.user) return fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.'); if (req.session.user.role === 'SUPER_ADMIN') return next(); const target = clean(req.params[parameter], 80); const root = organizationId(req); const row = await get(db, `WITH RECURSIVE tree(id) AS (SELECT id FROM organizations WHERE id=? UNION ALL SELECT o.id FROM organizations o JOIN tree t ON o.parent_organization_id=t.id) SELECT id FROM tree WHERE id=?`, [root, target]); if (!row || target === root) return fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'Empresa fora do escopo administrável.'); next(); }; }
function requireManageableOrganizationAdmin(db, parameter = 'orgId') { return (req, res, next) => { if (!req.session.user) return fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.'); if (req.session.user.role !== 'SUPER_ADMIN' && req.session.user.organizationRole !== 'ADMIN') return fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'Somente o administrador pode gerenciar usuários da empresa.'); return requireManageableOrganization(db, parameter)(req, res, next); }; }

module.exports = { AUDIT_ACTION_GROUPS, audit, requireAuth, validateSession, requireRole, tenantId, organizationId, sessionOrganization, isSuspendedOrganizationAccess, suspendedOrganizationResponse, requireActiveOrganization, requireTenant, requireOrganizationRole, requireTenantOrganizationAdmin, requirePermission, requireManageableOrganization, requireManageableOrganizationAdmin };

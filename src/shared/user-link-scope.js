const { get, all } = require('../db');
const { fail } = require('./http');

async function userLinkScope(req, res) {
  const session = req.session.user;
  if (!session) { fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.'); return null; }
  const target = session.organizationId;
  const root = session.customerId && `customer-${session.customerId}`;
  const scope = root && target && await get(req.app.locals.db, `WITH RECURSIVE tree(id) AS (
    SELECT id FROM organizations WHERE id=? AND type='CUSTOMER' AND parent_organization_id IS NULL AND status='ACTIVE'
    UNION ALL SELECT o.id FROM organizations o JOIN tree t ON o.parent_organization_id=t.id WHERE o.status='ACTIVE'
  ) SELECT id FROM tree WHERE id=?`, [root, target]);
  const admin = scope && session.role === 'TENANT_ADMIN' && await get(req.app.locals.db,
    `SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.user_id=? AND m.organization_id=? AND m.role='ADMIN' AND u.status='ACTIVE' AND u.customer_id=?`, [session.id, root, session.customerId]);
  if (!admin || session.organizationRole !== 'ADMIN') { fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'Somente o administrador pode gerenciar usuários da empresa.'); return null; }
  return { root, target, customerId: session.customerId };
}

async function organizationLinkScope(db, target) {
  const root = await get(db, `WITH RECURSIVE ancestors(id,parent_organization_id,type,status) AS (
    SELECT id,parent_organization_id,type,status FROM organizations WHERE id=? AND status='ACTIVE'
    UNION ALL SELECT o.id,o.parent_organization_id,o.type,o.status FROM organizations o
      JOIN ancestors a ON a.parent_organization_id=o.id WHERE o.status='ACTIVE'
  ) SELECT id FROM ancestors WHERE type='CUSTOMER' AND parent_organization_id IS NULL`, [target]);
  if (!root || !root.id.startsWith('customer-')) return null;
  return { root: root.id, target, customerId: root.id.slice('customer-'.length) };
}

async function branchUsers(db, scope) {
  const users = await all(db, `WITH RECURSIVE tree(id) AS (
    SELECT id FROM organizations WHERE id=? AND status='ACTIVE'
    UNION ALL SELECT o.id FROM organizations o JOIN tree t ON o.parent_organization_id=t.id WHERE o.status='ACTIVE'
  ) SELECT u.id,u.name,u.email,u.avatar_data,json_group_array(DISTINCT o.name) AS organization_names FROM users u JOIN memberships m ON m.user_id=u.id
    JOIN organizations o ON o.id=m.organization_id
    JOIN tree t ON t.id=m.organization_id WHERE u.customer_id=? AND u.role='TENANT_ADMIN' AND u.status='ACTIVE' AND u.deleted_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM memberships existing WHERE existing.user_id=u.id AND existing.organization_id=?)
    GROUP BY u.id ORDER BY u.name COLLATE NOCASE`, [scope.root, scope.customerId, scope.target]);
  return users.map(user=>({...user,organization_names:JSON.parse(user.organization_names || '[]')}));
}
async function userCompanyLabels(db, users, target) {
  const scope=await organizationLinkScope(db,target);
  if(!scope || !users.length)return users;
  const memberships=await all(db, `WITH RECURSIVE tree(id) AS (
    SELECT id FROM organizations WHERE id=?
    UNION ALL SELECT o.id FROM organizations o JOIN tree t ON o.parent_organization_id=t.id
  ) SELECT m.user_id,o.name FROM memberships m JOIN organizations o ON o.id=m.organization_id
    JOIN tree t ON t.id=o.id ORDER BY o.name COLLATE NOCASE`, [scope.root]);
  const names=new Map();
  for(const membership of memberships){
    if(!names.has(membership.user_id))names.set(membership.user_id,[]);
    names.get(membership.user_id).push(membership.name);
  }
  return users.map(user=>({...user,company_names:names.get(user.id)||[]}));
}
module.exports = { userLinkScope, organizationLinkScope, branchUsers, userCompanyLabels };

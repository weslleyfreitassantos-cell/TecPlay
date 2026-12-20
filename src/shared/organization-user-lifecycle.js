const { userCompanyLabels } = require('./user-link-scope');

async function listOrganizationUsers(ctx, organizationId, status) {
  const deleted = status === 'DELETED';
  const users = await ctx.all(ctx.db, deleted
    ? `SELECT u.id,u.name,u.email,u.avatar_data,'DELETED' AS status,m.role,m.created_at
       FROM deleted_memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=?
       UNION
       SELECT u.id,u.name,u.email,u.avatar_data,'DELETED' AS status,m.role,m.created_at
       FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=? AND u.deleted_at IS NOT NULL
       ORDER BY name`
    : `SELECT u.id,u.name,u.email,u.avatar_data,u.status,m.role,m.created_at FROM memberships m
       JOIN users u ON u.id=m.user_id WHERE m.organization_id=? AND u.deleted_at IS NULL
       AND (? NOT IN ('ACTIVE','SUSPENDED') OR u.status=?) ORDER BY u.name`,
    deleted ? [organizationId,organizationId] : [organizationId,status,status]);
  return userCompanyLabels(ctx.db, users, organizationId);
}

async function restoreOrganizationUser(ctx, req, res, organizationId, userId) {
  const archived = await ctx.get(ctx.db, 'SELECT * FROM deleted_memberships WHERE user_id=? AND organization_id=?', [userId,organizationId]);
  const user = await ctx.get(ctx.db, 'SELECT * FROM users WHERE id=?', [userId]);
  if (!user || (!archived && !user.deleted_at)) return ctx.fail(res,404,'USER_NOT_DELETED','Usuário excluído não encontrado.');
  if (!archived) {
    const membership = await ctx.get(ctx.db, 'SELECT role FROM memberships WHERE user_id=? AND organization_id=?', [userId,organizationId]);
    const count = await ctx.get(ctx.db, 'SELECT COUNT(*) AS total FROM memberships WHERE user_id=?', [userId]);
    if (!membership || Number(count.total) !== 1 || user.role === 'SUPER_ADMIN') return ctx.fail(res,403,'GLOBAL_RESTORE_REQUIRED','Peça ao administrador geral para restaurar esta conta.');
  } else if (user.deleted_at && !archived.account_deleted) {
    return ctx.fail(res,403,'GLOBAL_RESTORE_REQUIRED','Peça ao administrador geral para restaurar esta conta.');
  }
  await ctx.withTransaction(ctx.db, async () => {
    if (archived) {
      await ctx.run(ctx.db, 'INSERT OR IGNORE INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)', [userId,organizationId,archived.role,archived.created_at]);
      await ctx.run(ctx.db, 'DELETE FROM deleted_memberships WHERE user_id=? AND organization_id=?', [userId,organizationId]);
    }
    if (user.deleted_at) await ctx.run(ctx.db, 'UPDATE users SET status=?,deleted_at=NULL,status_before_delete=NULL,updated_at=? WHERE id=?', [user.status_before_delete === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',ctx.nowIso(),userId]);
    await ctx.audit(ctx.db,req.session.user.id,user.customer_id,'MEMBERSHIP',userId,'MEMBERSHIP_RESTORED',null,{organizationId});
  });
  return ctx.ok(res,{restored:true});
}
module.exports = { listOrganizationUsers, restoreOrganizationUser };

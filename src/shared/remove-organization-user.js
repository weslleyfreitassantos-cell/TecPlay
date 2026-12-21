// Remove the selected access and delete an account only when no memberships remain.
async function removeOrganizationUser(ctx, { userId, organizationId, actorId, customerId }) {
  return ctx.withTransaction(ctx.db, async () => {
    const member = await ctx.get(ctx.db, 'SELECT * FROM memberships WHERE user_id=? AND organization_id=?', [userId, organizationId]);
    if (!member) return { removed: false, deleted: false };
    const stamp = ctx.nowIso();
    await ctx.run(ctx.db, 'INSERT OR REPLACE INTO deleted_memberships(user_id,organization_id,role,created_at,deleted_at,account_deleted) VALUES(?,?,?,?,?,0)', [userId, organizationId, member.role, member.created_at, stamp]);
    await ctx.run(ctx.db, 'DELETE FROM memberships WHERE user_id=? AND organization_id=?', [userId, organizationId]);
    await ctx.audit(ctx.db, actorId, customerId, 'MEMBERSHIP', userId, 'MEMBERSHIP_REMOVED', null, { organizationId });
    const remaining = await ctx.get(ctx.db, 'SELECT COUNT(*) AS total FROM memberships WHERE user_id=?', [userId]);
    if (!Number(remaining.total)) {
      const user = await ctx.get(ctx.db, 'SELECT role,status,deleted_at FROM users WHERE id=?', [userId]);
      if (user && user.role !== 'SUPER_ADMIN' && !user.deleted_at) {
        await ctx.run(ctx.db, "UPDATE users SET status_before_delete=status,status='SUSPENDED',deleted_at=?,updated_at=? WHERE id=?", [stamp, stamp, userId]);
        await ctx.run(ctx.db, 'UPDATE deleted_memberships SET account_deleted=1 WHERE user_id=? AND organization_id=?', [userId, organizationId]);
        await ctx.audit(ctx.db, actorId, customerId, 'USER', userId, 'USER_DELETED', null, { organizationId });
        return { removed: true, deleted: true };
      }
    }
    return { removed: true, deleted: false };
  });
}
module.exports = { removeOrganizationUser };

// Remove the selected access and delete an account only when no memberships remain.
async function removeOrganizationUser(ctx, { userId, organizationId, actorId, customerId }) {
  return ctx.withTransaction(ctx.db, async () => {
    await ctx.run(ctx.db, 'DELETE FROM memberships WHERE user_id=? AND organization_id=?', [userId, organizationId]);
    await ctx.audit(ctx.db, actorId, customerId, 'MEMBERSHIP', userId, 'MEMBERSHIP_REMOVED', null, { organizationId });
    const remaining = await ctx.get(ctx.db, 'SELECT COUNT(*) AS total FROM memberships WHERE user_id=?', [userId]);
    if (!Number(remaining.total)) {
      const user = await ctx.get(ctx.db, 'SELECT role FROM users WHERE id=?', [userId]);
      if (user && user.role !== 'SUPER_ADMIN') {
        await ctx.audit(ctx.db, actorId, customerId, 'USER', userId, 'USER_DELETED', null, { organizationId });
        await ctx.run(ctx.db, 'DELETE FROM users WHERE id=?', [userId]);
        return { removed: true, deleted: true };
      }
    }
    return { removed: true, deleted: false };
  });
}
module.exports = { removeOrganizationUser };

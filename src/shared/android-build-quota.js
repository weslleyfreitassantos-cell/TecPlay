const { get, run, withTransaction, nowIso } = require('../db');

async function buildPermission(db, organizationId) {
  const row = await get(db, 'SELECT remaining FROM android_build_permissions WHERE organization_id=?', [organizationId]);
  return { remaining: Number(row?.remaining || 0), unlimited: row?.remaining === -1 };
}

// Call inside the transaction that inserts the job.
async function reserveBuildCredit(db, organizationId) {
  const permission = await get(db, 'SELECT remaining,revision FROM android_build_permissions WHERE organization_id=?', [organizationId]);
  if (permission?.remaining === -1) return null;
  if (!permission || permission.remaining < 1) throw Object.assign(new Error('Entre em contato com o administrador para liberar a geração do aplicativo.'), { statusCode: 403, code: 'BUILD_NOT_AUTHORIZED' });
  await run(db, 'UPDATE android_build_permissions SET remaining=remaining-1,updated_at=? WHERE organization_id=?', [nowIso(), organizationId]);
  return permission.revision;
}

// Failed or interrupted builds return their reserved credit exactly once.
async function failReservedBuilds(db, where, params, error, phase) {
  return withTransaction(db, async () => {
    const jobs = await require('../db').all(db, `SELECT id,organization_id,build_credit_reserved,build_credit_revision FROM android_build_jobs WHERE ${where}`, params);
    for (const job of jobs) {
      if (job.build_credit_reserved) await run(db, 'UPDATE android_build_permissions SET remaining=CASE WHEN remaining<0 THEN remaining ELSE remaining+1 END,updated_at=? WHERE organization_id=? AND revision=?', [nowIso(), job.organization_id, job.build_credit_revision]);
      await run(db, "UPDATE android_build_jobs SET status='FAILED',finished_at=?,error_summary=?,progress_phase=?,build_credit_reserved=0 WHERE id=?", [nowIso(), error, phase, job.id]);
    }
  });
}

module.exports = { buildPermission, reserveBuildCredit, failReservedBuilds };

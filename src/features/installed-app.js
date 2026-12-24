const path = require('node:path');
const fs = require('node:fs');

// Resolve only the active ancestry of the already-authorized organization.
async function resolveAppOwner(db, get, organization) {
  let owner = organization;
  const visited = new Set();
  while (owner?.parent_organization_id) {
    if (visited.has(owner.id) || owner.status !== 'ACTIVE') return null;
    visited.add(owner.id);
    owner = await get(db, 'SELECT * FROM organizations WHERE id=?', [owner.parent_organization_id]);
  }
  return owner && owner.status === 'ACTIVE' && owner.type === 'CUSTOMER' ? owner : null;
}

async function latestPublishedApk(db, get, organization, artifactRoot) {
  const owner = await resolveAppOwner(db, get, organization);
  if (!owner) return null;
  const job = await get(db, "SELECT * FROM android_build_jobs WHERE organization_id=? AND status='SUCCESS' AND artifact_path IS NOT NULL ORDER BY created_at DESC, version_code DESC, id DESC LIMIT 1", [owner.id]);
  if (!job) return null;
  const root = path.resolve(artifactRoot);
  const artifact = path.resolve(job.artifact_path);
  if (!artifact.startsWith(root + path.sep)) return null;
  try { if (!(await fs.promises.stat(artifact)).isFile()) return null; }
  catch { return null; }
  return { job, artifact, inherited: owner.id !== organization.id };
}
module.exports = { resolveAppOwner, latestPublishedApk };

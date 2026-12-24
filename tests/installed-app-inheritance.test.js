const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { resolveAppOwner, latestPublishedApk } = require('../src/features/installed-app');

test('subempresas recebem somente o ultimo APK publicado da raiz ativa', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tecplay-apk-'));
  try {
    const artifact = path.join(root, 'app.apk');
    await fs.writeFile(artifact, 'apk');
    const organizations = {
      parent: { id: 'parent', type: 'CUSTOMER', status: 'ACTIVE' },
      child: { id: 'child', parent_organization_id: 'parent', type: 'LINKED', status: 'ACTIVE' },
      nested: { id: 'nested', parent_organization_id: 'child', type: 'LINKED', status: 'ACTIVE' }
    };
    const get = async (_, sql, params) => {
      if (sql.includes('FROM organizations')) return organizations[params[0]];
      assert.match(sql, /status='SUCCESS'/);
      assert.equal(params[0], 'parent');
      return { id: 'build', organization_id: 'parent', artifact_path: artifact, version_name: '1.2.0' };
    };
    const result = await latestPublishedApk(null, get, organizations.nested, root);
    assert.equal(result.inherited, true);
    assert.equal(result.artifact, artifact);
    assert.equal((await latestPublishedApk(null, get, organizations.parent, root)).inherited, false);
    organizations.parent.status = 'SUSPENDED';
    assert.equal(await resolveAppOwner(null, get, organizations.child), null);
    organizations.parent.status = 'ACTIVE';
    organizations.child.parent_organization_id = 'nested';
    assert.equal(await resolveAppOwner(null, get, organizations.nested), null);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
test('nao disponibiliza artefato fora do diretorio autorizado', async () => {
  const org = { id: 'parent', type: 'CUSTOMER', status: 'ACTIVE' };
  const get = async () => ({ artifact_path: path.resolve('outside.apk') });
  assert.equal(await latestPublishedApk(null, get, org, path.resolve('artifacts/android')), null);
});
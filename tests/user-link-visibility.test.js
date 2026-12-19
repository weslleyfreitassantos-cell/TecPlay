const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readAppSource } = require('./support/app-source');

test('vínculo de usuários aparece somente para administradores autorizados', () => {
  const source = readAppSource();
  const definition = source.match(/function canLinkExistingOrganizationUser\(user\) \{[\s\S]*?\n\}/)[0];
  const allowed = vm.runInNewContext(definition + '\ncanLinkExistingOrganizationUser');
  assert.equal(allowed({ role: 'SUPER_ADMIN' }), true);
  assert.equal(allowed({ role: 'TENANT_ADMIN', organizationRole: 'ADMIN', organizationRootId: 'root' }), true);
  assert.equal(allowed({ role: 'TENANT_ADMIN', organizationRole: 'EDITOR', organizationRootId: 'root' }), false);
  assert.equal(allowed({ role: 'TENANT_ADMIN', organizationRole: 'VIEWER', organizationRootId: 'root' }), false);
  assert.equal(allowed(null), false);
  assert.match(source, /canLinkExistingOrganizationUser\(state.user\) \? `<button class="btn btn-secondary" data-action="target-link-existing-user"/);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('editor carrega a logo da própria empresa pela marca de leitura', async () => {
  const source = fs.readFileSync('public/js/10-empresas-e-filtros.js', 'utf8');
  const code = source.slice(source.indexOf('function preloadCompanyAvatars('), source.indexOf('async function refreshCompanyAvatarBranding('));
  const avatar = { dataset: { companyAvatar: 'fortlev', initial: 'F' } };
  const jobs = [], reads = [], displayed = [];
  const context = {
    state: { user: { role: 'TENANT_ADMIN', organizationRole: 'EDITOR' } },
    systemWarmGeneration: 0, companyAvatarWarmRequests: new Map(),
    companySwitcherScope: () => 'editor', activeBrandingOrganizationId: () => 'fortlev',
    document: { querySelectorAll: () => [avatar] },
    companyAvatarSource: (_, branding) => branding?.studio_logo_url || '',
    queueSystemWarmTask: job => jobs.push(job),
    preloadOrganizationBranding: async id => { reads.push(id); return { studio_logo_url: '/logo-fortlev' }; },
    showCompanyAvatarLogo: (_, src) => displayed.push(src)
  };
  vm.runInNewContext(code, context);
  context.preloadCompanyAvatars([{ id: 'fortlev' }, { id: 'outra' }]);
  await Promise.all(jobs.map(job => job()));
  assert.deepEqual(reads, ['fortlev']);
  assert.deepEqual(displayed, ['/logo-fortlev']);
});

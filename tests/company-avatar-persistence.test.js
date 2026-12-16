const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readAppSource } = require('./support/app-source');

function setup() {
  const app = readAppSource();
  const start = app.indexOf("const COMPANY_AVATAR_STORAGE_PREFIX");
  const end = app.indexOf("function companyAvatarMarkup(", start);
  const values = new Map();
  const methods = {
    getItem: key => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
  const storage = new Proxy(methods, {
    ownKeys: () => [...values.keys()],
    getOwnPropertyDescriptor: () => ({ configurable: true, enumerable: true })
  });
  const context = {
    state: { user: { id: 'user-a' } },
    organizationBrandingCache: new Map(),
    localStorage: storage,
    document: { createElement: () => ({
      getContext: () => ({ drawImage() {} }),
      toDataURL: () => 'data:image/png;base64,ZmFrZQ=='
    }) }
  };
  vm.createContext(context);
  vm.runInContext(app.slice(start, end), context);
  return { context, values };
}
test('logo persiste por usuario e empresa e respeita a versao atual', () => {
  const { context: c } = setup();
  c.rememberCompanyAvatar('org-1', 'v1', { naturalWidth: 400, naturalHeight: 200 });
  assert.equal(c.companyAvatarSource('org-1'), 'data:image/png;base64,ZmFrZQ==');
  assert.equal(c.companyAvatarSource('org-2'), '');
  assert.equal(c.companyAvatarSource('org-1', { version: 'v1', studio_logo_url: '/logo' }), 'data:image/png;base64,ZmFrZQ==');
  assert.equal(c.companyAvatarSource('org-1', { version: 'v2', studio_logo_url: '/new' }), '/new');
  assert.equal(c.companyAvatarSource('org-1', { version: 'v2', studio_logo_url: null }), '');
  c.state.user.id = 'user-b';
  assert.equal(c.readCompanyAvatar('org-1'), null);
});
test('logout limpa somente os logos do usuario e remocao invalida o cache', () => {
  const { context: c } = setup();
  const image = { naturalWidth: 10, naturalHeight: 10 };
  c.rememberCompanyAvatar('one', '1', image);
  c.state.user.id = 'user-b';
  c.rememberCompanyAvatar('two', '1', image);
  c.state.user.id = 'user-a';
  c.forgetCompanyAvatar('one');
  assert.equal(c.readCompanyAvatar('one'), null);
  c.rememberCompanyAvatar('one', '1', image);
  c.clearRememberedCompanyAvatars('user-a');
  assert.equal(c.readCompanyAvatar('one'), null);
  c.state.user.id = 'user-b';
  assert.ok(c.readCompanyAvatar('two'));
});


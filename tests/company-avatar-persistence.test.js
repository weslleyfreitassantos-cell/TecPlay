const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { readAppSource } = require('./support/app-source');

test('seletor ativo e lista reservam espaço horizontal para a logo', () => {
  const html = fs.readFileSync('public/index.html', 'utf8');
  const css = fs.readFileSync('public/styles.css', 'utf8');
  assert.match(html, /sidebar-division-icon topbar-company-avatar company-brand-avatar/);
  assert.match(css, /\.sidebar-division-icon\.company-brand-avatar:has\(img\)\s*\{[^}]*width: 64px/);
  assert.match(css, /\.topbar-company-option-avatar\.company-brand-avatar:has\(img\)\s*\{[^}]*width: 64px/);
  assert.match(css, /\.company-brand-avatar img\s*\{[^}]*object-fit: contain/);
});

function setup() {
  const app = readAppSource();
  const start = app.indexOf("const COMPANY_AVATAR_STORAGE_PREFIX");
  const end = app.indexOf("function companyAvatarMarkup(", start);
  const values = new Map();
  const canvases = [];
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
    document: { createElement: () => {
      const canvas = {
        getContext: () => ({ drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }) }),
        toDataURL: () => 'data:image/png;base64,ZmFrZQ=='
      };
      canvases.push(canvas);
      return canvas;
    } }
  };
  vm.createContext(context);
  vm.runInContext(app.slice(start, end), context);
  return { context, values, canvases };
}

test('cache de logos mantém resolução alta e remove margens transparentes', () => {
  const { context, canvases } = setup();
  context.logoAlphaBounds = () => ({ left: 20, top: 10, width: 1400, height: 600 });
  context.rememberCompanyAvatar('org', '1', { naturalWidth: 3072, naturalHeight: 1536 });
  assert.equal(canvases[0].width, 1536);
  assert.equal(canvases[0].height, 768);
  assert.equal(canvases[1].width, 1400);
  assert.equal(canvases[1].height, 600);
});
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


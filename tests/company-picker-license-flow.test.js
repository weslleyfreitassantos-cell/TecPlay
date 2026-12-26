const { readAppSource } = require('./support/app-source');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const app = readAppSource();
const index = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');

test('screen purchase flow replaces license navigation and account-pool distribution', () => {
  const navDefinition = app.match(/function navItems\(\) \{[\s\S]*?\n\}/)?.[0] || '';
  assert.match(navDefinition, /'terminals', 'Telas'/);
  assert.match(navDefinition, /'playlists', 'Playlists'/);
  assert.doesNotMatch(navDefinition, /'licenses'|'store'/);
  assert.match(app, /async function loadTerminals\(\) \{[\s\S]*?data-action="activate-screen"/);
  assert.match(app, /request\('\/api\/studio\/billing\/status'\)/);
  assert.match(app, /O preço e o provedor de pagamento ainda não foram configurados/);
  assert.doesNotMatch(app, /data-action="allocate-company-licenses"/);
  assert.doesNotMatch(app, /name="licenseQuantity"/);
  assert.doesNotMatch(app, /id: 'terminal-license'/);
  assert.match(app, /pagamento online.*página Telas/i);
  assert.match(app, /function switchTenantAccountToRoot\(intent, pageLabel\)/);
  assert.doesNotMatch(app, /if \(canAccessTecPlayStore\(\) && state\.view === 'licenses'\)/);
  assert.match(app, /document\.getElementById\('mainNav'\)\?\.addEventListener\('click', handleMainNavClick, true\)/);
});

test('Relatórios têm seção própria; Loja e tema ficam no menu de perfil', () => {
  const navRenderer = app.slice(app.indexOf('function renderNav() {'), app.indexOf('function setHeader()'));
  assert.match(app, /\['overview', 'Dashboard'\]/);
  assert.match(navRenderer, /'operations', 'Operação', new Set\(\['overview',[^\]]*'install-app'\]\)/);
  assert.match(navRenderer, /'reports', 'Relatórios', new Set\(\['reports'\]\)/);
  assert.doesNotMatch(navRenderer, /'workspace', 'WORKSPACE'/);
  assert.match(index, /id="userProfileMenu"[\s\S]*data-profile-view="store"[\s\S]*Loja de módulos/);
  assert.match(index, /id="userProfileMenu"[\s\S]*id="themeToggle"/);
  assert.match(app, /userProfileMenu'\)\?\.addEventListener\('click',[\s\S]*navigateAppView\(button\)/);
  assert.match(index, /data-company-switcher-search[^>]*placeholder="Buscar empresa"/);
  assert.match(app, /function filterCompanySwitcherOptions\(\)/);
  // O seletor de empresas mostra todas; o limite de 5 só vale para os alertas do Dashboard.
  const companyPicker = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', '10-empresas-e-filtros.js'), 'utf8');
  assert.doesNotMatch(companyPicker, /\.slice\(0, 5\)/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8'), /\.sidebar-collapsed \.sidebar \.sidebar-division-copy/);
});

test('troca de empresa mantém a marca e o endereço devolvidos pela empresa ativa', () => {
  const definition = app.match(/function switchedCompanyBranding\(freshBranding, cachedBranding\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(definition, 'helper de mesclagem da marca da empresa');
  const switchedCompanyBranding = vm.runInNewContext(`${definition}\nswitchedCompanyBranding`);
  const result = switchedCompanyBranding(
    { version: 'same-version', site_title: 'Filial', domain_hostname: 'filial.exemplo.test', login_logo_url: '/fresh-login.png' },
    { version: 'same-version', site_title: 'Empresa anterior', domain_hostname: 'anterior.exemplo.test', login_logo_url: 'blob:cached-login' }
  );
  assert.equal(result.site_title, 'Filial');
  assert.equal(result.domain_hostname, 'filial.exemplo.test');
  assert.equal(result.login_logo_url, 'blob:cached-login');
});

test('avatar do seletor é sincronizado com a logo da empresa ativa', () => {
  const sync = app.match(/function syncActiveCompanySwitcherAvatar\(brandingOverride = null\) \{[\s\S]*?\n\}/)?.[0] || '';
  const header = app.match(/function refreshUserProfileHeader\(\) \{[\s\S]*?\n\}/)?.[0] || '';
  assert.match(sync, /state\.organizationId \|\| state\.user\?\.organizationId/);
  assert.match(sync, /organizationBrandingCache\.get\(id\)/);
  assert.match(sync, /showCompanyAvatarLogo\(avatar, source\)/);
  assert.match(header, /syncActiveCompanySwitcherAvatar\(\)/);
  assert.match(app, /prepareCompanyBranding\(id\);[\s\S]*?await loadPublicBranding\(\);\s+syncActiveCompanySwitcherAvatar\(\)/);
});

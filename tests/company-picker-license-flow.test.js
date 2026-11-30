const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const index = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');

test('screen purchase flow replaces license navigation and account-pool distribution', () => {
  const navDefinition = app.match(/function navItems\(\) \{[^\n]+/)?.[0] || '';
  assert.match(navDefinition, /'terminals', 'Telas'/);
  assert.match(navDefinition, /'playlists', 'Programação'/);
  assert.doesNotMatch(navDefinition, /'licenses'|'store'/);
  assert.match(app, /const actionHeader = '<div class="view-header"><div><h2>Telas<\/h2><p>Adicione uma tela na empresa atual/);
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
  assert.match(navRenderer, /'operations', 'OPERAÇÃO', new Set\(\['overview',[^\]]*'install-app'\]\)/);
  assert.match(navRenderer, /'reports', 'RELATÓRIOS', new Set\(\['reports'\]\)/);
  assert.doesNotMatch(navRenderer, /'workspace', 'WORKSPACE'/);
  assert.match(index, /id="userProfileMenu"[\s\S]*data-profile-view="store"[\s\S]*Loja de módulos/);
  assert.match(index, /id="userProfileMenu"[\s\S]*id="themeToggle"/);
  assert.match(app, /userProfileMenu'\)\?\.addEventListener\('click',[\s\S]*navigateAppView\(button\)/);
  assert.match(index, /data-company-switcher-search[^>]*placeholder="Buscar empresa"/);
  assert.match(app, /function filterCompanySwitcherOptions\(\)/);
  assert.doesNotMatch(app, /\.slice\(0, 5\)/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8'), /\.sidebar-collapsed \.sidebar \.sidebar-division-copy/);
});

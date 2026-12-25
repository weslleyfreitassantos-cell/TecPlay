const { readServerSource } = require('./support/server-source');
const { readAppSource } = require('./support/app-source');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const appSource = readAppSource();
const indexSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const stylesSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
const serverSource = readServerSource();
const dbSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'db.js'), 'utf8');

test('sessão da empresa ativa é lembrada por usuário e restaurada com validação do servidor', () => {
  assert.match(appSource, /function tenantOrganizationPreferenceKey\(user\).*tecplay-last-tenant-organization-\$\{user\.id\}/);
  assert.match(appSource, /async function restoreTenantOrganizationPreference\(user\)/);
  assert.match(appSource, /request\('\/api\/org\/switch'.*organizationId/);
  assert.match(appSource, /state\.user = await restoreTenantOrganizationPreference\(data\.user\)/);
  assert.match(appSource, /saveTenantOrganizationPreference\(state\.user\); const logoutUserId = state\.user\?\.id; clearAccountView\(\); state\.user = null; await request\('\/api\/auth\/logout'/);
  assert.match(appSource, /function clearAccountView\(\)[\s\S]*?state\.lastPlaylistId = null;[\s\S]*?tenantDomainWizard = null;/);
  assert.match(appSource, /state\.user = await restoreTenantOrganizationPreference\(data\.user\); await showApp\(\)/);
});

test('Cabeçalho global oferece empresa, idioma, tema e perfil em todas as páginas', () => {
  assert.match(indexSource, /<header class="topbar">/);
  assert.match(indexSource, /data-company-switcher/);
  assert.match(indexSource, /id="headerLanguageTrigger"/);
  assert.match(indexSource, /id="themeToggle"/);
  assert.match(indexSource, /id="userProfileTrigger"/);
  assert.match(stylesSource, /\.topbar \{[^}]*display: flex/);
});

test('Menu do perfil não repete a identificação já exibida no cabeçalho', () => {
  assert.doesNotMatch(indexSource, /profile-menu-account|userMenuName|userEmail/);
  assert.match(indexSource, /data-action="edit-profile"/);
  assert.match(indexSource, /id="themeToggle"/);
  assert.match(indexSource, /data-profile-view="store"/);
  assert.match(indexSource, /data-action="profile-logout"/);
  assert.doesNotMatch(stylesSource, /profile-menu-account|profile-menu-avatar|profile-menu-account-copy/);
});

test('Cabeçalho segue a paleta do tema escuro e mantém o contraste claro', () => {
  assert.match(stylesSource, /:root #appShell \.topbar \{[^}]*color: var\(--topbar-text, var\(--text\)\); background: var\(--topbar-bg, var\(--bg\)\); border-bottom-color: var\(--line\);/);
  assert.match(stylesSource, /:root\[data-theme="light"\] #appShell \.topbar \{[^}]*background: var\(--topbar-bg, #163550\)/);
});

test('Tipografia global, botões e recolhimento seguem os novos padrões', () => {
  assert.match(stylesSource, /body \{ font-size: calc\(15px \* var\(--font-scale\)\); \}/);
  assert.match(stylesSource, /--ui-control-height: 36px; --ui-icon-button-size: 36px/);
  assert.match(stylesSource, /#appShell \.icon-btn, #modalRoot \.icon-btn \{[^}]*width: var\(--ui-icon-button-size\)/);
  assert.match(stylesSource, /details::details-content \{[^}]*transition: block-size \.24s/);
  assert.match(stylesSource, /prefers-reduced-motion: reduce/);
  assert.match(appSource, /reports: '<path d="M6 3h8l4 4v14H6z"/);
});

test('Menu separa Operação, Relatórios e Administração', () => {
  const navRenderer = appSource.slice(appSource.indexOf('function renderNav() {'), appSource.indexOf('function setHeader()'));
  assert.match(appSource, /const defaults = \{ operations: true, reports: true, administration: true \}/);
  assert.doesNotMatch(navRenderer, /'workspace', 'WORKSPACE'/);
  assert.match(navRenderer, /'operations', 'Operação', new Set\(\['overview',[^\]]*'contents', 'install-app'\]\)/);
  assert.match(navRenderer, /'reports', 'Relatórios', new Set\(\['reports'\]\)/);
  assert.doesNotMatch(navRenderer, /'activations', 'Ativações'/);
  assert.match(navRenderer, /'administration', 'Administração'/);
  assert.match(appSource, /\['terminals', 'Telas'\]/);
  assert.doesNotMatch(navRenderer, /'content', 'CONTEÚDO'/);
  assert.match(stylesSource, /\.nav-group \+ \.nav-group \{[^}]*border-top: 1px solid/);
  assert.match(stylesSource, /#mainNav \.nav-group\[data-nav-group="operations"\] > \.nav-group-items,[\s\S]*?#mainNav \.nav-group\[data-nav-group="reports"\] > \.nav-group-items,[\s\S]*?#mainNav \.nav-group\[data-nav-group="administration"\] > \.nav-group-items \{[^}]*border-left: 1px solid/);
  assert.match(navRenderer, /nav\.innerHTML = groupsMarkup/);
});

test('Solicitações pendentes ficam em Telas sem uma aba independente de ativações', () => {
  assert.match(appSource, /state\.view === 'activations' \? await loadTerminals\(\)/);
  assert.match(appSource, /async function loadTerminals\(\) \{[\s\S]*?api\/studio\/activations/);
  assert.match(appSource, /pendingActivations = \(activationResult\.value\?\.activations \|\| \[\]\)\.filter\(item => item\.status === 'PENDING'\)/);
  assert.match(appSource, /h3>Solicitações de ativação<\/h3>/);
  assert.match(appSource, /data-action="activate-screen"/);
  assert.match(appSource, /data-action="activate-request"/);
});

test('A ativação da tela usa a quantidade disponível sem uma seção de licenças no menu', () => {
  const tenantNavigation = appSource.match(/const items = \[\['overview', 'Dashboard'\], \['terminals', 'Telas'\], \['playlists', 'Playlists'\]\][\s\S]*?return items;/)?.[0] || '';
  assert.ok(tenantNavigation);
  assert.doesNotMatch(tenantNavigation, /'licenses'/);
  assert.match(appSource, /const available = data\.licenses\.filter\(\(license\) => license\.status === 'AVAILABLE'\)/);
  assert.match(appSource, /\$\{available\.length\} tela\$\{available\.length === 1 \? '' : 's'\} já contratada/);
  assert.match(appSource, /request\('\/api\/studio\/billing\/status'\)/);
  assert.match(appSource, /if \(!available\.length\) throw new Error/);
});

test('Previsão do tempo oferece somente os modelos azuis na criação e centraliza o vertical', () => {
  assert.match(appSource, /WEATHER_CREATION_TEMPLATES = Object\.freeze/);
  assert.match(appSource, /WEATHER_CREATION_TEMPLATES\.map/);
  assert.match(appSource, /\['blue-horizontal', 'blue-vertical'\]/);
  assert.match(stylesSource, /\.weather-template-blue-vertical \.weather-blue-heading \{[^}]*justify-items: center; text-align: center/);
  assert.match(stylesSource, /\.weather-template-blue-vertical \.weather-blue-details \{[^}]*justify-items: center; width: 84%; text-align: center/);
  assert.match(appSource, /weather-editor-stage-\$\{escapeHtml\(templateKey\)\}/);
  assert.match(stylesSource, /\.weather-editor-stage-blue-vertical[^}]*aspect-ratio: 9 \/ 16/);
  assert.match(stylesSource, /\.news-wizard-modal \.news-builder-preview \.news-live-preview-vertical \{ display: block; width: 100% !important; min-width: 0; \}/);
  assert.match(stylesSource, /\.news-wizard-modal \.news-builder-preview \.news-live-preview-vertical \.news-composer-preview \{ display: block; width: auto !important; max-width: 100% !important; height: min\(48vh, 460px\) !important/);
});

test('Editor de previsão mantém salvar/cancelar visíveis e suporta os dois formatos', () => {
  assert.match(stylesSource, /\.news-wizard-modal, \.weather-editor-modal \{ display: flex; width: min\(1560px, 100%\)/);
  assert.match(stylesSource, /\.weather-editor-modal \.modal-body \{ min-height: 0; overflow: auto; flex: 1 1 auto; \}/);
  assert.match(appSource, /weatherEditorMarkup\(resource, selectedTemplate\)/);
  assert.match(appSource, /templateKey: String\(formData\.get\('templateKey'\)/);
});

test('Pré-visualização de notícia usa a data atual com mês abreviado', () => {
  assert.match(appSource, /const configuredDate = config\.previewDate/);
  assert.match(appSource, /const safeDate = parsedDate/);
  assert.match(appSource, /news-preview-date-month/);
});

test('Alças de redimensionamento da notícia são pequenas e indicam a direção', () => {
  assert.match(stylesSource, /\.news-selection-resize \{ position: absolute;[^}]*width: 11px; height: 11px;[^}]*border-radius: 50%/);
  assert.match(stylesSource, /\.news-selection-resize::after \{ content: '↘'/);
});

test('Notícias numeradas são exibidas automaticamente em ordem crescente', () => {
  assert.match(appSource, /function newsNumberedSort\(items\)/);
  assert.match(appSource, /const news = newsNumberedSort\(data\.news\)/);
});

test('Notícia vertical preserva a imagem inteira acima e centraliza o título abaixo', () => {
  assert.match(stylesSource, /\.news-composer-preview-vertical \.news-preview-background img \{ height: var\(--news-image-cut, 42%\); object-fit: cover; object-position: center top/);
  assert.match(stylesSource, /\.news-composer-preview-vertical \.news-preview-accent \{ top: var\(--news-image-cut, 42%\); right: 0; bottom: auto; left: 0; z-index: 3; width: 100%; height: 8%; \}/);
  assert.match(stylesSource, /\.news-composer-preview-vertical \.news-preview-rail \{ display: none; \}/);
  assert.match(stylesSource, /\.news-composer-preview-vertical \.news-preview-title \{ right: 8%; bottom: 8%; left: 18%; width: auto; max-width: none; font-size: calc\(clamp\(16px, 5cqw, 32px\) \* var\(--font-scale\)\)/);
});

test('Miniatura e visualização rápida respeitam a orientação vertical salva', () => {
  assert.match(appSource, /function newsTemplateKeyFromItem\(item\)/);
  assert.match(appSource, /news-card-preview-vertical/);
  assert.match(appSource, /templateKey: newsTemplateKeyFromItem\(item\)/);
  assert.match(stylesSource, /\.news-card-preview\.news-card-preview-vertical \{ width: 72px; flex: 0 0 72px; aspect-ratio: 9 \/ 16/);
});

test('Visualização rápida reaproveita o template vertical salvo e sua escala', () => {
  assert.match(appSource, /templateKey: newsTemplateKeyFromItem\(item\)/);
  assert.match(stylesSource, /\.news-rss-preview-stage \.news-composer-preview-vertical \{ width: min\(100%, 420px\); max-height: min\(72vh, 720px\)/);
});

test('Studio oferece tema claro/escuro com preferência persistida e contraste dedicado', () => {
  assert.match(indexSource, /id="themeToggle"/);
  assert.match(indexSource, /class="login-social"/);
  assert.match(indexSource, /Continuar com Google/);
  assert.doesNotMatch(indexSource, /Continuar com Apple/);
  assert.match(indexSource, /social-google/);
  assert.doesNotMatch(indexSource, /social-apple/);
  assert.match(appSource, /'Continuar com Google': 'Continue with Google'/);
  assert.doesNotMatch(appSource, /Continuar com Apple/);
  assert.match(indexSource, /id="googleLoginButton"/);
  assert.match(appSource, /api\/auth\/google\/status/);
  assert.match(indexSource, /Complete seu cadastro/);
  assert.match(indexSource, /id="loginPasswordField"/);
  assert.match(appSource, /api\/auth\/google\/signup/);
  assert.match(appSource, /password\.disabled = google/);
  assert.match(appSource, /loginEmail.*\.readOnly = google/);
  assert.match(appSource, /THEME_STORAGE_KEY/);
  assert.match(appSource, /localStorage\.setItem\(THEME_STORAGE_KEY/);
  assert.match(appSource, /applyTheme\(readThemePreference\(\) \|\| document\.documentElement\.dataset\.theme/);
  assert.match(appSource, /document\.documentElement\.dataset\.theme/);
  assert.match(indexSource, /localStorage\.getItem\('tecplay-theme'\)/);
  assert.match(stylesSource, /:root\[data-theme="light"\]/);
  assert.match(stylesSource, /\.theme-toggle/);
  assert.match(stylesSource, /\.modal-backdrop/);
  const modalSource = appSource.slice(appSource.indexOf('function openModal('), appSource.indexOf('function ', appSource.indexOf('function openModal(') + 20));
  assert.match(modalSource, /role="dialog" aria-modal="true" aria-labelledby="activeModalTitle"/);
  assert.match(modalSource, /escapeHtml\(title\)/);
  assert.match(modalSource, /data-close-modal>Cancelar/);
  assert.match(modalSource, /event\.key === 'Escape'/);
  assert.match(stylesSource, /\.field \{ display: grid; gap: var\(--space-3\);/);
  assert.match(stylesSource, /\.theme-toggle \{ width: 38px; min-width: 38px/);
  assert.match(stylesSource, /\.login-social \{ display: grid; gap: 12px; margin-top: 22px; \}/);
  assert.match(stylesSource, /\.social-login-button \{ display: inline-flex;[^}]*min-height: 46px/);
  assert.match(stylesSource, /\.theme-toggle \[data-theme-label\] \{ display: none; \}/);
  assert.match(stylesSource, /studio-login-preview-screen/);
  assert.match(stylesSource, /--bg: #081522;/);
  assert.match(stylesSource, /:root\[data-theme="light"\][\s\S]*?--bg: #f2f7fa;[\s\S]*?--surface-2: #f5f9fb;/);
  assert.match(stylesSource, /studio-login-real-card/);
  assert.match(serverSource, /foregroundDistance/);
});

test('Studio oferece português, inglês e espanhol com preferência persistida', () => {
  assert.match(indexSource, /data-language-select/);
  assert.match(indexSource, /value="pt"/);
  assert.match(indexSource, /value="en"/);
  assert.match(indexSource, /value="es"/);
  assert.match(appSource, /LANGUAGE_STORAGE_KEY/);
  assert.match(appSource, /LANGUAGE_FLAGS/);
  assert.match(appSource, /compactLanguageSelectors/);
  assert.match(appSource, /LANGUAGE_TRANSLATIONS/);
  assert.match(appSource, /function localizedText\(portuguese, english, spanish\)/);
  for (const phrase of ['Voltar', 'Imagens e vídeos', 'Nome da playlist', 'Minhas contas TikTok', 'Itens da playlist']) {
    assert.ok(appSource.includes(`['${phrase}'`), `Expected localized catalog entry for ${phrase}`);
  }
  assert.ok(appSource.includes("['Buscar no menu', 'Search the menu', 'Buscar en el menú']"));
  assert.match(indexSource, /data-sidebar-search placeholder="Buscar no menu" aria-label="Buscar no menu"/);
  assert.ok(appSource.includes("['Vídeos', 'Videos', 'Vídeos']"));
  assert.match(appSource, /data-i18n-source="Imagens e vídeos"/);
  assert.match(appSource, /title\.dataset\.i18nSource = 'Imagens e vídeos';[\s\S]*?title\.textContent = translateText\(title\.dataset\.i18nSource\)/);
  for (const phrase of ['Gerencie as fontes desta empresa; fontes existentes ficam listadas aqui.', 'RSS · referência externa', 'Fontes RSS cadastradas para esta empresa', 'RSS · external feed', 'Link da referência', 'Fonte RSS salva.']) {
    assert.ok(appSource.includes(phrase), `Expected an i18n entry or source phrase for ${phrase}`);
  }
  assert.match(appSource, /Todos os arquivos em sequência\|\\d\+ arquivos\? por rodada/);
  assert.match(appSource, /miniaturas encontradas\) no RSS/);
  assert.match(appSource, /LANGUAGE_LOCALES = \{ pt: 'pt-BR', en: 'en-US', es: 'es-ES' \}/);
  for (const phrase of ['Domínio', 'Subdomínio', 'Domínio próprio', 'Subdomínio da plataforma', 'Domínios da organização']) {
    assert.ok(appSource.includes(`['${phrase}'`), `Expected localized catalog entry for ${phrase}`);
  }
  for (const phrase of ['Exibição de conteúdo', 'Aplicativo Personalizado', 'Armazenamento', 'Conecte a tela ao aplicativo', 'Ver telas']) {
    assert.ok(appSource.includes(`['${phrase}'`) || appSource.includes(`registerNeutralTranslation('${phrase}'`), `Expected localized catalog entry for ${phrase}`);
  }
  for (const phrase of ['Buscar empresa', 'Empresa vinculada', 'Atual', 'Ir para todas as empresas', 'Adicionar tela']) {
    assert.ok(appSource.includes(`['${phrase}'`), `Expected localized catalog entry for ${phrase}`);
  }
  assert.match(appSource, /\(item\|itens\)\( · \.\+\)\?/);
  assert.ok(appSource.includes("['Horizontal', 'Landscape', 'Apaisado']"));
  assert.ok(appSource.includes("['Vertical', 'Portrait', 'Vertical']"));
  assert.ok(appSource.includes("['Adicionar pasta pública', 'Add public folder', 'Añadir carpeta pública']"));
  for (const phrase of ['Usuários da empresa', 'Esses acessos pertencem somente à empresa selecionada.', 'Nível de acesso', 'Buscar por nome ou e-mail']) {
    assert.ok(appSource.includes(`['${phrase}'`), `Expected localized user settings label for ${phrase}`);
  }
  assert.match(appSource, /Usuários e níveis de acesso de\\s\*\$/);
  for (const phrase of ['Exibição de Conteúdo', 'Hoje', 'Mês passado', 'FILTRAR POR', 'Canal', 'Exibições por dia', 'Ranking de conteúdos']) {
    assert.ok(appSource.includes(`['${phrase}'`), `Expected localized content report label for ${phrase}`);
  }
  assert.match(appSource, /\(\\d\+\) exibições · atualizado agora/);
  assert.ok(appSource.includes("['Esqueci minha senha', 'Forgot password?', '¿Olvidaste tu contraseña?']"));
  assert.ok(appSource.includes("['Salvar nova senha', 'Save new password', 'Guardar nueva contraseña']"));
  assert.ok(appSource.includes("['Senha redefinida. Entre na plataforma com sua nova senha.'"));
  assert.match(appSource, /Você está usando \(\.\+\) do armazenamento disponível/);
  assert.match(appSource, /translateText\(label\)/);
  assert.match(appSource, /translateText\('Filtrar por orientação'\)/);
  assert.match(appSource, /Exibindo \(\\d\+\) de \(\\d\+\) playlists/);
  assert.match(appSource, /Conteúdo associado a \(\\d\+\) playlists\?/);
  assert.match(appSource, /'Clientes ativos': 'Active customers'|'Empresas ativas': 'Active customers'/);
  assert.match(appSource, /'Licenças contratadas': 'Purchased licenses'/);
  assert.match(appSource, /'Licenças utilizadas': 'Used licenses'/);
  assert.match(appSource, /label\('Contratadas'\)/);
  assert.match(appSource, /toLocaleString\(currentLanguage\(\)/);
  assert.match(appSource, /function mediaDeleteConfirmation\(/);
  assert.match(appSource, /applyLanguage/);
  assert.match(appSource, /ensureLanguagePicker/);
  assert.match(appSource, /MutationObserver/);
  assert.match(indexSource, /data-language-picker/);
  assert.match(stylesSource, /\.language-select/);
  assert.match(stylesSource, /\.language-select \{ width: 46px; min-width: 46px/);
  assert.match(stylesSource, /\.language-flag/);
  assert.match(stylesSource, /\.flag-pt/);
  assert.match(stylesSource, /\.login-language-tools > label \{ display: none; \}/);
});

test('RSS e metadados dinâmicos da playlist respeitam o idioma selecionado', () => {
  const start = appSource.indexOf('const LANGUAGE_TRANSLATIONS = {');
  const end = appSource.indexOf('function translateRenderedUi(root = document)', start);
  assert.ok(start >= 0 && end > start, 'Expected the language catalog and text translator');
  const sandbox = { selectedLanguage: 'en' };
  sandbox.localStorage = { getItem: () => sandbox.selectedLanguage };
  const translationRuntime = `
    const LANGUAGE_STORAGE_KEY = 'tecplay-language';
    const LANGUAGE_NAMES = { pt: 'Português', en: 'English', es: 'Español' };
    function localizedText(portuguese, english, spanish) {
      LANGUAGE_TRANSLATIONS.en[portuguese] = english;
      LANGUAGE_TRANSLATIONS.es[portuguese] = spanish;
    }
    ${appSource.slice(start, end)}
    globalThis.translate = translateText;
    globalThis.setLanguage = (value) => { globalThis.selectedLanguage = value; };
  `;
  vm.runInNewContext(translationRuntime, sandbox);
  assert.equal(sandbox.translate('Gerencie as fontes desta empresa; fontes existentes ficam listadas aqui.'), 'Manage this company’s feeds; existing feeds are listed here.');
  assert.equal(sandbox.translate('RSS · referência externa'), 'RSS · external feed');
  assert.equal(sandbox.translate('Fontes RSS para alimentar as notícias'), 'RSS feeds for news content');
  assert.equal(sandbox.translate('2 fontes'), '2 feeds');
  assert.equal(sandbox.translate('0 arquivos · Todos os arquivos em sequência'), '0 files · All files in sequence');
  assert.equal(sandbox.translate('2 arquivos · 1 arquivo por rodada'), '2 files · 1 file per cycle');
  assert.equal(sandbox.translate('2 arquivos · Todos os arquivos em sequência · 1m 8s · Sem áudio'), '2 files · All files in sequence · 1m 8s · Muted');
  assert.equal(sandbox.translate('3 miniaturas encontradas no RSS.'), '3 thumbnails found in the RSS feed.');
  assert.equal(sandbox.translate('Atualizado em 12/12/2026 08:30'), 'Updated on 12/12/2026 08:30');
  assert.equal(sandbox.translate('Publicação 2'), 'Post 2');
  sandbox.setLanguage('es');
  assert.equal(sandbox.translate('0 arquivos · Todos os arquivos em sequência'), '0 archivos · Todos los archivos en secuencia');
  sandbox.setLanguage('pt');
  assert.equal(sandbox.translate('0 arquivos · Todos os arquivos em sequência'), '0 arquivos · Todos os arquivos em sequência');
});

test('tela de domínio traduz os rótulos, estados e textos dinâmicos em inglês e espanhol', () => {
  const start = appSource.indexOf('const LANGUAGE_TRANSLATIONS = {');
  const end = appSource.indexOf('function translateRenderedUi(root = document)', start);
  const sandbox = { selectedLanguage: 'en' };
  sandbox.localStorage = { getItem: () => sandbox.selectedLanguage };
  const translationRuntime = `
    const LANGUAGE_STORAGE_KEY = 'tecplay-language';
    const LANGUAGE_NAMES = { pt: 'Português', en: 'English', es: 'Español' };
    function localizedText(portuguese, english, spanish) {
      LANGUAGE_TRANSLATIONS.en[portuguese] = english;
      LANGUAGE_TRANSLATIONS.es[portuguese] = spanish;
    }
    ${appSource.slice(start, end)}
    globalThis.translate = translateText;
    globalThis.setLanguage = (value) => { globalThis.selectedLanguage = value; };
  `;
  vm.runInNewContext(translationRuntime, sandbox);
  assert.equal(sandbox.translate('Registro para criar no seu provedor DNS'), 'DNS record to add with your DNS provider');
  assert.equal(sandbox.translate('Validar apontamento'), 'Verify DNS record');
  assert.equal(sandbox.translate('Editar domínio'), 'Edit domain');
  assert.equal(sandbox.translate('Ativo e validado'), 'Active and verified');
  assert.equal(sandbox.translate('Ainda não configurado'), 'Not configured yet');
  assert.equal(sandbox.translate('4 organizações'), '4 organizations');
  assert.equal(sandbox.translate('Registros de Emedia e das empresas vinculadas.'), 'Domain records for Emedia and linked companies.');
  assert.equal(sandbox.translate('Escolha um nome · por exemplo, painel.grupotec.dev.br'), 'Choose a name · for example, app.grupotec.dev.br');
  assert.equal(sandbox.translate('PASSO 2/4'), 'STEP 2/4');
  assert.equal(sandbox.translate('Copiar nome'), 'Copy name');
  assert.equal(sandbox.translate(' em segundo plano. Você só escolhe o nome; não precisa ajustar DNS nem validar manualmente.'), ' in the background. Just choose a name; there is no need to configure DNS or verify it manually.');
  assert.equal(sandbox.translate('DNS gerenciado pela plataforma'), 'DNS managed by the platform');
  assert.equal(sandbox.translate('IDENTIDADE DA EMPRESA'), 'COMPANY BRANDING');
  sandbox.setLanguage('es');
  assert.equal(sandbox.translate('Validar apontamento'), 'Validar registro DNS');
  assert.equal(sandbox.translate('4 organizações'), '4 organizaciones');
});

test('página Instalar o app traduz os estados Android e Windows', () => {
  assert.match(appSource, /async function renderInstallAppContent\(platform = 'android'\).*translateRenderedUi\(content\)/);
  const start = appSource.indexOf('const LANGUAGE_TRANSLATIONS = {');
  const end = appSource.indexOf('function translateRenderedUi(root = document)', start);
  const sandbox = { selectedLanguage: 'en' };
  sandbox.localStorage = { getItem: () => sandbox.selectedLanguage };
  const translationRuntime = `
    const LANGUAGE_STORAGE_KEY = 'tecplay-language';
    const LANGUAGE_NAMES = { pt: 'Português', en: 'English', es: 'Español' };
    function localizedText(portuguese, english, spanish) {
      LANGUAGE_TRANSLATIONS.en[portuguese] = english;
      LANGUAGE_TRANSLATIONS.es[portuguese] = spanish;
    }
    ${appSource.slice(start, end)}
    globalThis.translate = translateText;
    globalThis.setLanguage = (value) => { globalThis.selectedLanguage = value; };
  `;
  vm.runInNewContext(translationRuntime, sandbox);
  assert.equal(sandbox.translate('Instalar o app'), 'Install the app');
  assert.equal(sandbox.translate('O app Tec Play roda nas suas telas e exibe os conteúdos dos seus canais.'), 'The app runs on your screens and displays content from your channels.');
  assert.equal(sandbox.translate('Em breve'), 'Coming soon');
  assert.equal(sandbox.translate('Instalador Android gerado para o aplicativo da empresa.'), 'Android installer generated for the company app.');
  assert.equal(sandbox.translate('APK não disponível'), 'APK unavailable');
  assert.equal(sandbox.translate('Ainda não há um APK pronto para esta empresa.'), 'There is no APK ready for this company yet.');
  assert.equal(sandbox.translate('Configure o Aplicativo Personalizado da empresa e gere uma versão Android para disponibilizar o download.'), 'Set up the company’s Custom App and generate an Android version to make it available for download.');
  assert.equal(sandbox.translate('Instale o APK'), 'Install the APK');
  assert.equal(sandbox.translate('Ative a tela'), 'Activate the screen');
  assert.equal(sandbox.translate('Versão 2.4.1 pronta para instalar.'), 'Version 2.4.1 is ready to install.');
  sandbox.setLanguage('es');
  assert.equal(sandbox.translate('Em breve'), 'Próximamente');
  assert.equal(sandbox.translate('Copiar link do APK'), 'Copiar enlace del APK');
});

test('Biblioteca traduz busca, filtros, ordenação e estado vazio', () => {
  const start = appSource.indexOf('const LANGUAGE_TRANSLATIONS = {');
  const end = appSource.indexOf('function translateRenderedUi(root = document)', start);
  const sandbox = { selectedLanguage: 'en' };
  sandbox.localStorage = { getItem: () => sandbox.selectedLanguage };
  const translationRuntime = `
    const LANGUAGE_STORAGE_KEY = 'tecplay-language';
    const LANGUAGE_NAMES = { pt: 'Português', en: 'English', es: 'Español' };
    function localizedText(portuguese, english, spanish) {
      LANGUAGE_TRANSLATIONS.en[portuguese] = english;
      LANGUAGE_TRANSLATIONS.es[portuguese] = spanish;
    }
    ${appSource.slice(start, end)}
    globalThis.translate = translateText;
    globalThis.setLanguage = (value) => { globalThis.selectedLanguage = value; };
  `;
  vm.runInNewContext(translationRuntime, sandbox);
  assert.equal(sandbox.translate('Biblioteca de mídias'), 'Media library');
  assert.equal(sandbox.translate('Pesquisar arquivo'), 'Search files');
  assert.equal(sandbox.translate('Nome do arquivo'), 'File name');
  assert.equal(sandbox.translate('Ordenar por envio'), 'Sort by upload date');
  assert.equal(sandbox.translate('Mais recentes'), 'Newest first');
  assert.equal(sandbox.translate('0 mídias'), '0 media items');
  assert.equal(sandbox.translate('Envie imagens e vídeos ou arraste os arquivos para esta área.'), 'Upload images and videos or drag files into this area.');
  sandbox.setLanguage('es');
  assert.equal(sandbox.translate('Biblioteca de mídias'), 'Biblioteca multimedia');
  assert.equal(sandbox.translate('0 mídias'), '0 elementos multimedia');
});

test('Personalização traduz a origem e as opções de identidade visual', () => {
  const start = appSource.indexOf('const LANGUAGE_TRANSLATIONS = {');
  const end = appSource.indexOf('function translateRenderedUi(root = document)', start);
  const sandbox = { selectedLanguage: 'en' };
  sandbox.localStorage = { getItem: () => sandbox.selectedLanguage };
  const translationRuntime = `
    const LANGUAGE_STORAGE_KEY = 'tecplay-language';
    const LANGUAGE_NAMES = { pt: 'Português', en: 'English', es: 'Español' };
    function localizedText(portuguese, english, spanish) {
      LANGUAGE_TRANSLATIONS.en[portuguese] = english;
      LANGUAGE_TRANSLATIONS.es[portuguese] = spanish;
    }
    ${appSource.slice(start, end)}
    globalThis.translate = translateText;
    globalThis.setLanguage = (value) => { globalThis.selectedLanguage = value; };
  `;
  vm.runInNewContext(translationRuntime, sandbox);
  assert.equal(sandbox.translate('Origem da identidade visual'), 'Branding source');
  assert.equal(sandbox.translate('Identidade visual'), 'Branding');
  assert.equal(sandbox.translate('Configuração própria desta empresa'), 'This company’s own settings');
  assert.equal(sandbox.translate('Imagem exibida na tela de acesso pelo domínio personalizado.'), 'Image shown on the sign-in page for the custom domain.');
  assert.equal(sandbox.translate('Imagem exibida dentro do Studio deste cliente.'), 'Image shown inside this company’s Studio.');
  sandbox.setLanguage('es');
  assert.equal(sandbox.translate('Origem da identidade visual'), 'Origen de la identidad visual');
  assert.equal(sandbox.translate('Identidade visual'), 'Identidad visual');
});

test('Identidade do aplicativo traduz a descrição nos três idiomas', () => {
  const start = appSource.indexOf('const LANGUAGE_TRANSLATIONS = {');
  const end = appSource.indexOf('function translateRenderedUi(root = document)', start);
  const sandbox = { selectedLanguage: 'en' };
  sandbox.localStorage = { getItem: () => sandbox.selectedLanguage };
  const translationRuntime = `
    const LANGUAGE_STORAGE_KEY = 'tecplay-language';
    const LANGUAGE_NAMES = { pt: 'Português', en: 'English', es: 'Español' };
    function localizedText(portuguese, english, spanish) {
      LANGUAGE_TRANSLATIONS.en[portuguese] = english;
      LANGUAGE_TRANSLATIONS.es[portuguese] = spanish;
    }
    ${appSource.slice(start, end)}
    globalThis.translate = translateText;
    globalThis.setLanguage = (value) => { globalThis.selectedLanguage = value; };
  `;
  vm.runInNewContext(translationRuntime, sandbox);
  const source = 'Envie uma logo e o Tec Play cuida do resto. O sistema gera automaticamente o ícone, o banner para Android TV e a tela de abertura.';
  assert.equal(sandbox.translate(source), 'Upload a logo and the system will take care of the rest. The system automatically generates the app icon, Android TV banner, and splash screen.');
  sandbox.setLanguage('es');
  assert.equal(sandbox.translate(source), 'Sube un logo y el sistema se encarga del resto. El sistema genera automáticamente el icono, el banner para Android TV y la pantalla de inicio.');
  sandbox.setLanguage('pt');
  assert.equal(sandbox.translate(source), source.replace('o Tec Play', 'o sistema'));
});

test('Studio não exibe ferramentas de desenvolvimento e preserva o heartbeat real', () => {
  assert.doesNotMatch(appSource, /Player Simulator|Abrir Player Simulator|Abrir simulador|Regra de conectividade|href="\/player-simulator"/);
  assert.doesNotMatch(indexSource, /Ambiente local|Banco SQLite isolado/);
  assert.match(serverSource, /app\.post\('\/api\/player\/heartbeat'/);
  assert.doesNotMatch(appSource, /statCard\('Players online'/);
  assert.doesNotMatch(appSource, /statCard\('Players offline'/);
  assert.doesNotMatch(appSource, /statCard\('Playlists'/);
});

test('Detalhes de cliente retornam explicitamente à lista sem resetar para a visão geral', () => {
  assert.match(appSource, /data-action="back-to-clients"/);
  assert.match(appSource, /organization-detail-header/);
  assert.match(stylesSource, /\.organization-detail-header \.organization-back-link \{ align-self: flex-start; margin-left: auto; \}/);
  assert.match(stylesSource, /\.view-header > \.back-link, \.view-header \.top-right-back-button/);
  assert.match(appSource, /function normalizeTopRightBackButtons\(/);
  assert.match(appSource, /← Voltar/);
  assert.match(appSource, /function rememberOrganizationList\(\)/);
  assert.match(appSource, /function clearOrganizationContext\(\)/);
  assert.match(appSource, /state\.view = returnView/);
  assert.doesNotMatch(appSource, /history\.back\(\)/);
  assert.doesNotMatch(appSource, /window\.location\.reload\(\)/);
});

test('Voltar limpa a organização-alvo e mantém a origem da lista', () => {
  assert.match(appSource, /state\.organizationReturnView = null/);
  assert.match(appSource, /state\.organizationListScrollY = 0/);
  assert.match(appSource, /state\.organizationId = null/);
  assert.match(appSource, /state\.organizationName = ''/);
  assert.match(appSource, /rememberOrganizationList\(\); resetWhiteLabelLogoDraft\(\); whiteLabelBuildToken \+= 1; state\.view='customers'/);
});

test('Ações de licença usam botões compactos lado a lado com ícones acessíveis', () => {
  assert.match(appSource, /class="actions table-actions"/);
  assert.match(appSource, /class="btn btn-secondary icon-btn" title="Ver detalhes da licença" aria-label="Ver detalhes da licença" data-action="license-detail"/);
  assert.match(appSource, /class="btn btn-danger icon-btn" title="Suspender licença" aria-label="Suspender licença" data-action="suspend-license"/);
  assert.match(appSource, /data-action="suspend-license"[^>]*>\$\{icon\('close'\)\}/);
  assert.match(stylesSource, /\.table-actions \{ display: inline-flex; flex-wrap: nowrap;/);
});

test('Troca de logo analisa automaticamente, aplica transparência confiável e mantém o salvamento pendente', () => {
  assert.match(appSource, /Analisando logo/);
  assert.match(appSource, /logo\/analyze-background/);
  assert.match(appSource, /logo\/apply-transparent/);
  assert.match(appSource, /logo\/use-original/);
  assert.match(appSource, /whiteLabelLogoProcessing/);
  assert.match(appSource, /Salvar logo/);
  assert.match(appSource, /if \(analysis\.available\) await wlJson/);
  assert.doesNotMatch(appSource, /toast\(['"](?:Logo analisada|Logo salva(?! na identidade)|Fundo removido|Cores salvas)/);
  assert.match(appSource, /preserveWhiteLabelScroll/);
  assert.match(appSource, /window\.scrollTo\(\{ top: scrollY/);
});

test('pré-visualização das duas logos preserva a resolução nativa sem ampliar a imagem à força', () => {
  assert.match(stylesSource, /\.studio-branding-preview img \{[^}]*width: auto[^}]*height: auto[^}]*max-width: min\(100%, 720px\)[^}]*max-height: 145px[^}]*object-fit: contain/);
  assert.match(appSource, /data-studio-branding-preview src=/);
  assert.match(serverSource, /await fs\.promises\.readFile\(filePath\)/);
});

test('configurações da empresa incluem opção de herdar identidade visual por conta', () => {
  assert.match(appSource, /\['custom-app', 'Aplicativo Personalizado'\]/);
  assert.match(appSource, /\['tenant-personalization', 'Personalização'\]/);
  assert.match(appSource, /id === 'tenant-personalization' \? 'personalization' : id/);
  assert.match(appSource, /state\.user\.organizationRole === 'ADMIN' && activeOrganization/);
  assert.match(appSource, /tenantBrandingInheritanceMarkup/);
  assert.match(appSource, /source_organization_id: sourceSelector\.value \|\| null/);
  assert.match(appSource, /data-view="\$\{id\}"/);
  assert.match(appSource, /\/api\/studio\/white-label/);
  assert.match(serverSource, /requireTenantOrganizationAdmin/);
  assert.match(serverSource, /organization\.type IN \('CUSTOMER','LINKED'\)/);
  assert.match(serverSource, /organization_branding_inheritance/);
  assert.match(serverSource, /BRANDING_INHERITANCE_CYCLE/);
  assert.match(serverSource, /const tenantWhiteLabelPath = '\/api\/studio\/white-label'/);
});

test('Aplicativo Personalizado não é truncado no menu lateral', () => {
  assert.match(stylesSource, /\.nav-btn\[data-view="custom-app"\] span \{ max-width: none; overflow: visible; text-overflow: clip; white-space: normal;/);
});

test('Notícias na playlist usam uma ação única no topo e entram apenas por arraste', () => {
  assert.match(appSource, /data-news-playlist-source/);
  assert.match(appSource, /class="btn btn-secondary news-context-create"/);
  assert.match(appSource, /title="Arraste para adicionar à playlist"/);
  assert.match(appSource, /title="Editar notícia"/);
  assert.match(appSource, /title="Excluir notícia"/);
  assert.doesNotMatch(appSource, /data-action="playlist-add-news"/);
  assert.doesNotMatch(appSource, /Notícia salva e adicionada à playlist/);
  assert.doesNotMatch(appSource, /news-source-library-hint/);
  assert.match(stylesSource, /\.playlist-editor\[data-playlist-library-source="news"\] \.playlist-layout/);
  assert.match(serverSource, /routes\.post\('\/api\/org\/news/);
});

test('Nova notícia abre seleção de templates antes do editor de conteúdo', () => {
  assert.match(appSource, /newsTemplatePickerMarkup/);
  assert.match(appSource, /data-news-template-option/);
  assert.match(appSource, /wizardStep/);
  assert.match(appSource, /Personalizar notícia/);
  assert.match(appSource, /news-wizard-modal/);
  assert.match(serverSource, /NEWS_CREATION_TEMPLATES/);
  assert.match(serverSource, /\['editorial', 'editorial-vertical'\]/);
  assert.match(serverSource, /selectedId \? NEWS_TEMPLATES : NEWS_CREATION_TEMPLATES/);
  assert.match(stylesSource, /@keyframes news-wizard-open/);
  assert.match(stylesSource, /\.news-wizard-modal, \.weather-editor-modal \{[^}]*width: min\(1560px, 100%\)[^}]*max-height: min\(920px/);
  assert.match(stylesSource, /\.news-form-row:not\(\.news-color-row\) \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(stylesSource, /\.news-builder-right \{[^}]*align-content: start/);
  assert.match(appSource, /class="news-builder-right"><div class="news-builder-preview">/);
  assert.match(appSource, /class="news-builder-settings">' \+ settingsFields/);
  assert.match(stylesSource, /\.news-wizard-modal, \.weather-editor-modal \{[^}]*display: flex;[^}]*flex-direction: column/);
  assert.match(stylesSource, /\.news-wizard-modal \.modal-body \{ flex: 1 1 auto; min-height: 0; overflow: auto; padding:/);
  assert.match(stylesSource, /\.news-wizard-modal \.modal-footer \{ position: sticky; bottom: 0/);
  assert.match(stylesSource, /\.news-wizard-modal \.news-builder-preview \.news-live-preview-vertical \.news-composer-preview \{ display: block; width: auto !important; max-width: 100% !important; height: min\(48vh, 460px\) !important/);
  assert.match(appSource, /openModal\('Escolha um template'.*'Avançar'/);
  assert.match(appSource, /<span>Avançar<\/span>/);
});

test('Notícias usam título e imagem do canal, sem exigir campos manuais de título ou subtítulo', () => {
  assert.match(appSource, /Conteúdo automático/);
  assert.match(appSource, /O título, a data e a imagem principal virão da primeira publicação do canal selecionado/);
  assert.doesNotMatch(appSource, /<label>Título<\/label>/);
  assert.doesNotMatch(appSource, /<label>Subtítulo<\/label>/);
  assert.doesNotMatch(appSource, /name="backgroundAssetId"/);
  assert.match(appSource, /data-news-rss-image-url/);
  assert.match(appSource, /name="name" required maxlength="160"/);
  assert.match(appSource, /Nome da notícia/);
  assert.match(appSource, /data-news-search-form/);
  assert.match(appSource, /data-news-search/);
  assert.match(appSource, /action === 'news-search'/);
  assert.match(appSource, /encodeURIComponent\(search\)/);
  assert.match(appSource, /result\.content\?\.previewImageUrl \|\| result\.content\?\.previewImageDataUrl \|\| result\.content\?\.imageUrl/);
  assert.match(appSource, /news-preview-qr/);
  assert.match(appSource, /name="layout" data-news-layout/);
  assert.match(appSource, /data-news-movable="title"/);
  assert.match(appSource, /data-news-movable="source"/);
  assert.match(appSource, /data-news-movable="qr"/);
  assert.match(appSource, /data-news-movable="logo"/);
  assert.match(appSource, /data-news-movable="globe"/);
  assert.match(appSource, /data-news-movable="date"/);
  assert.match(appSource, /data-news-elements-toggle/);
  assert.match(appSource, /data-news-add-element="phone"/);
  assert.match(appSource, /data-news-add-element="sport"/);
  assert.match(appSource, /data-news-add-text-box/);
  assert.match(appSource, /data-news-text-binding/);
  assert.match(appSource, /data-news-delete/);
  assert.match(appSource, /data-news-resize-corner="nw"/);
  assert.match(appSource, /data-news-resize-corner="ne"/);
  assert.match(appSource, /data-news-resize-corner="sw"/);
  assert.match(appSource, /data-news-resize-corner="se"/);
  assert.match(appSource, /data-news-restore-elements/);
  assert.match(appSource, /activeNewsResize/);
  assert.match(appSource, /position\.hidden = true/);
  assert.match(appSource, /addEventListener\('pointerdown'/);
  assert.match(appSource, /addEventListener\('pointermove'/);
  assert.match(appSource, /data-action="news-preview"/);
  assert.match(appSource, /data-news-id=/);
  assert.match(appSource, /const itemQrCode = entry\?\.qrCodeDataUrl/);
  assert.match(appSource, /rssArticleUrl: articleUrl/);
  assert.match(appSource, /const cardImageUrl = previewUrl \|\| \(item\.rss_image_url \? tabUrl\(item\.rss_image_url\) : ''\)/);
  assert.match(appSource, /class="news-card-meta-row"/);
  assert.match(appSource, /openConfiguredNewsPreview/);
  assert.match(appSource, /SAIBA MAIS/);
  assert.match(appSource, /news-template-qr/);
  assert.match(appSource, /logoPreviewUrl/);
  assert.match(appSource, /URL\.createObjectURL\(input\.files\[0\]\)/);
  assert.match(appSource, /fetch\(tabUrl\('\/api\/org\/news\/logo'\)/);
  assert.match(stylesSource, /\.news-preview-qr \{[^}]*right: auto[^}]*left: 10%/);
  assert.match(stylesSource, /\.news-preview-title \{[^}]*left: 23%[^}]*right: auto[^}]*bottom: 4%/);
  assert.match(stylesSource, /\.news-preview-copy strong \{[^}]*color: var\(--news-title-color, var\(--news-text\)\)/);
  assert.match(stylesSource, /\.news-preview-logo \{[^}]*top: 3%[^}]*right: 2%[^}]*width: clamp\(32px, var\(--news-logo-size, 10%\), 112px\)[^}]*overflow: visible[^}]*border-radius: 4px/);
  assert.match(stylesSource, /\.news-preview-logo img \{[^}]*border-radius: 0[^}]*object-fit: contain/);
  assert.match(stylesSource, /\.news-preview-qr span \{[^}]*white-space: nowrap/);
  assert.match(stylesSource, /\.news-preview-source \{[^}]*background: transparent[^}]*font-size: clamp\(6px, calc\(var\(--news-source-size, 1\.171875cqw\)/);
  assert.match(stylesSource, /\.news-preview-movable\.is-dragging/);
  assert.match(stylesSource, /\.news-selection-overlay \{/);
  assert.match(stylesSource, /\.news-selection-resize \{/);
  assert.match(stylesSource, /\.news-selection-delete \{[^}]*background: #e05252[^}]*opacity: 1/);
  assert.match(stylesSource, /\.news-elements-panel \{[^}]*bottom: calc\(100% \+ 8px\)/);
  assert.match(stylesSource, /\.news-card-preview-trigger \{/);
  assert.match(stylesSource, /-webkit-line-clamp: 2/);
  assert.match(stylesSource, /\.news-card-preview \{[^}]*align-self: start/);
  assert.match(stylesSource, /\.modal\.media-preview-modal\.is-zoomable \.modal-body/);
  assert.match(stylesSource, /\.news-composer-preview \{[^}]*font-family: var\(--news-font/);
  assert.match(serverSource, /ensureAlpha\(\)/);
  assert.match(serverSource, /const logoSize = layout\.logo\?\.width \? Math\.max\(32, Math\.min\(640, Math\.round\(\(layout\.logo\.width \/ 100\) \* width\)\)\) : newsLogoSize\(fields\.logoSize\)/);
  assert.match(serverSource, /const logoLeft = layout\.logo/);
  assert.match(serverSource, /const logoTop = layout\.logo/);
  assert.match(serverSource, /composites\.push\(\{ input: logoBuffer, left: logoLeft, top: logoTop \}\)/);
  assert.match(serverSource, /function newsTitleLayout\(value, requestedSize, charsBase = 36\)/);
  assert.match(serverSource, /const titleLayout = newsTitleLayout\(fields\.title, Number\(fields\.fontSize\) \* titleScale \* proportionalScale, vertical \? 28 : 36\)/);
  assert.match(serverSource, /newsLines\(title, maxChars, 3\)/);
  assert.match(serverSource, /font-size="' \+ titleLayout\.fontSize \+ '"/);
  assert.match(appSource, /name="fontSize"/);
  assert.match(appSource, /name="logoSize"/);
  assert.match(appSource, /logoSize: fields\.logoSize\?\.value/);
  assert.match(appSource, /function newsTitleScale\(/);
  assert.match(appSource, /--news-title-scale:/);
  assert.match(appSource, /A logo é opcional e, se não for escolhida, a notícia será criada sem logo/);
  assert.match(appSource, /const logoMarkup = logoPreviewUrl \?/);
  assert.match(serverSource, /const qrPosition = layout\.qr/);
  assert.match(serverSource, /\['title', 'source', 'qr', 'logo', 'globe', 'phone', 'sport', 'date'\]/);
  assert.match(serverSource, /position\.hidden === true/);
  assert.match(serverSource, /qrImageSize = Math\.max/);
  assert.match(serverSource, /layout: fields\.layout/);
  assert.match(serverSource, /async function newsData\(orgId, search = ''\)/);
  assert.match(serverSource, /n\.name LIKE/);
  assert.match(serverSource, /name: row\.name \|\| row\.title/);
  assert.doesNotMatch(serverSource, /blend: 'dest-in'/);
  assert.match(serverSource, /const sourcePosition = layout\.source/);
  assert.match(serverSource, /sourceMarkup = .*sourceX.*sourceY/);
  assert.match(serverSource, /transparentCandidate\(file\.buffer, \{ preserveDarkForeground: true \}\)/);
  assert.match(serverSource, /const nearRemovedBackground = removeMask\[p\]/);
  assert.match(serverSource, /!preserveDarkForeground && tail <= total \* 0\.25/);
  assert.match(serverSource, /ensureAlpha\(\)\.trim\(\{ background:/);
  assert.match(serverSource, /file\.mimetype = 'image\/png'/);
  assert.match(serverSource, /loadExternalSourceContent/);
  assert.match(serverSource, /rssImageBuffer/);
  assert.match(serverSource, /rssImageUrl/);
  assert.match(serverSource, /newsFeedLink/);
  assert.match(serverSource, /createNewsQrCode/);
  assert.match(serverSource, /articleUrl: validExternalUrl\(item\.articleUrl\) \|\| content\.articleUrl/);
  assert.match(serverSource, /qrCodeDataUrl: await createNewsQrCode\(item\.articleUrl \|\| content\.articleUrl/);
  assert.match(serverSource, /articleUrl: items\[0\]\.articleUrl \|\| validExternalUrl\(sourceUrl\)/);
  assert.match(serverSource, /validExternalUrl\(source\?\.url\)/);
  assert.match(serverSource, /textLength=\"' \+ Math\.round\(116 \* qrScale\) \+ '\" lengthAdjust=\"spacingAndGlyphs\"/);
});

test('Logo da notícia é escolhida do computador e o canal é cadastrado em Informações externas', () => {
  assert.match(appSource, /data-news-logo-upload/);
  assert.match(appSource, /accept="image\/png,image\/jpeg,image\/webp"/);
  assert.match(appSource, /uploadNewsLogo\(input\.files\[0\]\)/);
  assert.match(appSource, /Informações externas/);
  assert.doesNotMatch(appSource, /data-playlist-section="external"/);
  assert.match(appSource, /api\/org\/external-content\/sources/);
  assert.match(serverSource, /routes\.post\('\/api\/org\/news\/logo'/);
  assert.match(serverSource, /newsLogoUpload/);
  assert.match(serverSource, /routes\.get\('\/api\/org\/external-content\/sources\/:sourceId\/preview'/);
  assert.match(serverSource, /qrCodeDataUrl/);
  assert.match(appSource, /data-action="external-source-preview"/);
  assert.match(appSource, /function externalRssPreviewMarkup\(content, sourceName\)/);
  assert.match(appSource, /modal-footer \[data-close-modal\]'\)\?\.remove\(\)/);
  assert.match(appSource, /Ela também será removida das playlists onde foi inserida/);
  assert.match(serverSource, /function newsFeedEntries\(xml, limit = 20\)/);
  assert.match(serverSource, /preview-image\/:imageIndex/);
  assert.match(serverSource, /previewImageDataUrl/);
  assert.match(appSource, /previewImageUrl \|\| item\.imageUrl/);
  assert.match(appSource, /previewImageDataUrl \|\| item\.previewImageUrl \|\| item\.imageUrl/);
  assert.match(serverSource, /previewImageUrl: item\.imageUrl/);
  assert.match(serverSource, /loadExternalPreviewImage/);
  assert.match(serverSource, /if \(!rawCandidate\) continue/);
  assert.match(serverSource, /items/);
});

test('Informações externas mantém a gestão de fontes RSS', () => {
  assert.doesNotMatch(appSource, /items\.push\(\['external-content', 'Informações externas'\]\)/);
  assert.doesNotMatch(appSource, /data-playlist-section="external"/);
  assert.match(appSource, /\['external', 'Fontes \(RSS\)', 'rss'\]/);
  assert.match(appSource, /data-content-section="\$\{section\}"/);
  assert.match(appSource, /Informações externas/);
  assert.match(appSource, /data-action="external-source-new"[^>]*>.*Adicionar fonte e referência/);
  assert.doesNotMatch(appSource, /data-action="external-folder-new"/);
  assert.doesNotMatch(appSource, /<label>Pasta<\/label>/);
  assert.match(appSource, /external-reference-card/);
  assert.match(appSource, /function tenantNewsEnabled\(\) \{ return \(state\.user\?\.role === 'SUPER_ADMIN' && Boolean\(selectedOperationsCompany\(\)\?\.id\)\)/);
});

test('Programação e Biblioteca usam abas superiores; Relatórios mantém suas rotas no menu', () => {
  assert.match(appSource, /function contentsSourceTabsMarkup\(\)/);
  assert.match(appSource, /: state\.view === 'contents' \? `\$\{contentsSourceTabsMarkup\(\)\}\$\{html\}` : html/);
  assert.match(appSource, /state\.contentSection === 'files' \? await loadMediaLibrary\(\) : state\.contentSection === 'grouping' \? await loadContentGroupings\(\) : await loadProgrammingPlaceholder\(state\.contentSection\)/);
  assert.match(appSource, /function programmingSourceTabsMarkup\(\)/);
  assert.match(appSource, /state\.view === 'playlists' && state\.playlistId[\s\S]*?\? `\$\{programmingSourceTabsMarkup\(\)\}\$\{html\}`/);
  assert.match(appSource, /key === 'reports' \? reportSubnavMarkup\(\) : groupItems\.map\(renderButton\)\.join\(''\)/);
  assert.match(appSource, /title="Relatório de exibição de conteúdo" aria-label="Relatório de exibição de conteúdo"/);
});

test('Programação e Arquivos são entradas separadas; fontes especiais ficam na playlist', () => {
  assert.match(appSource, /if \(target\.dataset\.view\) \{\s*event\.preventDefault\(\);\s*event\.stopPropagation\(\);\s*void navigateAppView\(target\)/);
  const navigationDefinition = appSource.match(/function navItems\(\) \{[\s\S]*?\nconst playlistContentSourceSections/);
  assert.ok(navigationDefinition, 'navItems deve estar definido antes das seções de programação');
  assert.doesNotMatch(navigationDefinition[0], /\['contents', 'Conteúdos'\]/);
  assert.match(appSource, /\['playlists', 'Playlists'\]/);
  assert.match(appSource, /items\.splice\(programmingIndex >= 0 \? programmingIndex \+ 1 : items\.length, 0, \['contents', 'Biblioteca'\]\)/);
  assert.match(appSource, /\['files', 'Biblioteca', 'folder'\]/);
  assert.doesNotMatch(appSource, /items\.push\(\['news', 'Notícias'\]\)/);
  assert.match(appSource, /data-news-playlist-source/);
  assert.match(appSource, /const contentNavigationSections = \[\.\.\.playlistContentSourceSections\.filter\(\(\[section\]\) => section !== 'frame' && section !== 'rss'\)/);
  assert.doesNotMatch(appSource, /data-programming-files/);
  assert.match(appSource, /data-playlist-editor-source/);
  assert.match(appSource, /data-playlist-editor-source="\$\{escapeHtml\(section\)\}"[^>]*>\$\{icon\(iconName\)\}<span[^>]*>\$\{escapeHtml\((?:displayLabel|label)\)\}<\/span>/);
  assert.match(appSource, /\['news', 'Notícias', 'news'\]/);
  assert.match(appSource, /data-action="external-source-new"/);
});

test('Biblioteca abre independente, mantém abas de fontes e aceita formatos suportados pelo servidor', () => {
  assert.doesNotMatch(appSource, /if \(state\.view === 'contents'\) state\.contentSection = 'files';/);
  assert.match(appSource, /state\.view === 'contents' \? `\$\{contentsSourceTabsMarkup\(\)\}\$\{html\}` : html/);
  assert.match(appSource, /state\.contentSection === 'files' \? await loadMediaLibrary\(\)/);
  assert.match(appSource, /data-action="media-open-upload"/);
  assert.match(appSource, /class="btn btn-primary media-library-upload-button"[^>]*title="\$\{allOrganizations \? 'Selecione uma empresa para enviar arquivos\.' : 'Enviar arquivos'\}" aria-label="Enviar arquivos"[^>]*>\$\{icon\('upload'\)\}<span>Enviar arquivos<\/span><\/button>/);
  assert.match(appSource, /class="btn btn-ghost media-clear-files-button"[^>]*title="Esvaziar arquivos" aria-label="Esvaziar arquivos">\$\{icon\('trash'\)\}<span>Esvaziar<\/span><\/button>/);
  assert.match(appSource, /data-media-library-upload data-org-id="\$\{escapeHtml\(orgId\)\}" accept="\$\{MEDIA_LIBRARY_ACCEPT\}" multiple/);
  assert.match(appSource, /const MEDIA_LIBRARY_ACCEPT = ''/);
  assert.match(serverSource, /UNSUPPORTED_MEDIA_TYPE/);
  assert.match(appSource, /data-playlist-editor-source/);
  assert.doesNotMatch(appSource, /openProgrammingContentSource\(playlistSection, intent, renderIntent\)/);
  assert.match(appSource, /state\.playlistLibrarySource = source;/);
  assert.match(stylesSource, /\.playlist-library-column, \.playlist-items-panel \{ padding: 14px; border: 1px solid var\(--line\); border-radius: 12px; background: var\(--surface-2\)/);
  assert.match(stylesSource, /\.media-library-panel-tools > \.media-library-upload-button \{ color: #fff; background: #2678cf; border-color: #2678cf; \}/);
  assert.match(stylesSource, /\.media-library-panel-tools > \.media-library-upload-button:disabled \{ color: #fff; background: #4d7094; border-color: #4d7094; opacity: 1; \}/);
});

test('Programação acompanha a opção selecionada com rolagem suave', () => {
  assert.match(appSource, /function syncProgrammingScroll\(section\)/);
  assert.match(appSource, /window\.scrollTo\(\{ top: 0, behavior: 'smooth' \}\)/);
  assert.match(appSource, /const pageTop = Math\.max\(0, window\.scrollY \+ buttonRect\.top/);
  assert.match(appSource, /sidebar\.scrollTo\(\{ top: Math\.max\(0, sidebarTop\), behavior: 'smooth' \}\)/);
  assert.match(appSource, /window\.scrollTo\(\{ top: pageTop, behavior: 'smooth' \}\)/);
  assert.match(appSource, /function renderMainNavRoute\(intent, message = 'Carregando\.\.\. ', scrollSection = ''\)[\s\S]*?if \(intent === mainNavRouteIntent && scrollSection && state\.view === 'playlists'\) syncProgrammingScroll\(scrollSection\)/);
  assert.match(appSource, /function revealActiveContentSourceTab\(scope = document\)/);
  assert.match(appSource, /revealActiveContentSourceTab\(contentRoot\)/);
});

test('Google Drive associa a pasta inteira à playlist e sincroniza a associação', () => {
  assert.match(appSource, /data-google-drive-folder/);
  assert.match(appSource, /application\/x-tecplay-google-drive-folder/);
  assert.match(appSource, /activeGoogleDriveDragPayload/);
  assert.match(appSource, /addEventListener\('pointerdown'/);
  assert.match(appSource, /addEventListener\('click'/);
  assert.match(appSource, /attach-to-playlist/);
  assert.match(appSource, /state\.playlistLibrarySource = 'drive'/);
  assert.match(appSource, /function playlistDropInsertAt\(/);
  assert.match(appSource, /insertAt/);
  assert.match(appSource, /await renderView\(\)/);
  assert.match(appSource, /data-google-drive-playback-mode/);
  assert.match(appSource, /ONE_PER_TURN/);
  assert.match(appSource, /Um arquivo por vez/);
  assert.match(appSource, /Arraste uma pasta pública para a playlist ao lado/);
  assert.doesNotMatch(appSource, /Arraste um arquivo para a playlist ao lado para associá-lo/);
  assert.doesNotMatch(appSource, /class="google-drive-file" draggable="true"/);
  assert.match(stylesSource, /\.google-drive-source-summary-actions/);
  assert.match(serverSource, /playlist_google_drive_sources/);
  assert.match(serverSource, /reconcileTecRedesDriveSourcePlaylists/);
});

test('Google Drive pré-carrega miniaturas e abre imagens com cache prioritário', () => {
  assert.match(appSource, /const driveImagePreloadCache = new Map\(\)/);
  assert.match(appSource, /function preloadPlaylistLibraryThumbnails\(assets\)/);
  assert.match(appSource, /preloadPlaylistLibraryThumbnails\(assets\)/);
  assert.match(appSource, /function preloadMediaLibraryThumbnails\(assets\)/);
  assert.match(appSource, /void preloadMediaLibraryThumbnails\(assets\)/);
  assert.doesNotMatch(appSource, /await preloadMediaLibraryThumbnails\(assets\)/);
  assert.match(appSource, /const critical = \[\]/);
  assert.match(appSource, /const workerCount = Math\.min\(3, entries\.length\)/);
  assert.match(appSource, /entry\.fullUrl !== entry\.thumbnailUrl/);
  assert.match(appSource, /assetIndex < 8/);
  assert.match(appSource, /preloadTecRedesDriveThumbnails\(data\.sources\)/);
  assert.match(appSource, /loading="\$\{options\.eager \? 'eager' : 'lazy'\}"/);
  assert.match(appSource, /data-drive-preview-target/);
  assert.match(appSource, /preloadDriveImage\(target\.dataset\.mediaUrl, 'high'\)/);
  assert.match(appSource, /loading="eager" fetchpriority="high"/);
  assert.match(serverSource, /const driveThumbnailPending = new Map\(\)/);
  assert.match(serverSource, /driveThumbnailPending\.get\(cacheKey\)/);
  assert.match(serverSource, /stale-while-revalidate=3600/);
  assert.match(serverSource, /function driveFileVersion\(file\)/);
  assert.match(serverSource, /const versionQuery = version \? `\?v=/);
  assert.match(serverSource, /thumbnail\?width=320\$\{version \? `&v=/);
  assert.match(serverSource, /const version = String\(req\.query\.v \|\| ''\)/);
  assert.match(appSource, /preload = 'none'/);
  assert.match(appSource, /\/api\/org\/news\?summary=1/);
  assert.match(appSource, /firstOnly=1/);
  assert.match(indexSource, /app\.js\?v=[^"']+/);
});

test('pré-visualização do RSS preserva e exibe data e horário do XML', () => {
  assert.match(serverSource, /newsXmlTag\(entry, \['pubDate', 'published', 'updated', 'dc:date', 'date'\]\)/);
  assert.match(serverSource, /updatedAt: parsedDate/);
  assert.match(serverSource, /lastBuildDate/);
  assert.match(serverSource, /channelUpdatedAt/);
  assert.match(appSource, /external-rss-preview-date/);
  assert.match(appSource, /external-rss-preview-channel-date/);
  assert.match(appSource, /Atualizado em/);
  assert.match(stylesSource, /\.external-rss-preview-date/);
});

test('Google Drive não derruba o servidor quando o streaming remoto expira', () => {
  assert.match(serverSource, /const reader = remote\.body\.getReader\(\)/);
  assert.match(serverSource, /await reader\.read\(\)/);
  assert.match(serverSource, /reader\.cancel\(\)\.catch/);
  assert.doesNotMatch(serverSource, /Readable\.fromWeb\(remote\.body\)/);
});

test('Google Drive mantém pastas abertas ao atualizar e confirma cópia no botão', () => {
  assert.match(appSource, /function googleDriveOpenSourceIds\(\)/);
  assert.match(appSource, /restoreGoogleDriveOpenSources\(body\)/);
  assert.match(appSource, /state\.googleDriveOpenSourceIds = openSources/);
  assert.match(appSource, /function showGoogleDriveCopyFeedback\(button\)/);
  assert.match(appSource, /google-drive-copy-feedback.*Copiado/);
  assert.match(appSource, /window\.setTimeout\(\(\) => \{/);
  assert.match(appSource, /}, 1000\)/);
  assert.match(stylesSource, /\.google-drive-source-summary-actions \[data-action="google-drive-copy-link"\]\.is-copied/);
  assert.match(appSource, /google-drive-copy-action.*google-drive-copy-feedback/);
  assert.match(stylesSource, /\.google-drive-copy-feedback\.is-visible/);
});

test('Google Drive exibe todos os metadados dentro de cards mais largos', () => {
  assert.match(appSource, /const typeMeta = \[file\.media_type, mediaFileFormat\(file\)\]/);
  assert.match(appSource, /const detailMeta = \[mediaFileSize\(file\), mediaFileResolution\(file\)\]/);
  assert.match(appSource, /class="google-drive-file-meta"/);
  assert.match(stylesSource, /\.google-drive-file-grid \{[^}]*minmax\(320px, 1fr\)/);
  assert.match(stylesSource, /\.google-drive-file-meta \{ display: grid; gap: 2px/);
  assert.match(stylesSource, /\.google-drive-file-copy strong \{ display: -webkit-box/);
  assert.match(stylesSource, /\.google-drive-file-preview \{ width: 88px; height: 66px/);
  assert.match(stylesSource, /\.google-drive-file-copy strong \{[^}]*font-size: calc\(13px \* var\(--font-scale\)\)/);
  assert.match(stylesSource, /\.google-drive-file-date time \{[^}]*font-size: calc\(12px \* var\(--font-scale\)\)/);
  assert.match(indexSource, /styles\.css\?v=[^"']+/);
  assert.match(stylesSource, /\.external-rss-preview-modal \{[^}]*width: min\(1440px, calc\(100vw - 24px\)\)[^}]*overflow: auto/);
  assert.match(stylesSource, /\.external-rss-preview-grid \{[^}]*minmax\(180px, 1fr\)[^}]*max-height: none; overflow: visible/);
  assert.match(indexSource, /app\.js\?v=[^"']+/);
});

test('Google Drive e playlist oferecem buscas independentes no editor', () => {
  assert.match(appSource, /data-playlist-item-search/);
  assert.match(appSource, /function applyPlaylistItemSearch/);
  assert.match(appSource, /data-google-drive-search/);
  assert.match(appSource, /function applyGoogleDriveSearch/);
  assert.match(stylesSource, /\.playlist-item-search-field \{[^}]*margin: 0; \}/);
  assert.doesNotMatch(stylesSource, /\.playlist-name-search-row/);
  assert.match(stylesSource, /\.playlist-editor\[data-playlist-library-source="drive"\] \.playlist-layout/);
  assert.match(stylesSource, /\.google-drive-search-field/);
  assert.match(stylesSource, /\.google-drive-playlist-source \.google-drive-search-field \{ margin-inline: 0; \}/);
  assert.match(appSource, /data-playlist-library-type-filter="IMAGE"/);
  assert.match(appSource, /data-playlist-library-sort/);
  assert.match(appSource, /sort === 'largest'/);
  assert.match(stylesSource, /\.playlist-library-column > \.playlist-section-heading/);
  assert.match(stylesSource, /\.playlist-library-filters/);
});

test('Editor mantém a playlist proporcional e fixa durante a rolagem da biblioteca', () => {
  assert.match(stylesSource, /\.playlist-editor \{ padding: var\(--space-6\); overflow: visible; \}/);
  assert.match(stylesSource, /\.playlist-layout \{[^}]*align-items: start/);
  assert.match(stylesSource, /\.playlist-canvas-column \{ position: sticky; top: 20px/);
  assert.match(stylesSource, /\.playlist-canvas-column \{[^}]*max-height: none; overflow: visible/);
  assert.match(stylesSource, /\.playlist-items\.playlist-dropzone \{[^}]*flex: 0 0 auto/);
  assert.match(stylesSource, /\.playlist-items\.playlist-dropzone \{[^}]*max-height: none[^}]*overflow-x: hidden; overflow-y: visible/);
  assert.match(stylesSource, /\.playlist-library-column \.media-library \{[^}]*height: auto; max-height: none; min-height: 0; overflow: visible/);
  assert.match(stylesSource, /\.google-drive-playlist-source \[data-google-drive-context-body\] \{[^}]*max-height: none; overflow: visible/);
  assert.match(stylesSource, /\.playlist-items\.playlist-dropzone \.playlist-items-empty \{ min-height: 126px; \}/);
  assert.match(stylesSource, /\.playlist-canvas-column \{ position: static; order: 1; max-height: none; overflow: visible; \}/);
});

test('Drag do editor usa o scroll principal perto das bordas', () => {
  assert.match(appSource, /function keepPlaylistDragInViewport\(event\)/);
  assert.match(appSource, /window\.scrollBy\(0, playlistDragAutoScrollY\)/);
  assert.match(appSource, /addEventListener\('dragover', keepPlaylistDragInViewport, true\)/);
  assert.match(appSource, /function stopPlaylistDragAutoScroll\(\)/);
  assert.match(appSource, /addEventListener\('dragend', stopPlaylistDragAutoScroll, true\)/);
  assert.match(appSource, /addEventListener\('drop', stopPlaylistDragAutoScroll, true\)/);
  assert.doesNotMatch(appSource, /function keepPlaylistWheelInside\(event\)/);
});

test('Google Drive remove a linha repetida de ordem e atualização', () => {
  assert.doesNotMatch(appSource, /google-drive-source-toolbar/);
  assert.doesNotMatch(appSource, /Ordem dos arquivos:/);
});

test('Google Drive exibe as datas de adição e verificação dos arquivos', () => {
  assert.match(appSource, /<b>Adicionado<\/b>/);
  assert.match(appSource, /<b>Verificado<\/b>/);
  assert.match(appSource, /file\.added_at \|\| file\.created_at/);
  assert.match(appSource, /file\.verified_at \|\| file\.syncedAt/);
  assert.match(serverSource, /added_at: addedAt/);
  assert.match(serverSource, /verified_at: verifiedAt/);
  assert.match(stylesSource, /\.google-drive-file-dates \{ display: grid;/);
});

test('TikTok usa contas e playlists em acessos separados com recursos isolados', () => {
  assert.match(appSource, /function techPlayTikTokQuickActions\(\)/);
  assert.match(appSource, /data-tiktok-mode="accounts"/);
  assert.match(appSource, /data-tiktok-mode="playlists"/);
  assert.match(appSource, /const actionLabel = isAccounts \? 'Adicionar conta TikTok' : 'Criar playlist TikTok'/);
  assert.match(appSource, /function techPlayTikTokResourceCard\(/);
  assert.match(appSource, /<strong>\$\{videos\}<\/strong>\/20 vídeos/);
  assert.match(appSource, /function techPlayModuleBasePath\(\)/);
  assert.match(serverSource, /function registerTechPlayModuleRoutes\(/);
  assert.match(serverSource, /registerTechPlayModuleRoutes\('\/api\/organizations\/:orgId'/);
});

test('TikTok reaproveita a estrutura completa de configuração do Tech Redes', () => {
  assert.match(appSource, /function techPlayTikTokModalMarkup\(/);
  assert.match(appSource, /Configurar TikTok/);
  assert.match(appSource, /Playlists públicas/);
  assert.match(appSource, /const afterTikTok = contentNavigationSections\.slice\(tiktokIndex \+ 1\)/);
  assert.match(appSource, /\$\{children\}\$\{afterTikTok\}/);
  assert.match(appSource, /function techPlayTikTokPublicPlaylistCard\(/);
  assert.match(appSource, /function techPlayTikTokPlaylistEditorMarkup\(/);
  assert.match(appSource, /techplay-tiktok-copy/);
  assert.match(appSource, /techplay-tiktok-refresh/);
  assert.match(appSource, /techplay-tiktok-disconnect/);
  assert.match(appSource, /techplay-tiktok-open-playlist/);
  assert.match(appSource, /techplay-tiktok-add-video/);
  assert.match(appSource, /techplay-tiktok-preview-video/);
  assert.match(appSource, /techplay-tiktok-edit-video/);
  assert.match(appSource, /techplay-tiktok-move-video/);
  assert.match(appSource, /techplay-tiktok-toggle-video/);
  assert.match(appSource, /techplay-tiktok-delete-video/);
  assert.match(appSource, /techplay-tiktok-video-thumbnail/);
  assert.match(appSource, /function techPlayTikTokPlaylistRssUrl\(/);
  assert.match(appSource, /techplay-tiktok-preview-modal/);
  assert.match(appSource, /is-preview-hidden/);
  assert.match(appSource, /https:\/\/www\.tiktok\.com\/player\/v1/);
  assert.doesNotMatch(appSource, /if \(url\) window\.open\(url, '_blank', 'noopener,noreferrer'\)/);
  assert.match(appSource, /metadata\/refresh/);
  assert.match(serverSource, /techplay\/modules\/tiktok\/resources\/:resourceId\/videos/);
  assert.match(serverSource, /resources\/:resourceId\/metadata\/refresh/);
  assert.match(serverSource, /rss_url:/);
  assert.match(serverSource, /techplay\/public\/tiktok\/resources\/:resourceId\/rss\.xml/);
  assert.match(serverSource, /application\/rss\+xml/);
  assert.match(appSource, /Pesquisar playlist pelo nome/);
  assert.match(stylesSource, /\.techplay-tiktok-modal \{ width: min\(1320px, 100%\)/);
  assert.match(stylesSource, /\.techplay-tiktok-copy-feedback\.is-visible/);
});

test('TikTok usa filhos no menu lateral e mantém o painel principal limpo', () => {
  assert.match(appSource, /function techPlayTikTokBodyMarkup\(data, context = false\)/);
  assert.doesNotMatch(appSource, /if \(!context\) return `[^`]*techplay-tiktok-launcher/);
  assert.match(appSource, /tiktokSubnavExpanded: false/);
  assert.match(appSource, /data-tiktok-parent/);
  assert.match(appSource, /data-tiktok-child/);
  assert.match(appSource, /Conta TikTok/);
  assert.match(appSource, /Playlists públicas/);
  assert.match(appSource, /const activeMode = context \? 'accounts' : \(state\.tiktokMode === 'playlists' \? 'playlists' : 'accounts'\)/);
  assert.match(appSource, /const isTiktokParent = button\.dataset\.tiktokParent !== undefined/);
  assert.match(appSource, /state\.tiktokMode = button\.dataset\.tiktokMode === 'playlists' \? 'playlists' : 'accounts'/);
  assert.match(appSource, /context \? techPlayTikTokQuickActions\(\) : ''/);
  assert.match(stylesSource, /#mainNav \.nav-subnav-children \{ display: grid/);
  assert.match(stylesSource, /\.section-menu-panel \.nav-subnav-child \{ min-height: 38px/);
});

test('TikTok abre diretamente o painel escolhido sem misturar contas e playlists', () => {
  assert.match(appSource, /data-tiktok-modal-panel="\$\{kind\}" \$\{kind === activeMode \? '' : 'hidden'\}/);
  assert.doesNotMatch(appSource, /techplay-tiktok-modal-tabs/);
  assert.match(appSource, /techPlayTikTokModalPanelMarkup\(resources, module, 'playlists', activeMode\)/);
});

test('YouTube usa seis opções-filhas no menu lateral e abre o painel escolhido', () => {
  assert.match(appSource, /youtubeSubnavExpanded: false/);
  assert.match(appSource, /youtubeMode: 'lives'/);
  assert.match(appSource, /data-youtube-parent/);
  assert.match(appSource, /data-youtube-child/);
  assert.match(appSource, /Lives/);
  assert.match(appSource, /Telas ativas/);
  assert.match(appSource, /Shorts/);
  assert.match(appSource, /Playlist YouTube/);
  assert.match(appSource, /Baixar mídia/);
  assert.match(appSource, /Adicionar legendas/);
  assert.match(appSource, /function syncContentsYoutubeSubnav\(\)/);
  assert.match(appSource, /function techPlayYouTubeBodyMarkup\(/);
  assert.match(appSource, /moduleKey === 'youtube' \? techPlayYouTubeBodyMarkup/);
});

test('YouTube e TikTok ficam em Arquivos e podem ser associados dentro da playlist', () => {
  assert.doesNotMatch(appSource, /function programmingSubnavMarkup\(\) \{/);
  assert.match(appSource, /playlistContentSourceSections = \[.*\['youtube', 'YouTube', 'youtube'\].*\['tiktok', 'TikTok', 'tiktok'\]/);
  assert.match(appSource, /data-playlist-editor-source/);
  assert.doesNotMatch(appSource, /data-playlist-section="youtube" data-youtube-child/);
  assert.doesNotMatch(appSource, /data-playlist-section="tiktok" data-tiktok-child/);
  assert.match(appSource, /function techPlayYouTubeBodyMarkup\(/);
  assert.match(appSource, /moduleKey === 'youtube' \? techPlayYouTubeBodyMarkup/);
  assert.match(appSource, /techPlayTikTokBodyMarkup\(data, context\)/);
  assert.match(appSource, /youtubePlaylistTypeSections = Object\.freeze/);
  assert.match(appSource, /data-youtube-playlist-type=/);
  assert.match(appSource, /techPlayReferenceResourceRows\(resources, 'youtube', action, context\)/);
  assert.match(appSource, /data-action="techplay-module-attach" data-module-key="\$\{escapeHtml\(moduleKey\)\}"/);
});

test('YouTube não repete ações rápidas no cabeçalho quando usa o menu lateral', () => {
  assert.match(appSource, /function techPlayReferenceQuickActions\(moduleKey, data = null, context = false\) \{\s*if \(moduleKey === 'youtube'\) return context \? techPlayYouTubeQuickActions\(\) : '';/);
});

test('Filhos do YouTube e TikTok têm ícones e estados independentes', () => {
  assert.match(appSource, /video: '<rect/);
  assert.match(appSource, /data-tiktok-children/);
  assert.match(appSource, /subnav\.querySelector\('\[data-tiktok-children\]'\)/);
});

test('Trocas rápidas no menu descartam renderizações antigas e mostram carregamento', () => {
  assert.match(appSource, /function renderViewQueued\(message = 'Carregando\.\.\.'\) \{[\s\S]*?const generation = \+\+renderViewQueueVersion;[\s\S]*?renderViewGeneration = generation;[\s\S]*?setLoading\(message\)/);
  assert.match(appSource, /function renderViewWithGenerationGuard\(requestedGeneration, loadingMessage\)/);
  assert.match(appSource, /if \(generation === renderViewGeneration\) finishViewTransition\(\)/);
  assert.match(appSource, /function renderViewLoadError\(error\)/);
  assert.match(appSource, /void renderViewQueued\(\);/);
  assert.match(appSource, /function toast\(message, isError = false\) \{[\s\S]*?node\.textContent = String\(message \|\| ''\);[\s\S]*?node\.classList\.remove\('hidden'\);[\s\S]*?window\.setTimeout/);
});

test('Menu lateral mantém a rolagem do mouse sem exibir barra visual', () => {
  assert.match(stylesSource, /\.section-menu-panel \{[^}]*scrollbar-width: none/);
  assert.match(stylesSource, /\.section-menu-panel::\-webkit-scrollbar \{[^}]*display: none/);
});

test('Modo aleatório reorganiza os itens da playlist e o loop restaura a ordem', () => {
  assert.match(appSource, /const playlistLoopOrderSnapshots = new WeakMap\(\)/);
  assert.match(appSource, /function playlistPreviewBlocks\(editor\)/);
  assert.match(appSource, /function shufflePlaylistPreview\(editor\)/);
  assert.match(appSource, /Math\.random\(\)/);
  assert.match(appSource, /function restorePlaylistPreview\(editor\)/);
  assert.match(appSource, /if \(mode === 'RANDOM'\) shufflePlaylistPreview\(editor\); else restorePlaylistPreview\(editor\)/);
});

test('Tech Player reaproveita ações e telas específicas dos módulos do Tech Hits', () => {
  assert.match(appSource, /const TECHPLAY_REFERENCE_ACTIONS/);
  assert.match(appSource, /youtube: \[/);
  assert.match(appSource, /\['lives', 'Lives', 'video'\]/);
  assert.match(appSource, /\['devices', 'Telas ativas', 'simulator'\]/);
  assert.match(appSource, /\['shorts', 'Shorts', 'play'\]/);
  assert.match(appSource, /\['playlist', 'Playlist YouTube', 'playlists'\]/);
  assert.match(appSource, /\['download', 'Baixar mídia', 'download'\]/);
  assert.match(appSource, /\['subtitles', 'Adicionar legendas', 'news'\]/);
  assert.match(appSource, /instagram: \[\['photos', 'Fotos'/);
  assert.match(appSource, /\['reels', 'Reels'/);
  assert.match(appSource, /\['stories', 'Stories'/);
  assert.match(appSource, /function techPlayReferenceMusicPanel\(/);
  assert.match(appSource, /Buscar Rádio Online/);
  assert.match(appSource, /Criar Minha Playlist/);
  assert.match(appSource, /function techPlayReferenceModalMarkup\(/);
  assert.match(appSource, /function openTechPlayReferenceModal\(/);
  assert.match(appSource, /data-action="techplay-reference-open/);
  assert.match(stylesSource, /\.techplay-reference-quick-actions/);
  assert.match(stylesSource, /\.techplay-reference-modal/);
  assert.match(indexSource, /<title>Sistema<\/title>/);
});

test('Atalho de campeonatos abre o assistente de layout, orientação e RSS', () => {
  assert.match(appSource, /if \(moduleKey === 'championships'\) return await openTechPlayModuleEditor\('championships', '', 'competition'\)/);
  assert.match(appSource, /Escolha o layout/);
  assert.match(appSource, /Escolha a orientação/);
  assert.match(appSource, /Associe o campeonato à fonte RSS/);
  for (const league of ['Champions League', 'Campeonato Brasileiro', 'Campeonato Francês', 'Campeonato Espanhol', 'Campeonato Inglês', 'Copa da Inglaterra', 'Copa da Alemanha']) {
    assert.ok(appSource.includes(league), `Campeonato ausente do seletor: ${league}`);
  }
});

test('Editor de playlist permite editar arquivos e trata pasta do Google Drive como item', () => {
  assert.match(appSource, /data-action="playlist-edit-item"/);
  assert.match(appSource, /media-edit-modal/);
  assert.match(appSource, /name="replacementFile"/);
  assert.match(appSource, /data-playlist-folder-item/);
  assert.match(appSource, /data-action="playlist-copy-folder"/);
  assert.match(appSource, /playlistFolderBlockNodes/);
  assert.match(appSource, /playlistDrivePlaylistEntriesPreservingBlocks/);
  assert.match(appSource, /playlist-edit-folder/);
  assert.match(appSource, /ONE_PER_TURN/);
  assert.match(appSource, /detach-from-playlist/);
  assert.match(serverSource, /media\/:assetId\/file/);
  assert.match(serverSource, /REMOTE_MEDIA_READ_ONLY/);
  assert.match(dbSource, /source_name TEXT/);
});

test('Editor da pasta do Drive mostra os arquivos e persiste regras herdadas', () => {
  assert.match(appSource, /playlist-folder-edit-modal/);
  assert.match(appSource, /playlist-folder-file-list/);
  assert.match(appSource, /name="itemsPerTurn"/);
  assert.match(appSource, /name="muted"/);
  assert.match(appSource, /itemsPerTurn, muted/);
  assert.match(appSource, /application\/x-tecplay-playlist-folder/);
  assert.match(appSource, /playlist-folder-item\]\.is-dragging/);
  assert.match(serverSource, /items_per_turn/);
  assert.match(serverSource, /UPDATE playlist_items SET muted/);
  assert.match(serverSource, /COALESCE\(pgi\.muted,pgds\.muted,0\)=1/);
  assert.match(dbSource, /muted INTEGER NOT NULL DEFAULT 0/);
  assert.match(dbSource, /items_per_turn INTEGER NOT NULL DEFAULT 0/);
});

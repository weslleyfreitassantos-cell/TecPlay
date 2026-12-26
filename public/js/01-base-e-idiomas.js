const TAB_SESSION_STORAGE_KEY = 'tecplay-tab-id';
function readTabId() {
  try {
    const url = new URL(window.location.href);
    const handedTab = url.searchParams.get('companyTab');
    if (handedTab && /^[A-Za-z0-9_-]{8,128}$/.test(handedTab)) {
      sessionStorage.setItem(TAB_SESSION_STORAGE_KEY, handedTab);
      url.searchParams.delete('companyTab');
      window.history.replaceState(null, '', url);
      return handedTab;
    }
    let value = sessionStorage.getItem(TAB_SESSION_STORAGE_KEY);
    if (!value || !/^[A-Za-z0-9_-]{8,128}$/.test(value)) {
      value = globalThis.crypto?.randomUUID?.() || `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      sessionStorage.setItem(TAB_SESSION_STORAGE_KEY, value);
    }
    return value;
  } catch (_) { return `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`; }
}
const TAB_ID = readTabId();
function tabRequestHeaders(headers = {}) {
  const company = state.user?.role === 'SUPER_ADMIN' && ['tenant-personalization', 'domain', 'custom-app'].includes(state.view) ? state.organizationId : '';
  return { ...headers, 'X-TecPlay-Tab': TAB_ID, ...(company ? { 'X-TecPlay-Branding-Organization': company } : {}) };
}
function scopedNewsUrl(url) {
  if (state.user?.role !== 'SUPER_ADMIN' || !/^\/api\/org\/(news|external-content|media)(?:[/?]|$)/.test(url)) return url;
  const orgId = state.view === 'playlists' && state.playlistId ? playlistTargetOrg() : selectedOperationsCompany()?.id;
  return orgId ? url.replace('/api/org/', '/api/organizations/' + encodeURIComponent(orgId) + '/') : url;
}
function tabUrl(url) { url = scopedNewsUrl(url); if (!url || !url.startsWith('/') || /[?&]tab=/.test(url)) return url; return `${url}${url.includes('?') ? '&' : '?'}tab=${encodeURIComponent(TAB_ID)}`; }
const MEDIA_VIEW_MODE_STORAGE_KEY = 'tecplay-media-view-mode';
function readMediaViewMode() { try { const value = localStorage.getItem(MEDIA_VIEW_MODE_STORAGE_KEY); return ['large', 'small', 'list'].includes(value) ? value : 'large'; } catch (_) { return 'large'; } }
function persistMediaViewMode(mode) { try { localStorage.setItem(MEDIA_VIEW_MODE_STORAGE_KEY, mode); } catch (_) {} }
const NAV_GROUP_STORAGE_KEY = 'tecplay-nav-group-expanded';
function readNavGroupExpanded() {
  const defaults = { operations: true, reports: true, administration: true };
  try {
    const saved = JSON.parse(localStorage.getItem(NAV_GROUP_STORAGE_KEY) || '{}');
    return { ...Object.fromEntries(Object.keys(defaults).map(key => [key, saved[key] !== false])), 'commercial-ads': saved['commercial-ads'] !== false };
  } catch (_) { return defaults; }
}
const state = { user: null, view: 'overview', organizationId: null, organizationName: '', organizationTab: 'summary', organizationReturnView: null, organizationListScrollY: 0, playlistId: null, lastPlaylistId: null, lastPlaylistOrganizationId: null, playlistSection: 'playlists', playlistLibrarySource: 'files', playlistSearch: '', playlistLibrarySearch: '', playlistLibraryTypeFilter: 'ALL', playlistLibrarySort: 'recent', playlistLibraryAssetMeta: new Map(), playlistItemSearch: '', googleDriveSearch: '', programmingExpanded: false, contentSection: 'files', contentsExpanded: false, youtubeSubnavExpanded: false, youtubeMode: 'lives', youtubePlaylistType: 'live', tiktokSubnavExpanded: false, tiktokMode: 'accounts', playlistOrganizationId: null, mediaFolderId: '', mediaSearch: '', mediaTypeFilter: 'ALL', mediaLibrarySort: 'recent', mediaViewMode: readMediaViewMode(), navGroupExpanded: readNavGroupExpanded(), reportOrganizationId: '', reportAssetId: '', reportTerminalId: '', reportExportFormat: 'pdf', reportData: null, reportFilters: { from: '', to: '' }, licenseCustomerId: '', licenseSearch: '', auditFilters: { customerId: '', actionGroup: '', action: '' }, googleDriveOpenSourceIds: [] };
const contentOrientationFilters = { files: 'ALL', drive: 'ALL', news: 'ALL', weather: 'ALL', youtube: 'ALL', instagram: 'ALL', music: 'ALL', tiktok: 'ALL', flights: 'ALL', championships: 'ALL', clock: 'ALL', rss: 'ALL', external: 'ALL', grouping: 'ALL', frame: 'ALL' };
const CONTENT_ORIENTATION_FILTER_STORAGE_KEY = 'tecplay-content-orientation-filters';
let contentOrientationPreferenceUserId = '';
function restoreContentOrientationFilterPreferences(user = state.user) {
  const userId = String(user?.id || '');
  if (!userId || contentOrientationPreferenceUserId === userId) return;
  contentOrientationPreferenceUserId = userId;
  for (const key of Object.keys(contentOrientationFilters)) contentOrientationFilters[key] = 'ALL';
  try {
    const saved = JSON.parse(localStorage.getItem(`${CONTENT_ORIENTATION_FILTER_STORAGE_KEY}:${userId}`) || '{}');
    for (const key of Object.keys(contentOrientationFilters)) {
      if (['ALL', 'HORIZONTAL', 'VERTICAL'].includes(saved[key])) contentOrientationFilters[key] = saved[key];
    }
  } catch (_) { /* preferências locais podem estar indisponíveis ou inválidas */ }
}
function persistContentOrientationFilterPreferences() {
  const userId = String(state.user?.id || '');
  if (!userId) return;
  try { localStorage.setItem(`${CONTENT_ORIENTATION_FILTER_STORAGE_KEY}:${userId}`, JSON.stringify(contentOrientationFilters)); } catch (_) {}
}
let currentPlaylistFrameZones = [];
let currentPlaylistFrameResource = null;
let currentPlaylistSequenceSelection = { playlistId: '', zoneId: '' };
const organizationChildrenCache = new Map();
const VIEW_STATE_STORAGE_KEY = 'tecplay-last-view';
function tenantOrganizationPreferenceKey(user) { return user?.id ? `tecplay-last-tenant-organization-${user.id}` : ''; }
function saveTenantOrganizationPreference(user) {
  const key = tenantOrganizationPreferenceKey(user);
  if (user?.role !== 'TENANT_ADMIN' || !key || !user.organizationId) return;
  try { localStorage.setItem(key, String(user.organizationId)); } catch (_) {}
}
async function restoreTenantOrganizationPreference(user) {
  const key = tenantOrganizationPreferenceKey(user);
  if (user?.role !== 'TENANT_ADMIN' || !user.organizationRootId || !key) return user;
  let organizationId = '';
  try { organizationId = localStorage.getItem(key) || ''; } catch (_) { return user; }
  if (!organizationId || String(user.organizationId) === organizationId) return user;
  try {
    const switched = await request('/api/org/switch', { method: 'POST', body: JSON.stringify({ organizationId }) });
    saveTenantOrganizationPreference(switched.user);
    return switched.user || user;
  } catch (_) {
    try { localStorage.removeItem(key); } catch (_) {}
    return user;
  }
}
function restoreViewState() {
  try {
    const saved = JSON.parse(localStorage.getItem(VIEW_STATE_STORAGE_KEY) || 'null');
    if (!saved || !['overview', 'customers', 'organizations', 'terminals', 'news', 'contents', 'playlists', 'activations', 'personalization', 'system-colors', 'reports', 'audit'].includes(saved.view)) return;
    const savedFileLibrary = saved.view === 'contents' && saved.contentSection === 'files';
    const moveActivationsIntoScreens = saved.view === 'activations';
    state.view = moveActivationsIntoScreens ? 'terminals' : saved.view;
    if (saved.playlistId && !savedFileLibrary && !moveActivationsIntoScreens) state.playlistId = String(saved.playlistId);
    if (savedFileLibrary) {
      state.contentSection = 'files';
      state.playlistSection = 'files';
      state.playlistLibrarySource = 'files';
      state.programmingExpanded = false;
      state.contentsExpanded = true;
    } else if (moveActivationsIntoScreens) {
      state.playlistId = null;
    } else if (saved.playlistId) {
      const playlistSources = ['files', 'frame', 'drive', 'news', 'weather', 'youtube', 'instagram', 'music', 'tiktok', 'flights', 'championships', 'clock', 'rss', 'grouping'];
      state.playlistSection = playlistSources.includes(saved.playlistSection) ? saved.playlistSection : 'files';
      state.playlistLibrarySource = state.playlistSection;
    } else {
      state.playlistSection = saved.playlistSection === 'external' ? 'external' : 'playlists';
      state.playlistLibrarySource = 'files';
    }
    if (['files', 'templates', 'footer', 'drive', 'grouping', 'news', 'weather', 'youtube', 'instagram', 'music', 'tiktok', 'flights', 'championships', 'clock', 'external'].includes(saved.contentSection)) state.contentSection = saved.contentSection;
    state.contentsExpanded = state.view === 'contents';
  } catch (_) {}
}
function persistViewState() { try { const activeModule = state.view === 'news' || document.querySelector('[data-news-playlist-source]') ? 'news' : state.contentSection === 'weather' || document.querySelector('[data-techplay-module-view][data-module-key="weather"]') ? 'weather' : ''; localStorage.setItem(VIEW_STATE_STORAGE_KEY, JSON.stringify({ view: state.view, playlistId: state.playlistId, playlistSection: activeModule === 'news' && state.playlistId ? 'news' : state.playlistSection, contentSection: state.contentSection, activeModule })); } catch (_) {} }
restoreViewState();
window.addEventListener('beforeunload', persistViewState);
let persistViewStateFrame = 0;
new MutationObserver(() => {
  if (persistViewStateFrame) return;
  persistViewStateFrame = window.requestAnimationFrame(() => {
    persistViewStateFrame = 0;
    persistViewState();
  });
}).observe(document.getElementById('content'), { childList: true, subtree: true });
let renderViewQueueVersion = 0;
let renderViewGeneration = 0;
let activeRenderGeneration = 0;
let currentViewLoadingMessage = 'Carregando...';
function renderViewQueued(message = 'Carregando...') {
  const generation = ++renderViewQueueVersion;
  renderViewGeneration = generation;
  currentViewLoadingMessage = message;
  return Promise.resolve().then(() => generation === renderViewQueueVersion ? renderView(generation, message) : undefined);
}
const THEME_STORAGE_KEY = 'tecplay-theme';
const DEFAULT_SYSTEM_PALETTE = { sharedPrimary: '#2B6FD6', sharedMenu: null, sharedCompanyActive: '#294B67', enabled: { dark: true, light: true }, dark: { primary: '#2B6FD6', secondary: '#70C8F3' }, light: { primary: '#1F63C2', secondary: '#1379AC' } };
let activeSystemPalette = structuredClone(DEFAULT_SYSTEM_PALETTE);
let systemPaletteDraft = structuredClone(DEFAULT_SYSTEM_PALETTE);
let systemPaletteEditingTheme = 'dark';
// Verdes que eram o padrão antigo: quem nunca escolheu cor passa a ver o azul, e eles nunca viram fundo.
function withoutOldDefaultGreen(value) {
  if (!value) return value;
  const swap = (color, fallback) => (['#32D6A0', '#087D5D'].includes(String(color || '').toUpperCase()) ? fallback : color);
  return { ...value, sharedPrimary: swap(value.sharedPrimary, DEFAULT_SYSTEM_PALETTE.sharedPrimary), dark: value.dark && { ...value.dark, primary: swap(value.dark.primary, DEFAULT_SYSTEM_PALETTE.dark.primary) }, light: value.light && { ...value.light, primary: swap(value.light.primary, DEFAULT_SYSTEM_PALETTE.light.primary) } };
}
// Só os tamanhos oferecidos são guardados; o padrão (1.15) não precisa ser gravado.
function fontScaleField(value) {
  return [1, 1.3, 1.45].includes(value?.fontScale) ? { fontScale: value.fontScale } : {};
}
function normalizedSystemPalette(saved) {
  const value = withoutOldDefaultGreen(saved);
  const validColor = color => /^#[0-9A-F]{6}$/i.test(String(color || ''));
  const legacySharedColor = !validColor(value?.sharedBackground) && value?.enabled?.dark === false && value?.enabled?.light === false && validColor(value?.sharedPrimary) && value.sharedPrimary.toUpperCase() !== DEFAULT_SYSTEM_PALETTE.sharedPrimary;
  return { ...fontScaleField(value), sharedPrimary: legacySharedColor ? DEFAULT_SYSTEM_PALETTE.sharedPrimary : validColor(value?.sharedPrimary) ? value.sharedPrimary.toUpperCase() : DEFAULT_SYSTEM_PALETTE.sharedPrimary, sharedBackground: validColor(value?.sharedBackground) ? value.sharedBackground.toUpperCase() : legacySharedColor ? value.sharedPrimary.toUpperCase() : null, sharedMenu: validColor(value?.sharedMenu) ? value.sharedMenu.toUpperCase() : null, sharedCompanyActive: validColor(value?.sharedCompanyActive) ? value.sharedCompanyActive.toUpperCase() : DEFAULT_SYSTEM_PALETTE.sharedCompanyActive, enabled: { dark: value?.enabled?.dark !== false, light: value?.enabled?.light !== false }, ...Object.fromEntries(['dark', 'light'].map(theme => [theme, Object.fromEntries(['primary', 'secondary'].map(key => [key, validColor(value?.[theme]?.[key]) ? value[theme][key].toUpperCase() : DEFAULT_SYSTEM_PALETTE[theme][key]]))])) };
}
function systemSurfaceColor(base, tint, ratio) {
  const [br, bg, bb] = studioHexToRgb(base);
  const [tr, tg, tb] = studioHexToRgb(tint);
  return `#${[br, bg, bb].map((channel, index) => Math.round(channel * (1 - ratio) + [tr, tg, tb][index] * ratio).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}
function applySystemBackgroundForTheme(theme) {
  const root = document.documentElement;
  const palette = activeSystemPalette || DEFAULT_SYSTEM_PALETTE;
  const custom = palette.enabled?.[theme] === false && /^#[0-9A-F]{6}$/i.test(String(palette.sharedBackground || '')) ? palette.sharedBackground : null;
  const names = ['--bg', '--surface', '--surface-2', '--surface-3', '--text', '--muted', '--line', '--line-strong', '--control-bg'];
  root.toggleAttribute('data-custom-bg', Boolean(custom));
  if (!custom) { names.forEach(name => root.style.removeProperty(name)); return; }
  const dark = theme !== 'light';
  const bases = dark ? ['#081522', '#0E2032', '#132A3E', '#1B3850'] : ['#F2F7FA', '#FFFFFF', '#F5F9FB', '#E8F1F5'];
  const ratios = dark ? [0.68, 0.56, 0.42, 0.28] : [0.28, 0.22, 0.16, 0.12];
  const proposed = bases.map((base, index) => systemSurfaceColor(base, custom, ratios[index]));
  const text = colorContrastForeground(proposed);
  const useLightText = colorContrastLuminance(text) > 0.5;
  const [background, surface, surface2, surface3] = proposed.map(color => {
    // Keep custom surfaces readable even when a shared color is near mid-luminance.
    const target = useLightText ? '#000000' : '#FFFFFF';
    for (let step = 0; step <= 20; step++) {
      const adjusted = systemSurfaceColor(color, target, step / 20);
      if (colorContrastRatio(text, adjusted) >= 4.5) return adjusted;
    }
    return target;
  });
  const muted = systemSurfaceColor(background, text, 0.82);
  const safeMuted = [background, surface, surface2, surface3].every(bg => colorContrastRatio(muted, bg) >= 4.5) ? muted : text;
  const values = { '--bg': background, '--surface': surface, '--surface-2': surface2, '--surface-3': surface3, '--text': text, '--muted': safeMuted, '--line': useLightText ? 'rgba(151,188,211,.2)' : 'rgba(31,70,93,.15)', '--line-strong': useLightText ? 'rgba(151,188,211,.34)' : 'rgba(31,70,93,.27)', '--control-bg': surface };
  Object.entries(values).forEach(([name, value]) => root.style.setProperty(name, value));
}
function applySystemPaletteForTheme(theme = document.documentElement.dataset.theme) {
  const shell = document.getElementById('appShell');
  if (!shell) return;
  const colors = activeSystemPalette?.[theme] || DEFAULT_SYSTEM_PALETTE[theme] || DEFAULT_SYSTEM_PALETTE.dark;
  const primary = activeSystemPalette?.enabled?.[theme] === false ? (activeSystemPalette.sharedPrimary || DEFAULT_SYSTEM_PALETTE.sharedPrimary) : colors.primary;
  const secondary = colors.secondary;
  const fontScale = activeSystemPalette?.fontScale;
  if (fontScale) document.documentElement.style.setProperty('--font-scale', fontScale);
  else document.documentElement.style.removeProperty('--font-scale');
  if (window.Chart) window.Chart.defaults.font.size = Math.round(12 * (fontScale || 1.15));
  shell.style.setProperty('--brand-primary', primary);
  shell.style.setProperty('--brand-primary-hover', `color-mix(in srgb, ${primary} 84%, white)`);
  shell.style.setProperty('--brand-contrast', studioContrastColor(primary));
  const companyActive = activeSystemPalette?.sharedCompanyActive || DEFAULT_SYSTEM_PALETTE.sharedCompanyActive;
  shell.style.setProperty('--company-active-bg', companyActive);
  shell.style.setProperty('--company-active-text', studioContrastColor(companyActive));
  shell.style.setProperty('--studio-primary', primary);
  shell.style.setProperty('--focus-ring', `color-mix(in srgb, ${primary} 22%, transparent)`);
  shell.style.setProperty('--blue', secondary);
  shell.style.setProperty('--blue-soft', `color-mix(in srgb, ${secondary} 14%, transparent)`);
  const menuColor = /^#[0-9A-F]{6}$/i.test(String(activeSystemPalette?.sharedMenu || '')) ? activeSystemPalette.sharedMenu : null;
  const topbar = shell.querySelector('.topbar');
  if (menuColor) {
    const menuText = colorContrastForeground(menuColor, ['#17324A', '#F2F8FC']);
    const lightMenuText = colorContrastLuminance(menuText) > 0.5;
    shell.style.setProperty('--sidebar-bg', menuColor);
    shell.style.setProperty('--sidebar-text', menuText);
    const menuSearchBg = systemSurfaceColor(menuColor, lightMenuText ? '#FFFFFF' : '#17324A', 0.10);
    shell.style.setProperty('--sidebar-muted', colorContrastForeground([menuColor, menuSearchBg], [lightMenuText ? '#B8CCDC' : '#526B80', menuText]));
    shell.style.setProperty('--sidebar-search-bg', menuSearchBg);
    shell.style.setProperty('--sidebar-search-focus-bg', lightMenuText ? 'rgba(255,255,255,.16)' : 'rgba(23,50,74,.14)');
    topbar?.style.setProperty('--topbar-bg', menuColor);
    topbar?.style.setProperty('--topbar-text', menuText);
    topbar?.style.setProperty('--topbar-muted', colorContrastForeground([menuColor, menuSearchBg], [lightMenuText ? '#B8CCDC' : '#526B80', menuText]));
    topbar?.style.setProperty('--topbar-control-bg', lightMenuText ? 'rgba(255,255,255,.09)' : 'rgba(23,50,74,.08)');
    topbar?.style.setProperty('--topbar-control-border', lightMenuText ? 'rgba(255,255,255,.14)' : 'rgba(23,50,74,.18)');
    topbar?.style.setProperty('--topbar-control-hover-bg', lightMenuText ? 'rgba(255,255,255,.14)' : 'rgba(23,50,74,.14)');
  } else {
    ['--sidebar-bg','--sidebar-text','--sidebar-muted','--sidebar-search-bg','--sidebar-search-focus-bg'].forEach(name => shell.style.removeProperty(name));
    ['--topbar-bg','--topbar-text','--topbar-muted','--topbar-control-bg','--topbar-control-border','--topbar-control-hover-bg'].forEach(name => topbar?.style.removeProperty(name));
  }
  applySystemBackgroundForTheme(theme);
}
function clearSystemPaletteOverrides() {
  document.documentElement.style.removeProperty('--font-scale');
  const shell = document.getElementById('appShell');
  ['--brand-primary','--brand-primary-hover','--brand-contrast','--studio-primary','--company-active-bg','--company-active-text','--green','--green-soft','--focus-ring','--blue','--blue-soft','--sidebar-bg','--sidebar-text','--sidebar-muted','--sidebar-search-bg','--sidebar-search-focus-bg'].forEach(name => shell?.style.removeProperty(name));
  ['--topbar-bg','--topbar-text','--topbar-muted','--topbar-control-bg','--topbar-control-border','--topbar-control-hover-bg'].forEach(name => shell?.querySelector('.topbar')?.style.removeProperty(name));
  ['--bg','--surface','--surface-2','--surface-3','--text','--muted','--line','--line-strong','--control-bg'].forEach(name => document.documentElement.style.removeProperty(name));
}
let loadedSystemPaletteEndpoint = null;
function effectivePaletteEndpoint() {
  if (state.user?.role !== 'SUPER_ADMIN' && state.user?.organizationId) {
    return '/api/active-branding?org=' + encodeURIComponent(state.user.organizationId);
  }
  return paletteEndpoint();
}
async function loadAndApplySystemPalette() {
  if (!state.user) return;
  const endpoint = effectivePaletteEndpoint();
  if (loadedSystemPaletteEndpoint !== endpoint) {
    loadedSystemPaletteEndpoint = endpoint;
    activeSystemPalette = structuredClone(DEFAULT_SYSTEM_PALETTE);
    systemPaletteDraft = structuredClone(DEFAULT_SYSTEM_PALETTE);
    applySystemPaletteForTheme();
  }
  try {
    const data = await request(endpoint);
    if (endpoint !== effectivePaletteEndpoint()) return;
    activeSystemPalette = normalizedSystemPalette(data.palette);
    systemPaletteDraft = structuredClone(activeSystemPalette);
    applySystemPaletteForTheme();
    updateSystemColorsEntry();
  } catch (error) {
    if (error.status !== 403 && error.status !== 404) console.warn('[TechPlay] Não foi possível carregar as cores internas.', error);
  }
}
function updateSystemColorsEntry() {
  const button = document.querySelector('[data-action="open-system-colors"]');
  if (button) button.hidden = !(state.user?.role === 'SUPER_ADMIN' || (state.user?.role === 'TENANT_ADMIN' && state.user.organizationRole === 'ADMIN'));
}
function readThemePreference() { try { return localStorage.getItem(THEME_STORAGE_KEY); } catch (_) { return null; } }
function applyTheme(theme) { const value = theme === 'light' ? 'light' : 'dark'; document.documentElement.dataset.theme = value; applySystemPaletteForTheme(value); try { localStorage.setItem(THEME_STORAGE_KEY, value); } catch (_) {} const toggle = document.getElementById('themeToggle'); if (toggle) { const light = value === 'light'; const title = light ? 'Mudar para tema escuro' : 'Mudar para tema claro'; toggle.querySelector('.theme-toggle-symbol').textContent = light ? '☾' : '☀'; const label = toggle.querySelector('[data-theme-label]'); if (label) label.textContent = translateText(light ? 'Tema escuro' : 'Tema claro'); toggle.title = translateText(title); toggle.setAttribute('aria-label', toggle.title); toggle.setAttribute('aria-pressed', light ? 'true' : 'false'); } }
const LANGUAGE_STORAGE_KEY = 'tecplay-language';
const LANGUAGE_NAMES = { pt: 'Português', en: 'English', es: 'Español' };
const LANGUAGE_FLAGS = { pt: '🇧🇷', en: '🇺🇸', es: '🇪🇸' };
const LANGUAGE_DISPLAY_NAMES = { pt: 'Português (Brasil)', en: 'English', es: 'Español' };
const LANGUAGE_LOCALES = { pt: 'pt-BR', en: 'en-US', es: 'es-ES' };
const LANGUAGE_TRANSLATIONS = {
  en: {
    'Ver localização': 'View location',
    'Ativar áudio': 'Enable audio', 'Desativar áudio': 'Disable audio',
    'O navegador bloqueou o áudio. Tente ativá-lo novamente.': 'The browser blocked audio. Try enabling it again.',
      'Identidade do sistema': 'System identity', 'Configure a logo do login e do menu, o favicon e o nome da aba.': 'Configure the sign-in and menu logo, favicon, and tab name.',
      'Logo do sistema': 'System logo', 'Usada no login e no menu do Studio.': 'Used on the sign-in screen and in the Studio menu.',
    'Idioma': 'Language', 'Selecionar idioma': 'Select language', 'E-mail': 'Email', 'Senha': 'Password', 'Entrar': 'Sign in', 'Continuar com Google': 'Continue with Google', 'Acesso social': 'Social sign-in', 'ou': 'or', 'Sair': 'Sign out',
    'Tema claro': 'Light theme', 'Tema escuro': 'Dark theme', 'Mudar para tema claro': 'Switch to light theme', 'Mudar para tema escuro': 'Switch to dark theme',
    'Dashboard': 'Dashboard', 'Visão Geral': 'Dashboard', 'Controle de licenças e telas': 'License and device control', 'Empresas': 'Customers', 'Empresas e administradores': 'Companies and administrators', 'Configurações do usuário': 'User settings', 'Configurações do usuário salvas.': 'User settings saved.', 'CONTA': 'ACCOUNT', 'EMPRESA': 'COMPANY', 'Loja de módulos': 'Module store', 'Configurações': 'Settings',
    'Empresas vinculadas': 'Linked companies', 'Empresas do seu escopo': 'Organizations in your scope', 'Licenças': 'Licenses', 'Direitos individuais de uso': 'Individual usage rights',
    'Telas': 'Terminals', 'Players': 'Players', 'Telas e conectividade': 'Terminals, devices and connectivity', 'Playlists': 'Playlists', 'Arquivos': 'Files', 'Biblioteca': 'Library', 'Biblioteca de arquivos': 'File library', 'Pastas': 'Folders', 'Nova pasta': 'New folder', 'Adicionar à playlist': 'Add to playlist', 'Nenhum arquivo enviado ainda.': 'No files uploaded yet.', 'Todos os arquivos': 'All files', 'Selecione a playlist': 'Select a playlist',
    'Conteúdo e playlists das telas': 'Terminal content and scheduling', 'Ativações': 'Activations', 'Solicitações temporárias': 'Temporary requests',
    'Auditoria': 'Audit', 'Histórico de ações administrativas': 'Administrative action history', 'Personalização': 'Personalization', 'Personalize a identidade visual do Studio.': 'Customize the Studio visual identity.', 'Relatórios': 'Reports', 'Exibições de conteúdo': 'Content playback', 'Reproduções': 'Plays', 'Conteúdo': 'Content', 'Primeira exibição': 'First played', 'Última exibição': 'Last played', 'Gerar relatório': 'Generate report',
    'Empresas cadastradas': 'Registered customers', 'Empresa': 'Customer', 'Status': 'Status', 'Utilizadas': 'Used', 'Disponíveis': 'Available', 'Ações': 'Actions',
    'Nova empresa': 'New customer', 'Ver': 'View', 'Editar': 'Edit', 'Aplicativo / White Label': 'App / White Label', 'Suspender': 'Suspend', 'Reativar': 'Reactivate',
    'Total de licenças': 'Total licenses', 'Na conta inteira': 'Across the account', 'Alocadas para esta empresa': 'Allocated to this company', 'Em uso': 'In use', 'Vinculadas a telas ativas': 'Assigned to active screens', 'Livres para distribuir': 'Available to distribute', 'Podem ativar novas telas': 'Can activate new screens', 'Saldo de licenças da conta': 'Account license balance', 'Distribuição em números entre as empresas da conta.': 'License counts across account companies.', 'Quantidade de licenças da empresa': 'Company license quantity', 'Uma licença permite ativar uma tela.': 'One license activates one screen.', 'Quantidade por empresa': 'Quantity by company', 'Licenças distribuídas e utilizadas.': 'Allocated and used licenses.', 'Informe quantas telas cada empresa poderá ativar.': 'Set how many screens each company can activate.', 'A quantidade será adicionada ao saldo da empresa e poderá ser usada para ativar telas.': 'The quantity will be added to the company balance and can activate screens.',
    'Nenhuma tela aguardando ativação': 'No device waiting for activation', 'Quando uma TV solicitar acesso, ela aparecerá aqui.': 'When a TV requests access, it will appear here.', 'Solicitações de ativação': 'Activation requests', 'Vincule as TVs que estão aguardando acesso.': 'Link TVs waiting for access.', 'Não foi possível carregar as solicitações agora.': 'Could not load requests right now.',
    'Adicionar licenças': 'Add licenses', 'Registro de licenças': 'License registry', 'Todas as empresas': 'All customers', 'Pesquisar': 'Search',
    'Licença, tela ou empresa': 'License, terminal or customer', 'Pesquisar licença, tela ou empresa': 'Search license, terminal or customer',
    'Controle por empresa': 'Control by customer', 'Licenças da sua empresa': 'Your customer licenses', 'Tipo': 'Type', 'Tela': 'Tela',
    'Validade': 'Validity', 'Proprietário': 'Owner', 'Alocada para': 'Allocated to', 'Detalhes': 'Details', 'Nenhuma licença': 'No licenses',
    'As licenças aparecerão aqui.': 'Licenses will appear here.', 'Nenhuma licença encontrada para essa busca.': 'No license found for this search.',
    'Equipamento e estado atual das telas': 'Hardware and current device status', 'Telas vinculadas': 'Linked devices', 'Dispositivo': 'Device',
    'Conexão': 'Connection', 'Playlist': 'Playlist', 'Localização': 'Location', 'Nenhuma tela cadastrada': 'No terminals registered',
    'Ative um player pelo fluxo de ativação.': 'Activate a player through the activation flow.', 'Nenhuma playlist': 'No playlist', 'Sem localização': 'No location',
    'Selecionar playlist': 'Select playlist', 'Editar playlist': 'Edit playlist', 'Ver prévia da tela': 'View screen preview', 'Nenhuma playlist vinculada': 'No playlist assigned', 'Substituir': 'Replace', 'Desativar': 'Deactivate', 'Nenhuma playlist criada ainda.': 'No playlist created yet.',
    'Crie uma playlist para começar a programar as telas.': 'Create a playlist to start scheduling terminals.', 'Nome': 'Name', 'Itens': 'Items',
    'Duração aproximada': 'Approximate duration', 'Telas associadas': 'Associated terminals', 'Atualizada em': 'Updated at', 'Nova playlist': 'New playlist',
    'Criar playlist': 'Create playlist', 'Duplicar': 'Duplicate', 'Excluir': 'Delete', 'Salvar playlist': 'Save playlist', 'Biblioteca': 'Library',
    'Adicionar mídia': 'Add media', 'Adicionar conteúdo à playlist': 'Add content to playlist', 'Escolher fonte de conteúdo': 'Choose content source', 'As fontes escolhidas aqui ficam associadas a esta playlist.': 'Sources selected here are linked to this playlist.', 'Voltar à biblioteca': 'Back to the library', 'Itens da playlist': 'Playlist items', 'Salvar playlist': 'Save playlist', 'Arraste imagens ou vídeos aqui': 'Drag images or videos here',
    'Módulos': 'Modules', 'Permissões': 'Permissions', 'Usuários': 'Users', 'Resumo': 'Summary', 'Telas': 'Terminals',
    'Eventos': 'Events', 'Todas as ações': 'All actions', 'Inserções': 'Insertions', 'Alterações': 'Updates', 'Exclusões e recolhimentos': 'Deletions and reclaim',
    'Suspensões e desativações': 'Suspensions and deactivations', 'Ativações e reativações': 'Activations and reactivations', 'Usuários e acessos': 'Users and access',
    'Mídia e playlists': 'Media and playlists', 'Personalização e builds': 'Personalization and builds', 'Filtrar por empresa': 'Filter by customer',
    'Cancelar': 'Cancel', 'Aplicar': 'Apply', 'Fechar': 'Close', 'Confirmar': 'Confirm', 'Salvar': 'Save', 'Salvar configurações': 'Save settings',
    'Gerar APK': 'Generate APK', 'Restaurar identidade padrão TecPlay': 'Restore default TecPlay identity', 'Logo da marca': 'Brand logo',
    'Envie uma logo e escolha como ela será usada no aplicativo.': 'Upload a logo and choose how it will be used in the app.',
    'Restaurar identidade padrão Tec Play': 'Restore default Tec Play identity',
    'Envie uma logo e o Tec Play cuida do resto. O sistema gera automaticamente o ícone, o banner para Android TV e a tela de abertura.': 'Upload a logo and Tec Play will take care of the rest. The system automatically generates the app icon, Android TV banner, and splash screen.',
    'Identidade do aplicativo': 'App identity', 'configuração por organização': 'organization configuration', 'configuração por empresa': 'organization configuration', 'Nome do aplicativo': 'App name',
    'Cor principal': 'Primary color', 'Cor de fundo': 'Background color', 'Gerados automaticamente': 'Automatically generated',
    'Preview do aplicativo': 'App preview', 'Histórico de builds': 'Build history', 'Download APK': 'Download APK',
    'Ativo': 'Active', 'Disponível': 'Available', 'Suspenso': 'Suspended', 'Autorizado': 'Authorized', 'Pendente': 'Pending', 'Revogado': 'Revoked',
    'Expirado': 'Expired', 'Inativo': 'Inactive', 'Offline': 'Offline', 'Online': 'Online', 'Nunca': 'Never', 'Sem prazo': 'No expiration',
    'Carregando...': 'Loading...', 'Nenhuma empresa cadastrada': 'No customers registered', 'Crie a primeira empresa para começar.': 'Create the first customer to get started.',
    'Não foi possível carregar esta tela.': 'This screen could not be loaded.', 'Nenhuma tela com localização cadastrada.': 'No terminal with a registered location.', 'Defina a localização em Telas para exibir o equipamento no mapa.': 'Set the location in Terminals to display the device on the map.',
    'Idioma': 'Language', 'SUPER ADMIN': 'SUPER ADMIN', 'TENANT ADMIN': 'TENANT ADMIN', 'Super administrador': 'Super administrator', 'Administrador': 'Administrator'
  },
  es: {
    'Ver localização': 'Ver ubicación',
    'Ativar áudio': 'Activar audio', 'Desativar áudio': 'Desactivar audio',
    'O navegador bloqueou o áudio. Tente ativá-lo novamente.': 'El navegador bloqueó el audio. Intenta activarlo de nuevo.',
      'Identidade do sistema': 'Identidad del sistema', 'Configure a logo do login e do menu, o favicon e o nome da aba.': 'Configure el logo de acceso y menú, el favicon y el nombre de la pestaña.',
      'Logo do sistema': 'Logo del sistema', 'Usada no login e no menu do Studio.': 'Se usa en el acceso y en el menú del Studio.',
    'Idioma': 'Idioma', 'Selecionar idioma': 'Seleccionar idioma', 'E-mail': 'Correo electrónico', 'Senha': 'Contraseña', 'Entrar': 'Ingresar', 'Continuar com Google': 'Continuar con Google', 'Acesso social': 'Acceso social', 'ou': 'o', 'Sair': 'Salir',
    'Tema claro': 'Tema claro', 'Tema escuro': 'Tema oscuro', 'Mudar para tema claro': 'Cambiar a tema claro', 'Mudar para tema escuro': 'Cambiar a tema oscuro',
    'Dashboard': 'Panel', 'Visão Geral': 'Panel', 'Controle de licenças e telas': 'Control de licencias y dispositivos', 'Empresas': 'Empresas', 'Empresas e administradores': 'Empresas y administradores', 'Configurações do usuário': 'Configuración del usuario', 'Configurações do usuário salvas.': 'Configuración del usuario guardada.', 'CONTA': 'CUENTA', 'EMPRESA': 'EMPRESA', 'Loja de módulos': 'Tienda de módulos', 'Configurações': 'Configuración',
    'Empresas vinculadas': 'Empresas vinculadas', 'Empresas do seu escopo': 'Organizaciones de su alcance', 'Licenças': 'Licencias', 'Direitos individuais de uso': 'Derechos individuales de uso',
    'Telas': 'Terminales', 'Players': 'Players', 'Telas e conectividade': 'Terminales, dispositivos y conectividad', 'Playlists': 'Playlists', 'Biblioteca': 'Biblioteca',
    'Conteúdo e playlists das telas': 'Contenido y programación de terminales', 'Ativações': 'Activaciones', 'Solicitações temporárias': 'Solicitudes temporales',
    'Auditoria': 'Auditoría', 'Histórico de ações administrativas': 'Historial de acciones administrativas', 'Personalização': 'Personalización', 'Personalize a identidade visual do Studio.': 'Personaliza la identidad visual del Studio.', 'Relatórios': 'Informes', 'Exibições de conteúdo': 'Reproducciones de contenido', 'Reproduções': 'Reproducciones', 'Conteúdo': 'Contenido', 'Primeira exibição': 'Primera reproducción', 'Última exibição': 'Última reproducción', 'Gerar relatório': 'Generar informe',
    'Empresas cadastradas': 'Clientes registrados', 'Empresa': 'Empresa', 'Status': 'Estado', 'Utilizadas': 'Utilizadas', 'Disponíveis': 'Disponibles', 'Ações': 'Acciones',
    'Nova empresa': 'Nuevo cliente', 'Ver': 'Ver', 'Editar': 'Editar', 'Aplicativo / White Label': 'Aplicación / White Label', 'Suspender': 'Suspender', 'Reativar': 'Reactivar',
    'Total de licenças': 'Licencias totales', 'Na conta inteira': 'En toda la cuenta', 'Alocadas para esta empresa': 'Asignadas a esta empresa', 'Em uso': 'En uso', 'Vinculadas a telas ativas': 'Vinculadas a pantallas activas', 'Livres para distribuir': 'Disponibles para distribuir', 'Podem ativar novas telas': 'Pueden activar nuevas pantallas', 'Saldo de licenças da conta': 'Saldo de licencias de la cuenta', 'Distribuição em números entre as empresas da conta.': 'Cantidad de licencias entre las empresas de la cuenta.', 'Quantidade de licenças da empresa': 'Cantidad de licencias de la empresa', 'Uma licença permite ativar uma tela.': 'Una licencia permite activar una pantalla.', 'Quantidade por empresa': 'Cantidad por empresa', 'Licenças distribuídas e utilizadas.': 'Licencias distribuidas y utilizadas.', 'Informe quantas telas cada empresa poderá ativar.': 'Indique cuántas pantallas puede activar cada empresa.', 'A quantidade será adicionada ao saldo da empresa e poderá ser usada para ativar telas.': 'La cantidad se añadirá al saldo de la empresa y podrá usarse para activar pantallas.',
    'Nenhuma tela aguardando ativação': 'Ningún dispositivo espera activación', 'Quando uma TV solicitar acesso, ela aparecerá aqui.': 'Cuando un televisor solicite acceso, aparecerá aquí.', 'Solicitações de ativação': 'Solicitudes de activación', 'Vincule as TVs que estão aguardando acesso.': 'Vincule los televisores que esperan acceso.', 'Não foi possível carregar as solicitações agora.': 'No se pudieron cargar las solicitudes ahora.',
    'Adicionar licenças': 'Añadir licencias', 'Registro de licenças': 'Registro de licencias', 'Todas as empresas': 'Todos los clientes', 'Pesquisar': 'Buscar',
    'Licença, tela ou empresa': 'Licencia, terminal o cliente', 'Pesquisar licença, tela ou empresa': 'Buscar licencia, terminal o cliente',
    'Controle por empresa': 'Control por cliente', 'Licenças da sua empresa': 'Licencias de su cliente', 'Tipo': 'Tipo', 'Tela': 'Tela',
    'Validade': 'Validez', 'Proprietário': 'Propietario', 'Alocada para': 'Asignada a', 'Detalhes': 'Detalles', 'Nenhuma licença': 'Ninguna licencia',
    'As licenças aparecerão aqui.': 'Las licencias aparecerán aquí.', 'Nenhuma licença encontrada para essa busca.': 'No se encontraron licencias para esta búsqueda.',
    'Equipamento e estado atual das telas': 'Hardware y estado actual de los dispositivos', 'Telas vinculadas': 'Telas vinculadas', 'Dispositivo': 'Dispositivo',
    'Conexão': 'Conexión', 'Playlist': 'Playlist', 'Localização': 'Ubicación', 'Nenhuma tela cadastrada': 'No hay terminales registrados',
    'Ative um player pelo fluxo de ativação.': 'Activa un player mediante el flujo de activación.', 'Nenhuma playlist': 'Ninguna playlist', 'Sem localização': 'Sin ubicación',
    'Selecionar playlist': 'Seleccionar playlist', 'Editar playlist': 'Editar playlist', 'Ver prévia da tela': 'Ver vista previa de la pantalla', 'Nenhuma playlist vinculada': 'Ninguna playlist vinculada', 'Substituir': 'Reemplazar', 'Desativar': 'Desactivar', 'Nenhuma playlist criada ainda.': 'Aún no hay playlists creadas.',
    'Crie uma playlist para começar a programar as telas.': 'Crea una playlist para comenzar a programar los terminales.', 'Nome': 'Nombre', 'Itens': 'Elementos',
    'Duração aproximada': 'Duración aproximada', 'Telas associadas': 'Terminales asociados', 'Atualizada em': 'Actualizada el', 'Nova playlist': 'Nueva playlist',
    'Criar playlist': 'Crear playlist', 'Duplicar': 'Duplicar', 'Excluir': 'Eliminar', 'Salvar playlist': 'Guardar playlist', 'Biblioteca': 'Biblioteca',
    'Adicionar mídia': 'Añadir contenido', 'Adicionar conteúdo à playlist': 'Añadir contenido a la playlist', 'Escolher fonte de conteúdo': 'Elegir fuente de contenido', 'As fontes escolhidas aqui ficam associadas a esta playlist.': 'Las fuentes elegidas aquí se vinculan a esta playlist.', 'Voltar à biblioteca': 'Volver a la biblioteca', 'Itens da playlist': 'Elementos de la playlist', 'Arraste imagens ou vídeos aqui': 'Arrastra imágenes o vídeos aquí',
    'Módulos': 'Módulos', 'Permissões': 'Permisos', 'Usuários': 'Usuarios', 'Resumo': 'Resumen', 'Eventos': 'Eventos', 'Todas as ações': 'Todas las acciones',
    'Inserções': 'Inserciones', 'Alterações': 'Cambios', 'Exclusões e recolhimentos': 'Eliminaciones y retiros', 'Suspensões e desativações': 'Suspensiones y desactivaciones',
    'Ativações e reativações': 'Activaciones y reactivaciones', 'Usuários e acessos': 'Usuarios y accesos', 'Mídia e playlists': 'Contenido y playlists',
    'Personalização e builds': 'Personalización y builds', 'Filtrar por empresa': 'Filtrar por empresa', 'Cancelar': 'Cancelar', 'Aplicar': 'Aplicar',
    'Fechar': 'Cerrar', 'Confirmar': 'Confirmar', 'Salvar': 'Guardar', 'Salvar configurações': 'Guardar configuración', 'Gerar APK': 'Generar APK',
    'Restaurar identidade padrão Tec Play': 'Restaurar identidad predeterminada de Tec Play', 'Restaurar identidade padrão TecPlay': 'Restaurar identidad predeterminada de TecPlay', 'Logo da marca': 'Logo de la marca',
    'Envie uma logo e o Tec Play cuida do resto. O sistema gera automaticamente o ícone, o banner para Android TV e a tela de abertura.': 'Sube un logo y Tec Play se encarga del resto. El sistema genera automáticamente el icono, el banner para Android TV y la pantalla de inicio.',
    'Identidade do aplicativo': 'Identidad de la aplicación', 'configuração por organização': 'configuración por organización', 'configuração por empresa': 'configuración por organización', 'Nome do aplicativo': 'Nombre de la aplicación',
    'Cor principal': 'Color principal', 'Cor de fundo': 'Color de fondo', 'Gerados automaticamente': 'Generados automáticamente', 'Preview do aplicativo': 'Vista previa de la aplicación',
    'Histórico de builds': 'Historial de builds', 'Download APK': 'Descargar APK', 'Ativo': 'Activo', 'Disponível': 'Disponible', 'Suspenso': 'Suspendido',
    'Autorizado': 'Autorizado', 'Pendente': 'Pendiente', 'Revogado': 'Revocado', 'Expirado': 'Expirado', 'Inativo': 'Inactivo', 'Offline': 'Sin conexión',
    'Online': 'En línea', 'Nunca': 'Nunca', 'Sem prazo': 'Sin vencimiento', 'Carregando...': 'Cargando...', 'Nenhuma empresa cadastrada': 'No hay clientes registrados',
    'Crie a primeira empresa para começar.': 'Crea el primer cliente para comenzar.', 'Não foi possível carregar esta tela.': 'No se pudo cargar esta pantalla.',
    'Nenhuma tela com localização cadastrada.': 'No hay terminales con ubicación registrada.', 'Defina a localização em Telas para exibir o equipamento no mapa.': 'Define la ubicación en Terminales para mostrar el equipo en el mapa.', 'SUPER ADMIN': 'SUPER ADMIN', 'TENANT ADMIN': 'ADMINISTRADOR'
  }
};
LANGUAGE_TRANSLATIONS.en['Playlists'] = 'Programming';
LANGUAGE_TRANSLATIONS.es['Playlists'] = 'Programación';
Object.assign(LANGUAGE_TRANSLATIONS.en, { 'Usuários disponíveis': 'Available users', 'selecionados': 'selected', 'Ver todas as empresas': 'View all companies', 'Selecione um usuário.': 'Select a user.', 'Usuários vinculados à empresa.': 'Users linked to the company.' });
Object.assign(LANGUAGE_TRANSLATIONS.es, { 'Usuários disponíveis': 'Usuarios disponibles', 'selecionados': 'seleccionados', 'Ver todas as empresas': 'Ver todas las empresas', 'Selecione um usuário.': 'Selecciona un usuario.', 'Usuários vinculados à empresa.': 'Usuarios vinculados a la empresa.' });
Object.assign(LANGUAGE_TRANSLATIONS.en, { 'Usuário ou e-mail': 'Username or email', 'Usuário ou e-mail da conta': 'Account username or email', 'Senha atual': 'Current password', 'Senha atual inválida.': 'Invalid current password.', 'Senha fora dos limites permitidos.': 'Password outside allowed limits.', 'Informe um usuário ou e-mail.': 'Enter a username or email.' });
Object.assign(LANGUAGE_TRANSLATIONS.es, { 'Usuário ou e-mail': 'Usuario o correo electrónico', 'Usuário ou e-mail da conta': 'Usuario o correo de la cuenta', 'Senha atual': 'Contraseña actual', 'Senha atual inválida.': 'Contraseña actual incorrecta.', 'Senha fora dos limites permitidos.': 'Contraseña fuera de los límites permitidos.', 'Informe um usuário ou e-mail.': 'Ingrese un usuario o correo.' });
LANGUAGE_TRANSLATIONS.en['Perfil'] = 'Role';
LANGUAGE_TRANSLATIONS.es['Perfil'] = 'Perfil';
LANGUAGE_TRANSLATIONS.en['Administrador'] = 'Administrator';
LANGUAGE_TRANSLATIONS.es['Administrador'] = 'Administrador';
LANGUAGE_TRANSLATIONS.en['Notícias'] = 'News';
LANGUAGE_TRANSLATIONS.es['Notícias'] = 'Noticias';
Object.assign(LANGUAGE_TRANSLATIONS.en, {
  'Entre na sua conta': 'Sign in to your account', 'Acesse o TecPlay para gerenciar suas telas e conteúdos.': 'Access TecPlay to manage your screens and content.', 'Crie sua conta': 'Create your account', 'Cadastre seu acesso e a empresa que você vai administrar.': 'Create your access and the company you will manage.', 'Seu nome': 'Your name', 'Nome da empresa': 'Company name', 'Confirmar senha': 'Confirm password', 'Criar conta': 'Create account', 'Não tem uma conta?': 'New to TecPlay?', 'Já tem uma conta?': 'Already have an account?', 'Use seu e-mail e senha ou uma conta Google vinculada.': 'Use your email and password or a linked Google account.', 'Conta Google sem acesso autorizado. Use seu e-mail e senha.': 'This Google account is not authorized. Use your email and password.', 'Não foi possível entrar com Google. Tente novamente.': 'Could not sign in with Google. Try again.', 'Informe seu nome e o nome da empresa.': 'Enter your name and company name.', 'Informe um e-mail válido.': 'Enter a valid email address.', 'A senha precisa ter de 8 a 72 caracteres.': 'Password must have at least 8 characters and no more than 72 bytes.', 'As senhas não coincidem.': 'Passwords do not match.', 'Este e-mail já está cadastrado.': 'This email is already registered.', 'Cadastro concluído. Bem-vindo ao TecPlay.': 'Account created. Welcome to TecPlay.'
});
Object.assign(LANGUAGE_TRANSLATIONS.es, {
  'Entre na sua conta': 'Inicia sesión en tu cuenta', 'Acesse o TecPlay para gerenciar suas telas e conteúdos.': 'Accede a TecPlay para administrar tus pantallas y contenidos.', 'Crie sua conta': 'Crea tu cuenta', 'Cadastre seu acesso e a empresa que você vai administrar.': 'Registra tu acceso y la empresa que administrarás.', 'Seu nome': 'Tu nombre', 'Nome da empresa': 'Nombre de la empresa', 'Confirmar senha': 'Confirmar contraseña', 'Criar conta': 'Crear cuenta', 'Não tem uma conta?': '¿Aún no tienes cuenta?', 'Já tem uma conta?': '¿Ya tienes una cuenta?', 'Use seu e-mail e senha ou uma conta Google vinculada.': 'Usa tu correo y contraseña o una cuenta de Google vinculada.', 'Conta Google sem acesso autorizado. Use seu e-mail e senha.': 'Esta cuenta de Google no tiene acceso. Usa tu correo y contraseña.', 'Não foi possível entrar com Google. Tente novamente.': 'No se pudo iniciar sesión con Google. Inténtalo de nuevo.', 'Informe seu nome e o nome da empresa.': 'Ingresa tu nombre y el de la empresa.', 'Informe um e-mail válido.': 'Ingresa un correo electrónico válido.', 'A senha precisa ter de 8 a 72 caracteres.': 'La contraseña debe tener al menos 8 caracteres y un máximo de 72 bytes.', 'As senhas não coincidem.': 'Las contraseñas no coinciden.', 'Este e-mail já está cadastrado.': 'Este correo ya está registrado.', 'Cadastro concluído. Bem-vindo ao TecPlay.': 'Cuenta creada. Bienvenido a TecPlay.'
});
LANGUAGE_TRANSLATIONS.en["Complete seu cadastro"] = "Complete your registration";
LANGUAGE_TRANSLATIONS.es["Complete seu cadastro"] = "Completa tu registro";
LANGUAGE_TRANSLATIONS.en["Confirme seu nome e informe o nome da empresa para criar sua conta Google no TecPlay."] = "Confirm your name and enter your company name to create your TecPlay account with Google.";
LANGUAGE_TRANSLATIONS.es["Confirme seu nome e informe o nome da empresa para criar sua conta Google no TecPlay."] = "Confirma tu nombre e indica el nombre de la empresa para crear tu cuenta de TecPlay con Google.";
LANGUAGE_TRANSLATIONS.en["Concluir cadastro"] = "Complete registration";
LANGUAGE_TRANSLATIONS.es["Concluir cadastro"] = "Completar registro";
LANGUAGE_TRANSLATIONS.en["Voltar ao login"] = "Back to sign in";
LANGUAGE_TRANSLATIONS.es["Voltar ao login"] = "Volver al inicio de sesión";
LANGUAGE_TRANSLATIONS.en["Entre ou crie sua conta com Google."] = "Sign in or create your account with Google.";
LANGUAGE_TRANSLATIONS.es["Entre ou crie sua conta com Google."] = "Inicia sesión o crea tu cuenta con Google.";
LANGUAGE_TRANSLATIONS.en["Sessão de cadastro expirada. Entre com Google novamente."] = "Registration session expired. Sign in with Google again.";
LANGUAGE_TRANSLATIONS.es["Sessão de cadastro expirada. Entre com Google novamente."] = "La sesión de registro caducó. Inicia sesión con Google de nuevo.";
LANGUAGE_TRANSLATIONS.en['Redirecionando...'] = 'Redirecting...';
LANGUAGE_TRANSLATIONS.es['Redirecionando...'] = 'Redirigiendo...';
LANGUAGE_TRANSLATIONS.en['Previsão do tempo'] = 'Weather forecast';
LANGUAGE_TRANSLATIONS.es['Previsão do tempo'] = 'Pronóstico del tiempo';
LANGUAGE_TRANSLATIONS.en['Música'] = 'Music';
LANGUAGE_TRANSLATIONS.es['Música'] = 'Música';
LANGUAGE_TRANSLATIONS.en['Voos'] = 'Flights';
LANGUAGE_TRANSLATIONS.es['Voos'] = 'Vuelos';
LANGUAGE_TRANSLATIONS.en['Campeonatos'] = 'Championships';
LANGUAGE_TRANSLATIONS.es['Campeonatos'] = 'Campeonatos';
LANGUAGE_TRANSLATIONS.en['Hora certa'] = 'Exact time';
LANGUAGE_TRANSLATIONS.es['Hora certa'] = 'Hora exacta';
LANGUAGE_TRANSLATIONS.en['Áudios'] = 'Audio';
LANGUAGE_TRANSLATIONS.es['Áudios'] = 'Audio';
LANGUAGE_TRANSLATIONS.en['Configure os campeonatos que serão exibidos nas telas.'] = 'Configure the championships shown on the terminals.';
LANGUAGE_TRANSLATIONS.es['Configure os campeonatos que serão exibidos nas telas.'] = 'Configura los campeonatos que se mostrarán en los terminales.';
LANGUAGE_TRANSLATIONS.en['Configure a hora certa que será exibida nas telas.'] = 'Configure the exact time shown on the terminals.';
LANGUAGE_TRANSLATIONS.es['Configure a hora certa que será exibida nas telas.'] = 'Configura la hora exacta que se mostrará en los terminales.';
LANGUAGE_TRANSLATIONS.en['Configure as chegadas e partidas aéreas das telas.'] = 'Configure the arrivals and departures shown on the terminals.';
LANGUAGE_TRANSLATIONS.es['Configure as chegadas e partidas aéreas das telas.'] = 'Configura las llegadas y salidas que se mostrarán en los terminales.';
LANGUAGE_TRANSLATIONS.en['Movimentação aérea'] = 'Flight activity';
LANGUAGE_TRANSLATIONS.es['Movimentação aérea'] = 'Movimiento aéreo';
LANGUAGE_TRANSLATIONS.en['Chegadas'] = 'Arrivals';
LANGUAGE_TRANSLATIONS.es['Chegadas'] = 'Llegadas';
LANGUAGE_TRANSLATIONS.en['Partidas'] = 'Departures';
LANGUAGE_TRANSLATIONS.es['Partidas'] = 'Salidas';
LANGUAGE_TRANSLATIONS.en['Chegadas aéreas'] = 'Air arrivals';
LANGUAGE_TRANSLATIONS.es['Chegadas aéreas'] = 'Llegadas aéreas';
LANGUAGE_TRANSLATIONS.en['Partidas aéreas'] = 'Air departures';
LANGUAGE_TRANSLATIONS.es['Partidas aéreas'] = 'Salidas aéreas';
LANGUAGE_TRANSLATIONS.en['Chegadas e partidas aéreas'] = 'Air arrivals and departures';
LANGUAGE_TRANSLATIONS.es['Chegadas e partidas aéreas'] = 'Llegadas y salidas aéreas';
LANGUAGE_TRANSLATIONS.en['Voos previstos para pousar'] = 'Flights scheduled to land';
LANGUAGE_TRANSLATIONS.es['Voos previstos para pousar'] = 'Vuelos previstos para aterrizar';
LANGUAGE_TRANSLATIONS.en['Voos previstos para decolar'] = 'Flights scheduled to depart';
LANGUAGE_TRANSLATIONS.es['Voos previstos para decolar'] = 'Vuelos previstos para despegar';
LANGUAGE_TRANSLATIONS.en['Nenhuma chegada configurada'] = 'No arrivals configured';
LANGUAGE_TRANSLATIONS.es['Nenhuma chegada configurada'] = 'No hay llegadas configuradas';
LANGUAGE_TRANSLATIONS.en['Nenhuma partida configurada'] = 'No departures configured';
LANGUAGE_TRANSLATIONS.es['Nenhuma partida configurada'] = 'No hay salidas configuradas';
LANGUAGE_TRANSLATIONS.en['Selecione um aeroporto para acompanhar os voos.'] = 'Select an airport to track flights.';
LANGUAGE_TRANSLATIONS.es['Selecione um aeroporto para acompanhar os voos.'] = 'Selecciona un aeropuerto para seguir los vuelos.';
LANGUAGE_TRANSLATIONS.en['Prévia do conteúdo'] = 'Content preview';
LANGUAGE_TRANSLATIONS.es['Prévia do conteúdo'] = 'Vista previa del contenido';
LANGUAGE_TRANSLATIONS.en['Print do conteúdo'] = 'Content snapshot';
LANGUAGE_TRANSLATIONS.es['Print do conteúdo'] = 'Captura del contenido';
LANGUAGE_TRANSLATIONS.en['IP do equipamento'] = 'Device IP';
LANGUAGE_TRANSLATIONS.es['IP do equipamento'] = 'IP del dispositivo';
LANGUAGE_TRANSLATIONS.en['Equipamento, prévia de conteúdo e conectividade das telas'] = 'Hardware, content preview and device connectivity';
LANGUAGE_TRANSLATIONS.es['Equipamento, prévia de conteúdo e conectividade das telas'] = 'Hardware, vista previa del contenido y conectividad de los dispositivos';
LANGUAGE_TRANSLATIONS.en['Ícones grandes'] = 'Large icons';
LANGUAGE_TRANSLATIONS.en['Ícones pequenos'] = 'Small icons';
LANGUAGE_TRANSLATIONS.en['Lista'] = 'List';
LANGUAGE_TRANSLATIONS.en['Resolução'] = 'Resolution';
LANGUAGE_TRANSLATIONS.en['Resolução recomendada'] = 'Recommended resolution';
LANGUAGE_TRANSLATIONS.en['Largura × altura recomendadas'] = 'Recommended width × height';
LANGUAGE_TRANSLATIONS.en['Formato'] = 'Format';
LANGUAGE_TRANSLATIONS.en['Arraste arquivos para uma pasta'] = 'Drag files onto a folder';
LANGUAGE_TRANSLATIONS.en['Empresa'] = 'Company';
LANGUAGE_TRANSLATIONS.en['Arquivo do relatório'] = 'Report file';
LANGUAGE_TRANSLATIONS.en['Selecione uma empresa primeiro'] = 'Select a company first';
LANGUAGE_TRANSLATIONS.en['Nenhum arquivo disponível'] = 'No file available';
LANGUAGE_TRANSLATIONS.en['Todos os arquivos'] = 'All files';
LANGUAGE_TRANSLATIONS.en['PDF'] = 'PDF';
LANGUAGE_TRANSLATIONS.en['Imagem'] = 'Image';
LANGUAGE_TRANSLATIONS.en['Baixar relatório'] = 'Download report';
LANGUAGE_TRANSLATIONS.en['Gerar PDF'] = 'Generate PDF';
LANGUAGE_TRANSLATIONS.en['Gerar imagem'] = 'Generate image';
LANGUAGE_TRANSLATIONS.en['Gerar'] = 'Generate';
LANGUAGE_TRANSLATIONS.es['Ícones grandes'] = 'Iconos grandes';
LANGUAGE_TRANSLATIONS.es['Ícones pequenos'] = 'Iconos pequeños';
LANGUAGE_TRANSLATIONS.es['Lista'] = 'Lista';
LANGUAGE_TRANSLATIONS.es['Resolução'] = 'Resolución';
LANGUAGE_TRANSLATIONS.es['Resolução recomendada'] = 'Resolución recomendada';
LANGUAGE_TRANSLATIONS.es['Largura × altura recomendadas'] = 'Ancho × alto recomendados';
LANGUAGE_TRANSLATIONS.es['Formato'] = 'Formato';
LANGUAGE_TRANSLATIONS.es['Arraste arquivos para uma pasta'] = 'Arrastra archivos a una carpeta';
LANGUAGE_TRANSLATIONS.es['Empresa'] = 'Empresa';
LANGUAGE_TRANSLATIONS.es['Arquivo do relatório'] = 'Archivo del informe';
LANGUAGE_TRANSLATIONS.es['Selecione uma empresa primeiro'] = 'Selecciona una empresa primero';
LANGUAGE_TRANSLATIONS.es['Nenhum arquivo disponível'] = 'No hay archivos disponibles';
LANGUAGE_TRANSLATIONS.es['Todos os arquivos'] = 'Todos los archivos';
LANGUAGE_TRANSLATIONS.es['Imagem'] = 'Imagen';
LANGUAGE_TRANSLATIONS.es['Baixar relatório'] = 'Descargar informe';
LANGUAGE_TRANSLATIONS.es['Gerar PDF'] = 'Generar PDF';
LANGUAGE_TRANSLATIONS.es['Gerar imagem'] = 'Generar imagen';
LANGUAGE_TRANSLATIONS.es['Gerar'] = 'Generar';
Object.assign(LANGUAGE_TRANSLATIONS.en, {
  'Empresas ativas': 'Active customers', 'Licenças contratadas': 'Purchased licenses', 'Licenças utilizadas': 'Used licenses', 'Telas online': 'Online terminals', 'Analytics consolidado de digital signage': 'Consolidated digital signage analytics', 'Operação atual': 'Current operation', 'dados reais do ambiente': 'Live environment data', 'Licenças por empresa': 'Licenses by customer', 'Sem localização': 'No location', 'Localização inicial do mapa': 'Initial map location', 'Sua localização': 'Your location', 'Localização aproximada deste navegador': 'Approximate browser location',
  'Empresa': 'Company', 'Em uso': 'In use', 'Suspensas': 'Suspended', 'Expiradas': 'Expired', 'Telas autorizadas': 'Authorized devices', 'Telas ativas': 'Active terminals', 'Abrir': 'Open', 'Copiar': 'Copy', 'Duração aproximada': 'Approximate duration', 'Telas associadas': 'Associated terminals', 'Atualizada em': 'Updated at', 'Nenhuma playlist criada ainda.': 'No playlists created yet.', 'Crie uma playlist para começar a programar as telas.': 'Create a playlist to start scheduling terminals.', 'Arquivos disponíveis para esta empresa': 'Files available for this organization', 'Arraste arquivos para esta biblioteca ou para uma pasta': 'Drag files into this library or a folder', 'Modo de visualização': 'View mode', 'Adicionar': 'Add', 'Excluir arquivo': 'Delete file', 'Ampliar imagem': 'Enlarge image', 'Pré-visualizar vídeo': 'Preview video', 'Miniatura do vídeo': 'Video thumbnail', 'IMAGE': 'IMAGE', 'VIDEO': 'VIDEO', 'Arquivo': 'File', 'Resolução': 'Resolution', 'Format': 'Format',
  'Reproduções': 'Plays', 'Conteúdos': 'Content', 'Players': 'Players', 'Exibições de conteúdo nos players': 'Content playback on players', 'Horários e quantidade de vezes que cada conteúdo foi exibido': 'Times and number of times each item was shown', 'Contagem consolidada no período': 'Consolidated count for the period', 'Nenhuma reprodução registrada no período.': 'No playback recorded for this period.', 'Horários das exibições': 'Playback times', 'Últimas passagens registradas': 'Latest recorded plays', 'O player ainda não informou nenhuma exibição.': 'The player has not reported any playback yet.', 'De': 'From', 'Até': 'To', 'Formato': 'Format', 'Código': 'Code', 'Criada em': 'Created at', 'Expira em': 'Expires at', 'Aguardando empresa': 'Awaiting customer', 'código válido por 15 minutos': 'code valid for 15 minutes', 'Solicitações recentes': 'Recent requests', 'Ativar Player': 'Activate Player', 'Ative um player pelo fluxo de ativação.': 'Activate a player through the activation flow.', 'Todas as licenças desta empresa já estão em uso.': 'All licenses for this customer are already in use.',
  'Background da tela de login': 'Login screen background', 'Escolha a composição exibida antes da autenticação.': 'Choose the composition shown before authentication.', 'Cor sólida': 'Solid color', 'Imagem + degradê': 'Image + gradient', 'Tipo de fundo': 'Background type', 'Cor do fundo do login': 'Login background color', 'Imagem de fundo': 'Background image', 'Trocar imagem': 'Change image', 'Selecionar imagem': 'Select image', 'Escolher imagem': 'Choose image', 'Imagem salva; escolha outra para substituir.': 'Image saved; choose another to replace it.', 'Nenhuma imagem selecionada.': 'No image selected.', 'Imagens grandes são ajustadas automaticamente sem distorção.': 'Large images are resized automatically without distortion.', 'Cor do degradê': 'Gradient color', 'Direção': 'Direction', 'Esquerda → direita': 'Left → right', 'Direita → esquerda': 'Right → left', 'Cima → baixo': 'Top → bottom', 'Baixo → cima': 'Bottom → top', 'Diagonal ↘': 'Diagonal ↘', 'Diagonal ↙': 'Diagonal ↙', 'Vertical': 'Vertical', 'Vertical invertido': 'Inverted vertical', 'Intensidade:': 'Intensity:', 'Cor do sistema interno': 'Internal system color', 'Usada nos botões, seleções e destaques internos do Studio.': 'Used in Studio buttons, selections and highlights.', 'Sem alterações não salvas.': 'No unsaved changes.', 'Alterações não salvas': 'Unsaved changes', 'Clique no mapa para marcar o ponto real da tela ou ajuste as coordenadas abaixo.': 'Click the map to mark the terminal location or adjust the coordinates below.', 'Clique no mapa em uma próxima etapa ou informe as coordenadas reais da tela.': 'Click the map in a later step or enter the terminal coordinates.', 'Nome/local': 'Name/location', 'Salvar localização': 'Save location',
  'Logo da tela de login': 'Login screen logo', 'Imagem exibida na tela de acesso ao sistema.': 'Image shown on the system access screen.', 'Logo interna do sistema': 'Internal system logo', 'Imagem exibida dentro do Studio, incluindo a identidade da barra lateral.': 'Image shown inside the Studio, including the sidebar identity.', 'Processada': 'Processed', 'Transparência preservada': 'Transparency preserved', 'Original': 'Original', 'Padrão TecPlay': 'TecPlay default', 'Tela de login': 'Login screen', 'Menu lateral': 'Sidebar', 'Usando a identidade padrão do TecPlay.': 'Using the default TecPlay identity.', 'Imagem processada disponível; a original continua preservada.': 'Processed image available; the original remains preserved.', 'Imagem original preservada.': 'Original image preserved.', 'Salvar logo': 'Save logo', 'Preparando imagem...': 'Preparing image...', 'Não foi possível preparar esta imagem.': 'Could not prepare this image.', 'O TecPlay detectou um fundo uniforme. Você pode visualizar a remoção e aplicar somente se o recorte estiver correto.': 'TecPlay detected a uniform background. You can preview the removal and apply it only if the crop is correct.', 'O TecPlay detectou um fundo uniforme e pode removê-lo automaticamente.': 'TecPlay detected a uniform background and can remove it automatically.', 'Logo atual processada. Você pode trocá-la a qualquer momento.': 'Current logo processed. You can replace it at any time.', 'PNG, JPG ou WEBP · alta resolução recomendada · fundo transparente recomendado.': 'PNG, JPG or WEBP · high resolution recommended · transparent background recommended.', 'Revisão de transparência': 'Transparency review', 'Compare antes de aplicar a remoção de fundo.': 'Compare before applying background removal.', 'Fundo removido': 'Background removed', 'candidato transparente': 'transparent candidate', 'Usar fundo removido': 'Use background-removed version', 'Manter original': 'Keep original', 'Gerados automaticamente': 'Automatically generated', 'Usado no launcher e na lista de aplicativos.': 'Used in the launcher and app list.', 'Imagem exibida no launcher da Android TV · 320 × 180 px · 16:9.': 'Image shown in the Android TV launcher · 320 × 180 px · 16:9.', 'Exibida enquanto o aplicativo está iniciando.': 'Shown while the app is starting.', 'Visualização compacta dos formatos usados no Android.': 'Compact preview of the formats used on Android.', 'Gera uma nova versão release assinada com a identidade configurada acima.': 'Generates a new signed release with the identity configured above.', 'Versões do aplicativo': 'App versions', 'Cada ação fica registrada no histórico.': 'Every legitimate attempt remains recorded.', 'Criando versão…': 'Creating version…', 'Versão já gerada': 'Version already generated', 'Gerar versão do aplicativo': 'Generate app version', 'Esta versão já foi gerada.': 'This version has already been generated.', 'Salve as alterações antes de gerar uma nova versão.': 'Save changes before generating a new version.', 'Tentar novamente': 'Try again', 'Excluir tentativa': 'Delete attempt', 'Falha ao gerar o APK.': 'Failed to generate APK.',
  'Nome da empresa': 'Customer name', 'Nome do administrador (opcional)': 'Administrator name (optional)', 'E-mail do administrador (opcional)': 'Administrator email (optional)', 'Senha inicial': 'Initial password', 'mínimo 8 caracteres': 'minimum 8 characters', 'Nome do administrador': 'Administrator name', 'E-mail do administrador': 'Administrator email', 'Nova senha (opcional)': 'New password (optional)', 'Deixe em branco para manter a atual': 'Leave blank to keep the current one', 'A senha só é alterada se você preencher este campo.': 'The password changes only if you fill in this field.', 'Salvar alterações': 'Save changes', 'Quantidade': 'Quantity', 'Data inicial (opcional)': 'Start date (optional)', 'Validade final (opcional)': 'End date (optional)', 'Motivo': 'Reason', 'Observação': 'Note', 'Detalhes': 'Details', 'Pagamento em atraso': 'Payment overdue', 'Administrativo': 'Administrative', 'Contrato encerrado': 'Contract ended', 'Outro': 'Other', 'Nome da pasta': 'Folder name', 'Campanhas de verão': 'Summer campaigns', 'Crie uma playlist antes de adicionar arquivos.': 'Create a playlist before adding files.', 'Selecione uma empresa para criar a pasta.': 'Select a company to create the folder.', 'Selecione uma empresa para excluir o arquivo.': 'Select a company to delete the file.', 'Selecione uma empresa para enviar o arquivo.': 'Select a company to upload the file.', 'Selecione uma empresa antes de enviar arquivos.': 'Select a company before uploading files.', 'Arquivos enviados para a pasta.': 'Files uploaded to the folder.', 'Arquivos enviados para a biblioteca.': 'Files uploaded to the library.', 'Arquivo excluído.': 'File deleted.', 'Pasta criada.': 'Folder created.', 'Arquivo associado automaticamente à playlist.': 'File automatically associated with the playlist.', 'O arquivo já estava na playlist.': 'The file was already in the playlist.', 'Arquivo adicionado à playlist.': 'File added to the playlist.', 'Arquivo adicionado à playlist da empresa selecionada.': 'File added to the selected company playlist.', 'Playlist salva.': 'Playlist saved.', 'Playlist duplicada.': 'Playlist duplicated.', 'Playlist excluída.': 'Playlist deleted.', 'Modo de reprodução:': 'Playback mode:', 'Loop': 'Loop', 'Aleatório': 'Random', 'Copiar arquivo': 'Copy file', 'Excluir da playlist': 'Remove from playlist', 'Mover para cima': 'Move up', 'Mover para baixo': 'Move down', 'Duração da imagem (segundos)': 'Image duration (seconds)', 'Duração natural do vídeo': 'Natural video duration', 'Adicione imagens ou vídeos à playlist.': 'Add images or videos to the playlist.', 'Arquivos disponíveis para esta empresa': 'Files available for this organization', 'Adicionar à playlist': 'Add to playlist',
  'Selecionar empresa': 'Select company', 'Empresa de destino': 'Destination company', 'Playlist de destino': 'Destination playlist', 'Nenhuma empresa disponível.': 'No organization available.', 'Nenhuma mídia enviada ainda.': 'No media uploaded yet.', 'Arraste arquivos do computador para esta área.': 'Drag files from your computer to this area.', 'Arraste arquivos para esta biblioteca ou para uma pasta': 'Drag files into this library or a folder', 'Caminho de mídia inválido.': 'Invalid media path.', 'O arquivo e a pasta precisam pertencer à mesma empresa.': 'The file and folder must belong to the same company.',
  'Habilitar todos': 'Enable all', 'Desabilitar todos': 'Disable all', 'Novo usuário': 'New user', 'Criar': 'Create', 'Editar usuário': 'Edit user', 'Role': 'Role', 'Ativado': 'Enabled', 'Desativado': 'Disabled', 'Usuário criado.': 'User created.', 'Usuário atualizado.': 'User updated.', 'Alterações salvas.': 'Changes saved.', 'Alocar licenças': 'Allocate licenses', 'Recolher licenças': 'Reclaim licenses', 'Suspender selecionadas': 'Suspend selected', 'Reativar selecionadas': 'Reactivate selected', 'Definir validade': 'Set validity', 'Selecione ao menos uma licença.': 'Select at least one license.', 'A ação concluída.': 'Action completed.', 'Ação concluída.': 'Action completed.', 'Nenhuma licença disponível para alocação.': 'No license available for allocation.', 'Licenças alocadas.': 'Licenses allocated.', 'Validade atualizada.': 'Validity updated.', 'A ação impactará': 'The action will affect', 'Confirmar?': 'Confirm?', 'Tela desativada.': 'Terminal deactivated.', 'Aparelho substituído; licença e tela preservadas.': 'Device replaced; license and terminal preserved.', 'Player ativado com sucesso.': 'Player activated successfully.', 'Empresa criada.': 'Customer created.', 'Empresa atualizada.': 'Customer updated.', 'Empresa suspensa.': 'Customer suspended.', 'Empresa reativada.': 'Customer reactivated.', 'Licenças adicionadas.': 'Licenses added.', 'Licença suspensa.': 'License suspended.', 'Licença reativada.': 'License reactivated.', 'Configurações salvas.': 'Settings saved.', 'Padrão TecPlay restaurado.': 'TecPlay default restored.', 'Asset derivado atualizado.': 'Derived asset updated.', 'Análise de fundo concluída.': 'Background analysis completed.', 'Versão com fundo removido aplicada.': 'Background-removed version applied.', 'Asset enviado.': 'Asset uploaded.', 'Build colocado na fila.': 'Build queued.', 'Não foi possível remover o fundo automaticamente.': 'Could not remove the background automatically.', 'Não foi possível carregar esta tela.': 'This screen could not be loaded.', 'Falha ao preparar a imagem.': 'Failed to prepare the image.', 'Falha ao salvar a imagem de fundo.': 'Failed to save the background image.', 'Falha ao enviar a logo.': 'Failed to upload the logo.', 'Falha ao salvar a logo.': 'Failed to save the logo.', 'Falha ao preparar o preview.': 'Failed to prepare the preview.', 'Falha no upload': 'Upload failed', 'Crie uma playlist para começar a programar as telas.': 'Create a playlist to start scheduling terminals.'
});
Object.assign(LANGUAGE_TRANSLATIONS.es, {
  'Empresas ativas': 'Clientes activos', 'Licenças contratadas': 'Licencias contratadas', 'Licenças utilizadas': 'Licencias utilizadas', 'Telas online': 'Terminales en línea', 'Analytics consolidado de digital signage': 'Analítica consolidada de señalización digital', 'Operação atual': 'Operación actual', 'dados reais do ambiente': 'Datos reales del entorno', 'Licenças por empresa': 'Licencias por cliente', 'Sem localização': 'Sin ubicación', 'Localização inicial do mapa': 'Ubicación inicial del mapa', 'Sua localização': 'Tu ubicación', 'Localização aproximada deste navegador': 'Ubicación aproximada de este navegador', 'Empresa': 'Empresa', 'Em uso': 'En uso', 'Suspensas': 'Suspendidas', 'Expiradas': 'Expiradas', 'Telas autorizadas': 'Telas autorizadas', 'Telas ativas': 'Terminales activos', 'Abrir': 'Abrir', 'Copiar': 'Copiar', 'Duração aproximada': 'Duración aproximada', 'Telas associadas': 'Terminales asociados', 'Atualizada em': 'Actualizada el', 'Nenhuma playlist criada ainda.': 'Aún no hay playlists creadas.', 'Crie uma playlist para começar a programar as telas.': 'Crea una playlist para comenzar a programar los terminales.', 'Arquivos disponíveis para esta empresa': 'Archivos disponibles para esta organización', 'Arraste arquivos para esta biblioteca ou para uma pasta': 'Arrastra archivos a esta biblioteca o a una carpeta', 'Modo de visualização': 'Modo de visualización', 'Adicionar': 'Añadir', 'Excluir arquivo': 'Eliminar archivo', 'Ampliar imagem': 'Ampliar imagen', 'Pré-visualizar vídeo': 'Previsualizar vídeo', 'Miniatura do vídeo': 'Miniatura del vídeo', 'IMAGE': 'IMAGEN', 'VIDEO': 'VÍDEO', 'Arquivo': 'Archivo', 'Reproduções': 'Reproducciones', 'Conteúdos': 'Contenidos', 'Exibições de conteúdo nos players': 'Reproducciones de contenido en los players', 'Horários e quantidade de vezes que cada conteúdo foi exibido': 'Horarios y cantidad de veces que se mostró cada contenido', 'Contagem consolidada no período': 'Conteo consolidado del período', 'Nenhuma reprodução registrada no período.': 'No hay reproducciones registradas en el período.', 'Horários das exibições': 'Horarios de las reproducciones', 'Últimas passagens registradas': 'Últimas reproducciones registradas', 'O player ainda não informou nenhuma exibição.': 'El player aún no ha informado ninguna reproducción.', 'De': 'Desde', 'Até': 'Hasta', 'Formato': 'Formato', 'Código': 'Código', 'Criada em': 'Creada el', 'Expira em': 'Expira el', 'Aguardando empresa': 'Esperando al cliente', 'código válido por 15 minutos': 'código válido durante 15 minutos', 'Solicitações recentes': 'Solicitudes recientes', 'Ativar Player': 'Activar Player', 'Todas as licenças desta empresa já estão em uso.': 'Todas las licencias de este cliente ya están en uso.', 'Background da tela de login': 'Fondo de la pantalla de inicio de sesión', 'Escolha a composição exibida antes da autenticação.': 'Elige la composición mostrada antes de la autenticación.', 'Cor sólida': 'Color sólido', 'Imagem + degradê': 'Imagen + degradado', 'Tipo de fundo': 'Tipo de fondo', 'Cor do fundo do login': 'Color de fondo del inicio de sesión', 'Imagem de fundo': 'Imagen de fondo', 'Trocar imagem': 'Cambiar imagen', 'Selecionar imagem': 'Seleccionar imagen', 'Escolher imagem': 'Elegir imagen', 'Imagem salva; escolha outra para substituir.': 'Imagen guardada; elige otra para reemplazarla.', 'Nenhuma imagem selecionada.': 'Ninguna imagen seleccionada.', 'Imagens grandes são ajustadas automaticamente sem distorção.': 'Las imágenes grandes se ajustan automáticamente sin distorsión.', 'Cor do degradê': 'Color del degradado', 'Direção': 'Dirección', 'Esquerda → direita': 'Izquierda → derecha', 'Direita → esquerda': 'Derecha → izquierda', 'Cima → baixo': 'Arriba → abajo', 'Baixo → cima': 'Abajo → arriba', 'Intensidade:': 'Intensidad:', 'Cor do sistema interno': 'Color del sistema interno', 'Sem alterações não salvas.': 'No hay cambios sin guardar.', 'Alterações não salvas': 'Cambios sin guardar', 'Nome da empresa': 'Nombre del cliente', 'Nome do administrador (opcional)': 'Nombre del administrador (opcional)', 'E-mail do administrador (opcional)': 'Correo del administrador (opcional)', 'Senha inicial': 'Contraseña inicial', 'mínimo 8 caracteres': 'mínimo 8 caracteres', 'Nome do administrador': 'Nombre del administrador', 'E-mail do administrador': 'Correo del administrador', 'Nova senha (opcional)': 'Nueva contraseña (opcional)', 'Deixe em branco para manter a atual': 'Déjalo en blanco para mantener la actual', 'Salvar alterações': 'Guardar cambios', 'Quantidade': 'Cantidad', 'Data inicial (opcional)': 'Fecha inicial (opcional)', 'Validade final (opcional)': 'Fecha final (opcional)', 'Motivo': 'Motivo', 'Observação': 'Observación', 'Adicionar à playlist': 'Añadir a la playlist', 'Selecionar empresa': 'Seleccionar empresa', 'Empresa de destino': 'Empresa de destino', 'Playlist de destino': 'Playlist de destino', 'Nenhuma empresa disponível.': 'Ninguna organización disponible.', 'Nenhuma mídia enviada ainda.': 'Aún no hay contenido subido.', 'Arraste arquivos do computador para esta área.': 'Arrastra archivos desde tu ordenador a esta área.', 'Habilitar todos': 'Habilitar todos', 'Desabilitar todos': 'Deshabilitar todos', 'Novo usuário': 'Nuevo usuario', 'Criar': 'Crear', 'Editar usuário': 'Editar usuario', 'Usuário criado.': 'Usuario creado.', 'Usuário atualizado.': 'Usuario actualizado.', 'Alterações salvas.': 'Cambios guardados.', 'Alocar licenças': 'Asignar licencias', 'Recolher licenças': 'Retirar licencias', 'Suspender selecionadas': 'Suspender seleccionadas', 'Reativar selecionadas': 'Reactivar seleccionadas', 'Definir validade': 'Definir validez', 'Selecione ao menos uma licença.': 'Selecciona al menos una licencia.', 'Ação concluída.': 'Acción completada.', 'Nenhuma licença disponível para alocação.': 'No hay licencias disponibles para asignar.', 'Licenças alocadas.': 'Licencias asignadas.', 'Validade atualizada.': 'Validez actualizada.', 'Tela desativada.': 'Terminal desactivado.', 'Aparelho substituído; licença e tela preservadas.': 'Dispositivo reemplazado; licencia y terminal conservados.', 'Player ativado com sucesso.': 'Player activado correctamente.', 'Empresa criada.': 'Cliente creado.', 'Empresa atualizada.': 'Cliente actualizado.', 'Empresa suspensa.': 'Cliente suspendido.', 'Empresa reativada.': 'Cliente reactivado.', 'Licenças adicionadas.': 'Licencias añadidas.', 'Licença suspensa.': 'Licencia suspendida.', 'Licença reativada.': 'Licencia reactivada.', 'Configurações salvas.': 'Configuración guardada.', 'Padrão TecPlay restaurado.': 'Predeterminado de TecPlay restaurado.', 'Asset derivado atualizado.': 'Asset derivado actualizado.', 'Análise de fundo concluída.': 'Análisis del fondo completado.', 'Versão com fundo removido aplicada.': 'Versión con fondo eliminado aplicada.', 'Asset enviado.': 'Asset enviado.', 'Build colocado na fila.': 'Build añadido a la cola.', 'Não foi possível remover o fundo automaticamente.': 'No se pudo eliminar el fondo automáticamente.', 'Falha ao preparar a imagem.': 'No se pudo preparar la imagen.', 'Falha ao salvar a imagem de fundo.': 'No se pudo guardar la imagen de fondo.', 'Falha ao enviar a logo.': 'No se pudo enviar el logo.', 'Falha ao salvar a logo.': 'No se pudo guardar el logo.', 'Falha ao preparar o preview.': 'No se pudo preparar la vista previa.', 'Crie uma playlist para começar a programar as telas.': 'Crea una playlist para comenzar a programar los terminales.'
});
Object.assign(LANGUAGE_TRANSLATIONS.en, {
  'Contratadas': 'Purchased', 'Biblioteca central de imagens e vídeos': 'Central image and video library', 'Conteúdo informativo para as telas': 'Informational content for the terminals', 'Informações meteorológicas para as telas': 'Weather information for the terminals', 'Conteúdo do YouTube para as telas': 'YouTube content for the terminals', 'Arquivos do Google Drive para as telas': 'Google Drive files for the terminals', 'Conteúdo musical para as telas': 'Music content for the terminals', 'Conteúdo do TikTok para as telas': 'TikTok content for the terminals', 'Analytics e operação de digital signage': 'Digital signage analytics and operations', 'Seções de programação': 'Programming sections', 'Carregando mapa': 'Loading map', 'Mapa interativo indisponível no momento. Informe latitude e longitude manualmente.': 'Interactive map is currently unavailable. Enter latitude and longitude manually.', 'Não foi possível carregar o mapa. Informe latitude e longitude manualmente.': 'Could not load the map. Enter latitude and longitude manually.', 'Sem registros.': 'No records.', 'Nenhuma ação registrada para este filtro.': 'No actions recorded for this filter.', 'Nenhuma ativação recente': 'No recent activations', 'Os pedidos de ativação aparecerão aqui.': 'Requests for new devices will appear here.', 'Nenhuma empresa vinculada.': 'No linked companies.', 'Nenhuma tela nesta empresa.': 'No terminals in this organization scope.', 'Nenhum build gerado.': 'No builds generated.', 'Nenhuma versão gerada.': 'No versions generated.', 'Arraste para uma pasta': 'Drag onto a folder', 'Arraste arquivos para esta biblioteca ou para uma pasta': 'Drag files into this library or a folder', 'Empresas e acesso administrativo': 'Companies and administrative access', 'Empresas e acesso': 'Companies and access', 'Nova empresa vinculada': 'New linked company', 'Criar empresa': 'Create company', 'Criar empresa': 'Create customer', 'Editar empresa': 'Edit customer', 'Licença': 'License', 'Licença criada': 'License created', 'Licença alocada': 'License allocated', 'Licença recolhida': 'License reclaimed', 'Localização atualizada': 'Location updated', 'Tela ativada': 'Device activated', 'Playlist criada': 'Playlist created', 'Playlist atualizada': 'Playlist updated', 'Playlist atribuída à tela': 'Playlist assigned to terminal', 'Playlist removida da tela': 'Playlist removed from terminal', 'Módulo habilitado': 'Module enabled', 'Módulo desabilitado': 'Module disabled', 'Permissão alterada': 'Permission changed', 'Personalização atualizada': 'Personalization updated', 'Personalização restaurada': 'Personalization restored', 'Asset de marca enviado': 'Brand asset uploaded', 'Fundo da logo removido': 'Logo background removed', 'Logo original restaurada': 'Original logo restored', 'Asset derivado gerado': 'Derived asset generated', 'APK colocado na fila': 'APK queued', 'APK baixado': 'APK downloaded', 'Build excluído': 'Build deleted', 'Validade atualizada em massa': 'Validity updated in bulk', 'Licenças reativadas em massa': 'Licenses reactivated in bulk', 'Licenças suspensas em massa': 'Licenses suspended in bulk', 'Relatório de reproduções': 'Playback report', 'RELATÓRIO DE REPRODUÇÕES': 'PLAYBACK REPORT', 'RESUMO POR CONTEÚDO': 'SUMMARY BY CONTENT', 'HORÁRIOS DAS EXIBIÇÕES': 'PLAYBACK TIMES', 'Período': 'Period', 'reproduções': 'plays', 'player': 'player', 'versões': 'versions', 'N arquivos': 'N files', 'N usuários': 'N users', 'N telas': 'N terminals', 'N versões': 'N versions', 'Analisando logo…': 'Analyzing logo…', 'Carregando aplicativo…': 'Loading White Label…', 'Prévia padrão TecPlay': 'TecPlay default preview', 'Logo do login': 'Login logo', 'Personalizações avançadas': 'Advanced customizations', 'Use apenas se quiser substituir algum dos itens gerados automaticamente.': 'Use only if you want to replace one of the automatically generated items.', 'Cada personalização é independente. Para voltar um item ao automático, use “Usar gerado automaticamente” no card correspondente.': 'Each customization is independent. To return an item to automatic, use “Use automatically generated” on its card.', 'Identidade exibida enquanto o aplicativo está iniciando.': 'Identity shown while the app is starting.', 'Saída automática: 320 × 180 px (16:9). Se você enviar somente a logo, o TecPlay cria este banner automaticamente.': 'Automatic output: 320 × 180 px (16:9). If you upload only the logo, TecPlay creates this banner automatically.', 'Personalizado: formato quadrado, 512 × 512 px ou superior recomendado.': 'Custom: square format, 512 × 512 px or larger recommended.', 'Informe o código exibido no novo aparelho. A tela e a licença atuais serão mantidas; o aparelho anterior deixará de funcionar.': 'Enter the code shown on the new device. The current terminal and license will be kept; the previous device will be revoked.', 'Os players desta empresa deixarão de ser autorizados no próximo heartbeat.': 'This customer’s players will no longer be authorized at the next heartbeat.', 'Confirmar ativação': 'Confirm activation', 'Definir localização': 'Set location', 'Não foi possível identificar a empresa da tela.': 'Could not identify the terminal organization.', 'A senha só é alterada se você preencher este campo.': 'The password changes only if you fill in this field.', 'Duração em segundos': 'Duration in seconds', 'Fundo transparente': 'Transparent background', 'Fundo removido automaticamente': 'Background removed automatically', 'Remover fundo': 'Remove background', 'Remover fundo automaticamente': 'Remove background automatically', 'Usar original': 'Use original', 'Manter original': 'Keep original', 'Trocar logo': 'Change logo', 'Enviar logo': 'Upload logo', 'Escolher imagem': 'Choose image', 'Trocar imagem': 'Change image'
});
Object.assign(LANGUAGE_TRANSLATIONS.es, {
  'Contratadas': 'Contratadas', 'Biblioteca central de imagens e vídeos': 'Biblioteca central de imágenes y vídeos', 'Conteúdo informativo para as telas': 'Contenido informativo para los terminales', 'Informações meteorológicas para as telas': 'Información meteorológica para los terminales', 'Conteúdo do YouTube para as telas': 'Contenido de YouTube para los terminales', 'Arquivos do Google Drive para as telas': 'Archivos de Google Drive para los terminales', 'Conteúdo musical para as telas': 'Contenido musical para los terminales', 'Conteúdo do TikTok para as telas': 'Contenido de TikTok para los terminales', 'Analytics e operação de digital signage': 'Analítica y operación de señalización digital', 'Seções de programação': 'Secciones de programación', 'Carregando mapa': 'Cargando mapa', 'Mapa interativo indisponível no momento. Informe latitude e longitude manualmente.': 'El mapa interactivo no está disponible. Introduce latitud y longitud manualmente.', 'Não foi possível carregar o mapa. Informe latitude e longitude manualmente.': 'No se pudo cargar el mapa. Introduce latitud y longitud manualmente.', 'Sem registros.': 'Sin registros.', 'Nenhuma ação registrada para este filtro.': 'No hay acciones registradas para este filtro.', 'Nenhuma ativação recente': 'No hay activaciones recientes', 'Os pedidos de ativação aparecerão aqui.': 'Las solicitudes de nuevos dispositivos aparecerán aquí.', 'Nenhuma empresa vinculada.': 'No hay empresas vinculadas.', 'Nenhuma tela nesta empresa.': 'No hay terminales en el alcance de esta organización.', 'Nenhum build gerado.': 'No hay builds generados.', 'Nenhuma versão gerada.': 'No hay versiones generadas.', 'Arraste para uma pasta': 'Arrastra a una carpeta', 'Arraste arquivos para esta biblioteca ou para uma pasta': 'Arrastra archivos a esta biblioteca o a una carpeta', 'Empresas e acesso administrativo': 'Empresas y acceso administrativo', 'Empresas e acesso': 'Empresas y acceso', 'Nova empresa vinculada': 'Nueva empresa vinculada', 'Criar empresa': 'Crear empresa', 'Criar empresa': 'Crear cliente', 'Editar empresa': 'Editar empresa', 'Licença': 'Licencia', 'Licença criada': 'Licencia creada', 'Licença alocada': 'Licencia asignada', 'Licença recolhida': 'Licencia retirada', 'Localização atualizada': 'Ubicación actualizada', 'Tela ativada': 'Dispositivo activado', 'Playlist criada': 'Playlist creada', 'Playlist atualizada': 'Playlist actualizada', 'Playlist atribuída à tela': 'Playlist asignada al terminal', 'Playlist removida da tela': 'Playlist retirada del terminal', 'Módulo habilitado': 'Módulo habilitado', 'Módulo desabilitado': 'Módulo deshabilitado', 'Permissão alterada': 'Permiso cambiado', 'Personalização atualizada': 'Personalización actualizada', 'Personalização restaurada': 'Personalización restaurada', 'Asset de marca enviado': 'Asset de marca enviado', 'Fundo da logo removido': 'Fondo del logo eliminado', 'Logo original restaurada': 'Logo original restaurado', 'Asset derivado gerado': 'Asset derivado generado', 'APK colocado na fila': 'APK añadido a la cola', 'APK baixado': 'APK descargado', 'Build excluído': 'Build eliminado', 'Validade atualizada em massa': 'Validez actualizada en masa', 'Licenças reativadas em massa': 'Licencias reactivadas en masa', 'Licenças suspensas em massa': 'Licencias suspendidas en masa', 'Relatório de reproduções': 'Informe de reproducciones', 'RELATÓRIO DE REPRODUÇÕES': 'INFORME DE REPRODUCCIONES', 'RESUMO POR CONTEÚDO': 'RESUMEN POR CONTENIDO', 'HORÁRIOS DAS EXIBIÇÕES': 'HORARIOS DE LAS REPRODUCCIONES', 'Período': 'Período', 'reproduções': 'reproducciones', 'player': 'player', 'versões': 'versiones', 'N arquivos': 'N archivos', 'N usuários': 'N usuarios', 'N telas': 'N terminales', 'N versões': 'N versiones', 'Analisando logo…': 'Analizando logo…', 'Carregando aplicativo…': 'Cargando White Label…', 'Prévia padrão TecPlay': 'Vista previa predeterminada de TecPlay', 'Logo do login': 'Logo de inicio de sesión', 'Personalizações avançadas': 'Personalizaciones avanzadas', 'Use apenas se quiser substituir algum dos itens gerados automaticamente.': 'Úsalo solo si quieres sustituir alguno de los elementos generados automáticamente.', 'Cada personalização é independente. Para voltar um item ao automático, use “Usar gerado automaticamente” no card correspondente.': 'Cada personalización es independiente. Para volver un elemento al modo automático, usa “Usar generado automáticamente” en su tarjeta.', 'Identidade exibida enquanto o aplicativo está iniciando.': 'Identidad mostrada mientras se inicia la aplicación.', 'Saída automática: 320 × 180 px (16:9). Se você enviar somente a logo, o TecPlay cria este banner automaticamente.': 'Salida automática: 320 × 180 px (16:9). Si subes solo el logo, TecPlay crea este banner automáticamente.', 'Personalizado: formato quadrado, 512 × 512 px ou superior recomendado.': 'Personalizado: formato cuadrado, se recomienda 512 × 512 px o superior.', 'Informe o código exibido no novo aparelho. A tela e a licença atuais serão mantidas; o aparelho anterior deixará de funcionar.': 'Introduce el código mostrado en el nuevo dispositivo. El terminal y la licencia actuales se conservarán; el dispositivo anterior será revocado.', 'Os players desta empresa deixarão de ser autorizados no próximo heartbeat.': 'Los players de este cliente dejarán de estar autorizados en el próximo heartbeat.', 'Confirmar ativação': 'Confirmar activación', 'Definir localização': 'Definir ubicación', 'Não foi possível identificar a empresa da tela.': 'No se pudo identificar la organización del terminal.', 'A senha só é alterada se você preencher este campo.': 'La contraseña solo cambia si completas este campo.', 'Duração em segundos': 'Duración en segundos', 'Fundo transparente': 'Fondo transparente', 'Fundo removido automaticamente': 'Fondo eliminado automáticamente', 'Remover fundo': 'Eliminar fondo', 'Remover fundo automaticamente': 'Eliminar fondo automáticamente', 'Usar original': 'Usar original', 'Manter original': 'Mantener original', 'Trocar logo': 'Cambiar logo', 'Enviar logo': 'Subir logo', 'Escolher imagem': 'Elegir imagen', 'Trocar imagem': 'Cambiar imagen'
});
Object.assign(LANGUAGE_TRANSLATIONS.en, {
  'Todas as empresas': 'All companies', 'Imagens': 'Images', 'imagens': 'images', 'Vídeos': 'Videos', 'vídeos': 'videos', 'Mídia': 'Media', 'Empresa': 'Organization', 'Filtrar licenças por empresa': 'Filter licenses by customer', 'Formato do relatório': 'Report format', 'Biblioteca de imagens e vídeos': 'Image and video library', 'Estas imagens pertencem ao Studio/web e são independentes do aplicativo Android personalizado de cada empresa.': 'These images belong to Studio/web and are independent from the Android APK White Label.', 'Salvar background': 'Save background', 'HEX da cor de fundo': 'Background color HEX', 'HEX da cor do degradê': 'Gradient color HEX', 'HEX da cor do fundo do login': 'Login background color HEX', 'Configure as notícias que serão exibidas nas telas.': 'Configure the news shown on the terminals.', 'A área de notícias está pronta para receber sua configuração.': 'The news area is ready for your configuration.', 'Configure a previsão do tempo que será exibida nas telas.': 'Configure the weather forecast shown on the terminals.', 'A área de previsão do tempo está pronta para receber sua configuração.': 'The weather area is ready for your configuration.', 'Configure conteúdos do YouTube para as telas.': 'Configure YouTube content for the terminals.', 'A área do YouTube está pronta para receber sua configuração.': 'The YouTube area is ready for your configuration.', 'Configure arquivos do Google Drive para as telas.': 'Configure Google Drive files for the terminals.', 'A área do Google Drive está pronta para receber sua configuração.': 'The Google Drive area is ready for your configuration.', 'Configure conteúdos musicais para as telas.': 'Configure music content for the terminals.', 'A área de música está pronta para receber sua configuração.': 'The music area is ready for your configuration.', 'Configure conteúdos do TikTok para as telas.': 'Configure TikTok content for the terminals.', 'A área do TikTok está pronta para receber sua configuração.': 'The TikTok area is ready for your configuration.', 'Não foi possível enviar os arquivos.': 'Could not upload the files.', 'Desativar esta tela? O aparelho deixará de funcionar e a licença poderá ser reutilizada.': 'Deactivate this terminal? The device will be revoked and the license can be reused.', 'Excluir esta playlist? Os arquivos de mídia continuarão disponíveis para outras playlists.': 'Delete this playlist? Media files will remain available for other playlists.', 'Excluir esta tentativa de build?\\n\\nEsta ação removerá apenas o registro desta tentativa com falha.': 'Delete this build attempt?\\n\\nThis will only remove the record of this failed attempt.', 'Restaurar a identidade visual padrão do TecPlay para esta empresa?': 'Restore TecPlay default visual identity for this customer?', 'Suspender esta licença?': 'Suspend this license?', 'Reativar esta empresa?': 'Reactivate this customer?', 'Licença expirada': 'License expired', 'Licença reativada': 'License reactivated', 'Licença suspensa': 'License suspended', 'Licenças alocadas': 'Licenses allocated', 'Usuário criado': 'User created', 'Usuário atualizado': 'User updated', 'Aparelho substituído': 'Device replaced', 'Playlist excluída': 'Playlist deleted', 'Empresa selecionada:': 'Selected customer:', 'players': 'players', 'Arquivo': 'File', 'Vídeo': 'Video', 'A área de notícias está pronta para receber sua configuração.': 'The news area is ready for your configuration.'
});
Object.assign(LANGUAGE_TRANSLATIONS.es, {
  'Todas as empresas': 'Todas las empresas', 'Imagens': 'Imágenes', 'imagens': 'imágenes', 'Vídeos': 'Vídeos', 'vídeos': 'vídeos', 'Mídia': 'Contenido', 'Empresa': 'Organización', 'Filtrar licenças por empresa': 'Filtrar licencias por cliente', 'Formato do relatório': 'Formato del informe', 'Biblioteca de imagens e vídeos': 'Biblioteca de imágenes y vídeos', 'Estas imagens pertencem ao Studio/web e são independentes do aplicativo Android personalizado de cada empresa.': 'Estas imágenes pertenecen a Studio/web y son independientes del White Label de los APK de Android.', 'Salvar background': 'Guardar fondo', 'HEX da cor de fundo': 'HEX del color de fondo', 'HEX da cor do degradê': 'HEX del color del degradado', 'HEX da cor do fundo do login': 'HEX del color de fondo del inicio de sesión', 'Configure as notícias que serão exibidas nas telas.': 'Configura las noticias que se mostrarán en los terminales.', 'A área de notícias está pronta para receber sua configuração.': 'El área de noticias está lista para tu configuración.', 'Configure a previsão do tempo que será exibida nas telas.': 'Configura el pronóstico del tiempo que se mostrará en los terminales.', 'A área de previsão do tempo está pronta para receber sua configuração.': 'El área del pronóstico del tiempo está lista para tu configuración.', 'Configure conteúdos do YouTube para as telas.': 'Configura contenido de YouTube para los terminales.', 'A área do YouTube está pronta para receber sua configuração.': 'El área de YouTube está lista para tu configuración.', 'Configure arquivos do Google Drive para as telas.': 'Configura archivos de Google Drive para los terminales.', 'A área do Google Drive está pronta para receber sua configuração.': 'El área de Google Drive está lista para tu configuración.', 'Configure conteúdos musicais para as telas.': 'Configura contenido musical para los terminales.', 'A área de música está pronta para receber sua configuração.': 'El área de música está lista para tu configuración.', 'Configure conteúdos do TikTok para as telas.': 'Configura contenido de TikTok para los terminales.', 'A área do TikTok está pronta para receber sua configuração.': 'El área de TikTok está lista para tu configuración.', 'Não foi possível enviar os arquivos.': 'No se pudieron subir los archivos.', 'Desativar esta tela? O aparelho deixará de funcionar e a licença poderá ser reutilizada.': '¿Desactivar este terminal? El dispositivo será revocado y la licencia podrá reutilizarse.', 'Excluir esta playlist? Os arquivos de mídia continuarão disponíveis para outras playlists.': '¿Eliminar esta playlist? Los archivos multimedia seguirán disponibles para otras playlists.', 'Excluir esta tentativa de build?\\n\\nEsta ação removerá apenas o registro desta tentativa com falha.': '¿Eliminar este intento de build?\\n\\nSolo se eliminará el registro de este intento fallido.', 'Restaurar a identidade visual padrão do TecPlay para esta empresa?': '¿Restaurar la identidad visual predeterminada de TecPlay para este cliente?', 'Suspender esta licença?': '¿Suspender esta licencia?', 'Reativar esta empresa?': '¿Reactivar este cliente?', 'Licença expirada': 'Licencia expirada', 'Licença reativada': 'Licencia reactivada', 'Licença suspensa': 'Licencia suspendida', 'Licenças alocadas': 'Licencias asignadas', 'Usuário criado': 'Usuario creado', 'Usuário atualizado': 'Usuario actualizado', 'Aparelho substituído': 'Dispositivo reemplazado', 'Playlist excluída': 'Playlist eliminada', 'Empresa selecionada:': 'Cliente seleccionado:', 'players': 'players', 'Arquivo': 'Archivo', 'Vídeo': 'Vídeo'
});
LANGUAGE_TRANSLATIONS.en['WORKSPACE'] = 'WORKSPACE';
LANGUAGE_TRANSLATIONS.es['WORKSPACE'] = 'ESPACIO DE TRABAJO';
LANGUAGE_TRANSLATIONS.en['OPERAÇÃO'] = 'OPERATIONS';
LANGUAGE_TRANSLATIONS.es['OPERAÇÃO'] = 'OPERACIÓN';
LANGUAGE_TRANSLATIONS.en['ADMINISTRAÇÃO'] = 'ADMINISTRATION';
LANGUAGE_TRANSLATIONS.es['ADMINISTRAÇÃO'] = 'ADMINISTRACIÓN';
function readLanguagePreference() { try { return localStorage.getItem(LANGUAGE_STORAGE_KEY); } catch (_) { return null; } }
[
  ['PAINEL DE CONTROLE', 'CONTROL PANEL', 'PANEL DE CONTROL'],
  ['Empresas ativas', 'Active customers', 'Clientes activos'],
  ['Licenças contratadas', 'Purchased licenses', 'Licencias contratadas'],
  ['Licenças utilizadas', 'Used licenses', 'Licencias utilizadas'],
  ['Telas online', 'Online terminals', 'Terminales en línea'],
  ['Resumo da operação de empresas, licenças e telas.', 'Customer, license, and terminal operation summary.', 'Resumen de clientes, licencias y terminales.'],
  ['Ver telas', 'View terminals', 'Ver terminales'],
  ['REDE', 'NETWORK', 'RED'],
  ['Mapa de telas', 'Terminal map', 'Mapa de terminales'],
  ['Telas com coordenadas registradas', 'Terminals with saved coordinates', 'Terminales con coordenadas registradas'],
  ['Saúde da frota', 'Fleet health', 'Estado de la flota'],
  ['telas cadastradas', 'registered terminals', 'terminales registrados'],
  ['Online', 'Online', 'En línea'],
  ['Offline', 'Offline', 'Sin conexión'],
  ['Suspensos', 'Suspended', 'Suspendidos'],
  ['Sem localização', 'No location', 'Sin ubicación'],
  ['ATALHOS', 'SHORTCUTS', 'ACCESOS DIRECTOS'],
  ['Ações rápidas', 'Quick actions', 'Acciones rápidas'],
  ['Consultar empresas', 'View organizations', 'Consultar organizaciones'],
  ['Acompanhar uso e disponibilidade', 'Track usage and availability', 'Consultar uso y disponibilidad'],
  ['Consultar conexão dos players', 'Check player connections', 'Consultar conexión de los players'],
  ['Acompanhar conexão e localização', 'Track connection and location', 'Consultar conexión y ubicación'],
  ['Mostrar seletor de idioma na tela de login', 'Show language selector on the login screen', 'Mostrar selector de idioma en la pantalla de inicio de sesión'],
  ['Permitir que cada pessoa escolha português, inglês ou espanhol.', 'Allow each person to choose Portuguese, English, or Spanish.', 'Permitir que cada persona elija portugués, inglés o español.'],
  ['Empresa ativa', 'Active company', 'Empresa activa'],
  ['Cor do seletor da empresa ativa no topo e no menu lateral', 'Color of the active company selector in the header and sidebar', 'Color del selector de empresa activa en el encabezado y el menú lateral'],
  ['Botões secundários, links e avisos; veja o efeito na prévia', 'Secondary buttons, links, and notices; see the effect in the preview', 'Botones secundarios, enlaces y avisos; mira el efecto en la vista previa'],
  ['Ação secundária', 'Secondary action', 'Acción secundaria'],
  ['Escolha uma paleta pronta, personalize as cinco cores do painel e ajuste o tamanho da fonte.', 'Choose a preset palette, customize the panel’s five colors, and adjust the font size.', 'Elige una paleta predeterminada, personaliza los cinco colores del panel y ajusta el tamaño de la fuente.'],
  ['Botões, fundo, menu, empresa ativa e tamanho da fonte. A tela de login não muda.', 'Buttons, background, menu, active company, and font size. Login screen colors are unchanged.', 'Botones, fondo, menú, empresa activa y tamaño de fuente. Los colores de inicio de sesión no cambian.'],
  ['Organizar o conteúdo dos players', 'Organize player content', 'Organizar el contenido de los players'],
  ['Consultar as licenças da empresa', 'View organization licenses', 'Consultar las licencias de la organización'],
  ['Em telas ativas', 'On active terminals', 'En terminales activos'],
  ['Prontas para editar e publicar', 'Ready to edit and publish', 'Listas para editar y publicar'],
  ['LICENÇAS', 'LICENSES', 'LICENCIAS'],
  ['Licenças por empresa', 'Licenses by customer', 'Licencias por cliente'],
  ['Cada barra representa uma empresa. O total contratado é dividido entre licenças utilizadas e disponíveis.', 'Each bar represents a company. The contracted total is split into used and available licenses.', 'Cada barra representa una empresa. El total contratado se divide entre licencias utilizadas y disponibles.'],
  ['Adicionar novas licenças', 'Issue new licenses', 'Añadir nuevas licencias'],
  ['Transferir do saldo principal', 'Transfer from main balance', 'Transferir del saldo principal'],
  ['Licenças da subempresa', 'Subsidiary licenses', 'Licencias de la subempresa'],
  ['Novas licenças aumentam o total contratado da conta.', 'New licenses increase the account total.', 'Las nuevas licencias aumentan el total contratado de la cuenta.'],
  ['Transferências usam o saldo da empresa principal.', 'Transfers use the main company balance.', 'Las transferencias usan el saldo de la empresa principal.'],
  ['Operação registrada.', 'Operation recorded.', 'Operación registrada.'],
  ['Total da conta', 'Account total', 'Total de la cuenta'],
  ['Saldo da empresa principal', 'Main company balance', 'Saldo de la empresa principal'],
  ['Disponíveis para distribuir', 'Available to distribute', 'Disponibles para distribuir'],
  ['Distribuição de licenças', 'License distribution', 'Distribución de licencias'],
  ['Atribuir', 'Assign', 'Asignar'],
  ['Devolver', 'Return', 'Devolver'],
  ['Histórico de transferências', 'Transfer history', 'Historial de transferencias'],
  ['Transferência registrada.', 'Transfer recorded.', 'Transferencia registrada.'],
  ['Esta operação desativará telas vinculadas. Deseja continuar?', 'This will deactivate linked screens. Continue?', 'Esta operación desactivará pantallas vinculadas. ¿Continuar?'],
  ['Nenhuma subempresa cadastrada.', 'No subsidiaries registered.', 'No hay subempresas registradas.'],
  ['Quantidade de licenças', 'Number of licenses', 'Cantidad de licencias'],
  ['Dados atuais da operação', 'Current operation data', 'Datos actuales de la operación'],
  ['Nenhuma empresa com licenças para exibir.', 'No customers with licenses to display.', 'No hay clientes con licencias para mostrar.'],
  ['Abrir prévia ampliada', 'Open enlarged preview', 'Abrir vista previa ampliada'],
  ['Prévia ampliada', 'Enlarged preview', 'Vista previa ampliada'],
  ['Fechar pré-visualização', 'Close preview', 'Cerrar vista previa'],
].forEach(([source, english, spanish]) => {
  LANGUAGE_TRANSLATIONS.en[source] = english;
  LANGUAGE_TRANSLATIONS.es[source] = spanish;
});

function currentLanguage() { const value = readLanguagePreference(); return Object.prototype.hasOwnProperty.call(LANGUAGE_NAMES, value) ? value : 'pt'; }
const languageTextSources = new WeakMap();
const languageAttributeSources = new WeakMap();
Object.assign(LANGUAGE_TRANSLATIONS.en, {
  'Personalização da tela de login': 'Login screen customization',
  'Configure a aparência do cartão de acesso sem depender do tema interno do sistema.': 'Configure the login card appearance independently from the system theme.',
  'Cartão de login': 'Login card', 'Fundo transparente': 'Transparent background',
  'Usar o efeito de vidro do tema escuro, independente do tema escolhido no sistema.': 'Use the dark theme glass effect, regardless of the system theme.',
  'Cor do cartão': 'Card color', 'Fundo da tela': 'Screen background', 'Pré-visualização': 'Preview',
  'A imagem de fundo, a logo e a opção do cartão aparecem como no login.': 'The background image, logo and card option appear as they do on the login screen.',
  'Desktop': 'Desktop', 'Mobile': 'Mobile', 'Salvar personalização': 'Save customization'
});
Object.assign(LANGUAGE_TRANSLATIONS.es, {
  'Personalização da tela de login': 'Personalización de la pantalla de acceso',
  'Configure a aparência do cartão de acesso sem depender do tema interno do sistema.': 'Configure la apariencia de la tarjeta de acceso independientemente del tema del sistema.',
  'Cartão de login': 'Tarjeta de acceso', 'Fundo transparente': 'Fondo transparente',
  'Usar o efeito de vidro do tema escuro, independente do tema escolhido no sistema.': 'Usar el efecto de vidrio del tema oscuro, independientemente del tema del sistema.',
  'Cor do cartão': 'Color de la tarjeta', 'Fundo da tela': 'Fondo de pantalla', 'Pré-visualização': 'Vista previa',
  'A imagem de fundo, a logo e a opção do cartão aparecem como no login.': 'La imagen de fondo, el logotipo y la tarjeta aparecen como en la pantalla de acceso.',
  'Desktop': 'Escritorio', 'Mobile': 'Móvil', 'Salvar personalização': 'Guardar personalización'
});
function localizedText(portuguese, english, spanish) {
  const source = String(portuguese ?? '');
  if (!source || !String(english ?? '').trim() || !String(spanish ?? '').trim()) {
    throw new Error('Todo texto de interface precisa de versões em português, inglês e espanhol.');
  }
  LANGUAGE_TRANSLATIONS.en[source] = String(english);
  LANGUAGE_TRANSLATIONS.es[source] = String(spanish);
  interfaceTranslationsDirty = true;
  return source;
}
[
  ['Voltar', 'Back', 'Volver'], ['Voltar para playlists', 'Back to playlists', 'Volver a las playlists'],
  ['Buscar no menu', 'Search the menu', 'Buscar en el menú'],
  ['Associar às telas', 'Assign to screens', 'Asignar a pantallas'],
  ['Selecionar todas as telas', 'Select all screens', 'Seleccionar todas las pantallas'],
  ['A playlist selecionada substituirá a playlist atual das telas marcadas.', 'The selected playlist will replace the current playlist on checked screens.', 'La playlist seleccionada reemplazará la playlist actual de las pantallas marcadas.'],
  ['Nenhuma tela disponível para esta empresa.', 'No screens available for this company.', 'No hay pantallas disponibles para esta empresa.'],
  ['Salvar associações', 'Save assignments', 'Guardar asignaciones'],
  ['Associações salvas.', 'Assignments saved.', 'Asignaciones guardadas.'],
  ['Usuários da plataforma', 'Platform users', 'Usuarios de la plataforma'],
  ['Esta empresa está suspensa. Procure a administração para obter ajuda.', 'This company is suspended. Contact your administrator for help.', 'Esta empresa está suspendida. Contacta con la administración para obtener ayuda.'],
  ['Suspenso · Reativar', 'Suspended · Reactivate', 'Suspendida · Reactivar'],
  ['Buscar usuário', 'Search users', 'Buscar usuario'],
  ['Última comunicação', 'Last communication', 'Última comunicación'],
  ['Sem comunicação registrada', 'No communication recorded', 'Sin comunicación registrada'],
  ['Buscar tela', 'Search screens', 'Buscar pantalla'],
  ['Nenhuma tela encontrada.', 'No screens found.', 'No se encontraron pantallas.'],
  ['Nenhum usuário encontrado.', 'No users found.', 'No se encontraron usuarios.'],
  ['Filtrar arquivos por tipo e orientação', 'Filter files by type and orientation', 'Filtrar archivos por tipo y orientación'],
  ['Filtrar por orientação', 'Filter by orientation', 'Filtrar por orientación'],
  ['Domínio', 'Domain', 'Dominio'], ['Domínios', 'Domains', 'Dominios'], ['Subdomínio', 'Subdomain', 'Subdominio'],
  ['Domínio próprio', 'Custom domain', 'Dominio propio'], ['Subdomínio da plataforma', 'Platform subdomain', 'Subdominio de la plataforma'],
  ['Domínio da empresa', 'Company domain', 'Dominio de la empresa'], ['Domínios da organização', 'Organization domains', 'Dominios de la organización'],
  ['Domínios da plataforma', 'Platform domains', 'Dominios de la plataforma'], ['Registro DNS', 'DNS record', 'Registro DNS'],
  ['Endereço', 'Address', 'Dirección'], ['Endereço e status da identidade pública.', 'Public address and identity status.', 'Dirección y estado de la identidad pública.'],
  ['Consulte os domínios da organização e configure o endereço da empresa ativa.', 'View organization domains and configure the active company address.', 'Consulta los dominios de la organización y configura la dirección de la empresa activa.'],
  ['Configure o endereço e valide o DNS para ativar a empresa.', 'Configure the address and verify DNS to activate the company.', 'Configura la dirección y valida el DNS para activar la empresa.'],
  ['Endereço cadastrado e ativado.', 'Address registered and active.', 'Dirección registrada y activada.'],
  ['Domínio cadastrado. Configure o DNS e valide o apontamento para ativá-lo.', 'Domain registered. Configure DNS and verify the record to activate it.', 'Dominio registrado. Configura el DNS y valida el registro para activarlo.'],
  ['O DNS ainda não corresponde ao destino.', 'DNS does not point to the expected destination yet.', 'El DNS todavía no apunta al destino esperado.'],
  ['Esse endereço pertence à plataforma. Escolha “Subdomínio da plataforma”.', 'This address belongs to the platform. Choose “Platform subdomain”.', 'Esta dirección pertenece a la plataforma. Elige “Subdominio de la plataforma”.'],
  ['Endereço já cadastrado para esta empresa', 'Address already registered for this company', 'Dirección ya registrada para esta empresa'],
  ['Subdomínio já configurado para esta empresa', 'Subdomain already configured for this company', 'Subdominio ya configurado para esta empresa'],
  ['Subdomínio ativo. O endereço e a identidade da empresa são servidos automaticamente.', 'Subdomain active. The company address and identity are served automatically.', 'Subdominio activo. La dirección y la identidad de la empresa se sirven automáticamente.'],
  ['O domínio e a identidade da empresa são servidos automaticamente.', 'The company domain and identity are served automatically.', 'El dominio y la identidad de la empresa se sirven automáticamente.'],
  ['Instalar o app', 'Install the app', 'Instalar la aplicación'],
  ['O app Tec Play roda nas suas telas e exibe os conteúdos dos seus canais.', 'The Tec Play app runs on your screens and displays content from your channels.', 'La app de Tec Play funciona en tus pantallas y muestra el contenido de tus canales.'],
  ['Em breve', 'Coming soon', 'Próximamente'], ['Android TV / Google TV', 'Android TV / Google TV', 'Android TV / Google TV'],
  ['Player Windows', 'Windows player', 'Reproductor para Windows'], ['Aplicativo para computadores Windows.', 'App for Windows computers.', 'Aplicación para computadoras Windows.'],
  ['Aplicativo para Windows.', 'Windows app.', 'Aplicación para Windows.'],
  ['Aplicativo para Android TV, Google TV e dispositivos compatíveis.', 'App for Android TV, Google TV, and compatible devices.', 'Aplicación para Android TV, Google TV y dispositivos compatibles.'],
  ['Instalador Android gerado para o aplicativo da empresa.', 'Android installer generated for the company app.', 'Instalador de Android generado para la aplicación de la empresa.'],
  ['Versão disponível', 'Version available', 'Versión disponible'], ['Recomendado', 'Recommended', 'Recomendado'],
  ['APK atual pronto', 'Current APK ready', 'APK actual listo'], ['Build em andamento', 'Build in progress', 'Compilación en curso'],
  ['APK não disponível', 'APK unavailable', 'APK no disponible'], ['Indisponível', 'Unavailable', 'No disponible'],
  ['Ainda não há um APK pronto para esta empresa.', 'There is no APK ready for this company yet.', 'Aún no hay un APK listo para esta empresa.'],
  ['Configure o Aplicativo Personalizado da empresa e gere uma versão Android para disponibilizar o download.', 'Set up the company’s Custom App and generate an Android version to make it available for download.', 'Configura la aplicación personalizada de la empresa y genera una versión de Android para habilitar la descarga.'],
  ['Instale o APK', 'Install the APK', 'Instala el APK'],
  ['Transfira o arquivo para a TV Box e autorize a instalação quando solicitado.', 'Transfer the file to the TV box and allow installation when prompted.', 'Transfiere el archivo a la TV Box y autoriza la instalación cuando se solicite.'],
  ['Abra o Tec Player', 'Open Tec Player', 'Abre Tec Player'],
  ['A TV exibirá um código para vincular o dispositivo à empresa.', 'The TV will display a code to link the device to the company.', 'La TV mostrará un código para vincular el dispositivo a la empresa.'],
  ['Ative a tela', 'Activate the screen', 'Activa la pantalla'],
  ['Conclua a ativação em Telas para começar a reproduzir a playlist.', 'Complete activation under Screens to start playing the playlist.', 'Completa la activación en Pantallas para empezar a reproducir la playlist.'],
  ['Copiado', 'Copied', 'Copiado'],
  ['Baixar APK', 'Download APK', 'Descargar APK'], ['Copiar link do APK', 'Copy APK link', 'Copiar enlace del APK'],
  ['Baixe o APK desta empresa e instale na TV Box. Depois, abra o app para ativar a tela.', 'Download this company’s APK and install it on the TV box. Then open the app to activate the screen.', 'Descarga el APK de esta empresa e instálalo en la TV Box. Después, abre la app para activar la pantalla.'],
  ['O APK está sendo preparado.', 'The APK is being prepared.', 'Se está preparando el APK.'],
  ['Aguarde a conclusão da compilação e atualize esta página.', 'Wait for the build to finish, then refresh this page.', 'Espera a que termine la compilación y actualiza esta página.'],
  ['Atualizar status', 'Refresh status', 'Actualizar estado'],
  ['A última compilação não foi concluída.', 'The latest build did not complete.', 'La última compilación no se completó.'],
  ['Ainda não há um APK pronto para esta empresa.', 'There is no APK ready for this company yet.', 'Aún no hay un APK listo para esta empresa.'],
  ['Revise o aplicativo personalizado e gere uma nova versão.', 'Review the Custom App settings and generate a new version.', 'Revisa la aplicación personalizada y genera una nueva versión.'],
  ['Configure o Aplicativo Personalizado da empresa e gere uma versão Android para disponibilizar o download.', 'Set up the company’s Custom App and generate an Android version to make it available for download.', 'Configura la aplicación personalizada de la empresa y genera una versión de Android para habilitar la descarga.'],
  ['Player para Windows ainda não está disponível.', 'The Windows player is not available yet.', 'El reproductor para Windows aún no está disponible.'],
  ['Use o aplicativo Android em uma TV Box ou Android TV.', 'Use the Android app on a TV box or Android TV.', 'Usa la aplicación de Android en una TV Box o Android TV.'],
  ['Não foi possível consultar o APK desta empresa.', 'Could not retrieve this company’s APK.', 'No se pudo consultar el APK de esta empresa.'],
  ['Verifique se a empresa tem acesso à configuração de aplicativo personalizado.', 'Check whether the company has access to Custom App settings.', 'Comprueba si la empresa tiene acceso a la configuración de la aplicación personalizada.'],
  ['Link do APK copiado.', 'APK link copied.', 'Enlace del APK copiado.'],
  ['Não foi possível copiar o link neste navegador.', 'Could not copy the link in this browser.', 'No se pudo copiar el enlace en este navegador.'],
  ['Aguardando início', 'Waiting to start', 'Esperando para comenzar'], ['Preparando o projeto', 'Preparing the project', 'Preparando el proyecto'],
  ['Preparando os recursos da marca', 'Preparing brand assets', 'Preparando los recursos de marca'],
  ['Compilando o aplicativo', 'Building the app', 'Compilando la aplicación'], ['Compilação concluída', 'Build complete', 'Compilación completada'],
  ['Validando a assinatura', 'Verifying the signature', 'Verificando la firma'], ['Validando os metadados', 'Verifying metadata', 'Verificando los metadatos'],
  ['Finalizando a versão', 'Finishing the version', 'Finalizando la versión'], ['Versão criada', 'Version created', 'Versión creada'],
  ['Falha ao gerar a versão', 'Failed to generate the version', 'No se pudo generar la versión'],
  ['Falha ao gerar o APK por conflito em um recurso Android.', 'Failed to build the APK due to a conflict in an Android resource.', 'No se pudo generar el APK por un conflicto en un recurso de Android.'],
  ['Falha ao compilar o APK. Consulte o log técnico.', 'Failed to build the APK. Check the technical log.', 'No se pudo compilar el APK. Consulta el registro técnico.'],
  ['Build interrompido por reinício do Studio.', 'Build interrupted by a Studio restart.', 'Compilación interrumpida al reiniciar Studio.'],
  ['Ativo e validado', 'Active and verified', 'Activo y verificado'], ['Erro no apontamento', 'DNS record error', 'Error en el registro DNS'],
  ['Aguardando apontamento', 'Awaiting DNS configuration', 'Esperando la configuración DNS'], ['Não configurado', 'Not configured', 'Sin configurar'], ['Ainda não configurado', 'Not configured yet', 'Aún sin configurar'],
  ['Apontamento não validado', 'DNS record not verified', 'Registro DNS sin validar'],
  ['Registros de domínio e das empresas vinculadas.', 'Domain records for this company and linked companies.', 'Registros de dominio de esta empresa y las empresas vinculadas.'],
  ['Endereço', 'Address', 'Dirección'], ['Empresa selecionada', 'Selected company', 'Empresa seleccionada'],
  ['Nenhuma empresa encontrada.', 'No companies found.', 'No se encontraron empresas.'],
  ['Nenhum domínio cadastrado', 'No domain registered', 'No hay ningún dominio registrado'],
  ['Adicione um endereço próprio para apresentar a marca da empresa aos seus clientes.', 'Add a custom address to present your company branding to customers.', 'Añade una dirección propia para mostrar la marca de tu empresa a tus clientes.'],
  ['Configure o endereço e valide o DNS da sua empresa.', 'Configure your company address and verify its DNS.', 'Configura la dirección de tu empresa y valida su DNS.'],
  ['ENDEREÇO', 'ADDRESS', 'DIRECCIÓN'],
  ['Configuração automática', 'Automatic setup', 'Configuración automática'],
  ['DNS gerenciado pela plataforma', 'DNS managed by the platform', 'DNS gestionado por la plataforma'],
  ['A plataforma configura o endereço', 'The platform configures the address', 'La plataforma configura la dirección'],
  ['Você só escolhe o nome; não precisa ajustar DNS nem validar manualmente.', 'Just choose a name; there is no need to configure DNS or verify it manually.', 'Solo tienes que elegir un nombre; no necesitas configurar el DNS ni validarlo manualmente.'],
  ['em segundo plano. Você só escolhe o nome; não precisa ajustar DNS nem validar manualmente.', 'in the background. Just choose a name; there is no need to configure DNS or verify it manually.', 'en segundo plano. Solo tienes que elegir un nombre; no necesitas configurar el DNS ni validarlo manualmente.'],
  ['Registro para criar no seu provedor DNS', 'DNS record to add with your DNS provider', 'Registro DNS que debes crear en tu proveedor'],
  ['O nome do tipo de registro pode variar conforme o provedor.', 'The record type name may vary by provider.', 'El nombre del tipo de registro puede variar según el proveedor.'],
  ['Nome', 'Name', 'Nombre'], ['Destino', 'Target', 'Destino'], ['Copiar', 'Copy', 'Copiar'],
  ['Escolha seu subdomínio', 'Choose your subdomain', 'Elige tu subdominio'],
  ['Domínio próprio', 'Custom domain', 'Dominio propio'], ['Seu endereço principal · por exemplo, suaempresa.com.br', 'Your main address · for example, yourcompany.com', 'Tu dirección principal · por ejemplo, tuempresa.com'],
  ['Prévia do endereço', 'Address preview', 'Vista previa de la dirección'],
  ['Qual endereço seus clientes vão acessar?', 'What address will your customers use?', '¿Qué dirección usarán tus clientes?'],
  ['Digite apenas o nome. O endereço completo usará o domínio da plataforma.', 'Enter only the name. The full address will use the platform domain.', 'Escribe solo el nombre. La dirección completa usará el dominio de la plataforma.'],
  ['Digite apenas o domínio, sem caminhos ou portas. Você poderá trocar o endereço antes de concluir.', 'Enter the domain only, without paths or ports. You can change it before finishing.', 'Escribe solo el dominio, sin rutas ni puertos. Podrás cambiar la dirección antes de terminar.'],
  ['Endereço que será usado pelos clientes', 'Address customers will use', 'Dirección que usarán los clientes'],
  ['Ao salvar, o TecPlay ativa o endereço e o encaminha automaticamente para esta empresa.', 'When you save, TecPlay activates the address and routes it to this company automatically.', 'Al guardar, TecPlay activa la dirección y la dirige automáticamente a esta empresa.'],
  ['No painel DNS onde seu domínio está registrado, crie este apontamento:', 'In the DNS control panel where your domain is registered, create this record:', 'En el panel DNS donde está registrado tu dominio, crea este registro:'],
  ['Para domínio raiz, use ALIAS/ANAME ou CNAME flattening se o seu provedor oferecer. O TecPlay confere se os endereços A/AAAA resultantes correspondem ao destino.', 'For a root domain, use ALIAS/ANAME or CNAME flattening if your provider supports it. TecPlay checks that the resulting A/AAAA records match the target.', 'Para un dominio raíz, usa ALIAS/ANAME o aplanamiento CNAME si tu proveedor lo ofrece. TecPlay comprueba que los registros A/AAAA resultantes coincidan con el destino.'],
  ['Para domínio raiz, use ALIAS/ANAME ou CNAME flattening se o seu provedor oferecer. O TecPlay confere se os endereços A/AAAA resultantes correspondem ao destino. Depois de salvar, aguarde a propagação do DNS; ela pode levar algum tempo.', 'For a root domain, use ALIAS/ANAME or CNAME flattening if your provider supports it. TecPlay checks that the resulting A/AAAA records match the target. After saving, wait for DNS propagation; it may take some time.', 'Para un dominio raíz, usa ALIAS/ANAME o aplanamiento CNAME si tu proveedor lo ofrece. TecPlay comprueba que los registros A/AAAA resultantes coincidan con el destino. Después de guardar, espera la propagación del DNS; puede tardar un tiempo.'],
  ['Para este subdomínio, crie um CNAME com o nome mostrado acima. O destino deve ser exatamente o endereço indicado, sem adicionar https://. Depois de salvar, aguarde a propagação do DNS; ela pode levar algum tempo.', 'For this subdomain, create a CNAME record with the name shown above. The target must exactly match the address provided; do not add https://. After saving, wait for DNS propagation; it may take some time.', 'Para este subdominio, crea un registro CNAME con el nombre indicado arriba. El destino debe coincidir exactamente con la dirección indicada, sin añadir https://. Después de guardar, espera la propagación del DNS; puede tardar un tiempo.'],
  ['Depois de salvar, aguarde a propagação do DNS; ela pode levar algum tempo.', 'After saving, wait for DNS propagation; it may take some time.', 'Después de guardar, espera la propagación del DNS; puede tardar un tiempo.'],
  ['A marca configurada será aplicada quando o endereço for salvo.', 'The configured branding will be applied when the address is saved.', 'La marca configurada se aplicará al guardar la dirección.'],
  ['A marca já configurada será aplicada automaticamente neste domínio após a validação.', 'The existing branding will be applied to this domain automatically after verification.', 'La marca actual se aplicará automáticamente a este dominio después de la validación.'],
  ['IDENTIDADE DA EMPRESA', 'COMPANY BRANDING', 'IDENTIDAD DE LA EMPRESA'],
  ['A logo, as cores e a aparência da tela de acesso ficam na Personalização. Você também pode enviar ou trocar a logo aqui; ela será salva na mesma identidade usada no login.', 'The logo, colors, and sign-in page appearance are managed in Personalization. You can also upload or change the logo here; it will use the same branding as the sign-in page.', 'El logo, los colores y la apariencia de la página de acceso se configuran en Personalización. También puedes subir o cambiar el logo aquí; se usará la misma identidad que en el acceso.'],
  ['Ajustar identidade em Personalização', 'Adjust branding in Personalization', 'Ajustar la identidad en Personalización'],
  ['Abrir Personalização', 'Open Personalization', 'Abrir Personalización'],
  ['aplicada neste endereço ao salvar', 'applied to this address when saved', 'se aplicará a esta dirección al guardar'],
  ['aplicada após validar o DNS', 'applied after DNS verification', 'se aplicará tras validar el DNS'],
  ['O subdomínio será ativado automaticamente ao salvar.', 'The subdomain will be activated automatically when saved.', 'El subdominio se activará automáticamente al guardar.'],
  ['O TecPlay salva o endereço como pendente. Depois que o DNS estiver configurado, valide o apontamento para ativá-lo.', 'TecPlay saves the address as pending. Once DNS is configured, verify the record to activate it.', 'TecPlay guarda la dirección como pendiente. Cuando el DNS esté configurado, valida el registro para activarlo.'],
  ['Seu endereço com a identidade da empresa, em poucos passos', 'Your company-branded address in a few steps', 'Tu dirección con la identidad de tu empresa, en pocos pasos'],
  ['Fechar assistente', 'Close wizard', 'Cerrar asistente'], ['Em andamento', 'In progress', 'En curso'],
  ['Concluído', 'Complete', 'Completado'], ['Pendente', 'Pending', 'Pendiente'],
  ['O domínio só será cadastrado ao concluir a revisão.', 'The domain will be registered after you finish the review.', 'El dominio se registrará al finalizar la revisión.'],
  ['Qual endereço vai ter a sua marca?', 'What address will use your branding?', '¿Qué dirección tendrá tu marca?'],
  ['Escolha como seus clientes vão acessar a experiência da empresa.', 'Choose how customers will access your company experience.', 'Elige cómo accederán tus clientes a la experiencia de tu empresa.'],
  ['Endereço provisionado automaticamente', 'Address provisioned automatically', 'Dirección aprovisionada automáticamente'],
  ['A plataforma configura DNS e encaminhamento em segundo plano.', 'The platform configures DNS and routing in the background.', 'La plataforma configura el DNS y el enrutamiento en segundo plano.'],
  ['Configure o apontamento DNS', 'Configure the DNS record', 'Configura el registro DNS'],
  ['Faça este ajuste no provedor onde o domínio está registrado.', 'Make this change with the provider where your domain is registered.', 'Haz este cambio en el proveedor donde está registrado tu dominio.'],
  ['Confira a identidade da empresa', 'Review your company branding', 'Revisa la identidad de tu empresa'],
  ['A personalização existente será usada automaticamente no novo endereço.', 'Your existing customization will be used automatically at the new address.', 'La personalización actual se usará automáticamente en la nueva dirección.'],
  ['Revise antes de cadastrar', 'Review before registering', 'Revisa antes de registrar'],
  ['Confira o endereço, o apontamento e a marca associados.', 'Review the address, DNS record, and associated branding.', 'Revisa la dirección, el registro DNS y la marca asociada.'],
  ['Editar domínio', 'Edit domain', 'Editar dominio'], ['Novo domínio', 'New domain', 'Nuevo dominio'],
  ['Cancelar', 'Cancel', 'Cancelar'], ['Anterior', 'Previous', 'Anterior'], ['Cadastrar domínio', 'Register domain', 'Registrar dominio'],
  ['Próximo', 'Next', 'Siguiente'], ['Validar apontamento', 'Verify DNS record', 'Validar registro DNS'],
  ['Abrir domínio', 'Open domain', 'Abrir dominio'], ['Adicionar domínio', 'Add domain', 'Añadir dominio'],
  ['Domínio validado e ativado.', 'Domain verified and activated.', 'Dominio validado y activado.'],
  ['O DNS ainda não corresponde ao destino indicado.', 'DNS does not point to the specified target yet.', 'El DNS todavía no apunta al destino indicado.'],
  ['Configure o registro DNS abaixo e valide o apontamento para ativar o domínio.', 'Configure the DNS record below and verify it to activate the domain.', 'Configura el registro DNS y valídalo para activar el dominio.'],
  ['O domínio está validado. A identidade da empresa é aplicada neste endereço.', 'The domain is verified. The company branding is applied at this address.', 'El dominio está validado. La identidad de la empresa se aplica en esta dirección.'],
  ['Endereço e status da identidade pública.', 'Public address and branding status.', 'Dirección y estado de la identidad pública.'],
  ['Editar domínio', 'Edit domain', 'Editar dominio'], ['Não foi possível verificar agora.', 'Could not verify right now.', 'No se pudo verificar ahora.'],
  ['Este nome é reservado pela plataforma.', 'This name is reserved by the platform.', 'Este nombre está reservado por la plataforma.'],
  ['Este subdomínio já está vinculado a outra empresa.', 'This subdomain is already linked to another company.', 'Este subdominio ya está vinculado a otra empresa.'],
  ['Este subdomínio está disponível para esta empresa.', 'This subdomain is available for this company.', 'Este subdominio está disponible para esta empresa.'],
  ['O apontamento CNAME ainda não foi encontrado.', 'The CNAME record has not been found yet.', 'Aún no se ha encontrado el registro CNAME.'],
  ['Digite apenas o domínio, sem caminho, porta ou protocolo.', 'Enter only the domain, without a path, port, or protocol.', 'Escribe solo el dominio, sin ruta, puerto ni protocolo.'],
  ['Digite apenas um nome de subdomínio, sem pontos ou espaços.', 'Enter a subdomain name only, without dots or spaces.', 'Escribe solo el nombre del subdominio, sin puntos ni espacios.'],
  ['Informe um domínio raiz válido, como suaempresa.com.br.', 'Enter a valid root domain, such as yourcompany.com.', 'Escribe un dominio raíz válido, como tuempresa.com.'],
  ['Informe um subdomínio válido, como painel.suaempresa.com.br.', 'Enter a valid subdomain, such as app.yourcompany.com.', 'Escribe un subdominio válido, como app.tuempresa.com.'],
  ['Exibição de conteúdo', 'Content display', 'Visualización de contenido'], ['Relatório de exibição de conteúdo', 'Content display report', 'Informe de visualización de contenido'],
  ['Aplicativo Personalizado', 'Custom App', 'Aplicación personalizada'], ['Telas', 'Screens', 'Pantallas'], ['Ver telas', 'View screens', 'Ver pantallas'],
  ['Conecte a tela ao TecPlay', 'Connect a screen to TecPlay', 'Conecta una pantalla a TecPlay'],
  ['Conecte a televisão Techplay', 'Connect your TV to Techplay', 'Conecta tu televisor a Techplay'],
  ['Conecte sua televisão TechPlay', 'Connect your TV to TechPlay', 'Conecta tu televisor a TechPlay'],
  ['Ver telas', 'View screens', 'Ver pantallas'], ['Armazenamento', 'Storage', 'Almacenamiento'],
  ['Espaço usado pela mídia da organização', 'Storage used by organization media', 'Espacio usado por los archivos multimedia de la organización'],
  ['Você está usando', 'You are using', 'Estás usando'], ['do armazenamento disponível.', 'of available storage.', 'del almacenamiento disponible.'],
  ['Nenhum conteúdo parado ocupando espaço.', 'No unused content is taking up space.', 'No hay contenido sin usar ocupando espacio.'],
  ['Prepare sua operação', 'Set up your operation', 'Prepara tu operación'], ['PRIMEIROS PASSOS', 'GETTING STARTED', 'PRIMEROS PASOS'],
  ['Conclua estas etapas para começar a exibir conteúdo.', 'Complete these steps to start displaying content.', 'Completa estos pasos para empezar a mostrar contenido.'],
  ['Crie sua primeira playlist', 'Create your first playlist', 'Crea tu primera playlist'], ['Adicione uma tela', 'Add a screen', 'Añade una pantalla'],
  ['Saúde da frota', 'Fleet health', 'Estado de los dispositivos'], ['terminais cadastrados', 'registered terminals', 'terminales registrados'],
  ['Ações rápidas', 'Quick actions', 'Acciones rápidas'], ['ATALHOS', 'SHORTCUTS', 'ACCESOS DIRECTOS'],
  ['Organizar o conteúdo dos players', 'Organize player content', 'Organiza el contenido de los reproductores'],
  ['Acompanhar conexão e localização', 'Monitor connection and location', 'Supervisa la conexión y ubicación'],
  ['Consultar conexão dos players', 'Check player connections', 'Consulta las conexiones de los reproductores'],
  ['Conectar', 'Connect', 'Conectar'], ['Dashboard', 'Dashboard', 'Panel'], ['Visão Geral', 'Overview', 'Resumen'],
  ['Operação', 'Operations', 'Operación'], ['Relatórios', 'Reports', 'Informes'], ['Administração', 'Administration', 'Administración'],
  ['Biblioteca', 'Library', 'Biblioteca'], ['Programação', 'Programming', 'Programación'], ['Auditoria', 'Audit log', 'Auditoría'],
  ['Imagens e vídeos', 'Images and videos', 'Imágenes y vídeos'], ['Imagens', 'Images', 'Imágenes'], ['Vídeos', 'Videos', 'Vídeos'],
  ['Biblioteca de mídias', 'Media library', 'Biblioteca multimedia'], ['Pesquisar arquivo', 'Search files', 'Buscar archivos'],
  ['Nome do arquivo', 'File name', 'Nombre del archivo'], ['Ordenar por envio', 'Sort by upload date', 'Ordenar por fecha de carga'],
  ['Ordenar arquivos por data de envio', 'Sort files by upload date', 'Ordenar archivos por fecha de carga'],
  ['Mais recentes', 'Newest first', 'Más recientes'], ['Mais antigos', 'Oldest first', 'Más antiguos'],
  ['Filtrar arquivos', 'Filter files', 'Filtrar archivos'], ['Áudios', 'Audio', 'Audio'],
  ['Arraste qualquer arquivo para esta biblioteca ou para uma pasta.', 'Drag any file into this library or a folder.', 'Arrastra cualquier archivo a esta biblioteca o a una carpeta.'],
  ['Envie imagens e vídeos ou arraste os arquivos para esta área.', 'Upload images and videos or drag files into this area.', 'Sube imágenes y vídeos o arrastra los archivos a esta área.'],
  ['Enviar arquivos', 'Upload files', 'Subir archivos'], ['Esvaziar arquivos', 'Clear files', 'Vaciar archivos'],
  ['Selecione uma empresa para enviar arquivos.', 'Select a company to upload files.', 'Selecciona una empresa para subir archivos.'],
  ['Nova pasta', 'New folder', 'Nueva carpeta'], ['Pesquisar por pasta', 'Search folders', 'Buscar carpetas'],
  ['Notícias', 'News', 'Noticias'], ['Música / Rádio', 'Music / Radio', 'Música / Radio'], ['Agrupamento', 'Grouping', 'Agrupación'],
  ['Pesquisa', 'Search', 'Búsqueda'], ['Nome do conteúdo', 'Content name', 'Nombre del contenido'],
  ['Nome da playlist', 'Playlist name', 'Nombre de la playlist'], ['Visualização', 'Preview', 'Vista previa'], ['Ações secundárias', 'Secondary actions', 'Acciones secundarias'], ['Nome do arquivo ou pasta', 'File or folder name', 'Nombre del archivo o carpeta'],
  ['Pesquisar item da playlist', 'Search playlist items', 'Buscar elementos de la playlist'], ['Pesquisar playlist', 'Search playlists', 'Buscar playlists'],
  ['Nenhuma playlist encontrada.', 'No playlists found.', 'No se encontraron playlists.'],
  ['Cards', 'Cards', 'Tarjetas'],
  ['Todos', 'All', 'Todos'], ['Horizontal', 'Landscape', 'Apaisado'], ['Vertical', 'Portrait', 'Vertical'],
  ['Horizontal · paisagem', 'Landscape · landscape', 'Horizontal · apaisado'], ['Vertical · retrato', 'Portrait · portrait', 'Vertical · retrato'],
  ['Adicionar pasta pública', 'Add public folder', 'Añadir carpeta pública'], ['Editar pasta pública', 'Edit public folder', 'Editar carpeta pública'],
  ['Carregando pastas públicas…', 'Loading public folders…', 'Cargando carpetas públicas…'],
  ['Nenhuma pasta pública cadastrada', 'No public folders added', 'No hay carpetas públicas registradas'],
  ['Adicione o link de uma pasta compartilhada como “qualquer pessoa com o link · leitor”.', 'Add the link to a shared folder with “anyone with the link · viewer” access.', 'Añade el enlace de una carpeta compartida con acceso de “cualquier persona con el enlace · lector”.'],
  ['Arraste uma pasta pública para a playlist ao lado.', 'Drag a public folder to the playlist beside it.', 'Arrastra una carpeta pública a la playlist de al lado.'],
  ['Pasta pública atualizada.', 'Public folder updated.', 'Carpeta pública actualizada.'], ['Pasta pública adicionada.', 'Public folder added.', 'Carpeta pública añadida.'],
  ['Pasta pública sincronizada.', 'Public folder synced.', 'Carpeta pública sincronizada.'], ['Pasta pública excluída.', 'Public folder deleted.', 'Carpeta pública eliminada.'],
  ['Google Drive da empresa', 'Company Google Drive', 'Google Drive de la empresa'], ['Link da pasta pública', 'Public folder link', 'Enlace de la carpeta pública'],
  ['Minhas contas TikTok', 'My TikTok accounts', 'Mis cuentas de TikTok'], ['Playlists públicas', 'Public playlists', 'Playlists públicas'],
  ['Conecte uma ou mais contas TikTok.', 'Connect one or more TikTok accounts.', 'Conecta una o más cuentas de TikTok.'],
  ['Contas e playlists públicas do TikTok para os players.', 'TikTok accounts and public playlists for players.', 'Cuentas y playlists públicas de TikTok para los players.'],
  ['Conecte uma ou mais contas', 'Connect one or more accounts', 'Conecta una o más cuentas'],
  ['Nenhuma conta TikTok cadastrada.', 'No TikTok accounts added.', 'No hay cuentas de TikTok registradas.'],
  ['Nenhuma playlist criada.', 'No playlists created.', 'No hay playlists creadas.'],
  ['Adicione uma conta para começar.', 'Add an account to get started.', 'Añade una cuenta para comenzar.'],
  ['Crie uma playlist para começar.', 'Create a playlist to get started.', 'Crea una playlist para comenzar.'],
  ['Adicionar conta TikTok', 'Add TikTok account', 'Añadir cuenta de TikTok'],
  ['Adicionar nova conta TikTok', 'Add new TikTok account', 'Añadir nueva cuenta de TikTok'],
  ['Criar playlist TikTok', 'Create TikTok playlist', 'Crear playlist de TikTok'], ['Criar nova playlist', 'Create new playlist', 'Crear nueva playlist'],
  ['Contas TikTok', 'TikTok accounts', 'Cuentas de TikTok'], ['Playlists TikTok', 'TikTok playlists', 'Playlists de TikTok'],
  ['Conta TikTok', 'TikTok account', 'Cuenta de TikTok'], ['Acessos rápidos do TikTok', 'TikTok quick actions', 'Accesos rápidos de TikTok'],
  ['Nome do canal', 'Channel name', 'Nombre del canal'], ['Nome do vídeo', 'Video name', 'Nombre del vídeo'], ['Nome da live', 'Live name', 'Nombre de la transmisión'],
  ['Nome do perfil ou fonte', 'Profile or source name', 'Nombre del perfil o fuente'], ['Playlist musical', 'Music playlist', 'Playlist musical'],
  ['Rádio online', 'Online radio', 'Radio en línea'], ['Nenhuma mídia enviada ainda.', 'No media uploaded yet.', 'Aún no hay contenido subido.'],
  ['Todos os arquivos em sequência', 'All files in sequence', 'Todos los archivos en secuencia'], ['Sequência em tela cheia', 'Full-screen sequence', 'Secuencia a pantalla completa'],
  ['Itens da playlist', 'Playlist items', 'Elementos de la playlist'], ['Biblioteca', 'Library', 'Biblioteca'], ['Voltar à biblioteca', 'Back to library', 'Volver a la biblioteca'],
  ['Selecione arquivos de uma mesma empresa para associar às playlists.', 'Select files from the same company to add to playlists.', 'Selecciona archivos de la misma empresa para añadirlos a playlists.'],
  ['arquivos selecionados', 'selected files', 'archivos seleccionados'],
  ['Duração de imagens (segundos)', 'Image duration (seconds)', 'Duración de imágenes (segundos)'],
  ['Selecione pelo menos uma playlist.', 'Select at least one playlist.', 'Selecciona al menos una playlist.'],
  ['Associações concluídas', 'Completed associations', 'Asociaciones completadas'],
  ['Já associados', 'Already associated', 'Ya asociados'],
  ['Falhas', 'Failures', 'Errores'],
  ['Destino', 'Destination', 'Destino'], ['Selecionar várias playlists', 'Select multiple playlists', 'Seleccionar varias playlists'],
  ['Selecionar todas as playlists', 'Select all playlists', 'Seleccionar todas las playlists'],
  ['As playlists marcadas receberão o conteúdo no Bloco 1.', 'Selected playlists will receive the content in Block 1.', 'Las playlists seleccionadas recibirán el contenido en el Bloque 1.'],
  ['Playlist de destino', 'Destination playlist', 'Playlist de destino'], ['Bloco de destino', 'Destination block', 'Bloque de destino'],
  ['O conteúdo será colocado no primeiro bloco por padrão; escolha outro se quiser.', 'Content is added to the first block by default; choose another if you prefer.', 'El contenido se añade al primer bloque de forma predeterminada; puedes elegir otro.'],
  ['Conteúdo associado à playlist.', 'Content added to playlist.', 'Contenido asociado a la playlist.'],
  ['O conteúdo já estava na playlist; o bloco de destino foi atualizado.', 'The content was already in the playlist; its destination block was updated.', 'El contenido ya estaba en la playlist; se actualizó el bloque de destino.'],
  ['Selecione pelo menos uma playlist.', 'Select at least one playlist.', 'Selecciona al menos una playlist.'],
  ['Selecione uma playlist.', 'Select a playlist.', 'Selecciona una playlist.'],
  ['Confira as permissões e tente novamente.', 'Check permissions and try again.', 'Comprueba los permisos e inténtalo de nuevo.'],
  ['Salvar playlist', 'Save playlist', 'Guardar playlist'], ['Playlist salva.', 'Playlist saved.', 'Playlist guardada.'],
  ['Nova playlist', 'New playlist', 'Nueva playlist'], ['Nome', 'Name', 'Nombre'], ['Itens', 'Items', 'Elementos'],
  ['Duração da imagem (segundos)', 'Image duration (seconds)', 'Duración de la imagen (segundos)'],
  ['Duração do vídeo em segundos (-1 = duração natural)', 'Video duration in seconds (-1 = natural duration)', 'Duración del vídeo en segundos (-1 = duración natural)'],
  ['Gerencie as fontes desta empresa; fontes existentes ficam listadas aqui.', 'Manage this company’s feeds; existing feeds are listed here.', 'Administra las fuentes de esta empresa; aquí aparecen las fuentes existentes.'],
  ['RSS · referência externa', 'RSS · external feed', 'RSS · fuente externa'], ['Fontes RSS cadastradas para esta empresa', 'RSS feeds registered for this company', 'Fuentes RSS registradas para esta empresa'],
  ['Informações externas', 'External content', 'Información externa'], ['Fontes RSS para alimentar as notícias', 'RSS feeds for news content', 'Fuentes RSS para las noticias'],
  ['Imagens, vídeos e conteúdos especiais da empresa', 'Company images, videos, and special content', 'Imágenes, vídeos y contenido especial de la empresa'],
  ['Conteúdo e programação dos terminais', 'Screen content and scheduling', 'Contenido y programación de las pantallas'],
  ['Pastas de mídia da empresa para usar nas playlists', 'Company media folders for playlists', 'Carpetas multimedia de la empresa para usar en playlists'],
  ['Conteúdo informativo para os terminais', 'Informational content for screens', 'Contenido informativo para las pantallas'],
  ['Informações meteorológicas para os terminais', 'Weather information for screens', 'Información meteorológica para las pantallas'],
  ['Conteúdo do YouTube para os terminais', 'YouTube content for screens', 'Contenido de YouTube para las pantallas'],
  ['Fotos, Reels e Stories para os terminais', 'Photos, Reels, and Stories for screens', 'Fotos, Reels y Stories para las pantallas'],
  ['Arquivos do Google Drive para os terminais', 'Google Drive files for screens', 'Archivos de Google Drive para las pantallas'],
  ['Conteúdo musical para os terminais', 'Music content for screens', 'Contenido musical para las pantallas'],
  ['Conteúdo do TikTok para os terminais', 'TikTok content for screens', 'Contenido de TikTok para las pantallas'],
  ['Configure as chegadas e partidas aéreas dos terminais.', 'Configure flight arrivals and departures for screens.', 'Configura las llegadas y salidas de vuelos para las pantallas.'],
  ['Configure os campeonatos que serão exibidos nos terminais.', 'Configure the championships to display on screens.', 'Configura los campeonatos que se mostrarán en las pantallas.'],
  ['Configure a hora certa que será exibida nos terminais.', 'Configure the clock shown on screens.', 'Configura el reloj que se mostrará en las pantallas.'],
  ['Analytics e operação de digital signage', 'Digital signage analytics and operations', 'Análisis y operación de señalización digital'],
  ['Empresas e administradores', 'Companies and administrators', 'Empresas y administradores'], ['Empresas e subempresas do seu escopo', 'Companies and subsidiaries in your scope', 'Empresas y filiales de tu ámbito'],
  ['Telas, dispositivos e conectividade', 'Screens, devices, and connectivity', 'Pantallas, dispositivos y conectividad'], ['Solicitações temporárias', 'Temporary requests', 'Solicitudes temporales'],
  ['Histórico de ações administrativas', 'Administrative activity history', 'Historial de acciones administrativas'], ['Personalize a identidade visual do Studio.', 'Customize the Studio’s visual identity.', 'Personaliza la identidad visual del Studio.'],
  ['Personalize o login e a identidade visual exibidos no domínio da sua empresa.', 'Customize the sign-in page and branding shown on your company domain.', 'Personaliza la página de acceso y la identidad visual de tu dominio empresarial.'],
  ['Origem da identidade visual', 'Branding source', 'Origen de la identidad visual'],
  ['Use a configuração própria desta empresa ou herde a identidade visual de outra empresa ativa da mesma conta.', 'Use this company’s own settings or inherit the branding of another active company in the same account.', 'Usa la configuración propia de esta empresa o hereda la identidad visual de otra empresa activa de la misma cuenta.'],
  ['Alterações na empresa de origem serão refletidas aqui. Domínio, usuários, licenças e app personalizado continuam independentes.', 'Changes to the source company will appear here. Domains, users, licenses, and the custom app remain independent.', 'Los cambios de la empresa de origen se reflejarán aquí. El dominio, los usuarios, las licencias y la aplicación personalizada siguen siendo independientes.'],
  ['Identidade visual', 'Branding', 'Identidad visual'], ['Configuração própria desta empresa', 'This company’s own settings', 'Configuración propia de esta empresa'],
  ['Identidade visual compartilhada', 'Shared branding', 'Identidad visual compartida'],
  ['Esta empresa está usando a identidade visual de', 'This company is using the branding of', 'Esta empresa está usando la identidad visual de'],
  ['As configurações locais continuam salvas. Você pode voltar a usá-las a qualquer momento.', 'Your local settings are still saved. You can switch back to them at any time.', 'La configuración local sigue guardada. Puedes volver a usarla cuando quieras.'],
  ['Herdando de', 'Inheriting from', 'Heredando de'], ['Os valores próprios desta empresa permanecem salvos.', 'This company’s own settings remain saved.', 'La configuración propia de esta empresa sigue guardada.'],
  ['Imagem exibida na tela de acesso pelo domínio personalizado.', 'Image shown on the sign-in page for the custom domain.', 'Imagen que se muestra en la página de acceso del dominio personalizado.'],
  ['Imagem exibida dentro do Studio deste cliente.', 'Image shown inside this company’s Studio.', 'Imagen que se muestra dentro del Studio de esta empresa.'],
  ['Adicionar logo', 'Add logo', 'Añadir logo'], ['Remover fundo', 'Remove background', 'Quitar fondo'],
  ['Cores internas do sistema', 'System interface colors', 'Colores internos del sistema'], ['Personalize as cores do Studio para os temas claro e escuro.', 'Customize Studio colors for light and dark themes.', 'Personaliza los colores del Studio para los temas claro y oscuro.'],
  ['Exibições de conteúdo nos players', 'Content views on players', 'Visualizaciones de contenido en los reproductores'],
  ['Fontes e referências', 'Feeds and references', 'Fuentes y referencias'], ['Canais RSS usados pelas notícias', 'RSS feeds used by news stories', 'Canales RSS utilizados por las noticias'],
  ['fonte', 'feed', 'fuente'], ['fontes', 'feeds', 'fuentes'], ['Nenhuma fonte cadastrada', 'No feeds registered', 'No hay fuentes registradas'],
  ['Nenhuma fonte RSS cadastrada', 'No RSS feeds registered', 'No hay fuentes RSS registradas'], ['Use “Adicionar fonte RSS” para cadastrar a primeira fonte desta empresa.', 'Use “Add RSS feed” to add this company’s first feed.', 'Usa “Añadir fuente RSS” para registrar la primera fuente de esta empresa.'],
  ['Clique em “Adicionar fonte e referência” para começar.', 'Select “Add feed and reference” to get started.', 'Haz clic en “Añadir fuente y referencia” para comenzar.'],
  ['Carregando fontes RSS…', 'Loading RSS feeds…', 'Cargando fuentes RSS…'],
  ['Carregando informações externas…', 'Loading external information…', 'Cargando información externa…'], ['Cadastre os RSS que alimentarão os templates de notícias.', 'Add the RSS feeds that will supply news templates.', 'Registra los RSS que proporcionarán contenido a las plantillas de noticias.'],
  ['Adicionar fonte e referência', 'Add feed and reference', 'Añadir fuente y referencia'], ['Link', 'Link', 'Enlace'], ['Nome da fonte', 'Feed name', 'Nombre de la fuente'], ['Link da referência', 'Feed URL', 'URL de la fuente'],
  ['Fonte RSS salva.', 'RSS feed saved.', 'Fuente RSS guardada.'], ['Fonte RSS excluída.', 'RSS feed deleted.', 'Fuente RSS eliminada.'],
  ['Nome da pasta', 'Folder name', 'Nombre de la carpeta'], ['Pasta do Google Drive', 'Google Drive folder', 'Carpeta de Google Drive'], ['Agrupamento', 'Grouping', 'Agrupación'],
  ['Visualizar miniaturas do RSS', 'Preview RSS thumbnails', 'Ver miniaturas del RSS'], ['Editar fonte RSS', 'Edit RSS feed', 'Editar fuente RSS'], ['Excluir fonte RSS', 'Delete RSS feed', 'Eliminar fuente RSS'],
  ['Miniaturas do RSS', 'RSS thumbnails', 'Miniaturas del RSS'], ['Consultando o RSS…', 'Checking the RSS feed…', 'Consultando el RSS…'],
  ['Carregando as imagens das publicações.', 'Loading publication images.', 'Cargando las imágenes de las publicaciones.'], ['Nenhuma miniatura encontrada', 'No thumbnails found', 'No se encontraron miniaturas'],
  ['O RSS foi consultado, mas não informou imagens nas publicações disponíveis.', 'The RSS feed was checked, but its available posts did not include images.', 'Se consultó el RSS, pero las publicaciones disponibles no incluyen imágenes.'],
  ['miniatura encontrada', 'thumbnail found', 'miniatura encontrada'], ['miniaturas encontradas', 'thumbnails found', 'miniaturas encontradas'],
  ['no RSS.', 'in the RSS feed.', 'en el RSS.'], ['Canal atualizado em', 'Feed updated on', 'Canal actualizado el'], ['Atualizado em', 'Updated on', 'Actualizado el'],
  ['Data não informada', 'Date not provided', 'Fecha no indicada'], ['Data não informada no XML', 'Date not provided in XML', 'Fecha no indicada en el XML'],
  ['Publicação', 'Post', 'Publicación'], ['Fonte RSS', 'RSS feed', 'Fuente RSS'], ['Não foi possível carregar o RSS', 'Could not load the RSS feed', 'No se pudo cargar el RSS'],
  ['Verifique o link da fonte e tente novamente.', 'Check the feed URL and try again.', 'Comprueba la URL de la fuente e inténtalo de nuevo.'],
  ['Editar arquivo', 'Edit file', 'Editar archivo'], ['Copiar arquivo', 'Copy file', 'Copiar archivo'], ['Excluir da playlist', 'Remove from playlist', 'Quitar de la playlist'],
  ['Arrastar', 'Drag', 'Arrastrar'], ['Duração', 'Duration', 'Duración'], ['Bloco 1', 'Block 1', 'Bloque 1'], ['Novo bloco', 'New block', 'Nuevo bloque'],
  ['Natural', 'Natural', 'Natural'], ['Salvo', 'Saved', 'Guardado'], ['Salvando…', 'Saving…', 'Guardando…'], ['Erro ao salvar', 'Save error', 'Error al guardar'],
  ['Adicionar à playlist', 'Add to playlist', 'Añadir a la playlist'], ['Mostrar senha', 'Show password', 'Mostrar contraseña'], ['Ocultar senha', 'Hide password', 'Ocultar contraseña'],
  ['Prévia TV', 'TV Preview', 'Vista previa TV'], ['Pré-visualizar na TV', 'Preview on TV', 'Vista previa en TV'], ['Enviando arquivos…', 'Uploading files…', 'Subiendo archivos…'],
  ['Solte os arquivos aqui', 'Drop files here', 'Suelta los archivos aquí'], ['Limpar seleção', 'Clear selection', 'Limpiar selección'],
  ['1. Conteúdo e ordem', '1. Content & order', '1. Contenido y orden'], ['2. Marca e dados', '2. Brand & data', '2. Marca y datos'], ['3. Cores e contraste', '3. Colors & contrast', '3. Colores y contraste'],
  ['Fundo claro atrás da logo', 'Light pill behind logo', 'Fondo claro detrás del logo'],
  ['Excluir selecionados', 'Delete selected', 'Eliminar seleccionados'], ['Selecionados', 'Selected', 'Seleccionados'],
  ['Selecionar todos', 'Select all', 'Seleccionar todos'],
  ['Desmarcar todos', 'Deselect all', 'Deseleccionar todos'],
  ['Mais fontes', 'More sources', 'Más fuentes'], ['Aplicar playlist', 'Apply playlist', 'Aplicar playlist'],
  ['Enviar mídia', 'Upload media', 'Subir multimedia'], ['Ver telas offline', 'View offline screens', 'Ver pantallas offline'],
  ['Telas selecionadas', 'Selected screens', 'Pantallas seleccionadas'], ['Playlist da tela atualizada.', 'Screen playlist updated.', 'Playlist de la pantalla actualizada.'],
  ['Selecionar todas as telas', 'Select all screens', 'Seleccionar todas las pantallas'],
  ['Buscar notícia', 'Search news', 'Buscar noticias'], ['Nova notícia', 'New story', 'Nueva noticia'], ['Nova previsão do tempo', 'New weather forecast', 'Nuevo pronóstico del tiempo'],
  ['Adicionar aeroporto', 'Add airport', 'Añadir aeropuerto'], ['Adicionar campeonato', 'Add championship', 'Añadir campeonato'],
  ['Adicionar cidade', 'Add city', 'Añadir ciudad'], ['Adicionar fonte RSS', 'Add RSS feed', 'Añadir fuente RSS'],
  ['Adicionar aos favoritos', 'Add to favorites', 'Añadir a favoritos'], ['Remover dos favoritos', 'Remove from favorites', 'Quitar de favoritos'],
  ['Empresas', 'Companies', 'Empresas'], ['Buscar empresa', 'Search companies', 'Buscar empresas'], ['Empresa principal', 'Primary company', 'Empresa principal'],
  ['Empresa vinculada', 'Linked company', 'Empresa vinculada'], ['Atual', 'Current', 'Actual'], ['Empresa ativa', 'Active company', 'Empresa activa'],
  ['Empresa atual', 'Current company', 'Empresa actual'], ['Ir para todas as empresas', 'View all companies', 'Ver todas las empresas'],
  ['Adicionar tela', 'Add a screen', 'Añadir una pantalla'], ['Adicione uma tela', 'Add a screen', 'Añade una pantalla'],
  ['Usuários', 'Users', 'Usuarios'], ['Usuários da empresa', 'Company users', 'Usuarios de la empresa'],
  ['Esses acessos pertencem somente à empresa selecionada.', 'These user accounts belong only to the selected company.', 'Estos accesos pertenecen únicamente a la empresa seleccionada.'],
  ['Nível de acesso', 'Access level', 'Nivel de acceso'], ['Status', 'Status', 'Estado'], ['Ações', 'Actions', 'Acciones'],
  ['Editor', 'Editor', 'Editor'], ['Nenhum usuário cadastrado para esta empresa.', 'No users are registered for this company.', 'No hay usuarios registrados para esta empresa.'],
  ['Buscar por nome ou e-mail', 'Search by name or email', 'Buscar por nombre o correo electrónico'],
  ['Digite para filtrar', 'Type to filter', 'Escribe para filtrar'], ['Usuário', 'User', 'Usuario'],
  ['Nível de acesso nesta empresa', 'Access level for this company', 'Nivel de acceso en esta empresa'],
  ['Usuário vinculado à empresa.', 'User linked to the company.', 'Usuario vinculado a la empresa.'],
  ['Role', 'Role', 'Rol'], ['Criar', 'Create', 'Crear'],
  ['RELATÓRIO', 'REPORT', 'INFORME'], ['Exibição de Conteúdo', 'Content views', 'Visualización de contenido'],
  ['PERÍODO', 'DATE RANGE', 'PERÍODO'], ['FILTRAR POR', 'FILTER BY', 'FILTRAR POR'],
  ['Hoje', 'Today', 'Hoy'], ['7 dias', '7 days', '7 días'], ['30 dias', '30 days', '30 días'], ['90 dias', '90 days', '90 días'],
  ['Este mês', 'This month', 'Este mes'], ['Mês passado', 'Last month', 'Mes pasado'],
  ['Canal', 'Channel', 'Canal'], ['Limpar filtros ↻', 'Clear filters ↻', 'Borrar filtros ↻'],
  ['exibições no período', 'views during this period', 'visualizaciones en el período'],
  ['conteúdos exibidos', 'content items displayed', 'contenidos mostrados'], ['média por dia com exibição', 'daily average with playback', 'promedio diario de reproducciones'],
  ['dia de pico', 'peak day', 'día de mayor actividad'], ['Exibições por dia', 'Views per day', 'Reproducciones por día'],
  ['BARRAS + MÉDIA MÓVEL DE 7 DIAS', 'BARS + 7-DAY MOVING AVERAGE', 'BARRAS + PROMEDIO MÓVIL DE 7 DÍAS'],
  ['Por etiqueta', 'By tag', 'Por etiqueta'], ['10 MAIORES', 'TOP 10', '10 PRINCIPALES'],
  ['Nenhuma etiqueta registrada no período.', 'No tags recorded during this period.', 'No hay etiquetas registradas en este período.'],
  ['Ranking de conteúdos', 'Content ranking', 'Clasificación de contenido'], ['MAIS EXIBIDOS PRIMEIRO', 'MOST PLAYED FIRST', 'MÁS REPRODUCIDOS PRIMERO'],
  ['Exibições', 'Views', 'Visualizaciones'], ['Tipo', 'Type', 'Tipo'], ['Players', 'Players', 'Reproductores'],
  ['RELATÓRIO DE EXIBIÇÃO DE CONTEÚDO', 'CONTENT VIEWS REPORT', 'INFORME DE VISUALIZACIONES DE CONTENIDO'],
  ['Nenhuma exibição no período e filtros escolhidos.', 'No views match the selected period and filters.', 'No hay visualizaciones para el período y los filtros seleccionados.'],
  ['Nenhuma exibição registrada no período.', 'No views recorded during this period.', 'No hay visualizaciones registradas durante este período.'],
  ['Esqueci minha senha', 'Forgot password?', '¿Olvidaste tu contraseña?'],
  ['Recuperar senha', 'Reset your password', 'Recuperar contraseña'],
  ['Informe o e-mail da sua conta. Se estiver cadastrado, enviaremos um link para redefinir sua senha.', 'Enter your account email. If it is registered, we will send you a password reset link.', 'Escribe el correo de tu cuenta. Si está registrado, te enviaremos un enlace para restablecer la contraseña.'],
  ['Redefina sua senha', 'Reset your password', 'Restablece tu contraseña'],
  ['Escolha uma nova senha para acessar sua conta.', 'Choose a new password to access your account.', 'Elige una nueva contraseña para acceder a tu cuenta.'],
  ['Nova senha', 'New password', 'Nueva contraseña'], ['Confirmar nova senha', 'Confirm new password', 'Confirmar nueva contraseña'],
  ['Enviar link de recuperação', 'Send reset link', 'Enviar enlace de recuperación'], ['Salvar nova senha', 'Save new password', 'Guardar nueva contraseña'],
  ['Se o e-mail estiver cadastrado, enviaremos um link de recuperação.', 'If the email is registered, we will send a password reset link.', 'Si el correo está registrado, te enviaremos un enlace para restablecer la contraseña.'],
  ['Senha redefinida. Entre na plataforma com sua nova senha.', 'Password reset. Sign in with your new password.', 'Contraseña restablecida. Inicia sesión con tu nueva contraseña.'],
  ['Este link de recuperação expirou ou já foi usado. Solicite um novo link.', 'This password reset link has expired or was already used. Request a new link.', 'Este enlace para restablecer la contraseña caducó o ya se usó. Solicita uno nuevo.'],
  ['Não foi possível validar este link. Solicite um novo link de recuperação.', 'We could not verify this link. Request a new password reset link.', 'No se pudo verificar este enlace. Solicita uno nuevo para restablecer la contraseña.'],
  ['Logos', 'Logos', 'Logotipos'], ['Tela de login', 'Login screen', 'Pantalla de acceso'],
  ['Não foi possível trocar de empresa.', 'Could not switch companies.', 'No se pudo cambiar de empresa.'],
  ['Cores do sistema', 'System colors', 'Colores del sistema'],
  ['Escolha uma paleta pronta, personalize as quatro cores do painel e ajuste o tamanho da fonte.', 'Choose a preset palette, customize the four dashboard colors, and adjust the font size.', 'Elige una paleta predefinida, personaliza los cuatro colores del panel y ajusta el tamaño de fuente.'],
  ['Botões, fundo, menu e tamanho da fonte. A tela de login não muda.', 'Buttons, background, sidebar, and font size. The login screen stays unchanged.', 'Botones, fondo, menú y tamaño de fuente. La pantalla de acceso no cambia.'],
  ['Tamanho da fonte', 'Font size', 'Tamaño de fuente'],
  ['Pequena', 'Small', 'Pequeña'], ['Padrão', 'Default', 'Predeterminada'],
  ['Grande', 'Large', 'Grande'], ['Muito grande', 'Extra large', 'Muy grande'],
  ['Descartar alterações', 'Discard changes', 'Descartar cambios'],
  ['Restaurar padrão', 'Reset to default', 'Restaurar predeterminado'],
  ['Salvar cores', 'Save colors', 'Guardar colores'],
  ['Alterações não salvas. A tela já mostra como vai ficar.', 'Unsaved changes. The interface already previews how it will look.', 'Cambios sin guardar. La interfaz ya muestra cómo quedará.'],
  ['Sem alterações não salvas.', 'No unsaved changes.', 'Sin cambios sin guardar.'],
  ['Cores internas salvas.', 'System colors saved.', 'Colores internos guardados.'],
  ['Principal', 'Primary', 'Principal'], ['Apoio', 'Secondary', 'Secundario'],
  ['Fundo', 'Background', 'Fondo'], ['Menu', 'Sidebar', 'Menú'],
  ['Tema claro', 'Light theme', 'Tema claro'], ['Tema escuro', 'Dark theme', 'Tema oscuro'],
  ['Grupos de telas', 'Screen groups', 'Grupos de pantallas'],
  ['Publique uma playlist em várias TVs de uma vez.', 'Publish a playlist to multiple TVs at once.', 'Publica una playlist en varias pantallas a la vez.'],
  ['Novo grupo', 'New group', 'Nuevo grupo'], ['Nenhum grupo ainda.', 'No groups yet.', 'Aún no hay grupos.'],
  ['Excluir grupo', 'Delete group', 'Eliminar grupo'], ['Grupo excluído.', 'Group deleted.', 'Grupo eliminado.'],
  ['Sem playlist do grupo', 'No group playlist', 'Sin playlist de grupo'],
  ['Descrição (opcional)', 'Description (optional)', 'Descripción (opcional)'],
  ['Modo de reprodução', 'Playback mode', 'Modo de reproducción'],
  ['Sequencial (Loop)', 'Sequential (Loop)', 'Secuencial (Bucle)'], ['Aleatório', 'Shuffle', 'Aleatorio'],
  ['Formato inicial da tela', 'Initial screen layout', 'Formato inicial de pantalla'],
  ['Você pode trocar ou personalizar depois no editor.', 'You can change or customize it later in the editor.', 'Puedes cambiarlo o personalizarlo luego en el editor.'],
  ['Tela inteira', 'Fullscreen', 'Pantalla completa'], ['Tela + rodapé', 'Screen + footer', 'Pantalla + pie'],
  ['Duas áreas', 'Split screen', 'Dos áreas'],
  ['Principal + lateral + rodapé', 'Main + sidebar + footer', 'Principal + lateral + pie'],
  ['Vertical + rodapé', 'Portrait + footer', 'Vertical + pie'],
  ['Já ativar rodapé interativo', 'Enable interactive footer right away', 'Activar el pie interactivo ahora mismo'],
  ['Inicia com hora certa e cotações na faixa inferior (ajustável depois).', 'Starts with clock and currency rates in the bottom bar (adjustable later).', 'Comienza con reloj y cotizaciones en la franja inferior (ajustable después).'],
  ['Como exibir nesta área', 'Area scaling mode', 'Ajuste en esta área'],
  ['Preencher a área (corta as bordas)', 'Fill area (crop edges)', 'Llenar el área (recorta bordes)'],
  ['Mostrar inteiro (pode sobrar faixa)', 'Fit entire content (may leave bars)', 'Mostrar completo (puede dejar franjas)'],
  ['Esticar para caber (pode distorcer)', 'Stretch to fit (may distort)', 'Estirar para ajustar (puede distorsionar)'],
  ['Exibição da área salva.', 'Area fit mode saved.', 'Ajuste del área guardado.'],
  ['Modelo e áreas', 'Layout & areas', 'Diseño y áreas'],
  ['Rodapé interativo', 'Interactive footer', 'Pie interactivo'],
  ['Ativo', 'Enabled', 'Activo'], ['Desligado', 'Off', 'Desactivado'],
  ['Modelos de diagramação', 'Layout presets', 'Plantillas de diseño'], ['Com rodapé', 'With footer', 'Con pie'],
  ['Ajustar medidas deste modelo', 'Customize layout dimensions', 'Ajustar medidas de esta plantilla'],
  ['Monte sua diagramação', 'Build your layout', 'Crea tu propio diseño'],
  ['Adicionar região', 'Add area', 'Añadir área'], ['Adicionar bloco', 'Add block', 'Añadir bloque'], ['Remover região', 'Remove area', 'Eliminar área'],
  ['Bloco adicionado à playlist.', 'Block added to playlist.', 'Bloque añadido a la playlist.'],
  ['Aplicar à playlist', 'Apply to playlist', 'Aplicar a la playlist'],
  ['Ativar rodapé', 'Enable footer', 'Activar pie'], ['Prévia na TV', 'TV Preview', 'Vista previa en TV'],
  ['Arraste ou use as setas para reordenar', 'Drag or use arrows to reorder', 'Arrastra o usa las flechas para reordenar'],
  ['Modelo pronto', 'Preset template', 'Plantilla predefinida'],
  ['Empresa completa', 'Full company bar', 'Empresa completa'], ['Marca e hora', 'Brand & clock', 'Marca y hora'],
  ['Previsão e hora', 'Weather & clock', 'Clima y hora'], ['Cotações e hora', 'Quotes & clock', 'Cotizaciones y hora'],
  ['Montar meu rodapé', 'Custom footer', 'Personalizar pie'], ['Altura na tela', 'Screen height', 'Altura en pantalla'],
  ['Compacto (14%)', 'Compact (14%)', 'Compacto (14 %)'], ['Padrão (18%)', 'Default (18%)', 'Predeterminado (18 %)'],
  ['Destaque (22%)', 'Featured (22%)', 'Destacado (22 %)'],
  ['Identidade visual do rodapé', 'Footer visual identity', 'Identidad visual del pie'],
  ['TecPlay Azul', 'TecPlay Blue', 'TecPlay Azul'], ['Corporativo', 'Corporate', 'Corporativo'],
  ['Claro', 'Light', 'Claro'], ['Grafite', 'Graphite', 'Grafito'],
  ['Oceano', 'Ocean', 'Océano'], ['Âmbar', 'Amber', 'Ámbar'],
  ['Terracota', 'Terracotta', 'Terracota'], ['Ameixa', 'Plum', 'Ciruela'],
  ['Neblina', 'Mist', 'Neblina'], ['Cobre', 'Copper', 'Cobre'],
  ['Texto', 'Text', 'Texto'], ['Destaque', 'Accent', 'Destacado'],
  ['Logo da empresa', 'Company logo', 'Logo de la empresa'], ['Sem logo', 'No logo', 'Sin logo'],
  ['Previsão cadastrada', 'Registered weather', 'Pronóstico registrado'],
  ['Selecione uma previsão', 'Select a weather forecast', 'Selecciona un pronóstico'],
  ['Fuso horário', 'Timezone', 'Zona horaria'], ['Cotações monetárias', 'Currency rates', 'Cotizaciones de divisas'],
  ['Personalização do rodapé', 'Footer customization', 'Personalización del pie'],
  ['Encaixar sem sobrepor', 'Auto-fit without overlap', 'Ajustar sin superposición'],
  ['Arraste os blocos ou puxe qualquer borda/canto para redimensionar.', 'Drag blocks or pull any edge/corner to resize.', 'Arrastra los bloques o tira de cualquier borde/esquina para redimensionar.'],
  ['Sobreposição detectada entre regiões', 'Overlap detected between areas', 'Se detectó superposición entre áreas'],
  ['Barra TV completa', 'Full TV ticker bar', 'Barra TV completa'],
  ['Verde TV', 'Broadcast green', 'Verde TV'],
  ['Fino (12%)', 'Slim (12%)', 'Fino (12 %)'],
  ['Enviar logo', 'Upload logo', 'Subir logo'],
  ['Logo enviada e selecionada no rodapé.', 'Logo uploaded and selected for the footer.', 'Logo subido y seleccionado para el pie.'],
].forEach(([portuguese, english, spanish]) => localizedText(portuguese, english, spanish));
// Textos novos ou renomeados nesta versão (em relação à main): português, inglês e espanhol.
[
  ['A TV exibirá um código para vincular a tela à empresa.', 'The TV will show a code to link the screen to the company.', 'La TV mostrará un código para vincular la pantalla a la empresa.'],
  ['A logo é salva assim que enviada. A imagem de fundo é salva em "Salvar personalização".', 'The logo is saved as soon as it is uploaded. The background image is saved with "Save customization".', 'El logo se guarda en cuanto se sube. La imagen de fondo se guarda con "Guardar personalización".'],
  ['APK padrão TecPlay pronto para instalar.', 'Default TecPlay APK ready to install.', 'APK predeterminado de TecPlay listo para instalar.'],
  ['APK padrão pronto', 'Default APK ready', 'APK predeterminado listo'],
  ['Abra o TecPlay na TV. O aplicativo mostrará um código de 6 números.', 'Open TecPlay on the TV. The app will show a 6-digit code.', 'Abre TecPlay en la TV. La aplicación mostrará un código de 6 números.'],
  ['Abra o player que será usado nesta tela e informe o código de ativação exibido nele. A tela e a licença atuais serão mantidas.', 'Open the player that will be used on this screen and enter the activation code it shows. The current screen and license are kept.', 'Abre el reproductor que se usará en esta pantalla e ingresa el código de activación que muestra. Se mantienen la pantalla y la licencia actuales.'],
  ['Adicione uma tela para colocá-la no grupo.', 'Add a screen to put it in the group.', 'Agrega una pantalla para incluirla en el grupo.'],
  ['Administrador: gerencia usuários, telas e a empresa. Editor: cuida de mídias e playlists.', 'Administrator: manages users, screens and the company. Editor: handles media and playlists.', 'Administrador: gestiona usuarios, pantallas y la empresa. Editor: gestiona medios y playlists.'],
  ['Altura da faixa do rodapé', 'Footer bar height', 'Altura de la franja del pie'],
  ['Após enviar sua logo, o TecPlay gera automaticamente o ícone, o banner para Android TV e a tela de abertura. Você não precisa fazer três uploads extras.', 'After you upload your logo, TecPlay automatically creates the icon, the Android TV banner and the splash screen. No need for three extra uploads.', 'Después de subir tu logo, TecPlay genera automáticamente el icono, el banner para Android TV y la pantalla de inicio. No necesitas tres subidas adicionales.'],
  ['Arraste ou use as setas para reorganizar', 'Drag or use the arrows to reorder', 'Arrastra o usa las flechas para reordenar'],
  ['Arraste uma região no palco ou use as setas do teclado após clicar nela (Shift para grade de 5%, Alt para movimento livre).', 'Drag an area on the stage or use the arrow keys after clicking it (Shift for a 5% grid, Alt for free movement).', 'Arrastra un área en el escenario o usa las flechas del teclado después de hacer clic (Shift para cuadrícula de 5 %, Alt para movimiento libre).'],
  ['As telas conectadas ao TecPlay aparecerão aqui quando forem ativadas.', 'Screens connected to TecPlay will appear here once activated.', 'Las pantallas conectadas a TecPlay aparecerán aquí cuando se activen.'],
  ['As telas continuam exibindo o que está passando agora.', 'Screens keep showing what is playing now.', 'Las pantallas siguen mostrando lo que se reproduce ahora.'],
  ['Até o dia', 'Until', 'Hasta el día'],
  ['Do dia', 'From', 'Desde el día'],
  ['Botões, fundo e menu do painel. A identidade visual do login não muda.', 'Panel buttons, background and menu. The login identity does not change.', 'Botones, fondo y menú del panel. La identidad del inicio de sesión no cambia.'],
  ['Como a logo aparece na tela de entrada', 'How the logo appears on the sign-in screen', 'Cómo aparece el logo en la pantalla de acceso'],
  ['Como a logo aparece no menu do painel', 'How the logo appears in the panel menu', 'Cómo aparece el logo en el menú del panel'],
  ['Consulte os domínios da empresa e configure o endereço da empresa ativa.', 'Review the company domains and set up the active company address.', 'Consulta los dominios de la empresa y configura la dirección de la empresa activa.'],
  ['Controle o acesso disponível para esta empresa.', 'Control the access available to this company.', 'Controla el acceso disponible para esta empresa.'],
  ['Crie sua senha', 'Create your password', 'Crea tu contraseña'],
  ['Crie um grupo para trocar o conteúdo de várias telas em um clique.', 'Create a group to change the content of several screens in one click.', 'Crea un grupo para cambiar el contenido de varias pantallas con un clic.'],
  ['Crie uma playlist antes de associar arquivos.', 'Create a playlist before linking files.', 'Crea una playlist antes de asociar archivos.'],
  ['Código do novo aparelho', 'New device code', 'Código del nuevo dispositivo'],
  ['Códigos temporários de ativação', 'Temporary activation codes', 'Códigos temporales de activación'],
  ['Dados separados por empresa e sem importação do Tech Hits.', 'Data kept per company, with no import from Tech Hits.', 'Datos separados por empresa y sin importación de Tech Hits.'],
  ['Deixe em branco para exibir sempre. A TV usa o relógio dela.', 'Leave blank to always show. The TV uses its own clock.', 'Déjalo en blanco para mostrar siempre. La TV usa su propio reloj.'],
  ['Desativar tela', 'Deactivate screen', 'Desactivar pantalla'],
  ['Reativar tela', 'Reactivate screen', 'Reactivar pantalla'],
  ['Domínios da empresa', 'Company domains', 'Dominios de la empresa'],
  ['Duração de imagens (segundos)', 'Image duration (seconds)', 'Duración de imágenes (segundos)'],
  ['Duração natural do vídeo. Clique para definir limite em segundos.', 'Natural video length. Click to set a limit in seconds.', 'Duración natural del video. Haz clic para definir un límite en segundos.'],
  ['E-mail de suporte', 'Support email', 'Correo de soporte'],
  ['Em branco, você recebe um link para a pessoa criar a própria senha.', 'If left blank, you get a link for the person to create their own password.', 'En blanco, recibes un enlace para que la persona cree su propia contraseña.'],
  ['Empresas vinculadas do seu escopo TecPlay', 'Linked companies in your TecPlay scope', 'Empresas vinculadas de tu alcance TecPlay'],
  ['Adicionar novas licenças', 'Issue new licenses', 'Añadir nuevas licencias'],
  ['Transferir do saldo principal', 'Transfer from main balance', 'Transferir del saldo principal'],
  ['Licenças da subempresa', 'Subsidiary licenses', 'Licencias de la subempresa'],
  ['Novas licenças aumentam o total contratado da conta.', 'New licenses increase the account total.', 'Las nuevas licencias aumentan el total contratado de la cuenta.'],
  ['Transferências usam o saldo da empresa principal.', 'Transfers use the main company balance.', 'Las transferencias usan el saldo de la empresa principal.'],
  ['Operação registrada.', 'Operation recorded.', 'Operación registrada.'],
  ['Total da conta', 'Account total', 'Total de la cuenta'],
  ['Saldo da empresa principal', 'Main company balance', 'Saldo de la empresa principal'],
  ['Disponíveis para distribuir', 'Available to distribute', 'Disponibles para distribuir'],
  ['Distribuição de licenças', 'License distribution', 'Distribución de licencias'],
  ['Atribuir', 'Assign', 'Asignar'],
  ['Devolver', 'Return', 'Devolver'],
  ['Histórico de transferências', 'Transfer history', 'Historial de transferencias'],
  ['Transferência registrada.', 'Transfer recorded.', 'Transferencia registrada.'],
  ['Esta operação desativará telas vinculadas. Deseja continuar?', 'This will deactivate linked screens. Continue?', 'Esta operación desactivará pantallas vinculadas. ¿Continuar?'],
  ['Nenhuma subempresa cadastrada.', 'No subsidiaries registered.', 'No hay subempresas registradas.'],
  ['Quantidade de licenças', 'License quantity', 'Cantidad de licencias'],
  ['Total existente', 'Current total', 'Total existente'],
  ['Diminuir licenças', 'Decrease licenses', 'Reducir licencias'],
  ['Adicionar licenças', 'Add licenses', 'Añadir licencias'],
  ['Nenhuma alteração pendente.', 'No pending changes.', 'No hay cambios pendientes.'],
  ['Alteração pendente', 'Pending change', 'Cambio pendiente'],
  ['Validade das novas licenças', 'Validity of new licenses', 'Validez de las nuevas licencias'],
  ['Data inicial (opcional)', 'Start date (optional)', 'Fecha inicial (opcional)'],
  ['Validade final (opcional)', 'Expiration (optional)', 'Vencimiento (opcional)'],
  ['Validade final', 'Expiration', 'Vencimiento'],
  ['As datas são aplicadas às licenças adicionadas. Sem data final, não há prazo definido.', 'Dates apply to added licenses. Without an end date, there is no expiration.', 'Las fechas se aplican a las licencias añadidas. Sin fecha final, no hay vencimiento.'],
  ['Histórico de alterações', 'Change history', 'Historial de cambios'],
  ['Não foi possível carregar o histórico.', 'Could not load history.', 'No se pudo cargar el historial.'],
  ['Sem registros.', 'No records.', 'Sin registros.'],
  ['Anterior', 'Previous', 'Anterior'],
  ['Próxima', 'Next', 'Siguiente'],
  ['Encerrar o período de teste (as licenças de teste passam a definitivas)', 'End the trial period (trial licenses become permanent)', 'Finalizar el período de prueba (las licencias de prueba pasan a definitivas)'],
  ['Envie este link à pessoa. Vale por 48 horas e só funciona uma vez.', 'Send this link to the person. It is valid for 48 hours and works only once.', 'Envía este enlace a la persona. Vale por 48 horas y funciona una sola vez.'],
  ['Envie sua logo e o TecPlay prepara automaticamente a identidade do aplicativo.', 'Upload your logo and TecPlay automatically prepares the app identity.', 'Sube tu logo y TecPlay prepara automáticamente la identidad de la aplicación.'],
  ['Envie uma logo e o TecPlay cuida do resto. O sistema gera automaticamente o ícone, o banner para Android TV e a tela de abertura.', 'Upload a logo and TecPlay takes care of the rest. The system automatically creates the icon, the Android TV banner and the splash screen.', 'Sube un logo y TecPlay se encarga del resto. El sistema genera automáticamente el icono, el banner para Android TV y la pantalla de inicio.'],
  ['Equipamento, prévia de conteúdo e conectividade das telas', 'Equipment, content preview and screen connectivity', 'Equipo, vista previa del contenido y conectividad de las pantallas'],
  ['Escolha da Biblioteca ou envie um arquivo PNG/JPG/WEBP.', 'Pick from the Library or upload a PNG/JPG/WEBP file.', 'Elige de la Biblioteca o sube un archivo PNG/JPG/WEBP.'],
  ['Escolha uma base ou ajuste livremente as áreas logo abaixo.', 'Choose a base or freely adjust the areas below.', 'Elige una base o ajusta libremente las áreas de abajo.'],
  ['Espaço usado pela mídia da empresa', 'Space used by company media', 'Espacio usado por los medios de la empresa'],
  ['Esta empresa herda a identidade de outra. Para editar, use a configuração própria.', 'This company inherits another company’s identity. To edit, use its own settings.', 'Esta empresa hereda la identidad de otra. Para editar, usa la configuración propia.'],
  ['Esta área começa vazia no TecPlay. Adicione uma referência para começar.', 'This area starts empty in TecPlay. Add a reference to get started.', 'Esta área empieza vacía en TecPlay. Agrega una referencia para comenzar.'],
  ['Esta área está disponível para administradores de empresas.', 'This area is available to company administrators.', 'Esta área está disponible para administradores de empresas.'],
  ['Este cadastro pertence somente ao TecPlay e começa sem contas, referências ou arquivos importados.', 'This record belongs only to TecPlay and starts with no accounts, references or imported files.', 'Este registro pertenece solo a TecPlay y empieza sin cuentas, referencias ni archivos importados.'],
  ['Estrutura reaproveitada do Tech Hits · dados locais do TecPlay', 'Structure reused from Tech Hits · local TecPlay data', 'Estructura reutilizada de Tech Hits · datos locales de TecPlay'],
  ['Ex.: Campanhas e avisos da unidade centro', 'E.g. Downtown branch campaigns and notices', 'Ej.: Campañas y avisos de la sucursal centro'],
  ['Ex.: Recepção — Tela principal', 'E.g. Reception — Main screen', 'Ej.: Recepción — Pantalla principal'],
  ['Excluir esta pasta pública do TecPlay? O vínculo com o servidor do Tec Redes será removido.', 'Delete this public folder from TecPlay? The link to the Tec Redes server will be removed.', '¿Eliminar esta carpeta pública de TecPlay? Se eliminará el vínculo con el servidor de Tec Redes.'],
  ['Excluir este recurso do TecPlay?', 'Delete this resource from TecPlay?', '¿Eliminar este recurso de TecPlay?'],
  ['Exemplo visual. Nenhuma tela com localização cadastrada.', 'Visual example. No screen with a saved location.', 'Ejemplo visual. Ninguna pantalla con ubicación registrada.'],
  ['Exiba hora, previsão do tempo, logo e cotações na faixa inferior da tela.', 'Show time, weather, logo and exchange rates on the bottom bar of the screen.', 'Muestra hora, clima, logo y cotizaciones en la franja inferior de la pantalla.'],
  ['Filtrar modelos de diagramação', 'Filter layout templates', 'Filtrar modelos de diseño'],
  ['Filtre por empresa, categoria ou ação específica', 'Filter by company, category or specific action', 'Filtra por empresa, categoría o acción específica'],
  ['Fontes e metadados separados por empresa.', 'Sources and metadata kept per company.', 'Fuentes y metadatos separados por empresa.'],
  ['Histórico das ações desta empresa.', 'History of this company’s actions.', 'Historial de acciones de esta empresa.'],
  ['Nenhuma ação registrada para esta empresa.', 'No actions recorded for this company.', 'Ninguna acción registrada para esta empresa.'],
  ['Igual à faixa da TV. Arraste ou use as setas para reordenar', 'Same as the TV bar. Drag or use the arrows to reorder', 'Igual a la franja de la TV. Arrastra o usa las flechas para reordenar'],
  ['Informe o nome e o link do RSS.', 'Enter the RSS name and link.', 'Ingresa el nombre y el enlace del RSS.'],
  ['Informe um link público para preparar a mídia no ambiente do TecPlay.', 'Enter a public link to prepare the media in TecPlay.', 'Ingresa un enlace público para preparar el medio en TecPlay.'],
  ['Link de senha', 'Password link', 'Enlace de contraseña'],
  ['Link do RSS', 'RSS link', 'Enlace del RSS'],
  ['Link para criar a senha', 'Link to create the password', 'Enlace para crear la contraseña'],
  ['Logo e imagem de fundo', 'Logo and background image', 'Logo e imagen de fondo'],
  ['Logo, previsão do tempo, fuso horário e cotações', 'Logo, weather, time zone and exchange rates', 'Logo, clima, zona horaria y cotizaciones'],
  ['Lojas do Centro', 'Downtown stores', 'Tiendas del centro'],
  ['Manter o que cada tela já exibe', 'Keep what each screen already shows', 'Mantener lo que cada pantalla ya muestra'],
  ['Mapa para selecionar a localização da tela', 'Map to choose the screen location', 'Mapa para elegir la ubicación de la pantalla'],
  ['Modelo pronto, altura na tela e elementos', 'Template, height on screen and elements', 'Modelo, altura en pantalla y elementos'],
  ['Na TV, digite este endereço no navegador ou no app de downloads:', 'On the TV, type this address in the browser or downloader app:', 'En la TV, escribe esta dirección en el navegador o en la app de descargas:'],
  ['Nenhum arquivo retornado.', 'No files returned.', 'Ningún archivo devuelto.'],
  ['Nenhuma tela ativa', 'No active screens', 'Ninguna pantalla activa'],
  ['Nome do grupo', 'Group name', 'Nombre del grupo'],
  ['Não foi possível identificar a empresa da notícia.', 'Could not identify the news company.', 'No fue posible identificar la empresa de la noticia.'],
  ['O TecPlay adapta sua identidade para cada formato necessário.', 'TecPlay adapts your identity to each required format.', 'TecPlay adapta tu identidad a cada formato necesario.'],
  ['O app TecPlay roda nas suas telas e exibe os conteúdos dos seus canais.', 'The TecPlay app runs on your screens and shows your channels’ content.', 'La app TecPlay se ejecuta en tus pantallas y muestra el contenido de tus canales.'],
  ['O botão "Entrar" quase não aparece sobre o cartão. Mude a cor de destaque ou a do cartão.', 'The "Sign in" button is barely visible on the card. Change the accent or card color.', 'El botón "Entrar" casi no se ve sobre la tarjeta. Cambia el color de acento o el de la tarjeta.'],
  ['Opções avançadas', 'Advanced options', 'Opciones avanzadas'],
  ['Organizar regiões lado a lado sem sobreposição', 'Arrange areas side by side without overlap', 'Organizar áreas lado a lado sin superposición'],
  ['Paletas rápidas e verificação de leitura', 'Quick palettes and readability check', 'Paletas rápidas y verificación de lectura'],
  ['Personalize as regiões diretamente no palco e ajuste o rodapé interativo na mesma tela.', 'Customize the areas directly on the stage and adjust the interactive footer on the same screen.', 'Personaliza las áreas directamente en el escenario y ajusta el pie interactivo en la misma pantalla.'],
  ['Peça ao administrador para cadastrar novas fontes.', 'Ask the administrator to add new sources.', 'Pide al administrador que registre nuevas fuentes.'],
  ['Playlist da tela', 'Screen playlist', 'Playlist de la pantalla'],
  ['Playlist do grupo', 'Group playlist', 'Playlist del grupo'],
  ['Playlist para telas selecionadas', 'Playlist for selected screens', 'Playlist para pantallas seleccionadas'],
  ['Preenchidas automaticamente. Só altere se souber o que está fazendo.', 'Filled in automatically. Only change if you know what you are doing.', 'Completadas automáticamente. Cámbialas solo si sabes lo que haces.'],
  ['Recurso adicionado ao TecPlay.', 'Resource added to TecPlay.', 'Recurso agregado a TecPlay.'],
  ['Reproduzindo prévia', 'Playing preview', 'Reproduciendo vista previa'],
  ['SUA LOGO', 'YOUR LOGO', 'TU LOGO'],
  ['Salvar senha', 'Save password', 'Guardar contraseña'],
  ['Selecione a empresa que você deseja administrar nesta empresa.', 'Select the company you want to manage.', 'Selecciona la empresa que deseas administrar.'],
  ['Selecione uma empresa para associar arquivos em lote.', 'Select a company to link files in bulk.', 'Selecciona una empresa para asociar archivos en lote.'],
  ['Selecione uma empresa para excluir os arquivos.', 'Select a company to delete the files.', 'Selecciona una empresa para eliminar los archivos.'],
  ['Sem imagem', 'No image', 'Sin imagen'],
  ['Senha criada. Entre com seu e-mail e a nova senha.', 'Password created. Sign in with your email and the new password.', 'Contraseña creada. Entra con tu correo y la nueva contraseña.'],
  ['Sobreposição detectada entre regiões ·', 'Overlap detected between areas ·', 'Superposición detectada entre áreas ·'],
  ['Stories exigem uma conta autorizada. O cadastro permanece local ao TecPlay.', 'Stories require an authorized account. The record stays local to TecPlay.', 'Las historias requieren una cuenta autorizada. El registro queda local en TecPlay.'],
  ['Telas: visualizar', 'Screens: view', 'Pantallas: ver'],
  ['Título da entrada', 'Sign-in title', 'Título de acceso'],
  ['Usada na tela de acesso personalizada e nas prévias da marca. A interface do TecPlay mantém sua paleta própria.', 'Used on the custom sign-in screen and brand previews. The TecPlay interface keeps its own palette.', 'Se usa en la pantalla de acceso personalizada y en las vistas previas de la marca. La interfaz de TecPlay mantiene su propia paleta.'],
  ['Usar duração natural', 'Use natural length', 'Usar duración natural'],
  ['Usar o padrão', 'Use default', 'Usar el predeterminado'],
  ['Use pastas públicas para alimentar o TecPlay.', 'Use public folders to feed TecPlay.', 'Usa carpetas públicas para alimentar TecPlay.'],
  ['Ícone da aba do navegador', 'Browser tab icon', 'Icono de la pestaña del navegador'],
  ['Tamanho dos textos', 'Text size', 'Tamaño de los textos'],
  ['Tamanho da logo', 'Logo size', 'Tamaño del logo'],
  ['Pequeno', 'Small', 'Pequeño'],
  ['Médio', 'Medium', 'Mediano'],
  ['Muito grande', 'Extra large', 'Muy grande'],
  ['Blocos', 'Blocks', 'Bloques'],
  ['Bloco', 'Block', 'Bloque'],
  ['Rodapé', 'Footer', 'Pie de página'],
  ['Esvaziar playlist', 'Empty playlist', 'Vaciar playlist'],
  ['Claro Corporativo', 'Corporate Light', 'Claro Corporativo'],
  ['Âmbar Varejo', 'Retail Amber', 'Ámbar Minorista'],
  ['Safira', 'Sapphire', 'Zafiro'], ['Jade', 'Jade', 'Jade'],
  ['Ardósia', 'Slate', 'Pizarra'],
  ['Tamanho da letra', 'Font size', 'Tamaño de letra'],
  ['Descartar', 'Discard', 'Descartar'],
  ['Marcadores de demonstração', 'Demo markers', 'Marcadores de demostración'],
  ['Criar uma nova programação agora', 'Create a new schedule now', 'Crear una nueva programación ahora'],
  ['Subir imagens e vídeos para a biblioteca', 'Upload images and videos to the library', 'Subir imágenes y videos a la biblioteca'],
  ['Abrir menu do perfil', 'Open profile menu', 'Abrir menú del perfil'],
  ['Nenhum conteúdo', 'No content', 'Ningún contenido'],
  ['Excluir playlist', 'Delete playlist', 'Eliminar playlist'],
  ['Imagens, vídeos e conteúdos especiais da empresa.', 'Images, videos and special content of the company.', 'Imágenes, videos y contenidos especiales de la empresa.'],
  ['Prévia indisponível', 'Preview unavailable', 'Vista previa no disponible'],
  ['Fontes da biblioteca de mídias', 'Media library sources', 'Fuentes de la biblioteca de medios'],
  ['Conteúdos prontos', 'Ready-made content', 'Contenidos listos'],
  ['Integrações', 'Integrations', 'Integraciones'],
  ['Arquivos', 'Files', 'Archivos'],
  ['Arraste para uma pasta ou playlist', 'Drag to a folder or playlist', 'Arrastra a una carpeta o playlist'],
  ['Selecionar arquivo', 'Select file', 'Seleccionar archivo'],
  ['Agendar arquivo', 'Schedule file', 'Programar archivo'],
  ['Associar a uma playlist', 'Link to a playlist', 'Asociar a una playlist'],
  ['Duplicar arquivo', 'Duplicate file', 'Duplicar archivo'],
  ['Excluir arquivo da biblioteca', 'Delete file from library', 'Eliminar archivo de la biblioteca'],
  ['Imagem exibida dentro do Studio desta empresa.', 'Image shown inside this company’s Studio.', 'Imagen que se muestra dentro del Studio de esta empresa.'],
  ['Vincular usuário existente', 'Link existing user', 'Vincular usuario existente'],
  ['Excluir usuário desta empresa', 'Remove user from this company', 'Quitar usuario de esta empresa'],
  ['Versão do aplicativo', 'App version', 'Versión de la aplicación'],
  ['Cores da identidade', 'Identity colors', 'Colores de la identidad'],
  ['Atualize a prévia localmente e salve as duas cores juntas.', 'Update the preview locally and save both colors together.', 'Actualiza la vista previa localmente y guarda los dos colores juntos.'],
  ['Usada nos elementos de destaque e no indicador de carregamento.', 'Used for highlights and the loading indicator.', 'Se usa en los elementos destacados y en el indicador de carga.'],
  ['Usada na tela de abertura e na composição automática da identidade.', 'Used on the splash screen and in the automatic identity layout.', 'Se usa en la pantalla de inicio y en la composición automática de la identidad.'],
  ['PNG, JPG ou WEBP · a logo original é sempre preservada.', 'PNG, JPG or WEBP · the original logo is always kept.', 'PNG, JPG o WEBP · el logo original siempre se conserva.'],
  ['Ícone do aplicativo', 'App icon', 'Icono de la aplicación'],
  ['Tela de abertura', 'Splash screen', 'Pantalla de inicio'],
  ['Versão', 'Version', 'Versión'],
  ['HEX da cor principal', 'Primary color HEX', 'HEX del color principal'],
  ['Indicador de carregamento', 'Loading indicator', 'Indicador de carga'],
  ['Telas vinculadas', 'Linked screens', 'Pantallas vinculadas'],
  ['Cadastro de domínio em andamento', 'Domain setup in progress', 'Registro de dominio en curso'],
  ['Voltar ao domínio', 'Back to domain', 'Volver al dominio'],
  ['Logo da tela de login', 'Sign-in screen logo', 'Logo de la pantalla de acceso'],
  ['Imagem processada disponível; a original continua preservada.', 'Processed image available; the original is still kept.', 'Imagen procesada disponible; la original se conserva.'],
  ['Logo interna do sistema', 'Internal system logo', 'Logo interno del sistema'],
  ['Envie uma logo e escolha como ela será usada no aplicativo.', 'Upload a logo and choose how it will be used in the app.', 'Sube un logo y elige cómo se usará en la aplicación.'],
  ['Visualização compacta dos formatos usados no Android.', 'Compact view of the formats used on Android.', 'Vista compacta de los formatos usados en Android.'],
  ['Gerar versão do aplicativo', 'Build app version', 'Generar versión de la aplicación'],
  ['Salve as alterações antes de gerar uma nova versão.', 'Save your changes before building a new version.', 'Guarda los cambios antes de generar una nueva versión.'],
  ['Versões do aplicativo', 'App versions', 'Versiones de la aplicación'],
  ['Cada ação fica registrada no histórico.', 'Each action is recorded in the history.', 'Cada acción queda registrada en el historial.'],
  ['Separador', 'Separator', 'Separador'],
  ['Seta', 'Arrow', 'Flecha'],
  ['Barra diagonal', 'Diagonal bar', 'Barra diagonal'],
  ['Cor do separador', 'Separator color', 'Color del separador'],
  ['Mesma cor do destaque', 'Same as accent color', 'Mismo color de acento'],
  ['Idioma do rodapé na TV', 'Footer language on TV', 'Idioma del pie en la TV'],
  ['Conteúdos criados para esta empresa', 'Content created for this company', 'Contenidos creados para esta empresa'],
  ['Abrir página de acesso', 'Open sign-in page', 'Abrir página de acceso'],
  ['DNS pendente', 'DNS pending', 'DNS pendiente'],
].forEach(([portuguese, english, spanish]) => localizedText(portuguese, english, spanish));
Object.assign(LANGUAGE_TRANSLATIONS.en, {
  'Abrir pasta': 'Open folder', 'Arquivos e subpastas desta pasta': 'Files and subfolders in this folder', 'Pastas da biblioteca': 'Library folders', 'Pastas': 'Folders', 'pasta': 'folder', 'pastas': 'folders', 'arquivo': 'file', 'arquivos': 'files', 'Organizar em pasta': 'Move to folder', 'Associar à playlist ou pasta': 'Add to a playlist or folder',
  'Esta pasta está vazia. Arraste arquivos para cá.': 'This folder is empty. Drag files here.', 'Esta biblioteca ainda não tem arquivos fora das pastas.': 'This library has no files outside folders yet.', 'Associar conteúdo': 'Organize content', 'Adicionar em': 'Add to', 'Pasta da biblioteca': 'Library folder', 'Pasta de destino': 'Destination folder', 'Selecione a pasta': 'Select a folder', 'O arquivo será movido para a pasta selecionada.': 'The file will be moved to the selected folder.', 'Arquivo movido para a pasta': 'File moved to folder', 'Organizar': 'Organize', 'em uma pasta': 'into a folder', 'Os arquivos selecionados serão movidos para a pasta escolhida.': 'Selected files will be moved to the chosen folder.', 'Mover arquivos': 'Move files', 'Selecione arquivos de uma mesma empresa para colocá-los juntos em uma pasta.': 'Select files from the same organization to move them together into a folder.', 'Crie uma pasta antes de organizar arquivos.': 'Create a folder before organizing files.', 'movidos para a pasta': 'moved to the folder', 'falharam': 'failed', 'arquivos movidos para a pasta': 'files moved to the folder', 'A nova pasta será criada dentro de': 'The new folder will be created inside', 'Ex.: Campanhas de verão': 'E.g., Summer campaigns'
});
Object.assign(LANGUAGE_TRANSLATIONS.es, {
  'Abrir pasta': 'Abrir carpeta', 'Arquivos e subpastas desta pasta': 'Archivos y subcarpetas de esta carpeta', 'Pastas da biblioteca': 'Carpetas de la biblioteca', 'Pastas': 'Carpetas', 'pasta': 'carpeta', 'pastas': 'carpetas', 'arquivo': 'archivo', 'arquivos': 'archivos', 'Organizar em pasta': 'Mover a carpeta', 'Associar à playlist ou pasta': 'Añadir a una playlist o carpeta',
  'Esta pasta está vazia. Arraste arquivos para cá.': 'Esta carpeta está vacía. Arrastra archivos aquí.', 'Esta biblioteca ainda não tem arquivos fora das pastas.': 'Esta biblioteca aún no tiene archivos fuera de las carpetas.', 'Associar conteúdo': 'Organizar contenido', 'Adicionar em': 'Añadir a', 'Pasta da biblioteca': 'Carpeta de la biblioteca', 'Pasta de destino': 'Carpeta de destino', 'Selecione a pasta': 'Selecciona una carpeta', 'O arquivo será movido para a pasta selecionada.': 'El archivo se moverá a la carpeta seleccionada.', 'Arquivo movido para a pasta': 'Archivo movido a la carpeta', 'Organizar': 'Organizar', 'em uma pasta': 'en una carpeta', 'Os arquivos selecionados serão movidos para a pasta escolhida.': 'Los archivos seleccionados se moverán a la carpeta elegida.', 'Mover arquivos': 'Mover archivos', 'Selecione arquivos de uma mesma empresa para colocá-los juntos em uma pasta.': 'Selecciona archivos de la misma empresa para moverlos juntos a una carpeta.', 'Crie uma pasta antes de organizar arquivos.': 'Crea una carpeta antes de organizar archivos.', 'movidos para a pasta': 'movidos a la carpeta', 'falharam': 'fallaron', 'arquivos movidos para a pasta': 'archivos movidos a la carpeta', 'A nova pasta será criada dentro de': 'La nueva carpeta se creará dentro de', 'Ex.: Campanhas de verão': 'P. ej., Campañas de verano'
});

// Company picker labels, including accessibility text and header roles.
[
  ['Escolher empresa', 'Choose company', 'Elegir empresa'],
  ['Escolha uma empresa', 'Choose a company', 'Elige una empresa'],
  ['Selecione a empresa que você quer administrar nesta sessão.', 'Select the company you want to manage in this session.', 'Selecciona la empresa que deseas administrar en esta sesión.'],
  ['Selecione a empresa que você deseja administrar nesta empresa.', 'Select the company you want to manage.', 'Selecciona la empresa que deseas administrar.'],
  ['Cadastre uma empresa para organizar usuários e telas.', 'Register a company to organize users and screens.', 'Registra una empresa para organizar usuarios y pantallas.'],
  ['Nova empresa', 'New company', 'Nueva empresa'],
  ['Empresa principal', 'Primary company', 'Empresa principal'],
  ['Empresa vinculada', 'Linked company', 'Empresa vinculada'],
  ['Selecionar empresa', 'Select company', 'Seleccionar empresa'],
  ['Buscar empresa', 'Search companies', 'Buscar empresas'],
  ['Todas as empresas', 'All companies', 'Todas las empresas'],
  ['Filtrar empresas por status', 'Filter companies by status', 'Filtrar empresas por estado'],
  ['Atualizar empresas', 'Refresh companies', 'Actualizar empresas'],
  ['Ativa', 'Active', 'Activa'], ['Ativas', 'Active', 'Activas'],
  ['Suspensa', 'Suspended', 'Suspendida'], ['Suspensas', 'Suspended', 'Suspendidas'],
  ['Cancelada', 'Cancelled', 'Cancelada'], ['Canceladas', 'Cancelled', 'Canceladas'],
  ['Telas ativas', 'Active screens', 'Pantallas activas'],
  ['Telas inativas', 'Inactive screens', 'Pantallas inactivas'],
  ['ADMINISTRADOR DA EMPRESA', 'COMPANY ADMINISTRATOR', 'ADMINISTRADOR DE LA EMPRESA'],
  ['EDITOR', 'EDITOR', 'EDITOR'], ['Brasil', 'Brazil', 'Brasil'],
  ['Empresa', 'Company', 'Empresa'], ['Subempresa', 'Subcompany', 'Subempresa']
].forEach(([source, en, es]) => {
  LANGUAGE_TRANSLATIONS.en[source] = en;
  LANGUAGE_TRANSLATIONS.es[source] = es;
});

// Every module and control must register its Portuguese, English and Spanish labels.
[
  ['Diagramação', 'Layout', 'Diseño de pantalla'],
  ['Configurar diagramação', 'Configure layout', 'Configurar diseño'],
  ['Editar diagramação', 'Edit layout', 'Editar diseño'],
  ['Nova diagramação', 'New layout', 'Nuevo diseño'],
  ['Diagramação personalizada', 'Custom layout', 'Diseño personalizado'],
  ['Nenhuma diagramação criada', 'No layouts created', 'No hay diseños creados'],
  ['Modelos para dividir a tela em regiões e posicionar cada mídia.', 'Templates to divide the screen into areas and position each media item.', 'Plantillas para dividir la pantalla en áreas y colocar cada contenido.'],
  ['Escolha um modelo pronto e associe as mídias às regiões da playlist.', 'Choose a template and assign media to the playlist areas.', 'Elige una plantilla y asigna contenido a las áreas de la playlist.'],
  ['Layout de tela', 'Screen layout', 'Diseño de pantalla'],
  ['Nome em inglês', 'English name', 'Nombre en inglés'],
  ['Nome em espanhol', 'Spanish name', 'Nombre en español'],
  ['Opcional', 'Optional', 'Opcional'],
  ['Editar pasta', 'Edit folder', 'Editar carpeta'],
  ['Salvar pasta', 'Save folder', 'Guardar carpeta'],
  ['Excluir pasta', 'Delete folder', 'Eliminar carpeta'],
  ['Abrir pasta', 'Open folder', 'Abrir carpeta'],
  ['Arraste arquivos para uma pasta', 'Drag files to a folder', 'Arrastra archivos a una carpeta'],
  ['Criar pasta', 'Create folder', 'Crear carpeta'],
  ['Pasta atualizada.', 'Folder updated.', 'Carpeta actualizada.'],
  ['Pasta criada.', 'Folder created.', 'Carpeta creada.'],
  ['Uma única área em tela cheia.', 'A single fullscreen area.', 'Una sola área a pantalla completa.'],
  ['Conteúdo principal com faixa inferior.', 'Main content with a bottom strip.', 'Contenido principal con una franja inferior.'],
  ['Duas colunas lado a lado.', 'Two side-by-side columns.', 'Dos columnas una al lado de la otra.'],
  ['Destaque amplo, lateral e rodapé.', 'Large feature area, sidebar and footer.', 'Área destacada amplia, lateral y pie.'],
  ['Tela em pé (9:16) com rodapé.', 'Portrait screen (9:16) with footer.', 'Pantalla vertical (9:16) con pie.'],
  ['Tela inteira', 'Full screen', 'Pantalla completa'],
  ['Vertical completo', 'Full portrait', 'Vertical completo'],
  ['Vertical em duas partes', 'Portrait in two sections', 'Vertical en dos partes'],
  ['Vertical em três partes', 'Portrait in three sections', 'Vertical en tres partes'],
  ['Três áreas no topo + principal', 'Three top areas + main', 'Tres áreas superiores + principal'],
  ['Principal + duas áreas inferiores', 'Main + two bottom areas', 'Principal + dos áreas inferiores'],
  ['Cabeçalho + principal + rodapé vertical', 'Portrait header + main + footer', 'Encabezado + principal + pie vertical'],
  ['Área superior', 'Top area', 'Área superior'],
  ['Área central', 'Center area', 'Área central'],
  ['Área inferior', 'Bottom area', 'Área inferior'],
  ['Superior esquerda', 'Top left', 'Superior izquierda'],
  ['Superior central', 'Top center', 'Superior central'],
  ['Superior direita', 'Top right', 'Superior derecha'],
  ['Inferior esquerda', 'Bottom left', 'Inferior izquierda'],
  ['Inferior direita', 'Bottom right', 'Inferior derecha'],
  ['Cabeçalho', 'Header', 'Encabezado'],
  ['Área principal', 'Main area', 'Área principal'],
  ['Rodapé', 'Footer', 'Pie'],
  ['Tela + rodapé', 'Screen + footer', 'Pantalla + pie'],
  ['Duas áreas', 'Two areas', 'Dos áreas'],
  ['Principal + lateral + rodapé', 'Main + sidebar + footer', 'Principal + lateral + pie'],
  ['Vertical + rodapé', 'Portrait + footer', 'Vertical + pie'],
  ['Tela principal', 'Main screen', 'Pantalla principal'],
  ['Grupo em tela cheia', 'Fullscreen group', 'Grupo a pantalla completa'],
  ['Conteúdo separado por região da diagramação', 'Content by layout area', 'Contenido por área del diseño'],
  ['Blocos em tela cheia', 'Fullscreen blocks', 'Bloques a pantalla completa'],
  ['Arraste mídias da Biblioteca para esta região.', 'Drag media from the Library into this area.', 'Arrastra contenido de la biblioteca a esta área.'],
  ['Ordenar', 'Sort', 'Ordenar'],
  ['Ordenar arquivos', 'Sort files', 'Ordenar archivos'],
  ['Maior tamanho', 'Largest size', 'Mayor tamaño'],
  ['Menor tamanho', 'Smallest size', 'Menor tamaño'],
  ['Navegação e fontes de conteúdo da playlist', 'Playlist navigation and content sources', 'Navegación y fuentes de contenido de la playlist'],
  ['Ações de diagramação', 'Layout actions', 'Acciones de diseño'],
  ['Diagramação criada e associada à playlist.', 'Layout created and added to the playlist.', 'Diseño creado y asociado a la playlist.'],
  ['Barra de progresso', 'Progress bar', 'Barra de progreso'],
  ['Barra de carregamento', 'Loading bar', 'Barra de carga'],
  ['Exibe uma barra fina de progresso na base deste item na TV.', 'Shows a slim progress bar at the bottom of this item on TV.', 'Muestra una barra fina de progreso en la base de este ítem en la TV.'],
  ['Exibir barra de carregamento nos itens', 'Show loading bar on items', 'Mostrar barra de carga en los ítems'],
  ['Ocultar barra de carregamento nos itens', 'Hide loading bar on items', 'Ocultar barra de carga en los ítems'],
  ['YouTube', 'YouTube', 'YouTube'], ['Instagram', 'Instagram', 'Instagram'], ['TikTok', 'TikTok', 'TikTok'],
  ['Canais, playlists, vídeos e lives para exibição nos players.', 'Channels, playlists, videos and live streams for playback.', 'Canales, playlists, videos y transmisiones en vivo para los reproductores.'],
  ['Adicionar conteúdo', 'Add content', 'Añadir contenido'],
  ['Nenhum conteúdo do YouTube configurado', 'No YouTube content configured', 'No hay contenido de YouTube configurado'],
  ['Adicione um canal, playlist, vídeo ou live para começar.', 'Add a channel, playlist, video or live stream to get started.', 'Añade un canal, playlist, video o transmisión en vivo para empezar.'],
  ['Live YouTube', 'YouTube live stream', 'Transmisión en vivo de YouTube'],
  ['Fotos, Reels e Stories em um único módulo.', 'Photos, Reels and Stories in one module.', 'Fotos, Reels e Historias en un solo módulo.'],
  ['Adicionar fonte', 'Add source', 'Añadir fuente'],
  ['Nenhum conteúdo do Instagram configurado', 'No Instagram content configured', 'No hay contenido de Instagram configurado'],
  ['Conecte um perfil ou cadastre uma fonte para começar.', 'Connect a profile or register a source to get started.', 'Conecta un perfil o registra una fuente para empezar.'],
  ['Fotos', 'Photos', 'Fotos'], ['Reels', 'Reels', 'Reels'], ['Stories', 'Stories', 'Historias'],
  ['Nenhum recurso do TikTok configurado', 'No TikTok resources configured', 'No hay recursos de TikTok configurados'],
  ['Use as áreas de contas ou playlists para começar.', 'Start with accounts or playlists.', 'Empieza con las cuentas o playlists.'],
  ['Playlist TikTok', 'TikTok playlist', 'Playlist de TikTok'], ['Coleção', 'Collection', 'Colección'],
  ['Playlists musicais e rádios online para a programação.', 'Music playlists and online radio for programming.', 'Playlists musicales y radios en línea para la programación.'],
  ['Nenhuma música ou rádio configurada', 'No music or radio configured', 'No hay música ni radio configurada'],
  ['Cadastre uma playlist ou uma rádio para começar.', 'Register a playlist or radio station to get started.', 'Registra una playlist o emisora para empezar.'],
  ['Cidades e configurações de previsão do tempo.', 'Cities and weather forecast settings.', 'Ciudades y ajustes del pronóstico del tiempo.'],
  ['Nenhuma previsão configurada', 'No weather forecast configured', 'No hay pronóstico configurado'],
  ['Adicione uma cidade para começar.', 'Add a city to get started.', 'Añade una ciudad para empezar.'],
  ['Cidade', 'City', 'Ciudad'],
  ['Aeroportos para exibir chegadas e partidas.', 'Airports for displaying arrivals and departures.', 'Aeropuertos para mostrar llegadas y salidas.'],
  ['Nenhum aeroporto configurado', 'No airports configured', 'No hay aeropuertos configurados'],
  ['Adicione um aeroporto para começar.', 'Add an airport to get started.', 'Añade un aeropuerto para empezar.'],
  ['Aeroporto', 'Airport', 'Aeropuerto'],
  ['Competições esportivas para as telas.', 'Sports competitions for screens.', 'Competiciones deportivas para las pantallas.'],
  ['Nenhum campeonato configurado', 'No championships configured', 'No hay campeonatos configurados'],
  ['Adicione um campeonato para começar.', 'Add a championship to get started.', 'Añade un campeonato para empezar.'],
  ['Campeonato', 'Championship', 'Campeonato'],
  ['Relógios e fusos horários para a programação.', 'Clocks and time zones for programming.', 'Relojes y zonas horarias para la programación.'],
  ['Adicionar relógio', 'Add clock', 'Añadir reloj'],
  ['Nenhuma hora certa configurada', 'No clocks configured', 'No hay relojes configurados'],
  ['Adicione um relógio para começar.', 'Add a clock to get started.', 'Añade un reloj para empezar.']
].forEach(([pt, en, es]) => localizedText(pt, en, es));

let interfaceReverseTranslations = new Map();
var interfaceTranslationsDirty = true;
function interfaceSource(value) {
  const text=String(value ?? ''), trimmed=text.trim();
  if (Object.prototype.hasOwnProperty.call(LANGUAGE_TRANSLATIONS.en,trimmed) ||
      Object.prototype.hasOwnProperty.call(LANGUAGE_TRANSLATIONS.es,trimmed)) return text;
  if (interfaceTranslationsDirty) {
    interfaceReverseTranslations=new Map();
    for (const language of ['en','es']) for (const [source,translation] of Object.entries(LANGUAGE_TRANSLATIONS[language]))
      if (!interfaceReverseTranslations.has(translation)) interfaceReverseTranslations.set(translation,source);
    interfaceTranslationsDirty=false;
  }
  const source=interfaceReverseTranslations.get(trimmed);
  return source ? text.replace(trimmed,source) : text;
}
LANGUAGE_TRANSLATIONS.en["Validade das licenças existentes"] = "Existing license validity";
LANGUAGE_TRANSLATIONS.es["Validade das licenças existentes"] = "Validez de licencias existentes";
LANGUAGE_TRANSLATIONS.en["Selecione licenças específicas ou todas. A alteração é salva ao aplicar."] = "Select specific licenses or all. Changes are saved when applied.";
LANGUAGE_TRANSLATIONS.es["Selecione licenças específicas ou todas. A alteração é salva ao aplicar."] = "Selecciona licencias específicas o todas. Los cambios se guardan al aplicar.";
LANGUAGE_TRANSLATIONS.en["Todas as licenças"] = "All licenses";
LANGUAGE_TRANSLATIONS.es["Todas as licenças"] = "Todas las licencias";
LANGUAGE_TRANSLATIONS.en["Buscar licença ou tela"] = "Search license or screen";
LANGUAGE_TRANSLATIONS.es["Buscar licença ou tela"] = "Buscar licencia o pantalla";
LANGUAGE_TRANSLATIONS.en["Período de teste"] = "Trial period";
LANGUAGE_TRANSLATIONS.es["Período de teste"] = "Período de prueba";
LANGUAGE_TRANSLATIONS.en["Licença definitiva"] = "Standard license";
LANGUAGE_TRANSLATIONS.es["Licença definitiva"] = "Licencia definitiva";
LANGUAGE_TRANSLATIONS.en["Aplicar validade"] = "Apply validity";
LANGUAGE_TRANSLATIONS.es["Aplicar validade"] = "Aplicar validez";
LANGUAGE_TRANSLATIONS.en["Selecione pelo menos uma licença."] = "Select at least one license.";
LANGUAGE_TRANSLATIONS.es["Selecione pelo menos uma licença."] = "Selecciona al menos una licencia.";
LANGUAGE_TRANSLATIONS.en["Validade atualizada."] = "Validity updated.";
LANGUAGE_TRANSLATIONS.es["Validade atualizada."] = "Validez actualizada.";
LANGUAGE_TRANSLATIONS.en["Nenhuma licença encontrada."] = "No licenses found.";
LANGUAGE_TRANSLATIONS.es["Nenhuma licença encontrada."] = "No se encontraron licencias.";
LANGUAGE_TRANSLATIONS.en["Selecione uma data inicial e uma data final posterior para o teste."] = "Select a start date and a later end date for the trial.";
LANGUAGE_TRANSLATIONS.es["Selecione uma data inicial e uma data final posterior para o teste."] = "Selecciona una fecha inicial y una fecha final posterior para la prueba.";
LANGUAGE_TRANSLATIONS.en["Mostrando os primeiros 100 resultados. Refine a busca."] = "Showing the first 100 results. Refine your search.";
LANGUAGE_TRANSLATIONS.es["Mostrando os primeiros 100 resultados. Refine a busca."] = "Se muestran los primeros 100 resultados. Refina la búsqueda.";
LANGUAGE_TRANSLATIONS.en["Selecionadas"] = "Selected";
LANGUAGE_TRANSLATIONS.es["Selecionadas"] = "Seleccionadas";
LANGUAGE_TRANSLATIONS.en["Não foi possível carregar as licenças."] = "Could not load licenses.";
LANGUAGE_TRANSLATIONS.es["Não foi possível carregar as licenças."] = "No se pudieron cargar las licencias.";
LANGUAGE_TRANSLATIONS.en["Carregando…"] = "Loading…";
LANGUAGE_TRANSLATIONS.es["Carregando…"] = "Cargando…";
function registerNeutralTranslation(pt, en, es) {
  LANGUAGE_TRANSLATIONS.en[pt] = en;
  LANGUAGE_TRANSLATIONS.es[pt] = es;
}
registerNeutralTranslation('O app roda nas suas telas e exibe os conteúdos dos seus canais.',
  'The app runs on your screens and displays content from your channels.',
  'La aplicación funciona en tus pantallas y muestra el contenido de tus canales.');
registerNeutralTranslation('Abra o aplicativo', 'Open the application', 'Abre la aplicación');
registerNeutralTranslation('Conecte a tela ao aplicativo', 'Connect the screen to the application', 'Conecta la pantalla a la aplicación');
registerNeutralTranslation('IP local não informado', 'Local IP not reported', 'IP local no informado');
registerNeutralTranslation('Sistema', 'System', 'Sistema');
registerNeutralTranslation('SISTEMA · VISÃO DA PLATAFORMA', 'SYSTEM · PLATFORM OVERVIEW', 'SISTEMA · VISTA DE LA PLATAFORMA');
registerNeutralTranslation('O sistema ainda não tem um fluxo auditável para conceder ou revogar Super Admin pela interface. Esta lista é somente para consulta; não altere o papel de uma conta nesta tela.',
  'The system does not yet have an auditable interface workflow to grant or revoke Super Admin. This list is for reference only; do not change an account role on this screen.',
  'El sistema aún no tiene un flujo auditable en la interfaz para conceder o revocar Super Admin. Esta lista es solo de consulta; no cambies el rol de una cuenta en esta pantalla.');
registerNeutralTranslation('Abra o aplicativo na TV. O aplicativo mostrará um código de 6 números.',
  'Open the application on the TV. It will show a 6-digit code.',
  'Abre la aplicación en el televisor. Mostrará un código de 6 números.');
registerNeutralTranslation('APK padrão pronto para instalar.', 'Default APK ready to install.', 'APK predeterminado listo para instalar.');
registerNeutralTranslation('Confirme seu nome e informe o nome da empresa para criar sua conta Google no sistema.',
  'Confirm your name and enter your company name to create your Google account in the system.',
  'Confirma tu nombre e indica el nombre de la empresa para crear tu cuenta de Google en el sistema.');
function translateTextWithCatalog(value) {
  const text = interfaceSource(value);
  const lang = currentLanguage();
  if (lang === 'pt') return text;
  const trimmed = text.trim();
  const licenseBalance=trimmed.match(/^(\d+) disponíveis · (\d+) distribuídas$/);
  if (licenseBalance) return text.replace(trimmed, lang==='en'
    ? `${licenseBalance[1]} available · ${licenseBalance[2]} distributed`
    : `${licenseBalance[1]} disponibles · ${licenseBalance[2]} distribuidas`);
  const screenSummary = trimmed.match(/^(\d+) telas ativas e (\d+) telas inativas$/);
  if (screenSummary) return text.replace(trimmed, lang === 'en'
    ? `${screenSummary[1]} active screens and ${screenSummary[2]} inactive screens`
    : `${screenSummary[1]} pantallas activas y ${screenSummary[2]} pantallas inactivas`);

  let countMatch = trimmed.match(/^(\d+) (?:terminal|telas) com localização$/);
  if (countMatch) return text.replace(trimmed, `${countMatch[1]} ${lang === 'en' ? `terminal${countMatch[1] === '1' ? '' : 's'} with location` : `terminal${countMatch[1] === '1' ? '' : 'es'} con ubicación`}`);
  countMatch = trimmed.match(/^(\d+) (?:tela sem localização|telas sem localização)$/);
  if (countMatch) return text.replace(trimmed, `${countMatch[1]} ${lang === 'en' ? `terminal${countMatch[1] === '1' ? '' : 's'} without location` : `terminal${countMatch[1] === '1' ? '' : 'es'} sin ubicación`}`);
  countMatch = trimmed.match(/^(\d+) disponíveis$/);
  if (countMatch) return text.replace(trimmed, `${countMatch[1]} ${lang === 'en' ? 'available' : 'disponibles'}`);
  countMatch = trimmed.match(/^(\d+) cadastrados$/);
  if (countMatch) return text.replace(trimmed, `${countMatch[1]} ${lang === 'en' ? 'registered' : 'registrados'}`);
  countMatch = trimmed.match(/^(\d+) suspensos?$/);
  if (countMatch) return text.replace(trimmed, `${countMatch[1]} ${lang === 'en' ? 'suspended' : `suspendido${countMatch[1] === '1' ? '' : 's'}`}`);
  countMatch = trimmed.match(/^(\d+) organizações$/);
  if (countMatch) return text.replace(trimmed, `${countMatch[1]} ${lang === 'en' ? `organization${countMatch[1] === '1' ? '' : 's'}` : `organizaci${countMatch[1] === '1' ? 'ón' : 'ones'}`}`);
  let domainMatch = trimmed.match(/^Registros de (.+) e das empresas vinculadas\.$/);
  if (domainMatch) return text.replace(trimmed, lang === 'en' ? `Domain records for ${domainMatch[1]} and linked companies.` : `Registros de dominio de ${domainMatch[1]} y las empresas vinculadas.`);
  // Frases com número ou nome: a parte variável é mantida.
  countMatch = trimmed.match(/^(\d+) cadastradas?$/);
  if (countMatch) return text.replace(trimmed, `${countMatch[1]} ${lang === 'en' ? 'registered' : `registrada${countMatch[1] === '1' ? '' : 's'}`}`);
  countMatch = trimmed.match(/^(\d+) (usuário|usuários|empresa|empresas)$/);
  if (countMatch) { const one = countMatch[1] === '1'; const word = /usu/.test(countMatch[2]) ? (lang === 'en' ? one ? 'user' : 'users' : one ? 'usuario' : 'usuarios') : (lang === 'en' ? one ? 'company' : 'companies' : one ? 'empresa' : 'empresas'); return text.replace(trimmed, `${countMatch[1]} ${word}`); }
  countMatch = trimmed.match(/^de (\d+(?:[.,]\d+)? (?:MB|GB))$/);
  if (countMatch) return text.replace(trimmed, `${lang === 'en' ? 'of' : 'de'} ${countMatch[1]}`);
  domainMatch = trimmed.match(/^Licença (.+)$/);
  if (domainMatch) return text.replace(trimmed, `${lang === 'en' ? 'License' : 'Licencia'} ${domainMatch[1]}`);
  domainMatch = trimmed.match(/^Player de demonstração (\d+), localização simulada$/);
  if (domainMatch) return text.replace(trimmed, lang === 'en' ? `Demo player ${domainMatch[1]}, simulated location` : `Reproductor de demostración ${domainMatch[1]}, ubicación simulada`);
  domainMatch = trimmed.match(/^(Prévia da playlist|Abrir playlist|Playlist de) (.+)$/);
  if (domainMatch) { const label = { 'Prévia da playlist': lang === 'en' ? 'Playlist preview' : 'Vista previa de la playlist', 'Abrir playlist': lang === 'en' ? 'Open playlist' : 'Abrir playlist', 'Playlist de': lang === 'en' ? 'Playlist for' : 'Playlist de' }[domainMatch[1]]; return text.replace(trimmed, `${label} ${domainMatch[2]}`); }
  countMatch = trimmed.match(/^Excluir selecionados \((\d+)\)$/);
  if (countMatch) return text.replace(trimmed, `${lang === 'en' ? 'Delete selected' : 'Eliminar seleccionados'} (${countMatch[1]})`);
  domainMatch = trimmed.match(/^Resultados para “(.+)”$/);
  if (domainMatch) return text.replace(trimmed, `${lang === 'en' ? 'Results for' : 'Resultados para'} “${domainMatch[1]}”`);
  domainMatch = trimmed.match(/^Empresa selecionada: (.+) · escopo organizacional$/);
  if (domainMatch) return text.replace(trimmed, `${lang === 'en' ? 'Selected company' : 'Empresa seleccionada'}: ${domainMatch[1]} · ${lang === 'en' ? 'organization scope' : 'alcance de la organización'}`);
  domainMatch = trimmed.match(/^Organização: (.+)$/);
  if (domainMatch) return text.replace(trimmed, `${lang === 'en' ? 'Organization' : 'Organización'}: ${domainMatch[1]}`);
  domainMatch = trimmed.match(/^Copiar (nome|destino)$/);
  if (domainMatch) return text.replace(trimmed, `${lang === 'en' ? 'Copy' : 'Copiar'} ${domainMatch[1] === 'nome' ? (lang === 'en' ? 'name' : 'nombre') : (lang === 'en' ? 'target' : 'destino')}`);
  domainMatch = trimmed.match(/^Escolha um nome · por exemplo, painel\.(.+)$/);
  if (domainMatch) return text.replace(trimmed, lang === 'en' ? `Choose a name · for example, app.${domainMatch[1]}` : `Elige un nombre · por ejemplo, app.${domainMatch[1]}`);
  domainMatch = trimmed.match(/^PASSO (\d+\/4)$/);
  if (domainMatch) return text.replace(trimmed, `${lang === 'en' ? 'STEP' : 'PASO'} ${domainMatch[1]}`);
  domainMatch = trimmed.match(/^Você está na etapa “(.+?)”\. Salve os ajustes de marca e volte ao cadastro para continuar\.$/);
  if (domainMatch) return text.replace(trimmed, lang === 'en' ? `You are on the “${translateText(domainMatch[1])}” step. Save your branding changes and return to setup to continue.` : `Estás en el paso “${translateText(domainMatch[1])}”. Guarda los cambios de marca y vuelve al registro para continuar.`);
  domainMatch = trimmed.match(/^(.+) · aplicada neste endereço ao salvar$/);
  if (domainMatch) return text.replace(trimmed, lang === 'en' ? `${domainMatch[1]} · applied to this address when saved` : `${domainMatch[1]} · se aplicará a esta dirección al guardar`);
  domainMatch = trimmed.match(/^(.+) · aplicada após validar o DNS$/);
  if (domainMatch) return text.replace(trimmed, lang === 'en' ? `${domainMatch[1]} · applied after DNS verification` : `${domainMatch[1]} · se aplicará tras validar el DNS`);
  let installMatch = trimmed.match(/^Versão (.+) pronta para instalar\.$/);
  if (installMatch) return text.replace(trimmed, lang === 'en' ? `Version ${installMatch[1]} is ready to install.` : `La versión ${installMatch[1]} está lista para instalar.`);
  const direct = LANGUAGE_TRANSLATIONS[lang][trimmed];
  if (direct) return text.replace(trimmed, direct);
  let match = trimmed.match(/^(\d+) (arquivos? · )?(Todos os arquivos em sequência|\d+ arquivos? por rodada)( · \d+m \d+s)?( · Sem áudio)?$/);
  if (match) {
    const count = Number(match[1]);
    const fileLabel = `${count} ${lang === 'en' ? (count === 1 ? 'file' : 'files') : (count === 1 ? 'archivo' : 'archivos')}`;
    const modeMatch = match[3].match(/^(\d+) arquivos? por rodada$/);
    const mode = modeMatch
      ? `${modeMatch[1]} ${lang === 'en' ? (modeMatch[1] === '1' ? 'file per cycle' : 'files per cycle') : (modeMatch[1] === '1' ? 'archivo por turno' : 'archivos por turno')}`
      : (lang === 'en' ? 'All files in sequence' : 'Todos los archivos en secuencia');
    const duration = match[4] || '';
    const muted = match[5] ? (lang === 'en' ? ' · Muted' : ' · Sin audio') : '';
    const prefix = match[2] ? `${fileLabel} · ` : '';
    return text.replace(trimmed, `${prefix}${mode}${duration}${muted}`);
  }
  match = trimmed.match(/^(\d+) fontes?$/);
  if (match) return text.replace(trimmed, `${match[1]} ${lang === 'en' ? 'feed' + (match[1] === '1' ? '' : 's') : 'fuente' + (match[1] === '1' ? '' : 's')}`);
  match = trimmed.match(/^(\d+) (miniatura encontrada|miniaturas encontradas) no RSS\.$/);
  if (match) return text.replace(trimmed, `${match[1]} ${lang === 'en' ? 'thumbnail' + (match[1] === '1' ? '' : 's') + ' found in the RSS feed.' : 'miniatura' + (match[1] === '1' ? '' : 's') + ' encontrada' + (match[1] === '1' ? '' : 's') + ' en el RSS.'}`);
  match = trimmed.match(/^(Canal atualizado em|Atualizado em) (.+)$/);
  if (match) return text.replace(trimmed, `${lang === 'en' ? (match[1] === 'Canal atualizado em' ? 'Feed updated on ' : 'Updated on ') : (match[1] === 'Canal atualizado em' ? 'Canal actualizado el ' : 'Actualizado el ')}${match[2]}`);
  match = trimmed.match(/^Publicado em: (.+)$/);
  if (match) return text.replace(trimmed, `${lang === 'en' ? 'Published: ' : 'Publicado: '}${match[1]}`);
  match = trimmed.match(/^Publicação (\d+)$/);
  if (match) return text.replace(trimmed, `${lang === 'en' ? 'Post ' : 'Publicación '}${match[1]}`);
  match = trimmed.match(/^Fonte: (.+)$/);
  if (match) return text.replace(trimmed, `${lang === 'en' ? 'Source: ' : 'Fuente: '}${match[1]}`);
  match = trimmed.match(/^Miniaturas do RSS · (.+)$/);
  if (match) return text.replace(trimmed, `${lang === 'en' ? 'RSS thumbnails · ' : 'Miniaturas del RSS · '}${match[1]}`);
  match = trimmed.match(/^(\d+) registros$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' records' : ' registros'));
  match = trimmed.match(/^(\d+) itens$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' items' : ' elementos'));
  match = trimmed.match(/^(\d+) arquivos$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' files' : ' archivos'));
  match = trimmed.match(/^(\d+) mídias?$/);
  if (match) return text.replace(trimmed, lang === 'en' ? `${match[1]} media item${match[1] === '1' ? '' : 's'}` : `${match[1]} elemento${match[1] === '1' ? '' : 's'} multimedia`);
  match = trimmed.match(/^(\d+) clientes$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' customers' : ' clientes'));
  match = trimmed.match(/^(\d+) licenças$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' licenses' : ' licencias'));
  match = trimmed.match(/^(\d+) playlists$/);
  if (match) return text.replace(trimmed, match[1] + ' playlists');
  match = trimmed.match(/^(\d+) usuários$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' users' : ' usuarios'));
  match = trimmed.match(/^(\d+) telas$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' terminals' : ' terminales'));
  match = trimmed.match(/^(\d+) versões$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' versions' : ' versiones'));
  match = trimmed.match(/^(\d+) empresas$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' companies' : ' empresas'));
  match = trimmed.match(/^(\d+) conteúdos$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' content items' : ' contenidos'));
  match = trimmed.match(/^Exibindo (\d+) de (\d+) playlists$/);
  if (match) return text.replace(trimmed, lang === 'en' ? `Showing ${match[1]} of ${match[2]} playlists` : `Mostrando ${match[1]} de ${match[2]} playlists`);
  match = trimmed.match(/^Conteúdo associado a (\d+) playlists?, no Bloco 1\.$/);
  if (match) return text.replace(trimmed, lang === 'en' ? `Content added to ${match[1]} playlist${match[1] === '1' ? '' : 's'}, in Block 1.` : `Contenido asociado a ${match[1]} playlist${match[1] === '1' ? '' : 's'}, en el Bloque 1.`);
  match = trimmed.match(/^Você está usando (.+) do armazenamento disponível\.$/);
  if (match) return text.replace(trimmed, lang === 'en' ? `You are using ${match[1]} of the available storage.` : `Estás usando ${match[1]} del almacenamiento disponible.`);
  match = trimmed.match(/^Usuários e níveis de acesso de\s*$/);
  if (match) return text.replace(trimmed, lang === 'en' ? 'Users and access levels for' : 'Usuarios y niveles de acceso de');
  match = trimmed.match(/^(\d+) online, (\d+) offline e (\d+) suspensos$/);
  if (match) return text.replace(trimmed, lang === 'en' ? `${match[1]} online, ${match[2]} offline and ${match[3]} suspended` : `${match[1]} en línea, ${match[2]} sin conexión y ${match[3]} suspendidos`);
  match = trimmed.match(/^(\d+) (item|itens)( · .+)?$/);
  if (match) {
    const count = Number(match[1]);
    const noun = lang === 'en' ? (count === 1 ? 'item' : 'items') : (count === 1 ? 'elemento' : 'elementos');
    return text.replace(trimmed, `${match[1]} ${noun}${match[3] || ''}`);
  }
  match = trimmed.match(/^(\d+) exibições · atualizado agora$/);
  if (match) return text.replace(trimmed, lang === 'en' ? `${match[1]} views · updated just now` : `${match[1]} visualizaciones · actualizado ahora`);
  match = trimmed.match(/^(\d+) exibições registradas no período\.$/);
  if (match) return text.replace(trimmed, lang === 'en' ? `${match[1]} views recorded during this period.` : `${match[1]} visualizaciones registradas durante este período.`);
  match = trimmed.match(/^(\d+) players$/);
  if (match) return text.replace(trimmed, match[1] + ' players');
  match = trimmed.match(/^(\d+) reproduções$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' plays' : ' reproducciones'));
  match = trimmed.match(/^Imagens(?:\s+(\d+))?$/i);
  if (match) return text.replace(trimmed, (lang === 'en' ? 'Images' : 'Imágenes') + (match[1] ? ` ${match[1]}` : ''));
  match = trimmed.match(/^vídeos?(?:\s+(\d+))?$/i);
  if (match) return text.replace(trimmed, (lang === 'en' ? 'Videos' : 'Vídeos') + (match[1] ? ` ${match[1]}` : ''));
  match = trimmed.match(/^Miniatura de (.+)$/);
  if (match) return text.replace(trimmed, (lang === 'en' ? 'Thumbnail of ' : 'Miniatura de ') + match[1]);
  match = trimmed.match(/^Empresa selecionada:\s*(.+) · escopo organizacional$/);
  if (match) return text.replace(trimmed, (lang === 'en' ? 'Selected customer: ' : 'Cliente seleccionado: ') + match[1] + (lang === 'en' ? ' · organization scope' : ' · alcance organizativo'));
  match = trimmed.match(/^Modo de reprodução:\s*(.+)$/);
  if (match) return text.replace(trimmed, (lang === 'en' ? 'Playback mode: ' : 'Modo de reproducción: ') + (match[1] === 'Aleatório' ? (lang === 'en' ? 'Random' : 'Aleatorio') : match[1]));
  match = trimmed.match(/^(\d+) arquivos? adicionados? automaticamente à playlist\.$/);
  if (match) return text.replace(trimmed, lang === 'en' ? `${match[1]} file${match[1] === '1' ? '' : 's'} automatically added to the playlist.` : `${match[1]} archivo${match[1] === '1' ? '' : 's'} añadido${match[1] === '1' ? '' : 's'} automáticamente a la playlist.`);
  match = trimmed.match(/^Operação da empresa (.+)$/);
  if (match) return text.replace(trimmed, (lang === 'en' ? 'Organization operation ' : 'Operación de la organización ') + match[1]);
  match = trimmed.match(/^(.+) · escopo organizacional$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' · organization scope' : ' · alcance organizativo'));
  match = trimmed.match(/^Terminal: (.+)$/);
  if (match) return text.replace(trimmed, (lang === 'en' ? 'Terminal: ' : 'Terminal: ') + match[1]);
  match = trimmed.match(/^Arquivo selecionado: (.+)$/);
  if (match) return text.replace(trimmed, (lang === 'en' ? 'Selected file: ' : 'Archivo seleccionado: ') + match[1]);
  match = trimmed.match(/^(.+) · identidade do aplicativo$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' · app identity' : ' · identidad de la aplicación'));
  return text;
}
// Interface copy only. Technical identifiers, URLs and customer data stay unchanged.
function neutralPlatformWording(value, language = 'pt') {
  const brand = '(?:Tec ?Play(?:er)?|Tech ?Play(?:er)?|Tec Player|Tech Player)';
  const replace = (text, pattern, replacement) => text.replace(new RegExp(pattern, 'g'), replacement);
  let text = String(value ?? '');
  if (!new RegExp('\\b' + brand + '\\b').test(text)) return text;
  const rules = [
    [brand + ' Filas', language === 'en' ? 'Queues' : 'Filas'],
    [brand + ' Queues', 'Queues'],
    [brand + ' Analytics', 'Analytics'],
    [brand + ' Audience', 'Audience'],
    [brand + ' Ads', 'Ads'],
    ['O app ' + brand, 'O app'],
    ['o app ' + brand, 'o app'],
    ['The ' + brand + ' app', 'The app'],
    ['La app (?:de )?' + brand, 'La app'],
    ['Abra o ' + brand, 'Abra o aplicativo'],
    ['Open ' + brand, 'Open the application'],
    ['Abrir ' + brand, 'Abrir la aplicación'],
    ['Abre ' + brand, 'Abre la aplicación'],
    ['and ' + brand, 'and the system'],
    ['y ' + brand, 'y el sistema'],
    ['y el ' + brand, 'y el sistema'],
    ['Padrão ' + brand, 'Padrão do sistema'],
    ['padrão ' + brand, 'padrão do sistema'],
    ['Padrón ' + brand, 'Sistema'],
    ['Conecte a tela ao ' + brand, 'Conecte a tela ao aplicativo'],
    ['Conecte sua televisão ' + brand, 'Conecte sua televisão ao aplicativo'],
    ['Connect a screen to ' + brand, 'Connect a screen to the application'],
    ['Connect your TV to ' + brand, 'Connect your TV to the application'],
    ['Conecta una pantalla a ' + brand, 'Conecta una pantalla a la aplicación'],
    ['Conecta tu televisor a ' + brand, 'Conecta tu televisor a la aplicación'],
    ['(?:no|ao|do) ' + brand, match => match.split(' ')[0] + ' sistema'],
    ['(?:o|O) ' + brand, match => match.startsWith('O') ? 'O sistema' : 'o sistema'],
    ['(?:the|The) ' + brand, match => match.startsWith('The') ? 'The system' : 'the system'],
    ['(?:to|in|from) ' + brand, match => match.split(' ')[0] + ' the system'],
    ['de ' + brand, language === 'es' ? 'del sistema' : 'do sistema'],
    ['(?:en|a) ' + brand, match => match.split(' ')[0] + (language === 'es' ? ' el sistema' : ' sistema')],
    [brand, language === 'en' ? 'System' : 'Sistema']
  ];
  for (const [pattern, replacement] of rules) text = replace(text, pattern, replacement);
  return text;
}

function translateText(value) {
  return neutralPlatformWording(translateTextWithCatalog(value), currentLanguage());
}
function translateRenderedUi(root = document) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(node => {
    if (node.parentElement?.closest('script,style,#themeToggle,[data-folder-display],[data-i18n-ignore]')) return;
    const declaredSource = node.parentElement?.closest('[data-i18n-source]')?.getAttribute('data-i18n-source');
    if (declaredSource) languageTextSources.set(node, declaredSource);
    else if (!languageTextSources.has(node)) languageTextSources.set(node, interfaceSource(node.nodeValue));
    const translated = translateText(languageTextSources.get(node));
    if (translated !== node.nodeValue) node.nodeValue = translated;
  });
  const attributeNodes = [...(root.querySelectorAll?.('[placeholder],[title],[aria-label]') || [])];
  if (root.matches?.('[placeholder],[title],[aria-label]')) attributeNodes.unshift(root);
  attributeNodes.forEach(node => {
    ['placeholder', 'title', 'aria-label'].forEach(attribute => {
      if (node.closest('#themeToggle')) return;
      if (node.hasAttribute(attribute)) {
        let sources = languageAttributeSources.get(node);
        if (!sources) { sources = {}; languageAttributeSources.set(node, sources); }
        if (!Object.prototype.hasOwnProperty.call(sources, attribute)) sources[attribute] = interfaceSource(node.getAttribute(attribute));
        const translated = translateText(sources[attribute]);
        if (translated !== node.getAttribute(attribute)) node.setAttribute(attribute, translated);
      }
    });
  });
}
let languagePickerDocumentBound = false;
function languageFlag(value) {
  const flag = document.createElement('span');
  flag.className = `language-flag flag-${value}`;
  flag.setAttribute('aria-hidden', 'true');
  return flag;
}
function updateLanguagePicker(select) {
  const picker = select.closest('[data-language-picker]');
  if (!picker) return;
  const value = LANGUAGE_NAMES[select.value] ? select.value : 'pt';
  const current = picker.querySelector('[data-language-current-flag]');
  if (current) current.className = `language-flag flag-${value}`;
  picker.querySelectorAll('[data-language-option]').forEach(option => {
    const active = option.dataset.languageOption === value;
    option.classList.toggle('is-active', active);
    option.setAttribute('aria-checked', active ? 'true' : 'false');
  });
  const trigger = picker.querySelector('.language-picker-trigger');
  if (trigger) trigger.setAttribute('title', LANGUAGE_NAMES[value] || value);
}
function updateHeaderLanguagePicker(language = 'pt') {
  const picker = document.querySelector('[data-header-language-picker]');
  if (!picker) return;
  const value = LANGUAGE_NAMES[language] ? language : 'pt';
  const flag = picker.querySelector('[data-header-language-flag]');
  if (flag) flag.className = `language-flag flag-${value}`;
  const label = picker.querySelector('[data-header-language-name]');
  if (label) label.textContent = LANGUAGE_DISPLAY_NAMES[value];
  const select = picker.querySelector('#languageSelect');
  if (select) select.value = value;
  picker.querySelectorAll('[data-header-language-option]').forEach(option => {
    const active = option.dataset.headerLanguageOption === value;
    option.classList.toggle('is-active', active);
    option.setAttribute('aria-checked', active ? 'true' : 'false');
  });
}
function bindHeaderLanguagePicker() {
  const picker = document.querySelector('[data-header-language-picker]');
  const trigger = picker?.querySelector('#headerLanguageTrigger');
  if (!picker || !trigger) return;
  const close = (restoreFocus = false) => {
    picker.classList.remove('is-open');
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus();
  };
  trigger.addEventListener('click', event => {
    event.stopPropagation();
    const open = picker.classList.toggle('is-open');
    trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) picker.querySelector('[data-header-language-option].is-active')?.focus();
  });
  picker.querySelectorAll('[data-header-language-option]').forEach(option => option.addEventListener('click', event => {
    event.stopPropagation();
    applyLanguage(option.dataset.headerLanguageOption);
    close(true);
  }));
  picker.addEventListener('keydown', event => {
    if (event.key === 'Escape' && picker.classList.contains('is-open')) {
      event.preventDefault();
      close(true);
      return;
    }
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    const options = [...picker.querySelectorAll('[data-header-language-option]')];
    const current = options.indexOf(document.activeElement);
    if (document.activeElement === trigger && event.key === 'ArrowDown') {
      event.preventDefault();
      picker.classList.add('is-open');
      trigger.setAttribute('aria-expanded', 'true');
      picker.querySelector('[data-header-language-option].is-active')?.focus();
    } else if (current >= 0) {
      event.preventDefault();
      options[(current + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length]?.focus();
    }
  });
  document.addEventListener('click', event => { if (!picker.contains(event.target)) close(); });
  picker.querySelector('#languageSelect')?.addEventListener('change', event => applyLanguage(event.target.value));
}
function ensureLanguagePicker(select) {
  let picker = select.closest('[data-language-picker]');
  select.setAttribute('aria-hidden', 'true');
  if (!picker) {
    picker = document.createElement('div');
    picker.className = 'language-picker';
    picker.dataset.languagePicker = '';
    select.parentNode.insertBefore(picker, select);
    picker.appendChild(select);
    const trigger = document.createElement('button');
    trigger.className = 'language-picker-trigger';
    trigger.type = 'button';
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-label', 'Selecionar idioma');
    const current = languageFlag(select.value || 'pt');
    current.dataset.languageCurrentFlag = '';
    trigger.appendChild(current);
    picker.appendChild(trigger);
    const menu = document.createElement('div');
    menu.className = 'language-picker-menu';
    menu.setAttribute('role', 'menu');
    Object.keys(LANGUAGE_NAMES).forEach(value => {
      const option = document.createElement('button');
      option.className = 'language-picker-option';
      option.type = 'button';
      option.dataset.languageOption = value;
      option.setAttribute('role', 'menuitemradio');
      option.setAttribute('aria-label', LANGUAGE_NAMES[value]);
      option.appendChild(languageFlag(value));
      menu.appendChild(option);
    });
    picker.appendChild(menu);
  }
  picker.querySelector('.language-picker-trigger')?.remove();
  if (picker.dataset.languageBound !== 'true') {
    const trigger = picker.querySelector('.language-picker-trigger');
    trigger?.addEventListener('click', event => {
      event.stopPropagation();
      const open = picker.classList.toggle('is-open');
      trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    picker.querySelectorAll('[data-language-option]').forEach(option => option.addEventListener('click', event => {
      event.stopPropagation();
      select.value = option.dataset.languageOption;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      picker.classList.remove('is-open');
      trigger?.setAttribute('aria-expanded', 'false');
    }));
    picker.dataset.languageBound = 'true';
  }
  if (!languagePickerDocumentBound) {
    document.addEventListener('click', event => {
      document.querySelectorAll('.language-picker.is-open').forEach(openPicker => {
        if (!openPicker.contains(event.target)) {
          openPicker.classList.remove('is-open');
          openPicker.querySelector('.language-picker-trigger')?.setAttribute('aria-expanded', 'false');
        }
      });
    });
    languagePickerDocumentBound = true;
  }
  return picker;
}
function compactLanguageSelectors() {
  document.querySelectorAll('[data-language-select]').forEach(select => {
    ensureLanguagePicker(select);
    select.classList.add('language-select-flags', 'language-select-native');
    select.title = 'Selecionar idioma';
    select.querySelectorAll('option').forEach(option => {
      option.textContent = LANGUAGE_FLAGS[option.value] || option.textContent;
      option.setAttribute('aria-label', LANGUAGE_NAMES[option.value] || option.value);
    });
    updateLanguagePicker(select);
  });
}
function applyLanguage(language) {
  const value = Object.prototype.hasOwnProperty.call(LANGUAGE_NAMES, language) ? language : 'pt';
  try { localStorage.setItem(LANGUAGE_STORAGE_KEY, value); } catch (_) {}
  document.documentElement.lang = value === 'pt' ? 'pt-BR' : value;
  compactLanguageSelectors();
  document.querySelectorAll('[data-language-select]').forEach(select => { select.value = value; updateLanguagePicker(select); });
  updateHeaderLanguagePicker(value);
  refreshLocalizedFolderNames();
  translateRenderedUi(document);
  if (state.user) { const role = state.user.role === 'SUPER_ADMIN' ? 'SUPER ADMIN' : state.user.organizationRole === 'EDITOR' ? 'EDITOR' : 'ADMINISTRADOR DA EMPRESA'; document.getElementById('userRole').textContent = translateText(role); setHeader(); renderNav(); }
  applyTheme(readThemePreference() || document.documentElement.dataset.theme || 'dark');
  translateRenderedUi(document);
}
applyLanguage(readLanguagePreference() || 'pt');
bindHeaderLanguagePicker();
applyTheme(readThemePreference() || 'dark');
// Translate only newly rendered branches. Full scans remain explicit on language changes.
const pendingTranslationRoots = new Set();
let translationFrame = 0;
const languageObserver = new MutationObserver((records) => {
  for (const record of records) {
    if (record.type === 'characterData') {
      const source = languageTextSources.get(record.target);
      if (source !== undefined && translateText(source) === record.target.nodeValue) continue;
      if (source !== undefined) languageTextSources.delete(record.target);
      if (record.target.parentElement) pendingTranslationRoots.add(record.target.parentElement);
    } else {
      for (const node of record.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) pendingTranslationRoots.add(node);
        else if (node.nodeType === Node.TEXT_NODE && node.parentElement) pendingTranslationRoots.add(node.parentElement);
      }
    }
  }
  if (!pendingTranslationRoots.size || translationFrame) return;
  translationFrame = window.requestAnimationFrame(() => {
    translationFrame = 0;
    const roots = [...pendingTranslationRoots];
    pendingTranslationRoots.clear();
    for (const root of roots) {
      if (!root.isConnected || roots.some(other => other !== root && other.contains(root))) continue;
      translateRenderedUi(root);
    }
  });
});
window.addEventListener('DOMContentLoaded',()=>{ interfaceTranslationsDirty=true; translateRenderedUi(document); },{once:true});
languageObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
let whiteLabelBuildToken = 0;
let whiteLabelBuildInFlight = false;
let whiteLabelBuildBlocked = false;
let whiteLabelBaseValues = {};
let whiteLabelLogoDirty = false;
let whiteLabelLogoProcessing = false;
let whiteLabelPendingLogoFile = null;
let whiteLabelPendingLogoPreviewUrl = '';
function resetWhiteLabelLogoDraft() { whiteLabelLogoDirty = false; whiteLabelLogoProcessing = false; whiteLabelPendingLogoFile = null; if (whiteLabelPendingLogoPreviewUrl) URL.revokeObjectURL(whiteLabelPendingLogoPreviewUrl); whiteLabelPendingLogoPreviewUrl = ''; }
function wlSetLogoProcessing(processing) { whiteLabelLogoProcessing = processing; let status = document.querySelector('[data-wl-logo-status]'); if (!status && processing) { const card = document.querySelector('.wl-logo-card'); if (card) { status = document.createElement('span'); status.dataset.wlLogoStatus = ''; card.querySelector('.panel-header')?.after(status); } } if (status) { status.className = processing ? 'wl-state processing' : 'wl-state hidden'; status.textContent = processing ? 'Analisando logo…' : ''; } document.querySelectorAll('[data-action="wl-save-logo"]').forEach(save => { save.disabled = processing || !whiteLabelLogoDirty; }); }
queueMicrotask(() => {
  const baseWhiteLabelView = loadWhiteLabelView;
  loadWhiteLabelView = async function wrappedWhiteLabelView() {
    const [profileResponse, html] = await Promise.all([wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label`), baseWhiteLabelView()]);
    const profile = profileResponse.profile || {};
    whiteLabelBaseValues = {
      display_name: String(profile.display_name || 'TecPlay'),
      slug: String(profile.slug || 'tec-play'),
      application_id: String(profile.application_id || 'br.com.tecplay.player'),
      version_name: String(profile.version_name || '1.0.0'),
      version_code: String(Number(profile.version_code || 1)),
      primary_color: String(profile.primary_color || '#E31B23').toUpperCase(),
      background_color: String(profile.background_color || '#101114').toUpperCase()
    };
    const colorStart = html.indexOf('<div class="field"><label for="wl-primary-color">');
    const colorEndMarker = '<small class="muted-copy">Usada na tela de abertura e na composição automática da identidade.</small></div>';
    const colorEnd = html.indexOf(colorEndMarker, colorStart);
    let enhancedHtml = html;
    if (colorStart >= 0 && colorEnd >= colorStart) {
      const colorEndOffset = colorEnd + colorEndMarker.length;
      const primary = String(profile.primary_color || '#E31B23').toUpperCase();
      const background = String(profile.background_color || '#101114').toUpperCase();
      const colorMarkup = `<div class="wl-colors-heading"><div><h4>Cores da identidade</h4><small>Atualize a prévia localmente e salve as duas cores juntas.</small></div></div><div class="field wl-color-field"><label for="wl-primary-color">Cor principal</label><div class="wl-color-control"><input id="wl-primary-color" type="color" data-wl-field="primary_color" value="${escapeHtml(primary)}"><input class="wl-hex-input" type="text" data-wl-hex-input="primary_color" value="${escapeHtml(primary)}" maxlength="7" inputmode="text" aria-label="HEX da cor principal"></div><small class="muted-copy">Usada nos elementos de destaque e no indicador de carregamento.</small></div><div class="field wl-color-field"><label for="wl-background-color">Cor de fundo</label><div class="wl-color-control"><input id="wl-background-color" type="color" data-wl-field="background_color" value="${escapeHtml(background)}"><input class="wl-hex-input" type="text" data-wl-hex-input="background_color" value="${escapeHtml(background)}" maxlength="7" inputmode="text" aria-label="HEX da cor de fundo"></div><small class="muted-copy">Usada na tela de abertura e na composição automática da identidade.</small></div><div class="field wl-color-save-field"><label>Salvar cores</label><button class="btn btn-secondary" type="button" data-action="wl-save-colors" disabled>Salvar cores</button><small class="muted-copy">A prévia muda antes do salvamento.</small></div>`;
      enhancedHtml = `${html.slice(0, colorStart)}${colorMarkup}${html.slice(colorEndOffset)}`;
    }
    const stripSectionByHeading = (source, heading) => {
      const headingIndex = source.indexOf(`<h3>${heading}</h3>`);
      if (headingIndex < 0) return source;
      const start = source.lastIndexOf('<section', headingIndex);
      const end = source.indexOf('</section>', headingIndex);
      return start >= 0 && end >= 0 ? `${source.slice(0, start)}${source.slice(end + '</section>'.length)}` : source;
    };
    enhancedHtml = stripSectionByHeading(enhancedHtml, 'Gerados automaticamente');
    enhancedHtml = stripSectionByHeading(enhancedHtml, 'Revisão de transparência');
    enhancedHtml = enhancedHtml.replace(/<details class="wl-advanced">[\s\S]*?<\/details>/, '');
    enhancedHtml = enhancedHtml.replace('<section class="panel"><div class="panel-header"><h3>Identidade do aplicativo</h3>', '<section class="panel wl-identity-panel"><div class="panel-header"><h3>Identidade do aplicativo</h3>');
    enhancedHtml = enhancedHtml.replace(/<div class="actions"><button class="btn btn-primary" data-action="wl-save">Salvar configurações<\/button><button class="btn btn-primary" data-action="wl-build">Gerar APK<\/button>(<button class="btn btn-ghost" data-action="wl-restore">Restaurar identidade padrão TecPlay<\/button>)<\/div>/, '<div class="actions">$1</div>');
    enhancedHtml = enhancedHtml.replace(/<button[^>]*data-action="wl-restore"[^>]*>[\s\S]*?<\/button>/g, '');
    const logoStart = enhancedHtml.indexOf('<section class="panel wl-logo-card">');
    const logoEnd = enhancedHtml.indexOf('</section>', logoStart);
    if (logoStart >= 0 && logoEnd >= logoStart) {
      const logoEndOffset = logoEnd + '</section>'.length;
      const canRemoveBackground = profile.logo_transparency_status === 'REMOVABLE' && profile.logo_source !== 'TRANSPARENT';
      const logoStatus = profile.logo_source === 'TRANSPARENT' ? 'Fundo removido automaticamente' : profile.logo_transparency_status === 'NATIVE' ? 'Fundo transparente' : profile.logo_source === 'ORIGINAL' ? 'Usando original' : '';
      const logoMarkup = `<section class="panel wl-logo-card"><div class="panel-header"><div><h3>Logo da marca</h3><small>Envie uma logo e escolha como ela será usada no aplicativo.</small></div><span class="badge">${wlAssetState(profile.logo_kind || 'DEFAULT')}</span></div>${wlAssetPreview(profile, 'logo', 'logo principal')}${logoStatus ? `<span class="wl-state derived">✓ ${escapeHtml(logoStatus)}</span>` : ''}<p class="wl-asset-description">PNG, JPG ou WEBP · a logo original é sempre preservada.</p><div class="actions wl-logo-actions"><label class="btn btn-primary">${profile.logo_path ? 'Trocar logo' : 'Adicionar logo'}<input type="file" data-wl-upload="logo" accept="image/png,image/jpeg,image/webp" hidden></label>${canRemoveBackground ? '<button class="btn btn-secondary" type="button" data-action="wl-remove-background">Remover fundo</button>' : ''}${profile.logo_source === 'TRANSPARENT' ? '<button class="btn btn-ghost" type="button" data-action="wl-use-original">Usar original</button>' : ''}<button class="btn btn-secondary" type="button" data-action="wl-save-logo" ${whiteLabelLogoDirty ? '' : 'disabled'}>Salvar logo</button></div>${canRemoveBackground ? '<p class="muted-copy">O TecPlay detectou um fundo uniforme e pode removê-lo automaticamente.</p>' : ''}</section>`;
      enhancedHtml = `${enhancedHtml.slice(0, logoStart)}${logoMarkup}${enhancedHtml.slice(logoEndOffset)}`;
    }
    enhancedHtml = enhancedHtml.replace('<section class="panel"><div class="panel-header"><div><h3>Histórico de builds</h3>', '<section class="panel wl-build-history-panel"><div class="panel-header"><div><h3>Histórico de builds</h3>');
    return enhancedHtml
      .replace('<div class="view-header"><div><h2>Aplicativo Personalizado</h2>', `<div class="view-header"><div class="detail-title">${state.view === 'custom-app' ? '' : '<button class="btn btn-ghost back-link" data-action="back-to-clients">← Voltar</button>'}<h2>Aplicativo Personalizado</h2>`)
      .replace('<div class="actions"><button class="btn btn-primary" data-action="wl-save">', '<div class="actions"><span id="wl-dirty-state" class="wl-dirty-state hidden">Alterações não salvas</span><button class="btn btn-primary" data-action="wl-save">')
      .replace(/class="wl-asset-preview ([^"]+)" style=/g, 'class="wl-asset-preview $1" data-wl-preview-bg style=')
      .replace(/class="wl-loading-line" style=/g, 'class="wl-loading-line" data-wl-loading-line style=');
  };
  document.getElementById('content').addEventListener('click', async (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    if (target.dataset.action === 'organization-white-label') {
      event.preventDefault();
      event.stopImmediatePropagation();
      resetWhiteLabelLogoDraft();
      whiteLabelBuildToken += 1;
      rememberOrganizationList();
      state.view = 'organizations';
      state.organizationId = target.dataset.id || state.organizationId;
      state.organizationName = target.dataset.name || state.organizationName || '';
      state.organizationTab = 'white-label';
      await renderView();
    } else if (target.dataset.action === 'wl-save-logo') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (target.disabled) return;
      try {
        if (whiteLabelPendingLogoFile) {
          const form = new FormData();
          form.append('file', whiteLabelPendingLogoFile);
          await fetch(whiteLabelApiUrl(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/assets/logo`), { method: 'POST', body: form, credentials: 'same-origin', headers: tabRequestHeaders() }).then(async response => { if (!response.ok) throw new Error(CLIENT_ERROR_MESSAGE); });
          await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/logo/analyze-background`, { method: 'POST' });
          whiteLabelPendingLogoFile = null;
          if (whiteLabelPendingLogoPreviewUrl) URL.revokeObjectURL(whiteLabelPendingLogoPreviewUrl);
          whiteLabelPendingLogoPreviewUrl = '';
        }
        whiteLabelLogoDirty = false;
        await renderView();
      } catch (error) { toast(error.message, true); }
    } else if (target.dataset.action === 'wl-remove-background') {
      event.preventDefault();
      event.stopImmediatePropagation();
      try {
        const analysis = await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/logo/analyze-background`, { method: 'POST' });
        if (!analysis.available) { if (!analysis.nativeAlpha) toast('Não foi possível remover o fundo automaticamente.', true); return; }
        await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/logo/apply-transparent`, { method: 'POST' });
        whiteLabelLogoDirty = true;
        await renderView();
      } catch (error) { toast(error.message, true); }
    } else if (target.dataset.action === 'wl-use-original') {
      event.preventDefault();
      event.stopImmediatePropagation();
      try {
        await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/logo/use-original`, { method: 'POST' });
        whiteLabelLogoDirty = true;
        await renderView();
      } catch (error) { toast(error.message, true); }
    } else if (target.dataset.action === 'wl-save') {
      event.preventDefault();
      event.stopImmediatePropagation();
      const body = {};
      document.querySelectorAll('[data-wl-field]').forEach(input => { body[input.dataset.wlField] = input.type === 'number' ? Number(input.value) : input.value; });
      try {
        await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label`, { method: 'PUT', body: JSON.stringify(body) });
        whiteLabelLogoDirty = false;
        toast('Configurações salvas.');
        await renderView();
      } catch (error) { toast(error.message, true); }
    } else if (target.dataset.action === 'wl-save-colors') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (target.disabled) return;
      const body = {};
      document.querySelectorAll('[data-wl-field]').forEach(input => { body[input.dataset.wlField] = input.type === 'number' ? Number(input.value) : input.value; });
      try {
        await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label`, { method: 'PUT', body: JSON.stringify(body) });
        await renderView();
      } catch (error) { toast(error.message, true); }
    }
  }, true);
  document.getElementById('content').addEventListener('change', async event => {
    const input = event.target.closest('[data-wl-upload="logo"]');
    if (!input || !input.files?.[0]) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    whiteLabelPendingLogoFile = input.files[0];
    if (whiteLabelPendingLogoPreviewUrl) URL.revokeObjectURL(whiteLabelPendingLogoPreviewUrl);
    whiteLabelPendingLogoPreviewUrl = URL.createObjectURL(whiteLabelPendingLogoFile);
    document.querySelectorAll('[data-wl-preview-logo]').forEach(image => { image.src = whiteLabelPendingLogoPreviewUrl; image.hidden = false; });
    whiteLabelLogoDirty = true;
    wlSetLogoProcessing(true);
    wlSyncDirtyState();
    try {
      const form = new FormData();
      form.append('file', whiteLabelPendingLogoFile);
      await fetch(whiteLabelApiUrl(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/assets/logo`), { method: 'POST', body: form, credentials: 'same-origin', headers: tabRequestHeaders() }).then(async response => { if (!response.ok) throw new Error(CLIENT_ERROR_MESSAGE); });
      const analysis = await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/logo/analyze-background`, { method: 'POST' });
      if (analysis.available) await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/logo/apply-transparent`, { method: 'POST' });
      else if (analysis.nativeAlpha) await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/logo/use-original`, { method: 'POST' });
      whiteLabelPendingLogoFile = null;
      if (whiteLabelPendingLogoPreviewUrl) URL.revokeObjectURL(whiteLabelPendingLogoPreviewUrl);
      whiteLabelPendingLogoPreviewUrl = '';
      wlSetLogoProcessing(false);
      await renderView();
    } catch (error) {
      wlSetLogoProcessing(false);
      toast(error.message, true);
    }
  }, true);
  document.getElementById('content').addEventListener('input', event => {
    const hexInput = event.target.closest('[data-wl-hex-input]');
    if (hexInput) {
      const key = hexInput.dataset.wlHexInput;
      const value = String(hexInput.value || '').trim().toUpperCase();
      const picker = document.querySelector(`[data-wl-field="${key}"]`);
      const valid = /^#[0-9A-F]{6}$/.test(value);
      hexInput.setAttribute('aria-invalid', valid ? 'false' : 'true');
      if (valid && picker) picker.value = value;
      wlSyncLocalPreview();
      wlSyncDirtyState();
      return;
    }
    if (!event.target.closest('[data-wl-field]')) return;
    const field = event.target.closest('[data-wl-field]');
    if (field.type === 'color') {
      const hexInput = document.querySelector(`[data-wl-hex-input="${field.dataset.wlField}"]`);
      if (hexInput) { hexInput.value = field.value.toUpperCase(); hexInput.setAttribute('aria-invalid', 'false'); }
    }
    wlSyncLocalPreview();
    wlSyncDirtyState();
  });
});

const ICONS = {
  volumeOn: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
  volumeOff: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6m0-6-5 6"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.7"/><path d="m16 16 5 5"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 17 5-5 3 3 3-4 5 6"/>',
  chart: '<path d="M4 20h16M6 17v-5m6 5V7m6 10V3"/>',
  tag: '<path d="M3 4h8l10 10-7 7L3 10z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
  overview: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>',
  organizations: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M8 7h2M14 7h2M8 11h2M14 11h2M8 15h2M14 15h2M10 21v-3h4v3"/>',
  customers: '<path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20"/><circle cx="10" cy="7" r="3"/><path d="M16 4.5a3 3 0 0 1 0 5.8M17 15h1a3 3 0 0 1 3 3v2"/>',
  licenses: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4H20v16H6.5A2.5 2.5 0 0 1 4 17.5z"/><path d="M4 7h16M8 12h5"/>',
  usedLicenses: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4H20v16H6.5A2.5 2.5 0 0 1 4 17.5z"/><path d="M4 7h16M8 13l2 2 5-5"/>',
  terminals: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  playlists: '<path d="M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"/><path d="m9 8 7 4-7 4z"/>',
  activations: '<path d="M12 3 4 7v5c0 4.4 3.4 7.8 8 9 4.6-1.2 8-4.6 8-9V7z"/><path d="m9 12 2 2 4-4"/>',
  audit: '<path d="M5 4h14a1 1 0 0 1 1 1v15H4V5a1 1 0 0 1 1-1z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  personalization: '<path d="M12 3a9 9 0 1 0 9 9c0-.8-.7-1.5-1.5-1.5H17a2 2 0 0 1-2-2V7.5A4.5 4.5 0 0 0 10.5 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="14" cy="6.5" r="1"/>',
  'custom-app': '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3.5h6M9 17h6M12 7v6M9 10h6"/>',
  domain: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.2 2.4 3.3 5.2 3.3 8.5s-1.1 6.1-3.3 8.5c-2.2-2.4-3.3-5.2-3.3-8.5s1.1-6.1 3.3-8.5Z"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.2 2.4 3.3 5.2 3.3 8.5s-1.1 6.1-3.3 8.5c-2.2-2.4-3.3-5.2-3.3-8.5s1.1-6.1 3.3-8.5Z"/>',
  reports: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v5h5M8 16l2.2-2.5 2 1.5 3-4"/>',
  database: '<ellipse cx="12" cy="5" rx="7" ry="3"/><path d="M5 5v7c0 1.7 3.1 3 7 3s7-1.3 7-3V5M5 12v7c0 1.7 3.1 3 7 3s7-1.3 7-3v-7"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  monitor: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  layout: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M13 4v16M3 12h10"/>',
  android: '<path d="M7 9h10v9H7zM9 6 7.5 4.5M15 6l1.5-1.5M5 10v6M19 10v6"/><circle cx="10" cy="12" r=".7" fill="currentColor" stroke="none"/><circle cx="14" cy="12" r=".7" fill="currentColor" stroke="none"/>',
  windows: '<path d="M3 5.5 11 4v7H3zM13 3.7 21 2v9h-8zM3 13h8v7l-8-1.5zM13 13h8v9l-8-1.7z"/>',
  download: '<path d="M12 3v11M7 10l5 5 5-5M4 20h16"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.1.1l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1M14 11a5 5 0 0 0-7.1-.1l-2 2A5 5 0 0 0 12 20l1.1-1.1"/>',
  news: '<path d="M4 5h16v14H4z"/><path d="M7 9h10M7 13h7M7 16h5"/>',
  rss: '<path d="M5 19h.01M5 12a7 7 0 0 1 7 7M5 5a14 14 0 0 1 14 14"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  weather: '<path d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 11.5 3.5 3.5 0 0 0 7 18Z"/><path d="M8 5V3M4.5 6.5 3 5M15.5 6.5 17 5"/>',
  youtube: '<path d="M21 8.2a2.7 2.7 0 0 0-1.9-1.9C17.4 5.8 12 5.8 12 5.8s-5.4 0-7.1.5A2.7 2.7 0 0 0 3 8.2 28 28 0 0 0 2.6 12 28 28 0 0 0 3 15.8a2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.1.5 7.1.5s5.4 0 7.1-.5a2.7 2.7 0 0 0 1.9-1.9 28 28 0 0 0 .4-3.8 28 28 0 0 0-.4-3.8Z"/><path d="m10 9 5 3-5 3z"/>',
  drive: '<path d="m9 4 3-1 8 14-3 4H7l-3-4z"/><path d="M4 17h16M9 4l8 14"/>',
  music: '<path d="M9 18V5l10-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/>',
  tiktok: '<path d="M14 4v11.2a3.8 3.8 0 1 1-3-3.7"/><path d="M14 4c.6 2.3 2 3.7 4.5 4.2"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17" cy="7" r="1"/>',
  flights: '<path d="M3 12h18M12 3l3 9-3 9-3-9zM6 12 3 9M18 12l3-3"/>',
  trophy: '<path d="M8 4h8v4a4 4 0 0 1-8 0z"/><path d="M8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 12v5M8 20h8M9 17h6"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  schedule: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M7.5 3v4M16.5 3v4M4 9h16M12 12v3l2 1"/><circle cx="12" cy="15" r="4.5"/>',
  simulator: '<rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M9 5h6M10 18h4"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  refresh: '<path d="M20 11a8 8 0 1 0 2 5"/><path d="M20 4v7h-7"/>',
  'organization-settings': '<path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.64 5.64l1.42 1.42M16.94 16.94l1.42 1.42M18.36 5.64l-1.42 1.42M7.06 16.94l-1.42 1.42"/><circle cx="12" cy="12" r="4"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
  reportPdf: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v5h5M8 13h8M8 17h6"/>',
  edit: '<path d="m4 20 4.5-1 9.8-9.8a2.1 2.1 0 0 0-3-3L5.5 16 4 20Z"/>',
  wrench: '<path d="M14.7 6.3a5 5 0 0 0-6.3 6.3l-5.1 5.1a2.1 2.1 0 0 0 3 3l5.1-5.1a5 5 0 0 0 6.3-6.3l-3.2 3.2-3-3z"/>',
  arrowLeft: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  save: '<path d="M5 4h12l3 3v13H4V4z"/><path d="M8 4v5h8V4M8 20v-6h8v6"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  folderOpen: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2h6.5A2.5 2.5 0 0 1 21 9.5v8A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5z"/><path d="M3.5 9h17"/>',
  arrowUp: '<path d="m5 11 7-7 7 7M12 4v16"/>',
  arrowDown: '<path d="m5 13 7 7 7-7M12 20V4"/>',
  loop: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  shuffle: '<path d="M3 6h3c4 0 6 12 10 12h5"/><path d="m18 15 3 3-3 3"/><path d="M3 18h3c1.5 0 2.5-1.5 3.5-3"/><path d="M14 9c.7-1.4 1.4-3 3-3h4"/><path d="m18 3 3 3-3 3"/>',
  pause: '<path d="M7 5v14M17 5v14"/>',
  play: '<path d="m8 5 11 7-11 7z"/>',
  power: '<path d="M12 3v9M6.3 6.3a8 8 0 1 0 11.4 0"/>',
  wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0M8.5 16a6 6 0 0 1 7 0M12 19h.01"/>',
  wifiOff: '<path d="m3 3 18 18M5 12.55a11 11 0 0 1 3.04-1.75M15.96 10.8A11 11 0 0 1 19 12.55M8.5 16a6 6 0 0 1 2.1-.96M13.4 15.04A6 6 0 0 1 15.5 16M12 19h.01"/>',
  replace: '<path d="M4 7h11a4 4 0 0 1 4 4v1"/><path d="m16 5 3 3-3 3M20 17H9a4 4 0 0 1-4-4v-1"/><path d="m8 19-3-3 3-3"/>',
  location: '<path d="M12 21s7-5.2 7-11a7 7 0 1 0-14 0c0 5.8 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2h6.5A2.5 2.5 0 0 1 21 9.5v8A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5z"/>',
  folderTree: '<path d="M2.5 8A2.5 2.5 0 0 1 5 5.5h4l2 2h7A2.5 2.5 0 0 1 20.5 10v1"/><path d="M2.5 8v9A2.5 2.5 0 0 0 5 19.5h5"/><path d="M13 14h7.5v6H13z"/><path d="M13 16h7.5"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  trashSelected: '<path d="M3 7h11M6 7l1 12h6l1-12M7 7V4h4v3M9 10v5"/><circle cx="18" cy="17" r="4"/><path d="m16.5 17 1 1 2-2"/>',
  store: '<path d="M4 9h16l-1.2-5H5.2L4 9Z"/><path d="M5 9v11h14V9M9 20v-6h6v6M4 9a2 2 0 1 0 4 0 2 2 0 1 0 4 0 2 2 0 1 0 4 0 2 2 0 1 0 4 0"/>',
  users: '<path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20"/><circle cx="10" cy="7" r="3"/><path d="M16 4.5a3 3 0 0 1 0 5.8M17 15h1a3 3 0 0 1 3 3v2"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r=".8"/><circle cx="4.5" cy="12" r=".8"/><circle cx="4.5" cy="18" r=".8"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  brand: '<rect x="3.5" y="4" width="17" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M6 17a3.5 3.5 0 0 1 7 0M14 9h4M14 13h4M14 17h3"/>',
  currency: '<path d="M3 7h18M3 17h18"/><path d="M12 3v18M7.5 10.5c.6-1 1.6-1.5 3-1.5h2.8a2.2 2.2 0 0 1 0 4.4h-2.6a2.2 2.2 0 0 0 0 4.4h2.8c1.2 0 2.2-.5 2.8-1.5"/>'
};

Object.assign(LANGUAGE_TRANSLATIONS.en, {
  'Aplicar mudo': 'Mute video',
  'Remover mudo': 'Unmute video',
  'Retirar da pasta': 'Remove from folder',
  'Arquivos retirados da pasta.': 'Files moved out of the folder.',
  'Alguns arquivos não puderam ser retirados da pasta.': 'Some files could not be moved out of the folder.'
});
Object.assign(LANGUAGE_TRANSLATIONS.es, {
  'Aplicar mudo': 'Silenciar video',
  'Remover mudo': 'Activar sonido del video',
  'Retirar da pasta': 'Sacar de la carpeta',
  'Arquivos retirados da pasta.': 'Archivos sacados de la carpeta.',
  'Alguns arquivos não puderam ser retirados da pasta.': 'No se pudieron sacar algunos archivos de la carpeta.'
});
LANGUAGE_TRANSLATIONS.en['O aplicativo é gerenciado pela empresa principal.'] = 'The app is managed by the parent company.';
LANGUAGE_TRANSLATIONS.es['O aplicativo é gerenciado pela empresa principal.'] = 'La aplicación la administra la empresa principal.';

LANGUAGE_TRANSLATIONS.en["Aguardando a primeira captura do equipamento. Atualize o aplicativo do player se necessário."] = "Waiting for the first device capture. Update the player app if needed.";
LANGUAGE_TRANSLATIONS.es["Aguardando a primeira captura do equipamento. Atualize o aplicativo do player se necessário."] = "Esperando la primera captura del equipo. Actualice la aplicación del reproductor si es necesario.";
LANGUAGE_TRANSLATIONS.en["Aguardando captura"] = "Waiting for capture";
LANGUAGE_TRANSLATIONS.es["Aguardando captura"] = "Esperando captura";
LANGUAGE_TRANSLATIONS.en["Ver captura do equipamento"] = "View device capture";
LANGUAGE_TRANSLATIONS.es["Ver captura do equipamento"] = "Ver captura del equipo";

LANGUAGE_TRANSLATIONS.en['Tela do equipamento ao vivo'] = 'Live device screen';
LANGUAGE_TRANSLATIONS.es['Tela do equipamento ao vivo'] = 'Pantalla del equipo en vivo';
LANGUAGE_TRANSLATIONS.en['Ver tela ao vivo'] = 'View live screen';
LANGUAGE_TRANSLATIONS.es['Ver tela ao vivo'] = 'Ver pantalla en vivo';
LANGUAGE_TRANSLATIONS.en['Tela ao vivo'] = 'Live screen';
LANGUAGE_TRANSLATIONS.es['Tela ao vivo'] = 'Pantalla en vivo';
LANGUAGE_TRANSLATIONS.en['Captura da tela'] = 'Screen snapshot';
LANGUAGE_TRANSLATIONS.es['Captura da tela'] = 'Captura de pantalla';
LANGUAGE_TRANSLATIONS.en['Ver captura da tela'] = 'View screen snapshot';
LANGUAGE_TRANSLATIONS.es['Ver captura da tela'] = 'Ver captura de pantalla';
LANGUAGE_TRANSLATIONS.en['Última captura'] = 'Last capture';
LANGUAGE_TRANSLATIONS.es['Última captura'] = 'Última captura';
LANGUAGE_TRANSLATIONS.en['Atualizada automaticamente a cada 5 min'] = 'Automatically updated every 5 min';
LANGUAGE_TRANSLATIONS.es['Atualizada automaticamente a cada 5 min'] = 'Actualizada automáticamente cada 5 min';
LANGUAGE_TRANSLATIONS.en['Aguardando primeira captura do aparelho (a cada 5 min).'] = 'Waiting for first device snapshot (every 5 min).';
LANGUAGE_TRANSLATIONS.es['Aguardando primeira captura do aparelho (a cada 5 min).'] = 'Esperando la primera captura del equipo (cada 5 min).';
LANGUAGE_TRANSLATIONS.en['Localização aproximada pela rede'] = 'Approximate network location';
LANGUAGE_TRANSLATIONS.es['Localização aproximada pela rede'] = 'Ubicación aproximada de la red';
LANGUAGE_TRANSLATIONS.en['Localização do player'] = 'Player location';
LANGUAGE_TRANSLATIONS.es['Localização do player'] = 'Ubicación del reproductor';
LANGUAGE_TRANSLATIONS.en['Tela desligada'] = 'Screen off';
LANGUAGE_TRANSLATIONS.es['Tela desligada'] = 'Pantalla apagada';

LANGUAGE_TRANSLATIONS.en['Ative sua tela'] = 'Activate your screen';
LANGUAGE_TRANSLATIONS.es['Ative sua tela'] = 'Active su pantalla';

LANGUAGE_TRANSLATIONS.en['Monitor desligado'] = 'Monitor off';
LANGUAGE_TRANSLATIONS.es['Monitor desligado'] = 'Monitor apagado';
LANGUAGE_TRANSLATIONS.en['Estado do monitor indisponível'] = 'Monitor status unavailable';
LANGUAGE_TRANSLATIONS.es['Estado do monitor indisponível'] = 'Estado del monitor no disponible';
[
  ['Localização manual', 'Manual location', 'Ubicación manual'],
  ['Localização GPS', 'GPS location', 'Ubicación GPS'],
  ['Localização de referência', 'Reference location', 'Ubicación de referencia'],
  ['Localização ainda não disponível. Verifique a permissão de localização precisa no aparelho.', 'Location is not available yet. Check precise location permission on the device.', 'La ubicación aún no está disponible. Revise el permiso de ubicación precisa del dispositivo.'],
  ['Imagem de satélite', 'Satellite imagery', 'Imagen satelital'],
  ['Abrir no Google Maps', 'Open in Google Maps', 'Abrir en Google Maps'],
  ['Mapa', 'Map', 'Mapa']
].forEach(([pt, en, es]) => { LANGUAGE_TRANSLATIONS.en[pt] = en; LANGUAGE_TRANSLATIONS.es[pt] = es; });

function companyDisplayInitial(value) {
  const name = String(value || '').trim();
  const display = name.replace(/^(?:\s*\[[^\]]+\])+\s*/u, '');
  return (display.match(/[\p{L}\p{N}]/u)?.[0] || name.match(/[\p{L}\p{N}]/u)?.[0] || '').toLocaleUpperCase();
}

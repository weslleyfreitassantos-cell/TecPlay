const icon = (name, className = 'icon') => `<svg class="${className}${['trash', 'trashSelected'].includes(name) ? ' trash-icon' : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
const escapeHtml = (value) => String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
const date = (value) => value ? new Date(value).toLocaleString(currentLanguage() === 'en' ? 'en-US' : currentLanguage() === 'es' ? 'es-ES' : 'pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const STATUS_LABELS = { ACTIVE: 'Ativo', AUTHORIZED: 'Autorizado', AVAILABLE: 'Disponível', PENDING: 'Pendente', SUSPENDED: 'Suspenso', REVOKED: 'Revogado', EXPIRED: 'Expirado', CANCELLED: 'Cancelado', INACTIVE: 'Inativo', ONLINE: 'Online', OFFLINE: 'Offline', NEVER: 'Nunca comunicou' };
const AUDIT_GROUP_LABELS = { insertions: 'Inserções', updates: 'Alterações', deletions: 'Exclusões e recolhimentos', disablements: 'Suspensões e desativações', activations: 'Ativações e reativações', licenses: 'Licenças', users: 'Usuários e acessos', content: 'Mídia e playlists', personalization: 'Personalização e builds' };
const AUDIT_ACTION_LABELS = { ANDROID_BUILD_PERMISSION_UPDATED: 'Permiss\u00e3o de gera\u00e7\u00e3o do aplicativo atualizada', COMMERCIAL_PROFILE_CREATED: 'Perfil comercial criado', COMMERCIAL_PROFILE_UPDATED: 'Perfil comercial atualizado', COMMERCIAL_PROFILE_DELETED: 'Perfil comercial excluído', AD_CAMPAIGN_CREATED: 'Campanha publicitária criada', AD_CAMPAIGN_DUPLICATED: 'Campanha publicitária duplicada', AD_CAMPAIGN_RENEWED: 'Campanha publicitária renovada', AD_CAMPAIGN_PUBLISHED: 'Campanha publicada nas telas', AD_CAMPAIGN_STATUS_CHANGED: 'Status da campanha alterado', COMMERCIAL_PROPOSAL_CREATED: 'Proposta comercial criada', COMMERCIAL_PROPOSAL_UPDATED: 'Proposta comercial atualizada', COMMERCIAL_PROPOSAL_CONVERTED: 'Proposta convertida em campanha', COMMERCIAL_CONTRACT_CREATED: 'Contrato publicitário cadastrado', COMMERCIAL_CONTRACT_UPDATED: 'Contrato publicitário atualizado', QUEUE_SUBSCRIPTION_UPDATED: 'Assinatura do TecPlay Filas atualizada', CAMPAIGN_APPEARANCE_SAVED: 'Aparência de campanha salva', CAMPAIGN_APPEARANCE_REMOVED: 'Aparência de campanha removida', POWERBI_REPORT_ADDED: 'Relatório do Power BI cadastrado', POWERBI_REPORT_UPDATED: 'Relatório do Power BI alterado', POWERBI_REPORT_REMOVED: 'Relatório do Power BI removido', QUEUE_PANEL_LINK_ISSUED: 'Link do painel de chamada gerado', QUEUE_PANEL_LINK_REVOKED: 'Link do painel de chamada desativado', COMMERCIAL_PROPOSAL_DELETED: 'Proposta comercial excluída', COMMERCIAL_CONTRACT_RENEWED: 'Contrato publicitário renovado', TERMINAL_BULK_PLAYLIST_ASSIGNED: 'Playlist atribuída em lote às telas', AD_MATERIAL_SUBMITTED: 'Material publicitário enviado', AD_MATERIAL_REVIEWED: 'Material publicitário avaliado', AUDIENCE_SENSOR_ENABLED: 'Sensor de audiência ativado', AUDIENCE_SENSOR_DISABLED: 'Sensor de audiência desativado', CONTENT_TEMPLATE_CREATED: 'Template de conteúdo criado', PLAYLIST_BATCH_SCHEDULE_APPLIED: 'Programação em lote aplicada à playlist', PLAYLIST_BATCH_SCHEDULE_CLEARED: 'Programação em lote removida da playlist', LOGIN_TEXTS_UPDATED: 'Textos do login alterados', PLAYLIST_ZONE_FIT_CHANGED: 'Exibição de uma área alterada', TERMINAL_GROUP_SAVED: 'Grupo de telas salvo', TERMINAL_GROUP_DELETED: 'Grupo de telas excluído', PLAYLIST_ITEM_SCHEDULED: 'Agendamento da mídia alterado', PLAYLIST_ITEM_SCHEDULE_UPDATED: 'Agendamento do item alterado', PLAYLIST_ITEM_SCHEDULE_DELETED: 'Agendamento do item removido', MEDIA_ASSET_SCHEDULE_UPDATED: 'Agendamento do arquivo alterado', MEDIA_ASSET_SCHEDULE_DELETED: 'Agendamento do arquivo removido', TECHPLAY_MODULE_RESOURCE_SCHEDULE_UPDATED: 'Agendamento do conteúdo alterado', TECHPLAY_MODULE_RESOURCE_SCHEDULE_DELETED: 'Agendamento do conteúdo removido', ACCESS_LINK_CREATED: 'Link de acesso criado', ACTIVATION_REQUEST_CREATED: 'Pedido de ativação criado', BRANDING_INHERITANCE_CHANGED: 'Identidade visual herdada alterada', BRANDING_INHERITANCE_DISABLED: 'Identidade visual própria', DOMAIN_UPDATED: 'Domínio atualizado', DOMAIN_VERIFIED: 'Domínio verificado', EXTERNAL_CONTENT_FOLDER_CREATED: 'Pasta de fontes criada', EXTERNAL_CONTENT_FOLDER_DELETED: 'Pasta de fontes excluída', EXTERNAL_CONTENT_SOURCE_CREATED: 'Fonte RSS criada', EXTERNAL_CONTENT_SOURCE_DELETED: 'Fonte RSS excluída', EXTERNAL_CONTENT_SOURCE_UPDATED: 'Fonte RSS atualizada', GOOGLE_DRIVE_FOLDER_INSTANCE_REMOVED: 'Pasta do Google Drive removida', GOOGLE_DRIVE_SOURCE_ATTACHED: 'Google Drive adicionado à playlist', GOOGLE_DRIVE_SOURCE_CREATED: 'Google Drive conectado', GOOGLE_DRIVE_SOURCE_DELETED: 'Google Drive desconectado', GOOGLE_DRIVE_SOURCE_DETACHED: 'Google Drive removido da playlist', GOOGLE_DRIVE_SOURCE_PLAYBACK_MODE_UPDATED: 'Modo de exibição do Google Drive alterado', GOOGLE_DRIVE_SOURCE_REORDERED: 'Ordem do Google Drive alterada', GOOGLE_DRIVE_SOURCE_SYNCED: 'Google Drive sincronizado', GOOGLE_DRIVE_SOURCE_UPDATED: 'Google Drive atualizado', GOOGLE_SELF_REGISTRATION: 'Cadastro pelo Google', SELF_REGISTRATION_TRIAL: 'Período de teste', TERMINAL_REACTIVATION: 'Tela reativada', TOTAL_ADJUSTMENT: 'Ajuste do total', TOTAL_LICENSES_UPDATED: 'Total de licenças alterado', TRIAL_ENDED: 'Período de teste encerrado', MEDIA_ASSETS_CLEARED: 'Arquivos removidos', MEDIA_ASSET_ADDED_TO_PLAYLIST: 'Arquivo adicionado à playlist', MEDIA_ASSET_DUPLICATED: 'Arquivo duplicado', MEDIA_ASSET_IMPORTED: 'Arquivo importado', MEDIA_ASSET_MOVED: 'Arquivo movido', MEDIA_ASSET_RENAMED: 'Arquivo renomeado', MEDIA_ASSET_REPLACED: 'Arquivo substituído', MEDIA_FOLDER_CREATED: 'Pasta criada', MEDIA_FOLDER_DELETED: 'Pasta excluída', MEDIA_FOLDER_UPDATED: 'Pasta alterada', MEMBERSHIP_LINKED: 'Usuário vinculado', NEWS_CREATED: 'Notícia criada', NEWS_DELETED: 'Notícia excluída', NEWS_UPDATED: 'Notícia alterada', ORGANIZATION_DELETED: 'Empresa excluída', ORGANIZATION_PERMISSION_CHANGED: 'Permissão da empresa alterada', PLAYLIST_GROUPING_ATTACHED: 'Agrupamento adicionado à playlist', PLAYLIST_GROUPING_DELETED: 'Agrupamento excluído', PLAYLIST_GROUPING_DUPLICATED: 'Agrupamento duplicado', PLAYLIST_GROUPING_UPDATED: 'Agrupamento alterado', TECHPLAY_MODULE_RESOURCE_ATTACHED: 'Conteúdo pronto adicionado à playlist', TECHPLAY_MODULE_RESOURCE_CREATED: 'Conteúdo pronto criado', TECHPLAY_MODULE_RESOURCE_DELETED: 'Conteúdo pronto excluído', TECHPLAY_MODULE_RESOURCE_UPDATED: 'Conteúdo pronto alterado', TECHPLAY_TIKTOK_METADATA_REFRESHED: 'Dados do TikTok atualizados', TECHPLAY_TIKTOK_VIDEO_CREATED: 'Vídeo do TikTok adicionado', TECHPLAY_TIKTOK_VIDEO_DELETED: 'Vídeo do TikTok excluído', TECHPLAY_TIKTOK_VIDEO_REORDERED: 'Ordem dos vídeos do TikTok alterada', TECHPLAY_TIKTOK_VIDEO_UPDATED: 'Vídeo do TikTok alterado', TECHPLAY_YOUTUBE_LIVE_CREATED: 'Transmissão do YouTube adicionada', TECHPLAY_YOUTUBE_LIVE_STOPPED: 'Transmissão do YouTube encerrada', CUSTOMER_CREATED: 'Empresa criada', CUSTOMER_UPDATED: 'Empresa atualizada', CUSTOMER_SUSPENDED: 'Empresa suspensa', CUSTOMER_REACTIVATED: 'Empresa reativada', LICENSE_CREATED: 'Licença criada', LICENSE_ALLOCATED: 'Licença alocada', LICENSE_UNALLOCATED: 'Licença recolhida', LICENSE_SUSPENDED: 'Licença suspensa', LICENSE_REACTIVATED: 'Licença reativada', LICENSE_BULK_SUSPENDED: 'Licenças suspensas em massa', LICENSE_BULK_REACTIVATED: 'Licenças reativadas em massa', LICENSE_BULK_VALIDITY_UPDATED: 'Validade atualizada em massa', LICENSE_VALIDITY_CHANGED: 'Validade das licenças alterada', LICENSE_EXPIRED: 'Licença expirada', MEMBERSHIP_CREATED: 'Usuário criado', MEMBERSHIP_UPDATED: 'Usuário atualizado', ORGANIZATION_CREATED: 'Empresa criada', ORGANIZATION_UPDATED: 'Empresa atualizada', ORGANIZATION_SUSPENDED: 'Empresa suspensa', ORGANIZATION_REACTIVATED: 'Empresa reativada', TERMINAL_CREATED: 'Tela criada', TERMINAL_DEACTIVATED: 'Tela desativada', TERMINAL_REACTIVATED: 'Tela reativada', TERMINAL_LOCATION_UPDATED: 'Localização atualizada', DEVICE_ACTIVATED: 'Tela ativada', DEVICE_REACTIVATED: 'Tela reativada', DEVICE_REPLACED: 'Aparelho substituído', MEDIA_ASSET_UPLOADED: 'Arquivo enviado', MEDIA_ASSET_DELETED: 'Arquivo excluído', PLAYLIST_CREATED: 'Playlist criada', PLAYLIST_UPDATED: 'Playlist atualizada', PLAYLIST_DELETED: 'Playlist excluída', TERMINAL_PLAYLIST_ASSIGNED: 'Playlist atribuída à tela', TERMINAL_PLAYLIST_UNASSIGNED: 'Playlist removida da tela', ENTITLEMENT_ENABLED: 'Módulo habilitado', ENTITLEMENT_DISABLED: 'Módulo desabilitado', PERMISSION_CHANGED: 'Permissão alterada', WHITE_LABEL_UPDATED: 'Personalização atualizada', WHITE_LABEL_ASSET_UPLOADED: 'Asset de marca enviado', WHITE_LABEL_LOGO_BACKGROUND_REMOVED: 'Fundo da logo removido', WHITE_LABEL_LOGO_ORIGINAL_RESTORED: 'Logo original restaurada', WHITE_LABEL_RESTORED_DEFAULT: 'Personalização restaurada', WHITE_LABEL_ASSET_DERIVED: 'Asset derivado gerado', ANDROID_BUILD_QUEUED: 'APK colocado na fila', ANDROID_BUILD_DELETED: 'Build excluído', ANDROID_APK_DOWNLOADED: 'APK baixado', ANDROID_APK_LINK_CREATED: 'Link do APK criado', PLATFORM_SHARED_CONTENT_CREATED: 'Conteúdo compartilhado criado', PLATFORM_SHARED_CONTENT_ARCHIVED: 'Conteúdo compartilhado arquivado', PLATFORM_SHARED_USAGE_REQUESTED: 'Uso de conteúdo compartilhado solicitado', PLATFORM_SHARED_USAGE_APPROVED: 'Uso de conteúdo compartilhado aprovado', PLATFORM_SHARED_USAGE_REJECTED: 'Uso de conteúdo compartilhado recusado', PLATFORM_SHARED_USAGE_ATTACHED: 'Conteúdo compartilhado adicionado à playlist' };
function countLabel(count, singular, plural) { const n = Number(count || 0); return `${n} ${n === 1 ? singular : plural}`; }
function auditActionLabel(action) { if (action === 'TERMINAL_RENAMED') return 'Nome da tela alterado'; if (AUDIT_ACTION_LABELS[action]) return AUDIT_ACTION_LABELS[action]; const text = String(action || '').toLowerCase().replace(/_/g, ' '); return text.charAt(0).toUpperCase() + text.slice(1); }
function auditBadge(action) { return `<span class="badge audit-action-badge">${escapeHtml(auditActionLabel(action))}</span>`; }
function badge(value) { const status = String(value || '—'); const className = ['ACTIVE', 'AUTHORIZED', 'AVAILABLE', 'ONLINE'].includes(status) ? 'badge-active' : ['SUSPENDED', 'PENDING'].includes(status) ? 'badge-suspended' : ['REVOKED', 'EXPIRED', 'CANCELLED', 'INACTIVE', 'OFFLINE'].includes(status) ? 'badge-danger' : ''; return `<span class="badge ${className}">${escapeHtml(STATUS_LABELS[status] || status)}</span>`; }
function detailRow(label, value) { return `<div class="detail-row"><span>${escapeHtml(label)}</span><strong>${value}</strong></div>`; }

const CLIENT_ERROR_MESSAGE = 'Não foi possível concluir esta operação. Tente novamente.';
LANGUAGE_TRANSLATIONS.en[CLIENT_ERROR_MESSAGE] = 'Could not complete this operation. Please try again.';
LANGUAGE_TRANSLATIONS.es[CLIENT_ERROR_MESSAGE] = 'No se pudo completar esta operación. Inténtalo de nuevo.';
LANGUAGE_TRANSLATIONS.en['E-mail ou senha inválidos.'] = 'Invalid email or password.';
LANGUAGE_TRANSLATIONS.es['E-mail ou senha inválidos.'] = 'Correo electrónico o contraseña no válidos.';
const preloadedRequestCache = new Map();
const playlistListViewSnapshots = new Map();
function clearPreloadedRequestCache() { preloadedRequestCache.clear(); playlistListViewSnapshots.clear(); }
function playlistListViewKey(path) { return [state.user?.id || '', state.user?.role || '', state.user?.organizationId || '', path || ''].join(':'); }
function rememberPlaylistListView() {
  const content = document.getElementById('content');
  const view = content?.querySelector(':scope > [data-playlist-list-view]');
  const key = view?.dataset.playlistListKey;
  if (!key) return;
  playlistListViewSnapshots.delete(key);
  playlistListViewSnapshots.set(key, { nodes: [...content.childNodes].map((node) => node.cloneNode(true)), savedAt: Date.now() });
  while (playlistListViewSnapshots.size > 5) playlistListViewSnapshots.delete(playlistListViewSnapshots.keys().next().value);
}
function restorePlaylistListView() {
  if (state.view !== 'playlists' || state.playlistId || state.playlistSection !== 'playlists') return false;
  const content = document.getElementById('content');
  const current = content?.querySelector(':scope > [data-playlist-list-view]');
  const key = current?.dataset.playlistListKey || playlistListViewKey(state.user?.role === 'SUPER_ADMIN' ? `/api/admin/playlists?organizationId=${encodeURIComponent(selectedOperationsCompany()?.id || '')}` : '/api/org/playlists');
  const snapshot = playlistListViewSnapshots.get(key);
  if (!content || !snapshot) return false;
  content.replaceChildren(...snapshot.nodes.map((node) => node.cloneNode(true)));
  content.querySelectorAll('[data-playlist-carousel]').forEach((carousel) => { delete carousel.dataset.carouselBound; });
  content.querySelectorAll('[data-video-thumbnail]').forEach((video) => { delete video.dataset.thumbnailState; delete video.dataset.thumbnailCaptureAttempts; });
  bindPlaylistCarousels?.(content);
  bindVideoThumbnails?.(content);
  applyPlaylistSearch?.();
  finishViewTransition();
  return true;
}
// Keep short-lived navigation data in memory, scoped to the current account.
function navigationCacheScope() {
  return JSON.stringify([state.user?.id || '', state.user?.role || '', state.user?.organizationId || '', dashboardScopeOrganization()]);
}
function isNavigationDataPath(path) {
  return /^\/api\/(?:admin|studio|org|organizations\/[^/]+)\/(?:terminals|activations|playlists|media|customers|summary|analytics)(?:[/?]|$)/.test(path);
}
function requestCached(path) {
  const url = scopedNewsUrl(String(path || ''));
  if (!url) return Promise.reject(new Error(CLIENT_ERROR_MESSAGE));
  const scope = navigationCacheScope();
  const key = JSON.stringify([scope, url]);
  const now = Date.now();
  const cached = preloadedRequestCache.get(key);
  if (cached) {
    // Promote recently used entries for bounded eviction.
    preloadedRequestCache.delete(key);
    preloadedRequestCache.set(key, cached);
    if (cached.pending || cached.expiresAt > now) return cached.promise;
    if (isNavigationDataPath(url) && cached.value !== undefined && now < cached.staleUntil) {
      if (!cached.refreshing) {
        cached.refreshing = true;
        void request(url).then(value => {
          if (preloadedRequestCache.get(key) !== cached) return;
          const changed = JSON.stringify(value) !== JSON.stringify(cached.value);
          cached.value = value;
          cached.promise = Promise.resolve(value);
          cached.expiresAt = Date.now() + 20_000;
          cached.staleUntil = Date.now() + 90_000;
          if (changed) window.dispatchEvent(new CustomEvent('navigation-data-refreshed', { detail: { url, scope } }));
        }).catch(() => {}).finally(() => { cached.refreshing = false; });
      }
      return cached.promise;
    }
    preloadedRequestCache.delete(key);
  }
  const entry = { expiresAt: now + 20_000, staleUntil: now + 90_000, pending: true, promise: null };
  entry.promise = request(url).then(value => {
    entry.value = value;
    entry.pending = false;
    entry.expiresAt = Date.now() + 20_000;
    entry.staleUntil = Date.now() + 90_000;
    return value;
  }).catch(error => {
    if (preloadedRequestCache.get(key) === entry) preloadedRequestCache.delete(key);
    throw error;
  });
  preloadedRequestCache.set(key, entry);
  while (preloadedRequestCache.size > 80) preloadedRequestCache.delete(preloadedRequestCache.keys().next().value);
  return entry.promise;
}
async function request(path, options = {}) {
  path = scopedNewsUrl(path);
  const method = String(options.method || 'GET').toUpperCase();
  if (method !== 'GET') clearPreloadedRequestCache();
  const response = await fetch(path, { credentials: 'same-origin', ...options, headers: tabRequestHeaders({ 'Content-Type': 'application/json', ...(options.headers || {}) }) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.success === false) { const error = new Error(body.code === 'ORGANIZATION_SUSPENDED' ? translateText(body.message) : CLIENT_ERROR_MESSAGE); error.status = response.status; error.code = body.code; error.detail = body.message; throw error; }
  if (method !== 'GET') {
    clearPreloadedRequestCache();
    if (/license-distribution|license-management|\/licenses/.test(path)) window.dispatchEvent(new Event('license-balances-changed'));
  }
  return body;
}
function toast(message, isError = false) {
  if (message === 'Envio cancelado.') return;
  if (!isError && state.organizationId && state.organizationTab === 'white-label') return;
  const node = document.getElementById('toast');
  if (!node) return;
  clearTimeout(toast.timer);
  node.textContent = String(message || '');
  node.classList.toggle('error', Boolean(isError));
  node.classList.remove('hidden');
  node.setAttribute('role', isError ? 'alert' : 'status');
  toast.timer = window.setTimeout(() => {
    node.classList.add('hidden');
    node.textContent = '';
  }, 1800);
}
function setLoading(message) {
  const content = document.getElementById('content');
  if (!content) return;
  if (typeof message === 'string' && message.trim()) currentViewLoadingMessage = message;
  content.setAttribute('aria-busy', 'true');
  content.innerHTML = `<section class="panel view-loading-state" role="status" aria-live="polite"><span class="loading-spinner" aria-hidden="true"></span><span>${escapeHtml(currentViewLoadingMessage)}</span></section>`;
}
function renderViewLoadError(error) {
  const content = document.getElementById('content');
  if (!content) return;
  const message = String(error?.message || 'Não foi possível carregar esta tela.');
  content.innerHTML = `<section class="panel view-load-error" role="alert"><div class="empty"><strong>Não foi possível carregar esta tela.</strong><span>${escapeHtml(message)}</span><button class="btn btn-secondary" type="button" data-action="retry-view">Tentar novamente</button></div></section>`;
}
function prepareViewTransition(message = 'Carregando...') {
  const generation = ++renderViewQueueVersion;
  renderViewGeneration = generation;
  currentViewLoadingMessage = message;
  setLoading(message);
  return generation;
}
function activeViewDataScope() { return [state.user?.id || '', state.user?.role || '', state.user?.organizationId || '', dashboardScopeOrganization()].join(':'); }
function beginViewTransition(message = 'Carregando...') {
  rememberPlaylistListView();
  const content = document.getElementById('content');
  if (!content) return;
  content.setAttribute('aria-busy', 'true');
  const sameScope = content.dataset.viewDataScope === activeViewDataScope();
  if (!content.firstElementChild || !sameScope) {
    setLoading(message);
    return;
  }
  content.classList.add('view-transition-loading');
  if (!content.querySelector(':scope > .view-transition-progress')) content.insertAdjacentHTML('afterbegin', '<div class="view-transition-progress" role="status" aria-label="Carregando próxima área"><span></span></div>');
}
function finishViewTransition() {
  const content = document.getElementById('content');
  if (!content) return;
  content.removeAttribute('aria-busy');
  content.classList.remove('view-transition-loading');
  content.querySelector(':scope > .view-transition-progress')?.remove();
  content.dataset.viewDataScope = activeViewDataScope();
}
function rememberOrganizationList() { if (!state.organizationId) { state.organizationReturnView = state.view === 'customers' || state.view === 'organizations' ? state.view : (state.user?.role === 'SUPER_ADMIN' ? 'customers' : 'organizations'); state.organizationListScrollY = window.scrollY || document.documentElement.scrollTop || 0; } }
function clearOrganizationContext() { resetWhiteLabelLogoDraft(); whiteLabelBuildToken += 1; const returnView = state.organizationReturnView || (state.user?.role === 'SUPER_ADMIN' ? 'customers' : 'organizations'); const scrollY = state.organizationListScrollY || 0; state.organizationId = null; state.organizationName = ''; state.organizationTab = 'summary'; state.organizationReturnView = null; state.organizationListScrollY = 0; state.view = returnView; renderView().then(() => window.requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: 'auto' }))); }
function goToOverview() { resetWhiteLabelLogoDraft(); whiteLabelBuildToken += 1; state.organizationId = null; state.organizationName = ''; state.organizationTab = 'summary'; state.organizationReturnView = null; state.organizationListScrollY = 0; state.playlistId = null; state.playlistOrganizationId = null; state.mediaFolderId = ''; state.programmingExpanded = false; state.contentsExpanded = false; state.youtubeSubnavExpanded = false; state.youtubeMode = 'lives'; state.tiktokSubnavExpanded = false; state.tiktokMode = 'accounts'; state.view = 'overview'; window.scrollTo({ top: 0, behavior: 'auto' }); return renderView().then(() => window.requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'auto' }))); }
function isAppManagedByParent() {
  if (state.user?.role !== 'SUPER_ADMIN') return state.user?.organizationType === 'LINKED';
  const id = state.organizationId || (state.view === 'platform-admin' ? state.platformAdminOrganizationId : '') || selectedOperationsCompany()?.id;
  return Boolean(id && organizationBrandingCache.get(String(id))?.can_generate_app === false);
}
function navItems() {
  const platformOrganization = state.user?.role === 'SUPER_ADMIN' && state.view === 'platform-admin' ? state.platformAdminOrganizationId : null;
  const activeOrganization = state.organizationId || platformOrganization || state.user?.organizationId || state.user?.organizationRootId;
  const canGenerateApp = !isAppManagedByParent();
  if (state.user.role === 'SUPER_ADMIN') return [['overview', 'Dashboard'], ['customers', 'Empresas'], ['terminals', 'Telas'], ['playlists', 'Playlists'], ['audit', 'Auditoria'], ...(canGenerateApp ? [['custom-app', 'Aplicativo Personalizado']] : []), [activeOrganization ? 'tenant-personalization' : 'personalization', 'Personalização'], ...(activeOrganization ? [['domain', 'Domínio'], ['organization-settings', 'Usuários']] : [])];
  const items = [['overview', 'Dashboard'], ['terminals', 'Telas'], ['playlists', 'Playlists']];
  if (state.user?.role === 'TENANT_ADMIN' && state.user.organizationRole === 'ADMIN' && activeOrganization) items.push(...(canGenerateApp ? [['custom-app', 'Aplicativo Personalizado']] : []), ['domain', 'Domínio'], ['tenant-personalization', 'Personalização'], ['organization-settings', 'Usuários']);
  return items;
}
const playlistContentSourceSections = [['files', 'Biblioteca', 'folder'], ['templates', 'Templates', 'personalization'], ['grouping', 'Agrupamento', 'folderTree'], ['shared', 'Compartilhados', 'globe'], ['drive', 'Google Drive', 'drive'], ['news', 'Notícias', 'news'], ['weather', 'Previsão do tempo', 'weather'], ['youtube', 'YouTube', 'youtube'], ['instagram', 'Instagram', 'instagram'], ['music', 'Música / Rádio', 'music'], ['tiktok', 'TikTok', 'tiktok'], ['powerbi', 'Power BI', 'chart'], ['flights', 'Voos', 'flights'], ['championships', 'Campeonatos', 'trophy'], ['clock', 'Hora certa', 'clock']];
const contentNavigationSections = [...playlistContentSourceSections.filter(([section]) => section !== 'frame' && section !== 'rss'), ['external', 'Fontes (RSS)', 'rss']];
// Rodapés ficam na Biblioteca; Templates já está na barra e é posicionado logo após Biblioteca.
if (!contentNavigationSections.some(([s]) => s === 'footer')) contentNavigationSections.splice(2, 0, ['footer', 'Rodapés', 'layout']);
const youtubeSubnavigationSections = [['lives', 'Lives', 'video'], ['devices', 'Telas ativas', 'simulator'], ['shorts', 'Shorts', 'play'], ['playlist', 'Playlist YouTube', 'playlists'], ['download', 'Baixar mídia', 'download'], ['subtitles', 'Adicionar legendas', 'news']];
function contentsSubnavMarkup() {
  const youtubeIndex = contentNavigationSections.findIndex(([section]) => section === 'youtube');
  const tiktokIndex = contentNavigationSections.findIndex(([section]) => section === 'tiktok');
  const renderSection = ([section, sectionLabel, sectionIcon]) => `<button class="nav-subnav-btn ${state.contentSection === section ? 'active' : ''}" data-view="contents" data-content-section="${section}" ${section === 'youtube' ? `data-youtube-parent aria-expanded="${state.youtubeSubnavExpanded ? 'true' : 'false'}"` : ''}${section === 'tiktok' ? `data-tiktok-parent aria-expanded="${state.tiktokSubnavExpanded ? 'true' : 'false'}"` : ''}>${icon(sectionIcon)}<span>${sectionLabel}</span>${section === 'youtube' ? `<span class="nav-subnav-parent-chevron" aria-hidden="true">${state.youtubeSubnavExpanded ? '⌃' : '⌄'}</span>` : ''}${section === 'tiktok' ? `<span class="nav-subnav-parent-chevron" aria-hidden="true">${state.tiktokSubnavExpanded ? '⌃' : '⌄'}</span>` : ''}</button>`;
  const youtubeChildrenClass = state.youtubeSubnavExpanded ? '' : ' is-collapsed';
  const childrenClass = state.tiktokSubnavExpanded ? '' : ' is-collapsed';
  const beforeYouTube = contentNavigationSections.slice(0, youtubeIndex).map(renderSection).join('');
  const betweenYouTubeTikTok = contentNavigationSections.slice(youtubeIndex + 1, tiktokIndex).map(renderSection).join('');
  const afterTikTok = contentNavigationSections.slice(tiktokIndex + 1).map(renderSection).join('');
  const youtubeChildren = `<div class="nav-subnav-children${youtubeChildrenClass}" data-youtube-children role="group" aria-label="Opções do YouTube" aria-hidden="${state.youtubeSubnavExpanded ? 'false' : 'true'}">${youtubeSubnavigationSections.map(([action, label, actionIcon]) => `<button class="nav-subnav-btn nav-subnav-child ${state.youtubeMode === action ? 'active' : ''}" type="button" data-view="contents" data-content-section="youtube" data-youtube-child data-youtube-mode="${action}">${icon(actionIcon)}<span>${label}</span></button>`).join('')}</div>`;
  const children = `<div class="nav-subnav-children${childrenClass}" data-tiktok-children role="group" aria-label="Opções do TikTok" aria-hidden="${state.tiktokSubnavExpanded ? 'false' : 'true'}"><button class="nav-subnav-btn nav-subnav-child ${state.tiktokMode === 'accounts' ? 'active' : ''}" type="button" data-view="contents" data-content-section="tiktok" data-tiktok-child data-tiktok-mode="accounts">${icon('customers')}<span>Conta TikTok</span></button><button class="nav-subnav-btn nav-subnav-child ${state.tiktokMode === 'playlists' ? 'active' : ''}" type="button" data-view="contents" data-content-section="tiktok" data-tiktok-child data-tiktok-mode="playlists">${icon('playlists')}<span>Playlists públicas</span></button></div>`;
   return `<div id="contentsSubnav" class="nav-subnav ${state.youtubeSubnavExpanded ? 'nav-subnav-youtube-expanded' : ''} ${state.tiktokSubnavExpanded ? 'nav-subnav-tiktok-expanded' : ''}" aria-label="Biblioteca de mídias e conteúdos especiais">${beforeYouTube}${renderSection(contentNavigationSections[youtubeIndex])}${youtubeChildren}${betweenYouTubeTikTok}${renderSection(contentNavigationSections[tiktokIndex])}${children}${afterTikTok}</div>`;
}

const contentSourceGroups = [['Arquivos', ['files', 'drive', 'grouping']], ['Conteúdos prontos', ['templates', 'footer', 'news', 'weather', 'flights', 'championships', 'clock']], ['Integrações', ['youtube', 'instagram', 'tiktok', 'powerbi', 'external', 'music']]];
function groupedSourceTabs(sections, button) {
  return contentSourceGroups.map(([title, keys]) => {
    const buttons = keys.map((key) => sections.find(([section]) => section === key)).filter(Boolean).map(button).join('');
    return buttons ? `<span class="content-source-group" role="group" aria-label="${escapeHtml(title)}">${buttons}</span>` : '';
  }).join('');
}
function contentsSourceTabsMarkup() {
  const primaryKeys = ['files', 'templates', 'footer', 'shared', 'news', 'weather', 'drive', 'powerbi'];
  const renderTab = ([section, sourceLabel, iconName]) => {
    const label = section === 'files' ? 'Biblioteca' : sourceLabel;
    const active = state.contentSection === section;
    return `<button type="button" class="content-source-tab${active ? ' active' : ''}" data-view="contents" data-content-section="${escapeHtml(section)}" data-content-source-tab title="${escapeHtml(label)}"${active ? ' aria-current="page"' : ''}>${icon(iconName)}<span>${escapeHtml(label)}</span></button>`;
  };
  const orderedSections = [
    ...primaryKeys.map((key) => contentNavigationSections.find(([section]) => section === key)).filter(Boolean),
    ...contentNavigationSections.filter(([section]) => !primaryKeys.includes(section))
  ];
  return `<nav class="content-source-tabs programming-source-tabs content-source-tabs-clean" data-content-source-tabs aria-label="Fontes da biblioteca de mídias"><div class="playlist-source-tab-list" data-playlist-source-list>${orderedSections.map(renderTab).join('')}</div><details class="playlist-more-sources" data-playlist-more-sources hidden><summary class="content-source-tab playlist-more-sources-trigger" title="Mais fontes"><span>Mais fontes</span><em class="playlist-more-active-tag" data-playlist-more-active hidden></em><span class="playlist-more-caret" aria-hidden="true">▾</span></summary><div class="playlist-more-sources-menu" data-playlist-more-menu></div></details></nav>`;
}

let playlistSourceOverflowObserver = null;
let observedPlaylistSourceNav = null;

function programmingSourceTabsMarkup() {
  const playlistTab = `<button type="button" class="content-source-tab programming-back-tab" data-action="playlist-back" title="Voltar para playlists">${icon('arrowLeft')}<span>Voltar</span></button>`;
  const renderBtn = ([section, sourceLabel, iconName]) => {
    const label = section === 'files' ? 'Imagens e vídeos' : sourceLabel;
    const displayLabel = section === 'files' ? translateText(label) : translateText(label);
    const active = state.playlistLibrarySource === section;
    return `<button type="button" class="content-source-tab${active ? ' active' : ''}" data-playlist-editor-source="${escapeHtml(section)}" title="${escapeHtml(displayLabel)}" aria-label="${escapeHtml(displayLabel)}"${active ? ' aria-current="page"' : ''}>${icon(iconName)}<span${section === 'files' ? ' data-i18n-source="Imagens e vídeos"' : ''}>${escapeHtml(displayLabel)}</span></button>`;
  };
  const primaryKeys = new Set(['files', 'templates', 'grouping', 'shared', 'news', 'weather']);
  const orderedSections = [
    ...playlistContentSourceSections.filter(([section]) => primaryKeys.has(section)),
    ...playlistContentSourceSections.filter(([section]) => !primaryKeys.has(section)),
  ];
  const sourceTabs = orderedSections.map(renderBtn).join('');
  return `<nav class="content-source-tabs programming-source-tabs" aria-label="Navegação e fontes de conteúdo da playlist">${playlistTab}<div class="playlist-source-tab-list" data-playlist-source-list>${sourceTabs}</div><details class="playlist-more-sources" data-playlist-more-sources hidden><summary class="content-source-tab playlist-more-sources-trigger" title="Mais fontes"><span>Mais fontes</span><em class="playlist-more-active-tag" data-playlist-more-active hidden></em><span class="playlist-more-caret" aria-hidden="true">▾</span></summary><div class="playlist-more-sources-menu" data-playlist-more-menu></div></details></nav>`;
}

function syncPlaylistSourceOverflow(nav) {
  const list = nav?.querySelector('[data-playlist-source-list]');
  const more = nav?.querySelector('[data-playlist-more-sources]');
  const menu = nav?.querySelector('[data-playlist-more-menu]');
  if (!list || !more || !menu) return;
  const navWidth = Math.round(nav.getBoundingClientRect().width || nav.clientWidth || 0);
  const totalTabs = list.children.length + menu.children.length;
  const sig = `${navWidth}:${totalTabs}`;
  if (nav.dataset.overflowSig === sig && (more.hasAttribute('open') || menu.children.length > 0)) {
    const activeMenuTab = menu.querySelector('.content-source-tab.active');
    const activeTag = more.querySelector('[data-playlist-more-active]');
    if (activeTag) {
      activeTag.textContent = activeMenuTab?.querySelector('span')?.textContent?.trim() || '';
      activeTag.hidden = !activeMenuTab;
    }
    return;
  }
  const wasOpen = more.hasAttribute('open');

  // Recompute from the full source order so widening the editor restores tabs in place.
  while (menu.firstElementChild) list.append(menu.firstElementChild);
  more.hidden = true;
  more.removeAttribute('open');
  if (list.scrollWidth > list.clientWidth + 1) {
    more.hidden = false;
    while (list.lastElementChild && list.scrollWidth > list.clientWidth + 1) {
      menu.insertBefore(list.lastElementChild, menu.firstElementChild);
    }
    if (wasOpen && menu.children.length > 0) more.setAttribute('open', '');
  }
  nav.dataset.overflowSig = sig;

  const activeMenuTab = menu.querySelector('.content-source-tab.active');
  const activeTag = more.querySelector('[data-playlist-more-active]');
  if (activeTag) {
    activeTag.textContent = activeMenuTab?.querySelector('span')?.textContent?.trim() || '';
    activeTag.hidden = !activeMenuTab;
  }
}

function observePlaylistSourceOverflow(nav) {
  if (!nav) return;
  syncPlaylistSourceOverflow(nav);
  if (!window.ResizeObserver || observedPlaylistSourceNav === nav) return;
  playlistSourceOverflowObserver?.disconnect();
  observedPlaylistSourceNav = nav;
  playlistSourceOverflowObserver = new window.ResizeObserver(() => syncPlaylistSourceOverflow(nav));
  playlistSourceOverflowObserver.observe(nav);
}

function revealActiveContentSourceTab(scope = document) {
  window.requestAnimationFrame(() => {
    const nav = scope.querySelector?.('.content-source-tabs');
    if (nav?.classList.contains('programming-source-tabs')) observePlaylistSourceOverflow(nav);
    const active = nav?.querySelector('.content-source-tab.active');
    if (!nav || !active) return;
    const left = active.offsetLeft;
    const right = left + active.offsetWidth;
    const visibleLeft = nav.scrollLeft;
    const visibleRight = visibleLeft + nav.clientWidth;
    const edge = 14;
    if (left < visibleLeft + edge) nav.scrollTo({ left: Math.max(0, left - edge), behavior: 'smooth' });
    else if (right > visibleRight - edge) nav.scrollTo({ left: right - nav.clientWidth + edge, behavior: 'smooth' });
  });
}

function syncContentsYoutubeSubnav() {
  const subnav = document.getElementById('contentsSubnav');
  if (!subnav) return;
  const expanded = Boolean(state.youtubeSubnavExpanded);
  const parent = subnav.querySelector('[data-youtube-parent]');
  const children = subnav.querySelector('[data-youtube-children]');
  subnav.classList.toggle('nav-subnav-youtube-expanded', expanded);
  parent?.setAttribute('aria-expanded', String(expanded));
  const chevron = parent?.querySelector('.nav-subnav-parent-chevron');
  if (chevron) chevron.textContent = expanded ? '⌃' : '⌄';
  children?.classList.toggle('is-collapsed', !expanded);
  children?.setAttribute('aria-hidden', String(!expanded));
  subnav.querySelectorAll('[data-youtube-child]').forEach((button) => button.classList.toggle('active', button.dataset.youtubeMode === state.youtubeMode));
}

function syncContentsTikTokSubnav() {
  const subnav = document.getElementById('contentsSubnav');
  if (!subnav) return;
  const expanded = Boolean(state.tiktokSubnavExpanded);
  const parent = subnav.querySelector('[data-tiktok-parent]');
  const children = subnav.querySelector('[data-tiktok-children]');
  subnav.classList.toggle('nav-subnav-tiktok-expanded', expanded);
  parent?.setAttribute('aria-expanded', String(expanded));
  const chevron = parent?.querySelector('.nav-subnav-parent-chevron');
  if (chevron) chevron.textContent = expanded ? '⌃' : '⌄';
  children?.classList.toggle('is-collapsed', !expanded);
  children?.setAttribute('aria-hidden', String(!expanded));
  subnav.querySelectorAll('[data-tiktok-child]').forEach((button) => button.classList.toggle('active', button.dataset.tiktokMode === state.tiktokMode));
}
function syncProgrammingYoutubeSubnav() {
  const subnav = document.getElementById('programmingSubnav');
  if (!subnav) return;
  const expanded = Boolean(state.youtubeSubnavExpanded);
  const parent = subnav.querySelector('[data-youtube-parent]');
  const children = subnav.querySelector('[data-youtube-children]');
  subnav.classList.toggle('nav-subnav-youtube-expanded', expanded);
  parent?.setAttribute('aria-expanded', String(expanded));
  const chevron = parent?.querySelector('.nav-subnav-parent-chevron');
  if (chevron) chevron.textContent = expanded ? '⌃' : '⌄';
  children?.classList.toggle('is-collapsed', !expanded);
  children?.setAttribute('aria-hidden', String(!expanded));
  subnav.querySelectorAll('[data-youtube-child]').forEach((button) => button.classList.toggle('active', button.dataset.youtubeMode === state.youtubeMode));
}
function syncProgrammingTikTokSubnav() {
  const subnav = document.getElementById('programmingSubnav');
  if (!subnav) return;
  const expanded = Boolean(state.tiktokSubnavExpanded);
  const parent = subnav.querySelector('[data-tiktok-parent]');
  const children = subnav.querySelector('[data-tiktok-children]');
  subnav.classList.toggle('nav-subnav-tiktok-expanded', expanded);
  parent?.setAttribute('aria-expanded', String(expanded));
  const chevron = parent?.querySelector('.nav-subnav-parent-chevron');
  if (chevron) chevron.textContent = expanded ? '⌃' : '⌄';
  children?.classList.toggle('is-collapsed', !expanded);
  children?.setAttribute('aria-hidden', String(!expanded));
  subnav.querySelectorAll('[data-tiktok-child]').forEach((button) => button.classList.toggle('active', button.dataset.tiktokMode === state.tiktokMode));
}
function syncProgrammingRail() {
  document.getElementById('appShell')?.classList.remove('section-menu-open');
}
function syncProgrammingScroll(section) {
  if (section === 'playlists') {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  const button = [...document.querySelectorAll('[data-playlist-section]')].find((node) => node.dataset.playlistSection === section);
  if (!button) return;
  const sidebar = button.closest('.sidebar');
  if (sidebar && sidebar.scrollHeight > sidebar.clientHeight) {
    const sidebarRect = sidebar.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    const sidebarTop = sidebar.scrollTop + buttonRect.top - sidebarRect.top - Math.max(24, sidebar.clientHeight * 0.32);
    sidebar.scrollTo({ top: Math.max(0, sidebarTop), behavior: 'smooth' });
  }
  if (state.view === 'playlists' && state.playlistId) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  const buttonRect = button.getBoundingClientRect();
  const pageTop = Math.max(0, window.scrollY + buttonRect.top - Math.round(window.innerHeight * 0.32));
  window.scrollTo({ top: pageTop, behavior: 'smooth' });
}
let playlistDragAutoScrollY = 0;
let playlistDragAutoScrollFrame = 0;
function stopPlaylistDragAutoScroll() {
  playlistDragAutoScrollY = 0;
  if (playlistDragAutoScrollFrame) window.cancelAnimationFrame(playlistDragAutoScrollFrame);
  playlistDragAutoScrollFrame = 0;
}
function keepPlaylistDragInViewport(event) {
  const zone = event.target?.closest?.('[data-playlist-dropzone]');
  if (!zone) { stopPlaylistDragAutoScroll(); return; }
  const edge = Math.max(48, Math.min(96, window.innerHeight * .12));
  const distance = event.clientY < edge ? event.clientY - edge : event.clientY > window.innerHeight - edge ? event.clientY - (window.innerHeight - edge) : 0;
  playlistDragAutoScrollY = distance ? Math.sign(distance) * Math.min(24, Math.max(2, Math.ceil(Math.abs(distance) / 7))) : 0;
  if (!playlistDragAutoScrollY) { stopPlaylistDragAutoScroll(); return; }
  if (playlistDragAutoScrollFrame) return;
  const scroll = () => {
    if (!playlistDragAutoScrollY) { playlistDragAutoScrollFrame = 0; return; }
    const before = window.scrollY;
    window.scrollBy(0, playlistDragAutoScrollY);
    if (window.scrollY === before) { playlistDragAutoScrollY = 0; playlistDragAutoScrollFrame = 0; return; }
    playlistDragAutoScrollFrame = window.requestAnimationFrame(scroll);
  };
  playlistDragAutoScrollFrame = window.requestAnimationFrame(scroll);
}
document.addEventListener('dragover', keepPlaylistDragInViewport, true);
document.addEventListener('dragend', stopPlaylistDragAutoScroll, true);
document.addEventListener('drop', stopPlaylistDragAutoScroll, true);
let reportSection = 'plays';
let sidebarFlyoutOpenKey = '';
function setSidebarFlyoutOpenKey(key = '') {
  sidebarFlyoutOpenKey = key;
  const shell = document.getElementById('appShell');
  const collapsed = shell?.classList.contains('sidebar-collapsed') === true;
  shell?.classList.toggle('sidebar-flyout-open', Boolean(key));
  document.querySelectorAll('#mainNav .nav-group[data-nav-group]').forEach(group => {
    const summary = group.querySelector(':scope > .nav-group-toggle');
    if (!summary) return;
    const routeActive = summary.dataset.routeActive === 'true';
    summary.classList.toggle('active', collapsed && key ? group.dataset.navGroup === key : routeActive);
    if (collapsed && !key && group.open) group.open = false;
  });
}
function reportSubnavMarkup() { const contentActive = state.view === 'reports'; return `<div id="reportsSubnav" class="report-subnav" aria-label="Relatórios disponíveis"><button type="button" class="nav-btn ${contentActive ? 'active' : ''}" data-report-section="content" title="Relatório de exibição de conteúdo" aria-label="Relatório de exibição de conteúdo" ${contentActive ? 'aria-current="page"' : ''}>${icon('eye')}<span>Exibição de conteúdo</span></button></div>`; }
function positionCollapsedNavFlyout(group) {
  const anchor = group?.querySelector('.nav-group-toggle')?.getBoundingClientRect();
  const sidebar = group?.closest('.sidebar')?.getBoundingClientRect();
  const menu = group?.querySelector('.nav-group-items');
  if (!anchor || !sidebar || !menu) return;
  const height = Math.min(menu.scrollHeight || 100, window.innerHeight - 24);
  const top = Math.max(12, Math.min(anchor.top, window.innerHeight - height - 12));
  menu.style.setProperty('--nav-flyout-top', `${top}px`);
  menu.style.setProperty('--nav-flyout-left', `${sidebar.right + 2}px`);
}
function sectionMenuMarkup(section) {
  const menus = {
    contents: {
      title: 'Biblioteca',
      description: 'Mídias e conteúdos especiais',
      view: 'contents',
      toggle: 'data-contents-toggle',
      content: contentsSubnavMarkup(),
    },
  };
  const menu = menus[section];
  if (!menu) return '';
  return `<section class="section-menu-panel" aria-label="Menu de ${escapeHtml(menu.title)}"><header class="section-menu-panel-header"><div><strong>${escapeHtml(menu.title)}</strong><small>${escapeHtml(menu.description)}</small></div><button type="button" class="btn btn-ghost icon-btn" data-view="${menu.view}" ${menu.toggle} aria-label="Recolher menu de ${escapeHtml(menu.title)}" title="Recolher menu">${icon('arrowLeft')}</button></header>${menu.content}</section>`;
}
function renderNav() {
  const companyPickerMode = document.getElementById('appShell')?.classList.contains('company-picker-mode');
  const sidebarCollapsed = document.getElementById('appShell')?.classList.contains('sidebar-collapsed');
  const nav = document.getElementById('mainNav');
  const items = navItems().filter(([id]) => !companyPickerMode);
  const groups = companyPickerMode ? [] : [
    ['operations', 'Operação', new Set(['overview', 'organizations', 'store', 'terminals', 'playlists', 'contents', 'install-app'])],
    ['reports', 'Relatórios', new Set(['reports'])],
    ['administration', 'Administração', new Set(['customers', 'audit', 'licenses', 'personalization', 'tenant-personalization', 'custom-app', 'domain', 'organization-settings'])],
  ];
  const renderButton = ([id, label]) => {
    const active = state.view === id;
    const contents = id === 'contents';
    const iconName = id === 'tenant-personalization' ? 'personalization' : id === 'install-app' ? 'download' : id === 'organization-settings' ? 'users' : id;
    const symbol = contents ? 'folder' : iconName;
    const button = `<button type="button" class="nav-btn ${active ? 'active' : ''}" data-view="${id}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" ${active ? 'aria-current="page"' : ''}>${icon(symbol)}<span>${escapeHtml(label)}</span></button>`;
    return button;
  };
  const groupsMarkup = companyPickerMode ? items.map(renderButton).join('') : groups.map(([key, label, ids]) => {
    const groupItems = items.filter(([id]) => ids.has(id));
    if (!groupItems.length && key !== 'reports') return '';
    const open = sidebarCollapsed ? sidebarFlyoutOpenKey === key : state.navGroupExpanded[key] !== false;
    const routeActive = (key === 'reports' && state.view === 'reports') || (key === 'administration' && state.view === 'platform-admin') || groupItems.some(([id]) => state.view === id);
    const active = sidebarCollapsed && sidebarFlyoutOpenKey ? sidebarFlyoutOpenKey === key : routeActive;
    const sectionItems = key === 'reports' ? reportSubnavMarkup() : groupItems.map(renderButton).join('');
    const groupIcon = { operations: 'terminals', reports: 'reports', administration: 'organization-settings' }[key];
    const summary = `<summary class="nav-group-toggle ${active ? 'active' : ''}" data-route-active="${routeActive ? 'true' : 'false'}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"><span class="nav-group-collapsed-icon">${icon(groupIcon)}</span><span class="nav-group-label">${label}</span><svg class="nav-group-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>`;
    return `<details class="nav-group" data-nav-group="${key}" ${open ? 'open' : ''}>${summary}<div class="nav-group-items">${sectionItems}</div></details>`;
  }).join('');
  nav.innerHTML = groupsMarkup;
  nav.querySelectorAll('details[data-nav-group]').forEach(group => group.addEventListener('toggle', () => {
    if (document.querySelector('[data-sidebar-search]')?.value.trim() || group.dataset.searchRestoring === 'true') { delete group.dataset.searchRestoring; return; }
    if (document.getElementById('appShell')?.classList.contains('sidebar-collapsed')) {
      if (!group.open && sidebarFlyoutOpenKey !== group.dataset.navGroup) return;
      if (group.open) {
        setSidebarFlyoutOpenKey(group.dataset.navGroup);
        nav.querySelectorAll('details[data-nav-group][open]').forEach(other => { if (other !== group) other.open = false; });
        positionCollapsedNavFlyout(group);
      } else {
        setSidebarFlyoutOpenKey();
      }
      return;
    }
  }));
  applySidebarMenuSearch();
  syncProgrammingRail();
}

function applySidebarMenuSearch() {
  const input = document.querySelector('[data-sidebar-search]');
  const query = normalizeSearch(input?.value || '');
  const sidebarCollapsed = document.getElementById('appShell')?.classList.contains('sidebar-collapsed') === true;
  document.querySelectorAll('#mainNav .nav-btn').forEach((button) => {
    button.hidden = Boolean(query && !normalizeSearch(button.textContent || '').includes(query));
  });
  document.querySelectorAll('#mainNav .nav-group').forEach((group) => {
    const groupMatch = query && normalizeSearch(group.querySelector('.nav-group-label')?.textContent || '').includes(query);
    const buttons = [...group.querySelectorAll(':scope > .nav-group-items .nav-btn')];
    if (groupMatch) buttons.forEach((button) => { button.hidden = false; });
    const visibleItems = buttons.some((button) => !button.hidden);
    group.hidden = Boolean(query && !visibleItems && !groupMatch);
    if (query && !sidebarCollapsed && !group.hidden) group.open = true;
    if (!query && !sidebarCollapsed) { const previous = state.navGroupExpanded[group.dataset.navGroup] !== false; if (group.open !== previous) { group.dataset.searchRestoring = 'true'; group.open = previous; } }
  });
}

document.querySelector('[data-sidebar-search]')?.addEventListener('input', applySidebarMenuSearch);
let mainNavRouteIntent = 0;
function closeMainNavSections(active = '') {
  state.programmingExpanded = false;
  state.contentsExpanded = false;
  if (active !== 'programming') {
    state.youtubeSubnavExpanded = false;
    state.tiktokSubnavExpanded = false;
  }
}
function clearMainNavPlaylistContext() {
  state.playlistId = null;
  state.playlistOrganizationId = null;
  state.mediaFolderId = '';
}
function prepareMainNavView(view) {
  if (view === 'overview' && state.view !== 'overview') {
    dashboardMapViewState = { center: null, zoom: null };
    dashboardMapShouldFit = true;
  }
  resetWhiteLabelLogoDraft();
  whiteLabelBuildToken += 1;
  state.organizationTab = 'summary';
  state.organizationReturnView = null;
  state.organizationListScrollY = 0;
  clearMainNavPlaylistContext();
  state.view = view;
}
function renderMainNavRoute(intent, message = 'Carregando... ', scrollSection = '') {
  if (intent !== mainNavRouteIntent) return Promise.resolve();
  if (state.view === 'playlists' && state.user?.role === 'SUPER_ADMIN') {
    const company = selectedOperationsCompany();
    state.organizationId = company?.id || null;
    state.organizationName = company?.name || '';
    state.playlistOrganizationId = company?.id || null;
  }
  schedulePrimaryNavigationWarmup();
  if (restorePlaylistListView()) { setHeader(); renderNav(); return Promise.resolve(); }
  return renderViewQueued(message.trim()).then(() => {
    if (intent === mainNavRouteIntent && scrollSection && state.view === 'playlists') syncProgrammingScroll(scrollSection);
  }).catch((error) => {
    if (intent === mainNavRouteIntent) toast(error.message || 'Não foi possível abrir esta tela.', true);
  });
}
async function switchTenantAccountToRoot(intent, pageLabel) {
  const user = state.user;
  if (user?.role !== 'TENANT_ADMIN' || user?.organizationRole !== 'ADMIN') return true;
  const rootId = String(user.organizationRootId || user.organizationId || '');
  if (!rootId) return false;
  if (String(user.organizationId || '') !== rootId) {
    prepareViewTransition(`Abrindo ${pageLabel} da conta…`);
    try {
      const switched = await request('/api/org/switch', { method: 'POST', body: JSON.stringify({ organizationId: rootId }) });
      if (state.user?.id === user.id) state.user = switched.user || state.user;
      state.organizationId = null;
      state.organizationName = '';
      state.organizationTab = 'summary';
    } catch (error) {
      if (intent === mainNavRouteIntent) {
        void renderViewQueued();
        toast(error.message || `Não foi possível abrir ${pageLabel} da conta.`, true);
      }
      return false;
    }
  }
  if (intent !== mainNavRouteIntent) {
    void renderViewQueued();
    return false;
  }
  state.organizationId = null;
  state.organizationName = '';
  state.organizationTab = 'summary';
  return true;
}
async function navigateAppView(button) {
  if (!button || !state.user) return;
  const intent = ++mainNavRouteIntent;
  setSidebarFlyoutOpenKey();

  if (button.dataset.reportSection !== undefined) {
    reportSection = button.dataset.reportSection === 'content' ? 'content' : 'plays';
    closeMainNavSections('reports');
    prepareMainNavView('reports');
    closeMainNavSections('reports');
    void renderMainNavRoute(intent);
    return;
  }

  const contentSection = button.dataset.contentSection;
  if (contentSection !== undefined) {
    if (button.dataset.programmingFiles !== undefined) {
      prepareMainNavView('contents');
      state.contentSection = 'files';
      state.playlistSection = 'files';
      state.playlistLibrarySource = 'files';
      state.mediaFolderId = '';
       closeMainNavSections('contents');
      void renderMainNavRoute(intent, 'Carregando Arquivos…');
      return;
    }
    const isYoutubeParent = button.dataset.youtubeParent !== undefined;
    const isTiktokParent = button.dataset.tiktokParent !== undefined;
    const wasYoutube = isYoutubeParent && state.view === 'contents' && state.contentSection === 'youtube';
    const wasTiktok = isTiktokParent && state.view === 'contents' && state.contentSection === 'tiktok';
    state.view = 'contents';
    state.contentSection = contentSection;
    closeMainNavSections('contents');
    if (isYoutubeParent) {
      state.youtubeSubnavExpanded = wasYoutube ? !state.youtubeSubnavExpanded : true;
      state.tiktokSubnavExpanded = false;
      if (wasYoutube) { renderNav(); return; }
    } else if (isTiktokParent) {
      state.tiktokSubnavExpanded = wasTiktok ? !state.tiktokSubnavExpanded : true;
      state.youtubeSubnavExpanded = false;
      if (wasTiktok) { renderNav(); return; }
    } else {
      state.youtubeSubnavExpanded = button.dataset.youtubeChild !== undefined;
      state.tiktokSubnavExpanded = button.dataset.tiktokChild !== undefined;
      if (button.dataset.youtubeChild !== undefined) state.youtubeMode = youtubeSubnavigationSections.some(([mode]) => mode === button.dataset.youtubeMode) ? button.dataset.youtubeMode : 'lives';
      if (button.dataset.tiktokChild !== undefined) state.tiktokMode = button.dataset.tiktokMode === 'playlists' ? 'playlists' : 'accounts';
    }
    prepareMainNavView('contents');
    state.contentSection = contentSection;
    closeMainNavSections('contents');
    state.youtubeSubnavExpanded = isYoutubeParent || button.dataset.youtubeChild !== undefined;
    state.tiktokSubnavExpanded = isTiktokParent || button.dataset.tiktokChild !== undefined;
    if (button.dataset.youtubeChild !== undefined) state.youtubeMode = youtubeSubnavigationSections.some(([mode]) => mode === button.dataset.youtubeMode) ? button.dataset.youtubeMode : 'lives';
    if (button.dataset.tiktokChild !== undefined) state.tiktokMode = button.dataset.tiktokMode === 'playlists' ? 'playlists' : 'accounts';
    void renderMainNavRoute(intent, 'Carregando Conteúdos…');
    return;
  }

  const playlistSection = button.dataset.playlistSection;
  if (playlistSection !== undefined) {
    if (playlistSection === 'files') {
      prepareMainNavView('contents');
      state.contentSection = 'files';
      state.playlistSection = 'files';
      state.playlistLibrarySource = 'files';
      state.mediaFolderId = '';
       closeMainNavSections('contents');
      void renderMainNavRoute(intent, 'Carregando Arquivos…');
      return;
    }
    if (playlistSection !== 'playlists' && playlistSection !== 'external') return;
    state.view = 'playlists';
    state.playlistSection = playlistSection;
    state.playlistLibrarySource = 'files';
     state.programmingExpanded = false;
    state.contentsExpanded = false;
    state.youtubeSubnavExpanded = false;
    state.tiktokSubnavExpanded = false;
    if (playlistSection === 'playlists') clearMainNavPlaylistContext();
    state.organizationTab = 'summary';
    void renderMainNavRoute(intent, 'Carregando playlists…', playlistSection);
    return;
  }

  const view = button.dataset.view;
  if (!view) return;
  if (view === 'platform-admin' && state.user?.role === 'SUPER_ADMIN') {
    if (state.organizationId) {
      state.platformAdminOrganizationId = state.organizationId;
      state.platformAdminOrganizationName = state.organizationName || '';
    }
    const platformSection = button.dataset.platformAdminSection;
    if (['overview', 'companies', 'domains', 'licenses', 'terminals', 'activations', 'users', 'access', 'audit', 'reports'].includes(platformSection)) state.platformAdminSection = platformSection;
  }
  const superAdminCompany = state.user?.role === 'SUPER_ADMIN' && Boolean(state.organizationId);
  if (['custom-app', 'domain', 'tenant-personalization'].includes(view) && !canAccessTenantCustomApp() && !superAdminCompany && !(view === 'custom-app' && state.user?.role === 'SUPER_ADMIN')) { toast('Selecione uma empresa', true); return; }

  if (view === 'licenses') state.distributionPage=1;
  if (view === 'store' || view === 'licenses') {
    const user = state.user;
    const isAccountOwner = user?.role === 'TENANT_ADMIN' && user?.organizationRole === 'ADMIN' && Boolean(user.organizationRootId || user.organizationId);
    if (view === 'store' && !isAccountOwner && !canAccessTecPlayStore()) { toast('A Loja está disponível para o administrador da conta principal.', true); return; }
    if (isAccountOwner && !await switchTenantAccountToRoot(intent, view === 'store' ? 'a Loja' : 'as Licenças')) return;
    if (intent !== mainNavRouteIntent) return;
    if (view === 'store' && !canAccessTecPlayStore()) { toast('A Loja está disponível para o administrador da conta principal.', true); return; }
  }

  prepareMainNavView(view);
    closeMainNavSections(view === 'contents' ? 'contents' : view === 'reports' ? 'reports' : '');
  if (view === 'organizations') {
    state.organizationId = null;
    state.organizationName = '';
    state.organizationTab = 'summary';
    try { localStorage.removeItem(`tecplay-scoped-organization-${state.user?.id || ''}`); } catch (_) {}
  } else if (view === 'organization-settings') {
    state.organizationId = state.organizationId || state.platformAdminOrganizationId || state.user?.organizationId || state.user?.organizationRootId || '';
    state.organizationName = state.organizationName || state.platformAdminOrganizationName || state.user?.organizationName || '';
    if (!state.organizationId) { toast('Selecione uma empresa para abrir as configurações.', true); return; }
  } else if (view === 'custom-app') {
    if (state.user.role !== 'SUPER_ADMIN') {
      state.organizationId = state.user.organizationId;
      state.organizationName = state.user.organizationName || 'Aplicativo Personalizado';
    }
    state.organizationTab = 'white-label';
    state.organizationReturnView = 'overview';
  } else if (view === 'domain' || view === 'tenant-personalization') {
    if (state.user?.role !== 'SUPER_ADMIN') { state.organizationId = null; state.organizationName = ''; }
    state.organizationTab = 'summary';
  }
  if (view === 'playlists') {
    state.playlistSection = button.dataset.playlistSection || 'playlists';
    state.playlistLibrarySource = state.playlistSection;
  }
  if (view === 'contents') state.contentSection = button.dataset.contentSection || 'files';
  if (view === 'reports') reportSection = reportSection || 'plays';
  void renderMainNavRoute(intent, `Carregando ${translateText(view === 'licenses' ? 'Licenças' : view === 'store' ? 'Loja' : 'tela')}…`);
}
function handleMainNavClick(event) {
  const button = event.target.closest('[data-view], [data-report-section], [data-playlist-section], [data-content-section]');
  if (!button || !event.currentTarget.contains(button) || !state.user) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  void navigateAppView(button);
}
document.getElementById('mainNav')?.addEventListener('click', handleMainNavClick, true);
function warmNavigationData(button) {
  if (!button) return;
  const view = button.dataset.view
    || (button.dataset.reportSection !== undefined ? 'reports' : '')
    || (button.dataset.playlistSection !== undefined ? 'playlists' : '')
    || (button.dataset.contentSection !== undefined ? 'contents' : '');
  if (!view || !state.user) return;
  const admin = state.user.role === 'SUPER_ADMIN';
  const scopedQuery = admin && state.organizationId ? `?organizationId=${encodeURIComponent(state.organizationId)}` : '';
  const warm = (path) => { void requestCached(path).catch(() => {}); };
  if (view === 'overview') {
    warm(admin ? `/api/admin/summary${scopedQuery}` : '/api/studio/summary');
    warm(admin ? `/api/admin/analytics${scopedQuery}` : '/api/studio/analytics');
    void loadDashboardMap(admin).catch(() => {});
  } else if (view === 'terminals' || view === 'activations') {
    const company = admin ? selectedOperationsCompany() : null;
    if (admin && !company) return;
    const query = company ? `?organizationId=${encodeURIComponent(company.id)}` : '';
    warm(admin ? '/api/admin/terminals' + query : '/api/studio/terminals');
    warm(admin ? '/api/admin/activations' + query : '/api/studio/activations');
  } else if (view === 'playlists') {
    const orgId = admin ? (state.organizationId || state.playlistOrganizationId || '') : '';
    warm(admin ? `/api/admin/playlists${orgId ? `?organizationId=${encodeURIComponent(orgId)}` : ''}` : '/api/org/playlists');
  } else if (view === 'contents') {
    if (admin) {
      const orgId = state.organizationId || state.playlistOrganizationId || selectedOperationsCompany()?.id;
      if (!orgId || orgId === 'all') return;
      const base = `/api/organizations/${encodeURIComponent(orgId)}`;
      warm(`${base}/media/folders`);
      warm(`${base}/media`);
    } else {
      warm('/api/org/media/folders');
      warm('/api/org/media');
    }
  } else if (view === 'reports') {
    const reportPath = admin ? '/api/admin/reports/playback' : '/api/studio/reports/playback';
    warm(reportPath);
    if (admin) warm('/api/admin/customers');
  } else if (view === 'install-app') {
    warm('/api/studio/android-builds');
  } else if (view === 'licenses') {
    warm(admin ? '/api/admin/licenses' : canAccessTecPlayStore() ? '/api/org/children' : '/api/studio/licenses/summary');
  }
}
let navigationWarmTimer = 0;
let navigationWarmTarget = null;
document.getElementById('mainNav')?.addEventListener('pointerover', (event) => {
  const button = event.target.closest?.('.nav-btn, .nav-subnav-btn');
  if (!button || button === navigationWarmTarget) return;
  window.clearTimeout(navigationWarmTimer);
  navigationWarmTarget = button;
  navigationWarmTimer = window.setTimeout(() => {
    if (!document.hidden && !navigator.connection?.saveData) warmNavigationData(button);
  }, 180);
}, { passive: true });
document.getElementById('mainNav')?.addEventListener('pointerout', (event) => {
  if (navigationWarmTarget && !navigationWarmTarget.contains(event.relatedTarget)) {
    window.clearTimeout(navigationWarmTimer);
    navigationWarmTarget = null;
  }
}, { passive: true });
document.getElementById('mainNav')?.addEventListener('focusin', (event) => {
  warmNavigationData(event.target.closest?.('.nav-btn, .nav-subnav-btn'));
});
document.getElementById('mainNav')?.addEventListener('pointerdown', (event) => {
  warmNavigationData(event.target.closest?.('.nav-btn, .nav-subnav-btn'));
}, { passive: true });
document.getElementById('mainNav')?.addEventListener('touchstart', (event) => {
  warmNavigationData(event.target.closest?.('.nav-btn, .nav-subnav-btn'));
}, { passive: true });
const playlistSourceTransitionTimers = new WeakMap();
function playPlaylistSourceTransition() {
  const editor = document.querySelector('#content [data-playlist-editor]');
  if (!editor) return;
  const timer = playlistSourceTransitionTimers.get(editor);
  if (timer) clearTimeout(timer);
  editor.classList.remove('is-source-switching');
  void editor.offsetWidth;
  editor.classList.add('is-source-switching');
  playlistSourceTransitionTimers.set(editor, setTimeout(() => {
    editor.classList.remove('is-source-switching');
    playlistSourceTransitionTimers.delete(editor);
  }, 1100));
}

document.getElementById('content')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-content-source-tab], [data-programming-tab], [data-playlist-editor-source]');
  if (!button || !event.currentTarget.contains(button) || !state.user) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (button.dataset.playlistEditorSource !== undefined) {
    if (button.dataset.playlistEditorSource === 'playlists') {
      void navigateAppView(button);
      return;
    }
    const source = button.dataset.playlistEditorSource;
    if (!state.playlistId || (source !== 'files' && !Object.prototype.hasOwnProperty.call(playlistContextualSourceMeta, source))) return;
    button.closest('[data-playlist-more-sources]')?.removeAttribute('open');
    state.playlistLibrarySource = source;
    state.playlistSection = source;
    state.playlistLibrarySearch = '';
    if (source === 'files') state.mediaFolderId = '';
    void refreshPlaylistSourcePreservingDraft().then(playPlaylistSourceTransition).catch((error) => toast(error.message || 'Não foi possível carregar esta fonte.', true));
    return;
  }
  void navigateAppView(button);
});
document.getElementById('content')?.addEventListener('wheel', (event) => {
  const nav = event.target.closest?.('.content-source-tabs');
  if (!nav || nav.scrollWidth <= nav.clientWidth || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
  nav.scrollLeft += event.deltaY;
  event.preventDefault();
}, { passive: false });
// Close the overflow menu when focus or a pointer moves outside it.
document.addEventListener('click', (event) => {
  document.querySelectorAll('[data-playlist-more-sources][open]').forEach((menu) => {
    if (!menu.contains(event.target)) menu.open = false;
  });
}, true);
document.addEventListener('focusin', (event) => {
  document.querySelectorAll('[data-playlist-more-sources][open]').forEach((menu) => {
    if (!menu.contains(event.target)) menu.open = false;
  });
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  const menu = document.querySelector('[data-playlist-more-sources][open]');
  if (!menu) return;
  menu.open = false;
  menu.querySelector('summary')?.focus();
  event.preventDefault();
});
document.addEventListener('click', (event) => {
  if (!sidebarFlyoutOpenKey || document.getElementById('appShell')?.classList.contains('sidebar-collapsed') !== true) return;
  const group = [...document.querySelectorAll('#mainNav .nav-group[data-nav-group]')].find(item => item.dataset.navGroup === sidebarFlyoutOpenKey);
  if (!group || group.contains(event.target)) return;
  setSidebarFlyoutOpenKey();
  group.open = false;
});
function setHeader() { const programmingHeaders = { playlists: ['Playlists', 'Conteúdo e playlists das telas'], files: ['Biblioteca', 'Imagens, vídeos e conteúdos especiais da empresa'], footer: ['Rodapés', 'Modelos prontos e rodapés personalizados para as telas'], grouping: ['Agrupamento', 'Pastas de mídia da empresa para usar nas playlists'], news: ['Notícias', 'Conteúdo informativo para as telas'], external: ['Informações externas', 'Fontes RSS para alimentar as notícias'], weather: ['Previsão do tempo', 'Informações meteorológicas para as telas'], youtube: ['YouTube', 'Conteúdo do YouTube para as telas'], instagram: ['Instagram', 'Fotos, Reels e Stories para as telas'], drive: ['Google Drive', 'Arquivos do Google Drive para as telas'], music: ['Música / Rádio', 'Conteúdo musical para as telas'], tiktok: ['TikTok', 'Conteúdo do TikTok para as telas'], flights: ['Voos', 'Configure as chegadas e partidas aéreas das telas.'], championships: ['Campeonatos', 'Configure os campeonatos que serão exibidos nas telas.'], clock: ['Hora certa', 'Configure a hora certa que será exibida nas telas.'] }; const labels = { overview: ['Visão Geral', 'Analytics e operação de digital signage'], customers: ['Empresas', 'Empresas e administradores'], organizations: ['Empresas', 'Empresas e subempresas do seu escopo'], licenses: ['Licenças', 'Direitos individuais de uso'], terminals: ['Telas', 'Telas e conectividade'], playlists: programmingHeaders[state.playlistSection] || programmingHeaders.playlists, contents: programmingHeaders[state.contentSection] || programmingHeaders.files, news: ['Notícias', 'Conteúdo informativo para as telas'], activations: ['Ativações', 'Solicitações temporárias'], audit: ['Auditoria', 'Histórico de ações administrativas'], personalization: ['Personalização', 'Personalize a identidade visual do Studio.'], 'system-colors': ['Cores internas do sistema', 'Personalize as cores do Studio para os temas claro e escuro.'], reports: ['Relatórios', 'Exibições de conteúdo nos players'] }; const [title, subtitle] = state.view !== 'system-colors' && state.organizationTab === 'white-label' && state.organizationId ? ['Aplicativo / White Label', `${state.organizationName || 'Empresa'} · identidade do aplicativo`] : (labels[state.view] || labels.overview); document.getElementById('pageTitle').textContent = title; document.getElementById('pageSubtitle').textContent = subtitle; document.querySelector('.topbar')?.classList.toggle('overview-clean', state.view === 'overview'); }
const setHeaderBeforeDashboardLabel = setHeader;
setHeader = function setHeaderWithDashboardLabel() { setHeaderBeforeDashboardLabel(); if (state.view === 'overview') document.getElementById('pageTitle').textContent = translateText('Dashboard'); };
function statCard(label, value, tone, symbol) { return `<article class="stat-card tone-${tone}"><div class="stat-icon">${icon(symbol)}<span class="stat-label">${escapeHtml(label)}</span></div><strong class="stat-value">${escapeHtml(value)}</strong></article>`; }

function dashboardMetricCard(label, value, tone, symbol, detail) {
  return `<article class="stat-card tone-${tone} dashboard-stat-card"><div class="dashboard-stat-head"><span class="stat-label">${escapeHtml(label)}</span><span class="dashboard-stat-icon dashboard-stat-icon-${tone}">${icon(symbol)}</span></div><strong class="stat-value">${escapeHtml(value)}</strong><small>${escapeHtml(detail)}</small></article>`;
}

function dashboardOnlineTerminalCount(analytics) {
  if (analytics?.summary && analytics.summary.online_terminals !== undefined) return Number(analytics.summary.online_terminals || 0);
  return (analytics?.organizations || []).reduce((sum, organization) => sum + Number(organization.online_terminals || 0), 0);
}

function dashboardMapPanel(map, totalTerminals) {
  const located = Number(map?.terminals?.length || 0);
  const missing = Math.max(0, Number(totalTerminals || 0) - located);
  return `<section class="panel dashboard-map-card"><div class="panel-header dashboard-map-panel-header"><div class="dashboard-map-heading"><p class="eyebrow">REDE</p><h3>Mapa de telas</h3><small>Telas com coordenadas registradas</small></div><span class="dashboard-map-count">${located} ${located === 1 ? 'tela com localização' : 'telas com localização'}</span></div><div id="terminalMap" class="terminal-map terminal-map-dashboard" data-map-provider="MapLibre GL JS"><div class="map-loading" aria-label="Carregando mapa"></div></div><div class="dashboard-map-footer"><span>${missing} ${missing === 1 ? 'tela sem localização' : 'telas sem localização'}</span><button class="btn btn-ghost" type="button" data-view="terminals">Ver telas</button></div></section>`;
}

function dashboardFleetPanel(analytics) {
  const summary = analytics?.summary || {};
  const total = Math.max(0, Number(summary.terminals || summary.active_terminals || 0));
  const active = Math.min(total, Math.max(0, Number(summary.active_terminals ?? total)));
  const online = Math.min(active, dashboardOnlineTerminalCount(analytics));
  const offline = Math.max(0, active - online);
  const suspended = Math.max(0, total - active);
  const located = Math.min(total, Math.max(0, Number(summary.located_terminals || 0)));
  const missing = Math.max(0, total - located);
  const width = (count) => total ? `${Math.min(100, count / total * 100)}%` : '0%';
  const rows = [
    ['Online', online, 'online', 'ONLINE'],
    ['Offline', offline, 'offline', 'OFFLINE'],
    ['Suspensos', suspended, 'suspended', ''],
  ].map(([label, count, tone, filter]) => filter
    ? `<button type="button" class="dashboard-fleet-row is-clickable" data-action="dashboard-filter-terminals" data-terminal-filter="${filter}"><span><i class="dashboard-fleet-dot is-${tone}"></i>${label}</span><strong>${count}</strong></button>`
    : `<div class="dashboard-fleet-row"><span><i class="dashboard-fleet-dot is-${tone}"></i>${label}</span><strong>${count}</strong></div>`).join('');
  return `<section class="panel dashboard-overview-panel dashboard-fleet-panel"><div class="panel-header"><div><p class="eyebrow">REDE</p><h3>Saúde da frota</h3></div></div><div class="dashboard-fleet-total"><strong>${total}</strong><span>telas cadastradas</span></div><div class="dashboard-fleet-bar" role="img" aria-label="${online} online, ${offline} offline e ${suspended} suspensos"><span class="is-online" style="width:${width(online)}"></span><span class="is-offline" style="width:${width(offline)}"></span><span class="is-suspended" style="width:${width(suspended)}"></span></div><div class="dashboard-fleet-rows">${rows}</div><div class="dashboard-fleet-location"><span>Sem localização</span><strong>${missing}</strong></div><div data-dashboard-alerts aria-live="polite">${dashboardAlertsMarkup()}</div></section>`;
}

function dashboardSetupChecklist({ admin, playlists, onlineTerminals }) {
  if (admin && !dashboardScopeOrganization()) return '';
  // The operational checklist enriches this slot with company readiness.
  return `<div data-dashboard-onboarding-slot data-organization-id="${escapeHtml(dashboardScopeOrganization())}" data-playlists="${playlists}" data-online-terminals="${onlineTerminals}"></div>`;
}

function dashboardQuickActions(admin) {
  const actions = admin
    ? [
      { view: 'customers', icon: 'customers', title: 'Empresas', description: 'Consultar empresas' },
      { view: 'licenses', icon: 'licenses', title: 'Licenças', description: 'Acompanhar uso e disponibilidade' },
      { view: 'terminals', icon: 'terminals', title: 'Telas', description: 'Consultar conexão dos players' },
      { action: 'dashboard-filter-terminals', filter: 'OFFLINE', icon: 'wifiOff', title: 'Ver telas offline', description: 'Filtrar players desconectados' }
    ]
    : [
      { action: 'dashboard-new-playlist', icon: 'plus', title: 'Nova playlist', description: 'Criar uma nova programação agora' },
      { action: 'dashboard-upload-media', icon: 'upload', title: 'Enviar mídia', description: 'Subir imagens e vídeos para a biblioteca' },
      { view: 'terminals', icon: 'terminals', title: 'Telas', description: 'Acompanhar conexão e localização' },
      { view: 'playlists', icon: 'playlists', title: 'Playlists', description: 'Organizar o conteúdo dos players' }
    ];
  const rows = actions.map((item) => `<button class="dashboard-quick-action" type="button"${item.view ? ` data-view="${item.view}"` : ` data-action="${item.action}"`}${item.filter ? ` data-terminal-filter="${item.filter}"` : ''}><span class="dashboard-quick-action-icon">${icon(item.icon)}</span><span><strong>${item.title}</strong><small>${item.description}</small></span></button>`).join('');
  return `<section class="panel dashboard-overview-panel dashboard-quick-panel"><div class="panel-header"><div><p class="eyebrow">ATALHOS</p><h3>Ações rápidas</h3></div></div><div class="dashboard-quick-actions">${rows}</div></section>`;
}
function dashboardStoragePanel(summary) {
  const used = Math.max(0, Number(summary?.storage_used_bytes || 0));
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const unit = used > 0 ? Math.min(units.length - 1, Math.floor(Math.log(used) / Math.log(1024))) : 0;
  const amount = used / Math.pow(1024, unit);
  const formatted = `${Number(amount.toFixed(unit ? 1 : 0))} ${units[unit]}`;
  return `<section class="panel dashboard-overview-panel dashboard-storage-panel"><div class="dashboard-storage-heading"><span class="dashboard-storage-icon">${icon('database')}</span><strong>Armazenamento</strong><span class="dashboard-storage-info" title="Espaço usado pela mídia da empresa">i</span></div><div class="dashboard-storage-total"><strong>${formatted}</strong><span>utilizados</span></div></section>`;
}

let studioBrandingData = null;
let publicBrandingLoadGeneration = 0;
let hostTabBrandingData = (() => {
  try { return JSON.parse(document.getElementById('hostBranding')?.textContent || 'null'); }
  catch (_) { return null; }
})();
let hostTabBrandingPromise = null;
const organizationBrandingCache = new Map();
const organizationBrandingPrefetches = new Map();
function activeBrandingOrganizationId() {
  return String(state.user?.role === 'SUPER_ADMIN' ? state.organizationId || '' : state.user?.organizationId || '');
}
function showCompanyBrandingPending() {
  const name = String(state.organizationName || state.user?.organizationName || '').trim();
  document.querySelectorAll('[data-studio-logo]').forEach(image => {
    image.dataset.brandingGeneration = String(Number(image.dataset.brandingGeneration || 0) + 1);
    image.onload = image.onerror = null;
    image.hidden = true;
    image.removeAttribute('src');
  });
  const fallback = document.querySelector('[data-studio-brand-fallback="studio"]');
  if (fallback) {
    fallback.hidden = false;
    const defaultImage = fallback.querySelector('img');
    if (defaultImage) defaultImage.hidden = true;
    let initial = fallback.querySelector('[data-company-brand-initial]');
    if (!initial) { initial = document.createElement('span'); initial.dataset.companyBrandInitial = ''; fallback.appendChild(initial); }
    initial.textContent = companyDisplayInitial(name) || '•';
    initial.hidden = false;
  }
}
let studioBackgroundDirty = false;
let studioBackgroundPendingFile = null;
let studioBackgroundPendingPreviewUrl = '';
const loginCustomizationState = {
  mode: 'SOLID',
  cardMode: 'TRANSPARENT',
  cardColor: '#E7EDF3',
  systemColor: '#2B6FD6',
  solidColor: '#0A111E',
  pendingImageFile: null,
  pendingImageUrl: '',
  savedImageUrl: '',
  gradientColor: '#101114',
  gradientDirection: 'to right',
  gradientStrength: 0.35,
  dirty: false
};
function resetStudioBackgroundDraft() {
  studioBackgroundDirty = false;
  studioBackgroundPendingFile = null;
  if (studioBackgroundPendingPreviewUrl) URL.revokeObjectURL(studioBackgroundPendingPreviewUrl);
  studioBackgroundPendingPreviewUrl = '';
  loginCustomizationState.pendingImageFile = null;
  loginCustomizationState.pendingImageUrl = '';
  loginCustomizationState.dirty = false;
}
function brandingAssetRequestUrl(url) {
  const value = String(url || '');
  if (/^\/api\/(?:active-branding\/assets\/|studio\/branding\/assets\/|org\/branding\/[^/]+\/assets\/|admin\/organizations\/[^/]+\/studio-branding\/assets\/)/.test(value)) return tabUrl(value);
  return value;
}
async function preloadOrganizationBranding(organizationId, force = false) {
  const id = String(organizationId || '');
  if (!force && organizationBrandingCache.has(id)) return organizationBrandingCache.get(id);
  if (!id || organizationBrandingPrefetches.has(id)) return organizationBrandingPrefetches.get(id);
  const generation = systemWarmGeneration;
  const pending = (async () => {
    try {
      const endpoint = state.user?.role === 'SUPER_ADMIN'
        ? `/api/admin/organizations/${encodeURIComponent(id)}/studio-branding`
        : state.user?.role === 'TENANT_ADMIN' && state.user?.organizationRole === 'ADMIN'
          ? `/api/org/branding/${encodeURIComponent(id)}`
          : `/api/active-branding?org=${encodeURIComponent(id)}`;
      if (!endpoint.startsWith('/api/admin/') && !endpoint.startsWith('/api/org/') && activeBrandingOrganizationId() !== id) return null;
      const data = await request(endpoint);
      const branding = data.branding || {};
      const previous = organizationBrandingCache.get(id);
      if (previous?.version && previous.version === branding.version && (previous.objectUrls?.length || !branding.studio_logo_url)) return previous;
      const objectUrls = [];
      const images = [];
      let avatarImage = null;
      const ownerId = state.user?.id;
      const hadStudioLogo = Boolean(branding.studio_logo_url);
      const loadAsset = async (key, size = null) => {
        const source = brandingAssetRequestUrl(branding[key]);
        if (!source) return;
        const url = new URL(source, window.location.href);
        if (size) url.searchParams.set('size', String(size));
        const response = await fetch(url.href, { credentials: 'same-origin', cache: 'force-cache', headers: tabRequestHeaders() });
        if (!response.ok) throw new Error('Logo indisponível');
        const objectUrl = URL.createObjectURL(await response.blob());
        objectUrls.push(objectUrl);
        const image = new Image();
        image.src = objectUrl;
        try { await image.decode(); } catch (_) {}
        images.push(image);
        if (key === 'studio_logo_url') avatarImage = image;
        branding[key] = objectUrl;
      };
      try {
        await Promise.all([loadAsset('login_logo_url'), loadAsset('studio_logo_url')]);
      } catch (error) {
        objectUrls.forEach(url => URL.revokeObjectURL(url));
        throw error;
      }
      if (previous?.objectUrls?.length) {
        const releasePreviousUrls = () => previous.objectUrls.forEach(url => URL.revokeObjectURL(url));
        if (studioBrandingData === previous) window.setTimeout(() => { if (studioBrandingData !== previous) releasePreviousUrls(); }, 30000);
        else releasePreviousUrls();
      }
      if (generation !== systemWarmGeneration || !state.user) { objectUrls.forEach(url => URL.revokeObjectURL(url)); return null; }
      if (String(state.user?.id) === String(ownerId)) {
        if (avatarImage) rememberCompanyAvatar(id, branding.version, avatarImage);
        else if (!hadStudioLogo) forgetCompanyAvatar(id);
      }
      const entry = { ...branding, objectUrls, images };
      organizationBrandingCache.set(id, entry);
      if (String(state.organizationId || state.user?.organizationId || '') === id) syncActiveCompanySwitcherAvatar(entry);
      return entry;
    } catch (_) { return null; }
    finally { if (generation === systemWarmGeneration) organizationBrandingPrefetches.delete(id); }
  })();
  organizationBrandingPrefetches.set(id, pending);
  return pending;
}
function applyFavicon(branding = {}) {
  const fallbackUrl = branding.host_tenant
    ? 'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%221%22%20height=%221%22/%3E'
    : '/techplay-favicon.png?v=20261211-brand-default';
  if (branding?.favicon) {
    const link = document.getElementById('siteFavicon') || document.querySelector('link[rel~="icon"]');
    if (link) { link.href = branding.favicon; link.type = 'image/png'; link.sizes = '512x512'; }
    if (branding.site_title) document.title = branding.site_title;
    return;
  }
  let faviconUrl = brandingAssetRequestUrl(branding.favicon_url) || fallbackUrl;
  const brandVersion = String(branding.version || branding.site_title || 'tecplay');
  const isPreloaded = /^(?:blob:|data:)/.test(faviconUrl);
  if (!isPreloaded) faviconUrl += `${faviconUrl.includes('?') ? '&' : '?'}brand=${encodeURIComponent(brandVersion)}`;
  document.querySelectorAll('link[rel~="icon"]').forEach(node => node.remove());
  [16, 32, 48, 64, 96, 128, 180, 192, 256, 384, 512].forEach(size => {
    const sizedLink = document.createElement('link');
    sizedLink.rel = 'icon';
    sizedLink.type = faviconUrl.startsWith('data:image/svg') ? 'image/svg+xml' : 'image/png';
    sizedLink.sizes = `${size}x${size}`;
    sizedLink.href = isPreloaded ? faviconUrl : `${faviconUrl}${faviconUrl.includes('?') ? '&' : '?'}size=${size}`;
    sizedLink.dataset.companyFaviconSize = String(size);
    if (size === 32) sizedLink.id = 'siteFavicon';
    document.head.appendChild(sizedLink);
  });
  document.title = branding.site_title || 'Sistema';
}
function applyPublicLoginBranding(branding, { updateTabIdentity = true, organizationId = '' } = {}) {
  studioBrandingData = branding || {};
  if (updateTabIdentity) applyFavicon(studioBrandingData);
  if (typeof applyLoginTexts === 'function') applyLoginTexts(studioBrandingData);
  const studioPrimary = studioBrandingData.studio_primary_color || '#2B6FD6';
  loginCustomizationState.systemColor = studioPrimary;
  document.documentElement.style.setProperty('--studio-primary', studioPrimary);
  const sources = {
    login: [brandingAssetRequestUrl(studioBrandingData.studio_logo_url), brandingAssetRequestUrl(studioBrandingData.login_logo_url)],
    studio: [brandingAssetRequestUrl(studioBrandingData.studio_logo_url), brandingAssetRequestUrl(studioBrandingData.login_logo_url)]
  };
  Object.entries(sources).forEach(([kind, candidates]) => {
    const image = document.querySelector(`[data-studio-logo="${kind}"]`);
    const fallback = document.querySelector(`[data-studio-brand-fallback="${kind}"]`);
    if (!image || !fallback) return;
    const defaultImage = fallback.querySelector('img');
    if (defaultImage) defaultImage.hidden = false;
    [...fallback.children].forEach(child => { if (!child.hasAttribute('data-company-brand-initial')) child.hidden = false; });
    const initial = fallback.querySelector('[data-company-brand-initial]');
    if (initial) initial.hidden = true;
    const generation = Number(image.dataset.brandingGeneration || 0) + 1;
    image.dataset.brandingGeneration = String(generation);
    const validSources = [...new Set(candidates.filter(Boolean))];
    let sourceIndex = 0;
    const showCandidate = () => {
      if (image.dataset.brandingGeneration !== String(generation)) return;
      const source = validSources[sourceIndex];
      if (!source) {
        image.removeAttribute('src');
        image.hidden = true;
        fallback.hidden = false;
        if (organizationId || studioBrandingData.host_tenant) {
          if (defaultImage) defaultImage.hidden = true;
          let label = fallback.querySelector('[data-company-brand-initial]');
          if (!label) { label = document.createElement('span'); label.dataset.companyBrandInitial = ''; fallback.appendChild(label); }
          label.textContent = studioBrandingData.host_tenant && !organizationId
            ? String(studioBrandingData.organization_name || studioBrandingData.site_title || '')
            : String(state.organizationName || state.user?.organizationName || '').trim().charAt(0).toUpperCase() || '•';
          if (studioBrandingData.host_tenant && !organizationId) {
            [...fallback.children].forEach(child => { if (child !== label) child.hidden = true; });
          }
          label.hidden = false;
        }
        return;
      }
      image.dataset.tenantTintSource = source;
      image.dataset.tenantTintReady = '';
      image.dataset.tenantTinted = '';
      image.dataset.tenantTintColor = '';
      image.hidden = false;
      fallback.hidden = true;
      image.onload = () => {
        if (image.dataset.brandingGeneration !== String(generation) || kind !== 'studio') return;
        // Saved assets already contain the server's authorized color treatment.
        tintTenantPreviewImage(image, false, '', true);
      };
      image.src = source;
    };
    image.onerror = () => {
      if (image.dataset.brandingGeneration !== String(generation)) return;
      sourceIndex += 1;
      showCandidate();
    };
    showCandidate();
  });
  const loginScreen = document.getElementById('loginScreen');
  if (loginScreen) {
    const languagePicker = loginScreen.querySelector('.login-language-tools');
    if (languagePicker) languagePicker.hidden = studioBrandingData.show_login_language_picker === false;
    const background = studioBrandingData.login_background || {};
    loginScreen.dataset.studioBackgroundMode = background.mode || 'SOLID';
    loginScreen.style.cssText = studioBackgroundStyle(background);
    loginScreen.style.setProperty('--login-card-color', studioBrandingData.login_card_color || '#E7EDF3');
    loginScreen.style.setProperty('--login-card-text', studioContrastColor(studioBrandingData.login_card_color || '#E7EDF3'));
    loginScreen.dataset.loginCardMode = studioBrandingData.login_card_mode === 'SOLID' ? 'SOLID' : 'TRANSPARENT';
  }
}
function applyCompanyStudioBranding(branding, organizationId = activeBrandingOrganizationId()) {
  if (organizationId !== activeBrandingOrganizationId()) return;
  applyPublicLoginBranding(branding, { updateTabIdentity: false, organizationId });
}
async function loadHostTabBranding(force = false) {
  if (hostTabBrandingData && !force) return hostTabBrandingData;
  if (!hostTabBrandingPromise) {
    hostTabBrandingPromise = request('/api/public/branding', { cache: 'no-store' }).then(data => {
      hostTabBrandingData = data.branding || {};
      return hostTabBrandingData;
    }).finally(() => { hostTabBrandingPromise = null; });
  }
  return hostTabBrandingPromise;
}
let displayedBrandingOrganizationId = '';
function prepareCompanyBranding(id) {
  const cached = organizationBrandingCache.get(id);
  if (cached) {
    applyCompanyStudioBranding(cached, id);
    displayedBrandingOrganizationId = id;
  } else if (displayedBrandingOrganizationId !== id) {
    showCompanyBrandingPending();
    const saved = typeof readCompanyAvatar === 'function' ? readCompanyAvatar(id) : null;
    const image = document.querySelector('[data-studio-logo="studio"]');
    const fallback = document.querySelector('[data-studio-brand-fallback="studio"]');
    if (saved?.src && image && fallback) {
      const generation = image.dataset.brandingGeneration;
      image.onload = () => {
        if (image.dataset.brandingGeneration !== generation || activeBrandingOrganizationId() !== id) return;
        image.hidden = false;
        fallback.hidden = true;
      };
      image.src = saved.src;
    }
    displayedBrandingOrganizationId = id;
  }
}
let companyBrandingRetryTimer = null;
async function loadPublicBranding(attempt = 0) {
  window.clearTimeout(companyBrandingRetryTimer);
  const generation = ++publicBrandingLoadGeneration;
  const id = activeBrandingOrganizationId();
  if (id) {
    prepareCompanyBranding(id);
    const branding = await preloadOrganizationBranding(id, true);
    if (generation === publicBrandingLoadGeneration && activeBrandingOrganizationId() === id && branding) {
      applyCompanyStudioBranding(branding, id);
      displayedBrandingOrganizationId = id;
    } else if (!branding && generation === publicBrandingLoadGeneration && activeBrandingOrganizationId() === id && attempt < 5) {
      companyBrandingRetryTimer = window.setTimeout(() => {
        if (activeBrandingOrganizationId() === id) void loadPublicBranding(attempt + 1);
      }, Math.min(1500 * (attempt + 1), 10000));
    }
  } else {
    try {
      const branding = await loadHostTabBranding();
      if (generation === publicBrandingLoadGeneration && !activeBrandingOrganizationId() && branding) {
        applyCompanyStudioBranding(branding, '');
        displayedBrandingOrganizationId = '';
      }
    } catch (_) {}
  }
  return studioBrandingData || {};
}
function studioBrandingStatus(item) { if (item[`${item.kind}_logo_active_variant`] === 'TRANSPARENT') return 'Processada'; if (item[`${item.kind}_logo_transparency_status`] === 'NATIVE') return 'Transparência preservada'; if (item[`${item.kind}_logo_active_variant`] === 'ORIGINAL') return 'Original'; return 'Padrão TecPlay'; }
function brandingPreviewUrl(url) { const value = String(url || ''); return (value.startsWith('/api/studio/branding/assets/') || /^\/api\/admin\/organizations\/[^/]+\/studio-branding\/assets\//.test(value)) && !/[?&]tab=/.test(value) ? tabUrl(value) : value; }
function studioBrandingCard(kind, label, description, branding) {
  const prefix = `${kind}_logo`;
  const source = branding[`${prefix}_url`];
  const previewSource = brandingPreviewUrl(source);
  const status = studioBrandingStatus({ ...branding, kind });
  const hasOriginal = branding[`${prefix}_has_original`];
  const hasProcessed = branding[`${prefix}_has_processed`];
  const active = branding[`${prefix}_active_variant`] || 'DEFAULT';
  // A prévia é uma miniatura de onde a logo aparece de verdade: a tela de entrada ou o menu do painel.
  const logo = `<span class="brand-mock-logo"><img data-studio-branding-preview src="${escapeHtml(previewSource || '')}" alt="${escapeHtml(label)}"${previewSource ? '' : ' hidden'}><strong data-studio-branding-preview-fallback${previewSource ? ' hidden' : ''}>${icon('play')}TecPlay</strong></span>`;
  const preview = kind === 'login'
    ? `<div class="studio-branding-mock brand-mock-login" aria-label="Como a logo aparece na tela de entrada"><div class="brand-mock-card">${logo}<b>Entre na sua conta</b><i></i><i></i><em>Entrar</em></div></div>`
    : `<div class="studio-branding-mock brand-mock-menu" aria-label="Como a logo aparece no menu do painel"><aside>${logo}<span class="is-on">Dashboard</span><span>Telas</span><span>Playlists</span></aside><div class="brand-mock-page"><b>Visão Geral</b><i></i><i></i></div></div>`;
  return `<article class="panel studio-branding-card" data-studio-branding-card="${kind}"><div class="panel-header"><div><h3>${escapeHtml(label)}</h3><small>${escapeHtml(description)}</small></div><span class="badge">${escapeHtml(status)}</span></div>${preview}<div class="studio-branding-state muted-copy">${active === 'DEFAULT' ? 'Usando a identidade padrão do TecPlay.' : hasProcessed ? 'Imagem processada disponível; a original continua preservada.' : 'Imagem original preservada.'}</div><div class="actions studio-branding-actions"><label class="btn btn-primary">${source ? 'Trocar logo' : 'Adicionar logo'}<input type="file" data-studio-branding-upload="${kind}" accept="image/png,image/jpeg,image/webp" hidden></label>${hasProcessed ? `<button class="btn btn-secondary" type="button" data-action="studio-branding-remove-background" data-kind="${kind}">Remover fundo</button>` : ''}${hasOriginal ? `<button class="btn btn-ghost" type="button" data-action="studio-branding-use-original" data-kind="${kind}">Usar original</button>` : ''}<button class="btn btn-secondary" type="button" data-action="studio-branding-save" data-kind="${kind}" data-variant="${active === 'TRANSPARENT' ? 'TRANSPARENT' : 'ORIGINAL'}">Salvar logo</button></div></article>`;
}
function studioHexToRgb(value) { const match = String(value || '').match(/^#([0-9A-F]{6})$/i); if (!match) return [10, 17, 30]; return [0, 1, 2].map(index => parseInt(match[1].slice(index * 2, index * 2 + 2), 16)); }
function studioContrastColor(value) { return colorContrastForeground(value, ['#152535', '#F7FAFC']); }
function systemMenuColorControl() {
  const color = systemPaletteDraft?.sharedMenu || (document.documentElement.dataset.theme === 'light' ? '#14324B' : '#171717');
  return `<div class="system-menu-color-setting"><label class="system-palette-color-field system-menu-color-field"><span><strong>${icon('layout')} Cor do menu e da barra superior</strong><small>A mesma cor aparece na barra lateral e na barra superior nos temas claro e escuro.</small></span><span class="system-palette-color-input"><input type="color" aria-label="Cor do menu e da barra superior" data-system-menu-color value="${escapeHtml(color)}"><input class="wl-hex-input" type="text" data-system-menu-color-hex value="${escapeHtml(color)}" maxlength="7" inputmode="text" aria-label="Código hexadecimal do menu e da barra superior"></span></label><button class="btn btn-ghost" type="button" data-action="system-menu-color-reset">Usar cor padrão</button></div>`;
}
function studioBackgroundStyle(background = {}) {
  const mode = background.mode || background.login_background_mode || 'SOLID';
  const color = /^#[0-9A-F]{6}$/i.test(background.color || '') ? background.color : '#0A111E';
  const color2 = /^#[0-9A-F]{6}$/i.test(background.color2 || '') ? background.color2 : '#101114';
  const direction = ['to right', 'to left', 'to bottom', 'to top', '45deg', '90deg', '135deg', '180deg'].includes(background.direction) ? background.direction : 'to right';
  const opacity = Math.max(0, Math.min(1, Number(background.overlay_opacity ?? 0.35) || 0));
  const imageUrl = brandingPreviewUrl(background.image_url);
  const cssImageUrl = imageUrl ? imageUrl.replace(/["\\\n\r\f]/g, character => `\\${character}`) : '';
  const image = cssImageUrl ? `url("${cssImageUrl}")` : '';
  const [r2, g2, b2] = studioHexToRgb(color2);
  const gradient = `linear-gradient(${direction}, rgba(${r2},${g2},${b2},0) 0%, rgba(${r2},${g2},${b2},${Math.min(1, opacity * 0.2)}) 38%, rgba(${r2},${g2},${b2},${Math.min(1, opacity * 0.72)}) 72%, rgba(${r2},${g2},${b2},${opacity}) 100%)`;
  const layers = mode === 'IMAGE_GRADIENT' && image ? `${gradient}, ${image}` : mode === 'IMAGE' && image ? image : '';
  return `background-color:${color};${layers ? `background-image:${layers};` : ''}background-size:cover;background-position:center;background-repeat:no-repeat;`;
}
function systemLogoControl(branding = {}, scope = 'studio', inherited = false) {
  const prefix = scope === 'tenant' ? 'tenant' : 'studio';
  const source = branding.studio_logo_url || branding.login_logo_url;
  const processed = Boolean(branding.studio_logo_has_processed);
  const original = Boolean(branding.studio_logo_has_original);
  const variant = branding.studio_logo_active_variant === 'TRANSPARENT' ? 'TRANSPARENT' : 'ORIGINAL';
  return `<fieldset class="system-logo-control" ${inherited ? 'disabled' : ''} data-${prefix}-branding-card="studio"><div><strong>${translateText('Logo do sistema')}</strong><small>${translateText('Usada no login e no menu do Studio.')}</small></div><div class="actions"><label class="btn btn-secondary">${translateText(source ? 'Trocar logo' : 'Adicionar logo')}<input type="file" data-${prefix}-branding-upload="studio" accept="image/png,image/jpeg,image/webp" hidden></label>${processed ? `<button class="btn btn-ghost" type="button" data-action="${prefix}-branding-remove-background" data-kind="studio">${translateText('Remover fundo')}</button>` : ''}${original ? `<button class="btn btn-ghost" type="button" data-action="${prefix}-branding-use-original" data-kind="studio">${translateText('Usar original')}</button><button class="btn btn-secondary" type="button" data-action="${prefix}-branding-save" data-kind="studio" data-variant="${variant}">${translateText('Salvar logo')}</button>` : ''}</div><span class="studio-branding-state" aria-live="polite"></span></fieldset>`;
}
function systemInternalColorCard(branding = {}, scope = 'tenant', inherited = false) {
  const color = systemPaletteDraft?.sharedBackground || (document.documentElement.dataset.theme === 'light' ? '#F2F7FA' : '#081522');
  const active = Boolean(systemPaletteDraft?.sharedBackground);
  return `<section class="panel system-internal-color-card"><div class="panel-header"><div><h3>Cores do sistema</h3><small>Logo, botões, fundo e menu do painel.</small></div></div><div class="system-internal-color-body"><label for="system-internal-color">Cor de base da interface</label><div class="wl-color-control"><input id="system-internal-color" type="color" data-system-internal-color value="${escapeHtml(color)}"><code data-system-internal-color-value>${escapeHtml(color)}</code></div><p class="muted-copy">A prévia muda na hora. Essa cor vale nos temas sem paleta própria; quando um tema claro ou escuro tiver cores específicas ativadas, elas prevalecem.</p>${systemMenuColorControl()}<div class="system-internal-color-preview ${active ? 'is-active' : ''}" data-system-internal-preview style="--system-internal-preview-color:${escapeHtml(color)}"><span></span><span></span><span></span><span></span><small>${active ? 'Cor interna aplicada' : 'Padrão do tema atual'}</small></div><div class="actions"><button class="btn btn-secondary" type="button" data-action="system-internal-color-reset">Usar fundo padrão do tema</button><button class="btn btn-primary" type="button" data-action="system-internal-color-save">Salvar cor interna</button><span class="muted-copy" data-system-internal-color-state>Alterações salvas.</span></div></div></section>`;
}
function studioBackgroundCard(branding, previewExtra = '') {
  const background = branding.login_background || {};
  const mode = background.mode || branding.login_background_mode || 'SOLID';
  const color = background.color || branding.login_background_color || '#0A111E';
  const color2 = background.color2 || branding.login_background_color2 || '#101114';
  const direction = background.direction || branding.login_background_direction || 'to right';
  const opacity = Number(background.overlay_opacity ?? branding.login_background_overlay_opacity ?? 0.35);
  const cardMode = branding.login_card_mode === 'SOLID' ? 'SOLID' : 'TRANSPARENT';
  const cardColor = branding.login_card_color || '#E7EDF3';
  const logoUrl = brandingPreviewUrl(branding.studio_logo_url) || brandingPreviewUrl(branding.login_logo_url);
  const logo = logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Logo do login">` : '<strong>TecPlay</strong>';
  const imageStatus = branding.login_background_has_image ? 'Imagem salva; escolha outra para substituir.' : 'Nenhuma imagem selecionada.';
  const backgroundImageUrl = brandingPreviewUrl(background.image_url);
  const previewStyle = `${studioBackgroundStyle(background)}--studio-preview-card-color:${escapeHtml(cardColor)};--studio-preview-card-text:${studioContrastColor(cardColor)};`;
  const previewLanguages = `<div class="studio-login-preview-languages" aria-label="Idiomas disponíveis" ${branding.show_login_language_picker === false ? 'hidden' : ''}><span class="language-flag flag-pt" title="Português"></span><span class="language-flag flag-en" title="English"></span><span class="language-flag flag-es" title="Español"></span></div>`;
  const previewCard = `<div class="studio-login-preview-card" data-studio-preview-card>${previewLanguages}<div class="studio-login-preview-brand">${logo}</div><h4>Entre na sua conta</h4><p ${loginMessageForDisplay(branding.login_message) ? '' : 'hidden'}>${escapeHtml(loginMessageForDisplay(branding.login_message))}</p><label>E-mail</label><span class="studio-login-preview-input">seuemail@empresa.com</span><label>Senha</label><span class="studio-login-preview-input"></span><b class="studio-login-preview-submit">↪&nbsp; Entrar</b><div class="studio-login-preview-divider"><span>ou</span></div><span class="studio-login-preview-google"><strong>G</strong> Continuar com Google</span><small class="studio-login-preview-social-note">Entre ou crie sua conta com Google.</small><a class="studio-login-preview-forgot">Esqueci minha senha</a><footer>Não tem uma conta? <strong>Criar conta</strong></footer></div>`;
  const preview = device => `<div class="studio-login-device studio-login-device-${device}"><strong>${device === 'desktop' ? 'Desktop' : 'Mobile'}</strong><div class="studio-login-preview-screen" data-studio-login-preview data-studio-preview-zoom="${device}" role="button" tabindex="0" aria-label="${escapeHtml(translateText('Abrir prévia ampliada'))}" data-login-card-mode="${cardMode}" data-image-url="${escapeHtml(backgroundImageUrl)}" style="${previewStyle}">${previewCard}</div></div>`;
  return `<div class="studio-login-customization"><article class="panel studio-branding-card studio-background-card" data-studio-background-card><div class="panel-header"><div><h3>Personalização da tela de login</h3><small>Configure a aparência do cartão de acesso sem depender do tema interno do sistema.</small></div><span class="badge">${cardMode === 'TRANSPARENT' ? 'Transparente' : 'Cor personalizada'}</span></div><div class="studio-login-editor-layout"><div class="studio-login-editor-controls"><section class="studio-login-card-settings"><h4>Cartão de login</h4><label class="studio-login-transparent-toggle"><input type="checkbox" data-studio-login-card-transparent ${cardMode === 'TRANSPARENT' ? 'checked' : ''}><span><strong>Fundo transparente</strong><small>Usar o efeito de vidro do tema escuro, independente do tema escolhido no sistema.</small></span></label></section><section class="studio-login-background-settings"><h4>Fundo da tela</h4><div class="field"><label for="studio-background-mode">Tipo de fundo</label><select id="studio-background-mode" data-studio-background-mode><option value="SOLID" ${mode === 'SOLID' ? 'selected' : ''}>Cor sólida</option><option value="IMAGE" ${mode === 'IMAGE' ? 'selected' : ''}>Imagem</option><option value="IMAGE_GRADIENT" ${mode === 'IMAGE_GRADIENT' ? 'selected' : ''}>Imagem + degradê</option></select></div><div class="studio-background-image-field"><div class="field"><label>Imagem de fundo</label><div class="studio-background-image-actions"><label class="btn btn-secondary studio-background-upload"><span data-studio-background-upload-label>${branding.login_background_has_image ? 'Trocar imagem' : 'Selecionar imagem'}</span><input type="file" data-studio-background-upload accept="image/png,image/jpeg,image/webp" hidden></label>${branding.login_background_has_image ? '<button class="btn btn-danger" type="button" data-action="studio-background-remove">Excluir imagem</button>' : ''}</div><small class="muted-copy" data-studio-background-file-name>${imageStatus}</small><small class="muted-copy">Imagens grandes são ajustadas automaticamente sem distorção.</small></div></div><section class="studio-login-colors"><h4>Cores</h4><div class="studio-login-color-grid" data-studio-login-color-grid><div class="studio-background-fields" data-studio-background-fields="SOLID IMAGE IMAGE_GRADIENT"><div class="field"><label for="studio-background-color">Cor do fundo do login</label><div class="wl-color-control"><input id="studio-background-color" type="color" data-studio-background-color value="${escapeHtml(color)}"><input class="wl-hex-input" type="text" data-studio-background-hex value="${escapeHtml(color)}" maxlength="7" inputmode="text" aria-label="HEX do fundo do login"></div></div></div><div class="field studio-login-card-color-field" data-studio-login-card-color-fields><label for="studio-login-card-color">Cor do cartão</label><div class="wl-color-control"><input id="studio-login-card-color" type="color" data-studio-login-card-color value="${escapeHtml(cardColor)}"><input class="wl-hex-input" type="text" data-studio-login-card-hex value="${escapeHtml(cardColor)}" maxlength="7" inputmode="text" aria-label="HEX da cor do cartão de login"></div></div></div></section><div class="studio-background-fields" data-studio-background-fields="IMAGE_GRADIENT"><div class="split-grid"><div class="field"><label for="studio-background-color2">Cor do degradê</label><div class="wl-color-control"><input id="studio-background-color2" type="color" data-studio-background-color2 value="${escapeHtml(color2)}"><input class="wl-hex-input" type="text" data-studio-background-hex2 value="${escapeHtml(color2)}" maxlength="7" inputmode="text" aria-label="HEX da cor do degradê"></div></div><div class="field"><label for="studio-background-direction">Direção</label><select id="studio-background-direction" data-studio-background-direction>${[{ value: 'to right', label: 'Esquerda → direita' }, { value: 'to left', label: 'Direita → esquerda' }, { value: 'to bottom', label: 'Cima → baixo' }, { value: 'to top', label: 'Baixo → cima' }, { value: '45deg', label: 'Diagonal ↘' }, { value: '135deg', label: 'Diagonal ↙' }, { value: '90deg', label: 'Vertical' }, { value: '180deg', label: 'Vertical invertido' }].map(option => `<option value="${option.value}" ${direction === option.value ? 'selected' : ''}>${option.label}</option>`).join('')}</select></div></div><div class="field"><label for="studio-background-opacity">Intensidade: <output data-studio-background-opacity-value>${Math.round(opacity * 100)}%</output></label><input id="studio-background-opacity" type="range" min="0" max="1" step="0.05" value="${escapeHtml(opacity)}" data-studio-background-opacity></div></div></section></div><section class="studio-login-preview-column" tabindex="0" aria-label="Pré-visualização e identidade do sistema"><div class="studio-login-preview-heading"><div><h4>Pré-visualização</h4><p>A imagem de fundo, a logo e a opção do cartão aparecem como no login.</p></div></div><div class="studio-login-device-previews">${preview('desktop')}${preview('mobile')}</div>${previewExtra}</section></div></article><footer class="studio-login-save-footer"><div class="studio-background-state muted-copy" data-studio-background-dirty-state>Sem alterações não salvas.</div><div class="actions studio-branding-actions"><button class="btn btn-primary" type="button" data-action="studio-background-save" disabled>Salvar personalização</button></div></footer></div>`;
}
async function loadPersonalizationView() {
  resetStudioBackgroundDraft();
  const data = await requestCached('/api/admin/studio-branding');
  const branding = data.branding || {};
  studioBrandingData = { ...(studioBrandingData || {}), ...branding };
  const background = branding.login_background || {};
  loginCustomizationState.mode = background.mode || branding.login_background_mode || 'SOLID';
  loginCustomizationState.systemColor = branding.studio_primary_color || '#2B6FD6';
  loginCustomizationState.cardMode = branding.login_card_mode === 'SOLID' ? 'SOLID' : 'TRANSPARENT';
  loginCustomizationState.cardColor = branding.login_card_color || '#E7EDF3';
  loginCustomizationState.solidColor = background.color || branding.login_background_color || '#0A111E';
  loginCustomizationState.gradientColor = background.color2 || branding.login_background_color2 || '#101114';
  loginCustomizationState.gradientDirection = background.direction || branding.login_background_direction || 'to right';
  loginCustomizationState.gradientStrength = Number(background.overlay_opacity ?? branding.login_background_overlay_opacity ?? 0.35);
  loginCustomizationState.savedImageUrl = background.image_url || '';
  return `<div class="view-header"><div><h2>Personalização</h2><p>Personalize a identidade visual do Studio.</p></div></div><p class="wl-intro">Estas imagens pertencem ao Studio/web e são independentes do aplicativo Android personalizado de cada empresa.</p><section class="studio-branding-grid">${studioBackgroundCard(branding, `<section class="tenant-brand-identity"><div class="tenant-brand-identity-heading"><h4>Identidade do sistema</h4></div>${systemLogoControl(branding, 'studio')}</section>`)}</section>${systemInternalColorCard(branding, 'studio')}`;
}

async function loadSystemColorsView() {
  const endpoint = state.user?.role === 'TENANT_ADMIN' ? '/api/studio/system-palette' : '/api/admin/studio-system-palette';
  const data = await request(endpoint);
  activeSystemPalette = normalizedSystemPalette(data.palette);
  systemPaletteDraft = structuredClone(activeSystemPalette);
  applySystemPaletteForTheme();
  const scopeLabel = state.user?.role === 'TENANT_ADMIN'
    ? `Configuração da empresa ${escapeHtml(state.user.organizationName || 'ativa')}.`
    : 'Configuração global do TecPlay.';
  return `<div class="view-header"><div><h2>Cores internas do sistema</h2><p>${translateText('Escolha uma paleta pronta, personalize as cinco cores do painel e ajuste o tamanho da fonte.')}</p></div><button class="btn btn-ghost" type="button" data-action="system-colors-back">Voltar</button></div><section class="panel system-internal-color-card" data-system-colors-panel><div class="panel-header"><div><h3>Cores do sistema</h3><small>${scopeLabel} ${translateText('Botões, fundo, menu, empresa ativa e tamanho da fonte. A tela de login não muda.')}</small></div></div><div class="system-internal-color-body"></div></section>`;
}

let dashboardWidgetData = { analytics: null, map: null, mapNeedsRefresh: true };
const dashboardScopeSnapshots = new Map();
const dashboardMapRequests = new Map();
let dashboardRenderedScope = null;
function dashboardScopeOrganization() {
  return state.user?.role === 'SUPER_ADMIN'
    ? selectedOperationsCompany()?.id || state.organizationId || state.platformAdminOrganizationId || state.user?.organizationId || ''
    : state.user?.organizationId || '';
}
function dashboardScopeKey() {
  return JSON.stringify([state.user?.id || '', state.user?.role || '',
    state.user?.organizationId || '', dashboardScopeOrganization()]);
}
function dashboardScopeSnapshot(key) {
  if (!dashboardScopeSnapshots.has(key)) {
    dashboardScopeSnapshots.set(key, {});
    if (dashboardScopeSnapshots.size > 20) dashboardScopeSnapshots.delete(dashboardScopeSnapshots.keys().next().value);
  }
  return dashboardScopeSnapshots.get(key);
}
let dashboardMapViewState = { center: null, zoom: null };
let dashboardMapShouldFit = true;
let dashboardMapInstance = null;
let dashboardMapRoot = null;
const dashboardMapWarmups = new Map();
const dashboardMapWarmupInstances = new Map();
let dashboardMapStyleWarmup = null;
const dashboardMapDefaultCenter = [-54.5, -14.2];
function dashboardMapStyleUrl() { return window.TECPLAY_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty'; }
function preloadDashboardMapStyle() {
  if (dashboardMapStyleWarmup) return dashboardMapStyleWarmup;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 4000);
  dashboardMapStyleWarmup = fetch(dashboardMapStyleUrl(), { mode: 'cors', credentials: 'same-origin', cache: 'force-cache', signal: controller.signal })
    .then((response) => {
      if (!response.ok) throw new Error('Não foi possível carregar o estilo do mapa.');
      return response.json();
    })
    .catch(() => { dashboardMapStyleWarmup = null; return null; })
    .finally(() => window.clearTimeout(timeout));
  return dashboardMapStyleWarmup;
}
function dashboardMapCamera(points = []) {
  const valid = points.filter(p => p.latitude != null && p.longitude != null &&
    Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude)) &&
    Math.abs(Number(p.latitude)) <= 90 && Math.abs(Number(p.longitude)) <= 180);
  const brazil = { center: dashboardMapDefaultCenter, zoom: 3.15, bounds: [[-74.2, -34.1], [-34.6, 5.5]], maxZoom: 5 };
  if (!valid.length) return brazil;
  const states = new Set(valid.map(p => p.location_state_code).filter(Boolean));
  const cities = new Set(valid.map(p => p.location_city_code).filter(Boolean));
  const lngs = valid.map(p => Number(p.longitude)), lats = valid.map(p => Number(p.latitude));
  const west = Math.min(...lngs), east = Math.max(...lngs), south = Math.min(...lats), north = Math.max(...lats);
  if (states.size > 1 || (states.size && valid.some(p => !p.location_state_code))) return brazil;
  // City-scale framing is based on the spread of the registered points.
  const lat = (south + north) / 2, lng = (west + east) / 2;
  const spreadKm = Math.hypot((east - west) * 111.32 * Math.cos(lat * Math.PI / 180), (north - south) * 111.32);
  if (!states.size && spreadKm > 35) return brazil;
  const city = cities.size === 1 && valid.every(p => p.location_city_code) || (!cities.size && spreadKm <= 35);
  return { center: [lng, lat], zoom: city ? 12 : 7, bounds: [[west, south], [east, north]], maxZoom: city ? 12 : 8 };
}
function dashboardMapWarmupTarget(points = []) {
  const camera = dashboardMapCamera(points);
  const { center, zoom } = camera;
  return { center, zoom, key: JSON.stringify([camera.bounds, camera.maxZoom]) };
}
function preloadDashboardMap(points = [], preferredCenter = null) {
  const { center, zoom, key } = dashboardMapWarmupTarget(points, preferredCenter);
  if (dashboardMapWarmupInstances.has(key)) return Promise.resolve(true);
  if (dashboardMapWarmups.has(key)) return dashboardMapWarmups.get(key);
  const warmup = Promise.all([ensureDashboardMapLibrary(), preloadDashboardMapStyle()]).then(() => new Promise((resolve) => {
    if (!window.maplibregl) { resolve(false); return; }
    const host = document.createElement('div');
    host.id = 'terminalMapWarmup';
    host.className = 'terminal-map terminal-map-dashboard';
    host.setAttribute('aria-hidden', 'true');
    Object.assign(host.style, { position: 'fixed', left: '-10000px', top: '0', width: '720px', height: '480px', opacity: '0', pointerEvents: 'none' });
    document.body.appendChild(host);
    let map = null;
    let finished = false;
    const finish = (loaded) => {
      if (finished) return;
      finished = true;
      if (loaded && map) {
        dashboardMapWarmupInstances.set(key, { map, root: host });
      } else {
        try { map?.remove(); } catch (_) {}
        host.remove();
      }
      resolve(loaded);
    };
    try {
      map = new window.maplibregl.Map({ container: host, style: dashboardMapStyleUrl(), center, zoom, minZoom: 2, maxZoom: 18, interactive: false, attributionControl: true });
      map.fitBounds(dashboardMapCamera(points).bounds, { padding: 44, maxZoom: dashboardMapCamera(points).maxZoom, duration: 0 });
      map.once('load', () => finish(true));
      window.setTimeout(() => finish(false), 6000);
    } catch (_) {
      finish(false);
    }
  })).catch(() => false).finally(() => {
    if (!dashboardMapWarmupInstances.has(key)) dashboardMapWarmups.delete(key);
  });
  dashboardMapWarmups.set(key, warmup);
  return warmup;
}
function takeDashboardMapWarmup(points = [], preferredCenter = null) {
  const { key } = dashboardMapWarmupTarget(points, preferredCenter);
  const warmup = dashboardMapWarmupInstances.get(key);
  if (!warmup) return null;
  dashboardMapWarmupInstances.delete(key);
  return warmup;
}
function preloadLoginMap() {
  const mapData = state.user
    ? loadDashboardMap(state.user.role === 'SUPER_ADMIN').catch(() => null)
    : Promise.resolve(null);
  return Promise.all([ensureDashboardMapLibrary(), preloadDashboardMapStyle(), mapData])
    .then(([, , map]) => preloadDashboardMap(map?.terminals || []))
    .catch(() => false);
}
let dashboardTerminalMarkers = [];
function clearDashboardTerminalMarkers() {
  dashboardTerminalMarkers.forEach(marker => marker.remove());
  dashboardTerminalMarkers = [];
}
function renderDashboardTerminalMarkers(map, points) {
  clearDashboardTerminalMarkers();
  // Group nearby pins in screen space, keeping each pin at its real coordinates.
  const groups = [];
  const grid = new Map();
  const size = 36;
  const ordered = points.filter(p => p.latitude != null && p.longitude != null && Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude))).sort((a, b) => String(a.id || a.name).localeCompare(String(b.id || b.name)));
  ordered.forEach(point => {
    const lng = Number(point.longitude), lat = Number(point.latitude);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
    const pos = map.project([lng, lat]);
    const gx = Math.floor(pos.x / size), gy = Math.floor(pos.y / size);
    let group;
    for (let x = gx - 1; x <= gx + 1 && !group; x++) for (let y = gy - 1; y <= gy + 1 && !group; y++) {
      group = (grid.get(x + ':' + y) || []).find(g => Math.hypot(g.pos.x - pos.x, g.pos.y - pos.y) < size);
    }
    if (!group) {
      group = { pos, points: [] };
      groups.push(group);
      const key = gx + ':' + gy;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(group);
    }
    group.points.push(point);
  });
  groups.forEach(group => group.points.forEach((point, index) => {
    const online = point.connection_status === 'ONLINE';
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'dashboard-terminal-marker' + (online ? ' is-online' : ' is-offline') +
      (point.location_precision === 'REFERENCE' ? ' is-reference' : '');
    element.title = point.name;
    element.setAttribute('aria-label', point.name);
    element.innerHTML = `<svg viewBox="0 0 32 42" aria-hidden="true" focusable="false"><path d="M16 40C13 34 2 23 2 15a14 14 0 1 1 28 0c0 8-11 19-14 25Z" fill="currentColor" stroke="#162332" stroke-width="1.5" stroke-linejoin="round"/><circle cx="16" cy="15" r="6" fill="#fff" stroke="#162332" stroke-width="1.2"/></svg>`;
    const label = point.location_precision === 'REFERENCE' && point.device_location_method === 'IP' ? translateText('Localização aproximada pela rede') : point.location_label || translateText('Localização do player');
    const html = '<strong>' + escapeHtml(point.name) + '</strong><br>' + escapeHtml(point.organization_name || '') +
      '<br>' + escapeHtml(label) + '<br>' + escapeHtml(translateText(online ? 'Online' : 'Offline'));
    const count = group.points.length;
    const angle = count === 2 ? index * Math.PI : 2 * Math.PI * index / count;
    const radius = count === 2 ? 19 : Math.max(24, 36 * count / (2 * Math.PI));
    const offset = count > 1 ? [Math.round(Math.cos(angle) * radius), Math.round(Math.sin(angle) * radius)] : [0, 0];
    dashboardTerminalMarkers.push(new window.maplibregl.Marker({ element, anchor: 'bottom', offset })
      .setLngLat([Number(point.longitude), Number(point.latitude)])
      .setPopup(new window.maplibregl.Popup({ offset: 36 }).setHTML(html)).addTo(map));
  }));
}
function disposeDashboardMap() { clearDashboardTerminalMarkers(); try { dashboardMapInstance?.remove(); } catch (_) {} dashboardMapInstance = null; dashboardMapRoot = null; }
function invalidateDashboardMap() { disposeDashboardMap(); dashboardWidgetData.mapNeedsRefresh = true; dashboardMapShouldFit = true; }
function resetDashboardMapState() { disposeDashboardMap(); dashboardWidgetData.map = null; dashboardWidgetData.mapNeedsRefresh = true; dashboardMapViewState = { center: null, zoom: null }; dashboardMapShouldFit = true; }
function enableDashboardMapInteractions(map) { map?.scrollZoom?.enable?.(); map?.dragPan?.enable?.(); map?.doubleClickZoom?.enable?.(); map?.touchZoomRotate?.enable?.(); }
async function loadDashboardMap(admin, refresh = false) {
  const scope = dashboardScopeKey();
  const snapshot = dashboardScopeSnapshot(scope);
  if (!refresh && snapshot.map) {
    dashboardWidgetData.map = snapshot.map;
    dashboardWidgetData.mapNeedsRefresh = false;
    return snapshot.map;
  }
  const organizationId = dashboardScopeOrganization();
  const endpoint = admin ? `/api/admin/terminal-map${organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : ''}` : '/api/studio/terminal-map';
  if (!dashboardMapRequests.has(scope)) {
    const pending = request(endpoint, { cache: 'no-store' }).then(map => {
      snapshot.map = map;
      return map;
    }).finally(() => dashboardMapRequests.delete(scope));
    dashboardMapRequests.set(scope, pending);
  }
  const map = await dashboardMapRequests.get(scope);
  if (scope === dashboardScopeKey()) {
    dashboardWidgetData.map = map;
    dashboardWidgetData.mapNeedsRefresh = false;
    dashboardMapShouldFit = true;
  }
  return map;
}
let dashboardMapPollInFlight = false;
window.setInterval(async () => {
  if (document.hidden || state.view !== 'overview' || !state.user || dashboardMapPollInFlight || !document.getElementById('terminalMap')) return;
  dashboardMapPollInFlight = true;
  const scope = dashboardScopeKey();
  const organizationId = dashboardScopeOrganization();
  try {
    const endpoint = state.user.role === 'SUPER_ADMIN'
      ? `/api/admin/terminal-map${organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : ''}`
      : '/api/studio/terminal-map';
    const fresh = await request(endpoint, { cache: 'no-store' });
    if (state.view !== 'overview' || dashboardScopeKey() !== scope || !dashboardWidgetData.map ||
        JSON.stringify(fresh) === JSON.stringify(dashboardWidgetData.map)) return;
    const positions = value => JSON.stringify((value?.terminals || []).map(p => [p.id, p.latitude, p.longitude]));
    const samePositions = positions(fresh) === positions(dashboardWidgetData.map);
    const markerData = value => JSON.stringify((value?.terminals || []).map(p => [p.id, p.name, p.organization_name, p.location_label, p.location_precision, p.device_location_method, p.connection_status]));
    const sameMarkers = markerData(fresh) === markerData(dashboardWidgetData.map);
    dashboardWidgetData.map = fresh;
    dashboardScopeSnapshot(dashboardScopeKey()).map = fresh;
    if (samePositions && dashboardMapInstance && window.maplibregl) {
      if (!sameMarkers) renderDashboardTerminalMarkers(dashboardMapInstance, fresh.terminals || []);
      return;
    }
    disposeDashboardMap();
    dashboardMapShouldFit = !dashboardMapViewState.center;
    const panel = document.getElementById('terminalMap')?.closest('.dashboard-map-card');
    if (panel) {
      const total = Number(dashboardWidgetData.analytics?.summary?.terminals ?? dashboardWidgetData.analytics?.summary?.total_terminals ?? fresh.terminals.length);
      panel.outerHTML = dashboardMapPanel(fresh, total);
    }
    initDashboardWidgets();
  } catch (_) {} finally { dashboardMapPollInFlight = false; }
}, 30000);
function renderDashboard(data, analytics, map, admin) {
  const s = analytics?.summary || data.summary || {};
  const totalTerminals = Math.max(0, Number(s.terminals ?? s.total_terminals ?? data.summary?.total_terminals ?? data.summary?.active_terminals ?? 0));
  const onlineTerminals = dashboardOnlineTerminalCount(analytics);
  const licenses = Math.max(0, Number(data.summary?.total_licenses ?? s.licenses ?? 0));
  const usedLicenses = Math.max(0, Number(data.summary?.used_licenses ?? s.used_licenses ?? 0));
  const availableLicenses = Math.max(0, Number(data.summary?.available_licenses ?? s.available_licenses ?? 0));
  const playlists = Math.max(0, Number(s.playlists ?? data.summary?.total_playlists ?? 0));
  const subtitle = admin ? 'Resumo da operação de empresas, licenças e telas.' : `Operação da empresa ${escapeHtml(data.customer?.name || '')}`;
  const cards = admin
    ? `${dashboardMetricCard('Empresas ativas', Number(data.summary?.active_customers || 0), 'green', 'customers', `${Number(data.summary?.suspended_customers || 0)} ${Number(data.summary?.suspended_customers || 0) === 1 ? 'suspenso' : 'suspensos'}`)}${dashboardMetricCard('Licenças contratadas', licenses, 'blue', 'licenses', `${availableLicenses} disponíveis`)}${dashboardMetricCard('Licenças utilizadas', usedLicenses, 'purple', 'usedLicenses', 'Em telas ativas')}${dashboardMetricCard('Telas online', onlineTerminals, 'amber', 'terminals', `${totalTerminals} ${totalTerminals === 1 ? 'cadastrada' : 'cadastradas'}`)}`
    : `${dashboardMetricCard('Licenças contratadas', licenses, 'blue', 'licenses', `${availableLicenses} disponíveis`)}${dashboardMetricCard('Licenças utilizadas', usedLicenses, 'purple', 'usedLicenses', 'Em telas ativas')}${dashboardMetricCard('Telas online', onlineTerminals, 'green', 'terminals', `${totalTerminals} ${totalTerminals === 1 ? 'cadastrada' : 'cadastradas'}`)}${dashboardMetricCard('Playlists', playlists, 'amber', 'playlists', 'Prontas para editar e publicar')}`;
  const chartOrganizations = analytics?.organizations?.length ? analytics.organizations : [{ name: data.customer?.name || 'Minha empresa', licenses, used_licenses: usedLicenses }];
  const adminChart = admin && chartOrganizations.length > 1 ? dashboardLicenseComparison(chartOrganizations) : '';
  const accountChart = !admin && canAccessTecPlayStore()
    ? `<div data-dashboard-license-comparison>${dashboardLicenseDistributionStatus(dashboardScopeSnapshot(dashboardScopeKey()))}</div>` : '';
  const rail = `${dashboardStoragePanel(data.summary, admin)}${dashboardFleetPanel(analytics)}${dashboardQuickActions(admin)}`;
  return `<div class="view-header dashboard-overview-header"><div><h2>Visão Geral</h2><p>${subtitle}</p></div></div><div class="cards dashboard-cards ${admin ? 'dashboard-cards-admin' : 'dashboard-cards-tenant'}">${cards}</div>${dashboardSetupChecklist({ admin, playlists, totalTerminals, onlineTerminals })}<div class="dashboard-stack">${dashboardMapPanel(map, totalTerminals)}<aside class="dashboard-overview-rail">${rail}</aside></div>${adminChart}${accountChart}`;
}
function dashboardLicenseDistributionMarkup(companies) {
  if (!Array.isArray(companies) || !companies.length) return '';
  return dashboardLicenseComparison(companies.map(company => ({
    name: company.name, licenses: Number(company.total || 0), used_licenses: Number(company.used || 0),
    available_licenses: Number(company.available || 0)
  })));
}
function dashboardLicenseDistributionStatus(snapshot) {
  if (snapshot.licenseCompanies?.length) return dashboardLicenseDistributionMarkup(snapshot.licenseCompanies);
  const text = value => escapeHtml(translateText(value));
  return snapshot.licenseError
    ? `<section class="panel"><p>${text('Não foi possível carregar a distribuição de licenças.')}</p><button type="button" class="btn btn-ghost" data-dashboard-license-retry>${text('Tentar novamente')}</button></section>`
    : `<section class="panel"><p>${text('Carregando distribuição de licenças…')}</p></section>`;
}
function refreshDashboardLicenseDistribution(scope, snapshot) {
  if (!canAccessTecPlayStore() || snapshot.licensePending || Date.now() - (snapshot.licenseUpdatedAt || 0) < 15000) return;
  snapshot.licensePending = true;
  void request('/api/studio/dashboard-license-distribution', { cache: 'no-store' }).then(data => {
    snapshot.licenseCompanies = data.companies || [];
    snapshot.licenseError = false;
    snapshot.licenseUpdatedAt = Date.now();
    if (state.view !== 'overview' || scope !== dashboardScopeKey() || !canAccessTecPlayStore()) return;
    const root = document.querySelector('[data-dashboard-license-comparison]');
    if (root) root.innerHTML = dashboardLicenseDistributionMarkup(snapshot.licenseCompanies);
  }).catch(() => {
    snapshot.licenseError = true;
    if (scope === dashboardScopeKey() && state.view === 'overview') {
      const root = document.querySelector('[data-dashboard-license-comparison]');
      if (root) root.innerHTML = dashboardLicenseDistributionStatus(snapshot);
    }
  }).finally(() => { snapshot.licensePending = false; });
}
document.addEventListener('click', event => {
  if (!event.target.closest?.('[data-dashboard-license-retry]') || !canAccessTecPlayStore()) return;
  const scope = dashboardScopeKey(), snapshot = dashboardScopeSnapshot(scope);
  snapshot.licenseUpdatedAt = 0; snapshot.licenseError = false;
  const root = document.querySelector('[data-dashboard-license-comparison]');
  if (root) root.innerHTML = dashboardLicenseDistributionStatus(snapshot);
  refreshDashboardLicenseDistribution(scope, snapshot);
});
function dashboardLicenseComparison(organizations) {
  const rows = organizations.map((item) => {
    const contracted = Math.max(0, Number(item.licenses) || 0);
    const used = Math.max(0, Number(item.used_licenses) || 0);
    const available = item.available_licenses == null ? Math.max(0, contracted - used) : Math.max(0, Number(item.available_licenses) || 0);
    return { name: item.name, contracted, used, available };
  });
  const peak = Math.max(1, ...rows.map((row) => Math.max(row.contracted, row.used + row.available)));
  const step = Math.max(1, Math.ceil(peak / 5));
  const maximum = Math.ceil(peak / step) * step;
  const ticks = Array.from({ length: maximum / step + 1 }, (_, index) => index * step);
  const label = (text) => escapeHtml(translateText(text));
  return `<section class="panel dashboard-chart-card"><div class="panel-header"><div><p class="eyebrow">${label('LICENÇAS')}</p><h3>${label('Licenças por empresa')}</h3><small>${label('Cada barra representa uma empresa. O total contratado é dividido entre licenças utilizadas e disponíveis.')}</small></div></div>
    <div class="dashboard-license-chart">
      <div class="dashboard-license-legend"><span><i class="license-used"></i>${label('Utilizadas')}</span><span><i class="license-available"></i>${label('Disponíveis')}</span></div>
      <div class="dashboard-license-axis"><span>${label('Empresa')}</span><div><small>${label('Quantidade de licenças')}</small><div class="dashboard-license-ticks">${ticks.map((tick) => `<span>${tick}</span>`).join('')}</div></div></div>
      <ul class="dashboard-license-rows">${rows.map((row) => `<li class="dashboard-license-row"><strong>${escapeHtml(row.name || '')}</strong><div class="dashboard-license-plot"><div class="dashboard-license-track" aria-hidden="true"><span class="license-used" style="width:${row.used / maximum * 100}%"></span><span class="license-available" style="width:${row.available / maximum * 100}%"></span></div><div class="dashboard-license-values"><span>${label('Contratadas')}: <b>${row.contracted}</b></span><span>${label('Utilizadas')}: <b>${row.used}</b></span><span>${label('Disponíveis')}: <b>${row.available}</b></span></div></div></li>`).join('')}</ul>
    </div></section>`;
}
function renderAdminOverview(data) { return renderDashboard(data, dashboardWidgetData.analytics, dashboardWidgetData.map, true); }
function renderTenantOverview(data) { return renderDashboard(data, dashboardWidgetData.analytics, dashboardWidgetData.map, false); }
async function loadOverview() {
  const admin = state.user.role === 'SUPER_ADMIN';
  const organizationId = dashboardScopeOrganization();
  const query = admin && organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : '';
  const scope = dashboardScopeKey();
  const snapshot = dashboardScopeSnapshot(scope);
  if (dashboardRenderedScope !== scope) {
    resetDashboardMapState();
    if (dashboardRenderedScope !== null) document.getElementById('content')?.replaceChildren();
    dashboardRenderedScope = scope;
  }
  const refresh = () => {
    if (!snapshot.pending) {
      snapshot.pending = Promise.all([
        request(admin ? `/api/admin/summary${query}` : '/api/studio/summary', { cache: 'no-store' }),
        request(admin ? `/api/admin/analytics${query}` : '/api/studio/analytics', { cache: 'no-store' })
      ]).then(([data, analytics]) => {
        const changed = snapshot.data && JSON.stringify([snapshot.data, snapshot.analytics]) !== JSON.stringify([data, analytics]);
        snapshot.data = data;
        snapshot.analytics = analytics;
        snapshot.updatedAt = Date.now();
        return { data, analytics, changed };
      }).finally(() => { snapshot.pending = null; });
    }
    return snapshot.pending;
  };
  let data = snapshot.data, analytics = snapshot.analytics;
  if (!data || !analytics) {
    ({ data, analytics } = await refresh());
  } else if (Date.now() - (snapshot.updatedAt || 0) > 15000) {
    void refresh().then(result => {
      if (result.changed && scope === dashboardScopeKey() && state.view === 'overview') void renderView();
    }).catch(() => {});
  }
  if (scope !== dashboardScopeKey()) return '';
  dashboardWidgetData.map = snapshot.map || null;
  dashboardWidgetData.mapNeedsRefresh = !snapshot.map;
  dashboardWidgetData.analytics = analytics;
  startDashboardAlerts(admin, query);
  if (!admin) refreshDashboardLicenseDistribution(scope, snapshot);
  const tenantData = admin ? data : { ...data, customer: data.customer };
  const html = admin ? renderAdminOverview(tenantData) : renderTenantOverview(tenantData);
  const renderedMap = snapshot.map || null;
  void loadDashboardMap(admin, Boolean(renderedMap)).then((map) => {
    if (state.view !== 'overview' || scope !== dashboardScopeKey()) return;
    const previousRoot = document.getElementById('terminalMap');
    const previousPanel = previousRoot?.closest('.dashboard-map-card');
    if (!previousPanel) return;
    if (renderedMap && dashboardMapInstance && JSON.stringify(map) === JSON.stringify(renderedMap)) return;
    disposeDashboardMap();
    const total = Number(analytics?.summary?.terminals ?? analytics?.summary?.total_terminals ?? data.summary?.total_terminals ?? 0);
    previousPanel.outerHTML = dashboardMapPanel(map, total);
    void preloadDashboardMap(map?.terminals || []);
    window.requestAnimationFrame(initDashboardWidgets);
  }).catch((error) => console.warn('[TechPlay] Mapa indisponível; exibindo o painel sem mapa.', error));
  return html;
}
let dashboardMapLibraryPromise = null;
function loadDashboardScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Não foi possível carregar ${src}`));
    document.head.append(script);
  });
}
function ensureDashboardMapLibrary() {
  if (window.maplibregl) return Promise.resolve();
  if (!dashboardMapLibraryPromise) {
    if (!document.querySelector('[data-dashboard-map-stylesheet]')) {
      const stylesheet = document.createElement('link');
      stylesheet.rel = 'stylesheet';
      stylesheet.href = '/vendor/maplibre-4.7.1/maplibre-gl.css';
      stylesheet.dataset.dashboardMapStylesheet = 'true';
      document.head.append(stylesheet);
    }
    dashboardMapLibraryPromise = loadDashboardScript('/vendor/maplibre-4.7.1/maplibre-gl.js').catch((error) => {
      dashboardMapLibraryPromise = null;
      throw error;
    });
  }
  return dashboardMapLibraryPromise;
}
function initDashboardWidgets() {
  if (state.view !== 'overview') return;
  const root = document.getElementById('terminalMap'); if (!root) return;
  if (dashboardMapRoot && dashboardMapInstance && !dashboardWidgetData.mapNeedsRefresh) {
    if (root !== dashboardMapRoot) root.replaceWith(dashboardMapRoot);
    window.requestAnimationFrame(() => dashboardMapInstance?.resize?.());
    return;
  }
  if (dashboardMapInstance) disposeDashboardMap();
  dashboardMapRoot = root;
  const points = (dashboardWidgetData.map?.terminals || []).filter((point) => point.latitude != null && point.longitude != null && Number.isFinite(Number(point.latitude)) && Number.isFinite(Number(point.longitude)));
  const fallback = () => { root.innerHTML = points.length ? `<div class="map-pin-list">${points.map((point) => `<div class="map-pin-row"><span class="map-pin-dot"></span><div><strong>${escapeHtml(point.name)}</strong><small>${escapeHtml(point.organization_name || '')} · ${escapeHtml(point.location_label || `${point.latitude}, ${point.longitude}`)}</small></div>${badge(point.connection_status || (point.last_seen_at ? 'ONLINE' : 'OFFLINE'))}</div>`).join('')}</div>` : ''; };
  if (!window.maplibregl) {
    fallback();
    void ensureDashboardMapLibrary().then(() => { if (state.view === 'overview' && document.getElementById('terminalMap')) initDashboardWidgets(); }).catch((error) => console.warn('[TechPlay] Mapa indisponível.', error));
    return;
  }
  try {
    const savedView = dashboardMapViewState.center && !dashboardMapShouldFit ? dashboardMapViewState : null;
    const camera = dashboardMapCamera(points);
    const center = savedView?.center || camera.center;
    const zoom = savedView?.zoom || camera.zoom;
    const preloaded = !savedView ? takeDashboardMapWarmup(points) : null;
    let map;
    if (preloaded) {
      preloaded.root.style.cssText = '';
      preloaded.root.id = 'terminalMap';
      preloaded.root.removeAttribute('aria-hidden');
      root.replaceWith(preloaded.root);
      dashboardMapRoot = preloaded.root;
      map = preloaded.map;
      dashboardMapShouldFit = false;
      window.requestAnimationFrame(() => map.resize());
    } else {
      root.innerHTML = '';
      map = new window.maplibregl.Map({ container: root, style: dashboardMapStyleUrl(), center, zoom, minZoom: 2, maxZoom: 18, attributionControl: true });
      dashboardMapRoot = root;
    }
    dashboardMapInstance = map;
    enableDashboardMapInteractions(map);
    const mapContainer = preloaded?.root || root;
    // Pins remain visible while the base map loads.
    if (camera.maxZoom !== 5) mapContainer.style.backgroundImage = 'none';
    map.on('moveend', (event) => { if (!event.originalEvent) return; const current = map.getCenter(); dashboardMapViewState = { center: [current.lng, current.lat], zoom: map.getZoom() }; });
    if (!points.length) {
      const emptyOverlay = document.createElement('div');
      emptyOverlay.className = 'map-empty-overlay';
      const overlayDescription = document.createElement('span');
      overlayDescription.textContent = translateText('Nenhuma tela com localização cadastrada.');
      emptyOverlay.replaceChildren(overlayDescription);
      mapContainer.appendChild(emptyOverlay);
    }
    if (!savedView) {
      const fitLocations = () => {
        if (dashboardMapInstance !== map) return;
        map.resize();
        map.fitBounds(camera.bounds, {
          padding: { top: 44, right: 44, bottom: 44, left: 44 }, maxZoom: camera.maxZoom, duration: 0
        });
      };
      window.requestAnimationFrame(fitLocations);
    }
    const refreshPins = () => renderDashboardTerminalMarkers(map, dashboardWidgetData.map?.terminals || []);
    map.on('zoomend', refreshPins);
    map.on('resize', refreshPins);
    map.addControl(new window.maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    if (window.maplibregl.FullscreenControl) map.addControl(new window.maplibregl.FullscreenControl(), 'top-right');
    renderDashboardTerminalMarkers(map, points);
    if (map.isStyleLoaded?.()) dashboardMapShouldFit = false; else map.once('load', () => { dashboardMapShouldFit = false; });
  } catch (_) { dashboardMapInstance = null; fallback(); }
}


/* Save explicit menu choices only. Search and rendering may also toggle details. */
document.addEventListener('click', (event) => {
  const summary = event.target.closest('#mainNav .nav-group-toggle');
  const group = summary?.parentElement;
  if (!group?.matches('details[data-nav-group]')) return;
  if (document.getElementById('appShell')?.classList.contains('sidebar-collapsed')) return;
  if (document.querySelector('[data-sidebar-search]')?.value.trim()) return;
  state.navGroupExpanded[group.dataset.navGroup] = !group.open;
  try { localStorage.setItem(NAV_GROUP_STORAGE_KEY, JSON.stringify(state.navGroupExpanded)); } catch (_) {}
}, true);


// Repaint only read-only navigation lists after background revalidation.
// Editors and dialogs retain their local state.
let navigationRefreshTimer = 0;
let navigationLastInteraction = 0;
document.addEventListener('pointerdown', () => { navigationLastInteraction = Date.now(); }, { passive: true });
document.addEventListener('keydown', () => { navigationLastInteraction = Date.now(); }, { passive: true });
window.addEventListener('navigation-data-refreshed', event => {
  const { url, scope } = event.detail;
  const relevant = (state.view === 'terminals' && /\/(terminals|activations|playlists)(?:[/?]|$)/.test(url))
    || (state.view === 'contents' && state.contentSection === 'files' && /\/media(?:[/?]|$)/.test(url))
    || (state.view === 'playlists' && !state.playlistId && /\/playlists(?:[/?]|$)/.test(url));
  if (!relevant || scope !== navigationCacheScope()) return;
  clearTimeout(navigationRefreshTimer);
  navigationRefreshTimer = window.setTimeout(() => {
    if (document.hidden || document.querySelector('#modalRoot .modal') ||
        document.activeElement?.matches('input, textarea, select, [contenteditable]') ||
        Date.now() - navigationLastInteraction < 1500 || scope !== navigationCacheScope()) return;
    const stillRelevant = (state.view === 'terminals' && /\/(terminals|activations|playlists)(?:[/?]|$)/.test(url))
      || (state.view === 'contents' && state.contentSection === 'files' && /\/media(?:[/?]|$)/.test(url))
      || (state.view === 'playlists' && !state.playlistId && /\/playlists(?:[/?]|$)/.test(url));
    if (!stillRelevant) return;
    const scroll = window.scrollY;
    void renderViewQueued().then(() => window.scrollTo({ top: scroll, behavior: 'auto' }));
  }, 200);
});


// Warm the most frequently opened lists during idle time, with a small budget.
function warmPrimaryNavigation() {
  if (document.hidden || !state.user || navigator.connection?.saveData ||
      ['slow-2g', '2g'].includes(navigator.connection?.effectiveType)) return;
  const nav = document.getElementById('mainNav');
  if (!nav) return;
  const targets = [
    nav.querySelector('[data-view="terminals"]'),
    nav.querySelector('[data-view="playlists"]'),
    nav.querySelector('[data-content-section="files"]')
  ].filter(Boolean);
  const next = () => {
    if (document.hidden || !targets.length) return;
    const target = targets.shift();
    if (target.isConnected) warmNavigationData(target);
    window.setTimeout(next, 700);
  };
  next();
}
let primaryWarmScope = '';
function schedulePrimaryNavigationWarmup() {
  if (!state.user) return;
  const scope = navigationCacheScope();
  if (scope === primaryWarmScope) return;
  primaryWarmScope = scope;
  const warm = () => { if (state.user && scope === navigationCacheScope()) warmPrimaryNavigation(); };
  if ('requestIdleCallback' in window) window.requestIdleCallback(warm, { timeout: 5000 });
  else window.setTimeout(warm, 2500);
}
window.addEventListener('load', schedulePrimaryNavigationWarmup, { once: true });

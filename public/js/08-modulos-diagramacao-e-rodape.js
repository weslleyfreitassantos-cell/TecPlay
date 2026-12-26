// Módulos reaproveitados no TechPlay: a interface usa os mesmos conceitos do
// produto de referência, mas lê e grava apenas recursos da empresa atual.
const baseTechPlayDriveContentMarkup = tecRedesDriveContentMarkup;
tecRedesDriveContentMarkup = function techPlayDriveContentMarkup(data, context = false) {
  return baseTechPlayDriveContentMarkup(data, context)
    .replaceAll('servidor do Tec Redes', 'integração pública')
    .replaceAll('Servidor Tec Redes', 'Google Drive público')
    .replaceAll('TecPlay', 'TecPlay');
};
const baseTechPlayDriveSourceForm = googleDriveSourceForm;
googleDriveSourceForm = function techPlayDriveSourceForm(source = null) {
  return baseTechPlayDriveSourceForm(source)
    .replace('O TecPlay mantém a autenticação local e reaproveita a sincronização do servidor do Tec Redes.', 'A autenticação fica no TecPlay e a sincronização pública continua no servidor do Tec Redes.')
    .replace('TecPlay', 'TecPlay');
};
const TECHPLAY_MODULE_UI_CATALOG = Object.freeze({
  frame: { label: 'Diagramação', icon: 'layout', description: 'Modelos para dividir a tela em regiões e posicionar cada mídia.', actionLabel: 'Nova diagramação', emptyTitle: 'Nenhuma diagramação criada', emptyCopy: 'Escolha um modelo pronto e associe as mídias às regiões da playlist.', types: [['layout', 'Layout de tela']] },
  youtube: { label: 'YouTube', icon: 'youtube', description: 'Canais, playlists, vídeos e lives para exibição nos players.', actionLabel: 'Adicionar conteúdo', emptyTitle: 'Nenhum conteúdo do YouTube configurado', emptyCopy: 'Adicione um canal, playlist, vídeo ou live para começar.', types: [['live', 'Live YouTube'], ['channel', 'Canal'], ['playlist', 'Playlist'], ['video', 'Vídeo']] },
  instagram: { label: 'Instagram', icon: 'instagram', description: 'Fotos, Reels e Stories em um único módulo.', actionLabel: 'Adicionar fonte', emptyTitle: 'Nenhum conteúdo do Instagram configurado', emptyCopy: 'Conecte um perfil ou cadastre uma fonte para começar.', types: [['profile', 'Perfil'], ['photos', 'Fotos'], ['reels', 'Reels'], ['stories', 'Stories']] },
  tiktok: { label: 'TikTok', icon: 'tiktok', description: 'Contas e playlists públicas do TikTok para os players.', actionLabel: 'Adicionar conteúdo', emptyTitle: 'Nenhum recurso do TikTok configurado', emptyCopy: 'Use as áreas de contas ou playlists para começar.', types: [['account', 'Conta TikTok'], ['playlist', 'Playlist TikTok'], ['video', 'Vídeo'], ['profile', 'Perfil'], ['collection', 'Coleção']] },
  music: { label: 'Música / Rádio', icon: 'music', description: 'Playlists musicais e rádios online para a programação.', actionLabel: 'Adicionar fonte', emptyTitle: 'Nenhuma música ou rádio configurada', emptyCopy: 'Cadastre uma playlist ou uma rádio para começar.', types: [['playlist', 'Playlist musical'], ['radio', 'Rádio online']] },
  weather: { label: 'Previsão do tempo', icon: 'weather', description: 'Cidades e configurações de previsão do tempo.', actionLabel: 'Adicionar cidade', emptyTitle: 'Nenhuma previsão configurada', emptyCopy: 'Adicione uma cidade para começar.', types: [['city', 'Cidade']] },
  flights: { label: 'Voos', icon: 'flights', description: 'Aeroportos para exibir chegadas e partidas.', actionLabel: 'Adicionar aeroporto', emptyTitle: 'Nenhum aeroporto configurado', emptyCopy: 'Adicione um aeroporto para começar.', types: [['airport', 'Aeroporto']] },
  championships: { label: 'Campeonatos', icon: 'trophy', description: 'Competições esportivas para as telas.', actionLabel: 'Adicionar campeonato', emptyTitle: 'Nenhum campeonato configurado', emptyCopy: 'Adicione um campeonato para começar.', types: [['competition', 'Campeonato']] },
  clock: { label: 'Hora certa', icon: 'clock', description: 'Relógios e fusos horários para a programação.', actionLabel: 'Adicionar relógio', emptyTitle: 'Nenhuma hora certa configurada', emptyCopy: 'Adicione um relógio para começar.', types: [['timezone', 'Fuso horário']] }
});
const TECHPLAY_MODULE_UI_KEYS = Object.keys(TECHPLAY_MODULE_UI_CATALOG);
function techPlayModuleUi(moduleKey) { return TECHPLAY_MODULE_UI_CATALOG[String(moduleKey || '').toLowerCase()] || null; }
function techPlayModuleCanManage() { return ['ADMIN', 'EDITOR'].includes(state.user?.organizationRole || (state.user?.role === 'TENANT_ADMIN' ? 'ADMIN' : '')); }
function techPlayModuleTypeLabel(module, type) { return module?.types?.find(([key]) => key === type)?.[1] || type || 'Fonte'; }
const TECHPLAY_REFERENCE_ACTIONS = Object.freeze({
  youtube: [
    ['lives', 'Lives', 'video'],
    ['channel', 'Canais', 'customers'],
    ['playlist', 'Playlists', 'playlists'],
    ['video', 'Vídeos', 'play'],
    ['devices', 'Telas ativas', 'simulator'],
    ['shorts', 'Shorts', 'play'],
    ['download', 'Baixar mídia', 'download'],
    ['subtitles', 'Adicionar legendas', 'news']
  ],
  instagram: [['photos', 'Fotos', 'folderOpen'], ['reels', 'Reels', 'play'], ['stories', 'Stories', 'play']],
  music: [['radio', 'Gerenciar música', 'music']],
  weather: [['city', 'Adicionar cidade', 'location']],
  flights: [['airport', 'Adicionar aeroporto', 'flights']],
  championships: [['competition', 'Adicionar campeonato', 'trophy']],
  clock: [['timezone', 'Adicionar fuso horário', 'clock']]
});
const youtubePlaylistTypeSections = Object.freeze([
  ['live', 'Lives', 'video'],
  ['channel', 'Canais', 'customers'],
  ['playlist', 'Playlists', 'playlists'],
  ['video', 'Vídeos', 'play']
]);
function techPlayReferenceActionButton(moduleKey, action, label, iconName) {
  return `<button class="btn btn-ghost icon-btn techplay-reference-action" type="button" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" data-action="techplay-reference-open" data-module-key="${escapeHtml(moduleKey)}" data-reference-action="${escapeHtml(action)}">${icon(iconName)}</button>`;
}
function techPlayYouTubeQuickActions() {
  const selected = youtubePlaylistTypeSections.some(([type]) => type === state.youtubePlaylistType) ? state.youtubePlaylistType : 'live';
  return `<div class="techplay-reference-quick-actions techplay-youtube-quick-actions" role="group" aria-label="Tipos de conteúdo do YouTube">${youtubePlaylistTypeSections.map(([type, label, iconName]) => `<button class="btn btn-ghost icon-btn techplay-youtube-mode-button${selected === type ? ' is-active' : ''}" type="button" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" aria-pressed="${selected === type}" data-action="techplay-youtube-mode" data-youtube-playlist-type="${type}">${icon(iconName)}</button>`).join('')}</div>`;
}
function techPlayReferenceQuickActions(moduleKey, data = null, context = false) {
  if (moduleKey === 'youtube') return context ? techPlayYouTubeQuickActions() : '';
  if (moduleKey === 'frame') {
    const attached = context ? data?.resources?.find((resource) => resource.attached) : null;
    if (context && !data) return '<div class="techplay-reference-quick-actions" role="group" aria-label="Ações de diagramação"></div>';
    const action = attached
      ? `<button class="btn btn-secondary" type="button" title="Editar diagramação" aria-label="Editar diagramação" data-action="techplay-module-edit" data-module-key="frame" data-resource-id="${escapeHtml(attached.id)}">${icon('edit')}<span>Editar diagramação</span></button>`
      : `<button class="btn btn-primary" type="button" title="Nova diagramação" aria-label="Nova diagramação" data-action="techplay-module-new" data-module-key="frame" data-resource-type="layout">${icon('layout')}<span>Nova diagramação</span></button>`;
    return `<div class="techplay-reference-quick-actions" role="group" aria-label="Ações de diagramação">${action}</div>`;
  }
  return `<div class="techplay-reference-quick-actions" role="group" aria-label="Acessos rápidos de ${escapeHtml(techPlayModuleUi(moduleKey)?.label || moduleKey)}">${(TECHPLAY_REFERENCE_ACTIONS[moduleKey] || []).map(([action, label, iconName]) => techPlayReferenceActionButton(moduleKey, action, label, iconName)).join('')}</div>`;
}
function techPlayReferenceTypeForAction(moduleKey, action) {
  const map = { lives: 'live', live: 'live', channel: 'channel', playlist: 'playlist', video: 'video', shorts: 'video', photos: 'photos', reels: 'reels', stories: 'stories', radio: 'radio', city: 'city', airport: 'airport', competition: 'competition', timezone: 'timezone' };
  return map[action] || techPlayModuleUi(moduleKey)?.types?.[0]?.[0] || '';
}
function techPlayReferenceActionTitle(moduleKey, action) {
  if (moduleKey === 'youtube') return youtubePlaylistTypeSections.find(([key]) => key === action)?.[1] || (TECHPLAY_REFERENCE_ACTIONS.youtube || []).find(([key]) => key === action)?.[1] || techPlayModuleUi(moduleKey)?.label || 'Configurar módulo';
  return (TECHPLAY_REFERENCE_ACTIONS[moduleKey] || []).find(([key]) => key === action)?.[1] || techPlayModuleUi(moduleKey)?.label || 'Configurar módulo';
}
function techPlayReferenceResourceRows(resources, moduleKey, action = '', context = false) {
  const wantedType = action ? techPlayReferenceTypeForAction(moduleKey, action) : '';
  const visible = wantedType ? resources.filter((resource) => String(resource.resource_type || '') === wantedType) : resources;
  if (!visible.length) return `<div class="empty techplay-reference-empty"><div class="techplay-module-empty-icon">${icon(techPlayModuleUi(moduleKey)?.icon || 'folder')}</div><strong>Nenhum recurso configurado</strong><span>Esta área começa vazia no TecPlay. Adicione uma referência para começar.</span></div>`;
  return `<div class="techplay-reference-resource-list">${visible.map((resource) => {
    const typeLabel = resource.resource_type_label || techPlayModuleTypeLabel(techPlayModuleUi(moduleKey), resource.resource_type);
    const reference = resource.identifier || resource.url || 'Sem referência pública';
    const organizationId = resource.organization_id || state.organizationId || state.playlistOrganizationId || state.user?.organizationId || '';
    const management = (techPlayModuleCanManage() || state.user?.role === 'SUPER_ADMIN') ? `${moduleKey === 'frame' ? '' : `<button class="btn btn-ghost icon-btn playlist-schedule-trigger${resource.schedule?.enabled ? ' is-scheduled' : ''}" type="button" title="${resource.schedule?.enabled ? 'Editar agendamento' : 'Agendar conteúdo'}" aria-label="${resource.schedule?.enabled ? 'Editar agendamento' : 'Agendar conteúdo'}" data-action="media-asset-schedule" data-schedule-kind="module-resource" data-module-key="${escapeHtml(moduleKey)}" data-resource-id="${escapeHtml(resource.id)}" data-org-id="${escapeHtml(organizationId)}" data-asset-schedule="${escapeHtml(JSON.stringify(resource.schedule || {}))}">${icon('schedule')}</button>${!context ? `<button class="btn btn-primary icon-btn" type="button" title="Associar a uma playlist" aria-label="Associar a uma playlist" data-action="library-associate" data-association-kind="module" data-module-key="${escapeHtml(moduleKey)}" data-resource-id="${escapeHtml(resource.id)}" data-org-id="${escapeHtml(organizationId)}">${icon('plus')}</button>` : ''}` }<button class="btn btn-ghost icon-btn" type="button" title="Editar" aria-label="Editar" data-action="techplay-reference-edit" data-module-key="${escapeHtml(moduleKey)}" data-resource-id="${escapeHtml(resource.id)}">${icon('edit')}</button><button class="btn btn-danger icon-btn" type="button" title="Excluir" aria-label="Excluir" data-action="techplay-reference-delete" data-module-key="${escapeHtml(moduleKey)}" data-resource-id="${escapeHtml(resource.id)}">${icon('trash')}</button>` : '';
    const radioPreview = moduleKey === 'music' && resource.resource_type === 'radio' ? `<button class="btn btn-ghost icon-btn" type="button" title="Testar rádio" aria-label="Testar rádio" data-action="techplay-radio-preview" data-stream-url="${escapeHtml(resource.url || '')}">${icon('play')}</button>` : '';
    const playlistAction = context ? (resource.attached
      ? `<button class="btn btn-ghost icon-btn" type="button" title="Remover da playlist" aria-label="Remover da playlist" data-action="techplay-module-detach" data-module-key="${escapeHtml(moduleKey)}" data-resource-id="${escapeHtml(resource.id)}">${icon('close')}</button>`
      : `<button class="btn btn-primary icon-btn" type="button" title="Adicionar à playlist" aria-label="Adicionar à playlist" data-action="techplay-module-attach" data-module-key="${escapeHtml(moduleKey)}" data-resource-id="${escapeHtml(resource.id)}">${icon('plus')}</button>`) : '';
    return `<article class="techplay-reference-resource ${resource.attached ? 'is-attached' : ''}" data-content-orientation="${contentOrientationForModuleResource(resource, moduleKey)}" data-techplay-module-resource data-module-key="${escapeHtml(moduleKey)}" data-resource-id="${escapeHtml(resource.id)}" data-techplay-reference-resource data-resource-type="${escapeHtml(resource.resource_type || '')}"><div class="techplay-reference-resource-icon">${icon(techPlayModuleUi(moduleKey)?.icon || 'folder')}</div><div class="techplay-reference-resource-copy"><strong title="${escapeHtml(resource.name)}">${escapeHtml(resource.name)}</strong><span>${escapeHtml(typeLabel)} · ${escapeHtml(reference)}${resource.attached ? ' · Na playlist' : ''}</span><small>Adicionado ${escapeHtml(date(resource.created_at))} · Verificado ${escapeHtml(date(resource.updated_at))}</small></div><div class="actions">${playlistAction}${radioPreview}<button class="btn btn-ghost icon-btn" type="button" title="Visualizar" aria-label="Visualizar" data-action="techplay-reference-preview" data-module-key="${escapeHtml(moduleKey)}" data-resource-id="${escapeHtml(resource.id)}">${icon('eye')}</button>${management}</div></article>`;
  }).join('')}</div>`;
}
function techPlayReferenceCreateForm(moduleKey, action, resources) {
  const type = techPlayReferenceTypeForAction(moduleKey, action);
  const label = techPlayReferenceActionTitle(moduleKey, action);
  const isYouTube = moduleKey === 'youtube';
  const isInstagram = moduleKey === 'instagram';
  const isMusic = moduleKey === 'music';
  const placeholder = isYouTube ? ({ channel: 'Nome do canal', playlist: 'Nome da playlist', video: 'Nome do vídeo' }[action] || 'Nome da live') : isInstagram ? 'Nome do perfil ou fonte' : isMusic ? 'Nome da playlist' : `Nome para exibir em ${label}`;
  const identifierPlaceholder = isInstagram ? '@perfil do Instagram' : isYouTube ? 'Canal, URL ou identificador' : moduleKey === 'weather' ? 'Cidade e estado' : moduleKey === 'flights' ? 'Código do aeroporto' : moduleKey === 'clock' ? 'America/Sao_Paulo' : 'Identificador opcional';
  return `<form class="techplay-reference-create-form" data-techplay-reference-create-form data-module-key="${escapeHtml(moduleKey)}" data-resource-type="${escapeHtml(type)}"><div class="techplay-reference-form-grid"><div class="field"><label>Nome</label><input name="name" maxlength="160" required placeholder="${escapeHtml(placeholder)}"></div><div class="field"><label>URL pública</label><input name="url" type="url" maxlength="600" placeholder="https://..."></div><div class="field"><label>Identificador</label><input name="identifier" maxlength="180" placeholder="${escapeHtml(identifierPlaceholder)}"></div></div><button class="btn btn-primary" type="submit">${icon('plus')}<span>Adicionar</span></button></form>`;
}
function techPlayYoutubeLiveStreamUrl(resource) {
  return resource?.config?.serverUrl || resource?.config?.streamUrl || '';
}
function techPlayYoutubeLivePanel(resources, context = false) {
  const lives = resources.filter((resource) => String(resource.resource_type || '').toLowerCase() === 'live');
  const cards = lives.length ? `<div class="techplay-youtube-live-list">${lives.map((resource) => {
    const config = resource.config || {};
    const streamUrl = techPlayYoutubeLiveStreamUrl(resource);
    const status = String(config.status || 'active').toLowerCase();
    const statusLabel = status === 'stopped' || status === 'offline' ? 'Finalizada' : 'Ativa';
    const statusClass = status === 'stopped' || status === 'offline' ? 'is-muted' : 'is-active';
    const channel = config.channel ? ` · ${escapeHtml(config.channel)}` : '';
    const playlistAction = context ? (resource.attached
      ? `<button class="btn btn-ghost icon-btn" type="button" title="Remover da playlist" aria-label="Remover da playlist" data-action="techplay-module-detach" data-module-key="youtube" data-resource-id="${escapeHtml(resource.id)}">${icon('close')}</button>`
      : `<button class="btn btn-primary icon-btn" type="button" title="Adicionar à playlist" aria-label="Adicionar à playlist" data-action="techplay-module-attach" data-module-key="youtube" data-resource-id="${escapeHtml(resource.id)}">${icon('plus')}</button>`) : '';
    const organizationId = resource.organization_id || state.organizationId || state.playlistOrganizationId || state.user?.organizationId || '';
    const libraryActions = !context && (techPlayModuleCanManage() || state.user?.role === 'SUPER_ADMIN') ? `${techPlayModuleCanManage() ? `<button class="btn btn-ghost icon-btn playlist-schedule-trigger${resource.schedule?.enabled ? ' is-scheduled' : ''}" type="button" title="${resource.schedule?.enabled ? 'Editar agendamento' : 'Agendar live'}" aria-label="${resource.schedule?.enabled ? 'Editar agendamento da live' : 'Agendar live'}" data-action="media-asset-schedule" data-schedule-kind="module-resource" data-module-key="youtube" data-resource-id="${escapeHtml(resource.id)}" data-org-id="${escapeHtml(organizationId)}" data-asset-schedule="${escapeHtml(JSON.stringify(resource.schedule || {}))}">${icon('schedule')}</button>` : ''}<button class="btn btn-primary icon-btn" type="button" title="Associar live a uma playlist" aria-label="Associar live a uma playlist" data-action="library-associate" data-association-kind="module" data-module-key="youtube" data-resource-id="${escapeHtml(resource.id)}" data-org-id="${escapeHtml(organizationId)}">${icon('plus')}</button>` : '';
    const management = techPlayModuleCanManage() ? `<button class="btn btn-danger icon-btn" type="button" title="Finalizar live" aria-label="Finalizar live" data-action="techplay-youtube-live-stop" data-resource-id="${escapeHtml(resource.id)}" ${statusClass === 'is-muted' ? 'disabled' : ''}>${icon('close')}</button>` : '';
    const copy = streamUrl ? `<span class="techplay-youtube-live-copy"><button class="btn btn-ghost icon-btn" type="button" title="Copiar link HLS" aria-label="Copiar link HLS" data-action="techplay-youtube-live-copy" data-copy-value="${escapeHtml(streamUrl)}">${icon('copy')}</button><span class="techplay-youtube-live-copy-feedback" role="status" aria-live="polite"></span></span>` : '';
    return `<article class="techplay-youtube-live-card ${resource.attached ? 'is-attached' : ''}" data-content-orientation="${contentOrientationForModuleResource(resource, 'youtube')}" data-techplay-module-resource data-module-key="youtube" data-resource-id="${escapeHtml(resource.id)}" data-resource-type="live"><div class="techplay-youtube-live-card-header"><div class="techplay-youtube-live-card-title"><div class="techplay-youtube-live-icon">${icon('video')}</div><div><strong title="${escapeHtml(resource.name)}">${escapeHtml(resource.name)}</strong><span>${escapeHtml(resource.identifier || 'ID não informado')}${channel}${resource.attached ? ' · Na playlist' : ''}</span></div></div><span class="techplay-youtube-live-status ${statusClass}">${statusLabel}</span></div><div class="techplay-youtube-live-meta"><span>Adicionado ${escapeHtml(date(resource.created_at))}</span><span>Verificado ${escapeHtml(date(resource.updated_at))}</span></div>${streamUrl ? `<div class="techplay-youtube-live-link"><label>Link para o player</label><div><input type="text" readonly value="${escapeHtml(streamUrl)}" aria-label="Link HLS da live">${copy}</div></div>` : ''}<div class="actions techplay-youtube-live-actions">${resource.url ? `<a class="btn btn-ghost icon-btn" href="${escapeHtml(resource.url)}" target="_blank" rel="noopener noreferrer" title="Abrir origem no YouTube" aria-label="Abrir origem no YouTube">${icon('eye')}</a>` : ''}${playlistAction}${libraryActions}${management}</div></article>`;
  }).join('')}</div>` : `<div class="empty techplay-youtube-live-empty"><div class="techplay-module-empty-icon">${icon('video')}</div><strong>Nenhuma live gerada ainda.</strong><span>Cole um link de live do YouTube acima para gerar o endereço do player.</span></div>`;
  return `<div class="techplay-reference-tool-panel techplay-youtube-live-panel"><div class="techplay-reference-section-heading"><div><h4>Lives do YouTube</h4><small>Gere o link HLS usando o servidor do Tech Redes; os registros ficam salvos somente no TecPlay.</small></div><span class="badge">${lives.length} ${lives.length === 1 ? 'live' : 'lives'}</span></div><form class="techplay-youtube-live-create-form" data-techplay-youtube-live-form><label class="techplay-youtube-live-url-field"><span>Link da live do YouTube</span><input name="youtubeUrl" type="url" maxlength="600" required placeholder="https://www.youtube.com/watch?v=..."></label><button class="btn btn-primary" type="submit">${icon('plus')}<span>Gerar live</span></button></form><div class="techplay-youtube-live-message" data-techplay-youtube-live-message role="status" aria-live="polite"></div>${cards}</div>`;
}
function techPlayReferenceYoutubePanel(action, resources, context = false) {
  if (action === 'devices') return `<div class="techplay-reference-status-panel"><div class="techplay-reference-status-icon">${icon('simulator')}</div><strong>Nenhuma tela ativa</strong><span>As telas conectadas ao TecPlay aparecerão aqui quando forem ativadas.</span></div>`;
  if (action === 'download') return `<div class="techplay-reference-tool-panel"><h4>Baixar mídia</h4><p>Informe um link público para preparar a mídia no ambiente do TecPlay.</p><div class="techplay-reference-inline-form"><input type="url" data-techplay-reference-url placeholder="https://youtube.com/watch?v=..." aria-label="Link do YouTube"><button class="btn btn-secondary" type="button" data-action="techplay-reference-tool" data-tool="download">Preparar</button></div><div class="techplay-reference-tool-message" data-techplay-reference-message></div></div>`;
  if (action === 'subtitles') return `<div class="techplay-reference-tool-panel"><h4>Adicionar legendas</h4><p>Associe uma legenda a uma mídia do YouTube antes de enviar para a programação.</p><div class="techplay-reference-inline-form"><input type="url" data-techplay-reference-url placeholder="https://youtube.com/watch?v=..." aria-label="Link do vídeo"><button class="btn btn-secondary" type="button" data-action="techplay-reference-tool" data-tool="subtitles">Analisar</button></div><label class="techplay-reference-file-field">${icon('upload')}<span>Selecionar arquivo .srt ou .vtt</span><input type="file" accept=".srt,.vtt" data-techplay-reference-file hidden></label><div class="techplay-reference-tool-message" data-techplay-reference-message></div></div>`;
  if (action === 'lives' || action === 'live') return techPlayYoutubeLivePanel(resources, context);
  const type = techPlayReferenceTypeForAction('youtube', action);
  const filteredCount = resources.filter((resource) => String(resource.resource_type || '').toLowerCase() === type).length;
  const collectionLabel = action === 'channel' ? 'canais' : action === 'playlist' ? 'playlists' : action === 'video' || action === 'shorts' ? (action === 'shorts' ? 'Shorts' : 'vídeos') : 'lives';
  return `<div class="techplay-reference-tool-panel"><div class="techplay-reference-search-row"><input type="search" data-techplay-reference-search placeholder="Pesquisar ${escapeHtml(collectionLabel)}..." aria-label="Pesquisar ${escapeHtml(collectionLabel)}"><button class="btn btn-secondary" type="button" data-action="techplay-reference-search-clear" title="Limpar pesquisa" aria-label="Limpar pesquisa">${icon('close')}</button></div><small class="techplay-reference-count">${filteredCount} ${escapeHtml(collectionLabel)} nesta área</small>${techPlayReferenceCreateForm('youtube', action, resources)}${techPlayReferenceResourceRows(resources, 'youtube', action, context)}</div>`;
}
function techPlayYouTubeBodyMarkup(data, context = false) {
  const resources = data.resources || [];
  const action = context
    ? (youtubePlaylistTypeSections.some(([type]) => type === state.youtubePlaylistType) ? state.youtubePlaylistType : 'live')
    : (youtubeSubnavigationSections.some(([key]) => key === state.youtubeMode) ? state.youtubeMode : 'lives');
  return `<section class="panel techplay-module-panel techplay-youtube-panel" data-techplay-module-panel data-module-key="youtube" data-youtube-mode-panel="${escapeHtml(action)}">${techPlayReferenceYoutubePanel(action, resources, context)}</section>`;
}
function techPlayReferenceInstagramPanel(action, resources) {
  const kind = action === 'photos' ? 'photos' : action === 'reels' ? 'reels' : 'stories';
  const storyHint = action === 'stories' ? '<div class="techplay-reference-note">Stories exigem uma conta autorizada. O cadastro permanece local ao TecPlay.</div>' : '';
  return `<div class="techplay-reference-tool-panel"><div class="techplay-reference-section-heading"><div><h4>${escapeHtml(techPlayReferenceActionTitle('instagram', action))}</h4><small>Fontes e metadados separados por empresa.</small></div><span class="badge">0 ativos</span></div>${storyHint}${techPlayReferenceCreateForm('instagram', kind, resources)}${techPlayReferenceResourceRows(resources, 'instagram', kind)}</div>`;
}
function techPlayReferenceMusicPanel(panel, resources) {
  if (panel === 'radio-search') return `<section class="techplay-reference-tool-panel"><div class="techplay-reference-section-heading"><div><h4>Buscar rádio online</h4><small>Pesquise estações ao vivo por nome, país e gênero.</small></div></div><div class="techplay-reference-radio-search"><input type="search" data-techplay-reference-radio-name placeholder="Nome da rádio"><select data-techplay-reference-radio-country aria-label="País"><option value="BR">Brasil</option><option value="">Todos os países</option><option value="PT">Portugal</option><option value="US">Estados Unidos</option><option value="AR">Argentina</option></select><select data-techplay-reference-radio-genre aria-label="Gênero"><option value="">Todos os gêneros</option><option value="sertanejo">Sertanejo</option><option value="pop">Pop</option><option value="rock">Rock</option><option value="news">Notícias</option><option value="gospel">Gospel</option></select><button class="btn btn-secondary" type="button" data-action="techplay-reference-radio-search">${icon('search')} Pesquisar</button></div><audio class="techplay-radio-preview-audio" controls preload="none" data-techplay-radio-audio hidden></audio><div class="techplay-reference-radio-results" data-techplay-reference-radio-results><div class="empty">Pesquise para carregar as rádios disponíveis.</div></div><small class="techplay-radio-attribution">Dados de rádio por <a href="https://www.onlineradios.app/radio-api" target="_blank" rel="noopener noreferrer">Online Radios</a>.</small><div class="techplay-reference-section-heading"><div><h4>Rádios salvas</h4></div></div>${techPlayReferenceResourceRows(resources.filter((item) => item.resource_type === 'radio'), 'music', 'radio')}</section>`;
  const playlists = resources.filter((item) => item.resource_type === 'playlist');
  const playlistRows = playlists.length ? playlists.map((item) => {
    const trackCount = item.config?.assetIds?.length || 0;
    const management = techPlayModuleCanManage() ? `<button class="btn btn-danger icon-btn" type="button" title="Excluir" aria-label="Excluir" data-action="techplay-reference-delete" data-module-key="music" data-resource-id="${escapeHtml(item.id)}">${icon('trash')}</button>` : '';
    const attach = `<button class="btn btn-primary icon-btn" type="button" title="Adicionar à playlist de telas" aria-label="Adicionar à playlist de telas" data-action="techplay-module-attach" data-module-key="music" data-resource-id="${escapeHtml(item.id)}">${icon('plus')}</button>`;
    return `<article class="techplay-reference-resource" data-techplay-module-resource data-module-key="music" data-resource-id="${escapeHtml(item.id)}"><div class="techplay-reference-resource-icon">${icon('playlists')}</div><div class="techplay-reference-resource-copy"><strong>${escapeHtml(item.name)}</strong><span>Playlist MP3 · ${trackCount} ${trackCount === 1 ? 'faixa' : 'faixas'}</span></div><div class="actions">${attach}${management}</div></article>`;
  }).join('') : '<div class="empty">Nenhuma playlist criada. Envie seus arquivos MP3 para começar.</div>';
  return `<section class="techplay-reference-tool-panel"><div class="techplay-reference-section-heading"><div><h4>Criar minha playlist</h4><small>Envie músicas MP3 da sua empresa.</small></div></div><form class="techplay-music-playlist-form" data-techplay-music-playlist-form><label class="field"><span>Nome da playlist</span><input name="name" maxlength="160" required placeholder="Ex.: MPB"></label><label class="field"><span>Arquivos MP3</span><input name="files" type="file" accept=".mp3,audio/mpeg" multiple required></label><button class="btn btn-primary" type="submit">${icon('plus')}<span>Criar playlist</span></button></form><div class="techplay-reference-resource-list">${playlistRows}</div></section>`;
}
function techPlayReferenceModalMarkup(moduleKey, action, resources, panel = '') {
  const module = techPlayModuleUi(moduleKey);
  const title = moduleKey === 'youtube' ? `YouTube · ${techPlayReferenceActionTitle(moduleKey, action)}` : moduleKey === 'instagram' ? `Instagram · ${techPlayReferenceActionTitle(moduleKey, action)}` : moduleKey === 'music' ? 'Música / Rádio' : `${module?.label || 'Módulo'} · ${techPlayReferenceActionTitle(moduleKey, action)}`;
  const activePanel = panel || (moduleKey === 'music' ? 'radio-search' : action);
  let body = '';
  if (moduleKey === 'youtube') body = techPlayReferenceYoutubePanel(action, resources);
  else if (moduleKey === 'instagram') body = techPlayReferenceInstagramPanel(action, resources);
  else if (moduleKey === 'music') body = `<div class="techplay-reference-storage"><span>Armazenamento <strong>0 B / 6.00 GB</strong></span><span>Disponível <strong>6.00 GB</strong></span><span>Playlists <strong>${resources.filter((item) => item.resource_type === 'playlist').length}/10</strong></span></div><div class="techplay-reference-choice-grid"><button type="button" class="techplay-reference-choice ${activePanel === 'radio-search' ? 'is-active' : ''}" data-action="techplay-reference-panel" data-reference-panel="radio-search"><span>${icon('music')}</span><strong>Buscar Rádio Online</strong><small>Pesquisar sem armazenar áudio</small></button><button type="button" class="techplay-reference-choice ${activePanel === 'playlist-create' ? 'is-active' : ''}" data-action="techplay-reference-panel" data-reference-panel="playlist-create"><span>${icon('playlists')}</span><strong>Criar Minha Playlist</strong><small>Adicionar arquivos MP3 próprios</small></button></div>${techPlayReferenceMusicPanel(activePanel, resources)}`;
  else body = `<div class="techplay-reference-tool-panel"><div class="techplay-reference-section-heading"><div><h4>${escapeHtml(techPlayReferenceActionTitle(moduleKey, action))}</h4><small>Dados separados por empresa e sem importação do Tech Hits.</small></div></div>${techPlayReferenceCreateForm(moduleKey, action, resources)}${techPlayReferenceResourceRows(resources, moduleKey, action)}</div>`;
  return `<div class="modal-backdrop techplay-reference-modal-backdrop" data-techplay-reference-backdrop><section class="modal techplay-reference-modal" role="dialog" aria-modal="true" aria-labelledby="techplayReferenceModalTitle" data-techplay-reference-modal data-module-key="${escapeHtml(moduleKey)}" data-reference-action="${escapeHtml(action)}" data-reference-panel="${escapeHtml(activePanel)}"><div class="modal-header"><div><h3 id="techplayReferenceModalTitle">${escapeHtml(title)}</h3><p>Estrutura reaproveitada do Tech Hits · dados locais do TecPlay</p></div><button class="btn btn-ghost icon-btn" type="button" title="Fechar" aria-label="Fechar" data-action="techplay-reference-close">${icon('close')}</button></div><div class="modal-body techplay-reference-modal-body">${body}<div class="techplay-reference-modal-message" role="status" aria-live="polite"></div></div></section></div>`;
}
function renderTechPlayReferenceModal(resources, moduleKey, action, panel = '') {
  const root = document.getElementById('modalRoot');
  if (!root) return;
  root.techPlayReferenceResources = resources || [];
  root.innerHTML = techPlayReferenceModalMarkup(moduleKey, action, resources || [], panel);
}
async function openTechPlayReferenceModal(moduleKey, action) {
  const module = techPlayModuleUi(moduleKey);
  if (!module) return;
  try {
    const data = await requestCached(techPlayModulePath(moduleKey));
    renderTechPlayReferenceModal(data.resources || [], moduleKey, action);
  } catch (error) { toast(error.message, true); }
}
async function refreshTechPlayReferenceModal(root, panel = '') {
  const modal = root.querySelector('[data-techplay-reference-modal]');
  if (!modal) return;
  const moduleKey = modal.dataset.moduleKey;
  const action = modal.dataset.referenceAction;
  const data = await requestCached(techPlayModulePath(moduleKey));
  renderTechPlayReferenceModal(data.resources || [], moduleKey, action, panel || modal.dataset.referencePanel || '');
}
async function refreshTechPlayModuleRoot(root) {
  if (!root) return;
  const moduleKey = root.dataset.moduleKey;
  const playlistId = root.dataset.moduleContext === 'true' ? root.closest('[data-playlist-editor]')?.dataset.playlistId || '' : '';
  const query = playlistId ? `?playlistId=${encodeURIComponent(playlistId)}` : '';
  const data = await request(`${techPlayModulePath(moduleKey)}${query}`);
  if (moduleKey === 'youtube') root.techPlayYoutubeResources = data.resources || [];
  if (moduleKey === 'frame') {
    const quickActions = root.querySelector('.techplay-reference-quick-actions');
    if (quickActions) quickActions.outerHTML = techPlayReferenceQuickActions(moduleKey, data, root.dataset.moduleContext === 'true');
  }
  const body = root.querySelector('[data-techplay-module-body]');
  if (body) body.innerHTML = moduleKey === 'tiktok' ? techPlayTikTokBodyMarkup(data, root.dataset.moduleContext === 'true') : moduleKey === 'youtube' ? techPlayYouTubeBodyMarkup(data, root.dataset.moduleContext === 'true') : techPlayModuleBodyMarkup(data, root.dataset.moduleContext === 'true');
  root.dataset.techplayHydration = 'ready';
}
async function submitTechPlayYoutubeLiveForm(form) {
  const button = form.querySelector('button[type="submit"]');
  const message = form.closest('[data-techplay-module-view], [data-techplay-reference-modal]')?.querySelector('[data-techplay-youtube-live-message]');
  if (button) button.disabled = true;
  if (message) { message.textContent = 'Gerando o link da live…'; message.classList.remove('is-error', 'is-success'); }
  try {
    const youtubeUrl = new FormData(form).get('youtubeUrl')?.toString().trim() || '';
    const data = await request(`${techPlayModulePath('youtube')}/lives`, { method: 'POST', body: JSON.stringify({ youtubeUrl }) });
    toast('Live do YouTube gerada.');
    const contentRoot = form.closest('[data-techplay-module-view]');
    if (contentRoot) await refreshTechPlayModuleRoot(contentRoot);
    const modalRoot = document.getElementById('modalRoot');
    if (form.closest('[data-techplay-reference-modal]')) await refreshTechPlayReferenceModal(modalRoot);
  } catch (error) {
    if (message) { message.textContent = error.message || 'Não foi possível gerar a live.'; message.classList.add('is-error'); }
    if (button) button.disabled = false;
  }
}
function techPlayTikTokResourceKind(resource) {
  const type = String(resource?.resource_type || '').toLowerCase();
  if (['account', 'profile'].includes(type)) return 'accounts';
  if (['playlist', 'collection'].includes(type)) return 'playlists';
  return 'videos';
}
function techPlayTikTokActionButton(action, title, iconName, resourceId) {
  return `<button class="btn btn-ghost icon-btn" type="button" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}" data-action="${escapeHtml(action)}" data-tiktok-action="${escapeHtml(action)}" data-module-key="tiktok" data-resource-id="${escapeHtml(resourceId)}">${icon(iconName)}</button>`;
}
function techPlayTikTokPlaylistRssUrl(resource) {
  const value = resource?.rss_url || resource?.rssUrl || (resource?.id ? `/api/techplay/public/tiktok/resources/${encodeURIComponent(resource.id)}/rss.xml` : '');
  if (!value) return '';
  try { return new URL(value, window.location.origin).toString(); } catch (_) { return ''; }
}
function techPlayTikTokResourceUrl(resource, kind = 'playlists') {
  return kind === 'playlists' ? techPlayTikTokPlaylistRssUrl(resource) : (resource?.url || '');
}
function techPlayTikTokCopyAction(resource, kind = 'playlists') {
  const value = kind === 'playlists' ? techPlayTikTokPlaylistRssUrl(resource) : (resource?.url || '');
  if (!value) return '';
  const label = kind === 'playlists' ? 'Copiar link XML' : 'Copiar link da conta';
  return `<span class="techplay-tiktok-copy-action"><button class="btn btn-ghost icon-btn" type="button" title="${label}" aria-label="${label}" data-action="techplay-tiktok-copy" data-tiktok-action="copy" data-copy-value="${escapeHtml(value)}">${icon('copy')}</button><span class="techplay-tiktok-copy-feedback" role="status" aria-live="polite"></span></span>`;
}
function techPlayTikTokResourceActions(resource, kind) {
  const copy = techPlayTikTokCopyAction(resource, kind);
  if (kind === 'accounts') {
    return `${copy}${techPlayTikTokActionButton('techplay-tiktok-refresh', 'Atualizar vídeos desta conta', 'refresh', resource.id)}${techPlayTikTokActionButton('techplay-tiktok-disconnect', 'Desconectar esta conta', 'close', resource.id)}`;
  }
  return `${copy}${techPlayTikTokActionButton('techplay-tiktok-open-playlist', 'Abrir playlist', 'arrowRight', resource.id)}${techPlayTikTokActionButton('techplay-module-edit', 'Renomear playlist', 'edit', resource.id)}${techPlayTikTokActionButton('techplay-module-delete', 'Excluir playlist', 'close', resource.id)}`;
}
function techPlayTikTokPublicPlaylistCard(resource) {
  const videos = Number(resource.config?.videos || resource.config?.videoCount || 0);
  const storage = resource.config?.storage || resource.config?.storageLabel || '—';
  const rssUrl = techPlayTikTokPlaylistRssUrl(resource);
  const link = rssUrl
    ? `<a class="techplay-module-resource-link" href="${escapeHtml(rssUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(rssUrl)}</a>`
    : '<small class="techplay-tiktok-resource-muted">Link público ainda não cadastrado</small>';
  return `<article class="techplay-tiktok-public-card" data-techplay-module-resource data-tiktok-resource-kind="playlists" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.id)}" data-resource-name="${escapeHtml(resource.name)}" data-resource-type="${escapeHtml(resource.resource_type || '')}"><div class="techplay-tiktok-public-card-copy"><strong title="${escapeHtml(resource.name)}">${escapeHtml(resource.name)}</strong><div class="techplay-tiktok-resource-meta"><span><strong>${videos}</strong>/20 vídeos</span><span>Armazenamento <strong>${escapeHtml(storage)}</strong></span></div>${link}</div><div class="actions techplay-module-resource-actions">${techPlayTikTokResourceActions(resource, 'playlists')}</div></article>`;
}
function techPlayTikTokResourceCard(resource, module, context = false, kind = 'accounts') {
  const attached = Boolean(resource.attached);
  const targetButton = context
    ? (attached
      ? `<button class="btn btn-ghost icon-btn" title="Desvincular da playlist" aria-label="Desvincular da playlist" data-action="techplay-module-detach" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.id)}">${icon('close')}</button>`
      : `<button class="btn btn-primary icon-btn" title="Usar nesta playlist" aria-label="Usar nesta playlist" data-action="techplay-module-attach" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.id)}">${icon('plus')}</button>`)
    : '';
  const management = !context && techPlayModuleCanManage() ? techPlayTikTokResourceActions(resource, kind) : '';
  const videos = Number(resource.config?.videos || resource.config?.videoCount || 0);
  const storage = resource.config?.storage || resource.config?.storageLabel || '—';
  const metadata = kind === 'accounts'
    ? `<span><strong>${videos}</strong>/20 vídeos</span>`
    : `<span><strong>${videos}</strong>/20 vídeos</span><span>Armazenamento <strong>${escapeHtml(storage)}</strong></span>`;
  const identifier = resource.identifier ? `<small class="techplay-tiktok-resource-identifier">${escapeHtml(resource.identifier)}</small>` : '';
  const resourceUrl = techPlayTikTokResourceUrl(resource, kind);
  const link = resourceUrl ? `<a class="techplay-module-resource-link" href="${escapeHtml(resourceUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(resourceUrl)}</a>` : '<small class="techplay-tiktok-resource-muted">Fonte pública ainda não cadastrada</small>';
  return `<article class="techplay-module-resource-card techplay-tiktok-resource-card ${attached ? 'is-attached' : ''}" draggable="${context ? 'true' : 'false'}" data-techplay-module-resource data-tiktok-resource-kind="${escapeHtml(kind)}" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.id)}" data-resource-name="${escapeHtml(resource.name)}" data-resource-type="${escapeHtml(resource.resource_type || '')}"><div class="techplay-module-resource-icon">${icon(module.icon)}</div><div class="techplay-module-resource-copy"><strong title="${escapeHtml(resource.name)}">${escapeHtml(resource.name)}</strong><div class="techplay-tiktok-resource-meta">${metadata}</div>${identifier}${link}</div><div class="actions techplay-module-resource-actions">${targetButton}${management}</div></article>`;
}
function techPlayTikTokPanelMarkup(resources, module, kind, context = false, activeMode = 'accounts') {
  const isAccounts = kind === 'accounts';
  const types = isAccounts ? ['account', 'profile'] : ['playlist', 'collection'];
  const filtered = resources.filter((resource) => types.includes(String(resource.resource_type || '').toLowerCase()));
  const title = isAccounts ? 'Minhas contas TikTok' : 'Playlists públicas';
  const subtitle = isAccounts ? 'Conecte uma ou mais contas TikTok.' : 'Crie playlists e organize os vídeos públicos.';
  const empty = isAccounts ? 'Nenhuma conta TikTok cadastrada.' : 'Nenhuma playlist criada.';
  const actionLabel = isAccounts ? 'Adicionar conta TikTok' : 'Criar playlist TikTok';
  const resourceType = isAccounts ? 'account' : 'playlist';
  const resourcesMarkup = filtered.length ? filtered.map((resource) => techPlayTikTokResourceCard(resource, module, context, kind)).join('') : `<div class="empty techplay-tiktok-empty-state"><div class="techplay-module-empty-icon">${icon(isAccounts ? 'customers' : 'playlists')}</div><strong>${empty}</strong><span>${isAccounts ? 'Adicione uma conta para começar.' : 'Crie uma playlist para começar.'}</span></div>`;
  return `<div class="techplay-tiktok-mode-panel" data-tiktok-mode-panel="${kind}" ${kind === activeMode ? '' : 'hidden'}><div class="panel-header"><div><h3>${title}</h3><small>${subtitle}</small></div><button class="btn btn-secondary icon-btn" type="button" title="${actionLabel}" aria-label="${actionLabel}" data-action="techplay-module-new" data-module-key="tiktok" data-resource-type="${resourceType}">${icon('plus')}</button></div><div class="techplay-module-resource-list">${resourcesMarkup}</div></div>`;
}
function techPlayTikTokBodyMarkup(data, context = false) {
  const module = techPlayModuleUi(data?.module?.key || data?.moduleKey);
  if (!module) return '<div class="panel"><div class="empty">Módulo indisponível.</div></div>';
  const resources = data.resources || [];
  const activeMode = context ? 'accounts' : (state.tiktokMode === 'playlists' ? 'playlists' : 'accounts');
  return `<section class="panel techplay-module-panel techplay-tiktok-panel" data-techplay-module-panel data-module-key="tiktok"><div class="techplay-tiktok-mode-panels">${techPlayTikTokPanelMarkup(resources, module, 'accounts', context, activeMode)}${techPlayTikTokPanelMarkup(resources, module, 'playlists', context, activeMode)}</div></section>`;
}
function techPlayTikTokQuickActions() {
  return `<div class="techplay-tiktok-quick-actions" role="group" aria-label="Acessos rápidos do TikTok"><button class="btn btn-ghost icon-btn techplay-tiktok-quick-button is-active" type="button" title="Contas TikTok" aria-label="Contas TikTok" aria-pressed="true" data-action="techplay-tiktok-open" data-tiktok-mode="accounts">${icon('customers')}</button><button class="btn btn-ghost icon-btn techplay-tiktok-quick-button" type="button" title="Playlists TikTok" aria-label="Playlists TikTok" aria-pressed="false" data-action="techplay-tiktok-open" data-tiktok-mode="playlists">${icon('playlists')}</button></div>`;
}
function techPlayTikTokModalPanelMarkup(resources, module, kind, activeMode = 'accounts') {
  const isAccounts = kind === 'accounts';
  const types = isAccounts ? ['account', 'profile'] : ['playlist', 'collection'];
  const filtered = resources.filter((resource) => types.includes(String(resource.resource_type || '').toLowerCase()));
  const title = isAccounts ? 'Minhas contas TikTok' : 'Playlists públicas';
  const subtitle = isAccounts ? 'Conecte uma ou mais contas' : '';
  const empty = isAccounts ? 'Nenhuma conta TikTok cadastrada.' : 'Nenhuma playlist criada.';
  const actionLabel = isAccounts ? 'Adicionar nova conta TikTok' : 'Criar nova playlist';
  const resourceType = isAccounts ? 'account' : 'playlist';
  const search = isAccounts ? '' : `<div class="techplay-tiktok-modal-search"><input type="search" data-techplay-tiktok-search placeholder="Pesquisar playlist pelo nome..." autocomplete="off" aria-label="Pesquisar playlist pelo nome"><button class="btn btn-ghost icon-btn" type="button" title="Limpar pesquisa" aria-label="Limpar pesquisa" data-action="techplay-tiktok-search-clear">${icon('close')}</button></div><small class="techplay-tiktok-search-result" data-techplay-tiktok-search-result>Exibindo ${filtered.length} de ${countLabel(filtered.length, 'playlist', 'playlists')}</small>`;
  const resourcesMarkup = filtered.length ? filtered.map((resource) => isAccounts ? techPlayTikTokResourceCard(resource, module, false, kind) : techPlayTikTokPublicPlaylistCard(resource)).join('') : `<div class="empty techplay-tiktok-empty-state"><div class="techplay-module-empty-icon">${icon(isAccounts ? 'customers' : 'playlists')}</div><strong>${empty}</strong><span>${isAccounts ? 'Adicione uma conta para começar.' : 'Crie uma playlist para começar.'}</span></div>`;
  const footer = isAccounts ? `<div class="techplay-tiktok-modal-footer-actions"><button type="button" class="btn btn-secondary" data-action="techplay-tiktok-refresh-all">Atualizar agora</button><button type="button" class="btn btn-danger" data-action="techplay-tiktok-disconnect-active">Desconectar</button></div>` : '';
  return `<section class="techplay-tiktok-modal-panel" data-tiktok-modal-panel="${kind}" ${kind === activeMode ? '' : 'hidden'}><div class="techplay-tiktok-modal-section-header"><div><h4>${title}</h4>${subtitle ? `<p>${subtitle}</p>` : ''}</div><button class="btn btn-ghost icon-btn" type="button" title="${actionLabel}" aria-label="${actionLabel}" data-action="techplay-module-new" data-module-key="tiktok" data-resource-type="${resourceType}">${icon('plus')}</button></div>${search}<div class="techplay-tiktok-modal-list" data-techplay-tiktok-modal-list>${resourcesMarkup}</div>${footer}</section>`;
}
function techPlayTikTokVideoIdentifier(url) {
  const match = String(url || '').match(/\/video\/(\d+)/i);
  return match?.[1] || '—';
}
function techPlayTikTokPreviewMarkup(video) {
  const videoId = video?.videoId || video?.video_id || techPlayTikTokVideoIdentifier(video?.url);
  const embedUrl = /^\d+$/.test(String(videoId || ''))
    ? `https://www.tiktok.com/player/v1/${encodeURIComponent(videoId)}?autoplay=1&muted=0&controls=1&volume_control=1&rel=0`
    : '';
  const player = embedUrl
    ? `<div class="techplay-tiktok-preview-player"><iframe src="${escapeHtml(embedUrl)}" title="Prévia do vídeo TikTok" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe></div>`
    : '<div class="empty techplay-tiktok-preview-empty">Não foi possível preparar a prévia deste vídeo.</div>';
  return `<div class="modal-backdrop techplay-tiktok-preview-backdrop" data-techplay-tiktok-preview-backdrop><section class="modal techplay-tiktok-preview-modal" role="dialog" aria-modal="true" aria-label="Visualizar vídeo TikTok"><div class="modal-header"><h3>Visualizar vídeo</h3><button class="btn btn-ghost icon-btn" type="button" title="Fechar" aria-label="Fechar" data-action="techplay-tiktok-close-preview">${icon('close')}</button></div>${player}</section></div>`;
}
function techPlayTikTokPlaylistEditorMarkup(resource) {
  const videos = Array.isArray(resource?.config?.videoLinks) ? resource.config.videoLinks : [];
  const activeVideos = videos.filter((video) => video?.active !== false).length;
  const sourceUrl = techPlayTikTokPlaylistRssUrl(resource);
  const videoMarkup = videos.length ? videos.map((video, index) => {
    const active = video.active !== false;
    const videoId = video.id || '';
    const thumbnail = video.thumbnailUrl || video.thumbnail_url || '';
    const authorValue = video.authorUsername || video.author_username || video.authorName || video.author_name || '';
    const author = authorValue && !String(authorValue).startsWith('@') ? `@${authorValue}` : authorValue;
    const title = video.caption || video.title || `Vídeo ${index + 1}`;
    const identifier = video.videoId || video.video_id || techPlayTikTokVideoIdentifier(video.url);
    const thumbnailMarkup = /^https:\/\//i.test(String(thumbnail)) ? `<img class="techplay-tiktok-video-thumbnail" src="${escapeHtml(thumbnail)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="techplay-tiktok-video-thumbnail techplay-tiktok-video-thumbnail-placeholder" aria-hidden="true">${icon('tiktok')}</span>`;
    return `<article class="techplay-tiktok-video-card ${active ? 'is-active' : 'is-inactive'}" data-techplay-tiktok-video-card data-video-id="${escapeHtml(videoId)}"><div class="techplay-tiktok-video-main"><span class="techplay-tiktok-video-index">${index + 1}</span><div class="techplay-tiktok-video-content">${thumbnailMarkup}<div class="techplay-tiktok-video-copy"><strong title="${escapeHtml(title)}">${escapeHtml(title)}</strong>${author ? `<span class="techplay-tiktok-video-author">${escapeHtml(author)}</span>` : ''}<small class="techplay-tiktok-video-url">${escapeHtml(video.url || '')} · ID ${escapeHtml(identifier)}</small></div></div></div><div class="actions techplay-tiktok-video-actions"><button class="btn btn-ghost icon-btn" type="button" title="Visualizar" aria-label="Visualizar" data-action="techplay-tiktok-preview-video" data-resource-id="${escapeHtml(resource.id)}" data-video-id="${escapeHtml(videoId)}" data-video-url="${escapeHtml(video.url || '')}">${icon('eye')}</button><button class="btn btn-ghost icon-btn" type="button" title="Editar legenda PT-BR" aria-label="Editar legenda PT-BR" data-action="techplay-tiktok-edit-video" data-resource-id="${escapeHtml(resource.id)}" data-video-id="${escapeHtml(videoId)}">${icon('edit')}</button><button class="btn btn-ghost icon-btn" type="button" title="Mover para o topo" aria-label="Mover para o topo" data-action="techplay-tiktok-move-video" data-resource-id="${escapeHtml(resource.id)}" data-video-id="${escapeHtml(videoId)}" data-direction="top" ${index === 0 ? 'disabled' : ''}>${icon('arrowUp')}</button><button class="btn btn-ghost icon-btn" type="button" title="Mover para o fim" aria-label="Mover para o fim" data-action="techplay-tiktok-move-video" data-resource-id="${escapeHtml(resource.id)}" data-video-id="${escapeHtml(videoId)}" data-direction="bottom" ${index === videos.length - 1 ? 'disabled' : ''}>${icon('arrowDown')}</button><button class="btn btn-ghost techplay-tiktok-video-toggle ${active ? 'is-active' : ''}" type="button" title="${active ? 'Ativado' : 'Desativado'}" aria-label="${active ? 'Ativado' : 'Desativado'}" data-action="techplay-tiktok-toggle-video" data-resource-id="${escapeHtml(resource.id)}" data-video-id="${escapeHtml(videoId)}">${icon(active ? 'check' : 'close')}</button><button class="btn btn-danger icon-btn" type="button" title="Remover" aria-label="Remover" data-action="techplay-tiktok-delete-video" data-resource-id="${escapeHtml(resource.id)}" data-video-id="${escapeHtml(videoId)}">${icon('close')}</button></div></article>`;
  }).join('') : `<div class="empty techplay-tiktok-video-empty"><div class="techplay-module-empty-icon">${icon('tiktok')}</div><strong>Nenhum vídeo cadastrado</strong><span>Adicione um link público do TikTok para começar.</span></div>`;
  return `<div class="techplay-tiktok-playlist-editor" data-techplay-tiktok-playlist-editor><div class="techplay-tiktok-editor-heading"><div><h4>Playlist ${escapeHtml(resource?.name || 'pública')}</h4><p>Vídeos públicos e metadados do TikTok.</p></div></div><section class="techplay-tiktok-link-manager" aria-label="Link da playlist TikTok"><div class="techplay-tiktok-link-row"><input type="text" readonly value="${escapeHtml(sourceUrl)}" placeholder="Link ainda não disponível." aria-label="Link público da playlist"><span class="techplay-tiktok-copy-action"><button class="btn btn-ghost icon-btn" type="button" title="Copiar link XML" aria-label="Copiar link XML" data-action="techplay-tiktok-copy" data-copy-value="${escapeHtml(sourceUrl)}">${icon('copy')}</button><span class="techplay-tiktok-copy-feedback" role="status" aria-live="polite"></span></span></div></section><div class="techplay-tiktok-video-summary"><strong>Cadastrados: ${videos.length}/20</strong><span>Ativos: ${activeVideos}</span></div><div class="techplay-tiktok-video-form"><input type="url" data-techplay-tiktok-video-url placeholder="URL do vídeo, perfil TikTok ou @usuário" aria-label="URL do vídeo, perfil TikTok ou @usuário"><button class="btn btn-ghost icon-btn" type="button" title="Adicionar vídeo" aria-label="Adicionar vídeo" data-action="techplay-tiktok-add-video" data-resource-id="${escapeHtml(resource?.id || '')}">${icon('plus')}</button></div><div class="techplay-tiktok-modal-search"><input type="search" data-techplay-tiktok-video-search placeholder="Pesquisar por título, legenda, perfil, URL ou ID..." autocomplete="off" aria-label="Pesquisar por título, legenda, perfil, URL ou ID"><button class="btn btn-ghost icon-btn" type="button" title="Limpar pesquisa" aria-label="Limpar pesquisa" data-action="techplay-tiktok-video-search-clear">${icon('close')}</button></div><small class="techplay-tiktok-search-result" data-techplay-tiktok-video-search-result>Exibindo ${videos.length} de ${videos.length} vídeos</small><div class="techplay-tiktok-video-list" data-techplay-tiktok-video-list>${videoMarkup}</div><div class="techplay-tiktok-editor-footer"><button class="btn btn-ghost icon-btn" type="button" title="Atualizar metadados" aria-label="Atualizar metadados" data-action="techplay-tiktok-refresh-all">${icon('refresh')}</button></div></div>`;
}
function techPlayTikTokModalMarkup(resources, module, mode = 'accounts', resourceId = '') {
  if (mode === 'playlist-editor') {
    const resource = resources.find((item) => item.id === resourceId) || null;
    return `<div class="modal-backdrop techplay-tiktok-modal-backdrop" data-techplay-tiktok-modal-backdrop><section class="modal techplay-tiktok-modal" role="dialog" aria-modal="true" aria-labelledby="techplayTikTokModalTitle"><div class="modal-header"><h3 id="techplayTikTokModalTitle">Configurar TikTok</h3><button class="btn btn-ghost icon-btn techplay-tiktok-modal-close" type="button" title="Fechar" aria-label="Fechar" data-action="techplay-tiktok-close">${icon('close')}</button></div><div class="modal-body techplay-tiktok-modal-body">${techPlayTikTokPlaylistEditorMarkup(resource)}<div class="techplay-tiktok-modal-message" role="status" aria-live="polite"></div></div></section></div>`;
  }
  const activeMode = mode === 'playlists' ? 'playlists' : 'accounts';
  return `<div class="modal-backdrop techplay-tiktok-modal-backdrop" data-techplay-tiktok-modal-backdrop><section class="modal techplay-tiktok-modal" role="dialog" aria-modal="true" aria-labelledby="techplayTikTokModalTitle"><div class="modal-header"><h3 id="techplayTikTokModalTitle">Configurar TikTok</h3><button class="btn btn-ghost icon-btn techplay-tiktok-modal-close" type="button" title="Fechar" aria-label="Fechar" data-action="techplay-tiktok-close">${icon('close')}</button></div><div class="modal-body techplay-tiktok-modal-body">${techPlayTikTokModalPanelMarkup(resources, module, 'accounts', activeMode)}${techPlayTikTokModalPanelMarkup(resources, module, 'playlists', activeMode)}<div class="techplay-tiktok-modal-message" role="status" aria-live="polite"></div></div></section></div>`;
}
function renderTechPlayTikTokModal(resources, mode = 'accounts', resourceId = '') {
  const root = document.getElementById('modalRoot');
  const module = techPlayModuleUi('tiktok');
  if (!root || !module) return;
  root.dataset.techplayTikTokMode = ['playlists', 'playlist-editor'].includes(mode) ? mode : 'accounts';
  root.dataset.techplayTikTokResourceId = resourceId || '';
  root.techPlayTikTokResources = resources;
  root.innerHTML = techPlayTikTokModalMarkup(resources, module, root.dataset.techplayTikTokMode, root.dataset.techplayTikTokResourceId);
}
async function openTechPlayTikTokModal(mode = 'accounts') {
  try {
    const data = await requestCached(techPlayModulePath('tiktok'));
    renderTechPlayTikTokModal(data.resources || [], mode);
  } catch (error) { toast(error.message, true); }
}
async function refreshTechPlayTikTokModal() {
  const root = document.getElementById('modalRoot');
  if (!root?.querySelector('.techplay-tiktok-modal')) return;
  const data = await requestCached(techPlayModulePath('tiktok'));
  renderTechPlayTikTokModal(data.resources || [], root.dataset.techplayTikTokMode || 'accounts', root.dataset.techplayTikTokResourceId || '');
}
function techPlayTikTokHeading(module, context = false) {
  const title = context ? `<h3>${icon(module.icon)}${escapeHtml(module.label)}</h3>` : `<h2>${escapeHtml(module.label)}</h2>`;
  const wrapper = context ? 'playlist-source-heading' : 'view-header';
  return `<div class="${wrapper} techplay-reference-heading techplay-tiktok-heading"><div><div class="techplay-tiktok-title">${title}</div><${context ? 'small' : 'p'}>${escapeHtml(module.description)}</${context ? 'small' : 'p'}></div>${context ? techPlayTikTokQuickActions() : ''}</div>`;
}
function techPlayTikTokMarkup(data, context = false) {
  const module = techPlayModuleUi(data?.module?.key || data?.moduleKey || 'tiktok');
  return `<div class="${context ? 'playlist-context-source techplay-module-context' : 'techplay-module-page'} techplay-tiktok-view" data-techplay-module-view data-module-key="tiktok" data-module-context="${context ? 'true' : 'false'}">${techPlayTikTokHeading(module, context)}<div data-techplay-module-body>${techPlayTikTokBodyMarkup(data, context)}</div></div>`;
}
function techPlayTikTokShellMarkup(context = false) {
  const module = techPlayModuleUi('tiktok');
  const loading = `<section class="panel techplay-module-panel"><div class="empty techplay-module-loading"><span class="loading-spinner" aria-hidden="true"></span>Carregando TikTok…</div></section>`;
  return `<div class="${context ? 'playlist-context-source techplay-module-context' : 'techplay-module-page'} techplay-tiktok-view" data-techplay-module-view data-module-key="tiktok" data-module-context="${context ? 'true' : 'false'}">${techPlayTikTokHeading(module, context)}<div data-techplay-module-body>${loading}</div></div>`;
}
function techPlayModuleBasePath() {
  const organizationId = state.user?.role === 'SUPER_ADMIN'
    ? document.querySelector('[data-playlist-editor]')?.dataset.orgId || state.playlistOrganizationId || state.organizationId || ''
    : '';
  return organizationId ? `/api/organizations/${encodeURIComponent(organizationId)}` : '/api/org';
}
function techPlayModulePath(moduleKey, suffix = '') { return `${techPlayModuleBasePath()}/techplay/modules/${encodeURIComponent(moduleKey)}${suffix}`; }
function preloadPlaylistEditorData(playlistId, orgId) {
  if (!playlistId) return;
  const base = playlistBase(orgId);
  void requestCached(`${base}/playlists/${encodeURIComponent(playlistId)}`).catch(() => {});
  void requestCached(`${base}/media?includeFolders=1`).catch(() => {});
}
function preloadProgrammingData(playlistId = '') {
  if (!state.user) return;
  const organizationId = state.playlistOrganizationId || state.user.organizationId || '';
  const playlistsPath = state.user.role === 'SUPER_ADMIN' ? `/api/admin/playlists${organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : ''}` : '/api/org/playlists';
  const base = playlistBase(organizationId);
  const scope = activeViewDataScope();
  void requestCached(playlistsPath).then((data) => {
    if (scope !== activeViewDataScope()) return;
    preloadPlaylistPreviewImages(data.playlists || []);
    const selected = (data.playlists || []).find((playlist) => playlist.id === (playlistId || state.lastPlaylistId)) || data.playlists?.[0];
    if (selected) preloadPlaylistEditorData(selected.id, selected.organization_id || organizationId);
  }).catch(() => {});
  void requestCached(`${base}/media/folders`).catch(() => {});
  void requestCached(`${base}/media`).catch(() => {});
  void requestCached(`${base}/media?includeFolders=1`).catch(() => {});
  if (state.user.role === 'SUPER_ADMIN' && !organizationId) return;
  TECHPLAY_MODULE_UI_KEYS.forEach((moduleKey) => {
    const query = playlistId ? `?playlistId=${encodeURIComponent(playlistId)}` : '';
    void requestCached(`${base}/techplay/modules/${encodeURIComponent(moduleKey)}${query}`).catch(() => {});
  });
}
function techPlayModuleResourceCard(resource, module, context = false) {
  const canManage = techPlayModuleCanManage();
  const attached = Boolean(resource.attached);
  const targetButton = context
    ? (attached
      ? `<button class="btn btn-ghost icon-btn" title="Remover da playlist" aria-label="Remover da playlist" data-action="techplay-module-detach" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.id)}">${icon('close')}</button>`
      : `<button class="btn btn-primary icon-btn" title="Adicionar à playlist" aria-label="Adicionar à playlist" data-action="techplay-module-attach" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.id)}">${icon('plus')}</button>`)
    : ((canManage || state.user?.role === 'SUPER_ADMIN') && resource.module_key !== 'frame'
      ? `<button class="btn btn-primary icon-btn" title="Associar a uma playlist" aria-label="Associar a uma playlist" data-action="library-associate" data-association-kind="module" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.id)}" data-org-id="${escapeHtml(resource.organization_id || state.organizationId || '')}">${icon('plus')}</button>`
      : '');
  const resourceLabel = resource.module_key === 'frame' ? 'diagramação' : 'recurso';
  const management = canManage ? `<button class="btn btn-ghost icon-btn" title="Editar ${resourceLabel}" aria-label="Editar ${resourceLabel}" data-action="techplay-module-edit" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.id)}">${icon('edit')}</button><button class="btn btn-danger icon-btn" title="Excluir ${resourceLabel}" aria-label="Excluir ${resourceLabel}" data-action="techplay-module-delete" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.id)}">${icon('trash')}</button>` : '';
  const link = resource.url ? `<a class="techplay-module-resource-link" href="${escapeHtml(resource.url)}" target="_blank" rel="noopener noreferrer">Abrir fonte</a>` : '';
  const identifier = resource.identifier ? `<small>${escapeHtml(resource.identifier)}</small>` : '';
  const typeLabel = resource.resource_type_label || techPlayModuleTypeLabel(module, resource.resource_type);
  return `<article class="techplay-module-resource-card ${attached ? 'is-attached' : ''}" draggable="${context ? 'true' : 'false'}" data-content-orientation="${contentOrientationForModuleResource(resource, resource.module_key)}" data-techplay-module-resource data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.id)}" data-resource-name="${escapeHtml(resource.name)}" data-resource-type="${escapeHtml(resource.resource_type || '')}"><div class="techplay-module-resource-icon">${icon(module.icon)}</div><div class="techplay-module-resource-copy"><strong title="${escapeHtml(resource.name)}">${escapeHtml(resource.name)}</strong><span data-resource-type-label>${escapeHtml(typeLabel)}${attached ? ' · Nesta playlist' : ''}</span>${identifier}${link}</div><div class="actions techplay-module-resource-actions">${targetButton}${management}</div></article>`;
}
function techPlayModuleBodyMarkup(data, context = false) {
  const module = techPlayModuleUi(data?.module?.key || data?.moduleKey);
  if (!module) return '<div class="panel"><div class="empty">Módulo indisponível.</div></div>';
  const moduleKey = moduleKeyFromUi(module);
  const resources = data.resources || [];
  const filter = module.types.length > 1 ? `<div class="techplay-module-filters" role="group" aria-label="Filtrar fontes do módulo"><button type="button" class="techplay-module-filter is-active" data-action="techplay-module-filter" data-module-filter="ALL">Todos</button>${module.types.map(([key, label]) => `<button type="button" class="techplay-module-filter" data-action="techplay-module-filter" data-module-filter="${escapeHtml(key)}">${escapeHtml(label)}</button>`).join('')}</div>` : '';
  const resourceCountLabel = moduleKey === 'frame' ? (resources.length === 1 ? 'diagramação disponível' : 'diagramações disponíveis') : (resources.length === 1 ? 'recurso configurado' : 'recursos configurados');
  return `<section class="panel techplay-module-panel" data-techplay-module-panel data-module-key="${escapeHtml(moduleKey)}"><div class="panel-header"><div><h3>${escapeHtml(module.label)}</h3><small data-content-count>${resources.length} ${resourceCountLabel}${moduleKey === 'frame' ? '' : ' · dados separados por empresa'}</small></div>${context ? '<span class="badge">Biblioteca</span>' : ''}</div>${filter}<div class="techplay-module-resource-list">${resources.length ? resources.map((resource) => techPlayModuleResourceCard(resource, module, context)).join('') : `<div class="empty"><div class="techplay-module-empty-icon">${icon(module.icon)}</div><strong>${escapeHtml(module.emptyTitle)}</strong><span>${escapeHtml(module.emptyCopy)}</span></div>`}</div></section>`;
}
function techPlayModuleMarkup(data, context = false) {
  const module = techPlayModuleUi(data?.module?.key || data?.moduleKey);
  if (!module) return '<div class="panel"><div class="empty">Módulo indisponível.</div></div>';
  const moduleKey = moduleKeyFromUi(module);
  if (moduleKey === 'tiktok') return techPlayTikTokMarkup(data, context);
  const heading = context ? `<div class="playlist-source-heading techplay-reference-heading"><div><h3>${icon(module.icon)}${escapeHtml(module.label)}</h3><small>${escapeHtml(module.description)}</small></div>${techPlayReferenceQuickActions(moduleKey, data, true)}</div>` : `<div class="view-header techplay-reference-heading"><div><h2>${escapeHtml(module.label)}</h2><p>${escapeHtml(module.description)}</p></div>${techPlayReferenceQuickActions(moduleKey, data, false)}</div>`;
  const viewClass = context ? 'playlist-context-source techplay-module-context' : 'techplay-module-page';
  return `<div class="${viewClass}" data-techplay-module-view data-module-key="${escapeHtml(moduleKey)}" data-module-context="${context ? 'true' : 'false'}">${heading}<div data-techplay-module-body>${techPlayModuleBodyMarkup(data, context)}</div></div>`;
}
function moduleKeyFromUi(module) { return Object.entries(TECHPLAY_MODULE_UI_CATALOG).find(([, value]) => value === module)?.[0] || ''; }
function frameLayoutCanvasMarkup(layout, variant = 'mini', footerPreview = null) {
  const zones = Array.isArray(layout?.zones) ? layout.zones : [];
  const vertical = String(layout?.orientation || '').toLowerCase() === 'portrait' || layout?.aspectRatio === '9:16' || /portrait/.test(String(layout?.key || ''));
  return `<div class="frame-layout-canvas frame-layout-canvas--${escapeHtml(variant)}${vertical ? ' is-portrait' : ''}" aria-hidden="true">${zones.map((zone, index) => {
    const isFooter = variant === 'large' && zone.id === 'footer' && footerPreview?.enabled;
    const baseStyle = `left:${Number(zone.x) || 0}%;top:${Number(zone.y) || 0}%;width:${Number(zone.width) || 0}%;height:${Number(zone.height) || 0}%`;
    const style = isFooter
      ? `${baseStyle};background:${escapeHtml(footerPreview.backgroundColor)};color:${escapeHtml(footerPreview.textColor)}`
      : baseStyle;
    const inner = variant !== 'large'
      ? ''
      : isFooter
        ? `<span class="frame-footer-canvas-strip">${escapeHtml(footerPreview.summary || zone.label)}</span><i class="frame-zone-resize-handle" aria-hidden="true"></i>`
        : `${escapeHtml(zone.label)}<i class="frame-zone-resize-handle" aria-hidden="true"></i>`;
    return `<span class="frame-layout-canvas-zone${isFooter ? ' is-footer-preview' : ''}" ${variant === 'large' ? `data-frame-zone-index="${index}"` : ''} style="${style}">${inner}</span>`;
  }).join('')}</div>`;
}
function frameLayoutZoneListMarkup(layout) {
  return (Array.isArray(layout?.zones) ? layout.zones : []).map((zone, index) => `<li><span>${index + 1}</span><strong>${escapeHtml(zone.label)}</strong></li>`).join('');
}
function frameZonePixelSize(zone, orientation) {
  const [width, height] = orientation === 'portrait' ? [1080, 1920] : [1920, 1080];
  return {
    width: Math.max(1, Math.round(width * Number(zone.width) / 100)),
    height: Math.max(1, Math.round(height * Number(zone.height) / 100))
  };
}
function frameZonePixelText(zone, orientation) {
  const { width, height } = frameZonePixelSize(zone, orientation);
  return `${width} × ${height} px`;
}
function syncStageZonePixels(element, zone, orientation) {
  if (!element) return;
  let label = element.querySelector('.frame-zone-pixels');
  if (!label) {
    label = document.createElement('span');
    label.className = 'frame-zone-pixels';
    element.append(label);
  }
  label.textContent = frameZonePixelText(zone, orientation);
  label.title = translateText('Largura × altura recomendadas');
}
function syncFrameZonePixels(card, zone, orientation) {
  if (!card || !zone) return;
  let output = card.querySelector('[data-zone-pixel-size]');
  if (!output) {
    output = document.createElement('small');
    output.className = 'frame-zone-pixel-size';
    output.dataset.zonePixelSize = '';
    card.append(output);
  }
  const size = frameZonePixelSize(zone, orientation);
  output.textContent = `${translateText('Resolução recomendada')} · Full HD · ${size.width} × ${size.height} px`;
}
function frameCustomZonesMarkup(zones) {
  return zones.map((zone, index) => {
    const tone = zone.id === 'footer' ? 'footer' : (index % 4);
    return `<article class="frame-custom-zone" data-frame-zone data-zone-id="${escapeHtml(zone.id)}" data-zone-tone="${tone}"><div class="frame-custom-zone-heading"><span class="frame-zone-badge">${index + 1}</span><strong>${escapeHtml(zone.label || `Região ${index + 1}`)}</strong><small class="frame-custom-zone-dims">${Math.round(zone.width)}% × ${Math.round(zone.height)}%</small><button class="btn btn-ghost icon-btn" type="button" title="Remover região" aria-label="Remover região" data-action="frame-zone-remove" ${zones.length < 2 ? 'disabled' : ''}>${icon('trash')}</button></div><div class="frame-custom-zone-fields"><label>Nome<input data-zone-label maxlength="60" value="${escapeHtml(zone.label)}" required></label><label>Tipo<select data-zone-type><option value="media" ${zone.id !== 'footer' ? 'selected' : ''}>Área de mídia</option><option value="footer" ${zone.id === 'footer' ? 'selected' : ''}>Rodapé interativo</option></select></label><label>X (%)<input data-zone-x type="number" min="0" max="100" step="any" value="${zone.x}"></label><label>Y (%)<input data-zone-y type="number" min="0" max="100" step="any" value="${zone.y}"></label><label>Largura (%)<input data-zone-width type="number" min="4" max="100" step="any" value="${zone.width}"></label><label>Altura (%)<input data-zone-height type="number" min="4" max="100" step="any" value="${zone.height}"></label></div></article>`;
  }).join('');
}
const frameFooterPresetWidgets = Object.freeze({
  'broadcast-bar': ['clock', 'quotes', 'weather', 'logo'],
  'brand-clock': ['logo', 'clock'],
  'weather-clock': ['weather', 'clock'],
  'market-ticker': ['clock', 'quotes'],
  'company-info': ['logo', 'clock', 'weather', 'quotes'],
  'notice-bar': ['clock', 'weather', 'logo'],
  'ticker-bar': ['clock', 'weather', 'logo'],
  'cards-bar': ['clock', 'weather', 'quotes', 'logo'],
  'qr-promo-bar': ['qrcode', 'clock', 'weather', 'logo'],
  modular: ['clock', 'weather', 'logo'],
  canvas: ['clock', 'weather', 'logo'],
  custom: ['logo', 'clock']
});
const FOOTER_BLOCK_TYPE_OPTIONS = Object.freeze([
  ['text', 'Texto / Aviso'],
  ['ticker', 'Ticker rolando'],
  ['clock', 'Relógio'],
  ['date', 'Data'],
  ['weather', 'Clima'],
  ['quotes', 'Cotações'],
  ['qrcode', 'QR Code'],
  ['logo', 'Logo']
]);
const FOOTER_BLOCK_SHAPE_OPTIONS = Object.freeze([
  ['flat', 'Reto'],
  ['rounded', 'Arredondado'],
  ['diagonal-left', 'Corte diagonal'],
  ['diagonal-both', 'Paralelogramo'],
  ['pill', 'Pílula']
]);
function footerBlockCardMarkup(block = {}, index = 0) {
  const type = block.type || 'text';
  const row = block.row === 'top' ? 'top' : 'bottom';
  const shape = block.shape || 'flat';
  const align = block.align || (type === 'text' || type === 'ticker' ? 'left' : 'center');
  const bg = block.backgroundColor || '#12395B';
  const tx = block.textColor || '#FFFFFF';
  return `<div class="frame-footer-block-card" data-footer-block-card data-block-index="${index}">
    <div class="frame-footer-block-head">
      <strong>Bloco ${index + 1}</strong>
      <div class="frame-footer-block-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-footer-block-move="-1" title="Mover para cima">↑</button>
        <button type="button" class="btn btn-ghost btn-sm" data-footer-block-move="1" title="Mover para baixo">↓</button>
        <button type="button" class="btn btn-ghost btn-sm" data-footer-block-remove title="Remover bloco">✕</button>
      </div>
    </div>
    <div class="frame-footer-block-grid">
      <label>Conteúdo<select data-fb-type>${FOOTER_BLOCK_TYPE_OPTIONS.map(([k, l]) => `<option value="${k}" ${type === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Faixa<select data-fb-row><option value="top" ${row === 'top' ? 'selected' : ''}>Superior</option><option value="bottom" ${row === 'bottom' ? 'selected' : ''}>Inferior</option></select></label>
      <label>Largura (%)<input type="number" data-fb-width min="8" max="100" placeholder="Auto" value="${block.widthPercent || ''}"></label>
      <label>Forma<select data-fb-shape>${FOOTER_BLOCK_SHAPE_OPTIONS.map(([k, l]) => `<option value="${k}" ${shape === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Alinhamento<select data-fb-align><option value="left" ${align === 'left' ? 'selected' : ''}>Esquerda</option><option value="center" ${align === 'center' ? 'selected' : ''}>Centro</option><option value="right" ${align === 'right' ? 'selected' : ''}>Direita</option></select></label>
      <label>Fundo<input type="color" data-fb-bg value="${escapeHtml(bg)}"></label>
      <label>Texto<input type="color" data-fb-tx value="${escapeHtml(tx)}"></label>
      <label class="frame-footer-block-wide">Texto ou legenda<input type="text" data-fb-text maxlength="280" placeholder="Texto do aviso, ticker ou legenda do QR" value="${escapeHtml(block.text || '')}"></label>
      <label class="frame-footer-block-wide">URL do QR Code<input type="url" data-fb-qr maxlength="500" placeholder="https://suaempresa.com.br" value="${escapeHtml(block.qrUrl || '')}"></label>
    </div>
  </div>`;
}
function readFooterBlocksFromModal(scope) {
  return [...(scope?.querySelectorAll('[data-footer-block-card]') || [])].map((card, index) => {
    const type = card.querySelector('[data-fb-type]')?.value || 'text';
    const wRaw = Number(card.querySelector('[data-fb-width]')?.value);
    const text = String(card.querySelector('[data-fb-text]')?.value || '').trim();
    const qrUrl = String(card.querySelector('[data-fb-qr]')?.value || '').trim();
    return {
      id: `block-${index + 1}`,
      type,
      row: card.querySelector('[data-fb-row]')?.value === 'top' ? 'top' : 'bottom',
      ...(Number.isFinite(wRaw) && wRaw >= 8 && wRaw <= 100 ? { widthPercent: wRaw } : {}),
      shape: card.querySelector('[data-fb-shape]')?.value || 'flat',
      align: card.querySelector('[data-fb-align]')?.value || 'center',
      backgroundColor: card.querySelector('[data-fb-bg]')?.value || null,
      textColor: card.querySelector('[data-fb-tx]')?.value || null,
      ...(text ? { text } : {}),
      ...(type === 'qrcode' && qrUrl ? { qrUrl } : {})
    };
  });
}
const frameFooterColorPresets = Object.freeze([
  { key: 'broadcast-green', label: 'Verde TV', backgroundColor: '#0B4B28', textColor: '#FFFFFF', accentColor: '#74C344' },
  { key: 'tecplay', label: 'TecPlay Azul', backgroundColor: '#0F172A', textColor: '#FFFFFF', accentColor: '#2B6FD6' },
  { key: 'corporate', label: 'Corporativo', backgroundColor: '#102033', textColor: '#FFFFFF', accentColor: '#38BDF8' },
  { key: 'light', label: 'Claro', backgroundColor: '#F8FAFC', textColor: '#0F172A', accentColor: '#1F63C2' },
  { key: 'graphite', label: 'Grafite', backgroundColor: '#18181B', textColor: '#FAFAFA', accentColor: '#F59E0B' }
]);
const FOOTER_SIZE_OPTIONS = [[0.85, 'Pequeno'], [1, 'Médio'], [1.15, 'Grande'], [1.3, 'Muito grande']];
// Miniatura da faixa do rodapé igual à da TV: as medidas usam a altura da faixa (cqh), como no app.
// Imagens carregadas por <img> precisam do identificador da aba para acessar a empresa selecionada.
function footerLogoDescription(asset) {
  if (!asset) return '';
  const name = asset.original_filename || asset.name || 'Logo';
  const width = Number(asset.width), height = Number(asset.height);
  return width > 0 && height > 0 ? name + ' · ' + width + ' × ' + height + ' px' : name;
}
function syncFooterLogoDescription(modal, assets) {
  const select = modal?.querySelector('[name="footerLogo"]');
  const description = modal?.querySelector('[data-footer-logo-description]');
  if (description) description.textContent = footerLogoDescription(assets.find(asset => String(asset.id) === String(select?.value || '')));
}
function footerLogoPreviewUrl(asset) {
  const url = asset?.url || asset?.thumbnail_url || asset?.thumb_url || '';
  return url ? tabUrl(url) : '';
}
// Forecasts are shared by the diagram and library previews. Keep requests deduplicated.
const footerForecastCache = new Map();
function footerWeatherPreview(item, scope, refresh, organizationBase = "") {
  if (!item) return null;
  const config = item.config || {};
  const lat = config.latitude, lon = config.longitude;
  if (lat == null || lon == null || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) return config.forecast || null;
  const key = [organizationBase, item.organization_id, item.id, lat, lon, config.unit || 'CELSIUS'].join('|');
  let entry = footerForecastCache.get(key);
  if (!entry) {
    entry = { forecast: config.forecast || null, until: 0, listeners: new Map() };
    const age = Date.now() - Date.parse(entry.forecast?.fetchedAt || '');
    if (Number.isFinite(entry.forecast?.currentTemp) && age >= 0 && age < 15 * 60000) entry.until = Date.now() + 15 * 60000 - age;
    footerForecastCache.set(key, entry);
  }
  if (Date.now() >= entry.until) {
    if (scope && refresh) entry.listeners.set(scope, refresh);
    if (!entry.pending) {
      const query = new URLSearchParams({ latitude: String(lat), longitude: String(lon), unit: config.unit || 'CELSIUS' });
      const path = organizationBase ? organizationBase + '/techplay/modules/weather/forecast?' + query : techPlayModulePath('weather', '/forecast?' + query);
      entry.pending = request(path).then(data => {
        if (data.forecast) entry.forecast = data.forecast;
        entry.until = Date.now() + 15 * 60000;
      }).catch(() => { entry.until = Date.now() + 60000; }).finally(() => {
        entry.pending = null;
        const listeners = [...entry.listeners]; entry.listeners.clear();
        for (const [element, update] of listeners) if (element.isConnected) update();
      });
    }
  }
  return entry.forecast;
}
function footerWeatherIcon(code) {
  if (![0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99].includes(code)) return '—';
  const cloud = '<path d="M6 18h12a4 4 0 0 0 .4-8 6 6 0 0 0-11-1.5A4.8 4.8 0 0 0 6 18z"/>';
  const sun = '<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>';
  let paths = cloud;
  if (code === 0) paths = sun;
  else if (code === 1 || code === 2) paths = '<path d="M5 10a5 5 0 0 1 8-6m-3-3v2M3 5l2 2M1 11h3"/>' + cloud;
  else if (code === 45 || code === 48) paths = cloud + '<path d="M4 20h16m-14 3h12"/>';
  else if (code >= 51 && code <= 67 || code >= 80 && code <= 82) paths = cloud + '<path d="m8 20-1 3m6-3-1 3m6-3-1 3"/>';
  else if (code >= 71 && code <= 77 || code === 85 || code === 86) paths = cloud + '<path d="M8 20v3m5-3v3m5-3v3"/>';
  else if (code >= 95) paths = cloud + '<path d="m13 17-3 4h4l-3 3"/>';
  return '<svg class="footer-weather-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
}
function footerWeatherDisplay(state = {}, locale = 'pt-BR') {
  const forecast = state.weatherForecast || {};
  const numeric = v => v !== null && v !== undefined && Number.isFinite(Number(v));
  const dayLabel = (date) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return '—';
    return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z')).replace('-feira', '').replace(/^./, c => c.toUpperCase());
  };
  const count = Math.max(1, Math.min(7, Number(state.forecastDays) || 2));
  const days = Array.from({ length: count }, (_, i) => i).map(i => {
    const d = forecast.days?.[i] || {};
    return { label: d.date ? dayLabel(d.date) : (i === 0 ? ({ 'pt-BR': 'Hoje', 'en-US': 'Today', 'es-ES': 'Hoy' }[locale] || 'Hoje') : '—'), icon: numeric(d.code) ? footerWeatherIcon(Number(d.code)) : '—', range: numeric(d.min) && numeric(d.max) ? Math.round(d.min) + '° ' + Math.round(d.max) + '°' : '—' };
  });
  const today = forecast.days?.[0]?.date;
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(today || '');
  const weekday = validDate
    ? new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(new Date(today + 'T12:00:00Z'))
    : new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: state.timezone || 'America/Sao_Paulo' }).format(new Date());
  return { temp: numeric(forecast.currentTemp) ? Math.round(forecast.currentTemp) + '°' : '—', weekday: weekday.replace(/^./, c => c.toUpperCase()), days };
}
function footerForecastCaption(day) {
  return day.label;
}
const footerBannerFonts = {
  system: ['Padrão', 'system-ui, sans-serif'],
  sans: ['Sem serifa', 'Arial, sans-serif'],
  condensed: ['Condensada', "'Roboto Condensed', 'Arial Narrow', sans-serif"],
  serif: ['Serifada', 'Georgia, serif'],
  mono: ['Monoespaçada', 'monospace'],
  light: ['Leve', "'Helvetica Neue', Arial, sans-serif"],
  medium: ['Média', "'Segoe UI', Arial, sans-serif"],
  rounded: ['Arredondada', "ui-rounded, 'Arial Rounded MT Bold', sans-serif"],
  handwritten: ['Manuscrita', "cursive"],
  bold: ['Forte', "Arial, sans-serif"]
};
function footerBannerFontKey(value) {
  return Object.hasOwn(footerBannerFonts, value) ? value : 'system';
}
function footerFontPickerMarkup(value) {
  localizedText('Leve', 'Light', 'Ligera');
  localizedText('Média', 'Medium', 'Media');
  localizedText('Arredondada', 'Rounded', 'Redondeada');
  localizedText('Manuscrita', 'Handwritten', 'Manuscrita');
  localizedText('Forte', 'Heavy', 'Fuerte');
  const key = footerBannerFontKey(value);
  return `<div class="footer-font-picker"><span>Fonte</span><select name="footerBannerFont" hidden aria-hidden="true">${Object.entries(footerBannerFonts).map(([id, [label]]) => `<option value="${id}" ${id === key ? 'selected' : ''}>${escapeHtml(translateText(label))}</option>`).join('')}</select><button type="button" class="footer-font-trigger" data-footer-font-open aria-haspopup="listbox" aria-expanded="false">${escapeHtml(translateText(footerBannerFonts[key][0]))} ▴</button></div>`;
}
function syncFooterFontPickers(scope) {
  scope?.querySelectorAll('.footer-font-picker').forEach(picker => {
    const select = picker.querySelector('select');
    const button = picker.querySelector('[data-footer-font-open]');
    if (select && button) button.textContent = translateText(footerBannerFonts[footerBannerFontKey(select.value)][0]) + ' ▴';
  });
}
let footerFontPopup = null;
function closeFooterFontPopup() {
  if (!footerFontPopup) return;
  footerFontPopup.button.setAttribute('aria-expanded', 'false');
  footerFontPopup.element.remove();
  footerFontPopup = null;
}
if (typeof document !== 'undefined') document.addEventListener('click', event => {
  const button = event.target.closest?.('[data-footer-font-open]');
  if (!button) {
    if (!event.target.closest?.('.footer-font-popup')) closeFooterFontPopup();
    return;
  }
  const wasOpen = footerFontPopup?.button === button;
  closeFooterFontPopup();
  if (wasOpen) return;
  const select = button.closest('.footer-font-picker').querySelector('select');
  const popup = document.createElement('div');
  popup.className = 'footer-font-popup';
  popup.setAttribute('role', 'listbox');
  for (const [key, [label, stack]] of Object.entries(footerBannerFonts)) {
    const option = document.createElement('button');
    option.type = 'button';
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', String(select.value === key));
    option.style.fontFamily = stack;
    option.textContent = translateText(label);
    option.addEventListener('click', () => {
      select.value = key;
      syncFooterFontPickers(select.parentElement.parentElement);
      closeFooterFontPopup();
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
      button.focus();
    });
    popup.append(option);
  }
  document.body.append(popup);
  const rect = button.getBoundingClientRect();
  const width = Math.min(Math.max(180, rect.width), window.innerWidth - 8);
  popup.style.width = width + 'px';
  const above = Math.max(0, rect.top - 8);
  const below = Math.max(0, window.innerHeight - rect.bottom - 8);
  const openAbove = above >= Math.min(popup.scrollHeight, below);
  const height = Math.min(popup.scrollHeight, openAbove ? above : below);
  popup.style.left = Math.max(4, Math.min(rect.left, window.innerWidth - width - 4)) + 'px';
  popup.style.top = (openAbove ? Math.max(4, rect.top - height - 4) : rect.bottom + 4) + 'px';
  popup.style.maxHeight = height + 'px';
  footerFontPopup = { button, element: popup };
  button.setAttribute('aria-expanded', 'true');
  popup.querySelector('[aria-selected="true"]')?.focus();
});
if (typeof document !== 'undefined') document.addEventListener('keydown', event => {
  if (!footerFontPopup) return;
  if (event.key === 'Escape') {
    const button = footerFontPopup.button;
    closeFooterFontPopup(); button.focus(); event.stopPropagation();
  } else if (['ArrowUp', 'ArrowDown'].includes(event.key)) {
    const options = [...footerFontPopup.element.querySelectorAll('button')];
    const index = options.indexOf(document.activeElement);
    options[(index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length]?.focus();
    event.preventDefault();
  } else if (event.key === 'Tab') closeFooterFontPopup();
});
function footerHasSplitBanner(layoutStyle, bannerMessages = []) {
  return ['split-banner', 'ticker-bar'].includes(layoutStyle) ||
    (layoutStyle === 'classic' && bannerMessages.length > 0);
}

function syncFooterBannerStyle(target, scope) {
  const style = scope?.querySelector('[name="footerLayoutStyle"]');
  const mode = scope?.querySelector('[name="footerBannerMode"]');
  if (!style || !mode) return;
  if (target === mode && ['classic', 'split-banner', 'ticker-bar'].includes(style.value)) {
    if (mode.value === 'ticker') style.value = 'ticker-bar';
    else if (style.value === 'ticker-bar') style.value = 'split-banner';
  } else if (target === style) {
    if (style.value === 'ticker-bar') mode.value = 'ticker';
    else if (style.value === 'split-banner') mode.value = 'static';
  }
}

function footerTvBarMarkup(state = {}) {
  const lang = ['en', 'es'].includes(state.language) ? state.language : 'pt';
  const locale = { pt: 'pt-BR', en: 'en-US', es: 'es-ES' }[lang];
  const words = { pt: { today: 'Hoje', USD: 'Dólar', EUR: 'Euro', GBP: 'Libra', logo: 'SUA LOGO' }, en: { today: 'Today', USD: 'Dollar', EUR: 'Euro', GBP: 'Pound', logo: 'YOUR LOGO' }, es: { today: 'Hoy', USD: 'Dólar', EUR: 'Euro', GBP: 'Libra', logo: 'TU LOGO' } }[lang];
  const money = (value) => `R$ ${lang === 'en' ? value.toFixed(2) : value.toFixed(2).replace('.', ',')}`;
  const now = new Date();
  const tz = String(state.timezone || 'America/Sao_Paulo').trim() || 'America/Sao_Paulo';
  const fmtTz = (opts) => { try { return new Intl.DateTimeFormat(locale, { ...opts, timeZone: tz }).format(now); } catch (_) { return new Intl.DateTimeFormat(locale, opts).format(now); } };
  const weekday = fmtTz({ weekday: 'long' }).replace('-feira', '');
  const date = fmtTz({ day: '2-digit', month: '2-digit' });
  const time = (() => { try { return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }).format(now); } catch (_) { return now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); } })();
  const pairs = (Array.isArray(state.currencyPairs) ? state.currencyPairs : ['USD/BRL', 'EUR/BRL']).map((pair) => ({ 'USD/BRL': [words.USD, money(5.74)], 'EUR/BRL': [words.EUR, money(6.2)], 'GBP/BRL': [words.GBP, money(7.3)] })[pair]).filter(Boolean);
  const logoShape = ['diagonal', 'pill', 'none'].includes(state.logoAccentShape) ? state.logoAccentShape : (state.logoPill ? 'pill' : 'none');
  const bannerLines = Array.isArray(state.bannerMessages) && state.bannerMessages.length ? state.bannerMessages : (state.bannerText ? [state.bannerText] : []);
  const layoutStyle = state.layoutStyle || (bannerLines.length > 0 ? 'split-banner' : 'classic');
  const bannerAlign = ['left', 'center', 'right'].includes(state.bannerAlign) ? state.bannerAlign : 'left';
  const isTicker = layoutStyle === 'ticker-bar' || state.bannerMode === 'ticker';
  const isSplit = footerHasSplitBanner(layoutStyle, bannerLines);
  const monthName = fmtTz({ month: 'long' }).replace(/^./, (c) => c.toUpperCase());
  const weekdayCap = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  const tomorrowCap = new Date(Date.now() + 86400000).toLocaleDateString(locale, { weekday: 'long' }).replace('-feira', '').replace(/^./, (c) => c.toUpperCase());
  const weather = footerWeatherDisplay(state, locale);
  const tempWord = { pt: 'Temperatura', en: 'Temperature', es: 'Temperatura' }[lang];
  const qrGlyph = `<span class="tvbar-qr-box" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 3h7v7H3V3zm2 2v3h3V5H5zm9-2h7v7h-7V3zm2 2v3h3V5h-3zM3 14h7v7H3v-7zm2 2v3h3v-3H5zm9-2h2v2h-2v-2zm3 0h4v2h-4v-2zm-3 3h3v4h-3v-4zm4 2h3v2h-3v-2z"/></svg></span>`;
  const configuredLogoScale = Number(state.logoScale) || 1;
  const logoScale = Number(Math.min(1.3, Math.max(0.85, configuredLogoScale * 1.1)).toFixed(3));
  const fontKey = footerBannerFontKey(state.bannerFont);
  const fontWeight = { light: 300, medium: 500, bold: 800 }[fontKey] || 400;
  const styleVars = `--tvbar-bg:${escapeHtml(state.backgroundColor || '#0F172A')};--tvbar-text:${escapeHtml(state.textColor || '#FFFFFF')};--tvbar-accent:${escapeHtml(state.accentColor || '#2B6FD6')};--tvbar-sep:${escapeHtml(state.separatorColor || state.accentColor || '#2B6FD6')};--tvbar-banner-bg:${escapeHtml(state.bannerBackgroundColor || '#12395B')};--tvbar-banner-text:${escapeHtml(state.bannerTextColor || '#FFFFFF')};--tvbar-banner-font:${footerBannerFonts[fontKey][1]};--tvbar-normal-weight:${fontWeight};--tvbar-bold-weight:${fontWeight === 800 ? 900 : 700};--tvbar-ts:${Number(state.textScale) || 1};--tvbar-ls:${logoScale}`;
  if (layoutStyle === 'canvas' && typeof window.renderFooterCanvasPreview === 'function') {
    return window.renderFooterCanvasPreview(state);
  }
  if (layoutStyle === 'modular' && Array.isArray(state.blocks) && state.blocks.length) {
    const renderModBlock = (b) => {
      const bStyle = `${b.widthPercent ? `flex:0 1 ${b.widthPercent}%;` : 'flex:1 1 0;'}${b.backgroundColor ? `background:${escapeHtml(b.backgroundColor)};` : ''}${b.textColor ? `color:${escapeHtml(b.textColor)};` : ''}text-align:${escapeHtml(b.align || 'center')};justify-content:${b.align === 'left' ? 'flex-start' : b.align === 'right' ? 'flex-end' : 'center'};`;
      let inner = '';
      if (b.type === 'text') inner = `<span class="tvbar-mod-text">${escapeHtml(b.text || 'Aviso personalizado')}</span>`;
      else if (b.type === 'ticker') inner = `<span class="tvbar-marquee"><span>${escapeHtml(b.text || bannerLines.join('  •  ') || 'Notícias e avisos em destaque...')}</span></span>`;
      else if (b.type === 'clock') inner = `<span class="tvbar-col"><b>${time}</b><small>${escapeHtml(weekdayCap)}</small></span>`;
      else if (b.type === 'date') inner = `<span class="tvbar-col"><b>${fmtTz({ day: '2-digit' })}</b><small>${escapeHtml(monthName)}</small></span>`;
      else if (b.type === 'weather') inner = `<span class="tvbar-weather-group"><span class="tvbar-col"><b>${weather.temp}</b><small>${tempWord}</small></span>${weather.days.map(d => `<span class="tvbar-col"><i>${d.icon}</i><small>${escapeHtml(footerForecastCaption(d))}</small></span>`).join('')}</span>`;
      else if (b.type === 'quotes') inner = `<span class="tvbar-col"><b>${pairs[0]?.[1] || '—'}</b><small>${escapeHtml(pairs[0]?.[0] || words.USD)}</small></span>`;
      else if (b.type === 'qrcode') inner = `<span class="tvbar-qr-wrap">${qrGlyph}${b.text ? `<small>${escapeHtml(b.text)}</small>` : ''}</span>`;
      else if (b.type === 'logo') inner = `<span class="tvbar-logo">${state.logoThumbUrl ? `<img src="${escapeHtml(state.logoThumbUrl)}" alt="">` : `<b>${words.logo}</b>`}</span>`;
      return `<span class="tvbar-mod-block is-shape-${escapeHtml(b.shape || 'flat')}" style="${bStyle}">${inner}</span>`;
    };
    const topBlocks = state.blocks.filter((b) => b.row === 'top');
    const bottomBlocks = state.blocks.filter((b) => b.row !== 'top');
    const twoRows = topBlocks.length > 0 && bottomBlocks.length > 0;
    return `<span class="tvbar tvbar--modular${twoRows ? ' is-two-rows' : ''}" style="${styleVars}">${topBlocks.length ? `<span class="tvbar-mod-row">${topBlocks.map(renderModBlock).join('')}</span>` : ''}${bottomBlocks.length ? `<span class="tvbar-mod-row">${bottomBlocks.map(renderModBlock).join('')}</span>` : ''}</span>`;
  }
  const hasDiagLogo = isSplit && logoShape === 'diagonal' && (state.widgets || []).includes('logo');
  const blocks = (state.widgets || []).map((key) => {
    if (isSplit) {
      if (key === 'clock') return `<span class="tvbar-col"><b>${fmtTz({ day: '2-digit' })}</b><small>${escapeHtml(monthName)}</small></span><span class="tvbar-col tvbar-col--slant"><b>${time}</b><small>${escapeHtml(weekdayCap)}</small></span>`;
      if (key === 'weather') return `<span class="tvbar-col"><b>${weather.temp}</b><small>${tempWord}</small></span>${weather.days.map(d => `<span class="tvbar-col"><i>${d.icon}</i><small>${escapeHtml(footerForecastCaption(d))}</small></span>`).join('')}`;
      if (key === 'quotes') return `<span class="tvbar-quotes">${pairs.map(([name, value]) => `<span><em>${name}</em><b>${value}</b></span>`).join('')}</span>`;
      if (key === 'qrcode') return `<span class="tvbar-qr-wrap">${qrGlyph}${state.qrLabel ? `<small>${escapeHtml(state.qrLabel)}</small>` : ''}</span>`;
      if (key === 'logo' && !hasDiagLogo) return `<span class="tvbar-logo${logoShape === 'pill' ? ' is-pill' : ''}">${state.logoThumbUrl ? `<img src="${escapeHtml(state.logoThumbUrl)}" alt="">` : `<b>${words.logo}</b>`}</span>`;
      return '';
    }
    if (key === 'clock') return `<span class="tvbar-clock"><b>${time}</b><span class="tvbar-date"><b>${escapeHtml(weekdayCap)}</b><em>${date}</em></span></span>`;
    if (key === 'quotes') return `<span class="tvbar-quotes">${pairs.map(([name, value]) => `<span><em>${name}</em><b>${value}</b></span>`).join('')}</span>`;
    if (key === 'weather') return `<span class="tvbar-weather"><span class="tvbar-col"><b>${weather.temp}</b><small>${tempWord}</small></span>${weather.days.map(d => `<span><i>${d.icon}</i><span><em>${escapeHtml(footerForecastCaption(d))}</em></span></span>`).join('')}</span>`;
    if (key === 'qrcode') return `<span class="tvbar-qr-wrap">${qrGlyph}${state.qrLabel ? `<small>${escapeHtml(state.qrLabel)}</small>` : ''}</span>`;
    if (key === 'logo') return `<span class="tvbar-logo${logoShape === 'pill' ? ' is-pill' : logoShape === 'diagonal' ? ' is-diagonal' : ''}">${state.logoThumbUrl ? `<img src="${escapeHtml(state.logoThumbUrl)}" alt="">` : `<b>${words.logo}</b>`}</span>`;
    return '';
  }).filter(Boolean);
  const sep = `<i class="tvbar-sep ${state.separatorStyle === 'slash' ? 'is-slash' : 'is-chevron'}" aria-hidden="true"></i>`;
  const html = blocks.map((block, index) => (!isSplit && layoutStyle !== 'cards-bar' && layoutStyle !== 'qr-promo-bar' && index > 0 && !block.startsWith('<span class="tvbar-logo') ? sep : '') + block).join('');
  if (layoutStyle === 'cards-bar') {
    const cards = blocks.map((block) => `<span class="tvbar-card">${block}</span>`).join('');
    return `<span class="tvbar tvbar--cards" style="${styleVars}">${cards || '<em>Rodapé</em>'}</span>`;
  }
  if (layoutStyle === 'qr-promo-bar') {
    const promo = bannerLines[0] || translateText('Ofertas da semana!');
    const kicker = state.qrLabel || translateText('Aponte a câmera');
    const sideBlocks = blocks.filter((b) => !b.includes('tvbar-qr-wrap')).join('');
    return `<span class="tvbar tvbar--qr-promo" style="${styleVars}"><span class="tvbar-qr-promo-hero"><span class="tvbar-qr-box">${qrGlyph.replace('<span class="tvbar-qr-box" aria-hidden="true">', '').replace(/<\/span>$/, '')}</span><span class="tvbar-qr-promo-copy" style="text-align:${bannerAlign}"><span class="tvbar-qr-promo-kicker">${escapeHtml(kicker)}</span><strong class="tvbar-qr-promo-title">${escapeHtml(promo)}</strong></span></span>${sideBlocks ? `<span class="tvbar-qr-promo-side">${sideBlocks}</span>` : ''}</span>`;
  }
  if (isSplit) {
    const noticeCopy = isTicker ? bannerLines.join('   •   ') : (bannerLines[0] || '');
    const diagOverlay = hasDiagLogo ? `<span class="tvbar-logo-rising">${state.logoThumbUrl ? `<img src="${escapeHtml(state.logoThumbUrl)}" alt="">` : `<b>${words.logo}</b>`}</span>` : '';
    const bannerInner = isTicker ? `<span class="tvbar-marquee"><span>${escapeHtml(noticeCopy ? `${noticeCopy}   •   `.repeat(2) : '')}</span></span>` : `<span style="text-align:${bannerAlign}">${escapeHtml(noticeCopy)}</span>`;
    return `<span class="tvbar tvbar--split${hasDiagLogo ? ' has-rising-logo' : ''}${isTicker ? ' is-ticker' : ''}${html ? '' : ' is-banner-only'}" style="${styleVars}"><span class="tvbar-banner">${bannerInner}</span>${html ? `<span class="tvbar-lower">${html}</span>` : ''}${diagOverlay}</span>`;
  }
  return `<span class="tvbar" style="${styleVars}">${html || '<em>Rodapé</em>'}</span>`;
}
// Como o app de TV: cada texto da faixa encolhe (até 45%) até caber no espaço dele, em vez de ser cortado.
function fitTvBars(scope = document) {
  scope.querySelectorAll?.('.tvbar b, .tvbar em').forEach((el) => {
    el.style.fontSize = '';
    const base = parseFloat(getComputedStyle(el).fontSize);
    if (!base) return;
    let size = base;
    while (el.scrollWidth > el.clientWidth + 1 && size > base * 0.45) { size *= 0.92; el.style.fontSize = `${size}px`; }
  });
  // Textos do mesmo tipo (as duas temperaturas, as duas moedas...) ficam do mesmo tamanho: o menor do grupo.
  scope.querySelectorAll?.('.tvbar').forEach((bar) => {
    for (const selector of ['.tvbar-weather b', '.tvbar-weather em', '.tvbar-quotes b', '.tvbar-quotes em', '.tvbar-date b, .tvbar-date em']) {
      const items = [...bar.querySelectorAll(selector)];
      const smallest = Math.min(...items.map((el) => parseFloat(getComputedStyle(el).fontSize)));
      if (items.length > 1 && Number.isFinite(smallest)) items.forEach((el) => { el.style.fontSize = `${smallest}px`; });
    }
  });
}
new MutationObserver((records) => {
  if (records.some((record) => [...record.addedNodes].some((node) => node.nodeType === 1 && (node.matches?.('.tvbar') || node.querySelector?.('.tvbar'))))) requestAnimationFrame(() => fitTvBars(document));
}).observe(document.body, { childList: true, subtree: true });
window.addEventListener('resize', () => requestAnimationFrame(() => fitTvBars(document)));
function frameFooterEditorMarkup(config = {}, mediaAssets = [], weatherResources = [], resourceId = '', opts = {}) {
  const footer = config.footer || {};
  const standalone = Boolean(opts?.standalone);
  const footerResources = Array.isArray(opts?.footerResources) ? opts.footerResources : [];
  const selected = new Set(footer.widgets || frameFooterPresetWidgets[footer.templateKey || 'company-info']);
  const choices = [['logo', 'Logo da empresa', 'brand'], ['clock', 'Hora', 'clock'], ['weather', 'Previsão do tempo', 'weather'], ['quotes', 'Cotações monetárias', 'currency'], ['qrcode', 'QR Code', 'eye']];
  const logoOptions = mediaAssets.filter((asset) => asset.media_type === 'IMAGE').map((asset) => `<option value="${escapeHtml(asset.id)}" ${footer.logoAssetId === asset.id ? 'selected' : ''}>${escapeHtml(asset.original_filename || asset.name || 'Imagem')}</option>`).join('');
  const weatherOptions = weatherResources.map((item) => `<option value="${escapeHtml(item.id)}" ${footer.weatherResourceId === item.id ? 'selected' : ''}>${escapeHtml(item.name || item.identifier || 'Previsão')}</option>`).join('');
  const timezoneOptions = typeof window.footerTimezoneOptionsMarkup === 'function'
    ? window.footerTimezoneOptionsMarkup(footer.timezone || 'America/Sao_Paulo')
    : `<option value="${escapeHtml(footer.timezone || 'America/Sao_Paulo')}" selected>${escapeHtml(footer.timezone || 'America/Sao_Paulo')}</option>`;
  const bg = footer.backgroundColor || '#0F172A';
  const tx = footer.textColor || '#FFFFFF';
  const ac = footer.accentColor || '#2B6FD6';
  const bannerBg = footer.bannerBackgroundColor || '#12395B';
  const bannerTx = footer.bannerTextColor || '#FFFFFF';
  const layoutStyle = ['classic', 'split-banner', 'ticker-bar', 'cards-bar', 'qr-promo-bar', 'modular', 'canvas'].includes(footer.layoutStyle) ? footer.layoutStyle : 'classic';
  const bannerAlign = ['left', 'center', 'right'].includes(footer.bannerAlign) ? footer.bannerAlign : 'left';
  const bannerMode = footer.bannerMode === 'ticker' || layoutStyle === 'ticker-bar' ? 'ticker' : 'static';
  const bannerMessagesText = Array.isArray(footer.bannerMessages) && footer.bannerMessages.length ? footer.bannerMessages.join('\n') : (footer.bannerText || '');
  const bannerRotation = Number(footer.bannerRotationSeconds) || 12;
  const savedBlocks = Array.isArray(footer.blocks) ? footer.blocks : [];
  const savedCanvasLayers = Array.isArray(footer.canvasLayers) ? footer.canvasLayers : [];
  const logoPill = Boolean(footer.logoPill || (() => { try { return localStorage.getItem(`tecplay-footer-pill:${resourceId || footer.logoAssetId || ''}`) === '1'; } catch { return false; } })());
  const logoShape = ['diagonal', 'pill', 'none'].includes(footer.logoAccentShape) ? footer.logoAccentShape : (logoPill ? 'pill' : 'none');
  const colorPresetsMarkup = frameFooterColorPresets.map((preset) => `<button type="button" class="frame-footer-color-preset" data-footer-color-preset="${preset.key}" data-bg="${preset.backgroundColor}" data-text="${preset.textColor}" data-accent="${preset.accentColor}"><span class="frame-footer-preset-swatches"><i style="background:${preset.backgroundColor}"></i><i style="background:${preset.accentColor}"></i><i style="background:${preset.textColor}"></i></span>${escapeHtml(preset.label)}</button>`).join('');
  const bannerEditorMarkup = `<div class="footer-banner-quick-editor">
    <label class="frame-footer-banner-field"><span>Texto da faixa de avisos</span><textarea name="footerBannerMessages" rows="2" maxlength="1200" placeholder="Digite os avisos que serão exibidos na TV">${escapeHtml(bannerMessagesText)}</textarea></label>
    <label>Exibição<select name="footerBannerMode"><option value="static" ${bannerMode === 'static' ? 'selected' : ''}>Alternar frases</option><option value="ticker" ${bannerMode === 'ticker' ? 'selected' : ''}>Rolagem contínua</option></select></label>
    ${footerFontPickerMarkup(footer.bannerFont)}
  </div>`;
  const libraryPicker = standalone ? '' : `<label class="footer-compact-library">Rodapé da Biblioteca<select data-frame-footer-library-pick><option value="">Escolher outro rodapé…</option><optgroup label="Modelos prontos">${(window.FOOTER_LIBRARY_PRESETS || []).map(p => `<option value="preset:${escapeHtml(p.key)}">${escapeHtml(p.name)}</option>`).join('')}</optgroup>${footerResources.length ? `<optgroup label="Meus rodapés">${footerResources.map(r => `<option value="res:${escapeHtml(r.id)}">${escapeHtml(r.name)}</option>`).join('')}</optgroup>` : ''}</select></label>`;
  const footerTuningMarkup = standalone ? '' : `<div class="frame-footer-tuning">
      ${libraryPicker}
      ${bannerEditorMarkup}
      <div class="footer-quick-tune-grid">
        <div class="frame-footer-option-block" data-footer-option-for="logo">
          <span class="frame-footer-option-title">Logo da empresa</span>
          <div class="frame-footer-logo-row">
            <select name="footerLogo" aria-label="Logo da empresa"><option value="">Sem logo</option>${logoOptions}</select>
            <button type="button" class="btn btn-secondary btn-sm" data-action="footer-logo-upload">${icon('upload')}<span>Enviar</span></button>
            <input type="file" accept="image/png,image/jpeg,image/webp" data-footer-logo-file hidden>
          </div>
          <small data-footer-logo-description aria-live="polite"></small>
        </div>
        <label data-footer-option-for="clock">
          <span>Fuso horário (horário exibido)</span>
          <select name="footerTimezone" aria-label="Fuso horário">${timezoneOptions}</select>
        </label>
        <div data-footer-option-for="weather">${footerCityPickerMarkup(weatherOptions, localizedText('Selecione uma cidade','Select a city','Selecciona una ciudad'))}<label class="frame-footer-field-label">${localizedText('Dias de previsão','Forecast days','Días de pronóstico')}<select name="footerForecastDays">${[1,2,3,4,5,6,7].map(n => `<option value="${n}" ${n === (Number(footer.forecastDays) || 2) ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
        <div class="frame-footer-height-row">
          <span>Altura na tela</span>
          <div class="frame-footer-height-buttons" role="group" aria-label="Altura da faixa do rodapé">${[[12, '12%'], [14, '14%'], [18, '18%'], [22, '22%'], [28, '28%'], [32, '32%']].map(([pct, label]) => `<button type="button" class="frame-footer-height-preset" data-footer-height-preset="${pct}">${label}</button>`).join('')}</div>
        </div>
      </div>
    </div>`;

  const standaloneBrandFields = standalone ? `
    <div class="frame-footer-options-grid"><div class="frame-footer-option-block" data-footer-option-for="logo"><span class="frame-footer-option-title">Logo da empresa</span><div class="frame-footer-logo-row"><select name="footerLogo" aria-label="Logo da empresa"><option value="">Sem logo</option>${logoOptions}</select><button type="button" class="btn btn-secondary btn-sm" data-action="footer-logo-upload">${icon('upload')}<span>Enviar logo</span></button><input type="file" accept="image/png,image/jpeg,image/webp" data-footer-logo-file hidden></div><label class="frame-footer-logo-shape-field"><span>Destaque da logo</span><select name="footerLogoShape"><option value="none" ${logoShape === 'none' ? 'selected' : ''}>Sem destaque</option><option value="diagonal" ${logoShape === 'diagonal' ? 'selected' : ''}>Corte diagonal</option><option value="pill" ${logoShape === 'pill' ? 'selected' : ''}>Fundo claro (pílula)</option></select></label><label class="frame-footer-logo-pill-toggle" hidden><input type="checkbox" name="footerLogoPill" ${logoShape === 'pill' ? 'checked' : ''}><span>Fundo claro atrás da logo</span></label><small>Escolha da Biblioteca ou envie um arquivo PNG/JPG/WEBP.</small></div><div data-footer-option-for="clock"><label class="frame-footer-field-label">Fuso horário<select name="footerTimezone">${timezoneOptions}</select></label><small>Define o horário exibido na TV (Brasil, EUA, Europa etc.).</small></div><div data-footer-option-for="weather">${footerCityPickerMarkup(weatherOptions, localizedText('Selecione uma previsão','Select a forecast','Selecciona un pronóstico'), weatherResources.length ? localizedText('Use uma previsão já configurada nesta empresa.','Use a forecast already configured for this company.','Usa una previsión ya configurada para esta empresa.') : localizedText('Busque uma cidade para cadastrá-la nesta empresa.','Search for a city to add it to this company.','Busca una ciudad para añadirla a esta empresa.'))}<label class="frame-footer-field-label">${localizedText('Dias de previsão','Forecast days','Días de pronóstico')}<select name="footerForecastDays">${[1,2,3,4,5,6,7].map(n => `<option value="${n}" ${n === (Number(footer.forecastDays) || 2) ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div></div>` : `
    <div class="frame-footer-options-grid"><label class="frame-footer-logo-shape-field"><span>Destaque da logo</span><select name="footerLogoShape"><option value="none" ${logoShape === 'none' ? 'selected' : ''}>Sem destaque</option><option value="diagonal" ${logoShape === 'diagonal' ? 'selected' : ''}>Corte diagonal</option><option value="pill" ${logoShape === 'pill' ? 'selected' : ''}>Fundo claro (pílula)</option></select></label><label class="frame-footer-logo-pill-toggle" hidden><input type="checkbox" name="footerLogoPill" ${logoShape === 'pill' ? 'checked' : ''}><span>Fundo claro atrás da logo</span></label></div>`;
  const advancedGroupsHtml = `
      <details class="frame-footer-group" ${standalone ? 'open' : ''} data-footer-group="content"><summary><strong>1. Conteúdo e ordem</strong><small>Modelo pronto, estilo e elementos</small></summary><div class="frame-footer-group-body">
        <div class="frame-footer-preset-row"><label>Modelo pronto<select name="footerTemplate">${[['notice-bar', 'Faixa com aviso + clima + logo'], ['ticker-bar', 'Ticker de notícias rolando'], ['cards-bar', 'Cartões arredondados'], ['qr-promo-bar', 'Promoção com QR Code'], ['modular', 'Construtor livre por blocos'], ['canvas', 'Editor avançado livre (Canva)'], ['broadcast-bar', 'Barra TV completa'], ['company-info', 'Empresa completa'], ['brand-clock', 'Marca e hora'], ['weather-clock', 'Previsão e hora'], ['market-ticker', 'Cotações e hora'], ['custom', 'Montar meu rodapé']].map(([key, label]) => `<option value="${key}" ${(footer.templateKey || 'company-info') === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label><label>Estilo do rodapé<select name="footerLayoutStyle"><option value="classic" ${layoutStyle === 'classic' ? 'selected' : ''}>Faixa única clássica</option><option value="split-banner" ${layoutStyle === 'split-banner' ? 'selected' : ''}>Duas faixas (aviso + barra)</option><option value="ticker-bar" ${layoutStyle === 'ticker-bar' ? 'selected' : ''}>Ticker de notícias rolando</option><option value="cards-bar" ${layoutStyle === 'cards-bar' ? 'selected' : ''}>Cartões arredondados</option><option value="qr-promo-bar" ${layoutStyle === 'qr-promo-bar' ? 'selected' : ''}>Promoção com QR Code</option><option value="modular" ${layoutStyle === 'modular' ? 'selected' : ''}>Construtor livre por blocos</option><option value="canvas" ${layoutStyle === 'canvas' ? 'selected' : ''}>Editor avançado livre (Canva)</option></select></label></div>
        <div class="frame-footer-banner-box">${standalone ? bannerEditorMarkup : ''}<div class="frame-footer-banner-meta"><label>Alinhamento<select name="footerBannerAlign"><option value="left" ${bannerAlign === 'left' ? 'selected' : ''}>Esquerda</option><option value="center" ${bannerAlign === 'center' ? 'selected' : ''}>Centro</option><option value="right" ${bannerAlign === 'right' ? 'selected' : ''}>Direita</option></select></label><label>Troca (s)<input type="number" name="footerBannerRotation" min="4" max="120" value="${bannerRotation}"></label><label>Fundo do aviso<span class="frame-footer-color-pick"><input name="footerBannerBackground" type="color" value="${escapeHtml(bannerBg)}"><code>${escapeHtml(bannerBg.toUpperCase())}</code></span></label><label>Texto do aviso<span class="frame-footer-color-pick"><input name="footerBannerText" type="color" value="${escapeHtml(bannerTx)}"><code>${escapeHtml(bannerTx.toUpperCase())}</code></span></label></div><div class="frame-footer-qr-meta"><label>URL do QR Code (opcional)<input type="url" name="footerQrUrl" maxlength="500" placeholder="https://suaempresa.com.br/app" value="${escapeHtml(footer.qrUrl || '')}"></label><label>Legenda do QR Code<input type="text" name="footerQrLabel" maxlength="80" placeholder="Ex.: Aponte a câmera" value="${escapeHtml(footer.qrLabel || '')}"></label></div></div>
        <div class="frame-footer-modular-box" data-footer-modular-box ${layoutStyle === 'modular' ? '' : 'hidden'}><div class="frame-footer-modular-head"><div><strong>Construtor livre por blocos</strong><small>Defina largura, cor, forma (reto, arredondado, diagonal, pílula) e conteúdo de cada bloco.</small></div><div class="frame-footer-modular-actions"><button type="button" class="btn btn-ghost btn-sm" data-footer-block-preset="layered-3">Carregar exemplo 3 cores</button><button type="button" class="btn btn-secondary btn-sm" data-footer-block-add>+ Adicionar bloco</button></div></div><div class="frame-footer-block-list" data-footer-block-list>${savedBlocks.map((b, i) => footerBlockCardMarkup(b, i)).join('')}</div></div>
        ${typeof window.footerCanvasEditorMarkup === 'function' ? window.footerCanvasEditorMarkup(savedCanvasLayers, layoutStyle === 'canvas') : ''}
        <div class="frame-footer-size-row">${[['footerTextScale', 'Tamanho dos textos', footer.textScale], ['footerLogoScale', 'Tamanho da logo', footer.logoScale]].map(([name, label, current]) => `<label>${label}<select name="${name}">${FOOTER_SIZE_OPTIONS.map(([value, text]) => `<option value="${value}" ${Number(current || 1) === value ? 'selected' : ''}>${text}</option>`).join('')}</select></label>`).join('')}<label>Idioma do rodapé na TV<select name="footerLanguage">${[['pt', 'Português'], ['en', 'English'], ['es', 'Español']].map(([value, text]) => `<option value="${value}" ${(footer.language || 'pt') === value ? 'selected' : ''}>${text}</option>`).join('')}</select></label><label>Separador<select name="footerSeparatorStyle"><option value="chevron" ${footer.separatorStyle === 'slash' ? '' : 'selected'}>Seta</option><option value="slash" ${footer.separatorStyle === 'slash' ? 'selected' : ''}>Barra diagonal</option></select></label><label>Cor do separador<span class="frame-footer-separator-color"><input type="color" name="footerSeparatorColor" value="${escapeHtml(footer.separatorColor || footer.accentColor || '#2B6FD6')}" ${footer.separatorColor ? '' : 'disabled'}><span><input type="checkbox" name="footerSeparatorSameAccent" ${footer.separatorColor ? '' : 'checked'}> Mesma cor do destaque</span></span></label></div>
        <div class="frame-footer-widget-grid" data-frame-footer-widget-grid role="group" aria-label="Elementos do rodapé">${choices.map(([key, label, iconName]) => `<div class="frame-footer-widget-item" data-frame-footer-widget-item="${key}"><button class="frame-footer-widget-grip" type="button" draggable="true" data-footer-widget-drag-handle="${key}" title="Arraste para mudar a posição" aria-label="Arraste ${label} para mudar a posição"><svg viewBox="0 0 16 20" aria-hidden="true"><circle cx="4" cy="4" r="1.2"/><circle cx="12" cy="4" r="1.2"/><circle cx="4" cy="10" r="1.2"/><circle cx="12" cy="10" r="1.2"/><circle cx="4" cy="16" r="1.2"/><circle cx="12" cy="16" r="1.2"/></svg></button><label class="frame-footer-widget"><input type="checkbox" name="footerWidget" value="${key}" ${selected.has(key) ? 'checked' : ''}>${icon(iconName, 'icon frame-footer-widget-icon')}<span>${label}</span></label></div>`).join('')}</div>
      </div></details>
      <details class="frame-footer-group" ${standalone ? 'open' : ''} data-footer-group="brand"><summary><strong>2. Marca e dados</strong><small>Logo, previsão do tempo, fuso horário e cotações</small></summary><div class="frame-footer-group-body">
        ${standaloneBrandFields}
        <fieldset class="frame-footer-quotes" data-footer-option-for="quotes"><legend>Cotações de referência · atualizadas pelo provedor</legend>${[['USD/BRL', 'Dólar (USD/BRL)'], ['EUR/BRL', 'Euro (EUR/BRL)'], ['GBP/BRL', 'Libra (GBP/BRL)']].map(([pair, label]) => `<label><input type="checkbox" name="currencyPair" value="${pair}" ${(footer.currencyPairs || ['USD/BRL', 'EUR/BRL']).includes(pair) ? 'checked' : ''}> ${label}</label>`).join('')}</fieldset>
      </div></details>
      <details class="frame-footer-group" data-footer-group="colors"><summary><strong>3. Cores e contraste</strong><small>Paletas rápidas e verificação de leitura</small></summary><div class="frame-footer-group-body">
        <fieldset class="frame-footer-colors"><legend>Identidade visual do rodapé</legend><div class="frame-footer-color-presets">${colorPresetsMarkup}</div><div class="frame-footer-color-inputs"><label>Fundo<span class="frame-footer-color-pick"><input name="footerBackground" type="color" value="${escapeHtml(bg)}"><code data-footer-color-hex="background">${escapeHtml(bg.toUpperCase())}</code></span></label><label>Texto<span class="frame-footer-color-pick"><input name="footerText" type="color" value="${escapeHtml(tx)}"><code data-footer-color-hex="text">${escapeHtml(tx.toUpperCase())}</code></span></label><label>Destaque<span class="frame-footer-color-pick"><input name="footerAccent" type="color" value="${escapeHtml(ac)}"><code data-footer-color-hex="accent">${escapeHtml(ac.toUpperCase())}</code></span></label></div><p class="frame-footer-contrast-warning" data-frame-footer-contrast-warning hidden></p></fieldset>
      </div></details>`;
  return `<section class="frame-editor-section frame-footer-editor" aria-labelledby="frame-footer-heading">
    <div class="frame-editor-section-heading" ${standalone ? 'hidden' : ''}><div><h4 id="frame-footer-heading">Rodapé da diagramação</h4><p>Ajuste os avisos, a logo, o fuso horário e a previsão para esta tela.</p></div><label class="frame-footer-enable frame-toggle-switch"><input type="checkbox" name="footerEnabled" ${(standalone || footer.enabled) ? 'checked' : ''}><span class="frame-toggle-track" aria-hidden="true"></span><span>Ativar rodapé</span></label></div>
    <div class="frame-footer-fields" data-frame-footer-fields data-footer-resource-id="${escapeHtml(footer.footerResourceId || '')}" ${(standalone || footer.enabled) ? '' : 'hidden'}>
      <div class="frame-footer-preview frame-footer-preview--tv" data-frame-footer-preview><div class="frame-footer-preview-label"><strong>Prévia na TV</strong><small>Igual à faixa da TV. Arraste ou use as setas para reordenar</small><button type="button" class="btn btn-secondary btn-sm footer-preview-expand" data-footer-preview-expand>${escapeHtml(translateText('Prévia ampliada'))}</button></div><div class="tvbar-frame${['split-banner', 'ticker-bar', 'modular', 'canvas'].includes(layoutStyle) ? ' is-split-banner' : ''}" data-footer-tv-bar></div><div class="frame-footer-preview-widgets" data-footer-preview-widgets role="list"></div></div>
      ${footerTuningMarkup}
      ${standalone ? '' : `<button type="button" class="btn btn-secondary btn-sm" data-footer-full-customize>${icon('edit')}<span>${escapeHtml(translateText('Personalização completa'))}</span></button>`}
      ${standalone ? advancedGroupsHtml : `<details class="frame-footer-group frame-footer-advanced-wrap" data-footer-advanced-wrap hidden><summary><strong>Edição avançada do rodapé</strong><small>Cores, avisos, blocos ou layout completo (para reutilizar em várias telas, edite em Biblioteca → Rodapés)</small></summary><div class="frame-footer-group-body">${advancedGroupsHtml}</div></details>`}
    </div>
    <p class="frame-footer-region-warning" data-frame-footer-warning hidden>Ativar o rodapé também adicionará uma faixa inferior à diagramação.</p>
  </section>`;
}
const CHAMPIONSHIP_LEAGUES = Object.freeze([
  ['ucl', 'Champions League'],
  ['brasileirao-serie-a', 'Campeonato Brasileiro · Série A'],
  ['ligue-1', 'Campeonato Francês · Ligue 1'],
  ['la-liga', 'Campeonato Espanhol · La Liga'],
  ['premier-league', 'Campeonato Inglês · Premier League'],
  ['fa-cup', 'Copa da Inglaterra · FA Cup'],
  ['dfb-pokal', 'Copa da Alemanha · DFB-Pokal']
]);
function championshipWizardMarkup(step, config, sources) {
  const stages = ['Layout', 'Orientação', 'Campeonato e RSS'];
  const sourceOptions = sources.filter(source => source.status === 'ACTIVE').map(source => `<option value="${escapeHtml(source.id)}" ${config.sourceId === source.id ? 'selected' : ''}>${escapeHtml(source.folder_name ? `${source.folder_name} · ${source.name}` : source.name)}</option>`).join('');
  const templatePreview = `<span class="championship-template-preview-row is-heading"><i></i><i></i><i></i></span><span class="championship-template-preview-row"><i></i><i></i><i></i></span><span class="championship-template-preview-row"><i></i><i></i><i></i></span><span class="championship-template-preview-row"><i></i><i></i><i></i></span>`;
  const orientation = config.orientation || 'landscape';
  const leagueOptions = CHAMPIONSHIP_LEAGUES.map(([key, label]) => `<option value="${key}" ${config.leagueCode === key ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('');
  let body = `<ol class="championship-wizard-steps" aria-label="Etapas">${stages.map((label, index) => `<li class="${index + 1 === step ? 'is-current' : index + 1 < step ? 'is-complete' : ''}"><span>${index + 1}</span>${label}</li>`).join('')}</ol>`;
  if (step === 1) body += `<section class="championship-wizard-section"><div><h4>Escolha o layout</h4><p>Selecione o modelo que será a base do conteúdo esportivo.</p></div><label class="championship-template-choice"><input type="radio" name="templateKey" value="standings" ${config.templateKey === 'standings' || !config.templateKey ? 'checked' : ''} required><span class="championship-template-preview" aria-hidden="true">${templatePreview}</span><span class="championship-template-copy"><strong>Classificação do campeonato</strong><small>Posições, equipes e pontuação em uma tabela.</small><em>O visual será refinado com a referência que você enviar.</em></span></label></section>`;
  if (step === 2) body += `<section class="championship-wizard-section"><div><h4>Escolha a orientação</h4><p>Defina o formato da tela em que o conteúdo será exibido.</p></div><input type="hidden" name="templateKey" value="${escapeHtml(config.templateKey || 'standings')}"><div class="championship-orientation-grid"><label class="championship-orientation-choice"><input type="radio" name="orientation" value="landscape" ${orientation === 'landscape' ? 'checked' : ''} required><span class="championship-orientation-preview is-landscape"></span><strong>Horizontal</strong><small>16:9 · paisagem</small></label><label class="championship-orientation-choice"><input type="radio" name="orientation" value="portrait" ${orientation === 'portrait' ? 'checked' : ''} required><span class="championship-orientation-preview is-portrait"></span><strong>Vertical</strong><small>9:16 · retrato</small></label></div></section>`;
  if (step === 3) body += `<section class="championship-wizard-section"><div><h4>Associe o campeonato à fonte RSS</h4><p>Escolha a competição e uma fonte já cadastrada nesta empresa.</p></div><input type="hidden" name="templateKey" value="${escapeHtml(config.templateKey || 'standings')}"><input type="hidden" name="orientation" value="${orientation}"><div class="championship-source-fields"><label class="field"><span>Campeonato</span><select name="leagueCode" required><option value="">Selecione um campeonato</option>${leagueOptions}</select></label><label class="field"><span>Fonte RSS</span><select name="sourceId" required><option value="">Selecione uma fonte RSS</option>${sourceOptions}</select></label></div>${sourceOptions ? `<p class="muted-copy">A fonte escolhida será associada a este campeonato. Cadastre ou atualize a fonte em Informações externas → RSS.</p>` : '<div class="championship-rss-empty"><strong>Nenhuma fonte RSS ativa cadastrada.</strong><span>Cadastre uma fonte em Informações externas → RSS para continuar.</span></div>'}<div class="championship-refresh-note">A configuração ficará preparada para atualização diária ou conforme a rodada quando a integração de dados esportivos e o player forem implementados.</div></section>`;
  return `${body}<div class="championship-wizard-footer">${step > 1 ? '<button type="button" class="btn btn-ghost" data-championship-step-back>Voltar</button>' : '<span></span>'}<span>Etapa ${step} de 3</span></div>`;
}
function techPlayModuleForm(module, resource = null, preferredType = '', frameLayouts = [], mediaAssets = [], weatherResources = [], externalSources = [], footerResources = []) {
  const type = resource?.resource_type || preferredType || module.types[0]?.[0] || '';
  const typeOptions = module.types.map(([key, label]) => `<option value="${escapeHtml(key)}" ${type === key ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('');
  const moduleKey = moduleKeyFromUi(module);
  let savedModuleConfig = resource?.config || {};
  if (typeof savedModuleConfig === 'string') {
    try { savedModuleConfig = JSON.parse(savedModuleConfig); } catch (_) { savedModuleConfig = {}; }
  }
  const identifierLabel = ['weather', 'flights', 'clock', 'championships'].includes(moduleKey) ? 'Identificador ou configuração' : moduleKey === 'tiktok' ? 'Usuário ou identificador TikTok (opcional)' : 'Usuário, código ou identificador (opcional)';
  const placeholder = moduleKey === 'tiktok' ? '@usuario ou identificador' : '@perfil, cidade, aeroporto ou fuso';
  if (moduleKey === 'championships') return championshipWizardMarkup(1, resource?.config || {}, externalSources);
  if (moduleKey === 'frame') {
    const savedConfig = resource?.config || {};
    const selectedLayout = savedConfig.layoutKey || 'fullscreen';
    const layouts = Array.isArray(frameLayouts) ? frameLayouts : [];
    const customLayout = { key: 'custom', label: 'Personalizada', description: 'Sua divisão de tela, ajustada por você.', orientation: savedConfig.orientation || 'landscape', zones: savedConfig.layoutKey === 'custom' ? (savedConfig.zones || []) : (layouts.find((item) => item.key === selectedLayout)?.zones || layouts.find((item) => item.key === 'footer')?.zones || []) };
    const activeLayout = selectedLayout === 'custom' ? customLayout : layouts.find((layout) => layout.key === selectedLayout) || layouts[0];
    const initialOrientation = savedConfig.orientation || activeLayout?.orientation || 'landscape';
    const activeZones = (activeLayout?.zones?.length ? activeLayout.zones : customLayout.zones).length ? (activeLayout?.zones?.length ? activeLayout.zones : customLayout.zones) : [{ id: 'main', label: 'Tela principal', x: 0, y: 0, width: 100, height: 82 }, { id: 'footer', label: 'Rodapé', x: 0, y: 82, width: 100, height: 18 }];
    const assignmentCopy = state.view === 'playlists' && state.playlistId
      ? 'Esta diagramação será associada à playlist atual. Você também poderá reutilizá-la em outras playlists.'
      : 'Associe a diagramação a uma playlist e escolha a região de cada mídia.';
    const layoutAddAction = `<button class="btn btn-secondary btn-sm" type="button" data-action="frame-zone-add">${icon('plus')}<span>Adicionar bloco</span></button>`;
    const layoutOrientation = (item) => (String(item?.orientation || '').toLowerCase() === 'portrait' || item?.aspectRatio === '9:16' || /portrait/.test(String(item?.key || '')) ? 'portrait' : 'landscape');
    const layoutHasFooter = (item) => (Array.isArray(item?.zones) ? item.zones : []).some((zone) => zone.id === 'footer');
    return `<div class="frame-editor-intro"><p>${escapeHtml(assignmentCopy)}</p><small>Personalize as regiões diretamente no palco e ajuste o rodapé interativo na mesma tela.</small></div><div class="frame-editor-top-row"><div class="field frame-editor-name"><label>Nome da diagramação</label><input name="name" maxlength="160" required value="${escapeHtml(resource?.name || '')}" placeholder="Ex.: Principal, lateral e rodapé"></div><label class="field frame-editor-orientation"><span>Orientação</span><select name="frameOrientation"><option value="landscape" ${initialOrientation === 'landscape' ? 'selected' : ''}>Horizontal · 16:9</option><option value="portrait" ${initialOrientation === 'portrait' ? 'selected' : ''}>Vertical · 9:16</option></select></label></div><section class="frame-editor-section" aria-labelledby="frame-layout-heading"><div class="frame-editor-section-heading"><div><h4 id="frame-layout-heading">Modelos prontos</h4><p>Escolha uma base ou ajuste livremente as áreas logo abaixo.</p></div><span class="frame-layout-count">${layouts.length} modelos</span></div><div class="frame-layout-filters" role="group" aria-label="Filtrar modelos de diagramação"><button type="button" class="frame-layout-filter" data-frame-layout-filter="all" aria-pressed="true">Todos</button><button type="button" class="frame-layout-filter" data-frame-layout-filter="footer" aria-pressed="false">Com rodapé</button><button type="button" class="frame-layout-filter" data-frame-layout-filter="landscape" aria-pressed="false">Horizontal</button><button type="button" class="frame-layout-filter" data-frame-layout-filter="portrait" aria-pressed="false">Vertical</button></div><div class="frame-layout-gallery" role="radiogroup" aria-label="Modelos de divisão da tela">${[...layouts, customLayout].map((layout) => `<label class="frame-layout-card" data-frame-layout-card data-layout-orientation="${layoutOrientation(layout)}" data-layout-has-footer="${layoutHasFooter(layout) ? '1' : '0'}"><input type="radio" name="frameLayout" value="${escapeHtml(layout.key)}" ${layout.key === selectedLayout ? 'checked' : ''} required><span class="frame-layout-card-copy"><strong>${escapeHtml(layout.label)}</strong><small>${layout.zones.length} ${layout.zones.length === 1 ? 'região' : 'regiões'}</small></span>${frameLayoutCanvasMarkup(layout)}</label>`).join('')}</div></section><section class="frame-custom-editor" data-frame-custom-editor><div class="frame-custom-editor-heading"><div><h4>Monte sua diagramação</h4><p>Arraste os blocos ou puxe qualquer borda/canto para redimensionar.</p></div><div class="frame-custom-editor-actions"><button class="btn btn-ghost btn-sm" type="button" data-action="frame-zones-tidy" title="Organizar regiões lado a lado sem sobreposição">Encaixar sem sobrepor</button>${layoutAddAction}</div></div><input type="hidden" name="frameBaseLayout" data-frame-base-layout value="${escapeHtml(savedConfig.baseLayoutKey || selectedLayout)}"><div class="frame-custom-workspace"><div class="frame-custom-zone-list" data-frame-custom-zones>${frameCustomZonesMarkup(activeZones)}</div><div class="frame-custom-stage-wrap" data-frame-live-preview><div class="frame-layout-canvas frame-layout-canvas--large${initialOrientation === 'portrait' ? ' is-portrait' : ''} frame-custom-stage" data-frame-custom-stage><span class="frame-snap-guide frame-snap-guide--x" data-snap-guide-x hidden></span><span class="frame-snap-guide frame-snap-guide--y" data-snap-guide-y hidden></span></div><div class="frame-stage-hud" data-frame-stage-hud>Arraste uma região no palco ou use as setas do teclado após clicar nela (Shift para grade de 5%, Alt para movimento livre).</div></div></div></section>${frameFooterEditorMarkup(savedConfig, mediaAssets, weatherResources, resource?.id || '', { footerResources })}<p class="frame-editor-note">As regiões ficam vinculadas à diagramação. Você pode reutilizá-la em outras playlists e escolher a região de cada mídia.</p>`;
  }
  return `<p class="muted-copy">Este cadastro pertence somente ao TecPlay e começa sem contas, referências ou arquivos importados.</p><div class="field"><label>Nome</label><input name="name" maxlength="160" required value="${escapeHtml(resource?.name || '')}" placeholder="Nome para exibir no módulo"></div><div class="field"><label>Tipo</label><select name="resourceType" required>${typeOptions}</select></div><div class="field"><label>URL pública (opcional)</label><input name="url" type="url" maxlength="600" value="${escapeHtml(resource?.url || '')}" placeholder="https://..."></div><div class="field"><label>${escapeHtml(identifierLabel)}</label><input name="identifier" maxlength="180" value="${escapeHtml(resource?.identifier || '')}" placeholder="${escapeHtml(placeholder)}"></div><div class="field"><label>Orientação do conteúdo</label><select name="orientation"><option value="landscape" ${!['portrait', 'vertical'].includes(String(savedModuleConfig.orientation || '').toLowerCase()) ? 'selected' : ''}>Horizontal · paisagem</option><option value="portrait" ${['portrait', 'vertical'].includes(String(savedModuleConfig.orientation || '').toLowerCase()) ? 'selected' : ''}>Vertical · retrato</option></select><small class="muted-copy">O filtro da biblioteca usa este formato para separar os conteúdos.</small></div>`;
}
async function openTechPlayModuleEditor(moduleKey, resourceId = '', preferredType = '') {
  const module = techPlayModuleUi(moduleKey);
  if (!module || !techPlayModuleCanManage()) return;
  let resource = null;
  let moduleData = null;
  let mediaAssets = [];
  let weatherResources = [];
  let footerResources = [];
  let championshipSources = [];
  if (resourceId || moduleKey === 'frame' || moduleKey === 'championships') moduleData = await requestCached(techPlayModulePath(moduleKey));
  if (moduleKey === 'championships') {
    const organizationId = state.user?.role === 'SUPER_ADMIN'
      ? document.querySelector('[data-playlist-editor]')?.dataset.orgId || state.playlistOrganizationId || state.organizationId || ''
      : '';
    const externalPath = organizationId ? `/api/organizations/${encodeURIComponent(organizationId)}/external-content` : '/api/org/external-content';
    championshipSources = (await request(externalPath)).sources || [];
  }
  if (moduleKey === 'frame') {
    const base = techPlayModuleBasePath();
    const [media, weather, footers] = await Promise.all([
      requestCached(`${base}/media?includeFolders=1&mediaType=IMAGE`).catch(() => ({ assets: [] })),
      requestCached(techPlayModulePath('weather')).catch(() => ({ resources: [] })),
      requestCached(techPlayModulePath('footer')).catch(() => ({ resources: [] }))
    ]);
    mediaAssets = media.assets || [];
    weatherResources = weather.resources || [];
    footerResources = footers.resources || [];
  }
  if (resourceId) resource = moduleData?.resources?.find((item) => item.id === resourceId) || null;
  const frameLayouts = moduleKey === 'frame' ? (moduleData?.layouts || []) : [];
  const title = resource ? `Editar ${module.label}` : moduleKey === 'tiktok' && preferredType === 'account' ? 'Adicionar conta TikTok' : moduleKey === 'tiktok' && preferredType === 'playlist' ? 'Criar playlist TikTok' : `Adicionar em ${module.label}`;
  const championshipDraft = { ...(resource?.config || {}) };
  let championshipStep = 1;
  const modalTitle = moduleKey === 'championships' ? `${resource ? 'Editar' : 'Adicionar'} campeonato · Escolha um layout` : title;
  const modalActionLabel = moduleKey === 'championships' ? 'Avançar' : 'Salvar';
  openModal(modalTitle, techPlayModuleForm(module, resource, preferredType, frameLayouts, mediaAssets, weatherResources, championshipSources, footerResources), modalActionLabel, async (form) => {
    if (moduleKey === 'championships') {
      if (championshipStep === 1) {
        championshipDraft.templateKey = String(form.get('templateKey') || '').trim();
        if (!championshipDraft.templateKey) throw new Error('Escolha um layout para continuar.');
        championshipStep = 2;
        const modal = document.getElementById('activeModal');
        modal.querySelector('.modal-header h3').textContent = `${resource ? 'Editar' : 'Adicionar'} campeonato · Orientação`;
        modal.querySelector('.modal-body').innerHTML = championshipWizardMarkup(championshipStep, championshipDraft, championshipSources);
        modal.querySelector('button[type="submit"]').textContent = 'Avançar';
        return false;
      }
      if (championshipStep === 2) {
        championshipDraft.templateKey = String(form.get('templateKey') || championshipDraft.templateKey || 'standings');
        championshipDraft.orientation = String(form.get('orientation') || '').trim();
        if (!['landscape', 'portrait'].includes(championshipDraft.orientation)) throw new Error('Escolha a orientação horizontal ou vertical.');
        championshipStep = 3;
        const modal = document.getElementById('activeModal');
        modal.querySelector('.modal-header h3').textContent = `${resource ? 'Editar' : 'Adicionar'} campeonato · Fonte de conteúdo`;
        modal.querySelector('.modal-body').innerHTML = championshipWizardMarkup(championshipStep, championshipDraft, championshipSources);
        modal.querySelector('button[type="submit"]').textContent = resource ? 'Salvar alterações' : 'Salvar campeonato';
        return false;
      }
      const leagueCode = String(form.get('leagueCode') || '').trim();
      const sourceId = String(form.get('sourceId') || '').trim();
      const league = CHAMPIONSHIP_LEAGUES.find(([key]) => key === leagueCode);
      const source = championshipSources.find(item => item.id === sourceId && item.status === 'ACTIVE');
      if (!league) throw new Error('Selecione um campeonato.');
      if (!source) throw new Error('Selecione uma fonte RSS ativa desta empresa.');
      const body = {
        name: league[1],
        resourceType: 'competition',
        url: source.url,
        identifier: leagueCode,
        config: { templateKey: championshipDraft.templateKey || 'standings', orientation: championshipDraft.orientation || 'landscape', leagueCode, sourceId, sourceName: source.name, refreshPolicy: 'DAILY' }
      };
      const endpoint = resource ? techPlayModulePath(moduleKey, `/resources/${encodeURIComponent(resource.id)}`) : techPlayModulePath(moduleKey, '/resources');
      await request(endpoint, { method: resource ? 'PATCH' : 'POST', body: JSON.stringify(body) });
      toast(resource ? 'Campeonato atualizado.' : 'Campeonato adicionado.');
      return;
    }
    let body = Object.fromEntries(form.entries());
    const savedConfig = resource?.config && typeof resource.config === 'object' ? resource.config : (() => { try { return JSON.parse(resource?.config || '{}'); } catch (_) { return {}; } })();
    body.config = { ...savedConfig, orientation: body.orientation === 'portrait' ? 'portrait' : 'landscape' };
    delete body.orientation;
    if (moduleKey === 'frame') {
      const formElement = document.querySelector('#activeModal');
      const selectedLayoutKey = formElement.querySelector('[name="frameLayout"]:checked')?.value || 'fullscreen';
      const selectedLayout = frameLayouts.find((item) => item.key === selectedLayoutKey);
      let zones = selectedLayoutKey === 'custom' ? [...formElement.querySelectorAll('[data-frame-zone]')].map((card, index) => ({
        id: card.querySelector('[data-zone-type]')?.value === 'footer' ? 'footer' : String(card.dataset.zoneId || `region-${index + 1}`),
        label: String(card.querySelector('[data-zone-label]')?.value || `Região ${index + 1}`).trim(),
        x: Number(card.querySelector('[data-zone-x]')?.value), y: Number(card.querySelector('[data-zone-y]')?.value),
        width: Number(card.querySelector('[data-zone-width]')?.value), height: Number(card.querySelector('[data-zone-height]')?.value)
      })) : (selectedLayout?.zones || []);
      const footerEnabled = formElement.querySelector('[name="footerEnabled"]')?.checked === true;
      if (footerEnabled && !zones.some((zone) => zone.id === 'footer')) throw new Error('A diagramação precisa ter uma região do tipo “Rodapé interativo”.');
      const widgets = [...formElement.querySelectorAll('[data-footer-widget-chip]')].map((chip) => chip.dataset.footerWidgetChip);
      const bannerMessages = String(formElement.querySelector('[name="footerBannerMessages"]')?.value || '').split(/\r?\n/).map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 10);
      const modularBlocks = readFooterBlocksFromModal(formElement);
      const canvasLayers = typeof window.readFooterCanvasLayersFromModal === 'function' ? window.readFooterCanvasLayersFromModal(formElement) : [];
      const qrUrl = String(formElement.querySelector('[name="footerQrUrl"]')?.value || '').trim();
      const qrLabel = String(formElement.querySelector('[name="footerQrLabel"]')?.value || '').trim();
      if (footerEnabled && widgets.length === 0 && bannerMessages.length === 0 && modularBlocks.length === 0 && canvasLayers.length === 0 && !qrUrl) throw new Error('Selecione pelo menos uma informação ou digite um aviso para exibir no rodapé.');
      const currencyPairs = [...formElement.querySelectorAll('[name="currencyPair"]:checked')].map((input) => input.value);
      const logoAssetId = formElement.querySelector('[name="footerLogo"]')?.value || null;
      const logoAccentShape = formElement.querySelector('[name="footerLogoShape"]')?.value || 'none';
      const logoPill = logoAccentShape === 'pill' || formElement.querySelector('[name="footerLogoPill"]')?.checked === true;
      const footerLayoutStyle = formElement.querySelector('[name="footerLayoutStyle"]')?.value || 'classic';
      const bannerAlign = formElement.querySelector('[name="footerBannerAlign"]')?.value || 'left';
      const bannerMode = formElement.querySelector('[name="footerBannerMode"]')?.value || 'static';
      try {
        const pillKey = `tecplay-footer-pill:${resource?.id || logoAssetId || ''}`;
        if (pillKey !== 'tecplay-footer-pill:') localStorage.setItem(pillKey, logoPill ? '1' : '0');
      } catch {}
      body = {
        name: String(formElement.querySelector('[name="name"]')?.value || '').trim(),
        resourceType: 'layout',
        config: {
          layoutKey: selectedLayoutKey,
          layoutLabel: selectedLayoutKey === 'custom' ? 'Diagramação personalizada' : (selectedLayout?.label || 'Tela inteira'),
          orientation: selectedLayoutKey === 'custom' ? formElement.querySelector('[name="frameOrientation"]')?.value || 'landscape' : selectedLayout?.orientation || 'landscape',
          ...(selectedLayoutKey === 'custom' ? { baseLayoutKey: formElement.querySelector('[data-frame-base-layout]')?.value || 'footer', zones } : {}),
          footer: {
            enabled: footerEnabled,
            footerResourceId: formElement.querySelector('[data-frame-footer-fields]')?.dataset.footerResourceId || null,
            templateKey: formElement.querySelector('[name="footerTemplate"]')?.value || 'custom',
            layoutStyle: footerLayoutStyle,
            backgroundColor: formElement.querySelector('[name="footerBackground"]')?.value || '#0F172A',
            textColor: formElement.querySelector('[name="footerText"]')?.value || '#FFFFFF',
            accentColor: formElement.querySelector('[name="footerAccent"]')?.value || '#2B6FD6',
            bannerText: bannerMessages[0] || '',
            bannerMessages,
            bannerAlign,
            bannerMode,
            bannerFont: footerBannerFontKey(formElement.querySelector('[name="footerBannerFont"]')?.value),
            bannerBackgroundColor: formElement.querySelector('[name="footerBannerBackground"]')?.value || '#12395B',
            bannerTextColor: formElement.querySelector('[name="footerBannerText"]')?.value || '#FFFFFF',
            bannerRotationSeconds: Number(formElement.querySelector('[name="footerBannerRotation"]')?.value || 12),
            qrUrl,
            qrLabel,
            blocks: footerLayoutStyle === 'modular' ? modularBlocks : [],
            canvasLayers: footerLayoutStyle === 'canvas' ? canvasLayers : [],
            logoAssetId,
            logoAccentShape,
            logoPill,
            textScale: Number(formElement.querySelector('[name="footerTextScale"]')?.value || 1),
            logoScale: Number(formElement.querySelector('[name="footerLogoScale"]')?.value || 1),
            language: ['en', 'es'].includes(formElement.querySelector('[name="footerLanguage"]')?.value) ? formElement.querySelector('[name="footerLanguage"]').value : 'pt',
            separatorStyle: formElement.querySelector('[name="footerSeparatorStyle"]')?.value === 'slash' ? 'slash' : 'chevron',
            separatorColor: formElement.querySelector('[name="footerSeparatorSameAccent"]')?.checked === false ? formElement.querySelector('[name="footerSeparatorColor"]')?.value || null : null,
            forecastDays: Number(formElement.querySelector('[name="footerForecastDays"]')?.value || 2),
            weatherResourceId: formElement.querySelector('[name="footerWeather"]')?.value || null,
            timezone: formElement.querySelector('[name="footerTimezone"]')?.value || 'America/Sao_Paulo',
            widgets, currencyPairs
          }
        }
      };
    }
    const endpoint = resource ? techPlayModulePath(moduleKey, `/resources/${encodeURIComponent(resource.id)}`) : techPlayModulePath(moduleKey, '/resources');
    const saved = await request(endpoint, { method: resource ? 'PATCH' : 'POST', body: JSON.stringify(body) });
    const attachToCurrentPlaylist = moduleKey === 'frame' && !resource && state.view === 'playlists' && state.playlistId;
    if (attachToCurrentPlaylist) {
      const resourceId = saved.resource?.id;
      if (!resourceId) throw new Error('A diagramação foi criada, mas não foi possível associá-la à playlist.');
      await request(techPlayModulePath(moduleKey, `/resources/${encodeURIComponent(resourceId)}/attach-to-playlist`), { method: 'POST', body: JSON.stringify({ playlistId: state.playlistId }) });
      toast('Diagramação criada e associada à playlist.');
    } else {
      toast(resource ? 'Recurso atualizado.' : 'Recurso adicionado.');
    }
  }, 'btn-primary', moduleKey === 'frame' ? 'frame-editor-modal' : '');
  if (moduleKey === 'championships') {
    document.getElementById('activeModal')?.addEventListener('click', event => {
      const back = event.target.closest('[data-championship-step-back]');
      if (!back || championshipStep <= 1) return;
      event.preventDefault();
      const modal = document.getElementById('activeModal');
      const current = new FormData(modal);
      championshipDraft.templateKey = String(current.get('templateKey') || championshipDraft.templateKey || 'standings');
      const chosenOrientation = String(current.get('orientation') || championshipDraft.orientation || 'landscape');
      if (['landscape', 'portrait'].includes(chosenOrientation)) championshipDraft.orientation = chosenOrientation;
      if (championshipStep === 3) {
        championshipDraft.leagueCode = String(current.get('leagueCode') || championshipDraft.leagueCode || '');
        championshipDraft.sourceId = String(current.get('sourceId') || championshipDraft.sourceId || '');
      }
      championshipStep -= 1;
      const heading = championshipStep === 1 ? 'Escolha um layout' : 'Orientação';
      modal.querySelector('.modal-header h3').textContent = `${resource ? 'Editar' : 'Adicionar'} campeonato · ${heading}`;
      modal.querySelector('.modal-body').innerHTML = championshipWizardMarkup(championshipStep, championshipDraft, championshipSources);
      modal.querySelector('button[type="submit"]').textContent = 'Avançar';
    });
  }
  if (moduleKey === 'frame') {
    const modal = document.getElementById('activeModal');
    const initialZonesSource = resource?.config?.layoutKey === 'custom'
      ? resource.config.zones
      : (frameLayouts.find((item) => item.key === (resource?.config?.layoutKey || 'fullscreen'))?.zones || frameLayouts.find((item) => item.key === 'footer')?.zones || []);
    let customZones = (Array.isArray(initialZonesSource) && initialZonesSource.length ? initialZonesSource : [{ id: 'main', label: 'Tela principal', x: 0, y: 0, width: 100, height: 100 }]).map((zone) => ({ ...zone }));
    let baseLayoutKey = resource?.config?.baseLayoutKey || resource?.config?.layoutKey || 'footer';
    let customOrientation = resource?.config?.orientation === 'portrait' ? 'portrait' : 'landscape';
    const customDrafts = new Map();
    if (resource?.config?.layoutKey === 'custom') customDrafts.set(customOrientation, customZones.map((zone) => ({ ...zone })));
    const rememberCustomDraft = () => {
      if (modal?.querySelector('[name="frameLayout"]:checked')?.value === 'custom') {
        customDrafts.set(customOrientation, collectZones().map((zone) => ({ ...zone })));
      }
    };
    const restoreCustomDraft = (orientation) => {
      customOrientation = orientation;
      customZones = (customDrafts.get(orientation) || [{ id: 'main', label: 'Bloco 1', x: 0, y: 0, width: 100, height: 100 }]).map((zone) => ({ ...zone }));
      activeZoneIndex = 0;
    };
    let activeZoneIndex = 0;
    let drag = null;
    let hoveredZoneIndex = -1;
    let focusedZoneIndex = -1;
    let hoveredStageZoneIndex = -1;
    const RESIZE_DIRS = ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se'];
    const roundHalf = (value) => Number((Math.round(value * 2) / 2).toFixed(1));
    const clampZone = (zone) => {
      const width = Math.max(6, Math.min(100, roundHalf(Number(zone.width) || 40)));
      const height = Math.max(6, Math.min(100, roundHalf(Number(zone.height) || 40)));
      const x = Math.max(0, Math.min(100 - width, roundHalf(Number(zone.x) || 0)));
      const y = Math.max(0, Math.min(100 - height, roundHalf(Number(zone.y) || 0)));
      return { ...zone, x, y, width, height };
    };
    const promoteToCustomLayout = () => {
      const currentKey = modal?.querySelector('[name="frameLayout"]:checked')?.value || 'fullscreen';
      if (currentKey !== 'custom') {
        customOrientation = modal?.querySelector('[name="frameOrientation"]')?.value || 'landscape';
        baseLayoutKey = currentKey;
        const baseInput = modal?.querySelector('[data-frame-base-layout]');
        if (baseInput) baseInput.value = currentKey;
        const customRadio = modal?.querySelector('[name="frameLayout"][value="custom"]');
        if (customRadio) customRadio.checked = true;
      }
    };
    const findOverlappingIndexes = (zones) => {
      const hit = new Set();
      for (let i = 0; i < zones.length; i += 1) {
        for (let j = i + 1; j < zones.length; j += 1) {
          const a = zones[i], b = zones[j];
          const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
          const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
          if (overlapX > 0.3 && overlapY > 0.3) { hit.add(i); hit.add(j); }
        }
      }
      return hit;
    };
    const updateHudAndOverlaps = (zones = customZones) => {
      if (!modal) return;
      const stage = modal.querySelector('[data-frame-custom-stage]');
      const hud = modal.querySelector('[data-frame-stage-hud]');
      const overlapping = findOverlappingIndexes(zones);
      stage?.querySelectorAll('[data-frame-zone-index]').forEach((el) => {
        el.classList.toggle('is-overlapping', overlapping.has(Number(el.dataset.frameZoneIndex)));
      });
      modal.querySelectorAll('[data-frame-zone]').forEach((card, index) => {
        card.classList.toggle('is-overlapping', overlapping.has(index));
      });
      if (!hud) return;
      const currentIdx = drag?.index ?? (activeZoneIndex >= 0 && activeZoneIndex < zones.length ? activeZoneIndex : 0);
      const current = zones[currentIdx];
      const coords = current ? `<strong>${escapeHtml(current.label)}</strong> · X ${roundHalf(current.x)}% · Y ${roundHalf(current.y)}% · ${roundHalf(current.width)}% × ${roundHalf(current.height)}%` : '';
      const overlapAlert = overlapping.size ? `<span class="frame-hud-warning">Sobreposição detectada entre regiões · <button type="button" class="frame-hud-fix" data-action="frame-zones-tidy">Encaixar sem sobrepor</button></span>` : '';
      hud.innerHTML = overlapAlert ? `${coords} ${overlapAlert}` : `${coords} <span class="frame-hud-hint">Shift: grade 5% · Alt: livre · Setas: mover</span>`;
    };
    const syncZoneHighlight = () => {
      const index = drag?.index ?? (focusedZoneIndex >= 0 ? focusedZoneIndex : hoveredZoneIndex >= 0 ? hoveredZoneIndex : hoveredStageZoneIndex >= 0 ? hoveredStageZoneIndex : activeZoneIndex);
      modal?.querySelectorAll('[data-frame-zone]').forEach((card, cardIndex) => {
        card.classList.toggle('is-active', cardIndex === index);
        card.classList.toggle('is-selected', cardIndex === activeZoneIndex);
      });
      modal?.querySelectorAll('[data-frame-zone-index]').forEach((zone) => {
        const zIdx = Number(zone.dataset.frameZoneIndex);
        zone.classList.toggle('is-active', zIdx === index);
        zone.classList.toggle('is-selected', zIdx === activeZoneIndex);
      });
    };
    modal?.addEventListener('pointerover', (event) => {
      if (drag) return;
      const card = event.target.closest('[data-frame-zone]');
      const preview = event.target.closest('[data-frame-zone-index]');
      if (card && !card.contains(event.relatedTarget)) { hoveredZoneIndex = [...modal.querySelectorAll('[data-frame-zone]')].indexOf(card); syncZoneHighlight(); }
      if (preview && !preview.contains(event.relatedTarget)) { hoveredStageZoneIndex = Number(preview.dataset.frameZoneIndex); syncZoneHighlight(); }
    });
    modal?.addEventListener('pointerout', (event) => {
      if (drag) return;
      const card = event.target.closest('[data-frame-zone]');
      const preview = event.target.closest('[data-frame-zone-index]');
      if (card && !card.contains(event.relatedTarget)) { hoveredZoneIndex = -1; syncZoneHighlight(); }
      if (preview && !preview.contains(event.relatedTarget)) { hoveredStageZoneIndex = -1; syncZoneHighlight(); }
    });
    modal?.addEventListener('focusin', (event) => {
      const card = event.target.closest('[data-frame-zone]');
      if (card) { focusedZoneIndex = [...modal.querySelectorAll('[data-frame-zone]')].indexOf(card); activeZoneIndex = focusedZoneIndex; syncZoneHighlight(); updateHudAndOverlaps(); return; }
      const stageZone = event.target.closest('[data-frame-zone-index]');
      if (stageZone) { activeZoneIndex = Number(stageZone.dataset.frameZoneIndex); syncZoneHighlight(); updateHudAndOverlaps(); }
    });
    modal?.addEventListener('focusout', (event) => {
      const card = event.target.closest('[data-frame-zone]');
      if (!card || card.contains(event.relatedTarget)) return;
      focusedZoneIndex = -1;
      syncZoneHighlight();
    });
    const selectedKey = () => modal?.querySelector('[name="frameLayout"]:checked')?.value || 'fullscreen';
    const collectZones = () => [...modal.querySelectorAll('[data-frame-zone]')].map((card, index) => ({
      id: card.querySelector('[data-zone-type]')?.value === 'footer' ? 'footer' : card.dataset.zoneId || `region-${index + 1}`,
      label: card.querySelector('[data-zone-label]')?.value || `Região ${index + 1}`,
      x: Number(card.querySelector('[data-zone-x]')?.value) || 0,
      y: Number(card.querySelector('[data-zone-y]')?.value) || 0,
      width: Number(card.querySelector('[data-zone-width]')?.value) || 4,
      height: Number(card.querySelector('[data-zone-height]')?.value) || 4
    }));
    const footerPreviewState = (preferredOrder = []) => {
      const footerEnabled = modal?.querySelector('[name="footerEnabled"]')?.checked === true;
      const checkedWidgets = [...(modal?.querySelectorAll('[name="footerWidget"]:checked') || [])].map((input) => input.value);
      const chipOrder = [...(modal?.querySelectorAll('[data-footer-widget-chip]') || [])].map((chip) => chip.dataset.footerWidgetChip);
      const order = [...new Set([...preferredOrder, ...chipOrder, ...checkedWidgets])].filter((w) => checkedWidgets.includes(w));
      const selectedLogoId = modal?.querySelector('[name="footerLogo"]')?.value || '';
      const selectedLogoAsset = mediaAssets.find((asset) => String(asset.id) === String(selectedLogoId));
      const logoThumbUrl = footerLogoPreviewUrl(selectedLogoAsset);
      const logoAccentShape = modal?.querySelector('[name="footerLogoShape"]')?.value || (modal?.querySelector('[name="footerLogoPill"]')?.checked ? 'pill' : 'none');
      const logoPill = logoAccentShape === 'pill';
      const bannerMessages = String(modal?.querySelector('[name="footerBannerMessages"]')?.value || '').split(/\r?\n/).map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 10);
      const layoutStyle = modal?.querySelector('[name="footerLayoutStyle"]')?.value || 'classic';
      const bannerAlign = modal?.querySelector('[name="footerBannerAlign"]')?.value || 'left';
      const bannerMode = modal?.querySelector('[name="footerBannerMode"]')?.value || 'static';
      const qrUrl = String(modal?.querySelector('[name="footerQrUrl"]')?.value || '').trim();
      const qrLabel = String(modal?.querySelector('[name="footerQrLabel"]')?.value || '').trim();
      const blocks = layoutStyle === 'modular' ? readFooterBlocksFromModal(modal) : [];
      const canvasLayers = layoutStyle === 'canvas' && typeof window.readFooterCanvasLayersFromModal === 'function' ? window.readFooterCanvasLayersFromModal(modal) : [];
      const weatherId = modal?.querySelector('[name="footerWeather"]')?.value;
      const weatherItem = weatherResources.find(w => w.id === weatherId);
      const weatherForecast = footerWeatherPreview(weatherItem, modal, () => updateFramePreview());
      if (modal) modal._footerWeatherForecast = weatherForecast;
      const selectedWeatherOption = modal?.querySelector('[name="footerWeather"]')?.selectedOptions?.[0];
      const weatherCity = modal?.querySelector('[name="footerWeather"]')?.value ? (selectedWeatherOption?.textContent || 'Clima') : '26°C';
      const widgetLabelsShort = { logo: 'Sua logo', clock: '18:20', weather: weatherCity, quotes: currencyPreviewLabel(modal) || 'USD 5,75', qrcode: 'QR Code' };
      const tvFrame = modal?.querySelector('[data-footer-tv-bar]');
      const modularBox = modal?.querySelector('[data-footer-modular-box]');
      const canvasStudio = modal?.querySelector('[data-footer-canvas-studio]');
      if (modularBox) modularBox.hidden = layoutStyle !== 'modular';
      if (canvasStudio) {
        canvasStudio.dataset.logoThumbUrl = logoThumbUrl;
        canvasStudio.hidden = layoutStyle !== 'canvas';
        if (layoutStyle === 'canvas' && typeof window.syncFooterCanvasStudio === 'function') window.syncFooterCanvasStudio(modal);
      }
      if (tvFrame) tvFrame.classList.toggle('is-split-banner', footerHasSplitBanner(layoutStyle, bannerMessages) || ['modular', 'canvas'].includes(layoutStyle));
      return {
        enabled: footerEnabled,
        layoutStyle,
        backgroundColor: (modal?.querySelector('[name="footerBackground"]')?.value || '#0F172A').toUpperCase(),
        textColor: (modal?.querySelector('[name="footerText"]')?.value || '#FFFFFF').toUpperCase(),
        accentColor: (modal?.querySelector('[name="footerAccent"]')?.value || '#2B6FD6').toUpperCase(),
        bannerText: bannerMessages[0] || '',
        bannerMessages,
        bannerAlign,
        bannerMode,
        bannerFont: footerBannerFontKey(modal?.querySelector('[name="footerBannerFont"]')?.value),
        bannerBackgroundColor: (modal?.querySelector('[name="footerBannerBackground"]')?.value || '#12395B').toUpperCase(),
        bannerTextColor: (modal?.querySelector('[name="footerBannerText"]')?.value || '#FFFFFF').toUpperCase(),
        qrUrl,
        qrLabel,
        blocks,
        canvasLayers,
        logoThumbUrl,
        weatherLabel: weatherCity,
        forecastDays: Number(modal?.querySelector('[name="footerForecastDays"]')?.value || 2),
        weatherForecast,
        logoAccentShape,
        logoPill,
        timezone: modal?.querySelector('[name="footerTimezone"]')?.value || 'America/Sao_Paulo',
        textScale: Number(modal?.querySelector('[name="footerTextScale"]')?.value || 1),
        logoScale: Number(modal?.querySelector('[name="footerLogoScale"]')?.value || 1),
        language: modal?.querySelector('[name="footerLanguage"]')?.value || 'pt',
        separatorStyle: modal?.querySelector('[name="footerSeparatorStyle"]')?.value === 'slash' ? 'slash' : 'chevron',
        separatorColor: modal?.querySelector('[name="footerSeparatorSameAccent"]')?.checked === false ? modal?.querySelector('[name="footerSeparatorColor"]')?.value : null,
        currencyPairs: [...(modal?.querySelectorAll('[name="currencyPair"]:checked') || [])].map((input) => input.value),
        widgets: order,
        summary: order.map((w) => widgetLabelsShort[w] || w).join(' · ') || 'Rodapé'
      };
    };
    const footerBarPreviewInnerMarkup = (footerState) => footerTvBarMarkup(footerState);
    const stageZoneInnerMarkup = (zone, footerState) => {
      const handles = RESIZE_DIRS.map((dir) => `<i class="frame-zone-handle frame-zone-handle--${dir}${dir === 'se' ? ' frame-zone-resize-handle' : ''}" data-resize-dir="${dir}" aria-hidden="true"></i>`).join('');
      const dims = `<span class="frame-zone-dims">${Math.round(zone.width)}% × ${Math.round(zone.height)}%</span>`;
      if (zone.id === 'footer' && footerState.enabled) {
        return `<span class="frame-footer-canvas-strip">${footerBarPreviewInnerMarkup(footerState)}</span>${dims}<span class="frame-zone-pixels"></span>${handles}`;
      }
      return `<strong class="frame-zone-title">${escapeHtml(zone.label)}</strong>${dims}<span class="frame-zone-pixels"></span>${handles}`;
    };
    const stageZoneMarkup = (zone, index, footerState) => {
      const isFooter = zone.id === 'footer' && footerState.enabled;
      const tone = zone.id === 'footer' ? 'footer' : (index % 4);
      const baseStyle = `left:${zone.x}%;top:${zone.y}%;width:${zone.width}%;height:${zone.height}%`;
      const style = isFooter ? `${baseStyle};background:${escapeHtml(footerState.backgroundColor)};color:${escapeHtml(footerState.textColor)}` : baseStyle;
      return `<div class="frame-layout-canvas-zone${isFooter ? ' is-footer-preview' : ''}" data-frame-zone-index="${index}" data-zone-tone="${tone}" tabindex="0" role="group" aria-label="${escapeHtml(zone.label)}" style="${style}">${stageZoneInnerMarkup(zone, footerState)}</div>`;
    };
    const ensureSnapGuides = (stage) => {
      if (!stage.querySelector('[data-snap-guide-x]')) stage.insertAdjacentHTML('beforeend', '<span class="frame-snap-guide frame-snap-guide--x" data-snap-guide-x hidden></span>');
      if (!stage.querySelector('[data-snap-guide-y]')) stage.insertAdjacentHTML('beforeend', '<span class="frame-snap-guide frame-snap-guide--y" data-snap-guide-y hidden></span>');
    };
    const setSnapGuides = (stage, snapX, snapY) => {
      if (!stage) return;
      ensureSnapGuides(stage);
      const gx = stage.querySelector('[data-snap-guide-x]');
      const gy = stage.querySelector('[data-snap-guide-y]');
      if (gx) { gx.hidden = snapX === null; if (snapX !== null) gx.style.left = `${snapX}%`; }
      if (gy) { gy.hidden = snapY === null; if (snapY !== null) gy.style.top = `${snapY}%`; }
    };
    const renderCustomZones = () => {
      if (!modal) return;
      const list = modal.querySelector('[data-frame-custom-zones]');
      const stage = modal.querySelector('[data-frame-custom-stage]');
      if (!list || !stage) return;
      const footerState = footerPreviewState();
      list.innerHTML = frameCustomZonesMarkup(customZones);
      stage.innerHTML = `${customZones.map((zone, index) => stageZoneMarkup(zone, index, footerState)).join('')}<span class="frame-snap-guide frame-snap-guide--x" data-snap-guide-x hidden></span><span class="frame-snap-guide frame-snap-guide--y" data-snap-guide-y hidden></span>`;
      stage.classList.toggle('is-portrait', modal.querySelector('[name="frameOrientation"]')?.value === 'portrait');
      syncZoneHighlight();
      updateHudAndOverlaps(customZones);
      list.querySelectorAll('[data-action="frame-zone-remove"]').forEach((button) => button.addEventListener('click', () => {
        promoteToCustomLayout();
        const card = button.closest('[data-frame-zone]');
        customZones = collectZones().filter((_, index) => index !== [...list.children].indexOf(card));
        if (!customZones.length) customZones = [{ id: 'main', label: 'Tela principal', x: 0, y: 0, width: 100, height: 100 }];
        activeZoneIndex = Math.min(activeZoneIndex, customZones.length - 1);
        renderCustomZones(); updateFramePreview();
      }));
    };
    const syncCustomLayoutOrientation = (orientation) => {
      const card = modal.querySelector('[data-frame-layout-card] input[value="custom"]')?.closest('[data-frame-layout-card]');
      if (card) {
        card.dataset.layoutOrientation = orientation;
        card.querySelector('.frame-layout-canvas')?.classList.toggle('is-portrait', orientation === 'portrait');
      }
      if (modal.querySelector('[name="frameLayout"]:checked')?.value === 'custom') {
        modal.querySelector('[data-frame-custom-stage]')?.classList.toggle('is-portrait', orientation === 'portrait');
      }
    };
    const showLayoutFilter = (filter, selectFirst = false) => {
      modal.querySelectorAll('[data-frame-layout-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.frameLayoutFilter === filter)));
      if (selectFirst && (filter === 'portrait' || filter === 'landscape') && modal.querySelector('[name="frameLayout"]:checked')?.value === 'custom') {
        if (customOrientation !== filter) {
          rememberCustomDraft();
          restoreCustomDraft(filter);
          renderCustomZones();
        }
        modal.querySelector('[name="frameOrientation"]').value = filter;
      }
      const orientation = modal.querySelector('[name="frameOrientation"]')?.value || 'landscape';
      syncCustomLayoutOrientation(orientation);
      let first = null;
      let selectedVisible = false;
      modal.querySelectorAll('[data-frame-layout-card]').forEach((card) => {
        const input = card.querySelector('input');
        card.hidden = filter === 'all' ? false
          : filter === 'footer' ? card.dataset.layoutHasFooter !== '1'
          : card.dataset.layoutOrientation !== filter;
        if (!card.hidden && input?.checked) selectedVisible = true;
        if (!card.hidden && input && input.value !== 'custom' && !first) first = input;
      });
      if (selectFirst && first && !selectedVisible) {
        first.click();
        showLayoutFilter(filter);
      }
    };
    modal?.querySelectorAll('[data-frame-layout-filter]').forEach((btn) => btn.addEventListener('click', () => {
      const filter = btn.dataset.frameLayoutFilter || 'all';
      showLayoutFilter(filter, filter === 'portrait' || filter === 'landscape');
      updateFramePreview();
    }));
    if (modal) syncCustomLayoutOrientation(modal.querySelector('[name="frameOrientation"]')?.value || 'landscape');
    if (modal) showLayoutFilter(modal.querySelector('[name="frameOrientation"]')?.value || 'landscape');
    const applyFooterHeightPreset = (heightPct) => {
      const h = Math.max(10, Math.min(35, Number(heightPct) || 18));
      promoteToCustomLayout();
      let zones = collectZones();
      if (!zones.some((z) => z.id === 'footer')) zones.push({ id: 'footer', label: 'Rodapé', x: 0, y: 100 - h, width: 100, height: h });
      const oldFooter = zones.find((z) => z.id === 'footer');
      const oldLimit = oldFooter && oldFooter.y > 0 ? oldFooter.y : 100;
      const newLimit = 100 - h;
      zones = zones.map((zone) => {
        if (zone.id === 'footer') return { ...zone, x: 0, y: newLimit, width: 100, height: h };
        const bottom = zone.y + zone.height;
        const scaledY = oldLimit > 0 ? (zone.y / oldLimit) * newLimit : zone.y;
        const scaledBottom = oldLimit > 0 ? (bottom / oldLimit) * newLimit : Math.min(newLimit, bottom);
        return { ...zone, y: Number(scaledY.toFixed(1)), height: Number(Math.max(6, scaledBottom - scaledY).toFixed(1)) };
      });
      customZones = zones;
      renderCustomZones();
    };
    const updateFramePreview = (preferredFooterOrder = []) => {
      if (!modal) return;
      syncFooterLogoDescription(modal, mediaAssets);
      const footerEnabled = modal.querySelector('[name="footerEnabled"]')?.checked === true;
      const checkedWidgets = [...modal.querySelectorAll('[name="footerWidget"]:checked')].map((input) => input.value);
      const footerState = footerPreviewState(preferredFooterOrder);
      const currentZones = collectZones();
      const cards = [...modal.querySelectorAll('[data-frame-zone]')];
      cards.forEach((card, idx) => {
        const z = currentZones[idx];
        if (!z) return;
        syncFrameZonePixels(card, z, modal.querySelector('[name="frameOrientation"]')?.value);
        const headingStrong = card.querySelector('.frame-custom-zone-heading strong');
        const headingDims = card.querySelector('.frame-custom-zone-dims');
        if (headingStrong) headingStrong.textContent = z.label || `Região ${idx + 1}`;
        if (headingDims) headingDims.textContent = `${Math.round(z.width)}% × ${Math.round(z.height)}%`;
        card.dataset.zoneTone = z.id === 'footer' ? 'footer' : String(idx % 4);
      });
      const footerZone = currentZones.find((zone) => zone.id === 'footer');
      const footerWarning = modal.querySelector('[data-frame-footer-warning]');
      const footerFields = modal.querySelector('[data-frame-footer-fields]');
      if (footerWarning) footerWarning.hidden = Boolean(footerZone) || !footerEnabled;
      if (footerFields) footerFields.hidden = !footerEnabled;
      const stage = modal.querySelector('[data-frame-custom-stage]');
      if (stage) {
        stage.classList.toggle('is-portrait', modal.querySelector('[name="frameOrientation"]')?.value === 'portrait');
        stage.querySelectorAll('[data-frame-zone-index]').forEach((el) => {
          const index = Number(el.dataset.frameZoneIndex);
          const zone = currentZones[index]; if (!zone) return;
          el.style.left = `${zone.x}%`; el.style.top = `${zone.y}%`; el.style.width = `${zone.width}%`; el.style.height = `${zone.height}%`;
          const isFooter = zone.id === 'footer' && footerState.enabled;
          el.classList.toggle('is-footer-preview', isFooter);
          if (isFooter) {
            el.style.background = footerState.backgroundColor;
            el.style.color = footerState.textColor;
            el.style.borderTop = `2px solid ${footerState.accentColor}`;
          } else {
            el.style.background = ''; el.style.color = ''; el.style.borderTop = '';
          }
          syncStageZonePixels(el, zone, modal.querySelector('[name="frameOrientation"]')?.value);
          const strip = el.querySelector('.frame-footer-canvas-strip');
          const title = el.querySelector('.frame-zone-title');
          const dims = el.querySelector('.frame-zone-dims');
          if (isFooter && !strip) el.innerHTML = stageZoneInnerMarkup(zone, footerState);
          else if (!isFooter && !title) el.innerHTML = stageZoneInnerMarkup(zone, footerState);
          else {
            if (strip) strip.innerHTML = footerBarPreviewInnerMarkup(footerState);
            if (title) title.textContent = zone.label;
            if (dims) dims.textContent = `${Math.round(zone.width)}% × ${Math.round(zone.height)}%`;
          }
          syncStageZonePixels(el, zone, modal.querySelector('[name="frameOrientation"]')?.value);
        });
      }
      syncZoneHighlight();
      updateHudAndOverlaps(currentZones);
      const footerOptionsVisible = new Set(checkedWidgets);
      if (footerState.layoutStyle === 'canvas') ['logo', 'clock', 'weather', 'quotes'].forEach((key) => footerOptionsVisible.add(key));
      if (footerState.layoutStyle === 'modular') {
        const blockOptionByType = { logo: 'logo', clock: 'clock', date: 'clock', weather: 'weather', quotes: 'quotes' };
        footerState.blocks.forEach((block) => { if (blockOptionByType[block.type]) footerOptionsVisible.add(blockOptionByType[block.type]); });
      }
      modal.querySelectorAll('[data-footer-option-for]').forEach((el) => { el.hidden = !footerOptionsVisible.has(el.dataset.footerOptionFor); });
      modal.querySelectorAll('[data-footer-height-preset]').forEach((btn) => {
        btn.setAttribute('aria-pressed', String(Boolean(footerZone && Math.round(footerZone.height) === Number(btn.dataset.footerHeightPreset))));
      });
      for (const [k, hexVal] of [['background', footerState.backgroundColor], ['text', footerState.textColor], ['accent', footerState.accentColor]]) {
        const out = modal.querySelector(`[data-footer-color-hex="${k}"]`);
        if (out) out.textContent = hexVal;
      }
      const contrastWarn = modal.querySelector('[data-frame-footer-contrast-warning]');
      if (contrastWarn && typeof hexLuminance === 'function') {
        const l1 = hexLuminance(footerState.backgroundColor), l2 = hexLuminance(footerState.textColor);
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        contrastWarn.textContent = ratio < 4.5 ? `Contraste baixo entre fundo e texto (${ratio.toFixed(1)}:1). Considere ajustar as cores para leitura na TV.` : '';
        contrastWarn.hidden = ratio >= 4.5;
      }
      const preview = modal.querySelector('[data-frame-footer-preview]');
      const tvBar = modal.querySelector('[data-footer-tv-bar]');
      if (tvBar) {
        // Mesma proporção da faixa na TV 16:9: largura 100 x altura (56,25% x altura do rodapé).
        const footerCard = [...modal.querySelectorAll('[data-frame-zone]')].find((card) => card.querySelector('[data-zone-type]')?.value === 'footer');
        const footerHeight = Number(footerCard?.querySelector('[data-zone-height]')?.value) || Number(modal.querySelector('[data-footer-height-preset].is-active, [data-footer-height-preset][aria-pressed="true"]')?.dataset.footerHeightPreset) || 12;
        tvBar.style.aspectRatio = `100 / ${(56.25 * Math.min(40, Math.max(5, footerHeight)) / 100).toFixed(2)}`;
        tvBar.innerHTML = footerTvBarMarkup(footerState);
      }
      if (preview) {
        preview.style.backgroundColor = footerState.backgroundColor; preview.style.color = footerState.textColor; preview.style.setProperty('--frame-footer-accent', footerState.accentColor);
        const chipList = preview.querySelector('[data-footer-preview-widgets]');
        const currentOrder = [...chipList.querySelectorAll('[data-footer-widget-chip]')].map((chip) => chip.dataset.footerWidgetChip);
        const preferred = [...preferredFooterOrder, ...currentOrder, ...checkedWidgets];
        const order = [...new Set(preferred)].filter((widget) => checkedWidgets.includes(widget));
        const widgetGrid = modal.querySelector('[data-frame-footer-widget-grid]');
        if (widgetGrid) {
          const allWidgetKeys = [...widgetGrid.querySelectorAll('[data-frame-footer-widget-item]')].map((item) => item.dataset.frameFooterWidgetItem);
          const fullOrder = [...order, ...allWidgetKeys.filter((widget) => !order.includes(widget))];
          for (const widget of fullOrder) {
            const item = [...widgetGrid.querySelectorAll('[data-frame-footer-widget-item]')].find((entry) => entry.dataset.frameFooterWidgetItem === widget);
            if (item) widgetGrid.appendChild(item);
          }
        }
        const selectedLogoId = modal.querySelector('[name="footerLogo"]')?.value || '';
        const selectedLogoAsset = mediaAssets.find((asset) => String(asset.id) === String(selectedLogoId));
        const logoThumbUrl = footerLogoPreviewUrl(selectedLogoAsset);
        const selectedWeatherName = modal.querySelector('[name="footerWeather"]')?.value ? modal.querySelector('[name="footerWeather"]')?.selectedOptions[0]?.textContent : 'São Paulo';
        const labels = {
          logo: selectedLogoAsset ? (selectedLogoAsset.original_filename || selectedLogoAsset.name || 'Logo') : 'Sua logo',
          clock: '18:20 · Domingo, 13/12',
          weather: `${selectedWeatherName} · Dom · Seg`,
          quotes: currencyPreviewLabel(modal) || 'Dólar 5,75 · Euro 6,20'
        };
        const icons = { logo: 'brand', clock: 'clock', weather: 'weather', quotes: 'currency' };
        chipList.innerHTML = order.map((widget, index) => {
          const visual = widget === 'logo' && logoThumbUrl
            ? `<img class="frame-footer-preview-logo${footerState.logoPill ? ' is-logo-pill' : ''}" src="${escapeHtml(logoThumbUrl)}" alt="">`
            : icon(icons[widget], 'icon frame-footer-preview-icon');
          return `<div class="frame-footer-preview-widget" data-footer-widget-chip="${widget}" draggable="true" tabindex="0" role="listitem" aria-label="${escapeHtml(labels[widget])}; elemento ${index + 1}. Use as setas para reorganizar." title="Arraste ou use as setas para reorganizar"><span class="frame-footer-preview-grip" aria-hidden="true">⠿</span>${visual}<span class="frame-footer-preview-value">${escapeHtml(labels[widget])}</span><span class="frame-footer-chip-arrows"><button type="button" data-footer-move="left" data-widget="${widget}" ${index === 0 ? 'disabled' : ''} aria-label="Mover ${escapeHtml(labels[widget])} para esquerda">‹</button><button type="button" data-footer-move="right" data-widget="${widget}" ${index === order.length - 1 ? 'disabled' : ''} aria-label="Mover ${escapeHtml(labels[widget])} para direita">›</button></span></div>`;
        }).join('');
      }
    };
    const ensureFooterRegion = () => {
      promoteToCustomLayout();
      if (!collectZones().some((zone) => zone.id === 'footer')) {
        customZones = collectZones().map((zone) => ({ ...zone, height: Math.max(6, Math.min(zone.height, 82 - zone.y)) }));
        customZones.push({ id: 'footer', label: 'Rodapé', x: 0, y: 82, width: 100, height: 18 });
        renderCustomZones();
      }
      updateFramePreview();
    };
    const tidyZonesWithoutOverlap = () => {
      promoteToCustomLayout();
      const zones = collectZones();
      const footerIndex = zones.findIndex((zone) => zone.id === 'footer');
      const footerHeight = footerIndex >= 0 ? Math.max(10, Math.min(35, zones[footerIndex].height)) : 0;
      const availHeight = footerIndex >= 0 ? 100 - footerHeight : 100;
      const mediaIndexes = zones.map((_, i) => i).filter((i) => i !== footerIndex);
      if (mediaIndexes.length) {
        const cols = mediaIndexes.length <= 3 ? mediaIndexes.length : Math.ceil(Math.sqrt(mediaIndexes.length));
        const rows = Math.ceil(mediaIndexes.length / cols);
        const cellW = roundHalf(100 / cols);
        const cellH = roundHalf(availHeight / rows);
        mediaIndexes.forEach((zoneIdx, slot) => {
          const row = Math.floor(slot / cols);
          const col = slot % cols;
          const x = roundHalf(col * cellW);
          const y = roundHalf(row * cellH);
          const width = col === cols - 1 ? roundHalf(100 - x) : cellW;
          const height = row === rows - 1 ? roundHalf(availHeight - y) : cellH;
          zones[zoneIdx] = { ...zones[zoneIdx], x, y, width, height };
        });
      }
      if (footerIndex >= 0) zones[footerIndex] = { ...zones[footerIndex], x: 0, y: availHeight, width: 100, height: footerHeight };
      customZones = zones;
      renderCustomZones(); updateFramePreview();
    };
    const footerPreviewWidgets = modal?.querySelector('[data-footer-preview-widgets]');
    let draggedFooterWidgetKey = '';
    footerPreviewWidgets?.addEventListener('click', (event) => {
      const moveBtn = event.target.closest('[data-footer-move]');
      if (!moveBtn) return;
      event.preventDefault();
      const items = [...footerPreviewWidgets.querySelectorAll('[data-footer-widget-chip]')].map((item) => item.dataset.footerWidgetChip);
      const index = items.indexOf(moveBtn.dataset.widget);
      const delta = moveBtn.dataset.footerMove === 'left' ? -1 : 1;
      const nextIndex = index + delta;
      if (index < 0 || nextIndex < 0 || nextIndex >= items.length) return;
      [items[index], items[nextIndex]] = [items[nextIndex], items[index]];
      updateFramePreview(items);
    });
    footerPreviewWidgets?.addEventListener('dragstart', (event) => {
      const chip = event.target.closest('[data-footer-widget-chip]');
      if (!chip) return;
      draggedFooterWidgetKey = chip.dataset.footerWidgetChip;
      chip.classList.add('is-dragging');
      if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', draggedFooterWidgetKey); }
    });
    footerPreviewWidgets?.addEventListener('dragover', (event) => {
      const target = event.target.closest('[data-footer-widget-chip]');
      const source = [...footerPreviewWidgets.querySelectorAll('[data-footer-widget-chip]')].find((chip) => chip.dataset.footerWidgetChip === draggedFooterWidgetKey);
      if (!source || !target || source === target) return;
      event.preventDefault();
      const rect = target.getBoundingClientRect();
      footerPreviewWidgets.insertBefore(source, event.clientX > rect.left + rect.width / 2 ? target.nextSibling : target);
    });
    footerPreviewWidgets?.addEventListener('drop', (event) => { event.preventDefault(); updateFramePreview([...footerPreviewWidgets.querySelectorAll('[data-footer-widget-chip]')].map((chip) => chip.dataset.footerWidgetChip)); });
    footerPreviewWidgets?.addEventListener('dragend', (event) => {
      event.target.closest('[data-footer-widget-chip]')?.classList.remove('is-dragging');
      draggedFooterWidgetKey = '';
      updateFramePreview([...footerPreviewWidgets.querySelectorAll('[data-footer-widget-chip]')].map((chip) => chip.dataset.footerWidgetChip));
    });
    footerPreviewWidgets?.addEventListener('keydown', (event) => {
      const chip = event.target.closest('[data-footer-widget-chip]');
      if (!chip || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      const items = [...footerPreviewWidgets.querySelectorAll('[data-footer-widget-chip]')];
      const index = items.indexOf(chip);
      const nextIndex = Math.max(0, Math.min(items.length - 1, index + (event.key === 'ArrowRight' ? 1 : -1)));
      if (nextIndex === index) return;
      event.preventDefault();
      const order = items.map((item) => item.dataset.footerWidgetChip);
      order.splice(index, 1); order.splice(nextIndex, 0, chip.dataset.footerWidgetChip);
      updateFramePreview(order);
      [...modal.querySelectorAll('[data-footer-widget-chip]')].find((item) => item.dataset.footerWidgetChip === chip.dataset.footerWidgetChip)?.focus();
    });
    const footerWidgetGrid = modal?.querySelector('[data-frame-footer-widget-grid]');
    let draggedFooterChoiceKey = '';
    footerWidgetGrid?.addEventListener('dragstart', (event) => {
      const handle = event.target.closest('[data-footer-widget-drag-handle]');
      if (!handle) return;
      draggedFooterChoiceKey = handle.dataset.footerWidgetDragHandle;
      handle.closest('[data-frame-footer-widget-item]')?.classList.add('is-dragging');
      if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', draggedFooterChoiceKey); }
    });
    footerWidgetGrid?.addEventListener('dragover', (event) => {
      const target = event.target.closest('[data-frame-footer-widget-item]');
      const source = [...footerWidgetGrid.querySelectorAll('[data-frame-footer-widget-item]')].find((item) => item.dataset.frameFooterWidgetItem === draggedFooterChoiceKey);
      if (!source || !target || source === target) return;
      event.preventDefault();
      const rect = target.getBoundingClientRect();
      footerWidgetGrid.insertBefore(source, event.clientX > rect.left + rect.width / 2 ? target.nextSibling : target);
    });
    footerWidgetGrid?.addEventListener('drop', (event) => { event.preventDefault(); updateFramePreview([...footerWidgetGrid.querySelectorAll('[data-frame-footer-widget-item]')].map((item) => item.dataset.frameFooterWidgetItem)); });
    footerWidgetGrid?.addEventListener('dragend', (event) => {
      event.target.closest('[data-frame-footer-widget-item]')?.classList.remove('is-dragging');
      draggedFooterChoiceKey = '';
      updateFramePreview([...footerWidgetGrid.querySelectorAll('[data-frame-footer-widget-item]')].map((item) => item.dataset.frameFooterWidgetItem));
    });
    modal?.addEventListener('click', (event) => {
      if (event.target.closest('[data-footer-full-customize]')) {
        event.preventDefault();
        const id = modal.querySelector('[data-frame-footer-fields]')?.dataset.footerResourceId || '';
        const existing = footerResources.find(item => item.id === id) || null;
        try {
          const config = collectFooterConfigFromModal(modal);
          const selected = modal.querySelector('[data-frame-footer-library-pick]');
          const preset = (window.FOOTER_LIBRARY_PRESETS || []).find(item => selected?.value === 'preset:' + item.key);
          void openFooterLibraryEditorModal(existing, config, existing?.name || preset?.name || '', {
            apply(resource) {
              const index = footerResources.findIndex(item => item.id === resource.id);
              if (index < 0) footerResources.push(resource); else footerResources[index] = resource;
              const picker = modal.querySelector('[data-frame-footer-library-pick]');
              if (picker) {
                let option = [...picker.options].find(item => item.value === 'res:' + resource.id);
                if (!option) { option = document.createElement('option'); option.value = 'res:' + resource.id; picker.append(option); }
                option.textContent = resource.name;
                picker.value = option.value;
              }
              window.applyFooterConfigToFrameModal(modal, { ...resource.config, footerResourceId: resource.id }, updateFramePreview);
            }
          }).catch(error => toast(error.message, true));
        } catch (error) { toast(error.message, true); }
        return;
      }
      if (event.target.closest('[data-action="frame-zones-tidy"]')) { event.preventDefault(); tidyZonesWithoutOverlap(); return; }
      if (event.target.closest('[data-action="footer-logo-upload"]')) { event.preventDefault(); modal.querySelector('[data-footer-logo-file]')?.click(); return; }
      const pickerToggle = event.target.closest('[data-footer-picker-toggle]');
      if (pickerToggle) {
        event.preventDefault();
        const picker = pickerToggle.closest('[data-footer-search-picker]');
        const menu = picker?.querySelector('[data-footer-picker-menu]');
        if (menu) {
          const opening = menu.hidden;
          menu.hidden = !opening;
          pickerToggle.setAttribute('aria-expanded', String(opening));
          if (opening) {
            const anchor = pickerToggle.getBoundingClientRect();
            let top = 0;
            let bottom = window.innerHeight;
            for (let parent = picker?.parentElement; parent; parent = parent.parentElement) {
              const overflow = getComputedStyle(parent).overflowY;
              if (/(auto|scroll|hidden|clip)/.test(overflow)) {
                const bounds = parent.getBoundingClientRect();
                top = Math.max(top, bounds.top);
                bottom = Math.min(bottom, bounds.bottom);
              }
            }
            const above = Math.max(0, anchor.top - top - 8);
            const below = Math.max(0, bottom - anchor.bottom - 8);
            const openUp = above > below;
            menu.classList.toggle('is-opening-up', openUp);
            menu.style.setProperty('--footer-picker-space', `${Math.max(90, Math.min(340, openUp ? above : below))}px`);
            const search = menu.querySelector('[data-footer-picker-search]');
            if (search) { search.value = ''; search.dispatchEvent(new Event('input', { bubbles: true })); search.focus({ preventScroll: true }); }
          }
        }
        return;
      }
      const pickerOpt = event.target.closest('[data-footer-picker-option]');
      if (pickerOpt) {
        event.preventDefault();
        const val = String(pickerOpt.dataset.footerPickerOption || '');
        const picker = pickerOpt.closest('[data-footer-search-picker]');
        let chosenCfg = null;
        if (val.startsWith('res:')) {
          const found = footerResources.find((item) => item.id === val.slice(4));
          chosenCfg = found?.config ? { ...found.config, footerResourceId: found.id } : null;
        } else if (val.startsWith('preset:')) {
          const found = (window.FOOTER_LIBRARY_PRESETS || []).find((p) => p.key === val.slice(7));
          chosenCfg = found?.config || null;
        }
        if (chosenCfg && typeof window.applyFooterConfigToFrameModal === 'function') {
          const style = chosenCfg.layoutStyle || 'classic';
          const hasTopModular = style === 'modular' && Array.isArray(chosenCfg.blocks) && chosenCfg.blocks.some((b) => b.row === 'top');
          const isTallCanvas = style === 'canvas' && Array.isArray(chosenCfg.canvasLayers) && chosenCfg.canvasLayers.some((l) => Number(l.y) < 35) && chosenCfg.canvasLayers.some((l) => Number(l.y) + Number(l.height) > 70 && Number(l.y) >= 30);
          const recommendedHeight = (['split-banner', 'ticker-bar'].includes(style) || hasTopModular || isTallCanvas)
            ? 26
            : (style === 'modular' ? 14 : 16);
          ensureFooterRegion();
          applyFooterHeightPreset(recommendedHeight);
          window.applyFooterConfigToFrameModal(modal, chosenCfg, updateFramePreview);
          const labelEl = picker?.querySelector('[data-footer-picker-label]');
          if (labelEl) labelEl.textContent = pickerOpt.querySelector('strong')?.textContent || 'Rodapé selecionado';
          picker?.querySelectorAll('[data-footer-picker-option]').forEach((o) => o.classList.toggle('is-selected', o === pickerOpt));
          toast('Rodapé aplicado. Posição e altura ajustadas automaticamente na diagramação.');
        }
        const menu = picker?.querySelector('[data-footer-picker-menu]');
        if (menu) menu.hidden = true;
        picker?.querySelector('[data-footer-picker-toggle]')?.setAttribute('aria-expanded', 'false');
        return;
      }
      if (!event.target.closest('[data-footer-search-picker]')) {
        modal.querySelectorAll('[data-footer-picker-menu]:not([hidden])').forEach((menu) => {
          menu.hidden = true;
          menu.closest('[data-footer-search-picker]')?.querySelector('[data-footer-picker-toggle]')?.setAttribute('aria-expanded', 'false');
        });
      }
      const zoneCard = event.target.closest('[data-frame-zone]');
      if (zoneCard && !event.target.closest('[data-action="frame-zone-remove"]')) {
        const idx = [...zoneCard.parentElement.children].indexOf(zoneCard);
        if (idx >= 0 && idx !== activeZoneIndex) {
          activeZoneIndex = idx;
          syncZoneHighlight();
          updateHudAndOverlaps();
        }
      }
      const colorPreset = event.target.closest('[data-footer-color-preset]');
      if (colorPreset) {
        modal.querySelector('[name="footerBackground"]').value = colorPreset.dataset.bg;
        modal.querySelector('[name="footerText"]').value = colorPreset.dataset.text;
        modal.querySelector('[name="footerAccent"]').value = colorPreset.dataset.accent;
        updateFramePreview();
        return;
      }
      const heightPreset = event.target.closest('[data-footer-height-preset]');
      if (heightPreset) {
        applyFooterHeightPreset(Number(heightPreset.dataset.footerHeightPreset));
        updateFramePreview();
      }
    });
    modal?.addEventListener('pointerdown', (event) => {
      if (event.target.closest('[data-frame-layout-card]')) rememberCustomDraft();
    });
    modal?.addEventListener('input', (event) => {
      const searchInput = event.target.closest?.('[data-footer-picker-search]');
      if (!searchInput) return;
      const picker = searchInput.closest('[data-footer-search-picker]');
      const q = normalizeSearch(searchInput.value || '');
      let totalVisible = 0;
      picker?.querySelectorAll('[data-footer-picker-group]').forEach((group) => {
        let groupVisible = 0;
        group.querySelectorAll('[data-footer-picker-option]').forEach((opt) => {
          const match = !q || (opt.dataset.searchText || '').includes(q);
          opt.hidden = !match;
          if (match) { groupVisible += 1; totalVisible += 1; }
        });
        group.hidden = groupVisible === 0;
      });
      const empty = picker?.querySelector('[data-footer-picker-empty]');
      if (empty) empty.hidden = totalVisible > 0;
    });
    modal?.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        const openMenu = modal.querySelector('[data-footer-picker-menu]:not([hidden])');
        if (openMenu) {
          event.stopPropagation();
          openMenu.hidden = true;
          const btn = openMenu.closest('[data-footer-search-picker]')?.querySelector('[data-footer-picker-toggle]');
          btn?.setAttribute('aria-expanded', 'false');
          btn?.focus();
          return;
        }
      }
      if (event.target.closest('[data-frame-layout-card]') && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(event.key)) rememberCustomDraft();
    });
    modal?.addEventListener('change', (event) => {
      const target = event.target;
      syncFooterBannerStyle(target, modal);
      if (target.matches('[name="frameLayout"]')) {
        const key = target.value;
        if (key === 'custom') {
          const orientation = modal.querySelector('[name="frameOrientation"]')?.value || 'landscape';
          if (customDrafts.has(orientation)) restoreCustomDraft(orientation);
          else customOrientation = orientation;
        } else {
          const preset = frameLayouts.find((item) => item.key === key);
          baseLayoutKey = key;
          customZones = (preset?.zones || []).map((zone) => ({ ...zone }));
          const footerToggle = modal.querySelector('[name="footerEnabled"]');
          if (footerToggle) footerToggle.checked = customZones.some((zone) => zone.id === 'footer');
          const baseInput = modal.querySelector('[data-frame-base-layout]');
          if (baseInput) baseInput.value = key;
          const orientSelect = modal.querySelector('[name="frameOrientation"]');
          if (orientSelect && preset?.orientation) orientSelect.value = preset.orientation;
        }
        syncCustomLayoutOrientation(modal.querySelector('[name="frameOrientation"]')?.value || 'landscape');
        renderCustomZones(); updateFramePreview();
      } else if (target.matches('[name="frameOrientation"]')) {
        if (selectedKey() === 'custom' && customOrientation !== target.value) {
          rememberCustomDraft();
          restoreCustomDraft(target.value);
          renderCustomZones();
        }
        showLayoutFilter(target.value, true);
        modal.querySelector('[data-frame-custom-stage]')?.classList.toggle('is-portrait', target.value === 'portrait');
        updateFramePreview();
      } else if (target.matches('[data-zone-type]')) {
        promoteToCustomLayout();
        const card = target.closest('[data-frame-zone]');
        if (target.value === 'footer') {
          if (modal.querySelector('[data-frame-zone][data-zone-id="footer"]') && card.dataset.zoneId !== 'footer') { target.value = 'media'; toast('Só pode haver uma região de rodapé.', true); }
          else { card.dataset.zoneId = 'footer'; card.querySelector('[data-zone-label]').value ||= 'Rodapé'; }
        } else if (card.dataset.zoneId === 'footer') card.dataset.zoneId = `region-${[...card.parentElement.children].indexOf(card) + 1}`;
        updateFramePreview();
      } else if (target.matches('[data-zone-label]')) { promoteToCustomLayout(); updateFramePreview(); }
      else if (target.matches('[name="footerEnabled"]')) {
        if (target.checked) ensureFooterRegion(); else updateFramePreview();
      } else if (target.matches('[data-frame-footer-library-pick]')) {
        const val = String(target.value || '');
        if (!val) return;
        let chosenCfg = null;
        if (val.startsWith('res:')) {
          const found = footerResources.find((item) => item.id === val.slice(4));
          chosenCfg = found?.config ? { ...found.config, footerResourceId: found.id } : null;
        } else if (val.startsWith('preset:')) {
          const found = (window.FOOTER_LIBRARY_PRESETS || []).find((p) => p.key === val.slice(7));
          chosenCfg = found?.config || null;
        }
        if (chosenCfg && typeof window.applyFooterConfigToFrameModal === 'function') {
          window.applyFooterConfigToFrameModal(modal, chosenCfg, updateFramePreview);
          toast('Rodapé aplicado. Você pode ajustar logo, fuso horário e clima logo abaixo.');
        }
      } else if (target.matches('[name="footerTemplate"]')) {
        const widgets = frameFooterPresetWidgets[target.value] || [];
        modal.querySelectorAll('[name="footerWidget"]').forEach((input) => { input.checked = widgets.includes(input.value); });
        const colors = { 'notice-bar': ['#09223B', '#FFFFFF', '#38BDF8'], 'ticker-bar': ['#0F172A', '#FFFFFF', '#38BDF8'], 'cards-bar': ['#0F172A', '#FFFFFF', '#2B6FD6'], 'qr-promo-bar': ['#0B2545', '#FFFFFF', '#22C55E'], modular: ['#09223B', '#FFFFFF', '#38BDF8'], 'broadcast-bar': ['#0B4B28', '#FFFFFF', '#74C344'], 'company-info': ['#0F172A', '#FFFFFF', '#2B6FD6'], 'brand-clock': ['#0F766E', '#FFFFFF', '#99F6E4'], 'weather-clock': ['#164E63', '#FFFFFF', '#67E8F9'], 'market-ticker': ['#1E293B', '#FFFFFF', '#FBBF24'], custom: null }[target.value];
        if (colors) ['footerBackground', 'footerText', 'footerAccent'].forEach((name, index) => { modal.querySelector(`[name="${name}"]`).value = colors[index]; });
        const styleSelect = modal.querySelector('[name="footerLayoutStyle"]');
        const shapeSelect = modal.querySelector('[name="footerLogoShape"]');
        const modeSelect = modal.querySelector('[name="footerBannerMode"]');
        if (target.value === 'notice-bar') {
          if (styleSelect) styleSelect.value = 'split-banner';
          if (shapeSelect) shapeSelect.value = 'diagonal';
          if (modeSelect) modeSelect.value = 'static';
        } else if (['ticker-bar', 'cards-bar', 'qr-promo-bar', 'modular', 'canvas'].includes(target.value)) {
          if (styleSelect) styleSelect.value = target.value;
          if (modeSelect) modeSelect.value = target.value === 'ticker-bar' ? 'ticker' : 'static';
        } else if (styleSelect && target.value !== 'custom') {
          styleSelect.value = 'classic';
        }
        updateFramePreview(widgets);
      } else if (target.matches('[data-footer-logo-file]')) {
        const file = target.files?.[0];
        if (!file) return;
        const formData = new FormData();
        formData.append('files', file, file.name);
        fetch(`${techPlayModuleBasePath()}/media`, { method: 'POST', body: formData, credentials: 'same-origin', headers: tabRequestHeaders() })
          .then(async (res) => { const data = await res.json().catch(() => ({})); if (!res.ok) throw new Error(data.message || 'Erro ao enviar logo.'); return data; })
          .then((data) => {
            const uploaded = data.assets?.[0];
            if (!uploaded) throw new Error('Nenhum arquivo retornado.');
            mediaAssets.unshift(uploaded);
            const select = modal.querySelector('[name="footerLogo"]');
            if (select) {
              const opt = document.createElement('option');
              opt.value = uploaded.id;
              opt.textContent = uploaded.original_filename || uploaded.name || file.name;
              select.append(opt);
              select.value = uploaded.id;
            }
            updateFramePreview();
            toast('Logo enviada e selecionada no rodapé.');
          })
          .catch((error) => toast(error.message, true))
          .finally(() => { target.value = ''; });
      } else if (target.matches('[name="footerTimezone"], [name="footerLayoutStyle"], [name="footerBannerMessages"], [name="footerBannerMode"], [name="footerBannerAlign"], [name="footerBannerRotation"], [name="footerBannerBackground"], [name="footerBannerText"], [name="footerQrUrl"], [name="footerQrLabel"], [name="footerLogoShape"], [name="footerLanguage"], [name="footerSeparatorStyle"], [name="footerSeparatorColor"], [name="footerSeparatorSameAccent"], [name="footerTextScale"], [name="footerLogoScale"], [name="footerWidget"], [name="footerLogo"], [name="footerLogoPill"], [name="footerWeather"], [name="footerForecastDays"], [name="footerBackground"], [name="footerText"], [name="footerAccent"], [name="currencyPair"], [data-fb-type], [data-fb-row], [data-fb-width], [data-fb-shape], [data-fb-align], [data-fb-bg], [data-fb-tx], [data-fb-text], [data-fb-qr], [data-fc-json]')) {
        if (target.matches('[name="footerBannerBackground"], [name="footerBannerText"]')) {
          const code = target.parentElement?.querySelector('code');
          if (code) code.textContent = String(target.value || '').toUpperCase();
        }
        updateFramePreview();
      }
    });
    modal?.addEventListener('click', (event) => {
      const addBtn = event.target.closest('[data-footer-block-add]');
      const presetBtn = event.target.closest('[data-footer-block-preset]');
      const removeBtn = event.target.closest('[data-footer-block-remove]');
      const moveBtn = event.target.closest('[data-footer-block-move]');
      if (!addBtn && !presetBtn && !removeBtn && !moveBtn) return;
      const list = modal.querySelector('[data-footer-block-list]');
      if (!list) return;
      let blocks = readFooterBlocksFromModal(modal);
      if (addBtn) {
        if (blocks.length >= 12) { toast('Limite de 12 blocos no rodapé.', true); return; }
        blocks.push({ type: 'text', row: 'bottom', shape: 'rounded', align: 'center', backgroundColor: '#12395B', textColor: '#FFFFFF', text: 'Novo bloco' });
      } else if (presetBtn) {
        blocks = [
          { type: 'ticker', row: 'top', widthPercent: 100, shape: 'flat', align: 'left', backgroundColor: '#12395B', textColor: '#FFFFFF', text: 'Últimas novidades • Promoções exclusivas na recepção • Baixe nosso aplicativo!' },
          { type: 'date', row: 'bottom', widthPercent: 18, shape: 'flat', align: 'center', backgroundColor: '#09223B', textColor: '#FFFFFF' },
          { type: 'clock', row: 'bottom', widthPercent: 24, shape: 'diagonal-both', align: 'center', backgroundColor: '#17436B', textColor: '#FFFFFF' },
          { type: 'weather', row: 'bottom', widthPercent: 20, shape: 'flat', align: 'center', backgroundColor: '#09223B', textColor: '#FFFFFF' },
          { type: 'qrcode', row: 'bottom', widthPercent: 18, shape: 'rounded', align: 'center', backgroundColor: '#0E3A5E', textColor: '#FFFFFF', text: 'Acesse', qrUrl: 'https://tecplayer.grupotec.dev.br' },
          { type: 'logo', row: 'bottom', widthPercent: 20, shape: 'diagonal-left', align: 'center', backgroundColor: '#051322', textColor: '#FFFFFF' }
        ];
      } else if (removeBtn) {
        const idx = Number(removeBtn.closest('[data-footer-block-card]')?.dataset.blockIndex);
        if (Number.isInteger(idx)) blocks.splice(idx, 1);
      } else if (moveBtn) {
        const idx = Number(moveBtn.closest('[data-footer-block-card]')?.dataset.blockIndex);
        const dir = Number(moveBtn.dataset.footerBlockMove);
        const next = idx + dir;
        if (Number.isInteger(idx) && next >= 0 && next < blocks.length) {
          const [moved] = blocks.splice(idx, 1);
          blocks.splice(next, 0, moved);
        }
      }
      list.innerHTML = blocks.map((b, i) => footerBlockCardMarkup(b, i)).join('');
      updateFramePreview();
    });
    modal?.addEventListener('input', (event) => {
      if (event.target.matches('[name="footerBackground"], [name="footerText"], [name="footerAccent"], [name="footerBannerBackground"], [name="footerBannerText"], [name="footerBannerMessages"], [name="footerBannerFont"], [name="footerQrUrl"], [name="footerQrLabel"], [data-fb-text], [data-fb-qr], [data-fb-bg], [data-fb-tx], [data-fb-width]')) {
        if (event.target.matches('[name="footerBannerBackground"], [name="footerBannerText"]')) {
          const code = event.target.parentElement?.querySelector('code');
          if (code) code.textContent = String(event.target.value || '').toUpperCase();
        }
        updateFramePreview();
        return;
      }
      const card = event.target.closest('[data-frame-zone]');
      if (!card) return;
      promoteToCustomLayout();
      const index = [...card.parentElement.children].indexOf(card);
      activeZoneIndex = index;
      customZones[index] = collectZones()[index];
      updateFramePreview();
    });
    modal?.querySelector('[data-action="frame-zone-add"]')?.addEventListener('click', () => {
      promoteToCustomLayout();
      customZones = collectZones();
      if (customZones.length >= 12) { toast('A diagramação aceita até 12 regiões.', true); return; }
      const bigMainIndex = customZones.findIndex((z) => z.id !== 'footer' && z.width >= 80 && z.x <= 5);
      let newZone;
      if (bigMainIndex >= 0 && customZones.filter((z) => z.id !== 'footer').length === 1) {
        const mainZone = customZones[bigMainIndex];
        customZones[bigMainIndex] = { ...mainZone, width: 68 };
        newZone = { id: `region-${customZones.length + 1}`, label: 'Lateral', x: 68, y: mainZone.y, width: 32, height: mainZone.height };
      } else {
        const step = (customZones.length % 4) * 5;
        newZone = { id: `region-${customZones.length + 1}`, label: `Região ${customZones.length + 1}`, x: 5 + step, y: 5 + step, width: 40, height: 40 };
      }
      customZones.push(newZone);
      activeZoneIndex = customZones.length - 1;
      renderCustomZones(); updateFramePreview();
    });
    const stage = modal?.querySelector('[data-frame-custom-stage]');
    const applyZoneToDom = (index, zone) => {
      customZones[index] = zone;
      const card = modal.querySelectorAll('[data-frame-zone]')[index];
      if (card) {
        syncFrameZonePixels(card, zone, modal.querySelector('[name="frameOrientation"]')?.value);
        for (const [selector, value] of [['[data-zone-x]', zone.x], ['[data-zone-y]', zone.y], ['[data-zone-width]', zone.width], ['[data-zone-height]', zone.height]]) {
          const input = card.querySelector(selector);
          if (input) input.value = roundHalf(value);
        }
        const dimsEl = card.querySelector('.frame-custom-zone-dims');
        if (dimsEl) dimsEl.textContent = `${Math.round(zone.width)}% × ${Math.round(zone.height)}%`;
      }
      const stageZone = stage?.querySelector(`[data-frame-zone-index="${index}"]`);
      if (stageZone) {
        stageZone.style.left = `${zone.x}%`; stageZone.style.top = `${zone.y}%`;
        stageZone.style.width = `${zone.width}%`; stageZone.style.height = `${zone.height}%`;
        syncStageZonePixels(stageZone, zone, modal.querySelector('[name="frameOrientation"]')?.value);
        const dims = stageZone.querySelector('.frame-zone-dims');
        if (dims) dims.textContent = `${Math.round(zone.width)}% × ${Math.round(zone.height)}%`;
      }
      updateHudAndOverlaps(customZones);
    };
    const snapToNearest = (value, candidates, threshold) => {
      let closest = value;
      let distance = threshold + 0.001;
      for (const candidate of candidates) {
        const delta = Math.abs(candidate - value);
        if (delta <= threshold && delta < distance) { closest = candidate; distance = delta; }
      }
      return { value: closest, snapped: Math.abs(closest - value) > 0.001 };
    };
    stage?.addEventListener('pointerdown', (event) => {
      const zoneEl = event.target.closest('[data-frame-zone-index]');
      if (!zoneEl) return;
      event.preventDefault();
      zoneEl.focus({ preventScroll: true });
      promoteToCustomLayout();
      const zones = collectZones();
      const rect = stage.getBoundingClientRect();
      const index = Number(zoneEl.dataset.frameZoneIndex);
      const resizeDir = event.target.closest('[data-resize-dir]')?.dataset.resizeDir || '';
      activeZoneIndex = index;
      drag = { index, resizeDir, startX: event.clientX, startY: event.clientY, rect, zone: { ...zones[index] }, others: zones.filter((_, i) => i !== index) };
      customZones = zones;
      stage.classList.add('is-dragging');
      zoneEl.classList.add('is-dragging');
      syncZoneHighlight();
      stage.setPointerCapture(event.pointerId);
    });
    stage?.addEventListener('pointermove', (event) => {
      if (!drag) return;
      const dx = (event.clientX - drag.startX) / drag.rect.width * 100;
      const dy = (event.clientY - drag.startY) / drag.rect.height * 100;
      const base = drag.zone;
      const zone = { ...base };
      const freeMove = event.altKey;
      const gridStep = event.shiftKey ? 5 : 0;
      const threshX = 8 / drag.rect.width * 100;
      const threshY = 8 / drag.rect.height * 100;
      const xCandidates = [0, 50, 100, ...drag.others.flatMap((o) => [o.x, o.x + o.width / 2, o.x + o.width])];
      const yCandidates = [0, 50, 100, ...drag.others.flatMap((o) => [o.y, o.y + o.height / 2, o.y + o.height])];
      let guideX = null;
      let guideY = null;
      const minSize = 6;
      if (drag.resizeDir) {
        let left = base.x, top = base.y, right = base.x + base.width, bottom = base.y + base.height;
        if (drag.resizeDir.includes('e')) {
          right = Math.max(left + minSize, Math.min(100, right + dx));
          if (gridStep) right = Math.max(left + minSize, Math.min(100, Math.round(right / gridStep) * gridStep));
          else if (!freeMove) {
            const snap = snapToNearest(right, xCandidates.filter((e) => e >= left + minSize), threshX);
            if (snap.snapped) { right = snap.value; guideX = snap.value; }
          }
        }
        if (drag.resizeDir.includes('w')) {
          left = Math.max(0, Math.min(right - minSize, left + dx));
          if (gridStep) left = Math.max(0, Math.min(right - minSize, Math.round(left / gridStep) * gridStep));
          else if (!freeMove) {
            const snap = snapToNearest(left, xCandidates.filter((e) => e <= right - minSize), threshX);
            if (snap.snapped) { left = snap.value; guideX = snap.value; }
          }
        }
        if (drag.resizeDir.includes('s')) {
          bottom = Math.max(top + minSize, Math.min(100, bottom + dy));
          if (gridStep) bottom = Math.max(top + minSize, Math.min(100, Math.round(bottom / gridStep) * gridStep));
          else if (!freeMove) {
            const snap = snapToNearest(bottom, yCandidates.filter((e) => e >= top + minSize), threshY);
            if (snap.snapped) { bottom = snap.value; guideY = snap.value; }
          }
        }
        if (drag.resizeDir.includes('n')) {
          top = Math.max(0, Math.min(bottom - minSize, top + dy));
          if (gridStep) top = Math.max(0, Math.min(bottom - minSize, Math.round(top / gridStep) * gridStep));
          else if (!freeMove) {
            const snap = snapToNearest(top, yCandidates.filter((e) => e <= bottom - minSize), threshY);
            if (snap.snapped) { top = snap.value; guideY = snap.value; }
          }
        }
        zone.x = roundHalf(left); zone.y = roundHalf(top);
        zone.width = roundHalf(right - left); zone.height = roundHalf(bottom - top);
      } else {
        let nextX = Math.max(0, Math.min(100 - zone.width, base.x + dx));
        let nextY = Math.max(0, Math.min(100 - zone.height, base.y + dy));
        if (gridStep) {
          nextX = Math.max(0, Math.min(100 - zone.width, Math.round(nextX / gridStep) * gridStep));
          nextY = Math.max(0, Math.min(100 - zone.height, Math.round(nextY / gridStep) * gridStep));
        } else if (!freeMove) {
          const snapLeft = snapToNearest(nextX, xCandidates, threshX);
          const snapRight = snapToNearest(nextX + zone.width, xCandidates, threshX);
          if (snapLeft.snapped && (!snapRight.snapped || Math.abs(snapLeft.value - nextX) <= Math.abs(snapRight.value - (nextX + zone.width)))) {
            nextX = snapLeft.value; guideX = snapLeft.value;
          } else if (snapRight.snapped) {
            nextX = snapRight.value - zone.width; guideX = snapRight.value;
          }
          const snapTop = snapToNearest(nextY, yCandidates, threshY);
          const snapBottom = snapToNearest(nextY + zone.height, yCandidates, threshY);
          if (snapTop.snapped && (!snapBottom.snapped || Math.abs(snapTop.value - nextY) <= Math.abs(snapBottom.value - (nextY + zone.height)))) {
            nextY = snapTop.value; guideY = snapTop.value;
          } else if (snapBottom.snapped) {
            nextY = snapBottom.value - zone.height; guideY = snapBottom.value;
          }
        }
        zone.x = Math.max(0, Math.min(100 - zone.width, roundHalf(nextX)));
        zone.y = Math.max(0, Math.min(100 - zone.height, roundHalf(nextY)));
      }
      setSnapGuides(stage, guideX, guideY);
      const stageZone = stage.querySelector(`[data-frame-zone-index="${drag.index}"]`);
      stageZone?.classList.toggle('is-snapping', guideX !== null || guideY !== null);
      stage.classList.toggle('is-snapping', guideX !== null || guideY !== null);
      applyZoneToDom(drag.index, zone);
    });
    const finishFrameDrag = () => {
      if (!drag) return;
      drag = null;
      stage?.classList.remove('is-dragging', 'is-snapping');
      stage?.querySelectorAll('.is-dragging, .is-snapping').forEach((zone) => zone.classList.remove('is-dragging', 'is-snapping'));
      setSnapGuides(stage, null, null);
      updateFramePreview();
    };
    stage?.addEventListener('pointerup', finishFrameDrag);
    stage?.addEventListener('pointercancel', finishFrameDrag);
    stage?.addEventListener('keydown', (event) => {
      const zoneEl = event.target.closest('[data-frame-zone-index]');
      if (!zoneEl || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      promoteToCustomLayout();
      const index = Number(zoneEl.dataset.frameZoneIndex);
      const step = event.shiftKey ? 5 : 1;
      const zones = collectZones();
      const zone = { ...zones[index] };
      if (event.key === 'ArrowLeft') zone.x -= step;
      if (event.key === 'ArrowRight') zone.x += step;
      if (event.key === 'ArrowUp') zone.y -= step;
      if (event.key === 'ArrowDown') zone.y += step;
      customZones = zones;
      applyZoneToDom(index, clampZone(zone));
    });
    renderCustomZones(); updateFramePreview();
  }
}
function currencyPreviewLabel(modal) { const pairs = [...modal.querySelectorAll('[name="currencyPair"]:checked')].map((input) => input.value); return pairs.length ? pairs.map((pair) => `${pair.split('/')[0]} ${pair.startsWith('USD') ? '5,40' : pair.startsWith('EUR') ? '6,20' : '7,10'}`).join(' · ') : ''; }
function techPlayModuleShellMarkup(moduleKey) {
  const module = techPlayModuleUi(moduleKey);
  if (!module) return '';
  if (moduleKey === 'tiktok') return techPlayTikTokShellMarkup(false);
  return `<div class="techplay-module-page" data-techplay-module-view data-module-key="${escapeHtml(moduleKey)}" data-module-context="false"><div class="view-header techplay-reference-heading"><div><h2>${escapeHtml(module.label)}</h2><p>${escapeHtml(module.description)}</p></div>${techPlayReferenceQuickActions(moduleKey)}</div><div data-techplay-module-body><section class="panel techplay-module-panel"><div class="empty techplay-module-loading"><span class="loading-spinner" aria-hidden="true"></span>Carregando ${escapeHtml(module.label)}…</div></section></div></div>`;
}
function techPlayModuleContextShellMarkup(moduleKey) {
  const module = techPlayModuleUi(moduleKey);
  if (!module) return '';
  if (moduleKey === 'tiktok') return techPlayTikTokShellMarkup(true);
  return `<div class="playlist-context-source techplay-module-context" data-techplay-module-view data-module-key="${escapeHtml(moduleKey)}" data-module-context="true"><div class="playlist-source-heading techplay-reference-heading"><div><h3>${icon(module.icon)}${escapeHtml(module.label)}</h3><small>${escapeHtml(module.description)}</small></div>${techPlayReferenceQuickActions(moduleKey, null, true)}</div><div data-techplay-module-body><section class="panel techplay-module-panel"><div class="empty techplay-module-loading"><span class="loading-spinner" aria-hidden="true"></span>Carregando ${escapeHtml(module.label)}…</div></section></div></div>`;
}
async function hydrateTechPlayModule(root) {
  if (!root || root.dataset.techplayHydration) return;
  const moduleKey = root.dataset.moduleKey;
  if (!techPlayModuleUi(moduleKey)) return;
  root.dataset.techplayHydration = 'loading';
  const body = root.querySelector('[data-techplay-module-body]');
  try {
    const playlistId = root.dataset.moduleContext === 'true' ? root.closest('[data-playlist-editor]')?.dataset.playlistId || '' : '';
    const query = playlistId ? `?playlistId=${encodeURIComponent(playlistId)}` : '';
    const data = await requestCached(`${techPlayModulePath(moduleKey)}${query}`);
    if (moduleKey === 'youtube') root.techPlayYoutubeResources = data.resources || [];
    if (moduleKey === 'frame') {
      const quickActions = root.querySelector('.techplay-reference-quick-actions');
      if (quickActions) quickActions.outerHTML = techPlayReferenceQuickActions(moduleKey, data, root.dataset.moduleContext === 'true');
    }
    if (body) body.innerHTML = moduleKey === 'tiktok' ? techPlayTikTokBodyMarkup(data, root.dataset.moduleContext === 'true') : moduleKey === 'youtube' ? techPlayYouTubeBodyMarkup(data, root.dataset.moduleContext === 'true') : techPlayModuleBodyMarkup(data, root.dataset.moduleContext === 'true');
    root.dataset.techplayHydration = 'ready';
  } catch (error) {
    const target = root.querySelector('[data-techplay-module-body]');
    if (target) target.innerHTML = `<div class="panel"><div class="empty"><strong>${escapeHtml(moduleKey)}</strong>${escapeHtml(error.message || 'Não foi possível carregar o módulo.')}</div></div>`;
    root.dataset.techplayHydration = 'error';
  }
}
const baseRenderViewWithoutBlocking = renderView;
renderView = async function renderViewWithoutBlocking() {
  const renderGeneration = activeRenderGeneration;
  await baseRenderViewWithoutBlocking();
  if (renderGeneration !== renderViewGeneration) return;
  document.querySelectorAll('[data-techplay-module-view]').forEach((root) => {
    if (!root.dataset.techplayHydration) void hydrateTechPlayModule(root);
  });
};
const techPlayBasePlaceholder = loadProgrammingPlaceholder;
loadProgrammingPlaceholder = function loadProgrammingPlaceholderWithTechPlayModules(section) {
  if (techPlayModuleUi(section)) return techPlayModuleShellMarkup(section);
  return techPlayBasePlaceholder(section);
};
const techPlayBaseContextMarkup = playlistContextualSourceMarkup;
playlistContextualSourceMarkup = function playlistContextualSourceMarkupWithTechPlayModules(source) {
  if (techPlayModuleUi(source)) return techPlayModuleContextShellMarkup(source);
  return techPlayBaseContextMarkup(source);
};
const techPlayModuleObserver = new MutationObserver(() => {
  document.querySelectorAll('[data-techplay-module-view]').forEach((root) => { if (!root.dataset.techplayHydration) void hydrateTechPlayModule(root); });
});
techPlayModuleObserver.observe(document.getElementById('content'), { childList: true, subtree: true });
document.getElementById('content').addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action]');
  const action = target?.dataset.action;
  if (!target || !['techplay-module-new', 'techplay-module-edit', 'techplay-module-delete', 'techplay-module-attach', 'techplay-module-detach', 'techplay-module-copy', 'techplay-module-filter', 'techplay-reference-open', 'techplay-youtube-mode', 'techplay-youtube-live-copy', 'techplay-youtube-live-stop', 'techplay-tiktok-open', 'techplay-tiktok-mode', 'techplay-tiktok-copy', 'techplay-tiktok-refresh', 'techplay-tiktok-disconnect', 'techplay-tiktok-open-playlist'].includes(action)) return;
  event.preventDefault();
  try {
    const moduleKey = target.dataset.moduleKey || target.closest('[data-module-key]')?.dataset.moduleKey;
    if (action === 'techplay-reference-open') {
      if (moduleKey === 'championships') return await openTechPlayModuleEditor('championships', '', 'competition');
      return await openTechPlayReferenceModal(moduleKey, target.dataset.referenceAction || '');
    }
    if (action === 'techplay-youtube-mode') {
      const root = target.closest('[data-techplay-module-view][data-module-context="true"]');
      const mode = target.dataset.youtubePlaylistType || '';
      if (!root || !youtubePlaylistTypeSections.some(([type]) => type === mode)) return;
      state.youtubePlaylistType = mode;
      root.querySelectorAll('[data-action="techplay-youtube-mode"]').forEach((button) => {
        const active = button.dataset.youtubePlaylistType === mode;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      });
      const body = root.querySelector('[data-techplay-module-body]');
      if (body) body.innerHTML = techPlayYouTubeBodyMarkup({ resources: root.techPlayYoutubeResources || [] }, true);
      return;
    }
    if (action === 'techplay-youtube-live-copy') {
      const value = target.dataset.copyValue || '';
      if (!value) return;
      await copyTextToClipboard(value);
      const feedback = target.closest('.techplay-youtube-live-copy')?.querySelector('.techplay-youtube-live-copy-feedback');
      if (feedback) { feedback.textContent = 'Copiado'; feedback.classList.add('is-visible'); window.setTimeout(() => feedback.classList.remove('is-visible'), 1000); }
      return;
    }
    if (action === 'techplay-youtube-live-stop') {
      if (!confirm('Finalizar esta live do YouTube?')) return;
      await request(`${techPlayModulePath('youtube')}/lives/${encodeURIComponent(target.dataset.resourceId)}/stop`, { method: 'POST', body: JSON.stringify({}) });
      toast('Live finalizada.');
      return await refreshTechPlayModuleRoot(target.closest('[data-techplay-module-view]'));
    }
    if (action === 'techplay-module-new') return await openTechPlayModuleEditor(moduleKey, '', target.dataset.resourceType || '');
    if (action === 'techplay-module-edit') return await openTechPlayModuleEditor(moduleKey, target.dataset.resourceId);
    if (action === 'techplay-tiktok-copy') {
      const value = target.dataset.copyValue || '';
      if (value) {
        await copyTextToClipboard(value);
        const feedback = target.closest('.techplay-tiktok-copy-action')?.querySelector('.techplay-tiktok-copy-feedback');
        if (feedback) {
          feedback.textContent = 'Copiado';
          feedback.classList.add('is-visible');
          window.setTimeout(() => feedback.classList.remove('is-visible'), 1000);
        }
      }
      return;
    }
    if (action === 'techplay-tiktok-refresh') {
      await renderView();
      toast('Dados do TikTok atualizados.');
      return;
    }
    if (action === 'techplay-tiktok-disconnect') {
      if (!confirm('Desconectar esta conta TikTok?')) return;
      await request(techPlayModulePath('tiktok', `/resources/${encodeURIComponent(target.dataset.resourceId)}`), { method: 'DELETE' });
      toast('Conta TikTok desconectada.');
      return await renderView();
    }
    if (action === 'techplay-tiktok-open-playlist') return await openTechPlayTikTokModal('playlists');
    if (action === 'techplay-tiktok-open' || action === 'techplay-tiktok-mode') {
      const mode = target.dataset.tiktokMode === 'playlists' ? 'playlists' : 'accounts';
      const root = target.closest('[data-techplay-module-view]');
      if (action === 'techplay-tiktok-open' && root?.dataset.moduleContext !== 'true') return await openTechPlayTikTokModal(mode);
      root?.querySelectorAll('[data-action="techplay-tiktok-open"], [data-action="techplay-tiktok-mode"]').forEach((button) => {
        const active = button.dataset.tiktokMode === mode;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      });
      root?.querySelectorAll('[data-tiktok-mode-panel]').forEach((panel) => { panel.hidden = panel.dataset.tiktokModePanel !== mode; });
      return;
    }
    if (action === 'techplay-module-filter') {
      const panel = target.closest('[data-techplay-module-panel]');
      panel?.querySelectorAll('[data-action="techplay-module-filter"]').forEach((button) => button.classList.toggle('is-active', button === target));
      panel?.querySelectorAll('[data-techplay-module-resource]').forEach((card) => { card.hidden = target.dataset.moduleFilter !== 'ALL' && card.querySelector('.techplay-module-resource-copy span')?.textContent?.toLowerCase() !== techPlayModuleTypeLabel(techPlayModuleUi(moduleKey), target.dataset.moduleFilter).toLowerCase(); });
      return;
    }
    if (action === 'techplay-module-delete') {
      if (!confirm('Excluir este recurso do TecPlay?')) return;
      await request(techPlayModulePath(moduleKey, `/resources/${encodeURIComponent(target.dataset.resourceId)}`), { method: 'DELETE' });
      toast('Recurso excluído.');
      return await renderView();
    }
    const editor = document.querySelector('[data-playlist-editor]');
    if (!editor) return;
    const path = techPlayModulePath(moduleKey, `/resources/${encodeURIComponent(target.dataset.resourceId)}`);
    if (action === 'techplay-module-copy') {
      const originalAssociationId = target.dataset.playlistModuleItemId;
      const result = await request(`${path}/duplicate-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: editor.dataset.playlistId }) });
      await refreshPlaylistEditor();
      const rows = [...document.querySelectorAll('[data-playlist-module-resource]')];
      const original = rows.find((row) => row.dataset.playlistModuleItemId === originalAssociationId);
      const duplicate = rows.find((row) => row.dataset.playlistModuleItemId === result.associationId);
      if (original && duplicate) original.parentElement.insertBefore(duplicate, original.nextSibling);
      renumberPlaylistItems();
      await savePlaylistEditor({ refresh: false });
      toast('Cópia adicionada à playlist.');
      return;
    } else if (action === 'techplay-module-attach') {
      await request(`${path}/attach-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: editor.dataset.playlistId }) });
      toast('Conteúdo associado à playlist.');
    } else if (action === 'techplay-module-detach') {
      await request(`${path}/from-playlist`, { method: 'DELETE', body: JSON.stringify({ playlistId: editor.dataset.playlistId }) });
      toast('Conteúdo removido da playlist.');
    }
    await refreshPlaylistEditor();
  } catch (error) { toast(error.message, true); }
});
document.getElementById('content').addEventListener('submit', async (event) => {
  const newsSearchForm = event.target.closest('[data-news-search-form]');
  if (newsSearchForm) {
    event.preventDefault();
    await applyNewsSearch(newsSearchForm.querySelector('[data-news-search]'));
    return;
  }
  const form = event.target.closest('[data-techplay-youtube-live-form]');
  if (!form) return;
  event.preventDefault();
  await submitTechPlayYoutubeLiveForm(form);
});
document.getElementById('modalRoot').addEventListener('click', async (event) => {
  const root = document.getElementById('modalRoot');
  const target = event.target.closest('[data-action]');
  const action = target?.dataset.action;
  const closePreview = () => {
    root.querySelector('[data-techplay-tiktok-preview-backdrop]')?.remove();
    root.querySelector('[data-techplay-tiktok-modal-backdrop]')?.classList.remove('is-preview-hidden');
  };
  if (event.target.matches('[data-techplay-tiktok-preview-backdrop]')) { closePreview(); return; }
  if (action === 'techplay-tiktok-close-preview') { closePreview(); return; }
  if (event.target.matches('[data-techplay-tiktok-modal-backdrop]')) { root.innerHTML = ''; return; }
  if (!target || !root.querySelector('.techplay-tiktok-modal')) return;
  event.preventDefault();
  try {
    if (action === 'techplay-tiktok-close') { root.innerHTML = ''; return; }
    if (action === 'techplay-tiktok-modal-tab') {
      root.dataset.techplayTikTokMode = target.dataset.tiktokMode === 'playlists' ? 'playlists' : 'accounts';
      renderTechPlayTikTokModal(root.techPlayTikTokResources || [], root.dataset.techplayTikTokMode);
      return;
    }
    if (action === 'techplay-tiktok-search-clear') {
      const search = root.querySelector('[data-techplay-tiktok-search]');
      if (search) { search.value = ''; search.dispatchEvent(new Event('input', { bubbles: true })); }
      return;
    }
    if (action === 'techplay-module-new') {
      root.innerHTML = '';
      return await openTechPlayModuleEditor('tiktok', '', target.dataset.resourceType || '');
    }
    if (action === 'techplay-module-edit') {
      root.innerHTML = '';
      return await openTechPlayModuleEditor('tiktok', target.dataset.resourceId);
    }
    if (action === 'techplay-tiktok-add-video') {
      const input = root.querySelector('[data-techplay-tiktok-video-url]');
      const url = input?.value.trim() || '';
      if (!url) return toast('Informe o link público do vídeo TikTok.', true);
      await request(techPlayModulePath('tiktok', `/resources/${encodeURIComponent(target.dataset.resourceId)}/videos`), { method: 'POST', body: JSON.stringify({ url }) });
      toast('Vídeo adicionado à playlist.');
      return await refreshTechPlayTikTokModal();
    }
    if (action === 'techplay-tiktok-preview-video') {
      const resource = (root.techPlayTikTokResources || []).find((item) => item.id === target.dataset.resourceId);
      const video = resource?.config?.videoLinks?.find((item) => item.id === target.dataset.videoId);
      if (!video) return;
      root.querySelector('[data-techplay-tiktok-modal-backdrop]')?.classList.add('is-preview-hidden');
      root.insertAdjacentHTML('beforeend', techPlayTikTokPreviewMarkup(video));
      return;
    }
    if (action === 'techplay-tiktok-edit-video') {
      const resource = (root.techPlayTikTokResources || []).find((item) => item.id === target.dataset.resourceId);
      const video = resource?.config?.videoLinks?.find((item) => item.id === target.dataset.videoId);
      if (!resource || !video) return;
      openModal('Editar legenda PT-BR', `<div class="field"><label>Legenda</label><input name="title" maxlength="180" value="${escapeHtml(video.title || '')}" placeholder="Legenda do vídeo"></div>`, 'Salvar', async (form) => {
        await request(techPlayModulePath('tiktok', `/resources/${encodeURIComponent(resource.id)}/videos/${encodeURIComponent(video.id)}`), { method: 'PATCH', body: JSON.stringify({ title: form.get('title') || '' }) });
        toast('Legenda atualizada.');
        await refreshTechPlayTikTokModal();
      });
      return;
    }
    if (action === 'techplay-tiktok-toggle-video') {
      const resource = (root.techPlayTikTokResources || []).find((item) => item.id === target.dataset.resourceId);
      const video = resource?.config?.videoLinks?.find((item) => item.id === target.dataset.videoId);
      if (!resource || !video) return;
      await request(techPlayModulePath('tiktok', `/resources/${encodeURIComponent(resource.id)}/videos/${encodeURIComponent(video.id)}`), { method: 'PATCH', body: JSON.stringify({ active: video.active === false }) });
      return await refreshTechPlayTikTokModal();
    }
    if (action === 'techplay-tiktok-move-video') {
      await request(techPlayModulePath('tiktok', `/resources/${encodeURIComponent(target.dataset.resourceId)}/videos/${encodeURIComponent(target.dataset.videoId)}/reorder`), { method: 'POST', body: JSON.stringify({ direction: target.dataset.direction }) });
      return await refreshTechPlayTikTokModal();
    }
    if (action === 'techplay-tiktok-delete-video') {
      if (!confirm('Excluir este vídeo da playlist TikTok?')) return;
      await request(techPlayModulePath('tiktok', `/resources/${encodeURIComponent(target.dataset.resourceId)}/videos/${encodeURIComponent(target.dataset.videoId)}`), { method: 'DELETE' });
      toast('Vídeo excluído da playlist.');
      return await refreshTechPlayTikTokModal();
    }
    if (action === 'techplay-tiktok-video-search-clear') {
      const search = root.querySelector('[data-techplay-tiktok-video-search]');
      if (search) { search.value = ''; search.dispatchEvent(new Event('input', { bubbles: true })); }
      return;
    }
    if (action === 'techplay-module-delete' || action === 'techplay-tiktok-disconnect') {
      const label = action === 'techplay-tiktok-disconnect' ? 'Desconectar esta conta TikTok?' : 'Excluir esta playlist do TecPlay?';
      if (!confirm(label)) return;
      await request(techPlayModulePath('tiktok', `/resources/${encodeURIComponent(target.dataset.resourceId)}`), { method: 'DELETE' });
      toast(action === 'techplay-tiktok-disconnect' ? 'Conta TikTok desconectada.' : 'Playlist excluída.');
      return await refreshTechPlayTikTokModal();
    }
    if (action === 'techplay-tiktok-copy') {
      const value = target.dataset.copyValue || '';
      if (!value) return;
      await copyTextToClipboard(value);
      const feedback = target.closest('.techplay-tiktok-copy-action')?.querySelector('.techplay-tiktok-copy-feedback');
      if (feedback) { feedback.textContent = 'Copiado'; feedback.classList.add('is-visible'); window.setTimeout(() => feedback.classList.remove('is-visible'), 1000); }
      return;
    }
    if (action === 'techplay-tiktok-refresh' || action === 'techplay-tiktok-refresh-all') {
      const resourceId = root.dataset.techplayTikTokResourceId || '';
      if (action === 'techplay-tiktok-refresh-all' && root.dataset.techplayTikTokMode === 'playlist-editor' && resourceId) {
        await request(techPlayModulePath('tiktok', `/resources/${encodeURIComponent(resourceId)}/metadata/refresh`), { method: 'POST', body: JSON.stringify({}) });
      }
      await refreshTechPlayTikTokModal();
      const message = root.querySelector('.techplay-tiktok-modal-message');
      if (message) { message.textContent = 'Dados do TikTok atualizados.'; window.setTimeout(() => { if (message.isConnected) message.textContent = ''; }, 1600); }
      return;
    }
    if (action === 'techplay-tiktok-disconnect-active') {
      const account = (root.techPlayTikTokResources || []).find((resource) => techPlayTikTokResourceKind(resource) === 'accounts');
      if (!account) return;
      if (!confirm('Desconectar esta conta TikTok?')) return;
      await request(techPlayModulePath('tiktok', `/resources/${encodeURIComponent(account.id)}`), { method: 'DELETE' });
      toast('Conta TikTok desconectada.');
      return await refreshTechPlayTikTokModal();
    }
    if (action === 'techplay-tiktok-open-playlist') {
      const resources = root.techPlayTikTokResources || [];
      root.dataset.techplayTikTokMode = 'playlist-editor';
      root.dataset.techplayTikTokResourceId = target.dataset.resourceId || '';
      renderTechPlayTikTokModal(resources, 'playlist-editor', target.dataset.resourceId || '');
    }
  } catch (error) { toast(error.message, true); }
});
document.getElementById('modalRoot').addEventListener('click', async (event) => {
  const root = document.getElementById('modalRoot');
  if (event.target.matches('[data-techplay-reference-backdrop]')) { root.innerHTML = ''; return; }
  const modal = event.target.closest('[data-techplay-reference-modal]');
  if (!modal) return;
  const target = event.target.closest('[data-action]');
  const action = target?.dataset.action;
  if (!target) return;
  event.preventDefault();
  try {
    if (action === 'techplay-reference-close') { root.innerHTML = ''; return; }
    if (action === 'techplay-reference-panel') return await refreshTechPlayReferenceModal(root, target.dataset.referencePanel || 'radio-search');
    if (action === 'techplay-reference-search-clear') {
      const input = modal.querySelector('[data-techplay-reference-search]');
      if (input) { input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); }
      return;
    }
    if (action === 'techplay-reference-radio-search') {
      const results = modal.querySelector('[data-techplay-reference-radio-results]');
      if (results) results.innerHTML = '<div class="empty">Buscando estações…</div>';
      const params = new URLSearchParams();
      const name = modal.querySelector('[data-techplay-reference-radio-name]')?.value.trim();
      const countryCode = modal.querySelector('[data-techplay-reference-radio-country]')?.value;
      const genre = modal.querySelector('[data-techplay-reference-radio-genre]')?.value;
      if (name) params.set('name', name);
      if (countryCode) params.set('countryCode', countryCode);
      if (genre) params.set('genre', genre);
      try {
        const data = await request(techPlayModulePath('music', `/radios/search?${params}`));
        if (results) results.innerHTML = data.stations.length ? data.stations.map((station) => `<article class="techplay-reference-radio-result"><span class="techplay-reference-radio-logo">${icon('music')}</span><div><strong>${escapeHtml(station.name)}</strong><small>${escapeHtml([station.country, station.codec, station.bitrate ? `${station.bitrate} kbps` : '', station.tags].filter(Boolean).join(' · '))}</small></div><div class="actions"><button class="btn btn-ghost icon-btn" type="button" title="Testar rádio" aria-label="Testar rádio" data-action="techplay-radio-preview" data-stream-url="${escapeHtml(station.streamUrl)}">${icon('play')}</button><button class="btn btn-ghost icon-btn" type="button" title="Copiar link" aria-label="Copiar link" data-action="techplay-reference-copy" data-copy-value="${escapeHtml(station.streamUrl)}">${icon('copy')}</button><button class="btn btn-secondary" type="button" data-action="techplay-radio-save" data-station-name="${escapeHtml(station.name)}" data-station-id="${escapeHtml(station.id)}" data-stream-url="${escapeHtml(station.streamUrl)}">Adicionar</button></div></article>`).join('') : '<div class="empty">Nenhuma rádio encontrada com esses filtros.</div>';
      } catch (error) {
        if (results) results.innerHTML = `<div class="empty">${escapeHtml(error.message || 'Não foi possível buscar rádios agora.')}</div>`;
      }
      return;
    }
    if (action === 'techplay-radio-preview') {
      const audio = modal.querySelector('[data-techplay-radio-audio]');
      if (!audio) return;
      const stream = target.dataset.streamUrl || '';
      if (audio.dataset.activeStream === stream && !audio.paused) { audio.pause(); return; }
      audio.pause(); audio.src = stream; audio.dataset.activeStream = stream; audio.hidden = false;
      try { await audio.play(); } catch (_) { const message = modal.querySelector('[data-techplay-reference-modal-message]'); if (message) message.textContent = 'Esta estação recusou a prévia no navegador. Copie o link ou tente outra rádio.'; }
      return;
    }
    if (action === 'techplay-radio-save') {
      await request(techPlayModulePath('music', '/resources'), { method: 'POST', body: JSON.stringify({ name: target.dataset.stationName, resourceType: 'radio', url: target.dataset.streamUrl, identifier: target.dataset.stationId }) });
      toast('Rádio adicionada ao módulo Música / Rádio.');
      return await refreshTechPlayReferenceModal(root, 'radio-search');
    }
    if (action === 'techplay-module-attach') {
      const editor = document.querySelector('[data-playlist-editor]');
      if (!editor) { toast('Abra uma playlist para associar esta playlist musical.', true); return; }
      await request(techPlayModulePath('music', `/resources/${encodeURIComponent(target.dataset.resourceId)}/attach-to-playlist`), { method: 'POST', body: JSON.stringify({ playlistId: editor.dataset.playlistId }) });
      toast('Playlist musical associada.');
      await refreshPlaylistEditor();
      return;
      return;
    }
    if (action === 'techplay-reference-tool') {
      const message = modal.querySelector('[data-techplay-reference-message]');
      if (message) message.textContent = target.dataset.tool === 'download' ? 'Mídia preparada para a etapa de download.' : 'Vídeo analisado. Selecione uma legenda para continuar.';
      return;
    }
    if (action === 'techplay-reference-copy') {
      if (target.dataset.copyValue) await copyTextToClipboard(target.dataset.copyValue);
      const message = modal.querySelector('[data-techplay-reference-modal-message]');
      if (message) { message.textContent = 'Copiado'; window.setTimeout(() => { if (message.isConnected) message.textContent = ''; }, 1000); }
      return;
    }
    if (action === 'techplay-reference-preview') {
      const moduleKey = target.dataset.moduleKey;
      const resource = (root.techPlayReferenceResources || []).find((item) => item.id === target.dataset.resourceId);
      if (!resource) return;
      const preview = resource.url ? `<a class="techplay-reference-preview-link" href="${escapeHtml(resource.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(resource.url)}</a>` : '<div class="empty">Este recurso ainda não possui uma URL pública.</div>';
      openModal(`Visualizar ${techPlayModuleUi(moduleKey)?.label || 'recurso'}`, `<div class="techplay-reference-preview-card"><strong>${escapeHtml(resource.name)}</strong><span>${escapeHtml(resource.resource_type_label || techPlayModuleTypeLabel(techPlayModuleUi(moduleKey), resource.resource_type))}</span>${preview}</div>`, 'Fechar', async () => {});
      return;
    }
    if (action === 'techplay-reference-edit') {
      root.innerHTML = '';
      return await openTechPlayModuleEditor(target.dataset.moduleKey, target.dataset.resourceId);
    }
    if (action === 'techplay-reference-delete') {
      if (!confirm('Excluir este recurso do TecPlay?')) return;
      await request(techPlayModulePath(target.dataset.moduleKey, `/resources/${encodeURIComponent(target.dataset.resourceId)}`), { method: 'DELETE' });
      toast('Recurso excluído.');
      return await refreshTechPlayReferenceModal(root);
    }
  } catch (error) { toast(error.message, true); }
});
document.getElementById('modalRoot').addEventListener('submit', async (event) => {
  const liveForm = event.target.closest('[data-techplay-youtube-live-form]');
  if (liveForm) {
    event.preventDefault();
    return await submitTechPlayYoutubeLiveForm(liveForm);
  }
  const musicForm = event.target.closest('[data-techplay-music-playlist-form]');
  if (musicForm) {
    event.preventDefault();
    const submit = musicForm.querySelector('button[type="submit"]');
    const files = [...(musicForm.querySelector('[name="files"]')?.files || [])];
    const name = String(musicForm.querySelector('[name="name"]')?.value || '').trim();
    if (!files.length || !name) return;
    if (submit) submit.disabled = true;
    try {
      const formData = new FormData(); files.forEach((file) => formData.append('files', file));
      const response = await fetch(techPlayModulePath('music', '/upload'), { method: 'POST', body: formData, credentials: 'same-origin', headers: tabRequestHeaders() });
      const uploaded = await response.json().catch(() => ({}));
      if (!response.ok || uploaded.success === false) throw new Error(uploaded.message || 'Não foi possível enviar os arquivos MP3.');
      await request(techPlayModulePath('music', '/resources'), { method: 'POST', body: JSON.stringify({ name, resourceType: 'playlist', config: { assetIds: (uploaded.assets || []).map((asset) => asset.id) } }) });
      toast('Playlist MP3 criada.');
      const root = document.getElementById('modalRoot');
      await refreshTechPlayReferenceModal(root, 'playlist-create');
    } catch (error) { toast(error.message, true); if (submit) submit.disabled = false; }
    return;
  }
  const form = event.target.closest('[data-techplay-reference-create-form]');
  if (!form) return;
  event.preventDefault();
  const button = form.querySelector('button[type="submit"]');
  if (button) button.disabled = true;
  try {
    const moduleKey = form.dataset.moduleKey;
    const body = Object.fromEntries(new FormData(form).entries());
    body.resourceType = form.dataset.resourceType || '';
    await request(techPlayModulePath(moduleKey, '/resources'), { method: 'POST', body: JSON.stringify(body) });
    toast('Recurso adicionado ao TecPlay.');
    const root = document.getElementById('modalRoot');
    const modal = root.querySelector('[data-techplay-reference-modal]');
    await refreshTechPlayReferenceModal(root, modal?.dataset.referencePanel || '');
  } catch (error) { toast(error.message, true); if (button) button.disabled = false; }
});
document.getElementById('modalRoot').addEventListener('input', (event) => {
  const referenceSearch = event.target.closest('[data-techplay-reference-search]');
  if (referenceSearch) {
    const query = referenceSearch.value.trim().toLocaleLowerCase();
    referenceSearch.closest('[data-techplay-reference-modal]')?.querySelectorAll('[data-techplay-reference-resource]').forEach((card) => { card.hidden = Boolean(query) && !card.textContent.toLocaleLowerCase().includes(query); });
    return;
  }
  const videoInput = event.target.closest('[data-techplay-tiktok-video-search]');
  if (videoInput) {
    const editor = videoInput.closest('[data-techplay-tiktok-playlist-editor]');
    const cards = [...(editor?.querySelectorAll('.techplay-tiktok-video-card') || [])];
    const query = videoInput.value.trim().toLocaleLowerCase();
    const visible = cards.filter((card) => !query || card.textContent.toLocaleLowerCase().includes(query));
    cards.forEach((card) => { card.hidden = !visible.includes(card); });
    const result = editor?.querySelector('[data-techplay-tiktok-video-search-result]');
    if (result) result.textContent = `Exibindo ${visible.length} de ${cards.length} vídeos`;
    return;
  }
  const input = event.target.closest('[data-techplay-tiktok-search]');
  if (!input) return;
  const panel = input.closest('[data-tiktok-modal-panel="playlists"]');
  const cards = [...(panel?.querySelectorAll('[data-techplay-module-resource]') || [])];
  const query = input.value.trim().toLocaleLowerCase();
  const visible = cards.filter((card) => !query || card.textContent.toLocaleLowerCase().includes(query));
  cards.forEach((card) => { card.hidden = !visible.includes(card); });
  const result = panel?.querySelector('[data-techplay-tiktok-search-result]');
  if (result) result.textContent = `Exibindo ${visible.length} de ${cards.length} playlists`;
});
document.getElementById('content').addEventListener('dragstart', (event) => {
  const resource = event.target.closest('[data-techplay-module-resource][draggable="true"]');
  if (!resource) return;
  const payload = { moduleKey: resource.dataset.moduleKey, resourceId: resource.dataset.resourceId, resourceName: resource.dataset.resourceName };
  event.dataTransfer.setData('application/x-techplay-module-resource', JSON.stringify(payload));
  event.dataTransfer.setData('text/plain', JSON.stringify(payload));
  event.dataTransfer.effectAllowed = 'copy';
  resource.classList.add('is-dragging');
});
document.getElementById('content').addEventListener('dragend', (event) => { event.target.closest('[data-techplay-module-resource]')?.classList.remove('is-dragging'); });
const techPlayBaseDropHandler = handleMediaDrop;
handleMediaDrop = async function handleMediaDropWithTechPlayModule(event) {
  const payload = readDataTransferJson(event.dataTransfer, ['application/x-techplay-module-resource']);
  const zone = event.target.closest?.('[data-playlist-items]') || event.target.closest?.('[data-playlist-dropzone]');
  if (!payload || !zone) return techPlayBaseDropHandler(event);
  event.preventDefault();
  event.stopImmediatePropagation();
  try {
    const editor = document.querySelector('[data-playlist-editor]');
    if (!editor) return true;
    const targetList = event.target.closest?.('[data-playlist-items]') || editor.querySelector('[data-playlist-region]:not([hidden]) [data-playlist-items]');
    const zoneId = targetList?.dataset.zoneId || targetList?.closest('[data-playlist-region]')?.dataset.zoneId || (currentPlaylistSequenceSelection?.playlistId === editor.dataset.playlistId ? currentPlaylistSequenceSelection.zoneId : '') || 'main';
    await request(techPlayModulePath(payload.moduleKey, `/resources/${encodeURIComponent(payload.resourceId)}/attach-to-playlist`), { method: 'POST', body: JSON.stringify({ playlistId: editor.dataset.playlistId, zoneId }) });
    toast(`${payload.resourceName || 'Conteúdo'} associado à playlist.`);
    await refreshPlaylistEditor();
  } catch (error) { toast(error.message, true); }
  return true;
};

const playlistGroupingBaseDropHandler = handleMediaDrop;
handleMediaDrop = async function handleMediaDropWithPlaylistGrouping(event) {
  const payload = readDataTransferJson(event.dataTransfer, ['application/x-tecplay-playlist-grouping']);
  const zone = event.target.closest?.('[data-playlist-items]') || event.target.closest?.('[data-playlist-dropzone]');
  if (!payload || !zone) return playlistGroupingBaseDropHandler(event);
  event.preventDefault();
  event.stopImmediatePropagation();
  const editor = document.querySelector('[data-playlist-editor]');
  if (!editor) return true;
  const list = zone.matches('[data-playlist-items]') ? zone : zone.querySelector('[data-playlist-items]') || zone;
  const targetEntry = playlistDropTargetForEvent(event, list);
  const before = Boolean(targetEntry && event.clientY < targetEntry.getBoundingClientRect().top + targetEntry.offsetHeight / 2);
  try { await addPlaylistGroupingToPlaylist(payload.groupingId, editor, targetEntry, before); }
  catch (error) { toast(error.message, true); }
  return true;
};

document.getElementById('content').addEventListener('dragstart', (event) => {
  const card = event.target.closest?.('[data-playlist-grouping-card]');
  if (!card) return;
  const payload = { groupingId: card.dataset.groupingId, name: card.dataset.groupingName };
  event.dataTransfer.setData('application/x-tecplay-playlist-grouping', JSON.stringify(payload));
  event.dataTransfer.setData('text/plain', JSON.stringify(payload));
  event.dataTransfer.effectAllowed = 'copy';
  card.classList.add('is-dragging');
}, true);
// "Mesma cor do destaque" ligado: a cor própria do separador fica desativada.
document.addEventListener('change', (event) => {
  const same = event.target.closest?.('[name="footerSeparatorSameAccent"]');
  if (!same) return;
  const color = same.closest('label')?.querySelector('[name="footerSeparatorColor"]');
  if (color) color.disabled = same.checked;
}, true);
// Diagramação em duas abas: "Modelo e áreas" (modelos prontos) e "Rodapé interativo"; o palco continua sempre visível.
function syncFrameEditorTabs(root = document.getElementById('modalRoot')) {
  const modal = root?.querySelector('#activeModal');
  if (!modal || modal.classList.contains('footer-library-editor-modal')) return;
  const body = modal.querySelector('.modal-body');
  const footer = body?.querySelector(':scope > .frame-footer-editor');
  if (!body || !footer) return;
  // O palco (.frame-custom-editor) fica sempre visível; as abas trocam só os modelos prontos e o editor do rodapé.
  const layoutParts = () => [...body.querySelectorAll(':scope > .frame-editor-section:not(.frame-footer-editor)')];
  let tabs = body.querySelector(':scope > .frame-editor-tabs');
  if (!tabs) {
    tabs = document.createElement('div');
    tabs.className = 'frame-editor-tabs';
    tabs.setAttribute('role', 'tablist');
    tabs.innerHTML = `<button type="button" role="tab" data-frame-tab="layout" aria-selected="true">${escapeHtml(translateText('Modelo e áreas'))}</button><button type="button" role="tab" data-frame-tab="footer" aria-selected="false">${escapeHtml(translateText('Rodapé interativo'))} <span class="frame-editor-tab-badge" data-frame-footer-tab-badge></span></button>`;
    (body.querySelector(':scope > .frame-editor-top-row') || body.firstElementChild).after(tabs);
  }
  const active = tabs.querySelector('[aria-selected="true"]')?.dataset.frameTab || 'layout';
  layoutParts().forEach((part) => part.classList.toggle('is-frame-tab-hidden', active !== 'layout'));
  footer.classList.toggle('is-frame-tab-hidden', active !== 'footer');
  const on = footer.querySelector('[name="footerEnabled"]')?.checked === true;
  const badge = tabs.querySelector('[data-frame-footer-tab-badge]');
  const label = translateText(on ? 'Ligado' : 'Desligado');
  if (badge && badge.textContent !== label) { badge.textContent = label; badge.classList.toggle('is-on', on); }
}
document.getElementById('modalRoot')?.addEventListener('click', (event) => {
  const tab = event.target.closest('.frame-editor-tabs [data-frame-tab]');
  if (!tab) return;
  tab.parentElement.querySelectorAll('[data-frame-tab]').forEach((button) => button.setAttribute('aria-selected', String(button === tab)));
  syncFrameEditorTabs();
});
document.getElementById('modalRoot')?.addEventListener('change', (event) => { if (event.target.matches?.('[name="footerEnabled"]')) syncFrameEditorTabs(); });
new MutationObserver(() => syncFrameEditorTabs()).observe(document.getElementById('modalRoot'), { childList: true, subtree: true });
(() => {
  const timers = new WeakMap();
  const generations = new WeakMap();
  const results = new WeakMap();
  const root = document.getElementById('modalRoot');
  if (!root) return;
  const tr = (a,b,c) => localizedText(a,b,c);
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const pickerFor = element => element?.closest('[data-footer-city-picker]');
  const setStatus = (picker, message) => { const status = picker?.querySelector('[data-footer-city-status]'); if (status) status.textContent = message; };
  const closeResults = picker => {
    const list = picker?.querySelector('[data-footer-city-results]');
    if (list) { list.replaceChildren(); list.hidden = true; }
  };
  const search = async picker => {
    const input = picker?.querySelector('[data-footer-city-search]');
    const select = picker?.querySelector('[name="footerWeather"]');
    const stateSelect = picker?.querySelector('[data-footer-city-state]');
    const list = picker?.querySelector('[data-footer-city-results]');
    if (!input || !select || !list) return;
    const query = input.value.trim();
    const admin1 = stateSelect?.value || '';
    if (query.length < 2) {
      closeResults(picker);
      setStatus(picker, tr('Digite pelo menos duas letras para buscar.','Enter at least two letters to search.','Escribe al menos dos letras para buscar.'));
      return;
    }
    const current = (generations.get(picker) || 0) + 1;
    generations.set(picker, current);
    list.replaceChildren();
    list.hidden = true;
    setStatus(picker, tr('Buscando cidades…','Searching cities…','Buscando ciudades…'));
    try {
      const params = new URLSearchParams({ city: query, countryCode: 'BR' });
      if (admin1) params.set('admin1', admin1);
      const data = await request(techPlayModulePath('weather', '/geocode?' + params));
      if (generations.get(picker) !== current || !select.isConnected) return;
      let locations = (Array.isArray(data.locations) ? data.locations : [])
        .filter(location => !admin1 || normalize(location.admin1) === normalize(admin1));
      const unique = new Map();
      locations.forEach(location => {
        const key = [location.city, location.admin1, location.country].map(normalize).join('|');
        if (key && !unique.has(key)) unique.set(key, location);
      });
      locations = [...unique.values()].sort((a, b) => {
        const aName = normalize(a.city), bName = normalize(b.city), q = normalize(query);
        const rank = name => name === q ? 0 : name.startsWith(q) ? 1 : 2;
        return rank(aName) - rank(bName) || aName.localeCompare(bName, 'pt-BR');
      }).slice(0, 8);
      results.set(select, locations);
      if (locations.length) {
        const heading = document.createElement('div');
        heading.className = 'footer-city-results-heading';
        heading.textContent = tr('Cidades encontradas','Matching cities','Ciudades encontradas');
        list.append(heading);
        locations.forEach((location, index) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'footer-city-result';
          button.setAttribute('role', 'option');
          button.dataset.footerCityResult = String(index);
          const name = document.createElement('strong');
          name.textContent = location.city || '';
          const region = document.createElement('small');
          region.textContent = [location.admin1, location.country].filter(Boolean).join(' · ');
          button.append(name, region);
          list.append(button);
        });
        list.hidden = false;
        setStatus(picker, tr('Selecione a cidade correta para salvar.','Select the correct city to save it.','Selecciona la ciudad correcta para guardarla.'));
      } else {
        setStatus(picker, admin1
          ? tr('Nenhuma cidade encontrada nesse estado. Confira o nome ou escolha outro estado.','No city found in this state. Check the name or choose another state.','No se encontró la ciudad en este estado. Comprueba el nombre o elige otro estado.')
          : tr('Nenhuma cidade encontrada no Brasil. Confira a escrita ou selecione o estado.','No city found in Brazil. Check the spelling or select a state.','No se encontró la ciudad en Brasil. Comprueba la escritura o selecciona el estado.'));
      }
    } catch {
      if (generations.get(picker) === current) setStatus(picker, tr('Não foi possível buscar cidades. Tente novamente.','Could not search cities. Try again.','No se pudieron buscar ciudades. Inténtalo de nuevo.'));
    }
  };
  root.addEventListener('input', event => {
    const input = event.target.closest('[data-footer-city-search]');
    if (!input) return;
    const picker = pickerFor(input);
    clearTimeout(timers.get(picker));
    generations.set(picker, (generations.get(picker) || 0) + 1);
    closeResults(picker);
    const query = input.value.trim();
    if (query.length < 2) { setStatus(picker, ''); return; }
    timers.set(picker, setTimeout(() => search(picker), 450));
  });
  root.addEventListener('change', event => {
    const stateSelect = event.target.closest('[data-footer-city-state]');
    if (!stateSelect) return;
    const picker = pickerFor(stateSelect);
    generations.set(picker, (generations.get(picker) || 0) + 1);
    const input = picker?.querySelector('[data-footer-city-search]');
    if (input?.value.trim().length >= 2) search(picker);
    else { closeResults(picker); setStatus(picker, ''); }
  });
  root.addEventListener('click', event => {
    const submit = event.target.closest('[data-footer-city-submit]');
    if (submit) { event.preventDefault(); clearTimeout(timers.get(pickerFor(submit))); search(pickerFor(submit)); return; }
    const resultButton = event.target.closest('[data-footer-city-result]');
    if (resultButton) {
      const picker = pickerFor(resultButton);
      const select = picker?.querySelector('[name="footerWeather"]');
      const index = Number(resultButton.dataset.footerCityResult);
      const location = results.get(select)?.[index];
      if (!select || !location) return;
      const pendingOption = new Option('', `geo:${index}`);
      pendingOption.hidden = true;
      select.append(pendingOption);
      select.value = pendingOption.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    if (!event.target.closest('[data-footer-city-picker]')) root.querySelectorAll('[data-footer-city-picker]').forEach(closeResults);
  });
  root.addEventListener('keydown', event => {
    const input = event.target.closest('[data-footer-city-search]');
    if (input && event.key === 'Enter') { event.preventDefault(); clearTimeout(timers.get(pickerFor(input))); search(pickerFor(input)); }
    if (input && event.key === 'Escape') closeResults(pickerFor(input));
  });
  root.addEventListener('change', async event => {
    const select = event.target.closest('[name="footerWeather"]');
    if (!select) return;
    if (!select.value.startsWith('geo:')) { select.dataset.previousCity = select.value; return; }
    event.stopImmediatePropagation();
    const location = results.get(select)?.[Number(select.value.slice(4))];
    const picker = pickerFor(select);
    if (!location) { select.value = select.dataset.previousCity || ''; return; }
    select.disabled = true;
    setStatus(picker, tr('Salvando cidade…','Saving city…','Guardando ciudad…'));
    try {
      const name = location.label || [location.city,location.admin1,location.country].filter(Boolean).join(' · ');
      const existing = [...select.options].find(option => !option.value.startsWith('geo:') && normalize(option.textContent) === normalize(name) && option.value);
      if (existing) {
        select.value = existing.value;
        select.querySelectorAll('option[value^="geo:"]').forEach((pendingOption) => pendingOption.remove());
        select.disabled = false;
        select.dataset.previousCity = existing.value;
        closeResults(picker);
        setStatus(picker, '');
        const disclosure = picker?.querySelector('.footer-city-disclosure');
        if (disclosure) disclosure.open = false;
        const searchInput = picker?.querySelector('[data-footer-city-search]');
        if (searchInput) searchInput.value = '';
        select.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      const saved = await request(techPlayModulePath('weather','/resources'), { method: 'POST', body: JSON.stringify({ name, resourceType: 'city', identifier: location.city, config: { ...location, geocodeLabel: name, unit: 'CELSIUS' } }) });
      if (!saved.resource?.id) throw new Error('City could not be saved');
      const option = document.createElement('option');
      option.value = saved.resource.id;
      option.textContent = saved.resource.name || name;
      select.append(option);
      select.value = option.value;
      select.querySelectorAll('option[value^="geo:"]').forEach((pendingOption) => pendingOption.remove());
      select.dataset.previousCity = option.value;
      closeResults(picker);
      setStatus(picker, '');
      const disclosure = picker?.querySelector('.footer-city-disclosure');
      if (disclosure) disclosure.open = false;
      const searchInput = picker?.querySelector('[data-footer-city-search]');
      if (searchInput) searchInput.value = '';
      select.disabled = false;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    } catch {
      select.value = select.dataset.previousCity || '';
      select.querySelectorAll('option[value^="geo:"]').forEach((pendingOption) => pendingOption.remove());
      setStatus(picker, tr('Não foi possível selecionar a cidade. Tente novamente.','Could not select the city. Try again.','No se pudo seleccionar la ciudad. Inténtalo de nuevo.'));
    } finally { select.disabled = false; }
  }, true);
  root.addEventListener('focusin', event => {
    const select = event.target.closest('[name="footerWeather"]');
    if (select && !select.value.startsWith('geo:')) select.dataset.previousCity = select.value;
  });
})();

document.getElementById('modalRoot')?.addEventListener('change', event => {
  const target = event.target;
  const type = target.matches('[name="footerLogo"]') && target.value ? 'logo'
    : target.matches('[name="footerWeather"]') && target.value && !target.value.startsWith('geo:') ? 'weather'
    : target.matches('[name="currencyPair"]') && target.checked ? 'quotes' : '';
  if (!type) return;
  const modal = target.closest('#activeModal');
  if (!modal) return;
  const style = modal.querySelector('[name="footerLayoutStyle"]')?.value;
  if (style === 'canvas' && typeof window.ensureFooterCanvasLayer === 'function') {
    window.ensureFooterCanvasLayer(modal, type);
  } else if (style && style !== 'modular') {
    const widget = modal.querySelector(`[name="footerWidget"][value="${type}"]`);
    if (widget) widget.checked = true;
  }
}, true);

function footerCityPickerMarkup(weatherOptions = '', emptyLabel = localizedText('Selecione uma cidade','Select a city','Selecciona una ciudad'), helperText = localizedText('Busque uma cidade ou selecione um estado para filtrar.','Search for a city or select a state to narrow the results.','Busca una ciudad o selecciona un estado para filtrar.')) {
  const states = ['Acre', 'Alagoas', 'Amapá', 'Amazonas', 'Bahia', 'Ceará', 'Distrito Federal', 'Espírito Santo', 'Goiás', 'Maranhão', 'Mato Grosso', 'Mato Grosso do Sul', 'Minas Gerais', 'Pará', 'Paraíba', 'Paraná', 'Pernambuco', 'Piauí', 'Rio de Janeiro', 'Rio Grande do Norte', 'Rio Grande do Sul', 'Rondônia', 'Roraima', 'Santa Catarina', 'São Paulo', 'Sergipe', 'Tocantins'];
  return `<div class="footer-city-picker" data-footer-city-picker>
    <div class="footer-city-control footer-city-saved-control"><span>${localizedText('Cidade da previsão','Weather city','Ciudad del pronóstico')}</span><select name="footerWeather" hidden aria-label="${localizedText('Previsão do tempo','Weather forecast','Previsión del tiempo')}"><option value="">${escapeHtml(emptyLabel)}</option>${weatherOptions}</select><button type="button" class="footer-city-choice" data-footer-city-choice aria-haspopup="listbox" aria-expanded="false"></button><span class="footer-city-choice-menu" data-footer-city-menu role="listbox" hidden></span></div>
    <details class="footer-city-disclosure">
      <summary>${localizedText('Buscar outra cidade','Search for a city','Buscar otra ciudad')}</summary>
      <div class="footer-city-popover"><label class="footer-city-control"><span>${localizedText('Buscar cidade','Search city','Buscar ciudad')}</span><span class="footer-city-search-field">${icon('search')}<input type="search" data-footer-city-search autocomplete="off" aria-label="${localizedText('Buscar cidade','Search city','Buscar ciudad')}" placeholder="${localizedText('Digite o nome da cidade','Enter a city name','Escribe el nombre de la ciudad')}"><button type="button" data-footer-city-submit aria-label="${localizedText('Pesquisar cidades no Brasil','Search Brazilian cities','Buscar ciudades de Brasil')}">${icon('search')}</button></span></label>
      <label class="footer-city-control"><span>${localizedText('Filtrar por estado (opcional)','Filter by state (optional)','Filtrar por estado (opcional)')}</span><select data-footer-city-state aria-label="${localizedText('Filtrar cidades por estado','Filter cities by state','Filtrar ciudades por estado')}"><option value="">${localizedText('Todos os estados','All states','Todos los estados')}</option>${states.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('')}</select></label>
      <small class="footer-city-status" data-footer-city-status role="status" aria-live="polite"></small>
      <div class="footer-city-results" data-footer-city-results role="listbox" aria-label="${localizedText('Resultados de cidades','City results','Resultados de ciudades')}" hidden></div></div>
    </details>
  </div>`;
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-footer-preview-expand]');
  if (!button) return;
  const frame = button.closest('[data-frame-footer-preview]')?.querySelector('[data-footer-tv-bar]');
  if (!frame) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'footer-preview-dialog';
  const heading = document.createElement('div');
  heading.className = 'footer-preview-dialog-heading';
  const title = document.createElement('strong');
  title.textContent = translateText('Prévia ampliada');
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn btn-secondary btn-sm';
  close.textContent = translateText('Fechar');
  close.addEventListener('click', () => dialog.close());
  heading.append(title, close);
  const copy = frame.cloneNode(true);
  copy.removeAttribute('data-footer-tv-bar');
  dialog.append(heading, copy);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);
  dialog.showModal();
});

// City controls use the same upward placement as the library picker.
(() => {
  const root = document.getElementById('modalRoot');
  if (!root) return;
  const pickerOf = el => el?.closest('[data-footer-city-picker]');
  const sync = picker => {
    const select = picker.querySelector('[name="footerWeather"]');
    const button = picker.querySelector('[data-footer-city-choice]');
    if (!select || !button) return;
    button.textContent = select.selectedOptions[0]?.textContent || '';
    button.disabled = select.disabled;
  };
  const place = (menu, anchor, widthAnchor = anchor) => {
    const rect = anchor.getBoundingClientRect();
    const horizontal = widthAnchor.getBoundingClientRect();
    let top = 0;
    for (let p = anchor.parentElement; p; p = p.parentElement) {
      if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowY))
        top = Math.max(top, p.getBoundingClientRect().top);
    }
    const space = Math.max(0, rect.top - top - 8);
    menu.style.left = Math.max(8, horizontal.left) + 'px';
    menu.style.width = Math.min(horizontal.width, window.innerWidth - Math.max(8, horizontal.left) - 8) + 'px';
    menu.style.bottom = (window.innerHeight - rect.top + 6) + 'px';
    menu.style.maxHeight = Math.min(340, space) + 'px';
  };
  const close = picker => {
    const menu = picker.querySelector('[data-footer-city-menu]');
    if (menu) menu.hidden = true;
    picker.querySelector('[data-footer-city-choice]')?.setAttribute('aria-expanded', 'false');
    const details = picker.querySelector('.footer-city-disclosure');
    if (details) details.open = false;
  };
  const closeOthers = except => root.querySelectorAll('[data-footer-city-picker]').forEach(p => { if (p !== except) close(p); });
  root.addEventListener('click', event => {
    const picker = pickerOf(event.target);
    if (!picker) { closeOthers(null); return; }
    closeOthers(picker);
    const button = event.target.closest('[data-footer-city-choice]');
    const menu = picker.querySelector('[data-footer-city-menu]');
    const select = picker.querySelector('[name="footerWeather"]');
    if (button && menu && select) {
      const opening = menu.hidden;
      close(picker);
      if (!opening) return;
      menu.replaceChildren();
      for (const option of select.options) {
        if (option.hidden || option.value.startsWith('geo:')) continue;
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'footer-city-choice-option';
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(option.selected));
        item.textContent = option.textContent;
        item.addEventListener('click', () => {
          select.value = option.value;
          close(picker);
          sync(picker);
          select.dispatchEvent(new Event('change', { bubbles: true }));
          button.focus({ preventScroll: true });
        });
        menu.append(item);
      }
      place(menu, button);
      menu.hidden = false;
      button.setAttribute('aria-expanded', 'true');
    }
    if (event.target.closest('.footer-city-disclosure > summary')) {
      if (menu) menu.hidden = true;
      button?.setAttribute('aria-expanded', 'false');
      picker.querySelector('[data-footer-city-choice]')?.setAttribute('aria-expanded', 'false');
    }
  });
  root.addEventListener('toggle', event => {
    const details = event.target;
    if (!details.matches?.('.footer-city-disclosure') || !details.open) return;
    const menu = details.querySelector('.footer-city-popover');
    const anchor = details.querySelector('summary');
    if (menu && anchor) place(menu, anchor, details);
  }, true);
  root.addEventListener('change', event => {
    const picker = pickerOf(event.target);
    if (picker) sync(picker);
  });
  root.addEventListener('keydown', event => {
    const picker = pickerOf(event.target);
    if (picker && event.key === 'Escape') {
      const wasOpen = picker.querySelector('.footer-city-disclosure')?.open || !picker.querySelector('[data-footer-city-menu]')?.hidden;
      if (wasOpen) { event.stopPropagation(); close(picker); picker.querySelector('[data-footer-city-choice]')?.focus(); }
    }
  });
  const reposition = () => root.querySelectorAll('[data-footer-city-picker]').forEach(picker => {
    const menu = picker.querySelector('[data-footer-city-menu]');
    if (menu && !menu.hidden) place(menu, picker.querySelector('[data-footer-city-choice]'));
    const details = picker.querySelector('.footer-city-disclosure');
    if (details?.open) place(details.querySelector('.footer-city-popover'), details.querySelector('summary'), details);
  });
  window.addEventListener('resize', reposition);
  document.addEventListener('scroll', reposition, true);
  new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) {
      if (node.nodeType !== 1) continue;
      if (node.matches('[data-footer-city-picker]')) sync(node);
      node.querySelectorAll('[data-footer-city-picker]').forEach(sync);
    }
  }).observe(root, { childList: true, subtree: true });
  root.querySelectorAll('[data-footer-city-picker]').forEach(sync);
})();

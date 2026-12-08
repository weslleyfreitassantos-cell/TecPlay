const TAB_SESSION_STORAGE_KEY = 'tecplay-tab-id';
function readTabId() {
  try {
    let value = sessionStorage.getItem(TAB_SESSION_STORAGE_KEY);
    if (!value || !/^[A-Za-z0-9_-]{8,128}$/.test(value)) {
      value = globalThis.crypto?.randomUUID?.() || `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      sessionStorage.setItem(TAB_SESSION_STORAGE_KEY, value);
    }
    return value;
  } catch (_) { return `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`; }
}
const TAB_ID = readTabId();
function tabRequestHeaders(headers = {}) { return { ...headers, 'X-TecPlay-Tab': TAB_ID }; }
function tabUrl(url) { if (!url || !url.startsWith('/')) return url; return `${url}${url.includes('?') ? '&' : '?'}tab=${encodeURIComponent(TAB_ID)}`; }
const MEDIA_VIEW_MODE_STORAGE_KEY = 'tecplay-media-view-mode';
function readMediaViewMode() { try { const value = localStorage.getItem(MEDIA_VIEW_MODE_STORAGE_KEY); return ['large', 'small', 'list'].includes(value) ? value : 'large'; } catch (_) { return 'large'; } }
function persistMediaViewMode(mode) { try { localStorage.setItem(MEDIA_VIEW_MODE_STORAGE_KEY, mode); } catch (_) {} }
const NAV_GROUP_STORAGE_KEY = 'tecplay-nav-group-expanded';
function readNavGroupExpanded() {
  const defaults = { operations: true, reports: true, administration: true };
  try {
    const saved = JSON.parse(localStorage.getItem(NAV_GROUP_STORAGE_KEY) || '{}');
    return Object.fromEntries(Object.keys(defaults).map(key => [key, saved[key] !== false]));
  } catch (_) { return defaults; }
}
const state = { user: null, view: 'overview', organizationId: null, organizationName: '', organizationTab: 'summary', organizationReturnView: null, organizationListScrollY: 0, playlistId: null, lastPlaylistId: null, lastPlaylistOrganizationId: null, playlistSection: 'playlists', playlistLibrarySource: 'files', playlistSearch: '', playlistLibrarySearch: '', playlistLibraryTypeFilter: 'ALL', playlistLibrarySort: 'recent', playlistLibraryAssetMeta: new Map(), playlistItemSearch: '', googleDriveSearch: '', programmingExpanded: false, contentSection: 'files', contentsExpanded: false, youtubeSubnavExpanded: false, youtubeMode: 'lives', youtubePlaylistType: 'live', tiktokSubnavExpanded: false, tiktokMode: 'accounts', playlistOrganizationId: null, mediaFolderId: '', mediaSearch: '', mediaTypeFilter: 'ALL', mediaLibrarySort: 'recent', mediaViewMode: readMediaViewMode(), navGroupExpanded: readNavGroupExpanded(), reportOrganizationId: '', reportAssetId: '', reportTerminalId: '', reportExportFormat: 'pdf', reportData: null, reportFilters: { from: '', to: '' }, licenseCustomerId: '', licenseSearch: '', auditFilters: { customerId: '', actionGroup: '', action: '' }, googleDriveOpenSourceIds: [] };
let currentPlaylistFrameZones = [];
let currentPlaylistFrameResource = null;
let currentPlaylistSequenceSelection = { playlistId: '', zoneId: '' };
const organizationChildrenCache = new Map();
const VIEW_STATE_STORAGE_KEY = 'tecplay-last-view';
function restoreViewState() {
  try {
    const saved = JSON.parse(localStorage.getItem(VIEW_STATE_STORAGE_KEY) || 'null');
    if (!saved || !['overview', 'customers', 'organizations', 'terminals', 'news', 'contents', 'playlists', 'activations', 'personalization', 'reports', 'audit'].includes(saved.view)) return;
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
    if (['files', 'drive', 'news', 'weather', 'youtube', 'instagram', 'music', 'tiktok', 'flights', 'championships', 'clock', 'external'].includes(saved.contentSection)) state.contentSection = saved.contentSection;
    state.contentsExpanded = state.view === 'contents';
  } catch (_) {}
}
function persistViewState() { try { const activeModule = state.view === 'news' || document.querySelector('[data-news-playlist-source]') ? 'news' : state.contentSection === 'weather' || document.querySelector('[data-techplay-module-view][data-module-key="weather"]') ? 'weather' : ''; localStorage.setItem(VIEW_STATE_STORAGE_KEY, JSON.stringify({ view: state.view, playlistId: state.playlistId, playlistSection: activeModule === 'news' && state.playlistId ? 'news' : state.playlistSection, contentSection: state.contentSection, activeModule })); } catch (_) {} }
restoreViewState();
window.addEventListener('beforeunload', persistViewState);
new MutationObserver(() => persistViewState()).observe(document.getElementById('content'), { childList: true, subtree: true });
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
function readThemePreference() { try { return localStorage.getItem(THEME_STORAGE_KEY); } catch (_) { return null; } }
function applyTheme(theme) { const value = theme === 'light' ? 'light' : 'dark'; document.documentElement.dataset.theme = value; try { localStorage.setItem(THEME_STORAGE_KEY, value); } catch (_) {} const toggle = document.getElementById('themeToggle'); if (toggle) { const light = value === 'light'; const title = light ? 'Mudar para tema escuro' : 'Mudar para tema claro'; toggle.querySelector('.theme-toggle-symbol').textContent = light ? '☾' : '☀'; const label = toggle.querySelector('[data-theme-label]'); if (label) label.textContent = translateText(light ? 'Tema escuro' : 'Tema claro'); toggle.title = translateText(title); toggle.setAttribute('aria-label', toggle.title); toggle.setAttribute('aria-pressed', light ? 'true' : 'false'); } }
const LANGUAGE_STORAGE_KEY = 'tecplay-language';
const LANGUAGE_NAMES = { pt: 'Português', en: 'English', es: 'Español' };
const LANGUAGE_FLAGS = { pt: '🇧🇷', en: '🇺🇸', es: '🇪🇸' };
const LANGUAGE_DISPLAY_NAMES = { pt: 'Português (Brasil)', en: 'English', es: 'Español' };
const LANGUAGE_TRANSLATIONS = {
  en: {
    'Idioma': 'Language', 'Selecionar idioma': 'Select language', 'E-mail': 'Email', 'Senha': 'Password', 'Entrar': 'Sign in', 'Continuar com Google': 'Continue with Google', 'Continuar com Apple': 'Continue with Apple', 'Acesso social': 'Social sign-in', 'ou': 'or', 'Sair': 'Sign out',
    'Tema claro': 'Light theme', 'Tema escuro': 'Dark theme', 'Mudar para tema claro': 'Switch to light theme', 'Mudar para tema escuro': 'Switch to dark theme',
    'Dashboard': 'Dashboard', 'Visão Geral': 'Dashboard', 'Controle de licenças e dispositivos': 'License and device control', 'Clientes': 'Customers', 'Empresas e administradores': 'Companies and administrators', 'Configurações do usuário': 'User settings', 'Configurações do usuário salvas.': 'User settings saved.', 'CONTA': 'ACCOUNT', 'EMPRESA': 'COMPANY', 'Loja de módulos': 'Module store', 'Configurações': 'Settings',
    'Empresas vinculadas': 'Linked companies', 'Organizações do seu escopo': 'Organizations in your scope', 'Licenças': 'Licenses', 'Direitos individuais de uso': 'Individual usage rights',
    'Terminais': 'Terminals', 'Players': 'Players', 'Terminais, dispositivos e conectividade': 'Terminals, devices and connectivity', 'Playlists': 'Playlists', 'Arquivos': 'Files', 'Biblioteca': 'Library', 'Biblioteca de arquivos': 'File library', 'Pastas': 'Folders', 'Nova pasta': 'New folder', 'Adicionar à playlist': 'Add to playlist', 'Nenhum arquivo enviado ainda.': 'No files uploaded yet.', 'Todos os arquivos': 'All files', 'Selecione a playlist': 'Select a playlist',
    'Conteúdo e programação dos terminais': 'Terminal content and scheduling', 'Ativações': 'Activations', 'Solicitações temporárias': 'Temporary requests',
    'Auditoria': 'Audit', 'Histórico de ações administrativas': 'Administrative action history', 'Personalização': 'Personalization', 'Personalize a identidade visual do Studio.': 'Customize the Studio visual identity.', 'Relatórios': 'Reports', 'Exibições de conteúdo': 'Content playback', 'Reproduções': 'Plays', 'Conteúdo': 'Content', 'Primeira exibição': 'First played', 'Última exibição': 'Last played', 'Gerar relatório': 'Generate report',
    'Clientes cadastrados': 'Registered customers', 'Cliente': 'Customer', 'Status': 'Status', 'Utilizadas': 'Used', 'Disponíveis': 'Available', 'Ações': 'Actions',
    'Novo cliente': 'New customer', 'Ver': 'View', 'Editar': 'Edit', 'Aplicativo / White Label': 'App / White Label', 'Suspender': 'Suspend', 'Reativar': 'Reactivate',
    'Total de licenças': 'Total licenses', 'Na conta inteira': 'Across the account', 'Alocadas para esta empresa': 'Allocated to this company', 'Em uso': 'In use', 'Vinculadas a telas ativas': 'Assigned to active screens', 'Livres para distribuir': 'Available to distribute', 'Podem ativar novas telas': 'Can activate new screens', 'Saldo de licenças da conta': 'Account license balance', 'Distribuição em números entre as empresas da conta.': 'License counts across account companies.', 'Quantidade de licenças da empresa': 'Company license quantity', 'Uma licença permite ativar uma tela.': 'One license activates one screen.', 'Quantidade por empresa': 'Quantity by company', 'Licenças distribuídas e utilizadas.': 'Allocated and used licenses.', 'Informe quantas telas cada empresa poderá ativar.': 'Set how many screens each company can activate.', 'A quantidade será adicionada ao saldo da empresa e poderá ser usada para ativar telas.': 'The quantity will be added to the company balance and can activate screens.',
    'Nenhum dispositivo aguardando ativação': 'No device waiting for activation', 'Quando uma TV solicitar acesso, ela aparecerá aqui.': 'When a TV requests access, it will appear here.', 'Solicitações de ativação': 'Activation requests', 'Vincule as TVs que estão aguardando acesso.': 'Link TVs waiting for access.', 'Não foi possível carregar as solicitações agora.': 'Could not load requests right now.',
    'Adicionar licenças': 'Add licenses', 'Registro de licenças': 'License registry', 'Todos os clientes': 'All customers', 'Pesquisar': 'Search',
    'Licença, terminal ou cliente': 'License, terminal or customer', 'Pesquisar licença, terminal ou cliente': 'Search license, terminal or customer',
    'Controle por cliente': 'Control by customer', 'Licenças do seu cliente': 'Your customer licenses', 'Tipo': 'Type', 'Terminal': 'Terminal',
    'Validade': 'Validity', 'Proprietário': 'Owner', 'Alocada para': 'Allocated to', 'Detalhes': 'Details', 'Nenhuma licença': 'No licenses',
    'As licenças aparecerão aqui.': 'Licenses will appear here.', 'Nenhuma licença encontrada para essa busca.': 'No license found for this search.',
    'Hardware e estado atual dos dispositivos': 'Hardware and current device status', 'Dispositivos vinculados': 'Linked devices', 'Dispositivo': 'Device',
    'Conexão': 'Connection', 'Playlist': 'Playlist', 'Localização': 'Location', 'Nenhum terminal cadastrado': 'No terminals registered',
    'Ative um player pelo fluxo de ativação.': 'Activate a player through the activation flow.', 'Nenhuma playlist': 'No playlist', 'Sem localização': 'No location',
    'Selecionar playlist': 'Select playlist', 'Substituir': 'Replace', 'Desativar': 'Deactivate', 'Nenhuma playlist criada ainda.': 'No playlist created yet.',
    'Crie uma playlist para começar a programar os terminais.': 'Create a playlist to start scheduling terminals.', 'Nome': 'Name', 'Itens': 'Items',
    'Duração aproximada': 'Approximate duration', 'Terminais associados': 'Associated terminals', 'Atualizada em': 'Updated at', 'Nova playlist': 'New playlist',
    'Criar playlist': 'Create playlist', 'Duplicar': 'Duplicate', 'Excluir': 'Delete', 'Salvar playlist': 'Save playlist', 'Biblioteca': 'Library',
    'Adicionar mídia': 'Add media', 'Adicionar conteúdo à playlist': 'Add content to playlist', 'Escolher fonte de conteúdo': 'Choose content source', 'As fontes escolhidas aqui ficam associadas a esta playlist.': 'Sources selected here are linked to this playlist.', 'Voltar à biblioteca': 'Back to the library', 'Itens da playlist': 'Playlist items', 'Salvar playlist': 'Save playlist', 'Arraste imagens ou vídeos aqui': 'Drag images or videos here',
    'Módulos': 'Modules', 'Permissões': 'Permissions', 'Usuários': 'Users', 'Resumo': 'Summary', 'Terminais': 'Terminals',
    'Eventos': 'Events', 'Todas as ações': 'All actions', 'Inserções': 'Insertions', 'Alterações': 'Updates', 'Exclusões e recolhimentos': 'Deletions and reclaim',
    'Suspensões e desativações': 'Suspensions and deactivations', 'Ativações e reativações': 'Activations and reactivations', 'Usuários e acessos': 'Users and access',
    'Mídia e playlists': 'Media and playlists', 'Personalização e builds': 'Personalization and builds', 'Filtrar por cliente': 'Filter by customer',
    'Cancelar': 'Cancel', 'Aplicar': 'Apply', 'Fechar': 'Close', 'Confirmar': 'Confirm', 'Salvar': 'Save', 'Salvar configurações': 'Save settings',
    'Gerar APK': 'Generate APK', 'Restaurar identidade padrão Tec Play': 'Restore default Tec Play identity', 'Logo da marca': 'Brand logo',
    'Envie uma logo e escolha como ela será usada no aplicativo.': 'Upload a logo and choose how it will be used in the app.',
    'Identidade do aplicativo': 'App identity', 'configuração por organização': 'organization configuration', 'Nome do aplicativo': 'App name',
    'Cor principal': 'Primary color', 'Cor de fundo': 'Background color', 'Gerados automaticamente': 'Automatically generated',
    'Preview do aplicativo': 'App preview', 'Histórico de builds': 'Build history', 'Download APK': 'Download APK',
    'Ativo': 'Active', 'Disponível': 'Available', 'Suspenso': 'Suspended', 'Autorizado': 'Authorized', 'Pendente': 'Pending', 'Revogado': 'Revoked',
    'Expirado': 'Expired', 'Inativo': 'Inactive', 'Offline': 'Offline', 'Online': 'Online', 'Nunca': 'Never', 'Sem prazo': 'No expiration',
    'Carregando...': 'Loading...', 'Nenhum cliente cadastrado': 'No customers registered', 'Crie o primeiro cliente para começar.': 'Create the first customer to get started.',
    'Não foi possível carregar esta tela.': 'This screen could not be loaded.', 'Nenhum terminal com localização cadastrada.': 'No terminal with a registered location.', 'Defina a localização em Terminais para exibir o equipamento no mapa.': 'Set the location in Terminals to display the device on the map.',
    'Idioma': 'Language', 'SUPER ADMIN': 'SUPER ADMIN', 'TENANT ADMIN': 'TENANT ADMIN', 'Super administrador': 'Super administrator', 'Administrador': 'Administrator'
  },
  es: {
    'Idioma': 'Idioma', 'Selecionar idioma': 'Seleccionar idioma', 'E-mail': 'Correo electrónico', 'Senha': 'Contraseña', 'Entrar': 'Ingresar', 'Continuar com Google': 'Continuar con Google', 'Continuar com Apple': 'Continuar con Apple', 'Acesso social': 'Acceso social', 'ou': 'o', 'Sair': 'Salir',
    'Tema claro': 'Tema claro', 'Tema escuro': 'Tema oscuro', 'Mudar para tema claro': 'Cambiar a tema claro', 'Mudar para tema escuro': 'Cambiar a tema oscuro',
    'Dashboard': 'Panel', 'Visão Geral': 'Panel', 'Controle de licenças e dispositivos': 'Control de licencias y dispositivos', 'Clientes': 'Clientes', 'Empresas e administradores': 'Empresas y administradores', 'Configurações do usuário': 'Configuración del usuario', 'Configurações do usuário salvas.': 'Configuración del usuario guardada.', 'CONTA': 'CUENTA', 'EMPRESA': 'EMPRESA', 'Loja de módulos': 'Tienda de módulos', 'Configurações': 'Configuración',
    'Empresas vinculadas': 'Empresas vinculadas', 'Organizações do seu escopo': 'Organizaciones de su alcance', 'Licenças': 'Licencias', 'Direitos individuais de uso': 'Derechos individuales de uso',
    'Terminais': 'Terminales', 'Players': 'Players', 'Terminais, dispositivos e conectividade': 'Terminales, dispositivos y conectividad', 'Playlists': 'Playlists', 'Biblioteca': 'Biblioteca',
    'Conteúdo e programação dos terminais': 'Contenido y programación de terminales', 'Ativações': 'Activaciones', 'Solicitações temporárias': 'Solicitudes temporales',
    'Auditoria': 'Auditoría', 'Histórico de ações administrativas': 'Historial de acciones administrativas', 'Personalização': 'Personalización', 'Personalize a identidade visual do Studio.': 'Personaliza la identidad visual del Studio.', 'Relatórios': 'Informes', 'Exibições de conteúdo': 'Reproducciones de contenido', 'Reproduções': 'Reproducciones', 'Conteúdo': 'Contenido', 'Primeira exibição': 'Primera reproducción', 'Última exibição': 'Última reproducción', 'Gerar relatório': 'Generar informe',
    'Clientes cadastrados': 'Clientes registrados', 'Cliente': 'Cliente', 'Status': 'Estado', 'Utilizadas': 'Utilizadas', 'Disponíveis': 'Disponibles', 'Ações': 'Acciones',
    'Novo cliente': 'Nuevo cliente', 'Ver': 'Ver', 'Editar': 'Editar', 'Aplicativo / White Label': 'Aplicación / White Label', 'Suspender': 'Suspender', 'Reativar': 'Reactivar',
    'Total de licenças': 'Licencias totales', 'Na conta inteira': 'En toda la cuenta', 'Alocadas para esta empresa': 'Asignadas a esta empresa', 'Em uso': 'En uso', 'Vinculadas a telas ativas': 'Vinculadas a pantallas activas', 'Livres para distribuir': 'Disponibles para distribuir', 'Podem ativar novas telas': 'Pueden activar nuevas pantallas', 'Saldo de licenças da conta': 'Saldo de licencias de la cuenta', 'Distribuição em números entre as empresas da conta.': 'Cantidad de licencias entre las empresas de la cuenta.', 'Quantidade de licenças da empresa': 'Cantidad de licencias de la empresa', 'Uma licença permite ativar uma tela.': 'Una licencia permite activar una pantalla.', 'Quantidade por empresa': 'Cantidad por empresa', 'Licenças distribuídas e utilizadas.': 'Licencias distribuidas y utilizadas.', 'Informe quantas telas cada empresa poderá ativar.': 'Indique cuántas pantallas puede activar cada empresa.', 'A quantidade será adicionada ao saldo da empresa e poderá ser usada para ativar telas.': 'La cantidad se añadirá al saldo de la empresa y podrá usarse para activar pantallas.',
    'Nenhum dispositivo aguardando ativação': 'Ningún dispositivo espera activación', 'Quando uma TV solicitar acesso, ela aparecerá aqui.': 'Cuando un televisor solicite acceso, aparecerá aquí.', 'Solicitações de ativação': 'Solicitudes de activación', 'Vincule as TVs que estão aguardando acesso.': 'Vincule los televisores que esperan acceso.', 'Não foi possível carregar as solicitações agora.': 'No se pudieron cargar las solicitudes ahora.',
    'Adicionar licenças': 'Añadir licencias', 'Registro de licenças': 'Registro de licencias', 'Todos os clientes': 'Todos los clientes', 'Pesquisar': 'Buscar',
    'Licença, terminal ou cliente': 'Licencia, terminal o cliente', 'Pesquisar licença, terminal ou cliente': 'Buscar licencia, terminal o cliente',
    'Controle por cliente': 'Control por cliente', 'Licenças do seu cliente': 'Licencias de su cliente', 'Tipo': 'Tipo', 'Terminal': 'Terminal',
    'Validade': 'Validez', 'Proprietário': 'Propietario', 'Alocada para': 'Asignada a', 'Detalhes': 'Detalles', 'Nenhuma licença': 'Ninguna licencia',
    'As licenças aparecerão aqui.': 'Las licencias aparecerán aquí.', 'Nenhuma licença encontrada para essa busca.': 'No se encontraron licencias para esta búsqueda.',
    'Hardware e estado atual dos dispositivos': 'Hardware y estado actual de los dispositivos', 'Dispositivos vinculados': 'Dispositivos vinculados', 'Dispositivo': 'Dispositivo',
    'Conexão': 'Conexión', 'Playlist': 'Playlist', 'Localização': 'Ubicación', 'Nenhum terminal cadastrado': 'No hay terminales registrados',
    'Ative um player pelo fluxo de ativação.': 'Activa un player mediante el flujo de activación.', 'Nenhuma playlist': 'Ninguna playlist', 'Sem localização': 'Sin ubicación',
    'Selecionar playlist': 'Seleccionar playlist', 'Substituir': 'Reemplazar', 'Desativar': 'Desactivar', 'Nenhuma playlist criada ainda.': 'Aún no hay playlists creadas.',
    'Crie uma playlist para começar a programar os terminais.': 'Crea una playlist para comenzar a programar los terminales.', 'Nome': 'Nombre', 'Itens': 'Elementos',
    'Duração aproximada': 'Duración aproximada', 'Terminais associados': 'Terminales asociados', 'Atualizada em': 'Actualizada el', 'Nova playlist': 'Nueva playlist',
    'Criar playlist': 'Crear playlist', 'Duplicar': 'Duplicar', 'Excluir': 'Eliminar', 'Salvar playlist': 'Guardar playlist', 'Biblioteca': 'Biblioteca',
    'Adicionar mídia': 'Añadir contenido', 'Adicionar conteúdo à playlist': 'Añadir contenido a la playlist', 'Escolher fonte de conteúdo': 'Elegir fuente de contenido', 'As fontes escolhidas aqui ficam associadas a esta playlist.': 'Las fuentes elegidas aquí se vinculan a esta playlist.', 'Voltar à biblioteca': 'Volver a la biblioteca', 'Itens da playlist': 'Elementos de la playlist', 'Arraste imagens ou vídeos aqui': 'Arrastra imágenes o vídeos aquí',
    'Módulos': 'Módulos', 'Permissões': 'Permisos', 'Usuários': 'Usuarios', 'Resumo': 'Resumen', 'Eventos': 'Eventos', 'Todas as ações': 'Todas las acciones',
    'Inserções': 'Inserciones', 'Alterações': 'Cambios', 'Exclusões e recolhimentos': 'Eliminaciones y retiros', 'Suspensões e desativações': 'Suspensiones y desactivaciones',
    'Ativações e reativações': 'Activaciones y reactivaciones', 'Usuários e acessos': 'Usuarios y accesos', 'Mídia e playlists': 'Contenido y playlists',
    'Personalização e builds': 'Personalización y builds', 'Filtrar por cliente': 'Filtrar por cliente', 'Cancelar': 'Cancelar', 'Aplicar': 'Aplicar',
    'Fechar': 'Cerrar', 'Confirmar': 'Confirmar', 'Salvar': 'Guardar', 'Salvar configurações': 'Guardar configuración', 'Gerar APK': 'Generar APK',
    'Restaurar identidade padrão Tec Play': 'Restaurar identidad predeterminada de Tec Play', 'Logo da marca': 'Logo de la marca',
    'Identidade do aplicativo': 'Identidad de la aplicación', 'configuração por organização': 'configuración por organización', 'Nome do aplicativo': 'Nombre de la aplicación',
    'Cor principal': 'Color principal', 'Cor de fundo': 'Color de fondo', 'Gerados automaticamente': 'Generados automáticamente', 'Preview do aplicativo': 'Vista previa de la aplicación',
    'Histórico de builds': 'Historial de builds', 'Download APK': 'Descargar APK', 'Ativo': 'Activo', 'Disponível': 'Disponible', 'Suspenso': 'Suspendido',
    'Autorizado': 'Autorizado', 'Pendente': 'Pendiente', 'Revogado': 'Revocado', 'Expirado': 'Expirado', 'Inativo': 'Inactivo', 'Offline': 'Sin conexión',
    'Online': 'En línea', 'Nunca': 'Nunca', 'Sem prazo': 'Sin vencimiento', 'Carregando...': 'Cargando...', 'Nenhum cliente cadastrado': 'No hay clientes registrados',
    'Crie o primeiro cliente para começar.': 'Crea el primer cliente para comenzar.', 'Não foi possível carregar esta tela.': 'No se pudo cargar esta pantalla.',
    'Nenhum terminal com localização cadastrada.': 'No hay terminales con ubicación registrada.', 'Defina a localização em Terminais para exibir o equipamento no mapa.': 'Define la ubicación en Terminales para mostrar el equipo en el mapa.', 'SUPER ADMIN': 'SUPER ADMIN', 'TENANT ADMIN': 'ADMINISTRADOR'
  }
};
LANGUAGE_TRANSLATIONS.en['Programação'] = 'Programming';
LANGUAGE_TRANSLATIONS.es['Programação'] = 'Programación';
LANGUAGE_TRANSLATIONS.en['Perfil'] = 'Role';
LANGUAGE_TRANSLATIONS.es['Perfil'] = 'Perfil';
LANGUAGE_TRANSLATIONS.en['Administrador'] = 'Administrator';
LANGUAGE_TRANSLATIONS.es['Administrador'] = 'Administrador';
LANGUAGE_TRANSLATIONS.en['Visualizador'] = 'Viewer';
LANGUAGE_TRANSLATIONS.es['Visualizador'] = 'Visualizador';
LANGUAGE_TRANSLATIONS.en['Notícias'] = 'News';
LANGUAGE_TRANSLATIONS.es['Notícias'] = 'Noticias';
Object.assign(LANGUAGE_TRANSLATIONS.en, {
  'Entre na sua conta': 'Sign in to your account', 'Acesse o Tec Player para gerenciar suas telas e conteúdos.': 'Access Tec Player to manage your screens and content.', 'Crie sua conta': 'Create your account', 'Cadastre seu acesso e a empresa que você vai administrar.': 'Create your access and the company you will manage.', 'Seu nome': 'Your name', 'Nome da empresa': 'Company name', 'Confirmar senha': 'Confirm password', 'Criar conta': 'Create account', 'Não tem uma conta?': 'New to Tec Player?', 'Já tem uma conta?': 'Already have an account?', 'Google e Apple ainda não estão conectados. Use seu e-mail e senha.': 'Google and Apple sign-in are not connected yet. Use your email and password.', 'Informe seu nome e o nome da empresa.': 'Enter your name and company name.', 'Informe um e-mail válido.': 'Enter a valid email address.', 'A senha precisa ter ao menos 8 caracteres e no máximo 72 bytes.': 'Password must have at least 8 characters and no more than 72 bytes.', 'As senhas não coincidem.': 'Passwords do not match.', 'Este e-mail já está cadastrado.': 'This email is already registered.', 'Cadastro concluído. Bem-vindo ao Tec Player.': 'Account created. Welcome to Tec Player.'
});
Object.assign(LANGUAGE_TRANSLATIONS.es, {
  'Entre na sua conta': 'Inicia sesión en tu cuenta', 'Acesse o Tec Player para gerenciar suas telas e conteúdos.': 'Accede a Tec Player para administrar tus pantallas y contenidos.', 'Crie sua conta': 'Crea tu cuenta', 'Cadastre seu acesso e a empresa que você vai administrar.': 'Registra tu acceso y la empresa que administrarás.', 'Seu nome': 'Tu nombre', 'Nome da empresa': 'Nombre de la empresa', 'Confirmar senha': 'Confirmar contraseña', 'Criar conta': 'Crear cuenta', 'Não tem uma conta?': '¿Aún no tienes cuenta?', 'Já tem uma conta?': '¿Ya tienes una cuenta?', 'Google e Apple ainda não estão conectados. Use seu e-mail e senha.': 'Google y Apple aún no están conectados. Usa tu correo y contraseña.', 'Informe seu nome e o nome da empresa.': 'Ingresa tu nombre y el de la empresa.', 'Informe um e-mail válido.': 'Ingresa un correo electrónico válido.', 'A senha precisa ter ao menos 8 caracteres e no máximo 72 bytes.': 'La contraseña debe tener al menos 8 caracteres y un máximo de 72 bytes.', 'As senhas não coincidem.': 'Las contraseñas no coinciden.', 'Este e-mail já está cadastrado.': 'Este correo ya está registrado.', 'Cadastro concluído. Bem-vindo ao Tec Player.': 'Cuenta creada. Bienvenido a Tec Player.'
});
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
LANGUAGE_TRANSLATIONS.en['Configure os campeonatos que serão exibidos nos terminais.'] = 'Configure the championships shown on the terminals.';
LANGUAGE_TRANSLATIONS.es['Configure os campeonatos que serão exibidos nos terminais.'] = 'Configura los campeonatos que se mostrarán en los terminales.';
LANGUAGE_TRANSLATIONS.en['Configure a hora certa que será exibida nos terminais.'] = 'Configure the exact time shown on the terminals.';
LANGUAGE_TRANSLATIONS.es['Configure a hora certa que será exibida nos terminais.'] = 'Configura la hora exacta que se mostrará en los terminales.';
LANGUAGE_TRANSLATIONS.en['Configure as chegadas e partidas aéreas dos terminais.'] = 'Configure the arrivals and departures shown on the terminals.';
LANGUAGE_TRANSLATIONS.es['Configure as chegadas e partidas aéreas dos terminais.'] = 'Configura las llegadas y salidas que se mostrarán en los terminales.';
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
LANGUAGE_TRANSLATIONS.en['Hardware, prévia de conteúdo e conectividade dos dispositivos'] = 'Hardware, content preview and device connectivity';
LANGUAGE_TRANSLATIONS.es['Hardware, prévia de conteúdo e conectividade dos dispositivos'] = 'Hardware, vista previa del contenido y conectividad de los dispositivos';
LANGUAGE_TRANSLATIONS.en['Ícones grandes'] = 'Large icons';
LANGUAGE_TRANSLATIONS.en['Ícones pequenos'] = 'Small icons';
LANGUAGE_TRANSLATIONS.en['Lista'] = 'List';
LANGUAGE_TRANSLATIONS.en['Resolução'] = 'Resolution';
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
  'Clientes ativos': 'Active customers', 'Licenças contratadas': 'Purchased licenses', 'Licenças utilizadas': 'Used licenses', 'Terminais online': 'Online terminals', 'Analytics consolidado de digital signage': 'Consolidated digital signage analytics', 'Operação atual': 'Current operation', 'dados reais do ambiente': 'Live environment data', 'Licenças por cliente': 'Licenses by customer', 'Sem localização': 'No location', 'Localização inicial do mapa': 'Initial map location', 'Sua localização': 'Your location', 'Localização aproximada deste navegador': 'Approximate browser location',
  'Empresa': 'Company', 'Em uso': 'In use', 'Suspensas': 'Suspended', 'Expiradas': 'Expired', 'Dispositivos autorizados': 'Authorized devices', 'Terminais ativos': 'Active terminals', 'Abrir': 'Open', 'Copiar': 'Copy', 'Duração aproximada': 'Approximate duration', 'Terminais associados': 'Associated terminals', 'Atualizada em': 'Updated at', 'Nenhuma playlist criada ainda.': 'No playlists created yet.', 'Crie uma playlist para começar a programar os terminais.': 'Create a playlist to start scheduling terminals.', 'Arquivos disponíveis para esta organização': 'Files available for this organization', 'Arraste arquivos para esta biblioteca ou para uma pasta': 'Drag files into this library or a folder', 'Modo de visualização': 'View mode', 'Adicionar': 'Add', 'Excluir arquivo': 'Delete file', 'Ampliar imagem': 'Enlarge image', 'Pré-visualizar vídeo': 'Preview video', 'Miniatura do vídeo': 'Video thumbnail', 'IMAGE': 'IMAGE', 'VIDEO': 'VIDEO', 'Arquivo': 'File', 'Resolução': 'Resolution', 'Format': 'Format',
  'Reproduções': 'Plays', 'Conteúdos': 'Content', 'Players': 'Players', 'Exibições de conteúdo nos players': 'Content playback on players', 'Horários e quantidade de vezes que cada conteúdo foi exibido': 'Times and number of times each item was shown', 'Contagem consolidada no período': 'Consolidated count for the period', 'Nenhuma reprodução registrada no período.': 'No playback recorded for this period.', 'Horários das exibições': 'Playback times', 'Últimas passagens registradas': 'Latest recorded plays', 'O player ainda não informou nenhuma exibição.': 'The player has not reported any playback yet.', 'De': 'From', 'Até': 'To', 'Formato': 'Format', 'Código': 'Code', 'Criada em': 'Created at', 'Expira em': 'Expires at', 'Aguardando cliente': 'Awaiting customer', 'código válido por 15 minutos': 'code valid for 15 minutes', 'Solicitações recentes': 'Recent requests', 'Ativar Player': 'Activate Player', 'Ative um player pelo fluxo de ativação.': 'Activate a player through the activation flow.', 'Todas as licenças deste cliente já estão em uso.': 'All licenses for this customer are already in use.',
  'Background da tela de login': 'Login screen background', 'Escolha a composição exibida antes da autenticação.': 'Choose the composition shown before authentication.', 'Cor sólida': 'Solid color', 'Imagem + degradê': 'Image + gradient', 'Tipo de fundo': 'Background type', 'Cor do fundo do login': 'Login background color', 'Imagem de fundo': 'Background image', 'Trocar imagem': 'Change image', 'Escolher imagem': 'Choose image', 'Imagem salva; escolha outra para substituir.': 'Image saved; choose another to replace it.', 'Nenhuma imagem selecionada.': 'No image selected.', 'Imagens grandes são ajustadas automaticamente sem distorção.': 'Large images are resized automatically without distortion.', 'Cor do degradê': 'Gradient color', 'Direção': 'Direction', 'Esquerda → direita': 'Left → right', 'Direita → esquerda': 'Right → left', 'Cima → baixo': 'Top → bottom', 'Baixo → cima': 'Bottom → top', 'Diagonal ↘': 'Diagonal ↘', 'Diagonal ↙': 'Diagonal ↙', 'Vertical': 'Vertical', 'Vertical invertido': 'Inverted vertical', 'Intensidade:': 'Intensity:', 'Cor do sistema interno': 'Internal system color', 'Usada nos botões, seleções e destaques internos do Studio.': 'Used in Studio buttons, selections and highlights.', 'Sem alterações não salvas.': 'No unsaved changes.', 'Alterações não salvas': 'Unsaved changes', 'Clique no mapa para marcar o ponto real do terminal ou ajuste as coordenadas abaixo.': 'Click the map to mark the terminal location or adjust the coordinates below.', 'Clique no mapa em uma próxima etapa ou informe as coordenadas reais do terminal.': 'Click the map in a later step or enter the terminal coordinates.', 'Nome/local': 'Name/location', 'Salvar localização': 'Save location',
  'Logo da tela de login': 'Login screen logo', 'Imagem exibida na tela de acesso ao sistema.': 'Image shown on the system access screen.', 'Logo interna do sistema': 'Internal system logo', 'Imagem exibida dentro do Studio, incluindo a identidade da barra lateral.': 'Image shown inside the Studio, including the sidebar identity.', 'Processada': 'Processed', 'Transparência preservada': 'Transparency preserved', 'Original': 'Original', 'Padrão Tec Play': 'Tec Play default', 'Tela de login': 'Login screen', 'Menu lateral': 'Sidebar', 'Usando a identidade padrão do Tec Play.': 'Using the default Tec Play identity.', 'Imagem processada disponível; a original continua preservada.': 'Processed image available; the original remains preserved.', 'Imagem original preservada.': 'Original image preserved.', 'Salvar logo': 'Save logo', 'Preparando imagem...': 'Preparing image...', 'Não foi possível preparar esta imagem.': 'Could not prepare this image.', 'O Tec Play detectou um fundo uniforme. Você pode visualizar a remoção e aplicar somente se o recorte estiver correto.': 'Tec Play detected a uniform background. You can preview the removal and apply it only if the crop is correct.', 'O Tec Play detectou um fundo uniforme e pode removê-lo automaticamente.': 'Tec Play detected a uniform background and can remove it automatically.', 'Logo atual processada. Você pode trocá-la a qualquer momento.': 'Current logo processed. You can replace it at any time.', 'PNG, JPG ou WEBP · alta resolução recomendada · fundo transparente recomendado.': 'PNG, JPG or WEBP · high resolution recommended · transparent background recommended.', 'Revisão de transparência': 'Transparency review', 'Compare antes de aplicar a remoção de fundo.': 'Compare before applying background removal.', 'Fundo removido': 'Background removed', 'candidato transparente': 'transparent candidate', 'Usar fundo removido': 'Use background-removed version', 'Manter original': 'Keep original', 'Gerados automaticamente': 'Automatically generated', 'Usado no launcher e na lista de aplicativos.': 'Used in the launcher and app list.', 'Imagem exibida no launcher da Android TV · 320 × 180 px · 16:9.': 'Image shown in the Android TV launcher · 320 × 180 px · 16:9.', 'Exibida enquanto o aplicativo está iniciando.': 'Shown while the app is starting.', 'Visualização compacta dos formatos usados no Android.': 'Compact preview of the formats used on Android.', 'Gera uma nova versão release assinada com a identidade configurada acima.': 'Generates a new signed release with the identity configured above.', 'Versões do aplicativo': 'App versions', 'Cada tentativa legítima permanece registrada.': 'Every legitimate attempt remains recorded.', 'Criando versão…': 'Creating version…', 'Versão já gerada': 'Version already generated', 'Gerar versão do aplicativo': 'Generate app version', 'Esta versão já foi gerada.': 'This version has already been generated.', 'Salve as alterações antes de gerar uma nova versão.': 'Save changes before generating a new version.', 'Tentar novamente': 'Try again', 'Excluir tentativa': 'Delete attempt', 'Falha ao gerar o APK.': 'Failed to generate APK.',
  'Nome do cliente': 'Customer name', 'Nome do administrador (opcional)': 'Administrator name (optional)', 'E-mail do administrador (opcional)': 'Administrator email (optional)', 'Senha inicial': 'Initial password', 'mínimo 8 caracteres': 'minimum 8 characters', 'Nome do administrador': 'Administrator name', 'E-mail do administrador': 'Administrator email', 'Nova senha (opcional)': 'New password (optional)', 'Deixe em branco para manter a atual': 'Leave blank to keep the current one', 'A senha só é alterada se você preencher este campo.': 'The password changes only if you fill in this field.', 'Salvar alterações': 'Save changes', 'Quantidade': 'Quantity', 'Data inicial (opcional)': 'Start date (optional)', 'Validade final (opcional)': 'End date (optional)', 'Motivo': 'Reason', 'Observação': 'Note', 'Detalhes': 'Details', 'Pagamento em atraso': 'Payment overdue', 'Administrativo': 'Administrative', 'Contrato encerrado': 'Contract ended', 'Outro': 'Other', 'Nome da pasta': 'Folder name', 'Campanhas de verão': 'Summer campaigns', 'Crie uma playlist antes de adicionar arquivos.': 'Create a playlist before adding files.', 'Selecione uma empresa para criar a pasta.': 'Select a company to create the folder.', 'Selecione uma empresa para excluir o arquivo.': 'Select a company to delete the file.', 'Selecione uma empresa para enviar o arquivo.': 'Select a company to upload the file.', 'Selecione uma empresa antes de enviar arquivos.': 'Select a company before uploading files.', 'Arquivos enviados para a pasta.': 'Files uploaded to the folder.', 'Arquivos enviados para a biblioteca.': 'Files uploaded to the library.', 'Arquivo excluído.': 'File deleted.', 'Pasta criada.': 'Folder created.', 'Arquivo associado automaticamente à playlist.': 'File automatically associated with the playlist.', 'O arquivo já estava na playlist.': 'The file was already in the playlist.', 'Arquivo adicionado à playlist.': 'File added to the playlist.', 'Arquivo adicionado à playlist da empresa selecionada.': 'File added to the selected company playlist.', 'Playlist salva.': 'Playlist saved.', 'Playlist duplicada.': 'Playlist duplicated.', 'Playlist excluída.': 'Playlist deleted.', 'Modo de reprodução:': 'Playback mode:', 'Loop': 'Loop', 'Aleatório': 'Random', 'Copiar arquivo': 'Copy file', 'Excluir da playlist': 'Remove from playlist', 'Mover para cima': 'Move up', 'Mover para baixo': 'Move down', 'Duração da imagem (segundos)': 'Image duration (seconds)', 'Duração natural do vídeo': 'Natural video duration', 'Adicione imagens ou vídeos à playlist.': 'Add images or videos to the playlist.', 'Arquivos disponíveis para esta organização': 'Files available for this organization', 'Adicionar à playlist': 'Add to playlist',
  'Selecionar empresa': 'Select company', 'Empresa de destino': 'Destination company', 'Playlist de destino': 'Destination playlist', 'Nenhuma organização disponível.': 'No organization available.', 'Nenhuma mídia enviada ainda.': 'No media uploaded yet.', 'Arraste arquivos do computador para esta área.': 'Drag files from your computer to this area.', 'Arraste arquivos para esta biblioteca ou para uma pasta': 'Drag files into this library or a folder', 'Caminho de mídia inválido.': 'Invalid media path.', 'O arquivo e a pasta precisam pertencer à mesma empresa.': 'The file and folder must belong to the same company.',
  'Habilitar todos': 'Enable all', 'Desabilitar todos': 'Disable all', 'Novo usuário': 'New user', 'Criar': 'Create', 'Editar usuário': 'Edit user', 'Role': 'Role', 'Ativado': 'Enabled', 'Desativado': 'Disabled', 'Usuário criado.': 'User created.', 'Usuário atualizado.': 'User updated.', 'Alterações salvas.': 'Changes saved.', 'Alocar licenças': 'Allocate licenses', 'Recolher licenças': 'Reclaim licenses', 'Suspender selecionadas': 'Suspend selected', 'Reativar selecionadas': 'Reactivate selected', 'Definir validade': 'Set validity', 'Selecione ao menos uma licença.': 'Select at least one license.', 'A ação concluída.': 'Action completed.', 'Ação concluída.': 'Action completed.', 'Nenhuma licença disponível para alocação.': 'No license available for allocation.', 'Licenças alocadas.': 'Licenses allocated.', 'Validade atualizada.': 'Validity updated.', 'A ação impactará': 'The action will affect', 'Confirmar?': 'Confirm?', 'Terminal desativado.': 'Terminal deactivated.', 'Dispositivo substituído; licença e terminal preservados.': 'Device replaced; license and terminal preserved.', 'Player ativado com sucesso.': 'Player activated successfully.', 'Cliente criado.': 'Customer created.', 'Cliente atualizado.': 'Customer updated.', 'Cliente suspenso.': 'Customer suspended.', 'Cliente reativado.': 'Customer reactivated.', 'Licenças adicionadas.': 'Licenses added.', 'Licença suspensa.': 'License suspended.', 'Licença reativada.': 'License reactivated.', 'Configurações salvas.': 'Settings saved.', 'Padrão Tec Play restaurado.': 'Tec Play default restored.', 'Asset derivado atualizado.': 'Derived asset updated.', 'Análise de fundo concluída.': 'Background analysis completed.', 'Versão com fundo removido aplicada.': 'Background-removed version applied.', 'Asset enviado.': 'Asset uploaded.', 'Build colocado na fila.': 'Build queued.', 'Não foi possível remover o fundo automaticamente.': 'Could not remove the background automatically.', 'Não foi possível carregar esta tela.': 'This screen could not be loaded.', 'Falha ao preparar a imagem.': 'Failed to prepare the image.', 'Falha ao salvar a imagem de fundo.': 'Failed to save the background image.', 'Falha ao enviar a logo.': 'Failed to upload the logo.', 'Falha ao salvar a logo.': 'Failed to save the logo.', 'Falha ao preparar o preview.': 'Failed to prepare the preview.', 'Falha no upload': 'Upload failed', 'Crie uma playlist para começar a programar os terminais.': 'Create a playlist to start scheduling terminals.'
});
Object.assign(LANGUAGE_TRANSLATIONS.es, {
  'Clientes ativos': 'Clientes activos', 'Licenças contratadas': 'Licencias contratadas', 'Licenças utilizadas': 'Licencias utilizadas', 'Terminais online': 'Terminales en línea', 'Analytics consolidado de digital signage': 'Analítica consolidada de señalización digital', 'Operação atual': 'Operación actual', 'dados reais do ambiente': 'Datos reales del entorno', 'Licenças por cliente': 'Licencias por cliente', 'Sem localização': 'Sin ubicación', 'Localização inicial do mapa': 'Ubicación inicial del mapa', 'Sua localização': 'Tu ubicación', 'Localização aproximada deste navegador': 'Ubicación aproximada de este navegador', 'Empresa': 'Empresa', 'Em uso': 'En uso', 'Suspensas': 'Suspendidas', 'Expiradas': 'Expiradas', 'Dispositivos autorizados': 'Dispositivos autorizados', 'Terminais ativos': 'Terminales activos', 'Abrir': 'Abrir', 'Copiar': 'Copiar', 'Duração aproximada': 'Duración aproximada', 'Terminais associados': 'Terminales asociados', 'Atualizada em': 'Actualizada el', 'Nenhuma playlist criada ainda.': 'Aún no hay playlists creadas.', 'Crie uma playlist para começar a programar os terminais.': 'Crea una playlist para comenzar a programar los terminales.', 'Arquivos disponíveis para esta organização': 'Archivos disponibles para esta organización', 'Arraste arquivos para esta biblioteca ou para uma pasta': 'Arrastra archivos a esta biblioteca o a una carpeta', 'Modo de visualização': 'Modo de visualización', 'Adicionar': 'Añadir', 'Excluir arquivo': 'Eliminar archivo', 'Ampliar imagem': 'Ampliar imagen', 'Pré-visualizar vídeo': 'Previsualizar vídeo', 'Miniatura do vídeo': 'Miniatura del vídeo', 'IMAGE': 'IMAGEN', 'VIDEO': 'VÍDEO', 'Arquivo': 'Archivo', 'Reproduções': 'Reproducciones', 'Conteúdos': 'Contenidos', 'Exibições de conteúdo nos players': 'Reproducciones de contenido en los players', 'Horários e quantidade de vezes que cada conteúdo foi exibido': 'Horarios y cantidad de veces que se mostró cada contenido', 'Contagem consolidada no período': 'Conteo consolidado del período', 'Nenhuma reprodução registrada no período.': 'No hay reproducciones registradas en el período.', 'Horários das exibições': 'Horarios de las reproducciones', 'Últimas passagens registradas': 'Últimas reproducciones registradas', 'O player ainda não informou nenhuma exibição.': 'El player aún no ha informado ninguna reproducción.', 'De': 'Desde', 'Até': 'Hasta', 'Formato': 'Formato', 'Código': 'Código', 'Criada em': 'Creada el', 'Expira em': 'Expira el', 'Aguardando cliente': 'Esperando al cliente', 'código válido por 15 minutos': 'código válido durante 15 minutos', 'Solicitações recentes': 'Solicitudes recientes', 'Ativar Player': 'Activar Player', 'Todas as licenças deste cliente já estão em uso.': 'Todas las licencias de este cliente ya están en uso.', 'Background da tela de login': 'Fondo de la pantalla de inicio de sesión', 'Escolha a composição exibida antes da autenticação.': 'Elige la composición mostrada antes de la autenticación.', 'Cor sólida': 'Color sólido', 'Imagem + degradê': 'Imagen + degradado', 'Tipo de fundo': 'Tipo de fondo', 'Cor do fundo do login': 'Color de fondo del inicio de sesión', 'Imagem de fundo': 'Imagen de fondo', 'Trocar imagem': 'Cambiar imagen', 'Escolher imagem': 'Elegir imagen', 'Imagem salva; escolha outra para substituir.': 'Imagen guardada; elige otra para reemplazarla.', 'Nenhuma imagem selecionada.': 'Ninguna imagen seleccionada.', 'Imagens grandes são ajustadas automaticamente sem distorção.': 'Las imágenes grandes se ajustan automáticamente sin distorsión.', 'Cor do degradê': 'Color del degradado', 'Direção': 'Dirección', 'Esquerda → direita': 'Izquierda → derecha', 'Direita → esquerda': 'Derecha → izquierda', 'Cima → baixo': 'Arriba → abajo', 'Baixo → cima': 'Abajo → arriba', 'Intensidade:': 'Intensidad:', 'Cor do sistema interno': 'Color del sistema interno', 'Sem alterações não salvas.': 'No hay cambios sin guardar.', 'Alterações não salvas': 'Cambios sin guardar', 'Nome do cliente': 'Nombre del cliente', 'Nome do administrador (opcional)': 'Nombre del administrador (opcional)', 'E-mail do administrador (opcional)': 'Correo del administrador (opcional)', 'Senha inicial': 'Contraseña inicial', 'mínimo 8 caracteres': 'mínimo 8 caracteres', 'Nome do administrador': 'Nombre del administrador', 'E-mail do administrador': 'Correo del administrador', 'Nova senha (opcional)': 'Nueva contraseña (opcional)', 'Deixe em branco para manter a atual': 'Déjalo en blanco para mantener la actual', 'Salvar alterações': 'Guardar cambios', 'Quantidade': 'Cantidad', 'Data inicial (opcional)': 'Fecha inicial (opcional)', 'Validade final (opcional)': 'Fecha final (opcional)', 'Motivo': 'Motivo', 'Observação': 'Observación', 'Adicionar à playlist': 'Añadir a la playlist', 'Selecionar empresa': 'Seleccionar empresa', 'Empresa de destino': 'Empresa de destino', 'Playlist de destino': 'Playlist de destino', 'Nenhuma organização disponível.': 'Ninguna organización disponible.', 'Nenhuma mídia enviada ainda.': 'Aún no hay contenido subido.', 'Arraste arquivos do computador para esta área.': 'Arrastra archivos desde tu ordenador a esta área.', 'Habilitar todos': 'Habilitar todos', 'Desabilitar todos': 'Deshabilitar todos', 'Novo usuário': 'Nuevo usuario', 'Criar': 'Crear', 'Editar usuário': 'Editar usuario', 'Usuário criado.': 'Usuario creado.', 'Usuário atualizado.': 'Usuario actualizado.', 'Alterações salvas.': 'Cambios guardados.', 'Alocar licenças': 'Asignar licencias', 'Recolher licenças': 'Retirar licencias', 'Suspender selecionadas': 'Suspender seleccionadas', 'Reativar selecionadas': 'Reactivar seleccionadas', 'Definir validade': 'Definir validez', 'Selecione ao menos uma licença.': 'Selecciona al menos una licencia.', 'Ação concluída.': 'Acción completada.', 'Nenhuma licença disponível para alocação.': 'No hay licencias disponibles para asignar.', 'Licenças alocadas.': 'Licencias asignadas.', 'Validade atualizada.': 'Validez actualizada.', 'Terminal desativado.': 'Terminal desactivado.', 'Dispositivo substituído; licença e terminal preservados.': 'Dispositivo reemplazado; licencia y terminal conservados.', 'Player ativado com sucesso.': 'Player activado correctamente.', 'Cliente criado.': 'Cliente creado.', 'Cliente atualizado.': 'Cliente actualizado.', 'Cliente suspenso.': 'Cliente suspendido.', 'Cliente reativado.': 'Cliente reactivado.', 'Licenças adicionadas.': 'Licencias añadidas.', 'Licença suspensa.': 'Licencia suspendida.', 'Licença reativada.': 'Licencia reactivada.', 'Configurações salvas.': 'Configuración guardada.', 'Padrão Tec Play restaurado.': 'Predeterminado de Tec Play restaurado.', 'Asset derivado atualizado.': 'Asset derivado actualizado.', 'Análise de fundo concluída.': 'Análisis del fondo completado.', 'Versão com fundo removido aplicada.': 'Versión con fondo eliminado aplicada.', 'Asset enviado.': 'Asset enviado.', 'Build colocado na fila.': 'Build añadido a la cola.', 'Não foi possível remover o fundo automaticamente.': 'No se pudo eliminar el fondo automáticamente.', 'Falha ao preparar a imagem.': 'No se pudo preparar la imagen.', 'Falha ao salvar a imagem de fundo.': 'No se pudo guardar la imagen de fondo.', 'Falha ao enviar a logo.': 'No se pudo enviar el logo.', 'Falha ao salvar a logo.': 'No se pudo guardar el logo.', 'Falha ao preparar o preview.': 'No se pudo preparar la vista previa.', 'Crie uma playlist para começar a programar os terminais.': 'Crea una playlist para comenzar a programar los terminales.'
});
Object.assign(LANGUAGE_TRANSLATIONS.en, {
  'Contratadas': 'Purchased', 'Biblioteca central de imagens e vídeos': 'Central image and video library', 'Conteúdo informativo para os terminais': 'Informational content for the terminals', 'Informações meteorológicas para os terminais': 'Weather information for the terminals', 'Conteúdo do YouTube para os terminais': 'YouTube content for the terminals', 'Arquivos do Google Drive para os terminais': 'Google Drive files for the terminals', 'Conteúdo musical para os terminais': 'Music content for the terminals', 'Conteúdo do TikTok para os terminais': 'TikTok content for the terminals', 'Analytics e operação de digital signage': 'Digital signage analytics and operations', 'Seções de programação': 'Programming sections', 'Carregando mapa': 'Loading map', 'Mapa interativo indisponível no momento. Informe latitude e longitude manualmente.': 'Interactive map is currently unavailable. Enter latitude and longitude manually.', 'Não foi possível carregar o mapa. Informe latitude e longitude manualmente.': 'Could not load the map. Enter latitude and longitude manually.', 'Sem registros.': 'No records.', 'Nenhuma ação registrada para este filtro.': 'No actions recorded for this filter.', 'Nenhuma ativação recente': 'No recent activations', 'As solicitações de novos dispositivos aparecerão aqui.': 'Requests for new devices will appear here.', 'Nenhuma empresa vinculada.': 'No linked companies.', 'Nenhum terminal no escopo desta organização.': 'No terminals in this organization scope.', 'Nenhum build gerado.': 'No builds generated.', 'Nenhuma versão gerada.': 'No versions generated.', 'Arraste para uma pasta': 'Drag onto a folder', 'Arraste arquivos para esta biblioteca ou para uma pasta': 'Drag files into this library or a folder', 'Empresas e acesso administrativo': 'Companies and administrative access', 'Empresas e acesso': 'Companies and access', 'Nova empresa vinculada': 'New linked company', 'Criar empresa': 'Create company', 'Criar cliente': 'Create customer', 'Editar cliente': 'Edit customer', 'Licença': 'License', 'Licença criada': 'License created', 'Licença alocada': 'License allocated', 'Licença recolhida': 'License reclaimed', 'Localização atualizada': 'Location updated', 'Dispositivo ativado': 'Device activated', 'Playlist criada': 'Playlist created', 'Playlist atualizada': 'Playlist updated', 'Playlist atribuída ao terminal': 'Playlist assigned to terminal', 'Playlist removida do terminal': 'Playlist removed from terminal', 'Módulo habilitado': 'Module enabled', 'Módulo desabilitado': 'Module disabled', 'Permissão alterada': 'Permission changed', 'Personalização atualizada': 'Personalization updated', 'Personalização restaurada': 'Personalization restored', 'Asset de marca enviado': 'Brand asset uploaded', 'Fundo da logo removido': 'Logo background removed', 'Logo original restaurada': 'Original logo restored', 'Asset derivado gerado': 'Derived asset generated', 'APK colocado na fila': 'APK queued', 'APK baixado': 'APK downloaded', 'Build excluído': 'Build deleted', 'Validade atualizada em massa': 'Validity updated in bulk', 'Licenças reativadas em massa': 'Licenses reactivated in bulk', 'Licenças suspensas em massa': 'Licenses suspended in bulk', 'Relatório de reproduções': 'Playback report', 'RELATÓRIO DE REPRODUÇÕES': 'PLAYBACK REPORT', 'RESUMO POR CONTEÚDO': 'SUMMARY BY CONTENT', 'HORÁRIOS DAS EXIBIÇÕES': 'PLAYBACK TIMES', 'Período': 'Period', 'reproduções': 'plays', 'player': 'player', 'versões': 'versions', 'N arquivos': 'N files', 'N usuários': 'N users', 'N terminais': 'N terminals', 'N versões': 'N versions', 'Analisando logo…': 'Analyzing logo…', 'Carregando White Label…': 'Loading White Label…', 'Prévia padrão Tec Play': 'Tec Play default preview', 'Logo do login': 'Login logo', 'Personalizações avançadas': 'Advanced customizations', 'Use apenas se quiser substituir algum dos itens gerados automaticamente.': 'Use only if you want to replace one of the automatically generated items.', 'Cada personalização é independente. Para voltar um item ao automático, use “Usar gerado automaticamente” no card correspondente.': 'Each customization is independent. To return an item to automatic, use “Use automatically generated” on its card.', 'Identidade exibida enquanto o aplicativo está iniciando.': 'Identity shown while the app is starting.', 'Saída automática: 320 × 180 px (16:9). Se você enviar somente a logo, o Tec Play cria este banner automaticamente.': 'Automatic output: 320 × 180 px (16:9). If you upload only the logo, Tec Play creates this banner automatically.', 'Personalizado: formato quadrado, 512 × 512 px ou superior recomendado.': 'Custom: square format, 512 × 512 px or larger recommended.', 'Informe o código exibido no novo dispositivo. O terminal e a licença atuais serão mantidos; o dispositivo anterior será revogado.': 'Enter the code shown on the new device. The current terminal and license will be kept; the previous device will be revoked.', 'Os players deste cliente deixarão de ser autorizados no próximo heartbeat.': 'This customer’s players will no longer be authorized at the next heartbeat.', 'Confirmar ativação': 'Confirm activation', 'Definir localização': 'Set location', 'Não foi possível identificar a organização do terminal.': 'Could not identify the terminal organization.', 'A senha só é alterada se você preencher este campo.': 'The password changes only if you fill in this field.', 'Duração em segundos': 'Duration in seconds', 'Fundo transparente': 'Transparent background', 'Fundo removido automaticamente': 'Background removed automatically', 'Remover fundo': 'Remove background', 'Remover fundo automaticamente': 'Remove background automatically', 'Usar original': 'Use original', 'Manter original': 'Keep original', 'Trocar logo': 'Change logo', 'Enviar logo': 'Upload logo', 'Escolher imagem': 'Choose image', 'Trocar imagem': 'Change image'
});
Object.assign(LANGUAGE_TRANSLATIONS.es, {
  'Contratadas': 'Contratadas', 'Biblioteca central de imagens e vídeos': 'Biblioteca central de imágenes y vídeos', 'Conteúdo informativo para os terminais': 'Contenido informativo para los terminales', 'Informações meteorológicas para os terminais': 'Información meteorológica para los terminales', 'Conteúdo do YouTube para os terminais': 'Contenido de YouTube para los terminales', 'Arquivos do Google Drive para os terminais': 'Archivos de Google Drive para los terminales', 'Conteúdo musical para os terminais': 'Contenido musical para los terminales', 'Conteúdo do TikTok para os terminais': 'Contenido de TikTok para los terminales', 'Analytics e operação de digital signage': 'Analítica y operación de señalización digital', 'Seções de programação': 'Secciones de programación', 'Carregando mapa': 'Cargando mapa', 'Mapa interativo indisponível no momento. Informe latitude e longitude manualmente.': 'El mapa interactivo no está disponible. Introduce latitud y longitud manualmente.', 'Não foi possível carregar o mapa. Informe latitude e longitude manualmente.': 'No se pudo cargar el mapa. Introduce latitud y longitud manualmente.', 'Sem registros.': 'Sin registros.', 'Nenhuma ação registrada para este filtro.': 'No hay acciones registradas para este filtro.', 'Nenhuma ativação recente': 'No hay activaciones recientes', 'As solicitações de novos dispositivos aparecerão aqui.': 'Las solicitudes de nuevos dispositivos aparecerán aquí.', 'Nenhuma empresa vinculada.': 'No hay empresas vinculadas.', 'Nenhum terminal no escopo desta organização.': 'No hay terminales en el alcance de esta organización.', 'Nenhum build gerado.': 'No hay builds generados.', 'Nenhuma versão gerada.': 'No hay versiones generadas.', 'Arraste para uma pasta': 'Arrastra a una carpeta', 'Arraste arquivos para esta biblioteca ou para uma pasta': 'Arrastra archivos a esta biblioteca o a una carpeta', 'Empresas e acesso administrativo': 'Empresas y acceso administrativo', 'Empresas e acesso': 'Empresas y acceso', 'Nova empresa vinculada': 'Nueva empresa vinculada', 'Criar empresa': 'Crear empresa', 'Criar cliente': 'Crear cliente', 'Editar cliente': 'Editar cliente', 'Licença': 'Licencia', 'Licença criada': 'Licencia creada', 'Licença alocada': 'Licencia asignada', 'Licença recolhida': 'Licencia retirada', 'Localização atualizada': 'Ubicación actualizada', 'Dispositivo ativado': 'Dispositivo activado', 'Playlist criada': 'Playlist creada', 'Playlist atualizada': 'Playlist actualizada', 'Playlist atribuída ao terminal': 'Playlist asignada al terminal', 'Playlist removida do terminal': 'Playlist retirada del terminal', 'Módulo habilitado': 'Módulo habilitado', 'Módulo desabilitado': 'Módulo deshabilitado', 'Permissão alterada': 'Permiso cambiado', 'Personalização atualizada': 'Personalización actualizada', 'Personalização restaurada': 'Personalización restaurada', 'Asset de marca enviado': 'Asset de marca enviado', 'Fundo da logo removido': 'Fondo del logo eliminado', 'Logo original restaurada': 'Logo original restaurado', 'Asset derivado gerado': 'Asset derivado generado', 'APK colocado na fila': 'APK añadido a la cola', 'APK baixado': 'APK descargado', 'Build excluído': 'Build eliminado', 'Validade atualizada em massa': 'Validez actualizada en masa', 'Licenças reativadas em massa': 'Licencias reactivadas en masa', 'Licenças suspensas em massa': 'Licencias suspendidas en masa', 'Relatório de reproduções': 'Informe de reproducciones', 'RELATÓRIO DE REPRODUÇÕES': 'INFORME DE REPRODUCCIONES', 'RESUMO POR CONTEÚDO': 'RESUMEN POR CONTENIDO', 'HORÁRIOS DAS EXIBIÇÕES': 'HORARIOS DE LAS REPRODUCCIONES', 'Período': 'Período', 'reproduções': 'reproducciones', 'player': 'player', 'versões': 'versiones', 'N arquivos': 'N archivos', 'N usuários': 'N usuarios', 'N terminais': 'N terminales', 'N versões': 'N versiones', 'Analisando logo…': 'Analizando logo…', 'Carregando White Label…': 'Cargando White Label…', 'Prévia padrão Tec Play': 'Vista previa predeterminada de Tec Play', 'Logo do login': 'Logo de inicio de sesión', 'Personalizações avançadas': 'Personalizaciones avanzadas', 'Use apenas se quiser substituir algum dos itens gerados automaticamente.': 'Úsalo solo si quieres sustituir alguno de los elementos generados automáticamente.', 'Cada personalização é independente. Para voltar um item ao automático, use “Usar gerado automaticamente” no card correspondente.': 'Cada personalización es independiente. Para volver un elemento al modo automático, usa “Usar generado automáticamente” en su tarjeta.', 'Identidade exibida enquanto o aplicativo está iniciando.': 'Identidad mostrada mientras se inicia la aplicación.', 'Saída automática: 320 × 180 px (16:9). Se você enviar somente a logo, o Tec Play cria este banner automaticamente.': 'Salida automática: 320 × 180 px (16:9). Si subes solo el logo, Tec Play crea este banner automáticamente.', 'Personalizado: formato quadrado, 512 × 512 px ou superior recomendado.': 'Personalizado: formato cuadrado, se recomienda 512 × 512 px o superior.', 'Informe o código exibido no novo dispositivo. O terminal e a licença atuais serão mantidos; o dispositivo anterior será revogado.': 'Introduce el código mostrado en el nuevo dispositivo. El terminal y la licencia actuales se conservarán; el dispositivo anterior será revocado.', 'Os players deste cliente deixarão de ser autorizados no próximo heartbeat.': 'Los players de este cliente dejarán de estar autorizados en el próximo heartbeat.', 'Confirmar ativação': 'Confirmar activación', 'Definir localização': 'Definir ubicación', 'Não foi possível identificar a organização do terminal.': 'No se pudo identificar la organización del terminal.', 'A senha só é alterada se você preencher este campo.': 'La contraseña solo cambia si completas este campo.', 'Duração em segundos': 'Duración en segundos', 'Fundo transparente': 'Fondo transparente', 'Fundo removido automaticamente': 'Fondo eliminado automáticamente', 'Remover fundo': 'Eliminar fondo', 'Remover fundo automaticamente': 'Eliminar fondo automáticamente', 'Usar original': 'Usar original', 'Manter original': 'Mantener original', 'Trocar logo': 'Cambiar logo', 'Enviar logo': 'Subir logo', 'Escolher imagem': 'Elegir imagen', 'Trocar imagem': 'Cambiar imagen'
});
Object.assign(LANGUAGE_TRANSLATIONS.en, {
  'Todas as empresas': 'All companies', 'Imagens': 'Images', 'imagens': 'images', 'Vídeos': 'Videos', 'vídeos': 'videos', 'Mídia': 'Media', 'Organização': 'Organization', 'Filtrar licenças por cliente': 'Filter licenses by customer', 'Formato do relatório': 'Report format', 'Biblioteca de imagens e vídeos': 'Image and video library', 'Estas imagens pertencem ao Studio/web e são independentes do White Label dos APKs Android.': 'These images belong to Studio/web and are independent from the Android APK White Label.', 'Salvar background': 'Save background', 'HEX da cor de fundo': 'Background color HEX', 'HEX da cor do degradê': 'Gradient color HEX', 'HEX da cor do fundo do login': 'Login background color HEX', 'Configure as notícias que serão exibidas nos terminais.': 'Configure the news shown on the terminals.', 'A área de notícias está pronta para receber sua configuração.': 'The news area is ready for your configuration.', 'Configure a previsão do tempo que será exibida nos terminais.': 'Configure the weather forecast shown on the terminals.', 'A área de previsão do tempo está pronta para receber sua configuração.': 'The weather area is ready for your configuration.', 'Configure conteúdos do YouTube para os terminais.': 'Configure YouTube content for the terminals.', 'A área do YouTube está pronta para receber sua configuração.': 'The YouTube area is ready for your configuration.', 'Configure arquivos do Google Drive para os terminais.': 'Configure Google Drive files for the terminals.', 'A área do Google Drive está pronta para receber sua configuração.': 'The Google Drive area is ready for your configuration.', 'Configure conteúdos musicais para os terminais.': 'Configure music content for the terminals.', 'A área de música está pronta para receber sua configuração.': 'The music area is ready for your configuration.', 'Configure conteúdos do TikTok para os terminais.': 'Configure TikTok content for the terminals.', 'A área do TikTok está pronta para receber sua configuração.': 'The TikTok area is ready for your configuration.', 'Não foi possível enviar os arquivos.': 'Could not upload the files.', 'Desativar este terminal? O dispositivo será revogado e a licença poderá ser reutilizada.': 'Deactivate this terminal? The device will be revoked and the license can be reused.', 'Excluir esta playlist? Os arquivos de mídia continuarão disponíveis para outras playlists.': 'Delete this playlist? Media files will remain available for other playlists.', 'Excluir esta tentativa de build?\\n\\nEsta ação removerá apenas o registro desta tentativa com falha.': 'Delete this build attempt?\\n\\nThis will only remove the record of this failed attempt.', 'Restaurar a identidade visual padrão do Tec Play para este cliente?': 'Restore Tec Play default visual identity for this customer?', 'Suspender esta licença?': 'Suspend this license?', 'Reativar este cliente?': 'Reactivate this customer?', 'Licença expirada': 'License expired', 'Licença reativada': 'License reactivated', 'Licença suspensa': 'License suspended', 'Licenças alocadas': 'Licenses allocated', 'Usuário criado': 'User created', 'Usuário atualizado': 'User updated', 'Dispositivo substituído': 'Device replaced', 'Playlist excluída': 'Playlist deleted', 'Cliente selecionado:': 'Selected customer:', 'players': 'players', 'Arquivo': 'File', 'Vídeo': 'Video', 'A área de notícias está pronta para receber sua configuração.': 'The news area is ready for your configuration.'
});
Object.assign(LANGUAGE_TRANSLATIONS.es, {
  'Todas as empresas': 'Todas las empresas', 'Imagens': 'Imágenes', 'imagens': 'imágenes', 'Vídeos': 'Vídeos', 'vídeos': 'vídeos', 'Mídia': 'Contenido', 'Organização': 'Organización', 'Filtrar licenças por cliente': 'Filtrar licencias por cliente', 'Formato do relatório': 'Formato del informe', 'Biblioteca de imagens e vídeos': 'Biblioteca de imágenes y vídeos', 'Estas imagens pertencem ao Studio/web e são independentes do White Label dos APKs Android.': 'Estas imágenes pertenecen a Studio/web y son independientes del White Label de los APK de Android.', 'Salvar background': 'Guardar fondo', 'HEX da cor de fundo': 'HEX del color de fondo', 'HEX da cor do degradê': 'HEX del color del degradado', 'HEX da cor do fundo do login': 'HEX del color de fondo del inicio de sesión', 'Configure as notícias que serão exibidas nos terminais.': 'Configura las noticias que se mostrarán en los terminales.', 'A área de notícias está pronta para receber sua configuração.': 'El área de noticias está lista para tu configuración.', 'Configure a previsão do tempo que será exibida nos terminais.': 'Configura el pronóstico del tiempo que se mostrará en los terminales.', 'A área de previsão do tempo está pronta para receber sua configuração.': 'El área del pronóstico del tiempo está lista para tu configuración.', 'Configure conteúdos do YouTube para os terminais.': 'Configura contenido de YouTube para los terminales.', 'A área do YouTube está pronta para receber sua configuração.': 'El área de YouTube está lista para tu configuración.', 'Configure arquivos do Google Drive para os terminais.': 'Configura archivos de Google Drive para los terminales.', 'A área do Google Drive está pronta para receber sua configuração.': 'El área de Google Drive está lista para tu configuración.', 'Configure conteúdos musicais para os terminais.': 'Configura contenido musical para los terminales.', 'A área de música está pronta para receber sua configuração.': 'El área de música está lista para tu configuración.', 'Configure conteúdos do TikTok para os terminais.': 'Configura contenido de TikTok para los terminales.', 'A área do TikTok está pronta para receber sua configuração.': 'El área de TikTok está lista para tu configuración.', 'Não foi possível enviar os arquivos.': 'No se pudieron subir los archivos.', 'Desativar este terminal? O dispositivo será revogado e a licença poderá ser reutilizada.': '¿Desactivar este terminal? El dispositivo será revocado y la licencia podrá reutilizarse.', 'Excluir esta playlist? Os arquivos de mídia continuarão disponíveis para outras playlists.': '¿Eliminar esta playlist? Los archivos multimedia seguirán disponibles para otras playlists.', 'Excluir esta tentativa de build?\\n\\nEsta ação removerá apenas o registro desta tentativa com falha.': '¿Eliminar este intento de build?\\n\\nSolo se eliminará el registro de este intento fallido.', 'Restaurar a identidade visual padrão do Tec Play para este cliente?': '¿Restaurar la identidad visual predeterminada de Tec Play para este cliente?', 'Suspender esta licença?': '¿Suspender esta licencia?', 'Reativar este cliente?': '¿Reactivar este cliente?', 'Licença expirada': 'Licencia expirada', 'Licença reativada': 'Licencia reactivada', 'Licença suspensa': 'Licencia suspendida', 'Licenças alocadas': 'Licencias asignadas', 'Usuário criado': 'Usuario creado', 'Usuário atualizado': 'Usuario actualizado', 'Dispositivo substituído': 'Dispositivo reemplazado', 'Playlist excluída': 'Playlist eliminada', 'Cliente selecionado:': 'Cliente seleccionado:', 'players': 'players', 'Arquivo': 'Archivo', 'Vídeo': 'Vídeo'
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
  ['Clientes ativos', 'Active customers', 'Clientes activos'],
  ['Licenças contratadas', 'Purchased licenses', 'Licencias contratadas'],
  ['Licenças utilizadas', 'Used licenses', 'Licencias utilizadas'],
  ['Terminais online', 'Online terminals', 'Terminales en línea'],
  ['Resumo da operação de clientes, licenças e terminais.', 'Customer, license, and terminal operation summary.', 'Resumen de clientes, licencias y terminales.'],
  ['Ver terminais', 'View terminals', 'Ver terminales'],
  ['REDE', 'NETWORK', 'RED'],
  ['Mapa de terminais', 'Terminal map', 'Mapa de terminales'],
  ['Terminais com coordenadas registradas', 'Terminals with saved coordinates', 'Terminales con coordenadas registradas'],
  ['Saúde da frota', 'Fleet health', 'Estado de la flota'],
  ['terminais cadastrados', 'registered terminals', 'terminales registrados'],
  ['Online', 'Online', 'En línea'],
  ['Offline', 'Offline', 'Sin conexión'],
  ['Suspensos', 'Suspended', 'Suspendidos'],
  ['Sem localização', 'No location', 'Sin ubicación'],
  ['ATALHOS', 'SHORTCUTS', 'ACCESOS DIRECTOS'],
  ['Ações rápidas', 'Quick actions', 'Acciones rápidas'],
  ['Consultar organizações', 'View organizations', 'Consultar organizaciones'],
  ['Acompanhar uso e disponibilidade', 'Track usage and availability', 'Consultar uso y disponibilidad'],
  ['Consultar conexão dos players', 'Check player connections', 'Consultar conexión de los players'],
  ['Acompanhar conexão e localização', 'Track connection and location', 'Consultar conexión y ubicación'],
  ['Organizar o conteúdo dos players', 'Organize player content', 'Organizar el contenido de los players'],
  ['Consultar as licenças da organização', 'View organization licenses', 'Consultar las licencias de la organización'],
  ['Em terminais ativos', 'On active terminals', 'En terminales activos'],
  ['Prontas para editar e publicar', 'Ready to edit and publish', 'Listas para editar y publicar'],
  ['LICENÇAS', 'LICENSES', 'LICENCIAS'],
  ['Licenças por cliente', 'Licenses by customer', 'Licencias por cliente'],
  ['Dados atuais da operação', 'Current operation data', 'Datos actuales de la operación'],
  ['Nenhum cliente com licenças para exibir.', 'No customers with licenses to display.', 'No hay clientes con licencias para mostrar.'],
].forEach(([source, english, spanish]) => {
  LANGUAGE_TRANSLATIONS.en[source] = english;
  LANGUAGE_TRANSLATIONS.es[source] = spanish;
});

function currentLanguage() { const value = readLanguagePreference(); return Object.prototype.hasOwnProperty.call(LANGUAGE_NAMES, value) ? value : 'pt'; }
const languageTextSources = new WeakMap();
const languageAttributeSources = new WeakMap();
function translateText(value) {
  const text = String(value ?? '');
  const lang = currentLanguage();
  if (lang === 'pt') return text;
  const trimmed = text.trim();
  let countMatch = trimmed.match(/^(\d+) (?:terminal|terminais) com localização$/);
  if (countMatch) return text.replace(trimmed, `${countMatch[1]} ${lang === 'en' ? `terminal${countMatch[1] === '1' ? '' : 's'} with location` : `terminal${countMatch[1] === '1' ? '' : 'es'} con ubicación`}`);
  countMatch = trimmed.match(/^(\d+) (?:terminal sem localização|terminais sem localização)$/);
  if (countMatch) return text.replace(trimmed, `${countMatch[1]} ${lang === 'en' ? `terminal${countMatch[1] === '1' ? '' : 's'} without location` : `terminal${countMatch[1] === '1' ? '' : 'es'} sin ubicación`}`);
  countMatch = trimmed.match(/^(\d+) disponíveis$/);
  if (countMatch) return text.replace(trimmed, `${countMatch[1]} ${lang === 'en' ? 'available' : 'disponibles'}`);
  countMatch = trimmed.match(/^(\d+) cadastrados$/);
  if (countMatch) return text.replace(trimmed, `${countMatch[1]} ${lang === 'en' ? 'registered' : 'registrados'}`);
  countMatch = trimmed.match(/^(\d+) suspensos?$/);
  if (countMatch) return text.replace(trimmed, `${countMatch[1]} ${lang === 'en' ? 'suspended' : `suspendido${countMatch[1] === '1' ? '' : 's'}`}`);
  const direct = LANGUAGE_TRANSLATIONS[lang][trimmed];
  if (direct) return text.replace(trimmed, direct);
  let match = trimmed.match(/^(\d+) registros$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' records' : ' registros'));
  match = trimmed.match(/^(\d+) itens$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' items' : ' elementos'));
  match = trimmed.match(/^(\d+) arquivos$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' files' : ' archivos'));
  match = trimmed.match(/^(\d+) clientes$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' customers' : ' clientes'));
  match = trimmed.match(/^(\d+) licenças$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' licenses' : ' licencias'));
  match = trimmed.match(/^(\d+) playlists$/);
  if (match) return text.replace(trimmed, match[1] + ' playlists');
  match = trimmed.match(/^(\d+) usuários$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' users' : ' usuarios'));
  match = trimmed.match(/^(\d+) terminais$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' terminals' : ' terminales'));
  match = trimmed.match(/^(\d+) versões$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' versions' : ' versiones'));
  match = trimmed.match(/^(\d+) empresas$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' companies' : ' empresas'));
  match = trimmed.match(/^(\d+) conteúdos$/);
  if (match) return text.replace(trimmed, match[1] + (lang === 'en' ? ' content items' : ' contenidos'));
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
  match = trimmed.match(/^Cliente selecionado:\s*(.+) · escopo organizacional$/);
  if (match) return text.replace(trimmed, (lang === 'en' ? 'Selected customer: ' : 'Cliente seleccionado: ') + match[1] + (lang === 'en' ? ' · organization scope' : ' · alcance organizativo'));
  match = trimmed.match(/^Modo de reprodução:\s*(.+)$/);
  if (match) return text.replace(trimmed, (lang === 'en' ? 'Playback mode: ' : 'Modo de reproducción: ') + (match[1] === 'Aleatório' ? (lang === 'en' ? 'Random' : 'Aleatorio') : match[1]));
  match = trimmed.match(/^(\d+) arquivos? adicionados? automaticamente à playlist\.$/);
  if (match) return text.replace(trimmed, lang === 'en' ? `${match[1]} file${match[1] === '1' ? '' : 's'} automatically added to the playlist.` : `${match[1]} archivo${match[1] === '1' ? '' : 's'} añadido${match[1] === '1' ? '' : 's'} automáticamente a la playlist.`);
  match = trimmed.match(/^Operação da organização (.+)$/);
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
function translateRenderedUi(root = document) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(node => {
    if (node.parentElement?.closest('script,style,#themeToggle')) return;
    if (!languageTextSources.has(node)) languageTextSources.set(node, node.nodeValue);
    const translated = translateText(languageTextSources.get(node));
    if (translated !== node.nodeValue) node.nodeValue = translated;
  });
  root.querySelectorAll?.('[placeholder],[title],[aria-label]').forEach(node => {
    ['placeholder', 'title', 'aria-label'].forEach(attribute => {
      if (node.closest('#themeToggle')) return;
      if (node.hasAttribute(attribute)) {
        let sources = languageAttributeSources.get(node);
        if (!sources) { sources = {}; languageAttributeSources.set(node, sources); }
        if (!Object.prototype.hasOwnProperty.call(sources, attribute)) sources[attribute] = node.getAttribute(attribute);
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
  translateRenderedUi(document);
  if (state.user) { const role = state.user.role === 'SUPER_ADMIN' ? 'SUPER ADMIN' : 'ADMINISTRADOR DA EMPRESA'; document.getElementById('userRole').textContent = translateText(role); setHeader(); renderNav(); }
  applyTheme(readThemePreference() || document.documentElement.dataset.theme || 'dark');
  translateRenderedUi(document);
}
applyLanguage(readLanguagePreference() || 'pt');
bindHeaderLanguagePicker();
applyTheme(readThemePreference() || 'dark');
const languageObserver = new MutationObserver(() => window.queueMicrotask(() => translateRenderedUi(document)));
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
      display_name: String(profile.display_name || 'Tec Play'),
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
    enhancedHtml = enhancedHtml.replace(/<div class="actions"><button class="btn btn-primary" data-action="wl-save">Salvar configurações<\/button><button class="btn btn-primary" data-action="wl-build">Gerar APK<\/button>(<button class="btn btn-ghost" data-action="wl-restore">Restaurar identidade padrão Tec Play<\/button>)<\/div>/, '<div class="actions">$1</div>');
    enhancedHtml = enhancedHtml.replace(/<button[^>]*data-action="wl-restore"[^>]*>[\s\S]*?<\/button>/g, '');
    const logoStart = enhancedHtml.indexOf('<section class="panel wl-logo-card">');
    const logoEnd = enhancedHtml.indexOf('</section>', logoStart);
    if (logoStart >= 0 && logoEnd >= logoStart) {
      const logoEndOffset = logoEnd + '</section>'.length;
      const canRemoveBackground = profile.logo_transparency_status === 'REMOVABLE' && profile.logo_source !== 'TRANSPARENT';
      const logoStatus = profile.logo_source === 'TRANSPARENT' ? 'Fundo removido automaticamente' : profile.logo_transparency_status === 'NATIVE' ? 'Fundo transparente' : profile.logo_source === 'ORIGINAL' ? 'Usando original' : '';
      const logoMarkup = `<section class="panel wl-logo-card"><div class="panel-header"><div><h3>Logo da marca</h3><small>Envie uma logo e escolha como ela será usada no aplicativo.</small></div><span class="badge">${wlAssetState(profile.logo_kind || 'DEFAULT')}</span></div>${wlAssetPreview(profile, 'logo', 'logo principal')}${logoStatus ? `<span class="wl-state derived">✓ ${escapeHtml(logoStatus)}</span>` : ''}<p class="wl-asset-description">PNG, JPG ou WEBP · a logo original é sempre preservada.</p><div class="actions wl-logo-actions"><label class="btn btn-primary">${profile.logo_path ? 'Trocar logo' : 'Adicionar logo'}<input type="file" data-wl-upload="logo" accept="image/png,image/jpeg,image/webp" hidden></label>${canRemoveBackground ? '<button class="btn btn-secondary" type="button" data-action="wl-remove-background">Remover fundo</button>' : ''}${profile.logo_source === 'TRANSPARENT' ? '<button class="btn btn-ghost" type="button" data-action="wl-use-original">Usar original</button>' : ''}<button class="btn btn-secondary" type="button" data-action="wl-save-logo" ${whiteLabelLogoDirty ? '' : 'disabled'}>Salvar logo</button></div>${canRemoveBackground ? '<p class="muted-copy">O Tec Play detectou um fundo uniforme e pode removê-lo automaticamente.</p>' : ''}</section>`;
      enhancedHtml = `${enhancedHtml.slice(0, logoStart)}${logoMarkup}${enhancedHtml.slice(logoEndOffset)}`;
    }
    enhancedHtml = enhancedHtml.replace('<section class="panel"><div class="panel-header"><div><h3>Histórico de builds</h3>', '<section class="panel wl-build-history-panel"><div class="panel-header"><div><h3>Histórico de builds</h3>');
    return enhancedHtml
      .replace('<div class="view-header"><div><h2>Aplicativo / White Label</h2>', '<div class="view-header"><div class="detail-title"><button class="btn btn-ghost back-link" data-action="back-to-clients">← Voltar</button>')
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
  simulator: '<rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M9 5h6M10 18h4"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  refresh: '<path d="M20 11a8 8 0 1 0 2 5"/><path d="M20 4v7h-7"/>',
  'organization-settings': '<path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.64 5.64l1.42 1.42M16.94 16.94l1.42 1.42M18.36 5.64l-1.42 1.42M7.06 16.94l-1.42 1.42"/><circle cx="12" cy="12" r="4"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
  reportPdf: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v5h5M8 13h8M8 17h6"/>',
  edit: '<path d="m4 20 4.5-1 9.8-9.8a2.1 2.1 0 0 0-3-3L5.5 16 4 20Z"/>',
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

const icon = (name, className = 'icon') => `<svg class="${className}${['trash', 'trashSelected'].includes(name) ? ' trash-icon' : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
const escapeHtml = (value) => String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
const date = (value) => value ? new Date(value).toLocaleString(currentLanguage() === 'en' ? 'en-US' : currentLanguage() === 'es' ? 'es-ES' : 'pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const STATUS_LABELS = { ACTIVE: 'Ativo', AUTHORIZED: 'Autorizado', AVAILABLE: 'Disponível', PENDING: 'Pendente', SUSPENDED: 'Suspenso', REVOKED: 'Revogado', EXPIRED: 'Expirado', CANCELLED: 'Cancelado', INACTIVE: 'Inativo', ONLINE: 'Online', OFFLINE: 'Offline', NEVER: 'Nunca comunicou' };
const AUDIT_GROUP_LABELS = { insertions: 'Inserções', updates: 'Alterações', deletions: 'Exclusões e recolhimentos', disablements: 'Suspensões e desativações', activations: 'Ativações e reativações', licenses: 'Licenças', users: 'Usuários e acessos', content: 'Mídia e playlists', personalization: 'Personalização e builds' };
const AUDIT_ACTION_LABELS = { CUSTOMER_CREATED: 'Cliente criado', CUSTOMER_UPDATED: 'Cliente atualizado', CUSTOMER_SUSPENDED: 'Cliente suspenso', CUSTOMER_REACTIVATED: 'Cliente reativado', LICENSE_CREATED: 'Licença criada', LICENSE_ALLOCATED: 'Licença alocada', LICENSE_UNALLOCATED: 'Licença recolhida', LICENSE_SUSPENDED: 'Licença suspensa', LICENSE_REACTIVATED: 'Licença reativada', LICENSE_BULK_SUSPENDED: 'Licenças suspensas em massa', LICENSE_BULK_REACTIVATED: 'Licenças reativadas em massa', LICENSE_BULK_VALIDITY_UPDATED: 'Validade atualizada em massa', LICENSE_EXPIRED: 'Licença expirada', MEMBERSHIP_CREATED: 'Usuário criado', MEMBERSHIP_UPDATED: 'Usuário atualizado', ORGANIZATION_CREATED: 'Empresa criada', ORGANIZATION_UPDATED: 'Empresa atualizada', ORGANIZATION_SUSPENDED: 'Empresa suspensa', ORGANIZATION_REACTIVATED: 'Empresa reativada', TERMINAL_CREATED: 'Terminal criado', TERMINAL_DEACTIVATED: 'Terminal desativado', TERMINAL_REACTIVATED: 'Terminal reativado', TERMINAL_LOCATION_UPDATED: 'Localização atualizada', DEVICE_ACTIVATED: 'Dispositivo ativado', DEVICE_REACTIVATED: 'Dispositivo reativado', DEVICE_REPLACED: 'Dispositivo substituído', MEDIA_ASSET_UPLOADED: 'Arquivo enviado', MEDIA_ASSET_DELETED: 'Arquivo excluído', PLAYLIST_CREATED: 'Playlist criada', PLAYLIST_UPDATED: 'Playlist atualizada', PLAYLIST_DELETED: 'Playlist excluída', TERMINAL_PLAYLIST_ASSIGNED: 'Playlist atribuída ao terminal', TERMINAL_PLAYLIST_UNASSIGNED: 'Playlist removida do terminal', ENTITLEMENT_ENABLED: 'Módulo habilitado', ENTITLEMENT_DISABLED: 'Módulo desabilitado', PERMISSION_CHANGED: 'Permissão alterada', WHITE_LABEL_UPDATED: 'Personalização atualizada', WHITE_LABEL_ASSET_UPLOADED: 'Asset de marca enviado', WHITE_LABEL_LOGO_BACKGROUND_REMOVED: 'Fundo da logo removido', WHITE_LABEL_LOGO_ORIGINAL_RESTORED: 'Logo original restaurada', WHITE_LABEL_RESTORED_DEFAULT: 'Personalização restaurada', WHITE_LABEL_ASSET_DERIVED: 'Asset derivado gerado', ANDROID_BUILD_QUEUED: 'APK colocado na fila', ANDROID_BUILD_DELETED: 'Build excluído', ANDROID_APK_DOWNLOADED: 'APK baixado' };
function auditActionLabel(action) { return AUDIT_ACTION_LABELS[action] || action; }
function auditBadge(action) { return `<span class="badge audit-action-badge">${escapeHtml(auditActionLabel(action))}</span>`; }
function badge(value) { const status = String(value || '—'); const className = ['ACTIVE', 'AUTHORIZED', 'AVAILABLE', 'ONLINE'].includes(status) ? 'badge-active' : ['SUSPENDED', 'PENDING'].includes(status) ? 'badge-suspended' : ['REVOKED', 'EXPIRED', 'CANCELLED', 'INACTIVE', 'OFFLINE'].includes(status) ? 'badge-danger' : ''; return `<span class="badge ${className}">${escapeHtml(STATUS_LABELS[status] || status)}</span>`; }
function detailRow(label, value) { return `<div class="detail-row"><span>${escapeHtml(label)}</span><strong>${value}</strong></div>`; }

const CLIENT_ERROR_MESSAGE = 'Não foi possível concluir esta operação. Tente novamente.';
LANGUAGE_TRANSLATIONS.en[CLIENT_ERROR_MESSAGE] = 'Could not complete this operation. Please try again.';
LANGUAGE_TRANSLATIONS.es[CLIENT_ERROR_MESSAGE] = 'No se pudo completar esta operación. Inténtalo de nuevo.';
LANGUAGE_TRANSLATIONS.en['E-mail ou senha inválidos.'] = 'Invalid email or password.';
LANGUAGE_TRANSLATIONS.es['E-mail ou senha inválidos.'] = 'Correo electrónico o contraseña no válidos.';
const preloadedRequestCache = new Map();
function clearPreloadedRequestCache() { preloadedRequestCache.clear(); }
function requestCached(path) {
  const key = String(path || '');
  if (!key) return Promise.reject(new Error(CLIENT_ERROR_MESSAGE));
  const cached = preloadedRequestCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.promise;
  if (cached) preloadedRequestCache.delete(key);
  const entry = { expiresAt: Date.now() + 20_000, promise: null };
  entry.promise = request(key).catch((error) => {
    if (preloadedRequestCache.get(key) === entry) preloadedRequestCache.delete(key);
    throw error;
  });
  preloadedRequestCache.set(key, entry);
  return entry.promise;
}
async function request(path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  if (method !== 'GET') clearPreloadedRequestCache();
  const response = await fetch(path, { credentials: 'same-origin', ...options, headers: tabRequestHeaders({ 'Content-Type': 'application/json', ...(options.headers || {}) }) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.success === false) { const error = new Error(CLIENT_ERROR_MESSAGE); error.status = response.status; error.code = body.code; error.detail = body.message; throw error; }
  return body;
}
function toast(message, isError = false) {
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
  }, isError ? 6000 : 3600);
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
function activeViewDataScope() { return [state.user?.id || '', state.user?.role || '', state.user?.organizationId || '', state.organizationId || ''].join(':'); }
function beginViewTransition(message = 'Carregando...') {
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
function navItems() { const activeOrganization = state.organizationId || state.user?.organizationId || state.user?.organizationRootId; if (state.user.role === 'SUPER_ADMIN') return [['overview', 'Dashboard'], ['terminals', 'Telas'], ['playlists', 'Programação'], ['audit', 'Auditoria'], ['personalization', 'Personalização'], ...(activeOrganization ? [['domain', 'Domínios'], ['organization-settings', 'Configurações']] : [])]; const items = [['overview', 'Dashboard'], ['terminals', 'Telas'], ['playlists', 'Programação']]; if (state.user?.role === 'TENANT_ADMIN' && state.user.organizationRole === 'ADMIN' && activeOrganization) items.push(['custom-app', 'Aplicativo Personalizado'], ['domain', 'Domínio'], ['tenant-personalization', 'Personalização']); if (activeOrganization) items.push(['organization-settings', 'Configurações']); return items; }
const playlistContentSourceSections = [['files', 'Biblioteca', 'folder'], ['drive', 'Google Drive', 'drive'], ['news', 'Notícias', 'news'], ['weather', 'Previsão do tempo', 'weather'], ['youtube', 'YouTube', 'youtube'], ['instagram', 'Instagram', 'instagram'], ['music', 'Música / Rádio', 'music'], ['tiktok', 'TikTok', 'tiktok'], ['flights', 'Voos', 'flights'], ['championships', 'Campeonatos', 'trophy'], ['clock', 'Hora certa', 'clock'], ['rss', 'RSS', 'rss'], ['grouping', 'Agrupamento', 'folderTree']];
const contentNavigationSections = [...playlistContentSourceSections.filter(([section]) => section !== 'frame' && section !== 'rss'), ['external', 'Informações externas', 'rss']];
const youtubeSubnavigationSections = [['lives', 'Lives', 'video'], ['devices', 'Dispositivos Ativos', 'simulator'], ['shorts', 'Shorts', 'play'], ['playlist', 'Playlist YouTube', 'playlists'], ['download', 'Baixar mídia', 'download'], ['subtitles', 'Adicionar legendas', 'news']];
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

function contentsSourceTabsMarkup() {
  const tabs = contentNavigationSections.map(([section, label, iconName]) => {
    const active = state.contentSection === section;
    return `<button type="button" class="content-source-tab${active ? ' active' : ''}" data-view="contents" data-content-section="${escapeHtml(section)}" data-content-source-tab${active ? ' aria-current="page"' : ''}>${icon(iconName)}<span>${escapeHtml(label)}</span></button>`;
  }).join('');
  return `<nav class="content-source-tabs" data-content-source-tabs aria-label="Fontes da biblioteca de mídias">${tabs}</nav>`;
}

function programmingSourceTabsMarkup() {
  const playlistTab = `<button type="button" class="content-source-tab programming-back-tab" data-action="playlist-back" title="Voltar para playlists">${icon('arrowLeft')}<span>Voltar</span></button>`;
  const sections = playlistContentSourceSections;
  const sourceTabs = sections.map(([section, sourceLabel, iconName]) => {
    const label = section === 'files' ? 'Imagens e vídeos' : sourceLabel;
    const active = state.playlistLibrarySource === section;
    return `<button type="button" class="content-source-tab${active ? ' active' : ''}" data-playlist-editor-source="${escapeHtml(section)}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"${active ? ' aria-current="page"' : ''}>${icon(iconName)}<span>${escapeHtml(label)}</span></button>`;
  }).join('');
  return `<nav class="content-source-tabs programming-source-tabs" aria-label="Navegação e fontes de conteúdo da playlist">${playlistTab}${sourceTabs}</nav>`;
}

function revealActiveContentSourceTab(scope = document) {
  window.requestAnimationFrame(() => {
    const nav = scope.querySelector?.('.content-source-tabs');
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
function reportSubnavMarkup() { const playsActive = state.view === 'reports' && reportSection === 'plays'; const contentActive = state.view === 'reports' && reportSection === 'content'; return `<div id="reportsSubnav" class="report-subnav" aria-label="Relatórios disponíveis"><button type="button" class="nav-btn ${playsActive ? 'active' : ''}" data-report-section="plays" title="Relatório de reprodução" aria-label="Relatório de reprodução" ${playsActive ? 'aria-current="page"' : ''}>${icon('play')}<span>Reproduções</span></button><button type="button" class="nav-btn ${contentActive ? 'active' : ''}" data-report-section="content" title="Relatório de exibição de conteúdo" aria-label="Relatório de exibição de conteúdo" ${contentActive ? 'aria-current="page"' : ''}>${icon('eye')}<span>Exibição de conteúdo</span></button></div>`; }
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
    ['operations', 'Operação', new Set(['overview', 'customers', 'organizations', 'licenses', 'store', 'terminals', 'playlists', 'contents', 'install-app'])],
    ['reports', 'Relatórios', new Set(['reports'])],
    ['administration', 'Administração', new Set(['audit', 'personalization', 'tenant-personalization', 'custom-app', 'domain', 'organization-settings'])],
  ];
  const renderButton = ([id, label]) => {
    const active = state.view === id;
    const contents = id === 'contents';
    const iconName = id === 'tenant-personalization' ? 'personalization' : id === 'install-app' ? 'monitor' : id;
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
    state.navGroupExpanded[group.dataset.navGroup] = group.open;
    try { localStorage.setItem(NAV_GROUP_STORAGE_KEY, JSON.stringify(state.navGroupExpanded)); } catch (_) {}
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
  setHeader();
  renderNav();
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
    void renderMainNavRoute(intent, 'Carregando Programação…', playlistSection);
    return;
  }

  const view = button.dataset.view;
  if (!view) return;
  if (view === 'custom-app' && !canAccessTenantCustomApp()) { toast('Você não tem permissão para acessar este recurso.', true); return; }
  if ((view === 'domain' || view === 'tenant-personalization') && !canAccessTenantCustomApp()) { toast('Você não tem permissão para acessar este recurso.', true); return; }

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
    state.organizationId = state.organizationId || state.user?.organizationId || '';
    state.organizationName = state.organizationName || state.user?.organizationName || '';
    if (!state.organizationId) { toast('Selecione uma empresa para abrir as configurações.', true); return; }
  } else if (view === 'custom-app') {
    state.organizationId = state.user.organizationId;
    state.organizationName = state.user.organizationName || 'Aplicativo Personalizado';
    state.organizationTab = 'white-label';
    state.organizationReturnView = 'overview';
  } else if (view === 'domain' || view === 'tenant-personalization') {
    state.organizationId = null;
    state.organizationName = '';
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
const prefetchedNavigationButtons = new WeakSet();
function warmNavigationData(button) {
  if (!button || prefetchedNavigationButtons.has(button)) return;
  prefetchedNavigationButtons.add(button);
  const view = button.dataset.view || (button.dataset.reportSection ? 'reports' : '');
  if (!view || !state.user) return;
  const admin = state.user.role === 'SUPER_ADMIN';
  const scopedQuery = admin && state.organizationId ? `?organizationId=${encodeURIComponent(state.organizationId)}` : '';
  const warm = (path) => { void requestCached(path).catch(() => {}); };
  if (view === 'overview') {
    warm(admin ? `/api/admin/summary${scopedQuery}` : '/api/studio/summary');
    warm(admin ? `/api/admin/analytics${scopedQuery}` : '/api/studio/analytics');
    void loadDashboardMap(admin).catch(() => {});
  } else if (view === 'terminals' || view === 'activations') {
    warm(admin ? '/api/admin/terminals' : '/api/studio/terminals');
    warm(admin ? '/api/admin/activations' : '/api/studio/activations');
  } else if (view === 'playlists') {
    const orgId = admin ? (state.organizationId || state.playlistOrganizationId || '') : '';
    warm(admin ? `/api/admin/playlists${orgId ? `?organizationId=${encodeURIComponent(orgId)}` : ''}` : '/api/org/playlists');
  } else if (view === 'contents') {
    if (admin) {
      warm('/api/admin/customers');
      const orgId = state.organizationId || state.playlistOrganizationId || 'all';
      const base = orgId === 'all' ? '/api/admin' : `/api/organizations/${encodeURIComponent(orgId)}`;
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
  } else if (view === 'licenses') {
    warm(admin ? '/api/admin/licenses' : canAccessTecPlayStore() ? '/api/org/children' : '/api/studio/licenses/summary');
  }
}
document.getElementById('mainNav')?.addEventListener('pointerover', (event) => {
  const button = event.target.closest?.('.nav-btn, .nav-subnav-btn');
  if (button && !(event.relatedTarget && button.contains(event.relatedTarget))) warmNavigationData(button);
}, { passive: true });
document.getElementById('mainNav')?.addEventListener('focusin', (event) => {
  warmNavigationData(event.target.closest?.('.nav-btn, .nav-subnav-btn'));
});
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
    state.playlistLibrarySource = source;
    state.playlistSection = source;
    state.playlistLibrarySearch = '';
    if (source === 'files') state.mediaFolderId = '';
    void refreshPlaylistEditor().catch((error) => toast(error.message || 'Não foi possível carregar esta fonte.', true));
    return;
  }
  void navigateAppView(button);
});
document.addEventListener('click', (event) => {
  if (!sidebarFlyoutOpenKey || document.getElementById('appShell')?.classList.contains('sidebar-collapsed') !== true) return;
  const group = [...document.querySelectorAll('#mainNav .nav-group[data-nav-group]')].find(item => item.dataset.navGroup === sidebarFlyoutOpenKey);
  if (!group || group.contains(event.target)) return;
  setSidebarFlyoutOpenKey();
  group.open = false;
});
function setHeader() { const programmingHeaders = { playlists: ['Playlists', 'Conteúdo e programação dos terminais'], files: ['Biblioteca', 'Imagens, vídeos e conteúdos especiais da empresa'], grouping: ['Agrupamento', 'Pastas de mídia da empresa para usar nas playlists'], news: ['Notícias', 'Conteúdo informativo para os terminais'], external: ['Informações externas', 'Fontes RSS para alimentar as notícias'], weather: ['Previsão do tempo', 'Informações meteorológicas para os terminais'], youtube: ['YouTube', 'Conteúdo do YouTube para os terminais'], instagram: ['Instagram', 'Fotos, Reels e Stories para os terminais'], drive: ['Google Drive', 'Arquivos do Google Drive para os terminais'], music: ['Música / Rádio', 'Conteúdo musical para os terminais'], tiktok: ['TikTok', 'Conteúdo do TikTok para os terminais'], flights: ['Voos', 'Configure as chegadas e partidas aéreas dos terminais.'], championships: ['Campeonatos', 'Configure os campeonatos que serão exibidos nos terminais.'], clock: ['Hora certa', 'Configure a hora certa que será exibida nos terminais.'] }; const labels = { overview: ['Visão Geral', 'Analytics e operação de digital signage'], customers: ['Clientes', 'Empresas e administradores'], organizations: ['Empresas', 'Empresas e subempresas do seu escopo'], licenses: ['Licenças', 'Direitos individuais de uso'], terminals: ['Telas', 'Telas, dispositivos e conectividade'], playlists: programmingHeaders[state.playlistSection] || programmingHeaders.playlists, contents: programmingHeaders[state.contentSection] || programmingHeaders.files, news: ['Notícias', 'Conteúdo informativo para os terminais'], activations: ['Ativações', 'Solicitações temporárias'], audit: ['Auditoria', 'Histórico de ações administrativas'], personalization: ['Personalização', 'Personalize a identidade visual do Studio.'], reports: ['Relatórios', 'Exibições de conteúdo nos players'] }; const [title, subtitle] = state.organizationTab === 'white-label' && state.organizationId ? ['Aplicativo / White Label', `${state.organizationName || 'Organização'} · identidade do aplicativo`] : (labels[state.view] || labels.overview); document.getElementById('pageTitle').textContent = title; document.getElementById('pageSubtitle').textContent = subtitle; document.querySelector('.topbar')?.classList.toggle('overview-clean', state.view === 'overview'); }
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
  return `<section class="panel dashboard-map-card"><div class="panel-header dashboard-map-panel-header"><div class="dashboard-map-heading"><p class="eyebrow">REDE</p><h3>Mapa de terminais</h3><small>Terminais com coordenadas registradas</small></div><span class="dashboard-map-count">${located} ${located === 1 ? 'terminal com localização' : 'terminais com localização'}</span></div><div id="terminalMap" class="terminal-map terminal-map-dashboard" data-map-provider="MapLibre GL JS"><div class="map-loading" aria-label="Carregando mapa"></div></div><div class="dashboard-map-footer"><span>${missing} ${missing === 1 ? 'terminal sem localização' : 'terminais sem localização'}</span><button class="btn btn-ghost" type="button" data-view="terminals">Ver terminais</button></div></section>`;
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
    ['Online', online, 'online'],
    ['Offline', offline, 'offline'],
    ['Suspensos', suspended, 'suspended'],
  ].map(([label, count, tone]) => `<div class="dashboard-fleet-row"><span><i class="dashboard-fleet-dot is-${tone}"></i>${label}</span><strong>${count}</strong></div>`).join('');
  return `<section class="panel dashboard-overview-panel dashboard-fleet-panel"><div class="panel-header"><div><p class="eyebrow">REDE</p><h3>Saúde da frota</h3></div></div><div class="dashboard-fleet-total"><strong>${total}</strong><span>terminais cadastrados</span></div><div class="dashboard-fleet-bar" role="img" aria-label="${online} online, ${offline} offline e ${suspended} suspensos"><span class="is-online" style="width:${width(online)}"></span><span class="is-offline" style="width:${width(offline)}"></span><span class="is-suspended" style="width:${width(suspended)}"></span></div><div class="dashboard-fleet-rows">${rows}</div><div class="dashboard-fleet-location"><span>Sem localização</span><strong>${missing}</strong></div></section>`;
}

function dashboardSetupChecklist({ admin, playlists, totalTerminals, onlineTerminals }) {
  if (admin) return '';
  const steps = [
    { label: 'Crie sua primeira playlist', done: playlists > 0, view: 'playlists', action: 'Criar playlist' },
    { label: 'Adicione uma tela', done: totalTerminals > 0, view: 'terminals', action: 'Adicionar tela' },
    { label: 'Conecte a tela ao TecPlay', done: onlineTerminals > 0, view: 'terminals', action: 'Ver telas' },
  ];
  const completed = steps.filter((step) => step.done).length;
  if (completed === steps.length) return '';
  return `<section class="panel dashboard-setup-panel" aria-labelledby="dashboard-setup-title"><div class="dashboard-setup-heading"><div><p class="eyebrow">PRIMEIROS PASSOS</p><h3 id="dashboard-setup-title">Prepare sua operação</h3><small>Conclua estas etapas para começar a exibir conteúdo.</small></div><span class="dashboard-setup-progress">${completed}/${steps.length}</span></div><ol class="dashboard-setup-steps">${steps.map((step, index) => `<li class="dashboard-setup-step ${step.done ? 'is-complete' : ''}"><span class="dashboard-setup-number" aria-hidden="true">${step.done ? icon('check') : index + 1}</span><span class="dashboard-setup-label">${step.label}</span><button type="button" class="btn btn-ghost" data-view="${step.view}">${step.action}</button></li>`).join('')}</ol></section>`;
}

function dashboardQuickActions(admin) {
  const actions = admin
    ? [['customers', 'customers', 'Clientes', 'Consultar organizações'], ['licenses', 'licenses', 'Licenças', 'Acompanhar uso e disponibilidade'], ['terminals', 'terminals', 'Terminais', 'Consultar conexão dos players']]
    : [['terminals', 'terminals', 'Terminais', 'Acompanhar conexão e localização'], ['playlists', 'playlists', 'Playlists', 'Organizar o conteúdo dos players'], ['licenses', 'licenses', 'Licenças', 'Consultar as licenças da organização']];
  const rows = actions.map(([view, symbol, title, description]) => `<button class="dashboard-quick-action" type="button" data-view="${view}"><span class="dashboard-quick-action-icon">${icon(symbol)}</span><span><strong>${title}</strong><small>${description}</small></span></button>`).join('');
  return `<section class="panel dashboard-overview-panel dashboard-quick-panel"><div class="panel-header"><div><p class="eyebrow">ATALHOS</p><h3>Ações rápidas</h3></div></div><div class="dashboard-quick-actions">${rows}</div></section>`;
}
function dashboardStoragePanel(summary) {
  const used = Math.max(0, Number(summary?.storage_used_bytes || 0));
  const limit = Math.max(1, Number(summary?.storage_limit_bytes || 500 * 1024 * 1024));
  const percent = Math.min(100, used / limit * 100);
  const formatBytes = (bytes) => bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB` : `${Math.round(bytes / 1024)} KB`;
  return `<section class="panel dashboard-overview-panel dashboard-storage-panel"><div class="dashboard-storage-heading"><span class="dashboard-storage-icon">${icon('database')}</span><strong>Armazenamento</strong><span class="dashboard-storage-info" title="Espaço usado pela mídia da organização">i</span><b>${Math.round(percent)}%</b></div><div class="dashboard-storage-total"><strong>${formatBytes(used)}</strong><span>de ${formatBytes(limit)}</span></div><div class="dashboard-storage-track" role="progressbar" aria-valuenow="${Math.round(percent)}" aria-valuemin="0" aria-valuemax="100"><span style="width:${percent}%"></span></div><div class="dashboard-storage-thresholds"><span>70%</span><span>90%</span></div><div class="dashboard-storage-empty">${used ? `Você está usando ${formatBytes(used)} do armazenamento disponível.` : `${icon('check')}<span>Nenhum conteúdo parado ocupando espaço.</span>`}</div></section>`;
}

let studioBrandingData = null;
let studioBackgroundDirty = false;
let studioBackgroundPendingFile = null;
let studioBackgroundPendingPreviewUrl = '';
const loginCustomizationState = {
  mode: 'SOLID',
  systemColor: '#2BD576',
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
function applyFavicon() {
  const link = document.getElementById('siteFavicon');
  if (!link) return;
  link.href = '/techplay-favicon.png?v=20261121-favicon-large';
  link.type = 'image/png';
  link.sizes = '512x512';
}
async function loadPublicBranding() {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch('/api/public/branding', { credentials: 'same-origin', cache: 'no-store', headers: tabRequestHeaders(), signal: controller.signal });
    const body = await response.json();
    studioBrandingData = body.branding || {};
    applyFavicon(studioBrandingData);
    const studioPrimary = studioBrandingData.studio_primary_color || '#2BD576';
    loginCustomizationState.systemColor = studioPrimary;
    document.documentElement.style.setProperty('--studio-primary', studioPrimary);
    const sources = { login: studioBrandingData.login_logo_url, studio: studioBrandingData.studio_logo_url };
    Object.entries(sources).forEach(([kind, source]) => {
      const image = document.querySelector(`[data-studio-logo="${kind}"]`);
      const fallback = document.querySelector(`[data-studio-brand-fallback="${kind}"]`);
      if (!image || !fallback) return;
      image.onerror = () => { image.hidden = true; fallback.hidden = false; };
      if (source) { image.src = source; image.hidden = false; fallback.hidden = true; }
      else { image.removeAttribute('src'); image.hidden = true; fallback.hidden = false; }
    });
    const loginScreen = document.getElementById('loginScreen');
    if (loginScreen) {
      const background = studioBrandingData.login_background || {};
      loginScreen.dataset.studioBackgroundMode = background.mode || 'SOLID';
      loginScreen.style.cssText = studioBackgroundStyle(background);
    }
  } catch (_) {
    applyFavicon();
    document.documentElement.style.setProperty('--studio-primary', '#2BD576');
    /* fallback Tec Play remains visible */
  } finally {
    window.clearTimeout(timeout);
  }
  return studioBrandingData || {};
}
function studioBrandingStatus(item) { if (item[`${item.kind}_logo_active_variant`] === 'TRANSPARENT') return 'Processada'; if (item[`${item.kind}_logo_transparency_status`] === 'NATIVE') return 'Transparência preservada'; if (item[`${item.kind}_logo_active_variant`] === 'ORIGINAL') return 'Original'; return 'Padrão Tec Play'; }
function brandingPreviewUrl(url) { const value = String(url || ''); return value.startsWith('/api/studio/branding/assets/') ? tabUrl(value) : value; }
function studioBrandingCard(kind, label, description, branding) {
  const prefix = `${kind}_logo`;
  const source = branding[`${prefix}_url`];
  const previewSource = brandingPreviewUrl(source);
  const status = studioBrandingStatus({ ...branding, kind });
  const hasOriginal = branding[`${prefix}_has_original`];
  const hasProcessed = branding[`${prefix}_has_processed`];
  const active = branding[`${prefix}_active_variant`] || 'DEFAULT';
  const preview = previewSource ? `<img data-studio-branding-preview src="${escapeHtml(previewSource)}" alt="${escapeHtml(label)}">` : '<span class="muted-copy" data-studio-branding-preview-fallback>Padrão Tec Play</span>';
  const simulation = kind === 'login'
    ? `<div class="studio-branding-simulation"><strong>Tela de login</strong><div class="studio-login-simulation">${previewSource ? `<img src="${escapeHtml(previewSource)}" alt="">` : '<strong>Tec Play</strong>'}<span></span><span></span></div></div>`
    : `<div class="studio-branding-simulation"><strong>Menu lateral</strong><div class="studio-sidebar-simulation">${previewSource ? `<img src="${escapeHtml(previewSource)}" alt="">` : '<strong>Tec Play</strong>'}<span class="muted-copy">Visão Geral</span></div></div>`;
  return `<article class="panel studio-branding-card" data-studio-branding-card="${kind}"><div class="panel-header"><div><h3>${escapeHtml(label)}</h3><small>${escapeHtml(description)}</small></div><span class="badge">${escapeHtml(status)}</span></div><div class="studio-branding-preview">${preview}</div><div class="studio-branding-state muted-copy">${active === 'DEFAULT' ? 'Usando a identidade padrão do Tec Play.' : hasProcessed ? 'Imagem processada disponível; a original continua preservada.' : 'Imagem original preservada.'}</div><div class="actions studio-branding-actions"><label class="btn btn-primary">${source ? 'Trocar logo' : 'Adicionar logo'}<input type="file" data-studio-branding-upload="${kind}" accept="image/png,image/jpeg,image/webp" hidden></label>${hasProcessed ? `<button class="btn btn-secondary" type="button" data-action="studio-branding-remove-background" data-kind="${kind}">Remover fundo</button>` : ''}${hasOriginal ? `<button class="btn btn-ghost" type="button" data-action="studio-branding-use-original" data-kind="${kind}">Usar original</button>` : ''}<button class="btn btn-secondary" type="button" data-action="studio-branding-save" data-kind="${kind}" data-variant="${active === 'TRANSPARENT' ? 'TRANSPARENT' : 'ORIGINAL'}">Salvar logo</button></div>${simulation}</article>`;
}
function studioHexToRgb(value) { const match = String(value || '').match(/^#([0-9A-F]{6})$/i); if (!match) return [10, 17, 30]; return [0, 1, 2].map(index => parseInt(match[1].slice(index * 2, index * 2 + 2), 16)); }
function studioBackgroundStyle(background = {}) {
  const mode = background.mode || background.login_background_mode || 'SOLID';
  const color = /^#[0-9A-F]{6}$/i.test(background.color || '') ? background.color : '#0A111E';
  const color2 = /^#[0-9A-F]{6}$/i.test(background.color2 || '') ? background.color2 : '#101114';
  const direction = ['to right', 'to left', 'to bottom', 'to top', '45deg', '90deg', '135deg', '180deg'].includes(background.direction) ? background.direction : 'to right';
  const opacity = Math.max(0, Math.min(1, Number(background.overlay_opacity ?? 0.35) || 0));
  const imageUrl = brandingPreviewUrl(background.image_url);
  const image = imageUrl ? `url("${escapeHtml(imageUrl)}")` : '';
  const [r2, g2, b2] = studioHexToRgb(color2);
  const gradient = `linear-gradient(${direction}, rgba(${r2},${g2},${b2},0) 0%, rgba(${r2},${g2},${b2},${Math.min(1, opacity * 0.2)}) 38%, rgba(${r2},${g2},${b2},${Math.min(1, opacity * 0.72)}) 72%, rgba(${r2},${g2},${b2},${opacity}) 100%)`;
  const layers = mode === 'IMAGE_GRADIENT' && image ? `${gradient}, ${image}` : mode === 'IMAGE' && image ? image : '';
  return `background-color:${color};${layers ? `background-image:${layers};` : ''}background-size:cover;background-position:center;background-repeat:no-repeat;`;
}
function studioBackgroundCard(branding) {
  const background = branding.login_background || {};
  const mode = background.mode || branding.login_background_mode || 'SOLID';
  const color = background.color || branding.login_background_color || '#0A111E';
  const color2 = background.color2 || branding.login_background_color2 || '#101114';
  const direction = background.direction || branding.login_background_direction || 'to right';
  const opacity = Number(background.overlay_opacity ?? branding.login_background_overlay_opacity ?? 0.35);
  const logoUrl = brandingPreviewUrl(branding.login_logo_url);
  const logo = logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Logo do login">` : '<strong>Tec Play</strong>';
  const imageStatus = branding.login_background_has_image ? 'Imagem salva; escolha outra para substituir.' : 'Nenhuma imagem selecionada.';
  const backgroundImageUrl = brandingPreviewUrl(background.image_url);
  return `<article class="panel studio-branding-card studio-background-card" data-studio-background-card><div class="panel-header"><div><h3>Background da tela de login</h3><small>Escolha a composição exibida antes da autenticação.</small></div><span class="badge">${mode === 'SOLID' ? 'Cor sólida' : mode === 'IMAGE' ? 'Imagem' : 'Imagem + degradê'}</span></div><div class="field"><label for="studio-background-mode">Tipo de fundo</label><select id="studio-background-mode" data-studio-background-mode><option value="SOLID" ${mode === 'SOLID' ? 'selected' : ''}>Cor sólida</option><option value="IMAGE" ${mode === 'IMAGE' ? 'selected' : ''}>Imagem</option><option value="IMAGE_GRADIENT" ${mode === 'IMAGE_GRADIENT' ? 'selected' : ''}>Imagem + degradê</option></select></div><div class="studio-background-fields" data-studio-background-fields="SOLID"><div class="field"><label for="studio-background-color">Cor do fundo do login</label><div class="wl-color-control"><input id="studio-background-color" type="color" data-studio-background-color value="${escapeHtml(color)}"><input class="wl-hex-input" type="text" data-studio-background-hex value="${escapeHtml(color)}" maxlength="7" inputmode="text" aria-label="HEX da cor do fundo do login"></div></div></div><div class="studio-background-fields" data-studio-background-fields="IMAGE IMAGE_GRADIENT"><div class="field"><label>Imagem de fundo</label><label class="btn btn-secondary studio-background-upload">${branding.login_background_has_image ? 'Trocar imagem' : 'Escolher imagem'}<input type="file" data-studio-background-upload accept="image/png,image/jpeg,image/webp" hidden></label><small class="muted-copy" data-studio-background-file-name>${imageStatus}</small><small class="muted-copy">Imagens grandes são ajustadas automaticamente sem distorção.</small></div></div><div class="studio-background-fields" data-studio-background-fields="IMAGE_GRADIENT"><div class="split-grid"><div class="field"><label for="studio-background-color2">Cor do degradê</label><div class="wl-color-control"><input id="studio-background-color2" type="color" data-studio-background-color2 value="${escapeHtml(color2)}"><input class="wl-hex-input" type="text" data-studio-background-hex2 value="${escapeHtml(color2)}" maxlength="7" inputmode="text" aria-label="HEX da cor do degradê"></div></div><div class="field"><label for="studio-background-direction">Direção</label><select id="studio-background-direction" data-studio-background-direction>${[{ value: 'to right', label: 'Esquerda → direita' }, { value: 'to left', label: 'Direita → esquerda' }, { value: 'to bottom', label: 'Cima → baixo' }, { value: 'to top', label: 'Baixo → cima' }, { value: '45deg', label: 'Diagonal ↘' }, { value: '135deg', label: 'Diagonal ↙' }, { value: '90deg', label: 'Vertical' }, { value: '180deg', label: 'Vertical invertido' }].map(option => `<option value="${option.value}" ${direction === option.value ? 'selected' : ''}>${option.label}</option>`).join('')}</select></div></div><div class="field"><label for="studio-background-opacity">Intensidade: <output data-studio-background-opacity-value>${Math.round(opacity * 100)}%</output></label><input id="studio-background-opacity" type="range" min="0" max="1" step="0.05" value="${escapeHtml(opacity)}" data-studio-background-opacity></div></div><div class="studio-login-real-preview" data-studio-login-preview data-image-url="${escapeHtml(backgroundImageUrl)}" style="${studioBackgroundStyle(background)}"><div class="studio-login-real-card">${logo}<span></span><span></span><b>Entrar</b></div></div><div class="studio-background-state muted-copy" data-studio-background-dirty-state>Sem alterações não salvas.</div><div class="actions studio-branding-actions"><button class="btn btn-primary" type="button" data-action="studio-background-save" disabled>Salvar background</button></div></article>`;
}
async function loadPersonalizationView() {
  resetStudioBackgroundDraft();
  const data = await requestCached('/api/admin/studio-branding');
  const branding = data.branding || {};
  studioBrandingData = { ...(studioBrandingData || {}), ...branding };
  const background = branding.login_background || {};
  loginCustomizationState.mode = background.mode || branding.login_background_mode || 'SOLID';
  loginCustomizationState.systemColor = branding.studio_primary_color || '#2BD576';
  loginCustomizationState.solidColor = background.color || branding.login_background_color || '#0A111E';
  loginCustomizationState.gradientColor = background.color2 || branding.login_background_color2 || '#101114';
  loginCustomizationState.gradientDirection = background.direction || branding.login_background_direction || 'to right';
  loginCustomizationState.gradientStrength = Number(background.overlay_opacity ?? branding.login_background_overlay_opacity ?? 0.35);
  loginCustomizationState.savedImageUrl = background.image_url || '';
  return `<div class="view-header"><div><h2>Personalização</h2><p>Personalize a identidade visual do Studio.</p></div></div><p class="wl-intro">Estas imagens pertencem ao Studio/web e são independentes do White Label dos APKs Android.</p><section class="studio-branding-grid">${studioBrandingCard('login', 'Logo da tela de login', 'Imagem exibida na tela de acesso ao sistema.', branding)}${studioBrandingCard('studio', 'Logo interna do sistema', 'Imagem exibida dentro do Studio, incluindo a identidade da barra lateral.', branding)}${studioBackgroundCard(branding)}</section>`;
}

let dashboardWidgetData = { analytics: null, map: null, mapNeedsRefresh: true };
let dashboardMapViewState = { center: null, zoom: null };
let dashboardMapShouldFit = true;
let dashboardMapInstance = null;
let dashboardMapRoot = null;
const dashboardMapWarmups = new Map();
const dashboardMapWarmupInstances = new Map();
let dashboardMapStyleWarmup = null;
let dashboardUserLocation = null;
let dashboardUserLocationRequest = null;
let loginMapPreloadStarted = false;
const dashboardMapDefaultCenter = [-38.5016, -12.9777];
function dashboardMapStyleUrl() { return window.TECPLAY_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty'; }
function preloadDashboardMapStyle() {
  if (dashboardMapStyleWarmup) return dashboardMapStyleWarmup;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 4000);
  dashboardMapStyleWarmup = fetch(dashboardMapStyleUrl(), { mode: 'cors', credentials: 'same-origin', cache: 'force-cache', signal: controller.signal })
    .then((response) => response.ok ? response.json() : null)
    .catch(() => null)
    .finally(() => window.clearTimeout(timeout));
  return dashboardMapStyleWarmup;
}
function dashboardMapWarmupTarget(points = [], preferredCenter = null) {
  const validPoints = (points || []).filter((point) => Number.isFinite(Number(point.latitude)) && Number.isFinite(Number(point.longitude)));
  const firstPoint = validPoints[0];
  const center = preferredCenter?.length === 2 ? [Number(preferredCenter[0]), Number(preferredCenter[1])] : firstPoint ? [Number(firstPoint.longitude), Number(firstPoint.latitude)] : dashboardMapDefaultCenter;
  const zoom = validPoints.length > 1 ? 4 : 14;
  return { center, zoom, key: `${center[0].toFixed(4)}:${center[1].toFixed(4)}:${zoom}` };
}
function preloadDashboardMap(points = [], preferredCenter = null) {
  if (!window.maplibregl) return Promise.resolve(false);
  const { center, zoom, key } = dashboardMapWarmupTarget(points, preferredCenter);
  if (dashboardMapWarmupInstances.has(key)) return Promise.resolve(true);
  if (dashboardMapWarmups.has(key)) return dashboardMapWarmups.get(key);
  const warmup = Promise.resolve(preloadDashboardMapStyle()).then(() => new Promise((resolve) => {
    const host = document.createElement('div');
    host.id = 'terminalMap';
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
      map = new window.maplibregl.Map({ container: host, style: dashboardMapStyleUrl(), center, zoom, minZoom: 2, maxZoom: 18, interactive: false, attributionControl: false });
      map.once('idle', () => finish(true));
      window.setTimeout(() => finish(false), 6000);
    } catch (_) {
      finish(false);
    }
  }));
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
function requestDashboardUserLocation() {
  if (dashboardUserLocation) return Promise.resolve(dashboardUserLocation);
  if (dashboardUserLocationRequest) return dashboardUserLocationRequest;
  dashboardUserLocationRequest = new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition((position) => {
      const location = [Number(position.coords.longitude), Number(position.coords.latitude)];
      if (location.every(Number.isFinite) && location[0] >= -180 && location[0] <= 180 && location[1] >= -90 && location[1] <= 90) {
        dashboardUserLocation = location;
        return resolve(location);
      }
      resolve(null);
    }, () => resolve(null), { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 });
  });
  return dashboardUserLocationRequest;
}
function preloadLoginMap() {
  if (loginMapPreloadStarted) return;
  loginMapPreloadStarted = true;
  void preloadDashboardMap();
  void requestDashboardUserLocation().then((location) => location ? preloadDashboardMap([], location) : null);
}
window.setTimeout(() => { void preloadDashboardMap(); }, 0);
function disposeDashboardMap() { try { dashboardMapInstance?.remove(); } catch (_) {} dashboardMapInstance = null; dashboardMapRoot = null; }
function invalidateDashboardMap() { disposeDashboardMap(); dashboardWidgetData.mapNeedsRefresh = true; dashboardMapShouldFit = true; }
function resetDashboardMapState() { disposeDashboardMap(); dashboardWidgetData.map = null; dashboardWidgetData.mapNeedsRefresh = true; dashboardMapViewState = { center: null, zoom: null }; dashboardMapShouldFit = true; }
function enableDashboardMapInteractions(map) { map?.scrollZoom?.enable?.(); map?.dragPan?.enable?.(); map?.doubleClickZoom?.enable?.(); map?.touchZoomRotate?.enable?.(); }
async function loadDashboardMap(admin) {
  if (dashboardWidgetData.map && !dashboardWidgetData.mapNeedsRefresh) return dashboardWidgetData.map;
  const endpoint = admin ? `/api/admin/terminal-map${state.organizationId ? `?organizationId=${encodeURIComponent(state.organizationId)}` : ''}` : '/api/studio/terminal-map';
  const map = await requestCached(endpoint);
  dashboardWidgetData.map = map;
  dashboardWidgetData.mapNeedsRefresh = false;
  dashboardMapShouldFit = true;
  return map;
}
function renderDashboard(data, analytics, map, admin) {
  const s = analytics?.summary || data.summary || {};
  const totalTerminals = Math.max(0, Number(s.terminals ?? s.total_terminals ?? data.summary?.total_terminals ?? data.summary?.active_terminals ?? 0));
  const onlineTerminals = dashboardOnlineTerminalCount(analytics);
  const licenses = Math.max(0, Number(s.licenses ?? s.total_licenses ?? data.summary?.total_licenses ?? 0));
  const usedLicenses = Math.max(0, Number(s.used_licenses ?? data.summary?.used_licenses ?? 0));
  const availableLicenses = Math.max(0, Number(s.available_licenses ?? data.summary?.available_licenses ?? Math.max(0, licenses - usedLicenses)));
  const playlists = Math.max(0, Number(s.playlists ?? data.summary?.total_playlists ?? 0));
  const subtitle = admin ? 'Resumo da operação de clientes, licenças e terminais.' : `Operação da organização ${escapeHtml(data.customer?.name || '')}`;
  const cards = admin
    ? `${dashboardMetricCard('Clientes ativos', Number(data.summary?.active_customers || 0), 'green', 'customers', `${Number(data.summary?.suspended_customers || 0)} ${Number(data.summary?.suspended_customers || 0) === 1 ? 'suspenso' : 'suspensos'}`)}${dashboardMetricCard('Licenças contratadas', licenses, 'blue', 'licenses', `${availableLicenses} disponíveis`)}${dashboardMetricCard('Licenças utilizadas', usedLicenses, 'purple', 'usedLicenses', 'Em terminais ativos')}${dashboardMetricCard('Terminais online', onlineTerminals, 'amber', 'terminals', `${totalTerminals} cadastrados`)}`
    : `${dashboardMetricCard('Licenças contratadas', licenses, 'blue', 'licenses', `${availableLicenses} disponíveis`)}${dashboardMetricCard('Licenças utilizadas', usedLicenses, 'purple', 'usedLicenses', 'Em terminais ativos')}${dashboardMetricCard('Terminais online', onlineTerminals, 'green', 'terminals', `${totalTerminals} cadastrados`)}${dashboardMetricCard('Playlists', playlists, 'amber', 'playlists', 'Prontas para editar e publicar')}`;
  const chartOrganizations = analytics?.organizations?.length ? analytics.organizations : [{ name: data.customer?.name || 'Minha empresa', licenses, used_licenses: usedLicenses }];
  const adminChart = `<section class="panel dashboard-chart-card"><div class="panel-header"><div><p class="eyebrow">LICENÇAS</p><h3>Licenças por cliente</h3><small>Dados atuais da operação</small></div></div>${chartOrganizations.length ? '<canvas id="dashboardChart" height="250" aria-label="Licenças por cliente"></canvas>' : '<div class="empty compact-empty">Nenhum cliente com licenças para exibir.</div>'}</section>`;
  const rail = `${dashboardStoragePanel(data.summary)}${dashboardFleetPanel(analytics)}${dashboardQuickActions(admin)}`;
  return `<div class="view-header dashboard-overview-header"><div><h2>Visão Geral</h2><p>${subtitle}</p></div></div><div class="cards dashboard-cards ${admin ? 'dashboard-cards-admin' : 'dashboard-cards-tenant'}">${cards}</div>${dashboardSetupChecklist({ admin, playlists, totalTerminals, onlineTerminals })}<div class="dashboard-stack">${dashboardMapPanel(map, totalTerminals)}<aside class="dashboard-overview-rail">${rail}</aside></div>${adminChart}`;
}
function renderAdminOverview(data) { return renderDashboard(data, dashboardWidgetData.analytics, dashboardWidgetData.map, true); }
function renderTenantOverview(data) { return renderDashboard(data, dashboardWidgetData.analytics, dashboardWidgetData.map, false); }
async function loadOverview() { const admin = state.user.role === 'SUPER_ADMIN'; const query = admin && state.organizationId ? `?organizationId=${encodeURIComponent(state.organizationId)}` : ''; const [data, analytics, map] = await Promise.all([requestCached(admin ? `/api/admin/summary${query}` : '/api/studio/summary'), requestCached(admin ? `/api/admin/analytics${query}` : '/api/studio/analytics'), loadDashboardMap(admin).catch((error) => { console.warn('[TechPlay] Mapa indisponível; exibindo o painel sem mapa.', error); return { terminals: [] }; })]); const preferredCenter = map?.terminals?.length ? null : dashboardUserLocation; void preloadDashboardMap(map?.terminals || [], preferredCenter); dashboardWidgetData.analytics = analytics; return admin ? renderAdminOverview(data) : renderTenantOverview({ ...data, customer: data.customer }); }
function initDashboardWidgets() {
  if (state.view !== 'overview') return;
  const chart = document.getElementById('dashboardChart'); const organizations = dashboardWidgetData.analytics?.organizations || [];
  if (chart && window.Chart && organizations.length) {
    if (window.__tecPlayDashboardChart) window.__tecPlayDashboardChart.destroy();
    const chartContext = chart.getContext('2d');
    const areaGradient = (topColor, bottomColor) => { const gradient = chartContext.createLinearGradient(0, 0, 0, 320); gradient.addColorStop(0, topColor); gradient.addColorStop(1, bottomColor); return gradient; };
    const lineDataset = (label, values, color, fill) => ({ label, data: values, borderColor: color, backgroundColor: fill, borderWidth: 3, pointRadius: 4, pointHoverRadius: 7, pointBackgroundColor: color, pointBorderColor: '#0a111e', pointBorderWidth: 2, fill: true, tension: .42, cubicInterpolationMode: 'monotone' });
    window.__tecPlayDashboardChart = new Chart(chart, { type: 'line', data: { labels: organizations.map((item) => item.name), datasets: [lineDataset(translateText('Contratadas'), organizations.map((item) => Number(item.licenses || 0)), '#58b9ff', areaGradient('rgba(88,185,255,.24)', 'rgba(88,185,255,0)')), lineDataset(translateText('Utilizadas'), organizations.map((item) => Number(item.used_licenses || 0)), '#2bd576', areaGradient('rgba(43,213,118,.2)', 'rgba(43,213,118,0)')), lineDataset(translateText('Disponíveis'), organizations.map((item) => Math.max(0, Number(item.licenses || 0) - Number(item.used_licenses || 0))), '#f6bd4f', areaGradient('rgba(246,189,79,.18)', 'rgba(246,189,79,0)'))] }, options: { responsive: true, maintainAspectRatio: false, animation: { duration: 1400, easing: 'easeOutQuart' }, interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { color: '#9db1ca', padding: 8 }, grid: { display: false } }, y: { beginAtZero: true, ticks: { color: '#9db1ca', precision: 0, padding: 8 }, title: { display: false, text: translateText('Licenças'), color: '#91a1b8' }, grid: { color: 'rgba(135,164,198,.12)' } } }, plugins: { legend: { labels: { color: document.documentElement.dataset.theme === 'light' ? '#3f4f61' : '#dbe8f7', font: { size: 14, weight: '700' }, usePointStyle: true, pointStyle: 'line', padding: 22 } }, tooltip: { mode: 'index', intersect: false } } } });
  }
  const root = document.getElementById('terminalMap'); if (!root) return;
  if (dashboardMapRoot && !dashboardWidgetData.mapNeedsRefresh) {
    if (root !== dashboardMapRoot) root.replaceWith(dashboardMapRoot);
    window.requestAnimationFrame(() => dashboardMapInstance?.resize?.());
    return;
  }
  if (dashboardMapInstance) disposeDashboardMap();
  dashboardMapRoot = root;
  const points = (dashboardWidgetData.map?.terminals || []).filter((point) => Number.isFinite(Number(point.latitude)) && Number.isFinite(Number(point.longitude)));
  const fallback = () => { root.innerHTML = points.length ? `<div class="map-pin-list">${points.map((point) => `<div class="map-pin-row"><span class="map-pin-dot"></span><div><strong>${escapeHtml(point.name)}</strong><small>${escapeHtml(point.organization_name || '')} · ${escapeHtml(point.location_label || `${point.latitude}, ${point.longitude}`)}</small></div>${badge(point.connection_status || (point.last_seen_at ? 'ONLINE' : 'OFFLINE'))}</div>`).join('')}</div>` : ''; };
  if (!window.maplibregl) return fallback();
  try {
    const savedView = dashboardMapViewState.center && !dashboardMapShouldFit && points.length ? dashboardMapViewState : null;
    const center = savedView?.center || (points.length ? [Number(points[0].longitude), Number(points[0].latitude)] : dashboardMapDefaultCenter);
    const zoom = savedView?.zoom || (points.length > 1 ? 4 : 14);
    const preloaded = !savedView ? takeDashboardMapWarmup(points, points.length ? null : dashboardUserLocation) : null;
    let map;
    if (preloaded) {
      preloaded.root.style.cssText = '';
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
    const mapLoading = preloaded ? null : document.createElement('div');
    if (mapLoading) {
      mapLoading.className = 'map-loading';
      mapLoading.setAttribute('aria-label', 'Carregando mapa');
      mapContainer.appendChild(mapLoading);
      const hideMapLoading = () => mapLoading.remove();
      window.setTimeout(hideMapLoading, 8000);
      map.once('idle', hideMapLoading);
    }
    map.on('moveend', () => { const current = map.getCenter(); dashboardMapViewState = { center: [current.lng, current.lat], zoom: map.getZoom() }; });
    if (!points.length) {
      const emptyOverlay = document.createElement('div');
      emptyOverlay.className = 'map-empty-overlay';
      emptyOverlay.innerHTML = '<strong>Marcadores de demonstração</strong><span>Exemplo visual. Nenhum terminal com localização cadastrada.</span>';
      mapContainer.appendChild(emptyOverlay);
      const showDemoMarkers = () => {
        if (dashboardMapInstance !== map || mapContainer.dataset.demoMarkers === 'true') return;
        const width = mapContainer.clientWidth, height = mapContainer.clientHeight;
        if (!width || !height) { window.requestAnimationFrame(showDemoMarkers); return; }
        mapContainer.dataset.demoMarkers = 'true';
        const positions = [[.12,.18],[.24,.24],[.37,.14],[.49,.28],[.63,.16],[.76,.25],[.87,.14],[.16,.42],[.29,.39],[.43,.48],[.57,.39],[.72,.48],[.84,.41],[.10,.67],[.23,.72],[.36,.65],[.49,.78],[.62,.69],[.75,.75],[.87,.64]];
        positions.forEach(([x,y], index) => {
          const marker = new window.maplibregl.Marker({ color: '#328bd1' }).setLngLat(map.unproject([width*x, height*y])).setPopup(new window.maplibregl.Popup({ offset: 22 }).setText(`Player de demonstração ${index + 1} — localização simulada`)).addTo(map);
          marker.getElement().setAttribute('aria-label', `Player de demonstração ${index + 1}, localização simulada`);
        });
      };
      if (!savedView) requestDashboardUserLocation().then((userLocation) => {
        if (!userLocation || dashboardMapInstance !== map) { showDemoMarkers(); return; }
        const locationMarker = new window.maplibregl.Marker({ color: '#58b9ff' }).setLngLat(userLocation).setPopup(new window.maplibregl.Popup({ offset: 18 }).setHTML('<strong>Sua localização</strong><br><small>Localização aproximada deste navegador</small>')).addTo(map);
        map.easeTo({ center: userLocation, zoom: 14, duration: 900 });
        map.once('moveend', showDemoMarkers);
        locationMarker.getElement().setAttribute('aria-label', 'Sua localização aproximada');
      }).catch(showDemoMarkers); else showDemoMarkers();
    }
    map.addControl(new window.maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    if (window.maplibregl.FullscreenControl) map.addControl(new window.maplibregl.FullscreenControl(), 'top-right');
    const bounds = new window.maplibregl.LngLatBounds();
    const addTerminalLayers = () => { if (!points.length || map.getSource('tecplay-terminals')) return; const features = points.map((point) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [Number(point.longitude), Number(point.latitude)] }, properties: { name: point.name, organization: point.organization_name || '', playlist: point.playlist_name || 'Nenhuma playlist', label: point.location_label || '', connection: point.connection_status || 'NEVER' } })); map.addSource('tecplay-terminals', { type: 'geojson', data: { type: 'FeatureCollection', features }, cluster: true, clusterMaxZoom: 14, clusterRadius: 42 }); map.addLayer({ id: 'terminal-clusters', type: 'circle', source: 'tecplay-terminals', filter: ['has', 'point_count'], paint: { 'circle-color': '#2bd576', 'circle-radius': ['step', ['get', 'point_count'], 18, 10, 23, 30, 29], 'circle-opacity': .88, 'circle-stroke-width': 2, 'circle-stroke-color': '#f4fff8' } }); map.addLayer({ id: 'terminal-cluster-count', type: 'symbol', source: 'tecplay-terminals', filter: ['has', 'point_count'], layout: { 'text-field': '{point_count_abbreviated}', 'text-size': 12 }, paint: { 'text-color': '#06120b' } }); map.addLayer({ id: 'terminal-point', type: 'circle', source: 'tecplay-terminals', filter: ['!', ['has', 'point_count']], paint: { 'circle-color': ['match', ['get', 'connection'], 'ONLINE', '#2bd576', '#58b9ff'], 'circle-radius': 8, 'circle-stroke-width': 2, 'circle-stroke-color': '#07111e' } }); map.on('click', 'terminal-clusters', (event) => map.getSource('tecplay-terminals').getClusterExpansionZoom(event.features[0].properties.cluster_id, (error, zoom) => { if (!error) map.easeTo({ center: event.features[0].geometry.coordinates, zoom }); })); map.on('click', 'terminal-point', (event) => { const point = event.features[0]; const p = point.properties; new window.maplibregl.Popup({ offset: 12 }).setLngLat(point.geometry.coordinates).setHTML(`<strong>${escapeHtml(p.name)}</strong><br>${escapeHtml(p.organization)}<br>${escapeHtml(p.playlist)}<br>${escapeHtml(p.label)}<br>${escapeHtml(p.connection)}`).addTo(map); }); points.forEach((point) => bounds.extend([Number(point.longitude), Number(point.latitude)])); if (!savedView && points.length > 1) map.fitBounds(bounds, { padding: 64, maxZoom: 14 }); };
    if (map.isStyleLoaded?.()) addTerminalLayers(); else map.once('load', addTerminalLayers);
    if (map.isStyleLoaded?.()) dashboardMapShouldFit = false; else map.once('load', () => { dashboardMapShouldFit = false; });
  } catch (_) { dashboardMapInstance = null; fallback(); }
}

function customerTable(customers) { if (!customers.length) return `<div class="empty"><strong>Nenhum cliente cadastrado</strong>Crie o primeiro cliente para começar.</div>`; return `<div class="table-wrap"><table><thead><tr><th>Cliente</th><th>Status</th><th>Licenças</th><th>Utilizadas</th><th>Disponíveis</th><th>Terminais</th><th>Ações</th></tr></thead><tbody>${customers.map((c) => `<tr><td><strong>${escapeHtml(c.name)}</strong><br><small class="muted-copy">${escapeHtml(c.slug)}</small></td><td>${badge(c.status)}</td><td>${c.total_licenses}</td><td>${c.used_licenses}</td><td>${c.available_licenses}</td><td>${c.active_terminals}/${c.total_terminals}</td><td><div class="actions"><button class="btn btn-secondary" data-action="customer-detail" data-id="${c.id}">${icon('eye')}Ver</button><button class="btn btn-ghost" data-action="edit-customer" data-id="${c.id}">${icon('edit')}Editar</button><button class="btn btn-ghost" data-action="customer-white-label" data-id="${c.id}" data-name="${escapeHtml(c.name)}">Aplicativo / White Label</button><button class="btn btn-ghost" data-action="add-licenses" data-id="${c.id}">${icon('plus')}Licenças</button>${c.status === 'SUSPENDED' ? `<button class="btn btn-primary" data-action="reactivate-customer" data-id="${c.id}">${icon('play')}Reativar</button>` : `<button class="btn btn-danger" data-action="suspend-customer" data-id="${c.id}">${icon('pause')}Suspender</button>`}</div></td></tr>`).join('')}</tbody></table></div>`; }
async function loadCustomers() { const data = await requestCached('/api/admin/customers'); return `<div class="view-header"><div><h2>Clientes</h2><p>Empresas e acesso administrativo</p></div><button class="btn btn-primary" data-action="new-customer">${icon('plus')}Novo cliente</button></div><section class="panel"><div class="panel-header"><h3>Clientes cadastrados</h3><small>${data.customers.length} registros</small></div>${customerTable(data.customers)}</section>`; }

function normalizeSearch(value) { return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
function applyLicenseSearch() { const input = document.querySelector('[data-license-search]'); if (!input) return; const query = normalizeSearch(input.value); const rows = [...document.querySelectorAll('[data-license-row]')]; let visible = 0; rows.forEach((row) => { const matches = !query || row.dataset.licenseSearch.includes(query); row.hidden = !matches; if (matches) visible += 1; }); const counter = document.querySelector('[data-license-count]'); if (counter) counter.textContent = `${visible} registros`; const empty = document.querySelector('[data-license-search-empty]'); if (empty) empty.classList.toggle('hidden', visible !== 0 || rows.length === 0); }
function licenseTable(licenses, admin) { if (!licenses.length) return `<div class="empty"><strong>Nenhuma licença</strong>As licenças aparecerão aqui.</div>`; return `<div class="table-wrap"><table><thead><tr><th>Licença</th>${admin ? '<th>Cliente</th>' : ''}<th>Tipo</th><th>Status</th><th>Terminal</th><th>Validade</th><th>Proprietário</th><th>Alocada para</th><th>Ações</th></tr></thead><tbody>${licenses.map((l) => { const searchText = normalizeSearch([l.license_number, l.name, l.terminal_name, l.customer_name, l.owner_organization_name, l.allocated_organization_name].filter(Boolean).join(' ')); return `<tr data-license-row data-license-search="${escapeHtml(searchText)}"><td><strong>${escapeHtml(l.license_number)}</strong></td>${admin ? `<td>${escapeHtml(l.customer_name)}</td>` : ''}<td>${escapeHtml(l.license_type || l.type || 'STANDARD')}</td><td>${badge(l.status)}</td><td>${escapeHtml(l.terminal_name || 'Disponível')}</td><td>${l.valid_until || l.expires_at ? date(l.valid_until || l.expires_at) : 'Sem prazo'}</td><td>${escapeHtml(l.owner_organization_name || l.owner_organization_id || '—')}</td><td>${escapeHtml(l.allocated_organization_name || l.allocated_organization_id || '—')}</td><td><div class="actions table-actions"><button class="btn btn-secondary icon-btn" title="Ver detalhes da licença" aria-label="Ver detalhes da licença" data-action="license-detail" data-id="${l.id}">${icon('eye')}</button>${admin ? (['AVAILABLE', 'ACTIVE'].includes(l.status) ? `<button class="btn btn-danger icon-btn" title="Suspender licença" aria-label="Suspender licença" data-action="suspend-license" data-id="${l.id}">${icon('close')}</button>` : l.status === 'SUSPENDED' ? `<button class="btn btn-primary icon-btn" title="Reativar licença" aria-label="Reativar licença" data-action="reactivate-license" data-id="${l.id}">${icon('play')}</button>` : '') : ''}</div></td></tr>`; }).join('')}</tbody></table></div>`; }
function licenseDistributionMarkup(companies, availableCount) {
  if (!companies.length) return `<section class="panel license-distribution-panel"><div class="panel-header"><div><h3>Distribuir licenças</h3><small>Informe a quantidade para cada empresa vinculada.</small></div></div><div class="license-distribution-empty"><p>Cadastre uma empresa vinculada para informar quantas licenças ela receberá.</p><button type="button" class="btn btn-secondary" data-action="new-organization">Cadastrar empresa</button></div></section>`;
  const options = companies.map((company) => `<option value="${escapeHtml(company.id)}">${escapeHtml(company.name)}</option>`).join('');
  const unavailable = availableCount < 1;
  return `<section class="panel license-distribution-panel"><div class="panel-header"><div><h3>Distribuir licenças</h3><small>Informe quantas telas cada empresa poderá ativar.</small></div></div><div class="license-distribution-form" data-license-distribution-form><label class="license-distribution-field"><span>Empresa</span><select data-license-distribution-company aria-label="Empresa que receberá as licenças"><option value="">Selecione uma empresa</option>${options}</select></label><label class="license-distribution-field"><span>Quantidade</span><input type="number" min="1" max="${availableCount}" value="1" step="1" inputmode="numeric" data-license-distribution-quantity aria-label="Quantidade de licenças para distribuir" ${unavailable ? 'disabled' : ''}></label><button type="button" class="btn btn-primary" data-action="distribute-company-licenses" data-available-count="${availableCount}" disabled>Distribuir</button></div><p class="license-distribution-note">A quantidade será adicionada ao saldo da empresa e poderá ser usada para ativar telas.</p>${unavailable ? '<p class="license-distribution-warning">Não há licenças livres na conta principal.</p>' : ''}</section>`;
}
function licenseSummaryMarkup(summary, accountScope = false) {
  const total = Number(summary?.total_licenses || 0);
  const used = Number(summary?.used_licenses || 0);
  const available = Number(summary?.available_licenses || 0);
  const cards = [
    ['Total de licenças', total, accountScope ? 'Na conta inteira' : 'Alocadas para esta empresa'],
    ['Em uso', used, 'Vinculadas a telas ativas'],
    [accountScope ? 'Livres para distribuir' : 'Disponíveis', available, accountScope ? 'Ainda na conta principal' : 'Podem ativar novas telas'],
  ];
  return `<section class="panel license-summary-panel"><div class="panel-header"><div><h3>${accountScope ? 'Saldo de licenças da conta' : 'Quantidade de licenças da empresa'}</h3><small>${accountScope ? 'Distribuição em números entre as empresas da conta.' : 'Uma licença permite ativar uma tela.'}</small></div></div><div class="license-summary-grid">${cards.map(([label, value, hint]) => `<article class="license-summary-card"><span>${label}</span><strong>${value}</strong><small>${hint}</small></article>`).join('')}</div></section>`;
}
function licenseCompanyBalancesMarkup(companies) {
  if (!companies.length) return '';
  const rows = companies.map((company) => `<div class="license-company-balance" data-license-company-balance="${escapeHtml(company.id)}"><strong>${escapeHtml(company.name)}</strong><span><small>Total</small><b>${Number(company.total_licenses || 0)}</b></span><span><small>Em uso</small><b>${Number(company.used_licenses || 0)}</b></span><span><small>Disponíveis</small><b>${Number(company.available_licenses || 0)}</b></span></div>`).join('');
  return `<section class="panel license-company-balances"><div class="panel-header"><div><h3>Quantidade por empresa</h3><small>Licenças distribuídas e utilizadas.</small></div><small>${companies.length} empresas</small></div><div class="license-company-balance-list">${rows}</div></section>`;
}
async function loadLicenses() {
  const admin = state.user.role === 'SUPER_ADMIN';
  const canDistribute = !admin && canAccessTecPlayStore();
  const scopedOrganizationId = admin && state.organizationId && state.organizationId !== 'all' ? state.organizationId : '';
  const licenseQuery = scopedOrganizationId ? `?organizationId=${encodeURIComponent(scopedOrganizationId)}` : '';
  let data; let customerData = { customers: [] }; let accountData = null;
  if (admin) [data, customerData] = await Promise.all([requestCached(`/api/admin/licenses${licenseQuery}`), requestCached('/api/admin/customers')]);
  else if (canDistribute) accountData = await requestCached('/api/org/children');
  else data = await requestCached('/api/studio/licenses/summary');
  const licenses = admin ? (state.licenseCustomerId ? data.licenses.filter((license) => license.customer_id === state.licenseCustomerId) : data.licenses) : [];
  const availableCount = canDistribute ? Math.max(0, Number(accountData?.summary?.available_licenses ?? licenses.filter((license) => license.status === 'AVAILABLE' && !license.terminal_name).length)) : 0;
  const childCompanies = canDistribute ? (accountData?.organizations || []) : [];
  const companies = childCompanies.filter((company) => company.status === 'ACTIVE');
  const subtitle = admin ? (scopedOrganizationId ? `Licenças de ${escapeHtml(state.organizationName || 'empresa selecionada')}` : 'Controle por cliente') : canDistribute ? 'Quantidade da conta e distribuição entre empresas' : 'Quantidade disponível para esta empresa';
  if (!admin) {
    const summary = canDistribute ? accountData?.summary : data?.summary;
    const balance = licenseSummaryMarkup(summary, canDistribute);
    const companyBalances = canDistribute ? licenseCompanyBalancesMarkup(childCompanies) : '';
    const distribution = canDistribute ? licenseDistributionMarkup(companies, availableCount) : '';
    return `<div class="view-header"><div><h2>Licenças</h2><p>${subtitle}</p></div></div>${balance}${companyBalances}${distribution}`;
  }
  const filters = `<div class="filters license-filters">${!scopedOrganizationId ? `<select data-license-filter="customerId" aria-label="Filtrar licenças por cliente"><option value="">Todos os clientes</option>${customerData.customers.map((customer) => `<option value="${escapeHtml(customer.id)}" ${state.licenseCustomerId === customer.id ? 'selected' : ''}>${escapeHtml(customer.name)}</option>`).join('')}</select>` : ''}<label class="license-search-field"><span>Pesquisar</span><input type="search" data-license-search value="${escapeHtml(state.licenseSearch)}" placeholder="Licença, terminal ou cliente" aria-label="Pesquisar licença, terminal ou cliente"></label></div>`;
  return `<div class="view-header"><div><h2>Licenças</h2><p>${subtitle}</p></div></div><section class="panel"><div class="panel-header"><h3>Registro de licenças</h3><small data-license-count>${licenses.length} registros</small></div>${filters}${licenseTable(licenses, admin)}<div class="empty license-search-empty hidden" data-license-search-empty>Nenhuma licença encontrada para essa busca.</div></section>`;
}
function syncLicenseDistributionButton(root = document) {
  const form = root.querySelector('[data-license-distribution-form]');
  if (!form) return;
  const company = form.querySelector('[data-license-distribution-company]')?.value || '';
  const quantity = Number(form.querySelector('[data-license-distribution-quantity]')?.value);
  const available = Number(form.querySelector('[data-action="distribute-company-licenses"]')?.dataset.availableCount || 0);
  const button = form.querySelector('[data-action="distribute-company-licenses"]');
  if (button) button.disabled = !company || !Number.isInteger(quantity) || quantity < 1 || quantity > available;
}
document.getElementById('content').addEventListener('change', (event) => { if (event.target.closest('[data-license-distribution-company], [data-license-distribution-quantity]')) syncLicenseDistributionButton(document.getElementById('content')); });
document.getElementById('content').addEventListener('input', (event) => { if (event.target.closest('[data-license-distribution-quantity]')) syncLicenseDistributionButton(document.getElementById('content')); });
document.getElementById('content').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action="distribute-company-licenses"]');
  if (!button || !canAccessTecPlayStore()) return;
  event.preventDefault(); event.stopImmediatePropagation();
  const form = button.closest('[data-license-distribution-form]');
  const companyId = form?.querySelector('[data-license-distribution-company]')?.value || '';
  const quantity = Number(form?.querySelector('[data-license-distribution-quantity]')?.value);
  const available = Number(button.dataset.availableCount || 0);
  if (!companyId || !Number.isInteger(quantity) || quantity < 1 || quantity > available) { toast('Selecione uma empresa e informe uma quantidade válida.', true); return; }
  button.disabled = true;
  try {
    const result = await request(`/api/org/children/${encodeURIComponent(companyId)}/allocate`, { method: 'POST', body: JSON.stringify({ quantity }) });
    const companyName = result.organization?.name || form.querySelector('[data-license-distribution-company] option:checked')?.textContent || 'empresa';
    toast(`${quantity} ${quantity === 1 ? 'licença distribuída' : 'licenças distribuídas'} para ${companyName}.`);
    await renderView();
  } catch (error) {
    toast(error.message, true);
    syncLicenseDistributionButton(document.getElementById('content'));
  }
}, true);

function terminalPreview(t) { const hasContent = Boolean(t.preview_asset_id && ['IMAGE', 'VIDEO'].includes(t.preview_media_type)); const base = state.user?.role === 'SUPER_ADMIN' ? '/api/organizations/' + encodeURIComponent(t.organization_id || state.user.organizationId || '') : '/api/org'; const previewUrl = hasContent ? tabUrl(base + '/media/' + encodeURIComponent(t.preview_asset_id) + '/file') : ''; const mediaMarkup = hasContent && t.preview_media_type === 'IMAGE' ? '<img class="terminal-preview-media" src="' + escapeHtml(previewUrl) + '" alt="' + escapeHtml(t.preview_media_name || 'Conteúdo atual') + '" loading="lazy">' : hasContent ? '<video class="terminal-preview-media" muted preload="metadata" playsinline data-video-thumbnail aria-label="Miniatura de ' + escapeHtml(t.preview_media_name || 'Conteúdo atual') + '" src="' + escapeHtml(previewUrl) + '"></video>' : '<div class="terminal-preview-empty">' + icon('terminals') + '<span>Sem conteúdo</span></div>'; const mediaLabel = t.preview_media_name || t.playlist_name || 'Nenhuma playlist'; return '<div class="terminal-preview"><div class="terminal-preview-screen' + (hasContent ? ' has-content' : '') + '">' + mediaMarkup + '</div><small title="' + escapeHtml(mediaLabel) + '">' + escapeHtml(mediaLabel) + '</small></div>'; }
function terminalConnectionState(t) { const online = t.connection_status === 'ONLINE'; return `<span class="terminal-connection-state ${online ? 'is-online' : 'is-offline'}" aria-label="${online ? 'Online' : 'Offline'}" title="${online ? 'Online' : 'Offline'}">${icon(online ? 'wifi' : 'wifiOff')}<strong>${online ? 'ON' : 'OFF'}</strong></span>`; }
function terminalStatusSummary(terminals) { const online = terminals.filter((terminal) => terminal.connection_status === 'ONLINE').length; return `<div class="terminal-status-summary" aria-label="Filtrar players por status"><button type="button" class="terminal-status-filter is-all is-selected" data-action="terminal-filter" data-terminal-filter="ALL" aria-pressed="true">Todos <strong>${terminals.length}</strong></button><button type="button" class="terminal-status-filter is-online" data-action="terminal-filter" data-terminal-filter="ONLINE" aria-pressed="false">Online <strong>${online}</strong></button><button type="button" class="terminal-status-filter is-offline" data-action="terminal-filter" data-terminal-filter="OFFLINE" aria-pressed="false">Offline <strong>${terminals.length - online}</strong></button></div>`; }
function applyTerminalFilter(filter) { const selected = ['ONLINE', 'OFFLINE'].includes(filter) ? filter : 'ALL'; document.querySelectorAll('[data-terminal-filter]').forEach((button) => { const active = button.dataset.terminalFilter === selected; button.classList.toggle('is-selected', active); button.setAttribute('aria-pressed', String(active)); }); document.querySelectorAll('.terminal-table tbody tr').forEach((row) => { const connection = row.querySelector('.terminal-connection-state')?.classList.contains('is-online') ? 'ONLINE' : 'OFFLINE'; row.hidden = selected !== 'ALL' && connection !== selected; }); }
function terminalTable(terminals, admin) { if (!terminals.length) return `<div class="empty"><strong>Nenhuma tela cadastrada</strong>Adicione uma tela para começar a acompanhar reprodução e conectividade.</div>`; return `<div class="table-wrap terminal-table-wrap"><table class="terminal-table"><thead><tr><th>Prévia</th><th>Terminal</th>${admin ? '<th>Cliente</th>' : ''}<th>Licença</th><th>Dispositivo</th><th>IP do equipamento</th><th>Status</th><th>Playlist</th><th>Localização</th><th>Ações</th></tr></thead><tbody>${terminals.map((t) => `<tr><td data-label="Prévia">${terminalPreview(t)}</td><td data-label="Terminal"><strong>${escapeHtml(t.name)}</strong><br><small class="muted-copy">${escapeHtml(t.description || '')}</small></td>${admin ? `<td data-label="Cliente">${escapeHtml(t.customer_name)}</td>` : ''}<td data-label="Licença">${escapeHtml(t.license_number)}</td><td data-label="Dispositivo">${escapeHtml(t.manufacturer || '—')} · ${escapeHtml(t.model || '—')}<br><small class="muted-copy">${escapeHtml(t.device_uuid || '—')}</small></td><td data-label="IP do equipamento"><code class="terminal-ip">${escapeHtml(t.last_ip_address || '—')}</code></td><td data-label="Status" class="terminal-status-cell"><div class="terminal-connection-status">${terminalConnectionState(t)}</div></td><td data-label="Playlist">${escapeHtml(t.playlist_name || 'Nenhuma playlist')}</td><td data-label="Localização">${escapeHtml(t.location_label || 'Sem localização')}</td><td data-label="Ações"><div class="actions terminal-actions table-actions"><button class="btn btn-ghost icon-btn" title="Selecionar playlist" aria-label="Selecionar playlist" data-action="terminal-playlist" data-id="${t.id}" data-org-id="${escapeHtml(t.organization_id || '')}" data-playlist-id="${escapeHtml(t.playlist_id || '')}">${icon('playlists')}</button><button class="btn btn-ghost icon-btn" title="Definir localização" aria-label="Definir localização" data-action="terminal-location" data-id="${t.id}" data-org-id="${escapeHtml(t.organization_id || '')}">${icon('location')}</button>${t.status === 'INACTIVE' ? `<button class="btn btn-ghost icon-btn" title="Reativar terminal" aria-label="Reativar terminal" data-action="reactivate-terminal" data-id="${t.id}">${icon('play')}</button>` : `<button class="btn btn-ghost icon-btn" title="Substituir dispositivo" aria-label="Substituir dispositivo" data-action="replace-device" data-id="${t.id}">${icon('replace')}</button><button class="btn btn-danger icon-btn" title="Desativar terminal" aria-label="Desativar terminal" data-action="deactivate-terminal" data-id="${t.id}">${icon('power')}</button>`}</div></td></tr>`).join('')}</tbody></table></div>`; }
async function loadTerminals() {
  const admin = state.user.role === 'SUPER_ADMIN';
  const [data, activationResult] = await Promise.all([
    requestCached(admin ? '/api/admin/terminals' : '/api/studio/terminals'),
    requestCached(admin ? '/api/admin/activations' : '/api/studio/activations').then(value => ({ value })).catch(error => ({ error })),
  ]);
  const pendingActivations = (activationResult.value?.activations || []).filter(item => item.status === 'PENDING');
  const activationPanel = activationResult.error
    ? `<section class="panel activation-requests-panel"><div class="panel-header"><h3>Solicitações de ativação</h3></div><div class="empty">Não foi possível carregar as solicitações agora.</div></section>`
    : pendingActivations.length
      ? `<section class="panel activation-requests-panel"><div class="panel-header"><div><h3>Solicitações de ativação</h3><small>Vincule as TVs que estão aguardando acesso.</small></div><small>${pendingActivations.length} pendentes</small></div>${activationTable(pendingActivations, admin)}</section>`
      : '';
  return `<div class="view-header"><div><h2>Telas</h2><p>Hardware, prévia de conteúdo e conectividade dos dispositivos</p></div></div><section class="panel"><div class="panel-header terminal-panel-header"><h3>Dispositivos vinculados</h3>${terminalStatusSummary(data.terminals)}<button class="btn btn-primary terminal-panel-add-screen" type="button" data-action="activate-screen">${icon('monitor')}<span>Adicionar tela</span></button></div>${terminalTable(data.terminals, admin)}</section>${activationPanel}`;
}
function playlistDuration(seconds) { const value = Number(seconds || 0); if (!value) return '—'; return `${Math.floor(value / 60)}m ${Math.round(value % 60)}s`; }
function playlistAssetPreviewUrl(playlist, item) { const base = state.user.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(playlist.organization_id)}/media` : '/api/org/media'; return tabUrl(`${base}/${encodeURIComponent(item.media_asset_id)}/file`); }
function playlistCardPreview(playlist) { const items = (playlist.preview_items || []).filter((item) => ['IMAGE', 'VIDEO'].includes(item.media_type)); if (!items.length) return `<div class="playlist-card-preview playlist-card-preview-empty">${icon('playlists')}<span>Nenhum conteúdo</span></div>`; const slides = items.map((item, index) => { const url = playlistAssetPreviewUrl(playlist, item); const name = item.original_filename || 'Conteúdo'; const media = item.media_type === 'IMAGE' ? `<img src="${escapeHtml(url)}" alt="${escapeHtml(name)}" loading="eager" fetchpriority="low" decoding="async">` : `<video class="playlist-card-video" muted preload="metadata" playsinline data-video-thumbnail aria-label="Miniatura de ${escapeHtml(name)}" src="${escapeHtml(url)}"></video>`; return `<div class="playlist-carousel-slide ${index === 0 ? 'is-active' : ''}" data-playlist-carousel-slide>${media}</div>`; }).join(''); return `<div class="playlist-card-preview" data-playlist-carousel aria-label="Prévia da playlist ${escapeHtml(playlist.name)}"><div class="playlist-card-carousel-track">${slides}</div><span class="playlist-carousel-counter" data-playlist-carousel-counter>1/${items.length}</span></div>`; }
function playlistCard(playlist) { const searchText = normalizeSearch([playlist.name, playlist.organization_name].filter(Boolean).join(' ')); const itemCount = Number(playlist.item_count || 0); return `<article class="playlist-card" data-playlist-card data-playlist-search="${escapeHtml(searchText)}"><div class="playlist-card-content">${playlistCardPreview(playlist)}<div class="playlist-card-info"><h3>${escapeHtml(playlist.name)}</h3><p>${itemCount} ${itemCount === 1 ? 'item' : 'itens'}${playlist.duration_seconds ? ` · ${escapeHtml(playlistDuration(playlist.duration_seconds))}` : ''}</p>${playlist.organization_name ? `<small class="playlist-card-owner">${escapeHtml(playlist.organization_name)}</small>` : ''}</div></div><div class="actions playlist-card-actions"><button class="btn btn-secondary icon-btn" data-action="playlist-edit" data-id="${escapeHtml(playlist.id)}" data-org-id="${escapeHtml(playlist.organization_id)}" title="Editar playlist" aria-label="Editar playlist">${icon('edit')}</button><button class="btn btn-ghost icon-btn" data-action="playlist-duplicate" data-id="${escapeHtml(playlist.id)}" data-org-id="${escapeHtml(playlist.organization_id)}" title="Copiar playlist" aria-label="Copiar playlist">${icon('copy')}</button><button class="btn btn-danger icon-btn" data-action="playlist-delete" data-id="${escapeHtml(playlist.id)}" data-org-id="${escapeHtml(playlist.organization_id)}" title="Excluir playlist" aria-label="Excluir playlist">${icon('trash')}</button></div></article>`; }
function playlistTable(playlists) { if (!playlists.length) return '<div class="empty"><strong>Nenhuma playlist criada ainda.</strong>Crie uma playlist para começar a programar os terminais.</div>'; return `<div class="playlist-card-list">${playlists.map(playlistCard).join('')}</div>`; }
function applyPlaylistSearch() { const input = document.querySelector('[data-playlist-search]'); if (!input) return; const query = normalizeSearch(input.value); const cards = [...document.querySelectorAll('[data-playlist-card]')]; let visible = 0; cards.forEach((card) => { const matches = !query || card.dataset.playlistSearch.includes(query); card.hidden = !matches; if (matches) visible += 1; }); const counter = document.querySelector('[data-playlist-count]'); if (counter) counter.textContent = `${visible} ${visible === 1 ? 'playlist' : 'playlists'}`; const empty = document.querySelector('[data-playlist-search-empty]'); if (empty) empty.classList.toggle('hidden', visible !== 0 || cards.length === 0); }
function applyPlaylistLibrarySearch(scope = document) { const root = scope.querySelector?.('[data-playlist-editor]') || scope; const input = root.querySelector?.('[data-playlist-library-search]'); const list = root.querySelector?.('.media-library'); if (!input || !list) return; const query = normalizeSearch(input.value); const type = ['IMAGE', 'VIDEO'].includes(state.playlistLibraryTypeFilter) ? state.playlistLibraryTypeFilter : 'ALL'; const sort = ['recent', 'oldest', 'largest', 'smallest'].includes(state.playlistLibrarySort) ? state.playlistLibrarySort : 'recent'; const rows = [...root.querySelectorAll('[data-playlist-library-asset]')]; rows.sort((left, right) => { if (sort === 'largest' || sort === 'smallest') { const sizeDelta = Number(right.dataset.assetSize || 0) - Number(left.dataset.assetSize || 0); return sort === 'largest' ? sizeDelta : -sizeDelta; } const dateDelta = String(right.dataset.assetCreatedAt || '').localeCompare(String(left.dataset.assetCreatedAt || '')); return sort === 'recent' ? dateDelta : -dateDelta; }); rows.forEach((row) => list.appendChild(row)); let visible = 0; rows.forEach((row) => { const assetType = String(row.dataset.assetType || '').toUpperCase(); const matches = (!query || row.dataset.playlistLibrarySearch.includes(query)) && (type === 'ALL' || assetType === type); row.hidden = !matches; if (matches) visible += 1; }); root.querySelectorAll('[data-playlist-library-type-filter]').forEach((button) => { const active = button.dataset.playlistLibraryTypeFilter === type; button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active)); }); const sortInput = root.querySelector('[data-playlist-library-sort]'); if (sortInput) sortInput.value = sort; const count = root.querySelector('[data-playlist-library-count]'); if (count) count.textContent = `${visible} ${visible === 1 ? 'mídia' : 'mídias'}`; const empty = root.querySelector('[data-playlist-library-search-empty]'); if (empty) empty.classList.toggle('hidden', visible !== 0 || rows.length === 0); }
function syncPlaylistLibrarySearch(scope = document) { const editor = scope.querySelector?.('[data-playlist-editor]'); const column = editor?.querySelector('.playlist-library-column'); const list = column?.querySelector('.media-library'); const heading = column?.querySelector('.playlist-section-heading'); if (!editor || !column || !list) return; let field = column.querySelector('[data-playlist-library-search-field]'); if (!field) { field = document.createElement('label'); field.className = 'playlist-library-search'; field.dataset.playlistLibrarySearchField = ''; field.innerHTML = '<span>Pesquisar arquivo</span><input type="search" data-playlist-library-search placeholder="Nome do arquivo" aria-label="Pesquisar arquivo">'; (heading || column).appendChild(field); } const input = field.querySelector('[data-playlist-library-search]'); if (input && input.value !== state.playlistLibrarySearch) input.value = state.playlistLibrarySearch; let filters = column.querySelector('[data-playlist-library-filters]'); if (!filters) { filters = document.createElement('div'); filters.className = 'playlist-library-filters'; filters.dataset.playlistLibraryFilters = ''; filters.innerHTML = '<div class="playlist-library-type-filters" role="group" aria-label="Filtrar por tipo"><button type="button" class="playlist-library-type-filter" data-action="playlist-library-type-filter" data-playlist-library-type-filter="ALL" aria-pressed="false">Todos</button><button type="button" class="playlist-library-type-filter" data-action="playlist-library-type-filter" data-playlist-library-type-filter="IMAGE" aria-pressed="false">Imagens</button><button type="button" class="playlist-library-type-filter" data-action="playlist-library-type-filter" data-playlist-library-type-filter="VIDEO" aria-pressed="false">Vídeos</button></div><label class="playlist-library-sort"><span>Ordenar</span><select data-playlist-library-sort aria-label="Ordenar arquivos"><option value="recent">Mais recentes</option><option value="oldest">Mais antigos</option><option value="largest">Maior tamanho</option><option value="smallest">Menor tamanho</option></select></label>'; column.insertBefore(filters, list); } editor.querySelectorAll('[data-playlist-library-asset]').forEach((row) => { const meta = state.playlistLibraryAssetMeta.get(row.dataset.assetId); if (meta) row.dataset.assetCreatedAt = meta.createdAt; row.dataset.playlistLibrarySearch = normalizeSearch(row.dataset.assetName || row.querySelector('strong')?.textContent || ''); }); let empty = column.querySelector('[data-playlist-library-search-empty]'); if (!empty) { empty = document.createElement('div'); empty.className = 'empty playlist-library-search-empty hidden'; empty.dataset.playlistLibrarySearchEmpty = ''; empty.textContent = 'Nenhum arquivo encontrado.'; list.after(empty); } applyPlaylistLibrarySearch(editor); }
function applyPlaylistItemSearch(scope = document) { const root = scope.querySelector?.('[data-playlist-editor]') || scope; const input = root.querySelector?.('[data-playlist-item-search]'); const list = root.querySelector?.('[data-playlist-items]'); if (!input || !list) return; const query = normalizeSearch(input.value); const rows = [...list.children].filter((row) => row.matches('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]')); let visible = 0; rows.forEach((row) => { const matches = !query || normalizeSearch(row.dataset.playlistSearch || row.textContent || '').includes(query); row.hidden = !matches; if (matches) visible += 1; }); const count = root.querySelector('[data-playlist-item-count]'); if (count) count.textContent = query ? `${visible} de ${rows.length} itens` : `${rows.length} ${rows.length === 1 ? 'item' : 'itens'}`; const empty = root.querySelector('[data-playlist-item-search-empty]'); if (empty) empty.classList.toggle('hidden', !query || visible !== 0 || rows.length === 0); }
function syncPlaylistItemSearch(scope = document) { const editor = scope.querySelector?.('[data-playlist-editor]'); const input = editor?.querySelector('[data-playlist-item-search]'); if (!editor || !input) return; if (input.value !== state.playlistItemSearch) input.value = state.playlistItemSearch; applyPlaylistItemSearch(editor); }
function applyGoogleDriveSearch(scope = document) { const root = scope.querySelector?.('[data-google-drive-view], [data-google-drive-context-body]') || scope; const input = root.querySelector?.('[data-google-drive-search]'); const list = root.querySelector?.('.google-drive-source-list'); if (!input || !list) return; const query = normalizeSearch(input.value); const rows = [...list.querySelectorAll('[data-google-drive-source]')]; let visible = 0; rows.forEach((row) => { const text = normalizeSearch(row.dataset.googleDriveSearchText || row.querySelector('.google-drive-source-summary-main strong')?.textContent || ''); const matches = !query || text.includes(query); row.hidden = !matches; if (matches) visible += 1; }); const count = root.querySelector('[data-google-drive-source-count]'); if (count) count.textContent = query ? `${visible} de ${rows.length} pastas` : `${rows.length} pasta${rows.length === 1 ? '' : 's'}`; const empty = root.querySelector('[data-google-drive-search-empty]'); if (empty) empty.classList.toggle('hidden', !query || visible !== 0 || rows.length === 0); }
function isAudioMediaCard(card) { const mime = String(card.dataset.assetMime || '').toLowerCase(); const name = String(card.dataset.assetName || ''); return mime.startsWith('audio/') || /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|wma|aiff?)$/i.test(name); }
function applyMediaLibraryFilters(scope = document) { const panel = scope.querySelector?.('[data-media-library-panel]') || scope; const input = panel.querySelector?.('[data-media-library-search]'); if (!input) return; const query = normalizeSearch(input.value); const type = ['IMAGE', 'VIDEO', 'AUDIO'].includes(state.mediaTypeFilter) ? state.mediaTypeFilter : 'ALL'; const cards = [...panel.querySelectorAll('[data-media-library-asset]')]; let visible = 0; cards.forEach((card) => { const assetType = String(card.dataset.assetType || '').toUpperCase(); const matchesType = type === 'ALL' || assetType === type || (type === 'AUDIO' && isAudioMediaCard(card)); const matches = (!query || normalizeSearch(card.dataset.assetName || '').includes(query)) && matchesType; card.hidden = !matches; if (matches) visible += 1; }); panel.querySelectorAll('[data-media-type-filter]').forEach((button) => { const active = button.dataset.mediaTypeFilter === type; button.classList.toggle('active', active); button.setAttribute('aria-pressed', active ? 'true' : 'false'); }); const count = panel.querySelector('[data-media-library-count]'); if (count) count.textContent = `${visible} ${visible === 1 ? 'mídia' : 'mídias'}`; const empty = panel.querySelector('[data-media-library-filter-empty]'); if (empty) empty.hidden = visible !== 0 || cards.length === 0; }
function syncMediaLibraryFilters(scope = document) { const panel = scope.querySelector?.('[data-media-library-panel]') || scope; const input = panel.querySelector?.('[data-media-library-search]'); if (!input) return; if (input.value !== state.mediaSearch) input.value = state.mediaSearch; applyMediaLibraryFilters(panel); }
const applyMediaLibraryFiltersBeforeVisibleCount = applyMediaLibraryFilters;
applyMediaLibraryFilters = function applyMediaLibraryFiltersWithVisibleCount(scope = document) {
  const panel = scope.querySelector?.('[data-media-library-panel]') || scope;
  applyMediaLibraryFiltersBeforeVisibleCount(panel);
  const count = panel.querySelector('.media-library-panel .panel-header small');
  if (!count) return;
  const visible = [...panel.querySelectorAll('[data-media-library-asset]')].filter((card) => !card.hidden).length;
  count.textContent = `${visible} ${visible === 1 ? 'mídia' : 'mídias'}`;
};
function bindPlaylistCarousels(scope = document) { bindVideoThumbnails(scope); scope.querySelectorAll('[data-playlist-carousel]').forEach((carousel) => { if (carousel.dataset.carouselBound) return; carousel.dataset.carouselBound = '1'; const slides = [...carousel.querySelectorAll('[data-playlist-carousel-slide]')]; const counter = carousel.querySelector('[data-playlist-carousel-counter]'); let active = 0; const show = (index) => { active = (index + slides.length) % slides.length; slides.forEach((slide, slideIndex) => slide.classList.toggle('is-active', slideIndex === active)); if (counter) counter.textContent = `${active + 1}/${slides.length}`; }; show(0); if (slides.length < 2) return; const timer = window.setInterval(() => { if (!document.body.contains(carousel)) return window.clearInterval(timer); show(active + 1); }, 1000); }); }
function playlistTargetOrg() { return state.user.role === 'SUPER_ADMIN' ? state.playlistOrganizationId : state.user.organizationId; }
function syncPlaylistEditorHeaderActions(scope = document) {
  const editor = scope.querySelector('[data-playlist-editor]');
  const header = editor?.previousElementSibling?.classList.contains('view-header') ? editor.previousElementSibling : null;
  const save = header?.querySelector('[data-action="playlist-save"]') || editor?.querySelector('[data-action="playlist-save"]');
  const sourceTabs = scope.querySelector('[aria-label="Navegação e fontes de conteúdo da playlist"]');
  if (!header || !editor || !save || !sourceTabs) return;
  header.querySelector('.detail-title p')?.remove();
  save.className = 'btn btn-primary playlist-save-header-action';
  save.type = 'button';
  save.title = 'Salvar playlist';
  save.setAttribute('aria-label', 'Salvar playlist');
  save.innerHTML = `${icon('save')}<span>Salvar playlist</span>`;
  const back = header.querySelector('[data-action="playlist-back"]');
  let headerActions = header.querySelector('.playlist-editor-header-actions');
  if (!headerActions) {
    headerActions = document.createElement('div');
    headerActions.className = 'playlist-editor-header-actions';
    header.append(headerActions);
  }
  if (back) headerActions.append(back);
  headerActions.append(save);
  if (sourceTabs.parentElement !== editor) editor.insertBefore(sourceTabs, editor.firstElementChild);

  const nameField = editor.querySelector('.playlist-name-field');
  if (!nameField) return;
  let toolbar = editor.querySelector('.playlist-toolbar-row');
  if (!toolbar) {
    toolbar = document.createElement('div');
    toolbar.className = 'playlist-toolbar-row';
    nameField.insertAdjacentElement('afterend', toolbar);
  } else if (nameField.nextElementSibling !== toolbar) {
    nameField.insertAdjacentElement('afterend', toolbar);
  }
}
const playlistEditorHeaderObserver = new MutationObserver(() => syncPlaylistEditorHeaderActions(document.getElementById('content')));
playlistEditorHeaderObserver.observe(document.getElementById('content'), { childList: true });
function playlistBase(orgId = playlistTargetOrg()) { return state.user.role === 'SUPER_ADMIN' && orgId ? `/api/organizations/${encodeURIComponent(orgId)}` : state.user.role === 'SUPER_ADMIN' ? '/api/admin' : '/api/org'; }
function flightBoardCard(title, description, emptyTitle, modifier = '') { return `<article class="flight-board-card ${modifier}"><div class="flight-board-card-header">${icon('flights')}<div><h3>${title}</h3><p>${description}</p></div></div><div class="empty"><strong>${emptyTitle}</strong>Selecione um aeroporto para acompanhar os voos.</div></article>`; }
function loadProgrammingPlaceholder(section) { const content = { news: { title: 'Notícias', description: 'Configure as notícias que serão exibidas nos terminais.', message: 'A área de notícias está pronta para receber sua configuração.' }, weather: { title: 'Previsão do tempo', description: 'Configure a previsão do tempo que será exibida nos terminais.', message: 'A área de previsão do tempo está pronta para receber sua configuração.' }, youtube: { title: 'YouTube', description: 'Configure conteúdos do YouTube para os terminais.', message: 'A área do YouTube está pronta para receber sua configuração.' }, drive: { title: 'Google Drive', description: 'Configure arquivos do Google Drive para os terminais.', message: 'A área do Google Drive está pronta para receber sua configuração.' }, music: { title: 'Música', description: 'Configure conteúdos musicais para os terminais.', message: 'A área de música está pronta para receber sua configuração.' }, tiktok: { title: 'TikTok', description: 'Configure conteúdos do TikTok para os terminais.', message: 'A área do TikTok está pronta para receber sua configuração.' }, flights: { title: 'Voos', description: 'Configure as chegadas e partidas aéreas dos terminais.' }, championships: { title: 'Campeonatos', description: 'Configure os campeonatos que serão exibidos nos terminais.', message: 'A área de campeonatos está pronta para receber sua configuração.' }, clock: { title: 'Hora certa', description: 'Configure a hora certa que será exibida nos terminais.', message: 'A área de hora certa está pronta para receber sua configuração.' } }[section]; if (!content) return loadPlaylists(); if (section === 'flights') return `<div class="view-header"><div><h2>${content.title}</h2><p>${content.description}</p></div></div><section class="panel flight-module-panel"><div class="panel-header"><div><h3>Movimentação aérea</h3><small>Chegadas e partidas aéreas</small></div></div><div class="flight-module-grid">${flightBoardCard('Chegadas', 'Voos previstos para pousar', 'Nenhuma chegada configurada', 'flight-board-card-arrivals')}${flightBoardCard('Partidas', 'Voos previstos para decolar', 'Nenhuma partida configurada', 'flight-board-card-departures')}</div></section>`; return `<div class="view-header"><div><h2>${content.title}</h2><p>${content.description}</p></div></div><section class="panel"><div class="empty"><strong>${content.title}</strong>${content.message}</div></section>`; }
async function loadPlaylists() { const scopedOrganizationId = state.user.role === 'SUPER_ADMIN' ? (state.organizationId || state.playlistOrganizationId || '') : ''; const playlistsPath = state.user.role === 'SUPER_ADMIN' ? `/api/admin/playlists${scopedOrganizationId ? `?organizationId=${encodeURIComponent(scopedOrganizationId)}` : ''}` : '/api/org/playlists'; const data = await requestCached(playlistsPath); preloadPlaylistPreviewImages(data.playlists || []); return `<div class="view-header playlist-view-header"><div><h2>Playlists</h2><p>Conteúdo e programação dos terminais</p></div><div class="view-actions"><button class="btn btn-primary playlist-editor-header-action" data-action="playlist-new">${icon('plus')}<span>Nova playlist</span></button></div></div><div class="playlist-search-row"><label class="playlist-search-field"><span>Pesquisar playlist</span><input type="search" data-playlist-search value="${escapeHtml(state.playlistSearch)}" placeholder="Nome da playlist" aria-label="Pesquisar playlist"></label></div><section class="panel playlist-list-panel"><div class="panel-header"><div><h3>Playlists</h3><small data-playlist-count>${data.playlists.length} ${data.playlists.length === 1 ? 'playlist' : 'playlists'}</small></div></div>${playlistTable(data.playlists)}<div class="empty playlist-search-empty hidden" data-playlist-search-empty>Nenhuma playlist encontrada para essa busca.</div></section>`; }
async function libraryOrganizationContext() {
  if (state.user.role !== 'SUPER_ADMIN') return { orgId: state.user.organizationId, customers: [] };
  const customers = (await requestCached('/api/admin/customers')).customers || [];
  const selected = state.organizationId || state.playlistOrganizationId || 'all';
  state.playlistOrganizationId = selected;
  return { orgId: selected, customers };
}
function mediaFileFormat(asset) {
  const mime = String(asset.mime_type || '').toLowerCase();
  const extension = String(asset.original_filename || '').split('.').pop();
  return (mime === 'video/mp4' ? 'MP4' : extension || mime.split('/').pop() || asset.media_type || 'Arquivo').toUpperCase();
}
function mediaFileSize(asset) {
  const bytes = Number(asset.size_bytes || 0);
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
function mediaFileResolution(asset) { return asset.width && asset.height ? `${asset.width} × ${asset.height}` : '—'; }
function mediaAssetsNewestFirst(assets, sort = 'recent') {
  const direction = sort === 'oldest' ? 1 : -1;
  return [...(assets || [])].sort((left, right) => {
    const leftTime = Date.parse(left.created_at || '') || 0;
    const rightTime = Date.parse(right.created_at || '') || 0;
    return (leftTime - rightTime) * direction || String(left.id || '').localeCompare(String(right.id || '')) * direction;
  });
}
function sortMediaLibraryCards(scope = document, sort = state.mediaLibrarySort) {
  const grid = scope.querySelector?.('.media-library-grid');
  if (!grid) return;
  const direction = sort === 'oldest' ? 1 : -1;
  [...grid.querySelectorAll('[data-media-library-asset]')].sort((left, right) => {
    const leftTime = Date.parse(left.dataset.assetCreatedAt || '') || 0;
    const rightTime = Date.parse(right.dataset.assetCreatedAt || '') || 0;
    return (leftTime - rightTime) * direction || String(left.dataset.assetId || '').localeCompare(String(right.dataset.assetId || '')) * direction;
  }).forEach((card) => grid.appendChild(card));
}
function mediaFolderEntry(folder, orgId, allOrganizations = false) {
  const root = !folder.id;
  const active = (root && !state.mediaFolderId) || (!root && folder.id === state.mediaFolderId);
  const folderOrgId = folder.organization_id || (allOrganizations ? '' : orgId);
  const label = root ? 'Todos os arquivos' : folder.name;
  const count = root ? '' : `<small>${Number(folder.asset_count || 0)}</small>`;
  const owner = allOrganizations && folder.organization_name ? `<small class="media-folder-owner">${escapeHtml(folder.organization_name)}</small>` : '';
  const controls = !root && active ? `<span class="media-folder-actions"><button class="icon-btn folder-action-button" data-action="media-folder-edit" data-folder-id="${escapeHtml(folder.id)}" data-folder-org-id="${escapeHtml(folderOrgId)}" data-folder-name="${escapeHtml(folder.name)}" title="Editar pasta" aria-label="Editar pasta">${icon('edit')}</button><button class="icon-btn folder-action-button folder-delete-button" data-action="media-folder-delete" data-folder-id="${escapeHtml(folder.id)}" data-folder-org-id="${escapeHtml(folderOrgId)}" data-folder-name="${escapeHtml(folder.name)}" data-folder-count="${Number(folder.asset_count || 0)}" title="Excluir pasta" aria-label="Excluir pasta">${icon('trash')}</button></span>` : '';
  return `<div class="media-folder-entry folder-chip-drop ${active ? 'active' : ''}" data-media-folder-drop data-folder-id="${escapeHtml(folder.id || '')}" data-folder-org-id="${escapeHtml(folderOrgId)}" title="${root ? 'Arquivos sem pasta' : 'Abrir pasta'}"><button class="folder-chip-main" data-action="media-folder-select" data-folder-id="${escapeHtml(folder.id || '')}">${icon(active && !root ? 'folderOpen' : 'folder')}<span>${escapeHtml(label)}</span>${count}${owner}</button>${controls}</div>`;
}
function mediaLibraryCard(asset, base, showOrganization = false, assetIndex = 0) {
  const url = asset.url || `${base}/media/${encodeURIComponent(asset.id)}/file`;
  const thumbnailUrl = asset.thumbnail_url || url;
  const organizationId = asset.organization_id || '';
  const createdAt = asset.created_at || '';
  return `<article class="media-library-card" draggable="true" data-media-library-asset data-asset-id="${escapeHtml(asset.id)}" data-asset-org-id="${escapeHtml(organizationId)}" data-asset-type="${escapeHtml(asset.media_type)}" data-asset-name="${escapeHtml(asset.original_filename)}" data-asset-created-at="${escapeHtml(createdAt)}" data-asset-mime="${escapeHtml(asset.mime_type || '')}" data-asset-size="${Number(asset.size_bytes || 0)}" data-asset-width="${Number(asset.width || 0)}" data-asset-height="${Number(asset.height || 0)}" title="Arraste para uma pasta ou playlist"><div class="media-library-card-preview">${mediaPreviewButton(url, asset.media_type, asset.original_filename, thumbnailUrl, { eager: assetIndex < 8 })}</div><div class="media-library-card-body"><strong title="${escapeHtml(asset.original_filename)}">${escapeHtml(asset.original_filename)}</strong>${showOrganization && asset.organization_name ? `<small class="media-file-meta"><span class="media-meta-label">Empresa</span> ${escapeHtml(asset.organization_name)}</small>` : ''}<small class="media-file-meta"><span class="media-meta-label">${escapeHtml(mediaFileFormat(asset))}</span> · ${escapeHtml(mediaFileSize(asset))}</small><small class="media-file-meta"><span class="media-meta-label">Resolução</span> ${escapeHtml(mediaFileResolution(asset))}</small><small class="media-file-meta media-file-added"><span class="media-meta-label">Adicionado</span> <time datetime="${escapeHtml(createdAt)}">${escapeHtml(createdAt ? date(createdAt) : '—')}</time></small><div class="media-library-card-actions"><button class="btn btn-primary icon-btn media-add-button" type="button" data-action="media-add-to-playlist" data-asset-id="${escapeHtml(asset.id)}" data-org-id="${escapeHtml(organizationId)}" title="Adicionar esta mídia a uma playlist" aria-label="Adicionar esta mídia a uma playlist">${icon('plus')}</button><button class="btn btn-ghost icon-btn media-edit-button" type="button" data-action="media-rename" title="Editar arquivo" aria-label="Editar arquivo"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m4 20 4.5-1 9.8-9.8a2.1 2.1 0 0 0-3-3L5.5 16 4 20Z"/></svg></button><button class="btn btn-secondary icon-btn media-duplicate-button" type="button" data-action="media-duplicate" data-asset-id="${escapeHtml(asset.id)}" data-org-id="${escapeHtml(organizationId)}" title="Duplicar arquivo" aria-label="Duplicar arquivo">${icon('copy')}</button><button class="btn btn-danger icon-btn media-delete-button" type="button" data-action="media-delete" data-asset-id="${escapeHtml(asset.id)}" data-org-id="${escapeHtml(organizationId)}" data-asset-name="${escapeHtml(asset.original_filename)}" data-playlist-references="${Number(asset.playlist_references || 0)}" title="Excluir arquivo da biblioteca" aria-label="Excluir arquivo da biblioteca">${icon('trash')}</button></div></div></article>`;
}
function mediaDeleteConfirmation(name, references) {
  const lang = currentLanguage();
  if (lang === 'en') return `Delete "${name}" from the library?${references ? `\n\nIt is in ${references} playlist${references === 1 ? '' : 's'} and will also be removed from it${references === 1 ? '' : 'them'}.` : ''}`;
  if (lang === 'es') return `¿Eliminar "${name}" de la biblioteca?${references ? `\n\nEstá en ${references} playlist${references === 1 ? '' : 's'} y también se eliminará de ella${references === 1 ? '' : 's'}.` : ''}`;
  return `Excluir "${name}" da biblioteca?${references ? `\n\nEle está em ${references} playlist${references === 1 ? '' : 's'} e também será removido dela${references === 1 ? '' : 's'}.` : ''}`;
}
function openMediaFolderEdit(target) {
  const folderId = target.dataset.folderId;
  const orgId = target.dataset.folderOrgId || playlistTargetOrg();
  if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) { toast('Selecione uma empresa para editar a pasta.', true); return; }
  const base = mediaOrganizationBase(orgId);
  openModal('Editar pasta', `<div class="field"><label>Nome da pasta</label><input name="name" required maxlength="120" value="${escapeHtml(target.dataset.folderName || '')}"></div>`, 'Salvar pasta', async (form) => { await request(`${base}/media/folders/${encodeURIComponent(folderId)}`, { method: 'PATCH', body: JSON.stringify({ name: form.get('name') }) }); toast('Pasta atualizada.'); });
}
function openMediaAssetRename(target) {
  const card = target.closest('[data-media-library-asset], [data-playlist-library-asset]');
  const assetId = target.dataset.assetId || card?.dataset.assetId;
  const orgId = target.dataset.orgId || card?.dataset.assetOrgId || playlistTargetOrg();
  if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) { toast('Selecione uma empresa para renomear o arquivo.', true); return; }
  const base = mediaOrganizationBase(orgId);
  openModal('Editar nome do arquivo', `<div class="field"><label>Nome do arquivo</label><input name="name" required maxlength="240" value="${escapeHtml(target.dataset.assetName || card?.dataset.assetName || '')}" autofocus></div>`, 'Salvar nome', async (form) => {
    const name = String(form.get('name') || '').trim();
    const result = await request(`${base}/media/${encodeURIComponent(assetId)}`, { method: 'PATCH', body: JSON.stringify({ name }) });
    const savedName = result.asset?.original_filename || name;
    const row = [...document.querySelectorAll('[data-playlist-library-asset]')].find((candidate) => candidate.dataset.assetId === assetId);
    if (row) {
      row.dataset.assetName = savedName;
      row.dataset.playlistLibrarySearch = normalizeSearch(savedName);
      const label = row.querySelector('.media-library-row-copy strong');
      if (label) label.textContent = label.title = savedName;
      row.querySelectorAll('[data-asset-name]').forEach((button) => { button.dataset.assetName = savedName; });
      row.querySelector('[data-media-name]')?.setAttribute('data-media-name', savedName);
    }
    document.querySelectorAll('[data-playlist-item][data-media-id]').forEach((item) => {
      if (item.dataset.mediaId !== assetId) return;
      const label = item.querySelector('.playlist-item-main strong');
      if (label) label.textContent = label.title = savedName;
      item.querySelectorAll('[data-media-name]').forEach((preview) => preview.dataset.mediaName = savedName);
    });
    if (card) {
      card.dataset.assetName = savedName;
      const title = card.querySelector('.media-library-card-body > strong');
      if (title) title.textContent = title.title = savedName;
      card.querySelectorAll('[data-asset-name]').forEach((button) => { button.dataset.assetName = savedName; });
    }
    document.getElementById('modalRoot').innerHTML = '';
    toast('Nome do arquivo atualizado.');
    return false;
  });
}
async function deleteMediaFolderFromLibrary(target) {
  const folderId = target.dataset.folderId;
  const orgId = target.dataset.folderOrgId || playlistTargetOrg();
  if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) { toast('Selecione uma empresa para excluir a pasta.', true); return; }
  const assetCount = Number(target.dataset.folderCount || 0);
  const message = `Excluir a pasta "${target.dataset.folderName || 'esta pasta'}"?${assetCount ? `\n\nOs ${assetCount} arquivo${assetCount === 1 ? '' : 's'} serão mantidos e voltarão para Todos os arquivos.` : ''}`;
  if (!confirm(message)) return;
  const base = mediaOrganizationBase(orgId);
  await request(`${base}/media/folders/${encodeURIComponent(folderId)}`, { method: 'DELETE' });
  if (state.mediaFolderId === folderId) state.mediaFolderId = '';
  toast('Pasta excluída.');
  await renderView();
}
const MEDIA_LIBRARY_ACCEPT = '';
async function loadMediaLibrary() {
  const { orgId, customers } = await libraryOrganizationContext();
  if (!orgId) return `<div class="view-header"><div><h2>Biblioteca</h2><p>Imagens, vídeos e conteúdos especiais da empresa.</p></div></div><section class="panel"><div class="empty">Nenhuma organização disponível.</div></section>`;
  const allOrganizations = orgId === 'all'; const base = allOrganizations ? '/api/admin' : playlistBase(orgId); const folderQuery = state.mediaFolderId ? `?folderId=${encodeURIComponent(state.mediaFolderId)}` : '';
  const [folderData, mediaData] = await Promise.all([requestCached(allOrganizations ? '/api/admin/media/folders' : `${base}/media/folders`), requestCached(allOrganizations ? `/api/admin/media${folderQuery}` : `${base}/media${folderQuery}`)]);
  const folders = folderData.folders || []; const assets = mediaAssetsNewestFirst(mediaData.assets || [], state.mediaLibrarySort).map((asset) => ({ ...asset, url: asset.url || `${base}/media/${encodeURIComponent(asset.id)}/file` }));
  void preloadMediaLibraryThumbnails(assets);
  const scopedChildOption = !allOrganizations && state.organizationId && !customers.some((customer) => `customer-${customer.id}` === orgId) ? `<option value="${escapeHtml(orgId)}" selected>${escapeHtml(state.organizationName || 'Empresa selecionada')}</option>` : '';
  const organizationPicker = state.user.role === 'SUPER_ADMIN' ? `<select class="media-library-organization" data-media-organization aria-label="Organização"><option value="all" ${allOrganizations ? 'selected' : ''}>Todas as empresas</option>${scopedChildOption}${customers.map((customer) => `<option value="customer-${escapeHtml(customer.id)}" ${`customer-${customer.id}` === orgId ? 'selected' : ''}>${escapeHtml(customer.name)}</option>`).join('')}</select>` : '';
  const uploadButton = `<button class="btn btn-primary icon-btn media-library-upload-button" type="button" data-action="media-open-upload" title="${allOrganizations ? 'Selecione uma empresa para enviar arquivos.' : 'Enviar arquivos'}" aria-label="Enviar arquivos" ${allOrganizations ? 'disabled' : ''}>${icon('upload')}</button><input type="file" data-media-library-upload data-org-id="${escapeHtml(orgId)}" accept="${MEDIA_LIBRARY_ACCEPT}" multiple hidden>`;
  const folderChips = folders.map((folder) => mediaFolderEntry(folder, orgId, allOrganizations)).join('');
  const viewModeButtons = [['large', 'Ícones grandes'], ['small', 'Ícones pequenos'], ['list', 'Lista']].map(([mode, label]) => `<button class="media-view-mode ${state.mediaViewMode === mode ? 'active' : ''}" data-action="media-view-mode" data-mode="${mode}">${label}</button>`).join('');
  return `<div class="view-header"><div><h2>Biblioteca</h2><p>Imagens, vídeos e conteúdos especiais da empresa.</p></div></div><section class="panel media-library-panel" data-media-library-dropzone><div class="panel-header"><div><h3>Biblioteca de mídias</h3><small>${assets.length} arquivos</small></div><div class="media-library-panel-tools">${organizationPicker}${uploadButton}<button class="btn btn-secondary icon-btn media-new-folder-button" data-action="media-create-folder" title="Nova pasta" aria-label="Nova pasta">${icon('folder')}</button><button class="btn btn-danger icon-btn media-clear-files-button" data-action="media-clear-files" data-org-id="${escapeHtml(orgId)}" title="Esvaziar arquivos" aria-label="Esvaziar arquivos">${icon('trash')}</button></div></div><div class="media-folder-bar">${folderChips}</div><div class="media-library-toolbar"><span class="muted-copy">Arraste qualquer arquivo para esta biblioteca ou para uma pasta.</span><div class="media-view-modes" role="group" aria-label="Modo de visualização">${viewModeButtons}</div></div>${assets.length ? `<div class="media-library-grid media-view-${state.mediaViewMode}">${assets.map((asset, assetIndex) => mediaLibraryCard(asset, base, allOrganizations, assetIndex)).join('')}</div>` : '<div class="empty">Envie imagens e vídeos ou arraste os arquivos para esta área.</div>'}</section>`;
}
const driveImagePreloadCache = new Map();
function preloadDriveImage(url, priority = 'low') {
  const rawUrl = String(url || '');
  const normalizedUrl = rawUrl.includes('tab=') ? rawUrl : tabUrl(rawUrl);
  if (!normalizedUrl || typeof Image === 'undefined') return Promise.resolve(false);
  const cached = driveImagePreloadCache.get(normalizedUrl);
  if (cached) return cached;
  const image = new Image();
  image.decoding = 'async';
  try { image.fetchPriority = priority; } catch (_) {}
  const promise = new Promise((resolve) => {
    image.addEventListener('load', () => resolve(true), { once: true });
    image.addEventListener('error', () => { driveImagePreloadCache.delete(normalizedUrl); resolve(false); }, { once: true });
  });
  driveImagePreloadCache.set(normalizedUrl, promise);
  image.src = normalizedUrl;
  return promise;
}
function preloadTecRedesDriveThumbnails(sources) {
  let index = 0;
  (sources || []).forEach((source) => (source.files || []).forEach((file) => {
    if (file.media_type !== 'IMAGE') return;
    void preloadDriveImage(file.thumbnail_url || file.url, index++ < (sources || []).length ? 'high' : 'low');
  }));
}
function preloadPlaylistLibraryThumbnails(assets) {
  let imageIndex = 0;
  (assets || []).forEach((asset) => {
    if (asset.media_type !== 'IMAGE') return;
    const url = asset.thumbnail_url || asset.url;
    if (!url) return;
    if (imageIndex++ < 16) void preloadDriveImage(url, 'high');
  });
}
function preloadMediaLibraryThumbnails(assets) {
  const entries = [];
  const critical = [];
  (assets || []).forEach((asset) => {
    if (asset.media_type !== 'IMAGE') return;
    const thumbnailUrl = asset.thumbnail_url || asset.url;
    if (!thumbnailUrl || entries.length >= 64) return;
    entries.push({ thumbnailUrl, fullUrl: asset.url || thumbnailUrl });
  });
  const criticalCount = Math.min(8, entries.length);
  if (!criticalCount) return Promise.resolve([]);
  let cursor = 0;
  let criticalCompleted = 0;
  let resolveCritical;
  const criticalReady = new Promise((resolve) => { resolveCritical = resolve; });
  const worker = async () => {
    while (cursor < entries.length) {
      const index = cursor++;
      const entry = entries[index];
      let loaded = await preloadDriveImage(entry.thumbnailUrl, index < criticalCount ? 'high' : 'low');
      if (!loaded && entry.fullUrl && entry.fullUrl !== entry.thumbnailUrl) loaded = await preloadDriveImage(entry.fullUrl, 'low');
      if (index < criticalCount) {
        critical[index] = loaded;
        criticalCompleted += 1;
        if (criticalCompleted === criticalCount) resolveCritical(critical);
      }
    }
  };
  const workerCount = Math.min(3, entries.length);
  void Promise.all(Array.from({ length: workerCount }, () => worker())).catch(() => {});
  return criticalReady;
}
function preloadPlaylistPreviewImages(playlists) {
  (playlists || []).forEach((playlist) => {
    (playlist.preview_items || []).forEach((item) => {
      if (item.media_type !== 'IMAGE') return;
      const url = playlistAssetPreviewUrl(playlist, item);
      if (url) void preloadDriveImage(url, 'low');
    });
  });
}
function mediaPreviewButton(url, mediaType, name, thumbnailUrl = url, options = {}) {
  url = tabUrl(url);
  thumbnailUrl = tabUrl(thumbnailUrl);
  if (mediaType === 'FILE') return '<a class="media-preview-trigger media-generic-file" href="' + escapeHtml(url) + '" target="_blank" rel="noopener" title="Abrir arquivo"><span class="media-thumb"><span class="media-thumb-file-icon">' + icon('reports') + '</span></span></a>';
  const image = mediaType === 'IMAGE';
  const preview = image
    ? `<img src="${escapeHtml(thumbnailUrl)}" alt="${escapeHtml(name)}" loading="${options.eager ? 'eager' : 'lazy'}"${options.eager ? ' fetchpriority="high"' : ''} decoding="async" data-media-thumbnail-image data-media-full-url="${escapeHtml(url)}">`
    : `<video class="media-thumb-video" muted preload="metadata" playsinline data-video-thumbnail aria-label="Miniatura de ${escapeHtml(name)}" src="${escapeHtml(url)}"></video><span class="media-thumb-play">${icon('play')}</span>`;
  return `<button class="media-preview-trigger${options.drive ? ' drive-preview-trigger' : ''}" type="button" title="${image ? 'Ampliar imagem' : 'Pré-visualizar vídeo'}" data-action="playlist-preview-asset" data-media-url="${escapeHtml(url)}" data-media-thumbnail="${image ? escapeHtml(thumbnailUrl) : ''}" data-media-type="${escapeHtml(mediaType)}" data-media-name="${escapeHtml(name)}"${options.drive ? ' data-drive-preview-target' : ''}><span class="media-thumb${image ? '' : ' media-thumb-video-wrap'}">${preview}</span></button>`;
}
function bindImageThumbnails(scope = document) {
  scope.querySelectorAll('[data-media-thumbnail-image]').forEach((image) => {
    if (image.dataset.thumbnailBound) return;
    image.dataset.thumbnailBound = '1';
    image.addEventListener('error', () => {
      if (!image.dataset.thumbnailFullRetried && image.dataset.mediaFullUrl) {
        image.dataset.thumbnailFullRetried = '1';
        image.src = tabUrl(image.dataset.mediaFullUrl);
        return;
      }
      if (!image.dataset.thumbnailRetried) {
        image.dataset.thumbnailRetried = '1';
        window.setTimeout(() => {
          if (!document.body.contains(image)) return;
          const separator = image.src.includes('?') ? '&' : '?';
          image.src = `${image.src}${separator}retry=1`;
        }, 350);
        return;
      }
      const fallback = document.createElement('span');
      fallback.className = 'media-thumb-fallback';
      fallback.textContent = 'Prévia indisponível';
      image.replaceWith(fallback);
    });
  });
}
function bindVideoThumbnails(scope = document) {
  scope.querySelectorAll('[data-video-thumbnail]').forEach((video) => {
    if (video.dataset.thumbnailState) return;
    video.dataset.thumbnailState = 'loading';
    video.preload = 'none';
    const isNearlyBlackFrame = (canvas) => {
      try {
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) return false;
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        let totalLuminance = 0, visiblePixels = 0, sampledPixels = 0;
        const step = Math.max(4, Math.floor(Math.max(canvas.width, canvas.height) / 120));
        for (let y = 0; y < canvas.height; y += step) {
          for (let x = 0; x < canvas.width; x += step) {
            const offset = (y * canvas.width + x) * 4;
            const luminance = pixels[offset] * .2126 + pixels[offset + 1] * .7152 + pixels[offset + 2] * .0722;
            sampledPixels += 1;
            totalLuminance += luminance;
            if (luminance > 30) visiblePixels += 1;
          }
        }
        if (!sampledPixels) return false;
        return totalLuminance / sampledPixels < 24 && visiblePixels / sampledPixels < .12;
      } catch (_) { return false; }
    };
    const fallbackTime = () => {
      const duration = Number(video.duration);
      if (!Number.isFinite(duration) || duration <= .2) return 1;
      return Math.min(Math.max(duration * .15, .5), 2, Math.max(.1, duration - .05));
    };
    const seekTo = (time, onSeeked) => {
      if (video.dataset.thumbnailState !== 'loading') return;
      let settled = false;
      const captureOnce = () => {
        if (settled) return;
        settled = true;
        onSeeked();
      };
      video.addEventListener('seeked', captureOnce, { once: true });
      try {
        video.currentTime = Math.max(0, Number(time) || 0);
        window.requestAnimationFrame(() => {
          if (video.readyState >= 2 && Math.abs(video.currentTime - Number(time || 0)) < .05) captureOnce();
        });
      } catch (_) { captureOnce(); }
    };
    const capture = () => {
      if (video.dataset.thumbnailState !== 'loading' || !document.body.contains(video)) return;
      if (!video.videoWidth || !video.videoHeight) {
        const attempts = Number(video.dataset.thumbnailCaptureAttempts || 0) + 1;
        video.dataset.thumbnailCaptureAttempts = String(attempts);
        if (attempts < 25) window.setTimeout(capture, 80);
        return;
      }
      try {
        const maxWidth = 320;
        const scale = Math.min(1, maxWidth / video.videoWidth);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        if (!video.dataset.thumbnailFallbackAttempted && isNearlyBlackFrame(canvas)) {
          video.dataset.thumbnailFallbackAttempted = '1';
          seekTo(fallbackTime(), capture);
          return;
        }
        const image = document.createElement('img');
        image.className = 'media-thumb-video-image';
        image.alt = video.getAttribute('aria-label') || 'Miniatura do vídeo';
        image.src = canvas.toDataURL('image/jpeg', .82);
        video.replaceWith(image);
        video.dataset.thumbnailState = 'ready';
      } catch (_) { video.dataset.thumbnailState = 'fallback'; }
    };
    const seekToFirstFrame = () => {
      if (video.dataset.thumbnailState !== 'loading') return;
      try { video.currentTime = 0; } catch (_) {}
      seekTo(0, capture);
    };
    if (video.readyState >= 2) seekToFirstFrame();
    else video.addEventListener('loadeddata', seekToFirstFrame, { once: true });
    video.addEventListener('error', () => { video.dataset.thumbnailState = 'fallback'; }, { once: true });
    const loadThumbnail = () => {
      if (video.dataset.thumbnailState !== 'loading' || !document.body.contains(video)) return;
      video.preload = 'metadata';
      video.load();
    };
    window.setTimeout(loadThumbnail, 0);
  });
  bindImageThumbnails(scope);
}
const playlistThumbnailObserver = new MutationObserver(() => bindVideoThumbnails(document));
playlistThumbnailObserver.observe(document.getElementById('content'), { childList: true, subtree: true });
function playlistDrivePlaylistEntries(playlist) {
  const items = playlist.items || [];
  const sources = playlist.google_drive_sources || [];
  const sourceMap = new Map(sources.map((source) => [String(source.source_id), source]));
  const groups = new Map();
  const regular = [];
  items.forEach((item, index) => {
    const sourceId = item.source_type === 'GOOGLE_DRIVE' && item.remote_source_id ? String(item.remote_source_id) : '';
    if (!sourceId || !sourceMap.has(sourceId)) return regular.push({ kind: 'media', item, order: Number(item.sort_order ?? index) });
    if (!groups.has(sourceId)) groups.set(sourceId, { kind: 'folder', source: sourceMap.get(sourceId), files: [], order: Number(item.sort_order ?? index) });
    groups.get(sourceId).files.push(item);
  });
  sources.forEach((source) => {
    const sourceId = String(source.source_id);
    if (!groups.has(sourceId)) groups.set(sourceId, { kind: 'folder', source, files: [], order: Number.MAX_SAFE_INTEGER });
  });
  return [...regular, ...groups.values()].sort((a, b) => a.order - b.order);
}
playlistDrivePlaylistEntries = function playlistDrivePlaylistEntriesPreservingBlocks(playlist) {
  const items = playlist.items || [];
  const sources = playlist.google_drive_sources || [];
  const instances = playlist.google_drive_instances || [];
  const sourceMap = new Map(sources.map((source) => [String(source.source_id), source]));
  const instanceMap = new Map(instances.map((instance) => [String(instance.id), instance]));
  const entries = [];
  const folders = new Map();
  const seenInstances = new Set();
  items.forEach((item, index) => {
    const instanceId = item.drive_folder_instance_id ? String(item.drive_folder_instance_id) : '';
    const instance = instanceId ? instanceMap.get(instanceId) : null;
    const sourceId = instance?.source_id ? String(instance.source_id) : item.source_type === 'GOOGLE_DRIVE' && item.remote_source_id ? String(item.remote_source_id) : '';
    const source = instance || sourceMap.get(sourceId);
    if (!sourceId || !source) {
      entries.push({ kind: 'media', item, order: Number(item.sort_order ?? index), firstIndex: index });
      return;
    }
    const blockKey = instanceId ? `instance:${instanceId}` : `legacy:${sourceId}`;
    let folder = folders.get(blockKey);
    if (!folder) {
      folder = { kind: 'folder', blockKey, instanceId, sourceId, source, isGrouping: sourceId.startsWith('LOCAL_GROUPING:'), files: [], order: Number(item.sort_order ?? index), firstIndex: index };
      folders.set(blockKey, folder);
      entries.push(folder);
    }
    folder.order = Math.min(folder.order, Number(item.sort_order ?? index));
    if (instanceId) seenInstances.add(instanceId);
    folder.files.push(item);
  });
  instances.forEach((instance) => {
    const instanceId = String(instance.id);
    if (!seenInstances.has(instanceId)) {
      const sourceId = String(instance.source_id);
      entries.push({ kind: 'folder', blockKey: `instance:${instanceId}`, instanceId, sourceId, source: instance, isGrouping: sourceId.startsWith('LOCAL_GROUPING:'), files: [], order: Number(instance.sort_order ?? Number.MAX_SAFE_INTEGER), firstIndex: items.length + instances.indexOf(instance) });
    }
  });
  const seenSources = new Set(entries.filter((entry) => entry.kind === 'folder').map((entry) => entry.sourceId));
  sources.forEach((source) => {
    const sourceId = String(source.source_id);
    if (!seenSources.has(sourceId) && !instances.some((instance) => String(instance.source_id) === sourceId)) entries.push({ kind: 'folder', blockKey: `legacy:${sourceId}`, instanceId: '', sourceId, source, files: [], order: Number.MAX_SAFE_INTEGER, firstIndex: items.length + sources.indexOf(source) });
  });
  return entries.sort((a, b) => a.order - b.order || a.firstIndex - b.firstIndex);
};
function playlistFolderBlockNodes(folder) {
  if (!folder?.matches?.('[data-playlist-folder-item]')) return [];
  const instanceId = String(folder.dataset.instanceId || folder.dataset.playlistFolderInstanceId || '');
  if (!instanceId) return [folder];
  const editor = folder.closest('[data-playlist-editor]') || folder.parentElement;
  const relatedItems = [...(editor?.querySelectorAll('[data-playlist-hidden-drive-item][data-playlist-folder-instance-id]') || [])]
    .filter((item) => item.dataset.playlistFolderInstanceId === instanceId);
  return [folder, ...relatedItems];
}
function playlistHiddenDriveItemMarkup(item, sourceId = '', instanceId = '') {
  const duration = item.duration_seconds === null || item.duration_seconds === undefined ? (item.media_type === 'IMAGE' ? 10 : -1) : Number(item.duration_seconds);
  const url = item.url || `/api/org/media/${encodeURIComponent(item.media_asset_id)}/file`;
  const folderInstanceId = item.drive_folder_instance_id || instanceId || '';
  return `<div class="playlist-hidden-drive-item" hidden data-playlist-item data-playlist-hidden-drive-item data-playlist-source-id="${escapeHtml(sourceId)}" data-playlist-folder-instance-id="${escapeHtml(folderInstanceId)}" data-media-id="${escapeHtml(item.media_asset_id)}" data-media-type="${escapeHtml(item.media_type)}" data-media-name="${escapeHtml(item.original_filename || item.name || 'Arquivo')}" data-media-url="${escapeHtml(url)}" data-media-mime="${escapeHtml(item.mime_type || '')}" data-media-size="${Number(item.size_bytes || 0)}" data-media-width="${Number(item.width || 0)}" data-media-height="${Number(item.height || 0)}" data-media-muted="${item.muted ? '1' : '0'}" data-playlist-sort-order="${Number(item.sort_order || 0)}"><input type="number" value="${escapeHtml(duration)}" data-playlist-duration></div>`;
}
function playlistFolderMarkup(entry, index, total) {
  const source = entry.source || {};
  const instanceId = entry.instanceId || source.id || '';
  const isGrouping = Boolean(entry.isGrouping || String(source.source_id || entry.sourceId || '').startsWith('LOCAL_GROUPING:'));
  const name = source.source_name || source.name || (isGrouping ? 'Agrupamento' : 'Pasta do Google Drive');
  const itemsPerTurn = Number(source.items_per_turn || (source.playback_mode === 'ONE_PER_TURN' ? 1 : 0));
  const mode = itemsPerTurn > 0 ? `${itemsPerTurn} arquivo${itemsPerTurn === 1 ? '' : 's'} por rodada` : 'Todos os arquivos em sequência';
  const muted = Number(source.muted) === 1;
  const count = entry.files.length;
  const durationSeconds = Number(source.duration_seconds || 0);
  const estimatedSeconds = entry.files.reduce((sum, item) => sum + (Number(item.duration_seconds) > 0 ? Number(item.duration_seconds) : Number(item.natural_duration) > 0 ? Number(item.natural_duration) : item.media_type === 'IMAGE' ? 10 : 0), 0);
  const totalDuration = durationSeconds > 0 ? durationSeconds * count : estimatedSeconds;
  const durationLabel = totalDuration ? ` · ${Math.floor(totalDuration / 60)}m ${Math.round(totalDuration % 60)}s` : '';
  return `<div class="playlist-folder-item${isGrouping ? ' playlist-grouping-item' : ''}" draggable="true" data-playlist-folder-item data-playlist-is-grouping="${isGrouping ? '1' : '0'}" data-source-id="${escapeHtml(source.source_id || '')}" data-instance-id="${escapeHtml(instanceId)}" data-playlist-folder-instance-id="${escapeHtml(instanceId)}" data-playlist-source-name="${escapeHtml(name)}" data-playlist-playback-mode="${escapeHtml(source.playback_mode || 'ALL')}" data-playlist-items-per-turn="${itemsPerTurn}" data-playlist-muted="${muted ? '1' : '0'}" data-playlist-folder-duration="${durationSeconds}"><span class="drag-handle" title="Pasta da playlist">⋮⋮</span><span class="playlist-order">${index + 1}</span><span class="playlist-folder-icon">${icon(isGrouping ? 'folderTree' : 'folder')}</span><span class="playlist-item-main"><strong>${escapeHtml(name)}</strong><small class="playlist-item-meta">${count} arquivo${count === 1 ? '' : 's'} · ${escapeHtml(mode)}${durationLabel}${muted ? ' · Sem áudio' : ''}</small></span><span class="playlist-item-actions"><button class="btn btn-ghost icon-btn" type="button" title="Mover para cima" aria-label="Mover para cima" data-action="playlist-move-folder" data-direction="up" ${index === 0 ? 'disabled' : ''}>${icon('arrowUp')}</button><button class="btn btn-ghost icon-btn" type="button" title="Mover para baixo" aria-label="Mover para baixo" data-action="playlist-move-folder" data-direction="down" ${index === total - 1 ? 'disabled' : ''}>${icon('arrowDown')}</button><button class="btn btn-ghost icon-btn" type="button" title="Editar pasta da playlist" aria-label="Editar pasta da playlist" data-action="playlist-edit-folder" data-source-id="${escapeHtml(source.source_id || '')}" data-instance-id="${escapeHtml(instanceId)}">${icon('edit')}</button><button class="btn btn-danger icon-btn" type="button" title="Remover pasta da playlist" aria-label="Remover pasta da playlist" data-action="playlist-remove-folder" data-source-id="${escapeHtml(source.source_id || '')}" data-instance-id="${escapeHtml(instanceId)}">${icon('trash')}</button></span></div>`;
}
function playlistEditorMarkup(playlist, assets, orgId) {
  const items = playlist.items || [];
  const frameResource = playlist.frame || (playlist.module_resources || []).find((resource) => resource.module_key === 'frame' && resource.status === 'ACTIVE') || null;
  currentPlaylistFrameResource = frameResource;
  currentPlaylistFrameZones = Array.isArray(frameResource?.config?.zones) ? frameResource.config.zones : [];
  const entries = playlistDrivePlaylistEntries(playlist);
  const moduleResources = (playlist.module_resources || []).filter((resource) => resource.module_key !== 'frame');
  const totalEntries = entries.length + moduleResources.length;
  const playbackMode = playlist.playback_mode === 'RANDOM' ? 'RANDOM' : 'LOOP';
  const playbackLabel = playbackMode === 'RANDOM' ? 'Aleatório' : 'Loop';
  const moduleRows = moduleResources.map((resource, index) => `<div class="playlist-module-item" data-playlist-module-resource data-playlist-search="${escapeHtml(normalizeSearch([resource.name, techPlayModuleTypeLabel(techPlayModuleUi(resource.module_key), resource.resource_type), 'Conteúdo associado'].join(' ')))}" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.resource_id)}"><span class="drag-handle" aria-hidden="true">⋮⋮</span><span class="playlist-order">${entries.length + index + 1}</span><span class="playlist-module-item-icon">${icon(techPlayModuleUi(resource.module_key)?.icon || 'folder')}</span><span class="playlist-item-main"><strong>${escapeHtml(resource.name)}</strong><small class="playlist-item-meta">${escapeHtml(techPlayModuleTypeLabel(techPlayModuleUi(resource.module_key), resource.resource_type))} · Conteúdo associado</small></span><span class="playlist-duration"><span>${escapeHtml(String(Number(resource.duration_seconds || 10)))} s</span></span><div class="playlist-item-actions"><button class="btn btn-danger icon-btn" type="button" title="Remover conteúdo da playlist" aria-label="Remover conteúdo da playlist" data-action="techplay-module-detach" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.resource_id)}">${icon('trash')}</button></div></div>`).join('');
  const entryRows = entries.map((entry, index) => entry.kind === 'folder' ? `${playlistFolderMarkup(entry, index, entries.length)}${entry.files.map((item) => playlistHiddenDriveItemMarkup(item, entry.source?.source_id || entry.sourceId || '', entry.instanceId || '')).join('')}` : playlistItemMarkup(entry.item, index, entries.length)).join('');
  const hiddenDriveItems = '';
  const frameVertical = frameResource && (frameResource.config?.orientation === 'portrait' || frameResource.config?.aspectRatio === '9:16' || frameResource.config?.layoutKey === 'portrait-footer');
  const framePreview = frameResource ? `<div class="playlist-frame-panel is-configured" data-playlist-frame-panel><div class="playlist-frame-preview${frameVertical ? ' is-portrait' : ''}" aria-label="Prévia de ${escapeHtml(frameResource.config?.layoutLabel || frameResource.name)}">${currentPlaylistFrameZones.map((zone) => `<span class="playlist-frame-preview-zone" style="left:${Number(zone.x) || 0}%;top:${Number(zone.y) || 0}%;width:${Number(zone.width) || 0}%;height:${Number(zone.height) || 0}%">${escapeHtml(zone.label)}</span>`).join('')}</div><div class="playlist-frame-copy"><strong>${escapeHtml(frameResource.name)} · ${escapeHtml(frameResource.config?.layoutLabel || 'Diagramação')}</strong><small>${frameVertical ? 'Orientação vertical · 9:16. ' : ''}Escolha a região de reprodução em cada mídia. Esta diagramação pode ser reutilizada em outras playlists.</small></div><div class="playlist-frame-actions"><button class="btn btn-secondary" type="button" data-action="techplay-module-edit" data-module-key="frame" data-resource-id="${escapeHtml(frameResource.resource_id)}">${icon('edit')}<span>Alterar</span></button><button class="btn btn-ghost icon-btn" type="button" title="Desvincular diagramação da playlist" aria-label="Desvincular diagramação da playlist" data-action="techplay-module-detach" data-module-key="frame" data-resource-id="${escapeHtml(frameResource.resource_id)}">${icon('close')}</button></div></div>` : `<div class="playlist-frame-panel" data-playlist-frame-panel><div class="playlist-frame-empty"><span>${icon('layout')}</span><div><strong>Diagramação da playlist</strong><small>Escolha uma divisão de tela. Depois, indique em qual região cada mídia será exibida.</small></div></div><button class="btn btn-secondary" type="button" data-action="techplay-module-new" data-module-key="frame" data-resource-type="layout">${icon('layout')}<span>Configurar diagramação</span></button></div>`;
  return `<div class="view-header"><div class="detail-title"><button class="btn btn-ghost back-link" data-action="playlist-back">← Voltar</button><h2>${escapeHtml(playlist.name)}</h2></div><button class="btn btn-primary" data-action="playlist-save" data-id="${escapeHtml(playlist.id)}" data-org-id="${escapeHtml(orgId)}">Salvar playlist</button></div><section class="panel playlist-editor" data-playlist-editor data-playlist-id="${escapeHtml(playlist.id)}" data-org-id="${escapeHtml(orgId)}" data-playlist-description="${escapeHtml(playlist.description || '')}" data-playlist-mode="${playbackMode}"><div class="playlist-layout"><aside class="playlist-library-column"><div class="playlist-section-heading"><div><h3>Biblioteca</h3><small>Arquivos disponíveis para esta organização</small></div></div><div class="media-library" data-playlist-library-scroll>${assets.length ? assets.map((asset, assetIndex) => `<div class="media-library-row" draggable="true" data-playlist-library-asset data-asset-id="${escapeHtml(asset.id)}" data-asset-org-id="${escapeHtml(asset.organization_id || orgId)}" data-asset-type="${escapeHtml(asset.media_type)}" data-asset-name="${escapeHtml(asset.original_filename)}" data-asset-url="${escapeHtml(asset.url)}" data-asset-mime="${escapeHtml(asset.mime_type || '')}" data-asset-size="${Number(asset.size_bytes || 0)}" data-asset-width="${Number(asset.width || 0)}" data-asset-height="${Number(asset.height || 0)}">${mediaPreviewButton(asset.url, asset.media_type, asset.original_filename, asset.thumbnail_url || asset.url, { eager: assetIndex < 8 })}<span class="media-library-row-copy"><strong title="${escapeHtml(asset.original_filename)}">${escapeHtml(asset.original_filename)}</strong><small>${escapeHtml([asset.media_type, mediaFileFormat(asset), mediaFileSize(asset), mediaFileResolution(asset)].join(' | '))}</small></span><div class="media-library-row-actions"><button class="btn btn-ghost icon-btn media-library-row-edit" type="button" data-action="media-rename" data-asset-id="${escapeHtml(asset.id)}" data-org-id="${escapeHtml(asset.organization_id || orgId)}" data-asset-name="${escapeHtml(asset.original_filename)}" title="Editar nome do arquivo" aria-label="Editar nome do arquivo">${icon('edit')}</button><button class="btn btn-secondary icon-btn media-library-row-duplicate" type="button" data-action="media-duplicate" data-asset-id="${escapeHtml(asset.id)}" data-org-id="${escapeHtml(asset.organization_id || orgId)}" title="Duplicar arquivo" aria-label="Duplicar arquivo">${icon('copy')}</button><button class="btn btn-danger icon-btn media-library-row-delete" type="button" data-action="media-delete" data-asset-id="${escapeHtml(asset.id)}" data-org-id="${escapeHtml(asset.organization_id || orgId)}" data-asset-name="${escapeHtml(asset.original_filename)}" data-playlist-references="${Number(asset.playlist_references || 0)}" title="Excluir arquivo da biblioteca" aria-label="Excluir arquivo da biblioteca">${icon('trash')}</button></div></div>`).join('') : '<div class="empty">Nenhuma mídia enviada ainda.</div>'}</div></aside><div class="playlist-canvas-column" data-playlist-dropzone><label class="playlist-item-search-field"><span>Pesquisar item da playlist</span><input type="search" data-playlist-item-search value="${escapeHtml(state.playlistItemSearch)}" placeholder="Nome do arquivo ou pasta" aria-label="Pesquisar item da playlist"></label>${framePreview}<section class="playlist-items-panel"><div class="playlist-section-heading playlist-items-heading"><div class="playlist-items-heading-title"><h3 id="playlist-items-title">Itens da playlist</h3><small data-playlist-item-count>${totalEntries} ${totalEntries === 1 ? 'item' : 'itens'}</small></div><button class="btn btn-ghost playlist-mode-toggle" type="button" data-action="playlist-toggle-mode" data-mode="${playbackMode}" aria-pressed="${playbackMode === 'RANDOM'}" title="Modo de reprodução: ${playbackLabel}">${icon(playbackMode === 'RANDOM' ? 'shuffle' : 'loop')}<span>${playbackLabel}</span></button></div><div class="field playlist-name-field"><label for="playlist-name">Nome da playlist</label><input id="playlist-name" data-playlist-field="name" value="${escapeHtml(playlist.name)}"></div><div class="playlist-items playlist-dropzone" data-playlist-items data-playlist-dropzone aria-label="Itens da playlist">${entryRows}${hiddenDriveItems}${moduleRows}${totalEntries ? '' : '<div class="playlist-items-empty" aria-hidden="true"></div>'}</div><div class="empty playlist-item-search-empty hidden" data-playlist-item-search-empty>Nenhum item encontrado para essa busca.</div></section></div></div></section>`;
}
const playlistEditorMarkupWithoutHeaderBack = playlistEditorMarkup;
playlistEditorMarkup = function playlistEditorMarkupWithBackInSourceBar(playlist, assets, orgId) {
  return playlistEditorMarkupWithoutHeaderBack(playlist, assets, orgId).replace('<button class="btn btn-ghost back-link" data-action="playlist-back">← Voltar</button>', '');
};

function playlistItemMarkup(item, index, total = Number.POSITIVE_INFINITY) { const image = item.media_type === 'IMAGE'; const url = item.url || `/api/org/media/${encodeURIComponent(item.media_asset_id)}/file`; const name = item.original_filename || item.name || 'Mídia'; const requestedDuration = item.duration_seconds; const duration = requestedDuration === null || requestedDuration === undefined || requestedDuration === '' ? (image ? 10 : -1) : Number(requestedDuration); const metadata = [item.media_type || 'Arquivo', mediaFileFormat(item), mediaFileSize(item), mediaFileResolution(item)].join(' | '); const durationControl = image ? `<input type="number" min="1" step="1" value="${escapeHtml(duration)}" data-playlist-duration aria-label="Duração da imagem em segundos">` : `<input type="number" min="-1" step="1" value="${escapeHtml(duration)}" data-playlist-duration aria-label="Duração do vídeo em segundos (-1 = duração natural)" title="-1 = duração natural; informe os segundos para limitar o vídeo">`; return `<div class="playlist-item" draggable="true" data-playlist-item data-media-id="${escapeHtml(item.media_asset_id)}" data-media-type="${escapeHtml(item.media_type)}" data-playlist-sort-order="${Number(item.sort_order || index)}" data-media-source-type="${escapeHtml(item.source_type || '')}"><span class="drag-handle" title="Arrastar">⋮⋮</span><span class="playlist-order">${index + 1}</span>${mediaPreviewButton(url, item.media_type, name)}<span class="playlist-item-main"><strong>${escapeHtml(name)}</strong><small class="playlist-item-meta" title="${escapeHtml(metadata)}">${escapeHtml(metadata)}</small></span><span class="playlist-duration${image ? '' : ' playlist-duration-video'}">${durationControl}<span>s</span></span><div class="playlist-item-actions"><button class="btn btn-ghost icon-btn" type="button" title="Mover para cima" aria-label="Mover para cima" data-action="playlist-move-item" data-direction="up" ${index === 0 ? 'disabled' : ''}>${icon('arrowUp')}</button><button class="btn btn-ghost icon-btn" type="button" title="Mover para baixo" aria-label="Mover para baixo" data-action="playlist-move-item" data-direction="down" ${icon('arrowDown')}</button><button class="btn btn-ghost icon-btn" type="button" title="Editar arquivo" aria-label="Editar arquivo" data-action="playlist-edit-item">${icon('edit')}</button><button class="btn btn-ghost icon-btn" type="button" title="Copiar arquivo" aria-label="Copiar arquivo" data-action="playlist-copy-item">${icon('copy')}</button><button class="btn btn-danger icon-btn" type="button" title="Excluir da playlist" aria-label="Excluir da playlist" data-action="playlist-remove-item">${icon('trash')}</button></div></div>`; }
function insertPlaylistAssetsAt(assets, targetItem = null, insertBefore = false, targetList = null) {
  const editor = document.querySelector('[data-playlist-editor]');
  const list = targetList || targetItem?.closest('[data-playlist-items]') || editor?.querySelector('[data-playlist-items]');
  if (!editor || !list || !assets?.length) return 0;
  list.querySelector('.playlist-region-empty')?.remove();
  list.querySelector('.playlist-items-empty')?.remove();
  const zoneId = list.dataset.zoneId || list.closest('[data-playlist-region]')?.dataset.zoneId || 'main';
  const fragment = document.createDocumentFragment();
  assets.forEach((asset) => {
    const normalized = { ...asset, media_asset_id: asset.media_asset_id || asset.id, url: asset.url || `${playlistBase(editor.dataset.orgId)}/media/${encodeURIComponent(asset.media_asset_id || asset.id)}/file` };
    if (!normalized.media_asset_id || !normalized.media_type) return;
    const row = document.createElement('div');
    row.innerHTML = playlistItemMarkup(normalized, 0).trim();
    if (row.firstElementChild) {
      row.firstElementChild.dataset.zoneId = zoneId;
      fragment.appendChild(row.firstElementChild);
    }
  });
  const count = fragment.childNodes.length;
  if (!count) return 0;
  if (targetItem?.parentElement === list) list.insertBefore(fragment, insertBefore ? targetItem : targetItem.nextSibling);
  else list.appendChild(fragment);
  renumberPlaylistItems();
  return count;
}
function appendPlaylistAsset(asset) { const editor = document.querySelector('[data-playlist-items]'); insertPlaylistAssetsAt([asset], editor?.querySelector('[data-playlist-item]') || null, true); }
function previewPlaylistMedia(url, mediaType, name, thumbnailUrl = '', options = {}) {
  if (mediaType === 'VIDEO') {
    infoModal(name, `<div class="media-preview-dialog"><video class="media-preview-video" controls preload="metadata" src="${escapeHtml(url)}"></video></div>`);
    return;
  }
  const previewUrl = thumbnailUrl || url;
  infoModal(name, `<div class="media-preview-dialog"><img class="media-preview-image" src="${escapeHtml(previewUrl)}" alt="${escapeHtml(name)}" loading="eager" fetchpriority="high" decoding="async"></div>`);
  const modal = document.querySelector('#activeModal .media-preview-image');
  if (options.zoomable && modal) {
    const shell = modal.closest('.modal');
    let zoom = 1;
    shell?.classList.add('is-zoomable');
    modal.classList.add('media-preview-zoomable');
    const applyZoom = () => {
      modal.style.width = zoom === 1 ? '' : `${zoom * 100}%`;
      modal.style.maxHeight = zoom === 1 ? '' : 'none';
      modal.style.cursor = zoom === 1 ? 'zoom-in' : 'grab';
    };
    modal.addEventListener('wheel', (event) => {
      event.preventDefault();
      zoom = Math.max(1, Math.min(4, zoom + (event.deltaY < 0 ? 0.2 : -0.2)));
      applyZoom();
    }, { passive: false });
    modal.addEventListener('dblclick', () => { zoom = 1; applyZoom(); });
    applyZoom();
  }
  if (!modal || previewUrl === url) return;
  void preloadDriveImage(url, 'high').then((loaded) => {
    if (loaded && document.body.contains(modal)) modal.src = url;
  });
}
playlistFolderMarkup = function playlistFolderMarkupWithMode(entry, index, total) {
  const source = entry.source || {};
  const instanceId = entry.instanceId || source.id || '';
  const isGrouping = Boolean(entry.isGrouping || String(source.source_id || entry.sourceId || '').startsWith('LOCAL_GROUPING:'));
  const name = source.source_name || source.name || (isGrouping ? 'Agrupamento' : 'Pasta do Google Drive');
  const itemsPerTurn = Number(source.items_per_turn || (source.playback_mode === 'ONE_PER_TURN' ? 1 : 0));
  const mode = itemsPerTurn > 0 ? `${itemsPerTurn} arquivo${itemsPerTurn === 1 ? '' : 's'} por rodada` : 'Todos os arquivos em sequência';
  const muted = Number(source.muted) === 1;
  const count = entry.files.length;
  const durationSeconds = Number(source.duration_seconds || 0);
  const estimatedSeconds = entry.files.reduce((sum, item) => sum + (Number(item.duration_seconds) > 0 ? Number(item.duration_seconds) : Number(item.natural_duration) > 0 ? Number(item.natural_duration) : item.media_type === 'IMAGE' ? 10 : 0), 0);
  const totalDuration = durationSeconds > 0 ? durationSeconds * count : estimatedSeconds;
  const durationLabel = totalDuration ? ` · ${Math.floor(totalDuration / 60)}m ${Math.round(totalDuration % 60)}s` : '';
  return `<div class="playlist-folder-item${isGrouping ? ' playlist-grouping-item' : ''}" draggable="true" data-playlist-folder-item data-playlist-is-grouping="${isGrouping ? '1' : '0'}" data-source-id="${escapeHtml(source.source_id || '')}" data-instance-id="${escapeHtml(instanceId)}" data-playlist-folder-instance-id="${escapeHtml(instanceId)}" data-playlist-source-name="${escapeHtml(name)}" data-playlist-playback-mode="${escapeHtml(source.playback_mode || 'ALL')}" data-playlist-items-per-turn="${itemsPerTurn}" data-playlist-muted="${muted ? '1' : '0'}" data-playlist-folder-duration="${durationSeconds}"><span class="drag-handle" title="Pasta da playlist">⋮⋮</span><span class="playlist-order">${index + 1}</span><span class="playlist-folder-icon">${icon(isGrouping ? 'folderTree' : 'folder')}</span><span class="playlist-item-main"><strong>${escapeHtml(name)}</strong><small class="playlist-item-meta">${count} arquivo${count === 1 ? '' : 's'} · ${escapeHtml(mode)}${durationLabel}${muted ? ' · Sem áudio' : ''}</small></span><span class="playlist-item-actions"><button class="btn btn-ghost icon-btn" type="button" title="Mover para cima" aria-label="Mover para cima" data-action="playlist-move-folder" data-direction="up" ${index === 0 ? 'disabled' : ''}>${icon('arrowUp')}</button><button class="btn btn-ghost icon-btn" type="button" title="Mover para baixo" aria-label="Mover para baixo" data-action="playlist-move-folder" data-direction="down" ${index === total - 1 ? 'disabled' : ''}>${icon('arrowDown')}</button><button class="btn btn-ghost icon-btn" type="button" title="Editar pasta da playlist" aria-label="Editar pasta da playlist" data-action="playlist-edit-folder" data-source-id="${escapeHtml(source.source_id || '')}" data-instance-id="${escapeHtml(instanceId)}">${icon('edit')}</button><button class="btn btn-danger icon-btn" type="button" title="Remover pasta da playlist" aria-label="Remover pasta da playlist" data-action="playlist-remove-folder" data-source-id="${escapeHtml(source.source_id || '')}" data-instance-id="${escapeHtml(instanceId)}">${icon('trash')}</button></span></div>`;
};
playlistItemMarkup = function playlistItemMarkupWithEdit(item, index, total = Number.POSITIVE_INFINITY) { const image = item.media_type === 'IMAGE'; const url = item.url || `/api/org/media/${encodeURIComponent(item.media_asset_id)}/file`; const name = item.original_filename || item.name || 'Mídia'; const requestedDuration = item.duration_seconds; const duration = requestedDuration === null || requestedDuration === undefined || requestedDuration === '' ? (image ? 10 : -1) : Number(requestedDuration); const metadata = [item.media_type || 'Arquivo', mediaFileFormat(item), mediaFileSize(item), mediaFileResolution(item)].join(' | '); const durationControl = image ? `<input type="number" min="1" step="1" value="${escapeHtml(duration)}" data-playlist-duration aria-label="Duração da imagem em segundos">` : `<input type="number" min="-1" step="1" value="${escapeHtml(duration)}" data-playlist-duration aria-label="Duração do vídeo em segundos (-1 = duração natural)" title="-1 = duração natural; informe os segundos para limitar o vídeo">`; return `<div class="playlist-item" draggable="true" data-playlist-item data-media-id="${escapeHtml(item.media_asset_id)}" data-media-type="${escapeHtml(item.media_type)}" data-playlist-sort-order="${Number(item.sort_order || index)}" data-media-source-type="${escapeHtml(item.source_type || '')}"><span class="drag-handle" title="Arrastar">⋮⋮</span><span class="playlist-order">${index + 1}</span>${mediaPreviewButton(url, item.media_type, name)}<span class="playlist-item-main"><strong>${escapeHtml(name)}</strong><small class="playlist-item-meta" title="${escapeHtml(metadata)}">${escapeHtml(metadata)}</small></span><span class="playlist-duration${image ? '' : ' playlist-duration-video'}">${durationControl}<span>s</span></span><div class="playlist-item-actions"><button class="btn btn-ghost icon-btn" type="button" title="Mover para cima" aria-label="Mover para cima" data-action="playlist-move-item" data-direction="up" ${index === 0 ? 'disabled' : ''}>${icon('arrowUp')}</button><button class="btn btn-ghost icon-btn" type="button" title="Mover para baixo" aria-label="Mover para baixo" data-action="playlist-move-item" data-direction="down" ${index === total - 1 ? 'disabled' : ''}>${icon('arrowDown')}</button><button class="btn btn-ghost icon-btn" type="button" title="Editar arquivo" aria-label="Editar arquivo" data-action="playlist-edit-item">${icon('edit')}</button><button class="btn btn-ghost icon-btn" type="button" title="Copiar arquivo" aria-label="Copiar arquivo" data-action="playlist-copy-item">${icon('copy')}</button><button class="btn btn-danger icon-btn" type="button" title="Excluir da playlist" aria-label="Excluir da playlist" data-action="playlist-remove-item">${icon('trash')}</button></div></div>`; };
function playlistItemEditForm(row) { const name = row.querySelector('.playlist-item-main strong')?.textContent?.trim() || 'Mídia'; const metadata = row.querySelector('.playlist-item-meta')?.textContent?.trim() || 'Arquivo'; const duration = row.querySelector('[data-playlist-duration]')?.value || ''; const remote = row.dataset.mediaSourceType === 'GOOGLE_DRIVE'; return `<div class="media-edit-layout"><div class="media-edit-preview">${row.querySelector('.media-preview-trigger')?.outerHTML || ''}</div><div class="media-edit-summary"><strong>${escapeHtml(metadata.split(' | ')[0] || 'Arquivo')}</strong><span>${escapeHtml(metadata)}</span></div></div><div class="field"><label>Nome do arquivo</label><input name="name" value="${escapeHtml(name)}" maxlength="240" required></div><div class="field"><label>Tempo na playlist (segundos)</label><input name="durationSeconds" type="number" min="${row.dataset.mediaType === 'IMAGE' ? '1' : '-1'}" step="1" value="${escapeHtml(duration)}" required><small class="muted-copy">Use -1 em vídeos para manter a duração natural.</small></div><div class="field"><label>Substituir arquivo</label><input name="replacementFile" type="file" accept="${MEDIA_LIBRARY_ACCEPT}" ${remote ? 'disabled' : ''}>${remote ? '<small class="muted-copy">Este arquivo veio do Google Drive e é atualizado pela sincronização da pasta.</small>' : '<small class="muted-copy">O novo arquivo mantém o mesmo lugar na playlist.</small>'}</div>`; }
async function requestMultipart(path, form) { clearPreloadedRequestCache(); const response = await fetch(path, { method: 'PUT', body: form, credentials: 'same-origin', headers: tabRequestHeaders() }); const body = await response.json().catch(() => ({})); if (!response.ok || body.success === false) { const error = new Error(body.message || CLIENT_ERROR_MESSAGE); error.status = response.status; error.code = body.code; throw error; } return body; }
function openPlaylistItemEditor(target) { const row = target.closest('[data-playlist-item]'); if (!row) return; const editor = document.querySelector('[data-playlist-editor]'); if (!editor) return; const assetId = row.dataset.mediaId; openModal('Editar arquivo', playlistItemEditForm(row), 'Salvar alterações', async (form) => { const base = playlistBase(editor.dataset.orgId); const name = String(form.get('name') || '').trim(); await request(`${base}/media/${encodeURIComponent(assetId)}`, { method: 'PATCH', body: JSON.stringify({ name }) }); const replacement = form.get('replacementFile'); if (replacement instanceof File && replacement.size) { const replacementForm = new FormData(); replacementForm.append('file', replacement); await requestMultipart(`${base}/media/${encodeURIComponent(assetId)}/file`, replacementForm); } const duration = form.get('durationSeconds'); const input = row.querySelector('[data-playlist-duration]'); if (input) input.value = duration; await savePlaylistEditor({ refresh: false }); toast('Arquivo atualizado.'); }, 'btn-primary', 'media-edit-modal'); }
function openPlaylistFolderEditor(target) {
  const editor = document.querySelector('[data-playlist-editor]');
  if (!editor) return;
  const folder = target.closest('[data-playlist-folder-item]');
  if (folder?.dataset.playlistIsGrouping === '1') {
    const instanceId = folder.dataset.instanceId;
    const files = [...editor.querySelectorAll('[data-playlist-hidden-drive-item]')].filter((row) => row.dataset.playlistFolderInstanceId === instanceId);
    const groupingId = String(folder.dataset.sourceId || '').replace(/^LOCAL_GROUPING:/, '');
    const grouping = (state.playlistGroupings || []).find((item) => item.id === groupingId);
    const libraryAssets = (state.playlistGroupingAssets || []).filter((asset) => ['IMAGE', 'VIDEO'].includes(asset.media_type));
    const assetsById = new Map(libraryAssets.map((asset) => [asset.id, asset]));
    const choices = Array.from({ length: 101 }, (_, index) => index);
    const currentItemsPerTurn = Number(folder.dataset.playlistItemsPerTurn || 0);
    const currentMuted = folder.dataset.playlistMuted === '1';
    const currentDuration = Number(folder.dataset.playlistFolderDuration || 0);
    const renderSelectedAsset = (asset) => `<article class="playlist-grouping-selected-card" data-grouping-selected-asset="${escapeHtml(asset.id)}" draggable="true"><span class="playlist-grouping-picker-thumb">${mediaPreviewButton(asset.url || '', asset.media_type, asset.original_filename || 'Mídia', asset.url || '')}</span><span><strong title="${escapeHtml(asset.original_filename || 'Mídia')}">${escapeHtml(asset.original_filename || 'Mídia')}</strong><small>${escapeHtml([asset.media_type, mediaFileFormat(asset), mediaFileSize(asset)].filter(Boolean).join(' · '))}</small></span><button class="btn btn-ghost icon-btn" type="button" data-grouping-remove-asset="${escapeHtml(asset.id)}" title="Remover do agrupamento" aria-label="Remover ${escapeHtml(asset.original_filename || 'mídia')}">${icon('trash')}</button></article>`;
    const renderPickerAsset = (asset) => `<article class="playlist-grouping-picker-card" data-grouping-picker-asset="${escapeHtml(asset.id)}" draggable="true"><span class="playlist-grouping-picker-thumb">${mediaPreviewButton(asset.url || '', asset.media_type, asset.original_filename || 'Mídia', asset.url || '')}</span><span><strong title="${escapeHtml(asset.original_filename || 'Mídia')}">${escapeHtml(asset.original_filename || 'Mídia')}</strong><small>${escapeHtml([asset.media_type, mediaFileFormat(asset), mediaFileSize(asset)].filter(Boolean).join(' · '))}</small></span><button class="btn btn-secondary btn-sm" type="button" data-grouping-add-asset="${escapeHtml(asset.id)}">Adicionar</button></article>`;
    const currentAssets = files.map((row) => assetsById.get(row.dataset.mediaId)).filter(Boolean);
    const selectedMarkup = currentAssets.map(renderSelectedAsset).join('') || '<div class="empty playlist-grouping-selected-empty">Arraste imagens ou vídeos para esta área ou use “Selecionar arquivos”.</div>';
    const pickerMarkup = libraryAssets.map(renderPickerAsset).join('') || '<div class="empty">A biblioteca ainda não tem imagens ou vídeos.</div>';
    const body = `<div class="playlist-folder-edit-intro"><p class="muted-copy">Edite o nome, escolha as mídias e configure como esta pasta participa do loop. As regras de áudio e duração são herdadas pelas mídias do agrupamento.</p></div><div class="field playlist-grouping-name-field"><label for="playlist-grouping-playlist-name">Nome do agrupamento</label><input id="playlist-grouping-playlist-name" name="groupingName" maxlength="140" value="${escapeHtml(grouping?.name || folder.dataset.playlistSourceName || 'Agrupamento')}" required></div><div class="playlist-folder-edit-layout playlist-grouping-playlist-edit-layout"><section class="playlist-folder-files-panel"><div class="playlist-folder-panel-heading"><div><h4>Mídias agrupadas</h4><small data-grouping-selected-count>${currentAssets.length} arquivo${currentAssets.length === 1 ? '' : 's'}</small></div><button class="btn btn-secondary" type="button" data-grouping-toggle-picker>${icon('folder')} Selecionar arquivos</button></div><div class="playlist-grouping-selected-list" data-grouping-selected-list>${selectedMarkup}</div><section class="playlist-grouping-picker" data-grouping-picker hidden><div class="playlist-grouping-picker-heading"><div><strong>Biblioteca de imagens e vídeos</strong><small>Arraste para o agrupamento ou clique em Adicionar.</small></div><input type="search" data-grouping-picker-search placeholder="Buscar arquivo" aria-label="Buscar imagem ou vídeo"></div></section><div class="playlist-grouping-picker-list" data-grouping-picker-list hidden>${pickerMarkup}</div></section><section class="playlist-folder-settings-panel"><div class="playlist-folder-panel-heading"><div><h4>Regras do bloco</h4><small>Aplicadas a todo o conteúdo da pasta</small></div><span class="badge">${icon('folderTree')} Agrupamento</span></div><div class="field"><label for="playlist-folder-items-per-turn">Mídias por rodada</label><select id="playlist-folder-items-per-turn" name="itemsPerTurn">${choices.map((value) => `<option value="${value}" ${value === currentItemsPerTurn ? 'selected' : ''}>${value === 0 ? 'Sequência completa a cada loop' : `${value} mídia${value === 1 ? '' : 's'} por rodada`}</option>`).join('')}</select><small class="muted-copy">Com 0, reproduz toda a pasta em sequência. Com 1 ou mais, mostra essa quantidade por loop da playlist.</small></div><div class="field"><label for="playlist-folder-duration">Duração padrão por mídia (segundos)</label><input id="playlist-folder-duration" name="durationSeconds" type="number" min="0" max="86400" value="${currentDuration}" step="1"><small class="muted-copy">0 mantém a duração de cada mídia. Imagens sem tempo definido usam 10 segundos.</small></div><label class="playlist-folder-mute-option"><input type="checkbox" name="muted" ${currentMuted ? 'checked' : ''}><span><strong>Aplicar volume zero</strong><small>Todos os vídeos desta pasta serão reproduzidos sem áudio.</small></span></label></section></div>`;
    openModal('Editar agrupamento na playlist', body, 'Salvar alterações', async (form) => {
      if (!grouping) throw new Error('Não foi possível localizar este agrupamento. Atualize a playlist e tente novamente.');
      const selectedAssetIds = [...modal.querySelectorAll('[data-grouping-selected-asset]')].map((item) => item.dataset.groupingSelectedAsset);
      if (new Set(selectedAssetIds).size !== selectedAssetIds.length) throw new Error('Remova mídias repetidas antes de salvar.');
      const existingItemDurations = new Map((grouping.items || []).map((item) => [item.media_asset_id, Number(item.duration_seconds || 0)]));
      const items = selectedAssetIds.map((assetId) => ({ mediaAssetId: assetId, durationSeconds: existingItemDurations.get(assetId) || 0 }));
      const base = playlistBase(editor.dataset.orgId);
      await request(`${base}/playlist-groupings/${encodeURIComponent(grouping.id)}`, { method: 'PATCH', body: JSON.stringify({ name: form.get('groupingName'), defaultDurationSeconds: grouping.default_duration_seconds, items }) });
      const groupingResponse = await request(`${base}/playlist-groupings`);
      state.playlistGroupings = groupingResponse.groupings || [];
      await refreshPlaylistEditor();
      const updatedFolder = [...document.querySelectorAll('[data-playlist-folder-item]')].find((item) => item.dataset.instanceId === instanceId);
      if (!updatedFolder) throw new Error('O agrupamento foi salvo, mas não foi possível atualizar a playlist. Reabra o editor.');
      const itemsPerTurn = Number(form.get('itemsPerTurn') || 0);
      updatedFolder.dataset.playlistSourceName = String(form.get('groupingName') || '').trim();
      updatedFolder.dataset.playlistItemsPerTurn = String(itemsPerTurn);
      updatedFolder.dataset.playlistPlaybackMode = itemsPerTurn > 0 ? 'ONE_PER_TURN' : 'ALL';
      updatedFolder.dataset.playlistMuted = form.get('muted') === 'on' ? '1' : '0';
      updatedFolder.dataset.playlistFolderDuration = String(Math.max(0, Number(form.get('durationSeconds') || 0)));
      await savePlaylistEditor({ refresh: false });
      toast('Agrupamento atualizado.');
    }, 'btn-primary', 'playlist-folder-edit-modal');
    const modal = document.querySelector('#activeModal');
    if (modal) { bindImageThumbnails(modal); bindVideoThumbnails(modal); }
    const selectedList = modal?.querySelector('[data-grouping-selected-list]');
    const pickerList = modal?.querySelector('[data-grouping-picker-list]');
    const syncSelection = () => {
      const ids = [...modal.querySelectorAll('[data-grouping-selected-asset]')].map((item) => item.dataset.groupingSelectedAsset);
      modal.querySelectorAll('[data-grouping-picker-asset]').forEach((card) => { const selected = ids.includes(card.dataset.groupingPickerAsset); card.classList.toggle('is-selected', selected); const button = card.querySelector('[data-grouping-add-asset]'); if (button) button.textContent = selected ? 'Adicionado' : 'Adicionar'; });
      const count = modal.querySelector('[data-grouping-selected-count]');
      if (count) count.textContent = `${ids.length} arquivo${ids.length === 1 ? '' : 's'}`;
      if (!ids.length && selectedList) selectedList.innerHTML = '<div class="empty playlist-grouping-selected-empty">Arraste imagens ou vídeos para esta área ou use “Selecionar arquivos”.</div>';
      else selectedList?.querySelector('.playlist-grouping-selected-empty')?.remove();
    };
    const addAsset = (assetId) => { if (!selectedList || selectedList.querySelector(`[data-grouping-selected-asset="${CSS.escape(assetId)}"]`)) return; const asset = assetsById.get(assetId); if (asset) { selectedList.querySelector('.playlist-grouping-selected-empty')?.remove(); selectedList.insertAdjacentHTML('beforeend', renderSelectedAsset(asset)); syncSelection(); } };
    modal?.querySelector('[data-grouping-toggle-picker]')?.addEventListener('click', () => { const picker = modal.querySelector('[data-grouping-picker]'); const list = modal.querySelector('[data-grouping-picker-list]'); const opened = picker.hidden; picker.hidden = !opened; list.hidden = !opened; modal.classList.toggle('has-grouping-picker', opened); if (opened) modal.querySelector('[data-grouping-picker-search]')?.focus(); });
    modal?.addEventListener('click', (event) => { const add = event.target.closest('[data-grouping-add-asset]'); const remove = event.target.closest('[data-grouping-remove-asset]'); if (add) addAsset(add.dataset.groupingAddAsset); if (remove) { modal.querySelector(`[data-grouping-selected-asset="${CSS.escape(remove.dataset.groupingRemoveAsset)}"]`)?.remove(); syncSelection(); } });
    modal?.querySelector('[data-grouping-picker-search]')?.addEventListener('input', (event) => { const query = event.target.value.trim().toLocaleLowerCase(); modal.querySelectorAll('[data-grouping-picker-asset]').forEach((card) => { card.hidden = !card.textContent.toLocaleLowerCase().includes(query); }); });
    modal?.addEventListener('dragstart', (event) => { const card = event.target.closest('[data-grouping-picker-asset]'); if (!card) return; event.dataTransfer?.setData('text/plain', card.dataset.groupingPickerAsset); if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy'; });
    selectedList?.addEventListener('dragover', (event) => { if (event.dataTransfer?.types.includes('text/plain')) { event.preventDefault(); selectedList.classList.add('is-drop-target'); } });
    selectedList?.addEventListener('dragleave', (event) => { if (!selectedList.contains(event.relatedTarget)) selectedList.classList.remove('is-drop-target'); });
    selectedList?.addEventListener('drop', (event) => { event.preventDefault(); selectedList.classList.remove('is-drop-target'); addAsset(event.dataTransfer?.getData('text/plain') || ''); });
    syncSelection();
    return;
  }
  const sourceId = target.dataset.sourceId || folder?.dataset.sourceId || '';
  const instanceId = target.dataset.instanceId || folder?.dataset.instanceId || folder?.dataset.playlistFolderInstanceId || '';
  if (!sourceId || !instanceId) return;
  const files = [...editor.querySelectorAll('[data-playlist-hidden-drive-item]')].filter((row) => row.dataset.playlistFolderInstanceId === instanceId);
  const currentName = folder?.dataset.playlistSourceName || folder?.querySelector('.playlist-item-main strong')?.textContent?.trim() || 'Pasta do Google Drive';
  const currentItemsPerTurn = Number(folder?.dataset.playlistItemsPerTurn || (folder?.dataset.playlistPlaybackMode === 'ONE_PER_TURN' ? 1 : 0));
  const currentMuted = folder?.dataset.playlistMuted === '1';
  const choices = [...new Set([0, ...Array.from({ length: Math.min(Math.max(files.length, 3), 10) }, (_, index) => index + 1), files.length].filter((value) => value >= 0 && (value === 0 || value <= Math.max(files.length, 1))))];
  const fileCards = files.length ? files.map((row, index) => {
    const name = row.dataset.mediaName || `Arquivo ${index + 1}`;
    const url = row.dataset.mediaUrl || '';
    const mediaType = row.dataset.mediaType || 'IMAGE';
    const metadata = [mediaType, row.dataset.mediaMime?.split('/').pop()?.toUpperCase(), mediaFileSize({ size_bytes: Number(row.dataset.mediaSize || 0) }), mediaFileResolution({ width: Number(row.dataset.mediaWidth || 0), height: Number(row.dataset.mediaHeight || 0) })].filter(Boolean).join(' · ');
    return `<article class="playlist-folder-file-card"><div class="playlist-folder-file-preview">${mediaPreviewButton(url, mediaType, name, url, { eager: index < 4, drive: true })}</div><div class="playlist-folder-file-copy"><strong title="${escapeHtml(name)}">${escapeHtml(name)}</strong><small>${escapeHtml(metadata)}</small><small>${row.dataset.mediaMuted === '1' ? 'Sem áudio aplicado' : 'Áudio original'}</small></div></article>`;
  }).join('') : '<div class="empty">Nenhum arquivo compatível foi encontrado nesta pasta.</div>';
  const body = `<div class="playlist-folder-edit-intro"><p class="muted-copy">Esta é uma ocorrência independente da pasta na playlist. Ela continua sincronizada com o Google Drive do Tec Redes, mas seu nome e suas regras não alteram outra cópia.</p></div><div class="field"><label for="playlist-folder-name">Nome da pasta na playlist</label><input id="playlist-folder-name" name="sourceName" maxlength="140" value="${escapeHtml(currentName)}" required><small class="muted-copy">Esse nome aparece no início do item da playlist.</small></div><div class="playlist-folder-edit-layout"><section class="playlist-folder-files-panel"><div class="playlist-folder-panel-heading"><div><h4>Arquivos da pasta</h4><small>${files.length} arquivo${files.length === 1 ? '' : 's'} sincronizado${files.length === 1 ? '' : 's'}</small></div><span class="badge">Drive público</span></div><div class="playlist-folder-file-list">${fileCards}</div></section><section class="playlist-folder-settings-panel"><div class="playlist-folder-panel-heading"><div><h4>Regras da pasta</h4><small>Aplicadas quando a pasta chegar na playlist</small></div></div><div class="field"><label for="playlist-folder-items-per-turn">Arquivos por rodada</label><select id="playlist-folder-items-per-turn" name="itemsPerTurn">${choices.map((value) => `<option value="${value}" ${value === currentItemsPerTurn ? 'selected' : ''}>${value === 0 ? 'Todos os arquivos em sequência' : `${value} arquivo${value === 1 ? '' : 's'} por rodada`}</option>`).join('')}</select><small class="muted-copy">Com 1, a pasta entrega um arquivo e volta para o restante da playlist. Com 2 ou 3, entrega essa quantidade por rodada.</small></div><label class="playlist-folder-mute-option"><input type="checkbox" name="muted" ${currentMuted ? 'checked' : ''}><span><strong>Aplicar mudo a todos os arquivos</strong><small>Novos arquivos sincronizados também herdarão esta regra.</small></span></label></section></div>`;
  openModal('Editar pasta da playlist', body, 'Salvar configuração', async (form) => {
    const itemsPerTurn = Number(form.get('itemsPerTurn') || 0);
    await request(`/api/org/google-drive/playlist-instances/${encodeURIComponent(instanceId)}`, { method: 'PATCH', body: JSON.stringify({ playlistId: editor.dataset.playlistId, sourceName: form.get('sourceName'), playbackMode: itemsPerTurn === 1 ? 'ONE_PER_TURN' : 'ALL', itemsPerTurn, muted: form.get('muted') === 'on' }) });
    await refreshPlaylistEditor();
    toast('Pasta atualizada.');
  }, 'btn-primary', 'playlist-folder-edit-modal');
}
savePlaylistEditor = async function savePlaylistEditorWithDriveItems(options = {}) { const editor = document.querySelector('[data-playlist-editor]'); if (!editor) return; const allRows = [...editor.querySelectorAll('[data-playlist-item]')]; const entryNodes = [...editor.querySelectorAll('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item]')]; const folderPositions = new Map([...editor.querySelectorAll('[data-playlist-folder-item]')].map((row, index) => [row.dataset.sourceId, entryNodes.indexOf(row)])); const sourceOffsets = new Map(); const items = allRows.map((row, index) => { const input = row.querySelector('[data-playlist-duration]'); const fallback = row.dataset.mediaType === 'IMAGE' ? 10 : -1; let sortOrder = entryNodes.indexOf(row); if (row.hasAttribute('data-playlist-hidden-drive-item')) { const folderPosition = folderPositions.get(row.dataset.playlistSourceId); const offset = sourceOffsets.get(row.dataset.playlistSourceId) || 0; sourceOffsets.set(row.dataset.playlistSourceId, offset + 1); sortOrder = (Number.isFinite(folderPosition) ? folderPosition : index) * 1000 + offset; } else sortOrder = (Number.isFinite(sortOrder) ? sortOrder : index) * 1000; return { mediaAssetId: row.dataset.mediaId, sortOrder, durationSeconds: input?.value === '' || input?.value === undefined ? fallback : Number(input.value) }; }); const base = playlistBase(editor.dataset.orgId); await request(`${base}/playlists/${editor.dataset.playlistId}`, { method: 'PUT', body: JSON.stringify({ name: editor.querySelector('[data-playlist-field="name"]').value, description: editor.dataset.playlistDescription || '', playbackMode: editor.dataset.playlistMode || 'LOOP', items }) }); if (options.refresh !== false) await refreshPlaylistEditor(); };
renumberPlaylistItems = function renumberPlaylistEntries() { const entries = [...document.querySelectorAll('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item]')]; entries.forEach((row, index) => { const order = row.querySelector('.playlist-order'); if (order) order.textContent = String(index + 1); row.querySelector('[data-direction="up"]')?.toggleAttribute('disabled', index === 0); row.querySelector('[data-direction="down"]')?.toggleAttribute('disabled', index === entries.length - 1); }); const folders = document.querySelectorAll('[data-playlist-folder-item]').length; const modules = document.querySelectorAll('[data-playlist-module-resource]').length; const count = document.querySelector('[data-playlist-item-count]'); if (count) count.textContent = `${entries.length + modules} itens`; };
async function loadPlaylistEditor(playlistId, orgId) { const base = playlistBase(orgId); const [detail, media, groupingResult] = await Promise.all([requestCached(`${base}/playlists/${playlistId}`), requestCached(`${base}/media?includeFolders=1`), requestCached(`${base}/playlist-groupings`)]); state.playlistId = playlistId; state.playlistOrganizationId = orgId; state.lastPlaylistId = playlistId; state.lastPlaylistOrganizationId = orgId; const contextualSource = Object.prototype.hasOwnProperty.call(playlistContextualSourceMeta, state.playlistLibrarySource) ? state.playlistLibrarySource : 'files'; state.playlistLibrarySource = contextualSource; state.playlistSection = contextualSource; const playlist = { ...detail.playlist, items: (detail.playlist.items || []).map((item) => ({ ...item, url: `${base}/media/${encodeURIComponent(item.media_asset_id)}/file` })) }; const assets = (media.assets || []).map((asset) => ({ ...asset, url: `${base}/media/${encodeURIComponent(asset.id)}/file` })); state.playlistGroupingAssets = assets; state.playlistGroupings = (groupingResult.groupings || []).map((group) => ({ ...group, items: (group.items || []).map((item) => ({ ...item, url: `${base}/media/${encodeURIComponent(item.media_asset_id)}/file` })) })); preloadPlaylistLibraryThumbnails(assets); return playlistEditorMarkup(playlist, assets, orgId); }
const baseLoadPlaylistEditorWithLibrary = loadPlaylistEditor;
loadPlaylistEditor = async function loadPlaylistEditorWithLibraryMetadata(playlistId, orgId) { const html = await baseLoadPlaylistEditorWithLibrary(playlistId, orgId); state.playlistLibraryAssetMeta = new Map((state.playlistGroupingAssets || []).map((asset) => [asset.id, { createdAt: asset.created_at || asset.updated_at || '' }])); return html; };
async function refreshPlaylistEditor() { if (!state.playlistId) return renderView(); const scrollY = window.scrollY || 0; const contentRoot = document.getElementById('content'); contentRoot.innerHTML = `${programmingSourceTabsMarkup()}${await loadPlaylistEditor(state.playlistId, playlistTargetOrg())}`; syncPlaylistLibrarySearch(contentRoot); syncPlaylistItemSearch(contentRoot); bindVideoThumbnails(contentRoot); revealActiveContentSourceTab(contentRoot); window.requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: 'auto' })); }
async function savePlaylistEditor(options = {}) { const editor = document.querySelector('[data-playlist-editor]'); if (!editor) return; const items = [...editor.querySelectorAll('[data-playlist-item]')].map((row, index) => { const input = row.querySelector('[data-playlist-duration]'); const fallback = row.dataset.mediaType === 'IMAGE' ? 10 : -1; return { mediaAssetId: row.dataset.mediaId, sortOrder: index, durationSeconds: input?.value === '' || input?.value === undefined ? fallback : Number(input.value) }; }); const base = playlistBase(editor.dataset.orgId); await request(`${base}/playlists/${editor.dataset.playlistId}`, { method: 'PUT', body: JSON.stringify({ name: editor.querySelector('[data-playlist-field="name"]').value, description: editor.dataset.playlistDescription || '', playbackMode: editor.dataset.playlistMode || 'LOOP', items }) }); if (options.refresh !== false) await refreshPlaylistEditor(); }
savePlaylistEditor = async function savePlaylistEditorWithFolderState(options = {}) {
  const editor = document.querySelector('[data-playlist-editor]');
  if (!editor) return;
  const allRows = [...editor.querySelectorAll('[data-playlist-item]')];
  const entryNodes = [...editor.querySelectorAll('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item]')];
  const folderPositionByHiddenRow = new Map();
  const currentFolderPositions = new Map();
  let entryIndex = 0;
  allRows.forEach((row) => {
    if (row.matches('[data-playlist-folder-item]')) {
      currentFolderPositions.set(row.dataset.instanceId || row.dataset.sourceId, entryIndex);
      entryIndex += 1;
    } else if (row.hasAttribute('data-playlist-hidden-drive-item')) {
      folderPositionByHiddenRow.set(row, currentFolderPositions.get(row.dataset.playlistFolderInstanceId || row.dataset.playlistSourceId));
    } else {
      entryIndex += 1;
    }
  });
  const sourceOffsets = new Map();
  const items = allRows.map((row, index) => {
    const input = row.querySelector('[data-playlist-duration]');
    const fallback = row.dataset.mediaType === 'IMAGE' ? 10 : -1;
    let sortOrder = entryNodes.indexOf(row);
    if (row.hasAttribute('data-playlist-hidden-drive-item')) {
      const folderPosition = folderPositionByHiddenRow.get(row);
      const offsetKey = Number.isFinite(folderPosition) ? folderPosition : row.dataset.playlistFolderInstanceId || row.dataset.playlistSourceId;
      const offset = sourceOffsets.get(offsetKey) || 0;
      sourceOffsets.set(offsetKey, offset + 1);
      sortOrder = (Number.isFinite(folderPosition) ? folderPosition : index) * 1000 + offset;
    } else sortOrder = (Number.isFinite(sortOrder) ? sortOrder : index) * 1000;
    return { mediaAssetId: row.dataset.mediaId, folderInstanceId: row.dataset.playlistFolderInstanceId || null, zoneId: row.dataset.zoneId || 'main', sortOrder, durationSeconds: input?.value === '' || input?.value === undefined ? fallback : Number(input.value), muted: row.dataset.mediaMuted === '1' ? 1 : 0 };
  });
  const folderInstances = [...editor.querySelectorAll('[data-playlist-folder-item]')].map((row) => ({ id: row.dataset.instanceId || row.dataset.sourceId, sourceName: row.dataset.playlistSourceName || row.querySelector('.playlist-item-main strong')?.textContent?.trim() || 'Pasta do Google Drive', playbackMode: row.dataset.playlistPlaybackMode || 'ALL', itemsPerTurn: Number(row.dataset.playlistItemsPerTurn || 0), muted: row.dataset.playlistMuted === '1', durationSeconds: Number(row.dataset.playlistFolderDuration || 0), sortOrder: currentFolderPositions.get(row.dataset.instanceId || row.dataset.sourceId) ?? 0 }));
  const base = playlistBase(editor.dataset.orgId);
  await request(`${base}/playlists/${editor.dataset.playlistId}`, { method: 'PUT', body: JSON.stringify({ name: editor.querySelector('[data-playlist-field="name"]').value, description: editor.dataset.playlistDescription || '', playbackMode: editor.dataset.playlistMode || 'LOOP', items, folderInstances }) });
  if (options.refresh !== false) await refreshPlaylistEditor();
};
const playlistItemMarkupWithoutMutedState = playlistItemMarkup;
playlistItemMarkup = function playlistItemMarkupWithMutedState(item, index, total = Number.POSITIVE_INFINITY) {
  const markup = playlistItemMarkupWithoutMutedState(item, index, total);
  const marker = `data-playlist-sort-order="${Number(item.sort_order || index)}"`;
  return markup.replace(marker, `${marker} data-media-muted="${item.muted ? '1' : '0'}"`);
};
const playlistItemMarkupWithSearch = playlistItemMarkup;
playlistItemMarkup = function playlistItemMarkupWithSearchData(item, index, total = Number.POSITIVE_INFINITY) {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = playlistItemMarkupWithSearch(item, index, total).trim();
  const row = wrapper.firstElementChild;
  if (row) {
    row.dataset.playlistSearch = normalizeSearch([item.original_filename || item.name || 'Mídia', [item.media_type || 'Arquivo', mediaFileFormat(item), mediaFileSize(item), mediaFileResolution(item)].join(' | ')].join(' '));
    const drag = row.querySelector('.drag-handle');
    const order = row.querySelector('.playlist-order');
    const preview = row.querySelector('.media-preview-trigger');
    const main = row.querySelector('.playlist-item-main');
    const duration = row.querySelector('.playlist-duration');
    const actions = row.querySelector('.playlist-item-actions');
    const primary = document.createElement('div');
    primary.className = 'playlist-item-primary';
    [drag, order, preview, main].filter(Boolean).forEach((element) => primary.append(element));
    const controls = document.createElement('div');
    controls.className = 'playlist-item-controls';
    const settings = document.createElement('div');
    settings.className = 'playlist-item-settings';
    if (duration) {
      const durationField = document.createElement('label');
      durationField.className = 'playlist-item-duration-setting';
      durationField.innerHTML = '<span>Duração</span>';
      durationField.append(duration);
      settings.append(durationField);
    }
    controls.append(settings);
    if (actions) controls.append(actions);
    row.replaceChildren(primary, controls);
    const zones = currentPlaylistFrameZones.filter((zone) => zone.id !== 'footer');
    row.dataset.zoneId = String(item.zone_id || '').toLowerCase() === 'footer'
      ? 'footer'
      : (zones.some((zone) => zone.id === item.zone_id) ? item.zone_id : (zones[0]?.id || 'main'));
  }
  return row?.outerHTML || '';
};
const playlistFolderMarkupWithSearch = playlistFolderMarkup;
playlistFolderMarkup = function playlistFolderMarkupWithSearchData(entry, index, total) {
  const markup = playlistFolderMarkupWithSearch(entry, index, total);
  const wrapper = document.createElement('div');
  wrapper.innerHTML = markup.trim();
  const row = wrapper.firstElementChild;
  const source = entry.source || {};
  const name = source.source_name || source.name || 'Pasta do Google Drive';
  if (row) row.dataset.playlistSearch = normalizeSearch([name, row.querySelector('.playlist-item-meta')?.textContent || ''].join(' '));
  return row?.outerHTML || '';
};
const playlistFolderMarkupWithCopy = playlistFolderMarkup;
playlistFolderMarkup = function playlistFolderMarkupWithCopyAction(entry, index, total) {
  const markup = playlistFolderMarkupWithCopy(entry, index, total);
  const removeButton = '<button class="btn btn-danger icon-btn" type="button" title="Remover pasta da playlist" aria-label="Remover pasta da playlist" data-action="playlist-remove-folder"';
  const copyButton = '<button class="btn btn-ghost icon-btn" type="button" title="Copiar pasta da playlist" aria-label="Copiar pasta da playlist" data-action="playlist-copy-folder"';
  const instanceId = entry.instanceId || entry.source?.id || '';
  const sourceId = entry.sourceId || entry.source?.source_id || '';
  return markup.replace(removeButton, `${copyButton} data-source-id="${escapeHtml(sourceId)}" data-instance-id="${escapeHtml(instanceId)}">${icon('copy')}</button>${removeButton}`);
};
async function uploadPlaylistFiles(files, orgId, folderId = '', options = {}) { if (!files?.length) return []; const selected = [...files]; const form = new FormData(); selected.forEach((file) => form.append('files', file)); if (folderId) form.append('folderId', folderId); const base = playlistBase(orgId); const response = await fetch(`${base}/media`, { method: 'POST', body: form, credentials: 'same-origin', headers: tabRequestHeaders() }); const body = await response.json().catch(() => ({})); if (!response.ok || body.success === false) { const error = new Error(body.message || CLIENT_ERROR_MESSAGE); error.status = response.status; error.code = body.code; error.detail = body.message; throw error; } if (options.refresh !== false) { if (document.querySelector('[data-playlist-editor]')) await refreshPlaylistEditor(); else await renderView(); } return body.assets || []; }
async function uploadNewsLogo(file) { const form = new FormData(); form.append('file', file); const response = await fetch(tabUrl('/api/org/news/logo'), { method: 'POST', body: form, credentials: 'same-origin', headers: tabRequestHeaders() }); const body = await response.json().catch(() => ({})); if (!response.ok || body.success === false) { const error = new Error(body.message || CLIENT_ERROR_MESSAGE); error.status = response.status; error.code = body.code; throw error; } return body.assets || []; }
async function loadOrganizations() { const data = await requestCached('/api/org/children'); const canManage = state.user?.role === 'SUPER_ADMIN' || state.user?.organizationRole === 'ADMIN' || (state.user?.role === 'TENANT_ADMIN' && !state.user?.organizationRole); return `<div class="view-header"><div><h2>Empresas vinculadas</h2><p>Organizações filhas do seu escopo Tech Player</p></div><button class="btn btn-primary" data-action="new-organization">${icon('plus')}Nova empresa</button></div><section class="panel"><div class="panel-header"><h3>Empresas</h3><small>${data.organizations.length} registros</small></div>${data.organizations.length ? `<div class="table-wrap"><table><thead><tr><th>Empresa</th><th>Licenças</th><th>Em uso</th><th>Usuários</th><th>Ações</th></tr></thead><tbody>${data.organizations.map((o) => `<tr><td><strong>${escapeHtml(o.name)}</strong><br>${badge(o.status)}</td><td>${o.total_licenses || 0}</td><td>${o.used_licenses || 0}</td><td>${o.users || 0}</td><td><div class="actions table-actions organization-actions"><button class="btn btn-secondary icon-btn" title="Abrir empresa" aria-label="Abrir empresa" data-action="organization-detail" data-id="${o.id}" data-name="${escapeHtml(o.name)}">${icon('folderOpen')}</button>${canManage ? `${o.status === 'SUSPENDED' ? `<button class="btn btn-secondary icon-btn" title="Reativar empresa" aria-label="Reativar empresa" data-action="reactivate-organization" data-id="${o.id}" data-name="${escapeHtml(o.name)}">${icon('play')}</button>` : `<button class="btn btn-danger icon-btn" title="Suspender empresa" aria-label="Suspender empresa" data-action="suspend-organization" data-id="${o.id}" data-name="${escapeHtml(o.name)}">${icon('pause')}</button>`}<button class="btn btn-ghost icon-btn" title="Editar empresa" aria-label="Editar empresa" data-action="edit-organization" data-id="${o.id}" data-name="${escapeHtml(o.name)}">${icon('edit')}</button><button class="btn btn-danger icon-btn" title="Excluir empresa" aria-label="Excluir empresa" data-action="delete-organization" data-id="${o.id}" data-name="${escapeHtml(o.name)}">${icon('trash')}</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nenhuma empresa vinculada.</div>'}</section>`; }
async function loadOrganizationDetail(orgId, orgName, tab='summary') { const data=await Promise.all([request(`/api/organizations/${orgId}/licenses`),request(`/api/organizations/${orgId}/users`),request(`/api/organizations/${orgId}/entitlements`),request(`/api/organizations/${orgId}/permissions`),request(`/api/organizations/${orgId}/audit`)]); const licenses=data[0].licenses, users=data[1].users, modules=data[2].entitlements, permissions=data[3].permissions, audit=data[4].audit; const moduleCatalog=['Imagem','Vídeo','Instagram','YouTube','Google Drive','TikTok','RSS','Relatórios']; const permissionCatalog=['conteúdo:visualizar','conteúdo:criar','conteúdo:editar','conteúdo:excluir','YouTube:visualizar','Instagram:visualizar','Drive:visualizar','usuários:visualizar','relatórios:visualizar','licenças:visualizar','terminais:visualizar','Players:visualizar']; const moduleRows=moduleCatalog.map(feature=>modules.find(x=>x.feature===feature)||{feature,enabled:false}); const permissionRows=permissionCatalog.map(permission=>permissions.find(x=>x.permission===permission)||{permission,enabled:false}); const labels={summary:'Resumo',licenses:'Licenças',terminals:'Terminais',players:'Players',users:'Usuários',modules:'Módulos',permissions:'Permissões',audit:'Auditoria'}; let body=''; if(tab==='licenses') body=licenseTable(licenses,false); else if(tab==='users') body='<div class="table-wrap"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Role</th><th>Status</th></tr></thead><tbody>'+users.map(u=>'<tr><td>'+escapeHtml(u.name)+'</td><td>'+escapeHtml(u.email)+'</td><td>'+escapeHtml(u.role)+'</td><td>'+badge(u.status)+'</td></tr>').join('')+'</tbody></table></div>'; else if(tab==='modules') body='<div class="actions"><button class="btn btn-secondary">Habilitar todos</button><button class="btn btn-ghost">Desabilitar todos</button></div><div class="detail-list">'+moduleRows.map(x=>detailRow(x.feature,badge(x.enabled?'ACTIVE':'SUSPENDED'))).join('')+'</div>'; else if(tab==='permissions') body='<div class="actions"><button class="btn btn-secondary">Habilitar todos</button><button class="btn btn-ghost">Desabilitar todos</button></div><div class="detail-list">'+permissionRows.map(x=>detailRow(x.permission,badge(x.enabled?'ACTIVE':'SUSPENDED'))).join('')+'</div>'; else if(tab==='audit') body='<div class="table-wrap"><table><thead><tr><th>Data</th><th>Ação</th><th>Entidade</th><th>Motivo</th></tr></thead><tbody>'+audit.map(a=>'<tr><td>'+date(a.created_at)+'</td><td>'+escapeHtml(a.action)+'</td><td>'+escapeHtml(a.entity_type)+'</td><td>'+escapeHtml(a.reason||'—')+'</td></tr>').join('')+'</tbody></table></div>'; else if(tab==='terminals'||tab==='players') body='<div class="empty">Nenhum terminal no escopo desta organização.</div>'; else body='<div class="cards">'+statCard('Licenças alocadas',licenses.length,'blue','licenses')+statCard('Disponíveis',licenses.filter(l=>l.status==='AVAILABLE').length,'green','overview')+statCard('Usuários',users.length,'purple','customers')+statCard('Players',0,'amber','terminals')+'</div>'; const nav=Object.keys(labels); return '<div class="view-header organization-detail-header"><div class="detail-title"><h2>'+escapeHtml(orgName)+'</h2><p>Cliente selecionado: '+escapeHtml(orgName)+' · escopo organizacional</p></div><button class="btn btn-ghost back-link organization-back-link" data-action="back-to-clients">← Voltar</button></div><div class="tabs">'+nav.map(x=>'<button class="btn '+(tab===x?'btn-primary':'btn-ghost')+'" data-action="organization-tab" data-id="'+orgId+'" data-name="'+escapeHtml(orgName)+'" data-tab="'+x+'">'+labels[x]+'</button>').join('')+'</div><section class="panel"><div class="panel-header"><h3>'+labels[tab]+'</h3></div>'+body+'</section>'; }

function activationTable(activations, admin) { if (!activations.length) return `<div class="empty"><strong>Nenhum dispositivo aguardando ativação</strong>Quando uma TV solicitar acesso, ela aparecerá aqui.</div>`; return `<div class="table-wrap"><table><thead><tr><th>Código</th><th>Dispositivo</th>${admin ? '<th>Cliente</th>' : ''}<th>Criada em</th><th>Expira em</th><th>Status</th>${!admin ? '<th>Ações</th>' : ''}</tr></thead><tbody>${activations.map((a) => `<tr><td><strong class="activation-code">${escapeHtml(a.activation_code)}</strong></td><td>${escapeHtml(a.manufacturer)} · ${escapeHtml(a.model)}<br><small class="muted-copy">${escapeHtml(a.device_uuid)}</small></td>${admin ? `<td>${escapeHtml(a.customer_name || 'Aguardando cliente')}</td>` : ''}<td>${date(a.created_at)}</td><td>${date(a.expires_at)}</td><td>${badge(a.status)}</td>${!admin ? `<td>${a.status === 'PENDING' ? `<button class="btn btn-primary" data-action="activate-request" data-code="${escapeHtml(a.activation_code)}">${icon('activations')}Ativar</button>` : '—'}</td>` : ''}</tr>`).join('')}</tbody></table></div>`; }
async function loadActivations() {
  const admin = state.user.role === 'SUPER_ADMIN';
  const data = await requestCached(admin ? '/api/admin/activations' : '/api/studio/activations');
  const action = admin ? '' : `<button class="btn btn-primary" type="button" data-action="activate-screen">${icon('monitor')}Ativar tela</button>`;
  return `<div class="view-header"><div><h2>Ativações</h2><p>Códigos temporários e aprovação de dispositivos</p></div>${action}</div><section class="panel"><div class="panel-header"><h3>Solicitações recentes</h3><small>código válido por 15 minutos</small></div>${activationTable(data.activations, admin)}</section>`;
}

const ORGANIZATION_ACCESS = { modules: [{ key: 'image', label: 'Imagem' }, { key: 'video', label: 'Vídeo' }, { key: 'instagram', label: 'Instagram' }, { key: 'youtube', label: 'YouTube' }, { key: 'google_drive', label: 'Google Drive' }, { key: 'tiktok', label: 'TikTok' }, { key: 'rss', label: 'RSS' }, { key: 'reports', label: 'Relatórios' }], permissions: [{ key: 'content.view', label: 'Conteúdo: visualizar' }, { key: 'content.create', label: 'Conteúdo: criar' }, { key: 'content.edit', label: 'Conteúdo: editar' }, { key: 'content.delete', label: 'Conteúdo: excluir' }, { key: 'youtube.view', label: 'YouTube: visualizar' }, { key: 'instagram.view', label: 'Instagram: visualizar' }, { key: 'drive.view', label: 'Google Drive: visualizar' }, { key: 'users.view', label: 'Usuários: visualizar' }, { key: 'reports.view', label: 'Relatórios: visualizar' }, { key: 'licenses.view', label: 'Licenças: visualizar' }, { key: 'terminals.view', label: 'Terminais: visualizar' }, { key: 'players.view', label: 'Players: visualizar' }] };
const baseLoadOrganizationDetail = loadOrganizationDetail;
loadOrganizationDetail = async function loadOrganizationDetailWithAccessCatalog(orgId, orgName, tab = 'summary') { const html = await baseLoadOrganizationDetail(orgId, orgName, tab); const catalog = ORGANIZATION_ACCESS[tab]; if (!catalog) return html; const resource = tab === 'modules' ? 'entitlements' : 'permissions'; const data = await request(`/api/organizations/${encodeURIComponent(orgId)}/${resource}`); const field = tab === 'modules' ? 'feature' : 'permission'; const values = data[resource] || []; const rows = catalog.map(item => { const current = values.find(value => value[field] === item.key); return detailRow(item.label, badge(current?.enabled ? 'ACTIVE' : 'SUSPENDED')); }).join(''); const panelStart = html.lastIndexOf('<section class="panel">'); const action = tab === 'modules' ? 'modules' : 'permissions'; const title = tab === 'modules' ? 'Módulos' : 'Permissões'; const panel = `<section class="panel organization-access-panel"><div class="panel-header"><div><h3>${title}</h3><small>Controle o acesso disponível para esta organização.</small></div></div><div class="actions organization-access-actions"><button class="btn btn-secondary" data-action="${action}-all">Habilitar todos</button><button class="btn btn-ghost" data-action="${action}-none">Desabilitar todos</button><button class="btn btn-primary" data-action="${action}-save">Salvar</button></div><div class="detail-list organization-access-list">${rows}</div></section>`; return panelStart >= 0 ? `${html.slice(0, panelStart)}${panel}` : html; };

const AUDIT_ENTITY_LABELS = { LICENSE: 'Licença', MEMBERSHIP: 'Usuário', ORGANIZATION: 'Empresa', TERMINAL: 'Terminal', DEVICE: 'Dispositivo', MEDIA_ASSET: 'Arquivo', PLAYLIST: 'Playlist', WHITE_LABEL: 'Personalização', ANDROID_BUILD: 'Versão do aplicativo' };
function auditEntityLabel(entity) { return AUDIT_ENTITY_LABELS[entity] || String(entity || '—').replace(/_/g, ' ').toLowerCase().replace(/^./, value => value.toUpperCase()); }
function auditReasonLabel(reason) { return ({ PAYMENT_OVERDUE: 'Pagamento em atraso', ADMINISTRATIVE: 'Administrativo', CONTRACT_ENDED: 'Contrato encerrado', OTHER: 'Outro', TERMINAL_REACTIVATION: 'Reativação do terminal' })[reason] || reason || '—'; }
const baseLoadOrganizationDetailWithAccessCatalog = loadOrganizationDetail;
loadOrganizationDetail = async function loadOrganizationDetailWithAuditLabels(orgId, orgName, tab = 'summary') { const html = await baseLoadOrganizationDetailWithAccessCatalog(orgId, orgName, tab); if (tab !== 'audit') return html; const data = await request(`/api/organizations/${encodeURIComponent(orgId)}/audit`); const rows = (data.audit || []).map(item => `<tr><td>${date(item.created_at)}</td><td>${auditBadge(item.action)}</td><td>${escapeHtml(auditEntityLabel(item.entity_type))}</td><td>${escapeHtml(auditReasonLabel(item.reason))}</td></tr>`).join(''); const panelStart = html.lastIndexOf('<section class="panel">'); const panel = `<section class="panel organization-audit-panel"><div class="panel-header"><div><h3>Auditoria</h3><small>Histórico das ações desta organização.</small></div></div>${rows ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Ação</th><th>Entidade</th><th>Motivo</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty">Nenhuma ação registrada para esta organização.</div>'}</section>`; return panelStart >= 0 ? `${html.slice(0, panelStart)}${panel}` : html; };
const baseLoadOrganizationDetailWithAuditLabels = loadOrganizationDetail;
loadOrganizationDetail = async function loadOrganizationDetailWithUserActions(orgId, orgName, tab = 'summary') { const html = await baseLoadOrganizationDetailWithAuditLabels(orgId, orgName, tab); if (tab !== 'users') return html; const data = await request(`/api/organizations/${encodeURIComponent(orgId)}/users`); const rows = (data.users || []).map(user => `<tr><td>${escapeHtml(user.name)}</td><td>${escapeHtml(user.email)}</td><td>${escapeHtml(user.role)}</td><td><span class="organization-user-status">${badge(user.status)}</span></td><td><button type="button" class="btn btn-ghost organization-user-edit-button" title="Editar usuário" aria-label="Editar usuário" data-action="target-edit-user" data-id="${escapeHtml(user.id)}" data-name="${escapeHtml(user.name)}" data-email="${escapeHtml(user.email)}" data-role="${escapeHtml(user.role)}" data-status="${escapeHtml(user.status)}">${icon('edit')}Editar</button></td></tr>`).join(''); const panelStart = html.lastIndexOf('<section class="panel">'); const panel = `<section class="panel"><div class="panel-header"><h3>Usuários</h3></div>${rows ? `<div class="table-wrap"><table class="organization-users-table"><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Status</th><th>Ações</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty">Nenhum usuário cadastrado.</div>'}</section>`; return panelStart >= 0 ? `${html.slice(0, panelStart)}${panel}` : html; };

async function loadContentExposureReport() { const admin = state.user.role === 'SUPER_ADMIN'; const endpoint = admin ? '/api/admin/reports/playback' : '/api/studio/reports/playback'; const query = new URLSearchParams(); if (state.reportFilters.from) query.set('from', state.reportFilters.from); if (state.reportFilters.to) query.set('to', state.reportFilters.to); const data = await requestCached(`${endpoint}${query.toString() ? `?${query}` : ''}`); state.reportData = data; const summary = data.summary || {}; const total = Number(summary.total_plays || 0); const contents = Number(summary.unique_assets || 0); const players = Number(summary.unique_terminals || 0); const rows = (data.content || []).slice().sort((a,b) => Number(b.play_count || 0) - Number(a.play_count || 0)).slice(0, 10).map((row) => `<tr><td><strong>${escapeHtml(row.original_filename)}</strong></td><td>${row.play_count || 0}</td><td>${row.terminal_count || 0}</td></tr>`).join(''); const metric = (symbol, value, label) => `<div class="content-report-metric"><span>${icon(symbol)}</span><strong>${value}</strong><small>${label}</small></div>`; return `<div class="content-report-page"><div class="content-report-header"><div><span class="eyebrow">RELATÓRIO</span><h2>Exibição de Conteúdo</h2></div><div class="content-report-export"><button class="btn btn-ghost" data-action="reports-export" data-report-export-format="csv">${icon('download')} CSV</button><button class="btn btn-ghost" data-action="reports-export" data-report-export-format="pdf">${icon('reportPdf')} PDF</button></div></div><div class="content-report-layout"><aside class="content-report-filters panel"><strong>PERÍODO</strong><div class="content-report-dates"><input type="date" data-report-filter="from" value="${escapeHtml(state.reportFilters.from)}"><input type="date" data-report-filter="to" value="${escapeHtml(state.reportFilters.to)}"></div><div class="content-report-presets"><button>Hoje</button><button>7 dias</button><button class="is-active">30 dias</button><button>90 dias</button><button>Este mês</button><button>Mês passado</button></div><strong class="content-report-filter-title">FILTRAR POR</strong>${['Tela','Conteúdo','Playlist','Canal'].map((label) => `<button class="content-report-filter-row" type="button">${icon('eye')}<span>${label}</span><b>⌄</b></button>`).join('')}<button class="content-report-clear" type="button">Limpar filtros ↻</button></aside><main class="content-report-main"><div class="content-report-status"><i></i>${total} exibições · atualizado agora</div><div class="content-report-metrics">${metric('eye', total, 'exibições no período')}${metric('image', contents, 'conteúdos exibidos')}${metric('chart', players, 'média por dia com exibição')}${metric('refresh', '—', 'dia de pico')}</div><div class="content-report-chart-grid"><section class="panel content-report-chart"><div class="panel-header"><h3>${icon('chart')} Exibições por dia</h3><small>BARRAS + MÉDIA MÓVEL DE 7 DIAS</small></div><div class="content-report-empty">${icon('eye')}<span>${total ? `${total} exibições registradas no período.` : 'Nenhuma exibição no período e filtros escolhidos.'}</span></div></section><section class="panel content-report-chart"><div class="panel-header"><h3>${icon('tag')} Por etiqueta</h3><small>10 MAIORES</small></div><div class="content-report-empty">${icon('tag')}<span>Nenhuma etiqueta registrada no período.</span></div></section></div><section class="panel content-report-ranking"><div class="panel-header"><h3>${icon('list')} Ranking de conteúdos</h3><small>MAIS EXIBIDOS PRIMEIRO</small></div>${rows ? `<div class="table-wrap"><table><thead><tr><th>Conteúdo</th><th>Exibições</th><th>Players</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="content-report-empty">Nenhuma exibição no período e filtros escolhidos.</div>'}</section></main></div></div>`; }
function reportExportLines() {
  const data = state.reportData || {}; const summary = data.summary || {}; const t = translateText;
  const organization = document.querySelector('[data-report-organization] option:checked')?.textContent?.trim() || state.user?.organizationName || (currentLanguage() === 'en' ? 'My company' : currentLanguage() === 'es' ? 'Mi empresa' : 'Minha empresa');
  const asset = document.querySelector('[data-report-asset] option:checked')?.textContent?.trim() || t('Todos os arquivos');
  const rangeSeparator = currentLanguage() === 'en' ? 'to' : currentLanguage() === 'es' ? 'hasta' : 'até';
  const lines = [t('RELATÓRIO DE REPRODUÇÕES'), `${t('Empresa')}: ${organization}`, `${t('Arquivo')}: ${asset}`, `${t('Período')}: ${state.reportFilters.from || '—'} ${rangeSeparator} ${state.reportFilters.to || '—'}`, '', `${t('Reproduções')}: ${summary.total_plays || 0} | ${t('Conteúdos')}: ${summary.unique_assets || 0} | ${t('Players')}: ${summary.unique_terminals || 0}`, '', t('RESUMO POR CONTEÚDO')];
  if (data.content?.length) data.content.forEach((row) => lines.push(`${row.original_filename} · ${t(row.media_type)} · ${row.play_count} ${t('reproduções')} · ${row.terminal_count} ${t('players')}`)); else lines.push(t('Nenhuma reprodução registrada no período.'));
  lines.push('', t('HORÁRIOS DAS EXIBIÇÕES'));
  if (data.events?.length) data.events.forEach((row) => lines.push(`${date(row.played_at)} · ${row.original_filename} · ${row.playlist_name} · ${row.terminal_name} · ${row.device_uuid}`)); else lines.push(t('O player ainda não informou nenhuma exibição.'));
  return lines;
}
function normalizeReportExportText(value) { return String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, '?'); }
function wrapReportExportLine(value, width = 104) { const text = normalizeReportExportText(value); if (!text) return ['']; const words = text.split(/\s+/); const lines = []; let line = ''; words.forEach((word) => { if (!line) line = word; else if (`${line} ${word}`.length <= width) line += ` ${word}`; else { lines.push(line); line = word; } }); if (line) lines.push(line); return lines; }
function downloadReportBlob(blob, filename) { if (!blob) return; const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = filename; document.body.appendChild(link); link.click(); window.setTimeout(() => { link.remove(); URL.revokeObjectURL(url); }, 0); }
function downloadReportImage(lines) { const lineHeight = 25; const margin = 54; const canvas = document.createElement('canvas'); canvas.width = 1500; canvas.height = Math.max(720, margin * 2 + lines.length * lineHeight); const context = canvas.getContext('2d'); context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height); context.fillStyle = '#0b1730'; context.font = '600 22px Segoe UI, Arial, sans-serif'; const sectionSummary = translateText('RESUMO POR CONTEÚDO'); const sectionTimes = translateText('HORÁRIOS DAS EXIBIÇÕES'); lines.forEach((line, index) => { if (index === 0) { context.font = '700 30px Segoe UI, Arial, sans-serif'; context.fillStyle = '#07152c'; } else if (line === sectionSummary || line === sectionTimes) { context.font = '700 18px Segoe UI, Arial, sans-serif'; context.fillStyle = '#075f92'; } else { context.font = '600 18px Segoe UI, Arial, sans-serif'; context.fillStyle = '#26364d'; } context.fillText(String(line).slice(0, 150), margin, margin + index * lineHeight); }); canvas.toBlob((blob) => downloadReportBlob(blob, `relatorio-reproducoes-${new Date().toISOString().slice(0, 10)}.png`), 'image/png'); }
function pdfEscape(value) { return normalizeReportExportText(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'); }
function downloadReportPdf(lines) { const wrapped = lines.flatMap((line) => wrapReportExportLine(line)); const pageSize = 52; const pages = []; for (let index = 0; index < wrapped.length; index += pageSize) pages.push(wrapped.slice(index, index + pageSize)); const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']; const pageRefs = []; pages.forEach((page) => { const pageRef = objects.length + 1; const contentRef = pageRef + 1; pageRefs.push(pageRef); const stream = `BT\n/F1 10 Tf\n42 750 Td\n${page.map((line, index) => `${index ? '0 -14 Td ' : ''}(${pdfEscape(line)}) Tj`).join('\n')}\nET`; objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentRef} 0 R >>`); objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`); }); objects[1] = `<< /Type /Pages /Kids [${pageRefs.map((ref) => `${ref} 0 R`).join(' ')}] /Count ${pages.length} >>`; let pdf = '%PDF-1.4\n'; const offsets = [0]; objects.forEach((object, index) => { offsets[index + 1] = pdf.length; pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; }); const xref = pdf.length; pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n `).join('\n')}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`; downloadReportBlob(new Blob([pdf], { type: 'application/pdf' }), `relatorio-reproducoes-${new Date().toISOString().slice(0, 10)}.pdf`); }
function downloadReportCsv() { const data = state.reportData || {}; const rows = [['Conteúdo', 'Tipo', 'Reproduções', 'Players', 'Primeira exibição', 'Última exibição'], ...(data.content || []).map((row) => [row.original_filename, row.media_type, row.play_count, row.terminal_count, row.first_played_at || '', row.last_played_at || ''])]; const csv = rows.map((row) => row.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(';')).join('\r\n'); downloadReportBlob(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), `relatorio-exibicao-conteudo-${new Date().toISOString().slice(0, 10)}.csv`); }
function downloadPlaybackReport() { if (!state.reportData) return; const format = document.querySelector('[data-report-format]')?.value || state.reportExportFormat; const lines = reportExportLines(); if (format === 'csv') downloadReportCsv(); else downloadReportPdf(lines); }
async function loadReports() { const admin = state.user.role === 'SUPER_ADMIN'; let customers = []; if (admin) { customers = (await requestCached('/api/admin/customers')).customers || []; if (state.reportOrganizationId && !customers.some((customer) => `customer-${customer.id}` === state.reportOrganizationId)) state.reportOrganizationId = ''; } let assets = []; if (!admin || state.reportOrganizationId) { const mediaEndpoint = admin ? `/api/admin/media?organizationId=${encodeURIComponent(state.reportOrganizationId)}` : '/api/org/media'; assets = (await requestCached(mediaEndpoint)).assets || []; if (state.reportAssetId && !assets.some((asset) => asset.id === state.reportAssetId)) state.reportAssetId = ''; } else state.reportAssetId = ''; const query = new URLSearchParams(); if (admin && state.reportOrganizationId) query.set('organizationId', state.reportOrganizationId); if (state.reportAssetId) query.set('assetId', state.reportAssetId); if (state.reportFilters.from) query.set('from', state.reportFilters.from); if (state.reportFilters.to) query.set('to', state.reportFilters.to); const endpoint = admin ? '/api/admin/reports/playback' : '/api/studio/reports/playback'; const data = await requestCached(`${endpoint}${query.toString() ? `?${query}` : ''}`); state.reportData = data; const summary = data.summary || {}; const organizationFilter = admin ? `<label class="report-filter-field"><span>Empresa</span><select data-report-organization aria-label="Empresa"><option value="">Todos os clientes</option>${customers.map((customer) => `<option value="customer-${escapeHtml(customer.id)}" ${state.reportOrganizationId === `customer-${customer.id}` ? 'selected' : ''}>${escapeHtml(customer.name)}</option>`).join('')}</select></label>` : ''; const assetPlaceholder = admin && !state.reportOrganizationId ? 'Selecione uma empresa primeiro' : assets.length ? 'Todos os arquivos' : 'Nenhum arquivo disponível'; const assetFilter = `<label class="report-filter-field report-file-filter"><span>Arquivo do relatório</span><select data-report-asset aria-label="Arquivo do relatório" ${admin && !state.reportOrganizationId ? 'disabled' : ''}><option value="">${assetPlaceholder}</option>${assets.map((asset) => `<option value="${escapeHtml(asset.id)}" ${state.reportAssetId === asset.id ? 'selected' : ''}>${escapeHtml(asset.original_filename)} · ${escapeHtml(mediaFileFormat(asset))}</option>`).join('')}</select></label>`; const filters = `<div class="filters report-filters">${organizationFilter}${assetFilter}<label class="report-filter-field"><span>De</span><input type="date" data-report-filter="from" value="${escapeHtml(state.reportFilters.from)}"></label><label class="report-filter-field"><span>Até</span><input type="date" data-report-filter="to" value="${escapeHtml(state.reportFilters.to)}"></label><label class="report-filter-field report-format-filter"><span>Formato</span><select data-report-format aria-label="Formato do relatório"><option value="pdf" ${state.reportExportFormat === 'pdf' ? 'selected' : ''}>PDF</option><option value="image" ${state.reportExportFormat === 'image' ? 'selected' : ''}>Imagem</option></select></label><button class="btn btn-primary" data-action="reports-generate">${icon('refresh')}Gerar relatório</button><button class="btn btn-secondary report-export-button" data-action="reports-export">${icon('download')}Baixar relatório</button></div>`; const contentRows = (data.content || []).map((row) => `<tr><td><strong>${escapeHtml(row.original_filename)}</strong></td><td>${escapeHtml(row.media_type)}</td><td>${row.play_count}</td><td>${row.terminal_count}</td><td>${date(row.first_played_at)}</td><td>${date(row.last_played_at)}</td></tr>`).join(''); const eventRows = (data.events || []).map((row) => `<tr><td>${date(row.played_at)}</td><td><strong>${escapeHtml(row.original_filename)}</strong><br><small>${escapeHtml(row.media_type)}</small></td><td>${escapeHtml(row.playlist_name)}</td><td>${escapeHtml(row.terminal_name)}</td><td><small>${escapeHtml(row.device_uuid)}</small></td></tr>`).join(''); return `<div class="view-header"><div><h2>Relatórios</h2><p>Exibições de conteúdo nos players</p></div></div><section class="panel reports-panel"><div class="panel-header"><div><h3>Reproduções</h3><small>Horários e quantidade de vezes que cada conteúdo foi exibido</small></div></div>${filters}<div class="cards report-metrics">${statCard('Reproduções', summary.total_plays || 0, 'blue', 'play')} ${statCard('Conteúdos', summary.unique_assets || 0, 'green', 'playlists')} ${statCard('Players', summary.unique_terminals || 0, 'purple', 'terminals')}</div></section><section class="panel"><div class="panel-header"><div><h3>Resumo por conteúdo</h3><small>Contagem consolidada no período</small></div></div>${contentRows ? `<div class="table-wrap"><table><thead><tr><th>Conteúdo</th><th>Tipo</th><th>Reproduções</th><th>Players</th><th>Primeira exibição</th><th>Última exibição</th></tr></thead><tbody>${contentRows}</tbody></table></div>` : '<div class="empty">Nenhuma reprodução registrada no período.</div>'}</section><section class="panel"><div class="panel-header"><div><h3>Horários das exibições</h3><small>Últimas passagens registradas</small></div><small>${data.events?.length || 0} registros</small></div>${eventRows ? `<div class="table-wrap"><table><thead><tr><th>Horário</th><th>Conteúdo</th><th>Playlist</th><th>Terminal</th><th>Dispositivo</th></tr></thead><tbody>${eventRows}</tbody></table></div>` : '<div class="empty">O player ainda não informou nenhuma exibição.</div>'}</section>`; }

async function loadAudit() { const customers = state.user.role === 'SUPER_ADMIN' ? (await requestCached('/api/admin/customers')).customers : []; const query = new URLSearchParams(); if (state.auditFilters.customerId) query.set('customerId', state.auditFilters.customerId); if (state.auditFilters.actionGroup) query.set('actionGroup', state.auditFilters.actionGroup); if (state.auditFilters.action) query.set('action', state.auditFilters.action); const data = await request(`/api/admin/audit${query.toString() ? `?${query}` : ''}`); const actions = [...new Set(data.audit.map((item) => item.action))].sort(); const filters = `<div class="filters audit-filters"><select data-audit-filter="customerId"><option value="">Todos os clientes</option>${customers.map((c) => `<option value="${c.id}" ${state.auditFilters.customerId === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}</select><select data-audit-filter="actionGroup"><option value="">Todas as ações</option>${Object.entries(AUDIT_GROUP_LABELS).map(([value, label]) => `<option value="${value}" ${state.auditFilters.actionGroup === value ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('')}</select><select data-audit-filter="action" ${actions.length ? '' : 'disabled'}><option value="">Ação específica</option>${actions.map((a) => `<option value="${escapeHtml(a)}" ${state.auditFilters.action === a ? 'selected' : ''}>${escapeHtml(auditActionLabel(a))}</option>`).join('')}</select></div>`; return `<div class="view-header"><div><h2>Auditoria</h2><p>Registro das ações administrativas</p></div></div><section class="panel"><div class="panel-header"><div><h3>Eventos</h3><small>Filtre por cliente, categoria ou ação específica</small></div><small>${data.audit.length} registros</small></div>${filters}${data.audit.length ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Ação</th><th>Cliente</th><th>Responsável</th><th>Motivo</th></tr></thead><tbody>${data.audit.map((a) => `<tr><td>${date(a.created_at)}</td><td>${auditBadge(a.action)}</td><td>${escapeHtml(a.customer_name || '—')}</td><td>${escapeHtml(a.actor_name || 'Player')}</td><td>${escapeHtml(a.reason || '—')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nenhuma ação registrada para este filtro.</div>'}</section>`; }

async function renderView() {
  const renderGeneration = activeRenderGeneration;
  const preserveWhiteLabelScroll = Boolean(state.organizationId && state.organizationTab === 'white-label');
  const scrollY = preserveWhiteLabelScroll ? (window.scrollY || document.documentElement.scrollTop || 0) : 0;
  setHeader();
  renderNav();
  try {
    const html = state.organizationId && state.organizationTab === 'white-label' ? await loadWhiteLabelView()
      : state.organizationId && state.organizationTab === 'children' ? await loadOrganizationChildrenPicker()
        : state.organizationId && state.view === 'overview' ? await loadOverview()
          : state.organizationId && state.view === 'organizations' ? await loadOrganizationDetail(state.organizationId,state.organizationName,state.organizationTab)
            : state.view === 'overview' ? await loadOverview()
              : state.view === 'customers' ? await loadCustomers()
                : state.view === 'organizations' ? await loadOrganizations()
                  : state.view === 'licenses' ? await loadLicenses()
                    : state.view === 'terminals' ? await loadTerminals()
                      : state.view === 'news' ? newsViewShellMarkup()
                        : state.view === 'contents' ? state.contentSection === 'files' ? await loadMediaLibrary() : await loadProgrammingPlaceholder(state.contentSection)
                          : state.view === 'playlists' ? (state.playlistId ? await loadPlaylistEditor(state.playlistId, playlistTargetOrg()) : state.playlistSection === 'external' ? loadProgrammingPlaceholder(state.playlistSection) : await loadPlaylists())
                            : state.view === 'activations' ? await loadTerminals()
                              : state.view === 'personalization' ? await loadPersonalizationView()
                                : state.view === 'reports' ? reportSection === 'content' ? await loadContentExposureReport() : await loadReports()
                                  : await loadAudit();
    if (renderGeneration !== renderViewGeneration) return;
    const contentRoot = document.getElementById('content');
    contentRoot.innerHTML = state.view === 'playlists' && state.playlistId
        ? `${programmingSourceTabsMarkup()}${html}`
        : state.view === 'contents' ? `${contentsSourceTabsMarkup()}${html}` : html;
    revealActiveContentSourceTab(contentRoot);
    bindImageThumbnails(contentRoot);
    bindVideoThumbnails(contentRoot);
    if (state.view === 'personalization') {
      ensureStudioPrimaryColorControl();
      bindStudioBackgroundMode();
      bindStudioBackgroundUpload();
      syncStudioBackgroundFields();
      syncStudioBackgroundPreview();
    }
    if (state.view === 'licenses') applyLicenseSearch();
    if (state.view === 'playlists' && !state.playlistId && document.querySelector('[data-playlist-search]')) {
      applyPlaylistSearch();
      bindPlaylistCarousels(contentRoot);
    }
    if (state.view === 'playlists' && state.playlistId) {
      syncPlaylistLibrarySearch(contentRoot);
      syncPlaylistItemSearch(contentRoot);
    }
    if (state.view === 'overview') window.requestAnimationFrame(initDashboardWidgets);
    if (preserveWhiteLabelScroll) window.requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: 'auto' }));
  } catch (error) {
    if (renderGeneration !== renderViewGeneration) return;
    if (error.status === 401) return showLogin();
    console.warn('[TechPlay] Não foi possível carregar a tela.', error);
    throw error;
  }
}

function openModal(title, body, submitLabel, onSubmit, submitTone = 'btn-primary', modalClass = '') { const root = document.getElementById('modalRoot'); root.innerHTML = `<div class="modal-backdrop" data-close-modal><form class="modal ${escapeHtml(modalClass)}" id="activeModal"><div class="modal-header"><h3>${escapeHtml(title)}</h3></div><div class="modal-body">${body}</div><div class="modal-footer"><button type="button" class="btn btn-ghost" data-close-modal>Cancelar</button><button type="submit" class="btn ${submitTone}">${escapeHtml(submitLabel)}</button></div></form></div>`; root.querySelector('.modal-backdrop').addEventListener('click', (event) => { if (event.target.dataset.closeModal !== undefined) root.innerHTML = ''; }); root.querySelector('#activeModal').addEventListener('submit', async (event) => { event.preventDefault(); const button = event.currentTarget.querySelector('button[type=submit]'); button.disabled = true; try { const result = await onSubmit(new FormData(event.currentTarget)); if (result === false) { button.disabled = false; return; } root.innerHTML = ''; await renderView(); } catch (error) { toast(error.message, true); button.disabled = false; } }); }
function customerForm() { return `<div class="field"><label>Nome do cliente</label><input name="name" required placeholder="Coca-Cola"></div><div class="field"><label>Nome do administrador (opcional)</label><input name="adminName" placeholder="Administrador"></div><div class="field"><label>E-mail do administrador (opcional)</label><input name="adminEmail" type="email" placeholder="admin@cliente.local"></div><div class="field"><label>Senha inicial</label><input name="adminPassword" type="password" minlength="8" placeholder="mínimo 8 caracteres"></div>`; }
function organizationEditForm(name) { return `<div class="field"><label>Nome da empresa</label><input name="name" value="${escapeHtml(name)}" maxlength="120" required></div>`; }
function openOrganizationEdit(organizationId, name) { openModal('Editar empresa', organizationEditForm(name), 'Salvar alterações', async (form) => { await request(`/api/org/children/${encodeURIComponent(organizationId)}`, { method: 'PATCH', body: JSON.stringify({ name: form.get('name') }) }); toast('Empresa atualizada.'); }); }
function openOrganizationUserEdit(organizationId, user) { openModal('Editar usuário', `<div class="field"><label>Nome</label><input name="name" required maxlength="120" value="${escapeHtml(user.name || '')}"></div><div class="field"><label>E-mail</label><input name="email" type="email" required value="${escapeHtml(user.email || '')}"></div><div class="field"><label>Nova senha</label><input name="password" type="password" minlength="8" placeholder="Deixe em branco para manter a atual"></div><div class="field"><label>Perfil</label><select name="role"><option value="ADMIN" ${user.role === 'ADMIN' ? 'selected' : ''}>Administrador</option><option value="EDITOR" ${user.role === 'EDITOR' ? 'selected' : ''}>Editor</option><option value="VIEWER" ${user.role === 'VIEWER' ? 'selected' : ''}>Visualizador</option></select></div><div class="field"><label>Status</label><select name="status"><option value="ACTIVE" ${user.status === 'ACTIVE' ? 'selected' : ''}>Ativo</option><option value="SUSPENDED" ${user.status === 'SUSPENDED' ? 'selected' : ''}>Suspenso</option></select></div>`, 'Salvar alterações', async (form) => { await request(`/api/organizations/${encodeURIComponent(organizationId)}/users/${encodeURIComponent(user.id)}`, { method: 'PATCH', body: JSON.stringify(Object.fromEntries(form.entries())) }); }); }
function customerEditForm(customer, admin) { return `<div class="field"><label>Nome do cliente</label><input name="name" value="${escapeHtml(customer.name)}" required></div><div class="field"><label>Nome do administrador</label><input name="adminName" value="${escapeHtml(admin?.name || '')}" required></div><div class="field"><label>E-mail do administrador</label><input name="adminEmail" type="email" value="${escapeHtml(admin?.email || '')}" required></div><div class="field"><label>Nova senha (opcional)</label><input name="adminPassword" type="password" minlength="8" placeholder="Deixe em branco para manter a atual"><small class="muted-copy">A senha só é alterada se você preencher este campo.</small></div>`; }
async function openCustomerEdit(customerId) { const data = await request(`/api/admin/customers/${customerId}`); const admin = data.users.find((user) => user.role === 'TENANT_ADMIN') || data.users[0] || null; openModal('Editar cliente', customerEditForm(data.customer, admin), 'Salvar alterações', async (form) => { await request(`/api/admin/customers/${customerId}`, { method: 'PATCH', body: JSON.stringify(Object.fromEntries(form.entries())) }); toast('Cliente atualizado.'); }); }
function licenseForm(summary = {}) { const total = Number(summary.total_licenses || 0); return `<div class="license-management-form"><div class="license-management-note">O total existente pode ser substituído ou você pode acrescentar licenças sem alterar as que já estão em uso.</div><div class="license-management-grid"><div class="field"><label>Total existente</label><input name="totalLicenses" type="number" min="0" max="100000" value="${escapeHtml(total)}"><small class="muted-copy">Define o total final de licenças.</small></div><div class="field"><label>Adicionar mais</label><input name="additionalLicenses" type="number" min="0" max="500" value="0"><small class="muted-copy">Acrescenta esta quantidade ao total.</small></div></div><div class="license-management-grid"><div class="field"><label>Data inicial (opcional)</label><input name="validFrom" type="datetime-local"></div><div class="field"><label>Validade final (opcional)</label><input name="validUntil" type="datetime-local"></div></div><p class="muted-copy">Preencha apenas “Total existente” para substituir o total ou apenas “Adicionar mais” para somar licenças. Se usar os dois campos, deixe “Adicionar mais” em zero.</p></div>`; }
function infoModal(title, body, modalClass = 'media-preview-modal') { openModal(title, body, 'Fechar', async () => {}, 'btn-secondary', modalClass); }
async function showCustomerDetail(customerId) { const data = await request(`/api/admin/customers/${customerId}`); const c = data.customer; const s = data.summary || {}; openModal(`Licenças · ${c.name}`, `${licenseForm(s)}<div class="detail-list compact-list license-management-summary">${detailRow('Status', badge(c.status))}${detailRow('Em uso', s.used_licenses || 0)}${detailRow('Disponíveis', s.available_licenses || 0)}${detailRow('Suspensas', s.suspended_licenses || 0)}${detailRow('Expiradas', s.expired_licenses || 0)}${detailRow('Dispositivos autorizados', s.authorized_devices || 0)}${detailRow('Terminais ativos', s.active_terminals || 0)}${detailRow('Usuários', data.users.length)}</div>`, 'Salvar', async (form) => { const payload = Object.fromEntries(form.entries()); const totalLicenses = String(payload.totalLicenses || '').trim(); const additionalLicenses = Number(payload.additionalLicenses || 0); if (totalLicenses !== '' && additionalLicenses > 0) { toast('Use o total existente ou adicionar mais, não os dois ao mesmo tempo.', true); return false; } if (totalLicenses === '' && additionalLicenses < 1) { toast('Informe um total ou uma quantidade para adicionar.', true); return false; } await request(`/api/admin/customers/${customerId}/licenses`, { method: 'PATCH', body: JSON.stringify({ ...payload, totalLicenses: totalLicenses === '' ? null : Number(totalLicenses), additionalLicenses }) }); toast('Licenças salvas.'); }); }
async function showLicenseDetail(licenseId) { const path = state.user.role === 'SUPER_ADMIN' ? `/api/admin/licenses/${licenseId}` : `/api/studio/licenses/${licenseId}`; const data = await request(path); const l = data.license; infoModal(l.license_number, `<div class="detail-list compact-list">${detailRow('Status', badge(l.status))}${detailRow('Cliente', escapeHtml(l.customer_name))}${detailRow('Terminal', escapeHtml(l.terminal_name || 'Disponível'))}${detailRow('Validade', l.valid_until ? date(l.valid_until) : 'Sem prazo')}${detailRow('Dispositivo', escapeHtml(l.device_uuid || '—'))}${detailRow('Conexão', badge(l.connection_status || 'NEVER'))}${detailRow('Último heartbeat', date(l.last_seen_at))}</div><h4>Histórico da licença</h4>${data.audit.slice(0, 8).map((a) => `<p class="audit-line">${date(a.created_at)} · <strong>${escapeHtml(a.action)}</strong></p>`).join('') || '<p class="muted-copy">Sem registros.</p>'}`); }
async function openActivation(code = '') { const data = await request('/api/studio/licenses'); const available = data.licenses.filter((license) => license.status === 'AVAILABLE'); openModal('Ativar Player', `<div class="field"><label>Código do dispositivo</label><input name="activationCode" value="${escapeHtml(code)}" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required placeholder="734921"></div><div class="field"><label>Nome do terminal</label><input name="terminalName" required placeholder="Loja Shopping Barra - TV 01"></div><div class="field"><label>Licença disponível</label><select name="licenseId" required>${available.map((l) => `<option value="${l.id}">${escapeHtml(l.license_number)}</option>`).join('')}</select></div>`, 'Confirmar ativação', async (form) => { if (!available.length) throw new Error('Todas as licenças deste cliente já estão em uso.'); await request('/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: form.get('activationCode'), terminalName: form.get('terminalName'), licenseId: form.get('licenseId') }) }); invalidateDashboardMap(); toast('Player ativado com sucesso.'); }); }
function openReplacement(terminalId) { openModal('Substituir dispositivo', '<p class="muted-copy">Informe o código exibido no novo dispositivo. O terminal e a licença atuais serão mantidos; o dispositivo anterior será revogado.</p><div class="field"><label>Código do novo dispositivo</label><input name="activationCode" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required placeholder="734921"></div>', 'Substituir', async (form) => { const endpoint = state.user.role === 'SUPER_ADMIN' ? `/api/admin/terminals/${terminalId}/replace-device` : `/api/studio/terminals/${terminalId}/replace-device`; await request(endpoint, { method: 'POST', body: JSON.stringify({ activationCode: form.get('activationCode') }) }); toast('Dispositivo substituído; licença e terminal preservados.'); }); }
function openReactivation(terminalId) { openModal('Reativar terminal', '<p class="muted-copy">Abra o player que será usado neste terminal e informe o código de ativação exibido nele. O terminal e a licença atuais serão mantidos.</p><div class="field"><label>Código do dispositivo</label><input name="activationCode" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required placeholder="734921"></div>', 'Reativar', async (form) => { const endpoint = state.user.role === 'SUPER_ADMIN' ? `/api/admin/terminals/${terminalId}/reactivate` : `/api/studio/terminals/${terminalId}/reactivate`; await request(endpoint, { method: 'POST', body: JSON.stringify({ activationCode: form.get('activationCode') }) }); toast('Terminal reativado; licença e dispositivo vinculados novamente.'); }); }

document.querySelectorAll('[data-language-select]').forEach(select => select.addEventListener('change', event => applyLanguage(event.target.value)));
document.querySelector('.sidebar-home-button')?.addEventListener('click', () => { void goToOverview(); });
document.getElementById('themeToggle').addEventListener('click', () => { applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'); document.getElementById('userProfileMenu')?.classList.remove('is-open'); document.getElementById('userProfileTrigger')?.setAttribute('aria-expanded', 'false'); });
document.querySelectorAll('[data-auth-mode]').forEach(button => button.addEventListener('click', () => {
  setAuthMode(button.dataset.authMode);
  document.getElementById(button.dataset.authMode === 'register' ? 'registerName' : 'loginEmail')?.focus();
}));
document.addEventListener('submit', async (event) => {
  const form = event.target.closest?.('#loginForm');
  if (!form || form.dataset.authMode !== 'register') return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const submit = form.querySelector('[type="submit"]');
  const error = document.getElementById('loginError');
  error.textContent = '';
  if (submit) submit.disabled = true;
  try {
    const data = await request('/api/auth/register', { method: 'POST', body: JSON.stringify({
      name: document.getElementById('registerName').value,
      companyName: document.getElementById('registerCompanyName').value,
      email: document.getElementById('loginEmail').value,
      password: document.getElementById('loginPassword').value,
      passwordConfirm: document.getElementById('registerPasswordConfirm').value
    }) });
    resetDashboardMapState();
    state.user = data.user;
    state.view = 'overview';
    state.organizationId = null;
    state.organizationName = '';
    state.organizationTab = 'summary';
    state.playlistId = null;
    try { localStorage.removeItem(VIEW_STATE_STORAGE_KEY); } catch (_) {}
    window.scrollTo({ top: 0, behavior: 'instant' });
    await showApp();
    window.scrollTo({ top: 0, behavior: 'instant' });
    toast('Cadastro concluído. Bem-vindo ao Tec Player.');
  } catch (err) {
    error.textContent = translateText(err.detail || CLIENT_ERROR_MESSAGE);
  } finally {
    if (submit) submit.disabled = false;
  }
}, true);
document.getElementById('loginPassword').addEventListener('focus', preloadLoginMap, { once: true });
document.getElementById('loginPassword').addEventListener('input', preloadLoginMap, { once: true });
document.getElementById('loginForm').addEventListener('submit', async (event) => { event.preventDefault(); const form = event.currentTarget; const submit = form.querySelector('[type="submit"]'); const error = document.getElementById('loginError'); error.textContent = ''; if (submit) submit.disabled = true; try { const data = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: document.getElementById('loginEmail').value, password: document.getElementById('loginPassword').value }) }); resetDashboardMapState(); state.user = data.user; state.view = 'overview'; state.organizationId = null; state.organizationName = ''; state.organizationTab = 'summary'; state.playlistId = null; try { localStorage.removeItem(VIEW_STATE_STORAGE_KEY); } catch (_) {} window.scrollTo({ top: 0, behavior: 'instant' }); await showApp(); window.scrollTo({ top: 0, behavior: 'instant' }); } catch (err) { error.textContent = translateText(err.status === 401 ? 'E-mail ou senha inválidos.' : CLIENT_ERROR_MESSAGE); } finally { if (submit) submit.disabled = false; } });
document.getElementById('logoutBtn').addEventListener('click', async () => { await request('/api/auth/logout', { method: 'POST' }).catch(() => {}); resetDashboardMapState(); resetWhiteLabelLogoDraft(); whiteLabelBuildToken += 1; state.user=null; state.organizationId=null; state.organizationName=''; state.organizationTab='summary'; state.organizationReturnView=null; state.organizationListScrollY=0; state.playlistId=null; state.lastPlaylistId=null; state.lastPlaylistOrganizationId=null; state.programmingExpanded=false; state.contentsExpanded=false; state.youtubeSubnavExpanded=false; state.youtubeMode='lives'; state.tiktokSubnavExpanded=false; state.tiktokMode='accounts'; state.view='overview'; showLogin(); });
document.getElementById('content').addEventListener('change', (event) => { const licenseFilter = event.target.closest('[data-license-filter]'); if (licenseFilter) { state.licenseCustomerId = licenseFilter.value; renderView(); return; } const filter = event.target.closest('[data-audit-filter]'); if (filter) { state.auditFilters[filter.dataset.auditFilter] = filter.value; if (filter.dataset.auditFilter === 'actionGroup') state.auditFilters.action = ''; renderView(); return; } const reportOrganization = event.target.closest('[data-report-organization]'); if (reportOrganization) { state.reportOrganizationId = reportOrganization.value; state.reportAssetId = ''; renderView(); return; } const reportAsset = event.target.closest('[data-report-asset]'); if (reportAsset) { state.reportAssetId = reportAsset.value; renderView(); return; } const reportFormat = event.target.closest('[data-report-format]'); if (reportFormat) { state.reportExportFormat = reportFormat.value === 'csv' ? 'csv' : 'pdf'; const generateButton = document.querySelector('[data-action="reports-generate"]'); const labelNode = [...(generateButton?.childNodes || [])].find((node) => node.nodeType === Node.TEXT_NODE); if (labelNode) labelNode.nodeValue = 'Gerar'; } });
document.getElementById('content').addEventListener('input', (event) => { const playlistSearch = event.target.closest('[data-playlist-search]'); if (playlistSearch) { state.playlistSearch = playlistSearch.value; applyPlaylistSearch(); return; } const playlistLibrarySearch = event.target.closest('[data-playlist-library-search]'); if (playlistLibrarySearch) { state.playlistLibrarySearch = playlistLibrarySearch.value; applyPlaylistLibrarySearch(); return; } const search = event.target.closest('[data-license-search]'); if (search) { state.licenseSearch = search.value; applyLicenseSearch(); return; } const reportFilter = event.target.closest('[data-report-filter]'); if (reportFilter) state.reportFilters[reportFilter.dataset.reportFilter] = reportFilter.value; });
document.getElementById('content').addEventListener('input', (event) => { const playlistItemSearch = event.target.closest('[data-playlist-item-search]'); if (playlistItemSearch) { state.playlistItemSearch = playlistItemSearch.value; applyPlaylistItemSearch(); return; } const googleDriveSearch = event.target.closest('[data-google-drive-search]'); if (googleDriveSearch) { state.googleDriveSearch = googleDriveSearch.value; applyGoogleDriveSearch(googleDriveSearch.closest('[data-google-drive-view], [data-google-drive-context-body]') || document); } });
document.getElementById('content').addEventListener('change', (event) => { const sort = event.target.closest('[data-playlist-library-sort]'); if (!sort) return; state.playlistLibrarySort = ['recent', 'oldest', 'largest', 'smallest'].includes(sort.value) ? sort.value : 'recent'; applyPlaylistLibrarySearch(sort.closest('[data-playlist-editor]') || document); });
document.getElementById('content').addEventListener('click', (event) => {
  const row = event.target.closest('.content-report-filter-row');
  if (!row) return;
  const existing = row.nextElementSibling;
  if (existing?.classList.contains('content-report-filter-options')) { existing.remove(); row.classList.remove('is-expanded'); return; }
  const label = row.querySelector('span')?.textContent?.trim() || '';
  const values = label === 'Tela' ? ['Todas as telas', 'Recepção - TV 01', 'Sala de reunião'] : label === 'Conteúdo' ? ['Todos os conteúdos', 'Instagram', 'TikTok', 'Imagem', 'Vídeo', 'RSS'] : label === 'Playlist' ? ['Todas as playlists', 'Playlist principal', 'Playlist Emedia'] : ['Todos os canais', 'RSS', 'Canal institucional'];
  const options = document.createElement('div'); options.className = 'content-report-filter-options'; options.innerHTML = values.map((value, index) => `<button type="button" class="${index === 0 ? 'is-selected' : ''}">${value}</button>`).join(''); row.insertAdjacentElement('afterend', options); row.classList.add('is-expanded');
}, true);
document.getElementById('content').addEventListener('click', async (event) => {
  const target = event.target.closest('[data-view], [data-action]'); if (!target) return;
  if (target.dataset.view) {
    event.preventDefault();
    event.stopPropagation();
    void navigateAppView(target);
    return;
  }
  const action = target.dataset.action; const recordId = target.dataset.id;
  try {
    if (action === 'retry-view') { event.preventDefault(); void renderViewQueued(); return; }
    if (action === 'back-to-clients') { return clearOrganizationContext(); }
    if (action === 'terminal-filter') { applyTerminalFilter(target.dataset.terminalFilter); return; }
    if (action === 'organization-detail') {
      if (state.user?.role === 'TENANT_ADMIN' && state.user?.organizationRootId && recordId) {
        const switched = await request('/api/org/switch', { method: 'POST', body: JSON.stringify({ organizationId: recordId }) });
        state.user = switched.user;
        state.organizationId = null;
        state.organizationName = '';
        state.organizationTab = 'summary';
        state.view = 'overview';
        state.playlistId = null;
        state.playlistOrganizationId = null;
        state.programmingExpanded = false;
        state.contentsExpanded = false;
        await renderView();
      } else if (state.user?.role === 'SUPER_ADMIN' && recordId) {
        state.organizationId = recordId;
        state.organizationName = target.dataset.name || '';
        try { localStorage.setItem(`tecplay-scoped-organization-${state.user.id}`, JSON.stringify({ id: state.organizationId, name: state.organizationName })); } catch (_) {}
        state.organizationTab = 'summary';
        state.organizationReturnView = 'organizations';
        state.view = 'overview';
        resetDashboardMapState();
        await renderView();
      } else { rememberOrganizationList(); resetWhiteLabelLogoDraft(); whiteLabelBuildToken += 1; state.view='organizations'; state.organizationId=recordId; state.organizationName=target.dataset.name || ''; state.organizationTab=target.dataset.tab || 'summary'; await renderView(); }
    }
    else if (action === 'organization-tab') { resetWhiteLabelLogoDraft(); whiteLabelBuildToken += 1; state.view='organizations'; state.organizationId=recordId; state.organizationName=target.dataset.name || ''; state.organizationTab=target.dataset.tab || 'summary'; await renderView(); }
    else if (action === 'new-customer') openModal('Novo cliente', customerForm(), 'Criar cliente', async (form) => { await request('/api/admin/customers', { method: 'POST', body: JSON.stringify(Object.fromEntries(form.entries())) }); toast('Cliente criado.'); });
    else if (action === 'edit-customer') await openCustomerEdit(recordId);
    else if (action === 'new-organization') {
      openModal('Nova empresa vinculada', '<div class="field"><label>Nome</label><input name="name" required placeholder="Pepsi"></div><p class="muted-copy">As telas serão adicionadas e contratadas dentro de cada empresa.</p>', 'Criar empresa', async (form) => {
        await request('/api/org/children', { method: 'POST', body: JSON.stringify({ name: form.get('name') }) });
        toast('Empresa criada.');
        await renderView();
      });
    }
    else if (action === 'edit-organization') openOrganizationEdit(recordId, target.dataset.name || '');
    else if (action === 'suspend-organization') { const name = target.dataset.name || 'esta empresa'; if (!confirm(`Suspender "${name}"? Os usuários perderão o acesso até a reativação.`)) return; await request(`/api/org/children/${encodeURIComponent(recordId)}/suspend`, { method: 'POST' }); await renderView(); }
    else if (action === 'reactivate-organization') { await request(`/api/org/children/${encodeURIComponent(recordId)}/reactivate`, { method: 'POST' }); await renderView(); }
    else if (action === 'delete-organization') { const name = target.dataset.name || 'esta empresa'; if (!confirm(`Excluir "${name}"? Essa ação só será concluída se não houver dados vinculados.`)) return; await request(`/api/org/children/${encodeURIComponent(recordId)}`, { method: 'DELETE', body: JSON.stringify({ confirm: true }) }); toast('Empresa excluída.'); await renderView(); }
    else if (action === 'add-licenses') await showCustomerDetail(recordId);
    else if (action === 'customer-detail') await showCustomerDetail(recordId); else if (action === 'customer-white-label' && state.user.role === 'SUPER_ADMIN') { rememberOrganizationList(); resetWhiteLabelLogoDraft(); whiteLabelBuildToken += 1; state.view='customers'; state.organizationId=recordId; state.organizationName=target.dataset.name || ''; state.organizationTab='white-label'; await renderView(); }
    else if (action === 'license-detail') await showLicenseDetail(recordId);
    else if (action === 'replace-device') openReplacement(recordId);
    else if (action === 'reactivate-terminal') openReactivation(recordId);
    else if (action === 'suspend-customer') openModal('Suspender cliente', '<p>Os players deste cliente deixarão de ser autorizados no próximo heartbeat.</p><div class="field"><label>Motivo</label><select name="reason"><option value="PAYMENT_OVERDUE">Pagamento em atraso</option><option value="ADMINISTRATIVE">Administrativo</option><option value="CONTRACT_ENDED">Contrato encerrado</option><option value="OTHER">Outro</option></select></div><div class="field"><label>Observação</label><textarea name="note" placeholder="Detalhe opcional"></textarea></div>', 'Suspender', async (form) => { await request(`/api/admin/customers/${recordId}/suspend`, { method: 'POST', body: JSON.stringify(Object.fromEntries(form.entries())) }); await renderView(); }, 'btn-danger');
    else if (action === 'reactivate-customer') { if (!confirm(translateText('Reativar este cliente?'))) return; await request(`/api/admin/customers/${recordId}/reactivate`, { method: 'POST' }); toast('Cliente reativado.'); await renderView(); }
    else if (action === 'suspend-license') { if (!confirm(translateText('Suspender esta licença?'))) return; await request(`/api/admin/licenses/${recordId}/suspend`, { method: 'POST' }); toast('Licença suspensa.'); await renderView(); }
    else if (action === 'reactivate-license') { await request(`/api/admin/licenses/${recordId}/reactivate`, { method: 'POST' }); toast('Licença reativada.'); await renderView(); }
    else if (action === 'deactivate-terminal') { if (!confirm(translateText('Desativar este terminal? O dispositivo será revogado e a licença poderá ser reutilizada.'))) return; const endpoint = state.user.role === 'SUPER_ADMIN' ? `/api/admin/terminals/${recordId}/deactivate` : `/api/studio/terminals/${recordId}/deactivate`; await request(endpoint, { method: 'POST' }); toast('Terminal desativado.'); await renderView(); }
     else if (action === 'activate-request') await openActivation(target.dataset.code);
     else if (action === 'reports-generate') await renderView();
     else if (action === 'reports-export') downloadPlaybackReport();
  } catch (error) { toast(error.message, true); }
});
async function refreshPersonalizationView() { const scrollY = window.scrollY || document.documentElement.scrollTop || 0; await loadPublicBranding(); document.getElementById('content').innerHTML = await loadPersonalizationView(); ensureStudioPrimaryColorControl(); bindStudioBackgroundMode(); bindStudioBackgroundUpload(); syncStudioBackgroundFields(); syncStudioBackgroundPreview(); window.requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: 'auto' })); }
document.getElementById('content').addEventListener('click', async event => {
  const target = event.target.closest('[data-action^="studio-branding-"]');
  if (!target || state.view !== 'personalization') return;
  event.preventDefault();
  try {
    const kind = target.dataset.kind;
    if (target.dataset.action === 'studio-branding-save') await request(`/api/admin/studio-branding/${kind}/save`, { method: 'POST', body: JSON.stringify({ variant: target.dataset.variant || 'ORIGINAL' }) });
    else if (target.dataset.action === 'studio-branding-remove-background') await request(`/api/admin/studio-branding/${kind}/remove-background`, { method: 'POST' });
    else if (target.dataset.action === 'studio-branding-use-original') await request(`/api/admin/studio-branding/${kind}/use-original`, { method: 'POST' });
    else return;
    await refreshPersonalizationView();
  } catch (error) { toast(error.message, true); }
});
document.getElementById('content').addEventListener('change', async event => {
  const input = event.target.closest('[data-studio-branding-upload]');
  if (!input || !input.files?.[0] || state.view !== 'personalization') return;
  const kind = input.dataset.studioBrandingUpload;
  const card = input.closest('[data-studio-branding-card]');
  const preview = card?.querySelector('[data-studio-branding-preview]');
  const stateLine = card?.querySelector('.studio-branding-state');
  if (preview) { preview.src = URL.createObjectURL(input.files[0]); preview.hidden = false; }
  if (stateLine) stateLine.textContent = 'Preparando imagem...';
  card?.classList.add('studio-branding-processing');
  try {
    const form = new FormData();
    form.append('file', input.files[0]);
    const response = await fetch(`/api/admin/studio-branding/${kind}`, { method: 'POST', body: form, credentials: 'same-origin', headers: tabRequestHeaders() });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.success === false) throw new Error(body.message || 'Falha ao preparar a imagem.');
    await refreshPersonalizationView();
  } catch (error) { if (stateLine) stateLine.textContent = 'Não foi possível preparar esta imagem.'; toast(error.message, true); }
  finally { card?.classList.remove('studio-branding-processing'); }
});
function studioBackgroundFormValues() {
  const values = {
    mode: document.querySelector('select[data-studio-background-mode]')?.value || 'SOLID',
    color: document.querySelector('[data-studio-background-color]')?.value || '#0A111E',
    color2: document.querySelector('[data-studio-background-color2]')?.value || '#101114',
    direction: document.querySelector('[data-studio-background-direction]')?.value || 'to right',
    overlay_opacity: Number(document.querySelector('[data-studio-background-opacity]')?.value || 0.35),
    studio_primary_color: document.querySelector('[data-studio-primary-color]')?.value || studioBrandingData?.studio_primary_color || '#2BD576'
  };
  Object.assign(loginCustomizationState, {
    mode: values.mode,
    systemColor: values.studio_primary_color,
    solidColor: values.color,
    gradientColor: values.color2,
    gradientDirection: values.direction,
    gradientStrength: values.overlay_opacity,
    pendingImageFile: studioBackgroundPendingFile,
    pendingImageUrl: studioBackgroundPendingPreviewUrl,
    dirty: studioBackgroundDirty
  });
  return values;
}
function syncStudioBackgroundFields() {
  const mode = document.querySelector('select[data-studio-background-mode]')?.value || 'SOLID';
  document.querySelectorAll('[data-studio-background-card]').forEach(card => {
    card.dataset.backgroundMode = mode;
    card.querySelectorAll('[data-studio-background-fields]').forEach((fields) => {
      const modes = String(fields.dataset.studioBackgroundFields || '').split(/\s+/).filter(Boolean);
      const visible = modes.includes(mode);
      fields.hidden = !visible;
      fields.style.display = visible ? 'block' : 'none';
      fields.classList.toggle('is-visible', visible);
      fields.setAttribute('aria-hidden', visible ? 'false' : 'true');
    });
  });
}
function markStudioBackgroundDirty() {
  studioBackgroundDirty = true;
  loginCustomizationState.dirty = true;
  const button = document.querySelector('[data-action="studio-background-save"]');
  if (button) button.disabled = false;
  const stateLine = document.querySelector('[data-studio-background-dirty-state]');
  if (stateLine) { stateLine.textContent = 'Alterações não salvas'; stateLine.classList.add('is-dirty'); }
}
function ensureStudioPrimaryColorControl() {
  const card = document.querySelector('[data-studio-background-card]');
  if (!card || card.querySelector('[data-studio-primary-color]')) return;
  const wrapper = document.createElement('div');
  wrapper.className = 'field studio-primary-color-field';
  const value = studioBrandingData?.studio_primary_color || '#2BD576';
  wrapper.innerHTML = `<label for="studio-primary-color">Cor de destaque da marca</label><div class="wl-color-control"><input id="studio-primary-color" type="color" data-studio-primary-color value="${escapeHtml(value)}"><input class="wl-hex-input" type="text" data-studio-primary-hex value="${escapeHtml(value)}" maxlength="7" inputmode="text" aria-label="HEX da cor de destaque da marca"></div><small class="muted-copy">Usada na tela de acesso personalizada e nas prévias da marca. A interface do Tec Player mantém sua paleta própria.</small>`;
  card.querySelector('[data-studio-background-mode]')?.parentElement?.after(wrapper);
}
function stageStudioBackgroundFile(file) {
  if (!file || studioBackgroundPendingFile === file) return;
  if (studioBackgroundPendingPreviewUrl) URL.revokeObjectURL(studioBackgroundPendingPreviewUrl);
  studioBackgroundPendingFile = file;
  studioBackgroundPendingPreviewUrl = URL.createObjectURL(file);
  loginCustomizationState.pendingImageFile = file;
  loginCustomizationState.pendingImageUrl = studioBackgroundPendingPreviewUrl;
  const preview = document.querySelector('[data-studio-login-preview]');
  if (preview) {
    preview.dataset.previewImageUrl = studioBackgroundPendingPreviewUrl;
    preview.style.backgroundImage = `url("${studioBackgroundPendingPreviewUrl}")`;
  }
  const fileName = document.querySelector('[data-studio-background-file-name]');
  if (fileName) fileName.textContent = `Arquivo selecionado: ${file.name}`;
  markStudioBackgroundDirty();
  syncStudioBackgroundPreview();
}
function bindStudioBackgroundUpload() {
  const input = document.querySelector('[data-studio-background-upload]');
  if (!input || input.dataset.bound === 'true') return;
  input.addEventListener('change', () => {
    try { stageStudioBackgroundFile(input.files?.[0]); }
    catch (error) { toast(error.message || 'Falha ao preparar o preview.', true); }
    input.value = '';
  });
  input.dataset.bound = 'true';
}
function syncStudioBackgroundPreview() {
  const preview = document.querySelector('[data-studio-login-preview]');
  if (!preview) return;
  const values = studioBackgroundFormValues();
  const imageUrl = loginCustomizationState.pendingImageUrl || preview.dataset.previewImageUrl || preview.dataset.imageUrl || loginCustomizationState.savedImageUrl || '';
  preview.dataset.previewImageUrl = loginCustomizationState.pendingImageUrl || preview.dataset.previewImageUrl || '';
  preview.style.cssText = studioBackgroundStyle({ mode: values.mode, color: values.color, color2: values.color2, direction: values.direction, overlay_opacity: values.overlay_opacity, image_url: imageUrl });
  const output = document.querySelector('[data-studio-background-opacity-value]');
  if (output) output.textContent = `${Math.round(values.overlay_opacity * 100)}%`;
}
function bindStudioBackgroundMode() {
  const mode = document.querySelector('select[data-studio-background-mode]');
  if (!mode || mode.dataset.bound === 'true') return;
  const update = () => { syncStudioBackgroundFields(); syncStudioBackgroundPreview(); };
  mode.addEventListener('change', update);
  mode.addEventListener('input', update);
  mode.addEventListener('click', () => window.setTimeout(update, 0));
  mode.dataset.bound = 'true';
  update();
}
document.getElementById('content').addEventListener('click', async event => {
  const target = event.target.closest('[data-action="studio-background-save"]');
  if (!target || state.view !== 'personalization') return;
  target.disabled = true;
  try {
    const values = studioBackgroundFormValues();
    if (studioBackgroundPendingFile) {
      const form = new FormData();
      form.append('file', studioBackgroundPendingFile);
      form.append('mode', values.mode);
      const uploadResponse = await fetch('/api/admin/studio-branding/login-background', { method: 'POST', body: form, credentials: 'same-origin', headers: tabRequestHeaders() });
      const uploadBody = await uploadResponse.json().catch(() => ({}));
      if (!uploadResponse.ok || uploadBody.success === false) throw new Error(uploadBody.message || 'Falha ao salvar a imagem de fundo.');
    }
    await request('/api/admin/studio-branding/login-background', { method: 'PUT', body: JSON.stringify(values) });
    await refreshPersonalizationView();
  }
  catch (error) { toast(error.message, true); target.disabled = false; }
});
document.getElementById('content').addEventListener('change', async event => {
  const mode = event.target.closest('[data-studio-background-mode]');
  if (mode) { markStudioBackgroundDirty(); syncStudioBackgroundFields(); syncStudioBackgroundPreview(); return; }
  const input = event.target.closest('[data-studio-background-upload]');
  if (!input || !input.files?.[0] || state.view !== 'personalization') return;
  try {
    stageStudioBackgroundFile(input.files[0]);
  } catch (error) { toast(error.message, true); }
  input.value = '';
});
document.getElementById('content').addEventListener('input', event => {
  if (!event.target.closest('[data-studio-background-card]')) return;
  const primary = event.target.closest('[data-studio-primary-color]');
  const primaryHex = event.target.closest('[data-studio-primary-hex]');
  if (primary || primaryHex) {
    const value = primary ? primary.value.toUpperCase() : primaryHex.value.trim().toUpperCase();
    if (/^#[0-9A-F]{6}$/.test(value)) {
      document.documentElement.style.setProperty('--studio-primary', value);
      if (primary) document.querySelector('[data-studio-primary-hex]').value = value;
      else document.querySelector('[data-studio-primary-color]').value = value;
      markStudioBackgroundDirty();
    }
    return;
  }
  const mode = event.target.closest('[data-studio-background-mode]');
  if (mode) { markStudioBackgroundDirty(); syncStudioBackgroundFields(); syncStudioBackgroundPreview(); return; }
  const hex = event.target.closest('[data-studio-background-hex]');
  const hex2 = event.target.closest('[data-studio-background-hex2]');
  if (hex && /^#[0-9A-F]{6}$/i.test(hex.value.trim())) document.querySelector('[data-studio-background-color]').value = hex.value.trim().toUpperCase();
  if (hex2 && /^#[0-9A-F]{6}$/i.test(hex2.value.trim())) document.querySelector('[data-studio-background-color2]').value = hex2.value.trim().toUpperCase();
  const color = event.target.closest('[data-studio-background-color]');
  const color2 = event.target.closest('[data-studio-background-color2]');
  if (color) document.querySelector('[data-studio-background-hex]').value = color.value.toUpperCase();
  if (color2) document.querySelector('[data-studio-background-hex2]').value = color2.value.toUpperCase();
  markStudioBackgroundDirty();
  syncStudioBackgroundPreview();
});
function setAuthMode(mode) {
  const register = mode === 'register';
  const form = document.getElementById('loginForm');
  form.dataset.authMode = register ? 'register' : 'login';
  document.querySelectorAll('[data-login-only]').forEach(element => element.classList.toggle('hidden', register));
  document.querySelectorAll('[data-register-only]').forEach(element => element.classList.toggle('hidden', !register));
  document.querySelectorAll('.auth-register-only').forEach(element => {
    element.classList.toggle('hidden', !register);
    element.querySelectorAll('input').forEach(input => { input.disabled = !register; input.required = register; });
  });
  document.getElementById('loginPassword').autocomplete = register ? 'new-password' : 'current-password';
  document.getElementById('loginEmail').autocomplete = register ? 'email' : 'username';
  document.getElementById('loginError').textContent = '';
}

async function showLogin() {
  state.user = null;
  const appShell = document.getElementById('appShell');
  const loginScreen = document.getElementById('loginScreen');
  appShell.classList.add('hidden');
  loginScreen.classList.remove('hidden');
  loginScreen.classList.add('branding-pending');
  setAuthMode('login');
  document.getElementById('loginPassword').value = '';
  applyLanguage(currentLanguage());
  await loadPublicBranding();
  loginScreen.classList.remove('branding-pending');
}
async function showApp() {
  const appShell = document.getElementById('appShell');
  const loginScreen = document.getElementById('loginScreen');
  appShell.classList.add('hidden');
  loginScreen.classList.add('hidden', 'branding-pending');
  await loadPublicBranding();
  document.getElementById('userName').textContent = state.user.name;
  document.getElementById('userRole').textContent = translateText(state.user.role === 'SUPER_ADMIN' ? 'SUPER ADMIN' : 'ADMINISTRADOR DA EMPRESA');
  applyLanguage(currentLanguage());
  try { await renderView(); } catch (error) { console.warn('[TechPlay] Não foi possível carregar a tela inicial.', error); document.getElementById('content').innerHTML = `<div class="panel"><div class="empty"><strong>Não foi possível carregar a tela.</strong><br>${escapeHtml(error.message || 'Tente atualizar a página.')}</div></div>`; }
  void preloadProgrammingData(state.lastPlaylistId || '');
  appShell.classList.remove('hidden');
}
async function bootstrap() { try { const data = await request('/api/auth/me'); if (data.user) { state.user = data.user; await showApp(); } else await showLogin(); } catch (_) { await showLogin(); } }
bootstrap();

// Keep APK generation as one idempotent UI action. This wrapper is installed
// once, outside the rerendered HTML, so polling never adds another listener.
queueMicrotask(() => {
  const baseBuildView = loadWhiteLabelView;
  loadWhiteLabelView = async function buildSafeWhiteLabelView() {
    let html = await baseBuildView();
    const buildsPayload = await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/android-builds`);
    const builds = buildsPayload.builds || [];
    const readField = key => html.match(new RegExp(`data-wl-field="${key}"[^>]*value="([^"]*)"`))?.[1] || '—';
    const applicationId = readField('application_id');
    const versionCode = Number(readField('version_code'));
    const active = builds.find(job => job.application_id === applicationId && Number(job.version_code) === versionCode && ['QUEUED', 'BUILDING'].includes(job.status));
    const current = builds.find(job => job.is_current);
    const disabled = Boolean(active || whiteLabelBuildInFlight || current?.status === 'SUCCESS');
    const label = active || whiteLabelBuildInFlight ? 'Criando versão…' : current?.status === 'SUCCESS' ? 'Gerar nova versão' : 'Gerar APK';
    const progressPercent = active ? Math.max(0, Math.min(100, Number(active.progress_percent) || 0)) : whiteLabelBuildInFlight ? 0 : null;
    const progressPhase = active?.progress_phase || (active?.status === 'QUEUED' ? 'Aguardando início' : 'Preparando o projeto');
    const progressMarkup = progressPercent === null ? '' : `<div class="wl-build-progress" aria-label="Progresso da criação da versão"><div class="wl-build-progress-meta"><span>${escapeHtml(progressPhase)}</span><strong>${progressPercent}%</strong></div><div class="wl-build-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progressPercent}"><span style="width:${progressPercent}%"></span></div></div>`;
    const field = key => escapeHtml(readField(key));
    const buildCard = `<section class="panel wl-build-card"><div class="panel-header"><div><h3>Gerar versão do aplicativo</h3><small>Salve as alterações antes de gerar uma nova versão.</small></div></div><div class="wl-build-summary"><div><span>Nome</span><strong>${field('display_name')}</strong></div><div><span>Application ID</span><strong>${field('application_id')}</strong></div><div><span>Versão</span><strong>${field('version_name')}</strong></div><div><span>Version Code</span><strong>${field('version_code')}</strong></div></div>${progressMarkup}<div class="wl-build-footer"><span class="wl-build-hint" data-wl-build-hint ${disabled ? '' : 'hidden'}>${current?.status === 'SUCCESS' ? 'Esta configuração já foi gerada. Você pode criar uma nova versão.' : active ? 'Uma versão já está sendo criada.' : 'Salve as alterações antes de gerar uma nova versão.'}</span><div class="actions"><button type="button" class="btn btn-primary" data-action="wl-save" ${whiteLabelLogoDirty ? '' : 'disabled'}>Salvar configurações</button><button type="button" class="btn btn-primary" data-action="wl-build" data-wl-build data-regenerate="${current?.status === 'SUCCESS' ? 'true' : 'false'}" data-status="${escapeHtml(current?.status || '')}" ${disabled ? 'disabled' : ''}>${label}</button></div></div></section>`;
    const historyStart = Math.max(
      html.lastIndexOf('<section class="panel"><div class="panel-header"><div><h3>Histórico de builds</h3>'),
      html.lastIndexOf('<section class="panel wl-build-history-panel"><div class="panel-header"><div><h3>Histórico de builds</h3>')
    );
    if (historyStart >= 0) {
      const historyEnd = html.indexOf('</section>', historyStart);
       const history = `<section class="panel wl-build-history-panel"><div class="panel-header"><div><h3>Versões do aplicativo</h3><small>Cada tentativa legítima permanece registrada.</small></div></div>${builds.length ? `<div class="table-wrap"><table><thead><tr><th>Versão</th><th>Code</th><th>Application ID</th><th>Status</th><th>Criado em</th><th>Tamanho</th><th>SHA-256</th><th>Ação</th></tr></thead><tbody>${builds.map(job => { const pending = ['QUEUED', 'BUILDING'].includes(job.status); const jobProgress = Math.max(0, Math.min(100, Number(job.progress_percent) || 0)); const progressInfo = pending ? `<span class="wl-history-progress">${jobProgress}% · ${escapeHtml(job.progress_phase || 'Em andamento')}</span>` : ''; const deleteButton = ['SUCCESS', 'FAILED'].includes(job.status) ? `<button type="button" class="btn btn-icon-danger" title="Excluir versão" aria-label="Excluir versão" data-action="wl-delete-build" data-id="${escapeHtml(job.id)}">${icon('trash')}</button>` : ''; return `<tr><td>${escapeHtml(job.version_name || '—')}</td><td>${job.version_code || '—'}</td><td>${escapeHtml(job.application_id || '—')}</td><td>${badge(job.status)}${job.is_current ? '<span class="badge">Atual</span>' : ''}${progressInfo}</td><td>${date(job.created_at)}</td><td>${wlFormatBytes(job.artifact_size)}</td><td>${escapeHtml(job.artifact_sha256 ? `${job.artifact_sha256.slice(0, 8)}…${job.artifact_sha256.slice(-8)}` : '—')}</td><td class="wl-build-actions">${job.status === 'SUCCESS' ? `<a class="btn btn-secondary" href="${tabUrl(`/api/admin/android-builds/${job.id}/download`)}">Download APK</a>${deleteButton}` : job.status === 'FAILED' ? `<span class="build-error">${escapeHtml(job.error_summary || 'Falha ao gerar o APK.')}</span><button type="button" class="btn btn-ghost" data-action="wl-retry-build">Tentar novamente</button>${deleteButton}` : '—'}</td></tr>`; }).join('')}</tbody></table></div>` : '<div class="empty">Nenhuma versão gerada.</div>'}</section>`;
      html = `${html.slice(0, historyStart)}${history}${html.slice(historyEnd + '</section>'.length)}`;
    }
    const headerBuildButton = /<button class="btn btn-primary" data-action="wl-build">Gerar APK<\/button>/;
    html = html.replace(headerBuildButton, '');
    const finalHistoryStart = html.lastIndexOf('<section class="panel wl-build-history-panel"><div class="panel-header"><div><h3>Versões do aplicativo</h3>');
    return finalHistoryStart >= 0 ? `${html.slice(0, finalHistoryStart)}${buildCard}${html.slice(finalHistoryStart)}` : `${html}${buildCard}`;
  };

  const content = document.getElementById('content');
  content.addEventListener('click', async event => {
    const target = event.target.closest('[data-action="wl-build"], [data-action="wl-retry-build"], [data-action="wl-delete-build"]');
    if (!target || !whiteLabelOrganizationId()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (target.dataset.action === 'wl-delete-build') {
       if (!confirm(translateText('Excluir esta versão?\n\nO registro, o APK e os arquivos desta geração serão removidos.'))) return;
      try {
        await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/android-builds/${encodeURIComponent(target.dataset.id)}`, { method: 'DELETE' });
        await refreshWhiteLabelViewPreservingScroll();
      } catch (error) { toast(error.message, true); }
      return;
    }
    if (whiteLabelBuildInFlight || target.disabled) return;
    whiteLabelBuildInFlight = true;
    whiteLabelBuildBlocked = false;
    target.disabled = true;
    target.textContent = 'Criando versão…';
    try {
      const queued = await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/android-builds`, { method: 'POST', body: JSON.stringify({ regenerate: target.dataset.regenerate === 'true' }) });
      await refreshWhiteLabelViewPreservingScroll();
      if (queued.job?.id) {
        const job = await pollWhiteLabelBuild(queued.job.id);
        whiteLabelBuildInFlight = false;
        whiteLabelBuildBlocked = job?.status === 'SUCCESS';
        await refreshWhiteLabelViewPreservingScroll();
      } else {
        whiteLabelBuildInFlight = false;
        await refreshWhiteLabelViewPreservingScroll();
      }
    } catch (error) {
      whiteLabelBuildInFlight = false;
      await refreshWhiteLabelViewPreservingScroll().catch(() => {});
      toast(error.message, true);
    }
  }, true);
  content.addEventListener('input', event => {
    if (event.target.closest('[data-wl-field="application_id"], [data-wl-field="version_name"], [data-wl-field="version_code"]')) whiteLabelBuildBlocked = false;
  }, true);
});

function localizeUserRoleTable() {
  const roleLabels = { ADMIN: 'Administrador', EDITOR: 'Editor', VIEWER: 'Visualizador' };
  document.querySelectorAll('#content table').forEach((table) => {
    const headers = [...table.querySelectorAll('thead th')];
    const roleHeader = headers.find((header) => ['Role', 'Perfil'].includes(header.textContent.trim()));
    if (!roleHeader) return;
    roleHeader.textContent = 'Perfil';
    const roleColumn = headers.indexOf(roleHeader);
    table.querySelectorAll('tbody tr').forEach((row) => {
      const cell = row.children[roleColumn];
      const role = cell?.textContent.trim();
      if (roleLabels[role]) cell.textContent = roleLabels[role];
    });
  });
}
function bindOrganizationControls() {
  if (!state.organizationId) return;
  const panel = document.querySelector('#content .panel'); if (!panel || panel.dataset.bound) return; panel.dataset.bound='1';
  localizeUserRoleTable();
  const heading = panel.querySelector('.panel-header h3')?.textContent;
  if (heading === 'Usuários') { const header=panel.querySelector('.panel-header'); if (header && !header.querySelector('[data-action="target-new-user"]')) { const b=document.createElement('button'); b.className='btn btn-primary'; b.dataset.action='target-new-user'; b.type='button'; b.textContent='Novo usuário'; header.appendChild(b); } }
  if (heading === 'Módulos') { panel.querySelectorAll('.detail-row').forEach(row=>{const value=row.querySelector('strong'); if(value){value.innerHTML='<label><input type="checkbox" data-module-toggle> '+value.innerHTML+'</label>';}}); }
  if (heading === 'Permissões') { panel.querySelectorAll('.detail-row').forEach(row=>{const value=row.querySelector('strong'); if(value){value.innerHTML='<label><input type="checkbox" data-permission-toggle> '+value.innerHTML+'</label>';}}); }
}
new MutationObserver(bindOrganizationControls).observe(document.getElementById('content'),{childList:true,subtree:true});
new MutationObserver(() => { document.querySelectorAll('.organization-access-list .detail-row').forEach(row => { const input = row.querySelector('input[data-module-toggle], input[data-permission-toggle]'); if (!input || input.dataset.initialized) return; input.checked = Boolean(row.querySelector('.badge-active')); input.dataset.initialized = '1'; }); }).observe(document.getElementById('content'), { childList: true, subtree: true });
new MutationObserver(() => { if(!state.organizationId)return; const panel=document.querySelector('#content .panel'); if(!panel||panel.dataset.actionsBound)return; const heading=panel.querySelector('.panel-header h3')?.textContent; if(heading==='Módulos'||heading==='Permissões'){panel.dataset.actionsBound='1';const actions=panel.querySelector('.actions');actions?.querySelectorAll('button').forEach((b,i)=>{if(b.dataset.action)return;b.dataset.action=heading==='Módulos'?(i?'modules-none':'modules-all'):(i?'permissions-none':'permissions-all');});if(actions&&!actions.querySelector('[data-action="modules-save"],[data-action="permissions-save"]')){const save=document.createElement('button');save.className='btn btn-primary';save.dataset.action=heading==='Módulos'?'modules-save':'permissions-save';save.textContent='Salvar';actions.appendChild(save);}}}).observe(document.getElementById('content'),{childList:true,subtree:true});
document.getElementById('content').addEventListener('click',async(event)=>{const target=event.target.closest('[data-action]');if(!target||!state.organizationId)return;const action=target.dataset.action;if(!['modules-all','modules-none','modules-save','permissions-all','permissions-none','permissions-save'].includes(action))return;const panel=target.closest('.panel');const checks=[...panel.querySelectorAll('input[type=checkbox]')];if(action.endsWith('-all')||action.endsWith('-none')){checks.forEach(c=>{c.checked=action.endsWith('-all');});return;}try{const endpoint=action.startsWith('modules')?'entitlements':'permissions';const values=checks.map((c,i)=>({feature:c.closest('.detail-row')?.querySelector('span')?.textContent||String(i),enabled:c.checked}));for(const value of values)await request(`/api/org/children/${state.organizationId}/${endpoint}`,{method:'PUT',body:JSON.stringify({[endpoint==='entitlements'?'feature':'permission']:value[endpoint==='entitlements'?'feature':'feature'],enabled:value.enabled})});toast('Alterações salvas.');await renderView();}catch(error){toast(error.message,true);}});
new MutationObserver(()=>{if(!state.organizationId)return;const panel=document.querySelector('#content .panel');if(!panel||panel.dataset.licenseBound)return;if(panel.querySelector('.panel-header h3')?.textContent!=='Licenças')return;panel.dataset.licenseBound='1';panel.querySelectorAll('tbody tr').forEach(row=>{const cell=row.querySelector('td');if(cell){const input=document.createElement('input');input.type='checkbox';input.dataset.licenseCheck='1';input.dataset.id=row.querySelector('button')?.dataset.id||'';cell.prepend(input);}});const actions=document.createElement('div');actions.className='actions';actions.innerHTML='<button class="btn btn-secondary" data-action="target-allocate">Alocar licenças</button><button class="btn btn-secondary" data-action="target-reclaim">Recolher licenças</button><button class="btn btn-danger" data-action="target-bulk-suspend">Suspender selecionadas</button><button class="btn btn-primary" data-action="target-bulk-reactivate">Reativar selecionadas</button><button class="btn btn-ghost" data-action="target-bulk-validity">Definir validade</button>';panel.querySelector('.panel-header').appendChild(actions);}).observe(document.getElementById('content'),{childList:true,subtree:true});
document.getElementById('content').addEventListener('click',async(event)=>{const target=event.target.closest('[data-action]');if(!target||!state.organizationId)return;const action=target.dataset.action;if(!['target-reclaim','target-bulk-suspend','target-bulk-reactivate'].includes(action))return;const ids=[...document.querySelectorAll('[data-license-check]:checked')].map(x=>x.dataset.id).filter(Boolean);if(!ids.length){toast('Selecione ao menos uma licença.',true);return;}try{if(action==='target-reclaim'){const preview=await request(`/api/org/children/${state.organizationId}/reclaim`,{method:'POST',body:JSON.stringify({quantity:ids.length})});if(preview.requiresConfirmation&&!confirm(licenseReclaimConfirmation(preview.impact)))return;await request(`/api/org/children/${state.organizationId}/reclaim`,{method:'POST',body:JSON.stringify({quantity:ids.length,confirm:true})});}else{await request(`/api/organizations/${state.organizationId}/licenses/${action.endsWith('suspend')?'bulk-suspend':'bulk-reactivate'}`,{method:'POST',body:JSON.stringify({licenseIds:ids})});}toast('Ação concluída.');await renderView();}catch(error){toast(error.message,true);}});
document.getElementById('content').addEventListener('click',async(event)=>{const target=event.target.closest('[data-action]');if(!target||!state.organizationId)return;const action=target.dataset.action;if(!['target-allocate','target-bulk-validity'].includes(action))return;try{if(action==='target-allocate'){const available=(await request('/api/studio/licenses')).licenses.filter(l=>l.status==='AVAILABLE'&&!l.terminal_name);if(!available.length){toast('Nenhuma licença disponível para alocação.',true);return;}openModal('Distribuir licenças',`<div class="field"><label>Quantidade para ${escapeHtml(state.organizationName || 'esta empresa')}</label><input name="quantity" type="number" inputmode="numeric" min="1" max="${available.length}" value="1" required><small class="muted-copy">Você pode distribuir até ${available.length} licença${available.length === 1 ? '' : 's'} ainda disponíveis na empresa principal.</small></div>`,'Distribuir',async form=>{const quantity=Number(form.get('quantity'));if(!Number.isInteger(quantity)||quantity<1||quantity>available.length)throw new Error(`Informe uma quantidade entre 1 e ${available.length}.`);await request(`/api/org/children/${state.organizationId}/allocate`,{method:'POST',body:JSON.stringify({quantity})});toast(`${quantity} licença${quantity === 1 ? '' : 's'} distribuída${quantity === 1 ? '' : 's'}.`);await renderView();});}else{const ids=[...document.querySelectorAll('[data-license-check]:checked')].map(x=>x.dataset.id).filter(Boolean);if(!ids.length){toast('Selecione ao menos uma licença.',true);return;}openModal('Definir validade','<div class="field"><label>Validade final</label><input name="expiresAt" type="datetime-local" required></div>','Salvar',async form=>{await request(`/api/organizations/${state.organizationId}/licenses/bulk-validity`,{method:'POST',body:JSON.stringify({licenseIds:ids,expiresAt:form.get('expiresAt')})});toast('Validade atualizada.');});}}catch(error){toast(error.message,true);}});
document.getElementById('content').addEventListener('click', async (event) => { const target=event.target.closest('[data-action]'); if(!target||!state.organizationId)return; try { if(target.dataset.action==='target-new-user'){openModal('Novo usuário','<div class="field"><label>Nome</label><input name="name" required></div><div class="field"><label>E-mail</label><input name="email" type="email" required></div><div class="field"><label>Senha</label><input name="password" type="password" minlength="8" required></div><div class="field"><label>Role</label><select name="role"><option>ADMIN</option><option>EDITOR</option><option>VIEWER</option></select></div>','Criar',async form=>{await request(`/api/organizations/${state.organizationId}/users`,{method:'POST',body:JSON.stringify(Object.fromEntries(form.entries()))});toast('Usuário criado.');});} else if(target.dataset.action==='target-edit-user'){openOrganizationUserEdit(state.organizationId,{id:target.dataset.id,name:target.dataset.name,email:target.dataset.email,role:target.dataset.role,status:target.dataset.status});}} catch(error){toast(error.message,true);} });

document.getElementById('content').addEventListener('click', async (event) => { const target = event.target.closest('[data-action]'); const action = target?.dataset.action; if (!target || !state.organizationId || !['modules-all', 'modules-none', 'modules-save', 'permissions-all', 'permissions-none', 'permissions-save'].includes(action)) return; event.preventDefault(); event.stopImmediatePropagation(); const panel = target.closest('.panel'); const checks = [...(panel?.querySelectorAll('input[data-module-toggle], input[data-permission-toggle]') || [])]; if (action.endsWith('-all') || action.endsWith('-none')) { checks.forEach(check => { check.checked = action.endsWith('-all'); }); return; } try { const modules = action.startsWith('modules'); const catalog = modules ? ORGANIZATION_ACCESS.modules : ORGANIZATION_ACCESS.permissions; const field = modules ? 'feature' : 'permission'; const resource = modules ? 'entitlements' : 'permissions'; const labelToKey = new Map(catalog.map(item => [item.label, item.key])); const settings = checks.map(check => { const label = check.closest('.detail-row')?.querySelector('span')?.textContent.trim(); const key = labelToKey.get(label); return key ? { key, enabled: check.checked } : null; }).filter(Boolean); if (!settings.length) throw new Error('Nenhuma configuração disponível para salvar.'); if (state.user?.role === 'SUPER_ADMIN') { await request(`/api/admin/organizations/${encodeURIComponent(state.organizationId)}/access`, { method: 'PUT', body: JSON.stringify({ kind: resource, settings }) }); } else { for (const setting of settings) await request(`/api/org/children/${encodeURIComponent(state.organizationId)}/${resource}`, { method: 'PUT', body: JSON.stringify({ [field]: setting.key, enabled: setting.enabled }) }); } toast('Alterações salvas.'); await renderView(); } catch (error) { toast(error.message, true); } }, true);

function localizeUserRoleModal() {
  const modal = document.getElementById('activeModal');
  if (!modal) return;
  const roleLabels = { ADMIN: 'Administrador', EDITOR: 'Editor', VIEWER: 'Visualizador' };
  modal.querySelectorAll('select[name="role"] option').forEach((option) => {
    const role = option.value || option.textContent.trim();
    const sourceLabel = roleLabels[role];
    if (!sourceLabel) return;
    const label = translateText(sourceLabel);
    option.value = role;
    if (option.textContent.trim() !== label) option.textContent = label;
  });
  const statusLabels = { ACTIVE: 'Ativo', SUSPENDED: 'Suspenso' };
  modal.querySelectorAll('select[name="status"] option').forEach((option) => {
    const status = option.value || option.textContent.trim();
    const sourceLabel = statusLabels[status];
    if (!sourceLabel) return;
    const label = translateText(sourceLabel);
    option.value = status;
    if (option.textContent.trim() !== label) option.textContent = label;
  });
  const roleLabel = modal.querySelector('select[name="role"]')?.closest('.field')?.querySelector('label');
  const localizedRoleLabel = translateText('Perfil');
  if (roleLabel && roleLabel.textContent.trim() !== localizedRoleLabel) roleLabel.textContent = localizedRoleLabel;
}
const userRoleModalObserver = new MutationObserver(localizeUserRoleModal);
userRoleModalObserver.observe(document.getElementById('modalRoot'), { childList: true, subtree: true });
function whiteLabelOrganizationId() { if (!state.organizationId) return ''; return state.organizationId.startsWith('customer-') ? state.organizationId : `customer-${state.organizationId}`; }
async function wlJson(url, options={}) { return request(url, options); }
function wlFieldValue(input) { const key=input.dataset.wlField; const value=input.type==='number' ? Number(input.value) : input.value; return key.endsWith('_color') ? String(value || '').toUpperCase() : String(value ?? ''); }
function wlCurrentValues() { const values={}; document.querySelectorAll('[data-wl-field]').forEach(input=>{ values[input.dataset.wlField]=wlFieldValue(input); }); return values; }
function wlColorValues() { const values=wlCurrentValues(); return { primary_color: String(values.primary_color || '').toUpperCase(), background_color: String(values.background_color || '').toUpperCase() }; }
function wlSyncDirtyState() { const current=wlCurrentValues(); const colors=wlColorValues(); const dirty=Object.keys(whiteLabelBaseValues).some(key=>String(current[key] ?? '')!==String(whiteLabelBaseValues[key] ?? '')); const colorsDirty=colors.primary_color!==String(whiteLabelBaseValues.primary_color || '').toUpperCase()||colors.background_color!==String(whiteLabelBaseValues.background_color || '').toUpperCase(); const anyDirty=dirty||whiteLabelLogoDirty; const marker=document.getElementById('wl-dirty-state'); if(marker){ marker.classList.toggle('hidden',!anyDirty); marker.textContent=anyDirty?'Alterações não salvas':'Tudo salvo'; } document.querySelectorAll('[data-action="wl-save"]').forEach(save=>{save.disabled=!anyDirty;save.classList.toggle('wl-save-dirty',anyDirty);}); document.querySelectorAll('[data-action="wl-save-colors"]').forEach(save=>{save.disabled=!colorsDirty;save.classList.toggle('wl-save-dirty',colorsDirty);}); document.querySelectorAll('[data-action="wl-save-logo"]').forEach(save=>{save.disabled=!whiteLabelLogoDirty;save.classList.toggle('wl-save-dirty',whiteLabelLogoDirty);}); document.querySelectorAll('[data-wl-build]').forEach(build=>{const blocked=anyDirty||whiteLabelBuildInFlight||build.dataset.status==='SUCCESS';build.disabled=blocked;const hint=document.querySelector('[data-wl-build-hint]');if(hint){hint.hidden=!blocked;hint.textContent=build.dataset.status==='SUCCESS'?'Esta versão já foi gerada.':anyDirty?'Salve as alterações antes de gerar uma nova versão.':'';}}); return anyDirty; }
function wlSyncLocalPreview() { const primary=document.querySelector('[data-wl-field="primary_color"]')?.value || '#E31B23'; const background=document.querySelector('[data-wl-field="background_color"]')?.value || '#101114'; document.querySelectorAll('[data-wl-preview-bg]').forEach(node=>{node.style.backgroundColor=background;node.style.setProperty('--wl-background',background);}); document.querySelectorAll('[data-wl-loading-line]').forEach(node=>{node.style.setProperty('--wl-accent',primary);}); document.querySelectorAll('[data-wl-preview-primary]').forEach(node=>{node.style.setProperty('--wl-accent',primary);node.style.borderColor=primary;}); }
async function refreshWhiteLabelViewPreservingScroll() { const scrollY = window.scrollY || document.documentElement.scrollTop || 0; document.getElementById('content').innerHTML = await loadWhiteLabelView(); window.requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: 'auto' })); }
async function pollWhiteLabelBuild(jobId) { const token=++whiteLabelBuildToken; const terminal = new Set(['SUCCESS','FAILED']); for (;;) { const result = await wlJson(`/api/admin/android-builds/${jobId}`); const status = result.job?.status; if (terminal.has(status)) { if(token!==whiteLabelBuildToken || state.organizationTab!=='white-label' || !state.organizationId)return result.job; if (status === 'FAILED') toast('Não foi possível gerar o APK. Tente novamente.', true); await refreshWhiteLabelViewPreservingScroll(); return result.job; } if (token!==whiteLabelBuildToken || state.organizationTab!=='white-label' || !state.organizationId) return result.job; await refreshWhiteLabelViewPreservingScroll(); await new Promise(resolve => setTimeout(resolve, 1500)); } }
function wlAssetCard(label, key, profile) {
  const field=key==='tv_banner'?'tv_banner':key; const routeKey=key==='tv_banner'?'banner':key;
  const path=profile[field+'_path']; const kind=profile[field+'_kind']||'DEFAULT'; const derived=key!=='logo';
  const help={logo:'Envie a logo da sua empresa. O Tec Play ajusta automaticamente a imagem para os formatos necessários.',icon:'Gerado automaticamente a partir da logo da marca.',tv_banner:'Imagem exibida no launcher da Android TV.',splash:'Identidade exibida enquanto o aplicativo está iniciando.'}[key];
  const guide={logo:'PNG, JPG ou WEBP · alta resolução recomendada',icon:'Personalizado: formato quadrado, 512 × 512 px ou superior recomendado.',tv_banner:'Saída automática: 320 × 180 px (16:9). Se você enviar somente a logo, o Tec Play cria este banner automaticamente.',splash:'Gerada automaticamente usando a logo da marca e a cor de fundo. Adaptada automaticamente para o dispositivo.'}[key];
  const stateLabel=kind==='DEFAULT'?'Padrão Tec Play':kind==='DERIVED'?'Gerado automaticamente':'Personalizado';
  const button=key==='logo'?'Enviar logo':key==='icon'?'Personalizar ícone':key==='tv_banner'?'Personalizar banner':'Personalizar tela de abertura';
  return `<div class="panel" style="margin:0"><div class="panel-header"><h3>${label}</h3><span class="badge">${stateLabel}</span></div><p class="muted-copy">${help}</p><p class="muted-copy">${guide}</p><div style="min-height:120px;display:flex;align-items:center;justify-content:center;background:${escapeHtml(profile.background_color||'#101114')};border-radius:10px;padding:12px">${path?`<span class="muted-copy">Asset salvo: ${escapeHtml(path.split('\\').pop())}</span>`:'<span class="muted-copy">Padrão Tec Play</span>'}</div><div class="actions" style="margin-top:12px"><label class="btn btn-secondary">${button}<input type="file" data-wl-upload="${routeKey}" accept="image/png,image/jpeg,image/webp" hidden></label>${derived&&kind==='CUSTOM'?`<button class="btn btn-ghost" data-action="wl-derived" data-kind="${routeKey}">Usar gerado automaticamente</button>`:''}</div></div>`;
}async function loadWhiteLabelView() { const [p,b]=await Promise.all([wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label`),wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/android-builds`)]); const profile=p.profile||{}; const locked=Boolean(profile.application_id_locked_at); const builds=b.builds||[]; return `<div class="view-header"><div><h2>Aplicativo / White Label</h2><p>${escapeHtml(state.organizationName)} · identidade do aplicativo</p></div><div class="actions"><button class="btn btn-secondary" data-action="wl-restore">Restaurar identidade padrão Tec Play</button><button class="btn btn-primary" data-action="wl-save">Salvar configurações</button><button class="btn btn-primary" data-action="wl-build">Gerar APK</button></div></div><section class="panel"><div class="panel-header"><h3>Identidade do aplicativo</h3><small>configuração por organização</small></div><div class="split-grid"><div class="field"><label>Nome do aplicativo</label><input data-wl-field="display_name" value="${escapeHtml(profile.display_name||'Tec Play')}"></div><div class="field"><label>Slug</label><input data-wl-field="slug" value="${escapeHtml(profile.slug||'tec-play')}"></div><div class="field"><label>Application ID</label><input data-wl-field="application_id" value="${escapeHtml(profile.application_id||'br.com.tecplay.player')}" ${locked?'disabled':''}></div><div class="field"><label>Version Name</label><input data-wl-field="version_name" value="${escapeHtml(profile.version_name||'1.0.0')}"></div><div class="field"><label>Version Code</label><input type="number" min="1" data-wl-field="version_code" value="${profile.version_code||1}"></div><div class="field"><label>Cor principal</label><input type="color" data-wl-field="primary_color" value="${escapeHtml(profile.primary_color||'#E31B23')}"></div><div class="field"><label>Cor de fundo</label><input type="color" data-wl-field="background_color" value="${escapeHtml(profile.background_color||'#101114')}"></div></div>${locked?'<p class="muted-copy">Este Application ID foi bloqueado após a primeira release e não pode ser alterado.</p>':''}</section><section class="cards">${wlAssetCard('Logo da marca','logo',profile)}${wlAssetCard('Ícone do aplicativo','icon',profile)}${wlAssetCard('Banner para Android TV','tv_banner',profile)}${wlAssetCard('Tela de abertura (Splash)','splash',profile)}</section><section class="panel"><div class="panel-header"><h3>Preview do aplicativo</h3></div><div class="split-grid"><div><h4>Ícone do aplicativo</h4><div style="width:150px;height:150px;margin:auto;display:flex;align-items:center;justify-content:center;background:${escapeHtml(profile.background_color||'#101114')};text-align:center;border-radius:18px"><strong>${escapeHtml(profile.display_name||'Tec Play')}</strong></div></div><div><h4>Banner para Android TV</h4><div style="aspect-ratio:16/9;display:flex;align-items:center;justify-content:center;background:${escapeHtml(profile.background_color||'#101114')};text-align:center"><strong>${escapeHtml(profile.display_name||'Tec Play')}</strong></div></div><div><h4>Tela de abertura</h4><div style="min-height:220px;display:flex;align-items:center;justify-content:center;background:${escapeHtml(profile.background_color||'#101114')};text-align:center"><strong>${escapeHtml(profile.display_name||'Tec Play')}</strong></div></div></div></section><section class="panel"><div class="panel-header"><h3>Histórico de builds</h3></div>${builds.length?`<div class="table-wrap"><table><thead><tr><th>Versão</th><th>Code</th><th>Application ID</th><th>Status</th><th>Criado em</th><th>Tamanho</th><th>SHA-256</th><th>Ação</th></tr></thead><tbody>${builds.map(x=>`<tr><td>${escapeHtml(x.version_name||'—')}</td><td>${x.version_code||'—'}</td><td>${escapeHtml(x.application_id||'—')}</td><td>${badge(x.status)}</td><td>${date(x.created_at)}</td><td>${x.artifact_size||'—'}</td><td>${escapeHtml(x.artifact_sha256 ? `${x.artifact_sha256.slice(0,8)}…${x.artifact_sha256.slice(-8)}` : '—')}</td><td>${x.status === 'SUCCESS' ? `<a class="btn btn-secondary" href="/api/admin/android-builds/${x.id}/download">Download APK</a>` : '—'}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Nenhum build gerado.</div>'}</section>`; }

function wlFormatBytes(value) { const n=Number(value); if(!Number.isFinite(n)||n<=0)return '—'; if(n<1024)return `${n} B`; if(n<1024*1024)return `${(n/1024).toFixed(1)} KB`; return `${(n/1024/1024).toFixed(1)} MB`; }
function wlAssetState(kind) { return kind==='DEFAULT'?'Padrão Tec Play':kind==='DERIVED'?'✓ Gerado automaticamente':'Personalizado'; }
function wlAssetUrl(profile, key) { const field={banner:'tv_banner','logo-transparent':'logo_transparent'}[key]||key; if(!profile[`${field}_path`])return ''; const version=profile.updated_at||'1'; return tabUrl(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/assets/${key}?v=${encodeURIComponent(version)}`); }
function wlAssetPreview(profile, key, title) { const field={banner:'tv_banner','logo-transparent':'logo_transparent'}[key]||key; const path=profile[`${field}_path`]; const url=wlAssetUrl(profile,key); const splash=key==='splash'; const dynamic=key==='banner'||key==='splash'; const accent=profile.primary_color||'#E31B23'; const background=profile.background_color||'#101114'; const activeTransparent=profile.logo_source==='TRANSPARENT' && Boolean(profile.logo_transparent_path); const logoUrl=activeTransparent?wlAssetUrl(profile,'logo-transparent'):wlAssetUrl(profile,'logo'); const previewLogoAttr=key==='logo'?' data-wl-preview-logo':''; const image=url?`<img${previewLogoAttr} src="${escapeHtml(url)}" alt="${escapeHtml(title)}" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span class="wl-preview-error" hidden>Não foi possível carregar a prévia.</span>`:'<strong>Prévia padrão Tec Play</strong>'; const composedLogo=logoUrl?`<div class="wl-composite-stage"><img data-wl-preview-logo src="${escapeHtml(logoUrl)}" alt="Logo da marca" onerror="this.hidden=true"></div>`:'<strong>Logo da marca</strong>'; const content=dynamic?(logoUrl?composedLogo:image):image; return `<div class="wl-asset-preview is-${key}${dynamic?' is-dynamic-composition':''}" data-wl-preview-bg data-wl-preview-primary style="background:${escapeHtml(background)}">${content}${splash?`<span class="wl-loading-line" data-wl-loading-line style="--wl-accent:${escapeHtml(accent)}" aria-label="Indicador de carregamento"></span>`:''}<small>${escapeHtml(title)}</small></div>`; }
function wlAssetCard(label, key, profile, description) { const field=key==='banner'?'tv_banner':key; const kind=profile[`${field}_kind`]||'DEFAULT'; const path=profile[`${field}_path`]; const routeKey=key; const custom=kind==='CUSTOM'; const action=key==='logo'?(path?'Trocar logo':'Enviar logo'):'Personalizar'; return `<article class="panel"><div class="panel-header"><h3>${label}</h3><span class="badge">${wlAssetState(kind)}</span></div>${wlAssetPreview(profile,key,label)}<p class="wl-asset-description">${description}</p><div class="actions"><label class="btn ${key==='logo'?'btn-primary':'btn-ghost'}">${action}<input type="file" data-wl-upload="${routeKey}" accept="image/png,image/jpeg,image/webp" hidden></label>${custom&&key!=='logo'?`<button class="btn btn-ghost" data-action="wl-derived" data-kind="${routeKey}">Usar gerado automaticamente</button>`:''}</div></article>`; }
async function loadWhiteLabelView() { const [p,b]=await Promise.all([wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label`),wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/android-builds`)]); const profile=p.profile||{}; const locked=Boolean(profile.application_id_locked_at); const builds=b.builds||[]; const primary=profile.primary_color||'#E31B23'; const background=profile.background_color||'#101114'; const transparencyHint=profile.logo_transparency_status==='REMOVABLE'; const transparencyLabel=profile.logo_transparency_status==='NATIVE'?'Fundo transparente':profile.logo_source==='TRANSPARENT'?'Fundo removido automaticamente':''; return `<div class="view-header"><div><h2>Aplicativo / White Label</h2><p>${escapeHtml(state.organizationName)} · identidade do aplicativo</p></div><div class="actions"><button class="btn btn-primary" data-action="wl-save">Salvar configurações</button><button class="btn btn-primary" data-action="wl-build">Gerar APK</button><button class="btn btn-ghost" data-action="wl-restore">Restaurar identidade padrão Tec Play</button></div></div><p class="wl-intro">Envie uma logo e o Tec Play cuida do resto. O sistema gera automaticamente o ícone, o banner para Android TV e a tela de abertura.</p><section class="panel"><div class="panel-header"><h3>Identidade do aplicativo</h3><small>configuração por organização</small></div><div class="split-grid"><div class="field"><label for="wl-display-name">Nome do aplicativo</label><input id="wl-display-name" data-wl-field="display_name" value="${escapeHtml(profile.display_name||'Tec Play')}"></div><div class="field"><label for="wl-slug">Slug</label><input id="wl-slug" data-wl-field="slug" value="${escapeHtml(profile.slug||'tec-play')}"></div><div class="field"><label for="wl-application-id">Application ID</label><input id="wl-application-id" data-wl-field="application_id" value="${escapeHtml(profile.application_id||'br.com.tecplay.player')}" ${locked?'disabled':''}>${locked?'<span class="wl-lock-note">🔒 Application ID bloqueado</span><small class="muted-copy">Este identificador foi bloqueado após a primeira release.</small>':''}</div><div class="field"><label for="wl-version-name">Version Name</label><input id="wl-version-name" data-wl-field="version_name" value="${escapeHtml(profile.version_name||'1.0.0')}"></div><div class="field"><label for="wl-version-code">Version Code</label><input id="wl-version-code" type="number" min="1" data-wl-field="version_code" value="${profile.version_code||1}"></div><div class="field"><label for="wl-primary-color">Cor principal</label><div class="wl-color-control"><input id="wl-primary-color" type="color" data-wl-field="primary_color" value="${escapeHtml(primary)}"><output data-wl-hex-for="primary_color">${escapeHtml(primary)}</output></div><small class="muted-copy">Usada em elementos de destaque e no indicador de carregamento.</small></div><div class="field"><label for="wl-background-color">Cor de fundo</label><div class="wl-color-control"><input id="wl-background-color" type="color" data-wl-field="background_color" value="${escapeHtml(background)}"><output data-wl-hex-for="background_color">${escapeHtml(background)}</output></div><small class="muted-copy">Usada na tela de abertura e na composição automática da identidade.</small></div></div></section><section class="panel wl-logo-card"><div class="panel-header"><div><h3>Logo da marca</h3><small>Envie sua logo e o Tec Play prepara automaticamente a identidade do aplicativo.</small></div><span class="badge">${wlAssetState(profile.logo_kind||'DEFAULT')}</span></div>${wlAssetPreview(profile,'logo','logo principal')}${transparencyLabel?`<span class="wl-state derived">✓ ${transparencyLabel}</span>`:''}${profile.logo_path?'<p class="wl-asset-description">Logo atual processada. Você pode trocá-la a qualquer momento.</p>':'<p class="wl-asset-description">PNG, JPG ou WEBP · alta resolução recomendada · fundo transparente recomendado.</p>'}<div class="actions"><label class="btn btn-primary">${profile.logo_path?'Trocar logo':'Enviar logo'}<input type="file" data-wl-upload="logo" accept="image/png,image/jpeg,image/webp" hidden></label>${transparencyHint?'<button class="btn btn-secondary" data-action="wl-analyze-logo">Remover fundo automaticamente</button>':''}${profile.logo_source==='TRANSPARENT'?'<button class="btn btn-ghost" data-action="wl-use-original">Usar original</button>':''}</div>${transparencyHint?'<p class="muted-copy">O Tec Play detectou um fundo uniforme. Você pode visualizar a remoção e aplicar somente se o recorte estiver correto.</p>':''}<p class="muted-copy">Após enviar sua logo, o Tec Play gera automaticamente o ícone, o banner para Android TV e a tela de abertura. Você não precisa fazer três uploads extras.</p></section>${profile.logo_transparent_path?`<section class="panel"><div class="panel-header"><div><h3>Revisão de transparência</h3><small>Compare antes de aplicar a remoção de fundo.</small></div></div><div class="wl-generated-grid"><div><h4>Original</h4>${wlAssetPreview(profile,'logo','logo original')}</div><div><h4>Fundo removido</h4>${wlAssetPreview(profile,'logo-transparent','candidato transparente')}</div></div><div class="actions"><button class="btn btn-primary" data-action="wl-apply-transparent">Usar fundo removido</button><button class="btn btn-ghost" data-action="wl-use-original">Manter original</button></div></section>`:''}<section class="panel"><div class="panel-header"><div><h3>Gerados automaticamente</h3><small>O Tec Play adapta sua identidade para cada formato necessário.</small></div></div><div class="wl-generated-grid">${wlAssetCard('Ícone do aplicativo','icon',profile,'Usado no launcher e na lista de aplicativos.')}${wlAssetCard('Banner para Android TV','banner',profile,'Imagem exibida no launcher da Android TV · 320 × 180 px · 16:9.')}${wlAssetCard('Tela de abertura','splash',profile,'Exibida enquanto o aplicativo está iniciando.')}</div></section><details class="wl-advanced"><summary>Personalizações avançadas</summary><div class="wl-advanced-body"><p class="muted-copy">Use apenas se quiser substituir algum dos itens gerados automaticamente.</p><p class="muted-copy">Cada personalização é independente. Para voltar um item ao automático, use “Usar gerado automaticamente” no card correspondente.</p></div></details><section class="panel"><div class="panel-header"><div><h3>Preview do aplicativo</h3><small>Visualização compacta dos formatos usados no Android.</small></div></div><div class="wl-generated-grid"><div><h4>Ícone do aplicativo</h4>${wlAssetPreview(profile,'icon','launcher')}</div><div><h4>Android TV</h4>${wlAssetPreview(profile,'banner','launcher 16:9')}</div><div><h4>Tela de abertura</h4>${wlAssetPreview(profile,'splash','logo centralizada')}</div></div></section><section class="panel"><div class="panel-header"><div><h3>Histórico de builds</h3><small>Gera uma nova versão release assinada com a identidade configurada acima.</small></div></div>${builds.length?`<div class="table-wrap"><table><thead><tr><th>Versão</th><th>Code</th><th>Application ID</th><th>Status</th><th>Criado em</th><th>Tamanho</th><th>SHA-256</th><th>Ação</th></tr></thead><tbody>${builds.map(x=>`<tr><td>${escapeHtml(x.version_name||'—')}</td><td>${x.version_code||'—'}</td><td>${escapeHtml(x.application_id||'—')}</td><td>${badge(x.status)}</td><td>${date(x.created_at)}</td><td class="wl-history-size">${wlFormatBytes(x.artifact_size)}</td><td>${escapeHtml(x.artifact_sha256?`${x.artifact_sha256.slice(0,8)}…${x.artifact_sha256.slice(-8)}`:'—')}</td><td>${x.status==='SUCCESS'?`<a class="btn btn-secondary" href="/api/admin/android-builds/${x.id}/download">Download APK</a>`:'—'}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Nenhum build gerado.</div>'}</section>`; }
new MutationObserver(()=>{if(!whiteLabelOrganizationId()||state.user?.role!=='SUPER_ADMIN')return;const tabs=document.querySelector('#content .tabs');if(!tabs||tabs.querySelector('[data-action="organization-white-label"]'))return;const b=document.createElement('button');b.className='btn btn-ghost';b.dataset.action='organization-white-label';b.dataset.id=whiteLabelOrganizationId();b.textContent='Aplicativo / White Label';tabs.appendChild(b);}).observe(document.getElementById('content'),{childList:true,subtree:true});
document.getElementById('content').addEventListener('click',async event=>{const target=event.target.closest('[data-action]');if(!target||!whiteLabelOrganizationId())return;try{if(target.dataset.action==='organization-white-label'){document.getElementById('content').innerHTML='<div class="panel"><div class="empty">Carregando White Label…</div></div>';document.getElementById('content').innerHTML=await loadWhiteLabelView();}else if(target.dataset.action==='wl-save'){const body={};document.querySelectorAll('[data-wl-field]').forEach(x=>body[x.dataset.wlField]=x.type==='number'?Number(x.value):x.value);await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label`,{method:'PUT',body:JSON.stringify(body)});toast('Configurações salvas.');document.getElementById('content').innerHTML=await loadWhiteLabelView();}else if(target.dataset.action==='wl-restore'){if(!confirm(translateText('Restaurar a identidade visual padrão do Tec Play para este cliente?')))return;await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/restore-default`,{method:'POST'});toast('Padrão Tec Play restaurado.');document.getElementById('content').innerHTML=await loadWhiteLabelView();}else if(target.dataset.action==='wl-derived'){await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/assets/${target.dataset.kind}/derived`,{method:'POST'});toast('Asset derivado atualizado.');document.getElementById('content').innerHTML=await loadWhiteLabelView();}else if(target.dataset.action==='wl-analyze-logo'){await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/logo/analyze-background`,{method:'POST'});toast('Análise de fundo concluída.');document.getElementById('content').innerHTML=await loadWhiteLabelView();}else if(target.dataset.action==='wl-apply-transparent'){await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/logo/apply-transparent`,{method:'POST'});toast('Versão com fundo removido aplicada.');document.getElementById('content').innerHTML=await loadWhiteLabelView();}else if(target.dataset.action==='wl-use-original'){await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/logo/use-original`,{method:'POST'});toast('Logo original restaurada.');document.getElementById('content').innerHTML=await loadWhiteLabelView();}}catch(error){toast(error.message,true);}});
function licenseReclaimConfirmation(impact = {}) { const players = Number(impact.players || 0); const terminals = Number(impact.terminals || 0); if (currentLanguage() === 'en') return `This action will affect ${players} player${players === 1 ? '' : 's'} and ${terminals} terminal${terminals === 1 ? '' : 's'}. Confirm?`; if (currentLanguage() === 'es') return `Esta acción afectará a ${players} player${players === 1 ? '' : 's'} y ${terminals} terminal${terminals === 1 ? '' : 'es'}. ¿Confirmar?`; return `A ação impactará ${players} Players e ${terminals} terminais. Confirmar?`; }
document.getElementById('content').addEventListener('change',async event=>{const input=event.target.closest('[data-wl-upload]');if(!input||!input.files?.[0])return;try{const form=new FormData();form.append('file',input.files[0]);await fetch(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/assets/${input.dataset.wlUpload}`,{method:'POST',body:form,credentials:'same-origin',headers:tabRequestHeaders()}).then(async r=>{if(!r.ok)throw new Error(CLIENT_ERROR_MESSAGE);});if(input.dataset.wlUpload==='logo')await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/logo/analyze-background`,{method:'POST'});toast('Asset enviado.');document.getElementById('content').innerHTML=await loadWhiteLabelView();}catch(error){toast(error.message,true);}});
document.getElementById('content').addEventListener('input',event=>{const input=event.target.closest('[data-wl-field][type="color"]');if(!input)return;const output=document.querySelector(`[data-wl-hex-for="${input.dataset.wlField}"]`);if(output)output.value=output.textContent=input.value.toUpperCase();});
document.getElementById('content').addEventListener('click',async event=>{const target=event.target.closest('[data-action="wl-build"]');if(!target||!whiteLabelOrganizationId())return;try{target.disabled=true;const queued=await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/android-builds`,{method:'POST'});toast('Build colocado na fila.');document.getElementById('content').innerHTML=await loadWhiteLabelView();if(queued.job?.id)pollWhiteLabelBuild(queued.job.id).catch(error=>toast(error.message,true));}catch(error){toast(error.message,true);}finally{target.disabled=false;}});

function renumberPlaylistItems() { const rows = [...document.querySelectorAll('[data-playlist-item]')]; rows.forEach((row, index) => { const order = row.querySelector('.playlist-order'); if (order) order.textContent = String(index + 1); row.querySelector('[data-direction="up"]')?.toggleAttribute('disabled', index === 0); row.querySelector('[data-direction="down"]')?.toggleAttribute('disabled', index === rows.length - 1); }); const count = document.querySelector('[data-playlist-item-count]'); if (count) count.textContent = `${rows.length} itens`; }
async function openMediaAssetPlaylistModal(target) {
  const assetId = target.dataset.assetId;
  if (state.user.role !== 'SUPER_ADMIN') {
    const orgId = state.user.organizationId;
    const base = playlistBase(orgId);
    const data = await request(`${base}/playlists`);
    if (!data.playlists?.length) { toast('Crie uma playlist antes de adicionar arquivos.', true); return; }
    openModal('Adicionar à playlist', `<div class="field"><label>Selecione a playlist</label><select name="playlistId" required>${data.playlists.map((playlist) => `<option value="${escapeHtml(playlist.id)}">${escapeHtml(playlist.name)}</option>`).join('')}</select></div><div class="field"><label>Duração da imagem (segundos)</label><input name="durationSeconds" type="number" min="1" max="86400" value="10"></div>`, 'Adicionar', async (form) => { await request(`${base}/media/${encodeURIComponent(assetId)}/add-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: form.get('playlistId'), durationSeconds: form.get('durationSeconds') }) }); toast('Arquivo adicionado à playlist.'); });
    return;
  }
  const organizations = (await requestCached('/api/admin/customers')).customers.map((customer) => ({ id: `customer-${customer.id}`, name: customer.name }));
  const catalogs = await Promise.all(organizations.map(async (organization) => ({ ...organization, playlists: (await request(`/api/admin/playlists?organizationId=${encodeURIComponent(organization.id)}`)).playlists || [] })));
  const available = catalogs.filter((organization) => organization.playlists.length);
  if (!available.length) { toast('Crie uma playlist antes de adicionar arquivos.', true); return; }
  const sourceOrgId = target.dataset.orgId && target.dataset.orgId !== 'all' ? target.dataset.orgId : available[0].id;
  const defaultOrgId = available.some((organization) => organization.id === sourceOrgId) ? sourceOrgId : available[0].id;
  const organizationOptions = available.map((organization) => `<option value="${escapeHtml(organization.id)}" ${organization.id === defaultOrgId ? 'selected' : ''}>${escapeHtml(organization.name)}</option>`).join('');
  const playlistOptions = catalogs.flatMap((organization) => organization.playlists.map((playlist) => `<option value="${escapeHtml(playlist.id)}" data-organization-id="${escapeHtml(organization.id)}" ${organization.id === defaultOrgId && playlist.id === organization.playlists[0].id ? 'selected' : ''}>${escapeHtml(organization.name)} · ${escapeHtml(playlist.name)}</option>`)).join('');
  openModal('Adicionar à playlist', `<div class="field"><label>Empresa de destino</label><select name="targetOrganizationId" data-media-target-organization required>${organizationOptions}</select></div><div class="field"><label>Playlist de destino</label><select name="playlistId" data-media-target-playlist required>${playlistOptions}</select></div><div class="field"><label>Duração da imagem (segundos)</label><input name="durationSeconds" type="number" min="1" max="86400" value="10"></div>`, 'Adicionar', async (form) => { const destination = form.get('targetOrganizationId'); await request(`/api/organizations/${encodeURIComponent(destination)}/media/${encodeURIComponent(assetId)}/add-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: form.get('playlistId'), durationSeconds: form.get('durationSeconds') }) }); toast('Arquivo adicionado à playlist da empresa selecionada.'); });
  const organizationSelect = document.querySelector('[data-media-target-organization]');
  const playlistSelect = document.querySelector('[data-media-target-playlist]');
  const syncPlaylists = () => { const selectedOrgId = organizationSelect?.value; const options = [...(playlistSelect?.options || [])]; options.forEach((option) => { option.hidden = option.dataset.organizationId !== selectedOrgId; }); const selected = options.find((option) => option.dataset.organizationId === selectedOrgId); if (selected) playlistSelect.value = selected.value; };
  organizationSelect?.addEventListener('change', syncPlaylists);
  syncPlaylists();
}
document.getElementById('content').addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action]'); if (!target) return;
  const action = target.dataset.action;
  try {
    if (action === 'media-open-upload') { if (target.disabled) return; document.querySelector('[data-media-library-upload]')?.click();
    } else if (action === 'playlist-files') { state.view = 'contents'; state.contentSection = 'files'; state.playlistSection = 'files'; state.playlistLibrarySource = 'files'; state.programmingExpanded = false; state.contentsExpanded = true; state.playlistId = null; state.mediaFolderId = ''; await renderView();
    } else if (action === 'playlist-list') { state.playlistSection = 'playlists'; state.playlistId = null; await renderView();
    } else if (action === 'media-folder-select') { state.mediaFolderId = target.dataset.folderId || ''; await renderView();
    } else if (action === 'media-folder-edit') { openMediaFolderEdit(target);
    } else if (action === 'media-folder-delete') { await deleteMediaFolderFromLibrary(target);
    } else if (action === 'media-clear-files') {
      const orgId = target.dataset.orgId || playlistTargetOrg();
      if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) { toast('Selecione uma empresa para esvaziar os arquivos.', true); return; }
      const base = mediaOrganizationBase(orgId);
      const preview = await request(`${base}/media/empty`, { method: 'DELETE', body: JSON.stringify({ preview: true }) });
      const protectedNames = (preview.protectedAssets || []).map((asset) => `• ${asset.name}`).join('\n');
      const message = `Arquivos que não podem ser excluídos (${preview.protectedCount || 0}) porque estão em playlists ou notícias:\n${protectedNames || '• Nenhum'}\n\n${preview.deletableCount || 0} arquivo${preview.deletableCount === 1 ? '' : 's'} livre${preview.deletableCount === 1 ? '' : 's'} será${preview.deletableCount === 1 ? '' : 'ão'} excluído${preview.deletableCount === 1 ? '' : 's'}.\n\nTem certeza que deseja excluir?`;
      if (!confirm(message)) return;
      const result = await request(`${base}/media/empty`, { method: 'DELETE', body: JSON.stringify({ confirm: true }) });
      state.mediaFolderId = '';
      state.mediaSearch = '';
      state.mediaTypeFilter = 'ALL';
      toast(`${result.deletedCount || 0} arquivo${result.deletedCount === 1 ? '' : 's'} excluído${result.deletedCount === 1 ? '' : 's'}.`);
      await renderView();
    } else if (action === 'media-view-mode') { if (['large', 'small', 'list'].includes(target.dataset.mode)) { state.mediaViewMode = target.dataset.mode; persistMediaViewMode(state.mediaViewMode); await renderView(); }
     } else if (action === 'playlist-library-type-filter') { const filter = String(target.dataset.playlistLibraryTypeFilter || '').toUpperCase(); state.playlistLibraryTypeFilter = ['ALL', 'IMAGE', 'VIDEO'].includes(filter) ? filter : 'ALL'; applyPlaylistLibrarySearch(target.closest('[data-playlist-editor]') || document);
    } else if (action === 'media-create-folder') { if (state.user.role === 'SUPER_ADMIN' && playlistTargetOrg() === 'all') { toast('Selecione uma empresa para criar a pasta.', true); return; } openModal('Nova pasta', '<div class="field"><label>Nome da pasta</label><input name="name" required maxlength="120" placeholder="Campanhas de verão"></div>', 'Criar pasta', async (form) => { const base = playlistBase(); await request(`${base}/media/folders`, { method: 'POST', body: JSON.stringify({ name: form.get('name') }) }); toast('Pasta criada.'); });
     } else if (action === 'media-add-to-playlist') { await openMediaAssetPlaylistModal(target);
    } else if (action === 'media-rename') { openMediaAssetRename(target);
    } else if (action === 'media-duplicate') { const orgId = target.dataset.orgId || playlistTargetOrg(); if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) { toast('Selecione uma empresa para duplicar o arquivo.', true); return; } const base = state.user.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(orgId)}` : playlistBase(); await request(`${base}/media/${encodeURIComponent(target.dataset.assetId)}/duplicate`, { method: 'POST', body: JSON.stringify({}) }); toast('Arquivo duplicado.'); await renderView();
    } else if (action === 'media-delete') { const orgId = target.dataset.orgId || playlistTargetOrg(); if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) { toast('Selecione uma empresa para excluir o arquivo.', true); return; } const base = state.user.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(orgId)}` : playlistBase(); const references = Number(target.dataset.playlistReferences || 0); const name = target.dataset.assetName || 'este arquivo'; if (!confirm(mediaDeleteConfirmation(name, references))) return; await request(`${base}/media/${encodeURIComponent(target.dataset.assetId)}`, { method: 'DELETE', body: JSON.stringify({ confirm: true }) }); toast('Arquivo excluído.'); await renderView();
    } else if (action === 'playlist-new') {
      let body = '<div class="field"><label>Nome da playlist</label><input name="name" required placeholder="Recepção"></div>';
      if (state.user.role === 'SUPER_ADMIN') { const customers = (await requestCached('/api/admin/customers')).customers; body += `<div class="field"><label>Organização</label><select name="organizationId" required>${customers.map((customer) => `<option value="customer-${escapeHtml(customer.id)}">${escapeHtml(customer.name)}</option>`).join('')}</select></div>`; }
      openModal('Nova playlist', body, 'Criar playlist', async (form) => { const orgId = state.user.role === 'SUPER_ADMIN' ? form.get('organizationId') : state.user.organizationId; state.playlistOrganizationId = orgId; const result = await request(`${playlistBase(orgId)}/playlists`, { method: 'POST', body: JSON.stringify({ name: form.get('name'), description: '' }) }); state.view = 'playlists'; state.playlistId = result.playlist.id; state.playlistOrganizationId = orgId; state.lastPlaylistId = result.playlist.id; state.lastPlaylistOrganizationId = orgId; state.playlistSection = 'files'; state.playlistLibrarySource = 'files'; await renderView(); });
    } else if (action === 'playlist-edit') { state.programmingExpanded = true; state.contentsExpanded = false; state.view = 'playlists'; state.playlistId = target.dataset.id; state.playlistOrganizationId = target.dataset.orgId || state.user.organizationId; state.lastPlaylistId = state.playlistId; state.lastPlaylistOrganizationId = state.playlistOrganizationId; state.playlistSection = 'files'; state.playlistLibrarySource = 'files'; await renderView();
     } else if (action === 'playlist-back') { state.playlistId = null; state.playlistOrganizationId = null; state.playlistSection = 'playlists'; state.playlistLibrarySource = 'files'; await renderView();
     } else if (action === 'playlist-save') { await savePlaylistEditor(); toast('Playlist salva.');
     } else if (action === 'playlist-grouping-new') { openPlaylistGroupingEditor();
     } else if (action === 'playlist-grouping-edit') { openPlaylistGroupingEditor(target.dataset.groupingId || '');
     } else if (action === 'playlist-grouping-add') { await addPlaylistGroupingToPlaylist(target.dataset.groupingId);
     } else if (action === 'playlist-grouping-copy') { const editor = document.querySelector('[data-playlist-editor]'); if (!editor) return; const base = playlistBase(editor.dataset.orgId); await request(`${base}/playlist-groupings/${encodeURIComponent(target.dataset.groupingId)}/duplicate`, { method: 'POST', body: JSON.stringify({}) }); const response = await request(`${base}/playlist-groupings`); state.playlistGroupings = response.groupings || []; await refreshPlaylistEditor(); toast('Agrupamento copiado.');
     } else if (action === 'playlist-grouping-delete') { const editor = document.querySelector('[data-playlist-editor]'); if (!editor) return; if (!confirm('Excluir este agrupamento? Ele também será removido dos blocos de playlist em que foi usado. Os arquivos continuam na biblioteca.')) return; const base = playlistBase(editor.dataset.orgId); await request(`${base}/playlist-groupings/${encodeURIComponent(target.dataset.groupingId)}`, { method: 'DELETE' }); state.playlistGroupings = (state.playlistGroupings || []).filter((group) => group.id !== target.dataset.groupingId); await refreshPlaylistEditor(); toast('Agrupamento excluído.');
     } else if (action === 'playlist-edit-item') { openPlaylistItemEditor(target);
     } else if (action === 'playlist-edit-folder') { openPlaylistFolderEditor(target);
     } else if (action === 'playlist-copy-folder') { const editor = document.querySelector('[data-playlist-editor]'); if (!editor || !target.dataset.instanceId) return; const folder = target.closest('[data-playlist-folder-item]'); if (folder?.dataset.playlistIsGrouping === '1') { await addPlaylistGroupingToPlaylist(String(target.dataset.sourceId || folder.dataset.sourceId).replace(/^LOCAL_GROUPING:/, ''), editor); } else { await request(`/api/org/google-drive/playlist-instances/${encodeURIComponent(target.dataset.instanceId)}/copy`, { method: 'POST', body: JSON.stringify({ playlistId: editor.dataset.playlistId }) }); await refreshPlaylistEditor(); toast('Cópia da pasta criada na playlist.'); }
     } else if (action === 'playlist-remove-folder') { const editor = document.querySelector('[data-playlist-editor]'); if (!editor) return; const folder = target.closest('[data-playlist-folder-item]'); if (!confirm(folder?.dataset.playlistIsGrouping === '1' ? 'Remover este agrupamento da playlist? Os arquivos continuam no agrupamento e na biblioteca.' : 'Remover esta pasta da playlist? Os arquivos continuam disponíveis no Google Drive.')) return; if (folder?.dataset.playlistIsGrouping === '1') { playlistFolderBlockNodes(folder).forEach((node) => node.remove()); renumberPlaylistItems(); await savePlaylistEditor(); } else { if (target.dataset.instanceId) await request(`/api/org/google-drive/playlist-instances/${encodeURIComponent(target.dataset.instanceId)}`, { method: 'DELETE', body: JSON.stringify({ playlistId: editor.dataset.playlistId }) }); else await request(`/api/org/google-drive/public-sources/${encodeURIComponent(target.dataset.sourceId)}/detach-from-playlist`, { method: 'DELETE', body: JSON.stringify({ playlistId: editor.dataset.playlistId }) }); toast('Pasta removida da playlist.'); await refreshPlaylistEditor(); }
     } else if (action === 'playlist-toggle-mode') { const editor = document.querySelector('[data-playlist-editor]'); if (!editor) return; const mode = target.dataset.mode === 'RANDOM' ? 'LOOP' : 'RANDOM'; const label = mode === 'RANDOM' ? 'Aleatório' : 'Loop'; editor.dataset.playlistMode = mode; target.dataset.mode = mode; target.setAttribute('aria-pressed', String(mode === 'RANDOM')); target.title = `Modo de reprodução: ${label}`; target.innerHTML = `${icon(mode === 'RANDOM' ? 'shuffle' : 'loop')}<span>${label}</span>`; if (mode === 'RANDOM') shufflePlaylistPreview(editor); else restorePlaylistPreview(editor); renumberPlaylistItems();
     } else if (action === 'playlist-move-item') { const item = target.closest('[data-playlist-item]'); const sibling = target.dataset.direction === 'up' ? item?.previousElementSibling : item?.nextElementSibling; if (item && sibling?.matches('[data-playlist-item]')) { item.parentElement.insertBefore(item, target.dataset.direction === 'up' ? sibling : sibling.nextSibling); renumberPlaylistItems(); }
       } else if (action === 'playlist-move-folder') { const folder = target.closest('[data-playlist-folder-item]'); const list = folder?.parentElement; const entries = list ? [...list.children].filter((entry) => entry.matches('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item]')) : []; const index = folder ? entries.indexOf(folder) : -1; const sibling = index >= 0 ? entries[index + (target.dataset.direction === 'up' ? -1 : 1)] : null; if (folder && sibling) { movePlaylistFolderBlock(folder, sibling, target.dataset.direction === 'up', list); renumberPlaylistItems(); }
     } else if (action === 'playlist-copy-item') { const item = target.closest('[data-playlist-item]'); if (item) { const copy = item.cloneNode(true); copy.classList.remove('is-dragging'); item.parentElement.insertBefore(copy, item.nextSibling); renumberPlaylistItems(); }
    } else if (action === 'playlist-duplicate') { const base = playlistBase(target.dataset.orgId || state.user.organizationId); await request(`${base}/playlists/${target.dataset.id}/duplicate`, { method: 'POST', body: JSON.stringify({}) }); toast('Playlist duplicada.'); state.playlistId = null; state.view = 'playlists'; state.playlistSection = 'playlists'; await renderView();
    } else if (action === 'playlist-delete') { if (!confirm(translateText('Excluir esta playlist? Os arquivos de mídia continuarão disponíveis para outras playlists.'))) return; const base = playlistBase(target.dataset.orgId || state.user.organizationId); await request(`${base}/playlists/${target.dataset.id}`, { method: 'DELETE' }); toast('Playlist excluída.'); state.playlistId = null; await renderView();
     } else if (action === 'playlist-preview-asset') { if (target.dataset.mediaType === 'IMAGE') void preloadDriveImage(target.dataset.mediaUrl, 'high'); previewPlaylistMedia(target.dataset.mediaUrl, target.dataset.mediaType, target.dataset.mediaName, target.dataset.mediaThumbnail);
    } else if (action === 'news-preview') { const url = target.dataset.newsPreviewUrl; if (url) previewPlaylistMedia(url, 'IMAGE', target.dataset.newsPreviewName || 'Pré-visualização da notícia', url, { zoomable: true });
    } else if (action === 'playlist-remove-item') { target.closest('[data-playlist-item]')?.remove(); renumberPlaylistItems(); if (!document.querySelector('[data-playlist-item]')) document.querySelector('[data-playlist-items]')?.insertAdjacentHTML('beforeend', '<div class="empty playlist-items-empty">Adicione imagens ou vídeos à playlist.</div>');
    } else if (action === 'terminal-playlist') {
      let orgId = target.dataset.orgId || state.user.organizationId;
      if (state.user.role === 'SUPER_ADMIN' && !orgId) {
        const detail = await request(`/api/admin/terminals/${encodeURIComponent(target.dataset.id)}`);
        orgId = detail.terminal?.organization_id || '';
      }
      if (!orgId) throw new Error('Não foi possível identificar a organização do terminal.');
      const base = state.user.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(orgId)}` : '/api/org';
      const playlistEndpoint = state.user.role === 'SUPER_ADMIN'
        ? `/api/admin/playlists?organizationId=${encodeURIComponent(orgId)}`
        : `${base}/playlists`;
      const available = (await request(playlistEndpoint)).playlists;
      const currentId = target.dataset.playlistId || '';
      const currentName = available.find((playlist) => playlist.id === currentId)?.name || 'Nenhuma playlist';
      openModal('Selecionar playlist', `<p class="muted-copy">Terminal: ${escapeHtml(target.closest('tr')?.querySelector('td strong')?.textContent || '')}</p><div class="field"><label>Playlist atual</label><strong class="modal-current-value">${escapeHtml(currentName)}</strong></div><div class="field"><label>Nova playlist</label><select name="playlistId"><option value="">Nenhuma playlist</option>${available.map((playlist) => `<option value="${escapeHtml(playlist.id)}" ${playlist.id === currentId ? 'selected' : ''}>${escapeHtml(playlist.name)}</option>`).join('')}</select></div>`, 'Aplicar', async (form) => { await request(`${base}/terminals/${target.dataset.id}/playlist`, { method: 'PUT', body: JSON.stringify({ playlistId: form.get('playlistId') || null }) }); invalidateDashboardMap(); });
    } else if (action === 'terminal-location') { const endpoint = state.user.role === 'SUPER_ADMIN' ? `/api/admin/terminals/${target.dataset.id}` : `/api/studio/terminals/${target.dataset.id}`; const detail = await request(endpoint); const terminal = detail.terminal || {}; openModal('Definir localização', `<p class="muted-copy">Clique no mapa para marcar o ponto real do terminal ou ajuste as coordenadas abaixo.</p><div class="field"><label>Nome/local</label><input name="locationLabel" value="${escapeHtml(terminal.location_label || '')}" placeholder="Recepção Matriz"></div><div class="split-grid"><div class="field"><label>Latitude</label><input name="latitude" type="number" step="0.000001" inputmode="decimal" min="-90" max="90" value="${escapeHtml(terminal.latitude ?? '')}" required></div><div class="field"><label>Longitude</label><input name="longitude" type="number" step="0.000001" inputmode="decimal" min="-180" max="180" value="${escapeHtml(terminal.longitude ?? '')}" required></div></div>`, 'Salvar localização', async (form) => { const orgId = target.dataset.orgId || state.user.organizationId; const base = state.user.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(orgId)}` : '/api/org'; await request(`${base}/terminals/${target.dataset.id}/location`, { method: 'PUT', body: JSON.stringify({ locationLabel: form.get('locationLabel'), latitude: form.get('latitude'), longitude: form.get('longitude') }) }); invalidateDashboardMap(); }); }
  } catch (error) { toast(error.message, true); }
});
document.getElementById('content').addEventListener('change', async (event) => { const input = event.target.closest('[data-media-library-upload]'); if (!input || !input.files?.length) return; const orgId = input.dataset.orgId || playlistTargetOrg(); try { if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) throw new Error('Selecione uma empresa antes de enviar arquivos.'); await uploadPlaylistFiles(input.files, orgId, state.mediaFolderId); toast('Arquivos enviados para a biblioteca.'); } catch (error) { toast(error.message, true); } finally { input.value = ''; } });
document.getElementById('content').addEventListener('change', async (event) => { const organizationSelect = event.target.closest('[data-media-organization]'); if (!organizationSelect) return; state.playlistOrganizationId = organizationSelect.value; state.mediaFolderId = ''; await renderView(); });
function mediaOrganizationBase(orgId) { return state.user.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(orgId)}` : '/api/org'; }
async function moveMediaAssetToFolder(assetId, folderId, orgId) { const base = mediaOrganizationBase(orgId || playlistTargetOrg()); await request(`${base}/media/${encodeURIComponent(assetId)}/folder`, { method: 'PATCH', body: JSON.stringify({ folderId: folderId || null }) }); }
async function associateMediaAssetsWithPlaylist(assets, editor) { const base = playlistBase(editor.dataset.orgId); let added = 0; for (const asset of assets || []) { try { await request(`${base}/media/${encodeURIComponent(asset.id)}/add-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: editor.dataset.playlistId, durationSeconds: asset.media_type === 'IMAGE' ? 10 : -1 }) }); added += 1; } catch (error) { if (error.code !== 'MEDIA_ALREADY_IN_PLAYLIST') throw error; } } await refreshPlaylistEditor(); return added; }
document.getElementById('content').addEventListener('dragover', (event) => { const folder = event.target.closest('[data-media-folder-drop]'); if (folder) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; folder.classList.add('is-drag-over'); } const library = event.target.closest('[data-media-library-dropzone]'); if (library && !folder) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; library.classList.add('is-drag-over'); } const zone = event.target.closest('[data-playlist-dropzone]'); if (zone) { event.preventDefault(); const draggedItem = document.querySelector('[data-playlist-item].is-dragging, [data-playlist-folder-item].is-dragging'); event.dataTransfer.dropEffect = draggedItem ? 'move' : 'copy'; updatePlaylistDropIndicator(event); } const item = event.target.closest('[data-playlist-item]'); if (item) event.preventDefault(); });
document.getElementById('content').addEventListener('dragleave', (event) => { event.target.closest('[data-media-folder-drop]')?.classList.remove('is-drag-over'); event.target.closest('[data-media-library-dropzone]')?.classList.remove('is-drag-over'); if (!event.relatedTarget || !event.currentTarget.contains(event.relatedTarget)) clearPlaylistDropIndicator(); });
document.getElementById('content').addEventListener('drop', async (event) => { const folder = event.target.closest('[data-media-folder-drop]'); if (folder) { event.preventDefault(); folder.classList.remove('is-drag-over'); const files = event.dataTransfer?.files; try { if (files?.length) { const orgId = folder.dataset.folderOrgId || playlistTargetOrg(); if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) throw new Error('Selecione uma empresa para enviar o arquivo.'); await uploadPlaylistFiles(files, orgId, folder.dataset.folderId || ''); } else { const raw = event.dataTransfer?.getData('application/x-tecplay-library-asset') || event.dataTransfer?.getData('text/plain'); if (raw) { const payload = JSON.parse(raw); const assetId = payload.assetId || payload.media_asset_id; if (!assetId) throw new Error('Não foi possível identificar o arquivo arrastado.'); const folderOrg = folder.dataset.folderOrgId || payload.orgId || playlistTargetOrg(); if (payload.orgId && folderOrg && payload.orgId !== folderOrg) throw new Error('O arquivo e a pasta precisam pertencer à mesma empresa.'); await moveMediaAssetToFolder(assetId, folder.dataset.folderId || '', folderOrg); await renderView(); } } } catch (error) { toast(error.message, true); } return; } const zone = event.target.closest('[data-playlist-dropzone]'); const draggedItem = document.querySelector('[data-playlist-item].is-dragging'); if (zone && draggedItem) { event.preventDefault(); const item = event.target.closest('[data-playlist-item]'); if (item && item !== draggedItem) item.parentElement.insertBefore(draggedItem, event.clientY < item.getBoundingClientRect().top + item.offsetHeight / 2 ? item : item.nextSibling); draggedItem.classList.remove('is-dragging'); zone.classList.remove('is-dragging'); clearPlaylistDropIndicator(); renumberPlaylistItems(); await savePlaylistEditor(); return; } if (zone) { event.preventDefault(); zone.classList.remove('is-dragging'); const editor = document.querySelector('[data-playlist-editor]'); const files = event.dataTransfer?.files; try { if (files?.length) { const assets = await uploadPlaylistFiles(files, editor.dataset.orgId, '', { refresh: false }); const added = await associateMediaAssetsWithPlaylist(assets, editor); toast(`${added} arquivo${added === 1 ? '' : 's'} adicionado${added === 1 ? '' : 's'} automaticamente à playlist.`); } else { const raw = event.dataTransfer?.getData('application/x-tecplay-media') || event.dataTransfer?.getData('text/plain'); if (raw) { const payload = JSON.parse(raw); const added = await associateMediaAssetsWithPlaylist([{ id: payload.media_asset_id, media_type: payload.media_type }], editor); toast(added ? 'Arquivo associado automaticamente à playlist.' : 'O arquivo já estava na playlist.'); } } } catch (error) { toast(error.message, true); } return; } const library = event.target.closest('[data-media-library-dropzone]'); if (library) { event.preventDefault(); library.classList.remove('is-drag-over'); const files = event.dataTransfer?.files; if (!files?.length) return; try { const orgId = playlistTargetOrg(); if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) throw new Error('Selecione uma empresa antes de enviar arquivos.'); await uploadPlaylistFiles(files, orgId, state.mediaFolderId); toast('Arquivos enviados para a biblioteca.'); } catch (error) { toast(error.message, true); } } });
document.getElementById('content').addEventListener('dragstart', (event) => { const mediaAsset = event.target.closest('[data-media-library-asset]'); if (mediaAsset) { const payload = { media_asset_id: mediaAsset.dataset.assetId, media_type: mediaAsset.dataset.assetType, original_filename: mediaAsset.dataset.assetName, mime_type: mediaAsset.dataset.assetMime, size_bytes: Number(mediaAsset.dataset.assetSize || 0), width: Number(mediaAsset.dataset.assetWidth || 0) || null, height: Number(mediaAsset.dataset.assetHeight || 0) || null, duration_seconds: mediaAsset.dataset.assetType === 'IMAGE' ? 10 : -1 }; event.dataTransfer.setData('application/x-tecplay-library-asset', JSON.stringify({ assetId: mediaAsset.dataset.assetId, orgId: mediaAsset.dataset.assetOrgId || '', ...payload })); event.dataTransfer.setData('application/x-tecplay-media', JSON.stringify(payload)); event.dataTransfer.setData('text/plain', JSON.stringify(payload)); event.dataTransfer.effectAllowed = 'copyMove'; mediaAsset.classList.add('is-dragging'); return; } const libraryAsset = event.target.closest('[data-playlist-library-asset]'); if (libraryAsset) { const payload = { media_asset_id: libraryAsset.dataset.assetId, media_type: libraryAsset.dataset.assetType, original_filename: libraryAsset.dataset.assetName, mime_type: libraryAsset.dataset.assetMime, size_bytes: Number(libraryAsset.dataset.assetSize || 0), width: Number(libraryAsset.dataset.assetWidth || 0) || null, height: Number(libraryAsset.dataset.assetHeight || 0) || null, duration_seconds: libraryAsset.dataset.assetType === 'IMAGE' ? 10 : -1, url: libraryAsset.dataset.assetUrl }; event.dataTransfer.setData('application/x-tecplay-media', JSON.stringify(payload)); event.dataTransfer.setData('text/plain', JSON.stringify(payload)); event.dataTransfer.effectAllowed = 'copy'; libraryAsset.classList.add('is-dragging'); return; } const item = event.target.closest('[data-playlist-item]'); if (item) { item.classList.add('is-dragging'); event.dataTransfer.effectAllowed = 'move'; } });
document.getElementById('content').addEventListener('dragend', (event) => { event.target.closest('[data-playlist-item]')?.classList.remove('is-dragging'); event.target.closest('[data-playlist-library-asset]')?.classList.remove('is-dragging'); event.target.closest('[data-media-library-asset]')?.classList.remove('is-dragging'); clearPlaylistDropIndicator(); document.querySelectorAll('[data-media-folder-drop].is-drag-over').forEach((folder) => folder.classList.remove('is-drag-over')); document.querySelectorAll('[data-media-library-dropzone].is-drag-over').forEach((library) => library.classList.remove('is-drag-over')); });

function initLocationPickerMap() {
  const body = document.querySelector('#activeModal .modal-body');
  const mapRoot = body?.querySelector('[data-location-picker-map]');
  if (!body || !mapRoot || mapRoot.dataset.ready === 'true') return;
  const latitudeInput = body.querySelector('[name="latitude"]');
  const longitudeInput = body.querySelector('[name="longitude"]');
  if (!latitudeInput || !longitudeInput) return;
  mapRoot.dataset.ready = 'true';
  const currentLatitude = Number(latitudeInput.value);
  const currentLongitude = Number(longitudeInput.value);
  const hasLocation = Number.isFinite(currentLatitude) && Number.isFinite(currentLongitude)
    && currentLatitude >= -90 && currentLatitude <= 90
    && currentLongitude >= -180 && currentLongitude <= 180;
  const defaultCenter = [-38.5016, -12.9777];
  const validLngLat = (lngLat) => Number.isFinite(Number(lngLat?.lng)) && Number.isFinite(Number(lngLat?.lat))
    && Number(lngLat.lat) >= -90 && Number(lngLat.lat) <= 90
    && Number(lngLat.lng) >= -180 && Number(lngLat.lng) <= 180;
  const setInputs = (lngLat) => {
    longitudeInput.value = Number(lngLat.lng).toFixed(6);
    latitudeInput.value = Number(lngLat.lat).toFixed(6);
  };
  if (!window.maplibregl || !window.TECPLAY_MAP_STYLE_URL) {
    mapRoot.innerHTML = '<div class="map-picker-fallback">Mapa interativo indisponível no momento. Informe latitude e longitude manualmente.</div>';
    return;
  }
  try {
    const map = new window.maplibregl.Map({
      container: mapRoot,
      style: window.TECPLAY_MAP_STYLE_URL,
      center: hasLocation ? [currentLongitude, currentLatitude] : defaultCenter,
      zoom: 14,
      minZoom: 2,
      maxZoom: 20,
      attributionControl: true
    });
    map.addControl(new window.maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    if (window.maplibregl.FullscreenControl) map.addControl(new window.maplibregl.FullscreenControl(), 'top-right');
    let marker = null;
    const setMarker = (lngLat, { center = false } = {}) => {
      if (!validLngLat(lngLat)) return false;
      const normalized = { lng: Number(lngLat.lng), lat: Number(lngLat.lat) };
      marker?.remove();
      marker = new window.maplibregl.Marker({ color: '#e31b23' }).setLngLat(normalized).addTo(map);
      setInputs(normalized);
      if (center) map.easeTo({ center: [normalized.lng, normalized.lat], zoom: Math.max(map.getZoom(), 16), duration: 250 });
      return true;
    };
    if (hasLocation) setMarker({ lng: currentLongitude, lat: currentLatitude });
    const syncMarkerFromInputs = () => {
      const latitude = Number(latitudeInput.value);
      const longitude = Number(longitudeInput.value);
      if (validLngLat({ lat: latitude, lng: longitude })) setMarker({ lat: latitude, lng: longitude }, { center: true });
    };
    latitudeInput.addEventListener('change', syncMarkerFromInputs);
    longitudeInput.addEventListener('change', syncMarkerFromInputs);
    map.on('click', (event) => setMarker(event.lngLat));
    map.once('load', () => map.resize());
    window.requestAnimationFrame(() => map.resize());
  } catch (error) {
    mapRoot.innerHTML = '<div class="map-picker-fallback">Não foi possível carregar o mapa. Informe latitude e longitude manualmente.</div>';
  }
}

const locationPickerObserver = new MutationObserver(() => {
  const body = document.querySelector('#activeModal .modal-body');
  if (!body || body.dataset.locationPickerSkip === 'true' || body.dataset.locationPickerReady === 'true') return;
  const latitudeInput = body.querySelector('[name="latitude"]');
  const longitudeInput = body.querySelector('[name="longitude"]');
  if (!latitudeInput || !longitudeInput) return;
  body.dataset.locationPickerReady = 'true';
  const hint = body.querySelector('p.muted-copy');
  if (hint) hint.textContent = 'Clique no mapa para marcar o ponto real do terminal ou ajuste as coordenadas abaixo.';
  const firstField = body.querySelector('.field');
  firstField?.insertAdjacentHTML('beforebegin', '<div class="location-picker-map" data-location-picker-map aria-label="Mapa para selecionar a localização do terminal"></div>');
  window.requestAnimationFrame(initLocationPickerMap);
});
locationPickerObserver.observe(document.getElementById('modalRoot'), { childList: true, subtree: true });

const loadReportsWithResultPanels = loadReports;
loadReports = async function loadReportsCompact() {
  const html = await loadReportsWithResultPanels();
  const root = document.createElement('div');
  root.innerHTML = html;
  const formatSelect = root.querySelector('[data-report-format]');
  if (formatSelect) formatSelect.innerHTML = `<option value="pdf" ${state.reportExportFormat === 'pdf' ? 'selected' : ''}>PDF</option><option value="csv" ${state.reportExportFormat === 'csv' ? 'selected' : ''}>CSV</option>`;
  root.querySelector('.report-metrics')?.remove();
  root.querySelectorAll('.reports-panel ~ .panel').forEach((panel) => panel.remove());
  const generateButton = root.querySelector('[data-action="reports-generate"]');
  const exportButton = root.querySelector('[data-action="reports-export"]');
  if (generateButton && exportButton) {
    const actionGroup = document.createElement('div');
    actionGroup.className = 'report-action-buttons';
    generateButton.parentNode.insertBefore(actionGroup, generateButton);
    actionGroup.append(generateButton, exportButton);
  }
  const generateIcon = generateButton?.querySelector('.icon');
  if (generateIcon) generateIcon.outerHTML = icon('reportPdf');
  const labelNode = [...(generateButton?.childNodes || [])].find((node) => node.nodeType === Node.TEXT_NODE);
  if (labelNode) labelNode.nodeValue = 'Gerar';
  return root.innerHTML;
};

function readDataTransferJson(dataTransfer, types) {
  for (const type of types) {
    try {
      const raw = dataTransfer?.getData(type);
      if (raw) return JSON.parse(raw);
    } catch (_) { /* outro formato pode estar disponível */ }
  }
  return null;
}
let activePlaylistDropPlacement = null;
function clearPlaylistDropIndicator() { document.querySelector('[data-playlist-drop-indicator]')?.remove(); activePlaylistDropPlacement = null; }
function playlistVisibleEntryNodes(list) { return [...(list?.children || [])].filter((node) => node.matches?.('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]')); }
function playlistDropTargetForEvent(event, list) {
  const direct = event.target.closest?.(playlistFolderEntrySelector());
  if (direct?.parentElement === list) return direct;
  return playlistVisibleEntryNodes(list).find((node) => event.clientY < node.getBoundingClientRect().top + node.getBoundingClientRect().height / 2) || null;
}
function playlistDropInsertAt(event, list, excludedSourceId = '') {
  const entries = playlistVisibleEntryNodes(list).filter((node) => !excludedSourceId || node.dataset.sourceId !== excludedSourceId);
  const targetIndex = entries.findIndex((node) => event.clientY < node.getBoundingClientRect().top + node.getBoundingClientRect().height / 2);
  return targetIndex === -1 ? entries.length : targetIndex;
}
function positionPlaylistDropIndicator(list, targetItem, before) {
  if (!list) return;
  let indicator = document.querySelector('[data-playlist-drop-indicator]');
  if (!indicator) {
    indicator = document.createElement('div');
    indicator.dataset.playlistDropIndicator = '';
    indicator.className = 'playlist-drop-indicator';
    indicator.setAttribute('aria-hidden', 'true');
  }
  if (indicator.parentElement !== list) list.appendChild(indicator);
  const targetBlock = playlistEntryBlockNodes(targetItem);
  const anchor = targetBlock.length ? targetBlock[before ? 0 : targetBlock.length - 1] : null;
  const listRect = list.getBoundingClientRect();
  const anchorRect = anchor?.getBoundingClientRect();
  const top = anchorRect ? (before ? anchorRect.top : anchorRect.bottom) - listRect.top + list.scrollTop : list.scrollHeight;
  indicator.style.top = `${Math.max(0, Math.round(top))}px`;
  activePlaylistDropPlacement = { list, target: targetItem || null, before: Boolean(before) };
}
function updatePlaylistDropIndicator(event) {
  const zone = event.target.closest?.('[data-playlist-dropzone]');
  if (!zone) return;
  const list = zone.querySelector('[data-playlist-items]') || zone;
  const draggedItem = document.querySelector('[data-playlist-item].is-dragging');
  if (draggedItem || document.querySelector('[data-playlist-folder-item].is-dragging')) return;
  const draggedLibraryAsset = document.querySelector('[data-playlist-library-asset].is-dragging, [data-media-library-asset].is-dragging');
  const transferTypes = [...(event.dataTransfer?.types || [])];
      const isExternalMedia = transferTypes.includes('Files') || transferTypes.includes('application/x-tecplay-media') || transferTypes.includes('application/x-tecplay-library-asset') || transferTypes.includes('application/x-tecplay-google-drive') || transferTypes.includes('application/x-tecplay-google-drive-folder') || transferTypes.includes('application/x-tecplay-playlist-grouping');
  if (!draggedItem && !draggedLibraryAsset && !isExternalMedia) return;
  const targetItem = playlistDropTargetForEvent(event, list);
  if (draggedItem && targetItem === draggedItem) { clearPlaylistDropIndicator(); return; }
  const before = Boolean(targetItem && event.clientY < targetItem.getBoundingClientRect().top + targetItem.offsetHeight / 2);
  positionPlaylistDropIndicator(list, targetItem?.parentElement === list ? targetItem : null, before);
}
function clearMediaDropIndicators() { clearPlaylistDropIndicator(); document.querySelectorAll('[data-media-folder-drop].is-drag-over').forEach((node) => node.classList.remove('is-drag-over')); document.querySelectorAll('[data-media-library-dropzone].is-drag-over').forEach((node) => node.classList.remove('is-drag-over')); }
async function handleMediaDrop(event) {
  const target = event.target;
  const folder = target.closest?.('[data-media-folder-drop]');
  const playlistZone = target.closest?.('[data-playlist-items]') || target.closest?.('[data-playlist-dropzone]');
  const library = target.closest?.('[data-media-library-dropzone]');
  if (!folder && !playlistZone && !library) return false;
  const dataTransfer = event.dataTransfer;
  const files = [...(dataTransfer?.files || [])].filter((file) => file?.name);
  const mediaPayload = readDataTransferJson(dataTransfer, ['application/x-tecplay-media']);
  const libraryPayload = readDataTransferJson(dataTransfer, ['application/x-tecplay-library-asset']);
  const payload = libraryPayload || mediaPayload;
  if (!files.length && !payload) return false;
  event.preventDefault();
  event.stopImmediatePropagation();
  clearMediaDropIndicators();
  try {
    if (folder) {
      const orgId = folder.dataset.folderOrgId || playlistTargetOrg();
      if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) throw new Error('Selecione uma empresa para enviar o arquivo.');
      if (files.length) { await uploadPlaylistFiles(files, orgId, folder.dataset.folderId || ''); return true; }
      const assetId = payload.assetId || payload.media_asset_id;
      if (!assetId) return true;
      if (payload.orgId && orgId && payload.orgId !== orgId) throw new Error('O arquivo e a pasta precisam pertencer à mesma empresa.');
      await moveMediaAssetToFolder(assetId, folder.dataset.folderId || '', orgId);
      await renderView();
      return true;
    }
    if (playlistZone) {
      const editor = document.querySelector('[data-playlist-editor]');
      if (!editor) return true;
      const targetItem = target.closest?.('[data-playlist-item]');
      const targetList = target.closest?.('[data-playlist-items]') || editor.querySelector('[data-playlist-items]');
      const insertBefore = Boolean(targetItem && event.clientY < targetItem.getBoundingClientRect().top + targetItem.offsetHeight / 2);
      let assets = [];
      if (files.length) {
        assets = await uploadPlaylistFiles(files, editor.dataset.orgId, '', { refresh: false });
      } else if (payload.media_asset_id) {
        assets = [payload];
      }
      const normalizedAssets = assets.map((asset) => ({ ...asset, media_asset_id: asset.media_asset_id || asset.id, url: asset.url || `${playlistBase(editor.dataset.orgId)}/media/${encodeURIComponent(asset.media_asset_id || asset.id)}/file` }));
      if (insertPlaylistAssetsAt(normalizedAssets, targetItem, insertBefore, targetList)) await savePlaylistEditor();
      return true;
    }
    if (library) {
      const orgId = playlistTargetOrg();
      if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) throw new Error('Selecione uma empresa antes de enviar arquivos.');
      if (files.length) { await uploadPlaylistFiles(files, orgId, state.mediaFolderId); return true; }
      const assetId = payload.assetId || payload.media_asset_id;
      if (!assetId) return true;
      if (payload.orgId && orgId && payload.orgId !== orgId) throw new Error('O arquivo e a pasta precisam pertencer à mesma empresa.');
      await moveMediaAssetToFolder(assetId, '', orgId);
      await renderView();
      return true;
    }
  } catch (error) { toast(error.message, true); }
  return true;
}
function playlistFolderBlockNodes(folder) {
  const nodes = folder ? [folder] : [];
  const instanceId = folder?.dataset.instanceId || '';
  const sourceId = folder?.dataset.sourceId || '';
  let sibling = folder?.nextElementSibling;
  while (sibling?.hasAttribute('data-playlist-hidden-drive-item')) {
    const siblingInstanceId = sibling.dataset.playlistFolderInstanceId || '';
    const sameInstance = instanceId ? siblingInstanceId === instanceId : !siblingInstanceId && sibling.dataset.playlistSourceId === sourceId;
    if (!sameInstance) break;
    nodes.push(sibling);
    sibling = sibling.nextElementSibling;
  }
  return nodes;
}
function playlistEntryBlockNodes(entry) {
  return entry?.matches?.('[data-playlist-folder-item]') ? playlistFolderBlockNodes(entry) : (entry ? [entry] : []);
}
function movePlaylistFolderBlock(folder, target, before = false, list = folder?.parentElement) {
  if (!folder || !list) return false;
  const block = playlistFolderBlockNodes(folder);
  const targetBlock = playlistEntryBlockNodes(target);
  if (!block.length || targetBlock.some((node) => block.includes(node))) return false;
  const reference = targetBlock.length ? (before ? targetBlock[0] : targetBlock[targetBlock.length - 1].nextSibling) : list.querySelector('[data-playlist-module-resource], .playlist-items-empty');
  block.forEach((node) => list.insertBefore(node, reference || null));
  return true;
}
function playlistFolderEntrySelector() {
  return '[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]';
}
const playlistLoopOrderSnapshots = new WeakMap();
function playlistPreviewBlocks(editor) {
  const list = editor?.querySelector('[data-playlist-items]');
  if (!list) return [];
  const blocks = [];
  [...list.children].forEach((node) => {
    if (node.matches('[data-playlist-folder-item]')) blocks.push(playlistFolderBlockNodes(node).filter((item) => item.parentElement === list));
    else if (node.matches('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-module-resource]')) blocks.push([node]);
  });
  return blocks.filter((block) => block.length);
}
function applyPlaylistPreviewBlocks(list, blocks) {
  const empty = list?.querySelector('.playlist-items-empty');
  blocks.flat().forEach((node) => list.insertBefore(node, empty || null));
}
function shufflePlaylistPreview(editor) {
  const list = editor?.querySelector('[data-playlist-items]');
  const blocks = playlistPreviewBlocks(editor);
  if (!list || blocks.length < 2) return;
  playlistLoopOrderSnapshots.set(editor, blocks.map((block) => block.slice()));
  const shuffled = blocks.slice();
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
  }
  const unchanged = shuffled.every((block, index) => block[0] === blocks[index][0]);
  if (unchanged) [shuffled[0], shuffled[shuffled.length - 1]] = [shuffled[shuffled.length - 1], shuffled[0]];
  applyPlaylistPreviewBlocks(list, shuffled);
}
function restorePlaylistPreview(editor) {
  const list = editor?.querySelector('[data-playlist-items]');
  if (!list) return;
  const currentBlocks = playlistPreviewBlocks(editor);
  const snapshot = playlistLoopOrderSnapshots.get(editor);
  if (snapshot?.length) {
    const currentNodes = new Set(currentBlocks.flat());
    const restored = snapshot.filter((block) => block.every((node) => currentNodes.has(node)));
    const restoredNodes = new Set(restored.flat());
    applyPlaylistPreviewBlocks(list, [...restored, ...currentBlocks.filter((block) => !restoredNodes.has(block[0]))]);
  }
  playlistLoopOrderSnapshots.delete(editor);
}
document.getElementById('content').addEventListener('drop', (event) => { handleMediaDrop(event); }, true);

function openPlaylistCard(card, sourceOverride = '') {
  const edit = card?.querySelector('[data-action="playlist-edit"]');
  if (!edit) return;
  const source = Object.prototype.hasOwnProperty.call(playlistContextualSourceMeta, sourceOverride)
    ? sourceOverride
    : state.playlistSection !== 'playlists' && Object.prototype.hasOwnProperty.call(playlistContextualSourceMeta, state.playlistSection) ? state.playlistSection : 'files';
  state.programmingExpanded = true;
  state.contentsExpanded = false;
  state.view = 'playlists';
  state.playlistSection = source;
  state.playlistLibrarySource = source;
  state.playlistItemSearch = '';
  state.googleDriveSearch = '';
  state.playlistId = edit.dataset.id;
  state.playlistOrganizationId = edit.dataset.orgId || state.user.organizationId;
  state.lastPlaylistId = state.playlistId;
  state.lastPlaylistOrganizationId = state.playlistOrganizationId;
  return renderView();
}
function syncPlaylistCardNavigation(scope = document) {
  scope.querySelectorAll?.('[data-playlist-card]').forEach((card) => {
    if (card.dataset.cardNavigationBound) return;
    card.dataset.cardNavigationBound = '1';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    const name = card.querySelector('.playlist-card-info h3')?.textContent?.trim() || 'playlist';
    card.setAttribute('aria-label', `Abrir playlist ${name}`);
  });
}

const playlistContextualSourceMeta = {
  grouping: {
    title: 'Agrupamento',
    description: 'Pastas de imagens e vídeos disponíveis para esta empresa',
    emptyTitle: 'Nenhum agrupamento criado',
    emptyCopy: 'Crie uma pasta e adicione nela as mídias que deseja usar nas playlists.'
  },
  rss: {
    title: 'RSS',
    description: 'Fontes RSS cadastradas para esta empresa',
    emptyTitle: 'Nenhuma fonte RSS cadastrada',
    emptyCopy: 'Cadastre uma fonte RSS para usá-la nas notícias desta empresa.'
  },
  news: {
    title: 'Notícias',
    description: 'Notícias criadas para esta organização',
    emptyTitle: 'Nenhuma notícia criada',
    emptyCopy: 'As notícias cadastradas aparecerão aqui para você adicionar à playlist.'
  },
  weather: {
    title: 'Previsão do tempo',
    description: 'Previsões configuradas para esta organização',
    emptyTitle: 'Nenhuma previsão configurada',
    emptyCopy: 'As configurações de previsão do tempo aparecerão aqui para você adicionar à playlist.'
  },
  youtube: {
    title: 'YouTube',
    description: 'Conteúdos do YouTube para esta organização',
    emptyTitle: 'Nenhum conteúdo do YouTube configurado',
    emptyCopy: 'Os conteúdos do YouTube aparecerão aqui para você adicionar à playlist.'
  },
  instagram: {
    title: 'Instagram',
    description: 'Fotos, Reels e Stories para esta organização',
    emptyTitle: 'Nenhum conteúdo do Instagram configurado',
    emptyCopy: 'As fontes de Fotos, Reels e Stories aparecerão aqui para você adicionar à playlist.'
  },
  drive: {
    title: 'Google Drive',
    description: 'Arquivos do Google Drive para esta organização',
    emptyTitle: 'Nenhum arquivo do Google Drive configurado',
    emptyCopy: 'Os arquivos do Google Drive aparecerão aqui para você adicionar à playlist.'
  },
  music: {
    title: 'Música',
    description: 'Conteúdos musicais para esta organização',
    emptyTitle: 'Nenhuma música configurada',
    emptyCopy: 'As músicas cadastradas aparecerão aqui para você adicionar à playlist.'
  },
  tiktok: {
    title: 'TikTok',
    description: 'Conteúdos do TikTok para esta organização',
    emptyTitle: 'Nenhum conteúdo do TikTok configurado',
    emptyCopy: 'Os conteúdos do TikTok aparecerão aqui para você adicionar à playlist.'
  },
  flights: {
    title: 'Voos',
    description: 'Informações de voos para esta organização',
    emptyTitle: 'Nenhuma configuração de voos',
    emptyCopy: 'As informações de voos aparecerão aqui para você adicionar à playlist.'
  },
  championships: {
    title: 'Campeonatos',
    description: 'Campeonatos para esta organização',
    emptyTitle: 'Nenhum campeonato configurado',
    emptyCopy: 'Os campeonatos cadastrados aparecerão aqui para você adicionar à playlist.'
  },
  clock: {
    title: 'Hora certa',
    description: 'Configuração de hora certa para esta organização',
    emptyTitle: 'Nenhuma hora certa configurada',
    emptyCopy: 'A configuração de hora certa aparecerá aqui para você adicionar à playlist.'
  }
};

function playlistGroupingLibraryMarkup(groupings = []) {
  const cards = groupings.map((group) => {
    const items = group.items || [];
    const count = Number(group.asset_count || items.length);
    const defaultSeconds = Number(group.default_duration_seconds || 0);
    const estimatedSeconds = items.reduce((total, item) => total + (defaultSeconds || (Number(item.duration_seconds) > 0 ? Number(item.duration_seconds) : Number(item.natural_duration) > 0 ? Number(item.natural_duration) : item.media_type === 'IMAGE' ? 10 : 0)), 0);
    const durationText = estimatedSeconds ? ` · ${Math.floor(estimatedSeconds / 60)}m ${Math.round(estimatedSeconds % 60)}s` : '';
    return `<article class="playlist-grouping-card" draggable="true" data-playlist-grouping-card data-grouping-id="${escapeHtml(group.id)}" data-grouping-name="${escapeHtml(group.name)}"><span class="playlist-grouping-card-icon">${icon('folderTree')}</span><span class="playlist-grouping-card-copy"><strong title="${escapeHtml(group.name)}">${escapeHtml(group.name)}</strong><small>${count} mídia${count === 1 ? '' : 's'}${durationText}</small></span><span class="playlist-grouping-card-actions"><button class="btn btn-secondary icon-btn" type="button" data-action="playlist-grouping-add" data-grouping-id="${escapeHtml(group.id)}" title="Adicionar à playlist" aria-label="Adicionar agrupamento à playlist">${icon('plus')}</button><button class="btn btn-ghost icon-btn" type="button" data-action="playlist-grouping-edit" data-grouping-id="${escapeHtml(group.id)}" title="Editar agrupamento" aria-label="Editar agrupamento">${icon('edit')}</button><button class="btn btn-ghost icon-btn" type="button" data-action="playlist-grouping-copy" data-grouping-id="${escapeHtml(group.id)}" title="Copiar agrupamento" aria-label="Copiar agrupamento">${icon('copy')}</button><button class="btn btn-ghost icon-btn" type="button" data-action="playlist-grouping-delete" data-grouping-id="${escapeHtml(group.id)}" title="Excluir agrupamento" aria-label="Excluir agrupamento">${icon('trash')}</button></span></article>`;
  }).join('');
  return `<section class="playlist-context-source playlist-grouping-library" data-playlist-context-source="grouping"><div class="playlist-source-heading"><div><h3>Agrupamentos</h3><small>Crie pastas de mídia e arraste-as para um bloco da playlist.</small></div><button type="button" class="btn btn-secondary" data-action="playlist-grouping-new">${icon('plus')}<span>Novo agrupamento</span></button></div><div class="playlist-grouping-list">${cards || '<div class="playlist-source-empty"><div class="playlist-source-empty-icon">' + icon('folderTree') + '</div><strong>Nenhum agrupamento criado</strong><span>Crie uma pasta e adicione imagens ou vídeos para começar.</span></div>'}</div><small class="playlist-grouping-drop-hint">Arraste um agrupamento para os itens da playlist ou use o botão +.</small></section>`;
}

function openPlaylistGroupingEditor(groupingId = '') {
  const editor = document.querySelector('[data-playlist-editor]');
  if (!editor) return;
  const group = (state.playlistGroupings || []).find((item) => item.id === groupingId);
  const selected = new Set((group?.items || []).map((item) => item.media_asset_id));
  const assets = (state.playlistGroupingAssets || []).filter((asset) => ['IMAGE', 'VIDEO'].includes(asset.media_type));
  const assetOptions = assets.length ? assets.map((asset) => `<label class="playlist-grouping-asset-option"><input type="checkbox" name="assetId" value="${escapeHtml(asset.id)}" ${selected.has(asset.id) ? 'checked' : ''}><span class="playlist-grouping-asset-icon">${icon(asset.media_type === 'VIDEO' ? 'video' : 'image')}</span><span><strong>${escapeHtml(asset.original_filename || 'Mídia')}</strong><small>${escapeHtml([asset.media_type, mediaFileFormat(asset), mediaFileSize(asset)].filter(Boolean).join(' · '))}</small></span></label>`).join('') : '<div class="empty">A biblioteca ainda não tem imagens ou vídeos.</div>';
  const body = `<div class="field"><label for="playlist-grouping-name">Nome do agrupamento</label><input id="playlist-grouping-name" name="name" maxlength="140" value="${escapeHtml(group?.name || '')}" placeholder="Ex.: Campanha de verão" required></div><div class="field"><label for="playlist-grouping-duration">Duração padrão por mídia (segundos)</label><input id="playlist-grouping-duration" name="defaultDurationSeconds" type="number" min="0" max="86400" step="1" value="${Number(group?.default_duration_seconds || 0)}"><small class="muted-copy">Use 0 para manter a duração de cada item.</small></div><div class="field"><label>Enviar imagens ou vídeos para a biblioteca</label><input name="uploadFiles" type="file" accept="image/*,video/*" multiple><small class="muted-copy">Os arquivos enviados também serão incluídos neste agrupamento.</small></div><div class="playlist-grouping-assets-heading"><strong>Mídias do agrupamento</strong><small>Marque os arquivos que devem ficar nesta pasta.</small></div><div class="playlist-grouping-asset-list">${assetOptions}</div>`;
  openModal(group ? 'Editar agrupamento' : 'Novo agrupamento', body, group ? 'Salvar alterações' : 'Criar agrupamento', async (form) => {
    const ids = [...form.getAll('assetId')].map(String);
    const uploads = form.getAll('uploadFiles').filter((file) => file instanceof File && file.size > 0);
    const uploaded = uploads.length ? await uploadPlaylistFiles(uploads, editor.dataset.orgId, '', { refresh: false }) : [];
    const itemIds = [...new Set([...ids, ...uploaded.filter((asset) => ['IMAGE', 'VIDEO'].includes(asset.media_type)).map((asset) => asset.id)])];
    const base = playlistBase(editor.dataset.orgId);
    const path = group ? `${base}/playlist-groupings/${encodeURIComponent(group.id)}` : `${base}/playlist-groupings`;
    await request(path, { method: group ? 'PATCH' : 'POST', body: JSON.stringify({ name: form.get('name'), defaultDurationSeconds: form.get('defaultDurationSeconds'), items: itemIds }) });
    const response = await request(`${base}/playlist-groupings`);
    state.playlistGroupings = response.groupings || [];
    toast(group ? 'Agrupamento atualizado.' : 'Agrupamento criado.');
  }, 'btn-primary', 'playlist-grouping-edit-modal');
}

async function addPlaylistGroupingToPlaylist(groupingId, editor = document.querySelector('[data-playlist-editor]'), targetEntry = null, before = false) {
  if (!editor) return;
  const base = playlistBase(editor.dataset.orgId);
  const targetList = targetEntry?.closest('[data-playlist-items]');
  const zoneId = targetList?.dataset.zoneId || targetList?.closest('[data-playlist-region]')?.dataset.zoneId || (currentPlaylistSequenceSelection.playlistId === editor.dataset.playlistId ? currentPlaylistSequenceSelection.zoneId : '') || 'main';
  const result = await request(`${base}/playlists/${encodeURIComponent(editor.dataset.playlistId)}/groupings`, { method: 'POST', body: JSON.stringify({ groupingId, zoneId }) });
  if (targetEntry) {
    await refreshPlaylistEditor();
    const list = document.querySelector('[data-playlist-items]');
    const folder = list?.querySelector(`[data-playlist-folder-item][data-instance-id="${CSS.escape(result.instanceId)}"]`);
    const selector = targetEntry.matches('[data-playlist-folder-item]') ? `[data-playlist-folder-item][data-instance-id="${CSS.escape(targetEntry.dataset.instanceId || '')}"]` : `[data-playlist-item][data-media-id="${CSS.escape(targetEntry.dataset.mediaId || '')}"]`;
    const target = list?.querySelector(selector);
    if (folder && target && folder !== target) list.insertBefore(folder, before ? target : target.nextSibling);
    renumberPlaylistItems();
    await savePlaylistEditor();
  } else await refreshPlaylistEditor();
  toast('Agrupamento adicionado à playlist.');
}

function playlistContextualSourceMarkup(source) {
  const meta = playlistContextualSourceMeta[source];
  if (!meta) return '';
  if (source === 'grouping') return playlistGroupingLibraryMarkup(state.playlistGroupings || []);
  if (source === 'rss') return `<div class="playlist-context-source playlist-rss-context-source" data-playlist-context-source="rss"><div class="playlist-source-heading"><div><h3>RSS</h3><small>Gerencie as fontes desta empresa; fontes existentes ficam listadas aqui.</small></div><button class="btn btn-secondary" type="button" data-action="external-source-new">${icon('rss')}<span>Adicionar fonte RSS</span></button></div><div data-external-content-view data-playlist-rss-sources class="playlist-rss-source-list"><div class="empty">Carregando fontes RSS…</div></div></div>`;
  const sourceIcons = { frame: 'layout', grouping: 'folderTree', rss: 'rss', news: 'news', weather: 'weather', youtube: 'youtube', instagram: 'instagram', drive: 'drive', music: 'music', tiktok: 'tiktok', flights: 'flights', championships: 'trophy', clock: 'clock' };
  return `<div class="playlist-context-source" data-playlist-context-source="${escapeHtml(source)}"><div class="playlist-source-heading"><div><h3>${escapeHtml(meta.title)}</h3><small>${escapeHtml(meta.description)}</small></div><span class="playlist-source-status">Biblioteca</span></div><div class="playlist-source-empty"><div class="playlist-source-empty-icon">${icon(sourceIcons[source] || 'folder')}</div><strong>${escapeHtml(meta.emptyTitle)}</strong><span>${escapeHtml(meta.emptyCopy)}</span></div></div>`;
}

const basePlaylistEditorMarkupWithSources = playlistEditorMarkup;
playlistEditorMarkup = function playlistEditorMarkupWithSources(playlist, assets, orgId) {
  const markup = basePlaylistEditorMarkupWithSources(playlist, assets, orgId);
  const contextualSources = Object.keys(playlistContextualSourceMeta);
  const source = contextualSources.includes(state.playlistLibrarySource) ? state.playlistLibrarySource : 'files';
  const root = document.createElement('div');
  root.innerHTML = markup;
  const editor = root.querySelector('[data-playlist-editor]');
  const column = editor?.querySelector('.playlist-library-column');
  if (!editor || !column) return markup;
  editor.dataset.playlistLibrarySource = source;
  if (source === 'files') {
    const heading = column.querySelector('.playlist-section-heading');
    const title = heading?.querySelector('h3');
    const details = heading?.querySelector('small');
    if (title) title.textContent = 'Imagens e vídeos';
    if (details) {
      details.dataset.playlistLibraryCount = '';
      details.textContent = `${assets.length} ${assets.length === 1 ? 'mídia disponível' : 'mídias disponíveis'} nesta empresa`;
    }
  }
  if (source !== 'files') column.innerHTML = playlistContextualSourceMarkup(source);
  return root.innerHTML;
};

const playlistEditorMarkupBeforeRegionGroups = playlistEditorMarkup;
playlistEditorMarkup = function playlistEditorMarkupWithRegionGroups(playlist, assets, orgId) {
  const markup = playlistEditorMarkupBeforeRegionGroups(playlist, assets, orgId);
  const root = document.createElement('div');
  root.innerHTML = markup;
  const editor = root.querySelector('[data-playlist-editor]');
  const list = editor?.querySelector('[data-playlist-items]');
  if (!editor || !list) return markup;

  const source = editor.dataset.playlistLibrarySource || 'files';
  // Preserve o painel até syncPlaylistClearControl transferir o botão de
  // diagramação para a barra de ações; o painel visual é removido depois.

  const configuredZones = Array.isArray(currentPlaylistFrameZones) ? currentPlaylistFrameZones : [];
  const isFooterZone = (zoneOrId) => String(typeof zoneOrId === 'object' ? zoneOrId?.id : zoneOrId || '').toLowerCase() === 'footer';
  const playableZones = configuredZones.filter((zone) => !isFooterZone(zone));
  const zones = playableZones.length ? playableZones : [{ id: 'main', label: 'Tela principal' }];
  const firstZone = zones[0];
  const singleFullscreenZone = zones.length === 1 && Number(firstZone.x || 0) === 0 && Number(firstZone.y || 0) === 0 && Number(firstZone.width || 100) >= 99.9 && Number(firstZone.height || 100) >= 99.9;
  const sequenceMode = zones.every((zone) => /^sequence-\d+$/.test(String(zone.id || ''))) || singleFullscreenZone;
  const rememberedSequenceZone = currentPlaylistSequenceSelection.playlistId === editor.dataset.playlistId
    && zones.some((zone) => zone.id === currentPlaylistSequenceSelection.zoneId)
    ? currentPlaylistSequenceSelection.zoneId
    : zones[0].id;
  currentPlaylistSequenceSelection = { playlistId: editor.dataset.playlistId, zoneId: rememberedSequenceZone };
  editor.dataset.playlistSequenceMode = sequenceMode ? 'true' : 'false';
  editor.dataset.frameResourceId = editor.querySelector('[data-action="techplay-module-edit"][data-module-key="frame"]')?.dataset.resourceId || '';
  const defaultZone = zones[0];
  const groups = new Map(zones.map((zone) => [zone.id, []]));
  let legacyFooterItems = 0;
  const originalNodes = [...list.children];
  const consumed = new Set();

  originalNodes.forEach((node) => {
    if (consumed.has(node) || node.matches('.playlist-items-empty, .playlist-region-empty')) return;
    if (node.matches('[data-playlist-hidden-drive-item]')) {
      const zoneId = defaultZone.id;
      node.dataset.zoneId = zoneId;
      groups.get(zoneId)?.push(node);
      return;
    }
    if (!node.matches('[data-playlist-item], [data-playlist-folder-item], [data-playlist-module-resource]')) return;
    const block = node.matches('[data-playlist-folder-item]') ? playlistFolderBlockNodes(node) : [node];
    block.forEach((entry) => consumed.add(entry));
    if (node.matches('[data-playlist-item]') && isFooterZone(node.dataset.zoneId)) {
      legacyFooterItems += 1;
      block.forEach((entry) => entry.remove());
      return;
    }
    const requestedZoneId = node.matches('[data-playlist-item]') ? node.dataset.zoneId : defaultZone.id;
    const zone = zones.find((candidate) => candidate.id === requestedZoneId) || defaultZone;
    block.forEach((entry) => {
      if (entry.matches('[data-playlist-item]')) {
        entry.dataset.zoneId = zone.id;
        entry.querySelector('.playlist-item-region, .playlist-item-region-label')?.remove();
      } else if (entry.matches('[data-playlist-hidden-drive-item]')) entry.dataset.zoneId = zone.id;
      groups.get(zone.id)?.push(entry);
    });
  });

  const regionGroups = document.createElement('div');
  regionGroups.className = `playlist-region-groups${sequenceMode ? ' playlist-sequence-groups' : ''}`;
  regionGroups.dataset.playlistRegions = '';
  regionGroups.dataset.selectedZone = rememberedSequenceZone;
  regionGroups.setAttribute('aria-label', 'Conteúdo separado por região da diagramação');
  const regionNav = document.createElement('aside');
  regionNav.className = 'playlist-region-nav';
  regionNav.setAttribute('aria-label', sequenceMode ? 'Blocos em tela cheia' : 'Regiões da playlist');
  const regionToggle = document.createElement('button');
  regionToggle.type = 'button';
  regionToggle.className = 'playlist-region-toggle';
  regionToggle.dataset.action = 'playlist-region-toggle';
  regionToggle.setAttribute('aria-expanded', 'true');
  regionToggle.setAttribute('aria-label', 'Recolher regiões');
  regionToggle.title = 'Recolher regiões';
  regionToggle.innerHTML = '<span>Regiões</span><span aria-hidden="true">‹</span>';
  if (!sequenceMode) regionNav.append(regionToggle);
  const regionWorkspace = document.createElement('div');
  regionWorkspace.className = 'playlist-region-workspace';
  zones.forEach((zone, zoneIndex) => {
    const zoneEntries = groups.get(zone.id) || [];
    const entryCount = zoneEntries.filter((entry) => entry.matches('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]')).length;
    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'playlist-region-select';
    select.dataset.action = 'playlist-region-select';
    select.dataset.zoneId = zone.id;
      select.setAttribute('aria-pressed', String(sequenceMode ? zone.id === rememberedSequenceZone : zoneIndex === 0));
    if (sequenceMode) {
      select.classList.add('playlist-sequence-select');
      select.setAttribute('aria-label', `Abrir bloco ${zoneIndex + 1}`);
      select.title = `Bloco ${zoneIndex + 1}`;
      select.innerHTML = `<span class="playlist-sequence-number">${zoneIndex + 1}</span>`;
      const entry = document.createElement('div');
      entry.className = 'playlist-sequence-entry';
      entry.append(select);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn-danger icon-btn playlist-sequence-delete';
      remove.dataset.action = 'playlist-sequence-delete';
      remove.dataset.zoneId = zone.id;
      remove.title = `Excluir bloco ${zoneIndex + 1}`;
      remove.setAttribute('aria-label', `Excluir bloco ${zoneIndex + 1}`);
      remove.disabled = zones.length <= 1;
      remove.innerHTML = icon('trash');
      entry.append(remove);
      regionNav.append(entry);
    } else {
      select.setAttribute('aria-pressed', String(zoneIndex === 0));
      select.innerHTML = `<span class="playlist-region-select-title">${escapeHtml(zone.label)}</span><span class="playlist-region-select-count" data-playlist-region-nav-count>${entryCount} ${entryCount === 1 ? 'item' : 'itens'}</span><span class="playlist-region-select-hint">Sequência independente</span>`;
      regionNav.append(select);
    }
    const panel = document.createElement('section');
    panel.className = 'playlist-region-panel';
    panel.dataset.playlistRegion = '';
    panel.dataset.zoneId = zone.id;
    panel.hidden = sequenceMode ? zone.id !== rememberedSequenceZone : zoneIndex !== 0;
    const panelHeader = document.createElement('div');
    panelHeader.className = 'playlist-region-panel-heading';
    panelHeader.innerHTML = `<div><h4>${sequenceMode ? `Bloco ${zoneIndex + 1}` : escapeHtml(zone.label)}</h4><p>${sequenceMode ? 'Sequência em tela cheia' : 'Ordem de reprodução desta região'}</p></div>`;
    const itemSearchField = zoneIndex === 0 ? editor.querySelector('.playlist-item-search-field') : null;
    if (itemSearchField) {
      itemSearchField.querySelector('span')?.classList.add('playlist-item-search-label-sr');
      panelHeader.append(itemSearchField);
    }
    const content = document.createElement('div');
    content.className = 'playlist-region-content';
    const zoneList = document.createElement('div');
    zoneList.className = 'playlist-items playlist-dropzone playlist-region-list';
    zoneList.dataset.playlistItems = '';
    zoneList.dataset.playlistDropzone = '';
    zoneList.dataset.zoneId = zone.id;
    zoneList.setAttribute('aria-label', `Mídias da região ${zone.label}`);
    zoneEntries.forEach((entry) => zoneList.append(entry));
    if (!zoneEntries.some((entry) => entry.matches('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]'))) {
      const empty = document.createElement('div');
      empty.className = 'playlist-region-empty';
      empty.textContent = source === 'files' ? 'Arraste mídias da Biblioteca para esta região.' : 'Nenhuma mídia nesta região.';
      zoneList.append(empty);
    }
    const searchEmpty = document.createElement('div');
    searchEmpty.className = 'playlist-region-empty playlist-region-search-empty';
    searchEmpty.dataset.playlistRegionSearchEmpty = '';
    searchEmpty.hidden = true;
    searchEmpty.textContent = 'Nenhuma mídia corresponde à pesquisa nesta região.';
    zoneList.append(searchEmpty);
    content.append(zoneList);
    panel.append(panelHeader, content);
    regionWorkspace.append(panel);
  });
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'btn btn-secondary icon-btn playlist-sequence-add';
  add.dataset.action = 'playlist-sequence-add';
  add.title = 'Adicionar bloco em tela cheia';
  add.setAttribute('aria-label', 'Adicionar bloco em tela cheia');
  add.disabled = zones.length >= 12;
  add.innerHTML = icon('plus');
  regionNav.append(add);

  const itemCount = [...regionWorkspace.querySelectorAll('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]')].length;
  const count = editor.querySelector('[data-playlist-item-count]');
  if (count) count.textContent = `${itemCount} ${itemCount === 1 ? 'item' : 'itens'}`;
  if (legacyFooterItems) {
    const notice = document.createElement('div');
    notice.className = 'playlist-legacy-footer-notice';
    notice.setAttribute('role', 'status');
    notice.textContent = `${legacyFooterItems} mídia${legacyFooterItems === 1 ? '' : 's'} antiga${legacyFooterItems === 1 ? '' : 's'} do rodapé foi${legacyFooterItems === 1 ? '' : 'ram'} retirada${legacyFooterItems === 1 ? '' : 's'} da sequência. Os arquivos continuam na Biblioteca; salve a playlist para confirmar a remoção.`;
    regionGroups.append(notice);
  }
  regionGroups.append(regionNav, regionWorkspace);
  list.replaceWith(regionGroups);
  return root.innerHTML;
};

const playlistRegionShuffleSnapshots = new WeakMap();
renumberPlaylistItems = function renumberPlaylistItemsByRegion() {
  const editor = document.querySelector('[data-playlist-editor]');
  if (!editor) return;
  let total = 0;
  editor.querySelectorAll('[data-playlist-region]:not(.playlist-region-footer)').forEach((region) => {
    const list = region.querySelector('[data-playlist-items]');
    const entries = playlistVisibleEntryNodes(list);
    entries.forEach((row, index) => {
      const order = row.querySelector('.playlist-order');
      if (order) order.textContent = String(index + 1);
      row.querySelector('[data-direction="up"]')?.toggleAttribute('disabled', index === 0);
      row.querySelector('[data-direction="down"]')?.toggleAttribute('disabled', index === entries.length - 1);
    });
    const count = region.querySelector('[data-playlist-region-count]');
    if (count) count.textContent = String(entries.length);
    const navCount = [...editor.querySelectorAll('[data-action="playlist-region-select"]')].find((button) => button.dataset.zoneId === region.dataset.zoneId)?.querySelector('[data-playlist-region-nav-count]');
    if (navCount) navCount.textContent = `${entries.length} ${entries.length === 1 ? 'item' : 'itens'}`;
    total += entries.length;
  });
  const count = editor.querySelector('[data-playlist-item-count]');
  if (count) count.textContent = `${total} ${total === 1 ? 'item' : 'itens'}`;
};
applyPlaylistItemSearch = function applyPlaylistItemSearchAcrossRegions(scope = document) {
  const root = scope.querySelector?.('[data-playlist-editor]') || scope;
  const input = root.querySelector?.('[data-playlist-item-search]');
  if (!input) return;
  const query = normalizeSearch(input.value);
  const rows = [...root.querySelectorAll('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]')];
  let visible = 0;
  rows.forEach((row) => {
    const matches = !query || normalizeSearch(row.dataset.playlistSearch || row.textContent || '').includes(query);
    row.hidden = !matches;
    if (matches) visible += 1;
  });
  root.querySelectorAll('[data-playlist-region]:not(.playlist-region-footer)').forEach((region) => {
    const matches = [...region.querySelectorAll('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]')].filter((row) => !row.hidden).length;
    region.classList.toggle('playlist-region-no-match', Boolean(query) && matches === 0);
    region.querySelector('[data-playlist-region-search-empty]')?.toggleAttribute('hidden', !query || matches > 0);
    const count = region.querySelector('[data-playlist-region-count]');
    if (count) count.textContent = String(query ? matches : region.querySelectorAll(':scope > .playlist-region-content [data-playlist-item]:not([data-playlist-hidden-drive-item]), :scope > .playlist-region-content [data-playlist-folder-item], :scope > .playlist-region-content [data-playlist-module-resource]').length);
    const navButton = [...root.querySelectorAll('[data-action="playlist-region-select"]')].find((button) => button.dataset.zoneId === region.dataset.zoneId);
    const navCount = navButton?.querySelector('[data-playlist-region-nav-count]');
    if (navCount) navCount.textContent = `${matches} ${matches === 1 ? 'item' : 'itens'}`;
  });
  const count = root.querySelector('[data-playlist-item-count]');
  if (count) count.textContent = query ? `${visible} de ${rows.length} itens` : `${rows.length} ${rows.length === 1 ? 'item' : 'itens'}`;
  root.querySelector('[data-playlist-item-search-empty]')?.classList.toggle('hidden', !query || visible !== 0 || rows.length === 0);
};
const syncPlaylistItemSearchBeforeRegions = syncPlaylistItemSearch;
syncPlaylistItemSearch = function syncPlaylistItemSearchWithRegionCounts(scope = document) {
  syncPlaylistItemSearchBeforeRegions(scope);
  const editor = scope.querySelector?.('[data-playlist-editor]') || document.querySelector('[data-playlist-editor]');
  if (!editor) return;
  renumberPlaylistItems();
};
shufflePlaylistPreview = function shufflePlaylistPreviewByRegion(editor) {
  if (!editor) return;
  const snapshots = new Map();
  editor.querySelectorAll('[data-playlist-items]').forEach((list) => {
    const entries = playlistVisibleEntryNodes(list);
    const blocks = entries.map((node) => playlistEntryBlockNodes(node).filter((entry) => entry.parentElement === list)).filter((block) => block.length);
    if (blocks.length < 2) return;
    snapshots.set(list.dataset.zoneId || 'main', blocks.map((block) => block.slice()));
    const shuffled = blocks.slice();
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
    }
    if (shuffled.every((block, index) => block[0] === blocks[index][0])) [shuffled[0], shuffled[shuffled.length - 1]] = [shuffled[shuffled.length - 1], shuffled[0]];
    shuffled.flat().forEach((node) => list.appendChild(node));
  });
  if (snapshots.size) playlistRegionShuffleSnapshots.set(editor, snapshots);
  renumberPlaylistItems();
};
restorePlaylistPreview = function restorePlaylistPreviewByRegion(editor) {
  if (!editor) return;
  const snapshots = playlistRegionShuffleSnapshots.get(editor);
  if (snapshots) {
    editor.querySelectorAll('[data-playlist-items]').forEach((list) => {
      const blocks = snapshots.get(list.dataset.zoneId || 'main');
      if (blocks) blocks.flat().forEach((node) => list.appendChild(node));
    });
  }
  playlistRegionShuffleSnapshots.delete(editor);
  renumberPlaylistItems();
};

document.getElementById('content')?.addEventListener('click', (event) => {
  const sequenceAdd = event.target.closest('[data-action="playlist-sequence-add"]');
  const sequenceDelete = event.target.closest('[data-action="playlist-sequence-delete"]');
  const sequenceSelect = event.target.closest('[data-action="playlist-region-select"]');
  if (sequenceAdd) {
    event.preventDefault();
    event.stopImmediatePropagation();
    void addPlaylistSequenceBlock(sequenceAdd.closest('[data-playlist-editor]'));
    return;
  }
  if (sequenceDelete) {
    event.preventDefault();
    event.stopImmediatePropagation();
    void removePlaylistSequenceBlock(sequenceDelete.closest('[data-playlist-editor]'), sequenceDelete.dataset.zoneId);
    return;
  }
  if (sequenceSelect?.closest('.playlist-sequence-groups')) {
    event.preventDefault();
    event.stopImmediatePropagation();
    const layout = sequenceSelect.closest('[data-playlist-regions]');
    const selectedZone = sequenceSelect.dataset.zoneId;
    currentPlaylistSequenceSelection = { playlistId: sequenceSelect.closest('[data-playlist-editor]')?.dataset.playlistId || '', zoneId: selectedZone };
    layout.dataset.selectedZone = selectedZone;
    layout.querySelectorAll('[data-action="playlist-region-select"]').forEach((button) => button.setAttribute('aria-pressed', String(button === sequenceSelect)));
    layout.querySelectorAll('[data-playlist-region]').forEach((panel) => { panel.hidden = panel.dataset.zoneId !== selectedZone; });
    return;
  }
  const regionToggle = event.target.closest('[data-action="playlist-region-toggle"]');
  if (regionToggle) {
    const layout = regionToggle.closest('[data-playlist-regions]');
    const collapsed = layout.classList.toggle('regions-collapsed');
    regionToggle.setAttribute('aria-expanded', String(!collapsed));
    regionToggle.setAttribute('aria-label', collapsed ? 'Expandir regiões' : 'Recolher regiões');
    regionToggle.title = collapsed ? 'Expandir regiões' : 'Recolher regiões';
    return;
  }
  const selectRegion = event.target.closest('[data-action="playlist-region-select"]');
  const addMedia = event.target.closest('[data-action="playlist-region-add-media"]');
  if (selectRegion) {
    event.preventDefault();
    event.stopImmediatePropagation();
    const layout = selectRegion.closest('[data-playlist-regions]');
    const selectedZone = selectRegion.dataset.zoneId;
    layout.dataset.selectedZone = selectedZone;
    layout.querySelectorAll('[data-action="playlist-region-select"]').forEach((button) => button.setAttribute('aria-pressed', String(button === selectRegion)));
    layout.querySelectorAll('[data-playlist-region]').forEach((panel) => { panel.hidden = panel.dataset.zoneId !== selectedZone; });
    return;
  }
  if (!addMedia) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const editor = addMedia.closest('[data-playlist-editor]');
  const region = addMedia.closest('[data-playlist-region]');
  const list = region?.querySelector('[data-playlist-items]');
  const assets = [...(editor?.querySelectorAll('[data-playlist-library-asset]') || [])];
  if (!editor || !list || !assets.length) return toast('Não há mídias disponíveis na Biblioteca.', true);
  const body = `<p class="muted-copy">Escolha os arquivos que serão reproduzidos na região <strong>${escapeHtml(region.querySelector('.playlist-region-title')?.textContent || 'selecionada')}</strong>.</p><div class="playlist-region-picker">${assets.map((asset) => `<label><input type="checkbox" name="assetIds" value="${escapeHtml(asset.dataset.assetId)}"><span><strong>${escapeHtml(asset.dataset.assetName || 'Mídia')}</strong><small>${escapeHtml(asset.dataset.assetType || 'Arquivo')}</small></span></label>`).join('')}</div>`;
  openModal('Adicionar mídia à região', body, 'Adicionar selecionadas', async (form) => {
    const selectedIds = new Set(form.getAll('assetIds').map(String));
    const selected = assets.filter((asset) => selectedIds.has(asset.dataset.assetId)).map((asset) => ({ id: asset.dataset.assetId, media_asset_id: asset.dataset.assetId, media_type: asset.dataset.assetType, original_filename: asset.dataset.assetName, url: asset.dataset.assetUrl, mime_type: asset.dataset.assetMime, size_bytes: Number(asset.dataset.assetSize || 0), width: Number(asset.dataset.assetWidth || 0), height: Number(asset.dataset.assetHeight || 0) }));
    if (!selected.length) throw new Error('Selecione ao menos um arquivo.');
    insertPlaylistAssetsAt(selected, null, false, list);
    await savePlaylistEditor({ refresh: false });
    toast(`${selected.length} mídia${selected.length === 1 ? '' : 's'} adicionada${selected.length === 1 ? '' : 's'} à região.`);
  }, 'btn-primary', 'playlist-region-picker-modal');
}, true);

function playlistSequenceZones(count) {
  return Array.from({ length: count }, (_, index) => ({ id: `sequence-${index + 1}`, label: `Bloco ${index + 1}`, x: 0, y: 0, width: 100, height: 100 }));
}
async function savePlaylistSequenceConfig(editor, zones, resourceId = '') {
  const framePath = techPlayModulePath('frame');
  const orientation = currentPlaylistFrameResource?.config?.orientation === 'portrait' ? 'portrait' : 'landscape';
  const config = { layoutKey: 'custom', layoutLabel: 'Sequências em tela cheia', orientation, baseLayoutKey: 'fullscreen', sequenceMode: true, zones, footer: { ...(currentPlaylistFrameResource?.config?.footer || {}), enabled: false } };
  let saved;
  if (!resourceId) {
    saved = await request(`${framePath}/resources`, { method: 'POST', body: JSON.stringify({ name: 'Sequências da playlist', resourceType: 'layout', config }) });
    resourceId = saved.resource?.id;
    if (!resourceId) throw new Error('Não foi possível criar o recurso de sequência.');
    await request(`${framePath}/resources/${encodeURIComponent(resourceId)}/attach-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: editor.dataset.playlistId }) });
  } else {
    saved = await request(`${framePath}/resources/${encodeURIComponent(resourceId)}`, { method: 'PATCH', body: JSON.stringify({ config }) });
  }
  editor.dataset.frameResourceId = resourceId;
  currentPlaylistFrameResource = saved.resource || { resource_id: resourceId, id: resourceId, config };
  currentPlaylistFrameZones = zones;
  return resourceId;
}
async function addPlaylistSequenceBlock(editor) {
  if (!editor || !techPlayModuleCanManage()) return;
  const groups = editor.querySelector('[data-playlist-regions]');
  if (!groups) return;
  const currentZones = [...groups.querySelectorAll('[data-playlist-region]')];
  const sequenceMode = editor.dataset.playlistSequenceMode === 'true';
  if (currentZones.length >= 12) return toast('A playlist pode ter até 12 blocos.', true);
  const nextCount = sequenceMode ? currentZones.length + 1 : 2;
  const zones = playlistSequenceZones(nextCount);
  try {
    const resourceId = editor.dataset.frameResourceId || '';
    await savePlaylistSequenceConfig(editor, zones, resourceId);
    if (!sequenceMode) editor.querySelectorAll('[data-playlist-item], [data-playlist-folder-item], [data-playlist-hidden-drive-item]').forEach((row) => { row.dataset.zoneId = 'sequence-1'; });
    await savePlaylistEditor({ refresh: false });
    clearPreloadedRequestCache();
    await refreshPlaylistEditor();
    document.querySelector(`[data-playlist-editor] [data-action="playlist-region-select"][data-zone-id="sequence-${nextCount}"]`)?.click();
  } catch (error) {
    toast(error.message || 'Não foi possível adicionar o bloco.', true);
  }
}
async function removePlaylistSequenceBlock(editor, zoneId) {
  if (!editor || !zoneId || !confirm('Excluir este bloco e as mídias que pertencem a ele?')) return;
  const groups = editor.querySelector('[data-playlist-regions]');
  const panels = [...groups.querySelectorAll('[data-playlist-region]')];
  if (panels.length <= 1) return toast('A playlist precisa manter pelo menos um bloco.', true);
  try {
    const removed = groups.querySelector(`[data-playlist-region][data-zone-id="${CSS.escape(zoneId)}"]`);
    removed?.querySelectorAll('[data-playlist-item], [data-playlist-folder-item], [data-playlist-hidden-drive-item]').forEach((row) => row.remove());
    removed?.remove();
    groups.querySelector(`.playlist-sequence-entry:has([data-action="playlist-region-select"][data-zone-id="${CSS.escape(zoneId)}"])`)?.remove();
    const keptPanels = [...groups.querySelectorAll('[data-playlist-region]')];
    const zones = playlistSequenceZones(keptPanels.length);
    currentPlaylistSequenceSelection = { playlistId: editor.dataset.playlistId, zoneId: zones[0].id };
    keptPanels.forEach((panel, index) => {
      const oldId = panel.dataset.zoneId;
      const nextId = zones[index].id;
      const select = groups.querySelector(`[data-action="playlist-region-select"][data-zone-id="${CSS.escape(oldId)}"]`);
      const removeButton = groups.querySelector(`[data-action="playlist-sequence-delete"][data-zone-id="${CSS.escape(oldId)}"]`);
      panel.dataset.zoneId = nextId;
      panel.querySelector('[data-playlist-items]').dataset.zoneId = nextId;
      panel.querySelectorAll('[data-playlist-item], [data-playlist-folder-item], [data-playlist-hidden-drive-item]').forEach((row) => { row.dataset.zoneId = nextId; });
      panel.querySelector('h4').textContent = `Bloco ${index + 1}`;
      if (select) {
        select.dataset.zoneId = nextId;
        select.title = `Bloco ${index + 1}`;
        select.setAttribute('aria-label', `Abrir bloco ${index + 1}`);
        select.querySelector('.playlist-sequence-number').textContent = String(index + 1);
      }
      if (removeButton) { removeButton.dataset.zoneId = nextId; removeButton.title = `Excluir bloco ${index + 1}`; removeButton.setAttribute('aria-label', `Excluir bloco ${index + 1}`); }
    });
    await savePlaylistSequenceConfig(editor, zones, editor.dataset.frameResourceId || '');
    await savePlaylistEditor({ refresh: false });
    clearPreloadedRequestCache();
    await refreshPlaylistEditor();
  } catch (error) {
    toast(error.message || 'Não foi possível excluir o bloco.', true);
  }
}

const baseSetHeaderWithPlaylistSources = setHeader;
setHeader = function setHeaderWithPlaylistEditorContext() {
  baseSetHeaderWithPlaylistSources();
  if (state.view === 'playlists' && state.playlistId) {
    document.getElementById('pageTitle').textContent = 'Playlists';
    document.getElementById('pageSubtitle').textContent = 'Conteúdo e programação dos terminais';
  }
};


const playlistCardNavigationObserver = new MutationObserver(() => syncPlaylistCardNavigation(document.getElementById('content')));
playlistCardNavigationObserver.observe(document.getElementById('content'), { childList: true, subtree: true });
syncPlaylistCardNavigation(document.getElementById('content'));
document.getElementById('content').addEventListener('click', (event) => {
  const card = event.target.closest('[data-playlist-card]');
  if (!card || event.target.closest('[data-action]')) return;
  openPlaylistCard(card);
});
document.getElementById('content').addEventListener('keydown', (event) => {
  const card = event.target.closest('[data-playlist-card]');
  if (!card || event.target.closest('[data-action]') || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  openPlaylistCard(card);
});

let playlistSelectionAnchor = null;
function playlistSelectableRows(scope = document) {
  const editor = scope?.matches?.('[data-playlist-editor]') ? scope : scope?.querySelector?.('[data-playlist-editor]') || document.querySelector('[data-playlist-editor]');
  const list = editor?.querySelector('[data-playlist-items]');
  return [...(list?.children || [])].filter((row) => row.matches('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item]') && !row.hidden);
}
function syncPlaylistClearControl(scope = document) {
  const editor = scope.querySelector?.('[data-playlist-editor]');
  const heading = editor?.querySelector('.playlist-items-heading');
  const toggle = heading?.querySelector('[data-action="playlist-toggle-mode"]') || editor?.querySelector('.playlist-items-heading-actions [data-action="playlist-toggle-mode"]');
  if (!heading || !toggle) return;
  toggle.setAttribute('aria-label', toggle.title || 'Modo de reprodução');
  let actions = editor.querySelector('.playlist-items-heading-actions');
  if (!actions) {
    actions = document.createElement('div');
    actions.className = 'actions playlist-items-heading-actions';
    toggle.replaceWith(actions);
    actions.appendChild(toggle);
  }
  const framePanel = editor.querySelector('[data-playlist-frame-panel]');
  if (framePanel) {
    framePanel.querySelectorAll('[data-action="techplay-module-new"], [data-action="techplay-module-edit"], [data-action="techplay-module-detach"]').forEach((button) => {
      const detach = button.dataset.action === 'techplay-module-detach';
      const label = detach ? 'Desvincular diagramação' : 'Configurar diagramação';
      button.title = label;
      button.setAttribute('aria-label', label);
      if (!detach) button.innerHTML = icon('monitor');
      actions.insertBefore(button, toggle);
    });
    framePanel.remove();
  }
  let clear = actions.querySelector('[data-action="playlist-clear"]');
  if (!clear) {
    clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'btn btn-danger playlist-mode-toggle';
    clear.dataset.action = 'playlist-clear';
    clear.title = 'Esvaziar playlist';
    clear.setAttribute('aria-label', 'Esvaziar playlist');
    clear.innerHTML = `${icon('trash')}<span>Esvaziar playlist</span>`;
    actions.appendChild(clear);
  }
  clear.disabled = !editor.querySelector('[data-playlist-item]');
  let removeSelected = actions.querySelector('[data-action="playlist-remove-selected"]');
  if (!removeSelected) {
    removeSelected = document.createElement('button');
    removeSelected.type = 'button';
    removeSelected.className = 'btn btn-danger playlist-remove-selected';
    removeSelected.dataset.action = 'playlist-remove-selected';
    removeSelected.title = 'Excluir itens selecionados da playlist';
    removeSelected.setAttribute('aria-label', 'Excluir itens selecionados da playlist');
    removeSelected.innerHTML = `${icon('trashSelected')}<span>Excluir selecionados</span>`;
    actions.appendChild(removeSelected);
  }
  const selectedRows = playlistSelectableRows(editor).filter((row) => row.classList.contains('is-selected'));
  removeSelected.hidden = selectedRows.length === 0;
  removeSelected.disabled = selectedRows.length === 0;
  const selectedLabel = `Excluir selecionados${selectedRows.length ? ` (${selectedRows.length})` : ''}`;
  const selectedText = removeSelected.querySelector('span');
  if (selectedText && selectedText.textContent !== selectedLabel) selectedText.textContent = selectedLabel;

  const nameField = editor.querySelector('.playlist-name-field');
  if (nameField) {
    let toolbar = editor.querySelector('.playlist-toolbar-row');
    if (!toolbar) {
      toolbar = document.createElement('div');
      toolbar.className = 'playlist-toolbar-row';
      nameField.insertAdjacentElement('afterend', toolbar);
    }
    if (nameField.parentElement !== toolbar) toolbar.insertBefore(nameField, toolbar.firstChild);
    const save = toolbar.querySelector('[data-action="playlist-save"]');
    if (actions.parentElement !== toolbar) toolbar.insertBefore(actions, save || null);
  }
}
const playlistClearControlObserver = new MutationObserver(() => syncPlaylistClearControl(document.getElementById('content')));
playlistClearControlObserver.observe(document.getElementById('content'), { childList: true, subtree: true });
syncPlaylistClearControl(document.getElementById('content'));
document.getElementById('content').addEventListener('click', (event) => {
  const row = event.target.closest?.('[data-playlist-items] > [data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-items] > [data-playlist-folder-item]');
  if (!row || event.target.closest('button, input, select, textarea, a, [data-action], .media-preview-trigger')) return;
  const rows = playlistSelectableRows(document);
  const index = rows.indexOf(row);
  if (index < 0) return;
  const toggle = event.ctrlKey || event.metaKey;
  if (event.shiftKey && playlistSelectionAnchor && rows.includes(playlistSelectionAnchor)) {
    const anchorIndex = rows.indexOf(playlistSelectionAnchor);
    const start = Math.min(anchorIndex, index);
    const end = Math.max(anchorIndex, index);
    rows.forEach((candidate, candidateIndex) => candidate.classList.toggle('is-selected', candidateIndex >= start && candidateIndex <= end));
  } else if (toggle) {
    row.classList.toggle('is-selected');
    playlistSelectionAnchor = row;
  } else {
    rows.forEach((candidate) => candidate.classList.remove('is-selected'));
    row.classList.add('is-selected');
    playlistSelectionAnchor = row;
  }
  syncPlaylistClearControl(document.getElementById('content'));
  event.preventDefault();
});
document.getElementById('content').addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'a' || event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
  const editor = event.target.closest('[data-playlist-editor]');
  const rows = playlistSelectableRows(editor);
  if (!editor || !rows.length) return;
  rows.forEach((row) => row.classList.add('is-selected'));
  playlistSelectionAnchor = rows[0];
  syncPlaylistClearControl(editor);
  event.preventDefault();
});
document.getElementById('content').addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action="playlist-clear"]');
  if (!target || target.disabled) return;
  const editor = document.querySelector('[data-playlist-editor]');
  const items = editor ? [...editor.querySelectorAll('[data-playlist-item]')] : [];
  if (!editor || !items.length || !confirm(translateText('Esvaziar playlist? Todos os itens serão removidos.'))) return;
  target.disabled = true;
  items.forEach((item) => item.remove());
  const list = editor.querySelector('[data-playlist-items]');
  list?.insertAdjacentHTML('beforeend', '<div class="playlist-items-empty" aria-hidden="true"></div>');
  renumberPlaylistItems();
  try {
    await savePlaylistEditor();
    toast('Playlist esvaziada.');
  } catch (error) {
    toast(error.message, true);
  }
}, false);
document.getElementById('content').addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action="playlist-remove-selected"]');
  if (!target || target.disabled) return;
  const editor = document.querySelector('[data-playlist-editor]');
  const rows = playlistSelectableRows(editor).filter((row) => row.classList.contains('is-selected'));
  if (!editor || !rows.length || !confirm(`Excluir ${rows.length} item${rows.length === 1 ? '' : 's'} selecionado${rows.length === 1 ? '' : 's'} da playlist?\n\nOs arquivos continuarão disponíveis na biblioteca.`)) return;
  target.disabled = true;
  rows.forEach((row) => {
    if (row.matches('[data-playlist-folder-item]')) playlistFolderBlockNodes(row).forEach((node) => node.remove());
    else row.remove();
  });
  playlistSelectionAnchor = null;
  const list = editor.querySelector('[data-playlist-items]');
  if (list && !list.querySelector('[data-playlist-item], [data-playlist-folder-item], [data-playlist-module-resource]')) list.insertAdjacentHTML('beforeend', '<div class="playlist-items-empty" aria-hidden="true"></div>');
  renumberPlaylistItems();
  syncPlaylistClearControl(document.getElementById('content'));
  try {
    await savePlaylistEditor();
    toast(`${rows.length} item${rows.length === 1 ? '' : 's'} removido${rows.length === 1 ? '' : 's'} da playlist.`);
  } catch (error) {
    toast(error.message, true);
  }
}, false);

function normalizeTopRightBackButtons(scope = document) {
  scope.querySelectorAll?.('.view-header .back-link').forEach((button) => {
    const header = button.closest('.view-header');
    if (!header) return;
    button.classList.add('top-right-back-button');
    if (button.parentElement !== header && !button.closest('.playlist-editor-actions, .playlist-editor-header-actions')) header.append(button);
  });
}
const topRightBackButtonObserver = new MutationObserver(() => normalizeTopRightBackButtons(document.getElementById('content')));
topRightBackButtonObserver.observe(document.getElementById('content'), { childList: true, subtree: true });
normalizeTopRightBackButtons(document.getElementById('content'));

function canAccessTenantCustomApp() {
  return state.user?.role === 'TENANT_ADMIN' && state.user.organizationRole === 'ADMIN' && Boolean(state.user.organizationId || state.organizationId);
}
function whiteLabelApiUrl(url) {
  if (!canAccessTenantCustomApp()) return url;
  return String(url)
    .replace(/^\/api\/admin\/organizations\/[^/]+\/white-label/, '/api/studio/white-label')
    .replace(/^\/api\/admin\/organizations\/[^/]+\/android-builds/, '/api/studio/android-builds')
    .replace(/^\/api\/admin\/android-builds/, '/api/studio/android-builds');
}
const originalWhiteLabelJson = wlJson;
wlJson = (url, options = {}) => originalWhiteLabelJson(whiteLabelApiUrl(url), options);


let tenantBrandingData = null;
let tenantBrandingInheritanceData = null;
let tenantBackgroundDirty = false;
let tenantBackgroundPendingFile = null;
let tenantBackgroundPendingPreviewUrl = '';
let tenantDomainWizard = null;
let tenantDomainWizardDismissed = false;
let tenantDomainCurrent = null;
let tenantDomainWizardOrganizationId = '';
let tenantOrganizationDomains = [];
let tenantDomainPlatform = 'grupotec.dev.br';
let tenantDomainAvailabilityTimer = 0;
let tenantDomainAvailabilitySequence = 0;
let tenantDomainAvailability = { hostname: '', status: 'idle', available: null, message: '' };

function isTenantPlatformSubdomain(hostname) {
  const normalized = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  const suffix = String(tenantDomainPlatform || 'grupotec.dev.br').trim().toLowerCase();
  return normalized.endsWith(`.${suffix}`) && normalized.split('.').length === suffix.split('.').length + 1;
}
function tenantPlatformSubdomainPrefix(hostname) {
  if (!isTenantPlatformSubdomain(hostname)) return '';
  return String(hostname).slice(0, -(String(tenantDomainPlatform).length + 1));
}
function tenantDomainUsesPlatformSubdomain(draft = tenantDomainWizard) {
  return draft?.domain_type === 'SUBDOMAIN' && !draft?.legacySubdomain;
}
function createTenantDomainDraft(domain = tenantDomainCurrent) {
  const hostname = String(domain?.hostname || '');
  const domainType = domain?.domain_type === 'ROOT' ? 'ROOT' : 'SUBDOMAIN';
  return {
    step: 0,
    hostname,
    domain_type: domainType,
    legacySubdomain: domainType === 'SUBDOMAIN' && Boolean(hostname) && !isTenantPlatformSubdomain(hostname)
  };
}
function activeTenantDomainOrganizationId() {
  return String(state.organizationId || state.user?.organizationId || state.user?.organizationRootId || '');
}
function renderTenantOrganizationDomains() {
  const organizations = tenantOrganizationDomains;
  const selectedOrganizationId = activeTenantDomainOrganizationId();
  const rows = organizations.map((item) => {
    const registered = item.domain;
    const selected = String(item.organization_id || item.id || '') === selectedOrganizationId;
    const status = registered?.status === 'VERIFIED' ? 'Ativo e validado' : registered?.status === 'ERROR' ? 'Erro no apontamento' : registered?.status === 'PENDING' ? 'Aguardando apontamento' : 'Não configurado';
    const type = registered?.domain_type === 'ROOT' ? 'Domínio próprio' : registered ? 'Subdomínio' : '—';
    const address = registered?.access_url ? `<a href="${escapeHtml(registered.access_url)}" target="_blank" rel="noopener">${escapeHtml(registered.hostname)}</a>` : escapeHtml(registered?.hostname || '—');
    return `<tr class="${selected ? 'is-selected' : ''}"><td><strong>${item.depth ? '↳ ' : ''}${escapeHtml(item.organization_name)}</strong>${item.parent_organization_name ? `<small>Organização: ${escapeHtml(item.parent_organization_name)}</small>` : ''}${selected ? '<small>Empresa selecionada</small>' : ''}</td><td>${address}</td><td>${type}</td><td><span class="platform-admin-status ${registered?.status === 'VERIFIED' ? 'is-active' : 'is-paused'}">${status}</span></td></tr>`;
  }).join('');
  return `<section class="panel tenant-organization-domains"><div class="panel-header"><div><h3>Domínios da organização</h3><small>Registros de ${escapeHtml(state.user?.organizationRootName || state.organizationName || 'sua empresa')} e das empresas vinculadas.</small></div><small>${organizations.length} organizações</small></div><div class="table-wrap"><table><thead><tr><th>Empresa</th><th>Endereço</th><th>Tipo</th><th>Status</th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="empty">Nenhuma empresa encontrada.</td></tr>'}</tbody></table></div></section>`;
}
function renderTenantExistingDomainNotice() {
  const domain = tenantDomainCurrent;
  if (!domain?.hostname) return '';
  const active = String(domain.status || '').toUpperCase() === 'VERIFIED';
  return `<div class="tenant-domain-existing-notice ${active ? 'is-active' : ''}" role="status"><span aria-hidden="true">${active ? '✓' : 'i'}</span><div><strong>${active ? 'Subdomínio já configurado para esta empresa' : 'Endereço já cadastrado para esta empresa'}</strong><small>https://${escapeHtml(domain.hostname)} · ${tenantDomainStatusLabel(domain.status)}</small></div></div>`;
}
function readTenantDomainDraftHostname() {
  const prefixInput = document.querySelector('[data-tenant-domain-prefix]');
  if (prefixInput && tenantDomainUsesPlatformSubdomain()) {
    const prefix = String(prefixInput.value || '').trim().toLowerCase();
    return prefix ? `${prefix}.${tenantDomainPlatform}` : '';
  }
  const value = document.querySelector('[data-tenant-domain-input]')?.value || '';
  return String(value).trim().toLowerCase().replace(/^https?:\/\//i, '').replace(/\.$/, '');
}
function setTenantDomainAvailabilityMessage(node, message, status = '') {
  if (!node) return;
  node.textContent = message;
  node.dataset.status = status;
  node.hidden = !message;
}
function scheduleTenantDomainAvailabilityCheck(hostname) {
  if (tenantDomainAvailabilityTimer) window.clearTimeout(tenantDomainAvailabilityTimer);
  const sequence = ++tenantDomainAvailabilitySequence;
  const node = document.querySelector('[data-tenant-domain-availability]');
  if (!tenantDomainUsesPlatformSubdomain() || tenantDomainDraftError(hostname, 'SUBDOMAIN')) {
    tenantDomainAvailability = { hostname, status: 'idle', available: null, message: '' };
    setTenantDomainAvailabilityMessage(node, '');
    return;
  }
  tenantDomainAvailability = { hostname, status: 'checking', available: null, message: 'Verificando disponibilidade…' };
  setTenantDomainAvailabilityMessage(node, tenantDomainAvailability.message, 'checking');
  tenantDomainAvailabilityTimer = window.setTimeout(async () => {
    try {
      const result = await request(`/api/studio/domain/availability?prefix=${encodeURIComponent(tenantPlatformSubdomainPrefix(hostname))}`);
      if (sequence !== tenantDomainAvailabilitySequence || hostname !== tenantDomainWizard?.hostname) return;
      tenantDomainAvailability = { hostname, status: result.available ? 'available' : 'taken', available: Boolean(result.available), message: result.message || '' };
      setTenantDomainAvailabilityMessage(node, tenantDomainAvailability.message, tenantDomainAvailability.status);
    } catch (error) {
      if (sequence !== tenantDomainAvailabilitySequence) return;
      tenantDomainAvailability = { hostname, status: 'error', available: null, message: error.message || 'Não foi possível verificar agora.' };
      setTenantDomainAvailabilityMessage(node, tenantDomainAvailability.message, 'error');
    }
  }, 250);
}
async function confirmTenantDomainAvailability(hostname) {
  if (!tenantDomainUsesPlatformSubdomain()) return true;
  const result = await request(`/api/studio/domain/availability?prefix=${encodeURIComponent(tenantPlatformSubdomainPrefix(hostname))}`);
  tenantDomainAvailability = { hostname, status: result.available ? 'available' : 'taken', available: Boolean(result.available), message: result.message || '' };
  setTenantDomainAvailabilityMessage(document.querySelector('[data-tenant-domain-availability]'), tenantDomainAvailability.message, tenantDomainAvailability.status);
  return Boolean(result.available);
}

function tenantDomainStatusLabel(status) {
  return ({ VERIFIED: 'Ativo e validado', PENDING: 'Aguardando apontamento', ERROR: 'Apontamento não validado' }[status] || 'Ainda não configurado');
}
function tenantDomainStepSidebar(step, managedSubdomain = false) {
  const labels = ['Endereço', managedSubdomain ? 'Automático' : 'DNS', 'Marca', 'Revisar'];
  return `<aside class="tenant-domain-wizard-steps"><ol>${labels.map((label, index) => {
    const stateClass = index === step ? 'is-current' : index < step ? 'is-complete' : '';
    const stateLabel = index === step ? 'Em andamento' : index < step ? 'Concluído' : 'Pendente';
    return `<li class="${stateClass}"><span>${index < step ? '✓' : index + 1}</span><div><strong>${label}</strong><small>${stateLabel}</small></div></li>`;
  }).join('')}</ol><p>O domínio só será cadastrado ao concluir a revisão.</p></aside>`;
}
function tenantDomainDraftError(hostname, domainType) {
  if (!hostname || /[\s/?#:@]/.test(hostname)) return 'Informe somente o domínio, sem caminho, porta ou protocolo.';
  const labels = hostname.split('.');
  const normalized = String(hostname || '').toLowerCase();
  const platformSuffix = String(tenantDomainPlatform || 'grupotec.dev.br').toLowerCase();
  const isPlatformDomain = normalized === platformSuffix || normalized.endsWith(`.${platformSuffix}`);
  if (isPlatformDomain && domainType === 'ROOT') return 'Esse endereço pertence à plataforma. Escolha “Subdomínio da plataforma”.';
  if (isPlatformDomain && domainType === 'SUBDOMAIN' && tenantDomainUsesPlatformSubdomain()) {
    const prefix = normalized.slice(0, -(platformSuffix.length + 1));
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(prefix)) return 'Digite apenas um nome de subdomínio, sem pontos ou espaços.';
  }
  if (labels.length < (domainType === 'ROOT' ? 2 : 3) || hostname.length > 253 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label) || label.length > 63)) {
    return domainType === 'ROOT' ? 'Informe um domínio raiz válido, como suaempresa.com.br.' : 'Informe um subdomínio válido, como painel.suaempresa.com.br.';
  }
  return '';
}
function tenantDomainDnsRows(hostname, domainType, target) {
  if (domainType === 'SUBDOMAIN' && isTenantPlatformSubdomain(hostname)) {
    return `<div class="tenant-domain-managed-dns"><strong>Configuração automática</strong><p>A plataforma configura o endereço <b>.${escapeHtml(tenantDomainPlatform)}</b> em segundo plano. Você só escolhe o nome; não precisa ajustar DNS nem validar manualmente.</p></div>`;
  }
  const recordType = domainType === 'ROOT' ? 'ALIAS / ANAME' : 'CNAME';
  const recordName = domainType === 'ROOT' ? '@' : (String(hostname || '').split('.')[0] || 'painel');
  const copyButton = (value, label) => `<button class="btn btn-ghost tenant-domain-copy" type="button" data-action="tenant-domain-copy" data-copy-value="${escapeHtml(value)}" aria-label="Copiar ${label}">Copiar</button>`;
  return `<div class="tenant-domain-dns-records"><div class="tenant-domain-dns-heading"><strong>Registro para criar no seu provedor DNS</strong><small>O nome do tipo de registro pode variar conforme o provedor.</small></div><div class="tenant-domain-dns-row"><span>Tipo</span><code>${recordType}</code></div><div class="tenant-domain-dns-row"><span>Nome</span><div><code>${escapeHtml(recordName)}</code>${copyButton(recordName, 'nome')}</div></div><div class="tenant-domain-dns-row"><span>Destino</span><div><code>${escapeHtml(target)}</code>${copyButton(target, 'destino')}</div></div></div>`;
}
function tenantDomainWizardBody(step, target) {
  const draft = tenantDomainWizard || { hostname: '', domain_type: 'SUBDOMAIN' };
  const type = draft.domain_type === 'ROOT' ? 'ROOT' : 'SUBDOMAIN';
  const hostname = String(draft.hostname || '');
  const safeHostname = escapeHtml(hostname);
  if (step === 0) {
    const subdomainSelected = type === 'SUBDOMAIN';
    const platformSubdomain = subdomainSelected && !draft.legacySubdomain;
    const prefix = tenantPlatformSubdomainPrefix(hostname);
    const addressField = platformSubdomain
      ? `<div class="field tenant-domain-address-field"><label for="tenant-domain-subdomain-prefix">Escolha seu subdomínio</label><div class="tenant-domain-url-field"><span>https://</span><input id="tenant-domain-subdomain-prefix" data-tenant-domain-prefix value="${escapeHtml(prefix)}" placeholder="painel" autocomplete="off" spellcheck="false" aria-describedby="tenant-domain-address-help tenant-domain-address-error tenant-domain-availability"><span class="tenant-domain-fixed-suffix">.${escapeHtml(tenantDomainPlatform)}</span></div><small id="tenant-domain-address-help" class="muted-copy">Digite apenas o nome. O endereço completo usará o domínio da plataforma.</small><small id="tenant-domain-availability" class="tenant-domain-availability" data-tenant-domain-availability role="status" ${tenantDomainAvailability.hostname === hostname ? '' : 'hidden'} data-status="${escapeHtml(tenantDomainAvailability.status)}">${tenantDomainAvailability.hostname === hostname ? escapeHtml(tenantDomainAvailability.message) : ''}</small><small id="tenant-domain-address-error" class="tenant-domain-address-error" data-tenant-domain-error role="status" hidden></small></div>`
      : `<div class="field tenant-domain-address-field"><label for="tenant-domain-hostname">Qual endereço seus clientes vão acessar?</label><div class="tenant-domain-url-field"><span>https://</span><input id="tenant-domain-hostname" data-tenant-domain-input value="${safeHostname}" placeholder="${subdomainSelected ? 'painel.suaempresa.com.br' : 'suaempresa.com.br'}" autocomplete="url" spellcheck="false" aria-describedby="tenant-domain-address-help tenant-domain-address-error"></div><small id="tenant-domain-address-help" class="muted-copy">Digite apenas o domínio, sem caminhos ou portas. Você poderá trocar o endereço antes de concluir.</small><small id="tenant-domain-address-error" class="tenant-domain-address-error" data-tenant-domain-error role="status" hidden></small></div>`;
    return `<div class="tenant-domain-type-cards">
      <button class="tenant-domain-type-card ${subdomainSelected ? 'is-selected' : ''}" type="button" data-action="tenant-domain-mode" data-domain-type="SUBDOMAIN" aria-pressed="${subdomainSelected}">
        <span class="tenant-domain-type-icon">◎</span><span><strong>Subdomínio da plataforma</strong><small>Escolha um nome · por exemplo, painel.${escapeHtml(tenantDomainPlatform)}</small></span>${subdomainSelected ? '<b aria-hidden="true">✓</b>' : ''}
      </button>
      <button class="tenant-domain-type-card ${!subdomainSelected ? 'is-selected' : ''}" type="button" data-action="tenant-domain-mode" data-domain-type="ROOT" aria-pressed="${!subdomainSelected}">
        <span class="tenant-domain-type-icon">◇</span><span><strong>Domínio próprio</strong><small>Seu endereço principal · por exemplo, suaempresa.com.br</small></span>${!subdomainSelected ? '<b aria-hidden="true">✓</b>' : ''}
      </button>
    </div>
    ${addressField}
    <div class="tenant-domain-address-preview"><span>Prévia do endereço</span><strong data-tenant-domain-preview>https://${safeHostname || (subdomainSelected ? `painel.${tenantDomainPlatform}` : 'suaempresa.com.br')}</strong></div>`;
  }
  if (step === 1) {
    if (type === 'SUBDOMAIN' && isTenantPlatformSubdomain(hostname)) {
      return `<div class="tenant-domain-browser-preview"><div><i></i><i></i><i></i><span>Endereço que será usado pelos clientes</span></div><strong>https://${safeHostname}</strong></div>${tenantDomainDnsRows(hostname, type, target)}<div class="tenant-domain-help-note"><span aria-hidden="true">✓</span><p>Ao salvar, o TecPlay ativa o endereço e o encaminha automaticamente para esta empresa.</p></div>`;
    }
    return `<div class="tenant-domain-browser-preview"><div><i></i><i></i><i></i><span>Endereço que será usado pelos clientes</span></div><strong>https://${safeHostname}</strong></div><p class="tenant-domain-step-copy">No painel DNS onde seu domínio está registrado, crie este apontamento:</p>
      ${tenantDomainDnsRows(hostname, type, target)}
      <div class="tenant-domain-help-note"><span aria-hidden="true">ⓘ</span><p>${type === 'ROOT' ? 'Para domínio raiz, use ALIAS/ANAME ou CNAME flattening se o seu provedor oferecer. O TecPlay confere se os endereços A/AAAA resultantes correspondem ao destino.' : 'Para subdomínio, use um CNAME. O destino deve ser exatamente o endereço indicado, sem adicionar https://.'} Depois de salvar, aguarde a propagação do DNS; ela pode levar algum tempo.</p></div>`;
  }
  if (step === 2) {
    const brand = tenantBrandingData || {};
    const brandName = escapeHtml(state.user?.organizationName || state.user?.organizationRootName || 'Sua empresa');
    const platformSubdomain = type === 'SUBDOMAIN' && isTenantPlatformSubdomain(hostname);
    const logo = brand.login_logo_url || brand.studio_logo_url;
    const color = escapeHtml(brand.studio_primary_color || '#2BD576');
    return `<div class="tenant-domain-brand-preview"><div class="tenant-domain-brand-logo">${logo ? `<img src="${escapeHtml(logo)}" alt="Logo da empresa">` : `<span>${brandName.slice(0, 1).toUpperCase()}</span>`}</div><div class="tenant-domain-brand-copy"><small>IDENTIDADE DA EMPRESA</small><strong>${brandName}</strong><span>${platformSubdomain ? 'A marca configurada será aplicada quando o endereço for salvo.' : 'A marca já configurada será aplicada automaticamente neste domínio após a validação.'}</span></div><span class="tenant-domain-brand-color" style="--tenant-domain-brand-color:${color}" aria-label="Cor principal da marca"></span></div>
      <div class="tenant-domain-help-note"><span aria-hidden="true">ⓘ</span><p>Logo, cores e aparência da tela de acesso são gerenciadas em Personalização. Você pode revisar ou ajustar essa identidade e depois voltar para concluir o cadastro.</p></div>
      <button class="btn btn-secondary tenant-domain-brand-edit" type="button" data-action="tenant-domain-edit-brand">Abrir Personalização</button>`;
  }
  const managedSubdomain = type === 'SUBDOMAIN' && isTenantPlatformSubdomain(hostname);
  const recordType = managedSubdomain ? 'DNS gerenciado pela plataforma' : type === 'ROOT' ? 'ALIAS / ANAME' : 'CNAME';
  const recordName = type === 'ROOT' ? '@' : (hostname.split('.')[0] || 'painel');
  const brandName = escapeHtml(state.user?.organizationName || state.user?.organizationRootName || 'Sua empresa');
  const dnsSummary = managedSubdomain ? recordType : `${recordType} · ${escapeHtml(recordName)} → ${escapeHtml(target)}`;
  const identitySummary = managedSubdomain ? `${brandName} · aplicada neste endereço ao salvar` : `${brandName} · aplicada após validar o DNS`;
  const nextStep = managedSubdomain ? 'O subdomínio será ativado automaticamente ao salvar.' : 'O TecPlay salva o endereço como pendente. Depois que o DNS estiver configurado, valide o apontamento para ativá-lo.';
  return `<div class="tenant-domain-review-list"><div><span>Endereço</span><strong>https://${safeHostname}</strong></div><div><span>Tipo</span><strong>${managedSubdomain ? 'Subdomínio da plataforma' : type === 'ROOT' ? 'Domínio próprio' : 'Subdomínio'}</strong></div><div><span>Registro DNS</span><strong>${dnsSummary}</strong></div><div><span>Identidade</span><strong>${identitySummary}</strong></div></div>
    <div class="tenant-domain-help-note"><span aria-hidden="true">✓</span><p>${nextStep}</p></div>`;
}
function renderTenantDomainWizard(target) {
  const step = Math.max(0, Math.min(3, Number(tenantDomainWizard?.step) || 0));
  const managedSubdomain = tenantDomainWizard?.domain_type === 'SUBDOMAIN' && isTenantPlatformSubdomain(tenantDomainWizard?.hostname);
  const headings = [
    ['Qual endereço vai ter a sua marca?', 'Escolha como seus clientes vão acessar a experiência da empresa.'],
    managedSubdomain ? ['Endereço provisionado automaticamente', 'A plataforma configura DNS e encaminhamento em segundo plano.'] : ['Configure o apontamento DNS', 'Faça este ajuste no provedor onde o domínio está registrado.'],
    ['Confira a identidade da empresa', 'A personalização existente será usada automaticamente no novo endereço.'],
    ['Revise antes de cadastrar', 'Confira o endereço, o apontamento e a marca associados.']
  ];
  const isLastStep = step === headings.length - 1;
  return `<section class="panel tenant-domain-wizard">
    <header class="tenant-domain-wizard-header"><div><span class="tenant-domain-wizard-icon">◎</span><div><h3>${tenantDomainCurrent?.hostname ? 'Editar domínio' : 'Novo domínio'}</h3><small>Seu endereço com a identidade da empresa, em poucos passos</small></div></div><button class="icon-btn" type="button" data-action="tenant-domain-cancel" aria-label="Fechar assistente">×</button></header>
    ${renderTenantExistingDomainNotice()}
    <div class="tenant-domain-wizard-layout">${tenantDomainStepSidebar(step, managedSubdomain)}<div class="tenant-domain-wizard-main"><div class="tenant-domain-wizard-heading"><small>PASSO ${step + 1}/4</small><h4>${headings[step][0]}</h4><p>${headings[step][1]}</p></div><div class="tenant-domain-wizard-step-body">${tenantDomainWizardBody(step, target)}</div>
    <footer class="tenant-domain-wizard-footer"><button class="btn btn-ghost" type="button" data-action="tenant-domain-cancel">Cancelar</button><div>${step > 0 ? '<button class="btn btn-secondary" type="button" data-action="tenant-domain-back">Anterior</button>' : ''}<button class="btn btn-primary" type="button" data-action="${isLastStep ? 'tenant-domain-save' : 'tenant-domain-next'}">${isLastStep ? 'Cadastrar domínio' : 'Próximo'}</button></div></footer></div></div></section>`;
}
function renderTenantDomainCurrent(domain, target) {
  const statusClass = domain.status === 'VERIFIED' ? 'badge-active' : domain.status === 'ERROR' ? 'badge-danger' : 'badge-pending';
  const managedSubdomain = domain.domain_type === 'SUBDOMAIN' && isTenantPlatformSubdomain(domain.hostname);
  const recordType = managedSubdomain ? 'DNS gerenciado pela plataforma' : domain.domain_type === 'ROOT' ? 'ALIAS / ANAME' : 'CNAME';
  const recordName = domain.domain_type === 'ROOT' ? '@' : (String(domain.hostname || '').split('.')[0] || 'painel');
  const message = domain.last_error
    ? `<p class="tenant-domain-message is-error">${escapeHtml(domain.last_error)}</p>`
    : domain.status === 'VERIFIED'
      ? `<p class="tenant-domain-message is-success">${managedSubdomain ? 'Subdomínio ativo. O endereço e a identidade da empresa são servidos automaticamente.' : 'O domínio está validado. A identidade da empresa é aplicada neste endereço.'}</p>`
      : '<p class="tenant-domain-message">Configure o registro DNS abaixo e valide o apontamento para ativar o domínio.</p>';
  return `<section class="panel tenant-domain-current"><div class="panel-header"><div><h3>Domínio da empresa</h3><small>Endereço e status da identidade pública.</small></div><span class="badge ${statusClass}">${tenantDomainStatusLabel(domain.status)}</span></div>
    <div class="tenant-domain-current-body"><div class="tenant-domain-current-address"><small>ENDEREÇO</small><strong>https://${escapeHtml(domain.hostname)}</strong><span>${managedSubdomain ? 'Subdomínio da plataforma' : domain.domain_type === 'ROOT' ? 'Domínio próprio' : 'Subdomínio'}</span></div>
    ${tenantDomainDnsRows(domain.hostname, domain.domain_type || 'SUBDOMAIN', target)}${message}
    <div class="actions tenant-domain-actions">${managedSubdomain ? '' : '<button class="btn btn-primary" type="button" data-action="tenant-domain-verify">Validar apontamento</button>'}<button class="btn btn-secondary" type="button" data-action="tenant-domain-start">Editar domínio</button>${domain.access_url ? `<a class="btn btn-ghost" href="${escapeHtml(domain.access_url)}" target="_blank" rel="noopener">Abrir domínio</a>` : ''}</div></div></section>`;
}
function renderTenantDomainLocally() {
  if (state.view !== 'domain') return;
  setHeader();
  renderNav();
  const domain = tenantDomainCurrent || {};
  const target = domain.target_host || 'tecplayer.grupotec.dev.br';
  const content = tenantDomainWizard
    ? renderTenantDomainWizard(target)
    : domain.hostname
      ? renderTenantDomainCurrent(domain, target)
      : `<section class="panel tenant-domain-empty"><span class="tenant-domain-empty-icon">◎</span><h3>Nenhum domínio cadastrado</h3><p>Adicione um endereço próprio para apresentar a marca da empresa aos seus clientes.</p><button class="btn btn-primary" type="button" data-action="tenant-domain-start">Adicionar domínio</button></section>`;
  document.getElementById('content').innerHTML = `<div class="view-header"><div><h2>Domínio</h2><p>Consulte os domínios da organização e configure o endereço da empresa ativa.</p></div></div>${renderTenantOrganizationDomains()}${content}`;
}
async function loadTenantDomainView() {
  const [data, brandingData, organizationsData] = await Promise.all([request('/api/studio/domain'), request('/api/studio/branding'), request('/api/studio/domains')]);
  const domain = data.domain || {};
  const activeOrganizationId = activeTenantDomainOrganizationId();
  if (tenantDomainWizardOrganizationId && tenantDomainWizardOrganizationId !== activeOrganizationId) {
    tenantDomainWizard = null;
    tenantDomainWizardDismissed = false;
    tenantDomainAvailability = { hostname: '', status: 'idle', available: null, message: '' };
  }
  tenantDomainWizardOrganizationId = activeOrganizationId;
  tenantDomainPlatform = data.platform_domain || tenantDomainPlatform || 'grupotec.dev.br';
  const target = data.cname_target || domain.target_host || 'app.tecplayer.com';
  tenantBrandingData = brandingData.branding || {};
  tenantDomainCurrent = domain;
  const organizationDomains = organizationsData.organizations || [];
  tenantOrganizationDomains = organizationDomains;
  if (domain.hostname && tenantDomainWizard && !tenantDomainWizard.hostname) tenantDomainWizard = createTenantDomainDraft(domain);
  if (!domain.hostname && !tenantDomainWizard && !tenantDomainWizardDismissed) tenantDomainWizard = createTenantDomainDraft();
  else if (domain.hostname && !tenantDomainWizard) tenantDomainAvailability = { hostname: '', status: 'idle', available: null, message: '' };
  const content = tenantDomainWizard
    ? renderTenantDomainWizard(target)
    : domain.hostname
      ? renderTenantDomainCurrent(domain, target)
      : `<section class="panel tenant-domain-empty"><span class="tenant-domain-empty-icon">◎</span><h3>Nenhum domínio cadastrado</h3><p>Adicione um endereço próprio para apresentar a marca da empresa aos seus clientes.</p><button class="btn btn-primary" type="button" data-action="tenant-domain-start">Adicionar domínio</button></section>`;
  return `<div class="view-header"><div><h2>Domínio</h2><p>Consulte os domínios da organização e configure o endereço da empresa ativa.</p></div></div>${renderTenantOrganizationDomains()}${content}`;
}
function tenantBrandingCard(kind, label, description, branding) {
  return studioBrandingCard(kind, label, description, branding).replaceAll('data-studio-branding-', 'data-tenant-branding-').replaceAll('data-action="studio-branding-', 'data-action="tenant-branding-');
}
function tenantBackgroundCard(branding) {
  return studioBackgroundCard(branding).replaceAll('data-studio-', 'data-tenant-').replaceAll('data-action="studio-background-', 'data-action="tenant-background-');
}
function tenantBrandingInheritanceMarkup(inheritance) {
  const currentSource = inheritance?.source_organization_id || '';
  const sourceName = escapeHtml(inheritance?.source_organization_name || inheritance?.effective_organization_name || 'outra empresa');
  if (!inheritance?.can_choose_source && !inheritance?.inherited) return '';
  if (inheritance?.inherited && !inheritance?.can_choose_source) {
    return `<section class="panel tenant-branding-inheritance"><div><h3>Identidade visual compartilhada</h3><p>Esta empresa está usando a identidade visual de <strong>${sourceName}</strong>.</p><small>As configurações locais continuam salvas. Você pode voltar a usá-las a qualquer momento.</small></div><button class="btn btn-secondary" type="button" data-action="tenant-branding-use-own">Usar configuração própria</button></section>`;
  }
  const options = (inheritance.sources || []).map(source => `<option value="${escapeHtml(source.id)}" ${String(source.id) === currentSource ? 'selected' : ''}>${escapeHtml(source.name)}</option>`).join('');
  return `<section class="panel tenant-branding-inheritance"><div><h3>Origem da identidade visual</h3><p>Use a configuração própria desta empresa ou herde a identidade visual de outra empresa ativa da mesma conta.</p><small>Alterações na empresa de origem serão refletidas aqui. Domínio, usuários, licenças e app personalizado continuam independentes.</small></div><label for="tenant-branding-source">Identidade visual</label><select id="tenant-branding-source" data-tenant-branding-source><option value="" ${currentSource ? '' : 'selected'}>Configuração própria desta empresa</option>${options}</select>${inheritance.inherited ? `<p class="tenant-branding-inherited-note">Herdando de <strong>${sourceName}</strong>. Os valores próprios desta empresa permanecem salvos.</p>` : ''}</section>`;
}
async function loadTenantPersonalizationView() {
  const data = await request('/api/studio/branding');
  tenantBrandingData = data.branding || {};
  tenantBrandingInheritanceData = data.inheritance || {};
  tenantBackgroundDirty = false;
  tenantBackgroundPendingFile = null;
  if (tenantBackgroundPendingPreviewUrl) URL.revokeObjectURL(tenantBackgroundPendingPreviewUrl);
  tenantBackgroundPendingPreviewUrl = '';
  const inherited = Boolean(tenantBrandingInheritanceData.inherited);
  const domainStep = ['Endereço', 'DNS', 'Marca', 'Revisar'][Math.max(0, Math.min(3, Number(tenantDomainWizard?.step) || 0))];
  const resumeDomain = tenantDomainWizard
    ? `<section class="panel tenant-domain-resume"><div><strong>Cadastro de domínio em andamento</strong><p>Você está na etapa “${domainStep}”. Salve os ajustes de marca e volte ao cadastro para continuar.</p></div><button class="btn btn-secondary" type="button" data-action="tenant-domain-resume">Voltar ao domínio</button></section>`
    : '';
  return `<div class="view-header"><div><h2>Personalização</h2><p>Personalize o login e a identidade visual exibidos no domínio da sua empresa.</p></div></div>${resumeDomain}${tenantBrandingInheritanceMarkup(tenantBrandingInheritanceData)}<fieldset class="tenant-branding-fields" ${inherited ? 'disabled' : ''}><section class="studio-branding-grid">${tenantBrandingCard('login', 'Logo da tela de login', 'Imagem exibida na tela de acesso pelo domínio personalizado.', tenantBrandingData)}${tenantBrandingCard('studio', 'Logo interna do sistema', 'Imagem exibida dentro do Studio deste cliente.', tenantBrandingData)}${tenantBackgroundCard(tenantBrandingData)}</section></fieldset>`;
}
function ensureTenantPrimaryColorControl() {
  const card = document.querySelector('[data-tenant-background-card]');
  if (!card || card.querySelector('[data-tenant-primary-color]')) return;
  const value = tenantBrandingData?.studio_primary_color || '#2BD576';
  const wrapper = document.createElement('div');
  wrapper.className = 'field studio-primary-color-field';
  wrapper.innerHTML = `<label for="tenant-primary-color">Cor do sistema interno</label><div class="wl-color-control"><input id="tenant-primary-color" type="color" data-tenant-primary-color value="${escapeHtml(value)}"><input class="wl-hex-input" type="text" data-tenant-primary-hex value="${escapeHtml(value)}" maxlength="7" inputmode="text" aria-label="HEX da cor do sistema interno"></div><small class="muted-copy">Usada nos botões, seleções e destaques internos deste domínio.</small>`;
  card.querySelector('[data-tenant-background-mode]')?.parentElement?.after(wrapper);
}
function tenantBackgroundFormValues() {
  return {
    mode: document.querySelector('select[data-tenant-background-mode]')?.value || 'SOLID',
    color: document.querySelector('[data-tenant-background-color]')?.value || '#0A111E',
    color2: document.querySelector('[data-tenant-background-color2]')?.value || '#101114',
    direction: document.querySelector('[data-tenant-background-direction]')?.value || 'to right',
    overlay_opacity: Number(document.querySelector('[data-tenant-background-opacity]')?.value || 0.35),
    studio_primary_color: document.querySelector('[data-tenant-primary-color]')?.value || tenantBrandingData?.studio_primary_color || '#2BD576'
  };
}
function syncTenantBackgroundFields() {
  const mode = document.querySelector('select[data-tenant-background-mode]')?.value || 'SOLID';
  document.querySelectorAll('[data-tenant-background-card]').forEach(card => card.querySelectorAll('[data-tenant-background-fields]').forEach(fields => {
    const visible = String(fields.dataset.tenantBackgroundFields || '').split(/\s+/).includes(mode);
    fields.hidden = !visible; fields.style.display = visible ? 'block' : 'none'; fields.setAttribute('aria-hidden', String(!visible));
  }));
}
function markTenantBackgroundDirty() {
  tenantBackgroundDirty = true;
  const button = document.querySelector('[data-action="tenant-background-save"]');
  if (button) button.disabled = false;
  const stateLine = document.querySelector('[data-tenant-background-dirty-state]');
  if (stateLine) { stateLine.textContent = 'Alterações não salvas'; stateLine.classList.add('is-dirty'); }
}
function syncTenantBackgroundPreview() {
  const preview = document.querySelector('[data-tenant-login-preview]');
  if (!preview) return;
  const values = tenantBackgroundFormValues();
  const imageUrl = tenantBackgroundPendingPreviewUrl || preview.dataset.previewImageUrl || preview.dataset.imageUrl || '';
  preview.style.cssText = studioBackgroundStyle({ mode: values.mode, color: values.color, color2: values.color2, direction: values.direction, overlay_opacity: values.overlay_opacity, image_url: imageUrl });
  const output = document.querySelector('[data-tenant-background-opacity-value]');
  if (output) output.textContent = `${Math.round(values.overlay_opacity * 100)}%`;
}
function bindTenantBackgroundControls() {
  const mode = document.querySelector('[data-tenant-background-mode]');
  if (mode && mode.dataset.bound !== 'true') { mode.addEventListener('change', () => { syncTenantBackgroundFields(); syncTenantBackgroundPreview(); markTenantBackgroundDirty(); }); mode.dataset.bound = 'true'; }
  syncTenantBackgroundFields(); syncTenantBackgroundPreview();
}
function stageTenantBackgroundFile(file) {
  if (!file) return;
  if (tenantBackgroundPendingPreviewUrl) URL.revokeObjectURL(tenantBackgroundPendingPreviewUrl);
  tenantBackgroundPendingFile = file; tenantBackgroundPendingPreviewUrl = URL.createObjectURL(file);
  const fileName = document.querySelector('[data-tenant-background-file-name]');
  if (fileName) fileName.textContent = `Arquivo selecionado: ${file.name}`;
  markTenantBackgroundDirty(); syncTenantBackgroundPreview();
}
function refreshTenantPersonalizationView() {
  const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
  return loadTenantPersonalizationView().then(html => { document.getElementById('content').innerHTML = html; ensureTenantPrimaryColorControl(); bindTenantBackgroundControls(); window.requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: 'auto' })); });
}

const baseSetHeaderWithTenantSections = setHeader;
setHeader = function setHeaderWithTenantSections() {
  baseSetHeaderWithTenantSections();
  if (state.view === 'domain') { document.getElementById('pageTitle').textContent = 'Domínio'; document.getElementById('pageSubtitle').textContent = 'Configure o endereço e valide o DNS da sua empresa.'; }
  if (state.view === 'tenant-personalization') { document.getElementById('pageTitle').textContent = 'Personalização'; document.getElementById('pageSubtitle').textContent = 'Identidade visual exclusiva do seu domínio.'; }
};
const baseRenderViewWithTenantSections = renderView;
renderView = async function renderViewWithTenantSections() {
  if (!['domain', 'tenant-personalization'].includes(state.view) || !canAccessTenantCustomApp()) return baseRenderViewWithTenantSections();
  const renderGeneration = activeRenderGeneration;
  setHeader(); renderNav(); setLoading();
  try {
    const html = state.view === 'domain' ? await loadTenantDomainView() : await loadTenantPersonalizationView();
    if (renderGeneration !== renderViewGeneration) return;
    const root = document.getElementById('content'); root.innerHTML = html;
    if (state.view === 'tenant-personalization') { ensureTenantPrimaryColorControl(); bindTenantBackgroundControls(); }
  } catch (error) { if (renderGeneration !== renderViewGeneration) return; if (error.status === 401) return showLogin(); renderViewLoadError(error); }
};
document.getElementById('content').addEventListener('click', async event => {
  const target = event.target.closest('[data-action]');
  if (!target || !['domain', 'tenant-personalization'].includes(state.view)) return;
  const action = target.dataset.action;
  try {
    if (action === 'tenant-domain-start') {
      tenantDomainWizard = createTenantDomainDraft(tenantDomainCurrent);
      tenantDomainWizardOrganizationId = activeTenantDomainOrganizationId();
      tenantDomainAvailability = { hostname: '', status: 'idle', available: null, message: '' };
      tenantDomainWizardDismissed = false;
      return renderTenantDomainLocally();
    }
    if (action === 'tenant-domain-resume') {
      if (!tenantDomainWizard) return;
      state.view = 'domain';
      return renderTenantDomainLocally();
    }
    if (action === 'tenant-domain-cancel') {
      tenantDomainWizard = null;
      tenantDomainWizardDismissed = true;
      return renderTenantDomainLocally();
    }
    if (action === 'tenant-domain-mode') {
      if (tenantDomainWizard) {
        tenantDomainWizard.hostname = readTenantDomainDraftHostname();
        tenantDomainWizard.domain_type = target.dataset.domainType === 'ROOT' ? 'ROOT' : 'SUBDOMAIN';
        tenantDomainWizard.legacySubdomain = tenantDomainWizard.domain_type === 'SUBDOMAIN'
          && Boolean(tenantDomainCurrent?.hostname)
          && tenantDomainWizard.hostname === tenantDomainCurrent.hostname
          && !isTenantPlatformSubdomain(tenantDomainWizard.hostname);
        tenantDomainAvailability = { hostname: '', status: 'idle', available: null, message: '' };
      }
      return renderTenantDomainLocally();
    }
    if (action === 'tenant-domain-next') {
      if (tenantDomainWizard) {
        if (document.querySelector('[data-tenant-domain-input]')) tenantDomainWizard.hostname = readTenantDomainDraftHostname();
        const error = tenantDomainDraftError(tenantDomainWizard.hostname, tenantDomainWizard.domain_type);
        if (error) {
          const errorNode = document.querySelector('[data-tenant-domain-error]');
          if (errorNode) { errorNode.textContent = error; errorNode.hidden = false; }
          document.querySelector('[data-tenant-domain-input]')?.focus();
          return;
        }
        if (tenantDomainUsesPlatformSubdomain()) {
          const available = await confirmTenantDomainAvailability(tenantDomainWizard.hostname);
          if (!available) return;
        }
        tenantDomainWizard.step = Math.min(3, tenantDomainWizard.step + 1);
      }
      return renderTenantDomainLocally();
    }
    if (action === 'tenant-domain-back') {
      if (tenantDomainWizard) {
        const hostname = readTenantDomainDraftHostname();
        if (hostname) tenantDomainWizard.hostname = hostname;
        tenantDomainWizard.step = Math.max(0, tenantDomainWizard.step - 1);
      }
      return renderTenantDomainLocally();
    }
    if (action === 'tenant-domain-save') {
      if (!tenantDomainWizard) return;
      tenantDomainWizard.hostname = readTenantDomainDraftHostname() || tenantDomainWizard.hostname;
      const error = tenantDomainDraftError(tenantDomainWizard.hostname, tenantDomainWizard.domain_type);
      if (error) return toast(error, true);
      if (tenantDomainUsesPlatformSubdomain() && !await confirmTenantDomainAvailability(tenantDomainWizard.hostname)) return;
      target.disabled = true;
      const result = await request('/api/studio/domain', { method: 'PUT', body: JSON.stringify({ hostname: tenantDomainWizard.hostname, domain_type: tenantDomainWizard.domain_type }) });
      tenantDomainWizard = null;
      tenantDomainWizardDismissed = true;
      toast(result.domain?.status === 'VERIFIED' ? 'Endereço cadastrado e ativado.' : 'Domínio cadastrado. Configure o DNS e valide o apontamento para ativá-lo.');
      return await renderView();
    }
    if (action === 'tenant-domain-edit-brand') {
      state.view = 'tenant-personalization';
      return await renderView();
    }
    if (action === 'tenant-domain-copy') {
      await navigator.clipboard.writeText(target.dataset.copyValue || '');
      return toast('Registro copiado.');
    }
    if (action === 'tenant-domain-verify') {
      const result = await request('/api/studio/domain/verify', { method: 'POST', body: JSON.stringify({}) });
      const verified = result.domain?.status === 'VERIFIED';
      toast(verified ? 'Domínio validado e ativado.' : result.domain?.last_error || 'O DNS ainda não corresponde ao destino indicado.', !verified);
      return await renderView();
    }
    if (action === 'tenant-branding-use-own') {
      await request('/api/studio/branding/inheritance', { method: 'PUT', body: JSON.stringify({ source_organization_id: null }) });
      toast('A identidade visual própria da empresa foi reativada.');
      return await refreshTenantPersonalizationView();
    }
    if (action.startsWith('tenant-branding-')) {
      const kind = target.dataset.kind;
      const endpoint = action === 'tenant-branding-save' ? `/api/studio/branding/${kind}/save` : action === 'tenant-branding-remove-background' ? `/api/studio/branding/${kind}/remove-background` : `/api/studio/branding/${kind}/use-original`;
      await request(endpoint, { method: 'POST', body: action === 'tenant-branding-save' ? JSON.stringify({ variant: target.dataset.variant || 'ORIGINAL' }) : undefined }); toast('Logo atualizada.'); return await refreshTenantPersonalizationView();
    }
    if (action === 'tenant-background-save') {
      target.disabled = true; const values = tenantBackgroundFormValues();
      if (tenantBackgroundPendingFile) { const form = new FormData(); form.append('file', tenantBackgroundPendingFile); form.append('mode', values.mode); const response = await fetch('/api/studio/branding/login-background', { method: 'POST', body: form, credentials: 'same-origin', headers: tabRequestHeaders() }); const body = await response.json().catch(() => ({})); if (!response.ok || body.success === false) throw new Error(body.message || 'Falha ao salvar a imagem de fundo.'); }
      await request('/api/studio/branding/login-background', { method: 'PUT', body: JSON.stringify(values) }); toast('Personalização salva.'); return await refreshTenantPersonalizationView();
    }
  } catch (error) { target.disabled = false; toast(error.message, true); }
});
document.getElementById('content').addEventListener('input', event => {
  const input = event.target.closest('[data-tenant-domain-input], [data-tenant-domain-prefix]');
  if (state.view !== 'domain' || !input || !tenantDomainWizard) return;
  const hostname = input.matches('[data-tenant-domain-prefix]')
    ? (String(input.value || '').trim().toLowerCase() ? `${String(input.value || '').trim().toLowerCase()}.${tenantDomainPlatform}` : '')
    : input.value.trim().toLowerCase().replace(/^https?:\/\//i, '').replace(/\.$/, '');
  tenantDomainWizard.hostname = hostname;
  const preview = document.querySelector('[data-tenant-domain-preview]');
  if (preview) preview.textContent = 'https://' + (hostname || (tenantDomainUsesPlatformSubdomain() ? `painel.${tenantDomainPlatform}` : tenantDomainWizard.domain_type === 'ROOT' ? 'suaempresa.com.br' : 'painel.suaempresa.com.br'));
  const errorNode = document.querySelector('[data-tenant-domain-error]');
  if (errorNode) {
    const error = hostname ? tenantDomainDraftError(hostname, tenantDomainWizard.domain_type) : '';
    errorNode.textContent = error;
    errorNode.hidden = !error;
  }
  scheduleTenantDomainAvailabilityCheck(hostname);
});
document.getElementById('content').addEventListener('change', async event => {
  if (state.view !== 'tenant-personalization') return;
  const sourceSelector = event.target.closest('[data-tenant-branding-source]');
  if (sourceSelector) {
    sourceSelector.disabled = true;
    try {
      await request('/api/studio/branding/inheritance', { method: 'PUT', body: JSON.stringify({ source_organization_id: sourceSelector.value || null }) });
      toast(sourceSelector.value ? 'Herança de identidade visual ativada.' : 'A identidade visual própria foi reativada.');
      await refreshTenantPersonalizationView();
    } catch (error) { sourceSelector.disabled = false; toast(error.message, true); }
    return;
  }
  const logo = event.target.closest('[data-tenant-branding-upload]');
  if (logo?.files?.[0]) { try { const form = new FormData(); form.append('file', logo.files[0]); const response = await fetch(`/api/studio/branding/${logo.dataset.tenantBrandingUpload}`, { method: 'POST', body: form, credentials: 'same-origin', headers: tabRequestHeaders() }); const body = await response.json().catch(() => ({})); if (!response.ok || body.success === false) throw new Error(body.message || 'Falha ao enviar a logo.'); await refreshTenantPersonalizationView(); } catch (error) { toast(error.message, true); } return; }
  const background = event.target.closest('[data-tenant-background-upload]');
  if (background?.files?.[0]) { stageTenantBackgroundFile(background.files[0]); background.value = ''; }
});
document.getElementById('content').addEventListener('input', event => {
  if (state.view !== 'tenant-personalization' || !event.target.closest('[data-tenant-background-card]')) return;
  const primary = event.target.closest('[data-tenant-primary-color]'); const primaryHex = event.target.closest('[data-tenant-primary-hex]');
  if (primary || primaryHex) { const value = (primary ? primary.value : primaryHex.value).trim().toUpperCase(); if (/^#[0-9A-F]{6}$/.test(value)) { document.querySelector('[data-tenant-primary-color]').value = value; document.querySelector('[data-tenant-primary-hex]').value = value; markTenantBackgroundDirty(); } return; }
  markTenantBackgroundDirty(); syncTenantBackgroundPreview();
});

// The White Label renderer is wrapped by the build/progress enhancements above.
// Rewrite only the generated links for the tenant route; Super Admin markup is untouched.
queueMicrotask(() => {
const baseWhiteLabelRenderer = loadWhiteLabelView;
  loadWhiteLabelView = async function tenantWhiteLabelRenderer() {
    const html = await baseWhiteLabelRenderer();
    if (!canAccessTenantCustomApp()) return html;
    const organizationRoute = `/api/admin/organizations/${whiteLabelOrganizationId()}/white-label`;
    return html.split(organizationRoute).join('/api/studio/white-label').replace(/\/api\/admin\/organizations\/[^/]+\/android-builds/g, '/api/studio/android-builds').split('/api/admin/android-builds').join('/api/studio/android-builds');
  };
});

function tenantNewsEnabled() { return state.user?.role === 'TENANT_ADMIN' && state.user.organizationRole === 'ADMIN' && state.user.organizationType === 'CUSTOMER'; }
function newsViewShellMarkup() {
  return '<div class="view-header news-view-header"><div><h2>Notícias</h2><p>Escolha um template, personalize o conteúdo e adicione à playlist.</p></div><div class="view-actions news-view-actions"><form class="news-search-form" data-news-search-form><label><span>Buscar notícia</span><input type="search" data-news-search placeholder="Nome ou canal" aria-label="Buscar por nome da notícia ou canal"></label></form><button class="btn btn-primary" data-action="news-create">' + icon('plus') + '<span>Nova notícia</span></button></div></div><div data-news-view class="news-view"><div class="panel"><div class="empty">Carregando templates…</div></div></div>';
}
function externalContentShellMarkup() {
  return '<div class="view-header"><div><h2>Informações externas</h2><p>Cadastre os RSS que alimentarão os templates de notícias.</p></div><div class="view-actions"><button class="btn btn-primary" data-action="external-source-new">' + icon('rss') + '<span>Adicionar fonte e referência</span></button></div></div><div data-external-content-view class="external-content-view"><div class="panel"><div class="empty">Carregando informações externas…</div></div></div>';
}
const baseLoadProgrammingPlaceholderWithNews = loadProgrammingPlaceholder;
loadProgrammingPlaceholder = function loadProgrammingPlaceholderWithNews(section) {
  if (section === 'news' && tenantNewsEnabled()) return newsViewShellMarkup();
  if (section === 'external' && tenantNewsEnabled()) return externalContentShellMarkup();
  return baseLoadProgrammingPlaceholderWithNews(section);
};
const basePlaylistContextualSourceMarkupWithNews = playlistContextualSourceMarkup;
playlistContextualSourceMarkup = function playlistContextualSourceMarkupWithNews(source) {
  if (source !== 'news') return basePlaylistContextualSourceMarkupWithNews(source);
  return '<div class="playlist-context-source" data-playlist-context-source="news" data-news-playlist-source><div class="playlist-source-heading"><div><h3>Notícias</h3><small>Crie ou selecione uma notícia para adicionar à playlist.</small></div><div class="news-context-actions"><form class="news-search-form" data-news-search-form><label><span>Buscar notícia</span><input type="search" data-news-search placeholder="Nome ou canal" aria-label="Buscar notícias por nome ou canal"></label></form><button class="btn btn-secondary news-context-create" type="button" data-action="news-create">' + icon('plus') + '<span>Nova notícia</span></button></div></div><div data-news-source-body class="news-source-body"><div class="empty">Carregando notícias…</div></div></div>';
};
const baseRenderNavWithExternalContent = renderNav;
renderNav = function renderNavWithExternalContent() {
  baseRenderNavWithExternalContent();
  if (state.programmingExpanded || state.contentsExpanded) window.requestAnimationFrame(() => preloadProgrammingData(state.playlistId || state.lastPlaylistId || ''));
};
const baseSetHeaderWithExternalContent = setHeader;
setHeader = function setHeaderWithExternalContent() {
  baseSetHeaderWithExternalContent();
  if (state.view === 'playlists' && state.playlistSection === 'external') {
    document.getElementById('pageTitle').textContent = 'Informações externas';
    document.getElementById('pageSubtitle').textContent = 'Fontes RSS para alimentar as notícias';
  }
};

function newsAssetById(assets, assetId) { return (assets || []).find((asset) => asset.id === assetId) || null; }
function newsTemplatePreviewMarkup(template, compact = false) {
  const vertical = String(template?.orientation || '').toLowerCase() === 'vertical' || /-vertical$/i.test(String(template?.key || ''));
  const family = newsTemplateFamily(template?.key);
  const className = (compact ? 'news-template-preview compact' : 'news-template-preview') + (vertical ? ' news-template-preview-vertical' : '') + (family !== 'standard' ? ' news-template-family-' + family : '');
  const accent = template?.defaultAccent || ({ editorial: '#70B300', breaking: '#E05252', clean: '#3C9BDE', amber: '#E5A83B' }[template?.key] || '#70B300');
  const logoLabel = family === 'auto-sport' ? 'AUTO<br>ESPORTE' : family === 'veja' ? 'veja' : 'LOGO';
  return '<div class="' + className + '" data-news-template-key="' + escapeHtml(template?.key || 'editorial') + '" style="--news-accent:' + escapeHtml(accent) + '"><div class="news-template-art"><span class="news-template-bar"></span><span class="news-template-rail"><span class="news-template-globe"><i></i><b></b></span><span class="news-template-date"><b>JAN</b><b>30</b></span></span><span class="news-template-logo">' + logoLabel + '</span><span class="news-template-source">' + (family === 'auto-sport' ? 'AUTOS' : family === 'veja' ? 'Publicado em' : 'FONTE') + '</span><strong>Notícia em<br>destaque</strong><small>Imagem e título do RSS</small><span class="news-template-qr"><em>SAIBA MAIS</em><i></i></span></div></div>';
}
function newsTitleScale() {
  // O tamanho solicitado pelo usuário deve ser preservado. O ajuste real é
  // feito depois que o preview é renderizado, medindo o espaço disponível.
  return 1;
}
function newsTemplateFamily(templateKey) {
  const baseKey = String(templateKey || '').replace(/-vertical$/i, '');
  return ['auto-sport', 'veja'].includes(baseKey) ? baseKey : 'standard';
}
function newsLayoutFromValue(value) {
  let candidate = value;
  if (typeof candidate === 'string') {
    try { candidate = JSON.parse(candidate); } catch (_) { candidate = null; }
  }
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return {};
  const layout = {};
  ['title', 'source', 'qr', 'logo', 'globe', 'phone', 'sport', 'date', 'accent'].forEach((key) => {
    const position = candidate[key];
    if (!position || typeof position !== 'object') return;
    const x = Number(position.x), y = Number(position.y), width = Number(position.width), scale = Number(position.scale);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    layout[key] = { x: Math.max(0, Math.min(100, x)), y: Math.max(0, Math.min(100, y)) };
    // Título e fonte permanecem fluidos. Elementos gráficos e a data têm
    // largura própria para permitir o redimensionamento pelas alças.
    if (['qr', 'logo', 'globe', 'phone', 'sport', 'date'].includes(key) && Number.isFinite(width) && width > 0) layout[key].width = Math.max(1, Math.min(100, width));
    if (['title', 'source'].includes(key) && Number.isFinite(scale) && scale > 0) layout[key].scale = Math.max(.35, Math.min(2.5, scale));
    if (position.hidden === true) layout[key].hidden = true;
  });
  Object.keys(candidate).filter((key) => /^textBox[1-9][0-9]*$/.test(key)).slice(0, 12).forEach((key) => {
    const box = candidate[key];
    if (!box || typeof box !== 'object') return;
    const x = Number(box.x), y = Number(box.y), width = Number(box.width), scale = Number(box.scale);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    layout[key] = {
      x: Math.max(0, Math.min(100, x)),
      y: Math.max(0, Math.min(100, y)),
      width: Number.isFinite(width) && width > 0 ? Math.max(4, Math.min(90, width)) : 28,
      scale: Number.isFinite(scale) && scale > 0 ? Math.max(.35, Math.min(2.5, scale)) : 1,
      text: String(box.text || '').slice(0, 240),
      binding: ['free', 'source', 'title', 'subtitle'].includes(box.binding) ? box.binding : 'free',
      ...(box.hidden === true ? { hidden: true } : {})
    };
  });
  return layout;
}
function newsMovableStyle(key, layout) {
  const position = layout?.[key];
  if (!position) return '';
  const x = Number(position.x).toFixed(3);
  const width = (['qr', 'logo', 'globe', 'phone', 'sport', 'date', 'accent'].includes(key) || /^textBox[1-9][0-9]*$/.test(key)) && Number.isFinite(Number(position.width)) ? `width:${Number(position.width).toFixed(3)}%;` : '';
  const height = key === 'logo' && Number.isFinite(Number(position.width)) ? `height:${Number(position.width).toFixed(3)}%;` : '';
  const dateScale = key === 'date' && Number.isFinite(Number(position.width)) ? `--news-date-scale:${(Number(position.width) / 6.4).toFixed(3)};` : '';
  const textScale = (['title', 'source'].includes(key) || /^textBox[1-9][0-9]*$/.test(key)) && Number.isFinite(Number(position.scale)) ? `--news-element-scale:${Math.max(.35, Math.min(2.5, Number(position.scale))).toFixed(3)};` : '';
  return `left:${x}%;top:${Number(position.y).toFixed(3)}%;right:auto;bottom:auto;--news-position-x:${x}%;${textScale}${width}${height}${dateScale}`;
}
function newsPreviewMarkup(config, assets, compact = false) {
  const logo = newsAssetById(assets, config.logoAssetId || config.logo_asset_id);
  const templateKey = String(config.templateKey || config.template_key || 'editorial');
  const vertical = /-vertical$/i.test(templateKey);
  const family = newsTemplateFamily(templateKey);
  const renderWidth = vertical ? 720 : 1280;
  const accent = /^#[0-9a-f]{6}$/i.test(String(config.accentColor || config.accent_color || '')) ? String(config.accentColor || config.accent_color) : '#70B300';
  const textColor = /^#[0-9a-f]{6}$/i.test(String(config.textColor || config.text_color || '')) ? String(config.textColor || config.text_color) : '#FFFFFF';
  const titleColor = /^#[0-9a-f]{6}$/i.test(String(config.titleColor || config.title_color || '')) ? String(config.titleColor || config.title_color) : textColor;
  const sourceColor = /^#[0-9a-f]{6}$/i.test(String(config.sourceColor || config.source_color || '')) ? String(config.sourceColor || config.source_color) : textColor;
  const allowedFonts = ['Arial', 'Roboto', 'Georgia', 'Trebuchet MS', 'Verdana'];
  const fontFamily = allowedFonts.includes(String(config.fontFamily || config.font_family || '')) ? String(config.fontFamily || config.font_family) : 'Arial';
  const title = escapeHtml(config.title || config.rssTitle || config.rss_title || 'Título da notícia');
  const subtitleValue = String(config.subtitle || '').trim();
  const subtitle = subtitleValue ? '<small>' + escapeHtml(subtitleValue) + '</small>' : '';
  const source = escapeHtml(config.sourceName || config.source_name || 'Fonte externa');
  const rssImageUrl = config.rssImageUrl || config.rss_image_url || '';
  const backgroundMarkup = rssImageUrl ? '<img src="' + escapeHtml(tabUrl(rssImageUrl)) + '" alt="" aria-hidden="true" loading="eager" fetchpriority="high" decoding="async">' : '';
  const logoPreviewUrl = config.logoPreviewUrl || config.logo_preview_url || '';
  const fontSizeValue = Number(config.fontSize || config.font_size || 38);
  const fontSize = Number.isInteger(fontSizeValue) && fontSizeValue >= 24 && fontSizeValue <= 56 ? fontSizeValue : 38;
  const titleScale = newsTitleScale(config.title || config.rssTitle || config.rss_title || '', fontSize);
  const sourceFontSizeValue = Number(config.sourceFontSize || config.source_font_size || 15);
  const sourceFontSize = Number.isInteger(sourceFontSizeValue) && sourceFontSizeValue >= 8 && sourceFontSizeValue <= 30 ? sourceFontSizeValue : 15;
  const logoSizeValue = Number(config.logoSize || config.logo_size || 48);
  const logoSize = Number.isInteger(logoSizeValue) && logoSizeValue >= 32 && logoSizeValue <= 112 ? logoSizeValue : 48;
  const layout = newsLayoutFromValue(config.layout || config.news_layout);
  const manualSourceScale = Number.isFinite(Number(layout?.source?.scale)) ? Math.max(.35, Math.min(2.5, Number(layout.source.scale))) : 1;
  const proportionalScale = Math.max(.5, Math.min(2.5, (sourceFontSize / 15) * manualSourceScale));
  const legacyQrSize = Number.isFinite(Number(layout?.qr?.width)) ? Math.round(Number(layout.qr.width) / 100 * renderWidth) : 138;
  const qrSizeValue = Number(config.qrSize || config.qr_size || legacyQrSize);
  const qrSize = Number.isInteger(qrSizeValue) && qrSizeValue >= 64 && qrSizeValue <= 240 ? qrSizeValue : 138;
  // O QR Code tem escala própria: mudar a fonte/título não deve alterar seus pixels.
  const effectiveQrSize = Math.max(64, Math.min(240, Math.round(Number.isFinite(Number(layout?.qr?.width)) ? Number(layout.qr.width) / 100 * renderWidth : qrSize)));
  // Depois que o QR Code é redimensionado pela alça, a largura salva no
  // layout passa a ser a fonte da verdade do preview.
  const previewLayout = layout;
  const logoMarkup = logoPreviewUrl ? '<img src="' + escapeHtml(tabUrl(logoPreviewUrl)) + '" alt="Logo selecionada">' : logo ? '<img src="' + escapeHtml(tabUrl(logo.url)) + '" alt="Logo selecionada">' : '';
  const configuredDate = config.previewDate || config.preview_date || '';
  const parsedDate = configuredDate ? new Date(configuredDate) : null;
  const safeDate = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : new Date(), months = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  const dateMarkup = layout.date?.hidden ? '' : '<div class="news-preview-date news-preview-movable" data-news-movable="date" style="' + escapeHtml(newsMovableStyle('date', layout)) + '"><span class="news-preview-date-month">' + months[safeDate.getMonth()] + '</span><strong class="news-preview-date-day">' + String(safeDate.getDate()).padStart(2, '0') + '</strong></div>';
  const qrCodeUrl = config.rssQrCodeDataUrl || config.rss_qr_code_data_url || '';
  const qrMarkup = qrCodeUrl && !layout.qr?.hidden ? '<div class="news-preview-qr news-preview-movable" data-news-movable="qr" style="' + escapeHtml(newsMovableStyle('qr', previewLayout) + 'width:' + (effectiveQrSize / renderWidth * 100).toFixed(3) + '%;') + '"><span>SAIBA MAIS</span><img src="' + escapeHtml(qrCodeUrl) + '" alt="QR Code para abrir a notícia"></div>' : '';
  const globeMarkup = layout.globe?.hidden ? '' : '<div class="news-preview-globe news-preview-movable" data-news-movable="globe" style="' + escapeHtml(newsMovableStyle('globe', layout)) + '" aria-hidden="true"><span></span><i></i><b></b></div>';
  const extraElementMarkup = ['phone', 'sport'].map((key) => {
    if (!layout[key] || layout[key].hidden) return '';
    const glyph = key === 'phone' ? '☎' : '⚽';
    const label = key === 'phone' ? 'Telefone' : 'Esporte';
    return '<div class="news-preview-element news-preview-' + key + ' news-preview-movable" data-news-movable="' + key + '" style="' + escapeHtml(newsMovableStyle(key, layout)) + '" aria-label="' + label + '">' + glyph + '</div>';
  }).join('');
  const textBoxMarkup = Object.keys(layout).filter((key) => /^textBox[1-9][0-9]*$/.test(key) && !layout[key]?.hidden).map((key) => {
    const box = layout[key];
    const binding = box.binding || 'free';
    const value = binding === 'source' ? 'Fonte: ' + source : binding === 'title' ? String(config.title || config.rssTitle || config.rss_title || 'Título da notícia') : binding === 'subtitle' ? (subtitleValue || String(config.title || config.rssTitle || config.rss_title || 'Título da notícia')) : (box.text || 'Caixa de texto');
    return '<div class="news-preview-text-box news-preview-movable" data-news-movable="' + escapeHtml(key) + '" style="' + escapeHtml(newsMovableStyle(key, layout)) + '" data-news-text-binding="' + escapeHtml(binding) + '">' + escapeHtml(value) + '</div>';
  }).join('');
  const className = (compact ? 'news-composer-preview compact' : 'news-composer-preview') + (vertical ? ' news-composer-preview-vertical' : '') + (family !== 'standard' ? ' news-template-family-' + family : '');
  const qrLabelSize = (effectiveQrSize / renderWidth * 100 * .087).toFixed(4);
  if (family !== 'standard') {
    const specialBrand = family === 'auto-sport' ? '<div class="news-special-brand news-special-brand-auto" aria-hidden="true"><strong>AUTO</strong><span>ESPORTE</span></div>' : '<div class="news-special-brand news-special-brand-veja" aria-hidden="true">veja</div>';
    const specialLogo = logoMarkup && !layout.logo?.hidden ? '<div class="news-preview-logo news-preview-movable" data-news-movable="logo" style="' + escapeHtml(newsMovableStyle('logo', layout)) + '">' + logoMarkup + '</div>' : (!layout.logo?.hidden ? specialBrand : '');
    const specialCategory = family === 'auto-sport' && !layout.source?.hidden ? '<span class="news-special-category news-preview-source news-preview-movable" data-news-movable="source" style="' + escapeHtml(newsMovableStyle('source', layout)) + '">' + source + '</span>' : '';
    const published = 'Publicado em: ' + safeDate.toLocaleString('pt-BR', { hour12: false }).replace(',', '');
    const publishedMarkup = family === 'veja' && !layout.source?.hidden ? '<span class="news-special-published">' + escapeHtml(published) + '</span>' : '';
    const specialBand = family === 'auto-sport' ? '<div class="news-special-band"></div><div class="news-special-accent"></div>' : '<div class="news-special-band news-special-band-veja"></div><div class="news-special-pink-line"></div>';
    return '<div class="' + className + '" style="--news-accent:' + escapeHtml(accent) + ';--news-text:' + escapeHtml(textColor) + ';--news-title-color:' + escapeHtml(titleColor) + ';--news-source-color:' + escapeHtml(sourceColor) + ';--news-font:' + escapeHtml(fontFamily) + ';--news-title-size:' + (fontSize / renderWidth * 100 * titleScale * proportionalScale).toFixed(4) + 'cqw;--news-title-scale:' + titleScale.toFixed(3) + ';--news-source-size:' + (sourceFontSize / renderWidth * 100).toFixed(4) + 'cqw;--news-logo-size:' + (logoSize / renderWidth * 100).toFixed(2) + '%;--news-qr-size:' + (effectiveQrSize / renderWidth * 100).toFixed(3) + '%;--news-qr-label-size:' + qrLabelSize + 'cqw"><div class="news-preview-background">' + backgroundMarkup + '</div><div class="news-preview-shade"></div>' + specialBand + '<div class="news-alignment-guides" aria-hidden="true"><span class="news-alignment-guide news-alignment-guide-vertical" data-news-guide-vertical></span><span class="news-alignment-guide news-alignment-guide-horizontal" data-news-guide-horizontal></span></div>' + specialLogo + '<div class="news-preview-copy">' + specialCategory + '<strong class="news-preview-title news-preview-movable" data-news-movable="title" style="' + escapeHtml(newsMovableStyle('title', layout)) + '">' + title + '</strong>' + publishedMarkup + '</div>' + textBoxMarkup + qrMarkup + '<div class="news-selection-overlay" data-news-selection-overlay hidden><button type="button" class="news-selection-delete" data-news-delete title="Excluir elemento" aria-label="Excluir elemento">' + icon('trash') + '</button><span class="news-selection-resize news-selection-resize-nw" data-news-resize data-news-resize-corner="nw" title="Redimensionar pelo canto superior esquerdo"></span><span class="news-selection-resize news-selection-resize-ne" data-news-resize data-news-resize-corner="ne" title="Redimensionar pelo canto superior direito"></span><span class="news-selection-resize news-selection-resize-sw" data-news-resize data-news-resize-corner="sw" title="Redimensionar pelo canto inferior esquerdo"></span><span class="news-selection-resize news-selection-resize-se" data-news-resize data-news-resize-corner="se" title="Redimensionar pelo canto inferior direito"></span></div></div>';
  }
  return '<div class="' + className + '" style="--news-accent:' + escapeHtml(accent) + ';--news-text:' + escapeHtml(textColor) + ';--news-title-color:' + escapeHtml(titleColor) + ';--news-source-color:' + escapeHtml(sourceColor) + ';--news-font:' + escapeHtml(fontFamily) + ';--news-title-size:' + (fontSize / renderWidth * 100 * titleScale * proportionalScale).toFixed(4) + 'cqw;--news-title-scale:' + titleScale.toFixed(3) + ';--news-source-size:' + (sourceFontSize / renderWidth * 100).toFixed(4) + 'cqw;--news-logo-size:' + (logoSize / renderWidth * 100).toFixed(2) + '%;--news-qr-size:' + (effectiveQrSize / renderWidth * 100).toFixed(3) + '%;--news-qr-label-size:' + qrLabelSize + 'cqw"><div class="news-preview-background">' + backgroundMarkup + '</div><div class="news-preview-shade"></div><div class="news-alignment-guides" aria-hidden="true"><span class="news-alignment-guide news-alignment-guide-vertical" data-news-guide-vertical></span><span class="news-alignment-guide news-alignment-guide-horizontal" data-news-guide-horizontal></span></div><div class="news-preview-accent news-preview-movable" data-news-movable="accent" style="' + escapeHtml(newsMovableStyle('accent', layout)) + '" aria-label="Faixa de destaque"></div><div class="news-preview-rail"></div>' + globeMarkup + extraElementMarkup + dateMarkup + (logoMarkup && !layout.logo?.hidden ? '<div class="news-preview-logo news-preview-movable" data-news-movable="logo" style="' + escapeHtml(newsMovableStyle('logo', layout)) + '">' + logoMarkup + '</div>' : '') + '<div class="news-preview-copy"><span class="news-preview-source news-preview-movable" data-news-movable="source" style="' + escapeHtml(newsMovableStyle('source', layout)) + '">Fonte: ' + source + '</span><strong class="news-preview-title news-preview-movable" data-news-movable="title" style="' + escapeHtml(newsMovableStyle('title', layout)) + '">' + title + '</strong>' + subtitle + '</div>' + textBoxMarkup + qrMarkup + '<div class="news-selection-overlay" data-news-selection-overlay hidden><button type="button" class="news-selection-delete" data-news-delete title="Excluir elemento" aria-label="Excluir elemento">' + icon('trash') + '</button><span class="news-selection-resize news-selection-resize-nw" data-news-resize data-news-resize-corner="nw" title="Redimensionar pelo canto superior esquerdo"></span><span class="news-selection-resize news-selection-resize-ne" data-news-resize data-news-resize-corner="ne" title="Redimensionar pelo canto superior direito"></span><span class="news-selection-resize news-selection-resize-sw" data-news-resize data-news-resize-corner="sw" title="Redimensionar pelo canto inferior esquerdo"></span><span class="news-selection-resize news-selection-resize-se" data-news-resize data-news-resize-corner="se" title="Redimensionar pelo canto inferior direito"></span></div></div>';
}
function fitNewsPreviewTitle(canvas) {
  if (!canvas || canvas.dataset.newsTitleFitBound === 'true') return;
  canvas.dataset.newsTitleFitBound = 'true';
  const fit = () => {
    if (!document.body.contains(canvas)) return;
    const title = canvas.querySelector('.news-preview-title');
    const source = canvas.querySelector('.news-preview-source');
    if (!title && !source) return;
    title?.style.setProperty('--news-title-fit-scale', '1');
    source?.style.setProperty('--news-source-fit-scale', '1');
    const canvasRect = canvas.getBoundingClientRect();
    if (!canvasRect.width || !canvasRect.height) return;
    const safe = {
      left: canvasRect.left + canvasRect.width * .01,
      right: canvasRect.right - canvasRect.width * .01,
      top: canvasRect.top + canvasRect.height * .01,
      bottom: canvasRect.bottom - canvasRect.height * .025
    };
    const fits = (element) => {
      if (!element) return true;
      const rect = element.getBoundingClientRect();
      return rect.left >= safe.left && rect.right <= safe.right && rect.top >= safe.top && rect.bottom <= safe.bottom;
    };
    const fitElement = (element, property, minScale) => {
      if (!element) return;
      let scale = 1;
      while (!fits(element) && scale > minScale) {
        scale = Math.max(minScale, scale - .025);
        element.style.setProperty(property, scale.toFixed(3));
      }
      element.style.setProperty(property, scale.toFixed(3));
    };
    fitElement(title, '--news-title-fit-scale', .36);
    fitElement(source, '--news-source-fit-scale', .5);
  };
  window.requestAnimationFrame(fit);
  if (typeof ResizeObserver === 'function') {
    let observer;
    observer = new ResizeObserver(() => { if (!document.body.contains(canvas)) return observer.disconnect(); window.requestAnimationFrame(fit); });
    observer.observe(canvas);
  }
}
const NEWS_RSS_PREVIEW_INTERVAL_MS = 5000;
let newsRssPreviewTimer = null;
function clearNewsRssPreviewTimer() { if (newsRssPreviewTimer) { clearInterval(newsRssPreviewTimer); newsRssPreviewTimer = null; } }
function newsSavedLayout(item) {
  return newsLayoutFromValue(item?.layout || item?.news_layout || item?.config?.layout || {});
}
function newsTemplateKeyFromItem(item) {
  let config = item?.config;
  if (typeof config === 'string') {
    try { config = JSON.parse(config); } catch (_) { config = {}; }
  }
  return String(item?.template_key || item?.templateKey || config?.templateKey || config?.template_key || 'editorial');
}
function newsRssPreviewConfig(item, entry, content) {
  const articleUrl = entry?.articleUrl || content?.articleUrl || item.rss_article_url || '';
  const itemQrCode = entry?.qrCodeDataUrl || '';
  const fallbackQrCode = !entry?.articleUrl || entry.articleUrl === content?.articleUrl ? (content?.qrCodeDataUrl || '') : '';
  return {
    title: entry?.title || item.title || item.name || 'Notícia do RSS',
    sourceName: item.source_name || 'Fonte externa',
    logoAssetId: item.logo_asset_id,
    rssImageUrl: entry?.previewImageUrl || entry?.previewImageDataUrl || entry?.imageUrl || item.rss_image_url || '',
    rssArticleUrl: articleUrl,
    rssQrCodeDataUrl: itemQrCode || fallbackQrCode,
    newsDate: item.news_date,
    accentColor: item.accent_color,
    textColor: item.text_color,
    fontFamily: item.font_family,
    fontSize: item.font_size,
    sourceFontSize: item.source_font_size,
    titleColor: item.title_color,
    sourceColor: item.source_color,
    logoSize: item.logo_size,
    qrSize: item.qr_size,
    templateKey: newsTemplateKeyFromItem(item),
    layout: newsSavedLayout(item)
  };
}
function newsRssPreviewEntries(item, content) {
  const entries = (content?.items || []).filter((entry) => entry?.title || entry?.previewImageUrl || entry?.imageUrl);
  return entries.length ? entries : [{ title: item.title || item.name || 'Notícia do RSS', previewImageUrl: item.rss_image_url || '', articleUrl: item.rss_article_url || '' }];
}
async function openNewsRssPreview(newsId) {
  clearNewsRssPreviewTimer();
  const root = document.getElementById('modalRoot');
  root.innerHTML = '<div class="modal-backdrop news-rss-preview-backdrop"><section class="modal news-rss-preview-modal" role="dialog" aria-modal="true" aria-labelledby="newsRssPreviewTitle"><div class="modal-header"><div><h3 id="newsRssPreviewTitle">Pré-visualização do RSS</h3><small class="muted-copy">As publicações alternam a cada 5 segundos.</small></div><button class="btn btn-ghost icon-btn" type="button" title="Fechar" aria-label="Fechar" data-news-rss-preview-close>' + icon('close') + '</button></div><div class="modal-body"><div class="news-rss-preview-loading"><strong>Consultando o RSS…</strong><span>Carregando as publicações para a pré-visualização.</span></div></div></section></div>';
  const backdrop = root.querySelector('.news-rss-preview-backdrop');
  const close = () => { clearNewsRssPreviewTimer(); document.removeEventListener('keydown', onKeydown); root.innerHTML = ''; };
  const onKeydown = (event) => { if (event.key === 'Escape') close(); };
  backdrop.querySelector('[data-news-rss-preview-close]')?.addEventListener('click', close);
  backdrop.addEventListener('click', (event) => { if (event.target === backdrop) close(); });
  document.addEventListener('keydown', onKeydown);
  try {
    const data = await request('/api/org/news?summary=1');
    const item = (data.news || []).find((entry) => entry.id === newsId);
    if (!item) throw new Error('Notícia não encontrada.');
    const content = item.source_id ? await request('/api/org/external-content/sources/' + encodeURIComponent(item.source_id) + '/preview?rotate=1&quality=full') : { content: { items: [] } };
    const rssContent = content.content || {};
    const entries = newsRssPreviewEntries(item, rssContent);
    const assets = data.assets || [];
    const body = backdrop.querySelector('.modal-body');
    if (!body) return;
    body.innerHTML = '<div class="news-rss-preview-rotation" data-news-rss-preview-rotation><div class="news-rss-preview-stage" data-news-rss-preview-stage></div><div class="news-rss-preview-status"><strong>' + escapeHtml(item.name || item.title || 'Notícia') + '</strong><span data-news-rss-preview-counter></span></div></div>';
    const stage = body.querySelector('[data-news-rss-preview-stage]');
    const counter = body.querySelector('[data-news-rss-preview-counter]');
    let index = 0;
    const renderEntry = () => {
      const entry = entries[index % entries.length];
      stage.innerHTML = newsPreviewMarkup(newsRssPreviewConfig(item, entry, rssContent), assets);
      fitNewsPreviewTitle(stage.querySelector('.news-composer-preview'));
      if (counter) counter.textContent = `${(index % entries.length) + 1} de ${entries.length} · ${entry.title || 'Publicação do RSS'}`;
    };
    renderEntry();
    if (entries.length > 1) newsRssPreviewTimer = setInterval(() => { if (!document.body.contains(backdrop)) { clearNewsRssPreviewTimer(); document.removeEventListener('keydown', onKeydown); return; } index += 1; renderEntry(); }, NEWS_RSS_PREVIEW_INTERVAL_MS);
  } catch (error) {
    const body = backdrop.querySelector('.modal-body');
    if (body) body.innerHTML = '<div class="news-rss-preview-loading"><strong>Não foi possível carregar o RSS.</strong><span>' + escapeHtml(error.message || 'Tente novamente.') + '</span></div>';
  }
}
async function openConfiguredNewsPreview(newsId) {
  const root = document.getElementById('modalRoot');
  root.innerHTML = '<div class="modal-backdrop news-rss-preview-backdrop"><section class="modal news-rss-preview-modal" role="dialog" aria-modal="true"><div class="modal-header"><h3>Pré-visualização da notícia</h3><button class="btn btn-ghost icon-btn" type="button" data-news-rss-preview-close aria-label="Fechar">' + icon('close') + '</button></div><div class="modal-body"><div class="news-rss-preview-loading"><strong>Carregando configuração…</strong></div></div></section></div>';
  const backdrop = root.querySelector('.news-rss-preview-backdrop');
  const close = () => { root.innerHTML = ''; };
  backdrop.querySelector('[data-news-rss-preview-close]')?.addEventListener('click', close);
  backdrop.addEventListener('click', (event) => { if (event.target === backdrop) close(); });
  try {
    const data = await request('/api/org/news?summary=1');
    const item = (data.news || []).find((entry) => entry.id === newsId);
    if (!item) throw new Error('Notícia não encontrada.');
    const assets = data.assets || [];
    const content = item.source_id ? (await request('/api/org/external-content/sources/' + encodeURIComponent(item.source_id) + '/preview?firstOnly=1&quality=full')).content || {} : {};
    const config = newsRssPreviewConfig(item, { title: content.title || item.title || item.name, previewImageUrl: content.previewImageUrl || item.rss_image_url || '', articleUrl: content.articleUrl || item.rss_article_url || '', qrCodeDataUrl: content.qrCodeDataUrl || '' }, content);
    config.previewDate = item.news_date || '';
    const body = backdrop.querySelector('.modal-body');
    body.innerHTML = '<div class="news-rss-preview-rotation"><div class="news-rss-preview-stage" data-news-configured-stage></div></div>';
    const stage = body.querySelector('[data-news-configured-stage]');
    stage.innerHTML = newsPreviewMarkup(config, assets);
    fitNewsPreviewTitle(stage.querySelector('.news-composer-preview'));
  } catch (error) {
    const body = backdrop.querySelector('.modal-body');
    if (body) body.innerHTML = '<div class="news-rss-preview-loading"><strong>Não foi possível carregar a notícia.</strong><span>' + escapeHtml(error.message || 'Tente novamente.') + '</span></div>';
  }
}
function newsTemplateCards(templates) {
  return (templates || []).map((template) => '<article class="news-template-card"><div class="news-template-card-preview">' + newsTemplatePreviewMarkup(template) + '</div><div class="news-template-card-body"><div><h3>' + escapeHtml(template.name) + '</h3><p>' + escapeHtml(template.description) + '</p></div><button class="btn btn-primary" data-action="news-use-template" data-template-key="' + escapeHtml(template.key) + '">' + icon('edit') + '<span>Usar template</span></button></div></article>').join('');
}
function newsTemplatePickerMarkup(data, selectedKey = 'editorial') {
  const templates = data.templates || [];
  const selected = templates.some((template) => template.key === selectedKey) ? selectedKey : templates[0]?.key || 'editorial';
  return '<div class="news-template-picker" data-news-template-picker><input type="hidden" name="wizardStep" value="template"><input type="hidden" name="templateKey" value="' + escapeHtml(selected) + '"><p class="news-wizard-intro">Selecione o modelo que será usado na sua notícia.</p><div class="news-template-picker-grid">' + templates.map((template) => '<button type="button" class="news-template-option ' + (template.key === selected ? 'is-selected' : '') + '" data-news-template-option data-template-key="' + escapeHtml(template.key) + '" aria-pressed="' + (template.key === selected ? 'true' : 'false') + '"><span class="news-template-option-preview">' + newsTemplatePreviewMarkup(template, true) + '</span><span class="news-template-option-copy"><strong>' + escapeHtml(template.name) + '</strong><small>' + escapeHtml(template.description) + '</small></span><span class="news-template-option-check">' + icon('check') + '</span></button>').join('') + '</div></div>';
}
function newsCardMarkup(item, context = false) {
  const previewUrl = item.preview_url ? tabUrl(item.preview_url) : '';
  const cardImageUrl = previewUrl || (item.rss_image_url ? tabUrl(item.rss_image_url) : '');
  const cardImage = cardImageUrl ? '<img src="' + escapeHtml(cardImageUrl) + '" alt="Imagem da notícia" loading="lazy" decoding="async">' : '<span class="news-card-preview-missing">Imagem da notícia indisponível</span>';
  const previewAction = ' title="Visualizar notícia configurada" aria-label="Visualizar notícia configurada" data-action="news-preview" data-news-id="' + escapeHtml(item.id) + '"';
  const templateKey = newsTemplateKeyFromItem(item);
  const previewOrientation = /-vertical$/i.test(templateKey) ? ' news-card-preview-vertical' : '';
  const preview = '<button class="news-card-preview news-card-preview-trigger' + previewOrientation + '" data-news-template-key="' + escapeHtml(templateKey) + '" type="button"' + previewAction + '>' + cardImage + '</button>';
  const editAction = '<button class="btn btn-ghost icon-btn" title="Editar notícia" aria-label="Editar notícia" data-action="news-edit" data-news-id="' + escapeHtml(item.id) + '">' + icon('edit') + '</button>';
  const rssPreviewAction = '<button class="btn btn-ghost icon-btn" title="Pré-visualizar notícias do RSS" aria-label="Pré-visualizar notícias do RSS" data-action="news-rss-preview" data-news-id="' + escapeHtml(item.id) + '">' + icon('eye') + '</button>';
  const deleteAction = '<button class="btn btn-danger icon-btn" title="Excluir notícia" aria-label="Excluir notícia" data-action="news-delete" data-news-id="' + escapeHtml(item.id) + '">' + icon('trash') + '</button>';
  const actions = context ? editAction + rssPreviewAction + deleteAction : editAction + rssPreviewAction + '<button class="btn btn-ghost icon-btn ' + (item.favorite ? 'active' : '') + '" title="Alternar favorito" aria-label="Alternar favorito" data-action="news-toggle-favorite" data-news-id="' + escapeHtml(item.id) + '">' + icon('star') + '</button>' + deleteAction;
  const draggable = context && item.rendered_asset_id ? ' draggable="true" data-playlist-news data-news-id="' + escapeHtml(item.id) + '" data-rendered-asset-id="' + escapeHtml(item.rendered_asset_id) + '" title="Arraste para adicionar à playlist"' : '';
  const actionsMarkup = actions ? '<div class="actions news-card-actions">' + actions + '</div>' : '';
  const metaMarkup = '<div class="news-card-meta-row"><small title="' + escapeHtml(item.source_name || 'Fonte externa') + '">' + escapeHtml(item.source_name || 'Fonte externa') + ' · ' + escapeHtml(String(item.duration_seconds)) + ' s</small>' + actionsMarkup + '</div>';
  const name = item.name || item.title || 'Notícia';
  const rssTitle = item.title && item.title !== name ? item.title : '';
  const secondary = rssTitle || item.subtitle || '';
  const secondaryMarkup = secondary ? '<p title="' + escapeHtml(secondary) + '">' + escapeHtml(secondary) + '</p>' : '';
  return '<article class="news-card"' + draggable + '>' + preview + '<div class="news-card-main"><div><h3 title="' + escapeHtml(name) + '">' + escapeHtml(name) + '</h3>' + secondaryMarkup + '</div>' + metaMarkup + '</div></article>';
}
function newsNumberedSort(items) { return [...(items || [])].sort((left, right) => { const leftName = String(left?.name || left?.title || ''), rightName = String(right?.name || right?.title || ''), leftMatch = leftName.match(/(\d+)\s*$/), rightMatch = rightName.match(/(\d+)\s*$/); if (leftMatch && rightMatch && Number(leftMatch[1]) !== Number(rightMatch[1])) return Number(leftMatch[1]) - Number(rightMatch[1]); if (leftMatch && !rightMatch) return -1; if (!leftMatch && rightMatch) return 1; return leftName.localeCompare(rightName, 'pt-BR', { numeric: true, sensitivity: 'base' }); }); }
function newsManagerMarkup(data) {
  const news = newsNumberedSort(data.news), assets = data.assets || [], search = String(data.search || '').trim();
  return '<section class="panel news-templates-panel"><div class="panel-header"><div><h3>Templates disponíveis</h3><small>Escolha um layout pronto para criar uma notícia</small></div></div><div class="news-template-grid">' + newsTemplateCards(data.templates || []) + '</div></section><section class="panel news-items-panel"><div class="panel-header"><div><h3>Minhas notícias</h3><small>' + (search ? 'Resultados para “' + escapeHtml(search) + '”' : 'Conteúdos criados para esta organização') + '</small></div><small>' + news.length + ' ' + (news.length === 1 ? 'notícia' : 'notícias') + '</small></div><div class="news-card-list">' + (news.length ? news.map((item) => newsCardMarkup(item)).join('') : '<div class="empty"><strong>' + (search ? 'Nenhuma notícia encontrada' : 'Nenhuma notícia criada') + '</strong>' + (search ? 'Tente buscar por outro nome ou canal.' : 'Use um template acima para começar.') + '</div>') + '</div></section>';
}
function newsPlaylistSourceMarkup(data) {
  const news = newsNumberedSort(data.news);
  return '<div class="news-card-list news-playlist-card-list">' + (news.length ? news.map((item) => newsCardMarkup(item, true)).join('') : '<div class="empty"><strong>Nenhuma notícia criada</strong>Crie uma notícia para adicioná-la nesta playlist.</div>') + '</div>';
}
function externalReferenceCardMarkup(source) {
  return '<article class="external-folder-card external-reference-card"><div class="external-folder-card-heading"><div><h3>' + icon('folder') + escapeHtml(source.name) + '</h3><small>RSS · referência externa</small></div><div class="actions"><button class="btn btn-ghost icon-btn" title="Visualizar miniaturas do RSS" aria-label="Visualizar miniaturas do RSS" data-action="external-source-preview" data-source-id="' + escapeHtml(source.id) + '" data-source-name="' + escapeHtml(source.name) + '">' + icon('eye') + '</button><button class="btn btn-ghost icon-btn" title="Editar fonte RSS" aria-label="Editar fonte RSS" data-action="external-source-edit" data-source-id="' + escapeHtml(source.id) + '">' + icon('edit') + '</button><button class="btn btn-danger icon-btn" title="Excluir fonte RSS" aria-label="Excluir fonte RSS" data-action="external-source-delete" data-source-id="' + escapeHtml(source.id) + '">' + icon('trash') + '</button></div></div><div class="external-reference-link"><span>Link</span><a href="' + escapeHtml(source.url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(source.url) + '</a></div></article>';
}
function externalRssPreviewMarkup(content, sourceName) {
  const items = (content?.items?.length ? content.items : [content]).filter((item) => item?.imageUrl);
  if (!items.length) return '<div class="external-rss-preview-empty"><div class="empty"><strong>Nenhuma miniatura encontrada</strong><span>O RSS foi consultado, mas não informou imagens nas publicações disponíveis.</span></div></div>';
  const formatDate = (value) => { const dateValue = value ? new Date(value) : null; return dateValue && !Number.isNaN(dateValue.getTime()) ? dateValue.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Data não informada'; };
  const channelUpdatedAt = content?.channelUpdatedAt || content?.updatedAt || content?.updated_at || '';
  return '<div class="external-rss-preview"><div class="external-rss-preview-intro"><strong>' + escapeHtml(sourceName || 'Fonte RSS') + '</strong><span>' + items.length + ' ' + (items.length === 1 ? 'miniatura encontrada' : 'miniaturas encontradas') + ' no RSS.</span>' + (channelUpdatedAt ? '<time class="external-rss-preview-channel-date" datetime="' + escapeHtml(channelUpdatedAt) + '">Canal atualizado em ' + escapeHtml(formatDate(channelUpdatedAt)) + '</time>' : '') + '</div><div class="external-rss-preview-grid">' + items.map((item, index) => { const title = item.title || ('Publicação ' + (index + 1)); const updatedAt = item.updatedAt || item.updated_at || item.publishedAt || item.published_at || channelUpdatedAt; const dateMarkup = updatedAt ? '<time class="external-rss-preview-date" datetime="' + escapeHtml(updatedAt) + '">Atualizado em ' + escapeHtml(formatDate(updatedAt)) + '</time>' : '<span class="external-rss-preview-date">Data não informada no XML</span>'; return '<figure class="external-rss-preview-card"><img src="' + escapeHtml(tabUrl(item.previewImageDataUrl || item.previewImageUrl || item.imageUrl)) + '" alt="Miniatura ' + escapeHtml(title) + '" loading="lazy"' + (index < 2 ? ' fetchpriority="high"' : '') + ' decoding="async"><figcaption><strong>' + escapeHtml(title) + '</strong>' + dateMarkup + '</figcaption></figure>'; }).join('') + '</div></div>';
}
async function openExternalSourcePreview(sourceId, sourceName = 'Fonte RSS') {
  infoModal('Miniaturas do RSS · ' + sourceName, '<div class="external-rss-preview-loading"><span class="loading-spinner" aria-hidden="true"></span><strong>Consultando o RSS…</strong><span>Carregando as imagens das publicações.</span></div>', 'external-rss-preview-modal');
  document.querySelector('#activeModal .modal-footer [data-close-modal]')?.remove();
  const body = document.querySelector('#activeModal .modal-body');
  try {
    const result = await request('/api/org/external-content/sources/' + encodeURIComponent(sourceId) + '/preview');
    const content = result.content || {};
    const items = content.items?.length ? content.items : [content];
    items.forEach((item) => { const imageUrl = item?.previewImageDataUrl || item?.previewImageUrl || item?.imageUrl; if (imageUrl && !imageUrl.startsWith('data:')) void preloadDriveImage(imageUrl, 'high'); });
    if (body) body.innerHTML = externalRssPreviewMarkup(content, sourceName);
  } catch (_) {
    if (body) body.innerHTML = '<div class="empty"><strong>Não foi possível carregar o RSS</strong><span>Verifique o link da fonte e tente novamente.</span></div>';
  }
}
function externalContentMarkup(data, compact = false) {
  const sources = data.sources || [];
  if (compact) return '<div class="external-folder-grid external-reference-grid playlist-rss-reference-grid">' + (sources.length ? sources.map(externalReferenceCardMarkup).join('') : '<div class="empty"><strong>Nenhuma fonte RSS cadastrada</strong>Use “Adicionar fonte RSS” para cadastrar a primeira fonte desta empresa.</div>') + '</div>';
  return '<section class="panel"><div class="panel-header"><div><h3>Fontes e referências</h3><small>Canais RSS usados pelas notícias</small></div><small>' + sources.length + ' ' + (sources.length === 1 ? 'fonte' : 'fontes') + '</small></div><div class="external-folder-grid external-reference-grid">' + (sources.length ? sources.map(externalReferenceCardMarkup).join('') : '<div class="empty"><strong>Nenhuma fonte cadastrada</strong>Clique em “Adicionar fonte e referência” para começar.</div>') + '</div></section>';
}
const setHeaderBeforeRssSource = setHeader;
setHeader = function setHeaderWithRssSource() {
  setHeaderBeforeRssSource();
  if (state.view === 'playlists' && state.playlistId && state.playlistSection === 'rss') {
    document.getElementById('pageTitle').textContent = 'RSS';
    document.getElementById('pageSubtitle').textContent = 'Fontes RSS cadastradas para esta empresa';
  }
};
async function hydrateNewsView(root) {
  const search = String(root.dataset.newsSearch || '').trim();
  if (root.dataset.newsHydration === 'loading') return;
  if (root.dataset.newsHydration === 'ready' && root.dataset.newsSearch === search) return;
  root.dataset.newsHydration = 'loading';
  if (!tenantNewsEnabled()) { root.innerHTML = '<div class="panel"><div class="empty">Esta área está disponível para administradores de clientes.</div></div>'; root.dataset.newsHydration = 'ready'; return; }
  try { const query = search ? '?search=' + encodeURIComponent(search) : ''; root.innerHTML = newsManagerMarkup(await request('/api/org/news' + query)); root.dataset.newsHydration = 'ready'; } catch (error) { root.innerHTML = '<div class="panel"><div class="empty">Não foi possível carregar as notícias.</div></div>'; root.dataset.newsHydration = 'error'; }
}
async function applyNewsSearch(input) {
  const root = input?.closest('[data-news-view], [data-news-playlist-source]') || document.querySelector('[data-news-view]');
  if (!root) return;
  root.dataset.newsSearch = String(input?.value || '').trim();
  root.dataset.newsHydration = '';
  if (root.matches('[data-news-playlist-source]')) await hydratePlaylistNews(root);
  else await hydrateNewsView(root);
}
async function hydratePlaylistNews(root) {
  if (root.dataset.newsHydration) return;
  root.dataset.newsHydration = 'loading';
  try { const search = String(root.dataset.newsSearch || '').trim(); const query = search ? '?search=' + encodeURIComponent(search) : '?summary=1'; const data = await requestCached('/api/org/news' + query); const body = root.querySelector('[data-news-source-body]'); if (body) body.innerHTML = newsPlaylistSourceMarkup(data); root.dataset.newsHydration = 'ready'; } catch (_) { const body = root.querySelector('[data-news-source-body]'); if (body) body.innerHTML = '<div class="empty">Não foi possível carregar as notícias.</div>'; root.dataset.newsHydration = 'error'; }
}
async function hydrateExternalContent(root) {
  if (root.dataset.externalHydration) return;
  root.dataset.externalHydration = 'loading';
  if (!tenantNewsEnabled()) { root.innerHTML = '<div class="panel"><div class="empty">Esta área está disponível para administradores de clientes.</div></div>'; root.dataset.externalHydration = 'ready'; return; }
  try { root.innerHTML = externalContentMarkup(await request('/api/org/external-content'), root.hasAttribute('data-playlist-rss-sources')); root.dataset.externalHydration = 'ready'; } catch (_) { root.innerHTML = '<div class="panel"><div class="empty">Não foi possível carregar as informações externas.</div></div>'; root.dataset.externalHydration = 'error'; }
}
const newsHydrationObserver = new MutationObserver(() => {
  document.querySelectorAll('[data-news-view]').forEach((root) => { if (!root.dataset.newsHydration) void hydrateNewsView(root); });
  document.querySelectorAll('[data-news-playlist-source]').forEach((root) => { if (!root.dataset.newsHydration) void hydratePlaylistNews(root); });
  document.querySelectorAll('[data-external-content-view]').forEach((root) => { if (!root.dataset.externalHydration) void hydrateExternalContent(root); });
});
newsHydrationObserver.observe(document.getElementById('content'), { childList: true, subtree: true });

document.getElementById('content').addEventListener('dragstart', (event) => {
  const card = event.target.closest('[data-playlist-news]');
  if (!card || !card.dataset.renderedAssetId) return;
  const payload = { media_asset_id: card.dataset.renderedAssetId, media_type: 'IMAGE', duration_seconds: Number(card.dataset.duration || 10) };
  event.dataTransfer.setData('application/x-tecplay-media', JSON.stringify(payload));
  event.dataTransfer.setData('text/plain', JSON.stringify(payload));
  event.dataTransfer.effectAllowed = 'copy';
  card.classList.add('is-dragging');
});
document.getElementById('content').addEventListener('dragend', (event) => { event.target.closest('[data-playlist-news]')?.classList.remove('is-dragging'); });

function newsFormMarkup(data, item, templateKey, options = {}) {
  const assets = data.assets || [], current = item || {}, sources = (data.externalSources || []).filter((source) => source.status === 'ACTIVE' || source.id === current.source_id), selectedTemplate = current.template_key || templateKey || data.templates?.[0]?.key || 'editorial';
  const selectedLogo = newsAssetById(assets, current.logo_asset_id);
  const newsName = current.name || current.title || '';
  const rssTitle = current.rss_title || current.title || '';
  const rssImageUrl = current.rss_image_url || '';
  const sourceOptions = '<option value="">Selecione uma fonte</option>' + sources.map((source) => '<option value="' + escapeHtml(source.id) + '" data-source-name="' + escapeHtml(source.name) + '" ' + (source.id === current.source_id ? 'selected' : '') + '>' + escapeHtml(source.name) + (source.folder_name ? ' · ' + escapeHtml(source.folder_name) : '') + '</option>').join('');
  const templateField = '<input type="hidden" name="templateKey" value="' + escapeHtml(selectedTemplate) + '">' + (options.hideTemplate ? '<input type="hidden" name="wizardStep" value="details">' : '');
  const newsNameField = '<div class="field news-name-field"><label>Nome da notícia</label><input name="name" required maxlength="160" value="' + escapeHtml(newsName) + '" placeholder="Ex.: Destaques de tecnologia"><small class="muted-copy">Nome usado para identificar e buscar esta notícia.</small></div>';
  const logoPicker = '<div class="field"><label>Logo</label><input type="hidden" name="logoAssetId" value="' + escapeHtml(current.logo_asset_id || '') + '"><div class="news-logo-picker"><div class="news-logo-actions"><label class="btn btn-secondary news-logo-file-button"><span data-news-logo-label>' + (selectedLogo ? 'Trocar arquivo' : 'Escolher arquivo') + '</span><input type="file" data-news-logo-upload accept="image/png,image/jpeg,image/webp" hidden></label><button type="button" class="btn btn-ghost news-logo-clear" data-news-logo-clear' + (selectedLogo ? '' : ' hidden') + '>Remover</button></div><span class="news-logo-file-name" data-news-logo-name>' + escapeHtml(selectedLogo?.original_filename || 'Nenhuma logo selecionada') + '</span></div><small class="news-logo-upload-status muted-copy" data-news-logo-status aria-live="polite">PNG, JPG ou WEBP · escolha uma imagem do computador.</small></div>';
  const accentColor = escapeHtml(current.accent_color || '#70B300'), textColor = escapeHtml(current.text_color || '#FFFFFF'), titleColor = escapeHtml(current.title_color || current.text_color || '#FFFFFF'), sourceColor = escapeHtml(current.source_color || current.text_color || '#FFFFFF'), fontSize = Number(current.font_size || 38), sourceFontSize = Math.min(30, Math.max(8, Number.isInteger(Number(current.source_font_size)) ? Number(current.source_font_size) : 15)), savedLogoSize = Number(current.logo_size || 48), logoSize = Math.min(112, Math.max(32, Number.isInteger(savedLogoSize) ? savedLogoSize : 48)), savedQrSize = Number(current.qr_size || 138), qrSize = Math.min(240, Math.max(64, Number.isInteger(savedQrSize) ? savedQrSize : 138));
  const colorFields = '<div class="news-form-row news-color-row"><div class="field"><label>Cor de destaque</label><div class="news-color-control"><input class="news-color-input" name="accentColor" type="color" value="' + accentColor + '" aria-label="Escolher cor de destaque"><output class="news-color-value" data-news-color-value="accentColor">' + accentColor + '</output></div><small class="muted-copy">Destaque e data.</small></div><div class="field"><label>Cor do título</label><div class="news-color-control"><input class="news-color-input" name="titleColor" type="color" value="' + titleColor + '" aria-label="Escolher cor do título"><output class="news-color-value" data-news-color-value="titleColor">' + titleColor + '</output></div><small class="muted-copy">Título da notícia.</small></div><div class="field"><label>Cor da fonte</label><div class="news-color-control"><input class="news-color-input" name="sourceColor" type="color" value="' + sourceColor + '" aria-label="Escolher cor da fonte"><output class="news-color-value" data-news-color-value="sourceColor">' + sourceColor + '</output></div><small class="muted-copy">Nome do canal.</small></div></div>';
  const logoSizeField = '<div class="field"><label>Tamanho da logo</label><select name="logoSize">' + [32, 40, 48, 56, 64, 72, 80, 96, 112].map((size) => '<option value="' + size + '" ' + (logoSize === size ? 'selected' : '') + '>' + size + ' px</option>').join('') + '</select><small class="muted-copy">Ajusta sem cortar.</small></div>';
  const qrSizeField = '<div class="field"><label>Tamanho do QR Code</label><div class="news-pixel-size-control"><input name="qrSize" type="number" min="64" max="240" step="1" value="' + escapeHtml(qrSize) + '" inputmode="numeric" aria-label="Tamanho do QR Code em pixels"><output data-news-qr-pixel-output>px</output></div><small class="muted-copy">O valor acompanha o redimensionamento manual.</small></div>';
  const titleSizeField = '<div class="field"><label>Tamanho do título</label><div class="news-pixel-size-control news-text-size-control"><select name="fontSize">' + [24, 28, 32, 36, 38, 42, 46, 50, 56].map((size) => '<option value="' + size + '" ' + (fontSize === size ? 'selected' : '') + '>' + size + ' px</option>').join('') + '</select><output data-news-title-pixel-output>' + escapeHtml(fontSize) + ' px</output></div><small class="muted-copy">O valor acompanha o redimensionamento manual.</small></div>';
  const sourceFontSizeField = '<div class="field"><label>Tamanho da fonte</label><div class="news-pixel-size-control news-text-size-control"><select name="sourceFontSize">' + [8, 10, 12, 14, 15, 16, 18, 20, 24, 28, 30].map((size) => '<option value="' + size + '" ' + (sourceFontSize === size ? 'selected' : '') + '>' + size + ' px</option>').join('') + '</select><output data-news-source-pixel-output>' + escapeHtml(sourceFontSize) + ' px</output></div><small class="muted-copy">O valor acompanha o redimensionamento manual.</small></div>';
  const settingsFields = '<div class="news-form-row"><div class="field"><label>Fonte</label><select name="fontFamily"><option ' + (current.font_family === 'Arial' || !current.font_family ? 'selected' : '') + '>Arial</option><option ' + (current.font_family === 'Roboto' ? 'selected' : '') + '>Roboto</option><option ' + (current.font_family === 'Georgia' ? 'selected' : '') + '>Georgia</option><option ' + (current.font_family === 'Trebuchet MS' ? 'selected' : '') + '>Trebuchet MS</option><option ' + (current.font_family === 'Verdana' ? 'selected' : '') + '>Verdana</option></select></div>' + titleSizeField + qrSizeField + sourceFontSizeField + '<div class="field news-duration-field"><label>Duração (s)</label><input name="durationSeconds" type="number" min="1" max="86400" value="' + escapeHtml(current.duration_seconds || 10) + '"></div>' + logoSizeField + '</div>' + colorFields;
  const favoriteField = '<label class="news-favorite-field"><input name="favorite" type="checkbox" ' + (current.favorite ? 'checked' : '') + '> <span>Salvar como template favorito</span></label>';
  const elementTools = '<div class="news-element-tools"><button type="button" class="btn btn-secondary" data-news-elements-toggle>' + icon('plus') + '<span>Elementos</span></button><div class="news-elements-panel hidden" data-news-elements-panel><strong>Adicionar elemento</strong><div class="news-element-actions"><button type="button" class="btn btn-ghost" draggable="true" data-news-add-element="globe">Globo</button><button type="button" class="btn btn-ghost" draggable="true" data-news-add-element="phone">Telefone</button><button type="button" class="btn btn-ghost" draggable="true" data-news-add-element="sport">Esporte</button></div><label class="news-element-text-label"><span>Caixa de texto</span><select data-news-text-binding><option value="free">Texto livre</option><option value="source">Fonte</option><option value="title">Título</option><option value="subtitle">Subtítulo</option></select></label><input type="text" data-news-text-value maxlength="240" placeholder="Digite o texto da caixa"><button type="button" class="btn btn-primary" data-news-add-text-box>Adicionar caixa</button></div></div>';
  const layoutValue = escapeHtml(JSON.stringify(current.layout || {}));
  return '<div class="news-builder" data-news-form data-news-date="' + escapeHtml(current.news_date || '') + '" data-news-rss-title="' + escapeHtml(rssTitle) + '" data-news-rss-image-url="' + escapeHtml(rssImageUrl) + '" data-news-rss-qr-code-url=""><input type="hidden" name="layout" data-news-layout value="' + layoutValue + '"><div class="news-builder-fields">' + templateField + newsNameField + '<div class="news-auto-content-note"><strong>Conteúdo automático do RSS</strong><span>O título, a data e a imagem principal virão da primeira publicação do canal selecionado. O QR Code abrirá o link dessa notícia. A logo é opcional e, se não for escolhida, a notícia será criada sem logo.</span><small class="muted-copy" data-news-rss-status>Selecione uma fonte RSS para carregar a notícia.</small></div><div class="field"><label>Canal de conteúdo</label><select name="sourceId">' + sourceOptions + '</select><small class="muted-copy">Cadastre em Informações externas.</small></div>' + logoPicker + elementTools + favoriteField + '</div><div class="news-builder-right"><div class="news-builder-preview"><div class="news-preview-label">Pré-visualização</div><div class="news-live-preview"></div><small class="muted-copy">A imagem principal vem do RSS.</small><small class="muted-copy news-preview-move-hint" data-news-layout-status>Arraste, redimensione ou selecione um elemento para excluir.</small><button type="button" class="btn btn-ghost news-layout-restore hidden" data-news-restore-elements>Restaurar elementos excluídos</button></div><div class="news-builder-settings">' + settingsFields + '</div></div></div>';
}
function newsRenderWidthForTemplate(templateKey) { return /-vertical$/i.test(String(templateKey || '')) ? 720 : 1280; }
function syncNewsQrPixelField(form, layout = {}) {
  const fields = form?.elements || form?.closest('form')?.elements || {};
  const field = fields.qrSize;
  if (!field) return;
  const templateKey = fields.templateKey?.value || 'editorial';
  const renderWidth = newsRenderWidthForTemplate(templateKey);
  const layoutWidth = Number(layout?.qr?.width);
  const configured = Number(field.value);
  const pixelSize = Math.max(64, Math.min(240, Math.round(Number.isFinite(layoutWidth) && layoutWidth > 0 ? (layoutWidth / 100) * renderWidth : (Number.isFinite(configured) ? configured : 138))));
  if (String(field.value) !== String(pixelSize)) field.value = String(pixelSize);
  const output = form.querySelector('[data-news-qr-pixel-output]');
  if (output) output.textContent = 'px';
}
function updateNewsQrLayoutFromField(form) {
  const fields = form?.elements || form?.closest('form')?.elements || {};
  const field = fields.qrSize;
  if (!field) return;
  const layoutInput = form.querySelector('[data-news-layout]');
  const layout = newsLayoutFromValue(layoutInput?.value || '{}');
  if (!layout.qr) return;
  const pixelSize = Math.max(64, Math.min(240, Number(field.value) || 138));
  layout.qr.width = (pixelSize / newsRenderWidthForTemplate(fields.templateKey?.value || 'editorial')) * 100;
  updateNewsLayoutInput(form, layout);
}
function syncNewsTextPixelFields(form, layout = {}) {
  const fields = form?.elements || form?.closest('form')?.elements || {};
  const titleBase = Number(fields.fontSize?.value);
  const sourceBase = Number(fields.sourceFontSize?.value);
  const titleScale = Number(layout?.title?.scale);
  const sourceScale = Number(layout?.source?.scale);
  const titlePixels = Math.max(1, Math.round((Number.isFinite(titleBase) ? titleBase : 38) * (Number.isFinite(titleScale) && titleScale > 0 ? titleScale : 1)));
  const sourcePixels = Math.max(1, Math.round((Number.isFinite(sourceBase) ? sourceBase : 15) * (Number.isFinite(sourceScale) && sourceScale > 0 ? sourceScale : 1)));
  const titleOutput = form.querySelector('[data-news-title-pixel-output]');
  const sourceOutput = form.querySelector('[data-news-source-pixel-output]');
  if (titleOutput) titleOutput.textContent = `${titlePixels} px`;
  if (sourceOutput) sourceOutput.textContent = `${sourcePixels} px`;
}
function syncNewsPreview(form) {
  if (!form) return;
  const fields = form.elements || form.closest('form')?.elements || {};
  const source = fields.sourceId?.selectedOptions?.[0]?.dataset.sourceName || 'Canal de conteúdo';
  const title = form.dataset.newsRssTitle || source;
  const rssImageUrl = form.dataset.newsRssImageUrl || '';
  const rssQrCodeDataUrl = form.dataset.newsRssQrCodeUrl || '';
  const preview = form.querySelector('.news-live-preview');
  if (!preview) return;
  form.querySelectorAll('[data-news-color-value]').forEach((output) => {
    const input = fields[output.dataset.newsColorValue];
    if (input?.value) output.value = input.value.toUpperCase(), output.textContent = input.value.toUpperCase();
  });
  const layoutValue = form.querySelector('[data-news-layout]')?.value || '{}';
  const layout = newsLayoutFromValue(layoutValue);
  syncNewsQrPixelField(form, layout);
  syncNewsTextPixelFields(form, layout);
  const restore = form.querySelector('[data-news-restore-elements]');
  if (restore) restore.classList.toggle('hidden', !Object.values(layout).some((position) => position?.hidden));
  preview.classList.toggle('news-live-preview-vertical', /-vertical$/i.test(String(fields.templateKey?.value || '')));
  preview.innerHTML = newsPreviewMarkup({ title, subtitle: '', sourceName: source, logoAssetId: fields.logoAssetId?.value, logoPreviewUrl: form.dataset.newsLogoPreviewUrl || '', rssImageUrl, rssQrCodeDataUrl, newsDate: form.dataset.newsDate, accentColor: fields.accentColor?.value, textColor: fields.titleColor?.value, titleColor: fields.titleColor?.value, sourceColor: fields.sourceColor?.value, fontFamily: fields.fontFamily?.value, fontSize: fields.fontSize?.value, sourceFontSize: fields.sourceFontSize?.value, logoSize: fields.logoSize?.value, qrSize: fields.qrSize?.value, templateKey: fields.templateKey?.value, layout: layoutValue }, form.newsAssets || []);
  if (layout.accent) { const stage = preview.querySelector('.news-composer-preview'); if (Number.isFinite(Number(layout.accent.y))) stage?.style.setProperty('--news-image-cut', `${Math.max(12, Math.min(78, Number(layout.accent.y))).toFixed(3)}%`); if (Number.isFinite(Number(layout.accent.x))) stage?.style.setProperty('--news-accent-x', `${Number(layout.accent.x).toFixed(3)}%`); }
  fitNewsPreviewTitle(preview.querySelector('.news-composer-preview'));
}
async function loadNewsSourcePreview(form) {
  const sourceSelect = form?.querySelector('[name="sourceId"]');
  if (!form || !sourceSelect) return;
  const requestToken = String((Number(form.dataset.newsSourcePreviewToken || 0) + 1));
  form.dataset.newsSourcePreviewToken = requestToken;
  const sourceId = sourceSelect.value;
  const sourceName = sourceSelect.selectedOptions?.[0]?.dataset.sourceName || 'Canal de conteúdo';
  const status = form.querySelector('[data-news-rss-status]');
  if (!sourceId) {
    form.dataset.newsRssTitle = '';
    form.dataset.newsRssImageUrl = '';
    form.dataset.newsRssQrCodeUrl = '';
    if (status) status.textContent = 'Selecione uma fonte RSS para carregar a notícia.';
    syncNewsPreview(form);
    return;
  }
  form.dataset.newsRssTitle = sourceName;
  form.dataset.newsRssImageUrl = '';
  form.dataset.newsRssQrCodeUrl = '';
  syncNewsPreview(form);
  if (status) status.textContent = 'Consultando a primeira publicação do RSS…';
  try {
    const result = await request('/api/org/external-content/sources/' + encodeURIComponent(sourceId) + '/preview?firstOnly=1&quality=full');
    if (form.dataset.newsSourcePreviewToken !== requestToken) return;
    form.dataset.newsRssTitle = result.content?.title || sourceName;
    form.dataset.newsRssImageUrl = result.content?.previewImageUrl || result.content?.previewImageDataUrl || result.content?.imageUrl || '';
    form.dataset.newsRssQrCodeUrl = result.content?.qrCodeDataUrl || '';
    if (status) status.textContent = result.content?.imageUrl ? 'Título, imagem e QR Code carregados do RSS.' : 'Título e QR Code carregados; o RSS não informou uma imagem para esta publicação.';
    syncNewsPreview(form);
  } catch (_) {
    if (form.dataset.newsSourcePreviewToken !== requestToken) return;
    form.dataset.newsRssTitle = sourceName;
    form.dataset.newsRssImageUrl = '';
    form.dataset.newsRssQrCodeUrl = '';
    if (status) status.textContent = 'Não foi possível ler o RSS agora; a notícia usará o canal selecionado.';
    syncNewsPreview(form);
  }
}
async function openNewsEditor(newsId = null, templateKey = 'editorial') {
  const editorQuery = newsId ? `?editor=1&newsId=${encodeURIComponent(newsId)}` : '?editor=1';
  const data = await request('/api/org/news' + editorQuery);
  const item = newsId ? (data.news || []).find((entry) => entry.id === newsId) : null;
  const saveNews = async (formData) => {
    const modal = document.getElementById('activeModal');
    if (modal?.querySelector('[data-news-form]')?.dataset.newsLogoUploading === 'true') {
      toast('Aguarde o upload da logo terminar.', true);
      return false;
    }
    const payload = Object.fromEntries(formData.entries());
    payload.favorite = modal?.querySelector('[name="favorite"]')?.checked === true;
    const response = await request(item ? '/api/org/news/' + encodeURIComponent(item.id) : '/api/org/news', { method: item ? 'PUT' : 'POST', body: JSON.stringify(payload) });
    toast('Notícia salva. Arraste-a da biblioteca para a playlist quando quiser adicioná-la.');
  };
  if (item) {
    openModal('Editar notícia', newsFormMarkup(data, item, templateKey), 'Salvar notícia', saveNews, 'btn-primary', 'news-wizard-modal');
    const form = document.querySelector('[data-news-form]');
    if (form) { form.newsAssets = data.assets || []; syncNewsPreview(form); const status = form.querySelector('[data-news-rss-status]'); if (status) status.textContent = 'Prévia salva carregada. Atualizando imagem e QR Code do RSS…'; if (item.source_id) void loadNewsSourcePreview(form); }
    return;
  }
  openModal('Escolha um template', newsTemplatePickerMarkup(data, templateKey), 'Avançar', async (formData) => {
    if (formData.get('wizardStep') === 'template') {
      const modal = document.getElementById('activeModal'), chosen = formData.get('templateKey') || templateKey;
      modal.querySelector('.modal-header h3').textContent = 'Personalizar notícia';
      modal.querySelector('.modal-body').innerHTML = newsFormMarkup(data, null, chosen, { hideTemplate: true });
      modal.querySelector('button[type="submit"]').innerHTML = `${icon('save')}<span>Salvar notícia</span>`;
      const form = modal.querySelector('[data-news-form]');
      if (form) { form.newsAssets = data.assets || []; syncNewsPreview(form); }
      return false;
    }
    return await saveNews(formData);
  }, 'btn-primary', 'news-wizard-modal');
  const next = document.querySelector('#activeModal button[type="submit"]');
  if (next) next.innerHTML = `${icon('arrowRight')}<span>Avançar</span>`;
}
let activeNewsMove = null;
let activeNewsResize = null;
function clearNewsSelection(canvas) {
  if (!canvas) return;
  canvas.querySelectorAll('.news-preview-movable.is-selected').forEach((element) => element.classList.remove('is-selected'));
  const overlay = canvas.querySelector('[data-news-selection-overlay]');
  if (overlay) { overlay.hidden = true; delete overlay.dataset.newsSelectionKey; }
}
function updateNewsSelectionOverlay(canvas, element) {
  if (!canvas || !element || !document.body.contains(element)) { clearNewsSelection(canvas); return; }
  const overlay = canvas.querySelector('[data-news-selection-overlay]');
  if (!overlay) return;
  const canvasRect = canvas.getBoundingClientRect(), elementRect = element.getBoundingClientRect();
  if (!canvasRect.width || !canvasRect.height) return;
  canvas.querySelectorAll('.news-preview-movable.is-selected').forEach((candidate) => { if (candidate !== element) candidate.classList.remove('is-selected'); });
  element.classList.add('is-selected');
  overlay.hidden = false;
  overlay.dataset.newsSelectionKey = element.dataset.newsMovable || '';
  overlay.style.left = `${elementRect.left - canvasRect.left}px`;
  overlay.style.top = `${elementRect.top - canvasRect.top}px`;
  overlay.style.width = `${elementRect.width}px`;
  overlay.style.height = `${elementRect.height}px`;
  const deleteButton = overlay.querySelector('[data-news-delete]');
  if (deleteButton) {
    const buttonWidth = deleteButton.offsetWidth || 27, buttonHeight = deleteButton.offsetHeight || 27, gap = 6;
    const elementBox = { left: elementRect.left - canvasRect.left, top: elementRect.top - canvasRect.top, right: elementRect.right - canvasRect.left, bottom: elementRect.bottom - canvasRect.top };
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const overlaps = (box) => box.left < elementBox.right && box.right > elementBox.left && box.top < elementBox.bottom && box.bottom > elementBox.top;
    const candidates = [
      { left: elementBox.right + gap, top: elementBox.top - buttonHeight - gap },
      { left: elementBox.left - buttonWidth - gap, top: elementBox.top },
      { left: elementBox.left, top: elementBox.bottom + gap },
      { left: elementBox.right - buttonWidth, top: elementBox.top - buttonHeight - gap }
    ].map((candidate) => ({
      left: clamp(candidate.left, 4, Math.max(4, canvasRect.width - buttonWidth - 4)),
      top: clamp(candidate.top, 4, Math.max(4, canvasRect.height - buttonHeight - 4))
    }));
    const placement = candidates.find((candidate) => !overlaps({ ...candidate, right: candidate.left + buttonWidth, bottom: candidate.top + buttonHeight })) || candidates[0];
    deleteButton.style.left = `${(placement.left - elementBox.left).toFixed(2)}px`;
    deleteButton.style.top = `${(placement.top - elementBox.top).toFixed(2)}px`;
    deleteButton.style.right = 'auto';
  }
  overlay.classList.add('is-resizable');
}
function newsElementPosition(element, canvas) {
  const canvasRect = canvas.getBoundingClientRect(), elementRect = element.getBoundingClientRect();
  return {
    x: ((elementRect.left - canvasRect.left) / canvasRect.width) * 100,
    y: ((elementRect.top - canvasRect.top) / canvasRect.height) * 100,
    width: (elementRect.width / canvasRect.width) * 100
  };
}
function applyNewsMovablePosition(element, position) {
  if (!element || !position) return;
  const key = element.dataset.newsMovable || '';
  element.style.left = `${Number(position.x).toFixed(3)}%`;
  element.style.top = `${Number(position.y).toFixed(3)}%`;
  element.style.right = 'auto';
  element.style.bottom = 'auto';
  if (['title', 'source'].includes(key) || /^textBox[1-9][0-9]*$/.test(key)) {
    const scale = Number(position.scale);
    if (Number.isFinite(scale) && scale > 0) element.style.setProperty('--news-element-scale', Math.max(.35, Math.min(2.5, scale)).toFixed(3));
    else element.style.removeProperty('--news-element-scale');
  }
  if (Number.isFinite(Number(position.width)) && Number(position.width) > 0) {
    const width = Number(position.width);
    element.style.width = `${width.toFixed(3)}%`;
    if (key === 'logo') element.style.height = `${width.toFixed(3)}%`;
    if (key === 'qr') element.style.setProperty('--news-qr-label-size', `${(width * .087).toFixed(4)}cqw`);
    if (key === 'date') element.style.setProperty('--news-date-scale', (width / 6.4).toFixed(3));
  } else {
    element.style.removeProperty('width');
    if (key === 'logo') element.style.removeProperty('height');
    if (key === 'qr') element.style.removeProperty('--news-qr-label-size');
    if (key === 'date') element.style.removeProperty('--news-date-scale');
  }
  element.style.setProperty('--news-position-x', `${Number(position.x).toFixed(3)}%`);
  if (key === 'accent') { const preview = element.closest('.news-composer-preview'); preview?.style.setProperty('--news-image-cut', `${Math.max(12, Math.min(78, Number(position.y) || 42)).toFixed(3)}%`); preview?.style.setProperty('--news-accent-x', `${Number(position.x).toFixed(3)}%`); }
}
function updateNewsLayoutInput(form, layout) {
  const input = form?.querySelector('[data-news-layout]');
  if (input) input.value = JSON.stringify(layout || {});
}
function setNewsAlignmentGuides(canvas, vertical = null, horizontal = null) {
  const verticalGuide = canvas?.querySelector('[data-news-guide-vertical]');
  const horizontalGuide = canvas?.querySelector('[data-news-guide-horizontal]');
  if (verticalGuide) { verticalGuide.classList.toggle('is-visible', Number.isFinite(Number(vertical))); if (Number.isFinite(Number(vertical))) verticalGuide.style.left = `${Number(vertical).toFixed(3)}%`; }
  if (horizontalGuide) { horizontalGuide.classList.toggle('is-visible', Number.isFinite(Number(horizontal))); if (Number.isFinite(Number(horizontal))) horizontalGuide.style.top = `${Number(horizontal).toFixed(3)}%`; }
}
function newsAlignmentTargets(canvas, activeElement, canvasRect) {
  const targets = { vertical: [0, 50, 100], horizontal: [0, 50, 100] };
  canvas?.querySelectorAll('[data-news-movable]').forEach((element) => {
    if (element === activeElement) return;
    const rect = element.getBoundingClientRect();
    const x = ((rect.left - canvasRect.left) / canvasRect.width) * 100;
    const y = ((rect.top - canvasRect.top) / canvasRect.height) * 100;
    const width = (rect.width / canvasRect.width) * 100;
    const height = (rect.height / canvasRect.height) * 100;
    targets.vertical.push(x, x + width / 2, x + width);
    targets.horizontal.push(y, y + height / 2, y + height);
  });
  return targets;
}
function snapNewsPosition(position, size, targets, canvasRect) {
  const threshold = Math.max(1.2, Math.min(2.6, (12 / Math.max(canvasRect.width, canvasRect.height)) * 100));
  let bestVertical = null, bestHorizontal = null;
  const verticalOffsets = [0, size.width / 2, size.width];
  verticalOffsets.forEach((offset) => targets.vertical.forEach((target) => {
    const candidate = target - offset, distance = Math.abs(candidate - position.x);
    if (distance <= threshold && (!bestVertical || distance < bestVertical.distance)) bestVertical = { value: candidate, guide: target, distance };
  }));
  const horizontalOffsets = [0, size.height / 2, size.height];
  horizontalOffsets.forEach((offset) => targets.horizontal.forEach((target) => {
    const candidate = target - offset, distance = Math.abs(candidate - position.y);
    if (distance <= threshold && (!bestHorizontal || distance < bestHorizontal.distance)) bestHorizontal = { value: candidate, guide: target, distance };
  }));
  return {
    x: bestVertical ? Math.max(0, Math.min(Math.max(0, 100 - size.width), bestVertical.value)) : position.x,
    y: bestHorizontal ? Math.max(0, Math.min(Math.max(0, 100 - size.height), bestHorizontal.value)) : position.y,
    vertical: bestVertical?.guide ?? null,
    horizontal: bestHorizontal?.guide ?? null
  };
}
function finishNewsMove() {
  if (!activeNewsMove) return;
  activeNewsMove.element.classList.remove('is-dragging');
  try { activeNewsMove.element.releasePointerCapture?.(activeNewsMove.pointerId); } catch (_) {}
  setNewsAlignmentGuides(activeNewsMove.canvas);
  const status = activeNewsMove.form.querySelector('[data-news-layout-status]');
  if (status) status.textContent = 'Posições ajustadas. Salve a notícia para manter este layout.';
  activeNewsMove = null;
}
document.getElementById('modalRoot').addEventListener('pointerdown', (event) => {
  const element = event.target.closest('[data-news-movable]');
  const form = element?.closest('[data-news-form]');
  const canvas = element?.closest('.news-composer-preview');
  if (!element || !form || !canvas || event.button !== 0) return;
  const canvasRect = canvas.getBoundingClientRect(), elementRect = element.getBoundingClientRect();
  if (!canvasRect.width || !canvasRect.height) return;
  const layout = newsLayoutFromValue(form.querySelector('[data-news-layout]')?.value || '{}');
  const key = element.dataset.newsMovable;
  const textResizable = ['title', 'source'].includes(key) || /^textBox[1-9][0-9]*$/.test(key);
  const textBox = /^textBox[1-9][0-9]*$/.test(key);
  const resizable = !textResizable;
  const position = layout[key] || {
    x: ((elementRect.left - canvasRect.left) / canvasRect.width) * 100,
    y: ((elementRect.top - canvasRect.top) / canvasRect.height) * 100
  };
  if (resizable) position.width = (Number.isFinite(Number(position.width)) && Number(position.width) > 0) ? Number(position.width) : (elementRect.width / canvasRect.width) * 100;
  else if (!textBox) {
    delete position.width;
    position.scale = (Number.isFinite(Number(position.scale)) && Number(position.scale) > 0) ? Math.max(.35, Math.min(2.5, Number(position.scale))) : 1;
  }
  if (textBox) {
    position.width = (Number.isFinite(Number(position.width)) && Number(position.width) > 0) ? Number(position.width) : (elementRect.width / canvasRect.width) * 100;
    position.scale = (Number.isFinite(Number(position.scale)) && Number(position.scale) > 0) ? Math.max(.35, Math.min(2.5, Number(position.scale))) : 1;
  }
  const size = { width: elementRect.width / canvasRect.width * 100, height: elementRect.height / canvasRect.height * 100 };
  layout[key] = position;
  updateNewsLayoutInput(form, layout);
  applyNewsMovablePosition(element, position);
  updateNewsSelectionOverlay(canvas, element);
  const targets = newsAlignmentTargets(canvas, element, canvasRect);
  const initialSnap = snapNewsPosition(position, size, targets, canvasRect);
  setNewsAlignmentGuides(canvas, initialSnap.vertical, initialSnap.horizontal);
  activeNewsMove = { element, form, canvas, key, layout, size, targets, resizable, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startPosition: { ...position } };
  element.classList.add('is-dragging');
  element.setPointerCapture?.(event.pointerId);
  event.preventDefault();
});
document.getElementById('modalRoot').addEventListener('pointermove', (event) => {
  if (!activeNewsMove || event.pointerId !== activeNewsMove.pointerId) return;
  const canvasRect = activeNewsMove.canvas.getBoundingClientRect();
  const deltaX = ((event.clientX - activeNewsMove.startX) / canvasRect.width) * 100;
  const deltaY = ((event.clientY - activeNewsMove.startY) / canvasRect.height) * 100;
  const width = activeNewsMove.resizable
    ? (Number(activeNewsMove.startPosition.width) || activeNewsMove.size.width)
    : activeNewsMove.size.width;
  const position = activeNewsMove.layout[activeNewsMove.key];
  position.x = Math.max(0, Math.min(Math.max(0, 100 - width), activeNewsMove.startPosition.x + deltaX));
  position.y = Math.max(0, Math.min(100, activeNewsMove.startPosition.y + deltaY));
  const snapped = snapNewsPosition(position, { width, height: activeNewsMove.size.height }, activeNewsMove.targets, canvasRect);
  position.x = snapped.x;
  position.y = snapped.y;
  applyNewsMovablePosition(activeNewsMove.element, position);
  updateNewsSelectionOverlay(activeNewsMove.canvas, activeNewsMove.element);
  setNewsAlignmentGuides(activeNewsMove.canvas, snapped.vertical, snapped.horizontal);
  updateNewsLayoutInput(activeNewsMove.form, activeNewsMove.layout);
  syncNewsQrPixelField(activeNewsMove.form, activeNewsMove.layout);
  syncNewsTextPixelFields(activeNewsMove.form, activeNewsMove.layout);
  event.preventDefault();
});
document.getElementById('modalRoot').addEventListener('pointerup', (event) => { if (activeNewsMove && event.pointerId === activeNewsMove.pointerId) finishNewsMove(); });
document.getElementById('modalRoot').addEventListener('pointercancel', (event) => { if (activeNewsMove && event.pointerId === activeNewsMove.pointerId) finishNewsMove(); });
document.getElementById('modalRoot').addEventListener('pointerdown', (event) => {
  const handle = event.target.closest('[data-news-resize]');
  const overlay = handle?.closest('[data-news-selection-overlay]');
  const canvas = overlay?.closest('.news-composer-preview');
  const form = canvas?.closest('[data-news-form]');
  if (!handle || !overlay || !canvas || !form) return;
  const key = overlay.dataset.newsSelectionKey;
  const element = canvas.querySelector(`[data-news-movable="${key}"]`);
  if (!element) return;
  const corner = handle.dataset.newsResizeCorner || 'se';
  const canvasRect = canvas.getBoundingClientRect(), elementRect = element.getBoundingClientRect();
  if (!canvasRect.width || !canvasRect.height) return;
  const layout = newsLayoutFromValue(form.querySelector('[data-news-layout]')?.value || '{}');
  const position = layout[key] || newsElementPosition(element, canvas);
  const isText = ['title', 'source'].includes(key) || /^textBox[1-9][0-9]*$/.test(key);
  if (isText && !/^textBox[1-9][0-9]*$/.test(key)) {
    delete position.width;
    position.scale = Number(position.scale) > 0 ? Math.max(.35, Math.min(2.5, Number(position.scale))) : 1;
  } else {
    position.width = Number(position.width) > 0 ? Number(position.width) : (elementRect.width / canvasRect.width) * 100;
    if (isText) position.scale = Number(position.scale) > 0 ? Math.max(.35, Math.min(2.5, Number(position.scale))) : 1;
  }
  layout[key] = position;
  updateNewsLayoutInput(form, layout);
  activeNewsResize = { handle, element, form, canvas, key, layout, isText, corner, cornerX: corner.includes('w') ? -1 : 1, cornerY: corner.includes('n') ? -1 : 1, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startWidth: position.width || (elementRect.width / canvasRect.width) * 100, startScale: position.scale, startTextWidth: (elementRect.width / canvasRect.width) * 100, startHeight: (elementRect.height / canvasRect.height) * 100, startPosition: { ...position } };
  handle.setPointerCapture?.(event.pointerId);
  event.preventDefault();
  event.stopPropagation();
});
document.getElementById('modalRoot').addEventListener('pointermove', (event) => {
  if (!activeNewsResize || event.pointerId !== activeNewsResize.pointerId) return;
  const canvasRect = activeNewsResize.canvas.getBoundingClientRect();
  const deltaX = ((event.clientX - activeNewsResize.startX) / canvasRect.width) * 100;
  const deltaY = ((event.clientY - activeNewsResize.startY) / canvasRect.height) * 100;
  const diagonalDelta = (activeNewsResize.cornerX * deltaX + activeNewsResize.cornerY * deltaY * canvasRect.height / canvasRect.width) / 2;
  const position = activeNewsResize.layout[activeNewsResize.key];
  const startWidth = activeNewsResize.startWidth || activeNewsResize.startTextWidth;
  const minimum = activeNewsResize.key === 'date' ? 3 : activeNewsResize.key === 'globe' ? 2 : 4;
  const renderWidth = newsRenderWidthForTemplate(activeNewsResize.form.closest('[data-news-form]')?.querySelector('[name="templateKey"]')?.value || 'editorial');
  const productionMaximum = { qr: (240 / renderWidth) * 100, logo: (640 / renderWidth) * 100, globe: 25, phone: 25, sport: 25, date: 25 }[activeNewsResize.key] || 70;
  if (activeNewsResize.isText) {
    const scaleDelta = diagonalDelta / Math.max(activeNewsResize.startTextWidth, 8);
    position.scale = Math.max(.35, Math.min(2.5, activeNewsResize.startScale * (1 + scaleDelta)));
  } else {
    const anchorMaximum = activeNewsResize.cornerX < 0 ? Number(activeNewsResize.startPosition.x || 0) + startWidth : 100 - Number(activeNewsResize.startPosition.x || 0);
    const maximum = Math.max(minimum, Math.min(anchorMaximum, productionMaximum));
    position.width = Math.max(minimum, Math.min(maximum, startWidth + diagonalDelta));
  }
  const widthRatio = activeNewsResize.isText ? position.scale / activeNewsResize.startScale : position.width / startWidth;
  const nextWidth = (activeNewsResize.isText ? activeNewsResize.startTextWidth : startWidth) * widthRatio;
  const nextHeight = activeNewsResize.startHeight * widthRatio;
  const rightAnchor = Number(activeNewsResize.startPosition.x || 0) + (activeNewsResize.isText ? activeNewsResize.startTextWidth : startWidth);
  const bottomAnchor = Number(activeNewsResize.startPosition.y || 0) + activeNewsResize.startHeight;
  position.x = Math.max(0, Math.min(100 - nextWidth, activeNewsResize.cornerX < 0 ? rightAnchor - nextWidth : Number(activeNewsResize.startPosition.x || 0)));
  position.y = Math.max(0, Math.min(100 - nextHeight, activeNewsResize.cornerY < 0 ? bottomAnchor - nextHeight : Number(activeNewsResize.startPosition.y || 0)));
  applyNewsMovablePosition(activeNewsResize.element, position);
  updateNewsSelectionOverlay(activeNewsResize.canvas, activeNewsResize.element);
  updateNewsLayoutInput(activeNewsResize.form, activeNewsResize.layout);
  syncNewsQrPixelField(activeNewsResize.form, activeNewsResize.layout);
  syncNewsTextPixelFields(activeNewsResize.form, activeNewsResize.layout);
  event.preventDefault();
});
function finishNewsResize() {
  if (!activeNewsResize) return;
  try { activeNewsResize.handle.releasePointerCapture?.(activeNewsResize.pointerId); } catch (_) {}
  updateNewsSelectionOverlay(activeNewsResize.canvas, activeNewsResize.element);
  activeNewsResize = null;
}
document.getElementById('modalRoot').addEventListener('pointerup', (event) => { if (activeNewsResize && event.pointerId === activeNewsResize.pointerId) finishNewsResize(); });
document.getElementById('modalRoot').addEventListener('pointercancel', (event) => { if (activeNewsResize && event.pointerId === activeNewsResize.pointerId) finishNewsResize(); });
document.getElementById('modalRoot').addEventListener('click', (event) => {
  const deleteButton = event.target.closest('[data-news-delete]');
  if (deleteButton) {
    const overlay = deleteButton.closest('[data-news-selection-overlay]'), canvas = overlay?.closest('.news-composer-preview'), form = canvas?.closest('[data-news-form]');
    const key = overlay?.dataset.newsSelectionKey, element = key ? canvas?.querySelector(`[data-news-movable="${key}"]`) : null;
    if (!overlay || !canvas || !form || !element || !key) return;
    const layout = newsLayoutFromValue(form.querySelector('[data-news-layout]')?.value || '{}');
    const position = layout[key] || newsElementPosition(element, canvas);
    position.hidden = true;
    layout[key] = position;
    updateNewsLayoutInput(form, layout);
    element.remove();
    clearNewsSelection(canvas);
    form.querySelector('[data-news-restore-elements]')?.classList.remove('hidden');
    const status = form.querySelector('[data-news-layout-status]');
    if (status) status.textContent = 'Elemento excluído. Salve a notícia para manter esta composição.';
    event.preventDefault();
    return;
  }
  const restore = event.target.closest('[data-news-restore-elements]');
  if (restore) {
    const form = restore.closest('[data-news-form]');
    if (!form) return;
    const layout = newsLayoutFromValue(form.querySelector('[data-news-layout]')?.value || '{}');
    Object.values(layout).forEach((position) => { if (position) delete position.hidden; });
    updateNewsLayoutInput(form, layout);
    syncNewsPreview(form);
    const status = form.querySelector('[data-news-layout-status]');
    if (status) status.textContent = 'Elementos restaurados. Você pode arrastar e redimensionar cada um.';
  }
});
document.getElementById('modalRoot').addEventListener('pointerdown', (event) => {
  const canvas = event.target.closest('.news-composer-preview');
  if (!canvas || event.target.closest('[data-news-movable]') || event.target.closest('[data-news-selection-overlay]')) return;
  clearNewsSelection(canvas);
});
function addNewsBuilderElement(form, key, dropPoint = null) {
  if (!form || !key) return;
  const input = form.querySelector('[data-news-layout]');
  const layout = newsLayoutFromValue(input?.value || '{}');
  const defaults = { globe: { x: 2, y: 4, width: 4.16 }, phone: { x: 12, y: 24, width: 7 }, sport: { x: 12, y: 36, width: 7 } };
  if (key === 'textBox') {
    const indexes = Object.keys(layout).filter((name) => /^textBox[1-9][0-9]*$/.test(name)).map((name) => Number(name.slice(7))).filter(Number.isFinite);
    const nextKey = 'textBox' + (Math.max(0, ...indexes) + 1);
    const binding = form.querySelector('[data-news-text-binding]')?.value || 'free';
    const text = form.querySelector('[data-news-text-value]')?.value || '';
    const position = dropPoint || { x: 27 + (indexes.length % 3) * 4, y: 52 + (indexes.length % 3) * 7 };
    layout[nextKey] = { x: Math.max(0, Math.min(70, Number(position.x) || 27)), y: Math.max(0, Math.min(90, Number(position.y) || 52)), width: 38, scale: 1, text: text.slice(0, 240), binding };
    const textInput = form.querySelector('[data-news-text-value]');
    if (textInput) textInput.value = '';
  } else {
    const position = layout[key] || { ...(defaults[key] || { x: 12, y: 20, width: 7 }) };
    delete position.hidden;
    if (dropPoint) { position.x = Math.max(0, Math.min(100 - (position.width || 7), Number(dropPoint.x) || position.x)); position.y = Math.max(0, Math.min(100 - (position.width || 7), Number(dropPoint.y) || position.y)); }
    layout[key] = position;
  }
  updateNewsLayoutInput(form, layout);
  syncNewsPreview(form);
}
document.getElementById('modalRoot').addEventListener('click', (event) => {
  const toggle = event.target.closest('[data-news-elements-toggle]');
  if (toggle) { event.preventDefault(); event.stopPropagation(); toggle.closest('[data-news-element-tools]')?.querySelector('[data-news-elements-panel]')?.classList.toggle('hidden'); return; }
  const addButton = event.target.closest('[data-news-add-element]');
  if (addButton) { addNewsBuilderElement(addButton.closest('[data-news-form]'), addButton.dataset.newsAddElement); return; }
  const addText = event.target.closest('[data-news-add-text-box]');
  if (addText) { addNewsBuilderElement(addText.closest('[data-news-form]'), 'textBox'); return; }
});
document.getElementById('modalRoot').addEventListener('dragstart', (event) => {
  const button = event.target.closest('[data-news-add-element]');
  if (!button) return;
  event.dataTransfer.setData('application/x-techplay-news-element', button.dataset.newsAddElement || 'globe');
  event.dataTransfer.effectAllowed = 'copy';
});
document.getElementById('modalRoot').addEventListener('dragover', (event) => { if (event.target.closest('.news-composer-preview')) event.preventDefault(); });
document.getElementById('modalRoot').addEventListener('drop', (event) => {
  const canvas = event.target.closest('.news-composer-preview');
  if (!canvas) return;
  const key = event.dataTransfer.getData('application/x-techplay-news-element');
  if (!key) return;
  const form = canvas.closest('[data-news-form]'), rect = canvas.getBoundingClientRect();
  addNewsBuilderElement(form, key, { x: ((event.clientX - rect.left) / rect.width) * 100, y: ((event.clientY - rect.top) / rect.height) * 100 });
  event.preventDefault();
});
async function refreshExternalSourceLists() {
  const roots = [...document.querySelectorAll('[data-external-content-view]')];
  for (const root of roots) { delete root.dataset.externalHydration; await hydrateExternalContent(root); }
}
async function openExternalSourceEditor(sourceId = null) {
  const data = await request('/api/org/external-content'), source = sourceId ? (data.sources || []).find((entry) => entry.id === sourceId) : null;
  const body = '<div class="field"><label>Nome da fonte</label><input name="name" required maxlength="140" value="' + escapeHtml(source?.name || '') + '" placeholder="G1"></div><div class="field"><label>Link da referência</label><input name="url" type="url" required value="' + escapeHtml(source?.url || '') + '" placeholder="https://exemplo.com/feed.xml"></div>';
  openModal(source ? 'Editar fonte RSS' : 'Adicionar fonte RSS', body, 'Salvar', async (form) => { await request(source ? '/api/org/external-content/sources/' + encodeURIComponent(source.id) : '/api/org/external-content/sources', { method: source ? 'PATCH' : 'POST', body: JSON.stringify(Object.fromEntries(form.entries())) }); toast('Fonte RSS salva.'); await refreshExternalSourceLists(); });
}
document.getElementById('modalRoot').addEventListener('input', (event) => { const form = event.target.closest('[data-news-form]'); if (form) { if (event.target.matches('[name="qrSize"]')) updateNewsQrLayoutFromField(form); syncNewsPreview(form); } });
document.getElementById('modalRoot').addEventListener('change', (event) => { const form = event.target.closest('[data-news-form]'); if (form) { if (event.target.matches('[name="qrSize"]')) updateNewsQrLayoutFromField(form); syncNewsPreview(form); } });
document.getElementById('modalRoot').addEventListener('change', (event) => {
  const sourceSelect = event.target.closest('[data-news-form] [name="sourceId"]');
  if (sourceSelect) void loadNewsSourcePreview(sourceSelect.closest('[data-news-form]'));
});
document.getElementById('modalRoot').addEventListener('change', async (event) => {
  const input = event.target.closest('[data-news-logo-upload]');
  if (!input || !input.files?.length) return;
  const form = input.closest('[data-news-form]');
  const hidden = form?.querySelector('[name="logoAssetId"]');
  const name = form?.querySelector('[data-news-logo-name]');
  const label = form?.querySelector('[data-news-logo-label]');
  const clear = form?.querySelector('[data-news-logo-clear]');
  const status = form?.querySelector('[data-news-logo-status]');
  if (!form || !hidden) return;
  if (form.dataset.newsLogoPreviewUrl) URL.revokeObjectURL(form.dataset.newsLogoPreviewUrl);
  form.dataset.newsLogoPreviewUrl = URL.createObjectURL(input.files[0]);
  syncNewsPreview(form);
  form.dataset.newsLogoUploading = 'true';
  input.disabled = true;
  if (status) status.textContent = 'Enviando logo…';
  try {
    const orgId = state.user?.organizationId;
    if (!orgId) throw new Error('Não foi possível identificar a organização da notícia.');
    const uploaded = await uploadNewsLogo(input.files[0]);
    const asset = uploaded.find((entry) => entry.media_type === 'IMAGE');
    if (!asset) throw new Error('Escolha uma imagem válida para a logo.');
    hidden.value = asset.id;
    form.newsAssets = [...(form.newsAssets || []).filter((entry) => entry.id !== asset.id), asset];
    if (name) name.textContent = asset.original_filename || 'Logo selecionada';
    if (label) label.textContent = 'Trocar arquivo';
    if (clear) clear.hidden = false;
    if (status) status.textContent = 'Logo carregada e vinculada à notícia.';
    if (form.dataset.newsLogoPreviewUrl) URL.revokeObjectURL(form.dataset.newsLogoPreviewUrl);
    form.dataset.newsLogoPreviewUrl = '';
    syncNewsPreview(form);
  } catch (error) {
    if (status) status.textContent = error.message;
    toast(error.message, true);
  } finally {
    input.disabled = false;
    input.value = '';
    form.dataset.newsLogoUploading = 'false';
  }
});
document.getElementById('modalRoot').addEventListener('click', (event) => {
  const clearLogo = event.target.closest('[data-news-logo-clear]');
  if (clearLogo) {
    const form = clearLogo.closest('[data-news-form]');
    const hidden = form?.querySelector('[name="logoAssetId"]');
    const input = form?.querySelector('[data-news-logo-upload]');
    const name = form?.querySelector('[data-news-logo-name]');
    const label = form?.querySelector('[data-news-logo-label]');
    const status = form?.querySelector('[data-news-logo-status]');
    if (form?.dataset.newsLogoPreviewUrl) URL.revokeObjectURL(form.dataset.newsLogoPreviewUrl);
    if (form) form.dataset.newsLogoPreviewUrl = '';
    if (hidden) hidden.value = '';
    if (input) input.value = '';
    if (name) name.textContent = 'Nenhuma logo selecionada';
    if (label) label.textContent = 'Escolher arquivo';
    clearLogo.hidden = true;
    if (status) status.textContent = 'PNG, JPG ou WEBP · escolha uma imagem do computador.';
    if (form) syncNewsPreview(form);
    return;
  }
  const option = event.target.closest('[data-news-template-option]');
  if (!option) return;
  const picker = option.closest('[data-news-template-picker]');
  picker?.querySelectorAll('[data-news-template-option]').forEach((node) => { const active = node === option; node.classList.toggle('is-selected', active); node.setAttribute('aria-pressed', String(active)); });
  const input = picker?.querySelector('[name="templateKey"]');
  if (input) input.value = option.dataset.templateKey || 'editorial';
});
document.getElementById('content').addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;
  try {
    if (action === 'news-search') { event.preventDefault(); return await applyNewsSearch(target.closest('[data-news-search-form]')?.querySelector('[data-news-search]')); }
    if (action === 'news-create' || action === 'news-use-template') return await openNewsEditor(null, target.dataset.templateKey || 'editorial');
    if (action === 'news-edit') return await openNewsEditor(target.dataset.newsId, 'editorial', false);
    if (action === 'news-preview') return await openConfiguredNewsPreview(target.dataset.newsId);
    if (action === 'news-rss-preview') return await openNewsRssPreview(target.dataset.newsId);
    if (action === 'news-toggle-favorite') {
      const data = await request('/api/org/news'), item = (data.news || []).find((entry) => entry.id === target.dataset.newsId);
      if (!item) return;
      await request('/api/org/news/' + encodeURIComponent(item.id), { method: 'PUT', body: JSON.stringify({ favorite: !item.favorite }) });
      return await renderView();
    }
    if (action === 'news-delete') {
      event.preventDefault();
      const newsId = String(target.dataset.newsId || '').trim();
      if (!newsId) throw new Error('Não foi possível identificar a notícia para exclusão.');
      const newsName = target.closest('.news-card')?.querySelector('h3')?.textContent?.trim() || 'esta notícia';
      openModal(
        'Excluir notícia',
        '<p>Você está prestes a excluir <strong>' + escapeHtml(newsName) + '</strong>.</p><p class="muted-copy">Ela também será removida das playlists onde foi inserida.</p>',
        'Excluir notícia',
        async () => {
          await request('/api/org/news/' + encodeURIComponent(newsId), { method: 'DELETE' });
          toast('Notícia excluída.');
        },
        'btn-danger',
        'news-delete-modal'
      );
      return;
    }
    if (action === 'external-source-preview') return await openExternalSourcePreview(target.dataset.sourceId, target.dataset.sourceName || 'Fonte RSS');
    if (action === 'external-source-new') return await openExternalSourceEditor();
    if (action === 'external-source-edit') return await openExternalSourceEditor(target.dataset.sourceId);
    if (action === 'external-source-delete') {
      if (!confirm('Excluir esta fonte RSS? Notícias já criadas não serão removidas.')) return;
      await request('/api/org/external-content/sources/' + encodeURIComponent(target.dataset.sourceId), { method: 'DELETE' });
      toast('Fonte RSS excluída.');
      return await renderView();
    }
  } catch (error) { toast(error.message, true); }
});
const baseLoadMediaLibraryWithFilters = loadMediaLibrary;
loadMediaLibrary = async function loadMediaLibraryWithFilters() {
  const markup = await baseLoadMediaLibraryWithFilters();
  const root = document.createElement('div');
  root.innerHTML = markup;
  const panel = root.querySelector('[data-media-library-dropzone]');
  if (!panel) return markup;
  panel.dataset.mediaLibraryPanel = '';
  const count = panel.querySelector('.panel-header small');
  if (count) count.dataset.mediaLibraryCount = '';
  const panelHeader = panel.querySelector('.panel-header');
  let folderBar = panel.querySelector('.media-folder-bar');
  folderBar?.querySelector('[data-folder-id=""]')?.remove();
  if (folderBar && state.mediaFolderId) {
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'folder-chip media-folder-clear';
    back.dataset.action = 'media-folder-select';
    back.dataset.folderId = '';
    back.innerHTML = `${icon('arrowLeft')}<span>Biblioteca</span>`;
    folderBar.prepend(back);
  }
  if (folderBar && !folderBar.children.length) { folderBar.remove(); folderBar = null; }
  const filterBar = document.createElement('div');
  filterBar.className = 'media-library-filter-bar';
  filterBar.innerHTML = '<label class="media-library-search"><span>Pesquisar arquivo</span><input type="search" data-media-library-search placeholder="Nome do arquivo" aria-label="Pesquisar arquivo" value="' + escapeHtml(state.mediaSearch) + '"></label><label class="media-library-sort"><span>Ordenar por envio</span><select data-media-library-sort aria-label="Ordenar arquivos por data de envio"><option value="recent" ' + (state.mediaLibrarySort === 'recent' ? 'selected' : '') + '>Mais recentes</option><option value="oldest" ' + (state.mediaLibrarySort === 'oldest' ? 'selected' : '') + '>Mais antigos</option></select></label><div class="media-library-type-filters" role="group" aria-label="Filtrar arquivos"><button type="button" class="media-library-type-filter" data-action="media-type-filter" data-media-type-filter="ALL" aria-pressed="false">Todos</button><button type="button" class="media-library-type-filter" data-action="media-type-filter" data-media-type-filter="IMAGE" aria-pressed="false">Imagens</button><button type="button" class="media-library-type-filter" data-action="media-type-filter" data-media-type-filter="VIDEO" aria-pressed="false">Vídeos</button><button type="button" class="media-library-type-filter" data-action="media-type-filter" data-media-type-filter="AUDIO" aria-pressed="false">Áudios</button></div>';
  panelHeader?.after(filterBar);
  if (folderBar) filterBar.after(folderBar);
  const typeFilters = filterBar.querySelector('.media-library-type-filters');
  const libraryToolbar = panel.querySelector('.media-library-toolbar');
  const dropHint = libraryToolbar?.querySelector('.muted-copy');
  if (typeFilters && dropHint) dropHint.replaceWith(typeFilters);
  const viewModes = panel.querySelector('.media-view-modes');
  const panelTools = panelHeader?.querySelector('.media-library-panel-tools');
  if (viewModes && panelTools) panelTools.appendChild(viewModes);
  const grid = panel.querySelector('.media-library-grid');
  if (grid) {
    const empty = document.createElement('div');
    empty.className = 'empty media-library-filter-empty';
    empty.dataset.mediaLibraryFilterEmpty = '';
    empty.hidden = true;
    empty.textContent = 'Nenhum arquivo encontrado.';
    grid.after(empty);
  }
  applyMediaLibraryFilters(panel);
  return root.innerHTML;
};

document.getElementById('content').addEventListener('input', (event) => {
  const input = event.target.closest('[data-media-library-search]');
  if (!input) return;
  state.mediaSearch = input.value;
  applyMediaLibraryFilters();
});
document.getElementById('content').addEventListener('click', (event) => {
  const target = event.target.closest('[data-action="media-type-filter"]');
  if (!target) return;
  state.mediaTypeFilter = ['ALL', 'IMAGE', 'VIDEO', 'AUDIO'].includes(String(target.dataset.mediaTypeFilter || '').toUpperCase()) ? String(target.dataset.mediaTypeFilter).toUpperCase() : 'ALL';
  applyMediaLibraryFilters();
});
document.getElementById('content').addEventListener('change', (event) => {
  const select = event.target.closest('[data-media-library-sort]');
  if (!select) return;
  state.mediaLibrarySort = select.value === 'oldest' ? 'oldest' : 'recent';
  sortMediaLibraryCards(document.getElementById('content'));
});

function tecRedesDriveFileMarkup(source, file) {
  const name = file.original_filename || file.name || 'Arquivo';
  const typeMeta = [file.media_type, mediaFileFormat(file)].filter(Boolean).join(' · ');
  const detailMeta = [mediaFileSize(file), mediaFileResolution(file)].filter(Boolean).join(' · ');
  const addedAt = file.added_at || file.created_at || file.createdTime || file.created_time || '';
  const verifiedAt = file.verified_at || file.syncedAt || file.synced_at || source.last_sync_at || '';
  const dateMeta = `<span class="google-drive-file-dates"><span class="google-drive-file-date"><b>Adicionado</b><time datetime="${escapeHtml(addedAt)}">${escapeHtml(addedAt ? date(addedAt) : '—')}</time></span><span class="google-drive-file-date"><b>Verificado</b><time datetime="${escapeHtml(verifiedAt)}">${escapeHtml(verifiedAt ? date(verifiedAt) : '—')}</time></span></span>`;
  const meta = `<small class="google-drive-file-meta"><span>${escapeHtml(typeMeta)}</span><span>${escapeHtml(detailMeta)}</span>${dateMeta}</small>`;
  return `<article class="google-drive-file" data-google-drive-file data-source-id="${escapeHtml(source.id)}" data-file-id="${escapeHtml(file.id)}" data-file-name="${escapeHtml(name)}" data-file-type="${escapeHtml(file.media_type)}" data-file-url="${escapeHtml(file.url)}"><div class="google-drive-file-preview">${mediaPreviewButton(file.url, file.media_type, name, file.thumbnail_url || file.url, { eager: true, drive: true })}</div><div class="google-drive-file-copy"><strong title="${escapeHtml(name)}">${escapeHtml(name)}</strong>${meta}</div></article>`;
}
function tecRedesDriveSourceMarkup(source, context = false) {
  const files = source.files || [];
  const status = source.status === 'ready' ? 'Sincronizada' : source.status === 'stale' ? 'Desatualizada' : 'Aguardando sincronização';
  const lastSyncAt = source.last_sync_at || source.snapshot_at || '';
  const syncMeta = lastSyncAt ? ` · Verificada ${date(lastSyncAt)}` : '';
  const isRandomOrder = source.order_mode === 'random';
  const orderActionLabel = isRandomOrder ? 'Ativar modo loop' : 'Ativar modo aleatório';
  const playlistPlaybackMode = source.playlist_playback_mode === 'ONE_PER_TURN' ? 'ONE_PER_TURN' : 'ALL';
  const sourceLink = source.folder_url || source.public_url || '';
  const sourceLinkLabel = source.folder_url ? 'Copiar link da pasta' : 'Copiar link público da fonte';
  const copyLinkButton = sourceLink ? `<span class="google-drive-copy-action"><button type="button" class="btn btn-ghost icon-btn" title="${sourceLinkLabel}" aria-label="${sourceLinkLabel}" data-action="google-drive-copy-link" data-source-link="${escapeHtml(sourceLink)}">${icon('copy')}</button><span class="google-drive-copy-feedback" aria-live="polite">Copiado</span></span>` : '';
  const orderButton = `<button type="button" class="btn btn-ghost icon-btn google-drive-order-icon" title="${orderActionLabel}" aria-label="${orderActionLabel}" data-action="google-drive-order" data-source-id="${escapeHtml(source.id)}" data-order-mode="${escapeHtml(source.order_mode || 'sequential')}">${icon(isRandomOrder ? 'shuffle' : 'loop')}</button>`;
  const playlistPlaybackControl = context ? `<div class="google-drive-source-playback"><div><strong>Exibição na playlist</strong><small>${source.playlist_attached ? 'Defina como esta pasta ocupa a vez dela.' : 'Escolha agora; a configuração será aplicada ao associar.'}</small></div><select data-google-drive-playback-mode data-source-id="${escapeHtml(source.id)}" data-persisted="${playlistPlaybackMode}" aria-label="Modo de exibição da pasta na playlist"><option value="ALL" ${playlistPlaybackMode === 'ALL' ? 'selected' : ''}>Todos os arquivos</option><option value="ONE_PER_TURN" ${playlistPlaybackMode === 'ONE_PER_TURN' ? 'selected' : ''}>Um arquivo por vez</option></select></div>` : '';
  return `<details class="google-drive-source" data-google-drive-source data-google-drive-search-text="${escapeHtml(normalizeSearch(source.name || ''))}" data-google-drive-source-id="${escapeHtml(source.id)}" data-playlist-attached="${source.playlist_attached ? 'true' : 'false'}"><summary draggable="true" data-google-drive-folder title="Arraste esta pasta para a playlist ao lado"><span class="google-drive-source-summary-icon">${icon('folder')}</span><span class="google-drive-source-summary-main"><strong>${escapeHtml(source.name)}</strong><small title="${escapeHtml(`${status}${syncMeta}`)}">${source.file_count || files.length} arquivo${(source.file_count || files.length) === 1 ? '' : 's'} · ${escapeHtml(status)}${escapeHtml(syncMeta)}</small></span><span class="google-drive-source-summary-actions">${copyLinkButton}${orderButton}<button type="button" class="btn btn-ghost icon-btn" title="Sincronizar pasta" aria-label="Sincronizar pasta" data-action="google-drive-sync" data-source-id="${escapeHtml(source.id)}">${icon('refresh')}</button><button type="button" class="btn btn-ghost icon-btn" title="Editar nome" aria-label="Editar nome" data-action="google-drive-edit" data-source-id="${escapeHtml(source.id)}">${icon('edit')}</button><button type="button" class="btn btn-danger icon-btn" title="Excluir pasta" aria-label="Excluir pasta" data-action="google-drive-delete" data-source-id="${escapeHtml(source.id)}">${icon('trash')}</button></span><span class="google-drive-source-chevron">⌄</span></summary><div class="google-drive-source-body">${playlistPlaybackControl}<div class="google-drive-file-grid">${files.length ? files.map((file) => tecRedesDriveFileMarkup(source, file)).join('') : '<div class="empty">Nenhum arquivo encontrado nessa pasta pública.</div>'}</div></div></details>`;
}
function tecRedesDriveContentMarkup(data, context = false) {
  const sources = data.sources || [];
  const count = sources.reduce((total, source) => total + Number(source.file_count || source.files?.length || 0), 0);
  const search = sources.length ? `<label class="google-drive-search-field"><span>Pesquisar pasta</span><input type="search" data-google-drive-search value="${escapeHtml(state.googleDriveSearch)}" placeholder="Nome da pasta" aria-label="Pesquisar pasta"></label>` : '';
  const empty = sources.length ? '<div class="empty google-drive-search-empty hidden" data-google-drive-search-empty>Nenhuma pasta encontrada para essa busca.</div>' : '';
  return `<section class="panel google-drive-panel"><div class="panel-header"><div><h3>${context ? 'Pastas públicas do Google Drive' : 'Google Drive conectado'}</h3><small>Arquivos sincronizados pelo servidor do Tec Redes · <span data-google-drive-source-count>${sources.length} pasta${sources.length === 1 ? '' : 's'}</span> · ${count} arquivo${count === 1 ? '' : 's'}</small></div>${context ? '' : '<span class="badge google-drive-server-badge">Servidor Tec Redes</span>'}</div>${search}<div class="google-drive-source-list">${sources.length ? sources.map((source) => tecRedesDriveSourceMarkup(source, context)).join('') : '<div class="empty"><strong>Nenhuma pasta pública cadastrada</strong>Adicione o link de uma pasta compartilhada como “qualquer pessoa com o link · leitor”.</div>'}${empty}</div></section>`;
}
function googleDriveOpenSourceIds() {
  return [...document.querySelectorAll('[data-google-drive-source][open]')]
    .map((source) => source.dataset.googleDriveSourceId)
    .filter(Boolean);
}
function restoreGoogleDriveOpenSources(root) {
  const sourceIds = new Set(state.googleDriveOpenSourceIds || []);
  if (!sourceIds.size) return;
  root.querySelectorAll('[data-google-drive-source]').forEach((source) => {
    if (sourceIds.has(source.dataset.googleDriveSourceId)) source.open = true;
  });
  state.googleDriveOpenSourceIds = [];
}
function googleDriveStandaloneShellMarkup() {
 return `<div class="google-drive-page"><div class="view-header"><div><h2>Google Drive</h2><p>Use pastas públicas para alimentar o Tech Player.</p></div><div class="view-actions"><button class="btn btn-primary" data-action="google-drive-new">${icon('plus')}<span>Adicionar pasta pública</span></button></div></div><div data-google-drive-view><section class="panel"><div class="empty">Carregando pastas públicas…</div></section></div></div>`;
}
function googleDrivePlaylistShellMarkup() {
  return `<div class="playlist-context-source google-drive-playlist-source" data-google-drive-playlist-source><div class="playlist-source-heading"><div><h3>Google Drive</h3><small>Arraste uma pasta pública para a playlist ao lado.</small></div><button class="btn btn-secondary" data-action="google-drive-new">${icon('plus')}<span>Adicionar pasta pública</span></button></div><div data-google-drive-context-body><div class="empty">Carregando pastas públicas…</div></div></div>`;
}
async function hydrateTecRedesDrive(root) {
  if (!root || root.dataset.googleDriveHydration) return;
  root.dataset.googleDriveHydration = 'loading';
  const body = root.querySelector('[data-google-drive-view], [data-google-drive-context-body]');
  if (!body) return;
  try {
    const playlistId = root.closest('[data-playlist-editor]')?.dataset.playlistId || '';
    const data = await request(`/api/org/google-drive/public-sources${playlistId ? `?playlistId=${encodeURIComponent(playlistId)}` : ''}`);
    preloadTecRedesDriveThumbnails(data.sources);
    body.innerHTML = tecRedesDriveContentMarkup(data, Boolean(root.querySelector('[data-google-drive-context-body]')));
    applyGoogleDriveSearch(body);
    restoreGoogleDriveOpenSources(body);
    root.dataset.googleDriveHydration = 'ready';
    bindVideoThumbnails(root);
  } catch (error) {
    body.innerHTML = `<div class="panel"><div class="empty"><strong>Google Drive indisponível</strong>${escapeHtml(error.message || 'Não foi possível carregar as pastas públicas.')}</div></div>`;
    root.dataset.googleDriveHydration = 'error';
  }
}
const tecRedesDriveBasePlaceholder = loadProgrammingPlaceholder;
loadProgrammingPlaceholder = function loadProgrammingPlaceholderWithTecRedesDrive(section) {
  if (section === 'drive') return state.view === 'playlists' && state.playlistId ? googleDrivePlaylistShellMarkup() : googleDriveStandaloneShellMarkup();
  return tecRedesDriveBasePlaceholder(section);
};
const tecRedesDriveBaseContextMarkup = playlistContextualSourceMarkup;
playlistContextualSourceMarkup = function playlistContextualSourceMarkupWithTecRedesDrive(source) {
  if (source === 'drive') return googleDrivePlaylistShellMarkup();
  return tecRedesDriveBaseContextMarkup(source);
};
const tecRedesDriveObserver = new MutationObserver(() => {
  document.querySelectorAll('[data-google-drive-view], [data-google-drive-playlist-source]').forEach((root) => {
    const owner = root.matches('[data-google-drive-playlist-source]') ? root : root.closest('[data-google-drive-playlist-source]') || root.parentElement;
    if (owner && !owner.dataset.googleDriveHydration) void hydrateTecRedesDrive(owner);
  });
});
tecRedesDriveObserver.observe(document.getElementById('content'), { childList: true, subtree: true });

function googleDriveSourceForm(source = null) {
  return `<p class="muted-copy">A pasta precisa estar compartilhada como “qualquer pessoa com o link · leitor”. A autenticação fica no Tech Player e a sincronização pública continua no servidor do Tec Redes.</p><div class="field"><label>Nome da pasta</label><input name="name" maxlength="140" required value="${escapeHtml(source?.name || '')}" placeholder="Google Drive da empresa"></div>${source ? '' : '<div class="field"><label>Link da pasta pública</label><input name="folderUrl" type="url" maxlength="600" required placeholder="https://drive.google.com/drive/folders/..."></div>'}`;
}
async function openTecRedesDriveSourceEditor(sourceId = '') {
  let source = null;
  if (sourceId) source = (await request('/api/org/google-drive/public-sources')).sources?.find((item) => item.id === sourceId) || null;
  openModal(source ? 'Editar pasta pública' : 'Adicionar pasta pública', googleDriveSourceForm(source), 'Salvar', async (form) => {
    const body = Object.fromEntries(form.entries());
    const endpoint = source ? `/api/org/google-drive/public-sources/${encodeURIComponent(source.id)}` : '/api/org/google-drive/public-sources';
    await request(endpoint, { method: source ? 'PATCH' : 'POST', body: JSON.stringify(body) });
    toast(source ? 'Pasta pública atualizada.' : 'Pasta pública adicionada.');
  });
}
const tecRedesDriveBaseDropHandler = handleMediaDrop;
let activeGoogleDriveDragPayload = null;
function googleDriveFolderDragPayload(target) {
  const driveFolder = target?.closest?.('[data-google-drive-folder]');
  if (!driveFolder || target.closest?.('[data-action]')) return null;
  const source = driveFolder.closest('[data-google-drive-source]');
  const sourceId = source?.dataset.googleDriveSourceId || '';
  if (!sourceId) return null;
  return {
    sourceId,
    sourceName: source?.querySelector('.google-drive-source-summary-main strong')?.textContent?.trim() || 'Pasta do Google Drive',
    playbackMode: source?.querySelector('[data-google-drive-playback-mode]')?.value || 'ALL'
  };
}
handleMediaDrop = async function handleMediaDropWithTecRedesDrive(event) {
  const driveFolderPayload = readDataTransferJson(event.dataTransfer, ['application/x-tecplay-google-drive-folder']) || activeGoogleDriveDragPayload;
  const playlistZone = event.target.closest?.('[data-playlist-items]') || event.target.closest?.('[data-playlist-dropzone]');
  if (!driveFolderPayload || !playlistZone) return tecRedesDriveBaseDropHandler(event);
  activeGoogleDriveDragPayload = null;
  event.preventDefault();
  event.stopImmediatePropagation();
  clearMediaDropIndicators();
  try {
    const editor = document.querySelector('[data-playlist-editor]');
    if (!editor) return true;
    const playlistId = editor.dataset.playlistId;
    const list = event.target.closest?.('[data-playlist-items]') || document.querySelector('[data-playlist-items]');
    const insertAt = playlistDropInsertAt(event, list, driveFolderPayload.sourceId);
    const result = await request(`/api/org/google-drive/public-sources/${encodeURIComponent(driveFolderPayload.sourceId)}/attach-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId, playbackMode: driveFolderPayload.playbackMode || 'ALL', insertAt }) });
    state.view = 'playlists';
    state.playlistId = playlistId;
    state.lastPlaylistId = playlistId;
    state.playlistSection = 'drive';
    state.playlistLibrarySource = 'drive';
    state.programmingExpanded = true;
    state.contentsExpanded = false;
    await renderView();
    const folderName = driveFolderPayload.sourceName || 'Pasta do Google Drive';
    toast(result.added ? `${folderName} associada à playlist com ${result.added} arquivo${result.added === 1 ? '' : 's'}.` : `${folderName} já estava associada à playlist.`);
  } catch (error) { toast(error.message, true); }
  return true;
};
document.getElementById('content').addEventListener('pointerdown', (event) => {
  const payload = googleDriveFolderDragPayload(event.target);
  if (payload) activeGoogleDriveDragPayload = payload;
}, true);
document.getElementById('content').addEventListener('click', (event) => {
  if (googleDriveFolderDragPayload(event.target) && !document.querySelector('[data-google-drive-source].is-dragging')) activeGoogleDriveDragPayload = null;
}, true);
document.getElementById('content').addEventListener('dragstart', (event) => {
  const payload = googleDriveFolderDragPayload(event.target);
  if (payload) {
    activeGoogleDriveDragPayload = payload;
    event.dataTransfer.setData('application/x-tecplay-google-drive-folder', JSON.stringify(payload));
    event.dataTransfer.setData('text/plain', JSON.stringify(payload));
    event.dataTransfer.effectAllowed = 'copy';
    payload.sourceId && document.querySelector(`[data-google-drive-source][data-google-drive-source-id="${CSS.escape(payload.sourceId)}"]`)?.classList.add('is-dragging');
    return;
  }
});
document.getElementById('content').addEventListener('dragend', (event) => { event.target.closest('[data-google-drive-folder]')?.closest('[data-google-drive-source]')?.classList.remove('is-dragging'); activeGoogleDriveDragPayload = null; });
document.getElementById('content').addEventListener('pointerover', (event) => {
  const target = event.target.closest?.('[data-drive-preview-target]');
  if (!target || (event.relatedTarget && target.contains(event.relatedTarget)) || target.dataset.mediaType !== 'IMAGE') return;
  void preloadDriveImage(target.dataset.mediaUrl, 'high');
});
async function copyTextToClipboard(value) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const input = document.createElement('textarea');
  input.value = value;
  input.setAttribute('readonly', '');
  input.style.position = 'fixed';
  input.style.opacity = '0';
  document.body.appendChild(input);
  input.select();
  const copied = document.execCommand('copy');
  input.remove();
  if (!copied) throw new Error('Não foi possível copiar o link.');
}
const googleDriveCopyFeedback = new WeakMap();
function showGoogleDriveCopyFeedback(button) {
  const previous = googleDriveCopyFeedback.get(button);
  if (previous?.timer) window.clearTimeout(previous.timer);
  const original = previous?.original || {
    html: button.innerHTML,
    title: button.title,
    ariaLabel: button.getAttribute('aria-label') || ''
  };
  button.classList.add('is-copied');
  const feedback = button.parentElement?.querySelector('.google-drive-copy-feedback');
  if (feedback) feedback.classList.add('is-visible');
  button.title = 'Link copiado';
  const timer = window.setTimeout(() => {
    if (document.body.contains(button)) {
      button.classList.remove('is-copied');
      feedback?.classList.remove('is-visible');
      button.title = original.title;
      if (original.ariaLabel) button.setAttribute('aria-label', original.ariaLabel); else button.removeAttribute('aria-label');
    }
    googleDriveCopyFeedback.delete(button);
  }, 1000);
  googleDriveCopyFeedback.set(button, { original, timer });
}
document.getElementById('content').addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action]');
  const action = target?.dataset.action;
  if (!target || !['google-drive-new', 'google-drive-edit', 'google-drive-sync', 'google-drive-delete', 'google-drive-order', 'google-drive-copy-link'].includes(action)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  try {
    const sourceId = target.dataset.sourceId;
    if (action === 'google-drive-new') return await openTecRedesDriveSourceEditor();
    if (action === 'google-drive-edit') return await openTecRedesDriveSourceEditor(sourceId);
    if (action === 'google-drive-copy-link') { await copyTextToClipboard(target.dataset.sourceLink || ''); showGoogleDriveCopyFeedback(target); return; }
    if (action === 'google-drive-sync') { target.disabled = true; await request(`/api/org/google-drive/public-sources/${encodeURIComponent(sourceId)}/sync`, { method: 'POST' }); toast('Pasta pública sincronizada.'); return await renderView(); }
    if (action === 'google-drive-order') { const next = target.dataset.orderMode === 'random' ? 'sequential' : 'random'; const openSources = googleDriveOpenSourceIds(); await request(`/api/org/google-drive/public-sources/${encodeURIComponent(sourceId)}`, { method: 'PATCH', body: JSON.stringify({ orderMode: next }) }); state.googleDriveOpenSourceIds = openSources; toast(next === 'random' ? 'Ordem aleatória ativada.' : 'Ordem sequencial ativada.'); return await renderView(); }
    if (action === 'google-drive-delete') { if (!confirm('Excluir esta pasta pública do Tech Player? O vínculo com o servidor do Tec Redes será removido.')) return; await request(`/api/org/google-drive/public-sources/${encodeURIComponent(sourceId)}`, { method: 'DELETE' }); toast('Pasta pública excluída.'); return await renderView(); }
  } catch (error) { toast(error.message, true); }
});
document.getElementById('content').addEventListener('change', async (event) => {
  const select = event.target.closest('[data-google-drive-playback-mode]');
  if (!select) return;
  const source = select.closest('[data-google-drive-source]');
  const editor = document.querySelector('[data-playlist-editor]');
  if (!source || !editor || source.dataset.playlistAttached !== 'true' || select.dataset.persisted === select.value) return;
  try {
    await request(`/api/org/google-drive/public-sources/${encodeURIComponent(source.dataset.googleDriveSourceId)}/playlist-mode`, { method: 'PATCH', body: JSON.stringify({ playlistId: editor.dataset.playlistId, playbackMode: select.value }) });
    select.dataset.persisted = select.value;
    toast(select.value === 'ONE_PER_TURN' ? 'A pasta exibirá um arquivo por vez.' : 'A pasta exibirá todos os arquivos em sequência.');
  } catch (error) {
    select.value = select.dataset.persisted || 'ALL';
    toast(error.message, true);
  }
});

// Módulos reaproveitados no TechPlay: a interface usa os mesmos conceitos do
// produto de referência, mas lê e grava apenas recursos da organização atual.
const baseTechPlayDriveContentMarkup = tecRedesDriveContentMarkup;
tecRedesDriveContentMarkup = function techPlayDriveContentMarkup(data, context = false) {
  return baseTechPlayDriveContentMarkup(data, context)
    .replaceAll('servidor do Tec Redes', 'integração pública')
    .replaceAll('Servidor Tec Redes', 'Google Drive público')
    .replaceAll('Tech Play', 'Tech Player');
};
const baseTechPlayDriveSourceForm = googleDriveSourceForm;
googleDriveSourceForm = function techPlayDriveSourceForm(source = null) {
  return baseTechPlayDriveSourceForm(source)
    .replace('O Tech Play mantém a autenticação local e reaproveita a sincronização do servidor do Tec Redes.', 'A autenticação fica no Tech Player e a sincronização pública continua no servidor do Tec Redes.')
    .replace('Tech Play', 'Tech Player');
};
const TECHPLAY_MODULE_UI_CATALOG = Object.freeze({
  frame: { label: 'Diagramação', icon: 'layout', description: 'Modelos para dividir a tela em regiões e posicionar cada mídia.', actionLabel: 'Nova diagramação', emptyTitle: 'Nenhuma diagramação criada', emptyCopy: 'Escolha um modelo pronto e associe as mídias às regiões da playlist.', types: [['layout', 'Layout de tela']] },
  youtube: { label: 'YouTube', icon: 'youtube', description: 'Canais, playlists, vídeos e lives para exibição nos players.', actionLabel: 'Adicionar conteúdo', emptyTitle: 'Nenhum conteúdo do YouTube configurado', emptyCopy: 'Adicione um canal, playlist, vídeo ou live para começar.', types: [['live', 'Live YouTube'], ['channel', 'Canal'], ['playlist', 'Playlist'], ['video', 'Vídeo']] },
  instagram: { label: 'Instagram', icon: 'instagram', description: 'Fotos, Reels e Stories em um único módulo.', actionLabel: 'Adicionar fonte', emptyTitle: 'Nenhum conteúdo do Instagram configurado', emptyCopy: 'Conecte um perfil ou cadastre uma fonte para começar.', types: [['profile', 'Perfil'], ['photos', 'Fotos'], ['reels', 'Reels'], ['stories', 'Stories']] },
  tiktok: { label: 'TikTok', icon: 'tiktok', description: 'Contas e playlists públicas do TikTok para os players.', actionLabel: 'Adicionar conteúdo', emptyTitle: 'Nenhum recurso do TikTok configurado', emptyCopy: 'Use as áreas de contas ou playlists para começar.', types: [['account', 'Conta TikTok'], ['playlist', 'Playlist TikTok'], ['video', 'Vídeo'], ['profile', 'Perfil'], ['collection', 'Coleção']] },
  music: { label: 'Música / Rádio', icon: 'music', description: 'Playlists musicais e rádios online para a programação.', actionLabel: 'Adicionar fonte', emptyTitle: 'Nenhuma música ou rádio configurada', emptyCopy: 'Cadastre uma playlist ou uma rádio para começar.', types: [['playlist', 'Playlist musical'], ['radio', 'Rádio online']] },
  weather: { label: 'Previsão do tempo', icon: 'weather', description: 'Cidades e configurações de previsão do tempo.', actionLabel: 'Adicionar cidade', emptyTitle: 'Nenhuma previsão configurada', emptyCopy: 'Adicione uma cidade para começar.', types: [['city', 'Cidade']] },
  flights: { label: 'Voos', icon: 'flights', description: 'Aeroportos para exibir chegadas e partidas.', actionLabel: 'Adicionar aeroporto', emptyTitle: 'Nenhum aeroporto configurado', emptyCopy: 'Adicione um aeroporto para começar.', types: [['airport', 'Aeroporto']] },
  championships: { label: 'Campeonatos', icon: 'trophy', description: 'Competições esportivas para os terminais.', actionLabel: 'Adicionar campeonato', emptyTitle: 'Nenhum campeonato configurado', emptyCopy: 'Adicione um campeonato para começar.', types: [['competition', 'Campeonato']] },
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
    ['devices', 'Dispositivos Ativos', 'simulator'],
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
  if (!visible.length) return `<div class="empty techplay-reference-empty"><div class="techplay-module-empty-icon">${icon(techPlayModuleUi(moduleKey)?.icon || 'folder')}</div><strong>Nenhum recurso configurado</strong><span>Esta área começa vazia no Tech Player. Adicione uma referência para começar.</span></div>`;
  return `<div class="techplay-reference-resource-list">${visible.map((resource) => {
    const typeLabel = resource.resource_type_label || techPlayModuleTypeLabel(techPlayModuleUi(moduleKey), resource.resource_type);
    const reference = resource.identifier || resource.url || 'Sem referência pública';
    const management = techPlayModuleCanManage() ? `<button class="btn btn-ghost icon-btn" type="button" title="Editar" aria-label="Editar" data-action="techplay-reference-edit" data-module-key="${escapeHtml(moduleKey)}" data-resource-id="${escapeHtml(resource.id)}">${icon('edit')}</button><button class="btn btn-danger icon-btn" type="button" title="Excluir" aria-label="Excluir" data-action="techplay-reference-delete" data-module-key="${escapeHtml(moduleKey)}" data-resource-id="${escapeHtml(resource.id)}">${icon('trash')}</button>` : '';
    const playlistAction = context ? (resource.attached
      ? `<button class="btn btn-ghost icon-btn" type="button" title="Remover da playlist" aria-label="Remover da playlist" data-action="techplay-module-detach" data-module-key="${escapeHtml(moduleKey)}" data-resource-id="${escapeHtml(resource.id)}">${icon('close')}</button>`
      : `<button class="btn btn-primary icon-btn" type="button" title="Adicionar à playlist" aria-label="Adicionar à playlist" data-action="techplay-module-attach" data-module-key="${escapeHtml(moduleKey)}" data-resource-id="${escapeHtml(resource.id)}">${icon('plus')}</button>`) : '';
    return `<article class="techplay-reference-resource ${resource.attached ? 'is-attached' : ''}" data-techplay-module-resource data-module-key="${escapeHtml(moduleKey)}" data-resource-id="${escapeHtml(resource.id)}" data-techplay-reference-resource data-resource-type="${escapeHtml(resource.resource_type || '')}"><div class="techplay-reference-resource-icon">${icon(techPlayModuleUi(moduleKey)?.icon || 'folder')}</div><div class="techplay-reference-resource-copy"><strong title="${escapeHtml(resource.name)}">${escapeHtml(resource.name)}</strong><span>${escapeHtml(typeLabel)} · ${escapeHtml(reference)}${resource.attached ? ' · Na playlist' : ''}</span><small>Adicionado ${escapeHtml(date(resource.created_at))} · Verificado ${escapeHtml(date(resource.updated_at))}</small></div><div class="actions">${playlistAction}<button class="btn btn-ghost icon-btn" type="button" title="Visualizar" aria-label="Visualizar" data-action="techplay-reference-preview" data-module-key="${escapeHtml(moduleKey)}" data-resource-id="${escapeHtml(resource.id)}">${icon('eye')}</button>${management}</div></article>`;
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
    const management = techPlayModuleCanManage() ? `<button class="btn btn-danger icon-btn" type="button" title="Finalizar live" aria-label="Finalizar live" data-action="techplay-youtube-live-stop" data-resource-id="${escapeHtml(resource.id)}" ${statusClass === 'is-muted' ? 'disabled' : ''}>${icon('close')}</button>` : '';
    const copy = streamUrl ? `<span class="techplay-youtube-live-copy"><button class="btn btn-ghost icon-btn" type="button" title="Copiar link HLS" aria-label="Copiar link HLS" data-action="techplay-youtube-live-copy" data-copy-value="${escapeHtml(streamUrl)}">${icon('copy')}</button><span class="techplay-youtube-live-copy-feedback" role="status" aria-live="polite"></span></span>` : '';
    return `<article class="techplay-youtube-live-card ${resource.attached ? 'is-attached' : ''}" data-techplay-module-resource data-module-key="youtube" data-resource-id="${escapeHtml(resource.id)}" data-resource-type="live"><div class="techplay-youtube-live-card-header"><div class="techplay-youtube-live-card-title"><div class="techplay-youtube-live-icon">${icon('video')}</div><div><strong title="${escapeHtml(resource.name)}">${escapeHtml(resource.name)}</strong><span>${escapeHtml(resource.identifier || 'ID não informado')}${channel}${resource.attached ? ' · Na playlist' : ''}</span></div></div><span class="techplay-youtube-live-status ${statusClass}">${statusLabel}</span></div><div class="techplay-youtube-live-meta"><span>Adicionado ${escapeHtml(date(resource.created_at))}</span><span>Verificado ${escapeHtml(date(resource.updated_at))}</span></div>${streamUrl ? `<div class="techplay-youtube-live-link"><label>Link para o player</label><div><input type="text" readonly value="${escapeHtml(streamUrl)}" aria-label="Link HLS da live">${copy}</div></div>` : ''}<div class="actions techplay-youtube-live-actions">${resource.url ? `<a class="btn btn-ghost icon-btn" href="${escapeHtml(resource.url)}" target="_blank" rel="noopener noreferrer" title="Abrir origem no YouTube" aria-label="Abrir origem no YouTube">${icon('eye')}</a>` : ''}${playlistAction}${management}</div></article>`;
  }).join('')}</div>` : `<div class="empty techplay-youtube-live-empty"><div class="techplay-module-empty-icon">${icon('video')}</div><strong>Nenhuma live gerada ainda.</strong><span>Cole um link de live do YouTube acima para gerar o endereço do player.</span></div>`;
  return `<div class="techplay-reference-tool-panel techplay-youtube-live-panel"><div class="techplay-reference-section-heading"><div><h4>Lives do YouTube</h4><small>Gere o link HLS usando o servidor do Tech Redes; os registros ficam salvos somente no Tech Player.</small></div><span class="badge">${lives.length} ${lives.length === 1 ? 'live' : 'lives'}</span></div><form class="techplay-youtube-live-create-form" data-techplay-youtube-live-form><label class="techplay-youtube-live-url-field"><span>Link da live do YouTube</span><input name="youtubeUrl" type="url" maxlength="600" required placeholder="https://www.youtube.com/watch?v=..."></label><button class="btn btn-primary" type="submit">${icon('plus')}<span>Gerar live</span></button></form><div class="techplay-youtube-live-message" data-techplay-youtube-live-message role="status" aria-live="polite"></div>${cards}</div>`;
}
function techPlayReferenceYoutubePanel(action, resources, context = false) {
  if (action === 'devices') return `<div class="techplay-reference-status-panel"><div class="techplay-reference-status-icon">${icon('simulator')}</div><strong>Nenhum dispositivo ativo</strong><span>Os dispositivos conectados ao Tech Player aparecerão aqui quando forem ativados.</span></div>`;
  if (action === 'download') return `<div class="techplay-reference-tool-panel"><h4>Baixar mídia</h4><p>Informe um link público para preparar a mídia no ambiente do Tech Player.</p><div class="techplay-reference-inline-form"><input type="url" data-techplay-reference-url placeholder="https://youtube.com/watch?v=..." aria-label="Link do YouTube"><button class="btn btn-secondary" type="button" data-action="techplay-reference-tool" data-tool="download">Preparar</button></div><div class="techplay-reference-tool-message" data-techplay-reference-message></div></div>`;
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
  const storyHint = action === 'stories' ? '<div class="techplay-reference-note">Stories exigem uma conta autorizada. O cadastro permanece local ao Tech Player.</div>' : '';
  return `<div class="techplay-reference-tool-panel"><div class="techplay-reference-section-heading"><div><h4>${escapeHtml(techPlayReferenceActionTitle('instagram', action))}</h4><small>Fontes e metadados separados por organização.</small></div><span class="badge">0 ativos</span></div>${storyHint}${techPlayReferenceCreateForm('instagram', kind, resources)}${techPlayReferenceResourceRows(resources, 'instagram', kind)}</div>`;
}
function techPlayReferenceMusicPanel(panel, resources) {
  if (panel === 'radio-search') return `<section class="techplay-reference-tool-panel"><div class="techplay-reference-section-heading"><div><h4>Buscar rádio online</h4><small>Pesquisar sem armazenar áudio.</small></div></div><div class="techplay-reference-radio-search"><input type="search" data-techplay-reference-radio-name placeholder="Nome da rádio"><select data-techplay-reference-radio-country aria-label="País"><option>Brasil</option><option>Todos os países</option><option>Portugal</option><option>Estados Unidos</option></select><select data-techplay-reference-radio-genre aria-label="Gênero"><option>Todos os gêneros</option><option>Sertanejo</option><option>Pop</option><option>Rock</option><option>Notícias</option><option>Gospel</option></select><button class="btn btn-secondary" type="button" data-action="techplay-reference-radio-search">Pesquisar</button></div><div class="techplay-reference-radio-results" data-techplay-reference-radio-results><div class="empty">Pesquise para carregar as rádios disponíveis.</div></div></section>`;
  return `<section class="techplay-reference-tool-panel"><div class="techplay-reference-section-heading"><div><h4>Criar minha playlist</h4><small>Adicionar arquivos MP3 próprios.</small></div></div>${techPlayReferenceCreateForm('music', 'playlist', resources)}${techPlayReferenceResourceRows(resources, 'music', 'playlist')}</section>`;
}
function techPlayReferenceModalMarkup(moduleKey, action, resources, panel = '') {
  const module = techPlayModuleUi(moduleKey);
  const title = moduleKey === 'youtube' ? `YouTube · ${techPlayReferenceActionTitle(moduleKey, action)}` : moduleKey === 'instagram' ? `Instagram · ${techPlayReferenceActionTitle(moduleKey, action)}` : moduleKey === 'music' ? 'Música / Rádio' : `${module?.label || 'Módulo'} · ${techPlayReferenceActionTitle(moduleKey, action)}`;
  const activePanel = panel || (moduleKey === 'music' ? 'radio-search' : action);
  let body = '';
  if (moduleKey === 'youtube') body = techPlayReferenceYoutubePanel(action, resources);
  else if (moduleKey === 'instagram') body = techPlayReferenceInstagramPanel(action, resources);
  else if (moduleKey === 'music') body = `<div class="techplay-reference-storage"><span>Armazenamento <strong>0 B / 6.00 GB</strong></span><span>Disponível <strong>6.00 GB</strong></span><span>Playlists <strong>${resources.filter((item) => item.resource_type === 'playlist').length}/10</strong></span></div><div class="techplay-reference-choice-grid"><button type="button" class="techplay-reference-choice ${activePanel === 'radio-search' ? 'is-active' : ''}" data-action="techplay-reference-panel" data-reference-panel="radio-search"><span>${icon('music')}</span><strong>Buscar Rádio Online</strong><small>Pesquisar sem armazenar áudio</small></button><button type="button" class="techplay-reference-choice ${activePanel === 'playlist-create' ? 'is-active' : ''}" data-action="techplay-reference-panel" data-reference-panel="playlist-create"><span>${icon('playlists')}</span><strong>Criar Minha Playlist</strong><small>Adicionar arquivos MP3 próprios</small></button></div>${techPlayReferenceMusicPanel(activePanel, resources)}`;
  else body = `<div class="techplay-reference-tool-panel"><div class="techplay-reference-section-heading"><div><h4>${escapeHtml(techPlayReferenceActionTitle(moduleKey, action))}</h4><small>Dados separados por organização e sem importação do Tech Hits.</small></div></div>${techPlayReferenceCreateForm(moduleKey, action, resources)}${techPlayReferenceResourceRows(resources, moduleKey, action)}</div>`;
  return `<div class="modal-backdrop techplay-reference-modal-backdrop" data-techplay-reference-backdrop><section class="modal techplay-reference-modal" role="dialog" aria-modal="true" aria-labelledby="techplayReferenceModalTitle" data-techplay-reference-modal data-module-key="${escapeHtml(moduleKey)}" data-reference-action="${escapeHtml(action)}" data-reference-panel="${escapeHtml(activePanel)}"><div class="modal-header"><div><h3 id="techplayReferenceModalTitle">${escapeHtml(title)}</h3><p>Estrutura reaproveitada do Tech Hits · dados locais do Tech Player</p></div><button class="btn btn-ghost icon-btn" type="button" title="Fechar" aria-label="Fechar" data-action="techplay-reference-close">${icon('close')}</button></div><div class="modal-body techplay-reference-modal-body">${body}<div class="techplay-reference-modal-message" role="status" aria-live="polite"></div></div></section></div>`;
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
  const search = isAccounts ? '' : `<div class="techplay-tiktok-modal-search"><input type="search" data-techplay-tiktok-search placeholder="Pesquisar playlist pelo nome..." autocomplete="off" aria-label="Pesquisar playlist pelo nome"><button class="btn btn-ghost icon-btn" type="button" title="Limpar pesquisa" aria-label="Limpar pesquisa" data-action="techplay-tiktok-search-clear">${icon('close')}</button></div><small class="techplay-tiktok-search-result" data-techplay-tiktok-search-result>Exibindo ${filtered.length} de ${filtered.length} playlists</small>`;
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
  return `<div class="${wrapper} techplay-tiktok-heading"><div><div class="techplay-tiktok-title">${title}</div><${context ? 'small' : 'p'}>${escapeHtml(module.description)}</${context ? 'small' : 'p'}></div>${context ? techPlayTikTokQuickActions() : ''}</div>`;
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
    ? document.querySelector('[data-playlist-editor]')?.dataset.orgId || state.playlistOrganizationId || ''
    : '';
  return organizationId ? `/api/organizations/${encodeURIComponent(organizationId)}` : '/api/org';
}
function techPlayModulePath(moduleKey, suffix = '') { return `${techPlayModuleBasePath()}/techplay/modules/${encodeURIComponent(moduleKey)}${suffix}`; }
function preloadPlaylistEditorData(playlistId, orgId) {
  if (!playlistId) return;
  const base = playlistBase(orgId);
  void requestCached(`${base}/playlists/${encodeURIComponent(playlistId)}`);
  void requestCached(`${base}/media?includeFolders=1`);
}
function preloadProgrammingData(playlistId = '') {
  if (!state.user) return;
  const organizationId = state.playlistOrganizationId || state.user.organizationId || '';
  const playlistsPath = state.user.role === 'SUPER_ADMIN' ? `/api/admin/playlists${organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : ''}` : '/api/org/playlists';
  const base = playlistBase(organizationId);
  void requestCached(playlistsPath).then((data) => {
    preloadPlaylistPreviewImages(data.playlists || []);
    const selected = (data.playlists || []).find((playlist) => playlist.id === (playlistId || state.lastPlaylistId)) || data.playlists?.[0];
    if (selected) preloadPlaylistEditorData(selected.id, selected.organization_id || organizationId);
  }).catch(() => {});
  void requestCached(`${base}/media/folders`).catch(() => {});
  void requestCached(`${base}/media`).catch(() => {});
  void requestCached(`${base}/media?includeFolders=1`).catch(() => {});
  TECHPLAY_MODULE_UI_KEYS.forEach((moduleKey) => {
    const query = playlistId ? `?playlistId=${encodeURIComponent(playlistId)}` : '';
    void requestCached(`${techPlayModulePath(moduleKey)}${query}`).catch(() => {});
  });
}
function techPlayModuleResourceCard(resource, module, context = false) {
  const canManage = techPlayModuleCanManage();
  const attached = Boolean(resource.attached);
  const targetButton = context
    ? (attached
      ? `<button class="btn btn-ghost icon-btn" title="Remover da playlist" aria-label="Remover da playlist" data-action="techplay-module-detach" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.id)}">${icon('close')}</button>`
      : `<button class="btn btn-primary icon-btn" title="Adicionar à playlist" aria-label="Adicionar à playlist" data-action="techplay-module-attach" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.id)}">${icon('plus')}</button>`)
    : '';
  const resourceLabel = resource.module_key === 'frame' ? 'diagramação' : 'recurso';
  const management = canManage ? `<button class="btn btn-ghost icon-btn" title="Editar ${resourceLabel}" aria-label="Editar ${resourceLabel}" data-action="techplay-module-edit" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.id)}">${icon('edit')}</button><button class="btn btn-danger icon-btn" title="Excluir ${resourceLabel}" aria-label="Excluir ${resourceLabel}" data-action="techplay-module-delete" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.id)}">${icon('trash')}</button>` : '';
  const link = resource.url ? `<a class="techplay-module-resource-link" href="${escapeHtml(resource.url)}" target="_blank" rel="noopener noreferrer">Abrir fonte</a>` : '';
  const identifier = resource.identifier ? `<small>${escapeHtml(resource.identifier)}</small>` : '';
  const typeLabel = resource.resource_type_label || techPlayModuleTypeLabel(module, resource.resource_type);
  return `<article class="techplay-module-resource-card ${attached ? 'is-attached' : ''}" draggable="${context ? 'true' : 'false'}" data-techplay-module-resource data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.id)}" data-resource-name="${escapeHtml(resource.name)}" data-resource-type="${escapeHtml(resource.resource_type || '')}"><div class="techplay-module-resource-icon">${icon(module.icon)}</div><div class="techplay-module-resource-copy"><strong title="${escapeHtml(resource.name)}">${escapeHtml(resource.name)}</strong><span data-resource-type-label>${escapeHtml(typeLabel)}${attached ? ' · Nesta playlist' : ''}</span>${identifier}${link}</div><div class="actions techplay-module-resource-actions">${targetButton}${management}</div></article>`;
}
function techPlayModuleBodyMarkup(data, context = false) {
  const module = techPlayModuleUi(data?.module?.key || data?.moduleKey);
  if (!module) return '<div class="panel"><div class="empty">Módulo indisponível.</div></div>';
  const moduleKey = moduleKeyFromUi(module);
  const resources = data.resources || [];
  const filter = module.types.length > 1 ? `<div class="techplay-module-filters" role="group" aria-label="Filtrar fontes do módulo"><button type="button" class="techplay-module-filter is-active" data-action="techplay-module-filter" data-module-filter="ALL">Todos</button>${module.types.map(([key, label]) => `<button type="button" class="techplay-module-filter" data-action="techplay-module-filter" data-module-filter="${escapeHtml(key)}">${escapeHtml(label)}</button>`).join('')}</div>` : '';
  const resourceCountLabel = moduleKey === 'frame' ? (resources.length === 1 ? 'diagramação disponível' : 'diagramações disponíveis') : (resources.length === 1 ? 'recurso configurado' : 'recursos configurados');
  return `<section class="panel techplay-module-panel" data-techplay-module-panel data-module-key="${escapeHtml(moduleKey)}"><div class="panel-header"><div><h3>${escapeHtml(module.label)}</h3><small>${resources.length} ${resourceCountLabel}${moduleKey === 'frame' ? '' : ' · dados separados por organização'}</small></div>${context ? '<span class="badge">Biblioteca</span>' : ''}</div>${filter}<div class="techplay-module-resource-list">${resources.length ? resources.map((resource) => techPlayModuleResourceCard(resource, module, context)).join('') : `<div class="empty"><div class="techplay-module-empty-icon">${icon(module.icon)}</div><strong>${escapeHtml(module.emptyTitle)}</strong><span>${escapeHtml(module.emptyCopy)}</span></div>`}</div></section>`;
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
function frameLayoutCanvasMarkup(layout, variant = 'mini') {
  const zones = Array.isArray(layout?.zones) ? layout.zones : [];
  const vertical = String(layout?.orientation || '').toLowerCase() === 'portrait' || layout?.aspectRatio === '9:16' || /portrait/.test(String(layout?.key || ''));
  return `<div class="frame-layout-canvas frame-layout-canvas--${escapeHtml(variant)}${vertical ? ' is-portrait' : ''}" aria-hidden="true">${zones.map((zone, index) => `<span class="frame-layout-canvas-zone" ${variant === 'large' ? `data-frame-zone-index="${index}"` : ''} style="left:${Number(zone.x) || 0}%;top:${Number(zone.y) || 0}%;width:${Number(zone.width) || 0}%;height:${Number(zone.height) || 0}%">${variant === 'large' ? `${escapeHtml(zone.label)}<i class="frame-zone-resize-handle" aria-hidden="true"></i>` : ''}</span>`).join('')}</div>`;
}
function frameLayoutZoneListMarkup(layout) {
  return (Array.isArray(layout?.zones) ? layout.zones : []).map((zone, index) => `<li><span>${index + 1}</span><strong>${escapeHtml(zone.label)}</strong></li>`).join('');
}
function frameCustomZonesMarkup(zones) {
  return zones.map((zone, index) => `<article class="frame-custom-zone" data-frame-zone data-zone-id="${escapeHtml(zone.id)}"><div class="frame-custom-zone-heading"><strong>Região ${index + 1}</strong><button class="btn btn-ghost icon-btn" type="button" title="Remover região" aria-label="Remover região" data-action="frame-zone-remove" ${zones.length < 2 ? 'disabled' : ''}>${icon('trash')}</button></div><div class="frame-custom-zone-fields"><label>Nome<input data-zone-label maxlength="60" value="${escapeHtml(zone.label)}" required></label><label>Tipo<select data-zone-type><option value="media" ${zone.id !== 'footer' ? 'selected' : ''}>Área de mídia</option><option value="footer" ${zone.id === 'footer' ? 'selected' : ''}>Rodapé interativo</option></select></label><label>X (%)<input data-zone-x type="number" min="0" max="100" step="0.1" value="${zone.x}"></label><label>Y (%)<input data-zone-y type="number" min="0" max="100" step="0.1" value="${zone.y}"></label><label>Largura (%)<input data-zone-width type="number" min="4" max="100" step="0.1" value="${zone.width}"></label><label>Altura (%)<input data-zone-height type="number" min="4" max="100" step="0.1" value="${zone.height}"></label></div></article>`).join('');
}
const frameFooterPresetWidgets = Object.freeze({
  'brand-clock': ['logo', 'clock'],
  'weather-clock': ['weather', 'clock'],
  'market-ticker': ['clock', 'quotes'],
  'company-info': ['logo', 'clock', 'weather', 'quotes'],
  custom: ['logo', 'clock']
});
function frameFooterEditorMarkup(config = {}, mediaAssets = [], weatherResources = []) {
  const footer = config.footer || {};
  const selected = new Set(footer.widgets || frameFooterPresetWidgets[footer.templateKey || 'company-info']);
  const choices = [['logo', 'Logo da empresa', 'brand'], ['clock', 'Hora', 'clock'], ['weather', 'Previsão do tempo', 'weather'], ['quotes', 'Cotações monetárias', 'currency']];
  const logoOptions = mediaAssets.filter((asset) => asset.media_type === 'IMAGE').map((asset) => `<option value="${escapeHtml(asset.id)}" ${footer.logoAssetId === asset.id ? 'selected' : ''}>${escapeHtml(asset.original_filename || asset.name || 'Imagem')}</option>`).join('');
  const weatherOptions = weatherResources.map((item) => `<option value="${escapeHtml(item.id)}" ${footer.weatherResourceId === item.id ? 'selected' : ''}>${escapeHtml(item.name || item.identifier || 'Previsão')}</option>`).join('');
  return `<section class="frame-editor-section frame-footer-editor" aria-labelledby="frame-footer-heading">
    <div class="frame-editor-section-heading"><div><h4 id="frame-footer-heading">Rodapé interativo</h4><p>Use hora, previsão, logo e cotações dentro da região de rodapé.</p></div><label class="frame-footer-enable"><input type="checkbox" name="footerEnabled" ${footer.enabled ? 'checked' : ''}> Ativar</label></div>
    <div class="frame-footer-fields" data-frame-footer-fields ${footer.enabled ? '' : 'hidden'}>
      <div class="frame-footer-preset-row"><label>Modelo pronto<select name="footerTemplate">${[['company-info', 'Empresa completa'], ['brand-clock', 'Marca e hora'], ['weather-clock', 'Previsão e hora'], ['market-ticker', 'Cotações e hora'], ['custom', 'Montar meu rodapé']].map(([key, label]) => `<option value="${key}" ${(footer.templateKey || 'company-info') === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label><small>Você pode trocar os componentes depois de escolher um modelo.</small></div>
      <div class="frame-footer-widget-grid" data-frame-footer-widget-grid role="group" aria-label="Elementos do rodapé">${choices.map(([key, label, iconName]) => `<div class="frame-footer-widget-item" data-frame-footer-widget-item="${key}"><button class="frame-footer-widget-grip" type="button" draggable="true" data-footer-widget-drag-handle="${key}" title="Arraste para mudar a posição" aria-label="Arraste ${label} para mudar a posição"><svg viewBox="0 0 16 20" aria-hidden="true"><circle cx="4" cy="4" r="1.2"/><circle cx="12" cy="4" r="1.2"/><circle cx="4" cy="10" r="1.2"/><circle cx="12" cy="10" r="1.2"/><circle cx="4" cy="16" r="1.2"/><circle cx="12" cy="16" r="1.2"/></svg></button><label class="frame-footer-widget"><input type="checkbox" name="footerWidget" value="${key}" ${selected.has(key) ? 'checked' : ''}>${icon(iconName, 'icon frame-footer-widget-icon')}<span>${label}</span></label></div>`).join('')}</div>
      <div class="frame-footer-options-grid"><label>Logo da empresa<select name="footerLogo"><option value="">Sem logo</option>${logoOptions}</select><small>${mediaAssets.some((asset) => asset.media_type === 'IMAGE') ? 'Escolha uma imagem da Biblioteca.' : 'Envie a logo primeiro na Biblioteca.'}</small></label><label>Previsão cadastrada<select name="footerWeather"><option value="">Selecione uma previsão</option>${weatherOptions}</select><small>${weatherResources.length ? 'Use uma previsão já configurada nesta empresa.' : 'Cadastre uma cidade em Arquivos → Previsão do tempo.'}</small></label><label>Fuso horário<input name="footerTimezone" value="${escapeHtml(footer.timezone || 'America/Sao_Paulo')}" placeholder="America/Sao_Paulo"></label></div>
      <fieldset class="frame-footer-colors"><legend>Identidade visual</legend><label>Fundo<input name="footerBackground" type="color" value="${escapeHtml(footer.backgroundColor || '#102033')}"></label><label>Texto<input name="footerText" type="color" value="${escapeHtml(footer.textColor || '#FFFFFF')}"></label><label>Destaque<input name="footerAccent" type="color" value="${escapeHtml(footer.accentColor || '#26C281')}"></label></fieldset>
      <fieldset class="frame-footer-quotes"><legend>Cotações de referência · atualizadas pelo provedor</legend>${[['USD/BRL', 'Dólar (USD/BRL)'], ['EUR/BRL', 'Euro (EUR/BRL)'], ['GBP/BRL', 'Libra (GBP/BRL)']].map(([pair, label]) => `<label><input type="checkbox" name="currencyPair" value="${pair}" ${(footer.currencyPairs || ['USD/BRL', 'EUR/BRL']).includes(pair) ? 'checked' : ''}> ${label}</label>`).join('')}</fieldset>
      <div class="frame-footer-preview" data-frame-footer-preview><div class="frame-footer-preview-label"><strong>Prévia do rodapé</strong><small>Arraste os elementos para mudar a ordem</small></div><div class="frame-footer-preview-widgets" data-footer-preview-widgets role="list"></div></div>
    </div>
    <p class="frame-footer-region-warning" data-frame-footer-warning hidden>Ativar o rodapé também adicionará uma faixa inferior à diagramação.</p>
  </section>`;
}
function techPlayModuleForm(module, resource = null, preferredType = '', frameLayouts = [], mediaAssets = [], weatherResources = []) {
  const type = resource?.resource_type || preferredType || module.types[0]?.[0] || '';
  const typeOptions = module.types.map(([key, label]) => `<option value="${escapeHtml(key)}" ${type === key ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('');
  const moduleKey = moduleKeyFromUi(module);
  const identifierLabel = ['weather', 'flights', 'clock', 'championships'].includes(moduleKey) ? 'Identificador ou configuração' : moduleKey === 'tiktok' ? 'Usuário ou identificador TikTok (opcional)' : 'Usuário, código ou identificador (opcional)';
  const placeholder = moduleKey === 'tiktok' ? '@usuario ou identificador' : '@perfil, cidade, aeroporto ou fuso';
  if (moduleKey === 'frame') {
    const savedConfig = resource?.config || {};
    const selectedLayout = savedConfig.layoutKey || 'fullscreen';
    const layouts = Array.isArray(frameLayouts) ? frameLayouts : [];
    const customLayout = { key: 'custom', label: 'Diagramação personalizada', description: 'Defina suas próprias regiões e escolha a posição de cada uma.', zones: savedConfig.layoutKey === 'custom' ? savedConfig.zones : (layouts.find((item) => item.key === selectedLayout)?.zones || layouts.find((item) => item.key === 'footer')?.zones || []) };
    const activeLayout = selectedLayout === 'custom' ? customLayout : layouts.find((layout) => layout.key === selectedLayout) || layouts[0];
    const activeZones = customLayout.zones.length ? customLayout.zones : [{ id: 'main', label: 'Tela principal', x: 0, y: 0, width: 100, height: 82 }, { id: 'footer', label: 'Rodapé', x: 0, y: 82, width: 100, height: 18 }];
    const assignmentCopy = state.view === 'playlists' && state.playlistId
      ? 'Esta diagramação será associada à playlist atual. Você também poderá reutilizá-la em outras playlists.'
      : 'Associe a diagramação a uma playlist e escolha a região de cada mídia.';
    return `<div class="frame-editor-intro"><p>${escapeHtml(assignmentCopy)}</p><small>Escolha um modelo ou monte a divisão da tela arrastando e ajustando cada região.</small></div><div class="field frame-editor-name"><label>Nome da diagramação</label><input name="name" maxlength="160" required value="${escapeHtml(resource?.name || '')}" placeholder="Ex.: Principal, lateral e rodapé"></div><section class="frame-editor-section" aria-labelledby="frame-layout-heading"><div class="frame-editor-section-heading"><div><h4 id="frame-layout-heading">Modelos de diagramação</h4><p>Comece por um modelo pronto ou crie a sua própria divisão.</p></div><span class="frame-layout-count">${layouts.length} modelos</span></div><div class="frame-layout-gallery" role="radiogroup" aria-label="Modelos de divisão da tela">${[...layouts, customLayout].map((layout) => `<label class="frame-layout-card" data-frame-layout-card><input type="radio" name="frameLayout" value="${escapeHtml(layout.key)}" ${layout.key === selectedLayout ? 'checked' : ''} required><span class="frame-layout-card-copy"><strong>${escapeHtml(layout.label)}</strong><small>${layout.zones.length} ${layout.zones.length === 1 ? 'região' : 'regiões'}</small></span>${frameLayoutCanvasMarkup(layout)}</label>`).join('')}</div></section><section class="frame-layout-detail" aria-live="polite"><div class="frame-layout-detail-copy"><div><h4 data-frame-layout-label>${escapeHtml(activeLayout?.label || 'Modelo de tela')}</h4><p data-frame-layout-description>${escapeHtml(activeLayout?.description || 'Prévia da distribuição das regiões.')}</p></div><ul class="frame-layout-zone-list" data-frame-layout-zones>${frameLayoutZoneListMarkup(activeLayout)}</ul></div><div data-frame-live-preview>${frameLayoutCanvasMarkup(activeLayout, 'large')}</div></section><section class="frame-custom-editor" data-frame-custom-editor ${selectedLayout === 'custom' ? '' : 'hidden'}><div class="frame-custom-editor-heading"><div><h4>Monte sua diagramação</h4><p>Arraste uma região para posicioná-la; use a alça para redimensionar. Os campos permitem ajustes precisos.</p></div><label>Orientação<select name="frameOrientation"><option value="landscape" ${(savedConfig.orientation || 'landscape') === 'landscape' ? 'selected' : ''}>Horizontal · 16:9</option><option value="portrait" ${savedConfig.orientation === 'portrait' ? 'selected' : ''}>Vertical · 9:16</option></select></label></div><input type="hidden" name="frameBaseLayout" data-frame-base-layout value="${escapeHtml(savedConfig.baseLayoutKey || selectedLayout)}"><div class="frame-custom-workspace"><div class="frame-custom-zone-list" data-frame-custom-zones>${frameCustomZonesMarkup(activeZones)}</div><div class="frame-custom-stage-wrap"><div class="frame-layout-canvas frame-layout-canvas--large${savedConfig.orientation === 'portrait' ? ' is-portrait' : ''} frame-custom-stage" data-frame-custom-stage>${activeZones.map((zone, index) => `<span class="frame-layout-canvas-zone" data-frame-zone-index="${index}" style="left:${zone.x}%;top:${zone.y}%;width:${zone.width}%;height:${zone.height}%">${escapeHtml(zone.label)}<i class="frame-zone-resize-handle" aria-hidden="true"></i></span>`).join('')}</div><small>Posições e tamanhos em porcentagem da tela.</small></div></div><button class="btn btn-secondary" type="button" data-action="frame-zone-add">${icon('plus')}<span>Adicionar região</span></button></section>${frameFooterEditorMarkup(savedConfig, mediaAssets, weatherResources)}<p class="frame-editor-note">As regiões ficam vinculadas à diagramação. Você pode reutilizá-la em outras playlists e escolher a região de cada mídia.</p>`;
  }
  return `<p class="muted-copy">Este cadastro pertence somente ao Tech Player e começa sem contas, referências ou arquivos importados.</p><div class="field"><label>Nome</label><input name="name" maxlength="160" required value="${escapeHtml(resource?.name || '')}" placeholder="Nome para exibir no módulo"></div><div class="field"><label>Tipo</label><select name="resourceType" required>${typeOptions}</select></div><div class="field"><label>URL pública (opcional)</label><input name="url" type="url" maxlength="600" value="${escapeHtml(resource?.url || '')}" placeholder="https://..."></div><div class="field"><label>${escapeHtml(identifierLabel)}</label><input name="identifier" maxlength="180" value="${escapeHtml(resource?.identifier || '')}" placeholder="${escapeHtml(placeholder)}"></div>`;
}
async function openTechPlayModuleEditor(moduleKey, resourceId = '', preferredType = '') {
  const module = techPlayModuleUi(moduleKey);
  if (!module || !techPlayModuleCanManage()) return;
  let resource = null;
  let moduleData = null;
  let mediaAssets = [];
  let weatherResources = [];
  if (resourceId || moduleKey === 'frame') moduleData = await requestCached(techPlayModulePath(moduleKey));
  if (moduleKey === 'frame') {
    const base = techPlayModuleBasePath();
    const [media, weather] = await Promise.all([
      requestCached(`${base}/media`).catch(() => ({ assets: [] })),
      requestCached(techPlayModulePath('weather')).catch(() => ({ resources: [] }))
    ]);
    mediaAssets = media.assets || [];
    weatherResources = weather.resources || [];
  }
  if (resourceId) resource = moduleData?.resources?.find((item) => item.id === resourceId) || null;
  const frameLayouts = moduleKey === 'frame' ? (moduleData?.layouts || []) : [];
  const title = resource ? `Editar ${module.label}` : moduleKey === 'tiktok' && preferredType === 'account' ? 'Adicionar conta TikTok' : moduleKey === 'tiktok' && preferredType === 'playlist' ? 'Criar playlist TikTok' : `Adicionar em ${module.label}`;
  openModal(title, techPlayModuleForm(module, resource, preferredType, frameLayouts, mediaAssets, weatherResources), 'Salvar', async (form) => {
    let body = Object.fromEntries(form.entries());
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
      if (footerEnabled && widgets.length === 0) throw new Error('Selecione pelo menos uma informação para exibir no rodapé.');
      const currencyPairs = [...formElement.querySelectorAll('[name="currencyPair"]:checked')].map((input) => input.value);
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
            templateKey: formElement.querySelector('[name="footerTemplate"]')?.value || 'custom',
            backgroundColor: formElement.querySelector('[name="footerBackground"]')?.value || '#102033',
            textColor: formElement.querySelector('[name="footerText"]')?.value || '#FFFFFF',
            accentColor: formElement.querySelector('[name="footerAccent"]')?.value || '#26C281',
            logoAssetId: formElement.querySelector('[name="footerLogo"]')?.value || null,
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
  if (moduleKey === 'frame') {
    const modal = document.getElementById('activeModal');
    let customZones = [...(resource?.config?.layoutKey === 'custom' ? resource.config.zones : (frameLayouts.find((item) => item.key === (resource?.config?.layoutKey || 'fullscreen'))?.zones || frameLayouts.find((item) => item.key === 'footer')?.zones || []))].map((zone) => ({ ...zone }));
    let baseLayoutKey = resource?.config?.baseLayoutKey || resource?.config?.layoutKey || 'footer';
    const selectedKey = () => modal?.querySelector('[name="frameLayout"]:checked')?.value || 'fullscreen';
    const collectZones = () => [...modal.querySelectorAll('[data-frame-zone]')].map((card, index) => ({ id: card.querySelector('[data-zone-type]')?.value === 'footer' ? 'footer' : card.dataset.zoneId || `region-${index + 1}`, label: card.querySelector('[data-zone-label]')?.value || `Região ${index + 1}`, x: Number(card.querySelector('[data-zone-x]')?.value) || 0, y: Number(card.querySelector('[data-zone-y]')?.value) || 0, width: Number(card.querySelector('[data-zone-width]')?.value) || 4, height: Number(card.querySelector('[data-zone-height]')?.value) || 4 }));
    const renderCustomZones = () => {
      if (!modal) return;
      const list = modal.querySelector('[data-frame-custom-zones]');
      const stage = modal.querySelector('[data-frame-custom-stage]');
      if (!list || !stage) return;
      list.innerHTML = frameCustomZonesMarkup(customZones);
      stage.innerHTML = customZones.map((zone, index) => `<span class="frame-layout-canvas-zone" data-frame-zone-index="${index}" style="left:${zone.x}%;top:${zone.y}%;width:${zone.width}%;height:${zone.height}%">${escapeHtml(zone.label)}<i class="frame-zone-resize-handle" aria-hidden="true"></i></span>`).join('');
      stage.classList.toggle('is-portrait', modal.querySelector('[name="frameOrientation"]')?.value === 'portrait');
      list.querySelectorAll('[data-action="frame-zone-remove"]').forEach((button) => button.addEventListener('click', () => {
        const card = button.closest('[data-frame-zone]');
        customZones = collectZones().filter((_, index) => index !== [...list.children].indexOf(card));
        if (!customZones.length) customZones = [{ id: 'main', label: 'Tela principal', x: 0, y: 0, width: 100, height: 100 }];
        renderCustomZones(); updateFramePreview();
      }));
    };
    const updateFramePreview = (preferredFooterOrder = []) => {
      if (!modal) return;
      const key = selectedKey();
      const layout = key === 'custom' ? { key, label: 'Diagramação personalizada', description: 'Sua divisão de tela, ajustada por você.', orientation: modal.querySelector('[name="frameOrientation"]')?.value || 'landscape', zones: collectZones() } : frameLayouts.find((item) => item.key === key) || frameLayouts[0];
      if (layout) {
        modal.querySelector('[data-frame-layout-label]').textContent = layout.label;
        modal.querySelector('[data-frame-layout-description]').textContent = layout.description;
        modal.querySelector('[data-frame-layout-zones]').innerHTML = frameLayoutZoneListMarkup(layout);
        modal.querySelector('[data-frame-live-preview]').innerHTML = frameLayoutCanvasMarkup(layout, 'large');
      }
      modal.querySelector('[data-frame-custom-editor]').hidden = key !== 'custom';
      const hasFooter = (key === 'custom' ? collectZones() : (layout?.zones || [])).some((zone) => zone.id === 'footer');
      modal.querySelector('[data-frame-footer-warning]').hidden = hasFooter || !modal.querySelector('[name="footerEnabled"]')?.checked;
      modal.querySelector('[data-frame-footer-fields]').hidden = !modal.querySelector('[name="footerEnabled"]')?.checked;
      const stage = modal.querySelector('[data-frame-custom-stage]');
      if (stage && key === 'custom') {
        stage.querySelectorAll('[data-frame-zone-index]').forEach((el, index) => {
          const zone = collectZones()[index]; if (!zone) return;
          el.style.left = `${zone.x}%`; el.style.top = `${zone.y}%`; el.style.width = `${zone.width}%`; el.style.height = `${zone.height}%`; el.firstChild.textContent = zone.label;
        });
      }
      const preview = modal.querySelector('[data-frame-footer-preview]');
      if (preview) {
        const colors = [modal.querySelector('[name="footerBackground"]')?.value, modal.querySelector('[name="footerText"]')?.value, modal.querySelector('[name="footerAccent"]')?.value];
        preview.style.backgroundColor = colors[0] || '#102033'; preview.style.color = colors[1] || '#fff'; preview.style.setProperty('--frame-footer-accent', colors[2] || '#26c281');
        const chipList = preview.querySelector('[data-footer-preview-widgets]');
        const currentOrder = [...chipList.querySelectorAll('[data-footer-widget-chip]')].map((chip) => chip.dataset.footerWidgetChip);
        const checked = [...modal.querySelectorAll('[name="footerWidget"]:checked')].map((input) => input.value);
        const preferred = [...preferredFooterOrder, ...currentOrder, ...checked];
        const order = [...new Set(preferred)].filter((widget) => checked.includes(widget));
        const widgetGrid = modal.querySelector('[data-frame-footer-widget-grid]');
        if (widgetGrid) {
          const allWidgetKeys = [...widgetGrid.querySelectorAll('[data-frame-footer-widget-item]')].map((item) => item.dataset.frameFooterWidgetItem);
          const fullOrder = [...order, ...allWidgetKeys.filter((widget) => !order.includes(widget))];
          for (const widget of fullOrder) {
            const item = [...widgetGrid.querySelectorAll('[data-frame-footer-widget-item]')].find((entry) => entry.dataset.frameFooterWidgetItem === widget);
            if (item) widgetGrid.appendChild(item);
          }
        }
        const labels = {
          logo: modal.querySelector('[name="footerLogo"]')?.selectedOptions[0]?.textContent || 'Logo da empresa',
          clock: '12:45',
          weather: modal.querySelector('[name="footerWeather"]')?.value ? modal.querySelector('[name="footerWeather"]')?.selectedOptions[0]?.textContent : 'Previsão do tempo',
          quotes: currencyPreviewLabel(modal) || 'USD/BRL'
        };
        const icons = { logo: 'brand', clock: 'clock', weather: 'weather', quotes: 'currency' };
        chipList.innerHTML = order.map((widget, index) => `<div class="frame-footer-preview-widget" data-footer-widget-chip="${widget}" draggable="true" tabindex="0" role="listitem" aria-label="${escapeHtml(labels[widget])}; elemento ${index + 1}. Use as setas para reorganizar." title="Arraste para mudar a posição; use as setas esquerda e direita"><span class="frame-footer-preview-grip" aria-hidden="true">⠿</span>${icon(icons[widget], 'icon frame-footer-preview-icon')}<span class="frame-footer-preview-value">${escapeHtml(labels[widget])}</span></div>`).join('');
      }
    };
    const ensureFooterRegion = () => {
      const key = selectedKey();
      const template = frameLayouts.find((item) => item.key === key);
      if (key !== 'custom' && !(template?.zones || []).some((zone) => zone.id === 'footer')) {
        baseLayoutKey = key;
        modal.querySelector('[data-frame-base-layout]').value = key;
        const source = template?.zones || [];
        customZones = source.filter((zone) => zone.id !== 'footer').map((zone) => ({ ...zone, height: Math.max(4, Math.min(zone.height, 82 - zone.y)) }));
        customZones.push({ id: 'footer', label: 'Rodapé', x: 0, y: 82, width: 100, height: 18 });
        modal.querySelector('[name="frameLayout"][value="custom"]').checked = true;
        renderCustomZones();
      } else if (key === 'custom' && !collectZones().some((zone) => zone.id === 'footer')) {
        customZones = collectZones().map((zone) => ({ ...zone, height: Math.max(4, Math.min(zone.height, 82 - zone.y)) }));
        customZones.push({ id: 'footer', label: 'Rodapé', x: 0, y: 82, width: 100, height: 18 });
        renderCustomZones();
      }
      updateFramePreview();
    };
    const footerPreviewWidgets = modal?.querySelector('[data-footer-preview-widgets]');
    let draggedFooterWidgetKey = '';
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
    modal?.addEventListener('change', (event) => {
      const target = event.target;
      if (target.matches('[name="frameLayout"]')) {
        const key = target.value;
        if (key !== 'custom') { baseLayoutKey = key; customZones = (frameLayouts.find((item) => item.key === key)?.zones || []).map((zone) => ({ ...zone })); modal.querySelector('[data-frame-base-layout]').value = key; }
        else renderCustomZones();
        updateFramePreview();
      } else if (target.matches('[name="footerEnabled"]')) {
        if (target.checked) ensureFooterRegion(); else updateFramePreview();
      } else if (target.matches('[name="footerTemplate"]')) {
        const widgets = frameFooterPresetWidgets[target.value] || [];
        modal.querySelectorAll('[name="footerWidget"]').forEach((input) => { input.checked = widgets.includes(input.value); });
        const colors = { 'company-info': ['#102033', '#FFFFFF', '#26C281'], 'brand-clock': ['#0F766E', '#FFFFFF', '#99F6E4'], 'weather-clock': ['#164E63', '#FFFFFF', '#67E8F9'], 'market-ticker': ['#1E293B', '#FFFFFF', '#FBBF24'], custom: null }[target.value];
        if (colors) ['footerBackground', 'footerText', 'footerAccent'].forEach((name, index) => { modal.querySelector(`[name="${name}"]`).value = colors[index]; });
        updateFramePreview(widgets);
      } else if (target.matches('[name="frameOrientation"]')) updateFramePreview();
      else if (target.matches('[data-zone-type]')) {
        const card = target.closest('[data-frame-zone]');
        if (target.value === 'footer') { if (modal.querySelector('[data-frame-zone][data-zone-id="footer"]') && card.dataset.zoneId !== 'footer') { target.value = 'media'; toast('Só pode haver uma região de rodapé.', true); } else { card.dataset.zoneId = 'footer'; card.querySelector('[data-zone-label]').value ||= 'Rodapé'; } }
        else if (card.dataset.zoneId === 'footer') card.dataset.zoneId = `region-${[...card.parentElement.children].indexOf(card) + 1}`;
        updateFramePreview();
      } else if (target.matches('[data-zone-label]')) updateFramePreview();
      else if (target.matches('[name="footerWidget"], [name="footerLogo"], [name="footerWeather"], [name="footerBackground"], [name="footerText"], [name="footerAccent"], [name="currencyPair"]')) updateFramePreview();
    });
    modal?.addEventListener('input', (event) => {
      const card = event.target.closest('[data-frame-zone]');
      if (!card) return;
      const index = [...card.parentElement.children].indexOf(card);
      customZones[index] = collectZones()[index];
      updateFramePreview();
    });
    modal?.querySelector('[data-action="frame-zone-add"]')?.addEventListener('click', () => {
      customZones = collectZones();
      if (customZones.length >= 12) { toast('A diagramação aceita até 12 regiões.', true); return; }
      customZones.push({ id: `region-${customZones.length + 1}`, label: `Região ${customZones.length + 1}`, x: 5, y: 5, width: 40, height: 40 });
      renderCustomZones(); updateFramePreview();
    });
    const stage = modal?.querySelector('[data-frame-custom-stage]');
    let drag = null;
    stage?.addEventListener('pointerdown', (event) => {
      const zone = event.target.closest('[data-frame-zone-index]');
      if (!zone) return;
      event.preventDefault();
      const zones = collectZones(); const rect = stage.getBoundingClientRect(); const index = Number(zone.dataset.frameZoneIndex);
      drag = { index, resize: event.target.classList.contains('frame-zone-resize-handle'), startX: event.clientX, startY: event.clientY, rect, zone: zones[index] };
      stage.setPointerCapture(event.pointerId);
    });
    const snapToNearest = (value, candidates, threshold) => {
      let closest = value;
      let distance = threshold + 0.001;
      for (const candidate of candidates) {
        const delta = Math.abs(candidate - value);
        if (delta <= threshold && delta < distance) { closest = candidate; distance = delta; }
      }
      return { value: closest, snapped: Math.abs(closest - value) > 0.001 };
    };
    stage?.addEventListener('pointermove', (event) => {
      if (!drag) return;
      const dx = (event.clientX - drag.startX) / drag.rect.width * 100;
      const dy = (event.clientY - drag.startY) / drag.rect.height * 100;
      const zone = { ...drag.zone };
      const zones = collectZones();
      const others = zones.filter((_, index) => index !== drag.index);
      const thresholdX = 12 / drag.rect.width * 100;
      const thresholdY = 12 / drag.rect.height * 100;
      const overlaps = (startA, endA, startB, endB) => startA < endB - 0.01 && endA > startB + 0.01;
      let snappedX = false;
      let snappedY = false;
      if (drag.resize) {
        const right = Math.max(zone.x + 4, Math.min(100, drag.zone.x + drag.zone.width + dx));
        const bottom = Math.max(zone.y + 4, Math.min(100, drag.zone.y + drag.zone.height + dy));
        const rightEdges = [100, ...others.filter((other) => overlaps(zone.y, zone.y + zone.height, other.y, other.y + other.height)).flatMap((other) => [other.x, other.x + other.width])].filter((edge) => edge >= zone.x + 4);
        const bottomEdges = [100, ...others.filter((other) => overlaps(zone.x, right, other.x, other.x + other.width)).flatMap((other) => [other.y, other.y + other.height])].filter((edge) => edge >= zone.y + 4);
        const snapRight = snapToNearest(right, rightEdges, thresholdX);
        const snapBottom = snapToNearest(bottom, bottomEdges, thresholdY);
        zone.width = Math.max(4, Math.min(100 - zone.x, snapRight.value - zone.x));
        zone.height = Math.max(4, Math.min(100 - zone.y, snapBottom.value - zone.y));
        snappedX = snapRight.snapped; snappedY = snapBottom.snapped;
      } else {
        zone.x = Math.max(0, Math.min(100 - zone.width, drag.zone.x + dx));
        zone.y = Math.max(0, Math.min(100 - zone.height, drag.zone.y + dy));
        const leftEdges = [0, 100 - zone.width, ...others.filter((other) => overlaps(zone.y, zone.y + zone.height, other.y, other.y + other.height)).flatMap((other) => [other.x + other.width, other.x - zone.width])];
        const topEdges = [0, 100 - zone.height, ...others.filter((other) => overlaps(zone.x, zone.x + zone.width, other.x, other.x + other.width)).flatMap((other) => [other.y + other.height, other.y - zone.height])];
        const snapLeft = snapToNearest(zone.x, leftEdges, thresholdX);
        const snapTop = snapToNearest(zone.y, topEdges, thresholdY);
        zone.x = Math.max(0, Math.min(100 - zone.width, snapLeft.value));
        zone.y = Math.max(0, Math.min(100 - zone.height, snapTop.value));
        snappedX = snapLeft.snapped; snappedY = snapTop.snapped;
      }
      customZones[drag.index] = zone;
      const card = modal.querySelectorAll('[data-frame-zone]')[drag.index];
      if (card) {
        for (const [selector, value] of [['[data-zone-x]', zone.x], ['[data-zone-y]', zone.y], ['[data-zone-width]', zone.width], ['[data-zone-height]', zone.height]]) card.querySelector(selector).value = Number(value.toFixed(1));
      }
      const stageZone = stage.querySelector('[data-frame-zone-index="' + drag.index + '"]');
      stageZone?.classList.toggle('is-snapping', snappedX || snappedY);
      stage.classList.toggle('is-snapping', snappedX || snappedY);
      updateFramePreview();
    });
    const finishFrameDrag = () => {
      if (!drag) return;
      drag = null;
      stage?.classList.remove('is-snapping');
      stage?.querySelectorAll('.is-snapping').forEach((zone) => zone.classList.remove('is-snapping'));
    };
    stage?.addEventListener('pointerup', finishFrameDrag);
    stage?.addEventListener('pointercancel', finishFrameDrag);
    renderCustomZones(); updateFramePreview();
  }
}
function currencyPreviewLabel(modal) { const pairs = [...modal.querySelectorAll('[name="currencyPair"]:checked')].map((input) => input.value); return pairs.length ? `${pairs[0]}　5,40` : ''; }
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
  if (!target || !['techplay-module-new', 'techplay-module-edit', 'techplay-module-delete', 'techplay-module-attach', 'techplay-module-detach', 'techplay-module-filter', 'techplay-reference-open', 'techplay-youtube-mode', 'techplay-youtube-live-copy', 'techplay-youtube-live-stop', 'techplay-tiktok-open', 'techplay-tiktok-mode', 'techplay-tiktok-copy', 'techplay-tiktok-refresh', 'techplay-tiktok-disconnect', 'techplay-tiktok-open-playlist'].includes(action)) return;
  event.preventDefault();
  try {
    const moduleKey = target.dataset.moduleKey || target.closest('[data-module-key]')?.dataset.moduleKey;
    if (action === 'techplay-reference-open') return await openTechPlayReferenceModal(moduleKey, target.dataset.referenceAction || '');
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
      if (!confirm('Excluir este recurso do Tech Player?')) return;
      await request(techPlayModulePath(moduleKey, `/resources/${encodeURIComponent(target.dataset.resourceId)}`), { method: 'DELETE' });
      toast('Recurso excluído.');
      return await renderView();
    }
    const editor = document.querySelector('[data-playlist-editor]');
    if (!editor) return;
    const path = techPlayModulePath(moduleKey, `/resources/${encodeURIComponent(target.dataset.resourceId)}`);
    if (action === 'techplay-module-attach') {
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
      const label = action === 'techplay-tiktok-disconnect' ? 'Desconectar esta conta TikTok?' : 'Excluir esta playlist do Tech Player?';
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
      if (results) results.innerHTML = '<div class="techplay-reference-radio-result"><span class="techplay-reference-radio-logo">♫</span><div><strong>Nenhuma rádio salva</strong><small>As rádios encontradas ficam disponíveis somente nesta busca.</small></div><button class="btn btn-ghost icon-btn" type="button" title="Copiar link" aria-label="Copiar link" data-action="techplay-reference-copy" data-copy-value="">' + icon('copy') + '</button></div>';
      const message = modal.querySelector('[data-techplay-reference-modal-message]');
      if (message) message.textContent = 'Busca concluída. Nenhuma rádio foi importada para o Tech Player.';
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
      if (!confirm('Excluir este recurso do Tech Player?')) return;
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
    toast('Recurso adicionado ao Tech Player.');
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
    await request(techPlayModulePath(payload.moduleKey, `/resources/${encodeURIComponent(payload.resourceId)}/attach-to-playlist`), { method: 'POST', body: JSON.stringify({ playlistId: editor.dataset.playlistId }) });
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
document.getElementById('content').addEventListener('dragend', (event) => event.target.closest?.('[data-playlist-grouping-card]')?.classList.remove('is-dragging'), true);

// Pastas são entradas da playlist, não arquivos ocultos. Este listener captura
// o movimento antes do handler legado de arquivos para preservar a pasta inteira.
const playlistVisibleEntrySelector = playlistFolderEntrySelector();
document.getElementById('content').addEventListener('dragstart', (event) => {
  const folder = event.target.closest?.('[data-playlist-folder-item]');
  if (!folder) return;
  folder.classList.add('is-dragging');
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('application/x-tecplay-playlist-folder', folder.dataset.sourceId || '');
}, true);
document.getElementById('content').addEventListener('dragover', (event) => {
  const draggedFolder = document.querySelector('[data-playlist-folder-item].is-dragging');
  const draggedItem = document.querySelector('[data-playlist-item].is-dragging');
  if (!draggedFolder && !draggedItem) return;
  const zone = event.target.closest?.('[data-playlist-items]') || event.target.closest?.('[data-playlist-dropzone]');
  if (!zone) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  const list = zone.matches('[data-playlist-items]') ? zone : zone.querySelector('[data-playlist-items]') || zone;
  const target = playlistDropTargetForEvent(event, list);
  const draggedBlock = draggedFolder ? playlistFolderBlockNodes(draggedFolder) : [draggedItem];
  if (draggedBlock.includes(target)) {
    clearPlaylistDropIndicator();
    return;
  }
  const before = target && event.clientY < target.getBoundingClientRect().top + target.offsetHeight / 2;
  positionPlaylistDropIndicator(list, target?.parentElement === list ? target : null, before);
}, true);
document.getElementById('content').addEventListener('drop', async (event) => {
  const draggedFolder = document.querySelector('[data-playlist-folder-item].is-dragging');
  if (!draggedFolder) return;
  const zone = event.target.closest?.('[data-playlist-items]') || event.target.closest?.('[data-playlist-dropzone]');
  if (!zone) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const list = zone.matches('[data-playlist-items]') ? zone : zone.querySelector('[data-playlist-items]') || zone;
  const target = playlistDropTargetForEvent(event, list);
  const draggedBlock = playlistFolderBlockNodes(draggedFolder);
  const placement = activePlaylistDropPlacement?.list === list ? activePlaylistDropPlacement : null;
  const dropTarget = placement ? placement.target : target;
  const before = placement ? placement.before : Boolean(dropTarget && dropTarget.parentElement === list && event.clientY < dropTarget.getBoundingClientRect().top + dropTarget.offsetHeight / 2);
  if (!draggedBlock.includes(dropTarget)) {
    movePlaylistFolderBlock(draggedFolder, dropTarget, before, list);
  }
  const assignedZoneId = list.dataset.zoneId || list.closest('[data-playlist-region]')?.dataset.zoneId || 'main';
  playlistFolderBlockNodes(draggedFolder).forEach((node) => { node.dataset.zoneId = assignedZoneId; });
  draggedFolder.classList.remove('is-dragging');
  clearPlaylistDropIndicator();
  renumberPlaylistItems();
  try { await savePlaylistEditor(); } catch (error) { toast(error.message, true); }
}, true);

// O handler genérico de arquivos roda depois do listener das pastas e pode
// trocar o dropEffect para "copy". Para uma pasta, o navegador precisa manter
// "move" até o drop, senão o alvo azul aparece mas o soltamento é recusado.
document.getElementById('content').addEventListener('dragover', (event) => {
  const draggedFolder = document.querySelector('[data-playlist-folder-item].is-dragging');
  const zone = event.target.closest?.('[data-playlist-dropzone]');
  if (!draggedFolder || !zone) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
}, false);
document.getElementById('content').addEventListener('dragend', (event) => {
  event.target.closest?.('[data-playlist-folder-item]')?.classList.remove('is-dragging');
  clearPlaylistDropIndicator();
}, true);

// Itens comuns usam o mesmo alvo estabilizado das pastas. Este listener em
// captura também permite soltar no espaço vazio depois do último item.
document.getElementById('content').addEventListener('drop', async (event) => {
  const draggedItem = document.querySelector('[data-playlist-item].is-dragging');
  const zone = event.target.closest?.('[data-playlist-dropzone]');
  if (!draggedItem || !zone) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const list = zone.matches('[data-playlist-items]') ? zone : zone.querySelector('[data-playlist-items]') || zone;
  const placement = activePlaylistDropPlacement?.list === list ? activePlaylistDropPlacement : null;
  const target = placement ? placement.target : playlistDropTargetForEvent(event, list);
  const before = placement ? placement.before : Boolean(target && event.clientY < target.getBoundingClientRect().top + target.offsetHeight / 2);
  if (target && target !== draggedItem) {
    const targetBlock = playlistEntryBlockNodes(target);
    const reference = targetBlock.length ? (before ? targetBlock[0] : targetBlock[targetBlock.length - 1].nextSibling) : null;
    list.insertBefore(draggedItem, reference || null);
  } else if (!target) {
    list.appendChild(draggedItem);
  }
  draggedItem.dataset.zoneId = list.dataset.zoneId || list.closest('[data-playlist-region]')?.dataset.zoneId || 'main';
  draggedItem.classList.remove('is-dragging');
  zone.classList.remove('is-dragging');
  clearPlaylistDropIndicator();
  renumberPlaylistItems();
  try { await savePlaylistEditor(); } catch (error) { toast(error.message, true); }
}, true);







// Previsão do tempo: experiência dedicada, mantendo o vínculo dos módulos
// nativos com playlists e organizações já existente no Tech Player.
function weatherConfig(resource) { return resource?.config && typeof resource.config === 'object' ? resource.config : {}; }
function weatherDayName(value) { try { return new Intl.DateTimeFormat('pt-BR', { weekday: 'long' }).format(new Date(`${value}T12:00:00`)).replace(/^./, (letter) => letter.toUpperCase()); } catch (_) { return value || 'Dia'; } }
function weatherIcon(code, style = 'symbols') { const value = Number(code); if (style === 'minimal') return value <= 3 ? '☀' : value >= 80 ? '☂' : '☁'; if (value === 0) return '☀'; if (value <= 3) return '⛅'; if (value <= 48) return '☁'; if (value <= 67) return '☂'; if (value <= 77) return '❄'; if (value <= 82) return '🌧'; return '⚡'; }
function weatherTemperature(value, unit) { return `${Math.round(Number(value || 0))}°${String(unit || 'CELSIUS').toUpperCase() === 'FAHRENHEIT' ? 'F' : 'C'}`; }
function weatherLayout(config = {}) { const layout = config.layout && typeof config.layout === 'object' ? config.layout : {}; return { heading: { x: Number(layout.heading?.x ?? 4), y: Number(layout.heading?.y ?? 5), w: Number(layout.heading?.w ?? 92) }, forecast: { x: Number(layout.forecast?.x ?? 4), y: Number(layout.forecast?.y ?? 30), w: Number(layout.forecast?.w ?? 92) } }; }
function weatherPositionStyle(position) { return `left:${Math.max(0, Math.min(90, Number(position.x || 0)))}%;top:${Math.max(0, Math.min(90, Number(position.y || 0)))}%;width:${Math.max(20, Math.min(98, Number(position.w || 90)))}%;`; }
const WEATHER_TEMPLATES = [
  { key: 'blue-horizontal', name: 'Azul céu · horizontal', description: 'Template horizontal · painel azul com cidade, temperatura atual e sete dias.' },
  { key: 'blue-vertical', name: 'Azul céu · vertical', description: 'Template vertical · painel azul com cidade, temperatura atual e sete dias.' },
  { key: 'glass-horizontal', name: 'Glass semanal · horizontal', description: 'Template horizontal · painel semanal translúcido com sete colunas.' },
  { key: 'glass-vertical', name: 'Glass semanal · vertical', description: 'Template vertical · painel semanal translúcido em lista compacta.' }
];
const WEATHER_CREATION_TEMPLATES = Object.freeze(WEATHER_TEMPLATES.filter((template) => ['blue-horizontal', 'blue-vertical'].includes(template.key)));
function weatherTemplateKey(resourceOrConfig) { const config = resourceOrConfig?.config ? weatherConfig(resourceOrConfig) : (resourceOrConfig || {}); const legacy = { classic: 'blue-horizontal', weekly: 'glass-horizontal', clima: 'glass-horizontal' }; return WEATHER_TEMPLATES.some((template) => template.key === config.templateKey) ? config.templateKey : (legacy[config.templateKey] || 'blue-horizontal'); }
function weatherSampleDays() { return Array.from({ length: 7 }, (_, index) => ({ date: new Date(Date.now() + index * 86400000).toISOString().slice(0, 10), code: [1, 61, 3, 80, 2, 65, 1][index], max: [28, 25, 26, 24, 27, 23, 29][index], min: [20, 18, 19, 17, 20, 18, 21][index] })); }
function weatherDays(config) { const days = Array.isArray(config.forecast?.days) ? config.forecast.days.slice(0, 7) : []; const sample = weatherSampleDays(); return days.length >= 7 ? days : [...days, ...sample.slice(days.length, 7)]; }
function weatherDayCardMarkup(day, config, unit) { return `<article class="weather-day-card"><div class="weather-day-name">${escapeHtml(weatherDayName(day.date))}</div><div class="weather-day-icon" aria-hidden="true">${weatherIcon(day.code, config.iconStyle)}</div><div class="weather-day-condition">${escapeHtml(weatherCondition(day.code))}</div><div class="weather-day-temperatures"><strong>↑ ${escapeHtml(weatherTemperature(day.max, unit))}</strong><span>↓ ${escapeHtml(weatherTemperature(day.min, unit))}</span></div></article>`; }
function weatherShortDayName(value) { return weatherDayName(value).slice(0, 3).toUpperCase(); }
function weatherDateLabel(value) { const parts = String(value || '').split('-'); return parts.length >= 3 ? `${parts[1]}/${parts[2]}` : ''; }
function weatherSignedTemperature(value, unit) { const temperature = weatherTemperature(value, unit); return temperature.startsWith('-') ? temperature : `+${temperature}`; }
function weatherSkyDayMarkup(day, config, unit) { return `<article class="weather-sky-day"><i aria-hidden="true">${weatherIcon(day.code, config.iconStyle)}</i><span>${escapeHtml(weatherShortDayName(day.date))}</span><b>${escapeHtml(weatherSignedTemperature(day.max, unit))}</b></article>`; }
function weatherGlassDayMarkup(day, config, unit) { return `<article class="weather-glass-day"><strong>${escapeHtml(weatherShortDayName(day.date))}</strong><small>${escapeHtml(weatherDateLabel(day.date))}</small><i aria-hidden="true">${weatherIcon(day.code, config.iconStyle)}</i><em>${escapeHtml(weatherCondition(day.code))}</em><b>${escapeHtml(weatherTemperature(day.max, unit))}</b><span>${escapeHtml(weatherTemperature(day.min, unit))}</span></article>`; }
function weatherPreviewMarkup(resource, options = {}) {
  const config = weatherConfig(resource); const layout = weatherLayout(config); const days = weatherDays(config); const unit = config.unit || 'CELSIUS'; const accent = escapeHtml(config.accentColor || '#70B300'); const text = escapeHtml(config.textColor || '#FFFFFF'); const image = config.backgroundUrl ? `background-image:linear-gradient(135deg, rgba(4,18,42,.45), rgba(4,12,25,.88)),url('${escapeHtml(config.backgroundUrl)}');` : ''; const title = config.geocodeLabel || [config.city, config.admin1, config.country].filter(Boolean).join(' · ') || resource?.name || 'Previsão do tempo';
  const interactive = options.interactive ? ' data-action="weather-preview"' : ''; const resourceId = resource?.id ? ` data-resource-id="${escapeHtml(resource.id)}"` : ''; const fontFamily = escapeHtml(config.fontFamily || 'Arial'); const fontSize = Math.max(14, Math.min(96, Number(config.fontSize || 34))); const templateKey = options.templateKey || weatherTemplateKey(config); const cards = days.map((day) => weatherDayCardMarkup(day, config, unit)).join(''); const skyDays = days.map((day) => weatherSkyDayMarkup(day, config, unit)).join(''); const glassDays = days.map((day) => weatherGlassDayMarkup(day, config, unit)).join(''); const current = days[0]; const currentTemperature = weatherSignedTemperature(current.max, unit); const currentMarkup = `<div class="weather-current-day"><small>${escapeHtml(weatherDayName(current.date))}</small><strong>${escapeHtml(weatherTemperature(current.max, unit))}</strong><span>${escapeHtml(weatherTemperature(current.min, unit))}</span><i aria-hidden="true">${weatherIcon(current.code, config.iconStyle)}</i></div>`; const compactDays = days.slice(1).map((day) => `<div class="weather-compact-day"><span>${escapeHtml(weatherDayName(day.date))}</span><b>${escapeHtml(weatherTemperature(day.max, unit))}</b><small>${escapeHtml(weatherTemperature(day.min, unit))}</small></div>`).join(''); let content = '';
  if (templateKey === 'blue-horizontal' || templateKey === 'blue-vertical') content = `<div class="weather-blue-heading" style="${weatherPositionStyle(layout.heading)}"><div><strong>${escapeHtml(title)}</strong><span>${escapeHtml(weatherDayName(current.date))}</span></div><b>${escapeHtml(currentTemperature)}</b></div><div class="weather-blue-details"><span>♧ ${escapeHtml(weatherCondition(current.code))}</span><span>♨ ${escapeHtml(weatherTemperature(current.max - current.min, unit))} variação</span><span>◉ Atualização diária</span></div><div class="weather-blue-hero-icon" aria-hidden="true">${weatherIcon(current.code, config.iconStyle)}</div><div class="weather-blue-days" style="${weatherPositionStyle(layout.forecast)}">${skyDays}</div>`;
  else if (templateKey === 'glass-horizontal' || templateKey === 'glass-vertical') content = `<div class="weather-glass-heading" style="${weatherPositionStyle(layout.heading)}"><strong>WEEKLY WEATHER</strong><span>${escapeHtml(title)} · ${escapeHtml(currentTemperature)}</span></div><div class="weather-glass-board" style="${weatherPositionStyle(layout.forecast)}">${glassDays}</div>`;
  else if (templateKey === 'weekly') content = `<div class="weather-weekly-heading" style="${weatherPositionStyle(layout.heading)}"><strong>${escapeHtml(title)}</strong><span>Previsão para 3 dias</span></div><div class="weather-weekly-board" style="${weatherPositionStyle(layout.forecast)}"><div class="weather-weekly-current">${currentMarkup}</div><div class="weather-weekly-days">${cards}</div></div>`;
  else if (templateKey === 'clima') content = `<div class="weather-clima-heading" style="${weatherPositionStyle(layout.heading)}"><strong>CLIMA TEMPO</strong><span>${escapeHtml(title)}</span></div><div class="weather-clima-board" style="${weatherPositionStyle(layout.forecast)}"><div class="weather-clima-now"><small>AGORA</small><strong>${escapeHtml(weatherTemperature(current.max, unit))}</strong><i aria-hidden="true">${weatherIcon(current.code, config.iconStyle)}</i></div><div class="weather-clima-days">${compactDays}</div></div>`;
  else content = `<div class="weather-preview-heading" style="${weatherPositionStyle(layout.heading)}"><strong>${escapeHtml(title)}</strong><span>Previsão para 3 dias</span></div><div class="weather-day-grid" style="${weatherPositionStyle(layout.forecast)}">${cards}</div>`;
  return `<div class="weather-preview weather-template-${templateKey}" style="--weather-accent:${accent};--weather-text:${text};--weather-size:${fontSize}px;font-family:${fontFamily};${image}"${interactive}${resourceId} role="img" aria-label="Pré-visualização da previsão para ${escapeHtml(title)}">${content}<div class="weather-preview-source">Atualização diária · ${escapeHtml(unit === 'FAHRENHEIT' ? 'Fahrenheit' : 'Celsius')}</div></div>`;
}
function weatherCondition(code) { const value = Number(code); if (value === 0) return 'Céu limpo'; if (value <= 3) return 'Parcialmente nublado'; if (value <= 48) return 'Nublado'; if (value <= 67) return 'Chuva'; if (value <= 77) return 'Neve'; if (value <= 82) return 'Pancadas'; return 'Trovoadas'; }
function weatherResourceCard(resource, context = false) { const config = weatherConfig(resource); const attached = Boolean(resource.attached); const actions = context ? (attached ? `<button class="btn btn-ghost icon-btn" title="Remover da playlist" aria-label="Remover da playlist" data-action="techplay-module-detach" data-module-key="weather" data-resource-id="${escapeHtml(resource.id)}">${icon('close')}</button>` : `<button class="btn btn-primary icon-btn" title="Adicionar à playlist" aria-label="Adicionar à playlist" data-action="techplay-module-attach" data-module-key="weather" data-resource-id="${escapeHtml(resource.id)}">${icon('plus')}</button>`) : `<button class="btn btn-ghost icon-btn" title="Editar previsão" aria-label="Editar previsão" data-action="weather-edit" data-resource-id="${escapeHtml(resource.id)}">${icon('edit')}</button><button class="btn btn-danger icon-btn" title="Excluir previsão" aria-label="Excluir previsão" data-action="weather-delete" data-resource-id="${escapeHtml(resource.id)}">${icon('trash')}</button>`; return `<article class="weather-resource-card ${attached ? 'is-attached' : ''}" draggable="${context ? 'true' : 'false'}" data-techplay-module-resource data-module-key="weather" data-resource-id="${escapeHtml(resource.id)}" data-resource-name="${escapeHtml(resource.name)}" data-resource-type="city"><button class="weather-resource-preview-button" type="button" data-action="weather-preview" data-resource-id="${escapeHtml(resource.id)}" aria-label="Ampliar previsão de ${escapeHtml(resource.name)}">${weatherPreviewMarkup(resource, { interactive: false })}</button><div class="weather-resource-copy"><strong title="${escapeHtml(resource.name)}">${escapeHtml(resource.name)}</strong><span>${escapeHtml(config.geocodeLabel || [config.city, config.admin1, config.country].filter(Boolean).join(' · ') || resource.identifier || 'Localização não informada')}</span><small>${config.forecast?.fetchedAt ? `Atualizado ${escapeHtml(date(config.forecast.fetchedAt))}` : 'Aguardando atualização'}</small></div><div class="actions weather-resource-actions">${actions}</div></article>`; }
function weatherModuleHeading(context = false) { return context ? `<div class="playlist-source-heading techplay-reference-heading"><div><h3>${icon('weather')}Previsão do tempo</h3><small>Previsão atualizada diariamente para os players.</small></div><button class="btn btn-primary" type="button" data-action="weather-new">${icon('plus')}<span>Nova previsão do tempo</span></button></div>` : `<div class="view-header techplay-reference-heading weather-view-heading"><div><h2>Previsão do tempo</h2><p>Escolha a cidade, personalize o template e adicione à playlist.</p></div><div class="weather-view-actions"><form class="weather-search-form" data-weather-search-form><label><span>Buscar</span><input type="search" data-weather-search placeholder="Nome ou cidade" aria-label="Buscar previsão"></label><button class="btn btn-secondary" type="submit">${icon('search')}<span>Buscar</span></button></form><button class="btn btn-primary" type="button" data-action="weather-new">${icon('plus')}<span>Nova previsão do tempo</span></button></div></div>`; }
function weatherModuleBodyMarkup(data, context = false, search = '') { const query = String(search || '').trim().toLocaleLowerCase(); const resources = (data.resources || []).filter((resource) => !query || `${resource.name} ${resource.identifier || ''} ${weatherConfig(resource).geocodeLabel || ''}`.toLocaleLowerCase().includes(query)); return `<section class="panel weather-module-panel"><div class="panel-header"><div><h3>${context ? 'Cidades configuradas' : 'Previsões configuradas'}</h3><small>${resources.length} ${resources.length === 1 ? 'previsão' : 'previsões'} · atualização diária</small></div>${context ? '<span class="badge">Biblioteca</span>' : ''}</div><div class="weather-resource-list">${resources.length ? resources.map((resource) => weatherResourceCard(resource, context)).join('') : `<div class="empty"><div class="techplay-module-empty-icon">${icon('weather')}</div><strong>${query ? 'Nenhuma previsão encontrada' : 'Nenhuma previsão configurada'}</strong><span>${query ? 'Tente buscar por outro nome ou cidade.' : 'Clique em “Nova previsão do tempo” para começar.'}</span></div>`}</div></section>`; }
function weatherModuleShellMarkup(context = false) { return `<div class="${context ? 'playlist-context-source' : 'techplay-module-page'} weather-module-view" data-techplay-module-view data-module-key="weather" data-module-context="${context ? 'true' : 'false'}">${weatherModuleHeading(context)}${context ? '' : '<div class="weather-module-search-state" data-weather-search-state></div>'}<div data-techplay-module-body><section class="panel"><div class="empty techplay-module-loading"><span class="loading-spinner" aria-hidden="true"></span>Carregando previsão do tempo…</div></section></div></div>`; }
function weatherEditorMarkup(resource = null) { const config = weatherConfig(resource); const layout = weatherLayout(config); const layoutJson = JSON.stringify(layout); const fontSize = Number(config.fontSize || 34); const sample = { ...(resource || { name: config.city || 'Nova previsão' }), config: { ...config, forecast: config.forecast || { days: [{ date: new Date().toISOString().slice(0, 10), code: 1, max: 28, min: 20 }, { date: new Date(Date.now() + 86400000).toISOString().slice(0, 10), code: 61, max: 25, min: 18 }, { date: new Date(Date.now() + 172800000).toISOString().slice(0, 10), code: 3, max: 26, min: 19 }] } } }; return `<div class="weather-editor"><div class="weather-editor-grid"><div class="weather-editor-fields"><div class="field"><label>Nome da previsão</label><input name="name" maxlength="160" required value="${escapeHtml(resource?.name || '')}" placeholder="Ex.: São Paulo hoje"></div><div class="weather-location-grid"><div class="field"><label>País</label><input name="country" value="${escapeHtml(config.country || '')}" placeholder="Brasil"></div><div class="field"><label>Estado</label><input name="admin1" value="${escapeHtml(config.admin1 || '')}" placeholder="São Paulo"></div><div class="field"><label>Cidade</label><input name="city" value="${escapeHtml(config.city || '')}" required placeholder="São Paulo"></div></div><input type="hidden" name="countryCode" value="${escapeHtml(config.countryCode || '')}"><input type="hidden" name="latitude" value="${escapeHtml(config.latitude || '')}"><input type="hidden" name="longitude" value="${escapeHtml(config.longitude || '')}"><input type="hidden" name="timezone" value="${escapeHtml(config.timezone || '')}"><button class="btn btn-secondary weather-geocode-button" type="button" data-action="weather-geocode">${icon('location')}<span>Validar localização</span></button><div class="weather-location-status muted-copy" data-weather-location-status>${escapeHtml(config.geocodeLabel || 'Informe país, estado e cidade; a localização será validada ao salvar.')}</div><div class="weather-form-row"><div class="field"><label>Unidade</label><select name="unit"><option value="CELSIUS" ${String(config.unit || 'CELSIUS') === 'CELSIUS' ? 'selected' : ''}>Celsius (°C)</option><option value="FAHRENHEIT" ${String(config.unit || '') === 'FAHRENHEIT' ? 'selected' : ''}>Fahrenheit (°F)</option></select></div><div class="field"><label>Fonte</label><select name="fontFamily">${['Arial', 'Roboto', 'Trebuchet MS', 'Verdana', 'Georgia'].map((font) => `<option ${String(config.fontFamily || 'Arial') === font ? 'selected' : ''}>${font}</option>`).join('')}</select></div><div class="field"><label>Tamanho da fonte</label><select name="fontSize">${[22, 26, 30, 34, 38, 42, 48].map((size) => `<option value="${size}" ${fontSize === size ? 'selected' : ''}>${size} px</option>`).join('')}</select></div></div><div class="weather-form-row"><div class="field"><label>Cor da fonte</label><input name="textColor" type="color" value="${escapeHtml(config.textColor || '#FFFFFF')}"></div><div class="field"><label>Cor de destaque</label><input name="accentColor" type="color" value="${escapeHtml(config.accentColor || '#70B300')}"></div><div class="field"><label>Ícones</label><select name="iconStyle"><option value="symbols" ${config.iconStyle !== 'minimal' ? 'selected' : ''}>Detalhados</option><option value="minimal" ${config.iconStyle === 'minimal' ? 'selected' : ''}>Minimalistas</option></select></div></div><div class="field"><label>Imagem de fundo (URL opcional)</label><input name="backgroundUrl" type="url" maxlength="600" value="${escapeHtml(config.backgroundUrl || '')}" placeholder="https://..."><small class="muted-copy">Se ficar vazio, o template usa o fundo padrão.</small></div><input type="hidden" name="layoutJson" value="${escapeHtml(layoutJson)}"></div><div class="weather-editor-preview-column"><span class="weather-editor-preview-label">Pré-visualização · arraste os blocos</span><div data-weather-editor-preview>${weatherEditorStageMarkup(sample, layout)}</div><small class="muted-copy">Mova o título e o conjunto de dias com o mouse. A posição será salva junto com a previsão.</small></div></div></div>`; }
function weatherEditorStageMarkup(resource, layout) { const config = weatherConfig(resource); const days = Array.isArray(config.forecast?.days) ? config.forecast.days.slice(0, 3) : []; const unit = config.unit || 'CELSIUS'; const title = config.geocodeLabel || config.city || resource.name || 'Nova previsão'; const fontFamily = escapeHtml(config.fontFamily || 'Arial'); return `<div class="weather-layout-stage" style="--weather-accent:${escapeHtml(config.accentColor || '#70B300')};--weather-text:${escapeHtml(config.textColor || '#FFFFFF')};--weather-size:${Math.max(14, Math.min(96, Number(config.fontSize || 34)))}px;font-family:${fontFamily};"><div class="weather-layout-layer weather-layout-heading" data-weather-drag-key="heading" style="${weatherPositionStyle(layout.heading)}"><strong>${escapeHtml(title)}</strong><span>Previsão para 3 dias</span></div><div class="weather-layout-layer weather-layout-days" data-weather-drag-key="forecast" style="${weatherPositionStyle(layout.forecast)}">${(days.length ? days : [{ date: new Date().toISOString().slice(0, 10), code: 1, max: 28, min: 20 }, { date: new Date(Date.now() + 86400000).toISOString().slice(0, 10), code: 61, max: 25, min: 18 }, { date: new Date(Date.now() + 172800000).toISOString().slice(0, 10), code: 3, max: 26, min: 19 }]).map((day) => `<div class="weather-layout-day"><strong>${escapeHtml(weatherDayName(day.date))}</strong><span>${weatherIcon(day.code, config.iconStyle)}</span><b>${escapeHtml(weatherTemperature(day.max, unit))}</b><small>${escapeHtml(weatherTemperature(day.min, unit))}</small></div>`).join('')}</div></div>`; }
async function openWeatherEditor(resourceId = '') { let resource = null; if (resourceId) resource = (await requestCached(techPlayModulePath('weather'))).resources?.find((item) => item.id === resourceId) || null; const title = resource ? 'Editar previsão do tempo' : 'Nova previsão do tempo'; openModal(title, weatherEditorMarkup(resource), 'Salvar', async (form) => { let layout = {}; try { layout = JSON.parse(form.get('layoutJson') || '{}'); } catch (_) {} const city = String(form.get('city') || '').trim(); const config = { city, country: String(form.get('country') || '').trim(), admin1: String(form.get('admin1') || '').trim(), countryCode: String(form.get('countryCode') || '').trim(), latitude: Number(form.get('latitude')) || undefined, longitude: Number(form.get('longitude')) || undefined, timezone: String(form.get('timezone') || '').trim() || undefined, unit: form.get('unit') || 'CELSIUS', fontFamily: form.get('fontFamily') || 'Arial', fontSize: Number(form.get('fontSize') || 34), textColor: form.get('textColor') || '#FFFFFF', accentColor: form.get('accentColor') || '#70B300', iconStyle: form.get('iconStyle') || 'symbols', backgroundUrl: String(form.get('backgroundUrl') || '').trim() || undefined, layout }; const body = { name: String(form.get('name') || '').trim(), resourceType: 'city', identifier: city, config }; const endpoint = resource ? techPlayModulePath('weather', `/resources/${encodeURIComponent(resource.id)}`) : techPlayModulePath('weather', '/resources'); await request(endpoint, { method: resource ? 'PATCH' : 'POST', body: JSON.stringify(body) }); toast(resource ? 'Previsão atualizada.' : 'Previsão criada.'); }, 'btn-primary', 'weather-editor-modal'); document.querySelector('#activeModal .modal-body')?.setAttribute('data-location-picker-skip', 'true'); window.setTimeout(bindWeatherEditorDrag, 0); }
function weatherTemplatePreviewMarkup(templateKey) { const sample = { name: 'São Paulo', config: { templateKey, city: 'São Paulo', admin1: 'SP', country: 'Brasil', forecast: { days: [{ date: new Date().toISOString().slice(0, 10), code: 1, max: 27, min: 19 }, { date: new Date(Date.now() + 86400000).toISOString().slice(0, 10), code: 61, max: 25, min: 18 }, { date: new Date(Date.now() + 172800000).toISOString().slice(0, 10), code: 3, max: 26, min: 19 }] } } }; return weatherPreviewMarkup(sample, { templateKey }); }
function weatherTemplatePickerMarkup(selectedKey = 'blue-horizontal') { const selected = WEATHER_CREATION_TEMPLATES.some((template) => template.key === selectedKey) ? selectedKey : 'blue-horizontal'; return `<div class="weather-template-picker" data-weather-template-picker><input type="hidden" name="wizardStep" value="template"><input type="hidden" name="templateKey" value="${escapeHtml(selected)}"><p class="weather-wizard-intro">Escolha um dos modelos e da orientação do template para começar a personalizar a sua previsão do tempo.</p><div class="weather-template-picker-grid">${WEATHER_CREATION_TEMPLATES.map((template) => `<button type="button" class="weather-template-option ${template.key === selected ? 'is-selected' : ''}" data-weather-template-option data-template-key="${escapeHtml(template.key)}" aria-pressed="${template.key === selected ? 'true' : 'false'}"><span class="weather-template-option-preview">${weatherTemplatePreviewMarkup(template.key)}</span><span class="weather-template-option-copy"><strong>${escapeHtml(template.name)}</strong><small>${escapeHtml(template.description)}</small></span><span class="weather-template-option-check">${icon('check')}</span></button>`).join('')}</div></div>`; }
function weatherEditorMarkup(resource = null, selectedTemplate = 'classic') { const originalConfig = weatherConfig(resource); const templateKey = WEATHER_TEMPLATES.some((template) => template.key === selectedTemplate) ? selectedTemplate : weatherTemplateKey(originalConfig); const config = { ...originalConfig, templateKey }; const layout = weatherLayout(config); const layoutJson = JSON.stringify(layout); const fontSize = Number(config.fontSize || 34); const sample = { ...(resource || { name: config.city || 'Nova previsão' }), config: { ...config, forecast: config.forecast || { days: [{ date: new Date().toISOString().slice(0, 10), code: 1, max: 28, min: 20 }, { date: new Date(Date.now() + 86400000).toISOString().slice(0, 10), code: 61, max: 25, min: 18 }, { date: new Date(Date.now() + 172800000).toISOString().slice(0, 10), code: 3, max: 26, min: 19 }] } } }; return `<div class="weather-editor"><input type="hidden" name="templateKey" value="${escapeHtml(templateKey)}"><div class="weather-editor-grid"><div class="weather-editor-fields"><div class="field"><label>Nome da previsão</label><input name="name" maxlength="160" required value="${escapeHtml(resource?.name || '')}" placeholder="Ex.: São Paulo hoje"></div><div class="weather-location-grid"><div class="field"><label>País</label><input name="country" value="${escapeHtml(config.country || '')}" placeholder="Brasil"></div><div class="field"><label>Estado</label><input name="admin1" value="${escapeHtml(config.admin1 || '')}" placeholder="São Paulo"></div><div class="field"><label>Cidade</label><input name="city" value="${escapeHtml(config.city || '')}" required placeholder="São Paulo"></div></div><input type="hidden" name="countryCode" value="${escapeHtml(config.countryCode || '')}"><input type="hidden" name="latitude" value="${escapeHtml(config.latitude || '')}"><input type="hidden" name="longitude" value="${escapeHtml(config.longitude || '')}"><input type="hidden" name="timezone" value="${escapeHtml(config.timezone || '')}"><button class="btn btn-secondary weather-geocode-button" type="button" data-action="weather-geocode">${icon('location')}<span>Validar localização</span></button><div class="weather-location-status muted-copy" data-weather-location-status>${escapeHtml(config.geocodeLabel || 'Informe país, estado e cidade; a localização será validada ao salvar.')}</div><div class="weather-form-row"><div class="field"><label>Unidade</label><select name="unit"><option value="CELSIUS" ${String(config.unit || 'CELSIUS') === 'CELSIUS' ? 'selected' : ''}>Celsius (°C)</option><option value="FAHRENHEIT" ${String(config.unit || '') === 'FAHRENHEIT' ? 'selected' : ''}>Fahrenheit (°F)</option></select></div><div class="field"><label>Fonte</label><select name="fontFamily">${['Arial', 'Roboto', 'Trebuchet MS', 'Verdana', 'Georgia'].map((font) => `<option ${String(config.fontFamily || 'Arial') === font ? 'selected' : ''}>${font}</option>`).join('')}</select></div><div class="field"><label>Tamanho da fonte</label><select name="fontSize">${[22, 26, 30, 34, 38, 42, 48].map((size) => `<option value="${size}" ${fontSize === size ? 'selected' : ''}>${size} px</option>`).join('')}</select></div></div><div class="weather-form-row"><div class="field"><label>Cor da fonte</label><input name="textColor" type="color" value="${escapeHtml(config.textColor || '#FFFFFF')}"></div><div class="field"><label>Cor de destaque</label><input name="accentColor" type="color" value="${escapeHtml(config.accentColor || '#70B300')}"></div><div class="field"><label>Ícones</label><select name="iconStyle"><option value="symbols" ${config.iconStyle !== 'minimal' ? 'selected' : ''}>Detalhados</option><option value="minimal" ${config.iconStyle === 'minimal' ? 'selected' : ''}>Minimalistas</option></select></div></div><div class="field"><label>Imagem de fundo (URL opcional)</label><input name="backgroundUrl" type="url" maxlength="600" value="${escapeHtml(config.backgroundUrl || '')}" placeholder="https://..."><small class="muted-copy">Se ficar vazio, o template usa o fundo padrão.</small></div><input type="hidden" name="layoutJson" value="${escapeHtml(layoutJson)}"></div><div class="weather-editor-preview-column"><span class="weather-editor-preview-label">Pré-visualização · arraste os blocos</span><div data-weather-editor-preview>${weatherEditorStageMarkup(sample, layout, templateKey)}</div><small class="muted-copy">Mova o título e o conjunto de dias com o mouse. A posição será salva junto com a previsão.</small></div></div></div>`; }
function weatherEditorStageMarkup(resource, layout, templateKey = 'blue-horizontal') { const config = weatherConfig(resource); const fontFamily = escapeHtml(config.fontFamily || 'Arial'); const style = `--weather-accent:${escapeHtml(config.accentColor || '#70B300')};--weather-text:${escapeHtml(config.textColor || '#FFFFFF')};--weather-size:${Math.max(14, Math.min(96, Number(config.fontSize || 34)))}px;font-family:${fontFamily};`; const preview = weatherPreviewMarkup(resource, { templateKey }); return `<div class="weather-layout-stage weather-editor-stage weather-editor-stage-${escapeHtml(templateKey)}" style="${style}"><div class="weather-editor-live-preview">${preview}</div><div class="weather-editor-drag-layer weather-editor-drag-heading" data-weather-drag-key="heading" style="${weatherPositionStyle(layout.heading)}" aria-label="Arraste o cabeçalho"></div><div class="weather-editor-drag-layer weather-editor-drag-forecast" data-weather-drag-key="forecast" style="${weatherPositionStyle(layout.forecast)}" aria-label="Arraste a previsão"></div></div>`; }
async function saveWeatherForm(formData, resource, selectedTemplate) { let layout = {}; try { layout = JSON.parse(formData.get('layoutJson') || '{}'); } catch (_) {} const city = String(formData.get('city') || '').trim(); const config = { templateKey: String(formData.get('templateKey') || selectedTemplate || 'classic'), city, country: String(formData.get('country') || '').trim(), admin1: String(formData.get('admin1') || '').trim(), countryCode: String(formData.get('countryCode') || '').trim(), latitude: Number(formData.get('latitude')) || undefined, longitude: Number(formData.get('longitude')) || undefined, timezone: String(formData.get('timezone') || '').trim() || undefined, unit: formData.get('unit') || 'CELSIUS', fontFamily: formData.get('fontFamily') || 'Arial', fontSize: Number(formData.get('fontSize') || 34), textColor: formData.get('textColor') || '#FFFFFF', accentColor: formData.get('accentColor') || '#70B300', iconStyle: formData.get('iconStyle') || 'symbols', backgroundUrl: String(formData.get('backgroundUrl') || '').trim() || undefined, layout }; const body = { name: String(formData.get('name') || '').trim(), resourceType: 'city', identifier: city, config }; const endpoint = resource ? techPlayModulePath('weather', `/resources/${encodeURIComponent(resource.id)}`) : techPlayModulePath('weather', '/resources'); await request(endpoint, { method: resource ? 'PATCH' : 'POST', body: JSON.stringify(body) }); toast(resource ? 'Previsão atualizada.' : 'Previsão criada.'); }
async function openWeatherEditor(resourceId = '') { let resource = null; if (resourceId) resource = (await requestCached(techPlayModulePath('weather'))).resources?.find((item) => item.id === resourceId) || null; const selectedTemplate = resource ? weatherTemplateKey(resource) : 'classic'; if (resource) { openModal('Editar previsão do tempo', weatherEditorMarkup(resource, selectedTemplate), 'Salvar', (form) => saveWeatherForm(form, resource, selectedTemplate), 'btn-primary', 'weather-editor-modal'); document.querySelector('#activeModal .modal-body')?.setAttribute('data-location-picker-skip', 'true'); window.setTimeout(bindWeatherEditorDrag, 0); return; } openModal('Escolha um modelo', weatherTemplatePickerMarkup(selectedTemplate), 'Avançar', async (form) => { if (form.get('wizardStep') === 'template') { const modal = document.getElementById('activeModal'); const chosen = form.get('templateKey') || 'classic'; modal.querySelector('.modal-header h3').textContent = 'Nova previsão do tempo'; modal.querySelector('.modal-body').innerHTML = weatherEditorMarkup(null, chosen); modal.querySelector('button[type="submit"]').innerHTML = `${icon('save')}<span>Salvar previsão</span>`; modal.querySelector('.modal-body')?.setAttribute('data-location-picker-skip', 'true'); window.setTimeout(bindWeatherEditorDrag, 0); return false; } return saveWeatherForm(form, null, form.get('templateKey') || 'classic'); }, 'btn-primary', 'weather-editor-modal'); const next = document.querySelector('#activeModal button[type="submit"]'); if (next) next.innerHTML = `${icon('arrowRight')}<span>Avançar</span>`; }
async function hydrateWeatherModule(root) { if (!root || root.dataset.techplayHydration) return; root.dataset.techplayHydration = 'loading'; const body = root.querySelector('[data-techplay-module-body]'); try { const playlistId = root.dataset.moduleContext === 'true' ? root.closest('[data-playlist-editor]')?.dataset.playlistId || '' : ''; const query = playlistId ? `?playlistId=${encodeURIComponent(playlistId)}` : ''; const data = await requestCached(`${techPlayModulePath('weather')}${query}`); if (body) body.innerHTML = weatherModuleBodyMarkup(data, root.dataset.moduleContext === 'true', root.dataset.weatherSearch || ''); root.dataset.techplayHydration = 'ready'; } catch (error) { if (body) body.innerHTML = `<div class="panel"><div class="empty"><strong>Previsão do tempo</strong>${escapeHtml(error.message || 'Não foi possível carregar as previsões.')}</div></div>`; root.dataset.techplayHydration = 'error'; } }
function bindWeatherEditorDrag() { const stage = document.querySelector('[data-weather-editor-preview] .weather-layout-stage'); const input = document.querySelector('#activeModal input[name="layoutJson"]'); if (!stage || !input || stage.dataset.dragBound) return; stage.dataset.dragBound = 'true'; let active = null; const readLayout = () => { try { return JSON.parse(input.value || '{}'); } catch (_) { return weatherLayout({}); } }; const saveLayout = (layout) => { input.value = JSON.stringify(layout); }; stage.addEventListener('pointerdown', (event) => { const layer = event.target.closest('[data-weather-drag-key]'); if (!layer) return; const key = layer.dataset.weatherDragKey; const layout = readLayout(); active = { key, layout, startX: event.clientX, startY: event.clientY, start: { ...layout[key] }, stageRect: stage.getBoundingClientRect() }; layer.setPointerCapture?.(event.pointerId); stage.classList.add('is-dragging'); event.preventDefault(); }); stage.addEventListener('pointermove', (event) => { if (!active) return; const dx = (event.clientX - active.startX) / active.stageRect.width * 100; const dy = (event.clientY - active.startY) / active.stageRect.height * 100; active.layout[active.key] = { ...active.start, x: Math.max(0, Math.min(90, active.start.x + dx)), y: Math.max(0, Math.min(88, active.start.y + dy)) }; const layer = stage.querySelector(`[data-weather-drag-key="${active.key}"]`); if (layer) layer.style.cssText = weatherPositionStyle(active.layout[active.key]); saveLayout(active.layout); }); const stop = () => { active = null; stage.classList.remove('is-dragging'); }; stage.addEventListener('pointerup', stop); stage.addEventListener('pointercancel', stop); }
function weatherPreviewMarkup(resource, options = {}) {
  const config = weatherConfig(resource); const layout = weatherLayout(config); const days = weatherDays(config); const unit = config.unit || 'CELSIUS'; const accent = escapeHtml(config.accentColor || '#70B300'); const titleColor = escapeHtml(config.titleColor || config.textColor || '#FFFFFF'); const sourceColor = escapeHtml(config.sourceColor || config.textColor || '#FFFFFF'); const text = escapeHtml(config.textColor || titleColor || '#FFFFFF'); const image = config.backgroundUrl ? `background-image:linear-gradient(135deg, rgba(4,18,42,.45), rgba(4,12,25,.88)),url('${escapeHtml(config.backgroundUrl)}');` : ''; const title = config.geocodeLabel || [config.city, config.admin1, config.country].filter(Boolean).join(' · ') || resource?.name || 'Previsão do tempo';
  const interactive = options.interactive ? ' data-action="weather-preview"' : ''; const resourceId = resource?.id ? ` data-resource-id="${escapeHtml(resource.id)}"` : ''; const fontFamily = escapeHtml(config.fontFamily || 'Arial'); const fontSize = Math.max(14, Math.min(96, Number(config.fontSize || 34))); const templateKey = options.templateKey || weatherTemplateKey(config); const cards = days.map((day) => weatherDayCardMarkup(day, config, unit)).join(''); const skyDays = days.map((day) => weatherSkyDayMarkup(day, config, unit)).join(''); const glassDays = days.map((day) => weatherGlassDayMarkup(day, config, unit)).join(''); const current = days[0]; const currentTemperature = weatherSignedTemperature(current.max, unit); const currentMarkup = `<div class="weather-current-day"><small>${escapeHtml(weatherDayName(current.date))}</small><strong>${escapeHtml(weatherTemperature(current.max, unit))}</strong><span>${escapeHtml(weatherTemperature(current.min, unit))}</span><i aria-hidden="true">${weatherIcon(current.code, config.iconStyle)}</i></div>`; const compactDays = days.slice(1).map((day) => `<div class="weather-compact-day"><span>${escapeHtml(weatherDayName(day.date))}</span><b>${escapeHtml(weatherTemperature(day.max, unit))}</b><small>${escapeHtml(weatherTemperature(day.min, unit))}</small></div>`).join(''); let content = '';
  if (templateKey === 'blue-horizontal' || templateKey === 'blue-vertical') content = `<div class="weather-blue-heading" style="${weatherPositionStyle(layout.heading)}"><div><strong>${escapeHtml(title)}</strong><span>${escapeHtml(weatherDayName(current.date))}</span></div><b>${escapeHtml(currentTemperature)}</b></div><div class="weather-blue-details"><span>♧ ${escapeHtml(weatherCondition(current.code))}</span><span>♨ ${escapeHtml(weatherTemperature(current.max - current.min, unit))} variação</span><span>◉ Atualização diária</span></div><div class="weather-blue-hero-icon" aria-hidden="true">${weatherIcon(current.code, config.iconStyle)}</div><div class="weather-blue-days" style="${weatherPositionStyle(layout.forecast)}">${skyDays}</div>`;
  else if (templateKey === 'glass-horizontal' || templateKey === 'glass-vertical') content = `<div class="weather-glass-heading" style="${weatherPositionStyle(layout.heading)}"><strong>WEEKLY WEATHER</strong><span>${escapeHtml(title)} · ${escapeHtml(currentTemperature)}</span></div><div class="weather-glass-board" style="${weatherPositionStyle(layout.forecast)}">${glassDays}</div>`;
  else if (templateKey === 'weekly') content = `<div class="weather-weekly-heading" style="${weatherPositionStyle(layout.heading)}"><strong>${escapeHtml(title)}</strong><span>Previsão para 3 dias</span></div><div class="weather-weekly-board" style="${weatherPositionStyle(layout.forecast)}"><div class="weather-weekly-current">${currentMarkup}</div><div class="weather-weekly-days">${cards}</div></div>`;
  else if (templateKey === 'clima') content = `<div class="weather-clima-heading" style="${weatherPositionStyle(layout.heading)}"><strong>CLIMA TEMPO</strong><span>${escapeHtml(title)}</span></div><div class="weather-clima-board" style="${weatherPositionStyle(layout.forecast)}"><div class="weather-clima-now"><small>AGORA</small><strong>${escapeHtml(weatherTemperature(current.max, unit))}</strong><i aria-hidden="true">${weatherIcon(current.code, config.iconStyle)}</i></div><div class="weather-clima-days">${compactDays}</div></div>`;
  else content = `<div class="weather-preview-heading" style="${weatherPositionStyle(layout.heading)}"><strong>${escapeHtml(title)}</strong><span>Previsão para 3 dias</span></div><div class="weather-day-grid" style="${weatherPositionStyle(layout.forecast)}">${cards}</div>`;
  return `<div class="weather-preview weather-template-${templateKey}" style="--weather-accent:${accent};--weather-text:${text};--weather-title-color:${titleColor};--weather-source-color:${sourceColor};--weather-size:${fontSize}px;font-family:${fontFamily};${image}"${interactive}${resourceId} role="img" aria-label="Pré-visualização da previsão para ${escapeHtml(title)}">${content}<div class="weather-preview-source">Atualização diária · ${escapeHtml(unit === 'FAHRENHEIT' ? 'Fahrenheit' : 'Celsius')}</div></div>`;
}
function weatherEditorColorValue(config, key, fallback) { return escapeHtml(config[key] || config.textColor || fallback); }
function weatherEditorMarkup(resource = null, selectedTemplate = 'blue-horizontal') {
  const originalConfig = weatherConfig(resource); const templateKey = WEATHER_TEMPLATES.some((template) => template.key === selectedTemplate) ? selectedTemplate : weatherTemplateKey(originalConfig); const config = { ...originalConfig, templateKey }; const layout = weatherLayout(config); const layoutJson = JSON.stringify(layout); const fontSize = Number(config.fontSize || 34); const sample = { ...(resource || { name: config.city || 'Nova previsão' }), config: { ...config, forecast: config.forecast || { days: weatherSampleDays() } } }; const cityLabel = config.geocodeLabel || [config.city, config.admin1, config.country].filter(Boolean).join(' · ') || 'Informe uma cidade';
  const accentColor = weatherEditorColorValue(config, 'accentColor', '#70B300'); const titleColor = weatherEditorColorValue(config, 'titleColor', '#FFFFFF'); const sourceColor = weatherEditorColorValue(config, 'sourceColor', '#FFFFFF');
  const colorFields = `<div class="weather-form-row weather-color-row"><div class="field"><label>Cor de destaque</label><div class="news-color-control weather-color-control"><input class="news-color-input weather-color-input" name="accentColor" type="color" value="${accentColor}" aria-label="Escolher cor de destaque"><output class="news-color-value" data-weather-color-value="accentColor">${accentColor}</output></div><small class="muted-copy">Fundo, cards e destaques.</small></div><div class="field"><label>Cor do título</label><div class="news-color-control weather-color-control"><input class="news-color-input weather-color-input" name="titleColor" type="color" value="${titleColor}" aria-label="Escolher cor do título"><output class="news-color-value" data-weather-color-value="titleColor">${titleColor}</output></div><small class="muted-copy">Cidade e título do modelo.</small></div><div class="field"><label>Cor da fonte</label><div class="news-color-control weather-color-control"><input class="news-color-input weather-color-input" name="sourceColor" type="color" value="${sourceColor}" aria-label="Escolher cor da fonte"><output class="news-color-value" data-weather-color-value="sourceColor">${sourceColor}</output></div><small class="muted-copy">Informações auxiliares.</small></div></div>`;
  return `<div class="weather-editor" data-weather-form><input type="hidden" name="templateKey" value="${escapeHtml(templateKey)}"><input type="hidden" name="countryCode" value="${escapeHtml(config.countryCode || '')}"><input type="hidden" name="latitude" value="${escapeHtml(config.latitude || '')}"><input type="hidden" name="longitude" value="${escapeHtml(config.longitude || '')}"><input type="hidden" name="timezone" value="${escapeHtml(config.timezone || '')}"><div class="weather-editor-grid"><div class="weather-editor-fields"><div class="field"><label>Nome do conteúdo</label><input name="name" maxlength="160" required value="${escapeHtml(resource?.name || '')}" placeholder="Ex.: Previsão de Salvador"></div><div class="weather-location-grid"><div class="field"><label>País</label><input name="country" required value="${escapeHtml(config.country || '')}" placeholder="Brasil"></div><div class="field"><label>Estado</label><input name="admin1" required value="${escapeHtml(config.admin1 || '')}" placeholder="Bahia"></div><div class="field"><label>Cidade</label><input name="city" required value="${escapeHtml(config.city || '')}" placeholder="Salvador" autocomplete="address-level2"></div></div><div class="weather-location-actions"><button class="btn btn-secondary" type="button" data-action="weather-geocode">${icon('search')}<span>Validar localização</span></button><button class="btn btn-ghost" type="button" data-action="weather-use-location">${icon('location')}<span>Usar minha localização</span></button></div><div class="weather-location-status muted-copy" data-weather-location-status>${escapeHtml(cityLabel)}</div><div class="weather-form-row"><div class="field"><label>Unidade</label><select name="unit"><option value="CELSIUS" ${String(config.unit || 'CELSIUS') === 'CELSIUS' ? 'selected' : ''}>Celsius (°C)</option><option value="FAHRENHEIT" ${String(config.unit || '') === 'FAHRENHEIT' ? 'selected' : ''}>Fahrenheit (°F)</option></select></div><div class="field"><label>Fonte</label><select name="fontFamily">${['Arial', 'Roboto', 'Trebuchet MS', 'Verdana', 'Georgia'].map((font) => `<option ${String(config.fontFamily || 'Arial') === font ? 'selected' : ''}>${font}</option>`).join('')}</select></div><div class="field"><label>Tamanho da fonte</label><select name="fontSize">${[22, 26, 30, 34, 38, 42, 48].map((size) => `<option value="${size}" ${fontSize === size ? 'selected' : ''}>${size} px</option>`).join('')}</select></div></div>${colorFields}<div class="weather-form-row"><div class="field"><label>Imagem de fundo (URL opcional)</label><input name="backgroundUrl" type="url" maxlength="600" value="${escapeHtml(config.backgroundUrl || '')}" placeholder="https://..."><small class="muted-copy">Se ficar vazio, o template usa o fundo padrão.</small></div></div><input type="hidden" name="layoutJson" value="${escapeHtml(layoutJson)}"></div><div class="weather-editor-preview-column"><span class="weather-editor-preview-label">Pré-visualização · arraste os blocos</span><div data-weather-editor-preview>${weatherEditorStageMarkup(sample, layout, templateKey)}</div><small class="muted-copy">Mova o título e o conjunto de dias com o mouse. A posição será salva junto com a previsão.</small></div></div></div>`;
}
function syncWeatherEditorPreview(form) { const preview = form?.querySelector('[data-weather-editor-preview] .weather-preview'); if (!preview) return; const fields = form.elements || {}; const accent = fields.accentColor?.value || '#70B300'; const title = fields.titleColor?.value || '#FFFFFF'; const source = fields.sourceColor?.value || '#FFFFFF'; preview.style.setProperty('--weather-accent', accent); preview.style.setProperty('--weather-title-color', title); preview.style.setProperty('--weather-source-color', source); preview.style.setProperty('--weather-text', title); preview.style.setProperty('--weather-size', `${Math.max(14, Math.min(96, Number(fields.fontSize?.value || 34)))}px`); preview.style.fontFamily = fields.fontFamily?.value || 'Arial'; form.querySelectorAll('[data-weather-color-value]').forEach((output) => { const input = fields[output.dataset.weatherColorValue]; if (input?.value) output.value = input.value.toUpperCase(), output.textContent = input.value.toUpperCase(); }); }
function saveWeatherForm(formData, resource, selectedTemplate) { let layout = {}; try { layout = JSON.parse(formData.get('layoutJson') || '{}'); } catch (_) {} const city = String(formData.get('city') || '').trim(); const titleColor = formData.get('titleColor') || formData.get('textColor') || '#FFFFFF'; const sourceColor = formData.get('sourceColor') || titleColor; const config = { templateKey: String(formData.get('templateKey') || selectedTemplate || 'blue-horizontal'), city, country: String(formData.get('country') || '').trim(), admin1: String(formData.get('admin1') || '').trim(), countryCode: String(formData.get('countryCode') || '').trim().toUpperCase(), latitude: Number(formData.get('latitude')) || undefined, longitude: Number(formData.get('longitude')) || undefined, timezone: String(formData.get('timezone') || '').trim() || undefined, unit: formData.get('unit') || 'CELSIUS', fontFamily: formData.get('fontFamily') || 'Arial', fontSize: Number(formData.get('fontSize') || 34), textColor: titleColor, titleColor, sourceColor, accentColor: formData.get('accentColor') || '#70B300', iconStyle: formData.get('iconStyle') || 'symbols', backgroundUrl: String(formData.get('backgroundUrl') || '').trim() || undefined, layout }; const body = { name: String(formData.get('name') || '').trim(), resourceType: 'city', identifier: city, config }; const endpoint = resource ? techPlayModulePath('weather', `/resources/${encodeURIComponent(resource.id)}`) : techPlayModulePath('weather', '/resources'); return request(endpoint, { method: resource ? 'PATCH' : 'POST', body: JSON.stringify(body) }).then(() => toast(resource ? 'Previsão atualizada.' : 'Previsão criada.')); }
async function weatherRefreshEditorForecast(modal) { const form = modal?.querySelector('[data-weather-form]'); const latitude = Number(form?.elements.latitude?.value); const longitude = Number(form?.elements.longitude?.value); if (!form || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return; const status = modal.querySelector('[data-weather-location-status]'); if (status) status.textContent = 'Localização encontrada. Consultando a previsão atual…'; try { const unit = form.elements.unit?.value || 'CELSIUS'; const params = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), unit }); const data = await request(`${techPlayModulePath('weather', `/forecast?${params.toString()}`)}`); const config = { city: form.elements.city?.value || '', country: form.elements.country?.value || '', admin1: form.elements.admin1?.value || '', countryCode: form.elements.countryCode?.value || '', latitude, longitude, timezone: form.elements.timezone?.value || '', unit, fontFamily: form.elements.fontFamily?.value || 'Arial', fontSize: Number(form.elements.fontSize?.value || 34), textColor: form.elements.titleColor?.value || '#FFFFFF', titleColor: form.elements.titleColor?.value || '#FFFFFF', sourceColor: form.elements.sourceColor?.value || '#FFFFFF', accentColor: form.elements.accentColor?.value || '#70B300', forecast: data.forecast }; const preview = form.querySelector('[data-weather-editor-preview] .weather-preview'); if (preview) preview.outerHTML = weatherPreviewMarkup({ name: form.elements.name?.value || 'Nova previsão', config }, { templateKey: form.elements.templateKey?.value || 'blue-horizontal' }); if (status) status.textContent = `${config.city}${config.admin1 ? ` · ${config.admin1}` : ''}${config.country ? ` · ${config.country}` : ''} · previsão atualizada`; syncWeatherEditorPreview(form); } catch (error) { if (status) status.textContent = error.message || 'Não foi possível consultar a previsão agora.'; } }
async function weatherApplySelectedLocation(modal, location) { if (!modal || !location) return; ['city', 'country', 'countryCode', 'admin1', 'latitude', 'longitude', 'timezone'].forEach((key) => { const input = modal.querySelector(`[name="${key}"]`); if (input) input.value = location[key] ?? ''; }); const status = modal.querySelector('[data-weather-location-status]'); if (status) status.textContent = `${location.label || location.city}${location.countryCode ? ` · ${String(location.countryCode).toUpperCase()}` : ''}`; const results = modal.querySelector('[data-weather-location-results]'); if (results) results.innerHTML = ''; syncWeatherEditorPreview(modal.querySelector('[data-weather-form]')); await weatherRefreshEditorForecast(modal); }
function weatherLocationOptionMarkup(location) { const attrs = ['city', 'country', 'countryCode', 'admin1', 'latitude', 'longitude', 'timezone'].map((key) => `data-location-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}="${escapeHtml(location[key] ?? '')}"`).join(' '); return `<button type="button" class="weather-location-option" data-action="weather-select-location" ${attrs}><strong>${escapeHtml(location.city)}</strong><span>${escapeHtml(location.country || 'País não informado')}${location.countryCode ? ` · ${escapeHtml(String(location.countryCode).toUpperCase())}` : ''}</span><small>${escapeHtml([location.admin1, location.timezone].filter(Boolean).join(' · '))}</small></button>`; }
async function weatherSearchLocations(target) { const modal = target.closest('#activeModal'); const input = modal?.querySelector('[name="city"]'); const query = String(input?.value || '').trim(); const results = modal?.querySelector('[data-weather-location-results]'); if (!query) return toast('Digite o nome de uma cidade.', true); if (results) results.innerHTML = '<span class="muted-copy">Buscando cidades…</span>'; target.disabled = true; try { const params = new URLSearchParams({ city: query }); const data = await request(`${techPlayModulePath('weather', `/geocode?${params.toString()}`)}`); if (results) results.innerHTML = (data.locations || []).map(weatherLocationOptionMarkup).join('') || '<span class="muted-copy">Nenhuma cidade encontrada.</span>'; } catch (error) { if (results) results.innerHTML = `<span class="muted-copy">${escapeHtml(error.message || 'Não foi possível buscar a cidade.')}</span>`; } finally { target.disabled = false; } }
async function weatherUseBrowserLocation(target) { const modal = target.closest('#activeModal'); if (!navigator.geolocation) return toast('Seu navegador não oferece localização.', true); target.disabled = true; try { const position = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 })); const params = new URLSearchParams({ latitude: String(position.coords.latitude), longitude: String(position.coords.longitude) }); const data = await request(`${techPlayModulePath('weather', `/reverse-geocode?${params.toString()}`)}`); weatherApplySelectedLocation(modal, data.location); } catch (error) { const message = error?.code === 1 ? 'Permita o acesso à localização para usar este recurso.' : (error.message || 'Não foi possível identificar sua cidade.'); toast(message, true); } finally { target.disabled = false; } }
document.getElementById('modalRoot').addEventListener('input', (event) => { const form = event.target.closest('[data-weather-form]'); if (form) syncWeatherEditorPreview(form); });
document.getElementById('modalRoot').addEventListener('change', (event) => { const form = event.target.closest('[data-weather-form]'); if (form) syncWeatherEditorPreview(form); });
document.getElementById('modalRoot').addEventListener('click', async (event) => { const target = event.target.closest('[data-action]'); if (!target) return; if (target.dataset.action === 'weather-search-location') return weatherSearchLocations(target); if (target.dataset.action === 'weather-use-location') return weatherUseBrowserLocation(target); if (target.dataset.action === 'weather-select-location') { const location = { city: target.dataset.locationCity, country: target.dataset.locationCountry, countryCode: target.dataset.locationCountryCode, admin1: target.dataset.locationAdmin1, latitude: target.dataset.locationLatitude, longitude: target.dataset.locationLongitude, timezone: target.dataset.locationTimezone, label: [target.dataset.locationCity, target.dataset.locationAdmin1, target.dataset.locationCountry].filter(Boolean).join(' · ') }; weatherApplySelectedLocation(target.closest('#activeModal'), location); } });
const baseTechPlayModuleShellMarkupWithWeather = techPlayModuleShellMarkup;
techPlayModuleShellMarkup = function techPlayModuleShellMarkupWithWeather(moduleKey) { return moduleKey === 'weather' ? weatherModuleShellMarkup(false) : baseTechPlayModuleShellMarkupWithWeather(moduleKey); };
const baseTechPlayModuleContextShellMarkupWithWeather = techPlayModuleContextShellMarkup;
techPlayModuleContextShellMarkup = function techPlayModuleContextShellMarkupWithWeather(moduleKey) { return moduleKey === 'weather' ? weatherModuleShellMarkup(true) : baseTechPlayModuleContextShellMarkupWithWeather(moduleKey); };
const baseHydrateTechPlayModuleWithWeather = hydrateTechPlayModule;
hydrateTechPlayModule = async function hydrateTechPlayModuleWithWeather(root) { if (root?.dataset.moduleKey === 'weather') return hydrateWeatherModule(root); return baseHydrateTechPlayModuleWithWeather(root); };
document.getElementById('content').addEventListener('click', async (event) => { const target = event.target.closest('[data-action]'); const action = target?.dataset.action; if (!target || !['weather-new', 'weather-edit', 'weather-delete', 'weather-preview'].includes(action)) return; event.preventDefault(); try { if (action === 'weather-new') return await openWeatherEditor(); if (action === 'weather-edit') return await openWeatherEditor(target.dataset.resourceId); if (action === 'weather-delete') { if (!confirm('Excluir esta previsão do tempo?')) return; await request(techPlayModulePath('weather', `/resources/${encodeURIComponent(target.dataset.resourceId)}`), { method: 'DELETE' }); toast('Previsão excluída.'); return await renderView(); } if (action === 'weather-preview') { const resource = (await requestCached(techPlayModulePath('weather'))).resources?.find((item) => item.id === target.dataset.resourceId); if (resource) infoModal(`Pré-visualização · ${resource.name}`, weatherPreviewMarkup(resource), 'weather-preview-modal'); } } catch (error) { toast(error.message, true); } });
document.getElementById('content').addEventListener('submit', async (event) => { const form = event.target.closest('[data-weather-search-form]'); if (!form) return; event.preventDefault(); const root = form.closest('[data-techplay-module-view]'); if (!root) return; root.dataset.weatherSearch = String(form.querySelector('[data-weather-search]')?.value || '').trim(); root.dataset.techplayHydration = ''; await hydrateWeatherModule(root); });
document.getElementById('modalRoot').addEventListener('click', async (event) => { const target = event.target.closest('[data-action="weather-geocode"]'); if (!target) return; const modal = target.closest('#activeModal'); const city = modal?.querySelector('[name="city"]')?.value.trim(); const country = modal?.querySelector('[name="country"]')?.value.trim(); const admin1 = modal?.querySelector('[name="admin1"]')?.value.trim(); if (!city) return toast('Informe a cidade para validar.', true); target.disabled = true; try { const params = new URLSearchParams({ city, country, admin1 }); const result = await request(`${techPlayModulePath('weather', `/geocode?${params.toString()}`)}`); const location = result.locations?.[0]; if (!location) throw new Error('Localização não encontrada.'); modal.querySelector('[name="country"]').value = location.country || country; modal.querySelector('[name="admin1"]').value = location.admin1 || admin1; modal.querySelector('[name="city"]').value = location.city || city; modal.querySelector('[name="countryCode"]').value = location.countryCode || ''; modal.querySelector('[name="latitude"]').value = location.latitude || ''; modal.querySelector('[name="longitude"]').value = location.longitude || ''; modal.querySelector('[name="timezone"]').value = location.timezone || ''; const status = modal.querySelector('[data-weather-location-status]'); if (status) status.textContent = location.label || 'Localização validada.'; await weatherRefreshEditorForecast(modal); } catch (error) { toast(error.message, true); } finally { target.disabled = false; } });
document.getElementById('modalRoot').addEventListener('click', (event) => { const option = event.target.closest('[data-weather-template-option]'); if (!option) return; const picker = option.closest('[data-weather-template-picker]'); picker?.querySelectorAll('[data-weather-template-option]').forEach((node) => { const active = node === option; node.classList.toggle('is-selected', active); node.setAttribute('aria-pressed', String(active)); }); const input = picker?.querySelector('[name="templateKey"]'); if (input) input.value = option.dataset.templateKey || 'classic'; });

const baseNavItemsWithInstallApp = navItems;
navItems = function navItemsWithInstallApp() { const items = baseNavItemsWithInstallApp(); return items.some(([id]) => id === 'install-app') ? items : [...items, ['install-app', 'Instalar o app']]; };
function installAppViewMarkup(platform = 'android') { const tabs = [['android', 'Android'], ['windows', 'Windows'], ['roku', 'Roku'], ['samsung', 'Samsung Tizen'], ['lg', 'LG webOS'], ['raspberry', 'Raspberry Pi']]; const selected = ['android', 'windows'].includes(platform) ? platform : 'android'; const unavailable = new Set(['roku', 'samsung', 'lg', 'raspberry']); const tabMarkup = tabs.map(([key, label]) => `<button type="button" class="install-app-tab ${selected === key ? 'is-active' : ''} ${unavailable.has(key) ? 'is-disabled' : ''}" data-install-platform="${key}" ${unavailable.has(key) ? 'disabled' : ''}>${icon(key === 'windows' ? 'windows' : key === 'android' ? 'android' : 'monitor')}<span>${label}</span>${unavailable.has(key) ? '<small>Em breve</small>' : ''}</button>`).join(''); const windows = selected === 'windows'; return `<div class="view-header install-app-header"><div><h2><span class="install-app-title-icon">${icon('monitor')}</span>Instalar o app</h2><p>O app Tec Play roda nas suas telas e exibe os conteúdos dos seus canais.</p></div></div><section class="install-app-tabs" role="tablist">${tabMarkup}</section><section class="panel install-app-card"><div class="panel-header"><div><h3>${windows ? 'Player Windows' : 'Android TV / Google TV'}</h3><small>${windows ? 'Aplicativo para Windows.' : 'Aplicativo para Android TV, Google TV e dispositivos compatíveis.'}</small></div><span class="badge badge-pending">${windows ? 'Versão disponível' : 'Recomendado'}</span></div><div class="install-app-body"><p>${windows ? 'O player abre em tela cheia, mantém a tela acesa e inicia junto com o Windows.' : 'Instale o aplicativo na sua tela e ative-o com o código exibido pelo player.'}</p><ol class="install-app-steps"><li><strong>${windows ? 'Baixe o instalador' : 'Abra a loja de aplicativos'}</strong><span>${windows ? 'Baixe a versão compatível com o computador.' : 'Pesquise por Tec Play quando o link estiver disponível.'}</span></li><li><strong>${windows ? 'Execute o instalador' : 'Instale e abra o app'}</strong><span>${windows ? 'O aplicativo será preparado para iniciar em tela cheia.' : 'O aplicativo ficará pronto para receber a configuração.'}</span></li><li><strong>Ative a tela</strong><span>O app mostrará um código de 6 caracteres para vincular a tela a um canal.</span></li></ol></div><div class="install-app-actions"><button class="btn btn-primary" type="button" disabled>${icon('download')}${windows ? 'Baixar para Windows' : 'Abrir na Google Play'}</button><button class="btn btn-secondary" type="button" disabled>${icon('link')}Copiar link</button></div></section>`; }
const baseRenderViewWithInstallApp = renderView;
async function loadInstallAppView(platform = 'android') {
  const selected = platform === 'windows' ? 'windows' : 'android';
  let html = installAppViewMarkup(selected);
  let builds = [];
  let loadError = null;
  if (selected === 'android') {
    try { builds = (await requestCached('/api/studio/android-builds')).builds || []; }
    catch (error) { loadError = error; }
  }
  const currentBuild = builds.find((job) => job.is_current && job.status === 'SUCCESS' && job.artifact_path);
  const inProgress = builds.find((job) => job.is_current && ['QUEUED', 'BUILDING'].includes(job.status));
  const latestFailure = builds.find((job) => job.is_current && job.status === 'FAILED');
  const apkPath = currentBuild ? `/api/studio/android-builds/${encodeURIComponent(currentBuild.id)}/download` : '';
  const status = selected === 'windows'
    ? '<span class="badge badge-pending">Indisponível</span>'
    : currentBuild ? '<span class="badge badge-active">APK atual pronto</span>'
      : inProgress ? '<span class="badge badge-pending">Build em andamento</span>'
        : '<span class="badge badge-pending">APK não disponível</span>';
  const notice = selected === 'windows'
    ? '<div class="install-app-notice"><strong>Player para Windows ainda não está disponível.</strong><span>Use o aplicativo Android em uma TV Box ou Android TV.</span></div>'
    : loadError
      ? `<div class="install-app-notice is-warning"><strong>Não foi possível consultar o APK desta empresa.</strong><span>${escapeHtml(loadError.detail || 'Verifique se a empresa tem acesso à configuração de aplicativo personalizado.')}</span></div>`
      : currentBuild
        ? `<div class="install-app-notice is-ready"><strong>Versão ${escapeHtml(currentBuild.version_name || 'atual')} pronta para instalar.</strong><span>Baixe o APK desta empresa e instale na TV Box. Depois, abra o app para ativar a tela.</span></div>`
        : inProgress
          ? `<div class="install-app-notice"><strong>O APK está sendo preparado.</strong><span>${escapeHtml(inProgress.progress_phase || 'Aguarde a conclusão da compilação e atualize esta página.')}</span><button class="btn btn-secondary" type="button" data-action="install-app-refresh">Atualizar status</button></div>`
          : `<div class="install-app-notice ${latestFailure ? 'is-warning' : ''}"><strong>${latestFailure ? 'A última compilação não foi concluída.' : 'Ainda não há um APK pronto para esta empresa.'}</strong><span>${latestFailure ? escapeHtml(latestFailure.error_summary || 'Revise o aplicativo personalizado e gere uma nova versão.') : 'Configure o Aplicativo Personalizado da empresa e gere uma versão Android para disponibilizar o download.'}</span></div>`;
  const card = selected === 'windows'
    ? `<section class="panel install-app-card"><div class="panel-header"><div><h3>Player Windows</h3><small>Aplicativo para computadores Windows.</small></div>${status}</div><div class="install-app-body">${notice}</div></section>`
    : `<section class="panel install-app-card"><div class="panel-header"><div><h3>Android TV / Google TV</h3><small>Instalador Android gerado para o aplicativo da empresa.</small></div>${status}</div><div class="install-app-body">${notice}<ol class="install-app-steps"><li><strong>Instale o APK</strong><span>Transfira o arquivo para a TV Box e autorize a instalação quando solicitado.</span></li><li><strong>Abra o Tec Player</strong><span>A TV exibirá um código para vincular o dispositivo à empresa.</span></li><li><strong>Ative a tela</strong><span>Conclua a ativação em Telas para começar a reproduzir a playlist.</span></li></ol></div>${currentBuild ? `<div class="install-app-actions"><a class="btn btn-primary" href="${apkPath}">${icon('download')}Baixar APK</a><button class="btn btn-secondary" type="button" data-action="install-app-copy-link" data-url="${escapeHtml(apkPath)}">${icon('link')}Copiar link do APK</button></div>` : ''}</section>`;
  return html.replace(/<section class="panel install-app-card">[\s\S]*?<\/section>/, card);
}
renderView = async function renderViewWithInstallApp() { if (state.view === 'install-app') { setHeader(); renderNav(); document.getElementById('content').innerHTML = await loadInstallAppView(window.__tecPlayInstallPlatform || 'android'); return; } return baseRenderViewWithInstallApp(); };
document.getElementById('content').addEventListener('click', async (event) => {
  const target = event.target.closest('[data-install-platform], [data-action="install-app-refresh"], [data-action="install-app-copy-link"]');
  if (!target) return;
  if (target.matches('[data-install-platform]')) {
    if (target.disabled) return;
    window.__tecPlayInstallPlatform = target.dataset.installPlatform;
    document.getElementById('content').innerHTML = await loadInstallAppView(window.__tecPlayInstallPlatform);
  } else if (target.dataset.action === 'install-app-refresh') {
    document.getElementById('content').innerHTML = await loadInstallAppView(window.__tecPlayInstallPlatform || 'android');
  } else {
    try { await navigator.clipboard.writeText(new URL(target.dataset.url, location.href).href); toast('Link do APK copiado.'); }
    catch { toast('Não foi possível copiar o link neste navegador.', true); }
  }
});
async function openScreenActivationWizard() {
  const [data, billing] = await Promise.all([
    request('/api/studio/licenses'),
    request('/api/studio/billing/status').catch((error) => {
      if (error.status !== 404) throw error;
      return { organization: { name: state.organizationName || state.user?.organizationName || '' }, screen: { priceConfigured: false, checkoutEnabled: false } };
    }),
  ]);
  const available = data.licenses.filter((license) => license.status === 'AVAILABLE');
  const companyName = billing.organization?.name || state.organizationName || state.user?.organizationName || 'empresa atual';
  const billingMessage = billing.screen?.priceConfigured
    ? 'O pagamento será feito para esta tela durante a ativação.'
    : 'A cobrança será feita por tela nesta empresa. O preço e o provedor de pagamento ainda não foram configurados.';
  const availableMessage = available.length
    ? `<div class="screen-billing-availability"><strong>${available.length} tela${available.length === 1 ? '' : 's'} já contratada${available.length === 1 ? '' : 's'} disponível${available.length === 1 ? '' : 'is'}</strong><span>Esta ativação usará uma das telas disponíveis para ${escapeHtml(companyName)}.</span></div>`
    : `<div class="screen-billing-availability is-pending"><strong>Esta empresa ainda não tem telas contratadas disponíveis</strong><span>${escapeHtml(billingMessage)}</span><button type="button" class="btn btn-secondary" disabled>Pagamento online em preparação</button></div>`;
  openModal('Adicionar tela', `<div class="activation-wizard"><div class="activation-wizard-step is-active" data-activation-step="1"><p class="muted-copy">Abra o Tec Play na TV. O aplicativo exibirá um código de 6 caracteres.</p><div class="field"><label>Código da tela</label><input name="activationCode" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required placeholder="734921"></div><button type="button" class="btn btn-primary" data-activation-next>Continuar</button></div><div class="activation-wizard-step" data-activation-step="2" hidden><p class="muted-copy">A nova tela será adicionada diretamente à empresa selecionada.</p><div class="field"><label>Empresa</label><input value="${escapeHtml(companyName)}" readonly></div><div class="field"><label>Nome da tela</label><input name="terminalName" required placeholder="Recepção - TV 01"></div>${availableMessage}<input type="hidden" name="licenseId" value="${escapeHtml(available[0]?.id || '')}"><div class="activation-wizard-path"><span>App</span><b>→</b><span>Código</span><b>→</b><span>Empresa</span><b>→</b><strong>Tela</strong></div></div></div>`, 'Ativar tela', async (form) => {
    if (!available.length) throw new Error('Não foi possível concluir: configure o preço por tela e o provedor de pagamento para iniciar a cobrança.');
    await request('/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: form.get('activationCode'), terminalName: form.get('terminalName'), licenseId: available[0].id }) });
    toast('Tela ativada com sucesso.');
  });
  const modal = document.querySelector('#activeModal');
  const submitButton = modal?.querySelector('button[type="submit"]');
  if (submitButton) submitButton.disabled = true;
  modal?.querySelector('[data-activation-next]')?.addEventListener('click', () => {
    const code = modal.querySelector('[name="activationCode"]');
    if (!code.reportValidity()) return;
    modal.querySelector('[data-activation-step="1"]').hidden = true;
    modal.querySelector('[data-activation-step="2"]').hidden = false;
    if (submitButton) {
      submitButton.disabled = !available.length;
      submitButton.textContent = available.length ? 'Ativar tela' : 'Pagamento indisponível';
    }
    modal.querySelector('[data-activation-step="2"] input[name="terminalName"]')?.focus();
  });
}
const baseLoadTerminalsWithScreenActivation = loadTerminals;
loadTerminals = async function loadTerminalsWithScreenActivation() { return baseLoadTerminalsWithScreenActivation(); };
document.getElementById('content').addEventListener('click', (event) => { if (event.target.closest('[data-action="activate-screen"]')) openScreenActivationWizard().catch((error) => toast(error.message, true)); });
const baseLoadOrganizationsWithCompanyCards = loadOrganizations;
loadOrganizations = async function loadOrganizationsWithCompanyCards() {
  const data = state.user?.role === 'SUPER_ADMIN' ? await requestCached('/api/admin/customers') : await requestCached('/api/org/children');
  const current = state.user?.role === 'SUPER_ADMIN' ? null : { ...(data.summary || {}), id: state.user?.organizationRootId || state.user?.organizationId || '', name: state.user?.organizationRootName || (state.user?.organizationType === 'CUSTOMER' ? state.user?.organizationName : 'Emédia') || 'Emédia', status: 'ACTIVE', current: true };
  const listed = data.organizations || data.customers || [];
  const normalized = state.user?.role === 'SUPER_ADMIN'
    ? listed.map((organization) => ({ ...organization, id: String(organization.id || '').startsWith('customer-') ? organization.id : `customer-${organization.id}` }))
    : listed;
  const organizations = [ ...(current ? [current] : []), ...normalized ];
  if (state.user?.role !== 'SUPER_ADMIN' && current?.id) organizationChildrenCache.set(current.id, listed);
  const cardOrganizations = state.user?.role === 'SUPER_ADMIN' ? await Promise.all(organizations.map(async (organization) => { const children = (await request(`/api/admin/organizations/${encodeURIComponent(organization.id)}/children`)).organizations || []; organizationChildrenCache.set(organization.id, children); return { ...organization, companyCount: children.length + 1 }; })) : organizations;
  const isSuperAdmin = state.user?.role === 'SUPER_ADMIN';
  const canCreateCompany = isSuperAdmin || (state.user?.role === 'TENANT_ADMIN' && state.user?.organizationRole === 'ADMIN');
  const pickerTitle = isSuperAdmin ? 'Escolha uma organização' : 'Escolha uma empresa';
  const pickerAction = isSuperAdmin ? 'Selecionar organização' : 'Selecionar empresa';
  const createAction = isSuperAdmin ? 'new-customer' : 'new-organization';
  const createLabel = isSuperAdmin ? 'Nova organização' : 'Nova empresa';
  const createCard = canCreateCompany ? `<button type="button" class="linked-company-create-card" data-action="${createAction}"><span class="linked-company-create-icon">${icon('plus')}</span><strong>${createLabel}</strong><small>Cadastre uma empresa para organizar usuários e telas.</small></button>` : '';
  const cards = cardOrganizations.map((organization) => {
    const rawName = organization.name || 'Empresa';
    const name = escapeHtml(rawName);
    const initial = escapeHtml(rawName.trim().charAt(0).toUpperCase());
    const status = String(organization.status || 'ACTIVE').toUpperCase();
    const totalTerminals = Number(organization.total_terminals ?? organization.terminal_count ?? 0);
    const activeTerminals = Math.min(totalTerminals, Number(organization.online_terminals ?? organization.active_terminals ?? 0));
    const inactiveTerminals = Math.max(0, totalTerminals - activeTerminals);
    const statusLabel = status === 'ACTIVE' ? 'Ativa' : status === 'SUSPENDED' ? 'Suspensa' : 'Cancelada';
    return `<article class="linked-company-card" data-company-card data-status="${escapeHtml(status)}" data-name="${escapeHtml(rawName.toLowerCase())}"><div class="linked-company-cover"><span class="linked-company-badge">${organization.current ? 'Empresa principal' : 'Empresa vinculada'}</span>${isSuperAdmin ? `<span class="linked-company-badge">${organization.companyCount || 1} ${organization.companyCount === 1 ? 'empresa' : 'empresas'}</span>` : ''}</div><div class="linked-company-body"><span class="linked-company-avatar">${initial}</span><h3>${name}</h3><p class="linked-company-country">Brasil</p><div class="linked-company-meta"><span class="linked-company-status ${status === 'ACTIVE' ? 'is-active' : 'is-inactive'}">${statusLabel}</span></div><div class="linked-company-terminal-summary" aria-label="${activeTerminals} terminais ativos e ${inactiveTerminals} telas inativas"><span class="linked-company-terminal-count is-active" title="Terminais ativos"><i aria-hidden="true"></i><span>${activeTerminals}</span></span><span class="linked-company-terminal-count is-inactive" title="Telas inativas"><i aria-hidden="true"></i><span>${inactiveTerminals}</span></span></div><div class="linked-company-actions"><button type="button" class="btn btn-secondary" data-action="organization-detail" data-id="${escapeHtml(organization.id || '')}" data-name="${name}">${pickerAction}</button></div></div></article>`;
  }).join('');
  return `<div class="linked-companies-page"><div class="view-header"><div><h2>${pickerTitle}</h2><p>Selecione a empresa que você quer administrar nesta sessão.</p></div></div><div class="linked-companies-toolbar"><input type="search" placeholder="Buscar empresa" aria-label="Buscar empresa" data-organization-search><select aria-label="Filtrar empresas por status" data-organization-status-filter><option value="ALL">Todas as empresas</option><option value="ACTIVE">Ativas</option><option value="SUSPENDED">Suspensas</option><option value="CANCELLED">Canceladas</option></select><button type="button" class="btn btn-ghost" data-action="refresh-organizations" title="Atualizar empresas">↻</button></div><div class="linked-companies-grid">${createCard}${cards}</div></div>`;
};

const baseLoadOrganizationsWithCompanyActions = loadOrganizations;
loadOrganizations = async function loadOrganizationsWithCompanyActions() {
  return baseLoadOrganizationsWithCompanyActions();
};
function filterOrganizationCards() { const query = document.querySelector('[data-organization-search]')?.value.trim().toLowerCase() || ''; const status = document.querySelector('[data-organization-status-filter]')?.value || 'ALL'; document.querySelectorAll('[data-company-card]').forEach((card) => { card.hidden = (query && !card.dataset.name.includes(query)) || (status !== 'ALL' && card.dataset.status !== status); }); }
document.getElementById('content')?.addEventListener('input', (event) => { if (event.target.closest('[data-organization-search]')) filterOrganizationCards(); });
document.getElementById('content')?.addEventListener('change', (event) => { if (event.target.closest('[data-organization-status-filter]')) filterOrganizationCards(); });
document.getElementById('content')?.addEventListener('click', (event) => { if (event.target.closest('[data-action="refresh-organizations"]')) { void renderView(); } });
document.addEventListener('click', (event) => { const toggle = event.target.closest('[data-action="toggle-sidebar"]'); if (!toggle) return; const shell = document.getElementById('appShell'); if (!shell) return; const collapsed = shell.classList.toggle('sidebar-collapsed'); if (collapsed) { const search = document.querySelector('[data-sidebar-search]'); if (search) search.value = ''; } setSidebarFlyoutOpenKey(); localStorage.setItem('tecplay-sidebar-collapsed', collapsed ? '1' : '0'); toggle.setAttribute('aria-label', collapsed ? 'Expandir menu' : 'Recolher menu'); toggle.title = collapsed ? 'Expandir menu' : 'Recolher menu'; renderNav(); });
if (localStorage.getItem('tecplay-sidebar-collapsed') === '1') document.getElementById('appShell')?.classList.add('sidebar-collapsed');
if (window.matchMedia?.('(max-width: 700px)').matches) document.getElementById('appShell')?.classList.add('sidebar-collapsed');
function isTenantAccountRootScope() {
  const user = state.user;
  const rootId = String(user?.organizationRootId || user?.organizationId || '');
  return user?.role === 'TENANT_ADMIN'
    && user?.organizationRole === 'ADMIN'
    && Boolean(rootId)
    && String(user.organizationId || '') === rootId
    && !state.organizationId;
}
function shouldUseCompanyPickerShell() {
  return (state.view === 'organizations' && !state.organizationId)
    || (state.organizationTab === 'children' && Boolean(state.organizationId))
    || (state.view === 'store' && isTenantAccountRootScope());
}
const baseShowAppWithCompanyPicker = showApp;
showApp = async function showAppWithCompanyPicker() {
  if (state.user && state.user.role === 'TENANT_ADMIN' && state.user.organizationRole === 'ADMIN' && state.user.organizationRootId && state.organizationId === state.user.organizationRootId) {
    try {
      const linked = await requestCached('/api/org/children');
      if ((linked.organizations || []).length > 0) { state.organizationId = null; state.organizationName = ''; state.view = 'organizations'; }
    } catch (_) { /* a failed optional lookup must not block login */ }
  }
  document.getElementById('appShell')?.classList.toggle('company-picker-mode', shouldUseCompanyPickerShell());
  const result = await baseShowAppWithCompanyPicker();
  refreshUserProfileHeader();
  return result;
};
const refreshProfileHeaderBase = refreshUserProfileHeader;
refreshUserProfileHeader = function refreshProfileMenuData() {
  refreshProfileHeaderBase();
  const storeLink = document.querySelector('[data-profile-view="store"]');
  const storeSection = storeLink?.closest('[data-profile-menu-section="company"]');
  const storeAllowed = canAccessTecPlayStore();
  if (storeLink) storeLink.hidden = !storeAllowed;
  if (storeSection) storeSection.classList.toggle('hidden', !storeAllowed);
};
document.getElementById('userProfileTrigger')?.addEventListener('click', (event) => { event.stopPropagation(); const menu = document.getElementById('userProfileMenu'); const open = menu?.classList.toggle('is-open'); if (open) applyTheme(document.documentElement.dataset.theme); event.currentTarget.setAttribute('aria-expanded', String(Boolean(open))); });
document.getElementById('userProfileMenu')?.addEventListener('click', (event) => { const button = event.target.closest('[data-profile-view]'); if (!button) return; event.preventDefault(); document.getElementById('userProfileMenu')?.classList.remove('is-open'); document.getElementById('userProfileTrigger')?.setAttribute('aria-expanded', 'false'); void navigateAppView(button); });
document.addEventListener('click', (event) => { if (!event.target.closest('.user-profile-wrap')) { document.getElementById('userProfileMenu')?.classList.remove('is-open'); document.getElementById('userProfileTrigger')?.setAttribute('aria-expanded', 'false'); } const action = event.target.closest('[data-action]')?.dataset.action; if (action === 'profile-logout') document.getElementById('logoutBtn')?.click(); if (action === 'edit-profile') toast('A edição do perfil será disponibilizada nesta área.'); });
document.addEventListener('click', async (event) => { const target = event.target.closest('[data-action="go-overview"]'); if (!target) return; event.preventDefault(); state.organizationId = null; state.organizationName = ''; state.view = 'overview'; document.getElementById('appShell')?.classList.remove('company-picker-mode'); await renderView(); });
const baseRenderViewWithPickerShell = renderView;
renderView = async function renderViewWithPickerShell() {
  if (state.user?.role === 'SUPER_ADMIN' && state.view !== 'organizations' && !state.organizationId) { try { const saved = JSON.parse(localStorage.getItem(`tecplay-scoped-organization-${state.user.id}`) || 'null'); if (saved?.id) { state.organizationId = saved.id; state.organizationName = saved.name || ''; state.playlistOrganizationId = saved.id; } } catch (_) {} }
  document.getElementById('appShell')?.classList.toggle('company-picker-mode', shouldUseCompanyPickerShell());
  const renderGeneration = activeRenderGeneration;
  const result = await baseRenderViewWithPickerShell();
  if (renderGeneration === renderViewGeneration && typeof refreshUserProfileHeader === 'function') refreshUserProfileHeader();
  return result;
};
function profileStorageKey() { return `tecplay-profile-${state.user?.id || state.user?.email || 'current'}`; }
function readUserProfile() { const serverProfile = state.user ? { name: state.user.name || '', avatar: state.user.avatar || '' } : {}; try { const local = JSON.parse(localStorage.getItem(profileStorageKey()) || sessionStorage.getItem(profileStorageKey()) || '{}'); return { ...local, ...serverProfile, avatar: serverProfile.avatar || local.avatar || '' }; } catch (_) { return serverProfile; } }
function refreshUserProfileHeader() { const profile = readUserProfile(); const name = String(profile.name || state.user?.name || '').trim(); const avatar = document.querySelector('[data-user-avatar]'); const nameNode = document.getElementById('userName'); const companyNode = document.querySelector('[data-division-current]'); if (nameNode) nameNode.textContent = name; if (companyNode) companyNode.textContent = state.organizationName || state.user?.organizationName || 'Emédia'; if (avatar) { avatar.textContent = name ? name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase() : 'DL'; avatar.style.backgroundImage = profile.avatar ? `url("${profile.avatar}")` : ''; avatar.style.backgroundSize = 'cover'; avatar.style.backgroundPosition = 'top center'; avatar.style.color = profile.avatar ? 'transparent' : ''; } if (state.user && profile.avatar && !state.user.avatar && !state.user._profileMigrated) { state.user._profileMigrated = true; void request('/api/auth/profile', { method: 'PATCH', body: JSON.stringify({ name: name || state.user.name || 'Usuário', avatar: profile.avatar }) }).then((result) => { if (result.user) state.user = result.user; }).catch(() => {}); } }
function openProfileEditor() { const profile = readUserProfile(); const preview = profile.avatar ? `<img data-profile-preview src="${escapeHtml(profile.avatar)}" alt="Prévia da foto do perfil">` : '<span data-profile-preview-placeholder>DL</span>'; openModal('Configurações do usuário', `<div class="profile-editor"><div class="profile-avatar-preview">${preview}</div><div class="field"><label>Nome</label><input name="profileName" value="${escapeHtml(profile.name || state.user?.name || '')}" required maxlength="120"></div><div class="field"><label>Foto</label><input name="avatar" type="file" accept="image/png,image/jpeg,image/webp"><small class="muted-copy">Escolha uma foto quadrada para aparecer no cabeçalho.</small></div></div>`, 'Salvar configurações', async (form) => { const file = form.get('avatar'); let avatar = profile.avatar || ''; if (file instanceof File && file.size) avatar = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(file); }); const name = String(form.get('profileName') || '').trim(); const savedUser = await request('/api/auth/profile', { method: 'PATCH', body: JSON.stringify({ name, avatar }) }); state.user = savedUser.user || { ...state.user, name, avatar }; try { localStorage.setItem(profileStorageKey(), JSON.stringify({ name, avatar })); } catch (_) {} refreshUserProfileHeader(); toast('Configurações do usuário salvas.'); }); }
document.addEventListener('click', (event) => { const target = event.target.closest('[data-action="edit-profile"]'); if (!target) return; event.preventDefault(); event.stopImmediatePropagation(); document.getElementById('userProfileMenu')?.classList.remove('is-open'); document.getElementById('userProfileTrigger')?.setAttribute('aria-expanded', 'false'); openProfileEditor(); }, true);
document.getElementById('modalRoot')?.addEventListener('change', (event) => { const input = event.target.closest('input[name="avatar"]'); const preview = document.querySelector('[data-profile-preview]'); if (!input || !preview || !input.files?.[0]) return; const reader = new FileReader(); reader.onload = () => { preview.src = String(reader.result); preview.hidden = false; document.querySelector('[data-profile-preview-placeholder]')?.remove(); }; reader.readAsDataURL(input.files[0]); });
refreshUserProfileHeader();
document.addEventListener('click', async (event) => { const button = event.target.closest('[data-action="open-company-picker"]'); if (!button) return; event.preventDefault(); event.stopImmediatePropagation(); state.programmingExpanded = false; state.contentsExpanded = false; if (state.user?.role === 'TENANT_ADMIN' && state.user.organizationRootId && state.user.organizationId !== state.user.organizationRootId) { try { const switched = await request('/api/org/switch', { method: 'POST', body: JSON.stringify({ organizationId: state.user.organizationRootId }) }); state.user = switched.user; } catch (error) { toast(error.message, true); return; } } state.organizationId = null; state.organizationName = ''; state.organizationTab = 'summary'; state.view = 'organizations'; document.getElementById('appShell')?.classList.add('company-picker-mode'); document.getElementById('content')?.replaceChildren(); try { localStorage.removeItem(`tecplay-scoped-organization-${state.user?.id || ''}`); } catch (_) {} void renderViewQueued(); }, true);

// Keep the selected company as the active scope while navigating the application.
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action="go-overview"]');
  if (!button || !state.organizationId) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  state.view = 'overview';
  void renderView();
}, true);
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action="open-company-picker"]');
  if (!button) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  state.programmingExpanded = false; state.contentsExpanded = false;
  state.organizationId = null; state.organizationName = ''; state.organizationTab = 'summary'; state.view = 'organizations';
  try { localStorage.removeItem(`tecplay-scoped-organization-${state.user?.id || ''}`); } catch (_) {}
  void renderViewQueued();
}, true);

async function loadOrganizationChildrenPicker() {
  const cachedOrganizations = organizationChildrenCache.get(state.organizationId);
  const data = cachedOrganizations ? { organizations: cachedOrganizations } : await request(`/api/admin/organizations/${encodeURIComponent(state.organizationId)}/children`);
  const childOrganizations = data.organizations || [];
  if (!cachedOrganizations) organizationChildrenCache.set(state.organizationId, childOrganizations);
  const organizations = [{ id: state.organizationId, name: state.organizationName || 'Organização', isParent: true }, ...childOrganizations];
  return `<div class="linked-companies-page"><div class="view-header"><div><h2>Escolha uma empresa</h2><p>Selecione a empresa que você deseja administrar nesta organização.</p></div><div class="view-actions"><button type="button" class="btn btn-ghost" data-action="organization-picker-back">← Voltar</button></div></div><div class="linked-companies-grid">${organizations.map((organization) => { const name = escapeHtml(organization.name || 'Empresa'); const initial = escapeHtml((organization.name || 'E').trim().charAt(0).toUpperCase()); const action = organization.isParent ? 'organization-parent-select' : 'organization-child-select'; const label = organization.isParent ? 'Organização' : 'Subempresa'; return `<article class="linked-company-card"><div class="linked-company-cover"><span class="linked-company-badge">${label}</span></div><div class="linked-company-body"><span class="linked-company-avatar">${initial}</span><h3>${name}</h3><p>BR&nbsp;&nbsp;Brasil</p><div class="linked-company-meta"><span>● Ativa</span><span>${organization.total_licenses || 0} licenças</span></div><button type="button" class="btn btn-secondary" data-action="${action}" data-id="${escapeHtml(organization.id)}" data-name="${name}">Selecionar empresa</button></div></article>`; }).join('')}</div></div>`;
}
document.addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action="organization-detail"]');
  if (!target || state.user?.role !== 'SUPER_ADMIN') return;
  event.preventDefault(); event.stopImmediatePropagation();
  const parentId = target.dataset.id; const parentName = target.dataset.name || '';
  try {
    const children = organizationChildrenCache.has(parentId) ? organizationChildrenCache.get(parentId) : (await request(`/api/admin/organizations/${encodeURIComponent(parentId)}/children`)).organizations || [];
    if (!children.length) { state.organizationId = parentId; state.organizationName = parentName; state.organizationTab = 'summary'; state.view = 'overview'; state.playlistOrganizationId = parentId; try { localStorage.setItem(`tecplay-scoped-organization-${state.user.id}`, JSON.stringify({ id: parentId, name: parentName })); } catch (_) {} return void renderView(); }
    state.organizationId = parentId; state.organizationName = parentName; state.organizationTab = 'children'; state.view = 'organizations'; void renderView();
  } catch (error) { toast(error.message, true); }
}, true);

function bindDirectSamCompanyTrigger() {
  const button = document.getElementById('companySwitcherTrigger');
  if (!button || button.dataset.samDirectBound) return;
  button.dataset.samDirectBound = 'true';
  button.addEventListener('click', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const root = document.querySelector('[data-company-switcher]');
    const menu = document.getElementById('companySwitcherMenu');
    const open = !root?.classList.contains('is-open');
    root?.classList.toggle('is-open', open);
    if (menu) menu.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) await loadSamCompanySwitcherOptions();
  });
}
bindDirectSamCompanyTrigger();
new MutationObserver(bindDirectSamCompanyTrigger).observe(document.body, { childList: true, subtree: true });

// Add an individual logo field to the user modal without changing other profile forms.
function enhanceOrganizationUserModal() {
  const form = document.querySelector('form.modal');
  if (!form || !/Novo usuário|Editar usuário/.test(document.querySelector('.modal h2,.modal h3')?.textContent || '') || form.querySelector('[name="avatar"]')) return;
  const field = document.createElement('div');
  field.className = 'field';
  field.innerHTML = '<label>Logo do usuário</label><input type="file" accept="image/png,image/jpeg,image/webp"><input type="hidden" name="avatar"><small class="muted-copy">Logo individual exibida no perfil deste usuário.</small>';
  const file = field.querySelector('input[type="file"]');
  const hidden = field.querySelector('[name="avatar"]');
  file.addEventListener('change', () => { const selected = file.files?.[0]; if (!selected) return; const reader = new FileReader(); reader.onload = () => { hidden.value = String(reader.result || ''); }; reader.readAsDataURL(selected); });
  form.querySelector('[name="password"]')?.closest('.field')?.before(field);
}
new MutationObserver(enhanceOrganizationUserModal).observe(document.body, { childList: true, subtree: true });
document.addEventListener('click', (event) => {
  const back = event.target.closest('[data-action="organization-picker-back"]');
  if (back) {
    event.preventDefault(); event.stopImmediatePropagation(); state.organizationId = null; state.organizationName = ''; state.organizationTab = 'summary'; state.view = 'organizations'; try { localStorage.removeItem(`tecplay-scoped-organization-${state.user?.id || ''}`); } catch (_) {} void renderViewQueued(); return;
  }
  const target = event.target.closest('[data-action="organization-child-select"], [data-action="organization-parent-select"]');
  if (!target) return;
  event.preventDefault(); event.stopImmediatePropagation();
  state.organizationId = target.dataset.id; state.organizationName = target.dataset.name || ''; state.organizationTab = 'summary'; state.view = 'overview'; state.playlistOrganizationId = state.organizationId;
  try { localStorage.setItem(`tecplay-scoped-organization-${state.user.id}`, JSON.stringify({ id: state.organizationId, name: state.organizationName })); } catch (_) {}
  void renderView();
}, true);



async function loadOrganizationSettingsScreen() { const orgId = state.organizationId || state.user?.organizationId; if (!orgId) return '<div class="empty">Nenhuma empresa selecionada.</div>'; const orgName = state.organizationName || state.user?.organizationName || 'Empresa selecionada'; const data = await request(`/api/organizations/${encodeURIComponent(orgId)}/users`); const users = data.users || []; const roleLabel = role => role === 'ADMIN' ? 'Administrador' : role === 'EDITOR' ? 'Editor' : 'Visualizador'; const rows = users.map(user => `<tr><td><strong>${escapeHtml(user.name)}</strong></td><td>${escapeHtml(user.email)}</td><td>${roleLabel(user.role)}</td><td>${badge(user.status)}</td><td><button type="button" class="btn btn-ghost organization-user-edit-button" data-action="target-edit-user" data-id="${escapeHtml(user.id)}" data-name="${escapeHtml(user.name)}" data-email="${escapeHtml(user.email)}" data-role="${escapeHtml(user.role)}" data-status="${escapeHtml(user.status)}">${icon('edit')}Editar</button></td></tr>`).join(''); return `<div class="view-header"><div><h2>Configurações</h2><p>Usuários e níveis de acesso de <strong>${escapeHtml(orgName)}</strong>.</p></div><button class="btn btn-primary" data-action="target-new-user">${icon('plus')}Novo usuário</button></div><section class="panel organization-settings-panel"><div class="panel-header"><div><h3>Usuários da empresa</h3><small>Esses acessos pertencem somente à empresa selecionada.</small></div><span>${users.length} usuários</span></div>${rows ? `<div class="table-wrap"><table class="organization-users-table"><thead><tr><th>Nome</th><th>E-mail</th><th>Nível de acesso</th><th>Status</th><th>Ações</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty">Nenhum usuário cadastrado para esta empresa.</div>'}</section>`; }

const renderViewBeforeOrganizationSettings = renderView;
renderView = async function renderViewWithOrganizationSettings() {
  if (state.view === 'organization-settings' && !(state.organizationId || state.user?.organizationId)) {
    state.view = 'organizations';
    return renderViewBeforeOrganizationSettings();
  }
  if (state.view === 'organization-settings') {
    const renderGeneration = activeRenderGeneration;
    setHeader(); renderNav(); setLoading();
    try {
      const html = await loadOrganizationSettingsScreen();
      if (renderGeneration !== renderViewGeneration) return;
      document.getElementById('content').innerHTML = html;
    } catch (error) {
      if (renderGeneration !== renderViewGeneration) return;
      if (error.status === 401) return showLogin();
      renderViewLoadError(error);
    }
    return;
  }
  return renderViewBeforeOrganizationSettings();
};
function organizationUsersPath(orgId) { return state.user?.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(orgId)}/users` : '/api/org/users'; }
function openScopedOrganizationUserEdit(user) { const orgId = state.organizationId || state.user?.organizationId; openModal('Editar usuário', `<div class="field"><label>Nome</label><input name="name" required maxlength="120" value="${escapeHtml(user.name || '')}"></div><div class="field"><label>E-mail</label><input name="email" type="email" required value="${escapeHtml(user.email || '')}"></div><div class="field"><label>Nova senha</label><input name="password" type="password" minlength="8" placeholder="Deixe em branco para manter a atual"></div><div class="field"><label>Nível de acesso</label><select name="role"><option value="ADMIN" ${user.role === 'ADMIN' ? 'selected' : ''}>Administrador</option><option value="EDITOR" ${user.role === 'EDITOR' ? 'selected' : ''}>Editor</option><option value="VIEWER" ${user.role === 'VIEWER' ? 'selected' : ''}>Visualizador</option></select></div><div class="field"><label>Status</label><select name="status"><option value="ACTIVE" ${user.status === 'ACTIVE' ? 'selected' : ''}>Ativo</option><option value="SUSPENDED" ${user.status === 'SUSPENDED' ? 'selected' : ''}>Suspenso</option></select></div>`, 'Salvar alterações', async (form) => { const path = state.user?.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(orgId)}/users/${encodeURIComponent(user.id)}` : `/api/org/users/${encodeURIComponent(user.id)}`; await request(path, { method: 'PATCH', body: JSON.stringify(Object.fromEntries(form.entries())) }); toast('Usuário atualizado.'); }); }
document.getElementById('content')?.addEventListener('click', (event) => { const target = event.target.closest('[data-action]'); if (!target || !state.organizationId) return; if (target.dataset.action === 'target-new-user') { event.preventDefault(); event.stopImmediatePropagation(); openModal('Novo usuário', '<div class="field"><label>Nome</label><input name="name" required></div><div class="field"><label>E-mail</label><input name="email" type="email" required></div><div class="field"><label>Senha</label><input name="password" type="password" minlength="8" required></div><div class="field"><label>Nível de acesso</label><select name="role"><option value="ADMIN">Administrador</option><option value="EDITOR">Editor</option><option value="VIEWER" selected>Visualizador</option></select></div>', 'Criar', async (form) => { await request(organizationUsersPath(state.organizationId), { method: 'POST', body: JSON.stringify(Object.fromEntries(form.entries())) }); toast('Usuário criado.'); }); } else if (target.dataset.action === 'target-edit-user') { event.preventDefault(); event.stopImmediatePropagation(); openScopedOrganizationUserEdit({ id: target.dataset.id, name: target.dataset.name, email: target.dataset.email, role: target.dataset.role, status: target.dataset.status }); } }, true);
loadOrganizationSettingsScreen = async function loadOrganizationSettingsScreenScoped() { const orgId = state.organizationId || state.user?.organizationId; if (!orgId) return '<div class="empty">Nenhuma empresa selecionada.</div>'; const orgName = state.organizationName || state.user?.organizationName || 'Empresa selecionada'; const data = await request(organizationUsersPath(orgId)); const users = data.users || []; const roleLabel = role => role === 'ADMIN' ? 'Administrador' : role === 'EDITOR' ? 'Editor' : 'Visualizador'; const rows = users.map(user => `<tr><td><strong>${escapeHtml(user.name)}</strong></td><td>${escapeHtml(user.email)}</td><td>${roleLabel(user.role)}</td><td>${badge(user.status)}</td><td><button type="button" class="btn btn-ghost organization-user-edit-button" data-action="target-edit-user" data-id="${escapeHtml(user.id)}" data-name="${escapeHtml(user.name)}" data-email="${escapeHtml(user.email)}" data-role="${escapeHtml(user.role)}" data-status="${escapeHtml(user.status)}">${icon('edit')}Editar</button></td></tr>`).join(''); return `<div class="view-header"><div><h2>Configurações</h2><p>Usuários e níveis de acesso de <strong>${escapeHtml(orgName)}</strong>.</p></div><button class="btn btn-primary" data-action="target-new-user">${icon('plus')}Novo usuário</button></div><section class="panel organization-settings-panel"><div class="panel-header"><div><h3>Usuários da empresa</h3><small>Esses acessos pertencem somente à empresa selecionada.</small></div><span>${users.length} usuários</span></div>${rows ? `<div class="table-wrap"><table class="organization-users-table"><thead><tr><th>Nome</th><th>E-mail</th><th>Nível de acesso</th><th>Status</th><th>Ações</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty">Nenhum usuário cadastrado para esta empresa.</div>'}</section>`; };
function restoreSamCompanySwitcher() { const button = document.getElementById('companySwitcherTrigger'); if (button && button.dataset.action === 'open-company-picker') button.dataset.action = 'open-company-picker-dropdown'; }
async function loadSamCompanySwitcherOptions() {
  const list = document.querySelector('[data-company-switcher-list]');
  if (!list || !state.user) return;
  const search = document.querySelector('[data-company-switcher-search]');
  if (search) search.value = '';
  list.innerHTML = '<p class="topbar-company-message">Carregando empresas…</p>';
  try {
    let organizations = [];
    let action = '';
    if (state.user.role === 'SUPER_ADMIN') {
      const data = await requestCached('/api/admin/customers');
      organizations = (data.organizations || data.customers || []).filter(x => !x.status || x.status === 'ACTIVE').map(x => ({ ...x, id: String(x.id).startsWith('customer-') ? String(x.id) : `customer-${x.id}` }));
      action = 'company-switch-superadmin';
    } else if (state.user.role === 'TENANT_ADMIN') {
      const data = await requestCached('/api/org/children');
      const root = { id: state.user.organizationRootId || state.user.organizationId, name: state.user.organizationRootName || state.user.organizationName, isParent: true };
      organizations = root.id ? [root, ...(data.organizations || [])] : (data.organizations || []);
      action = state.user.organizationRole === 'ADMIN' ? 'company-switch-tenant' : '';
    } else {
      organizations = [{ id: state.user.organizationId, name: state.user.organizationName, current: true }];
    }
    const activeId = String(state.organizationId || state.user.organizationId || '');
    const unique = organizations
      .filter((organization, index, all) => organization.id && all.findIndex(item => String(item.id) === String(organization.id)) === index)
      .map(organization => ({ ...organization, current: String(organization.id) === activeId }));
    const current = unique.find(organization => organization.current);
    const others = unique.filter(organization => !organization.current).sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR'));
    list.innerHTML = [...(current ? [current] : []), ...others].map(organization => `<button type="button" class="topbar-company-option ${organization.current ? 'is-current' : ''}" data-action="${action}" data-id="${escapeHtml(organization.id)}" data-name="${escapeHtml(organization.name)}"><span class="topbar-company-option-avatar">${escapeHtml(String(organization.name).charAt(0).toUpperCase())}</span><span class="topbar-company-option-copy"><strong>${escapeHtml(organization.name)}</strong><small>${organization.isParent ? 'Empresa principal' : 'Empresa vinculada'}</small></span>${organization.current ? '<span class="topbar-company-option-current">Atual</span>' : ''}</button>`).join('');
    filterCompanySwitcherOptions();
  } catch (_) {
    list.innerHTML = '<p class="topbar-company-message">Não foi possível carregar as empresas agora.</p>';
  }
}
function normalizeCompanySearch(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
}
function filterCompanySwitcherOptions() {
  const list = document.querySelector('[data-company-switcher-list]');
  if (!list) return;
  const query = normalizeCompanySearch(document.querySelector('[data-company-switcher-search]')?.value);
  const options = [...list.querySelectorAll('.topbar-company-option')];
  let visible = 0;
  options.forEach(option => {
    const matches = normalizeCompanySearch(option.dataset.name).includes(query);
    option.hidden = !matches;
    if (matches) visible += 1;
  });
  let empty = list.querySelector('[data-company-search-empty]');
  if (!visible) {
    if (!empty) {
      empty = document.createElement('p');
      empty.className = 'topbar-company-message';
      empty.dataset.companySearchEmpty = '';
      empty.textContent = options.length ? 'Nenhuma empresa encontrada.' : 'Nenhuma empresa disponível.';
      list.append(empty);
    }
  } else empty?.remove();
}
document.querySelector('[data-company-switcher-search]')?.addEventListener('input', filterCompanySwitcherOptions);
document.addEventListener('click', async (event) => { const target = event.target.closest('[data-action]'); if (!target) return; const action = target.dataset.action; if (action === 'open-company-picker-dropdown') { event.preventDefault(); event.stopImmediatePropagation(); const root = document.querySelector('[data-company-switcher]'); const menu = document.getElementById('companySwitcherMenu'); const open = root?.classList.toggle('is-open'); if (menu) menu.hidden = !open; document.getElementById('companySwitcherTrigger')?.setAttribute('aria-expanded', String(Boolean(open))); if (open) { document.querySelector('[data-company-switcher-search]')?.focus({ preventScroll: true }); await loadSamCompanySwitcherOptions(); } } }, true);


// Ensure session data is available before the compact selector loads its options.
const loadSamCompanySwitcherOptionsOriginal = loadSamCompanySwitcherOptions;
loadSamCompanySwitcherOptions = async function () {
  if (!state.user) { try { state.user = (await request('/api/auth/me')).user || null; } catch (_) {} }
  return loadSamCompanySwitcherOptionsOriginal();
};

// Keep the compact header selector functional after later navigation listeners.
document.addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action]');
  const action = target?.dataset.action;
  if (!target || !['company-switch-superadmin', 'company-switch-tenant', 'all-companies'].includes(action)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const close = () => {
    document.querySelector('[data-company-switcher]')?.classList.remove('is-open');
    const menu = document.getElementById('companySwitcherMenu');
    if (menu) menu.hidden = true;
    document.getElementById('companySwitcherTrigger')?.setAttribute('aria-expanded', 'false');
  };
  try {
    close();
    if (action === 'all-companies') {
      state.organizationId = null;
      state.organizationName = '';
      state.organizationTab = 'summary';
      state.view = 'organizations';
      await renderViewQueued();
      return;
    }
    const id = String(target.dataset.id || '');
    const name = target.dataset.name || 'Empresa';
    if (!id) return;
    if (action === 'company-switch-superadmin') {
      const children = organizationChildrenCache.has(id)
        ? organizationChildrenCache.get(id)
        : ((await request(`/api/admin/organizations/${encodeURIComponent(id)}/children`)).organizations || []);
      organizationChildrenCache.set(id, children);
      state.organizationId = id;
      state.organizationName = name;
      state.organizationTab = children.length ? 'children' : 'summary';
      state.organizationReturnView = 'organizations';
      state.view = children.length ? 'organizations' : 'overview';
      state.playlistOrganizationId = children.length ? null : id;
      if (!children.length) resetDashboardMapState();
      await renderView();
      return;
    }
    const switched = await request('/api/org/switch', { method: 'POST', body: JSON.stringify({ organizationId: id }) });
    state.user = switched.user;
    state.organizationId = null;
    state.organizationName = '';
    state.organizationTab = 'summary';
    state.view = 'overview';
    state.playlistId = null;
    state.playlistOrganizationId = null;
    await renderView();
  } catch (error) {
    toast(error.message || 'Não foi possível trocar de empresa.', true);
  }
}, true);
new MutationObserver(restoreSamCompanySwitcher).observe(document.body, { childList: true, subtree: true }); restoreSamCompanySwitcher();

let tecPlayStoreCart = [];
let tecPlayStoreCategory = 'all';
let tecPlayStoreCatalog = null;
function canAccessTecPlayStore() {
  const user = state.user;
  if (user?.role !== 'TENANT_ADMIN' || user?.organizationRole !== 'ADMIN') return false;
  const rootId = String(user.organizationRootId || user.organizationId || '');
  const activeId = String(state.organizationId || user.organizationId || '');
  return Boolean(rootId && activeId === rootId);
}
const baseNavItemsWithStore = navItems;
navItems = function navItemsWithoutAccountShortcuts() {
  const items = baseNavItemsWithStore().filter(([id]) => id !== 'licenses' && id !== 'store');
  if (!items.some(([id]) => id === 'contents')) {
    const programmingIndex = items.findIndex(([id]) => id === 'playlists');
    items.splice(programmingIndex >= 0 ? programmingIndex + 1 : items.length, 0, ['contents', 'Biblioteca']);
  }
  return items;
};
const baseSetHeaderWithStore = setHeader;
setHeader = function setHeaderWithStore() {
  baseSetHeaderWithStore();
  if (state.view === 'store') {
    document.getElementById('pageTitle').textContent = 'Loja';
    document.getElementById('pageSubtitle').textContent = 'Módulos para as empresas da sua conta.';
  }
};
function tecPlayStoreProducts() { return tecPlayStoreCatalog?.products || []; }
function tecPlayStoreCartMarkup() {
  const products = tecPlayStoreProducts();
  const totalUnits = tecPlayStoreCart.reduce((sum, item) => sum + Number(item.quantity || 1), 0);
  const items = tecPlayStoreCart.length ? tecPlayStoreCart.map((item, index) => {
    const product = products.find((entry) => entry.id === item.productId);
    if (!product) return '';
    const detail = product.billingScope === 'ORGANIZATION' ? item.organizationName : 'Compartilhado com todas as empresas';
    return `<div class="store-cart-item"><strong>${escapeHtml(product.name)}</strong><span>${escapeHtml(detail)} · Mensal</span><button type="button" class="btn btn-ghost icon-btn" data-action="store-remove-item" data-index="${index}" aria-label="Remover ${escapeHtml(product.name)}">×</button></div>`;
  }).join('') : '<p class="store-cart-empty">Adicione módulos para montar uma prévia do pedido.</p>';
  return `<aside class="store-cart"><div class="store-cart-header"><h3>Prévia do pedido</h3><span class="store-cart-count">${totalUnits}</span></div><div class="store-cart-items">${items}</div><div class="store-cart-footer"><small>Preços e provedor de pagamento ainda não foram configurados. Esta prévia não cria um pedido nem inicia uma cobrança.</small><button class="btn btn-primary" type="button" disabled>Pagamento online em preparação</button>${tecPlayStoreCart.length ? '<button class="btn btn-ghost" type="button" data-action="store-clear-cart">Limpar prévia</button>' : ''}</div></aside>`;
}
function tecPlayStoreMarkup(data) {
  const products = data.products || [];
  const categories = [['all', 'Todos'], ['modules', 'Módulos']];
  const cards = products.map((product) => {
    const scope = product.billingScope === 'ACCOUNT' ? 'Uma assinatura para toda a conta' : 'Assinatura individual por empresa';
    return `<article class="store-product-card" data-store-product-card data-category="${escapeHtml(product.category)}" data-name="${escapeHtml(product.name.toLowerCase())}"><div class="store-product-head"><span class="store-product-icon">${icon(product.icon || 'grid')}</span><span class="store-product-type">MÓDULO</span></div><h3>${escapeHtml(product.name)}</h3><p>${escapeHtml(product.description)}</p><div class="store-product-meta"><span class="store-scope-badge">${escapeHtml(scope)}</span><span>Cobrança mensal · preço a configurar</span></div><button type="button" class="btn btn-secondary" data-action="store-add-product" data-product-id="${escapeHtml(product.id)}">Adicionar à prévia</button></article>`;
  }).join('');
  return `<div class="store-page"><div class="view-header"><div><h2>Loja</h2><p>Escolha módulos para as empresas da sua conta TecPlay.</p></div></div><div class="store-payment-notice">${icon('info')}<div><strong>Catálogo preparado para pagamento online</strong><span>O checkout só será habilitado depois de configurar preços e conectar o provedor de pagamento. A contratação de telas será iniciada diretamente na página Telas.</span></div></div><div class="store-layout"><section><div class="store-toolbar"><input class="store-search" type="search" placeholder="Buscar módulo" aria-label="Buscar na Loja" data-store-search></div><div class="store-categories" role="tablist" aria-label="Categorias da Loja">${categories.map(([key, label]) => `<button type="button" class="store-category ${tecPlayStoreCategory === key ? 'is-selected' : ''}" data-store-category="${key}" aria-pressed="${tecPlayStoreCategory === key}">${label}</button>`).join('')}</div><div class="store-product-grid">${cards || '<div class="empty">Nenhum produto disponível.</div>'}</div></section>${tecPlayStoreCartMarkup()}</div></div>`;
}
function filterTecPlayStore() {
  const query = document.querySelector('[data-store-search]')?.value.trim().toLowerCase() || '';
  document.querySelectorAll('[data-store-product-card]').forEach((card) => {
    card.hidden = (tecPlayStoreCategory !== 'all' && card.dataset.category !== tecPlayStoreCategory) || (query && !card.dataset.name.includes(query));
  });
}
function openTecPlayStoreProduct(productId) {
  const product = tecPlayStoreProducts().find((entry) => entry.id === productId);
  if (!product) return;
  let fields = '';
  if (product.billingScope === 'ORGANIZATION') {
    const organizations = (tecPlayStoreCatalog?.organizations || []).filter((organization) => organization.isAccount || organization.status === 'ACTIVE');
    fields = `<div class="field"><label>Empresa</label><select name="organizationId" required>${organizations.map((organization) => `<option value="${escapeHtml(organization.id)}">${escapeHtml(organization.name)}</option>`).join('')}</select></div><div class="store-scope-description">Este módulo teria uma cobrança mensal separada para cada empresa selecionada.</div>`;
  } else {
    fields = '<div class="store-scope-description">Uma assinatura mensal cobriria a empresa principal e todas as empresas vinculadas à conta.</div>';
  }
  openModal(`Adicionar ${product.name}`, `${fields}<p class="muted-copy">Esta é somente uma prévia. A compra online ainda não pode ser concluída.</p>`, 'Adicionar à prévia', async (form) => {
    const organizationId = product.billingScope === 'ORGANIZATION' ? String(form.get('organizationId') || '') : '';
    const organization = (tecPlayStoreCatalog?.organizations || []).find((entry) => String(entry.id) === organizationId);
    if (product.billingScope === 'ORGANIZATION' && !organization) throw new Error('Selecione uma empresa válida.');
    if (product.billingScope === 'ACCOUNT' && tecPlayStoreCart.some((item) => item.productId === product.id)) { toast('Este módulo já está na prévia do pedido.'); return false; }
    if (organizationId && tecPlayStoreCart.some((item) => item.productId === product.id && item.organizationId === organizationId)) { toast('Este módulo já está na prévia para essa empresa.'); return false; }
    tecPlayStoreCart.push({ productId: product.id, quantity, organizationId, organizationName: organization?.name || '' });
    toast('Item adicionado à prévia. Nenhuma compra ou cobrança foi criada.');
  });
}
document.getElementById('content')?.addEventListener('input', (event) => { if (event.target.closest('[data-store-search]')) filterTecPlayStore(); });
document.getElementById('content')?.addEventListener('click', (event) => {
  const category = event.target.closest('[data-store-category]');
  if (category) { tecPlayStoreCategory = category.dataset.storeCategory || 'all'; document.querySelectorAll('[data-store-category]').forEach((button) => { const selected = button === category; button.classList.toggle('is-selected', selected); button.setAttribute('aria-pressed', String(selected)); }); return filterTecPlayStore(); }
  const target = event.target.closest('[data-action]');
  if (!target) return;
  if (target.dataset.action === 'store-add-product') { event.preventDefault(); openTecPlayStoreProduct(target.dataset.productId); }
  else if (target.dataset.action === 'store-remove-item') { tecPlayStoreCart.splice(Number(target.dataset.index), 1); void renderViewQueued(); }
  else if (target.dataset.action === 'store-clear-cart') { tecPlayStoreCart = []; void renderViewQueued(); }
}, true);
const baseRenderViewWithStore = renderView;
renderView = async function renderViewWithStore() {
  if (state.view !== 'store') return baseRenderViewWithStore();
  if (!canAccessTecPlayStore()) { state.view = 'overview'; return baseRenderViewWithStore(); }
  const renderGeneration = activeRenderGeneration;
  setHeader(); renderNav();
  const root = document.getElementById('content');
  root.innerHTML = '<div class="store-page"><div class="empty">Carregando a Loja…</div></div>';
  try {
    tecPlayStoreCatalog = await request('/api/studio/store/catalog');
    if (renderGeneration !== renderViewGeneration) return;
    root.innerHTML = tecPlayStoreMarkup(tecPlayStoreCatalog);
  } catch (error) {
    if (renderGeneration !== renderViewGeneration) return;
    if (error.status === 401) return showLogin();
    renderViewLoadError(error);
  }
};
const renderViewBeforeGenerationGuard = renderView;
renderView = async function renderViewWithGenerationGuard(requestedGeneration, loadingMessage) {
  const generation = Number.isSafeInteger(requestedGeneration) ? requestedGeneration : ++renderViewQueueVersion;
  if (generation !== renderViewQueueVersion) return;
  renderViewGeneration = generation;
  activeRenderGeneration = generation;
  currentViewLoadingMessage = typeof loadingMessage === 'string' && loadingMessage.trim() ? loadingMessage : 'Carregando...';
  beginViewTransition(currentViewLoadingMessage);
  try {
    return await renderViewBeforeGenerationGuard();
  } catch (error) {
    if (generation !== renderViewGeneration) return;
    if (error.status === 401) return showLogin();
    console.warn('[TechPlay] Não foi possível carregar a tela.', error);
    renderViewLoadError(error);
  } finally {
    if (generation === renderViewGeneration) finishViewTransition();
  }
};

const syncPlaylistLibrarySearchBeforeInlinePlacement = syncPlaylistLibrarySearch;
syncPlaylistLibrarySearch = function syncPlaylistLibrarySearchInlinePlacement(scope = document) {
  syncPlaylistLibrarySearchBeforeInlinePlacement(scope);
  const editor = scope.querySelector?.('[data-playlist-editor]') || document.querySelector('[data-playlist-editor]');
  const filters = editor?.querySelector('[data-playlist-library-filters]');
  const search = editor?.querySelector('[data-playlist-library-search-field]');
  const heading = editor?.querySelector('.playlist-library-column > .playlist-section-heading');
  const typeFilters = filters?.querySelector('.playlist-library-type-filters');
  const sort = filters?.querySelector('.playlist-library-sort');
  if (heading && typeFilters && typeFilters.parentElement !== heading) heading.append(typeFilters);
  if (filters && search && sort && (search.parentElement !== filters || search.nextElementSibling !== sort)) filters.insertBefore(search, sort);
};
syncPlaylistLibrarySearch(document);

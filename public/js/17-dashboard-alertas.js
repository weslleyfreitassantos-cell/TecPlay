localizedText('Atenção à frota','Fleet attention','Atención a la flota');
localizedText('Telas que precisam de atenção','Screens needing attention','Pantallas que requieren atención');
localizedText('Licenças em atenção','Licenses needing attention','Licencias que requieren atención');
localizedText('Carregando alertas…','Loading alerts…','Cargando alertas…');
localizedText('Não foi possível carregar os alertas.','Could not load alerts.','No se pudieron cargar las alertas.');
localizedText('Tentar novamente','Try again','Intentar de nuevo');
localizedText('Nenhuma tela precisa de atenção.','No screens need attention.','Ninguna pantalla requiere atención.');
localizedText('Nenhuma licença vencida ou próxima do vencimento.','No expired or soon-to-expire licenses.','No hay licencias vencidas o próximas a vencer.');
localizedText('Nunca conectou','Never connected','Nunca se conectó');
localizedText('Último contato','Last contact','Último contacto');
localizedText('Tela suspensa','Screen suspended','Pantalla suspendida');
localizedText('Sem aparelho autorizado','No authorized device','Sin dispositivo autorizado');
localizedText('Sem contato na janela de conexão','No contact within the connection window','Sin contacto en la ventana de conexión');
localizedText('Licença vencida','License expired','Licencia vencida');
localizedText('Vence em até 7 dias','Expires within 7 days','Vence en 7 días o menos');
localizedText('Data indisponível','Date unavailable','Fecha no disponible');
localizedText('Abrir tela','Open screen','Abrir pantalla');
localizedText('Abrir licenças','Open licenses','Abrir licencias');
localizedText('Carregando distribuição de licenças…','Loading license distribution…','Cargando distribución de licencias…');
localizedText('Não foi possível carregar a distribuição de licenças.','Could not load license distribution.','No se pudo cargar la distribución de licencias.');
localizedText('Mais alertas de licença','More license alerts','Más alertas de licencia');
localizedText('Nenhum alerta disponível para suas permissões.','No alerts available for your permissions.','No hay alertas disponibles para tus permisos.');
localizedText('Campanhas em atenção','Campaigns needing attention','Campañas que requieren atención');
localizedText('Material aguardando aprovação','Creative awaiting approval','Material pendiente de aprobación');
localizedText('Campanha vencida ainda ativa','Expired campaign still active','Campaña vencida aún activa');
localizedText('Ritmo abaixo da meta','Delivery behind target','Ritmo por debajo de la meta');
localizedText('Abrir campanha','Open campaign','Abrir campaña');

let dashboardAlertState = { status:'loading', scope:'', data:null };
let dashboardAlertRequest = 0;
let dashboardLicenseFocus = null;
function dashboardAlertTime(value, relative = false) {
  if (!value || !Number.isFinite(Date.parse(value))) return escapeHtml(translateText(relative ? 'Nunca conectou' : 'Data indisponível'));
  const instant = new Date(value);
  const locale = currentLanguage() === 'en' ? 'en-US' : currentLanguage() === 'es' ? 'es-ES' : 'pt-BR';
  const full = instant.toLocaleString(locale, { dateStyle:'short', timeStyle:'short' });
  const minutes = Math.round((instant.getTime() - Date.now()) / 60000);
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric:'auto' });
  const label = !relative ? full : Math.abs(minutes) < 60 ? formatter.format(minutes, 'minute')
    : Math.abs(minutes) < 1440 ? formatter.format(Math.round(minutes / 60), 'hour') : formatter.format(Math.round(minutes / 1440), 'day');
  return '<time datetime="' + escapeHtml(value) + '" title="' + escapeHtml(full) + '">' + escapeHtml(label) + '</time>'
    + (relative ? ' <span class="dashboard-alert-date">(' + escapeHtml(full) + ')</span>' : '');
}
function dashboardAlertsMarkup() {
  const t = value => escapeHtml(translateText(value));
  const current = dashboardAlertState.scope === activeViewDataScope() ? dashboardAlertState : { status:'loading' };
  if (current.status === 'loading') return '<p class="dashboard-alert-message">' + t('Carregando alertas…') + '</p>';
  if (current.status === 'error') return '<p class="dashboard-alert-message">' + t('Não foi possível carregar os alertas.') + ' <button type="button" class="btn btn-ghost" data-dashboard-alert-retry>' + t('Tentar novamente') + '</button></p>';
  const { screens, licenses, campaigns = [], permissions } = current.data;
  const screenRows = screens.filter(item => item.connection !== 'ONLINE').map(item => {
    const reason = item.reason === 'SUSPENDED' ? 'Tela suspensa' : item.reason === 'NEVER' ? 'Nunca conectou' : item.reason === 'UNAUTHORIZED' ? 'Sem aparelho autorizado' : 'Sem contato na janela de conexão';
    return '<li><button type="button" data-dashboard-alert-kind="screen" data-dashboard-alert-id="' + escapeHtml(item.id) + '" title="' + t('Abrir tela') + '"><span class="dashboard-alert-icon">' + icon('wifiOff') + '</span><span><strong>' + escapeHtml(item.name) + '</strong><small>' + t(item.status === 'SUSPENDED' ? 'Suspenso' : 'Ativo') + ' · ' + t(reason) + '</small><small>' + t('Último contato') + ': ' + dashboardAlertTime(item.lastSeenAt, true) + '</small>' + (state.user?.role === 'SUPER_ADMIN' ? '<small>' + escapeHtml(item.organizationName) + '</small>' : '') + '</span></button></li>';
  }).join('');
  const licenseRow = item => '<li><button type="button" data-dashboard-alert-kind="license" data-dashboard-alert-id="' + escapeHtml(item.id) + '" title="' + t('Abrir licenças') + '"><span class="dashboard-alert-icon">' + icon('licenses') + '</span><span><strong>' + escapeHtml(item.number) + '</strong><small>' + t(item.reason === 'EXPIRED' ? 'Licença vencida' : 'Vence em até 7 dias') + '</small><small>' + dashboardAlertTime(item.expiresAt) + '</small><small>' + escapeHtml([item.organizationName, item.terminalName].filter(Boolean).join(' · ')) + '</small></span></button></li>';
  const licenseRows = licenses.slice(0,5).map(licenseRow).join('');
  const more = licenses.length > 5 ? '<details><summary>' + t('Mais alertas de licença') + ' (' + (licenses.length - 5) + ')</summary><ul>' + licenses.slice(5).map(licenseRow).join('') + '</ul></details>' : '';
  const campaignRows = campaigns.slice(0, 5).map(item => {
    const reason = item.reason === 'PENDING_APPROVAL' ? 'Material aguardando aprovação' : item.reason === 'EXPIRED_ACTIVE' ? 'Campanha vencida ainda ativa' : 'Ritmo abaixo da meta';
    const meta = item.targetPlays > 0 ? `${Number(item.reportedPlays || 0).toLocaleString()} / ${Number(item.targetPlays || 0).toLocaleString()}` : '';
    return '<li><button type="button" data-dashboard-alert-kind="campaign" data-dashboard-alert-id="' + escapeHtml(item.id) + '" title="' + t('Abrir campanha') + '"><span class="dashboard-alert-icon">' + icon('reports') + '</span><span><strong>' + escapeHtml(item.name) + '</strong><small>' + t(reason) + (meta ? ' · ' + escapeHtml(meta) : '') + '</small>' + (state.user?.role === 'SUPER_ADMIN' ? '<small>' + escapeHtml(item.organizationName) + '</small>' : '') + '</span></button></li>';
  }).join('');
  return '<div class="dashboard-alerts">' +
    (permissions.screens ? '<section><h4>' + t('Telas que precisam de atenção') + '</h4>' + (screenRows ? '<ul>' + screenRows + '</ul>' : '<p>' + t('Nenhuma tela precisa de atenção.') + '</p>') + '</section>' : '') +
    (permissions.licenses ? '<section><h4>' + t('Licenças em atenção') + '</h4>' + (licenseRows ? '<ul>' + licenseRows + '</ul>' + more : '<p>' + t('Nenhuma licença vencida ou próxima do vencimento.') + '</p>') + '</section>' : '') +
    (campaignRows ? '<section><h4>' + t('Campanhas em atenção') + '</h4><ul>' + campaignRows + '</ul></section>' : '') +
    (!permissions.screens && !permissions.licenses && !campaignRows ? '<p>' + t('Nenhum alerta disponível para suas permissões.') + '</p>' : '') + '</div>';
}
function startDashboardAlerts(admin, query = '') {
  dashboardLicenseFocus = null;
  const scope = activeViewDataScope(), generation = ++dashboardAlertRequest;
  dashboardAlertState = { status:'loading', scope, data:null };
  const update = () => {
    if (state.view === 'overview' && scope === activeViewDataScope()) {
      const root = document.querySelector('[data-dashboard-alerts]');
      if (root) root.innerHTML = dashboardAlertsMarkup();
    }
  };
  void request(admin ? '/api/admin/dashboard-alerts' + query : '/api/studio/dashboard-alerts', { cache:'no-store' }).then(data => {
    if (generation !== dashboardAlertRequest || scope !== activeViewDataScope()) return;
    dashboardAlertState = { status:'ready', scope, data }; update();
  }).catch(() => {
    if (generation !== dashboardAlertRequest || scope !== activeViewDataScope()) return;
    dashboardAlertState = { status:'error', scope, data:null }; update();
  });
}
document.addEventListener('click', async event => {
  if (!(event.target instanceof Element)) return;
  const retry = event.target.closest('[data-dashboard-alert-retry]');
  const button = event.target.closest('[data-dashboard-alert-kind]');
  if (!retry && !button) return;
  event.preventDefault(); event.stopImmediatePropagation();
  if (!state.user || dashboardAlertState.scope !== activeViewDataScope()) return;
  if (retry) {
    const organizationId = dashboardScopeOrganization();
    startDashboardAlerts(state.user.role === 'SUPER_ADMIN', state.user.role === 'SUPER_ADMIN' && organizationId ? '?organizationId=' + encodeURIComponent(organizationId) : '');
    const root = document.querySelector('[data-dashboard-alerts]'); if (root) root.innerHTML = dashboardAlertsMarkup();
    return;
  }
  const kind = button.dataset.dashboardAlertKind;
  const bucket = kind === 'screen' ? 'screens' : kind === 'campaign' ? 'campaigns' : 'licenses';
  const item = dashboardAlertState.data?.[bucket]?.find(row => row.id === button.dataset.dashboardAlertId);
  if (!item) return;
  if (state.user.role === 'SUPER_ADMIN' && item.organizationId) {
    state.organizationId = item.organizationId; state.organizationName = item.organizationName || '';
    state.playlistOrganizationId = item.organizationId;
    try { localStorage.setItem('tecplay-scoped-organization-' + state.user.id, JSON.stringify({ id:item.organizationId, name:state.organizationName })); } catch (_) {}
  }
  dashboardLicenseFocus = kind === 'license' ? { item, userId:state.user.id, organizationId:state.user.organizationId } : null;
  prepareMainNavView(kind === 'screen' ? 'terminals' : kind === 'campaign' ? 'commercial-campaigns' : 'licenses');
  await renderViewQueued();
  if (kind === 'screen' && state.view === 'terminals') {
    const row = [...document.querySelectorAll('[data-terminal-id]')].find(el => el.dataset.terminalId === item.id);
    if (row) { row.tabIndex = -1; row.focus(); row.scrollIntoView({ block:'nearest' }); }
  }
}, true);
const loadLicensesBeforeDashboardAlerts = loadLicenses;
loadLicenses = async function loadLicensesWithAlertContext() {
  const html = await loadLicensesBeforeDashboardAlerts();
  const focus = dashboardLicenseFocus;
  if (!focus || focus.userId !== state.user?.id || focus.organizationId !== state.user?.organizationId) return html;
  const item = focus.item;
  return '<section class="panel dashboard-alert-license-context"><button type="button" class="btn btn-ghost" data-dashboard-alert-dismiss>' + escapeHtml(translateText('Fechar')) + '</button><strong>' + escapeHtml(item.number) + '</strong><p>' + escapeHtml(translateText(item.reason === 'EXPIRED' ? 'Licença vencida' : 'Vence em até 7 dias')) + ' · ' + dashboardAlertTime(item.expiresAt) + '</p><small>' + escapeHtml([item.organizationName,item.terminalName].filter(Boolean).join(' · ')) + '</small></section>' + html;
};
document.addEventListener('click', event => {
  if (event.target instanceof Element && event.target.closest('[data-dashboard-alert-dismiss]')) {
    dashboardLicenseFocus = null;
    document.querySelector('.dashboard-alert-license-context')?.remove();
  }
});

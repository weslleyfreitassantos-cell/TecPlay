let exposureFilters = { assetId: '', terminalId: '', playlistId: '' };

function exposureTodayIso() {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function exposureShiftIso(iso, deltaDays) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + Number(deltaDays || 0), 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

function exposurePreset(key) {
  const today = exposureTodayIso();
  const [y, m] = today.split('-').map(Number);
  if (key === '1') return { from: today, to: today };
  if (key === '7') return { from: exposureShiftIso(today, -6), to: today };
  if (key === '90') return { from: exposureShiftIso(today, -89), to: today };
  if (key === 'month') return { from: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`, to: today };
  if (key === 'previous') {
    const firstPrev = new Date(Date.UTC(y, m - 2, 1, 12, 0, 0));
    const lastPrev = new Date(Date.UTC(y, m - 1, 0, 12, 0, 0));
    return { from: firstPrev.toISOString().slice(0, 10), to: lastPrev.toISOString().slice(0, 10) };
  }
  return { from: exposureShiftIso(today, -29), to: today };
}

function reportLocalTimestamp(iso) {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso);
  const lang = typeof currentLanguage === 'function' ? currentLanguage() : 'pt';
  const locale = lang === 'en' ? 'en-US' : lang === 'es' ? 'es-ES' : 'pt-BR';
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: 'America/Sao_Paulo',
      dateStyle: 'short',
      timeStyle: 'short'
    }).format(dt);
  } catch {
    return dt.toLocaleString(locale);
  }
}

localizedText("Aplicar período", "Apply period", "Aplicar período");
localizedText("Média por dia com exibição (Brasília)", "Average per active day (Brasília)", "Promedio por día con reproducciones (Brasília)");
localizedText("Dia de pico (Brasília)", "Peak day (Brasília)", "Día de mayor actividad (Brasília)");
localizedText("Exibições por dia (Brasília)", "Plays per day (Brasília)", "Reproducciones por día (Brasília)");
localizedText("Fuso horário: America/Sao_Paulo", "Time zone: America/Sao_Paulo", "Zona horaria: America/Sao_Paulo");
localizedText("O detalhamento está limitado aos últimos 200 eventos.", "Details are limited to the latest 200 events.", "El detalle está limitado a los últimos 200 eventos.");
localizedText("Exibições no período", "Plays in period", "Reproducciones en el período");
localizedText("Conteúdos exibidos", "Content played", "Contenidos reproducidos");
localizedText("Ranking de conteúdos", "Content ranking", "Clasificación de contenidos");
localizedText("Proof-of-Play detalhado depende dos eventos informados pelo player.", "Detailed proof of play depends on events reported by the player.", "La prueba de reproducción detallada depende de los eventos informados por el reproductor.");
localizedText("Nenhuma exibição no período e filtros escolhidos.", "No plays for the selected period and filters.", "No hay reproducciones para el período y filtros seleccionados.");
localizedText("7 dias", "7 days", "7 días");
localizedText("30 dias", "30 days", "30 días");
localizedText("90 dias", "90 days", "90 días");
localizedText("Este mês", "This month", "Este mes");
localizedText("Mês passado", "Last month", "Mes pasado");
localizedText("Filtrar por", "Filter by", "Filtrar por");
localizedText("Período inválido.", "Invalid period.", "Período inválido.");
localizedText("Limpar filtros", "Clear filters", "Limpiar filtros");
localizedText("Expandir menu", "Expand menu", "Expandir menú");
localizedText("Recolher menu", "Collapse menu", "Contraer menú");

document.getElementById('content').addEventListener('click', async event => {
  if (!(event.target instanceof Element)) return;
  const preset = event.target.closest('[data-exposure-preset]');
  const apply = event.target.closest('[data-exposure-apply]');
  const clear = event.target.closest('[data-exposure-clear]');
  if (!preset && !apply && !clear) return;
  if (preset) state.reportFilters = exposurePreset(preset.dataset.exposurePreset);
  if (apply) {
    const from = document.querySelector('[data-exposure-from]').value;
    const to = document.querySelector('[data-exposure-to]').value;
    if (!from || !to || from > to) { toast(translateText('Período inválido.'), true); return; }
    state.reportFilters = { from, to };
  }
  if (clear) { exposureFilters = { assetId: '', terminalId: '', playlistId: '' }; state.reportFilters = exposurePreset('30'); }
  try { await renderView(); } catch (error) { toast(error.message, true); }
});
document.getElementById('content').addEventListener('change', async event => {
  if (!(event.target instanceof Element)) return;
  const select = event.target.closest('[data-exposure-filter]');
  if (!select) return;
  exposureFilters[select.dataset.exposureFilter] = select.value;
  try { await renderView(); } catch (error) { toast(error.message, true); }
});

let accountViewEpoch = 0;
function clearAccountView() {
  ++dashboardAlertRequest;
  dashboardAlertState = { status:'loading', scope:'', data:null };
  dashboardLicenseFocus = null;
  ++accountViewEpoch;
  renderViewGeneration = ++renderViewQueueVersion;
  document.querySelectorAll('dialog').forEach(dialog => { if (dialog.open) dialog.close(); dialog.remove(); });
  document.getElementById('modalRoot')?.replaceChildren();
  document.getElementById('content')?.replaceChildren();
  document.getElementById('userProfileMenu')?.classList.remove('is-open');
  document.getElementById('userProfileTrigger')?.setAttribute('aria-expanded', 'false');
  clearPreloadedRequestCache();
  state.playlistId = null;
  state.organizationId = null;
  state.organizationName = '';
  state.organizationTab = 'summary';
  state.organizationReturnView = null;
  state.organizationListScrollY = 0;
  state.platformAdminOrganizationId = null;
  state.platformAdminSection = 'overview';
  state.playlistOrganizationId = null;
  state.reportOrganizationId = '';
  state.view = 'overview';
  state.reportFilters = { from: '', to: '' };
  state.playlistLibraryAssetMeta.clear();
  state.lastPlaylistId = null;
  state.lastPlaylistOrganizationId = null;
  state.reportData = null;
  state.reportOrganizationId = '';
  state.reportAssetId = '';
  state.reportTerminalId = '';
  exposureFilters = { assetId: '', terminalId: '', playlistId: '' };
  tenantDomainWizard = null;
  tenantDomainCurrent = null;
  tenantDomainWizardOrganizationId = '';
  tenantDomainWizardDismissed = false;
  clearTimeout(tenantDomainAvailabilityTimer);
  ++tenantDomainAvailabilitySequence;
}
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const menu = document.getElementById('userProfileMenu');
  if (menu?.classList.contains('is-open')) {
    menu.classList.remove('is-open');
    const trigger = document.getElementById('userProfileTrigger');
    trigger?.setAttribute('aria-expanded', 'false');
    trigger?.focus();
  }
  if (mobileNavigation.matches && !document.querySelector('dialog[open], [role="dialog"]') && !document.getElementById('modalRoot')?.children.length) {
    const shell = document.getElementById('appShell');
    if (shell && !shell.classList.contains('sidebar-collapsed')) {
      shell.classList.add('sidebar-collapsed');
      setSidebarFlyoutOpenKey();
      const toggle = shell.querySelector('[data-action="toggle-sidebar"]');
      if (toggle) { toggle.setAttribute('aria-label', translateText('Expandir menu')); toggle.title = toggle.getAttribute('aria-label'); toggle.focus(); }
      if (state.user) renderNav();
    }
  }
});

const mobileNavigation = window.matchMedia('(max-width: 700px)');
mobileNavigation.addEventListener('change', event => {
  const shell = document.getElementById('appShell');
  if (!shell) return;
  const collapsed = event.matches || localStorage.getItem('tecplay-sidebar-collapsed') === '1';
  shell.classList.toggle('sidebar-collapsed', collapsed);
  const toggle = shell.querySelector('[data-action="toggle-sidebar"]');
  if (toggle) { toggle.setAttribute('aria-label', translateText(collapsed ? 'Expandir menu' : 'Recolher menu')); toggle.title = toggle.getAttribute('aria-label'); }
  if (state.user) renderNav();
});
localizedText('Mais ações','More actions','Más acciones');

/* Diálogos específicos que não usam openModal compartilham o mesmo foco de teclado. */
const specializedDialogSelector = '.news-rss-preview-modal, .techplay-reference-modal, .techplay-tiktok-preview-modal, .techplay-tiktok-modal, .schedule-day-dialog';
let specializedDialog = null, specializedOpener = null, lastOutsideDialogFocus = null, specializedEpoch = 0;
const dialogFocusable = dialog => [...dialog.querySelectorAll('button, input, select, textarea, a[href], [tabindex]')]
  .filter(el => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length);
document.addEventListener('focusin', event => {
  if (event.target instanceof Element && !event.target.closest('[role="dialog"], dialog')) lastOutsideDialogFocus = event.target;
});
function syncSpecializedDialog() {
  const next = document.querySelector(specializedDialogSelector);
  if (next === specializedDialog) return;
  const previous = specializedDialog, opener = specializedOpener, epoch = specializedEpoch;
  specializedDialog = next;
  specializedOpener = next ? lastOutsideDialogFocus : null;
  specializedEpoch = accountViewEpoch;
  if (!next && previous && epoch === accountViewEpoch && state.user && opener?.isConnected && opener.getClientRects().length) opener.focus();
  if (next) {
    if (!next.hasAttribute('tabindex')) next.tabIndex = -1;
    if (!next.contains(document.activeElement)) (dialogFocusable(next)[0] || next).focus();
  }
}
new MutationObserver(syncSpecializedDialog).observe(document.getElementById('modalRoot'), { childList:true, subtree:true });
new MutationObserver(syncSpecializedDialog).observe(document.body, { childList:true });
document.addEventListener('keydown', event => {
  const dialog = specializedDialog;
  if (!dialog?.isConnected) return;
  if (event.key === 'Escape') {
    const close = dialog.querySelector('[data-news-rss-preview-close], [data-schedule-day-cancel], [data-action="techplay-reference-close"], [data-action="techplay-tiktok-close-preview"], [data-action="techplay-tiktok-close"]');
    if (close) { event.preventDefault(); event.stopImmediatePropagation(); close.click(); }
    return;
  }
  if (event.key !== 'Tab') return;
  const items = dialogFocusable(dialog), first = items[0], last = items.at(-1);
  if (!first) { event.preventDefault(); dialog.focus(); }
  else if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
}, true);

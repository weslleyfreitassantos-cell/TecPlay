/* Frente E V3: Calendário Central de Programação e Operações em Lote (Escala) */
localizedText("Calendário e escala", "Schedule & scale", "Calendario y escala");
localizedText("Calendário central de programação e operações em lote", "Central programming calendar & bulk fleet ops", "Calendario central de programación y operaciones en lote");
localizedText("Visualize playlists ativas, janelas horárias, campanhas concorrentes e publique em múltiplas telas com confirmação.", "View active playlists, time windows, competing campaigns, and bulk-assign playlists with confirmation.", "Visualice playlists activas, horarios, campañas y publique en múltiples pantallas con confirmación.");
localizedText("Conflitos e avisos", "Conflicts & alerts", "Conflictos y avisos");
localizedText("Filtrar por localização", "Filter by location", "Filtrar por ubicación");
localizedText("Versão do Player", "Player version", "Versión del Player");
localizedText("Atribuir playlist em lote", "Bulk-assign playlist", "Asignar playlist en lote");
localizedText("Selecionar todas", "Select all", "Seleccionar todas");
localizedText("Aplicar às telas selecionadas", "Apply to selected screens", "Aplicar a pantallas seleccionadas");
localizedText("Selecione ao menos uma tela e uma playlist.", "Select at least one screen and one playlist.", "Seleccione al menos una pantalla y una playlist.");
localizedText("Playlist atribuída com sucesso às telas selecionadas.", "Playlist assigned to selected screens.", "Playlist asignada a las pantallas seleccionadas.");
localizedText("Janelas de exibição", "Broadcast windows", "Ventanas de emisión");
localizedText("Campanhas vinculadas", "Linked campaigns", "Campañas vinculadas");
localizedText("Confirmar atribuição em lote de playlist para as telas selecionadas?", "Confirm bulk playlist assignment for the selected screens?", "¿Confirmar la asignación masiva de playlist a las pantallas seleccionadas?");
localizedText("Nenhum conflito ou aviso detectado.", "No conflicts or warnings detected.", "No se detectaron conflictos ni avisos.");
localizedText("— Playlist —", "— Playlist —", "— Playlist —");
localizedText("Resolver telas sem playlist", "Fix screens without playlist", "Resolver pantallas sin playlist");
localizedText("Mais fontes", "More sources", "Más fuentes");

let progCalEpoch = -1;
let progCalState = { location: '', version: '', mode: 'month', month: '', weekScreenId: '' };

function syncProgCalEpoch() {
  const ep = typeof accountViewEpoch === 'number' ? accountViewEpoch : 0;
  if (progCalEpoch !== ep) {
    progCalEpoch = ep;
    progCalState = { location: '', version: '', mode: 'month', month: '', weekScreenId: '' };
  }
}

// Sem restrição de dia e hora a tela está "sempre exibindo"; só mostra detalhes quando há janela de verdade.
function scheduleSummaryHtml(sc, dayLabels, t) {
  if (sc.always_on) return `<small>${t('Sempre exibindo')}</small>${Number(sc.scheduled_items) > 0 ? `<br><small class="muted">${Number(sc.scheduled_items)} ${t('item(ns) com horário')}</small>` : ''}`;
  const days = sc.schedule_days || [];
  const windows = (sc.schedule_windows || []).filter(Boolean);
  const allDays = days.length >= 7;
  const allDay = !windows.length || windows.every((w) => /dia inteiro/i.test(w));
  if (allDays && allDay) return `<small>${t('Sempre exibindo')}</small>`;
  const dayText = allDays ? t('Todos os dias') : days.map((d) => t(dayLabels[d] || d)).join(' · ');
  return `<small>${dayText}</small>${allDay ? '' : `<br><small class="muted">${escapeHtml(windows.join(', '))}</small>`}`;
}


localizedText("O que cada tela está exibindo", "What each screen is showing", "Qué muestra cada pantalla");
localizedText("As faixas coloridas do calendário são campanhas publicitárias; as playlists das telas aparecem nesta lista e na visão Semana.", "The colored bars in the calendar are advertising campaigns; screen playlists appear in this list and in the Week view.", "Las franjas de colores del calendario son campañas publicitarias; las listas de las pantallas aparecen en esta lista y en la vista Semana.");
const PROG_CAL_DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
function progCalLocale() { return { pt: 'pt-BR', en: 'en-US', es: 'es-ES' }[typeof currentLanguage === 'function' ? currentLanguage() : 'pt'] || 'pt-BR'; }
function progCalDayLabel(index, t) { return t(['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'][index]); }
function progCalIsoDay(year, month, day) { return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`; }

// Calendário do mês: cada dia lista as campanhas ativas/agendadas que cobrem a data.
function progCalMonthHtml(data, t) {
  const today = data.today || new Date().toISOString().slice(0, 10);
  const cursor = /^\d{4}-\d{2}$/.test(progCalState.month) ? progCalState.month : today.slice(0, 7);
  progCalState.month = cursor;
  const year = Number(cursor.slice(0, 4));
  const month = Number(cursor.slice(5, 7)) - 1;
  const first = new Date(Date.UTC(year, month, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const campaigns = (data.campaigns || []).map((camp, index) => ({ ...camp, color: index % 6 }));
  const title = new Intl.DateTimeFormat(progCalLocale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(first);
  const covers = (camp, iso) => (!camp.start_date || camp.start_date <= iso) && (!camp.end_date || camp.end_date >= iso);
  const cells = [];
  for (let i = 0; i < 42; i += 1) {
    const dayNumber = i - offset + 1;
    if (dayNumber < 1 || dayNumber > daysInMonth) { cells.push('<div class="pcal-cell is-empty" aria-hidden="true"></div>'); continue; }
    const iso = progCalIsoDay(year, month, dayNumber);
    const active = campaigns.filter((camp) => covers(camp, iso));
    const chips = active.slice(0, 2).map((camp) => `<span class="pcal-chip is-c${camp.color}" title="${escapeHtml(camp.name)}">${escapeHtml(camp.name)}</span>`).join('');
    const more = active.length > 2 ? `<span class="pcal-more">+${active.length - 2}</span>` : '';
    cells.push(`<div class="pcal-cell${iso === today ? ' is-today' : ''}" data-pcal-day="${iso}"><span class="pcal-daynum">${dayNumber}</span>${chips}${more}</div>`);
  }
  while (cells.length > 35 && cells.slice(-7).every((cell) => cell.includes('is-empty'))) cells.length -= 7;
  const legend = campaigns.length
    ? `<ul class="pcal-legend">${campaigns.map((camp) => `<li><span class="pcal-dot is-c${camp.color}"></span><strong>${escapeHtml(camp.name)}</strong><small class="muted">${escapeHtml(formatPeriod(camp.start_date, camp.end_date))}</small></li>`).join('')}</ul>`
    : `<p class="pcal-empty-note muted">${t('Nenhuma campanha ativa ou agendada neste período.')}</p>`;
  const dayLabels = { mon: 'Seg', tue: 'Ter', wed: 'Qua', thu: 'Qui', fri: 'Sex', sat: 'Sáb', sun: 'Dom' };
  const screensList = data.screens || [];
  const screensNow = screensList.map((sc) => `<li class="pcal-screen-card" data-pcal-open-week="${escapeHtml(sc.id)}" title="${t('Semana')}">
    <div class="pcal-screen-card-head">
      <strong class="pcal-screen-name">${escapeHtml(sc.name || '')}</strong>
      ${typeof uiBadge === 'function' ? uiBadge(sc.is_online ? 'Online' : 'Offline', sc.is_online ? 'success' : 'danger') : badge(sc.is_online ? 'ONLINE' : 'OFFLINE')}
    </div>
    <div class="pcal-screen-pl">${icon('playlists')}<span>${escapeHtml(sc.active_playlist_name || translateText('Sem playlist'))}</span></div>
    <div class="pcal-screen-when">${sc.has_playlist ? scheduleSummaryHtml(sc, dayLabels, t) : `<small class="muted">${t('Sem playlist')}</small>`}</div>
  </li>`).join('');
  const screensBlock = `<aside class="panel rpt-card pcal-side-panel">
    <div class="pcal-side-head">
      <div><h4>${t('O que cada tela está exibindo')}</h4><small class="muted">${screensList.length} ${t(screensList.length === 1 ? 'tela' : 'telas')}</small></div>
      <button type="button" class="btn btn-ghost btn-sm" data-prog-mode="table">${t('Tabela e ações em lote')}</button>
    </div>
    ${screensNow ? `<ul class="pcal-screen-cards">${screensNow}</ul>` : `<div class="ui-empty">${t('Nenhuma tela encontrada.')}</div>`}
    <p class="pcal-side-footnote muted">${t('As faixas coloridas do calendário são campanhas publicitárias; as playlists das telas aparecem nesta lista e na visão Semana.')}</p>
  </aside>`;
  return `<div class="pcal-split-layout">
    <section class="panel rpt-card pcal-panel pcal-main-panel">
      <div class="pcal-head"><div class="actions"><button type="button" class="btn btn-ghost icon-btn" data-prog-month="prev" aria-label="${t('Mês anterior')}">‹</button><h3 class="pcal-title">${escapeHtml(title)}</h3><button type="button" class="btn btn-ghost icon-btn" data-prog-month="next" aria-label="${t('Próximo mês')}">›</button></div><button type="button" class="btn btn-ghost" data-prog-month="today">${t('Hoje')}</button></div>
      <div class="pcal-grid" role="grid"><div class="pcal-weekdays">${PROG_CAL_DAY_KEYS.map((_, i) => `<span>${progCalDayLabel(i, t)}</span>`).join('')}</div><div class="pcal-cells">${cells.join('')}</div></div>
      ${legend}
    </section>
    ${screensBlock}
  </div>`;
}

function progCalParseWindow(text) {
  const match = /^(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})$/.exec(String(text || '').trim());
  if (!match) return null;
  const start = Number(match[1]) * 60 + Number(match[2]);
  const end = Number(match[3]) * 60 + Number(match[4]);
  return { start, end };
}

// Semana de uma tela: faixa de 24 h por dia da semana mostrando quando a playlist da tela está no ar.
function progCalWeekHtml(data, t) {
  const screens = data.screens || [];
  if (!screens.length) return `<div class="empty">${t('Nenhuma tela encontrada.')}</div>`;
  if (!screens.some((sc) => sc.id === progCalState.weekScreenId)) progCalState.weekScreenId = screens[0].id;
  const sc = screens.find((item) => item.id === progCalState.weekScreenId);
  const windows = [];
  for (const text of sc.schedule_windows || []) {
    const parsed = progCalParseWindow(text);
    if (!parsed) continue;
    if (parsed.end > parsed.start) windows.push(parsed);
    else { windows.push({ start: parsed.start, end: 1440 }); windows.push({ start: 0, end: parsed.end }); }
  }
  const dayHtml = PROG_CAL_DAY_KEYS.map((key, index) => {
    const playsToday = (sc.schedule_days || []).includes(key);
    const blocks = [];
    if (playsToday && (sc.always_on || !windows.length)) blocks.push('<span class="pcal-block is-always" style="top:0;height:100%"></span>');
    if (playsToday && windows.length) windows.forEach((w) => blocks.push(`<span class="pcal-block is-window" style="top:${(w.start / 1440 * 100).toFixed(2)}%;height:${((w.end - w.start) / 1440 * 100).toFixed(2)}%" title="${String(Math.floor(w.start / 60)).padStart(2, '0')}:${String(w.start % 60).padStart(2, '0')}–${String(Math.floor(w.end / 60) % 24).padStart(2, '0')}:${String(w.end % 60).padStart(2, '0')}"></span>`));
    return `<div class="pcal-daycol"><span class="pcal-daycol-label">${progCalDayLabel(index, t)}</span><div class="pcal-track${playsToday ? '' : ' is-off'}">${blocks.join('')}</div></div>`;
  }).join('');
  const ticks = [0, 6, 12, 18, 24].map((h) => `<span style="top:${(h / 24 * 100)}%">${String(h).padStart(2, '0')}h</span>`).join('');
  const explanation = sc.has_playlist
    ? (sc.always_on ? t('Há itens sem horário: a playlist toca o dia todo, e as faixas fortes mostram os itens com horário.') : t('Faixas em que a playlist da tela está no ar.'))
    : t('Esta tela não tem playlist atribuída.');
  return `<div class="pcal-head"><label class="report-filter-field"><span>${t('Tela')}</span><select data-prog-week-screen>${screens.map((item) => `<option value="${escapeHtml(item.id)}" ${item.id === sc.id ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}</select></label>
      <div class="pcal-week-info"><strong>${escapeHtml(sc.active_playlist_name || translateText('Sem playlist'))}</strong><small class="muted">${explanation}</small></div></div>
    <div class="pcal-week"><div class="pcal-ticks">${ticks}</div>${dayHtml}</div>`;
}

async function loadProgrammingCalendarView() {
  syncProgCalEpoch();
  const t = (text) => escapeHtml(translateText(text));
  const data = await request(commercialApiUrl('/api/org/programming/calendar', {
    location: progCalState.location,
    version: progCalState.version
  }));
  const s = data.summary || {};
  const screens = data.screens || [];
  const conflicts = data.conflicts || [];
  const playlists = data.playlists || [];
  const dayLabels = { mon: 'Seg', tue: 'Ter', wed: 'Qua', thu: 'Qui', fri: 'Sex', sat: 'Sáb', sun: 'Dom' };

  const conflictHtml = conflicts.length
    ? `<section class="panel rpt-card"><div class="panel-header"><div><h3>${t('Conflitos e avisos')}</h3></div><div class="actions"><span class="rpt-stat-chip">${conflicts.length}</span>${Number(s.without_playlist || 0) > 0 ? `<button type="button" class="btn btn-secondary ops-chip-btn" data-prog-fix-unassigned>${t('Resolver telas sem playlist')}</button>` : ''}</div></div><div class="comm-alert-list">${conflicts.map((c) => `<div class="comm-alert-row is-${escapeHtml(c.severity)}"><div><strong>${escapeHtml(c.terminal_name)}</strong> — ${escapeHtml(c.message)}</div></div>`).join('')}</div></section>`
    : '';

  const rows = screens.map((sc) => `<tr>
    <td><input type="checkbox" data-bulk-term="${escapeHtml(sc.id)}" data-has-playlist="${sc.has_playlist ? '1' : '0'}" aria-label="${escapeHtml(sc.name)}"></td>
    <td><strong>${escapeHtml(sc.name)}</strong><br><small class="muted">${escapeHtml(sc.location_label || '—')}</small></td>
    <td>${badge(sc.is_online ? 'ONLINE' : 'OFFLINE')}${sc.app_version ? `<br><small class="muted">v${escapeHtml(sc.app_version)}</small>` : ''}</td>
    <td><strong>${escapeHtml(sc.active_playlist_name || translateText('Sem playlist'))}</strong>${sc.expired_items ? `<br><small class="wl-sync-badge is-warn">${sc.expired_items} ${t('expirados')}</small>` : ''}</td>
    <td>${scheduleSummaryHtml(sc, dayLabels, t)}</td>
    <td>${sc.campaigns.length ? sc.campaigns.map((c) => `<span class="ops-mini-badge is-active">${escapeHtml(c.name)}</span>`).join(' ') : '<small class="muted">—</small>'}</td>
  </tr>`).join('');

  const withPlaylistCount = screens.filter((sc) => sc.has_playlist).length;
  const onlineCount = screens.filter((sc) => sc.is_online).length;
  const campaignsCount = (data.campaigns || []).length;
  const withoutPlaylistCount = screens.length - withPlaylistCount;
  const kpiStrip = `<section class="rpt-kpi-grid rpt-kpi-grid--4 pcal-kpi-strip">
    <article class="rpt-kpi rpt-kpi--brand"><div class="rpt-kpi-top"><span class="rpt-kpi-label">${t('Telas com playlist')}</span><span class="rpt-kpi-icon" aria-hidden="true">${icon('playlists')}</span></div><strong class="rpt-kpi-value">${withPlaylistCount} / ${screens.length}</strong></article>
    <article class="rpt-kpi rpt-kpi--green"><div class="rpt-kpi-top"><span class="rpt-kpi-label">${t('Telas online')}</span><span class="rpt-kpi-icon" aria-hidden="true">${icon('monitor')}</span></div><strong class="rpt-kpi-value">${onlineCount} / ${screens.length}</strong></article>
    <article class="rpt-kpi rpt-kpi--indigo"><div class="rpt-kpi-top"><span class="rpt-kpi-label">${t('Campanhas ativas')}</span><span class="rpt-kpi-icon" aria-hidden="true">${icon('clock')}</span></div><strong class="rpt-kpi-value">${campaignsCount}</strong></article>
    <article class="rpt-kpi rpt-kpi--teal"><div class="rpt-kpi-top"><span class="rpt-kpi-label">${t('Sem playlist')}</span><span class="rpt-kpi-icon" aria-hidden="true">${icon('alert')}</span></div><strong class="rpt-kpi-value">${withoutPlaylistCount}</strong></article>
  </section>`;

  return `<div class="rpt-page prog-cal-page"><div class="view-header">
      <div><h2>${t('Calendário e escala')}</h2><p>${t('Veja o que cada tela está exibindo e aplique uma playlist a várias telas de uma vez.')}</p></div>
      <div class="actions">
        <div class="rpt-pills" role="group" aria-label="${t('Calendário e escala')}">${[['month', 'Mês'], ['week', 'Semana'], ['table', 'Tabela e ações em lote']].map(([key, label]) => `<button type="button" class="rpt-pill${progCalState.mode === key ? ' is-active' : ''}" data-prog-mode="${key}" aria-pressed="${progCalState.mode === key}">${t(label)}</button>`).join('')}</div>
      </div>
    </div>
    ${kpiStrip}
    ${conflictHtml}
    ${progCalState.mode === 'month' ? progCalMonthHtml(data, t) : progCalState.mode === 'week' ? `<section class="panel rpt-card pcal-panel">${progCalWeekHtml(data, t)}</section>` : `<section class="panel rpt-filterbar prog-cal-controls">
      <div class="rpt-filterbar-grid prog-cal-filters">
        <label class="rpt-field"><span>${t('Filtrar por localização')}</span><input type="text" data-prog-filter="location" value="${escapeHtml(progCalState.location)}" placeholder="${t('Ex.: Shopping Norte')}"></label>
        <label class="rpt-field"><span>${t('Versão do Player')}</span><input type="text" data-prog-filter="version" value="${escapeHtml(progCalState.version)}" placeholder="${t('Ex.: 1.5')}"></label>
        <div class="rpt-filterbar-actions"><button type="button" class="btn btn-secondary icon-btn" data-prog-apply title="${t('Aplicar filtros')}" aria-label="${t('Aplicar filtros')}">${icon('refresh')}</button></div>
      </div>
      <div class="rpt-filterbar-bottom">
        <strong>${t('Atribuir playlist em lote')}</strong>
        <div class="prog-cal-bulk-actions">
        <button type="button" class="btn btn-ghost icon-btn" data-bulk-select-all title="${t('Selecionar todas')}" aria-label="${t('Selecionar todas')}" aria-pressed="false">${icon('check')}</button>
        <select data-bulk-playlist-select aria-label="${t('Atribuir playlist em lote')}"><option value="">${t('— Playlist —')}</option>${playlists.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`).join('')}</select>
        <button type="button" class="btn btn-primary" data-bulk-apply-playlist>${icon('play')}${t('Aplicar às telas selecionadas')}</button>
        </div>
      </div>
    </section><section class="panel rpt-card">
      ${rows ? pagedTableFromRows('prog-calendar', `<th style="width:36px;"></th><th>${t('Tela')}</th><th>Status</th><th>Playlist</th><th>${t('Janelas de exibição')}</th><th>${t('Campanhas vinculadas')}</th>`, rows, { pageSize: 10 }) : `<div class="rpt-empty-state">${icon('monitor')}<p>${t('Nenhuma tela encontrada.')}</p></div>`}
    </section>`}</div>`;
}

const progCalBaseRenderNav = renderNav;
renderNav = function renderNavWithProgrammingCalendar() {
  progCalBaseRenderNav();
  const nav = document.getElementById('mainNav');
  if (!nav || !state.user || state.user.commercialProfile || document.getElementById('appShell')?.classList.contains('company-picker-mode')) return;
  if (nav.querySelector('[data-view="programming-calendar"]')) return;
  const t = (text) => escapeHtml(translateText(text));
  const plBtn = nav.querySelector('[data-view="playlists"]');
  const btn = `<button type="button" class="nav-btn ${state.view === 'programming-calendar' ? 'active' : ''}" data-view="programming-calendar">${icon('clock')}<span>${t('Calendário e escala')}</span></button>`;
  if (plBtn) plBtn.insertAdjacentHTML('afterend', btn);
};

const progCalBaseRenderView = renderView;
renderView = async function renderViewWithProgrammingCalendar(requestedGeneration, loadingMessage) {
  if (state.view !== 'programming-calendar') return progCalBaseRenderView(requestedGeneration, loadingMessage);
  const generation = Number.isSafeInteger(requestedGeneration) ? requestedGeneration : ++renderViewQueueVersion;
  if (generation !== renderViewQueueVersion) return;
  renderViewGeneration = generation;
  activeRenderGeneration = generation;
  currentViewLoadingMessage = typeof loadingMessage === 'string' && loadingMessage.trim() ? loadingMessage : 'Carregando...';
  beginViewTransition(currentViewLoadingMessage);
  setHeader();
  renderNav();
  try {
    const html = await loadProgrammingCalendarView();
    if (generation !== renderViewGeneration) return;
    document.getElementById('content').innerHTML = html;
  } catch (error) {
    if (generation !== renderViewGeneration) return;
    if (error.status === 401) return showLogin();
    renderViewLoadError(error);
  } finally {
    if (generation === renderViewGeneration) finishViewTransition();
  }
};

document.addEventListener('click', async (event) => {
  if (!(event.target instanceof Element)) return;
  const openWeek = event.target.closest('[data-pcal-open-week]');
  if (openWeek) {
    progCalState.weekScreenId = openWeek.dataset.pcalOpenWeek || '';
    progCalState.mode = 'week';
    await renderView();
    return;
  }
  const modeButton = event.target.closest('[data-prog-mode]');
  if (modeButton) { progCalState.mode = modeButton.dataset.progMode; await renderView(); return; }
  if (event.target.closest('[data-prog-fix-unassigned]')) {
    progCalState.mode = 'table';
    await renderView();
    document.querySelectorAll('[data-bulk-term][data-has-playlist="0"]').forEach((cb) => { cb.checked = true; });
    document.querySelector('[data-bulk-playlist-select]')?.focus();
    return;
  }
  const monthButton = event.target.closest('[data-prog-month]');
  if (monthButton) {
    const [y, m] = (progCalState.month || new Date().toISOString().slice(0, 7)).split('-').map(Number);
    const action = monthButton.dataset.progMonth;
    const target = action === 'today' ? new Date() : new Date(Date.UTC(y, m - 1 + (action === 'next' ? 1 : -1), 1));
    progCalState.month = action === 'today' ? new Date().toISOString().slice(0, 7) : target.toISOString().slice(0, 7);
    await renderView();
    return;
  }
  if (event.target.closest('[data-prog-apply]')) {
    document.querySelectorAll('[data-prog-filter]').forEach((el) => { progCalState[el.dataset.progFilter] = el.value.trim(); });
    await renderView();
    return;
  }
  if (event.target.closest('[data-bulk-select-all]')) {
    const boxes = [...document.querySelectorAll('[data-bulk-term]')];
    const allChecked = boxes.length > 0 && boxes.every((b) => b.checked);
    boxes.forEach((b) => { b.checked = !allChecked; });
    document.querySelector('[data-bulk-select-all]')?.setAttribute('aria-pressed', String(boxes.length > 0 && !allChecked));
    return;
  }
  if (event.target.closest('[data-bulk-apply-playlist]')) {
    const playlistId = document.querySelector('[data-bulk-playlist-select]')?.value || '';
    const terminalIds = [...document.querySelectorAll('[data-bulk-term]:checked')].map((b) => b.dataset.bulkTerm);
    if (!playlistId || !terminalIds.length) { toast(translateText('Selecione ao menos uma tela e uma playlist.'), true); return; }
    if (!confirm(translateText('Confirmar atribuição em lote de playlist para as telas selecionadas?'))) return;
    try {
      await request(commercialApiUrl('/api/org/fleet/bulk-assign-playlist'), {
        method: 'POST',
        body: JSON.stringify({ playlistId, terminalIds })
      });
      clearPreloadedRequestCache();
      toast(translateText('Playlist atribuída com sucesso às telas selecionadas.'));
      await renderView();
    } catch (err) { toast(err.message, true); }
  }
});

localizedText("Veja o que cada tela está exibindo e aplique uma playlist a várias telas de uma vez.", "See what each screen is showing and apply a playlist to several screens at once.", "Vea qué muestra cada pantalla y aplique una playlist a varias pantallas a la vez.");
localizedText("Sempre exibindo", "Always playing", "Siempre en emisión");
localizedText("Todos os dias", "Every day", "Todos los días");
localizedText("Ex.: Shopping Norte", "e.g. Northern Mall", "Ej.: Centro Comercial Norte");
localizedText("Ex.: 1.5", "e.g. 1.5", "Ej.: 1.5");

document.addEventListener('change', async (event) => {
  if (!(event.target instanceof Element)) return;
  if (event.target.matches('[data-bulk-term]')) {
    const boxes = [...document.querySelectorAll('[data-bulk-term]')];
    document.querySelector('[data-bulk-select-all]')?.setAttribute('aria-pressed', String(boxes.length > 0 && boxes.every((box) => box.checked)));
    return;
  }
  const select = event.target.closest('[data-prog-week-screen]');
  if (!select) return;
  progCalState.weekScreenId = select.value;
  await renderView();
});
localizedText("Mês", "Month", "Mes");
localizedText("Semana", "Week", "Semana");
localizedText("Tabela e ações em lote", "Table & bulk actions", "Tabla y acciones en lote");
localizedText("Hoje", "Today", "Hoy");
localizedText("Mês anterior", "Previous month", "Mes anterior");
localizedText("Próximo mês", "Next month", "Mes siguiente");
localizedText("Nenhuma campanha ativa ou agendada neste período.", "No active or scheduled campaign in this period.", "Ninguna campaña activa o programada en este período.");
localizedText("Faixas em que a playlist da tela está no ar.", "Time ranges when the screen's playlist is on air.", "Franjas en que la playlist de la pantalla está en emisión.");
localizedText("Há itens sem horário: a playlist toca o dia todo, e as faixas fortes mostram os itens com horário.", "Some items have no schedule: the playlist plays all day, and the strong bands show the scheduled items.", "Hay elementos sin horario: la playlist suena todo el día y las franjas fuertes muestran los elementos con horario.");
localizedText("Esta tela não tem playlist atribuída.", "This screen has no playlist assigned.", "Esta pantalla no tiene playlist asignada.");
localizedText("item(ns) com horário", "scheduled item(s)", "elemento(s) con horario");
localizedText("Telas com playlist", "Screens with playlist", "Pantallas con playlist");

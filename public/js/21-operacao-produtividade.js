/* Produtividade Operacional: Dayparting em Lote, Uso na Biblioteca e Prontidão da Frota (Onda 4) */
localizedText("Programar horário da playlist", "Schedule playlist window", "Programar horario de la playlist");
localizedText("Dayparting em lote", "Batch dayparting", "Dayparting por lotes");
localizedText("Aplica dias da semana, faixa horária e validade a todos os itens desta playlist (compatível offline no Android Player).", "Applies weekdays, time window, and validity dates to all items in this playlist (offline-compatible on Android Player).", "Aplica días de la semana, franja horaria y vigencia a todos los elementos de esta playlist (compatible sin conexión en Android Player).");
localizedText("Duração estimada do ciclo", "Estimated cycle duration", "Duración estimada del ciclo");
localizedText("itens agendados", "scheduled items", "elementos programados");
localizedText("expirados", "expired", "vencidos");
localizedText("Dias da semana", "Days of the week", "Días de la semana");
localizedText("Horário inicial", "Start time", "Hora de inicio");
localizedText("Horário final", "End time", "Hora de fin");
localizedText("Validade inicial (opcional)", "Valid from (optional)", "Vigencia inicial (opcional)");
localizedText("Validade final (opcional)", "Valid until (optional)", "Vigencia final (opcional)");
localizedText("Aplicar à playlist inteira", "Apply to entire playlist", "Aplicar a toda la playlist");
localizedText("Remover agendamento em lote", "Clear batch schedule", "Quitar programación por lotes");
localizedText("Programação aplicada a todos os itens da playlist.", "Schedule applied to all items in the playlist.", "Programación aplicada a todos los elementos de la playlist.");
localizedText("Agendamento em lote removido da playlist.", "Batch schedule cleared from playlist.", "Programación por lotes eliminada de la playlist.");
localizedText("Em uso", "In use", "En uso");
localizedText("Sem uso", "Unused", "Sin uso");
localizedText("Em 1 playlist", "In 1 playlist", "En 1 playlist");
localizedText("playlists", "playlists", "playlists");
localizedText("Template", "Template", "Plantilla");
localizedText("Prontidão da frota", "Fleet readiness", "Disponibilidad de la flota");
localizedText("Todas", "All", "Todas");
localizedText("Sem playlist", "No playlist", "Sin playlist");
localizedText("Nunca conectaram", "Never connected", "Nunca se conectaron");
localizedText("Seg", "Mon", "Lun");
localizedText("Ter", "Tue", "Mar");
localizedText("Qua", "Wed", "Mié");
localizedText("Qui", "Thu", "Jue");
localizedText("Sex", "Fri", "Vie");
localizedText("Sáb", "Sat", "Sáb");
localizedText("Dom", "Sun", "Dom");
localizedText("Checklist de implantação da empresa", "Company onboarding checklist", "Lista de verificación de implantación");
localizedText("Configurar identidade visual", "Configure brand identity", "Configurar identidad visual");
localizedText("Cadastrar equipe e usuários", "Add team & users", "Registrar equipo y usuarios");
localizedText("Alocar licenças de telas", "Allocate screen licenses", "Asignar licencias de pantallas");
localizedText("Vincular primeira tela", "Pair first screen", "Vincular primera pantalla");
localizedText("Enviar mídia ou criar template", "Upload media or create template", "Subir medios o crear plantilla");
localizedText("Publicar playlist em uma tela", "Publish playlist to a screen", "Publicar playlist en una pantalla");
localizedText("Concluído", "Done", "Completado");
localizedText("Abrir", "Open", "Abrir");

let opsMediaUsageFilter = 'all';
let opsFleetFilter = 'all';

function opsPlaylistSchedulePath(playlistId) {
  const targetOrg = (state.view === 'playlists' && state.playlistId ? playlistTargetOrg() : null) || state.organizationId;
  if (targetOrg) return `/api/organizations/${encodeURIComponent(targetOrg)}/playlists/${encodeURIComponent(playlistId)}/schedule-all`;
  return `/api/org/playlists/${encodeURIComponent(playlistId)}/schedule-all`;
}

function opsFormatCycleDuration(totalSeconds) {
  const s = Math.max(0, Math.round(Number(totalSeconds || 0)));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(rem).padStart(2, '0')}s`;
  if (m > 0) return `${m}m ${String(rem).padStart(2, '0')}s`;
  return `${rem}s`;
}

function openPlaylistBatchScheduleModal(playlistId) {
  const t = (text) => escapeHtml(translateText(text));
  const weekdays = [['mon', 'Seg'], ['tue', 'Ter'], ['wed', 'Qua'], ['thu', 'Qui'], ['fri', 'Sex'], ['sat', 'Sáb'], ['sun', 'Dom']];
  const dayBoxes = weekdays.map(([code, label]) => `<label class="ops-day-chip"><input type="checkbox" name="days" value="${code}" checked><span>${t(label)}</span></label>`).join('');
  const body = `<div class="ops-batch-schedule">
    <p class="muted">${t('Aplica dias da semana, faixa horária e validade a todos os itens desta playlist (compatível offline no Android Player).')}</p>
    <div class="field"><label>${t('Dias da semana')}</label><div class="ops-day-grid">${dayBoxes}</div></div>
    <div class="tpl-editor-row">
      <div class="field"><label>${t('Horário inicial')}</label><input type="time" name="startTime" value="08:00"></div>
      <div class="field"><label>${t('Horário final')}</label><input type="time" name="endTime" value="18:00"></div>
    </div>
    <div class="tpl-editor-row">
      <div class="field"><label>${t('Validade inicial (opcional)')}</label><input type="date" name="startDate"></div>
      <div class="field"><label>${t('Validade final (opcional)')}</label><input type="date" name="endDate"></div>
    </div>
    <button type="button" class="btn btn-ghost" data-ops-clear-batch-schedule="${escapeHtml(playlistId)}">${t('Remover agendamento em lote')}</button>
  </div>`;
  openModal(translateText('Programar horário da playlist'), body, translateText('Aplicar à playlist inteira'), async (form) => {
    const days = form.getAll('days').map(String);
    const payload = {
      enabled: true,
      days,
      startTime: String(form.get('startTime') || '').trim() || undefined,
      endTime: String(form.get('endTime') || '').trim() || undefined,
      startDate: String(form.get('startDate') || '').trim() || undefined,
      endDate: String(form.get('endDate') || '').trim() || undefined
    };
    await request(opsPlaylistSchedulePath(playlistId), { method: 'PUT', body: JSON.stringify(payload) });
    clearPreloadedRequestCache();
    toast(translateText('Programação aplicada a todos os itens da playlist.'));
  });
}

function enhancePlaylistEditorProductivity(root) {
  if (!root || state.view !== 'playlists' || !state.playlistId) return;
  const editor = root.querySelector('.playlist-editor');
  if (!editor || editor.querySelector('[data-ops-playlist-bar]')) return;

  const items = [...editor.querySelectorAll('[data-playlist-item]')];
  let totalSec = 0;
  items.forEach((el) => {
    const durInput = el.querySelector('input[type="number"]');
    const val = Number(durInput?.value || el.dataset.durationSeconds || 10);
    if (Number.isFinite(val) && val > 0) totalSec += val;
  });
  const scheduledCount = items.filter((el) => el.querySelector('.is-scheduled, [data-schedule-active="true"]')).length;
  const t = (text) => escapeHtml(translateText(text));
  const bar = document.createElement('div');
  bar.className = 'ops-prod-bar';
  bar.dataset.opsPlaylistBar = 'true';
  bar.innerHTML = `<div class="ops-prod-stats">
      <span class="ops-stat-pill">${icon('clock')}<strong>${t('Duração estimada do ciclo')}:</strong> ${escapeHtml(opsFormatCycleDuration(totalSec))}</span>
      ${scheduledCount > 0 ? `<span class="ops-stat-pill">${scheduledCount} ${t('itens agendados')}</span>` : ''}
    </div>
    <button type="button" class="btn btn-secondary" data-ops-open-batch-schedule="${escapeHtml(state.playlistId)}">${icon('clock')}${t('Programar horário da playlist')}</button>`;
  editor.prepend(bar);
}

async function enhanceLibraryProductivity(root) {
  if (!root || state.view !== 'contents' || state.contentSection !== 'files') return;
  const grid = root.querySelector('.media-library-grid');
  if (!grid || root.querySelector('[data-ops-media-filter-bar]')) return;
  const t = (text) => escapeHtml(translateText(text));

  const bar = document.createElement('div');
  bar.className = 'ops-filter-bar';
  bar.dataset.opsMediaFilterBar = 'true';
  const filters = [['all', 'Todos'], ['in-use', 'Em uso'], ['unused', 'Sem uso'], ['templates', 'Templates']];
  bar.innerHTML = filters.map(([key, label]) => `<button type="button" class="btn ${opsMediaUsageFilter === key ? 'btn-primary' : 'btn-ghost'} ops-chip-btn" data-ops-media-filter="${key}" aria-pressed="${opsMediaUsageFilter === key}">${t(label)}</button>`).join('');
  grid.parentElement?.insertBefore(bar, grid);

  try {
    const targetOrg = state.organizationId || (state.user?.role === 'SUPER_ADMIN' ? state.platformAdminOrganizationId : null);
    const url = targetOrg ? `/api/organizations/${encodeURIComponent(targetOrg)}/media?includeFolders=1` : (state.user?.role === 'SUPER_ADMIN' ? '/api/admin/media?includeFolders=1' : '/api/org/media?includeFolders=1');
    const data = await requestCached(url);
    const byId = new Map((data.assets || []).map((a) => [a.id, a]));
    grid.querySelectorAll('.media-library-card').forEach((card) => {
      const id = card.dataset.assetId || card.dataset.mediaId || card.querySelector('[data-id]')?.dataset.id;
      const meta = id ? byId.get(id) : null;
      if (!meta) return;
      const count = Number(meta.playlist_count || meta.playlist_references || 0);
      const isTpl = Number(meta.is_template || 0) === 1;
      card.dataset.opsUsage = count > 0 ? 'in-use' : 'unused';
      card.dataset.opsTemplate = isTpl ? '1' : '0';
      const body = card.querySelector('.media-library-card-body');
      if (body && !body.querySelector('.ops-media-badges')) {
        const badgeRow = document.createElement('div');
        badgeRow.className = 'ops-media-badges';
        const usageText = count === 1 ? translateText('Em 1 playlist') : (count > 1 ? `${count} ${translateText('playlists')}` : translateText('Sem uso'));
        badgeRow.innerHTML = `<span class="ops-mini-badge ${count > 0 ? 'is-active' : ''}">${escapeHtml(usageText)}</span>${isTpl ? `<span class="ops-mini-badge is-tpl">${t('Template')}</span>` : ''}`;
        body.appendChild(badgeRow);
      }
    });
    applyOpsMediaFilter(root);
  } catch (_) {}
}

function applyOpsMediaFilter(root) {
  const scope = root || document.getElementById('content');
  if (!scope) return;
  scope.querySelectorAll('[data-ops-media-filter]').forEach((btn) => {
    const active = btn.dataset.opsMediaFilter === opsMediaUsageFilter;
    btn.classList.toggle('btn-primary', active);
    btn.classList.toggle('btn-ghost', !active);
    btn.setAttribute('aria-pressed', String(active));
  });
  scope.querySelectorAll('.media-library-card').forEach((card) => {
    if (opsMediaUsageFilter === 'all') { card.hidden = false; return; }
    if (opsMediaUsageFilter === 'in-use') { card.hidden = card.dataset.opsUsage !== 'in-use'; return; }
    if (opsMediaUsageFilter === 'unused') { card.hidden = card.dataset.opsUsage !== 'unused'; return; }
    if (opsMediaUsageFilter === 'templates') { card.hidden = card.dataset.opsTemplate !== '1'; }
  });
}

async function enhanceFleetScreensProductivity(root) {
  if (!root || state.view !== 'terminals') return;
  const table = root.querySelector('.terminal-table, table');
  if (!table || root.querySelector('[data-ops-fleet-bar]')) return;
  const t = (text) => escapeHtml(translateText(text));
  const panel = table.closest('.panel') || root;

  try {
    const admin = state.user?.role === 'SUPER_ADMIN';
    const orgFilter = state.organizationId || state.platformAdminOrganizationId || '';
    const url = admin ? `/api/admin/fleet/summary${orgFilter ? `?organizationId=${encodeURIComponent(orgFilter)}` : ''}` : '/api/org/fleet/summary';
    const data = await requestCached(url);
    if (!root.isConnected || root.querySelector('[data-ops-fleet-bar]')) return;
    const s = data.summary || {};
    const byId = new Map((data.screens || []).map((item) => [item.id, item]));

    const bar = document.createElement('div');
    bar.className = 'ops-fleet-bar';
    bar.dataset.opsFleetBar = 'true';
    const pills = [
      ['all', `${translateText('Todas')} (${Number(s.total_screens || 0)})`],
      ['online', `Online (${Number(s.online_screens || 0)})`],
      ['offline', `Offline (${Number(s.offline_screens || 0)})`],
      ['no-playlist', `${translateText('Sem playlist')} (${Number(s.without_playlist || 0)})`]
    ];
    bar.innerHTML = `<div class="ops-filter-bar">${pills.map(([key, label]) => `<button type="button" class="btn ${opsFleetFilter === key ? 'btn-primary' : 'btn-ghost'} ops-chip-btn" data-ops-fleet-filter="${key}" aria-pressed="${opsFleetFilter === key}">${escapeHtml(label)}</button>`).join('')}</div>
      ${Number(s.never_connected || 0) > 0 ? `<small class="muted">${Number(s.never_connected)} ${t('Nunca conectaram')}</small>` : ''}`;
    panel.insertBefore(bar, panel.querySelector('.table-wrap') || table);

    table.querySelectorAll('tbody tr[data-terminal-id]').forEach((tr) => {
      const info = byId.get(tr.dataset.terminalId);
      if (!info) return;
      tr.dataset.opsOnline = info.is_online ? '1' : '0';
      tr.dataset.opsHasPlaylist = info.has_playlist ? '1' : '0';
      if (info.app_version && !tr.querySelector('.ops-app-ver')) {
        const firstTd = tr.querySelector('td');
        if (firstTd) firstTd.insertAdjacentHTML('beforeend', ` <span class="ops-mini-badge ops-app-ver">v${escapeHtml(info.app_version)}</span>`);
      }
    });
    applyOpsFleetFilter(root);
  } catch (_) {}
}

function applyOpsFleetFilter(root) {
  const scope = root || document.getElementById('content');
  if (!scope) return;
  scope.querySelectorAll('[data-ops-fleet-filter]').forEach((btn) => {
    const active = btn.dataset.opsFleetFilter === opsFleetFilter;
    btn.classList.toggle('btn-primary', active);
    btn.classList.toggle('btn-ghost', !active);
    btn.setAttribute('aria-pressed', String(active));
  });
  const selectedStatus = document.querySelector('[data-terminal-filter].is-selected')?.dataset.terminalFilter || 'ALL';
  if (typeof applyTerminalFilter === 'function') {
    applyTerminalFilter(selectedStatus);
    return;
  }
  scope.querySelectorAll('tbody tr[data-terminal-id]').forEach((tr) => {
    if (opsFleetFilter === 'all') { tr.hidden = false; return; }
    if (opsFleetFilter === 'online') { tr.hidden = tr.dataset.opsOnline !== '1'; return; }
    if (opsFleetFilter === 'offline') { tr.hidden = tr.dataset.opsOnline !== '0'; return; }
    if (opsFleetFilter === 'no-playlist') { tr.hidden = tr.dataset.opsHasPlaylist !== '0'; }
  });
}

async function enhanceDashboardOnboardingChecklist(root) {
  if (!root || state.view !== 'overview' || state.user?.commercialProfile) return;
  const slot = root.querySelector('[data-dashboard-onboarding-slot]');
  if (!slot || slot.dataset.loading || slot.dataset.loaded) return;
  const orgId = state.organizationId || state.user?.organizationId;
  if (!orgId) return;
  slot.dataset.loading = 'true';
  const t = (text) => escapeHtml(translateText(text));
  try {
    const data = await requestCached(`/api/org/onboarding/status?organizationId=${encodeURIComponent(orgId)}`);
    if (!slot.isConnected || state.view !== 'overview' || !data?.steps?.length) return;
    const steps = data.steps.slice();
    const screenIndex = steps.findIndex((step) => step.key === 'screens');
    steps.splice(screenIndex < 0 ? steps.length : screenIndex + 1, 0, {
      key: 'connected', label: 'Conecte a tela ao TecPlay',
      done: Number(slot.dataset.onlineTerminals) > 0, view: 'terminals'
    });
    const publishedIndex = steps.findIndex((step) => step.key === 'published');
    steps.splice(publishedIndex < 0 ? steps.length : publishedIndex, 0, {
      key: 'playlist', label: 'Crie sua primeira playlist',
      done: Number(slot.dataset.playlists) > 0, view: 'playlists'
    });
    const completed = steps.filter((step) => step.done).length;
    const card = document.createElement('section');
    card.className = 'panel dashboard-setup-panel';
    card.dataset.opsOnboardingCard = 'true';
    card.setAttribute('aria-labelledby', 'dashboard-setup-title');
    card.innerHTML = `<div class="dashboard-setup-heading"><div>
      <p class="eyebrow">${t('PRIMEIROS PASSOS')}</p>
      <h3 id="dashboard-setup-title">${t('Checklist de implantação da empresa')}</h3>
      <small>${t('Conclua estas etapas para começar a exibir conteúdo.')}</small>
    </div><span class="dashboard-setup-progress" aria-label="${completed}/${steps.length}">${completed}/${steps.length}</span></div>
    <ol class="dashboard-setup-steps">${steps.map((step, index) => `<li class="dashboard-setup-step ${step.done ? 'is-complete' : ''}">
      <span class="dashboard-setup-number" aria-hidden="true">${step.done ? icon('check') : index + 1}</span>
      <span class="dashboard-setup-label">${t(step.label)}</span>
      ${step.done ? `<span class="dashboard-setup-status">${t('Concluído')}</span>` :
        `<button type="button" class="btn btn-ghost" data-ops-goto-view="${escapeHtml(step.view)}"${step.key === 'playlist' ? ' data-open-new-playlist' : ''}>${t('Abrir')}</button>`}
    </li>`).join('')}</ol>`;
    slot.dataset.loaded = 'true';
    slot.replaceChildren(card);
  } catch (_) {
    // A failed readiness request must not remove the basic operational guidance.
    if (slot.isConnected) {
      slot.dataset.loaded = 'true';
      slot.innerHTML = `<section class="panel dashboard-setup-panel"><div class="dashboard-setup-heading"><h3>${t('PRIMEIROS PASSOS')}</h3></div>
        <div class="dashboard-setup-steps"><button class="btn btn-ghost" data-view="playlists" data-open-new-playlist>${t('Criar playlist')}</button>
        <button class="btn btn-ghost" data-view="terminals">${t('Ver telas')}</button></div></section>`;
    }
  } finally { delete slot.dataset.loading; }
}

new MutationObserver(() => {
  const root = document.getElementById('content');
  if (!root || !state.user) return;
  enhancePlaylistEditorProductivity(root);
  void enhanceLibraryProductivity(root);
  void enhanceFleetScreensProductivity(root);
  void enhanceDashboardOnboardingChecklist(root);
}).observe(document.getElementById('content'), { childList: true, subtree: true });

document.addEventListener('click', async (event) => {
  if (!(event.target instanceof Element)) return;
  const openBatch = event.target.closest('[data-ops-open-batch-schedule]');
  if (openBatch) {
    openPlaylistBatchScheduleModal(openBatch.dataset.opsOpenBatchSchedule);
    return;
  }
  const clearBatch = event.target.closest('[data-ops-clear-batch-schedule]');
  if (clearBatch) {
    try {
      await request(opsPlaylistSchedulePath(clearBatch.dataset.opsClearBatchSchedule), { method: 'DELETE' });
      document.getElementById('modalRoot')?.replaceChildren();
      clearPreloadedRequestCache();
      toast(translateText('Agendamento em lote removido da playlist.'));
      await renderView();
    } catch (error) { toast(error.message, true); }
    return;
  }
  const gotoView = event.target.closest('[data-ops-goto-view]');
  if (gotoView) {
    state.view = gotoView.dataset.opsGotoView;
    await renderView();
    return;
  }
  const mediaFilter = event.target.closest('[data-ops-media-filter]');
  if (mediaFilter) {
    opsMediaUsageFilter = mediaFilter.dataset.opsMediaFilter || 'all';
    applyOpsMediaFilter(document.getElementById('content'));
    return;
  }
  const fleetFilter = event.target.closest('[data-ops-fleet-filter]');
  if (fleetFilter) {
    opsFleetFilter = fleetFilter.dataset.opsFleetFilter || 'all';
    applyOpsFleetFilter(document.getElementById('content'));
  }
});

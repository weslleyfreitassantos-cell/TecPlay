/* Campanhas Power BI (Biblioteca e Playlists): a empresa cadastra links de incorporação do Power BI
   como conteúdos/campanhas exibíveis e vincula diretamente às playlists. */
localizedText("Power BI", "Power BI", "Power BI");
localizedText("https://app.powerbi.com/view?r=…", "https://app.powerbi.com/view?r=…", "https://app.powerbi.com/view?r=…");
localizedText("Cadastre links do Power BI como campanhas de conteúdo e vincule às suas playlists.", "Register Power BI links as content campaigns and attach them to your playlists.", "Registre enlaces de Power BI como campañas de contenido y vincúlelos a sus playlists.");
localizedText("Adicionar campanha", "Add campaign", "Agregar campaña");
localizedText("Editar campanha Power BI", "Edit Power BI campaign", "Editar campaña de Power BI");
localizedText("Nome da campanha", "Campaign name", "Nombre de la campaña");
localizedText("Link ou código de incorporação", "Embed link or code", "Enlace o código de incrustación");
localizedText("Descrição (opcional)", "Description (optional)", "Descripción (opcional)");
localizedText("Abrir no Power BI", "Open in Power BI", "Abrir en Power BI");
localizedText("Tela cheia", "Full screen", "Pantalla completa");
localizedText("Campanha Power BI adicionada.", "Power BI campaign added.", "Campaña de Power BI agregada.");
localizedText("Campanha Power BI atualizada.", "Power BI campaign updated.", "Campaña de Power BI actualizada.");
localizedText("Campanha Power BI removida.", "Power BI campaign removed.", "Campaña de Power BI eliminada.");
localizedText("Remover esta campanha Power BI do TecPlay? O painel continua existindo no Power BI.", "Remove this Power BI campaign from TecPlay? The dashboard still exists in Power BI.", "¿Quitar esta campaña de Power BI de TecPlay? El panel sigue existiendo en Power BI.");
localizedText("Nenhuma campanha Power BI cadastrada", "No Power BI campaigns yet", "No hay campañas de Power BI registradas");
localizedText("Como pegar o link no Power BI", "How to get the link in Power BI", "Cómo obtener el enlace en Power BI");
localizedText("No relatório publicado, abra Arquivo → Incorporar relatório.", "In the published report, open File → Embed report.", "En el informe publicado, abra Archivo → Insertar informe.");
localizedText("\"Publicar na Web (público)\": qualquer pessoa com o link vê os dados. Use só com dados que podem ser públicos.", "\"Publish to web (public)\": anyone with the link sees the data. Use only with data that can be public.", "\"Publicar en la web (público)\": cualquiera con el enlace ve los datos. Úselo solo con datos que puedan ser públicos.");
localizedText("\"Site ou portal\" (seguro): quem assiste precisa entrar com a conta Microsoft que tem acesso ao relatório.", "\"Website or portal\" (secure): viewers must sign in with the Microsoft account that has access to the report.", "\"Sitio web o portal\" (seguro): quien lo ve debe iniciar sesión con la cuenta Microsoft con acceso al informe.");
localizedText("Cole aqui o link ou o código <iframe> que o Power BI mostrar.", "Paste the link or the <iframe> code that Power BI shows.", "Pegue aquí el enlace o el código <iframe> que muestre Power BI.");
localizedText("Este link abre o relatório completo do Power BI e não pode ser exibido dentro de outro site.", "This link opens the full Power BI report and cannot be displayed inside another site.", "Este enlace abre el informe completo de Power BI y no se puede mostrar dentro de otro sitio.");
localizedText("Para ver aqui dentro, gere um link em Arquivo → Incorporar relatório.", "To view it here, generate a link in File → Embed report.", "Para verlo aquí dentro, genere un enlace en Archivo → Insertar informe.");
localizedText("Se pedir login, entre com a conta Microsoft que tem acesso ao relatório. Se ficar em branco, abra no Power BI.", "If it asks you to sign in, use the Microsoft account with access to the report. If it stays blank, open it in Power BI.", "Si pide iniciar sesión, use la cuenta Microsoft con acceso al informe. Si queda en blanco, ábralo en Power BI.");
localizedText("Somente o administrador da empresa cadastra campanhas do Power BI.", "Only the company administrator can add Power BI campaigns.", "Solo el administrador de la empresa agrega campañas de Power BI.");
localizedText("Campanhas de Power BI disponíveis para vincular a esta playlist.", "Power BI campaigns available to attach to this playlist.", "Campañas de Power BI disponibles para vincular a esta playlist.");
localizedText("Adicionar à playlist", "Add to playlist", "Agregar a la playlist");
localizedText("Remover da playlist", "Remove from playlist", "Quitar de la playlist");
localizedText("Duração na tela (segundos)", "Screen duration (seconds)", "Duración en pantalla (segundos)");
localizedText("Campanha Power BI adicionada à playlist.", "Power BI campaign added to playlist.", "Campaña de Power BI agregada a la playlist.");
localizedText("Campanha Power BI removida da playlist.", "Power BI campaign removed from playlist.", "Campaña de Power BI quitada de la playlist.");
localizedText("Na playlist", "In playlist", "En la playlist");

let powerbiUiState = { selectedId: '' };
let powerbiReportsCache = [];

function powerbiApi(path, extra = {}) { return commercialApiUrl(`/api/org/powerbi/reports${path || ''}`, extra); }

async function loadPowerBiView() {
  const t = (text) => escapeHtml(translateText(text));
  const data = await request(powerbiApi());
  const reports = data.reports || [];
  powerbiReportsCache = reports;
  const canManage = Boolean(data.can_manage);
  if (!reports.some((r) => r.id === powerbiUiState.selectedId)) powerbiUiState.selectedId = reports[0]?.id || '';
  const current = reports.find((r) => r.id === powerbiUiState.selectedId) || null;

  const addButton = canManage && reports.length ? `<button type="button" class="btn btn-primary" data-pbi-add>${icon('plus')}${t('Adicionar campanha')}</button>` : '';
  const header = `<div class="view-header"><div><h2>${t('Power BI')}</h2><p>${t('Cadastre links do Power BI como campanhas de conteúdo e vincule às suas playlists.')}</p></div><div class="actions">${addButton}</div></div>`;

  const howTo = `<div class="pbi-howto"><h4>${t('Como pegar o link no Power BI')}</h4><ol>
      <li>${t('No relatório publicado, abra Arquivo → Incorporar relatório.')}</li>
      <li>${t('"Publicar na Web (público)": qualquer pessoa com o link vê os dados. Use só com dados que podem ser públicos.')}</li>
      <li>${t('"Site ou portal" (seguro): quem assiste precisa entrar com a conta Microsoft que tem acesso ao relatório.')}</li>
      <li>${t('Cole aqui o link ou o código <iframe> que o Power BI mostrar.')}</li></ol></div>`;

  if (!reports.length) {
    return `${header}<section class="panel pbi-empty"><span class="pbi-empty-icon" aria-hidden="true">${icon('chart')}</span>
      <h3>${t('Nenhuma campanha Power BI cadastrada')}</h3>
      ${canManage ? `<button type="button" class="btn btn-primary" data-pbi-add>${icon('plus')}${t('Adicionar campanha')}</button>` : `<p class="muted">${t('Somente o administrador da empresa cadastra campanhas do Power BI.')}</p>`}
      ${howTo}</section>`;
  }

  const tabs = reports.map((r) => `<button type="button" class="pbi-tab${r.id === current?.id ? ' is-active' : ''}" data-pbi-select="${escapeHtml(r.id)}" aria-pressed="${r.id === current?.id}">${escapeHtml(r.name)}${r.playlist_count ? ` (${r.playlist_count})` : ''}</button>`).join('');
  const viewer = current.embeddable
    ? `<div class="pbi-frame-wrap"><iframe class="pbi-frame" data-pbi-frame src="${escapeHtml(current.url)}" title="${escapeHtml(current.name)}" loading="lazy" allowfullscreen referrerpolicy="no-referrer-when-downgrade" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms"></iframe></div><p class="muted pbi-hint">${t('Se pedir login, entre com a conta Microsoft que tem acesso ao relatório. Se ficar em branco, abra no Power BI.')}</p>`
    : `<div class="pbi-linkonly"><p><strong>${t('Este link abre o relatório completo do Power BI e não pode ser exibido dentro de outro site.')}</strong></p><p class="muted">${t('Para ver aqui dentro, gere um link em Arquivo → Incorporar relatório.')}</p></div>`;
  return `${header}<section class="panel pbi-panel">
    <div class="pbi-tabs" role="group" aria-label="${t('Power BI')}">${tabs}</div>
    <div class="pbi-toolbar"><div class="pbi-title"><h3>${escapeHtml(current.name)}</h3>${current.description ? `<small class="muted">${escapeHtml(current.description)}</small>` : ''}<small class="muted">${escapeHtml(countLabel(current.playlist_count || 0, 'playlist vinculada', 'playlists vinculadas'))}</small></div>
      <div class="actions">
        <button type="button" class="btn btn-primary" data-pbi-attach-modal="${escapeHtml(current.id)}">${icon('playlists')}${t('Adicionar à playlist')}</button>
        ${current.embeddable ? `<button type="button" class="btn btn-ghost" data-pbi-fullscreen>${t('Tela cheia')}</button>` : ''}
        <a class="btn btn-secondary" href="${escapeHtml(current.url)}" target="_blank" rel="noopener noreferrer">${t('Abrir no Power BI')}</a>
        ${canManage ? `<button type="button" class="btn btn-ghost icon-btn" data-pbi-edit="${escapeHtml(current.id)}" title="${t('Editar campanha Power BI')}" aria-label="${t('Editar campanha Power BI')}">${icon('edit')}</button><button type="button" class="btn btn-ghost icon-btn" data-pbi-delete="${escapeHtml(current.id)}" title="${t('Excluir')}" aria-label="${t('Excluir')} ${escapeHtml(current.name)}">${icon('trash')}</button>` : ''}
      </div></div>
    ${viewer}</section>`;
}

async function populatePowerBiPlaylistSource() {
  const slot = document.querySelector('[data-powerbi-playlist-source]');
  if (!slot || !state.playlistId) return;
  const t = (text) => escapeHtml(translateText(text));
  try {
    const data = await request(powerbiApi('', { playlistId: state.playlistId }));
    if (!slot.isConnected) return;
    const reports = data.reports || [];
    powerbiReportsCache = reports;
    if (!reports.length) {
      slot.innerHTML = `<div class="empty">${t('Nenhuma campanha Power BI cadastrada')}</div>`;
      return;
    }
    slot.innerHTML = `<div class="pbi-playlist-list">${reports.map((r) => `<article class="pbi-playlist-item">
      <div class="pbi-playlist-info">
        <strong>${escapeHtml(r.name)}</strong>
        ${r.description ? `<small class="muted">${escapeHtml(r.description)}</small>` : ''}
        <small class="muted">${r.attached ? `<span class="ops-mini-badge is-active">${t('Na playlist')}</span>` : escapeHtml(countLabel(r.playlist_count || 0, 'playlist', 'playlists'))}</small>
      </div>
      <div class="actions">
        ${r.attached
          ? `<button type="button" class="btn btn-ghost ops-chip-btn" data-pbi-detach-pl="${escapeHtml(r.id)}">${t('Remover da playlist')}</button>`
          : `<button type="button" class="btn btn-primary ops-chip-btn" data-pbi-attach-pl="${escapeHtml(r.id)}">${icon('plus')}${t('Adicionar à playlist')}</button>`}
      </div>
    </article>`).join('')}</div>`;
  } catch (err) {
    if (slot.isConnected) slot.innerHTML = `<div class="empty">${escapeHtml(err.message || translateText('Erro ao carregar.'))}</div>`;
  }
}

async function openPowerBiAttachModal(reportId) {
  const t = (text) => escapeHtml(translateText(text));
  const report = powerbiReportsCache.find((r) => r.id === reportId);
  const plEndpoint = state.user?.role === 'SUPER_ADMIN' ? `/api/admin/playlists${commercialOrgQuery() ? `?${commercialOrgQuery()}` : ''}` : '/api/org/playlists';
  const plRes = await request(plEndpoint).catch(() => ({ playlists: [] }));
  const playlists = plRes.playlists || [];
  if (!playlists.length) {
    toast(translateText('Crie uma playlist primeiro para vincular esta campanha.'), true);
    return;
  }
  const body = `<div class="comm-modal-form">
    <div class="field"><label>Playlist</label><select name="playlistId" required>${playlists.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`).join('')}</select></div>
    <div class="field"><label>${t('Duração na tela (segundos)')}</label><input type="number" name="durationSeconds" min="5" max="3600" value="30" required></div>
  </div>`;
  openModal(`${translateText('Adicionar à playlist')} — ${report?.name || 'Power BI'}`, body, translateText('Salvar'), async (form) => {
    await request(powerbiApi(`/${encodeURIComponent(reportId)}/playlists`), {
      method: 'POST',
      body: JSON.stringify({ playlistId: String(form.get('playlistId') || ''), durationSeconds: Number(form.get('durationSeconds') || 30) })
    });
    toast(translateText('Campanha Power BI adicionada à playlist.'));
  });
}

function powerbiReportModal(report) {
  const t = (text) => escapeHtml(translateText(text));
  const isEdit = Boolean(report);
  const body = `<div class="comm-modal-form">
    <div class="field"><label>${t('Nome da campanha')}</label><input name="name" required maxlength="120" value="${escapeHtml(report?.name || '')}"></div>
    <div class="field"><label>${t('Link ou código de incorporação')}</label><textarea name="url" rows="3" ${isEdit ? '' : 'required'} placeholder="https://app.powerbi.com/view?r=…">${escapeHtml(isEdit ? report.url : '')}</textarea><small class="muted-copy">${t('Cole aqui o link ou o código <iframe> que o Power BI mostrar.')}</small></div>
    <div class="field"><label>${t('Descrição (opcional)')}</label><input name="description" maxlength="300" value="${escapeHtml(report?.description || '')}"></div>
    <details class="pbi-howto-details"><summary>${t('Como pegar o link no Power BI')}</summary><ol><li>${t('No relatório publicado, abra Arquivo → Incorporar relatório.')}</li><li>${t('"Publicar na Web (público)": qualquer pessoa com o link vê os dados. Use só com dados que podem ser públicos.')}</li><li>${t('"Site ou portal" (seguro): quem assiste precisa entrar com a conta Microsoft que tem acesso ao relatório.')}</li></ol></details>
  </div>`;
  openModal(translateText(isEdit ? 'Editar campanha Power BI' : 'Adicionar campanha'), body, translateText('Salvar'), async (form) => {
    const payload = { name: String(form.get('name') || '').trim(), description: String(form.get('description') || '').trim(), url: String(form.get('url') || '').trim() };
    const result = await request(powerbiApi(isEdit ? `/${encodeURIComponent(report.id)}` : ''), { method: isEdit ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
    if (result.report?.id) powerbiUiState.selectedId = result.report.id;
    toast(translateText(isEdit ? 'Campanha Power BI atualizada.' : 'Campanha Power BI adicionada.'));
  });
}

// Power BI fica em Operação -> Biblioteca (como campanha/conteúdo) e no Editor de Playlists, NUNCA em Relatórios.
const powerbiBaseRenderView = renderView;
renderView = async function renderViewWithPowerBi(requestedGeneration, loadingMessage) {
  if (state.view === 'powerbi') {
    state.view = 'contents';
    state.contentSection = 'powerbi';
  }
  if (state.view === 'contents' && state.contentSection === 'powerbi') {
    const generation = Number.isSafeInteger(requestedGeneration) ? requestedGeneration : ++renderViewQueueVersion;
    if (generation !== renderViewQueueVersion) return;
    renderViewGeneration = generation;
    activeRenderGeneration = generation;
    currentViewLoadingMessage = typeof loadingMessage === 'string' && loadingMessage.trim() ? loadingMessage : 'Carregando...';
    beginViewTransition(currentViewLoadingMessage);
    setHeader();
    renderNav();
    try {
      const html = await loadPowerBiView();
      if (generation !== renderViewGeneration) return;
      document.getElementById('content').innerHTML = `${typeof contentsSourceTabsMarkup === 'function' ? contentsSourceTabsMarkup() : ''}${html}`;
    } catch (error) {
      if (generation !== renderViewGeneration) return;
      if (error.status === 401) return showLogin();
      renderViewLoadError(error);
    } finally {
      if (generation === renderViewGeneration) finishViewTransition();
    }
    return;
  }
  const result = await powerbiBaseRenderView(requestedGeneration, loadingMessage);
  if (state.view === 'playlists' && state.playlistId && state.playlistLibrarySource === 'powerbi') {
    void populatePowerBiPlaylistSource();
  }
  return result;
};

document.addEventListener('click', async (event) => {
  if (!(event.target instanceof Element)) return;
  if (event.target.closest('[data-pbi-add]')) { powerbiReportModal(null); return; }
  const edit = event.target.closest('[data-pbi-edit]');
  if (edit) { powerbiReportModal(powerbiReportsCache.find((r) => r.id === edit.dataset.pbiEdit) || null); return; }
  const select = event.target.closest('[data-pbi-select]');
  if (select) { powerbiUiState.selectedId = select.dataset.pbiSelect; await renderView(); return; }
  const attachModal = event.target.closest('[data-pbi-attach-modal]');
  if (attachModal) { await openPowerBiAttachModal(attachModal.dataset.pbiAttachModal); return; }
  const attachPl = event.target.closest('[data-pbi-attach-pl]');
  if (attachPl && state.playlistId) {
    try {
      await request(powerbiApi(`/${encodeURIComponent(attachPl.dataset.pbiAttachPl)}/playlists`), {
        method: 'POST',
        body: JSON.stringify({ playlistId: state.playlistId, durationSeconds: 30 })
      });
      toast(translateText('Campanha Power BI adicionada à playlist.'));
      await renderView();
    } catch (err) { toast(err.message, true); }
    return;
  }
  const detachPl = event.target.closest('[data-pbi-detach-pl]');
  if (detachPl && state.playlistId) {
    try {
      await request(powerbiApi(`/${encodeURIComponent(detachPl.dataset.pbiDetachPl)}/playlists/${encodeURIComponent(state.playlistId)}`), { method: 'DELETE' });
      toast(translateText('Campanha Power BI removida da playlist.'));
      await renderView();
    } catch (err) { toast(err.message, true); }
    return;
  }
  if (event.target.closest('[data-pbi-fullscreen]')) {
    const frame = document.querySelector('[data-pbi-frame]');
    if (frame?.requestFullscreen) frame.requestFullscreen().catch(() => {});
    return;
  }
  const del = event.target.closest('[data-pbi-delete]');
  if (del) {
    if (!window.confirm(translateText('Remover esta campanha Power BI do TecPlay? O painel continua existindo no Power BI.'))) return;
    try {
      await request(powerbiApi(`/${encodeURIComponent(del.dataset.pbiDelete)}`), { method: 'DELETE' });
      toast(translateText('Campanha Power BI removida.'));
      powerbiUiState.selectedId = '';
      await renderView();
    } catch (error) { toast(error.message, true); }
  }
});

/* Mensagens de validação do servidor que o painel mostra ao usuário (códigos POWERBI_*). */
localizedText("Cole um link válido do Power BI (https://app.powerbi.com/...).", "Paste a valid Power BI link (https://app.powerbi.com/...).", "Pegue un enlace válido de Power BI (https://app.powerbi.com/...).");
localizedText("Use um link https do Power BI, sem usuário e senha.", "Use an https Power BI link, without username and password.", "Use un enlace https de Power BI, sin usuario ni contraseña.");
localizedText("O endereço precisa ser do Power BI (app.powerbi.com ou app.fabric.microsoft.com).", "The address must be from Power BI (app.powerbi.com or app.fabric.microsoft.com).", "La dirección debe ser de Power BI (app.powerbi.com o app.fabric.microsoft.com).");
localizedText("O link é longo demais.", "The link is too long.", "El enlace es demasiado largo.");
localizedText("Informe o nome do relatório.", "Enter the report name.", "Indique el nombre del informe.");
localizedText("Somente o administrador da empresa cadastra relatórios do Power BI.", "Only the company administrator can add Power BI reports.", "Solo el administrador de la empresa agrega informes de Power BI.");
localizedText("Somente o administrador da empresa remove relatórios do Power BI.", "Only the company administrator can remove Power BI reports.", "Solo el administrador de la empresa elimina informes de Power BI.");
localizedText("Relatório não encontrado.", "Report not found.", "Informe no encontrado.");
localizedText("Limite de 30 relatórios por empresa.", "Limit of 30 reports per company.", "Límite de 30 informes por empresa.");
localizedText("Crie uma playlist primeiro para vincular esta campanha.", "Create a playlist first to attach this campaign.", "Cree una playlist primero para vincular esta campaña.");
localizedText("playlist vinculada", "linked playlist", "playlist vinculada");
localizedText("playlists vinculadas", "linked playlists", "playlists vinculadas");
localizedText("Erro ao carregar.", "Failed to load.", "Error al cargar.");

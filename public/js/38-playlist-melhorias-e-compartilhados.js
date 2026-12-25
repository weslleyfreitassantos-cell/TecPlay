// Melhorias da área periférica da playlist + edição inteligente de itens + Compartilhados pelo Super Admin (somente leitura)
(function initPlaylistEnhancementsAndSharedContents() {
  localizedText('Templates prontos da empresa para adicionar à playlist.', 'Company templates ready to add to the playlist.', 'Plantillas listas de la empresa para agregar a la lista.');
  localizedText('Novo template', 'New template', 'Nueva plantilla');
  localizedText('Compartilhados', 'Shared', 'Compartidos');
  localizedText('Conteúdos liberados pela plataforma (somente leitura).', 'Platform-shared content (read-only).', 'Contenidos compartidos por la plataforma (solo lectura).');
  localizedText('Compartilhar', 'Share', 'Compartir');
  localizedText('Compartilhar conteúdo', 'Share content', 'Compartir contenido');
  localizedText('Conteúdos compartilhados pela plataforma', 'Platform shared content', 'Contenidos compartidos por la plataforma');
  localizedText('Somente leitura · Plataforma', 'Read-only · Platform', 'Solo lectura · Plataforma');
  localizedText('Todas as empresas', 'All companies', 'Todas las empresas');
  localizedText('Empresa específica', 'Specific company', 'Empresa específica');
  localizedText('Com validação', 'Requires validation', 'Con validación');
  localizedText('Uso direto', 'Direct use', 'Uso directo');
  localizedText('Colocar na playlist', 'Add to playlist', 'Poner en lista');
  localizedText('Solicitar validação', 'Request validation', 'Solicitar validación');
  localizedText('Aguardando validação', 'Pending validation', 'Esperando validación');
  localizedText('Solicitações pendentes de validação', 'Pending validation requests', 'Solicitudes pendientes de validación');
  localizedText('Aprovar', 'Approve', 'Aprobar');
  localizedText('Recusar', 'Reject', 'Rechazar');
  localizedText('Arquivar', 'Archive', 'Archivar');
  localizedText('Nenhum conteúdo compartilhado disponível.', 'No shared content available.', 'No hay contenido compartido disponible.');
  localizedText('Nenhum template criado nesta empresa.', 'No templates created in this company.', 'No hay plantillas creadas en esta empresa.');
  localizedText('Empresa de origem', 'Source company', 'Empresa de origen');
  localizedText('Tipo de conteúdo', 'Content type', 'Tipo de contenido');
  localizedText('Selecionar conteúdo', 'Select content', 'Seleccionar contenido');
  localizedText('Disponibilizar para', 'Available for', 'Disponible para');
  localizedText('Exigir validação antes de entrar na playlist', 'Require validation before adding to playlist', 'Exigir validación antes de agregar a la lista');
  localizedText('Conteúdo compartilhado pela plataforma é somente leitura e não pode ser alterado ou copiado.', 'Platform-shared content is read-only and cannot be edited or copied.', 'El contenido compartido por la plataforma es de solo lectura y no se puede editar ni copiar.');
  localizedText('Duração atualizada.', 'Duration updated.', 'Duración actualizada.');
  localizedText('Selecione a playlist', 'Select playlist', 'Seleccione la lista');
  localizedText('Mídia / Arquivo', 'Media / File', 'Multimedia / Archivo');
  localizedText('Módulo / Conteúdo', 'Module / Content', 'Módulo / Contenido');
  localizedText('Campanha', 'Campaign', 'Campaña');
  localizedText('Título exibido (opcional)', 'Display title (optional)', 'Título mostrado (opcional)');
  localizedText('Conteúdo compartilhado com sucesso.', 'Content shared successfully.', 'Contenido compartido con éxito.');
  localizedText('Compartilhamento arquivado.', 'Share archived.', 'Compartición archivada.');
  localizedText('Reproduz este vídeo sem som nesta playlist.', 'Plays this video muted in this playlist.', 'Reproduce este video sin sonido en esta lista.');
  localizedText('Deixe em branco para usar o nome original', 'Leave blank to use original name', 'Deje en blanco para usar el nombre original');
  localizedText('Erro ao carregar', 'Error loading', 'Error al cargar');
  localizedText('Nenhum item disponível nesta empresa', 'No items available in this company', 'No hay elementos disponibles en esta empresa');
  localizedText('Esta é uma ocorrência independente da pasta na playlist. Ela continua sincronizada com o Google Drive do TecPlay, mas seu nome e suas regras não alteram outra cópia.', 'This is an independent folder instance in the playlist. It remains synced with TecPlay Google Drive, and its name and rules do not affect other copies.', 'Esta es una instancia independiente de la carpeta en la lista. Sigue sincronizada con Google Drive de TecPlay, pero su nombre y reglas no alteran otra copia.');

  const KIND_LABELS = Object.freeze({
    PLAYLIST: 'Playlist',
    MEDIA: 'Mídia',
    TEMPLATE: 'Template',
    MODULE: 'Módulo',
    CAMPAIGN: 'Campanha'
  });

  function sharedBasePath(orgId) {
    if (orgId && state.user?.role === 'SUPER_ADMIN') return `/api/organizations/${encodeURIComponent(orgId)}`;
    return '/api/org';
  }

  function activePlaylistContext() {
    const editor = document.querySelector('[data-playlist-editor]');
    if (!editor) return null;
    const activeZone = currentPlaylistSequenceSelection?.playlistId === editor.dataset.playlistId
      ? (currentPlaylistSequenceSelection.zoneId || 'main')
      : 'main';
    return {
      playlistId: editor.dataset.playlistId || '',
      orgId: editor.dataset.orgId || state.playlistOrganizationId || state.organizationId || '',
      zoneId: activeZone
    };
  }

  // ===== 1. EDITAR TEMPLATE NA PLAYLIST + BLOQUEIO SOMENTE LEITURA EM ITENS COMPARTILHADOS =====
  const origOpenPlaylistItemEditor = typeof openPlaylistItemEditor === 'function' ? openPlaylistItemEditor : null;
  window.openPlaylistItemEditor = async function smartOpenPlaylistItemEditor(target) {
    const row = target?.closest('[data-playlist-item]');
    if (!row) return origOpenPlaylistItemEditor ? origOpenPlaylistItemEditor(target) : undefined;
    if (row.dataset.mediaSourceType === 'PLATFORM_SHARED' && state.user?.role !== 'SUPER_ADMIN') {
      toast(translateText('Conteúdo compartilhado pela plataforma é somente leitura e não pode ser alterado ou copiado.'), true);
      return;
    }
    const assetId = row.dataset.mediaId;
    const asset = (state.playlistGroupingAssets || []).find((a) => a.id === assetId);
    if (asset?.is_template && typeof openContentTemplateEditorModal === 'function') {
      try {
        const basePath = typeof contentTemplatesBasePath === 'function' ? contentTemplatesBasePath() : '';
        if (basePath) {
          const res = await request(basePath);
          const match = (res.templates || []).find((tpl) => tpl.rendered_asset_id === assetId);
          if (match) {
            await openContentTemplateEditorModal(match.template_key, match);
            return;
          }
        }
      } catch (_) {}
    }
    return origOpenPlaylistItemEditor ? origOpenPlaylistItemEditor(target) : undefined;
  };

  function markReadOnlySharedPlaylistItems(root = document) {
    if (state.user?.role === 'SUPER_ADMIN') return;
    root.querySelectorAll('[data-playlist-item][data-media-source-type="PLATFORM_SHARED"]').forEach((row) => {
      if (row.dataset.sharedLockedApplied === '1') return;
      row.dataset.sharedLockedApplied = '1';
      row.classList.add('is-shared-readonly');
      row.querySelector('[data-action="playlist-edit-item"]')?.remove();
      row.querySelector('[data-action="playlist-copy-item"]')?.remove();
      const meta = row.querySelector('.playlist-item-meta');
      if (meta && !meta.querySelector('.shared-lock-tag')) {
        meta.insertAdjacentHTML('beforeend', ` <span class="shared-lock-tag">· ${escapeHtml(translateText('Somente leitura · Plataforma'))}</span>`);
      }
    });
  }

  // ===== 2. DURAÇÃO EDITÁVEL INLINE PARA MÓDULOS NA PLAYLIST =====
  document.addEventListener('change', async (event) => {
    const input = event.target?.closest?.('[data-playlist-module-duration]');
    if (!input) return;
    const ctx = activePlaylistContext();
    if (!ctx?.playlistId) return;
    const itemId = input.dataset.playlistModuleItemId;
    const durationSeconds = Math.max(1, Math.min(86400, Math.round(Number(input.value) || 15)));
    input.value = String(durationSeconds);
    try {
      const base = playlistBase(ctx.orgId);
      await request(`${base}/playlists/${encodeURIComponent(ctx.playlistId)}/module-resources/${encodeURIComponent(itemId)}/duration`, {
        method: 'PATCH',
        body: JSON.stringify({ durationSeconds })
      });
      toast(translateText('Duração atualizada.'));
    } catch (err) {
      toast(err.message || 'Não foi possível salvar a duração.', true);
    }
  });

  // ===== 3. PAINEL LATERAL DE TEMPLATES NA PLAYLIST =====
  async function hydratePlaylistTemplatesPanel(container) {
    if (!container || container.dataset.hydrated === '1') return;
    container.dataset.hydrated = '1';
    const ctx = activePlaylistContext();
    if (!ctx?.orgId) return;
    const t = (s) => escapeHtml(translateText(s));
    const tplBase = state.user?.role === 'SUPER_ADMIN' && ctx.orgId
      ? `/api/organizations/${encodeURIComponent(ctx.orgId)}/content-templates`
      : '/api/org/content-templates';
    try {
      const res = await request(tplBase);
      const templates = res.templates || [];
      if (!templates.length) {
        container.innerHTML = uiEmptyState(translateText('Nenhum template criado nesta empresa.'));
        return;
      }
      container.innerHTML = `<div class="pl-side-cards">${templates.map((item) => uiSideCard({
        thumbHtml: item.preview_url ? `<img src="${escapeHtml(tabUrl(item.preview_url))}" alt="${escapeHtml(item.name)}" loading="lazy">` : icon('layout'),
        title: item.name,
        subtitle: `${item.orientation || '16:9'} · ${Number(item.duration_seconds || 15)}s`,
        actionsHtml: `<button type="button" class="btn btn-primary btn-sm" data-pl-add-template-asset="${escapeHtml(item.rendered_asset_id || '')}" data-pl-tpl-dur="${Number(item.duration_seconds || 15)}">${icon('plus')}</button><button type="button" class="btn btn-ghost icon-btn" data-pl-edit-template-id="${escapeHtml(item.id)}" data-pl-edit-template-key="${escapeHtml(item.template_key || '')}" title="Editar">${icon('edit')}</button>`
      })).join('')}</div>`;
    } catch (_) {
      container.innerHTML = `<div class="empty">${t('Nenhum template criado nesta empresa.')}</div>`;
    }
  }

  // ===== 4. PAINEL LATERAL & BIBLIOTECA DE COMPARTILHADOS =====
  async function hydratePlaylistSharedPanel(container) {
    if (!container || container.dataset.hydrated === '1') return;
    container.dataset.hydrated = '1';
    const ctx = activePlaylistContext();
    if (!ctx?.orgId) return;
    const t = (s) => escapeHtml(translateText(s));
    try {
      const res = await request(`${sharedBasePath(ctx.orgId)}/shared-contents`);
      const items = res.items || [];
      if (!items.length) {
        container.innerHTML = uiEmptyState(translateText('Nenhum conteúdo compartilhado disponível.'));
        return;
      }
      container.innerHTML = `<div class="pl-side-cards">${items.map((item) => {
        const needsVal = Boolean(item.require_validation) && state.user?.role !== 'SUPER_ADMIN';
        const btnLabel = needsVal ? t('Solicitar validação') : t('Colocar na playlist');
        const pending = item.latest_usage_status === 'PENDING_VALIDATION';
        return uiSideCard({
          extraClass: 'is-shared',
          thumbHtml: icon('globe'),
          title: item.title,
          subtitle: `${KIND_LABELS[item.content_kind] || item.content_kind} · ${translateText('Somente leitura · Plataforma')}`,
          actionsHtml: `<button type="button" class="btn ${needsVal ? 'btn-secondary' : 'btn-primary'} btn-sm" data-use-shared-id="${escapeHtml(item.id)}" data-use-shared-org="${escapeHtml(ctx.orgId)}" data-use-shared-pl="${escapeHtml(ctx.playlistId)}" data-use-shared-zone="${escapeHtml(ctx.zoneId)}" ${pending ? 'disabled' : ''}>${pending ? t('Aguardando validação') : btnLabel}</button>`
        });
      }).join('')}</div>`;
    } catch (_) {
      container.innerHTML = `<div class="empty">${t('Nenhum conteúdo compartilhado disponível.')}</div>`;
    }
  }

  async function openShareContentModal() {
    const t = (s) => escapeHtml(translateText(s));
    const data = await request('/api/platform/shared-contents');
    const orgs = data.organizations || [];
    const defaultOrgId = state.organizationId || state.playlistOrganizationId || orgs[0]?.id || '';

    const body = `
      <div class="ug-modal-wrap">
        <div class="tpl-editor-row">
          <div class="field">
            <label>${t('Empresa de origem')}</label>
            <select name="sourceOrganizationId" data-share-src-org required>
              ${orgs.map((o) => `<option value="${escapeHtml(o.id)}" ${o.id === defaultOrgId ? 'selected' : ''}>${escapeHtml(o.name)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>${t('Tipo de conteúdo')}</label>
            <select name="contentKind" data-share-kind required>
              <option value="PLAYLIST">Playlist</option>
              <option value="CAMPAIGN">${t('Campanha')}</option>
              <option value="TEMPLATE">Template</option>
              <option value="MEDIA">${t('Mídia / Arquivo')}</option>
              <option value="MODULE">${t('Módulo / Conteúdo')}</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label>${t('Selecionar conteúdo')}</label>
          <select name="sourceId" data-share-source-list required>
            <option value="">${t('Carregando...')}</option>
          </select>
        </div>
        <div class="field">
          <label>${t('Título exibido (opcional)')}</label>
          <input name="title" maxlength="160" placeholder="Deixe em branco para usar o nome original">
        </div>
        <div class="tpl-editor-row">
          <div class="field">
            <label>${t('Disponibilizar para')}</label>
            <select name="targetScope" data-share-scope>
              <option value="ALL">${t('Todas as empresas')}</option>
              <option value="ORGANIZATION">${t('Empresa específica')}</option>
            </select>
          </div>
          <div class="field" data-share-target-org-wrap hidden>
            <label>${t('Empresa específica')}</label>
            <select name="targetOrganizationId">
              ${orgs.map((o) => `<option value="${escapeHtml(o.id)}">${escapeHtml(o.name)}</option>`).join('')}
            </select>
          </div>
        </div>
        ${uiToggleRow({ name: 'requireValidation', label: translateText('Exigir validação antes de entrar na playlist') })}
      </div>`;

    openModal(translateText('Compartilhar conteúdo'), body, translateText('Compartilhar'), async (form) => {
      await request('/api/platform/shared-contents', {
        method: 'POST',
        body: JSON.stringify({
          sourceOrganizationId: form.get('sourceOrganizationId'),
          contentKind: form.get('contentKind'),
          sourceId: form.get('sourceId'),
          title: form.get('title'),
          targetScope: form.get('targetScope'),
          targetOrganizationId: form.get('targetOrganizationId'),
          requireValidation: form.get('requireValidation') === 'on'
        })
      });
      toast(translateText('Conteúdo compartilhado com sucesso.'));
      await renderView();
    }, 'btn-primary');

    const modal = document.querySelector('#activeModal');
    if (!modal) return;
    const srcOrgEl = modal.querySelector('[data-share-src-org]');
    const kindEl = modal.querySelector('[data-share-kind]');
    const listEl = modal.querySelector('[data-share-source-list]');
    const scopeEl = modal.querySelector('[data-share-scope]');
    const targetWrap = modal.querySelector('[data-share-target-org-wrap]');

    const loadSources = async () => {
      if (!srcOrgEl || !kindEl || !listEl) return;
      listEl.innerHTML = `<option value="">${t('Carregando...')}</option>`;
      try {
        const res = await request(`/api/platform/shared-contents/sources?organizationId=${encodeURIComponent(srcOrgEl.value)}&kind=${encodeURIComponent(kindEl.value)}`);
        const sources = res.sources || [];
        listEl.innerHTML = sources.length
          ? sources.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} (${escapeHtml(s.subtitle || '')})</option>`).join('')
          : '<option value="">Nenhum item disponível nesta empresa</option>';
      } catch (_) {
        listEl.innerHTML = '<option value="">Erro ao carregar</option>';
      }
    };

    srcOrgEl?.addEventListener('change', loadSources);
    kindEl?.addEventListener('change', loadSources);
    scopeEl?.addEventListener('change', () => {
      if (targetWrap) targetWrap.hidden = scopeEl.value !== 'ORGANIZATION';
    });
    void loadSources();
  }

  window.loadPlatformSharedView = async function loadPlatformSharedView() {
    const t = (s) => escapeHtml(translateText(s));
    const isAdmin = state.user?.role === 'SUPER_ADMIN';
    const header = uiPageHeader({
      title: translateText('Compartilhados'),
      subtitle: translateText('Conteúdos liberados pela plataforma (somente leitura).'),
      actionsHtml: isAdmin ? `<button type="button" class="btn btn-primary" data-action="platform-share-new">${icon('plus')}<span>${t('Compartilhar conteúdo')}</span></button>` : ''
    });

    if (isAdmin) {
      const data = await request('/api/platform/shared-contents');
      const items = data.items || [];
      const pending = data.pending_usages || [];
      const pendingHtml = pending.length ? `
        <section class="panel">
          <div class="panel-header"><div><h3>${t('Solicitações pendentes de validação')}</h3></div><span class="rpt-stat-chip">${pending.length}</span></div>
          <div class="shared-grid">${pending.map((u) => `
            <article class="shared-card">
              <div>
                <strong>${escapeHtml(u.shared_title)}</strong>
                <small>${escapeHtml(u.organization_name || '')} → ${escapeHtml(u.playlist_name || '')}</small>
              </div>
              <div class="actions">
                <button type="button" class="btn btn-primary btn-sm" data-validate-usage="${escapeHtml(u.id)}" data-decision="APPROVE">${t('Aprovar')}</button>
                <button type="button" class="btn btn-danger btn-sm" data-validate-usage="${escapeHtml(u.id)}" data-decision="REJECT">${t('Recusar')}</button>
              </div>
            </article>`).join('')}</div>
        </section>` : '';

      const listHtml = items.length ? `<div class="shared-grid">${items.map((item) => `
        <article class="shared-card">
          <div>
            <strong>${escapeHtml(item.title)}</strong>
            <small>${escapeHtml(KIND_LABELS[item.content_kind] || item.content_kind)} · ${item.target_scope === 'ALL' ? t('Todas as empresas') : escapeHtml(item.target_organization_name || t('Empresa específica'))} · ${item.require_validation ? t('Com validação') : t('Uso direto')}</small>
          </div>
          <div class="actions">
            <span class="tpl-badge">${Number(item.approved_count || 0)} uso(s)</span>
            <button type="button" class="btn btn-ghost btn-sm" data-archive-shared="${escapeHtml(item.id)}">${t('Arquivar')}</button>
          </div>
        </article>`).join('')}</div>` : `<div class="empty">${t('Nenhum conteúdo compartilhado disponível.')}</div>`;

      return `${header}${pendingHtml}<section class="panel"><div class="panel-header"><div><h3>${t('Conteúdos compartilhados pela plataforma')}</h3></div><span class="rpt-stat-chip">${items.length}</span></div>${listHtml}</section>`;
    }

    const orgId = state.organizationId || state.user?.organizationId || '';
    const [sharedRes, plRes] = await Promise.all([
      request(`${sharedBasePath(orgId)}/shared-contents`),
      request(`${playlistBase(orgId)}/playlists`)
    ]);
    const items = sharedRes.items || [];
    const playlists = plRes.playlists || [];
    const listHtml = items.length ? `<div class="shared-grid">${items.map((item) => {
      const needsVal = Boolean(item.require_validation);
      const pending = item.latest_usage_status === 'PENDING_VALIDATION';
      return `<article class="shared-card">
        <div>
          <strong>${escapeHtml(item.title)}</strong>
          <small>${escapeHtml(KIND_LABELS[item.content_kind] || item.content_kind)} · ${t('Somente leitura · Plataforma')} · ${needsVal ? t('Com validação') : t('Uso direto')}</small>
        </div>
        <div class="actions">
          <button type="button" class="btn ${needsVal ? 'btn-secondary' : 'btn-primary'} btn-sm" data-pick-playlist-for-shared="${escapeHtml(item.id)}" data-shared-org="${escapeHtml(orgId)}" data-shared-needs-val="${needsVal ? '1' : '0'}" data-shared-playlists="${escapeHtml(JSON.stringify(playlists.map((p) => ({ id: p.id, name: p.name }))))}" ${pending ? 'disabled' : ''}>${pending ? t('Aguardando validação') : (needsVal ? t('Solicitar validação') : t('Colocar na playlist'))}</button>
        </div>
      </article>`;
    }).join('')}</div>` : `<div class="empty">${t('Nenhum conteúdo compartilhado disponível.')}</div>`;

    return `${header}<section class="panel">${listHtml}</section>`;
  };

  // Conecta 'shared' em loadProgrammingPlaceholder sem alterar o contrato de 04-entrada-e-personalizacao.js
  if (typeof loadProgrammingPlaceholder === 'function') {
    const prevLoadPlaceholder = loadProgrammingPlaceholder;
    loadProgrammingPlaceholder = async function loadProgrammingPlaceholderWithShared(section) {
      if (section === 'shared') return await window.loadPlatformSharedView();
      return await prevLoadPlaceholder(section);
    };
  }

  // ===== EVENTOS GLOBAIS =====
  document.addEventListener('click', async (event) => {
    if (!(event.target instanceof Element)) return;

    if (event.target.closest('[data-action="platform-share-new"]')) {
      event.preventDefault();
      await openShareContentModal();
      return;
    }

    if (event.target.closest('[data-action="playlist-open-templates-library"]')) {
      event.preventDefault();
      state.view = 'contents';
      state.contentSection = 'templates';
      await renderView();
      return;
    }

    const addTplBtn = event.target.closest('[data-pl-add-template-asset]');
    if (addTplBtn) {
      event.preventDefault();
      const assetId = addTplBtn.dataset.plAddTemplateAsset;
      const ctx = activePlaylistContext();
      if (!assetId || !ctx?.playlistId) return;
      try {
        const base = playlistBase(ctx.orgId);
        await request(`${base}/playlists/${encodeURIComponent(ctx.playlistId)}/items`, {
          method: 'POST',
          body: JSON.stringify({ mediaAssetId: assetId, durationSeconds: Number(addTplBtn.dataset.plTplDur || 15), zoneId: ctx.zoneId })
        });
        await refreshPlaylistEditor();
        toast('Template adicionado à playlist.');
      } catch (err) {
        toast(err.message || 'Erro ao adicionar template.', true);
      }
      return;
    }

    const editTplBtn = event.target.closest('[data-pl-edit-template-id]');
    if (editTplBtn && typeof openContentTemplateEditorModal === 'function') {
      event.preventDefault();
      const ctx = activePlaylistContext();
      const tplBase = state.user?.role === 'SUPER_ADMIN' && ctx?.orgId
        ? `/api/organizations/${encodeURIComponent(ctx.orgId)}/content-templates`
        : '/api/org/content-templates';
      try {
        const res = await request(tplBase);
        const match = (res.templates || []).find((i) => i.id === editTplBtn.dataset.plEditTemplateId);
        if (match) await openContentTemplateEditorModal(match.template_key, match);
      } catch (_) {}
      return;
    }

    const useSharedBtn = event.target.closest('[data-use-shared-id]');
    if (useSharedBtn) {
      event.preventDefault();
      const sharedId = useSharedBtn.dataset.useSharedId;
      const orgId = useSharedBtn.dataset.useSharedOrg;
      const playlistId = useSharedBtn.dataset.useSharedPl;
      const zoneId = useSharedBtn.dataset.useSharedZone || 'main';
      try {
        const res = await request(`${sharedBasePath(orgId)}/shared-contents/${encodeURIComponent(sharedId)}/use`, {
          method: 'POST',
          body: JSON.stringify({ playlistId, zoneId })
        });
        toast(res.message || 'Solicitação concluída.');
        if (res.status === 'APPROVED') await refreshPlaylistEditor();
        else {
          const panel = document.querySelector('[data-playlist-shared-body]');
          if (panel) { delete panel.dataset.hydrated; void hydratePlaylistSharedPanel(panel); }
        }
      } catch (err) {
        toast(err.message || 'Erro ao usar conteúdo compartilhado.', true);
      }
      return;
    }

    const pickPlBtn = event.target.closest('[data-pick-playlist-for-shared]');
    if (pickPlBtn) {
      event.preventDefault();
      const sharedId = pickPlBtn.dataset.pickPlaylistForShared;
      const orgId = pickPlBtn.dataset.sharedOrg;
      const needsVal = pickPlBtn.dataset.sharedNeedsVal === '1';
      let playlists = [];
      try { playlists = JSON.parse(pickPlBtn.dataset.sharedPlaylists || '[]'); } catch (_) {}
      if (!playlists.length) { toast('Crie uma playlist primeiro.', true); return; }
      const body = `<div class="field"><label>${escapeHtml(translateText('Selecione a playlist'))}</label><select name="playlistId" required>${playlists.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`).join('')}</select></div>`;
      openModal(translateText(needsVal ? 'Solicitar validação' : 'Colocar na playlist'), body, translateText(needsVal ? 'Solicitar validação' : 'Colocar na playlist'), async (form) => {
        const res = await request(`${sharedBasePath(orgId)}/shared-contents/${encodeURIComponent(sharedId)}/use`, {
          method: 'POST',
          body: JSON.stringify({ playlistId: form.get('playlistId') })
        });
        toast(res.message || 'Concluído.');
        await renderView();
      });
      return;
    }

    const valBtn = event.target.closest('[data-validate-usage]');
    if (valBtn) {
      event.preventDefault();
      try {
        await request(`/api/platform/shared-contents/usages/${encodeURIComponent(valBtn.dataset.validateUsage)}/validate`, {
          method: 'POST',
          body: JSON.stringify({ decision: valBtn.dataset.decision })
        });
        toast(valBtn.dataset.decision === 'APPROVE' ? 'Uso aprovado e adicionado à playlist.' : 'Solicitação recusada.');
        await renderView();
      } catch (err) {
        toast(err.message || 'Erro ao validar.', true);
      }
      return;
    }

    const archBtn = event.target.closest('[data-archive-shared]');
    if (archBtn) {
      event.preventDefault();
      try {
        await request(`/api/platform/shared-contents/${encodeURIComponent(archBtn.dataset.archiveShared)}`, { method: 'DELETE' });
        toast(translateText('Compartilhamento arquivado.'));
        await renderView();
      } catch (err) {
        toast(err.message || 'Erro ao arquivar.', true);
      }
    }
  });

  // Observa o #content para hidratar Templates / Compartilhados na barra lateral e marcar itens somente-leitura
  const contentRoot = document.getElementById('content');
  if (contentRoot) {
    const syncPanels = () => {
      const tplBody = contentRoot.querySelector('[data-playlist-templates-body]');
      if (tplBody) void hydratePlaylistTemplatesPanel(tplBody);
      const sharedBody = contentRoot.querySelector('[data-playlist-shared-body]');
      if (sharedBody) void hydratePlaylistSharedPanel(sharedBody);
      markReadOnlySharedPlaylistItems(contentRoot);
    };
    new MutationObserver(syncPanels).observe(contentRoot, { childList: true, subtree: true });
    syncPanels();
  }
})();

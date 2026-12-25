// Agrupamento Universal: modal simples e direto que permite incluir QUALQUER conteúdo da empresa
// (imagens, vídeos, áudios, templates, notícias, previsão do tempo, YouTube, Instagram, BI, Drive, etc.).
(function initUniversalPlaylistGroupingModal() {
  localizedText('Buscar qualquer conteúdo...', 'Search any content...', 'Buscar cualquier contenido...');
  localizedText('Disponível na empresa', 'Available in company', 'Disponible en la empresa');
  localizedText('No agrupamento', 'In grouping', 'En la agrupación');
  localizedText('Clique em qualquer conteúdo ao lado para adicionar.', 'Click any content on the side to add.', 'Haga clic en cualquier contenido al lado para agregar.');
  localizedText('Nenhum conteúdo encontrado com esse filtro.', 'No content found with this filter.', 'No se encontró contenido con este filtro.');
  localizedText('Imagens', 'Images', 'Imágenes');
  localizedText('Vídeos', 'Videos', 'Videos');
  localizedText('Áudios', 'Audios', 'Audios');
  localizedText('Notícias & Clima', 'News & Weather', 'Noticias y Clima');
  localizedText('Módulos', 'Modules', 'Módulos');
  localizedText('Enviar arquivo', 'Upload file', 'Subir archivo');
  localizedText('Por rodada', 'Per turn', 'Por ronda');
  localizedText('Duração (s)', 'Duration (s)', 'Duración (s)');
  localizedText('Sem áudio', 'Muted', 'Sin audio');
  localizedText('Todos em sequência', 'All in sequence', 'Todos en secuencia');
  localizedText('No bloco', 'Added', 'En el bloque');
  localizedText('Agrupamento atualizado.', 'Grouping updated.', 'Agrupación actualizada.');
  localizedText('Agrupamento criado.', 'Grouping created.', 'Agrupación creada.');
  localizedText('Subir', 'Move up', 'Subir');
  localizedText('Descer', 'Move down', 'Bajar');
  localizedText('Ex.: Promoções, Institucional, Notícias...', 'E.g.: Promotions, Institutional, News...', 'Ej.: Promociones, Institucional, Noticias...');

  const MODULE_META = Object.freeze({
    template: { label: 'Template', group: 'templates', iconName: 'layout' },
    news: { label: 'Notícias', group: 'news_weather', iconName: 'news' },
    rss: { label: 'Notícias RSS', group: 'news_weather', iconName: 'rss' },
    weather: { label: 'Previsão do tempo', group: 'news_weather', iconName: 'weather' },
    youtube: { label: 'YouTube', group: 'modules', iconName: 'youtube' },
    instagram: { label: 'Instagram', group: 'modules', iconName: 'instagram' },
    powerbi: { label: 'Power BI', group: 'modules', iconName: 'chart' },
    drive: { label: 'Google Drive', group: 'modules', iconName: 'drive' },
    music: { label: 'Música / Rádio', group: 'modules', iconName: 'music' },
    tiktok: { label: 'TikTok', group: 'modules', iconName: 'tiktok' },
    flights: { label: 'Voos', group: 'modules', iconName: 'flights' },
    championships: { label: 'Campeonatos', group: 'modules', iconName: 'trophy' },
    clock: { label: 'Relógio', group: 'modules', iconName: 'clock' }
  });

  function buildUniversalCatalog(orgId) {
    const base = playlistBase(orgId);
    const assets = (state.playlistGroupingAssets || []).filter((a) => ['IMAGE', 'VIDEO', 'AUDIO'].includes(a.media_type));
    const resources = state.playlistGroupingResources || [];
    const templateAssetIds = new Set();
    const entries = [];

    // 1. Recursos de módulos (Templates, Clima, Notícias, YouTube, Instagram, BI, etc.)
    for (const res of resources) {
      const modKey = String(res.module_key || '').toLowerCase();
      const meta = MODULE_META[modKey] || { label: modKey || 'Conteúdo', group: 'modules', iconName: 'folder' };
      if (modKey === 'template' && res.rendered_asset_id) {
        const linked = assets.find((a) => a.id === res.rendered_asset_id);
        if (linked) {
          templateAssetIds.add(linked.id);
          entries.push({
            uid: `asset:${linked.id}`,
            kind: 'asset',
            id: linked.id,
            name: res.name || linked.original_filename || 'Template',
            typeLabel: 'Template',
            filterGroup: 'templates',
            mediaType: linked.media_type,
            url: linked.url || `${base}/media/${encodeURIComponent(linked.id)}/file`,
            iconName: 'layout'
          });
          continue;
        }
      }
      entries.push({
        uid: `resource:${res.id}`,
        kind: 'resource',
        id: res.id,
        name: res.name || meta.label,
        typeLabel: meta.label,
        filterGroup: meta.group,
        mediaType: 'RESOURCE',
        url: '',
        iconName: meta.iconName
      });
    }

    // 2. Arquivos da biblioteca (Imagens, Vídeos e Áudios)
    for (const asset of assets) {
      if (templateAssetIds.has(asset.id)) continue;
      const isTemplate = Boolean(asset.is_template);
      const mt = asset.media_type;
      const typeLabel = isTemplate ? 'Template' : mt === 'VIDEO' ? 'Vídeo' : mt === 'AUDIO' ? 'Áudio' : 'Imagem';
      const filterGroup = isTemplate ? 'templates' : mt === 'VIDEO' ? 'videos' : mt === 'AUDIO' ? 'audios' : 'images';
      entries.push({
        uid: `asset:${asset.id}`,
        kind: 'asset',
        id: asset.id,
        name: asset.original_filename || 'Mídia',
        typeLabel,
        filterGroup,
        mediaType: mt,
        url: asset.url || `${base}/media/${encodeURIComponent(asset.id)}/file`,
        iconName: mt === 'VIDEO' ? 'video' : mt === 'AUDIO' ? 'music' : 'image'
      });
    }

    return entries;
  }

  function renderThumb(entry) {
    if (entry.kind === 'asset' && entry.url && (entry.mediaType === 'IMAGE' || entry.mediaType === 'VIDEO')) {
      return mediaPreviewButton(entry.url, entry.mediaType, entry.name, entry.url);
    }
    return `<span class="ug-item-icon">${icon(entry.iconName || 'folder')}</span>`;
  }

  async function openUniversalGroupingModal({ orgId, grouping = null, playlistContext = null }) {
    const t = (s) => escapeHtml(translateText(s));
    const base = playlistBase(orgId);

    // Garante recursos e arquivos carregados se ainda não estiverem em memória
    if (!Array.isArray(state.playlistGroupingResources) || !Array.isArray(state.playlistGroupingAssets)) {
      try {
        const [groupsRes, mediaRes] = await Promise.all([
          request(`${base}/playlist-groupings`),
          request(`${base}/media?includeFolders=1`)
        ]);
        state.playlistGroupings = groupsRes.groupings || [];
        state.playlistGroupingResources = groupsRes.available_resources || [];
        state.playlistGroupingAssets = (mediaRes.assets || []).map((a) => ({ ...a, url: a.url || `${base}/media/${encodeURIComponent(a.id)}/file` }));
        if (!grouping && playlistContext?.groupingId) {
          grouping = state.playlistGroupings.find((g) => g.id === playlistContext.groupingId) || null;
        }
      } catch (_) {}
    }

    let catalog = buildUniversalCatalog(orgId);
    const catalogByUid = () => new Map(catalog.map((e) => [e.uid, e]));

    // Seleção inicial (assets + resources)
    const selectedUids = [];
    if (playlistContext && Array.isArray(playlistContext.assetIds) && playlistContext.assetIds.length) {
      playlistContext.assetIds.forEach((id) => selectedUids.push(`asset:${id}`));
    } else if (grouping?.items?.length) {
      grouping.items.forEach((it) => selectedUids.push(`asset:${it.media_asset_id}`));
    }
    if (grouping?.resources?.length) {
      grouping.resources.forEach((r) => selectedUids.push(`resource:${r.resource_id}`));
    }

    const currentItemsPerTurn = playlistContext ? Number(playlistContext.itemsPerTurn || 0) : 0;
    const currentMuted = playlistContext ? Boolean(playlistContext.muted) : false;
    const currentDuration = playlistContext
      ? Number(playlistContext.duration || 0)
      : Number(grouping?.default_duration_seconds || 0);
    const turnChoices = [0, 1, 2, 3, 4, 5, 6, 8, 10, 15, 20];
    if (currentItemsPerTurn > 0 && !turnChoices.includes(currentItemsPerTurn)) turnChoices.push(currentItemsPerTurn);
    turnChoices.sort((a, b) => a - b);

    const rulesBarHtml = `
      <div class="ug-top-row">
        <div class="field ug-name-field">
          <label for="ug-name">${t('Nome do agrupamento')}</label>
          <input id="ug-name" name="groupingName" maxlength="140" value="${escapeHtml(grouping?.name || playlistContext?.sourceName || '')}" placeholder="Ex.: Promoções, Institucional, Notícias..." required>
        </div>
        ${playlistContext ? `
          <div class="field ug-compact-field">
            <label for="ug-turns">${t('Por rodada')}</label>
            <select id="ug-turns" name="itemsPerTurn">
              ${turnChoices.map((v) => `<option value="${v}" ${v === currentItemsPerTurn ? 'selected' : ''}>${v === 0 ? t('Todos em sequência') : `${v} / loop`}</option>`).join('')}
            </select>
          </div>` : ''}
        <div class="field ug-compact-field">
          <label for="ug-dur">${t('Duração (s)')}</label>
          <input id="ug-dur" name="durationSeconds" type="number" min="0" max="86400" step="1" value="${currentDuration}">
        </div>
        ${playlistContext ? `
          <label class="ug-mute-pill">
            <input type="checkbox" name="muted" ${currentMuted ? 'checked' : ''}>
            <span>${t('Sem áudio')}</span>
          </label>` : ''}
      </div>`;

    const body = `
      <div class="ug-modal-wrap">
        ${rulesBarHtml}
        <div class="ug-columns">
          <section class="ug-col ug-col-available">
            <div class="ug-col-head">
              <strong>${t('Disponível na empresa')}</strong>
              <label class="btn btn-secondary btn-sm ug-upload-btn">
                ${icon('upload')}<span>${t('Enviar arquivo')}</span>
                <input type="file" accept="image/*,video/*,audio/*" multiple data-ug-upload hidden>
              </label>
            </div>
            <div class="ug-toolbar">
              <input type="search" data-ug-search placeholder="${t('Buscar qualquer conteúdo...')}" aria-label="${t('Buscar qualquer conteúdo...')}">
              <div class="ug-pills" data-ug-filters>
                <button type="button" class="rpt-pill is-active" data-ug-filter="all">${t('Todos')}</button>
                <button type="button" class="rpt-pill" data-ug-filter="images">${t('Imagens')}</button>
                <button type="button" class="rpt-pill" data-ug-filter="videos">${t('Vídeos')}</button>
                <button type="button" class="rpt-pill" data-ug-filter="audios">${t('Áudios')}</button>
                <button type="button" class="rpt-pill" data-ug-filter="templates">${t('Templates')}</button>
                <button type="button" class="rpt-pill" data-ug-filter="news_weather">${t('Notícias & Clima')}</button>
                <button type="button" class="rpt-pill" data-ug-filter="modules">${t('Módulos')}</button>
              </div>
            </div>
            <div class="ug-list" data-ug-available-list></div>
          </section>
          <section class="ug-col ug-col-selected">
            <div class="ug-col-head">
              <strong>${t('No agrupamento')} (<span data-ug-selected-count>0</span>)</strong>
            </div>
            <div class="ug-list" data-ug-selected-list></div>
          </section>
        </div>
      </div>`;

    const title = playlistContext
      ? 'Editar agrupamento na playlist'
      : grouping ? 'Editar agrupamento' : 'Novo agrupamento';
    const submitLabel = grouping || playlistContext ? 'Salvar alterações' : 'Criar agrupamento';

    openModal(title, body, submitLabel, async (form) => {
      const name = String(form.get('groupingName') || '').trim();
      const durationVal = Math.max(0, Number(form.get('durationSeconds') || 0));
      const existingDurations = new Map((grouping?.items || []).map((i) => [i.media_asset_id, Number(i.duration_seconds || 0)]));
      const items = [];
      const resources = [];
      for (const uid of selectedUids) {
        if (uid.startsWith('asset:')) {
          const id = uid.slice(6);
          items.push({ mediaAssetId: id, durationSeconds: existingDurations.get(id) || 0 });
        } else if (uid.startsWith('resource:')) {
          const id = uid.slice(9);
          resources.push({ resourceId: id, durationSeconds: 0 });
        }
      }
      const targetId = grouping?.id || playlistContext?.groupingId || '';
      const path = targetId ? `${base}/playlist-groupings/${encodeURIComponent(targetId)}` : `${base}/playlist-groupings`;
      await request(path, {
        method: targetId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          name,
          defaultDurationSeconds: playlistContext ? Number(grouping?.default_duration_seconds || 0) : durationVal,
          items,
          resources
        })
      });
      const groupingResponse = await request(`${base}/playlist-groupings`);
      state.playlistGroupings = groupingResponse.groupings || [];
      state.playlistGroupingResources = groupingResponse.available_resources || [];

      if (playlistContext) {
        await refreshPlaylistEditor();
        const updatedFolder = [...document.querySelectorAll('[data-playlist-folder-item]')].find((item) => item.dataset.instanceId === playlistContext.instanceId);
        if (updatedFolder) {
          const itemsPerTurn = Number(form.get('itemsPerTurn') || 0);
          updatedFolder.dataset.playlistSourceName = name;
          updatedFolder.dataset.playlistItemsPerTurn = String(itemsPerTurn);
          updatedFolder.dataset.playlistPlaybackMode = itemsPerTurn > 0 ? 'ONE_PER_TURN' : 'ALL';
          updatedFolder.dataset.playlistMuted = form.get('muted') === 'on' ? '1' : '0';
          updatedFolder.dataset.playlistFolderDuration = String(durationVal);
          await savePlaylistEditor({ refresh: true });
        }
        toast('Agrupamento atualizado.');
      } else {
        await refreshGroupingManagement();
        toast(targetId ? 'Agrupamento atualizado.' : 'Agrupamento criado.');
      }
    }, 'btn-primary', 'ug-universal-modal ui-modal-lg');

    const modal = document.querySelector('#activeModal');
    if (!modal) return;
    const availEl = modal.querySelector('[data-ug-available-list]');
    const selEl = modal.querySelector('[data-ug-selected-list]');
    const countEl = modal.querySelector('[data-ug-selected-count]');
    const searchEl = modal.querySelector('[data-ug-search]');
    let activeFilter = 'all';

    const renderLists = () => {
      const byUid = catalogByUid();
      const selectedSet = new Set(selectedUids);
      const q = (searchEl?.value || '').trim().toLocaleLowerCase();

      const filtered = catalog.filter((entry) => {
        if (activeFilter !== 'all' && entry.filterGroup !== activeFilter) return false;
        if (q && !`${entry.name} ${entry.typeLabel}`.toLocaleLowerCase().includes(q)) return false;
        return true;
      });

      availEl.innerHTML = filtered.length
        ? filtered.map((entry) => {
            const isSel = selectedSet.has(entry.uid);
            return `<article class="ug-item ${isSel ? 'is-selected' : ''}" data-ug-toggle="${escapeHtml(entry.uid)}">
              <div class="ug-item-thumb">${renderThumb(entry)}</div>
              <div class="ug-item-copy">
                <strong title="${escapeHtml(entry.name)}">${escapeHtml(entry.name)}</strong>
                <span class="ug-type-pill">${escapeHtml(entry.typeLabel)}</span>
              </div>
              <button type="button" class="btn ${isSel ? 'btn-primary' : 'btn-secondary'} btn-sm" data-ug-toggle="${escapeHtml(entry.uid)}">${isSel ? `✓ ${t('No bloco')}` : `+ ${t('Adicionar')}`}</button>
            </article>`;
          }).join('')
        : `<div class="empty">${t('Nenhum conteúdo encontrado com esse filtro.')}</div>`;

      const validSelected = selectedUids.map((uid) => byUid.get(uid)).filter(Boolean);
      if (countEl) countEl.textContent = String(validSelected.length);
      selEl.innerHTML = validSelected.length
        ? validSelected.map((entry, idx) => `<article class="ug-item is-chosen">
            <div class="ug-item-thumb">${renderThumb(entry)}</div>
            <div class="ug-item-copy">
              <strong title="${escapeHtml(entry.name)}">${escapeHtml(entry.name)}</strong>
              <span class="ug-type-pill">${escapeHtml(entry.typeLabel)}</span>
            </div>
            <div class="ug-item-actions">
              <button type="button" class="btn btn-ghost icon-btn" data-ug-move="${idx}" data-ug-dir="-1" ${idx === 0 ? 'disabled' : ''} aria-label="Subir">↑</button>
              <button type="button" class="btn btn-ghost icon-btn" data-ug-move="${idx}" data-ug-dir="1" ${idx === validSelected.length - 1 ? 'disabled' : ''} aria-label="Descer">↓</button>
              <button type="button" class="btn btn-ghost icon-btn" data-ug-remove="${escapeHtml(entry.uid)}" aria-label="Remover">${icon('trash')}</button>
            </div>
          </article>`).join('')
        : `<div class="empty">${t('Clique em qualquer conteúdo ao lado para adicionar.')}</div>`;

      bindImageThumbnails(modal);
      bindVideoThumbnails(modal);
    };

    modal.addEventListener('click', (event) => {
      const filterBtn = event.target.closest('[data-ug-filter]');
      if (filterBtn) {
        activeFilter = filterBtn.dataset.ugFilter || 'all';
        modal.querySelectorAll('[data-ug-filter]').forEach((b) => b.classList.toggle('is-active', b === filterBtn));
        renderLists();
        return;
      }
      const toggleEl = event.target.closest('[data-ug-toggle]');
      if (toggleEl) {
        const uid = toggleEl.dataset.ugToggle;
        const idx = selectedUids.indexOf(uid);
        if (idx >= 0) selectedUids.splice(idx, 1);
        else selectedUids.push(uid);
        renderLists();
        return;
      }
      const rmEl = event.target.closest('[data-ug-remove]');
      if (rmEl) {
        const idx = selectedUids.indexOf(rmEl.dataset.ugRemove);
        if (idx >= 0) selectedUids.splice(idx, 1);
        renderLists();
        return;
      }
      const mvEl = event.target.closest('[data-ug-move]');
      if (mvEl) {
        const idx = Number(mvEl.dataset.ugMove);
        const dir = Number(mvEl.dataset.ugDir);
        const next = idx + dir;
        if (next >= 0 && next < selectedUids.length) {
          const [moved] = selectedUids.splice(idx, 1);
          selectedUids.splice(next, 0, moved);
          renderLists();
        }
      }
    });

    searchEl?.addEventListener('input', renderLists);

    modal.querySelector('[data-ug-upload]')?.addEventListener('change', async (event) => {
      const files = [...(event.target.files || [])].filter((f) => f.size > 0);
      if (!files.length) return;
      try {
        const uploaded = await uploadPlaylistFiles(files, orgId, '', { refresh: false });
        const newAssets = (uploaded || []).filter((a) => ['IMAGE', 'VIDEO', 'AUDIO'].includes(a.media_type)).map((a) => ({
          ...a,
          url: a.url || `${base}/media/${encodeURIComponent(a.id)}/file`
        }));
        state.playlistGroupingAssets = [...newAssets, ...(state.playlistGroupingAssets || [])];
        catalog = buildUniversalCatalog(orgId);
        newAssets.forEach((a) => {
          const uid = `asset:${a.id}`;
          if (!selectedUids.includes(uid)) selectedUids.push(uid);
        });
        renderLists();
        toast('Arquivo enviado e adicionado ao agrupamento.');
      } catch (err) {
        toast(err.message || 'Erro ao enviar arquivo.', true);
      } finally {
        event.target.value = '';
      }
    });

    renderLists();
  }

  // Substitui o editor de agrupamento da Biblioteca / barra lateral
  const origOpenGrouping = typeof openPlaylistGroupingEditor === 'function' ? openPlaylistGroupingEditor : null;
  window.openPlaylistGroupingEditor = function openUniversalGroupingEditor(groupingId = '') {
    const orgId = groupingManagementOrgId();
    if (!orgId) return origOpenGrouping ? origOpenGrouping(groupingId) : undefined;
    const grouping = (state.playlistGroupings || []).find((item) => item.id === groupingId) || null;
    void openUniversalGroupingModal({ orgId, grouping });
  };

  // Substitui o modal "Editar agrupamento na playlist" mantendo pastas do Google Drive intocadas
  const origOpenFolder = typeof openPlaylistFolderEditor === 'function' ? openPlaylistFolderEditor : null;
  window.openPlaylistFolderEditor = function openUniversalFolderEditor(target) {
    const editor = document.querySelector('[data-playlist-editor]');
    const folder = target?.closest('[data-playlist-folder-item]');
    if (editor && folder?.dataset.playlistIsGrouping === '1') {
      const orgId = editor.dataset.orgId;
      const instanceId = folder.dataset.instanceId;
      const groupingId = String(folder.dataset.sourceId || '').replace(/^LOCAL_GROUPING:/, '');
      const grouping = (state.playlistGroupings || []).find((item) => item.id === groupingId) || null;
      const files = [...editor.querySelectorAll('[data-playlist-hidden-drive-item]')].filter((row) => row.dataset.playlistFolderInstanceId === instanceId);
      void openUniversalGroupingModal({
        orgId,
        grouping,
        playlistContext: {
          instanceId,
          groupingId,
          sourceName: folder.dataset.playlistSourceName || grouping?.name || 'Agrupamento',
          assetIds: files.map((r) => r.dataset.mediaId).filter(Boolean),
          itemsPerTurn: Number(folder.dataset.playlistItemsPerTurn || 0),
          muted: folder.dataset.playlistMuted === '1',
          duration: Number(folder.dataset.playlistFolderDuration || 0)
        }
      });
      return;
    }
    if (origOpenFolder) return origOpenFolder(target);
  };
})();

// Padronização visual unificada de TODAS as abas da Biblioteca (exceto Arquivos/Biblioteca),
// seguindo exatamente o padrão de Templates e Rodapés (cabeçalho limpo + painel único + sub-abas em pílula).
(function initLibraryModuleStandardization() {
  const CATEGORY_TEMPLATES_MAP = Object.freeze({
    news: {
      mainTab: 'Minhas notícias',
      title: 'Modelos prontos para Notícias',
      subtitle: 'Crie manchetes editoriais, primeira página, canal 360, agenda cultural, cinema, novelas, horóscopo e boletins.',
      keys: ['news-frontpage-light', 'news-featured-full', 'channel-360-dashboard', 'editorial-cultural-agenda', 'notice-alert-light', 'cinema-now-showing', 'championship-standings', 'lottery-super-sete', 'lottery-dupla-sena', 'lottery-federal', 'soap-opera-magazine-h', 'soap-opera-aurora-v', 'horoscope-editorial-v', 'horoscope-aurora-v', 'news-breaking-modern', 'quick-news-bulletin', 'curiosity-fact', 'commemorative-date']
    },
    weather: {
      mainTab: 'Minhas cidades',
      title: 'Modelos prontos para Previsão do tempo',
      subtitle: 'Peças visuais modernas de clima (Horizonte Claro, 3 dias ou atualização automática).',
      keys: ['weather-horizon-light', 'weather-3day-modern', 'weather-forecast']
    },
    drive: {
      mainTab: 'Minhas pastas',
      title: 'Modelos prontos para Galeria & Drive',
      subtitle: 'Transforme fotos em vitrines modernas em tela cheia ou catálogos de produtos.',
      keys: ['drive-gallery-showcase', 'product-catalog-grid']
    },
    powerbi: {
      mainTab: 'Meus painéis',
      title: 'Modelos prontos para Indicadores (BI)',
      subtitle: 'Painéis executivos de KPIs, Pregão Financeiro e Terminal de Commodities para TV.',
      keys: ['commodities-terminal', 'financial-market-day', 'powerbi-kpi-wall', 'corporate-kpi']
    },
    youtube: {
      mainTab: 'Meus conteúdos',
      title: 'Modelos prontos para YouTube',
      subtitle: 'Destaque vídeos, gols da rodada ou divulgue seu canal com QR Code.',
      keys: ['youtube-video-showcase', 'social-youtube-card']
    },
    instagram: {
      mainTab: 'Minhas fontes',
      title: 'Modelos prontos para Instagram',
      subtitle: 'Cartões visuais para divulgar perfil, postagens e campanhas sociais.',
      keys: ['social-instagram-card']
    },
    music: {
      mainTab: 'Minhas músicas / rádios',
      title: 'Modelos prontos para Música / Rádio',
      subtitle: 'Mostre o que está tocando agora com visual moderno de player e QR Code.',
      keys: ['music-now-playing']
    },
    tiktok: {
      mainTab: 'Minhas contas TikTok',
      title: 'Modelos prontos para TikTok',
      subtitle: 'Divulgue tendências, vídeos curtos e perfil oficial com visual neon.',
      keys: ['tiktok-spotlight']
    },
    flights: {
      mainTab: 'Meus aeroportos',
      title: 'Modelos prontos para Voos',
      subtitle: 'Painel estilo aeroporto com partidas, portões e selos de status.',
      keys: ['flight-board-modern']
    },
    championships: {
      mainTab: 'Meus campeonatos',
      title: 'Modelos prontos para Campeonatos',
      subtitle: 'Tabelas de classificação ao vivo e placares esportivos prontos para exibição em TV.',
      keys: ['championship-standings', 'sports-scoreboard']
    },
    clock: {
      mainTab: 'Meus relógios',
      title: 'Modelos prontos para Hora certa e Agenda',
      subtitle: 'Relógio mundial com fusos internacionais e agenda de eventos do dia.',
      keys: ['world-clock-modern', 'event-agenda']
    }
  });

  const activeSubTabBySection = new Map();
  const searchBySection = new Map();
  let cachedCatalogTemplates = null;
  let catalogPromise = null;
  let isMutating = false;

  async function ensureTemplateCatalog() {
    if (Array.isArray(cachedCatalogTemplates) && cachedCatalogTemplates.length) return cachedCatalogTemplates;
    if (Array.isArray(window.contentTemplatesState?.catalog?.templates) && window.contentTemplatesState.catalog.templates.length) {
      cachedCatalogTemplates = window.contentTemplatesState.catalog.templates;
      return cachedCatalogTemplates;
    }
    if (catalogPromise) return catalogPromise;
    if (typeof contentTemplatesBasePath !== 'function') return [];
    const basePath = contentTemplatesBasePath();
    if (!basePath) return [];
    catalogPromise = request(`${basePath}/catalog`)
      .then((res) => {
        const list = res?.templates || [];
        cachedCatalogTemplates = list;
        if (typeof contentTemplatesState === 'object' && contentTemplatesState) {
          contentTemplatesState.catalog = { categories: res.categories || {}, segments: res.segments || {}, templates: list };
        }
        return list;
      })
      .catch(() => [])
      .finally(() => { catalogPromise = null; });
    return catalogPromise;
  }

  function applySubTabVisibility(contentEl, section) {
    const active = activeSubTabBySection.get(section) || 'main';
    const wrap = contentEl.querySelector(`[data-lib-std-tabs-wrap="${section}"]`);
    const bar = wrap?.querySelector(`[data-lib-std-tabs="${section}"]`);
    const tplPane = wrap?.querySelector(`[data-lib-std-tpl-pane="${section}"]`);
    if (!wrap || !bar || !tplPane) return;
    bar.querySelectorAll('[data-lib-std-tab]').forEach((btn) => {
      const isAct = btn.dataset.libStdTab === active;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-pressed', String(isAct));
    });
    tplPane.hidden = active !== 'templates';
    const parent = wrap.parentElement;
    if (!parent) return;
    [...parent.children].forEach((child) => {
      if (child === wrap || child.matches('[data-content-source-tabs], .view-header')) return;
      child.classList.toggle('lib-std-hidden-by-tab', active === 'templates');
    });
  }

  async function syncStandardizedLibraryTab(contentEl) {
    if (!contentEl || isMutating) return;
    const isStandardizedTab = state.view === 'contents' && state.contentSection && state.contentSection !== 'files';
    contentEl.classList.toggle('is-lib-module-std', Boolean(isStandardizedTab));
    if (typeof revealActiveContentSourceTab === 'function' && !contentEl.querySelector('[data-playlist-more-sources][open]')) {
      revealActiveContentSourceTab(contentEl);
    }
    if (!isStandardizedTab) return;

    // Remove cabeçalho interno redundante quando repete exatamente o título do .view-header
    const pageTitle = normalizeSearch(contentEl.querySelector('.view-header h2')?.textContent || '');
    if (pageTitle) {
      contentEl.querySelectorAll('.panel > .panel-header').forEach((ph) => {
        if (ph.closest('[data-lib-std-tpl-pane]')) return;
        const h3Text = normalizeSearch(ph.querySelector('h3')?.textContent || '');
        if (h3Text && h3Text === pageTitle && !ph.querySelector('button, input, select')) {
          ph.hidden = true;
        }
      });
    }

    const section = state.contentSection;
    if (section === 'templates' || section === 'footer') return;

    const mapping = CATEGORY_TEMPLATES_MAP[section];
    if (!mapping) return;
    if (contentEl.querySelector(`[data-lib-std-tabs="${section}"]`)) {
      applySubTabVisibility(contentEl, section);
      return;
    }

    const catalog = await ensureTemplateCatalog();
    if (state.view !== 'contents' || state.contentSection !== section) return;
    if (contentEl.querySelector(`[data-lib-std-tabs="${section}"]`)) return;

    const matched = mapping.keys.map((k) => catalog.find((item) => item.key === k)).filter(Boolean);
    if (!matched.length) return;

    const anchor = contentEl.querySelector('.view-header') || contentEl.querySelector(':scope > [data-content-source-tabs]');
    if (!anchor) return;

    const t = (s) => escapeHtml(translateText(s));
    const thumbBase = typeof contentTemplatesBasePath === 'function' ? contentTemplatesBasePath() : '';
    const cardsHtml = matched.map((tpl) => {
      const typeTag = tpl.dynamic
        ? `<span class="tpl-badge is-dynamic">${t('Dinâmico')}</span>`
        : tpl.manualSocial
          ? `<span class="tpl-badge is-manual">${t('Manual')}</span>`
          : `<span class="tpl-badge">${t('Estático')}</span>`;
      const defaultOri = tpl.defaultOrientation === '9:16' ? '9:16' : '16:9';
      const isPortrait = defaultOri === '9:16';
      const thumb = thumbBase ? tabUrl(`${thumbBase}/catalog/${encodeURIComponent(tpl.key)}/thumbnail?orientation=${encodeURIComponent(defaultOri)}`) : '';
      return `<article class="tpl-model-card lib-cat-tpl-model-card">
        <div class="tpl-created-thumb ${isPortrait ? 'is-portrait' : ''}" data-lib-use-cat-template="${escapeHtml(tpl.key)}" role="button" tabindex="0" title="${escapeHtml(translateText('Editar e personalizar modelo'))}">
          ${thumb ? `<img src="${escapeHtml(thumb)}" alt="${escapeHtml(translateText(tpl.name))}" loading="lazy">` : ''}
        </div>
        <div class="tpl-created-body">
          <div class="tpl-created-head">
            <strong>${escapeHtml(translateText(tpl.name))}</strong>
            ${typeTag}
          </div>
          <small>${escapeHtml(translateText(tpl.description || ''))}</small>
          <div class="tpl-created-actions">
            <button type="button" class="btn btn-primary btn-sm" data-lib-use-cat-template="${escapeHtml(tpl.key)}">${icon('edit')}<span>${t('Personalizar e usar')}</span></button>
          </div>
        </div>
      </article>`;
    }).join('');

    isMutating = true;
    try {
      const wrap = document.createElement('div');
      wrap.className = 'lib-std-tabs-wrap';
      wrap.dataset.libStdTabsWrap = section;
      // Oculta formulários de busca antigos soltos no .view-header para manter a busca SEMPRE no mesmo lugar (.lib-std-tabs-bar)
      contentEl.querySelectorAll('.view-header .news-search-form, .view-header .weather-search-form').forEach((form) => {
        form.hidden = true;
      });
      const savedQuery = searchBySection.get(section) || '';
      const searchPlaceholder = translateText('Pesquisar') + ' ' + translateText(mapping.mainTab).toLowerCase() + '…';
      wrap.innerHTML = `
        <div class="tpl-tabs-bar lib-std-tabs-bar" data-lib-std-tabs="${escapeHtml(section)}">
          <div class="rpt-pills" role="tablist">
            <button type="button" class="rpt-pill" data-lib-std-tab="templates" data-lib-std-section="${escapeHtml(section)}" aria-pressed="false">${t('Modelos prontos')} (${matched.length})</button>
            <button type="button" class="rpt-pill is-active" data-lib-std-tab="main" data-lib-std-section="${escapeHtml(section)}" aria-pressed="true">${t(mapping.mainTab)}</button>
          </div>
          <div class="lib-std-tabs-bar-right">
            <label class="lib-std-search">${icon('search')}<input type="search" data-lib-std-search="${escapeHtml(section)}" value="${escapeHtml(savedQuery)}" placeholder="${escapeHtml(searchPlaceholder)}" aria-label="${escapeHtml(searchPlaceholder)}"></label>
            <button type="button" class="btn btn-ghost btn-sm" data-lib-open-all-templates>${icon('layout')}<span>${t('Ver todos os templates')}</span></button>
          </div>
        </div>
        <section class="panel content-templates-view lib-std-tpl-pane" data-lib-std-tpl-pane="${escapeHtml(section)}" hidden>
          <div class="tpl-section">
            <div class="panel-header">
              <div><h3>${t(mapping.title)}</h3><small>${t(mapping.subtitle)}</small></div>
              <span class="rpt-stat-chip">${matched.length}</span>
            </div>
            <div class="tpl-model-grid" data-lib-cat-tpl-grid>${cardsHtml}</div>
          </div>
        </section>`;
      anchor.after(wrap);
      applySubTabVisibility(contentEl, section);
    } finally {
      isMutating = false;
    }
  }

  uiOnContentRender((contentRoot) => {
    if (!isMutating) void syncStandardizedLibraryTab(contentRoot);
  }, { immediate: true });

  function applyStandardizedSearch(contentEl, section, query) {
    const q = normalizeSearch(query || '');
    const tplPane = contentEl?.querySelector(`[data-lib-std-tpl-pane="${section}"]`);
    if (tplPane) {
      tplPane.querySelectorAll('.lib-cat-tpl-model-card').forEach((card) => {
        const text = normalizeSearch(card.textContent || '');
        card.hidden = Boolean(q && !text.includes(q));
      });
    }
    if (section === 'news') {
      const nativeNews = contentEl?.querySelector('[data-news-search]');
      if (nativeNews && nativeNews.value !== query) {
        nativeNews.value = query;
        nativeNews.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }
    if (section === 'weather') {
      const nativeWeather = contentEl?.querySelector('[data-weather-search]');
      if (nativeWeather && nativeWeather.value !== query) {
        nativeWeather.value = query;
        nativeWeather.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }
    contentEl?.querySelectorAll('.techplay-module-resource, .google-drive-source, .media-card, [data-techplay-module-resource], .techplay-module-page tbody tr').forEach((item) => {
      if (item.closest('[data-lib-std-tpl-pane]')) return;
      const text = normalizeSearch(item.textContent || '');
      item.hidden = Boolean(q && !text.includes(q));
    });
  }

  document.addEventListener('input', (event) => {
    if (!(event.target instanceof HTMLInputElement)) return;
    const contentEl = document.getElementById('content');
    if (!contentEl) return;
    const stdSearch = event.target.closest('[data-lib-std-search]');
    if (stdSearch) {
      const section = stdSearch.dataset.libStdSearch;
      searchBySection.set(section, stdSearch.value);
      applyStandardizedSearch(contentEl, section, stdSearch.value);
      return;
    }
    if (event.target.matches('[data-news-search]') && state.contentSection === 'news') {
      applyStandardizedSearch(contentEl, 'news', event.target.value);
      return;
    }
    if (event.target.matches('[data-weather-search]') && state.contentSection === 'weather') {
      applyStandardizedSearch(contentEl, 'weather', event.target.value);
    }
  });

  document.addEventListener('click', async (event) => {
    if (!(event.target instanceof Element)) return;
    const tabBtn = event.target.closest('[data-lib-std-tab]');
    if (tabBtn) {
      event.preventDefault();
      const section = tabBtn.dataset.libStdSection;
      activeSubTabBySection.set(section, tabBtn.dataset.libStdTab === 'templates' ? 'templates' : 'main');
      applySubTabVisibility(document.getElementById('content'), section);
      return;
    }
    const openAll = event.target.closest('[data-lib-open-all-templates]');
    if (openAll) {
      event.preventDefault();
      state.view = 'contents';
      state.contentSection = 'templates';
      await renderView();
      return;
    }
    const useBtn = event.target.closest('[data-lib-use-cat-template]');
    if (useBtn) {
      event.preventDefault();
      await ensureTemplateCatalog();
      if (typeof openContentTemplateEditorModal === 'function') {
        await openContentTemplateEditorModal(useBtn.dataset.libUseCatTemplate);
      }
    }
  });
})();

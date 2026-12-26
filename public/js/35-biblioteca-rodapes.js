// Biblioteca de Rodapés: modelos prontos, rodapés salvos da empresa e editor dedicado separado da Diagramação.
const FOOTER_TIMEZONE_GROUPS = Object.freeze([
  {
    group: 'Brasil',
    options: [
      ['America/Sao_Paulo', 'Brasil · Brasília / São Paulo (BRT)'],
      ['America/Fortaleza', 'Brasil · Fortaleza / Nordeste (BRT)'],
      ['America/Belem', 'Brasil · Belém / Pará (BRT)'],
      ['America/Manaus', 'Brasil · Manaus / Amazonas (AMT)'],
      ['America/Cuiaba', 'Brasil · Cuiabá / Mato Grosso (AMT)'],
      ['America/Rio_Branco', 'Brasil · Rio Branco / Acre (ACT)'],
      ['America/Noronha', 'Brasil · Fernando de Noronha (FNT)']
    ]
  },
  {
    group: 'Estados Unidos',
    options: [
      ['America/New_York', 'EUA · Nova York / Miami (Eastern)'],
      ['America/Chicago', 'EUA · Chicago / Dallas (Central)'],
      ['America/Denver', 'EUA · Denver (Mountain)'],
      ['America/Los_Angeles', 'EUA · Los Angeles (Pacific)']
    ]
  },
  {
    group: 'América Latina e Europa',
    options: [
      ['America/Argentina/Buenos_Aires', 'Argentina · Buenos Aires'],
      ['America/Santiago', 'Chile · Santiago'],
      ['America/Mexico_City', 'México · Cidade do México'],
      ['Europe/Lisbon', 'Portugal · Lisboa'],
      ['Europe/Madrid', 'Espanha · Madri'],
      ['Europe/London', 'Reino Unido · Londres']
    ]
  }
]);

function footerTimezoneOptionsMarkup(selectedTimezone = 'America/Sao_Paulo') {
  const current = String(selectedTimezone || 'America/Sao_Paulo').trim() || 'America/Sao_Paulo';
  const known = new Set();
  const groupsHtml = FOOTER_TIMEZONE_GROUPS.map(({ group, options }) => {
    const opts = options.map(([tz, label]) => {
      known.add(tz);
      return `<option value="${escapeHtml(tz)}" ${current === tz ? 'selected' : ''}>${escapeHtml(translateText(label))}</option>`;
    }).join('');
    return `<optgroup label="${escapeHtml(translateText(group))}">${opts}</optgroup>`;
  }).join('');
  const extra = known.has(current) ? '' : `<option value="${escapeHtml(current)}" selected>${escapeHtml(current)}</option>`;
  return `${extra}${groupsHtml}`;
}

function footerTimezoneLabel(tz = 'America/Sao_Paulo') {
  const value = String(tz || 'America/Sao_Paulo').trim();
  for (const { options } of FOOTER_TIMEZONE_GROUPS) {
    const hit = options.find(([key]) => key === value);
    if (hit) return translateText(hit[1]);
  }
  return value;
}

const FOOTER_STYLE_LABELS = Object.freeze({
  classic: 'Faixa clássica',
  'split-banner': 'Duas faixas (aviso + barra)',
  'ticker-bar': 'Ticker rolando',
  'cards-bar': 'Cartões arredondados',
  'qr-promo-bar': 'Promoção com QR Code',
  modular: 'Blocos modulares',
  canvas: 'Editor livre (Canva)'
});

const FOOTER_LIBRARY_PRESETS = Object.freeze([
  {
    key: 'wellness-banner',
    name: 'Aviso + Clima + Logo Diagonal',
    description: 'Duas faixas com mensagem em destaque, data, relógio, clima e logo em corte diagonal.',
    badge: 'Duas faixas',
    config: {
      enabled: true,
      templateKey: 'notice-bar',
      layoutStyle: 'split-banner',
      backgroundColor: '#09223B',
      textColor: '#FFFFFF',
      accentColor: '#38BDF8',
      bannerBackgroundColor: '#12395B',
      bannerTextColor: '#FFFFFF',
      bannerAlign: 'center',
      bannerMode: 'static',
      bannerRotationSeconds: 12,
      bannerText: 'Baixe nosso aplicativo e acompanhe horários, novidades e benefícios exclusivos!',
      bannerMessages: [
        'Baixe nosso aplicativo e acompanhe horários, novidades e benefícios exclusivos!',
        'Fale com nossa recepção para conhecer os planos e condições da semana.'
      ],
      logoAccentShape: 'diagonal',
      widgets: ['clock', 'weather', 'logo'],
      currencyPairs: ['USD/BRL', 'EUR/BRL'],
      timezone: 'America/Sao_Paulo',
      language: 'pt',
      textScale: 1,
      logoScale: 1,
      separatorStyle: 'chevron'
    }
  },
  {
    key: 'news-ticker',
    name: 'Ticker de Notícias Rolando',
    description: 'Faixa superior com rolagem contínua de comunicados e barra inferior com hora, clima e logo.',
    badge: 'Ticker',
    config: {
      enabled: true,
      templateKey: 'ticker-bar',
      layoutStyle: 'ticker-bar',
      backgroundColor: '#0F172A',
      textColor: '#FFFFFF',
      accentColor: '#38BDF8',
      bannerBackgroundColor: '#1E293B',
      bannerTextColor: '#FFFFFF',
      bannerAlign: 'left',
      bannerMode: 'ticker',
      bannerRotationSeconds: 12,
      bannerText: 'Bem-vindo! Acompanhe os avisos importantes do dia',
      bannerMessages: [
        'Bem-vindo! Acompanhe os avisos importantes do dia',
        'Horário de funcionamento: segunda a sábado das 08h às 20h',
        'Siga nossas redes sociais para novidades e promoções'
      ],
      logoAccentShape: 'none',
      widgets: ['logo', 'clock', 'weather'],
      currencyPairs: ['USD/BRL', 'EUR/BRL'],
      timezone: 'America/Sao_Paulo',
      language: 'pt',
      textScale: 1,
      logoScale: 1,
      separatorStyle: 'chevron'
    }
  },
  {
    key: 'retail-modular',
    name: 'Comércio · Barra Modular com Ticker',
    description: 'Blocos independentes com marca, selo informativo, texto rolando e relógio.',
    badge: 'Modular',
    config: {
      enabled: true,
      templateKey: 'modular',
      layoutStyle: 'modular',
      backgroundColor: '#09152B',
      textColor: '#FFFFFF',
      accentColor: '#38BDF8',
      bannerBackgroundColor: '#09152B',
      bannerTextColor: '#FFFFFF',
      bannerAlign: 'left',
      bannerMode: 'ticker',
      widgets: ['logo', 'clock'],
      blocks: [
        { type: 'text', row: 'bottom', widthPercent: 20, shape: 'flat', align: 'center', backgroundColor: '#0B1B36', textColor: '#FFFFFF', text: 'SUA MARCA' },
        { type: 'text', row: 'bottom', widthPercent: 20, shape: 'pill', align: 'center', backgroundColor: '#C83B2B', textColor: '#FFFFFF', text: '• INFORMATIVO' },
        { type: 'ticker', row: 'bottom', widthPercent: 44, shape: 'flat', align: 'left', backgroundColor: '#09152B', textColor: '#E2E8F0', text: 'Ofertas fresquinhas todos os dias • Consulte o balcão • Wi-Fi gratuito para clientes' },
        { type: 'clock', row: 'bottom', widthPercent: 16, shape: 'flat', align: 'center', backgroundColor: '#0B1B36', textColor: '#FFFFFF' }
      ],
      timezone: 'America/Sao_Paulo',
      language: 'pt',
      textScale: 1,
      logoScale: 1
    }
  },
  {
    key: 'broadcast-classic',
    name: 'Barra TV Clássica · Hora, Clima e Cotações',
    description: 'Faixa única limpa e profissional para recepções, escritórios e clínicas.',
    badge: 'Clássico',
    config: {
      enabled: true,
      templateKey: 'company-info',
      layoutStyle: 'classic',
      backgroundColor: '#0F172A',
      textColor: '#FFFFFF',
      accentColor: '#2B6FD6',
      logoAccentShape: 'none',
      widgets: ['logo', 'clock', 'weather', 'quotes'],
      currencyPairs: ['USD/BRL', 'EUR/BRL'],
      timezone: 'America/Sao_Paulo',
      language: 'pt',
      textScale: 1,
      logoScale: 1,
      separatorStyle: 'chevron'
    }
  },
  {
    key: 'modern-cards',
    name: 'Cartões Arredondados Modernos',
    description: 'Cada widget aparece em um cartão separado com leitura rápida à distância.',
    badge: 'Cartões',
    config: {
      enabled: true,
      templateKey: 'cards-bar',
      layoutStyle: 'cards-bar',
      backgroundColor: '#0B1324',
      textColor: '#FFFFFF',
      accentColor: '#2563EB',
      logoAccentShape: 'none',
      widgets: ['logo', 'clock', 'weather'],
      currencyPairs: ['USD/BRL', 'EUR/BRL'],
      timezone: 'America/Sao_Paulo',
      language: 'pt',
      textScale: 1,
      logoScale: 1
    }
  },
  {
    key: 'qr-promo',
    name: 'Promoção com QR Code',
    description: 'Chamada comercial com QR Code pronto para cardápio, WhatsApp ou aplicativo.',
    badge: 'QR Code',
    config: {
      enabled: true,
      templateKey: 'qr-promo-bar',
      layoutStyle: 'qr-promo-bar',
      backgroundColor: '#0B2545',
      textColor: '#FFFFFF',
      accentColor: '#22C55E',
      bannerAlign: 'left',
      bannerText: 'Ofertas da semana!',
      bannerMessages: ['Ofertas da semana!'],
      qrUrl: 'https://tecplay.com.br',
      qrLabel: 'Aponte a câmera',
      widgets: ['qrcode', 'clock', 'logo'],
      timezone: 'America/Sao_Paulo',
      language: 'pt',
      textScale: 1,
      logoScale: 1
    }
  }
]);

window.FOOTER_TIMEZONE_GROUPS = FOOTER_TIMEZONE_GROUPS;
window.footerTimezoneOptionsMarkup = footerTimezoneOptionsMarkup;
window.FOOTER_LIBRARY_PRESETS = FOOTER_LIBRARY_PRESETS;

const footerLibraryState = {
  resources: [],
  mediaAssets: [],
  weatherResources: [],
  activeTab: 'models',
  search: ''
};

function footerPreviewHtml(config = {}, mediaAssets = [], weatherResources = []) {
  const f = config || {};
  const layoutStyle = ['classic', 'split-banner', 'ticker-bar', 'cards-bar', 'qr-promo-bar', 'modular', 'canvas'].includes(f.layoutStyle) ? f.layoutStyle : 'classic';
  const logoAsset = mediaAssets.find((a) => a.id === f.logoAssetId);
  const weatherItem = weatherResources.find((w) => w.id === f.weatherResourceId);
  const barHtml = footerTvBarMarkup({
    widgets: Array.isArray(f.widgets) && f.widgets.length ? f.widgets : ['logo', 'clock', 'weather'],
    currencyPairs: Array.isArray(f.currencyPairs) && f.currencyPairs.length ? f.currencyPairs : ['USD/BRL', 'EUR/BRL'],
    backgroundColor: f.backgroundColor || '#0F172A',
    textColor: f.textColor || '#FFFFFF',
    accentColor: f.accentColor || '#2B6FD6',
    layoutStyle,
    bannerMessages: Array.isArray(f.bannerMessages) && f.bannerMessages.length ? f.bannerMessages : (f.bannerText ? [f.bannerText] : []),
    bannerAlign: f.bannerAlign || 'left',
    bannerMode: f.bannerMode || (layoutStyle === 'ticker-bar' ? 'ticker' : 'static'),
    bannerFont: f.bannerFont || 'system',
    bannerBackgroundColor: f.bannerBackgroundColor || '#12395B',
    bannerTextColor: f.bannerTextColor || '#FFFFFF',
    qrUrl: f.qrUrl || '',
    qrLabel: f.qrLabel || '',
    blocks: Array.isArray(f.blocks) ? f.blocks : [],
    canvasLayers: Array.isArray(f.canvasLayers) ? f.canvasLayers : [],
    logoThumbUrl: footerLogoPreviewUrl(logoAsset),
    logoAccentShape: f.logoAccentShape || (f.logoPill ? 'pill' : 'none'),
    logoPill: Boolean(f.logoPill || f.logoAccentShape === 'pill'),
    textScale: Number(f.textScale || 1),
    logoScale: Number(f.logoScale || 1),
    language: f.language || 'pt',
    separatorStyle: f.separatorStyle || 'chevron',
    separatorColor: f.separatorColor || null,
    weatherLabel: weatherItem?.name || weatherItem?.identifier || '',
    weatherForecast: footerWeatherPreview(weatherItem),
    timezone: f.timezone || 'America/Sao_Paulo'
  });
  const hasTopBlocks = layoutStyle === 'modular' && Array.isArray(f.blocks) && f.blocks.some((b) => b.row === 'top');
  const messages = Array.isArray(f.bannerMessages) && f.bannerMessages.length ? f.bannerMessages : (f.bannerText ? [f.bannerText] : []);
  const isTall = footerHasSplitBanner(layoutStyle, messages) || layoutStyle === 'canvas' || hasTopBlocks;
  return `<div class="tvbar-frame footer-lib-tvbar${isTall ? ' is-split-banner' : ''}">${barHtml}</div>`;
}

function footerLibraryShellMarkup() {
  const t = (s) => escapeHtml(translateText(s));
  const canManage = techPlayModuleCanManage() || state.user?.role === 'SUPER_ADMIN';
  return `<div class="rpt-page content-templates-page footer-lib-page" data-footer-library-view>
      <div class="view-header">
        <div>
          <h2>${t('Rodapés')}</h2>
          <p>${t('Crie, personalize e gerencie rodapés reutilizáveis. Na diagramação da playlist, basta escolher um modelo e fazer ajustes finos de logo, fuso horário e clima.')}</p>
        </div>
        <div class="actions">
          ${canManage ? `<button type="button" class="btn btn-primary" data-footer-lib-new>${icon('plus')}<span>${t('Novo rodapé')}</span></button>` : ''}
        </div>
      </div>
      <section class="panel content-templates-view">
        <div data-footer-library-body><div class="empty">${t('Carregando biblioteca de rodapés...')}</div></div>
      </section>
    </div>`;
}

function renderFooterLibraryBody(root) {
  const body = root?.querySelector('[data-footer-library-body]');
  if (!body) return;
  const t = (s) => escapeHtml(translateText(s));
  const canManage = techPlayModuleCanManage() || state.user?.role === 'SUPER_ADMIN';
  const saved = footerLibraryState.resources || [];
  const media = footerLibraryState.mediaAssets || [];
  const weather = footerLibraryState.weatherResources || [];
  const activeTab = footerLibraryState.activeTab === 'mine' ? 'mine' : 'models';
  const q = normalizeSearch(footerLibraryState.search || '');

  const filteredSaved = saved.filter((res) => !q || normalizeSearch(`${res.name || ''} ${FOOTER_STYLE_LABELS[res.config?.layoutStyle || 'classic'] || ''}`).includes(q));
  const filteredPresets = FOOTER_LIBRARY_PRESETS.filter((p) => !q || normalizeSearch(`${p.name} ${p.badge} ${p.description}`).includes(q));

  const savedCards = filteredSaved.length
    ? filteredSaved.map((res) => {
        const cfg = res.config || {};
        const styleLabel = translateText(FOOTER_STYLE_LABELS[cfg.layoutStyle || 'classic'] || 'Faixa clássica');
        const tzLabel = footerTimezoneLabel(cfg.timezone || 'America/Sao_Paulo');
        const weatherObj = weather.find((w) => w.id === cfg.weatherResourceId);
        return `<article class="footer-lib-card" data-footer-res-id="${escapeHtml(res.id)}">
          <div class="footer-lib-card-preview">${footerPreviewHtml(cfg, media, weather)}</div>
          <div class="footer-lib-card-body">
            <div class="footer-lib-card-head">
              <strong>${escapeHtml(res.name || 'Rodapé')}</strong>
              <span class="tpl-badge">${escapeHtml(styleLabel)}</span>
            </div>
            <div class="footer-lib-card-meta">
              <span>${icon('clock')} ${escapeHtml(tzLabel)}</span>
              ${weatherObj ? `<span>${icon('weather')} ${escapeHtml(weatherObj.name || weatherObj.identifier)}</span>` : ''}
            </div>
            <div class="actions footer-lib-card-actions">
              ${canManage ? `<button type="button" class="btn btn-secondary btn-sm" data-footer-lib-edit="${escapeHtml(res.id)}">${icon('edit')}<span>${t('Editar')}</span></button>
              <button type="button" class="btn btn-ghost btn-sm" data-footer-lib-dup="${escapeHtml(res.id)}">${icon('copy')}<span>${t('Duplicar')}</span></button>
              <button type="button" class="btn btn-danger btn-sm icon-btn" title="${t('Excluir')}" aria-label="${t('Excluir')}" data-footer-lib-del="${escapeHtml(res.id)}">${icon('trash')}</button>` : ''}
            </div>
          </div>
        </article>`;
      }).join('')
    : `<div class="empty footer-lib-empty"><strong>${t('Nenhum rodapé salvo ainda.')}</strong><span>${t('Use um dos modelos prontos abaixo ou clique em Novo rodapé para criar o seu.')}</span></div>`;

  const presetCards = filteredPresets.length
    ? filteredPresets.map((preset) => `
      <article class="footer-lib-card is-preset" data-footer-preset-key="${escapeHtml(preset.key)}">
        <div class="footer-lib-card-preview">${footerPreviewHtml(preset.config, media, weather)}</div>
        <div class="footer-lib-card-body">
          <div class="footer-lib-card-head">
            <strong>${escapeHtml(translateText(preset.name))}</strong>
            <span class="tpl-badge">${escapeHtml(translateText(preset.badge))}</span>
          </div>
          <p class="muted-copy">${escapeHtml(translateText(preset.description))}</p>
          <div class="actions footer-lib-card-actions">
            ${canManage ? `<button type="button" class="btn btn-primary btn-sm" data-footer-lib-use-preset="${escapeHtml(preset.key)}">${icon('plus')}<span>${t('Salvar na biblioteca')}</span></button>
            <button type="button" class="btn btn-secondary btn-sm" data-footer-lib-edit-preset="${escapeHtml(preset.key)}">${icon('edit')}<span>${t('Personalizar')}</span></button>` : ''}
          </div>
        </div>
      </article>`).join('')
    : `<div class="empty footer-lib-empty">${t('Nenhum rodapé encontrado.')}</div>`;

  const tabNav = `<div class="tpl-tabs-bar footer-lib-tabs-bar">
    <div class="rpt-pills" role="tablist">
      <button type="button" class="rpt-pill${activeTab === 'models' ? ' is-active' : ''}" data-footer-lib-tab="models" aria-pressed="${activeTab === 'models'}">${t('Modelos prontos')} (${FOOTER_LIBRARY_PRESETS.length})</button>
      <button type="button" class="rpt-pill${activeTab === 'mine' ? ' is-active' : ''}" data-footer-lib-tab="mine" aria-pressed="${activeTab === 'mine'}">${t('Meus rodapés')} (${saved.length})</button>
    </div>
    <label class="footer-lib-search">
      ${icon('search')}
      <input type="search" data-footer-lib-search value="${escapeHtml(footerLibraryState.search || '')}" placeholder="${t('Pesquisar rodapé...')}" aria-label="${t('Pesquisar rodapé')}">
    </label>
  </div>`;

  const sectionHtml = activeTab === 'mine'
    ? `<div class="tpl-section">
        <div class="footer-lib-grid">${savedCards}</div>
      </div>`
    : `<div class="tpl-section">
        <div class="footer-lib-grid">${presetCards}</div>
      </div>`;

  body.innerHTML = `${tabNav}${sectionHtml}`;
  requestAnimationFrame(() => fitTvBars(body));
}

async function hydrateFooterLibraryView(root) {
  if (!root) return;
  const base = techPlayModuleBasePath();
  if (!base || (state.user?.role === 'SUPER_ADMIN' && !state.organizationId && !state.playlistOrganizationId)) {
    const body = root.querySelector('[data-footer-library-body]');
    if (body) body.innerHTML = `<div class="empty">${escapeHtml(translateText('Selecione uma empresa para gerenciar os rodapés da biblioteca.'))}</div>`;
    return;
  }
  root.dataset.footerHydrated = 'loading';
  try {
    const [modRes, mediaRes, weatherRes] = await Promise.all([
      request(techPlayModulePath('footer')),
      requestCached(`${base}/media?includeFolders=1&mediaType=IMAGE`).catch(() => ({ assets: [] })),
      requestCached(techPlayModulePath('weather')).catch(() => ({ resources: [] }))
    ]);
    if (!root.isConnected) return;
    footerLibraryState.resources = modRes.resources || [];
    footerLibraryState.mediaAssets = mediaRes.assets || [];
    footerLibraryState.weatherResources = weatherRes.resources || [];
    root.dataset.footerHydrated = 'ready';
    renderFooterLibraryBody(root);
  } catch (error) {
    root.dataset.footerHydrated = 'error';
    const body = root.querySelector('[data-footer-library-body]');
    if (body) body.innerHTML = `<div class="empty">${escapeHtml(error.message || 'Erro ao carregar rodapés.')}</div>`;
  }
}

async function openFooterLibraryEditorModal(existingResource = null, presetConfig = null, initialName = '') {
  const base = techPlayModuleBasePath();
  const [mediaRes, weatherRes] = await Promise.all([
    requestCached(`${base}/media?includeFolders=1&mediaType=IMAGE`).catch(() => ({ assets: [] })),
    requestCached(techPlayModulePath('weather')).catch(() => ({ resources: [] }))
  ]);
  const mediaAssets = mediaRes.assets || [];
  const weatherResources = weatherRes.resources || [];
  const sourceCfg = {
    enabled: true,
    ...(presetConfig || existingResource?.config || FOOTER_LIBRARY_PRESETS[0].config),
    enabled: true
  };
  const initialLayers = typeof window.footerConfigToCanvasLayers === 'function'
    ? window.footerConfigToCanvasLayers(sourceCfg)
    : (Array.isArray(sourceCfg.canvasLayers) ? sourceCfg.canvasLayers : []);
  const hasQuotesLayer = initialLayers.some((l) => l.type === 'quotes');
  const activeCurrencyPairs = hasQuotesLayer
    ? (Array.isArray(sourceCfg.currencyPairs) && sourceCfg.currencyPairs.length ? sourceCfg.currencyPairs : ['USD/BRL', 'EUR/BRL'])
    : [];
  const bg = sourceCfg.backgroundColor || '#09223B';
  const title = existingResource ? translateText('Editar rodapé') : translateText('Novo rodapé');
  const nameVal = existingResource?.name || initialName || translateText('Meu rodapé');
  const logoOptions = mediaAssets.filter((a) => a.media_type === 'IMAGE').map((a) => `<option value="${escapeHtml(a.id)}" ${sourceCfg.logoAssetId === a.id ? 'selected' : ''}>${escapeHtml(a.original_filename || a.name || 'Imagem')}</option>`).join('');
  const weatherOptions = weatherResources.map((w) => `<option value="${escapeHtml(w.id)}" ${sourceCfg.weatherResourceId === w.id ? 'selected' : ''}>${escapeHtml(w.name || w.identifier || 'Cidade')}</option>`).join('');
  const timezoneOptions = footerTimezoneOptionsMarkup(sourceCfg.timezone || 'America/Sao_Paulo');
  const t = (s) => escapeHtml(translateText(s));

  const formHtml = `
    <div class="fc-lib-studio-wrap">
      <div class="fc-lib-topbar">
        <label class="fc-lib-field fc-lib-field--name">
          <span>${t('Nome do rodapé')}</span>
          <input name="footerLibName" maxlength="160" required value="${escapeHtml(nameVal)}" placeholder="${t('Ex.: Rodapé Recepção · Brasil')}">
        </label>
        <label class="fc-lib-field fc-lib-field--bg">
          <span>${t('Fundo')}</span>
          <span class="fc-lib-bg-row">
            <input type="color" name="footerBackground" value="${escapeHtml(bg)}">
            <span class="fc-color-hex" data-fc-bg-hex>${escapeHtml(bg)}</span>
          </span>
        </label>
        <div class="fc-lib-field fc-lib-field--logo">
          <span>${t('Logo da empresa')}</span>
          <div class="frame-footer-logo-row">
            <select name="footerLogo" aria-label="${t('Logo da empresa')}"><option value="">${t('Sem logo')}</option>${logoOptions}</select>
            <button type="button" class="btn btn-secondary btn-sm" data-action="footer-logo-upload">${icon('upload')}<span>${t('Enviar')}</span></button>
            <input type="file" accept="image/png,image/jpeg,image/webp" data-footer-logo-file hidden>
          </div>
          <small data-footer-logo-description aria-live="polite"></small>
        </div>
        <label class="fc-lib-field">
          <span>${t('Fuso horário')}</span>
          <select name="footerTimezone" aria-label="${t('Fuso horário')}">${timezoneOptions}</select>
        </label>
        <div class="fc-lib-field" data-footer-option-for="weather">${footerCityPickerMarkup(weatherOptions, t('Selecione uma cidade'), localizedText('Busque uma cidade ou selecione um estado para filtrar.','Search for a city or select a state to narrow the results.','Busca una ciudad o selecciona un estado para filtrar.'))}</div>
        <fieldset class="frame-footer-quotes"><legend>${localizedText('Cotações','Exchange rates','Cotizaciones')}</legend>${[['USD/BRL', 'Dólar (USD/BRL)'], ['EUR/BRL', 'Euro (EUR/BRL)'], ['GBP/BRL', 'Libra (GBP/BRL)']].map(([pair, label]) => `<label><input type="checkbox" name="currencyPair" value="${pair}" ${activeCurrencyPairs.includes(pair) ? 'checked' : ''}> ${t(label)}</label>`).join('')}</fieldset>
        <label class="fc-lib-field fc-lib-field--lang">
          <span>${t('Idioma')}</span>
          <select name="footerLanguage" aria-label="${t('Idioma')}">${[['pt', 'PT'], ['en', 'EN'], ['es', 'ES']].map(([v, l]) => `<option value="${v}" ${(sourceCfg.language || 'pt') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        </label>
      </div>
      ${typeof window.footerCanvasEditorMarkup === 'function' ? window.footerCanvasEditorMarkup(initialLayers, true) : ''}
    </div>
  `;

  openModal(title, formHtml, translateText('Salvar rodapé'), async () => {
    const modal = document.getElementById('activeModal');
    const name = String(modal.querySelector('[name="footerLibName"]')?.value || '').trim();
    if (!name) throw new Error(translateText('Informe um nome para o rodapé.'));
    const canvasLayers = typeof window.readFooterCanvasLayersFromModal === 'function' ? window.readFooterCanvasLayersFromModal(modal) : [];
    if (!canvasLayers.length) throw new Error(translateText('Adicione pelo menos uma camada ao rodapé antes de salvar.'));
    const widgetTypes = [...new Set(canvasLayers.map((l) => (l.type === 'date' ? 'clock' : l.type)).filter((k) => ['logo', 'clock', 'weather', 'quotes', 'qrcode'].includes(k)))];
    const config = {
      enabled: true,
      templateKey: 'canvas',
      layoutStyle: 'canvas',
      backgroundColor: modal.querySelector('[name="footerBackground"]')?.value || '#09223B',
      textColor: '#FFFFFF',
      accentColor: '#38BDF8',
      canvasLayers,
      currencyPairs: [...modal.querySelectorAll('[name="currencyPair"]:checked')].map(input => input.value),
      logoAssetId: modal.querySelector('[name="footerLogo"]')?.value || null,
      weatherResourceId: modal.querySelector('[name="footerWeather"]')?.value || null,
      timezone: modal.querySelector('[name="footerTimezone"]')?.value || 'America/Sao_Paulo',
      language: ['en', 'es'].includes(modal.querySelector('[name="footerLanguage"]')?.value) ? modal.querySelector('[name="footerLanguage"]').value : 'pt',
      widgets: widgetTypes.length ? widgetTypes : ['logo', 'clock']
    };
    const endpoint = existingResource
      ? techPlayModulePath('footer', `/resources/${encodeURIComponent(existingResource.id)}`)
      : techPlayModulePath('footer', '/resources');
    await request(endpoint, {
      method: existingResource ? 'PATCH' : 'POST',
      body: JSON.stringify({ name, resourceType: 'footer', config })
    });
    toast(translateText(existingResource ? 'Rodapé atualizado na biblioteca.' : 'Rodapé salvo na biblioteca.'));
    const root = document.querySelector('[data-footer-library-view]');
    if (root) await hydrateFooterLibraryView(root);
  }, 'btn-primary', 'frame-editor-modal footer-library-editor-modal');

  const modal = document.getElementById('activeModal');
  if (!modal) return;
  const studio = modal.querySelector('[data-footer-canvas-studio]');
  const syncLogoAndStage = (changedField = null) => {
    if (!studio) return;
    const logoId = modal.querySelector('[name="footerLogo"]')?.value || '';
    const bgHex = modal.querySelector('[data-fc-bg-hex]');
    const bgVal = modal.querySelector('[name="footerBackground"]')?.value || '';
    if (bgHex && bgVal) bgHex.textContent = bgVal.toUpperCase();
    const logoAsset = mediaAssets.find((a) => a.id === logoId);
    studio.dataset.logoThumbUrl = footerLogoPreviewUrl(logoAsset);
    if (changedField && typeof window.ensureFooterCanvasLayer === 'function') {
      if (changedField === 'logo' && logoId) window.ensureFooterCanvasLayer(modal, 'logo');
      if (changedField === 'weather' && modal.querySelector('[name="footerWeather"]')?.value) window.ensureFooterCanvasLayer(modal, 'weather');
      if (changedField === 'quotes' && modal.querySelector('[name="currencyPair"]:checked')) window.ensureFooterCanvasLayer(modal, 'quotes');
    }
    if (typeof window.syncFooterCanvasStudio === 'function') window.syncFooterCanvasStudio(modal);
  };
  modal.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="footer-logo-upload"]')) {
      event.preventDefault();
      modal.querySelector('[data-footer-logo-file]')?.click();
      return;
    }
  });
  modal.addEventListener('change', (event) => {
    const target = event.target;
    syncFooterBannerStyle(target, modal);
    if (target.matches('[data-footer-logo-file]')) {
      const file = target.files?.[0];
      if (!file) return;
      const formData = new FormData();
      formData.append('files', file, file.name);
      fetch(`${techPlayModuleBasePath()}/media`, { method: 'POST', body: formData, credentials: 'same-origin', headers: tabRequestHeaders() })
        .then(async (res) => { const data = await res.json().catch(() => ({})); if (!res.ok) throw new Error(data.message || 'Erro ao enviar logo.'); return data; })
        .then((data) => {
          const uploaded = data.assets?.[0];
          if (!uploaded) return;
          mediaAssets.unshift(uploaded);
          const select = modal.querySelector('[name="footerLogo"]');
          if (select) {
            const opt = document.createElement('option');
            opt.value = uploaded.id;
            opt.textContent = uploaded.original_filename || uploaded.name || file.name;
            select.append(opt);
            select.value = uploaded.id;
          }
          syncLogoAndStage('logo');
          toast(translateText('Logo enviada e selecionada no rodapé.'));
        })
        .catch((err) => toast(err.message, true))
        .finally(() => { target.value = ''; });
      return;
    }
    if (target.matches('[name="footerLogo"]')) {
      syncLogoAndStage('logo');
    } else if (target.matches('[name="footerWeather"]')) {
      syncLogoAndStage('weather');
    } else if (target.matches('[name="currencyPair"]')) {
      syncLogoAndStage(target.checked ? 'quotes' : null);
    } else if (target.matches('[name="footerBackground"], [name="footerTimezone"], [name="footerLanguage"]')) {
      syncLogoAndStage();
    }
  });
  modal.addEventListener('input', (event) => {
    if (event.target.matches('[name="footerBackground"]')) syncLogoAndStage();
  });
  syncLogoAndStage();
}

function collectFooterConfigFromModal(formElement, resourceId = '') {
  const widgets = [...formElement.querySelectorAll('[data-footer-widget-chip]')].map((chip) => chip.dataset.footerWidgetChip);
  const bannerMessages = String(formElement.querySelector('[name="footerBannerMessages"]')?.value || '').split(/\r?\n/).map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 10);
  const modularBlocks = typeof readFooterBlocksFromModal === 'function' ? readFooterBlocksFromModal(formElement) : [];
  const canvasLayers = typeof window.readFooterCanvasLayersFromModal === 'function' ? window.readFooterCanvasLayersFromModal(formElement) : [];
  const qrUrl = String(formElement.querySelector('[name="footerQrUrl"]')?.value || '').trim();
  const qrLabel = String(formElement.querySelector('[name="footerQrLabel"]')?.value || '').trim();
  const currencyPairs = [...formElement.querySelectorAll('[name="currencyPair"]:checked')].map((input) => input.value);
  const logoAssetId = formElement.querySelector('[name="footerLogo"]')?.value || null;
  const logoAccentShape = formElement.querySelector('[name="footerLogoShape"]')?.value || 'none';
  const logoPill = logoAccentShape === 'pill' || formElement.querySelector('[name="footerLogoPill"]')?.checked === true;
  const footerLayoutStyle = formElement.querySelector('[name="footerLayoutStyle"]')?.value || 'classic';
  const bannerAlign = formElement.querySelector('[name="footerBannerAlign"]')?.value || 'left';
  const bannerMode = formElement.querySelector('[name="footerBannerMode"]')?.value || 'static';
  if (widgets.length === 0 && bannerMessages.length === 0 && modularBlocks.length === 0 && canvasLayers.length === 0 && !qrUrl) {
    throw new Error(translateText('Selecione pelo menos uma informação ou digite um aviso para exibir no rodapé.'));
  }
  return {
    enabled: true,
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
    weatherResourceId: formElement.querySelector('[name="footerWeather"]')?.value || null,
    timezone: formElement.querySelector('[name="footerTimezone"]')?.value || 'America/Sao_Paulo',
    widgets,
    currencyPairs
  };
}

function bindStandaloneFooterEditorEvents(modal, mediaAssets, weatherResources) {
  const renderPreview = (preferredOrder = null) => {
    syncFooterLogoDescription(modal, mediaAssets);
    const checked = new Set([...modal.querySelectorAll('[name="footerWidget"]:checked')].map((i) => i.value));
    const currentChips = [...modal.querySelectorAll('[data-footer-widget-chip]')].map((c) => c.dataset.footerWidgetChip);
    const baseOrder = Array.isArray(preferredOrder) ? preferredOrder : (currentChips.length ? currentChips : ['logo', 'clock', 'weather', 'quotes', 'qrcode']);
    const widgets = [...new Set([...baseOrder, ...checked])].filter((k) => checked.has(k));
    const layoutStyle = modal.querySelector('[name="footerLayoutStyle"]')?.value || 'classic';
    const modularBox = modal.querySelector('[data-footer-modular-box]');
    if (modularBox) modularBox.hidden = layoutStyle !== 'modular';
    const canvasBox = modal.querySelector('[data-footer-canvas-box]');
    if (canvasBox) canvasBox.hidden = layoutStyle !== 'canvas';
    const bg = modal.querySelector('[name="footerBackground"]')?.value || '#0F172A';
    const tx = modal.querySelector('[name="footerText"]')?.value || '#FFFFFF';
    const ac = modal.querySelector('[name="footerAccent"]')?.value || '#2B6FD6';
    const logoId = modal.querySelector('[name="footerLogo"]')?.value || '';
    const bgHex = modal.querySelector('[data-fc-bg-hex]');
    const bgVal = modal.querySelector('[name="footerBackground"]')?.value || '';
    if (bgHex && bgVal) bgHex.textContent = bgVal.toUpperCase();
    const logoAsset = mediaAssets.find((a) => a.id === logoId);
    const weatherId = modal.querySelector('[name="footerWeather"]')?.value || '';
    const weatherItem = weatherResources.find((w) => w.id === weatherId);
    const weatherForecast = footerWeatherPreview(weatherItem, modal, () => renderPreview());
    modal._footerWeatherForecast = weatherForecast;
    if (layoutStyle === 'canvas' && typeof window.syncFooterCanvasStudio === 'function') window.syncFooterCanvasStudio(modal);
    const bannerMessages = String(modal.querySelector('[name="footerBannerMessages"]')?.value || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const blocks = typeof readFooterBlocksFromModal === 'function' ? readFooterBlocksFromModal(modal) : [];
    const canvasLayers = typeof window.readFooterCanvasLayersFromModal === 'function' ? window.readFooterCanvasLayersFromModal(modal) : [];
    const tvBar = modal.querySelector('[data-footer-tv-bar]');
    if (tvBar) {
      tvBar.classList.toggle('is-split-banner', footerHasSplitBanner(layoutStyle, bannerMessages) || ['modular', 'canvas'].includes(layoutStyle));
      tvBar.innerHTML = footerTvBarMarkup({
        widgets,
        currencyPairs: [...modal.querySelectorAll('[name="currencyPair"]:checked')].map((i) => i.value),
        backgroundColor: bg,
        textColor: tx,
        accentColor: ac,
        layoutStyle,
        bannerMessages,
        bannerAlign: modal.querySelector('[name="footerBannerAlign"]')?.value || 'left',
        bannerMode: modal.querySelector('[name="footerBannerMode"]')?.value || 'static',
        bannerFont: footerBannerFontKey(modal.querySelector('[name="footerBannerFont"]')?.value),
        bannerBackgroundColor: modal.querySelector('[name="footerBannerBackground"]')?.value || '#12395B',
        bannerTextColor: modal.querySelector('[name="footerBannerText"]')?.value || '#FFFFFF',
        qrUrl: modal.querySelector('[name="footerQrUrl"]')?.value || '',
        qrLabel: modal.querySelector('[name="footerQrLabel"]')?.value || '',
        blocks,
        canvasLayers,
        logoThumbUrl: footerLogoPreviewUrl(logoAsset),
        logoAccentShape: modal.querySelector('[name="footerLogoShape"]')?.value || 'none',
        textScale: Number(modal.querySelector('[name="footerTextScale"]')?.value || 1),
        logoScale: Number(modal.querySelector('[name="footerLogoScale"]')?.value || 1),
        language: modal.querySelector('[name="footerLanguage"]')?.value || 'pt',
        separatorStyle: modal.querySelector('[name="footerSeparatorStyle"]')?.value || 'chevron',
        separatorColor: modal.querySelector('[name="footerSeparatorSameAccent"]')?.checked === false ? modal.querySelector('[name="footerSeparatorColor"]')?.value || null : null,
        weatherLabel: weatherItem?.name || weatherItem?.identifier || '',
        weatherForecast,
        timezone: modal.querySelector('[name="footerTimezone"]')?.value || 'America/Sao_Paulo'
      });
      requestAnimationFrame(() => fitTvBars(tvBar));
    }
    const chipHost = modal.querySelector('[data-footer-preview-widgets]');
    if (chipHost) {
      const chipLabels = { logo: 'Logo', clock: 'Hora', weather: 'Clima', quotes: 'Cotações', qrcode: 'QR Code' };
      chipHost.innerHTML = widgets.map((k, idx) => `<div class="frame-footer-widget-chip" data-footer-widget-chip="${k}" draggable="true" tabindex="0"><span>${escapeHtml(translateText(chipLabels[k] || k))}</span><button type="button" data-footer-chip-move="left" ${idx === 0 ? 'disabled' : ''}>‹</button><button type="button" data-footer-chip-move="right" ${idx === widgets.length - 1 ? 'disabled' : ''}>›</button></div>`).join('');
    }
    modal.querySelectorAll('[data-footer-color-hex]').forEach((el) => {
      const key = el.dataset.footerColorHex;
      const val = key === 'background' ? bg : key === 'text' ? tx : ac;
      el.textContent = String(val).toUpperCase();
    });
  };

  if (typeof window.initFooterCanvasEditor === 'function') {
    window.initFooterCanvasEditor(modal, () => renderPreview());
  }

  modal.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="footer-logo-upload"]')) {
      event.preventDefault();
      modal.querySelector('[data-footer-logo-file]')?.click();
      return;
    }
    const colorPreset = event.target.closest('[data-footer-color-preset]');
    if (colorPreset) {
      modal.querySelector('[name="footerBackground"]').value = colorPreset.dataset.bg;
      modal.querySelector('[name="footerText"]').value = colorPreset.dataset.text;
      modal.querySelector('[name="footerAccent"]').value = colorPreset.dataset.accent;
      renderPreview();
      return;
    }
    const moveBtn = event.target.closest('[data-footer-chip-move]');
    if (moveBtn) {
      const chips = [...modal.querySelectorAll('[data-footer-widget-chip]')].map((c) => c.dataset.footerWidgetChip);
      const key = moveBtn.closest('[data-footer-widget-chip]')?.dataset.footerWidgetChip;
      const i = chips.indexOf(key);
      const next = moveBtn.dataset.footerChipMove === 'left' ? i - 1 : i + 1;
      if (i >= 0 && next >= 0 && next < chips.length) {
        chips.splice(i, 1);
        chips.splice(next, 0, key);
        renderPreview(chips);
      }
      return;
    }
    if (event.target.closest('[data-footer-block-add]') && typeof footerBlockCardMarkup === 'function') {
      const list = modal.querySelector('[data-footer-block-list]');
      if (list) {
        list.insertAdjacentHTML('beforeend', footerBlockCardMarkup({ type: 'text', row: 'bottom', width: 25, shape: 'straight', align: 'center', backgroundColor: '#12395B', textColor: '#FFFFFF', text: 'Novo bloco' }, list.children.length));
        renderPreview();
      }
      return;
    }
    const delBlock = event.target.closest('[data-footer-block-remove]');
    if (delBlock) {
      delBlock.closest('[data-footer-block-card]')?.remove();
      renderPreview();
      return;
    }
  });

  modal.addEventListener('change', (event) => {
    const target = event.target;
    syncFooterBannerStyle(target, modal);
    if (target.matches('[data-footer-logo-file]')) {
      const file = target.files?.[0];
      if (!file) return;
      const formData = new FormData();
      formData.append('files', file, file.name);
      fetch(`${techPlayModuleBasePath()}/media`, { method: 'POST', body: formData, credentials: 'same-origin', headers: tabRequestHeaders() })
        .then(async (res) => { const data = await res.json().catch(() => ({})); if (!res.ok) throw new Error(data.message || 'Erro ao enviar logo.'); return data; })
        .then((data) => {
          const uploaded = data.assets?.[0];
          if (!uploaded) return;
          mediaAssets.unshift(uploaded);
          const select = modal.querySelector('[name="footerLogo"]');
          if (select) {
            const opt = document.createElement('option');
            opt.value = uploaded.id;
            opt.textContent = uploaded.original_filename || uploaded.name || file.name;
            select.append(opt);
            select.value = uploaded.id;
          }
          renderPreview();
          toast(translateText('Logo enviada e selecionada no rodapé.'));
        })
        .catch((err) => toast(err.message, true))
        .finally(() => { target.value = ''; });
      return;
    }
    if (target.matches('[name="footerSeparatorSameAccent"]')) {
      const sepColor = modal.querySelector('[name="footerSeparatorColor"]');
      if (sepColor) sepColor.disabled = target.checked;
    }
    renderPreview();
  });
  modal.addEventListener('input', () => renderPreview());
  renderPreview();
}

// Aplica um rodapé da Biblioteca (ou modelo pronto) nos campos do modal de Diagramação.
window.applyFooterConfigToFrameModal = function applyFooterConfigToFrameModal(modal, cfg = {}, updatePreviewCb = null) {
  if (!modal || !cfg) return;
  const setVal = (selector, val) => {
    const el = modal.querySelector(selector);
    if (el && val !== undefined && val !== null) el.value = String(val);
  };
  const layoutStyle = cfg.layoutStyle || 'classic';
  setVal('[name="footerTemplate"]', cfg.templateKey || 'custom');
  setVal('[name="footerLayoutStyle"]', layoutStyle);
  setVal('[name="footerBackground"]', cfg.backgroundColor || '#0F172A');
  setVal('[name="footerText"]', cfg.textColor || '#FFFFFF');
  setVal('[name="footerAccent"]', cfg.accentColor || '#2B6FD6');
  setVal('[name="footerBannerBackground"]', cfg.bannerBackgroundColor || '#12395B');
  setVal('[name="footerBannerText"]', cfg.bannerTextColor || '#FFFFFF');
  setVal('[name="footerBannerAlign"]', cfg.bannerAlign || 'left');
  setVal('[name="footerBannerMode"]', cfg.bannerMode || (layoutStyle === 'ticker-bar' ? 'ticker' : 'static'));
  setVal('[name="footerBannerFont"]', footerBannerFontKey(cfg.bannerFont));
  syncFooterFontPickers(modal);
  setVal('[name="footerBannerRotation"]', cfg.bannerRotationSeconds || 12);
  const messages = Array.isArray(cfg.bannerMessages) && cfg.bannerMessages.length ? cfg.bannerMessages.join('\n') : (cfg.bannerText || '');
  setVal('[name="footerBannerMessages"]', messages);
  setVal('[name="footerQrUrl"]', cfg.qrUrl || '');
  setVal('[name="footerQrLabel"]', cfg.qrLabel || '');
  setVal('[name="footerLogoShape"]', cfg.logoAccentShape || (cfg.logoPill ? 'pill' : 'none'));
  setVal('[name="footerTextScale"]', cfg.textScale || 1);
  setVal('[name="footerLogoScale"]', cfg.logoScale || 1);
  setVal('[name="footerLanguage"]', cfg.language || 'pt');
  setVal('[name="footerSeparatorStyle"]', cfg.separatorStyle || 'chevron');
  if (cfg.logoAssetId) setVal('[name="footerLogo"]', cfg.logoAssetId);
  if (cfg.weatherResourceId) setVal('[name="footerWeather"]', cfg.weatherResourceId);
  if (cfg.timezone) setVal('[name="footerTimezone"]', cfg.timezone);

  const derivedCanvasWidgets = layoutStyle === 'canvas' && Array.isArray(cfg.canvasLayers)
    ? [...new Set(cfg.canvasLayers.map((l) => (l.type === 'date' ? 'clock' : l.type)).filter((k) => ['logo', 'clock', 'weather', 'quotes', 'qrcode'].includes(k)))]
    : [];
  const widgets = derivedCanvasWidgets.length
    ? derivedCanvasWidgets
    : (Array.isArray(cfg.widgets) && cfg.widgets.length ? cfg.widgets : ['logo', 'clock', 'weather']);
  modal.querySelectorAll('[name="footerWidget"]').forEach((input) => {
    input.checked = widgets.includes(input.value);
  });
  const pairs = Array.isArray(cfg.currencyPairs) ? cfg.currencyPairs : ['USD/BRL', 'EUR/BRL'];
  modal.querySelectorAll('[name="currencyPair"]').forEach((input) => {
    input.checked = pairs.includes(input.value);
  });

  if (layoutStyle === 'modular' && typeof footerBlockCardMarkup === 'function') {
    const list = modal.querySelector('[data-footer-block-list]');
    if (list) {
      const blocks = Array.isArray(cfg.blocks) ? cfg.blocks : [];
      list.innerHTML = blocks.map((b, i) => footerBlockCardMarkup(b, i)).join('');
    }
  }
  if (layoutStyle === 'canvas') {
    const fcJson = modal.querySelector('[data-fc-json]');
    if (fcJson) {
      fcJson.value = JSON.stringify(Array.isArray(cfg.canvasLayers) ? cfg.canvasLayers : []);
      fcJson.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  if (typeof updatePreviewCb === 'function') updatePreviewCb(widgets);
};

// Encadeia loadProgrammingPlaceholder para a nova aba Biblioteca → Rodapés
const footerLibBasePlaceholder = loadProgrammingPlaceholder;
loadProgrammingPlaceholder = function loadProgrammingPlaceholderWithFooterLibrary(section) {
  if (section === 'footer') return footerLibraryShellMarkup();
  return footerLibBasePlaceholder(section);
};

uiOnContentRender((rootEl) => {
  rootEl.querySelectorAll('[data-footer-library-view]').forEach((root) => {
    if (!root.dataset.footerHydrated) void hydrateFooterLibraryView(root);
  });
});

document.addEventListener('click', async (event) => {
  if (!(event.target instanceof Element)) return;
  const openLibBtn = event.target.closest('[data-action="open-footer-library"]');
  if (openLibBtn) {
    event.preventDefault();
    if (typeof closeModal === 'function') closeModal();
    state.view = 'contents';
    state.contentSection = 'footer';
    state.contentsExpanded = true;
    await renderView();
    return;
  }
  const tabBtn = event.target.closest('[data-footer-lib-tab]');
  if (tabBtn) {
    event.preventDefault();
    footerLibraryState.activeTab = tabBtn.dataset.footerLibTab === 'mine' ? 'mine' : 'models';
    const root = tabBtn.closest('[data-footer-library-view]');
    if (root) renderFooterLibraryBody(root);
    return;
  }
  const newBtn = event.target.closest('[data-footer-lib-new]');
  if (newBtn) {
    event.preventDefault();
    await openFooterLibraryEditorModal(null, FOOTER_LIBRARY_PRESETS[0].config, translateText('Novo rodapé'));
    return;
  }
  const editBtn = event.target.closest('[data-footer-lib-edit]');
  if (editBtn) {
    event.preventDefault();
    const res = footerLibraryState.resources.find((r) => r.id === editBtn.dataset.footerLibEdit);
    if (res) await openFooterLibraryEditorModal(res);
    return;
  }
  const dupBtn = event.target.closest('[data-footer-lib-dup]');
  if (dupBtn) {
    event.preventDefault();
    const res = footerLibraryState.resources.find((r) => r.id === dupBtn.dataset.footerLibDup);
    if (!res) return;
    try {
      await request(techPlayModulePath('footer', '/resources'), {
        method: 'POST',
        body: JSON.stringify({ name: `${res.name} (${translateText('cópia')})`, resourceType: 'footer', config: res.config || {} })
      });
      toast(translateText('Rodapé duplicado na biblioteca.'));
      const root = document.querySelector('[data-footer-library-view]');
      if (root) await hydrateFooterLibraryView(root);
    } catch (err) { toast(err.message, true); }
    return;
  }
  const delBtn = event.target.closest('[data-footer-lib-del]');
  if (delBtn) {
    event.preventDefault();
    if (!confirm(translateText('Excluir este rodapé da biblioteca?'))) return;
    try {
      await request(techPlayModulePath('footer', `/resources/${encodeURIComponent(delBtn.dataset.footerLibDel)}`), { method: 'DELETE' });
      toast(translateText('Rodapé excluído.'));
      const root = document.querySelector('[data-footer-library-view]');
      if (root) await hydrateFooterLibraryView(root);
    } catch (err) { toast(err.message, true); }
    return;
  }
  const usePresetBtn = event.target.closest('[data-footer-lib-use-preset]');
  if (usePresetBtn) {
    event.preventDefault();
    const preset = FOOTER_LIBRARY_PRESETS.find((p) => p.key === usePresetBtn.dataset.footerLibUsePreset);
    if (!preset) return;
    try {
      await request(techPlayModulePath('footer', '/resources'), {
        method: 'POST',
        body: JSON.stringify({ name: translateText(preset.name), resourceType: 'footer', config: preset.config })
      });
      toast(translateText('Modelo salvo em Meus rodapés.'));
      const root = document.querySelector('[data-footer-library-view]');
      if (root) await hydrateFooterLibraryView(root);
    } catch (err) { toast(err.message, true); }
    return;
  }
  const editPresetBtn = event.target.closest('[data-footer-lib-edit-preset]');
  if (editPresetBtn) {
    event.preventDefault();
    const preset = FOOTER_LIBRARY_PRESETS.find((p) => p.key === editPresetBtn.dataset.footerLibEditPreset);
    if (preset) await openFooterLibraryEditorModal(null, preset.config, translateText(preset.name));
  }
});

document.addEventListener('input', (event) => {
  if (!(event.target instanceof Element)) return;
  const search = event.target.closest('[data-footer-lib-search]');
  if (!search) return;
  footerLibraryState.search = search.value || '';
  const root = search.closest('[data-footer-library-view]');
  if (root) {
    const pos = search.selectionStart;
    renderFooterLibraryBody(root);
    const next = root.querySelector('[data-footer-lib-search]');
    if (next) { next.focus(); if (pos !== null) next.setSelectionRange(pos, pos); }
  }
});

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
  return (templates || []).map((template) => {
    const orientation = String(template.orientation || '').toLowerCase() === 'vertical' || /-vertical$|portrait/i.test(String(template.key || '')) ? 'VERTICAL' : 'HORIZONTAL';
    return '<article class="news-template-card" data-content-orientation="' + orientation + '"><div class="news-template-card-preview">' + newsTemplatePreviewMarkup(template) + '</div><div class="news-template-card-body"><div><h3>' + escapeHtml(template.name) + '</h3><p>' + escapeHtml(template.description) + '</p></div><button class="btn btn-primary" data-action="news-use-template" data-template-key="' + escapeHtml(template.key) + '">' + icon('edit') + '<span>Usar template</span></button></div></article>';
  }).join('');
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
  const scheduleOrgId = item.organization_id || state.organizationId || state.playlistOrganizationId || state.user?.organizationId || '';
  const scheduleAction = item.rendered_asset_id ? '<button class="btn btn-ghost icon-btn playlist-schedule-trigger" title="Agendar notícia" aria-label="Agendar notícia" data-action="media-asset-schedule" data-asset-id="' + escapeHtml(item.rendered_asset_id) + '" data-org-id="' + escapeHtml(scheduleOrgId) + '">' + icon('schedule') + '</button>' : '';
  const associationAction = !context && item.rendered_asset_id ? '<button class="btn btn-primary icon-btn" title="Associar notícia a uma playlist" aria-label="Associar notícia a uma playlist" data-action="library-associate" data-association-kind="asset" data-asset-id="' + escapeHtml(item.rendered_asset_id) + '" data-org-id="' + escapeHtml(scheduleOrgId) + '">' + icon('plus') + '</button>' : '';
  const editAction = '<button class="btn btn-ghost icon-btn" title="Editar notícia" aria-label="Editar notícia" data-action="news-edit" data-news-id="' + escapeHtml(item.id) + '">' + icon('edit') + '</button>';
  const rssPreviewAction = '<button class="btn btn-ghost icon-btn" title="Pré-visualizar notícias do RSS" aria-label="Pré-visualizar notícias do RSS" data-action="news-rss-preview" data-news-id="' + escapeHtml(item.id) + '">' + icon('eye') + '</button>';
  const deleteAction = '<button class="btn btn-danger icon-btn" title="Excluir notícia" aria-label="Excluir notícia" data-action="news-delete" data-news-id="' + escapeHtml(item.id) + '">' + icon('trash') + '</button>';
  const actions = context ? scheduleAction + editAction + rssPreviewAction + deleteAction : scheduleAction + associationAction + editAction + rssPreviewAction + '<button class="btn btn-ghost icon-btn ' + (item.favorite ? 'active' : '') + '" title="Alternar favorito" aria-label="Alternar favorito" data-action="news-toggle-favorite" data-news-id="' + escapeHtml(item.id) + '">' + icon('star') + '</button>' + deleteAction;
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
  return '<section class="panel news-templates-panel"><div class="panel-header"><div><h3>Templates disponíveis</h3><small>Escolha um layout pronto para criar uma notícia</small></div></div><div class="news-template-grid">' + newsTemplateCards(data.templates || []) + '</div></section><section class="panel news-items-panel"><div class="panel-header"><div><h3>Minhas notícias</h3><small>' + (search ? 'Resultados para “' + escapeHtml(search) + '”' : 'Conteúdos criados para esta empresa') + '</small></div><small>' + news.length + ' ' + (news.length === 1 ? 'notícia' : 'notícias') + '</small></div><div class="news-card-list">' + (news.length ? news.map((item) => newsCardMarkup(item)).join('') : '<div class="empty"><strong>' + (search ? 'Nenhuma notícia encontrada' : 'Nenhuma notícia criada') + '</strong>' + (search ? 'Tente buscar por outro nome ou canal.' : 'Use um template acima para começar.') + '</div>') + '</div></section>';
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
  const formatDate = (value) => { const dateValue = value ? new Date(value) : null; return dateValue && !Number.isNaN(dateValue.getTime()) ? dateValue.toLocaleString(LANGUAGE_LOCALES[currentLanguage()] || 'pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : translateText('Data não informada'); };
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
  if (!tenantNewsEnabled()) { root.innerHTML = '<div class="panel"><div class="empty">Esta área está disponível para administradores de empresas.</div></div>'; root.dataset.newsHydration = 'ready'; return; }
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
  if (!tenantNewsEnabled()) { root.innerHTML = '<div class="panel"><div class="empty">Esta área está disponível para administradores de empresas.</div></div>'; root.dataset.externalHydration = 'ready'; return; }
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
  return '<div class="news-builder" data-news-form data-news-date="' + escapeHtml(current.news_date || '') + '" data-news-rss-title="' + escapeHtml(rssTitle) + '" data-news-rss-image-url="' + escapeHtml(rssImageUrl) + '" data-news-rss-qr-code-url=""><input type="hidden" name="layout" data-news-layout value="' + layoutValue + '"><div class="news-builder-fields">' + templateField + newsNameField + '<div class="news-auto-content-note"><strong>Conteúdo automático do RSS</strong><span>O título, a data e a imagem principal virão da primeira publicação do canal selecionado. O QR Code abrirá o link dessa notícia. A logo é opcional e, se não for escolhida, a notícia será criada sem logo.</span><small class="muted-copy" data-news-rss-status>Selecione uma fonte RSS para carregar a notícia.</small></div><div class="field"><label>Canal de conteúdo</label><select name="sourceId">' + sourceOptions + '</select></div>' + newsSourceCreateMarkup(sources) + '' + logoPicker + elementTools + favoriteField + '</div><div class="news-builder-right"><div class="news-builder-preview"><div class="news-preview-label">Pré-visualização</div><div class="news-live-preview"></div><small class="muted-copy">A imagem principal vem do RSS.</small><small class="muted-copy news-preview-move-hint" data-news-layout-status>Arraste, redimensione ou selecione um elemento para excluir.</small><button type="button" class="btn btn-ghost news-layout-restore hidden" data-news-restore-elements>Restaurar elementos excluídos</button></div><div class="news-builder-settings">' + settingsFields + '</div></div></div>';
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
// Cadastro da fonte dentro do assistente, para não perder o que já foi preenchido.
function newsSourceCreateMarkup(sources) {
  if (state.user?.role !== 'SUPER_ADMIN' && state.user?.organizationRole !== 'ADMIN') return '<small class="muted-copy">Peça ao administrador para cadastrar novas fontes.</small>';
  const open = !sources.length;
  return `<div class="news-source-create"><button type="button" class="btn btn-ghost${open ? ' hidden' : ''}" data-news-source-toggle>${icon('plus')}Nova fonte</button><div class="news-source-fields${open ? '' : ' hidden'}" data-news-source-fields><div class="field"><label>Nome da fonte</label><input data-news-source-name maxlength="140" placeholder="G1"></div><div class="field"><label>Link do RSS</label><input data-news-source-url type="url" placeholder="https://exemplo.com/feed.xml"></div><button type="button" class="btn btn-secondary" data-news-source-add>Adicionar fonte</button></div></div>`;
}
async function addNewsSource(form) {
  const name = form.querySelector('[data-news-source-name]');
  const url = form.querySelector('[data-news-source-url]');
  const button = form.querySelector('[data-news-source-add]');
  if (!name.value.trim() || !url.value.trim()) return toast('Informe o nome e o link do RSS.', true);
  button.disabled = true;
  try {
    const { source } = await request('/api/org/external-content/sources', { method: 'POST', body: JSON.stringify({ name: name.value.trim(), url: url.value.trim() }) });
    const select = form.querySelector('[name="sourceId"]');
    const option = new Option(source.name, source.id, true, true);
    option.dataset.sourceName = source.name;
    select.add(option);
    name.value = '';
    url.value = '';
    form.querySelector('[data-news-source-fields]').classList.add('hidden');
    form.querySelector('[data-news-source-toggle]').classList.remove('hidden');
    select.dispatchEvent(new Event('change', { bubbles: true }));
    toast('Fonte RSS salva.');
    void refreshExternalSourceLists();
  } catch (error) { toast(error.message, true); }
  finally { button.disabled = false; }
}
document.getElementById('modalRoot').addEventListener('click', (event) => {
  const form = event.target.closest('[data-news-form]');
  if (!form) return;
  if (event.target.closest('[data-news-source-toggle]')) {
    form.querySelector('[data-news-source-fields]').classList.remove('hidden');
    event.target.closest('[data-news-source-toggle]').classList.add('hidden');
    form.querySelector('[data-news-source-name]').focus();
  } else if (event.target.closest('[data-news-source-add]')) void addNewsSource(form);
});
// Enter nos campos da fonte adiciona a fonte, em vez de salvar a notícia.
document.getElementById('modalRoot').addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || !event.target.matches('[data-news-source-name], [data-news-source-url]')) return;
  event.preventDefault();
  void addNewsSource(event.target.closest('[data-news-form]'));
});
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
async function openNewsEditor(newsId = null, templateKey = 'editorial', skipPicker = false) {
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
  if (skipPicker === true) {
    openModal('Personalizar notícia', newsFormMarkup(data, null, templateKey, { hideTemplate: true }), 'Salvar notícia', saveNews, 'btn-primary', 'news-wizard-modal');
    const form = document.querySelector('[data-news-form]');
    if (form) { form.newsAssets = data.assets || []; syncNewsPreview(form); }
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
    if (!orgId) throw new Error('Não foi possível identificar a empresa da notícia.');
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
    if (action === 'news-create' || action === 'news-use-template') return await openNewsEditor(null, target.dataset.templateKey || 'editorial', action === 'news-use-template');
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
function syncMediaBulkBar(scope = document) {
  const panel = scope.matches?.('[data-media-library-panel]') ? scope : scope.querySelector?.('[data-media-library-panel]') || document.querySelector('[data-media-library-panel]');
  if (!panel) return;
  const checkboxes = [...panel.querySelectorAll('[data-media-bulk-select]')];
  let selectedCount = 0;
  checkboxes.forEach((box) => {
    const card = box.closest('.media-library-card');
    if (card) card.classList.toggle('is-bulk-selected', box.checked);
    if (box.checked) selectedCount += 1;
  });
  const bar = panel.querySelector('[data-media-bulk-bar]');
  const countEl = panel.querySelector('[data-media-bulk-count]');
  if (countEl) countEl.textContent = String(selectedCount);
  const visible = checkboxes.filter(box => !box.closest('[data-media-library-asset]')?.hidden);
  if (bar) {
    bar.hidden = selectedCount === 0;
    const actions = bar.querySelector('.media-bulk-actions');
    const selectAll = bar.querySelector('[data-action="media-bulk-select-all"]');
    if (actions) actions.hidden = selectedCount === 0;
    if (selectAll) {
      const allSelected = visible.length > 0 && visible.every(box => box.checked);
      selectAll.disabled = !visible.length;
      selectAll.setAttribute('aria-pressed', String(allSelected));
      const label = selectAll.querySelector('span');
      if (label) label.textContent = translateText(allSelected ? 'Desmarcar todos' : 'Selecionar todos');
    }
  }
}

async function openBulkMediaPlaylistModal(items = []) {
  if (!items.length) return;
  const orgIds = [...new Set(items.map(item => String(item.organizationId || '')).filter(Boolean))];
  if (orgIds.length !== 1 || orgIds[0] === 'all') {
    toast(translateText('Selecione arquivos de uma mesma empresa para associar às playlists.'), true);
    return;
  }
  const base = mediaOrganizationBase(orgIds[0]);
  const { playlists = [] } = await request(`${base}/playlists`);
  if (!playlists.length) { toast(translateText('Crie uma playlist antes de associar arquivos.'), true); return; }
  const options = playlists.map((pl, index) => `<label class="library-association-playlist-option"><input type="checkbox" name="playlistKeys" value="${index}" data-bulk-playlist-check> <span>${escapeHtml(pl.name)}</span></label>`).join('');
  openModal(translateText('Adicionar à playlist'), `<p class="muted-copy">${items.length} ${escapeHtml(translateText('arquivos selecionados'))}</p><div class="field library-association-multiple"><div class="library-association-select-all"><label><input type="checkbox" data-bulk-playlist-all><span>${escapeHtml(translateText('Selecionar todas as playlists'))}</span></label></div><div class="library-association-playlist-list">${options}</div><small>${escapeHtml(translateText('As playlists marcadas receberão o conteúdo no Bloco 1.'))}</small></div><div class="field" data-bulk-single-zone hidden><label>${escapeHtml(translateText('Bloco de destino'))}</label><select name="zoneId" data-bulk-zone><option value="main">${escapeHtml(translateText('Bloco 1 (padrão)'))}</option></select></div><div class="field"><label>${escapeHtml(translateText('Duração de imagens (segundos)'))}</label><input name="durationSeconds" type="number" min="1" max="86400" value="10" required></div>`, translateText('Adicionar à playlist'), async (form) => {
    const destinations = form.getAll('playlistKeys').map(key => playlists[Number(key)]).filter(Boolean);
    if (!destinations.length) { toast(translateText('Selecione pelo menos uma playlist.'), true); return false; }
    const durationSeconds = Number(form.get('durationSeconds'));
    let added = 0, existing = 0, failed = 0;
    for (const playlist of destinations) {
      for (const item of items) {
        try {
          const result = await request(`${base}/media/${encodeURIComponent(item.id)}/add-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: playlist.id, zoneId: destinations.length === 1 ? (form.get('zoneId') || 'main') : 'main', durationSeconds, preserveExisting: true }) });
          if (result.alreadyAttached) existing++; else added++;
        } catch { failed++; }
      }
    }
    if (!failed) {
      document.querySelectorAll('[data-media-bulk-select]:checked').forEach(box => { box.checked = false; });
      syncMediaBulkBar();
    }
    toast(`${translateText('Associações concluídas')}: ${added}; ${translateText('Já associados')}: ${existing}; ${translateText('Falhas')}: ${failed}.`, failed > 0);
    if (failed) return false;
  });
  const modal = document.getElementById('activeModal');
  const all = modal?.querySelector('[data-bulk-playlist-all]');
  const checks = [...(modal?.querySelectorAll('[data-bulk-playlist-check]') || [])];
  const zoneField = modal?.querySelector('[data-bulk-single-zone]');
  const zoneSelect = modal?.querySelector('[data-bulk-zone]');
  let zoneRequest = 0;
  const sync = () => {
    if (!all) return;
    const count = checks.filter(check => check.checked).length;
    all.checked = count === checks.length;
    all.indeterminate = count > 0 && count < checks.length;
    const current = ++zoneRequest;
    if (!zoneField || !zoneSelect) return;
    zoneField.hidden = count !== 1;
    zoneSelect.innerHTML = `<option value="main">${escapeHtml(translateText('Bloco 1 (padrão)'))}</option>`;
    if (count !== 1) return;
    const playlist = playlists[Number(checks.find(check => check.checked).value)];
    zoneSelect.disabled = true;
    void request(`${base}/playlists/${encodeURIComponent(playlist.id)}`).then(({ playlist: detail }) => {
      if (current !== zoneRequest) return;
      const frame = detail?.frame || (detail?.module_resources || []).find(resource => resource.module_key === 'frame' && resource.status === 'ACTIVE');
      const zones = (Array.isArray(frame?.config?.zones) ? frame.config.zones : []).filter(zone => zone?.id && String(zone.id).toLowerCase() !== 'footer');
      if (zones.length) zoneSelect.innerHTML = zones.map((zone, index) => `<option value="${escapeHtml(zone.id)}">${escapeHtml(translateText(`Bloco ${index + 1}`))}${zone.label && !/^bloco\s+\d+$/i.test(zone.label) ? ` · ${escapeHtml(zone.label)}` : ''}</option>`).join('');
    }).catch(error => { if (current === zoneRequest) toast(error.message, true); }).finally(() => { if (current === zoneRequest) zoneSelect.disabled = false; });
  };
  all?.addEventListener('change', () => { checks.forEach(check => { check.checked = all.checked; }); sync(); });
  checks.forEach(check => check.addEventListener('change', sync));
}

// A pausable clock for each TV area. Video without an override advances on
// the media's ended event, so buffering and playback speed are respected.
function createTvPreviewClock(seconds, advance, clock = {
  now: () => performance.now(),
  set: (fn, ms) => window.setTimeout(fn, ms),
  clear: (id) => window.clearTimeout(id)
}) {
  let remaining = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
  let timer = null;
  let started = null;
  let disposed = false;
  const pause = () => {
    if (timer !== null) clock.clear(timer);
    timer = null;
    if (started !== null && remaining !== null) remaining = Math.max(0, remaining - (clock.now() - started));
    started = null;
  };
  const resume = () => {
    if (disposed || remaining === null || started !== null) return;
    started = clock.now();
    timer = clock.set(() => {
      if (disposed) return;
      timer = null;
      started = null;
      remaining = 0;
      advance();
    }, remaining);
  };
  return { pause, resume, dispose() { disposed = true; pause(); } };
}

function tvPreviewProgressEnabled(itemValue, playlistValue) {
  const enabled = value => value === true || value === 1 || value === '1';
  return itemValue === null || itemValue === undefined || itemValue === '' ? enabled(playlistValue) : enabled(itemValue);
}
function setTvPreviewVideoAudio(video, enabled, resume = false) {
  video.defaultMuted = !enabled;
  video.muted = !enabled;
  if (enabled) {
    video.removeAttribute('muted');
    video.volume = 1;
    // play() must run in the click handler to retain browser user activation.
    if (resume && !video.ended) return video.play();
  }
  return Promise.resolve();
}

function openPlaylistTvPreviewModal(editor) {
  const frameConfig = currentPlaylistFrameResource?.config || {};
  const configuredZones = Array.isArray(frameConfig.zones) && frameConfig.zones.length
    ? frameConfig.zones
    : [{ id: 'main', label: 'Tela inteira', x: 0, y: 0, width: 100, height: 100 }];
  const rows = [...editor.querySelectorAll('[data-playlist-item]:not([data-playlist-hidden-drive-item])')];
  const entries = rows.map((row) => {
    const trigger = row.querySelector('[data-media-url]');
    const img = row.querySelector('img');
    const url = trigger?.dataset.mediaUrl || img?.getAttribute('src') || '';
    const mediaType = String(row.dataset.mediaType || 'IMAGE').toUpperCase();
    const rawDuration = row.querySelector('[data-playlist-duration]')?.value;
    const duration = rawDuration === undefined || rawDuration === '' ? (mediaType === 'VIDEO' ? -1 : 10) : Number(rawDuration);
    const name = row.querySelector('.playlist-item-main strong')?.textContent || 'Mídia';
    const zoneId = row.dataset.zoneId || configuredZones.find((z) => z.id !== 'footer')?.id || 'main';
    return { url, mediaType, duration, name, zoneId, showProgressBar: row.dataset.showProgressBar === '1' ? true : row.dataset.showProgressBar === '0' ? false : null, thumb: img?.getAttribute('src') || url };
  });
  openTvPreviewModalData({
    title: 'Prévia na TV',
    frameConfig,
    frameId: currentPlaylistFrameResource?.id || '',
    entries,
    showProgressBar: editor.dataset.playlistProgressBar === '1',
    orgId: editor.dataset.orgId || '',
    playlistId: editor.dataset.playlistId || '',
    mediaBase: playlistBase(editor.dataset.orgId),
    editor
  });
}

function openTvPreviewModalData(options = {}) {
  const frameConfig = options.frameConfig || {};
  const orientation = frameConfig.orientation === 'portrait' ? 'portrait' : 'landscape';
  const configuredZones = Array.isArray(frameConfig.zones) && frameConfig.zones.length
    ? frameConfig.zones
    : [{ id: 'main', label: 'Tela inteira', x: 0, y: 0, width: 100, height: 100 }];
  const entries = Array.isArray(options.entries) ? options.entries : [];
  const mediaBase = options.mediaBase || playlistBase(options.orgId);
  const editor = options.editor || null;
  const playableZones = configuredZones.filter((z) => z.id !== 'footer');
  const zoneQueues = new Map();
  playableZones.forEach((zone, zIdx) => {
    const own = entries.filter((item) => item.zoneId === zone.id);
    zoneQueues.set(zone.id, own.length ? own : (zIdx === 0 && !entries.some((e) => e.zoneId !== 'main') ? entries : []));
  });
  const footer = frameConfig.footer || {};
  const footerZone = configuredZones.find((z) => z.id === 'footer');
  const now = new Date();
  const weekdays = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const dateText = `${weekdays[now.getDay()]}, ${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}`;
  const footerWidgets = Array.isArray(footer.widgets) && footer.widgets.length ? footer.widgets : ['clock', 'quotes', 'weather', 'logo'];
  const pillPref = footer.logoPill || (() => { try { return localStorage.getItem(`tecplay-footer-pill:${options.frameId || footer.logoAssetId || ''}`) === '1'; } catch { return false; } })();
  const footerLogoSrc = footer.logoAssetId ? tabUrl(`${mediaBase}/media/${encodeURIComponent(footer.logoAssetId)}/file`) : '';
  const footerHtml = (key) => {
    if (key === 'clock') return `<span class="tv-footer-item tv-footer-clock"><strong>${hh}:${mm}</strong><small>${escapeHtml(dateText)}</small></span>`;
    if (key === 'quotes') return `<span class="tv-footer-item tv-footer-quotes"><small>Dólar R$ 5,75</small><small>Euro R$ 6,20</small></span>`;
    if (key === 'weather') return `<span class="tv-footer-item tv-footer-weather"><span>☀ 26°C</span><small>Seg · Ter</small></span>`;
    if (key === 'logo') {
      return `<span class="tv-footer-item tv-footer-logo${pillPref ? ' is-logo-pill' : ''}">${footerLogoSrc ? `<img src="${escapeHtml(footerLogoSrc)}" alt="Logo">` : '<strong>TECPLAY</strong>'}</span>`;
    }
    return '';
  };
  const cleanStage = Boolean(options.cleanStage);
  const zonesMarkup = configuredZones.map((zone) => {
    const style = `left:${Number(zone.x) || 0}%;top:${Number(zone.y) || 0}%;width:${Number(zone.width) || 100}%;height:${Number(zone.height) || 100}%`;
    if (zone.id === 'footer' && (footer.enabled || footerZone)) {
      if (typeof footerTvBarMarkup === 'function') {
        const footerBar = footerTvBarMarkup({
          ...footer,
          widgets: footerWidgets,
          logoPill: pillPref,
          logoThumbUrl: footerLogoSrc,
          language: footer.language || state.language || 'pt'
        });
        return `<div class="tv-preview-zone tv-preview-zone--footer is-rich-tvbar" style="${style}"><div class="tvbar-frame tv-preview-footer-frame">${footerBar}</div>${cleanStage ? '' : `<span class="tv-preview-zone-badge"><strong>${escapeHtml(zone.label || 'Rodapé')}</strong><small title="${escapeHtml(translateText('Largura × altura recomendadas'))}">${frameZonePixelText(zone, orientation)}</small></span>`}</div>`;
      }
      const bg = footer.backgroundColor || '#0F172A';
      const tx = footer.textColor || '#FFFFFF';
      const ac = footer.accentColor || '#2B6FD6';
      return `<div class="tv-preview-zone tv-preview-zone--footer" style="${style};background:${escapeHtml(bg)};color:${escapeHtml(tx)};--tv-footer-accent:${escapeHtml(ac)}">${footerWidgets.map(footerHtml).join(`<i class="tv-footer-sep" aria-hidden="true"></i>`)}${cleanStage ? '' : `<span class="tv-preview-zone-badge"><strong>${escapeHtml(zone.label || 'Rodapé')}</strong><small>${frameZonePixelText(zone, orientation)}</small></span>`}</div>`;
    }
    return `<div class="tv-preview-zone" data-tv-zone-id="${escapeHtml(zone.id)}" style="${style}"><div class="tv-preview-zone-media" data-tv-zone-media="${escapeHtml(zone.id)}"></div>${cleanStage ? '' : `<span class="tv-preview-zone-badge"><strong>${escapeHtml(zone.label || 'Bloco')}</strong><small title="${escapeHtml(translateText('Largura × altura recomendadas'))}">${frameZonePixelText(zone, orientation)}</small></span>`}</div>`;
  }).join('');
  const body = `<div class="tv-preview-shell"><div class="tv-preview-stage${orientation === 'portrait' ? ' is-portrait' : ''}" data-tv-preview-stage>${zonesMarkup}</div><div class="tv-preview-controls"><div class="tv-preview-buttons"><button type="button" class="btn btn-secondary btn-sm" data-tv-preview-prev title="Anterior">${icon('arrowLeft')}</button><button type="button" class="btn btn-primary btn-sm" data-tv-preview-toggle data-paused="0">${icon('pause')}<span>Pausar</span></button><button type="button" class="btn btn-secondary btn-sm" data-tv-preview-next title="Próximo">${icon('arrowRight')}</button></div><button type="button" class="btn btn-secondary btn-sm" data-tv-preview-audio aria-pressed="false" hidden>Ativar áudio</button></div></div>`;
  infoModal(options.title || 'Prévia na TV', body, 'tv-preview-modal');
  const modal = document.getElementById('activeModal');
  if (!modal) return;
  const closeButton = modal.querySelector('.modal-footer [data-close-modal]');
  const header = modal.querySelector('.modal-header');
  if (closeButton && header) {
    header.append(closeButton);
    modal.querySelector('.modal-footer')?.remove();
  }
  if (typeof fitTvBars === 'function') window.requestAnimationFrame(() => fitTvBars(modal));
  // Resolve the selected city's forecast in the playlist's company.
  if (footer.weatherResourceId && typeof footerTvBarMarkup === 'function') {
    const weatherId = String(footer.weatherResourceId);
    const refreshFooterWeather = (item) => {
      if (!modal.isConnected) return;
      const weatherForecast = footerWeatherPreview(item, modal, () => refreshFooterWeather(item), mediaBase);
      const frame = modal.querySelector('.tv-preview-footer-frame');
      if (!frame) return;
      frame.innerHTML = footerTvBarMarkup({
        ...footer, widgets: footerWidgets, logoPill: pillPref, logoThumbUrl: footerLogoSrc,
        language: footer.language || state.language || 'pt', weatherForecast,
        weatherLabel: item.config?.city || item.identifier || item.name || 'Temperatura'
      });
      window.requestAnimationFrame(() => fitTvBars(modal));
    };
    requestCached(mediaBase + '/techplay/modules/weather/resources/' + encodeURIComponent(weatherId))
      .then(({ resource }) => { if (resource) refreshFooterWeather(resource); }).catch(() => {});
  }
  // A prévia usa o mesmo enquadramento por área enviado ao player Android.
  let zoneFits = options.zoneFits || {};
  let zonePositions = options.zonePositions || {};
  const applyFraming = (slot, id) => {
    const media = slot.querySelector(':scope > img, :scope > video');
    if (!media) return;
    const draft = editor ? getZoneFramingDrafts(editor).get(id) : null;
    // O manifesto do player usa contain quando a área não tem ajuste salvo.
    // Assim a primeira pintura preserva a mídia inteira e segue o mesmo padrão.
    const fit = draft?.fit || zoneFits[id] || 'contain';
    const position = draft?.position || zonePositions[id] || { x: 50, y: 50 };
    media.style.objectFit = ({ fill: 'cover', contain: 'contain', stretch: 'fill' })[fit] || 'contain';
    media.style.objectPosition = `${position.x}% ${position.y}%`;
    syncFramingBackdrop(media, fit);
  };
  if (editor && options.playlistId) {
    request(`${mediaBase}/playlists/${encodeURIComponent(options.playlistId)}`)
      .then(({ playlist }) => {
        zoneFits = playlist.zone_fit || {};
        zonePositions = playlist.zone_positions || {};
        modal.querySelectorAll('[data-tv-zone-media]').forEach((slot) => applyFraming(slot, slot.dataset.tvZoneMedia));
      }).catch(() => {});
  }
  const cursors = new Map(playableZones.map((z) => [z.id, 0]));
  const clocks = new Map();
  const failedInZone = new Map(playableZones.map((z) => [z.id, new Set()]));
  let paused = false;
  let audioEnabled = false;
  const updateAudioControl = () => {
    const button = modal.querySelector('[data-tv-preview-audio]');
    if (!button) return;
    const videos = modal.querySelectorAll('[data-tv-zone-media] > video');
    button.hidden = videos.length === 0;
    button.setAttribute('aria-pressed', String(audioEnabled));
    button.textContent = translateText(audioEnabled ? 'Desativar áudio' : 'Ativar áudio');
    videos.forEach((video) => { void setTvPreviewVideoAudio(video, audioEnabled); });
  };
  const advanceZone = (zone) => {
    if (!document.body.contains(modal)) return;
    const queue = zoneQueues.get(zone.id) || [];
    if (!queue.length) return;
    cursors.set(zone.id, ((cursors.get(zone.id) || 0) + 1) % queue.length);
    renderSlots(zone.id);
  };
  const renderSlots = (onlyZoneId = null) => {
    playableZones.forEach((zone) => {
      if (onlyZoneId !== null && zone.id !== onlyZoneId) return;
      clocks.get(zone.id)?.dispose();
      clocks.delete(zone.id);
      const slot = modal.querySelector(`[data-tv-zone-media="${CSS.escape(zone.id)}"]`);
      if (!slot) return;
      const queue = zoneQueues.get(zone.id) || [];
      if (!queue.length) {
        slot.innerHTML = `<div class="tv-preview-empty">${escapeHtml(zone.label || 'Bloco')} · Sem mídias</div>`;
        return;
      }
      const idx = (cursors.get(zone.id) || 0) % queue.length;
      const item = queue[idx];
      if (item.youtubeShowcase?.video_id) {
        const yt = item.youtubeShowcase;
        const ytNow = new Date();
        const ytWd = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'][ytNow.getDay()];
        const ytDate = `${ytWd}, ${String(ytNow.getDate()).padStart(2, '0')}/${String(ytNow.getMonth() + 1).padStart(2, '0')}`;
        const ytTime = `${String(ytNow.getHours()).padStart(2, '0')}:${String(ytNow.getMinutes()).padStart(2, '0')}`;
        const embedUrl = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(yt.video_id)}?autoplay=1&mute=1&controls=0&rel=0&playsinline=1&loop=1&playlist=${encodeURIComponent(yt.video_id)}`;
        slot.innerHTML = `<div class="tv-yt-showcase" style="--yt-bg:${escapeHtml(yt.bg_color || '#0B3B24')};--yt-accent:${escapeHtml(yt.accent_color || '#FACC15')}">
          <div class="tv-yt-head">
            <span class="tv-yt-brand"><i aria-hidden="true"></i><strong>${escapeHtml((yt.header_title || 'GOLS DA RODADA').toUpperCase())}</strong></span>
            <span class="tv-yt-date">${escapeHtml(ytDate)}</span>
            <strong class="tv-yt-time">${escapeHtml(ytTime)}</strong>
          </div>
          <div class="tv-yt-body">
            <div class="tv-yt-player"><iframe src="${escapeHtml(embedUrl)}" title="${escapeHtml(yt.video_title || item.name)}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>
            <div class="tv-yt-side">
              ${yt.badge_text ? `<span class="tv-yt-badge">${escapeHtml(yt.badge_text)}</span>` : ''}
              <strong class="tv-yt-title">${escapeHtml(yt.video_title || item.name)}</strong>
            </div>
          </div>
          ${yt.category_label ? `<div class="tv-yt-foot">${escapeHtml(yt.category_label)}</div>` : ''}
        </div>`;
      } else if (item.mediaType === 'VIDEO') {
        slot.innerHTML = `<video src="${escapeHtml(item.url)}" muted playsinline preload="auto"></video><span class="tv-preview-caption">${escapeHtml(item.name)} (${idx + 1}/${queue.length})</span>`;
      } else if (item.mediaType === 'AUDIO') {
        slot.innerHTML = `<div class="tv-preview-empty">${icon('music')}<span>${escapeHtml(item.name)}</span></div>`;
      } else {
        slot.innerHTML = `<img src="${escapeHtml(item.url || item.thumb)}" alt="${escapeHtml(item.name)}"><span class="tv-preview-caption">${escapeHtml(item.name)} (${idx + 1}/${queue.length})</span>`;
      }
      applyFraming(slot, zone.id);
      const durSec = item.duration > 0 ? item.duration : (item.mediaType === 'VIDEO' ? -1 : 10);
      const progressBar = document.createElement('div');
      progressBar.className = 'tv-zone-progress';
      progressBar.setAttribute('aria-hidden', 'true');
      const progressFill = document.createElement('i');
      if (durSec > 0) progressFill.style.animationDuration = `${durSec}s`;
      progressBar.append(progressFill);
      if (tvPreviewProgressEnabled(item.showProgressBar, options.showProgressBar)) slot.append(progressBar);
      const clock = createTvPreviewClock(durSec, () => advanceZone(zone));
      clocks.set(zone.id, clock);
      const video = slot.querySelector(':scope > video');
      const img = slot.querySelector(':scope > img');
      if (video && durSec <= 0) {
        progressFill.style.animation = 'none';
        video.addEventListener('timeupdate', () => {
          if (video.duration > 0) progressFill.style.width = `${Math.min(100, (video.currentTime / video.duration) * 100).toFixed(1)}%`;
        });
      }
      const handleMediaError = (el) => {
        if (!slot.contains(el)) return;
        const failed = failedInZone.get(zone.id);
        failed?.add(idx);
        clock.dispose();
        if (failed && failed.size < queue.length) {
          advanceZone(zone);
          return;
        }
        slot.innerHTML = `<div class="tv-preview-empty">${escapeHtml(zone.label || 'Bloco')} · ${escapeHtml(translateText('Mídia indisponível'))}</div>`;
      };
      if (video) {
        video.muted = !audioEnabled;
        video.addEventListener('playing', () => { failedInZone.get(zone.id)?.delete(idx); if (!paused) clock.resume(); });
        video.addEventListener('waiting', () => clock.pause());
        video.addEventListener('ended', () => {
          if (item.duration > 0) {
            // An explicit duration longer than the video leaves a black tail.
            video.style.visibility = 'hidden';
            slot.querySelector(':scope > .media-framing-backdrop')?.remove();
            if (!paused) clock.resume();
          } else advanceZone(zone);
        });
        video.addEventListener('error', () => handleMediaError(video), { once: true });
        if (!paused) video.play().catch(() => {
          if (!slot.contains(video) || !audioEnabled) return;
          audioEnabled = false;
          updateAudioControl();
          video.play().catch(() => {});
        });
      } else {
        if (img) {
          img.addEventListener('load', () => { failedInZone.get(zone.id)?.delete(idx); }, { once: true });
          img.addEventListener('error', () => handleMediaError(img), { once: true });
        }
        if (!paused) clock.resume();
      }
    });
    updateAudioControl();
  };
  const stepAll = (delta = 1) => {
    playableZones.forEach((zone) => {
      const queue = zoneQueues.get(zone.id) || [];
      if (!queue.length) return;
      const next = ((cursors.get(zone.id) || 0) + delta + queue.length) % queue.length;
      cursors.set(zone.id, next);
    });
    renderSlots();
  };
  renderSlots();
  const cleanupObserver = new MutationObserver(() => {
    if (!document.body.contains(modal)) {
      clocks.forEach((clock) => clock.dispose());
      cleanupObserver.disconnect();
    }
  });
  cleanupObserver.observe(document.getElementById('modalRoot'), { childList: true });
  modal.addEventListener('click', (event) => {
    if (event.target.closest('[data-tv-preview-audio]')) {
      audioEnabled = !audioEnabled;
      const enabled = audioEnabled;
      const videos = [...modal.querySelectorAll('[data-tv-zone-media] > video')];
      const attempts = videos.map((video) => setTvPreviewVideoAudio(video, enabled, enabled && !paused));
      updateAudioControl();
      if (enabled) Promise.all(attempts).catch(() => {
        if (!audioEnabled || !document.body.contains(modal)) return;
        audioEnabled = false;
        updateAudioControl();
        toast('O navegador bloqueou o áudio. Tente ativá-lo novamente.', true);
      });
      return;
    }
    if (event.target.closest('[data-tv-preview-prev]')) { stepAll(-1); return; }
    if (event.target.closest('[data-tv-preview-next]')) { stepAll(1); return; }
    const toggleBtn = event.target.closest('[data-tv-preview-toggle]');
    if (toggleBtn) {
      paused = !paused;
      modal.querySelector('[data-tv-preview-stage]')?.classList.toggle('is-paused', paused);
      toggleBtn.innerHTML = paused ? `${icon('play')}<span>Retomar</span>` : `${icon('pause')}<span>Pausar</span>`;
      playableZones.forEach((zone) => {
        const slot = modal.querySelector(`[data-tv-zone-media="${CSS.escape(zone.id)}"]`);
        const video = slot?.querySelector(':scope > video');
        const clock = clocks.get(zone.id);
        if (paused) { clock?.pause(); video?.pause(); }
        else if (video && !video.ended) video.play().catch(() => {});
        else clock?.resume();
      });
    }
  });
}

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
  if (folderBar && !folderBar.children.length) { folderBar.remove(); folderBar = null; }
  const filterBar = document.createElement('div');
  filterBar.className = 'media-library-filter-bar';
  filterBar.innerHTML = '<label class="media-library-search"><span>Pesquisar arquivo</span><input type="search" data-media-library-search placeholder="Nome do arquivo" aria-label="Pesquisar arquivo" value="' + escapeHtml(state.mediaSearch) + '"></label><label class="media-library-sort"><span>Ordenar por envio</span><select data-media-library-sort aria-label="Ordenar arquivos por data de envio"><option value="recent" ' + (state.mediaLibrarySort === 'recent' ? 'selected' : '') + '>Mais recentes</option><option value="oldest" ' + (state.mediaLibrarySort === 'oldest' ? 'selected' : '') + '>Mais antigos</option></select></label><div class="media-library-type-filters" role="group" aria-label="Filtrar arquivos">' + MEDIA_LIBRARY_FILTERS.map((filter) => '<button type="button" class="media-library-type-filter" data-action="media-type-filter" data-media-type-filter="' + filter.value + '" aria-pressed="false">' + filter.label + '</button>').join('') + '</div>';
  panelHeader?.after(filterBar);
  const typeFilters = filterBar.querySelector('.media-library-type-filters');
  state.mediaTypeFilter = 'ALL';
  typeFilters?.remove();
  const viewModes = panel.querySelector('.media-view-modes');
  const panelTools = panelHeader?.querySelector('.media-library-panel-tools');
  const controlRow = document.createElement('div');
  controlRow.className = 'media-library-control-row';
  const filters = document.createElement('div');
  filters.className = 'media-library-inline-filters';
  if (typeFilters && !state.mediaFolderId) filters.append(typeFilters);
  controlRow.append(filters);
  if (panelTools) controlRow.append(panelTools);
  if (viewModes && panelHeader) panelHeader.append(viewModes);
  filterBar.after(controlRow);
  if (folderBar) controlRow.after(folderBar);
  panel.querySelector('.media-library-toolbar')?.remove();
  const grid = panel.querySelector('.media-library-grid');
  if (grid) {
    const bulkBar = document.createElement('div');
    bulkBar.className = 'media-bulk-bar';
    bulkBar.setAttribute('data-media-bulk-bar', '');
    bulkBar.hidden = true;
    bulkBar.innerHTML = `<span class="media-bulk-count" aria-live="polite"><strong data-media-bulk-count>0</strong> <span>Selecionados</span></span><div class="media-bulk-actions" hidden><button type="button" class="btn btn-primary btn-sm" data-action="media-bulk-select-all">${icon('check')}<span>${escapeHtml(translateText('Selecionar todos'))}</span></button><button type="button" class="btn btn-secondary btn-sm" data-action="media-bulk-playlist">${icon('plus')}<span>${escapeHtml(translateText('Adicionar à playlist'))}</span></button><button type="button" class="btn btn-secondary btn-sm" data-action="media-bulk-folder">${icon('folder')}<span>${escapeHtml(translateText('Organizar em pasta'))}</span></button><button type="button" class="btn btn-danger btn-sm" data-action="media-bulk-delete">${icon('trash')}<span>Excluir selecionados</span></button></div>`;
    if (state.mediaFolderId) {
      const folderAction = bulkBar.querySelector('[data-action="media-bulk-folder"]');
      const rootAction = document.createElement('button');
      rootAction.type = 'button';
      rootAction.className = 'btn btn-secondary btn-sm';
      rootAction.dataset.action = 'media-bulk-root';
      rootAction.innerHTML = `${icon('folder')}<span>${escapeHtml(translateText('Retirar da pasta'))}</span>`;
      folderAction?.after(rootAction);
    }
    grid.before(bulkBar);
    const empty = document.createElement('div');
    empty.className = 'empty media-library-filter-empty';
    empty.dataset.mediaLibraryFilterEmpty = '';
    empty.hidden = true;
    empty.textContent = 'Nenhum arquivo encontrado.';
    grid.after(empty);
  }
  applyMediaLibraryFilters(panel);
  syncMediaBulkBar(panel);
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
  const chosen = String(target.dataset.mediaTypeFilter || '').toUpperCase();
  state.mediaTypeFilter = MEDIA_LIBRARY_FILTERS.some((filter) => filter.value === chosen) ? chosen : 'ALL';
  applyMediaLibraryFilters();
});
document.getElementById('content').addEventListener('change', (event) => {
  if (event.target.matches('[data-media-bulk-select]')) { syncMediaBulkBar(); return; }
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
  const associationButton = !context && (techPlayModuleCanManage() || state.user?.role === 'SUPER_ADMIN') ? `<button type="button" class="btn btn-primary icon-btn" title="Associar pasta a uma playlist" aria-label="Associar pasta a uma playlist" data-action="library-associate" data-association-kind="drive" data-source-id="${escapeHtml(source.id)}" data-org-id="${escapeHtml(state.organizationId || state.playlistOrganizationId || state.user?.organizationId || '')}">${icon('plus')}</button>` : '';
  const orderButton = `<button type="button" class="btn btn-ghost icon-btn google-drive-order-icon" title="${orderActionLabel}" aria-label="${orderActionLabel}" data-action="google-drive-order" data-source-id="${escapeHtml(source.id)}" data-order-mode="${escapeHtml(source.order_mode || 'sequential')}">${icon(isRandomOrder ? 'shuffle' : 'loop')}</button>`;
  const playlistPlaybackControl = context ? `<div class="google-drive-source-playback"><div><strong>Exibição na playlist</strong><small>${source.playlist_attached ? 'Defina como esta pasta ocupa a vez dela.' : 'Escolha agora; a configuração será aplicada ao associar.'}</small></div><select data-google-drive-playback-mode data-source-id="${escapeHtml(source.id)}" data-persisted="${playlistPlaybackMode}" aria-label="Modo de exibição da pasta na playlist"><option value="ALL" ${playlistPlaybackMode === 'ALL' ? 'selected' : ''}>Todos os arquivos</option><option value="ONE_PER_TURN" ${playlistPlaybackMode === 'ONE_PER_TURN' ? 'selected' : ''}>Um arquivo por vez</option></select></div>` : '';
  return `<details class="google-drive-source" data-google-drive-source data-google-drive-search-text="${escapeHtml(normalizeSearch(source.name || ''))}" data-google-drive-source-id="${escapeHtml(source.id)}" data-playlist-attached="${source.playlist_attached ? 'true' : 'false'}"><summary draggable="true" data-google-drive-folder title="Arraste esta pasta para a playlist ao lado"><span class="google-drive-source-summary-icon">${icon('folder')}</span><span class="google-drive-source-summary-main"><strong>${escapeHtml(source.name)}</strong><small title="${escapeHtml(`${status}${syncMeta}`)}">${source.file_count || files.length} arquivo${(source.file_count || files.length) === 1 ? '' : 's'} · ${escapeHtml(status)}${escapeHtml(syncMeta)}</small></span><span class="google-drive-source-summary-actions">${associationButton}${copyLinkButton}${orderButton}<button type="button" class="btn btn-ghost icon-btn" title="Sincronizar pasta" aria-label="Sincronizar pasta" data-action="google-drive-sync" data-source-id="${escapeHtml(source.id)}">${icon('refresh')}</button><button type="button" class="btn btn-ghost icon-btn" title="Editar nome" aria-label="Editar nome" data-action="google-drive-edit" data-source-id="${escapeHtml(source.id)}">${icon('edit')}</button><button type="button" class="btn btn-danger icon-btn" title="Excluir pasta" aria-label="Excluir pasta" data-action="google-drive-delete" data-source-id="${escapeHtml(source.id)}">${icon('trash')}</button></span><span class="google-drive-source-chevron">⌄</span></summary><div class="google-drive-source-body">${playlistPlaybackControl}<div class="google-drive-file-grid">${files.length ? files.map((file) => tecRedesDriveFileMarkup(source, file)).join('') : '<div class="empty">Nenhum arquivo encontrado nessa pasta pública.</div>'}</div></div></details>`;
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
 return `<div class="google-drive-page"><div class="view-header"><div><h2>Google Drive</h2><p>Use pastas públicas para alimentar o TecPlay.</p></div><div class="view-actions"><button class="btn btn-primary" data-action="google-drive-new">${icon('plus')}<span>Adicionar pasta pública</span></button></div></div><div data-google-drive-view><section class="panel"><div class="empty">Carregando pastas públicas…</div></section></div></div>`;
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
  return `<p class="muted-copy">A pasta precisa estar compartilhada como “qualquer pessoa com o link · leitor”. Os arquivos são sincronizados automaticamente com a integração pública do Google Drive.</p><div class="field"><label>Nome da pasta</label><input name="name" maxlength="140" required value="${escapeHtml(source?.name || '')}" placeholder="Google Drive da empresa"></div>${source ? '' : '<div class="field"><label>Link da pasta pública</label><input name="folderUrl" type="url" maxlength="600" required placeholder="https://drive.google.com/drive/folders/..."></div>'}`;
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
    const list = event.target.closest?.('[data-playlist-items]') || editor.querySelector('[data-playlist-region]:not([hidden]) [data-playlist-items]') || document.querySelector('[data-playlist-items]');
    const zoneId = list?.dataset.zoneId || list?.closest('[data-playlist-region]')?.dataset.zoneId || (currentPlaylistSequenceSelection?.playlistId === playlistId ? currentPlaylistSequenceSelection.zoneId : '') || 'main';
    const insertAt = playlistDropInsertAt(event, list, driveFolderPayload.sourceId);
    const result = await request(`/api/org/google-drive/public-sources/${encodeURIComponent(driveFolderPayload.sourceId)}/attach-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId, playbackMode: driveFolderPayload.playbackMode || 'ALL', insertAt, zoneId }) });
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
    if (action === 'google-drive-delete') { if (!confirm('Excluir esta pasta pública do TecPlay? O vínculo com o Google Drive será removido.')) return; await request(`/api/org/google-drive/public-sources/${encodeURIComponent(sourceId)}`, { method: 'DELETE' }); toast('Pasta pública excluída.'); return await renderView(); }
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

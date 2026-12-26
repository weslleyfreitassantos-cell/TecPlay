// Notícias: feeds RSS, imagem gerada e editor.
// Funções que antes ficavam dentro de createApp. ctx dá acesso às demais variáveis e funções de createApp.
module.exports = function create(ctx) {
  async function newsData(orgId, search = '') {
    const query = ctx.clean(search, 160);
    const where = ['n.organization_id=?'];
    const params = [orgId];
    if (query) {
      const pattern = `%${query}%`;
      where.push('(n.name LIKE ? COLLATE NOCASE OR n.title LIKE ? COLLATE NOCASE OR s.name LIKE ? COLLATE NOCASE)');
      params.push(pattern, pattern, pattern);
    }
    const rawRows = await ctx.all(ctx.db, 'SELECT n.*, s.name AS source_name FROM news_items n LEFT JOIN external_content_sources s ON s.id=n.source_id WHERE ' + where.join(' AND ') + ' ORDER BY n.favorite DESC, n.updated_at DESC', params);
    // A listagem precisa responder com os metadados já salvos. A reparação de
    // renders legados fica para o fluxo de playlist/summary, evitando que a
    // abertura de Notícias baixe RSS e gere PNGs antes de mostrar a tela.
    const rows = rawRows;
    const [media, external] = await Promise.all([
      ctx.mediaAssetsByIds(orgId, rows.map((row) => row.logo_asset_id).filter(Boolean)),
      Promise.all([
        ctx.all(ctx.db, 'SELECT * FROM external_content_folders WHERE organization_id=? ORDER BY name COLLATE NOCASE', [orgId]),
        ctx.all(ctx.db, 'SELECT s.*, f.name AS folder_name FROM external_content_sources s LEFT JOIN external_content_folders f ON f.id=s.folder_id WHERE s.organization_id=? ORDER BY COALESCE(f.name, \'\'), s.name COLLATE NOCASE', [orgId])
      ])
    ]);
    return {
      templates: ctx.NEWS_CREATION_TEMPLATES,
      news: rows.map(publicNews),
      assets: media.filter((asset) => !rows.some((row) => row.rendered_asset_id === asset.id)).map((asset) => ctx.mediaPublic(asset)),
      externalFolders: external[0],
      externalSources: external[1],
      search: query
    };
  }

  async function newsEditorData(orgId, newsId = '') {
    const selectedId = ctx.clean(newsId, 100);
    const rows = selectedId
      ? await ctx.all(ctx.db, 'SELECT n.*, s.name AS source_name FROM news_items n LEFT JOIN external_content_sources s ON s.id=n.source_id WHERE n.organization_id=? AND n.id=?', [orgId, selectedId])
      : [];
    const logoIds = rows.map((row) => row.logo_asset_id).filter(Boolean);
    const [assets, external] = await Promise.all([
      ctx.mediaAssetsByIds(orgId, logoIds),
      Promise.all([
        ctx.all(ctx.db, 'SELECT * FROM external_content_folders WHERE organization_id=? ORDER BY name COLLATE NOCASE', [orgId]),
        ctx.all(ctx.db, 'SELECT s.*, f.name AS folder_name FROM external_content_sources s LEFT JOIN external_content_folders f ON f.id=s.folder_id WHERE s.organization_id=? ORDER BY COALESCE(f.name, \'\'), s.name COLLATE NOCASE', [orgId])
      ])
    ]);
    return {
      templates: selectedId ? ctx.NEWS_TEMPLATES : ctx.NEWS_CREATION_TEMPLATES,
      news: rows.map(publicNews),
      assets: assets.map((asset) => ctx.mediaPublic(asset)),
      externalFolders: external[0],
      externalSources: external[1]
    };
  }

  function newsHex(value, fallback) {
    return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value).toUpperCase() : fallback;
  }

  function newsXml(value) {
    return String(value || '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);
  }

  function newsLines(value, maxChars = 44, maxLines = 3) {
    const words = String(value || '').trim().split(/\s+/).filter(Boolean), lines = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? current + ' ' + word : word;
      if (current && candidate.length > maxChars && lines.length < maxLines - 1) { lines.push(current); current = word; } else current = candidate;
    }
    if (current) lines.push(current);
    if (lines.length > maxLines) lines.splice(maxLines - 1, 1, lines[maxLines - 1] + '…');
    return lines.slice(0, maxLines);
  }

  function newsTitleLayout(value, requestedSize, charsBase = 36) {
    const title = String(value || '').trim();
    const numericRequestedSize = Number(requestedSize);
    let fontSize = Number.isFinite(numericRequestedSize) ? Math.max(24, Math.min(96, Math.round(numericRequestedSize))) : newsFontSize(requestedSize);
    const minimumChars = charsBase < 36 ? 22 : 30;
    let maxChars = Math.max(minimumChars, Math.round(charsBase * 38 / fontSize));
    let lines = newsLines(title, maxChars, 3);
    while (fontSize > 24 && lines.some(line => line.length > maxChars)) {
      fontSize -= 1;
      maxChars = Math.max(minimumChars, Math.round(charsBase * 38 / fontSize));
      lines = newsLines(title, maxChars, 3);
    }
    if (lines.some(line => line.length > maxChars)) {
      lines = lines.map((line, index) => index === lines.length - 1 && line.length > maxChars ? line.slice(0, Math.max(1, maxChars - 1)).trimEnd() + '…' : line);
    }
    return { fontSize, maxChars, lines };
  }

  function newsFont(value) {
    const fonts = ['Arial', 'Roboto', 'Georgia', 'Trebuchet MS', 'Verdana'], candidate = ctx.clean(value, 40);
    return fonts.includes(candidate) ? candidate : 'Arial';
  }

  function newsFontSize(value) {
    const candidate = Number(value);
    return Number.isInteger(candidate) && candidate >= 24 && candidate <= 56 ? candidate : 38;
  }

  function newsSourceFontSize(value) {
    const candidate = Number(value);
    return Number.isInteger(candidate) && candidate >= 8 && candidate <= 30 ? candidate : 15;
  }

  function newsLogoSize(value) {
    const candidate = Number(value);
    return Number.isInteger(candidate) && candidate >= 32 && candidate <= 112 ? candidate : 48;
  }

  function newsQrSize(value, fallback = 138) {
    const candidate = Number(value);
    return Number.isInteger(candidate) && candidate >= 64 && candidate <= 240 ? candidate : fallback;
  }

  function newsDecodeXml(value) {
    return String(value || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&#x([0-9a-f]+);/gi, (_, code) => safeCodePoint(parseInt(code, 16)))
      .replace(/&#(\d+);/g, (_, code) => safeCodePoint(Number(code)))
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  }

  function safeCodePoint(value) {
    return Number.isInteger(value) && value >= 0 && value <= 0x10FFFF && !(value >= 0xD800 && value <= 0xDFFF)
      ? String.fromCodePoint(value) : '\uFFFD';
  }

  function newsStripHtml(value) {
    return newsDecodeXml(value).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function newsXmlTag(block, tags) {
    for (const tag of tags) {
      const escapedTag = String(tag).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = String(block || '').match(new RegExp('<' + escapedTag + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + escapedTag + '>', 'i'));
      const value = newsStripHtml(match?.[1]);
      if (value) return value;
    }
    return '';
  }

  function newsXmlAttribute(block, tagPattern, attribute = 'url') {
    const escapedAttribute = String(attribute).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = String(block || '').match(new RegExp(`<${tagPattern}\\b[^>]*\\b${escapedAttribute}\\s*=\\s*["']([^"']+)["'][^>]*>`, 'i'));
    return newsDecodeXml(match?.[1] || '').trim();
  }

  function newsFeedEntries(xml, limit = 20) {
    const pattern = /<item\b[^>]*>[\s\S]*?<\/item\s*>|<entry\b[^>]*>[\s\S]*?<\/entry\s*>/gi;
    return [...String(xml || '').matchAll(pattern)].map((match) => match[0]).slice(0, limit);
  }

  function firstNewsFeedEntry(xml) { return newsFeedEntries(xml, 1)[0] || ''; }

  function newsFeedLink(block, sourceUrl) {
    const links = String(block || '').match(/<link\b[^>]*>[\s\S]*?<\/link\s*>/gi) || [];
    for (const linkTag of links) {
      const href = newsXmlAttribute(linkTag, 'link', 'href') || newsStripHtml(linkTag.replace(/^<link\b[^>]*>/i, '').replace(/<\/link\s*>$/i, ''));
      const rel = (linkTag.match(/\brel\s*=\s*["']([^"']+)["']/i)?.[1] || '').toLowerCase();
      if (rel === 'enclosure') continue;
      const resolved = ctx.validExternalUrl(href) || (() => { try { return new URL(href, sourceUrl).toString(); } catch (_) { return null; } })();
      if (resolved) return resolved;
    }
    const selfClosingLinks = String(block || '').match(/<link\b[^>]*\/\s*>/gi) || [];
    for (const linkTag of selfClosingLinks) {
      const rel = (linkTag.match(/\brel\s*=\s*["']([^"']+)["']/i)?.[1] || '').toLowerCase();
      if (rel === 'enclosure') continue;
      const href = newsXmlAttribute(linkTag, 'link', 'href');
      const resolved = ctx.validExternalUrl(href) || (() => { try { return new URL(href, sourceUrl).toString(); } catch (_) { return null; } })();
      if (resolved) return resolved;
    }
    const identifier = newsXmlTag(block, ['guid', 'id']);
    if (ctx.validExternalUrl(identifier)) return ctx.validExternalUrl(identifier);
    return ctx.validExternalUrl(sourceUrl);
  }

  function parseNewsFeedEntry(entry, sourceUrl, fallbackTitle) {
    const title = ctx.clean(newsXmlTag(entry, ['title']) || fallbackTitle || 'Notícia do canal', 240);
    const xmlDate = newsXmlTag(entry, ['pubDate', 'published', 'updated', 'dc:date', 'date']);
    const parsedDate = xmlDate && !Number.isNaN(Date.parse(xmlDate)) ? new Date(xmlDate).toISOString() : null;
    const imageCandidates = [
      newsXmlAttribute(entry, 'media:(?:content|thumbnail)'),
      newsXmlAttribute(entry, 'enclosure'),
      newsXmlTag(entry, ['image:url', 'media:content', 'media:thumbnail']),
      (entry.match(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/i)?.[1] || '')
    ];
    let imageUrl = null;
    for (const candidate of imageCandidates) {
      const rawCandidate = String(candidate || '').trim();
      if (!rawCandidate) continue;
      const resolved = ctx.validExternalUrl(rawCandidate) || (() => { try { return new URL(rawCandidate, sourceUrl).toString(); } catch (_) { return null; } })();
      if (resolved) { imageUrl = resolved; break; }
    }
    return { title, subtitle: null, imageUrl, articleUrl: newsFeedLink(entry, sourceUrl), updatedAt: parsedDate };
  }

  function parseNewsFeed(xml, sourceUrl, fallbackTitle) {
    const entries = newsFeedEntries(xml);
    const channelXml = String(xml || '').replace(/<item\b[^>]*>[\s\S]*?<\/item\s*>|<entry\b[^>]*>[\s\S]*?<\/entry\s*>/gi, '');
    const channelDateValue = newsXmlTag(channelXml, ['lastBuildDate', 'updated', 'pubDate', 'dc:date', 'date']);
    const channelUpdatedAt = channelDateValue && !Number.isNaN(Date.parse(channelDateValue)) ? new Date(channelDateValue).toISOString() : null;
    if (!entries.length) return { title: ctx.clean(fallbackTitle, 240) || 'Notícia do canal', subtitle: null, imageUrl: null, articleUrl: ctx.validExternalUrl(sourceUrl), updatedAt: channelUpdatedAt, items: [] };
    const items = entries.map((entry) => parseNewsFeedEntry(entry, sourceUrl, fallbackTitle));
    return { ...items[0], articleUrl: items[0].articleUrl || ctx.validExternalUrl(sourceUrl), updatedAt: items[0].updatedAt || channelUpdatedAt, channelUpdatedAt, items };
  }

  async function loadExternalSourceContent(source) {
    const fallbackTitle = ctx.clean(source?.name, 240) || 'Notícia do canal';
    if (!source?.url) return { title: fallbackTitle, subtitle: null, imageUrl: null, articleUrl: null, items: [] };
    const cacheKey = `${source.id || ''}:${source.updated_at || ''}:${source.url}`;
    const cached = ctx.externalContentCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return { ...cached.content, items: cached.content.items.map((item) => ({ ...item })) };
    let pending = ctx.externalContentPending.get(cacheKey);
    if (!pending) {
      pending = (async () => {
        const xml = await ctx.fetchExternalText(source.url);
        const content = parseNewsFeed(xml, source.url, fallbackTitle);
        ctx.externalContentCache.set(cacheKey, { content, expiresAt: Date.now() + (content.items.length ? 45_000 : 8_000) });
        while (ctx.externalContentCache.size > 100) ctx.externalContentCache.delete(ctx.externalContentCache.keys().next().value);
        return content;
      })().finally(() => ctx.externalContentPending.delete(cacheKey));
      ctx.externalContentPending.set(cacheKey, pending);
    }
    const content = await pending;
    return { ...content, items: content.items.map((item) => ({ ...item })) };
  }

  async function downloadNewsImageAsset(imageUrl) {
    const sourceUrl = ctx.validExternalUrl(imageUrl);
    if (!sourceUrl) return null;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    try {
      const response = await ctx.externalFetch(sourceUrl, { signal: controller.signal, headers: { Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*;q=0.8', 'User-Agent': 'TecPlay RSS reader' } });
      if (!response.ok) return null;
      const maxBytes = 8 * 1024 * 1024;
      const contentLength = Number(response.headers.get('content-length') || 0);
      if (contentLength > maxBytes) { controller.abort(); return null; }
      let buffer;
      if (response.body && typeof response.body[Symbol.asyncIterator] === 'function') {
        const chunks = []; let total = 0;
        for await (const chunk of response.body) {
          const piece = Buffer.from(chunk);
          total += piece.length;
          if (total > maxBytes) { controller.abort(); return null; }
          chunks.push(piece);
        }
        buffer = Buffer.concat(chunks);
      } else {
        buffer = Buffer.from(await response.arrayBuffer());
        if (buffer.length > maxBytes) return null;
      }
      const metadata = await ctx.sharp(buffer).metadata();
      const contentTypeByFormat = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', heif: 'image/avif' };
      const contentType = contentTypeByFormat[metadata.format] || contentTypeByFormat[String(metadata.mediaType || '').replace(/^image\//, '')] || null;
      if (!contentType) return null;
      return { buffer, contentType };
    } catch (_) { return null; } finally { clearTimeout(timeout); }
  }

  async function downloadNewsImage(imageUrl) {
    const asset = await downloadNewsImageAsset(imageUrl);
    return asset?.buffer || null;
  }

  async function createNewsQrCode(url, type = 'buffer') {
    const targetUrl = ctx.validExternalUrl(url);
    if (!targetUrl) return null;
    try {
      return type === 'dataUrl'
        ? await ctx.QRCode.toDataURL(targetUrl, { errorCorrectionLevel: 'M', margin: 1, width: 240, color: { dark: '#111827', light: '#FFFFFF' } })
        : await ctx.QRCode.toBuffer(targetUrl, { errorCorrectionLevel: 'M', margin: 1, width: 220, color: { dark: '#111827', light: '#FFFFFF' } });
    } catch (_) { return null; }
  }

  function newsStoredConfig(row) {
    try { const value = JSON.parse(row?.config_json || '{}'); return value && typeof value === 'object' ? value : {}; } catch (_) { return {}; }
  }

  function normalizeNewsLayout(value) {
    let candidate = value;
    if (typeof candidate === 'string') {
      try { candidate = JSON.parse(candidate); } catch (_) { candidate = null; }
    }
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return null;
    const layout = {};
    for (const key of ['title', 'source', 'qr', 'logo', 'globe', 'phone', 'sport', 'date']) {
      const position = candidate[key];
      if (!position || typeof position !== 'object') continue;
      const x = Number(position.x), y = Number(position.y), width = Number(position.width), scale = Number(position.scale);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const normalized = { x: Math.max(0, Math.min(100, x)), y: Math.max(0, Math.min(100, y)) };
      if (Number.isFinite(width) && width > 0) normalized.width = Math.max(1, Math.min(100, width));
      if (['title', 'source'].includes(key) && Number.isFinite(scale) && scale > 0) normalized.scale = Math.max(.35, Math.min(2.5, scale));
      if (position.hidden === true) normalized.hidden = true;
      layout[key] = normalized;
    }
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
        text: ctx.clean(box.text, 240),
        binding: ['free', 'source', 'title', 'subtitle'].includes(box.binding) ? box.binding : 'free',
        ...(box.hidden === true ? { hidden: true } : {})
      };
    });
    return Object.keys(layout).length ? layout : null;
  }

  async function newsAssetForOrganization(orgId, assetId) {
    if (!assetId) return null;
    const asset = await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]);
    if (!asset || asset.media_type !== 'IMAGE') throw Object.assign(new Error('Selecione uma imagem válida da biblioteca.'), { statusCode: 400, code: 'NEWS_IMAGE_REQUIRED' });
    return asset;
  }

  async function renderNewsImage(fields) {
    const dimensions = ctx.newsRenderDimensions(fields.templateKey), width = dimensions.width, height = dimensions.height, vertical = ctx.isVerticalNewsTemplate(fields.templateKey), family = ctx.newsTemplateFamily(fields.templateKey), backgroundColor = '#0B1320', composites = [];
    if (fields.rssImageBuffer) composites.push({ input: await ctx.sharp(fields.rssImageBuffer).resize(width, height, { fit: 'cover' }).toBuffer(), left: 0, top: 0 });
    const accent = newsHex(fields.accentColor, '#70B300'), textColor = newsHex(fields.textColor, '#FFFFFF'), titleColor = newsHex(fields.titleColor, textColor), sourceColor = newsHex(fields.sourceColor, textColor);
    const svgFont = newsXml(fields.fontFamily === 'Georgia' ? "Georgia, 'DejaVu Serif', serif" : `${fields.fontFamily || 'Arial'}, 'DejaVu Sans', 'Liberation Sans', sans-serif`);
    const date = new Date(fields.newsDate || Date.now()), safeDate = Number.isNaN(date.getTime()) ? new Date() : date, month = ctx.NEWS_MONTHS[safeDate.getUTCMonth()] || 'JAN', day = String(safeDate.getUTCDate()).padStart(2, '0');
    const layout = normalizeNewsLayout(fields.layout) || {};
    const sourceScale = Number.isFinite(Number(layout.source?.scale)) ? Math.max(.35, Math.min(2.5, Number(layout.source.scale))) : 1;
    const proportionalScale = Math.max(.5, Math.min(2.5, (newsSourceFontSize(fields.sourceFontSize) / 15) * sourceScale));
    const titleScale = Number.isFinite(Number(layout.title?.scale)) ? Math.max(.35, Math.min(2.5, Number(layout.title.scale))) : 1;
    const titleLayout = newsTitleLayout(fields.title, Number(fields.fontSize) * titleScale * proportionalScale, vertical ? 28 : 36);
    const titleX = layout.title ? Math.round((layout.title.x / 100) * width) : vertical ? 150 : 300;
    const titleMaxWidth = Math.max(200, width - titleX - 24);
    const adjustedCharsBase = Math.max(18, Math.round((vertical ? 28 : 36) * (titleMaxWidth / (vertical ? 546 : 956))));
    if (adjustedCharsBase !== (vertical ? 28 : 36)) Object.assign(titleLayout, newsTitleLayout(fields.title, Number(fields.fontSize) * titleScale * proportionalScale, adjustedCharsBase));
    const titleLineGap = Math.round(titleLayout.fontSize * 1.1);
    const titleBaseline = layout.title ? Math.round((layout.title.y / 100) * height + titleLayout.fontSize * .95) : vertical ? height - 138 : 568;
    const maxBottom = height - 20;
    const titleBottom = titleBaseline + (titleLayout.lines.length - 1) * titleLineGap + Math.round(titleLayout.fontSize * .25);
    const safeTitleBaseline = titleBottom > maxBottom ? Math.max(titleLayout.fontSize + 12, titleBaseline - (titleBottom - maxBottom)) : titleBaseline;
    const titleMarkup = layout.title?.hidden ? '' : titleLayout.lines.map((line, index) => '<text x="' + titleX + '" y="' + (safeTitleBaseline + index * titleLineGap) + '" fill="' + titleColor + '" font-family="' + svgFont + '" font-size="' + titleLayout.fontSize + '" font-weight="700">' + newsXml(line) + '</text>').join('');
    const subtitle = String(fields.subtitle || '').trim();
    const subtitleMarkup = subtitle ? '<text x="' + (vertical ? 150 : 300) + '" y="' + (vertical ? height - 32 : 690) + '" fill="' + titleColor + '" opacity=".82" font-family="' + svgFont + '" font-size="20">' + newsXml(newsLines(subtitle, vertical ? 28 : 48, 1)[0]) + '</text>' : '';
    const source = String(fields.sourceLabel || 'Fonte externa').trim();
    // O QR Code tem escala própria e mantém o tamanho solicitado mesmo quando
    // a fonte ou o título são ampliados.
    const qrSize = layout.qr?.width ? newsQrSize(Math.round((layout.qr.width / 100) * width), 138) : newsQrSize(Number(fields.qrSize || 138), 138);
    const qrPosition = layout.qr ? { x: Math.round((layout.qr.x / 100) * width), y: Math.round((layout.qr.y / 100) * height), width: qrSize } : family !== 'standard' ? { x: width - qrSize - 28, y: vertical ? Math.round(height * .055) : 18, width: qrSize } : vertical ? { x: width - qrSize - 28, y: Math.round(height * .08), width: qrSize } : { x: 125, y: 530, width: qrSize };
    const qrScale = qrPosition.width / 138, qrImageSize = Math.max(40, Math.round(130 * qrScale));
    const qrVisible = Boolean(fields.rssQrCodeBuffer && !layout.qr?.hidden);
    const qrMarkup = qrVisible ? '<rect x="' + qrPosition.x + '" y="' + qrPosition.y + '" width="' + qrPosition.width + '" height="' + Math.round(24 * qrScale) + '" rx="' + Math.max(2, Math.round(5 * qrScale)) + '" fill="' + accent + '" opacity=".94"/><text x="' + Math.round(qrPosition.x + qrPosition.width / 2) + '" y="' + Math.round(qrPosition.y + 17 * qrScale) + '" text-anchor="middle" textLength="' + Math.round(116 * qrScale) + '" lengthAdjust="spacingAndGlyphs" fill="#07100A" font-family="' + svgFont + '" font-size="' + Math.max(7, Math.round(12 * qrScale)) + '" font-weight="700">SAIBA MAIS</text><rect x="' + Math.round(qrPosition.x + 2 * qrScale) + '" y="' + Math.round(qrPosition.y + 28 * qrScale) + '" width="' + Math.round(134 * qrScale) + '" height="' + Math.round(145 * qrScale) + '" rx="' + Math.max(2, Math.round(5 * qrScale)) + '" fill="#FFFFFF" opacity=".98"/>' : '';
    const renderedSourceFontSize = Math.max(8, Math.min(56, Math.round(newsSourceFontSize(fields.sourceFontSize) * sourceScale)));
    const sourcePosition = layout.source ? { x: Math.round((layout.source.x / 100) * width), y: Math.round((layout.source.y / 100) * height) } : null;
    const sourceX = sourcePosition ? sourcePosition.x : vertical ? width - 28 : 1230;
    const sourceY = sourcePosition ? sourcePosition.y + renderedSourceFontSize : vertical ? height - 300 : 538;
    const sourceAnchor = sourcePosition ? 'start' : 'end';
    const sourceMarkup = layout.source?.hidden ? '' : '<text x="' + sourceX + '" y="' + sourceY + '" text-anchor="' + sourceAnchor + '" fill="' + sourceColor + '" font-family="' + svgFont + '" font-size="' + renderedSourceFontSize + '" font-weight="700">' + newsXml('Fonte: ' + source) + '</text>';
    const globePosition = layout.globe ? { x: Math.round((layout.globe.x / 100) * width), y: Math.round((layout.globe.y / 100) * height), width: Math.round(((layout.globe.width || 4.16) / 100) * width) } : vertical ? { x: 26, y: 26, width: 56 } : { x: 19, y: 12, width: 44 };
    const globeMarkup = layout.globe?.hidden ? '' : '<g transform="translate(' + globePosition.x + ' ' + globePosition.y + ') scale(' + (globePosition.width / 44).toFixed(4) + ')"><circle cx="22" cy="22" r="20" fill="none" stroke="#F6FFF7" stroke-width="4"/><path d="M0 22h44M22 0c-7 6-10 14-10 22s3 16 10 22M22 0c7 6 10 14 10 22s-3 16-10 22M5 10c10 4 24 4 34 0M5 34c10-4 24-4 34 0" fill="none" stroke="#F6FFF7" stroke-width="2" opacity=".96"/></g>';
    const datePosition = layout.date ? { x: Math.round((layout.date.x / 100) * width), y: Math.round((layout.date.y / 100) * height), width: Math.round(((layout.date.width || 6.4) / 100) * width) } : vertical ? { x: 0, y: height - 115, width: 96 } : { x: 0, y: 625, width: 82 };
    const safeDateY = Math.max(12, Math.min(height - Math.round(68 * (datePosition.width / 82)) - 10, datePosition.y));
    const dateMarkup = layout.date?.hidden ? '' : '<g transform="translate(' + datePosition.x + ' ' + safeDateY + ') scale(' + (datePosition.width / 82).toFixed(4) + ')"><text x="41" y="16" text-anchor="middle" fill="#F6FFF7" font-family="' + svgFont + '" font-size="25" font-weight="800">' + newsXml(month) + '</text><text x="41" y="58" text-anchor="middle" fill="#F6FFF7" font-family="' + svgFont + '" font-size="34" font-weight="800">' + newsXml(day) + '</text></g>';
    const additionalElementMarkup = ['phone', 'sport'].map((key) => {
      if (!layout[key] || layout[key].hidden) return '';
      const position = layout[key] || { x: 12, y: key === 'phone' ? 24 : 36, width: 7 };
      const x = Math.round((position.x / 100) * width), y = Math.round((position.y / 100) * height), size = Math.max(28, Math.round(((position.width || 7) / 100) * width));
      const glyph = key === 'phone' ? '☎' : '⚽';
      return '<g transform="translate(' + x + ' ' + y + ')"><rect width="' + size + '" height="' + size + '" rx="' + Math.max(5, Math.round(size * .14)) + '" fill="' + accent + '" fill-opacity=".82" stroke="#FFFFFF" stroke-opacity=".72" stroke-width="2"/><text x="' + Math.round(size / 2) + '" y="' + Math.round(size * .68) + '" text-anchor="middle" fill="#FFFFFF" font-family="Arial" font-size="' + Math.round(size * .58) + '">' + glyph + '</text></g>';
    }).join('');
    const textBoxMarkup = Object.keys(layout).filter((key) => /^textBox[1-9][0-9]*$/.test(key) && !layout[key]?.hidden).map((key) => {
      const box = layout[key], binding = box.binding || 'free';
      const value = binding === 'source' ? 'Fonte: ' + source : binding === 'title' ? fields.title : binding === 'subtitle' ? (subtitle || fields.title) : (box.text || 'Caixa de texto');
      const boxX = Math.round((box.x / 100) * width), boxY = Math.round((box.y / 100) * height), boxWidth = Math.max(120, Math.round(((box.width || 38) / 100) * width)), fontSize = Math.max(12, Math.min(72, Math.round(28 * (box.scale || 1))));
      const lines = newsLines(value, Math.max(12, Math.round(boxWidth / Math.max(8, fontSize * .55))), 4);
      return lines.map((line, index) => '<text x="' + boxX + '" y="' + (boxY + fontSize + index * Math.round(fontSize * 1.12)) + '" fill="' + (binding === 'source' ? sourceColor : titleColor) + '" font-family="' + svgFont + '" font-size="' + fontSize + '" font-weight="700">' + newsXml(line) + '</text>').join('');
    }).join('');
    if (family !== 'standard') {
      const specialTitleLayout = newsTitleLayout(fields.title, Number(fields.fontSize) * titleScale * proportionalScale, vertical ? 25 : 50);
      const specialTitleX = layout.title ? Math.round((layout.title.x / 100) * width) : vertical ? 34 : 48;
      const specialTitleBaseline = layout.title ? Math.round((layout.title.y / 100) * height + specialTitleLayout.fontSize * .95) : vertical ? height - 170 : height - 64;
      const specialTitleMarkup = layout.title?.hidden ? '' : specialTitleLayout.lines.map((line, index) => '<text x="' + specialTitleX + '" y="' + (specialTitleBaseline + index * Math.round(specialTitleLayout.fontSize * 1.08)) + '" fill="' + titleColor + '" font-family="' + svgFont + '" font-size="' + specialTitleLayout.fontSize + '" font-weight="700">' + newsXml(line) + '</text>').join('');
      const specialCategory = newsXml(source.toUpperCase() || (family === 'auto-sport' ? 'AUTOS' : 'VEJA'));
      const categoryY = vertical ? Math.round(height * .69) + Math.round(renderedSourceFontSize * 1.2) : Math.round(height * .70) + Math.round(renderedSourceFontSize * 1.2);
      const categoryMarkup = family === 'auto-sport' && !layout.source?.hidden ? '<text x="' + (layout.source ? Math.round((layout.source.x / 100) * width) : (vertical ? 34 : 48)) + '" y="' + (layout.source ? Math.round((layout.source.y / 100) * height + renderedSourceFontSize) : categoryY) + '" fill="' + sourceColor + '" font-family="' + svgFont + '" font-size="' + renderedSourceFontSize + '" font-weight="700">' + specialCategory + '</text>' : '';
      const publishedLabel = 'Publicado em: ' + safeDate.toLocaleString('pt-BR', { hour12: false }).replace(',', '');
      const brandX = vertical ? width - 146 : width - 142, brandY = vertical ? height - 142 : height - 112;
      const brandMarkup = family === 'auto-sport'
        ? '<circle cx="' + (brandX + 62) + '" cy="' + (brandY + 62) + '" r="54" fill="#6F8FBF" stroke="#C9D8F1" stroke-width="3"/><text x="' + (brandX + 62) + '" y="' + (brandY + 56) + '" text-anchor="middle" fill="#18243A" font-family="Arial" font-size="24" font-weight="900">AUTO</text><text x="' + (brandX + 62) + '" y="' + (brandY + 82) + '" text-anchor="middle" fill="#E9F0FF" font-family="Arial" font-size="18" font-weight="900">ESPORTE</text>'
        : '<circle cx="' + (brandX + 58) + '" cy="' + (brandY + 58) + '" r="53" fill="#EE302B"/><text x="' + (brandX + 58) + '" y="' + (brandY + 70) + '" text-anchor="middle" fill="#FFFFFF" font-family="Georgia, serif" font-size="34" font-weight="700">veja</text>';
      const logoPath = fields.logoAsset && !layout.logo?.hidden ? ctx.mediaStoragePath(fields.logoAsset.storage_key) : null;
      const specialBandY = family === 'auto-sport' ? Math.round(height * (vertical ? .68 : .70)) : Math.round(height * .64);
      const specialOverlay = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '">',
        '<defs><linearGradient id="specialShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".04"/><stop offset=".60" stop-color="#000" stop-opacity=".16"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></linearGradient></defs>',
        '<rect width="' + width + '" height="' + height + '" fill="url(#specialShade)"/>',
        '<rect x="0" y="' + specialBandY + '" width="' + width + '" height="' + (height - specialBandY) + '" fill="#050608" fill-opacity="' + (family === 'auto-sport' ? '.82' : '.94') + '"/>',
        family === 'auto-sport' ? '<rect x="0" y="' + specialBandY + '" width="' + (vertical ? 18 : 22) + '" height="' + (height - specialBandY) + '" fill="' + accent + '"/>' : '<rect x="' + (vertical ? 24 : 8) + '" y="' + (height - (vertical ? 22 : 12)) + '" width="' + (width - (vertical ? 48 : 16)) + '" height="' + (vertical ? 10 : 8) + '" fill="' + accent + '"/>',
        qrMarkup,
        categoryMarkup,
        specialTitleMarkup,
        family === 'veja' && !layout.source?.hidden ? '<text x="' + (vertical ? 34 : 48) + '" y="' + (height - (vertical ? 48 : 26)) + '" fill="' + sourceColor + '" font-family="' + svgFont + '" font-size="' + Math.max(12, Math.round(renderedSourceFontSize * .78)) + '">' + newsXml(publishedLabel) + '</text>' : '',
        !logoPath && !layout.logo?.hidden ? brandMarkup : '',
        '</svg>'
      ].join('');
      composites.push({ input: Buffer.from(specialOverlay), left: 0, top: 0 });
      if (qrVisible) composites.push({ input: await ctx.sharp(fields.rssQrCodeBuffer).resize(qrImageSize, qrImageSize, { fit: 'contain', background: '#FFFFFF' }).png().toBuffer(), left: Math.round(qrPosition.x + 6 * qrScale), top: Math.round(qrPosition.y + 35 * qrScale) });
      if (logoPath && ctx.fs.existsSync(logoPath)) {
        const logoSize = layout.logo?.width ? Math.max(32, Math.min(640, Math.round((layout.logo.width / 100) * width))) : Math.max(newsLogoSize(fields.logoSize), vertical ? 84 : 76);
        const logoPadding = Math.max(3, Math.round(logoSize * 0.06));
        const logoInnerSize = logoSize - (logoPadding * 2);
        const logoBuffer = await ctx.sharp(logoPath).rotate().ensureAlpha().resize({ width: logoInnerSize, height: logoInnerSize, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).extend({ top: logoPadding, bottom: logoPadding, left: logoPadding, right: logoPadding, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
        const logoLeft = layout.logo ? Math.round((layout.logo.x / 100) * width) : width - logoSize - (vertical ? 18 : 22);
        const logoTop = layout.logo ? Math.round((layout.logo.y / 100) * height) : height - logoSize - (vertical ? 22 : 18);
        composites.push({ input: logoBuffer, left: logoLeft, top: logoTop });
      }
      return ctx.sharp({ create: { width, height, channels: 4, background: backgroundColor } }).composite(composites).png().toBuffer();
    }
    const overlay = [
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '">',
      '<defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".04"/><stop offset=".58" stop-color="#000" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity=".96"/></linearGradient></defs>',
      '<rect width="' + width + '" height="' + height + '" fill="url(#shade)"/>',
      '<rect x="0" y="0" width="' + (vertical ? 96 : 82) + '" height="' + height + '" fill="' + accent + '"/>',
      '<rect x="' + (vertical ? 96 : 82) + '" y="0" width="5" height="' + height + '" fill="' + accent + '" opacity=".55"/>',
      globeMarkup,
      additionalElementMarkup,
      dateMarkup,
      qrMarkup,
      titleMarkup, subtitleMarkup, textBoxMarkup,
      sourceMarkup,
      '</svg>'
    ].join('');
    composites.push({ input: Buffer.from(overlay), left: 0, top: 0 });
    if (qrVisible) composites.push({ input: await ctx.sharp(fields.rssQrCodeBuffer).resize(qrImageSize, qrImageSize, { fit: 'contain', background: '#FFFFFF' }).png().toBuffer(), left: Math.round(qrPosition.x + 6 * qrScale), top: Math.round(qrPosition.y + 35 * qrScale) });
    if (fields.logoAsset && !layout.logo?.hidden) {
      const logoPath = ctx.mediaStoragePath(fields.logoAsset.storage_key);
      if (logoPath && ctx.fs.existsSync(logoPath)) {
        const logoSize = layout.logo?.width ? Math.max(32, Math.min(640, Math.round((layout.logo.width / 100) * width))) : newsLogoSize(fields.logoSize);
        const logoPadding = Math.max(3, Math.round(logoSize * 0.06));
        const logoInnerSize = logoSize - (logoPadding * 2);
        const logoBuffer = await ctx.sharp(logoPath).rotate().ensureAlpha().resize({ width: logoInnerSize, height: logoInnerSize, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).extend({ top: logoPadding, bottom: logoPadding, left: logoPadding, right: logoPadding, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
        const logoLeft = layout.logo ? Math.round((layout.logo.x / 100) * width) : width - logoSize - (vertical ? 20 : 14);
        const logoTop = layout.logo ? Math.round((layout.logo.y / 100) * height) : vertical ? 20 : 14;
        composites.push({ input: logoBuffer, left: logoLeft, top: logoTop });
      }
    }
    return ctx.sharp({ create: { width, height, channels: 4, background: backgroundColor } }).composite(composites).png().toBuffer();
  }

  async function ensureNewsRenderedAsset(orgId, row, force = false) {
    if (!row || (row.rendered_asset_id && !force)) return row;
    const lockKey = `${orgId}:${row.id}`;
    const existingLock = ctx.newsRenderRepairLocks.get(lockKey);
    if (existingLock) return existingLock;
    const repair = (async () => {
      const current = await ctx.get(ctx.db, 'SELECT n.*, s.name AS source_name FROM news_items n LEFT JOIN external_content_sources s ON s.id=n.source_id WHERE n.id=? AND n.organization_id=?', [row.id, orgId]);
      if (!current || (current.rendered_asset_id && !force)) return current || row;
      const storedConfig = newsStoredConfig(current);
      const source = current.source_id ? await ctx.get(ctx.db, 'SELECT * FROM external_content_sources WHERE id=? AND organization_id=?', [current.source_id, orgId]) : null;
      let feedContent = {};
      if (source) feedContent = await loadExternalSourceContent(source);
      const title = ctx.clean(feedContent.title || current.title || storedConfig.rssTitle || source?.name || current.source_name, 240) || 'Notícia do canal';
      const sourceLabel = source?.name || current.source_name || 'Fonte externa';
      const firstFeedItem = feedContent.items?.[0] || {};
      const rssImageUrl = ctx.validExternalUrl(firstFeedItem.imageUrl) || ctx.validExternalUrl(feedContent.imageUrl) || ctx.validExternalUrl(storedConfig.rssImageUrl) || null;
      const rssArticleUrl = ctx.validExternalUrl(firstFeedItem.articleUrl) || ctx.validExternalUrl(feedContent.articleUrl) || ctx.validExternalUrl(storedConfig.rssArticleUrl) || ctx.validExternalUrl(source?.url) || null;
      const rssImageBuffer = await downloadNewsImage(rssImageUrl);
      const rssQrCodeBuffer = await createNewsQrCode(rssArticleUrl);
      let logoAsset = null;
      if (current.logo_asset_id) {
        try { logoAsset = await newsAssetForOrganization(orgId, current.logo_asset_id); } catch (_) { logoAsset = null; }
      }
      const template = ctx.NEWS_TEMPLATES.find((candidate) => candidate.key === current.template_key);
      const renderDimensions = ctx.newsRenderDimensions(current.template_key);
      const fields = {
        templateKey: current.template_key,
        title,
        sourceLabel,
        fontFamily: newsFont(current.font_family || storedConfig.fontFamily),
        fontSize: newsFontSize(current.font_size || storedConfig.fontSize),
        sourceFontSize: newsSourceFontSize(storedConfig.sourceFontSize),
        titleColor: newsHex(storedConfig.titleColor, newsHex(current.text_color, '#FFFFFF')),
        sourceColor: newsHex(storedConfig.sourceColor, newsHex(current.text_color, '#FFFFFF')),
        logoSize: newsLogoSize(current.logo_size || storedConfig.logoSize),
        qrSize: newsQrSize(storedConfig.qrSize, storedConfig.layout?.qr?.width ? Math.round((storedConfig.layout.qr.width / 100) * renderDimensions.width) : 138),
        accentColor: newsHex(current.accent_color, template?.defaultAccent || '#70B300'),
        textColor: newsHex(current.text_color, '#FFFFFF'),
        newsDate: storedConfig.newsDate || current.created_at || ctx.nowIso(),
        rssImageBuffer,
        rssQrCodeBuffer,
        logoAsset,
        layout: normalizeNewsLayout(storedConfig.layout)
      };
      const buffer = await renderNewsImage(fields);
      const storageKey = `news/${orgId}/${current.id}.png`;
      const filePath = ctx.mediaStoragePath(storageKey);
      if (!filePath) throw new Error('Caminho de mídia inválido.');
      const existingAsset = await ctx.get(ctx.db, 'SELECT id FROM media_assets WHERE organization_id=? AND storage_key=?', [orgId, storageKey]);
      await ctx.fs.promises.mkdir(ctx.path.dirname(filePath), { recursive: true });
      await ctx.fs.promises.writeFile(filePath, buffer);
      const assetId = existingAsset?.id || ctx.id(), stamp = ctx.nowIso(), digest = ctx.crypto.createHash('sha256').update(buffer).digest('hex');
      const nextConfig = {
        ...storedConfig,
        templateKey: current.template_key,
        newsName: storedConfig.newsName || current.name || title,
        rssTitle: storedConfig.rssTitle || current.title || title,
        rssImageUrl: storedConfig.rssImageUrl || rssImageUrl || '',
        rssArticleUrl: storedConfig.rssArticleUrl || rssArticleUrl || '',
        newsDate: storedConfig.newsDate || fields.newsDate,
        fontSize: storedConfig.fontSize || fields.fontSize,
        sourceFontSize: storedConfig.sourceFontSize || fields.sourceFontSize,
        titleColor: storedConfig.titleColor || fields.titleColor,
        sourceColor: storedConfig.sourceColor || fields.sourceColor,
        logoSize: storedConfig.logoSize || fields.logoSize,
        qrSize: storedConfig.qrSize || fields.qrSize,
        layout: fields.layout
      };
      try {
        await ctx.withTransaction(ctx.db, async () => {
          if (existingAsset) {
            await ctx.run(ctx.db, 'UPDATE media_assets SET original_filename=?,source_type=?,size_bytes=?,sha256=?,width=?,height=?,updated_at=? WHERE id=? AND organization_id=?', ['noticia-' + ctx.slugify(fields.title) + '.png', current.source_id ? 'RSS' : 'OTHER', buffer.length, digest, renderDimensions.width, renderDimensions.height, stamp, assetId, orgId]);
          } else {
            await ctx.run(ctx.db, 'INSERT INTO media_assets (id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,created_at,updated_at) VALUES (?,?,NULL,?,?,?,?,?,?,?,?,?,?,?,?)', [assetId, orgId, current.source_id ? 'RSS' : 'OTHER', 'IMAGE', 'noticia-' + ctx.slugify(fields.title) + '.png', storageKey, 'image/png', buffer.length, digest, renderDimensions.width, renderDimensions.height, null, stamp, stamp]);
          }
          await ctx.run(ctx.db, 'UPDATE news_items SET rendered_asset_id=?,config_json=?,updated_at=? WHERE id=? AND organization_id=?', [assetId, JSON.stringify(nextConfig), stamp, current.id, orgId]);
        });
      } catch (error) {
        if (!existingAsset) await ctx.fs.promises.rm(filePath, { force: true }).catch(() => {});
        throw error;
      }
      return { ...current, rendered_asset_id: assetId, config_json: JSON.stringify(nextConfig) };
    })().finally(() => ctx.newsRenderRepairLocks.delete(lockKey));
    ctx.newsRenderRepairLocks.set(lockKey, repair);
    return repair;
  }

  async function repairNewsRows(orgId, rows, force = false) {
    return Promise.all(rows.map(async (row) => {
      try { return await ensureNewsRenderedAsset(orgId, row, force); } catch (_) { return row; }
    }));
  }

  async function normalizeNewsInput(req, orgId, current = null) {
    const body = req.body || {}, templateKey = ctx.clean(body.templateKey ?? body.template_key ?? current?.template_key ?? 'editorial', 60);
    if (!ctx.NEWS_TEMPLATES.some((template) => template.key === templateKey)) throw Object.assign(new Error('Template de notícia inválido.'), { statusCode: 400, code: 'NEWS_TEMPLATE_INVALID' });
    const logoAssetId = ctx.clean(body.logoAssetId ?? body.logo_asset_id ?? current?.logo_asset_id, 100) || null;
    const sourceId = ctx.clean(body.sourceId ?? body.source_id ?? current?.source_id, 100) || null;
    const logoAsset = await newsAssetForOrganization(orgId, logoAssetId);
    const source = sourceId ? await ctx.get(ctx.db, 'SELECT * FROM external_content_sources WHERE id=? AND organization_id=? AND status=?', [sourceId, orgId, 'ACTIVE']) : null;
    if (sourceId && !source) throw Object.assign(new Error('Fonte externa fora do escopo da empresa.'), { statusCode: 403, code: 'EXTERNAL_SOURCE_SCOPE_FORBIDDEN' });
    const storedConfig = newsStoredConfig(current), sourceChanged = Boolean(current) && String(sourceId || '') !== String(current.source_id || ''), previousRss = sourceChanged ? {} : storedConfig, layout = normalizeNewsLayout(body.layout ?? storedConfig.layout), feedContent = await loadExternalSourceContent(source);
    const title = ctx.clean(feedContent.title || previousRss.rssTitle || (sourceChanged ? '' : current?.title) || source?.name || (sourceChanged ? '' : current?.source_name), 240) || 'Notícia do canal';
    const name = ctx.clean(body.name ?? body.newsName ?? current?.name ?? storedConfig.newsName ?? '', 160) || title;
    const subtitle = null;
    const rssImageUrl = ctx.validExternalUrl(feedContent.imageUrl) || ctx.validExternalUrl(previousRss.rssImageUrl) || null;
    const rssArticleUrl = ctx.validExternalUrl(feedContent.articleUrl) || ctx.validExternalUrl(source?.url) || ctx.validExternalUrl(previousRss.rssArticleUrl) || null;
    const rssImageBuffer = await downloadNewsImage(rssImageUrl);
    const rssQrCodeBuffer = await createNewsQrCode(rssArticleUrl);
    const newsDate = storedConfig.newsDate || ctx.nowIso();
    const durationSeconds = Number(body.durationSeconds ?? body.duration_seconds ?? current?.duration_seconds ?? 10);
    if (!Number.isFinite(durationSeconds) || durationSeconds < 1 || durationSeconds > 86400) throw Object.assign(new Error('A duração deve estar entre 1 e 86400 segundos.'), { statusCode: 400, code: 'NEWS_DURATION_INVALID' });
    const favorite = body.favorite === undefined ? Boolean(current?.favorite) : body.favorite === true || body.favorite === 1 || body.favorite === 'true';
    return {
      templateKey, name, title, subtitle, logoAssetId, sourceId, logoAsset, source, rssImageUrl, rssArticleUrl, rssImageBuffer, rssQrCodeBuffer, newsDate,
      sourceLabel: source?.name || current?.source_name || 'Fonte externa',
      fontFamily: newsFont(body.fontFamily ?? body.font_family ?? current?.font_family),
      fontSize: newsFontSize(body.fontSize ?? body.font_size ?? current?.font_size),
      sourceFontSize: newsSourceFontSize(body.sourceFontSize ?? body.source_font_size ?? storedConfig.sourceFontSize),
      titleColor: newsHex(body.titleColor ?? body.title_color ?? storedConfig.titleColor ?? current?.text_color, '#FFFFFF'),
      sourceColor: newsHex(body.sourceColor ?? body.source_color ?? storedConfig.sourceColor ?? current?.text_color, '#FFFFFF'),
      logoSize: newsLogoSize(body.logoSize ?? body.logo_size ?? current?.logo_size),
      qrSize: newsQrSize(body.qrSize ?? body.qr_size ?? storedConfig.qrSize, storedConfig.layout?.qr?.width ? Math.round((storedConfig.layout.qr.width / 100) * ctx.newsRenderDimensions(templateKey).width) : 138),
      accentColor: newsHex(body.accentColor ?? body.accent_color ?? current?.accent_color, ctx.NEWS_TEMPLATES.find((template) => template.key === templateKey)?.defaultAccent || '#70B300'),
      textColor: newsHex(body.textColor ?? body.text_color ?? current?.text_color, '#FFFFFF'),
      durationSeconds, favorite, layout
    };
  }

  function publicNews(row) {
    const storedConfig = newsStoredConfig(row);
    return {
      id: row.id, template_key: row.template_key, name: row.name || row.title || '', title: row.title, subtitle: row.subtitle || '',
      logo_asset_id: row.logo_asset_id || '', background_asset_id: row.background_asset_id || '',
      rss_title: storedConfig.rssTitle || row.title || '', rss_image_url: storedConfig.rssImageUrl || '', rss_article_url: storedConfig.rssArticleUrl || '', news_date: storedConfig.newsDate || row.created_at || '',
      source_id: row.source_id || '', source_name: row.source_name || '', font_family: row.font_family, font_size: Number(row.font_size || 38), source_font_size: newsSourceFontSize(storedConfig.sourceFontSize), logo_size: Number(row.logo_size || 64), qr_size: newsQrSize(storedConfig.qrSize, storedConfig.layout?.qr?.width ? Math.round((storedConfig.layout.qr.width / 100) * ctx.newsRenderDimensions(row.template_key).width) : 138),
      accent_color: row.accent_color, text_color: row.text_color, title_color: newsHex(storedConfig.titleColor, newsHex(row.text_color, '#FFFFFF')), source_color: newsHex(storedConfig.sourceColor, newsHex(row.text_color, '#FFFFFF')), duration_seconds: Number(row.duration_seconds || 10),
      favorite: Boolean(row.favorite), rendered_asset_id: row.rendered_asset_id || '', layout: normalizeNewsLayout(storedConfig.layout),
      preview_url: row.rendered_asset_id ? '/api/org/media/' + encodeURIComponent(row.rendered_asset_id) + '/file?v=' + encodeURIComponent(row.updated_at || row.rendered_asset_id) : null,
      created_at: row.created_at, updated_at: row.updated_at
    };
  }

  async function createNews(req, res, orgId) {
    const fields = await normalizeNewsInput(req, orgId), newsId = ctx.id(), stamp = ctx.nowIso(), storageKey = 'news/' + orgId + '/' + newsId + '.png', filePath = ctx.mediaStoragePath(storageKey);
    try {
      const buffer = await renderNewsImage(fields);
      await ctx.fs.promises.mkdir(ctx.path.dirname(filePath), { recursive: true });
      await ctx.fs.promises.writeFile(filePath, buffer);
      const assetId = ctx.id(), filename = 'noticia-' + ctx.slugify(fields.title) + '.png', digest = ctx.crypto.createHash('sha256').update(buffer).digest('hex');
      await ctx.withTransaction(ctx.db, async () => {
        const dimensions = ctx.newsRenderDimensions(fields.templateKey);
        await ctx.run(ctx.db, 'INSERT INTO media_assets (id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,created_at,updated_at) VALUES (?,?,NULL,?,?,?,?,?,?,?,?,?,?,?,?)', [assetId, orgId, fields.sourceId ? 'RSS' : 'OTHER', 'IMAGE', filename, storageKey, 'image/png', buffer.length, digest, dimensions.width, dimensions.height, null, stamp, stamp]);
        await ctx.run(ctx.db, 'INSERT INTO news_items (id,organization_id,template_key,name,title,subtitle,logo_asset_id,background_asset_id,source_id,font_family,font_size,logo_size,accent_color,text_color,duration_seconds,favorite,rendered_asset_id,config_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', [newsId, orgId, fields.templateKey, fields.name, fields.title, fields.subtitle, fields.logoAssetId, null, fields.sourceId, fields.fontFamily, fields.fontSize, fields.logoSize, fields.accentColor, fields.textColor, fields.durationSeconds, fields.favorite ? 1 : 0, assetId, JSON.stringify({ templateKey: fields.templateKey, newsName: fields.name, rssTitle: fields.title, rssImageUrl: fields.rssImageUrl, rssArticleUrl: fields.rssArticleUrl, newsDate: fields.newsDate, fontSize: fields.fontSize, sourceFontSize: fields.sourceFontSize, titleColor: fields.titleColor, sourceColor: fields.sourceColor, logoSize: fields.logoSize, qrSize: fields.qrSize, layout: fields.layout }), stamp, stamp]);
        await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'NEWS', newsId, 'NEWS_CREATED', null, { organizationId: orgId, renderedAssetId: assetId, sourceId: fields.sourceId });
      });
      const row = await ctx.get(ctx.db, 'SELECT n.*, s.name AS source_name FROM news_items n LEFT JOIN external_content_sources s ON s.id=n.source_id WHERE n.id=?', [newsId]);
      return ctx.ok(res, { news: publicNews(row) });
    } catch (error) { if (filePath) await ctx.fs.promises.rm(filePath, { force: true }).catch(() => {}); throw error; }
  }

  async function updateNews(req, res, orgId, newsId) {
    const current = await ctx.get(ctx.db, 'SELECT n.*, s.name AS source_name FROM news_items n LEFT JOIN external_content_sources s ON s.id=n.source_id WHERE n.id=? AND n.organization_id=?', [newsId, orgId]);
    if (!current) return ctx.fail(res, 404, 'NEWS_NOT_FOUND', 'Notícia não encontrada.');
    const fields = await normalizeNewsInput(req, orgId, current), renderedStorageKey = 'news/' + orgId + '/' + newsId + '.png', filePath = ctx.mediaStoragePath(renderedStorageKey);
    const buffer = await renderNewsImage(fields);
    await ctx.fs.promises.mkdir(ctx.path.dirname(filePath), { recursive: true });
    await ctx.fs.promises.writeFile(filePath, buffer);
    const existingRenderedAsset = current.rendered_asset_id ? null : await ctx.get(ctx.db, 'SELECT id FROM media_assets WHERE organization_id=? AND storage_key=?', [orgId, renderedStorageKey]);
    const digest = ctx.crypto.createHash('sha256').update(buffer).digest('hex'), stamp = ctx.nowIso(), renderedAssetId = current.rendered_asset_id || existingRenderedAsset?.id || ctx.id();
    await ctx.withTransaction(ctx.db, async () => {
      if (current.rendered_asset_id || existingRenderedAsset) {
        const dimensions = ctx.newsRenderDimensions(fields.templateKey);
        await ctx.run(ctx.db, 'UPDATE media_assets SET original_filename=?,source_type=?,size_bytes=?,sha256=?,width=?,height=?,updated_at=? WHERE id=? AND organization_id=?', ['noticia-' + ctx.slugify(fields.title) + '.png', fields.sourceId ? 'RSS' : 'OTHER', buffer.length, digest, dimensions.width, dimensions.height, stamp, renderedAssetId, orgId]);
      } else {
        const dimensions = ctx.newsRenderDimensions(fields.templateKey);
        await ctx.run(ctx.db, 'INSERT INTO media_assets (id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,created_at,updated_at) VALUES (?,?,NULL,?,?,?,?,?,?,?,?,?,?,?,?)', [renderedAssetId, orgId, fields.sourceId ? 'RSS' : 'OTHER', 'IMAGE', 'noticia-' + ctx.slugify(fields.title) + '.png', renderedStorageKey, 'image/png', buffer.length, digest, dimensions.width, dimensions.height, null, stamp, stamp]);
      }
      await ctx.run(ctx.db, 'UPDATE news_items SET template_key=?,name=?,title=?,subtitle=?,logo_asset_id=?,background_asset_id=?,source_id=?,font_family=?,font_size=?,logo_size=?,accent_color=?,text_color=?,duration_seconds=?,favorite=?,rendered_asset_id=?,config_json=?,updated_at=? WHERE id=? AND organization_id=?', [fields.templateKey, fields.name, fields.title, fields.subtitle, fields.logoAssetId, null, fields.sourceId, fields.fontFamily, fields.fontSize, fields.logoSize, fields.accentColor, fields.textColor, fields.durationSeconds, fields.favorite ? 1 : 0, renderedAssetId, JSON.stringify({ templateKey: fields.templateKey, newsName: fields.name, rssTitle: fields.title, rssImageUrl: fields.rssImageUrl, rssArticleUrl: fields.rssArticleUrl, newsDate: fields.newsDate, fontSize: fields.fontSize, sourceFontSize: fields.sourceFontSize, titleColor: fields.titleColor, sourceColor: fields.sourceColor, logoSize: fields.logoSize, qrSize: fields.qrSize, layout: fields.layout }), stamp, newsId, orgId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'NEWS', newsId, 'NEWS_UPDATED', null, { organizationId: orgId, sourceId: fields.sourceId });
    });
    const row = await ctx.get(ctx.db, 'SELECT n.*, s.name AS source_name FROM news_items n LEFT JOIN external_content_sources s ON s.id=n.source_id WHERE n.id=?', [newsId]);
    return ctx.ok(res, { news: publicNews(row) });
  }

  return { newsData, newsEditorData, newsHex, newsXml, newsLines, newsTitleLayout, newsFont, newsFontSize, newsSourceFontSize, newsLogoSize, newsQrSize, newsDecodeXml, newsStripHtml, newsXmlTag, newsXmlAttribute, newsFeedEntries, firstNewsFeedEntry, newsFeedLink, parseNewsFeedEntry, parseNewsFeed, loadExternalSourceContent, downloadNewsImageAsset, downloadNewsImage, createNewsQrCode, newsStoredConfig, normalizeNewsLayout, newsAssetForOrganization, renderNewsImage, ensureNewsRenderedAsset, repairNewsRows, normalizeNewsInput, publicNews, createNews, updateNews };
};

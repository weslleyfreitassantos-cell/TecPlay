const FRAME_LAYOUTS = Object.freeze({
  'portrait-fullscreen': Object.freeze({
    key: 'portrait-fullscreen', label: 'Vertical completo',
    description: 'Uma mídia ocupa toda a tela vertical.',
    orientation: 'portrait', aspectRatio: '9:16',
    zones: Object.freeze([{ id: 'main', label: 'Tela inteira', x: 0, y: 0, width: 100, height: 100 }])
  }),
  'portrait-split': Object.freeze({
    key: 'portrait-split', label: 'Vertical em duas partes',
    description: 'Duas áreas empilhadas na tela vertical.',
    orientation: 'portrait', aspectRatio: '9:16',
    zones: Object.freeze([
      { id: 'main', label: 'Área superior', x: 0, y: 0, width: 100, height: 50 },
      { id: 'secondary', label: 'Área inferior', x: 0, y: 50, width: 100, height: 50 }
    ])
  }),
  'portrait-thirds': Object.freeze({
    key: 'portrait-thirds', label: 'Vertical em três partes',
    description: 'Três áreas empilhadas na tela vertical.',
    orientation: 'portrait', aspectRatio: '9:16',
    zones: Object.freeze([
      { id: 'top', label: 'Área superior', x: 0, y: 0, width: 100, height: 33.333 },
      { id: 'main', label: 'Área central', x: 0, y: 33.333, width: 100, height: 33.334 },
      { id: 'bottom', label: 'Área inferior', x: 0, y: 66.667, width: 100, height: 33.333 }
    ])
  }),
  'portrait-top-three': Object.freeze({
    key: 'portrait-top-three', label: 'Três áreas no topo + principal',
    description: 'Três áreas superiores e uma área principal abaixo.',
    orientation: 'portrait', aspectRatio: '9:16',
    zones: Object.freeze([
      { id: 'top-left', label: 'Superior esquerda', x: 0, y: 0, width: 33.333, height: 25 },
      { id: 'top-center', label: 'Superior central', x: 33.333, y: 0, width: 33.334, height: 25 },
      { id: 'top-right', label: 'Superior direita', x: 66.667, y: 0, width: 33.333, height: 25 },
      { id: 'main', label: 'Área principal', x: 0, y: 25, width: 100, height: 75 }
    ])
  }),
  'portrait-main-two': Object.freeze({
    key: 'portrait-main-two', label: 'Principal + duas áreas inferiores',
    description: 'Área principal acima de duas áreas lado a lado.',
    orientation: 'portrait', aspectRatio: '9:16',
    zones: Object.freeze([
      { id: 'main', label: 'Área principal', x: 0, y: 0, width: 100, height: 65 },
      { id: 'bottom-left', label: 'Inferior esquerda', x: 0, y: 65, width: 50, height: 35 },
      { id: 'bottom-right', label: 'Inferior direita', x: 50, y: 65, width: 50, height: 35 }
    ])
  }),
  'portrait-header-footer': Object.freeze({
    key: 'portrait-header-footer', label: 'Cabeçalho + principal + rodapé vertical',
    description: 'Cabeçalho, mídia principal e rodapé em tela vertical.',
    orientation: 'portrait', aspectRatio: '9:16',
    zones: Object.freeze([
      { id: 'header', label: 'Cabeçalho', x: 0, y: 0, width: 100, height: 15 },
      { id: 'main', label: 'Área principal', x: 0, y: 15, width: 100, height: 70 },
      { id: 'footer', label: 'Rodapé', x: 0, y: 85, width: 100, height: 15 }
    ])
  }),
  fullscreen: Object.freeze({
    key: 'fullscreen',
    label: 'Tela inteira',
    description: 'Uma região ocupa toda a tela.',
    zones: Object.freeze([{ id: 'main', label: 'Tela inteira', x: 0, y: 0, width: 100, height: 100 }])
  }),
  footer: Object.freeze({
    key: 'footer',
    label: 'Tela principal + rodapé',
    description: 'Área principal com uma faixa inferior.',
    zones: Object.freeze([
      { id: 'main', label: 'Tela principal', x: 0, y: 0, width: 100, height: 82 },
      { id: 'footer', label: 'Rodapé', x: 0, y: 82, width: 100, height: 18 }
    ])
  }),
  split: Object.freeze({
    key: 'split',
    label: 'Duas áreas lado a lado',
    description: 'Duas regiões verticais com a mesma largura.',
    zones: Object.freeze([
      { id: 'main', label: 'Área esquerda', x: 0, y: 0, width: 50, height: 100 },
      { id: 'secondary', label: 'Área direita', x: 50, y: 0, width: 50, height: 100 }
    ])
  }),
  'split-footer': Object.freeze({
    key: 'split-footer',
    label: 'Duas áreas + rodapé',
    description: 'Duas regiões principais e uma faixa inferior compartilhada.',
    zones: Object.freeze([
      { id: 'main', label: 'Área esquerda', x: 0, y: 0, width: 50, height: 82 },
      { id: 'secondary', label: 'Área direita', x: 50, y: 0, width: 50, height: 82 },
      { id: 'footer', label: 'Rodapé', x: 0, y: 82, width: 100, height: 18 }
    ])
  }),
  'main-side-footer': Object.freeze({
    key: 'main-side-footer',
    label: 'Principal + lateral + rodapé',
    description: 'Área principal ampla, faixa lateral independente e rodapé em toda a tela.',
    zones: Object.freeze([
      { id: 'main', label: 'Área principal', x: 0, y: 0, width: 68, height: 84 },
      { id: 'sidebar', label: 'Área lateral', x: 68, y: 0, width: 32, height: 84 },
      { id: 'footer', label: 'Rodapé', x: 0, y: 84, width: 100, height: 16 }
    ])
  }),
  'side-left-main-footer': Object.freeze({
    key: 'side-left-main-footer',
    label: 'Lateral vertical + principal + rodapé',
    description: 'Coluna vertical à esquerda em altura total, mídia horizontal à direita e rodapé rico abaixo.',
    zones: Object.freeze([
      { id: 'sidebar', label: 'Área vertical esquerda', x: 0, y: 0, width: 32, height: 100 },
      { id: 'main', label: 'Área principal horizontal', x: 32, y: 0, width: 68, height: 68 },
      { id: 'footer', label: 'Rodapé', x: 32, y: 68, width: 68, height: 32 }
    ])
  }),
  'header-main-footer': Object.freeze({
    key: 'header-main-footer',
    label: 'Cabeçalho + principal + rodapé',
    description: 'Faixa superior e rodapé com uma grande área principal no centro.',
    zones: Object.freeze([
      { id: 'header', label: 'Cabeçalho', x: 0, y: 0, width: 100, height: 12 },
      { id: 'main', label: 'Área principal', x: 0, y: 12, width: 100, height: 74 },
      { id: 'footer', label: 'Rodapé', x: 0, y: 86, width: 100, height: 14 }
    ])
  }),
  'sidebar-main': Object.freeze({
    key: 'sidebar-main',
    label: 'Lateral + principal',
    description: 'Faixa estreita para informações e área principal ampliada.',
    zones: Object.freeze([
      { id: 'sidebar', label: 'Área lateral', x: 0, y: 0, width: 24, height: 100 },
      { id: 'main', label: 'Área principal', x: 24, y: 0, width: 76, height: 100 }
    ])
  }),
  'vertical-split': Object.freeze({
    key: 'vertical-split',
    label: 'Duas áreas empilhadas',
    description: 'Duas regiões horizontais, uma acima da outra.',
    zones: Object.freeze([
      { id: 'main', label: 'Área superior', x: 0, y: 0, width: 100, height: 50 },
      { id: 'secondary', label: 'Área inferior', x: 0, y: 50, width: 100, height: 50 }
    ])
  }),
  'portrait-footer': Object.freeze({
    key: 'portrait-footer',
    label: 'Tela vertical + rodapé',
    description: 'Tela em formato retrato 9:16, com área principal e faixa inferior.',
    orientation: 'portrait',
    aspectRatio: '9:16',
    zones: Object.freeze([
      { id: 'main', label: 'Área principal', x: 0, y: 0, width: 100, height: 78 },
      { id: 'footer', label: 'Rodapé', x: 0, y: 78, width: 100, height: 22 }
    ])
  }),
  'grid-2x2': Object.freeze({
    key: 'grid-2x2',
    label: 'Grade 2 × 2',
    description: 'Quatro áreas iguais para conteúdos simultâneos.',
    zones: Object.freeze([
      { id: 'top-left', label: 'Superior esquerda', x: 0, y: 0, width: 50, height: 50 },
      { id: 'top-right', label: 'Superior direita', x: 50, y: 0, width: 50, height: 50 },
      { id: 'bottom-left', label: 'Inferior esquerda', x: 0, y: 50, width: 50, height: 50 },
      { id: 'bottom-right', label: 'Inferior direita', x: 50, y: 50, width: 50, height: 50 }
    ])
  }),
  'columns-3': Object.freeze({
    key: 'columns-3',
    label: 'Três colunas',
    description: 'Três regiões verticais com a mesma largura.',
    zones: Object.freeze([
      { id: 'left', label: 'Coluna esquerda', x: 0, y: 0, width: 33.333, height: 100 },
      { id: 'center', label: 'Coluna central', x: 33.333, y: 0, width: 33.334, height: 100 },
      { id: 'right', label: 'Coluna direita', x: 66.667, y: 0, width: 33.333, height: 100 }
    ])
  }),
  'grid-3x2': Object.freeze({
    key: 'grid-3x2',
    label: 'Grade 3 × 2',
    description: 'Seis áreas iguais organizadas em duas linhas.',
    zones: Object.freeze([
      { id: 'top-left', label: 'Superior esquerda', x: 0, y: 0, width: 33.333, height: 50 },
      { id: 'top-center', label: 'Superior central', x: 33.333, y: 0, width: 33.334, height: 50 },
      { id: 'top-right', label: 'Superior direita', x: 66.667, y: 0, width: 33.333, height: 50 },
      { id: 'bottom-left', label: 'Inferior esquerda', x: 0, y: 50, width: 33.333, height: 50 },
      { id: 'bottom-center', label: 'Inferior central', x: 33.333, y: 50, width: 33.334, height: 50 },
      { id: 'bottom-right', label: 'Inferior direita', x: 66.667, y: 50, width: 33.333, height: 50 }
    ])
  })
});

function frameLayout(key) {
  return FRAME_LAYOUTS[String(key || '').trim()] || null;
}

const FRAME_FOOTER_WIDGETS = new Set(['logo', 'clock', 'weather', 'quotes', 'qrcode', 'ticker']);
const FRAME_FOOTER_TEMPLATES = new Set(['broadcast-bar', 'brand-clock', 'weather-clock', 'market-ticker', 'company-info', 'notice-bar', 'ticker-bar', 'cards-bar', 'qr-promo-bar', 'modular', 'canvas', 'custom']);
const FRAME_FOOTER_LAYOUT_STYLES = new Set(['classic', 'split-banner', 'ticker-bar', 'cards-bar', 'qr-promo-bar', 'modular', 'canvas']);
const FRAME_FOOTER_LOGO_SHAPES = new Set(['none', 'diagonal', 'pill']);
const FRAME_FOOTER_ALIGNMENTS = new Set(['left', 'center', 'right']);
const FRAME_FOOTER_BLOCK_TYPES = new Set(['clock', 'date', 'weather', 'quotes', 'logo', 'text', 'ticker', 'qrcode']);
const FRAME_FOOTER_BLOCK_SHAPES = new Set(['flat', 'rounded', 'diagonal-left', 'diagonal-both', 'pill']);
const FRAME_FOOTER_CANVAS_TYPES = new Set(['shape', 'text', 'ticker', 'clock', 'date', 'weather', 'quotes', 'qrcode', 'logo']);
const FRAME_FOOTER_CANVAS_SHAPES = new Set(['rect', 'diagonal-left', 'diagonal-both', 'rising-wedge', 'pill']);
const FRAME_CURRENCY_PAIRS = new Set(['USD/BRL', 'EUR/BRL', 'GBP/BRL']);

function safeFooterUrl(candidate) {
  const raw = String(candidate || '').trim().slice(0, 500);
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch (_) {
    return '';
  }
}

function normalizedFooterBlocks(rawBlocks, colorFn) {
  if (!Array.isArray(rawBlocks)) return [];
  const out = [];
  for (const raw of rawBlocks.slice(0, 12)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const type = String(raw.type || '').trim().toLowerCase();
    if (!FRAME_FOOTER_BLOCK_TYPES.has(type)) continue;
    const row = String(raw.row || 'bottom').trim().toLowerCase() === 'top' ? 'top' : 'bottom';
    const w = Number(raw.widthPercent);
    const widthPercent = Number.isFinite(w) && w >= 8 && w <= 100 ? Number(w.toFixed(1)) : null;
    const shape = FRAME_FOOTER_BLOCK_SHAPES.has(String(raw.shape || '').trim().toLowerCase()) ? String(raw.shape).trim().toLowerCase() : 'flat';
    const align = FRAME_FOOTER_ALIGNMENTS.has(String(raw.align || '').trim().toLowerCase()) ? String(raw.align).trim().toLowerCase() : (type === 'text' || type === 'ticker' ? 'left' : 'center');
    const text = String(raw.text || '').replace(/\s+/g, ' ').trim().slice(0, 280);
    const qrUrl = type === 'qrcode' ? safeFooterUrl(raw.qrUrl) : '';
    out.push({
      id: String(raw.id || `block-${out.length + 1}`).trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40) || `block-${out.length + 1}`,
      type,
      row,
      ...(widthPercent !== null ? { widthPercent } : {}),
      backgroundColor: colorFn(raw.backgroundColor, null),
      textColor: colorFn(raw.textColor, null),
      accentColor: colorFn(raw.accentColor, null),
      shape,
      align,
      ...(text ? { text } : {}),
      ...(qrUrl ? { qrUrl } : {})
    });
  }
  return out;
}

function normalizedZones(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 12) return null;
  const ids = new Set();
  const zones = [];
  for (const [index, raw] of value.entries()) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const id = String(raw.id || `region-${index + 1}`).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 32);
    const label = String(raw.label || `Região ${index + 1}`).trim().slice(0, 60);
    const x = Number(raw.x), y = Number(raw.y), width = Number(raw.width), height = Number(raw.height);
    if (!id || ids.has(id) || !label || ![x, y, width, height].every(Number.isFinite)) return null;
    if (x < 0 || y < 0 || width < 4 || height < 4 || x + width > 100.001 || y + height > 100.001) return null;
    ids.add(id);
    zones.push({ id, label, x: Number(x.toFixed(3)), y: Number(y.toFixed(3)), width: Number(width.toFixed(3)), height: Number(height.toFixed(3)) });
  }
  return zones;
}

// Tamanhos que o painel oferece para os textos e a logo do rodapé (1 = normal).
const FOOTER_SCALES = [0.85, 1, 1.15, 1.3];
const footerScale = (value) => (FOOTER_SCALES.includes(Number(value)) ? Number(value) : 1);

function normalizedCanvasLayers(rawLayers, colorFn) {
  if (!Array.isArray(rawLayers)) return [];
  const out = [];
  for (const raw of rawLayers.slice(0, 24)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const type = String(raw.type || '').trim().toLowerCase();
    if (!FRAME_FOOTER_CANVAS_TYPES.has(type)) continue;
    const num = (v, min, max, fallback) => {
      const n = Number(v);
      return Number.isFinite(n) ? Number(Math.min(max, Math.max(min, n)).toFixed(2)) : fallback;
    };
    const x = num(raw.x, -10, 98, 0);
    const y = num(raw.y, -10, 98, 0);
    const width = num(raw.width, 4, 110, 25);
    const height = num(raw.height, 6, 110, 40);
    const zIndex = Math.round(num(raw.zIndex, 0, 100, out.length + 1));
    const rotation = num(raw.rotation, -180, 180, 0);
    const opacity = num(raw.opacity, 0.05, 1, 1);
    const borderRadius = Math.round(num(raw.borderRadius, 0, 200, 0));
    const fontSize = num(raw.fontSize, 0.4, 3, 1);
    const fontWeight = String(raw.fontWeight || '').toLowerCase() === 'normal' ? 'normal' : 'bold';
    const clipShape = FRAME_FOOTER_CANVAS_SHAPES.has(String(raw.clipShape || '').trim().toLowerCase()) ? String(raw.clipShape).trim().toLowerCase() : 'rect';
    const align = FRAME_FOOTER_ALIGNMENTS.has(String(raw.align || '').trim().toLowerCase()) ? String(raw.align).trim().toLowerCase() : (type === 'text' || type === 'ticker' ? 'left' : 'center');
    const text = String(raw.text || '').replace(/\s+/g, ' ').trim().slice(0, 280);
    const qrUrl = type === 'qrcode' ? safeFooterUrl(raw.qrUrl) : '';
    out.push({
      id: String(raw.id || `layer-${out.length + 1}`).trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40) || `layer-${out.length + 1}`,
      type,
      x,
      y,
      width,
      height,
      zIndex,
      rotation,
      opacity,
      borderRadius,
      clipShape,
      backgroundColor: colorFn(raw.backgroundColor, type === 'shape' ? '#12395B' : null),
      textColor: colorFn(raw.textColor, '#FFFFFF'),
      fontSize,
      fontWeight,
      align,
      ...(text ? { text } : {}),
      ...(qrUrl ? { qrUrl } : {})
    });
  }
  return out;
}

function normalizedFooter(value, zones) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const enabled = value.enabled === true || value.enabled === 1 || value.enabled === 'true';
  if (enabled && !zones.some((zone) => zone.id === 'footer')) return null;
  const color = (candidate, fallback) => /^#[0-9a-f]{6}$/i.test(String(candidate || '')) ? String(candidate).toUpperCase() : fallback;
  const widgets = [...new Set((Array.isArray(value.widgets) ? value.widgets : []).map((item) => String(item).trim().toLowerCase()).filter((item) => FRAME_FOOTER_WIDGETS.has(item)))];
  const rawMessages = Array.isArray(value.bannerMessages)
    ? value.bannerMessages
    : typeof value.bannerText === 'string' && value.bannerText.trim()
      ? value.bannerText.split(/\r?\n/)
      : [];
  const bannerMessages = rawMessages
    .map((line) => String(line || '').replace(/\s+/g, ' ').trim().slice(0, 280))
    .filter(Boolean)
    .slice(0, 10);
  const bannerText = bannerMessages[0] || '';
  const blocks = normalizedFooterBlocks(value.blocks, color);
  const canvasLayers = normalizedCanvasLayers(value.canvasLayers, color);
  const qrUrl = safeFooterUrl(value.qrUrl);
  const qrLabel = String(value.qrLabel || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (enabled && widgets.length === 0 && bannerMessages.length === 0 && blocks.length === 0 && canvasLayers.length === 0 && !qrUrl) return null;
  const currencyPairs = [...new Set((Array.isArray(value.currencyPairs) ? value.currencyPairs : ['USD/BRL', 'EUR/BRL']).map((pair) => String(pair).trim().toUpperCase()).filter((pair) => FRAME_CURRENCY_PAIRS.has(pair)))].slice(0, 3);
  let timezone = String(value.timezone || 'America/Sao_Paulo').trim();
  try { new Intl.DateTimeFormat('pt-BR', { timeZone: timezone }).format(); } catch (_) { timezone = 'America/Sao_Paulo'; }
  const templateKey = FRAME_FOOTER_TEMPLATES.has(String(value.templateKey || '')) ? String(value.templateKey) : 'custom';
  const rawLayoutStyle = String(value.layoutStyle || '').trim();
  const layoutStyle = FRAME_FOOTER_LAYOUT_STYLES.has(rawLayoutStyle)
    ? rawLayoutStyle
    : (canvasLayers.length > 0 ? 'canvas'
      : blocks.length > 0 ? 'modular'
      : FRAME_FOOTER_LAYOUT_STYLES.has(templateKey) ? templateKey
      : (templateKey === 'notice-bar' || bannerMessages.length > 0 ? 'split-banner' : 'classic'));
  const bannerAlign = FRAME_FOOTER_ALIGNMENTS.has(String(value.bannerAlign || '').trim().toLowerCase()) ? String(value.bannerAlign).trim().toLowerCase() : 'left';
  const bannerMode = String(value.bannerMode || '').trim().toLowerCase() === 'ticker' || layoutStyle === 'ticker-bar' ? 'ticker' : 'static';
  const rawLogoShape = String(value.logoAccentShape || '').trim().toLowerCase();
  const logoAccentShape = FRAME_FOOTER_LOGO_SHAPES.has(rawLogoShape)
    ? rawLogoShape
    : (value.logoPill === true ? 'pill' : layoutStyle === 'split-banner' ? 'diagonal' : 'none');
  const rawRotation = Number(value.bannerRotationSeconds);
  const bannerRotationSeconds = Number.isFinite(rawRotation) ? Math.min(120, Math.max(4, Math.round(rawRotation))) : 12;
  return {
    enabled,
    templateKey,
    layoutStyle,
    backgroundColor: color(value.backgroundColor, '#102033'),
    textColor: color(value.textColor, '#FFFFFF'),
    accentColor: color(value.accentColor, '#26C281'),
    bannerText,
    bannerMessages,
    bannerAlign,
    bannerMode,
    bannerFont: ['system', 'sans', 'condensed', 'serif', 'mono', 'light', 'medium', 'rounded', 'handwritten', 'bold'].includes(value.bannerFont) ? value.bannerFont : 'system',
    bannerBackgroundColor: color(value.bannerBackgroundColor, '#12395B'),
    bannerTextColor: color(value.bannerTextColor, '#FFFFFF'),
    bannerRotationSeconds,
    qrUrl,
    qrLabel,
    blocks,
    canvasLayers,
    footerResourceId: String(value.footerResourceId || '').trim().slice(0, 100) || null,
    logoAssetId: String(value.logoAssetId || '').trim().slice(0, 100) || null,
    logoAccentShape,
    logoPill: logoAccentShape === 'pill',
    forecastDays: Math.max(1, Math.min(7, Math.round(Number(value.forecastDays) || 2))),
    weatherResourceId: String(value.weatherResourceId || '').trim().slice(0, 100) || null,
    timezone,
    widgets,
    currencyPairs,
    textScale: footerScale(value.textScale),
    logoScale: footerScale(value.logoScale),
    separatorStyle: ['chevron', 'slash'].includes(value.separatorStyle) ? value.separatorStyle : 'chevron',
    separatorColor: color(value.separatorColor, null),
    language: ['pt', 'en', 'es'].includes(value.language) ? value.language : 'pt'
  };
}

function normalizeFrameConfig(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const layoutKey = String(value.layoutKey || value.layout_key || value.frameLayout || '').trim();
  let base = null;
  let zones = null;
  if (layoutKey === 'custom') {
    zones = normalizedZones(value.zones);
    if (!zones) return null;
    const orientation = String(value.orientation || 'landscape').toLowerCase() === 'portrait' ? 'portrait' : 'landscape';
    base = { key: 'custom', label: String(value.layoutLabel || 'Diagramação personalizada').slice(0, 100), orientation, aspectRatio: orientation === 'portrait' ? '9:16' : '16:9' };
  } else {
    const layout = frameLayout(layoutKey);
    if (!layout) return null;
    base = { key: layout.key, label: layout.label, orientation: layout.orientation || 'landscape', aspectRatio: layout.aspectRatio || '16:9' };
    zones = layout.zones.map((zone) => ({ ...zone }));
  }
  const footer = normalizedFooter(value.footer, zones);
  if (value.footer && !footer) return null;
  const baseLayoutKey = frameLayout(value.baseLayoutKey)?.key || (layoutKey === 'custom' ? 'footer' : layoutKey);
  return {
    layoutKey: base.key,
    layoutLabel: base.label,
    orientation: base.orientation,
    aspectRatio: base.aspectRatio,
    ...(layoutKey === 'custom' ? { baseLayoutKey } : {}),
    zones,
    ...(value.sequenceMode === true ? { sequenceMode: true } : {}),
    ...(footer ? { footer } : {})
  };
}

// Distribui os blocos em linhas equilibradas, mantendo o rodapé reservado.
function gridFrameZones(playable, footer = null) {
  const count = playable.length;
  if (!count) return [];
  let area = { x: 0, y: 0, width: 100, height: 100 };
  if (footer) {
    const candidates = [
      { x: 0, y: 0, width: 100, height: footer.y },
      { x: 0, y: footer.y + footer.height, width: 100, height: 100 - footer.y - footer.height },
      { x: 0, y: 0, width: footer.x, height: 100 },
      { x: footer.x + footer.width, y: 0, width: 100 - footer.x - footer.width, height: 100 }
    ];
    area = candidates.sort((a, b) => b.width * b.height - a.width * a.height)[0];
  }
  const columns = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / columns);
  const round = (n) => Number(n.toFixed(3));
  return playable.map((zone, index) => {
    const row = Math.floor(index / columns), col = index % columns;
    const inRow = Math.min(columns, count - row * columns);
    const x = round(area.x + area.width * col / inRow);
    const y = round(area.y + area.height * row / rows);
    const right = round(area.x + area.width * (col + 1) / inRow);
    const bottom = round(area.y + area.height * (row + 1) / rows);
    return { ...zone, x, y, width: round(right - x), height: round(bottom - y) };
  });
}

module.exports = { FOOTER_SCALES, FRAME_LAYOUTS, frameLayout, normalizeFrameConfig, gridFrameZones };

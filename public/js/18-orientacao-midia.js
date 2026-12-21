// Proporção e orientação são apenas informações do editor. A reprodução permanece intacta.
function mediaDimensions(width, height) {
  const valid = value => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value)) && Number(value) > 0;
  return valid(width) && valid(height) ? { width:Number(width), height:Number(height) } : null;
}
function mediaAspectRatio(width, height) {
  const dimensions = mediaDimensions(width, height);
  if (!dimensions) return '';
  const { width:w, height:h } = dimensions;
  const common = [[16,9],[9,16],[4,3],[3,4],[1,1],[21,9],[16,10],[10,16]];
  const match = common.find(([a,b]) => Math.abs(w / h / (a / b) - 1) <= 0.005);
  if (match) return match.join(':');
  if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h)) {
    const ratio = w / h;
    return Number.isFinite(ratio) && ratio > 0 ? Number(ratio.toPrecision(4)) + ':1' : '';
  }
  let a=w, b=h;
  while (b) { const remainder=a%b; a=b; b=remainder; }
  return (w/a) + ':' + (h/a);
}
function clearMediaOrientation(width, height) {
  const dimensions = mediaDimensions(width, height);
  if (!dimensions) return null;
  const ratio = dimensions.width / dimensions.height;
  return ratio >= 1.2 ? 'landscape' : ratio <= 1 / 1.2 ? 'portrait' : null;
}
function playlistZoneOrientation(frame, zoneId) {
  const config = frame?.config;
  if (!config || !Array.isArray(config.zones)) return null;
  const zone = config.zones.find(item => item.id === zoneId);
  if (!zone) return null;
  const ratioMatch = typeof config.aspectRatio === 'string' && config.aspectRatio.match(/^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/);
  const aspect = ratioMatch && Number(ratioMatch[1]) > 0 && Number(ratioMatch[2]) > 0 ? Number(ratioMatch[1]) / Number(ratioMatch[2])
    : config.orientation === 'portrait' || config.layoutKey === 'portrait-footer' ? 9/16
    : config.orientation === 'landscape' ? 16/9 : null;
  const size = mediaDimensions(zone.width, zone.height);
  return aspect && size ? clearMediaOrientation(aspect * size.width, size.height) : null;
}
function mediaOrientationWarning({ width, height, type, name, frame, zoneId }) {
  if (!['IMAGE','VIDEO'].includes(String(type || '').toUpperCase())) return false;
  // Logos identificados pelo nome não são candidatos a este aviso.
  if (/(^|[\s_.-])(logo|logotipo|logomarca|brand)(?=[\s_.-]|$)/i.test(String(name || ''))) return false;
  const media = clearMediaOrientation(width, height), zone = playlistZoneOrientation(frame, zoneId);
  return Boolean(media && zone && media !== zone);
}

localizedText('Proporção','Aspect ratio','Relación de aspecto');
localizedText('Orientação diferente da tela','Orientation differs from the screen','Orientación diferente de la pantalla');
localizedText('O preenchimento pode cortar a mídia.','Filling the area may crop the media.','Al llenar el área se puede recortar la media.');
localizedText('Mostrar inteiro pode deixar barras.','Showing the entire media may leave bars.','Mostrar la media completa puede dejar barras.');
localizedText('Esticar pode distorcer a mídia.','Stretching may distort the media.','Estirar puede distorsionar la media.');
localizedText('Ajustar exibição','Adjust display','Ajustar visualización');
function mediaAspectMarkup(asset) {
  const ratio = mediaAspectRatio(asset.width, asset.height);
  return ratio ? '<small class="media-file-meta"><span class="media-meta-label">' + escapeHtml(translateText('Proporção')) + '</span> ' + escapeHtml(ratio) + '</small>' : '';
}

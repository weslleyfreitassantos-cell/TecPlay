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

function syncMediaOrientationWarnings() {
  const editor = document.querySelector('[data-playlist-editor]');
  if (!editor) return;
  editor.querySelectorAll('[data-playlist-item]:not([hidden])').forEach(row => {
    const main = row.querySelector('.playlist-item-main');
    if (!main) return;
    const zoneId = row.dataset.zoneId || row.closest('[data-playlist-region]')?.dataset.zoneId;
    const region = row.closest('[data-playlist-region]');
    const fit = region?.querySelector('[data-zone-fit]')?.value;
    const warning = mediaOrientationWarning({ width:row.dataset.mediaWidth, height:row.dataset.mediaHeight,
      type:row.dataset.mediaType, name:main.querySelector('strong')?.textContent, frame:currentPlaylistFrameResource, zoneId });
    let note = main.querySelector('[data-media-orientation-warning]');
    if (!warning) { note?.remove(); return; }
    const effect = fit === 'stretch' ? 'Esticar pode distorcer a mídia.' : fit === 'fill' ? 'O preenchimento pode cortar a mídia.' : 'Mostrar inteiro pode deixar barras.';
    const content = '<span aria-hidden="true">' + icon('info') + '</span><span><strong>' + escapeHtml(translateText('Orientação diferente da tela')) + '</strong><small>' + escapeHtml(translateText(effect)) + '</small>'
      + (region?.querySelector('[data-zone-fit]') ? '<button type="button" data-media-orientation-adjust>' + escapeHtml(translateText('Ajustar exibição')) + '</button>' : '') + '</span>';
    if (!note) { note=document.createElement('div'); note.className='media-orientation-warning'; note.dataset.mediaOrientationWarning=''; main.append(note); }
    if (note.dataset.warningContent !== content) { note.innerHTML=content; note.dataset.warningContent=content; }
  });
}
let mediaOrientationScheduled = false;
function scheduleMediaOrientationWarnings() {
  if (mediaOrientationScheduled) return;
  mediaOrientationScheduled=true;
  requestAnimationFrame(() => { mediaOrientationScheduled=false; syncMediaOrientationWarnings(); });
}
const mediaOrientationObserver = new MutationObserver(records => {
  if (records.some(record => record.type === 'attributes' || [...record.addedNodes].some(node => node.nodeType === 1 && !node.matches('[data-media-orientation-warning]') && !node.closest('[data-media-orientation-warning]')))) scheduleMediaOrientationWarnings();
});
mediaOrientationObserver.observe(document.getElementById('content'), { childList:true, subtree:true, attributes:true, attributeFilter:['data-zone-id'] });
new MutationObserver(scheduleMediaOrientationWarnings).observe(document.documentElement, { attributes:true, attributeFilter:['lang'] });
document.getElementById('content').addEventListener('change', event => {
  if (event.target instanceof Element && event.target.matches('[data-zone-fit]')) scheduleMediaOrientationWarnings();
});
document.getElementById('content').addEventListener('click', event => {
  if (!(event.target instanceof Element)) return;
  const button=event.target.closest('[data-media-orientation-adjust]');
  if (!button) return;
  event.stopPropagation();
  const select=button.closest('[data-playlist-region]')?.querySelector('[data-zone-fit]');
  select?.focus(); select?.scrollIntoView({ block:'nearest' });
});

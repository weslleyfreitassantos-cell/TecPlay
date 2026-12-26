document.getElementById('content').addEventListener('dragend', (event) => event.target.closest?.('[data-playlist-grouping-card]')?.classList.remove('is-dragging'), true);

// Pastas são entradas da playlist, não arquivos ocultos. Este listener captura
// o movimento antes do handler legado de arquivos para preservar a pasta inteira.
const playlistVisibleEntrySelector = playlistFolderEntrySelector();
document.getElementById('content').addEventListener('dragstart', (event) => {
  const folder = event.target.closest?.('[data-playlist-folder-item]');
  if (!folder) return;
  folder.classList.add('is-dragging');
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('application/x-tecplay-playlist-folder', folder.dataset.sourceId || '');
}, true);
document.getElementById('content').addEventListener('dragover', (event) => {
  const draggedFolder = document.querySelector('[data-playlist-folder-item].is-dragging');
  const draggedItem = document.querySelector('[data-playlist-item].is-dragging');
  if (!draggedFolder && !draggedItem) return;
  const zone = event.target.closest?.('[data-playlist-items]') || event.target.closest?.('[data-playlist-dropzone]');
  if (!zone) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  const list = zone.matches('[data-playlist-items]') ? zone : zone.querySelector('[data-playlist-items]') || zone;
  const draggedBlock = draggedFolder ? playlistFolderBlockNodes(draggedFolder) : [draggedItem];
  const target = playlistDropTargetForEvent(event, list, draggedBlock);
  if (draggedBlock.includes(target)) {
    clearPlaylistDropIndicator();
    return;
  }
  const before = target && event.clientY < target.getBoundingClientRect().top + target.offsetHeight / 2;
  positionPlaylistDropIndicator(list, target?.parentElement === list ? target : null, before);
}, true);
document.getElementById('content').addEventListener('drop', async (event) => {
  const draggedFolder = document.querySelector('[data-playlist-folder-item].is-dragging');
  if (!draggedFolder) return;
  const zone = event.target.closest?.('[data-playlist-items]') || event.target.closest?.('[data-playlist-dropzone]');
  if (!zone) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const list = zone.matches('[data-playlist-items]') ? zone : zone.querySelector('[data-playlist-items]') || zone;
  const draggedBlock = playlistFolderBlockNodes(draggedFolder);
  const target = playlistDropTargetForEvent(event, list, draggedBlock);
  const dropTarget = target?.parentElement === list ? target : null;
  const before = Boolean(dropTarget && event.clientY < dropTarget.getBoundingClientRect().top + dropTarget.offsetHeight / 2);
  if (!draggedBlock.includes(dropTarget)) {
    movePlaylistFolderBlock(draggedFolder, dropTarget, before, list);
  }
  const assignedZoneId = list.dataset.zoneId || list.closest('[data-playlist-region]')?.dataset.zoneId || 'main';
  playlistFolderBlockNodes(draggedFolder).forEach((node) => { node.dataset.zoneId = assignedZoneId; });
  draggedFolder.classList.remove('is-dragging');
  clearPlaylistDropIndicator();
  renumberPlaylistItems();
  markPlaylistDraftChanged();
}, true);

// O handler genérico de arquivos roda depois do listener das pastas e pode
// trocar o dropEffect para "copy". Para uma pasta, o navegador precisa manter
// "move" até o drop, senão o alvo azul aparece mas o soltamento é recusado.
document.getElementById('content').addEventListener('dragover', (event) => {
  const draggedFolder = document.querySelector('[data-playlist-folder-item].is-dragging');
  const zone = event.target.closest?.('[data-playlist-dropzone]');
  if (!draggedFolder || !zone) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
}, false);
document.getElementById('content').addEventListener('dragend', (event) => {
  event.target.closest?.('[data-playlist-folder-item]')?.classList.remove('is-dragging');
  clearPlaylistDropIndicator();
}, true);

// Itens comuns recalculam o destino pelo ponto exato do soltamento. Este
// listener em captura também permite soltar no espaço vazio após o último item.
document.getElementById('content').addEventListener('drop', async (event) => {
  const draggedItem = document.querySelector('[data-playlist-item].is-dragging');
  const zone = event.target.closest?.('[data-playlist-dropzone]');
  if (!draggedItem || !zone) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const list = zone.matches('[data-playlist-items]') ? zone : zone.querySelector('[data-playlist-items]') || zone;
  const target = playlistDropTargetForEvent(event, list, [draggedItem]);
  const before = Boolean(target && event.clientY < target.getBoundingClientRect().top + target.offsetHeight / 2);
  if (target && target !== draggedItem) {
    const targetBlock = playlistEntryBlockNodes(target);
    const reference = targetBlock.length ? (before ? targetBlock[0] : targetBlock[targetBlock.length - 1].nextSibling) : null;
    list.insertBefore(draggedItem, reference || null);
  } else if (!target) {
    list.appendChild(draggedItem);
  }
  draggedItem.dataset.zoneId = list.dataset.zoneId || list.closest('[data-playlist-region]')?.dataset.zoneId || 'main';
  draggedItem.classList.remove('is-dragging');
  zone.classList.remove('is-dragging');
  clearPlaylistDropIndicator();
  renumberPlaylistItems();
  markPlaylistDraftChanged();
}, true);

// Recursos de módulo (por exemplo, campeonatos) também são itens ordenáveis.
document.getElementById('content').addEventListener('dragstart', (event) => {
  const row = event.target.closest?.('[data-playlist-module-resource][draggable="true"]');
  if (!row) return;
  row.classList.add('is-dragging');
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('application/x-tecplay-playlist-module-item', row.dataset.playlistModuleItemId || '');
}, true);
document.getElementById('content').addEventListener('dragover', (event) => {
  const dragged = document.querySelector('[data-playlist-module-resource].is-dragging');
  const zone = event.target.closest?.('[data-playlist-items]') || event.target.closest?.('[data-playlist-dropzone]');
  if (!dragged || !zone) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  const list = zone.matches('[data-playlist-items]') ? zone : zone.querySelector('[data-playlist-items]') || zone;
  const target = playlistDropTargetForEvent(event, list, [dragged]);
  if (target === dragged) { clearPlaylistDropIndicator(); return; }
  const before = Boolean(target && event.clientY < target.getBoundingClientRect().top + target.offsetHeight / 2);
  positionPlaylistDropIndicator(list, target?.parentElement === list ? target : null, before);
}, true);
document.getElementById('content').addEventListener('drop', async (event) => {
  const dragged = document.querySelector('[data-playlist-module-resource].is-dragging');
  const zone = event.target.closest?.('[data-playlist-items]') || event.target.closest?.('[data-playlist-dropzone]');
  if (!dragged || !zone) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const list = zone.matches('[data-playlist-items]') ? zone : zone.querySelector('[data-playlist-items]') || zone;
  const target = playlistDropTargetForEvent(event, list, [dragged]);
  const before = Boolean(target && event.clientY < target.getBoundingClientRect().top + target.offsetHeight / 2);
  if (target && target !== dragged) {
    const targetBlock = playlistEntryBlockNodes(target);
    const reference = targetBlock.length ? (before ? targetBlock[0] : targetBlock[targetBlock.length - 1].nextSibling) : null;
    list.insertBefore(dragged, reference || null);
  } else if (!target) list.appendChild(dragged);
  dragged.dataset.zoneId = list.dataset.zoneId || list.closest('[data-playlist-region]')?.dataset.zoneId || 'main';
  dragged.classList.remove('is-dragging');
  clearPlaylistDropIndicator();
  renumberPlaylistItems();
  markPlaylistDraftChanged();
}, true);
document.getElementById('content').addEventListener('dragend', (event) => {
  event.target.closest?.('[data-playlist-module-resource]')?.classList.remove('is-dragging');
  clearPlaylistDropIndicator();
}, true);

// O listener genérico pode marcar o soltamento como cópia. Reafirma o modo
// mover depois dos demais handlers para permitir reordenar campeonatos e módulos.
document.getElementById('content').addEventListener('dragover', (event) => {
  const draggedModule = document.querySelector('[data-playlist-module-resource].is-dragging');
  const zone = event.target.closest?.('[data-playlist-dropzone]');
  if (!draggedModule || !zone) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
}, false);

// Permite arrastar qualquer campanha, mídia, pasta, agrupamento ou item já existente
// diretamente sobre os botões de bloco (Bloco 1, Bloco 2, Bloco 3, Bloco 4...).
function clearPlaylistBlockDropTargets() {
  document.querySelectorAll('.playlist-sequence-entry.is-drop-target').forEach((node) => node.classList.remove('is-drop-target'));
}
function playlistBlockEntryFromEvent(event) {
  return event.target?.closest?.('.playlist-sequence-entry') || event.target?.closest?.('[data-action="playlist-region-select"]')?.closest?.('.playlist-sequence-entry') || null;
}
document.getElementById('content').addEventListener('dragover', (event) => {
  const entry = playlistBlockEntryFromEvent(event);
  if (!entry) {
    clearPlaylistBlockDropTargets();
    return;
  }
  const editor = entry.closest('[data-playlist-editor]');
  if (!editor) return;
  const isInternalMove = Boolean(document.querySelector('[data-playlist-item].is-dragging, [data-playlist-folder-item].is-dragging, [data-playlist-module-resource].is-dragging'));
  const types = [...(event.dataTransfer?.types || [])];
  const isKnownDrag = isInternalMove
    || Boolean(document.querySelector('[data-playlist-library-asset].is-dragging, [data-media-library-asset].is-dragging, [data-techplay-module-resource].is-dragging, [data-playlist-grouping-card].is-dragging, [data-google-drive-source].is-dragging'))
    || types.includes('Files')
    || types.some((t) => t.startsWith('application/x-tecplay-') || t.startsWith('application/x-techplay-'));
  if (!isKnownDrag) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  event.dataTransfer.dropEffect = isInternalMove ? 'move' : 'copy';
  clearPlaylistDropIndicator();
  clearPlaylistBlockDropTargets();
  entry.classList.add('is-drop-target');
}, true);
document.getElementById('content').addEventListener('dragleave', (event) => {
  const entry = playlistBlockEntryFromEvent(event);
  if (entry && (!event.relatedTarget || !entry.contains(event.relatedTarget))) {
    entry.classList.remove('is-drop-target');
  }
}, true);
document.getElementById('content').addEventListener('dragend', () => {
  clearPlaylistBlockDropTargets();
}, true);
document.getElementById('content').addEventListener('drop', async (event) => {
  const entry = playlistBlockEntryFromEvent(event);
  if (!entry) return;
  const editor = entry.closest('[data-playlist-editor]');
  const selectBtn = entry.querySelector('[data-action="playlist-region-select"]');
  const zoneId = selectBtn?.dataset.zoneId || '';
  if (!editor || !zoneId) return;
  const zoneList = editor.querySelector(`[data-playlist-region][data-zone-id="${CSS.escape(zoneId)}"] [data-playlist-items]`);
  if (!zoneList) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  clearPlaylistBlockDropTargets();
  clearMediaDropIndicators();
  const activateBlock = () => {
    currentPlaylistSequenceSelection = { playlistId: editor.dataset.playlistId, zoneId };
    if (selectBtn && selectBtn.getAttribute('aria-pressed') !== 'true') selectBtn.click();
  };
  const draggedItem = document.querySelector('[data-playlist-item].is-dragging');
  if (draggedItem) {
    zoneList.querySelector('.playlist-region-empty')?.remove();
    zoneList.querySelector('.playlist-items-empty')?.remove();
    zoneList.appendChild(draggedItem);
    draggedItem.dataset.zoneId = zoneId;
    draggedItem.classList.remove('is-dragging');
    activateBlock();
    renumberPlaylistItems();
    markPlaylistDraftChanged();
    return;
  }
  const draggedFolder = document.querySelector('[data-playlist-folder-item].is-dragging');
  if (draggedFolder) {
    zoneList.querySelector('.playlist-region-empty')?.remove();
    zoneList.querySelector('.playlist-items-empty')?.remove();
    movePlaylistFolderBlock(draggedFolder, null, false, zoneList);
    playlistFolderBlockNodes(draggedFolder).forEach((node) => { node.dataset.zoneId = zoneId; });
    draggedFolder.classList.remove('is-dragging');
    activateBlock();
    renumberPlaylistItems();
    markPlaylistDraftChanged();
    return;
  }
  const draggedModuleRow = document.querySelector('[data-playlist-module-resource].is-dragging');
  if (draggedModuleRow) {
    zoneList.querySelector('.playlist-region-empty')?.remove();
    zoneList.querySelector('.playlist-items-empty')?.remove();
    zoneList.appendChild(draggedModuleRow);
    draggedModuleRow.dataset.zoneId = zoneId;
    draggedModuleRow.classList.remove('is-dragging');
    activateBlock();
    renumberPlaylistItems();
    markPlaylistDraftChanged();
    return;
  }
  try {
    const dt = event.dataTransfer;
    const modulePayload = readDataTransferJson(dt, ['application/x-techplay-module-resource']);
    if (modulePayload?.moduleKey && modulePayload?.resourceId) {
      currentPlaylistSequenceSelection = { playlistId: editor.dataset.playlistId, zoneId };
      await request(techPlayModulePath(modulePayload.moduleKey, `/resources/${encodeURIComponent(modulePayload.resourceId)}/attach-to-playlist`), { method: 'POST', body: JSON.stringify({ playlistId: editor.dataset.playlistId, zoneId }) });
      toast(`${modulePayload.resourceName || 'Conteúdo'} adicionado ao ${selectBtn?.querySelector('.playlist-sequence-label')?.textContent || 'bloco'}.`);
      await refreshPlaylistEditor();
      return;
    }
    const groupingPayload = readDataTransferJson(dt, ['application/x-tecplay-playlist-grouping']);
    if (groupingPayload?.groupingId) {
      currentPlaylistSequenceSelection = { playlistId: editor.dataset.playlistId, zoneId };
      await addPlaylistGroupingToPlaylist(groupingPayload.groupingId, editor, null, false);
      return;
    }
    const driveFolderPayload = readDataTransferJson(dt, ['application/x-tecplay-google-drive-folder']) || (typeof activeGoogleDriveDragPayload !== 'undefined' ? activeGoogleDriveDragPayload : null);
    if (driveFolderPayload?.sourceId) {
      if (typeof activeGoogleDriveDragPayload !== 'undefined') activeGoogleDriveDragPayload = null;
      currentPlaylistSequenceSelection = { playlistId: editor.dataset.playlistId, zoneId };
      const result = await request(`/api/org/google-drive/public-sources/${encodeURIComponent(driveFolderPayload.sourceId)}/attach-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: editor.dataset.playlistId, playbackMode: driveFolderPayload.playbackMode || 'ALL', zoneId }) });
      await refreshPlaylistEditor();
      const folderName = driveFolderPayload.sourceName || 'Pasta do Google Drive';
      toast(result.added ? `${folderName} adicionada ao ${selectBtn?.querySelector('.playlist-sequence-label')?.textContent || 'bloco'}.` : `${folderName} já estava associada à playlist.`);
      return;
    }
    const libraryPayload = readDataTransferJson(dt, ['application/x-tecplay-library-asset']) || readDataTransferJson(dt, ['application/x-tecplay-media']);
    const files = libraryPayload ? [] : [...(dt?.files || [])].filter((file) => file?.name);
    let assets = [];
    if (files.length) {
      assets = await uploadPlaylistFiles(files, editor.dataset.orgId, '', { refresh: false });
    } else if (libraryPayload?.media_asset_id) {
      assets = [libraryPayload];
    }
    if (assets.length) {
      const normalizedAssets = assets.map((asset) => ({ ...asset, media_asset_id: asset.media_asset_id || asset.id, url: asset.url || `${playlistBase(editor.dataset.orgId)}/media/${encodeURIComponent(asset.media_asset_id || asset.id)}/file` }));
      activateBlock();
      if (insertPlaylistAssetsAt(normalizedAssets, null, false, zoneList)) markPlaylistDraftChanged();
    }
  } catch (error) {
    toast(error.message, true);
  }
}, true);







// Previsão do tempo: experiência dedicada, mantendo o vínculo dos módulos
// nativos com playlists e empresas já existente no TecPlay.
function weatherConfig(resource) { return resource?.config && typeof resource.config === 'object' ? resource.config : {}; }
function weatherDayName(value) { try { return new Intl.DateTimeFormat('pt-BR', { weekday: 'long' }).format(new Date(`${value}T12:00:00`)).replace(/^./, (letter) => letter.toUpperCase()); } catch (_) { return value || 'Dia'; } }
function weatherIcon(code, style = 'symbols') { const value = Number(code); if (style === 'minimal') return value <= 3 ? '☀' : value >= 80 ? '☂' : '☁'; if (value === 0) return '☀'; if (value <= 3) return '⛅'; if (value <= 48) return '☁'; if (value <= 67) return '☂'; if (value <= 77) return '❄'; if (value <= 82) return '🌧'; return '⚡'; }
function weatherTemperature(value, unit) { return `${Math.round(Number(value || 0))}°${String(unit || 'CELSIUS').toUpperCase() === 'FAHRENHEIT' ? 'F' : 'C'}`; }
function weatherLayout(config = {}) { const layout = config.layout && typeof config.layout === 'object' ? config.layout : {}; return { heading: { x: Number(layout.heading?.x ?? 4), y: Number(layout.heading?.y ?? 5), w: Number(layout.heading?.w ?? 92) }, forecast: { x: Number(layout.forecast?.x ?? 4), y: Number(layout.forecast?.y ?? 30), w: Number(layout.forecast?.w ?? 92) } }; }
function weatherPositionStyle(position) { return `left:${Math.max(0, Math.min(90, Number(position.x || 0)))}%;top:${Math.max(0, Math.min(90, Number(position.y || 0)))}%;width:${Math.max(20, Math.min(98, Number(position.w || 90)))}%;`; }
const WEATHER_TEMPLATES = [
  { key: 'blue-horizontal', name: 'Azul céu · horizontal', description: 'Template horizontal · painel azul com cidade, temperatura atual e sete dias.' },
  { key: 'blue-vertical', name: 'Azul céu · vertical', description: 'Template vertical · painel azul com cidade, temperatura atual e sete dias.' },
  { key: 'glass-horizontal', name: 'Glass semanal · horizontal', description: 'Template horizontal · painel semanal translúcido com sete colunas.' },
  { key: 'glass-vertical', name: 'Glass semanal · vertical', description: 'Template vertical · painel semanal translúcido em lista compacta.' }
];
const WEATHER_CREATION_TEMPLATES = Object.freeze(WEATHER_TEMPLATES.filter((template) => ['blue-horizontal', 'blue-vertical'].includes(template.key)));
function weatherTemplateKey(resourceOrConfig) { const config = resourceOrConfig?.config ? weatherConfig(resourceOrConfig) : (resourceOrConfig || {}); const legacy = { classic: 'blue-horizontal', weekly: 'glass-horizontal', clima: 'glass-horizontal' }; return WEATHER_TEMPLATES.some((template) => template.key === config.templateKey) ? config.templateKey : (legacy[config.templateKey] || 'blue-horizontal'); }
function weatherSampleDays() { return Array.from({ length: 7 }, (_, index) => ({ date: new Date(Date.now() + index * 86400000).toISOString().slice(0, 10), code: [1, 61, 3, 80, 2, 65, 1][index], max: [28, 25, 26, 24, 27, 23, 29][index], min: [20, 18, 19, 17, 20, 18, 21][index] })); }
function weatherDays(config) { const days = Array.isArray(config.forecast?.days) ? config.forecast.days.slice(0, 7) : []; const sample = weatherSampleDays(); return days.length >= 7 ? days : [...days, ...sample.slice(days.length, 7)]; }
function weatherDayCardMarkup(day, config, unit) { return `<article class="weather-day-card"><div class="weather-day-name">${escapeHtml(weatherDayName(day.date))}</div><div class="weather-day-icon" aria-hidden="true">${weatherIcon(day.code, config.iconStyle)}</div><div class="weather-day-condition">${escapeHtml(weatherCondition(day.code))}</div><div class="weather-day-temperatures"><strong>↑ ${escapeHtml(weatherTemperature(day.max, unit))}</strong><span>↓ ${escapeHtml(weatherTemperature(day.min, unit))}</span></div></article>`; }
function weatherShortDayName(value) { return weatherDayName(value).slice(0, 3).toUpperCase(); }
function weatherDateLabel(value) { const parts = String(value || '').split('-'); return parts.length >= 3 ? `${parts[1]}/${parts[2]}` : ''; }
function weatherSignedTemperature(value, unit) { const temperature = weatherTemperature(value, unit); return temperature.startsWith('-') ? temperature : `+${temperature}`; }
function weatherSkyDayMarkup(day, config, unit) { return `<article class="weather-sky-day"><i aria-hidden="true">${weatherIcon(day.code, config.iconStyle)}</i><span>${escapeHtml(weatherShortDayName(day.date))}</span><b>${escapeHtml(weatherSignedTemperature(day.max, unit))}</b></article>`; }
function weatherGlassDayMarkup(day, config, unit) { return `<article class="weather-glass-day"><strong>${escapeHtml(weatherShortDayName(day.date))}</strong><small>${escapeHtml(weatherDateLabel(day.date))}</small><i aria-hidden="true">${weatherIcon(day.code, config.iconStyle)}</i><em>${escapeHtml(weatherCondition(day.code))}</em><b>${escapeHtml(weatherTemperature(day.max, unit))}</b><span>${escapeHtml(weatherTemperature(day.min, unit))}</span></article>`; }
function weatherPreviewMarkup(resource, options = {}) {
  const config = weatherConfig(resource); const layout = weatherLayout(config); const days = weatherDays(config); const unit = config.unit || 'CELSIUS'; const accent = escapeHtml(config.accentColor || '#70B300'); const text = escapeHtml(config.textColor || '#FFFFFF'); const image = config.backgroundUrl ? `background-image:linear-gradient(135deg, rgba(4,18,42,.45), rgba(4,12,25,.88)),url('${escapeHtml(config.backgroundUrl)}');` : ''; const title = config.geocodeLabel || [config.city, config.admin1, config.country].filter(Boolean).join(' · ') || resource?.name || 'Previsão do tempo';
  const interactive = options.interactive ? ' data-action="weather-preview"' : ''; const resourceId = resource?.id ? ` data-resource-id="${escapeHtml(resource.id)}"` : ''; const fontFamily = escapeHtml(config.fontFamily || 'Arial'); const fontSize = Math.max(14, Math.min(96, Number(config.fontSize || 34))); const templateKey = options.templateKey || weatherTemplateKey(config); const cards = days.map((day) => weatherDayCardMarkup(day, config, unit)).join(''); const skyDays = days.map((day) => weatherSkyDayMarkup(day, config, unit)).join(''); const glassDays = days.map((day) => weatherGlassDayMarkup(day, config, unit)).join(''); const current = days[0]; const currentTemperature = weatherSignedTemperature(current.max, unit); const currentMarkup = `<div class="weather-current-day"><small>${escapeHtml(weatherDayName(current.date))}</small><strong>${escapeHtml(weatherTemperature(current.max, unit))}</strong><span>${escapeHtml(weatherTemperature(current.min, unit))}</span><i aria-hidden="true">${weatherIcon(current.code, config.iconStyle)}</i></div>`; const compactDays = days.slice(1).map((day) => `<div class="weather-compact-day"><span>${escapeHtml(weatherDayName(day.date))}</span><b>${escapeHtml(weatherTemperature(day.max, unit))}</b><small>${escapeHtml(weatherTemperature(day.min, unit))}</small></div>`).join(''); let content = '';
  if (templateKey === 'blue-horizontal' || templateKey === 'blue-vertical') content = `<div class="weather-blue-heading" style="${weatherPositionStyle(layout.heading)}"><div><strong>${escapeHtml(title)}</strong><span>${escapeHtml(weatherDayName(current.date))}</span></div><b>${escapeHtml(currentTemperature)}</b></div><div class="weather-blue-details"><span>♧ ${escapeHtml(weatherCondition(current.code))}</span><span>♨ ${escapeHtml(weatherTemperature(current.max - current.min, unit))} variação</span><span>◉ Atualização diária</span></div><div class="weather-blue-hero-icon" aria-hidden="true">${weatherIcon(current.code, config.iconStyle)}</div><div class="weather-blue-days" style="${weatherPositionStyle(layout.forecast)}">${skyDays}</div>`;
  else if (templateKey === 'glass-horizontal' || templateKey === 'glass-vertical') content = `<div class="weather-glass-heading" style="${weatherPositionStyle(layout.heading)}"><strong>WEEKLY WEATHER</strong><span>${escapeHtml(title)} · ${escapeHtml(currentTemperature)}</span></div><div class="weather-glass-board" style="${weatherPositionStyle(layout.forecast)}">${glassDays}</div>`;
  else if (templateKey === 'weekly') content = `<div class="weather-weekly-heading" style="${weatherPositionStyle(layout.heading)}"><strong>${escapeHtml(title)}</strong><span>Previsão para 3 dias</span></div><div class="weather-weekly-board" style="${weatherPositionStyle(layout.forecast)}"><div class="weather-weekly-current">${currentMarkup}</div><div class="weather-weekly-days">${cards}</div></div>`;
  else if (templateKey === 'clima') content = `<div class="weather-clima-heading" style="${weatherPositionStyle(layout.heading)}"><strong>CLIMA TEMPO</strong><span>${escapeHtml(title)}</span></div><div class="weather-clima-board" style="${weatherPositionStyle(layout.forecast)}"><div class="weather-clima-now"><small>AGORA</small><strong>${escapeHtml(weatherTemperature(current.max, unit))}</strong><i aria-hidden="true">${weatherIcon(current.code, config.iconStyle)}</i></div><div class="weather-clima-days">${compactDays}</div></div>`;
  else content = `<div class="weather-preview-heading" style="${weatherPositionStyle(layout.heading)}"><strong>${escapeHtml(title)}</strong><span>Previsão para 3 dias</span></div><div class="weather-day-grid" style="${weatherPositionStyle(layout.forecast)}">${cards}</div>`;
  return `<div class="weather-preview weather-template-${templateKey}" style="--weather-accent:${accent};--weather-text:${text};--weather-size:${fontSize}px;font-family:${fontFamily};${image}"${interactive}${resourceId} role="img" aria-label="Pré-visualização da previsão para ${escapeHtml(title)}">${content}<div class="weather-preview-source">Atualização diária · ${escapeHtml(unit === 'FAHRENHEIT' ? 'Fahrenheit' : 'Celsius')}</div></div>`;
}
function weatherCondition(code) { const value = Number(code); if (value === 0) return 'Céu limpo'; if (value <= 3) return 'Parcialmente nublado'; if (value <= 48) return 'Nublado'; if (value <= 67) return 'Chuva'; if (value <= 77) return 'Neve'; if (value <= 82) return 'Pancadas'; return 'Trovoadas'; }
function weatherResourceCard(resource, context = false) { const config = weatherConfig(resource); const attached = Boolean(resource.attached); const organizationId = resource.organization_id || state.organizationId || state.playlistOrganizationId || state.user?.organizationId || ''; const schedule = techPlayModuleCanManage() ? `<button class="btn btn-ghost icon-btn playlist-schedule-trigger${resource.schedule?.enabled ? ' is-scheduled' : ''}" title="${resource.schedule?.enabled ? 'Editar agendamento' : 'Agendar previsão'}" aria-label="${resource.schedule?.enabled ? 'Editar agendamento da previsão' : 'Agendar previsão'}" data-action="media-asset-schedule" data-schedule-kind="module-resource" data-module-key="weather" data-resource-id="${escapeHtml(resource.id)}" data-org-id="${escapeHtml(organizationId)}" data-asset-schedule="${escapeHtml(JSON.stringify(resource.schedule || {}))}">${icon('schedule')}</button>` : ''; const association = !context && (techPlayModuleCanManage() || state.user?.role === 'SUPER_ADMIN') ? `<button class="btn btn-primary icon-btn" title="Associar previsão a uma playlist" aria-label="Associar previsão a uma playlist" data-action="library-associate" data-association-kind="module" data-module-key="weather" data-resource-id="${escapeHtml(resource.id)}" data-org-id="${escapeHtml(organizationId)}">${icon('plus')}</button>` : ''; const actions = context ? `${schedule}${attached ? `<button class="btn btn-ghost icon-btn" title="Remover da playlist" aria-label="Remover da playlist" data-action="techplay-module-detach" data-module-key="weather" data-resource-id="${escapeHtml(resource.id)}">${icon('close')}</button>` : `<button class="btn btn-primary icon-btn" title="Adicionar à playlist" aria-label="Adicionar à playlist" data-action="techplay-module-attach" data-module-key="weather" data-resource-id="${escapeHtml(resource.id)}">${icon('plus')}</button>`}` : `${schedule}${association}<button class="btn btn-ghost icon-btn" title="Editar previsão" aria-label="Editar previsão" data-action="weather-edit" data-resource-id="${escapeHtml(resource.id)}">${icon('edit')}</button><button class="btn btn-danger icon-btn" title="Excluir previsão" aria-label="Excluir previsão" data-action="weather-delete" data-resource-id="${escapeHtml(resource.id)}">${icon('trash')}</button>`; return `<article class="weather-resource-card ${attached ? 'is-attached' : ''}" draggable="${context ? 'true' : 'false'}" data-techplay-module-resource data-module-key="weather" data-resource-id="${escapeHtml(resource.id)}" data-resource-name="${escapeHtml(resource.name)}" data-resource-type="city"><button class="weather-resource-preview-button" type="button" data-action="weather-preview" data-resource-id="${escapeHtml(resource.id)}" aria-label="Ampliar previsão de ${escapeHtml(resource.name)}">${weatherPreviewMarkup(resource, { interactive: false })}</button><div class="weather-resource-copy"><strong title="${escapeHtml(resource.name)}">${escapeHtml(resource.name)}</strong><span>${escapeHtml(config.geocodeLabel || [config.city, config.admin1, config.country].filter(Boolean).join(' · ') || resource.identifier || 'Localização não informada')}</span><small>${config.forecast?.fetchedAt ? `Atualizado ${escapeHtml(date(config.forecast.fetchedAt))}` : 'Aguardando atualização'}</small></div><div class="actions weather-resource-actions">${actions}</div></article>`; }
function weatherModuleHeading(context = false) { return context ? `<div class="playlist-source-heading techplay-reference-heading"><div><h3>${icon('weather')}Previsão do tempo</h3><small>Previsão atualizada diariamente para os players.</small></div><button class="btn btn-primary" type="button" data-action="weather-new">${icon('plus')}<span>Nova previsão do tempo</span></button></div>` : `<div class="view-header techplay-reference-heading weather-view-heading"><div><h2>Previsão do tempo</h2><p>Escolha a cidade, personalize o template e adicione à playlist.</p></div><div class="weather-view-actions"><form class="weather-search-form" data-weather-search-form><label><span>Buscar previsão</span><input type="search" data-weather-search placeholder="Nome ou cidade" aria-label="Buscar previsão"></label></form><button class="btn btn-primary" type="button" data-action="weather-new">${icon('plus')}<span>Nova previsão do tempo</span></button></div></div>`; }
function weatherModuleBodyMarkup(data, context = false, search = '') { const query = String(search || '').trim().toLocaleLowerCase(); const resources = (data.resources || []).filter((resource) => !query || `${resource.name} ${resource.identifier || ''} ${weatherConfig(resource).geocodeLabel || ''}`.toLocaleLowerCase().includes(query)); return `<section class="panel weather-module-panel"><div class="panel-header"><div><h3>${context ? 'Cidades configuradas' : 'Previsões configuradas'}</h3><small>${resources.length} ${resources.length === 1 ? 'previsão' : 'previsões'} · atualização diária</small></div>${context ? '<span class="badge">Biblioteca</span>' : ''}</div><div class="weather-resource-list">${resources.length ? resources.map((resource) => weatherResourceCard(resource, context)).join('') : `<div class="empty"><div class="techplay-module-empty-icon">${icon('weather')}</div><strong>${query ? 'Nenhuma previsão encontrada' : 'Nenhuma previsão configurada'}</strong><span>${query ? 'Tente buscar por outro nome ou cidade.' : 'Clique em “Nova previsão do tempo” para começar.'}</span></div>`}</div></section>`; }
function weatherModuleShellMarkup(context = false) { return `<div class="${context ? 'playlist-context-source' : 'techplay-module-page'} weather-module-view" data-techplay-module-view data-module-key="weather" data-module-context="${context ? 'true' : 'false'}">${weatherModuleHeading(context)}${context ? '' : '<div class="weather-module-search-state" data-weather-search-state></div>'}<div data-techplay-module-body><section class="panel"><div class="empty techplay-module-loading"><span class="loading-spinner" aria-hidden="true"></span>Carregando previsão do tempo…</div></section></div></div>`; }
function weatherEditorMarkup(resource = null) { const config = weatherConfig(resource); const layout = weatherLayout(config); const layoutJson = JSON.stringify(layout); const fontSize = Number(config.fontSize || 34); const sample = { ...(resource || { name: config.city || 'Nova previsão' }), config: { ...config, forecast: config.forecast || { days: [{ date: new Date().toISOString().slice(0, 10), code: 1, max: 28, min: 20 }, { date: new Date(Date.now() + 86400000).toISOString().slice(0, 10), code: 61, max: 25, min: 18 }, { date: new Date(Date.now() + 172800000).toISOString().slice(0, 10), code: 3, max: 26, min: 19 }] } } }; return `<div class="weather-editor"><div class="weather-editor-grid"><div class="weather-editor-fields"><div class="field"><label>Nome da previsão</label><input name="name" maxlength="160" required value="${escapeHtml(resource?.name || '')}" placeholder="Ex.: São Paulo hoje"></div><div class="weather-location-grid"><div class="field"><label>País</label><input name="country" value="${escapeHtml(config.country || '')}" placeholder="Brasil"></div><div class="field"><label>Estado</label><input name="admin1" value="${escapeHtml(config.admin1 || '')}" placeholder="São Paulo"></div><div class="field"><label>Cidade</label><input name="city" value="${escapeHtml(config.city || '')}" required placeholder="São Paulo"></div></div><input type="hidden" name="countryCode" value="${escapeHtml(config.countryCode || '')}"><input type="hidden" name="latitude" value="${escapeHtml(config.latitude || '')}"><input type="hidden" name="longitude" value="${escapeHtml(config.longitude || '')}"><input type="hidden" name="timezone" value="${escapeHtml(config.timezone || '')}"><button class="btn btn-secondary weather-geocode-button" type="button" data-action="weather-geocode">${icon('location')}<span>Validar localização</span></button><div class="weather-location-status muted-copy" data-weather-location-status>${escapeHtml(config.geocodeLabel || 'Informe país, estado e cidade; a localização será validada ao salvar.')}</div><div class="weather-form-row"><div class="field"><label>Unidade</label><select name="unit"><option value="CELSIUS" ${String(config.unit || 'CELSIUS') === 'CELSIUS' ? 'selected' : ''}>Celsius (°C)</option><option value="FAHRENHEIT" ${String(config.unit || '') === 'FAHRENHEIT' ? 'selected' : ''}>Fahrenheit (°F)</option></select></div><div class="field"><label>Fonte</label><select name="fontFamily">${['Arial', 'Roboto', 'Trebuchet MS', 'Verdana', 'Georgia'].map((font) => `<option ${String(config.fontFamily || 'Arial') === font ? 'selected' : ''}>${font}</option>`).join('')}</select></div><div class="field"><label>Tamanho da fonte</label><select name="fontSize">${[22, 26, 30, 34, 38, 42, 48].map((size) => `<option value="${size}" ${fontSize === size ? 'selected' : ''}>${size} px</option>`).join('')}</select></div></div><div class="weather-form-row"><div class="field"><label>Cor da fonte</label><input name="textColor" type="color" value="${escapeHtml(config.textColor || '#FFFFFF')}"></div><div class="field"><label>Cor de destaque</label><input name="accentColor" type="color" value="${escapeHtml(config.accentColor || '#70B300')}"></div><div class="field"><label>Ícones</label><select name="iconStyle"><option value="symbols" ${config.iconStyle !== 'minimal' ? 'selected' : ''}>Detalhados</option><option value="minimal" ${config.iconStyle === 'minimal' ? 'selected' : ''}>Minimalistas</option></select></div></div><div class="field"><label>Imagem de fundo (URL opcional)</label><input name="backgroundUrl" type="url" maxlength="600" value="${escapeHtml(config.backgroundUrl || '')}" placeholder="https://..."><small class="muted-copy">Se ficar vazio, o template usa o fundo padrão.</small></div><input type="hidden" name="layoutJson" value="${escapeHtml(layoutJson)}"></div><div class="weather-editor-preview-column"><span class="weather-editor-preview-label">Pré-visualização · arraste os blocos</span><div data-weather-editor-preview>${weatherEditorStageMarkup(sample, layout)}</div><small class="muted-copy">Mova o título e o conjunto de dias com o mouse. A posição será salva junto com a previsão.</small></div></div></div>`; }
function weatherEditorStageMarkup(resource, layout) { const config = weatherConfig(resource); const days = Array.isArray(config.forecast?.days) ? config.forecast.days.slice(0, 3) : []; const unit = config.unit || 'CELSIUS'; const title = config.geocodeLabel || config.city || resource.name || 'Nova previsão'; const fontFamily = escapeHtml(config.fontFamily || 'Arial'); return `<div class="weather-layout-stage" style="--weather-accent:${escapeHtml(config.accentColor || '#70B300')};--weather-text:${escapeHtml(config.textColor || '#FFFFFF')};--weather-size:${Math.max(14, Math.min(96, Number(config.fontSize || 34)))}px;font-family:${fontFamily};"><div class="weather-layout-layer weather-layout-heading" data-weather-drag-key="heading" style="${weatherPositionStyle(layout.heading)}"><strong>${escapeHtml(title)}</strong><span>Previsão para 3 dias</span></div><div class="weather-layout-layer weather-layout-days" data-weather-drag-key="forecast" style="${weatherPositionStyle(layout.forecast)}">${(days.length ? days : [{ date: new Date().toISOString().slice(0, 10), code: 1, max: 28, min: 20 }, { date: new Date(Date.now() + 86400000).toISOString().slice(0, 10), code: 61, max: 25, min: 18 }, { date: new Date(Date.now() + 172800000).toISOString().slice(0, 10), code: 3, max: 26, min: 19 }]).map((day) => `<div class="weather-layout-day"><strong>${escapeHtml(weatherDayName(day.date))}</strong><span>${weatherIcon(day.code, config.iconStyle)}</span><b>${escapeHtml(weatherTemperature(day.max, unit))}</b><small>${escapeHtml(weatherTemperature(day.min, unit))}</small></div>`).join('')}</div></div>`; }
async function openWeatherEditor(resourceId = '') { let resource = null; if (resourceId) resource = (await requestCached(techPlayModulePath('weather'))).resources?.find((item) => item.id === resourceId) || null; const title = resource ? 'Editar previsão do tempo' : 'Nova previsão do tempo'; openModal(title, weatherEditorMarkup(resource), 'Salvar', async (form) => { let layout = {}; try { layout = JSON.parse(form.get('layoutJson') || '{}'); } catch (_) {} const city = String(form.get('city') || '').trim(); const config = { city, country: String(form.get('country') || '').trim(), admin1: String(form.get('admin1') || '').trim(), countryCode: String(form.get('countryCode') || '').trim(), latitude: Number(form.get('latitude')) || undefined, longitude: Number(form.get('longitude')) || undefined, timezone: String(form.get('timezone') || '').trim() || undefined, unit: form.get('unit') || 'CELSIUS', fontFamily: form.get('fontFamily') || 'Arial', fontSize: Number(form.get('fontSize') || 34), textColor: form.get('textColor') || '#FFFFFF', accentColor: form.get('accentColor') || '#70B300', iconStyle: form.get('iconStyle') || 'symbols', backgroundUrl: String(form.get('backgroundUrl') || '').trim() || undefined, layout }; const body = { name: String(form.get('name') || '').trim(), resourceType: 'city', identifier: city, config }; const endpoint = resource ? techPlayModulePath('weather', `/resources/${encodeURIComponent(resource.id)}`) : techPlayModulePath('weather', '/resources'); await request(endpoint, { method: resource ? 'PATCH' : 'POST', body: JSON.stringify(body) }); toast(resource ? 'Previsão atualizada.' : 'Previsão criada.'); }, 'btn-primary', 'weather-editor-modal'); document.querySelector('#activeModal .modal-body')?.setAttribute('data-location-picker-skip', 'true'); window.setTimeout(bindWeatherEditorDrag, 0); }
function weatherTemplatePreviewMarkup(templateKey) { const sample = { name: 'São Paulo', config: { templateKey, city: 'São Paulo', admin1: 'SP', country: 'Brasil', forecast: { days: [{ date: new Date().toISOString().slice(0, 10), code: 1, max: 27, min: 19 }, { date: new Date(Date.now() + 86400000).toISOString().slice(0, 10), code: 61, max: 25, min: 18 }, { date: new Date(Date.now() + 172800000).toISOString().slice(0, 10), code: 3, max: 26, min: 19 }] } } }; return weatherPreviewMarkup(sample, { templateKey }); }
function weatherTemplatePickerMarkup(selectedKey = 'blue-horizontal') { const selected = WEATHER_CREATION_TEMPLATES.some((template) => template.key === selectedKey) ? selectedKey : 'blue-horizontal'; return `<div class="weather-template-picker" data-weather-template-picker><input type="hidden" name="wizardStep" value="template"><input type="hidden" name="templateKey" value="${escapeHtml(selected)}"><p class="weather-wizard-intro">Escolha um dos modelos e da orientação do template para começar a personalizar a sua previsão do tempo.</p><div class="weather-template-picker-grid">${WEATHER_CREATION_TEMPLATES.map((template) => `<button type="button" class="weather-template-option ${template.key === selected ? 'is-selected' : ''}" data-weather-template-option data-template-key="${escapeHtml(template.key)}" aria-pressed="${template.key === selected ? 'true' : 'false'}"><span class="weather-template-option-preview">${weatherTemplatePreviewMarkup(template.key)}</span><span class="weather-template-option-copy"><strong>${escapeHtml(template.name)}</strong><small>${escapeHtml(template.description)}</small></span><span class="weather-template-option-check">${icon('check')}</span></button>`).join('')}</div></div>`; }
function weatherEditorMarkup(resource = null, selectedTemplate = 'classic') { const originalConfig = weatherConfig(resource); const templateKey = WEATHER_TEMPLATES.some((template) => template.key === selectedTemplate) ? selectedTemplate : weatherTemplateKey(originalConfig); const config = { ...originalConfig, templateKey }; const layout = weatherLayout(config); const layoutJson = JSON.stringify(layout); const fontSize = Number(config.fontSize || 34); const sample = { ...(resource || { name: config.city || 'Nova previsão' }), config: { ...config, forecast: config.forecast || { days: [{ date: new Date().toISOString().slice(0, 10), code: 1, max: 28, min: 20 }, { date: new Date(Date.now() + 86400000).toISOString().slice(0, 10), code: 61, max: 25, min: 18 }, { date: new Date(Date.now() + 172800000).toISOString().slice(0, 10), code: 3, max: 26, min: 19 }] } } }; return `<div class="weather-editor"><input type="hidden" name="templateKey" value="${escapeHtml(templateKey)}"><div class="weather-editor-grid"><div class="weather-editor-fields"><div class="field"><label>Nome da previsão</label><input name="name" maxlength="160" required value="${escapeHtml(resource?.name || '')}" placeholder="Ex.: São Paulo hoje"></div><div class="weather-location-grid"><div class="field"><label>País</label><input name="country" value="${escapeHtml(config.country || '')}" placeholder="Brasil"></div><div class="field"><label>Estado</label><input name="admin1" value="${escapeHtml(config.admin1 || '')}" placeholder="São Paulo"></div><div class="field"><label>Cidade</label><input name="city" value="${escapeHtml(config.city || '')}" required placeholder="São Paulo"></div></div><input type="hidden" name="countryCode" value="${escapeHtml(config.countryCode || '')}"><input type="hidden" name="latitude" value="${escapeHtml(config.latitude || '')}"><input type="hidden" name="longitude" value="${escapeHtml(config.longitude || '')}"><input type="hidden" name="timezone" value="${escapeHtml(config.timezone || '')}"><button class="btn btn-secondary weather-geocode-button" type="button" data-action="weather-geocode">${icon('location')}<span>Validar localização</span></button><div class="weather-location-status muted-copy" data-weather-location-status>${escapeHtml(config.geocodeLabel || 'Informe país, estado e cidade; a localização será validada ao salvar.')}</div><div class="weather-form-row"><div class="field"><label>Unidade</label><select name="unit"><option value="CELSIUS" ${String(config.unit || 'CELSIUS') === 'CELSIUS' ? 'selected' : ''}>Celsius (°C)</option><option value="FAHRENHEIT" ${String(config.unit || '') === 'FAHRENHEIT' ? 'selected' : ''}>Fahrenheit (°F)</option></select></div><div class="field"><label>Fonte</label><select name="fontFamily">${['Arial', 'Roboto', 'Trebuchet MS', 'Verdana', 'Georgia'].map((font) => `<option ${String(config.fontFamily || 'Arial') === font ? 'selected' : ''}>${font}</option>`).join('')}</select></div><div class="field"><label>Tamanho da fonte</label><select name="fontSize">${[22, 26, 30, 34, 38, 42, 48].map((size) => `<option value="${size}" ${fontSize === size ? 'selected' : ''}>${size} px</option>`).join('')}</select></div></div><div class="weather-form-row"><div class="field"><label>Cor da fonte</label><input name="textColor" type="color" value="${escapeHtml(config.textColor || '#FFFFFF')}"></div><div class="field"><label>Cor de destaque</label><input name="accentColor" type="color" value="${escapeHtml(config.accentColor || '#70B300')}"></div><div class="field"><label>Ícones</label><select name="iconStyle"><option value="symbols" ${config.iconStyle !== 'minimal' ? 'selected' : ''}>Detalhados</option><option value="minimal" ${config.iconStyle === 'minimal' ? 'selected' : ''}>Minimalistas</option></select></div></div><div class="field"><label>Imagem de fundo (URL opcional)</label><input name="backgroundUrl" type="url" maxlength="600" value="${escapeHtml(config.backgroundUrl || '')}" placeholder="https://..."><small class="muted-copy">Se ficar vazio, o template usa o fundo padrão.</small></div><input type="hidden" name="layoutJson" value="${escapeHtml(layoutJson)}"></div><div class="weather-editor-preview-column"><span class="weather-editor-preview-label">Pré-visualização · arraste os blocos</span><div data-weather-editor-preview>${weatherEditorStageMarkup(sample, layout, templateKey)}</div><small class="muted-copy">Mova o título e o conjunto de dias com o mouse. A posição será salva junto com a previsão.</small></div></div></div>`; }
function weatherEditorStageMarkup(resource, layout, templateKey = 'blue-horizontal') { const config = weatherConfig(resource); const fontFamily = escapeHtml(config.fontFamily || 'Arial'); const style = `--weather-accent:${escapeHtml(config.accentColor || '#70B300')};--weather-text:${escapeHtml(config.textColor || '#FFFFFF')};--weather-size:${Math.max(14, Math.min(96, Number(config.fontSize || 34)))}px;font-family:${fontFamily};`; const preview = weatherPreviewMarkup(resource, { templateKey }); return `<div class="weather-layout-stage weather-editor-stage weather-editor-stage-${escapeHtml(templateKey)}" style="${style}"><div class="weather-editor-live-preview">${preview}</div><div class="weather-editor-drag-layer weather-editor-drag-heading" data-weather-drag-key="heading" style="${weatherPositionStyle(layout.heading)}" aria-label="Arraste o cabeçalho"></div><div class="weather-editor-drag-layer weather-editor-drag-forecast" data-weather-drag-key="forecast" style="${weatherPositionStyle(layout.forecast)}" aria-label="Arraste a previsão"></div></div>`; }
async function saveWeatherForm(formData, resource, selectedTemplate) { let layout = {}; try { layout = JSON.parse(formData.get('layoutJson') || '{}'); } catch (_) {} const city = String(formData.get('city') || '').trim(); const config = { templateKey: String(formData.get('templateKey') || selectedTemplate || 'classic'), city, country: String(formData.get('country') || '').trim(), admin1: String(formData.get('admin1') || '').trim(), countryCode: String(formData.get('countryCode') || '').trim(), latitude: Number(formData.get('latitude')) || undefined, longitude: Number(formData.get('longitude')) || undefined, timezone: String(formData.get('timezone') || '').trim() || undefined, unit: formData.get('unit') || 'CELSIUS', fontFamily: formData.get('fontFamily') || 'Arial', fontSize: Number(formData.get('fontSize') || 34), textColor: formData.get('textColor') || '#FFFFFF', accentColor: formData.get('accentColor') || '#70B300', iconStyle: formData.get('iconStyle') || 'symbols', backgroundUrl: String(formData.get('backgroundUrl') || '').trim() || undefined, layout }; const body = { name: String(formData.get('name') || '').trim(), resourceType: 'city', identifier: city, config }; const endpoint = resource ? techPlayModulePath('weather', `/resources/${encodeURIComponent(resource.id)}`) : techPlayModulePath('weather', '/resources'); await request(endpoint, { method: resource ? 'PATCH' : 'POST', body: JSON.stringify(body) }); toast(resource ? 'Previsão atualizada.' : 'Previsão criada.'); }
async function openWeatherEditor(resourceId = '') { let resource = null; if (resourceId) resource = (await requestCached(techPlayModulePath('weather'))).resources?.find((item) => item.id === resourceId) || null; const selectedTemplate = resource ? weatherTemplateKey(resource) : 'classic'; if (resource) { openModal('Editar previsão do tempo', weatherEditorMarkup(resource, selectedTemplate), 'Salvar', (form) => saveWeatherForm(form, resource, selectedTemplate), 'btn-primary', 'weather-editor-modal'); document.querySelector('#activeModal .modal-body')?.setAttribute('data-location-picker-skip', 'true'); window.setTimeout(bindWeatherEditorDrag, 0); return; } openModal('Escolha um modelo', weatherTemplatePickerMarkup(selectedTemplate), 'Avançar', async (form) => { if (form.get('wizardStep') === 'template') { const modal = document.getElementById('activeModal'); const chosen = form.get('templateKey') || 'classic'; modal.querySelector('.modal-header h3').textContent = 'Nova previsão do tempo'; modal.querySelector('.modal-body').innerHTML = weatherEditorMarkup(null, chosen); modal.querySelector('button[type="submit"]').innerHTML = `${icon('save')}<span>Salvar previsão</span>`; modal.querySelector('.modal-body')?.setAttribute('data-location-picker-skip', 'true'); window.setTimeout(bindWeatherEditorDrag, 0); return false; } return saveWeatherForm(form, null, form.get('templateKey') || 'classic'); }, 'btn-primary', 'weather-editor-modal'); const next = document.querySelector('#activeModal button[type="submit"]'); if (next) next.innerHTML = `${icon('arrowRight')}<span>Avançar</span>`; }
async function hydrateWeatherModule(root) { if (!root || root.dataset.techplayHydration) return; root.dataset.techplayHydration = 'loading'; const body = root.querySelector('[data-techplay-module-body]'); try { const playlistId = root.dataset.moduleContext === 'true' ? root.closest('[data-playlist-editor]')?.dataset.playlistId || '' : ''; const query = playlistId ? `?playlistId=${encodeURIComponent(playlistId)}` : ''; const data = await requestCached(`${techPlayModulePath('weather')}${query}`); if (body) body.innerHTML = weatherModuleBodyMarkup(data, root.dataset.moduleContext === 'true', root.dataset.weatherSearch || ''); root.dataset.techplayHydration = 'ready'; } catch (error) { if (body) body.innerHTML = `<div class="panel"><div class="empty"><strong>Previsão do tempo</strong>${escapeHtml(error.message || 'Não foi possível carregar as previsões.')}</div></div>`; root.dataset.techplayHydration = 'error'; } }
function bindWeatherEditorDrag() { const stage = document.querySelector('[data-weather-editor-preview] .weather-layout-stage'); const input = document.querySelector('#activeModal input[name="layoutJson"]'); if (!stage || !input || stage.dataset.dragBound) return; stage.dataset.dragBound = 'true'; let active = null; const readLayout = () => { try { return JSON.parse(input.value || '{}'); } catch (_) { return weatherLayout({}); } }; const saveLayout = (layout) => { input.value = JSON.stringify(layout); }; stage.addEventListener('pointerdown', (event) => { const layer = event.target.closest('[data-weather-drag-key]'); if (!layer) return; const key = layer.dataset.weatherDragKey; const layout = readLayout(); active = { key, layout, startX: event.clientX, startY: event.clientY, start: { ...layout[key] }, stageRect: stage.getBoundingClientRect() }; layer.setPointerCapture?.(event.pointerId); stage.classList.add('is-dragging'); event.preventDefault(); }); stage.addEventListener('pointermove', (event) => { if (!active) return; const dx = (event.clientX - active.startX) / active.stageRect.width * 100; const dy = (event.clientY - active.startY) / active.stageRect.height * 100; active.layout[active.key] = { ...active.start, x: Math.max(0, Math.min(90, active.start.x + dx)), y: Math.max(0, Math.min(88, active.start.y + dy)) }; const layer = stage.querySelector(`[data-weather-drag-key="${active.key}"]`); if (layer) layer.style.cssText = weatherPositionStyle(active.layout[active.key]); saveLayout(active.layout); }); const stop = () => { active = null; stage.classList.remove('is-dragging'); }; stage.addEventListener('pointerup', stop); stage.addEventListener('pointercancel', stop); }
function weatherPreviewMarkup(resource, options = {}) {
  const config = weatherConfig(resource); const layout = weatherLayout(config); const days = weatherDays(config); const unit = config.unit || 'CELSIUS'; const accent = escapeHtml(config.accentColor || '#70B300'); const titleColor = escapeHtml(config.titleColor || config.textColor || '#FFFFFF'); const sourceColor = escapeHtml(config.sourceColor || config.textColor || '#FFFFFF'); const text = escapeHtml(config.textColor || titleColor || '#FFFFFF'); const image = config.backgroundUrl ? `background-image:linear-gradient(135deg, rgba(4,18,42,.45), rgba(4,12,25,.88)),url('${escapeHtml(config.backgroundUrl)}');` : ''; const title = config.geocodeLabel || [config.city, config.admin1, config.country].filter(Boolean).join(' · ') || resource?.name || 'Previsão do tempo';
  const interactive = options.interactive ? ' data-action="weather-preview"' : ''; const resourceId = resource?.id ? ` data-resource-id="${escapeHtml(resource.id)}"` : ''; const fontFamily = escapeHtml(config.fontFamily || 'Arial'); const fontSize = Math.max(14, Math.min(96, Number(config.fontSize || 34))); const templateKey = options.templateKey || weatherTemplateKey(config); const cards = days.map((day) => weatherDayCardMarkup(day, config, unit)).join(''); const skyDays = days.map((day) => weatherSkyDayMarkup(day, config, unit)).join(''); const glassDays = days.map((day) => weatherGlassDayMarkup(day, config, unit)).join(''); const current = days[0]; const currentTemperature = weatherSignedTemperature(current.max, unit); const currentMarkup = `<div class="weather-current-day"><small>${escapeHtml(weatherDayName(current.date))}</small><strong>${escapeHtml(weatherTemperature(current.max, unit))}</strong><span>${escapeHtml(weatherTemperature(current.min, unit))}</span><i aria-hidden="true">${weatherIcon(current.code, config.iconStyle)}</i></div>`; const compactDays = days.slice(1).map((day) => `<div class="weather-compact-day"><span>${escapeHtml(weatherDayName(day.date))}</span><b>${escapeHtml(weatherTemperature(day.max, unit))}</b><small>${escapeHtml(weatherTemperature(day.min, unit))}</small></div>`).join(''); let content = '';
  if (templateKey === 'blue-horizontal' || templateKey === 'blue-vertical') content = `<div class="weather-blue-heading" style="${weatherPositionStyle(layout.heading)}"><div><strong>${escapeHtml(title)}</strong><span>${escapeHtml(weatherDayName(current.date))}</span></div><b>${escapeHtml(currentTemperature)}</b></div><div class="weather-blue-details"><span>♧ ${escapeHtml(weatherCondition(current.code))}</span><span>♨ ${escapeHtml(weatherTemperature(current.max - current.min, unit))} variação</span><span>◉ Atualização diária</span></div><div class="weather-blue-hero-icon" aria-hidden="true">${weatherIcon(current.code, config.iconStyle)}</div><div class="weather-blue-days" style="${weatherPositionStyle(layout.forecast)}">${skyDays}</div>`;
  else if (templateKey === 'glass-horizontal' || templateKey === 'glass-vertical') content = `<div class="weather-glass-heading" style="${weatherPositionStyle(layout.heading)}"><strong>WEEKLY WEATHER</strong><span>${escapeHtml(title)} · ${escapeHtml(currentTemperature)}</span></div><div class="weather-glass-board" style="${weatherPositionStyle(layout.forecast)}">${glassDays}</div>`;
  else if (templateKey === 'weekly') content = `<div class="weather-weekly-heading" style="${weatherPositionStyle(layout.heading)}"><strong>${escapeHtml(title)}</strong><span>Previsão para 3 dias</span></div><div class="weather-weekly-board" style="${weatherPositionStyle(layout.forecast)}"><div class="weather-weekly-current">${currentMarkup}</div><div class="weather-weekly-days">${cards}</div></div>`;
  else if (templateKey === 'clima') content = `<div class="weather-clima-heading" style="${weatherPositionStyle(layout.heading)}"><strong>CLIMA TEMPO</strong><span>${escapeHtml(title)}</span></div><div class="weather-clima-board" style="${weatherPositionStyle(layout.forecast)}"><div class="weather-clima-now"><small>AGORA</small><strong>${escapeHtml(weatherTemperature(current.max, unit))}</strong><i aria-hidden="true">${weatherIcon(current.code, config.iconStyle)}</i></div><div class="weather-clima-days">${compactDays}</div></div>`;
  else content = `<div class="weather-preview-heading" style="${weatherPositionStyle(layout.heading)}"><strong>${escapeHtml(title)}</strong><span>Previsão para 3 dias</span></div><div class="weather-day-grid" style="${weatherPositionStyle(layout.forecast)}">${cards}</div>`;
  return `<div class="weather-preview weather-template-${templateKey}" style="--weather-accent:${accent};--weather-text:${text};--weather-title-color:${titleColor};--weather-source-color:${sourceColor};--weather-size:${fontSize}px;font-family:${fontFamily};${image}"${interactive}${resourceId} role="img" aria-label="Pré-visualização da previsão para ${escapeHtml(title)}">${content}<div class="weather-preview-source">Atualização diária · ${escapeHtml(unit === 'FAHRENHEIT' ? 'Fahrenheit' : 'Celsius')}</div></div>`;
}
function weatherEditorColorValue(config, key, fallback) { return escapeHtml(config[key] || config.textColor || fallback); }
function weatherEditorMarkup(resource = null, selectedTemplate = 'blue-horizontal') {
  const originalConfig = weatherConfig(resource); const templateKey = WEATHER_TEMPLATES.some((template) => template.key === selectedTemplate) ? selectedTemplate : weatherTemplateKey(originalConfig); const config = { ...originalConfig, templateKey }; const layout = weatherLayout(config); const layoutJson = JSON.stringify(layout); const fontSize = Number(config.fontSize || 34); const sample = { ...(resource || { name: config.city || 'Nova previsão' }), config: { ...config, forecast: config.forecast || { days: weatherSampleDays() } } }; const cityLabel = config.geocodeLabel || [config.city, config.admin1, config.country].filter(Boolean).join(' · ') || 'Informe uma cidade';
  const accentColor = weatherEditorColorValue(config, 'accentColor', '#70B300'); const titleColor = weatherEditorColorValue(config, 'titleColor', '#FFFFFF'); const sourceColor = weatherEditorColorValue(config, 'sourceColor', '#FFFFFF');
  const colorFields = `<div class="weather-form-row weather-color-row"><div class="field"><label>Cor de destaque</label><div class="news-color-control weather-color-control"><input class="news-color-input weather-color-input" name="accentColor" type="color" value="${accentColor}" aria-label="Escolher cor de destaque"><output class="news-color-value" data-weather-color-value="accentColor">${accentColor}</output></div><small class="muted-copy">Fundo, cards e destaques.</small></div><div class="field"><label>Cor do título</label><div class="news-color-control weather-color-control"><input class="news-color-input weather-color-input" name="titleColor" type="color" value="${titleColor}" aria-label="Escolher cor do título"><output class="news-color-value" data-weather-color-value="titleColor">${titleColor}</output></div><small class="muted-copy">Cidade e título do modelo.</small></div><div class="field"><label>Cor da fonte</label><div class="news-color-control weather-color-control"><input class="news-color-input weather-color-input" name="sourceColor" type="color" value="${sourceColor}" aria-label="Escolher cor da fonte"><output class="news-color-value" data-weather-color-value="sourceColor">${sourceColor}</output></div><small class="muted-copy">Informações auxiliares.</small></div></div>`;
  return `<div class="weather-editor" data-weather-form><input type="hidden" name="templateKey" value="${escapeHtml(templateKey)}"><input type="hidden" name="countryCode" value="${escapeHtml(config.countryCode || '')}"><input type="hidden" name="latitude" value="${escapeHtml(config.latitude || '')}"><input type="hidden" name="longitude" value="${escapeHtml(config.longitude || '')}"><input type="hidden" name="timezone" value="${escapeHtml(config.timezone || '')}"><div class="weather-editor-grid"><div class="weather-editor-fields"><div class="field"><label>Nome do conteúdo</label><input name="name" maxlength="160" required value="${escapeHtml(resource?.name || '')}" placeholder="Ex.: Previsão de Salvador"></div><div class="weather-location-grid"><input type="hidden" name="country" value="${escapeHtml(config.country || '')}"><input type="hidden" name="admin1" value="${escapeHtml(config.admin1 || '')}"><div class="field"><label>Cidade</label><input name="city" required value="${escapeHtml(config.city || '')}" placeholder="Salvador" autocomplete="address-level2"></div></div><div class="weather-location-actions"><button class="btn btn-secondary" type="button" data-action="weather-search-location">${icon('search')}<span>Buscar cidade</span></button><button class="btn btn-ghost" type="button" data-action="weather-use-location">${icon('location')}<span>Usar minha localização</span></button></div><div class="weather-location-results" data-weather-location-results></div><div class="weather-location-status muted-copy" data-weather-location-status>${escapeHtml(cityLabel)}</div><div class="weather-form-row"><div class="field"><label>Unidade</label><select name="unit"><option value="CELSIUS" ${String(config.unit || 'CELSIUS') === 'CELSIUS' ? 'selected' : ''}>Celsius (°C)</option><option value="FAHRENHEIT" ${String(config.unit || '') === 'FAHRENHEIT' ? 'selected' : ''}>Fahrenheit (°F)</option></select></div><div class="field"><label>Fonte</label><select name="fontFamily">${['Arial', 'Roboto', 'Trebuchet MS', 'Verdana', 'Georgia'].map((font) => `<option ${String(config.fontFamily || 'Arial') === font ? 'selected' : ''}>${font}</option>`).join('')}</select></div><div class="field"><label>Tamanho da fonte</label><select name="fontSize">${[22, 26, 30, 34, 38, 42, 48].map((size) => `<option value="${size}" ${fontSize === size ? 'selected' : ''}>${size} px</option>`).join('')}</select></div></div>${colorFields}<div class="weather-form-row"><div class="field"><label>Imagem de fundo (URL opcional)</label><input name="backgroundUrl" type="url" maxlength="600" value="${escapeHtml(config.backgroundUrl || '')}" placeholder="https://..."><small class="muted-copy">Se ficar vazio, o template usa o fundo padrão.</small></div></div><input type="hidden" name="layoutJson" value="${escapeHtml(layoutJson)}"></div><div class="weather-editor-preview-column"><span class="weather-editor-preview-label">Pré-visualização · arraste os blocos</span><div data-weather-editor-preview>${weatherEditorStageMarkup(sample, layout, templateKey)}</div><small class="muted-copy">Mova o título e o conjunto de dias com o mouse. A posição será salva junto com a previsão.</small></div></div></div>`;
}
function syncWeatherEditorPreview(form) { const preview = form?.querySelector('[data-weather-editor-preview] .weather-preview'); if (!preview) return; const fields = form.elements || {}; const accent = fields.accentColor?.value || '#70B300'; const title = fields.titleColor?.value || '#FFFFFF'; const source = fields.sourceColor?.value || '#FFFFFF'; preview.style.setProperty('--weather-accent', accent); preview.style.setProperty('--weather-title-color', title); preview.style.setProperty('--weather-source-color', source); preview.style.setProperty('--weather-text', title); preview.style.setProperty('--weather-size', `${Math.max(14, Math.min(96, Number(fields.fontSize?.value || 34)))}px`); preview.style.fontFamily = fields.fontFamily?.value || 'Arial'; form.querySelectorAll('[data-weather-color-value]').forEach((output) => { const input = fields[output.dataset.weatherColorValue]; if (input?.value) output.value = input.value.toUpperCase(), output.textContent = input.value.toUpperCase(); }); }
function saveWeatherForm(formData, resource, selectedTemplate) { let layout = {}; try { layout = JSON.parse(formData.get('layoutJson') || '{}'); } catch (_) {} const city = String(formData.get('city') || '').trim(); const titleColor = formData.get('titleColor') || formData.get('textColor') || '#FFFFFF'; const sourceColor = formData.get('sourceColor') || titleColor; const config = { templateKey: String(formData.get('templateKey') || selectedTemplate || 'blue-horizontal'), city, country: String(formData.get('country') || '').trim(), admin1: String(formData.get('admin1') || '').trim(), countryCode: String(formData.get('countryCode') || '').trim().toUpperCase(), latitude: Number(formData.get('latitude')) || undefined, longitude: Number(formData.get('longitude')) || undefined, timezone: String(formData.get('timezone') || '').trim() || undefined, unit: formData.get('unit') || 'CELSIUS', fontFamily: formData.get('fontFamily') || 'Arial', fontSize: Number(formData.get('fontSize') || 34), textColor: titleColor, titleColor, sourceColor, accentColor: formData.get('accentColor') || '#70B300', iconStyle: formData.get('iconStyle') || 'symbols', backgroundUrl: String(formData.get('backgroundUrl') || '').trim() || undefined, layout }; const body = { name: String(formData.get('name') || '').trim(), resourceType: 'city', identifier: city, config }; const endpoint = resource ? techPlayModulePath('weather', `/resources/${encodeURIComponent(resource.id)}`) : techPlayModulePath('weather', '/resources'); return request(endpoint, { method: resource ? 'PATCH' : 'POST', body: JSON.stringify(body) }).then(() => toast(resource ? 'Previsão atualizada.' : 'Previsão criada.')); }
async function weatherRefreshEditorForecast(modal) { const form = modal?.querySelector('[data-weather-form]'); const latitude = Number(form?.elements.latitude?.value); const longitude = Number(form?.elements.longitude?.value); if (!form || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return; const status = modal.querySelector('[data-weather-location-status]'); if (status) status.textContent = 'Localização encontrada. Consultando a previsão atual…'; try { const unit = form.elements.unit?.value || 'CELSIUS'; const params = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), unit }); const data = await request(`${techPlayModulePath('weather', `/forecast?${params.toString()}`)}`); const config = { city: form.elements.city?.value || '', country: form.elements.country?.value || '', admin1: form.elements.admin1?.value || '', countryCode: form.elements.countryCode?.value || '', latitude, longitude, timezone: form.elements.timezone?.value || '', unit, fontFamily: form.elements.fontFamily?.value || 'Arial', fontSize: Number(form.elements.fontSize?.value || 34), textColor: form.elements.titleColor?.value || '#FFFFFF', titleColor: form.elements.titleColor?.value || '#FFFFFF', sourceColor: form.elements.sourceColor?.value || '#FFFFFF', accentColor: form.elements.accentColor?.value || '#70B300', forecast: data.forecast }; const preview = form.querySelector('[data-weather-editor-preview] .weather-preview'); if (preview) preview.outerHTML = weatherPreviewMarkup({ name: form.elements.name?.value || 'Nova previsão', config }, { templateKey: form.elements.templateKey?.value || 'blue-horizontal' }); if (status) status.textContent = `${config.city}${config.admin1 ? ` · ${config.admin1}` : ''}${config.country ? ` · ${config.country}` : ''} · previsão atualizada`; syncWeatherEditorPreview(form); } catch (error) { if (status) status.textContent = error.message || 'Não foi possível consultar a previsão agora.'; } }
async function weatherApplySelectedLocation(modal, location) { if (!modal || !location) return; ['city', 'country', 'countryCode', 'admin1', 'latitude', 'longitude', 'timezone'].forEach((key) => { const input = modal.querySelector(`[name="${key}"]`); if (input) input.value = location[key] ?? ''; }); const status = modal.querySelector('[data-weather-location-status]'); if (status) status.textContent = `${location.label || location.city}${location.countryCode ? ` · ${String(location.countryCode).toUpperCase()}` : ''}`; const results = modal.querySelector('[data-weather-location-results]'); if (results) results.innerHTML = ''; syncWeatherEditorPreview(modal.querySelector('[data-weather-form]')); await weatherRefreshEditorForecast(modal); }
function weatherLocationOptionMarkup(location) { const attrs = ['city', 'country', 'countryCode', 'admin1', 'latitude', 'longitude', 'timezone'].map((key) => `data-location-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}="${escapeHtml(location[key] ?? '')}"`).join(' '); return `<button type="button" class="weather-location-option" data-action="weather-select-location" ${attrs}><strong>${escapeHtml(location.city)}</strong><span>${escapeHtml(location.country || 'País não informado')}${location.countryCode ? ` · ${escapeHtml(String(location.countryCode).toUpperCase())}` : ''}</span><small>${escapeHtml([location.admin1, location.timezone].filter(Boolean).join(' · '))}</small></button>`; }
async function weatherSearchLocations(target) { const modal = target.closest('#activeModal'); const input = modal?.querySelector('[name="city"]'); const query = String(input?.value || '').trim(); const results = modal?.querySelector('[data-weather-location-results]'); if (!query) return toast('Digite o nome de uma cidade.', true); if (results) results.innerHTML = '<span class="muted-copy">Buscando cidades…</span>'; target.disabled = true; try { const params = new URLSearchParams({ city: query }); const data = await request(`${techPlayModulePath('weather', `/geocode?${params.toString()}`)}`); if (results) results.innerHTML = (data.locations || []).map(weatherLocationOptionMarkup).join('') || '<span class="muted-copy">Nenhuma cidade encontrada.</span>'; } catch (error) { if (results) results.innerHTML = `<span class="muted-copy">${escapeHtml(error.message || 'Não foi possível buscar a cidade.')}</span>`; } finally { target.disabled = false; } }
async function weatherUseBrowserLocation(target) { const modal = target.closest('#activeModal'); if (!navigator.geolocation) return toast('Seu navegador não oferece localização.', true); target.disabled = true; try { const position = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 })); const params = new URLSearchParams({ latitude: String(position.coords.latitude), longitude: String(position.coords.longitude) }); const data = await request(`${techPlayModulePath('weather', `/reverse-geocode?${params.toString()}`)}`); weatherApplySelectedLocation(modal, data.location); } catch (error) { const message = error?.code === 1 ? 'Permita o acesso à localização para usar este recurso.' : (error.message || 'Não foi possível identificar sua cidade.'); toast(message, true); } finally { target.disabled = false; } }
document.getElementById('modalRoot').addEventListener('input', (event) => { const form = event.target.closest('[data-weather-form]'); if (form) syncWeatherEditorPreview(form); });
document.getElementById('modalRoot').addEventListener('change', (event) => { const form = event.target.closest('[data-weather-form]'); if (form) syncWeatherEditorPreview(form); });
document.getElementById('modalRoot').addEventListener('click', async (event) => { const target = event.target.closest('[data-action]'); if (!target) return; if (target.dataset.action === 'weather-search-location') return weatherSearchLocations(target); if (target.dataset.action === 'weather-use-location') return weatherUseBrowserLocation(target); if (target.dataset.action === 'weather-select-location') { const location = { city: target.dataset.locationCity, country: target.dataset.locationCountry, countryCode: target.dataset.locationCountryCode, admin1: target.dataset.locationAdmin1, latitude: target.dataset.locationLatitude, longitude: target.dataset.locationLongitude, timezone: target.dataset.locationTimezone, label: [target.dataset.locationCity, target.dataset.locationAdmin1, target.dataset.locationCountry].filter(Boolean).join(' · ') }; weatherApplySelectedLocation(target.closest('#activeModal'), location); } });
const baseTechPlayModuleShellMarkupWithWeather = techPlayModuleShellMarkup;
techPlayModuleShellMarkup = function techPlayModuleShellMarkupWithWeather(moduleKey) { return moduleKey === 'weather' ? weatherModuleShellMarkup(false) : baseTechPlayModuleShellMarkupWithWeather(moduleKey); };
const baseTechPlayModuleContextShellMarkupWithWeather = techPlayModuleContextShellMarkup;
techPlayModuleContextShellMarkup = function techPlayModuleContextShellMarkupWithWeather(moduleKey) { return moduleKey === 'weather' ? weatherModuleShellMarkup(true) : baseTechPlayModuleContextShellMarkupWithWeather(moduleKey); };
const baseHydrateTechPlayModuleWithWeather = hydrateTechPlayModule;
hydrateTechPlayModule = async function hydrateTechPlayModuleWithWeather(root) { if (root?.dataset.moduleKey === 'weather') return hydrateWeatherModule(root); return baseHydrateTechPlayModuleWithWeather(root); };
document.getElementById('content').addEventListener('click', async (event) => { const target = event.target.closest('[data-action]'); const action = target?.dataset.action; if (!target || !['weather-new', 'weather-edit', 'weather-delete', 'weather-preview'].includes(action)) return; event.preventDefault(); try { if (action === 'weather-new') return await openWeatherEditor(); if (action === 'weather-edit') return await openWeatherEditor(target.dataset.resourceId); if (action === 'weather-delete') { if (!confirm('Excluir esta previsão do tempo?')) return; await request(techPlayModulePath('weather', `/resources/${encodeURIComponent(target.dataset.resourceId)}`), { method: 'DELETE' }); toast('Previsão excluída.'); return await renderView(); } if (action === 'weather-preview') { const resource = (await requestCached(techPlayModulePath('weather'))).resources?.find((item) => item.id === target.dataset.resourceId); if (resource) infoModal(`Pré-visualização · ${resource.name}`, weatherPreviewMarkup(resource), 'weather-preview-modal'); } } catch (error) { toast(error.message, true); } });
document.getElementById('content').addEventListener('submit', async (event) => { const form = event.target.closest('[data-weather-search-form]'); if (!form) return; event.preventDefault(); const root = form.closest('[data-techplay-module-view]'); if (!root) return; root.dataset.weatherSearch = String(form.querySelector('[data-weather-search]')?.value || '').trim(); root.dataset.techplayHydration = ''; await hydrateWeatherModule(root); });
document.getElementById('modalRoot').addEventListener('click', async (event) => { const target = event.target.closest('[data-action="weather-geocode"]'); if (!target) return; const modal = target.closest('#activeModal'); const city = modal?.querySelector('[name="city"]')?.value.trim(); const country = modal?.querySelector('[name="country"]')?.value.trim(); const admin1 = modal?.querySelector('[name="admin1"]')?.value.trim(); if (!city) return toast('Informe a cidade para validar.', true); target.disabled = true; try { const params = new URLSearchParams({ city, country, admin1 }); const result = await request(`${techPlayModulePath('weather', `/geocode?${params.toString()}`)}`); const location = result.locations?.[0]; if (!location) throw new Error('Localização não encontrada.'); modal.querySelector('[name="country"]').value = location.country || country; modal.querySelector('[name="admin1"]').value = location.admin1 || admin1; modal.querySelector('[name="city"]').value = location.city || city; modal.querySelector('[name="countryCode"]').value = location.countryCode || ''; modal.querySelector('[name="latitude"]').value = location.latitude || ''; modal.querySelector('[name="longitude"]').value = location.longitude || ''; modal.querySelector('[name="timezone"]').value = location.timezone || ''; const status = modal.querySelector('[data-weather-location-status]'); if (status) status.textContent = location.label || 'Localização validada.'; await weatherRefreshEditorForecast(modal); } catch (error) { toast(error.message, true); } finally { target.disabled = false; } });
document.getElementById('modalRoot').addEventListener('click', (event) => { const option = event.target.closest('[data-weather-template-option]'); if (!option) return; const picker = option.closest('[data-weather-template-picker]'); picker?.querySelectorAll('[data-weather-template-option]').forEach((node) => { const active = node === option; node.classList.toggle('is-selected', active); node.setAttribute('aria-pressed', String(active)); }); const input = picker?.querySelector('[name="templateKey"]'); if (input) input.value = option.dataset.templateKey || 'classic'; });

const baseNavItemsWithInstallApp = navItems;
navItems = function navItemsWithInstallApp() { const items = baseNavItemsWithInstallApp(); return items.some(([id]) => id === 'install-app') ? items : [...items, ['install-app', 'Instalar o app']]; };
function installAppViewMarkup(platform = 'android') { const tabs = [['android', 'Android'], ['windows', 'Windows'], ['roku', 'Roku'], ['samsung', 'Samsung Tizen'], ['lg', 'LG webOS'], ['raspberry', 'Raspberry Pi']]; const selected = ['android', 'windows'].includes(platform) ? platform : 'android'; const unavailable = new Set(['roku', 'samsung', 'lg', 'raspberry']); const tabMarkup = tabs.map(([key, label]) => `<button type="button" class="install-app-tab ${selected === key ? 'is-active' : ''} ${unavailable.has(key) ? 'is-disabled' : ''}" data-install-platform="${key}" ${unavailable.has(key) ? 'disabled' : ''}>${icon(key === 'windows' ? 'windows' : key === 'android' ? 'android' : 'monitor')}<span>${label}</span>${unavailable.has(key) ? '<small>Em breve</small>' : ''}</button>`).join(''); const windows = selected === 'windows'; return `<div class="view-header install-app-header"><div><h2><span class="install-app-title-icon">${icon('monitor')}</span>Instalar o app</h2><p>O app roda nas suas telas e exibe os conteúdos dos seus canais.</p></div></div><section class="install-app-tabs" role="tablist">${tabMarkup}</section><section class="panel install-app-card"><div class="panel-header"><div><h3>${windows ? 'Player Windows' : 'Android TV / Google TV'}</h3><small>${windows ? 'Aplicativo para Windows.' : 'Aplicativo para Android TV, Google TV e dispositivos compatíveis.'}</small></div><span class="badge badge-pending">${windows ? 'Versão disponível' : 'Recomendado'}</span></div><div class="install-app-body"><p>${windows ? 'O player abre em tela cheia, mantém a tela acesa e inicia junto com o Windows.' : 'Instale o aplicativo na sua tela e ative-o com o código exibido pelo player.'}</p><ol class="install-app-steps"><li><strong>${windows ? 'Baixe o instalador' : 'Abra a loja de aplicativos'}</strong><span>${windows ? 'Baixe a versão compatível com o computador.' : 'Pesquise pelo aplicativo quando o link estiver disponível.'}</span></li><li><strong>${windows ? 'Execute o instalador' : 'Instale e abra o app'}</strong><span>${windows ? 'O aplicativo será preparado para iniciar em tela cheia.' : 'O aplicativo ficará pronto para receber a configuração.'}</span></li><li><strong>Ative a tela</strong><span>O app mostrará um código de 6 caracteres para vincular a tela a um canal.</span></li></ol></div><div class="install-app-actions"><button class="btn btn-primary" type="button" disabled>${icon('download')}${windows ? 'Baixar para Windows' : 'Abrir na Google Play'}</button><button class="btn btn-secondary" type="button" disabled>${icon('link')}Copiar link</button></div></section>`; }
const baseRenderViewWithInstallApp = renderView;
async function loadInstallAppView(platform = 'android') {
  const selected = platform === 'windows' ? 'windows' : 'android';
  let html = installAppViewMarkup(selected);
  let loadError = null;
  const admin = state.user?.role === 'SUPER_ADMIN';
  if (admin && !state.organizationId) return companySelectionRequired();
  let published = null;
  if (selected === 'android') {
    try {
      const endpoint = admin ? `/api/admin/organizations/${encodeURIComponent(state.organizationId)}/install-app/android` : '/api/studio/install-app/android';
      published = (await request(endpoint)).build;
    } catch (error) { loadError = error; }
  }
  const currentBuild = published;
  const inProgress = null;
  const latestFailure = null;
  let defaultApk = null;
  if (selected === 'android' && !currentBuild && !loadError) {
    try { const info = await requestCached(admin ? '/api/admin/default-apk' : '/api/studio/default-apk'); if (info.available) defaultApk = info; }
    catch (_) { defaultApk = null; }
  }
  const apkPath = currentBuild ? (admin ? `/api/admin/organizations/${encodeURIComponent(state.organizationId)}/install-app/android/download` : '/api/studio/install-app/android/download') : defaultApk?.path || '';
  const status = selected === 'windows'
    ? '<span class="badge badge-pending">Indisponível</span>'
    : currentBuild ? '<span class="badge badge-active">APK atual pronto</span>'
      : defaultApk ? '<span class="badge badge-active">APK padrão pronto</span>'
      : inProgress ? '<span class="badge badge-pending">Build em andamento</span>'
        : '<span class="badge badge-pending">APK não disponível</span>';
  const notice = selected === 'windows'
    ? '<div class="install-app-notice"><strong>Player para Windows ainda não está disponível.</strong><span>Use o aplicativo Android em uma TV Box ou Android TV.</span></div>'
    : defaultApk
      ? `<div class="install-app-notice is-ready"><strong>APK padrão pronto para instalar.</strong><span>Na TV, digite este endereço no navegador ou no app de downloads: <b class="install-app-url">${escapeHtml(new URL(defaultApk.path, location.href).href)}</b></span></div>`
    : loadError
      ? `<div class="install-app-notice is-warning"><strong>Não foi possível consultar o APK desta empresa.</strong><span>${escapeHtml(loadError.detail || 'Verifique se a empresa tem acesso à configuração de aplicativo personalizado.')}</span></div>`
      : currentBuild
        ? `<div class="install-app-notice is-ready"><strong>Versão ${escapeHtml(currentBuild.version_name || 'atual')} pronta para instalar.</strong><span>${currentBuild.inherited ? 'Versão disponibilizada pela empresa principal.' : 'Baixe o APK desta empresa e instale na TV Box.'} Depois, abra o app para ativar a tela.</span></div>`
        : inProgress
          ? `<div class="install-app-notice"><strong>O APK está sendo preparado.</strong><span>${escapeHtml(inProgress.progress_phase || 'Aguarde a conclusão da compilação e atualize esta página.')}</span><button class="btn btn-secondary" type="button" data-action="install-app-refresh">Atualizar status</button></div>`
          : `<div class="install-app-notice ${latestFailure ? 'is-warning' : ''}"><strong>${latestFailure ? 'A última compilação não foi concluída.' : 'Ainda não há um APK pronto para esta empresa.'}</strong><span>${latestFailure ? escapeHtml(latestFailure.error_summary || 'Revise o aplicativo personalizado e gere uma nova versão.') : 'Configure o Aplicativo Personalizado da empresa e gere uma versão Android para disponibilizar o download.'}</span></div>`;
  const card = selected === 'windows'
    ? `<section class="panel install-app-card"><div class="panel-header"><div><h3>Player Windows</h3><small>Aplicativo para computadores Windows.</small></div>${status}</div><div class="install-app-body">${notice}</div></section>`
    : `<section class="panel install-app-card"><div class="panel-header"><div><h3>Android TV / Google TV</h3><small>Instalador Android gerado para o aplicativo da empresa.</small></div>${status}</div><div class="install-app-body">${notice}<ol class="install-app-steps"><li><strong>Instale o APK</strong><span>Transfira o arquivo para a TV Box e autorize a instalação quando solicitado.</span></li><li><strong>Abra o aplicativo</strong><span>A TV exibirá um código para vincular a tela à empresa.</span></li><li><strong>Ative a tela</strong><span>Conclua a ativação em Telas para começar a reproduzir a playlist.</span></li></ol></div>${apkPath ? `<div class="install-app-actions"><a class="btn btn-primary" href="${apkPath}">${icon('download')}Baixar APK</a><button class="btn btn-secondary" type="button" data-action="install-app-copy-link" data-url="${escapeHtml(apkPath)}" data-share-url="${currentBuild ? (admin ? `/api/admin/organizations/${encodeURIComponent(state.organizationId)}/install-app/android/share` : '/api/studio/install-app/android/share') : ''}">${icon('link')}Copiar link do APK</button></div>` : ''}</section>`;
  return html.replace(/<section class="panel install-app-card">[\s\S]*?<\/section>/, card);
}
async function renderInstallAppContent(platform = 'android') { const content = document.getElementById('content'); content.innerHTML = await loadInstallAppView(platform); translateRenderedUi(content); }
renderView = async function renderViewWithInstallApp() { if (state.view === 'install-app') { setHeader(); renderNav(); await renderInstallAppContent(window.__tecPlayInstallPlatform || 'android'); return; } return baseRenderViewWithInstallApp(); };
document.getElementById('content').addEventListener('click', async (event) => {
  const target = event.target.closest('[data-install-platform], [data-action="install-app-refresh"], [data-action="install-app-copy-link"]');
  if (!target) return;
  if (target.matches('[data-install-platform]')) {
    if (target.disabled) return;
    window.__tecPlayInstallPlatform = target.dataset.installPlatform;
    await renderInstallAppContent(window.__tecPlayInstallPlatform);
  } else if (target.dataset.action === 'install-app-refresh') {
    await renderInstallAppContent(window.__tecPlayInstallPlatform || 'android');
  } else {
    if (target.disabled) return;
    const original = target.copyOriginalHtml || target.innerHTML;
    target.copyOriginalHtml = original;
    clearTimeout(target.copyResetTimer);
    target.disabled = true;
    try {
      const share = target.dataset.shareUrl
        ? await request(target.dataset.shareUrl, { method: 'POST', body: '{}' })
        : null;
      const url = new URL(share?.url || share?.path || target.dataset.url, location.origin);
      if (share?.url) {
        if (url.protocol !== 'https:' || !/^\/d\/[A-Za-z0-9_-]{43}$/.test(url.pathname) || url.search || url.hash || url.username || url.password) throw new Error('Invalid share URL');
      } else if (url.origin !== location.origin) throw new Error('Invalid share origin');
      await navigator.clipboard.writeText(url.href);
      target.textContent = translateText('Copiado');
      target.setAttribute('aria-live', 'polite');
      clearTimeout(target.copyResetTimer);
      target.copyResetTimer = setTimeout(() => { target.innerHTML = original; delete target.copyOriginalHtml; }, 1000);
    } catch { target.innerHTML = original; delete target.copyOriginalHtml; toast('Não foi possível copiar o link neste navegador.', true); }
    finally { target.disabled = false; }
  }
});
async function openScreenActivationWizard(selectedOrgId = '', activationCode = '') {
  const admin = state.user?.role === 'SUPER_ADMIN';
  const orgId = selectedOrgId || (admin ? state.organizationId : '');
  if (admin && (!orgId || orgId === 'all')) {
    const { customers = [] } = await request('/api/admin/customers');
    openModal('Selecionar empresa', `<div class="field"><label>Empresa</label><select name="organizationId" required><option value="">Selecione uma empresa</option>${customers.map(c => `<option value="customer-${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('')}</select></div>`, 'Continuar', async (form) => {
      const selected = form.get('organizationId');
      if (!selected) throw new Error('Selecione uma empresa.');
      setTimeout(() => openScreenActivationWizard(selected).catch(error => toast(error.message, true)), 0);
    });
    return;
  }
  const base = admin ? `/api/organizations/${encodeURIComponent(orgId)}` : '/api/org';
  const [data, billing, playlistData] = await Promise.all([
    request(admin ? `${base}/licenses` : '/api/studio/licenses'),
    (admin ? Promise.resolve({ organization: { name: selectedOrgId ? '' : state.organizationName }, screen: { priceConfigured: false, checkoutEnabled: false } }) : request('/api/studio/billing/status')).catch((error) => {
      if (error.status !== 404) throw error;
      return { organization: { name: state.organizationName || state.user?.organizationName || '' }, screen: { priceConfigured: false, checkoutEnabled: false } };
    }),
    request(`${base}/playlists`).catch(() => ({ playlists: [] })),
  ]);
  const playlists = playlistData.playlists || [];
  const available = data.licenses.filter((license) => license.status === 'AVAILABLE').filter((license) => !license.expires_at || Date.parse(license.expires_at) > Date.now());
  const companyName = billing.organization?.name || state.organizationName || state.user?.organizationName || 'empresa atual';
  const billingMessage = billing.screen?.priceConfigured
    ? 'O pagamento será feito para esta tela durante a ativação.'
    : 'A cobrança será feita por tela nesta empresa. O preço e o provedor de pagamento ainda não foram configurados.';
  const availableMessage = available.length
    ? `<div class="screen-billing-availability"><strong>${available.length} tela${available.length === 1 ? '' : 's'} já contratada${available.length === 1 ? '' : 's'} ${available.length === 1 ? 'disponível' : 'disponíveis'}</strong><span>Esta ativação usará uma das telas disponíveis para ${escapeHtml(companyName)}.</span></div>`
    : `<div class="screen-billing-availability is-pending"><strong>Esta empresa ainda não tem telas contratadas disponíveis</strong><span>${escapeHtml(billingMessage)}</span><button type="button" class="btn btn-secondary" disabled>Pagamento online em preparação</button></div>`;
  openModal('Adicionar tela', `<div class="activation-wizard"><div class="activation-wizard-step is-active" data-activation-step="1"><p class="muted-copy">Abra o aplicativo na TV. O aplicativo mostrará um código de 6 números.</p><div class="field"><label>Código da tela</label><input name="activationCode" value="${escapeHtml(activationCode)}" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required placeholder="734921"></div><button type="button" class="btn btn-primary" data-activation-next>Continuar</button></div><div class="activation-wizard-step" data-activation-step="2" hidden><p class="muted-copy">A nova tela será adicionada diretamente à empresa selecionada.</p><div class="field"><label>Empresa</label><input value="${escapeHtml(companyName)}" readonly></div><div class="field"><label>Nome da tela</label><input name="terminalName" required placeholder="Recepção - TV 01"></div><div class="field"><label>Playlist da tela</label><select name="playlistId"><option value="">Escolher depois</option>${playlists.map((playlist) => `<option value="${escapeHtml(playlist.id)}" data-empty="${Number(playlist.item_count) ? '0' : '1'}">${escapeHtml(playlist.name)}${Number(playlist.item_count) ? '' : ' (vazia)'}</option>`).join('')}</select><small class="muted-copy" data-activation-playlist-warning hidden></small></div>${availableMessage}<input type="hidden" name="licenseId" value="${escapeHtml(available[0]?.id || '')}"><div class="activation-wizard-path"><span>App</span><b>→</b><span>Código</span><b>→</b><span>Empresa</span><b>→</b><strong>Tela</strong></div></div></div>`, 'Ativar tela', async (form) => {
    if (!available.length) throw new Error('Não foi possível concluir: configure o preço por tela e o provedor de pagamento para iniciar a cobrança.');
    const result = await request(admin ? `${base}/activate` : '/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: form.get('activationCode'), terminalName: form.get('terminalName'), licenseId: available[0].id }) });
    const playlistId = form.get('playlistId');
    if (playlistId) {
      try { await request(`${base}/terminals/${encodeURIComponent(result.activation.terminalId)}/playlist`, { method: 'PUT', body: JSON.stringify({ playlistId }) }); }
      catch (error) { toast(`Tela ativada, mas a playlist não foi vinculada: ${error.message}`, true); return; }
    }
    toast(playlistId ? 'Tela ativada com a playlist escolhida.' : 'Tela ativada. Escolha uma playlist para exibir conteúdo.');
  });
  const modal = document.querySelector('#activeModal');
  const submitButton = modal?.querySelector('button[type="submit"]');
  if (submitButton) { submitButton.disabled = true; submitButton.hidden = true; }
  modal?.querySelector('[name="activationCode"]')?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    modal.querySelector('[data-activation-next]')?.click();
  });
  modal?.querySelector('[name="playlistId"]')?.addEventListener('change', (event) => {
    const warning = modal.querySelector('[data-activation-playlist-warning]');
    const empty = event.target.selectedOptions[0]?.dataset.empty === '1';
    warning.hidden = !empty;
    warning.textContent = empty ? 'Esta playlist está vazia: a tela ficará sem conteúdo até você enviar arquivos.' : '';
  });
  modal?.querySelector('[data-activation-next]')?.addEventListener('click', () => {
    const code = modal.querySelector('[name="activationCode"]');
    if (!code.reportValidity()) return;
    modal.querySelector('[data-activation-step="1"]').hidden = true;
    modal.querySelector('[data-activation-step="2"]').hidden = false;
    if (submitButton) {
      submitButton.hidden = false;
      submitButton.disabled = !available.length;
      submitButton.textContent = available.length ? 'Ativar tela' : 'Pagamento indisponível';
    }
    modal.querySelector('[data-activation-step="2"] input[name="terminalName"]')?.focus();
  });
}
const baseLoadTerminalsWithScreenActivation = loadTerminals;
loadTerminals = async function loadTerminalsWithScreenActivation() { return baseLoadTerminalsWithScreenActivation(); };
document.getElementById('content').addEventListener('click', (event) => { if (event.target.closest('[data-action="activate-screen"]')) openScreenActivationWizard().catch((error) => toast(error.message, true)); });
const baseLoadOrganizationsWithCompanyCards = loadOrganizations;
loadOrganizations = async function loadOrganizationsWithCompanyCards() {
  const data = state.user?.role === 'SUPER_ADMIN' ? await requestCached('/api/admin/customers') : await requestCached('/api/org/children');
  const current = state.user?.role === 'SUPER_ADMIN' ? null : { ...(data.summary || {}), id: state.user?.organizationRootId || state.user?.organizationId || '', name: state.user?.organizationRootName || state.user?.organizationName || 'Minha empresa', status: 'ACTIVE', current: true };
  const listed = data.organizations || data.customers || [];
  const normalized = state.user?.role === 'SUPER_ADMIN'
    ? listed.map((organization) => ({ ...organization, id: String(organization.id || '').startsWith('customer-') ? organization.id : `customer-${organization.id}` }))
    : listed;
  const organizations = [ ...(current ? [current] : []), ...normalized ];
  if (state.user?.role !== 'SUPER_ADMIN' && current?.id) organizationChildrenCache.set(current.id, listed);
  const cardOrganizations = state.user?.role === 'SUPER_ADMIN' ? await Promise.all(organizations.map(async (organization) => { const children = (await request(`/api/admin/organizations/${encodeURIComponent(organization.id)}/children`)).organizations || []; organizationChildrenCache.set(organization.id, children); return { ...organization, companyCount: children.length + 1 }; })) : organizations;
  const isSuperAdmin = state.user?.role === 'SUPER_ADMIN';
  const canCreateCompany = isSuperAdmin || (state.user?.role === 'TENANT_ADMIN' && state.user?.organizationRole === 'ADMIN');
  const pickerTitle = isSuperAdmin ? 'Escolha uma empresa' : 'Escolha uma empresa';
  const pickerAction = isSuperAdmin ? 'Selecionar empresa' : 'Selecionar empresa';
  const createAction = isSuperAdmin ? 'new-customer' : 'new-organization';
  const createLabel = isSuperAdmin ? 'Nova empresa' : 'Nova empresa';
  const createCard = canCreateCompany ? `<button type="button" class="linked-company-create-card" data-action="${createAction}"><span class="linked-company-create-icon">${icon('plus')}</span><strong>${createLabel}</strong><small>Cadastre uma empresa para organizar usuários e telas.</small></button>` : '';
  preloadCompanyAvatars(cardOrganizations);
  const cards = sortCompanyFavorites(cardOrganizations).map((organization) => {
    const rawName = organization.name || 'Empresa';
    const name = escapeHtml(rawName);
    const initial = escapeHtml(rawName.trim().charAt(0).toUpperCase());
    const status = String(organization.status || 'ACTIVE').toUpperCase();
    const totalTerminals = Number(organization.total_terminals ?? organization.terminal_count ?? 0);
    const activeTerminals = Math.min(totalTerminals, Number(organization.online_terminals ?? organization.active_terminals ?? 0));
    const inactiveTerminals = Math.max(0, totalTerminals - activeTerminals);
    const statusLabel = status === 'ACTIVE' ? 'Ativa' : status === 'SUSPENDED' ? 'Suspensa' : 'Cancelada';
    return `<article class="linked-company-card" data-company-card data-company-id="${escapeHtml(organization.id)}" data-company-name="${escapeHtml(rawName)}" data-status="${escapeHtml(status)}" data-name="${escapeHtml(rawName.toLowerCase())}"><div class="linked-company-cover">${companyFavoriteButton(organization.id)}<span class="linked-company-badge">${organization.current ? 'Empresa principal' : 'Empresa vinculada'}</span>${isSuperAdmin ? `<span class="linked-company-badge">${organization.companyCount || 1} ${organization.companyCount === 1 ? 'empresa' : 'empresas'}</span>` : ''}</div><div class="linked-company-body">${companyAvatarMarkup(organization, 'linked-company-avatar')}<h3>${name}</h3><p class="linked-company-country">Brasil</p><div class="linked-company-meta"><span class="linked-company-status ${status === 'ACTIVE' ? 'is-active' : 'is-inactive'}">${statusLabel}</span></div><div class="linked-company-terminal-summary" aria-label="${activeTerminals} telas ativas e ${inactiveTerminals} telas inativas"><span class="linked-company-terminal-count is-active" title="Telas ativas"><i aria-hidden="true"></i><span>${activeTerminals}</span></span><span class="linked-company-terminal-count is-inactive" title="Telas inativas"><i aria-hidden="true"></i><span>${inactiveTerminals}</span></span></div><div class="linked-company-actions"><button type="button" class="btn btn-secondary" data-action="organization-detail" data-id="${escapeHtml(organization.id || '')}" data-name="${name}">${pickerAction}</button></div></div></article>`;
  }).join('');
  return `<div class="linked-companies-page"><div class="view-header"><div><h2>${pickerTitle}</h2><p>Selecione a empresa que você quer administrar nesta sessão.</p></div></div><div class="linked-companies-toolbar"><input type="search" placeholder="Buscar empresa" aria-label="Buscar empresa" data-organization-search><select aria-label="Filtrar empresas por status" data-organization-status-filter><option value="ALL">Todas as empresas</option><option value="ACTIVE">Ativas</option><option value="SUSPENDED">Suspensas</option><option value="CANCELLED">Canceladas</option></select><button type="button" class="btn btn-ghost" data-action="refresh-organizations" title="Atualizar empresas">↻</button></div><div class="linked-companies-grid">${createCard}${cards}</div></div>`;
};

const baseLoadOrganizationsWithCompanyActions = loadOrganizations;
loadOrganizations = async function loadOrganizationsWithCompanyActions() {
  return baseLoadOrganizationsWithCompanyActions();
};
function filterOrganizationCards() { const query = document.querySelector('[data-organization-search]')?.value.trim().toLowerCase() || ''; const status = document.querySelector('[data-organization-status-filter]')?.value || 'ALL'; document.querySelectorAll('[data-company-card]').forEach((card) => { card.hidden = (query && !card.dataset.name.includes(query)) || (status !== 'ALL' && card.dataset.status !== status); }); }
document.getElementById('content')?.addEventListener('input', (event) => { if (event.target.closest('[data-organization-search]')) filterOrganizationCards(); });
document.getElementById('content')?.addEventListener('change', (event) => { if (event.target.closest('[data-organization-status-filter]')) filterOrganizationCards(); });
document.getElementById('content')?.addEventListener('click', (event) => { if (event.target.closest('[data-action="refresh-organizations"]')) { void renderView(); } });
document.addEventListener('click', (event) => { const toggle = event.target.closest('[data-action="toggle-sidebar"]'); if (!toggle) return; const shell = document.getElementById('appShell'); if (!shell) return; const collapsed = shell.classList.toggle('sidebar-collapsed'); if (collapsed) { const search = document.querySelector('[data-sidebar-search]'); if (search) search.value = ''; } setSidebarFlyoutOpenKey(); if (!window.matchMedia('(max-width: 700px)').matches) localStorage.setItem('tecplay-sidebar-collapsed', collapsed ? '1' : '0'); toggle.setAttribute('aria-label', collapsed ? 'Expandir menu' : 'Recolher menu'); toggle.title = collapsed ? 'Expandir menu' : 'Recolher menu'; renderNav(); });
if (localStorage.getItem('tecplay-sidebar-collapsed') === '1') document.getElementById('appShell')?.classList.add('sidebar-collapsed');
if (window.matchMedia?.('(max-width: 700px)').matches) document.getElementById('appShell')?.classList.add('sidebar-collapsed');
function isTenantAccountRootScope() {
  const user = state.user;
  const rootId = String(user?.organizationRootId || user?.organizationId || '');
  return user?.role === 'TENANT_ADMIN'
    && user?.organizationRole === 'ADMIN'
    && Boolean(rootId)
    && String(user.organizationId || '') === rootId
    && !state.organizationId;
}
function shouldUseCompanyPickerShell() {
  return (state.view === 'organizations' && !state.organizationId)
    || (state.organizationTab === 'children' && Boolean(state.organizationId))
    || (state.view === 'store' && isTenantAccountRootScope());
}

// Filter configured forecasts as the user types.
let weatherSearchTimer;
document.getElementById('content').addEventListener('input', (event) => {
  const input = event.target.closest('[data-weather-search]');
  const root = input?.closest('[data-techplay-module-view]');
  if (!root) return;
  root.dataset.weatherSearch = input.value.trim();
  clearTimeout(weatherSearchTimer);
  weatherSearchTimer = setTimeout(() => {
    if (!root.isConnected) return;
    root.dataset.techplayHydration = '';
    void hydrateWeatherModule(root);
  }, 180);
});

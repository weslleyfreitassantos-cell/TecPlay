// Local, silent playback simulation shared by the thumbnail and enlarged view.
// Playback reports are recorded at the end of an item and provide a time anchor.
const terminalSimulationRecords = new Map();
const terminalSimulationPrograms = new Map();
function terminalSimulationScheduled(item, terminalId, now = new Date()) {
  const rule = item.schedule;
  if (!rule || rule.enabled === false) return true;
  if (rule.terminalIds?.length && !rule.terminalIds.includes(terminalId)) return false;
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(now).map(part => [part.type, part.value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`, time = `${parts.hour}:${parts.minute}`;
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const day = days.indexOf(parts.weekday);
  if (rule.startDate && date < rule.startDate || rule.endDate && date > rule.endDate) return false;
  const names = [String(day), days[day]?.toLowerCase()];
  if (rule.days?.length && !rule.days.some(value => names.includes(String(value).toLowerCase()))) return false;
  const hours = rule.daySchedules?.[names[0]] || rule.daySchedules?.[names[1]] || rule;
  return (!hours.startTime || time >= hours.startTime) && (!hours.endTime || time < hours.endTime);
}
function terminalSimulationPosition(items, anchor, now = Date.now()) {
  if (!items.length) return null;
  const durations = items.map(item => {
    const configured = Number(item.duration_seconds);
    const natural = Number(item.natural_duration);
    return configured > 0 ? configured * 1000 : natural > 0 ? natural * 1000 : 10000;
  });
  const total = durations.reduce((a, b) => a + b, 0);
  const ended = Date.parse(anchor?.endedAt || '');
  const previous = items.findIndex(item => item.id === anchor?.itemId);
  const first = previous >= 0 && Number.isFinite(ended) ? (previous + 1) % items.length : 0;
  let offset = Number.isFinite(ended) && previous >= 0
    ? Math.max(0, now - ended) % total : ((now % total) + total) % total;
  for (let step = 0; step < items.length; step++) {
    const index = (first + step) % items.length;
    if (offset < durations[index]) return { item: items[index], offset: offset / 1000, duration: durations[index] / 1000 };
    offset -= durations[index];
  }
  return { item: items[first], offset: 0, duration: durations[first] / 1000 };
}
function terminalSimulationAnchor(value) {
  try { return typeof value === 'string' ? JSON.parse(value) : value || null; } catch (_) { return null; }
}
function terminalSimulationRemember(terminal) {
  const old = terminalSimulationRecords.get(terminal.id) || {};
  terminalSimulationRecords.set(terminal.id, { ...old, ...terminal });
}
function terminalSimulationBase(terminal) {
  return state.user?.role === 'SUPER_ADMIN' && terminal.organization_id
    ? `/api/organizations/${encodeURIComponent(terminal.organization_id)}` : '/api/org';
}
async function terminalSimulationProgram(terminal) {
  if (!terminal.playlist_id) return null;
  const base = terminalSimulationBase(terminal);
  const key = `${state.user?.id || ''}:${base}:${terminal.playlist_id}`;
  let entry = terminalSimulationPrograms.get(key);
  if (!entry || Date.now() - entry.at > 60000) {
    entry = { at: Date.now(), promise: request(`${base}/playlists/${encodeURIComponent(terminal.playlist_id)}`, { cache: 'no-store' })
      .then(result => result.playlist || null).catch(() => {
        if (terminalSimulationPrograms.get(key) === entry) terminalSimulationPrograms.delete(key);
        return null;
      }) };
    terminalSimulationPrograms.set(key, entry);
    if (terminalSimulationPrograms.size > 100) terminalSimulationPrograms.delete(terminalSimulationPrograms.keys().next().value);
  }
  return entry.promise;
}
function terminalSimulationStage(id) {
  return `<span class="terminal-simulation-stage" data-terminal-simulation="${escapeHtml(id)}"><span class="terminal-simulation-placeholder">${icon('terminals')}</span></span>`;
}
const originalTerminalPreview = terminalPreview;
terminalPreview = function animatedTerminalPreview(terminal) {
  if (terminal.status === 'INACTIVE') return originalTerminalPreview(terminal);
  terminalSimulationRemember(terminal);
  return `<div class="terminal-preview"><button type="button" class="terminal-preview-screen is-clickable has-content" data-action="terminal-simulation" data-terminal-id="${escapeHtml(terminal.id)}" aria-label="${escapeHtml(terminal.name || '')}">${terminalSimulationStage(terminal.id)}<span class="terminal-preview-zoom" aria-hidden="true">${icon('eye')}</span></button></div>`;
};
refreshTerminalCapture = function refreshTerminalSimulation(row, terminal) {
  terminalSimulationRemember(terminal);
};
const terminalSimulationStages = new WeakMap();
async function terminalSimulationRender(stage) {
  const terminal = terminalSimulationRecords.get(stage.dataset.terminalSimulation);
  if (!terminal || !stage.isConnected) return;
  const token = `${terminal.playlist_id || ''}:${state.user?.id || ''}`;
  let view = terminalSimulationStages.get(stage);
  if (!view || view.token !== token) {
    view = { token, zones: new Map(), playlist: null };
    terminalSimulationStages.set(stage, view);
    stage.innerHTML = `<span class="terminal-simulation-placeholder">${icon('terminals')}</span>`;
  }
  if (terminal.screen_power_state === 'OFF') {
    if (!view.off) {
      stage.innerHTML = `<span class="terminal-simulation-off">${escapeHtml(translateText('Monitor desligado'))}</span>`;
      view.off = true;
      view.zones.clear();
    }
    return;
  }
  if (view.off) { terminalSimulationStages.delete(stage); return terminalSimulationRender(stage); }
  const playlist = await terminalSimulationProgram(terminal);
  if (!stage.isConnected || terminalSimulationStages.get(stage) !== view ||
      terminalSimulationRecords.get(terminal.id)?.playlist_id !== terminal.playlist_id || !playlist) return;
  const config = playlist.frame?.config || {};
  const zones = Array.isArray(config.zones) && config.zones.length ? config.zones :
    [{ id: 'main', x: 0, y: 0, width: 100, height: 100 }];
  const signature = JSON.stringify([zones, config.footer, playlist.items?.map(i => [i.id, i.media_asset_id, i.duration_seconds, i.zone_id, i.natural_duration]), playlist.zone_fit, playlist.zone_positions]);
  if (view.signature !== signature) {
    stage.replaceChildren();
    view.zones.clear();
    stage.classList.toggle('is-portrait', config.orientation === 'portrait');
    for (const zone of zones) {
      const slot = document.createElement('span');
      slot.className = 'terminal-simulation-zone';
      Object.assign(slot.style, { left: `${Number(zone.x) || 0}%`, top: `${Number(zone.y) || 0}%`,
        width: `${Number(zone.width) || 100}%`, height: `${Number(zone.height) || 100}%` });
      stage.append(slot);
      if (zone.id === 'footer' && config.footer?.enabled && typeof footerTvBarMarkup === 'function') {
        const base = terminalSimulationBase(terminal);
        const logoThumbUrl = config.footer.logoAssetId ? tabUrl(`${base}/media/${encodeURIComponent(config.footer.logoAssetId)}/file`) : '';
        slot.innerHTML = `<span class="tvbar-frame terminal-preview-mini-tvbar">${footerTvBarMarkup({ ...config.footer, logoThumbUrl })}</span>`;
      } else view.zones.set(zone.id, { slot, itemId: null });
    }
    view.signature = signature;
  }
  const anchor = terminalSimulationAnchor(terminal.preview_playback);
  const base = terminalSimulationBase(terminal);
  for (const [zoneId, zone] of view.zones) {
    const items = (playlist.items || []).filter(item => ['IMAGE', 'VIDEO'].includes(item.media_type) &&
      (item.zone_id || 'main') === zoneId && terminalSimulationScheduled(item, terminal.id));
    const position = terminalSimulationPosition(items, anchor?.zoneId === zoneId ? anchor : null);
    if (!position) {
      if (zone.itemId) { zone.slot.replaceChildren(); zone.itemId = null; }
      continue;
    }
    const item = position.item;
    if (zone.itemId !== item.id) {
      const media = document.createElement(item.media_type === 'VIDEO' ? 'video' : 'img');
      media.src = tabUrl(`${base}/media/${encodeURIComponent(item.media_asset_id)}/file`);
      if (media.tagName === 'VIDEO') {
        media.muted = true; media.defaultMuted = true; media.autoplay = true; media.playsInline = true;
        media.addEventListener('loadedmetadata', () => {
          if (Number.isFinite(media.duration) && media.duration > 0) media.currentTime = position.offset % media.duration;
        }, { once: true });
      } else media.alt = '';
      const fit = playlist.zone_fit?.[zoneId] || 'contain';
      const framing = playlist.zone_positions?.[zoneId] || { x: 50, y: 50 };
      media.style.objectFit = ({ fill: 'cover', contain: 'contain', stretch: 'fill' })[fit] || 'contain';
      media.style.objectPosition = `${Number(framing.x) || 0}% ${Number(framing.y) || 0}%`;
      zone.slot.replaceChildren(media);
      zone.itemId = item.id;
    }
  }
}
function terminalSimulationTick() {
  if (document.hidden) return;
  document.querySelectorAll('[data-terminal-simulation]').forEach(stage => { void terminalSimulationRender(stage); });
}
document.addEventListener('click', event => {
  const button = event.target.closest('[data-action="terminal-simulation"]');
  if (!button) return;
  event.preventDefault();
  const terminal = terminalSimulationRecords.get(button.dataset.terminalId);
  if (!terminal) return;
  infoModal(terminal.name || '', `<div class="terminal-simulation-expanded">${terminalSimulationStage(terminal.id)}</div>`, 'terminal-simulation-modal');
  terminalSimulationTick();
}, true);
window.setInterval(terminalSimulationTick, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) terminalSimulationTick(); });
new MutationObserver(records => {
  if (records.some(record => [...record.addedNodes].some(node => node.nodeType === 1 &&
      (node.matches?.('[data-terminal-simulation]') || node.querySelector?.('[data-terminal-simulation]'))))) terminalSimulationTick();
}).observe(document.getElementById('content'), { childList: true, subtree: true });

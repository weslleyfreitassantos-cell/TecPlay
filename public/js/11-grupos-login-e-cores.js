// Grupos de telas: publicar uma playlist em várias TVs de uma vez.
function terminalGroupsMarkup(groups, terminals) {
  const names = Object.fromEntries(terminals.map((terminal) => [terminal.id, terminal.name]));
  const rows = groups.map((group) => {
    const screens = group.terminal_ids.map((terminalId) => names[terminalId]).filter(Boolean);
    return `<div class="terminal-group-row"><div class="terminal-group-info"><strong>${escapeHtml(group.name)}</strong><span>${countLabel(screens.length, 'tela', 'telas')}${screens.length ? `: ${escapeHtml(screens.join(', '))}` : ''}</span></div><span class="terminal-group-playlist">${escapeHtml(group.playlist_name || 'Sem playlist do grupo')}</span><div class="actions"><button class="btn btn-ghost" type="button" data-action="terminal-group-edit" data-id="${escapeHtml(group.id)}">${icon('edit')}<span>Editar</span></button><button class="btn btn-ghost" type="button" data-action="terminal-group-delete" data-id="${escapeHtml(group.id)}">${icon('trash')}<span>Excluir</span></button></div></div>`;
  }).join('');
  return `<section class="panel terminal-groups-panel"><div class="panel-header"><div><h3>Grupos de telas</h3><small>Publique uma playlist em várias TVs de uma vez.</small></div><button class="btn btn-secondary" type="button" data-action="terminal-group-new">${icon('plus')}<span>Novo grupo</span></button></div>${rows || '<div class="empty"><strong>Nenhum grupo ainda.</strong>Crie um grupo para trocar o conteúdo de várias telas em um clique.</div>'}</section>`;
}
const loadTerminalsBeforeGroups = loadTerminals;
loadTerminals = async function loadTerminalsWithGroups() {
  const html = await loadTerminalsBeforeGroups();
  if (state.user.role === 'SUPER_ADMIN') return html;
  try {
    const [terminals, groups] = await Promise.all([requestCached('/api/studio/terminals'), requestCached('/api/org/terminal-groups')]);
    if (!terminals.terminals?.length && !groups.groups.length) return html;
    return html + terminalGroupsMarkup(groups.groups, terminals.terminals || []);
  } catch (error) {
    console.warn('[TecPlay] Grupos de telas indisponíveis.', error);
    return html;
  }
};
async function refreshTerminalGroups() {
  clearPreloadedRequestCache();
  await renderView();
}
async function openTerminalGroupEditor(groupId = null) {
  clearPreloadedRequestCache();
  const [terminalData, groupData, playlistData] = await Promise.all([request('/api/studio/terminals'), request('/api/org/terminal-groups'), request('/api/org/playlists')]);
  const group = groupData.groups.find((entry) => entry.id === groupId) || { name: '', terminal_ids: [], playlist_id: '' };
  const screens = (terminalData.terminals || []).filter((terminal) => terminal.status !== 'INACTIVE');
  const groupOf = (terminalId) => groupData.groups.find((entry) => entry.id !== groupId && entry.terminal_ids.includes(terminalId));
  const checks = screens.map((terminal) => {
    const other = groupOf(terminal.id);
    return `<label class="terminal-group-screen"><input type="checkbox" name="terminalIds" value="${escapeHtml(terminal.id)}" ${group.terminal_ids.includes(terminal.id) ? 'checked' : ''}><span>${escapeHtml(terminal.name)}${other ? ` <small>(sai do grupo ${escapeHtml(other.name)})</small>` : ''}</span></label>`;
  }).join('') || '<p class="muted-copy">Adicione uma tela para colocá-la no grupo.</p>';
  const options = ['<option value="">Manter o que cada tela já exibe</option>', ...(playlistData.playlists || []).map((playlist) => `<option value="${escapeHtml(playlist.id)}" ${playlist.id === group.playlist_id ? 'selected' : ''}>${escapeHtml(playlist.name)}</option>`)].join('');
  openModal(groupId ? 'Editar grupo' : 'Novo grupo', `<div class="field"><label>Nome do grupo</label><input name="name" maxlength="80" required value="${escapeHtml(group.name)}" placeholder="Lojas do Centro"></div><div class="field"><label>Telas</label><div class="terminal-group-screens">${checks}</div></div><div class="field"><label>Playlist do grupo</label><select name="playlistId">${options}</select></div>`, 'Salvar grupo', async (form) => {
    try {
      const body = { name: form.get('name'), terminalIds: form.getAll('terminalIds'), playlistId: form.get('playlistId') || null };
      await request(groupId ? `/api/org/terminal-groups/${encodeURIComponent(groupId)}` : '/api/org/terminal-groups', { method: groupId ? 'PUT' : 'POST', body: JSON.stringify(body) });
      toast(body.playlistId ? 'Grupo salvo e playlist publicada nas telas.' : 'Grupo salvo.');
      await refreshTerminalGroups();
    } catch (error) { toast(error.message, true); return false; }
  });
}
document.getElementById('content').addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-action^="terminal-group-"]');
  if (!trigger) return;
  event.preventDefault();
  if (trigger.dataset.action === 'terminal-group-delete') {
    openModal('Excluir grupo', '<p>As telas continuam exibindo o que está passando agora.</p>', 'Excluir grupo', async () => {
      try {
        await request(`/api/org/terminal-groups/${encodeURIComponent(trigger.dataset.id)}`, { method: 'DELETE' });
        toast('Grupo excluído.');
        await refreshTerminalGroups();
      } catch (error) { toast(error.message, true); return false; }
    }, 'btn-danger');
    return;
  }
  openTerminalGroupEditor(trigger.dataset.action === 'terminal-group-edit' ? trigger.dataset.id : null).catch((error) => toast(error.message, true));
});

// Logos e ajustes do login ficam juntos na identidade visual.
let brandingTab = 'identity';
const BRANDING_TABS = [['identity', 'Identidade visual', '.studio-branding-card'], ['colors', 'Cores do sistema', '.system-internal-color-card']];
function syncBrandingTabs() {
  const content = document.getElementById('content');
  if (!content.querySelector('.studio-branding-card')) {
    delete content.dataset.brandTab;
    return;
  }
  const available = BRANDING_TABS.filter(([, , selector]) => content.querySelector(selector));
  if (!available.some(([key]) => key === brandingTab)) brandingTab = available[0][0];
  if (content.dataset.brandTab !== brandingTab) content.dataset.brandTab = brandingTab;
  if (content.querySelector('.branding-tabs')) return;
  const tabs = document.createElement('nav');
  tabs.className = 'branding-tabs';
  tabs.setAttribute('role', 'tablist');
  tabs.innerHTML = available.map(([key, label]) => `<button type="button" role="tab" data-brand-tab-button="${key}" aria-selected="${key === brandingTab}">${translateText(label)}</button>`).join('');
  const anchor = content.querySelector(':scope > .tenant-branding-inheritance') || content.querySelector(':scope > .wl-intro') || content.querySelector(':scope > .view-header');
  anchor.after(tabs);
}
new MutationObserver(syncBrandingTabs).observe(document.getElementById('content'), { childList: true });
document.getElementById('content').addEventListener('click', (event) => {
  const button = event.target.closest('[data-brand-tab-button]');
  if (!button) return;
  brandingTab = button.dataset.brandTabButton;
  button.parentElement.querySelectorAll('button').forEach((entry) => entry.setAttribute('aria-selected', String(entry === button)));
  document.getElementById('content').dataset.brandTab = brandingTab;
});

// Cada área da tela dividida: o usuário escolhe como o conteúdo ocupa o espaço.
const ZONE_FIT_OPTIONS = [['fill', 'Preencher a área (corta as bordas)'], ['contain', 'Ajustar automaticamente (mostrar inteiro)'], ['stretch', 'Esticar para caber (pode distorcer)']];
let zoneFitLoad = { id: null, promise: null };
function syncZoneFitSelects() {
  const editor = document.querySelector('[data-playlist-editor]');
  if (!editor) return;
  const headings = [...editor.querySelectorAll('.playlist-region-panel[data-zone-id] > .playlist-region-panel-heading')].filter((heading) => !heading.querySelector('.zone-fit'));
  if (!headings.length) return;
  const playlistId = editor.dataset.playlistId;
  const url = `${playlistBase(editor.dataset.orgId)}/playlists/${encodeURIComponent(playlistId)}`;
  headings.forEach((heading) => {
    const zoneId = heading.parentElement.dataset.zoneId;
    const label = document.createElement('label');
    label.className = 'zone-fit';
    label.innerHTML = `<span>Como exibir nesta área</span><select data-zone-fit="${escapeHtml(zoneId)}" disabled>${ZONE_FIT_OPTIONS.map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}</select>`;
    heading.append(label);
  });
  if (zoneFitLoad.id !== playlistId) zoneFitLoad = { id: playlistId, promise: request(url) };
  zoneFitLoad.promise.then(({ playlist }) => {
    addZoneMaps(editor, playlist);
    editor.querySelectorAll('[data-zone-fit]').forEach((select) => {
      if (select.disabled) { select.value = playlist.zone_fit?.[select.dataset.zoneFit] || 'contain'; select.disabled = false; }
    });
    syncZoneFraming(editor, playlist);
  }).catch((error) => { zoneFitLoad = { id: null, promise: null }; toast(error.message, true); });
}

Object.assign(LANGUAGE_TRANSLATIONS.en, {
  'Ajustar automaticamente (mostrar inteiro)': 'Auto fit (show entire media)', 'Esquerda': 'Left', 'Direita': 'Right', 'Não foi possível carregar a prévia.': 'Could not load the preview.',
  'Enquadramento da área': 'Area framing', 'Arraste a mídia na prévia ou ajuste a posição.': 'Drag the media in the preview or adjust its position.',
  'Topo': 'Top', 'Centro': 'Center', 'Base': 'Bottom', 'Horizontal': 'Horizontal', 'Vertical': 'Vertical',
  'Salvar enquadramento': 'Save framing', 'Enquadramento salvo.': 'Framing saved.',
  'Adicione uma imagem ou vídeo para visualizar.': 'Add an image or video to preview.',
  'Como exibir nesta área': 'Display in this area', 'Preencher a área (corta as bordas)': 'Fill area (crops edges)',
  'Mostrar inteiro (pode sobrar faixa)': 'Show entire media (may leave bars)', 'Esticar para caber (pode distorcer)': 'Stretch to fit (may distort)'
});
Object.assign(LANGUAGE_TRANSLATIONS.es, {
  'Ajustar automaticamente (mostrar inteiro)': 'Ajustar automáticamente (mostrar completo)', 'Esquerda': 'Izquierda', 'Direita': 'Derecha', 'Não foi possível carregar a prévia.': 'No se pudo cargar la vista previa.',
  'Enquadramento da área': 'Encuadre del área', 'Arraste a mídia na prévia ou ajuste a posição.': 'Arrastre el contenido en la vista previa o ajuste su posición.',
  'Topo': 'Arriba', 'Centro': 'Centro', 'Base': 'Abajo', 'Horizontal': 'Horizontal', 'Vertical': 'Vertical',
  'Salvar enquadramento': 'Guardar encuadre', 'Enquadramento salvo.': 'Encuadre guardado.',
  'Adicione uma imagem ou vídeo para visualizar.': 'Añada una imagen o vídeo para previsualizar.',
  'Como exibir nesta área': 'Mostrar en esta área', 'Preencher a área (corta as bordas)': 'Rellenar el área (recorta los bordes)',
  'Mostrar inteiro (pode sobrar faixa)': 'Mostrar completo (puede dejar bandas)', 'Esticar para caber (pode distorcer)': 'Estirar para ajustar (puede distorsionar)'
});
// Rascunhos de enquadramento pertencem ao editor aberto e só são enviados ao salvar.
const zoneFramingDrafts = new WeakMap();
function getZoneFramingDrafts(editor) {
  if (!zoneFramingDrafts.has(editor)) zoneFramingDrafts.set(editor, new Map());
  return zoneFramingDrafts.get(editor);
}

// Enquadramento salvo por área e usado também pelo aplicativo Android.
// Keep the original media visible and fill unused space with a softened copy.
function syncFramingBackdrop(media, fit) {
  const parent = media?.parentElement;
  if (!parent) return;
  let backdrop = parent.querySelector(':scope > .media-framing-backdrop');
  if (fit !== 'contain') {
    backdrop?.remove();
    media.classList.remove('framing-foreground');
    return;
  }
  media.classList.add('framing-foreground');
  if (backdrop) return;
  backdrop = document.createElement('span');
  backdrop.className = 'media-framing-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');
  const copy = media.cloneNode(false);
  copy.removeAttribute('id');
  copy.alt = '';
  if (copy.tagName === 'VIDEO') {
    copy.muted = true;
    copy.playsInline = true;
    copy.loop = true;
    copy.autoplay = !media.paused;
    const sync = () => {
      if (!copy.isConnected) return;
      if (Math.abs(copy.currentTime - media.currentTime) > 0.3) copy.currentTime = media.currentTime;
      if (media.paused) copy.pause();
      else copy.play().catch(() => {});
    };
    copy.addEventListener('loadedmetadata', sync);
    ['play', 'pause', 'seeking', 'timeupdate'].forEach(type => media.addEventListener(type, sync));
  }
  backdrop.append(copy);
  parent.insertBefore(backdrop, media);
}
function syncZoneFraming(editor, playlist) {
  editor.querySelectorAll('.playlist-region-panel[data-zone-id] > .playlist-region-panel-heading').forEach((heading) => {
    if (heading.querySelector('.zone-framing')) return;
    const id = heading.parentElement.dataset.zoneId;
    const select = heading.querySelector('[data-zone-fit]');
    if (!select) return;
    const drafts = getZoneFramingDrafts(editor);
    if (!drafts.has(id)) drafts.set(id, {
      fit: playlist.zone_fit?.[id] || 'contain',
      position: { ...(playlist.zone_positions?.[id] || { x: 50, y: 50 }) }
    });
    const draft = drafts.get(id);
    const position = draft.position;
    select.value = draft.fit;
    let saved = JSON.stringify(draft);
    const panel = document.createElement('div');
    panel.className = 'zone-framing';
    panel.innerHTML = `<details><summary>Enquadramento da área</summary><div class="zone-framing-body">
      <div class="zone-framing-preview" aria-label="Prévia do enquadramento"></div>
      <div class="zone-framing-controls"><span>Arraste a mídia na prévia ou ajuste a posição.</span>
      <div class="zone-framing-presets"><button type="button" data-pos="left" aria-label="Esquerda">←</button><button type="button" data-pos="top" aria-label="Topo">↑</button><button type="button" data-pos="center">Centro</button><button type="button" data-pos="bottom" aria-label="Base">↓</button><button type="button" data-pos="right" aria-label="Direita">→</button></div>
      <label>Horizontal <input type="range" min="0" max="100" data-axis="x"><output data-axis-value="x"></output></label>
      <label>Vertical <input type="range" min="0" max="100" data-axis="y"><output data-axis-value="y"></output></label>
      <button type="button" class="btn btn-primary" data-save-position>Salvar enquadramento</button></div></div></details>`;
    heading.append(panel);
    const preview = panel.querySelector('.zone-framing-preview');
    const zone = (playlist.frame?.config?.zones || []).find((z) => z.id === id);
    if (zone) {
      const portrait = playlist.frame?.config?.orientation === 'portrait';
      const ratio = (portrait ? 9 / 16 : 16 / 9) * (Number(zone.width) || 100) / (Number(zone.height) || 100);
      preview.style.aspectRatio = String(ratio);
      preview.style.setProperty('--zone-preview-ratio', String(ratio));
    }
    let referenceKey = '';
    const refreshReference = () => {
      const list = heading.parentElement.querySelector('[data-playlist-items]');
      const reference = firstZoneFramingReference(list);
      const key = reference ? JSON.stringify([reference.type, reference.url]) : '';
      if (key === referenceKey && preview.childNodes.length) return;
      referenceKey = key;
      preview.replaceChildren();
      if (!reference) {
        preview.textContent = translateText('Adicione uma imagem ou vídeo para visualizar.');
        return;
      }
      const media = document.createElement(reference.type === 'VIDEO' ? 'video' : 'img');
      if (media.tagName === 'VIDEO') { media.muted = true; media.preload = 'auto'; media.playsInline = true; }
      else media.alt = reference.name || '';
      media.draggable = false;
      media.addEventListener('error', () => {
        if (media.parentElement === preview) preview.textContent = translateText('Não foi possível carregar a prévia.');
      }, { once: true });
      preview.append(media);
      media.src = reference.url;
      update();
    };
    panel.refreshZoneFramingReference = refreshReference;
    let saving = false;
    panel.querySelectorAll('[data-pos]').forEach((button) => button.title = button.getAttribute('aria-label') || button.textContent);
    const update = () => {
      draft.fit = select.value;
      const media = preview.querySelector(':scope > img, :scope > video');
      if (media) {
        media.style.objectFit = ({ fill: 'cover', contain: 'contain', stretch: 'fill' })[select.value] || 'cover';
        media.style.objectPosition = `${position.x}% ${position.y}%`;
        syncFramingBackdrop(media, select.value);
      }
      panel.querySelectorAll('[data-axis]').forEach((input) => {
        input.value = position[input.dataset.axis];
        input.disabled = select.value !== 'fill';
        panel.querySelector(`[data-axis-value="${input.dataset.axis}"]`).textContent = `${Math.round(position[input.dataset.axis])}%`;
      });
      panel.querySelectorAll('[data-pos]').forEach((button) => { button.disabled = select.value !== 'fill'; });
      panel.classList.toggle('is-cropped', select.value === 'fill');
      panel.querySelector('[data-save-position]').disabled = saving || JSON.stringify(draft) === saved;
    };
    panel.addEventListener('input', (event) => { if (event.target.dataset.axis) { position[event.target.dataset.axis] = Number(event.target.value); update(); } });
    panel.querySelectorAll('[data-pos]').forEach((button) => button.addEventListener('click', () => {
      const pos = button.dataset.pos;
      if (pos === 'left') position.x = 0;
      if (pos === 'right') position.x = 100;
      if (pos === 'top') position.y = 0;
      if (pos === 'bottom') position.y = 100;
      if (pos === 'center') position.x = position.y = 50;
      update();
    }));
    let drag = null;
    preview.addEventListener('pointerdown', (event) => {
      if (select.value !== 'fill' || !preview.querySelector('img,video')) return;
      drag = { x: event.clientX, y: event.clientY, px: position.x, py: position.y };
      preview.setPointerCapture(event.pointerId);
    });
    preview.addEventListener('pointermove', (event) => {
      if (!drag) return;
      const media = preview.querySelector('img,video'), box = preview.getBoundingClientRect();
      const w = media.naturalWidth || media.videoWidth, h = media.naturalHeight || media.videoHeight;
      if (!w || !h) return;
      const scale = Math.max(box.width / w, box.height / h);
      const clamp = (v) => Math.max(0, Math.min(100, v));
      if (w * scale - box.width > 1) position.x = clamp(drag.px - (event.clientX - drag.x) * 100 / (w * scale - box.width));
      if (h * scale - box.height > 1) position.y = clamp(drag.py - (event.clientY - drag.y) * 100 / (h * scale - box.height));
      update();
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((type) => preview.addEventListener(type, () => { drag = null; }));
    select.addEventListener('change', () => { panel.querySelector('details').open = true; update(); });
    panel.querySelector('[data-save-position]').addEventListener('click', async () => {
      const snapshot = JSON.stringify(draft);
      const button = panel.querySelector('[data-save-position]');
      saving = true;
      button.disabled = true;
      try {
        await request(`${playlistBase(editor.dataset.orgId)}/playlists/${encodeURIComponent(editor.dataset.playlistId)}/zones/${encodeURIComponent(id)}/fit`, { method: 'PUT', body: snapshot });
        saved = snapshot;
        zoneFitLoad = { id: null, promise: null }; toast('Enquadramento salvo.');
      } catch (error) { toast(error.message, true); }
      finally { saving = false; button.disabled = JSON.stringify(draft) === saved; }
    });
    refreshReference();
    update();
  });
}
function firstZoneFramingReference(list) {
  if (!list) return null;
  for (const row of list.children) {
    if (!row.matches('[data-playlist-item]') || row.matches('[data-playlist-hidden-drive-item]')) continue;
    const media = row.querySelector('.media-preview-trigger[data-media-url][data-media-type]');
    if (media && ['IMAGE', 'VIDEO'].includes(media.dataset.mediaType) && media.dataset.mediaUrl) {
      return { type: media.dataset.mediaType, url: media.dataset.mediaUrl, name: media.dataset.mediaName };
    }
  }
  return null;
}
new MutationObserver((mutations) => {
  const panels = new Set();
  for (const mutation of mutations) {
    if (!mutation.target.matches?.('[data-playlist-items]')) continue;
    const panel = mutation.target.closest('.playlist-region-panel')?.querySelector('.zone-framing');
    if (panel) panels.add(panel);
  }
  panels.forEach(panel => panel.refreshZoneFramingReference?.());
}).observe(document.getElementById('content'), { childList: true, subtree: true });
new MutationObserver(syncZoneFitSelects).observe(document.getElementById('content'), { childList: true, subtree: true });

// Fluxo da tela dividida: nome preenchido pelo modelo, botão claro e, em cada área, um mapa de onde ela fica.
function syncFrameEditorDefaults() {
  const modal = document.querySelector('#modalRoot .frame-editor-modal');
  if (!modal || !/^Adicionar/.test(modal.querySelector('.modal-header h3')?.textContent || '')) return;
  const name = modal.querySelector('input[name="name"]');
  const checked = modal.querySelector('input[name="frameLayout"]:checked');
  if (!name || !checked) return;
  if (!name.dataset.userTyped) name.value = checked.closest('[data-frame-layout-card]')?.querySelector('strong')?.textContent || name.value;
  const submit = modal.querySelector('button[type="submit"]');
  if (submit && !submit.dataset.frameLabel) {
    submit.dataset.frameLabel = '1';
    submit.textContent = 'Aplicar à playlist';
  }
}
document.getElementById('modalRoot').addEventListener('input', (event) => { if (event.target.matches('.frame-editor-modal input[name="name"]')) event.target.dataset.userTyped = event.target.value.trim() ? '1' : ''; });
document.getElementById('modalRoot').addEventListener('change', (event) => { if (event.target.matches('.frame-editor-modal input[name="frameLayout"]')) syncFrameEditorDefaults(); });
new MutationObserver(syncFrameEditorDefaults).observe(document.getElementById('modalRoot'), { childList: true, subtree: true });

function zoneMapMarkup(zones, currentId, orientation = 'landscape') {
  return `<span class="zone-map${orientation === 'portrait' ? ' is-portrait' : ''}" aria-hidden="true">${zones.map((zone) => `<i class="${zone.id === currentId ? 'is-current' : ''}" style="left:${Number(zone.x) || 0}%;top:${Number(zone.y) || 0}%;width:${Number(zone.width) || 100}%;height:${Number(zone.height) || 100}%"></i>`).join('')}</span>`;
}
function addZoneMaps(editor, playlist) {
  const zones = playlist.frame?.config?.zones;
  if (!Array.isArray(zones) || zones.length < 2) return;
  editor.querySelectorAll('.playlist-region-panel[data-zone-id] > .playlist-region-panel-heading').forEach((heading) => {
    if (heading.querySelector('.zone-map')) return;
    heading.insertAdjacentHTML('afterbegin', zoneMapMarkup(zones, heading.parentElement.dataset.zoneId, playlist.frame?.config?.orientation));
  });
  editor.querySelectorAll('.playlist-region-select').forEach((chip) => {
    if (!chip.querySelector('.zone-map') && zones.some((zone) => zone.id === chip.dataset.zoneId)) chip.insertAdjacentHTML('afterbegin', zoneMapMarkup(zones, chip.dataset.zoneId, playlist.frame?.config?.orientation));
  });
}

// Textos, formato e ícone da aba escolhidos pela empresa (ou pelo Super Admin) para o login.
function loginMessageForDisplay(value) {
  const message = String(value || '').trim();
  const normalized = message.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.!]+$/, '');
  return /^(acesse o tec ?play para gerenciar suas telas e conteudos|access tec ?play to manage your screens and content|accede a tec ?play para administrar tus pantallas y contenidos)$/.test(normalized) ? '' : message;
}
function applyLoginTexts(branding) {
  const screen = document.getElementById('loginScreen');
  if (!screen) return;
  screen.dataset.loginLayout = branding.login_layout || 'CARD';
  screen.dataset.cardCorner = branding.card_corner || 'round';
  screen.dataset.logoSize = branding.logo_size || 'medium';
  const copy = screen.querySelector('.auth-login-copy');
  if (copy) {
    copy.querySelector('h1').textContent = branding.login_title || 'Entre na sua conta';
    const message = copy.querySelector('p');
    message.textContent = loginMessageForDisplay(branding.login_message);
    message.hidden = !message.textContent;
  }
  let support = screen.querySelector('.login-support');
  if (!branding.support_email) { support?.remove(); return; }
  if (!support) {
    support = document.createElement('p');
    support.className = 'login-support';
    document.getElementById('loginForm')?.append(support);
  }
  const link = document.createElement('a');
  link.href = `mailto:${branding.support_email}`;
  link.textContent = branding.support_email;
  support.replaceChildren('Precisa de ajuda? ', link);
}

function loginTextsEndpoint() {
  return state.user?.role === 'SUPER_ADMIN' ? { read: '/api/admin/studio-branding', write: '/api/admin/studio-branding/login-texts' } : { read: '/api/studio/branding', write: '/api/studio/branding/login-texts' };
}
// Temas prontos: preenchem cartão, fundo e destaque; nada é gravado até "Salvar personalização".
const LOGIN_THEMES = [
  { name: 'TecPlay', transparent: true, card: '#111A2E', background: '#0A111E', accent: '#2B6FD6' },
  { name: 'Claro', card: '#FFFFFF', background: '#E9EEF5', accent: '#1F63C2' },
  { name: 'Grafite', card: '#1F2329', background: '#0E1013', accent: '#3B82F6' },
  { name: 'Vinho', card: '#FFFFFF', background: '#5A0F1C', accent: '#9B1C31' },
  { name: 'Floresta', card: '#F4FBF7', background: '#0F3D2E', accent: '#0F7A55' },
  { name: 'Violeta', card: '#171433', background: '#0B0A1A', accent: '#7C5CFF' },
];
function loginTextsMarkup(branding, inherited) {
  const value = (key) => escapeHtml(branding[key] || '');
  const select = (name, label, current, options) => `<div class="field"><label>${label}</label><select name="${name}">${options.map(([key, text]) => `<option value="${key}" ${current === key ? 'selected' : ''}>${text}</option>`).join('')}</select></div>`;
  const themes = LOGIN_THEMES.map((theme, index) => `<button type="button" class="login-theme" data-login-theme="${index}" title="${theme.name}"><span style="background:${theme.background}"><i style="background:${theme.card}"></i><b style="background:${theme.accent}"></b></span>${theme.name}</button>`).join('');
  return `<h4>Temas prontos</h4><fieldset ${inherited ? 'disabled' : ''}><div class="login-themes">${themes}</div><h4>Formato e textos</h4>${inherited ? '<p class="muted-copy">Esta empresa herda a identidade de outra. Para editar, use a configuração própria.</p>' : ''}${select('layout', 'Formato da entrada', branding.login_layout, [['CARD', 'Cartão no centro'], ['SPLIT', 'Dividido, formulário à esquerda'], ['SPLIT_RIGHT', 'Dividido, formulário à direita']])}${select('corner', 'Cantos do cartão', branding.card_corner, [['round', 'Arredondados'], ['soft', 'Suaves'], ['square', 'Retos']])}${select('logoSize', 'Tamanho da logo', branding.logo_size, [['small', 'Pequena'], ['medium', 'Média'], ['large', 'Grande']])}<label class="studio-login-transparent-toggle login-language-picker-toggle"><input type="checkbox" name="showLanguagePicker" ${branding.show_login_language_picker !== false ? 'checked' : ''}><span><strong>${translateText('Mostrar seletor de idioma na tela de login')}</strong><small>${translateText('Permitir que cada pessoa escolha português, inglês ou espanhol.')}</small></span></label><div class="field"><label>Título da entrada</label><input name="title" maxlength="80" placeholder="Entre na sua conta" value="${value('login_title')}"></div><div class="field"><label>Mensagem</label><input name="message" maxlength="200" placeholder="Mensagem opcional" value="${value('login_message')}"></div><div class="field"><label>E-mail de suporte</label><input name="supportEmail" type="email" maxlength="160" placeholder="suporte@suaempresa.com" value="${value('support_email')}"></div></fieldset><p class="login-contrast-warning" data-login-contrast hidden>O botão "Entrar" quase não aparece sobre o cartão. Mude a cor de destaque ou a do cartão.</p>`;
}
let loginTextsPending = false;
async function syncLoginTextsPanel() {
  const content = document.getElementById('content');
  const editor = content.querySelector('.studio-background-card .studio-login-editor-layout');
  const controls = editor?.querySelector('.studio-login-editor-controls');
  const preview = editor?.querySelector('.studio-login-preview-column');
  if (!controls || !preview || editor.querySelector('.login-texts-section') || loginTextsPending) return;
  loginTextsPending = true;
  const section = document.createElement('section');
  section.className = 'login-texts-section';
  controls.append(section);
  try {
    const data = await request(loginTextsEndpoint().read);
    const inherited = Boolean(data.inheritance?.source_organization_id || data.inheritance?.sourceOrganizationId);
    section.innerHTML = loginTextsMarkup(data.branding || {}, inherited);
    if (!inherited) arrangeLoginThemes(controls, section);
    restoreLoginDraft(editor);
    decorateLoginPreviews();
  } catch (error) {
    section.remove();
    console.warn('[TecPlay] Textos do login indisponíveis.', error);
  } finally { loginTextsPending = false; }
}
new MutationObserver(() => { void syncLoginTextsPanel(); }).observe(document.getElementById('content'), { childList: true, subtree: true });

function hexLuminance(hex) {
  const [r, g, b] = studioHexToRgb(hex).map((channel) => { const v = channel / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
// A pré-visualização mostra textos, formato, cantos e logo antes de salvar.
function decorateLoginPreviews() {
  const section = document.querySelector('.login-texts-section');
  const field = (name) => section?.querySelector(`[name="${name}"]`)?.value ?? '';
  if (!section?.querySelector('[name="layout"]')) return;
  document.querySelectorAll('.studio-login-preview-screen').forEach((screen) => {
    screen.dataset.loginLayout = field('layout');
    screen.dataset.cardCorner = field('corner');
    screen.dataset.logoSize = field('logoSize');
    const card = screen.querySelector('.studio-login-preview-card');
    if (!card) return;
    const languages = card.querySelector('.studio-login-preview-languages');
    if (languages) languages.hidden = section.querySelector('[name="showLanguagePicker"]')?.checked === false;
    card.querySelector('h4').textContent = field('title') || 'Entre na sua conta';
    const message = card.querySelector('p:not(.studio-login-preview-support)');
    message.textContent = loginMessageForDisplay(field('message'));
    message.hidden = !message.textContent;
    let support = card.querySelector('.studio-login-preview-support');
    if (!field('supportEmail')) { support?.remove(); return; }
    if (!support) { support = document.createElement('p'); support.className = 'studio-login-preview-support'; card.append(support); }
    support.textContent = `Precisa de ajuda? ${field('supportEmail')}`;
  });
  const card = document.querySelector('.studio-background-card');
  const transparent = card?.querySelector('[data-studio-login-card-transparent], [data-tenant-login-card-transparent]')?.checked;
  const accent = card?.querySelector('[data-studio-primary-color], [data-tenant-primary-color]')?.value;
  const surface = card?.querySelector('[data-studio-login-card-color], [data-tenant-login-card-color]')?.value;
  const warning = section.querySelector('[data-login-contrast]');
  if (warning && accent && surface) {
    const a = hexLuminance(accent), b = hexLuminance(surface);
    warning.hidden = transparent || (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 1.8;
  }
}
const syncStudioPreviewBeforeTexts = syncStudioBackgroundPreview;
syncStudioBackgroundPreview = function syncStudioBackgroundPreviewWithTexts() { syncStudioPreviewBeforeTexts(); decorateLoginPreviews(); };
const syncTenantPreviewBeforeTexts = syncTenantBackgroundPreview;
syncTenantBackgroundPreview = function syncTenantBackgroundPreviewWithTexts() { syncTenantPreviewBeforeTexts(); decorateLoginPreviews(); };

function markLoginDirty() {
  if (document.querySelector('[data-action="studio-background-save"]')) markStudioBackgroundDirty();
  else markTenantBackgroundDirty();
}
function refreshLoginPreview() {
  if (document.querySelector('[data-action="studio-background-save"]')) { syncStudioBackgroundFields(); syncStudioBackgroundPreview(); }
  else { syncTenantBackgroundFields(); syncTenantBackgroundPreview(); }
  decorateLoginPreviews();
}
function applyLoginTheme(theme) {
  const card = document.querySelector('.studio-background-card');
  const scope = document.querySelector('[data-action="studio-background-save"]') ? 'studio' : 'tenant';
  const set = (selector, value) => { const input = card.querySelector(selector); if (input) input.value = value; };
  const transparent = card.querySelector(`[data-${scope}-login-card-transparent]`);
  if (transparent) transparent.checked = Boolean(theme.transparent);
  set(`[data-${scope}-background-mode]`, 'SOLID');
  for (const [name, hexName, value] of [['background-color', 'background-hex', theme.background], ['login-card-color', 'login-card-hex', theme.card], ['primary-color', 'primary-hex', theme.accent]]) {
    set(`[data-${scope}-${name}]`, value);
    set(`[data-${scope}-${hexName}]`, value);
  }
  markLoginDirty();
  refreshLoginPreview();
}
for (const type of ['input', 'change']) {
  document.getElementById('content').addEventListener(type, (event) => {
    if (!event.target.closest('.studio-background-card')) return;
    if (event.target.closest('.login-texts-section')) markLoginDirty();
    decorateLoginPreviews();
  });
}
let studioPreviewZoomTrigger = null;
function openStudioPreviewZoom(preview) {
  const device = (preview.dataset.studioPreviewZoom || preview.dataset.tenantPreviewZoom) === 'mobile' ? 'mobile' : 'desktop';
  let dialog = document.getElementById('studioLoginPreviewZoom');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'studioLoginPreviewZoom';
    dialog.className = 'studio-login-preview-zoom-dialog';
    dialog.setAttribute('aria-labelledby', 'studioLoginPreviewZoomTitle');
    dialog.innerHTML = `<div class="studio-login-preview-zoom-layout"><header><h2 id="studioLoginPreviewZoomTitle"></h2><button type="button" class="icon-btn" data-studio-preview-close aria-label="${escapeHtml(translateText('Fechar pré-visualização'))}">×</button></header><div class="studio-login-preview-zoom-stage" data-studio-preview-content></div></div>`;
    dialog.addEventListener('click', event => {
      if (event.target === dialog || event.target.closest('[data-studio-preview-close]')) dialog.close();
    });
    dialog.addEventListener('close', () => {
      document.querySelector('[data-studio-preview-content]')?.replaceChildren();
      observeLoginPreviews(document);
      if (studioPreviewZoomTrigger?.isConnected) studioPreviewZoomTrigger.focus();
      studioPreviewZoomTrigger = null;
    });
    document.body.append(dialog);
  }
  studioPreviewZoomTrigger = preview;
  dialog.querySelector('#studioLoginPreviewZoomTitle').textContent = `${translateText('Prévia ampliada')} — ${translateText(device === 'mobile' ? 'Mobile' : 'Desktop')}`;
  const clone = preview.cloneNode(true);
  clone.removeAttribute('data-studio-preview-zoom');
  clone.removeAttribute('data-tenant-preview-zoom');
  clone.removeAttribute('role');
  clone.removeAttribute('tabindex');
  clone.removeAttribute('aria-label');
  clone.dataset.zoomDevice = device;
  clone.classList.add('studio-login-preview-zoom-screen');
  dialog.querySelector('[data-studio-preview-content]').replaceChildren(clone);
  if (!dialog.open) dialog.showModal();
  observeLoginPreviews(dialog);
  fitLoginPreview(clone);
  dialog.querySelector('[data-studio-preview-close]').focus();
}
document.getElementById('content').addEventListener('click', event => {
  const preview = event.target.closest('[data-studio-preview-zoom], [data-tenant-preview-zoom]');
  if (preview) openStudioPreviewZoom(preview);
});
document.getElementById('content').addEventListener('keydown', event => {
  const preview = event.target.closest('[data-studio-preview-zoom], [data-tenant-preview-zoom]');
  if (!preview || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  openStudioPreviewZoom(preview);
});
document.getElementById('content').addEventListener('click', (event) => {
  const theme = event.target.closest('[data-login-theme]');
  if (theme) { event.preventDefault(); applyLoginTheme(LOGIN_THEMES[Number(theme.dataset.loginTheme)]); return; }

});
async function saveLoginTexts() {
  const section = document.querySelector('.login-texts-section');
  if (!section?.querySelector('[name="layout"]') || section.querySelector('fieldset').disabled) return;
  const field = (name) => section.querySelector(`[name="${name}"]`).value;
  const body = { layout: field('layout'), corner: field('corner'), logoSize: field('logoSize'), title: field('title'), message: field('message'), supportEmail: field('supportEmail'), showLanguagePicker: section.querySelector('[name="showLanguagePicker"]').checked };
  await request(loginTextsEndpoint().write, { method: 'PUT', body: JSON.stringify(body) });
}
// Um só "Salvar personalização": grava os textos antes das cores e do fundo.
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action="studio-background-save"], [data-action="tenant-background-save"]');
  if (!button) return;
  if (button.dataset.textsSaved) { delete button.dataset.textsSaved; return; }
  event.preventDefault();
  event.stopImmediatePropagation();
  loginDraft = null;
  saveLoginTexts()
    .then(() => { button.dataset.textsSaved = '1'; button.disabled = false; button.click(); })
    .catch((error) => toast(error.message, true));
}, true);

// Cores do sistema: paletas prontas, cinco cores e a faixa que mostra a combinação ao vivo.
const SYSTEM_PALETTE_PRESETS = [
  { name: 'TecPlay', primary: '#2B6FD6', secondary: null, background: null, menu: null, companyActive: '#294B67' },
  { name: 'Grafite', primary: '#3B82F6', secondary: '#2563EB', background: '#101010', menu: '#0B0B0C', companyActive: '#292B32' },
  { name: 'Oceano', primary: '#0E7C9E', secondary: '#0891B2', background: '#062B36', menu: '#083848', companyActive: '#15576D' },
  { name: 'Floresta', primary: '#0F7A55', secondary: '#15803D', background: '#0A2A1E', menu: '#0B3325', companyActive: '#18543E' },
  { name: 'Vinho', primary: '#B4233A', secondary: '#BE3455', background: '#2A0A12', menu: '#3A0C18', companyActive: '#652633' },
  { name: 'Violeta', primary: '#6D4AE0', secondary: '#8B5CF6', background: '#171033', menu: '#1D1442', companyActive: '#3A306D' },
  { name: 'Claro Corporativo', primary: '#1F63C2', secondary: '#0284C7', background: '#F4F7FB', menu: '#102A43', companyActive: '#1F4E79' },
  { name: 'Âmbar Varejo', primary: '#D97706', secondary: '#F59E0B', background: '#1C140D', menu: '#271A0E', companyActive: '#75430B' },
];
// Sem fundo próprio, cada tema usa as cores dele; com fundo, elas valem para os dois.
function composeSystemPalette({ primary, secondary, background, menu, companyActive }) {
  const custom = Boolean(background);
  const theme = (name) => ({ primary, secondary: secondary || DEFAULT_SYSTEM_PALETTE[name].secondary });
  return { sharedPrimary: primary, sharedBackground: background || null, sharedMenu: menu || null, sharedCompanyActive: companyActive || '#294B67', enabled: { dark: !custom, light: !custom }, dark: theme('dark'), light: theme('light') };
}
function typedHexColor(value) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(value || '').trim());
  return match ? `#${match[1].toUpperCase()}` : null;
}
// fim das paletas prontas
const FONT_SIZES = [{ value: 1, label: 'Pequena' }, { value: 1.15, label: 'Padrão' }, { value: 1.3, label: 'Grande' }, { value: 1.45, label: 'Muito grande' }];
const PALETTE_COLORS = [
  { key: 'primary', label: 'Principal', help: 'Botão principal, item ativo do menu e seleções' },
  { key: 'secondary', label: 'Apoio', help: 'Botões secundários, links e avisos; veja o efeito na prévia' },
  { key: 'background', label: 'Fundo', help: 'Páginas e quadros' },
  { key: 'menu', label: 'Menu', help: 'Menu lateral e barra superior' },
  { key: 'companyActive', label: 'Empresa ativa', help: 'Cor do seletor da empresa ativa no topo e no menu lateral' },
];
function currentPaletteChoice() {
  const draft = systemPaletteDraft || activeSystemPalette || DEFAULT_SYSTEM_PALETTE;
  const primary = draft.enabled?.dark === false ? draft.sharedPrimary : draft.dark?.primary;
  const secondary = draft.dark?.secondary;
  return { primary: primary || DEFAULT_SYSTEM_PALETTE.sharedPrimary, secondary: secondary && secondary !== DEFAULT_SYSTEM_PALETTE.dark.secondary ? secondary : null, background: draft.sharedBackground || null, menu: draft.sharedMenu || null, companyActive: draft.sharedCompanyActive || DEFAULT_SYSTEM_PALETTE.sharedCompanyActive };
}
function paletteShown(choice, key) {
  if (choice[key]) return choice[key];
  const light = document.documentElement.dataset.theme === 'light';
  return { primary: DEFAULT_SYSTEM_PALETTE.sharedPrimary, secondary: DEFAULT_SYSTEM_PALETTE[light ? 'light' : 'dark'].secondary, background: light ? '#F1F2F3' : '#171717', menu: light ? '#14324B' : '#171717', companyActive: DEFAULT_SYSTEM_PALETTE.sharedCompanyActive }[key];
}
function paletteMockColors(choice, theme) {
  const dark = theme === 'dark';
  const bases = dark ? ['#081522', '#132A3E'] : ['#F2F7FA', '#FFFFFF'];
  const neutral = dark ? ['#171717', '#222222'] : ['#F1F2F3', '#FFFFFF'];
  const ratios = dark ? [0.68, 0.42] : [0.28, 0.16];
  const [background, surface] = choice.background ? bases.map((base, index) => systemSurfaceColor(base, choice.background, ratios[index])) : neutral;
  const menu = choice.menu || (dark ? '#171717' : '#16324F');
  return { background, surface, text: studioContrastColor(surface), menu, menuText: studioContrastColor(menu), primary: choice.primary, secondary: choice.secondary || DEFAULT_SYSTEM_PALETTE[theme].secondary, companyActive: choice.companyActive || DEFAULT_SYSTEM_PALETTE.sharedCompanyActive };
}
function paletteMockMarkup(choice, branding = {}) {
  branding = branding || {};
  const logo = (branding.studio_logo_url && brandingPreviewUrl(branding.studio_logo_url)) || (branding.login_logo_url && brandingPreviewUrl(branding.login_logo_url));
  const logoPreview = logo ? `<img class="palette-mock-logo" src="${escapeHtml(logo)}" alt="">` : '<span class="palette-mock-logo-fallback">TecPlay</span>';
  return ['dark', 'light'].map((theme) => {
    const c = paletteMockColors(choice, theme);
    return `<div class="palette-mock"><small>${theme === 'dark' ? 'Tema escuro' : 'Tema claro'}</small><div class="palette-mock-screen" style="background:${c.background};color:${c.text};--sample-secondary:${c.secondary};--sample-company-active:${c.companyActive}"><div class="palette-mock-menu" style="background:${c.menu}">${logoPreview}<i></i><i></i><i></i></div><div class="palette-mock-body"><strong>Visão Geral</strong><div class="palette-mock-card" style="background:${c.surface}"><span>Telas online</span><b>12</b></div><em style="background:${c.primary};color:${studioContrastColor(c.primary)}">Adicionar tela</em><span class="palette-mock-secondary">Ação secundária</span><span class="palette-mock-company" style="color:${studioContrastColor(c.companyActive)}"><i>E</i> Empresa ativa · Ecovias</span></div></div></div>`;
  }).join('');
}
function paletteDots(preset) {
  return PALETTE_COLORS.map((color) => `<i style="background:${paletteShown(preset, color.key)}" title="${color.label}"></i>`).join('');
}
function paletteContrastNotice(choice) {
  const ratio = (a, b) => { const x = hexLuminance(a), y = hexLuminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const low = ['dark', 'light'].filter((theme) => {
    const c = paletteMockColors(choice, theme);
    return ratio(c.primary, c.surface) < 1.8 || ratio(c.text, c.surface) < 4.5;
  });
  return low.length ? `Atenção: no tema ${low.map((theme) => (theme === 'dark' ? 'escuro' : 'claro')).join(' e no ')} o botão principal ou o texto quase não se distingue do fundo.` : '';
}
let paletteDirty = false;
function refreshPaletteStudio() {
  const box = document.querySelector('.palette-studio');
  if (!box) return;
  const choice = currentPaletteChoice();
  for (const color of PALETTE_COLORS) {
    const row = box.querySelector(`[data-palette-row="${color.key}"]`);
    const shown = paletteShown(choice, color.key).toUpperCase();
    const picker = row.querySelector('input[type="color"]');
    const hex = row.querySelector('input[type="text"]');
    if (picker.value.toUpperCase() !== shown) picker.value = shown.toLowerCase();
    if (document.activeElement !== hex) hex.value = choice[color.key] ? shown : '';
    box.querySelector(`[data-palette-swatch="${color.key}"]`).style.background = shown;
  }
  box.querySelectorAll('[data-palette-preset]').forEach((button) => {
    const preset = SYSTEM_PALETTE_PRESETS[Number(button.dataset.palettePreset)];
    button.setAttribute('aria-pressed', String(['primary', 'secondary', 'background', 'menu', 'companyActive'].every((key) => (preset[key] || null) === (choice[key] || null))));
  });
  box.querySelectorAll('[data-font-size]').forEach((button) => button.setAttribute('aria-pressed', String(Number(button.dataset.fontSize) === (systemPaletteDraft?.fontScale || 1.15))));
  box.querySelector('[data-palette-mocks]').innerHTML = paletteMockMarkup(choice, state.user?.role === 'TENANT_ADMIN' ? tenantBrandingData : studioBrandingData);
  const notice = box.querySelector('[data-palette-notice]');
  notice.textContent = paletteContrastNotice(choice);
  notice.hidden = !notice.textContent;
  box.querySelector('[data-palette-state]').textContent = paletteDirty ? 'Alterações não salvas. A tela já mostra como vai ficar.' : 'Sem alterações não salvas.';
  box.querySelector('[data-palette-save]').disabled = !paletteDirty;
  box.querySelector('[data-palette-discard]').disabled = !paletteDirty;
}
// A prévia vale só enquanto a aba de cores está aberta.
let paletteSaved = null;
function leaveUnsavedPalette() {
  if (!paletteDirty || !paletteSaved) return;
  activeSystemPalette = paletteSaved;
  systemPaletteDraft = structuredClone(paletteSaved);
  paletteDirty = false;
  applySystemPaletteForTheme();
}
// fim da prévia sem salvar
function applyPaletteChoice(choice) {
  if (!paletteDirty) paletteSaved = structuredClone(activeSystemPalette);
  // escolher uma paleta não muda o tamanho da fonte
  const fontScale = choice.fontScale ?? systemPaletteDraft?.fontScale ?? 1.15;
  systemPaletteDraft = { ...composeSystemPalette(choice), ...fontScaleField({ fontScale }) };
  activeSystemPalette = normalizedSystemPalette(systemPaletteDraft);
  applySystemPaletteForTheme();
  paletteDirty = true;
  refreshPaletteStudio();
}
function syncPaletteStudio() {
  const body = document.querySelector('#content .system-internal-color-body');
  if (!body || body.querySelector('.palette-studio')) return;
  paletteDirty = false;
  const presets = SYSTEM_PALETTE_PRESETS.map((preset, index) => `<button type="button" class="palette-preset" data-palette-preset="${index}"><span class="palette-dots">${paletteDots(preset)}</span>${preset.name}</button>`).join('');
  const fields = PALETTE_COLORS.map((color) => `<div class="palette-field" data-palette-row="${color.key}" title="${color.help}"><strong>${color.label}</strong><div><input type="color" data-palette-color="${color.key}" aria-label="Cor ${color.label}"><input type="text" class="wl-hex-input" data-palette-hex="${color.key}" maxlength="7" placeholder="padrão" aria-label="Código da cor ${color.label}"></div><small>${color.help}</small></div>`).join('');
  const swatches = PALETTE_COLORS.map((color) => `<figure><i data-palette-swatch="${color.key}"></i><figcaption>${color.label}</figcaption></figure>`).join('');
  body.insertAdjacentHTML('afterbegin', `<div class="palette-studio"><div class="palette-presets">${presets}</div><div class="palette-mocks" data-palette-mocks></div><div class="palette-fields">${fields}</div><div class="palette-strip">${swatches}</div><p class="login-contrast-warning" data-palette-notice hidden></p><div class="palette-font"><strong>Tamanho da fonte</strong><div>${FONT_SIZES.map((size) => `<button type="button" class="palette-preset" data-font-size="${size.value}">${size.label}</button>`).join('')}</div></div><div class="palette-actions"><button type="button" class="btn btn-ghost" data-palette-discard>Descartar alterações</button><button type="button" class="btn btn-ghost" data-palette-default>Restaurar padrão</button><button type="button" class="btn btn-primary" data-palette-save>Salvar cores</button><span data-palette-state></span></div></div>`);
  refreshPaletteStudio();
}
new MutationObserver(() => {
  if (!document.querySelector('#content .palette-studio')) leaveUnsavedPalette();
  syncPaletteStudio();
}).observe(document.getElementById('content'), { childList: true, subtree: true });
document.addEventListener('click', (event) => {
  const tab = event.target.closest?.('[data-brand-tab-button]');
  if (!tab || tab.dataset.brandTabButton === 'colors') return;
  leaveUnsavedPalette();
  refreshPaletteStudio();
}, true);
function paletteEndpoint() {
  if (state.user?.role === 'TENANT_ADMIN') return '/api/studio/system-palette';
  if (state.user?.role === 'SUPER_ADMIN' && state.organizationId) return '/api/admin/organizations/' + encodeURIComponent(state.organizationId) + '/system-palette';
  return '/api/admin/studio-system-palette';
}
async function savePalette() {
  const saved = await request(paletteEndpoint(), { method: 'PUT', body: JSON.stringify({ palette: systemPaletteDraft }) });
  activeSystemPalette = normalizedSystemPalette(saved.palette);
  systemPaletteDraft = structuredClone(activeSystemPalette);
  applySystemPaletteForTheme();
  paletteDirty = false;
  refreshPaletteStudio();
  toast('Cores internas salvas.');
}
async function discardPalette() {
  clearPreloadedRequestCache();
  const data = await request(paletteEndpoint());
  activeSystemPalette = normalizedSystemPalette(data.palette);
  systemPaletteDraft = structuredClone(activeSystemPalette);
  applySystemPaletteForTheme();
  paletteDirty = false;
  refreshPaletteStudio();
}
document.getElementById('content').addEventListener('click', (event) => {
  const target = event.target.closest('[data-font-size], [data-palette-preset], [data-palette-default], [data-palette-discard], [data-palette-save]');
  if (!target) return;
  event.preventDefault();
  const fail = (error) => toast(error.message, true);
  if (target.dataset.fontSize) applyPaletteChoice({ ...currentPaletteChoice(), fontScale: Number(target.dataset.fontSize) });
  else if (target.dataset.palettePreset !== undefined) applyPaletteChoice(SYSTEM_PALETTE_PRESETS[Number(target.dataset.palettePreset)]);
  else if (target.hasAttribute('data-palette-default')) applyPaletteChoice({ ...SYSTEM_PALETTE_PRESETS[0], fontScale: 1.15 });
  else if (target.hasAttribute('data-palette-discard')) discardPalette().catch(fail);
  else savePalette().catch(fail);
});
document.getElementById('content').addEventListener('input', (event) => {
  const picker = event.target.closest('[data-palette-color]');
  if (picker) { applyPaletteChoice({ ...currentPaletteChoice(), [picker.dataset.paletteColor]: picker.value.toUpperCase() }); return; }
  const hex = event.target.closest('[data-palette-hex]');
  if (hex && typedHexColor(hex.value)) applyPaletteChoice({ ...currentPaletteChoice(), [hex.dataset.paletteHex]: typedHexColor(hex.value) });
  // campo apagado volta ao padrão daquela cor
  else if (hex && !hex.value.trim()) applyPaletteChoice({ ...currentPaletteChoice(), [hex.dataset.paletteHex]: hex.dataset.paletteHex === 'primary' ? DEFAULT_SYSTEM_PALETTE.sharedPrimary : null });
});

function loginScope() { return document.querySelector('[data-action="studio-background-save"]') ? 'studio' : 'tenant'; }
function arrangeLoginThemes(controls, textsSection) {
  const themes = textsSection.querySelector('.login-themes');
  if (themes) {
    const box = document.createElement('section');
    box.className = 'login-themes-section';
    box.innerHTML = '<h4>Temas prontos</h4>';
    themes.previousElementSibling?.matches('h4') && themes.previousElementSibling.remove();
    textsSection.querySelector(':scope > h4')?.remove();
    box.append(themes);
    controls.prepend(box);
  }
}
// Enviar a logo recarrega a tela: o que ainda não foi salvo é guardado e devolvido.
let loginDraft = null;
function loginDraftKey(input) {
  return input.name || [...input.attributes].map((attribute) => attribute.name).find((name) => name.startsWith('data-studio-') || name.startsWith('data-tenant-')) || '';
}
function restoreLoginDraft(controls) {
  // A logo recarrega a tela duas vezes (envio e gravação): o rascunho vale por alguns segundos.
  if (!loginDraft || Date.now() > loginDraft.until) { loginDraft = null; return; }
  const draft = loginDraft.fields;
  controls.querySelectorAll('input:not([type="file"]), select').forEach((input) => {
    const key = loginDraftKey(input);
    if (!(key in draft)) return;
    if (input.type === 'checkbox') input.checked = draft[key];
    else input.value = draft[key];
  });
  markLoginDirty();
  refreshLoginPreview();
}
document.addEventListener('change', (event) => {
  const input = event.target.closest?.('[data-studio-branding-upload], [data-tenant-branding-upload]');
  if (!input?.files?.[0]) return;
  const editor = document.querySelector('.studio-login-editor-layout');
  if (!editor) return;
  if (!document.querySelector('[data-action$="-background-save"]:not([disabled])')) return;
  loginDraft = { until: Date.now() + 20000, fields: Object.fromEntries([...editor.querySelectorAll('input:not([type="file"]), select')].map((field) => [loginDraftKey(field), field.type === 'checkbox' ? field.checked : field.value]).filter(([key]) => key)) };
}, true);

// Fit the complete form inside each preview, including after text or size changes.
function fitLoginPreview(screen) {
  const card = screen?.querySelector('.studio-login-preview-card');
  if (!card || !screen.clientHeight) return;
  const style = getComputedStyle(screen);
  const availableHeight = screen.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - 2;
  const availableWidth = screen.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 2;
  const split = String(screen.dataset.loginLayout || '').startsWith('SPLIT');
  if (split) {
    const mobile = screen.dataset.zoomDevice === 'mobile' || Boolean(screen.closest('.studio-login-device-mobile'));
    const viewportWidth = mobile ? 390 : 1920;
    const scale = Math.min(screen.clientWidth / viewportWidth, availableHeight / Math.max(1, card.offsetHeight));
    if (scale > 0) card.style.setProperty('--studio-preview-scale', String(scale));
    return;
  }
  const height = Math.max(card.offsetHeight, card.scrollHeight);
  const width = Math.max(card.offsetWidth, card.scrollWidth);
  if (height > 0 && width > 0 && availableHeight > 0 && availableWidth > 0) {
    card.style.setProperty('--studio-preview-scale', String(Math.min(1, availableHeight / height, availableWidth / width)));
  }
}
const loginPreviewResizeObserver = new ResizeObserver(entries => {
  for (const entry of entries) {
    const screen = entry.target.matches('.studio-login-preview-screen') ? entry.target : entry.target.closest('.studio-login-preview-screen');
    if (screen) fitLoginPreview(screen);
  }
});
const observedLoginPreviews = new Set();
function observeLoginPreviews(root = document) {
  for (const screen of root.querySelectorAll('.studio-login-preview-screen')) {
    if (observedLoginPreviews.has(screen)) continue;
    const card = screen.querySelector('.studio-login-preview-card');
    if (!card) continue;
    observedLoginPreviews.add(screen);
    loginPreviewResizeObserver.observe(screen);
    loginPreviewResizeObserver.observe(card);
    fitLoginPreview(screen);
  }
  for (const screen of observedLoginPreviews) {
    if (screen.isConnected) continue;
    loginPreviewResizeObserver.unobserve(screen);
    const card = screen.querySelector('.studio-login-preview-card');
    if (card) loginPreviewResizeObserver.unobserve(card);
    observedLoginPreviews.delete(screen);
  }
}
new MutationObserver(() => observeLoginPreviews(document.getElementById('content')))
  .observe(document.getElementById('content'), { childList: true, subtree: true });
observeLoginPreviews(document);

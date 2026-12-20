// Associate a playlist with individual screens belonging to its company.
function playlistScreenSelection(screens, playlistId) {
  return new Set(screens.filter(screen => screen.playlist_id === playlistId).map(screen => String(screen.id)));
}
async function openPlaylistScreenSelector(button) {
  const playlistId = button.dataset.id;
  const organizationId = button.dataset.orgId;
  if (!playlistId || !organizationId) return;
  const admin = state.user.role === 'SUPER_ADMIN';
  const base = admin ? '/api/organizations/' + encodeURIComponent(organizationId) : '/api/org';
  const data = await request(admin ? base + '/terminals' : '/api/studio/terminals', { cache: 'no-store' });
  const screens = (data.terminals || []).filter(screen => screen.status !== 'INACTIVE');
  const assigned = playlistScreenSelection(screens, playlistId);
  const tr = value => escapeHtml(translateText(value));
  const rows = screens.map(screen => `<label class="playlist-screen-card">
    <span class="playlist-screen-info"><strong data-i18n-ignore>${escapeHtml(screen.name)}</strong>
      <small data-i18n-ignore>${escapeHtml(screen.playlist_name || '')}</small></span>
    <input type="checkbox" role="switch" class="playlist-screen-switch" name="screenIds"
      value="${escapeHtml(screen.id)}" ${assigned.has(String(screen.id)) ? 'checked' : ''}>
  </label>`).join('');
  const body = screens.length
    ? `<div class="playlist-screen-toolbar"><button type="button" class="btn btn-ghost" data-playlist-select-all>${tr('Selecionar todas as telas')}</button>
      <small data-playlist-selection-count aria-live="polite"></small></div>
      <div class="playlist-screen-grid">${rows}</div>
      <p class="muted-copy">${tr('A playlist selecionada substituirá a playlist atual das telas marcadas.')}</p>`
    : `<p>${tr('Nenhuma tela disponível para esta empresa.')}</p>`;
  openModal(translateText('Associar às telas') + ' · ' + button.dataset.name, body,
    screens.length ? translateText('Salvar associações') : 'Fechar', async form => {
      const selected = new Set(form.getAll('screenIds'));
      for (const screen of screens) {
        const id = String(screen.id), shouldAssign = selected.has(id);
        if (shouldAssign === assigned.has(id)) continue;
        try {
          await request(base + '/terminals/' + encodeURIComponent(id) + '/playlist', {
            method: 'PUT', body: JSON.stringify({ playlistId: shouldAssign ? playlistId : null })
          });
          if (shouldAssign) assigned.add(id); else assigned.delete(id);
        } catch (error) { toast(error.message, true); return false; }
      }
      toast(translateText('Associações salvas.'));
    }, 'btn-primary', 'playlist-screen-selector');
  const modal = document.getElementById('activeModal');
  const switches = [...(modal?.querySelectorAll('[name="screenIds"]') || [])];
  const selectAll = modal?.querySelector('[data-playlist-select-all]');
  const count = modal?.querySelector('[data-playlist-selection-count]');
  const sync = () => {
    const selected = switches.filter(input => input.checked).length;
    if (count) count.textContent = translateText('Selecionadas') + ': ' + selected + ' / ' + switches.length;
    switches.forEach(input => input.closest('.playlist-screen-card')?.classList.toggle('is-selected', input.checked));
    if (selectAll) {
      selectAll.disabled = selected === switches.length;
      selectAll.textContent = translateText('Selecionar todas as telas');
    }
  };
  selectAll?.addEventListener('click', () => { switches.forEach(input => { input.checked = true; }); sync(); });
  switches.forEach(input => input.addEventListener('change', sync));
  sync();
}
document.getElementById('content').addEventListener('click', event => {
  const button = event.target.closest('[data-action="playlist-assign-screens"]');
  if (!button) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  openPlaylistScreenSelector(button).catch(error => toast(error.message, true));
}, true);

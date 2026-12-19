// Associate a playlist with screens belonging to its company.
async function openPlaylistScreenSelector(button) {
  const playlistId = button.dataset.id;
  const organizationId = button.dataset.orgId;
  if (!playlistId || !organizationId) return;
  const admin = state.user.role === 'SUPER_ADMIN';
  const base = admin ? '/api/organizations/' + encodeURIComponent(organizationId) : '/api/org';
  const data = await request(admin ? base + '/terminals' : '/api/studio/terminals');
  const screens = (data.terminals || []).filter(screen => screen.status !== 'INACTIVE');
  const assigned = new Set(screens.filter(screen => screen.playlist_id === playlistId).map(screen => screen.id));
  const tr = value => escapeHtml(translateText(value));
  const rows = screens.map(screen => `<label class="terminal-group-screen"><input type="checkbox" name="screenIds" value="${escapeHtml(screen.id)}" ${assigned.has(screen.id) ? 'checked' : ''}><span>${escapeHtml(screen.name)}${screen.playlist_name ? ` <small>· ${escapeHtml(screen.playlist_name)}</small>` : ''}</span></label>`).join('');
  const body = screens.length
    ? `<label class="terminal-group-screen"><input type="checkbox" data-playlist-screens-all><strong>${tr('Selecionar todas as telas')}</strong></label><div class="terminal-group-screens">${rows}</div><p class="muted-copy">${tr('A playlist selecionada substituirá a playlist atual das telas marcadas.')}</p>`
    : `<p>${tr('Nenhuma tela disponível para esta empresa.')}</p>`;
  openModal(translateText('Associar às telas') + ' · ' + button.dataset.name, body, screens.length ? translateText('Salvar associações') : 'Fechar', async form => {
    const selected = new Set(form.getAll('screenIds'));
    for (const screen of screens) {
      const shouldAssign = selected.has(screen.id);
      if (shouldAssign === assigned.has(screen.id)) continue;
      try {
        await request(base + '/terminals/' + encodeURIComponent(screen.id) + '/playlist', {
          method: 'PUT', body: JSON.stringify({ playlistId: shouldAssign ? playlistId : null })
        });
        if (shouldAssign) assigned.add(screen.id); else assigned.delete(screen.id);
      } catch (error) {
        toast(error.message, true);
        return false;
      }
    }
    toast(translateText('Associações salvas.'));
  }, 'btn-primary', 'playlist-screen-selector');
  const modal = document.getElementById('activeModal');
  const all = modal?.querySelector('[data-playlist-screens-all]');
  if (!all) return;
  const checks = [...modal.querySelectorAll('[name="screenIds"]')];
  const sync = () => {
    const count = checks.filter(check => check.checked).length;
    all.checked = count === checks.length;
    all.indeterminate = count > 0 && count < checks.length;
  };
  all.addEventListener('change', () => { checks.forEach(check => { check.checked = all.checked; }); sync(); });
  checks.forEach(check => check.addEventListener('change', sync));
  sync();
}

document.getElementById('content').addEventListener('click', event => {
  const button = event.target.closest('[data-action="playlist-assign-screens"]');
  if (!button) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  openPlaylistScreenSelector(button).catch(error => toast(error.message, true));
}, true);

// Serialize writes so overlapping edits cannot overwrite each other.
let playlistSaveQueue = Promise.resolve();
let playlistDraftRevision = 0;
let playlistDraftDirty = false;
function markPlaylistDraftChanged() {
  clearTimeout(setPlaylistSaveStatus.timer);
  playlistDraftRevision += 1;
  playlistDraftDirty = true;
  document.querySelectorAll('[data-playlist-save-status]').forEach((badge) => {
    badge.classList.remove('is-saved', 'is-saving', 'is-error');
    badge.classList.add('is-visible', 'is-dirty');
    const label = badge.querySelector('span');
    if (label) label.textContent = translateText('Alterações não salvas');
  });
}
const persistPlaylistEditor = savePlaylistEditor;
savePlaylistEditor = async function savePlaylistEditorInOrder(options = {}) {
  const editor = document.querySelector('[data-playlist-editor]');
  if (!editor) return;
  const revision = playlistDraftRevision;
  const task = playlistSaveQueue.catch(() => {}).then(async () => {
    if (!editor.isConnected) return;
    try {
      await persistPlaylistEditor({ refresh: false });
      await saveZoneFramingDrafts(editor);
    } catch (error) {
      playlistDraftDirty = true;
      setPlaylistSaveStatus('error');
      throw error;
    }
    if (revision === playlistDraftRevision) {
      playlistDraftDirty = false;
      document.querySelectorAll('[data-playlist-save-status]').forEach((badge) => badge.classList.remove('is-dirty'));
    } else if (playlistDraftDirty) {
      clearTimeout(setPlaylistSaveStatus.timer);
      document.querySelectorAll('[data-playlist-save-status]').forEach((badge) => {
        badge.classList.remove('is-saved', 'is-saving', 'is-error');
        badge.classList.add('is-visible', 'is-dirty');
        const label = badge.querySelector('span');
        if (label) label.textContent = translateText('Alterações não salvas');
      });
    }
  });
  playlistSaveQueue = task;
  await task;
  if (options.refresh !== false && revision === playlistDraftRevision && editor.isConnected) await refreshPlaylistEditor();
};
window.addEventListener('beforeunload', (event) => {
  if (!playlistDraftDirty || !document.querySelector('[data-playlist-editor]')) return;
  event.preventDefault();
  event.returnValue = '';
});
document.getElementById('content').addEventListener('click', (event) => {
  if (!playlistDraftDirty || !event.target.closest('[data-action="playlist-back"]')) return;
  if (!window.confirm(translateText('Descartar alterações não salvas?'))) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  playlistDraftDirty = false;
}, true);
document.addEventListener('click', (event) => {
  if (!playlistDraftDirty || !document.querySelector('[data-playlist-editor]') || !event.target.closest('[data-view]')) return;
  if (!window.confirm(translateText('Descartar alterações não salvas?'))) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  playlistDraftDirty = false;
}, true);
document.getElementById('content').addEventListener('click', (event) => {
  if (!playlistDraftDirty || !event.target.closest('[data-playlist-editor-source="playlists"]')) return;
  if (!window.confirm(translateText('Descartar alterações não salvas?'))) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  playlistDraftDirty = false;
}, true);


// Detect changes made by MCP and other sessions while the editor is open.
let playlistRevisionCheckPending = false;
function showPlaylistExternalChange(editor) {
  if (editor.querySelector('[data-playlist-external-change]')) return;
  const notice = document.createElement('div');
  notice.dataset.playlistExternalChange = '';
  notice.className = 'playlist-legacy-footer-notice';
  notice.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = 'Esta playlist foi alterada em outra sessão. Recarregue para ver a versão atual.';
  const reload = document.createElement('button');
  reload.type = 'button';
  reload.className = 'btn btn-secondary';
  reload.textContent = 'Recarregar';
  reload.addEventListener('click', async () => {
    if (playlistDraftDirty && !window.confirm('Descartar as alterações locais e carregar a versão atual?')) return;
    playlistDraftDirty = false;
    clearPreloadedRequestCache();
    await refreshPlaylistEditor();
  });
  notice.append(text, reload);
  editor.prepend(notice);
}
async function checkPlaylistExternalChanges() {
  const editor = document.querySelector('[data-playlist-editor]');
  if (!editor || document.hidden || playlistRevisionCheckPending || !editor.dataset.playlistVersion) return;
  if (editor.querySelector('.is-dragging') || editor.querySelector('[data-playlist-save-status].is-saving')) return;
  playlistRevisionCheckPending = true;
  try {
    const base = playlistBase(editor.dataset.orgId);
    const result = await request(`${base}/playlists/${encodeURIComponent(editor.dataset.playlistId)}/revision`, { cache: 'no-store' });
    if (!editor.isConnected || Number(result.version) === Number(editor.dataset.playlistVersion)) return;
    if (playlistDraftDirty) { showPlaylistExternalChange(editor); return; }
    const selected = editor.querySelector('[data-action="playlist-region-select"][aria-pressed="true"]')?.dataset.zoneId;
    const revision = playlistDraftRevision;
    clearPreloadedRequestCache();
    await refreshPlaylistEditor({ guard: true, revision });
    if (selected) document.querySelector(`[data-playlist-editor] [data-action="playlist-region-select"][data-zone-id="${CSS.escape(selected)}"]`)?.click();
  } catch (_) {
    // Network interruptions are retried on the next check.
  } finally { playlistRevisionCheckPending = false; }
}
window.setInterval(checkPlaylistExternalChanges, 3000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkPlaylistExternalChanges(); });

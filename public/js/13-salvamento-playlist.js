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
    } catch (error) {
      playlistDraftDirty = true;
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
let replayPlaylistSourceClick = false;
document.getElementById('content').addEventListener('click', async (event) => {
  const source = event.target.closest('[data-playlist-editor-source]');
  if (!source || !playlistDraftDirty || replayPlaylistSourceClick) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  try {
    await savePlaylistEditor({ refresh: false });
    if (!source.isConnected) return;
    replayPlaylistSourceClick = true;
    source.click();
  } catch (error) {
    toast(error.message, true);
  } finally {
    replayPlaylistSourceClick = false;
  }
}, true);

/* Template composto: arte de um lado e um vídeo do outro, tocado do cache do aparelho (arquivo da biblioteca, nunca ao vivo). */
localizedText("Template com vídeo", "Template with video", "Plantilla con video");
localizedText("Monta uma playlist com uma arte e um vídeo lado a lado. O vídeo é um arquivo da biblioteca e toca offline.", "Builds a playlist with artwork and a video side by side. The video is a library file and plays offline.", "Crea una lista con una pieza gráfica y un video lado a lado. El video es un archivo de la biblioteca y se reproduce sin conexión.");
localizedText("Nome da playlist", "Playlist name", "Nombre de la lista");
localizedText("Disposição", "Layout", "Disposición");
localizedText("Arte à esquerda, vídeo à direita", "Artwork left, video right", "Arte a la izquierda, video a la derecha");
localizedText("Arte em cima, vídeo embaixo", "Artwork on top, video below", "Arte arriba, video abajo");
localizedText("Arte (imagem da biblioteca)", "Artwork (library image)", "Arte (imagen de la biblioteca)");
localizedText("Vídeo da biblioteca", "Library video", "Video de la biblioteca");
localizedText("Importar de um link direto", "Import from a direct link", "Importar desde un enlace directo");
localizedText("Link https direto de um arquivo MP4 (até 150 MB)", "Direct https link to an MP4 file (up to 150 MB)", "Enlace https directo a un archivo MP4 (hasta 150 MB)");
localizedText("Links do YouTube, Vimeo e redes sociais não são importados. Envie o arquivo do vídeo para a biblioteca ou use o link direto do MP4.", "YouTube, Vimeo and social network links are not imported. Upload the video file to the library or use the direct MP4 link.", "Los enlaces de YouTube, Vimeo y redes sociales no se importan. Suba el archivo de video a la biblioteca o use el enlace directo del MP4.");
localizedText("Escolha uma arte e um vídeo (da biblioteca ou por link).", "Choose artwork and a video (from the library or by link).", "Elija una arte y un video (de la biblioteca o por enlace).");
localizedText("Sem imagens na biblioteca. Crie uma arte em um template ou envie uma imagem.", "No images in the library. Create artwork from a template or upload an image.", "No hay imágenes en la biblioteca. Cree una arte desde una plantilla o suba una imagen.");
localizedText("Playlist criada com arte e vídeo.", "Playlist created with artwork and video.", "Lista creada con arte y video.");
localizedText("Não foi possível importar o vídeo desse link. Confira se é um link direto de MP4.", "Could not import the video from that link. Check that it is a direct MP4 link.", "No se pudo importar el video de ese enlace. Compruebe que sea un enlace directo de MP4.");
localizedText("Não foi possível criar a playlist.", "Could not create the playlist.", "No se pudo crear la lista.");
localizedText("https://…/video.mp4", "https://…/video.mp4", "https://…/video.mp4");
localizedText("Criar playlist", "Create playlist", "Crear lista");
localizedText("Escolher da biblioteca", "Choose from library", "Elegir de la biblioteca");

function templateVideoOptions(assets, type) {
  return assets.filter((asset) => asset.media_type === type).map((asset) => `<option value="${escapeHtml(asset.id)}">${escapeHtml(asset.original_filename || asset.id)}</option>`).join('');
}

async function templateVideoModal() {
  const t = (text) => escapeHtml(translateText(text));
  const library = await request('/api/org/media?includeFolders=1');
  const assets = library.assets || [];
  const images = templateVideoOptions(assets, 'IMAGE');
  const videos = templateVideoOptions(assets, 'VIDEO');
  if (!images) { toast(translateText('Sem imagens na biblioteca. Crie uma arte em um template ou envie uma imagem.')); return; }
  const body = `<div class="comm-modal-form tplvid-form">
    <p class="muted">${t('Monta uma playlist com uma arte e um vídeo lado a lado. O vídeo é um arquivo da biblioteca e toca offline.')}</p>
    <div class="field"><label>${t('Nome da playlist')}</label><input name="name" required maxlength="120"></div>
    <div class="field"><label>${t('Disposição')}</label><select name="layout"><option value="split">${t('Arte à esquerda, vídeo à direita')}</option><option value="vertical-split">${t('Arte em cima, vídeo embaixo')}</option></select></div>
    <div class="field"><label>${t('Arte (imagem da biblioteca)')}</label><select name="art">${images}</select></div>
    <div class="field"><label>${t('Vídeo da biblioteca')}</label><select name="video"><option value="">—</option>${videos}</select></div>
    <div class="field"><label>${t('Importar de um link direto')}</label><input name="videoUrl" type="url" placeholder="https://…/video.mp4" aria-label="${t('Link https direto de um arquivo MP4 (até 150 MB)')}"><small class="muted">${t('Links do YouTube, Vimeo e redes sociais não são importados. Envie o arquivo do vídeo para a biblioteca ou use o link direto do MP4.')}</small></div>
  </div>`;
  openModal(translateText('Template com vídeo'), body, translateText('Criar playlist'), async (form) => {
    const name = String(form.get('name') || '').trim();
    const url = String(form.get('videoUrl') || '').trim();
    let videoId = String(form.get('video') || '');
    const artId = String(form.get('art') || '');
    if (!name || !artId || (!videoId && !url)) throw new Error(translateText('Escolha uma arte e um vídeo (da biblioteca ou por link).'));
    if (url) {
      try { videoId = (await request('/api/org/media/import-url', { method: 'POST', body: JSON.stringify({ url }) })).assets?.[0]?.id || ''; }
      catch (_) { throw new Error(translateText('Não foi possível importar o vídeo desse link. Confira se é um link direto de MP4.')); }
    }
    if (!videoId) throw new Error(translateText('Não foi possível importar o vídeo desse link. Confira se é um link direto de MP4.'));
    try {
      const layout = String(form.get('layout') || 'split');
      const created = await request('/api/org/playlists', { method: 'POST', body: JSON.stringify({ name, items: [{ mediaAssetId: artId, durationSeconds: 15, zoneId: 'main' }, { mediaAssetId: videoId, durationSeconds: -1, zoneId: 'secondary' }] }) });
      const frame = await request('/api/org/techplay/modules/frame/resources', { method: 'POST', body: JSON.stringify({ name: `${name} · ${layout}`, resourceType: 'layout', config: { layoutKey: layout === 'vertical-split' ? 'vertical-split' : 'split' } }) });
      await request(`/api/org/techplay/modules/frame/resources/${encodeURIComponent(frame.resource.id)}/attach-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: created.playlist.id }) });
      toast(translateText('Playlist criada com arte e vídeo.'));
      state.view = 'playlists'; state.playlistId = created.playlist.id;
      await renderView();
    } catch (_) { throw new Error(translateText('Não foi possível criar a playlist.')); }
  });
}

const templateVideoBaseShell = contentTemplatesShellMarkup;
contentTemplatesShellMarkup = function contentTemplatesShellMarkupWithVideo(inPlaylistContext = false) {
  const html = templateVideoBaseShell(inPlaylistContext);
  if (inPlaylistContext || state.user?.commercialProfile) return html;
  const label = escapeHtml(translateText('Template com vídeo'));
  const btn = `<button type="button" class="btn btn-secondary" data-tplvid-open>${icon('video')}${label}</button>`;
  if (html.includes('<div class="actions">')) {
    return html.replace('<div class="actions">', `<div class="actions">${btn}`);
  }
  return html.replace(/(<div class="view-header"><div>[\s\S]*?<\/div>)(<\/div>\s*<section)/, `$1<div class="actions">${btn}</div>$2`);
};

document.addEventListener('click', (event) => {
  if (event.target instanceof Element && event.target.closest('[data-tplvid-open]')) templateVideoModal().catch((error) => toast(error.message || translateText('Não foi possível criar a playlist.')));
});

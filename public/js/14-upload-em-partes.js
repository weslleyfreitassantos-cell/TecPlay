let activeMediaUpload = null;
Object.assign(LANGUAGE_TRANSLATIONS.en, { 'Cancelar envio': 'Cancel upload', 'Envio cancelado': 'Upload cancelled' });
Object.assign(LANGUAGE_TRANSLATIONS.es, { 'Cancelar envio': 'Cancelar envío', 'Envio cancelado': 'Envío cancelado' });
document.addEventListener('click', (event) => {
  if (!event.target.closest('[data-upload-cancel]') || !activeMediaUpload?.cancellable) return;
  activeMediaUpload.controller.abort();
});
function uploadFileMime(file) {
  const extensions = { mp4: 'video/mp4', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', mp3: 'audio/mpeg' };
  const inferred = extensions[String(file.name || '').split('.').pop().toLowerCase()];
  return inferred || file.type || '';
}
function sendUploadPart(url, blob, onProgress, signal) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.withCredentials = true;
    xhr.timeout = 180000;
    const abort = () => xhr.abort();
    signal?.addEventListener('abort', abort, { once: true });
    xhr.addEventListener('loadend', () => signal?.removeEventListener('abort', abort));
    xhr.addEventListener('abort', () => reject(new Error('Envio cancelado.')));
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    const headers = typeof tabRequestHeaders === 'function' ? tabRequestHeaders() : {};
    Object.entries(headers).forEach(([key, value]) => { if (value != null) xhr.setRequestHeader(key, String(value)); });
    xhr.upload.addEventListener('progress', (event) => onProgress(Math.min(blob.size, event.loaded)));
    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let body = {};
      try { body = JSON.parse(xhr.responseText || '{}'); } catch (_) {}
      const error = new Error(body.message || CLIENT_ERROR_MESSAGE);
      error.retryable = xhr.status >= 500 || xhr.status === 429;
      reject(error);
    });
    const failed = () => { const error = new Error('A conexão com o servidor foi interrompida.'); error.retryable = true; reject(error); };
    xhr.addEventListener('error', failed);
    xhr.addEventListener('timeout', failed);
    if (signal?.aborted) { reject(new Error('Envio cancelado.')); return; }
    xhr.send(blob);
  });
}
async function uploadPlaylistFilesInParts(files, orgId, folderId = '', signal) {
  if (files.length > 30) throw new Error('Envie até 30 arquivos por vez.');
  const base = playlistBase(orgId) + '/media/uploads';
  const total = files.reduce((sum, file) => sum + file.size, 0);
  let completed = 0;
  const assets = [];
  let activeUrl = '';
  try {
    for (const file of files) {
      if (signal?.aborted) throw new Error('Envio cancelado.');
      if (activeMediaUpload) activeMediaUpload.cancellable = true;
      const detail = file.name;
      const progress = (bytes, title = 'Enviando arquivos…') => renderUploadProgressToast({
        title, detail, percent: Math.min(99, Math.floor((completed + bytes) * 100 / Math.max(1, total))), status: 'uploading'
      });
      progress(0);
      const { uploadId, chunkSize } = await request(base, { method: 'POST', signal, body: JSON.stringify({
        name: file.name, mimeType: uploadFileMime(file), size: file.size, folderId
      }) });
      activeUrl = base + '/' + encodeURIComponent(uploadId);
      for (let start = 0, part = 0; start < file.size; start += chunkSize, part++) {
        const blob = file.slice(start, Math.min(file.size, start + chunkSize));
        for (let attempt = 0; ; attempt++) {
          try {
            await sendUploadPart(activeUrl + '/parts/' + part, blob, loaded => progress(start + loaded), signal);
            break;
          } catch (error) {
            if (signal?.aborted || !error.retryable || attempt >= 2) throw error;
            progress(start, 'Reconectando…');
            await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
          }
        }
      }
      if (signal?.aborted) throw new Error('Envio cancelado.');
      if (activeMediaUpload) activeMediaUpload.cancellable = false;
      renderUploadProgressToast({ title: 'Processando arquivo…', detail, percent: Math.min(99, Math.floor((completed + file.size) * 100 / Math.max(1, total))), status: 'uploading' });
      const result = await request(activeUrl + '/complete', { method: 'POST', body: '{}' });
      activeUrl = '';
      assets.push(...(result.assets || []));
      completed += file.size;
    }
    renderUploadProgressToast({ title: 'Envio concluído', detail: files.length === 1 ? files[0].name : files.length + ' arquivos', percent: 100, status: 'done' });
    return assets;
  } catch (error) {
    if (signal?.aborted) {
      if (activeUrl) void request(activeUrl, { method: 'DELETE' }).catch(() => {});
      throw new Error('Envio cancelado.');
    }
    renderUploadProgressToast({ title: 'Falha no envio', detail: error.message || CLIENT_ERROR_MESSAGE, percent: Math.floor(completed * 100 / Math.max(1, total)), status: 'error' });
    throw error;
  }
}

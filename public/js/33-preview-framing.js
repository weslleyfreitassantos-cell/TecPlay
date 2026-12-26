// Shared framing for playlist cards and simulated terminal playback.
function previewFramingOptions(fit, position = {}) {
  const mode = ['fill', 'contain', 'stretch'].includes(fit) ? fit : 'contain';
  const coordinate = value => Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 50;
  return { mode, objectFit: { fill: 'cover', contain: 'contain', stretch: 'fill' }[mode],
    objectPosition: `${coordinate(position?.x)}% ${coordinate(position?.y)}%` };
}
function previewFramingMarkup(url, type, fit, position) {
  const { mode, objectFit, objectPosition } = previewFramingOptions(fit, position);
  const src = escapeHtml(url);
  const backdrop = mode !== 'contain' ? '' : type === 'VIDEO'
    ? '<canvas class="preview-framed-backdrop" aria-hidden="true"></canvas>'
    : `<img class="preview-framed-backdrop" src="${src}" alt="" loading="lazy" aria-hidden="true">`;
  const style = `--preview-fit:${objectFit};--preview-position:${objectPosition};object-fit:${objectFit};object-position:${objectPosition}`;
  const foreground = type === 'VIDEO'
    ? `<video class="preview-framed-foreground" style="${style}" muted preload="metadata" playsinline data-video-thumbnail src="${src}"></video>`
    : `<img class="preview-framed-foreground" style="${style}" src="${src}" alt="" loading="lazy">`;
  return `<span class="preview-framed-media">${backdrop}${foreground}</span>`;
}
function mountPreviewFraming(slot, media, fit, position) {
  const { mode, objectFit, objectPosition } = previewFramingOptions(fit, position);
  const frame = document.createElement('span');
  frame.className = 'preview-framed-media';
  media.className = 'preview-framed-foreground';
  media.style.setProperty('--preview-fit', objectFit);
  media.style.setProperty('--preview-position', objectPosition);
  media.style.objectFit = objectFit;
  media.style.objectPosition = objectPosition;
  if (mode === 'contain') {
    const backdrop = document.createElement(media.tagName === 'VIDEO' ? 'canvas' : 'img');
    backdrop.className = 'preview-framed-backdrop';
    backdrop.setAttribute('aria-hidden', 'true');
    if (backdrop.tagName === 'IMG') { backdrop.alt = ''; backdrop.src = media.src; }
    frame.append(backdrop);
  }
  frame.append(media);
  slot.replaceChildren(frame);
}
function paintPreviewFramingVideo(event) {
  const video = event.target;
  if (video?.tagName !== 'VIDEO' || !video.classList.contains('preview-framed-foreground') || !video.videoWidth) return;
  const canvas = video.parentElement?.querySelector(':scope > canvas.preview-framed-backdrop');
  if (!canvas) return;
  try {
    const scale = Math.min(1, 240 / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    canvas.getContext('2d')?.drawImage(video, 0, 0, width, height);
  } catch (_) { /* Media can be unavailable during seeking. */ }
}
['loadeddata', 'seeked', 'timeupdate'].forEach(type => document.addEventListener(type, paintPreviewFramingVideo, true));

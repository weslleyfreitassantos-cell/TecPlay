// Arquivos de mídia no disco: caminho, tipo, hash e metadados de vídeo.
const crypto = require('node:crypto');
const os = require('node:os');
const { execFile } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const { promisify } = require('node:util');

const MEDIA_ROOT = path.resolve(process.env.MEDIA_DATA_DIR || path.join(__dirname, '..', '..', 'data', 'media'));
const execFileAsync = promisify(execFile);
function mediaStoragePath(storageKey) {
  const resolved = path.resolve(MEDIA_ROOT, storageKey || '');
  return resolved.startsWith(`${MEDIA_ROOT}${path.sep}`) ? resolved : null;
}

function isRemoteMediaAsset(asset) {
  return Boolean(asset?.remote_source_id && asset?.remote_file_id && asset?.remote_public_token);
}

function mediaExtension(mimeType) {
  return ({ 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'video/mp4': '.mp4', 'audio/mpeg': '.mp3' })[mimeType] || null;
}

function mediaTypeForMime(mimeType) {
  return mimeType === 'video/mp4' ? 'VIDEO' : mimeType === 'audio/mpeg' ? 'AUDIO' : ['image/png', 'image/jpeg', 'image/webp'].includes(mimeType) ? 'IMAGE' : 'FILE';
}

function mediaUploadExtension(file, mimeType) {
  const known = mediaExtension(mimeType);
  if (known) return known;
  const extension = path.extname(file?.originalname || '').toLowerCase();
  return /^\.[a-z0-9]{1,16}$/.test(extension) ? extension : '.bin';
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}


function isWithinFullHd(width, height) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return false;
  return (w <= 1920 && h <= 1080) || (w <= 1080 && h <= 1920);
}

// A resolução exibida considera a rotação gravada no contêiner MP4.
function videoMetadataFromProbe(probe) {
  const stream = probe?.streams?.[0] || {};
  const positive = (value) => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null;
  let width = positive(stream.width), height = positive(stream.height);
  const rotation = Number(stream.side_data_list?.find((entry) => entry.rotation != null)?.rotation ?? stream.tags?.rotate ?? 0);
  if (Math.abs(rotation) % 180 === 90) [width, height] = [height, width];
  return { width, height, duration: positive(stream.duration) || positive(probe?.format?.duration) };
}

async function readVideoMetadata(source) {
  let temporaryDirectory = '';
  try {
    let input = source;
    if (Buffer.isBuffer(source)) {
      temporaryDirectory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tecplay-video-'));
      input = path.join(temporaryDirectory, 'source.mp4');
      await fs.promises.writeFile(input, source);
    }
    const { stdout } = await execFileAsync(process.env.FFPROBE_PATH || 'ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,duration:stream_tags=rotate:stream_side_data=rotation:format=duration', '-of', 'json', input], { windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 });
    return videoMetadataFromProbe(JSON.parse(stdout || '{}'));
  } catch (_) {
    return {};
  } finally {
    if (temporaryDirectory) await fs.promises.rm(temporaryDirectory, { recursive: true, force: true }).catch(() => {});
  }
}

async function cleanupStaleMediaUploads({ ttlMs = 24 * 60 * 60 * 1000, now = Date.now() } = {}) {
  for (const root of [path.join(MEDIA_ROOT, '.incoming'), path.join(MEDIA_ROOT, '.uploads')]) {
    const entries = await fs.promises.readdir(root, { withFileTypes: true }).catch(() => []);
    await Promise.all(entries.map(async (entry) => {
      const target = path.join(root, entry.name);
      const stat = await fs.promises.stat(target).catch(() => null);
      if (stat && now - stat.mtimeMs > ttlMs) await fs.promises.rm(target, { recursive: entry.isDirectory(), force: true }).catch(() => {});
    }));
  }
}

module.exports = { MEDIA_ROOT, execFileAsync, mediaStoragePath, isRemoteMediaAsset, mediaExtension, mediaTypeForMime, mediaUploadExtension, sha256File, isWithinFullHd, readVideoMetadata, videoMetadataFromProbe, cleanupStaleMediaUploads };

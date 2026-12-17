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

async function readVideoMetadata(source) {
  let temporaryFile = '';
  try {
    let input = source;
    if (Buffer.isBuffer(source)) {
      const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tecplay-video-'));
      temporaryFile = path.join(directory, 'source.mp4');
      await fs.promises.writeFile(temporaryFile, source);
      input = temporaryFile;
    }
    const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,duration', '-of', 'json', input], { windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 });
    const stream = JSON.parse(stdout || '{}').streams?.[0] || {};
    return {
      width: Number.isFinite(Number(stream.width)) ? Number(stream.width) : null,
      height: Number.isFinite(Number(stream.height)) ? Number(stream.height) : null,
      duration: Number.isFinite(Number(stream.duration)) ? Number(stream.duration) : null
    };
  } catch (_) {
    return {};
  } finally {
    if (temporaryFile) await fs.promises.rm(path.dirname(temporaryFile), { recursive: true, force: true }).catch(() => {});
  }
}

module.exports = { MEDIA_ROOT, execFileAsync, mediaStoragePath, isRemoteMediaAsset, mediaExtension, mediaTypeForMime, mediaUploadExtension, sha256File, isWithinFullHd, readVideoMetadata };

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream/promises');

const CHUNK_SIZE = 4 * 1024 * 1024;
const MAX_SIZE = 8 * 1024 * 1024 * 1024;
const MIME_TYPES = new Set(['video/mp4', 'image/png', 'image/jpeg', 'image/webp', 'audio/mpeg']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

module.exports = function registerChunkUploads(ctx, base, middleware, organizationId) {
  const root = path.join(ctx.MEDIA_ROOT, '.uploads');
  const finishing = new Set();
  const fail = (res, status, code, message) => ctx.fail(res, status, code, message);
  async function locate(req, res) {
    const id = req.params.uploadId;
    if (!UUID.test(id || '')) { fail(res, 404, 'UPLOAD_NOT_FOUND', 'Envio não encontrado.'); return null; }
    const dir = path.join(root, id);
    let meta;
    try { meta = JSON.parse(await fs.promises.readFile(path.join(dir, 'meta.json'), 'utf8')); }
    catch { fail(res, 404, 'UPLOAD_NOT_FOUND', 'Envio não encontrado.'); return null; }
    if (meta.orgId !== organizationId(req)) { fail(res, 403, 'UPLOAD_SCOPE_FORBIDDEN', 'Envio fora do escopo da empresa.'); return null; }
    return { id, dir, meta };
  }
  ctx.app.post(base, ...middleware, async (req, res) => {
    const { name, mimeType, size, folderId } = req.body || {};
    const orgId = organizationId(req);
    if (!orgId || !(await ctx.organizationExists(orgId))) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    if (typeof name !== 'string' || !name.trim() || (folderId && typeof folderId !== 'string') || !MIME_TYPES.has(mimeType) || !Number.isSafeInteger(size) || size <= 0 || size > MAX_SIZE)
      return fail(res, 400, 'INVALID_UPLOAD', 'Arquivo ou tamanho inválido.');
    if (folderId && !(await ctx.get(ctx.db, 'SELECT id FROM media_folders WHERE id=? AND organization_id=?', [folderId, orgId])))
      return fail(res, 403, 'MEDIA_FOLDER_SCOPE_FORBIDDEN', 'Pasta fora do escopo da empresa.');
    await fs.promises.mkdir(root, { recursive: true });
    const used = await ctx.get(ctx.db, 'SELECT COALESCE(SUM(size_bytes),0) AS used_bytes FROM media_assets WHERE organization_id=?', [orgId]);
    const quota = await ctx.organizationStorageQuota(orgId);
    if (Number(used?.used_bytes || 0) + size > quota) return fail(res, 413, 'STORAGE_QUOTA_EXCEEDED', 'A cota de armazenamento desta empresa foi atingida.');
    // Remove abandoned uploads after the configured TTL.
    const entries = await fs.promises.readdir(root, { withFileTypes: true });
    await Promise.all(entries.filter(e => e.isDirectory() && UUID.test(e.name)).map(async e => {
      const dir = path.join(root, e.name);
      const stat = await fs.promises.stat(dir).catch(() => null);
      if (stat && Date.now() - stat.mtimeMs > ctx.uploadTempTtlMs && !finishing.has(e.name)) await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
    }));
    const id = crypto.randomUUID(), dir = path.join(root, id);
    await fs.promises.mkdir(dir);
    await fs.promises.writeFile(path.join(dir, 'meta.json'), JSON.stringify({ orgId, name: path.basename(name).slice(0, 240), mimeType, size, folderId: folderId || '' }));
    return ctx.ok(res, { uploadId: id, chunkSize: CHUNK_SIZE });
  });
  ctx.app.put(base + '/:uploadId/parts/:part', ...middleware, async (req, res) => {
    const upload = await locate(req, res); if (!upload) return;
    const index = Number(req.params.part), count = Math.ceil(upload.meta.size / CHUNK_SIZE);
    if (!/^\d+$/.test(req.params.part) || !Number.isSafeInteger(index) || index < 0 || index >= count || finishing.has(upload.id))
      return fail(res, 400, 'INVALID_UPLOAD_PART', 'Parte inválida.');
    const expected = Math.min(CHUNK_SIZE, upload.meta.size - index * CHUNK_SIZE);
    const chunks = []; let length = 0;
    for await (const chunk of req) {
      length += chunk.length;
      if (length > expected) return fail(res, 413, 'UPLOAD_PART_TOO_LARGE', 'Parte maior que o esperado.');
      chunks.push(chunk);
    }
    if (length !== expected) return fail(res, 400, 'INVALID_UPLOAD_PART', 'Parte incompleta.');
    const temp = path.join(upload.dir, crypto.randomUUID() + '.tmp');
    await fs.promises.writeFile(temp, Buffer.concat(chunks));
    await fs.promises.rename(temp, path.join(upload.dir, String(index) + '.part'));
    return ctx.ok(res, { part: index });
  });
  ctx.app.delete(base + '/:uploadId', ...middleware, async (req, res) => {
    const upload = await locate(req, res); if (!upload) return;
    if (finishing.has(upload.id)) return fail(res, 409, 'UPLOAD_BUSY', 'Envio em processamento.');
    await fs.promises.rm(upload.dir, { recursive: true, force: true });
    return ctx.ok(res, { cancelled: true });
  });
  ctx.app.post(base + '/:uploadId/complete', ...middleware, async (req, res) => {
    const upload = await locate(req, res); if (!upload) return;
    if (finishing.has(upload.id)) return fail(res, 409, 'UPLOAD_BUSY', 'Envio em processamento.');
    finishing.add(upload.id);
    const assembled = path.join(upload.dir, 'assembled');
    try {
      const count = Math.ceil(upload.meta.size / CHUNK_SIZE);
      for (let i = 0; i < count; i++) {
        const stat = await fs.promises.stat(path.join(upload.dir, i + '.part')).catch(() => null);
        if (!stat || stat.size !== Math.min(CHUNK_SIZE, upload.meta.size - i * CHUNK_SIZE))
          return fail(res, 400, 'UPLOAD_INCOMPLETE', 'Envio incompleto.');
      }
      async function* parts() {
        for (let i = 0; i < count; i++) yield* fs.createReadStream(path.join(upload.dir, i + '.part'));
      }
      await pipeline(parts(), fs.createWriteStream(assembled));
      req.files = [{ path: assembled, originalname: upload.meta.name, mimetype: upload.meta.mimeType, size: upload.meta.size }];
      req.body = { folderId: upload.meta.folderId };
      const prefix = req.path.split('/uploads/')[0];
      await ctx.saveMediaUploads(req, res, upload.meta.orgId, prefix);
      if (res.statusCode < 400) await fs.promises.rm(upload.dir, { recursive: true, force: true });
    } finally {
      finishing.delete(upload.id);
      await fs.promises.rm(assembled, { force: true }).catch(() => {});
    }
  });
};

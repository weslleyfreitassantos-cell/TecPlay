// Biblioteca de mídias: arquivos, pastas e miniaturas.
// Funções que antes ficavam dentro de createApp. ctx dá acesso às demais variáveis e funções de createApp.
module.exports = function create(ctx) {
  const storageLocks = new Map();
  async function withStorageLock(orgId, work) {
    const previous = storageLocks.get(orgId) || Promise.resolve();
    let release;
    const token = new Promise((resolve) => { release = resolve; });
    const queued = previous.then(() => token);
    storageLocks.set(orgId, queued);
    await previous;
    try { return await work(); } finally { release(); if (storageLocks.get(orgId) === queued) storageLocks.delete(orgId); }
  }
  async function assertStorageCapacity(orgId, additionalBytes) {
    const used = await ctx.get(ctx.db, 'SELECT COALESCE(SUM(size_bytes),0) AS used_bytes FROM media_assets WHERE organization_id=?', [orgId]);
    const quota = await ctx.organizationStorageQuota(orgId);
    if (Number(used?.used_bytes || 0) + Math.max(0, Number(additionalBytes || 0)) > quota) {
      const error = new Error('A cota de armazenamento desta empresa foi atingida.');
      error.statusCode = 413; error.code = 'STORAGE_QUOTA_EXCEEDED'; throw error;
    }
  }
  // Limita o número de processos ffprobe, inclusive entre requisições simultâneas.
  const probes = new Map(), failedProbes = new Map(), probeQueue = [];
  let activeProbes = 0;
  function enqueueProbe(work) {
    return new Promise((resolve, reject) => {
      const start = () => {
        activeProbes++;
        Promise.resolve().then(work).then(resolve, reject).finally(() => {
          activeProbes--;
          if (probeQueue.length) probeQueue.shift()();
        });
      };
      if (activeProbes < 4) start(); else probeQueue.push(start);
    });
  }
  async function hydrateVideoMetadata(asset) {
    if (asset.media_type !== 'VIDEO' || (asset.video_metadata_version >= 1 && asset.width > 0 && asset.height > 0) || ctx.isRemoteMediaAsset(asset)) return;
    const key = asset.id + ':' + asset.storage_key;
    if ((failedProbes.get(key) || 0) > Date.now()) return;
    if (!probes.has(key)) {
      const pending = enqueueProbe(async () => {
        const file = ctx.mediaStoragePath(asset.storage_key);
        if (!file || !ctx.fs.existsSync(file)) return null;
        const metadata = await ctx.readVideoMetadata(file);
        if (!metadata.width || !metadata.height) return null;
        await ctx.run(ctx.db, 'UPDATE media_assets SET width=?,height=?,duration=COALESCE(?,duration),video_metadata_version=1 WHERE id=? AND storage_key=? AND sha256=?', [metadata.width, metadata.height, metadata.duration || null, asset.id, asset.storage_key, asset.sha256]);
        return metadata;
      }).catch(() => null).then((metadata) => {
        if (!metadata) {
          failedProbes.set(key, Date.now() + 300000);
          if (failedProbes.size > 2000) failedProbes.delete(failedProbes.keys().next().value);
        }
        return metadata;
      }).finally(() => probes.delete(key));
      probes.set(key, pending);
    }
    const metadata = await probes.get(key);
    if (metadata) Object.assign(asset, { width: metadata.width, height: metadata.height, duration: metadata.duration || asset.duration, video_metadata_version: 1 });
  }
  async function mediaRows(orgId, folderId = null, includeFolders = false, mediaType = null) {
    const params = [];
    const clauses = [];
    if (mediaType === 'IMAGE') clauses.push("ma.media_type='IMAGE'");
    if (orgId) { clauses.push('ma.organization_id=?'); params.push(orgId); }
    if (folderId) { clauses.push('ma.folder_id=?'); params.push(folderId); }
    else if (!includeFolders) clauses.push('ma.folder_id IS NULL');
    clauses.push('NOT EXISTS (SELECT 1 FROM news_items generated_news WHERE generated_news.rendered_asset_id=ma.id)');
    // Aggregate once per asset and restrict all usage branches to the requested organization.
    const scope = orgId ? 'WHERE p.organization_id=?' : '';
    const footerScope = orgId ? 'AND pmr.organization_id=?' : '';
    const usageParams = orgId ? [orgId, orgId] : [];
    const assets = await ctx.all(ctx.db, `WITH footer_links AS (
      SELECT pmr.playlist_id, pmr.organization_id,
        CASE WHEN r.module_key='frame' THEN json_extract(r.config_json,'$.footer') ELSE r.config_json END AS cfg
      FROM playlist_techplay_module_resources pmr
      JOIN techplay_module_resources r ON r.id=pmr.resource_id AND r.organization_id=pmr.organization_id
      WHERE r.module_key IN ('frame','footer') AND r.status='ACTIVE' AND json_valid(r.config_json) ${footerScope}
    ), usage AS (
      SELECT pi.media_asset_id AS asset_id, p.id AS playlist_id, p.name, 0 AS via_footer, p.organization_id
      FROM playlist_items pi JOIN playlists p ON p.id=pi.playlist_id ${scope}
      UNION ALL
      SELECT json_extract(cfg,'$.logoAssetId'), p.id, p.name, 1, p.organization_id
      FROM footer_links f JOIN playlists p ON p.id=f.playlist_id AND p.organization_id=f.organization_id
      WHERE json_valid(cfg) AND json_extract(cfg,'$.enabled') IN (1,'true')
        AND json_extract(cfg,'$.logoAssetId') IS NOT NULL AND (
          (json_extract(cfg,'$.layoutStyle')='canvas' AND EXISTS (SELECT 1 FROM json_each(cfg,'$.canvasLayers') WHERE json_extract(value,'$.type')='logo'))
          OR (json_extract(cfg,'$.layoutStyle')='modular' AND EXISTS (SELECT 1 FROM json_each(cfg,'$.blocks') WHERE json_extract(value,'$.type')='logo'))
          OR (COALESCE(json_extract(cfg,'$.layoutStyle'),'classic') NOT IN ('canvas','modular')
            AND EXISTS (SELECT 1 FROM json_each(cfg,'$.widgets') WHERE value='logo'))
        )
    ), usage_totals AS (
      SELECT asset_id, organization_id, COUNT(DISTINCT playlist_id) AS playlist_count,
        GROUP_CONCAT(DISTINCT name) AS playlist_names,
        COUNT(DISTINCT CASE WHEN via_footer=1 THEN playlist_id END) AS footer_playlist_count
      FROM usage GROUP BY asset_id, organization_id
    ), templates AS (
      SELECT DISTINCT json_extract(CASE WHEN json_valid(config_json) THEN config_json ELSE '{}' END,'$.renderedAssetId') AS asset_id
      FROM techplay_module_resources WHERE module_key='template' ${orgId ? 'AND organization_id=?' : ''}
    ) SELECT ma.*, mf.name AS folder_name, o.name AS organization_name,
      COALESCE(u.playlist_count,0) AS playlist_references, COALESCE(u.playlist_count,0) AS playlist_count,
      u.playlist_names, COALESCE(u.footer_playlist_count,0) AS footer_playlist_count,
      CASE WHEN t.asset_id IS NULL THEN 0 ELSE 1 END AS is_template
      FROM media_assets ma JOIN organizations o ON o.id=ma.organization_id
      LEFT JOIN media_folders mf ON mf.id=ma.folder_id
      LEFT JOIN usage_totals u ON u.asset_id=ma.id AND u.organization_id=ma.organization_id LEFT JOIN templates t ON t.asset_id=ma.id
      WHERE ${clauses.join(' AND ')} ORDER BY ma.created_at DESC, ma.id DESC`,
      [...usageParams, ...(orgId ? [orgId] : []), ...params]);
    await Promise.all(assets.map(hydrateVideoMetadata));
    return assets;
  }

  async function mediaAssetsByIds(orgId, assetIds) {
    const ids = [...new Set((assetIds || []).map((value) => ctx.clean(value, 100)).filter(Boolean))];
    if (!ids.length) return [];
    const placeholders = ids.map(() => '?').join(',');
    return ctx.all(ctx.db, `SELECT ma.*, mf.name AS folder_name, o.name AS organization_name,
      (SELECT COUNT(*) FROM playlist_items pi WHERE pi.media_asset_id=ma.id) AS playlist_references
      FROM media_assets ma JOIN organizations o ON o.id=ma.organization_id LEFT JOIN media_folders mf ON mf.id=ma.folder_id
      WHERE ma.organization_id=? AND ma.id IN (${placeholders})`, [orgId, ...ids]);
  }

  function mediaFolderTranslations(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const translations = {};
    for (const language of ['en', 'es']) {
      const label = ctx.clean(value[language], 120);
      if (label) translations[language] = label;
    }
    return Object.keys(translations).length ? JSON.stringify(translations) : null;
  }

  async function mediaFolders(orgId) {
    const params = [];
    const where = orgId ? 'WHERE mf.organization_id=?' : '';
    if (orgId) params.push(orgId);
    return ctx.all(ctx.db, `SELECT mf.*, o.name AS organization_name,
      (SELECT COUNT(*) FROM media_assets ma WHERE ma.folder_id=mf.id) AS asset_count
      FROM media_folders mf JOIN organizations o ON o.id=mf.organization_id ${where} ORDER BY mf.name COLLATE NOCASE`, params);
  }

  function mediaPublic(asset, prefix = '/api/org/media') {
    if (!asset) return null;
    const { remote_public_token: _remoteToken, remote_source_id: _remoteSourceId, remote_file_id: _remoteFileId, ...safeAsset } = asset;
    try { safeAsset.schedule = asset.schedule_json ? JSON.parse(asset.schedule_json) : null; } catch (_) { safeAsset.schedule = null; }
    delete safeAsset.schedule_json;
    const version = encodeURIComponent(String(asset.updated_at || asset.created_at || ''));
    return { ...safeAsset, url: `${prefix}/${encodeURIComponent(asset.id)}/file`, thumbnail_url: asset.media_type === 'IMAGE' ? `${prefix}/${encodeURIComponent(asset.id)}/thumbnail?width=320&v=${version}` : null, storage_key: undefined };
  }

  async function sendMediaThumbnail(req, res, orgId, assetId) {
    const asset = await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]);
    if (!asset) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    if (asset.media_type !== 'IMAGE') return ctx.fail(res, 400, 'MEDIA_THUMBNAIL_UNSUPPORTED', 'Miniaturas estão disponíveis somente para imagens.');
    if (ctx.isRemoteMediaAsset(asset)) return ctx.proxyTecRedesDriveThumbnail(req, res, asset.remote_public_token, asset.remote_file_id);
    const requestedWidth = Number.parseInt(req.query.width, 10);
    const width = Number.isFinite(requestedWidth) ? Math.max(96, Math.min(640, requestedWidth)) : 320;
    const cacheKey = `${asset.id}:${asset.updated_at || asset.created_at || ''}:${width}`;
    const cached = ctx.mediaThumbnailCache.get(cacheKey);
    if (cached) {
      res.set({ 'Content-Type': 'image/webp', 'Content-Length': String(cached.length), 'Cache-Control': 'private, max-age=900, stale-while-revalidate=3600' });
      return res.send(cached);
    }
    let pending = ctx.mediaThumbnailPending.get(cacheKey);
    if (!pending) {
      pending = (async () => {
        const file = ctx.mediaStoragePath(asset.storage_key);
        if (!file || !ctx.fs.existsSync(file)) return null;
        const buffer = await ctx.sharp(file).rotate().resize({ width, height: Math.round(width * .75), fit: 'cover', withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
        ctx.mediaThumbnailCache.set(cacheKey, buffer);
        while (ctx.mediaThumbnailCache.size > 256) ctx.mediaThumbnailCache.delete(ctx.mediaThumbnailCache.keys().next().value);
        return buffer;
      })().finally(() => ctx.mediaThumbnailPending.delete(cacheKey));
      ctx.mediaThumbnailPending.set(cacheKey, pending);
    }
    const thumbnail = await pending;
    if (!thumbnail) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    res.set({ 'Content-Type': 'image/webp', 'Content-Length': String(thumbnail.length), 'Cache-Control': 'private, max-age=900, stale-while-revalidate=3600' });
    return res.send(thumbnail);
  }

  async function saveMediaUploads(req, res, orgId, mediaPrefix = '/api/org/media') {
    return withStorageLock(orgId, () => saveMediaUploadsLocked(req, res, orgId, mediaPrefix));
  }

  async function saveMediaUploadsLocked(req, res, orgId, mediaPrefix = '/api/org/media') {
    const files = req.files || []; if (!files.length) return ctx.fail(res, 400, 'MEDIA_REQUIRED', 'Selecione ao menos um arquivo.');
    const org = await ctx.organizationExists(orgId); if (!org) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const folderId = ctx.clean(req.body.folderId, 100) || null;
    if (folderId && !(await ctx.get(ctx.db, 'SELECT id FROM media_folders WHERE id=? AND organization_id=?', [folderId, orgId]))) return ctx.fail(res, 403, 'MEDIA_FOLDER_SCOPE_FORBIDDEN', 'Pasta fora do escopo da empresa.');
    const saved = []; const written = [];
    try {
      await ctx.fs.promises.mkdir(ctx.path.join(ctx.MEDIA_ROOT, orgId), { recursive: true });
      for (const file of files) {
        const mimeType = ctx.clean(file.mimetype, 160) || 'application/octet-stream';
        const supportedExtension = ctx.mediaExtension(mimeType);
        if (!supportedExtension) {
          const error = new Error('Formato de arquivo não suportado. Envie uma imagem PNG, JPG, WEBP ou um vídeo MP4.');
          error.statusCode = 400;
          error.code = 'UNSUPPORTED_MEDIA_TYPE';
          throw error;
        }
        const mediaType = ctx.mediaTypeForMime(mimeType); const extension = ctx.mediaUploadExtension(file, mimeType);
        if (mediaType === 'AUDIO' && !/\.mp3$/i.test(file.originalname || '')) {
          const error = new Error('Envie arquivos de áudio MP3.'); error.statusCode = 400; error.code = 'UNSUPPORTED_AUDIO_FORMAT'; throw error;
        }
        const sigCheck = await require('../shared/ops-maintenance').validateMediaSignature(file.path, mimeType);
        if (!sigCheck.ok) {
          const error = new Error('O conteúdo real do arquivo não corresponde a uma mídia válida.');
          error.statusCode = 400;
          error.code = 'INVALID_MEDIA_SIGNATURE';
          throw error;
        }
        let metadata = {};
        if (mediaType === 'IMAGE') metadata = await ctx.sharp(file.path).metadata();
        if (mediaType === 'VIDEO') {
          metadata = await ctx.readVideoMetadata(file.path);
        }
        const digest = await ctx.sha256File(file.path);
        const originalFilename = ctx.path.basename(ctx.clean(file.originalname, 240)) || `${ctx.id()}${extension}`;
        const existing = await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE organization_id=? AND sha256=? AND media_type=? AND folder_id IS ? ORDER BY created_at LIMIT 1', [orgId, digest, mediaType, folderId]);
        if (existing) { saved.push(existing); continue; }
        await assertStorageCapacity(orgId, file.size);
        const assetId = ctx.id(); const storageKey = `${orgId}/${assetId}${extension}`; const target = ctx.mediaStoragePath(storageKey); if (!target) throw new Error('Caminho de mídia inválido.');
        await ctx.fs.promises.copyFile(file.path, target); written.push(target);
        const stamp = ctx.nowIso();
        await ctx.run(ctx.db, `INSERT INTO media_assets(id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,created_at,updated_at) VALUES(?, ?, ?, 'UPLOAD', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [assetId, orgId, folderId, mediaType, originalFilename, storageKey, mimeType, file.size, digest, metadata.width || null, metadata.height || null, metadata.duration || null, stamp, stamp]);
        const asset = await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=?', [assetId]); saved.push(asset);
        await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_UPLOADED', null, { organizationId: orgId, sha256: digest, mediaType });
      }
      return ctx.ok(res, { assets: saved.map((asset) => mediaPublic(asset, mediaPrefix)) });
    } catch (error) { for (const file of written) await ctx.fs.promises.rm(file, { force: true }).catch(() => {}); return ctx.fail(res, error.statusCode || 500, error.code || 'MEDIA_UPLOAD_FAILED', error.message || 'Não foi possível salvar a mídia.'); }
  }

  // Importa um vídeo por link direto (https) para a biblioteca. Não aceita páginas do YouTube e afins:
  // só um arquivo de vídeo servido diretamente. Reaproveita toda a validação do envio comum.
  const VIDEO_IMPORT_MAX_BYTES = 150 * 1024 * 1024;
  const VIDEO_IMPORT_BLOCKED_HOSTS = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|googlevideo\.com|vimeo\.com|instagram\.com|tiktok\.com|facebook\.com|fb\.watch)$/i;
  async function importMediaFromUrl(req, res, orgId, mediaPrefix = '/api/org/media') {
    let url = null;
    try { url = new URL(String(req.body.url || '').trim()); } catch (_) { url = null; }
    if (!url || url.protocol !== 'https:' || url.username || url.password) return ctx.fail(res, 400, 'INVALID_MEDIA_URL', 'Informe um link https direto para um arquivo de vídeo MP4.');
    if (VIDEO_IMPORT_BLOCKED_HOSTS.test(url.hostname)) return ctx.fail(res, 400, 'MEDIA_URL_PLATFORM_NOT_SUPPORTED', 'Links de plataformas de vídeo não são importados. Envie o arquivo do próprio vídeo ou use o link direto do arquivo MP4.');
    const fetcher = (ctx.options && ctx.options.mediaImportFetch) || require('../safe-fetch').createSafeFetch({ maxBytes: VIDEO_IMPORT_MAX_BYTES, maxRedirects: 3 });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180000);
    const incoming = ctx.path.join(ctx.MEDIA_ROOT, '.incoming');
    const tempPath = ctx.path.join(incoming, ctx.id());
    try {
      const response = await fetcher(url.toString(), { signal: controller.signal, headers: { Accept: 'video/mp4,video/*;q=0.9' } });
      if (!response.ok) return ctx.fail(res, 400, 'MEDIA_URL_FETCH_FAILED', 'Não foi possível baixar o arquivo desse link.');
      const mimeType = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (mimeType !== 'video/mp4') return ctx.fail(res, 400, 'MEDIA_URL_NOT_VIDEO', 'O link não aponta para um vídeo MP4.');
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length) return ctx.fail(res, 400, 'MEDIA_URL_NOT_VIDEO', 'O link não aponta para um vídeo MP4.');
      await ctx.fs.promises.mkdir(incoming, { recursive: true });
      await ctx.fs.promises.writeFile(tempPath, bytes);
      const rawName = decodeURIComponent(ctx.path.basename(url.pathname) || '').replace(/[^\w.\- ()]+/g, '_');
      const originalname = /\.mp4$/i.test(rawName) ? rawName : `${rawName || 'video'}.mp4`;
      req.files = [{ path: tempPath, size: bytes.length, mimetype: 'video/mp4', originalname }];
      return await saveMediaUploads(req, res, orgId, mediaPrefix);
    } catch (error) {
      const tooLarge = error?.code === 'RESPONSE_TOO_LARGE';
      return ctx.fail(res, tooLarge ? 413 : 400, tooLarge ? 'MEDIA_URL_TOO_LARGE' : 'MEDIA_URL_FETCH_FAILED', tooLarge ? 'O arquivo desse link passa de 150 MB.' : 'Não foi possível baixar o arquivo desse link.');
    } finally {
      clearTimeout(timer);
      await ctx.fs.promises.rm(tempPath, { force: true }).catch(() => {});
    }
  }

  async function createMediaFolder(req, res, orgId) {
    const org = await ctx.organizationExists(orgId); if (!org) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const name = ctx.clean(req.body.name, 120); if (!name) return ctx.fail(res, 400, 'INVALID_MEDIA_FOLDER', 'Informe o nome da pasta.');
    const parentId = ctx.clean(req.body.parentId, 100) || null;
    if (parentId && !(await ctx.get(ctx.db, 'SELECT id FROM media_folders WHERE id=? AND organization_id=?', [parentId, orgId]))) return ctx.fail(res, 403, 'MEDIA_FOLDER_SCOPE_FORBIDDEN', 'Pasta pai fora do escopo da empresa.');
    const folderId = ctx.id(); const stamp = ctx.nowIso();
    try {
      await ctx.run(ctx.db, 'INSERT INTO media_folders(id,organization_id,parent_id,name,name_translations,created_at,updated_at) VALUES(?,?,?,?,?,?,?)', [folderId, orgId, parentId, name, mediaFolderTranslations(req.body.nameTranslations), stamp, stamp]);
    } catch (error) { if (String(error.message || '').includes('UNIQUE')) return ctx.fail(res, 409, 'MEDIA_FOLDER_EXISTS', 'Já existe uma pasta com esse nome neste local.'); throw error; }
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'MEDIA_FOLDER', folderId, 'MEDIA_FOLDER_CREATED', null, { organizationId: orgId, name, parentId });
    return ctx.ok(res, { folder: await ctx.get(ctx.db, 'SELECT * FROM media_folders WHERE id=?', [folderId]) });
  }

  async function updateMediaFolder(req, res, orgId, folderId) {
    const folder = await ctx.get(ctx.db, 'SELECT * FROM media_folders WHERE id=? AND organization_id=?', [folderId, orgId]);
    if (!folder) return ctx.fail(res, 404, 'MEDIA_FOLDER_NOT_FOUND', 'Pasta não encontrada.');
    const name = ctx.clean(req.body.name, 120);
    if (!name) return ctx.fail(res, 400, 'INVALID_MEDIA_FOLDER', 'Informe o nome da pasta.');
    try {
      const translations = req.body.nameTranslations === undefined && name === folder.name ? folder.name_translations : mediaFolderTranslations(req.body.nameTranslations);
      await ctx.run(ctx.db, 'UPDATE media_folders SET name=?,name_translations=?,updated_at=? WHERE id=? AND organization_id=?', [name, translations, ctx.nowIso(), folderId, orgId]);
    } catch (error) { if (String(error.message || '').includes('UNIQUE')) return ctx.fail(res, 409, 'MEDIA_FOLDER_EXISTS', 'Já existe uma pasta com esse nome neste local.'); throw error; }
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'MEDIA_FOLDER', folderId, 'MEDIA_FOLDER_UPDATED', folder.name, { organizationId: orgId, name, parentId: folder.parent_id });
    return ctx.ok(res, { folder: await ctx.get(ctx.db, 'SELECT * FROM media_folders WHERE id=?', [folderId]) });
  }

  async function deleteMediaFolder(req, res, orgId, folderId) {
    const folder = await ctx.get(ctx.db, 'SELECT * FROM media_folders WHERE id=? AND organization_id=?', [folderId, orgId]);
    if (!folder) return ctx.fail(res, 404, 'MEDIA_FOLDER_NOT_FOUND', 'Pasta não encontrada.');
    const assets = await ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM media_assets WHERE folder_id=? AND organization_id=?', [folderId, orgId]);
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, 'UPDATE media_assets SET folder_id=NULL,updated_at=? WHERE folder_id=? AND organization_id=?', [ctx.nowIso(), folderId, orgId]);
      await ctx.run(ctx.db, 'DELETE FROM media_folders WHERE id=? AND organization_id=?', [folderId, orgId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'MEDIA_FOLDER', folderId, 'MEDIA_FOLDER_DELETED', null, { organizationId: orgId, name: folder.name, releasedAssets: Number(assets?.count || 0) });
    });
    return ctx.ok(res, { deleted: true, folderId });
  }

  async function emptyMediaLibrary(req, res, orgId) {
    const confirmed = req.body?.confirm === true || String(req.body?.confirm || '').toLowerCase() === 'true';
    const preview = req.body?.preview === true || String(req.body?.preview || '').toLowerCase() === 'true';
    if (!confirmed && !preview) return ctx.fail(res, 409, 'MEDIA_LIBRARY_CLEAR_CONFIRMATION_REQUIRED', 'Confirme o esvaziamento da biblioteca.');
    const allAssets = await ctx.all(ctx.db, 'SELECT id, storage_key, original_filename FROM media_assets WHERE organization_id=?', [orgId]);
    const assets = await ctx.all(ctx.db, `SELECT ma.id, ma.storage_key, ma.original_filename
      FROM media_assets ma
      WHERE ma.organization_id=?
        AND NOT EXISTS (SELECT 1 FROM playlist_items pi WHERE pi.media_asset_id=ma.id)
        AND NOT EXISTS (
          SELECT 1 FROM news_items n
          WHERE n.logo_asset_id=ma.id OR n.background_asset_id=ma.id OR n.rendered_asset_id=ma.id
        )`, [orgId]);
    const deletedIds = new Set(assets.map((asset) => asset.id));
    const protectedAssets = allAssets.filter((asset) => !deletedIds.has(asset.id));
    if (preview) return ctx.ok(res, { preview: true, deletableCount: assets.length, protectedCount: protectedAssets.length, protectedAssets: protectedAssets.map((asset) => ({ id: asset.id, name: asset.original_filename })) });
    const total = await ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM media_assets WHERE organization_id=?', [orgId]);
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      for (const asset of assets) await ctx.run(ctx.db, 'DELETE FROM media_assets WHERE id=? AND organization_id=?', [asset.id, orgId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'MEDIA_LIBRARY', orgId, 'MEDIA_ASSETS_CLEARED', null, { organizationId: orgId, deletedCount: assets.length, protectedCount: Math.max(0, Number(total?.count || 0) - assets.length) });
    });
    await Promise.all(assets.map((asset) => { const file = ctx.mediaStoragePath(asset.storage_key); return file ? ctx.fs.promises.rm(file, { force: true }).catch(() => {}) : Promise.resolve(); }));
    return ctx.ok(res, { deleted: true, deletedCount: assets.length, protectedCount: protectedAssets.length, protectedAssets: protectedAssets.map((asset) => ({ id: asset.id, name: asset.original_filename })), totalCount: Number(total?.count || 0) });
  }

  async function moveMediaAsset(req, res, orgId, assetId) {
    const asset = await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]); if (!asset) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    const folderId = ctx.clean(req.body.folderId, 100) || null;
    if (folderId && !(await ctx.get(ctx.db, 'SELECT id FROM media_folders WHERE id=? AND organization_id=?', [folderId, orgId]))) return ctx.fail(res, 403, 'MEDIA_FOLDER_SCOPE_FORBIDDEN', 'Pasta fora do escopo da empresa.');
    await ctx.run(ctx.db, 'UPDATE media_assets SET folder_id=?,updated_at=? WHERE id=? AND organization_id=?', [folderId, ctx.nowIso(), assetId, orgId]);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_MOVED', asset.folder_id, { organizationId: orgId, folderId });
    return ctx.ok(res, { asset: mediaPublic(await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=?', [assetId])) });
  }

  async function updateMediaAsset(req, res, orgId, assetId) {
    const asset = await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]);
    if (!asset) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    if (asset.shared_origin_id && req.session?.user?.role !== 'SUPER_ADMIN') return ctx.fail(res, 403, 'SHARED_CONTENT_READ_ONLY', 'Conteúdo compartilhado pela plataforma não pode ser alterado, copiado ou modificado.');
    const name = ctx.clean(req.body?.name, 240);
    if (!name) return ctx.fail(res, 400, 'INVALID_MEDIA_NAME', 'Informe um nome para o arquivo.');
    const stamp = ctx.nowIso();
    await ctx.run(ctx.db, 'UPDATE media_assets SET original_filename=?,updated_at=? WHERE id=? AND organization_id=?', [name, stamp, assetId, orgId]);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_RENAMED', asset.original_filename, { organizationId: orgId, name });
    return ctx.ok(res, { asset: mediaPublic(await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=?', [assetId])) });
  }

  async function replaceMediaAssetFile(req, res, orgId, assetId) {
    const asset = await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]);
    if (!asset) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    if (asset.shared_origin_id && req.session?.user?.role !== 'SUPER_ADMIN') return ctx.fail(res, 403, 'SHARED_CONTENT_READ_ONLY', 'Conteúdo compartilhado pela plataforma não pode ser alterado, copiado ou modificado.');
    if (ctx.isRemoteMediaAsset(asset)) return ctx.fail(res, 409, 'REMOTE_MEDIA_READ_ONLY', 'Arquivos do Google Drive são atualizados pela sincronização da pasta.');
    const file = req.file;
    if (!file) return ctx.fail(res, 400, 'MEDIA_REQUIRED', 'Selecione um arquivo para substituir.');
    const mimeType = ctx.clean(file.mimetype, 160) || 'application/octet-stream';
    if (!ctx.mediaExtension(mimeType)) return ctx.fail(res, 400, 'UNSUPPORTED_MEDIA_TYPE', 'Formato de arquivo não suportado.');
    if (mimeType === 'audio/mpeg' && !/\.mp3$/i.test(file.originalname || '')) return ctx.fail(res, 400, 'UNSUPPORTED_AUDIO_FORMAT', 'Envie arquivos de áudio MP3.');
    const mediaType = ctx.mediaTypeForMime(mimeType);
    const extension = ctx.mediaUploadExtension(file, mimeType);
    let metadata = {};
    if (mediaType === 'IMAGE') metadata = await ctx.sharp(file.path).metadata();
    if (mediaType === 'VIDEO') {
      metadata = await ctx.readVideoMetadata(file.path);
    }
    const digest = await ctx.sha256File(file.path);
    // Cada versão usa um arquivo próprio até a confirmação da transação.
    const storageKey = `${orgId}/${assetId}-${ctx.id()}${extension}`;
    const targetPath = ctx.mediaStoragePath(storageKey);
    if (!targetPath) return ctx.fail(res, 500, 'MEDIA_REPLACE_FAILED', 'Caminho de mídia inválido.');
    const previousPath = ctx.mediaStoragePath(asset.storage_key);
    await ctx.fs.promises.mkdir(ctx.path.dirname(targetPath), { recursive: true });
    return withStorageLock(orgId, async () => {
      let copied = false, committed = false;
      try {
        const additionalBytes = file.size - Number(asset.size_bytes || 0);
        if (additionalBytes > 0) await assertStorageCapacity(orgId, additionalBytes);
        await ctx.fs.promises.copyFile(file.path, targetPath, ctx.fs.constants.COPYFILE_EXCL);
        copied = true;
        const stamp = ctx.nowIso();
        await ctx.withTransaction(ctx.db, async () => {
          const update = await ctx.run(ctx.db, `UPDATE media_assets SET media_type=?,original_filename=?,storage_key=?,mime_type=?,size_bytes=?,sha256=?,width=?,height=?,duration=?,updated_at=? WHERE id=? AND organization_id=? AND storage_key=?`, [mediaType, ctx.path.basename(ctx.clean(file.originalname, 240)) || `${assetId}${extension}`, storageKey, mimeType, file.size, digest, metadata.width || null, metadata.height || null, metadata.duration || null, stamp, assetId, orgId, asset.storage_key]);
          if (!update.changes) throw Object.assign(new Error('A mídia foi alterada. Atualize e tente novamente.'), { statusCode: 409, code: 'MEDIA_CHANGED' });
          await ctx.run(ctx.db, `UPDATE playlists SET version=version+1,updated_at=? WHERE organization_id=? AND id IN (SELECT playlist_id FROM playlist_items WHERE media_asset_id=?)`, [stamp, orgId, assetId]);
          await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_REPLACED', asset.original_filename, { organizationId: orgId, sha256: digest, mediaType });
        });
        committed = true;
        if (previousPath && previousPath !== targetPath) {
          try {
            const shared = await ctx.get(ctx.db, 'SELECT 1 FROM media_assets WHERE storage_key=? LIMIT 1', [asset.storage_key]);
            if (!shared) await ctx.fs.promises.rm(previousPath, { force: true });
          } catch (_) { /* A limpeza não invalida a versão já confirmada. */ }
        }
        return ctx.ok(res, { asset: mediaPublic(await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=?', [assetId])) });
      } catch (error) {
        if (copied && !committed) await ctx.fs.promises.rm(targetPath, { force: true }).catch(() => {});
        return ctx.fail(res, error.statusCode || 500, error.code || 'MEDIA_REPLACE_FAILED', error.message || 'Não foi possível substituir a mídia.');
      }
    });
  }

  async function deleteMediaAsset(req, res, orgId, assetId) {
    const asset = await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]);
    if (!asset) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    const footerReference = await ctx.get(ctx.db, `SELECT id FROM techplay_module_resources
      WHERE organization_id=? AND module_key IN ('frame','footer') AND json_valid(config_json)
        AND (json_extract(config_json,'$.footer.logoAssetId')=? OR json_extract(config_json,'$.logoAssetId')=?) LIMIT 1`, [orgId, assetId, assetId]);
    if (footerReference) return ctx.fail(res, 409, 'MEDIA_IN_FOOTER', 'Esta logo está associada a uma diagramação ou rodapé. Remova a associação antes de excluir o arquivo.');
    const references = await ctx.all(ctx.db, 'SELECT DISTINCT playlist_id FROM playlist_items WHERE media_asset_id=?', [assetId]);
    const confirmed = req.body?.confirm === true || String(req.body?.confirm || '').toLowerCase() === 'true';
    if (references.length && !confirmed) return ctx.fail(res, 409, 'MEDIA_IN_USE', 'Este arquivo ainda está em uma playlist. Confirme a exclusão para removê-lo também das playlists.', { playlistCount: references.length });
    const storagePath = ctx.mediaStoragePath(asset.storage_key);
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      if (references.length) {
        await ctx.run(ctx.db, 'DELETE FROM playlist_items WHERE media_asset_id=?', [assetId]);
        for (const reference of references) await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, reference.playlist_id, orgId]);
      }
      await ctx.run(ctx.db, 'DELETE FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_DELETED', null, { organizationId: orgId, playlistCount: references.length });
    });
    if (storagePath) await ctx.fs.promises.rm(storagePath, { force: true }).catch(() => {});
    return ctx.ok(res, { deleted: true, assetId });
  }

  async function duplicateMediaAsset(req, res, orgId, assetId) {
    const source = await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [assetId, orgId]);
    if (!source) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    if (source.shared_origin_id && req.session?.user?.role !== 'SUPER_ADMIN') return ctx.fail(res, 403, 'SHARED_CONTENT_READ_ONLY', 'Conteúdo compartilhado pela plataforma não pode ser alterado, copiado ou modificado.');
    const duplicateId = ctx.id();
    const parsedName = ctx.path.parse(source.original_filename || 'arquivo');
    const duplicateName = `${parsedName.name} (cópia)${parsedName.ext}`.slice(0, 240);
    const extension = ctx.path.extname(source.original_filename || source.storage_key).toLowerCase() || ctx.mediaExtension(source.mime_type);
    const storageKey = `${orgId}/${duplicateId}${extension}`;
    const sourcePath = ctx.isRemoteMediaAsset(source) ? null : ctx.mediaStoragePath(source.storage_key);
    const targetPath = sourcePath ? ctx.mediaStoragePath(storageKey) : null;
    if (sourcePath && (!ctx.fs.existsSync(sourcePath) || !targetPath)) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'O arquivo original não está disponível para duplicação.');
    const stamp = ctx.nowIso();
    try {
      if (sourcePath) {
        await ctx.fs.promises.mkdir(ctx.path.dirname(targetPath), { recursive: true });
        await ctx.fs.promises.copyFile(sourcePath, targetPath);
      }
      await ctx.run(ctx.db, `INSERT INTO media_assets(id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,remote_source_id,remote_file_id,remote_public_token,schedule_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [duplicateId, orgId, source.folder_id || null, source.source_type, source.media_type, duplicateName, storageKey, source.mime_type, source.size_bytes, source.sha256, source.width, source.height, source.duration, source.remote_source_id || null, source.remote_file_id || null, source.remote_public_token || null, source.schedule_json || null, stamp, stamp]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', duplicateId, 'MEDIA_ASSET_DUPLICATED', source.original_filename, { organizationId: orgId, sourceAssetId: source.id });
      return res.status(201).json({ success: true, asset: mediaPublic(await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=?', [duplicateId])) });
    } catch (error) {
      if (targetPath) await ctx.fs.promises.rm(targetPath, { force: true }).catch(() => {});
      return ctx.fail(res, error.statusCode || 500, error.code || 'MEDIA_DUPLICATE_FAILED', error.message || 'Não foi possível duplicar o arquivo.');
    }
  }

  async function importMediaAssetToOrganization(source, orgId, actor) {
    const existing = await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE organization_id=? AND sha256=? AND media_type=?', [orgId, source.sha256, source.media_type]);
    if (existing) return existing;
    const sourcePath = ctx.mediaStoragePath(source.storage_key);
    if (!sourcePath || !ctx.fs.existsSync(sourcePath)) throw Object.assign(new Error('Arquivo de origem não encontrado.'), { statusCode: 404, code: 'MEDIA_NOT_FOUND' });
    const assetId = ctx.id();
    const extension = ctx.path.extname(source.original_filename || source.storage_key).toLowerCase() || ctx.mediaExtension(source.mime_type);
    const storageKey = `${orgId}/${assetId}${extension}`;
    const targetPath = ctx.mediaStoragePath(storageKey);
    if (!targetPath) throw Object.assign(new Error('Caminho de mídia inválido.'), { statusCode: 500, code: 'MEDIA_IMPORT_FAILED' });
    await ctx.fs.promises.mkdir(ctx.path.dirname(targetPath), { recursive: true });
    try {
      await ctx.fs.promises.copyFile(sourcePath, targetPath);
      const stamp = ctx.nowIso();
      await ctx.run(ctx.db, `INSERT INTO media_assets(id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,created_at,updated_at) VALUES(?, ?, NULL, 'UPLOAD', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [assetId, orgId, source.media_type, source.original_filename, storageKey, source.mime_type, source.size_bytes, source.sha256, source.width || null, source.height || null, source.duration || null, stamp, stamp]);
      await ctx.audit(ctx.db, actor?.id, actor?.customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_IMPORTED', null, { organizationId: orgId, sourceOrganizationId: source.organization_id, sourceAssetId: source.id });
      return ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=?', [assetId]);
    } catch (error) {
      await ctx.fs.promises.rm(targetPath, { force: true }).catch(() => {});
      throw error;
    }
  }

  function failMediaUpload(res, error, singular = false) {
    if (error?.code === 'LIMIT_FILE_COUNT') return ctx.fail(res, 400, 'MEDIA_BATCH_TOO_LARGE', 'Envie até 30 arquivos por vez.');
    return ctx.fail(res, 400, 'INVALID_MEDIA_UPLOAD', singular ? 'Não foi possível processar o arquivo enviado.' : 'Não foi possível processar os arquivos enviados.');
  }

  function mediaUploadCleanup(req, res, next) {
    res.on('finish', () => { void Promise.all([...(req.files || []), req.file].filter(Boolean).map((file) => file.path ? ctx.fs.promises.rm(file.path, { force: true }).catch(() => {}) : Promise.resolve())); });
    next();
  }

  function whiteLabelAssetRoot(orgId) { return ctx.path.resolve(process.env.WHITE_LABEL_DATA_DIR||ctx.path.join(ctx.__dirname,'..','data','white-label'),orgId,'assets'); }

  function whiteLabelAssetPath(stored, orgId) { if(!stored)return null; const root=whiteLabelAssetRoot(orgId); const resolved=ctx.path.resolve(stored); return resolved.startsWith(`${root}${ctx.path.sep}`)?resolved:null; }

  function studioBrandingAssetPath(stored) { if (!stored) return null; const root = ctx.studioBrandingRoot(); const resolved = ctx.path.resolve(stored); return resolved.startsWith(`${root}${ctx.path.sep}`) ? resolved : null; }

  function organizationBrandingAssetPath(stored, orgId) {
    if (!stored) return null;
    const root = ctx.organizationBrandingRoot(orgId);
    const resolved = ctx.path.resolve(stored);
    return resolved.startsWith(`${root}${ctx.path.sep}`) ? resolved : null;
  }

  async function sendOrganizationBrandingAsset(res, filePath, branding, kind, faviconSize = 512, avatar = false) {
    const color = ['login', 'studio'].includes(kind) ? branding?.logo_color : null;
    let buffer = color ? await ctx.tintedBrandingImage(filePath, color, branding?.updated_at || '') : await ctx.fs.promises.readFile(filePath);
    if (avatar && ['login', 'studio'].includes(kind)) {
      buffer = await ctx.sharp(buffer).rotate().resize({ width: 192, height: 192, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
      res.type('png');
    } else if (kind === 'favicon') {
      buffer = await ctx.sharp(buffer).rotate().trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 8 }).resize(faviconSize, faviconSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
      res.type('png');
    } else if (color) res.type('png');
    else res.type(ctx.path.extname(filePath).slice(1));
    return res.send(buffer);
  }

  async function saveStudioBrandingAsset(req, res, kind) {
    if (!req.file) return ctx.fail(res, 400, 'IMAGE_REQUIRED', 'Envie uma imagem PNG, JPEG ou WEBP.');
    let metadata;
    try { metadata = await ctx.sharp(req.file.buffer).metadata(); } catch (_) { return ctx.fail(res, 400, 'INVALID_IMAGE', 'Imagem inválida ou corrompida.'); }
    if (!['png', 'jpeg', 'webp'].includes(metadata.format) || !metadata.width || !metadata.height || metadata.width > 8192 || metadata.height > 8192 || metadata.width * metadata.height > 40000000) {
      return ctx.fail(res, 400, 'INVALID_IMAGE', 'Formato ou dimensões de imagem inválidos.');
    }
    const prefix = kind === 'login' ? 'login' : 'studio';
    const dir = ctx.path.join(ctx.studioBrandingRoot(), kind);
    const stamp = `${Date.now()}-${ctx.crypto.randomUUID()}`;
    const extension = metadata.format === 'jpeg' ? 'jpg' : metadata.format;
    const originalPath = ctx.path.join(dir, `${stamp}-original.${extension}`);
    try {
      ctx.fs.mkdirSync(dir, { recursive: true });
      await ctx.fs.promises.writeFile(originalPath, req.file.buffer);
      const analysis = await ctx.transparentCandidate(req.file.buffer);
      let processedPath = null;
      if (analysis.status === 'REMOVABLE' && analysis.buffer) {
        processedPath = ctx.path.join(dir, `${stamp}-transparent.png`);
        await ctx.fs.promises.writeFile(processedPath, analysis.buffer);
      }
      const updatedAt = ctx.nowIso();
      await ctx.run(ctx.db, `INSERT INTO studio_branding_settings
        (id,${prefix}_logo_original_path,${prefix}_logo_processed_path,${prefix}_logo_active_variant,${prefix}_logo_transparency_status,${prefix}_logo_transparency_confidence,updated_at,updated_by_user_id)
        VALUES(1,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
          ${prefix}_logo_original_path=excluded.${prefix}_logo_original_path,
          ${prefix}_logo_processed_path=excluded.${prefix}_logo_processed_path,
          ${prefix}_logo_active_variant='ORIGINAL',
          ${prefix}_logo_transparency_status=excluded.${prefix}_logo_transparency_status,
          ${prefix}_logo_transparency_confidence=excluded.${prefix}_logo_transparency_confidence,
          updated_at=excluded.updated_at,
          updated_by_user_id=excluded.updated_by_user_id`,
      [originalPath, processedPath, 'ORIGINAL', analysis.status, analysis.confidence, updatedAt, req.session.user.id]);
      return ctx.ok(res, { branding: ctx.adminStudioBranding(await ctx.get(ctx.db, 'SELECT * FROM studio_branding_settings WHERE id=1')) });
    } catch (error) {
      await ctx.fs.promises.rm(originalPath, { force: true }).catch(() => {});
      return ctx.fail(res, 500, 'BRANDING_ASSET_PROCESSING_FAILED', 'Não foi possível processar a imagem.');
    }
  }

  async function saveOrganizationBrandingAsset(req, res, kind, org) {
    if (!await ctx.requireOwnOrganizationBranding(req, res, org)) return;
    if (!req.file) return ctx.fail(res, 400, 'IMAGE_REQUIRED', 'Envie uma imagem PNG, JPEG ou WEBP.');
    let metadata;
    try { metadata = await ctx.sharp(req.file.buffer).metadata(); } catch (_) { return ctx.fail(res, 400, 'INVALID_IMAGE', 'Imagem inválida ou corrompida.'); }
    if (!['png', 'jpeg', 'webp'].includes(metadata.format) || !metadata.width || !metadata.height || metadata.width > 8192 || metadata.height > 8192 || metadata.width * metadata.height > 40000000) return ctx.fail(res, 400, 'INVALID_IMAGE', 'Formato ou dimensões de imagem inválidos.');
    const prefix = kind === 'login' ? 'login' : 'studio';
    const dir = ctx.path.join(ctx.organizationBrandingRoot(org.id), kind);
    const stamp = `${Date.now()}-${ctx.crypto.randomUUID()}`;
    const extension = metadata.format === 'jpeg' ? 'jpg' : metadata.format;
    const originalPath = ctx.path.join(dir, `${stamp}-original.${extension}`);
    try {
      ctx.fs.mkdirSync(dir, { recursive: true });
      await ctx.fs.promises.writeFile(originalPath, req.file.buffer);
      const analysis = await ctx.transparentCandidate(req.file.buffer);
      let processedPath = null;
      if (analysis.status === 'REMOVABLE' && analysis.buffer) { processedPath = ctx.path.join(dir, `${stamp}-transparent.png`); await ctx.fs.promises.writeFile(processedPath, analysis.buffer); }
      const current = await ctx.ensureOrganizationBranding(org);
      await ctx.run(ctx.db, `INSERT INTO organization_branding_settings
        (id,organization_id,${prefix}_logo_original_path,${prefix}_logo_processed_path,${prefix}_logo_active_variant,${prefix}_logo_transparency_status,${prefix}_logo_transparency_confidence,updated_at,updated_by_user_id)
        VALUES(?,?,?,?,?,?,?,?,?)
        ON CONFLICT(organization_id) DO UPDATE SET
          ${prefix}_logo_original_path=excluded.${prefix}_logo_original_path,
          ${prefix}_logo_processed_path=excluded.${prefix}_logo_processed_path,
          ${prefix}_logo_active_variant='ORIGINAL',
          ${prefix}_logo_transparency_status=excluded.${prefix}_logo_transparency_status,
          ${prefix}_logo_transparency_confidence=excluded.${prefix}_logo_transparency_confidence,
          updated_at=excluded.updated_at,
          updated_by_user_id=excluded.updated_by_user_id`,
      [current.id, org.id, originalPath, processedPath, 'ORIGINAL', analysis.status, analysis.confidence, ctx.nowIso(), req.session.user.id]);
      if (prefix === 'studio') await ctx.run(ctx.db, 'UPDATE organization_branding_settings SET studio_logo_file_info=? WHERE organization_id=?', [JSON.stringify({ name: ctx.path.basename(req.file.originalname || 'logo'), format: metadata.format.toUpperCase(), width: metadata.width, height: metadata.height }), org.id]);
      return ctx.ok(res, { branding: ctx.adminOrganizationBranding(await ctx.get(ctx.db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [org.id]), org.id) });
    } catch (_) {
      await ctx.fs.promises.rm(originalPath, { force: true }).catch(() => {});
      return ctx.fail(res, 500, 'BRANDING_ASSET_PROCESSING_FAILED', 'Não foi possível processar a imagem.');
    }
  }

  async function saveWhiteLabelAsset(req,res,kind){ const org=await ctx.whiteLabelOrganization(req,res); if(!org||res.headersSent)return; if(!req.file)return ctx.fail(res,400,'IMAGE_REQUIRED','Envie uma imagem PNG, JPEG ou WEBP.'); let metadata; try{metadata=await ctx.sharp(req.file.buffer).metadata();}catch(e){return ctx.fail(res,400,'INVALID_IMAGE','Imagem inválida ou corrompida.');} if(!['png','jpeg','webp'].includes(metadata.format)||!metadata.width||!metadata.height||metadata.width>4096||metadata.height>4096)return ctx.fail(res,400,'INVALID_IMAGE','Formato ou dimensões de imagem inválidos.'); const dir=ctx.path.resolve(process.env.WHITE_LABEL_DATA_DIR||ctx.path.join(ctx.__dirname,'..','data','white-label'),org.id,'assets'); ctx.fs.mkdirSync(dir,{recursive:true}); const stamp=`${Date.now()}-${ctx.crypto.randomUUID()}`; const current=await ctx.get(ctx.db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id]); const stampIso=ctx.nowIso(); try{let output, col, kcol; if(kind==='logo'){output=ctx.path.join(dir,`${stamp}-logo.png`);await ctx.sharp(req.file.buffer).png().toFile(output);const ip=ctx.path.join(dir,`${stamp}-icon.png`),bp=ctx.path.join(dir,`${stamp}-banner.png`),sp=ctx.path.join(dir,`${stamp}-splash.png`);if(!current||current.icon_kind!=='CUSTOM')await ctx.fs.promises.writeFile(ip,await ctx.composeDerivedIcon(req.file.buffer,current?.background_color));if(!current||current.tv_banner_kind!=='CUSTOM')await ctx.sharp({create:{width:1280,height:720,channels:4,background:current?.background_color||'#101114'}}).composite([{input:await ctx.sharp(req.file.buffer).resize(1040,560,{fit:'contain'}).png().toBuffer(),gravity:'center'}]).png().toFile(bp);if(!current||current.splash_kind!=='CUSTOM')await ctx.sharp({create:{width:1080,height:1920,channels:4,background:current?.background_color||'#101114'}}).composite([{input:await ctx.sharp(req.file.buffer).resize(700,700,{fit:'contain'}).png().toBuffer(),gravity:'center'}]).png().toFile(sp);await ctx.run(ctx.db,`INSERT INTO white_label_profiles(id,organization_id,display_name,slug,application_id,primary_color,background_color,version_name,version_code,logo_path,icon_path,tv_banner_path,splash_path,logo_kind,icon_kind,tv_banner_kind,splash_kind,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(organization_id) DO UPDATE SET logo_path=excluded.logo_path,icon_path=excluded.icon_path,tv_banner_path=excluded.tv_banner_path,splash_path=excluded.splash_path,logo_kind='CUSTOM',icon_kind=excluded.icon_kind,tv_banner_kind=excluded.tv_banner_kind,splash_kind=excluded.splash_kind,updated_at=excluded.updated_at`,[current?.id||ctx.id(),org.id,current?.display_name||org.name,current?.slug||ctx.slugify(org.name),current?.application_id||'br.com.tecplay.player',current?.primary_color||'#E31B23',current?.background_color||'#101114',current?.version_name||'1.0.0',current?.version_code||1,output,current?.icon_kind==='CUSTOM'?current.icon_path:ip,current?.tv_banner_kind==='CUSTOM'?current.tv_banner_path:bp,current?.splash_kind==='CUSTOM'?current.splash_path:sp,'CUSTOM',current?.icon_kind==='CUSTOM'?'CUSTOM':'DERIVED',current?.tv_banner_kind==='CUSTOM'?'CUSTOM':'DERIVED',current?.splash_kind==='CUSTOM'?'CUSTOM':'DERIVED',current?.created_at||stampIso,stampIso]);}else{col=kind==='icon'?'icon_path':kind==='banner'?'tv_banner_path':'splash_path';kcol=kind==='icon'?'icon_kind':kind==='banner'?'tv_banner_kind':'splash_kind';output=ctx.path.join(dir,`${stamp}-${kind}.png`);if(kind==='icon')await ctx.fs.promises.writeFile(output,await ctx.composeDerivedIcon(req.file.buffer,current?.background_color));else{let image=ctx.sharp(req.file.buffer);if(kind==='banner')image=image.resize(1280,720,{fit:'contain',background:current?.background_color||'#101114'});else image=image.resize(1080,1920,{fit:'contain',background:current?.background_color||'#101114'});await image.png().toFile(output);}await ctx.run(ctx.db,`INSERT INTO white_label_profiles(id,organization_id,display_name,slug,application_id,primary_color,background_color,version_name,version_code,${col},${kcol},created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(organization_id) DO UPDATE SET ${col}=excluded.${col},${kcol}='CUSTOM',updated_at=excluded.updated_at`,[current?.id||ctx.id(),org.id,current?.display_name||org.name,current?.slug||ctx.slugify(org.name),current?.application_id||'br.com.tecplay.player',current?.primary_color||'#E31B23',current?.background_color||'#101114',current?.version_name||'1.0.0',current?.version_code||1,output,'CUSTOM',current?.created_at||stampIso,stampIso]);}await ctx.audit(ctx.db,req.session.user.id,req.session.user.customerId,'WHITE_LABEL',org.id,'WHITE_LABEL_ASSET_UPLOADED',null,{organizationId:org.id,asset:kind});return ctx.ok(res,{profile:await ctx.get(ctx.db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id])});}catch(e){return ctx.fail(res,500,'ASSET_PROCESSING_FAILED','Não foi possível processar a imagem.');} }

  return { mediaRows, mediaAssetsByIds, mediaFolders, mediaPublic, sendMediaThumbnail, saveMediaUploads, importMediaFromUrl, createMediaFolder, updateMediaFolder, deleteMediaFolder, emptyMediaLibrary, moveMediaAsset, updateMediaAsset, replaceMediaAssetFile, deleteMediaAsset, duplicateMediaAsset, importMediaAssetToOrganization, failMediaUpload, mediaUploadCleanup, whiteLabelAssetRoot, whiteLabelAssetPath, studioBrandingAssetPath, organizationBrandingAssetPath, sendOrganizationBrandingAsset, saveStudioBrandingAsset, saveOrganizationBrandingAsset, saveWhiteLabelAsset };
};

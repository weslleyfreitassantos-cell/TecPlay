// Rotas: noticias (15 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx, scoped = false) {
  const authorize = (...roles) => scoped ? async (req, res, next) => {
    if (!req.session.user) return ctx.fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.');
    if (req.session.user.role !== 'SUPER_ADMIN') return ctx.fail(res, 403, 'FORBIDDEN', 'Acesso negado.');
    const org = await ctx.organizationExists(req.params.orgId);
    const rootId = org && await ctx.organizationAccountRootId(org.id);
    const customer = rootId && await ctx.get(ctx.db, "SELECT id FROM customers WHERE 'customer-' || id = ?", [rootId]);
    if (!org || org.status !== 'ACTIVE' || !customer) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    req.screenScope = { organizationId: org.id, customerId: customer.id };
    return next();
  } : ctx.requireOrganizationRole(...roles);
  const routes = Object.fromEntries(['get', 'post', 'put', 'patch', 'delete'].map(method => [method, (path, ...handlers) =>
    ctx.app[method](scoped ? path.replace('/api/org/', '/api/organizations/:orgId/') : path, ...handlers)
  ]));
  routes.get('/api/org/news', authorize('ADMIN', 'EDITOR'), async (req, res) => {
    try {
      const orgId = ctx.organizationId(req);
      if (req.query.editor === '1') {
        return ctx.ok(res, await ctx.newsEditorData(orgId, req.query.newsId));
      }
      if (req.query.summary === '1') {
        const rawRows = await ctx.all(ctx.db, 'SELECT n.*, s.name AS source_name FROM news_items n LEFT JOIN external_content_sources s ON s.id=n.source_id WHERE n.organization_id=? ORDER BY n.favorite DESC, n.updated_at DESC', [orgId]);
        const rows = await ctx.repairNewsRows(orgId, rawRows);
        const logoIds = new Set(rows.map((row) => row.logo_asset_id).filter(Boolean));
        const assets = logoIds.size ? (await ctx.mediaAssetsByIds(orgId, [...logoIds])).map((asset) => ctx.mediaPublic(asset)) : [];
        res.set('Cache-Control', 'private, no-cache, no-store, must-revalidate');
        return ctx.ok(res, { news: rows.map(ctx.publicNews), assets });
      }
      return ctx.ok(res, await ctx.newsData(orgId, req.query.search));
    } catch (error) { return ctx.fail(res, 500, 'NEWS_LIST_FAILED', 'Não foi possível carregar as notícias.'); }
  });
  routes.post('/api/org/news/logo', authorize('ADMIN', 'EDITOR'), (req, res, next) => ctx.newsLogoUpload.array('file', 1)(req, res, (error) => error ? ctx.fail(res, 400, 'INVALID_NEWS_LOGO_UPLOAD', 'Escolha uma imagem PNG, JPG ou WEBP de até 5 MB.') : next()), async (req, res) => {
    const file = req.files?.[0];
    if (!file) return ctx.fail(res, 400, 'IMAGE_REQUIRED', 'Envie uma imagem válida para a logo.');
    try {
      const analysis = await ctx.transparentCandidate(file.buffer, { preserveDarkForeground: true });
      const normalizedBuffer = await ctx.sharp(analysis.buffer || file.buffer).ensureAlpha().trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 4 }).png().toBuffer();
      const originalName = ctx.path.basename(file.originalname || 'logo').replace(/\.[^.]+$/, '') || 'logo';
      file.buffer = normalizedBuffer;
      file.size = normalizedBuffer.length;
      file.mimetype = 'image/png';
      file.originalname = `${originalName}.png`;
      return await ctx.saveMediaUploads(req, res, ctx.organizationId(req), scoped ? `/api/organizations/${encodeURIComponent(ctx.organizationId(req))}/media` : '/api/org/media');
    } catch (_) {
      return ctx.fail(res, 400, 'INVALID_NEWS_LOGO_UPLOAD', 'Não foi possível preparar a logo. Escolha uma imagem PNG, JPG ou WEBP válida.');
    }
  });
  routes.post('/api/org/news', authorize('ADMIN', 'EDITOR'), async (req, res) => {
    try { return await ctx.createNews(req, res, ctx.organizationId(req)); } catch (error) { return ctx.fail(res, error.statusCode || 500, error.code || 'NEWS_CREATE_FAILED', error.statusCode ? error.message : 'Não foi possível criar a notícia.'); }
  });
  routes.put('/api/org/news/:newsId', authorize('ADMIN', 'EDITOR'), async (req, res) => {
    try { return await ctx.updateNews(req, res, ctx.organizationId(req), ctx.clean(req.params.newsId, 100)); } catch (error) { return ctx.fail(res, error.statusCode || 500, error.code || 'NEWS_UPDATE_FAILED', error.statusCode ? error.message : 'Não foi possível atualizar a notícia.'); }
  });
  routes.delete('/api/org/news/:newsId', authorize('ADMIN', 'EDITOR'), async (req, res) => {
    const orgId = ctx.organizationId(req), newsId = ctx.clean(req.params.newsId, 100);
    const item = await ctx.get(ctx.db, 'SELECT * FROM news_items WHERE id=? AND organization_id=?', [newsId, orgId]);
    if (!item) return ctx.fail(res, 404, 'NEWS_NOT_FOUND', 'Notícia não encontrada.');
    const references = await ctx.all(ctx.db, 'SELECT DISTINCT playlist_id FROM playlist_items WHERE media_asset_id=?', [item.rendered_asset_id]);
    const playlistIds = references.map((reference) => reference.playlist_id).filter(Boolean);
    const renderedAsset = item.rendered_asset_id ? await ctx.get(ctx.db, 'SELECT storage_key FROM media_assets WHERE id=? AND organization_id=?', [item.rendered_asset_id, orgId]) : null;
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      if (playlistIds.length) {
        const placeholders = playlistIds.map(() => '?').join(',');
        await ctx.run(ctx.db, `DELETE FROM playlist_items WHERE media_asset_id=? AND playlist_id IN (${placeholders})`, [item.rendered_asset_id, ...playlistIds]);
        await ctx.run(ctx.db, `UPDATE playlists SET version=version+1,updated_at=? WHERE organization_id=? AND id IN (${placeholders})`, [stamp, orgId, ...playlistIds]);
      }
      await ctx.run(ctx.db, 'DELETE FROM news_items WHERE id=? AND organization_id=?', [newsId, orgId]);
      if (item.rendered_asset_id) await ctx.run(ctx.db, 'DELETE FROM media_assets WHERE id=? AND organization_id=?', [item.rendered_asset_id, orgId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'NEWS', newsId, 'NEWS_DELETED', null, { organizationId: orgId, playlistCount: playlistIds.length, playlistItemsRemoved: playlistIds.length > 0 });
    });
    if (renderedAsset?.storage_key) await ctx.fs.promises.rm(ctx.mediaStoragePath(renderedAsset.storage_key), { force: true }).catch(() => {});
    return ctx.ok(res, { deleted: true, newsId, removedFromPlaylists: playlistIds.length });
  });
  routes.post('/api/org/news/:newsId/add-to-playlist', authorize('ADMIN', 'EDITOR'), async (req, res) => {
    const orgId = ctx.organizationId(req), newsId = ctx.clean(req.params.newsId, 100);
    let item = await ctx.get(ctx.db, 'SELECT * FROM news_items WHERE id=? AND organization_id=?', [newsId, orgId]);
    if (!item) return ctx.fail(res, 404, 'NEWS_NOT_FOUND', 'Notícia não encontrada.');
    if (!item.rendered_asset_id) item = await ctx.ensureNewsRenderedAsset(orgId, item);
    if (!item.rendered_asset_id) return ctx.fail(res, 404, 'NEWS_NOT_FOUND', 'Notícia não encontrada.');
    if (req.body?.durationSeconds === undefined) req.body.durationSeconds = item.duration_seconds;
    return ctx.addMediaAssetToPlaylist(req, res, orgId, item.rendered_asset_id);
  });
  routes.get('/api/org/external-content', authorize('ADMIN', 'EDITOR'), async (req, res) => {
    const orgId = ctx.organizationId(req);
    const [folders, sources] = await Promise.all([
      ctx.all(ctx.db, 'SELECT * FROM external_content_folders WHERE organization_id=? ORDER BY name COLLATE NOCASE', [orgId]),
      ctx.all(ctx.db, 'SELECT s.*, f.name AS folder_name FROM external_content_sources s LEFT JOIN external_content_folders f ON f.id=s.folder_id WHERE s.organization_id=? ORDER BY COALESCE(f.name, \'\'), s.name COLLATE NOCASE', [orgId])
    ]);
    return ctx.ok(res, { folders, sources });
  });
  routes.get('/api/org/external-content/sources/:sourceId/preview', authorize('ADMIN', 'EDITOR'), async (req, res) => {
    const orgId = ctx.organizationId(req), sourceId = ctx.clean(req.params.sourceId, 100);
    const source = await ctx.get(ctx.db, 'SELECT * FROM external_content_sources WHERE id=? AND organization_id=? AND status=?', [sourceId, orgId, 'ACTIVE']);
    if (!source) return ctx.fail(res, 404, 'EXTERNAL_SOURCE_NOT_FOUND', 'Fonte RSS não encontrada.');
    const content = await ctx.loadExternalSourceContent(source);
    const previewQuality = req.query.quality === 'full' ? 'full' : 'thumbnail';
    if (req.query.firstOnly === '1') {
      const first = content.items?.[0];
      content.articleUrl = ctx.validExternalUrl(content.articleUrl) || ctx.validExternalUrl(source.url);
      const version = encodeURIComponent(String(source.updated_at || ''));
      const previewImageUrl = first?.imageUrl ? `/api/org/external-content/sources/${encodeURIComponent(sourceId)}/preview-image/0?v=${version}&quality=${previewQuality}` : null;
      content.items = first ? [{ ...first, previewImageUrl, previewImageDataUrl: null }] : [];
      content.previewImageUrl = previewImageUrl;
      content.previewImageDataUrl = null;
      content.qrCodeDataUrl = await ctx.createNewsQrCode(content.articleUrl, 'dataUrl');
      res.set('Cache-Control', 'private, max-age=10, stale-while-revalidate=30');
      return ctx.ok(res, { content });
    }
    content.articleUrl = ctx.validExternalUrl(content.articleUrl) || ctx.validExternalUrl(source.url);
    const version = encodeURIComponent(String(source.updated_at || ''));
    content.items = (content.items || []).map((item, index) => ({
      ...item,
      articleUrl: ctx.validExternalUrl(item.articleUrl) || content.articleUrl || ctx.validExternalUrl(source.url),
      previewImageUrl: item.imageUrl ? `/api/org/external-content/sources/${encodeURIComponent(sourceId)}/preview-image/${index}?v=${version}&quality=${previewQuality}` : null,
      previewImageDataUrl: null
    }));
    content.previewImageUrl = content.items[0]?.previewImageUrl || null;
    content.previewImageDataUrl = null;
    const qrCodeDataUrl = await ctx.createNewsQrCode(content.articleUrl, 'dataUrl');
    if (req.query.rotate === '1') {
      content.items = await Promise.all(content.items.map(async (item) => ({
        ...item,
        qrCodeDataUrl: await ctx.createNewsQrCode(item.articleUrl || content.articleUrl, 'dataUrl')
      })));
    }
    content.qrCodeDataUrl = qrCodeDataUrl;
    res.set('Cache-Control', 'private, max-age=10, stale-while-revalidate=30');
    return ctx.ok(res, { content });
  });
  routes.get('/api/org/external-content/sources/:sourceId/preview-image/:imageIndex', authorize('ADMIN', 'EDITOR'), async (req, res) => {
    const orgId = ctx.organizationId(req), sourceId = ctx.clean(req.params.sourceId, 100), imageIndex = Number(req.params.imageIndex);
    if (!Number.isInteger(imageIndex) || imageIndex < 0) return ctx.fail(res, 400, 'EXTERNAL_PREVIEW_IMAGE_INVALID', 'Miniatura inválida.');
    const source = await ctx.get(ctx.db, 'SELECT * FROM external_content_sources WHERE id=? AND organization_id=? AND status=?', [sourceId, orgId, 'ACTIVE']);
    if (!source) return ctx.fail(res, 404, 'EXTERNAL_SOURCE_NOT_FOUND', 'Fonte RSS não encontrada.');
    const content = await ctx.loadExternalSourceContent(source);
    if (imageIndex >= (content.items?.length || 0)) return ctx.fail(res, 400, 'EXTERNAL_PREVIEW_IMAGE_INVALID', 'Miniatura inválida.');
    const item = content.items?.[imageIndex];
    const previewQuality = req.query.quality === 'full' ? 'full' : 'thumbnail';
    const image = item?.imageUrl ? await ctx.loadExternalPreviewImage(source, imageIndex, item.imageUrl, previewQuality) : null;
    if (!image) return ctx.fail(res, 404, 'EXTERNAL_PREVIEW_IMAGE_NOT_FOUND', 'Miniatura não encontrada no RSS.');
    res.set('Content-Type', image.contentType).set('Cache-Control', 'private, max-age=300, stale-while-revalidate=900');
    return res.send(image.buffer);
  });
  routes.post('/api/org/external-content/folders', authorize('ADMIN'), async (req, res) => {
    const orgId = ctx.organizationId(req), name = ctx.clean(req.body.name, 120);
    if (!name) return ctx.fail(res, 400, 'INVALID_EXTERNAL_FOLDER', 'Informe o nome da pasta.');
    const folderId = ctx.id(), stamp = ctx.nowIso();
    try {
      await ctx.run(ctx.db, 'INSERT INTO external_content_folders(id,organization_id,name,content_type,created_at,updated_at) VALUES(?,?,?,\'RSS\',?,?)', [folderId, orgId, name, stamp, stamp]);
    } catch (error) { if (String(error.message || '').includes('UNIQUE')) return ctx.fail(res, 409, 'EXTERNAL_FOLDER_EXISTS', 'Já existe uma pasta com esse nome.'); throw error; }
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'EXTERNAL_CONTENT_FOLDER', folderId, 'EXTERNAL_CONTENT_FOLDER_CREATED', null, { organizationId: orgId, name });
    return ctx.ok(res, { folder: await ctx.get(ctx.db, 'SELECT * FROM external_content_folders WHERE id=?', [folderId]) });
  });
  routes.patch('/api/org/external-content/folders/:folderId', authorize('ADMIN'), async (req, res) => {
    const orgId = ctx.organizationId(req), folderId = ctx.clean(req.params.folderId, 100), folder = await ctx.get(ctx.db, 'SELECT * FROM external_content_folders WHERE id=? AND organization_id=?', [folderId, orgId]);
    if (!folder) return ctx.fail(res, 404, 'EXTERNAL_FOLDER_NOT_FOUND', 'Pasta RSS não encontrada.');
    const name = ctx.clean(req.body.name, 120);
    if (!name) return ctx.fail(res, 400, 'INVALID_EXTERNAL_FOLDER', 'Informe o nome da pasta.');
    try { await ctx.run(ctx.db, 'UPDATE external_content_folders SET name=?,updated_at=? WHERE id=? AND organization_id=?', [name, ctx.nowIso(), folderId, orgId]); } catch (error) { if (String(error.message || '').includes('UNIQUE')) return ctx.fail(res, 409, 'EXTERNAL_FOLDER_EXISTS', 'Já existe uma pasta com esse nome.'); throw error; }
    return ctx.ok(res, { folder: await ctx.get(ctx.db, 'SELECT * FROM external_content_folders WHERE id=?', [folderId]) });
  });
  routes.delete('/api/org/external-content/folders/:folderId', authorize('ADMIN'), async (req, res) => {
    const orgId = ctx.organizationId(req), folderId = ctx.clean(req.params.folderId, 100), folder = await ctx.get(ctx.db, 'SELECT * FROM external_content_folders WHERE id=? AND organization_id=?', [folderId, orgId]);
    if (!folder) return ctx.fail(res, 404, 'EXTERNAL_FOLDER_NOT_FOUND', 'Pasta RSS não encontrada.');
    await ctx.run(ctx.db, 'DELETE FROM external_content_folders WHERE id=? AND organization_id=?', [folderId, orgId]);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'EXTERNAL_CONTENT_FOLDER', folderId, 'EXTERNAL_CONTENT_FOLDER_DELETED', null, { organizationId: orgId, name: folder.name });
    return ctx.ok(res, { deleted: true, folderId });
  });
  routes.post('/api/org/external-content/sources', authorize('ADMIN'), async (req, res) => {
    const orgId = ctx.organizationId(req), name = ctx.clean(req.body.name, 140), sourceUrl = ctx.validExternalUrl(req.body.url), folderId = ctx.clean(req.body.folderId, 100) || null;
    if (!name || !sourceUrl) return ctx.fail(res, 400, 'INVALID_EXTERNAL_SOURCE', 'Informe o nome e um endereço HTTP ou HTTPS válido.');
    if (folderId && !(await ctx.get(ctx.db, 'SELECT id FROM external_content_folders WHERE id=? AND organization_id=?', [folderId, orgId]))) return ctx.fail(res, 403, 'EXTERNAL_FOLDER_SCOPE_FORBIDDEN', 'Pasta RSS fora do escopo da empresa.');
    const sourceId = ctx.id(), stamp = ctx.nowIso();
    await ctx.run(ctx.db, 'INSERT INTO external_content_sources(id,organization_id,folder_id,name,url,content_type,status,created_at,updated_at) VALUES(?,?,?,?,?,\'RSS\',\'ACTIVE\',?,?)', [sourceId, orgId, folderId, name, sourceUrl, stamp, stamp]);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'EXTERNAL_CONTENT_SOURCE', sourceId, 'EXTERNAL_CONTENT_SOURCE_CREATED', null, { organizationId: orgId, folderId, url: sourceUrl });
    return ctx.ok(res, { source: await ctx.get(ctx.db, 'SELECT * FROM external_content_sources WHERE id=?', [sourceId]) });
  });
  routes.patch('/api/org/external-content/sources/:sourceId', authorize('ADMIN'), async (req, res) => {
    const orgId = ctx.organizationId(req), sourceId = ctx.clean(req.params.sourceId, 100), source = await ctx.get(ctx.db, 'SELECT * FROM external_content_sources WHERE id=? AND organization_id=?', [sourceId, orgId]);
    if (!source) return ctx.fail(res, 404, 'EXTERNAL_SOURCE_NOT_FOUND', 'Fonte RSS não encontrada.');
    const name = ctx.clean(req.body.name ?? source.name, 140), sourceUrl = ctx.validExternalUrl(req.body.url ?? source.url), folderId = ctx.clean(req.body.folderId ?? source.folder_id, 100) || null, status = ['ACTIVE', 'INACTIVE'].includes(req.body.status) ? req.body.status : source.status;
    if (!name || !sourceUrl) return ctx.fail(res, 400, 'INVALID_EXTERNAL_SOURCE', 'Informe o nome e um endereço HTTP ou HTTPS válido.');
    if (folderId && !(await ctx.get(ctx.db, 'SELECT id FROM external_content_folders WHERE id=? AND organization_id=?', [folderId, orgId]))) return ctx.fail(res, 403, 'EXTERNAL_FOLDER_SCOPE_FORBIDDEN', 'Pasta RSS fora do escopo da empresa.');
    await ctx.run(ctx.db, 'UPDATE external_content_sources SET folder_id=?,name=?,url=?,status=?,updated_at=? WHERE id=? AND organization_id=?', [folderId, name, sourceUrl, status, ctx.nowIso(), sourceId, orgId]);
    return ctx.ok(res, { source: await ctx.get(ctx.db, 'SELECT * FROM external_content_sources WHERE id=?', [sourceId]) });
  });
  routes.delete('/api/org/external-content/sources/:sourceId', authorize('ADMIN'), async (req, res) => {
    const orgId = ctx.organizationId(req), sourceId = ctx.clean(req.params.sourceId, 100), source = await ctx.get(ctx.db, 'SELECT * FROM external_content_sources WHERE id=? AND organization_id=?', [sourceId, orgId]);
    if (!source) return ctx.fail(res, 404, 'EXTERNAL_SOURCE_NOT_FOUND', 'Fonte RSS não encontrada.');
    await ctx.run(ctx.db, 'DELETE FROM external_content_sources WHERE id=? AND organization_id=?', [sourceId, orgId]);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'EXTERNAL_CONTENT_SOURCE', sourceId, 'EXTERNAL_CONTENT_SOURCE_DELETED', null, { organizationId: orgId, name: source.name });
    return ctx.ok(res, { deleted: true, sourceId });
  });
};

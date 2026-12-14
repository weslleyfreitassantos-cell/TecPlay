// Rotas: google drive (14 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  ctx.app.get('/api/org/google-drive/public-sources', ...ctx.driveViewer, async (req, res) => {
    try {
      const playlistId = ctx.clean(req.query.playlistId || req.query.playlist_id, 100);
      const modes = await ctx.drivePlaylistModes(ctx.organizationId(req), playlistId);
      const sources = await ctx.loadTecRedesDriveSources();
      return ctx.ok(res, { configured: true, playlistId: playlistId || null, sources: sources.map((source) => ctx.driveSourcePublic(source, '/api/org/google-drive/media', { playlistAttached: modes.has(String(source.id)), playlistPlaybackMode: modes.get(String(source.id)) })) });
    } catch (error) { return ctx.driveError(res, error, 'Não foi possível carregar as pastas públicas do Google Drive.'); }
  });
  ctx.app.post('/api/org/google-drive/public-sources', ...ctx.driveManager, async (req, res) => {
    const folderUrl = ctx.clean(req.body.folderUrl || req.body.folder_url, 600);
    const name = ctx.clean(req.body.name, 140);
    let valid = false;
    try { const parsed = new URL(folderUrl); valid = ['http:', 'https:'].includes(parsed.protocol) && ['drive.google.com', 'www.google.com'].includes(parsed.hostname.toLowerCase()); } catch (_) { valid = false; }
    if (!name || !valid) return ctx.fail(res, 400, 'INVALID_GOOGLE_DRIVE_SOURCE', 'Informe um nome e o link completo de uma pasta pública do Google Drive.');
    try {
      const result = await ctx.tecredes.createPublicSource({ folderUrl, name });
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'GOOGLE_DRIVE_SOURCE', result.source?.id || ctx.id(), 'GOOGLE_DRIVE_SOURCE_CREATED', null, { organizationId: ctx.organizationId(req), name });
      return ctx.ok(res, { source: result.source ? ctx.driveSourcePublic(result.source) : null });
    } catch (error) { return ctx.driveError(res, error, 'Não foi possível cadastrar essa pasta pública. Confirme se o link está compartilhado como leitor.'); }
  });
  ctx.app.post('/api/org/google-drive/public-sources/:sourceId/attach-to-playlist', ...ctx.driveManager, ctx.playlistManager, async (req, res) => {
    const sourceId = ctx.clean(req.params.sourceId, 120), playlistId = ctx.clean(req.body.playlistId || req.body.playlist_id, 100), playbackMode = ctx.normalizeDrivePlaylistPlaybackMode(req.body.playbackMode || req.body.playback_mode);
    const requestedInsertAt = req.body.insertAt ?? req.body.insert_at;
    if (!playlistId) return ctx.fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
    try {
      const source = (await ctx.loadTecRedesDriveSources()).find((entry) => String(entry.id) === sourceId);
      if (!source) return ctx.fail(res, 404, 'GOOGLE_DRIVE_SOURCE_NOT_FOUND', 'Pasta pública não encontrada no servidor do Tec Redes.');
      const result = await ctx.attachTecRedesDriveSourceToPlaylist(ctx.organizationId(req), source, playlistId, playbackMode, req.session.user.id, req.session.user.customerId, requestedInsertAt, req.body.zoneId || req.body.zone_id);
      return ctx.ok(res, { source: ctx.driveSourcePublic(source, '/api/org/google-drive/media', { playlistAttached: true, playlistPlaybackMode: result.playbackMode }), playlistId, added: result.added, linked: result.linked, moved: result.moved, playbackMode: result.playbackMode });
    } catch (error) { return ctx.driveError(res, error, 'Não foi possível associar essa pasta à playlist.'); }
  });
  ctx.app.delete('/api/org/google-drive/public-sources/:sourceId/detach-from-playlist', ...ctx.driveManager, ctx.playlistManager, async (req, res) => {
    const sourceId = ctx.clean(req.params.sourceId, 120), playlistId = ctx.clean(req.body.playlistId || req.body.playlist_id, 100);
    if (!playlistId) return ctx.fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
    return ctx.detachTecRedesDriveSourceFromPlaylist(req, res, ctx.organizationId(req), sourceId, playlistId);
  });
  ctx.app.post('/api/org/google-drive/playlist-instances/:instanceId/copy', ctx.playlistManager, async (req, res) => {
    const instanceId = ctx.clean(req.params.instanceId, 120), playlistId = ctx.clean(req.body.playlistId || req.body.playlist_id, 100), orgId = ctx.organizationId(req);
    if (!playlistId) return ctx.fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
    const sourceInstance = await ctx.get(ctx.db, 'SELECT * FROM playlist_google_drive_instances WHERE id=? AND playlist_id=? AND organization_id=?', [instanceId, playlistId, orgId]);
    if (!sourceInstance) return ctx.fail(res, 404, 'GOOGLE_DRIVE_FOLDER_INSTANCE_NOT_FOUND', 'A pasta não está mais disponível nesta playlist.');
    const stamp = ctx.nowIso(), newInstanceId = ctx.id();
    try {
      await ctx.withTransaction(ctx.db, async () => {
        await ctx.run(ctx.db, 'INSERT INTO playlist_google_drive_instances(id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,sort_order,duration_seconds,schedule_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', [newInstanceId, playlistId, orgId, sourceInstance.source_id, sourceInstance.source_name, sourceInstance.playback_mode, sourceInstance.items_per_turn, sourceInstance.muted, Number.MAX_SAFE_INTEGER, Number(sourceInstance.duration_seconds || 0), sourceInstance.schedule_json || null, stamp, stamp]);
        const sourceItems = await ctx.all(ctx.db, `SELECT pi.*,ma.media_type FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id WHERE pi.playlist_id=? AND pi.drive_folder_instance_id=? ORDER BY pi.sort_order,pi.created_at`, [playlistId, instanceId]);
        const maxOrder = Number((await ctx.get(ctx.db, 'SELECT COALESCE(MAX(sort_order),-1) AS value FROM playlist_items WHERE playlist_id=?', [playlistId]))?.value ?? -1) + 1;
        for (const item of sourceItems) await ctx.run(ctx.db, 'INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', [ctx.id(), playlistId, item.media_asset_id, newInstanceId, maxOrder + sourceItems.indexOf(item), item.duration_seconds, item.muted, stamp, stamp]);
        const currentItems = await ctx.all(ctx.db, 'SELECT id,drive_folder_instance_id,sort_order,created_at FROM playlist_items WHERE playlist_id=? ORDER BY sort_order,created_at', [playlistId]);
        const blocks = [];
        const blockByKey = new Map();
        for (const item of currentItems) {
          const key = item.drive_folder_instance_id ? `folder:${item.drive_folder_instance_id}` : `item:${item.id}`;
          let block = blockByKey.get(key);
          if (!block) { block = { key, instanceId: item.drive_folder_instance_id || null, items: [] }; blockByKey.set(key, block); blocks.push(block); }
          block.items.push(item);
        }
        const originalIndex = blocks.findIndex((block) => block.instanceId === instanceId);
        const copyBlock = blocks.find((block) => block.instanceId === newInstanceId);
        if (copyBlock) {
          blocks.splice(blocks.indexOf(copyBlock), 1);
          blocks.splice(Math.max(0, originalIndex + 1), 0, copyBlock);
        }
        let order = 0;
        for (const block of blocks) {
          for (const item of block.items) await ctx.run(ctx.db, 'UPDATE playlist_items SET sort_order=?,updated_at=? WHERE id=? AND playlist_id=?', [order++, stamp, item.id, playlistId]);
          if (block.instanceId) await ctx.run(ctx.db, 'UPDATE playlist_google_drive_instances SET sort_order=?,updated_at=? WHERE id=? AND playlist_id=?', [order - block.items.length, stamp, block.instanceId, playlistId]);
        }
        await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      });
      return ctx.ok(res, { playlistId, sourceId: sourceInstance.source_id, instanceId: newInstanceId });
    } catch (error) { return ctx.fail(res, error.statusCode || 500, error.code || 'GOOGLE_DRIVE_FOLDER_COPY_FAILED', error.message || 'Não foi possível copiar a pasta na playlist.'); }
  });
  ctx.app.delete('/api/org/google-drive/playlist-instances/:instanceId', ctx.playlistManager, async (req, res) => {
    const instanceId = ctx.clean(req.params.instanceId, 120), playlistId = ctx.clean(req.body.playlistId || req.body.playlist_id, 100), orgId = ctx.organizationId(req);
    if (!playlistId) return ctx.fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
    const instance = await ctx.get(ctx.db, 'SELECT * FROM playlist_google_drive_instances WHERE id=? AND playlist_id=? AND organization_id=?', [instanceId, playlistId, orgId]);
    if (!instance) return ctx.fail(res, 404, 'GOOGLE_DRIVE_FOLDER_INSTANCE_NOT_FOUND', 'A pasta não está mais disponível nesta playlist.');
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, 'DELETE FROM playlist_items WHERE playlist_id=? AND drive_folder_instance_id=?', [playlistId, instanceId]);
      await ctx.run(ctx.db, 'DELETE FROM playlist_google_drive_instances WHERE id=? AND playlist_id=? AND organization_id=?', [instanceId, playlistId, orgId]);
      const remaining = await ctx.get(ctx.db, 'SELECT id FROM playlist_google_drive_instances WHERE playlist_id=? AND organization_id=? AND source_id=? LIMIT 1', [playlistId, orgId, instance.source_id]);
      if (!remaining) await ctx.run(ctx.db, 'DELETE FROM playlist_google_drive_sources WHERE playlist_id=? AND organization_id=? AND source_id=?', [playlistId, orgId, instance.source_id]);
      await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'GOOGLE_DRIVE_FOLDER_INSTANCE_REMOVED', null, { organizationId: orgId, sourceId: instance.source_id, instanceId });
    });
    return ctx.ok(res, { removed: true, playlistId, instanceId });
  });
  ctx.app.patch('/api/org/google-drive/playlist-instances/:instanceId', ctx.playlistManager, async (req, res) => {
    const instanceId = ctx.clean(req.params.instanceId, 120), playlistId = ctx.clean(req.body.playlistId || req.body.playlist_id, 100), orgId = ctx.organizationId(req);
    if (!playlistId) return ctx.fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
    const instance = await ctx.get(ctx.db, 'SELECT * FROM playlist_google_drive_instances WHERE id=? AND playlist_id=? AND organization_id=?', [instanceId, playlistId, orgId]);
    if (!instance) return ctx.fail(res, 404, 'GOOGLE_DRIVE_FOLDER_INSTANCE_NOT_FOUND', 'A pasta não está mais disponível nesta playlist.');
    const sourceName = ctx.clean(req.body.sourceName ?? req.body.source_name ?? instance.source_name, 140) || 'Pasta do Google Drive';
    const playbackMode = ctx.normalizeDrivePlaylistPlaybackMode(req.body.playbackMode ?? req.body.playback_mode, instance.playback_mode);
    const itemsPerTurn = ctx.normalizeDriveItemsPerTurn(req.body.itemsPerTurn ?? req.body.items_per_turn, instance.items_per_turn);
    const muted = ctx.normalizeBooleanFlag(req.body.muted, Number(instance.muted) === 1);
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, 'UPDATE playlist_google_drive_instances SET source_name=?,playback_mode=?,items_per_turn=?,muted=?,updated_at=? WHERE id=? AND playlist_id=? AND organization_id=?', [sourceName, playbackMode, itemsPerTurn, muted ? 1 : 0, stamp, instanceId, playlistId, orgId]);
      if (Object.prototype.hasOwnProperty.call(req.body || {}, 'muted')) await ctx.run(ctx.db, 'UPDATE playlist_items SET muted=? WHERE playlist_id=? AND drive_folder_instance_id=?', [muted ? 1 : 0, playlistId, instanceId]);
      await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
    });
    return ctx.ok(res, { playlistId, instanceId, sourceName, playbackMode, itemsPerTurn, muted });
  });
  ctx.app.patch('/api/org/google-drive/public-sources/:sourceId/playlist-mode', ...ctx.driveManager, ctx.playlistManager, async (req, res) => {
    const sourceId = ctx.clean(req.params.sourceId, 120), playlistId = ctx.clean(req.body.playlistId || req.body.playlist_id, 100), instanceId = ctx.clean(req.body.instanceId || req.body.instance_id, 120);
    if (!playlistId) return ctx.fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
    const orgId = ctx.organizationId(req);
    const playlist = await ctx.get(ctx.db, 'SELECT id FROM playlists WHERE id=? AND organization_id=? AND status=\'ACTIVE\'', [playlistId, orgId]);
    if (!playlist) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    const link = instanceId
      ? await ctx.get(ctx.db, 'SELECT id,playback_mode,items_per_turn,muted FROM playlist_google_drive_instances WHERE id=? AND playlist_id=? AND organization_id=? AND source_id=?', [instanceId, playlistId, orgId, sourceId])
      : await ctx.get(ctx.db, 'SELECT id,playback_mode,items_per_turn,muted FROM playlist_google_drive_sources WHERE playlist_id=? AND organization_id=? AND source_id=?', [playlistId, orgId, sourceId]);
    if (!link) return ctx.fail(res, 404, 'GOOGLE_DRIVE_SOURCE_NOT_ATTACHED', 'Associe a pasta à playlist antes de configurar o modo de exibição.');
    const requestedPlaybackMode = req.body.playbackMode ?? req.body.playback_mode;
    const playbackMode = ctx.normalizeDrivePlaylistPlaybackMode(requestedPlaybackMode, link.playback_mode || 'ALL');
    const hasItemsPerTurn = Object.prototype.hasOwnProperty.call(req.body || {}, 'itemsPerTurn') || Object.prototype.hasOwnProperty.call(req.body || {}, 'items_per_turn');
    const requestedItemsPerTurn = req.body.itemsPerTurn ?? req.body.items_per_turn;
    const legacyItemsFallback = requestedPlaybackMode !== undefined
      ? (playbackMode === 'ONE_PER_TURN' ? (Number(link.items_per_turn) || 1) : 0)
      : Number(link.items_per_turn || 0);
    const itemsPerTurn = ctx.normalizeDriveItemsPerTurn(hasItemsPerTurn ? requestedItemsPerTurn : undefined, legacyItemsFallback);
    const hasMuted = Object.prototype.hasOwnProperty.call(req.body || {}, 'muted') || Object.prototype.hasOwnProperty.call(req.body || {}, 'muteFiles');
    const muted = ctx.normalizeBooleanFlag(hasMuted ? (req.body.muted ?? req.body.muteFiles) : undefined, Number(link.muted) === 1);
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, `UPDATE ${instanceId ? 'playlist_google_drive_instances' : 'playlist_google_drive_sources'} SET playback_mode=?,items_per_turn=?,muted=?,updated_at=? WHERE id=?`, [playbackMode, itemsPerTurn, muted ? 1 : 0, stamp, link.id]);
      if (!instanceId) await ctx.run(ctx.db, 'UPDATE playlist_google_drive_instances SET playback_mode=?,items_per_turn=?,muted=?,updated_at=? WHERE playlist_id=? AND organization_id=? AND source_id=?', [playbackMode, itemsPerTurn, muted ? 1 : 0, stamp, playlistId, orgId, sourceId]);
      if (hasMuted) {
        if (instanceId) await ctx.run(ctx.db, 'UPDATE playlist_items SET muted=? WHERE playlist_id=? AND drive_folder_instance_id=?', [muted ? 1 : 0, playlistId, instanceId]);
        else await ctx.run(ctx.db, `UPDATE playlist_items SET muted=? WHERE playlist_id=? AND media_asset_id IN (
            SELECT id FROM media_assets WHERE organization_id=? AND source_type='GOOGLE_DRIVE' AND remote_source_id=?
          )`, [muted ? 1 : 0, playlistId, orgId, sourceId]);
      }
      await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'GOOGLE_DRIVE_SOURCE_PLAYBACK_MODE_UPDATED', null, { organizationId: orgId, sourceId, playbackMode, itemsPerTurn, muted });
    });
    return ctx.ok(res, { playlistId, sourceId, instanceId: instanceId || null, playbackMode, itemsPerTurn, muted });
  });
  ctx.app.post('/api/org/google-drive/public-sources/:sourceId/sync', ...ctx.driveManager, async (req, res) => {
    const sourceId = ctx.clean(req.params.sourceId, 120);
    try {
      const result = await ctx.tecredes.syncPublicSource(sourceId);
      const source = result.source || (await ctx.loadTecRedesDriveSources()).find((entry) => String(entry.id) === sourceId);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'GOOGLE_DRIVE_SOURCE', sourceId, 'GOOGLE_DRIVE_SOURCE_SYNCED', null, { organizationId: ctx.organizationId(req) });
      const playlistSync = source ? await ctx.reconcileTecRedesDriveSourcePlaylists(ctx.organizationId(req), source, req.session.user.id, req.session.user.customerId) : { playlists: 0, added: 0, removed: 0 };
      return ctx.ok(res, { source: source ? ctx.driveSourcePublic(source) : null, changed: Boolean(result.changed), playlistSync });
    } catch (error) { return ctx.driveError(res, error, 'Não foi possível sincronizar essa pasta pública.'); }
  });
  ctx.app.patch('/api/org/google-drive/public-sources/:sourceId', ...ctx.driveManager, async (req, res) => {
    const sourceId = ctx.clean(req.params.sourceId, 120), body = {};
    if (req.body.name !== undefined) body.name = ctx.clean(req.body.name, 140);
    if (req.body.orderMode !== undefined) body.orderMode = req.body.orderMode === 'random' ? 'random' : 'sequential';
    if ((!body.name && req.body.name !== undefined) || (!Object.keys(body).length)) return ctx.fail(res, 400, 'INVALID_GOOGLE_DRIVE_SOURCE', 'Informe uma alteração válida para a pasta.');
    try {
      const result = await ctx.tecredes.updatePublicSource(sourceId, body);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'GOOGLE_DRIVE_SOURCE', sourceId, 'GOOGLE_DRIVE_SOURCE_UPDATED', null, { organizationId: ctx.organizationId(req), ...body });
      return ctx.ok(res, { source: result.source ? ctx.driveSourcePublic(result.source) : null });
    } catch (error) { return ctx.driveError(res, error, 'Não foi possível atualizar essa pasta pública.'); }
  });
  ctx.app.delete('/api/org/google-drive/public-sources/:sourceId', ...ctx.driveManager, async (req, res) => {
    const sourceId = ctx.clean(req.params.sourceId, 120);
    try {
      await ctx.tecredes.deletePublicSource(sourceId);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'GOOGLE_DRIVE_SOURCE', sourceId, 'GOOGLE_DRIVE_SOURCE_DELETED', null, { organizationId: ctx.organizationId(req) });
      return ctx.ok(res, { deleted: true, sourceId });
    } catch (error) { return ctx.driveError(res, error, 'Não foi possível excluir essa pasta pública.'); }
  });
  ctx.app.get('/api/org/google-drive/media/:sourceId/:fileId/thumbnail', ...ctx.driveViewer, async (req, res) => {
    try {
      const { source, publicFile } = await ctx.findTecRedesDriveFile(ctx.clean(req.params.sourceId, 120), ctx.clean(req.params.fileId, 240));
      if (publicFile.media_type !== 'IMAGE') return ctx.fail(res, 400, 'GOOGLE_DRIVE_THUMBNAIL_UNSUPPORTED', 'Miniaturas estão disponíveis somente para imagens.');
      return ctx.proxyTecRedesDriveThumbnail(req, res, source.publicToken, req.params.fileId);
    } catch (error) { return ctx.driveError(res, error, 'Não foi possível carregar a miniatura do Google Drive.'); }
  });
  ctx.app.get('/api/org/google-drive/media/:sourceId/:fileId', ...ctx.driveViewer, async (req, res) => {
    try {
      const { source } = await ctx.findTecRedesDriveFile(ctx.clean(req.params.sourceId, 120), ctx.clean(req.params.fileId, 240));
      return ctx.proxyTecRedesDriveMedia(req, res, source.publicToken, req.params.fileId);
    } catch (error) { return ctx.driveError(res, error, 'Não foi possível carregar o arquivo do Google Drive.'); }
  });
  ctx.app.post('/api/org/google-drive/assets/import', ...ctx.driveManager, async (req, res) => {
    try {
      const sourceId = ctx.clean(req.body.sourceId || req.body.source_id, 120), fileId = ctx.clean(req.body.fileId || req.body.file_id, 240);
      if (!sourceId || !fileId) return ctx.fail(res, 400, 'INVALID_GOOGLE_DRIVE_FILE', 'Selecione um arquivo do Google Drive.');
      const { source, file } = await ctx.findTecRedesDriveFile(sourceId, fileId);
      const asset = await ctx.importTecRedesDriveFile(ctx.organizationId(req), source, file, req.session.user.id, req.session.user.customerId);
      return ctx.ok(res, { asset: ctx.mediaPublic(asset) });
    } catch (error) { return ctx.driveError(res, error, 'Não foi possível adicionar o arquivo do Google Drive à biblioteca.'); }
  });
};

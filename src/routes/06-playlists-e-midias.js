// Rotas: playlists e midias (84 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  const registerChunkUploads = require('../shared/uploads-em-partes');
  registerChunkUploads(ctx, `${ctx.currentPlaylistPrefix}/media/uploads`, [ctx.playlistManager], (req) => ctx.organizationId(req));
  registerChunkUploads(ctx, '/api/organizations/:orgId/media/uploads', [ctx.organizationPathMiddleware()], (req) => req.params.orgId);
  ctx.app.get(`${ctx.currentPlaylistPrefix}/playlists`, ctx.playlistViewer, async (req, res) => ctx.ok(res, { playlists: await ctx.playlistRows(ctx.organizationId(req)) }));
  ctx.app.get(`${ctx.currentPlaylistPrefix}/playlist-groupings`, ctx.playlistViewer, async (req, res) => { const orgId = ctx.organizationId(req); return ctx.ok(res, { groupings: await ctx.playlistGroupingRows(orgId), available_resources: await ctx.listPlayableGroupingResources(orgId) }); });
  ctx.app.post(`${ctx.currentPlaylistPrefix}/playlist-groupings`, ctx.playlistManager, async (req, res) => ctx.savePlaylistGrouping(req, res, ctx.organizationId(req)));
  ctx.app.patch(`${ctx.currentPlaylistPrefix}/playlist-groupings/:groupingId`, ctx.playlistManager, async (req, res) => ctx.savePlaylistGrouping(req, res, ctx.organizationId(req), req.params.groupingId));
  ctx.app.post(`${ctx.currentPlaylistPrefix}/playlist-groupings/:groupingId/duplicate`, ctx.playlistManager, async (req, res) => ctx.duplicatePlaylistGrouping(req, res, ctx.organizationId(req), req.params.groupingId));
  ctx.app.delete(`${ctx.currentPlaylistPrefix}/playlist-groupings/:groupingId`, ctx.playlistManager, async (req, res) => ctx.deletePlaylistGrouping(req, res, ctx.organizationId(req), req.params.groupingId));
  ctx.app.post(`${ctx.currentPlaylistPrefix}/playlists`, ctx.playlistManager, async (req, res) => ctx.createPlaylistForOrganization(req, res, ctx.organizationId(req)));
  ctx.app.post(`${ctx.currentPlaylistPrefix}/playlists/:playlistId/groupings`, ctx.playlistManager, async (req, res) => ctx.attachPlaylistGrouping(req, res, ctx.organizationId(req), req.params.playlistId));
  const playlistRevision = async (res, orgId, playlistId) => {
    res.set('Cache-Control', 'no-store');
    const row = await ctx.get(ctx.db, 'SELECT version FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
    return row ? ctx.ok(res, { version: Number(row.version) }) : ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
  };
  ctx.app.get(`${ctx.currentPlaylistPrefix}/playlists/:playlistId/revision`, ctx.playlistViewer, async (req, res) => playlistRevision(res, ctx.organizationId(req), req.params.playlistId));
  ctx.app.get('/api/organizations/:orgId/playlists/:playlistId/revision', ctx.organizationPathMiddleware(), async (req, res) => playlistRevision(res, req.params.orgId, req.params.playlistId));
  ctx.app.get(`${ctx.currentPlaylistPrefix}/playlists/:playlistId`, ctx.playlistViewer, async (req, res) => { const playlist = await ctx.playlistDetail(ctx.organizationId(req), req.params.playlistId); return playlist ? ctx.ok(res, { playlist }) : ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.'); });
  ctx.app.put(`${ctx.currentPlaylistPrefix}/playlists/:playlistId`, ctx.playlistManager, async (req, res) => ctx.updatePlaylistForOrganization(req, res, ctx.organizationId(req), req.params.playlistId));
  ctx.app.delete(`${ctx.currentPlaylistPrefix}/playlists/:playlistId/contents`, ctx.playlistManager, async (req, res) => ctx.clearPlaylistContents(req, res, ctx.organizationId(req), req.params.playlistId));
  ctx.app.patch(`${ctx.currentPlaylistPrefix}/playlists/:playlistId/items/:itemId/schedule`, ctx.playlistManager, async (req, res) => ctx.savePlaylistItemSchedule(req, res, ctx.organizationId(req), req.params.playlistId, req.params.itemId));
  ctx.app.delete(`${ctx.currentPlaylistPrefix}/playlists/:playlistId/items/:itemId/schedule`, ctx.playlistManager, async (req, res) => ctx.savePlaylistItemSchedule(req, res, ctx.organizationId(req), req.params.playlistId, req.params.itemId));
  ctx.app.patch(`${ctx.currentPlaylistPrefix}/playlists/:playlistId/entries/:entryType/:entryId/schedule`, ctx.playlistManager, async (req, res) => ctx.savePlaylistEntrySchedule(req, res, ctx.organizationId(req), req.params.playlistId, req.params.entryType, req.params.entryId));
  ctx.app.delete(`${ctx.currentPlaylistPrefix}/playlists/:playlistId/entries/:entryType/:entryId/schedule`, ctx.playlistManager, async (req, res) => ctx.savePlaylistEntrySchedule(req, res, ctx.organizationId(req), req.params.playlistId, req.params.entryType, req.params.entryId));
  ctx.app.put(`${ctx.currentPlaylistPrefix}/playlists/:playlistId/items/:itemId/schedule`, ctx.playlistManager, async (req, res) => ctx.saveItemSchedule(req, res, ctx.organizationId(req)));
  ctx.app.put(`${ctx.currentPlaylistPrefix}/playlists/:playlistId/zones/:zoneId/fit`, ctx.playlistManager, async (req, res) => ctx.saveZoneFit(req, res, ctx.organizationId(req)));
  ctx.app.post(`${ctx.currentPlaylistPrefix}/playlists/:playlistId/blocks`, ctx.playlistManager, async (req, res) => ctx.addSpatialBlock(req, res, ctx.organizationId(req)));
  ctx.app.post('/api/organizations/:orgId/playlists/:playlistId/blocks', ctx.organizationPathMiddleware(), async (req, res) => ctx.addSpatialBlock(req, res, req.params.orgId));
  ctx.app.delete(`${ctx.currentPlaylistPrefix}/playlists/:playlistId/blocks/:zoneId`, ctx.playlistManager, async (req, res) => ctx.removeSpatialBlock(req, res, ctx.organizationId(req)));
  ctx.app.delete('/api/organizations/:orgId/playlists/:playlistId/blocks/:zoneId', ctx.organizationPathMiddleware(), async (req, res) => ctx.removeSpatialBlock(req, res, req.params.orgId));
  ctx.app.put('/api/organizations/:orgId/playlists/:playlistId/zones/:zoneId/fit', ctx.organizationPathMiddleware(), async (req, res) => ctx.saveZoneFit(req, res, req.params.orgId));
  ctx.app.put('/api/organizations/:orgId/playlists/:playlistId/items/:itemId/schedule', ctx.organizationPathMiddleware(), async (req, res) => ctx.saveItemSchedule(req, res, req.params.orgId));
  ctx.app.post(`${ctx.currentPlaylistPrefix}/playlists/:playlistId/duplicate`, ctx.playlistManager, async (req, res) => ctx.duplicatePlaylistForOrganization(req, res, ctx.organizationId(req), req.params.playlistId));
  ctx.app.delete(`${ctx.currentPlaylistPrefix}/playlists/:playlistId`, ctx.playlistManager, async (req, res) => ctx.deletePlaylistForOrganization(req, res, ctx.organizationId(req), req.params.playlistId));
  ctx.app.get(`${ctx.currentPlaylistPrefix}/media/folders`, ctx.playlistViewer, async (req, res) => ctx.ok(res, { folders: await ctx.mediaFolders(ctx.organizationId(req)) }));
  ctx.app.post(`${ctx.currentPlaylistPrefix}/media/folders`, ctx.playlistManager, async (req, res) => ctx.createMediaFolder(req, res, ctx.organizationId(req)));
  ctx.app.patch(`${ctx.currentPlaylistPrefix}/media/folders/:folderId`, ctx.playlistManager, async (req, res) => ctx.updateMediaFolder(req, res, ctx.organizationId(req), req.params.folderId));
  ctx.app.delete(`${ctx.currentPlaylistPrefix}/media/folders/:folderId`, ctx.playlistManager, async (req, res) => ctx.deleteMediaFolder(req, res, ctx.organizationId(req), req.params.folderId));
  ctx.app.get(`${ctx.currentPlaylistPrefix}/media`, ctx.playlistViewer, async (req, res) => ctx.ok(res, { assets: (await ctx.mediaRows(ctx.organizationId(req), ctx.clean(req.query.folderId, 100) || null, req.query.includeFolders === '1', req.query.mediaType)).map((asset) => ctx.mediaPublic(asset)) }));
  ctx.app.patch(`${ctx.currentPlaylistPrefix}/media/:assetId/schedule`, ctx.playlistManager, async (req, res) => ctx.saveMediaAssetSchedule(req, res, ctx.organizationId(req), req.params.assetId));
  ctx.app.delete(`${ctx.currentPlaylistPrefix}/media/:assetId/schedule`, ctx.playlistManager, async (req, res) => ctx.saveMediaAssetSchedule(req, res, ctx.organizationId(req), req.params.assetId));
  ctx.app.post(`${ctx.currentPlaylistPrefix}/media/import-url`, ctx.playlistManager, async (req, res) => ctx.importMediaFromUrl(req, res, ctx.organizationId(req), `${ctx.currentPlaylistPrefix}/media`));
  ctx.app.post(`${ctx.currentPlaylistPrefix}/media`, ctx.playlistManager, (req, res, next) => ctx.mediaUpload.array('files', 30)(req, res, (error) => error ? ctx.failMediaUpload(res, error) : next()), ctx.mediaUploadCleanup, async (req, res) => ctx.saveMediaUploads(req, res, ctx.organizationId(req), `${ctx.currentPlaylistPrefix}/media`));
  ctx.app.delete(`${ctx.currentPlaylistPrefix}/media/empty`, ctx.playlistManager, async (req, res) => ctx.emptyMediaLibrary(req, res, ctx.organizationId(req)));
  ctx.app.patch(`${ctx.currentPlaylistPrefix}/media/:assetId`, ctx.playlistManager, async (req, res) => ctx.updateMediaAsset(req, res, ctx.organizationId(req), req.params.assetId));
  ctx.app.post(`${ctx.currentPlaylistPrefix}/media/:assetId/duplicate`, ctx.playlistManager, async (req, res) => ctx.duplicateMediaAsset(req, res, ctx.organizationId(req), req.params.assetId));
  ctx.app.put(`${ctx.currentPlaylistPrefix}/media/:assetId/file`, ctx.playlistManager, (req, res, next) => ctx.mediaUpload.single('file')(req, res, (error) => error ? ctx.failMediaUpload(res, error, true) : next()), ctx.mediaUploadCleanup, async (req, res) => ctx.replaceMediaAssetFile(req, res, ctx.organizationId(req), req.params.assetId));
  ctx.app.patch(`${ctx.currentPlaylistPrefix}/media/:assetId/folder`, ctx.playlistManager, async (req, res) => ctx.moveMediaAsset(req, res, ctx.organizationId(req), req.params.assetId));
  ctx.app.delete(`${ctx.currentPlaylistPrefix}/media/:assetId`, ctx.playlistManager, async (req, res) => ctx.deleteMediaAsset(req, res, ctx.organizationId(req), req.params.assetId));
  ctx.app.post(`${ctx.currentPlaylistPrefix}/media/:assetId/add-to-playlist`, ctx.playlistManager, async (req, res) => ctx.addMediaAssetToPlaylist(req, res, ctx.organizationId(req), req.params.assetId));
  ctx.app.get(`${ctx.currentPlaylistPrefix}/media/:assetId/thumbnail`, ctx.playlistViewer, async (req, res) => ctx.sendMediaThumbnail(req, res, ctx.organizationId(req), req.params.assetId));
  ctx.app.get(`${ctx.currentPlaylistPrefix}/media/:assetId/file`, ctx.playlistViewer, async (req, res) => { const asset = await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [req.params.assetId, ctx.organizationId(req)]); if (!asset) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.'); if (ctx.isRemoteMediaAsset(asset)) return ctx.proxyTecRedesDriveMedia(req, res, asset.remote_public_token, asset.remote_file_id); const file = ctx.mediaStoragePath(asset.storage_key); if (!file || !ctx.fs.existsSync(file)) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.'); res.set('Cache-Control', 'private, no-cache, must-revalidate'); return res.type(ctx.mediaExtension(asset.mime_type) ? asset.mime_type : 'application/octet-stream').sendFile(ctx.path.basename(file), { root: ctx.path.dirname(file) }); });
  ctx.app.get(`${ctx.currentPlaylistPrefix}/terminal-groups`, ctx.playlistViewer, async (req, res) => ctx.ok(res, { groups: await ctx.terminalGroups(ctx.organizationId(req)) }));
  ctx.app.post(`${ctx.currentPlaylistPrefix}/terminal-groups`, ctx.playlistManager, async (req, res) => ctx.saveTerminalGroup(req, res, ctx.organizationId(req)));
  ctx.app.put(`${ctx.currentPlaylistPrefix}/terminal-groups/:groupId`, ctx.playlistManager, async (req, res) => ctx.saveTerminalGroup(req, res, ctx.organizationId(req), req.params.groupId));
  ctx.app.delete(`${ctx.currentPlaylistPrefix}/terminal-groups/:groupId`, ctx.playlistManager, async (req, res) => ctx.deleteTerminalGroup(req, res, ctx.organizationId(req), req.params.groupId));
  ctx.app.put(`${ctx.currentPlaylistPrefix}/terminals/:terminalId/playlist`, ctx.playlistManager, async (req, res) => ctx.terminalAssignment(req, res, ctx.organizationId(req), req.params.terminalId));
  ctx.app.put(`${ctx.currentPlaylistPrefix}/terminals/:terminalId/location`, ctx.playlistManager, async (req, res) => ctx.saveTerminalLocation(req, res, ctx.organizationId(req), req.params.terminalId));
  ctx.app.put(`${ctx.currentPlaylistPrefix}/terminals/:terminalId/name`, ctx.playlistManager, async (req, res) => ctx.renameTerminal(req, res, ctx.organizationId(req), req.params.terminalId));

  ctx.app.get('/api/admin/playlists', ctx.requireRole('SUPER_ADMIN'), async (req, res) => { const target = ctx.clean(req.query.organizationId, 100); if (target && !(await ctx.organizationExists(target))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return ctx.ok(res, { playlists: await ctx.playlistRows(target || null) }); });
  ctx.app.post('/api/admin/playlists', ctx.requireRole('SUPER_ADMIN'), async (req, res) => { const target = ctx.clean(req.body.organizationId, 100); if (!(await ctx.organizationExists(target))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return ctx.createPlaylistForOrganization(req, res, target); });
  ctx.app.get('/api/admin/media/folders', ctx.requireRole('SUPER_ADMIN'), async (req, res) => { const target = ctx.clean(req.query.organizationId, 100); if (target && target !== 'all' && !(await ctx.organizationExists(target))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return ctx.ok(res, { folders: await ctx.mediaFolders(target && target !== 'all' ? target : null) }); });
  ctx.app.get('/api/admin/media', ctx.requireRole('SUPER_ADMIN'), async (req, res) => { const target = ctx.clean(req.query.organizationId, 100); const folderId = ctx.clean(req.query.folderId, 100) || null; if (target && target !== 'all' && !(await ctx.organizationExists(target))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); const assets = await ctx.mediaRows(target && target !== 'all' ? target : null, folderId, req.query.includeFolders === '1'); return ctx.ok(res, { assets: assets.map((asset) => ctx.mediaPublic(asset, `/api/organizations/${encodeURIComponent(asset.organization_id)}/media`)) }); });
  ctx.app.get('/api/organizations/:orgId/playlists', ctx.organizationPathMiddleware(), async (req, res) => ctx.ok(res, { playlists: await ctx.playlistRows(req.params.orgId) }));
  ctx.app.get('/api/organizations/:orgId/external-content', ctx.organizationPathMiddleware(), async (req, res) => {
    const sources = await ctx.all(ctx.db, 'SELECT s.id,s.organization_id,s.name,s.url,s.status,s.updated_at,f.name AS folder_name FROM external_content_sources s LEFT JOIN external_content_folders f ON f.id=s.folder_id WHERE s.organization_id=? ORDER BY COALESCE(f.name, \'\'),s.name COLLATE NOCASE', [req.params.orgId]);
    return ctx.ok(res, { sources });
  });
  ctx.app.get('/api/organizations/:orgId/playlist-groupings', ctx.organizationPathMiddleware(), async (req, res) => ctx.ok(res, { groupings: await ctx.playlistGroupingRows(req.params.orgId), available_resources: await ctx.listPlayableGroupingResources(req.params.orgId) }));
  ctx.app.post('/api/organizations/:orgId/playlist-groupings', ctx.organizationPathMiddleware(), async (req, res) => ctx.savePlaylistGrouping(req, res, req.params.orgId));
  ctx.app.patch('/api/organizations/:orgId/playlist-groupings/:groupingId', ctx.organizationPathMiddleware(), async (req, res) => ctx.savePlaylistGrouping(req, res, req.params.orgId, req.params.groupingId));
  ctx.app.post('/api/organizations/:orgId/playlist-groupings/:groupingId/duplicate', ctx.organizationPathMiddleware(), async (req, res) => ctx.duplicatePlaylistGrouping(req, res, req.params.orgId, req.params.groupingId));
  ctx.app.delete('/api/organizations/:orgId/playlist-groupings/:groupingId', ctx.organizationPathMiddleware(), async (req, res) => ctx.deletePlaylistGrouping(req, res, req.params.orgId, req.params.groupingId));
  ctx.app.post('/api/organizations/:orgId/playlists', ctx.organizationPathMiddleware(), async (req, res) => ctx.createPlaylistForOrganization(req, res, req.params.orgId));
  ctx.app.post('/api/organizations/:orgId/playlists/:playlistId/groupings', ctx.organizationPathMiddleware(), async (req, res) => ctx.attachPlaylistGrouping(req, res, req.params.orgId, req.params.playlistId));
  ctx.app.post('/api/organizations/:orgId/google-drive/public-sources/:sourceId/attach-to-playlist', ctx.organizationPathMiddleware(), async (req, res) => {
    const sourceId = ctx.clean(req.params.sourceId, 120), playlistId = ctx.clean(req.body.playlistId || req.body.playlist_id, 100), playbackMode = ctx.normalizeDrivePlaylistPlaybackMode(req.body.playbackMode || req.body.playback_mode);
    const requestedInsertAt = req.body.insertAt ?? req.body.insert_at;
    if (!playlistId) return ctx.fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
    try {
      const source = (await ctx.loadTecRedesDriveSources()).find((entry) => String(entry.id) === sourceId);
      if (!source) return ctx.fail(res, 404, 'GOOGLE_DRIVE_SOURCE_NOT_FOUND', 'Pasta pública não encontrada no servidor do Tec Redes.');
      const result = await ctx.attachTecRedesDriveSourceToPlaylist(req.params.orgId, source, playlistId, playbackMode, req.session.user.id, req.session.user.customerId, requestedInsertAt, req.body.zoneId || req.body.zone_id);
      return ctx.ok(res, { source: ctx.driveSourcePublic(source, `/api/organizations/${encodeURIComponent(req.params.orgId)}/google-drive/media`, { playlistAttached: true, playlistPlaybackMode: result.playbackMode }), playlistId, added: result.added, linked: result.linked, moved: result.moved, playbackMode: result.playbackMode });
    } catch (error) { return ctx.driveError(res, error, 'Não foi possível associar essa pasta à playlist.'); }
  });
  ctx.app.get('/api/organizations/:orgId/playlists/:playlistId', ctx.organizationPathMiddleware(), async (req, res) => { const playlist = await ctx.playlistDetail(req.params.orgId, req.params.playlistId); return playlist ? ctx.ok(res, { playlist }) : ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.'); });
  ctx.app.put('/api/organizations/:orgId/playlists/:playlistId', ctx.organizationPathMiddleware(), async (req, res) => ctx.updatePlaylistForOrganization(req, res, req.params.orgId, req.params.playlistId));
  ctx.app.delete('/api/organizations/:orgId/playlists/:playlistId/contents', ctx.organizationPathMiddleware(), async (req, res) => ctx.clearPlaylistContents(req, res, req.params.orgId, req.params.playlistId));
  ctx.app.patch('/api/organizations/:orgId/playlists/:playlistId/items/:itemId/schedule', ctx.organizationPathMiddleware(), async (req, res) => ctx.savePlaylistItemSchedule(req, res, req.params.orgId, req.params.playlistId, req.params.itemId));
  ctx.app.delete('/api/organizations/:orgId/playlists/:playlistId/items/:itemId/schedule', ctx.organizationPathMiddleware(), async (req, res) => ctx.savePlaylistItemSchedule(req, res, req.params.orgId, req.params.playlistId, req.params.itemId));
  ctx.app.patch('/api/organizations/:orgId/playlists/:playlistId/entries/:entryType/:entryId/schedule', ctx.organizationPathMiddleware(), async (req, res) => ctx.savePlaylistEntrySchedule(req, res, req.params.orgId, req.params.playlistId, req.params.entryType, req.params.entryId));
  ctx.app.delete('/api/organizations/:orgId/playlists/:playlistId/entries/:entryType/:entryId/schedule', ctx.organizationPathMiddleware(), async (req, res) => ctx.savePlaylistEntrySchedule(req, res, req.params.orgId, req.params.playlistId, req.params.entryType, req.params.entryId));
  ctx.app.post('/api/organizations/:orgId/playlists/:playlistId/duplicate', ctx.organizationPathMiddleware(), async (req, res) => ctx.duplicatePlaylistForOrganization(req, res, req.params.orgId, req.params.playlistId));
  ctx.app.delete('/api/organizations/:orgId/playlists/:playlistId', ctx.organizationPathMiddleware(), async (req, res) => ctx.deletePlaylistForOrganization(req, res, req.params.orgId, req.params.playlistId));
  ctx.app.get('/api/organizations/:orgId/media/folders', ctx.organizationPathMiddleware(), async (req, res) => ctx.ok(res, { folders: await ctx.mediaFolders(req.params.orgId) }));
  ctx.app.post('/api/organizations/:orgId/media/folders', ctx.organizationPathMiddleware(), async (req, res) => ctx.createMediaFolder(req, res, req.params.orgId));
  ctx.app.patch('/api/organizations/:orgId/media/folders/:folderId', ctx.organizationPathMiddleware(), async (req, res) => ctx.updateMediaFolder(req, res, req.params.orgId, req.params.folderId));
  ctx.app.delete('/api/organizations/:orgId/media/folders/:folderId', ctx.organizationPathMiddleware(), async (req, res) => ctx.deleteMediaFolder(req, res, req.params.orgId, req.params.folderId));
  ctx.app.get('/api/organizations/:orgId/media', ctx.organizationPathMiddleware(), async (req, res) => ctx.ok(res, { assets: (await ctx.mediaRows(req.params.orgId, ctx.clean(req.query.folderId, 100) || null, req.query.includeFolders === '1', req.query.mediaType)).map((asset) => ctx.mediaPublic(asset, `/api/organizations/${encodeURIComponent(req.params.orgId)}/media`)) }));
  ctx.app.patch('/api/organizations/:orgId/media/:assetId/schedule', ctx.organizationPathMiddleware(), async (req, res) => ctx.saveMediaAssetSchedule(req, res, req.params.orgId, req.params.assetId));
  ctx.app.delete('/api/organizations/:orgId/media/:assetId/schedule', ctx.organizationPathMiddleware(), async (req, res) => ctx.saveMediaAssetSchedule(req, res, req.params.orgId, req.params.assetId));
  ctx.app.post('/api/organizations/:orgId/media', ctx.organizationPathMiddleware(), (req, res, next) => ctx.mediaUpload.array('files', 30)(req, res, (error) => error ? ctx.failMediaUpload(res, error) : next()), ctx.mediaUploadCleanup, async (req, res) => ctx.saveMediaUploads(req, res, req.params.orgId, `/api/organizations/${encodeURIComponent(req.params.orgId)}/media`));
  ctx.app.delete('/api/organizations/:orgId/media/empty', ctx.organizationPathMiddleware(), async (req, res) => ctx.emptyMediaLibrary(req, res, req.params.orgId));
  ctx.app.patch('/api/organizations/:orgId/media/:assetId', ctx.organizationPathMiddleware(), async (req, res) => ctx.updateMediaAsset(req, res, req.params.orgId, req.params.assetId));
  ctx.app.post('/api/organizations/:orgId/media/:assetId/duplicate', ctx.organizationPathMiddleware(), async (req, res) => ctx.duplicateMediaAsset(req, res, req.params.orgId, req.params.assetId));
  ctx.app.put('/api/organizations/:orgId/media/:assetId/file', ctx.organizationPathMiddleware(), (req, res, next) => ctx.mediaUpload.single('file')(req, res, (error) => error ? ctx.failMediaUpload(res, error, true) : next()), ctx.mediaUploadCleanup, async (req, res) => ctx.replaceMediaAssetFile(req, res, req.params.orgId, req.params.assetId));
  ctx.app.patch('/api/organizations/:orgId/media/:assetId/folder', ctx.organizationPathMiddleware(), async (req, res) => ctx.moveMediaAsset(req, res, req.params.orgId, req.params.assetId));
  ctx.app.delete('/api/organizations/:orgId/media/:assetId', ctx.organizationPathMiddleware(), async (req, res) => ctx.deleteMediaAsset(req, res, req.params.orgId, req.params.assetId));
  ctx.app.post('/api/organizations/:orgId/media/:assetId/add-to-playlist', ctx.organizationPathMiddleware(), async (req, res) => ctx.addMediaAssetToPlaylist(req, res, req.params.orgId, req.params.assetId));
  ctx.app.get('/api/organizations/:orgId/media/:assetId/thumbnail', ctx.organizationPathMiddleware(), async (req, res) => ctx.sendMediaThumbnail(req, res, req.params.orgId, req.params.assetId));
  ctx.app.get('/api/organizations/:orgId/media/:assetId/file', ctx.organizationPathMiddleware(), async (req, res) => { const asset = await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [req.params.assetId, req.params.orgId]); if (!asset) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.'); if (ctx.isRemoteMediaAsset(asset)) return ctx.proxyTecRedesDriveMedia(req, res, asset.remote_public_token, asset.remote_file_id); const file = ctx.mediaStoragePath(asset.storage_key); if (!file || !ctx.fs.existsSync(file)) return ctx.fail(res, 404, 'MEDIA_NOT_FOUND', 'Mídia não encontrada.'); return res.type(ctx.mediaExtension(asset.mime_type) ? asset.mime_type : 'application/octet-stream').sendFile(ctx.path.basename(file), { root: ctx.path.dirname(file) }); });
  ctx.app.put('/api/organizations/:orgId/terminals/:terminalId/playlist', ctx.organizationPathMiddleware(), async (req, res) => ctx.terminalAssignment(req, res, req.params.orgId, req.params.terminalId));
  ctx.app.put('/api/organizations/:orgId/terminals/:terminalId/location', ctx.organizationPathMiddleware(), async (req, res) => ctx.saveTerminalLocation(req, res, req.params.orgId, req.params.terminalId));
  ctx.app.put('/api/organizations/:orgId/terminals/:terminalId/name', ctx.organizationPathMiddleware(), async (req, res) => ctx.renameTerminal(req, res, req.params.orgId, req.params.terminalId));

  const contentTemplates = require('../features/content-templates')(ctx);
  ctx.getTemplateCatalog = contentTemplates.getTemplateCatalog;
  ctx.createContentTemplate = contentTemplates.createContentTemplate;
  ctx.refreshDynamicContentTemplates = contentTemplates.refreshDynamicContentTemplates;
  const templateError = (res, error, fallback) => ctx.fail(res, error.statusCode || 500, error.code || 'CONTENT_TEMPLATE_ERROR', error.message || fallback);
  ctx.app.get('/api/admin/template-distribution', ctx.requireRole('SUPER_ADMIN'), async (_req,res) => ctx.ok(res,await contentTemplates.platformTemplateAdminData()));
  ctx.app.post('/api/admin/template-distribution/presets', ctx.requireRole('SUPER_ADMIN'), async (req,res) => {
    try { return await contentTemplates.savePlatformTemplate(req,res); }
    catch(error) { return templateError(res,error,'Não foi possível publicar o modelo.'); }
  });
  ctx.app.delete('/api/admin/template-distribution/presets/:id', ctx.requireRole('SUPER_ADMIN'), async (req,res) => {
    await ctx.run(ctx.db,'DELETE FROM platform_template_presets WHERE id=?',[req.params.id]); return ctx.ok(res,{deleted:true});
  });
  ctx.app.post('/api/admin/template-distribution/plans', ctx.requireRole('SUPER_ADMIN'), async (req,res) => {
    const name=ctx.clean(req.body?.name,80);
    if(!name) return ctx.fail(res,400,'PLAN_INVALID','Informe o nome do plano.');
    if(await ctx.get(ctx.db,'SELECT id FROM template_distribution_plans WHERE name=?',[name])) return ctx.fail(res,409,'PLAN_EXISTS','Plano já cadastrado.');
    const id=ctx.id(); await ctx.run(ctx.db,'INSERT INTO template_distribution_plans(id,name,created_at) VALUES(?,?,?)',[id,name,ctx.nowIso()]);
    return ctx.ok(res,{id,name});
  });
  ctx.app.put('/api/admin/template-distribution/organizations/:orgId', ctx.requireRole('SUPER_ADMIN'), async (req,res) => {
    const orgId=req.params.orgId, planId=ctx.clean(req.body?.planId,100);
    if(!(await ctx.organizationExists(orgId))) return ctx.fail(res,404,'ORGANIZATION_NOT_FOUND','Empresa não encontrada.');
    if(!planId) await ctx.run(ctx.db,'DELETE FROM template_plan_assignments WHERE organization_id=?',[orgId]);
    else {
      if(!(await ctx.get(ctx.db,'SELECT id FROM template_distribution_plans WHERE id=?',[planId]))) return ctx.fail(res,400,'PLAN_INVALID','Plano inválido.');
      await ctx.run(ctx.db,'INSERT INTO template_plan_assignments(organization_id,plan_id) VALUES(?,?) ON CONFLICT(organization_id) DO UPDATE SET plan_id=excluded.plan_id',[orgId,planId]);
    }
    return ctx.ok(res,{updated:true});
  });
  const registerTemplateRoutes = (prefix, viewerMw, managerMw, resolveOrgId, mediaPrefixFn) => {
    ctx.app.get(`${prefix}/content-templates/catalog`, viewerMw, async (_req, res) => ctx.ok(res, contentTemplates.getTemplateCatalog()));
    ctx.app.get(`${prefix}/content-templates`, viewerMw, async (req, res) => {
      try { const orgId = resolveOrgId(req); return ctx.ok(res, { templates: await contentTemplates.listContentTemplates(orgId, mediaPrefixFn(orgId)) }); }
      catch (error) { return templateError(res, error, 'Não foi possível listar templates.'); }
    });
    ctx.app.get(`${prefix}/content-templates/catalog/:templateKey/thumbnail`, viewerMw, async (req, res) => {
      try { return await contentTemplates.catalogTemplateThumbnail(req, res, resolveOrgId(req), req.params.templateKey); }
      catch (error) { return templateError(res, error, 'Não foi possível gerar a miniatura do modelo.'); }
    });
    ctx.app.post(`${prefix}/content-templates/preview`, managerMw, async (req, res) => {
      try { return await contentTemplates.previewContentTemplate(req, res, resolveOrgId(req)); }
      catch (error) { return templateError(res, error, 'Não foi possível gerar a prévia do template.'); }
    });
    ctx.app.post(`${prefix}/content-templates`, managerMw, async (req, res) => {
      try { const orgId = resolveOrgId(req); return await contentTemplates.createContentTemplate(req, res, orgId, mediaPrefixFn(orgId)); }
      catch (error) { return templateError(res, error, 'Não foi possível criar o template.'); }
    });
    ctx.app.put(`${prefix}/content-templates/:templateId`, managerMw, async (req, res) => {
      try { const orgId = resolveOrgId(req); return await contentTemplates.updateContentTemplate(req, res, orgId, req.params.templateId, mediaPrefixFn(orgId), false); }
      catch (error) { return templateError(res, error, 'Não foi possível atualizar o template.'); }
    });
    ctx.app.post(`${prefix}/content-templates/:templateId/refresh`, managerMw, async (req, res) => {
      try { const orgId = resolveOrgId(req); return await contentTemplates.updateContentTemplate(req, res, orgId, req.params.templateId, mediaPrefixFn(orgId), true); }
      catch (error) { return templateError(res, error, 'Não foi possível atualizar os dados do template.'); }
    });
    ctx.app.post(`${prefix}/content-templates/:templateId/duplicate`, managerMw, async (req, res) => {
      try { const orgId = resolveOrgId(req); return await contentTemplates.duplicateContentTemplate(req, res, orgId, req.params.templateId, mediaPrefixFn(orgId)); }
      catch (error) { return templateError(res, error, 'Não foi possível duplicar o template.'); }
    });
    ctx.app.delete(`${prefix}/content-templates/:templateId`, managerMw, async (req, res) => {
      try { return await contentTemplates.deleteContentTemplate(req, res, resolveOrgId(req), req.params.templateId); }
      catch (error) { return templateError(res, error, 'Não foi possível excluir o template.'); }
    });
    ctx.app.get(`${prefix}/content-templates/presets`, viewerMw, async (req, res) => {
      try { return ctx.ok(res, { presets: await contentTemplates.listTemplatePresets(resolveOrgId(req)) }); }
      catch (error) { return templateError(res, error, 'Não foi possível listar modelos da empresa.'); }
    });
    ctx.app.post(`${prefix}/content-templates/presets`, managerMw, async (req, res) => {
      try { return await contentTemplates.saveTemplatePreset(req, res, resolveOrgId(req)); }
      catch (error) { return templateError(res, error, 'Não foi possível salvar modelo da empresa.'); }
    });
    ctx.app.delete(`${prefix}/content-templates/presets/:presetId`, managerMw, async (req, res) => {
      try { return await contentTemplates.deleteTemplatePreset(req, res, resolveOrgId(req), req.params.presetId); }
      catch (error) { return templateError(res, error, 'Não foi possível excluir modelo da empresa.'); }
    });
  };
  registerTemplateRoutes(ctx.currentPlaylistPrefix, ctx.playlistViewer, ctx.playlistManager, (req) => ctx.organizationId(req), () => `${ctx.currentPlaylistPrefix}/media`);
  registerTemplateRoutes('/api/organizations/:orgId', ctx.organizationPathMiddleware(), ctx.organizationPathMiddleware(), (req) => req.params.orgId, (orgId) => `/api/organizations/${encodeURIComponent(orgId)}/media`);

  const opsProd = require('../features/operacao-produtividade')(ctx);
  ctx.app.put(`${ctx.currentPlaylistPrefix}/playlists/:playlistId/schedule-all`, ctx.playlistManager, async (req, res) => opsProd.savePlaylistBatchSchedule(req, res, ctx.organizationId(req), req.params.playlistId));
  ctx.app.delete(`${ctx.currentPlaylistPrefix}/playlists/:playlistId/schedule-all`, ctx.playlistManager, async (req, res) => opsProd.savePlaylistBatchSchedule(req, res, ctx.organizationId(req), req.params.playlistId));
  ctx.app.put('/api/organizations/:orgId/playlists/:playlistId/schedule-all', ctx.organizationPathMiddleware(), async (req, res) => opsProd.savePlaylistBatchSchedule(req, res, req.params.orgId, req.params.playlistId));
  ctx.app.delete('/api/organizations/:orgId/playlists/:playlistId/schedule-all', ctx.organizationPathMiddleware(), async (req, res) => opsProd.savePlaylistBatchSchedule(req, res, req.params.orgId, req.params.playlistId));
  ctx.app.get(`${ctx.currentPlaylistPrefix}/fleet/summary`, ctx.playlistViewer, async (req, res) => ctx.ok(res, await opsProd.fleetOperationsSummary(ctx.organizationId(req))));
  ctx.app.get('/api/admin/fleet/summary', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const target = ctx.clean(req.query.organizationId, 100) || null;
    if (target && !(await ctx.organizationExists(target))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    return ctx.ok(res, await opsProd.fleetOperationsSummary(target));
  });
  ctx.app.get(`${ctx.currentPlaylistPrefix}/onboarding/status`, ctx.playlistViewer, async (req, res) => {
    const target = req.session.user?.role === 'SUPER_ADMIN'
      ? (ctx.clean(req.query.organizationId, 100) || ctx.organizationId(req))
      : ctx.organizationId(req);
    if (!target) return ctx.ok(res, { steps: [], completed: 0, total: 0, completion_pct: 0 });
    return ctx.ok(res, await opsProd.companyOnboardingReadiness(target));
  });
  ctx.app.get(`${ctx.currentPlaylistPrefix}/programming/calendar`, ctx.playlistViewer, async (req, res) => {
    const target = req.session.user?.role === 'SUPER_ADMIN'
      ? (ctx.clean(req.query.organizationId, 100) || ctx.organizationId(req))
      : ctx.organizationId(req);
    if (!target) return ctx.ok(res, { screens: [], conflicts: [], campaigns: [], playlists: [], summary: {} });
    return ctx.ok(res, await opsProd.centralProgrammingCalendar(target, req.query));
  });
  ctx.app.post(`${ctx.currentPlaylistPrefix}/fleet/bulk-assign-playlist`, ctx.playlistManager, async (req, res) => {
    const target = req.session.user?.role === 'SUPER_ADMIN'
      ? (ctx.clean(req.query.organizationId || req.body?.organizationId, 100) || ctx.organizationId(req))
      : ctx.organizationId(req);
    if (!target) return ctx.fail(res, 400, 'ORGANIZATION_REQUIRED', 'Selecione uma empresa.');
    return opsProd.bulkAssignPlaylistToTerminals(req, res, target);
  });
};

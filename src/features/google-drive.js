// Pastas públicas do Google Drive (Tec Redes).
// Funções que antes ficavam dentro de createApp. ctx dá acesso às demais variáveis e funções de createApp.
module.exports = function create(ctx) {
  function driveFileMediaType(file) {
    return ctx.mediaTypeForMime(String(file?.mimeType || file?.mime_type || '').toLowerCase());
  }

  function driveFileVersion(file) {
    return file?.modifiedTime || file?.modified_time || file?.md5Checksum || file?.md5_checksum || file?.size || file?.size_bytes || '';
  }

  function driveFilePublic(source, file, prefix = '/api/org/google-drive/media') {
    const mimeType = String(file?.mimeType || file?.mime_type || '').toLowerCase();
    const mediaType = driveFileMediaType(file);
    if (!source?.id || !file?.fileId || !mediaType || !['image/png', 'image/jpeg', 'image/webp', 'video/mp4'].includes(mimeType)) return null;
    const fileBaseUrl = `${prefix}/${encodeURIComponent(source.id)}/${encodeURIComponent(file.fileId)}`;
    const version = driveFileVersion(file);
    const versionQuery = version ? `?v=${encodeURIComponent(String(version))}` : '';
    const fileUrl = `${fileBaseUrl}${versionQuery}`;
    const addedAt = file.createdTime || file.created_time || null;
    const verifiedAt = file.syncedAt || file.synced_at || source?.lastSyncAt || source?.last_sync_at || null;
    return {
      id: String(file.fileId),
      source_id: String(source.id),
      original_filename: ctx.clean(file.name || file.fileId, 240),
      media_type: mediaType,
      mime_type: mimeType,
      size_bytes: Number.isFinite(Number(file.size)) ? Number(file.size) : 0,
      width: Number.isFinite(Number(file.width)) ? Number(file.width) : null,
      height: Number.isFinite(Number(file.height)) ? Number(file.height) : null,
      duration: Number.isFinite(Number(file.duration)) ? Number(file.duration) : null,
      created_at: addedAt,
      added_at: addedAt,
      updated_at: file.modifiedTime || file.modified_time || file.syncedAt || null,
      verified_at: verifiedAt,
      url: fileUrl,
      thumbnail_url: mediaType === 'IMAGE' ? `${fileBaseUrl}/thumbnail?width=320${version ? `&v=${encodeURIComponent(String(version))}` : ''}` : null
    };
  }

  function driveSourcePublic(source, prefix = '/api/org/google-drive/media', options = {}) {
    const folderId = ctx.clean(source.folderId || source.folder_id, 240);
    const folderUrl = ctx.clean(source.folderUrl || source.folder_url, 600)
      || (folderId ? `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}` : null);
    return {
      id: String(source.id),
      name: ctx.clean(source.name || 'Pasta pública', 140),
      access_mode: source.accessMode || 'public',
      folder_url: folderUrl,
      public_url: source.publicToken ? ctx.tecredes.publicFeedUrl(source.publicToken) : null,
      file_count: Number(source.fileCount || source.files?.length || 0),
      order_mode: source.orderMode === 'random' ? 'random' : 'sequential',
      status: ctx.clean(source.status || 'idle', 40),
      snapshot_at: source.snapshotAt || null,
      last_sync_at: source.lastSyncAt || null,
      last_sync_error: ctx.clean(source.lastSyncError || '', 300) || null,
      last_sync_stats: source.lastSyncStats || null,
      playlist_attached: Boolean(options.playlistAttached),
      playlist_playback_mode: options.playlistPlaybackMode ? ctx.normalizeDrivePlaylistPlaybackMode(options.playlistPlaybackMode) : null,
      files: (source.files || []).map((file) => driveFilePublic(source, file, prefix)).filter(Boolean)
    };
  }

  async function drivePlaylistModes(orgId, playlistId) {
    if (!playlistId) return new Map();
    const playlist = await ctx.get(ctx.db, 'SELECT id FROM playlists WHERE id=? AND organization_id=? AND status=\'ACTIVE\'', [playlistId, orgId]);
    if (!playlist) return new Map();
    const rows = await ctx.all(ctx.db, 'SELECT source_id,playback_mode FROM playlist_google_drive_sources WHERE playlist_id=? AND organization_id=?', [playlistId, orgId]);
    return new Map(rows.map((row) => [String(row.source_id), ctx.normalizeDrivePlaylistPlaybackMode(row.playback_mode)]));
  }

  async function loadTecRedesDriveSources() {
    const data = await ctx.tecredes.listPublicSources();
    return Array.isArray(data.sources) ? data.sources : [];
  }

  async function findTecRedesDriveFile(sourceId, fileId) {
    const sources = await loadTecRedesDriveSources();
    const source = sources.find((entry) => String(entry.id) === String(sourceId));
    const file = source?.files?.find((entry) => String(entry.fileId) === String(fileId));
    if (!source || !file) throw Object.assign(new Error('Arquivo do Google Drive não encontrado no servidor do Tec Redes.'), { statusCode: 404, code: 'GOOGLE_DRIVE_FILE_NOT_FOUND' });
    const publicFile = driveFilePublic(source, file);
    if (!publicFile) throw Object.assign(new Error('O arquivo do Google Drive não é um formato compatível.'), { statusCode: 400, code: 'GOOGLE_DRIVE_FILE_UNSUPPORTED' });
    return { source, file, publicFile };
  }

  async function importTecRedesDriveFile(orgId, source, file, actorUserId = null, customerId = null) {
    const publicFile = driveFilePublic(source, file);
    if (!publicFile) throw Object.assign(new Error('O arquivo do Google Drive não é um formato compatível.'), { statusCode: 400, code: 'GOOGLE_DRIVE_FILE_UNSUPPORTED' });
    const remoteSourceId = String(source.id), remoteFileId = String(file.fileId);
    const digest = ctx.crypto.createHash('sha256').update(`${remoteSourceId}:${remoteFileId}:${publicFile.updated_at || ''}:${publicFile.size_bytes}`).digest('hex');
    const current = await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE organization_id=? AND source_type=? AND remote_source_id=? AND remote_file_id=?', [orgId, 'GOOGLE_DRIVE', remoteSourceId, remoteFileId]);
    const stamp = ctx.nowIso();
    if (current) {
      await ctx.run(ctx.db, `UPDATE media_assets SET original_filename=?,mime_type=?,size_bytes=?,sha256=?,width=?,height=?,duration=?,remote_public_token=?,updated_at=? WHERE id=? AND organization_id=?`, [publicFile.original_filename, publicFile.mime_type, publicFile.size_bytes, digest, publicFile.width, publicFile.height, publicFile.duration, source.publicToken, stamp, current.id, orgId]);
      return ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=?', [current.id]);
    }
    const assetId = ctx.id();
    const storageKey = `remote/${orgId}/${digest}`;
    await ctx.run(ctx.db, `INSERT INTO media_assets(id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,remote_source_id,remote_file_id,remote_public_token,created_at,updated_at) VALUES(?,?,NULL,'GOOGLE_DRIVE',?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [assetId, orgId, publicFile.media_type, publicFile.original_filename, storageKey, publicFile.mime_type, publicFile.size_bytes, digest, publicFile.width, publicFile.height, publicFile.duration, remoteSourceId, remoteFileId, source.publicToken, stamp, stamp]);
    if (actorUserId) await ctx.audit(ctx.db, actorUserId, customerId, 'MEDIA_ASSET', assetId, 'MEDIA_ASSET_IMPORTED', null, { organizationId: orgId, sourceType: 'GOOGLE_DRIVE', sourceId: remoteSourceId, fileId: remoteFileId });
    return ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=?', [assetId]);
  }

  async function attachTecRedesDriveSourceToPlaylist(orgId, source, playlistId, playbackMode = 'ALL', actorUserId = null, customerId = null, requestedInsertAt = null, requestedZoneId = '') {
    const playlist = await ctx.get(ctx.db, 'SELECT id,name FROM playlists WHERE id=? AND organization_id=? AND status=\'ACTIVE\'', [playlistId, orgId]);
    if (!playlist) throw Object.assign(new Error('Playlist não encontrada.'), { statusCode: 404, code: 'PLAYLIST_NOT_FOUND' });
    const sourceId = String(source.id);
    const zoneId = await ctx.playlistTargetZoneId(orgId, playlistId, requestedZoneId);
    playbackMode = ctx.normalizeDrivePlaylistPlaybackMode(playbackMode);
    const hasRequestedInsertAt = requestedInsertAt !== null && requestedInsertAt !== undefined && requestedInsertAt !== '' && Number.isFinite(Number(requestedInsertAt));
    const supportedFiles = (source.files || []).map((file) => ({ file, publicFile: driveFilePublic(source, file) })).filter((entry) => entry.publicFile);
    const stamp = ctx.nowIso();
    let added = 0;
    let linked = false;
    let moved = false;
    let itemsPerTurn = 0;
    let instanceId = ctx.id();
    await ctx.withTransaction(ctx.db, async () => {
      const existingLink = await ctx.get(ctx.db, 'SELECT id,items_per_turn,muted FROM playlist_google_drive_sources WHERE playlist_id=? AND organization_id=? AND source_id=?', [playlistId, orgId, sourceId]);
      itemsPerTurn = ctx.normalizeDriveItemsPerTurn(existingLink?.items_per_turn, playbackMode === 'ONE_PER_TURN' ? 1 : 0);
      const muted = existingLink ? Number(existingLink.muted) === 1 : false;
      if (!existingLink) {
        await ctx.run(ctx.db, 'INSERT INTO playlist_google_drive_sources(id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', [ctx.id(), playlistId, orgId, sourceId, ctx.clean(source.name || 'Pasta do Google Drive', 140), playbackMode, itemsPerTurn, muted ? 1 : 0, stamp, stamp]);
        linked = true;
      }
      await ctx.run(ctx.db, 'INSERT INTO playlist_google_drive_instances(id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,sort_order,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', [instanceId, playlistId, orgId, sourceId, ctx.clean(source.name || 'Pasta do Google Drive', 140), playbackMode, itemsPerTurn, muted ? 1 : 0, Number.MAX_SAFE_INTEGER, stamp, stamp]);
      let nextOrder = Number((await ctx.get(ctx.db, 'SELECT COALESCE(MAX(sort_order),-1) AS value FROM playlist_items WHERE playlist_id=?', [playlistId]))?.value ?? -1) + 1;
      for (const entry of supportedFiles) {
        const asset = await importTecRedesDriveFile(orgId, source, entry.file, actorUserId, customerId);
        const duration = asset.media_type === 'IMAGE' ? 10 : -1;
        await ctx.run(ctx.db, 'INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', [ctx.id(), playlistId, asset.id, instanceId, nextOrder, duration, muted ? 1 : 0, zoneId, stamp, stamp]);
        nextOrder += 1;
        added += 1;
      }
      const currentItems = await ctx.all(ctx.db, `SELECT pi.id,pi.media_asset_id,pi.drive_folder_instance_id,pi.sort_order,pi.created_at,ma.source_type,ma.remote_source_id
        FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id
        WHERE pi.playlist_id=? ORDER BY pi.sort_order,pi.created_at`, [playlistId]);
      const blocks = [];
      const blockByKey = new Map();
      currentItems.forEach((item) => {
        const key = item.drive_folder_instance_id ? `folder:${item.drive_folder_instance_id}` : `item:${item.id}`;
        let block = blockByKey.get(key);
        if (!block) { block = { key, instanceId: item.drive_folder_instance_id || null, items: [] }; blockByKey.set(key, block); blocks.push(block); }
        block.items.push(item);
      });
      const instanceBlock = blockByKey.get(`folder:${instanceId}`);
      const existingBlockIndex = instanceBlock ? blocks.indexOf(instanceBlock) : -1;
      if (instanceBlock && hasRequestedInsertAt) {
        const otherBlocks = blocks.filter((block) => block !== instanceBlock);
        const insertAt = Math.max(0, Math.min(Math.trunc(Number(requestedInsertAt)), otherBlocks.length));
        otherBlocks.splice(insertAt, 0, instanceBlock);
        blocks.splice(0, blocks.length, ...otherBlocks);
        moved = existingBlockIndex !== insertAt;
      }
      let order = 0;
      for (const block of blocks) {
        const blockStart = order;
        for (const item of block.items) {
          if (Number(item.sort_order) !== order) await ctx.run(ctx.db, 'UPDATE playlist_items SET sort_order=?,updated_at=? WHERE id=? AND playlist_id=?', [order, stamp, item.id, playlistId]);
          order += 1;
        }
        if (block.instanceId) await ctx.run(ctx.db, 'UPDATE playlist_google_drive_instances SET sort_order=?,updated_at=? WHERE id=? AND playlist_id=?', [blockStart, stamp, block.instanceId, playlistId]);
      }
      if (!hasRequestedInsertAt) await ctx.run(ctx.db, 'UPDATE playlist_google_drive_instances SET sort_order=? WHERE id=? AND playlist_id=?', [nextOrder, instanceId, playlistId]);
      if (linked || added || moved) await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      if (linked || added) await ctx.audit(ctx.db, actorUserId, customerId, 'PLAYLIST', playlistId, 'GOOGLE_DRIVE_SOURCE_ATTACHED', null, { organizationId: orgId, sourceId, itemCount: added });
      if (moved) await ctx.audit(ctx.db, actorUserId, customerId, 'PLAYLIST', playlistId, 'GOOGLE_DRIVE_SOURCE_REORDERED', null, { organizationId: orgId, sourceId, instanceId, insertAt: Number(requestedInsertAt) });
    });
    return { playlist, added, linked, moved, sourceId, instanceId, playbackMode, itemsPerTurn };
  }

  async function reconcileTecRedesDriveSourcePlaylists(orgId, source, actorUserId = null, customerId = null) {
    const sourceId = String(source.id);
    const links = await ctx.all(ctx.db, `SELECT pgi.id AS instance_id,pgi.playlist_id,pgi.muted,pgi.items_per_turn
      FROM playlist_google_drive_instances pgi JOIN playlists p ON p.id=pgi.playlist_id
      WHERE pgi.organization_id=? AND pgi.source_id=? AND p.status='ACTIVE'`, [orgId, sourceId]);
    if (!links.length) return { playlists: 0, added: 0, removed: 0 };
    const supportedFiles = (source.files || []).map((file) => ({ file, publicFile: driveFilePublic(source, file) })).filter((entry) => entry.publicFile);
    const remoteFileIds = new Set(supportedFiles.map((entry) => String(entry.file.fileId)));
    const assetsByRemoteFile = new Map();
    let totalAdded = 0;
    let totalRemoved = 0;
    await ctx.withTransaction(ctx.db, async () => {
      for (const entry of supportedFiles) {
        const asset = await importTecRedesDriveFile(orgId, source, entry.file, actorUserId, customerId);
        assetsByRemoteFile.set(String(entry.file.fileId), asset);
      }
      for (const link of links) {
        const currentItems = await ctx.all(ctx.db, `SELECT pi.id,pi.media_asset_id,pi.sort_order,ma.remote_file_id
          FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id
          WHERE pi.playlist_id=? AND pi.drive_folder_instance_id=? AND ma.organization_id=? AND ma.source_type='GOOGLE_DRIVE' AND ma.remote_source_id=?`, [link.playlist_id, link.instance_id, orgId, sourceId]);
        const currentByRemoteFile = new Map(currentItems.map((item) => [String(item.remote_file_id), item]));
        let added = 0;
        let removed = 0;
        let nextOrder = Number((await ctx.get(ctx.db, 'SELECT COALESCE(MAX(sort_order),-1) AS value FROM playlist_items WHERE playlist_id=?', [link.playlist_id]))?.value ?? -1) + 1;
        for (const entry of supportedFiles) {
          const remoteFileId = String(entry.file.fileId);
          if (currentByRemoteFile.has(remoteFileId)) continue;
          const asset = assetsByRemoteFile.get(remoteFileId);
          if (!asset) continue;
          await ctx.run(ctx.db, 'INSERT INTO playlist_items(id,playlist_id,media_asset_id,drive_folder_instance_id,sort_order,duration_seconds,muted,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', [ctx.id(), link.playlist_id, asset.id, link.instance_id, nextOrder, asset.media_type === 'IMAGE' ? 10 : -1, Number(link.muted) === 1 ? 1 : 0, ctx.nowIso(), ctx.nowIso()]);
          nextOrder += 1;
          added += 1;
        }
        for (const item of currentItems) {
          if (remoteFileIds.has(String(item.remote_file_id))) continue;
          await ctx.run(ctx.db, 'DELETE FROM playlist_items WHERE id=? AND playlist_id=?', [item.id, link.playlist_id]);
          removed += 1;
        }
        if (added || removed) {
          totalAdded += added;
          totalRemoved += removed;
          const stamp = ctx.nowIso();
          await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, link.playlist_id, orgId]);
          await ctx.audit(ctx.db, actorUserId, customerId, 'PLAYLIST', link.playlist_id, 'GOOGLE_DRIVE_SOURCE_SYNCED', null, { organizationId: orgId, sourceId, added, removed });
        }
      }
      for (const playlistId of new Set(links.map((link) => link.playlist_id))) {
        const currentItems = await ctx.all(ctx.db, 'SELECT id,drive_folder_instance_id,sort_order,created_at FROM playlist_items WHERE playlist_id=? ORDER BY sort_order,created_at', [playlistId]);
        const blocks = [];
        const blockByKey = new Map();
        for (const item of currentItems) {
          const key = item.drive_folder_instance_id ? `folder:${item.drive_folder_instance_id}` : `item:${item.id}`;
          let block = blockByKey.get(key);
          if (!block) { block = { instanceId: item.drive_folder_instance_id || null, firstOrder: Number(item.sort_order), items: [] }; blockByKey.set(key, block); blocks.push(block); }
          block.items.push(item);
          block.firstOrder = Math.min(block.firstOrder, Number(item.sort_order));
        }
        blocks.sort((a, b) => a.firstOrder - b.firstOrder);
        let order = 0;
        for (const block of blocks) {
          const blockStart = order;
          for (const item of block.items) await ctx.run(ctx.db, 'UPDATE playlist_items SET sort_order=?,updated_at=? WHERE id=? AND playlist_id=?', [order++, ctx.nowIso(), item.id, playlistId]);
          if (block.instanceId) await ctx.run(ctx.db, 'UPDATE playlist_google_drive_instances SET sort_order=?,updated_at=? WHERE id=? AND playlist_id=?', [blockStart, ctx.nowIso(), block.instanceId, playlistId]);
        }
      }
    });
    return { playlists: new Set(links.map((link) => link.playlist_id)).size, added: totalAdded, removed: totalRemoved };
  }

  async function proxyTecRedesDriveThumbnail(req, res, publicToken, fileId) {
    const requestedWidth = Number.parseInt(req.query.width, 10);
    const width = Number.isFinite(requestedWidth) ? Math.max(96, Math.min(640, requestedWidth)) : 320;
    const version = String(req.query.v || '').slice(0, 240);
    const cacheKey = `${publicToken}:${fileId}:${width}:${version}`;
    const cached = ctx.driveThumbnailCache.get(cacheKey);
    if (cached) {
      res.status(200).set({ 'Content-Type': 'image/webp', 'Content-Length': String(cached.length), 'Cache-Control': 'private, max-age=900' });
      return res.send(cached);
    }
    let thumbnailPromise = ctx.driveThumbnailPending.get(cacheKey);
    if (!thumbnailPromise) {
      thumbnailPromise = (async () => {
        let remote;
        try {
          remote = await ctx.tecredes.fetchPublicMedia(publicToken, fileId);
        } catch (fetchErr) {
          const error = new Error('Servidor do Google Drive indisponível no momento.');
          error.statusCode = 502;
          error.code = 'GOOGLE_DRIVE_MEDIA_UNAVAILABLE';
          throw error;
        }
        if (!remote.ok) {
          const error = new Error(remote.status === 404 ? 'Mídia não encontrada no Google Drive.' : 'Não foi possível carregar a miniatura do Google Drive.');
          error.statusCode = remote.status === 404 ? 404 : 502;
          error.code = remote.status === 404 ? 'MEDIA_NOT_FOUND' : 'GOOGLE_DRIVE_MEDIA_UNAVAILABLE';
          throw error;
        }
        const input = Buffer.from(await remote.arrayBuffer());
        return ctx.sharp(input).rotate().resize({ width, height: Math.round(width * 0.75), fit: 'cover', withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
      })().finally(() => ctx.driveThumbnailPending.delete(cacheKey));
      ctx.driveThumbnailPending.set(cacheKey, thumbnailPromise);
    }
    const thumbnail = await thumbnailPromise;
    ctx.driveThumbnailCache.set(cacheKey, thumbnail);
    if (ctx.driveThumbnailCache.size > 128) ctx.driveThumbnailCache.delete(ctx.driveThumbnailCache.keys().next().value);
    res.status(200).set({ 'Content-Type': 'image/webp', 'Content-Length': String(thumbnail.length), 'Cache-Control': 'private, max-age=900, stale-while-revalidate=3600' });
    return res.send(thumbnail);
  }

  async function proxyTecRedesDriveMedia(req, res, publicToken, fileId) {
    const headers = {};
    if (req.headers.range) headers.Range = req.headers.range;
    let remote;
    try {
      remote = await ctx.tecredes.fetchPublicMedia(publicToken, fileId, headers);
    } catch (error) {
      console.warn('[TechPlay][Drive media unavailable]', error?.code || error?.cause?.code || error?.message || error);
      return ctx.fail(res, 502, 'GOOGLE_DRIVE_MEDIA_UNAVAILABLE', 'Não foi possível carregar a mídia do Google Drive.');
    }
    if (!remote.ok) return ctx.fail(res, remote.status === 404 ? 404 : 502, remote.status === 404 ? 'MEDIA_NOT_FOUND' : 'GOOGLE_DRIVE_MEDIA_UNAVAILABLE', remote.status === 404 ? 'Mídia não encontrada no Google Drive.' : 'Não foi possível carregar a mídia do Google Drive.');
    res.status(remote.status).set('Cache-Control', 'private, max-age=600, stale-while-revalidate=3600');
    for (const header of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) {
      const value = remote.headers.get(header);
      if (value) res.set(header, value);
    }
    if (req.method === 'HEAD' || !remote.body) return res.end();
    const reader = remote.body.getReader();
    let responseClosed = false;
    const onResponseClose = () => {
      responseClosed = true;
      void reader.cancel().catch(() => {});
    };
    res.once('close', onResponseClose);
    try {
      while (!responseClosed && !res.destroyed) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value?.byteLength || responseClosed || res.destroyed) continue;
        if (!res.write(Buffer.from(value))) {
          await new Promise((resolve) => {
            const resume = () => {
              res.off('drain', resume);
              res.off('close', resume);
              resolve();
            };
            res.once('drain', resume);
            res.once('close', resume);
          });
        }
      }
      if (!responseClosed && !res.destroyed && !res.writableEnded) res.end();
    } catch (error) {
      // Uma aba pode cancelar uma prévia ou o Tec Redes pode atingir o timeout.
      // O erro deve encerrar somente esta resposta, nunca derrubar o servidor.
      if (!responseClosed && !res.destroyed && !['AbortError', 'TimeoutError'].includes(error?.name)) {
        console.warn('[TechPlay][Drive media]', error?.message || error);
      }
      if (!res.destroyed) res.destroy();
    } finally {
      res.off('close', onResponseClose);
      try { await reader.cancel(); } catch (_) { /* o remoto já pode ter encerrado o stream */ }
    }
    return undefined;
  }

  async function detachTecRedesDriveSourceFromPlaylist(req, res, orgId, sourceId, playlistId) {
    const playlist = await ctx.get(ctx.db, 'SELECT id FROM playlists WHERE id=? AND organization_id=? AND status=\'ACTIVE\'', [playlistId, orgId]);
    if (!playlist) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    const link = await ctx.get(ctx.db, 'SELECT id FROM playlist_google_drive_sources WHERE playlist_id=? AND organization_id=? AND source_id=?', [playlistId, orgId, sourceId]);
    if (!link) return ctx.fail(res, 404, 'GOOGLE_DRIVE_SOURCE_NOT_ATTACHED', 'Esta pasta não está associada à playlist.');
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, `DELETE FROM playlist_items WHERE playlist_id=? AND media_asset_id IN (
        SELECT id FROM media_assets WHERE organization_id=? AND source_type='GOOGLE_DRIVE' AND remote_source_id=?
      )`, [playlistId, orgId, sourceId]);
      await ctx.run(ctx.db, 'DELETE FROM playlist_google_drive_instances WHERE playlist_id=? AND organization_id=? AND source_id=?', [playlistId, orgId, sourceId]);
      await ctx.run(ctx.db, 'DELETE FROM playlist_google_drive_sources WHERE id=?', [link.id]);
      await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLAYLIST', playlistId, 'GOOGLE_DRIVE_SOURCE_DETACHED', null, { organizationId: orgId, sourceId });
    });
    return ctx.ok(res, { detached: true, playlistId, sourceId });
  }

  function driveError(res, error, fallback = 'Não foi possível concluir a operação no Google Drive.') {
    const status = Number(error?.statusCode) >= 400 && Number(error?.statusCode) < 500 ? Number(error.statusCode) : 502;
    const code = String(error?.code || '').startsWith('GOOGLE_DRIVE_') ? error.code : 'GOOGLE_DRIVE_INTEGRATION_FAILED';
    return ctx.fail(res, status, code, fallback);
  }

  return { driveFileMediaType, driveFileVersion, driveFilePublic, driveSourcePublic, drivePlaylistModes, loadTecRedesDriveSources, findTecRedesDriveFile, importTecRedesDriveFile, attachTecRedesDriveSourceToPlaylist, reconcileTecRedesDriveSourcePlaylists, proxyTecRedesDriveThumbnail, proxyTecRedesDriveMedia, detachTecRedesDriveSourceFromPlaylist, driveError };
};

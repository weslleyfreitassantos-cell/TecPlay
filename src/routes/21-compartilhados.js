'use strict';
// Compartilhamento de conteúdos pelo Super Admin (Playlists, Mídias, Templates, Módulos e Campanhas)
// para todas as empresas ou para uma empresa específica, em modo SOMENTE LEITURA (sem editar, copiar ou modificar),
// podendo ser colocado na playlist imediatamente ou mediante validação/aprovação do Super Admin.

module.exports = function registerPlatformSharedContentRoutes(ctx) {
  const ALLOWED_KINDS = new Set(['PLAYLIST', 'MEDIA', 'TEMPLATE', 'MODULE', 'CAMPAIGN']);

  function isSuperAdmin(req) {
    return req.session?.user?.role === 'SUPER_ADMIN';
  }

  function requireSuperAdmin(req, res, next) {
    if (!isSuperAdmin(req)) {
      return ctx.fail(res, 403, 'SUPER_ADMIN_REQUIRED', 'Apenas o Super Administrador pode gerenciar compartilhamentos da plataforma.');
    }
    return next();
  }

  async function resolveSourceMetadata(sourceOrgId, contentKind, sourceId, moduleKeyInput = '') {
    if (contentKind === 'PLAYLIST') {
      const row = await ctx.get(ctx.db, 'SELECT id, name, description FROM playlists WHERE id=? AND organization_id=?', [sourceId, sourceOrgId]);
      if (!row) return null;
      return { title: row.name, description: row.description || 'Playlist completa compartilhada', module_key: null };
    }
    if (contentKind === 'MEDIA') {
      const row = await ctx.get(ctx.db, 'SELECT id, original_filename, media_type FROM media_assets WHERE id=? AND organization_id=?', [sourceId, sourceOrgId]);
      if (!row) return null;
      return { title: row.original_filename || 'Mídia', description: `Mídia (${row.media_type})`, module_key: null };
    }
    if (contentKind === 'TEMPLATE') {
      const row = await ctx.get(ctx.db, "SELECT id, name, config_json FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key='template' AND status='ACTIVE'", [sourceId, sourceOrgId]);
      if (!row) return null;
      return { title: row.name, description: 'Template de conteúdo compartilhado', module_key: 'template' };
    }
    if (contentKind === 'MODULE') {
      const row = await ctx.get(ctx.db, "SELECT id, name, module_key, resource_type FROM techplay_module_resources WHERE id=? AND organization_id=? AND status='ACTIVE'", [sourceId, sourceOrgId]);
      if (!row) return null;
      return { title: row.name, description: `Conteúdo (${row.module_key})`, module_key: row.module_key || moduleKeyInput || null };
    }
    if (contentKind === 'CAMPAIGN') {
      // Campanhas podem ser do ecossistema comercial (ad_campaigns) ou playlists de campanha
      const row = await ctx.get(ctx.db, 'SELECT id, name, notes FROM ad_campaigns WHERE id=? AND organization_id=?', [sourceId, sourceOrgId]).catch(() => null);
      if (row) return { title: row.name, description: row.notes || 'Campanha comercial compartilhada', module_key: 'campaign' };
      const pl = await ctx.get(ctx.db, 'SELECT id, name, description FROM playlists WHERE id=? AND organization_id=?', [sourceId, sourceOrgId]);
      if (pl) return { title: pl.name, description: pl.description || 'Campanha compartilhada', module_key: 'campaign' };
      return null;
    }
    return null;
  }

  async function ensureLockedSharedMediaCopy(sharedId, sourceAsset, targetOrgId, stamp) {
    // Reutiliza se esta empresa já tiver a referência somente-leitura deste ativo compartilhado
    const existing = await ctx.get(
      ctx.db,
      'SELECT id FROM media_assets WHERE organization_id=? AND shared_origin_id=? AND sha256=? AND original_filename=? LIMIT 1',
      [targetOrgId, sharedId, sourceAsset.sha256 || '', sourceAsset.original_filename || '']
    );
    if (existing) return existing.id;

    const newId = ctx.id();
    const ext = ctx.path.extname(sourceAsset.storage_key || sourceAsset.original_filename || '') || '.bin';
    const targetStorageKey = `shared/${targetOrgId}/${newId}${ext}`;
    try {
      const srcPath = ctx.mediaStoragePath ? ctx.mediaStoragePath(sourceAsset.storage_key) : null;
      const dstPath = ctx.mediaStoragePath ? ctx.mediaStoragePath(targetStorageKey) : null;
      if (srcPath && dstPath && ctx.fs.existsSync(srcPath)) {
        await ctx.fs.promises.mkdir(ctx.path.dirname(dstPath), { recursive: true });
        await ctx.fs.promises.copyFile(srcPath, dstPath);
      }
    } catch (_) {}
    await ctx.run(ctx.db, `INSERT INTO media_assets
      (id,organization_id,folder_id,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,source_type,shared_origin_id,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
      newId, targetOrgId, null, sourceAsset.media_type, sourceAsset.original_filename,
      targetStorageKey, sourceAsset.mime_type, sourceAsset.size_bytes, sourceAsset.sha256,
      sourceAsset.width, sourceAsset.height, sourceAsset.duration,
      'OTHER', sharedId, stamp, stamp
    ]);
    return newId;
  }

  async function ensureLockedSharedResourceCopy(sharedId, sourceRes, targetOrgId, stamp) {
    const existing = await ctx.get(
      ctx.db,
      'SELECT id FROM techplay_module_resources WHERE organization_id=? AND shared_origin_id=? AND identifier IS ? AND name=? LIMIT 1',
      [targetOrgId, sharedId, sourceRes.identifier || null, sourceRes.name]
    );
    if (existing) return existing.id;

    const newId = ctx.id();
    await ctx.run(ctx.db, `INSERT INTO techplay_module_resources
      (id,organization_id,module_key,resource_type,name,url,identifier,config_json,status,shared_origin_id,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, [
      newId, targetOrgId, sourceRes.module_key, sourceRes.resource_type, sourceRes.name,
      sourceRes.url, sourceRes.identifier, sourceRes.config_json || '{}', 'ACTIVE', sharedId, stamp, stamp
    ]);
    return newId;
  }

  async function attachSharedContentToPlaylist(shared, targetOrgId, playlistId, requestedZoneId = 'main') {
    const zoneId = await ctx.playlistTargetZoneId(targetOrgId, playlistId, requestedZoneId);
    const stamp = ctx.nowIso();
    const maxOrder = Number((await ctx.get(ctx.db, 'SELECT COALESCE(MAX(sort_order),-1000) AS value FROM playlist_items WHERE playlist_id=?', [playlistId]))?.value ?? -1000);
    let nextOrder = maxOrder + 1000;
    let attachedCount = 0;

    await ctx.withTransaction(ctx.db, async () => {
      if (shared.content_kind === 'MEDIA') {
        const asset = await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [shared.source_id, shared.source_organization_id]);
        if (!asset) throw Object.assign(new Error('Mídia original do compartilhamento não encontrada.'), { statusCode: 404, code: 'SHARED_SOURCE_NOT_FOUND' });
        const targetAssetId = targetOrgId === shared.source_organization_id ? asset.id : await ensureLockedSharedMediaCopy(shared.id, asset, targetOrgId, stamp);
        const duration = asset.media_type === 'IMAGE' ? 10 : -1;
        await ctx.run(ctx.db, 'INSERT INTO playlist_items(id,playlist_id,media_asset_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', [ctx.id(), playlistId, targetAssetId, nextOrder, duration, 0, zoneId, stamp, stamp]);
        attachedCount += 1;
      } else if (shared.content_kind === 'TEMPLATE') {
        const tpl = await ctx.get(ctx.db, "SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key='template' AND status='ACTIVE'", [shared.source_id, shared.source_organization_id]);
        if (!tpl) throw Object.assign(new Error('Template compartilhado não encontrado.'), { statusCode: 404, code: 'SHARED_SOURCE_NOT_FOUND' });
        const cfg = ctx.parseModuleConfig ? ctx.parseModuleConfig(tpl.config_json) : {};
        const asset = cfg?.renderedAssetId ? await ctx.get(ctx.db, 'SELECT * FROM media_assets WHERE id=? AND organization_id=?', [cfg.renderedAssetId, shared.source_organization_id]) : null;
        if (!asset) throw Object.assign(new Error('Imagem renderizada do template não encontrada.'), { statusCode: 404, code: 'SHARED_SOURCE_NOT_FOUND' });
        const targetAssetId = targetOrgId === shared.source_organization_id ? asset.id : await ensureLockedSharedMediaCopy(shared.id, asset, targetOrgId, stamp);
        const duration = Number(cfg.durationSeconds || 15);
        await ctx.run(ctx.db, 'INSERT INTO playlist_items(id,playlist_id,media_asset_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', [ctx.id(), playlistId, targetAssetId, nextOrder, duration, 0, zoneId, stamp, stamp]);
        attachedCount += 1;
      } else if (shared.content_kind === 'MODULE') {
        const resRow = await ctx.get(ctx.db, "SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND status='ACTIVE'", [shared.source_id, shared.source_organization_id]);
        if (!resRow) throw Object.assign(new Error('Conteúdo de módulo compartilhado não encontrado.'), { statusCode: 404, code: 'SHARED_SOURCE_NOT_FOUND' });
        const targetResId = targetOrgId === shared.source_organization_id ? resRow.id : await ensureLockedSharedResourceCopy(shared.id, resRow, targetOrgId, stamp);
        await ctx.run(ctx.db, 'INSERT OR IGNORE INTO playlist_techplay_module_resources(id,playlist_id,organization_id,resource_id,sort_order,duration_seconds,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', [ctx.id(), playlistId, targetOrgId, targetResId, nextOrder, 15, zoneId, stamp, stamp]);
        attachedCount += 1;
      } else if (shared.content_kind === 'PLAYLIST' || shared.content_kind === 'CAMPAIGN') {
        // Resolve itens da playlist (ou criativos da campanha comercial)
        let sourceItems = await ctx.all(ctx.db, `SELECT pi.duration_seconds, pi.muted, ma.*
          FROM playlist_items pi JOIN media_assets ma ON ma.id=pi.media_asset_id
          WHERE pi.playlist_id=? ORDER BY pi.sort_order`, [shared.source_id]);
        let sourceMods = await ctx.all(ctx.db, `SELECT pmr.duration_seconds, r.*
          FROM playlist_techplay_module_resources pmr JOIN techplay_module_resources r ON r.id=pmr.resource_id
          WHERE pmr.playlist_id=? AND r.status='ACTIVE' AND r.module_key NOT IN ('frame','footer') ORDER BY pmr.sort_order`, [shared.source_id]);
        if (!sourceItems.length && !sourceMods.length && shared.content_kind === 'CAMPAIGN') {
          sourceItems = await ctx.all(ctx.db, `SELECT 10 AS duration_seconds, 0 AS muted, ma.*
            FROM ad_campaign_materials cc JOIN media_assets ma ON ma.id=cc.media_asset_id
            WHERE cc.campaign_id=? AND cc.status='APPROVED' ORDER BY cc.created_at`, [shared.source_id]).catch(() => []);
        }
        for (const asset of sourceItems) {
          const targetAssetId = targetOrgId === shared.source_organization_id ? asset.id : await ensureLockedSharedMediaCopy(shared.id, asset, targetOrgId, stamp);
          const duration = Number(asset.duration_seconds || (asset.media_type === 'IMAGE' ? 10 : -1));
          await ctx.run(ctx.db, 'INSERT INTO playlist_items(id,playlist_id,media_asset_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', [ctx.id(), playlistId, targetAssetId, nextOrder, duration, Number(asset.muted || 0), zoneId, stamp, stamp]);
          nextOrder += 100;
          attachedCount += 1;
        }
        for (const resRow of sourceMods) {
          const targetResId = targetOrgId === shared.source_organization_id ? resRow.id : await ensureLockedSharedResourceCopy(shared.id, resRow, targetOrgId, stamp);
          await ctx.run(ctx.db, 'INSERT OR IGNORE INTO playlist_techplay_module_resources(id,playlist_id,organization_id,resource_id,sort_order,duration_seconds,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', [ctx.id(), playlistId, targetOrgId, targetResId, nextOrder, Number(resRow.duration_seconds || 15), zoneId, stamp, stamp]);
          nextOrder += 100;
          attachedCount += 1;
        }
      }
      if (attachedCount > 0) {
        await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1,updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, targetOrgId]);
      }
    });

    return attachedCount;
  }

  // ===== ROTAS DO SUPER ADMIN =====
  ctx.app.get('/api/platform/shared-contents', ctx.requireAuth, requireSuperAdmin, async (req, res) => {
    const items = await ctx.all(ctx.db, `SELECT s.*,
      so.name AS source_organization_name,
      to_org.name AS target_organization_name,
      (SELECT COUNT(*) FROM platform_shared_content_usages u WHERE u.shared_content_id=s.id AND u.status='APPROVED') AS approved_count,
      (SELECT COUNT(*) FROM platform_shared_content_usages u WHERE u.shared_content_id=s.id AND u.status='PENDING_VALIDATION') AS pending_count
      FROM platform_shared_contents s
      LEFT JOIN organizations so ON so.id=s.source_organization_id
      LEFT JOIN organizations to_org ON to_org.id=s.target_organization_id
      WHERE s.status='ACTIVE'
      ORDER BY s.updated_at DESC`);
    const pendingUsages = await ctx.all(ctx.db, `SELECT u.*, s.title AS shared_title, s.content_kind, o.name AS organization_name, p.name AS playlist_name
      FROM platform_shared_content_usages u
      JOIN platform_shared_contents s ON s.id=u.shared_content_id
      LEFT JOIN organizations o ON o.id=u.organization_id
      LEFT JOIN playlists p ON p.id=u.playlist_id
      WHERE u.status='PENDING_VALIDATION'
      ORDER BY u.created_at DESC`);
    const organizations = await ctx.all(ctx.db, "SELECT id, name FROM organizations WHERE status='ACTIVE' ORDER BY name COLLATE NOCASE");
    return ctx.ok(res, { items, pending_usages: pendingUsages, organizations });
  });

  ctx.app.get('/api/platform/shared-contents/sources', ctx.requireAuth, requireSuperAdmin, async (req, res) => {
    const orgId = ctx.clean(req.query.organizationId, 100);
    const kind = String(req.query.kind || 'PLAYLIST').toUpperCase();
    if (!orgId) return ctx.ok(res, { sources: [] });
    if (kind === 'PLAYLIST') {
      const rows = await ctx.all(ctx.db, 'SELECT id, name, description FROM playlists WHERE organization_id=? ORDER BY updated_at DESC', [orgId]);
      return ctx.ok(res, { sources: rows.map((r) => ({ id: r.id, name: r.name, subtitle: r.description || 'Playlist' })) });
    }
    if (kind === 'MEDIA') {
      const rows = await ctx.all(ctx.db, "SELECT id, original_filename AS name, media_type FROM media_assets WHERE organization_id=? AND media_type IN ('IMAGE','VIDEO','AUDIO') ORDER BY created_at DESC LIMIT 200", [orgId]);
      return ctx.ok(res, { sources: rows.map((r) => ({ id: r.id, name: r.name, subtitle: r.media_type })) });
    }
    if (kind === 'TEMPLATE') {
      const rows = await ctx.all(ctx.db, "SELECT id, name FROM techplay_module_resources WHERE organization_id=? AND module_key='template' AND status='ACTIVE' ORDER BY updated_at DESC", [orgId]);
      return ctx.ok(res, { sources: rows.map((r) => ({ id: r.id, name: r.name, subtitle: 'Template' })) });
    }
    if (kind === 'MODULE') {
      const rows = await ctx.all(ctx.db, "SELECT id, name, module_key FROM techplay_module_resources WHERE organization_id=? AND status='ACTIVE' AND module_key NOT IN ('frame','footer','footer_preset','template_preset','template') ORDER BY updated_at DESC", [orgId]);
      return ctx.ok(res, { sources: rows.map((r) => ({ id: r.id, name: r.name, subtitle: r.module_key, moduleKey: r.module_key })) });
    }
    if (kind === 'CAMPAIGN') {
      const campRows = await ctx.all(ctx.db, 'SELECT id, name, status FROM ad_campaigns WHERE organization_id=? ORDER BY updated_at DESC', [orgId]).catch(() => []);
      const plRows = await ctx.all(ctx.db, 'SELECT id, name FROM playlists WHERE organization_id=? ORDER BY updated_at DESC', [orgId]);
      const combined = [
        ...campRows.map((r) => ({ id: r.id, name: r.name, subtitle: `Campanha Ads (${r.status || 'ATIVA'})` })),
        ...plRows.map((r) => ({ id: r.id, name: r.name, subtitle: 'Campanha / Playlist' }))
      ];
      return ctx.ok(res, { sources: combined });
    }
    return ctx.ok(res, { sources: [] });
  });

  ctx.app.post('/api/platform/shared-contents', ctx.requireAuth, requireSuperAdmin, async (req, res) => {
    const sourceOrganizationId = ctx.clean(req.body.sourceOrganizationId, 100);
    const contentKind = String(req.body.contentKind || '').toUpperCase();
    const sourceId = ctx.clean(req.body.sourceId, 100);
    const targetScope = String(req.body.targetScope || 'ALL').toUpperCase() === 'ORGANIZATION' ? 'ORGANIZATION' : 'ALL';
    const targetOrganizationId = targetScope === 'ORGANIZATION' ? ctx.clean(req.body.targetOrganizationId, 100) : null;
    const requireValidation = req.body.requireValidation ? 1 : 0;

    if (!sourceOrganizationId || !ALLOWED_KINDS.has(contentKind) || !sourceId) {
      return ctx.fail(res, 400, 'INVALID_SHARED_CONTENT', 'Selecione a empresa de origem, o tipo e o conteúdo a compartilhar.');
    }
    if (targetScope === 'ORGANIZATION' && !targetOrganizationId) {
      return ctx.fail(res, 400, 'TARGET_ORG_REQUIRED', 'Selecione a empresa de destino para o compartilhamento.');
    }
    const meta = await resolveSourceMetadata(sourceOrganizationId, contentKind, sourceId, ctx.clean(req.body.moduleKey, 60));
    if (!meta) return ctx.fail(res, 404, 'SHARED_SOURCE_NOT_FOUND', 'Conteúdo de origem não encontrado.');

    const title = ctx.clean(req.body.title, 160) || meta.title;
    const description = ctx.clean(req.body.description, 260) || meta.description;
    const id = ctx.id(), stamp = ctx.nowIso();
    await ctx.run(ctx.db, `INSERT INTO platform_shared_contents
      (id,source_organization_id,content_kind,source_id,module_key,title,description,target_scope,target_organization_id,require_validation,created_by,status,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
      id, sourceOrganizationId, contentKind, sourceId, meta.module_key, title, description,
      targetScope, targetOrganizationId, requireValidation, req.session.user.id, 'ACTIVE', stamp, stamp
    ]);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLATFORM_SHARED_CONTENT', id, 'PLATFORM_SHARED_CONTENT_CREATED', null, { contentKind, targetScope, targetOrganizationId, requireValidation });
    return ctx.ok(res, { item: { id, title, content_kind: contentKind, target_scope: targetScope, target_organization_id: targetOrganizationId, require_validation: Boolean(requireValidation) } });
  });

  ctx.app.delete('/api/platform/shared-contents/:id', ctx.requireAuth, requireSuperAdmin, async (req, res) => {
    const id = ctx.clean(req.params.id, 100);
    await ctx.run(ctx.db, "UPDATE platform_shared_contents SET status='ARCHIVED', updated_at=? WHERE id=?", [ctx.nowIso(), id]);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLATFORM_SHARED_CONTENT', id, 'PLATFORM_SHARED_CONTENT_ARCHIVED', null, {});
    return ctx.ok(res, { deleted: true });
  });

  ctx.app.post('/api/platform/shared-contents/usages/:usageId/validate', ctx.requireAuth, requireSuperAdmin, async (req, res) => {
    const usageId = ctx.clean(req.params.usageId, 100);
    const decision = String(req.body.decision || '').toUpperCase();
    if (!['APPROVE', 'REJECT'].includes(decision)) return ctx.fail(res, 400, 'INVALID_DECISION', 'Informe APPROVE ou REJECT.');
    const usage = await ctx.get(ctx.db, 'SELECT * FROM platform_shared_content_usages WHERE id=?', [usageId]);
    if (!usage) return ctx.fail(res, 404, 'USAGE_NOT_FOUND', 'Solicitação não encontrada.');
    if (usage.status !== 'PENDING_VALIDATION') {
      return ctx.fail(res, 409, 'USAGE_ALREADY_VALIDATED', 'Esta solicitação já foi processada anteriormente.');
    }
    const shared = await ctx.get(ctx.db, "SELECT * FROM platform_shared_contents WHERE id=? AND status='ACTIVE'", [usage.shared_content_id]);
    if (!shared) return ctx.fail(res, 404, 'SHARED_CONTENT_NOT_FOUND', 'Conteúdo compartilhado não está mais ativo.');
    const stamp = ctx.nowIso();
    let attachedCount = 0;
    if (decision === 'APPROVE') {
      attachedCount = await attachSharedContentToPlaylist(shared, usage.organization_id, usage.playlist_id, usage.zone_id);
    }
    const nextStatus = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    await ctx.run(ctx.db, 'UPDATE platform_shared_content_usages SET status=?,validated_by=?,validated_at=?,updated_at=? WHERE id=?', [nextStatus, req.session.user.id, stamp, stamp, usageId]);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLATFORM_SHARED_CONTENT', shared.id, decision === 'APPROVE' ? 'PLATFORM_SHARED_USAGE_APPROVED' : 'PLATFORM_SHARED_USAGE_REJECTED', null, { usageId, organizationId: usage.organization_id, playlistId: usage.playlist_id, attachedCount });
    return ctx.ok(res, { status: nextStatus, attachedCount });
  });

  // ===== ROTAS DAS EMPRESAS (SOMENTE LEITURA + USO NA PLAYLIST) =====
  function registerOrgSharedRoutes(prefix, viewerMw, managerMw) {
    const getOrgId = (req) => req.params.orgId || ctx.organizationId(req);

    ctx.app.get(`${prefix}/shared-contents`, ...viewerMw, async (req, res) => {
      const orgId = getOrgId(req);
      const items = await ctx.all(ctx.db, `SELECT s.*,
        (SELECT u.status FROM platform_shared_content_usages u WHERE u.shared_content_id=s.id AND u.organization_id=? ORDER BY u.updated_at DESC LIMIT 1) AS latest_usage_status
        FROM platform_shared_contents s
        WHERE s.status='ACTIVE' AND (s.target_scope='ALL' OR s.target_organization_id=?)
        ORDER BY s.updated_at DESC`, [orgId, orgId]);
      return ctx.ok(res, {
        items: items.map((row) => ({
          ...row,
          require_validation: Boolean(row.require_validation),
          read_only: true
        }))
      });
    });

    ctx.app.post(`${prefix}/shared-contents/:sharedId/use`, ...managerMw, async (req, res) => {
      const orgId = getOrgId(req);
      const sharedId = ctx.clean(req.params.sharedId, 100);
      const playlistId = ctx.clean(req.body.playlistId || req.body.playlist_id, 100);
      const zoneId = ctx.clean(req.body.zoneId || req.body.zone_id, 60) || 'main';
      if (!playlistId) return ctx.fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione a playlist onde deseja colocar este conteúdo.');
      const playlist = await ctx.get(ctx.db, 'SELECT id FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
      if (!playlist) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada nesta empresa.');
      const shared = await ctx.get(ctx.db, "SELECT * FROM platform_shared_contents WHERE id=? AND status='ACTIVE' AND (target_scope='ALL' OR target_organization_id=?)", [sharedId, orgId]);
      if (!shared) return ctx.fail(res, 404, 'SHARED_CONTENT_NOT_FOUND', 'Conteúdo compartilhado indisponível para esta empresa.');

      const stamp = ctx.nowIso();
      const usageId = ctx.id();
      const needsValidation = Boolean(shared.require_validation) && !isSuperAdmin(req);
      if (needsValidation) {
        await ctx.run(ctx.db, `INSERT INTO platform_shared_content_usages
          (id,shared_content_id,organization_id,playlist_id,zone_id,status,requested_by,created_at,updated_at)
          VALUES(?,?,?,?,?,'PENDING_VALIDATION',?,?,?)`, [usageId, shared.id, orgId, playlistId, zoneId, req.session.user.id, stamp, stamp]);
        await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLATFORM_SHARED_CONTENT', shared.id, 'PLATFORM_SHARED_USAGE_REQUESTED', null, { usageId, organizationId: orgId, playlistId });
        return ctx.ok(res, { status: 'PENDING_VALIDATION', usageId, message: 'Solicitação enviada para validação do Super Administrador.' });
      }

      const attachedCount = await attachSharedContentToPlaylist(shared, orgId, playlistId, zoneId);
      await ctx.run(ctx.db, `INSERT INTO platform_shared_content_usages
        (id,shared_content_id,organization_id,playlist_id,zone_id,status,requested_by,validated_by,validated_at,created_at,updated_at)
        VALUES(?,?,?,?,?,'APPROVED',?,?,?,?,?)`, [usageId, shared.id, orgId, playlistId, zoneId, req.session.user.id, req.session.user.id, stamp, stamp, stamp]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'PLATFORM_SHARED_CONTENT', shared.id, 'PLATFORM_SHARED_USAGE_ATTACHED', null, { usageId, organizationId: orgId, playlistId, attachedCount });
      return ctx.ok(res, { status: 'APPROVED', usageId, attachedCount, message: 'Conteúdo compartilhado adicionado à playlist (somente leitura).' });
    });

    // Edição inline de duração de módulo na playlist
    ctx.app.patch(`${prefix}/playlists/:playlistId/module-resources/:itemId/duration`, ...managerMw, async (req, res) => {
      const orgId = getOrgId(req);
      const playlistId = ctx.clean(req.params.playlistId, 100);
      const itemId = ctx.clean(req.params.itemId, 100);
      const duration = Math.max(1, Math.min(86400, Math.round(Number(req.body.durationSeconds ?? req.body.duration_seconds) || 15)));
      const row = await ctx.get(ctx.db, 'SELECT id FROM playlist_techplay_module_resources WHERE id=? AND playlist_id=? AND organization_id=?', [itemId, playlistId, orgId]);
      if (!row) return ctx.fail(res, 404, 'PLAYLIST_MODULE_NOT_FOUND', 'Conteúdo não encontrado nesta playlist.');
      const stamp = ctx.nowIso();
      await ctx.run(ctx.db, 'UPDATE playlist_techplay_module_resources SET duration_seconds=?, updated_at=? WHERE id=?', [duration, stamp, itemId]);
      await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1, updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      return ctx.ok(res, { id: itemId, duration_seconds: duration });
    });
  }

  ctx.resolveSharedSourceMetadata = resolveSourceMetadata;
  ctx.attachSharedContentToPlaylist = attachSharedContentToPlaylist;

  registerOrgSharedRoutes('/api/org', [ctx.playlistViewer], [ctx.playlistManager]);
  registerOrgSharedRoutes('/api/organizations/:orgId', [ctx.organizationPathMiddleware()], [ctx.organizationPathMiddleware()]);
};

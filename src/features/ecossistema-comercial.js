// Ecossistema Comercial: Anunciantes, Credenciados, Campanhas Publicitárias, Aprovação e Inventário Ads.
// Segue o contrato de src/features/*.js: não lê propriedades de ctx na criação e exporta apenas funções.
const { campaignPlaysScope } = require('../shared/campaign-plays');

module.exports = function create(ctx) {
  const PARTNER_TYPES = new Set(['SALES_REP', 'AGENCY', 'REGIONAL_PARTNER', 'VENUE_MANAGER', 'NETWORK_OPERATOR']);
  const CAMPAIGN_STATUSES = new Set(['DRAFT', 'AWAITING_MATERIAL', 'AWAITING_APPROVAL', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED']);
  const CAMPAIGN_TRANSITIONS = {
    DRAFT: new Set(['AWAITING_MATERIAL', 'AWAITING_APPROVAL', 'SCHEDULED', 'ACTIVE', 'CANCELLED']),
    AWAITING_MATERIAL: new Set(['AWAITING_APPROVAL', 'SCHEDULED', 'CANCELLED', 'DRAFT']),
    AWAITING_APPROVAL: new Set(['AWAITING_MATERIAL', 'SCHEDULED', 'ACTIVE', 'CANCELLED']),
    SCHEDULED: new Set(['ACTIVE', 'PAUSED', 'CANCELLED', 'AWAITING_APPROVAL']),
    ACTIVE: new Set(['PAUSED', 'COMPLETED', 'CANCELLED']),
    PAUSED: new Set(['ACTIVE', 'SCHEDULED', 'COMPLETED', 'CANCELLED']),
    COMPLETED: new Set([]),
    CANCELLED: new Set(['DRAFT'])
  };

  function safeJsonArray(raw) {
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return Array.isArray(parsed) ? parsed.map((v) => String(v)).filter(Boolean) : [];
    } catch (_) { return []; }
  }

  function safeJsonObject(raw) {
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_) { return {}; }
  }

  function commercialAccessRole(user) {
    if (!user) return 'NONE';
    if (user.role === 'SUPER_ADMIN') return 'SUPER_ADMIN';
    if (user.commercialProfile?.profileType === 'ADVERTISER') return 'ADVERTISER';
    if (user.commercialProfile?.profileType === 'PARTNER') return 'PARTNER';
    if (user.organizationRole === 'ADMIN') return 'ADMIN';
    if (user.organizationRole === 'EDITOR') return 'EDITOR';
    return 'VIEWER';
  }

  function isCommercialManager(user) {
    return ['SUPER_ADMIN', 'ADMIN', 'EDITOR'].includes(commercialAccessRole(user));
  }

  function defaultPermissionsForProfile(profileType, partnerType) {
    if (profileType === 'ADVERTISER') {
      return {
        viewCampaigns: true,
        submitMaterial: true,
        viewReports: true,
        exportReports: true,
        requestChanges: true,
        viewAudience: true
      };
    }
    return {
      viewCampaigns: true,
      createAdvertisers: ['SALES_REP', 'AGENCY', 'REGIONAL_PARTNER', 'NETWORK_OPERATOR'].includes(partnerType),
      manageScopedScreens: ['VENUE_MANAGER', 'REGIONAL_PARTNER', 'NETWORK_OPERATOR'].includes(partnerType),
      viewInventory: true,
      viewReports: true,
      exportReports: true,
      requestChanges: true
    };
  }

  function publicCommercialProfile(row) {
    if (!row) return null;
    return {
      id: row.id,
      organization_id: row.organization_id,
      user_id: row.user_id || null,
      user_email: row.user_email || null,
      user_name: row.user_name || null,
      profile_type: row.profile_type,
      partner_type: row.partner_type || null,
      display_name: row.display_name,
      document: row.document || '',
      contact_email: row.contact_email || '',
      contact_phone: row.contact_phone || '',
      parent_partner_id: row.parent_partner_id || null,
      parent_partner_name: row.parent_partner_name || null,
      scope_terminal_ids: safeJsonArray(row.scope_terminal_ids_json),
      scope_organization_ids: safeJsonArray(row.scope_organization_ids_json),
      permissions: safeJsonObject(row.permissions_json),
      notes: row.notes || '',
      status: row.status,
      campaign_count: Number(row.campaign_count || 0),
      portal_share_enabled: Boolean(row.portal_share_enabled),
      portal_share_url: row.portal_share_enabled && row.portal_share_token ? `/portal/advertiser/${row.portal_share_token}` : null,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }

  async function listCommercialProfiles(req, res, orgId) {
    const user = req.session.user;
    const role = commercialAccessRole(user);
    const typeFilter = ctx.clean(req.query.type, 20).toUpperCase();
    const clauses = ['cp.organization_id=?'];
    const params = [orgId];
    if (typeFilter === 'ADVERTISER' || typeFilter === 'PARTNER') {
      clauses.push('cp.profile_type=?');
      params.push(typeFilter);
    }
    if (role === 'ADVERTISER') {
      clauses.push('cp.id=?');
      params.push(user.commercialProfile.id);
    } else if (role === 'PARTNER') {
      clauses.push('(cp.id=? OR cp.parent_partner_id=?)');
      params.push(user.commercialProfile.id, user.commercialProfile.id);
    }
    const rows = await ctx.all(ctx.db, `SELECT cp.*, u.email AS user_email, u.name AS user_name,
      pp.display_name AS parent_partner_name,
      (SELECT COUNT(*) FROM ad_campaigns ac WHERE ac.organization_id=cp.organization_id AND (ac.advertiser_profile_id=cp.id OR ac.partner_profile_id=cp.id)) AS campaign_count
      FROM commercial_profiles cp
      LEFT JOIN users u ON u.id=cp.user_id
      LEFT JOIN commercial_profiles pp ON pp.id=cp.parent_partner_id
      WHERE ${clauses.join(' AND ')}
      ORDER BY cp.profile_type, cp.display_name COLLATE NOCASE`, params);
    return ctx.ok(res, { profiles: rows.map(publicCommercialProfile) });
  }

  async function createCommercialProfile(req, res, orgId) {
    const user = req.session.user;
    const role = commercialAccessRole(user);
    const body = req.body || {};
    const profileType = ctx.clean(body.profileType || body.profile_type, 20).toUpperCase();
    if (profileType !== 'ADVERTISER' && profileType !== 'PARTNER') {
      return ctx.fail(res, 400, 'COMMERCIAL_PROFILE_TYPE_INVALID', 'Tipo de perfil inválido. Use ADVERTISER ou PARTNER.');
    }
    const canPartnerCreateAdv = role === 'PARTNER' && profileType === 'ADVERTISER' && Boolean(user.commercialProfile?.permissions?.createAdvertisers);
    if (!isCommercialManager(user) && !canPartnerCreateAdv) {
      return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Sem permissão para cadastrar este perfil comercial.');
    }

    const displayName = ctx.clean(body.displayName || body.display_name, 120);
    if (!displayName) return ctx.fail(res, 400, 'COMMERCIAL_NAME_REQUIRED', 'Informe o nome comercial.');

    let partnerType = null;
    if (profileType === 'PARTNER') {
      const requested = ctx.clean(body.partnerType || body.partner_type, 30).toUpperCase() || 'SALES_REP';
      if (!PARTNER_TYPES.has(requested)) return ctx.fail(res, 400, 'PARTNER_TYPE_INVALID', 'Modalidade de credenciado inválida.');
      partnerType = requested;
    }

    const document = ctx.clean(body.document, 40) || null;
    const contactEmail = ctx.email(body.contactEmail || body.contact_email || body.loginEmail || body.login_email) || null;
    const contactPhone = ctx.clean(body.contactPhone || body.contact_phone, 40) || null;
    const notes = ctx.clean(body.notes, 400) || null;
    const parentPartnerId = role === 'PARTNER'
      ? user.commercialProfile.id
      : (ctx.clean(body.parentPartnerId || body.parent_partner_id, 100) || null);
    if (parentPartnerId) {
      const parent = await ctx.get(ctx.db, "SELECT id FROM commercial_profiles WHERE id=? AND organization_id=? AND profile_type='PARTNER'", [parentPartnerId, orgId]);
      if (!parent) return ctx.fail(res, 400, 'PARENT_PARTNER_INVALID', 'Credenciado vinculador não encontrado nesta empresa.');
    }

    const scopeTerminalIds = safeJsonArray(body.scopeTerminalIds || body.scope_terminal_ids);
    if (await hasForeignTerminals(orgId, scopeTerminalIds)) return ctx.fail(res, 400, 'PROFILE_SCREENS_INVALID', 'Selecione apenas telas desta empresa.');
    const scopeOrganizationIds = safeJsonArray(body.scopeOrganizationIds || body.scope_organization_ids);
    const mergedPermissions = { ...defaultPermissionsForProfile(profileType, partnerType), ...safeJsonObject(body.permissions) };

    const loginEmail = ctx.email(body.loginEmail || body.login_email);
    const loginPassword = String(body.loginPassword || body.login_password || '');
    if (loginEmail && loginPassword.length < 6) {
      return ctx.fail(res, 400, 'COMMERCIAL_PASSWORD_SHORT', 'A senha de acesso deve ter pelo menos 6 caracteres.');
    }

    const orgRow = await ctx.get(ctx.db, 'SELECT id, name FROM organizations WHERE id=?', [orgId]);
    if (!orgRow) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const customerId = orgId.startsWith('customer-') ? orgId.slice('customer-'.length) : (user.customerId || null);

    const profileId = ctx.id();
    const stamp = ctx.nowIso();
    let createdUserId = null;

    try {
      await ctx.withTransaction(ctx.db, async () => {
        if (loginEmail) {
          const dup = await ctx.get(ctx.db, 'SELECT id FROM users WHERE email=?', [loginEmail]);
          if (dup) throw Object.assign(new Error('Este e-mail de acesso já está em uso.'), { statusCode: 409, code: 'EMAIL_IN_USE' });
          createdUserId = ctx.id();
          const hash = await ctx.bcrypt.hash(loginPassword, 10);
          await ctx.run(
            ctx.db,
            `INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at)
             VALUES(?,?,?,?,?,?,'TENANT_ADMIN','ACTIVE',?,?)`,
            [createdUserId, customerId, orgId, displayName, loginEmail, hash, stamp, stamp]
          );
          await ctx.run(ctx.db, 'INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)', [createdUserId, orgId, 'VIEWER', stamp]);
        }
        await ctx.run(
          ctx.db,
          `INSERT INTO commercial_profiles(id,organization_id,user_id,profile_type,partner_type,display_name,document,contact_email,contact_phone,parent_partner_id,scope_terminal_ids_json,scope_organization_ids_json,permissions_json,notes,status,created_at,updated_at)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,'ACTIVE',?,?)`,
          [profileId, orgId, createdUserId, profileType, partnerType, displayName, document, contactEmail, contactPhone, parentPartnerId, JSON.stringify(scopeTerminalIds), JSON.stringify(scopeOrganizationIds), JSON.stringify(mergedPermissions), notes, stamp, stamp]
        );
        await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'COMMERCIAL_PROFILE_CREATED', null, {
          organizationId: orgId, profileId, profileType, partnerType, hasPortalUser: Boolean(createdUserId)
        });
      });
    } catch (error) {
      if (error.statusCode) return ctx.fail(res, error.statusCode, error.code || 'COMMERCIAL_PROFILE_ERROR', error.message);
      throw error;
    }

    const created = await ctx.get(ctx.db, `SELECT cp.*, u.email AS user_email, u.name AS user_name, pp.display_name AS parent_partner_name
      FROM commercial_profiles cp LEFT JOIN users u ON u.id=cp.user_id LEFT JOIN commercial_profiles pp ON pp.id=cp.parent_partner_id WHERE cp.id=?`, [profileId]);
    return ctx.ok(res, { profile: publicCommercialProfile(created) });
  }

  async function updateCommercialProfile(req, res, orgId, profileId) {
    const user = req.session.user;
    if (!isCommercialManager(user)) return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Somente gestores podem editar perfis comerciais.');
    const existing = await ctx.get(ctx.db, 'SELECT * FROM commercial_profiles WHERE id=? AND organization_id=?', [profileId, orgId]);
    if (!existing) return ctx.fail(res, 404, 'COMMERCIAL_PROFILE_NOT_FOUND', 'Perfil comercial não encontrado.');
    const body = req.body || {};
    const displayName = ctx.clean(body.displayName ?? body.display_name ?? existing.display_name, 120) || existing.display_name;
    const status = body.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';
    const partnerType = existing.profile_type === 'PARTNER'
      ? (PARTNER_TYPES.has(ctx.clean(body.partnerType || body.partner_type, 30).toUpperCase()) ? ctx.clean(body.partnerType || body.partner_type, 30).toUpperCase() : existing.partner_type)
      : null;
    const scopeTerminalIds = body.scopeTerminalIds !== undefined ? safeJsonArray(body.scopeTerminalIds) : safeJsonArray(existing.scope_terminal_ids_json);
    if (body.scopeTerminalIds !== undefined && await hasForeignTerminals(orgId, scopeTerminalIds)) return ctx.fail(res, 400, 'PROFILE_SCREENS_INVALID', 'Selecione apenas telas desta empresa.');
    const scopeOrganizationIds = body.scopeOrganizationIds !== undefined ? safeJsonArray(body.scopeOrganizationIds) : safeJsonArray(existing.scope_organization_ids_json);
    const permissions = body.permissions !== undefined ? { ...safeJsonObject(existing.permissions_json), ...safeJsonObject(body.permissions) } : safeJsonObject(existing.permissions_json);
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(
        ctx.db,
        `UPDATE commercial_profiles SET display_name=?, partner_type=?, document=?, contact_email=?, contact_phone=?, scope_terminal_ids_json=?, scope_organization_ids_json=?, permissions_json=?, notes=?, status=?, updated_at=? WHERE id=? AND organization_id=?`,
        [displayName, partnerType, ctx.clean(body.document ?? existing.document, 40) || null, ctx.email(body.contactEmail ?? body.contact_email ?? existing.contact_email) || null, ctx.clean(body.contactPhone ?? body.contact_phone ?? existing.contact_phone, 40) || null, JSON.stringify(scopeTerminalIds), JSON.stringify(scopeOrganizationIds), JSON.stringify(permissions), ctx.clean(body.notes ?? existing.notes, 400) || null, status, stamp, profileId, orgId]
      );
      if (existing.user_id) {
        await ctx.run(ctx.db, 'UPDATE users SET status=?, session_version=session_version+1, updated_at=? WHERE id=?', [status, stamp, existing.user_id]);
      }
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'COMMERCIAL_PROFILE_UPDATED', null, { organizationId: orgId, profileId, status });
    });
    const updated = await ctx.get(ctx.db, `SELECT cp.*, u.email AS user_email, u.name AS user_name, pp.display_name AS parent_partner_name
      FROM commercial_profiles cp LEFT JOIN users u ON u.id=cp.user_id LEFT JOIN commercial_profiles pp ON pp.id=cp.parent_partner_id WHERE cp.id=?`, [profileId]);
    return ctx.ok(res, { profile: publicCommercialProfile(updated) });
  }

  async function deleteCommercialProfile(req, res, orgId, profileId) {
    const user = req.session.user;
    if (!isCommercialManager(user)) return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Somente gestores podem excluir perfis comerciais.');
    const existing = await ctx.get(ctx.db, 'SELECT * FROM commercial_profiles WHERE id=? AND organization_id=?', [profileId, orgId]);
    if (!existing) return ctx.fail(res, 404, 'COMMERCIAL_PROFILE_NOT_FOUND', 'Perfil comercial não encontrado.');
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, 'DELETE FROM commercial_profiles WHERE id=? AND organization_id=?', [profileId, orgId]);
      if (existing.user_id) {
        await ctx.run(ctx.db, "UPDATE users SET status='SUSPENDED', session_version=session_version+1, updated_at=? WHERE id=?", [stamp, existing.user_id]);
      }
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'COMMERCIAL_PROFILE_DELETED', null, { organizationId: orgId, profileId });
    });
    return ctx.ok(res, { deleted: true, id: profileId });
  }

  // Só aceita telas da própria empresa: uma lista com tela alheia é recusada, nunca esvaziada (vazio tem outro sentido).
  async function hasForeignTerminals(orgId, terminalIds) {
    const wanted = [...new Set(terminalIds)];
    if (!wanted.length) return false;
    const owned = await ctx.all(ctx.db, `SELECT id FROM terminals WHERE organization_id=? AND id IN (${wanted.map(() => '?').join(',')})`, [orgId, ...wanted]);
    return owned.length !== wanted.length;
  }

  async function campaignVisibleToUser(user, orgId, campaign) {
    if (!campaign || campaign.organization_id !== orgId) return false;
    const role = commercialAccessRole(user);
    if (isCommercialManager(user)) return true;
    if (role === 'ADVERTISER') return campaign.advertiser_profile_id === user.commercialProfile.id;
    if (role === 'PARTNER') {
      if (campaign.partner_profile_id === user.commercialProfile.id) return true;
      if (campaign.advertiser_profile_id) {
        const adv = await ctx.get(ctx.db, 'SELECT parent_partner_id FROM commercial_profiles WHERE id=? AND organization_id=?', [campaign.advertiser_profile_id, orgId]);
        if (adv?.parent_partner_id === user.commercialProfile.id) return true;
      }
      const partnerScreens = new Set(user.commercialProfile.scopeTerminalIds || []);
      const campScreens = safeJsonArray(campaign.terminal_ids_json);
      if (partnerScreens.size && campScreens.some((id) => partnerScreens.has(id))) return true;
    }
    return false;
  }

  async function enrichCampaignMetrics(campaign) {
    const terminalIds = safeJsonArray(campaign.terminal_ids_json);
    const clauses = ['pe.organization_id=?'];
    const params = [campaign.organization_id];
    const fromIso = campaign.start_date ? ctx.reportBoundary(campaign.start_date) : null;
    const toIso = campaign.end_date ? ctx.reportBoundary(campaign.end_date, true) : null;
    if (fromIso) { clauses.push('pe.played_at>=?'); params.push(fromIso); }
    if (toIso) { clauses.push('pe.played_at<=?'); params.push(toIso); }
    const scope = await campaignPlaysScope(ctx.db, campaign);
    const counted = await ctx.get(ctx.db, `SELECT COUNT(*) AS reported_plays,
      COALESCE(SUM(CASE WHEN pe.duration_seconds > 0 THEN pe.duration_seconds ELSE 0 END), 0) AS reported_duration_seconds,
      COUNT(DISTINCT pe.terminal_id) AS active_screens_reporting
      FROM playback_events pe WHERE ${clauses.join(' AND ')} AND ${scope.where}`, [...params, ...scope.params]);
    const stats = {
      reported_plays: Number(counted?.reported_plays || 0),
      reported_duration_seconds: Number(counted?.reported_duration_seconds || 0),
      active_screens_reporting: Number(counted?.active_screens_reporting || 0)
    };
    const targetPlays = Number(campaign.target_plays || 0);
    const attainmentPct = targetPlays > 0 ? Math.min(999, Math.round((stats.reported_plays / targetPlays) * 1000) / 10) : null;

    // Pacing e sinais de atenção (comparando progresso do período com % da meta)
    const todayStr = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    let expectedPacePct = null;
    let daysRemaining = null;
    if (campaign.start_date && campaign.end_date) {
      const startMs = Date.parse(`${campaign.start_date}T00:00:00Z`);
      const endMs = Date.parse(`${campaign.end_date}T00:00:00Z`);
      const nowMs = Date.parse(`${todayStr}T00:00:00Z`);
      if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
        const totalDays = Math.max(1, Math.round((endMs - startMs) / 86400_000) + 1);
        const elapsedDays = Math.max(0, Math.min(totalDays, Math.round((nowMs - startMs) / 86400_000) + 1));
        expectedPacePct = Math.round((elapsedDays / totalDays) * 1000) / 10;
        daysRemaining = Math.round((endMs - nowMs) / 86400_000);
      }
    } else if (campaign.end_date) {
      const endMs = Date.parse(`${campaign.end_date}T00:00:00Z`);
      const nowMs = Date.parse(`${todayStr}T00:00:00Z`);
      if (Number.isFinite(endMs)) daysRemaining = Math.round((endMs - nowMs) / 86400_000);
    }

    const attentionFlags = [];
    const pendingMaterials = Number(campaign.pending_materials || 0);
    if (pendingMaterials > 0) attentionFlags.push('PENDING_APPROVAL');
    if (campaign.status === 'ACTIVE' && daysRemaining !== null && daysRemaining < 0) {
      attentionFlags.push('EXPIRED_ACTIVE');
    } else if (campaign.status === 'ACTIVE' && daysRemaining !== null && daysRemaining <= 7) {
      attentionFlags.push('EXPIRING_SOON');
    }
    if (campaign.status === 'ACTIVE' && targetPlays > 0 && expectedPacePct !== null && expectedPacePct >= 25 && (expectedPacePct - (attainmentPct || 0)) >= 20) {
      attentionFlags.push('UNDER_DELIVERING');
    }

    return {
      id: campaign.id,
      organization_id: campaign.organization_id,
      advertiser_profile_id: campaign.advertiser_profile_id || null,
      advertiser_name: campaign.advertiser_name || null,
      partner_profile_id: campaign.partner_profile_id || null,
      partner_name: campaign.partner_name || null,
      name: campaign.name,
      commercial_owner: campaign.commercial_owner || '',
      objective: campaign.objective || '',
      status: campaign.status,
      start_date: campaign.start_date || null,
      end_date: campaign.end_date || null,
      target_plays: targetPlays,
      reported_plays: stats.reported_plays,
      reported_duration_seconds: stats.reported_duration_seconds,
      active_screens_reporting: stats.active_screens_reporting,
      attainment_pct: attainmentPct,
      expected_pace_pct: expectedPacePct,
      days_remaining: daysRemaining,
      attention_flags: attentionFlags,
      needs_attention: attentionFlags.length > 0,
      playlist_id: campaign.playlist_id || null,
      playlist_name: campaign.playlist_name || null,
      terminal_ids: terminalIds,
      region_label: campaign.region_label || '',
      schedule: safeJsonObject(campaign.schedule_json),
      notes: campaign.notes || '',
      pending_materials: pendingMaterials,
      approved_materials: Number(campaign.approved_materials || 0),
      sov_percent: Number(campaign.sov_percent || 0),
      insert_every_n: Number(campaign.insert_every_n || 0),
      auto_pause_on_goal: Number(campaign.auto_pause_on_goal ?? 1) !== 0,
      goal_reached: targetPlays > 0 && stats.reported_plays >= targetPlays,
      pop_share_enabled: Boolean(campaign.pop_share_enabled && campaign.pop_share_token),
      pop_share_url: campaign.pop_share_enabled && campaign.pop_share_token ? `/pop/${campaign.pop_share_token}` : null,
      created_at: campaign.created_at,
      updated_at: campaign.updated_at
    };
  }

  async function listAdCampaigns(req, res, orgId) {
    const user = req.session.user;
    const statusFilter = ctx.clean(req.query.status, 30).toUpperCase();
    const advertiserFilter = ctx.clean(req.query.advertiserId, 100);
    const searchQuery = ctx.clean(req.query.q, 100).toLowerCase();
    const attentionOnly = req.query.attentionOnly === '1' || req.query.attentionOnly === 'true';
    const clauses = ['ac.organization_id=?'];
    const params = [orgId];
    if (statusFilter && CAMPAIGN_STATUSES.has(statusFilter)) { clauses.push('ac.status=?'); params.push(statusFilter); }
    if (advertiserFilter) { clauses.push('ac.advertiser_profile_id=?'); params.push(advertiserFilter); }

    const rows = await ctx.all(ctx.db, `SELECT ac.*,
      adv.display_name AS advertiser_name,
      par.display_name AS partner_name,
      p.name AS playlist_name,
      (SELECT COUNT(*) FROM ad_campaign_materials m WHERE m.campaign_id=ac.id AND m.status='PENDING_REVIEW') AS pending_materials,
      (SELECT COUNT(*) FROM ad_campaign_materials m WHERE m.campaign_id=ac.id AND m.status='APPROVED') AS approved_materials
      FROM ad_campaigns ac
      LEFT JOIN commercial_profiles adv ON adv.id=ac.advertiser_profile_id
      LEFT JOIN commercial_profiles par ON par.id=ac.partner_profile_id
      LEFT JOIN playlists p ON p.id=ac.playlist_id
      WHERE ${clauses.join(' AND ')}
      ORDER BY ac.updated_at DESC`, params);

    const visible = [];
    for (const row of rows) {
      if (!(await campaignVisibleToUser(user, orgId, row))) continue;
      if (searchQuery) {
        const hay = [row.name, row.advertiser_name, row.partner_name, row.region_label, row.commercial_owner, row.objective]
          .filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(searchQuery)) continue;
      }
      const enriched = await enrichCampaignMetrics(row);
      if (attentionOnly && !enriched.needs_attention) continue;
      visible.push(enriched);
    }
    const summary = {
      total: visible.length,
      active: visible.filter((c) => c.status === 'ACTIVE').length,
      awaiting_approval: visible.filter((c) => c.status === 'AWAITING_APPROVAL' || c.pending_materials > 0).length,
      needs_attention: visible.filter((c) => c.needs_attention).length,
      total_target_plays: visible.reduce((a, c) => a + Number(c.target_plays || 0), 0),
      total_reported_plays: visible.reduce((a, c) => a + Number(c.reported_plays || 0), 0)
    };
    return ctx.ok(res, { campaigns: visible, summary });
  }

  async function createAdCampaign(req, res, orgId) {
    const user = req.session.user;
    if (!isCommercialManager(user)) return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Somente gestores podem criar campanhas.');
    const body = req.body || {};
    const name = ctx.clean(body.name, 140);
    if (!name) return ctx.fail(res, 400, 'CAMPAIGN_NAME_REQUIRED', 'Informe o nome da campanha.');
    // Quem cria é gestor: escolher o arquivo já vale como aprovação e a campanha nasce agendada.
    const mediaAssetId = ctx.clean(body.mediaAssetId || body.media_asset_id, 100) || null;
    const media = mediaAssetId ? await ctx.get(ctx.db, 'SELECT id, original_filename FROM media_assets WHERE id=? AND organization_id=?', [mediaAssetId, orgId]) : null;
    if (mediaAssetId && !media) return ctx.fail(res, 400, 'MEDIA_NOT_FOUND', 'Mídia não encontrada nesta empresa.');
    const requestedStatus = ctx.clean(body.status, 30).toUpperCase();
    const status = media ? 'SCHEDULED' : (CAMPAIGN_STATUSES.has(requestedStatus) ? requestedStatus : 'DRAFT');
    const advertiserId = ctx.clean(body.advertiserProfileId || body.advertiser_profile_id, 100) || null;
    const partnerId = ctx.clean(body.partnerProfileId || body.partner_profile_id, 100) || null;
    const playlistId = ctx.clean(body.playlistId || body.playlist_id, 100) || null;
    if (advertiserId && !(await ctx.get(ctx.db, "SELECT id FROM commercial_profiles WHERE id=? AND organization_id=? AND profile_type='ADVERTISER'", [advertiserId, orgId]))) {
      return ctx.fail(res, 400, 'ADVERTISER_NOT_FOUND', 'Anunciante não encontrado nesta empresa.');
    }
    if (partnerId && !(await ctx.get(ctx.db, "SELECT id FROM commercial_profiles WHERE id=? AND organization_id=? AND profile_type='PARTNER'", [partnerId, orgId]))) {
      return ctx.fail(res, 400, 'PARTNER_NOT_FOUND', 'Credenciado não encontrado nesta empresa.');
    }
    if (playlistId && !(await ctx.get(ctx.db, 'SELECT id FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]))) {
      return ctx.fail(res, 400, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada nesta empresa.');
    }
    const startDate = ctx.clean(body.startDate || body.start_date, 10) || null;
    const endDate = ctx.clean(body.endDate || body.end_date, 10) || null;
    if (startDate && endDate && startDate > endDate) {
      return ctx.fail(res, 400, 'CAMPAIGN_PERIOD_INVALID', 'A data inicial deve ser anterior ou igual à data final.');
    }
    const targetPlays = Math.max(0, Math.round(Number(body.targetPlays ?? body.target_plays ?? 0) || 0));
    const sovPercent = Math.max(0, Math.min(50, Math.round(Number(body.sovPercent ?? body.sov_percent ?? 0) || 0)));
    const insertEveryN = Math.max(0, Math.min(50, Math.round(Number(body.insertEveryN ?? body.insert_every_n ?? 0) || 0)));
    const autoPauseOnGoal = body.autoPauseOnGoal === false || body.auto_pause_on_goal === false || Number(body.auto_pause_on_goal) === 0 ? 0 : 1;
    const terminalIds = safeJsonArray(body.terminalIds || body.terminal_ids);
    if (await hasForeignTerminals(orgId, terminalIds)) return ctx.fail(res, 400, 'CAMPAIGN_SCREENS_INVALID', 'Selecione apenas telas desta empresa.');
    const schedule = safeJsonObject(body.schedule);
    const campaignId = ctx.id();
    const stamp = ctx.nowIso();

    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(
        ctx.db,
        `INSERT INTO ad_campaigns(id,organization_id,advertiser_profile_id,partner_profile_id,name,commercial_owner,objective,status,start_date,end_date,target_plays,playlist_id,terminal_ids_json,region_label,schedule_json,notes,sov_percent,insert_every_n,auto_pause_on_goal,created_by,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [campaignId, orgId, advertiserId, partnerId, name, ctx.clean(body.commercialOwner || body.commercial_owner, 100) || null, ctx.clean(body.objective, 200) || null, status, startDate, endDate, targetPlays, playlistId, JSON.stringify(terminalIds), ctx.clean(body.regionLabel || body.region_label, 100) || null, JSON.stringify(schedule), ctx.clean(body.notes, 500) || null, sovPercent, insertEveryN, autoPauseOnGoal, user.id, stamp, stamp]
      );
      await ctx.run(
        ctx.db,
        `INSERT INTO ad_campaign_history(id,organization_id,campaign_id,actor_user_id,actor_name,action,from_status,to_status,note,created_at)
         VALUES(?,?,?,?,?,'CAMPAIGN_CREATED',NULL,?,?,?)`,
        [ctx.id(), orgId, campaignId, user.id, user.name || user.email, status, 'Campanha criada', stamp]
      );
      if (media) {
        await ctx.run(ctx.db, `INSERT INTO ad_campaign_materials(id,organization_id,campaign_id,media_asset_id,title,submitted_by,status,reviewer_user_id,created_at,updated_at)
          VALUES(?,?,?,?,?,?,'APPROVED',?,?,?)`, [ctx.id(), orgId, campaignId, media.id, media.original_filename, user.id, user.id, stamp, stamp]);
      }
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'AD_CAMPAIGN_CREATED', null, { organizationId: orgId, campaignId, status });
    });

    const row = await ctx.get(ctx.db, `SELECT ac.*, adv.display_name AS advertiser_name, par.display_name AS partner_name, p.name AS playlist_name
      FROM ad_campaigns ac LEFT JOIN commercial_profiles adv ON adv.id=ac.advertiser_profile_id LEFT JOIN commercial_profiles par ON par.id=ac.partner_profile_id LEFT JOIN playlists p ON p.id=ac.playlist_id WHERE ac.id=?`, [campaignId]);
    return ctx.ok(res, { campaign: await enrichCampaignMetrics(row) });
  }

  async function updateAdCampaign(req, res, orgId, campaignId) {
    const user = req.session.user;
    if (!isCommercialManager(user)) return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Somente gestores podem editar campanhas.');
    const existing = await ctx.get(ctx.db, 'SELECT * FROM ad_campaigns WHERE id=? AND organization_id=?', [campaignId, orgId]);
    if (!existing) return ctx.fail(res, 404, 'CAMPAIGN_NOT_FOUND', 'Campanha não encontrada.');
    const body = req.body || {};
    const name = ctx.clean(body.name ?? existing.name, 140) || existing.name;
    const startDate = body.startDate !== undefined ? (ctx.clean(body.startDate, 10) || null) : existing.start_date;
    const endDate = body.endDate !== undefined ? (ctx.clean(body.endDate, 10) || null) : existing.end_date;
    if (startDate && endDate && startDate > endDate) return ctx.fail(res, 400, 'CAMPAIGN_PERIOD_INVALID', 'Período inválido.');
    const targetPlays = body.targetPlays !== undefined ? Math.max(0, Math.round(Number(body.targetPlays) || 0)) : existing.target_plays;
    const sovPercent = (body.sovPercent !== undefined || body.sov_percent !== undefined)
      ? Math.max(0, Math.min(50, Math.round(Number(body.sovPercent ?? body.sov_percent) || 0)))
      : Number(existing.sov_percent || 0);
    const insertEveryN = (body.insertEveryN !== undefined || body.insert_every_n !== undefined)
      ? Math.max(0, Math.min(50, Math.round(Number(body.insertEveryN ?? body.insert_every_n) || 0)))
      : Number(existing.insert_every_n || 0);
    const autoPauseOnGoal = (body.autoPauseOnGoal !== undefined || body.auto_pause_on_goal !== undefined)
      ? ((body.autoPauseOnGoal === false || body.auto_pause_on_goal === false || Number(body.auto_pause_on_goal) === 0) ? 0 : 1)
      : Number(existing.auto_pause_on_goal ?? 1);
    const terminalIds = body.terminalIds !== undefined ? safeJsonArray(body.terminalIds) : safeJsonArray(existing.terminal_ids_json);
    if (body.terminalIds !== undefined && await hasForeignTerminals(orgId, terminalIds)) return ctx.fail(res, 400, 'CAMPAIGN_SCREENS_INVALID', 'Selecione apenas telas desta empresa.');
    const playlistId = body.playlistId !== undefined ? (ctx.clean(body.playlistId, 100) || null) : existing.playlist_id;
    if (playlistId && playlistId !== existing.playlist_id) {
      const pl = await ctx.get(ctx.db, 'SELECT id FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
      if (!pl) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada nesta empresa.');
    }
    const advertiserProfileId = body.advertiserProfileId !== undefined ? (ctx.clean(body.advertiserProfileId, 100) || null) : existing.advertiser_profile_id;
    if (advertiserProfileId && advertiserProfileId !== existing.advertiser_profile_id) {
      const adv = await ctx.get(ctx.db, 'SELECT id FROM commercial_profiles WHERE id=? AND organization_id=?', [advertiserProfileId, orgId]);
      if (!adv) return ctx.fail(res, 404, 'ADVERTISER_NOT_FOUND', 'Anunciante não encontrado nesta empresa.');
    }
    const partnerProfileId = body.partnerProfileId !== undefined ? (ctx.clean(body.partnerProfileId, 100) || null) : existing.partner_profile_id;
    if (partnerProfileId && partnerProfileId !== existing.partner_profile_id) {
      const par = await ctx.get(ctx.db, 'SELECT id FROM commercial_profiles WHERE id=? AND organization_id=?', [partnerProfileId, orgId]);
      if (!par) return ctx.fail(res, 404, 'PARTNER_NOT_FOUND', 'Credenciado não encontrado nesta empresa.');
    }
    const stamp = ctx.nowIso();

    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(
        ctx.db,
        `UPDATE ad_campaigns SET name=?, advertiser_profile_id=?, partner_profile_id=?, commercial_owner=?, objective=?, start_date=?, end_date=?, target_plays=?, playlist_id=?, terminal_ids_json=?, region_label=?, notes=?, sov_percent=?, insert_every_n=?, auto_pause_on_goal=?, updated_at=? WHERE id=? AND organization_id=?`,
        [name, advertiserProfileId, partnerProfileId, ctx.clean(body.commercialOwner ?? existing.commercial_owner, 100) || null, ctx.clean(body.objective ?? existing.objective, 200) || null, startDate, endDate, targetPlays, playlistId, JSON.stringify(terminalIds), ctx.clean(body.regionLabel ?? existing.region_label, 100) || null, ctx.clean(body.notes ?? existing.notes, 500) || null, sovPercent, insertEveryN, autoPauseOnGoal, stamp, campaignId, orgId]
      );
      await ctx.run(
        ctx.db,
        `INSERT INTO ad_campaign_history(id,organization_id,campaign_id,actor_user_id,actor_name,action,from_status,to_status,note,created_at)
         VALUES(?,?,?,?,?,'CAMPAIGN_UPDATED',?,?,?,?)`,
        [ctx.id(), orgId, campaignId, user.id, user.name || user.email, existing.status, existing.status, ctx.clean(body.changeNote, 200) || 'Parâmetros atualizados', stamp]
      );
    });
    const row = await ctx.get(ctx.db, `SELECT ac.*, adv.display_name AS advertiser_name, par.display_name AS partner_name, p.name AS playlist_name
      FROM ad_campaigns ac LEFT JOIN commercial_profiles adv ON adv.id=ac.advertiser_profile_id LEFT JOIN commercial_profiles par ON par.id=ac.partner_profile_id LEFT JOIN playlists p ON p.id=ac.playlist_id WHERE ac.id=?`, [campaignId]);
    return ctx.ok(res, { campaign: await enrichCampaignMetrics(row) });
  }

  async function transitionAdCampaignStatus(req, res, orgId, campaignId) {
    const user = req.session.user;
    if (!isCommercialManager(user)) return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Somente gestores podem alterar o status da campanha.');
    const existing = await ctx.get(ctx.db, 'SELECT * FROM ad_campaigns WHERE id=? AND organization_id=?', [campaignId, orgId]);
    if (!existing) return ctx.fail(res, 404, 'CAMPAIGN_NOT_FOUND', 'Campanha não encontrada.');
    const nextStatus = ctx.clean(req.body?.status, 30).toUpperCase();
    if (!CAMPAIGN_STATUSES.has(nextStatus)) return ctx.fail(res, 400, 'CAMPAIGN_STATUS_INVALID', 'Status de campanha inválido.');
    const allowed = CAMPAIGN_TRANSITIONS[existing.status] || new Set();
    if (nextStatus !== existing.status && !allowed.has(nextStatus)) {
      return ctx.fail(res, 409, 'CAMPAIGN_TRANSITION_INVALID', `Transição não permitida de ${existing.status} para ${nextStatus}.`);
    }
    if (nextStatus === 'ACTIVE' && existing.status !== 'ACTIVE') {
      if (playsByFrequency(existing) && !(await hasApprovedMedia(campaignId))) {
        return ctx.fail(res, 409, 'CAMPAIGN_MEDIA_REQUIRED', 'Escolha e aprove o arquivo que vai tocar antes de ativar a campanha.');
      }
      if (!playsByFrequency(existing) && !existing.playlist_id) {
        return ctx.fail(res, 409, 'CAMPAIGN_DELIVERY_REQUIRED', 'Defina a frequência de exibição ou vincule uma playlist antes de ativar a campanha.');
      }
    }
    const stamp = ctx.nowIso();
    const note = ctx.clean(req.body?.note, 300) || null;
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, 'UPDATE ad_campaigns SET status=?, updated_at=? WHERE id=? AND organization_id=?', [nextStatus, stamp, campaignId, orgId]);
      await ctx.run(
        ctx.db,
        `INSERT INTO ad_campaign_history(id,organization_id,campaign_id,actor_user_id,actor_name,action,from_status,to_status,note,created_at)
         VALUES(?,?,?,?,?,'STATUS_CHANGED',?,?,?,?)`,
        [ctx.id(), orgId, campaignId, user.id, user.name || user.email, existing.status, nextStatus, note, stamp]
      );
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'AD_CAMPAIGN_STATUS_CHANGED', null, { organizationId: orgId, campaignId, from: existing.status, to: nextStatus });
    });
    const row = await ctx.get(ctx.db, `SELECT ac.*, adv.display_name AS advertiser_name, par.display_name AS partner_name, p.name AS playlist_name
      FROM ad_campaigns ac LEFT JOIN commercial_profiles adv ON adv.id=ac.advertiser_profile_id LEFT JOIN commercial_profiles par ON par.id=ac.partner_profile_id LEFT JOIN playlists p ON p.id=ac.playlist_id WHERE ac.id=?`, [campaignId]);
    return ctx.ok(res, { campaign: await enrichCampaignMetrics(row) });
  }

  async function getAdCampaignDetail(req, res, orgId, campaignId) {
    const user = req.session.user;
    const row = await ctx.get(ctx.db, `SELECT ac.*, adv.display_name AS advertiser_name, par.display_name AS partner_name, p.name AS playlist_name
      FROM ad_campaigns ac LEFT JOIN commercial_profiles adv ON adv.id=ac.advertiser_profile_id LEFT JOIN commercial_profiles par ON par.id=ac.partner_profile_id LEFT JOIN playlists p ON p.id=ac.playlist_id
      WHERE ac.id=? AND ac.organization_id=?`, [campaignId, orgId]);
    if (!row || !(await campaignVisibleToUser(user, orgId, row))) {
      return ctx.fail(res, 404, 'CAMPAIGN_NOT_FOUND', 'Campanha não encontrada.');
    }
    const materials = await ctx.all(ctx.db, `SELECT m.*, ma.original_filename, ma.media_type, u.name AS submitted_by_name, rv.name AS reviewer_name
      FROM ad_campaign_materials m
      LEFT JOIN media_assets ma ON ma.id=m.media_asset_id
      LEFT JOIN users u ON u.id=m.submitted_by
      LEFT JOIN users rv ON rv.id=m.reviewer_user_id
      WHERE m.campaign_id=? AND m.organization_id=? ORDER BY m.created_at DESC`, [campaignId, orgId]);
    const history = await ctx.all(ctx.db, 'SELECT * FROM ad_campaign_history WHERE campaign_id=? AND organization_id=? ORDER BY created_at DESC LIMIT 80', [campaignId, orgId]);
    const targetTerminalIds = safeJsonArray(row.terminal_ids_json);
    let authorizedScreens = [];
    const screenSqlBase = `SELECT t.id, t.name, t.location_label, t.status, d.last_seen_at,
      CASE WHEN d.last_seen_at IS NOT NULL AND datetime(d.last_seen_at) >= datetime('now','-3 minutes') THEN 'ONLINE' ELSE 'OFFLINE' END AS connection_status
      FROM terminals t LEFT JOIN devices d ON d.terminal_id=t.id`;
    if (targetTerminalIds.length) {
      authorizedScreens = await ctx.all(ctx.db, `${screenSqlBase} WHERE t.organization_id=? AND t.id IN (${targetTerminalIds.map(() => '?').join(',')}) ORDER BY t.name COLLATE NOCASE`, [orgId, ...targetTerminalIds]);
    } else if (row.playlist_id) {
      authorizedScreens = await ctx.all(ctx.db, `${screenSqlBase} JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.active=1 WHERE t.organization_id=? AND tpa.playlist_id=? ORDER BY t.name COLLATE NOCASE`, [orgId, row.playlist_id]);
    }
    return ctx.ok(res, { campaign: await enrichCampaignMetrics(row), materials, history, authorized_screens: authorizedScreens });
  }

  const playsByFrequency = (campaign) => Number(campaign.sov_percent || 0) > 0 || Number(campaign.insert_every_n || 0) > 0;

  async function hasApprovedMedia(campaignId) {
    return Boolean(await ctx.get(ctx.db, `SELECT m.id FROM ad_campaign_materials m JOIN media_assets ma ON ma.id=m.media_asset_id
      WHERE m.campaign_id=? AND m.status='APPROVED' LIMIT 1`, [campaignId]));
  }

  async function copyApprovedMaterials(source, campaignId, stamp) {
    const materials = await ctx.all(ctx.db, "SELECT * FROM ad_campaign_materials WHERE campaign_id=? AND status='APPROVED' ORDER BY created_at", [source.id]);
    for (const material of materials) {
      await ctx.run(ctx.db, `INSERT INTO ad_campaign_materials(id,organization_id,campaign_id,media_asset_id,title,submitted_by,status,reviewer_user_id,review_note,created_at,updated_at)
        VALUES(?,?,?,?,?,?,'APPROVED',?,?,?,?)`,
      [ctx.id(), source.organization_id, campaignId, material.media_asset_id, material.title, material.submitted_by, material.reviewer_user_id, material.review_note, material.created_at, stamp]);
    }
  }

  async function duplicateAdCampaign(req, res, orgId, campaignId) {
    const user = req.session.user;
    if (!isCommercialManager(user)) return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Somente gestores podem duplicar campanhas.');
    const existing = await ctx.get(ctx.db, 'SELECT * FROM ad_campaigns WHERE id=? AND organization_id=?', [campaignId, orgId]);
    if (!existing) return ctx.fail(res, 404, 'CAMPAIGN_NOT_FOUND', 'Campanha não encontrada.');
    const newId = ctx.id();
    const newName = ctx.clean(req.body?.name, 140) || `${existing.name} (Cópia)`.slice(0, 140);
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(
        ctx.db,
        `INSERT INTO ad_campaigns(id,organization_id,advertiser_profile_id,partner_profile_id,name,commercial_owner,objective,status,start_date,end_date,target_plays,playlist_id,terminal_ids_json,region_label,schedule_json,notes,sov_percent,insert_every_n,auto_pause_on_goal,created_by,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,'DRAFT',?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [newId, orgId, existing.advertiser_profile_id, existing.partner_profile_id, newName, existing.commercial_owner, existing.objective, existing.start_date, existing.end_date, existing.target_plays, existing.playlist_id, existing.terminal_ids_json, existing.region_label, existing.schedule_json, existing.notes, existing.sov_percent, existing.insert_every_n, existing.auto_pause_on_goal, user.id, stamp, stamp]
      );
      await ctx.run(
        ctx.db,
        `INSERT INTO ad_campaign_history(id,organization_id,campaign_id,actor_user_id,actor_name,action,from_status,to_status,note,created_at)
         VALUES(?,?,?,?,?,'CAMPAIGN_DUPLICATED',NULL,'DRAFT',?,?)`,
        [ctx.id(), orgId, newId, user.id, user.name || user.email, `Duplicada a partir de ${existing.name}`, stamp]
      );
      await copyApprovedMaterials(existing, newId, stamp);
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'AD_CAMPAIGN_DUPLICATED', null, { organizationId: orgId, sourceCampaignId: campaignId, campaignId: newId });
    });
    const row = await ctx.get(ctx.db, `SELECT ac.*, adv.display_name AS advertiser_name, par.display_name AS partner_name, p.name AS playlist_name
      FROM ad_campaigns ac LEFT JOIN commercial_profiles adv ON adv.id=ac.advertiser_profile_id LEFT JOIN commercial_profiles par ON par.id=ac.partner_profile_id LEFT JOIN playlists p ON p.id=ac.playlist_id WHERE ac.id=?`, [newId]);
    return ctx.ok(res, { campaign: await enrichCampaignMetrics(row) });
  }

  async function renewAdCampaign(req, res, orgId, campaignId) {
    const user = req.session.user;
    if (!isCommercialManager(user)) return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Somente gestores podem renovar campanhas.');
    const existing = await ctx.get(ctx.db, 'SELECT * FROM ad_campaigns WHERE id=? AND organization_id=?', [campaignId, orgId]);
    if (!existing) return ctx.fail(res, 404, 'CAMPAIGN_NOT_FOUND', 'Campanha não encontrada.');

    const body = req.body || {};
    const baseEnd = existing.end_date ? Date.parse(`${existing.end_date}T00:00:00Z`) : Date.now();
    const defaultStart = new Date((Number.isFinite(baseEnd) ? baseEnd : Date.now()) + 86400_000).toISOString().slice(0, 10);
    const defaultEnd = new Date(Date.parse(`${defaultStart}T00:00:00Z`) + 29 * 86400_000).toISOString().slice(0, 10);
    const startDate = ctx.clean(body.startDate || body.start_date, 10) || defaultStart;
    const endDate = ctx.clean(body.endDate || body.end_date, 10) || defaultEnd;
    if (startDate > endDate) return ctx.fail(res, 400, 'CAMPAIGN_PERIOD_INVALID', 'A data inicial deve ser anterior ou igual à data final.');
    const targetPlays = body.targetPlays !== undefined ? Math.max(0, Math.round(Number(body.targetPlays) || 0)) : Number(existing.target_plays || 0);
    const newName = ctx.clean(body.name, 140) || `${existing.name} (Renovação)`.slice(0, 140);
    const canReuse = body.reuseApprovedMaterials && (!playsByFrequency(existing) || await hasApprovedMedia(campaignId));
    const nextStatus = canReuse ? 'SCHEDULED' : 'AWAITING_MATERIAL';
    const newId = ctx.id();
    const stamp = ctx.nowIso();

    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(
        ctx.db,
        `INSERT INTO ad_campaigns(id,organization_id,advertiser_profile_id,partner_profile_id,name,commercial_owner,objective,status,start_date,end_date,target_plays,playlist_id,terminal_ids_json,region_label,schedule_json,notes,sov_percent,insert_every_n,auto_pause_on_goal,created_by,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [newId, orgId, existing.advertiser_profile_id, existing.partner_profile_id, newName, existing.commercial_owner, existing.objective, nextStatus, startDate, endDate, targetPlays, existing.playlist_id, existing.terminal_ids_json, existing.region_label, existing.schedule_json, existing.notes, existing.sov_percent, existing.insert_every_n, existing.auto_pause_on_goal, user.id, stamp, stamp]
      );
      await ctx.run(
        ctx.db,
        `INSERT INTO ad_campaign_history(id,organization_id,campaign_id,actor_user_id,actor_name,action,from_status,to_status,note,created_at)
         VALUES(?,?,?,?,?,'CAMPAIGN_RENEWED',NULL,?,?,?)`,
        [ctx.id(), orgId, newId, user.id, user.name || user.email, nextStatus, `Renovação de ${existing.name} (${startDate} a ${endDate})`, stamp]
      );
      if (body.reuseApprovedMaterials) await copyApprovedMaterials(existing, newId, stamp);
      await ctx.run(
        ctx.db,
        `INSERT INTO ad_campaign_history(id,organization_id,campaign_id,actor_user_id,actor_name,action,from_status,to_status,note,created_at)
         VALUES(?,?,?,?,?,'CAMPAIGN_RENEWED',?,?,?,?)`,
        [ctx.id(), orgId, campaignId, user.id, user.name || user.email, existing.status, existing.status, `Renovada como ${newName} (${startDate} a ${endDate})`, stamp]
      );
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'AD_CAMPAIGN_RENEWED', null, { organizationId: orgId, sourceCampaignId: campaignId, campaignId: newId, startDate, endDate });
    });

    const row = await ctx.get(ctx.db, `SELECT ac.*, adv.display_name AS advertiser_name, par.display_name AS partner_name, p.name AS playlist_name
      FROM ad_campaigns ac LEFT JOIN commercial_profiles adv ON adv.id=ac.advertiser_profile_id LEFT JOIN commercial_profiles par ON par.id=ac.partner_profile_id LEFT JOIN playlists p ON p.id=ac.playlist_id WHERE ac.id=?`, [newId]);
    return ctx.ok(res, { campaign: await enrichCampaignMetrics(row) });
  }

  async function publishAdCampaignToScreens(req, res, orgId, campaignId) {
    const user = req.session.user;
    if (!isCommercialManager(user)) return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Somente gestores podem publicar campanhas nas telas.');
    const existing = await ctx.get(ctx.db, 'SELECT * FROM ad_campaigns WHERE id=? AND organization_id=?', [campaignId, orgId]);
    if (!existing) return ctx.fail(res, 404, 'CAMPAIGN_NOT_FOUND', 'Campanha não encontrada.');

    const playlistId = ctx.clean(req.body?.playlistId || existing.playlist_id, 100);
    if (!playlistId) return ctx.fail(res, 400, 'CAMPAIGN_PLAYLIST_REQUIRED', 'Vincule uma playlist à campanha antes de publicar nas telas.');
    const playlist = await ctx.get(ctx.db, 'SELECT id, name FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
    if (!playlist) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist vinculada não encontrada nesta empresa.');

    const targetIds = req.body?.terminalIds !== undefined ? safeJsonArray(req.body.terminalIds) : safeJsonArray(existing.terminal_ids_json);
    if (!targetIds.length) return ctx.fail(res, 400, 'CAMPAIGN_SCREENS_REQUIRED', 'Selecione ao menos uma tela ativa para publicar esta campanha.');

    const validTerminals = await ctx.all(ctx.db, `SELECT id, name FROM terminals WHERE organization_id=? AND status='ACTIVE' AND id IN (${targetIds.map(() => '?').join(',')})`, [orgId, ...targetIds]);
    if (!validTerminals.length) return ctx.fail(res, 400, 'CAMPAIGN_NO_ACTIVE_SCREENS', 'Nenhuma das telas selecionadas está ativa nesta empresa.');

    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      for (const term of validTerminals) {
        await ctx.run(ctx.db, 'UPDATE terminal_playlist_assignments SET active=0, unassigned_at=? WHERE terminal_id=? AND organization_id=? AND active=1', [stamp, term.id, orgId]);
        await ctx.run(
          ctx.db,
          'INSERT INTO terminal_playlist_assignments(id,organization_id,terminal_id,playlist_id,assigned_at,assigned_by,active) VALUES(?,?,?,?,?,?,1)',
          [ctx.id(), orgId, term.id, playlistId, stamp, user.id]
        );
      }
      await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1, updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
      await ctx.run(
        ctx.db,
        "UPDATE ad_campaigns SET playlist_id=?, terminal_ids_json=?, status='ACTIVE', updated_at=? WHERE id=? AND organization_id=?",
        [playlistId, JSON.stringify(validTerminals.map((t) => t.id)), stamp, campaignId, orgId]
      );
      await ctx.run(
        ctx.db,
        `INSERT INTO ad_campaign_history(id,organization_id,campaign_id,actor_user_id,actor_name,action,from_status,to_status,note,created_at)
         VALUES(?,?,?,?,?,'CAMPAIGN_PUBLISHED',?,'ACTIVE',?,?)`,
        [ctx.id(), orgId, campaignId, user.id, user.name || user.email, existing.status, `Playlist "${playlist.name}" publicada em ${validTerminals.length} tela(s) ativa(s).`, stamp]
      );
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'AD_CAMPAIGN_PUBLISHED', null, {
        organizationId: orgId, campaignId, playlistId, terminalIds: validTerminals.map((t) => t.id)
      });
    });

    const row = await ctx.get(ctx.db, `SELECT ac.*, adv.display_name AS advertiser_name, par.display_name AS partner_name, p.name AS playlist_name
      FROM ad_campaigns ac LEFT JOIN commercial_profiles adv ON adv.id=ac.advertiser_profile_id LEFT JOIN commercial_profiles par ON par.id=ac.partner_profile_id LEFT JOIN playlists p ON p.id=ac.playlist_id WHERE ac.id=?`, [campaignId]);
    return ctx.ok(res, { published: true, campaign: await enrichCampaignMetrics(row), assigned_terminals: validTerminals });
  }

  async function listCommercialNotifications(req, res, orgId) {
    const user = req.session.user;
    const rows = await ctx.all(ctx.db, `SELECT ac.*,
      adv.display_name AS advertiser_name,
      par.display_name AS partner_name,
      p.name AS playlist_name,
      (SELECT COUNT(*) FROM ad_campaign_materials m WHERE m.campaign_id=ac.id AND m.status='PENDING_REVIEW') AS pending_materials,
      (SELECT COUNT(*) FROM ad_campaign_materials m WHERE m.campaign_id=ac.id AND m.status='APPROVED') AS approved_materials
      FROM ad_campaigns ac
      LEFT JOIN commercial_profiles adv ON adv.id=ac.advertiser_profile_id
      LEFT JOIN commercial_profiles par ON par.id=ac.partner_profile_id
      LEFT JOIN playlists p ON p.id=ac.playlist_id
      WHERE ac.organization_id=? ORDER BY ac.updated_at DESC`, [orgId]);

    const visibleCampaigns = [];
    const visibleIds = [];
    for (const row of rows) {
      if (await campaignVisibleToUser(user, orgId, row)) {
        visibleCampaigns.push(await enrichCampaignMetrics(row));
        visibleIds.push(row.id);
      }
    }

    const alerts = [];
    for (const c of visibleCampaigns) {
      if (c.attention_flags.includes('UNDER_DELIVERING')) {
        alerts.push({ id: `alert-pace-${c.id}`, severity: 'warn', kind: 'UNDER_DELIVERING', campaign_id: c.id, campaign_name: c.name, message: `Ritmo abaixo da meta (${c.attainment_pct || 0}% atingido vs ${c.expected_pace_pct}% do período).`, created_at: c.updated_at });
      }
      if (c.attention_flags.includes('EXPIRED_ACTIVE')) {
        alerts.push({ id: `alert-exp-${c.id}`, severity: 'danger', kind: 'EXPIRED_ACTIVE', campaign_id: c.id, campaign_name: c.name, message: `Campanha ativa com vigência encerrada em ${c.end_date}.`, created_at: c.updated_at });
      } else if (c.attention_flags.includes('EXPIRING_SOON')) {
        alerts.push({ id: `alert-soon-${c.id}`, severity: 'warn', kind: 'EXPIRING_SOON', campaign_id: c.id, campaign_name: c.name, message: `Vigência encerra em ${c.days_remaining} dia(s) (${c.end_date}).`, created_at: c.updated_at });
      }
      if (c.attention_flags.includes('PENDING_APPROVAL')) {
        alerts.push({ id: `alert-mat-${c.id}`, severity: 'info', kind: 'PENDING_APPROVAL', campaign_id: c.id, campaign_name: c.name, message: `${c.pending_materials} material(is) aguardando revisão editorial.`, created_at: c.updated_at });
      }
    }

    let events = [];
    if (visibleIds.length) {
      events = await ctx.all(ctx.db, `SELECT h.*, ac.name AS campaign_name
        FROM ad_campaign_history h
        JOIN ad_campaigns ac ON ac.id=h.campaign_id
        WHERE h.organization_id=? AND h.campaign_id IN (${visibleIds.map(() => '?').join(',')})
        ORDER BY h.created_at DESC LIMIT 20`, [orgId, ...visibleIds]);
    }
    return ctx.ok(res, { alerts, events, unread_count: alerts.length });
  }

  async function partnerCommercialSummary(req, res, orgId) {
    const user = req.session.user;
    const role = commercialAccessRole(user);
    if (role === 'ADVERTISER') return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Resumo de credenciado não disponível para anunciante.');
    const partnerId = role === 'PARTNER' ? user.commercialProfile.id : (ctx.clean(req.query.partnerId, 100) || null);

    const advClauses = ["organization_id=?", "profile_type='ADVERTISER'"];
    const advParams = [orgId];
    if (partnerId) { advClauses.push('parent_partner_id=?'); advParams.push(partnerId); }
    const advertisers = await ctx.all(ctx.db, `SELECT id, display_name, status FROM commercial_profiles WHERE ${advClauses.join(' AND ')}`, advParams);

    const campRows = await ctx.all(ctx.db, `SELECT ac.*, adv.display_name AS advertiser_name, par.display_name AS partner_name, p.name AS playlist_name,
      (SELECT COUNT(*) FROM ad_campaign_materials m WHERE m.campaign_id=ac.id AND m.status='PENDING_REVIEW') AS pending_materials,
      (SELECT COUNT(*) FROM ad_campaign_materials m WHERE m.campaign_id=ac.id AND m.status='APPROVED') AS approved_materials
      FROM ad_campaigns ac
      LEFT JOIN commercial_profiles adv ON adv.id=ac.advertiser_profile_id
      LEFT JOIN commercial_profiles par ON par.id=ac.partner_profile_id
      LEFT JOIN playlists p ON p.id=ac.playlist_id
      WHERE ac.organization_id=?`, [orgId]);
    const campaigns = [];
    for (const r of campRows) {
      if (partnerId) {
        if (r.partner_profile_id !== partnerId && !advertisers.some((a) => a.id === r.advertiser_profile_id)) continue;
      } else if (!(await campaignVisibleToUser(user, orgId, r))) continue;
      campaigns.push(await enrichCampaignMetrics(r));
    }

    const scopeScreens = role === 'PARTNER' ? new Set(user.commercialProfile.scopeTerminalIds || []) : null;
    const allTerms = await ctx.all(ctx.db, `SELECT t.id, t.name, t.location_label, t.status, d.last_seen_at,
      CASE WHEN d.last_seen_at IS NOT NULL AND datetime(d.last_seen_at) >= datetime('now','-3 minutes') THEN 'ONLINE' ELSE 'OFFLINE' END AS connection_status
      FROM terminals t LEFT JOIN devices d ON d.terminal_id=t.id WHERE t.organization_id=? AND t.status='ACTIVE'`, [orgId]);
    const scopedTerms = scopeScreens ? allTerms.filter((t) => scopeScreens.has(t.id)) : allTerms;
    const onlineScreens = scopedTerms.filter((t) => t.connection_status === 'ONLINE').length;

    return ctx.ok(res, {
      partner_type: role === 'PARTNER' ? user.commercialProfile.partnerType : null,
      kpis: {
        linked_advertisers: advertisers.length,
        active_advertisers: advertisers.filter((a) => a.status === 'ACTIVE').length,
        total_campaigns: campaigns.length,
        active_campaigns: campaigns.filter((c) => c.status === 'ACTIVE').length,
        needs_attention_campaigns: campaigns.filter((c) => c.needs_attention).length,
        total_target_plays: campaigns.reduce((a, c) => a + Number(c.target_plays || 0), 0),
        total_reported_plays: campaigns.reduce((a, c) => a + Number(c.reported_plays || 0), 0),
        authorized_screens: scopedTerms.length,
        online_screens: onlineScreens,
        offline_screens: Math.max(0, scopedTerms.length - onlineScreens)
      },
      screens: scopedTerms
    });
  }

  async function submitCampaignMaterial(req, res, orgId, campaignId) {
    const user = req.session.user;
    const campaign = await ctx.get(ctx.db, 'SELECT * FROM ad_campaigns WHERE id=? AND organization_id=?', [campaignId, orgId]);
    if (!campaign || !(await campaignVisibleToUser(user, orgId, campaign))) {
      return ctx.fail(res, 404, 'CAMPAIGN_NOT_FOUND', 'Campanha não encontrada.');
    }
    if (commercialAccessRole(user) === 'ADVERTISER' && !user.commercialProfile?.permissions?.submitMaterial) {
      return ctx.fail(res, 403, 'MATERIAL_SUBMIT_FORBIDDEN', 'Sem permissão para enviar material.');
    }
    const mediaAssetId = ctx.clean(req.body?.mediaAssetId || req.body?.media_asset_id, 100) || null;
    if (mediaAssetId) {
      const asset = await ctx.get(ctx.db, 'SELECT id FROM media_assets WHERE id=? AND organization_id=?', [mediaAssetId, orgId]);
      if (!asset) return ctx.fail(res, 400, 'MEDIA_NOT_FOUND', 'Mídia não encontrada nesta empresa.');
    }
    const title = ctx.clean(req.body?.title, 140) || 'Material publicitário enviado';
    const note = ctx.clean(req.body?.note, 300) || null;
    const materialId = ctx.id();
    const stamp = ctx.nowIso();

    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(
        ctx.db,
        `INSERT INTO ad_campaign_materials(id,organization_id,campaign_id,media_asset_id,title,submitted_by,status,review_note,created_at,updated_at)
         VALUES(?,?,?,?,?,?,'PENDING_REVIEW',?,?,?)`,
        [materialId, orgId, campaignId, mediaAssetId, title, user.id, note, stamp, stamp]
      );
      if (campaign.status === 'AWAITING_MATERIAL' || campaign.status === 'DRAFT') {
        await ctx.run(ctx.db, "UPDATE ad_campaigns SET status='AWAITING_APPROVAL', updated_at=? WHERE id=? AND organization_id=?", [stamp, campaignId, orgId]);
      }
      await ctx.run(
        ctx.db,
        `INSERT INTO ad_campaign_history(id,organization_id,campaign_id,actor_user_id,actor_name,action,from_status,to_status,note,created_at)
         VALUES(?,?,?,?,?,'MATERIAL_SUBMITTED',?,?,?,?)`,
        [ctx.id(), orgId, campaignId, user.id, user.name || user.email, campaign.status, (campaign.status === 'AWAITING_MATERIAL' || campaign.status === 'DRAFT') ? 'AWAITING_APPROVAL' : campaign.status, `${title}${note ? ` — ${note}` : ''}`, stamp]
      );
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'AD_MATERIAL_SUBMITTED', null, { organizationId: orgId, campaignId, materialId });
    });
    const material = await ctx.get(ctx.db, 'SELECT * FROM ad_campaign_materials WHERE id=?', [materialId]);
    return ctx.ok(res, { material });
  }

  async function reviewCampaignMaterial(req, res, orgId, campaignId, materialId) {
    const user = req.session.user;
    if (!isCommercialManager(user)) return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Somente gestores podem aprovar ou solicitar ajustes de material.');
    const material = await ctx.get(ctx.db, 'SELECT * FROM ad_campaign_materials WHERE id=? AND campaign_id=? AND organization_id=?', [materialId, campaignId, orgId]);
    if (!material) return ctx.fail(res, 404, 'MATERIAL_NOT_FOUND', 'Material não encontrado.');
    const decision = ctx.clean(req.body?.status, 30).toUpperCase();
    if (!['APPROVED', 'CHANGES_REQUESTED', 'REJECTED'].includes(decision)) {
      return ctx.fail(res, 400, 'MATERIAL_DECISION_INVALID', 'Decisão inválida. Use APPROVED, CHANGES_REQUESTED ou REJECTED.');
    }
    const reviewNote = ctx.clean(req.body?.reviewNote || req.body?.review_note, 300) || null;
    const campaign = await ctx.get(ctx.db, 'SELECT * FROM ad_campaigns WHERE id=? AND organization_id=?', [campaignId, orgId]);
    const chosenMedia = ctx.clean(req.body?.mediaAssetId || req.body?.media_asset_id, 100) || null;
    if (chosenMedia && !(await ctx.get(ctx.db, 'SELECT id FROM media_assets WHERE id=? AND organization_id=?', [chosenMedia, orgId]))) {
      return ctx.fail(res, 400, 'MEDIA_NOT_FOUND', 'Mídia não encontrada nesta empresa.');
    }
    const mediaAssetId = chosenMedia || material.media_asset_id;
    if (decision === 'APPROVED' && playsByFrequency(campaign) && !mediaAssetId) {
      return ctx.fail(res, 400, 'MATERIAL_MEDIA_REQUIRED', 'Escolha o arquivo da biblioteca que vai tocar nas telas.');
    }
    const stamp = ctx.nowIso();
    const nextCampStatus = decision === 'APPROVED' && campaign.status === 'AWAITING_APPROVAL'
      ? 'SCHEDULED'
      : (decision === 'CHANGES_REQUESTED' && campaign.status === 'AWAITING_APPROVAL' ? 'AWAITING_MATERIAL' : campaign.status);

    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(
        ctx.db,
        'UPDATE ad_campaign_materials SET status=?, media_asset_id=?, reviewer_user_id=?, review_note=?, updated_at=? WHERE id=? AND organization_id=?',
        [decision, mediaAssetId, user.id, reviewNote, stamp, materialId, orgId]
      );
      if (nextCampStatus !== campaign.status) {
        await ctx.run(ctx.db, 'UPDATE ad_campaigns SET status=?, updated_at=? WHERE id=? AND organization_id=?', [nextCampStatus, stamp, campaignId, orgId]);
      }
      await ctx.run(
        ctx.db,
        `INSERT INTO ad_campaign_history(id,organization_id,campaign_id,actor_user_id,actor_name,action,from_status,to_status,note,created_at)
         VALUES(?,?,?,?,?,'MATERIAL_REVIEWED',?,?,?,?)`,
        [ctx.id(), orgId, campaignId, user.id, user.name || user.email, campaign.status, nextCampStatus, `${decision}${reviewNote ? `: ${reviewNote}` : ''}`, stamp]
      );
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'AD_MATERIAL_REVIEWED', null, { organizationId: orgId, campaignId, materialId, decision });
    });
    const updated = await ctx.get(ctx.db, 'SELECT * FROM ad_campaign_materials WHERE id=?', [materialId]);
    return ctx.ok(res, { material: updated, campaign_status: nextCampStatus });
  }

  async function requestCampaignChange(req, res, orgId, campaignId) {
    const user = req.session.user;
    const campaign = await ctx.get(ctx.db, 'SELECT * FROM ad_campaigns WHERE id=? AND organization_id=?', [campaignId, orgId]);
    if (!campaign || !(await campaignVisibleToUser(user, orgId, campaign))) {
      return ctx.fail(res, 404, 'CAMPAIGN_NOT_FOUND', 'Campanha não encontrada.');
    }
    const note = ctx.clean(req.body?.note, 400);
    if (!note) return ctx.fail(res, 400, 'CHANGE_NOTE_REQUIRED', 'Descreva a alteração solicitada.');
    const stamp = ctx.nowIso();
    await ctx.run(
      ctx.db,
      `INSERT INTO ad_campaign_history(id,organization_id,campaign_id,actor_user_id,actor_name,action,from_status,to_status,note,created_at)
       VALUES(?,?,?,?,?,'CHANGE_REQUESTED',?,?,?,?)`,
      [ctx.id(), orgId, campaignId, user.id, user.name || user.email, campaign.status, campaign.status, note, stamp]
    );
    return ctx.ok(res, { recorded: true });
  }

  async function adInventoryOverview(req, res, orgId) {
    const user = req.session.user;
    const role = commercialAccessRole(user);
    if (role === 'ADVERTISER') return ctx.fail(res, 403, 'INVENTORY_FORBIDDEN', 'Inventário comercial não disponível para perfil anunciante.');

    const today = new Date().toISOString().slice(0, 10);
    const in30 = new Date(Date.now() + 29 * 86400_000).toISOString().slice(0, 10);
    const from = ctx.clean(req.query.from, 10) || today;
    const to = ctx.clean(req.query.to, 10) || in30;
    const slotSeconds = Math.max(5, Math.min(300, Math.round(Number(req.query.slotSeconds || 15) || 15)));
    const operatingHoursPerDay = Math.max(1, Math.min(24, Number(req.query.operatingHoursPerDay || 14) || 14));
    const regionFilter = ctx.clean(req.query.region, 80).toLowerCase();

    const capacity = await ctx.advertisingCapacityForOrganization(orgId, { from, to, slotSeconds, terminalId: req.query.terminalId });
    const termDetails = await ctx.all(ctx.db, `SELECT t.id, t.location_label, t.latitude, t.longitude,
      (SELECT COALESCE(SUM(CASE WHEN pi.duration_seconds > 0 THEN pi.duration_seconds ELSE COALESCE(ma.duration, 10) END), 0)
       FROM terminal_playlist_assignments tpa JOIN playlist_items pi ON pi.playlist_id=tpa.playlist_id JOIN media_assets ma ON ma.id=pi.media_asset_id
       WHERE tpa.terminal_id=t.id AND tpa.active=1) AS playlist_duration_seconds
      FROM terminals t WHERE t.organization_id=?`, [orgId]);
    const detailById = new Map(termDetails.map((r) => [r.id, r]));

    const activeCampaigns = await ctx.all(ctx.db, `SELECT id, name, status, start_date, end_date, target_plays, terminal_ids_json, region_label
      FROM ad_campaigns WHERE organization_id=? AND status IN ('ACTIVE','SCHEDULED')`, [orgId]);
    const overlappingCampaigns = activeCampaigns.filter((c) => (!c.end_date || c.end_date >= from) && (!c.start_date || c.start_date <= to));

    const fromIso = ctx.reportBoundary(from);
    const toIso = ctx.reportBoundary(to, true);
    const playRows = await ctx.all(ctx.db, `SELECT terminal_id, COUNT(*) AS plays FROM playback_events
      WHERE organization_id=? AND played_at>=? AND played_at<=? GROUP BY terminal_id`, [orgId, fromIso, toIso]);
    const playsByTerminal = new Map(playRows.map((r) => [r.terminal_id, Number(r.plays || 0)]));

    const partnerScope = role === 'PARTNER' ? new Set(user.commercialProfile.scopeTerminalIds || []) : null;
    const screens = [];
    for (const sc of capacity.screens || []) {
      if (partnerScope && !partnerScope.has(sc.terminal_id)) continue;
      const extra = detailById.get(sc.terminal_id) || {};
      const locationLabel = extra.location_label || '';
      if (regionFilter && !locationLabel.toLowerCase().includes(regionFilter) && !sc.terminal_name.toLowerCase().includes(regionFilter)) continue;

      const theoretical24h = Number(sc.estimated_slots || 0);
      const operatingSlots = Math.floor(theoretical24h * (operatingHoursPerDay / 24));
      let committed = 0;
      let campaignsOnScreen = 0;
      const windowStartMs = Date.parse(`${from}T00:00:00Z`);
      const windowEndMs = Date.parse(`${to}T00:00:00Z`);
      for (const camp of overlappingCampaigns) {
        const targets = safeJsonArray(camp.terminal_ids_json);
        if (!targets.length || targets.includes(sc.terminal_id)) {
          campaignsOnScreen += 1;
          const denom = targets.length || Math.max(1, capacity.screens.length);
          let ratio = 1;
          if (camp.start_date && camp.end_date && Number.isFinite(windowStartMs) && Number.isFinite(windowEndMs)) {
            const cStart = Date.parse(`${camp.start_date}T00:00:00Z`);
            const cEnd = Date.parse(`${camp.end_date}T00:00:00Z`);
            if (Number.isFinite(cStart) && Number.isFinite(cEnd) && cEnd >= cStart) {
              const campDays = Math.max(1, Math.round((cEnd - cStart) / 86400_000) + 1);
              const ovStart = Math.max(cStart, windowStartMs);
              const ovEnd = Math.min(cEnd, windowEndMs);
              const overlapDays = ovEnd >= ovStart ? Math.round((ovEnd - ovStart) / 86400_000) + 1 : 0;
              ratio = Math.min(1, overlapDays / campDays);
            }
          }
          committed += Math.round((Number(camp.target_plays || 0) * ratio) / denom);
        }
      }
      const remaining = Math.max(0, operatingSlots - committed);
      const reportedPlays = playsByTerminal.get(sc.terminal_id) || 0;
      screens.push({
        ...sc,
        location_label: locationLabel,
        latitude: extra.latitude ?? null,
        longitude: extra.longitude ?? null,
        playlist_duration_seconds: Math.round(Number(extra.playlist_duration_seconds || 0)),
        estimated_slots_24h: theoretical24h,
        estimated_slots_operating: operatingSlots,
        committed_target_plays: committed,
        remaining_available_slots: remaining,
        occupancy_pct: operatingSlots > 0 ? Math.min(100, Math.round((committed / operatingSlots) * 1000) / 10) : 0,
        active_campaigns_count: campaignsOnScreen,
        reported_plays_in_period: reportedPlays
      });
    }

    const totalOperating = screens.reduce((acc, s) => acc + s.estimated_slots_operating, 0);
    const totalCommitted = screens.reduce((acc, s) => acc + s.committed_target_plays, 0);
    const totalReported = screens.reduce((acc, s) => acc + s.reported_plays_in_period, 0);

    // Calendário diário de disponibilidade publicitária (limitado a 62 dias por consulta)
    const dailyPlaysRows = await ctx.all(ctx.db, `SELECT DATE(datetime(played_at, '-3 hours')) AS day, COUNT(*) AS plays
      FROM playback_events WHERE organization_id=? AND played_at>=? AND played_at<=?
      GROUP BY DATE(datetime(played_at, '-3 hours'))`, [orgId, fromIso, toIso]);
    const dailyPlaysMap = new Map(dailyPlaysRows.map((r) => [r.day, Number(r.plays || 0)]));

    const dailyAvailability = [];
    const startMs = Date.parse(`${from}T00:00:00Z`);
    const endMs = Date.parse(`${to}T00:00:00Z`);
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
      const totalDays = Math.min(62, Math.max(1, Math.round((endMs - startMs) / 86400_000) + 1));
      const perScreenPerDay = Math.floor((operatingHoursPerDay * 3600) / slotSeconds);
      const networkCapacityPerDay = perScreenPerDay * screens.length;
      const screenIdSet = new Set(screens.map((s) => s.terminal_id));
      for (let i = 0; i < totalDays; i += 1) {
        const dayStr = new Date(startMs + i * 86400_000).toISOString().slice(0, 10);
        let dayCommitted = 0;
        let dayCampaigns = 0;
        for (const camp of overlappingCampaigns) {
          if (camp.start_date && camp.start_date > dayStr) continue;
          if (camp.end_date && camp.end_date < dayStr) continue;
          const targets = safeJsonArray(camp.terminal_ids_json);
          const matchedScreens = targets.length ? targets.filter((id) => screenIdSet.has(id)).length : screens.length;
          if (!matchedScreens) continue;
          dayCampaigns += 1;
          const cStart = camp.start_date ? Date.parse(`${camp.start_date}T00:00:00Z`) : startMs;
          const cEnd = camp.end_date ? Date.parse(`${camp.end_date}T00:00:00Z`) : endMs;
          const cDays = Math.max(1, Math.round((cEnd - cStart) / 86400_000) + 1);
          const share = targets.length ? matchedScreens / targets.length : 1;
          dayCommitted += Math.round((Number(camp.target_plays || 0) * share) / cDays);
        }
        const dayRemaining = Math.max(0, networkCapacityPerDay - dayCommitted);
        dailyAvailability.push({
          date: dayStr,
          estimated_slots_operating: networkCapacityPerDay,
          committed_target_plays: dayCommitted,
          remaining_available_slots: dayRemaining,
          occupancy_pct: networkCapacityPerDay > 0 ? Math.min(100, Math.round((dayCommitted / networkCapacityPerDay) * 1000) / 10) : 0,
          active_campaigns_count: dayCampaigns,
          reported_plays: dailyPlaysMap.get(dayStr) || 0
        });
      }
    }

    // Resumo por região/localização
    const regionMap = new Map();
    for (const sc of screens) {
      const reg = (sc.location_label || '').trim() || 'Sem localização';
      if (!regionMap.has(reg)) regionMap.set(reg, { region: reg, screens_count: 0, estimated_slots_operating: 0, committed_target_plays: 0, reported_plays: 0 });
      const entry = regionMap.get(reg);
      entry.screens_count += 1;
      entry.estimated_slots_operating += sc.estimated_slots_operating;
      entry.committed_target_plays += sc.committed_target_plays;
      entry.reported_plays += sc.reported_plays_in_period;
    }
    const regions = [...regionMap.values()].map((r) => ({
      ...r,
      remaining_available_slots: Math.max(0, r.estimated_slots_operating - r.committed_target_plays),
      occupancy_pct: r.estimated_slots_operating > 0 ? Math.min(100, Math.round((r.committed_target_plays / r.estimated_slots_operating) * 1000) / 10) : 0
    })).sort((a, b) => b.estimated_slots_operating - a.estimated_slots_operating);

    // Resumo semanal (Inventário V3)
    const weeklyAvailability = [];
    for (let i = 0; i < dailyAvailability.length; i += 7) {
      const slice = dailyAvailability.slice(i, i + 7);
      if (!slice.length) continue;
      const wCap = slice.reduce((a, d) => a + d.estimated_slots_operating, 0);
      const wCom = slice.reduce((a, d) => a + d.committed_target_plays, 0);
      const wRep = slice.reduce((a, d) => a + d.reported_plays, 0);
      weeklyAvailability.push({
        week_start: slice[0].date,
        week_end: slice[slice.length - 1].date,
        days: slice.length,
        estimated_slots_operating: wCap,
        committed_target_plays: wCom,
        remaining_available_slots: Math.max(0, wCap - wCom),
        occupancy_pct: wCap > 0 ? Math.min(100, Math.round((wCom / wCap) * 1000) / 10) : 0,
        reported_plays: wRep
      });
    }

    // Alertas de sobreposição e sobreocupação + comparativo entre campanhas (Inventário V3)
    const overbookingAlerts = [];
    for (const sc of screens) {
      if (sc.committed_target_plays > sc.estimated_slots_operating && sc.estimated_slots_operating > 0) {
        overbookingAlerts.push({ kind: 'OVERBOOKED_SCREEN', severity: 'danger', label: sc.terminal_name, message: `Reservas (${sc.committed_target_plays}) excedem a capacidade operacional estimada (${sc.estimated_slots_operating}).` });
      } else if (sc.active_campaigns_count >= 2) {
        overbookingAlerts.push({ kind: 'CAMPAIGN_OVERLAP', severity: 'warn', label: sc.terminal_name, message: `${sc.active_campaigns_count} campanhas concorrendo no mesmo período (ocupação estimada ${sc.occupancy_pct}%).` });
      }
    }
    const campaignsComparison = overlappingCampaigns.map((c) => {
      const targets = safeJsonArray(c.terminal_ids_json);
      const sharePct = totalOperating > 0 ? Math.round((Number(c.target_plays || 0) / totalOperating) * 1000) / 10 : 0;
      return {
        id: c.id,
        name: c.name,
        status: c.status,
        start_date: c.start_date || null,
        end_date: c.end_date || null,
        target_plays: Number(c.target_plays || 0),
        screens_targeted: targets.length || screens.length,
        capacity_share_pct: sharePct,
        region_label: c.region_label || '—'
      };
    });

    return ctx.ok(res, {
      period: { from, to, slot_seconds: slotSeconds, operating_hours_per_day: operatingHoursPerDay },
      methodology: 'Capacidade estimada com base em licenças ativas e horas operacionais informadas; reservas comerciais refletem target_plays de campanhas ativas/agendadas; exibições reais refletem eventos reportados pelos Players. Estimativas não constituem garantia de veiculação nem comprovação de audiência.',
      summary: {
        screens_count: screens.length,
        active_campaigns: overlappingCampaigns.length,
        estimated_slots_operating: totalOperating,
        committed_target_plays: totalCommitted,
        remaining_available_slots: Math.max(0, totalOperating - totalCommitted),
        occupancy_pct: totalOperating > 0 ? Math.min(100, Math.round((totalCommitted / totalOperating) * 1000) / 10) : 0,
        reported_plays_in_period: totalReported,
        overbooking_count: overbookingAlerts.length
      },
      screens,
      daily_availability: dailyAvailability,
      weekly_availability: weeklyAvailability,
      regions,
      venues: regions,
      overbooking_alerts: overbookingAlerts,
      campaigns_comparison: campaignsComparison
    });
  }

  async function buildCampaignPopReport(orgId, campaignId) {
    const row = await ctx.get(ctx.db, `SELECT ac.*, adv.display_name AS advertiser_name, par.display_name AS partner_name, p.name AS playlist_name, o.name AS organization_name
      FROM ad_campaigns ac
      LEFT JOIN commercial_profiles adv ON adv.id=ac.advertiser_profile_id
      LEFT JOIN commercial_profiles par ON par.id=ac.partner_profile_id
      LEFT JOIN playlists p ON p.id=ac.playlist_id
      LEFT JOIN organizations o ON o.id=ac.organization_id
      WHERE ac.id=? ${orgId ? 'AND ac.organization_id=?' : ''}`, orgId ? [campaignId, orgId] : [campaignId]);
    if (!row) return null;
    const enriched = await enrichCampaignMetrics(row);
    const fromIso = row.start_date ? ctx.reportBoundary(row.start_date) : null;
    const toIso = row.end_date ? ctx.reportBoundary(row.end_date, true) : null;
    const baseClauses = ['pe.organization_id=?'];
    const baseParams = [row.organization_id];
    if (fromIso) { baseClauses.push('pe.played_at>=?'); baseParams.push(fromIso); }
    if (toIso) { baseClauses.push('pe.played_at<=?'); baseParams.push(toIso); }

    const scope = await campaignPlaysScope(ctx.db, row);
    const whereSql = [...baseClauses, scope.where].join(' AND ');
    const whereParams = [...baseParams, ...scope.params];
    const [byScreen, byDay, byCreative] = await Promise.all([
      ctx.all(ctx.db, `SELECT pe.terminal_id, COALESCE(t.name, pe.terminal_id) AS terminal_name, COALESCE(t.location_label, '') AS location_label,
        COUNT(*) AS plays, COALESCE(SUM(CASE WHEN pe.duration_seconds > 0 THEN pe.duration_seconds ELSE 0 END), 0) AS duration_seconds,
        MIN(pe.played_at) AS first_played_at, MAX(pe.played_at) AS last_played_at
        FROM playback_events pe LEFT JOIN terminals t ON t.id=pe.terminal_id
        WHERE ${whereSql} GROUP BY pe.terminal_id ORDER BY plays DESC LIMIT 100`, whereParams),
      ctx.all(ctx.db, `SELECT DATE(datetime(pe.played_at, '-3 hours')) AS day, COUNT(*) AS plays,
        COALESCE(SUM(CASE WHEN pe.duration_seconds > 0 THEN pe.duration_seconds ELSE 0 END), 0) AS duration_seconds
        FROM playback_events pe WHERE ${whereSql} GROUP BY day ORDER BY day ASC LIMIT 120`, whereParams),
      ctx.all(ctx.db, `SELECT pe.media_asset_id, COALESCE(ma.original_filename, pe.media_original_filename, pe.media_asset_id) AS name,
        COALESCE(ma.media_type, pe.media_type, 'IMAGE') AS media_type, COUNT(*) AS plays
        FROM playback_events pe LEFT JOIN media_assets ma ON ma.id=pe.media_asset_id
        WHERE ${whereSql} GROUP BY pe.media_asset_id ORDER BY plays DESC LIMIT 50`, whereParams)
    ]);

    const generatedAt = ctx.nowIso();
    const canonicalPayload = {
      campaign_id: enriched.id,
      campaign_name: enriched.name,
      organization_name: row.organization_name || 'TecPlay',
      advertiser_name: enriched.advertiser_name || 'Anunciante',
      status: enriched.status,
      period: { start_date: enriched.start_date, end_date: enriched.end_date },
      sov_percent: enriched.sov_percent,
      target_plays: enriched.target_plays,
      reported_plays: enriched.reported_plays,
      attainment_pct: enriched.attainment_pct,
      reported_duration_seconds: enriched.reported_duration_seconds,
      active_screens_reporting: enriched.active_screens_reporting,
      measurement_mode: scope.params.length === 1 ? 'CAMPAIGN_ID_AUDITED' : 'CAMPAIGN_ID_AND_APPROVED_MEDIA',
      by_screen: byScreen,
      by_day: byDay,
      by_creative: byCreative
    };
    const integritySha256 = ctx.crypto.createHash('sha256').update(JSON.stringify(canonicalPayload)).digest('hex');
    return {
      ...canonicalPayload,
      generated_at: generatedAt,
      integrity_sha256: integritySha256,
      methodology: 'Comprovante de Exibição (Proof-of-Play) gerado a partir de eventos concluídos reportados pelo Player Android com deduplicação por client_event_id.'
    };
  }

  async function getCampaignPopReport(req, res, orgId, campaignId) {
    const existing = await ctx.get(ctx.db, 'SELECT * FROM ad_campaigns WHERE id=? AND organization_id=?', [campaignId, orgId]);
    if (!existing) return ctx.fail(res, 404, 'CAMPAIGN_NOT_FOUND', 'Campanha não encontrada.');
    if (!(await campaignVisibleToUser(req.session.user, orgId, existing))) return ctx.fail(res, 403, 'CAMPAIGN_FORBIDDEN', 'Sem acesso a esta campanha.');
    const report = await buildCampaignPopReport(orgId, campaignId);
    return ctx.ok(res, { report });
  }

  async function manageCampaignPopLink(req, res, orgId, campaignId) {
    const user = req.session.user;
    if (!isCommercialManager(user)) return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Somente gestores podem gerar ou revogar links de Prova de Exibição.');
    const existing = await ctx.get(ctx.db, 'SELECT * FROM ad_campaigns WHERE id=? AND organization_id=?', [campaignId, orgId]);
    if (!existing) return ctx.fail(res, 404, 'CAMPAIGN_NOT_FOUND', 'Campanha não encontrada.');
    const revoke = req.body?.revoke === true;
    const stamp = ctx.nowIso();
    if (revoke) {
      await ctx.run(ctx.db, 'UPDATE ad_campaigns SET pop_share_token=NULL, pop_share_enabled=0, updated_at=? WHERE id=? AND organization_id=?', [stamp, campaignId, orgId]);
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'AD_CAMPAIGN_POP_LINK_REVOKED', null, { organizationId: orgId, campaignId });
      return ctx.ok(res, { enabled: false, token: null, public_url: null, api_url: null });
    }
    const token = ctx.crypto.randomBytes(24).toString('hex');
    await ctx.run(ctx.db, 'UPDATE ad_campaigns SET pop_share_token=?, pop_share_enabled=1, updated_at=? WHERE id=? AND organization_id=?', [token, stamp, campaignId, orgId]);
    await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'AD_CAMPAIGN_POP_LINK_GENERATED', null, { organizationId: orgId, campaignId });
    return ctx.ok(res, { enabled: true, token, public_url: `/pop/${token}`, api_url: `/api/public/pop/${token}` });
  }

  // Links públicos valem enquanto a empresa e o anunciante estiverem ativos.
  async function sharedCampaign(token) {
    const camp = await ctx.get(ctx.db, `SELECT ac.id, ac.organization_id FROM ad_campaigns ac
      LEFT JOIN commercial_profiles adv ON adv.id=ac.advertiser_profile_id
      WHERE ac.pop_share_token=? AND ac.pop_share_enabled=1 AND (adv.id IS NULL OR adv.status='ACTIVE')`, [token]);
    return camp && !(await ctx.isSuspendedOrganizationAccess(ctx.db, camp.organization_id)) ? camp : null;
  }

  async function sharedAdvertiser(token) {
    const profile = await ctx.get(ctx.db, "SELECT id, organization_id FROM commercial_profiles WHERE portal_share_token=? AND portal_share_enabled=1 AND profile_type='ADVERTISER' AND status='ACTIVE'", [token]);
    return profile && !(await ctx.isSuspendedOrganizationAccess(ctx.db, profile.organization_id)) ? profile : null;
  }

  async function publicCampaignPopJson(req, res) {
    const token = ctx.clean(req.params.token, 120);
    if (!/^[a-f0-9]{32,96}$/i.test(token)) return ctx.fail(res, 404, 'POP_LINK_NOT_FOUND', 'Comprovante de exibição não encontrado ou revogado.');
    const camp = await sharedCampaign(token);
    if (!camp) return ctx.fail(res, 404, 'POP_LINK_NOT_FOUND', 'Comprovante de exibição não encontrado ou revogado.');
    const report = await buildCampaignPopReport(camp.organization_id, camp.id);
    if (!report) return ctx.fail(res, 404, 'POP_LINK_NOT_FOUND', 'Comprovante não encontrado.');
    res.set('Cache-Control', 'no-store');
    return ctx.ok(res, { report });
  }

  async function publicCampaignPopHtml(req, res) {
    const token = ctx.clean(req.params.token, 120);
    const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    if (!/^[a-f0-9]{32,96}$/i.test(token)) return res.status(404).type('text/html; charset=utf-8').send('<h1>Comprovante não encontrado ou revogado.</h1>');
    const camp = await sharedCampaign(token);
    if (!camp) return res.status(404).type('text/html; charset=utf-8').send('<h1>Comprovante não encontrado ou revogado.</h1>');
    const r = await buildCampaignPopReport(camp.organization_id, camp.id);
    if (!r) return res.status(404).type('text/html; charset=utf-8').send('<h1>Comprovante não encontrado.</h1>');
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    const screenRows = (r.by_screen || []).map((s) => `<tr><td>${esc(s.terminal_name)}</td><td>${esc(s.location_label || '—')}</td><td style="text-align:right">${Number(s.plays || 0).toLocaleString('pt-BR')}</td><td style="text-align:right">${Math.round(Number(s.duration_seconds || 0)).toLocaleString('pt-BR')}s</td></tr>`).join('') || '<tr><td colspan="4">Nenhuma exibição reportada neste período.</td></tr>';
    const dayRows = (r.by_day || []).map((d) => `<tr><td>${esc(d.day)}</td><td style="text-align:right">${Number(d.plays || 0).toLocaleString('pt-BR')}</td><td style="text-align:right">${Math.round(Number(d.duration_seconds || 0)).toLocaleString('pt-BR')}s</td></tr>`).join('') || '<tr><td colspan="3">—</td></tr>';
    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Comprovante de Exibição (PoP) · ${esc(r.campaign_name)}</title><style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f4f7fb;color:#0f172a;margin:0;padding:24px}.sheet{max-width:920px;margin:0 auto;background:#fff;border:1px solid #dbe5f0;border-radius:14px;padding:28px;box-shadow:0 8px 24px rgba(15,23,42,.06)}.head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;border-bottom:2px solid #e2e8f0;padding-bottom:16px}.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:20px 0}.kpi{background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px}.kpi span{display:block;font-size:12px;color:#475569}.kpi strong{font-size:22px;color:#0f172a}table{width:100%;border-collapse:collapse;margin:12px 0 22px}th,td{padding:9px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;text-align:left}th{background:#f8fafc;color:#475569;font-weight:700}.seal{background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;border-radius:10px;padding:12px 14px;font-size:12px;word-break:break-all}.btn{background:#1d4ed8;color:#fff;border:0;border-radius:8px;padding:10px 16px;font-weight:600;cursor:pointer}@media print{body{background:#fff;padding:0}.sheet{box-shadow:none;border:0}.no-print{display:none}}</style></head><body><article class="sheet"><header class="head"><div><div style="font-size:12px;font-weight:700;color:#1d4ed8;text-transform:uppercase">${esc(r.organization_name)} · Proof-of-Play Auditado</div><h1 style="margin:6px 0 4px;font-size:22px">${esc(r.campaign_name)}</h1><div style="font-size:13px;color:#475569">Anunciante: <strong>${esc(r.advertiser_name)}</strong> · Período: ${esc(r.period.start_date || '—')} até ${esc(r.period.end_date || '—')}</div></div><button class="btn no-print" onclick="window.print()">Imprimir / Salvar PDF</button></header><section class="kpis"><div class="kpi"><span>Exibições reportadas</span><strong>${Number(r.reported_plays || 0).toLocaleString('pt-BR')}</strong></div><div class="kpi"><span>Meta contratada</span><strong>${Number(r.target_plays || 0).toLocaleString('pt-BR')}</strong></div><div class="kpi"><span>Atingimento</span><strong>${r.attainment_pct != null ? `${r.attainment_pct}%` : '—'}</strong></div><div class="kpi"><span>Telas exibindo</span><strong>${Number(r.active_screens_reporting || 0)}</strong></div></section><h3>Entregas por Tela</h3><table><thead><tr><th>Tela</th><th>Local</th><th style="text-align:right">Exibições</th><th style="text-align:right">Tempo total</th></tr></thead><tbody>${screenRows}</tbody></table><h3>Entregas por Dia</h3><table><thead><tr><th>Data</th><th style="text-align:right">Exibições</th><th style="text-align:right">Tempo total</th></tr></thead><tbody>${dayRows}</tbody></table><div class="seal"><strong>Selo de Integridade SHA-256:</strong> ${esc(r.integrity_sha256)}<br>Gerado em: ${esc(r.generated_at)} · Modo: ${esc(r.measurement_mode)}<br>${esc(r.methodology)}</div></article></body></html>`;
    return res.status(200).type('text/html; charset=utf-8').send(html);
  }

  async function adInventoryForecast(req, res, orgId) {
    const user = req.session.user;
    const role = commercialAccessRole(user);
    if (role === 'ADVERTISER') return ctx.fail(res, 403, 'INVENTORY_FORBIDDEN', 'Previsão de inventário não disponível para perfil anunciante.');

    const today = new Date().toISOString().slice(0, 10);
    const in30 = new Date(Date.now() + 29 * 86400_000).toISOString().slice(0, 10);
    const startDate = ctx.clean(req.query.startDate || req.query.from, 10) || today;
    const endDate = ctx.clean(req.query.endDate || req.query.to, 10) || in30;
    const startMs = Date.parse(`${startDate}T00:00:00Z`);
    const endMs = Date.parse(`${endDate}T00:00:00Z`);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
      return ctx.fail(res, 400, 'INVALID_FORECAST_PERIOD', 'Período de previsão inválido (startDate <= endDate).');
    }
    const requestedSovPercent = Math.max(0, Math.min(100, Number(req.query.requestedSovPercent ?? req.query.sovPercent ?? 20) || 0));
    const slotSeconds = Math.max(5, Math.min(300, Math.round(Number(req.query.slotSeconds || 15) || 15)));
    const operatingHoursPerDay = Math.max(1, Math.min(24, Number(req.query.operatingHoursPerDay || 14) || 14));
    const rawTermFilter = req.query.terminalIds || req.query.terminalId || '';
    const requestedTerminals = new Set(
      (Array.isArray(rawTermFilter) ? rawTermFilter.join(',') : String(rawTermFilter))
        .split(',').map((s) => s.trim()).filter(Boolean)
    );

    const totalDays = Math.min(62, Math.max(1, Math.round((endMs - startMs) / 86400_000) + 1));
    const slotsPerScreenPerDay = Math.floor((operatingHoursPerDay * 3600) / slotSeconds);
    const operatingSlotsPerScreen = slotsPerScreenPerDay * totalDays;

    const allScreens = await ctx.all(ctx.db, `SELECT id AS terminal_id, name AS terminal_name, location_label, status
      FROM terminals WHERE organization_id=? AND status='ACTIVE' ORDER BY name COLLATE NOCASE`, [orgId]);
    const partnerScope = role === 'PARTNER' ? new Set(user.commercialProfile.scopeTerminalIds || []) : null;
    const targetScreens = allScreens.filter((sc) => {
      if (partnerScope && !partnerScope.has(sc.terminal_id)) return false;
      if (requestedTerminals.size && !requestedTerminals.has(sc.terminal_id)) return false;
      return true;
    });

    const activeCampaigns = await ctx.all(ctx.db, `SELECT id, name, status, start_date, end_date, sov_percent, target_plays, terminal_ids_json
      FROM ad_campaigns WHERE organization_id=? AND status IN ('ACTIVE','SCHEDULED')`, [orgId]);
    const overlapping = activeCampaigns.filter((c) => (!c.end_date || c.end_date >= startDate) && (!c.start_date || c.start_date <= endDate));

    const screenForecasts = targetScreens.map((sc) => {
      let committedSov = 0;
      let overlappingCount = 0;
      for (const camp of overlapping) {
        const targets = safeJsonArray(camp.terminal_ids_json);
        if (targets.length && !targets.includes(sc.terminal_id)) continue;
        overlappingCount += 1;
        let campSov = Number(camp.sov_percent || 0);
        if (campSov <= 0 && Number(camp.target_plays || 0) > 0 && operatingSlotsPerScreen > 0) {
          const denom = targets.length || Math.max(1, allScreens.length);
          const cStart = camp.start_date ? Date.parse(`${camp.start_date}T00:00:00Z`) : startMs;
          const cEnd = camp.end_date ? Date.parse(`${camp.end_date}T00:00:00Z`) : endMs;
          const campDays = Math.max(1, Math.round((cEnd - cStart) / 86400_000) + 1);
          const playsPerDay = Number(camp.target_plays) / denom / campDays;
          campSov = slotsPerScreenPerDay > 0 ? Math.min(100, (playsPerDay / slotsPerScreenPerDay) * 100) : 0;
        }
        committedSov += campSov;
      }
      committedSov = Math.round(committedSov * 10) / 10;
      const projectedSov = Math.round((committedSov + requestedSovPercent) * 10) / 10;
      const availableSov = Math.max(0, Math.round((100 - committedSov) * 10) / 10);
      const deliverableSov = Math.min(requestedSovPercent, availableSov);
      const estimatedPlays = Math.round((operatingSlotsPerScreen * deliverableSov) / 100);
      return {
        terminal_id: sc.terminal_id,
        terminal_name: sc.terminal_name,
        location_label: sc.location_label || '',
        operating_slots_in_period: operatingSlotsPerScreen,
        overlapping_campaigns: overlappingCount,
        committed_sov_pct: committedSov,
        available_sov_pct: availableSov,
        projected_sov_pct: projectedSov,
        overbooked: projectedSov > 100,
        estimated_deliverable_plays: estimatedPlays
      };
    });

    const dailyForecast = [];
    const screenIds = new Set(targetScreens.map((s) => s.terminal_id));
    for (let i = 0; i < totalDays; i += 1) {
      const dayStr = new Date(startMs + i * 86400_000).toISOString().slice(0, 10);
      let sumSov = 0;
      let maxScreenSov = 0;
      for (const sc of targetScreens) {
        let daySov = 0;
        for (const camp of overlapping) {
          if (camp.start_date && camp.start_date > dayStr) continue;
          if (camp.end_date && camp.end_date < dayStr) continue;
          const targets = safeJsonArray(camp.terminal_ids_json);
          if (targets.length && !targets.includes(sc.terminal_id)) continue;
          let campSov = Number(camp.sov_percent || 0);
          if (campSov <= 0 && Number(camp.target_plays || 0) > 0 && slotsPerScreenPerDay > 0) {
            const denom = targets.length || Math.max(1, screenIds.size);
            const cStart = camp.start_date ? Date.parse(`${camp.start_date}T00:00:00Z`) : startMs;
            const cEnd = camp.end_date ? Date.parse(`${camp.end_date}T00:00:00Z`) : endMs;
            const campDays = Math.max(1, Math.round((cEnd - cStart) / 86400_000) + 1);
            campSov = Math.min(100, ((Number(camp.target_plays) / denom / campDays) / slotsPerScreenPerDay) * 100);
          }
          daySov += campSov;
        }
        sumSov += daySov;
        if (daySov > maxScreenSov) maxScreenSov = daySov;
      }
      const avgCommitted = targetScreens.length ? Math.round((sumSov / targetScreens.length) * 10) / 10 : 0;
      const peakProjected = Math.round((maxScreenSov + requestedSovPercent) * 10) / 10;
      dailyForecast.push({
        date: dayStr,
        avg_committed_sov_pct: avgCommitted,
        peak_committed_sov_pct: Math.round(maxScreenSov * 10) / 10,
        peak_projected_sov_pct: peakProjected,
        available_sov_pct: Math.max(0, Math.round((100 - maxScreenSov) * 10) / 10),
        feasible: peakProjected <= 100
      });
    }

    const overbookedScreens = screenForecasts.filter((s) => s.overbooked).length;
    const maxProjectedSov = screenForecasts.reduce((m, s) => Math.max(m, s.projected_sov_pct), 0);
    const avgCommittedSov = screenForecasts.length
      ? Math.round((screenForecasts.reduce((a, s) => a + s.committed_sov_pct, 0) / screenForecasts.length) * 10) / 10
      : 0;
    const estimatedDeliverablePlays = screenForecasts.reduce((a, s) => a + s.estimated_deliverable_plays, 0);

    return ctx.ok(res, {
      period: { start_date: startDate, end_date: endDate, days: totalDays, slot_seconds: slotSeconds, operating_hours_per_day: operatingHoursPerDay },
      requested_sov_percent: requestedSovPercent,
      feasible: targetScreens.length > 0 && overbookedScreens === 0,
      summary: {
        screens_evaluated: screenForecasts.length,
        overbooked_screens: overbookedScreens,
        avg_committed_sov_pct: avgCommittedSov,
        max_projected_sov_pct: maxProjectedSov,
        estimated_deliverable_plays: estimatedDeliverablePlays
      },
      screens: screenForecasts,
      daily_forecast: dailyForecast
    });
  }

  async function manageAdvertiserPortalLink(req, res, orgId, profileId) {
    const user = req.session.user;
    if (!isCommercialManager(user)) return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Somente gestores podem gerar ou revogar links do Portal do Anunciante.');
    const existing = await ctx.get(ctx.db, 'SELECT * FROM commercial_profiles WHERE id=? AND organization_id=?', [profileId, orgId]);
    if (!existing) return ctx.fail(res, 404, 'COMMERCIAL_PROFILE_NOT_FOUND', 'Perfil comercial não encontrado.');
    if (existing.profile_type !== 'ADVERTISER') return ctx.fail(res, 400, 'NOT_ADVERTISER_PROFILE', 'O Portal do Anunciante está disponível apenas para perfis do tipo Anunciante.');
    const revoke = req.body?.revoke === true;
    const stamp = ctx.nowIso();
    if (revoke) {
      await ctx.run(ctx.db, 'UPDATE commercial_profiles SET portal_share_token=NULL, portal_share_enabled=0, updated_at=? WHERE id=? AND organization_id=?', [stamp, profileId, orgId]);
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'ADVERTISER_PORTAL_LINK_REVOKED', null, { organizationId: orgId, profileId });
      return ctx.ok(res, { enabled: false, token: null, public_url: null, api_url: null });
    }
    const token = ctx.crypto.randomBytes(24).toString('hex');
    await ctx.run(ctx.db, 'UPDATE commercial_profiles SET portal_share_token=?, portal_share_enabled=1, updated_at=? WHERE id=? AND organization_id=?', [token, stamp, profileId, orgId]);
    await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'ADVERTISER_PORTAL_LINK_GENERATED', null, { organizationId: orgId, profileId });
    return ctx.ok(res, { enabled: true, token, public_url: `/portal/advertiser/${token}`, api_url: `/api/public/advertiser/${token}` });
  }

  async function buildAdvertiserPortalData(orgId, profileId) {
    const profile = await ctx.get(ctx.db, `SELECT cp.*, o.name AS organization_name
      FROM commercial_profiles cp LEFT JOIN organizations o ON o.id=cp.organization_id
      WHERE cp.id=? AND cp.organization_id=? AND cp.profile_type='ADVERTISER'`, [profileId, orgId]);
    if (!profile) return null;
    const rows = await ctx.all(ctx.db, `SELECT ac.*, adv.display_name AS advertiser_name, par.display_name AS partner_name, p.name AS playlist_name
      FROM ad_campaigns ac
      LEFT JOIN commercial_profiles adv ON adv.id=ac.advertiser_profile_id
      LEFT JOIN commercial_profiles par ON par.id=ac.partner_profile_id
      LEFT JOIN playlists p ON p.id=ac.playlist_id
      WHERE ac.organization_id=? AND ac.advertiser_profile_id=?
      ORDER BY ac.created_at DESC`, [orgId, profileId]);
    const campaigns = [];
    let totalReportedPlays = 0;
    let totalTargetPlays = 0;
    let activeCount = 0;
    for (const row of rows) {
      const enriched = await enrichCampaignMetrics(row);
      if (enriched.status === 'ACTIVE') activeCount += 1;
      totalReportedPlays += Number(enriched.reported_plays || 0);
      totalTargetPlays += Number(enriched.target_plays || 0);
      campaigns.push({
        id: enriched.id,
        name: enriched.name,
        status: enriched.status,
        start_date: enriched.start_date,
        end_date: enriched.end_date,
        sov_percent: enriched.sov_percent,
        target_plays: enriched.target_plays,
        reported_plays: enriched.reported_plays,
        attainment_pct: enriched.attainment_pct,
        active_screens_reporting: enriched.active_screens_reporting,
        pop_url: row.pop_share_enabled && row.pop_share_token ? `/pop/${row.pop_share_token}` : null
      });
    }
    const overallAttainment = totalTargetPlays > 0 ? Math.min(100, Math.round((totalReportedPlays / totalTargetPlays) * 1000) / 10) : null;
    const canonical = {
      organization_name: profile.organization_name || 'TecPlay',
      advertiser_name: profile.display_name,
      summary: {
        total_campaigns: campaigns.length,
        active_campaigns: activeCount,
        total_reported_plays: totalReportedPlays,
        total_target_plays: totalTargetPlays,
        overall_attainment_pct: overallAttainment
      },
      campaigns
    };
    const integritySha256 = ctx.crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
    return { ...canonical, generated_at: ctx.nowIso(), integrity_sha256: integritySha256 };
  }

  async function publicAdvertiserPortalJson(req, res) {
    const token = ctx.clean(req.params.token, 120);
    if (!/^[a-f0-9]{32,96}$/i.test(token)) return ctx.fail(res, 404, 'PORTAL_LINK_NOT_FOUND', 'Portal do anunciante não encontrado ou revogado.');
    const prof = await sharedAdvertiser(token);
    if (!prof) return ctx.fail(res, 404, 'PORTAL_LINK_NOT_FOUND', 'Portal do anunciante não encontrado ou revogado.');
    const portal = await buildAdvertiserPortalData(prof.organization_id, prof.id);
    if (!portal) return ctx.fail(res, 404, 'PORTAL_LINK_NOT_FOUND', 'Portal não encontrado.');
    res.set('Cache-Control', 'no-store');
    return ctx.ok(res, { portal });
  }

  async function publicAdvertiserPortalHtml(req, res) {
    const token = ctx.clean(req.params.token, 120);
    const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    if (!/^[a-f0-9]{32,96}$/i.test(token)) return res.status(404).type('text/html; charset=utf-8').send('<h1>Portal do anunciante não encontrado ou revogado.</h1>');
    const prof = await sharedAdvertiser(token);
    if (!prof) return res.status(404).type('text/html; charset=utf-8').send('<h1>Portal do anunciante não encontrado ou revogado.</h1>');
    const p = await buildAdvertiserPortalData(prof.organization_id, prof.id);
    if (!p) return res.status(404).type('text/html; charset=utf-8').send('<h1>Portal não encontrado.</h1>');
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    const rowsHtml = (p.campaigns || []).map((c) => `<tr><td><strong>${esc(c.name)}</strong><br><small style="color:#64748b">${esc(c.start_date || '—')} até ${esc(c.end_date || '—')}</small></td><td>${esc(c.status)}</td><td style="text-align:right">${Number(c.sov_percent || 0)}%</td><td style="text-align:right">${Number(c.reported_plays || 0).toLocaleString('pt-BR')} / ${Number(c.target_plays || 0).toLocaleString('pt-BR')}</td><td style="text-align:right">${c.attainment_pct != null ? `${c.attainment_pct}%` : '—'}</td><td>${c.pop_url ? `<a href="${esc(c.pop_url)}" target="_blank" rel="noopener">Abrir PoP</a>` : '—'}</td></tr>`).join('') || '<tr><td colspan="6">Nenhuma campanha cadastrada para este anunciante.</td></tr>';
    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Portal do Anunciante · ${esc(p.advertiser_name)}</title><style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f4f7fb;color:#0f172a;margin:0;padding:24px}.sheet{max-width:980px;margin:0 auto;background:#fff;border:1px solid #dbe5f0;border-radius:14px;padding:28px;box-shadow:0 8px 24px rgba(15,23,42,.06)}.head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;border-bottom:2px solid #e2e8f0;padding-bottom:16px}.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:20px 0}.kpi{background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px}.kpi span{display:block;font-size:12px;color:#475569}.kpi strong{font-size:22px;color:#0f172a}table{width:100%;border-collapse:collapse;margin:12px 0 22px}th,td{padding:10px;border-bottom:1px solid #e2e8f0;font-size:13px;text-align:left}th{background:#f8fafc;color:#475569;font-weight:700}.seal{background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;border-radius:10px;padding:12px 14px;font-size:12px;word-break:break-all}.btn{background:#1d4ed8;color:#fff;border:0;border-radius:8px;padding:10px 16px;font-weight:600;cursor:pointer}a{color:#1d4ed8;font-weight:600;text-decoration:none}@media print{body{background:#fff;padding:0}.sheet{box-shadow:none;border:0}.no-print{display:none}}</style></head><body><article class="sheet"><header class="head"><div><div style="font-size:12px;font-weight:700;color:#1d4ed8;text-transform:uppercase">${esc(p.organization_name)} · Portal do Anunciante</div><h1 style="margin:6px 0 4px;font-size:22px">${esc(p.advertiser_name)}</h1><div style="font-size:13px;color:#475569">Acompanhamento auditado de campanhas e comprovação de exibição (Proof-of-Play)</div></div><button class="btn no-print" onclick="window.print()">Imprimir / Salvar PDF</button></header><section class="kpis"><div class="kpi"><span>Campanhas ativas</span><strong>${Number(p.summary.active_campaigns || 0)} / ${Number(p.summary.total_campaigns || 0)}</strong></div><div class="kpi"><span>Exibições reportadas</span><strong>${Number(p.summary.total_reported_plays || 0).toLocaleString('pt-BR')}</strong></div><div class="kpi"><span>Meta contratada total</span><strong>${Number(p.summary.total_target_plays || 0).toLocaleString('pt-BR')}</strong></div><div class="kpi"><span>Atingimento global</span><strong>${p.summary.overall_attainment_pct != null ? `${p.summary.overall_attainment_pct}%` : '—'}</strong></div></section><h3>Campanhas</h3><table><thead><tr><th>Campanha</th><th>Status</th><th style="text-align:right">SOV</th><th style="text-align:right">Entregue / Meta</th><th style="text-align:right">Atingimento</th><th>Comprovante</th></tr></thead><tbody>${rowsHtml}</tbody></table><div class="seal"><strong>Selo de Integridade SHA-256:</strong> ${esc(p.integrity_sha256)}<br>Gerado em: ${esc(p.generated_at)}</div></article></body></html>`;
    return res.status(200).type('text/html; charset=utf-8').send(html);
  }

  return {
    listCommercialProfiles,
    createCommercialProfile,
    updateCommercialProfile,
    deleteCommercialProfile,
    listAdCampaigns,
    createAdCampaign,
    updateAdCampaign,
    transitionAdCampaignStatus,
    getAdCampaignDetail,
    duplicateAdCampaign,
    renewAdCampaign,
    publishAdCampaignToScreens,
    listCommercialNotifications,
    partnerCommercialSummary,
    submitCampaignMaterial,
    reviewCampaignMaterial,
    requestCampaignChange,
    adInventoryOverview,
    adInventoryForecast,
    buildCampaignPopReport,
    getCampaignPopReport,
    manageCampaignPopLink,
    publicCampaignPopJson,
    publicCampaignPopHtml,
    manageAdvertiserPortalLink,
    publicAdvertiserPortalJson,
    publicAdvertiserPortalHtml
  };
};

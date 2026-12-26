// Gestão Comercial V3: Propostas Comerciais, Conversão em Campanha, PDF White-Label e Contratos Publicitários.
// Segue estritamente o contrato de src/features/*.js: não lê propriedades de ctx na criação e exporta apenas funções.
const { campaignPlaysScope } = require('../shared/campaign-plays');

module.exports = function create(ctx) {
  const PROPOSAL_STAGES = new Set(['LEAD', 'QUALIFIED', 'PROPOSAL_SENT', 'NEGOTIATION', 'APPROVED', 'CONVERTED', 'LOST']);
  const CONTRACT_STATUSES = new Set(['DRAFT', 'ACTIVE', 'SUSPENDED', 'COMPLETED', 'CANCELLED']);
  // Transições de status do contrato. CANCELLED é final; COMPLETED só volta como renovação (novo contrato).
  const CONTRACT_TRANSITIONS = {
    DRAFT: new Set(['ACTIVE', 'CANCELLED']),
    ACTIVE: new Set(['SUSPENDED', 'COMPLETED', 'CANCELLED']),
    SUSPENDED: new Set(['ACTIVE', 'COMPLETED', 'CANCELLED']),
    COMPLETED: new Set([]),
    CANCELLED: new Set([])
  };
  const CONTRACT_DISCLAIMER = 'Registro operacional de acompanhamento contratual. Documentos e termos exigem validação comercial e jurídica antes de formalização ou assinatura.';

  // Garante que perfis, campanhas, propostas e telas citados pertencem à mesma empresa (isolamento entre empresas).
  async function ownedProfileId(orgId, id, type) {
    const clean = ctx.clean(id, 100);
    if (!clean) return null;
    const row = await ctx.get(ctx.db, 'SELECT id FROM commercial_profiles WHERE id=? AND organization_id=? AND profile_type=?', [clean, orgId, type]);
    if (!row) throw Object.assign(new Error(type === 'PARTNER' ? 'Credenciado não encontrado nesta empresa.' : 'Anunciante não encontrado nesta empresa.'), { statusCode: 400, code: 'COMMERCIAL_PROFILE_NOT_FOUND' });
    return row.id;
  }
  async function ownedRowId(orgId, table, id, message) {
    const clean = ctx.clean(id, 100);
    if (!clean) return null;
    const row = await ctx.get(ctx.db, `SELECT id FROM ${table} WHERE id=? AND organization_id=?`, [clean, orgId]);
    if (!row) throw Object.assign(new Error(message), { statusCode: 400, code: 'COMMERCIAL_LINK_NOT_FOUND' });
    return row.id;
  }
  async function ownedTerminalIds(orgId, raw) {
    const ids = [...new Set(safeArray(raw))].slice(0, 500);
    if (!ids.length) return [];
    const rows = await ctx.all(ctx.db, `SELECT id FROM terminals WHERE organization_id=? AND id IN (${ids.map(() => '?').join(',')})`, [orgId, ...ids]);
    const valid = new Set(rows.map((r) => r.id));
    if (ids.some((id) => !valid.has(id))) throw Object.assign(new Error('Alguma tela escolhida não pertence a esta empresa.'), { statusCode: 400, code: 'COMMERCIAL_SCREEN_NOT_FOUND' });
    return ids;
  }
  function failFromError(res, error) {
    if (error && error.statusCode) return ctx.fail(res, error.statusCode, error.code || 'COMMERCIAL_ERROR', error.message);
    throw error;
  }
  // Código sequencial por empresa e ano (CTR-2026-0001), sem repetição.
  async function nextContractCode(orgId) {
    const year = new Date().getFullYear();
    const prefix = `CTR-${year}-`;
    const row = await ctx.get(ctx.db, "SELECT contract_code FROM commercial_contracts WHERE organization_id=? AND contract_code LIKE ? ORDER BY contract_code DESC LIMIT 1", [orgId, `${prefix}%`]);
    const last = Number(String(row?.contract_code || '').slice(prefix.length)) || 0;
    return `${prefix}${String(last + 1).padStart(4, '0')}`;
  }
  function historyEntry(user, action, extra = {}) {
    return { at: ctx.nowIso(), actor: user?.name || user?.email || 'Sistema', action, ...extra };
  }

  function safeArray(raw) {
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return Array.isArray(parsed) ? parsed.map((v) => String(v)).filter(Boolean) : [];
    } catch (_) { return []; }
  }

  function safeHistory(raw) {
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) { return []; }
  }

  function accessRole(user) {
    if (!user) return 'NONE';
    if (user.role === 'SUPER_ADMIN') return 'SUPER_ADMIN';
    if (user.commercialProfile?.profileType === 'ADVERTISER') return 'ADVERTISER';
    if (user.commercialProfile?.profileType === 'PARTNER') return 'PARTNER';
    if (user.organizationRole === 'ADMIN') return 'ADMIN';
    if (user.organizationRole === 'EDITOR') return 'EDITOR';
    return 'VIEWER';
  }

  function isManager(user) {
    return ['SUPER_ADMIN', 'ADMIN', 'EDITOR'].includes(accessRole(user));
  }

  function proposalVisibleToUser(user, row) {
    if (!row) return false;
    const role = accessRole(user);
    if (isManager(user)) return true;
    if (role === 'PARTNER') return row.partner_profile_id === user.commercialProfile.id;
    if (role === 'ADVERTISER') return row.advertiser_profile_id === user.commercialProfile.id;
    return false;
  }

  function publicProposal(row) {
    if (!row) return null;
    return {
      id: row.id,
      organization_id: row.organization_id,
      advertiser_profile_id: row.advertiser_profile_id || null,
      advertiser_name: row.advertiser_name || null,
      partner_profile_id: row.partner_profile_id || null,
      partner_name: row.partner_name || null,
      prospect_name: row.prospect_name,
      prospect_email: row.prospect_email || '',
      prospect_phone: row.prospect_phone || '',
      title: row.title,
      stage: row.stage,
      commercial_owner: row.commercial_owner || '',
      start_date: row.start_date || null,
      end_date: row.end_date || null,
      target_plays: Number(row.target_plays || 0),
      terminal_ids: safeArray(row.terminal_ids_json),
      region_label: row.region_label || '',
      currency_code: row.currency_code || 'BRL',
      proposed_value_cents: Number(row.proposed_value_cents || 0),
      conditions_text: row.conditions_text || '',
      valid_until: row.valid_until || null,
      converted_campaign_id: row.converted_campaign_id || null,
      notes: row.notes || '',
      history: safeHistory(row.history_json),
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }

  async function resolveBrandForDocument(orgId) {
    const org = await ctx.get(ctx.db, 'SELECT id, name FROM organizations WHERE id=?', [orgId]);
    const resolved = await ctx.resolveOrganizationBranding(orgId);
    const pub = resolved?.branding && resolved?.organization ? ctx.publicOrganizationBranding(resolved.branding, resolved.organization.id) : null;
    const domain = await ctx.get(ctx.db, "SELECT hostname FROM organization_domains WHERE organization_id=? AND status='VERIFIED' ORDER BY updated_at DESC LIMIT 1", [orgId]);
    return {
      organization_id: orgId,
      organization_name: org?.name || resolved?.organization?.name || 'Sistema',
      site_title: pub?.site_title || org?.name || 'Sistema',
      primary_color: pub?.studio_primary_color || '#2B6FD6',
      logo_url: pub?.studio_logo_url || pub?.login_logo_url || null,
      support_email: pub?.support_email || null,
      custom_domain: domain?.hostname || null
    };
  }

  async function listCommercialProposals(req, res, orgId) {
    const user = req.session.user;
    const stageFilter = ctx.clean(req.query.stage, 30).toUpperCase();
    const q = ctx.clean(req.query.q, 100).toLowerCase();
    const clauses = ['p.organization_id=?'];
    const params = [orgId];
    if (stageFilter && PROPOSAL_STAGES.has(stageFilter)) { clauses.push('p.stage=?'); params.push(stageFilter); }
    const rows = await ctx.all(ctx.db, `SELECT p.*, adv.display_name AS advertiser_name, par.display_name AS partner_name
      FROM commercial_proposals p
      LEFT JOIN commercial_profiles adv ON adv.id=p.advertiser_profile_id
      LEFT JOIN commercial_profiles par ON par.id=p.partner_profile_id
      WHERE ${clauses.join(' AND ')} ORDER BY p.updated_at DESC`, params);

    const visible = rows
      .filter((r) => proposalVisibleToUser(user, r))
      .filter((r) => !q || [r.title, r.prospect_name, r.advertiser_name, r.region_label, r.commercial_owner].filter(Boolean).join(' ').toLowerCase().includes(q))
      .map(publicProposal);

    const convertedCount = visible.filter((p) => p.stage === 'CONVERTED').length;
    const openCount = visible.filter((p) => !['CONVERTED', 'LOST'].includes(p.stage)).length;
    // Pipeline = valor das propostas ainda abertas (sem convertidas nem perdidas).
    const pipelineCents = visible.filter((p) => !['CONVERTED', 'LOST'].includes(p.stage)).reduce((a, p) => a + p.proposed_value_cents, 0);
    const convertedCents = visible.filter((p) => p.stage === 'CONVERTED').reduce((a, p) => a + p.proposed_value_cents, 0);
    return ctx.ok(res, {
      proposals: visible,
      summary: {
        total: visible.length,
        open: openCount,
        converted: convertedCount,
        conversion_rate_pct: visible.length ? Math.round((convertedCount / visible.length) * 1000) / 10 : 0,
        pipeline_value_cents: pipelineCents,
        converted_value_cents: convertedCents
      }
    });
  }

  async function createCommercialProposal(req, res, orgId) {
    const user = req.session.user;
    const role = accessRole(user);
    if (!isManager(user) && role !== 'PARTNER') {
      return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Sem permissão para criar propostas comerciais.');
    }
    const body = req.body || {};
    const title = ctx.clean(body.title, 140);
    const prospectName = ctx.clean(body.prospectName || body.prospect_name, 120);
    if (!title || !prospectName) {
      return ctx.fail(res, 400, 'PROPOSAL_REQUIRED_FIELDS', 'Informe o título da proposta e o nome do cliente/prospect.');
    }
    const stageRaw = ctx.clean(body.stage, 30).toUpperCase();
    const stage = PROPOSAL_STAGES.has(stageRaw) && stageRaw !== 'CONVERTED' ? stageRaw : 'PROPOSAL_SENT';
    const startDate = ctx.clean(body.startDate || body.start_date, 10) || null;
    const endDate = ctx.clean(body.endDate || body.end_date, 10) || null;
    if (startDate && endDate && startDate > endDate) {
      return ctx.fail(res, 400, 'PROPOSAL_PERIOD_INVALID', 'A data inicial deve ser anterior ou igual à data final.');
    }
    let advertiserId; let partnerId; let terminalIdsChecked;
    try {
      advertiserId = await ownedProfileId(orgId, body.advertiserProfileId || body.advertiser_profile_id, 'ADVERTISER');
      partnerId = role === 'PARTNER' ? user.commercialProfile.id : await ownedProfileId(orgId, body.partnerProfileId || body.partner_profile_id, 'PARTNER');
      terminalIdsChecked = await ownedTerminalIds(orgId, body.terminalIds || body.terminal_ids);
    } catch (error) { return failFromError(res, error); }
    const targetPlays = Math.max(0, Math.round(Number(body.targetPlays ?? body.target_plays ?? 0) || 0));
    const valueCents = body.proposedValueCents !== undefined
      ? Math.max(0, Math.round(Number(body.proposedValueCents) || 0))
      : Math.max(0, Math.round((Number(body.proposedValue ?? 0) || 0) * 100));
    const terminalIds = terminalIdsChecked;
    const stamp = ctx.nowIso();
    const proposalId = ctx.id();
    const history = [{ at: stamp, actor: user.name || user.email, action: 'PROPOSAL_CREATED', stage, note: 'Proposta criada' }];

    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(
        ctx.db,
        `INSERT INTO commercial_proposals(id,organization_id,advertiser_profile_id,partner_profile_id,prospect_name,prospect_email,prospect_phone,title,stage,commercial_owner,start_date,end_date,target_plays,terminal_ids_json,region_label,currency_code,proposed_value_cents,conditions_text,valid_until,converted_campaign_id,notes,history_json,created_by,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,?,?,?,?,?)`,
        [proposalId, orgId, advertiserId, partnerId, prospectName, ctx.email(body.prospectEmail || body.prospect_email) || null, ctx.clean(body.prospectPhone || body.prospect_phone, 40) || null, title, stage, ctx.clean(body.commercialOwner || body.commercial_owner, 100) || user.name || null, startDate, endDate, targetPlays, JSON.stringify(terminalIds), ctx.clean(body.regionLabel || body.region_label, 100) || null, ctx.clean(body.currencyCode || 'BRL', 8) || 'BRL', valueCents, ctx.clean(body.conditionsText || body.conditions_text, 1000) || null, ctx.clean(body.validUntil || body.valid_until, 10) || null, ctx.clean(body.notes, 500) || null, JSON.stringify(history), user.id, stamp, stamp]
      );
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'COMMERCIAL_PROPOSAL_CREATED', null, { organizationId: orgId, proposalId, stage });
    });

    const row = await ctx.get(ctx.db, `SELECT p.*, adv.display_name AS advertiser_name, par.display_name AS partner_name
      FROM commercial_proposals p LEFT JOIN commercial_profiles adv ON adv.id=p.advertiser_profile_id LEFT JOIN commercial_profiles par ON par.id=p.partner_profile_id WHERE p.id=?`, [proposalId]);
    return ctx.ok(res, { proposal: publicProposal(row) });
  }

  async function updateCommercialProposal(req, res, orgId, proposalId) {
    const user = req.session.user;
    const existing = await ctx.get(ctx.db, 'SELECT * FROM commercial_proposals WHERE id=? AND organization_id=?', [proposalId, orgId]);
    if (!existing || !proposalVisibleToUser(user, existing)) return ctx.fail(res, 404, 'PROPOSAL_NOT_FOUND', 'Proposta não encontrada.');
    if (!isManager(user) && accessRole(user) !== 'PARTNER') return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Sem permissão para editar propostas.');

    const body = req.body || {};
    if (existing.stage === 'CONVERTED') return ctx.fail(res, 409, 'PROPOSAL_ALREADY_CONVERTED', 'Proposta convertida não pode ser alterada; ajuste a campanha ou o contrato.');
    const stageRaw = body.stage ? ctx.clean(body.stage, 30).toUpperCase() : existing.stage;
    if (stageRaw === 'CONVERTED') return ctx.fail(res, 409, 'PROPOSAL_CONVERT_REQUIRED', 'Use "Converter em campanha" para concluir a proposta.');
    const stage = PROPOSAL_STAGES.has(stageRaw) ? stageRaw : existing.stage;
    const startDate = body.startDate !== undefined ? (ctx.clean(body.startDate, 10) || null) : existing.start_date;
    const endDate = body.endDate !== undefined ? (ctx.clean(body.endDate, 10) || null) : existing.end_date;
    if (startDate && endDate && startDate > endDate) return ctx.fail(res, 400, 'PROPOSAL_PERIOD_INVALID', 'Período inválido.');
    const valueCents = body.proposedValueCents !== undefined
      ? Math.max(0, Math.round(Number(body.proposedValueCents) || 0))
      : (body.proposedValue !== undefined ? Math.max(0, Math.round((Number(body.proposedValue) || 0) * 100)) : Number(existing.proposed_value_cents || 0));
    let terminalIds;
    try { terminalIds = body.terminalIds !== undefined ? await ownedTerminalIds(orgId, body.terminalIds) : safeArray(existing.terminal_ids_json); }
    catch (error) { return failFromError(res, error); }
    const stamp = ctx.nowIso();
    const history = safeHistory(existing.history_json);
    history.unshift({ at: stamp, actor: user.name || user.email, action: stage !== existing.stage ? 'STAGE_CHANGED' : 'PROPOSAL_UPDATED', from: existing.stage, stage, note: ctx.clean(body.changeNote, 200) || 'Proposta atualizada' });

    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(
        ctx.db,
        `UPDATE commercial_proposals SET prospect_name=?, prospect_email=?, prospect_phone=?, title=?, stage=?, commercial_owner=?, start_date=?, end_date=?, target_plays=?, terminal_ids_json=?, region_label=?, proposed_value_cents=?, conditions_text=?, valid_until=?, notes=?, history_json=?, updated_at=? WHERE id=? AND organization_id=?`,
        [ctx.clean(body.prospectName ?? existing.prospect_name, 120) || existing.prospect_name, ctx.email(body.prospectEmail ?? existing.prospect_email) || null, ctx.clean(body.prospectPhone ?? existing.prospect_phone, 40) || null, ctx.clean(body.title ?? existing.title, 140) || existing.title, stage, ctx.clean(body.commercialOwner ?? existing.commercial_owner, 100) || null, startDate, endDate, body.targetPlays !== undefined ? Math.max(0, Math.round(Number(body.targetPlays) || 0)) : existing.target_plays, JSON.stringify(terminalIds), ctx.clean(body.regionLabel ?? existing.region_label, 100) || null, valueCents, ctx.clean(body.conditionsText ?? existing.conditions_text, 1000) || null, ctx.clean(body.validUntil ?? existing.valid_until, 10) || null, ctx.clean(body.notes ?? existing.notes, 500) || null, JSON.stringify(history.slice(0, 40)), stamp, proposalId, orgId]
      );
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'COMMERCIAL_PROPOSAL_UPDATED', null, { organizationId: orgId, proposalId, stage });
    });
    const row = await ctx.get(ctx.db, `SELECT p.*, adv.display_name AS advertiser_name, par.display_name AS partner_name
      FROM commercial_proposals p LEFT JOIN commercial_profiles adv ON adv.id=p.advertiser_profile_id LEFT JOIN commercial_profiles par ON par.id=p.partner_profile_id WHERE p.id=?`, [proposalId]);
    return ctx.ok(res, { proposal: publicProposal(row) });
  }

  async function deleteCommercialProposal(req, res, orgId, proposalId) {
    const user = req.session.user;
    if (!isManager(user)) return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Somente gestores podem excluir propostas.');
    const existing = await ctx.get(ctx.db, 'SELECT id, stage FROM commercial_proposals WHERE id=? AND organization_id=?', [proposalId, orgId]);
    if (!existing) return ctx.fail(res, 404, 'PROPOSAL_NOT_FOUND', 'Proposta não encontrada.');
    if (existing.stage === 'CONVERTED') return ctx.fail(res, 409, 'PROPOSAL_ALREADY_CONVERTED', 'Proposta convertida faz parte do histórico do contrato e não pode ser excluída. Marque como perdida ou mantenha.');
    await ctx.run(ctx.db, 'DELETE FROM commercial_proposals WHERE id=? AND organization_id=?', [proposalId, orgId]);
    await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'COMMERCIAL_PROPOSAL_DELETED', null, { organizationId: orgId, proposalId });
    return ctx.ok(res, { deleted: true, id: proposalId });
  }

  async function convertProposalToCampaign(req, res, orgId, proposalId) {
    const user = req.session.user;
    if (!isManager(user)) return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Somente gestores podem converter propostas em campanhas.');
    const prop = await ctx.get(ctx.db, 'SELECT * FROM commercial_proposals WHERE id=? AND organization_id=?', [proposalId, orgId]);
    if (!prop) return ctx.fail(res, 404, 'PROPOSAL_NOT_FOUND', 'Proposta não encontrada.');
    if (prop.converted_campaign_id) return ctx.fail(res, 409, 'PROPOSAL_ALREADY_CONVERTED', 'Esta proposta já foi convertida em campanha.');
    if (prop.stage === 'LOST') return ctx.fail(res, 409, 'PROPOSAL_LOST', 'Proposta marcada como perdida. Reabra a etapa antes de converter.');

    const body = req.body || {};
    const playlistId = ctx.clean(body.playlistId || body.playlist_id, 100) || null;
    if (playlistId && !(await ctx.get(ctx.db, 'SELECT id FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]))) {
      return ctx.fail(res, 400, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada nesta empresa.');
    }

    const createContract = body.createContract !== false;
    const stamp = ctx.nowIso();
    let advertiserId = prop.advertiser_profile_id || null;
    const campaignId = ctx.id();
    const contractId = createContract ? ctx.id() : null;
    const contractCode = createContract ? await nextContractCode(orgId) : null;

    await ctx.withTransaction(ctx.db, async () => {
      if (!advertiserId) {
        advertiserId = ctx.id();
        await ctx.run(
          ctx.db,
          `INSERT INTO commercial_profiles(id,organization_id,user_id,profile_type,partner_type,display_name,contact_email,contact_phone,parent_partner_id,scope_terminal_ids_json,scope_organization_ids_json,permissions_json,notes,status,created_at,updated_at)
           VALUES(?,?,NULL,'ADVERTISER',NULL,?,?,?,?,'[]','[]','{"viewCampaigns":true,"submitMaterial":true,"viewReports":true,"exportReports":true,"requestChanges":true,"viewAudience":true}',?,'ACTIVE',?,?)`,
          [advertiserId, orgId, prop.prospect_name, prop.prospect_email, prop.prospect_phone, prop.partner_profile_id, `Criado automaticamente da proposta ${prop.title}`, stamp, stamp]
        );
      }
      await ctx.run(
        ctx.db,
        `INSERT INTO ad_campaigns(id,organization_id,advertiser_profile_id,partner_profile_id,name,commercial_owner,objective,status,start_date,end_date,target_plays,playlist_id,terminal_ids_json,region_label,schedule_json,notes,created_by,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,'AWAITING_MATERIAL',?,?,?,?,?,?,'{}',?,?,?,?)`,
        [campaignId, orgId, advertiserId, prop.partner_profile_id, prop.title, prop.commercial_owner, `Convertida da proposta ${prop.title}`, prop.start_date, prop.end_date, prop.target_plays, playlistId, prop.terminal_ids_json || '[]', prop.region_label, prop.notes || prop.conditions_text, user.id, stamp, stamp]
      );
      await ctx.run(
        ctx.db,
        `INSERT INTO ad_campaign_history(id,organization_id,campaign_id,actor_user_id,actor_name,action,from_status,to_status,note,created_at)
         VALUES(?,?,?,?,?,'CAMPAIGN_CREATED_FROM_PROPOSAL',NULL,'AWAITING_MATERIAL',?,?)`,
        [ctx.id(), orgId, campaignId, user.id, user.name || user.email, `Originada da proposta "${prop.title}"`, stamp]
      );
      if (contractId) {
        await ctx.run(
          ctx.db,
          `INSERT INTO commercial_contracts(id,organization_id,advertiser_profile_id,partner_profile_id,proposal_id,campaign_id,contract_code,title,status,start_date,end_date,contracted_insertions,contracted_value_cents,currency_code,terminal_ids_json,region_label,terms_text,renewal_mode,notes,history_json,created_by,created_at,updated_at)
           VALUES(?,?,?,?,?,?,?,?,'DRAFT',?,?,?,?,?,?,?,?,'MANUAL',?,?,?,?,?)`,
          [contractId, orgId, advertiserId, prop.partner_profile_id, proposalId, campaignId, contractCode, prop.title, prop.start_date, prop.end_date, prop.target_plays, prop.proposed_value_cents, prop.currency_code || 'BRL', prop.terminal_ids_json || '[]', prop.region_label, prop.conditions_text || 'Condições comerciais sujeitas à revisão jurídica e assinatura das partes.', prop.notes, JSON.stringify([historyEntry(user, 'CONTRACT_CREATED', { status: 'DRAFT', note: `Gerado da proposta "${prop.title}"` })]), user.id, stamp, stamp]
        );
      }
      const history = safeHistory(prop.history_json);
      history.unshift({ at: stamp, actor: user.name || user.email, action: 'CONVERTED_TO_CAMPAIGN', from: prop.stage, stage: 'CONVERTED', note: `Campanha ${campaignId}${contractId ? ` + Contrato ${contractCode}` : ''}` });
      await ctx.run(
        ctx.db,
        "UPDATE commercial_proposals SET advertiser_profile_id=?, stage='CONVERTED', converted_campaign_id=?, history_json=?, updated_at=? WHERE id=? AND organization_id=?",
        [advertiserId, campaignId, JSON.stringify(history.slice(0, 40)), stamp, proposalId, orgId]
      );
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'COMMERCIAL_PROPOSAL_CONVERTED', null, { organizationId: orgId, proposalId, campaignId, contractId });
    });

    return ctx.ok(res, { converted: true, proposal_id: proposalId, advertiser_profile_id: advertiserId, campaign_id: campaignId, contract_id: contractId, contract_code: contractId ? contractCode : null });
  }

  async function getProposalDocument(req, res, orgId, proposalId) {
    const user = req.session.user;
    const row = await ctx.get(ctx.db, `SELECT p.*, adv.display_name AS advertiser_name, par.display_name AS partner_name
      FROM commercial_proposals p LEFT JOIN commercial_profiles adv ON adv.id=p.advertiser_profile_id LEFT JOIN commercial_profiles par ON par.id=p.partner_profile_id
      WHERE p.id=? AND p.organization_id=?`, [proposalId, orgId]);
    if (!row || !proposalVisibleToUser(user, row)) return ctx.fail(res, 404, 'PROPOSAL_NOT_FOUND', 'Proposta não encontrada.');
    const proposal = publicProposal(row);
    const branding = await resolveBrandForDocument(orgId);
    const screens = proposal.terminal_ids.length
      ? await ctx.all(ctx.db, `SELECT id, name, location_label, status FROM terminals WHERE organization_id=? AND id IN (${proposal.terminal_ids.map(() => '?').join(',')}) ORDER BY name COLLATE NOCASE`, [orgId, ...proposal.terminal_ids])
      : [];
    return ctx.ok(res, {
      document: {
        proposal,
        branding,
        screens,
        generated_at: ctx.nowIso(),
        timezone: 'America/Sao_Paulo',
        disclaimer: 'Proposta comercial para planejamento e aprovação. Não constitui contrato jurídico assinado, cobrança financeira ou garantia absoluta de audiência.'
      }
    });
  }

  async function enrichContract(row) {
    const termIds = safeArray(row.terminal_ids_json);
    let reportedPlays = 0;
    if (row.campaign_id) {
      const scope = await campaignPlaysScope(ctx.db, {
        id: row.campaign_id, organization_id: row.organization_id, advertiser_profile_id: row.advertiser_profile_id,
        playlist_id: row.campaign_playlist_id, terminal_ids_json: row.terminal_ids_json
      });
      const clauses = ['pe.organization_id=?'];
      const params = [row.organization_id];
      const fromIso = row.start_date ? ctx.reportBoundary(row.start_date) : null;
      const toIso = row.end_date ? ctx.reportBoundary(row.end_date, true) : null;
      if (fromIso) { clauses.push('pe.played_at>=?'); params.push(fromIso); }
      if (toIso) { clauses.push('pe.played_at<=?'); params.push(toIso); }
      const stat = await ctx.get(ctx.db, `SELECT COUNT(*) AS cnt FROM playback_events pe WHERE ${clauses.join(' AND ')} AND ${scope.where}`, [...params, ...scope.params]);
      reportedPlays = Number(stat?.cnt || 0);
    }
    const contracted = Number(row.contracted_insertions || 0);
    const deliveryPct = contracted > 0 ? Math.min(999, Math.round((reportedPlays / contracted) * 1000) / 10) : null;
    let daysRemaining = null;
    if (row.end_date) {
      const todayStr = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
      const diff = Date.parse(`${row.end_date}T00:00:00Z`) - Date.parse(`${todayStr}T00:00:00Z`);
      if (Number.isFinite(diff)) daysRemaining = Math.round(diff / 86400_000);
    }
    return {
      id: row.id,
      organization_id: row.organization_id,
      advertiser_profile_id: row.advertiser_profile_id || null,
      advertiser_name: row.advertiser_name || null,
      partner_profile_id: row.partner_profile_id || null,
      partner_name: row.partner_name || null,
      proposal_id: row.proposal_id || null,
      campaign_id: row.campaign_id || null,
      campaign_name: row.campaign_name || null,
      contract_code: row.contract_code,
      title: row.title,
      status: row.status,
      start_date: row.start_date || null,
      end_date: row.end_date || null,
      contracted_insertions: contracted,
      reported_plays: reportedPlays,
      delivery_pct: deliveryPct,
      days_remaining: daysRemaining,
      contracted_value_cents: Number(row.contracted_value_cents || 0),
      currency_code: row.currency_code || 'BRL',
      terminal_ids: termIds,
      region_label: row.region_label || '',
      terms_text: row.terms_text || '',
      renewal_mode: row.renewal_mode || 'MANUAL',
      renewed_from_contract_id: row.renewed_from_contract_id || null,
      history: safeHistory(row.history_json),
      allowed_statuses: [...(CONTRACT_TRANSITIONS[row.status] || [])],
      notes: row.notes || '',
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }

  async function listCommercialContracts(req, res, orgId) {
    const user = req.session.user;
    const statusFilter = ctx.clean(req.query.status, 30).toUpperCase();
    const clauses = ['cc.organization_id=?'];
    const params = [orgId];
    if (statusFilter && CONTRACT_STATUSES.has(statusFilter)) { clauses.push('cc.status=?'); params.push(statusFilter); }
    const rows = await ctx.all(ctx.db, `SELECT cc.*, adv.display_name AS advertiser_name, par.display_name AS partner_name,
      ac.name AS campaign_name, ac.playlist_id AS campaign_playlist_id
      FROM commercial_contracts cc
      LEFT JOIN commercial_profiles adv ON adv.id=cc.advertiser_profile_id
      LEFT JOIN commercial_profiles par ON par.id=cc.partner_profile_id
      LEFT JOIN ad_campaigns ac ON ac.id=cc.campaign_id
      WHERE ${clauses.join(' AND ')} ORDER BY cc.updated_at DESC`, params);

    const visible = [];
    for (const r of rows) {
      if (!proposalVisibleToUser(user, r)) continue;
      visible.push(await enrichContract(r));
    }
    return ctx.ok(res, {
      contracts: visible,
      legal_disclaimer: CONTRACT_DISCLAIMER
    });
  }

  async function createCommercialContract(req, res, orgId) {
    const user = req.session.user;
    if (!isManager(user)) return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Somente gestores podem cadastrar contratos publicitários.');
    const body = req.body || {};
    const title = ctx.clean(body.title, 140);
    if (!title) return ctx.fail(res, 400, 'CONTRACT_TITLE_REQUIRED', 'Informe o título do contrato.');
    const statusRaw = ctx.clean(body.status, 20).toUpperCase();
    const status = CONTRACT_STATUSES.has(statusRaw) ? statusRaw : 'DRAFT';
    const startDate = ctx.clean(body.startDate || body.start_date, 10) || null;
    const endDate = ctx.clean(body.endDate || body.end_date, 10) || null;
    if (startDate && endDate && startDate > endDate) return ctx.fail(res, 400, 'CONTRACT_PERIOD_INVALID', 'Período contratual inválido.');
    let links;
    try {
      links = {
        advertiser: await ownedProfileId(orgId, body.advertiserProfileId, 'ADVERTISER'),
        partner: await ownedProfileId(orgId, body.partnerProfileId, 'PARTNER'),
        proposal: await ownedRowId(orgId, 'commercial_proposals', body.proposalId, 'Proposta não encontrada nesta empresa.'),
        campaign: await ownedRowId(orgId, 'ad_campaigns', body.campaignId, 'Campanha não encontrada nesta empresa.'),
        terminals: await ownedTerminalIds(orgId, body.terminalIds || body.terminal_ids)
      };
    } catch (error) { return failFromError(res, error); }
    if (status !== 'DRAFT' && status !== 'ACTIVE') return ctx.fail(res, 400, 'CONTRACT_STATUS_INVALID', 'Novo contrato começa como rascunho ou ativo.');
    const contractId = ctx.id();
    const requestedCode = ctx.clean(body.contractCode || body.contract_code, 40);
    if (requestedCode && await ctx.get(ctx.db, 'SELECT id FROM commercial_contracts WHERE organization_id=? AND contract_code=?', [orgId, requestedCode])) {
      return ctx.fail(res, 409, 'CONTRACT_CODE_IN_USE', 'Já existe um contrato com este código.');
    }
    const contractCode = requestedCode || await nextContractCode(orgId);
    const valueCents = body.contractedValueCents !== undefined
      ? Math.max(0, Math.round(Number(body.contractedValueCents) || 0))
      : Math.max(0, Math.round((Number(body.contractedValue ?? 0) || 0) * 100));
    const stamp = ctx.nowIso();

    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(
        ctx.db,
        `INSERT INTO commercial_contracts(id,organization_id,advertiser_profile_id,partner_profile_id,proposal_id,campaign_id,contract_code,title,status,start_date,end_date,contracted_insertions,contracted_value_cents,currency_code,terminal_ids_json,region_label,terms_text,renewal_mode,notes,history_json,created_by,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [contractId, orgId, links.advertiser, links.partner, links.proposal, links.campaign, contractCode, title, status, startDate, endDate, Math.max(0, Math.round(Number(body.contractedInsertions ?? 0) || 0)), valueCents, ctx.clean(body.currencyCode || 'BRL', 8) || 'BRL', JSON.stringify(links.terminals), ctx.clean(body.regionLabel, 100) || null, ctx.clean(body.termsText, 1200) || null, body.renewalMode === 'AUTO_REVIEW' ? 'AUTO_REVIEW' : 'MANUAL', ctx.clean(body.notes, 500) || null, JSON.stringify([historyEntry(user, 'CONTRACT_CREATED', { status })]), user.id, stamp, stamp]
      );
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'COMMERCIAL_CONTRACT_CREATED', null, { organizationId: orgId, contractId, contractCode, status });
    });

    const row = await ctx.get(ctx.db, `SELECT cc.*, adv.display_name AS advertiser_name, par.display_name AS partner_name, ac.name AS campaign_name, ac.playlist_id AS campaign_playlist_id
      FROM commercial_contracts cc LEFT JOIN commercial_profiles adv ON adv.id=cc.advertiser_profile_id LEFT JOIN commercial_profiles par ON par.id=cc.partner_profile_id LEFT JOIN ad_campaigns ac ON ac.id=cc.campaign_id WHERE cc.id=?`, [contractId]);
    return ctx.ok(res, { contract: await enrichContract(row) });
  }

  async function updateCommercialContract(req, res, orgId, contractId) {
    const user = req.session.user;
    if (!isManager(user)) return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Somente gestores podem atualizar contratos.');
    const existing = await ctx.get(ctx.db, 'SELECT * FROM commercial_contracts WHERE id=? AND organization_id=?', [contractId, orgId]);
    if (!existing) return ctx.fail(res, 404, 'CONTRACT_NOT_FOUND', 'Contrato não encontrado.');
    const body = req.body || {};
    const statusRaw = body.status ? ctx.clean(body.status, 20).toUpperCase() : existing.status;
    if (!CONTRACT_STATUSES.has(statusRaw)) return ctx.fail(res, 400, 'CONTRACT_STATUS_INVALID', 'Status de contrato inválido.');
    const status = statusRaw;
    if (status !== existing.status && !CONTRACT_TRANSITIONS[existing.status]?.has(status)) {
      return ctx.fail(res, 409, 'CONTRACT_STATUS_TRANSITION_INVALID', `Contrato ${existing.status} não pode passar para ${status}.`);
    }
    if (['COMPLETED', 'CANCELLED'].includes(existing.status) && status === existing.status && Object.keys(body).some((k) => !['status', 'notes', 'changeNote'].includes(k))) {
      return ctx.fail(res, 409, 'CONTRACT_CLOSED', 'Contrato encerrado: só as observações podem ser alteradas. Use "Renovar" para um novo período.');
    }
    const nextStart = body.startDate !== undefined ? (ctx.clean(body.startDate, 10) || null) : existing.start_date;
    const nextEnd = body.endDate !== undefined ? (ctx.clean(body.endDate, 10) || null) : existing.end_date;
    if (nextStart && nextEnd && nextStart > nextEnd) return ctx.fail(res, 400, 'CONTRACT_PERIOD_INVALID', 'Período contratual inválido.');
    const stamp = ctx.nowIso();
    const history = safeHistory(existing.history_json);
    history.unshift(historyEntry(user, status !== existing.status ? 'STATUS_CHANGED' : 'CONTRACT_UPDATED', { from: existing.status, status, note: ctx.clean(body.changeNote, 200) || null }));
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(
        ctx.db,
        `UPDATE commercial_contracts SET title=?, status=?, start_date=?, end_date=?, contracted_insertions=?, terms_text=?, renewal_mode=?, notes=?, history_json=?, updated_at=? WHERE id=? AND organization_id=?`,
        [ctx.clean(body.title ?? existing.title, 140) || existing.title, status, nextStart, nextEnd, body.contractedInsertions !== undefined ? Math.max(0, Math.round(Number(body.contractedInsertions) || 0)) : existing.contracted_insertions, ctx.clean(body.termsText ?? existing.terms_text, 1200) || null, body.renewalMode === 'AUTO_REVIEW' ? 'AUTO_REVIEW' : (body.renewalMode === 'MANUAL' ? 'MANUAL' : existing.renewal_mode), ctx.clean(body.notes ?? existing.notes, 500) || null, JSON.stringify(history.slice(0, 60)), stamp, contractId, orgId]
      );
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'COMMERCIAL_CONTRACT_UPDATED', null, { organizationId: orgId, contractId, status });
    });
    const row = await ctx.get(ctx.db, `SELECT cc.*, adv.display_name AS advertiser_name, par.display_name AS partner_name, ac.name AS campaign_name, ac.playlist_id AS campaign_playlist_id
      FROM commercial_contracts cc LEFT JOIN commercial_profiles adv ON adv.id=cc.advertiser_profile_id LEFT JOIN commercial_profiles par ON par.id=cc.partner_profile_id LEFT JOIN ad_campaigns ac ON ac.id=cc.campaign_id WHERE cc.id=?`, [contractId]);
    return ctx.ok(res, { contract: await enrichContract(row) });
  }

  function addDays(dateStr, days) {
    const ms = Date.parse(`${dateStr}T00:00:00Z`);
    if (!Number.isFinite(ms)) return null;
    return new Date(ms + days * 86400_000).toISOString().slice(0, 10);
  }

  // Renovação: cria um novo contrato em rascunho para o período seguinte, com o mesmo pacote, e registra o vínculo nos dois.
  async function renewCommercialContract(req, res, orgId, contractId) {
    const user = req.session.user;
    if (!isManager(user)) return ctx.fail(res, 403, 'COMMERCIAL_FORBIDDEN', 'Somente gestores podem renovar contratos.');
    const existing = await ctx.get(ctx.db, 'SELECT * FROM commercial_contracts WHERE id=? AND organization_id=?', [contractId, orgId]);
    if (!existing) return ctx.fail(res, 404, 'CONTRACT_NOT_FOUND', 'Contrato não encontrado.');
    if (existing.status === 'CANCELLED' || existing.status === 'DRAFT') return ctx.fail(res, 409, 'CONTRACT_RENEW_INVALID', 'Só contratos ativos, suspensos ou concluídos podem ser renovados.');
    const already = await ctx.get(ctx.db, "SELECT contract_code FROM commercial_contracts WHERE organization_id=? AND renewed_from_contract_id=? AND status!='CANCELLED'", [orgId, contractId]);
    if (already) return ctx.fail(res, 409, 'CONTRACT_ALREADY_RENEWED', `Este contrato já foi renovado (${already.contract_code}).`);
    const body = req.body || {};
    const lengthDays = existing.start_date && existing.end_date
      ? Math.max(1, Math.round((Date.parse(`${existing.end_date}T00:00:00Z`) - Date.parse(`${existing.start_date}T00:00:00Z`)) / 86400_000) + 1)
      : 30;
    const startDate = ctx.clean(body.startDate, 10) || (existing.end_date ? addDays(existing.end_date, 1) : new Date().toISOString().slice(0, 10));
    const endDate = ctx.clean(body.endDate, 10) || addDays(startDate, lengthDays - 1);
    if (!startDate || !endDate || startDate > endDate) return ctx.fail(res, 400, 'CONTRACT_PERIOD_INVALID', 'Período de renovação inválido.');
    const insertions = body.contractedInsertions !== undefined ? Math.max(0, Math.round(Number(body.contractedInsertions) || 0)) : Number(existing.contracted_insertions || 0);
    const valueCents = body.contractedValue !== undefined ? Math.max(0, Math.round((Number(body.contractedValue) || 0) * 100)) : Number(existing.contracted_value_cents || 0);
    const newId = ctx.id();
    const code = await nextContractCode(orgId);
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, `INSERT INTO commercial_contracts(id,organization_id,advertiser_profile_id,partner_profile_id,proposal_id,campaign_id,contract_code,title,status,start_date,end_date,contracted_insertions,contracted_value_cents,currency_code,terminal_ids_json,region_label,terms_text,renewal_mode,notes,history_json,renewed_from_contract_id,created_by,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,'DRAFT',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [newId, orgId, existing.advertiser_profile_id, existing.partner_profile_id, existing.proposal_id, existing.campaign_id, code, existing.title, startDate, endDate, insertions, valueCents, existing.currency_code || 'BRL', existing.terminal_ids_json || '[]', existing.region_label, existing.terms_text, existing.renewal_mode || 'MANUAL', existing.notes,
          JSON.stringify([historyEntry(user, 'CONTRACT_RENEWAL_CREATED', { status: 'DRAFT', note: `Renovação de ${existing.contract_code}` })]), contractId, user.id, stamp, stamp]);
      const history = safeHistory(existing.history_json);
      history.unshift(historyEntry(user, 'CONTRACT_RENEWED', { status: existing.status, note: `Renovado como ${code} (${startDate} a ${endDate})` }));
      await ctx.run(ctx.db, 'UPDATE commercial_contracts SET history_json=?, updated_at=? WHERE id=?', [JSON.stringify(history.slice(0, 60)), stamp, contractId]);
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'COMMERCIAL_CONTRACT_RENEWED', null, { organizationId: orgId, contractId, renewedContractId: newId, contractCode: code });
    });
    const row = await ctx.get(ctx.db, `SELECT cc.*, adv.display_name AS advertiser_name, par.display_name AS partner_name, ac.name AS campaign_name, ac.playlist_id AS campaign_playlist_id
      FROM commercial_contracts cc LEFT JOIN commercial_profiles adv ON adv.id=cc.advertiser_profile_id LEFT JOIN commercial_profiles par ON par.id=cc.partner_profile_id LEFT JOIN ad_campaigns ac ON ac.id=cc.campaign_id WHERE cc.id=?`, [newId]);
    return ctx.ok(res, { contract: await enrichContract(row), renewed_from: contractId });
  }

  // Documento do contrato (para PDF com a marca da empresa). Não é assinatura nem validação jurídica.
  async function getContractDocument(req, res, orgId, contractId) {
    const user = req.session.user;
    const row = await ctx.get(ctx.db, `SELECT cc.*, adv.display_name AS advertiser_name, adv.contact_email AS advertiser_email, par.display_name AS partner_name, ac.name AS campaign_name, ac.playlist_id AS campaign_playlist_id
      FROM commercial_contracts cc LEFT JOIN commercial_profiles adv ON adv.id=cc.advertiser_profile_id LEFT JOIN commercial_profiles par ON par.id=cc.partner_profile_id LEFT JOIN ad_campaigns ac ON ac.id=cc.campaign_id
      WHERE cc.id=? AND cc.organization_id=?`, [contractId, orgId]);
    if (!row || !proposalVisibleToUser(user, row)) return ctx.fail(res, 404, 'CONTRACT_NOT_FOUND', 'Contrato não encontrado.');
    const contract = await enrichContract(row);
    const screens = contract.terminal_ids.length
      ? await ctx.all(ctx.db, `SELECT id, name, location_label, status FROM terminals WHERE organization_id=? AND id IN (${contract.terminal_ids.map(() => '?').join(',')}) ORDER BY name COLLATE NOCASE`, [orgId, ...contract.terminal_ids])
      : [];
    return ctx.ok(res, { document: { contract, branding: await resolveBrandForDocument(orgId), screens, generated_at: ctx.nowIso(), timezone: 'America/Sao_Paulo', disclaimer: CONTRACT_DISCLAIMER } });
  }

  return {
    renewCommercialContract,
    getContractDocument,
    listCommercialProposals,
    createCommercialProposal,
    updateCommercialProposal,
    deleteCommercialProposal,
    convertProposalToCampaign,
    getProposalDocument,
    listCommercialContracts,
    createCommercialContract,
    updateCommercialContract
  };
};

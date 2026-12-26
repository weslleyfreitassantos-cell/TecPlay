// TecPlay Filas — Módulo Nativo de Gerenciamento de Atendimento com Licenciamento Independente.
// Segue estritamente o contrato de src/features/*.js: não lê propriedades de ctx na criação e exporta apenas funções.
module.exports = function create(ctx) {
  const PRIORITY_LEVELS = new Set(['NORMAL', 'PRIORITY', 'PRIORITY_80_PLUS']);
  const PRIORITY_POLICIES = new Set(['INTERLEAVE_2_TO_1', 'PRIORITY_FIRST', 'FIFO']);
  const FINISH_OUTCOMES = new Set(['COMPLETED', 'NO_SHOW', 'CANCELLED']);
  const sseSubscribers = new Map(); // unitId -> Set<res>
  const DESK_STATUSES = new Set(['OPEN', 'PAUSED', 'CLOSED']);
  // Estados de origem aceitos por cada resultado de encerramento.
  const FINISH_FROM = {
    COMPLETED: new Set(['CALLED', 'IN_SERVICE']),
    NO_SHOW: new Set(['CALLED']),
    CANCELLED: new Set(['WAITING', 'CALLED', 'IN_SERVICE'])
  };

  // Administrador de filas = Super Admin ou administrador da empresa. Atendente = editor da empresa.
  function isQueueAdmin(user) {
    if (!user) return false;
    if (user.role === 'SUPER_ADMIN') return true;
    const role = user.organizationRole || (user.role === 'TENANT_ADMIN' ? 'ADMIN' : null);
    return role === 'ADMIN';
  }
  function denyUnlessQueueAdmin(req, res) {
    if (isQueueAdmin(req.session?.user)) return false;
    ctx.fail(res, 403, 'QUEUE_ADMIN_REQUIRED', 'Somente o administrador da empresa pode alterar a configuração das filas.');
    return true;
  }
  function newPanelToken() { return ctx.crypto.randomBytes(24).toString('base64url'); }

  function localDayKeySaoPaulo() {
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
    const parts = Object.fromEntries(fmt.formatToParts(new Date()).map((p) => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  }

  function safeJsonArray(raw) {
    try {
      const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return Array.isArray(v) ? v.map(String).filter(Boolean) : [];
    } catch (_) { return []; }
  }

  function safeJsonObject(raw) {
    try {
      const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch (_) { return {}; }
  }

  function broadcastQueueEvent(unitId, eventName, payload) {
    const set = sseSubscribers.get(unitId);
    if (!set || !set.size) return;
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of set) {
      try { res.write(frame); } catch (_) { set.delete(res); }
    }
  }

  async function resolveQueueBranding(orgId) {
    const org = await ctx.get(ctx.db, 'SELECT id, name FROM organizations WHERE id=?', [orgId]);
    const resolved = await ctx.resolveOrganizationBranding(orgId);
    const pub = resolved?.branding && resolved?.organization ? ctx.publicOrganizationBranding(resolved.branding, resolved.organization.id) : null;
    return {
      organization_id: orgId,
      organization_name: org?.name || resolved?.organization?.name || 'Sistema',
      site_title: pub?.site_title || org?.name || 'Sistema',
      primary_color: pub?.studio_primary_color || '#2B6FD6',
      logo_url: pub?.studio_logo_url || pub?.login_logo_url || null
    };
  }

  async function getQueueSubscriptionRow(orgId) {
    if (!orgId) return null;
    const row = await ctx.get(ctx.db, 'SELECT * FROM queue_subscriptions WHERE organization_id=?', [orgId]);
    if (!row) return null;
    const expired = row.valid_until && Date.parse(row.valid_until) < Date.now();
    return {
      organization_id: row.organization_id,
      status: expired ? 'EXPIRED' : row.status,
      active: row.status === 'ACTIVE' && !expired,
      plan_name: row.plan_name || 'Filas',
      max_units: Number(row.max_units || 1),
      max_desks: Number(row.max_desks || 5),
      max_operators: Number(row.max_operators || 10),
      features: safeJsonObject(row.features_json),
      valid_until: row.valid_until || null,
      updated_at: row.updated_at
    };
  }

  async function hasActiveQueueSubscription(orgId) {
    const sub = await getQueueSubscriptionRow(orgId);
    return Boolean(sub?.active);
  }

  async function getQueueSubscription(req, res, orgId) {
    const sub = await getQueueSubscriptionRow(orgId);
    return ctx.ok(res, {
      licensed: Boolean(sub?.active),
      subscription: sub || {
        organization_id: orgId,
        status: 'SUSPENDED',
        active: false,
        plan_name: 'Filas (Não contratado)',
        max_units: 0,
        max_desks: 0,
        max_operators: 0,
        features: {},
        valid_until: null
      },
      licensing_note: 'O módulo TecPlay Filas possui autorização comercial independente das licenças de reprodução de telas.'
    });
  }

  async function saveQueueSubscription(req, res, orgId) {
    const user = req.session.user;
    if (user.role !== 'SUPER_ADMIN') {
      return ctx.fail(res, 403, 'QUEUE_SUBSCRIPTION_FORBIDDEN', 'Somente o Super Admin pode ativar ou alterar a assinatura comercial do TecPlay Filas.');
    }
    const org = await ctx.get(ctx.db, 'SELECT id FROM organizations WHERE id=?', [orgId]);
    if (!org) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const body = req.body || {};
    const statusRaw = ctx.clean(body.status, 20).toUpperCase();
    const status = ['ACTIVE', 'SUSPENDED', 'EXPIRED'].includes(statusRaw) ? statusRaw : 'ACTIVE';
    const planName = ctx.clean(body.planName || body.plan_name, 80) || 'Filas';
    const maxUnits = Math.max(1, Math.min(500, Math.round(Number(body.maxUnits ?? body.max_units ?? 3) || 3)));
    const maxDesks = Math.max(1, Math.min(1000, Math.round(Number(body.maxDesks ?? body.max_desks ?? 10) || 10)));
    const maxOperators = Math.max(1, Math.min(2000, Math.round(Number(body.maxOperators ?? body.max_operators ?? 20) || 20)));
    const validUntil = ctx.clean(body.validUntil || body.valid_until, 30) || null;
    const features = {
      qr_checkin: true,
      totem_mode: true,
      tts_voice: true,
      advanced_reports: true,
      multi_stage_transfer: true,
      ...safeJsonObject(body.features)
    };
    const stamp = ctx.nowIso();

    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(
        ctx.db,
        `INSERT INTO queue_subscriptions(organization_id,status,plan_name,max_units,max_desks,max_operators,features_json,valid_until,updated_by,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(organization_id) DO UPDATE SET status=excluded.status, plan_name=excluded.plan_name, max_units=excluded.max_units, max_desks=excluded.max_desks, max_operators=excluded.max_operators, features_json=excluded.features_json, valid_until=excluded.valid_until, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
        [orgId, status, planName, maxUnits, maxDesks, maxOperators, JSON.stringify(features), validUntil, user.id, stamp]
      );
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'QUEUE_SUBSCRIPTION_UPDATED', null, {
        organizationId: orgId, status, planName, maxUnits, maxDesks, maxOperators, validUntil
      });
    });

    const sub = await getQueueSubscriptionRow(orgId);
    return ctx.ok(res, { licensed: Boolean(sub?.active), subscription: sub });
  }

  async function listQueueUnits(req, res, orgId) {
    const units = await ctx.all(ctx.db, `SELECT u.*,
      (SELECT COUNT(*) FROM queue_services s WHERE s.unit_id=u.id AND s.status='ACTIVE') AS services_count,
      (SELECT COUNT(*) FROM queue_desks d WHERE d.unit_id=u.id) AS desks_count,
      (SELECT COUNT(*) FROM queue_tickets t WHERE t.unit_id=u.id AND t.status='WAITING') AS waiting_count
      FROM queue_units u WHERE u.organization_id=? ORDER BY u.name COLLATE NOCASE`, [orgId]);
    return ctx.ok(res, { units });
  }

  async function createQueueUnit(req, res, orgId) {
    if (denyUnlessQueueAdmin(req, res)) return undefined;
    const sub = await getQueueSubscriptionRow(orgId);
    if (!sub?.active) return ctx.fail(res, 403, 'QUEUE_MODULE_NOT_LICENSED', 'Módulo TecPlay Filas não contratado ou expirado.');
    const countRow = await ctx.get(ctx.db, "SELECT COUNT(*) AS cnt FROM queue_units WHERE organization_id=? AND status='ACTIVE'", [orgId]);
    if (Number(countRow?.cnt || 0) >= sub.max_units) {
      return ctx.fail(res, 409, 'QUEUE_UNIT_LIMIT_REACHED', `Limite de unidades (${sub.max_units}) atingido na assinatura atual do TecPlay Filas.`);
    }
    const name = ctx.clean(req.body?.name, 120);
    if (!name) return ctx.fail(res, 400, 'QUEUE_UNIT_NAME_REQUIRED', 'Informe o nome da unidade.');
    const id = ctx.id();
    const stamp = ctx.nowIso();
    await ctx.run(
      ctx.db,
      `INSERT INTO queue_units(id,organization_id,name,location_label,timezone,status,created_at,updated_at) VALUES(?,?,?,?,'America/Sao_Paulo','ACTIVE',?,?)`,
      [id, orgId, name, ctx.clean(req.body?.locationLabel || req.body?.location_label, 120) || null, stamp, stamp]
    );
    const unit = await ctx.get(ctx.db, 'SELECT * FROM queue_units WHERE id=?', [id]);
    return ctx.ok(res, { unit });
  }

  async function listQueueServices(req, res, orgId) {
    const unitId = ctx.clean(req.query.unitId, 100);
    const clauses = ['s.organization_id=?'];
    const params = [orgId];
    if (unitId) { clauses.push('s.unit_id=?'); params.push(unitId); }
    const services = await ctx.all(ctx.db, `SELECT s.*, u.name AS unit_name,
      (SELECT COUNT(*) FROM queue_tickets t WHERE t.service_id=s.id AND t.status='WAITING') AS waiting_count
      FROM queue_services s JOIN queue_units u ON u.id=s.unit_id
      WHERE ${clauses.join(' AND ')} ORDER BY s.prefix, s.name COLLATE NOCASE`, params);
    return ctx.ok(res, { services });
  }

  async function createQueueService(req, res, orgId) {
    if (denyUnlessQueueAdmin(req, res)) return undefined;
    const unitId = ctx.clean(req.body?.unitId || req.body?.unit_id, 100);
    const unit = await ctx.get(ctx.db, 'SELECT id FROM queue_units WHERE id=? AND organization_id=?', [unitId, orgId]);
    if (!unit) return ctx.fail(res, 404, 'QUEUE_UNIT_NOT_FOUND', 'Unidade não encontrada.');
    const name = ctx.clean(req.body?.name, 100);
    if (!name) return ctx.fail(res, 400, 'QUEUE_SERVICE_NAME_REQUIRED', 'Informe o nome do serviço.');
    const prefix = (ctx.clean(req.body?.prefix, 4).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'A').slice(0, 3);
    const policyRaw = ctx.clean(req.body?.priorityPolicy || req.body?.priority_policy, 30).toUpperCase();
    const policy = PRIORITY_POLICIES.has(policyRaw) ? policyRaw : 'INTERLEAVE_2_TO_1';
    const avgExpected = Math.max(30, Math.min(7200, Math.round(Number(req.body?.avgExpectedSeconds ?? 300) || 300)));
    const id = ctx.id();
    const stamp = ctx.nowIso();
    await ctx.run(
      ctx.db,
      `INSERT INTO queue_services(id,organization_id,unit_id,name,prefix,priority_policy,avg_expected_seconds,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'ACTIVE',?,?)`,
      [id, orgId, unitId, name, prefix, policy, avgExpected, stamp, stamp]
    );
    const service = await ctx.get(ctx.db, 'SELECT * FROM queue_services WHERE id=?', [id]);
    return ctx.ok(res, { service });
  }

  async function listQueueDesks(req, res, orgId) {
    const unitId = ctx.clean(req.query.unitId, 100);
    const clauses = ['d.organization_id=?'];
    const params = [orgId];
    if (unitId) { clauses.push('d.unit_id=?'); params.push(unitId); }
    const rows = await ctx.all(ctx.db, `SELECT d.*, u.name AS unit_name, usr.name AS operator_name,
      t.display_code AS current_ticket_code, t.status AS current_ticket_status, t.priority AS current_ticket_priority, s.name AS current_service_name
      FROM queue_desks d
      JOIN queue_units u ON u.id=d.unit_id
      LEFT JOIN users usr ON usr.id=d.operator_user_id
      LEFT JOIN queue_tickets t ON t.id=d.current_ticket_id
      LEFT JOIN queue_services s ON s.id=t.service_id
      WHERE ${clauses.join(' AND ')} ORDER BY d.name COLLATE NOCASE`, params);
    return ctx.ok(res, { desks: rows.map((r) => ({ ...r, service_ids: safeJsonArray(r.service_ids_json) })) });
  }

  async function createQueueDesk(req, res, orgId) {
    if (denyUnlessQueueAdmin(req, res)) return undefined;
    const sub = await getQueueSubscriptionRow(orgId);
    if (!sub?.active) return ctx.fail(res, 403, 'QUEUE_MODULE_NOT_LICENSED', 'Módulo TecPlay Filas não contratado ou expirado.');
    const deskCount = await ctx.get(ctx.db, 'SELECT COUNT(*) AS cnt FROM queue_desks WHERE organization_id=?', [orgId]);
    if (Number(deskCount?.cnt || 0) >= sub.max_desks) {
      return ctx.fail(res, 409, 'QUEUE_DESK_LIMIT_REACHED', `Limite de guichês (${sub.max_desks}) atingido na assinatura atual.`);
    }
    const unitId = ctx.clean(req.body?.unitId || req.body?.unit_id, 100);
    const unit = await ctx.get(ctx.db, 'SELECT id FROM queue_units WHERE id=? AND organization_id=?', [unitId, orgId]);
    if (!unit) return ctx.fail(res, 404, 'QUEUE_UNIT_NOT_FOUND', 'Unidade não encontrada.');
    const name = ctx.clean(req.body?.name, 80);
    if (!name) return ctx.fail(res, 400, 'QUEUE_DESK_NAME_REQUIRED', 'Informe o nome do guichê/sala.');
    const serviceIds = safeJsonArray(req.body?.serviceIds || req.body?.service_ids);
    const id = ctx.id();
    const stamp = ctx.nowIso();
    await ctx.run(
      ctx.db,
      `INSERT INTO queue_desks(id,organization_id,unit_id,name,operator_user_id,service_ids_json,status,current_ticket_id,created_at,updated_at) VALUES(?,?,?,?,?,?,'OPEN',NULL,?,?)`,
      [id, orgId, unitId, name, ctx.clean(req.body?.operatorUserId, 100) || null, JSON.stringify(serviceIds), stamp, stamp]
    );
    const desk = await ctx.get(ctx.db, 'SELECT * FROM queue_desks WHERE id=?', [id]);
    return ctx.ok(res, { desk: { ...desk, service_ids: serviceIds } });
  }

  async function emitQueueTicket(req, res, orgId, unitId) {
    const unit = await ctx.get(ctx.db, "SELECT id, name FROM queue_units WHERE id=? AND organization_id=? AND status='ACTIVE'", [unitId, orgId]);
    if (!unit) return ctx.fail(res, 404, 'QUEUE_UNIT_NOT_FOUND', 'Unidade ativa não encontrada.');
    const serviceId = ctx.clean(req.body?.serviceId || req.body?.service_id, 100);
    const service = await ctx.get(ctx.db, "SELECT * FROM queue_services WHERE id=? AND unit_id=? AND organization_id=? AND status='ACTIVE'", [serviceId, unitId, orgId]);
    if (!service) return ctx.fail(res, 404, 'QUEUE_SERVICE_NOT_FOUND', 'Serviço ativo não encontrado nesta unidade.');

    const prioRaw = ctx.clean(req.body?.priority, 20).toUpperCase();
    const priority = PRIORITY_LEVELS.has(prioRaw) ? prioRaw : 'NORMAL';
    const notes = ctx.clean(req.body?.notes, 200) || null;
    const dayKey = localDayKeySaoPaulo();
    const ticketId = ctx.id();
    const stamp = ctx.nowIso();
    let seqNumber = 1;
    let displayCode = '';

    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(
        ctx.db,
        `INSERT INTO queue_counters(unit_id,service_id,day_key,last_seq) VALUES(?,?,?,1)
         ON CONFLICT(unit_id,service_id,day_key) DO UPDATE SET last_seq=last_seq+1`,
        [unitId, serviceId, dayKey]
      );
      const cRow = await ctx.get(ctx.db, 'SELECT last_seq FROM queue_counters WHERE unit_id=? AND service_id=? AND day_key=?', [unitId, serviceId, dayKey]);
      seqNumber = Number(cRow?.last_seq || 1);
      const prioTag = priority === 'PRIORITY_80_PLUS' ? 'P80-' : (priority === 'PRIORITY' ? 'P-' : '');
      displayCode = `${prioTag}${service.prefix}${String(seqNumber).padStart(3, '0')}`;

      await ctx.run(
        ctx.db,
        `INSERT INTO queue_tickets(id,organization_id,unit_id,service_id,desk_id,operator_user_id,display_code,seq_number,priority,status,recall_count,issued_at,notes,created_at,updated_at)
         VALUES(?,?,?,?,NULL,NULL,?,?,?,'WAITING',0,?,?,?,?)`,
        [ticketId, orgId, unitId, serviceId, displayCode, seqNumber, priority, stamp, notes, stamp, stamp]
      );
      await ctx.run(
        ctx.db,
        `INSERT INTO queue_ticket_events(id,organization_id,ticket_id,desk_id,actor_user_id,actor_name,event_type,note,created_at)
         VALUES(?,?,?,NULL,?,?,'ISSUED',?,?)`,
        [ctx.id(), orgId, ticketId, req.session?.user?.id || null, req.session?.user?.name || 'Totem / Recepção', `${displayCode} (${priority})`, stamp]
      );
    }, 'IMMEDIATE');

    const ticket = await ctx.get(ctx.db, `SELECT t.*, s.name AS service_name, s.prefix AS service_prefix FROM queue_tickets t JOIN queue_services s ON s.id=t.service_id WHERE t.id=?`, [ticketId]);
    broadcastQueueEvent(unitId, 'ticket_issued', { ticket, emitted_at: stamp });
    return ctx.ok(res, { ticket });
  }

  async function callNextQueueTicket(req, res, orgId, deskId) {
    const user = req.session.user;
    const desk = await ctx.get(ctx.db, 'SELECT * FROM queue_desks WHERE id=? AND organization_id=?', [deskId, orgId]);
    if (!desk) return ctx.fail(res, 404, 'QUEUE_DESK_NOT_FOUND', 'Guichê não encontrado.');
    if (desk.status !== 'OPEN') return ctx.fail(res, 409, 'QUEUE_DESK_NOT_OPEN', 'Abra o guichê antes de chamar a próxima senha.');
    const allowedServices = safeJsonArray(desk.service_ids_json);
    const stamp = ctx.nowIso();
    let calledTicket = null;

    await ctx.withTransaction(ctx.db, async () => {
      // Se havia senha anterior aberta neste guichê em CALLED/IN_SERVICE e autoCompletePrevious !== false, encerra antes
      if (desk.current_ticket_id) {
        const prev = await ctx.get(ctx.db, "SELECT id, status FROM queue_tickets WHERE id=? AND status IN ('CALLED','IN_SERVICE')", [desk.current_ticket_id]);
        if (prev) {
          await ctx.run(ctx.db, "UPDATE queue_tickets SET status='COMPLETED', finished_at=?, updated_at=? WHERE id=?", [stamp, stamp, prev.id]);
          await ctx.run(ctx.db, `INSERT INTO queue_ticket_events(id,organization_id,ticket_id,desk_id,actor_user_id,actor_name,event_type,note,created_at) VALUES(?,?,?,?,?,?,'COMPLETED','Concluída automaticamente ao chamar próxima',?)`,
            [ctx.id(), orgId, prev.id, deskId, user.id, user.name || user.email, stamp]);
        }
      }

      const svcClause = allowedServices.length ? `AND t.service_id IN (${allowedServices.map(() => '?').join(',')})` : '';
      const svcParams = allowedServices.length ? allowedServices : [];
      const baseWhere = `t.organization_id=? AND t.unit_id=? AND t.status='WAITING' ${svcClause}`;
      const baseParams = [orgId, desk.unit_id, ...svcParams];
      const [p80, prio, norm, oldest] = await Promise.all([
        ctx.get(ctx.db, `SELECT t.*, s.priority_policy, s.name AS service_name FROM queue_tickets t JOIN queue_services s ON s.id=t.service_id WHERE ${baseWhere} AND t.priority='PRIORITY_80_PLUS' ORDER BY t.issued_at ASC, t.seq_number ASC LIMIT 1`, baseParams),
        ctx.get(ctx.db, `SELECT t.*, s.priority_policy, s.name AS service_name FROM queue_tickets t JOIN queue_services s ON s.id=t.service_id WHERE ${baseWhere} AND t.priority='PRIORITY' ORDER BY t.issued_at ASC, t.seq_number ASC LIMIT 1`, baseParams),
        ctx.get(ctx.db, `SELECT t.*, s.priority_policy, s.name AS service_name FROM queue_tickets t JOIN queue_services s ON s.id=t.service_id WHERE ${baseWhere} AND t.priority='NORMAL' ORDER BY t.issued_at ASC, t.seq_number ASC LIMIT 1`, baseParams),
        ctx.get(ctx.db, `SELECT t.*, s.priority_policy, s.name AS service_name FROM queue_tickets t JOIN queue_services s ON s.id=t.service_id WHERE ${baseWhere} ORDER BY t.issued_at ASC, t.seq_number ASC LIMIT 1`, baseParams)
      ]);

      if (!oldest) {
        await ctx.run(ctx.db, 'UPDATE queue_desks SET current_ticket_id=NULL, updated_at=? WHERE id=?', [stamp, deskId]);
        return;
      }

      // Política de prioridade: 80+ sempre primeiro (Lei 13.466/2017); depois intercala 2 prioritárias para 1 comum ou prioridade estrita ou FIFO
      const policy = (p80 || prio || norm || oldest).priority_policy || 'INTERLEAVE_2_TO_1';
      let chosen = null;

      if (p80) {
        chosen = p80;
      } else if (policy === 'FIFO') {
        chosen = oldest;
      } else if (policy === 'PRIORITY_FIRST') {
        chosen = prio || norm || oldest;
      } else {
        // INTERLEAVE_2_TO_1: verifica as 2 últimas chamadas da unidade
        const recent = await ctx.all(ctx.db, `SELECT priority FROM queue_tickets WHERE organization_id=? AND unit_id=? AND called_at IS NOT NULL ORDER BY called_at DESC LIMIT 2`, [orgId, desk.unit_id]);
        const lastTwoPriority = recent.length === 2 && recent.every((r) => r.priority !== 'NORMAL');
        chosen = (lastTwoPriority && norm) ? norm : (prio || norm || oldest);
      }

      const upd = await ctx.run(
        ctx.db,
        "UPDATE queue_tickets SET status='CALLED', desk_id=?, operator_user_id=?, called_at=?, updated_at=? WHERE id=? AND status='WAITING'",
        [deskId, user.id, stamp, stamp, chosen.id]
      );
      if (!upd.changes) return;

      await ctx.run(ctx.db, 'UPDATE queue_desks SET current_ticket_id=?, operator_user_id=?, updated_at=? WHERE id=?', [chosen.id, user.id, stamp, deskId]);
      await ctx.run(
        ctx.db,
        `INSERT INTO queue_ticket_events(id,organization_id,ticket_id,desk_id,actor_user_id,actor_name,event_type,note,created_at) VALUES(?,?,?,?,?,?,'CALLED',?,?)`,
        [ctx.id(), orgId, chosen.id, deskId, user.id, user.name || user.email, `Chamada no ${desk.name}`, stamp]
      );
      calledTicket = { ...chosen, status: 'CALLED', desk_id: deskId, desk_name: desk.name, called_at: stamp };
    }, 'IMMEDIATE');

    if (!calledTicket) return ctx.ok(res, { ticket: null, empty: true, message: 'Nenhuma senha aguardando para este guichê.' });
    broadcastQueueEvent(desk.unit_id, 'ticket_called', {
      ticket_id: calledTicket.id,
      ticket_code: calledTicket.display_code,
      priority: calledTicket.priority,
      service_name: calledTicket.service_name,
      desk_label: desk.name,
      announcement_text: `Senha ${calledTicket.display_code}, comparecer ao ${desk.name}`,
      emitted_at: stamp
    });
    return ctx.ok(res, { ticket: calledTicket });
  }

  async function recallQueueTicket(req, res, orgId, ticketId) {
    const user = req.session.user;
    const ticket = await ctx.get(ctx.db, `SELECT t.*, s.name AS service_name, d.name AS desk_name
      FROM queue_tickets t JOIN queue_services s ON s.id=t.service_id LEFT JOIN queue_desks d ON d.id=t.desk_id
      WHERE t.id=? AND t.organization_id=?`, [ticketId, orgId]);
    if (!ticket) return ctx.fail(res, 404, 'QUEUE_TICKET_NOT_FOUND', 'Senha não encontrada.');
    if (!['CALLED', 'IN_SERVICE'].includes(ticket.status)) {
      return ctx.fail(res, 409, 'QUEUE_TICKET_STATE_INVALID', 'Somente senhas chamadas podem ser rechamadas.');
    }
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, 'UPDATE queue_tickets SET recall_count=recall_count+1, updated_at=? WHERE id=?', [stamp, ticketId]);
      await ctx.run(ctx.db, `INSERT INTO queue_ticket_events(id,organization_id,ticket_id,desk_id,actor_user_id,actor_name,event_type,note,created_at) VALUES(?,?,?,?,?,?,'RECALLED',?,?)`,
        [ctx.id(), orgId, ticketId, ticket.desk_id, user.id, user.name || user.email, `Rechamada #${Number(ticket.recall_count || 0) + 1}`, stamp]);
    });
    const updated = await ctx.get(ctx.db, 'SELECT * FROM queue_tickets WHERE id=?', [ticketId]);
    broadcastQueueEvent(ticket.unit_id, 'ticket_called', {
      ticket_id: ticket.id,
      ticket_code: ticket.display_code,
      priority: ticket.priority,
      service_name: ticket.service_name,
      desk_label: ticket.desk_name || 'Guichê',
      recall_count: updated.recall_count,
      announcement_text: `Rechamada: senha ${ticket.display_code}, comparecer ao ${ticket.desk_name || 'guichê'}`,
      emitted_at: stamp
    });
    return ctx.ok(res, { ticket: updated });
  }

  async function startQueueTicketService(req, res, orgId, ticketId) {
    const user = req.session.user;
    const ticket = await ctx.get(ctx.db, 'SELECT * FROM queue_tickets WHERE id=? AND organization_id=?', [ticketId, orgId]);
    if (!ticket) return ctx.fail(res, 404, 'QUEUE_TICKET_NOT_FOUND', 'Senha não encontrada.');
    if (ticket.status !== 'CALLED') return ctx.fail(res, 409, 'QUEUE_TICKET_STATE_INVALID', 'A senha precisa estar chamada para iniciar o atendimento.');
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      const upd = await ctx.run(ctx.db, "UPDATE queue_tickets SET status='IN_SERVICE', service_started_at=?, updated_at=? WHERE id=? AND status='CALLED'", [stamp, stamp, ticketId]);
      if (!upd.changes) throw Object.assign(new Error('A senha mudou de estado em outro guichê. Atualize a tela.'), { statusCode: 409, code: 'QUEUE_TICKET_STATE_CHANGED' });
      await ctx.run(ctx.db, `INSERT INTO queue_ticket_events(id,organization_id,ticket_id,desk_id,actor_user_id,actor_name,event_type,note,created_at) VALUES(?,?,?,?,?,?,'STARTED','Atendimento iniciado',?)`,
        [ctx.id(), orgId, ticketId, ticket.desk_id, user.id, user.name || user.email, stamp]);
    });
    const updated = await ctx.get(ctx.db, 'SELECT * FROM queue_tickets WHERE id=?', [ticketId]);
    return ctx.ok(res, { ticket: updated });
  }

  async function finishQueueTicket(req, res, orgId, ticketId) {
    const user = req.session.user;
    const ticket = await ctx.get(ctx.db, 'SELECT * FROM queue_tickets WHERE id=? AND organization_id=?', [ticketId, orgId]);
    if (!ticket) return ctx.fail(res, 404, 'QUEUE_TICKET_NOT_FOUND', 'Senha não encontrada.');
    const outcomeRaw = ctx.clean(req.body?.outcome || req.body?.status, 20).toUpperCase() || 'COMPLETED';
    if (!FINISH_OUTCOMES.has(outcomeRaw)) return ctx.fail(res, 400, 'QUEUE_OUTCOME_INVALID', 'Resultado inválido. Use COMPLETED, NO_SHOW ou CANCELLED.');
    if (!FINISH_FROM[outcomeRaw].has(ticket.status)) {
      return ctx.fail(res, 409, 'QUEUE_TICKET_STATE_INVALID', `A senha está ${ticket.status} e não pode ser encerrada como ${outcomeRaw}.`);
    }
    const stamp = ctx.nowIso();
    const note = ctx.clean(req.body?.note, 200) || null;
    await ctx.withTransaction(ctx.db, async () => {
      const startedAt = ticket.service_started_at || (outcomeRaw === 'COMPLETED' ? (ticket.called_at || stamp) : null);
      const upd = await ctx.run(ctx.db, 'UPDATE queue_tickets SET status=?, service_started_at=COALESCE(service_started_at, ?), finished_at=?, updated_at=? WHERE id=? AND status=?', [outcomeRaw, startedAt, stamp, stamp, ticketId, ticket.status]);
      if (!upd.changes) throw Object.assign(new Error('A senha mudou de estado em outro guichê. Atualize a tela.'), { statusCode: 409, code: 'QUEUE_TICKET_STATE_CHANGED' });
      if (ticket.desk_id) {
        await ctx.run(ctx.db, 'UPDATE queue_desks SET current_ticket_id=NULL, updated_at=? WHERE id=? AND current_ticket_id=?', [stamp, ticket.desk_id, ticketId]);
      }
      await ctx.run(ctx.db, `INSERT INTO queue_ticket_events(id,organization_id,ticket_id,desk_id,actor_user_id,actor_name,event_type,note,created_at) VALUES(?,?,?,?,?,?,?,?,?)`,
        [ctx.id(), orgId, ticketId, ticket.desk_id, user.id, user.name || user.email, outcomeRaw, note, stamp]);
    });
    const updated = await ctx.get(ctx.db, 'SELECT * FROM queue_tickets WHERE id=?', [ticketId]);
    broadcastQueueEvent(ticket.unit_id, 'ticket_finished', { ticket_id: ticketId, status: outcomeRaw, emitted_at: stamp });
    return ctx.ok(res, { ticket: updated });
  }

  async function transferQueueTicket(req, res, orgId, ticketId) {
    const user = req.session.user;
    const ticket = await ctx.get(ctx.db, 'SELECT * FROM queue_tickets WHERE id=? AND organization_id=?', [ticketId, orgId]);
    if (!ticket) return ctx.fail(res, 404, 'QUEUE_TICKET_NOT_FOUND', 'Senha não encontrada.');
    const targetServiceId = ctx.clean(req.body?.targetServiceId || req.body?.serviceId, 100);
    const targetService = await ctx.get(ctx.db, "SELECT id, name FROM queue_services WHERE id=? AND unit_id=? AND organization_id=? AND status='ACTIVE'", [targetServiceId, ticket.unit_id, orgId]);
    if (!targetService) return ctx.fail(res, 404, 'QUEUE_SERVICE_NOT_FOUND', 'Serviço de destino não encontrado nesta unidade.');
    if (!['WAITING', 'CALLED', 'IN_SERVICE'].includes(ticket.status)) {
      return ctx.fail(res, 409, 'QUEUE_TICKET_STATE_INVALID', 'Somente senhas em aberto podem ser transferidas.');
    }
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      if (ticket.desk_id) {
        await ctx.run(ctx.db, 'UPDATE queue_desks SET current_ticket_id=NULL, updated_at=? WHERE id=? AND current_ticket_id=?', [stamp, ticket.desk_id, ticketId]);
      }
      await ctx.run(ctx.db, "UPDATE queue_tickets SET service_id=?, desk_id=NULL, called_at=NULL, service_started_at=NULL, status='WAITING', updated_at=? WHERE id=?", [targetServiceId, stamp, ticketId]);
      await ctx.run(ctx.db, `INSERT INTO queue_ticket_events(id,organization_id,ticket_id,desk_id,actor_user_id,actor_name,event_type,note,created_at) VALUES(?,?,?,?,?,?,'TRANSFERRED',?,?)`,
        [ctx.id(), orgId, ticketId, ticket.desk_id, user.id, user.name || user.email, `Transferida para ${targetService.name}`, stamp]);
    });
    const updated = await ctx.get(ctx.db, 'SELECT * FROM queue_tickets WHERE id=?', [ticketId]);
    broadcastQueueEvent(ticket.unit_id, 'ticket_transferred', {
      ticket_id: ticketId,
      ticket_code: ticket.display_code,
      target_service_id: targetServiceId,
      target_service_name: targetService.name,
      emitted_at: stamp
    });
    return ctx.ok(res, { ticket: updated });
  }

  async function listQueueTickets(req, res, orgId) {
    const unitId = ctx.clean(req.query.unitId, 100);
    const status = ctx.clean(req.query.status, 20).toUpperCase();
    const clauses = ['t.organization_id=?'];
    const params = [orgId];
    if (unitId) { clauses.push('t.unit_id=?'); params.push(unitId); }
    if (status) { clauses.push('t.status=?'); params.push(status); }
    const tickets = await ctx.all(ctx.db, `SELECT t.*, s.name AS service_name, s.prefix AS service_prefix, d.name AS desk_name
      FROM queue_tickets t
      JOIN queue_services s ON s.id=t.service_id
      LEFT JOIN queue_desks d ON d.id=t.desk_id
      WHERE ${clauses.join(' AND ')} ORDER BY t.issued_at DESC LIMIT 120`, params);
    return ctx.ok(res, { tickets });
  }

  async function getQueuePanelSnapshot(req, res, orgId, unitId) {
    const unit = await ctx.get(ctx.db, 'SELECT * FROM queue_units WHERE id=? AND organization_id=?', [unitId, orgId]);
    if (!unit) return ctx.fail(res, 404, 'QUEUE_UNIT_NOT_FOUND', 'Unidade não encontrada.');
    const snapshot = await buildPanelSnapshot(orgId, unit);
    return ctx.ok(res, { ...snapshot, unit: { ...snapshot.unit, panel_token: unit.panel_token || null } });
  }

  // Dados do painel sem nenhum dado pessoal: só código da senha, serviço e guichê.
  async function buildPanelSnapshot(orgId, unitRow) {
    const unit = { id: unitRow.id, name: unitRow.name, location_label: unitRow.location_label, status: unitRow.status, timezone: unitRow.timezone };
    const unitId = unitRow.id;
    const branding = await resolveQueueBranding(orgId);
    const currentCalls = await ctx.all(ctx.db, `SELECT t.id, t.display_code, t.priority, t.status, t.called_at, t.recall_count,
      s.name AS service_name, d.name AS desk_name
      FROM queue_tickets t JOIN queue_services s ON s.id=t.service_id LEFT JOIN queue_desks d ON d.id=t.desk_id
      WHERE t.organization_id=? AND t.unit_id=? AND t.status IN ('CALLED','IN_SERVICE')
      ORDER BY t.updated_at DESC LIMIT 6`, [orgId, unitId]);
    const recentCalls = await ctx.all(ctx.db, `SELECT t.id, t.display_code, t.priority, t.status, t.called_at,
      s.name AS service_name, d.name AS desk_name
      FROM queue_tickets t JOIN queue_services s ON s.id=t.service_id LEFT JOIN queue_desks d ON d.id=t.desk_id
      WHERE t.organization_id=? AND t.unit_id=? AND t.called_at IS NOT NULL
      ORDER BY t.called_at DESC LIMIT 8`, [orgId, unitId]);
    const waitRow = await ctx.get(ctx.db, "SELECT COUNT(*) AS cnt FROM queue_tickets WHERE organization_id=? AND unit_id=? AND status='WAITING'", [orgId, unitId]);
    return {
      unit,
      branding,
      current_calls: currentCalls,
      recent_calls: recentCalls,
      waiting_count: Number(waitRow?.cnt || 0),
      updated_at: ctx.nowIso(),
      platform_note: 'Painel validado em navegador web (16:9 e 9:16). Integração nativa ao APK Android Player permanece planejada conforme contrato manifest.queue_panel.'
    };
  }

  function subscribeUnitStream(req, res, unitId) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    if (!sseSubscribers.has(unitId)) sseSubscribers.set(unitId, new Set());
    sseSubscribers.get(unitId).add(res);
    res.write(`event: connected\ndata: ${JSON.stringify({ unit_id: unitId, at: ctx.nowIso() })}\n\n`);
    const timer = setInterval(() => {
      try { res.write(`event: heartbeat\ndata: ${JSON.stringify({ at: ctx.nowIso() })}\n\n`); } catch (_) {}
    }, 25_000);
    req.on('close', () => {
      clearInterval(timer);
      sseSubscribers.get(unitId)?.delete(res);
    });
    return undefined;
  }

  async function unitByPanelToken(token) {
    const clean = ctx.clean(token, 80);
    if (!clean || clean.length < 20) return null;
    const unit = await ctx.get(ctx.db, "SELECT * FROM queue_units WHERE panel_token=? AND status='ACTIVE'", [clean]);
    if (!unit) return null;
    if (!(await hasActiveQueueSubscription(unit.organization_id))) return null;
    return unit;
  }

  async function publicPanelSnapshot(req, res) {
    const unit = await unitByPanelToken(req.params.token);
    if (!unit) return ctx.fail(res, 404, 'QUEUE_PANEL_NOT_FOUND', 'Painel não encontrado, desativado ou sem assinatura ativa.');
    res.set('Cache-Control', 'no-store');
    const snapshot = await buildPanelSnapshot(unit.organization_id, unit);
    const { organization_id: _hiddenOrg, ...branding } = snapshot.branding || {};
    return ctx.ok(res, { ...snapshot, branding });
  }

  async function publicPanelStream(req, res) {
    const unit = await unitByPanelToken(req.params.token);
    if (!unit) return ctx.fail(res, 404, 'QUEUE_PANEL_NOT_FOUND', 'Painel não encontrado, desativado ou sem assinatura ativa.');
    return subscribeUnitStream(req, res, unit.id);
  }

  async function rotateUnitPanelToken(req, res, orgId, unitId, revoke = false) {
    if (denyUnlessQueueAdmin(req, res)) return undefined;
    const unit = await ctx.get(ctx.db, 'SELECT id FROM queue_units WHERE id=? AND organization_id=?', [unitId, orgId]);
    if (!unit) return ctx.fail(res, 404, 'QUEUE_UNIT_NOT_FOUND', 'Unidade não encontrada.');
    const token = revoke ? null : newPanelToken();
    const stamp = ctx.nowIso();
    await ctx.run(ctx.db, 'UPDATE queue_units SET panel_token=?, updated_at=? WHERE id=?', [token, stamp, unitId]);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION', orgId, revoke ? 'QUEUE_PANEL_LINK_REVOKED' : 'QUEUE_PANEL_LINK_ISSUED', null, { organizationId: orgId, unitId });
    return ctx.ok(res, { unit_id: unitId, panel_token: token, panel_path: token ? `/filas/painel/${token}` : null });
  }

  async function updateQueueUnit(req, res, orgId, unitId) {
    if (denyUnlessQueueAdmin(req, res)) return undefined;
    const unit = await ctx.get(ctx.db, 'SELECT * FROM queue_units WHERE id=? AND organization_id=?', [unitId, orgId]);
    if (!unit) return ctx.fail(res, 404, 'QUEUE_UNIT_NOT_FOUND', 'Unidade não encontrada.');
    const body = req.body || {};
    const name = body.name !== undefined ? ctx.clean(body.name, 120) : unit.name;
    if (!name) return ctx.fail(res, 400, 'QUEUE_UNIT_NAME_REQUIRED', 'Informe o nome da unidade.');
    const location = body.locationLabel !== undefined || body.location_label !== undefined ? (ctx.clean(body.locationLabel ?? body.location_label, 120) || null) : unit.location_label;
    const statusRaw = ctx.clean(body.status, 20).toUpperCase();
    const status = ['ACTIVE', 'INACTIVE'].includes(statusRaw) ? statusRaw : unit.status;
    if (status === 'ACTIVE' && unit.status !== 'ACTIVE') {
      const sub = await getQueueSubscriptionRow(orgId);
      const countRow = await ctx.get(ctx.db, "SELECT COUNT(*) AS cnt FROM queue_units WHERE organization_id=? AND status='ACTIVE'", [orgId]);
      if (Number(countRow?.cnt || 0) >= Number(sub?.max_units || 0)) return ctx.fail(res, 409, 'QUEUE_UNIT_LIMIT_REACHED', `Limite de unidades (${sub?.max_units || 0}) atingido na assinatura atual do TecPlay Filas.`);
    }
    await ctx.run(ctx.db, 'UPDATE queue_units SET name=?, location_label=?, status=?, updated_at=? WHERE id=?', [name, location, status, ctx.nowIso(), unitId]);
    return ctx.ok(res, { unit: await ctx.get(ctx.db, 'SELECT * FROM queue_units WHERE id=?', [unitId]) });
  }

  async function updateQueueService(req, res, orgId, serviceId) {
    if (denyUnlessQueueAdmin(req, res)) return undefined;
    const service = await ctx.get(ctx.db, 'SELECT * FROM queue_services WHERE id=? AND organization_id=?', [serviceId, orgId]);
    if (!service) return ctx.fail(res, 404, 'QUEUE_SERVICE_NOT_FOUND', 'Serviço não encontrado.');
    const body = req.body || {};
    const name = body.name !== undefined ? ctx.clean(body.name, 100) : service.name;
    if (!name) return ctx.fail(res, 400, 'QUEUE_SERVICE_NAME_REQUIRED', 'Informe o nome do serviço.');
    const prefix = body.prefix !== undefined ? ((ctx.clean(body.prefix, 4).toUpperCase().replace(/[^A-Z0-9]/g, '') || service.prefix).slice(0, 3)) : service.prefix;
    const policyRaw = ctx.clean(body.priorityPolicy || body.priority_policy, 30).toUpperCase();
    const policy = PRIORITY_POLICIES.has(policyRaw) ? policyRaw : service.priority_policy;
    const avg = body.avgExpectedSeconds !== undefined ? Math.max(30, Math.min(7200, Math.round(Number(body.avgExpectedSeconds) || 300))) : service.avg_expected_seconds;
    const statusRaw = ctx.clean(body.status, 20).toUpperCase();
    const status = ['ACTIVE', 'INACTIVE'].includes(statusRaw) ? statusRaw : service.status;
    await ctx.run(ctx.db, 'UPDATE queue_services SET name=?, prefix=?, priority_policy=?, avg_expected_seconds=?, status=?, updated_at=? WHERE id=?', [name, prefix, policy, avg, status, ctx.nowIso(), serviceId]);
    return ctx.ok(res, { service: await ctx.get(ctx.db, 'SELECT * FROM queue_services WHERE id=?', [serviceId]) });
  }

  // Atendente abre, pausa ou fecha o próprio guichê; administrador altera nome, serviços e operador.
  async function updateQueueDesk(req, res, orgId, deskId) {
    const desk = await ctx.get(ctx.db, 'SELECT * FROM queue_desks WHERE id=? AND organization_id=?', [deskId, orgId]);
    if (!desk) return ctx.fail(res, 404, 'QUEUE_DESK_NOT_FOUND', 'Guichê não encontrado.');
    const body = req.body || {};
    const touchesConfig = ['name', 'serviceIds', 'service_ids', 'operatorUserId'].some((k) => body[k] !== undefined);
    if (touchesConfig && denyUnlessQueueAdmin(req, res)) return undefined;
    const statusRaw = ctx.clean(body.status, 20).toUpperCase();
    if (statusRaw && !DESK_STATUSES.has(statusRaw)) return ctx.fail(res, 400, 'QUEUE_DESK_STATUS_INVALID', 'Status inválido. Use OPEN, PAUSED ou CLOSED.');
    const status = statusRaw || desk.status;
    if (status === 'CLOSED' && desk.current_ticket_id) {
      const open = await ctx.get(ctx.db, "SELECT id FROM queue_tickets WHERE id=? AND status IN ('CALLED','IN_SERVICE')", [desk.current_ticket_id]);
      if (open) return ctx.fail(res, 409, 'QUEUE_DESK_HAS_OPEN_TICKET', 'Encerre ou transfira a senha em atendimento antes de fechar o guichê.');
    }
    const name = body.name !== undefined ? ctx.clean(body.name, 80) : desk.name;
    if (!name) return ctx.fail(res, 400, 'QUEUE_DESK_NAME_REQUIRED', 'Informe o nome do guichê/sala.');
    let serviceIds = safeJsonArray(desk.service_ids_json);
    if (body.serviceIds !== undefined || body.service_ids !== undefined) {
      serviceIds = safeJsonArray(body.serviceIds ?? body.service_ids);
      if (serviceIds.length) {
        const valid = await ctx.all(ctx.db, `SELECT id FROM queue_services WHERE organization_id=? AND unit_id=? AND id IN (${serviceIds.map(() => '?').join(',')})`, [orgId, desk.unit_id, ...serviceIds]);
        if (valid.length !== serviceIds.length) return ctx.fail(res, 400, 'QUEUE_SERVICE_NOT_FOUND', 'Algum serviço escolhido não pertence a esta unidade.');
      }
    }
    let operatorId = desk.operator_user_id;
    if (body.operatorUserId !== undefined) {
      operatorId = ctx.clean(body.operatorUserId, 100) || null;
      if (operatorId) {
        const member = await ctx.get(ctx.db, 'SELECT user_id FROM memberships WHERE user_id=? AND organization_id=?', [operatorId, orgId]);
        if (!member) return ctx.fail(res, 400, 'QUEUE_OPERATOR_INVALID', 'O operador precisa ser usuário desta empresa.');
      }
    }
    const stamp = ctx.nowIso();
    await ctx.run(ctx.db, 'UPDATE queue_desks SET name=?, service_ids_json=?, operator_user_id=?, status=?, updated_at=? WHERE id=?', [name, JSON.stringify(serviceIds), operatorId, status, stamp, deskId]);
    if (statusRaw && statusRaw !== desk.status) broadcastQueueEvent(desk.unit_id, 'desk_status', { desk_id: deskId, desk_label: name, status, emitted_at: stamp });
    const updated = await ctx.get(ctx.db, 'SELECT * FROM queue_desks WHERE id=?', [deskId]);
    return ctx.ok(res, { desk: { ...updated, service_ids: serviceIds } });
  }

  async function streamQueuePanelEvents(req, res, orgId, unitId) {
    const unit = await ctx.get(ctx.db, 'SELECT id FROM queue_units WHERE id=? AND organization_id=?', [unitId, orgId]);
    if (!unit) return ctx.fail(res, 404, 'QUEUE_UNIT_NOT_FOUND', 'Unidade não encontrada.');
    return subscribeUnitStream(req, res, unitId);
  }

  async function queueAnalyticsSummary(orgId, query = {}) {
    const sub = await getQueueSubscriptionRow(orgId);
    const clauses = ['t.organization_id=?'];
    const params = [orgId];
    const unitId = ctx.clean(query.unitId, 100);
    if (unitId) { clauses.push('t.unit_id=?'); params.push(unitId); }
    const fromIso = query.from ? ctx.reportBoundary(query.from) : null;
    const toIso = query.to ? ctx.reportBoundary(query.to, true) : null;
    if (fromIso) { clauses.push('t.issued_at>=?'); params.push(fromIso); }
    if (toIso) { clauses.push('t.issued_at<=?'); params.push(toIso); }

    const tickets = await ctx.all(ctx.db, `SELECT t.*, s.name AS service_name, d.name AS desk_name
      FROM queue_tickets t
      JOIN queue_services s ON s.id=t.service_id
      LEFT JOIN queue_desks d ON d.id=t.desk_id
      WHERE ${clauses.join(' AND ')} ORDER BY t.issued_at DESC LIMIT 5000`, params);

    let waitSum = 0, waitCnt = 0, maxWait = 0, srvSum = 0, srvCnt = 0;
    const byService = new Map();
    const byDesk = new Map();
    const byHour = new Map();
    const tzFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' });

    for (const tk of tickets) {
      const issuedMs = Date.parse(tk.issued_at);
      const calledMs = tk.called_at ? Date.parse(tk.called_at) : Number.NaN;
      const startMs = tk.service_started_at ? Date.parse(tk.service_started_at) : calledMs;
      const finMs = tk.finished_at ? Date.parse(tk.finished_at) : Number.NaN;
      let waitSec = null;
      if (Number.isFinite(issuedMs) && Number.isFinite(calledMs) && calledMs >= issuedMs) {
        waitSec = Math.round((calledMs - issuedMs) / 1000);
        waitSum += waitSec; waitCnt += 1;
        if (waitSec > maxWait) maxWait = waitSec;
      }
      if (tk.status === 'COMPLETED' && Number.isFinite(startMs) && Number.isFinite(finMs) && finMs >= startMs) {
        srvSum += Math.round((finMs - startMs) / 1000);
        srvCnt += 1;
      }
      const sEntry = byService.get(tk.service_id) || { service_id: tk.service_id, service_name: tk.service_name, issued: 0, completed: 0, waiting: 0, no_show: 0 };
      sEntry.issued += 1;
      if (tk.status === 'COMPLETED') sEntry.completed += 1;
      if (tk.status === 'WAITING') sEntry.waiting += 1;
      if (tk.status === 'NO_SHOW') sEntry.no_show += 1;
      byService.set(tk.service_id, sEntry);

      if (tk.desk_id) {
        const dEntry = byDesk.get(tk.desk_id) || { desk_id: tk.desk_id, desk_name: tk.desk_name || tk.desk_id, handled: 0, completed: 0, no_show: 0 };
        dEntry.handled += 1;
        if (tk.status === 'COMPLETED') dEntry.completed += 1;
        if (tk.status === 'NO_SHOW') dEntry.no_show += 1;
        byDesk.set(tk.desk_id, dEntry);
      }

      if (Number.isFinite(issuedMs)) {
        const hour = Number(tzFmt.formatToParts(new Date(issuedMs)).find((p) => p.type === 'hour')?.value || 0);
        byHour.set(hour, (byHour.get(hour) || 0) + 1);
      }
    }

    const issuedCount = tickets.length;
    const completedCount = tickets.filter((t) => t.status === 'COMPLETED').length;
    const waitingCount = tickets.filter((t) => t.status === 'WAITING').length;
    const inServiceCount = tickets.filter((t) => ['CALLED', 'IN_SERVICE'].includes(t.status)).length;
    const noShowCount = tickets.filter((t) => t.status === 'NO_SHOW').length;
    const cancelledCount = tickets.filter((t) => t.status === 'CANCELLED').length;

    return {
      licensed: Boolean(sub?.active),
      timezone: 'America/Sao_Paulo',
      summary: {
        issued_count: issuedCount,
        completed_count: completedCount,
        waiting_count: waitingCount,
        in_service_count: inServiceCount,
        no_show_count: noShowCount,
        cancelled_count: cancelledCount,
        avg_wait_seconds: waitCnt ? Math.round(waitSum / waitCnt) : 0,
        max_wait_seconds: maxWait,
        avg_service_seconds: srvCnt ? Math.round(srvSum / srvCnt) : 0
      },
      by_service: [...byService.values()].sort((a, b) => b.issued - a.issued),
      by_desk: [...byDesk.values()].sort((a, b) => b.handled - a.handled),
      by_hour: [...byHour.entries()].map(([hour, count]) => ({ hour, count })).sort((a, b) => a.hour - b.hour)
    };
  }

  return {
    hasActiveQueueSubscription,
    getQueueSubscription,
    saveQueueSubscription,
    listQueueUnits,
    createQueueUnit,
    listQueueServices,
    createQueueService,
    listQueueDesks,
    createQueueDesk,
    emitQueueTicket,
    callNextQueueTicket,
    recallQueueTicket,
    startQueueTicketService,
    finishQueueTicket,
    transferQueueTicket,
    listQueueTickets,
    getQueuePanelSnapshot,
    streamQueuePanelEvents,
    queueAnalyticsSummary,
    updateQueueUnit,
    updateQueueService,
    updateQueueDesk,
    rotateUnitPanelToken,
    publicPanelSnapshot,
    publicPanelStream,
    isQueueAdmin
  };
};

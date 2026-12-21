// Rotas do módulo nativo TecPlay Filas com middleware de assinatura comercial independente das licenças de telas.
module.exports = function register(ctx) {
  const filas = require('../features/tecplay-filas')(ctx);

  const requireQueueScope = [ctx.requireAuth, async (req, res, next) => {
    if (req.session.user?.commercialProfile) {
      return ctx.fail(res, 403, 'QUEUE_PROFILE_FORBIDDEN', 'Perfis comerciais externos não possuem acesso ao módulo TecPlay Filas.');
    }
    if (req.session.user?.role === 'SUPER_ADMIN') return next();
    if (!ctx.organizationId(req)) return ctx.fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'Empresa ativa obrigatória.');
    if (await ctx.isSuspendedOrganizationAccess(ctx.db, req.session.user?.organizationId, req.session.user?.customerId)) {
      return ctx.suspendedOrganizationResponse(res);
    }
    return next();
  }];

  const resolveQueueOrg = async (req, res) => {
    if (req.session.user?.role === 'SUPER_ADMIN') {
      const requested = ctx.clean(req.query.organizationId || req.body?.organizationId, 100);
      if (requested) {
        if (!(await ctx.organizationExists(requested))) { ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return null; }
        return requested;
      }
      const first = await ctx.get(ctx.db, "SELECT id FROM organizations WHERE type='CUSTOMER' AND status='ACTIVE' ORDER BY created_at LIMIT 1");
      return first?.id || null;
    }
    return ctx.organizationId(req);
  };

  const withQueueEntitlement = (handler) => async (req, res) => {
    try {
      const orgId = await resolveQueueOrg(req, res);
      if (!orgId) return res.headersSent ? undefined : ctx.fail(res, 400, 'ORGANIZATION_REQUIRED', 'Selecione uma empresa.');
      const licensed = await filas.hasActiveQueueSubscription(orgId);
      if (!licensed) {
        return ctx.fail(res, 403, 'QUEUE_MODULE_NOT_LICENSED', 'Módulo TecPlay Filas não contratado ou expirado para esta empresa. Licenças de tela não concedem acesso ao sistema de filas.');
      }
      return await handler(req, res, orgId);
    } catch (error) {
      return ctx.fail(res, error.statusCode || 500, error.code || 'QUEUE_MODULE_ERROR', error.message || 'Erro no módulo TecPlay Filas.');
    }
  };

  // Assinatura comercial independente do módulo Filas
  ctx.app.get('/api/org/queues/subscription', ...requireQueueScope, async (req, res) => {
    const orgId = await resolveQueueOrg(req, res);
    if (!orgId) return res.headersSent ? undefined : ctx.fail(res, 400, 'ORGANIZATION_REQUIRED', 'Selecione uma empresa.');
    return filas.getQueueSubscription(req, res, orgId);
  });
  ctx.app.put('/api/admin/organizations/:orgId/queue-subscription', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    try { return await filas.saveQueueSubscription(req, res, req.params.orgId); }
    catch (error) { return ctx.fail(res, error.statusCode || 500, error.code || 'QUEUE_SUBSCRIPTION_ERROR', error.message); }
  });

  // Administração de Unidades, Serviços e Guichês (exige assinatura Filas ativa)
  ctx.app.get('/api/org/queues/units', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.listQueueUnits(req, res, orgId)));
  ctx.app.post('/api/org/queues/units', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.createQueueUnit(req, res, orgId)));
  ctx.app.get('/api/org/queues/services', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.listQueueServices(req, res, orgId)));
  ctx.app.post('/api/org/queues/services', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.createQueueService(req, res, orgId)));
  ctx.app.get('/api/org/queues/desks', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.listQueueDesks(req, res, orgId)));
  ctx.app.post('/api/org/queues/desks', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.createQueueDesk(req, res, orgId)));

  ctx.app.patch('/api/org/queues/units/:unitId', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.updateQueueUnit(req, res, orgId, req.params.unitId)));
  ctx.app.patch('/api/org/queues/services/:serviceId', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.updateQueueService(req, res, orgId, req.params.serviceId)));
  ctx.app.patch('/api/org/queues/desks/:deskId', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.updateQueueDesk(req, res, orgId, req.params.deskId)));
  ctx.app.post('/api/org/queues/units/:unitId/panel-link', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.rotateUnitPanelToken(req, res, orgId, req.params.unitId, false)));
  ctx.app.delete('/api/org/queues/units/:unitId/panel-link', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.rotateUnitPanelToken(req, res, orgId, req.params.unitId, true)));

  // Motor Operacional de Senhas & Guichês
  ctx.app.get('/api/org/queues/tickets', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.listQueueTickets(req, res, orgId)));
  ctx.app.post('/api/org/queues/units/:unitId/tickets', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.emitQueueTicket(req, res, orgId, req.params.unitId)));
  ctx.app.post('/api/org/queues/desks/:deskId/call-next', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.callNextQueueTicket(req, res, orgId, req.params.deskId)));
  ctx.app.post('/api/org/queues/tickets/:ticketId/recall', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.recallQueueTicket(req, res, orgId, req.params.ticketId)));
  ctx.app.post('/api/org/queues/tickets/:ticketId/start', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.startQueueTicketService(req, res, orgId, req.params.ticketId)));
  ctx.app.post('/api/org/queues/tickets/:ticketId/finish', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.finishQueueTicket(req, res, orgId, req.params.ticketId)));
  ctx.app.post('/api/org/queues/tickets/:ticketId/transfer', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.transferQueueTicket(req, res, orgId, req.params.ticketId)));

  // Painel de Chamada Web (Snapshot + SSE) e Indicadores de Atendimento
  ctx.app.get('/api/org/queues/units/:unitId/panel', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.getQueuePanelSnapshot(req, res, orgId, req.params.unitId)));
  ctx.app.get('/api/org/queues/units/:unitId/stream', ...requireQueueScope, withQueueEntitlement((req, res, orgId) => filas.streamQueuePanelEvents(req, res, orgId, req.params.unitId)));
  ctx.app.get('/api/org/queues/analytics', ...requireQueueScope, withQueueEntitlement(async (req, res, orgId) => ctx.ok(res, await filas.queueAnalyticsSummary(orgId, req.query))));

  // Painel de chamada público (somente leitura, por link secreto da unidade): para TV ou navegador sem login.
  // Mostra apenas código da senha, serviço e guichê; o link pode ser trocado ou revogado pelo administrador.
  ctx.app.get('/filas/painel/:token', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    return res.sendFile(ctx.path.join(ctx.PUBLIC_DIR, 'queue-panel.html'));
  });
  // Limita tentativas de adivinhar links de painel (cada TV faz 1 leitura + 1 canal SSE por reconexão).
  ctx.app.use('/api/public/queues/panel', require('express-rate-limit').rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }));
  ctx.app.get('/api/public/queues/panel/:token', async (req, res) => {
    try { return await filas.publicPanelSnapshot(req, res); }
    catch (error) { return ctx.fail(res, 500, 'QUEUE_PANEL_ERROR', 'Não foi possível carregar o painel.'); }
  });
  ctx.app.get('/api/public/queues/panel/:token/stream', async (req, res) => {
    try { return await filas.publicPanelStream(req, res); }
    catch (error) { return ctx.fail(res, 500, 'QUEUE_PANEL_ERROR', 'Não foi possível abrir o canal do painel.'); }
  });
};

// Rotas: Expansão Comercial (Anunciantes, Credenciados, Campanhas Ads, Inventário), TecPlay Audience e TecPlay Analytics (BI + Central de Relatórios).
module.exports = function register(ctx) {
  const commercial = require('../features/ecossistema-comercial')(ctx);
  const proposalsContracts = require('../features/propostas-e-contratos')(ctx);
  const audience = require('../features/tecplay-audience')(ctx);
  const analytics = require('../features/tecplay-analytics')(ctx);
  const wlReports = require('../features/whitelabel-reports')(ctx);
  const powerbi = require('../features/powerbi-embeds')(ctx);
  const appearances = require('../features/campaign-appearances')(ctx);

  const requireCommercialScope = [ctx.requireAuth, async (req, res, next) => {
    if (req.session.user?.role === 'SUPER_ADMIN') return next();
    if (!ctx.organizationId(req)) return ctx.fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'Empresa ativa obrigatória.');
    if (await ctx.isSuspendedOrganizationAccess(ctx.db, req.session.user?.organizationId, req.session.user?.customerId)) {
      return ctx.suspendedOrganizationResponse(res);
    }
    return next();
  }];
  const resolveTargetOrg = async (req, res) => {
    if (req.session.user?.role === 'SUPER_ADMIN') {
      const requested = ctx.clean(req.query.organizationId || req.body?.organizationId, 100);
      if (requested) {
        if (!(await ctx.organizationExists(requested))) {
          ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
          return null;
        }
        return requested;
      }
      const first = await ctx.get(ctx.db, "SELECT id FROM organizations WHERE type='CUSTOMER' AND status='ACTIVE' ORDER BY created_at LIMIT 1");
      return first?.id || null;
    }
    return ctx.organizationId(req);
  };

  const withOrg = (handler) => async (req, res) => {
    try {
      const orgId = await resolveTargetOrg(req, res);
      if (!orgId) return res.headersSent ? undefined : ctx.fail(res, 400, 'ORGANIZATION_REQUIRED', 'Selecione uma empresa.');
      return await handler(req, res, orgId);
    } catch (error) {
      return ctx.fail(res, error.statusCode || 500, error.code || 'COMMERCIAL_MODULE_ERROR', error.message || 'Erro no módulo comercial.');
    }
  };

  // Perfis Comerciais (Anunciantes & Credenciados)
  ctx.app.get('/api/org/commercial/profiles', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.listCommercialProfiles(req, res, orgId)));
  ctx.app.post('/api/org/commercial/profiles', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.createCommercialProfile(req, res, orgId)));
  ctx.app.patch('/api/org/commercial/profiles/:profileId', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.updateCommercialProfile(req, res, orgId, req.params.profileId)));
  ctx.app.delete('/api/org/commercial/profiles/:profileId', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.deleteCommercialProfile(req, res, orgId, req.params.profileId)));
  ctx.app.post('/api/org/commercial/profiles/:profileId/portal-link', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.manageAdvertiserPortalLink(req, res, orgId, req.params.profileId)));

  // Campanhas Publicitárias + Aprovação de Material + Histórico + Duplicação/Renovação + Notificações
  ctx.app.get('/api/org/commercial/campaigns', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.listAdCampaigns(req, res, orgId)));
  ctx.app.post('/api/org/commercial/campaigns', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.createAdCampaign(req, res, orgId)));
  ctx.app.get('/api/org/commercial/campaigns/:campaignId', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.getAdCampaignDetail(req, res, orgId, req.params.campaignId)));
  ctx.app.patch('/api/org/commercial/campaigns/:campaignId', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.updateAdCampaign(req, res, orgId, req.params.campaignId)));
  ctx.app.post('/api/org/commercial/campaigns/:campaignId/status', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.transitionAdCampaignStatus(req, res, orgId, req.params.campaignId)));
  ctx.app.post('/api/org/commercial/campaigns/:campaignId/duplicate', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.duplicateAdCampaign(req, res, orgId, req.params.campaignId)));
  ctx.app.post('/api/org/commercial/campaigns/:campaignId/renew', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.renewAdCampaign(req, res, orgId, req.params.campaignId)));
  ctx.app.post('/api/org/commercial/campaigns/:campaignId/publish', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.publishAdCampaignToScreens(req, res, orgId, req.params.campaignId)));
  ctx.app.post('/api/org/commercial/campaigns/:campaignId/materials', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.submitCampaignMaterial(req, res, orgId, req.params.campaignId)));
  ctx.app.post('/api/org/commercial/campaigns/:campaignId/materials/:materialId/review', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.reviewCampaignMaterial(req, res, orgId, req.params.campaignId, req.params.materialId)));
  ctx.app.post('/api/org/commercial/campaigns/:campaignId/change-requests', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.requestCampaignChange(req, res, orgId, req.params.campaignId)));
  ctx.app.get('/api/org/commercial/campaigns/:campaignId/pop-report', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.getCampaignPopReport(req, res, orgId, req.params.campaignId)));
  ctx.app.post('/api/org/commercial/campaigns/:campaignId/pop-link', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.manageCampaignPopLink(req, res, orgId, req.params.campaignId)));
  const popRateLimit = require('express-rate-limit').rateLimit({ windowMs: 60_000, limit: 90, standardHeaders: true, legacyHeaders: false });
  ctx.app.get('/api/public/pop/:token', popRateLimit, (req, res) => commercial.publicCampaignPopJson(req, res));
  ctx.app.get('/pop/:token', popRateLimit, (req, res) => commercial.publicCampaignPopHtml(req, res));
  ctx.app.get('/api/public/advertiser/:token', popRateLimit, (req, res) => commercial.publicAdvertiserPortalJson(req, res));
  ctx.app.get('/portal/advertiser/:token', popRateLimit, (req, res) => commercial.publicAdvertiserPortalHtml(req, res));
  ctx.app.get('/api/org/commercial/notifications', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.listCommercialNotifications(req, res, orgId)));
  ctx.app.get('/api/org/commercial/partner-summary', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.partnerCommercialSummary(req, res, orgId)));

  // Propostas Comerciais e Contratos Publicitários (V3)
  ctx.app.get('/api/org/commercial/proposals', ...requireCommercialScope, withOrg((req, res, orgId) => proposalsContracts.listCommercialProposals(req, res, orgId)));
  ctx.app.post('/api/org/commercial/proposals', ...requireCommercialScope, withOrg((req, res, orgId) => proposalsContracts.createCommercialProposal(req, res, orgId)));
  ctx.app.patch('/api/org/commercial/proposals/:proposalId', ...requireCommercialScope, withOrg((req, res, orgId) => proposalsContracts.updateCommercialProposal(req, res, orgId, req.params.proposalId)));
  ctx.app.delete('/api/org/commercial/proposals/:proposalId', ...requireCommercialScope, withOrg((req, res, orgId) => proposalsContracts.deleteCommercialProposal(req, res, orgId, req.params.proposalId)));
  ctx.app.post('/api/org/commercial/proposals/:proposalId/convert', ...requireCommercialScope, withOrg((req, res, orgId) => proposalsContracts.convertProposalToCampaign(req, res, orgId, req.params.proposalId)));
  ctx.app.get('/api/org/commercial/proposals/:proposalId/document', ...requireCommercialScope, withOrg((req, res, orgId) => proposalsContracts.getProposalDocument(req, res, orgId, req.params.proposalId)));
  ctx.app.get('/api/org/commercial/contracts', ...requireCommercialScope, withOrg((req, res, orgId) => proposalsContracts.listCommercialContracts(req, res, orgId)));
  ctx.app.post('/api/org/commercial/contracts', ...requireCommercialScope, withOrg((req, res, orgId) => proposalsContracts.createCommercialContract(req, res, orgId)));
  ctx.app.post('/api/org/commercial/contracts/:contractId/renew', ...requireCommercialScope, withOrg((req, res, orgId) => proposalsContracts.renewCommercialContract(req, res, orgId, req.params.contractId)));
  ctx.app.get('/api/org/commercial/contracts/:contractId/document', ...requireCommercialScope, withOrg((req, res, orgId) => proposalsContracts.getContractDocument(req, res, orgId, req.params.contractId)));
  ctx.app.patch('/api/org/commercial/contracts/:contractId', ...requireCommercialScope, withOrg((req, res, orgId) => proposalsContracts.updateCommercialContract(req, res, orgId, req.params.contractId)));

  // Inventário Publicitário e Previsão de Ocupação SOV (#221)
  ctx.app.get('/api/org/commercial/inventory', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.adInventoryOverview(req, res, orgId)));
  ctx.app.get('/api/org/commercial/forecast', ...requireCommercialScope, withOrg((req, res, orgId) => commercial.adInventoryForecast(req, res, orgId)));

  // TecPlay Audience (Opt-in Privacy-by-Design + Ingestão Edge + Simulador Sintético)
  ctx.app.get('/api/org/audience/sensors', ...requireCommercialScope, withOrg((req, res, orgId) => audience.listAudienceSensorConfigs(req, res, orgId)));
  ctx.app.put('/api/org/audience/sensors/:terminalId', ...requireCommercialScope, withOrg((req, res, orgId) => audience.saveAudienceSensorConfig(req, res, orgId, req.params.terminalId)));
  ctx.app.get('/api/org/audience/summary', ...requireCommercialScope, withOrg(async (req, res, orgId) => ctx.ok(res, await audience.audienceSummaryForOrganization(orgId, req.query, req.session.user))));
  ctx.app.post('/api/org/audience/simulate', ...requireCommercialScope, withOrg((req, res, orgId) => audience.simulateAudienceMetrics(req, res, orgId)));
  ctx.app.post('/api/player/audience/metrics', ctx.deviceAuth.requireDevice, async (req, res) => {
    try { return await audience.ingestPlayerAudienceMetrics(req, res); }
    catch (error) { return ctx.fail(res, error.statusCode || 500, error.code || 'AUDIENCE_INGEST_ERROR', error.message || 'Falha ao registrar métricas de audiência.'); }
  });

  // TecPlay Analytics (BI Interativo) & Central de Relatórios
  ctx.app.get('/api/org/analytics/bi', ...requireCommercialScope, withOrg((req, res, orgId) => analytics.biAnalyticsDashboard(req, res, orgId)));
  ctx.app.get('/api/admin/analytics/bi', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    try {
      const target = ctx.clean(req.query.organizationId, 100) || null;
      if (target && !(await ctx.organizationExists(target))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
      return await analytics.biAnalyticsDashboard(req, res, target);
    } catch (error) {
      return ctx.fail(res, error.statusCode || 500, error.code || 'BI_ANALYTICS_ERROR', error.message || 'Erro ao carregar BI.');
    }
  });
  ctx.app.get('/api/org/bi/saved-views', ...requireCommercialScope, withOrg((req, res, orgId) => analytics.listSavedBiViews(req, res, orgId)));
  ctx.app.post('/api/org/bi/saved-views', ...requireCommercialScope, withOrg((req, res, orgId) => analytics.saveBiView(req, res, orgId)));
  ctx.app.delete('/api/org/bi/saved-views/:viewId', ...requireCommercialScope, withOrg((req, res, orgId) => analytics.deleteBiView(req, res, orgId, req.params.viewId)));
  // Campanhas/links do Power BI (cadastro por empresa + vínculo com playlists)
  ctx.app.get('/api/org/powerbi/reports', ...requireCommercialScope, withOrg((req, res, orgId) => powerbi.listReports(req, res, orgId)));
  ctx.app.post('/api/org/powerbi/reports', ...requireCommercialScope, withOrg((req, res, orgId) => powerbi.saveReport(req, res, orgId)));
  ctx.app.patch('/api/org/powerbi/reports/:reportId', ...requireCommercialScope, withOrg((req, res, orgId) => powerbi.saveReport(req, res, orgId, req.params.reportId)));
  ctx.app.delete('/api/org/powerbi/reports/:reportId', ...requireCommercialScope, withOrg((req, res, orgId) => powerbi.deleteReport(req, res, orgId, req.params.reportId)));
  ctx.app.post('/api/org/powerbi/reports/:reportId/playlists', ...requireCommercialScope, withOrg((req, res, orgId) => powerbi.attachReportToPlaylist(req, res, orgId, req.params.reportId)));
  ctx.app.delete('/api/org/powerbi/reports/:reportId/playlists/:playlistId', ...requireCommercialScope, withOrg((req, res, orgId) => powerbi.detachReportFromPlaylist(req, res, orgId, req.params.reportId, req.params.playlistId)));
  // Aparências por campanha (Previsão do tempo, Notícias): salvas pela empresa e reaplicadas em novas campanhas
  ctx.app.get('/api/org/campaign-appearances', ...requireCommercialScope, withOrg((req, res, orgId) => appearances.list(req, res, orgId)));
  ctx.app.post('/api/org/campaign-appearances', ...requireCommercialScope, withOrg((req, res, orgId) => appearances.save(req, res, orgId)));
  ctx.app.patch('/api/org/campaign-appearances/:appearanceId', ...requireCommercialScope, withOrg((req, res, orgId) => appearances.save(req, res, orgId, req.params.appearanceId)));
  ctx.app.delete('/api/org/campaign-appearances/:appearanceId', ...requireCommercialScope, withOrg((req, res, orgId) => appearances.remove(req, res, orgId, req.params.appearanceId)));
  ctx.app.get('/api/org/report-center/data', ...requireCommercialScope, withOrg(async (req, res, orgId) => {
    const canExport = await wlReports.userCanExportPlaybackReport(req);
    const advExport = req.session.user?.commercialProfile?.permissions?.exportReports !== false;
    if (!canExport || (req.session.user?.commercialProfile && !advExport)) {
      return ctx.fail(res, 403, 'PERMISSION_DENIED', 'Permissão insuficiente para acessar dados de exportação.');
    }
    return analytics.reportCenterDomainData(req, res, orgId);
  }));
  ctx.app.get('/api/org/report-center/export.csv', ...requireCommercialScope, withOrg(async (req, res, orgId) => {
    const canExport = await wlReports.userCanExportPlaybackReport(req);
    const advExport = req.session.user?.commercialProfile?.permissions?.exportReports !== false;
    if (!canExport || (req.session.user?.commercialProfile && !advExport)) {
      return ctx.fail(res, 403, 'PERMISSION_DENIED', 'Permissão insuficiente para exportar relatórios.');
    }
    return analytics.exportReportCenterCsv(req, res, orgId);
  }));
};

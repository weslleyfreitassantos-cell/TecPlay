// Rotas: contas (7 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  const express = require('express');
  const { createCompanyHandoff } = require('../shared/company-handoff');
  const { isPlatformManagedSubdomain, isReservedPlatformSubdomain } = require('../shared/domains');
  const handoff = createCompanyHandoff({ db: ctx.db, run: ctx.run, get: ctx.get });

  async function authorizedHandoffTarget(userId, sessionRole, organizationId) {
    const user = await ctx.get(ctx.db, 'SELECT * FROM users WHERE id=?', [userId]);
    if (!user || user.status !== 'ACTIVE' || user.role !== sessionRole) return null;
    const domain = await ctx.get(ctx.db, `SELECT d.hostname,d.status,o.id,o.name,o.type
      FROM organization_domains d JOIN organizations o ON o.id=d.organization_id
      WHERE o.id=? AND o.status='ACTIVE'`, [organizationId]);
    if (!domain || domain.status !== 'VERIFIED') return null;
    const login = await ctx.resolveLoginSession(user);
    if (!login || await ctx.isSuspendedOrganizationAccess(ctx.db, domain.id, user.customer_id)) return null;
    if (user.role !== 'SUPER_ADMIN') {
      const root = user.customer_id && `customer-${user.customer_id}`;
      if (user.role !== 'TENANT_ADMIN' || !root || login.organizationRootId !== root || login.organizationRole !== 'ADMIN') return null;
      const allowed = await ctx.get(ctx.db, `WITH RECURSIVE tree(id) AS (
        SELECT id FROM organizations WHERE id=? AND type='CUSTOMER' AND parent_organization_id IS NULL AND status='ACTIVE'
        UNION ALL SELECT o.id FROM organizations o JOIN tree t ON o.parent_organization_id=t.id WHERE o.status='ACTIVE'
      ) SELECT id FROM tree WHERE id=?`, [root, domain.id]);
      if (!allowed) return null;
    }
    return { user, domain, login };
  }

  ctx.app.post('/api/auth/company-handoff', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const session = req.session.user;
    if (!session) return ctx.fail(res, 401, 'AUTH_REQUIRED', 'Sessão expirada.');
    let origin;
    try {
      const parsed = new URL(req.get('origin'));
      const host = ctx.normalizeDomainHostname(req.get('x-techplay-host') || req.hostname);
      if (!host || parsed.hostname !== host || !['http:', 'https:'].includes(parsed.protocol) ||
          (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:')) throw new Error('origin');
      origin = parsed.origin;
    } catch (_) { return ctx.fail(res, 403, 'INVALID_ORIGIN', 'Origem inválida.'); }
    const target = await authorizedHandoffTarget(session.id, session.role, ctx.clean(req.body?.organizationId, 100));
    if (!target) return ctx.fail(res, 403, 'ORGANIZATION_SWITCH_FORBIDDEN', 'Acesso indisponível.');
    const hostname = ctx.normalizeDomainHostname(target.domain.hostname);
    // Domínios externos podem estar sob controle de terceiros. A seleção permanece no Studio atual.
    if (!isPlatformManagedSubdomain(hostname) || isReservedPlatformSubdomain(hostname)) return ctx.ok(res, { available: false });
    const ticket = await handoff.issue({ userId: session.id, role: session.role, organizationId: target.domain.id, hostname, origin });
    if (!ticket) return ctx.fail(res, 503, 'HANDOFF_BUSY', 'Tente novamente.');
    return ctx.ok(res, { available: true, hostname, code: ticket.code });
  });

  ctx.app.post('/api/auth/company-handoff/consume', express.urlencoded({ extended: false, limit: '2kb', inflate: false }), async (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    const hostname = ctx.normalizeDomainHostname(req.get('x-techplay-host') || req.hostname);
    const ticket = await handoff.consume(req.body?.code, hostname, req.get('origin'));
    if (!ticket) return ctx.fail(res, 403, 'HANDOFF_INVALID', 'Troca expirada. Volte ao Studio e tente novamente.');
    const target = await authorizedHandoffTarget(ticket.userId, ticket.role, ticket.organizationId);
    if (!target || target.domain.hostname !== hostname || !isPlatformManagedSubdomain(hostname) || isReservedPlatformSubdomain(hostname)) {
      return ctx.fail(res, 403, 'ORGANIZATION_SWITCH_FORBIDDEN', 'Acesso indisponível.');
    }
    const { domain, login } = target;
    const selected = { ...login, organizationId: domain.id, organizationName: domain.name, organizationType: domain.type };
    if (!req.session.tabUsers || typeof req.session.tabUsers !== 'object' || Array.isArray(req.session.tabUsers)) req.session.tabUsers = {};
    req.session.tabUsers[ticket.tabId] = selected;
    return res.redirect(303, `/?trocaEmpresa=1&companyTab=${encodeURIComponent(ticket.tabId)}`);
  });
  ctx.app.post('/api/org/users/:id/access-link', ctx.requireOrganizationRole('ADMIN'), async (req, res) => ctx.sendAccessLink(req, res, ctx.organizationId(req), req.params.id));
  ctx.app.post('/api/organizations/:orgId/users/:userId/access-link', ctx.requireManageableOrganizationAdmin(ctx.db), async (req, res) => ctx.sendAccessLink(req, res, req.params.orgId, req.params.userId));
  ctx.app.post('/api/auth/logout', (req, res) => ctx.clearTabSession(req, () => ctx.ok(res)));
  ctx.app.post('/api/auth/change-password', async (req, res) => {
    if (!req.session.user?.id) return ctx.fail(res, 401, 'AUTH_REQUIRED', 'Sessão expirada.');
    const user = await ctx.get(ctx.db, 'SELECT * FROM users WHERE id=? AND status=?', [req.session.user.id, 'ACTIVE']);
    const password = String(req.body?.password || '');
    const minimum = user && !user.email.includes('@') && user.role !== 'SUPER_ADMIN' ? 3 : 8;
    if (!user || !(await ctx.bcrypt.compare(String(req.body?.currentPassword || ''), user.password_hash))) return ctx.fail(res, 401, 'INVALID_CREDENTIALS', 'Senha atual inválida.');
    if (Array.from(password).length < minimum || Buffer.byteLength(password, 'utf8') > 72) return ctx.fail(res, 400, 'INVALID_PASSWORD', 'Senha fora dos limites permitidos.');
    const updated = await ctx.run(ctx.db, 'UPDATE users SET password_hash=?,session_version=session_version+1,updated_at=? WHERE id=? AND session_version=?', [await ctx.bcrypt.hash(password, 10), ctx.nowIso(), user.id, Number(user.session_version || 0)]);
    if (updated.changes !== 1) return ctx.fail(res, 409, 'SESSION_CHANGED', 'A sessão mudou. Entre novamente.');
    req.session.user.sessionVersion = Number(user.session_version || 0) + 1;
    return ctx.ok(res);
  });
  ctx.app.patch('/api/auth/profile', async (req, res) => {
    if (!req.session.user?.id) return ctx.fail(res, 401, 'AUTH_REQUIRED', 'Sessão expirada.');
    const name = ctx.clean(req.body?.name, 120);
    const avatar = req.body?.avatar == null || req.body.avatar === '' ? null : String(req.body.avatar);
    if (!name) return ctx.fail(res, 400, 'PROFILE_NAME_REQUIRED', 'Informe o nome do perfil.');
    if (avatar && (!/^data:image\/(png|jpeg|webp);base64,/i.test(avatar) || avatar.length > 8 * 1024 * 1024)) return ctx.fail(res, 400, 'PROFILE_AVATAR_INVALID', 'A foto deve ser PNG, JPG ou WEBP e ter até 6 MB.');
    await ctx.run(ctx.db, 'UPDATE users SET name=?, avatar_data=?, updated_at=? WHERE id=?', [name, avatar, ctx.nowIso(), req.session.user.id]);
    const user = await ctx.get(ctx.db, 'SELECT * FROM users WHERE id=?', [req.session.user.id]);
    req.session.user = { ...req.session.user, ...ctx.publicUser(user) };
    return ctx.ok(res, { user: req.session.user });
  });
  ctx.app.get('/api/auth/me', async (req, res) => {
    if (!req.session.user) return ctx.ok(res, { user: null });
    const user = await ctx.get(ctx.db, 'SELECT * FROM users WHERE id = ?', [req.session.user.id]);
    if (!user || user.status !== 'ACTIVE') return ctx.clearTabSession(req, () => ctx.ok(res, { user: null }));
    const resolved = await ctx.sessionOrganization(ctx.db, user, req.session.user);
    const membership = resolved.membership;
    const effectiveOrganizationId = resolved.effectiveOrganizationId;
    if (await ctx.isSuspendedOrganizationAccess(ctx.db, effectiveOrganizationId, user.customer_id)) return ctx.clearTabSession(req, () => ctx.suspendedOrganizationResponse(res));
    const organization = resolved.organization;
    const root = resolved.organizationRootId ? await ctx.get(ctx.db, 'SELECT name FROM organizations WHERE id=?', [resolved.organizationRootId]) : null;
    req.session.user = { ...ctx.publicUser(user), sessionVersion: Number(user.session_version || 0), organizationId: effectiveOrganizationId, organizationRootId: resolved.organizationRootId, organizationRootName: root?.name || null, organizationName: organization?.name || null, organizationType: organization?.type || null, organizationRole: membership?.role || null,
      // Perfil comercial (anunciante/credenciado) vem do login; /me não pode apagá-lo, senão o perfil externo vira usuário comum ao recarregar.
      ...(req.session.user.commercialProfile ? { commercialProfile: req.session.user.commercialProfile } : {}) };
    return ctx.ok(res, { user: req.session.user });
  });
  ctx.app.get('/api/auth/organization-for-host', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const session = req.session.user;
    if (!session) return ctx.fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.');
    const user = await ctx.get(ctx.db, 'SELECT id,role,status,customer_id FROM users WHERE id=?', [session.id]);
    if (!user || user.status !== 'ACTIVE' || user.role !== session.role) return ctx.fail(res, 403, 'FORBIDDEN', 'Acesso indisponível.');
    const hostname = ctx.normalizeDomainHostname(req.get('x-techplay-host') || req.hostname);
    const target = hostname && await ctx.get(ctx.db, `SELECT o.id,o.name FROM organization_domains d
      JOIN organizations o ON o.id=d.organization_id WHERE d.hostname=? AND d.status='VERIFIED' AND o.status='ACTIVE'`, [hostname]);
    if (!target) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada ou indisponível.');
    if (user.role !== 'SUPER_ADMIN') {
      if (user.role !== 'TENANT_ADMIN' || session.organizationRole !== 'ADMIN' || !user.customer_id || session.organizationRootId !== `customer-${user.customer_id}`) {
        return ctx.fail(res, 403, 'ORGANIZATION_SWITCH_FORBIDDEN', 'Acesso indisponível.');
      }
      const membership = await ctx.get(ctx.db, `SELECT 1 FROM memberships WHERE user_id=? AND organization_id=? AND role='ADMIN'`, [user.id, session.organizationRootId]);
      if (!membership) return ctx.fail(res, 403, 'ORGANIZATION_SWITCH_FORBIDDEN', 'Acesso indisponível.');
      const allowed = await ctx.get(ctx.db, `WITH RECURSIVE tree(id) AS (
        SELECT id FROM organizations WHERE id=? AND type='CUSTOMER' AND parent_organization_id IS NULL AND status='ACTIVE'
        UNION ALL SELECT o.id FROM organizations o JOIN tree t ON o.parent_organization_id=t.id WHERE o.status='ACTIVE'
      ) SELECT id FROM tree WHERE id=?`, [session.organizationRootId, target.id]);
      if (!allowed) return ctx.fail(res, 403, 'ORGANIZATION_SWITCH_FORBIDDEN', 'Acesso indisponível.');
    }
    return ctx.ok(res, { organization: { id: target.id, name: target.name } });
  });
  ctx.app.post('/api/org/switch', async (req, res) => {
    if (!req.session.user || req.session.user.role !== 'TENANT_ADMIN' || req.session.user.organizationRole !== 'ADMIN' || !req.session.user.organizationRootId) return ctx.fail(res, 403, 'ORGANIZATION_SWITCH_FORBIDDEN', 'Este usuário não pode trocar de empresa.');
    const targetId = ctx.clean(req.body.organizationId, 100);
    const target = await ctx.get(ctx.db, `WITH RECURSIVE tree(id,name,type,status,parent_organization_id) AS (SELECT id,name,type,status,parent_organization_id FROM organizations WHERE id=? UNION ALL SELECT o.id,o.name,o.type,o.status,o.parent_organization_id FROM organizations o JOIN tree t ON o.parent_organization_id=t.id) SELECT * FROM tree WHERE id=?`, [req.session.user.organizationRootId, targetId]);
    if (!target || target.status !== 'ACTIVE') return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada ou indisponível.');
    req.session.user.organizationId = target.id;
    req.session.user.organizationName = target.name;
    req.session.user.organizationType = target.type;
    const resolved = await ctx.resolveOrganizationBranding(target.id);
    const domain = await ctx.get(ctx.db, 'SELECT hostname,status FROM organization_domains WHERE organization_id=?', [target.id]);
    const branding = ctx.adminOrganizationBranding(resolved.branding, target.id);
    const assetUrl = kind => ctx.organizationBrandingActivePath(resolved.branding, kind, resolved.organization.id)
      ? `/api/studio/branding/assets/${kind}?v=${encodeURIComponent(resolved.branding.updated_at || '1')}`
      : null;
    branding.login_logo_url = assetUrl('login');
    branding.studio_logo_url = assetUrl('studio');
    branding.favicon_url = assetUrl('favicon');
    branding.login_background = { ...branding.login_background, image_url: assetUrl('login-background') };
    branding.site_title = ctx.brandingSiteTitle(domain?.hostname, target.name, resolved.branding.site_title);
    branding.domain_hostname = domain?.hostname || null;
    branding.domain_status = domain?.status || null;
    return ctx.ok(res, { user: req.session.user, branding });
  });

  ctx.app.get('/api/admin/summary', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const target = ctx.clean(req.query.organizationId, 100) || null;
    if (target) {
      const organization = await ctx.get(ctx.db, 'SELECT * FROM organizations WHERE id=? AND status=\'ACTIVE\'', [target]);
      if (!organization) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
      const licenses = await require('../shared/license-summary').organizationLicenseSummary(ctx, organization, { individual: true });
      const summary = await ctx.get(ctx.db, `SELECT
        (SELECT COUNT(*) FROM terminals WHERE organization_id=? AND status='ACTIVE') AS active_terminals,
        (SELECT COUNT(*) FROM terminals WHERE organization_id=? AND status='SUSPENDED') AS suspended_terminals,
        (SELECT COUNT(*) FROM devices d JOIN terminals t ON t.id=d.terminal_id AND d.organization_id=t.organization_id WHERE t.organization_id=? AND d.status='AUTHORIZED' AND d.last_seen_at IS NOT NULL AND d.last_seen_at > ?) AS online_devices`,
        [target, target, target, new Date(Date.now() - ctx.CONNECTION_WINDOW_MS).toISOString()]);
      const storage = await ctx.get(ctx.db, 'SELECT COALESCE(SUM(size_bytes),0) AS used_bytes FROM media_assets WHERE organization_id=?', [target]);
      return ctx.ok(res, { customer: organization, summary: { ...summary, ...licenses, active_customers: 1, suspended_customers: 0, pending_activations: 0, storage_used_bytes: Number(storage?.used_bytes || 0), storage_limit_bytes: await ctx.organizationStorageQuota(target) } });
    }
    const row = await ctx.get(ctx.db, `SELECT
      (SELECT COUNT(*) FROM customers WHERE status = 'ACTIVE') AS active_customers,
      (SELECT COUNT(*) FROM customers WHERE status = 'SUSPENDED') AS suspended_customers,
      (SELECT COUNT(*) FROM licenses) AS total_licenses,
      (SELECT COUNT(*) FROM licenses WHERE status = 'ACTIVE') AS used_licenses,
      (SELECT COUNT(*) FROM licenses WHERE status = 'AVAILABLE') AS available_licenses,
      (SELECT COUNT(*) FROM terminals WHERE status = 'ACTIVE') AS active_terminals,
      (SELECT COUNT(*) FROM terminals WHERE status = 'SUSPENDED') AS suspended_terminals,
      (SELECT COUNT(*) FROM activation_requests WHERE status = 'PENDING' AND expires_at > ?) AS pending_activations,
      (SELECT COUNT(*) FROM devices WHERE status = 'AUTHORIZED' AND last_seen_at IS NOT NULL AND last_seen_at > ?) AS online_devices,
      (SELECT COUNT(*) FROM devices WHERE status = 'AUTHORIZED' AND (last_seen_at IS NULL OR last_seen_at <= ?)) AS offline_devices`, [ctx.nowIso(), new Date(Date.now() - ctx.CONNECTION_WINDOW_MS).toISOString(), new Date(Date.now() - ctx.CONNECTION_WINDOW_MS).toISOString()]);
    const playlistCount = await ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM playlists');
    const storage = await ctx.get(ctx.db, 'SELECT COALESCE(SUM(size_bytes),0) AS used_bytes FROM media_assets');
    return ctx.ok(res, { summary: { ...row, storage_used_bytes: Number(storage?.used_bytes || 0), total_playlists: Number(playlistCount?.count || 0), total_terminals: Number(row.active_terminals || 0) + Number(row.suspended_terminals || 0) } });
  });
};

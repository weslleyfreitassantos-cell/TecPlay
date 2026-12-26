// Rotas: telas e aparelhos (11 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  ctx.app.get(['/download/aplicativo.apk', '/download/tecplay.apk'], (req, res) => {
    if (!ctx.defaultApkAvailable()) return ctx.fail(res, 404, 'ARTIFACT_NOT_AVAILABLE', 'APK não disponível.');
    res.type('application/vnd.android.package-archive');
    return res.download(ctx.defaultApkPath, 'aplicativo.apk', { dotfiles: 'allow' });
  });
  ctx.app.get('/api/admin/default-apk', ctx.requireRole('SUPER_ADMIN'), async (req, res) => ctx.ok(res, { available: ctx.defaultApkAvailable(), path: '/download/aplicativo.apk' }));
  ctx.app.get('/api/studio/default-apk', ctx.requireTenant, async (req, res) => ctx.ok(res, { available: ctx.defaultApkAvailable(), path: '/download/aplicativo.apk' }));
  ctx.app.get('/api/studio/licenses', ctx.requireTenant, async (req, res) => ctx.ok(res, { licenses: await ctx.all(ctx.db, `SELECT l.*, t.name AS terminal_name
    FROM licenses l LEFT JOIN terminals t ON t.license_id = l.id AND t.status != 'INACTIVE'
    WHERE l.customer_id = ? AND l.allocated_organization_id = ? ORDER BY l.license_number`, [ctx.tenantId(req), ctx.organizationId(req)]) }));
  ctx.app.get('/api/studio/licenses/summary', ctx.requireTenant, async (req, res) => {
    const summary = await ctx.get(ctx.db, `SELECT COUNT(*) AS total_licenses,
      COUNT(CASE WHEN status = 'ACTIVE' THEN 1 END) AS used_licenses,
      COUNT(CASE WHEN status = 'AVAILABLE' THEN 1 END) AS available_licenses,
      COUNT(CASE WHEN status = 'SUSPENDED' THEN 1 END) AS suspended_licenses,
      COUNT(CASE WHEN status = 'EXPIRED' THEN 1 END) AS expired_licenses
      FROM licenses WHERE customer_id = ? AND allocated_organization_id = ?`, [ctx.tenantId(req), ctx.organizationId(req)]);
    return ctx.ok(res, { summary: Object.fromEntries(Object.entries(summary || {}).map(([key, value]) => [key, Number(value || 0)])) });
  });
  ctx.app.get('/api/studio/licenses/:id', ctx.requireTenant, async (req, res) => {
    const license = await ctx.getLicenseDetail(ctx.db, req.params.id);
    if (!license || license.customer_id !== ctx.tenantId(req)) return ctx.fail(res, 404, 'LICENSE_NOT_FOUND', 'Licença não encontrada.');
    if (license.allocated_organization_id !== ctx.organizationId(req)) return ctx.fail(res, 404, 'LICENSE_NOT_FOUND', 'Licença não encontrada.');
    const auditLogs = await ctx.all(ctx.db, `SELECT a.*, u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
      WHERE a.entity_type = 'LICENSE' AND a.entity_id = ? ORDER BY a.created_at DESC LIMIT 50`, [license.id]);
    return ctx.ok(res, { license, audit: auditLogs });
  });
  ctx.app.get('/api/studio/terminals/connectivity', ctx.requireTenant, async (req, res) => {
    const rows = await ctx.all(ctx.db, `SELECT t.id,t.status,t.location_label,t.latitude,t.longitude,t.device_location_method,d.local_ip_address,d.last_seen_at,d.app_version,d.screen_power_state,d.screen_power_at,c.captured_at AS capture_at FROM terminals t
      LEFT JOIN device_screen_captures c ON c.device_id=(SELECT dx.id FROM devices dx WHERE dx.terminal_id=t.id AND dx.status='AUTHORIZED' LIMIT 1)
      LEFT JOIN devices d ON d.terminal_id=t.id WHERE t.customer_id=? AND t.organization_id=?`, [ctx.tenantId(req), ctx.organizationId(req)]);
    res.set('Cache-Control', 'no-store');
    return ctx.ok(res, { terminals: ctx.addConnectionStatus(rows) });
  });
  ctx.app.get('/api/studio/terminals', ctx.requireTenant, async (req, res) => {
    const terminals = ctx.addConnectionStatus(await ctx.all(ctx.db, `SELECT t.*, l.license_number,
    d.device_uuid, d.manufacturer, d.model, d.android_version, d.app_version, d.screen_power_state, d.screen_power_at, d.status AS device_status, d.last_seen_at, d.last_ip_address, d.local_ip_address,
    p.id AS playlist_id, p.name AS playlist_name, ${ctx.terminalPreviewFields()}
    FROM terminals t JOIN licenses l ON l.id = t.license_id LEFT JOIN devices d ON d.terminal_id = t.id
    LEFT JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.active=1
    LEFT JOIN playlists p ON p.id=tpa.playlist_id
    WHERE t.customer_id = ? AND t.organization_id = ? ORDER BY t.created_at DESC`, [ctx.tenantId(req), ctx.organizationId(req)]));
    await ctx.attachTerminalFramePreviews(ctx.db, terminals, ctx.normalizeFrameConfig);
    return ctx.ok(res, { terminals });
  });
  ctx.app.get('/api/studio/terminals/:id', ctx.requireTenant, async (req, res) => {
    const terminal = await ctx.getTerminalDetail(ctx.db, req.params.id);
    if (!terminal || terminal.customer_id !== ctx.tenantId(req) || terminal.organization_id !== ctx.organizationId(req)) return ctx.fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
    const auditLogs = await ctx.all(ctx.db, `SELECT a.*, u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
      WHERE a.entity_type = 'TERMINAL' AND a.entity_id = ? ORDER BY a.created_at DESC LIMIT 50`, [terminal.id]);
    return ctx.ok(res, { terminal, audit: auditLogs });
  });
  ctx.app.get('/api/studio/activations', ctx.requireTenant, async (req, res) => ctx.ok(res, { activations: await ctx.all(ctx.db, `SELECT a.*, d.status AS device_status
    FROM activation_requests a JOIN devices d ON d.device_uuid = a.device_uuid
    WHERE d.customer_id = ? ORDER BY a.created_at DESC LIMIT 100`, [ctx.tenantId(req)]) }));
  const requireScreenScope = async (req, res, next) => {
    const org = await ctx.organizationExists(req.params.orgId);
    const rootId = org && await ctx.organizationAccountRootId(org.id);
    const customer = rootId && await ctx.get(ctx.db, "SELECT id FROM customers WHERE 'customer-' || id = ?", [rootId]);
    if (!org || org.status !== 'ACTIVE' || !customer) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    req.screenScope = { organizationId: org.id, customerId: customer.id };
    return next();
  };
  const activateScreen = async (req, res) => {
    const activationCode = ctx.clean(req.body.activationCode, 6);
    const terminalName = ctx.clean(req.body.terminalName, 120);
    const licenseId = ctx.clean(req.body.licenseId, 80);
    if (!/^\d{6}$/.test(activationCode) || !terminalName || !licenseId) return ctx.fail(res, 400, 'INVALID_ACTIVATION', 'Informe o código, a tela e a licença.');
    try {
      const result = await ctx.withTransaction(ctx.db, async () => {
        const request = await ctx.get(ctx.db, `SELECT a.*, d.id AS device_id, d.customer_id AS device_customer_id, d.organization_id AS device_organization_id, d.status AS device_status
          FROM activation_requests a JOIN devices d ON d.device_uuid = a.device_uuid WHERE a.activation_code = ?`, [activationCode]);
        if (!request) throw Object.assign(new Error('Código de ativação não encontrado.'), { statusCode: 404, code: 'ACTIVATION_NOT_FOUND' });
        if (request.status !== 'PENDING') throw Object.assign(new Error('Este código já foi utilizado ou cancelado.'), { statusCode: 409, code: 'ACTIVATION_NOT_PENDING' });
        if (Date.parse(request.expires_at) <= Date.now()) {
          await ctx.run(ctx.db, `UPDATE activation_requests SET status = 'EXPIRED' WHERE id = ?`, [request.id]);
          throw Object.assign(new Error('O código de ativação expirou.'), { statusCode: 409, code: 'ACTIVATION_EXPIRED' });
        }
        if (request.device_customer_id && request.device_customer_id !== ctx.tenantId(req)) throw Object.assign(new Error('Este aparelho pertence a outra empresa.'), { statusCode: 403, code: 'TENANT_MISMATCH' });
        const customer = await ctx.getCustomer(ctx.db, ctx.tenantId(req));
        if (!customer || customer.status !== 'ACTIVE') throw Object.assign(new Error('A empresa está suspensa e não pode ativar telas.'), { statusCode: 409, code: 'CUSTOMER_SUSPENDED' });
        const license = await ctx.get(ctx.db, `SELECT * FROM licenses WHERE id = ? AND customer_id = ? AND allocated_organization_id = ?`, [licenseId, customer.id, ctx.organizationId(req)]);
        if (!license || license.status !== 'AVAILABLE' || !ctx.isActiveDate(license)) {
          const available = await ctx.get(ctx.db, `SELECT COUNT(*) AS count FROM licenses WHERE customer_id = ? AND status = 'AVAILABLE' AND (valid_from IS NULL OR valid_from <= ?) AND (valid_until IS NULL OR valid_until > ?)`, [customer.id, ctx.nowIso(), ctx.nowIso()]);
          if (!Number(available.count)) throw Object.assign(new Error('Limite de licenças atingido: todas as licenças do cliente já estão em uso.'), { statusCode: 409, code: 'LICENSE_CAPACITY' });
          throw Object.assign(new Error('A licença escolhida não está disponível.'), { statusCode: 409, code: 'LICENSE_UNAVAILABLE' });
        }
        const terminalId = ctx.id(); const stamp = ctx.nowIso();
        await ctx.run(ctx.db, `INSERT INTO terminals (id, customer_id, organization_id, license_id, name, description, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`, [terminalId, customer.id, request.device_organization_id || license.allocated_organization_id, license.id, terminalName, ctx.clean(req.body.description, 300), stamp, stamp]);
        await ctx.run(ctx.db, `UPDATE licenses SET status = 'ACTIVE', activated_at = ?, updated_at = ? WHERE id = ? AND status = 'AVAILABLE'`, [stamp, stamp, license.id]);
        await ctx.run(ctx.db, `UPDATE devices SET customer_id = ?, organization_id = ?, terminal_id = ?, status = 'AUTHORIZED', updated_at = ? WHERE id = ?`, [customer.id, license.allocated_organization_id, terminalId, stamp, request.device_id]);
        await ctx.run(ctx.db, `UPDATE activation_requests SET status = 'ACTIVATED', activated_at = ? WHERE id = ?`, [stamp, request.id]);
        await ctx.audit(ctx.db, req.session.user.id, customer.id, 'DEVICE', request.device_id, 'DEVICE_ACTIVATED', null, { licenseId: license.id, terminalId });
        await ctx.audit(ctx.db, req.session.user.id, customer.id, 'TERMINAL', terminalId, 'TERMINAL_CREATED', null, { licenseId: license.id });
        return { terminalId, licenseId: license.id, deviceUuid: request.device_uuid };
      });
      return ctx.ok(res, { activation: result, device: await ctx.playerState(ctx.db, result.deviceUuid) });
    } catch (error) {
      if (error.code === 'ACTIVATION_EXPIRED') await ctx.run(ctx.db, `UPDATE activation_requests SET status = 'EXPIRED' WHERE activation_code = ? AND status = 'PENDING'`, [activationCode]);
      return ctx.fail(res, error.statusCode || 500, error.code || 'ACTIVATION_FAILED', error.statusCode ? error.message : 'Não foi possível ativar a tela.', { detail: error.statusCode ? undefined : error.message });
    }
  };
  ctx.app.post('/api/studio/activate', ctx.requireTenant, ctx.activationLimit, activateScreen);
  ctx.app.post('/api/organizations/:orgId/activate', ctx.requireRole('SUPER_ADMIN'), requireScreenScope, ctx.activationLimit, activateScreen);
  ctx.app.post('/api/studio/terminals/:id/deactivate', ctx.requireTenant, async (req, res) => {
    try {
      const terminal = await ctx.get(ctx.db, `SELECT id FROM terminals WHERE id = ? AND customer_id = ? AND organization_id = ?`, [req.params.id, ctx.tenantId(req), ctx.organizationId(req)]);
      if (!terminal) return ctx.fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
      return ctx.ok(res, { terminal: await ctx.deactivateTerminalRecord(ctx.db, terminal.id, req.session.user.id, ctx.clean(req.body.reason || 'ADMINISTRATIVE', 60)) });
    } catch (error) { return ctx.fail(res, 500, 'TERMINAL_DEACTIVATE_FAILED', 'Não foi possível desativar a tela.', { detail: error.message }); }
  });
  ctx.app.post('/api/studio/terminals/:id/reactivate', ctx.requireTenant, ctx.activationLimit, async (req, res) => {
    const activationCode = ctx.clean(req.body.activationCode, 6);
    if (!/^\d{6}$/.test(activationCode)) return ctx.fail(res, 400, 'INVALID_ACTIVATION', 'Informe um código de ativação válido.');
    try {
      const terminal = await ctx.get(ctx.db, `SELECT id FROM terminals WHERE id = ? AND customer_id = ? AND organization_id = ?`, [req.params.id, ctx.tenantId(req), ctx.organizationId(req)]);
      if (!terminal) return ctx.fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
      const activation = await ctx.reactivateTerminalRecord(ctx.db, terminal.id, ctx.tenantId(req), req.session.user.id, activationCode);
      return ctx.ok(res, { activation, terminal: await ctx.getTerminalDetail(ctx.db, terminal.id) });
    } catch (error) { return ctx.fail(res, error.statusCode || 500, error.code || 'TERMINAL_REACTIVATE_FAILED', error.statusCode ? error.message : 'Não foi possível reativar a tela.', { detail: error.statusCode ? undefined : error.message }); }
  });
};

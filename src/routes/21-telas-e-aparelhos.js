// Rotas: telas e aparelhos (7 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
const rateLimit = require('express-rate-limit');

module.exports = function register(ctx) {
  const { livePreview } = require('../shared/device-live-preview');
  const { deviceDisplayState } = require('../shared/device-display-state');
  const mobility = require('../features/mobilidade')(ctx);
  // The inactive preview uses the same application logo as the player's launch screen.
  ctx.app.get('/api/terminals/:id/activation-logo', ctx.requireAuth, async (req, res) => {
    const terminal = await ctx.get(ctx.db, 'SELECT * FROM terminals WHERE id=?', [req.params.id]);
    if (!terminal || (req.session.user.role !== 'SUPER_ADMIN' &&
        (terminal.customer_id !== ctx.tenantId(req) || terminal.organization_id !== ctx.organizationId(req))))
      return ctx.fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela n�o encontrada.');
    const org = await ctx.get(ctx.db, 'SELECT * FROM organizations WHERE id=?', [terminal.organization_id]);
    const owner = org && await require('../shared/installed-app').resolveAppOwner(ctx.db, ctx.get, org);
    const profile = owner && await ctx.get(ctx.db, 'SELECT logo_path FROM white_label_profiles WHERE organization_id=?', [owner.id]);
    const file = owner && ctx.whiteLabelAssetPath(profile?.logo_path, owner.id);
    res.set('Cache-Control', 'private, no-cache');
    if (file && ctx.fs.existsSync(file))
      return res.sendFile(file);
    return res.type('image/svg+xml').send('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="12" y="20" width="76" height="53" rx="7" fill="none" stroke="white" stroke-width="6"/><path d="M35 85h30" stroke="white" stroke-width="6" stroke-linecap="round"/></svg>');
  });
  const onboardedOrgIds = new Set();
  async function liveDevice(req) {
    const device = await ctx.get(ctx.db, 'SELECT * FROM devices WHERE device_uuid=?', [req.params.deviceUuid]);
    return device && ctx.deviceAuth.hasDeviceCredential(req, device) && device.status === 'AUTHORIZED' && device.terminal_id ? device : null;
  }
  ctx.app.get('/api/player/live-status/:deviceUuid', ctx.deviceAuth.requireDevice, async (req,res) => {
    const device = await liveDevice(req);
    if (!device) return ctx.fail(res, 403, 'LIVE_FORBIDDEN', 'Aparelho não autorizado.');
    res.set('Cache-Control', 'no-store');
    return ctx.ok(res, { requested: livePreview.requested(device.id) });
  });
  ctx.app.post('/api/player/live-frame/:deviceUuid', ctx.deviceAuth.requireDevice, async (req,res) => {
    const device = await liveDevice(req);
    if (!device) return ctx.fail(res, 403, 'LIVE_FORBIDDEN', 'Aparelho não autorizado.');
    const image = req.body;
    if (!Buffer.isBuffer(image) || image.length < 4 || image.length > 1048576 ||
        image[0] !== 0xff || image[1] !== 0xd8 || image[image.length-2] !== 0xff || image[image.length-1] !== 0xd9)
      return ctx.fail(res, 400, 'INVALID_CAPTURE', 'Captura JPEG inválida.');
    livePreview.publish(device.id, image);
    return ctx.ok(res, {});
  });
  async function subscribeLive(req,res,orgId) {
    const device = await ctx.get(ctx.db, `SELECT d.id FROM devices d JOIN terminals t ON t.id=d.terminal_id
      WHERE t.id=? AND t.organization_id=? AND d.status='AUTHORIZED' LIMIT 1`, [req.params.id,orgId]);
    if (!device) return ctx.fail(res, 404, 'DEVICE_NOT_FOUND', 'Aparelho não encontrado.');
    return livePreview.subscribe(device.id,req,res);
  }
  ctx.app.get('/api/studio/terminals/:id/live', ctx.requireTenant, (req,res) => subscribeLive(req,res,ctx.organizationId(req)));
  ctx.app.get('/api/admin/terminals/:id/live', ctx.requireRole('SUPER_ADMIN'), async (req,res) => {
    const t = await ctx.get(ctx.db, 'SELECT organization_id FROM terminals WHERE id=?', [req.params.id]);
    if (!t) return ctx.fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
    return subscribeLive(req,res,t.organization_id);
  });
  ctx.app.post('/api/studio/terminals/:id/replace-device', ctx.requireTenant, ctx.activationLimit, ctx.replaceDeviceHandler);
  ctx.app.post('/api/admin/terminals/:id/replace-device', ctx.requireRole('SUPER_ADMIN'), ctx.replaceDeviceHandler);

  // Cada aparelho novo cria linhas no banco sem login: limita a criação por endereço. TVs já conhecidas não contam,
  // porque uma loja inteira pode sair pelo mesmo IP e registrar de novo a cada queda de energia.
  const newDeviceLimit = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: true, legacyHeaders: false,
    skip: async (req) => {
      const uuid = ctx.clean(req.body?.deviceUuid, 80);
      return Boolean(uuid && await ctx.get(ctx.db, 'SELECT id FROM devices WHERE device_uuid=?', [uuid]));
    },
    handler: (req, res) => ctx.fail(res, 429, 'PLAYER_REGISTER_RATE_LIMITED', 'Muitos aparelhos novos neste endereço. Aguarde alguns minutos e tente novamente.')
  });
  ctx.app.post('/api/player/register', newDeviceLimit, async (req, res) => {
    const manufacturer = ctx.clean(req.body.manufacturer || 'Genérico', 80);
    const model = ctx.clean(req.body.model || 'Dispositivo local', 100);
    const androidVersion = ctx.clean(req.body.androidVersion || '14', 30);
    const appVersion = ctx.clean(req.body.appVersion || '0.1.0-simulator', 40);
    const requestedUuid = ctx.clean(req.body.deviceUuid, 80);
    try {
      const result = await ctx.withTransaction(ctx.db, async () => {
        let device = requestedUuid ? await ctx.get(ctx.db, 'SELECT * FROM devices WHERE device_uuid = ?', [requestedUuid]) : null;
        const credential = await ctx.deviceAuth.registrationCredential(req, device);
        if (!credential.allowed) return { rejected: true };
        if (!device) {
          device = { id: ctx.id(), device_uuid: requestedUuid || ctx.crypto.randomUUID(), manufacturer, model, android_version: androidVersion, app_version: appVersion };
          await ctx.run(ctx.db, `INSERT INTO devices (id, device_uuid, manufacturer, model, android_version, app_version, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`, [device.id, device.device_uuid, manufacturer, model, androidVersion, appVersion, ctx.nowIso(), ctx.nowIso()]);
        } else {
          await ctx.run(ctx.db, `UPDATE devices SET manufacturer = ?, model = ?, android_version = ?, app_version = ?, updated_at = ? WHERE id = ?`, [manufacturer, model, androidVersion, appVersion, ctx.nowIso(), device.id]);
        }
        const reportedIp = ctx.deviceAuth.hasDeviceCredential(req, device)
          ? require('../shared/device-ip').deviceLocalIp(req.body.localIpAddress) : null;
        if (reportedIp) await ctx.run(ctx.db, 'UPDATE devices SET local_ip_address=? WHERE id=?', [reportedIp, device.id]);
        const issued = credential.issue ? { deviceSecret: await ctx.deviceAuth.issueSecret(device.id) } : {};
        if (device.status === 'AUTHORIZED') return { deviceUuid: device.device_uuid, activation: null, ...issued };
        const activation = await ctx.createActivation(ctx.db, device);
        await ctx.audit(ctx.db, null, device.customer_id, 'ACTIVATION_REQUEST', device.id, 'ACTIVATION_REQUEST_CREATED', null, { deviceUuid: device.device_uuid });
        return { deviceUuid: device.device_uuid, activation, ...issued };
      });
      if (result.rejected) return ctx.fail(res, 401, 'DEVICE_AUTH_REQUIRED', 'Credencial do aparelho ausente ou inválida.');
      return ctx.ok(res, { ...result, state: await ctx.playerState(ctx.db, result.deviceUuid) });
    } catch (error) { return ctx.fail(res, 500, 'PLAYER_REGISTER_FAILED', 'Não foi possível registrar o aparelho.', { detail: error.message }); }
  });
  ctx.app.get('/api/player/activation/:deviceUuid', ctx.deviceAuth.requireDevice, async (req, res) => {
    const state = await ctx.playerState(ctx.db, ctx.clean(req.params.deviceUuid, 80));
    if (!state) return ctx.fail(res, 404, 'DEVICE_NOT_FOUND', 'Aparelho não encontrado.');
    return ctx.ok(res, { state });
  });
  ctx.app.post('/api/player/display-status/:deviceUuid', ctx.deviceAuth.requireDevice, async (req, res) => {
    const device = await liveDevice(req);
    if (!device) return ctx.fail(res, 403, 'DEVICE_FORBIDDEN', 'Aparelho não autorizado.');
    const state = deviceDisplayState(req.body.screenPowerState);
    if (!state) return ctx.fail(res, 400, 'INVALID_DISPLAY_STATE', 'Estado da tela inválido.');
    await ctx.run(ctx.db, 'UPDATE devices SET screen_power_state=?,screen_power_at=? WHERE id=?', [state, ctx.nowIso(), device.id]);
    return ctx.ok(res, {});
  });
  ctx.app.post('/api/player/capture/:deviceUuid', ctx.deviceAuth.requireDevice, async (req, res) => {
    const device = await ctx.get(ctx.db, 'SELECT * FROM devices WHERE device_uuid=?', [req.params.deviceUuid]);
    if (!device || !ctx.deviceAuth.hasDeviceCredential(req, device) || device.status !== 'AUTHORIZED' || !device.terminal_id)
      return ctx.fail(res, 403, 'CAPTURE_FORBIDDEN', 'Aparelho não autorizado.');
    const image = req.body;
    if (!Buffer.isBuffer(image) || image.length < 4 || image.length > 1048576 ||
        image[0] !== 0xff || image[1] !== 0xd8 || image[image.length-2] !== 0xff || image[image.length-1] !== 0xd9)
      return ctx.fail(res, 400, 'INVALID_CAPTURE', 'Captura JPEG inválida.');
    await ctx.run(ctx.db, `INSERT INTO device_screen_captures(device_id,jpeg,captured_at) VALUES(?,?,?)
      ON CONFLICT(device_id) DO UPDATE SET jpeg=excluded.jpeg,captured_at=excluded.captured_at`, [device.id,image,ctx.nowIso()]);
    return ctx.ok(res, {});
  });
  async function sendCapture(req, res, orgId) {
    const capture = await ctx.get(ctx.db, `SELECT c.jpeg,c.captured_at FROM device_screen_captures c
      JOIN devices d ON d.id=c.device_id JOIN terminals t ON t.id=d.terminal_id
      WHERE t.id=? AND t.organization_id=? AND d.status='AUTHORIZED'`, [req.params.id,orgId]);
    if (!capture) return ctx.fail(res, 404, 'CAPTURE_NOT_FOUND', 'Captura indisponível.');
    res.set('Cache-Control','private, no-store');
    res.type('image/jpeg');
    return res.send(capture.jpeg);
  }
  ctx.app.get('/api/studio/terminals/:id/capture', ctx.requireTenant, (req,res) => sendCapture(req,res,ctx.organizationId(req)));
  ctx.app.get('/api/admin/terminals/:id/capture', ctx.requireRole('SUPER_ADMIN'), async (req,res) => {
    const t = await ctx.get(ctx.db, 'SELECT organization_id FROM terminals WHERE id=?', [req.params.id]);
    if (!t) return ctx.fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
    return sendCapture(req,res,t.organization_id);
  });
  ctx.app.post('/api/player/heartbeat', ctx.deviceAuth.requireDevice, async (req, res) => {
    const deviceUuid = ctx.clean(req.body.deviceUuid, 80);
    const device = await ctx.get(ctx.db, 'SELECT * FROM devices WHERE device_uuid = ?', [deviceUuid]);
    if (!device) return ctx.fail(res, 404, 'DEVICE_NOT_FOUND', 'Aparelho não encontrado.');
    const hasCredential = ctx.deviceAuth.hasDeviceCredential(req, device);
    const now = ctx.nowIso();
    const reportedIp = hasCredential ? require('../shared/device-ip').deviceLocalIp(req.body.localIpAddress) : null;
    const localIp = reportedIp || device.local_ip_address;
    const screenPowerState = device.status === 'AUTHORIZED' && hasCredential
      ? deviceDisplayState(req.body.screenPowerState)
      : null;
    const nextScreenPowerState = screenPowerState || device.screen_power_state;
    const nextScreenPowerAt = screenPowerState && screenPowerState !== device.screen_power_state ? now : device.screen_power_at;
    // Consolidate device telemetry into a single SQLite write per heartbeat.
    await ctx.run(ctx.db, `UPDATE devices
      SET app_version = ?, manufacturer = ?, model = ?, android_version = ?,
          local_ip_address = ?, screen_power_state = ?, screen_power_at = ?,
          last_seen_at = ?, last_ip_address = ?, updated_at = ?
      WHERE id = ?`,
      [ctx.clean(req.body.appVersion || device.app_version, 40), ctx.clean(req.body.manufacturer || device.manufacturer, 80),
        ctx.clean(req.body.model || device.model, 100), ctx.clean(req.body.androidVersion || device.android_version, 30),
        localIp, nextScreenPowerState, nextScreenPowerAt, now, ctx.requestIpAddress(req), now, device.id]);
    const locationRules = require('../shared/device-location');
    const gpsFix = locationRules.deviceLocationFix(req.body.location);
    const fix = gpsFix || locationRules.referenceDeviceLocationFix(req.body.location);
    if (fix && hasCredential && device.status === 'AUTHORIZED' && device.terminal_id) {
      const capturedAt = new Date(fix.capturedAt).toISOString();
      // A newer manual correction stays in place until the player obtains a fresh fix.
      await ctx.run(ctx.db, `UPDATE terminals SET latitude=?,longitude=?,location_source=NULL,device_location_method=?, device_location_accuracy_m=?,
        location_updated_at=?,device_location_at=?,updated_at=?
        WHERE id=? AND organization_id=? AND status='ACTIVE'
        AND location_source IS NOT 'MANUAL' AND (device_location_method IS NULL OR location_updated_at IS NULL OR location_updated_at < ?) AND (? = 'GPS' OR device_location_method IS NOT 'GPS' OR location_updated_at < ?)`,
        [fix.latitude, fix.longitude, gpsFix ? 'GPS' : 'FUSED', fix.accuracy, capturedAt, capturedAt, now,
          device.terminal_id, device.organization_id, capturedAt, gpsFix ? 'GPS' : 'FUSED', new Date(Date.now() - 300000).toISOString()]);
      if (gpsFix) await mobility.recordLocationAndEvaluateGeofences({
        organizationId: device.organization_id,
        terminalId: device.terminal_id,
        deviceUuid: device.device_uuid,
        latitude: fix.latitude,
        longitude: fix.longitude,
        accuracy: fix.accuracy,
        method: 'GPS',
        capturedAt
      }).catch(() => {});
    }
    if (device.status === 'AUTHORIZED' && device.terminal_id && device.organization_id && !onboardedOrgIds.has(device.organization_id)) {
      await ctx.run(ctx.db, `INSERT INTO organization_onboarding_progress (organization_id,first_connected_at)
        SELECT organization_id, ? FROM terminals WHERE id=?
        ON CONFLICT(organization_id) DO UPDATE SET first_connected_at=excluded.first_connected_at
        WHERE organization_onboarding_progress.first_connected_at IS NULL`, [now, device.terminal_id]);
      onboardedOrgIds.add(device.organization_id);
    }
    const state = await ctx.playerState(ctx.db, deviceUuid);
    let manifestHint = null;
    if (state.status === 'AUTHORIZED' && device.terminal_id) {
      const assign = await ctx.get(ctx.db, `SELECT p.id, p.version, p.updated_at FROM terminal_playlist_assignments tpa
        JOIN playlists p ON p.id=tpa.playlist_id WHERE tpa.terminal_id=? AND tpa.active=1 LIMIT 1`, [device.terminal_id]);
      manifestHint = assign ? `${assign.id}:${assign.version}:${assign.updated_at || ''}` : 'empty';
    }
    const serverTimeMs = Date.now();
    return ctx.ok(res, { authorization: state.status, reason: state.reason, state, manifest_hint: manifestHint, server_time_ms: serverTimeMs, server_time_iso: new Date(serverTimeMs).toISOString() });
  });

  ctx.app.post('/api/admin/organizations/:orgId/android-builds', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const org = await ctx.whiteLabelOrganization(req, res); if (!org || res.headersSent) return;
    if (org.type !== 'CUSTOMER' || org.parent_organization_id) return ctx.fail(res, 403, 'APP_MANAGED_BY_PARENT', 'O aplicativo é gerenciado pela empresa principal.');
    const profile = await ctx.get(ctx.db, 'SELECT * FROM white_label_profiles WHERE organization_id = ?', [org.id]);
    if (!profile) return ctx.fail(res, 409, 'WHITE_LABEL_REQUIRED', 'Salve o perfil White Label antes de gerar o APK.');
    const versionCode = Number(profile.version_code);
    if (!Number.isInteger(versionCode) || versionCode < 1) return ctx.fail(res, 400, 'INVALID_VERSION_CODE', 'Version code inválido.');
    const applicationId = ctx.clean(profile.application_id, 160);
    if (!ctx.validApplicationId(applicationId)) return ctx.fail(res, 400, 'INVALID_APPLICATION_ID', 'Application ID inválido.');
    try {
      const job = await ctx.serializeBuildCreation(() => ctx.withTransaction(ctx.db, async () => {
        const regenerate = req.body?.regenerate === true;
        const active = await ctx.get(ctx.db, "SELECT id FROM android_build_jobs WHERE application_id=? AND version_code=? AND status IN ('QUEUED','BUILDING')", [applicationId, versionCode]);
        if (active) throw Object.assign(new Error('Já existe um build em andamento para este applicationId e versionCode.'), { statusCode: 409, code: 'BUILD_ALREADY_IN_PROGRESS' });
        const completed = await ctx.all(ctx.db, "SELECT * FROM android_build_jobs WHERE organization_id=? AND application_id=? AND version_code=? AND status='SUCCESS' ORDER BY created_at DESC", [org.id, applicationId, versionCode]);
        if (!regenerate && completed.some(job => ctx.buildMatchesProfile(job, org, profile))) throw Object.assign(new Error('Já existe uma versão SUCCESS para esta configuração.'), { statusCode: 409, code: 'BUILD_ALREADY_EXISTS' });
        const snapshot = ctx.whiteLabelBuildSnapshot(org, profile, req.session.user.id);
        const jobId = ctx.id(), createdAt = ctx.nowIso();
        await ctx.run(ctx.db, `INSERT INTO android_build_jobs(id,organization_id,white_label_profile_id,status,application_id,display_name,version_name,version_code,core_version,snapshot_json,created_by_user_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, [jobId, org.id, profile.id, 'QUEUED', applicationId, profile.display_name, profile.version_name, versionCode, '0.1.0', JSON.stringify(snapshot), req.session.user.id, createdAt]);
        await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'ANDROID_BUILD', org.id, 'ANDROID_BUILD_QUEUED', null, { jobId, applicationId, versionName: profile.version_name, versionCode });
        return ctx.get(ctx.db, 'SELECT * FROM android_build_jobs WHERE id=?', [jobId]);
      }));
      if (ctx.app.locals.buildWorker) ctx.app.locals.buildWorker.pump();
      return ctx.ok(res, { job });
    } catch (error) {
      if (error.statusCode) return ctx.fail(res, error.statusCode, error.code, error.message);
      return ctx.fail(res, 500, 'BUILD_CREATE_FAILED', 'Não foi possível criar a versão do aplicativo.');
    }
  });
  ctx.app.delete('/api/admin/organizations/:orgId/android-builds/:buildId', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const org = await ctx.whiteLabelOrganization(req, res); if (!org || res.headersSent) return;
    const buildId = ctx.clean(req.params.buildId, 100);
    const job = await ctx.get(ctx.db, 'SELECT * FROM android_build_jobs WHERE id=? AND organization_id=?', [buildId, org.id]);
    if (!job) return ctx.fail(res, 404, 'BUILD_NOT_FOUND', 'Tentativa de build não encontrada.');
    if (!['FAILED', 'SUCCESS'].includes(job.status)) return ctx.fail(res, 409, 'BUILD_DELETE_FORBIDDEN', 'Versões em andamento não podem ser excluídas.');
    const artifactsRoot = ctx.path.resolve(ctx.path.join(ctx.__dirname, '..', 'artifacts', 'android'));
    const logsRoot = ctx.path.join(artifactsRoot, 'logs');
    const artifactPath = job.artifact_path ? ctx.path.resolve(job.artifact_path) : null;
    const logPath = job.build_log_path ? ctx.path.resolve(job.build_log_path) : null;
    const workPath = ctx.path.join(artifactsRoot, '.work', job.id);
    const safeArtifactPath = artifactPath && artifactPath.startsWith(`${artifactsRoot}${ctx.path.sep}`) ? artifactPath : null;
    const safeLogPath = logPath && logPath.startsWith(`${logsRoot}${ctx.path.sep}`) ? logPath : null;
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, "DELETE FROM android_build_jobs WHERE id=? AND organization_id=? AND status IN ('FAILED','SUCCESS')", [job.id, org.id]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'ANDROID_BUILD', org.id, 'ANDROID_BUILD_DELETED', null, { jobId: job.id, status: job.status });
    });
    if (safeArtifactPath) await ctx.fs.promises.rm(safeArtifactPath, { force: true }).catch(() => {});
    if (safeLogPath) await ctx.fs.promises.rm(safeLogPath, { force: true }).catch(() => {});
    if (workPath.startsWith(`${artifactsRoot}${ctx.path.sep}`)) await ctx.fs.promises.rm(workPath, { recursive: true, force: true }).catch(() => {});
    return ctx.ok(res, { deleted: true, jobId: job.id });
  });

  // Mobilidade: cercas geográficas (geofencing) e histórico de trajetórias GPS (#223)
  // Perfis externos (anunciante/credenciado) ficam de fora; alterar cercas exige administrador ou editor.
  const withMobilityOrg = (handler, { write = false } = {}) => async (req, res) => {
    try {
      const user = req.session.user;
      const role = user?.organizationRole || (user?.role === 'TENANT_ADMIN' ? 'ADMIN' : null);
      if (user?.commercialProfile || (write && user?.role !== 'SUPER_ADMIN' && !['ADMIN', 'EDITOR'].includes(role))) {
        return ctx.fail(res, 403, 'MOBILITY_FORBIDDEN', 'Seu perfil não tem acesso à mobilidade desta empresa.');
      }
      let orgId = ctx.organizationId(req);
      if (req.session.user?.role === 'SUPER_ADMIN') {
        const reqOrg = ctx.clean(req.query.organizationId || req.body?.organizationId, 100);
        if (reqOrg) {
          if (!(await ctx.organizationExists(reqOrg))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
          orgId = reqOrg;
        }
      }
      if (!orgId) return ctx.fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'Empresa ativa obrigatória.');
      return await handler(req, res, orgId);
    } catch (error) {
      return ctx.fail(res, error.statusCode || 500, error.code || 'MOBILITY_ERROR', error.message || 'Erro no módulo de mobilidade.');
    }
  };
  ctx.app.get('/api/org/mobility/geofences', ctx.requireTenant, withMobilityOrg((req, res, orgId) => mobility.listGeofences(req, res, orgId)));
  ctx.app.post('/api/org/mobility/geofences', ctx.requireTenant, withMobilityOrg((req, res, orgId) => mobility.createGeofence(req, res, orgId), { write: true }));
  ctx.app.patch('/api/org/mobility/geofences/:geofenceId', ctx.requireTenant, withMobilityOrg((req, res, orgId) => mobility.updateGeofence(req, res, orgId, req.params.geofenceId), { write: true }));
  ctx.app.delete('/api/org/mobility/geofences/:geofenceId', ctx.requireTenant, withMobilityOrg((req, res, orgId) => mobility.deleteGeofence(req, res, orgId, req.params.geofenceId), { write: true }));
  ctx.app.get('/api/org/mobility/terminals/:terminalId/history', ctx.requireTenant, withMobilityOrg((req, res, orgId) => mobility.terminalMobilityHistory(req, res, orgId, req.params.terminalId)));
};

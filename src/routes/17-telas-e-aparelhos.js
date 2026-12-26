// Rotas: telas e aparelhos (20 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  require('../features/admin-subcompany-licenses')(ctx).registerAdminSubcompanyLicenses();
  require('../features/license-validity')(ctx).registerLicenseValidity();
  ctx.app.post('/api/admin/customers/:id/licenses', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const customer = await ctx.getCustomer(ctx.db, req.params.id);
    const quantity = Math.floor(Number(req.body.quantity));
    if (!customer) return ctx.fail(res, 404, 'CUSTOMER_NOT_FOUND', 'Empresa não encontrada.');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500) return ctx.fail(res, 400, 'INVALID_QUANTITY', 'A quantidade deve estar entre 1 e 500.');
    const licenseType = String(req.body.type || req.body.licenseType || 'STANDARD').toUpperCase();
    if (!['STANDARD', 'TRIAL'].includes(licenseType)) return ctx.fail(res, 400, 'INVALID_LICENSE_TYPE', 'Tipo de licença inválido.');
    if ((req.body.validFrom && !ctx.parseOptionalDate(req.body.validFrom)) || (req.body.validUntil && !ctx.parseOptionalDate(req.body.validUntil)))
      return ctx.fail(res, 400, 'INVALID_VALIDITY', 'Informe datas de validade válidas.');
    const validFrom = ctx.parseOptionalDate(req.body.validFrom) || ctx.nowIso();
    const validUntil = ctx.parseOptionalDate(req.body.validUntil);
    const expiresAt = licenseType === 'TRIAL' ? (ctx.parseOptionalDate(req.body.expiresAt) || validUntil) : null;
    if (licenseType === 'TRIAL' && !expiresAt) return ctx.fail(res, 400, 'TRIAL_EXPIRY_REQUIRED', 'Licença TRIAL exige validade.');
    if (validUntil && Date.parse(validUntil) <= Date.parse(validFrom)) return ctx.fail(res, 400, 'INVALID_VALIDITY', 'A validade final deve ser posterior à data inicial.');
    await ctx.withTransaction(ctx.db, async () => {
      const current = await ctx.get(ctx.db, 'SELECT COUNT(*) AS total FROM licenses WHERE customer_id=?', [customer.id]);
      const adjustmentId = ctx.id();
      const last = await ctx.get(ctx.db, `SELECT MAX(CAST(SUBSTR(license_number, INSTR(license_number, '-') + 1) AS INTEGER)) AS last_number
        FROM licenses WHERE customer_id = ?`, [customer.id]);
      let next = Number(last?.last_number || 0) + 1;
      for (let i = 0; i < quantity; i += 1) {
        const licenseId = ctx.id(); const number = `${customer.slug.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'LIC'}-${String(next++).padStart(6, '0')}`;
        await ctx.run(ctx.db, `INSERT INTO licenses (id, customer_id, license_number, status, valid_from, valid_until, license_type, expires_at, created_at, updated_at)
          VALUES (?, ?, ?, 'AVAILABLE', ?, ?, ?, ?, ?, ?)`, [licenseId, customer.id, number, validFrom, validUntil, licenseType, expiresAt, ctx.nowIso(), ctx.nowIso()]);
        await ctx.run(ctx.db, 'UPDATE licenses SET owner_organization_id = ?, allocated_organization_id = ? WHERE id = ?', [`customer-${customer.id}`, `customer-${customer.id}`, licenseId]);
        await ctx.audit(ctx.db, req.session.user.id, customer.id, 'LICENSE', licenseId, 'LICENSE_CREATED', null, { licenseNumber: number, adjustmentId });
      }
      await ctx.audit(ctx.db, req.session.user.id, customer.id, 'CUSTOMER', customer.id, 'LICENSE_QUANTITY_ADJUSTED', null,
        { adjustmentId, previousTotal:Number(current.total), newTotal:Number(current.total)+quantity, quantity, validFrom, validUntil, licenseType });
    });
    return ctx.ok(res, { customer: (await ctx.customerSummary(ctx.db, 'c.id = ?', [customer.id]))[0] });
  });

  ctx.app.get('/api/admin/customers/:id/license-history', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const customer = await ctx.getCustomer(ctx.db, req.params.id);
    if (!customer) return ctx.fail(res, 404, 'CUSTOMER_NOT_FOUND', 'Empresa não encontrada.');
    const page = Math.max(1, Math.min(1000000, Math.floor(Number(req.query.page) || 1)));
    const filter = "a.customer_id=? AND (a.action='LICENSE_QUANTITY_ADJUSTED' OR (a.action IN ('LICENSE_CREATED','LICENSE_DELETED','LICENSE_VALIDITY_CHANGED') AND COALESCE(json_extract(CASE WHEN json_valid(a.metadata) THEN a.metadata ELSE '{}' END,'$.adjustmentId'),'')=''))";
    const [count, rows] = await Promise.all([
      ctx.get(ctx.db, 'SELECT COUNT(*) AS total FROM audit_logs a WHERE '+filter, [customer.id]),
      ctx.all(ctx.db, 'SELECT a.id,a.action,a.created_at,a.metadata,u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id WHERE '+filter+' ORDER BY a.id DESC LIMIT 20 OFFSET ?', [customer.id,(page-1)*20])
    ]);
    return ctx.ok(res, { page, total: Number(count?.total || 0), entries: rows.map(row => {
      let metadata = {}; try { metadata = JSON.parse(row.metadata || '{}'); } catch (_) {}
      return { id:row.id, action:row.action, created_at:row.created_at, actor_name:row.actor_name, metadata };
    }) });
  });

  ctx.app.patch('/api/admin/customers/:id/licenses', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const customer = await ctx.getCustomer(ctx.db, req.params.id);
    if (!customer) return ctx.fail(res, 404, 'CUSTOMER_NOT_FOUND', 'Empresa não encontrada.');
    const hasTotal = req.body.totalLicenses !== null && req.body.totalLicenses !== undefined && String(req.body.totalLicenses).trim() !== '';
    const totalLicenses = hasTotal ? Math.floor(Number(req.body.totalLicenses)) : null;
    const additionalLicenses = Math.floor(Number(req.body.additionalLicenses || 0));
    if (hasTotal && (!Number.isInteger(totalLicenses) || totalLicenses < 0 || totalLicenses > 100000)) return ctx.fail(res, 400, 'INVALID_TOTAL_LICENSES', 'O total deve estar entre 0 e 100.000.');
    if (!hasTotal && (!Number.isInteger(additionalLicenses) || additionalLicenses < 1 || additionalLicenses > 500)) return ctx.fail(res, 400, 'INVALID_ADDITIONAL_LICENSES', 'A quantidade adicional deve estar entre 1 e 500.');
    if (hasTotal && additionalLicenses > 0) return ctx.fail(res, 400, 'LICENSE_UPDATE_MODES_CONFLICT', 'Informe o total existente ou uma quantidade adicional, não os dois.');
    const licenseType = String(req.body.type || req.body.licenseType || 'STANDARD').toUpperCase();
    if (!['STANDARD', 'TRIAL'].includes(licenseType)) return ctx.fail(res, 400, 'INVALID_LICENSE_TYPE', 'Tipo de licença inválido.');
    if ((req.body.validFrom && !ctx.parseOptionalDate(req.body.validFrom)) || (req.body.validUntil && !ctx.parseOptionalDate(req.body.validUntil)))
      return ctx.fail(res, 400, 'INVALID_VALIDITY', 'Informe datas de validade válidas.');
    const validFrom = ctx.parseOptionalDate(req.body.validFrom) || ctx.nowIso();
    const validUntil = ctx.parseOptionalDate(req.body.validUntil);
    const expiresAt = licenseType === 'TRIAL' ? (ctx.parseOptionalDate(req.body.expiresAt) || validUntil) : null;
    if (licenseType === 'TRIAL' && !expiresAt) return ctx.fail(res, 400, 'TRIAL_EXPIRY_REQUIRED', 'Licença TRIAL exige validade.');
    if (validUntil && Date.parse(validUntil) <= Date.parse(validFrom)) return ctx.fail(res, 400, 'INVALID_VALIDITY', 'A validade final deve ser posterior à data inicial.');
    await ctx.withTransaction(ctx.db, async () => {
      if (req.body.endTrial && licenseType !== 'TRIAL') await ctx.endTrialLicenses(customer.id, validUntil, req.session.user.id);
      const current = await ctx.get(ctx.db, 'SELECT COUNT(*) AS total, SUM(CASE WHEN status != \'AVAILABLE\' THEN 1 ELSE 0 END) AS protected_total FROM licenses WHERE customer_id=?', [customer.id]);
      const currentTotal = Number(current?.total || 0);
      const protectedTotal = Number(current?.protected_total || 0);
      const targetTotal = hasTotal ? totalLicenses : currentTotal + additionalLicenses;
      if (targetTotal < protectedTotal) throw Object.assign(new Error(`O total não pode ser menor que ${protectedTotal}, pois existem licenças em uso ou com status protegido.`), { statusCode: 409, code: 'LICENSE_TOTAL_BELOW_PROTECTED' });
      const adjustmentId = ctx.id();
      const toRemove = Math.max(0, currentTotal - targetTotal);
      if (toRemove) {
        const removable = await ctx.all(ctx.db, 'SELECT id,license_number FROM licenses WHERE customer_id=? AND status=\'AVAILABLE\' ORDER BY license_number DESC LIMIT ?', [customer.id, toRemove]);
        if (removable.length !== toRemove) throw Object.assign(new Error('Não foi possível reduzir o total sem remover licenças protegidas.'), { statusCode: 409, code: 'LICENSE_REDUCTION_UNAVAILABLE' });
        for (const license of removable) {
          await ctx.run(ctx.db, 'DELETE FROM licenses WHERE id=? AND customer_id=? AND status=\'AVAILABLE\'', [license.id, customer.id]);
          await ctx.audit(ctx.db, req.session.user.id, customer.id, 'LICENSE', license.id, 'LICENSE_DELETED', 'TOTAL_ADJUSTMENT', { reason: 'TOTAL_LICENSES_UPDATED', adjustmentId, licenseNumber:license.license_number });
        }
      }
      const toAdd = Math.max(0, targetTotal - currentTotal);
      if (toAdd) {
        const last = await ctx.get(ctx.db, `SELECT MAX(CAST(SUBSTR(license_number, INSTR(license_number, '-') + 1) AS INTEGER)) AS last_number FROM licenses WHERE customer_id = ?`, [customer.id]);
        let next = Number(last?.last_number || 0) + 1;
        for (let i = 0; i < toAdd; i += 1) {
          const licenseId = ctx.id(); const number = `${customer.slug.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'LIC'}-${String(next++).padStart(6, '0')}`; const stamp = ctx.nowIso();
          await ctx.run(ctx.db, `INSERT INTO licenses (id, customer_id, license_number, status, valid_from, valid_until, license_type, expires_at, created_at, updated_at) VALUES (?, ?, ?, 'AVAILABLE', ?, ?, ?, ?, ?, ?)`, [licenseId, customer.id, number, validFrom, validUntil, licenseType, expiresAt, stamp, stamp]);
          await ctx.run(ctx.db, 'UPDATE licenses SET owner_organization_id=?, allocated_organization_id=? WHERE id=?', [`customer-${customer.id}`, `customer-${customer.id}`, licenseId]);
          await ctx.audit(ctx.db, req.session.user.id, customer.id, 'LICENSE', licenseId, 'LICENSE_CREATED', null, { licenseNumber: number, adjustmentId, reason: hasTotal ? 'TOTAL_LICENSES_UPDATED' : 'ADDITIONAL_LICENSES' });
        }
      }
      if (targetTotal !== currentTotal) {
        await ctx.audit(ctx.db, req.session.user.id, customer.id, 'CUSTOMER', customer.id, 'LICENSE_QUANTITY_ADJUSTED', null,
          { adjustmentId, previousTotal:currentTotal, newTotal:targetTotal, quantity:targetTotal-currentTotal,
            validFrom:toAdd ? validFrom : null, validUntil:toAdd ? validUntil : null, licenseType:toAdd ? licenseType : null });
      }
    });
    return ctx.ok(res, { customer: (await ctx.customerSummary(ctx.db, 'c.id = ?', [customer.id]))[0] });
  });

  ctx.app.get('/api/admin/licenses', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const target = ctx.clean(req.query.organizationId, 100);
    const customerId = target && target.startsWith('customer-') ? target.slice('customer-'.length) : null;
    return ctx.ok(res, { licenses: await ctx.all(ctx.db, `SELECT l.*, c.name AS customer_name, t.name AS terminal_name
      FROM licenses l JOIN customers c ON c.id = l.customer_id LEFT JOIN terminals t ON t.license_id = l.id AND t.status != 'INACTIVE'
      ${target ? (customerId ? 'WHERE l.customer_id = ?' : 'WHERE l.allocated_organization_id = ?') : ''}
      ORDER BY c.name COLLATE NOCASE, l.license_number`, target ? [customerId || target] : []) });
  });
  ctx.app.get('/api/admin/licenses/:id', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const license = await ctx.getLicenseDetail(ctx.db, req.params.id);
    if (!license) return ctx.fail(res, 404, 'LICENSE_NOT_FOUND', 'Licença não encontrada.');
    const auditLogs = await ctx.all(ctx.db, `SELECT a.*, u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
      WHERE a.entity_type = 'LICENSE' AND a.entity_id = ? ORDER BY a.created_at DESC LIMIT 50`, [license.id]);
    return ctx.ok(res, { license, audit: auditLogs });
  });
  ctx.app.post('/api/admin/licenses/:id/suspend', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const license = await ctx.getLicense(ctx.db, req.params.id);
    if (!license) return ctx.fail(res, 404, 'LICENSE_NOT_FOUND', 'Licença não encontrada.');
    await ctx.run(ctx.db, `UPDATE licenses SET status = 'SUSPENDED', updated_at = ? WHERE id = ? AND status IN ('AVAILABLE','ACTIVE')`, [ctx.nowIso(), license.id]);
    await ctx.audit(ctx.db, req.session.user.id, license.customer_id, 'LICENSE', license.id, 'LICENSE_SUSPENDED', ctx.clean(req.body.reason || 'ADMINISTRATIVE', 60));
    return ctx.ok(res, { license: await ctx.getLicense(ctx.db, license.id) });
  });
  ctx.app.post('/api/admin/licenses/:id/reactivate', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const license = await ctx.getLicense(ctx.db, req.params.id);
    if (!license) return ctx.fail(res, 404, 'LICENSE_NOT_FOUND', 'Licença não encontrada.');
    const terminal = await ctx.get(ctx.db, `SELECT id FROM terminals WHERE license_id = ? AND status != 'INACTIVE' LIMIT 1`, [license.id]);
    const nextStatus = terminal ? 'ACTIVE' : 'AVAILABLE';
    await ctx.run(ctx.db, 'UPDATE licenses SET status = ?, updated_at = ? WHERE id = ? AND status = \'SUSPENDED\'', [nextStatus, ctx.nowIso(), license.id]);
    await ctx.audit(ctx.db, req.session.user.id, license.customer_id, 'LICENSE', license.id, 'LICENSE_REACTIVATED', null);
    return ctx.ok(res, { license: await ctx.getLicense(ctx.db, license.id) });
  });
  ctx.app.post('/api/admin/licenses/bulk', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const ids = Array.isArray(req.body.licenseIds) ? req.body.licenseIds.map((v) => ctx.clean(v, 80)).filter(Boolean) : [];
    const action = ctx.clean(req.body.action, 30).toLowerCase();
    if (!ids.length || !['suspend', 'reactivate', 'validity'].includes(action)) return ctx.fail(res, 400, 'INVALID_BULK_ACTION', 'Informe licenças e ação válida.');
    const licenses = await ctx.all(ctx.db, `SELECT l.*, (SELECT COUNT(*) FROM devices d JOIN terminals t ON t.id=d.terminal_id WHERE t.license_id=l.id AND d.status='AUTHORIZED') AS players_affected, (SELECT COUNT(*) FROM terminals t WHERE t.license_id=l.id AND t.status!='INACTIVE') AS terminals_affected FROM licenses l WHERE l.id IN (${ids.map(() => '?').join(',')})`, ids);
    if (licenses.length !== ids.length) return ctx.fail(res, 404, 'LICENSE_NOT_FOUND', 'Uma ou mais licenças não foram encontradas.');
    const impact = { players: licenses.reduce((n, l) => n + Number(l.players_affected || 0), 0), terminals: licenses.reduce((n, l) => n + Number(l.terminals_affected || 0), 0) };
    if (req.body.preview === true) return ctx.ok(res, { preview: true, licenses: licenses.map((l) => l.id), impact });
    try { await ctx.withTransaction(ctx.db, async () => { for (const license of licenses) { if (action === 'suspend') { await ctx.run(ctx.db, "UPDATE licenses SET status='SUSPENDED', updated_at=? WHERE id=? AND status IN ('AVAILABLE','ACTIVE')", [ctx.nowIso(), license.id]); await ctx.audit(ctx.db, req.session.user.id, license.customer_id, 'LICENSE', license.id, 'LICENSE_BULK_SUSPENDED', null, { impact }); } else if (action === 'reactivate') { const terminal = await ctx.get(ctx.db, "SELECT id FROM terminals WHERE license_id=? AND status!='INACTIVE' LIMIT 1", [license.id]); await ctx.run(ctx.db, "UPDATE licenses SET status=?, updated_at=? WHERE id=? AND status='SUSPENDED'", [terminal ? 'ACTIVE' : 'AVAILABLE', ctx.nowIso(), license.id]); await ctx.audit(ctx.db, req.session.user.id, license.customer_id, 'LICENSE', license.id, 'LICENSE_BULK_REACTIVATED', null, { impact }); } else { const expiresAt = ctx.parseOptionalDate(req.body.expiresAt); if (license.license_type === 'TRIAL' && !expiresAt) throw Object.assign(new Error('TRIAL exige expiresAt.'), { statusCode: 400, code: 'EXPIRY_REQUIRED' }); await ctx.run(ctx.db, 'UPDATE licenses SET expires_at=?, updated_at=? WHERE id=?', [expiresAt || null, ctx.nowIso(), license.id]); await ctx.audit(ctx.db, req.session.user.id, license.customer_id, 'LICENSE', license.id, 'LICENSE_BULK_VALIDITY_UPDATED', null, { expiresAt: expiresAt || null }); } } }); return ctx.ok(res, { updated: ids.length, impact }); } catch (e) { return ctx.fail(res, e.statusCode || 500, e.code || 'BULK_FAILED', e.message); }
  });
  ctx.app.get('/api/admin/terminals/connectivity', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const org = ctx.clean(req.query.organizationId, 100);
    if (org && !(await ctx.organizationExists(org))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const rows = await ctx.all(ctx.db, `SELECT t.id,t.status,t.location_label,t.latitude,t.longitude,t.device_location_method,d.local_ip_address,d.last_seen_at,d.app_version,d.screen_power_state,d.screen_power_at,c.captured_at AS capture_at FROM terminals t
      LEFT JOIN device_screen_captures c ON c.device_id=(SELECT dx.id FROM devices dx WHERE dx.terminal_id=t.id AND dx.status='AUTHORIZED' LIMIT 1) LEFT JOIN devices d ON d.terminal_id=t.id
      WHERE (?='' OR COALESCE(t.organization_id,'customer-' || t.customer_id)=?)`, [org, org]);
    res.set('Cache-Control', 'no-store');
    return ctx.ok(res, { terminals: ctx.addConnectionStatus(rows) });
  });
  ctx.app.get('/api/admin/terminals', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const organizationId = ctx.clean(req.query.organizationId, 100);
    if (organizationId && !(await ctx.organizationExists(organizationId))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const terminals = ctx.addConnectionStatus(await ctx.all(ctx.db, `SELECT t.*, COALESCE(t.organization_id, 'customer-' || t.customer_id) AS organization_id, c.name AS customer_name, l.license_number,
    d.device_uuid, d.manufacturer, d.model, d.android_version, d.app_version, d.screen_power_state, d.screen_power_at, d.status AS device_status, d.last_seen_at, d.last_ip_address, d.local_ip_address,
    p.id AS playlist_id, p.name AS playlist_name, ${ctx.terminalPreviewFields()}
    FROM terminals t JOIN customers c ON c.id = t.customer_id JOIN licenses l ON l.id = t.license_id
    LEFT JOIN devices d ON d.terminal_id = t.id
    LEFT JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.active=1
    LEFT JOIN playlists p ON p.id=tpa.playlist_id
    WHERE (? = '' OR COALESCE(t.organization_id, 'customer-' || t.customer_id) = ?)
    ORDER BY c.name COLLATE NOCASE, t.name COLLATE NOCASE`, [organizationId, organizationId]));
    await ctx.attachTerminalFramePreviews(ctx.db, terminals, ctx.normalizeFrameConfig);
    return ctx.ok(res, { terminals });
  });
  ctx.app.get('/api/admin/terminals/:id', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const terminal = await ctx.getTerminalDetail(ctx.db, req.params.id);
    if (!terminal) return ctx.fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
    const auditLogs = await ctx.all(ctx.db, `SELECT a.*, u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
      WHERE a.entity_type = 'TERMINAL' AND a.entity_id = ? ORDER BY a.created_at DESC LIMIT 50`, [terminal.id]);
    return ctx.ok(res, { terminal, audit: auditLogs });
  });
  ctx.app.get('/api/organizations/:orgId/users', ctx.requireManageableOrganizationAdmin(ctx.db), async (req,res)=>{
    const { listOrganizationUsers } = require('../shared/organization-user-lifecycle');
    return ctx.ok(res,{users:await listOrganizationUsers(ctx,req.params.orgId,ctx.clean(req.query.status,20).toUpperCase())});
  });
  ctx.app.post('/api/organizations/:orgId/users/:userId/restore', ctx.requireManageableOrganizationAdmin(ctx.db), async (req,res) =>
    require('../shared/organization-user-lifecycle').restoreOrganizationUser(ctx,req,res,req.params.orgId,req.params.userId));
  ctx.app.get('/api/organizations/:orgId/available-users', ctx.requireManageableOrganizationAdmin(ctx.db), async (req,res)=>{
    const { organizationLinkScope, branchUsers }=require('../shared/user-link-scope');
    const scope=await organizationLinkScope(ctx.db,req.params.orgId);
    if(!scope)return ctx.fail(res,404,'ORGANIZATION_NOT_FOUND','Empresa não encontrada.');
    return ctx.ok(res,{users:await branchUsers(ctx.db,scope)});
  });
  ctx.app.post('/api/organizations/:orgId/users/link', ctx.requireManageableOrganizationAdmin(ctx.db), async (req,res)=>{
    const { organizationLinkScope, branchUsers }=require('../shared/user-link-scope');
    const scope=await organizationLinkScope(ctx.db,req.params.orgId);
    if(!scope)return ctx.fail(res,404,'ORGANIZATION_NOT_FOUND','Empresa não encontrada.');
    const userId=ctx.clean(req.body?.userId,100),role=ctx.clean(req.body?.role,20).toUpperCase();
    if(!userId||!['ADMIN','EDITOR'].includes(role))return ctx.fail(res,400,'INVALID_MEMBERSHIP','Selecione uma conta e um perfil válido.');
    const user=(await branchUsers(ctx.db,scope)).find(item=>item.id===userId);
    if(!user)return ctx.fail(res,404,'USER_NOT_FOUND','Conta ativa não encontrada neste ramo.');
    const stamp=ctx.nowIso();
    try {
      await ctx.withTransaction(ctx.db,async()=>{
        await ctx.run(ctx.db,'INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)',[userId,scope.target,role,stamp]);
        await ctx.audit(ctx.db,req.session.user.id,scope.customerId,'MEMBERSHIP',userId,'MEMBERSHIP_LINKED',null,{organizationId:scope.target,role});
      });
    } catch(error) {
      if(/UNIQUE|constraint/i.test(error.message))return ctx.fail(res,409,'MEMBERSHIP_EXISTS','Esta conta já está vinculada à empresa.');
      throw error;
    }
    return ctx.ok(res,{user:{...user,role,created_at:stamp}});
  });
  ctx.app.post('/api/organizations/:orgId/users', ctx.requireManageableOrganizationAdmin(ctx.db), async (req,res)=>{const name=ctx.clean(req.body.name,120),userEmail=ctx.email(req.body.email),role=['ADMIN','EDITOR'].includes(req.body.role)?req.body.role:'EDITOR',invited=!req.body.password,password=invited?ctx.crypto.randomBytes(32).toString('base64url'):String(req.body.password),avatar=req.body.avatar==null||req.body.avatar===''?null:String(req.body.avatar);if(!name||!userEmail||password.length<(userEmail.includes("@")?8:3))return ctx.fail(res,400,'INVALID_USER','Dados de usuário inválidos.');if(avatar&&(!/^data:image\/(png|jpeg|webp);base64,/i.test(avatar)||avatar.length>8*1024*1024))return ctx.fail(res,400,'USER_AVATAR_INVALID','A logo deve ser PNG, JPG ou WEBP e ter até 6 MB.');if(await ctx.get(ctx.db,'SELECT id FROM users WHERE email=?',[userEmail]))return ctx.fail(res,409,'EMAIL_IN_USE','E-mail já utilizado.');const userId=ctx.id(),stamp=ctx.nowIso();await ctx.withTransaction(ctx.db,async()=>{await ctx.run(ctx.db,`INSERT INTO users(id,customer_id,organization_id,name,email,avatar_data,password_hash,role,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'TENANT_ADMIN','ACTIVE',?,?)`,[userId,req.session.user.customerId,req.params.orgId,name,userEmail,avatar,await ctx.bcrypt.hash(password,10),stamp,stamp]);await ctx.run(ctx.db,'INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)',[userId,req.params.orgId,role,stamp]);await ctx.audit(ctx.db,req.session.user.id,req.session.user.customerId,'MEMBERSHIP',userId,'MEMBERSHIP_CREATED',null,{organizationId:req.params.orgId});});return ctx.ok(res,{user:await ctx.get(ctx.db,'SELECT id,name,email,avatar_data,status,organization_id FROM users WHERE id=?',[userId]),...(invited?{accessPath:await ctx.accessLinks.issue(userId)}:{})});});
  ctx.app.patch('/api/organizations/:orgId/users/:userId', ctx.requireManageableOrganizationAdmin(ctx.db), async (req, res) => {
    const member = await ctx.get(ctx.db, 'SELECT m.*,u.email FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.user_id=? AND m.organization_id=?', [req.params.userId, req.params.orgId]);
    if (!member) return ctx.fail(res, 404, 'USER_NOT_FOUND', 'Usuário não encontrado.');
    if (req.body.role !== undefined && !['ADMIN', 'EDITOR'].includes(req.body.role)) return ctx.fail(res, 400, 'INVALID_ROLE', 'Role inválida.');
    if (req.body.status !== undefined && !['ACTIVE', 'SUSPENDED'].includes(req.body.status)) return ctx.fail(res, 400, 'INVALID_STATUS', 'Status inválido.');
    const name = req.body.name !== undefined ? ctx.clean(req.body.name, 120) : undefined;
    const userEmail = req.body.email !== undefined ? ctx.email(req.body.email) : undefined;
    const password = req.body.password !== undefined ? String(req.body.password || '') : undefined;
    const avatar = req.body.avatar !== undefined ? (req.body.avatar ? String(req.body.avatar) : null) : undefined;
    if (name !== undefined && !name) return ctx.fail(res, 400, 'INVALID_USER', 'Informe o nome do usuário.');
    if (userEmail !== undefined && !userEmail) return ctx.fail(res, 400, 'INVALID_USER', 'Informe um usuário ou e-mail.');
    if (password !== undefined && password !== '' && password.length < ((userEmail ?? member.email).includes('@') ? 8 : 3)) return ctx.fail(res, 400, 'INVALID_PASSWORD', 'Senha fora dos limites permitidos.');
    if (avatar !== undefined && avatar && (!/^data:image\/(png|jpeg|webp);base64,/i.test(avatar) || avatar.length > 8 * 1024 * 1024)) return ctx.fail(res, 400, 'USER_AVATAR_INVALID', 'A logo deve ser PNG, JPG ou WEBP e ter até 6 MB.');
    if (userEmail !== undefined) {
      const duplicate = await ctx.get(ctx.db, 'SELECT id FROM users WHERE email=? AND id<>?', [userEmail, req.params.userId]);
      if (duplicate) return ctx.fail(res, 409, 'EMAIL_IN_USE', 'E-mail já utilizado.');
    }
    await ctx.withTransaction(ctx.db, async () => {
      if (req.body.role !== undefined) await ctx.run(ctx.db, 'UPDATE memberships SET role=? WHERE user_id=? AND organization_id=?', [req.body.role, req.params.userId, req.params.orgId]);
      if (req.body.status !== undefined) await ctx.run(ctx.db, 'UPDATE users SET status=?,updated_at=? WHERE id=?', [req.body.status, ctx.nowIso(), req.params.userId]);
      const updates = []; const params = [];
      if (name !== undefined) { updates.push('name=?'); params.push(name); }
      if (userEmail !== undefined) { updates.push('email=?'); params.push(userEmail); }
      if (password) { updates.push('password_hash=?'); params.push(await ctx.bcrypt.hash(password, 10)); }
      if (avatar !== undefined) { updates.push('avatar_data=?'); params.push(avatar); }
      const invalidateSessions = userEmail !== undefined || Boolean(password) || req.body.status !== undefined || req.body.role !== undefined;
      if (updates.length || invalidateSessions) {
        if (invalidateSessions) updates.push('session_version=session_version+1');
        updates.push('updated_at=?'); params.push(ctx.nowIso(), req.params.userId);
        await ctx.run(ctx.db, `UPDATE users SET ${updates.join(',')} WHERE id=?`, params);
      }
    });
    return ctx.ok(res, { user: await ctx.get(ctx.db, 'SELECT id,name,email,status,organization_id FROM users WHERE id=?', [req.params.userId]) });
  });
  ctx.app.delete('/api/organizations/:orgId/users/:userId', ctx.requireManageableOrganizationAdmin(ctx.db), async (req, res) => {
    const member = await ctx.get(ctx.db, 'SELECT m.role,u.status,u.customer_id FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.user_id=? AND m.organization_id=?', [req.params.userId, req.params.orgId]);
    if (!member) return ctx.fail(res, 404, 'USER_NOT_FOUND', 'Usuário não encontrado nesta empresa.');
    if (req.session.user.id === req.params.userId) return ctx.fail(res, 409, 'CANNOT_REMOVE_SELF', 'Não é possível remover seu próprio acesso.');
    if (member.role === 'ADMIN' && member.status === 'ACTIVE') {
      const admins = await ctx.get(ctx.db, "SELECT COUNT(*) AS total FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=? AND m.role='ADMIN' AND u.status='ACTIVE'", [req.params.orgId]);
      if (Number(admins?.total || 0) <= 1) return ctx.fail(res, 409, 'LAST_ORGANIZATION_ADMIN', 'A empresa precisa manter pelo menos um administrador ativo.');
    }
    const result = await require('../shared/remove-organization-user').removeOrganizationUser(ctx, {
      userId: req.params.userId, organizationId: req.params.orgId, actorId: req.session.user.id, customerId: member.customer_id
    });
    return ctx.ok(res, result);
  });
  ctx.app.get('/api/organizations/:orgId/licenses', ctx.requireManageableOrganization(ctx.db), async(req,res)=>ctx.ok(res,{licenses:await ctx.all(ctx.db,'SELECT * FROM licenses WHERE allocated_organization_id=? ORDER BY license_number',[req.params.orgId])}));
  ctx.app.get('/api/organizations/:orgId/entitlements', ctx.requireManageableOrganization(ctx.db), async(req,res)=>ctx.ok(res,{entitlements:await ctx.all(ctx.db,'SELECT feature,enabled FROM organization_entitlements WHERE organization_id=? ORDER BY feature',[req.params.orgId])}));
  ctx.app.get('/api/organizations/:orgId/permissions', ctx.requireManageableOrganization(ctx.db), async(req,res)=>ctx.ok(res,{permissions:await ctx.all(ctx.db,'SELECT permission,enabled FROM organization_permissions WHERE organization_id=? ORDER BY permission',[req.params.orgId])}));
  ctx.app.get('/api/organizations/:orgId/terminals', ctx.requireManageableOrganization(ctx.db), async(req,res)=>ctx.ok(res,{terminals:ctx.addConnectionStatus(await ctx.all(ctx.db,`SELECT t.*,l.license_number,d.device_uuid,d.manufacturer,d.model,d.status AS device_status,d.last_seen_at,d.last_ip_address, d.local_ip_address,p.id AS playlist_id,p.name AS playlist_name FROM terminals t JOIN licenses l ON l.id=t.license_id LEFT JOIN devices d ON d.terminal_id=t.id LEFT JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.active=1 LEFT JOIN playlists p ON p.id=tpa.playlist_id WHERE t.organization_id=? ORDER BY t.name`,[req.params.orgId]))}));
  ctx.app.get('/api/organizations/:orgId/audit', ctx.requireManageableOrganization(ctx.db), async(req,res)=>ctx.ok(res,{audit:await ctx.all(ctx.db,'SELECT * FROM audit_logs WHERE customer_id=? AND metadata LIKE ? ORDER BY created_at DESC LIMIT 100',[req.session.user.customerId,`%${req.params.orgId}%`])}));
};

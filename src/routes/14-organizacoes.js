// Rotas: organizacoes (7 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  ctx.app.post('/api/admin/organizations/:orgId/users', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const organization = await ctx.platformCustomerOrganization(req.params.orgId);
    if (!organization) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const name = ctx.clean(req.body?.name, 120);
    const userEmail = ctx.email(req.body?.email);
    const invited = !req.body?.password;
    const password = invited ? ctx.crypto.randomBytes(32).toString('base64url') : String(req.body.password);
    const role = ctx.clean(req.body?.role, 20).toUpperCase();
    if (!name || !userEmail || password.length < ((userEmail ?? member.email).includes('@') ? 8 : 3)) return ctx.fail(res, 400, 'INVALID_USER', 'Informe nome, usuário ou e-mail e uma senha válida.');
    if (!['ADMIN', 'EDITOR'].includes(role)) return ctx.fail(res, 400, 'INVALID_ROLE', 'Selecione um perfil de acesso válido.');
    if (await ctx.get(ctx.db, 'SELECT id FROM users WHERE email=?', [userEmail])) return ctx.fail(res, 409, 'EMAIL_IN_USE', 'Este e-mail já pertence a uma conta do sistema.');
    const userId = ctx.id();
    const stamp = ctx.nowIso();
    try {
      await ctx.withTransaction(ctx.db, async () => {
        await ctx.run(ctx.db, `INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at)
          VALUES(?,?,?,?,?,?, 'TENANT_ADMIN','ACTIVE',?,?)`,
        [userId, organization.customer_id, organization.id, name, userEmail, await ctx.bcrypt.hash(password, 10), stamp, stamp]);
        await ctx.run(ctx.db, 'INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)', [userId, organization.id, role, stamp]);
        await ctx.audit(ctx.db, req.session.user.id, organization.customer_id, 'MEMBERSHIP', userId, 'MEMBERSHIP_CREATED', null, { organizationId: organization.id, role });
      });
      return ctx.ok(res, { user: { id: userId, name, email: userEmail, status: 'ACTIVE', role, organization_id: organization.id }, ...(invited ? { accessPath: await ctx.accessLinks.issue(userId) } : {}) });
    } catch (_) {
      return ctx.fail(res, 500, 'USER_CREATE_FAILED', 'Não foi possível criar o acesso para esta empresa.');
    }
  });
  ctx.app.patch('/api/admin/organizations/:orgId/users/:userId', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const organization = await ctx.platformCustomerOrganization(req.params.orgId);
    if (!organization) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const userId = ctx.clean(req.params.userId, 100);
    const member = await ctx.get(ctx.db, `SELECT m.role AS membership_role, u.id, u.name, u.email, u.status, u.customer_id, u.role AS account_role
      FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.user_id=? AND m.organization_id=?`, [userId, organization.id]);
    if (!member || member.account_role !== 'TENANT_ADMIN') return ctx.fail(res, 404, 'USER_NOT_FOUND', 'Acesso não encontrado nesta empresa.');
    if (member.customer_id && member.customer_id !== organization.customer_id) return ctx.fail(res, 403, 'USER_SCOPE_FORBIDDEN', 'A conta pertence a outra empresa.');
    if (req.body?.status !== undefined) return ctx.fail(res, 400, 'GLOBAL_ACCOUNT_STATUS', 'O status ativa ou suspende a conta em todas as empresas; altere-o na gestão global de usuários.');
    if (req.body?.role !== undefined && !['ADMIN', 'EDITOR'].includes(req.body.role)) return ctx.fail(res, 400, 'INVALID_ROLE', 'Perfil de acesso inválido.');
    const name = req.body?.name !== undefined ? ctx.clean(req.body.name, 120) : undefined;
    const userEmail = req.body?.email !== undefined ? ctx.email(req.body.email) : undefined;
    const password = req.body?.password !== undefined ? String(req.body.password || '') : undefined;
    if (name !== undefined && !name) return ctx.fail(res, 400, 'INVALID_USER', 'Informe o nome do usuário.');
    if (userEmail !== undefined && !userEmail) return ctx.fail(res, 400, 'INVALID_USER', 'Informe um usuário ou e-mail.');
    if (password !== undefined && password !== '' && password.length < ((userEmail ?? member.email).includes('@') ? 8 : 3)) return ctx.fail(res, 400, 'INVALID_PASSWORD', 'Senha fora dos limites permitidos.');
    if (userEmail !== undefined) {
      const duplicate = await ctx.get(ctx.db, 'SELECT id FROM users WHERE email=? AND id<>?', [userEmail, userId]);
      if (duplicate) return ctx.fail(res, 409, 'EMAIL_IN_USE', 'Este e-mail já pertence a outra conta.');
    }
    const roleChanged = req.body?.role !== undefined && req.body.role !== member.membership_role;
    const accountFieldsChanged = [name !== undefined, userEmail !== undefined, Boolean(password)].some(Boolean);
    try {
      await ctx.withTransaction(ctx.db, async () => {
        if (roleChanged) await ctx.run(ctx.db, 'UPDATE memberships SET role=? WHERE user_id=? AND organization_id=?', [req.body.role, userId, organization.id]);
        const updates = [];
        const params = [];
        if (name !== undefined) { updates.push('name=?'); params.push(name); }
        if (userEmail !== undefined) { updates.push('email=?'); params.push(userEmail); }
        if (password) { updates.push('password_hash=?'); params.push(await ctx.bcrypt.hash(password, 10)); }
        if (!member.customer_id) { updates.push('customer_id=?'); params.push(organization.customer_id); }
        if (updates.length) { updates.push('session_version=session_version+1'); updates.push('updated_at=?'); params.push(ctx.nowIso(), userId); await ctx.run(ctx.db, `UPDATE users SET ${updates.join(',')} WHERE id=?`, params); }
        if (roleChanged || accountFieldsChanged) {
          await ctx.audit(ctx.db, req.session.user.id, organization.customer_id, 'MEMBERSHIP', userId, 'MEMBERSHIP_UPDATED', null,
            { organizationId: organization.id, previousRole: member.membership_role, role: req.body?.role ?? member.membership_role, accountFieldsChanged });
        }
      });
      return ctx.ok(res, { user: { id: userId, name: name ?? member.name, email: userEmail ?? member.email, status: member.status, role: req.body?.role ?? member.membership_role, organization_id: organization.id } });
    } catch (_) {
      return ctx.fail(res, 500, 'USER_UPDATE_FAILED', 'Não foi possível atualizar o acesso desta empresa.');
    }
  });
  ctx.app.put('/api/admin/organizations/:orgId/access', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const organization = await ctx.platformCustomerOrganization(req.params.orgId);
    if (!organization) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const kind = ctx.clean(req.body?.kind, 20);
    const table = kind === 'entitlements' ? 'organization_entitlements' : kind === 'permissions' ? 'organization_permissions' : '';
    const field = kind === 'entitlements' ? 'feature' : 'permission';
    const allowed = ctx.platformCompanyAccessCatalog[kind];
    const settings = req.body?.settings;
    if (!table || !Array.isArray(settings) || settings.length < 1 || settings.length > allowed.size) {
      return ctx.fail(res, 400, 'INVALID_ACCESS_SETTINGS', 'Informe configurações de acesso válidas.');
    }
    const normalized = [];
    const seen = new Set();
    for (const setting of settings) {
      const key = ctx.clean(setting?.key, 100);
      if (!allowed.has(key) || seen.has(key) || typeof setting.enabled !== 'boolean') {
        return ctx.fail(res, 400, 'INVALID_ACCESS_SETTING', 'Uma ou mais configurações de acesso são inválidas.');
      }
      seen.add(key);
      normalized.push({ key, enabled: setting.enabled });
    }
    try {
      await ctx.withTransaction(ctx.db, async () => {
        for (const setting of normalized) {
          const previous = await ctx.get(ctx.db, `SELECT enabled FROM ${table} WHERE organization_id = ? AND ${field} = ?`, [organization.id, setting.key]);
          const previousEnabled = Number(previous?.enabled) === 1;
          if (previousEnabled === setting.enabled) continue;
          await ctx.run(ctx.db, `INSERT INTO ${table}(organization_id, ${field}, enabled) VALUES(?,?,?)
            ON CONFLICT(organization_id, ${field}) DO UPDATE SET enabled = excluded.enabled`,
          [organization.id, setting.key, setting.enabled ? 1 : 0]);
          await ctx.audit(ctx.db, req.session.user.id, organization.customer_id, 'ORGANIZATION', organization.id,
            kind === 'entitlements' ? 'ORGANIZATION_ENTITLEMENT_CHANGED' : 'ORGANIZATION_PERMISSION_CHANGED', null,
            { organizationId: organization.id, [field]: setting.key, previousEnabled, enabled: setting.enabled });
        }
      });
      return ctx.ok(res, { settings: normalized });
    } catch (_) {
      return ctx.fail(res, 500, 'ACCESS_SETTINGS_SAVE_FAILED', 'Não foi possível salvar as configurações da empresa.');
    }
  });
  ctx.app.get('/api/admin/organizations/:orgId/white-label', ctx.requireRole('SUPER_ADMIN'), async (req,res)=>{ const org=await ctx.whiteLabelOrganization(req,res); if(!org||res.headersSent)return; return ctx.ok(res,{organization:org,profile:await ctx.ensureWhiteLabelProfile(org)}); });
  ctx.app.put('/api/admin/organizations/:orgId/white-label', ctx.requireRole('SUPER_ADMIN'), async (req,res)=>{ const org=await ctx.whiteLabelOrganization(req,res); if(!org||res.headersSent)return; const body=req.body||{}, current=await ctx.ensureWhiteLabelProfile(org); const profile={displayName:ctx.clean(body.display_name||body.displayName||current.display_name||org.name,120),slug:ctx.slugify(body.slug||current.slug||org.name),applicationId:ctx.clean(body.application_id||body.applicationId||current.application_id,160),primaryColor:ctx.clean(body.primary_color||current.primary_color||'#E31B23',20),backgroundColor:ctx.clean(body.background_color||current.background_color||'#101114',20),versionName:ctx.clean(body.version_name||current.version_name||'1.0.0',30),versionCode:Number(body.version_code||current.version_code||1)}; if(!ctx.validApplicationId(profile.applicationId))return ctx.fail(res,400,'INVALID_APPLICATION_ID','Application ID inválido.'); if(current.application_id_locked_at&&current.application_id!==profile.applicationId)return ctx.fail(res,409,'APPLICATION_ID_LOCKED','Application ID já está bloqueado.'); if(!Number.isInteger(profile.versionCode)||profile.versionCode<1)return ctx.fail(res,400,'INVALID_VERSION_CODE','Version code inválido.'); const duplicate=await ctx.get(ctx.db,'SELECT organization_id FROM white_label_profiles WHERE application_id=? AND organization_id<>?',[profile.applicationId,org.id]); if(duplicate)return ctx.fail(res,409,'APPLICATION_ID_TAKEN','Application ID já está em uso por outra empresa.'); try{const stamp=ctx.nowIso(),colorsChanged=current.primary_color!==profile.primaryColor||current.background_color!==profile.backgroundColor; await ctx.run(ctx.db,`UPDATE white_label_profiles SET display_name=?,slug=?,application_id=?,primary_color=?,background_color=?,version_name=?,version_code=?,updated_at=? WHERE organization_id=?`,[profile.displayName,profile.slug,profile.applicationId,profile.primaryColor,profile.backgroundColor,profile.versionName,profile.versionCode,stamp,org.id]); let saved=await ctx.get(ctx.db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id]); if(colorsChanged){const derived=await ctx.regenerateColorDependentDerived(saved,org.id,profile.backgroundColor); const updates=[]; const params=[]; if(derived.icon_path){updates.push('icon_path=?');params.push(derived.icon_path);} if(derived.tv_banner_path){updates.push('tv_banner_path=?');params.push(derived.tv_banner_path);} if(derived.splash_path){updates.push('splash_path=?');params.push(derived.splash_path);} if(updates.length){updates.push('updated_at=?');params.push(ctx.nowIso(),org.id);await ctx.run(ctx.db,`UPDATE white_label_profiles SET ${updates.join(',')} WHERE organization_id=?`,params);saved=await ctx.get(ctx.db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id]);}} await ctx.audit(ctx.db,req.session.user.id,req.session.user.customerId,'WHITE_LABEL',org.id,'WHITE_LABEL_UPDATED',null,{organizationId:org.id,colorsChanged}); return ctx.ok(res,{profile:saved});}catch(e){return ctx.fail(res,409,'WHITE_LABEL_SAVE_FAILED','Não foi possível salvar o perfil White Label.');}});
  ctx.app.post('/api/admin/organizations/:orgId/white-label/restore-default', ctx.requireRole('SUPER_ADMIN'), async (req,res)=>{ const org=await ctx.whiteLabelOrganization(req,res); if(!org||res.headersSent)return; const current=await ctx.ensureWhiteLabelProfile(org); if(current.application_id_locked_at)return ctx.fail(res,409,'APPLICATION_ID_LOCKED','Application ID já está bloqueado.'); const stamp=ctx.nowIso(); await ctx.run(ctx.db,`UPDATE white_label_profiles SET display_name=?,slug=?,primary_color=?,background_color=?,version_name=?,version_code=?,logo_path=NULL,icon_path=NULL,tv_banner_path=NULL,splash_path=NULL,logo_kind='DEFAULT',icon_kind='DEFAULT',tv_banner_kind='DEFAULT',splash_kind='DEFAULT',updated_at=? WHERE organization_id=?`,['Aplicativo','tec-play','#E31B23','#101114','1.0.0',1,stamp,org.id]); await ctx.audit(ctx.db,req.session.user.id,req.session.user.customerId,'WHITE_LABEL',org.id,'WHITE_LABEL_RESTORED_DEFAULT',null,{organizationId:org.id}); return ctx.ok(res,{profile:await ctx.get(ctx.db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id])}); });
  ctx.app.get('/api/admin/organizations/:orgId/android-builds', ctx.requireRole('SUPER_ADMIN'), async (req,res)=>{ const org=await ctx.whiteLabelOrganization(req,res); if(!org||res.headersSent)return; const profile=await ctx.get(ctx.db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id]); const builds=await ctx.all(ctx.db,'SELECT * FROM android_build_jobs WHERE organization_id=? ORDER BY created_at DESC',[org.id]); return ctx.ok(res,{builds:builds.map(job=>({...job,is_current:ctx.buildMatchesProfile(job,org,profile),error_summary:ctx.publicBuildErrorSummary(job.error_summary)}))}); });
};

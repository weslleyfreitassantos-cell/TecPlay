// Rotas: organizacoes (23 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  ctx.app.get('/api/admin/organizations/:orgId/storage-quota', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const org = await ctx.get(ctx.db, 'SELECT id FROM organizations WHERE id=?', [req.params.orgId]);
    if (!org) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const used = await ctx.get(ctx.db, 'SELECT COALESCE(SUM(size_bytes),0) AS used_bytes FROM media_assets WHERE organization_id=?', [org.id]);
    return ctx.ok(res, { quota_bytes: await ctx.organizationStorageQuota(org.id), used_bytes: Number(used?.used_bytes || 0) });
  });
  ctx.app.put('/api/admin/organizations/:orgId/storage-quota', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const quota = Number(req.body?.quotaBytes ?? req.body?.quota_bytes);
    if (!Number.isSafeInteger(quota) || quota <= 0) return ctx.fail(res, 400, 'INVALID_STORAGE_QUOTA', 'Informe uma cota positiva em bytes.');
    const org = await ctx.get(ctx.db, 'SELECT id FROM organizations WHERE id=?', [req.params.orgId]);
    if (!org) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const used = await ctx.get(ctx.db, 'SELECT COALESCE(SUM(size_bytes),0) AS used_bytes FROM media_assets WHERE organization_id=?', [org.id]);
    if (quota < Number(used?.used_bytes || 0)) return ctx.fail(res, 409, 'STORAGE_QUOTA_BELOW_USAGE', 'A cota não pode ficar abaixo do uso atual.');
    return ctx.ok(res, { quota_bytes: await ctx.setOrganizationStorageQuota(org.id, quota), used_bytes: Number(used?.used_bytes || 0) });
  });
  ctx.app.post('/api/org/children/:id/suspend', ctx.requireOrganizationRole('ADMIN'), async (req, res) => ctx.updateChildOrganizationStatus(req, res, 'SUSPENDED', 'ORGANIZATION_SUSPENDED'));
  ctx.app.post('/api/org/children/:id/reactivate', ctx.requireOrganizationRole('ADMIN'), async (req, res) => ctx.updateChildOrganizationStatus(req, res, 'ACTIVE', 'ORGANIZATION_REACTIVATED'));
  ctx.app.delete('/api/org/children/:id', ctx.requireOrganizationRole('ADMIN'), async (req, res) => {
    const child = await ctx.get(ctx.db, 'SELECT * FROM organizations WHERE id=? AND parent_organization_id=? AND type=\'LINKED\'', [req.params.id, req.session.user.organizationId]);
    if (!child) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    if (req.body?.confirm !== true) return ctx.fail(res, 400, 'CONFIRMATION_REQUIRED', 'Confirme a exclusão da empresa.');
    const [descendants, licenses, terminals, users, assets, playlists, builds] = await Promise.all([
      ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM organizations WHERE parent_organization_id=?', [child.id]),
      ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM licenses WHERE owner_organization_id=? OR allocated_organization_id=?', [child.id, child.id]),
      ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM terminals WHERE organization_id=?', [child.id]),
      ctx.get(ctx.db, 'SELECT COUNT(DISTINCT u.id) AS count FROM users u LEFT JOIN memberships m ON m.user_id=u.id WHERE u.organization_id=? OR m.organization_id=?', [child.id, child.id]),
      ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM media_assets WHERE organization_id=?', [child.id]),
      ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM playlists WHERE organization_id=?', [child.id]),
      ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM android_build_jobs WHERE organization_id=?', [child.id])
    ]);
    if ([descendants, licenses, terminals, users, assets, playlists, builds].some((row) => Number(row?.count || 0) > 0)) return ctx.fail(res, 409, 'ORGANIZATION_NOT_EMPTY', 'Não é possível excluir uma empresa com usuários, licenças, players ou conteúdos vinculados.');
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION', child.id, 'ORGANIZATION_DELETED', null, { name: child.name, parentOrganizationId: req.session.user.organizationId });
      await ctx.run(ctx.db, 'DELETE FROM memberships WHERE organization_id=?', [child.id]);
      await ctx.run(ctx.db, 'DELETE FROM organization_entitlements WHERE organization_id=?', [child.id]);
      await ctx.run(ctx.db, 'DELETE FROM organization_permissions WHERE organization_id=?', [child.id]);
      await ctx.run(ctx.db, 'DELETE FROM organizations WHERE id=? AND parent_organization_id=?', [child.id, req.session.user.organizationId]);
    });
    return ctx.ok(res, { deleted: true, organizationId: child.id });
  });
  ctx.app.post('/api/org/children/:id/allocate', ctx.requireOrganizationRole('ADMIN'), async (req, res) => {
    const child = await ctx.get(ctx.db, 'SELECT * FROM organizations WHERE id=? AND parent_organization_id=?', [req.params.id, req.session.user.organizationId]);
    if (!child) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const licenseIds = Array.isArray(req.body.licenseIds) ? [...new Set(req.body.licenseIds.map((value) => ctx.clean(value, 80)).filter(Boolean))] : [];
    const quantity = Number(req.body.quantity);
    if (!licenseIds.length && (!Number.isInteger(quantity) || quantity < 1)) return ctx.fail(res, 400, 'LICENSES_REQUIRED', 'Informe uma quantidade de licenças válida.');
    try {
      const allocatedIds = await ctx.withTransaction(ctx.db, async () => {
        let ids = licenseIds;
        if (!ids.length) {
          const countRow = await ctx.get(ctx.db, `SELECT COUNT(*) AS available FROM licenses WHERE owner_organization_id=? AND allocated_organization_id=? AND status='AVAILABLE'`, [req.session.user.organizationId, req.session.user.organizationId]);
          const availableCount = Number(countRow?.available || 0);
          if (quantity > availableCount) throw Object.assign(new Error(`Há somente ${availableCount} licença(s) disponível(is) para distribuir.`), { statusCode: 409, code: 'INSUFFICIENT_AVAILABLE_LICENSES' });
          const available = await ctx.all(ctx.db, `SELECT id FROM licenses WHERE owner_organization_id=? AND allocated_organization_id=? AND status='AVAILABLE' ORDER BY license_number LIMIT ?`, [req.session.user.organizationId, req.session.user.organizationId, quantity]);
          if (available.length !== quantity) throw Object.assign(new Error('A quantidade disponível mudou. Atualize a lista e tente novamente.'), { statusCode: 409, code: 'LICENSE_AVAILABILITY_CHANGED' });
          ids = available.map((license) => license.id);
        }
        for (const licenseId of ids) {
          const license = await ctx.get(ctx.db, `SELECT id FROM licenses WHERE id=? AND owner_organization_id=? AND allocated_organization_id=? AND status='AVAILABLE'`, [licenseId, req.session.user.organizationId, req.session.user.organizationId]);
          if (!license) throw Object.assign(new Error('Licença indisponível para alocação.'), { statusCode: 409, code: 'LICENSE_UNAVAILABLE' });
          await ctx.run(ctx.db, `UPDATE licenses SET allocated_organization_id=?, updated_at=? WHERE id=? AND owner_organization_id=? AND allocated_organization_id=? AND status='AVAILABLE'`, [child.id, ctx.nowIso(), licenseId, req.session.user.organizationId, req.session.user.organizationId]);
          await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'LICENSE', licenseId, 'LICENSE_ALLOCATED', null, { organizationId: child.id });
        }
        return ids;
      });
      return ctx.ok(res, { organization: child, quantity: allocatedIds.length, licenseIds: allocatedIds });
    } catch (error) {
      return ctx.fail(res, error.statusCode || 500, error.code || 'ALLOCATION_FAILED', error.message);
    }
  });
  ctx.app.post('/api/org/children/:id/reclaim', ctx.requireOrganizationRole('ADMIN'), async (req, res) => {
    const child = await ctx.get(ctx.db, 'SELECT * FROM organizations WHERE id=? AND parent_organization_id=?', [req.params.id, req.session.user.organizationId]);
    if (!child) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const quantity = Math.max(0, Math.floor(Number(req.body.quantity || 0)));
    if (!quantity) return ctx.fail(res, 400, 'INVALID_QUANTITY', 'Informe a quantidade.');
    const candidates = await ctx.all(ctx.db, "SELECT l.id,l.status,t.id AS terminal_id,d.device_uuid FROM licenses l LEFT JOIN terminals t ON t.license_id=l.id AND t.status!='INACTIVE' LEFT JOIN devices d ON d.terminal_id=t.id AND d.status='AUTHORIZED' WHERE l.allocated_organization_id=? ORDER BY CASE WHEN l.status='AVAILABLE' THEN 0 ELSE 1 END,l.license_number LIMIT ?", [child.id, quantity]);
    const impact = { licenses: candidates.map((l) => l.id), players: candidates.filter((l) => l.device_uuid).length, terminals: candidates.filter((l) => l.terminal_id).length };
    if (candidates.some((l) => l.status === 'ACTIVE') && req.body.confirm !== true) return ctx.ok(res, { preview: true, requiresConfirmation: true, impact });
    if (candidates.length < quantity) return ctx.fail(res, 409, 'INSUFFICIENT_LICENSES', 'Licenças insuficientes.');
    await ctx.withTransaction(ctx.db, async () => { for (const license of candidates) { if (license.status === 'ACTIVE') { await ctx.run(ctx.db, "UPDATE devices SET status='REVOKED',terminal_id=NULL,updated_at=? WHERE terminal_id IN (SELECT id FROM terminals WHERE license_id=?)", [ctx.nowIso(), license.id]); await ctx.run(ctx.db, "UPDATE terminals SET status='INACTIVE',updated_at=? WHERE license_id=?", [ctx.nowIso(), license.id]); } await ctx.run(ctx.db, "UPDATE licenses SET allocated_organization_id=owner_organization_id,status='AVAILABLE',updated_at=? WHERE id=? AND allocated_organization_id=?", [ctx.nowIso(), license.id, child.id]); await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'LICENSE', license.id, 'LICENSE_UNALLOCATED', null, { organizationId: child.id, impact }); } });
    return ctx.ok(res, { reclaimed: candidates.length, impact });
  });
  ctx.app.get('/api/org/licenses', ctx.requireOrganizationRole('ADMIN','EDITOR'), async(req,res)=>ctx.ok(res,{licenses:await ctx.all(ctx.db,'SELECT * FROM licenses WHERE allocated_organization_id=? ORDER BY license_number',[req.session.user.organizationId])}));
  ctx.app.get('/api/org/entitlements', ctx.requireOrganizationRole('ADMIN','EDITOR'), async(req,res)=>ctx.ok(res,{entitlements:await ctx.all(ctx.db,'SELECT feature,enabled FROM organization_entitlements WHERE organization_id=? ORDER BY feature',[req.session.user.organizationId])}));
  ctx.app.get('/api/org/permissions', ctx.requireOrganizationRole('ADMIN','EDITOR'), async(req,res)=>ctx.ok(res,{permissions:await ctx.all(ctx.db,'SELECT permission,enabled FROM organization_permissions WHERE organization_id=? ORDER BY permission',[req.session.user.organizationId])}));
  ctx.app.get('/api/org/audit', ctx.requireOrganizationRole('ADMIN','EDITOR'), async(req,res)=>{
    const orgId = ctx.organizationId(req);
    const rootOrgId = req.session.user.customerId ? `customer-${req.session.user.customerId}` : '';
    const rows = orgId === rootOrgId
      ? await ctx.all(ctx.db,'SELECT * FROM audit_logs WHERE customer_id=? ORDER BY created_at DESC LIMIT 100',[req.session.user.customerId])
      : await ctx.all(ctx.db,'SELECT * FROM audit_logs WHERE customer_id=? AND metadata LIKE ? ORDER BY created_at DESC LIMIT 100',[req.session.user.customerId,`%${orgId}%`]);
    return ctx.ok(res,{audit:rows});
  });
  ctx.app.get('/api/org/users', ctx.requireOrganizationRole('ADMIN'), async(req,res)=>{
    const { listOrganizationUsers } = require('../shared/organization-user-lifecycle');
    return ctx.ok(res,{users:await listOrganizationUsers(ctx,ctx.organizationId(req),ctx.clean(req.query.status,20).toUpperCase())});
  });
  const { userLinkScope, branchUsers } = require('../shared/user-link-scope');
  ctx.app.post('/api/org/users/:id/restore', ctx.requireOrganizationRole('ADMIN'), async (req,res) =>
    require('../shared/organization-user-lifecycle').restoreOrganizationUser(ctx,req,res,ctx.organizationId(req),req.params.id));
  ctx.app.get('/api/org/users/available', async (req,res) => {
    const scope = await userLinkScope(req,res);
    if (!scope) return;
    return ctx.ok(res,{users:await branchUsers(ctx.db,scope)});
  });
  ctx.app.post('/api/org/users/link', async (req,res) => {
    const scope = await userLinkScope(req,res);
    if (!scope) return;
    const userId=ctx.clean(req.body?.userId,100), role=ctx.clean(req.body?.role,20).toUpperCase();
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
  ctx.app.patch('/api/org/users/:id', ctx.requireOrganizationRole('ADMIN'), async(req,res)=>{
    const member=await ctx.get(ctx.db,'SELECT u.* FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.user_id=? AND m.organization_id=?',[req.params.id,ctx.organizationId(req)]);
    if(!member || member.role!=='TENANT_ADMIN' || member.customer_id!==req.session.user.customerId)return ctx.fail(res,404,'USER_NOT_FOUND','Usuário não encontrado.');
    const role=req.body.role,status=req.body.status,name=req.body.name===undefined?member.name:ctx.clean(req.body.name,120),login=req.body.email===undefined?member.email:ctx.email(req.body.email),password=String(req.body.password||'');
    if(role!==undefined&&!['ADMIN','EDITOR'].includes(role))return ctx.fail(res,400,'INVALID_ROLE','Role inválida.');
    if(status!==undefined&&!['ACTIVE','SUSPENDED'].includes(status))return ctx.fail(res,400,'INVALID_STATUS','Status inválido.');
    if(!name||!login)return ctx.fail(res,400,'INVALID_USER','Informe um usuário ou e-mail.');
    if(password&&(password.length<(login.includes('@')?8:3)||Buffer.byteLength(password,'utf8')>72))return ctx.fail(res,400,'INVALID_PASSWORD','Senha fora dos limites permitidos.');
    if(await ctx.get(ctx.db,'SELECT id FROM users WHERE email=? AND id<>?',[login,member.id]))return ctx.fail(res,409,'EMAIL_IN_USE','E-mail já utilizado.');
    const hash=password?await ctx.bcrypt.hash(password,10):member.password_hash;
    await ctx.withTransaction(ctx.db,async()=>{
      if(role!==undefined)await ctx.run(ctx.db,'UPDATE memberships SET role=? WHERE user_id=? AND organization_id=?',[role,member.id,ctx.organizationId(req)]);
      await ctx.run(ctx.db,'UPDATE users SET name=?,email=?,status=?,password_hash=?,session_version=session_version+1,updated_at=? WHERE id=?',[name,login,status??member.status,hash,ctx.nowIso(),member.id]);
      await ctx.audit(ctx.db,req.session.user.id,req.session.user.customerId,'MEMBERSHIP',member.id,'MEMBERSHIP_UPDATED',null,{organizationId:ctx.organizationId(req),role,status});
    });
    return ctx.ok(res,{user:await ctx.get(ctx.db,'SELECT id,name,email,status,organization_id FROM users WHERE id=?',[member.id])});
  });
  ctx.app.delete('/api/org/users/:id', ctx.requireOrganizationRole('ADMIN'), async(req,res)=>{const orgId=ctx.organizationId(req);const member=await ctx.get(ctx.db,'SELECT m.role,u.status,u.customer_id FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.user_id=? AND m.organization_id=?',[req.params.id,orgId]);if(!member)return ctx.fail(res,404,'USER_NOT_FOUND','Usuário não encontrado nesta empresa.');if(req.session.user.id===req.params.id)return ctx.fail(res,409,'CANNOT_REMOVE_SELF','Não é possível remover seu próprio acesso.');if(member.role==='ADMIN'&&member.status==='ACTIVE'){const admins=await ctx.get(ctx.db,"SELECT COUNT(*) AS total FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=? AND m.role='ADMIN' AND u.status='ACTIVE'",[orgId]);if(Number(admins?.total||0)<=1)return ctx.fail(res,409,'LAST_ORGANIZATION_ADMIN','A empresa precisa manter pelo menos um administrador ativo.');}const result=await require('../shared/remove-organization-user').removeOrganizationUser(ctx,{userId:req.params.id,organizationId:orgId,actorId:req.session.user.id,customerId:member.customer_id});return ctx.ok(res,result);});
  ctx.app.post('/api/org/users', ctx.requireOrganizationRole('ADMIN'), async(req,res)=>{const name=ctx.clean(req.body.name,120),userEmail=ctx.email(req.body.email),role=['ADMIN','EDITOR'].includes(req.body.role)?req.body.role:'EDITOR',invited=!req.body.password,password=invited?ctx.crypto.randomBytes(32).toString('base64url'):String(req.body.password);if(!name||!userEmail||password.length<(userEmail.includes("@")?8:3))return ctx.fail(res,400,'INVALID_USER','Informe nome, usuário ou e-mail e uma senha válida.');const existing=await ctx.get(ctx.db,'SELECT id FROM users WHERE email=?',[userEmail]);if(existing)return ctx.fail(res,409,'EMAIL_IN_USE','E-mail já utilizado.');const org=await ctx.get(ctx.db,'SELECT * FROM organizations WHERE id=?',[req.session.user.organizationId]);const userId=ctx.id(),stamp=ctx.nowIso();await ctx.withTransaction(ctx.db,async()=>{await ctx.run(ctx.db,`INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES(?,?,?,?,?,?, 'TENANT_ADMIN','ACTIVE',?,?)`,[userId,org?.parent_organization_id?req.session.user.customerId:req.session.user.customerId,req.session.user.organizationId,name,userEmail,await ctx.bcrypt.hash(password,10),stamp,stamp]);await ctx.run(ctx.db,'INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)',[userId,req.session.user.organizationId,role,stamp]);await ctx.audit(ctx.db,req.session.user.id,req.session.user.customerId,'MEMBERSHIP',userId,'MEMBERSHIP_CREATED',null,{organizationId:req.session.user.organizationId,role});});return ctx.ok(res,{user:await ctx.get(ctx.db,'SELECT id,name,email,status,organization_id FROM users WHERE id=?',[userId]),...(invited?{accessPath:await ctx.accessLinks.issue(userId)}:{})});});
  ctx.app.post('/api/org/children/:id/users', ctx.requireOrganizationRole('ADMIN'), async(req,res)=>{const child=await ctx.get(ctx.db,'SELECT * FROM organizations WHERE id=? AND parent_organization_id=?',[req.params.id,req.session.user.organizationId]);if(!child)return ctx.fail(res,404,'ORGANIZATION_NOT_FOUND','Empresa não encontrada.');const name=ctx.clean(req.body.name,120),userEmail=ctx.email(req.body.email),role=['ADMIN','EDITOR'].includes(req.body.role)?req.body.role:'EDITOR',invited=!req.body.password,password=invited?ctx.crypto.randomBytes(32).toString('base64url'):String(req.body.password);if(!name||!userEmail||password.length<(userEmail.includes("@")?8:3))return ctx.fail(res,400,'INVALID_USER','Informe nome, usuário ou e-mail e uma senha válida.');if(await ctx.get(ctx.db,'SELECT id FROM users WHERE email=?',[userEmail]))return ctx.fail(res,409,'EMAIL_IN_USE','E-mail já utilizado.');const userId=ctx.id(),stamp=ctx.nowIso();await ctx.withTransaction(ctx.db,async()=>{await ctx.run(ctx.db,`INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES(?,?,?,?,?,?, 'TENANT_ADMIN','ACTIVE',?,?)`,[userId,req.session.user.customerId,child.id,name,userEmail,await ctx.bcrypt.hash(password,10),stamp,stamp]);await ctx.run(ctx.db,'INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)',[userId,child.id,role,stamp]);await ctx.audit(ctx.db,req.session.user.id,req.session.user.customerId,'MEMBERSHIP',userId,'MEMBERSHIP_CREATED',null,{organizationId:child.id,role});});return ctx.ok(res,{user:await ctx.get(ctx.db,'SELECT id,name,email,status,organization_id FROM users WHERE id=?',[userId]),...(invited?{accessPath:await ctx.accessLinks.issue(userId)}:{})});});
  ctx.app.put('/api/org/children/:id/entitlements', ctx.requireOrganizationRole('ADMIN'), async(req,res)=>{const child=await ctx.get(ctx.db,'SELECT * FROM organizations WHERE id=? AND parent_organization_id=?',[req.params.id,req.session.user.organizationId]);if(!child)return ctx.fail(res,404,'ORGANIZATION_NOT_FOUND','Empresa não encontrada.');const feature=ctx.clean(req.body.feature,60);const enabled=req.body.enabled===true||req.body.enabled===1;if(!feature)return ctx.fail(res,400,'INVALID_FEATURE','Feature inválida.');const parent=await ctx.get(ctx.db,'SELECT enabled FROM organization_entitlements WHERE organization_id=? AND feature=?',[req.session.user.organizationId,feature]);if(enabled&&!parent?.enabled)return ctx.fail(res,403,'ENTITLEMENT_EXCEEDS_PARENT','A empresa filha não pode exceder os módulos do pai.');await ctx.run(ctx.db,'INSERT INTO organization_entitlements(organization_id,feature,enabled) VALUES(?,?,?) ON CONFLICT(organization_id,feature) DO UPDATE SET enabled=excluded.enabled',[child.id,feature,enabled?1:0]);await ctx.audit(ctx.db,req.session.user.id,req.session.user.customerId,'ORGANIZATION',child.id,enabled?'ENTITLEMENT_ENABLED':'ENTITLEMENT_DISABLED',null,{feature});return ctx.ok(res,{feature,enabled});});
  ctx.app.put('/api/org/children/:id/permissions', ctx.requireOrganizationRole('ADMIN'), async(req,res)=>{const child=await ctx.get(ctx.db,'SELECT * FROM organizations WHERE id=? AND parent_organization_id=?',[req.params.id,req.session.user.organizationId]);if(!child)return ctx.fail(res,404,'ORGANIZATION_NOT_FOUND','Empresa não encontrada.');const permission=ctx.clean(req.body.permission,100);const enabled=req.body.enabled===true||req.body.enabled===1;if(!permission)return ctx.fail(res,400,'INVALID_PERMISSION','Permissão inválida.');const parent=await ctx.get(ctx.db,'SELECT enabled FROM organization_permissions WHERE organization_id=? AND permission=?',[req.session.user.organizationId,permission]);if(enabled&&!parent?.enabled)return ctx.fail(res,403,'PERMISSION_EXCEEDS_PARENT','A empresa filha não pode exceder as permissões do pai.');await ctx.run(ctx.db,'INSERT INTO organization_permissions(organization_id,permission,enabled) VALUES(?,?,?) ON CONFLICT(organization_id,permission) DO UPDATE SET enabled=excluded.enabled',[child.id,permission,enabled?1:0]);await ctx.audit(ctx.db,req.session.user.id,req.session.user.customerId,'ORGANIZATION',child.id,'PERMISSION_CHANGED',null,{permission,enabled});return ctx.ok(res,{permission,enabled});});
  ctx.app.post('/api/admin/terminals/:id/deactivate', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    try {
      const terminal = await ctx.deactivateTerminalRecord(ctx.db, req.params.id, req.session.user.id, ctx.clean(req.body.reason || 'ADMINISTRATIVE', 60));
      if (!terminal) return ctx.fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
      return ctx.ok(res, { terminal });
    } catch (error) { return ctx.fail(res, 500, 'TERMINAL_DEACTIVATE_FAILED', 'Não foi possível desativar a tela.', { detail: error.message }); }
  });
  ctx.app.post('/api/admin/terminals/:id/reactivate', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const activationCode = ctx.clean(req.body.activationCode, 6);
    if (!/^\d{6}$/.test(activationCode)) return ctx.fail(res, 400, 'INVALID_ACTIVATION', 'Informe um código de ativação válido.');
    try {
      const customerId = (await ctx.get(ctx.db, 'SELECT customer_id FROM terminals WHERE id = ?', [req.params.id]))?.customer_id;
      if (!customerId) return ctx.fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
      const activation = await ctx.reactivateTerminalRecord(ctx.db, req.params.id, customerId, req.session.user.id, activationCode);
      return ctx.ok(res, { activation, terminal: await ctx.getTerminalDetail(ctx.db, req.params.id) });
    } catch (error) { return ctx.fail(res, error.statusCode || 500, error.code || 'TERMINAL_REACTIVATE_FAILED', error.statusCode ? error.message : 'Não foi possível reativar a tela.', { detail: error.statusCode ? undefined : error.message }); }
  });
  ctx.app.get('/api/admin/activations', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const organizationId = ctx.clean(req.query.organizationId, 100);
    if (organizationId && !(await ctx.organizationExists(organizationId))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    return ctx.ok(res, { activations: await ctx.all(ctx.db, `SELECT a.*, d.status AS device_status, d.customer_id, d.organization_id, c.name AS customer_name
    FROM activation_requests a JOIN devices d ON d.device_uuid = a.device_uuid LEFT JOIN customers c ON c.id = d.customer_id
    WHERE (? = '' OR COALESCE(d.organization_id, 'customer-' || d.customer_id) = ?)
    ORDER BY a.created_at DESC LIMIT 200`, [organizationId, organizationId]) });
  });
  ctx.app.get('/api/admin/audit', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const conditions = []; const params = [];
    const customerId = ctx.clean(req.query.customerId, 80); const action = ctx.clean(req.query.action, 80); const actionGroup = ctx.clean(req.query.actionGroup, 40);
    if (customerId) { conditions.push('a.customer_id = ?'); params.push(customerId); }
    if (action) { conditions.push('a.action = ?'); params.push(action); }
    if (actionGroup) {
      const groupActions = ctx.AUDIT_ACTION_GROUPS[actionGroup];
      if (!groupActions) return ctx.fail(res, 400, 'INVALID_AUDIT_GROUP', 'Categoria de auditoria inválida.');
      conditions.push(`a.action IN (${groupActions.map(() => '?').join(',')})`); params.push(...groupActions);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    return ctx.ok(res, { audit: await ctx.all(ctx.db, `SELECT a.*, u.name AS actor_name, c.name AS customer_name
      FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id LEFT JOIN customers c ON c.id = a.customer_id
      ${where} ORDER BY a.created_at DESC LIMIT 300`, params) });
  });

  ctx.app.get('/api/studio/summary', ctx.requireTenant, async (req, res) => {
    const customer = await ctx.getCustomer(ctx.db, ctx.tenantId(req));
    const scopeOrganization = await ctx.get(ctx.db, 'SELECT * FROM organizations WHERE id = ?', [ctx.organizationId(req)]);
    const counts = await require('../shared/license-summary').organizationLicenseSummary(ctx, scopeOrganization, { individual: true });
    const terminals = await ctx.get(ctx.db, "SELECT COUNT(*) AS active_terminals FROM terminals WHERE organization_id=? AND status='ACTIVE'", [ctx.organizationId(req)]);
    // Cada empresa tem seu próprio ambiente: o armazenamento não inclui o pai
    // nem as subempresas. A troca de empresa precisa iniciar em zero e contar
    // apenas os arquivos pertencentes à empresa atualmente selecionada.
    const storage = await ctx.get(ctx.db, 'SELECT COALESCE(SUM(size_bytes), 0) AS used_bytes FROM media_assets WHERE organization_id = ?', [ctx.organizationId(req)]);
    return ctx.ok(res, { customer: scopeOrganization || customer, summary: { ...counts, ...terminals, storage_used_bytes: Number(storage?.used_bytes || 0), storage_limit_bytes: await ctx.organizationStorageQuota(ctx.organizationId(req)) } });
  });
};

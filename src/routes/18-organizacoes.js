// Rotas: organizacoes (9 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  require('../features/license-distribution')(ctx).registerLicenseDistribution();
  ctx.app.post('/api/organizations/:orgId/licenses/bulk-suspend',ctx.requireManageableOrganization(ctx.db),async(req,res)=>ctx.targetBulk(req,res,'suspend'));
  ctx.app.post('/api/organizations/:orgId/licenses/bulk-reactivate',ctx.requireManageableOrganization(ctx.db),async(req,res)=>ctx.targetBulk(req,res,'reactivate'));
  ctx.app.post('/api/organizations/:orgId/licenses/bulk-validity',ctx.requireManageableOrganization(ctx.db),async(req,res)=>ctx.targetBulk(req,res,'validity'));
  ctx.app.get('/api/org/children', ctx.requireOrganizationRole('ADMIN','EDITOR'), async (req, res) => {
    const parentId = req.session.user.organizationRootId || req.session.user.organizationId;
    const organizations = await ctx.all(ctx.db, `SELECT o.*, COUNT(DISTINCT l.id) AS total_licenses,
      COUNT(DISTINCT CASE WHEN l.status = 'ACTIVE' THEN l.id END) AS used_licenses,
      COUNT(DISTINCT CASE WHEN l.status = 'AVAILABLE' THEN l.id END) AS available_licenses,
      COUNT(DISTINCT t.id) AS total_terminals,
      COUNT(DISTINCT CASE WHEN t.status = 'ACTIVE' THEN t.id END) AS active_terminals,
      COUNT(DISTINCT CASE WHEN t.status='ACTIVE' AND d.status='AUTHORIZED' AND d.last_seen_at IS NOT NULL AND d.last_seen_at > ? THEN t.id END) AS online_terminals,
      COUNT(DISTINCT u.id) AS users
      FROM organizations o
      LEFT JOIN licenses l ON l.allocated_organization_id = o.id
      LEFT JOIN terminals t ON t.organization_id = o.id
      LEFT JOIN devices d ON d.terminal_id = t.id
      LEFT JOIN memberships m ON m.organization_id=o.id
      LEFT JOIN users u ON u.id=m.user_id
      WHERE o.parent_organization_id = ? GROUP BY o.id ORDER BY o.name`, [new Date(Date.now() - ctx.CONNECTION_WINDOW_MS).toISOString(), parentId]);
    const summary = await ctx.get(ctx.db, `SELECT COUNT(*) AS total_licenses,
      COUNT(CASE WHEN status = 'ACTIVE' THEN 1 END) AS used_licenses,
      COUNT(CASE WHEN status = 'AVAILABLE' AND allocated_organization_id = ? THEN 1 END) AS available_licenses,
      (SELECT COUNT(*) FROM terminals WHERE organization_id = ?) AS total_terminals,
      (SELECT COUNT(*) FROM terminals WHERE organization_id = ? AND status = 'ACTIVE') AS active_terminals,
      (SELECT COUNT(DISTINCT t.id) FROM terminals t JOIN devices d ON d.terminal_id=t.id WHERE t.organization_id = ? AND t.status='ACTIVE' AND d.status='AUTHORIZED' AND d.last_seen_at IS NOT NULL AND d.last_seen_at > ?) AS online_terminals
      FROM licenses WHERE owner_organization_id = ?`, [parentId, parentId, parentId, parentId, new Date(Date.now() - ctx.CONNECTION_WINDOW_MS).toISOString(), parentId]);
    return ctx.ok(res, { organizations: req.session.user.organizationRole === 'ADMIN' ? await ctx.companyDirectoryAvatars(organizations) : organizations, summary: summary || { total_licenses: 0, used_licenses: 0, available_licenses: 0 } });
  });
  ctx.app.get('/api/studio/store/catalog', ctx.requireOrganizationRole('ADMIN'), async (req, res) => {
    const account = await ctx.get(ctx.db, 'SELECT id, name, parent_organization_id FROM organizations WHERE id=?', [req.session.user.organizationId]);
    if (!account || account.parent_organization_id) return ctx.fail(res, 403, 'STORE_OWNER_REQUIRED', 'A Loja fica disponível para o administrador da conta principal.');
    const organizations = await ctx.all(ctx.db, 'SELECT id, name, status FROM organizations WHERE parent_organization_id=? AND type=\'LINKED\' ORDER BY name', [account.id]);
    return ctx.ok(res, {
      account: { id: account.id, name: account.name },
      organizations: [{ id: account.id, name: account.name, status: 'ACTIVE', isAccount: true }, ...organizations],
      products: [
        { id: 'crm', name: 'CRM', category: 'modules', icon: 'users', billingScope: 'ACCOUNT', billingUnit: 'ACCOUNT', interval: 'MONTHLY', purchasable: false, priceConfigured: false, providerProductId: null, description: 'Uma assinatura mensal compartilhada por todas as empresas da conta.' },
        { id: 'queue-system', name: 'Sistema de filas', category: 'modules', icon: 'list', billingScope: 'ORGANIZATION', billingUnit: 'ORGANIZATION', interval: 'MONTHLY', purchasable: false, priceConfigured: false, providerProductId: null, description: 'A assinatura é contratada separadamente para cada empresa que usar o módulo.' }
      ],
      payment: { checkoutEnabled: false, provider: null, status: 'NOT_CONFIGURED' }
    });
  });
  ctx.app.get('/api/studio/billing/status', ctx.requireTenant, async (req, res) => {
    const organizationIdValue = ctx.organizationId(req);
    const organization = await ctx.get(ctx.db, 'SELECT id, name FROM organizations WHERE id=?', [organizationIdValue]);
    return ctx.ok(res, {
      organization: organization || { id: organizationIdValue, name: '' },
      screen: { billingScope: 'ORGANIZATION', billingUnit: 'SCREEN', interval: 'MONTHLY', price: null, priceConfigured: false, checkoutEnabled: false },
      payment: { checkoutEnabled: false, provider: null, status: 'NOT_CONFIGURED' }
    });
  });
  ctx.app.get('/api/admin/organizations/:orgId/children', ctx.requireRole('SUPER_ADMIN'), async (req, res) => { const parentId = ctx.clean(req.params.orgId, 100); if (!(await ctx.organizationExists(parentId))) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.'); return ctx.ok(res, { organizations: await ctx.all(ctx.db, `SELECT o.*, COUNT(DISTINCT l.id) AS total_licenses, COUNT(DISTINCT CASE WHEN l.status = 'ACTIVE' THEN l.id END) AS used_licenses, COUNT(DISTINCT t.id) AS total_terminals, COUNT(DISTINCT CASE WHEN t.status = 'ACTIVE' THEN t.id END) AS active_terminals, COUNT(DISTINCT CASE WHEN t.status='ACTIVE' AND d.status='AUTHORIZED' AND d.last_seen_at IS NOT NULL AND d.last_seen_at > ? THEN t.id END) AS online_terminals, COUNT(DISTINCT u.id) AS users FROM organizations o LEFT JOIN licenses l ON l.allocated_organization_id = o.id LEFT JOIN terminals t ON t.organization_id=o.id LEFT JOIN devices d ON d.terminal_id=t.id LEFT JOIN memberships m ON m.organization_id=o.id LEFT JOIN users u ON u.id=m.user_id WHERE o.parent_organization_id = ? GROUP BY o.id ORDER BY o.name`, [new Date(Date.now() - ctx.CONNECTION_WINDOW_MS).toISOString(), parentId]) }); });
  ctx.app.post('/api/org/children', ctx.requireOrganizationRole('ADMIN'), async (req, res) => {
    const name = ctx.clean(req.body.name, 120); if (!name) return ctx.fail(res, 400, 'INVALID_ORGANIZATION', 'Informe o nome da empresa.');
    const licenseQuantity = req.body.licenseQuantity === undefined || req.body.licenseQuantity === null || String(req.body.licenseQuantity).trim() === '' ? 0 : Number(req.body.licenseQuantity);
    if (!Number.isInteger(licenseQuantity) || licenseQuantity < 0 || licenseQuantity > 100000) return ctx.fail(res, 400, 'INVALID_LICENSE_QUANTITY', 'Informe uma quantidade inteira de licenças entre 0 e 100.000.');
    const duplicate = await ctx.get(ctx.db, 'SELECT id FROM organizations WHERE parent_organization_id=? AND lower(name)=lower(?)', [req.session.user.organizationId, name]);
    if (duplicate) return ctx.fail(res, 409, 'ORGANIZATION_NAME_IN_USE', 'Já existe uma empresa com esse nome.');
    const childId=ctx.id(), stamp=ctx.nowIso(), parentId=req.session.user.organizationId;
    try {
      const allocatedIds = await ctx.withTransaction(ctx.db, async () => {
        await ctx.run(ctx.db, `INSERT INTO organizations (id,name,parent_organization_id,type,status,created_at,updated_at) VALUES (?, ?, ?, 'LINKED','ACTIVE',?,?)`, [childId,name,parentId,stamp,stamp]);
        for (const feature of ['image','video','instagram','youtube','google_drive','tiktok','rss','reports']) await ctx.run(ctx.db,'INSERT OR IGNORE INTO organization_entitlements(organization_id,feature,enabled) VALUES(?,?,1)',[childId,feature]);
        for (const permission of ['content.view','content.create','content.edit','content.delete','youtube.view','youtube.create','youtube.edit','youtube.delete','instagram.view','instagram.create','instagram.edit','instagram.delete','drive.view','drive.create','drive.edit','drive.delete','reports.view','reports.export','users.view','users.create','users.edit','users.delete','licenses.view','players.view','terminals.view','playlists.view','playlists.manage']) await ctx.run(ctx.db,'INSERT OR IGNORE INTO organization_permissions(organization_id,permission,enabled) VALUES(?,?,1)',[childId,permission]);
        const available = await ctx.all(ctx.db, `SELECT id FROM licenses WHERE owner_organization_id=? AND allocated_organization_id=? AND status='AVAILABLE' ORDER BY license_number LIMIT ?`, [parentId,parentId,licenseQuantity]);
        if (available.length < licenseQuantity) {
          const count = await ctx.get(ctx.db, `SELECT COUNT(*) AS available FROM licenses WHERE owner_organization_id=? AND allocated_organization_id=? AND status='AVAILABLE'`, [parentId,parentId]);
          throw Object.assign(new Error(`Há somente ${Number(count?.available || 0)} licença(s) disponível(is) para distribuir.`), { statusCode: 409, code: 'INSUFFICIENT_AVAILABLE_LICENSES' });
        }
        for (const license of available) {
          await ctx.run(ctx.db, 'UPDATE licenses SET allocated_organization_id=?, updated_at=? WHERE id=? AND owner_organization_id=? AND allocated_organization_id=? AND status=\'AVAILABLE\'', [childId,ctx.nowIso(),license.id,parentId,parentId]);
          await ctx.audit(ctx.db,req.session.user.id,req.session.user.customerId,'LICENSE',license.id,'LICENSE_ALLOCATED',null,{organizationId:childId});
        }
        await ctx.audit(ctx.db,req.session.user.id,req.session.user.customerId,'ORGANIZATION',childId,'ORGANIZATION_CREATED',null,{name,parentOrganizationId:parentId,licenseQuantity:available.length});
        return available.map((license) => license.id);
      });
      return ctx.ok(res,{organization:await ctx.get(ctx.db,'SELECT * FROM organizations WHERE id=?',[childId]),allocatedLicenses:allocatedIds.length});
    } catch (error) {
      return ctx.fail(res,error.statusCode||500,error.code||'ORGANIZATION_CREATE_FAILED',error.message);
    }
  });
  ctx.app.patch('/api/org/children/:id', ctx.requireOrganizationRole('ADMIN'), async (req, res) => {
    const child = await ctx.get(ctx.db, 'SELECT * FROM organizations WHERE id=? AND parent_organization_id=? AND type=\'LINKED\'', [req.params.id, req.session.user.organizationId]);
    if (!child) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const name = ctx.clean(req.body.name, 120);
    if (!name) return ctx.fail(res, 400, 'INVALID_ORGANIZATION', 'Informe o nome da empresa.');
    const duplicate = await ctx.get(ctx.db, 'SELECT id FROM organizations WHERE parent_organization_id=? AND lower(name)=lower(?) AND id<>?', [req.session.user.organizationId, name, child.id]);
    if (duplicate) return ctx.fail(res, 409, 'ORGANIZATION_NAME_IN_USE', 'Já existe uma empresa com esse nome.');
    const stamp = ctx.nowIso();
    await ctx.run(ctx.db, 'UPDATE organizations SET name=?, updated_at=? WHERE id=? AND parent_organization_id=?', [name, stamp, child.id, req.session.user.organizationId]);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION', child.id, 'ORGANIZATION_UPDATED', null, { name, previousName: child.name });
    return ctx.ok(res, { organization: await ctx.get(ctx.db, 'SELECT * FROM organizations WHERE id=?', [child.id]) });
  });
};

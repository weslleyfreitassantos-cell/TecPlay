// Rotas: empresas (7 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  ctx.app.patch('/api/admin/organizations/:orgId', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const organization = await ctx.get(ctx.db, "SELECT * FROM organizations WHERE id=? AND type='LINKED'", [req.params.orgId]);
    if (!organization) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    if (organization.status === 'CANCELLED') return ctx.fail(res, 409, 'ORGANIZATION_CANCELLED', 'Esta empresa não está disponível.');
    const name = ctx.clean(req.body?.name, 120);
    if (!name) return ctx.fail(res, 400, 'INVALID_ORGANIZATION', 'Informe o nome da empresa.');
    const duplicate = await ctx.get(ctx.db, 'SELECT id FROM organizations WHERE parent_organization_id=? AND lower(name)=lower(?) AND id<>?', [organization.parent_organization_id, name, organization.id]);
    if (duplicate) return ctx.fail(res, 409, 'ORGANIZATION_NAME_IN_USE', 'Já existe uma empresa com esse nome.');
    await ctx.run(ctx.db, 'UPDATE organizations SET name=?, updated_at=? WHERE id=?', [name, ctx.nowIso(), organization.id]);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION', organization.id, 'ORGANIZATION_UPDATED', null, { name, previousName: organization.name, parentOrganizationId: organization.parent_organization_id });
    return ctx.ok(res, { organization: await ctx.get(ctx.db, 'SELECT * FROM organizations WHERE id=?', [organization.id]) });
  });
  for (const [operation, status, action] of [['suspend', 'SUSPENDED', 'ORGANIZATION_SUSPENDED'], ['reactivate', 'ACTIVE', 'ORGANIZATION_REACTIVATED']]) {
    ctx.app.post('/api/admin/organizations/:orgId/' + operation, ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
      const organization = await ctx.get(ctx.db, "SELECT * FROM organizations WHERE id=? AND type='LINKED'", [req.params.orgId]);
      if (!organization) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
      if (organization.status === 'CANCELLED') return ctx.fail(res, 409, 'ORGANIZATION_CANCELLED', 'Esta empresa não está disponível.');
      if (organization.status !== status) {
        await ctx.run(ctx.db, 'UPDATE organizations SET status=?, updated_at=? WHERE id=?', [status, ctx.nowIso(), organization.id]);
        await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION', organization.id, action, null, { name: organization.name, parentOrganizationId: organization.parent_organization_id });
      }
      return ctx.ok(res, { organization: await ctx.get(ctx.db, 'SELECT * FROM organizations WHERE id=?', [organization.id]) });
    });
  }
  ctx.app.get('/api/admin/company-directory', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const now = ctx.nowIso();
    const organizations = await ctx.all(ctx.db, `SELECT o.id, o.name, o.type,
      CASE WHEN c.status = 'SUSPENDED' THEN 'SUSPENDED' ELSE o.status END AS status, o.parent_organization_id,
      p.name AS parent_name, c.id AS customer_id, c.slug,
      (SELECT COUNT(*) FROM licenses l WHERE CASE WHEN o.parent_organization_id IS NULL THEN l.owner_organization_id ELSE l.allocated_organization_id END = o.id) AS total_licenses,
      (SELECT COUNT(*) FROM licenses l WHERE CASE WHEN o.parent_organization_id IS NULL THEN l.owner_organization_id ELSE l.allocated_organization_id END=o.id AND l.status='ACTIVE') AS used_licenses,
      (SELECT COUNT(*) FROM licenses l WHERE l.allocated_organization_id=o.id AND l.status='AVAILABLE'
        AND (l.valid_from IS NULL OR l.valid_from<=?) AND (l.valid_until IS NULL OR l.valid_until>?)
        AND (l.expires_at IS NULL OR l.expires_at>?)) AS available_licenses,
      (SELECT COUNT(*) FROM licenses l WHERE l.owner_organization_id=o.id AND l.allocated_organization_id<>o.id) AS distributed_licenses,
      (SELECT COUNT(*) FROM licenses l WHERE l.allocated_organization_id=o.id) AS allocated_licenses,
      (SELECT COUNT(*) FROM terminals t WHERE t.organization_id=o.id) AS total_terminals,
      (SELECT COUNT(*) FROM terminals t WHERE t.organization_id=o.id AND t.status='ACTIVE') AS active_terminals
      FROM organizations o LEFT JOIN organizations p ON p.id=o.parent_organization_id
      LEFT JOIN customers c ON o.id='customer-' || c.id AND o.parent_organization_id IS NULL
      WHERE o.type IN ('CUSTOMER','LINKED') AND o.status != 'CANCELLED' ORDER BY o.name COLLATE NOCASE`, [now,now,now]);
    res.set('Cache-Control', 'no-store');
    return ctx.ok(res, { organizations });
  });
  ctx.app.delete('/api/admin/organizations/:orgId', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    if (req.body?.confirm !== true) return ctx.fail(res, 400, 'CONFIRMATION_REQUIRED', 'Confirme a exclusão da empresa.');
    const org = await ctx.organizationExists(req.params.orgId);
    if (!org || !['CUSTOMER', 'LINKED'].includes(org.type)) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    const root = org.type === 'CUSTOMER' && !org.parent_organization_id;
    const customer = root ? await ctx.platformCustomerOrganization(org.id) : null;
    if (root && !customer) return ctx.fail(res, 404, 'CUSTOMER_NOT_FOUND', 'Empresa não encontrada.');
    const blocked = await ctx.withTransaction(ctx.db, async () => {
      const counts = await Promise.all([
        ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM organizations WHERE parent_organization_id=? AND status != \'CANCELLED\'', [org.id]),
        ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM licenses WHERE owner_organization_id=? OR allocated_organization_id=? OR customer_id=?', [org.id, org.id, customer?.customer_id || '']),
        ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM terminals WHERE organization_id=?', [org.id]),
        ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM media_assets WHERE organization_id=?', [org.id]),
        ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM playlists WHERE organization_id=?', [org.id]),
        ctx.get(ctx.db, 'SELECT COUNT(*) AS count FROM android_build_jobs WHERE organization_id=?', [org.id]),
        ...['media_folders', 'playlist_groupings', 'external_content_folders', 'external_content_sources', 'techplay_module_resources', 'news_items', 'terminal_groups'].map(
          table => ctx.get(ctx.db, `SELECT COUNT(*) AS count FROM ${table} WHERE organization_id=?`, [org.id])
        ),
        ctx.get(ctx.db, root
          ? 'SELECT COUNT(DISTINCT m.user_id) AS count FROM memberships m JOIN users u ON u.id=m.user_id WHERE u.customer_id=? AND m.organization_id != ?'
          : 'SELECT COUNT(DISTINCT u.id) AS count FROM users u LEFT JOIN memberships m ON m.user_id=u.id WHERE u.organization_id=? OR m.organization_id=?',
        root ? [customer.customer_id, org.id] : [org.id, org.id])
      ]);
      if (counts.some(row => Number(row?.count || 0) > 0)) return true;
      const stamp = ctx.nowIso();
      await ctx.run(ctx.db, "UPDATE organizations SET status='CANCELLED', updated_at=? WHERE id=?", [stamp, org.id]);
      if (root) {
        await ctx.run(ctx.db, "UPDATE customers SET status='CANCELLED', updated_at=? WHERE id=?", [stamp, customer.customer_id]);
        await ctx.run(ctx.db, "UPDATE users SET status='SUSPENDED', updated_at=? WHERE customer_id=? AND role='TENANT_ADMIN'", [stamp, customer.customer_id]);
      }
      await ctx.audit(ctx.db, req.session.user.id, customer?.customer_id || null, 'ORGANIZATION', org.id, 'ORGANIZATION_DELETED', null, { name: org.name });
      return false;
    });
    if (blocked) return ctx.fail(res, 409, 'ORGANIZATION_NOT_EMPTY', 'Não é possível excluir uma empresa com usuários, licenças, telas, subempresas ou conteúdos vinculados.');
    return ctx.ok(res, { deleted: true, organizationId: org.id });
  });
  ctx.app.get('/api/admin/customers', ctx.requireRole('SUPER_ADMIN'), async (req, res) => ctx.ok(res, { customers: await ctx.customerSummary(ctx.db, "c.status != 'CANCELLED'") }));
  ctx.app.get('/api/admin/users', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const query = ctx.clean(req.query.q, 120).toLowerCase();
    const requestedRole = ctx.clean(req.query.role, 30).toUpperCase();
    const role = ['SUPER_ADMIN', 'TENANT_ADMIN', 'EDITOR'].includes(requestedRole) ? requestedRole : '';
    const limit = Math.max(1, Math.min(100, Number.parseInt(req.query.limit, 10) || 50));
    const offset = Math.max(0, Number.parseInt(req.query.offset, 10) || 0);
    const conditions = [];
    const params = [];
    if (query) {
      conditions.push(`(LOWER(u.name) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(COALESCE(c.name, '')) LIKE ? OR LOWER(COALESCE(o.name, '')) LIKE ?)`);
      const term = `%${query}%`;
      params.push(term, term, term, term);
    }
    if (role === 'EDITOR') {
      conditions.push("u.role != 'SUPER_ADMIN' AND EXISTS (SELECT 1 FROM memberships me WHERE me.user_id = u.id AND me.role IN ('EDITOR','VIEWER'))");
    } else if (role === 'TENANT_ADMIN') {
      conditions.push("u.role = 'TENANT_ADMIN' AND (EXISTS (SELECT 1 FROM memberships ma WHERE ma.user_id = u.id AND ma.role = 'ADMIN') OR NOT EXISTS (SELECT 1 FROM memberships mn WHERE mn.user_id = u.id))");
    } else if (role) { conditions.push('u.role = ?'); params.push(role); }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const joins = `FROM users u
      LEFT JOIN customers c ON c.id = u.customer_id
      LEFT JOIN memberships m ON m.user_id = u.id
      LEFT JOIN organizations o ON o.id = m.organization_id`;
    const total = await ctx.get(ctx.db, `SELECT COUNT(DISTINCT u.id) AS total ${joins} ${where}`, params);
    const users = await ctx.all(ctx.db, `SELECT u.id, u.name, u.email, u.role, u.status, u.customer_id,
        c.name AS customer_name, u.created_at,
        COALESCE(GROUP_CONCAT(DISTINCT o.name), '') AS organizations,
        COALESCE(GROUP_CONCAT(DISTINCT m.role), '') AS organization_roles
      ${joins} ${where}
      GROUP BY u.id, u.name, u.email, u.role, u.status, u.customer_id, c.name, u.created_at
      ORDER BY u.created_at DESC, u.name COLLATE NOCASE
      LIMIT ? OFFSET ?`, [...params, limit, offset]);
    if (users.length) {
      const links = await ctx.all(ctx.db, `SELECT m.user_id, o.id, o.name, o.parent_organization_id,
          parent.name AS parent_name, m.role
        FROM memberships m JOIN organizations o ON o.id=m.organization_id
        LEFT JOIN organizations parent ON parent.id=o.parent_organization_id
        WHERE m.user_id IN (${users.map(() => '?').join(',')})
        ORDER BY o.name COLLATE NOCASE`, users.map(user => user.id));
      for (const user of users) user.company_links = links.filter(link => link.user_id === user.id);
    }
    return ctx.ok(res, { users, pagination: { total: Number(total?.total || 0), limit, offset } });
  });
  ctx.app.patch('/api/admin/users/:id', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const user = await ctx.get(ctx.db, 'SELECT id,name,email,status,role,customer_id FROM users WHERE id=?', [req.params.id]);
    if (!user) return ctx.fail(res, 404, 'USER_NOT_FOUND', 'Usuário não encontrado.');
    const name = ctx.clean(req.body.name, 120), email = ctx.email(req.body.email);
    const status = req.body.status || user.status, password = String(req.body.password || '');
    if (!name || !email || !['ACTIVE','SUSPENDED'].includes(status)) return ctx.fail(res, 400, 'INVALID_USER', 'Dados do usuário inválidos.');
    if (password && password.length < (email.includes('@') ? 8 : 3)) return ctx.fail(res, 400, 'INVALID_PASSWORD', 'Senha fora dos limites permitidos.');
    if (user.id === req.session.user.id && status !== 'ACTIVE') return ctx.fail(res, 409, 'CANNOT_SUSPEND_SELF', 'Não é possível suspender sua própria conta.');
    const duplicate = await ctx.get(ctx.db, 'SELECT id FROM users WHERE email=? AND id<>?', [email,user.id]);
    if (duplicate) return ctx.fail(res, 409, 'EMAIL_IN_USE', 'Este usuário ou e-mail já pertence a outra conta.');
    const hash = password ? await ctx.bcrypt.hash(password, 10) : null;
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, 'UPDATE users SET name=?,email=?,status=?,password_hash=COALESCE(?,password_hash),updated_at=? WHERE id=?', [name,email,status,hash,ctx.nowIso(),user.id]);
      await ctx.audit(ctx.db, req.session.user.id, user.customer_id, 'USER', user.id, 'USER_UPDATED', null, { previousStatus:user.status, status, passwordChanged:Boolean(hash) });
    });
    return ctx.ok(res, { user: { id:user.id,name,email,status } });
  });
  ctx.app.delete('/api/admin/users/:id', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    if (req.body?.confirm !== true) return ctx.fail(res, 400, 'CONFIRMATION_REQUIRED', 'Confirme a exclusão do usuário.');
    if (req.session.user.id === req.params.id) return ctx.fail(res, 409, 'CANNOT_REMOVE_SELF', 'Não é possível excluir sua própria conta.');
    const result = await ctx.withTransaction(ctx.db, async () => {
      const user = await ctx.get(ctx.db, 'SELECT id,role,customer_id FROM users WHERE id=?', [req.params.id]);
      if (!user) return 'missing';
      if (user.role === 'SUPER_ADMIN') {
        const remaining = await ctx.get(ctx.db, "SELECT COUNT(*) AS total FROM users WHERE role='SUPER_ADMIN' AND status='ACTIVE' AND id<>?", [user.id]);
        if (!Number(remaining.total)) return 'last';
      }
      await ctx.audit(ctx.db, req.session.user.id, user.customer_id, 'USER', user.id, 'USER_DELETED', null, {});
      await ctx.run(ctx.db, 'DELETE FROM users WHERE id=?', [user.id]);
      return 'deleted';
    });
    if (result === 'missing') return ctx.fail(res, 404, 'USER_NOT_FOUND', 'Usuário não encontrado.');
    if (result === 'last') return ctx.fail(res, 409, 'LAST_SUPER_ADMIN', 'É necessário manter um Super Admin ativo.');
    return ctx.ok(res, { deleted: true });
  });
  ctx.app.post('/api/admin/customers', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const name = ctx.clean(req.body.name, 120);
    if (!name) return ctx.fail(res, 400, 'INVALID_CUSTOMER', 'Informe o nome da empresa.');
    const customerId = ctx.id(); const createdAt = ctx.nowIso();
    try {
      await ctx.withTransaction(ctx.db, async () => {
        let slug = ctx.slugify(name); let suffix = 1;
        while (await ctx.get(ctx.db, 'SELECT id FROM customers WHERE slug = ?', [slug])) slug = `${ctx.slugify(name)}-${suffix++}`;
        await ctx.run(ctx.db, `INSERT INTO customers (id, name, slug, status, created_at, updated_at) VALUES (?, ?, ?, 'ACTIVE', ?, ?)`, [customerId, name, slug, createdAt, createdAt]);
        const organizationId = `customer-${customerId}`;
        await ctx.run(ctx.db, `INSERT INTO organizations (id,name,parent_organization_id,type,status,created_at,updated_at) VALUES (?, ?, NULL, 'CUSTOMER','ACTIVE',?,?)`, [organizationId, name, createdAt, createdAt]);
        for (const feature of ['image','video','instagram','youtube','google_drive','tiktok','rss','reports']) await ctx.run(ctx.db, 'INSERT INTO organization_entitlements(organization_id,feature,enabled) VALUES(?,?,1)', [organizationId, feature]);
        for (const permission of ['content.view','content.create','content.edit','content.delete','youtube.view','youtube.create','youtube.edit','youtube.delete','instagram.view','instagram.create','instagram.edit','instagram.delete','drive.view','drive.create','drive.edit','drive.delete','reports.view','reports.export','users.view','users.create','users.edit','users.delete','licenses.view','players.view','terminals.view','playlists.view','playlists.manage']) await ctx.run(ctx.db, 'INSERT INTO organization_permissions(organization_id,permission,enabled) VALUES(?,?,1)', [organizationId, permission]);
        await ctx.audit(ctx.db, req.session.user.id, customerId, 'CUSTOMER', customerId, 'CUSTOMER_CREATED', null, { name });
        const adminEmail = ctx.email(req.body.adminEmail);
        if (adminEmail) {
          const password = String(req.body.adminPassword || '');
          if (password.length < 8) throw Object.assign(new Error('A senha do administrador precisa ter ao menos 8 caracteres.'), { statusCode: 400, code: 'INVALID_PASSWORD' });
          const adminId = ctx.id();
          await ctx.run(ctx.db, `INSERT INTO users (id, customer_id, name, email, password_hash, role, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 'TENANT_ADMIN', 'ACTIVE', ?, ?)`, [adminId, customerId, ctx.clean(req.body.adminName || `Administrador ${name}`), adminEmail, await ctx.bcrypt.hash(password, 10), createdAt, createdAt]);
        }
      });
      return ctx.ok(res, { customer: await ctx.getCustomer(ctx.db, customerId) });
    } catch (error) { return ctx.fail(res, error.statusCode || 500, error.code || 'CUSTOMER_CREATE_FAILED', error.statusCode ? error.message : 'Não foi possível criar a empresa.', { detail: error.statusCode ? undefined : error.message }); }
  });
  ctx.app.get('/api/admin/customers/:id', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const customer = await ctx.getCustomer(ctx.db, req.params.id);
    if (!customer) return ctx.fail(res, 404, 'CUSTOMER_NOT_FOUND', 'Empresa não encontrada.');
    const [summary, users, licenses, terminals, auditLogs] = await Promise.all([
      ctx.customerSummary(ctx.db, 'c.id = ?', [customer.id]),
      ctx.all(ctx.db, 'SELECT id, name, email, role, status, created_at FROM users WHERE customer_id = ? ORDER BY name', [customer.id]),
      ctx.all(ctx.db, 'SELECT * FROM licenses WHERE customer_id = ? ORDER BY license_number', [customer.id]),
      ctx.all(ctx.db, `SELECT t.*, l.license_number, d.device_uuid, d.manufacturer, d.model, d.android_version, d.status AS device_status, d.last_seen_at, d.last_ip_address
        FROM terminals t JOIN licenses l ON l.id = t.license_id LEFT JOIN devices d ON d.terminal_id = t.id
        WHERE t.customer_id = ? ORDER BY t.created_at DESC`, [customer.id]),
      ctx.all(ctx.db, `SELECT a.*, u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
        WHERE a.customer_id = ? ORDER BY a.created_at DESC LIMIT 100`, [customer.id])
    ]);
    return ctx.ok(res, { customer, summary: summary[0], users, licenses, terminals: ctx.addConnectionStatus(terminals), audit: auditLogs });
  });
  ctx.app.patch('/api/admin/customers/:id', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const customer = await ctx.getCustomer(ctx.db, req.params.id);
    if (!customer) return ctx.fail(res, 404, 'CUSTOMER_NOT_FOUND', 'Empresa não encontrada.');
    const name = ctx.clean(req.body.name, 120);
    if (!name) return ctx.fail(res, 400, 'INVALID_CUSTOMER', 'Informe o nome da empresa.');
    const adminName = ctx.clean(req.body.adminName, 120);
    const adminEmail = ctx.email(req.body.adminEmail);
    const adminPassword = String(req.body.adminPassword || '');
    if (adminPassword && adminPassword.length < 8) return ctx.fail(res, 400, 'INVALID_PASSWORD', 'A senha do administrador precisa ter ao menos 8 caracteres.');
    const adminUsers = await ctx.all(ctx.db, `SELECT id, name, email FROM users WHERE customer_id = ? AND role = 'TENANT_ADMIN' ORDER BY created_at, id`, [customer.id]);
    const currentAdmin = adminUsers[0] || null;
    const hasAdminChanges = Boolean(adminName || adminEmail || adminPassword);
    if (hasAdminChanges && (!adminName || !adminEmail)) return ctx.fail(res, 400, 'INVALID_ADMIN', 'Informe nome e e-mail do administrador.');
    if (adminEmail) {
      const emailOwner = await ctx.get(ctx.db, 'SELECT id FROM users WHERE email = ? AND id != ?', [adminEmail, currentAdmin?.id || '']);
      if (emailOwner) return ctx.fail(res, 409, 'EMAIL_IN_USE', 'E-mail já utilizado.');
    }
    try {
      await ctx.withTransaction(ctx.db, async () => {
        const stamp = ctx.nowIso();
        await ctx.run(ctx.db, 'UPDATE customers SET name = ?, updated_at = ? WHERE id = ?', [name, stamp, customer.id]);
        await ctx.run(ctx.db, 'UPDATE organizations SET name = ?, updated_at = ? WHERE id = ? AND parent_organization_id IS NULL', [name, stamp, `customer-${customer.id}`]);
        if (hasAdminChanges && currentAdmin) {
          const passwordHash = adminPassword ? await ctx.bcrypt.hash(adminPassword, 10) : null;
          await ctx.run(ctx.db, `UPDATE users SET name = ?, email = ?, password_hash = COALESCE(?, password_hash), updated_at = ? WHERE id = ?`, [adminName, adminEmail, passwordHash, stamp, currentAdmin.id]);
        } else if (hasAdminChanges) {
          const adminId = ctx.id();
          await ctx.run(ctx.db, `INSERT INTO users (id, customer_id, name, email, password_hash, role, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'TENANT_ADMIN', 'ACTIVE', ?, ?)`, [adminId, customer.id, adminName, adminEmail, await ctx.bcrypt.hash(adminPassword, 10), stamp, stamp]);
        }
        await ctx.audit(ctx.db, req.session.user.id, customer.id, 'CUSTOMER', customer.id, 'CUSTOMER_UPDATED', null, { name, adminUpdated: hasAdminChanges, adminEmail: hasAdminChanges ? adminEmail : undefined });
      });
      return ctx.ok(res, { customer: await ctx.getCustomer(ctx.db, customer.id) });
    } catch (error) {
      return ctx.fail(res, error.statusCode || 500, error.code || 'CUSTOMER_UPDATE_FAILED', error.statusCode ? error.message : 'Não foi possível atualizar a empresa.');
    }
  });
  ctx.app.post('/api/admin/customers/:id/suspend', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const customer = await ctx.getCustomer(ctx.db, req.params.id);
    if (!customer) return ctx.fail(res, 404, 'CUSTOMER_NOT_FOUND', 'Empresa não encontrada.');
    if (customer.status === 'CANCELLED') return ctx.fail(res, 409, 'CUSTOMER_CANCELLED', 'Esta empresa não está disponível.');
    const reason = ctx.clean(req.body.reason || 'OTHER', 60); const note = ctx.clean(req.body.note, 300);
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, `UPDATE customers SET status = 'SUSPENDED', updated_at = ? WHERE id = ?`, [ctx.nowIso(), customer.id]);
      await ctx.run(ctx.db, `UPDATE terminals SET status = 'SUSPENDED', updated_at = ? WHERE customer_id = ? AND status = 'ACTIVE'`, [ctx.nowIso(), customer.id]);
      await ctx.audit(ctx.db, req.session.user.id, customer.id, 'CUSTOMER', customer.id, 'CUSTOMER_SUSPENDED', reason, { note });
    });
    return ctx.ok(res, { customer: await ctx.getCustomer(ctx.db, customer.id) });
  });
  ctx.app.post('/api/admin/customers/:id/reactivate', ctx.requireRole('SUPER_ADMIN'), async (req, res) => {
    const customer = await ctx.getCustomer(ctx.db, req.params.id);
    if (!customer) return ctx.fail(res, 404, 'CUSTOMER_NOT_FOUND', 'Empresa não encontrada.');
    if (customer.status === 'CANCELLED') return ctx.fail(res, 409, 'CUSTOMER_CANCELLED', 'Esta empresa não está disponível.');
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, `UPDATE customers SET status = 'ACTIVE', updated_at = ? WHERE id = ?`, [ctx.nowIso(), customer.id]);
      await ctx.run(ctx.db, `UPDATE terminals SET status = 'ACTIVE', updated_at = ? WHERE customer_id = ? AND status = 'SUSPENDED'`, [ctx.nowIso(), customer.id]);
      await ctx.audit(ctx.db, req.session.user.id, customer.id, 'CUSTOMER', customer.id, 'CUSTOMER_REACTIVATED', null);
    });
    return ctx.ok(res, { customer: await ctx.getCustomer(ctx.db, customer.id) });
  });
};

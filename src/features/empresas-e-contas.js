// Empresas, contas, cadastro e recuperação de senha.
// Funções que antes ficavam dentro de createApp. ctx dá acesso às demais variáveis e funções de createApp.
module.exports = function create(ctx) {
  async function findPasswordReset(token) {
    const value = String(token || '');
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(value)) return null;
    return ctx.get(ctx.db, `SELECT t.token_hash,t.user_id,t.expires_at,u.email,u.name,u.organization_id,u.status
      FROM password_reset_tokens t JOIN users u ON u.id=t.user_id
      WHERE t.token_hash=? AND t.used_at IS NULL AND t.expires_at>? AND u.status='ACTIVE'`, [ctx.passwordResetTokenHash(value), ctx.nowIso()]);
  }

  function passwordResetBaseOrigin() {
    const configured = String(ctx.options.passwordResetOrigin || process.env.TECPLAY_PUBLIC_ORIGIN || process.env.TECPLAY_CNAME_TARGET || ctx.platformCnameTarget() || '').trim();
    try {
      const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(configured) ? configured : `https://${configured}`);
      if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.origin;
    } catch (_) { /* use the local origin for development */ }
    return `http://localhost:${ctx.PORT}`;
  }

  function passwordResetOrigin() { return passwordResetBaseOrigin(); }

  async function passwordResetBrandContext(user, token) {
    const assetUrl = (kind) => `/api/auth/password-reset/branding/asset?kind=${encodeURIComponent(kind)}&token=${encodeURIComponent(token)}`;
    let brandingRow = null;
    let branding = null;
    let logoPath = null;
    let backgroundPath = null;
    let brandName = 'Tec Play';
    let accentColor = '#2B83DB';
    if (user.organization_id) {
      const org = await ctx.get(ctx.db, "SELECT id,name,status FROM organizations WHERE id=? AND status='ACTIVE'", [user.organization_id]);
      if (org) {
        const resolved = await ctx.resolveOrganizationBranding(org.id);
        brandingRow = resolved.branding;
        const brandOrgId = resolved.organization.id;
        branding = ctx.publicOrganizationBranding(brandingRow, brandOrgId);
        logoPath = ctx.organizationBrandingActivePath(brandingRow, 'studio', brandOrgId) || ctx.organizationBrandingActivePath(brandingRow, 'login', brandOrgId);
        backgroundPath = ctx.organizationBrandingActivePath(brandingRow, 'login-background', brandOrgId);
        brandName = org.name || 'Tec Play';
        accentColor = ctx.safeStudioColor(brandingRow?.studio_primary_color, '#2B83DB');
      }
    }
    if (!branding) {
      brandingRow = await ctx.get(ctx.db, 'SELECT * FROM studio_branding_settings WHERE id=1');
      branding = ctx.publicStudioBranding(brandingRow);
      logoPath = ctx.studioBrandingActivePath(brandingRow, 'login');
      backgroundPath = ctx.studioBrandingActivePath(brandingRow, 'login-background');
      brandName = 'Tec Play';
      accentColor = ctx.safeStudioColor(brandingRow?.studio_primary_color, '#2B83DB');
    }
    branding.login_logo_url = logoPath ? assetUrl('login') : '/techplay-favicon.png';
    branding.studio_logo_url = branding.login_logo_url;
    branding.login_background = branding.login_background || {};
    branding.login_background.image_url = backgroundPath ? assetUrl('login-background') : null;
    return { branding, logoPath: logoPath || ctx.path.join(ctx.PUBLIC_DIR, 'techplay-favicon.png'), brandName, accentColor };
  }

  async function passwordResetAssetPath(reset, kind) {
    if (!['login', 'login-background'].includes(kind)) return null;
    if (reset.organization_id) {
      const resolved = await ctx.resolveOrganizationBranding(reset.organization_id);
      const asset = (kind === 'login' && ctx.organizationBrandingActivePath(resolved.branding, 'studio', resolved.organization.id)) || ctx.organizationBrandingActivePath(resolved.branding, kind, resolved.organization.id);
      if (asset) return asset;
    } else {
      const branding = await ctx.get(ctx.db, 'SELECT * FROM studio_branding_settings WHERE id=1');
      const asset = ctx.studioBrandingActivePath(branding, kind);
      if (asset) return asset;
    }
    return kind === 'login' ? ctx.path.join(ctx.PUBLIC_DIR, 'techplay-favicon.png') : null;
  }

  async function createSelfRegisteredAccount({name,companyName,userEmail,password,googleSubject}) {
    const passwordHash = await ctx.bcrypt.hash(googleSubject ? ctx.crypto.randomBytes(48).toString('base64url') : password, 10);
    const customerId = ctx.id();
    const userId = ctx.id();
    const organizationId = `customer-${customerId}`;
    const stamp = ctx.nowIso();
    const features = ['image', 'video', 'instagram', 'youtube', 'google_drive', 'tiktok', 'rss', 'reports'];
    const permissions = ['content.view', 'content.create', 'content.edit', 'content.delete', 'youtube.view', 'youtube.create', 'youtube.edit', 'youtube.delete', 'instagram.view', 'instagram.create', 'instagram.edit', 'instagram.delete', 'drive.view', 'drive.create', 'drive.edit', 'drive.delete', 'reports.view', 'reports.export', 'users.view', 'users.create', 'users.edit', 'users.delete', 'licenses.view', 'players.view', 'terminals.view', 'playlists.view', 'playlists.manage'];
    const previous = ctx.registrationLock;
    let release;
    ctx.registrationLock = new Promise(resolve => { release = resolve; });
    await previous;
    try {
      await ctx.withTransaction(ctx.db, async () => {
        if (await ctx.get(ctx.db, 'SELECT id FROM users WHERE email=?', [userEmail])) throw Object.assign(new Error('Este e-mail já está cadastrado.'), { statusCode: 409, code: 'EMAIL_IN_USE' });
        if (googleSubject && await ctx.get(ctx.db, 'SELECT user_id FROM google_login_identities WHERE subject=?', [googleSubject])) throw Object.assign(new Error('Conta Google ja vinculada.'), {statusCode:409,code:'GOOGLE_ALREADY_LINKED'});
        const baseSlug = ctx.slugify(companyName);
        let customerSlug = baseSlug;
        let suffix = 1;
        while (await ctx.get(ctx.db, 'SELECT id FROM customers WHERE slug=?', [customerSlug])) customerSlug = `${baseSlug}-${suffix++}`;

        await ctx.run(ctx.db, `INSERT INTO customers(id,name,slug,status,created_at,updated_at) VALUES(?,?,?,'ACTIVE',?,?)`, [customerId, companyName, customerSlug, stamp, stamp]);
        await ctx.run(ctx.db, `INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES(?,?,NULL,'CUSTOMER','ACTIVE',?,?)`, [organizationId, companyName, stamp, stamp]);
        await ctx.run(ctx.db, `INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES(?,?,?,?,?,?, 'TENANT_ADMIN','ACTIVE',?,?)`, [userId, customerId, organizationId, name, userEmail, passwordHash, stamp, stamp]);
        await ctx.run(ctx.db, 'INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)', [userId, organizationId, 'ADMIN', stamp]);
        for (const feature of features) await ctx.run(ctx.db, 'INSERT INTO organization_entitlements(organization_id,feature,enabled) VALUES(?,?,1)', [organizationId, feature]);
        for (const permission of permissions) await ctx.run(ctx.db, 'INSERT INTO organization_permissions(organization_id,permission,enabled) VALUES(?,?,1)', [organizationId, permission]);
        if (googleSubject) await ctx.run(ctx.db, 'INSERT INTO google_login_identities(subject,user_id,created_at) VALUES(?,?,?)', [googleSubject,userId,stamp]);
        const registrationTrialDays = googleSubject ? 14 : ctx.trialDays;
        if (registrationTrialDays > 0) {
          // Período de teste: 1 tela; vence sozinha e o player passa a LICENSE_EXPIRED.
          const licenseId = ctx.id();
          const trialEnd = new Date(Date.parse(stamp) + registrationTrialDays * 24 * 60 * 60 * 1000).toISOString();
          const number = `${customerSlug.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'LIC'}-000001`;
          await ctx.run(ctx.db, `INSERT INTO licenses (id, customer_id, license_number, status, valid_from, valid_until, license_type, expires_at, created_at, updated_at) VALUES (?, ?, ?, 'AVAILABLE', ?, ?, 'TRIAL', ?, ?, ?)`, [licenseId, customerId, number, stamp, trialEnd, trialEnd, stamp, stamp]);
          await ctx.run(ctx.db, 'UPDATE licenses SET owner_organization_id = ?, allocated_organization_id = ? WHERE id = ?', [organizationId, organizationId, licenseId]);
          await ctx.audit(ctx.db, null, customerId, 'LICENSE', licenseId, 'LICENSE_CREATED', null, { licenseNumber: number, origin: 'SELF_REGISTRATION_TRIAL' });
        }
        await ctx.audit(ctx.db, null, customerId, 'CUSTOMER', customerId, 'CUSTOMER_CREATED', null, { name: companyName, origin: googleSubject ? 'GOOGLE_SELF_REGISTRATION' : 'SELF_REGISTRATION' });
      });

      const user = await ctx.get(ctx.db, 'SELECT * FROM users WHERE id=?', [userId]);
      return { ...ctx.publicUser(user), sessionVersion: Number(user.session_version || 0), organizationId, organizationRootId: organizationId, organizationRootName: companyName, organizationName: companyName, organizationType: 'CUSTOMER', organizationRole: 'ADMIN' };
    } finally { release(); }
  }

  async function organizationExists(orgId) { return ctx.get(ctx.db, 'SELECT * FROM organizations WHERE id=? AND status != \'CANCELLED\'', [orgId]); }

  function organizationPathMiddleware(parameter = 'orgId') { return (req, res, next) => ctx.requireManageableOrganization(ctx.db, parameter)(req, res, () => req.session.user?.role === 'SUPER_ADMIN' ? next() : ctx.requireOrganizationRole('ADMIN', 'EDITOR')(req, res, next)); }

  async function organizationAccountRootId(orgId) {
    const root = await ctx.get(ctx.db, `WITH RECURSIVE ancestors(id,parent_organization_id,path,depth) AS (
        SELECT id,parent_organization_id,'/' || id || '/',0 FROM organizations WHERE id=?
        UNION ALL
        SELECT parent.id,parent.parent_organization_id,ancestors.path || parent.id || '/',ancestors.depth+1
        FROM organizations parent JOIN ancestors ON ancestors.parent_organization_id=parent.id
        WHERE ancestors.depth < 64 AND instr(ancestors.path,'/' || parent.id || '/')=0
      ) SELECT id FROM ancestors WHERE parent_organization_id IS NULL LIMIT 1`, [orgId]);
    return root?.id || null;
  }

  async function platformCustomerOrganization(orgId) {
    return ctx.get(ctx.db, `SELECT o.id, o.name, c.id AS customer_id
      FROM organizations o JOIN customers c ON o.id = 'customer-' || c.id
      WHERE o.id = ? AND o.type = 'CUSTOMER' AND o.parent_organization_id IS NULL`, [ctx.clean(orgId, 100)]);
  }

  async function updateChildOrganizationStatus(req, res, status, action) {
    const child = await ctx.get(ctx.db, 'SELECT * FROM organizations WHERE id=? AND parent_organization_id=? AND type=\'LINKED\'', [req.params.id, req.session.user.organizationId]);
    if (!child) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    if (child.status === 'CANCELLED') return ctx.fail(res, 409, 'ORGANIZATION_CANCELLED', 'Esta empresa não está disponível.');
    if (child.status !== status) {
      const stamp = ctx.nowIso();
      await ctx.run(ctx.db, 'UPDATE organizations SET status=?, updated_at=? WHERE id=? AND parent_organization_id=?', [status, stamp, child.id, req.session.user.organizationId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION', child.id, action, null, { name: child.name, parentOrganizationId: req.session.user.organizationId });
    }
    return ctx.ok(res, { organization: await ctx.get(ctx.db, 'SELECT * FROM organizations WHERE id=?', [child.id]) });
  }

  return { findPasswordReset, passwordResetBaseOrigin, passwordResetOrigin, passwordResetBrandContext, passwordResetAssetPath, createSelfRegisteredAccount, organizationExists, organizationPathMiddleware, organizationAccountRootId, platformCustomerOrganization, updateChildOrganizationStatus };
};

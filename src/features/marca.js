// Marca: logos, cores, tela de login e favicon.
// Funções que antes ficavam dentro de createApp. ctx dá acesso às demais variáveis e funções de createApp.
module.exports = function create(ctx) {
  async function resolveLoginSession(user) {
    const membership = await ctx.get(ctx.db, 'SELECT organization_id, role FROM memberships WHERE user_id = ? ORDER BY created_at LIMIT 1', [user.id]);
    const effectiveOrganizationId = membership?.organization_id || user.organization_id || null;
    if (await ctx.isSuspendedOrganizationAccess(ctx.db, effectiveOrganizationId, user.customer_id)) return null;
    const organization = effectiveOrganizationId ? await ctx.get(ctx.db, 'SELECT name, type FROM organizations WHERE id=?', [effectiveOrganizationId]) : null;
    const commercialRow = await ctx.get(ctx.db, "SELECT * FROM commercial_profiles WHERE user_id=? AND status='ACTIVE' LIMIT 1", [user.id]);
    let commercialProfile = null;
    if (commercialRow) {
      const parseArr = (raw) => { try { const v = JSON.parse(raw || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
      const parseObj = (raw) => { try { const v = JSON.parse(raw || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (_) { return {}; } };
      commercialProfile = {
        id: commercialRow.id,
        profileType: commercialRow.profile_type,
        partnerType: commercialRow.partner_type || null,
        displayName: commercialRow.display_name,
        parentPartnerId: commercialRow.parent_partner_id || null,
        scopeTerminalIds: parseArr(commercialRow.scope_terminal_ids_json),
        scopeOrganizationIds: parseArr(commercialRow.scope_organization_ids_json),
        permissions: parseObj(commercialRow.permissions_json)
      };
    }
    const effectiveRole = membership?.role || null;
    const isRootAdmin = !commercialProfile && user.role === 'TENANT_ADMIN' && organization?.type === 'CUSTOMER' && membership?.role === 'ADMIN';
    return {
      ...ctx.publicUser(user),
      sessionVersion: Number(user.session_version || 0),
      organizationId: effectiveOrganizationId,
      organizationRootId: isRootAdmin ? effectiveOrganizationId : null,
      organizationRootName: isRootAdmin ? organization.name : null,
      organizationName: organization?.name || null,
      organizationType: organization?.type || null,
      organizationRole: effectiveRole,
      ...(commercialProfile ? { commercialProfile } : {})
    };
  }

  function studioBrandingRoot() { return ctx.path.resolve(process.env.STUDIO_BRANDING_DATA_DIR || ctx.path.join(ctx.__dirname, '..', 'data', 'studio-branding')); }

  function studioBrandingActivePath(row, kind) {
    if (!row) return null;
    if (kind === 'login-background') return ctx.studioBrandingAssetPath(row.login_background_image_path);
    const prefix = kind === 'login' ? 'login' : 'studio';
    const variant = row[`${prefix}_logo_active_variant`];
    if (variant === 'TRANSPARENT') return ctx.studioBrandingAssetPath(row[`${prefix}_logo_processed_path`]);
    if (variant === 'ORIGINAL') return ctx.studioBrandingAssetPath(row[`${prefix}_logo_original_path`]);
    return null;
  }

  function studioBrandingUrl(row, kind) {
    return studioBrandingActivePath(row, kind)
      ? `/api/public/branding/assets/${kind}?v=${encodeURIComponent(row.updated_at || '1')}`
      : null;
  }

  function safeStudioColor(value, fallback) {
    const candidate = String(value || '').trim().toUpperCase();
    return /^#[0-9A-F]{6}$/.test(candidate) ? candidate : fallback;
  }

  function defaultStudioSystemPalette() {
    return { sharedPrimary: '#2B6FD6', sharedMenu: null, sharedCompanyActive: '#294B67', enabled: { dark: true, light: true }, dark: { primary: '#2B6FD6', secondary: '#70C8F3' }, light: { primary: '#1F63C2', secondary: '#1379AC' } };
  }

  function studioSystemPalette(value) {
    let saved = value;
    if (typeof saved === 'string') { try { saved = JSON.parse(saved); } catch (_) { saved = null; } }
    const defaults = defaultStudioSystemPalette();
    // Verdes que eram o padrão antigo: passam a ser o azul e nunca são tratados como cor de fundo.
    const swap = (color, fallback) => (['#32D6A0', '#087D5D'].includes(String(color || '').toUpperCase()) ? fallback : color);
    if (saved) saved = { ...saved, sharedPrimary: swap(saved.sharedPrimary, defaults.sharedPrimary), dark: saved.dark && { ...saved.dark, primary: swap(saved.dark.primary, defaults.dark.primary) }, light: saved.light && { ...saved.light, primary: swap(saved.light.primary, defaults.light.primary) } };
    const validSharedBackground = /^#[0-9A-F]{6}$/i.test(String(saved?.sharedBackground || ''));
    const legacySharedBackground = !validSharedBackground && saved?.enabled?.dark === false && saved?.enabled?.light === false && /^#[0-9A-F]{6}$/i.test(String(saved?.sharedPrimary || '')) && String(saved.sharedPrimary).toUpperCase() !== defaults.sharedPrimary;
    return {
      ...ctx.fontScaleField(saved),
      sharedPrimary: legacySharedBackground ? defaults.sharedPrimary : safeStudioColor(saved?.sharedPrimary, defaults.sharedPrimary),
      sharedBackground: validSharedBackground ? String(saved.sharedBackground).toUpperCase() : legacySharedBackground ? String(saved.sharedPrimary).toUpperCase() : null,
      sharedMenu: safeStudioColor(saved?.sharedMenu, null),
      sharedCompanyActive: safeStudioColor(saved?.sharedCompanyActive, defaults.sharedCompanyActive),
      enabled: { dark: saved?.enabled?.dark !== false, light: saved?.enabled?.light !== false },
      ...Object.fromEntries(['dark', 'light'].map(theme => [theme, {
      primary: safeStudioColor(saved?.[theme]?.primary, defaults[theme].primary),
      secondary: safeStudioColor(saved?.[theme]?.secondary, defaults[theme].secondary)
      }]))
    };
  }

  function requestedStudioSystemPalette(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    for (const theme of ['dark', 'light']) for (const key of ['primary', 'secondary']) if (!/^#[0-9A-F]{6}$/i.test(String(value?.[theme]?.[key] || ''))) return null;
    if (value.sharedBackground != null && !/^#[0-9A-F]{6}$/i.test(String(value.sharedBackground))) return null;
    if (value.sharedMenu != null && !/^#[0-9A-F]{6}$/i.test(String(value.sharedMenu))) return null;
    if (value.sharedCompanyActive != null && !/^#[0-9A-F]{6}$/i.test(String(value.sharedCompanyActive))) return null;
    return studioSystemPalette(value);
  }

  function studioBackgroundConfig(row) {
    const mode = ['SOLID', 'IMAGE', 'IMAGE_GRADIENT'].includes(row?.login_background_mode) ? row.login_background_mode : 'SOLID';
    const direction = ['to right', 'to left', 'to bottom', 'to top', '45deg', '90deg', '135deg', '180deg'].includes(row?.login_background_direction) ? row.login_background_direction : 'to right';
    const rawOpacity = Number(row?.login_background_overlay_opacity);
    return {
      mode,
      color: safeStudioColor(row?.login_background_color, '#0A111E'),
      color2: safeStudioColor(row?.login_background_color2, '#101114'),
      direction,
      overlay_opacity: Number.isFinite(rawOpacity) ? Math.max(0, Math.min(1, rawOpacity)) : 0.35,
      image_url: studioBrandingUrl(row, 'login-background')
    };
  }

  function publicLoginTexts(row) {
    return { card_corner: ctx.CARD_CORNERS.includes(row?.card_corner) ? row.card_corner : 'round', logo_size: ctx.LOGO_SIZES.includes(row?.logo_size) ? row.logo_size : 'medium', login_layout: ctx.LOGIN_LAYOUTS.includes(row?.login_layout) ? row.login_layout : 'CARD', login_title: row?.login_title || '', login_message: row?.login_message || '', support_email: row?.support_email || '', favicon: row?.favicon_data || '', show_login_language_picker: row?.show_login_language_picker !== 0 };
  }

  // Valida o formulário e devolve as colunas a gravar; o ícone é refeito como PNG 128x128.
  async function loginTextColumns(body) {
    const invalid = (message) => Object.assign(new Error(message), { statusCode: 400, code: 'INVALID_LOGIN_TEXTS' });
    const layout = String(body.layout || 'CARD').toUpperCase();
    if (!ctx.LOGIN_LAYOUTS.includes(layout)) throw invalid('Formato de login inválido.');
    const title = String(body.title || '').trim(), message = String(body.message || '').trim();
    if (title.length > 80 || message.length > 200) throw invalid('Use até 80 caracteres no título e 200 na mensagem.');
    const supportEmail = String(body.supportEmail || '').trim().toLowerCase();
    if (supportEmail && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(supportEmail)) throw invalid('E-mail de suporte inválido.');
    const columns = { login_layout: layout, login_title: title || null, login_message: message || null, support_email: supportEmail || null };
    if (body.showLanguagePicker !== undefined) {
      if (typeof body.showLanguagePicker !== 'boolean') throw invalid('Opção de idiomas inválida.');
      columns.show_login_language_picker = body.showLanguagePicker ? 1 : 0;
    }
    for (const [field, column, allowed, label] of [['corner', 'card_corner', ctx.CARD_CORNERS, 'Formato dos cantos'], ['logoSize', 'logo_size', ctx.LOGO_SIZES, 'Tamanho da logo']]) {
      if (body[field] === undefined) continue;
      if (!allowed.includes(body[field])) throw invalid(`${label} inválido.`);
      columns[column] = body[field];
    }
    if (body.favicon !== undefined) {
      columns.favicon_data = null;
      if (body.favicon) {
        const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.favicon));
        if (!match) throw invalid('Envie o ícone em PNG, JPG ou WEBP.');
        try { columns.favicon_data = `data:image/png;base64,${(await ctx.sharp(Buffer.from(match[2], 'base64')).resize(128, 128, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()).toString('base64')}`; }
        catch (_) { throw invalid('Não foi possível ler a imagem do ícone.'); }
      }
    }
    return columns;
  }

  async function saveLoginTexts(req, res, table, where, value) {
    let columns;
    try { columns = await loginTextColumns(req.body || {}); }
    catch (error) { return ctx.fail(res, error.statusCode || 400, error.code || 'INVALID_LOGIN_TEXTS', error.message); }
    const names = Object.keys(columns);
    await ctx.run(ctx.db, `UPDATE ${table} SET ${names.map((name) => `${name}=?`).join(',')},updated_at=?,updated_by_user_id=? WHERE ${where}=?`, [...names.map((name) => columns[name]), ctx.nowIso(), req.session.user.id, value]);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'WHITE_LABEL', String(value), 'LOGIN_TEXTS_UPDATED', null, { layout: columns.login_layout });
    return ctx.ok(res, publicLoginTexts(await ctx.get(ctx.db, `SELECT * FROM ${table} WHERE ${where}=?`, [value])));
  }

  function publicStudioBranding(row) {
    return {
      version: row?.updated_at || null,
      login_logo_url: studioBrandingUrl(row, 'studio') || studioBrandingUrl(row, 'login'),
      studio_logo_url: studioBrandingUrl(row, 'studio'),
      favicon_url: '/techplay-favicon.png?v=20261209',
      studio_primary_color: ctx.studioPrimaryOrDefault(row?.studio_primary_color),
      login_card_mode: row?.login_card_mode === 'SOLID' ? 'SOLID' : 'TRANSPARENT',
      login_card_color: safeStudioColor(row?.login_card_color, '#E7EDF3'),
      login_background: studioBackgroundConfig(row),
      ...publicLoginTexts(row)
    };
  }

  function adminStudioBranding(row) {
    return {
      ...publicStudioBranding(row),
      login_logo_url: studioBrandingUrl(row, 'login'),
      login_logo_active_variant: row?.login_logo_active_variant || 'DEFAULT',
      login_logo_transparency_status: row?.login_logo_transparency_status || 'UNKNOWN',
      login_logo_transparency_confidence: row?.login_logo_transparency_confidence ?? null,
      login_logo_has_original: Boolean(row?.login_logo_original_path),
      login_logo_has_processed: Boolean(row?.login_logo_processed_path),
      studio_logo_active_variant: row?.studio_logo_active_variant || 'DEFAULT',
      studio_logo_transparency_status: row?.studio_logo_transparency_status || 'UNKNOWN',
      studio_logo_transparency_confidence: row?.studio_logo_transparency_confidence ?? null,
      studio_logo_has_original: Boolean(row?.studio_logo_original_path),
      studio_logo_has_processed: Boolean(row?.studio_logo_processed_path),
      login_background_mode: studioBackgroundConfig(row).mode,
      login_background_color: studioBackgroundConfig(row).color,
      login_background_color2: studioBackgroundConfig(row).color2,
      login_background_direction: studioBackgroundConfig(row).direction,
      login_background_overlay_opacity: studioBackgroundConfig(row).overlay_opacity,
      login_background_has_image: Boolean(ctx.studioBrandingAssetPath(row?.login_background_image_path)),
      studio_primary_color: ctx.studioPrimaryOrDefault(row?.studio_primary_color)
    };
  }

  function organizationBrandingRoot(orgId) {
    const base = ctx.path.resolve(process.env.ORGANIZATION_BRANDING_DATA_DIR || ctx.path.join(ctx.__dirname, '..', 'data', 'organization-branding'));
    return ctx.path.resolve(base, String(orgId || '').replace(/[^A-Za-z0-9_-]/g, '_'));
  }

  function organizationBrandingActivePath(row, kind, orgId) {
    if (!row) return null;
    if (kind === 'login-background') return ctx.organizationBrandingAssetPath(row.login_background_image_path, orgId);
    if (kind === 'favicon') return ctx.organizationBrandingAssetPath(row.favicon_path, orgId);
    const prefix = kind === 'login' ? 'login' : 'studio';
    const variant = row[`${prefix}_logo_active_variant`];
    if (variant === 'TRANSPARENT') return ctx.organizationBrandingAssetPath(row[`${prefix}_logo_processed_path`], orgId);
    if (variant === 'ORIGINAL') return ctx.organizationBrandingAssetPath(row[`${prefix}_logo_original_path`], orgId);
    return null;
  }

  function organizationBrandingUrl(row, kind, orgId) {
    return organizationBrandingActivePath(row, kind, orgId)
      ? `/api/public/branding/assets/${kind}?v=${encodeURIComponent(row.updated_at || '1')}`
      : null;
  }

  function organizationAdminBrandingUrl(row, kind, orgId) {
    return organizationBrandingActivePath(row, kind, orgId)
      ? `/api/studio/branding/assets/${kind}?v=${encodeURIComponent(row.updated_at || '1')}`
      : null;
  }

  function brandingSiteTitle(hostname, fallback = 'Tec Player', customTitle = '') {
    const savedTitle = ctx.clean(customTitle, 80);
    if (savedTitle) return savedTitle;
    const normalized = ctx.normalizeDomainHostname(hostname);
    const label = normalized?.split('.')[0] || String(fallback || '').trim();
    return label.split(/[-_\s]+/).filter(Boolean).map(part => part.charAt(0).toLocaleUpperCase('pt-BR') + part.slice(1)).join(' ') || 'Tec Player';
  }

  async function tintedBrandingImage(filePath, color, version = '') {
    const match = String(color || '').match(/^#([0-9A-F]{6})$/i);
    if (!match) return null;
    const stat = await ctx.fs.promises.stat(filePath);
    const cacheKey = `${filePath}|${stat.mtimeMs}|${version}|${match[1].toUpperCase()}`;
    if (ctx.tintedBrandingImageCache.has(cacheKey)) {
      const cached = ctx.tintedBrandingImageCache.get(cacheKey);
      ctx.tintedBrandingImageCache.delete(cacheKey);
      ctx.tintedBrandingImageCache.set(cacheKey, cached);
      return cached;
    }
    let source = await ctx.sharp(await ctx.fs.promises.readFile(filePath)).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
    const metadata = await ctx.sharp(source).metadata();
    if (!metadata.hasAlpha && metadata.channels !== 4) {
      const transparent = await transparentCandidate(source);
      if (transparent.status === 'REMOVABLE' && transparent.buffer) source = transparent.buffer;
    }
    const raw = await ctx.sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    require('../../public/js/00-logo-tint').recolorLogoPixels(raw.data, color, raw.info.width, raw.info.height);
    const result = await ctx.sharp(raw.data, { raw: { width: raw.info.width, height: raw.info.height, channels: 4 } }).png().toBuffer();
    ctx.tintedBrandingImageCache.set(cacheKey, result);
    while (ctx.tintedBrandingImageCache.size > 16) ctx.tintedBrandingImageCache.delete(ctx.tintedBrandingImageCache.keys().next().value);
    return result;
  }

  function requestedFaviconSize(req) {
    const size = Number(req.query?.size || 512);
    return [16, 32, 48, 64, 96, 128, 180, 192, 256, 384, 512].includes(size) ? size : 512;
  }

  function organizationBackgroundConfig(row, orgId) {
    const config = studioBackgroundConfig(row);
    return { ...config, image_url: organizationBrandingUrl(row, 'login-background', orgId) };
  }

  function publicOrganizationBranding(row, orgId) {
    return {
      version: row?.updated_at || null,
      login_logo_url: organizationBrandingUrl(row, 'studio', orgId) || organizationBrandingUrl(row, 'login', orgId),
      studio_logo_url: organizationBrandingUrl(row, 'studio', orgId),
      favicon_url: organizationBrandingUrl(row, 'favicon', orgId),
      site_title: ctx.clean(row?.site_title, 80) || null,
      logo_color: /^#[0-9A-F]{6}$/i.test(row?.logo_color || '') ? row.logo_color : null,
      studio_primary_color: ctx.studioPrimaryOrDefault(row?.studio_primary_color),
      login_card_mode: row?.login_card_mode === 'SOLID' ? 'SOLID' : 'TRANSPARENT',
      login_card_color: safeStudioColor(row?.login_card_color, '#E7EDF3'),
      login_background: organizationBackgroundConfig(row, orgId),
      ...publicLoginTexts(row)
    };
  }

  function adminOrganizationBranding(row, orgId) {
    const background = organizationBackgroundConfig(row, orgId);
    return {
      ...publicOrganizationBranding(row, orgId),
      site_title_custom: ctx.clean(row?.site_title, 80),
      login_logo_url: organizationAdminBrandingUrl(row, 'login', orgId),
      studio_logo_url: organizationAdminBrandingUrl(row, 'studio', orgId),
      favicon_url: organizationAdminBrandingUrl(row, 'favicon', orgId),
      favicon_has_custom: Boolean(ctx.organizationBrandingAssetPath(row?.favicon_path, orgId)),
      favicon_file_info: JSON.parse(row?.favicon_file_info || 'null'),
      studio_logo_file_info: JSON.parse(row?.studio_logo_file_info || 'null'),
      login_background: { ...background, image_url: organizationAdminBrandingUrl(row, 'login-background', orgId) },
      login_logo_active_variant: row?.login_logo_active_variant || 'DEFAULT',
      login_logo_transparency_status: row?.login_logo_transparency_status || 'UNKNOWN',
      login_logo_transparency_confidence: row?.login_logo_transparency_confidence ?? null,
      login_logo_has_original: Boolean(row?.login_logo_original_path),
      login_logo_has_processed: Boolean(row?.login_logo_processed_path),
      studio_logo_active_variant: row?.studio_logo_active_variant || 'DEFAULT',
      studio_logo_transparency_status: row?.studio_logo_transparency_status || 'UNKNOWN',
      studio_logo_transparency_confidence: row?.studio_logo_transparency_confidence ?? null,
      studio_logo_has_original: Boolean(row?.studio_logo_original_path),
      studio_logo_has_processed: Boolean(row?.studio_logo_processed_path),
      login_background_mode: background.mode,
      login_background_color: background.color,
      login_background_color2: background.color2,
      login_background_direction: background.direction,
      login_background_overlay_opacity: background.overlay_opacity,
      login_background_has_image: Boolean(ctx.organizationBrandingAssetPath(row?.login_background_image_path, orgId)),
      studio_primary_color: ctx.studioPrimaryOrDefault(row?.studio_primary_color)
    };
  }

  async function ensureOrganizationBranding(org) {
    const existing = await ctx.get(ctx.db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [org.id]);
    if (existing) return existing;
    const stamp = ctx.nowIso();
    await ctx.run(ctx.db, `INSERT OR IGNORE INTO organization_branding_settings (id,organization_id,updated_at) VALUES(?,?,?)`, [ctx.id(), org.id, stamp]);
    return ctx.get(ctx.db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [org.id]);
  }

  async function resolveOrganizationBranding(orgId) {
    const originalOrganization = await ctx.get(ctx.db, 'SELECT id,name,status FROM organizations WHERE id=?', [orgId]);
    if (!originalOrganization) return { organization: null, branding: null };
    const originalAccountRootId = await ctx.organizationAccountRootId(orgId);
    let currentOrganization = originalOrganization;
    const visited = new Set();
    while (currentOrganization?.id && !visited.has(currentOrganization.id)) {
      visited.add(currentOrganization.id);
      if (currentOrganization.status !== 'ACTIVE') break;
      const inheritance = await ctx.get(ctx.db, 'SELECT source_organization_id FROM organization_branding_inheritance WHERE organization_id=?', [currentOrganization.id]);
      if (!inheritance?.source_organization_id) {
        return { organization: currentOrganization, branding: await ensureOrganizationBranding(currentOrganization) };
      }
      const source = await ctx.get(ctx.db, 'SELECT id,name,status FROM organizations WHERE id=?', [inheritance.source_organization_id]);
      if (!source || source.status !== 'ACTIVE' || visited.has(source.id) || await ctx.organizationAccountRootId(source.id) !== originalAccountRootId) break;
      currentOrganization = source;
    }
    return { organization: originalOrganization, branding: await ensureOrganizationBranding(originalOrganization) };
  }

  // URLs pequenas, autorizadas pelos mesmos endpoints de identidade visual.
  async function companyDirectoryAvatars(organizations, admin = false) {
    return Promise.all(organizations.map(async organization => {
      if (organization.status !== 'ACTIVE') return organization;
      try {
        const resolved = await resolveOrganizationBranding(organization.id);
        if (!resolved.branding || !resolved.organization) return organization;
        const kind = ['studio', 'login'].find(k => organizationBrandingActivePath(resolved.branding, k, resolved.organization.id));
        if (!kind) return organization;
        const id = encodeURIComponent(organization.id);
        const version = resolved.branding.updated_at || '1';
        const base = admin ? `/api/admin/organizations/${id}/studio-branding/assets` : `/api/org/branding/${id}/assets`;
        return { ...organization, avatar_url: `${base}/${kind}?avatar=1&v=${encodeURIComponent(version)}`, avatar_version: version };
      } catch (_) { return organization; }
    }));
  }

  async function requireOwnOrganizationBranding(req, res, org) {
    const inherited = await ctx.get(ctx.db, 'SELECT source_organization_id FROM organization_branding_inheritance WHERE organization_id=?', [org.id]);
    if (inherited?.source_organization_id) {
      ctx.fail(res, 409, 'BRANDING_INHERITED', 'Esta empresa está herdando a identidade visual. Selecione a configuração própria antes de editar.');
      return false;
    }
    return true;
  }

  async function organizationBrandingInheritanceInfo(req) {
    const target = req.whiteLabelOrganization;
    const direct = await ctx.get(ctx.db, 'SELECT source_organization_id FROM organization_branding_inheritance WHERE organization_id=?', [target.id]);
    const effective = await resolveOrganizationBranding(target.id);
    const canChooseSource = (req.session.user?.role === 'SUPER_ADMIN' && Boolean(req.organizationOwnerRootId)) || (req.session.user?.role === 'TENANT_ADMIN'
      && req.session.user?.organizationRole === 'ADMIN'
      && req.organizationOwnerRootId
      && req.session.user?.organizationRootId === req.organizationOwnerRootId
      && req.organizationOwnerRootId === `customer-${req.session.user.customerId}`);
    const sources = canChooseSource ? await ctx.all(ctx.db, `WITH RECURSIVE account_orgs(id,name,status) AS (
        SELECT id,name,status FROM organizations WHERE id=? AND type='CUSTOMER' AND parent_organization_id IS NULL
        UNION ALL
        SELECT child.id,child.name,child.status FROM organizations child JOIN account_orgs parent ON child.parent_organization_id=parent.id
      ) SELECT id,name FROM account_orgs WHERE status='ACTIVE' AND id<>? ORDER BY name COLLATE NOCASE`, [req.organizationOwnerRootId, target.id]) : [];
    const source = direct?.source_organization_id ? await ctx.get(ctx.db, 'SELECT id,name FROM organizations WHERE id=?', [direct.source_organization_id]) : null;
    return {
      inherited: Boolean(direct?.source_organization_id),
      source_organization_id: source?.id || null,
      source_organization_name: source?.name || null,
      effective_organization_id: effective.organization?.id || target.id,
      effective_organization_name: effective.organization?.name || target.name,
      can_choose_source: Boolean(canChooseSource),
      sources
    };
  }

  async function saveOrganizationBrandingInheritance(req, res) {
    const org = req.whiteLabelOrganization;
    const sourceId = ctx.clean(req.body?.source_organization_id, 100);
    if (!sourceId) {
      await ctx.run(ctx.db, 'DELETE FROM organization_branding_inheritance WHERE organization_id=?', [org.id]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION_BRANDING', org.id, 'BRANDING_INHERITANCE_DISABLED', null, { organizationId: org.id });
      return ctx.ok(res, { inheritance: await organizationBrandingInheritanceInfo(req) });
    }
    const info = await organizationBrandingInheritanceInfo(req);
    if (!info.can_choose_source) return ctx.fail(res, 403, 'BRANDING_INHERITANCE_FORBIDDEN', 'Somente o administrador dono da conta pode escolher outra empresa como origem.');
    if (sourceId === org.id) return ctx.fail(res, 400, 'INVALID_BRANDING_SOURCE', 'Selecione outra empresa como origem da identidade visual.');
    const source = await ctx.get(ctx.db, `WITH RECURSIVE account_orgs(id,name,status) AS (
        SELECT id,name,status FROM organizations WHERE id=? AND type='CUSTOMER' AND parent_organization_id IS NULL
        UNION ALL
        SELECT child.id,child.name,child.status FROM organizations child JOIN account_orgs parent ON child.parent_organization_id=parent.id
      ) SELECT id,name FROM account_orgs WHERE id=? AND status='ACTIVE'`, [req.organizationOwnerRootId, sourceId]);
    if (!source) return ctx.fail(res, 403, 'BRANDING_SOURCE_OUT_OF_SCOPE', 'A empresa escolhida não pertence à mesma conta do proprietário.');
    let cursor = source.id;
    const visited = new Set();
    while (cursor) {
      if (cursor === org.id) return ctx.fail(res, 409, 'BRANDING_INHERITANCE_CYCLE', 'Essa origem criaria um ciclo de herança.');
      if (visited.has(cursor)) return ctx.fail(res, 409, 'BRANDING_INHERITANCE_CYCLE', 'A origem selecionada já possui um ciclo de herança.');
      visited.add(cursor);
      cursor = (await ctx.get(ctx.db, 'SELECT source_organization_id FROM organization_branding_inheritance WHERE organization_id=?', [cursor]))?.source_organization_id || null;
    }
    await ctx.run(ctx.db, `INSERT INTO organization_branding_inheritance(organization_id,source_organization_id,updated_at,updated_by_user_id)
      VALUES(?,?,?,?) ON CONFLICT(organization_id) DO UPDATE SET source_organization_id=excluded.source_organization_id,updated_at=excluded.updated_at,updated_by_user_id=excluded.updated_by_user_id`, [org.id, source.id, ctx.nowIso(), req.session.user.id]);
    await ensureOrganizationBranding(org);
    await resolveOrganizationBranding(source.id);
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'ORGANIZATION_BRANDING', org.id, 'BRANDING_INHERITANCE_CHANGED', null, { organizationId: org.id, sourceOrganizationId: source.id });
    return ctx.ok(res, { inheritance: await organizationBrandingInheritanceInfo(req) });
  }

  async function verifiedOrganizationBrandingForHostname(hostname) {
    const normalized = ctx.normalizeDomainHostname(hostname);
    if (!normalized) return null;
    const domain = await ctx.get(ctx.db, `SELECT od.organization_id,o.name,o.status FROM organization_domains od
      JOIN organizations o ON o.id=od.organization_id WHERE od.hostname=? AND od.status='VERIFIED'`, [normalized]);
    if (!domain?.organization_id || domain.status !== 'ACTIVE') return null;
    const resolved = await resolveOrganizationBranding(domain.organization_id);
    return { organization: { id: domain.organization_id, name: domain.name }, brandingOrganization: resolved.organization, branding: resolved.branding, hostname: normalized };
  }

  async function transparentCandidate(buffer, options = {}) {
    const preserveDarkForeground = options.preserveDarkForeground === true;
    const metadata = await ctx.sharp(buffer).metadata();
    if (metadata.hasAlpha || metadata.channels === 4) {
      const alpha = await ctx.sharp(buffer).ensureAlpha().extractChannel(3).raw().toBuffer();
      if (alpha.some(value => value < 255)) return { status: 'NATIVE', confidence: 1, buffer: null };
    }
    const small = await ctx.sharp(buffer).resize(64, 64, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const width = small.info.width;
    const height = small.info.height;
    const channels = small.info.channels;
    const pixel = (x, y) => {
      const i = (y * width + x) * channels;
      return [small.data[i], small.data[i + 1], small.data[i + 2]];
    };
    const samples = [];
    for (let x = 0; x < width; x++) samples.push(pixel(x, 0));
    for (let y = 1; y < height; y++) samples.push(pixel(width - 1, y));
    for (let x = width - 2; x >= 0; x--) samples.push(pixel(x, height - 1));
    for (let y = height - 2; y > 0; y--) samples.push(pixel(0, y));
    const mean = samples.reduce((a, v) => [a[0] + v[0], a[1] + v[1], a[2] + v[2]], [0, 0, 0]).map(v => v / samples.length);
    const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const distances = samples.map(value => distance(value, mean));
    const maxDistance = Math.max(...distances);
    const average = distances.reduce((a, value) => a + value, 0) / distances.length;
    const corners = [pixel(0, 0), pixel(width - 1, 0), pixel(0, height - 1), pixel(width - 1, height - 1)];
    const cornerSpread = Math.max(...corners.flatMap(a => corners.map(b => distance(a, b))));
    const edgeStep = samples.reduce((sum, value, index) => sum + distance(value, samples[(index + 1) % samples.length]), 0) / samples.length;
    const coherentBackground = maxDistance <= 72 && average <= 30 && cornerSpread <= 140 && edgeStep <= 18;
    if (!coherentBackground) return { status: 'ORIGINAL', confidence: Math.max(0, 1 - (Math.max(maxDistance, cornerSpread) / 180)), buffer: null };

    const full = await ctx.sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const fw = full.info.width;
    const fh = full.info.height;
    const fc = full.info.channels;
    const fullPixel = (x, y) => {
      const i = (y * fw + x) * fc;
      return [full.data[i], full.data[i + 1], full.data[i + 2]];
    };
    const fullCorners = [fullPixel(0, 0), fullPixel(fw - 1, 0), fullPixel(0, fh - 1), fullPixel(fw - 1, fh - 1)];
    const backgroundAt = (x, y) => {
      const tx = fw > 1 ? x / (fw - 1) : 0;
      const ty = fh > 1 ? y / (fh - 1) : 0;
      return [0, 1, 2].map(channel => (
        fullCorners[0][channel] * (1 - tx) * (1 - ty) +
        fullCorners[1][channel] * tx * (1 - ty) +
        fullCorners[2][channel] * (1 - tx) * ty +
        fullCorners[3][channel] * tx * ty
      ));
    };
    const total = fw * fh;
    const backgroundMask = new Uint8Array(total);
    const componentSeen = new Uint8Array(total);
    const removeMask = new Uint8Array(total);
    const queue = new Int32Array(total);
    const darkBackground = Math.max(...mean) < 80;
    const hardTolerance = darkBackground
      ? Math.max(48, Math.min(88, maxDistance + 64))
      : Math.max(24, Math.min(42, maxDistance + 8));
    const softTolerance = darkBackground
      ? Math.max(hardTolerance + 16, Math.min(128, hardTolerance + 40))
      : Math.max(hardTolerance + 18, Math.min(82, hardTolerance + 34));
    const pixelDistanceFromBackground = p => {
      const x = p % fw;
      const y = Math.floor(p / fw);
      const i = p * fc;
      return distance([full.data[i], full.data[i + 1], full.data[i + 2]], backgroundAt(x, y));
    };
    for (let p = 0; p < total; p++) if (pixelDistanceFromBackground(p) <= hardTolerance) backgroundMask[p] = 1;

    let externalPixels = 0;
    for (let start = 0; start < total; start++) {
      if (!backgroundMask[start] || componentSeen[start]) continue;
      let head = 0;
      let tail = 0;
      let touchesEdge = false;
      queue[tail++] = start;
      componentSeen[start] = 1;
      while (head < tail) {
        const p = queue[head++];
        const x = p % fw;
        const y = Math.floor(p / fw);
        if (x === 0 || y === 0 || x === fw - 1 || y === fh - 1) touchesEdge = true;
        if (x > 0) { const n = p - 1; if (backgroundMask[n] && !componentSeen[n]) { componentSeen[n] = 1; queue[tail++] = n; } }
        if (x + 1 < fw) { const n = p + 1; if (backgroundMask[n] && !componentSeen[n]) { componentSeen[n] = 1; queue[tail++] = n; } }
        if (y > 0) { const n = p - fw; if (backgroundMask[n] && !componentSeen[n]) { componentSeen[n] = 1; queue[tail++] = n; } }
        if (y + 1 < fh) { const n = p + fw; if (backgroundMask[n] && !componentSeen[n]) { componentSeen[n] = 1; queue[tail++] = n; } }
      }
      const enclosedBackgroundHole = preserveDarkForeground && !darkBackground && tail <= total * 0.05;
      if (touchesEdge || (!preserveDarkForeground && tail <= total * 0.25) || enclosedBackgroundHole) for (let i = 0; i < tail; i++) removeMask[queue[i]] = 1;
      if (touchesEdge) externalPixels += tail;
    }
    if (externalPixels / total < 0.15) return { status: 'ORIGINAL', confidence: Math.max(0, 1 - (Math.max(maxDistance, cornerSpread) / 180)), buffer: null };

    for (let p = 0; p < total; p++) {
      const i = p * fc;
      const x = p % fw;
      const y = Math.floor(p / fw);
      const background = backgroundAt(x, y);
      const color = [full.data[i], full.data[i + 1], full.data[i + 2]];
      const colorDistance = distance(color, background);
      let alpha = full.data[i + 3] / 255;
      const nearRemovedBackground = removeMask[p] || (x > 0 && removeMask[p - 1]) || (x + 1 < fw && removeMask[p + 1]) || (y > 0 && removeMask[p - fw]) || (y + 1 < fh && removeMask[p + fw]);
      if (removeMask[p]) alpha = 0;
      else if (preserveDarkForeground && !darkBackground && colorDistance <= 32) alpha = 0;
      else if (nearRemovedBackground && colorDistance < softTolerance) alpha *= Math.max(0, Math.min(1, (colorDistance - hardTolerance) / (softTolerance - hardTolerance)));
      if (alpha > 0.02 && alpha < 0.96 && colorDistance < softTolerance) {
        for (let channel = 0; channel < 3; channel++) full.data[i + channel] = Math.max(0, Math.min(255, Math.round((color[channel] - background[channel] * (1 - alpha)) / alpha)));
      }
      full.data[i + 3] = Math.round(alpha * 255);
    }
    if (!preserveDarkForeground) {
    const foregroundDistance = new Uint16Array(total);
    foregroundDistance.fill(255);
    for (let p = 0; p < total; p++) {
      const i = p * fc;
      const strongest = Math.max(full.data[i], full.data[i + 1], full.data[i + 2]);
      if (full.data[i + 3] >= 96 && strongest >= 155) foregroundDistance[p] = 0;
    }
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      const p = y * fw + x;
      let best = foregroundDistance[p];
      if (x > 0) best = Math.min(best, foregroundDistance[p - 1] + 1);
      if (y > 0) {
        best = Math.min(best, foregroundDistance[p - fw] + 1);
        if (x > 0) best = Math.min(best, foregroundDistance[p - fw - 1] + 1);
        if (x + 1 < fw) best = Math.min(best, foregroundDistance[p - fw + 1] + 1);
      }
      foregroundDistance[p] = best;
    }
    for (let y = fh - 1; y >= 0; y--) for (let x = fw - 1; x >= 0; x--) {
      const p = y * fw + x;
      let best = foregroundDistance[p];
      if (x + 1 < fw) best = Math.min(best, foregroundDistance[p + 1] + 1);
      if (y + 1 < fh) {
        best = Math.min(best, foregroundDistance[p + fw] + 1);
        if (x > 0) best = Math.min(best, foregroundDistance[p + fw - 1] + 1);
        if (x + 1 < fw) best = Math.min(best, foregroundDistance[p + fw + 1] + 1);
      }
      foregroundDistance[p] = best;
    }
    for (let p = 0; p < total; p++) {
      const i = p * fc;
      const darkest = Math.max(full.data[i], full.data[i + 1], full.data[i + 2]);
      if (darkBackground && darkest < 155) {
        full.data[i + 3] = 0;
        continue;
      }
      if (full.data[i + 3] === 0) continue;
      const distanceToForeground = foregroundDistance[p];
      if (darkBackground && (distanceToForeground > 1 || full.data[i + 3] <= 70)) full.data[i + 3] = 0;
      else if (darkBackground && distanceToForeground === 1) full.data[i + 3] = Math.min(full.data[i + 3], 70);
      else if (distanceToForeground > 4) full.data[i + 3] = 0;
      else if (distanceToForeground === 4) full.data[i + 3] = Math.min(full.data[i + 3], 40);
      else if (distanceToForeground === 3) full.data[i + 3] = Math.min(full.data[i + 3], 80);
      else if (distanceToForeground === 2) full.data[i + 3] = Math.min(full.data[i + 3], 150);
    }
    }
    const output = await ctx.sharp(full.data, { raw: { width: fw, height: fh, channels: fc } }).png().toBuffer();
    return { status: 'REMOVABLE', confidence: Math.max(0, Math.min(1, 1 - (Math.max(maxDistance, average * 2) / 120))), buffer: output };
  }

  async function setStudioBrandingVariant(req, res, kind, variant) {
    const prefix = kind === 'login' ? 'login' : 'studio';
    const branding = await ctx.get(ctx.db, 'SELECT * FROM studio_branding_settings WHERE id=1');
    if (!branding) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Logo não encontrada.');
    if (variant === 'TRANSPARENT' && !ctx.studioBrandingAssetPath(branding[`${prefix}_logo_processed_path`])) return ctx.fail(res, 409, 'BRANDING_PROCESSED_NOT_FOUND', 'Não existe uma versão processada para esta logo.');
    if (variant === 'ORIGINAL' && !ctx.studioBrandingAssetPath(branding[`${prefix}_logo_original_path`])) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Logo original não encontrada.');
    await ctx.run(ctx.db, `UPDATE studio_branding_settings SET ${prefix}_logo_active_variant=?,updated_at=?,updated_by_user_id=? WHERE id=1`, [variant, ctx.nowIso(), req.session.user.id]);
    return ctx.ok(res, { branding: adminStudioBranding(await ctx.get(ctx.db, 'SELECT * FROM studio_branding_settings WHERE id=1')) });
  }

  async function saveStudioLoginBackground(req, res) {
    if (!req.file) return ctx.fail(res, 400, 'IMAGE_REQUIRED', 'Envie uma imagem PNG, JPEG ou WEBP.');
    let metadata;
    try { metadata = await ctx.sharp(req.file.buffer).metadata(); } catch (_) { return ctx.fail(res, 400, 'INVALID_IMAGE', 'Imagem inválida ou corrompida.'); }
    if (!['png', 'jpeg', 'webp'].includes(metadata.format) || !metadata.width || !metadata.height || metadata.width > 8192 || metadata.height > 8192 || metadata.width * metadata.height > 40000000) {
      return ctx.fail(res, 400, 'INVALID_IMAGE', 'Formato ou dimensões de imagem inválidos.');
    }
    const dir = ctx.path.join(studioBrandingRoot(), 'login-background');
    const stamp = `${Date.now()}-${ctx.crypto.randomUUID()}`;
    const extension = metadata.format === 'jpeg' ? 'jpg' : metadata.format;
    const originalPath = ctx.path.join(dir, `${stamp}-original.${extension}`);
    const processedPath = ctx.path.join(dir, `${stamp}-processed.webp`);
    try {
      ctx.fs.mkdirSync(dir, { recursive: true });
      await ctx.fs.promises.writeFile(originalPath, req.file.buffer);
      await ctx.sharp(req.file.buffer).rotate().resize({ width: 4096, height: 4096, fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toFile(processedPath);
      const current = await ctx.get(ctx.db, 'SELECT * FROM studio_branding_settings WHERE id=1');
      const requestedMode = String(req.body?.mode || '').toUpperCase();
      const mode = requestedMode === 'IMAGE_GRADIENT' ? 'IMAGE_GRADIENT' : requestedMode === 'IMAGE' ? 'IMAGE' : current?.login_background_mode === 'IMAGE_GRADIENT' ? 'IMAGE_GRADIENT' : 'IMAGE';
      const updatedAt = ctx.nowIso();
      await ctx.run(ctx.db, `INSERT INTO studio_branding_settings
        (id,login_background_mode,login_background_image_original_path,login_background_image_path,updated_at,updated_by_user_id)
        VALUES(1,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
          login_background_mode=excluded.login_background_mode,
          login_background_image_original_path=excluded.login_background_image_original_path,
          login_background_image_path=excluded.login_background_image_path,
          updated_at=excluded.updated_at,
          updated_by_user_id=excluded.updated_by_user_id`,
      [mode, originalPath, processedPath, updatedAt, req.session.user.id]);
      return ctx.ok(res, { branding: adminStudioBranding(await ctx.get(ctx.db, 'SELECT * FROM studio_branding_settings WHERE id=1')) });
    } catch (error) {
      await ctx.fs.promises.rm(originalPath, { force: true }).catch(() => {});
      await ctx.fs.promises.rm(processedPath, { force: true }).catch(() => {});
      return ctx.fail(res, 500, 'BRANDING_BACKGROUND_PROCESSING_FAILED', 'Não foi possível processar o fundo da tela de login.');
    }
  }

  async function saveStudioLoginBackgroundConfig(req, res) {
    const current = await ctx.get(ctx.db, 'SELECT * FROM studio_branding_settings WHERE id=1');
    const mode = String(req.body?.mode || current?.login_background_mode || 'SOLID').toUpperCase();
    if (!['SOLID', 'IMAGE', 'IMAGE_GRADIENT'].includes(mode)) return ctx.fail(res, 400, 'INVALID_BACKGROUND_MODE', 'Modo de fundo inválido.');
    const direction = ['to right', 'to left', 'to bottom', 'to top', '45deg', '90deg', '135deg', '180deg'].includes(req.body?.direction) ? req.body.direction : (current?.login_background_direction || 'to right');
    const rawOpacity = req.body?.overlay_opacity ?? req.body?.overlayOpacity ?? current?.login_background_overlay_opacity ?? 0.35;
    const overlayOpacity = Number(rawOpacity);
    if (!Number.isFinite(overlayOpacity) || overlayOpacity < 0 || overlayOpacity > 1) return ctx.fail(res, 400, 'INVALID_BACKGROUND_OPACITY', 'A intensidade do degradê deve estar entre 0 e 1.');
    if (mode !== 'SOLID' && !ctx.studioBrandingAssetPath(current?.login_background_image_path)) return ctx.fail(res, 409, 'BACKGROUND_IMAGE_REQUIRED', 'Envie uma imagem antes de escolher este modo.');
    const color = safeStudioColor(req.body?.color || req.body?.background_color, current?.login_background_color || '#0A111E');
    const color2 = safeStudioColor(req.body?.color2 || req.body?.background_color2, current?.login_background_color2 || '#101114');
    const studioPrimaryColor = safeStudioColor(req.body?.studio_primary_color || req.body?.studioPrimaryColor, current?.studio_primary_color || ctx.DEFAULT_STUDIO_PRIMARY);
    const loginCardMode = String(req.body?.login_card_mode || current?.login_card_mode || 'TRANSPARENT').toUpperCase() === 'SOLID' ? 'SOLID' : 'TRANSPARENT';
    const loginCardColor = safeStudioColor(req.body?.login_card_color, current?.login_card_color || '#E7EDF3');
    await ctx.run(ctx.db, `INSERT INTO studio_branding_settings
      (id,login_background_mode,login_background_color,login_background_color2,login_background_direction,login_background_overlay_opacity,studio_primary_color,login_card_mode,login_card_color,updated_at,updated_by_user_id)
      VALUES(1,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET
        login_background_mode=excluded.login_background_mode,
        login_background_color=excluded.login_background_color,
        login_background_color2=excluded.login_background_color2,
        login_background_direction=excluded.login_background_direction,
        login_background_overlay_opacity=excluded.login_background_overlay_opacity,
        studio_primary_color=excluded.studio_primary_color,
        login_card_mode=excluded.login_card_mode,
        login_card_color=excluded.login_card_color,
        updated_at=excluded.updated_at,
        updated_by_user_id=excluded.updated_by_user_id`,
    [mode, color, color2, direction, overlayOpacity, studioPrimaryColor, loginCardMode, loginCardColor, ctx.nowIso(), req.session.user.id]);
    return ctx.ok(res, { branding: adminStudioBranding(await ctx.get(ctx.db, 'SELECT * FROM studio_branding_settings WHERE id=1')) });
  }

  async function setOrganizationBrandingVariant(req, res, kind, variant, org) {
    if (!await requireOwnOrganizationBranding(req, res, org)) return;
    const prefix = kind === 'login' ? 'login' : 'studio';
    const branding = await ensureOrganizationBranding(org);
    if (variant === 'TRANSPARENT' && !ctx.organizationBrandingAssetPath(branding[`${prefix}_logo_processed_path`], org.id)) return ctx.fail(res, 409, 'BRANDING_PROCESSED_NOT_FOUND', 'Não existe uma versão processada para esta logo.');
    if (variant === 'ORIGINAL' && !ctx.organizationBrandingAssetPath(branding[`${prefix}_logo_original_path`], org.id)) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Logo original não encontrada.');
    await ctx.run(ctx.db, `UPDATE organization_branding_settings SET ${prefix}_logo_active_variant=?,updated_at=?,updated_by_user_id=? WHERE organization_id=?`, [variant, ctx.nowIso(), req.session.user.id, org.id]);
    return ctx.ok(res, { branding: adminOrganizationBranding(await ctx.get(ctx.db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [org.id]), org.id) });
  }

  async function saveOrganizationLoginBackground(req, res, org) {
    if (!await requireOwnOrganizationBranding(req, res, org)) return;
    if (!req.file) return ctx.fail(res, 400, 'IMAGE_REQUIRED', 'Envie uma imagem PNG, JPEG ou WEBP.');
    let metadata;
    try { metadata = await ctx.sharp(req.file.buffer).metadata(); } catch (_) { return ctx.fail(res, 400, 'INVALID_IMAGE', 'Imagem inválida ou corrompida.'); }
    if (!['png', 'jpeg', 'webp'].includes(metadata.format) || !metadata.width || !metadata.height || metadata.width > 8192 || metadata.height > 8192 || metadata.width * metadata.height > 40000000) return ctx.fail(res, 400, 'INVALID_IMAGE', 'Formato ou dimensões de imagem inválidos.');
    const dir = ctx.path.join(organizationBrandingRoot(org.id), 'login-background');
    const stamp = `${Date.now()}-${ctx.crypto.randomUUID()}`;
    const extension = metadata.format === 'jpeg' ? 'jpg' : metadata.format;
    const originalPath = ctx.path.join(dir, `${stamp}-original.${extension}`);
    const processedPath = ctx.path.join(dir, `${stamp}-processed.webp`);
    try {
      ctx.fs.mkdirSync(dir, { recursive: true });
      await ctx.fs.promises.writeFile(originalPath, req.file.buffer);
      await ctx.sharp(req.file.buffer).rotate().resize({ width: 4096, height: 4096, fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toFile(processedPath);
      const current = await ensureOrganizationBranding(org);
      const requestedMode = String(req.body?.mode || '').toUpperCase();
      const mode = requestedMode === 'IMAGE_GRADIENT' ? 'IMAGE_GRADIENT' : 'IMAGE';
      await ctx.run(ctx.db, `UPDATE organization_branding_settings SET login_background_mode=?,login_background_image_original_path=?,login_background_image_path=?,updated_at=?,updated_by_user_id=? WHERE organization_id=?`, [mode, originalPath, processedPath, ctx.nowIso(), req.session.user.id, org.id]);
      return ctx.ok(res, { branding: adminOrganizationBranding(await ctx.get(ctx.db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [org.id]), org.id) });
    } catch (_) {
      await ctx.fs.promises.rm(originalPath, { force: true }).catch(() => {}); await ctx.fs.promises.rm(processedPath, { force: true }).catch(() => {});
      return ctx.fail(res, 500, 'BRANDING_BACKGROUND_PROCESSING_FAILED', 'Não foi possível processar o fundo da tela de login.');
    }
  }

  async function saveOrganizationLoginBackgroundConfig(req, res, org) {
    if (!await requireOwnOrganizationBranding(req, res, org)) return;
    const current = await ensureOrganizationBranding(org);
    const mode = String(req.body?.mode || current.login_background_mode || 'SOLID').toUpperCase();
    if (!['SOLID', 'IMAGE', 'IMAGE_GRADIENT'].includes(mode)) return ctx.fail(res, 400, 'INVALID_BACKGROUND_MODE', 'Modo de fundo inválido.');
    const direction = ['to right', 'to left', 'to bottom', 'to top', '45deg', '90deg', '135deg', '180deg'].includes(req.body?.direction) ? req.body.direction : (current.login_background_direction || 'to right');
    const overlayOpacity = Number(req.body?.overlay_opacity ?? current.login_background_overlay_opacity ?? 0.35);
    if (!Number.isFinite(overlayOpacity) || overlayOpacity < 0 || overlayOpacity > 1) return ctx.fail(res, 400, 'INVALID_BACKGROUND_OPACITY', 'A intensidade do degradê deve estar entre 0 e 1.');
    if (mode !== 'SOLID' && !ctx.organizationBrandingAssetPath(current.login_background_image_path, org.id)) return ctx.fail(res, 409, 'BACKGROUND_IMAGE_REQUIRED', 'Envie uma imagem antes de escolher este modo.');
    const color = safeStudioColor(req.body?.color, current.login_background_color || '#0A111E');
    const color2 = safeStudioColor(req.body?.color2, current.login_background_color2 || '#101114');
    const primary = safeStudioColor(req.body?.studio_primary_color, current.studio_primary_color || ctx.DEFAULT_STUDIO_PRIMARY);
    const loginCardMode = String(req.body?.login_card_mode || current.login_card_mode || 'TRANSPARENT').toUpperCase() === 'SOLID' ? 'SOLID' : 'TRANSPARENT';
    const loginCardColor = safeStudioColor(req.body?.login_card_color, current.login_card_color || '#E7EDF3');
    const logoColorValue = String(req.body?.logo_color_enabled || '').toLowerCase() === 'true' ? safeStudioColor(req.body?.logo_color, '#0B4A78') : null;
    const siteTitle = ctx.clean(req.body?.site_title, 80) || null;
    await ctx.run(ctx.db, `UPDATE organization_branding_settings SET login_background_mode=?,login_background_color=?,login_background_color2=?,login_background_direction=?,login_background_overlay_opacity=?,studio_primary_color=?,login_card_mode=?,login_card_color=?,logo_color=?,site_title=?,updated_at=?,updated_by_user_id=? WHERE organization_id=?`, [mode, color, color2, direction, overlayOpacity, primary, loginCardMode, loginCardColor, logoColorValue, siteTitle, ctx.nowIso(), req.session.user.id, org.id]);
    return ctx.ok(res, { branding: adminOrganizationBranding(await ctx.get(ctx.db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [org.id]), org.id) });
  }

  async function switchableOrganizationForBranding(req, orgId) {
    const rootId = req.session.user?.organizationRootId || req.session.user?.organizationId;
    if (!rootId) return null;
    return await ctx.get(ctx.db, `WITH RECURSIVE tree(id,name,type,status,parent_organization_id) AS (
      SELECT id,name,type,status,parent_organization_id FROM organizations WHERE id=?
      UNION ALL
      SELECT child.id,child.name,child.type,child.status,child.parent_organization_id
      FROM organizations child JOIN tree parent ON child.parent_organization_id=parent.id
    ) SELECT id,name,type,parent_organization_id FROM tree WHERE id=? AND status='ACTIVE'`, [rootId, orgId]);
  }

  async function composeDerivedIcon(source, backgroundColor) {
    const fill = backgroundColor || '#101114';
    const logo = await ctx.sharp(source).resize(360, 360, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    return ctx.sharp({ create: { width: 512, height: 512, channels: 4, background: backgroundColor || '#101114' } })
      .composite([{ input: logo, gravity: 'center' }])
      .flatten({ background: fill })
      .png().toBuffer();
  }

  async function writeDerivedFromLogo(base, dir, current, stamp) { const paths={}; if(current.icon_kind!=='CUSTOM'){paths.icon=ctx.path.join(dir,`${stamp}-icon.png`);await ctx.fs.promises.writeFile(paths.icon,await composeDerivedIcon(base,current.background_color));} if(current.tv_banner_kind!=='CUSTOM'){paths.banner=ctx.path.join(dir,`${stamp}-banner.png`);await ctx.sharp({create:{width:320,height:180,channels:4,background:current.background_color||'#101114'}}).composite([{input:await ctx.sharp(base).resize(260,140,{fit:'contain'}).png().toBuffer(),gravity:'center'}]).png().toFile(paths.banner);} if(current.splash_kind!=='CUSTOM'){paths.splash=ctx.path.join(dir,`${stamp}-splash.png`);await ctx.sharp({create:{width:1080,height:1920,channels:4,background:current.background_color||'#101114'}}).composite([{input:await ctx.sharp(base).resize(700,700,{fit:'contain'}).png().toBuffer(),gravity:'center'}]).png().toFile(paths.splash);} return paths; }

  async function regenerateColorDependentDerived(profile, organizationId, backgroundColor) {
    const base = ctx.whiteLabelAssetPath(profile?.logo_path, organizationId);
    if (!base || !ctx.fs.existsSync(base)) return {};
    const dir = ctx.path.dirname(base), stamp = `${Date.now()}-${ctx.crypto.randomUUID()}`, updates = {};
    if (profile.tv_banner_kind !== 'CUSTOM') {
      const output = ctx.path.join(dir, `${stamp}-banner.png`);
      await ctx.sharp({ create: { width: 320, height: 180, channels: 4, background: backgroundColor || '#101114' } })
        .composite([{ input: await ctx.sharp(base).resize(260, 140, { fit: 'contain' }).png().toBuffer(), gravity: 'center' }])
        .png().toFile(output);
      updates.tv_banner_path = output;
    }
    if (profile.icon_kind !== 'CUSTOM') {
      const output = ctx.path.join(dir, `${stamp}-icon.png`);
      await ctx.fs.promises.writeFile(output, await composeDerivedIcon(base, backgroundColor));
      updates.icon_path = output;
    }
    if (profile.splash_kind !== 'CUSTOM') {
      const output = ctx.path.join(dir, `${stamp}-splash.png`);
      await ctx.sharp({ create: { width: 1080, height: 1920, channels: 4, background: backgroundColor || '#101114' } })
        .composite([{ input: await ctx.sharp(base).resize(700, 700, { fit: 'contain' }).png().toBuffer(), gravity: 'center' }])
        .png().toFile(output);
      updates.splash_path = output;
    }
    return updates;
  }

  async function applyLogoSource(req,res,source){ const org=await ctx.whiteLabelOrganization(req,res); if(!org||res.headersSent)return; const profile=await ctx.get(ctx.db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id]); const base=source==='TRANSPARENT'?ctx.whiteLabelAssetPath(profile?.logo_transparent_path,org.id):ctx.whiteLabelAssetPath(profile?.logo_original_path||profile?.logo_path,org.id); if(!base)return ctx.fail(res,404,'LOGO_SOURCE_NOT_FOUND','Fonte da logo não encontrada.'); const dir=ctx.path.dirname(base),paths=await writeDerivedFromLogo(base,dir,profile,`${Date.now()}-${ctx.crypto.randomUUID()}`); const updates=['logo_path=?','logo_source=?','logo_original_path=COALESCE(logo_original_path,?)']; const params=[base,source,profile.logo_original_path||profile.logo_path]; if(paths.icon){updates.push('icon_path=?','icon_kind=CASE WHEN icon_kind=\'CUSTOM\' THEN icon_kind ELSE \'DERIVED\' END');params.push(paths.icon);} if(paths.banner){updates.push('tv_banner_path=?','tv_banner_kind=CASE WHEN tv_banner_kind=\'CUSTOM\' THEN tv_banner_kind ELSE \'DERIVED\' END');params.push(paths.banner);} if(paths.splash){updates.push('splash_path=?','splash_kind=CASE WHEN splash_kind=\'CUSTOM\' THEN splash_kind ELSE \'DERIVED\' END');params.push(paths.splash);} updates.push('updated_at=?');params.push(ctx.nowIso(),org.id); await ctx.run(ctx.db,`UPDATE white_label_profiles SET ${updates.join(',')} WHERE organization_id=?`,params); await ctx.audit(ctx.db,req.session.user.id,req.session.user.customerId,'WHITE_LABEL',org.id,source==='TRANSPARENT'?'WHITE_LABEL_LOGO_BACKGROUND_REMOVED':'WHITE_LABEL_LOGO_ORIGINAL_RESTORED',null,{organizationId:org.id}); return ctx.ok(res,{profile:await ctx.get(ctx.db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id])}); }

   async function analyzeTenantLogo(req, res) {
     const org = await ctx.whiteLabelOrganization(req, res); if (!org || res.headersSent) return;
     const profile = await ctx.get(ctx.db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
     const currentLogo = ctx.whiteLabelAssetPath(profile?.logo_path, org.id);
     const previousTransparent = profile?.logo_source === 'TRANSPARENT' && profile.logo_path === profile.logo_transparent_path;
     const original = ctx.whiteLabelAssetPath(previousTransparent ? profile.logo_original_path : profile?.logo_path, org.id);
     if (!original || !currentLogo) return ctx.fail(res, 404, 'LOGO_NOT_FOUND', 'Logo não encontrada.');
     const result = await transparentCandidate(await ctx.fs.promises.readFile(original), { preserveDarkForeground: true });
     const dir = ctx.path.dirname(original);
     if (result.status === 'REMOVABLE' && result.buffer) {
       const candidate = ctx.path.join(dir, `${Date.now()}-${ctx.crypto.randomUUID()}-logo-transparent.png`);
       await ctx.fs.promises.writeFile(candidate, result.buffer);
       await ctx.run(ctx.db, `UPDATE white_label_profiles SET logo_original_path=?,logo_transparent_path=?,logo_source='ORIGINAL',logo_transparency_status=?,logo_transparency_confidence=?,updated_at=? WHERE organization_id=?`, [original, candidate, result.status, result.confidence, ctx.nowIso(), org.id]);
     } else await ctx.run(ctx.db, `UPDATE white_label_profiles SET logo_original_path=?,logo_transparent_path=NULL,logo_source='ORIGINAL',logo_transparency_status=?,logo_transparency_confidence=?,updated_at=? WHERE organization_id=?`, [original, result.status, result.confidence, ctx.nowIso(), org.id]);
     return ctx.ok(res, { available: result.status === 'REMOVABLE', nativeAlpha: result.status === 'NATIVE', status: result.status, confidence: result.confidence, profile: await ctx.get(ctx.db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]) });
   }

  return { companyDirectoryAvatars, resolveLoginSession, studioBrandingRoot, studioBrandingActivePath, studioBrandingUrl, safeStudioColor, defaultStudioSystemPalette, studioSystemPalette, requestedStudioSystemPalette, studioBackgroundConfig, publicLoginTexts, loginTextColumns, saveLoginTexts, publicStudioBranding, adminStudioBranding, organizationBrandingRoot, organizationBrandingActivePath, organizationBrandingUrl, organizationAdminBrandingUrl, brandingSiteTitle, tintedBrandingImage, requestedFaviconSize, organizationBackgroundConfig, publicOrganizationBranding, adminOrganizationBranding, ensureOrganizationBranding, resolveOrganizationBranding, requireOwnOrganizationBranding, organizationBrandingInheritanceInfo, saveOrganizationBrandingInheritance, verifiedOrganizationBrandingForHostname, transparentCandidate, setStudioBrandingVariant, saveStudioLoginBackground, saveStudioLoginBackgroundConfig, setOrganizationBrandingVariant, saveOrganizationLoginBackground, saveOrganizationLoginBackgroundConfig, switchableOrganizationForBranding, composeDerivedIcon, writeDerivedFromLogo, regenerateColorDependentDerived, applyLogoSource, analyzeTenantLogo };
};

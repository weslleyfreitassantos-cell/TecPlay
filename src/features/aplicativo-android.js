// Aplicativo Android personalizado e builds.
// Funções que antes ficavam dentro de createApp. ctx dá acesso às demais variáveis e funções de createApp.
module.exports = function create(ctx) {
  const { reserveBuildCredit } = require('../shared/android-build-quota');
  async function serializeBuildCreation(callback) {
    const previous = ctx.buildCreationLock;
    let release;
    ctx.buildCreationLock = new Promise(resolve => { release = resolve; });
    await previous;
    try { return await callback(); } finally { release(); }
  }

  function publicBuildErrorSummary(value) {
    const message = ctx.clean(value, 300);
    if (/duplicate resources?|duplicate android resource/i.test(message)) return 'Falha ao gerar o APK por conflito em um recurso Android.';
    if (/path|[A-Za-z]:\\|node_modules|gradlew/i.test(message)) return 'Falha ao compilar o APK. Consulte o log técnico.';
    return message || null;
  }

  function whiteLabelBuildSnapshot(org, profile, userId) {
    return {
      organization_id: org.id,
      white_label_profile_id: profile.id,
      display_name: profile.display_name,
      slug: profile.slug,
      application_id: profile.application_id,
      version_name: profile.version_name,
      version_code: Number(profile.version_code),
      primary_color: profile.primary_color,
      background_color: profile.background_color,
      logo_path: profile.logo_path,
      logo_source: profile.logo_kind,
      icon_path: profile.icon_path,
      icon_source: profile.icon_kind,
      tv_banner_path: profile.tv_banner_path,
      tv_banner_source: profile.tv_banner_kind,
      splash_path: profile.splash_path,
      splash_source: profile.splash_kind,
      core_version: '0.1.0',
      created_by_user_id: userId
    };
  }

  function buildMatchesProfile(job, org, profile) {
    if (job.organization_id !== org.id || job.status !== 'SUCCESS') return false;
    let snapshot;
    try { snapshot = JSON.parse(job.snapshot_json || '{}'); } catch (_) { return false; }
    const current = whiteLabelBuildSnapshot(org, profile, null);
    return ctx.buildSnapshotKeys.every(key => String(snapshot[key] ?? '') === String(current[key] ?? ''));
  }

  async function whiteLabelOrganization(req, res) {
    if (req.whiteLabelOrganization) {
      await ensureWhiteLabelProfile(req.whiteLabelOrganization);
      return req.whiteLabelOrganization;
    }
    if (!req.session.user || req.session.user.role !== 'SUPER_ADMIN') return ctx.fail(res, 403, 'FORBIDDEN', 'Somente Super Admin pode administrar White Label.');
    const requestedId = ctx.clean(req.params.orgId, 100);
    const org = await ctx.get(ctx.db, 'SELECT * FROM organizations WHERE id=? OR id=?', [requestedId, requestedId.startsWith('customer-') ? requestedId : `customer-${requestedId}`]);
    if (!org) return ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    await ensureWhiteLabelProfile(org);
    return org;
  }

  async function ensureWhiteLabelProfile(org) {
    const existing = await ctx.get(ctx.db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
    if (existing) return existing;
    const slug = ctx.slugify(org.name);
    const rawSegment = slug.replace(/-/g, '') || 'cliente';
    const segment = /^[a-z]/.test(rawSegment) ? rawSegment : `client${rawSegment}`;
    const baseApplicationId = `br.com.tecplay.${segment}`;
    const stamp = ctx.nowIso();
    for (let suffix = 0; suffix < 1000; suffix += 1) {
      const applicationId = suffix ? `${baseApplicationId}.v${suffix + 1}` : baseApplicationId;
      if (await ctx.get(ctx.db, 'SELECT id FROM white_label_profiles WHERE application_id=?', [applicationId])) continue;
      try {
        await ctx.run(ctx.db, `INSERT INTO white_label_profiles
          (id,organization_id,display_name,slug,application_id,created_at,updated_at)
          VALUES(?,?,?,?,?,?,?)`, [ctx.id(), org.id, org.name, slug, applicationId, stamp, stamp]);
        return await ctx.get(ctx.db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
      } catch (error) {
        const concurrent = await ctx.get(ctx.db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
        if (concurrent) return concurrent;
        if (!/UNIQUE|constraint/i.test(error.message || '')) throw error;
      }
    }
    throw new Error('Não foi possível reservar um Application ID único para a empresa.');
  }

   async function updateTenantWhiteLabel(req, res) {
     const org = await whiteLabelOrganization(req, res); if (!org || res.headersSent) return;
     const body = req.body || {}, current = await ensureWhiteLabelProfile(org);
     const profile = {
       displayName: ctx.clean(body.display_name || body.displayName || current.display_name || org.name, 120),
       slug: ctx.slugify(body.slug || current.slug || org.name),
       applicationId: ctx.clean(body.application_id || body.applicationId || current.application_id, 160),
       primaryColor: ctx.clean(body.primary_color || current.primary_color || '#E31B23', 20),
       backgroundColor: ctx.clean(body.background_color || current.background_color || '#101114', 20),
       versionName: ctx.clean(body.version_name || current.version_name || '1.0.0', 30),
       versionCode: Number(body.version_code || current.version_code || 1)
     };
     if (!ctx.validApplicationId(profile.applicationId)) return ctx.fail(res, 400, 'INVALID_APPLICATION_ID', 'Application ID inválido.');
     if (current.application_id_locked_at && current.application_id !== profile.applicationId) return ctx.fail(res, 409, 'APPLICATION_ID_LOCKED', 'Application ID já está bloqueado.');
     if (!Number.isInteger(profile.versionCode) || profile.versionCode < 1) return ctx.fail(res, 400, 'INVALID_VERSION_CODE', 'Version code inválido.');
     const duplicate = await ctx.get(ctx.db, 'SELECT organization_id FROM white_label_profiles WHERE application_id=? AND organization_id<>?', [profile.applicationId, org.id]);
     if (duplicate) return ctx.fail(res, 409, 'APPLICATION_ID_TAKEN', 'Application ID já está em uso por outra empresa.');
     try {
       const stamp = ctx.nowIso();
       const colorsChanged = current.primary_color !== profile.primaryColor || current.background_color !== profile.backgroundColor;
       await ctx.run(ctx.db, `UPDATE white_label_profiles SET display_name=?,slug=?,application_id=?,primary_color=?,background_color=?,version_name=?,version_code=?,updated_at=? WHERE organization_id=?`, [profile.displayName, profile.slug, profile.applicationId, profile.primaryColor, profile.backgroundColor, profile.versionName, profile.versionCode, stamp, org.id]);
       let saved = await ctx.get(ctx.db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
       if (colorsChanged) {
         const derived = await ctx.regenerateColorDependentDerived(saved, org.id, profile.backgroundColor);
         const updates = [], params = [];
         if (derived.icon_path) { updates.push('icon_path=?'); params.push(derived.icon_path); }
         if (derived.tv_banner_path) { updates.push('tv_banner_path=?'); params.push(derived.tv_banner_path); }
         if (derived.splash_path) { updates.push('splash_path=?'); params.push(derived.splash_path); }
         if (updates.length) { updates.push('updated_at=?'); params.push(ctx.nowIso(), org.id); await ctx.run(ctx.db, `UPDATE white_label_profiles SET ${updates.join(',')} WHERE organization_id=?`, params); saved = await ctx.get(ctx.db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]); }
       }
       await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'WHITE_LABEL', org.id, 'WHITE_LABEL_UPDATED', null, { organizationId: org.id, colorsChanged });
       return ctx.ok(res, { profile: saved });
     } catch (_) { return ctx.fail(res, 409, 'WHITE_LABEL_SAVE_FAILED', 'Não foi possível salvar o perfil White Label.'); }
   }

   async function restoreTenantWhiteLabel(req, res) {
     const org = await whiteLabelOrganization(req, res); if (!org || res.headersSent) return;
     const current = await ensureWhiteLabelProfile(org);
     if (current.application_id_locked_at) return ctx.fail(res, 409, 'APPLICATION_ID_LOCKED', 'Application ID já está bloqueado.');
     const stamp = ctx.nowIso();
     await ctx.run(ctx.db, `UPDATE white_label_profiles SET display_name=?,slug=?,primary_color=?,background_color=?,version_name=?,version_code=?,logo_path=NULL,icon_path=NULL,tv_banner_path=NULL,splash_path=NULL,logo_kind='DEFAULT',icon_kind='DEFAULT',tv_banner_kind='DEFAULT',splash_kind='DEFAULT',updated_at=? WHERE organization_id=?`, ['Aplicativo', 'tec-play', '#E31B23', '#101114', '1.0.0', 1, stamp, org.id]);
     await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'WHITE_LABEL', org.id, 'WHITE_LABEL_RESTORED_DEFAULT', null, { organizationId: org.id });
     return ctx.ok(res, { profile: await ctx.get(ctx.db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]) });
   }

  async function queueTenantAndroidBuild(req, res) {
    const org = req.whiteLabelOrganization;
    if (org.type !== 'CUSTOMER' || org.parent_organization_id) return ctx.fail(res, 403, 'APP_MANAGED_BY_PARENT', 'O aplicativo é gerenciado pela empresa principal.');
    let profile = await ctx.get(ctx.db, 'SELECT * FROM white_label_profiles WHERE organization_id = ?', [org.id]);
    if (!profile) return ctx.fail(res, 409, 'WHITE_LABEL_REQUIRED', 'Salve o perfil White Label antes de gerar o APK.');
    let versionCode = Number(profile.version_code);
    const applicationId = ctx.clean(profile.application_id, 160);
    if (!Number.isInteger(versionCode) || versionCode < 1) return ctx.fail(res, 400, 'INVALID_VERSION_CODE', 'Version code inválido.');
    if (!ctx.validApplicationId(applicationId)) return ctx.fail(res, 400, 'INVALID_APPLICATION_ID', 'Application ID inválido.');
    try {
      const job = await serializeBuildCreation(() => ctx.withTransaction(ctx.db, async () => {
        profile = await ctx.get(ctx.db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
        versionCode = Number(profile.version_code);
        if (profile.application_id !== applicationId) throw Object.assign(new Error('A configuração mudou. Recarregue antes de gerar.'), { statusCode: 409, code: 'PROFILE_CHANGED' });
        const regenerate = req.body?.regenerate === true;
        const active = await ctx.get(ctx.db, "SELECT id FROM android_build_jobs WHERE application_id=? AND version_code=? AND status IN ('QUEUED','BUILDING')", [applicationId, versionCode]);
        if (active) throw Object.assign(new Error('Já existe um build em andamento para este applicationId e versionCode.'), { statusCode: 409, code: 'BUILD_ALREADY_IN_PROGRESS' });
        const completed = await ctx.all(ctx.db, "SELECT * FROM android_build_jobs WHERE organization_id=? AND application_id=? AND version_code=? AND status='SUCCESS' ORDER BY created_at DESC", [org.id, applicationId, versionCode]);
        if (!regenerate && completed.some(job => buildMatchesProfile(job, org, profile))) throw Object.assign(new Error('Já existe uma versão SUCCESS para esta configuração.'), { statusCode: 409, code: 'BUILD_ALREADY_EXISTS' });
        if (completed.length) {
          const latest = await ctx.get(ctx.db, 'SELECT MAX(version_code) AS max_code FROM android_build_jobs WHERE organization_id=? AND application_id=?', [org.id, applicationId]);
          versionCode = Math.max(versionCode, Number(latest?.max_code) || 0) + 1;
          const parts = String(profile.version_name || '').match(/^(.*?)(\d+)$/);
          const versionName = parts ? parts[1] + (Number(parts[2]) + 1) : String(versionCode);
          await ctx.run(ctx.db, 'UPDATE white_label_profiles SET version_name=?,version_code=?,updated_at=? WHERE id=?', [versionName, versionCode, ctx.nowIso(), profile.id]);
          profile = { ...profile, version_name: versionName, version_code: versionCode };
        }
        const reserved = req.session.user.role === 'SUPER_ADMIN' ? null : await reserveBuildCredit(ctx.db, org.id);
        const snapshot = whiteLabelBuildSnapshot(org, profile, req.session.user.id), jobId = ctx.id(), createdAt = ctx.nowIso();
        await ctx.run(ctx.db, `INSERT INTO android_build_jobs(id,organization_id,white_label_profile_id,status,application_id,display_name,version_name,version_code,core_version,snapshot_json,created_by_user_id,created_at,build_credit_reserved,build_credit_revision) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [jobId, org.id, profile.id, 'QUEUED', applicationId, profile.display_name, profile.version_name, versionCode, '0.1.0', JSON.stringify(snapshot), req.session.user.id, createdAt, reserved === null ? 0 : 1, reserved]);
        await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'ANDROID_BUILD', org.id, 'ANDROID_BUILD_QUEUED', null, { jobId, applicationId, versionName: profile.version_name, versionCode });
        return ctx.get(ctx.db, 'SELECT * FROM android_build_jobs WHERE id=?', [jobId]);
      }));
      if (ctx.app.locals.buildWorker) ctx.app.locals.buildWorker.pump();
      return ctx.ok(res, { job });
    } catch (error) {
      if (error.statusCode) return ctx.fail(res, error.statusCode, error.code, error.message);
      return ctx.fail(res, 500, 'BUILD_CREATE_FAILED', 'Não foi possível criar a versão do aplicativo.');
    }
  }

  return { serializeBuildCreation, publicBuildErrorSummary, whiteLabelBuildSnapshot, buildMatchesProfile, whiteLabelOrganization, ensureWhiteLabelProfile, updateTenantWhiteLabel, restoreTenantWhiteLabel, queueTenantAndroidBuild };
};

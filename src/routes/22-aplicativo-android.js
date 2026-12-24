// Rotas: aplicativo android (7 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  const { latestPublishedApk } = require('../features/installed-app');
  const artifactRoot = ctx.path.join(ctx.__dirname, '..', 'artifacts', 'android');
  async function installApp(req, res, download, admin) {
    const org = admin ? await ctx.whiteLabelOrganization(req, res) : req.whiteLabelOrganization;
    if (!org || res.headersSent) return;
    const result = await latestPublishedApk(ctx.db, ctx.get, org, artifactRoot);
    if (download) {
      if (!result) return ctx.fail(res, 404, 'ARTIFACT_NOT_AVAILABLE', 'APK não disponível.');
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'ANDROID_BUILD', result.job.organization_id, 'ANDROID_APK_DOWNLOADED', null, { jobId: result.job.id, requestedOrganizationId: org.id });
      res.set('Cache-Control', 'private, no-store');
      return res.download(result.artifact, result.job.artifact_filename, { dotfiles: 'allow' });
    }
    return ctx.ok(res, { build: result ? { version_name: result.job.version_name, version_code: result.job.version_code, inherited: result.inherited } : null });
  }
  for (const download of [false, true]) {
    const suffix = download ? '/download' : '';
    ctx.app.get('/api/studio/install-app/android' + suffix, ctx.requireTenantOrganizationAdmin, (req, res) => installApp(req, res, download, false));
    ctx.app.get('/api/admin/organizations/:orgId/install-app/android' + suffix, ctx.requireRole('SUPER_ADMIN'), (req, res) => installApp(req, res, download, true));
  }

  ctx.app.get('/api/studio/android-builds', ctx.requireTenantOrganizationAdmin, async (req, res) => {
    const org = req.whiteLabelOrganization, profile = await ctx.get(ctx.db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
    const builds = await ctx.all(ctx.db, 'SELECT * FROM android_build_jobs WHERE organization_id=? ORDER BY created_at DESC', [org.id]);
    return ctx.ok(res, { builds: builds.map(job => ({ ...job, is_current: ctx.buildMatchesProfile(job, org, profile), error_summary: ctx.publicBuildErrorSummary(job.error_summary) })) });
  });
  ctx.app.post('/api/studio/android-builds', ctx.requireTenantOrganizationAdmin, ctx.queueTenantAndroidBuild);
  ctx.app.delete('/api/studio/android-builds/:buildId', ctx.requireTenantOrganizationAdmin, async (req, res) => {
    const org = req.whiteLabelOrganization;
    const job = await ctx.get(ctx.db, 'SELECT * FROM android_build_jobs WHERE id=? AND organization_id=?', [ctx.clean(req.params.buildId, 100), org.id]);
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
  ctx.app.get('/api/studio/android-builds/:id', ctx.requireTenantOrganizationAdmin, async (req, res) => {
    const job = await ctx.get(ctx.db, 'SELECT * FROM android_build_jobs WHERE id=? AND organization_id=?', [ctx.clean(req.params.id, 100), req.whiteLabelOrganization.id]);
    if (!job) return ctx.fail(res, 404, 'BUILD_NOT_FOUND', 'Build não encontrado.');
    return ctx.ok(res, { job: { ...job, error_summary: ctx.publicBuildErrorSummary(job.error_summary) } });
  });
  ctx.app.get('/api/studio/android-builds/:id/download', ctx.requireTenantOrganizationAdmin, async (req, res) => {
    const job = await ctx.get(ctx.db, 'SELECT * FROM android_build_jobs WHERE id=? AND organization_id=?', [ctx.clean(req.params.id, 100), req.whiteLabelOrganization.id]);
    if (!job || job.status !== 'SUCCESS' || !job.artifact_path) return ctx.fail(res, 404, 'ARTIFACT_NOT_AVAILABLE', 'APK não disponível.');
    const base = ctx.path.resolve(ctx.path.join(ctx.__dirname, '..', 'artifacts', 'android')), artifact = ctx.path.resolve(job.artifact_path);
    if (!artifact.startsWith(base + ctx.path.sep) || !ctx.fs.existsSync(artifact)) return ctx.fail(res, 404, 'ARTIFACT_NOT_AVAILABLE', 'APK não disponível.');
    await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'ANDROID_BUILD', job.organization_id, 'ANDROID_APK_DOWNLOADED', null, { jobId: job.id });
    return res.download(artifact, job.artifact_filename, { dotfiles: 'allow' });
  });
  ctx.app.get('/api/admin/android-builds/:id', ctx.requireRole('SUPER_ADMIN'), async (req,res)=>{const job=await ctx.get(ctx.db,'SELECT * FROM android_build_jobs WHERE id=?',[ctx.clean(req.params.id,100)]);if(!job)return ctx.fail(res,404,'BUILD_NOT_FOUND','Build não encontrado.');return ctx.ok(res,{job:{...job,error_summary:ctx.publicBuildErrorSummary(job.error_summary)}});});
  ctx.app.get('/api/admin/android-builds/:id/download', ctx.requireRole('SUPER_ADMIN'), async(req,res)=>{const job=await ctx.get(ctx.db,'SELECT * FROM android_build_jobs WHERE id=?',[ctx.clean(req.params.id,100)]);if(!job||job.status!=='SUCCESS'||!job.artifact_path)return ctx.fail(res,404,'ARTIFACT_NOT_AVAILABLE','APK não disponível.');const base=ctx.path.resolve(ctx.path.join(ctx.__dirname,'..','artifacts','android'));const artifact=ctx.path.resolve(job.artifact_path);if(!artifact.startsWith(base+ctx.path.sep)||!ctx.fs.existsSync(artifact))return ctx.fail(res,404,'ARTIFACT_NOT_AVAILABLE','APK não disponível.');await ctx.audit(ctx.db,req.session.user.id,req.session.user.customerId,'ANDROID_BUILD',job.organization_id,'ANDROID_APK_DOWNLOADED',null,{jobId:job.id});return res.download(artifact,job.artifact_filename,{dotfiles:'allow'});});
};

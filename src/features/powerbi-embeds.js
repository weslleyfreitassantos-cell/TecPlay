// Relatórios do Power BI exibidos dentro do TecPlay: a empresa cadastra o link de incorporação e a equipe vê o relatório na tela.
// O TecPlay só guarda o endereço; o acesso aos dados continua sendo controlado pelo próprio Power BI (publicação na web
// ou incorporação segura com a conta Microsoft de quem assiste). Segue o contrato de src/features/*.js.
module.exports = function create(ctx) {
  const MAX_REPORTS = 30;
  // Domínios oficiais onde o Power BI/Fabric publica relatórios. Qualquer outro endereço é recusado.
  const ALLOWED_HOSTS = [/^app\.powerbi\.com$/, /^app\.powerbigov\.us$/, /^app\.powerbi\.cn$/, /^app\.fabric\.microsoft\.com$/, /^[a-z0-9-]+\.analysis\.windows\.net$/];

  function fail(statusCode, code, message) { return Object.assign(new Error(message), { statusCode, code }); }

  // Aceita o link puro ou o código <iframe ...> que o Power BI entrega em "Arquivo > Incorporar relatório".
  function extractUrl(raw) {
    const text = String(raw || '').trim();
    const fromIframe = /<iframe[^>]*\ssrc\s*=\s*["']([^"']+)["']/i.exec(text);
    return (fromIframe ? fromIframe[1] : text).replace(/&amp;/g, '&').trim();
  }

  // Só links de "Publicar na Web" (/view) e "Incorporar" (/reportEmbed, /rdlEmbed, /dashboardEmbed) podem ser exibidos
  // dentro de outro site. Os demais abrem apenas em nova aba, porque o Power BI proíbe colocá-los em quadro.
  function classifyUrl(parsed) {
    const first = parsed.pathname.split('/').filter(Boolean)[0] || '';
    const embeddable = ['view', 'reportembed', 'rdlembed', 'dashboardembed'].includes(first.toLowerCase());
    return { embeddable, kind: first.toLowerCase() === 'view' ? 'PUBLIC_WEB' : embeddable ? 'SECURE_EMBED' : 'LINK_ONLY' };
  }

  function normalizeReportUrl(raw) {
    let parsed;
    try { parsed = new URL(extractUrl(raw)); } catch (_) { throw fail(400, 'POWERBI_URL_INVALID', 'Cole um link válido do Power BI (https://app.powerbi.com/...).'); }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw fail(400, 'POWERBI_URL_INVALID', 'Use um link https do Power BI, sem usuário e senha.');
    if (!ALLOWED_HOSTS.some((re) => re.test(parsed.hostname.toLowerCase()))) throw fail(400, 'POWERBI_HOST_NOT_ALLOWED', 'O endereço precisa ser do Power BI (app.powerbi.com ou app.fabric.microsoft.com).');
    parsed.hash = '';
    const url = parsed.toString();
    if (url.length > 2000) throw fail(400, 'POWERBI_URL_INVALID', 'O link é longo demais.');
    return { url, ...classifyUrl(parsed) };
  }

  function canManage(user) {
    if (!user || user.commercialProfile) return false;
    if (user.role === 'SUPER_ADMIN') return true;
    return (user.organizationRole || (user.role === 'TENANT_ADMIN' ? 'ADMIN' : null)) === 'ADMIN';
  }
  function canView(user) { return Boolean(user) && !user.commercialProfile; }

  function mirrorResourceId(reportId) { return `pbi-res-${reportId}`; }

  function publicRow(row) {
    let info = { embeddable: false, kind: 'LINK_ONLY' };
    try { info = classifyUrl(new URL(row.url)); } catch (_) { /* linha antiga com link inválido */ }
    return {
      id: row.id,
      name: row.name,
      url: row.url,
      description: row.description || '',
      sort_order: Number(row.sort_order || 0),
      embeddable: info.embeddable,
      kind: info.kind,
      playlist_count: Number(row.playlist_count || 0),
      attached: Boolean(Number(row.attached || 0)),
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }

  async function syncModuleMirror(orgId, report, stamp) {
    const resId = mirrorResourceId(report.id);
    let info = { embeddable: false, kind: 'LINK_ONLY' };
    try { info = classifyUrl(new URL(report.url)); } catch (_) {}
    const cfg = JSON.stringify({ provider: 'POWERBI', reportId: report.id, kind: info.kind, embeddable: info.embeddable });
    const existingRes = await ctx.get(ctx.db, 'SELECT id FROM techplay_module_resources WHERE id=?', [resId]);
    if (existingRes) {
      await ctx.run(ctx.db, 'UPDATE techplay_module_resources SET name=?, url=?, config_json=?, status=\'ACTIVE\', updated_at=? WHERE id=? AND organization_id=?', [report.name, report.url, cfg, stamp, resId, orgId]);
      const linked = await ctx.all(ctx.db, 'SELECT DISTINCT playlist_id FROM playlist_techplay_module_resources WHERE resource_id=? AND organization_id=?', [resId, orgId]);
      for (const row of linked) {
        await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1, updated_at=? WHERE id=? AND organization_id=?', [stamp, row.playlist_id, orgId]);
      }
    } else {
      await ctx.run(ctx.db, 'INSERT INTO techplay_module_resources(id,organization_id,module_key,resource_type,name,url,identifier,config_json,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', [resId, orgId, 'powerbi', 'dashboard', report.name, report.url, report.id, cfg, 'ACTIVE', stamp, stamp]);
    }
    return resId;
  }

  async function listReports(req, res, orgId) {
    if (!canView(req.session.user)) return ctx.fail(res, 403, 'POWERBI_FORBIDDEN', 'Perfis externos não têm acesso aos relatórios do Power BI.');
    const playlistId = ctx.clean(req.query.playlistId, 100);
    const rows = await ctx.all(ctx.db, `SELECT r.*,
      (SELECT COUNT(*) FROM playlist_techplay_module_resources pmr WHERE pmr.resource_id=('pbi-res-' || r.id) AND pmr.organization_id=r.organization_id) AS playlist_count,
      EXISTS (SELECT 1 FROM playlist_techplay_module_resources pmr2 WHERE pmr2.resource_id=('pbi-res-' || r.id) AND pmr2.organization_id=r.organization_id AND pmr2.playlist_id=?) AS attached
      FROM external_bi_reports r WHERE r.organization_id=? ORDER BY r.sort_order, r.name COLLATE NOCASE`, [playlistId || '', orgId]);
    return ctx.ok(res, { reports: rows.map(publicRow), can_manage: canManage(req.session.user), limit: MAX_REPORTS });
  }

  async function saveReport(req, res, orgId, reportId = null) {
    const user = req.session.user;
    if (!canManage(user)) return ctx.fail(res, 403, 'POWERBI_ADMIN_REQUIRED', 'Somente o administrador da empresa cadastra relatórios do Power BI.');
    const body = req.body || {};
    const existing = reportId ? await ctx.get(ctx.db, 'SELECT * FROM external_bi_reports WHERE id=? AND organization_id=?', [reportId, orgId]) : null;
    if (reportId && !existing) return ctx.fail(res, 404, 'POWERBI_REPORT_NOT_FOUND', 'Relatório não encontrado.');
    const name = body.name !== undefined ? ctx.clean(body.name, 120) : existing?.name;
    if (!name) return ctx.fail(res, 400, 'POWERBI_NAME_REQUIRED', 'Informe o nome do relatório.');
    const url = body.url !== undefined || !existing ? normalizeReportUrl(body.url).url : existing.url;
    const description = body.description !== undefined ? (ctx.clean(body.description, 300) || null) : existing?.description || null;
    const stamp = ctx.nowIso();
    if (!existing) {
      const count = await ctx.get(ctx.db, 'SELECT COUNT(*) AS c FROM external_bi_reports WHERE organization_id=?', [orgId]);
      if (Number(count?.c || 0) >= MAX_REPORTS) return ctx.fail(res, 409, 'POWERBI_LIMIT_REACHED', `Limite de ${MAX_REPORTS} relatórios por empresa.`);
      const last = await ctx.get(ctx.db, 'SELECT COALESCE(MAX(sort_order), 0) AS m FROM external_bi_reports WHERE organization_id=?', [orgId]);
      const id = ctx.id();
      await ctx.run(ctx.db, 'INSERT INTO external_bi_reports(id,organization_id,provider,name,url,description,sort_order,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', [id, orgId, 'POWERBI', name, url, description, Number(last?.m || 0) + 1, user.id, stamp, stamp]);
      await syncModuleMirror(orgId, { id, name, url }, stamp);
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'POWERBI_REPORT_ADDED', null, { organizationId: orgId, reportId: id, name });
      return ctx.ok(res, { report: publicRow(await ctx.get(ctx.db, 'SELECT * FROM external_bi_reports WHERE id=?', [id])) });
    }
    await ctx.run(ctx.db, 'UPDATE external_bi_reports SET name=?, url=?, description=?, updated_at=? WHERE id=? AND organization_id=?', [name, url, description, stamp, reportId, orgId]);
    await syncModuleMirror(orgId, { id: reportId, name, url }, stamp);
    await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'POWERBI_REPORT_UPDATED', null, { organizationId: orgId, reportId, name });
    return ctx.ok(res, { report: publicRow(await ctx.get(ctx.db, 'SELECT * FROM external_bi_reports WHERE id=?', [reportId])) });
  }

  async function deleteReport(req, res, orgId, reportId) {
    const user = req.session.user;
    if (!canManage(user)) return ctx.fail(res, 403, 'POWERBI_ADMIN_REQUIRED', 'Somente o administrador da empresa remove relatórios do Power BI.');
    const existing = await ctx.get(ctx.db, 'SELECT id, name FROM external_bi_reports WHERE id=? AND organization_id=?', [reportId, orgId]);
    if (!existing) return ctx.fail(res, 404, 'POWERBI_REPORT_NOT_FOUND', 'Relatório não encontrado.');
    const resId = mirrorResourceId(reportId);
    const stamp = ctx.nowIso();
    const linked = await ctx.all(ctx.db, 'SELECT DISTINCT playlist_id FROM playlist_techplay_module_resources WHERE resource_id=? AND organization_id=?', [resId, orgId]);
    await ctx.run(ctx.db, 'DELETE FROM playlist_techplay_module_resources WHERE resource_id=? AND organization_id=?', [resId, orgId]);
    await ctx.run(ctx.db, 'DELETE FROM techplay_module_resources WHERE id=? AND organization_id=?', [resId, orgId]);
    for (const row of linked) {
      await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1, updated_at=? WHERE id=? AND organization_id=?', [stamp, row.playlist_id, orgId]);
    }
    await ctx.run(ctx.db, 'DELETE FROM external_bi_reports WHERE id=? AND organization_id=?', [reportId, orgId]);
    await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'POWERBI_REPORT_REMOVED', null, { organizationId: orgId, reportId, name: existing.name });
    return ctx.ok(res, { removed: true, id: reportId });
  }

  async function attachReportToPlaylist(req, res, orgId, reportId) {
    if (!canView(req.session.user)) return ctx.fail(res, 403, 'POWERBI_FORBIDDEN', 'Sem permissão para vincular campanha Power BI.');
    const report = await ctx.get(ctx.db, 'SELECT * FROM external_bi_reports WHERE id=? AND organization_id=?', [reportId, orgId]);
    if (!report) return ctx.fail(res, 404, 'POWERBI_REPORT_NOT_FOUND', 'Relatório não encontrado.');
    const playlistId = ctx.clean(req.body?.playlistId, 100);
    if (!playlistId) return ctx.fail(res, 400, 'PLAYLIST_REQUIRED', 'Selecione uma playlist.');
    const playlist = await ctx.get(ctx.db, 'SELECT id, name FROM playlists WHERE id=? AND organization_id=?', [playlistId, orgId]);
    if (!playlist) return ctx.fail(res, 404, 'PLAYLIST_NOT_FOUND', 'Playlist não encontrada.');
    const durationSeconds = Math.max(5, Math.min(3600, Math.round(Number(req.body?.durationSeconds || 30) || 30)));
    const stamp = ctx.nowIso();
    const resId = await syncModuleMirror(orgId, report, stamp);
    const existingLink = await ctx.get(ctx.db, 'SELECT id FROM playlist_techplay_module_resources WHERE playlist_id=? AND resource_id=? AND organization_id=?', [playlistId, resId, orgId]);
    if (existingLink) {
      await ctx.run(ctx.db, 'UPDATE playlist_techplay_module_resources SET duration_seconds=?, updated_at=? WHERE id=?', [durationSeconds, stamp, existingLink.id]);
    } else {
      const lastSort = await ctx.get(ctx.db, 'SELECT COALESCE(MAX(sort_order), 0) AS m FROM playlist_techplay_module_resources WHERE playlist_id=?', [playlistId]);
      await ctx.run(ctx.db, 'INSERT INTO playlist_techplay_module_resources(id,playlist_id,organization_id,resource_id,sort_order,duration_seconds,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)', [ctx.id(), playlistId, orgId, resId, Number(lastSort?.m || 0) + 1, durationSeconds, stamp, stamp]);
    }
    await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1, updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
    return ctx.ok(res, { attached: true, report_id: reportId, resource_id: resId, playlist_id: playlistId, duration_seconds: durationSeconds });
  }

  async function detachReportFromPlaylist(req, res, orgId, reportId, playlistId) {
    if (!canView(req.session.user)) return ctx.fail(res, 403, 'POWERBI_FORBIDDEN', 'Sem permissão para remover campanha Power BI.');
    const resId = mirrorResourceId(reportId);
    const stamp = ctx.nowIso();
    await ctx.run(ctx.db, 'DELETE FROM playlist_techplay_module_resources WHERE playlist_id=? AND resource_id=? AND organization_id=?', [playlistId, resId, orgId]);
    await ctx.run(ctx.db, 'UPDATE playlists SET version=version+1, updated_at=? WHERE id=? AND organization_id=?', [stamp, playlistId, orgId]);
    return ctx.ok(res, { detached: true, report_id: reportId, playlist_id: playlistId });
  }

  return { listReports, saveReport, deleteReport, attachReportToPlaylist, detachReportFromPlaylist, normalizeReportUrl };
};

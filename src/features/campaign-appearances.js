// Aparências por campanha: a "máscara" visual (cores, fonte, modelo, posições) de um tipo de campanha, salva pela empresa
// e reaplicada em novas campanhas do mesmo tipo (Previsão do tempo, Notícias). Aplicar = copiar os campos visuais para
// a campanha, então a renderização existente (painel e TV) continua lendo os mesmos campos. Contrato de src/features/*.js.
module.exports = function create(ctx) {
  const TYPES = ['weather', 'news'];
  const MAX_PER_ORG = 60;
  const COLOR_KEYS = ['accentColor', 'textColor', 'titleColor', 'sourceColor'];
  const FONTS = ['Arial', 'Roboto', 'Georgia', 'Trebuchet MS', 'Verdana'];

  function fail(statusCode, code, message) { return Object.assign(new Error(message), { statusCode, code }); }
  function canManage(user) {
    if (!user || user.commercialProfile) return false;
    if (user.role === 'SUPER_ADMIN') return true;
    return ['ADMIN', 'EDITOR'].includes(user.organizationRole || (user.role === 'TENANT_ADMIN' ? 'ADMIN' : ''));
  }
  function canView(user) { return Boolean(user) && !user.commercialProfile; }

  // Só campos visuais passam; nunca dados da campanha (cidade, fonte RSS, textos).
  function normalizeLook(type, value) {
    const input = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const out = {};
    for (const key of COLOR_KEYS) {
      const v = String(input[key] ?? '').trim();
      if (!v) continue;
      if (!/^#[0-9a-fA-F]{6}$/.test(v)) throw fail(400, 'APPEARANCE_COLOR_INVALID', 'Use cores no formato #RRGGBB.');
      out[key] = v.toUpperCase();
    }
    if (input.fontFamily !== undefined && String(input.fontFamily).trim()) {
      const font = String(input.fontFamily).trim();
      if (!FONTS.includes(font)) throw fail(400, 'APPEARANCE_FONT_INVALID', 'Fonte não disponível.');
      out.fontFamily = font;
    }
    if (input.fontSize !== undefined && input.fontSize !== '') {
      const size = Math.round(Number(input.fontSize));
      if (!Number.isFinite(size)) throw fail(400, 'APPEARANCE_SIZE_INVALID', 'Tamanho de letra inválido.');
      out.fontSize = Math.max(14, Math.min(96, size));
    }
    if (input.templateKey) out.templateKey = ctx.clean(input.templateKey, 60);
    if (type === 'weather') {
      if (input.iconStyle) out.iconStyle = ['symbols', 'minimal'].includes(input.iconStyle) ? input.iconStyle : 'symbols';
      if (input.layout && typeof input.layout === 'object') {
        const layout = {};
        for (const [part, pos] of Object.entries(input.layout).slice(0, 12)) {
          if (!/^[a-zA-Z]{1,24}$/.test(part) || !pos || typeof pos !== 'object') continue;
          const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number(n) || 0));
          layout[part] = { x: clamp(pos.x, 0, 100), y: clamp(pos.y, 0, 100), ...(pos.scale !== undefined ? { scale: clamp(pos.scale, 0.35, 2.5) } : {}) };
        }
        if (Object.keys(layout).length) out.layout = layout;
      }
    }
    return out;
  }

  function publicRow(row) {
    let look = {};
    try { look = JSON.parse(row.config_json || '{}'); } catch (_) { look = {}; }
    return { id: row.id, campaign_type: row.campaign_type, name: row.name, look, created_at: row.created_at, updated_at: row.updated_at };
  }

  async function list(req, res, orgId) {
    if (!canView(req.session.user)) return ctx.fail(res, 403, 'APPEARANCE_FORBIDDEN', 'Perfis externos não têm acesso às aparências.');
    const type = ctx.clean(req.query.type, 20);
    if (type && !TYPES.includes(type)) return ctx.fail(res, 400, 'APPEARANCE_TYPE_INVALID', 'Tipo de campanha inválido.');
    const rows = await ctx.all(ctx.db, `SELECT * FROM campaign_appearances WHERE organization_id=? ${type ? 'AND campaign_type=?' : ''} ORDER BY campaign_type, name COLLATE NOCASE`, type ? [orgId, type] : [orgId]);
    return ctx.ok(res, { appearances: rows.map(publicRow), can_manage: canManage(req.session.user), limit: MAX_PER_ORG });
  }

  async function save(req, res, orgId, id = null) {
    const user = req.session.user;
    if (!canManage(user)) return ctx.fail(res, 403, 'APPEARANCE_FORBIDDEN', 'Você não tem permissão para salvar aparências.');
    const body = req.body || {};
    const existing = id ? await ctx.get(ctx.db, 'SELECT * FROM campaign_appearances WHERE id=? AND organization_id=?', [id, orgId]) : null;
    if (id && !existing) return ctx.fail(res, 404, 'APPEARANCE_NOT_FOUND', 'Aparência não encontrada.');
    const type = existing ? existing.campaign_type : ctx.clean(body.campaignType ?? body.campaign_type, 20);
    if (!TYPES.includes(type)) return ctx.fail(res, 400, 'APPEARANCE_TYPE_INVALID', 'Tipo de campanha inválido.');
    const name = body.name !== undefined ? ctx.clean(body.name, 100) : existing?.name;
    if (!name) return ctx.fail(res, 400, 'APPEARANCE_NAME_REQUIRED', 'Informe o nome da aparência.');
    const look = body.look !== undefined || !existing ? normalizeLook(type, body.look) : JSON.parse(existing.config_json || '{}');
    if (!Object.keys(look).length) return ctx.fail(res, 400, 'APPEARANCE_EMPTY', 'A aparência precisa ter ao menos uma cor, fonte ou modelo.');
    const duplicate = await ctx.get(ctx.db, 'SELECT id FROM campaign_appearances WHERE organization_id=? AND campaign_type=? AND name=? COLLATE NOCASE AND id IS NOT ?', [orgId, type, name, id]);
    if (duplicate) return ctx.fail(res, 409, 'APPEARANCE_NAME_TAKEN', 'Já existe uma aparência com esse nome para esta campanha.');
    const stamp = ctx.nowIso();
    if (!existing) {
      const count = await ctx.get(ctx.db, 'SELECT COUNT(*) AS c FROM campaign_appearances WHERE organization_id=?', [orgId]);
      if (Number(count?.c || 0) >= MAX_PER_ORG) return ctx.fail(res, 409, 'APPEARANCE_LIMIT_REACHED', `Limite de ${MAX_PER_ORG} aparências por empresa.`);
      const newId = ctx.id();
      await ctx.run(ctx.db, 'INSERT INTO campaign_appearances(id,organization_id,campaign_type,name,config_json,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)', [newId, orgId, type, name, JSON.stringify(look), user.id, stamp, stamp]);
      await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'CAMPAIGN_APPEARANCE_SAVED', null, { organizationId: orgId, appearanceId: newId, campaignType: type, name });
      return ctx.ok(res, { appearance: publicRow(await ctx.get(ctx.db, 'SELECT * FROM campaign_appearances WHERE id=?', [newId])) });
    }
    await ctx.run(ctx.db, 'UPDATE campaign_appearances SET name=?, config_json=?, updated_at=? WHERE id=? AND organization_id=?', [name, JSON.stringify(look), stamp, id, orgId]);
    await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'CAMPAIGN_APPEARANCE_SAVED', null, { organizationId: orgId, appearanceId: id, campaignType: type, name });
    return ctx.ok(res, { appearance: publicRow(await ctx.get(ctx.db, 'SELECT * FROM campaign_appearances WHERE id=?', [id])) });
  }

  async function remove(req, res, orgId, id) {
    const user = req.session.user;
    if (!canManage(user)) return ctx.fail(res, 403, 'APPEARANCE_FORBIDDEN', 'Você não tem permissão para remover aparências.');
    const existing = await ctx.get(ctx.db, 'SELECT id, name, campaign_type FROM campaign_appearances WHERE id=? AND organization_id=?', [id, orgId]);
    if (!existing) return ctx.fail(res, 404, 'APPEARANCE_NOT_FOUND', 'Aparência não encontrada.');
    await ctx.run(ctx.db, 'DELETE FROM campaign_appearances WHERE id=? AND organization_id=?', [id, orgId]);
    await ctx.audit(ctx.db, user.id, user.customerId, 'ORGANIZATION', orgId, 'CAMPAIGN_APPEARANCE_REMOVED', null, { organizationId: orgId, appearanceId: id, campaignType: existing.campaign_type, name: existing.name });
    return ctx.ok(res, { removed: true, id });
  }

  return { list, save, remove, normalizeLook };
};

// Auxiliares gerais (links externos, cores e escala de fonte).
// Funções que antes ficavam dentro de createApp. ctx dá acesso às demais variáveis e funções de createApp.
module.exports = function create(ctx) {
  // Administrador de empresa vinculada não pode assumir contas que também pertencem a outra empresa.
  async function sendAccessLink(req, res, orgId, userId) {
    const target = await ctx.get(ctx.db, `SELECT u.id, u.customer_id, u.organization_id, u.role FROM users u JOIN memberships m ON m.user_id=u.id WHERE u.id=? AND m.organization_id=?`, [userId, orgId]);
    if (!target || target.role !== 'TENANT_ADMIN') return ctx.fail(res, 404, 'USER_NOT_FOUND', 'Usuário não encontrado.');
    const actor = req.session.user;
    const platform = actor.role === 'SUPER_ADMIN';
    const accountRoot = actor.organizationRootId === `customer-${target.customer_id}`;
    if (!platform && !accountRoot) {
      const elsewhere = await ctx.get(ctx.db, 'SELECT 1 AS found FROM memberships WHERE user_id=? AND organization_id<>?', [userId, orgId]);
      if (elsewhere || (target.organization_id && target.organization_id !== orgId)) return ctx.fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'Peça este link ao administrador da conta principal.');
    }
    const accessPath = await ctx.accessLinks.issue(userId);
    await ctx.audit(ctx.db, actor.id, target.customer_id, 'MEMBERSHIP', userId, 'ACCESS_LINK_CREATED', null, { organizationId: orgId });
    return ctx.ok(res, { accessPath });
  }

  function validExternalUrl(value) {
    try { const parsed = new URL(String(value || '').trim()); return ['http:', 'https:'].includes(parsed.protocol) ? parsed.toString() : null; } catch (_) { return null; }
  }

  async function fetchExternalText(sourceUrl) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    try {
      const maxBytes = ctx.rssMaxBytes;
      return ctx.withRssConcurrency(async () => {
        const response = await ctx.externalFetch(sourceUrl, { signal: controller.signal, headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.8', 'User-Agent': 'TecPlay RSS reader' } });
        if (!response.ok) return '';
        const contentLength = Number(response.headers.get('content-length') || 0);
        if (contentLength > maxBytes) { controller.abort(); return ''; }
        if (!response.body || typeof response.body[Symbol.asyncIterator] !== 'function') return (await response.text()).slice(0, maxBytes);
        const chunks = []; let length = 0;
        for await (const chunk of response.body) {
          const buffer = Buffer.from(chunk); length += buffer.length;
          if (length > maxBytes) { controller.abort(); return ''; }
          chunks.push(buffer);
        }
        return Buffer.concat(chunks).toString('utf8');
      });
    } catch (_) { return ''; } finally { clearTimeout(timeout); }
  }

  async function loadExternalPreviewImage(source, imageIndex, imageUrl, quality = 'thumbnail') {
    const highQuality = quality === 'full';
    const cacheKey = `${source.id}:${source.updated_at || ''}:${imageIndex}:${highQuality ? 'full' : 'thumbnail'}:${imageUrl}`;
    const cached = ctx.externalPreviewImageCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.image;
    let pending = ctx.externalPreviewImagePending.get(cacheKey);
    if (!pending) {
      pending = (async () => {
        const asset = await ctx.downloadNewsImageAsset(imageUrl);
        if (!asset) return null;
        try {
          const buffer = await ctx.sharp(asset.buffer).resize({ width: highQuality ? 1920 : 640, height: highQuality ? 1080 : 360, fit: 'cover', withoutEnlargement: true }).webp({ quality: highQuality ? 92 : 78 }).toBuffer();
          const image = { buffer, contentType: 'image/webp' };
          ctx.externalPreviewImageCache.set(cacheKey, { image, expiresAt: Date.now() + 300_000 });
          while (ctx.externalPreviewImageCache.size > 128) ctx.externalPreviewImageCache.delete(ctx.externalPreviewImageCache.keys().next().value);
          return image;
        } catch (_) { return null; }
      })().finally(() => ctx.externalPreviewImagePending.delete(cacheKey));
      ctx.externalPreviewImagePending.set(cacheKey, pending);
    }
    return pending;
  }

  function validApplicationId(value) { return /^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/.test(String(value || '')) && !String(value).includes('..'); }

  function studioPrimaryOrDefault(value) { const color = ctx.safeStudioColor(value, ctx.DEFAULT_STUDIO_PRIMARY); return color === '#2BD576' ? ctx.DEFAULT_STUDIO_PRIMARY : color; }

  // Só os tamanhos de fonte oferecidos são guardados; o padrão (1.15) não precisa ser gravado.
  function fontScaleField(value) {
    return [1, 1.3, 1.45].includes(value?.fontScale) ? { fontScale: value.fontScale } : {};
  }

  async function targetBulk(req,res,action){const ids=Array.isArray(req.body.licenseIds)?req.body.licenseIds.map(v=>ctx.clean(v,80)).filter(Boolean):[];if(!ids.length)return ctx.fail(res,400,'LICENSES_REQUIRED','Informe licenças.');const licenses=await ctx.all(ctx.db,`SELECT * FROM licenses WHERE allocated_organization_id=? AND id IN (${ids.map(()=>'?').join(',')})`,[req.params.orgId,...ids]);if(licenses.length!==ids.length)return ctx.fail(res,403,'LICENSE_SCOPE_FORBIDDEN','Licença fora do escopo.');try{await ctx.withTransaction(ctx.db,async()=>{for(const l of licenses){if(action==='suspend')await ctx.run(ctx.db,"UPDATE licenses SET status='SUSPENDED',updated_at=? WHERE id=? AND status IN ('AVAILABLE','ACTIVE')",[ctx.nowIso(),l.id]);else if(action==='reactivate'){const t=await ctx.get(ctx.db,"SELECT id FROM terminals WHERE license_id=? AND status!='INACTIVE' LIMIT 1",[l.id]);await ctx.run(ctx.db,"UPDATE licenses SET status=?,updated_at=? WHERE id=? AND status='SUSPENDED'",[t?'ACTIVE':'AVAILABLE',ctx.nowIso(),l.id]);}else{const expiresAt=ctx.parseOptionalDate(req.body.expiresAt);if(!expiresAt)return ctx.fail(res,400,'EXPIRY_REQUIRED','Informe expiresAt.');await ctx.run(ctx.db,'UPDATE licenses SET expires_at=?,updated_at=? WHERE id=?',[expiresAt,ctx.nowIso(),l.id]);}await ctx.audit(ctx.db,req.session.user.id,req.session.user.customerId,'LICENSE',l.id,`LICENSE_BULK_${action.toUpperCase()}`,null,{organizationId:req.params.orgId,licenseIds:ids});}});return ctx.ok(res,{updated:licenses.length});}catch(e){return ctx.fail(res,e.statusCode||500,e.code||'BULK_FAILED',e.message);}}

  return { sendAccessLink, validExternalUrl, fetchExternalText, loadExternalPreviewImage, validApplicationId, studioPrimaryOrDefault, fontScaleField, targetBulk };
};

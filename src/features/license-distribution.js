module.exports = function create(ctx) {
  function registerLicenseDistribution() {
  async function account(req, res) {
    const user = req.session.user;
    const requested = ctx.clean(req.method === 'GET' ? req.query.organizationId : req.body.organizationId, 100);
    const selected = requested || (user.role === 'SUPER_ADMIN' ? '' : user.organizationRootId || user.organizationId);
    if (!selected) { ctx.fail(res, 400, 'ORGANIZATION_REQUIRED', 'Selecione a empresa principal.'); return null; }
    const root = await ctx.get(ctx.db, "WITH RECURSIVE ancestors AS (SELECT * FROM organizations WHERE id=? UNION ALL SELECT o.* FROM organizations o JOIN ancestors a ON o.id=a.parent_organization_id) SELECT * FROM ancestors WHERE parent_organization_id IS NULL AND type='CUSTOMER' LIMIT 1", [selected]);
    if (user.role !== 'SUPER_ADMIN' && !await ctx.requireActiveOrganization(req,res)) return null;
    const allowedRoot = user.organizationRootId || user.organizationId;
    if (!root || (user.role !== 'SUPER_ADMIN' && (user.role !== 'TENANT_ADMIN' || user.organizationRole !== 'ADMIN' || allowedRoot !== root.id))) {
      ctx.fail(res, 403, 'ORGANIZATION_FORBIDDEN', 'Conta fora do escopo administrativo.'); return null;
    }
    if (root.status !== 'ACTIVE') { ctx.fail(res, 403, 'ORGANIZATION_SUSPENDED', 'A empresa principal está suspensa.'); return null; }
    return root;
  }
  const countFields = "COUNT(l.id) AS total, COUNT(CASE WHEN l.status='ACTIVE' THEN 1 END) AS used, COUNT(CASE WHEN l.status='AVAILABLE' AND (l.valid_from IS NULL OR l.valid_from<=?) AND (l.valid_until IS NULL OR l.valid_until>?) AND (l.expires_at IS NULL OR l.expires_at>?) THEN 1 END) AS available";
  ctx.app.get('/api/license-distribution', ctx.requireAuth, async (req,res) => {
    const root = await account(req,res); if (!root) return;
    const now=ctx.nowIso();
    const companies=await ctx.all(ctx.db, "SELECT o.id,o.name,o.status,"+countFields+" FROM organizations o LEFT JOIN licenses l ON l.allocated_organization_id=o.id AND l.owner_organization_id=? WHERE o.id=? OR o.parent_organization_id=? GROUP BY o.id ORDER BY CASE WHEN o.id=? THEN 0 ELSE 1 END,o.name COLLATE NOCASE", [now,now,now,root.id,root.id,root.id,root.id]);
    const page=Math.max(1,Math.min(1000000,Math.floor(Number(req.query.page)||1)));
    const filter="((a.entity_type='ORGANIZATION' AND a.entity_id=? AND a.action='LICENSE_DISTRIBUTION_CHANGED') OR (a.entity_type='LICENSE' AND a.action IN ('LICENSE_ALLOCATED','LICENSE_UNALLOCATED') AND EXISTS(SELECT 1 FROM licenses l WHERE l.id=a.entity_id AND l.owner_organization_id=?) AND COALESCE(json_extract(CASE WHEN json_valid(a.metadata) THEN a.metadata ELSE '{}' END,'$.distributionId'),'')=''))";
    const [count,history]=await Promise.all([
      ctx.get(ctx.db,"SELECT COUNT(*) AS total FROM audit_logs a WHERE "+filter,[root.id,root.id]),
      ctx.all(ctx.db,"SELECT a.id,a.created_at,a.action,a.metadata,u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id WHERE "+filter+" ORDER BY a.id DESC LIMIT 25 OFFSET ?",[root.id,root.id,(page-1)*25])
    ]);
    return ctx.ok(res,{root,companies,page,historyTotal:Number(count.total),history:history.map(row=>{
      let metadata={};try{metadata=JSON.parse(row.metadata||'{}');}catch(_){}
      if (row.action!=='LICENSE_DISTRIBUTION_CHANGED') {
        const child=companies.find(c=>c.id===metadata.organizationId);
        const assign=row.action==='LICENSE_ALLOCATED';
        metadata={...metadata,quantity:1,fromName:assign?root.name:child?.name||metadata.organizationId,toName:assign?child?.name||metadata.organizationId:root.name};
      }
      return {...row,metadata};
    })});
  });
  ctx.app.post('/api/license-distribution', ctx.requireAuth, async (req,res) => {
    const root=await account(req,res); if (!root) return;
    const childId=ctx.clean(req.body.childId,100), direction=req.body.direction, quantity=Number(req.body.quantity);
    if (!['assign','return'].includes(direction) || !Number.isInteger(quantity) || quantity<1 || quantity>100000)
      return ctx.fail(res,400,'INVALID_DISTRIBUTION','Informe uma operação e quantidade válidas.');
    try {
      const result=await ctx.withTransaction(ctx.db,async()=>{
        const child=await ctx.get(ctx.db,"WITH RECURSIVE tree(id) AS (SELECT id FROM organizations WHERE id=? UNION ALL SELECT o.id FROM organizations o JOIN tree t ON o.parent_organization_id=t.id) SELECT o.id,o.name,o.status FROM organizations o JOIN tree t ON t.id=o.id WHERE o.id=? AND o.type='LINKED'",[root.id,childId]);
        if (!child || (child.status!=='ACTIVE' && direction==='assign')) throw Object.assign(new Error('Subempresa indisponível ou fora da conta.'),{statusCode:403,code:'CHILD_FORBIDDEN'});
        const from=direction==='assign'?root:child, to=direction==='assign'?child:root, now=ctx.nowIso();
        const candidates=await ctx.all(ctx.db, "SELECT l.id,l.license_number,l.status,l.customer_id,t.id AS terminal_id FROM licenses l LEFT JOIN terminals t ON t.license_id=l.id AND t.status!='INACTIVE' WHERE l.owner_organization_id=? AND l.allocated_organization_id=? AND l.status IN ('AVAILABLE','ACTIVE') AND (l.valid_from IS NULL OR l.valid_from<=?) AND (l.valid_until IS NULL OR l.valid_until>?) AND (l.expires_at IS NULL OR l.expires_at>?) ORDER BY CASE WHEN l.status='AVAILABLE' THEN 0 ELSE 1 END,l.license_number LIMIT ?",[root.id,from.id,now,now,now,quantity]);
        if (candidates.length!==quantity) throw Object.assign(new Error('Saldo de licenças válidas insuficiente.'),{statusCode:409,code:'INSUFFICIENT_LICENSES'});
        const active=candidates.filter(l=>l.status==='ACTIVE'||l.terminal_id);
        if (active.length && req.body.confirmActive!==true) return {preview:true,active:active.length};
        const distributionId=ctx.id();
        for (const license of candidates) {
          if (license.status==='ACTIVE'||license.terminal_id) {
            await ctx.run(ctx.db,"UPDATE devices SET status='REVOKED',terminal_id=NULL,updated_at=? WHERE terminal_id IN (SELECT id FROM terminals WHERE license_id=?)",[now,license.id]);
            await ctx.run(ctx.db,"UPDATE terminals SET status='INACTIVE',updated_at=? WHERE license_id=?",[now,license.id]);
          }
          await ctx.run(ctx.db,"UPDATE licenses SET allocated_organization_id=?,status='AVAILABLE',updated_at=? WHERE id=?",[to.id,now,license.id]);
          await ctx.audit(ctx.db,req.session.user.id,license.customer_id,'LICENSE',license.id,direction==='assign'?'LICENSE_ALLOCATED':'LICENSE_UNALLOCATED',null,
            {distributionId,rootId:root.id,fromId:from.id,fromName:from.name,toId:to.id,toName:to.name,licenseNumber:license.license_number,terminalId:license.terminal_id||null});
        }
        await ctx.audit(ctx.db,req.session.user.id,candidates[0].customer_id,'ORGANIZATION',root.id,'LICENSE_DISTRIBUTION_CHANGED',String(quantity)+' · '+from.name+' → '+to.name,
          {distributionId,fromId:from.id,fromName:from.name,toId:to.id,toName:to.name,quantity,activeDisconnected:active.length,licenseIds:candidates.map(l=>l.id)});
        return {quantity,activeDisconnected:active.length};
      });
      return ctx.ok(res,result);
    } catch(error) { return ctx.fail(res,error.statusCode||500,error.code||'DISTRIBUTION_FAILED',error.message); }
  });
  }
  return { registerLicenseDistribution };
};

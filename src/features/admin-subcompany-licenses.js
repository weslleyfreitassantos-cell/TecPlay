module.exports = function create(ctx) {
  function registerAdminSubcompanyLicenses() {
    async function resolve(req,res) {
      const child=await ctx.get(ctx.db,"SELECT * FROM organizations WHERE id=? AND type='LINKED'",[req.params.orgId]);
      if (!child) { ctx.fail(res,404,'SUBCOMPANY_NOT_FOUND','Subempresa não encontrada.'); return null; }
      const root=await ctx.get(ctx.db,"WITH RECURSIVE ancestors AS (SELECT * FROM organizations WHERE id=? UNION ALL SELECT o.* FROM organizations o JOIN ancestors a ON o.id=a.parent_organization_id) SELECT a.*,c.id AS customer_id,c.slug AS customer_slug FROM ancestors a JOIN customers c ON a.id='customer-'||c.id WHERE a.parent_organization_id IS NULL AND a.type='CUSTOMER' LIMIT 1",[child.id]);
      if (!root) { ctx.fail(res,404,'ACCOUNT_NOT_FOUND','Conta principal não encontrada.'); return null; }
      return {child,root};
    }
    ctx.app.get('/api/admin/organizations/:orgId/license-management',ctx.requireRole('SUPER_ADMIN'),async(req,res)=>{
      const scope=await resolve(req,res); if(!scope)return;
      const {child,root}=scope, now=ctx.nowIso();
      const counts=await ctx.all(ctx.db,"SELECT allocated_organization_id AS id,COUNT(*) AS total,COUNT(CASE WHEN status='ACTIVE' THEN 1 END) AS used,COUNT(CASE WHEN status='AVAILABLE' AND (valid_from IS NULL OR valid_from<=?) AND (valid_until IS NULL OR valid_until>?) AND (expires_at IS NULL OR expires_at>?) THEN 1 END) AS available FROM licenses WHERE owner_organization_id=? AND allocated_organization_id IN (?,?) GROUP BY allocated_organization_id",[now,now,now,root.id,root.id,child.id]);
      const page=Math.max(1,Math.min(1000000,Math.floor(Number(req.query.page)||1)));
      const metadata="CASE WHEN json_valid(a.metadata) THEN a.metadata ELSE '{}' END";
      const filter="((a.entity_type='ORGANIZATION' AND a.entity_id=? AND a.action='LICENSE_ISSUED_TO_ORGANIZATION') OR (a.entity_type='ORGANIZATION' AND a.entity_id=? AND a.action='LICENSE_DISTRIBUTION_CHANGED' AND (json_extract("+metadata+",'$.fromId')=? OR json_extract("+metadata+",'$.toId')=?)) OR (a.entity_type='LICENSE' AND a.action IN ('LICENSE_ALLOCATED','LICENSE_UNALLOCATED') AND COALESCE(json_extract("+metadata+",'$.distributionId'),'')='' AND (json_extract("+metadata+",'$.organizationId')=? OR json_extract("+metadata+",'$.toId')=? OR json_extract("+metadata+",'$.fromId')=?)))";
      const args=[child.id,root.id,child.id,child.id,child.id,child.id,child.id];
      const [count,history]=await Promise.all([
        ctx.get(ctx.db,'SELECT COUNT(*) AS total FROM audit_logs a WHERE '+filter,args),
        ctx.all(ctx.db,'SELECT a.id,a.action,a.created_at,a.metadata,u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id WHERE '+filter+' ORDER BY a.id DESC LIMIT 20 OFFSET ?',[...args,(page-1)*20])
      ]);
      return ctx.ok(res,{child:{id:child.id,name:child.name,status:child.status},root:{id:root.id,name:root.name},childBalance:counts.find(c=>c.id===child.id)||{total:0,used:0,available:0},rootBalance:counts.find(c=>c.id===root.id)||{total:0,used:0,available:0},page,historyTotal:Number(count.total),history:history.map(h=>{let metadata={};try{metadata=JSON.parse(h.metadata||'{}');}catch(_){}return {...h,metadata};})});
    });
    ctx.app.post('/api/admin/organizations/:orgId/license-management',ctx.requireRole('SUPER_ADMIN'),async(req,res)=>{
      const scope=await resolve(req,res); if(!scope)return;
      const {child,root}=scope, quantity=Number(req.body.quantity);
      if(child.status!=='ACTIVE'||root.status!=='ACTIVE')return ctx.fail(res,409,'ORGANIZATION_SUSPENDED','A empresa precisa estar ativa.');
      if(!Number.isInteger(quantity)||quantity<1||quantity>500)return ctx.fail(res,400,'INVALID_QUANTITY','Informe de 1 a 500 novas licenças.');
      const validFrom=req.body.validFrom?ctx.parseOptionalDate(req.body.validFrom):ctx.nowIso();
      const validUntil=req.body.validUntil?ctx.parseOptionalDate(req.body.validUntil):null;
      if(!validFrom||(req.body.validUntil&&!validUntil)||(validUntil&&Date.parse(validUntil)<=Date.parse(validFrom)))
        return ctx.fail(res,400,'INVALID_VALIDITY','Informe datas de validade válidas.');
      try {
        await ctx.withTransaction(ctx.db,async()=>{
          const current=await ctx.get(ctx.db,"SELECT COUNT(*) AS total,MAX(CAST(SUBSTR(license_number,INSTR(license_number,'-')+1) AS INTEGER)) AS last FROM licenses WHERE owner_organization_id=?",[root.id]);
          const batch=ctx.id(), ids=[];
          let next=Number(current.last||0)+1;
          for(let i=0;i<quantity;i++){
            const id=ctx.id(),number=(root.customer_slug.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8)||'LIC')+'-'+String(next++).padStart(6,'0'),stamp=ctx.nowIso();
            await ctx.run(ctx.db,"INSERT INTO licenses(id,customer_id,license_number,status,valid_from,valid_until,license_type,expires_at,created_at,updated_at,owner_organization_id,allocated_organization_id) VALUES(?,?,?,'AVAILABLE',?,?,'STANDARD',NULL,?,?,?,?)",[id,root.customer_id,number,validFrom,validUntil,stamp,stamp,root.id,child.id]);
            ids.push(id);
            await ctx.audit(ctx.db,req.session.user.id,root.customer_id,'LICENSE',id,'LICENSE_CREATED',null,{licenseNumber:number,organizationId:child.id,ownerId:root.id,batchId:batch});
          }
          await ctx.audit(ctx.db,req.session.user.id,root.customer_id,'ORGANIZATION',child.id,'LICENSE_ISSUED_TO_ORGANIZATION',String(quantity)+' · '+child.name,
            {batchId:batch,rootId:root.id,organizationId:child.id,organizationName:child.name,quantity,previousAccountTotal:Number(current.total),newAccountTotal:Number(current.total)+quantity,validFrom,validUntil,licenseIds:ids});
        });
        return ctx.ok(res,{quantity,organizationId:child.id});
      } catch(error){return ctx.fail(res,error.statusCode||500,error.code||'LICENSE_ISSUE_FAILED',error.message);}
    });
  }
  return {registerAdminSubcompanyLicenses};
};

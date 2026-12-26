const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { createApp } = require('../src/server');

async function setup() { const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true }); const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); }); const api = async (jar, path, options={}) => { const r=await fetch(`http://127.0.0.1:${server.address().port}${path}`,{...options,headers:{'Content-Type':'application/json',...(jar.cookie?{Cookie:jar.cookie}:{}),...(options.headers||{})}});const c=r.headers.get('set-cookie');if(c)jar.cookie=c.split(';')[0];return{status:r.status,body:await r.json()};}; return {runtime,server,api,close:()=>new Promise((resolve)=>server.close(async()=>{await runtime.close();resolve();}))}; }
async function login(api,email,password='TechPlay123!'){const jar={};const r=await api(jar,'/api/auth/login',{method:'POST',body:JSON.stringify({email,password})});assert.equal(r.status,200);return jar;}
async function withSetup(fn){const s=await setup();try{await fn(s);}finally{await s.close();}}
test('Coca-Cola consegue abrir Empresas vinculadas e detalhes da Pepsi',()=>withSetup(async({api})=>{
  const parent=await login(api,'admin@cocacola.local');
  const created=await api(parent,'/api/org/children',{method:'POST',body:JSON.stringify({name:'Pepsi UI'})});
  assert.equal(created.status,200);
  const child=created.body.organization;
  assert.ok(child?.id);
  for (const resource of ['licenses','users','entitlements','permissions','audit']) {
    const response=await api(parent,`/api/organizations/${child.id}/${resource}`);
    assert.equal(response.status,200,`recurso ${resource} deve estar disponível para a UI`);
  }
}));
test('criação de empresa distribui a quantidade informada e rejeita excedente sem alterar saldos',()=>withSetup(async({api,runtime})=>{
  const parent=await login(api,'admin@cocacola.local');
  const rootId=(await scalar(runtime,"SELECT id FROM organizations WHERE name='Coca-Cola'")).id;
  const created=await api(parent,'/api/org/children',{method:'POST',body:JSON.stringify({name:'Pepsi Licenças',licenseQuantity:3})});
  assert.equal(created.status,200);
  assert.equal(created.body.allocatedLicenses,3);
  const childId=created.body.organization.id;
  assert.equal((await scalar(runtime,'SELECT COUNT(*) AS count FROM licenses WHERE allocated_organization_id=?',[childId])).count,3);
  assert.equal((await scalar(runtime,"SELECT COUNT(*) AS count FROM licenses WHERE owner_organization_id=? AND allocated_organization_id=? AND status='AVAILABLE'",[rootId,rootId])).count,7);
  const rejected=await api(parent,'/api/org/children',{method:'POST',body:JSON.stringify({name:'Pepsi Excedente',licenseQuantity:8})});
  assert.equal(rejected.status,409);
  assert.equal((await scalar(runtime,"SELECT COUNT(*) AS count FROM organizations WHERE name='Pepsi Excedente'")).count,0);
  assert.equal((await scalar(runtime,"SELECT COUNT(*) AS count FROM licenses WHERE owner_organization_id=? AND allocated_organization_id=? AND status='AVAILABLE'",[rootId,rootId])).count,7);
}));
test('resumo do Studio respeita o escopo da organização Pepsi',()=>withSetup(async({api})=>{
  const parent=await login(api,'admin@cocacola.local');
  const {jar,child}=await createPepsi(api,parent,'summary');
  const response=await api(jar,'/api/studio/summary');
  assert.equal(response.status,200);
  assert.equal(response.body.customer.id,child.id);
  assert.equal(response.body.summary.total_licenses,0);
}));
test('dashboard conta apenas licenças alocadas à empresa atual',()=>withSetup(async({api,runtime})=>{
  const parent=await login(api,'admin@cocacola.local');
  const {jar,child}=await createPepsi(api,parent,'contracted-total');
  const license=await scalar(runtime,"SELECT id FROM licenses WHERE status='AVAILABLE' LIMIT 1");
  assert.equal((await api(parent,`/api/org/children/${child.id}/allocate`,{method:'POST',body:JSON.stringify({licenseIds:[license.id]})})).status,200);
  const parentSummary=await api(parent,'/api/studio/summary');
  assert.equal(parentSummary.status,200);
  assert.equal(parentSummary.body.summary.total_licenses,9);
  const parentAnalytics=await api(parent,'/api/studio/analytics');
  assert.equal(parentAnalytics.status,200);
  assert.equal(parentAnalytics.body.summary.licenses,9);
  assert.deepEqual(parentAnalytics.body.organizations.map(o=>o.id),[(await scalar(runtime,"SELECT id FROM organizations WHERE name='Coca-Cola'")).id]);
  const childSummary=await api(jar,'/api/studio/summary');
  assert.equal(childSummary.status,200);
  assert.equal(childSummary.body.summary.total_licenses,1);
}));
test('resumo de licenças expõe quantidades da empresa atual sem listar identificadores',()=>withSetup(async({api})=>{
  const parent=await login(api,'admin@cocacola.local');
  const rootSummary=await api(parent,'/api/studio/licenses/summary');
  assert.equal(rootSummary.status,200);
  assert.equal(rootSummary.body.summary.total_licenses,10);
  assert.equal(rootSummary.body.summary.available_licenses,10);
  assert.equal(Object.hasOwn(rootSummary.body,'licenses'),false);
  const {jar,child}=await createPepsi(api,parent,'license-balance');
  assert.equal((await api(parent,`/api/org/children/${child.id}/allocate`,{method:'POST',body:JSON.stringify({quantity:2})})).status,200);
  const childSummary=await api(jar,'/api/studio/licenses/summary');
  assert.equal(childSummary.status,200);
  assert.equal(childSummary.body.summary.total_licenses,2);
  assert.equal(childSummary.body.summary.available_licenses,2);
  assert.equal(Object.hasOwn(childSummary.body,'licenses'),false);
}));
test('auditoria organizacional retorna somente eventos do customer atual',()=>withSetup(async({api})=>{const jar=await login(api,'admin@cocacola.local');const r=await api(jar,'/api/org/audit');assert.equal(r.status,200);assert.ok(Array.isArray(r.body.audit));assert.ok(r.body.audit.every((x)=>x.customer_id));}));
test('filtro de auditoria organizacional não aceita organização arbitrária',()=>withSetup(async({api})=>{const jar=await login(api,'admin@cocacola.local');const r=await api(jar,'/api/org/audit?organizationId=foreign');assert.equal(r.status,200);assert.ok(r.body.audit.every((x)=>x.customer_id));}));
test('estado de device PENDING é isolado por uuid',()=>withSetup(async({api,runtime})=>{const registered=await api({},'/api/player/register',{method:'POST',body:JSON.stringify({deviceUuid:'device-isolation-a',manufacturer:'Test',model:'A',androidVersion:'14'})});assert.equal(registered.status,200);const row=await new Promise((resolve,reject)=>runtime.db.get('SELECT organization_id,status FROM devices WHERE device_uuid=?',['device-isolation-a'],(e,r)=>e?reject(e):resolve(r)));assert.equal(row.status,'PENDING');assert.equal(row.organization_id,null);}));
test('activation request permanece PENDING até aprovação explícita',()=>withSetup(async({api,runtime})=>{const registered=await api({},'/api/player/register',{method:'POST',body:JSON.stringify({deviceUuid:'device-activation-pending',manufacturer:'Test',model:'B',androidVersion:'14'})});assert.equal(registered.status,200);const row=await new Promise((resolve,reject)=>runtime.db.get('SELECT status FROM activation_requests WHERE device_uuid=?',['device-activation-pending'],(e,r)=>e?reject(e):resolve(r)));assert.equal(row.status,'PENDING');}));
test('consulta de ativação retorna o estado real do device registrado',()=>withSetup(async({api})=>{const deviceUuid='device-activation-state';const registered=await api({},'/api/player/register',{method:'POST',body:JSON.stringify({deviceUuid,manufacturer:'Test',model:'C',androidVersion:'14'})});assert.equal(registered.status,200);const response=await api({},`/api/player/activation/${deviceUuid}`);assert.equal(response.status,200);assert.equal(response.body.state.status,'PENDING');assert.match(String(response.body.state.activationCode),/^\d{6}$/);}));

async function scalar(runtime, sql, params=[]) { return new Promise((resolve,reject)=>runtime.db.get(sql,params,(e,row)=>e?reject(e):resolve(row))); }
async function createPepsi(api, parent, suffix) {
  const child=(await api(parent,'/api/org/children',{method:'POST',body:JSON.stringify({name:`Pepsi ${suffix}`})})).body.organization;
  const created=await api(parent,`/api/org/children/${child.id}/users`,{method:'POST',body:JSON.stringify({name:`Admin ${suffix}`,email:`admin.${suffix}@local.test`,password:'SenhaTeste123!',role:'ADMIN'})});
  assert.equal(created.status,200);
  return {child, jar:await login(api,`admin.${suffix}@local.test`,'SenhaTeste123!')};
}

test('ativação Pepsi positiva persiste owner, allocation, escopos e estados',()=>withSetup(async({api,runtime})=>{
  const parent=await login(api,'admin@cocacola.local');
  const {child,jar}=await createPepsi(api,parent,'pepsi');
  const license=await scalar(runtime,"SELECT id FROM licenses WHERE status='AVAILABLE' LIMIT 1");
  assert.equal((await api(parent,`/api/org/children/${child.id}/allocate`,{method:'POST',body:JSON.stringify({licenseIds:[license.id]})})).status,200);
  const uuid='pepsi-positive-device';
  const registered=await api({},'/api/player/register',{method:'POST',body:JSON.stringify({deviceUuid:uuid,manufacturer:'Test',model:'Positive',androidVersion:'14'})});
  assert.equal(registered.status,200);
  const activationCode=registered.body.state.activationCode;
  const activated=await api(jar,'/api/studio/activate',{method:'POST',body:JSON.stringify({activationCode,licenseId:license.id,terminalName:'Pepsi Terminal'})});
  assert.equal(activated.status,200);
  const persisted=await scalar(runtime,`SELECT l.owner_organization_id,l.allocated_organization_id,t.organization_id AS terminal_org,d.organization_id AS device_org,d.status AS device_status,a.status AS activation_status
    FROM licenses l JOIN terminals t ON t.license_id=l.id JOIN devices d ON d.terminal_id=t.id JOIN activation_requests a ON a.device_uuid=d.device_uuid WHERE l.id=?`,[license.id]);
  const parentOrg=await scalar(runtime,"SELECT id FROM organizations WHERE name='Coca-Cola'");
  assert.equal(persisted.owner_organization_id,parentOrg.id);
  assert.equal(persisted.allocated_organization_id,child.id);
  assert.equal(persisted.terminal_org,child.id);
  assert.equal(persisted.device_org,child.id);
  assert.equal(persisted.activation_status,'ACTIVATED');
  assert.equal(persisted.device_status,'AUTHORIZED');
}));

test('bulk preview calcula impacto sem alterar licença',()=>withSetup(async({api,runtime})=>{const admin=await login(api,'admin@techplay.local');const license=await scalar(runtime,"SELECT id,status FROM licenses WHERE status='AVAILABLE' LIMIT 1");const preview=await api(admin,'/api/admin/licenses/bulk',{method:'POST',body:JSON.stringify({licenseIds:[license.id],action:'suspend',preview:true})});assert.equal(preview.status,200);assert.equal(preview.body.preview,true);assert.equal((await scalar(runtime,'SELECT status FROM licenses WHERE id=?',[license.id])).status,license.status);}));
test('bulk suspend e reactivate são transacionais',()=>withSetup(async({api,runtime})=>{const admin=await login(api,'admin@techplay.local');const license=await scalar(runtime,"SELECT id FROM licenses WHERE status='AVAILABLE' LIMIT 1");let r=await api(admin,'/api/admin/licenses/bulk',{method:'POST',body:JSON.stringify({licenseIds:[license.id],action:'suspend'})});assert.equal(r.status,200);assert.equal((await scalar(runtime,'SELECT status FROM licenses WHERE id=?',[license.id])).status,'SUSPENDED');r=await api(admin,'/api/admin/licenses/bulk',{method:'POST',body:JSON.stringify({licenseIds:[license.id],action:'reactivate'})});assert.equal(r.status,200);assert.equal((await scalar(runtime,'SELECT status FROM licenses WHERE id=?',[license.id])).status,'AVAILABLE');}));
test('recolhimento de licença disponível retorna ao owner',()=>withSetup(async({api,runtime})=>{const parent=await login(api,'admin@cocacola.local');const {child}=await createPepsi(api,parent,'reclaim');const license=await scalar(runtime,"SELECT id FROM licenses WHERE status='AVAILABLE' LIMIT 1");assert.equal((await api(parent,`/api/org/children/${child.id}/allocate`,{method:'POST',body:JSON.stringify({licenseIds:[license.id]})})).status,200);const result=await api(parent,`/api/org/children/${child.id}/reclaim`,{method:'POST',body:JSON.stringify({quantity:1})});assert.equal(result.status,200);const row=await scalar(runtime,'SELECT allocated_organization_id,owner_organization_id FROM licenses WHERE id=?',[license.id]);assert.equal(row.allocated_organization_id,row.owner_organization_id);}));
test('bulk validity atualiza expires_at e registra auditoria',()=>withSetup(async({api,runtime})=>{const admin=await login(api,'admin@techplay.local');const license=await scalar(runtime,"SELECT id FROM licenses WHERE status='AVAILABLE' LIMIT 1");const expiresAt=new Date(Date.now()+86400000).toISOString();const result=await api(admin,'/api/admin/licenses/bulk',{method:'POST',body:JSON.stringify({licenseIds:[license.id],action:'validity',expiresAt})});assert.equal(result.status,200);assert.equal((await scalar(runtime,'SELECT expires_at FROM licenses WHERE id=?',[license.id])).expires_at,expiresAt);assert.ok(await scalar(runtime,"SELECT id FROM audit_logs WHERE entity_id=? AND action='LICENSE_BULK_VALIDITY_UPDATED'",[license.id]));}));
test('TRIAL sem validade é rejeitado e TRIAL válido cria múltiplas licenças',()=>withSetup(async({api,runtime})=>{const admin=await login(api,'admin@techplay.local');const customer=await scalar(runtime,"SELECT id FROM customers WHERE slug='coca-cola'");let result=await api(admin,`/api/admin/customers/${customer.id}/licenses`,{method:'POST',body:JSON.stringify({quantity:1,type:'TRIAL'})});assert.equal(result.status,400);const expiresAt=new Date(Date.now()+86400000).toISOString();result=await api(admin,`/api/admin/customers/${customer.id}/licenses`,{method:'POST',body:JSON.stringify({quantity:2,type:'TRIAL',expiresAt})});assert.equal(result.status,200);const count=await scalar(runtime,"SELECT COUNT(*) AS count FROM licenses WHERE customer_id=? AND license_type='TRIAL' AND expires_at=?",[customer.id,expiresAt]);assert.equal(count.count,2);}));
test('recolhimento ACTIVE exige preview, confirmação e revoga de forma consistente',()=>withSetup(async({api,runtime})=>{const parent=await login(api,'admin@cocacola.local');const {child,jar}=await createPepsi(api,parent,'active-reclaim');const license=await scalar(runtime,"SELECT id FROM licenses WHERE status='AVAILABLE' LIMIT 1");assert.equal((await api(parent,`/api/org/children/${child.id}/allocate`,{method:'POST',body:JSON.stringify({licenseIds:[license.id]})})).status,200);const uuid='active-reclaim-device';const registration=await api({},'/api/player/register',{method:'POST',body:JSON.stringify({deviceUuid:uuid,manufacturer:'Test',model:'Active',androidVersion:'14'})});assert.equal(registration.status,200);assert.equal((await api(jar,'/api/studio/activate',{method:'POST',body:JSON.stringify({activationCode:registration.body.state.activationCode,licenseId:license.id,terminalName:'Active Reclaim'})})).status,200);let result=await api(parent,`/api/org/children/${child.id}/reclaim`,{method:'POST',body:JSON.stringify({quantity:1})});assert.equal(result.status,200);assert.equal(result.body.requiresConfirmation,true);assert.equal(result.body.impact.players,1);assert.equal((await scalar(runtime,'SELECT status FROM devices WHERE device_uuid=?',[uuid])).status,'AUTHORIZED');result=await api(parent,`/api/org/children/${child.id}/reclaim`,{method:'POST',body:JSON.stringify({quantity:1,confirm:true})});assert.equal(result.status,200);assert.equal((await scalar(runtime,'SELECT status,terminal_id FROM devices WHERE device_uuid=?',[uuid])).status,'REVOKED');assert.equal((await scalar(runtime,'SELECT allocated_organization_id,owner_organization_id FROM licenses WHERE id=?',[license.id])).allocated_organization_id,(await scalar(runtime,'SELECT allocated_organization_id,owner_organization_id FROM licenses WHERE id=?',[license.id])).owner_organization_id);assert.ok(await scalar(runtime,"SELECT id FROM audit_logs WHERE entity_type='LICENSE' AND entity_id=? AND action='LICENSE_UNALLOCATED'",[license.id]));}));
test('pai administra bulk da filha e alvo externo é bloqueado',()=>withSetup(async({api,runtime})=>{const parent=await login(api,'admin@cocacola.local');const {child}=await createPepsi(api,parent,'bulk-child');const license=await scalar(runtime,"SELECT id FROM licenses WHERE status='AVAILABLE' LIMIT 1");assert.equal((await api(parent,`/api/org/children/${child.id}/allocate`,{method:'POST',body:JSON.stringify({licenseIds:[license.id]})})).status,200);let result=await api(parent,`/api/organizations/${child.id}/licenses/bulk-suspend`,{method:'POST',body:JSON.stringify({licenseIds:[license.id]})});assert.equal(result.status,200);assert.equal((await scalar(runtime,'SELECT status FROM licenses WHERE id=?',[license.id])).status,'SUSPENDED');result=await api(parent,'/api/organizations/external/licenses/bulk-suspend',{method:'POST',body:JSON.stringify({licenseIds:[license.id]})});assert.equal(result.status,403);}));


test('mapa e indicadores não incluem telas da empresa mãe ou filha',()=>withSetup(async({api,runtime})=>{
  const parent=await login(api,'admin@cocacola.local');
  const admin=await login(api,'admin@techplay.local');
  const {child,jar}=await createPepsi(api,parent,'map-scope');
  const parentOrg=await scalar(runtime,"SELECT id FROM organizations WHERE name='Coca-Cola'");
  const license=await scalar(runtime,"SELECT id FROM licenses WHERE license_number='CC-000010'");
  const registered=await api({},'/api/player/register',{method:'POST',body:JSON.stringify({deviceUuid:'map-parent-scope',manufacturer:'Test',model:'A',androidVersion:'14'})});
  const activated=await api(parent,'/api/studio/activate',{method:'POST',body:JSON.stringify({activationCode:registered.body.state.activationCode,licenseId:license.id,terminalName:'Parent screen'})});
  assert.equal(activated.status,200);
  const terminalId=activated.body.activation.terminalId;
  assert.equal((await api(parent,`/api/org/terminals/${terminalId}/location`,{method:'PUT',body:JSON.stringify({latitude:-12.94,longitude:-38.49})})).status,200);
  const parentMap=await api(admin,`/api/admin/terminal-map?organizationId=${parentOrg.id}`);
  assert.equal(parentMap.status,200);
  assert.ok(parentMap.body.terminals.some(t=>t.id===terminalId));
  assert.ok(parentMap.body.terminals.every(t=>t.organization_id===parentOrg.id));
  for(const response of [await api(jar,'/api/studio/terminal-map'),await api(admin,`/api/admin/terminal-map?organizationId=${child.id}`)]){
    assert.equal(response.status,200);
    assert.deepEqual(response.body.terminals,[]);
  }
  const summary=await api(admin,`/api/admin/summary?organizationId=${child.id}`);
  assert.equal(summary.status,200);
  assert.equal(summary.body.summary.active_terminals,0);
  assert.equal(summary.body.summary.total_licenses,0);
}));

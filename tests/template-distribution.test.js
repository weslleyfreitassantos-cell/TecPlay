const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {createApp}=require('../src/server');
const {get,run}=require('../src/db');

test('canvas editável e distribuição respeitam empresa, plano e papel',async()=>{
  const runtime=await createApp({dbPath:':memory:',sessionSecret:crypto.randomUUID(),seed:true});
  const server=await new Promise(resolve=>{const s=runtime.app.listen(0,'127.0.0.1',()=>resolve(s));});
  const base='http://127.0.0.1:'+server.address().port;
  async function call(path,method='GET',body,cookie){
    const r=await fetch(base+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:body?JSON.stringify(body):undefined});
    return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
  }
  try {
    const admin=await call('/api/auth/login','POST',{email:'admin@techplay.local',password:'TechPlay123!'});
    const tenant=await call('/api/auth/login','POST',{email:'admin@cocacola.local',password:'TechPlay123!'});
    assert.equal(admin.status,200);assert.equal(tenant.status,200);
    const org=await get(runtime.db,"SELECT organization_id FROM memberships WHERE user_id=(SELECT id FROM users WHERE email=?)",['admin@cocacola.local']);
    const other={id:crypto.randomUUID()}; await run(runtime.db,"INSERT INTO organizations(id,name,type,status,created_at,updated_at) VALUES(?,? ,'CUSTOMER','ACTIVE',?,?)",[other.id,'Outra empresa','2026-01-01','2026-01-01']);
    const root='/api/admin/template-distribution';
    assert.equal((await call(root,'GET',null,tenant.cookie)).status,403);
    const plan=await call(root+'/plans','POST',{name:'Plano teste'},admin.cookie);
    assert.equal(plan.status,200);
    const layers=[{type:'text',text:'<Teste & logo>',x:5,y:20,w:80,h:20,color:'#ffffff',size:5},{type:'logo',x:70,y:2,w:25,h:12}];
    const payload={name:'Modelo teste',templateKey:'editable-canvas',orientation:'16:9',layers,audience:'PLANS',planIds:[plan.body.id]};
    assert.equal((await call(root+'/presets','POST',payload,tenant.cookie)).status,403);
    assert.equal((await call(root+'/presets','POST',payload,admin.cookie)).status,200);
    const path='/api/org/content-templates';
    assert.equal((await call(path+'/presets','GET',null,tenant.cookie)).body.presets.length,0);
    assert.equal((await call(root+'/organizations/'+org.organization_id,'PUT',{planId:plan.body.id},admin.cookie)).status,200);
    const presets=(await call(path+'/presets','GET',null,tenant.cookie)).body.presets;
    assert.equal(presets.length,1);assert.equal(presets[0].platform,true);
    assert.equal((await call('/api/organizations/'+other.id+'/content-templates/presets','GET',null,tenant.cookie)).status,403);
    const preview=await call(path+'/preview','POST',payload,tenant.cookie);
    assert.equal(preview.status,200);assert.ok(preview.body.preview_data_url.startsWith('data:image/png;'));
    const created=await call(path,'POST',payload,tenant.cookie);assert.equal(created.status,200);
    const id=created.body.template.id;
    const edited=await call(path+'/'+id,'PUT',{...payload,layers:[{...layers[0],text:'Alterado'},layers[1]]},tenant.cookie);
    assert.equal(edited.status,200);assert.equal(edited.body.template.layers[0].text,'Alterado');
    await call(root+'/organizations/'+org.organization_id,'PUT',{planId:''},admin.cookie);
    assert.equal((await call(path+'/presets','GET',null,tenant.cookie)).body.presets.length,0);
    const invalid=await call(root+'/presets','POST',{...payload,audience:'TYPO'},admin.cookie);
    assert.equal(invalid.status,400);
    const global=await call(root+'/presets','POST',{...payload,audience:'ALL',sourceKey:'promo-offer'},admin.cookie);
    assert.equal(global.status,200);
    const published=(await call(path+'/presets','GET',null,tenant.cookie)).body.presets;
    assert.equal(published[0].sourceKey,'promo-offer');
    const copied=await call(path+'/'+id+'/duplicate','POST',{},tenant.cookie);
    assert.equal(copied.status,200);
    assert.equal(copied.body.template.layers[0].text,'Alterado');
    assert.equal(copied.body.template.layers[1].type,'logo');
  } finally {await new Promise(r=>server.close(r));await new Promise(r=>runtime.db.close(r));}
});



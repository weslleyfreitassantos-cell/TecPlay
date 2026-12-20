const assert = require('node:assert/strict');
const test = require('node:test');
const {createApp}=require('../src/server');
const {run}=require('../src/db');
test('distribution balances, reversals, audit and scope',async()=>{
  const runtime=await createApp({dbPath:':memory:',sessionSecret:'test-secret',seed:true});
  const server=await new Promise(resolve=>{const s=runtime.app.listen(0,'127.0.0.1',()=>resolve(s));});
  const base='http://127.0.0.1:'+server.address().port;
  const call=async(jar,path,body)=>{
    const r=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(jar.cookie?{Cookie:jar.cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
    if(r.headers.get('set-cookie'))jar.cookie=r.headers.get('set-cookie').split(';')[0];
    return {status:r.status,body:await r.json()};
  };
  try {
    const parent={},other={};
    assert.equal((await call(parent,'/api/auth/login',{email:'admin@cocacola.local',password:'TechPlay123!'})).status,200);
    assert.equal((await call(other,'/api/auth/register',{name:'Outro',companyName:'Outra conta',email:'other@distribution.local',password:'senha-longa-123',passwordConfirm:'senha-longa-123'})).status,201);
    const child=await call(parent,'/api/org/children',{name:'Wellness teste'});
    assert.equal(child.status,200);
    const childId=child.body.organization.id;
    const initial=await call(parent,'/api/license-distribution');
    assert.equal(initial.status,200);
    const rootId=initial.body.root.id;
    const before=initial.body.companies.find(c=>c.id===rootId).total;
    const transfer={organizationId:rootId,childId,direction:'assign',quantity:2};
    assert.equal((await call(other,'/api/license-distribution',transfer)).status,403);
    assert.equal((await call(parent,'/api/license-distribution',transfer)).status,200);
    let data=(await call(parent,'/api/license-distribution')).body;
    assert.equal(data.companies.find(c=>c.id===rootId).total,before-2);
    assert.equal(data.companies.find(c=>c.id===childId).total,2);
    assert.equal(data.history[0].metadata.quantity,2);
    assert.ok(data.history[0].actor_name);
    assert.equal((await call(parent,'/api/license-distribution',{...transfer,direction:'return',quantity:1})).status,200);
    data=(await call(parent,'/api/license-distribution')).body;
    assert.equal(data.companies.find(c=>c.id===rootId).total,before-1);
    assert.equal(data.history[0].metadata.toId,rootId);
    assert.equal((await call(parent,'/api/license-distribution',{...transfer,quantity:100000})).status,409);
    assert.equal((await call(parent,'/api/license-distribution')).body.historyTotal,data.historyTotal);
    await run(runtime.db,"UPDATE licenses SET status='ACTIVE' WHERE allocated_organization_id=?",[childId]);
    const pending=await call(parent,'/api/license-distribution',{...transfer,direction:'return',quantity:1});
    assert.equal(pending.body.preview,true);
    assert.equal((await call(parent,'/api/license-distribution')).body.historyTotal,data.historyTotal);
    assert.equal((await call(parent,'/api/license-distribution',{...transfer,direction:'return',quantity:1,confirmActive:true})).status,200);
    assert.equal((await call({},'/api/license-distribution')).status,401);
  } finally { await new Promise(resolve=>server.close(resolve)); await runtime.close(); }
});

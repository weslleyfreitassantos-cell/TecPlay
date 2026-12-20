const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');
const { userCompanyLabels } = require('../src/shared/user-link-scope');

test('administrador vincula contas do ramo; editor e outras empresas são bloqueados', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s=runtime.app.listen(0,'127.0.0.1',()=>resolve(s)); });
  const base='http://127.0.0.1:'+server.address().port;
  const call=(path,body,cookie)=>fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const login=async(email,password)=>{const r=await call('/api/auth/login',{email,password});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0];};
  try {
    const root=await get(runtime.db,"SELECT u.*,m.organization_id AS org FROM users u JOIN memberships m ON m.user_id=u.id WHERE u.email='admin@cocacola.local' LIMIT 1");
    const stamp=new Date().toISOString(), a=randomUUID(), b=randomUUID(), account=randomUUID();
    for(const id of [a,b])await run(runtime.db,"INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES(?,?,?,'LINKED','ACTIVE',?,?)",[id,id,root.org,stamp,stamp]);
    await run(runtime.db,"INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES(?,?,?,?,?,?,'TENANT_ADMIN','ACTIVE',?,?)",[account,root.customer_id,a,'Filial','filial-test',root.password_hash,stamp,stamp]);
    await run(runtime.db,"INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,'EDITOR',?)",[account,a,stamp]);
    const admin=await login('admin@cocacola.local','TechPlay123!');
    assert.equal((await call('/api/org/switch',{organizationId:b},admin)).status,200);
    const list=await (await call('/api/org/users/available',null,admin)).json();
    assert.ok(list.users.some(u=>u.id===account));
    assert.deepEqual(list.users.find(u=>u.id===account).organization_names,[a]);
    const editor=await login('filial-test','TechPlay123!');
    assert.equal((await call('/api/org/users/available',null,editor)).status,403);
    assert.equal((await call('/api/org/users/link',{userId:account,role:'EDITOR'},editor)).status,403);
    const foreignCustomer=randomUUID(), foreignOrg='customer-'+foreignCustomer, foreignUser=randomUUID();
    await run(runtime.db,"INSERT INTO customers(id,name,slug,status,created_at,updated_at) VALUES(?,?,?,'ACTIVE',?,?)",[foreignCustomer,'Outra',foreignCustomer,stamp,stamp]);
    await run(runtime.db,"INSERT INTO organizations(id,name,type,status,created_at,updated_at) VALUES(?,?,'CUSTOMER','ACTIVE',?,?)",[foreignOrg,'Outra',stamp,stamp]);
    await run(runtime.db,"INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES(?,?,?,?,?,?,'TENANT_ADMIN','ACTIVE',?,?)",[foreignUser,foreignCustomer,foreignOrg,'Outra','outra-test',root.password_hash,stamp,stamp]);
    await run(runtime.db,"INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,'ADMIN',?)",[foreignUser,foreignOrg,stamp]);
    const other={id:foreignUser};
    assert.equal((await call('/api/org/users/link',{userId:other.id,role:'EDITOR'},admin)).status,404);
    assert.equal((await call('/api/org/users/link',{userId:account,role:'EDITOR'},admin)).status,200);
    assert.equal((await get(runtime.db,'SELECT role FROM memberships WHERE user_id=? AND organization_id=?',[account,b])).role,'EDITOR');
    const labels=await userCompanyLabels(runtime.db,[{id:account}],b);
    assert.deepEqual(labels[0].company_names,[a,b].sort((x,y)=>x.localeCompare(y)));
    const selected=await (await call('/api/org/users',null,admin)).json();
    assert.deepEqual(selected.users.find(u=>u.id===account).company_names,labels[0].company_names);
    const superAdmin=await login('admin@techplay.local','TechPlay123!');
    const superList=await call('/api/organizations/'+a+'/available-users',null,superAdmin);
    assert.equal(superList.status,200);
    assert.ok((await superList.json()).users.length>0);
  } finally {await new Promise(resolve=>server.close(resolve));await runtime.close();}
});

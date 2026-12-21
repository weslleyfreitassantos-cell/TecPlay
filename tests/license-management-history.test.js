const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/server');
test('license changes retain dated billing history and validity', async () => {
  const runtime = await createApp({dbPath:':memory:',sessionSecret:'test-secret',seed:true,trialDays:0});
  const server = await new Promise(resolve=>{const s=runtime.app.listen(0,'127.0.0.1',()=>resolve(s));});
  const base='http://127.0.0.1:'+server.address().port;
  const call=async(path,method='GET',body,cookie)=>{
    const res=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
    return {status:res.status,body:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]};
  };
  try {
    const signup=await call('/api/auth/register','POST',{name:'Ana',companyName:'Teste',email:'ana@teste.local',password:'senha-longa-123',passwordConfirm:'senha-longa-123'});
    const login=await call('/api/auth/login','POST',{email:'admin@techplay.local',password:'TechPlay123!'});
    const id=signup.body.user.customerId, cookie=login.cookie, path='/api/admin/customers/'+id;
    const until='2030-01-01T00:00:00.000Z';
    assert.equal((await call(path+'/licenses','PATCH',{totalLicenses:3,validUntil:until},cookie)).status,200);
    assert.equal((await call(path+'/licenses','PATCH',{totalLicenses:2},cookie)).status,200);
    assert.equal((await call(path+'/licenses','PATCH',{totalLicenses:2},cookie)).status,200);
    assert.equal((await call(path+'/licenses','PATCH',{totalLicenses:4,validUntil:'invalid'},cookie)).status,400);
    const history=await call(path+'/license-history','GET',null,cookie);
    assert.equal(history.status,200);
    assert.equal(history.body.total,2);
    assert.deepEqual(history.body.entries.map(e=>e.metadata.quantity),[-1,3]);
    assert.equal(history.body.entries[1].metadata.validUntil,until);
    assert.ok(history.body.entries[1].actor_name);
    assert.equal((await call(path+'/license-history')).status,401);
  } finally { await new Promise(resolve=>server.close(resolve)); await runtime.close(); }
});

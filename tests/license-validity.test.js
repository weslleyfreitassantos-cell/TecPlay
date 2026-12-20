const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/server');
const { all } = require('../src/db');

test('validade por licença ou empresa preserva o escopo e registra alterações', async () => {
  const runtime=await createApp({dbPath:':memory:',sessionSecret:'test-secret',seed:true,trialDays:0});
  const server=await new Promise(resolve=>{const s=runtime.app.listen(0,'127.0.0.1',()=>resolve(s));});
  const base='http://127.0.0.1:'+server.address().port;
  const call=async(path,method='GET',body,cookie)=>{
    const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
    return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
  };
  try {
    const signup=await call('/api/auth/register','POST',{name:'Ana',companyName:'Teste',email:'ana@validade.local',password:'senha-longa-123',passwordConfirm:'senha-longa-123'});
    const login=await call('/api/auth/login','POST',{email:'admin@techplay.local',password:'TechPlay123!'});
    const id=signup.body.user.customerId, cookie=login.cookie;
    await call('/api/admin/customers/'+id+'/licenses','PATCH',{totalLicenses:3},cookie);
    const path='/api/admin/organizations/customer-'+id+'/license-validity';
    const licenses=(await call(path,'GET',null,cookie)).body.licenses;
    assert.equal(licenses.length,3);
    const period={type:'TRIAL',validFrom:'2030-01-01T00:00:00Z',validUntil:'2030-02-01T00:00:00Z'};
    assert.equal((await call(path,'PATCH',{...period,licenseIds:[licenses[0].id]},cookie)).body.updated,1);
    let rows=await all(runtime.db,'SELECT * FROM licenses WHERE customer_id=? ORDER BY license_number',[id]);
    assert.equal(rows.filter(l=>l.license_type==='TRIAL').length,1);
    assert.equal((await call(path,'PATCH',{...period,licenseIds:['missing']},cookie)).status,409);
    assert.equal((await call(path,'PATCH',{...period,validUntil:period.validFrom,all:true},cookie)).status,400);
    assert.equal((await call(path,'PATCH',{...period,all:true},cookie)).body.updated,3);
    assert.equal((await call(path,'PATCH',{...period,all:true})).status,401);
    const audit=await all(runtime.db,"SELECT * FROM audit_logs WHERE action='LICENSE_VALIDITY_CHANGED' AND customer_id=?",[id]);
    assert.equal(audit.length,4);
    assert.equal((await call(path,'PATCH',{type:'STANDARD',validFrom:period.validFrom,all:true},cookie)).body.updated,3);
    rows=await all(runtime.db,'SELECT * FROM licenses WHERE customer_id=?',[id]);
    assert.ok(rows.every(l=>l.license_type==='STANDARD' && l.expires_at===null && l.valid_until===null));
  } finally {await new Promise(resolve=>server.close(resolve));await runtime.close();}
});

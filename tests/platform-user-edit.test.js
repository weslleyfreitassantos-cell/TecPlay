const test=require('node:test'),assert=require('node:assert/strict');
const {createApp}=require('../src/server');
test('edição global exige superadmin e protege a própria conta',async()=>{
  const runtime=await createApp({dbPath:':memory:',sessionSecret:'test-secret',seed:true,trialDays:0});
  const server=await new Promise(resolve=>{const s=runtime.app.listen(0,'127.0.0.1',()=>resolve(s));});
  const base='http://127.0.0.1:'+server.address().port;
  const call=async(path,method='GET',body,cookie)=>{
    const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
    return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
  };
  try{
    const signup=await call('/api/auth/register','POST',{name:'Ana',companyName:'Teste',email:'ana@teste.local',password:'senha-longa-123',passwordConfirm:'senha-longa-123'});
    const admin=await call('/api/auth/login','POST',{email:'admin@techplay.local',password:'TechPlay123!'});
    const path='/api/admin/users/'+signup.body.user.id;
    const body={name:'Ana Editada',email:'ana@teste.local',status:'SUSPENDED'};
    assert.equal((await call(path,'PATCH',body,signup.cookie)).status,403);
    assert.equal((await call(path,'PATCH',body,admin.cookie)).status,200);
    assert.equal((await call('/api/admin/users/'+admin.body.user.id,'PATCH',{name:admin.body.user.name,email:admin.body.user.email,status:'SUSPENDED'},admin.cookie)).status,409);
  }finally{await new Promise(resolve=>server.close(resolve));await runtime.close();}
});

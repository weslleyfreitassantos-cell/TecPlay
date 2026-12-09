const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const {createApp} = require('../src/server');
const {run,get} = require('../src/db');
const {trustedEmail,googleReferenceTime} = require('../src/google-login');

test('Google OAuth: existing account, browser binding, tab isolation, replay, rejection', async () => {
  const keys = crypto.generateKeyPairSync('rsa',{modulusLength:2048});
  const jwk = {...keys.publicKey.export({format:'jwk'}),kid:'key',alg:'RS256'};
  const origin = 'http://127.0.0.1';
  let claims, badSignature = false, calls = 0, providerOffset = 0;
  const http = async (url, options) => {
    if (url.endsWith('/certs')) return Response.json({keys:[jwk]});
    assert.equal(url,'https://oauth2.googleapis.com/token');
    assert.equal(options.body.get('client_secret'),'test-secret');
    assert.equal(options.body.get('redirect_uri'),origin+'/api/v1/auth/oauth/google/callback');
    assert.ok(options.body.get('code_verifier'));
    calls++;
    const h = Buffer.from(JSON.stringify({alg:'RS256',kid:'key'})).toString('base64url');
    const p = Buffer.from(JSON.stringify(claims)).toString('base64url');
    const sig = crypto.sign('RSA-SHA256',Buffer.from(h+'.'+p),keys.privateKey).toString('base64url');
    return Response.json({id_token:h+'.'+p+'.'+(badSignature ? 'AAAA' : sig)},{headers:{Date:new Date(Date.now()+providerOffset*1000).toUTCString()}});
  };
  const runtime = await createApp({dbPath:':memory:',persistSessions:false,sessionSecret:crypto.randomUUID(),googleOAuth:{clientId:'test-id',clientSecret:'test-secret',origin},googleOAuthFetch:http});
  const server = await new Promise(resolve => {const s=runtime.app.listen(0,'127.0.0.1',()=>resolve(s));});
  const base='http://127.0.0.1:'+server.address().port;
  const jar = {};
  const api=async(path, opts={}, browser=jar)=>{
    const response=await fetch(base+path,{...opts,redirect:'manual',headers:{'Content-Type':'application/json',...(browser.cookie?{Cookie:browser.cookie}:{}),...(opts.headers||{})}});
    if(response.headers.get('set-cookie')) browser.cookie=response.headers.get('set-cookie').split(';')[0];
    return response;
  };
  const tab='tab-google-01', other='tab-other-02';
  const start=async(overrides={})=>{
    const r=await api('/api/v1/auth/oauth/google/start?tab='+tab);
    assert.equal(r.status,303);
    const u=new URL(r.headers.get('location'));
    assert.equal(u.hostname,'accounts.google.com');
    assert.equal(u.searchParams.get('code_challenge_method'),'S256');
    const now=Math.floor(Date.now()/1000);
    claims={iss:'https://accounts.google.com',aud:'test-id',iat:now,exp:now+300,nonce:u.searchParams.get('nonce'),sub:'google-user-1',email:'example@gmail.com',email_verified:true,...overrides};
    return '/api/v1/auth/oauth/google/callback?code=code&state='+u.searchParams.get('state');
  };
  const me=async(t)=> (await (await api('/api/auth/me',{headers:{'X-TecPlay-Tab':t}})).json()).user;
  try {
    const status=await api('/api/auth/google/status');
    assert.equal((await status.json()).enabled,true);
    const rejectedHost = await new Promise((resolve,reject)=>{
      require('node:http').get(base+'/api/auth/google/status',{headers:{Host:'untrusted.example'}},r=>{
        let body='';r.on('data',c=>body+=c);r.on('end',()=>resolve(JSON.parse(body)));
      }).on('error',reject);
    });
    assert.equal(rejectedHost.enabled,false);
    const registration=await api('/api/auth/register',{method:'POST',headers:{'X-TecPlay-Tab':other},body:JSON.stringify({name:'Test User',companyName:'Test Company',email:'example@gmail.com',password:'TestPassword123',passwordConfirm:'TestPassword123'})});
    assert.equal(registration.status,201);
    const original=(await registration.json()).user;
    const path=await start();
    const invalid=await api(path,{}, {});
    assert.match(invalid.headers.get('location'),/failed$/);
    assert.equal(calls,0);
    const valid=await api(path);
    assert.equal(valid.headers.get('location'),origin+'/');
    assert.equal((await me(tab)).id,original.id);
    assert.equal((await me(other)).id,original.id);
    assert.match((await api(path)).headers.get('location'),/failed$/);
    assert.equal(calls,1);
    await api('/api/auth/logout',{method:'POST',headers:{'X-TecPlay-Tab':tab}});
    assert.equal(await me(tab),null);
    assert.ok(await me(other));
    assert.match((await api(await start({sub:'different-google-sub'}))).headers.get('location'),/denied$/);
    assert.match((await api(await start({email_verified:false}))).headers.get('location'),/denied$/);
    assert.match((await api(await start({nonce:'wrong'}))).headers.get('location'),/failed$/);
    assert.match((await api(await start({aud:'wrong'}))).headers.get('location'),/failed$/);
    assert.match((await api(await start({email:'unknown@gmail.com'}))).headers.get('location'),/denied$/);
    badSignature=true;
    assert.match((await api(await start())).headers.get('location'),/failed$/);
    badSignature=false;
    providerOffset=380;
    const shiftedNow=Math.floor(Date.now()/1000)+providerOffset;
    assert.equal((await api(await start({iat:shiftedNow,exp:shiftedNow+300}))).headers.get('location'),origin+'/');
    await api('/api/auth/logout',{method:'POST',headers:{'X-TecPlay-Tab':tab}});
    // This token looks unexpired on the slow host but has expired at Google.
    assert.match((await api(await start({iat:shiftedNow-300,exp:shiftedNow-1}))).headers.get('location'),/failed$/);
    assert.match((await api(await start({iat:shiftedNow+120,exp:shiftedNow+300}))).headers.get('location'),/failed$/);
    providerOffset=1000;
    assert.match((await api(await start())).headers.get('location'),/failed$/);
    providerOffset=0;
    await run(runtime.db,'UPDATE users SET status=? WHERE id=?',['SUSPENDED',original.id]);
    assert.match((await api(await start())).headers.get('location'),/denied$/);
    await run(runtime.db,'UPDATE users SET status=?, role=? WHERE id=?',['ACTIVE','SUPER_ADMIN',original.id]);
    assert.match((await api(await start())).headers.get('location'),/denied$/);
    assert.equal(await me(tab),null);
    assert.equal((await get(runtime.db,'SELECT count(*) AS n FROM google_login_identities')).n,1);
  } finally {await new Promise(resolve=>server.close(resolve));await runtime.close();}
});
test('Google is authoritative only for verified Gmail or matching Workspace',()=>{
  assert.equal(trustedEmail({email:'test@gmail.com',email_verified:true}),'test@gmail.com');
  assert.equal(trustedEmail({email:'test@company.com',email_verified:true,hd:'company.com'}),'test@company.com');
  assert.equal(trustedEmail({email:'test@company.com',email_verified:true}),null);
  assert.equal(trustedEmail({email:'test@company.com',email_verified:true,hd:'elsewhere.com'}),null);
});

test('provider clock correction remains bounded and does not extend token lifetime',()=>{
  const local=Date.parse('2026-12-09T02:52:40Z');
  const r=new Response(null,{headers:{Date:new Date(local+380000).toUTCString()}});
  assert.equal(googleReferenceTime(r,local),Math.floor(local/1000)+380);
  assert.throws(()=>googleReferenceTime(new Response(null,{headers:{Date:new Date(local+901000).toUTCString()}}),local),/Clock drift excessive/);
  assert.equal(googleReferenceTime(new Response(null),local),Math.floor(local/1000));
});

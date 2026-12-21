const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const crypto = require('node:crypto'), cp = require('node:child_process'), assert = require('node:assert/strict');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-dashboard-alerts-'));
for (const name of ['MEDIA_DATA_DIR','WHITE_LABEL_DATA_DIR','STUDIO_BRANDING_DATA_DIR','ORGANIZATION_BRANDING_DATA_DIR','DOTENV_CONFIG_PATH']) process.env[name] = path.join(scratch,name);
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');
const output = path.resolve(__dirname,'../docs/evidence/dashboard-alerts-' + Date.now());
const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
async function wait(fn) { for(let i=0;i<150;i++){try{const x=await fn();if(x)return x;}catch{}await sleep(200);}throw Error('Tempo esgotado'); }
let runtime, server, chrome, ws;
(async()=>{
  runtime=await createApp({dbPath:':memory:',sessionSecret:crypto.randomUUID(),seed:true});
  const db=runtime.db, org=await get(db,"SELECT id FROM organizations WHERE type='CUSTOMER' LIMIT 1");
  const customer=await get(db,"SELECT id FROM customers WHERE 'customer-' || id=?",[org.id]);
  const now=new Date().toISOString(), past=new Date(Date.now()-3600000).toISOString(), soon=new Date(Date.now()+86400000).toISOString();
  await run(db,'INSERT INTO licenses(id,customer_id,license_number,status,valid_until,owner_organization_id,allocated_organization_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',
    ['alert-license',customer.id,'TEST-ALERT','ACTIVE',soon,org.id,org.id,now,now]);
  await run(db,'INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
    ['alert-screen',customer.id,org.id,'alert-license','Tela de teste','ACTIVE',now,now]);
  await run(db,'INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,status,last_seen_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
    ['alert-device',customer.id,org.id,'alert-screen','alert-uuid','Test','Test','14','AUTHORIZED',past,now,now]);
  server=await new Promise(resolve=>{const s=runtime.app.listen(0,'127.0.0.1',()=>resolve(s));});
  const url='http://127.0.0.1:'+server.address().port;
  const executable=process.env.TECPLAY_CHROME_PATH || path.join(process.env.LOCALAPPDATA,'Google/Chrome/Application/chrome.exe');
  const profile=path.join(scratch,'chrome');
  chrome=cp.spawn(executable,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
  const port=await wait(()=>fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]);
  const target=await (await fetch('http://127.0.0.1:'+port+'/json/new?'+encodeURIComponent(url),{method:'PUT'})).json();
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let sequence=0, exceptions=0;const pending=new Map();
  ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.method==='Runtime.exceptionThrown')exceptions++;if(pending.has(msg.id)){const [resolve,reject]=pending.get(msg.id);pending.delete(msg.id);msg.error?reject(Error(msg.error.message)):resolve(msg.result);}};
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,[resolve,reject]);ws.send(JSON.stringify({id,method,params}));});
  const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||'Evaluation failed');return result.result.value;};
  await send('Runtime.enable');await send('Page.enable');
  await wait(()=>evaluate("typeof request === 'function'"));
  await evaluate("(()=>{preloadLoginMap=()=>Promise.resolve(false);scheduleIdleMapLibrary=()=>{};ensureDashboardMapLibrary=()=>Promise.resolve(false);preloadDashboardMap=()=>Promise.resolve(false);initDashboardWidgets=()=>{};return true})()");
  await evaluate("(async()=>{const d=await request('/api/auth/login',{method:'POST',body:JSON.stringify({email:'admin@cocacola.local',password:'TechPlay123!'})});state.user=d.user;state.view='overview';await showApp();return true})()");
  await wait(()=>evaluate("dashboardAlertState.status==='ready' && !!document.querySelector('[data-dashboard-alert-kind=screen]')"));
  fs.mkdirSync(output,{recursive:true});
  const results=[];
  for(const width of [1366,390,375]) for(const language of ['pt','en','es']) {
    await send('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:width<640});
    const result=await evaluate("(async()=>{applyLanguage("+JSON.stringify(language)+");await renderViewQueued();return {width:innerWidth,scroll:document.documentElement.scrollWidth}})()");
    await wait(()=>evaluate("dashboardAlertState.status==='ready' && !!document.querySelector('[data-dashboard-alert-kind=license]')"));
    assert.ok(result.scroll<=result.width,JSON.stringify(result));
    const check=await evaluate("(()=>{const p=document.querySelector('[data-dashboard-alerts]');return {screens:p.querySelectorAll('[data-dashboard-alert-kind=screen]').length,licenses:p.querySelectorAll('[data-dashboard-alert-kind=license]').length}})()");
    assert.ok(check.screens>0 && check.licenses>0);results.push({width,language,...check});
    if(language==='pt'){
      const clip=await evaluate("(()=>{const r=document.querySelector('.dashboard-fleet-panel').getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()");
      const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip});
      fs.writeFileSync(path.join(output,'fleet-'+width+'.png'),Buffer.from(shot.data,'base64'));
    }
  }
  await evaluate("(()=>{const original=request;let fail=true;request=(url,...args)=>{if(fail && String(url).includes('/dashboard-alerts')){fail=false;return Promise.reject(Error('test'))}return original(url,...args)};startDashboardAlerts(false);return true})()");
  await wait(()=>evaluate("dashboardAlertState.status==='error' && !!document.querySelector('[data-dashboard-alert-retry]')"));
  await evaluate("document.querySelector('[data-dashboard-alert-retry]').click();true");
  await wait(()=>evaluate("dashboardAlertState.status==='ready' && !!document.querySelector('[data-dashboard-alert-kind=screen]')"));
  await evaluate("document.querySelector('[data-dashboard-alert-kind=screen]').click();true");
  await wait(()=>evaluate("state.view==='terminals' && document.querySelector('[data-terminal-id=alert-screen]')===document.activeElement"));
  await evaluate("(async()=>{state.view='overview';await renderViewQueued();return true})()");
  await wait(()=>evaluate("!!document.querySelector('[data-dashboard-alert-kind=license]')"));
  await evaluate("document.querySelector('[data-dashboard-alert-kind=license]').click();true");
  await wait(()=>evaluate("state.view==='licenses' && !!document.querySelector('.dashboard-alert-license-context')"));
  await evaluate("document.getElementById('logoutBtn').click();true");
  await wait(()=>evaluate("!state.user && !document.querySelector('#loginScreen').classList.contains('hidden')"));
  await evaluate("(async()=>{const d=await request('/api/auth/login',{method:'POST',body:JSON.stringify({email:'admin@techplay.local',password:'TechPlay123!'})});state.user=d.user;state.view='overview';await showApp();return true})()");
  await wait(()=>evaluate("dashboardAlertState.status==='ready' && !!document.querySelector('[data-dashboard-alert-kind=screen]')"));
  await evaluate("document.querySelector('[data-dashboard-alert-kind=screen]').click();true");
  await wait(()=>evaluate("state.view==='terminals' && document.querySelector('[data-terminal-id=alert-screen]')===document.activeElement"));
  assert.equal(exceptions,0);
  fs.writeFileSync(path.join(output,'measurements.json'),JSON.stringify({results,exceptions,navigation:'screen and license'},null,2));
  console.log(JSON.stringify({renders:results.length,exceptions,output}));
})().catch(error=>{console.error(error.stack);process.exitCode=1;}).finally(async()=>{
  ws?.close();
  if(chrome && chrome.exitCode === null) { const exited = new Promise(resolve=>chrome.once('exit',resolve)); chrome.kill(); await Promise.race([exited,sleep(3000)]); }
  if(server)await new Promise(resolve=>server.close(resolve));await runtime?.close();
  const root=path.resolve(scratch);
  if(path.dirname(root)===path.resolve(os.tmpdir()) && path.basename(root).startsWith('tecplay-dashboard-alerts-')) {
    try { fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:200}); }
    catch { console.warn('Perfil temporário do Chrome ainda bloqueado pelo sistema: '+root); }
  }
});

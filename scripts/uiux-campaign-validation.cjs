const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const cp = require('node:child_process'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-uiux-'));
for (const [key, name] of Object.entries({ MEDIA_DATA_DIR:'media', WHITE_LABEL_DATA_DIR:'white-label', STUDIO_BRANDING_DATA_DIR:'studio', ORGANIZATION_BRANDING_DATA_DIR:'organizations', DOTENV_CONFIG_PATH:'absent.env' })) process.env[key] = path.join(scratch, name);
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');
const output = path.resolve(__dirname, '../docs/evidence/uiux-campaign-20261220-' + Date.now());
fs.mkdirSync(output);
function contrastRatio(foreground, background) {
  const luminance = color => {
    const rgb = color.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>{const c=v/255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4});
    return 0.2126*rgb[0]+0.7152*rgb[1]+0.0722*rgb[2];
  };
  const a=luminance(foreground),b=luminance(background);
  return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function wait(fn) { for (let i=0;i<150;i++) { try { const v=await fn(); if(v) return v; } catch {} await sleep(200); } throw Error('Tempo esgotado'); }
let chrome, server, runtime, ws;
(async () => {
  runtime = await createApp({ dbPath:':memory:', sessionSecret:crypto.randomUUID(), seed:true });
  server = await new Promise(r => { const s=runtime.app.listen(0,'127.0.0.1',()=>r(s)); });
  const url='http://127.0.0.1:'+server.address().port;
  let cookie='';
  const api=async (route,body,method='POST')=>{
    const form=body instanceof FormData;
    const r=await fetch(url+route,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(!form?{'Content-Type':'application/json'}:{})},...(body?{body:form?body:JSON.stringify(body)}:{})});
    const c=r.headers.get('set-cookie');if(c)cookie=c.split(';')[0];
    const data=await r.json();assert.ok(r.ok,route+' '+r.status);return data;
  };
  await api('/api/auth/login',{email:'admin@cocacola.local',password:'TechPlay123!'});
  const form=new FormData();form.append('files',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')],{type:'image/png'}),'fixture.png');
  const asset=(await api('/api/org/media',form)).assets[0];
  const playlist=(await api('/api/org/playlists',{name:'Fixture playlist',items:[{mediaAssetId:asset.id,durationSeconds:10}]})).playlist;
  const license=(await api('/api/studio/licenses',null,'GET')).licenses.find(l=>l.status==='AVAILABLE');
  const device=await api('/api/player/register',{deviceUuid:'uiux-fixture',manufacturer:'Test',model:'Test',androidVersion:'14'});
  const activation=await api('/api/studio/activate',{activationCode:device.state.activationCode,terminalName:'Fixture screen',licenseId:license.id});
  const screen=await get(runtime.db,'SELECT id,organization_id FROM terminals WHERE id=?',[activation.activation.terminalId]);
  await api('/api/org/terminals/'+screen.id+'/playlist',{playlistId:playlist.id},'PUT');
  const now=new Date().toISOString();
  for(let i=0;i<2;i++)await run(runtime.db,'INSERT INTO playback_events(id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,media_original_filename,media_type,playlist_name,played_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [crypto.randomUUID(),crypto.randomUUID(),screen.organization_id,screen.id,'fixture',playlist.id,playlist.items[0].id,asset.id,asset.original_filename,asset.media_type,playlist.name,now,now]);
  const executable=process.env.TECPLAY_CHROME_PATH || path.join(process.env.LOCALAPPDATA,'Google/Chrome/Application/chrome.exe');
  const profile=path.join(scratch,'profile');
  chrome=cp.spawn(executable,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
  const port=await wait(()=>fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]);
  const target=await (await fetch('http://127.0.0.1:'+port+'/json/new?'+encodeURIComponent(url),{method:'PUT'})).json();
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
  let id=0, exceptions=0, unexpected403=0, consoleErrors=0; const pending=new Map(), deniedPaths=[], exceptionDetails=[], consoleSamples=[];
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown'){exceptions++;exceptionDetails.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)}
    if(m.method==='Runtime.consoleAPICalled' && m.params.type==='error'){consoleErrors++;consoleSamples.push((m.params.stackTrace?.callFrames || []).slice(0,3).map(f=>f.url.split('?')[0].slice(0,160)).join('|')+' '+m.params.args.map(a=>String(a.value || a.description || a.type).slice(0,180).replace(/https?:[^ ]+/g,'[url]')).join(' '))}
    if(m.method==='Network.responseReceived' && m.params.response.status===403){unexpected403++;deniedPaths.push(new URL(m.params.response.url).pathname)}
    if(pending.has(m.id)){const [r,j]=pending.get(m.id);pending.delete(m.id);m.error?j(Error(m.error.message)):r(m.result)}};
  const send=(method,params={})=>new Promise((r,j)=>{const n=++id;pending.set(n,[r,j]);ws.send(JSON.stringify({id:n,method,params}))});
  const evaluate=async expression=>{const x=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(x.exceptionDetails)throw Error(x.exceptionDetails.exception?.description || 'Erro de avaliação');return x.result.value};
  await send('Runtime.enable'); await send('Network.enable'); await send('Page.enable');
  await wait(()=>evaluate("typeof request === 'function' && !!document.querySelector('#loginEmail')"));
  // O teste cobre relatórios e sessão, sem carregar tiles externos do mapa.
  await evaluate("(()=>{preloadLoginMap=()=>Promise.resolve(false);scheduleIdleMapLibrary=()=>{};preloadDashboardMapStyle=()=>Promise.resolve(false);ensureDashboardMapLibrary=()=>Promise.resolve(false);preloadDashboardMap=()=>Promise.resolve(false);initDashboardWidgets=()=>{};return true})()");
  await evaluate("(()=>{window.__failedRequests=[];const original=request;request=async(...args)=>{try{return await original(...args)}catch(e){window.__failedRequests.push({path:String(args[0]).split('?')[0],status:e.status});throw e}};return true})()");
  await evaluate("(async()=>{const d=await request('/api/auth/login',{method:'POST',body:JSON.stringify({email:'admin@cocacola.local',password:'TechPlay123!'})});state.user=d.user;state.view='reports';reportSection='content';await showApp();return true})()");
  const results=[];
  for(const width of [1366,375,390]) for(const theme of ['light','dark']) for(const language of ['pt','en','es']) {
    await send('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:width<640});
    const result=await evaluate("(async()=>{applyTheme("+JSON.stringify(theme)+");applyLanguage("+JSON.stringify(language)+");state.organizationId=null;state.view='reports';reportSection='content';await renderViewQueued();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const root=document.querySelector('#content');return {width:innerWidth,scroll:document.documentElement.scrollWidth,colors:[getComputedStyle(root.querySelector('.content-report-metric small')).color,getComputedStyle(root.querySelector('.content-report-metric')).backgroundColor,getComputedStyle(root.querySelector('.content-report-presets .is-active')).color,getComputedStyle(root.querySelector('.content-report-presets .is-active')).backgroundColor],filters:root.querySelectorAll('[data-exposure-filter]').length,unlabelled:[...root.querySelectorAll('input,select')].filter(e=>!e.closest('label')&&!e.getAttribute('aria-label')).length,plays:state.reportData?.summary?.total_plays,days:state.reportData?.days?.length}})()");
    results.push({viewport:width,theme,language,...result});
    assert.ok(contrastRatio(result.colors[0],result.colors[1])>=4.5 && contrastRatio(result.colors[2],result.colors[3])>=4.5,'Contraste insuficiente '+JSON.stringify(result.colors));
    assert.ok(result.scroll<=result.width, 'Overflow '+JSON.stringify(results.at(-1)));assert.equal(result.filters,3);assert.equal(result.unlabelled,0);assert.equal(result.plays,2);assert.ok(result.days>0);
    if(language==='pt' && width!==390){const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(output,'report-'+width+'-'+theme+'.png'),Buffer.from(shot.data,'base64'),{flag:'wx'})}
  }
  await evaluate("(async()=>{const e=document.querySelector('[data-exposure-filter=assetId]');e.value=e.options[1].value;e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  await wait(()=>evaluate("state.reportData?.filters?.assetId && !!document.querySelector('[data-exposure-filter=assetId]')"));
  assert.equal(await evaluate("state.reportData.summary.total_plays"),2);
  await evaluate("(()=>{window.__downloads=[];const original=URL.createObjectURL;URL.createObjectURL=function(blob){window.__downloads.push(blob);return original.call(URL,blob)};document.querySelectorAll('[data-report-export-format]').forEach(b=>b.click());return true})()");
  await wait(()=>evaluate("window.__downloads.length === 2"));
  const formats=await evaluate("(async()=>Promise.all(window.__downloads.map(async b=>({type:b.type,header:(await b.text()).slice(0,8)}))))()");
  assert.ok(formats[0].type.includes('csv'));assert.ok(formats[1].header.startsWith('%PDF'));
  await evaluate("(async()=>{await openTechPlayModuleEditor('frame');return true})()");
  await wait(()=>evaluate("!!document.querySelector('[name=frameOrientation]')"));
  const orientation=await evaluate("(()=>{const s=document.querySelector('[name=frameOrientation]');s.value='portrait';s.dispatchEvent(new Event('change',{bubbles:true}));return {selected:s.value,visible:[...document.querySelectorAll('[data-frame-layout-card]:not([hidden])')].map(c=>c.dataset.layoutOrientation)}})()");
  assert.equal(orientation.selected,'portrait');assert.ok(orientation.visible.length>0);assert.ok(orientation.visible.every(v=>v==='portrait'));
  await evaluate("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
  await evaluate("(async()=>{state.view='playlists';state.playlistId='"+playlist.id+"';await renderViewQueued();return true})()");
  const editorChecks=[];
  for(const width of [1366,375,390]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:width<640});
    const check=await evaluate("(()=>{const m=document.querySelector('.playlist-more-sources');if(m)m.open=true;const r=m?.querySelector('.playlist-more-sources-menu')?.getBoundingClientRect();return {width:innerWidth,scroll:document.documentElement.scrollWidth,menu:!!m,menuLeft:r?.left,menuRight:r?.right,collapsed:document.querySelector('#appShell').classList.contains('sidebar-collapsed')}})()");
    editorChecks.push(check);assert.ok(check.scroll<=check.width);if(width<640)assert.equal(check.collapsed,true);
    if(check.menu)assert.ok(check.menuLeft>=0 && check.menuRight<=width+1,'Menu fora da tela');
  }
  await evaluate("(async()=>{state.view='reports';state.playlistId=null;reportSection='content';await renderViewQueued();return true})()");
  const keyboard=await evaluate("(()=>{const trigger=document.querySelector('#userProfileTrigger');trigger.click();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));const menuClosed=!document.querySelector('#userProfileMenu').classList.contains('is-open');openModal('Teste','<input name=fixture>','Fechar',()=>{});const modal=document.querySelector('#activeModal');const focused=modal.contains(document.activeElement);document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return {menuClosed,focused,modalClosed:!document.querySelector('#activeModal')}})()");
  assert.deepEqual(keyboard,{menuClosed:true,focused:true,modalClosed:true});
  await evaluate("(()=>{const b=document.createElement('button');b.id='keyboard-opener';document.querySelector('#content').prepend(b);b.focus();openModal('Teste','<input name=fixture>','Fechar',()=>{});return true})()");
  const press = async (key, code, modifiers=0) => {
    await send('Input.dispatchKeyEvent',{type:'keyDown',key,code,modifiers});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key,code,modifiers});
  };
  await press('Tab','Tab',8);
  assert.equal(await evaluate("document.querySelector('#activeModal').contains(document.activeElement)"),true);
  await press('Tab','Tab');
  assert.equal(await evaluate("document.querySelector('#activeModal').contains(document.activeElement)"),true);
  await press('Escape','Escape');
  assert.equal(await evaluate("!document.querySelector('#activeModal') && document.activeElement.id === 'keyboard-opener'"),true);
  await evaluate("document.querySelector('#keyboard-opener').remove();true");
  await evaluate("(()=>{const b=document.createElement('button');b.id='special-opener';b.textContent='Teste';document.querySelector('#content').prepend(b);b.focus();renderTechPlayTikTokModal([]);return true})()");
  await wait(()=>evaluate("!!document.querySelector('.techplay-tiktok-modal') && document.querySelector('.techplay-tiktok-modal').contains(document.activeElement)"));
  await evaluate("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
  await wait(()=>evaluate("!document.querySelector('.techplay-tiktok-modal') && document.activeElement.id==='special-opener'"));
  await evaluate("document.querySelector('#special-opener').remove();true");
  await evaluate("(()=>{openModal('Teste','<input name=fixture>','Fechar',()=>{});const d=document.createElement('dialog');d.id='account-fixture';d.textContent='fixture';document.body.append(d);d.showModal();document.getElementById('logoutBtn').click();return true})()");
  await wait(()=>evaluate("!state.user && !document.querySelector('#account-fixture') && !document.querySelector('#activeModal') && !document.querySelector('#loginScreen').classList.contains('hidden') && document.querySelector('#appShell').classList.contains('hidden')"));
  await evaluate("(async()=>{const d=await request('/api/auth/login',{method:'POST',body:JSON.stringify({email:'admin@techplay.local',password:'TechPlay123!'})});state.user=d.user;state.view='customers';await showApp();return true})()");
  await evaluate("(async()=>{state.view='customers';await renderViewQueued();return true})()");
  const companyCheck=await evaluate("(()=>{const m=document.querySelector('.company-directory-actions-menu');if(m)m.open=true;return {menu:!!m,actions:m?.querySelectorAll('button').length,scroll:document.documentElement.scrollWidth,width:innerWidth}})()");
  assert.equal(companyCheck.menu,true);assert.ok(companyCheck.actions>=3);assert.ok(companyCheck.scroll<=companyCheck.width);
  assert.equal(await evaluate("state.lastPlaylistId === null && !tenantDomainWizard && !document.querySelector('dialog[open]')"),true);
  await evaluate("(()=>{state.organizationId='previous';state.organizationName='Previous';state.organizationTab='white-label';state.organizationReturnView='customers';state.platformAdminOrganizationId='previous';document.getElementById('logoutBtn').click();return true})()");
  await wait(()=>evaluate("!state.user && !document.querySelector('#loginScreen').classList.contains('hidden')"));
  const cleanSession = "state.organizationId === null && state.organizationName === '' && state.organizationTab === 'summary' && state.organizationReturnView === null && state.platformAdminOrganizationId === null && state.view === 'overview'";
  assert.equal(await evaluate(cleanSession),true);
  await evaluate("(async()=>{const d=await request('/api/auth/login',{method:'POST',body:JSON.stringify({email:'admin@cocacola.local',password:'TechPlay123!'})});state.user=d.user;await showApp();return true})()");
  assert.equal(await evaluate("state.view === 'overview' && state.user.role === 'TENANT_ADMIN'"),true);
  await evaluate("(async()=>{await loadTenantDomainView();return true})()");
  assert.equal(await evaluate("tenantDomainWizard === null"),true);
  await evaluate("document.getElementById('logoutBtn').click();true");
  await wait(()=>evaluate("!state.user && !document.querySelector('#loginScreen').classList.contains('hidden')"));
  await evaluate("(async()=>{const d=await request('/api/auth/login',{method:'POST',body:JSON.stringify({email:'admin@techplay.local',password:'TechPlay123!'})});state.user=d.user;await showApp();return true})()");
  assert.equal(await evaluate("state.view === 'overview' && state.user.role === 'SUPER_ADMIN'"),true);
  for (const width of [375,390]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:true});
    const mobile = await evaluate("(()=>{const shell=document.querySelector('#appShell'),toggle=shell.querySelector('[data-action=toggle-sidebar]');if(!shell.classList.contains('sidebar-collapsed'))toggle.click();toggle.click();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return {collapsed:shell.classList.contains('sidebar-collapsed'),scroll:document.documentElement.scrollWidth,width:innerWidth}})()");
    assert.ok(mobile.collapsed && mobile.scroll<=mobile.width,'Menu mobile');
  }
  const failedRequests=await evaluate("window.__failedRequests");
  fs.writeFileSync(path.join(output,'measurements.json'),JSON.stringify({results,formats,editorChecks,companyCheck,keyboard,orientation,exceptions,consoleErrors,unexpected403,deniedPaths,exceptionDetails,consoleSamples,failedRequests},null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({renders:results.length,exceptions,unexpected403,output}));
  assert.equal(exceptions,0);assert.equal(consoleErrors,0);assert.equal(unexpected403,0);
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(async()=>{ws?.close();chrome?.kill();if(server)await new Promise(r=>server.close(r));await runtime?.close()});


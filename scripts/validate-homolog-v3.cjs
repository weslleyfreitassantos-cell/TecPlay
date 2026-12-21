const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const base='http://127.0.0.1:3211',password=process.env.TECPLAY_HOMOLOG_PASSWORD;
if(!password)throw Error('Configure TECPLAY_HOMOLOG_PASSWORD apenas no processo local.');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'tecplay-v3-browser-'));
const output=path.resolve(__dirname,'../docs/evidence/homolog-v3-local');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(fn){for(let i=0;i<150;i++){try{const v=await fn();if(v)return v;}catch{}await sleep(200);}throw Error('Tempo esgotado');}
let chrome,ws;
(async()=>{
 const exe=process.env.TECPLAY_CHROME_PATH||path.join(process.env.LOCALAPPDATA,'Google/Chrome/Application/chrome.exe');
 chrome=cp.spawn(exe,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
 const port=await wait(()=>fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]);
 const target=await (await fetch('http://127.0.0.1:'+port+'/json/new?'+encodeURIComponent(base),{method:'PUT'})).json();
 ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 let seq=0,exceptions=0;const pending=new Map();
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')exceptions++;if(pending.has(m.id)){const [r,j]=pending.get(m.id);pending.delete(m.id);m.error?j(Error(m.error.message)):r(m.result);}};
 const send=(method,params={})=>new Promise((r,j)=>{const id=++seq;pending.set(id,[r,j]);ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error('Falha na tela');return r.result.value;};
 await send('Runtime.enable');await send('Page.enable');
 await wait(()=>evaluate("typeof request==='function' && !!document.querySelector('#loginPassword')"));
 await evaluate("(()=>{document.querySelector('#loginEmail').value='admin.demo@homolog.local';document.querySelector('#loginPassword').value="+JSON.stringify(password)+";document.querySelector('#loginForm').requestSubmit();return true})()");
 await wait(()=>evaluate("typeof state!=='undefined' && !!state.user && !document.querySelector('#appShell').classList.contains('hidden')"));
 const navigation=await evaluate("[...document.querySelectorAll('[data-view]')].map(e=>e.dataset.view).filter((x,i,a)=>a.indexOf(x)===i)");
 const views=['overview','contents','playlists','terminals','commercial-crm','commercial-campaigns','commercial-profiles','commercial-inventory','programming-calendar','tecplay-filas','analytics-bi','audience-hub','report-center','tenant-personalization','custom-app','domain','licenses','organization-settings'];
 const results=[];fs.mkdirSync(output,{recursive:true});
 for(const width of [375,1366]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:width<640});
  for(const view of views){
   if(!navigation.includes(view)){results.push({view,width,available:false});continue;}
   const result=await evaluate("(async()=>{state.playlistId=null;state.contentSection='files';state.view="+JSON.stringify(view)+";await renderViewQueued();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const c=document.querySelector('#content');return {viewport:innerWidth,scroll:document.documentElement.scrollWidth,content:!!c.innerText.trim()}})()");
   results.push({view,width,available:true,...result});
   if(width===1366 && ['overview','commercial-crm','tecplay-filas'].includes(view)){
    const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(output,view+'.png'),Buffer.from(shot.data,'base64'));
   }
  }
 }
 await evaluate("(async()=>{state.view='terminals';await renderViewQueued();return true})()");
 await wait(()=>evaluate("!!document.querySelector('[data-terminal-name-edit]')"));
 const terminalEdit=await evaluate("(()=>{const b=document.querySelector('[data-terminal-name-edit]');b.click();const f=b.closest('.terminal-name-editor').querySelector('form');const opened=!f.hidden;f.querySelector('input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return {opened,closed:f.hidden}})()");
 assert.ok(terminalEdit.opened && terminalEdit.closed,JSON.stringify(terminalEdit));
 await evaluate("(async()=>{state.view='tecplay-filas';await renderViewQueued();return true})()");
 await wait(()=>evaluate("!!document.querySelector('[data-filas-tab=panel]')"));
 await evaluate("document.querySelector('[data-filas-tab=panel]').click();true");
 await wait(()=>evaluate("document.querySelectorAll('a[href*=\"/filas/painel/\"]').length>=2"));
 const links=await evaluate("[...document.querySelectorAll('a[href*=\"/filas/painel/\"]')].map(a=>a.href).slice(0,2)");
 const panels=[];
 for(let i=0;i<links.length;i++){
  const url=new URL(links[i]);assert.equal(url.origin,base);
  await send('Emulation.setDeviceMetricsOverride',{width:i?540:1366,height:i?960:850,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:url.href});
  await wait(()=>evaluate("!!document.querySelector('[data-qp=unit]')?.textContent && !document.body.classList.contains('qp-loading')"));
  const panel=await evaluate("({portrait:document.body.classList.contains('qp-portrait'),width:innerWidth,scroll:document.documentElement.scrollWidth})");
  assert.equal(panel.portrait,!!i);assert.ok(panel.scroll<=panel.width);panels.push(panel);
  const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(output,i?'queue-panel-portrait.png':'queue-panel-landscape.png'),Buffer.from(shot.data,'base64'));
 }
 await send('Page.navigate',{url:base});
 await wait(()=>evaluate("typeof request==='function' && typeof showApp==='function'"));
 const profiles=[];
 for(const email of ['superadmin@homolog.local','anunciante.demo@homolog.local','credenciado.demo@homolog.local','atendente.demo@homolog.local']){
  const result=await evaluate("(async()=>{await request('/api/auth/logout',{method:'POST',body:'{}'});const d=await request('/api/auth/login',{method:'POST',body:JSON.stringify({email:"+JSON.stringify(email)+",password:"+JSON.stringify(password)+"})});state.user=d.user;state.view='overview';await showApp();return {role:state.user.role,commercial:state.user.commercialProfile?.profileType||null,content:!!document.querySelector('#content')?.innerText.trim(),navigation:[...document.querySelectorAll('[data-view]')].map(e=>e.dataset.view)}})()");
  assert.ok(result.content);if(email.startsWith('anunciante'))assert.equal(result.commercial,'ADVERTISER');if(email.startsWith('credenciado'))assert.equal(result.commercial,'PARTNER');profiles.push({type:email.split('@')[0],...result});
  if(result.role==='SUPER_ADMIN'){
   for(const view of ['customers','organizations','licenses','platform-users'].filter(v=>result.navigation.includes(v))){
    const rendered=await evaluate("(async()=>{state.view="+JSON.stringify(view)+";await renderViewQueued();return !!document.querySelector('#content')?.innerText.trim()})()");
    assert.ok(rendered);profiles[profiles.length-1].rendered??=[];profiles[profiles.length-1].rendered.push(view);
   }
  }
 }
 fs.writeFileSync(path.join(output,'measurements.json'),JSON.stringify({login:true,navigation,results,terminalEdit,panels,profiles,exceptions},null,2));
 console.log(JSON.stringify({login:true,renders:results.filter(r=>r.available).length,overflows:results.filter(r=>r.scroll>r.viewport),exceptions}));
 assert.equal(exceptions,0);assert.ok(results.filter(r=>r.available&&r.content).length>=12);
})().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(async()=>{
 ws?.close();if(chrome&&chrome.exitCode===null){const done=new Promise(r=>chrome.once('exit',r));chrome.kill();await Promise.race([done,sleep(3000)]);}
 if(path.dirname(profile)===path.resolve(os.tmpdir())&&path.basename(profile).startsWith('tecplay-v3-browser-'))try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:4,retryDelay:200});}catch{}
});

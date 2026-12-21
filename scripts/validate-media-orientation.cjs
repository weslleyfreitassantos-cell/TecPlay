const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'tecplay-orientation-'));
for(const name of ['MEDIA_DATA_DIR','WHITE_LABEL_DATA_DIR','STUDIO_BRANDING_DATA_DIR','ORGANIZATION_BRANDING_DATA_DIR','DOTENV_CONFIG_PATH']) process.env[name]=path.join(scratch,name);
const {createApp}=require('../src/server'),{run}=require('../src/db');
const output=path.resolve(__dirname,'../docs/evidence/media-orientation-browser');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(fn){for(let i=0;i<150;i++){try{const v=await fn();if(v)return v;}catch{}await sleep(200);}throw Error('Tempo esgotado');}
let runtime,server,chrome,ws;
(async()=>{
 runtime=await createApp({dbPath:':memory:',sessionSecret:crypto.randomUUID(),seed:true});
 server=await new Promise(r=>{const s=runtime.app.listen(0,'127.0.0.1',()=>r(s));});
 const url='http://127.0.0.1:'+server.address().port;
 let cookie='';
 async function api(route,body,method='POST'){
  const form=body instanceof FormData;
  const res=await fetch(url+route,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(!form?{'Content-Type':'application/json'}:{})},...(body?{body:form?body:JSON.stringify(body)}:{})});
  const c=res.headers.get('set-cookie');if(c)cookie=c.split(';')[0];
  const data=await res.json();assert.ok(res.ok,route+' '+res.status+' '+JSON.stringify(data));return data;
 }
 await api('/api/auth/login',{email:'admin@cocacola.local',password:'TechPlay123!'});
 const form=new FormData();form.append('files',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')],{type:'image/png'}),'campanha.png');
 const asset=(await api('/api/org/media',form)).assets[0];
 await run(runtime.db,'UPDATE media_assets SET width=?,height=? WHERE id=?',[1920,1080,asset.id]);
 const playlist=(await api('/api/org/playlists',{name:'Teste orientação',items:[{mediaAssetId:asset.id,durationSeconds:10}]})).playlist;
 const frame=(await api('/api/org/techplay/modules/frame/resources',{name:'Tela vertical',resourceType:'layout',config:{layoutKey:'custom',orientation:'portrait',zones:[{id:'main',label:'Principal',x:0,y:0,width:100,height:100}]}})).resource;
 await api('/api/org/techplay/modules/frame/resources/'+frame.id+'/attach-to-playlist',{playlistId:playlist.id});
 const executable=process.env.TECPLAY_CHROME_PATH||path.join(process.env.LOCALAPPDATA,'Google/Chrome/Application/chrome.exe');
 const profile=path.join(scratch,'chrome');
 chrome=cp.spawn(executable,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
 const port=await wait(()=>fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]);
 const target=await (await fetch('http://127.0.0.1:'+port+'/json/new?'+encodeURIComponent(url),{method:'PUT'})).json();
 ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 let sequence=0,exceptions=0;const pending=new Map();
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')exceptions++;if(pending.has(m.id)){const [r,j]=pending.get(m.id);pending.delete(m.id);m.error?j(Error(m.error.message)):r(m.result);}};
 const send=(method,params={})=>new Promise((r,j)=>{const id=++sequence;pending.set(id,[r,j]);ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||'Evaluation failed');return result.result.value;};
 await send('Runtime.enable');await send('Page.enable');await wait(()=>evaluate("typeof request === 'function'"));
 await evaluate("(async()=>{preloadLoginMap=()=>Promise.resolve(false);scheduleIdleMapLibrary=()=>{};ensureDashboardMapLibrary=()=>Promise.resolve(false);preloadDashboardMap=()=>Promise.resolve(false);initDashboardWidgets=()=>{};const d=await request('/api/auth/login',{method:'POST',body:JSON.stringify({email:'admin@cocacola.local',password:'TechPlay123!'})});state.user=d.user;state.view='contents';state.contentSection='files';await showApp();return true})()");
 await wait(()=>evaluate("!!document.querySelector('.media-library-card') || !!document.querySelector('[data-media-library-asset]')"));
 fs.mkdirSync(output,{recursive:true});
 const results=[];
 for(const width of [1366,375,390])for(const lang of ['pt','en','es']){
  await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<640});
  await evaluate("(async()=>{applyLanguage("+JSON.stringify(lang)+");state.view='contents';state.contentSection='files';await renderViewQueued();return true})()");
  await wait(()=>evaluate("!!document.querySelector('.media-library-card')"));
  const library=await evaluate("(()=>{const e=[...document.querySelectorAll('.media-library-card')].find(x=>x.textContent.includes('16:9'));return {ratio:!!e,width:innerWidth,scroll:document.documentElement.scrollWidth}})()");
  assert.ok(library.ratio,JSON.stringify(library));assert.ok(library.scroll<=library.width,JSON.stringify(library));
  if(lang==='pt'){
   const clip=await evaluate("(()=>{const r=document.querySelector('.media-library-card').getBoundingClientRect();return {x:Math.max(0,r.x+scrollX),y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()");
   const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip});
   fs.writeFileSync(path.join(output,'library-'+width+'.png'),Buffer.from(shot.data,'base64'));
  }
  await evaluate("(async()=>{state.view='playlists';state.playlistId="+JSON.stringify(playlist.id)+";state.playlistOrganizationId=state.user.organizationId;await renderViewQueued();return true})()");
  await wait(()=>evaluate("!!document.querySelector('[data-media-orientation-warning]')"));
  const editor=await evaluate("(()=>{const n=document.querySelector('[data-media-orientation-warning]');return {width:innerWidth,scroll:document.documentElement.scrollWidth,text:n.textContent,button:!!n.querySelector('button'),icon:!!n.querySelector('[aria-hidden=true]')}})()");
  assert.ok(editor.scroll<=editor.width,JSON.stringify(editor));assert.ok(editor.button&&editor.icon);
  const expected={pt:'Orientação diferente da tela',en:'Orientation differs from the screen',es:'Orientación diferente de la pantalla'}[lang];
  assert.ok(editor.text.includes(expected),JSON.stringify(editor));
  results.push({width,lang,library,editor});
  if(lang==='pt'){
   const clip=await evaluate("(()=>{const r=document.querySelector('[data-media-orientation-warning]').getBoundingClientRect();return {x:Math.max(0,r.x+scrollX),y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()");
   const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip});
   fs.writeFileSync(path.join(output,'editor-'+width+'.png'),Buffer.from(shot.data,'base64'));
  }
 }
 const interaction=await evaluate("(async()=>{const n=document.querySelector('[data-media-orientation-warning]');n.querySelector('button').click();const focused=document.activeElement.matches('[data-zone-fit]');const select=document.activeElement;select.value='fill';select.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return {focused,text:document.querySelector('[data-media-orientation-warning]').textContent}})()");
 assert.ok(interaction.focused);assert.match(interaction.text,/recortar/i);
 const orientation=await evaluate("(async()=>{const config=currentPlaylistFrameResource.config,original=config.orientation,ratio=config.aspectRatio;config.orientation='landscape';delete config.aspectRatio;scheduleMediaOrientationWarnings();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const removed=!document.querySelector('[data-media-orientation-warning]');config.orientation=original;config.aspectRatio=ratio;scheduleMediaOrientationWarnings();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return {removed,restored:!!document.querySelector('[data-media-orientation-warning]')}})()");
 assert.ok(orientation.removed && orientation.restored,JSON.stringify(orientation));
 assert.equal(exceptions,0);
 fs.writeFileSync(path.join(output,'measurements.json'),JSON.stringify({results,interaction,orientation,exceptions},null,2));
 console.log(JSON.stringify({renders:results.length,exceptions,interaction,output}));
})().catch(e=>{console.error(e.stack);process.exitCode=1;}).finally(async()=>{
 ws?.close();if(chrome&&chrome.exitCode===null){const exited=new Promise(r=>chrome.once('exit',r));chrome.kill();await Promise.race([exited,sleep(3000)]);}
 if(server)await new Promise(r=>server.close(r));await runtime?.close();
 const root=path.resolve(scratch);if(path.dirname(root)===path.resolve(os.tmpdir())&&path.basename(root).startsWith('tecplay-orientation-'))try{fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:200});}catch{}
});

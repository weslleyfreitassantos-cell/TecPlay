// Verificação isolada da navegação em Chromium, sem acessar produção.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/server');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const browserPath = process.env.CHROMIUM_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome'
].find(file => fs.existsSync(file));
async function main() {
  if (!browserPath) throw new Error('Defina CHROMIUM_PATH.');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'techplay-nav-'));
  const { app, close } = await createApp({ dbPath: ':memory:', seed: true, persistSessions: false });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const child = spawn(browserPath, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore', windowsHide: true });
  let ws;
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 150 && !fs.existsSync(portFile); i++) await delay(100);
    const port = fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0];
    const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    ws = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    let id = 0;
    const pending = new Map();
    ws.onmessage = event => {
      const message = JSON.parse(event.data);
      const waiter = pending.get(message.id);
      if (waiter) { pending.delete(message.id); message.error ? waiter.reject(message.error) : waiter.resolve(message.result); }
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const seq = ++id; pending.set(seq, { resolve, reject }); ws.send(JSON.stringify({ id: seq, method, params }));
    });
    const evaluate = async expression => {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    };
    await send('Page.enable');
    await send('Page.navigate', { url: origin });
    for (let i = 0; i < 100; i++) {
      if (await evaluate("typeof state !== 'undefined' && document.readyState === 'complete'").catch(() => false)) break;
      await delay(100);
    }
    await delay(1000);
    await evaluate(`fetch('/api/auth/login',{method:'POST',headers:tabRequestHeaders({'Content-Type':'application/json'}),body:JSON.stringify({email:'admin@cocacola.local',password:'TechPlay123!'})}).then(r=>r.json()).then(async data=>{if(!data.user)throw Error('Login');state.user=data.user;state.view='overview';state.organizationId=null;state.organizationTab=null;await showApp();})`);
    for (const width of [1440, 375]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      const licenseChart = await evaluate(`(async()=>{state.view='overview';await renderView();for(let i=0;i<150;i++){const chart=document.querySelector('[data-dashboard-license-comparison] .dashboard-license-chart');if(chart)return {rows:chart.querySelectorAll('.dashboard-license-row').length,overflow:chart.scrollWidth>chart.clientWidth};await new Promise(r=>setTimeout(r,100));}throw Error('Gráfico de licenças indisponível');})()`);
      console.log(JSON.stringify({ width, licenseChart }));
      for (const selector of ['[data-view="terminals"]', '[data-content-section="files"]', '[data-view="playlists"]']) {
        const result = await evaluate(`(async()=>{const button=document.querySelector(${JSON.stringify(selector)}) || {dataset:{contentSection:'files'}};const start=performance.now();await navigateAppView(button);for(let i=0;i<500;i++){await new Promise(r=>setTimeout(r,20));const c=document.getElementById('content');if(!c.hasAttribute('aria-busy')&&c.firstElementChild){await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return {ms:Math.round(performance.now()-start),view:state.view,overflow:c.scrollWidth>c.clientWidth};}}throw Error('Timeout');})()`);
        console.log(JSON.stringify({ width, selector, ...result }));
      }
    }
  } finally {
    ws?.close(); child.kill(); await new Promise(resolve => { server.close(resolve); server.closeAllConnections?.(); }); await close();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });

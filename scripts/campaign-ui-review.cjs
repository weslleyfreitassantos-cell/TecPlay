// Revisão local com Chrome e banco em memória. Evidências são criadas sem sobrescrever arquivos.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-campaign-ui-'));
for (const [key, name] of Object.entries({ MEDIA_DATA_DIR: 'media', WHITE_LABEL_DATA_DIR: 'white-label',
  STUDIO_BRANDING_DATA_DIR: 'studio', ORGANIZATION_BRANDING_DATA_DIR: 'organizations', DOTENV_CONFIG_PATH: 'absent.env' }))
  process.env[key] = path.join(scratch, name);
const { createApp } = require('../src/server');
const modalOnly = process.argv.includes('--modal-only');
const extended = process.argv.includes('--extended');
const runId = process.argv.find(arg => arg.startsWith('--run-id='))?.slice(9);
if (runId && !/^[a-z0-9-]+$/.test(runId)) throw Error('Identificador inválido.');
const output = path.resolve(__dirname, '../docs/evidence/' + (modalOnly ? 'campaign-modal-20261220' : extended ? 'campaign-extended-20261220' : 'campaign-ui-20261220') + (runId ? '-' + runId : ''));
fs.mkdirSync(output); // Diretório exclusivo desta execução.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function wait(fn) {
  for (let i = 0; i < 150; i++) { try { const value = await fn(); if (value) return value; } catch {} await sleep(200); }
  throw Error('Tempo esgotado aguardando o navegador.');
}
let chrome, server, runtime, ws;
(async () => {
  runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const url = 'http://127.0.0.1:' + server.address().port;
  const executable = process.env.TECPLAY_CHROME_PATH || path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe');
  const profile = path.join(scratch, 'profile');
  chrome = cp.spawn(executable, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-background-networking',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'],
  { stdio: 'ignore', windowsHide: true });
  const port = await wait(() => fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]);
  const target = await (await fetch('http://127.0.0.1:' + port + '/json/new?' + encodeURIComponent(url), { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0, exceptions = 0;
  const pending = new Map();
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') exceptions++;
    if (!pending.has(message.id)) return;
    const [resolve, reject] = pending.get(message.id); pending.delete(message.id);
    message.error ? reject(Error(message.error.message)) : resolve(message.result);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id; pending.set(n, [resolve, reject]); ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error('Falha ao avaliar a tela.');
    return result.result.value;
  };
  await send('Runtime.enable');
  await wait(() => evaluate("typeof state !== 'undefined' && typeof request === 'function' && !!document.querySelector('#loginEmail')"));
  const login = await evaluate("(async()=>{try{const d=await request('/api/auth/login',{method:'POST',body:JSON.stringify({email:'admin@cocacola.local',password:'TechPlay123!'})});state.user=d.user;state.view='overview';await showApp();return true}catch{return false}})()");
  if (!login) throw Error('Login da fixture falhou.');
  if (extended) {
    const results = [];
    const cases = [
      ['tenant', 'overview'], ['tenant', 'contents', 'files'], ['tenant', 'contents', 'drive'],
      ['tenant', 'contents', 'news'], ['tenant', 'contents', 'weather'], ['tenant', 'contents', 'grouping'],
      ['tenant', 'contents', 'frame'], ['tenant', 'contents', 'external'], ['tenant', 'playlists'],
      ['tenant', 'terminals'], ['tenant', 'reports'], ['tenant', 'personalization'], ['tenant', 'system-colors'],
      ['super', 'overview'], ['super', 'customers'], ['super', 'organizations'], ['super', 'licenses'], ['super', 'audit']
    ];
    let role = 'tenant';
    for (const [profile, view, section = 'files'] of cases) {
      if (profile !== role) {
        const switched = await evaluate("(async()=>{await request('/api/auth/logout',{method:'POST',body:'{}'});const d=await request('/api/auth/login',{method:'POST',body:JSON.stringify({email:'admin@techplay.local',password:'TechPlay123!'})});state.user=d.user;await showApp();return true})()");
        if (!switched) throw Error('Troca de fixture falhou.');
        role = profile;
      }
      for (const width of [375, 390, 1366]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 850, deviceScaleFactor: 1, mobile: width < 640 });
        const data = await evaluate(`(async()=>{state.organizationId=null;state.organizationTab='summary';state.playlistId=null;state.contentSection=${JSON.stringify(section)};state.view=${JSON.stringify(view)};await renderView();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const root=document.querySelector('#content');const visible=[...root.querySelectorAll('input,select,textarea')].filter(e=>!e.hidden&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden');return {viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,contentPresent:!!root.innerText.trim(),unlabelled:visible.filter(e=>!e.labels?.length&&!e.getAttribute('aria-label')&&!e.getAttribute('aria-labelledby')&&!e.closest('label')&&!e.title).map(e=>({tag:e.tagName,type:e.type||'',name:e.name||''}))}})()`);
        results.push({ profile, view, section, width, ...data });
        if (width !== 390 && ['personalization', 'system-colors', 'organizations', 'licenses', 'frame', 'weather'].includes(section === 'files' ? view : section)) {
          const shot = await send('Page.captureScreenshot', { format: 'png' });
          fs.writeFileSync(path.join(output, `${profile}-${view}-${section}-${width}.png`), Buffer.from(shot.data, 'base64'), { flag: 'wx' });
        }
      }
    }
    fs.writeFileSync(path.join(output, 'measurements.json'), JSON.stringify({ results, exceptions }, null, 2) + '\n', { flag: 'wx' });
    console.log(JSON.stringify({ renders: results.length, overflows: results.filter(r => r.documentWidth > r.viewport).length, exceptions }));
    return;
  }
  if (modalOnly) {
    const assert = require('node:assert/strict');
    const key = async (key, code, windowsVirtualKeyCode, modifiers = 0) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode, modifiers });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode, modifiers });
    };
    const results = [];
    for (const width of [375, 390, 1366]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 850, deviceScaleFactor: 1, mobile: width < 640 });
      const initial = await evaluate(`(()=>{const b=document.createElement('button');b.id='campaign-opener';b.textContent='Abrir teste';document.body.append(b);b.focus();openModal('Teste de formulário','<label>Nome <input name="name"></label>','Salvar',async()=>false);return {focused:document.activeElement.name,role:document.querySelector('#activeModal').getAttribute('role'),width:document.documentElement.scrollWidth}})()`);
      assert.equal(initial.focused, 'name'); assert.equal(initial.role, 'dialog'); assert.ok(initial.width <= width);
      assert.equal(await evaluate("(()=>{document.querySelector('#activeModal input').click();return !!document.querySelector('#activeModal')})()"), true);
      await key('Tab', 'Tab', 9, 8);
      assert.equal(await evaluate('document.activeElement.type'), 'submit');
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(output, `modal-${width}.png`), Buffer.from(shot.data, 'base64'), { flag: 'wx' });
      await key('Tab', 'Tab', 9);
      assert.equal(await evaluate('document.activeElement.name'), 'name');
      await key('Escape', 'Escape', 27);
      assert.equal(await evaluate("document.activeElement.id"), 'campaign-opener');
      assert.equal(await evaluate("!!document.querySelector('#activeModal')"), false);
      results.push({ width, ...initial, tabWrap: true, escapeRestoresFocus: true });
      await evaluate("document.querySelector('#campaign-opener').remove();true");
    }
    fs.writeFileSync(path.join(output, 'measurements.json'), JSON.stringify({ results, exceptions }, null, 2) + '\n', { flag: 'wx' });
    console.log(JSON.stringify({ modalChecks: results.length, exceptions }));
    return;
  }
  const results = [];
  const views = ['overview', 'contents', 'playlists', 'terminals', 'reports', 'personalization', 'system-colors', 'organizations', 'licenses'];
  for (const width of [375, 390, 1366]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 850, deviceScaleFactor: 1, mobile: width < 640 });
    for (const view of views) {
      const result = await evaluate(`(async()=>{state.organizationId=null;state.organizationTab='summary';state.contentSection='files';state.playlistId=null;state.view=${JSON.stringify(view)};await renderView();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const root=document.querySelector('#content');return {viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,contentPresent:!!root?.innerText.trim(),controls:root?.querySelectorAll('button,input,select,textarea').length||0,unlabelled:[...root.querySelectorAll('input,select,textarea')].filter(e=>e.type!=='hidden'&&!e.labels?.length&&!e.getAttribute('aria-label')&&!e.getAttribute('aria-labelledby')&&!e.closest('label')).length}})()`);
      results.push({ width, view, ...result });
      if ([375, 1366].includes(width) && ['overview', 'contents', 'playlists', 'terminals', 'reports', 'personalization'].includes(view)) {
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(output, `${view}-${width}.png`), Buffer.from(shot.data, 'base64'), { flag: 'wx' });
      }
    }
  }
  fs.writeFileSync(path.join(output, 'measurements.json'), JSON.stringify({ fixture: 'SQLite em memória e dados sintéticos', results, exceptions }, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ renders: results.length, overflows: results.filter(r => r.documentWidth > r.viewport), exceptions }));
})().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(async () => {
  ws?.close(); chrome?.kill();
  if (server) await new Promise(resolve => server.close(resolve));
  await runtime?.close();
});

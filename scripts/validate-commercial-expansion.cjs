const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const assert = require('node:assert/strict');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-comm-chrome-'));
for (const name of ['MEDIA_DATA_DIR', 'WHITE_LABEL_DATA_DIR', 'STUDIO_BRANDING_DATA_DIR', 'ORGANIZATION_BRANDING_DATA_DIR', 'DOTENV_CONFIG_PATH']) {
  process.env[name] = path.join(scratch, name);
}
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');

const output = path.resolve(__dirname, '../docs/evidence/megacampaign-20261220');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function wait(fn, tries = 150) {
  for (let i = 0; i < tries; i++) {
    try { const x = await fn(); if (x) return x; } catch (_) {}
    await sleep(180);
  }
  throw new Error('Tempo esgotado no Chrome (expansão comercial).');
}

let runtime, server, chrome, ws;
(async () => {
  runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const db = runtime.db;
  const org = await get(db, "SELECT o.id, c.id AS customer_id FROM organizations o JOIN customers c ON o.id='customer-' || c.id WHERE c.slug='coca-cola'");
  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  await run(db, "INSERT INTO licenses(id,customer_id,license_number,status,owner_organization_id,allocated_organization_id,created_at,updated_at) VALUES('cc-l1',?,'CC-L1','ACTIVE',?,?,?,?)", [org.customer_id, org.id, org.id, now, now]);
  await run(db, "INSERT INTO terminals(id,customer_id,organization_id,license_id,name,location_label,status,created_at,updated_at) VALUES('cc-t1',?,?,'cc-l1','TV Vitrine Shopping','Paulista · SP','ACTIVE',?,?)", [org.customer_id, org.id, now, now]);
  await run(db, "INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES('cc-d1',?,?,'cc-t1','cc-u1','Samsung','TV','14','1.5.0','AUTHORIZED',?,?,?)", [org.customer_id, org.id, now, now, now]);

  server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const url = 'http://127.0.0.1:' + server.address().port;

  // Seed via HTTP: Partner, Advertiser, Playlist, Campaign + Playback events + Synthetic Audience
  const adminLogin = await fetch(`${url}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
  const adminCookie = adminLogin.headers.get('set-cookie').split(';')[0];
  const partner = (await (await fetch(`${url}/api/org/commercial/profiles`, {
    method: 'POST', headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ profileType: 'PARTNER', partnerType: 'AGENCY', displayName: 'Agência Mídia Sul', loginEmail: 'parceiro@demo.local', loginPassword: 'DemoPass123!', scopeTerminalIds: ['cc-t1'] })
  })).json()).profile;
  const adv = (await (await fetch(`${url}/api/org/commercial/profiles`, {
    method: 'POST', headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ profileType: 'ADVERTISER', displayName: 'Café Aroma Prime', parentPartnerId: partner.id, loginEmail: 'anunciante@demo.local', loginPassword: 'DemoPass123!' })
  })).json()).profile;
  const pl = (await (await fetch(`${url}/api/org/playlists`, {
    method: 'POST', headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Playlist Comercial Shopping' })
  })).json()).playlist;
  const camp = (await (await fetch(`${url}/api/org/commercial/campaigns`, {
    method: 'POST', headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Campanha Café Verão', advertiserProfileId: adv.id, partnerProfileId: partner.id, status: 'ACTIVE', startDate: today, endDate: today, targetPlays: 80, playlistId: pl.id, terminalIds: ['cc-t1'], regionLabel: 'Paulista · SP' })
  })).json()).campaign;
  await fetch(`${url}/api/org/audience/simulate`, { method: 'POST', headers: { Cookie: adminCookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ days: 5 }) });
  for (let i = 0; i < 16; i++) {
    const ts = new Date(Date.now() - i * 3600_000).toISOString();
    await run(db, `INSERT INTO playback_events(id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,media_original_filename,media_type,playlist_name,played_at,duration_seconds,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,'IMAGE',?,?,15,?)`,
      [crypto.randomUUID(), `cc-ev-${i}`, org.id, 'cc-t1', 'cc-u1', pl.id, 'pi-1', 'ma-1', 'Oferta Cafe Verao.png', pl.name, ts, now]);
  }

  const executable = process.env.TECPLAY_CHROME_PATH || path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe');
  const profile = path.join(scratch, 'chrome');
  chrome = cp.spawn(executable, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-background-networking',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'
  ], { stdio: 'ignore', windowsHide: true });

  const port = await wait(() => fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]);
  const target = await (await fetch('http://127.0.0.1:' + port + '/json/new?' + encodeURIComponent(url), { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });

  let seq = 0;
  const exceptions = [];
  const pending = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === 'Runtime.exceptionThrown') exceptions.push(msg.params?.exceptionDetails?.text || 'Runtime exception');
    if (pending.has(msg.id)) {
      const [resolve, reject] = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, [resolve, reject]); ws.send(JSON.stringify({ id, method, params })); });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || 'Evaluation failed');
    return result.result.value;
  };
  const snap = async (filename) => {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(output, filename), Buffer.from(shot.data, 'base64'));
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await wait(() => evaluate("typeof request === 'function' && !!document.getElementById('loginScreen')"));
  await sleep(500);
  await evaluate("(()=>{preloadLoginMap=()=>Promise.resolve(false);scheduleIdleMapLibrary=()=>{};ensureDashboardMapLibrary=()=>Promise.resolve(false);preloadDashboardMap=()=>Promise.resolve(false);initDashboardWidgets=()=>{};return true})()");
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  fs.mkdirSync(output, { recursive: true });

  // 1. Manager login -> Campaigns, Profiles, Inventory, BI Analytics (with Heatmap + Cross-Filter), Audience, Report Center
  await evaluate("(async()=>{const d=await request('/api/auth/login',{method:'POST',body:JSON.stringify({email:'admin@cocacola.local',password:'TechPlay123!'})});state.user=d.user;state.view='commercial-campaigns';await showApp();return true})()");
  await wait(() => evaluate("!!document.querySelector('.comm-campaign-card')"));
  await snap('12-ads-campaigns-1366.png');

  await evaluate("(async()=>{state.view='commercial-inventory';await renderViewQueued();return true})()");
  await wait(() => evaluate("!!document.querySelector('[data-inv-refresh]')"));
  await snap('13-ads-inventory-1366.png');

  await evaluate("(async()=>{state.view='analytics-bi';await renderViewQueued();return true})()");
  await wait(() => evaluate("!!document.querySelector('[aria-label=\"Heatmap\"]') && !!document.querySelector('[data-bi-cross-campaign]')"));
  await snap('14-tecplay-analytics-bi-1366.png');

  // Test interactive cross-filter click on campaign bar
  await evaluate("document.querySelector('[data-bi-cross-campaign]').click();true");
  await wait(() => evaluate("!!document.querySelector('[data-bi-clear-key=\"campaignId\"]')"));

  await evaluate("(async()=>{state.view='audience-hub';await renderViewQueued();return true})()");
  await wait(() => evaluate("!!document.querySelector('[data-aud-simulate]')"));
  await snap('15-tecplay-audience-privacy-1366.png');

  await evaluate("(async()=>{state.view='report-center';await renderViewQueued();return true})()");
  await wait(() => evaluate("document.querySelectorAll('[data-rc-csv]').length === 8"));
  await snap('16-report-center-1366.png');

  // 2. Advertiser Portal isolation & mobile 390px check
  await evaluate("(async()=>{clearAccountView();state.user=null;await request('/api/auth/logout',{method:'POST'});const d=await request('/api/auth/login',{method:'POST',body:JSON.stringify({email:'anunciante@demo.local',password:'DemoPass123!'})});state.user=d.user;state.view='overview';await showApp();return true})()");
  await wait(() => evaluate("state.view==='analytics-bi' && !!document.querySelector('.comm-portal-banner')"));
  const advCheck = await evaluate(`({
    portalBanner: document.querySelector('.comm-portal-banner')?.textContent || '',
    hasAdminGroup: !!document.querySelector('[data-nav-group="administration"]'),
    hasInventoryLink: !!document.querySelector('[data-view="commercial-inventory"]'),
    overflow: document.documentElement.scrollWidth > window.innerWidth
  })`);
  assert.equal(advCheck.hasAdminGroup, false, 'Advertiser must not see administration group');
  assert.equal(advCheck.hasInventoryLink, false, 'Advertiser must not see inventory link');
  assert.equal(advCheck.overflow, false);
  await snap('17-advertiser-portal-bi-1366.png');

  // 3. Partner Portal check + mobile 390px
  await evaluate("(async()=>{clearAccountView();state.user=null;await request('/api/auth/logout',{method:'POST'});const d=await request('/api/auth/login',{method:'POST',body:JSON.stringify({email:'parceiro@demo.local',password:'DemoPass123!'})});state.user=d.user;state.view='commercial-profiles';await showApp();return true})()");
  await wait(() => evaluate("!!document.querySelector('.comm-portal-banner') && !!document.querySelector('[data-comm-new-profile]')"));
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate("(async()=>{state.view='analytics-bi';await renderViewQueued();return true})()");
  await wait(() => evaluate("!!document.querySelector('[aria-label=\"Heatmap\"]')"));
  const mobCheck = await evaluate("({w:innerWidth,sw:document.documentElement.scrollWidth})");
  assert.ok(mobCheck.sw <= mobCheck.w, `Mobile BI overflow: ${JSON.stringify(mobCheck)}`);
  await snap('18-partner-portal-bi-mobile-390.png');

  assert.equal(exceptions.length, 0, `JS exceptions: ${JSON.stringify(exceptions)}`);
  console.log(JSON.stringify({ ok: true, campId: camp.id, exceptions: exceptions.length, newScreenshots: 7, advCheck, mobCheck }));
})().catch((err) => {
  console.error(err.stack || err);
  process.exitCode = 1;
}).finally(async () => {
  ws?.close();
  if (chrome && chrome.exitCode === null) {
    const exited = new Promise((resolve) => chrome.once('exit', resolve));
    chrome.kill();
    await Promise.race([exited, sleep(3000)]);
  }
  if (server) {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
  await runtime?.close();
  try { fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (_) {}
});

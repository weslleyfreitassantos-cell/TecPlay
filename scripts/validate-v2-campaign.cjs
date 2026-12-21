const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const assert = require('node:assert/strict');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-v2-chrome-'));
for (const name of ['MEDIA_DATA_DIR', 'WHITE_LABEL_DATA_DIR', 'STUDIO_BRANDING_DATA_DIR', 'ORGANIZATION_BRANDING_DATA_DIR', 'DOTENV_CONFIG_PATH']) {
  process.env[name] = path.join(scratch, name);
}
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');

const output = path.resolve(__dirname, '../docs/evidence/megacampaign-v2-20261220');
fs.mkdirSync(output, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function wait(fn, tries = 150) {
  for (let i = 0; i < tries; i++) {
    try { const x = await fn(); if (x) return x; } catch (_) {}
    await sleep(180);
  }
  throw new Error('Tempo esgotado na validação Chrome V2.');
}

let runtime, server, chrome, ws;
(async () => {
  runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const db = runtime.db;
  const org = await get(db, "SELECT o.id, c.id AS customer_id FROM organizations o JOIN customers c ON o.id='customer-' || c.id WHERE c.slug='coca-cola'");
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const from7 = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10);
  const in3 = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
  const in14 = new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);

  await run(db, "INSERT INTO licenses(id,customer_id,license_number,status,owner_organization_id,allocated_organization_id,created_at,updated_at) VALUES('v2-l1',?,'V2-L1','ACTIVE',?,?,?,?)", [org.customer_id, org.id, org.id, now, now]);
  await run(db, "INSERT INTO licenses(id,customer_id,license_number,status,owner_organization_id,allocated_organization_id,created_at,updated_at) VALUES('v2-l2',?,'V2-L2','ACTIVE',?,?,?,?)", [org.customer_id, org.id, org.id, now, now]);
  await run(db, "INSERT INTO terminals(id,customer_id,organization_id,license_id,name,location_label,status,created_at,updated_at) VALUES('v2-t1',?,?,'v2-l1','TV Vitrine Paulista','Paulista · SP','ACTIVE',?,?)", [org.customer_id, org.id, now, now]);
  await run(db, "INSERT INTO terminals(id,customer_id,organization_id,license_id,name,location_label,status,created_at,updated_at) VALUES('v2-t2',?,?,'v2-l2','TV Recepção Matriz','Centro · SP','ACTIVE',?,?)", [org.customer_id, org.id, now, now]);
  await run(db, "INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES('v2-d1',?,?,'v2-t1','v2-u1','Samsung','TV 4K','14','1.5.0','AUTHORIZED',?,?,?)", [org.customer_id, org.id, now, now, now]);
  await run(db, "INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES('v2-d2',?,?,'v2-t2','v2-u2','LG','Signage','13','1.4.8','AUTHORIZED',?,?,?)", [org.customer_id, org.id, new Date(Date.now() - 48 * 3600_000).toISOString(), now, now]);

  server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const url = 'http://127.0.0.1:' + server.address().port;

  const adminLogin = await fetch(`${url}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
  const adminCookie = adminLogin.headers.get('set-cookie').split(';')[0];

  const partner = (await (await fetch(`${url}/api/org/commercial/profiles`, {
    method: 'POST', headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ profileType: 'PARTNER', partnerType: 'AGENCY', displayName: 'Agência Mídia Sul V2', loginEmail: 'parceiro-v2@demo.local', loginPassword: 'DemoPass123!', scopeTerminalIds: ['v2-t1', 'v2-t2'], notes: 'Carteira Paulista e Centro' })
  })).json()).profile;
  const adv = (await (await fetch(`${url}/api/org/commercial/profiles`, {
    method: 'POST', headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ profileType: 'ADVERTISER', displayName: 'Café Aroma Prime', parentPartnerId: partner.id, loginEmail: 'anunciante-v2@demo.local', loginPassword: 'DemoPass123!' })
  })).json()).profile;
  const pl = (await (await fetch(`${url}/api/org/playlists`, {
    method: 'POST', headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Playlist Comercial V2' })
  })).json()).playlist;
  await fetch(`${url}/api/org/commercial/campaigns`, {
    method: 'POST', headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Campanha Café Verão V2', advertiserProfileId: adv.id, partnerProfileId: partner.id, commercialOwner: 'Carla Mendes', status: 'ACTIVE', startDate: from7, endDate: in3, targetPlays: 300, playlistId: pl.id, terminalIds: ['v2-t1', 'v2-t2'], regionLabel: 'Paulista · SP' })
  });
  await fetch(`${url}/api/org/commercial/campaigns`, {
    method: 'POST', headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Campanha Clínica Saúde', advertiserProfileId: adv.id, partnerProfileId: partner.id, commercialOwner: 'Carla Mendes', status: 'SCHEDULED', startDate: today, endDate: in14, targetPlays: 180, playlistId: pl.id, terminalIds: ['v2-t1'], regionLabel: 'Centro · SP' })
  });
  await fetch(`${url}/api/org/audience/simulate`, { method: 'POST', headers: { Cookie: adminCookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ days: 5 }) });
  for (let i = 0; i < 24; i++) {
    const ts = new Date(Date.now() - i * 3600_000).toISOString();
    const tid = i % 2 === 0 ? 'v2-t1' : 'v2-t2';
    await run(db, `INSERT INTO playback_events(id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,media_original_filename,media_type,playlist_name,played_at,duration_seconds,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,'IMAGE',?,?,15,?)`,
      [crypto.randomUUID(), `v2-ev-${i}`, org.id, tid, tid === 'v2-t1' ? 'v2-u1' : 'v2-u2', pl.id, 'pi-1', 'ma-1', 'Oferta Cafe Verao.png', pl.name, ts, now]);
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
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, [resolve, reject]);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evalJs = async (expression) => {
    const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval failed');
    return res.result?.value;
  };
  const setViewport = (width, height, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const shot = async (name) => {
    const res = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(output, name), Buffer.from(res.data, 'base64'));
  };
  const loginAs = async (email, password, targetView = 'overview') => {
    await evalJs(`(async () => {
      if (typeof clearAccountView === 'function') clearAccountView();
      state.user = null;
      await request('/api/auth/logout', { method: 'POST' }).catch(() => {});
      const d = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: ${JSON.stringify(email)}, password: ${JSON.stringify(password)} }) });
      state.user = d.user;
      state.view = ${JSON.stringify(targetView)};
      await showApp();
      return true;
    })()`);
    await wait(() => evalJs(`Boolean(state.user && state.user.email === ${JSON.stringify(email)} && document.getElementById('appShell') && !document.getElementById('appShell').classList.contains('hidden'))`));
    await sleep(400);
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await setViewport(1366, 768, false);
  await wait(() => evalJs(`Boolean(document.getElementById('loginScreen'))`));
  await sleep(500);

  // 1. Admin Dashboard + Onboarding Checklist
  await loginAs('admin@cocacola.local', 'TechPlay123!');
  await wait(() => evalJs(`Boolean(document.querySelector('[data-ops-onboarding-card]'))`));
  await shot('01-dashboard-onboarding-1366.png');

  // 2. Reconciled Terminals (ecc5c11 search + Última comunicação + fleet bar)
  await evalJs(`state.view = 'terminals'; void renderView();`);
  await wait(() => evalJs(`Boolean(document.querySelector('[data-terminal-name-search]') && document.querySelector('.terminal-last-contact') && document.querySelector('[data-ops-fleet-bar]'))`));
  await evalJs(`(() => { const inp = document.querySelector('[data-terminal-name-search]'); inp.value = 'Paulista'; inp.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(250);
  const visibleRowsAfterSearch = await evalJs(`document.querySelectorAll('.terminal-table tbody tr:not([hidden])').length`);
  assert.equal(visibleRowsAfterSearch, 1, 'reconciled screen search must filter rows cleanly');
  await evalJs(`(() => { const inp = document.querySelector('[data-terminal-name-search]'); inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(200);
  await shot('02-terminals-reconciled-ecc5c11-1366.png');

  // 3. Campaigns V2 (alerts + duplicate/renew)
  await evalJs(`state.view = 'commercial-campaigns'; void renderView();`);
  await wait(() => evalJs(`Boolean(document.querySelector('.comm-alerts-panel') && document.querySelector('[data-comm-duplicate-campaign]'))`));
  await shot('03-campaigns-v2-alerts-1366.png');

  // 4. Campaigns V2 Calendar View
  await evalJs(`document.querySelector('[data-comm-toggle-cal]')?.click();`);
  await wait(() => evalJs(`Boolean(document.querySelector('.comm-calendar-wrap'))`));
  await shot('04-campaigns-v2-calendar-1366.png');

  // 5. Inventory V2 Daily Availability Calendar + Regions
  await evalJs(`state.view = 'commercial-inventory'; void renderView();`);
  await wait(() => evalJs(`Boolean(document.querySelector('.inv-cal-grid') && document.querySelector('.inv-region-section'))`));
  await shot('05-inventory-v2-daily-calendar-1366.png');

  // 6. Analytics V2 (Area Presets + Regions + Glossary)
  await evalJs(`state.view = 'analytics-bi'; void renderView();`);
  await wait(() => evalJs(`Boolean(document.querySelector('[data-bi-preset]') && document.querySelector('[data-bi-glossary]'))`));
  await shot('06-analytics-v2-presets-regions-1366.png');

  // 7. Report Center V2 (8 Domains PDF A4 + Customize)
  await evalJs(`state.view = 'report-center'; void renderView();`);
  await wait(() => evalJs(`document.querySelectorAll('[data-rc-pdf]').length === 8 && Boolean(document.querySelector('[data-rc-customize]'))`));
  await shot('07-report-center-v2-multidomain-1366.png');

  // 8. Templates V2 (17 Layouts + 8 Segment Collections)
  await evalJs(`state.view = 'contents'; state.contentSection = 'templates'; void renderView();`);
  await wait(() => evalJs(`document.querySelectorAll('[data-tpl-create]').length === 17 && document.querySelectorAll('[data-tpl-segment]').length === 9`));
  await shot('08-templates-v2-17-collections-1366.png');

  // 9. Audience V2 in Light Theme + Real/Synthetic Filter
  await evalJs(`document.documentElement.dataset.theme = 'light'; state.view = 'audience-hub'; void renderView();`);
  await wait(() => evalJs(`document.querySelectorAll('[data-aud-mode]').length === 3`));
  await shot('09-audience-v2-datamode-light-1366.png');
  await evalJs(`document.documentElement.dataset.theme = 'dark';`);

  // 10. Partner Portal V2 (Commercial KPIs)
  await loginAs('parceiro-v2@demo.local', 'DemoPass123!', 'commercial-profiles');
  await wait(() => evalJs(`Boolean(document.querySelector('.wl-report-metrics') && document.querySelector('.comm-portal-banner'))`));
  await shot('10-partner-portal-v2-kpis-1366.png');

  // 11. Advertiser Portal V2 Mobile 390x844 + 375x812 + EN/ES check
  await loginAs('anunciante-v2@demo.local', 'DemoPass123!', 'commercial-campaigns');
  await setViewport(390, 844, true);
  await wait(() => evalJs(`Boolean(document.querySelector('.comm-campaign-card'))`));
  await sleep(300);
  const overflow390 = await evalJs(`document.documentElement.scrollWidth - window.innerWidth`);
  assert.ok(overflow390 <= 2, `Overflow mobile 390px detectado: ${overflow390}px`);
  await shot('11-advertiser-portal-v2-mobile-390.png');

  await setViewport(375, 812, true);
  await sleep(250);
  const overflow375 = await evalJs(`document.documentElement.scrollWidth - window.innerWidth`);
  assert.ok(overflow375 <= 2, `Overflow mobile 375px detectado: ${overflow375}px`);

  // Runtime EN/ES language smoke check
  await setViewport(1366, 768, false);
  await evalJs(`applyLanguage('en'); void renderView();`);
  await sleep(350);
  const enTitle = await evalJs(`document.querySelector('#content h2')?.textContent || ''`);
  assert.ok(/My campaigns/i.test(enTitle), `EN translation failed: ${enTitle}`);
  await evalJs(`applyLanguage('es'); void renderView();`);
  await sleep(350);
  const esTitle = await evalJs(`document.querySelector('#content h2')?.textContent || ''`);
  assert.ok(/Mis campañas/i.test(esTitle), `ES translation failed: ${esTitle}`);

  assert.equal(exceptions.length, 0, `JS exceptions detected: ${exceptions.join('; ')}`);
  console.log(JSON.stringify({
    ok: true,
    screenshots: fs.readdirSync(output).sort(),
    overflow390,
    overflow375,
    enTitle,
    esTitle,
    exceptions: exceptions.length
  }, null, 2));
})().catch((err) => {
  console.error('V2 CHROME VALIDATION FAILED:', err);
  process.exitCode = 1;
}).finally(async () => {
  try { ws?.close(); } catch (_) {}
  try { chrome?.kill(); } catch (_) {}
  try { server?.closeAllConnections?.(); await new Promise((r) => server?.close(r)); } catch (_) {}
  try { await runtime?.close(); } catch (_) {}
  try { fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch (_) {}
});

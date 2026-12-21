const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const assert = require('node:assert/strict');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-megacampaign-'));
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
  throw new Error('Tempo esgotado aguardando estado no Chrome.');
}

let runtime, server, chrome, ws;
(async () => {
  runtime = await createApp({
    dbPath: ':memory:',
    sessionSecret: crypto.randomUUID(),
    seed: true,
    weatherFetch: async (url) => {
      if (String(url).includes('geocoding-api.open-meteo.com')) {
        return { ok: true, json: async () => ({ results: [{ name: 'São Paulo', country: 'Brasil', country_code: 'BR', admin1: 'SP', latitude: -23.55, longitude: -46.63, timezone: 'America/Sao_Paulo' }] }) };
      }
      return { ok: true, json: async () => ({ daily: { time: ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'], weather_code: [1, 0, 2, 61], temperature_2m_max: [28, 30, 27, 23], temperature_2m_min: [19, 20, 18, 17] } }) };
    }
  });

  const db = runtime.db;
  const org = await get(db, "SELECT o.id, c.id AS customer_id FROM organizations o JOIN customers c ON o.id='customer-' || c.id WHERE c.slug='coca-cola'");
  const now = new Date().toISOString();
  const recent = new Date(Date.now() - 10_000).toISOString();
  const oldSeen = new Date(Date.now() - 36 * 3600_000).toISOString();

  await run(db, "INSERT OR REPLACE INTO organization_branding_settings(id,organization_id,studio_primary_color,site_title,support_email,updated_at) VALUES(?,?,?,?,?,?)",
    ['mc-brand', org.id, '#0F766E', 'Coca-Cola Indoor', 'suporte@cocacola.local', now]);
  await run(db, "INSERT INTO licenses(id,customer_id,license_number,status,owner_organization_id,allocated_organization_id,created_at,updated_at) VALUES('mc-l1',?,'MC-L1','ACTIVE',?,?,?,?)", [org.customer_id, org.id, org.id, now, now]);
  await run(db, "INSERT INTO licenses(id,customer_id,license_number,status,owner_organization_id,allocated_organization_id,created_at,updated_at) VALUES('mc-l2',?,'MC-L2','ACTIVE',?,?,?,?)", [org.customer_id, org.id, org.id, now, now]);
  await run(db, "INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES('mc-t1',?,?,'mc-l1','TV Vitrine Online','ACTIVE',?,?)", [org.customer_id, org.id, now, now]);
  await run(db, "INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES('mc-t2',?,?,'mc-l2','TV Filial Offline','ACTIVE',?,?)", [org.customer_id, org.id, now, now]);
  await run(db, "INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES('mc-d1',?,?,'mc-t1','mc-u1','Samsung','TV','14','1.5.0','AUTHORIZED',?,?,?)", [org.customer_id, org.id, recent, now, now]);
  await run(db, "INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES('mc-d2',?,?,'mc-t2','mc-u2','LG','TV','13','1.4.2','AUTHORIZED',?,?,?)", [org.customer_id, org.id, oldSeen, now, now]);

  // Seed playback events across 3 days for rich white-label report validation
  for (let d = 0; d < 3; d++) {
    for (let i = 0; i < 4; i++) {
      const ts = new Date(Date.now() - d * 86400_000 - i * 3600_000).toISOString();
      await run(db, `INSERT INTO playback_events(id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,media_original_filename,media_type,playlist_name,played_at,duration_seconds,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,'IMAGE',?,?,?,?)`,
        [crypto.randomUUID(), `mc-ev-${d}-${i}`, org.id, 'mc-t1', 'mc-u1', 'mc-pl', 'mc-pi', 'mc-asset-1', 'Promoção Verão 2026.png', 'Playlist Vitrine', ts, 15, now]);
    }
  }

  server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const url = 'http://127.0.0.1:' + server.address().port;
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

  let seq = 0, exceptions = [];
  const pending = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === 'Runtime.exceptionThrown') {
      exceptions.push(msg.params?.exceptionDetails?.text || 'Runtime exception');
    }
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
  await wait(() => evaluate("typeof request === 'function'"));
  await evaluate("(()=>{preloadLoginMap=()=>Promise.resolve(false);scheduleIdleMapLibrary=()=>{};ensureDashboardMapLibrary=()=>Promise.resolve(false);preloadDashboardMap=()=>Promise.resolve(false);initDashboardWidgets=()=>{};return true})()");
  await evaluate("(async()=>{const d=await request('/api/auth/login',{method:'POST',body:JSON.stringify({email:'admin@cocacola.local',password:'TechPlay123!'})});state.user=d.user;state.view='overview';await showApp();return true})()");
  await wait(() => evaluate("!!state.user && !document.getElementById('appShell').classList.contains('hidden')"));

  fs.mkdirSync(output, { recursive: true });
  const checks = [];

  // 1. White-Label Exposure Report (1366x768 dark + light + EN/ES + PDF HTML + Customize Modal)
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await evaluate("(async()=>{reportSection='content';state.view='reports';await renderViewQueued();return true})()");
  await wait(() => evaluate("!!document.querySelector('[data-wl-report-pdf]') && !!document.querySelector('.wl-sync-alert')"));
  const reportInfo = await evaluate(`(()=>{
    const html = buildWhiteLabelPrintableReportHtml(state.reportData);
    return {
      metrics: document.querySelectorAll('.content-report-metric').length,
      hasSyncAlert: !!document.querySelector('.wl-sync-alert'),
      hasFleetDetails: !!document.querySelector('.wl-fleet-sync-details'),
      pdfHasAccents: html.includes('Promoção Verão 2026.png') && html.includes('America/Sao_Paulo') && html.includes('#0F766E'),
      overflow: document.documentElement.scrollWidth > window.innerWidth
    };
  })()`);
  assert.equal(reportInfo.metrics, 6);
  assert.equal(reportInfo.hasSyncAlert, true);
  assert.equal(reportInfo.hasFleetDetails, true);
  assert.equal(reportInfo.pdfHasAccents, true);
  assert.equal(reportInfo.overflow, false);
  await snap('01-reports-whitelabel-desktop-dark.png');
  checks.push({ screen: 'reports-whitelabel-1366-dark', ...reportInfo });

  // Customize modal open + light theme
  await evaluate("document.documentElement.setAttribute('data-theme','light');document.querySelector('[data-wl-report-customize]').click();true");
  await wait(() => evaluate("!!document.querySelector('.wl-report-customize')"));
  await snap('02-reports-customize-modal-light.png');
  await evaluate("document.querySelector('[data-close-modal]').click();document.documentElement.setAttribute('data-theme','dark');true");

  // 2. Content Templates Library (13 layouts, live preview modal, create promo template)
  await evaluate("(async()=>{state.view='contents';state.contentSection='templates';await renderViewQueued();return true})()");
  await wait(() => evaluate("document.querySelectorAll('.tpl-catalog-card').length === 13"));
  await snap('03-templates-catalog-1366.png');
  await evaluate("document.querySelector('[data-tpl-create=\"promo-offer\"]').click();true");
  await wait(() => evaluate("!!document.querySelector('.tpl-preview-stage img')"));
  await snap('04-templates-editor-live-preview-1366.png');
  await evaluate("document.querySelector('#activeModal button[type=\"submit\"]').click();true");
  await wait(() => evaluate("document.querySelectorAll('.tpl-created-card').length >= 1"));
  const tplInfo = await evaluate(`({ catalogCount: document.querySelectorAll('.tpl-catalog-card').length, createdCount: document.querySelectorAll('.tpl-created-card').length, overflow: document.documentElement.scrollWidth > window.innerWidth })`);
  assert.equal(tplInfo.catalogCount, 13);
  assert.ok(tplInfo.createdCount >= 1);
  assert.equal(tplInfo.overflow, false);
  checks.push({ screen: 'templates-1366', ...tplInfo });

  // 3. Create playlist, add template, check Playlist Editor Productivity Bar & Batch Dayparting Modal
  const createdPlaylistId = await evaluate(`(async()=>{
    const tpl = contentTemplatesState.items[0];
    const pl = (await request('/api/org/playlists',{method:'POST',body:JSON.stringify({name:'Playlist Megacampanha'})})).playlist;
    await request('/api/org/media/'+encodeURIComponent(tpl.rendered_asset_id)+'/add-to-playlist',{method:'POST',body:JSON.stringify({playlistId:pl.id})});
    state.view='playlists';state.playlistId=pl.id;await renderViewQueued();
    return pl.id;
  })()`);
  await wait(() => evaluate("!!document.querySelector('[data-ops-playlist-bar]')"));
  await snap('05-playlist-editor-productivity-1366.png');
  await evaluate("document.querySelector('[data-ops-open-batch-schedule]').click();true");
  await wait(() => evaluate("!!document.querySelector('.ops-batch-schedule')"));
  await snap('06-playlist-batch-dayparting-modal.png');
  await evaluate("document.querySelector('[data-close-modal]').click();true");
  checks.push({ screen: 'playlist-editor-productivity-1366', playlistId: createdPlaylistId });

  // 4. Media Library usage badges & filters
  await evaluate("(async()=>{state.playlistId=null;state.view='contents';state.contentSection='files';await renderViewQueued();return true})()");
  await wait(() => evaluate("!!document.querySelector('[data-ops-media-filter-bar]') && !!document.querySelector('.ops-media-badges')"));
  await snap('07-library-usage-badges-1366.png');
  checks.push({ screen: 'library-usage-1366', badges: await evaluate("document.querySelectorAll('.ops-media-badges').length") });

  // 5. Screens Fleet Readiness Bar
  await evaluate("(async()=>{state.view='terminals';await renderViewQueued();return true})()");
  await wait(() => evaluate("!!document.querySelector('[data-ops-fleet-bar]')"));
  await snap('08-screens-fleet-readiness-1366.png');
  checks.push({ screen: 'screens-fleet-1366', filterBtns: await evaluate("document.querySelectorAll('[data-ops-fleet-filter]').length") });

  // 6. Mobile 390x844 & 375x812 + PT/EN/ES overflow checks on Reports & Templates
  for (const [w, h] of [[390, 844], [375, 812]]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
    for (const lang of ['pt', 'en', 'es']) {
      await evaluate(`(async()=>{applyLanguage(${JSON.stringify(lang)});reportSection='content';state.view='reports';await renderViewQueued();return true})()`);
      await wait(() => evaluate("!!document.querySelector('[data-wl-report-pdf]')"));
      const mRep = await evaluate("({w:innerWidth,sw:document.documentElement.scrollWidth})");
      assert.ok(mRep.sw <= mRep.w, `Mobile report overflow ${w}px ${lang}: ${JSON.stringify(mRep)}`);
      if (w === 390 && lang === 'pt') await snap('09-reports-mobile-390.png');
      if (w === 375 && lang === 'en') await snap('10-reports-mobile-375-en.png');

      await evaluate("(async()=>{state.view='contents';state.contentSection='templates';await renderViewQueued();return true})()");
      await wait(() => evaluate("document.querySelectorAll('.tpl-catalog-card').length === 13"));
      const mTpl = await evaluate("({w:innerWidth,sw:document.documentElement.scrollWidth})");
      assert.ok(mTpl.sw <= mTpl.w, `Mobile templates overflow ${w}px ${lang}: ${JSON.stringify(mTpl)}`);
      if (w === 390 && lang === 'es') await snap('11-templates-mobile-390-es.png');
      checks.push({ viewport: `${w}x${h}`, lang, reportOverflow: mRep.sw > mRep.w, templatesOverflow: mTpl.sw > mTpl.w });
    }
  }

  assert.equal(exceptions.length, 0, `JS exceptions detected: ${JSON.stringify(exceptions)}`);
  fs.writeFileSync(path.join(output, 'measurements.json'), JSON.stringify({ checks, exceptions, screenshots: fs.readdirSync(output).filter((f) => f.endsWith('.png')).sort() }, null, 2));
  console.log(JSON.stringify({ ok: true, checks: checks.length, exceptions: exceptions.length, screenshots: fs.readdirSync(output).filter((f) => f.endsWith('.png')).length, output }));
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

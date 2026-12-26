// Run against an isolated, seeded application using an installed Chromium browser.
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

// Runs in the browser. Complex backgrounds are reported separately for visual review.
function scanContrast() {
  const parse = value => {
    const srgb = value.match(/^color\(srgb\s+([^)]*)\)/);
    if (srgb) {
      const [channels, alpha] = srgb[1].split('/');
      const rgb = channels.trim().split(/\s+/).map(Number).map(v => v * 255);
      return [...rgb, alpha === undefined ? 1 : Number(alpha.trim())];
    }
    const match = value.match(/^rgba?\(([^)]+)\)/);
    if (!match) return null;
    const parts = match[1].split(',').map(Number);
    return [parts[0], parts[1], parts[2], parts[3] ?? 1];
  };
  const over = (a, b) => {
    const alpha = a[3] + b[3] * (1 - a[3]);
    return [0, 1, 2].map(i => alpha ? (a[i] * a[3] + b[i] * b[3] * (1 - a[3])) / alpha : 0).concat(alpha);
  };
  const lum = rgb => rgb.slice(0, 3).map(v => {
    const c = v / 255;
    return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  }).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
  const failures = new Map();
  let checked = 0, complex = 0;
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('svg,canvas,script,style,[hidden],[aria-hidden="true"],:disabled')) continue;
    const direct = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    const control = el.matches('input:not([type=checkbox]):not([type=radio]),select,textarea');
    if (!direct && !control) continue;
    const rect = el.getBoundingClientRect(), style = getComputedStyle(el);
    if (!rect.width || !rect.height || style.visibility === 'hidden' || style.display === 'none') continue;
    let bg = [0, 0, 0, 0], complicated = false;
    for (let node = el; node; node = node.parentElement) {
      const s = getComputedStyle(node);
      if (s.display === 'none' || s.visibility === 'hidden') { complicated = true; break; }
      if (s.backgroundImage !== 'none' || Number(s.opacity) !== 1 || s.mixBlendMode !== 'normal') complicated = true;
      const color = parse(s.backgroundColor);
      if (color) bg = over(bg, color);
      if (bg[3] >= .999) break;
    }
    if (complicated) { complex++; continue; }
    bg = over(bg, [255, 255, 255, 1]);
    const fg = parse(style.color);
    if (!fg) { complex++; continue; }
    const actual = over(fg, bg);
    const size = parseFloat(style.fontSize), weight = Number(style.fontWeight);
    const minimum = size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5;
    const contrast = ratio(actual, bg);
    checked++;
    if (contrast + .01 >= minimum) continue;
    const selector = el.tagName.toLowerCase() + [...el.classList].slice(0, 3).map(c => '.' + c).join('');
    const key = [selector, style.color, bg.slice(0, 3).map(Math.round).join(','), minimum].join('|');
    const parent = el.parentElement;
    const entry = failures.get(key) || { selector, parent: parent?.className?.toString().slice(0, 120), text: el.textContent.trim().slice(0, 45), foreground: style.color, background: bg.slice(0, 3).map(Math.round), ratio: +contrast.toFixed(2), minimum, count: 0 };
    entry.count++;
    failures.set(key, entry);
  }
  return { checked, complex, failures: [...failures.values()] };
}

async function main() {
  if (!browserPath) throw new Error('Set CHROMIUM_PATH to a Chromium executable.');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'techplay-contrast-'));
  const { app, close } = await createApp({ dbPath: ':memory:', seed: true, persistSessions: false });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const child = spawn(browserPath, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore', windowsHide: true });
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
    await send('Emulation.setDeviceMetricsOverride', { width: Number(process.env.AUDIT_WIDTH || 1440), height: Number(process.env.AUDIT_HEIGHT || 900), deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: origin });
    for (let i = 0; i < 100; i++) {
      if (await evaluate("typeof state !== 'undefined' && document.readyState === 'complete'").catch(() => false)) break;
      await delay(100);
    }
    await delay(1200);
    const results = [];
    for (const account of ['admin@cocacola.local', 'admin@techplay.local']) {
      const login = await evaluate(`fetch('/api/auth/login',{method:'POST',headers:tabRequestHeaders({'Content-Type':'application/json'}),body:JSON.stringify({email:${JSON.stringify(account)},password:'TechPlay123!'})}).then(r=>r.json()).then(async data=>{if(!data.user)return false; state.user=data.user; state.view='overview'; state.organizationId=null; state.organizationTab=null; await showApp(); return true;})`);
      if (!login) throw new Error('Seed login failed');
      const views = await evaluate("navItems().map(([id]) => id)");
      for (const theme of ['light', 'dark']) {
        await evaluate(`document.documentElement.dataset.theme = '${theme}'; applySystemBackgroundForTheme('${theme}'); applySystemPaletteForTheme('${theme}')`);
        for (const view of [...new Set([...views, 'contents', 'playlists', 'reports', 'system-colors', 'install-app'])]) {
          try {
            await evaluate(`(async()=>{ state.organizationId=null; state.organizationTab=null; state.playlistId=null; state.view=${JSON.stringify(view)}; state.contentSection='files'; await renderView(); })()`);
            await delay(100);
            const scan = await evaluate('(' + scanContrast.toString() + ')()');
            results.push({ account, theme, view, ...scan });
          } catch (error) { results.push({ account, theme, view, error: error.message }); }
        }
        if (account === 'admin@cocacola.local') {
          const sections = await evaluate("contentNavigationSections.map(([id]) => id)");
          for (const section of sections.filter(id => id !== 'files')) {
            try {
              await evaluate(`(async()=>{state.view='contents'; state.contentSection=${JSON.stringify(section)}; await renderView();})()`);
              await delay(100);
              results.push({ account, theme, view: 'contents/' + section, ...await evaluate('(' + scanContrast.toString() + ')()') });
            } catch (error) { results.push({ account, theme, view: 'contents/' + section, error: error.message }); }
          }
        }
      }
    }
    const output = JSON.stringify(results, null, 2);
    if (process.argv[2]) fs.writeFileSync(process.argv[2], output);
    else console.log(output);
  } finally {
    ws?.close(); child.kill(); server.close(); await close();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });

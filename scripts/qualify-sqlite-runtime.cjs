const Module = require('node:module');
const forbidden = new Set(['tar', 'node-gyp', 'prebuild-install', 'cacache', 'make-fetch-happen']);
const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (forbidden.has(request)) throw Error('Dependência de instalação carregada no runtime: ' + request);
  return originalLoad.call(this, request, parent, isMain);
};
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-runtime-boundary-'));
for (const [key, suffix] of Object.entries({
  MEDIA_DATA_DIR: 'media', WHITE_LABEL_DATA_DIR: 'white-label',
  STUDIO_BRANDING_DATA_DIR: 'studio', ORGANIZATION_BRANDING_DATA_DIR: 'organizations',
  DOTENV_CONFIG_PATH: 'absent.env'
})) process.env[key] = path.join(root, suffix);
const { createApp } = require('../src/server');
(async () => {
  const runtime = await createApp({
    dbPath: path.join(root, 'fixture.db'), sessionSecret: crypto.randomUUID(), seed: true,
    persistSessions: true, sessionStorePath: path.join(root, 'sessions.sqlite')
  });
  const server = await new Promise(resolve => {
    const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    const login = await fetch(base + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' })
    });
    if (login.status !== 200) throw Error('Login falhou');
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const summary = await fetch(base + '/api/studio/summary', { headers: { Cookie: cookie } });
    if (summary.status !== 200) throw Error('Resumo falhou');
    const png = await require('sharp')({ create: {
      width: 32, height: 32, channels: 3, background: '#336699'
    }}).png().toBuffer();
    const form = new FormData();
    form.append('files', new Blob([png], { type: 'image/png' }), 'fixture.png');
    const upload = await fetch(base + '/api/org/media', {
      method: 'POST', headers: { Cookie: cookie }, body: form
    });
    if (upload.status !== 200) throw Error('Upload falhou: ' + upload.status);
    console.log('PASS: SQLite, sessão persistente, login, resumo e upload sem módulos de instalação bloqueados.');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await runtime.close();
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => {
  if (path.dirname(root) === os.tmpdir() && path.basename(root).startsWith('tecplay-runtime-boundary-'))
    fs.rmSync(root, { recursive: true, force: true });
});
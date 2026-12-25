const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createApp } = require('../src/server');

async function withApp(defaultApkPath, fn) {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: 'test-secret', seed: true, defaultApkPath });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  try { await fn({ base, cookie }); } finally { await new Promise((resolve) => server.close(resolve)); await runtime.close(); }
}

test('sem APK padrão publicado, o download responde 404 e o painel não o oferece', () => withApp(path.join(os.tmpdir(), 'nao-existe.apk'), async ({ base, cookie }) => {
  assert.equal((await fetch(`${base}/download/aplicativo.apk`)).status, 404);
  const info = await (await fetch(`${base}/api/studio/default-apk`, { headers: { Cookie: cookie } })).json();
  assert.equal(info.available, false);
}));

test('APK padrão publicado baixa sem login, para digitar o endereço na TV', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-apk-'));
  const apk = path.join(dir, 'TecPlay.apk');
  fs.writeFileSync(apk, 'PK conteudo de teste');
  try {
    await withApp(apk, async ({ base, cookie }) => {
      const download = await fetch(`${base}/download/aplicativo.apk`);
      assert.equal(download.status, 200);
      assert.equal(download.headers.get('content-type'), 'application/vnd.android.package-archive');
      assert.match(download.headers.get('content-disposition'), /attachment; filename="?aplicativo\.apk"?/);
      assert.equal(await download.text(), 'PK conteudo de teste');
      const info = await (await fetch(`${base}/api/studio/default-apk`, { headers: { Cookie: cookie } })).json();
      assert.equal(info.available, true);
      assert.equal(info.path, '/download/aplicativo.apk');
    });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

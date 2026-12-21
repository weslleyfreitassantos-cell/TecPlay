const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const crypto = require('node:crypto'), assert = require('node:assert/strict');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-demo-fixture-'));
for (const [key, sub] of Object.entries({ MEDIA_DATA_DIR:'media', WHITE_LABEL_DATA_DIR:'white-label',
  STUDIO_BRANDING_DATA_DIR:'studio', ORGANIZATION_BRANDING_DATA_DIR:'organizations', DOTENV_CONFIG_PATH:'absent' }))
  process.env[key] = path.join(root, sub);
const { createApp } = require('../src/server');
const { get } = require('../src/db');
(async () => {
  let runtime, server;
  try {
    runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
    server = await new Promise(resolve => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = 'http://127.0.0.1:' + server.address().port;
    let cookie;
    async function api(url, body, method = 'POST') {
      const response = await fetch(base + url, { method, headers: {
        'Content-Type':'application/json', ...(cookie ? { Cookie:cookie } : {})
      }, body:JSON.stringify(body) });
      assert.equal(response.status, 200, url);
      const session = response.headers.get('set-cookie');
      if (session) cookie = session.split(';')[0];
      return response.json();
    }
    await api('/api/auth/login', { email:'admin@cocacola.local', password:'TechPlay123!' });
    await api('/api/org/children', { name:'Empresa sintética B' });
    const assets = [];
    for (let i=0; i<6; i++) {
      const png = await require('sharp')({ create:{width:320,height:180,channels:3,background:['#2466a8','#228855','#7733aa','#aa6633','#993355','#225577'][i]} }).png().toBuffer();
      const form = new FormData(); form.append('files', new Blob([png], { type:'image/png' }), 'fixture-'+i+'.png');
      const response = await fetch(base+'/api/org/media', { method:'POST', headers:{Cookie:cookie}, body:form });
      assert.equal(response.status, 200); assets.push((await response.json()).assets[0].id);
    }
    const playlists = [];
    for (let i=0; i<2; i++) {
      const result = await api('/api/org/playlists', { name:'Playlist sintética '+i,
        items:assets.slice(i*3,i*3+3).map(mediaAssetId => ({mediaAssetId,durationSeconds:10})) });
      playlists.push(result.playlist.id);
    }
    for (let i=0; i<3; i++) {
      const license = await get(runtime.db, "SELECT id FROM licenses WHERE status='AVAILABLE' AND customer_id=(SELECT id FROM customers WHERE slug='coca-cola') LIMIT 1");
      assert.ok(license);
      const reg = await api('/api/player/register', {deviceUuid:crypto.randomUUID(),manufacturer:'Laboratório',model:'Simulador',androidVersion:'14'});
      const activation = await api('/api/studio/activate', {activationCode:reg.state.activationCode,terminalName:'Tela sintética '+i,licenseId:license.id});
      await api('/api/org/terminals/'+activation.activation.terminalId+'/playlist', {playlistId:playlists[i%2]}, 'PUT');
    }
    const counts = await get(runtime.db, `SELECT
      (SELECT count(*) FROM organizations WHERE type IN ('CUSTOMER','LINKED')) companies,
      (SELECT count(DISTINCT role) FROM users) roles,
      (SELECT count(*) FROM terminals) screens,
      (SELECT count(*) FROM media_assets) media,
      (SELECT count(*) FROM playlists) playlists`);
    assert.deepEqual(counts, { companies:2, roles:2, screens:3, media:6, playlists:2 });
    console.log(JSON.stringify({result:'PASS',...counts}));
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (runtime) await runtime.close();
    if (path.dirname(root) === os.tmpdir() && path.basename(root).startsWith('tecplay-demo-fixture-'))
      fs.rmSync(root, { recursive:true, force:true });
  }
})().catch(error => { console.error(error.message); process.exitCode=1; });
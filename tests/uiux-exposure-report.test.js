const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-uiux-test-'));
for (const key of ['MEDIA_DATA_DIR','WHITE_LABEL_DATA_DIR','STUDIO_BRANDING_DATA_DIR','ORGANIZATION_BRANDING_DATA_DIR','DOTENV_CONFIG_PATH']) process.env[key] = path.join(fixtureRoot, key);
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');

test('exibição agrega dias de Brasília e respeita período, conteúdo, tela e playlist', async t => {
  t.after(() => {
    const root = path.resolve(fixtureRoot);
    if (path.dirname(root) !== path.resolve(os.tmpdir()) || !path.basename(root).startsWith('tecplay-uiux-test-')) throw Error('Invalid fixture path');
    fs.rmSync(root, { recursive:true, force:true });
  });
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => { const s = runtime.app.listen(0,'127.0.0.1',()=>resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  async function api(route, body, method = 'POST') {
    const form = body instanceof FormData;
    const response = await fetch(base + route, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(!form ? { 'Content-Type':'application/json' } : {}) },
      ...(body ? { body: form ? body : JSON.stringify(body) } : {}) });
    const session = response.headers.get('set-cookie'); if (session) cookie = session.split(';')[0];
    const data = await response.json(); assert.equal(response.status, 200, route); return data;
  }
  try {
    await api('/api/auth/login', { email:'admin@cocacola.local', password:'TechPlay123!' });
    const form = new FormData();
    form.append('files', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')],{type:'image/png'}),'test.png');
    const asset = (await api('/api/org/media',form)).assets[0];
    const playlist = (await api('/api/org/playlists',{name:'Fixture',items:[{mediaAssetId:asset.id,durationSeconds:10}]})).playlist;
    const license = (await api('/api/studio/licenses',null,'GET')).licenses.find(l=>l.status==='AVAILABLE');
    const device = await api('/api/player/register',{deviceUuid:'report-fixture',manufacturer:'Test',model:'Test'});
    const activation = await api('/api/studio/activate',{activationCode:device.state.activationCode,terminalName:'Fixture',licenseId:license.id});
    const terminal = await get(runtime.db,'SELECT id,organization_id FROM terminals WHERE id=?',[activation.activation.terminalId]);
    for (const played of ['2026-12-18T23:30:00.000Z','2026-12-19T02:30:00.000Z','2026-12-19T03:30:00.000Z']) {
      await run(runtime.db,'INSERT INTO playback_events(id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,played_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
        [crypto.randomUUID(),terminal.organization_id,terminal.id,'report-fixture',playlist.id,playlist.items[0].id,asset.id,played,played]);
    }
    const query = new URLSearchParams({ from:'2026-12-18',to:'2026-12-19',assetId:asset.id,terminalId:terminal.id,playlistId:playlist.id });
    const report = await api('/api/studio/reports/playback?' + query,null,'GET');
    assert.equal(report.summary.total_plays,3);
    assert.equal(report.hour_counts.length,24);
    assert.equal(report.hour_counts.reduce((sum,hour)=>sum+hour.play_count,0),3);
    for (const hour of [0,20,23]) assert.equal(report.hour_counts[hour].play_count,1);
    assert.deepEqual(report.days.map(d=>[d.day,d.play_count]),[['2026-12-18',2],['2026-12-19',1]]);
    query.set('to','2026-12-18');
    const localDay = await api('/api/studio/reports/playback?' + query,null,'GET');
    assert.equal(localDay.summary.total_plays,2);
    assert.deepEqual(localDay.days,[{day:'2026-12-18',play_count:2}]);
    assert.ok(localDay.events.some(event=>event.played_at==='2026-12-19T02:30:00.000Z'));
    assert.equal(report.playlists[0].playlist_id,playlist.id);
    query.set('assetId','absent');
    const empty = await api('/api/studio/reports/playback?' + query,null,'GET');
    assert.equal(empty.summary.total_plays,0); assert.deepEqual(empty.days,[]); assert.deepEqual(empty.playlists,[]);
  } finally { await new Promise(r=>server.close(r)); await runtime.close(); }
});

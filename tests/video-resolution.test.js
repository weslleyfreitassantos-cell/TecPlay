const test = require('node:test');
const assert = require('node:assert/strict');
const { execFile, spawnSync } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { videoMetadataFromProbe, readVideoMetadata } = require('../src/shared/media-files');
const { createApp } = require('../src/server');
const { run, get } = require('../src/db');
const execute = promisify(execFile);

test('dimensões de exibição respeitam rotação e duração do contêiner', () => {
  assert.deepEqual(videoMetadataFromProbe({ streams: [{ width: 1920, height: 1080, side_data_list: [{ rotation: -90 }] }], format: { duration: '12.5' } }), { width: 1080, height: 1920, duration: 12.5 });
  assert.deepEqual(videoMetadataFromProbe({ streams: [{ width: 640, height: 360, tags: { rotate: '180' }, duration: '5' }] }), { width: 640, height: 360, duration: 5 });
  assert.deepEqual(videoMetadataFromProbe({}), { width: null, height: null, duration: null });
});

const hasTools = ['ffmpeg', 'ffprobe'].every((command) => spawnSync(command, ['-version'], { windowsHide: true }).status === 0);
test('upload e biblioteca recuperam a resolução vertical de vídeos antigos', { skip: !hasTools }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tecplay-probe-test-'));
  let runtime, server;
  try {
    const file = path.join(dir, 'portrait.mp4');
    await execute('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=32x64:d=1', '-c:v', 'mpeg4', '-y', file]);
    assert.deepEqual(await readVideoMetadata(file), { width: 32, height: 64, duration: 1 });
    runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
    server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = 'http://127.0.0.1:' + server.address().port;
    const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const form = new FormData();
    form.append('files', new Blob([await fs.readFile(file)], { type: 'video/mp4' }), 'portrait.mp4');
    const upload = await fetch(base + '/api/org/media', { method: 'POST', headers: { Cookie: cookie }, body: form });
    const asset = (await upload.json()).assets[0];
    assert.equal(asset.width, 32);
    assert.equal(asset.height, 64);
    await run(runtime.db, 'UPDATE media_assets SET width=NULL,height=NULL,video_metadata_version=0 WHERE id=?', [asset.id]);
    const list = await fetch(base + '/api/org/media', { headers: { Cookie: cookie } });
    const restored = (await list.json()).assets.find((entry) => entry.id === asset.id);
    assert.equal(restored.width, 32);
    assert.equal(restored.height, 64);
    assert.equal((await get(runtime.db, 'SELECT video_metadata_version FROM media_assets WHERE id=?', [asset.id])).video_metadata_version, 1);
    await fetch(base + '/api/org/media/' + asset.id, { method: 'DELETE', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: '{}' });
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (runtime) await runtime.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

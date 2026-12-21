const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { createApp } = require('../src/server');
const { MEDIA_ROOT } = require('../src/shared/media-files');
const { get } = require('../src/db');

async function fixture(options = {}) {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true, ...options });
  const server = await new Promise((resolve) => { const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const close = () => new Promise((resolve) => server.close(async () => { await runtime.close(); resolve(); }));
  const login = async (email = 'admin@cocacola.local') => {
    const response = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'TechPlay123!' }) });
    cookie = response.headers.get('set-cookie').split(';')[0];
  };
  const upload = async (bytes, name = 'fixture.mp3') => {
    const form = new FormData();
    form.append('files', new Blob([bytes], { type: 'audio/mpeg' }), name);
    const response = await fetch(base + '/api/org/media', { method: 'POST', headers: { Cookie: cookie }, body: form });
    return { status: response.status, body: await response.json() };
  };
  return { runtime, base, login, upload, close, get cookie() { return cookie; } };
}

test('issue 220: uploads concorrentes não podem ultrapassar a cota da organização', async () => {
  const s = await fixture({ storageQuotaBytes: 100 });
  try {
    await s.login();
    const [a, b] = await Promise.all([s.upload(Buffer.alloc(70, 1), 'a.mp3'), s.upload(Buffer.alloc(70, 2), 'b.mp3')]);
    assert.equal([a.status, b.status].filter((status) => status === 200).length, 1);
    assert.equal([a.status, b.status].filter((status) => status === 413).length, 1);
  } finally { await s.close(); }
});

test('issue 220: entidade numérica fora do intervalo não derruba o parser RSS', async () => {
  const s = await fixture({ externalFetch: async () => new Response('<rss><channel><item><title>Seguro &#x110000; &amp; ok</title></item></channel></rss>', { headers: { 'content-type': 'application/rss+xml' } }) });
  try {
    await s.login();
    const response = await fetch(s.base + '/api/org/external-content/folders', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: s.cookie }, body: JSON.stringify({ name: 'RSS' }) });
    const folder = await response.json();
    const source = await fetch(s.base + '/api/org/external-content/sources', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: s.cookie }, body: JSON.stringify({ name: 'Fixture', url: 'https://example.test/feed', folderId: folder.folder.id }) });
    const sourceBody = await source.json();
    const preview = await fetch(s.base + `/api/org/external-content/sources/${sourceBody.source.id}/preview`, { headers: { Cookie: s.cookie } });
    assert.equal(preview.status, 200);
  } finally { await s.close(); }
});

test('issue 220: quota da organização é configurável e aparece no resumo', async () => {
  const s = await fixture({ storageQuotaBytes: 321 });
  try {
    await s.login('admin@techplay.local');
    const org = await get(s.runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola'");
    const response = await fetch(s.base + `/api/admin/organizations/${org.id}/storage-quota`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: s.cookie }, body: JSON.stringify({ quotaBytes: 654 }) });
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.quota_bytes, 654);
    const summary = await fetch(s.base + '/api/admin/summary?organizationId=' + encodeURIComponent(org.id), { headers: { Cookie: s.cookie } });
    assert.equal((await summary.json()).summary.storage_limit_bytes, 654);
  } finally { await s.close(); }
});

test('issue 220: temporários antigos de upload são limpos ao iniciar o app', async () => {
  const incoming = path.join(MEDIA_ROOT, '.incoming');
  await fs.promises.mkdir(incoming, { recursive: true });
  const stale = path.join(incoming, `issue-220-${crypto.randomUUID()}`);
  await fs.promises.writeFile(stale, 'stale');
  const old = new Date(Date.now() - 2 * 86400000);
  await fs.promises.utimes(stale, old, old);
  const s = await fixture({ uploadTempTtlMs: 60 * 60 * 1000 });
  try { assert.equal(fs.existsSync(stale), false); } finally { await s.close(); }
});

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tempMediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-powerbi-media-'));
process.env.MEDIA_DATA_DIR = tempMediaDir;
const { createApp } = require('../src/server');

const feature = require('../src/features/powerbi-embeds')({});

test('Power BI: só aceita links https dos domínios oficiais e entende o código <iframe>', () => {
  const pub = feature.normalizeReportUrl('https://app.powerbi.com/view?r=abc123');
  assert.equal(pub.embeddable, true);
  assert.equal(pub.kind, 'PUBLIC_WEB');
  const secure = feature.normalizeReportUrl('<iframe title="Vendas" width="600" src="https://app.powerbi.com/reportEmbed?reportId=1&amp;groupId=2&amp;autoAuth=true" frameborder="0"></iframe>');
  assert.equal(secure.embeddable, true);
  assert.equal(secure.kind, 'SECURE_EMBED');
  assert.match(secure.url, /reportId=1&groupId=2/);
  const normal = feature.normalizeReportUrl('https://app.powerbi.com/groups/me/reports/1/ReportSection');
  assert.equal(normal.embeddable, false);
  assert.equal(normal.kind, 'LINK_ONLY');
  for (const bad of ['http://app.powerbi.com/view?r=1', 'https://evil.example.com/view?r=1', 'https://app.powerbi.com.evil.com/view?r=1', 'https://user:pw@app.powerbi.com/view?r=1', 'javascript:alert(1)', 'não é link', '']) {
    assert.throws(() => feature.normalizeReportUrl(bad), (error) => error.statusCode === 400, bad);
  }
});

test('Power BI: administrador cadastra, edita e remove; editor só vê; empresas não se misturam', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  let server;
  try {
    server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const login = async (email, password) => {
      const res = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      assert.equal(res.status, 200);
      return res.headers.get('set-cookie').split(';')[0];
    };
    const call = (cookie) => async (method, url, body) => {
      const res = await fetch(`${base}${url}`, { method, headers: { Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, json: await res.json().catch(() => null) };
    };
    const admin = call(await login('admin@cocacola.local', 'TechPlay123!'));
    const superAdmin = call(await login('admin@techplay.local', 'TechPlay123!'));

    assert.equal((await admin('POST', '/api/org/powerbi/reports', { name: 'Vendas', url: 'https://evil.example.com/view?r=1' })).status, 400);
    assert.equal((await admin('POST', '/api/org/powerbi/reports', { name: '', url: 'https://app.powerbi.com/view?r=1' })).status, 400);
    const created = await admin('POST', '/api/org/powerbi/reports', { name: 'Vendas da rede', description: 'Painel mensal', url: 'https://app.powerbi.com/view?r=eyJrIjoiMSJ9' });
    assert.equal(created.status, 200);
    const report = created.json.report;
    assert.equal(report.embeddable, true);

    const list = (await admin('GET', '/api/org/powerbi/reports')).json;
    assert.equal(list.reports.length, 1);
    assert.equal(list.can_manage, true);

    // editor da empresa vê, mas não altera
    const newUser = await admin('POST', '/api/org/users', { name: 'Editor BI', email: 'editor.bi@cocacola.local', password: 'Editor123!', role: 'EDITOR' });
    assert.equal(newUser.status, 200);
    const editor = call(await login('editor.bi@cocacola.local', 'Editor123!'));
    const editorList = await editor('GET', '/api/org/powerbi/reports');
    assert.equal(editorList.status, 200);
    assert.equal(editorList.json.reports.length, 1);
    assert.equal(editorList.json.can_manage, false);
    assert.equal((await editor('POST', '/api/org/powerbi/reports', { name: 'X', url: 'https://app.powerbi.com/view?r=2' })).status, 403);
    assert.equal((await editor('DELETE', `/api/org/powerbi/reports/${report.id}`)).status, 403);

    const patched = await admin('PATCH', `/api/org/powerbi/reports/${report.id}`, { name: 'Vendas (novo nome)' });
    assert.equal(patched.json.report.name, 'Vendas (novo nome)');
    assert.equal(patched.json.report.url, report.url, 'link não muda quando não é enviado');

    // Vincular campanha Power BI em uma playlist e validar module_resources + versão
    const plCreate = await admin('POST', '/api/org/playlists', { name: 'Grade TV Corporativa BI' });
    assert.equal(plCreate.status, 200);
    const playlist = plCreate.json.playlist;
    const attach = await admin('POST', `/api/org/powerbi/reports/${report.id}/playlists`, { playlistId: playlist.id, durationSeconds: 45 });
    assert.equal(attach.status, 200);
    assert.equal(attach.json.attached, true);
    assert.equal(attach.json.duration_seconds, 45);
    const listForPl = (await admin('GET', `/api/org/powerbi/reports?playlistId=${encodeURIComponent(playlist.id)}`)).json;
    assert.equal(listForPl.reports[0].attached, true);
    assert.equal(listForPl.reports[0].playlist_count, 1);
    const plDetail = (await admin('GET', `/api/org/playlists/${encodeURIComponent(playlist.id)}`)).json.playlist;
    const pbiRes = (plDetail.module_resources || []).find((m) => m.module_key === 'powerbi');
    assert.ok(pbiRes, 'Campanha Power BI deve constar em playlist.module_resources');
    assert.equal(Number(pbiRes.duration_seconds), 45);
    const detach = await admin('DELETE', `/api/org/powerbi/reports/${report.id}/playlists/${encodeURIComponent(playlist.id)}`);
    assert.equal(detach.status, 200);
    const listAfterDetach = (await admin('GET', `/api/org/powerbi/reports?playlistId=${encodeURIComponent(playlist.id)}`)).json;
    assert.equal(listAfterDetach.reports[0].attached, false);
    assert.equal(listAfterDetach.reports[0].playlist_count, 0);

    // UI: Power BI não deve estar no subnav de Relatórios
    const pbiUiCode = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', '31-powerbi.js'), 'utf8');
    assert.equal(pbiUiCode.includes('#reportsSubnav'), false, 'Power BI não pode ser injetado no menu de Relatórios');

    // administrador de OUTRA empresa não enxerga (nem altera) o relatório
    const created2 = await superAdmin('POST', '/api/admin/customers', { name: 'Empresa Concorrente BI', adminEmail: 'admin@concorrente.local', adminPassword: 'Concorrente123!' });
    assert.equal(created2.status, 200);
    const otherAdmin = call(await login('admin@concorrente.local', 'Concorrente123!'));
    const otherList = await otherAdmin('GET', '/api/org/powerbi/reports');
    assert.equal(otherList.status, 200);
    assert.equal(otherList.json.reports.length, 0);
    assert.equal((await otherAdmin('PATCH', `/api/org/powerbi/reports/${report.id}`, { name: 'Invadido' })).status, 404);
    assert.equal((await otherAdmin('DELETE', `/api/org/powerbi/reports/${report.id}`)).status, 404);

    assert.equal((await admin('DELETE', `/api/org/powerbi/reports/${report.id}`)).status, 200);
    assert.equal((await admin('GET', '/api/org/powerbi/reports')).json.reports.length, 0);
    assert.equal((await admin('DELETE', `/api/org/powerbi/reports/${report.id}`)).status, 404);
  } finally {
    if (server) { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); }
    await runtime.close();
    fs.rmSync(tempMediaDir, { recursive: true, force: true });
  }
});

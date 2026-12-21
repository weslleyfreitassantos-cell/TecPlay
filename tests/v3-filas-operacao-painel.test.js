const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tempMediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-v3-filas-painel-'));
process.env.MEDIA_DATA_DIR = tempMediaDir;
const { createApp } = require('../src/server');

async function loginCookie(base, email, password) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  assert.equal(res.status, 200);
  return res.headers.get('set-cookie').split(';')[0];
}

function api(base, cookie) {
  return async (method, url, body) => {
    const res = await fetch(`${base}${url}`, {
      method,
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    let json = null;
    try { json = await res.json(); } catch (_) { json = null; }
    return { status: res.status, json };
  };
}

test('TecPlay Filas: papéis (admin x atendente), guichê aberto/pausado, transições válidas e painel público por link revogável', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  let server;
  try {
    server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const superApi = api(base, await loginCookie(base, 'admin@techplay.local', 'TechPlay123!'));
    const adminCookie = await loginCookie(base, 'admin@cocacola.local', 'TechPlay123!');
    const admin = api(base, adminCookie);
    const me = (await admin('GET', '/api/auth/me')).json;
    const orgId = me.user.organizationId;

    assert.equal((await superApi('PUT', `/api/admin/organizations/${encodeURIComponent(orgId)}/queue-subscription`, { status: 'ACTIVE', maxUnits: 2, maxDesks: 4 })).status, 200);

    // Atendente (editor da empresa)
    const created = await admin('POST', '/api/org/users', { name: 'Atendente Filas', email: 'atendente.filas@cocacola.local', password: 'Atendente123!', role: 'EDITOR' });
    assert.equal(created.status, 200);
    const attendant = api(base, await loginCookie(base, 'atendente.filas@cocacola.local', 'Atendente123!'));

    // Somente o administrador configura unidades, serviços e guichês
    assert.equal((await attendant('POST', '/api/org/queues/units', { name: 'Unidade do atendente' })).status, 403);
    const unit = (await admin('POST', '/api/org/queues/units', { name: 'Unidade Painel', locationLabel: 'Recepção' })).json.unit;
    const service = (await admin('POST', '/api/org/queues/services', { unitId: unit.id, name: 'Atendimento Geral', prefix: 'A' })).json.service;
    const desk = (await admin('POST', '/api/org/queues/desks', { unitId: unit.id, name: 'Guichê 01', serviceIds: [service.id] })).json.desk;
    assert.equal((await attendant('PATCH', `/api/org/queues/desks/${desk.id}`, { name: 'Renomeado pelo atendente' })).status, 403);

    // Edição real persiste
    const svcEdit = await admin('PATCH', `/api/org/queues/services/${service.id}`, { name: 'Atendimento Geral e Retirada', prefix: 'g-1' });
    assert.equal(svcEdit.status, 200);
    assert.equal(svcEdit.json.service.prefix, 'G1');
    assert.equal(svcEdit.json.service.name, 'Atendimento Geral e Retirada');

    // Guichê pausado não chama; atendente pode pausar e reabrir o próprio guichê
    assert.equal((await attendant('PATCH', `/api/org/queues/desks/${desk.id}`, { status: 'PAUSED' })).status, 200);
    const t1 = (await attendant('POST', `/api/org/queues/units/${unit.id}/tickets`, { serviceId: service.id })).json.ticket;
    assert.equal(t1.display_code, 'G1001');
    const pausedCall = await attendant('POST', `/api/org/queues/desks/${desk.id}/call-next`);
    assert.equal(pausedCall.status, 409);
    assert.equal(pausedCall.json.code || pausedCall.json.error, 'QUEUE_DESK_NOT_OPEN');
    assert.equal((await attendant('PATCH', `/api/org/queues/desks/${desk.id}`, { status: 'BROKEN' })).status, 400);
    assert.equal((await attendant('PATCH', `/api/org/queues/desks/${desk.id}`, { status: 'OPEN' })).status, 200);

    // Transições inválidas são recusadas
    assert.equal((await attendant('POST', `/api/org/queues/tickets/${t1.id}/finish`, { outcome: 'COMPLETED' })).status, 409, 'senha em espera não pode ser concluída');
    assert.equal((await attendant('POST', `/api/org/queues/tickets/${t1.id}/finish`, { outcome: 'NO_SHOW' })).status, 409, 'senha em espera não pode ser ausência');
    const called = await attendant('POST', `/api/org/queues/desks/${desk.id}/call-next`);
    assert.equal(called.status, 200);
    assert.equal(called.json.ticket.id, t1.id);
    // Com senha chamada, o guichê não pode ser fechado
    assert.equal((await attendant('PATCH', `/api/org/queues/desks/${desk.id}`, { status: 'CLOSED' })).status, 409);
    assert.equal((await attendant('POST', `/api/org/queues/tickets/${t1.id}/start`)).status, 200);
    assert.equal((await attendant('POST', `/api/org/queues/tickets/${t1.id}/start`)).status, 409, 'não inicia duas vezes');
    assert.equal((await attendant('POST', `/api/org/queues/tickets/${t1.id}/finish`, { outcome: 'NO_SHOW' })).status, 409, 'em atendimento não vira ausência');
    assert.equal((await attendant('POST', `/api/org/queues/tickets/${t1.id}/finish`, { outcome: 'COMPLETED' })).status, 200);
    assert.equal((await attendant('POST', `/api/org/queues/tickets/${t1.id}/finish`, { outcome: 'CANCELLED' })).status, 409, 'concluída não é cancelada depois');
    assert.equal((await attendant('POST', `/api/org/queues/tickets/${t1.id}/transfer`, { targetServiceId: service.id })).status, 409, 'concluída não é transferida');
    assert.equal((await attendant('PATCH', `/api/org/queues/desks/${desk.id}`, { status: 'CLOSED' })).status, 200);

    // Painel público: só o administrador gera o link; o link não exige login e não expõe dados pessoais
    assert.equal((await attendant('POST', `/api/org/queues/units/${unit.id}/panel-link`)).status, 403);
    const link = await admin('POST', `/api/org/queues/units/${unit.id}/panel-link`);
    assert.equal(link.status, 200);
    assert.match(link.json.panel_path, /^\/filas\/painel\/[A-Za-z0-9_-]{30,}$/);
    const token = link.json.panel_token;
    const anon = api(base, null);
    const pub = await anon('GET', `/api/public/queues/panel/${token}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.json.unit.name, 'Unidade Painel');
    assert.equal(pub.json.recent_calls[0].display_code, 'G1001');
    assert.equal(pub.json.recent_calls[0].desk_name, 'Guichê 01');
    const raw = JSON.stringify(pub.json);
    for (const forbidden of ['operator_user_id', 'notes', 'organization_id":"', 'atendente.filas', 'panel_token']) {
      assert.ok(!raw.includes(forbidden), `painel público não pode expor ${forbidden}`);
    }
    const page = await fetch(`${base}${link.json.panel_path}`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /queue-panel\.js/);

    // Link inválido, revogado ou com assinatura suspensa deixa de funcionar
    assert.equal((await anon('GET', '/api/public/queues/panel/token-invalido-que-nao-existe-123')).status, 404);
    await superApi('PUT', `/api/admin/organizations/${encodeURIComponent(orgId)}/queue-subscription`, { status: 'SUSPENDED' });
    assert.equal((await anon('GET', `/api/public/queues/panel/${token}`)).status, 404);
    await superApi('PUT', `/api/admin/organizations/${encodeURIComponent(orgId)}/queue-subscription`, { status: 'ACTIVE', maxUnits: 2, maxDesks: 4 });
    assert.equal((await anon('GET', `/api/public/queues/panel/${token}`)).status, 200);
    const rotated = await admin('POST', `/api/org/queues/units/${unit.id}/panel-link`);
    assert.notEqual(rotated.json.panel_token, token);
    assert.equal((await anon('GET', `/api/public/queues/panel/${token}`)).status, 404, 'link antigo para de funcionar ao trocar');
    assert.equal((await admin('DELETE', `/api/org/queues/units/${unit.id}/panel-link`)).status, 200);
    assert.equal((await anon('GET', `/api/public/queues/panel/${rotated.json.panel_token}`)).status, 404, 'link revogado');
  } finally {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    }
    await runtime.close();
    fs.rmSync(tempMediaDir, { recursive: true, force: true });
  }
});

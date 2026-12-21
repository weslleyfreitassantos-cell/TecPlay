const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tempMediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-v3-crm-iso-'));
process.env.MEDIA_DATA_DIR = tempMediaDir;
const { createApp } = require('../src/server');
const { get, run, nowIso } = require('../src/db');

async function loginCookie(base, email, password) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  assert.equal(res.status, 200);
  return res.headers.get('set-cookie').split(';')[0];
}

test('Comercial: isolamento de vínculos entre empresas, etapas, código sequencial, transições, renovação e documento do contrato', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const db = runtime.db;
  let server;
  try {
    server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const cookie = await loginCookie(base, 'admin@cocacola.local', 'TechPlay123!');
    const call = async (method, url, body) => {
      const res = await fetch(`${base}${url}`, { method, headers: { Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, json: await res.json().catch(() => null) };
    };
    const me = (await call('GET', '/api/auth/me')).json;
    const orgId = me.user.organizationId;

    // Outra empresa com anunciante, campanha e tela próprios
    const ts = nowIso();
    await run(db, "INSERT INTO organizations(id,name,type,status,created_at,updated_at) VALUES('org-alheia','Empresa Alheia','CUSTOMER','ACTIVE',?,?)", [ts, ts]);
    const other = { id: 'org-alheia' };
    await run(db, `INSERT INTO commercial_profiles(id,organization_id,profile_type,display_name,status,created_at,updated_at) VALUES('foreign-adv',?,'ADVERTISER','Anunciante de outra empresa','ACTIVE',?,?)`, [other.id, ts, ts]);
    await run(db, `INSERT INTO ad_campaigns(id,organization_id,name,status,created_at,updated_at) VALUES('foreign-camp',?,'Campanha alheia','DRAFT',?,?)`, [other.id, ts, ts]);
    const cust = await get(db, 'SELECT id FROM customers LIMIT 1');
    await run(db, `INSERT INTO licenses(id,customer_id,owner_organization_id,allocated_organization_id,license_number,status,created_at,updated_at) VALUES('foreign-lic',?,?,?,'LIC-ALHEIA','ACTIVE',?,?)`, [cust.id, other.id, other.id, ts, ts]);
    await run(db, `INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES('foreign-term',?,?,'foreign-lic','Tela alheia','ACTIVE',?,?)`, [cust.id, other.id, ts, ts]);

    // Vínculos de outra empresa são recusados (não aparecem em documentos nem relatórios)
    assert.equal((await call('POST', '/api/org/commercial/proposals', { title: 'P', prospectName: 'X', advertiserProfileId: 'foreign-adv' })).status, 400);
    assert.equal((await call('POST', '/api/org/commercial/proposals', { title: 'P', prospectName: 'X', terminalIds: ['foreign-term'] })).status, 400);
    assert.equal((await call('POST', '/api/org/commercial/contracts', { title: 'C', campaignId: 'foreign-camp' })).status, 400);
    assert.equal((await call('POST', '/api/org/commercial/contracts', { title: 'C', advertiserProfileId: 'foreign-adv' })).status, 400);

    // Etapa CONVERTED só pela conversão; proposta perdida não converte
    const prop = (await call('POST', '/api/org/commercial/proposals', { title: 'Pacote Natal', prospectName: 'Loja Centro', proposedValue: 1200, targetPlays: 300, startDate: '2027-01-01', endDate: '2027-01-31' })).json.proposal;
    assert.equal((await call('PATCH', `/api/org/commercial/proposals/${prop.id}`, { stage: 'CONVERTED' })).status, 409);
    const lost = await call('PATCH', `/api/org/commercial/proposals/${prop.id}`, { stage: 'LOST', changeNote: 'Cliente adiou' });
    assert.equal(lost.status, 200);
    assert.equal(lost.json.proposal.history[0].note, 'Cliente adiou');
    assert.equal((await call('POST', `/api/org/commercial/proposals/${prop.id}/convert`, {})).status, 409);
    assert.equal((await call('PATCH', `/api/org/commercial/proposals/${prop.id}`, { stage: 'NEGOTIATION' })).status, 200);
    const conv = await call('POST', `/api/org/commercial/proposals/${prop.id}/convert`, { createContract: true });
    assert.equal(conv.status, 200);
    const year = new Date().getFullYear();
    assert.equal(conv.json.contract_code, `CTR-${year}-0001`);
    assert.equal((await call('PATCH', `/api/org/commercial/proposals/${prop.id}`, { title: 'Mudou' })).status, 409, 'convertida é somente leitura');
    assert.equal((await call('DELETE', `/api/org/commercial/proposals/${prop.id}`)).status, 409, 'convertida não é excluída');

    // Código sequencial e sem repetição
    const c2 = (await call('POST', '/api/org/commercial/contracts', { title: 'Contrato avulso', startDate: '2027-02-01', endDate: '2027-02-28', contractedInsertions: 500, contractedValue: 900 })).json.contract;
    assert.equal(c2.contract_code, `CTR-${year}-0002`);
    assert.equal((await call('POST', '/api/org/commercial/contracts', { title: 'Repetido', contractCode: c2.contract_code })).status, 409);

    // Transições: rascunho não pode concluir; ativo → suspenso → ativo → concluído; concluído é fechado
    assert.equal((await call('PATCH', `/api/org/commercial/contracts/${c2.id}`, { status: 'COMPLETED' })).status, 409);
    assert.equal((await call('POST', `/api/org/commercial/contracts/${c2.id}/renew`, {})).status, 409, 'rascunho não renova');
    for (const st of ['ACTIVE', 'SUSPENDED', 'ACTIVE', 'COMPLETED']) {
      const r = await call('PATCH', `/api/org/commercial/contracts/${c2.id}`, { status: st });
      assert.equal(r.status, 200, `transição para ${st}`);
    }
    assert.equal((await call('PATCH', `/api/org/commercial/contracts/${c2.id}`, { status: 'ACTIVE' })).status, 409, 'concluído não volta a ativo');
    assert.equal((await call('PATCH', `/api/org/commercial/contracts/${c2.id}`, { contractedInsertions: 1 })).status, 409, 'concluído não muda o pacote');

    // Renovação: novo rascunho no período seguinte, mesmo pacote, vínculo e histórico nos dois
    const renewed = await call('POST', `/api/org/commercial/contracts/${c2.id}/renew`, {});
    assert.equal(renewed.status, 200);
    const nc = renewed.json.contract;
    assert.equal(nc.status, 'DRAFT');
    assert.equal(nc.start_date, '2027-03-01');
    assert.equal(nc.end_date, '2027-03-28');
    assert.equal(nc.contracted_insertions, 500);
    assert.equal(nc.contracted_value_cents, 90000);
    assert.equal(nc.renewed_from_contract_id, c2.id);
    assert.equal(nc.contract_code, `CTR-${year}-0003`);
    assert.equal((await call('POST', `/api/org/commercial/contracts/${c2.id}/renew`, {})).status, 409, 'não renova duas vezes');
    const list = (await call('GET', '/api/org/commercial/contracts')).json.contracts;
    const original = list.find((x) => x.id === c2.id);
    assert.equal(original.history[0].action, 'CONTRACT_RENEWED');
    assert.deepEqual(original.allowed_statuses, []);
    assert.deepEqual(list.find((x) => x.id === nc.id).allowed_statuses.sort(), ['ACTIVE', 'CANCELLED']);

    // Documento do contrato para PDF
    const doc = await call('GET', `/api/org/commercial/contracts/${nc.id}/document`);
    assert.equal(doc.status, 200);
    assert.equal(doc.json.document.contract.contract_code, nc.contract_code);
    assert.ok(doc.json.document.branding.organization_name);
    assert.ok(doc.json.document.disclaimer.includes('jurídica'));
  } finally {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    }
    await runtime.close();
    fs.rmSync(tempMediaDir, { recursive: true, force: true });
  }
});

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { test } = require('node:test');
const { createCompanyHandoff } = require('../src/shared/company-handoff');
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');

test('handoff compartilhado entre instâncias expira, exige destino e origem e só pode ser usado uma vez', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true, persistSessions: false });
  let time = 0;
  const options = { db: runtime.db, run, get, now: () => time, ttl: 10 };
  const sourceInstance = createCompanyHandoff(options);
  const destinationInstance = createCompanyHandoff(options);
  try {
    const user = await get(runtime.db, "SELECT id,role FROM users WHERE email='admin@cocacola.local'");
    const organization = await get(runtime.db, "SELECT id FROM organizations WHERE type='CUSTOMER' LIMIT 1");
    const ticketData = { userId: user.id, role: user.role, organizationId: organization.id, hostname: 'filial.grupotec.dev.br', origin: 'https://central.grupotec.dev.br' };
    const ticket = await sourceInstance.issue(ticketData);
    assert.equal(await destinationInstance.consume(ticket.code, 'outro.grupotec.dev.br', ticketData.origin), null);
    assert.equal(await destinationInstance.consume(ticket.code, ticketData.hostname, 'https://outro.grupotec.dev.br'), null);
    assert.ok(await destinationInstance.consume(ticket.code, ticketData.hostname, ticketData.origin));
    assert.equal(await sourceInstance.consume(ticket.code, ticketData.hostname, ticketData.origin), null);
    const expired = await sourceInstance.issue(ticketData);
    time = 10;
    assert.equal(await destinationInstance.consume(expired.code, ticketData.hostname, ticketData.origin), null);

    const defaultWindowSource = createCompanyHandoff({ db: runtime.db, run, get, now: () => time });
    const defaultWindowTarget = createCompanyHandoff({ db: runtime.db, run, get, now: () => time });
    const delayed = await defaultWindowSource.issue(ticketData);
    const delayedHash = crypto.createHash('sha256').update(delayed.code).digest('hex');
    const delayedRow = await get(runtime.db, 'SELECT expires_at AS expires FROM company_handoffs WHERE code_hash=?', [delayedHash]);
    assert.equal(delayedRow.expires, time + 10 * 60_000);
    time += 5 * 60_000;
    assert.ok(await defaultWindowTarget.consume(delayed.code, ticketData.hostname, ticketData.origin));

    const stored = await get(runtime.db, 'SELECT code_hash FROM company_handoffs WHERE code_hash=?', [delayedHash]);
    assert.equal(stored.code_hash, delayedHash);
    assert.notEqual(stored.code_hash, delayed.code);
  } finally {
    await runtime.close();
  }
});

test('administradores entram no subdomínio autorizado sem senha e sem ampliar acesso', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true, persistSessions: false, domainAutoVerify: false });
  const server = await new Promise(resolve => { const listener = runtime.app.listen(0, '127.0.0.1', () => resolve(listener)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const source = '127.0.0.1';
  const destination = 'filial.grupotec.dev.br';
  function headers(host, extra = {}) { return { host, 'x-techplay-host': host, ...extra }; }
  async function login(email) {
    const response = await fetch(base + '/api/auth/login', { method: 'POST', headers: headers(source, { 'content-type': 'application/json', origin: base }), body: JSON.stringify({ email, password: 'TechPlay123!' }) });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }
  async function issue(cookie, id) {
    return fetch(base + '/api/auth/company-handoff', { method: 'POST', headers: headers(source, { cookie, origin: base, 'content-type': 'application/json' }), body: JSON.stringify({ organizationId: id }) });
  }
  async function consume(code, host = destination) {
    return fetch(base + '/api/auth/company-handoff/consume', { method: 'POST', redirect: 'manual', headers: headers(host, { origin: base, 'content-type': 'application/x-www-form-urlencoded' }), body: new URLSearchParams({ code }) });
  }
  try {
    const tenant = await login('admin@cocacola.local');
    const superAdmin = await login('admin@techplay.local');
    const child = await fetch(base + '/api/org/children', { method: 'POST', headers: headers(source, { cookie: tenant, origin: base, 'content-type': 'application/json' }), body: JSON.stringify({ name: 'Filial' }) });
    assert.equal(child.status, 200);
    const id = (await child.json()).organization.id;
    const now = new Date().toISOString();
    await run(runtime.db, `INSERT INTO organizations(id,name,type,status,created_at,updated_at) VALUES('outside','Outra','CUSTOMER','ACTIVE',?,?)`, [now, now]);
    for (const [org, host] of [[id, destination], ['outside', 'externo.example.com']]) {
      await run(runtime.db, `INSERT INTO organization_domains(id,organization_id,hostname,target_host,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)`, [crypto.randomUUID(), org, host, 'app.example.test', 'VERIFIED', now, now]);
    }
    assert.equal((await issue(tenant, 'outside')).status, 403);
    assert.equal((await (await issue(superAdmin, 'outside')).json()).available, false);
    for (const cookie of [tenant, superAdmin]) {
      const issued = await issue(cookie, id);
      assert.equal(issued.status, 200);
      const { code } = await issued.json();
      assert.ok(code);
      assert.equal((await consume(code, 'outro.grupotec.dev.br')).status, 403);
      const result = await consume(code);
      assert.equal(result.status, 303);
      const tab = new URL(result.headers.get('location'), 'https://example.test').searchParams.get('companyTab');
      const destinationCookie = result.headers.get('set-cookie').split(';')[0];
      const me = await fetch(base + '/api/auth/me', { headers: headers(destination, { cookie: destinationCookie, 'x-tecplay-tab': tab }) });
      assert.equal(me.status, 200);
      assert.ok((await me.json()).user);
      const resolved = await fetch(base + '/api/auth/organization-for-host', { headers: headers(destination, { cookie: destinationCookie, 'x-tecplay-tab': tab }) });
      assert.equal((await resolved.json()).organization.id, id);
      assert.equal((await consume(code)).status, 403);
    }
    const { code } = await (await issue(tenant, id)).json();
    await run(runtime.db, `UPDATE organization_domains SET status='PENDING' WHERE organization_id=?`, [id]);
    assert.equal((await consume(code)).status, 403);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await runtime.close();
  }
});

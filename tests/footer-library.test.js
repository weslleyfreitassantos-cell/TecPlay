'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');

test('Biblioteca de Rodapés: CRUD de rodapé reutilizável com fuso EUA/Brasil e isolamento de empresa', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;

  function makeClient() {
    let cookie = '';
    async function req(path, { method = 'GET', body } = {}) {
      const res = await fetch(base + path, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(cookie ? { Cookie: cookie } : {})
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {})
      });
      if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
      return { status: res.status, body: await res.json().catch(() => ({})) };
    }
    return { req };
  }

  try {
    const superAdmin = makeClient();
    const superLogin = await superAdmin.req('/api/auth/login', { method: 'POST', body: { email: 'admin@techplay.local', password: 'TechPlay123!' } });
    assert.equal(superLogin.status, 200);

    const createB = await superAdmin.req('/api/admin/customers', {
      method: 'POST',
      body: { name: 'Empresa Rodapé B', adminName: 'Admin B', adminEmail: 'rodape-b@tecplay.test', adminPassword: 'TechPlay123!' }
    });
    assert.ok([200, 201].includes(createB.status));

    const adminA = makeClient();
    assert.equal((await adminA.req('/api/auth/login', { method: 'POST', body: { email: 'admin@cocacola.local', password: 'TechPlay123!' } })).status, 200);

    const adminB = makeClient();
    const loginB = await adminB.req('/api/auth/login', { method: 'POST', body: { email: 'rodape-b@tecplay.test', password: 'TechPlay123!' } });
    assert.equal(loginB.status, 200);

    // Criar rodapé na Biblioteca da Empresa A com fuso dos EUA (Nova York)
    const created = await adminA.req('/api/org/techplay/modules/footer/resources', {
      method: 'POST',
      body: {
        name: 'Rodapé Filial Miami',
        resourceType: 'footer',
        config: {
          layoutStyle: 'split-banner',
          backgroundColor: '#09223B',
          textColor: '#FFFFFF',
          accentColor: '#38BDF8',
          bannerMessages: ['Welcome to our Miami store!'],
          timezone: 'America/New_York',
          widgets: ['clock', 'weather', 'logo'],
          logoAccentShape: 'diagonal'
        }
      }
    });
    assert.ok([200, 201].includes(created.status), `status=${created.status} body=${JSON.stringify(created.body)}`);
    assert.equal(created.body.resource.module_key, 'footer');
    assert.equal(created.body.resource.config.layoutStyle, 'split-banner');
    assert.equal(created.body.resource.config.timezone, 'America/New_York');
    assert.deepEqual(created.body.resource.config.widgets, ['clock', 'weather', 'logo']);

    // Listar rodapés da Empresa A
    const listA = await adminA.req('/api/org/techplay/modules/footer');
    assert.equal(listA.status, 200);
    assert.equal(listA.body.resources.length, 1);
    assert.equal(listA.body.resources[0].name, 'Rodapé Filial Miami');

    const orgBId = `customer-${createB.body.customer.id}`;

    // Empresa B não vê o rodapé da Empresa A
    const listB = await superAdmin.req(`/api/organizations/${encodeURIComponent(orgBId)}/techplay/modules/footer`);
    assert.equal(listB.status, 200);
    assert.equal(listB.body.resources.length, 0);

    // Empresa B não pode editar o rodapé da Empresa A
    const forbiddenPatch = await superAdmin.req(`/api/organizations/${encodeURIComponent(orgBId)}/techplay/modules/footer/resources/${created.body.resource.id}`, {
      method: 'PATCH',
      body: { name: 'Tentativa indevida', config: { timezone: 'America/Sao_Paulo' } }
    });
    assert.equal(forbiddenPatch.status, 404);

    const frame = await adminA.req('/api/org/techplay/modules/frame/resources', {
      method: 'POST',
      body: {
        name: 'Diagramação vinculada', resourceType: 'layout',
        config: { layoutKey: 'footer', footer: { ...created.body.resource.config, footerResourceId: created.body.resource.id } }
      }
    });
    assert.ok([200, 201].includes(frame.status), JSON.stringify(frame.body));
    assert.equal(frame.body.resource.config.footer.footerResourceId, created.body.resource.id);

    // Empresa A atualiza para fuso do Brasil (Manaus)
    const updated = await adminA.req(`/api/org/techplay/modules/footer/resources/${created.body.resource.id}`, {
      method: 'PATCH',
      body: {
        name: 'Rodapé Filial Manaus',
        resourceType: 'footer',
        config: {
          layoutStyle: 'ticker-bar',
          bannerMode: 'ticker',
          bannerMessages: ['Aviso Manaus'],
          timezone: 'America/Manaus',
          widgets: ['logo', 'clock']
        }
      }
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.resource.name, 'Rodapé Filial Manaus');
    assert.equal(updated.body.resource.config.timezone, 'America/Manaus');
    assert.equal(updated.body.resource.config.layoutStyle, 'ticker-bar');
    const frames = await adminA.req('/api/org/techplay/modules/frame');
    const linked = frames.body.resources.find(resource => resource.id === frame.body.resource.id);
    assert.equal(linked.config.footer.layoutStyle, 'ticker-bar');
    assert.equal(linked.config.footer.timezone, 'America/Manaus');
    assert.equal(linked.config.footer.footerResourceId, created.body.resource.id);

    // Excluir rodapé
    const deleted = await adminA.req(`/api/org/techplay/modules/footer/resources/${created.body.resource.id}`, {
      method: 'DELETE'
    });
    assert.equal(deleted.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    runtime.close();
  }
});

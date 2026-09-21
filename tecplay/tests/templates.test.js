const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');

const { createApp } = require('../src/server');

async function setup() {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => {
    const httpServer = runtime.app.listen(0, '127.0.0.1', () => resolve(httpServer));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  async function api(endpoint, options = {}) {
    const response = await fetch(base + endpoint, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return { status: response.status, body: await response.json() };
  }
  return { runtime, server, api, close: () => new Promise((resolve) => server.close(async () => { await runtime.close(); resolve(); })) };
}

test('cria, atualiza, duplica e arquiva template com frames separados', async () => {
  const app = await setup();
  try {
    let result = await app.api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    assert.equal(result.status, 200);

    result = await app.api('/api/org/templates', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Recepção 2 colunas', width: 1920, height: 1080, backgroundColor: '#101820',
        frames: [
          { name: 'Conteúdo principal', frameType: 'MEDIA', x: 0, y: 0, width: 1280, height: 1080, zIndex: 0 },
          { name: 'Rodapé informativo', frameType: 'CLOCK', x: 1280, y: 0, width: 640, height: 1080, zIndex: 1, config: { format: 'HH:mm', role: 'FOOTER' } },
        ],
      }),
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.template.frames.length, 2);
    assert.equal(result.body.template.frames[1].frame_type, 'CLOCK');
    assert.equal(result.body.template.frames[1].role, 'FOOTER');
    assert.equal(result.body.template.frames[1].config.role, 'FOOTER');
    const templateId = result.body.template.id;

    result = await app.api(`/api/org/templates/${templateId}`, { method: 'PUT', body: JSON.stringify({ name: 'Recepção atualizada', frames: [{ ...result.body.template.frames[0], x: 80, y: 80, width: 900, height: 900 }] }) });
    assert.equal(result.status, 200);
    assert.equal(result.body.template.name, 'Recepção atualizada');
    assert.equal(result.body.template.frames.length, 1);
    assert.equal(result.body.template.frames[0].x, 80);

    result = await app.api(`/api/org/templates/${templateId}/duplicate`, { method: 'POST', body: JSON.stringify({ name: 'Recepção cópia' }) });
    assert.equal(result.status, 200);
    assert.equal(result.body.template.name, 'Recepção cópia');
    assert.equal(result.body.template.frames.length, 1);

    result = await app.api('/api/org/templates', { method: 'GET' });
    assert.equal(result.status, 200);
    assert.equal(result.body.templates.length, 2);

    result = await app.api('/api/org/templates?includeFrames=1', { method: 'GET' });
    assert.equal(result.status, 200);
    assert.equal(result.body.templates.find((template) => template.id === templateId).frames.length, 1);

    result = await app.api(`/api/org/templates/${templateId}`, { method: 'DELETE' });
    assert.equal(result.status, 200);
    result = await app.api('/api/org/templates', { method: 'GET' });
    assert.equal(result.body.templates.some((template) => template.id === templateId), false);
  } finally {
    await app.close();
  }
});

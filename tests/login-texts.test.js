const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const sharp = require('sharp');
const { createApp } = require('../src/server');
const { nowIso, run, get } = require('../src/db');

async function scenario(fn) {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (url, { method = 'GET', body, cookie, host, headers = {} } = {}) => {
    const response = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(host ? { 'X-TechPlay-Host': host } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, headers: response.headers, body: await response.json().catch(() => null) };
  };
  const login = async (email) => (await call('/api/auth/login', { method: 'POST', body: { email, password: 'TechPlay123!' } })).headers.get('set-cookie').split(';')[0];
  try { await fn({ runtime, call, login }); } finally { await new Promise((resolve) => server.close(resolve)); await runtime.close(); }
}
const icon = async () => `data:image/png;base64,${(await sharp({ create: { width: 300, height: 200, channels: 4, background: '#0a6ebd' } }).png().toBuffer()).toString('base64')}`;
const DEFAULTS = { card_corner: 'round', logo_size: 'medium', login_layout: 'CARD', login_title: '', login_message: '', support_email: '', favicon: '' };
const pick = (branding) => Object.fromEntries(Object.keys(DEFAULTS).map((key) => [key, branding[key]]));

test('o login da plataforma usa os textos, o formato e o ícone escolhidos pelo Super Admin', () => scenario(async ({ call, login }) => {
  const publicBranding = async () => pick((await call('/api/public/branding')).body.branding);
  assert.deepEqual(await publicBranding(), DEFAULTS);
  const cookie = await login('admin@techplay.local');
  const saved = await call('/api/admin/studio-branding/login-texts', { method: 'PUT', cookie, body: { layout: 'SPLIT', title: 'Painel da Rede', message: 'Acesso da equipe', supportEmail: 'Suporte@Empresa.com', favicon: await icon() } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const branding = await publicBranding();
  assert.deepEqual({ ...branding, favicon: '' }, { card_corner: 'round', logo_size: 'medium', login_layout: 'SPLIT', login_title: 'Painel da Rede', login_message: 'Acesso da equipe', support_email: 'suporte@empresa.com', favicon: '' });
  const size = await sharp(Buffer.from(branding.favicon.split(',')[1], 'base64')).metadata();
  assert.deepEqual([size.format, size.width, size.height], ['png', 128, 128]);
  // sem "favicon" no pedido o ícone é mantido; vazio remove
  await call('/api/admin/studio-branding/login-texts', { method: 'PUT', cookie, body: { layout: 'CARD', title: '', message: '', supportEmail: '' } });
  assert.equal((await publicBranding()).favicon, branding.favicon);
  await call('/api/admin/studio-branding/login-texts', { method: 'PUT', cookie, body: { layout: 'CARD', favicon: '' } });
  assert.deepEqual(await publicBranding(), DEFAULTS);
}));

test('cada empresa tem os seus textos no próprio domínio; valores inválidos são recusados', () => scenario(async ({ runtime, call, login }) => {
  const cookie = await login('admin@cocacola.local');
  const { organization_id: orgId } = await get(runtime.db, "SELECT organization_id FROM users WHERE email='admin@cocacola.local'");
  await run(runtime.db, "INSERT INTO organization_domains(id,organization_id,hostname,status,target_host,created_at,updated_at) VALUES(?,?,?,'VERIFIED',?,?,?)", [crypto.randomUUID(), orgId, 'painel.coca.example', 'tecplay.example', nowIso(), nowIso()]);
  const put = (body) => call('/api/studio/branding/login-texts', { method: 'PUT', cookie, body });
  assert.equal((await put({ layout: 'SPLIT', title: 'Coca TV' })).status, 200);
  assert.equal((await call('/api/public/branding', { host: 'painel.coca.example' })).body.branding.login_title, 'Coca TV');
  assert.equal((await call('/api/public/branding')).body.branding.login_title, '', 'não vaza para a plataforma');
  for (const invalid of [{ layout: 'OUTRO' }, { supportEmail: 'sem-arroba' }, { title: 'x'.repeat(81) }, { favicon: 'data:image/svg+xml;base64,PHN2Zy8+' }, { favicon: 'data:image/png;base64,bm90LWFuLWltYWdl' }]) {
    const response = await put(invalid);
    assert.equal(response.status, 400, JSON.stringify(invalid).slice(0, 60));
  }
  assert.equal((await call('/api/public/branding', { host: 'painel.coca.example' })).body.branding.login_title, 'Coca TV', 'recusa não altera');
  assert.equal((await call('/api/admin/studio-branding/login-texts', { method: 'PUT', cookie, body: { layout: 'CARD' } })).status, 403);
}));

test('cantos, tamanho da logo e formato à direita; quem já tinha marca não muda de aparência', () => scenario(async ({ call, login }) => {
  const publicBranding = async () => (await call('/api/public/branding')).body.branding;
  const before = await publicBranding();
  assert.deepEqual([before.login_layout, before.card_corner, before.logo_size], ['CARD', 'round', 'medium']);
  const cookie = await login('admin@techplay.local');
  const put = (body) => call('/api/admin/studio-branding/login-texts', { method: 'PUT', cookie, body });
  assert.equal((await put({ layout: 'SPLIT_RIGHT', corner: 'square', logoSize: 'large' })).status, 200);
  const after = await publicBranding();
  assert.deepEqual([after.login_layout, after.card_corner, after.logo_size], ['SPLIT_RIGHT', 'square', 'large']);
  // pedido sem esses campos não os apaga
  await put({ layout: 'SPLIT_RIGHT', title: 'Oi' });
  assert.deepEqual([(await publicBranding()).card_corner, (await publicBranding()).logo_size], ['square', 'large']);
  for (const invalid of [{ corner: 'oval' }, { logoSize: 'gigante' }]) assert.equal((await put(invalid)).status, 400, JSON.stringify(invalid));
}));

test('Super Admin salva formato e idiomas somente na empresa selecionada', () => scenario(async ({ runtime, call, login }) => {
  const cookie = await login('admin@techplay.local');
  const first = await get(runtime.db, "SELECT organization_id AS id FROM users WHERE email='admin@cocacola.local'");
  const second = { id: 'linked-scope-test' };
  await run(runtime.db, "INSERT INTO organizations(id,name,type,parent_organization_id,status,created_at,updated_at) VALUES(?,?,'LINKED',?,'ACTIVE',?,?)",
    [second.id, 'Subempresa de teste', first.id, nowIso(), nowIso()]);
  const scoped = (id, body) => call('/api/studio/branding/login-texts', {
    method: 'PUT', cookie, headers: { 'X-TecPlay-Branding-Organization': id }, body
  });
  assert.equal((await scoped(first.id, { layout: 'SPLIT', showLanguagePicker: false, corner: 'square' })).status, 200);
  assert.equal((await scoped(second.id, { layout: 'CARD', showLanguagePicker: true, corner: 'round' })).status, 200);
  const read = async id => (await call('/api/admin/organizations/' + id + '/studio-branding', { cookie })).body.branding;
  const a = await read(first.id), b = await read(second.id);
  assert.deepEqual([a.login_layout, a.show_login_language_picker, a.card_corner], ['SPLIT', false, 'square']);
  assert.deepEqual([b.login_layout, b.show_login_language_picker, b.card_corner], ['CARD', true, 'round']);
  const platform = (await call('/api/admin/studio-branding', { cookie })).body.branding;
  assert.equal(platform.login_layout, 'CARD');
  assert.equal(platform.show_login_language_picker, true);
  assert.equal((await scoped('missing-organization', { layout: 'CARD' })).status, 404);
}));

test('editor escolhe o endpoint pelo escopo da tela, inclusive para Super Admin', () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const source = fs.readFileSync('public/js/11-grupos-login-e-cores.js', 'utf8');
  const fn = source.slice(source.indexOf('function loginTextsEndpoint()'), source.indexOf('// Temas prontos:'));
  let company = true;
  const context = { document: { querySelector: () => company ? {} : null }, state: { user: { role: 'SUPER_ADMIN' } } };
  vm.runInNewContext(fn, context);
  assert.equal(context.loginTextsEndpoint().write, '/api/studio/branding/login-texts');
  company = false;
  assert.equal(context.loginTextsEndpoint().write, '/api/admin/studio-branding/login-texts');
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('public/js/10-empresas-e-filtros.js', 'utf8');
const toneFunction = source.slice(source.indexOf('function companyLogoContrastTone('), source.indexOf('function showCompanyAvatarLogo('));
test('logos transparentes ignoram pixels vazios ao escolher o fundo', () => {
  let pixels;
  const context = { clearRect() {}, drawImage() {}, getImageData() { return { data: pixels }; } };
  const sandbox = { document: { createElement() { return { getContext() { return context; } }; } } };
  vm.runInNewContext(toneFunction + '; this.tone = companyLogoContrastTone;', sandbox);
  pixels = Uint8ClampedArray.from([255,255,255,255, 0,0,0,0]);
  assert.equal(sandbox.tone({}), 'light');
  pixels = Uint8ClampedArray.from([12,20,30,255, 255,255,255,0]);
  assert.equal(sandbox.tone({}), 'dark');
  pixels = Uint8ClampedArray.from([0,0,0,0]);
  assert.equal(sandbox.tone({}), '');
});
test('logos já carregadas também recebem contraste', () => {
  const fn = source.slice(source.indexOf('function showCompanyAvatarLogo('), source.indexOf('function syncActiveCompanySwitcherAvatar('));
  let applied = 0;
  const image = { complete: true, naturalWidth: 48, getAttribute() { return '/logo'; } };
  const avatar = { querySelector() { return image; }, isConnected: true, contains() { return true; }, dataset: {} };
  const sandbox = { companyAvatarRequests: new Map(), applyCompanyAvatarContrast(avatar) { applied++; avatar.dataset.logoTone = 'light'; } };
  vm.runInNewContext(fn + '; this.show = showCompanyAvatarLogo;', sandbox);
  sandbox.show(avatar, '/logo');
  assert.equal(applied, 1);
  assert.equal(avatar.dataset.logoTone, 'light');
});

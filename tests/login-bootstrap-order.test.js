const assert = require('node:assert/strict');
const test = require('node:test');
const { appBundle } = require('../src/app-bundle');

test('a atualização inicial do perfil aguarda a inicialização do diretório de logos', () => {
  const code = appBundle().code;
  const deferred = code.indexOf('queueMicrotask(() => refreshUserProfileHeader());');
  const directory = code.indexOf('const companyAvatarDirectory = new Map();');
  assert.ok(deferred >= 0 && directory > deferred);
  assert.doesNotMatch(code, /^refreshUserProfileHeader\(\);/m);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({});
vm.runInContext(fs.readFileSync('public/js/00-nomes-de-pastas.js', 'utf8'), context);

test('nomes de pastas preservam o original e usam traduções locais ou personalizadas', () => {
  const folder = { name: 'Arquivos Gerais de Teste' };
  assert.equal(context.translateMediaFolderName(folder, 'pt'), folder.name);
  assert.equal(context.translateMediaFolderName(folder, 'en'), 'General Test Files');
  assert.equal(context.translateMediaFolderName(folder, 'es'), 'Archivos generales de prueba');
  folder.name_translations = JSON.stringify({ en: 'QA Files' });
  assert.equal(context.translateMediaFolderName(folder, 'en'), 'QA Files');
  assert.equal(context.translateMediaFolderName({ name: 'FortLev' }, 'en'), 'FortLev');
});

test('traduz nomes compostos e numerados sem alterar nomes próprios', () => {
  assert.equal(context.translateMediaFolderName({ name: 'Arquivos Gerais de Clientes' }, 'en'), 'General Client Files');
  assert.equal(context.translateMediaFolderName({ name: 'Arquivos de Teste 2' }, 'en'), 'Test 2 Files');
  assert.equal(context.translateMediaFolderName({ name: 'Arquivos Gerais de Clientes' }, 'es'), 'Archivos Generales de clientes');
  assert.equal(context.translateMediaFolderName({ name: 'Arquivos de FortLev' }, 'en'), 'FortLev Files');
});

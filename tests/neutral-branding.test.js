const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = {};
const base = fs.readFileSync('public/js/01-base-e-idiomas.js', 'utf8');
vm.runInNewContext(base.slice(base.indexOf('function neutralPlatformWording('), base.indexOf('function translateText(value)')), context);

test('legacy interface wording is neutral in the supported languages', () => {
  assert.equal(context.neutralPlatformWording('Abra o TecPlay', 'pt'), 'Abra o aplicativo');
  assert.equal(context.neutralPlatformWording('O app TecPlay roda nas suas telas.', 'pt'), 'O app roda nas suas telas.');
  assert.equal(context.neutralPlatformWording('Open TecPlay', 'en'), 'Open the application');
  assert.equal(context.neutralPlatformWording('The TecPlay app runs on your screens.', 'en'), 'The app runs on your screens.');
  assert.equal(context.neutralPlatformWording('Abre Tec Play', 'es'), 'Abre la aplicación');
  assert.equal(context.neutralPlatformWording('TecPlay Filas', 'pt'), 'Filas');
  assert.equal(context.neutralPlatformWording('TecPlay Queues', 'en'), 'Queues');
  assert.equal(context.neutralPlatformWording('Emedia Player', 'pt'), 'Emedia Player');
});

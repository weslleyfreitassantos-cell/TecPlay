const assert = require('node:assert/strict');
const test = require('node:test');
const { readAppSource } = require('./support/app-source');

// O editor salva sozinho; a função do cabeçalho não pode usar um botão "save" que não existe mais.
test('o cabeçalho do editor de playlist não usa variável inexistente', () => {
  const app = readAppSource();
  const start = app.indexOf('function syncPlaylistEditorHeaderActions(');
  const body = app.slice(start, app.indexOf('\n}\n', start));
  if (/\bsave\b/.test(body.replace(/['"`][^'"`]*['"`]/g, ''))) assert.match(body, /\b(?:const|let) save\b/);
});

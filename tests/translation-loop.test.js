const assert = require('node:assert/strict');
const test = require('node:test');
const { readAppSource } = require('./support/app-source');

// Quem reescreve um texto observado precisa comparar e gravar o texto já traduzido.
// Comparar o texto em português com o traduzido pelo painel cria um laço que trava a página (en/es).
const app = readAppSource();

test('o botão "Excluir selecionados" compara com o texto traduzido', () => {
  assert.match(app, /const selectedLabel = translateText\(`Excluir selecionados/);
});

test('os rótulos curtos da barra do editor comparam com o texto traduzido', () => {
  assert.match(app, /const shown = translateText\(text\);\s*\n\s*if \(span\.textContent !== shown\) span\.textContent = shown;/);
});

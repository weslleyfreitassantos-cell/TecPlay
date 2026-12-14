const assert = require('node:assert/strict');
const test = require('node:test');
const { readAppSource } = require('./support/app-source');

// Textos novos ou renomeados desta versão precisam ter inglês e espanhol cadastrados.
const app = readAppSource();
const triples = new Map([...app.matchAll(/\[\s*'((?:\\'|[^'])+)'\s*,\s*'((?:\\'|[^'])*)'\s*,\s*'((?:\\'|[^'])*)'\s*\]/g)].map((m) => [m[1], [m[2], m[3]]]));

test('textos novos do rodapé, da biblioteca e das telas têm inglês e espanhol', () => {
  for (const text of ['Tamanho dos textos', 'Tamanho da logo', 'Muito grande', 'Como a logo aparece na tela de entrada', 'Igual à faixa da TV. Arraste ou use as setas para reordenar', 'Nome do grupo', 'Playlist para telas selecionadas', 'Desativar tela', 'Link de senha', 'Domínios da empresa', 'Abrir prévia ampliada', 'Prévia ampliada', 'Fechar pré-visualização', 'Abrir página de acesso', 'DNS pendente']) {
    const [english, spanish] = triples.get(text) || [];
    assert.ok(english && spanish, `sem tradução: ${text}`);
  }
});

test('frases com valores também são traduzidas', () => {
  assert.match(app, /Resultados para “\(\.\+\)”/);
  assert.match(app, /Empresa selecionada: \(\.\+\) · escopo organizacional/);
});

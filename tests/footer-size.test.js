const assert = require('node:assert/strict');
const test = require('node:test');
const { normalizeFrameConfig } = require('../src/frame-layouts');

const withFooter = (footer) => normalizeFrameConfig({ layoutKey: 'custom', zones: [{ id: 'main', label: 'Tela', x: 0, y: 0, width: 100, height: 88 }, { id: 'footer', label: 'Rodapé', x: 0, y: 88, width: 100, height: 12 }], footer: { enabled: true, widgets: ['clock', 'logo'], ...footer } }).footer;

test('o rodapé guarda o tamanho dos textos e da logo escolhidos no painel', () => {
  assert.deepEqual([withFooter({ textScale: 1.3, logoScale: 1.15 }).textScale, withFooter({ textScale: 1.3, logoScale: 1.15 }).logoScale], [1.3, 1.15]);
  assert.deepEqual([withFooter({}).textScale, withFooter({}).logoScale], [1, 1], 'sem escolha fica no tamanho normal');
  assert.deepEqual([withFooter({ textScale: 5, logoScale: 'x' }).textScale, withFooter({ textScale: 5, logoScale: 'x' }).logoScale], [1, 1], 'valor fora da lista volta ao normal');
});

test('o rodapé guarda o tipo de separador (seta ou barra diagonal) e a cor dele', () => {
  assert.deepEqual([withFooter({}).separatorStyle, withFooter({}).separatorColor], ['chevron', null], 'padrão: seta na cor de destaque');
  const slash = withFooter({ separatorStyle: 'slash', separatorColor: '#ff8800' });
  assert.deepEqual([slash.separatorStyle, slash.separatorColor], ['slash', '#FF8800']);
  const invalid = withFooter({ separatorStyle: 'estrela', separatorColor: 'azul' });
  assert.deepEqual([invalid.separatorStyle, invalid.separatorColor], ['chevron', null]);
});

test('o rodapé guarda o idioma dos textos da TV (português por padrão)', () => {
  assert.equal(withFooter({}).language, 'pt');
  assert.equal(withFooter({ language: 'en' }).language, 'en');
  assert.equal(withFooter({ language: 'es' }).language, 'es');
  assert.equal(withFooter({ language: 'fr' }).language, 'pt');
});

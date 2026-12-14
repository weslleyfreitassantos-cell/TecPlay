const { readAppSource } = require('./support/app-source');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const app = readAppSource();

test('o assistente de notícia cadastra a fonte sem fechar a janela', () => {
  const markup = app.slice(app.indexOf('function newsFormMarkup('), app.indexOf('function syncNewsQrPixelField('));
  assert.match(app, /data-news-source-toggle/);
  assert.match(markup, /newsSourceCreateMarkup\(sources\)/);
  assert.doesNotMatch(markup, /Cadastre em Informações externas/);
  assert.match(app, /data-news-source-add[\s\S]*?request\('\/api\/org\/external-content\/sources', \{ method: 'POST'/);
});

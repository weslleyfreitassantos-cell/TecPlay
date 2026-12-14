const { readAppSource } = require('./support/app-source');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const app = readAppSource();
const html = read('public/index.html');

test('a biblioteca filtra por tipo e por orientação, sem o filtro de áudio', () => {
  const start = app.indexOf('const MEDIA_LIBRARY_FILTERS');
  const source = app.slice(start, app.indexOf('// fim dos filtros da biblioteca', start));
  const { MEDIA_LIBRARY_FILTERS, matchesMediaFilter } = new Function(`${source}; return { MEDIA_LIBRARY_FILTERS, matchesMediaFilter };`)();
  assert.deepEqual(MEDIA_LIBRARY_FILTERS.map((f) => f.label), ['Todos', 'Imagens', 'Vídeos', 'Horizontal', 'Vertical']);
  const wide = { type: 'IMAGE', width: 1920, height: 1080 };
  const tall = { type: 'VIDEO', width: 1080, height: 1920 };
  const song = { type: 'AUDIO', width: 0, height: 0 };
  const passing = (filter) => [wide, tall, song].filter((asset) => matchesMediaFilter(filter, asset));
  assert.deepEqual(passing('ALL'), [wide, tall, song], 'o MP3 continua em Todos');
  assert.deepEqual(passing('IMAGE'), [wide]);
  assert.deepEqual(passing('VIDEO'), [tall]);
  assert.deepEqual(passing('HORIZONTAL'), [wide]);
  assert.deepEqual(passing('VERTICAL'), [tall]);
});

test('o idioma fica dentro do menu da conta', () => {
  const menu = html.indexOf('id="userProfileMenu"');
  const picker = html.indexOf('data-header-language-picker');
  assert.ok(menu > 0 && picker > menu && picker < html.indexOf('data-profile-menu-section="company"'));
  assert.equal(html.split('data-header-language-picker').length, 2, 'só um seletor');
});

const { before, test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');

let app;
let css;
before(async () => {
  [app, css] = await Promise.all([
    readFile(require('node:path').join(__dirname, '..', 'public', 'app.js'), 'utf8'),
    readFile(require('node:path').join(__dirname, '..', 'public', 'styles.css'), 'utf8'),
  ]);
});

test('ação de adicionar à playlist permanece iconográfica com o mais em alto contraste', () => {
  assert.match(app, /class="btn btn-primary icon-btn media-add-button"[^>]*data-action="media-add-to-playlist"[^>]*>\$\{icon\('plus'\)\}<\/button>/);
  assert.doesNotMatch(app, /media-add-button[^>]*>[\s\S]{0,150}<span>Adicionar à playlist<\/span>/);
  assert.match(css, /\.media-library-card-actions \.media-add-button \.icon \{ color: var\(--brand-primary\); stroke-width: 2\.5; \}/);
  assert.match(app, /aria-label="Excluir arquivo da biblioteca"/);
});

test('filtros da biblioteca normalizam o tipo e escondem cards filtrados', () => {
  assert.match(app, /String\(card\.dataset\.assetType \|\| ''\)\.toUpperCase\(\)/);
  assert.match(app, /String\(row\.dataset\.assetType \|\| ''\)\.toUpperCase\(\)/);
  assert.match(css, /\.media-library-grid \[data-media-library-asset\]\[hidden\] \{ display: none !important; \}/);
});

test('programação separa Imagens e vídeos da Biblioteca geral e carrega todas as mídias da empresa', () => {
  assert.match(app, /section === 'files' \? 'Imagens e vídeos' : sourceLabel/);
  assert.match(app, /requestCached\(`\$\{base\}\/media\?includeFolders=1`\)/);
  assert.match(app, /<h2>Biblioteca<\/h2>/);
});

test('busca, filtros e ordenação da biblioteca de playlist reaplicam os resultados', () => {
  assert.match(app, /event\.target\.closest\('\[data-playlist-library-search\]'\)/);
  assert.match(app, /action === 'playlist-library-type-filter'.{0,180}\.toUpperCase\(\)/);
  assert.match(app, /event\.target\.closest\('\[data-playlist-library-sort\]'\)/);
});

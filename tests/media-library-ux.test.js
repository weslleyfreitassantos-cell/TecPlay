const { readAppSource } = require('./support/app-source');
const { before, test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');

let app;
let css;

test('biblioteca e pastas exibem arquivos sem filtros internos', () => {
  const source = readAppSource();
  assert.ok(source.includes("state.mediaTypeFilter = 'ALL';\n  typeFilters?.remove();"));
  assert.ok(source.includes('matchesWithType = (!isPlaylistAsset || matches) && typeMatches && searchMatches'));
  assert.ok(!source.includes('bar.dataset.opsMediaFilterBar ='));
});

before(async () => {
  [app, css] = await Promise.all([
    Promise.resolve(readAppSource()),
    readFile(require('node:path').join(__dirname, '..', 'public', 'styles.css'), 'utf8'),
  ]);
});

test('ação de adicionar à playlist permanece iconográfica com o mais em alto contraste', () => {
  assert.match(app, /class="btn btn-primary icon-btn media-add-button"[^>]*data-action="(?:library-associate|media-add-to-playlist)"[^>]*>\$\{icon\('plus'\)\}<\/button>/);
  assert.doesNotMatch(app, /media-add-button[^>]*>[\s\S]{0,150}<span>Adicionar à playlist<\/span>/);
  assert.match(css, /\.media-library-card-actions \.media-add-button \.icon \{ color: var\(--brand-primary\); stroke-width: 2\.5; \}/);
  assert.match(app, /aria-label="Excluir arquivo da biblioteca"/);
});

test('associação da biblioteca permite escolher várias playlists ou todas, sempre no Bloco 1', () => {
  assert.match(app, /data-library-association-multiple-toggle/);
  assert.match(app, /data-library-association-select-all/);
  assert.match(app, /form\.getAll\('playlistKeys'\)/);
  assert.match(app, /const zoneId = multiple \? 'main' : \(form\.get\('zoneId'\) \|\| 'main'\)/);
  assert.match(app, /Promise\.allSettled\(selectedDestinations\.map\(associate\)\)/);
  assert.match(css, /\.library-association-playlist-list/);
});

test('filtros da biblioteca normalizam o tipo e escondem cards filtrados', () => {
  assert.match(app, /String\(card\.dataset\.assetType \|\| ''\)\.toUpperCase\(\)/);
  assert.match(app, /String\(row\.dataset\.assetType \|\| ''\)\.toUpperCase\(\)/);
  assert.match(css, /\.media-library-grid \[data-media-library-asset\]\[hidden\] \{ display: none !important; \}/);
});

test('programação separa Imagens e vídeos da Biblioteca geral e carrega todas as mídias da empresa', () => {
  assert.match(app, /section === 'files' \? 'Imagens e vídeos' : sourceLabel/);
  assert.match(app, /requestCached\(`\$\{base\}\/media\?includeFolders=1`\)/);
  const start = app.indexOf('async function loadMediaLibrary()');
  const end = app.indexOf('const driveImagePreloadCache', start);
  assert.ok(start >= 0 && end > start);
  const library = app.slice(start, end);
  assert.match(library, /class="panel media-library-panel"/);
  assert.ok(library.includes("translateText('Biblioteca de mídias')"));
  assert.doesNotMatch(library, /class="view-header"/);
});

test('busca, filtros e ordenação da biblioteca de playlist reaplicam os resultados', () => {
  assert.match(app, /event\.target\.closest\('\[data-playlist-library-search\]'\)/);
  assert.match(app, /action === 'playlist-library-type-filter'.{0,180}\.toUpperCase\(\)/);
  assert.match(app, /event\.target\.closest\('\[data-playlist-library-sort\]'\)/);
});

test('filtro de orientação classifica notícias, previsão, módulos e campeonatos pela orientação configurada', () => {
  assert.match(app, /contentOrientationForModuleResource\(resource, moduleKey\)/);
  assert.match(app, /\['vertical', 'portrait'\]\.includes\(explicit\)/);
  assert.match(app, /\['horizontal', 'landscape'\]\.includes\(explicit\)/);
  assert.match(app, /data-content-orientation="\$\{contentOrientationForModuleResource\(resource, moduleKey\)\}"/);
  assert.match(app, /data-content-orientation="\$\{contentOrientationForGrouping\(group\)\}"/);
  assert.match(app, /label>Orientação do conteúdo<\/label><select name="orientation">/);
  assert.match(app, /body\.config = \{ \.\.\.savedConfig, orientation: body\.orientation === 'portrait' \? 'portrait' : 'landscape' \}/);
  assert.match(app, /newsCardMarkupWithOrientation[\s\S]*?portrait\/i\.test\(key\)/);
  assert.match(app, /class="news-template-card" data-content-orientation="' \+ orientation \+ '"/);
  assert.match(app, /news: '\.news-card, \.news-template-card'/);
  assert.match(app, /weatherResourceCardWithOrientation[\s\S]*?portrait\/i\.test\(key\)/);
  assert.match(app, /const matches = filter === 'ALL' \|\| !visualType \|\| orientation === filter/);
  assert.match(css, /\.techplay-module-resource\[hidden\].*display: none !important/);
  assert.match(css, /\.news-card\[hidden\].*display: none !important/);
  assert.match(css, /\.news-template-card\[hidden\].*display: none !important/);
});

test('copiar item da playlist cria um arquivo de biblioteca independente e nova ocorrência', () => {
  assert.match(app, /action === 'playlist-copy-item'[\s\S]*?\/media\/\$\{encodeURIComponent\(sourceAssetId\)\}\/duplicate/);
  assert.match(app, /media_asset_id: duplicate\.asset\.id/);
  assert.match(app, /id: ''[\s\S]*?item\.parentElement\.insertBefore\(copy, item\.nextSibling\)/);
});

test('itens e agrupamentos da playlist são reordenados por arraste sem botões de subir e descer', () => {
  assert.doesNotMatch(app, /<button[^>]+data-action="playlist-move-(?:item|folder)"/);
  assert.match(app, /class="playlist-item" draggable="true"/);
  assert.match(app, /class="playlist-folder-item[^\"]*" draggable="true"/);
});

test('agendamento da biblioteca usa a mesma mídia compartilhada com as playlists', () => {
  assert.match(app, /data-action="media-asset-schedule"/);
  assert.match(app, /asset\.schedule\?\.enabled/);
  assert.match(app, /Este agendamento pertence ao arquivo da biblioteca e será refletido em todas as playlists e telas que usam esta mídia/);
  assert.match(app, /action === 'media-asset-schedule'\) \{ await openMediaAssetSchedule\(target\)/);
  assert.match(app, /\/media\/\$\{encodeURIComponent\(assetId\)\}\/schedule/);
  assert.match(app, /media-schedule-status/);
});

test('agendamento permite configurar uma janela de horário independente para cada dia', () => {
  assert.match(app, /data-schedule-day-hours/);
  assert.match(app, /function openScheduleDayDialog\(form, day, label\)/);
  assert.match(app, /data-schedule-window-start/);
  assert.match(app, /data-schedule-window-end/);
  assert.match(app, /currentSchedules\[selectedDay\] = ranges/);
  assert.match(app, /data\.daySchedules = parseScheduleJson\(form.get\('daySchedulesJson'\)\)/);
  assert.match(css, /\.schedule-day-dialog-backdrop/);
  assert.match(css, /\.schedule-day-choice\.is-selected/);
});

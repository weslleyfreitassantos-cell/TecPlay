const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readAppSource } = require('./support/app-source');

function searchFixture(query, type = 'ALL', orientation = 'ALL') {
  const source = readAppSource();
  const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
  const playlistPanel = { querySelector: () => ({ value: query }) };
  const libraryPanel = { querySelector: () => ({ value: query }) };
  const makeCard = (dataset, playlist) => ({
    dataset, hidden: false,
    matches: (selector) => selector === (playlist ? '[data-playlist-library-asset]' : '[data-media-library-asset]'),
    closest: () => playlist ? playlistPanel : libraryPanel,
  });
  const cards = [
    makeCard({ assetName: 'tttt.jpg', assetType: 'IMAGE', assetWidth: '800', assetHeight: '400' }, true),
    makeCard({ assetName: 'TT vídeo.mp4', assetType: 'FILE', assetMime: 'video/mp4', assetWidth: '400', assetHeight: '800' }, true),
    makeCard({ assetName: 'cc.jpg', assetType: 'IMAGE', assetWidth: '800', assetHeight: '400' }, true),
    makeCard({ assetName: 'tttt.jpg', assetType: 'IMAGE', assetWidth: '800', assetHeight: '400' }, false),
    makeCard({ assetName: 'cc.jpg', assetType: 'IMAGE', assetWidth: '800', assetHeight: '400' }, false),
  ];
  const context = { state: { playlistLibraryTypeFilter: type, mediaTypeFilter: type }, contentOrientationFilters: { files: orientation } };
  vm.runInNewContext(section('function normalizeSearch(', '\n') + '\n' +
    section('function mediaLibraryAssetType(', 'const MEDIA_LIBRARY_FILTERS') + '\n' +
    section('function orientationForContentCard(', 'function contentOrientationForModuleResource(') + '\n' +
    section('function applyContentOrientation(', 'function syncContentOrientationFilters('), context);
  context.applyContentOrientation('files', { querySelectorAll: (selector) => selector === '[data-playlist-library-asset], [data-media-library-asset]' ? cards : [] });
  return cards.map((card) => !card.hidden);
}

test('busca mantém correspondências na biblioteca e na playlist após aplicar orientação', () => {
  assert.deepEqual(searchFixture('TT'), [true, true, false, true, false]);
  assert.deepEqual(searchFixture('tt', 'VIDEO', 'VERTICAL'), [false, true, false, false, false]);
  assert.deepEqual(searchFixture('inexistente'), [false, false, false, false, false]);
  assert.deepEqual(searchFixture(''), [true, true, true, true, true]);
});

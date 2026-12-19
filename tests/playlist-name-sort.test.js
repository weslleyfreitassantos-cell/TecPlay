const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/03-biblioteca.js'), 'utf8');
const context = vm.createContext({ Intl });
vm.runInContext(source.slice(source.indexOf('const playlistNameCollator'), source.indexOf('function playlistViewMode(')), context);
test('ordena playlists por nome com números em ordem natural sem alterar a lista original', () => {
  const input = ['Playlist 10', 'Playlist 2', 'Playlist 0', 'Playlist 1'].map(name => ({ name }));
  assert.deepEqual(Array.from(context.sortPlaylistsByName(input), p => p.name), ['Playlist 0', 'Playlist 1', 'Playlist 2', 'Playlist 10']);
  assert.equal(input[0].name, 'Playlist 10');
});
test('ordena nomes alfabeticamente sem diferenciar caixa e acentos', () => {
  const input = ['Zebra', 'casa', 'Árvore', 'Banana'].map(name => ({ name }));
  assert.deepEqual(Array.from(context.sortPlaylistsByName(input), p => p.name), ['Árvore', 'Banana', 'casa', 'Zebra']);
});

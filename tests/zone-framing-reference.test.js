const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/11-grupos-login-e-cores.js'), 'utf8');
const start = source.indexOf('function firstZoneFramingReference(');
const end = source.indexOf('new MutationObserver(', start);
const context = vm.createContext({});
vm.runInContext(source.slice(start, end), context);
function row(type, url, hidden = false) {
  return {
    matches: selector => selector === '[data-playlist-item]' || (selector === '[data-playlist-hidden-drive-item]' && hidden),
    querySelector: () => type ? { dataset: { mediaType: type, mediaUrl: url, mediaName: 'Mídia' } } : null
  };
}
test('usa a primeira imagem ou vídeo da ordem atual do bloco', () => {
  const reference = context.firstZoneFramingReference({ children: [
    row('AUDIO', '/audio'), row('IMAGE', '/foto'), row('VIDEO', '/video')
  ] });
  assert.equal(reference.type, 'IMAGE');
  assert.equal(reference.url, '/foto');
  assert.equal(context.firstZoneFramingReference({ children: [row('VIDEO', '/video'), row('IMAGE', '/foto')] }).url, '/video');
});
test('ignora entradas ocultas e blocos sem mídia visual', () => {
  assert.equal(context.firstZoneFramingReference({ children: [row('IMAGE', '/oculta', true), row('AUDIO', '/audio')] }), null);
  assert.equal(context.firstZoneFramingReference(null), null);
});

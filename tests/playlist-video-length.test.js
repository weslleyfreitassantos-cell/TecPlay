const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('playlist video metadata formats the natural duration independently of playback limits', () => {
  const source = fs.readFileSync('public/js/03-biblioteca.js', 'utf8');
  const helper = source.slice(source.indexOf('function playlistVideoLengthLabel'), source.indexOf('playlistItemMarkup = function playlistItemMarkupWithEdit'));
  const format = vm.runInNewContext(helper + '\nplaylistVideoLengthLabel');
  assert.equal(format(10), '10 s');
  assert.equal(format(630), '10 min 30 s');
  assert.equal(format(4200), '1 h 10 min');
  assert.equal(format(null), '');
  assert.equal(format(-1), '');
});

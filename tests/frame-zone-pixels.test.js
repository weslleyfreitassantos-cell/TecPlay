const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('public/js/08-modulos-diagramacao-e-rodape.js', 'utf8');
const fn = source.slice(source.indexOf('function frameZonePixelSize('), source.indexOf('function syncFrameZonePixels('));
const size = vm.runInNewContext('(' + fn.trim() + ')');
test('recommended frame pixels follow screen orientation and zone proportions', () => {
  assert.equal(JSON.stringify(size({width:50,height:100}, 'landscape')), '{"width":960,"height":1080}');
  assert.equal(JSON.stringify(size({width:50,height:100}, 'portrait')), '{"width":540,"height":1920}');
  assert.equal(JSON.stringify(size({width:100,height:25}, 'landscape')), '{"width":1920,"height":270}');
});

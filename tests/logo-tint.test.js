const { test } = require('node:test');
const assert = require('node:assert/strict');
const { recolorLogoPixels } = require('../public/js/00-logo-tint');

test('recoloração preserva transparência e tons da imagem original', () => {
  const pixels = Uint8Array.from([0,0,0,0, 30,30,30,255, 180,180,180,128]);
  recolorLogoPixels(pixels, '#19F58F', 3, 1);
  assert.deepEqual([...pixels.slice(0, 4)], [0,0,0,0]);
  assert.equal(pixels[7], 255);
  assert.equal(pixels[11], 128);
  assert.notDeepEqual([...pixels.slice(4, 7)], [...pixels.slice(8, 11)]);
});

test('recoloração preserva fundo uniforme conectado às bordas', () => {
  const pixels = Uint8Array.from(Array.from({length: 9}, (_, i) => i === 4 ? [20,40,100,255] : [255,255,255,255]).flat());
  recolorLogoPixels(pixels, '#19F58F', 3, 3);
  assert.deepEqual([...pixels.slice(0,4)], [255,255,255,255]);
  assert.deepEqual([...pixels.slice(16,20)], [25,245,143,255]);
});

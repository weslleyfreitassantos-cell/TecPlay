const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { renderWhiteLabelArtwork } = require('../src/shared/white-label-images');

test('derived splash and TV banner preserve the brand color in transparent logo padding', async () => {
  const logo = await sharp({ create: { width: 590, height: 352, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } } })
    .composite([{ input: await sharp({ create: { width: 300, height: 80, channels: 4, background: '#ffffff' } }).png().toBuffer(), gravity: 'center' }])
    .png().toBuffer();
  for (const [kind, width, height, x, y] of [['splash', 1080, 1920, 540, 650], ['banner', 1280, 720, 640, 92]]) {
    const artwork = await renderWhiteLabelArtwork(logo, kind, '#1c03d8');
    const { data, info } = await sharp(artwork).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal(info.width, width);
    assert.equal(info.height, height);
    const offset = (y * width + x) * 3;
    assert.deepEqual([...data.subarray(offset, offset + 3)], [28, 3, 216]);
  }
});

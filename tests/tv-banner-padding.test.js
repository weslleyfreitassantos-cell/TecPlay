const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { renderDerivedTvBanner } = require('../src/android-build-worker');

test('derived TV banner preserves the background around a wide transparent logo', async () => {
  const logo = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="60"><rect width="400" height="60" fill="white"/></svg>');
  const banner = await renderDerivedTvBanner(logo, '#1c03d8');
  const { data, info } = await sharp(banner).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width, 1280);
  assert.equal(info.height, 720);
  for (const [x, y] of [[120, 120], [40, 360], [1240, 360], [640, 80]]) {
    const offset = (y * info.width + x) * info.channels;
    assert.deepEqual([...data.subarray(offset, offset + 3)], [28, 3, 216]);
  }
});

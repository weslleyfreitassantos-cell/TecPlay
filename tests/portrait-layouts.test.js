const test = require('node:test');
const assert = require('node:assert/strict');
const { FRAME_LAYOUTS, normalizeFrameConfig } = require('../src/frame-layouts');

test('portrait presets start with fullscreen and retain portrait orientation when saved', () => {
  const portrait = Object.values(FRAME_LAYOUTS).filter(layout => layout.orientation === 'portrait');
  assert.equal(portrait[0].key, 'portrait-fullscreen');
  assert.equal(portrait.length, 7);
  assert.deepEqual(portrait[0].zones.map(({ x, y, width, height }) => [x, y, width, height]), [[0, 0, 100, 100]]);
  for (const layout of portrait) {
    const saved = normalizeFrameConfig({ layoutKey: layout.key, orientation: 'landscape' });
    assert.equal(saved.orientation, 'portrait');
    assert.equal(saved.aspectRatio, '9:16');
    assert.deepEqual(saved.zones, layout.zones);
    for (const zone of saved.zones) {
      assert.ok(zone.x >= 0 && zone.y >= 0 && zone.width > 0 && zone.height > 0);
      assert.ok(zone.x + zone.width <= 100.001 && zone.y + zone.height <= 100.001);
    }
  }
  assert.equal(normalizeFrameConfig({ layoutKey: 'fullscreen' }).orientation, 'landscape');
});

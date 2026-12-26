const test = require('node:test');
const assert = require('node:assert/strict');
const { FRAME_LAYOUTS, normalizeFrameConfig } = require('../src/frame-layouts');

test('preserva fontes do rodapé e rejeita valores desconhecidos', () => {
  const layoutKey = Object.values(FRAME_LAYOUTS).find(layout => layout.zones.some(zone => zone.id === 'footer'))?.key || 'landscape-fullscreen';
  for (const bannerFont of ['system', 'sans', 'condensed', 'serif', 'mono', 'light', 'medium', 'rounded', 'handwritten', 'bold']) {
    assert.equal(normalizeFrameConfig({ layoutKey, footer: { bannerFont } }).footer.bannerFont, bannerFont);
  }
  assert.equal(normalizeFrameConfig({ layoutKey, footer: { bannerFont: 'invalid' } }).footer.bannerFont, 'system');
});

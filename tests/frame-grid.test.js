const test = require('node:test');
const assert = require('node:assert/strict');
const { gridFrameZones, normalizeFrameConfig } = require('../src/frame-layouts');

test('nine blocks fill a 3 × 3 grid without changing their identities', () => {
  const blocks = Array.from({ length: 9 }, (_, i) => ({ id: `block-${i + 1}`, label: `Bloco ${i + 1}` }));
  const grid = gridFrameZones(blocks);
  assert.equal(grid.length, 9);
  assert.deepEqual(grid.map(z => z.id), blocks.map(z => z.id));
  assert.deepEqual(grid.map(z => z.x), [0, 33.333, 66.667, 0, 33.333, 66.667, 0, 33.333, 66.667]);
  assert.deepEqual(grid.map(z => z.y), [0, 0, 0, 33.333, 33.333, 33.333, 66.667, 66.667, 66.667]);
  assert.ok(normalizeFrameConfig({ layoutKey: 'custom', orientation: 'portrait', zones: grid }));
});

test('grid keeps the footer free and fills incomplete rows', () => {
  const footer = { id: 'footer', x: 0, y: 82, width: 100, height: 18 };
  const grid = gridFrameZones(Array.from({ length: 5 }, (_, i) => ({ id: `b${i}` })), footer);
  assert.equal(grid[3].x, 0);
  assert.equal(grid[4].x + grid[4].width, 100);
  assert.equal(grid[4].y + grid[4].height, 82);
});

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const sharedDir = path.join(__dirname, '..', 'src', 'shared');

test('cada módulo de src/shared carrega sozinho e exporta só coisas definidas', () => {
  for (const file of fs.readdirSync(sharedDir).filter((name) => name.endsWith('.js'))) {
    const exported = require(path.join(sharedDir, file));
    for (const [name, value] of Object.entries(exported)) assert.notEqual(value, undefined, `${file}: ${name}`);
  }
});

test('a pasta de mídia continua em data/media depois da mudança de pasta', () => {
  const { MEDIA_ROOT } = require('../src/shared/media-files');
  if (!process.env.MEDIA_DATA_DIR) assert.equal(MEDIA_ROOT, path.resolve(__dirname, '..', 'data', 'media'));
});

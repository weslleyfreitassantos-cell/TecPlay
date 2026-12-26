const test = require('node:test');
const assert = require('node:assert/strict');
const { publicShareUrl } = require('../src/shared/public-share-url');
const path = '/d/' + 'a'.repeat(43);
test('link público usa apenas a origem HTTPS configurada e o token opaco', () => {
  assert.equal(publicShareUrl(path, 'https://downloads.example.com'), 'https://downloads.example.com' + path);
  assert.equal(publicShareUrl(path, ''), null);
});
test('rejeita origens e caminhos inválidos', () => {
  for (const origin of ['http://example.com', 'https://user@example.com', 'https://example.com/path', 'https://example.com/?x=1']) {
    assert.throws(() => publicShareUrl(path, origin));
  }
  assert.throws(() => publicShareUrl('/api/private', 'https://example.com'));
});

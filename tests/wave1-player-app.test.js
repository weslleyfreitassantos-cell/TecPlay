'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const activity = fs.readFileSync(path.join(__dirname, '..', 'TecPlayer', 'app', 'src', 'main', 'java', 'com', 'techplay', 'tecplayer', 'MainActivity.kt'), 'utf8').replace(/\r\n/g, '\n');
const body = (signature) => {
  const start = activity.indexOf(signature);
  assert.ok(start >= 0, signature);
  return activity.slice(start, activity.indexOf('\n    }\n', start));
};

test('licença suspensa ou TV pendente não apaga exibições ainda não enviadas', () => {
  assert.doesNotMatch(body('private fun handleDeviceState('), /clearPlaybackEvents\(\)/);
});

test('registro só apaga exibições quando a TV perde a identidade antiga', () => {
  const register = body('private fun registerDevice()');
  const [success, failure] = register.split('onFailure = { error ->');
  assert.doesNotMatch(success, /clearPlaybackEvents\(\)/);
  assert.match(failure, /remove\("device_uuid"\)[\s\S]*clearPlaybackEvents\(\)/);
});

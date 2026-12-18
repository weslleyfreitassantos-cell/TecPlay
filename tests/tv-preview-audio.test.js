const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('public/js/07-noticias.js', 'utf8');
const helper = source.slice(source.indexOf('function setTvPreviewVideoAudio('), source.indexOf('function openPlaylistTvPreviewModal('));
const setAudio = vm.runInNewContext(`(${helper.trim()})`, {});

test('enabling audio unmutes and immediately requests playback', async () => {
  const calls = [];
  const video = { muted: true, defaultMuted: true, volume: 0, removeAttribute: key => calls.push(key), play: () => { calls.push('play'); return Promise.resolve(); } };
  const result = setAudio(video, true, true);
  assert.equal(video.muted, false);
  assert.equal(video.defaultMuted, false);
  assert.equal(video.volume, 1);
  assert.deepEqual(calls, ['muted', 'play']);
  await result;
  await setAudio(video, false);
  assert.equal(video.muted, true);
});

test('playback rejection is propagated to the audio control', async () => {
  const video = { removeAttribute() {}, play: () => Promise.reject(Error('blocked')) };
  await assert.rejects(setAudio(video, true, true), /blocked/);
});

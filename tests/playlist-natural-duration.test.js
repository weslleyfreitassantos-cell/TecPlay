const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readAppSource } = require('./support/app-source');

test('novas mídias não reutilizam o ID do arquivo como ID do item da playlist', () => {
  const source = readAppSource();
  assert.match(source, /const normalized = \{ \.\.\.asset, id: '', duration_seconds: asset\.media_type === 'IMAGE' \? 10 : -1, media_asset_id:/);
});

test('vídeos não exibem o botão Natural e mantêm duração editável', () => {
  const source = readAppSource();
  const start = source.indexOf('playlistItemMarkup = function playlistItemMarkupWithEdit(');
  const end = source.indexOf('\nfunction playlistItemEditForm', start);
  assert.ok(start >= 0 && end > start);
  const build = new Function('escapeHtml', 'mediaFileFormat', 'mediaFileSize', 'mediaFileResolution', 'mediaPreviewButton', 'icon',
    'let playlistItemMarkup;\n' + source.slice(source.indexOf('function playlistVideoLengthLabel'), start) + source.slice(start, end) + '\nreturn playlistItemMarkup;');
  const render = build(String, () => '', () => '', () => '', () => '', () => '');
  for (const duration of [-1, 12]) {
    const html = render({ media_type: 'VIDEO', media_asset_id: 'v1', duration_seconds: duration }, 0);
    assert.doesNotMatch(html, /class="playlist-duration-natural"/);
    assert.match(html, /data-playlist-duration/);
    assert.match(html, duration === -1 ? /value="-1" placeholder=/ : /value="12" placeholder=/);
  }
});

const { readAppSource } = require('./support/app-source');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const app = readAppSource();

test('a mídia da playlist ganha o botão de agendamento no HTML que as camadas anteriores produzem', () => {
  const start = app.indexOf('const playlistItemMarkupBeforeSchedule');
  const end = app.indexOf('\n};\n', start) + 4;
  // formato real: atributo vazio serializado e legenda com title
  const rendered = '<div class="playlist-item" data-playlist-item="" data-media-id="m1"><small class="playlist-item-meta" title="IMAGE">IMAGE</small></div>';
  const build = new Function('playlistItemMarkup', 'escapeHtml', 'scheduleButtonMarkup', `${app.slice(start, end)}; return playlistItemMarkup;`);
  const markup = build(() => rendered, (value) => String(value).replace(/"/g, '&quot;'), () => '<button class="playlist-item-schedule"></button>');
  const html = markup({ id: 'i1', playlist_id: 'p1', schedule: { days: [1] } }, 0, 1);
  assert.match(html, /data-playlist-item data-item-id="i1" data-schedule="\{&quot;days&quot;:\[1\]\}" data-media-id="m1"/);
  assert.match(html, /<\/small><button class="playlist-item-schedule">/);
});

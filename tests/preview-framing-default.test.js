const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('TV preview defaults to showing the whole media, preserving explicit framing', () => {
  const preview = fs.readFileSync(path.join(__dirname, '../public/js/07-noticias.js'), 'utf8');
  const manifest = fs.readFileSync(path.join(__dirname, '../src/routes/07-painel-e-relatorios.js'), 'utf8');
  assert.match(manifest, /fit: zoneFit\[zone\.id\] \|\| 'contain'/);
  assert.match(preview, /const fit = draft\?\.fit \|\| zoneFits\[id\] \|\| 'contain'/);
  assert.match(preview, /fill: 'cover', contain: 'contain', stretch: 'fill'/);
});

test('salvar enquadramento envia a escolha atual uma única vez e permite tentar novamente', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/11-grupos-login-e-cores.js'), 'utf8');
  const code = source.slice(source.indexOf('const zoneFramingDrafts'), source.indexOf('// Enquadramento salvo por área'));
  const calls = [];
  let fail = false;
  const context = vm.createContext({
    playlistBase: () => '/api/org',
    request: async (url, options) => { if (fail) throw Error('offline'); calls.push({ url, body: JSON.parse(options.body) }); }
  });
  vm.runInContext(code, context);
  const editor = { dataset: { orgId: 'org', playlistId: 'p1' } };
  context.getZoneFramingDrafts(editor).set('main', { fit: 'stretch', position: { x: 50, y: 50 } });
  fail = true;
  await assert.rejects(context.saveZoneFramingDrafts(editor));
  fail = false;
  await context.saveZoneFramingDrafts(editor);
  await context.saveZoneFramingDrafts(editor);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/org/playlists/p1/zones/main/fit');
  assert.equal(calls[0].body.fit, 'stretch');
});

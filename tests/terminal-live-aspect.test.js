const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('janela ao vivo acompanha as dimensoes reais da captura', () => {
  const source = fs.readFileSync('public/js/03-biblioteca.js', 'utf8');
  const start = source.indexOf('function fitTerminalLiveDialog(');
  const end = source.indexOf("if (typeof document !== 'undefined')", start);
  assert.ok(start >= 0 && end > start);
  const fit = vm.runInNewContext(source.slice(start, end) + '; fitTerminalLiveDialog');
  let ratio;
  const dialog = { style: { setProperty: (name, value) => { assert.equal(name, '--terminal-capture-ratio'); ratio = Number(value); } } };
  fit({ naturalWidth: 960, naturalHeight: 573, closest: () => dialog });
  assert.equal(ratio, 960 / 573);
  fit({ naturalWidth: 1920, naturalHeight: 1080, closest: () => dialog });
  assert.equal(ratio, 16 / 9);
  fit({ naturalWidth: 0, naturalHeight: 0, closest: () => dialog });
  assert.equal(ratio, 16 / 9);
});
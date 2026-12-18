const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
test('editing a playlist duration marks the draft without saving', () => {
  const source = fs.readFileSync('public/js/03-biblioteca.js', 'utf8');
  const start = source.indexOf('function handlePlaylistDraftFieldChange');
  const end = source.indexOf('async function savePlaylistEditor', start);
  assert.ok(start >= 0 && end > start);
  const listeners = {};
  let dirty = 0, saved = 0, natural;
  const context = {
    document: { getElementById: () => ({ addEventListener: (name, fn) => listeners[name] = fn }) },
    markPlaylistDraftChanged: () => dirty++,
    savePlaylistEditor: () => saved++
  };
  vm.runInNewContext(source.slice(start, end), context);
  const field = { value: '15', matches: () => true, closest: () => ({ classList: { toggle: (_, value) => natural = value } }) };
  const event = { target: { closest: () => field } };
  listeners.input(event);
  listeners.change(event);
  assert.equal(dirty, 2);
  assert.equal(saved, 0);
  assert.equal(natural, false);
  field.value = '-1';
  listeners.change(event);
  assert.equal(natural, true);
  assert.equal(saved, 0);
});

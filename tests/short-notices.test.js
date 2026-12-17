const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readAppSource } = require('./support/app-source');

test('avisos somem em menos de dois segundos e reiniciam ao repetir', () => {
  const source = readAppSource();
  const start = source.indexOf('function toast(message, isError = false)');
  const end = source.indexOf('\nfunction setLoading(', start);
  assert.ok(start >= 0 && end > start);
  const classes = new Set();
  const node = { textContent: '', classList: {
    toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); },
    remove(name) { classes.delete(name); }, add(name) { classes.add(name); }
  }, setAttribute() {} };
  const timers = new Map();
  let next = 0;
  const toast = new Function('state', 'document', 'window', 'clearTimeout',
    source.slice(start, end) + '; return toast;')({}, { getElementById: () => node },
    { setTimeout(callback, delay) { timers.set(++next, { callback, delay }); return next; } },
    (id) => timers.delete(id));
  toast('Salvo');
  toast('Erro', true);
  assert.equal(timers.size, 1);
  assert.ok(timers.get(next).delay <= 2000);
  timers.get(next).callback();
  assert.ok(classes.has('hidden'));
  assert.equal(node.textContent, '');
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('public/js/07-noticias.js', 'utf8');
const start = source.indexOf('function createTvPreviewClock');
const end = source.indexOf('function openPlaylistTvPreviewModal', start);
const createClock = vm.runInNewContext(source.slice(start, end) + '\ncreateTvPreviewClock');

function fakeClock() {
  let time = 0, id = 0;
  const timers = new Map();
  return {
    now: () => time,
    set(fn, ms) { const key = ++id; timers.set(key, { fn, at: time + ms }); return key; },
    clear(key) { timers.delete(key); },
    tick(ms) {
      time += ms;
      for (const [key, task] of [...timers]) {
        if (task.at <= time) { timers.delete(key); task.fn(); }
      }
    }
  };
}

test('explicit duration respects pauses and cancels stale advances', () => {
  const time = fakeClock();
  let advances = 0;
  const clock = createClock(20, () => advances++, time);
  clock.resume();
  time.tick(10000);
  clock.pause();
  time.tick(30000);
  assert.equal(advances, 0);
  clock.resume();
  time.tick(9999);
  assert.equal(advances, 0);
  time.tick(1);
  assert.equal(advances, 1);
  clock.dispose();
  clock.resume();
  time.tick(30000);
  assert.equal(advances, 1);
});

test('natural video has no fixed timer and advances on ended', () => {
  const time = fakeClock();
  let advances = 0;
  const clock = createClock(-1, () => advances++, time);
  clock.resume();
  time.tick(60000);
  assert.equal(advances, 0);
  assert.match(source, /video\.addEventListener\('ended',[\s\S]*?else advanceZone\(zone\)/);
  clock.dispose();
});

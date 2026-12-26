const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('public/js/32-terminal-simulation.js', 'utf8');
const context = vm.createContext({ Date, Intl });
vm.runInContext(source.slice(source.indexOf('function terminalSimulationScheduled'), source.indexOf('function terminalSimulationAnchor')), context);

test('simulation advances from the last completed item and loops', () => {
  const items = [{ id: 'a', duration_seconds: 10 }, { id: 'b', duration_seconds: 20 }];
  const anchor = { itemId: 'a', endedAt: '2026-01-01T12:00:00Z' };
  const start = Date.parse(anchor.endedAt);
  assert.equal(context.terminalSimulationPosition(items, anchor, start + 5000).item.id, 'b');
  assert.equal(context.terminalSimulationPosition(items, anchor, start + 22000).item.id, 'a');
  assert.equal(context.terminalSimulationPosition(items, anchor, start + 35000).offset, 5);
});

test('simulation respects screen restrictions and scheduled dates', () => {
  const now = new Date('2026-01-01T12:00:00Z');
  assert.equal(context.terminalSimulationScheduled({ schedule: { enabled: true, terminalIds: ['other'] } }, 'screen', now), false);
  assert.equal(context.terminalSimulationScheduled({ schedule: { enabled: true, startDate: '2026-02-01' } }, 'screen', now), false);
  assert.equal(context.terminalSimulationScheduled({ schedule: null }, 'screen', now), true);
});

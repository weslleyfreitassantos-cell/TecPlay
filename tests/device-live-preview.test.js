const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createLivePreview } = require('../src/shared/device-live-preview');

function response() {
  return Object.assign(new EventEmitter(), {
    headers: {}, frames: [], setHeader(k,v) { this.headers[k] = v; },
    flushHeaders() {}, write(frame) { this.frames.push(frame); },
    status(code) { this.code = code; return this; }, end() {}
  });
}
test('live frames reach only subscribers of the same device and are released on close', () => {
  const live = createLivePreview(), a = response(), b = response();
  live.subscribe('a', new EventEmitter(), a);
  live.subscribe('b', new EventEmitter(), b);
  assert.equal(live.requested('a'), true);
  const jpeg = Buffer.from([255,216,255,217]);
  live.publish('a', jpeg);
  assert.equal(a.frames.length, 1);
  assert.equal(b.frames.length, 0);
  assert.match(a.headers['Content-Type'], /multipart/);
  assert.ok(a.frames[0].includes(jpeg));
  const late = response();
  live.subscribe('a', new EventEmitter(), late);
  assert.equal(late.frames.length, 1);
  a.emit('close'); late.emit('close');
  assert.equal(live.requested('a'), false);
  b.emit('close');
});
test('slow clients do not accumulate frames and viewer limits are enforced', () => {
  const live = createLivePreview(), clients = Array.from({length: 9}, response);
  clients.forEach((r) => live.subscribe('a', new EventEmitter(), r));
  assert.equal(clients[8].code, 429);
  clients[0].writableNeedDrain = true;
  live.publish('a', Buffer.from([255,216,255,217]));
  assert.equal(clients[0].frames.length, 0);
  assert.equal(clients[1].frames.length, 1);
});

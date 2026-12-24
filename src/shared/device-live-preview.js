// Ephemeral, authenticated device frames. No live images are stored on disk.
function createLivePreview() {
  const viewers = new Map();
  let total = 0;
  const boundary = 'tecplayframe';
  function part(jpeg) {
    return Buffer.concat([
      Buffer.from('--' + boundary + '\r\nContent-Type: image/jpeg\r\nContent-Length: ' + jpeg.length + '\r\n\r\n'),
      jpeg, Buffer.from('\r\n')
    ]);
  }
  function subscribe(id, req, res) {
    let group = viewers.get(id);
    if (total >= 100 || (group && group.clients.size >= 8)) {
      return res.status(429).end();
    }
    if (!group) {
      group = { clients: new Set(), latest: null, lastFrame: 0 };
      viewers.set(id, group);
    }
    res.setHeader('Content-Type', 'multipart/x-mixed-replace; boundary=' + boundary);
    res.setHeader('Cache-Control', 'private, no-store, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    group.clients.add(res);
    total++;
    const close = () => {
      if (!group.clients.delete(res)) return;
      total--;
      if (!group.clients.size) viewers.delete(id);
    };
    res.on('close', close);
    req.on('aborted', close);
    if (group.latest) res.write(group.latest);
  }
  function requested(id) { return !!viewers.get(id)?.clients.size; }
  function publish(id, jpeg) {
    const group = viewers.get(id);
    if (!group) return;
    const now = Date.now();
    if (now - group.lastFrame < 90) return;
    group.lastFrame = now;
    group.latest = part(jpeg);
    for (const res of group.clients) {
      // Drop frames for slow viewers instead of building an unbounded queue.
      if (!res.destroyed && !res.writableNeedDrain) res.write(group.latest);
    }
  }
  return { subscribe, requested, publish };
}
module.exports = { createLivePreview, livePreview: createLivePreview() };

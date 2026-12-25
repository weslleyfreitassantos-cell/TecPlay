const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../public/js/02-navegacao-e-dashboard.js'), 'utf8');
test('pins use exact coordinates, status colors and group coincident locations', () => {
  const placed = [];
  class Marker {
    constructor(options) { this.options = options; }
    setLngLat(coordinates) { this.coordinates = coordinates; return this; }
    setPopup(popup) { this.popup = popup; return this; }
    addTo() { placed.push(this); return this; }
    remove() {}
  }
  class Popup { setHTML(html) { this.html = html; return this; } }
  const context = {
    window: { maplibregl: { Marker, Popup } },
    document: { createElement: () => ({ setAttribute() {} }) },
    escapeHtml: String, translateText: String
  };
  const code = source.slice(source.indexOf('let dashboardTerminalMarkers ='), source.indexOf('function disposeDashboardMap()'));
  vm.runInNewContext(code + ';renderDashboardTerminalMarkers({}, points);', Object.assign(context, { points: [
    { name: 'A', latitude: -12.9, longitude: -38.4, connection_status: 'ONLINE' },
    { name: 'B', latitude: -12.9, longitude: -38.4, connection_status: 'OFFLINE' },
    { name: 'C', latitude: -23.5, longitude: -46.6, connection_status: 'OFFLINE' }
  ] }));
  assert.equal(placed.length, 2);
  assert.equal(placed[0].options.anchor, 'bottom');
  assert.match(placed[0].options.element.className, /is-mixed/);
  assert.match(placed[1].options.element.className, /is-offline/);
  assert.deepEqual(Array.from(placed[0].coordinates), [-38.4, -12.9]);
  assert.match(placed[0].popup.html, /A.*Online.*B.*Offline/);
});
test('initial view fits Brazil independently of screen positions', () => {
  assert.match(source, /map\.fitBounds\(new window\.maplibregl\.LngLatBounds\(\[-74\.2, -34\.1\], \[-34\.6, 5\.5\]\)/);
  assert.match(source, /const center = savedView\?\.center \|\| dashboardMapDefaultCenter/);
});

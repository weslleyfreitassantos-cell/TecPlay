const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../public/js/02-navegacao-e-dashboard.js'), 'utf8');
const { brazilLocationCodes } = require('../src/shared/brazil-location');
test('IBGE identifica município e UF sem enviar coordenadas a serviços externos', () => {
  assert.deepEqual(brazilLocationCodes(-12.97, -38.49), { state: '29', city: '2927408' });
  assert.deepEqual(brazilLocationCodes(-23.55, -46.63), { state: '35', city: '3550308' });
  assert.deepEqual(brazilLocationCodes(null, null), { state: null, city: null });
});
test('cada tela tem marcador próprio mesmo quando as coordenadas coincidem', () => {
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
    escapeHtml: String, translateText: String,
    map: { project: () => ({ x: 10, y: 10 }) },
    points: [
      { name: 'A', latitude: -12.9, longitude: -38.4, connection_status: 'ONLINE' },
      { name: 'B', latitude: -12.9, longitude: -38.4, connection_status: 'OFFLINE' }
    ]
  };
  const code = source.slice(source.indexOf('let dashboardTerminalMarkers ='), source.indexOf('function disposeDashboardMap()'));
  vm.runInNewContext(code + ';renderDashboardTerminalMarkers(map, points);', context);
  assert.equal(placed.length, 2);
  assert.match(placed[0].options.element.className, /is-online/);
  assert.match(placed[1].options.element.className, /is-offline/);
  assert.notDeepEqual(Array.from(placed[0].options.offset), Array.from(placed[1].options.offset));
  assert.deepEqual(Array.from(placed[0].coordinates), [-38.4, -12.9]);
  assert.deepEqual(Array.from(placed[1].coordinates), [-38.4, -12.9]);
});
test('câmera aproxima município e enquadra Brasil para UFs diferentes', () => {
  const code = source.slice(source.indexOf('function dashboardMapCamera('), source.indexOf('function dashboardMapWarmupTarget('));
  const camera = vm.runInNewContext('const dashboardMapDefaultCenter = [-54.5,-14.2];' + code + ';dashboardMapCamera');
  const a = { latitude: -12.97, longitude: -38.49, location_state_code: '29', location_city_code: '2927408' };
  assert.equal(camera([a, a]).maxZoom, 12);
  assert.equal(camera([a, { ...a, location_city_code: '2905701' }]).maxZoom, 8);
  assert.equal(camera([a, { ...a, location_state_code: '35' }]).maxZoom, 5);
});

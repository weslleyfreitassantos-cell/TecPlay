const fs = require('node:fs');
const zlib = require('node:zlib');
const states = require('./brazil-states.geojson.json');
// IBGE Malhas v3, minimum resolution. Used only to select a camera view.
const municipalities = JSON.parse(zlib.gunzipSync(fs.readFileSync(
  require.resolve('./brazil-municipalities.json.gz')
)));
function polygons(geometry) {
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
}
function bounds(geometry) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const polygon of polygons(geometry)) for (const ring of polygon) for (const [x, y] of ring) {
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
  }
  return box;
}
function prepare(features) { return features.map(f => ({ code: f.properties.codarea, geometry: f.geometry, box: bounds(f.geometry) })); }
const stateIndex = prepare(states.features);
const cityIndex = Object.fromEntries(Object.entries(municipalities).map(([code, features]) => [code, prepare(features)]));
function inRing(lng, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function findArea(index, lng, lat) {
  return index.find(({ box, geometry }) => lng >= box[0] && lat >= box[1] && lng <= box[2] && lat <= box[3] &&
    polygons(geometry).some(p => inRing(lng, lat, p[0]) && !p.slice(1).some(r => inRing(lng, lat, r))))?.code || null;
}
function brazilLocationCodes(latitude, longitude) {
  if (latitude == null || longitude == null) return { state: null, city: null };
  const lat = Number(latitude), lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { state: null, city: null };
  const state = findArea(stateIndex, lng, lat);
  return { state, city: state ? findArea(cityIndex[state] || [], lng, lat) : null };
}
module.exports = { brazilLocationCodes };

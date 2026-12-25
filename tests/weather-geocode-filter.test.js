'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const createWeather = require('../src/features/previsao-do-tempo');

function weatherContext(results) {
  let requestedUrl;
  return {
    weather: createWeather({
      clean(value, max = 200) { return String(value || '').trim().slice(0, max); },
      async weatherFetch(url) {
        requestedUrl = new URL(url);
        return { ok: true, async json() { return { results }; } };
      }
    }),
    requestedUrl: () => requestedUrl
  };
}

test('city geocoding filters by selected Brazilian state and requests enough matches', async () => {
  const context = weatherContext([
    { name: 'Salvador', country: 'Brasil', country_code: 'BR', admin1: 'Bahia', latitude: -12.97, longitude: -38.5 },
    { name: 'Salvador', country: 'Brasil', country_code: 'BR', admin1: 'Bahia do Norte', latitude: -7.1, longitude: -34.8 },
    { name: 'Salvador', country: 'El Salvador', country_code: 'SV', admin1: 'San Salvador', latitude: 13.7, longitude: -89.2 }
  ]);

  const locations = await context.weather.weatherGeocodeLocations({ city: 'Salvador', countryCode: 'BR', admin1: 'Bahia' });

  assert.equal(context.requestedUrl().searchParams.get('countryCode'), 'BR');
  assert.equal(context.requestedUrl().searchParams.get('count'), '100');
  assert.deepEqual(locations.map((location) => location.admin1), ['Bahia']);
});

test('city geocoding keeps ordinary Brazil searches small when no state is selected', async () => {
  const context = weatherContext([
    { name: 'Fortaleza', country: 'Brasil', country_code: 'BR', admin1: 'Ceará', latitude: -3.73, longitude: -38.52 }
  ]);

  const locations = await context.weather.weatherGeocodeLocations({ city: 'Fortaleza', countryCode: 'BR' });

  assert.equal(context.requestedUrl().searchParams.get('countryCode'), 'BR');
  assert.equal(context.requestedUrl().searchParams.get('count'), '12');
  assert.equal(locations[0].city, 'Fortaleza');
});

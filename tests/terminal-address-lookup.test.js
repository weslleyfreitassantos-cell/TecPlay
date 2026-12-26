const test = require('node:test');
const assert = require('node:assert/strict');

test('consulta detalhada informa bairro e endereço sem alterar as coordenadas', async () => {
  const urls = [];
  const { weatherReverseGeocode } = require('../src/features/previsao-do-tempo')({
    weatherFetch: async url => {
      urls.push(url);
      return { ok: true, json: async () => ({
        display_name: 'Travessa São João do Jardim Lobato, São Caetano, Salvador',
        address: { suburb: 'São Caetano', city: 'Salvador', state: 'Bahia' }
      }) };
    }
  });
  const point = { latitude: -12.975634, longitude: -38.49096, detail: true };
  const result = await weatherReverseGeocode(point);
  assert.equal(result.neighborhood, 'São Caetano');
  assert.match(result.addressLabel, /Jardim Lobato/);
  assert.equal(new URL(urls[0]).searchParams.get('zoom'), '18');
  assert.deepEqual(await weatherReverseGeocode(point), result);
  assert.equal(urls.length, 1);
  await assert.rejects(weatherReverseGeocode({ latitude: '', longitude: '', detail: true }), /inválidas/);
});

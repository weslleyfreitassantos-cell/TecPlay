const test = require('node:test');
const assert = require('node:assert/strict');
const createWeather = require('../src/features/previsao-do-tempo');

test('previsão solicita condições atuais e códigos diários do provedor', async () => {
  let url;
  const weather = createWeather({
    nowIso: () => '2026-12-23T17:00:00Z',
    weatherFetch: async value => {
      url = new URL(value);
      return { ok: true, json: async () => ({
        current: { temperature_2m: 29.9, weather_code: 2, is_day: 1, time: '2026-12-23T14:00' },
        daily: { time: ['2026-12-23', '2026-12-24'], weather_code: [55, 2], temperature_2m_max: [31, 30], temperature_2m_min: [24, 23] }
      }) };
    }
  });
  const result = await weather.weatherForecast({ latitude: -12.97, longitude: -38.50 });
  assert.match(url.searchParams.get('current'), /temperature_2m/);
  assert.match(url.searchParams.get('current'), /weather_code/);
  assert.equal(result.currentTemp, 29.9);
  assert.equal(result.currentCode, 2);
  assert.equal(result.isDay, true);
  assert.equal(result.days[0].code, 55);
  assert.equal(result.days[1].date, '2026-12-24');
});

test('dados ausentes permanecem desconhecidos', async () => {
  const weather = createWeather({
    nowIso: () => 'now',
    weatherFetch: async () => ({ ok: true, json: async () => ({
      daily: { time: ['2026-12-23'], weather_code: [null], temperature_2m_max: [null] }
    }) })
  });
  const result = await weather.weatherForecast({ latitude: 0, longitude: 0 });
  assert.equal(result.currentTemp, null);
  assert.equal(result.days[0].code, null);
  assert.equal(result.days[0].max, null);
});

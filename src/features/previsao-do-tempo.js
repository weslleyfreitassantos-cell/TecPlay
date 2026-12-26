// Previsão do tempo: busca de cidade e previsão.
// Funções que antes ficavam dentro de createApp. ctx dá acesso às demais variáveis e funções de createApp.
module.exports = function create(ctx) {
  async function weatherJson(url) {
    if (typeof ctx.weatherFetch !== 'function') throw Object.assign(new Error('A integração meteorológica não está disponível.'), { statusCode: 503, code: 'WEATHER_PROVIDER_UNAVAILABLE' });
    const response = await ctx.weatherFetch(url, {
      headers: { accept: 'application/json', 'user-agent': 'TechPlay/1.0 weather-location' },
      signal: AbortSignal.timeout(10_000)
    });
    if (!response?.ok) throw Object.assign(new Error('Não foi possível consultar os dados meteorológicos.'), { statusCode: 502, code: 'WEATHER_PROVIDER_ERROR' });
    return response.json();
  }

  function weatherLocationFromResult(match) {
    const latitude = Number(match?.latitude ?? match?.lat), longitude = Number(match?.longitude ?? match?.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    const city = ctx.clean(match.name || match.city || match.town || match.village || match.municipality, 120);
    const country = ctx.clean(match.country, 120);
    const countryCode = ctx.clean(match.country_code || match.countryCode, 4).toUpperCase();
    const admin1 = ctx.clean(match.admin1 || match.state, 120);
    if (!city) return null;
    return { city, country, countryCode, admin1, latitude, longitude, timezone: ctx.clean(match.timezone, 80) || 'auto', label: [city, admin1, country].filter(Boolean).join(' · ') };
  }

  async function weatherGeocodeLocations({ city, countryCode, admin1 } = {}) {
    const name = ctx.clean(city, 120);
    if (!name) throw Object.assign(new Error('Informe a cidade.'), { statusCode: 400, code: 'WEATHER_CITY_REQUIRED' });
    const requestedAdmin1 = ctx.clean(admin1, 120);
    const params = new URLSearchParams({ name, count: requestedAdmin1 ? '100' : '12', language: 'pt', format: 'json' });
    if (countryCode) params.set('countryCode', ctx.clean(countryCode, 4).toUpperCase());
    const data = await weatherJson(`https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`);
    const locations = (Array.isArray(data?.results) ? data.results : []).map(weatherLocationFromResult).filter(Boolean);
    if (!requestedAdmin1) return locations;
    const normalizeRegion = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/^(?:estado de|state of)\s+/, '').trim();
    const targetRegion = normalizeRegion(requestedAdmin1);
    return locations.filter((location) => normalizeRegion(location.admin1) === targetRegion);
  }

  async function weatherGeocode({ city, country, admin1, countryCode } = {}) {
    const locations = await weatherGeocodeLocations({ city, countryCode });
    const normalizedCountry = String(country || '').trim().toLowerCase();
    const normalizedAdmin1 = String(admin1 || '').trim().toLowerCase();
    const match = locations.find((location) => (!normalizedCountry || location.country.toLowerCase() === normalizedCountry) && (!normalizedAdmin1 || location.admin1.toLowerCase() === normalizedAdmin1)) || locations[0];
    if (!match) throw Object.assign(new Error('Cidade não encontrada. Confira o nome informado.'), { statusCode: 404, code: 'WEATHER_LOCATION_NOT_FOUND' });
    return match;
  }

  const addressCache = new Map();
  let addressQueue = Promise.resolve();
  let lastAddressRequest = 0;
  async function weatherReverseGeocode({ latitude, longitude, detail = false } = {}) {
    if (latitude == null || longitude == null || String(latitude).trim() === '' || String(longitude).trim() === '') throw Object.assign(new Error('Coordenadas inválidas.'), { statusCode: 400, code: 'WEATHER_LOCATION_INVALID' });
    const lat = Number(latitude), lon = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) throw Object.assign(new Error('A localização do navegador é inválida.'), { statusCode: 400, code: 'WEATHER_LOCATION_INVALID' });
    const params = new URLSearchParams({ format: 'jsonv2', zoom: detail ? '18' : '10', lat: String(lat), lon: String(lon), 'accept-language': 'pt-BR' });
    const url = `https://nominatim.openstreetmap.org/reverse?${params.toString()}`;
    let data;
    if (detail) {
      const key = lat.toFixed(5) + ',' + lon.toFixed(5);
      const cached = addressCache.get(key);
      if (cached && Date.now() - cached.at < 3600000) return cached.value;
      const lookup = addressQueue.then(async () => {
        await new Promise(resolve => setTimeout(resolve, Math.max(0, 1100 - (Date.now() - lastAddressRequest))));
        lastAddressRequest = Date.now();
        return weatherJson(url);
      });
      addressQueue = lookup.catch(() => {});
      data = await lookup;
      const address = data?.address || {};
      const value = {
        addressLabel: data?.display_name || '',
        neighborhood: address.suburb || address.neighbourhood || address.quarter || address.city_district || '',
        city: address.city || address.town || address.village || address.municipality || '',
        state: address.state || ''
      };
      if (addressCache.size >= 256) addressCache.delete(addressCache.keys().next().value);
      addressCache.set(key, { at: Date.now(), value });
      return value;
    }
    data = await weatherJson(url);
    const address = data?.address || {};
    const location = weatherLocationFromResult({ name: address.city || address.town || address.village || address.municipality, country: address.country, country_code: address.country_code, state: address.state, latitude: data?.lat, longitude: data?.lon });
    if (!location) throw Object.assign(new Error('Não foi possível identificar a cidade da sua localização.'), { statusCode: 404, code: 'WEATHER_LOCATION_NOT_FOUND' });
    return location;
  }

  async function weatherForecast(location, unit = 'CELSIUS') {
    const params = new URLSearchParams({ latitude: String(location.latitude), longitude: String(location.longitude), current: 'temperature_2m,weather_code,is_day', daily: 'weather_code,temperature_2m_max,temperature_2m_min', forecast_days: '7', timezone: location.timezone || 'auto', temperature_unit: String(unit).toUpperCase() === 'FAHRENHEIT' ? 'fahrenheit' : 'celsius' });
    const data = await weatherJson(`https://api.open-meteo.com/v1/forecast?${params.toString()}`);
    const daily = data?.daily || {};
    const numeric = (v) => v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null;
    const days = (daily.time || []).slice(0, 7).map((dateValue, index) => ({ date: dateValue, code: numeric(daily.weather_code?.[index]), max: numeric(daily.temperature_2m_max?.[index]), min: numeric(daily.temperature_2m_min?.[index]) }));
    if (!days.length) throw Object.assign(new Error('O provedor não retornou a previsão para esta localização.'), { statusCode: 502, code: 'WEATHER_FORECAST_EMPTY' });
    return { days, currentTemp: numeric(data.current?.temperature_2m), currentCode: numeric(data.current?.weather_code), isDay: data.current?.is_day === 1, currentTime: data.current?.time || '', fetchedAt: ctx.nowIso() };
  }

  async function refreshWeatherResource(resource, force = false) {
    if (!resource || resource.module_key !== 'weather') return resource;
    const config = ctx.parseModuleConfig(resource.config_json);
    let location = { city: config.city, country: config.country, countryCode: config.countryCode, admin1: config.admin1, latitude: Number(config.latitude), longitude: Number(config.longitude), timezone: config.timezone };
    if (config.latitude == null || config.longitude == null || !Number.isFinite(location.latitude) || !Number.isFinite(location.longitude) || Math.abs(location.latitude) > 90 || Math.abs(location.longitude) > 180) location = await weatherGeocode(location);
    const age = Date.now() - Date.parse(config.forecast?.fetchedAt || '');
    const isFresh = !force && age >= 0 && age < 30 * 60 * 1000 && Number.isFinite(config.forecast?.currentTemp) && Array.isArray(config.forecast.days) && config.forecast.days.length >= 7;
    if (!isFresh) config.forecast = await weatherForecast(location, config.unit || 'CELSIUS');
    Object.assign(config, { city: location.city, country: location.country, countryCode: location.countryCode, admin1: location.admin1, latitude: location.latitude, longitude: location.longitude, timezone: location.timezone || 'auto', geocodeLabel: location.label || config.geocodeLabel });
    const serialized = JSON.stringify(ctx.moduleResourceConfig(config, 'weather'));
    if (serialized !== String(resource.config_json || '{}')) { await ctx.run(ctx.db, 'UPDATE techplay_module_resources SET identifier=?,config_json=?,updated_at=? WHERE id=? AND organization_id=? AND module_key=?', [location.city || resource.identifier || resource.name, serialized, ctx.nowIso(), resource.id, resource.organization_id, 'weather']); resource.config_json = serialized; resource.identifier = location.city || resource.identifier; }
    return resource;
  }

  return { weatherJson, weatherLocationFromResult, weatherGeocodeLocations, weatherGeocode, weatherReverseGeocode, weatherForecast, refreshWeatherResource };
};

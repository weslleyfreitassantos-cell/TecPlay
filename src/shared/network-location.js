const { isPublicAddress } = require('../safe-fetch');

// Approximate network location only. Never query private or loopback addresses.
function createNetworkLocation(fetcher = fetch) {
  const cache = new Map();
  return async function locate(rawIp) {
    const ip = String(rawIp || '').replace(/^::ffff:/i, '');
    if (!isPublicAddress(ip)) return null;
    const previous = cache.get(ip);
    if (previous && Date.now() < previous.expires) return previous.promise;
    if (cache.size >= 1000) cache.delete(cache.keys().next().value);
    const entry = { expires: Date.now() + 86400000 };
    entry.promise = (async () => {
      try {
        const response = await fetcher('https://ipwho.is/' + encodeURIComponent(ip) + '?fields=success,latitude,longitude',
          { signal: AbortSignal.timeout(4000), redirect: 'error' });
        if (!response.ok) throw new Error('Network location unavailable');
        const data = await response.json();
        if (!data.success || !Number.isFinite(data.latitude) || !Number.isFinite(data.longitude) ||
            Math.abs(data.latitude) > 90 || Math.abs(data.longitude) > 180 ||
            (data.latitude === 0 && data.longitude === 0)) throw new Error('Invalid network location');
        return { latitude: data.latitude, longitude: data.longitude };
      } catch (_) {
        entry.expires = Date.now() + 15 * 60 * 1000;
        return null;
      }
    })();
    cache.set(ip, entry);
    return entry.promise;
  };
}
module.exports = { createNetworkLocation, locateNetwork: createNetworkLocation() };

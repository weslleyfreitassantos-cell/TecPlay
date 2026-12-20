// Only fresh, complete GPS fixes are accepted from an authenticated player.
function deviceLocationFix(value, now = Date.now()) {
  if (!value || typeof value !== 'object') return null;
  const { latitude, longitude, capturedAt } = value;
  if (typeof latitude !== 'number' || typeof longitude !== 'number' ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180 ||
      (latitude === 0 && longitude === 0) ||
      typeof capturedAt !== 'number' || !Number.isFinite(capturedAt) ||
      capturedAt > now + 30000 || now - capturedAt > 300000) return null;
  return { latitude: Number(latitude.toFixed(6)), longitude: Number(longitude.toFixed(6)), capturedAt: Math.min(capturedAt, now) };
}
module.exports = { deviceLocationFix };

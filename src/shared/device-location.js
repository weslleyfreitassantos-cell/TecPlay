// Only fresh, complete GPS fixes are accepted from an authenticated player.
function deviceLocationFix(value, now = Date.now()) {
  if (!value || typeof value !== 'object') return null;
  const { latitude, longitude, capturedAt, ageMs, accuracy, provider } = value;
  if (provider !== 'gps' || typeof accuracy !== 'number' || !Number.isFinite(accuracy) || accuracy <= 0 || accuracy > 50) return null;
  if (typeof latitude !== 'number' || typeof longitude !== 'number' ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180 ||
      (latitude === 0 && longitude === 0) ||
      typeof capturedAt !== 'number' || !Number.isFinite(capturedAt)) return null;
  // New players report monotonic age to tolerate device/server clock differences.
  if (ageMs !== undefined && (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > 300000)) return null;
  if (ageMs === undefined && (capturedAt > now + 30000 || now - capturedAt > 300000)) return null;
  return { latitude: Number(latitude.toFixed(6)), longitude: Number(longitude.toFixed(6)),
    accuracy, capturedAt: ageMs === undefined ? Math.min(capturedAt, now) : now - ageMs };
}
// Fused fixes can be useful on devices without GPS, but remain estimates.
function referenceDeviceLocationFix(value, now = Date.now()) {
  if (!value || value.provider !== 'fused') return null;
  return deviceLocationFix({ ...value, provider: 'gps' }, now);
}
module.exports = { deviceLocationFix, referenceDeviceLocationFix };

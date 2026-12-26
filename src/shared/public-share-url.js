// The public host must be configured and routed to this service by the operator.
function publicShareUrl(path, configuredOrigin = process.env.APK_PUBLIC_ORIGIN) {
  if (!/^\/d\/[A-Za-z0-9_-]{43}$/.test(path)) throw new Error('Invalid share path');
  if (!configuredOrigin) return null;
  const url = new URL(configuredOrigin);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('APK_PUBLIC_ORIGIN must be an HTTPS origin');
  }
  return new URL(path, url.origin).href;
}
module.exports = { publicShareUrl };

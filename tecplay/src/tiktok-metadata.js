'use strict';

const OEMBED_ENDPOINT = 'https://www.tiktok.com/oembed';

function cleanText(value, maxLength) {
  return String(value || '').replace(/<[^>]*>/gu, ' ').replace(/[\u0000-\u001f\u007f]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, maxLength);
}

function safeHttpsUrl(value, allowedHostSuffix = '.tiktok.com') {
  try {
    const parsed = new URL(String(value || ''));
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== 'https:' || (host !== 'tiktok.com' && !host.endsWith(allowedHostSuffix))) return null;
    if (parsed.username || parsed.password || parsed.port) return null;
    return parsed.toString().slice(0, 2048);
  } catch (_) {
    return null;
  }
}

function createTikTokMetadataResolver({ fetchImpl = global.fetch, timeoutMs = 6000, cacheTtlMs = 24 * 60 * 60 * 1000, now = Date.now } = {}) {
  const cache = new Map();
  const inflight = new Map();
  async function fetchMetadata(videoUrl) {
    if (typeof fetchImpl !== 'function') return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(`${OEMBED_ENDPOINT}?url=${encodeURIComponent(videoUrl)}`, { headers: { Accept: 'application/json' }, signal: controller.signal, redirect: 'error' });
      if (!response.ok) {
        if (response.status === 404 || response.status === 410) return null;
        throw new Error(`tiktok_oembed_http_${response.status}`);
      }
      const contentType = String(response.headers?.get?.('content-type') || 'application/json');
      const contentLength = Number(response.headers?.get?.('content-length') || 0);
      if (!contentType.toLowerCase().includes('application/json') || contentLength > 128 * 1024) return null;
      const data = await response.json();
      const authorUrl = safeHttpsUrl(data.author_url);
      const authorUsername = authorUrl ? new URL(authorUrl).pathname.match(/^\/@([^/]+)/)?.[1] || null : null;
      return {
        title: cleanText(data.title, 1000) || null,
        authorName: cleanText(data.author_name, 100) || null,
        authorUsername,
        thumbnailUrl: safeHttpsUrl(data.thumbnail_url, '.tiktokcdn.com') || safeHttpsUrl(data.thumbnail_url),
        metadataStatus: 'ready'
      };
    } catch (error) {
      if (error?.name === 'AbortError') return null;
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return async function resolveTikTokMetadata(videoUrl, { force = false } = {}) {
    const key = String(videoUrl || '');
    const cached = cache.get(key);
    if (!force && cached && now() - cached.at < cacheTtlMs) return cached.value;
    if (inflight.has(key)) return inflight.get(key);
    const pending = fetchMetadata(key).then((value) => {
      cache.set(key, { at: now(), value });
      return value;
    }).finally(() => inflight.delete(key));
    inflight.set(key, pending);
    return pending;
  };
}

module.exports = { createTikTokMetadataResolver };

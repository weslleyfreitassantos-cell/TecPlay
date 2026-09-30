'use strict';

const DEFAULT_TECREDES_BASE_URL = 'https://livemonitor.vps-kinghost.net';

function normalizeBaseUrl(value) {
  const raw = String(value || DEFAULT_TECREDES_BASE_URL).trim();
  const parsed = new URL(raw);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('TECREDES_BASE_URL precisa usar HTTP ou HTTPS.');
  return parsed.toString().replace(/\/$/, '');
}

function normalizeOwner(value) {
  return String(value || 'weslley').trim().slice(0, 120) || 'weslley';
}

function errorFromResponse(status, body) {
  const error = new Error(String(body?.message || body?.error || 'Não foi possível acessar o servidor do Tec Redes.'));
  error.statusCode = status;
  error.code = String(body?.code || `TECREDES_${status}`);
  return error;
}

function createTecRedesClient(options = {}) {
  const baseUrl = normalizeBaseUrl(options.baseUrl || process.env.TECREDES_BASE_URL);
  const owner = normalizeOwner(options.driveOwner || process.env.TECREDES_DRIVE_OWNER);
  const liveOwner = normalizeOwner(options.liveOwner || process.env.TECREDES_LIVE_OWNER || owner);
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new Error('O runtime não oferece fetch para integrar o Tec Redes.');

  async function request(pathname, { method = 'GET', body, headers = {}, signal } = {}) {
    const response = await fetchImpl(`${baseUrl}${pathname}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal || AbortSignal.timeout(20000)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.success === false) throw errorFromResponse(response.status, payload);
    return payload;
  }

  function ownerQuery() {
    return `?owner=${encodeURIComponent(owner)}`;
  }

  function publicMediaUrl(publicToken, fileId) {
    if (!publicToken || !fileId) return '';
    return `${baseUrl}/api/drive/public/${encodeURIComponent(publicToken)}/media/${encodeURIComponent(fileId)}`;
  }

  function publicFeedUrl(publicToken) {
    if (!publicToken) return '';
    return `${baseUrl}/api/drive/public/${encodeURIComponent(publicToken)}/rss.xml`;
  }

  async function fetchPublicMedia(publicToken, fileId, headers = {}, signal) {
    const timeoutSignal = AbortSignal.timeout(30000);
    const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
    return fetchImpl(publicMediaUrl(publicToken, fileId), {
      headers,
      signal: requestSignal
    });
  }

  async function listPublicSources() {
    return request(`/api/drive/public-sources${ownerQuery()}`);
  }

  async function createPublicSource({ folderUrl, name }) {
    return request(`/api/drive/public-sources${ownerQuery()}`, { method: 'POST', body: { folderUrl, name } });
  }

  async function syncPublicSource(sourceId) {
    return request(`/api/drive/public-sources/${encodeURIComponent(sourceId)}/sync${ownerQuery()}`, { method: 'POST' });
  }

  async function updatePublicSource(sourceId, body) {
    return request(`/api/drive/public-sources/${encodeURIComponent(sourceId)}${ownerQuery()}`, { method: 'PATCH', body });
  }

  async function deletePublicSource(sourceId) {
    return request(`/api/drive/public-sources/${encodeURIComponent(sourceId)}${ownerQuery()}`, { method: 'DELETE' });
  }

  async function convertLive(youtubeUrl) {
    return request('/api/convert', { method: 'POST', body: { youtubeUrl, owner: liveOwner } });
  }

  async function stopLive(videoId) {
    return request(`/api/monitor/stop/${encodeURIComponent(videoId)}`, { method: 'POST', body: { owner: liveOwner } });
  }

  return {
    baseUrl,
    owner,
    liveOwner,
    listPublicSources,
    createPublicSource,
    syncPublicSource,
    updatePublicSource,
    deletePublicSource,
    convertLive,
    stopLive,
    publicMediaUrl,
    publicFeedUrl,
    fetchPublicMedia
  };
}

module.exports = { DEFAULT_TECREDES_BASE_URL, createTecRedesClient, normalizeBaseUrl };

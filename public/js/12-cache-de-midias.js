/* Session-scoped warming. Private media is never stored in a persistent shared cache. */
const systemWarmEntries = new Map();
const systemWarmQueue = [];
let systemWarmRunning = 0;
let systemWarmGeneration = 0;
let systemWarmScheduled = false;
const SYSTEM_WARM_CONCURRENCY = 3;
const SYSTEM_WARM_MAX_ENTRIES = 120;

function runSystemWarmQueue() {
  while (systemWarmRunning < SYSTEM_WARM_CONCURRENCY && systemWarmQueue.length) {
    const job = systemWarmQueue.shift();
    systemWarmRunning++;
    Promise.resolve().then(job.task).catch(() => {}).finally(() => {
      systemWarmRunning--;
      runSystemWarmQueue();
    });
  }
}
function queueSystemWarmTask(task, priority = false) {
  if (priority) systemWarmQueue.unshift({ task });
  else systemWarmQueue.push({ task });
  runSystemWarmQueue();
}
function clearSystemMediaWarmup() {
  systemWarmGeneration++;
  if (typeof clearCompanyAvatarMemory === 'function') clearCompanyAvatarMemory();
  systemWarmScheduled = false;
  systemWarmQueue.length = 0;
  for (const entry of systemWarmEntries.values()) {
    if (entry.tagName === 'VIDEO') { entry.removeAttribute('src'); entry.load(); }
  }
  systemWarmEntries.clear();
  for (const entry of organizationBrandingCache.values()) {
    (entry.objectUrls || []).forEach(url => URL.revokeObjectURL(url));
  }
  organizationBrandingCache.clear();
  organizationBrandingPrefetches.clear();
}
function warmSystemMediaAssets(assets = []) {
  const generation = systemWarmGeneration;
  for (const asset of assets) {
    const type = String(asset.media_type || '').toUpperCase();
    if (!['IMAGE', 'VIDEO'].includes(type)) continue;
    const urls = type === 'IMAGE'
      ? [...new Set([asset.thumbnail_url || asset.url, asset.url].filter(Boolean))]
      : [asset.url].filter(Boolean);
    for (const raw of urls) {
      const url = tabUrl(raw);
      const key = type + ':' + url;
      if (systemWarmEntries.has(key)) continue;
      queueSystemWarmTask(() => new Promise(resolve => {
        if (generation !== systemWarmGeneration || systemWarmEntries.has(key)) return resolve();
        const isVideo = type === 'VIDEO';
        const media = isVideo ? document.createElement('video') : new Image();
        if (isVideo) {
          media.muted = true;
          media.playsInline = true;
          media.preload = Number(asset.size_bytes || Infinity) <= 8 * 1024 * 1024 ? 'auto' : 'metadata';
        } else { media.decoding = 'async'; media.fetchPriority = 'low'; }
        systemWarmEntries.set(key, media);
        let done = false;
        const finish = (ok) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          if (!ok && systemWarmEntries.get(key) === media) systemWarmEntries.delete(key);
          resolve();
        };
        const timer = setTimeout(() => finish(false), 12000);
        media.addEventListener(isVideo ? 'loadedmetadata' : 'load', () => finish(true), { once: true });
        media.addEventListener('error', () => finish(false), { once: true });
        media.src = url;
        while (systemWarmEntries.size > SYSTEM_WARM_MAX_ENTRIES) {
          const oldest = systemWarmEntries.keys().next().value;
          const evicted = systemWarmEntries.get(oldest);
          systemWarmEntries.delete(oldest);
          if (evicted?.tagName === 'VIDEO') { evicted.removeAttribute('src'); evicted.load(); }
        }
      }));
    }
  }
}
function scheduleIdleMapLibrary() {
  const run = () => {
    if ('serviceWorker' in navigator && window.isSecureContext) {
      void navigator.serviceWorker.register('/media-cache-sw.js').catch(() => {});
    }
    void ensureDashboardMapLibrary().catch(() => {});
    void preloadDashboardMapStyle();
    const image = new Image();
    image.src = '/brazil-map.svg';
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 2000 });
  else window.setTimeout(run, 100);
}
function scheduleSystemMediaWarmup() {
  if (!state.user || systemWarmScheduled) return;
  systemWarmScheduled = true;
  const generation = systemWarmGeneration;
  scheduleIdleMapLibrary();
  const run = () => {
    if (!state.user || generation !== systemWarmGeneration) return;
    void loadSamCompanySwitcherOptions().catch(() => {});
    const admin = state.user.role === 'SUPER_ADMIN';
    const orgId = state.organizationId || state.playlistOrganizationId;
    if (admin && !orgId) return;
    const base = admin ? '/api/organizations/' + encodeURIComponent(orgId) : '/api/org';
    void requestCached(base + '/media').then(data => {
      if (generation !== systemWarmGeneration) return;
      warmSystemMediaAssets((data.assets || []).map(asset => ({
        ...asset, url: asset.url || base + '/media/' + encodeURIComponent(asset.id) + '/file'
      })));
    }).catch(() => {});
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 2500 });
  else window.setTimeout(run, 150);
}

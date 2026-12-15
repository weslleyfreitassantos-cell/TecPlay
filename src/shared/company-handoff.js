const crypto = require('node:crypto');

// Códigos opacos, de uso único e curta duração, válidos somente no destino.
function createCompanyHandoff({ now = Date.now, ttl = 30_000, limit = 1000 } = {}) {
  const entries = new Map();
  function prune() {
    const time = now();
    for (const [key, entry] of entries) if (entry.expires <= time) entries.delete(key);
  }
  function issue(data) {
    prune();
    if (entries.size >= limit) return null;
    const code = crypto.randomBytes(32).toString('base64url');
    const tabId = crypto.randomUUID();
    entries.set(code, { ...data, tabId, expires: now() + ttl });
    return { code, tabId };
  }
  function consume(code, hostname, origin) {
    if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(code)) return null;
    const entry = entries.get(code);
    if (!entry) return null;
    if (entry.expires <= now()) { entries.delete(code); return null; }
    if (entry.hostname !== hostname || entry.origin !== origin) return null;
    entries.delete(code);
    return entry;
  }
  return { issue, consume };
}

module.exports = { createCompanyHandoff };

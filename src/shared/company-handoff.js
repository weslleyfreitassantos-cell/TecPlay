const crypto = require('node:crypto');

// Tickets ficam no banco compartilhado para que qualquer instância do Studio
// consiga consumi-los. O segredo bruto só existe no navegador e nunca é salvo.
function createCompanyHandoff({ db, run, get, now = Date.now, ttl = 10 * 60_000, limit = 1000 } = {}) {
  if (!db || typeof run !== 'function' || typeof get !== 'function') throw new TypeError('Company handoff requer banco e helpers run/get.');

  async function issue(data) {
    const time = now();
    const code = crypto.randomBytes(32).toString('base64url');
    const tabId = crypto.randomUUID();
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    await run(db, 'DELETE FROM company_handoffs WHERE expires_at <= ?', [time]);
    const { count } = await get(db, 'SELECT COUNT(*) AS count FROM company_handoffs WHERE expires_at > ?', [time]);
    if (Number(count) >= limit) return null;
    await run(db, `INSERT INTO company_handoffs
      (code_hash,user_id,role,organization_id,hostname,origin,tab_id,expires_at)
      VALUES (?,?,?,?,?,?,?,?)`, [codeHash, data.userId, data.role, data.organizationId, data.hostname, data.origin, tabId, time + ttl]);
    return { code, tabId };
  }

  async function consume(code, hostname, origin) {
    if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(code)) return null;
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    const time = now();
    const claimed = await run(db, `UPDATE company_handoffs SET consumed_at=?
      WHERE code_hash=? AND hostname=? AND origin=? AND expires_at>? AND consumed_at IS NULL`, [time, codeHash, hostname, origin, time]);
    if (!claimed.changes) return null;
    return get(db, `SELECT user_id AS userId,role,organization_id AS organizationId,
      hostname,origin,tab_id AS tabId,expires_at AS expires
      FROM company_handoffs WHERE code_hash=? AND consumed_at=?`, [codeHash, time]);
  }

  return { issue, consume };
}

module.exports = { createCompanyHandoff };

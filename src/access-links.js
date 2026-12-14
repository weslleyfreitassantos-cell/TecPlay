const crypto = require('node:crypto');
const { run, get } = require('./db');

const TTL_MS = 48 * 60 * 60 * 1000;
const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

// Link de uso único para definir a senha (convite ou redefinição), sem envio de e-mail.
function createAccessLinks(db) {
  return {
    async issue(userId) {
      const token = crypto.randomBytes(32).toString('base64url');
      await run(db, 'DELETE FROM access_links WHERE user_id=?', [userId]);
      await run(db, 'INSERT INTO access_links(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)',
        [hashToken(token), userId, new Date(Date.now() + TTL_MS).toISOString(), new Date().toISOString()]);
      return `/#access=${token}`;
    },
    // Retorna o usuário e invalida o link, ou null quando inválido/expirado.
    async consume(token) {
      const tokenHash = hashToken(token);
      const link = await get(db, 'SELECT user_id, expires_at FROM access_links WHERE token_hash=?', [tokenHash]);
      if (!link) return null;
      const removed = await run(db, 'DELETE FROM access_links WHERE token_hash=?', [tokenHash]);
      if (removed && removed.changes === 0) return null;
      return Date.parse(link.expires_at) > Date.now() ? link.user_id : null;
    },
  };
}

module.exports = { createAccessLinks };

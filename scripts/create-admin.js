// Cria o primeiro Super Admin de uma instalação nova, sem contas de demonstração.
// Uso: defina ADMIN_EMAIL e ADMIN_PASSWORD (mínimo 12 caracteres) e rode `npm run create-admin`.
require('dotenv').config({ path: process.env.DOTENV_CONFIG_PATH || '.env.local' });

const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const { closeDatabase, get, nowIso, openDatabase, run } = require('../src/db');

async function main() {
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');
  const name = String(process.env.ADMIN_NAME || 'Administrador').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Defina ADMIN_EMAIL com um e-mail válido.');
  if (password.length < 12 || password.length > 72) throw new Error('Defina ADMIN_PASSWORD com 12 a 72 caracteres.');
  const db = await openDatabase(process.env.DATABASE_PATH || './data/techplay.db');
  try {
    if (await get(db, 'SELECT id FROM users WHERE email=?', [email])) throw new Error('Já existe um usuário com esse e-mail. A senha não foi alterada.');
    const stamp = nowIso();
    await run(db, `INSERT INTO users(id,customer_id,name,email,password_hash,role,status,created_at,updated_at)
      VALUES(?,NULL,?,?,?,'SUPER_ADMIN','ACTIVE',?,?)`, [crypto.randomUUID(), name, email, await bcrypt.hash(password, 12), stamp, stamp]);
    console.log(`Super Admin criado: ${email}`);
  } finally { await closeDatabase(db); }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });

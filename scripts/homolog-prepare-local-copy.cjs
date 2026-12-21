#!/usr/bin/env node
// Prepara uma cópia LOCAL e mascarada do banco de produção para homologação.
// Uso: node scripts/homolog-prepare-local-copy.cjs --source <snapshot.db> --target <homolog.db> [--password <senha local>]
// - Nunca escreve na origem (aberta somente leitura) e recusa destino dentro do repositório.
// - Mascara dados pessoais, credenciais, tokens e segredos; aplica as evoluções de schema só no destino.
// - Gera <target>.report.json (sem dados pessoais) e <target>.accounts.txt (contas locais mascaradas).
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');

const REPO = path.resolve(__dirname, '..');
function arg(name, fallback = '') {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
}
const source = path.resolve(arg('source'));
const target = path.resolve(arg('target'));
const localPassword = arg('password', 'Homolog123!');
if (!arg('source') || !arg('target')) { console.error('Informe --source e --target.'); process.exit(2); }
if (target.toLowerCase().startsWith(REPO.toLowerCase() + path.sep)) { console.error('Destino precisa ficar FORA do repositório.'); process.exit(2); }
if (source === target) { console.error('Origem e destino não podem ser o mesmo arquivo.'); process.exit(2); }
if (fs.existsSync(target)) { console.error(`Destino já existe: ${target}. Remova-o ou escolha outro nome.`); process.exit(2); }

function tableCounts(db) {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name);
  const out = {};
  for (const t of tables) out[t] = db.prepare(`SELECT COUNT(*) AS c FROM "${t}"`).get().c;
  return out;
}
function indexNames(db) {
  return db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name);
}
function columns(db, table) {
  return db.prepare(`PRAGMA table_info("${table}")`).all().map((c) => c.name);
}
function hasTable(db, table) {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table));
}

async function main() {
  // 1. Cópia consistente a partir da origem somente leitura
  const src = new DatabaseSync(source, { readOnly: true });
  const srcIntegrity = src.prepare('PRAGMA integrity_check').get().integrity_check;
  const before = tableCounts(src);
  const beforeIndexes = indexNames(src);
  src.close();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);

  const db = new DatabaseSync(target);
  db.exec('PRAGMA foreign_keys=OFF');
  const masked = {};
  const note = (key, n) => { masked[key] = (masked[key] || 0) + Number(n || 0); };
  const run = (sql, params = []) => db.prepare(sql).run(...params).changes;

  db.exec('BEGIN');
  // 2. Contas: nomes, e-mails e senhas locais; sem fotos
  const users = db.prepare('SELECT u.id, u.role, u.status, u.organization_id, o.name AS org FROM users u LEFT JOIN organizations o ON o.id=u.organization_id ORDER BY u.created_at, u.id').all();
  const hash = await bcrypt.hash(localPassword, 10);
  const emailMap = new Map();
  const accounts = [];
  let n = 0;
  for (const u of users) {
    n += 1;
    const role = u.role === 'SUPER_ADMIN' ? 'superadmin' : 'usuario';
    const email = u.role === 'SUPER_ADMIN' && !accounts.some((a) => a.role === 'SUPER_ADMIN') ? 'superadmin@homolog.local' : `${role}-${String(n).padStart(2, '0')}@homolog.local`;
    const old = db.prepare('SELECT email FROM users WHERE id=?').get(u.id).email;
    if (old) emailMap.set(String(old).toLowerCase(), email);
    const avatar = columns(db, 'users').includes('avatar_data') ? ', avatar_data=NULL' : '';
    run(`UPDATE users SET name=?, email=?, password_hash=?${avatar} WHERE id=?`, [`Usuário homologação ${String(n).padStart(2, '0')}`, email, hash, u.id]);
    const memberships = db.prepare('SELECT m.role, o.name FROM memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=?').all(u.id);
    accounts.push({ email, role: u.role, status: u.status, organization: u.org || '', memberships: memberships.map((m) => `${m.name} (${m.role})`).join('; ') });
  }
  note('users', users.length);

  // 3. Tokens, links e identidades externas: removidos ou invalidados
  for (const table of ['access_links', 'password_reset_tokens', 'company_handoffs', 'google_login_identities']) {
    if (hasTable(db, table)) note(table, run(`DELETE FROM "${table}"`));
  }
  if (hasTable(db, 'remote_agent_tokens')) note('remote_agent_tokens', run("UPDATE remote_agent_tokens SET token_hash=lower(hex(randomblob(32))), revoked_at=COALESCE(revoked_at, strftime('%Y-%m-%dT%H:%M:%fZ','now'))"));
  if (hasTable(db, 'devices')) {
    const cols = columns(db, 'devices');
    const sets = [];
    if (cols.includes('secret_hash')) sets.push('secret_hash=lower(hex(randomblob(32)))');
    if (cols.includes('last_ip_address')) sets.push('last_ip_address=NULL');
    if (sets.length) note('devices', run(`UPDATE devices SET ${sets.join(', ')}`));
  }
  if (hasTable(db, 'activation_requests')) note('activation_requests', run("UPDATE activation_requests SET activation_code=substr('000000' || abs(random() % 1000000), -6), status=CASE WHEN status='PENDING' THEN 'EXPIRED' ELSE status END"));
  if (hasTable(db, 'media_assets') && columns(db, 'media_assets').includes('remote_public_token')) note('media_assets.remote_public_token', run('UPDATE media_assets SET remote_public_token=lower(hex(randomblob(16))) WHERE remote_public_token IS NOT NULL'));

  // 4. Contatos e domínios de clientes
  for (const table of ['organization_branding_settings', 'studio_branding_settings']) {
    if (hasTable(db, table) && columns(db, table).includes('support_email')) note(`${table}.support_email`, run(`UPDATE "${table}" SET support_email='suporte@homolog.local' WHERE support_email IS NOT NULL AND support_email<>''`));
  }
  const domainMap = new Map();
  if (hasTable(db, 'organization_domains')) {
    const rows = db.prepare('SELECT id, hostname FROM organization_domains ORDER BY created_at, id').all();
    rows.forEach((r, i) => { if (r.hostname) domainMap.set(String(r.hostname).toLowerCase(), `dominio-${i + 1}.homolog.test`); });
    rows.forEach((r, i) => run("UPDATE organization_domains SET hostname=?, target_host=CASE WHEN target_host IS NULL THEN NULL ELSE 'cname.homolog.test' END, last_error=NULL WHERE id=?", [`dominio-${i + 1}.homolog.test`, r.id]));
    note('organization_domains', rows.length);
  }
  if (hasTable(db, 'terminals') && columns(db, 'terminals').includes('latitude')) {
    note('terminals.location(2 casas)', run('UPDATE terminals SET latitude=round(latitude, 2), longitude=round(longitude, 2) WHERE latitude IS NOT NULL OR longitude IS NOT NULL'));
  }

  // 5. Varredura genérica: e-mails e IPv4 restantes em qualquer texto (auditoria, JSON, observações)
  const emailRe = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  const ipRe = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
  for (const table of tables) {
    const info = db.prepare(`PRAGMA table_info("${table}")`).all();
    const textCols = info.filter((c) => !c.type || /TEXT|CHAR|CLOB/i.test(c.type)).map((c) => c.name)
      .filter((c) => !['password_hash', 'favicon_data', 'snapshot_json'].includes(c));
    if (!textCols.length) continue;
    const rows = db.prepare(`SELECT rowid AS _rid, ${textCols.map((c) => `"${c}"`).join(',')} FROM "${table}"`).all();
    for (const row of rows) {
      const updates = {};
      for (const c of textCols) {
        const v = row[c];
        if (typeof v !== 'string' || v.length > 200_000) continue;
        if (table === 'users' && c === 'email') continue;
        let next = v.replace(emailRe, (m) => emailMap.get(m.toLowerCase()) || (m.toLowerCase().endsWith('@homolog.local') ? m : 'contato@homolog.local'));
        if (!['app_version', 'android_version', 'version_name', 'core_version'].includes(c)) next = next.replace(ipRe, (m) => (m.split('.').every((p) => Number(p) <= 255) ? '0.0.0.0' : m));
        if (!(table === 'organization_domains' && c === 'hostname')) {
          for (const [oldHost, newHost] of domainMap) {
            const escaped = oldHost.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            next = next.replace(new RegExp(escaped, 'gi'), newHost);
          }
        }
        if (next !== v) updates[c] = next;
      }
      const keys = Object.keys(updates);
      if (keys.length) {
        run(`UPDATE "${table}" SET ${keys.map((k) => `"${k}"=?`).join(',')} WHERE rowid=?`, [...keys.map((k) => updates[k]), row._rid]);
        note(`texto:${table}`, 1);
      }
    }
  }
  db.exec('COMMIT');
  db.exec('PRAGMA foreign_keys=ON');
  const fkAfterMask = db.prepare('PRAGMA foreign_key_check').all().length;
  db.close();

  // 6. Evoluções de schema aplicadas SÓ nesta cópia (mesmo caminho de inicialização do servidor)
  process.env.MEDIA_DATA_DIR = process.env.MEDIA_DATA_DIR || path.join(path.dirname(target), 'media');
  const { createApp } = require(path.join(REPO, 'src', 'server.js'));
  const runtime = await createApp({ dbPath: target, sessionSecret: crypto.randomBytes(32).toString('hex'), persistSessions: false, domainAutoVerify: false });
  await runtime.close();

  const after = new DatabaseSync(target, { readOnly: true });
  const afterIntegrity = after.prepare('PRAGMA integrity_check').get().integrity_check;
  const afterFk = after.prepare('PRAGMA foreign_key_check').all().length;
  const afterCounts = tableCounts(after);
  const afterIndexes = indexNames(after);
  after.close();
  const changedCounts = Object.keys(before).filter((t) => afterCounts[t] !== before[t] && !['access_links', 'password_reset_tokens', 'company_handoffs', 'google_login_identities'].includes(t));
  const report = {
    generated_at: new Date().toISOString(),
    source_sha256: crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex'),
    source_integrity: srcIntegrity,
    target_integrity: afterIntegrity,
    target_foreign_key_violations: afterFk,
    foreign_key_violations_after_mask: fkAfterMask,
    tables_before: Object.keys(before).length,
    tables_after: Object.keys(afterCounts).length,
    rows_before: Object.values(before).reduce((a, b) => a + b, 0),
    new_tables: Object.keys(afterCounts).filter((t) => !(t in before)),
    new_indexes: afterIndexes.filter((i) => !beforeIndexes.includes(i)),
    tables_with_changed_counts_besides_removed_tokens: changedCounts.map((t) => ({ table: t, before: before[t], after: afterCounts[t] })),
    masked
  };
  fs.writeFileSync(`${target}.report.json`, JSON.stringify(report, null, 2));
  fs.writeFileSync(`${target}.accounts.txt`, [`Senha local de TODAS as contas: ${localPassword}`, '', ...accounts.map((a) => `${a.email}\t${a.role}\t${a.status}\t${a.memberships || a.organization}`)].join('\n'));
  console.log(JSON.stringify({ ok: afterIntegrity === 'ok' && afterFk === 0 && changedCounts.length === 0, ...report, masked: Object.keys(masked).length }, null, 2));
}

main().catch((error) => { console.error(error); process.exit(1); });

require('dotenv').config({ path: process.env.DOTENV_CONFIG_PATH || '.env.local' });

const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const { get, nowIso, openDatabase, run, withTransaction } = require('./db');

const DEV_PASSWORD = 'TechPlay123!';

async function seedDatabase(db) {
  return withTransaction(db, async () => {
    const now = nowIso();
    let customer = await get(db, 'SELECT * FROM customers WHERE slug = ?', ['coca-cola']);
    if (!customer) {
      customer = {
        id: crypto.randomUUID(), name: 'Coca-Cola', slug: 'coca-cola', status: 'ACTIVE',
        created_at: now, updated_at: now
      };
      await run(db, `INSERT INTO customers (id, name, slug, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)`, Object.values(customer));
      await audit(db, null, customer.id, 'customers', customer.id, 'CUSTOMER_CREATED', null, { seed: true });
    }

    const organizationId = `customer-${customer.id}`;
    await run(db, `INSERT OR IGNORE INTO organizations (id,name,parent_organization_id,type,status,created_at,updated_at) VALUES (?, ?, NULL, 'CUSTOMER', ?, ?, ?)`, [organizationId, customer.name, customer.status, customer.created_at, customer.updated_at]);
    for (const feature of ['image','video','instagram','youtube','google_drive','tiktok','rss','reports']) await run(db, 'INSERT OR IGNORE INTO organization_entitlements(organization_id,feature,enabled) VALUES(?,?,1)', [organizationId, feature]);
    for (const permission of ['content.view','content.create','content.edit','content.delete','youtube.view','youtube.create','youtube.edit','youtube.delete','instagram.view','instagram.create','instagram.edit','instagram.delete','drive.view','drive.create','drive.edit','drive.delete','reports.view','reports.export','users.view','users.create','users.edit','users.delete','licenses.view','players.view','terminals.view','playlists.view','playlists.manage']) await run(db, 'INSERT OR IGNORE INTO organization_permissions(organization_id,permission,enabled) VALUES(?,?,1)', [organizationId, permission]);

    const passwordHash = await bcrypt.hash(DEV_PASSWORD, 10);
    await ensureUser(db, {
      name: 'Super Admin', email: 'admin@techplay.local', role: 'SUPER_ADMIN', customerId: null,
      passwordHash, now
    });
    await ensureUser(db, {
      name: 'Administrador Coca-Cola', email: 'admin@cocacola.local', role: 'TENANT_ADMIN',
      customerId: customer.id, passwordHash, now
    });
    await run(db, 'UPDATE licenses SET owner_organization_id = COALESCE(owner_organization_id, ?), allocated_organization_id = COALESCE(allocated_organization_id, ?) WHERE customer_id = ?', [organizationId, organizationId, customer.id]);

    const count = await get(db, 'SELECT COUNT(*) AS count FROM licenses WHERE customer_id = ?', [customer.id]);
    for (let index = Number(count.count || 0) + 1; index <= 10; index += 1) {
      const license = {
        id: crypto.randomUUID(), customerId: customer.id,
        licenseNumber: `CC-${String(index).padStart(6, '0')}`,
        status: 'AVAILABLE', validFrom: now, validUntil: null, createdAt: now, updatedAt: now
      };
      await run(db, `INSERT INTO licenses
        (id, customer_id, license_number, status, valid_from, valid_until, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, Object.values(license));
      await audit(db, null, customer.id, 'licenses', license.id, 'LICENSE_CREATED', null, { seed: true });
    }
    await run(db, 'UPDATE licenses SET owner_organization_id = COALESCE(owner_organization_id, ?), allocated_organization_id = COALESCE(allocated_organization_id, ?) WHERE customer_id = ?', [organizationId, organizationId, customer.id]);

    return customer;
  });
}

async function ensureUser(db, user) {
  const existing = await get(db, 'SELECT id FROM users WHERE email = ?', [user.email]);
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  await run(db, `INSERT INTO users
    (id, customer_id, name, email, password_hash, role, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`,
  [id, user.customerId, user.name, user.email, user.passwordHash, user.role, user.now, user.now]);
  if (user.customerId) { await run(db, 'UPDATE users SET organization_id = ? WHERE id = ?', [`customer-${user.customerId}`, id]); await run(db, 'INSERT OR IGNORE INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)', [id, `customer-${user.customerId}`, user.role === 'TENANT_ADMIN' ? 'ADMIN' : 'VIEWER', user.now]); }
  return id;
}

async function audit(db, actorUserId, customerId, entityType, entityId, action, reason, metadata) {
  await run(db, `INSERT INTO audit_logs
    (actor_user_id, customer_id, entity_type, entity_id, action, reason, metadata, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  [actorUserId, customerId, entityType, entityId, action, reason, JSON.stringify(metadata || {}), nowIso()]);
}

async function main() {
  const db = await openDatabase(process.env.DATABASE_PATH || './data/techplay.db');
  const customer = await seedDatabase(db);
  console.log(`[TechPlay][Seed] Cliente ${customer.name} pronto com 10 licencas.`);
  console.log('[TechPlay][Seed] Super Admin: admin@techplay.local / TechPlay123!');
  console.log('[TechPlay][Seed] Tenant Admin: admin@cocacola.local / TechPlay123!');
  db.close();
}

if (require.main === module) main().catch((error) => { console.error(error); process.exitCode = 1; });

module.exports = { DEV_PASSWORD, seedDatabase };

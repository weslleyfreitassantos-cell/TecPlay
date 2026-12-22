'use strict';
const crypto = require('node:crypto');
const { get, run, nowIso, withTransaction } = require('./db');
const schema = (properties, required) => ({ type: 'object', properties, required, additionalProperties: false });
const str = { type: 'string' }, confirm = { const: true };
const definitions = [
  { name: 'create_organization', description: 'Cria uma empresa principal no escopo global ou uma subempresa na empresa selecionada.', inputSchema: schema({ name: str, confirm }, ['name','confirm']) },
  { name: 'update_organization', description: 'Altera o nome da empresa selecionada.', inputSchema: schema({ name: str, confirm }, ['name','confirm']) },
  { name: 'delete_organization', description: 'Move a empresa selecionada para excluídos. Requer confirmação.', inputSchema: schema({ confirm }, ['confirm']) }
];
async function execute(ctx, name, args, target, actor, global) {
  const fail = code => { throw Object.assign(new Error(code), { toolCode: code }); };
  if (args.confirm !== true) fail('CONFIRMATION_REQUIRED');
  if (name !== 'delete_organization' && (typeof args.name !== 'string' || !args.name.trim() || args.name.trim().length > 120)) fail('INVALID_NAME');
  const label = args.name?.trim(), stamp = nowIso(), db = ctx.db;
  if (name === 'create_organization') {
    const root = global && !target;
    if (!root && !target) fail('ORGANIZATION_REQUIRED');
    const parent = root ? null : await get(db, "SELECT * FROM organizations WHERE id=? AND status='ACTIVE' AND type IN ('CUSTOMER','LINKED')", [target]);
    if (!root && !parent) fail('ORGANIZATION_NOT_FOUND');
    if (parent && await get(db, 'SELECT id FROM organizations WHERE parent_organization_id=? AND lower(name)=lower(?)', [target,label])) fail('NAME_IN_USE');
    const key = crypto.randomUUID(), id = root ? 'customer-' + key : key;
    await withTransaction(db, async () => {
      if (root) {
        const base = ctx.slugify(label); let slug = base, n = 1;
        while (await get(db, 'SELECT id FROM customers WHERE slug=?', [slug])) slug = base + '-' + n++;
        await run(db, "INSERT INTO customers(id,name,slug,status,created_at,updated_at) VALUES(?,?,?,'ACTIVE',?,?)", [key,label,slug,stamp,stamp]);
      }
      await run(db, "INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES(?,?,?,?,'ACTIVE',?,?)",
        [id,label,target || null,root ? 'CUSTOMER' : 'LINKED',stamp,stamp]);
      if (parent) {
        await run(db, 'INSERT INTO organization_permissions(organization_id,permission,enabled) SELECT ?,permission,enabled FROM organization_permissions WHERE organization_id=?', [id,target]);
        await run(db, 'INSERT INTO organization_entitlements(organization_id,feature,enabled) SELECT ?,feature,enabled FROM organization_entitlements WHERE organization_id=?', [id,target]);
      } else {
        for (const feature of ['image','video','instagram','youtube','google_drive','tiktok','rss','reports'])
          await run(db, 'INSERT INTO organization_entitlements(organization_id,feature,enabled) VALUES(?,?,1)', [id,feature]);
        for (const p of ['content.view','content.create','content.edit','content.delete','youtube.view','youtube.create','youtube.edit','youtube.delete','instagram.view','instagram.create','instagram.edit','instagram.delete','drive.view','drive.create','drive.edit','drive.delete','reports.view','reports.export','users.view','users.create','users.edit','users.delete','licenses.view','players.view','terminals.view','playlists.view','playlists.manage'])
          await run(db, 'INSERT INTO organization_permissions(organization_id,permission,enabled) VALUES(?,?,1)', [id,p]);
      }
      await ctx.audit(db, actor.id, actor.customerId, 'ORGANIZATION', id, 'ORGANIZATION_CREATED', null, { name: label, parentOrganizationId: target || null });
    });
    return { organization_id: id, name: label };
  }
  const org = target && await get(db, "SELECT * FROM organizations WHERE id=? AND type IN ('CUSTOMER','LINKED') AND status='ACTIVE'", [target]);
  if (!org) fail('ORGANIZATION_NOT_FOUND');
  if (name === 'update_organization') {
    if (org.parent_organization_id && await get(db, 'SELECT id FROM organizations WHERE parent_organization_id=? AND lower(name)=lower(?) AND id<>?', [org.parent_organization_id,label,target])) fail('NAME_IN_USE');
    await withTransaction(db, async () => {
      await run(db, 'UPDATE organizations SET name=?,updated_at=? WHERE id=?', [label,stamp,target]);
      if (org.type === 'CUSTOMER') await run(db, "UPDATE customers SET name=?,updated_at=? WHERE 'customer-' || id=?", [label,stamp,target]);
      await ctx.audit(db, actor.id, actor.customerId, 'ORGANIZATION', target, 'ORGANIZATION_UPDATED', null, { name: label });
    });
    return { organization_id: target, name: label };
  }
  await withTransaction(db, async () => {
    await run(db, "UPDATE organizations SET status_before_delete=status,status='CANCELLED',deleted_at=?,updated_at=? WHERE id=?", [stamp,stamp,target]);
    if (org.type === 'CUSTOMER') await run(db, "UPDATE customers SET status='CANCELLED',updated_at=? WHERE 'customer-' || id=?", [stamp,target]);
    await ctx.audit(db, actor.id, actor.customerId, 'ORGANIZATION', target, 'ORGANIZATION_DELETED', null, { recoverable: true });
  });
  return { organization_id: target, deleted: true };
}
module.exports = { definitions, execute };

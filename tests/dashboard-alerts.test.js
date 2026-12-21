const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');
const { all, run } = require('../src/db');
const { dashboardAlerts } = require('../src/features/dashboard-alerts')();
const { CONNECTION_WINDOW_MS } = require('../src/shared/http');

test('alertas da frota respeitam escopo, janela, limite e validade', async () => {
  const runtime = await createApp({ dbPath:':memory:', sessionSecret:crypto.randomUUID(), seed:true });
  const db = runtime.db, now = Date.now();
  const iso = offset => new Date(now + offset).toISOString();
  await run(db, "INSERT INTO customers(id,name,slug,status,created_at,updated_at) VALUES('alert-customer','Outra empresa','alert-customer','ACTIVE',?,?)",[iso(0),iso(0)]);
  await run(db, "INSERT INTO organizations(id,name,type,status,created_at,updated_at) VALUES('customer-alert-customer','Outra empresa','CUSTOMER','ACTIVE',?,?)",[iso(0),iso(0)]);
  const orgs = await all(db, "SELECT o.id,c.id AS customer_id FROM organizations o JOIN customers c ON o.id='customer-' || c.id WHERE o.type='CUSTOMER' ORDER BY CASE WHEN c.slug='coca-cola' THEN 0 ELSE 1 END, o.id");
  const [a,b] = orgs;
  assert.ok(a && b);
  async function license(id, org, status, until, expires = null) {
    await run(db, 'INSERT INTO licenses(id,customer_id,license_number,status,valid_until,expires_at,owner_organization_id,allocated_organization_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      [id,org.customer_id,id,status,until,expires,org.id,org.id,iso(0),iso(0)]);
  }
  async function screen(id, org, seen, status = 'ACTIVE') {
    const lid = 'alert-license-' + id;
    await license(lid,org,'ACTIVE',null);
    await run(db, 'INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
      [id,org.customer_id,org.id,lid,id,status,iso(0),iso(0)]);
    if (seen !== undefined) await run(db, 'INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,status,last_seen_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
      ['device-'+id,org.customer_id,org.id,id,'uuid-'+id,'Test','Test','14','AUTHORIZED',iso(seen),iso(0),iso(0)]);
  }
  let server;
  try {
    await screen('alert-never',a);
    for (let i=0;i<6;i++) await screen('alert-old-'+i,a,-(i+2)*CONNECTION_WINDOW_MS);
    await screen('alert-boundary',a,-CONNECTION_WINDOW_MS);
    await screen('alert-online',a,-1000);
    await screen('alert-foreign',b,-9999999);
    await screen('alert-foreign-boundary',b,-CONNECTION_WINDOW_MS);
    await screen('alert-foreign-online',b,-1000);
    await license('alert-expired',a,'ACTIVE',iso(-1));
    await license('alert-expired-status',a,'EXPIRED',null);
    await license('alert-expiry-now',a,'ACTIVE',iso(0));
    await license('alert-soon',a,'AVAILABLE',iso(8*86400000),iso(7*86400000));
    await license('alert-later',a,'ACTIVE',iso(7*86400000+1));
    await license('alert-revoked',a,'REVOKED',iso(1000));
    await license('alert-suspended',a,'SUSPENDED',iso(-1000));
    await license('alert-other',b,'ACTIVE',iso(1000));
    const data = await dashboardAlerts(db,{organizationId:a.id,now});
    assert.equal(data.screens.length,5);
    assert.equal(data.screens[0].id,'alert-never');
    assert.equal(data.screens[0].lastSeenAt,null);
    assert.equal(data.screens[0].reason,'NEVER');
    assert.equal(data.screens[1].id,'alert-old-5');
    assert.ok(data.screens.every(row=>row.organizationId===a.id));
    assert.ok(!data.screens.some(row=>['alert-boundary','alert-online'].includes(row.id)));
    assert.equal(data.licenses.find(row=>row.id==='alert-expired').reason,'EXPIRED');
    assert.equal(data.licenses.find(row=>row.id==='alert-expired-status').reason,'EXPIRED');
    assert.equal(data.licenses.find(row=>row.id==='alert-expiry-now').reason,'EXPIRED');
    assert.equal(data.licenses.find(row=>row.id==='alert-soon').reason,'EXPIRING');
    for (const id of ['alert-later','alert-revoked','alert-suspended','alert-other']) assert.ok(!data.licenses.some(row=>row.id===id),id);
    const other = await dashboardAlerts(db,{organizationId:b.id,now});
    assert.deepEqual(other.screens.map(row=>row.id),['alert-foreign']);
    await run(db,"UPDATE devices SET status='REVOKED' WHERE terminal_id='alert-foreign-online'");
    const revoked = await dashboardAlerts(db,{organizationId:b.id,now});
    assert.equal(revoked.screens.find(row=>row.id==='alert-foreign-online').reason,'UNAUTHORIZED');
    server = await new Promise(resolve=>{const s=runtime.app.listen(0,'127.0.0.1',()=>resolve(s));});
    const base='http://127.0.0.1:'+server.address().port;
    const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'admin@cocacola.local',password:'TechPlay123!'})});
    assert.equal(login.status,200);
    const cookie=login.headers.get('set-cookie').split(';')[0];
    const response=await fetch(base+'/api/studio/dashboard-alerts?organizationId='+encodeURIComponent(b.id),{headers:{Cookie:cookie}});
    assert.equal(response.status,200);
    const tenant=await response.json();
    const own=(await (await fetch(base+'/api/auth/me',{headers:{Cookie:cookie}})).json()).user.organizationId;
    assert.ok(tenant.screens.every(row=>row.organizationId===own));
    assert.ok(tenant.licenses.every(row=>row.organizationId===own));
    assert.equal((await fetch(base+'/api/admin/dashboard-alerts',{headers:{Cookie:cookie}})).status,403);
    assert.equal((await fetch(base+'/api/studio/dashboard-alerts')).status,401);
    await run(db,"UPDATE organization_permissions SET enabled=0 WHERE organization_id=? AND permission IN ('terminals.view','licenses.view')",[own]);
    const restricted=await (await fetch(base+'/api/studio/dashboard-alerts',{headers:{Cookie:cookie}})).json();
    assert.deepEqual(restricted.permissions,{screens:false,licenses:false});
    assert.deepEqual(restricted.screens,[]); assert.deepEqual(restricted.licenses,[]);
  } finally {
    if(server) await new Promise(resolve=>server.close(resolve));
    await runtime.close();
  }
});

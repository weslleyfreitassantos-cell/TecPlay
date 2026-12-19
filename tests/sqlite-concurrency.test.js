const test = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase, closeDatabase, run, all, get, withTransaction } = require('../src/db');
const { createApp } = require('../src/server');

test('concurrent transactions commit independently and recover after rollback', async () => {
  const db = await openDatabase(':memory:');
  try {
    await run(db, 'CREATE TABLE concurrency_fixture (id INTEGER PRIMARY KEY)');
    const results = await Promise.allSettled([1,2,3].map(id => withTransaction(db, async () => {
      await run(db, 'INSERT INTO concurrency_fixture VALUES (?)', [id]);
      if (id === 2) throw new Error('expected fixture rollback');
      return id;
    })));
    assert.deepEqual(results.map(r => r.status), ['fulfilled','rejected','fulfilled']);
    assert.equal(results[1].reason.message, 'expected fixture rollback');
    assert.deepEqual(await all(db,'SELECT id FROM concurrency_fixture ORDER BY id'),[{id:1},{id:3}]);
    await withTransaction(db, () => run(db, 'INSERT INTO concurrency_fixture VALUES (4)'));
    assert.equal((await get(db,'SELECT COUNT(*) n FROM concurrency_fixture')).n,3);
  } finally { await closeDatabase(db); }
});

test('parallel device registration succeeds and one license activates only once', async () => {
  const runtime = await createApp({dbPath:':memory:',sessionSecret:'concurrency-fixture',seed:true});
  const server = await new Promise(resolve => { const s=runtime.app.listen(0,'127.0.0.1',()=>resolve(s)); });
  const base=`http://127.0.0.1:${server.address().port}`;
  let cookie='';
  const api=async (url,body) => {
    const response=await fetch(base+url,{method:'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});
    return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
  };
  try {
    const login=await api('/api/auth/login',{email:'admin@cocacola.local',password:'TechPlay123!'});
    assert.equal(login.status,200);cookie=login.cookie;
    const registered=await Promise.all([0,1].map(i=>api('/api/player/register',{deviceUuid:`concurrent-${i}`,manufacturer:'Fixture',model:'Fixture',androidVersion:'14'})));
    assert.deepEqual(registered.map(r=>r.status),[200,200]);
    const license=await get(runtime.db,"SELECT id FROM licenses WHERE status='AVAILABLE' LIMIT 1");
    const results=await Promise.all(registered.map((r,i)=>api('/api/studio/activate',{activationCode:r.body.state.activationCode,terminalName:`Concurrent ${i}`,licenseId:license.id})));
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    assert.equal((await get(runtime.db,"SELECT COUNT(*) n FROM terminals WHERE license_id=? AND status='ACTIVE'",[license.id])).n,1);
    assert.deepEqual(await all(runtime.db,'PRAGMA foreign_key_check'),[]);
  } finally { await new Promise(resolve=>server.close(resolve));await runtime.close(); }
});

test('nested transaction fails promptly without preventing the next transaction', {timeout:3000}, async () => {
  const db=await openDatabase(':memory:');
  try {
    await assert.rejects(withTransaction(db,()=>withTransaction(db,async()=>{})),/cannot start a transaction within a transaction/);
    assert.equal(await withTransaction(db,async()=>7),7);
  } finally { await closeDatabase(db); }
});


test('a waiting transaction does not block another database connection', {timeout:3000}, async () => {
  const first = await openDatabase(':memory:');
  const second = await openDatabase(':memory:');
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let entered;
  const started = new Promise(resolve => { entered = resolve; });
  const blocked = withTransaction(first, async () => { entered(); await gate; });
  try {
    await started;
    assert.equal(await withTransaction(second, async () => 11), 11);
  } finally {
    release(); await blocked;
    await closeDatabase(first); await closeDatabase(second);
  }
});

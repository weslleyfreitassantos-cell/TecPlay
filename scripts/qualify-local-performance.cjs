const crypto = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');

(async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => {
    const instance = runtime.app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    const login = await fetch(base + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' })
    });
    if (login.status !== 200) throw Error('Login sintético recusado');
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const customer = await get(runtime.db, 'SELECT id FROM customers WHERE slug=?', ['coca-cola']);
    if (!customer) throw Error('Fixture ausente');
    const results = [];
    for (const target of [10, 50, 100]) {
      const count = (await get(runtime.db, 'SELECT count(*) AS n FROM terminals WHERE customer_id=?', [customer.id])).n;
      const stamp = new Date().toISOString();
      for (let i = count; i < target; i++) {
        const id = crypto.randomUUID(), license = crypto.randomUUID();
        await run(runtime.db, 'INSERT INTO licenses(id,customer_id,license_number,status,created_at,updated_at) VALUES(?,?,?,?,?,?)',
          [license, customer.id, 'fixture-' + license, 'ACTIVE', stamp, stamp]);
        await run(runtime.db, 'INSERT INTO terminals(id,customer_id,license_id,name,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',
          [id, customer.id, license, 'Fixture ' + i, 'ACTIVE', stamp, stamp]);
      }
      const cpu = process.cpuUsage(), samples = [];
      async function sample() {
        const start = performance.now();
        const response = await fetch(base + '/api/studio/summary', { headers: { Cookie: cookie } });
        await response.arrayBuffer();
        if (!response.ok) throw Error('Resumo HTTP ' + response.status);
        return performance.now() - start;
      }
      await sample();
      for (let i = 0; i < 20; i += 5) samples.push(...await Promise.all(Array.from({length: 5}, sample)));
      samples.sort((a,b) => a-b);
      const used = process.cpuUsage(cpu);
      results.push({ screens: target, requests: samples.length, concurrency: 5,
        p50_ms: +samples[9].toFixed(2), p95_ms: +samples[18].toFixed(2),
        cpu_ms: +((used.user + used.system)/1000).toFixed(2),
        rss_mib: +(process.memoryUsage().rss / 1048576).toFixed(1) });
    }
    console.log(JSON.stringify(results, null, 2));
  } finally {
    await new Promise(resolve => server.close(resolve));
    await runtime.close();
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
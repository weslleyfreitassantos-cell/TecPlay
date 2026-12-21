const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tempMediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-v3-filas-media-'));
process.env.MEDIA_DATA_DIR = tempMediaDir;
const { createApp } = require('../src/server');

async function loginCookie(base, email, password) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  assert.equal(res.status, 200);
  return res.headers.get('set-cookie').split(';')[0];
}

test('Frente B V3 — TecPlay Filas: licenciamento independente, concorrência atômica, prioridades 80+, ciclo completo, BI e 9º domínio CSV', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  let server;
  try {
    server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const superCookie = await loginCookie(base, 'admin@techplay.local', 'TechPlay123!');
    const adminCookie = await loginCookie(base, 'admin@cocacola.local', 'TechPlay123!');
    const me = await (await fetch(`${base}/api/auth/me`, { headers: { Cookie: adminCookie } })).json();
    const orgId = me.user.organizationId;

    // 1. Empresa COM licenças de tela ativas mas SEM assinatura Filas recebe 403 QUEUE_MODULE_NOT_LICENSED
    const blockedUnits = await fetch(`${base}/api/org/queues/units`, { headers: { Cookie: adminCookie } });
    assert.equal(blockedUnits.status, 403);
    const blockedJson = await blockedUnits.json();
    assert.equal(blockedJson.code || blockedJson.error, 'QUEUE_MODULE_NOT_LICENSED');

    // Admin comum não pode autoativar assinatura Filas
    const forbidSub = await fetch(`${base}/api/admin/organizations/${encodeURIComponent(orgId)}/queue-subscription`, {
      method: 'PUT',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'ACTIVE', maxUnits: 5, maxDesks: 10 })
    });
    assert.equal(forbidSub.status, 403);

    // 2. Super Admin ativa assinatura independente com limite de 1 unidade e 5 guichês
    const actRes = await fetch(`${base}/api/admin/organizations/${encodeURIComponent(orgId)}/queue-subscription`, {
      method: 'PUT',
      headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'ACTIVE', planName: 'TecPlay Filas Clínica', maxUnits: 1, maxDesks: 5 })
    });
    assert.equal(actRes.status, 200);
    assert.equal((await actRes.json()).licensed, true);

    // 3. Criar unidade + testar limite de 1 unidade (409)
    const u1Res = await fetch(`${base}/api/org/queues/units`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Unidade Centro', locationLabel: 'Av. Central, 100' })
    });
    assert.equal(u1Res.status, 200);
    const unit = (await u1Res.json()).unit;

    const u2Res = await fetch(`${base}/api/org/queues/units`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Unidade Extra Bloqueada' })
    });
    assert.equal(u2Res.status, 409);

    // 4. Criar 2 serviços e 5 guichês
    const s1 = (await (await fetch(`${base}/api/org/queues/services`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ unitId: unit.id, name: 'Atendimento Geral', prefix: 'A', priorityPolicy: 'INTERLEAVE_2_TO_1' })
    })).json()).service;
    const s2 = (await (await fetch(`${base}/api/org/queues/services`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ unitId: unit.id, name: 'Exames e Coleta', prefix: 'E', priorityPolicy: 'PRIORITY_FIRST' })
    })).json()).service;

    const desks = [];
    for (let i = 1; i <= 5; i += 1) {
      const dk = (await (await fetch(`${base}/api/org/queues/desks`, {
        method: 'POST',
        headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ unitId: unit.id, name: `Guichê 0${i}`, serviceIds: [s1.id, s2.id] })
      })).json()).desk;
      desks.push(dk);
    }

    // 5. Prioridade legal 80+ > Prioritário > Normal
    const tNorm = (await (await fetch(`${base}/api/org/queues/units/${unit.id}/tickets`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ serviceId: s1.id, priority: 'NORMAL' })
    })).json()).ticket;
    const tPrio = (await (await fetch(`${base}/api/org/queues/units/${unit.id}/tickets`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ serviceId: s1.id, priority: 'PRIORITY' })
    })).json()).ticket;
    const t80 = (await (await fetch(`${base}/api/org/queues/units/${unit.id}/tickets`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ serviceId: s1.id, priority: 'PRIORITY_80_PLUS' })
    })).json()).ticket;
    assert.equal(t80.priority, 'PRIORITY_80_PLUS');

    const call1 = (await (await fetch(`${base}/api/org/queues/desks/${desks[0].id}/call-next`, {
      method: 'POST',
      headers: { Cookie: adminCookie }
    })).json()).ticket;
    assert.equal(call1.id, t80.id, 'Prioritário 80+ deve ser chamado antes de Prioritário e Normal');

    // Recall -> Start -> Transfer -> Call -> Finish COMPLETED
    const recRes = await fetch(`${base}/api/org/queues/tickets/${call1.id}/recall`, { method: 'POST', headers: { Cookie: adminCookie } });
    assert.equal((await recRes.json()).ticket.recall_count, 1);
    const startRes = await fetch(`${base}/api/org/queues/tickets/${call1.id}/start`, { method: 'POST', headers: { Cookie: adminCookie } });
    assert.equal((await startRes.json()).ticket.status, 'IN_SERVICE');
    const finRes = await fetch(`${base}/api/org/queues/tickets/${call1.id}/finish`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ outcome: 'COMPLETED' })
    });
    assert.equal((await finRes.json()).ticket.status, 'COMPLETED');

    // Transferir tPrio para s2 após chamar e depois encerrar como NO_SHOW
    const call2 = (await (await fetch(`${base}/api/org/queues/desks/${desks[0].id}/call-next`, { method: 'POST', headers: { Cookie: adminCookie } })).json()).ticket;
    assert.equal(call2.id, tPrio.id);
    const trRes = await fetch(`${base}/api/org/queues/tickets/${call2.id}/transfer`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetServiceId: s2.id })
    });
    assert.equal((await trRes.json()).ticket.service_id, s2.id);

    // 6. Teste de concorrência: emitir 15 senhas paralelas e chamar simultaneamente nos 5 guichês -> zero duplicidade!
    const emitted = await Promise.all(Array.from({ length: 15 }, () => fetch(`${base}/api/org/queues/units/${unit.id}/tickets`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ serviceId: s1.id, priority: 'NORMAL' })
    }).then((r) => r.json())));
    const emittedCodes = emitted.map((e) => e.ticket?.display_code).filter(Boolean);
    assert.equal(new Set(emittedCodes).size, 15, 'Todas as 15 senhas concorrentes devem ter códigos únicos');

    const concurrentCalls = await Promise.all(desks.map((dk) => fetch(`${base}/api/org/queues/desks/${dk.id}/call-next`, {
      method: 'POST',
      headers: { Cookie: adminCookie }
    }).then((r) => r.json())));
    const calledIds = concurrentCalls.map((c) => c.ticket?.id).filter(Boolean);
    assert.equal(calledIds.length, 5);
    assert.equal(new Set(calledIds).size, 5, 'Chamadas simultâneas em guichês distintos nunca podem retornar a mesma senha');

    // Encerrar 1 como NO_SHOW para validar métricas reais
    await fetch(`${base}/api/org/queues/tickets/${calledIds[0]}/finish`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ outcome: 'NO_SHOW' })
    });

    // 7. Painel de chamada snapshot + Analytics + BI + Central de Relatórios 9º domínio (CSV)
    const panel = await (await fetch(`${base}/api/org/queues/units/${unit.id}/panel`, { headers: { Cookie: adminCookie } })).json();
    assert.ok(panel.branding?.organization_name);
    assert.ok(panel.current_calls.length >= 1);
    assert.ok(panel.platform_note.includes('navegador web'));

    const qAnalytics = await (await fetch(`${base}/api/org/queues/analytics`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(Number(qAnalytics.summary.issued_count), 18);
    assert.equal(Number(qAnalytics.summary.completed_count), 1);
    assert.equal(Number(qAnalytics.summary.no_show_count), 1);

    const bi = await (await fetch(`${base}/api/org/analytics/bi`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(bi.queues_analytics.licensed, true);
    assert.equal(Number(bi.queues_analytics.summary.issued_count), 18);

    // Contrato real (UI 24-audience e teste V2): o conjunto vem em { report }.
    const rcJson = (await (await fetch(`${base}/api/org/report-center/data?category=queues`, { headers: { Cookie: adminCookie } })).json()).report;
    assert.equal(rcJson.category, 'queues');
    assert.ok(rcJson.rows.length >= 1);

    const rcCsv = await fetch(`${base}/api/org/report-center/export.csv?category=queues`, { headers: { Cookie: adminCookie } });
    assert.equal(rcCsv.status, 200);
    const csvText = await rcCsv.text();
    assert.ok(csvText.includes('Atendimento Geral'));
  } finally {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    }
    await runtime.close();
    fs.rmSync(tempMediaDir, { recursive: true, force: true });
  }
});

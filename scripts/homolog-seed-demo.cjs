#!/usr/bin/env node
// Dados SINTÉTICOS de demonstração para a homologação local, numa empresa própria "[DEMO] ...",
// separada dos dados copiados. Usa as APIs reais do servidor local (fluxos completos) e só grava
// direto no banco o que não tem API: telas/aparelhos sintéticos e eventos de exibição sintéticos.
// Uso: node scripts/homolog-seed-demo.cjs --base http://127.0.0.1:3210 --db <homolog.db> --super-email superadmin@homolog.local
'use strict';
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const REPO = path.resolve(__dirname, '..');
function arg(name, fallback = '') { const i = process.argv.indexOf(`--${name}`); return i > -1 ? process.argv[i + 1] : fallback; }
const BASE = arg('base', 'http://127.0.0.1:3210');
const DB_PATH = path.resolve(arg('db'));
const SUPER_EMAIL = arg('super-email', 'superadmin@homolog.local');
const PASSWORD = arg('password', 'Homolog123!');
const host = new URL(BASE).hostname;
if (!['127.0.0.1', 'localhost', '::1'].includes(host)) { console.error('Recusado: o seeder só roda contra servidor local.'); process.exit(2); }
if (!arg('db') || DB_PATH.toLowerCase().startsWith(REPO.toLowerCase() + path.sep)) { console.error('Informe --db fora do repositório.'); process.exit(2); }

const DEMO = '[DEMO]';
const iso = (d) => new Date(d).toISOString();
const day = (offset) => new Date(Date.now() + offset * 86400_000).toISOString().slice(0, 10);

async function login(email) {
  const res = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE }, body: JSON.stringify({ email, password: PASSWORD }) });
  if (res.status !== 200) throw new Error(`Login falhou para ${email}: ${res.status} ${await res.text()}`);
  const cookie = res.headers.get('set-cookie').split(';')[0];
  const call = async (method, url, body, { allow = [] } = {}) => {
    const r = await fetch(`${BASE}${url}`, { method, headers: { Cookie: cookie, Origin: BASE, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const json = await r.json().catch(() => ({}));
    if (r.status >= 400 && !allow.includes(r.status)) throw new Error(`${method} ${url} → ${r.status}: ${json.message || json.error || JSON.stringify(json).slice(0, 200)}`);
    return json.data || json;
  };
  return call;
}

async function main() {
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA busy_timeout=5000');
  const exists = db.prepare("SELECT id FROM customers WHERE name LIKE '[DEMO]%'").get();
  if (exists) { console.log('Empresa [DEMO] já existe; nada foi alterado.'); return; }
  const summary = {};
  const sup = await login(SUPER_EMAIL);

  // 1. Empresa demo + administrador
  const customer = (await sup('POST', '/api/admin/customers', { name: `${DEMO} Rede Varejo Demonstração`, adminEmail: 'admin.demo@homolog.local', adminPassword: PASSWORD, adminName: 'Administrador Demo' })).customer;
  const orgId = `customer-${customer.id}`;
  const adminUser = db.prepare('SELECT id, created_at FROM users WHERE email=?').get('admin.demo@homolog.local');
  db.prepare('UPDATE users SET organization_id=? WHERE id=?').run(orgId, adminUser.id);
  db.prepare('INSERT OR IGNORE INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,?,?)').run(adminUser.id, orgId, 'ADMIN', adminUser.created_at);
  await sup('POST', `/api/admin/customers/${customer.id}/licenses`, { quantity: 6, type: 'STANDARD' });
  summary.company = `${DEMO} Rede Varejo Demonstração`;

  // 2. Telas e aparelhos sintéticos (sem player real): 4 online, 2 offline
  const licenses = db.prepare('SELECT id FROM licenses WHERE customer_id=? ORDER BY license_number').all(customer.id);
  const places = [
    ['Shopping Norte — Piso 1', -23.50, -46.62], ['Shopping Norte — Praça de Alimentação', -23.50, -46.62], ['Clínica Centro — Recepção', -23.55, -46.64],
    ['Supermercado Bairro — Entrada', -23.60, -46.70], ['Academia Leste — Hall', -23.54, -46.47], ['Farmácia Sul — Balcão', -23.65, -46.66]
  ];
  const now = Date.now();
  const terminalIds = [];
  licenses.forEach((lic, i) => {
    const tid = `demo-term-${i + 1}`;
    terminalIds.push(tid);
    const stamp = iso(now - 20 * 86400_000);
    db.prepare(`INSERT INTO terminals(id,customer_id,organization_id,license_id,name,location_label,latitude,longitude,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,'ACTIVE',?,?)`)
      .run(tid, customer.id, orgId, lic.id, `${DEMO} Tela ${i + 1}`, places[i][0], places[i][1], places[i][2], stamp, stamp);
    db.prepare("UPDATE licenses SET status='ACTIVE', activated_at=?, allocated_organization_id=COALESCE(allocated_organization_id, ?), owner_organization_id=COALESCE(owner_organization_id, ?) WHERE id=?").run(stamp, orgId, orgId, lic.id);
    db.prepare(`INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES(?,?,?,?,?,'Sintético','DEMO-TV','13','demo',?,?,?,?)`)
      .run(crypto.randomUUID(), customer.id, orgId, tid, `demo-device-${i + 1}`, 'AUTHORIZED', i < 4 ? iso(now - 60_000) : iso(now - 3 * 86400_000), stamp, stamp);
  });
  summary.screens = terminalIds.length;

  const admin = await login('admin.demo@homolog.local');
  // 3. Usuários: atendente (editor), anunciante e credenciado com portal
  await admin('POST', '/api/org/users', { name: 'Atendente Demo', email: 'atendente.demo@homolog.local', password: PASSWORD, role: 'EDITOR' });
  const advertiser = (await admin('POST', '/api/org/commercial/profiles', { profileType: 'ADVERTISER', displayName: `${DEMO} Café Aurora`, document: '00.000.000/0001-00', contactEmail: 'anunciante.demo@homolog.local', loginEmail: 'anunciante.demo@homolog.local', loginPassword: PASSWORD, notes: 'Anunciante sintético de demonstração' })).profile;
  const advertiser2 = (await admin('POST', '/api/org/commercial/profiles', { profileType: 'ADVERTISER', displayName: `${DEMO} Ótica Visão Clara`, notes: 'Anunciante sintético sem portal' })).profile;
  const partner = (await admin('POST', '/api/org/commercial/profiles', { profileType: 'PARTNER', partnerType: 'AGENCY', displayName: `${DEMO} Agência Ponto Mídia`, contactEmail: 'credenciado.demo@homolog.local', loginEmail: 'credenciado.demo@homolog.local', loginPassword: PASSWORD, scopeTerminalIds: terminalIds.slice(0, 3) })).profile;
  summary.commercial_profiles = 3;

  // 4. Playlist e templates (mídia gerada pelo motor de templates)
  const playlist = (await admin('POST', '/api/org/playlists', { name: `${DEMO} Grade Varejo` })).playlist;
  const templates = [];
  for (const [key, fields] of [
    ['product-catalog-grid', { title: 'Ofertas da semana', item1Name: 'Café especial 250 g', item1Price: 'R$ 24,90', item2Name: 'Pão de queijo', item2Price: 'R$ 9,90' }],
    ['queue-welcome-service', { title: 'Bem-vindo à Clínica Centro', instruction: 'Retire sua senha no totem e acompanhe a chamada no painel', servicesText: 'A | Atendimento Geral | Guichês 01 a 02\nE | Exames | Guichê 03' }],
    ['promo-offer', { title: 'Semana do Café', subtitle: 'Leve 2, pague 1', price: 'R$ 24,90' }]
  ]) {
    const out = await admin('POST', '/api/org/content-templates', { name: `${DEMO} ${fields.title}`, templateKey: key, orientation: '16:9', fields }, { allow: [400] });
    if (out.template) templates.push(out.template);
  }
  summary.templates = templates.length;
  const assetIds = templates.map((t) => t.rendered_asset_id).filter(Boolean);
  await admin('PUT', `/api/org/playlists/${playlist.id}`, { name: playlist.name, items: assetIds.map((id) => ({ mediaAssetId: id, durationSeconds: 15 })) });
  const playlistItems = ((await admin('GET', `/api/org/playlists/${playlist.id}`)).playlist?.items || []).filter((it) => it.media_asset_id);
  if (!playlistItems.length) throw new Error('Playlist demo sem itens de mídia.');

  // 5. Propostas, conversão, contratos (ativo, concluído e renovado) e campanha publicada
  const mkProp = (title, stage, value, extra = {}) => admin('POST', '/api/org/commercial/proposals', { title: `${DEMO} ${title}`, prospectName: extra.prospect || 'Cliente sintético', advertiserProfileId: extra.adv || '', partnerProfileId: extra.partner || '', stage, proposedValue: value, targetPlays: extra.target || 800, startDate: day(1), endDate: day(30), validUntil: day(10), terminalIds: extra.screens || terminalIds.slice(0, 3), regionLabel: 'São Paulo — Zona Norte', conditionsText: 'Veiculação em horário comercial. Arte entregue 48 h antes do início. Faturamento fora da plataforma.' });
  const pConv = (await mkProp('Pacote Verão Café Aurora', 'NEGOTIATION', 4500, { adv: advertiser.id, prospect: 'Café Aurora', target: 1200 })).proposal;
  await mkProp('Ótica — lançamento coleção', 'PROPOSAL_SENT', 2800, { adv: advertiser2.id, prospect: 'Ótica Visão Clara' });
  await mkProp('Academia — matrículas de janeiro', 'LEAD', 1900, { prospect: 'Academia Leste', partner: partner.id });
  const pLost = (await mkProp('Farmácia — campanha gripe', 'QUALIFIED', 1500, { prospect: 'Farmácia Sul' })).proposal;
  await admin('PATCH', `/api/org/commercial/proposals/${pLost.id}`, { stage: 'LOST', changeNote: 'Cliente adiou o investimento (sintético)' });
  const conv = await admin('POST', `/api/org/commercial/proposals/${pConv.id}/convert`, { playlistId: playlist.id, createContract: true });
  await admin('PATCH', `/api/org/commercial/contracts/${conv.contract_id}`, { status: 'ACTIVE', changeNote: 'Aprovado pelo cliente (sintético)' });
  await admin('PATCH', `/api/org/commercial/campaigns/${conv.campaign_id}`, { terminalIds: terminalIds.slice(0, 3), targetPlays: 1200, startDate: day(-10), endDate: day(20) }, { allow: [400, 404, 409] });
  const pub = await admin('POST', `/api/org/commercial/campaigns/${conv.campaign_id}/publish`, undefined, { allow: [400, 409] });
  summary.campaign_published_screens = Array.isArray(pub.assigned_terminals) ? pub.assigned_terminals.length : 0;
  const old = (await admin('POST', '/api/org/commercial/contracts', { title: `${DEMO} Ótica — trimestre anterior`, advertiserProfileId: advertiser2.id, startDate: day(-95), endDate: day(-5), contractedInsertions: 3000, contractedValue: 6900, status: 'ACTIVE', terminalIds: terminalIds.slice(2, 5) })).contract;
  await admin('PATCH', `/api/org/commercial/contracts/${old.id}`, { status: 'COMPLETED' });
  await admin('POST', `/api/org/commercial/contracts/${old.id}/renew`, {});
  summary.proposals = 4; summary.contracts = 3;

  // 6. Eventos de exibição SINTÉTICOS (somente nesta empresa demo) nos últimos 14 dias
  const insEv = db.prepare(`INSERT INTO playback_events(id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,played_at,duration_seconds,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`);
  let events = 0;
  db.exec('BEGIN');
  for (let d = 13; d >= 0; d -= 1) {
    for (let h = 8; h <= 21; h += 1) {
      terminalIds.slice(0, 4).forEach((tid, i) => {
        const plays = (h >= 11 && h <= 14) || (h >= 18 && h <= 20) ? 3 : 1;
        for (let k = 0; k < plays; k += 1) {
          const at = new Date(now - d * 86400_000);
          at.setUTCHours(h + 3, (k * 17 + i * 7) % 60, 0, 0);
          if (at.getTime() > now) continue;
          const item = playlistItems[(k + h + i) % playlistItems.length];
          insEv.run(crypto.randomUUID(), `demo-${tid}-${d}-${h}-${k}`, orgId, tid, `demo-device-${i + 1}`, playlist.id, item.id, item.media_asset_id, at.toISOString(), 15, at.toISOString());
          events += 1;
        }
      });
    }
  }
  db.exec('COMMIT');
  summary.synthetic_playback_events = events;

  // 7. Audience: sensor com opt-in e laboratório sintético (marcado como sintético)
  await admin('PUT', `/api/org/audience/sensors/${terminalIds[0]}`, { enabled: true, privacyNoticeAck: true, sensorType: 'EDGE_BOX', retentionDays: 30 });
  await admin('POST', '/api/org/audience/simulate', { terminalId: terminalIds[0], days: 7 }, { allow: [400] });

  // 8. TecPlay Filas: assinatura independente, unidade, serviços, guichês, link do painel e atendimentos
  await sup('PUT', `/api/admin/organizations/${encodeURIComponent(orgId)}/queue-subscription`, { status: 'ACTIVE', planName: 'TecPlay Filas — Demo', maxUnits: 2, maxDesks: 6, validUntil: day(90) });
  const unit = (await admin('POST', '/api/org/queues/units', { name: `${DEMO} Clínica Centro`, locationLabel: 'Recepção — térreo' })).unit;
  const sA = (await admin('POST', '/api/org/queues/services', { unitId: unit.id, name: 'Atendimento Geral', prefix: 'A', priorityPolicy: 'INTERLEAVE_2_TO_1', avgExpectedSeconds: 240 })).service;
  const sE = (await admin('POST', '/api/org/queues/services', { unitId: unit.id, name: 'Exames e Coleta', prefix: 'E', priorityPolicy: 'PRIORITY_FIRST', avgExpectedSeconds: 420 })).service;
  const desks = [];
  for (const [name, svc] of [['Guichê 01', [sA.id]], ['Guichê 02', [sA.id, sE.id]], ['Sala de Coleta', [sE.id]]]) desks.push((await admin('POST', '/api/org/queues/desks', { unitId: unit.id, name, serviceIds: svc })).desk);
  const link = await admin('POST', `/api/org/queues/units/${unit.id}/panel-link`, {});
  const attendant = await login('atendente.demo@homolog.local');
  const prios = ['NORMAL', 'NORMAL', 'PRIORITY', 'NORMAL', 'PRIORITY_80_PLUS', 'NORMAL', 'PRIORITY', 'NORMAL', 'NORMAL', 'NORMAL', 'NORMAL', 'PRIORITY'];
  for (let i = 0; i < prios.length; i += 1) await attendant('POST', `/api/org/queues/units/${unit.id}/tickets`, { serviceId: i % 3 === 2 ? sE.id : sA.id, priority: prios[i] });
  for (let i = 0; i < 5; i += 1) {
    const desk = desks[i % 2];
    const called = await attendant('POST', `/api/org/queues/desks/${desk.id}/call-next`, {});
    if (!called.ticket) continue;
    if (i === 3) { await attendant('POST', `/api/org/queues/tickets/${called.ticket.id}/finish`, { outcome: 'NO_SHOW' }); continue; }
    await attendant('POST', `/api/org/queues/tickets/${called.ticket.id}/start`, {});
    if (i < 3) await attendant('POST', `/api/org/queues/tickets/${called.ticket.id}/finish`, { outcome: 'COMPLETED' });
  }
  await attendant('POST', `/api/org/queues/desks/${desks[2].id}/call-next`, {});
  summary.queue_panel_url = `${BASE}${link.panel_path}`;

  // 9. Visão salva no BI
  await admin('POST', '/api/org/bi/saved-views', { name: `${DEMO} Visão comercial (14 dias)`, kind: 'DASHBOARD', config: { preset: 'commercial', days: 14 } }, { allow: [400] });

  console.log(JSON.stringify({ ok: true, organization_id: orgId, ...summary, logins: ['admin.demo@homolog.local (admin da empresa)', 'atendente.demo@homolog.local (editor/atendente)', 'anunciante.demo@homolog.local (anunciante)', 'credenciado.demo@homolog.local (credenciado)', `${SUPER_EMAIL} (Super Admin)`], password: PASSWORD }, null, 2));
}

main().catch((error) => { console.error(error); process.exit(1); });

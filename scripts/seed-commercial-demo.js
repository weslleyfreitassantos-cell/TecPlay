#!/usr/bin/env node
/**
 * Gerador de ambiente isolado para Demonstração Comercial do TecPlay.
 * Cria um banco SQLite descartável e arquivos de mídia sintéticos em pasta dedicada
 * SEM alterar o banco principal (data/techplay.db) nem misturar dados reais.
 *
 * Uso:
 *   node scripts/seed-commercial-demo.js [--db <caminho.db>] [--media <pasta-midia>]
 *   (Padrão: data/demo-commercial.db e data/demo-media)
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');

function parseArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? path.resolve(process.argv[idx + 1]) : fallback;
}

const repoRoot = path.resolve(__dirname, '..');
const defaultDbPath = path.join(repoRoot, 'data', 'demo-commercial.db');
const defaultMediaDir = path.join(repoRoot, 'data', 'demo-media');

async function seedCommercialDemo({ dbPath = defaultDbPath, mediaDir = defaultMediaDir } = {}) {
  if (path.resolve(dbPath) === path.resolve(path.join(repoRoot, 'data', 'techplay.db'))) {
    throw new Error('Recusado: o seeder comercial nunca deve sobrescrever data/techplay.db.');
  }
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.mkdirSync(mediaDir, { recursive: true });
  if (fs.existsSync(dbPath)) fs.rmSync(dbPath, { force: true });

  process.env.MEDIA_DATA_DIR = mediaDir;
  const { createApp } = require('../src/server');
  const { run } = require('../src/db');

  const runtime = await createApp({
    dbPath,
    sessionSecret: crypto.randomUUID(),
    seed: true,
    weatherFetch: async (url) => {
      if (String(url).includes('geocoding-api.open-meteo.com')) {
        return {
          ok: true,
          json: async () => ({
            results: [{ name: 'São Paulo', country: 'Brasil', country_code: 'BR', admin1: 'São Paulo', latitude: -23.55, longitude: -46.63, timezone: 'America/Sao_Paulo' }]
          })
        };
      }
      return {
        ok: true,
        json: async () => ({
          daily: {
            time: ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'],
            weather_code: [1, 0, 2, 61],
            temperature_2m_max: [28, 30, 27, 23],
            temperature_2m_min: [19, 20, 18, 17]
          }
        })
      };
    }
  });

  let server;
  try {
    const db = runtime.db;
    const now = new Date();
    const stamp = now.toISOString();
    const demoCustId = 'demo-comercial-01';
    const demoOrgId = `customer-${demoCustId}`;
    const demoUserId = 'demo-user-admin';
    const demoEmail = 'demo@tecplay.local';
    const demoPass = 'DemoTecPlay2026!';
    const passHash = await bcrypt.hash(demoPass, 10);

    await run(db, `INSERT INTO customers(id,name,slug,status,created_at,updated_at) VALUES(?,?,?,'ACTIVE',?,?)`,
      [demoCustId, 'TecPlay Demo Comercial (Sintético)', 'tecplay-demo-comercial', stamp, stamp]);
    await run(db, `INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES(?,?,NULL,'CUSTOMER','ACTIVE',?,?)`,
      [demoOrgId, 'TecPlay Demo Comercial (Sintético)', stamp, stamp]);
    await run(db, `INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES(?,?,?,?,?,?,'TENANT_ADMIN','ACTIVE',?,?)`,
      [demoUserId, demoCustId, demoOrgId, 'Operador Demonstração', demoEmail, passHash, stamp, stamp]);
    await run(db, `INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,'ADMIN',?)`,
      [demoUserId, demoOrgId, stamp]);

    const features = ['image', 'video', 'instagram', 'youtube', 'google_drive', 'tiktok', 'rss', 'reports'];
    const permissions = [
      'content.view', 'content.create', 'content.edit', 'content.delete',
      'reports.view', 'reports.export', 'users.view', 'users.create', 'users.edit', 'users.delete',
      'licenses.view', 'players.view', 'terminals.view', 'playlists.view', 'playlists.manage'
    ];
    for (const f of features) await run(db, 'INSERT OR REPLACE INTO organization_entitlements(organization_id,feature,enabled) VALUES(?,?,1)', [demoOrgId, f]);
    for (const p of permissions) await run(db, 'INSERT OR REPLACE INTO organization_permissions(organization_id,permission,enabled) VALUES(?,?,1)', [demoOrgId, p]);

    await run(db, `INSERT OR REPLACE INTO organization_branding_settings(id,organization_id,studio_primary_color,site_title,support_email,updated_at) VALUES(?,?,?,?,?,?)`,
      ['demo-branding-01', demoOrgId, '#0F766E', 'TecPlay Demo Comercial', 'comercial-demo@tecplay.local', stamp]);

    server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: demoEmail, password: demoPass })
    });
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];

    // Create 4 representative templates via real API (generates real PNGs + media_assets)
    const templatePayloads = [
      {
        name: '[DEMO] Comunicado Recepção',
        templateKey: 'institutional-notice',
        orientation: '16:9',
        durationSeconds: 15,
        fields: {
          priority: 'INFO',
          department: 'Recepção · Dados Sintéticos',
          title: 'Bem-vindo à Demonstração TecPlay',
          body: 'Gestão remota de telas, playlists agendadas e relatórios white-label.\nOperação offline garantida com cache local de 30 dias.\nAmbiente 100% sintético para demonstração comercial.'
        }
      },
      {
        name: '[DEMO] Oferta Varejo Combo',
        templateKey: 'promo-offer',
        orientation: '16:9',
        durationSeconds: 15,
        fields: {
          badge: 'OFERTA DEMO -30%',
          productName: 'Combo Café Especial + Pão de Queijo',
          description: 'Exemplo sintético de oferta comercial com QR Code e validade.',
          oldPrice: 'De R$ 24,90',
          price: 'R$ 16,90',
          validity: 'Exemplo demonstrativo · Válido hoje',
          qrUrl: 'https://tecplay.grupotec.dev.br'
        }
      },
      {
        name: '[DEMO] Cardápio Digital Cafeteria',
        templateKey: 'digital-menu',
        orientation: '16:9',
        durationSeconds: 18,
        fields: {
          title: 'Cardápio Digital (Demo)',
          subtitle: 'Exemplo de tabela de preços para alimentação e varejo',
          itemsText: 'Espresso Duplo | 100% Arábica | R$ 9,50\nCappuccino Cremoso | Leite vaporizado | R$ 13,90\nPão de Queijo | 4 unidades | R$ 11,00\nSuco Natural | Laranja ou limão | R$ 12,00'
        }
      },
      {
        name: '[DEMO] Previsão do Tempo SP',
        templateKey: 'weather-forecast',
        orientation: '16:9',
        durationSeconds: 15,
        fields: { city: 'São Paulo', region: 'SP · Brasil', temperature: '28°C', condition: 'Parcialmente nublado' }
      },
      {
        name: '[DEMO] Orientações Clínicas (Saúde)',
        templateKey: 'health-clinic-tip',
        orientation: '16:9',
        durationSeconds: 16,
        fields: {
          badge: 'SAÚDE & ACOLHIMENTO',
          title: 'Orientações rápidas para seu atendimento',
          tipsText: 'Apresente documento oficial com foto na recepção.\nAtendimento prioritário garantido conforme legislação.\nResultados digitais disponíveis pelo QR Code.',
          footerNote: 'Clínica Modelo Demo · Recepção Principal'
        }
      }
    ];
    const createdTemplates = [];
    for (const payload of templatePayloads) {
      const res = await fetch(`${base}/api/org/content-templates`, {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const body = await res.json();
      if (!res.ok) throw new Error(`Falha ao gerar template demo: ${body.message || res.status}`);
      createdTemplates.push(body.template);
    }

    // Create 2 representative playlists
    const pl1 = (await (await fetch(`${base}/api/org/playlists`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '[DEMO] Vitrine Comercial Principal' })
    })).json()).playlist;
    const pl2 = (await (await fetch(`${base}/api/org/playlists`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '[DEMO] Comunicação Corporativa Recepção' })
    })).json()).playlist;

    for (const tpl of createdTemplates) {
      await fetch(`${base}/api/org/media/${encodeURIComponent(tpl.rendered_asset_id)}/add-to-playlist`, {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ playlistId: pl1.id })
      });
    }
    await fetch(`${base}/api/org/media/${encodeURIComponent(createdTemplates[0].rendered_asset_id)}/add-to-playlist`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ playlistId: pl2.id })
    });
    // Apply commercial weekday schedule to playlist 1
    await fetch(`${base}/api/org/playlists/${encodeURIComponent(pl1.id)}/schedule-all`, {
      method: 'PUT',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true, days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'], startTime: '08:00', endTime: '22:00' })
    });

    // Create 3 demo terminals (2 online with playlists, 1 offline to show operational alerts)
    const screens = [
      { id: 'demo-term-1', lic: 'demo-lic-1', name: '[DEMO] TV Vitrine Loja 01', seenOffsetMs: -15_000, appVer: '1.5.0', playlistId: pl1.id, lat: -23.5614, lon: -46.6559 },
      { id: 'demo-term-2', lic: 'demo-lic-2', name: '[DEMO] TV Recepção Matriz', seenOffsetMs: -25_000, appVer: '1.5.0', playlistId: pl2.id, lat: -23.5505, lon: -46.6333 },
      { id: 'demo-term-3', lic: 'demo-lic-3', name: '[DEMO] TV Filial (Offline Simulada)', seenOffsetMs: -36 * 3600_000, appVer: '1.4.2', playlistId: pl1.id, lat: -23.5874, lon: -46.6576 }
    ];
    for (const sc of screens) {
      await run(db, `INSERT INTO licenses(id,customer_id,license_number,status,valid_until,owner_organization_id,allocated_organization_id,created_at,updated_at) VALUES(?,?,?,'ACTIVE',?,?,?,?,?)`,
        [sc.lic, demoCustId, `DEMO-${sc.lic.toUpperCase()}`, new Date(Date.now() + 30 * 86400_000).toISOString(), demoOrgId, demoOrgId, stamp, stamp]);
      await run(db, `INSERT INTO terminals(id,customer_id,organization_id,license_id,name,status,latitude,longitude,created_at,updated_at) VALUES(?,?,?,?,?,'ACTIVE',?,?,?,?)`,
        [sc.id, demoCustId, demoOrgId, sc.lic, sc.name, sc.lat, sc.lon, stamp, stamp]);
      await run(db, `INSERT INTO devices(id,customer_id,organization_id,terminal_id,device_uuid,manufacturer,model,android_version,app_version,status,last_seen_at,created_at,updated_at) VALUES(?,?,?,?,?,'TecPlay Demo','TV Box 4K','14',?,'AUTHORIZED',?,?,?)`,
        [`dev-${sc.id}`, demoCustId, demoOrgId, sc.id, `uuid-${sc.id}`, sc.appVer, new Date(Date.now() + sc.seenOffsetMs).toISOString(), stamp, stamp]);
      await run(db, `INSERT INTO terminal_playlist_assignments(id,organization_id,terminal_id,playlist_id,assigned_at,assigned_by,active) VALUES(?,?,?,?,?,?,1)`,
        [crypto.randomUUID(), demoOrgId, sc.id, sc.playlistId, stamp, demoUserId]);
    }

    // Seed 10 days of synthetic playback events for rich White-Label Reports
    let eventCount = 0;
    for (let dayOffset = 0; dayOffset < 10; dayOffset++) {
      for (let idx = 0; idx < createdTemplates.length; idx++) {
        const tpl = createdTemplates[idx];
        const playsPerDay = 3 + ((dayOffset + idx) % 4);
        for (let p = 0; p < playsPerDay; p++) {
          const playedAt = new Date(Date.now() - dayOffset * 86400_000 - p * 1800_000).toISOString();
          const term = screens[p % 2];
          await run(db, `INSERT INTO playback_events(id,client_event_id,organization_id,terminal_id,device_uuid,playlist_id,playlist_item_id,media_asset_id,media_original_filename,media_type,playlist_name,played_at,duration_seconds,created_at)
            VALUES(?,?,?,?,?,?,?,?,?,'IMAGE',?,?,?,?)`,
            [crypto.randomUUID(), `demo-ev-${dayOffset}-${idx}-${p}`, demoOrgId, term.id, `uuid-${term.id}`, pl1.id, `demo-item-${idx}`, tpl.rendered_asset_id, `${tpl.name}.png`, '[DEMO] Vitrine Comercial Principal', playedAt, tpl.duration_seconds, stamp]);
          eventCount += 1;
        }
      }
    }

    // Seed Commercial Demo Ecosystem (Partner, Advertiser, 2 Ad Campaigns + Synthetic Audience Lab)
    const demoPartner = (await (await fetch(`${base}/api/org/commercial/profiles`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileType: 'PARTNER',
        partnerType: 'AGENCY',
        displayName: '[DEMO] Agência Parceira Mídia Sul',
        contactEmail: 'parceiro-demo@tecplay.local',
        contactPhone: '(11) 98888-0001',
        loginEmail: 'parceiro-demo@tecplay.local',
        loginPassword: demoPass,
        scopeTerminalIds: ['demo-term-1', 'demo-term-2']
      })
    })).json()).profile;

    const demoAdvertiser = (await (await fetch(`${base}/api/org/commercial/profiles`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileType: 'ADVERTISER',
        displayName: '[DEMO] Cafeteria Aroma Prime (Anunciante)',
        contactEmail: 'anunciante-demo@tecplay.local',
        contactPhone: '(11) 98888-0002',
        parentPartnerId: demoPartner?.id || null,
        loginEmail: 'anunciante-demo@tecplay.local',
        loginPassword: demoPass
      })
    })).json()).profile;

    const todayStr = new Date().toISOString().slice(0, 10);
    const from10Str = new Date(Date.now() - 10 * 86400_000).toISOString().slice(0, 10);
    const in15Str = new Date(Date.now() + 15 * 86400_000).toISOString().slice(0, 10);
    const demoCamp1 = (await (await fetch(`${base}/api/org/commercial/campaigns`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: '[DEMO] Campanha Café Especial Verão',
        advertiserProfileId: demoAdvertiser?.id || null,
        partnerProfileId: demoPartner?.id || null,
        commercialOwner: 'Equipe Comercial Demo',
        objective: 'Fluxo em loja e conversão via QR Code',
        status: 'ACTIVE',
        startDate: from10Str,
        endDate: in15Str,
        targetPlays: 250,
        playlistId: pl1.id,
        terminalIds: ['demo-term-1', 'demo-term-2'],
        regionLabel: 'São Paulo · Centro/Paulista'
      })
    })).json()).campaign;

    await fetch(`${base}/api/org/commercial/campaigns`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: '[DEMO] Campanha Institucional Boas-vindas (Em Aprovação)',
        advertiserProfileId: demoAdvertiser?.id || null,
        partnerProfileId: demoPartner?.id || null,
        status: 'AWAITING_APPROVAL',
        startDate: todayStr,
        endDate: in15Str,
        targetPlays: 120,
        playlistId: pl2.id,
        terminalIds: ['demo-term-2'],
        regionLabel: 'Matriz Recepção'
      })
    });

    const in3Str = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
    await fetch(`${base}/api/org/commercial/campaigns`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: '[DEMO] Campanha Relâmpago (Vence em Breve)',
        advertiserProfileId: demoAdvertiser?.id || null,
        partnerProfileId: demoPartner?.id || null,
        commercialOwner: 'Equipe Comercial Demo',
        objective: 'Demonstrar alertas de vencimento e pacing comercial',
        status: 'ACTIVE',
        startDate: from10Str,
        endDate: in3Str,
        targetPlays: 500,
        playlistId: pl2.id,
        terminalIds: ['demo-term-2'],
        regionLabel: 'Matriz Recepção'
      })
    });

    await fetch(`${base}/api/org/audience/simulate`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ days: 7 })
    });

    return {
      dbPath,
      mediaDir,
      organizationId: demoOrgId,
      credentials: {
        admin: { email: demoEmail, password: demoPass },
        partner: { email: 'parceiro-demo@tecplay.local', password: demoPass },
        advertiser: { email: 'anunciante-demo@tecplay.local', password: demoPass }
      },
      counts: { templates: createdTemplates.length, playlists: 2, screens: screens.length, playbackEvents: eventCount, campaigns: demoCamp1 ? 3 : 0 }
    };
  } finally {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    await runtime.close();
  }
}

if (require.main === module) {
  const dbPath = parseArg('--db', defaultDbPath);
  const mediaDir = parseArg('--media', defaultMediaDir);
  seedCommercialDemo({ dbPath, mediaDir })
    .then((summary) => {
      console.log('Ambiente de demonstração comercial criado com sucesso:');
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch((err) => {
      console.error('Erro ao gerar ambiente demo:', err);
      process.exit(1);
    });
}

module.exports = { seedCommercialDemo };

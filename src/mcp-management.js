'use strict';
// Ferramentas MCP de Macro e Microgerenciamento (Lote 1: Leitura/Inteligência, Lote 2: Operações avançadas).
const crypto = require('node:crypto');
const { get, all, run, nowIso } = require('./db');

const str = { type: 'string' };
const num = { type: 'number' };
const yes = { const: true };
const obj = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const tool = (name, description, properties = {}, required = [], scope = 'read', accountLevel = false) =>
  ({ name, description, inputSchema: obj(properties, required), scope, accountLevel });

const BUILTIN_FOOTER_PRESETS = Object.freeze([
  { key: 'wellness-banner', name: 'Aviso + Clima + Logo Diagonal', layoutStyle: 'split-banner', config: { enabled: true, templateKey: 'notice-bar', layoutStyle: 'split-banner', backgroundColor: '#09223B', textColor: '#FFFFFF', accentColor: '#38BDF8', bannerBackgroundColor: '#12395B', bannerTextColor: '#FFFFFF', bannerAlign: 'center', bannerMode: 'static', bannerMessages: ['Baixe nosso aplicativo e acompanhe horários, novidades e benefícios exclusivos!'], logoAccentShape: 'diagonal', widgets: ['clock', 'weather', 'logo'], timezone: 'America/Sao_Paulo', language: 'pt' } },
  { key: 'news-ticker', name: 'Ticker de Notícias Rolando', layoutStyle: 'ticker-bar', config: { enabled: true, templateKey: 'ticker-bar', layoutStyle: 'ticker-bar', backgroundColor: '#0F172A', textColor: '#FFFFFF', accentColor: '#38BDF8', bannerBackgroundColor: '#1E293B', bannerTextColor: '#FFFFFF', bannerMode: 'ticker', bannerMessages: ['Bem-vindo! Acompanhe os avisos importantes do dia'], widgets: ['logo', 'clock', 'weather'], timezone: 'America/Sao_Paulo', language: 'pt' } },
  { key: 'retail-modular', name: 'Comércio · Barra Modular com Ticker', layoutStyle: 'modular', config: { enabled: true, templateKey: 'modular', layoutStyle: 'modular', backgroundColor: '#09152B', textColor: '#FFFFFF', accentColor: '#38BDF8', widgets: ['logo', 'clock'], blocks: [{ type: 'text', row: 'bottom', widthPercent: 20, shape: 'flat', align: 'center', backgroundColor: '#0B1B36', textColor: '#FFFFFF', text: 'SUA MARCA' }, { type: 'text', row: 'bottom', widthPercent: 20, shape: 'pill', align: 'center', backgroundColor: '#C83B2B', textColor: '#FFFFFF', text: '• INFORMATIVO' }, { type: 'ticker', row: 'bottom', widthPercent: 44, shape: 'flat', align: 'left', backgroundColor: '#09152B', textColor: '#E2E8F0', text: 'Ofertas fresquinhas todos os dias' }, { type: 'clock', row: 'bottom', widthPercent: 16, shape: 'flat', align: 'center', backgroundColor: '#0B1B36', textColor: '#FFFFFF' }], timezone: 'America/Sao_Paulo', language: 'pt' } },
  { key: 'broadcast-classic', name: 'Barra TV Clássica · Hora, Clima e Cotações', layoutStyle: 'classic', config: { enabled: true, templateKey: 'company-info', layoutStyle: 'classic', backgroundColor: '#0F172A', textColor: '#FFFFFF', accentColor: '#2B6FD6', widgets: ['logo', 'clock', 'weather', 'quotes'], currencyPairs: ['USD/BRL', 'EUR/BRL'], timezone: 'America/Sao_Paulo', language: 'pt' } },
  { key: 'modern-cards', name: 'Cartões Arredondados Modernos', layoutStyle: 'cards-bar', config: { enabled: true, templateKey: 'cards-bar', layoutStyle: 'cards-bar', backgroundColor: '#0B1324', textColor: '#FFFFFF', accentColor: '#2563EB', widgets: ['logo', 'clock', 'weather'], timezone: 'America/Sao_Paulo', language: 'pt' } },
  { key: 'qr-promo', name: 'Promoção com QR Code', layoutStyle: 'qr-promo-bar', config: { enabled: true, templateKey: 'qr-promo-bar', layoutStyle: 'qr-promo-bar', backgroundColor: '#0B2545', textColor: '#FFFFFF', accentColor: '#22C55E', bannerMessages: ['Ofertas da semana!'], qrUrl: 'https://tecplay.com.br', qrLabel: 'Aponte a câmera', widgets: ['qrcode', 'clock', 'logo'], timezone: 'America/Sao_Paulo', language: 'pt' } }
]);

const definitions = [
  // Lote 1 — Macro & Micro Leitura
  tool('get_whoami', 'Retorna o usuário autenticado no MCP, escopos ativos, perfil comercial e todas as empresas autorizadas com o papel em cada uma.', {}, [], 'read', true),
  tool('get_network_overview', 'Visão macro executiva da rede (todas as empresas autorizadas ou uma empresa específica): telas online/offline/sem playlist, licenças, playlists e reproduções 24h/7d.', {}, [], 'read', true),
  tool('list_operational_alerts', 'Lista alertas operacionais acionáveis: telas offline (com minutos fora do ar), licenças vencidas/expirando em 30 dias, playlists vazias em uso e comandos remotos pendentes/falhos.', {}, [], 'read', false),
  tool('get_screen_detail', 'Visão micro completa de uma tela: conectividade, último heartbeat, IP, modelo, último diagnóstico, playlist atual, última mídia reproduzida, comandos recentes e licença.', { screen_id: str }, ['screen_id'], 'read', false),
  tool('get_licenses_summary', 'Resumo de licenças da empresa (ativas, disponíveis, suspensas, expiradas e expirando em 30 dias).', {}, [], 'read', false),
  tool('list_footers', 'Lista rodapés salvos na Biblioteca da empresa e os 6 modelos prontos disponíveis para aplicar em diagramações.', {}, [], 'read', false),
  tool('list_templates', 'Lista templates visuais criados na empresa e suas mídias renderizadas.', {}, [], 'read', false),
  tool('get_media_usage', 'Mapeia uso das mídias nas playlists, destaca mídias sem uso (órfãs) e orientações.', {}, [], 'read', false),
  tool('get_commercial_overview', 'Visão macro comercial & Ads: anunciantes, credenciados, propostas no funil, contratos ativos e campanhas publicitárias.', {}, [], 'read', false),
  tool('list_audit_events', 'Lista eventos recentes de auditoria da empresa (alterações de playlists, publicações, comandos, tokens).', { limit: num, action: str }, [], 'read', false),
  // Lote 2 — Operações Avançadas (Escrita)
  tool('create_footer', 'Cria um rodapé reutilizável na Biblioteca da empresa (a partir de preset_key ou config personalizada com fuso horário Brasil/EUA/Europa, clima, logo ou camadas Canva).', {
    name: str,
    preset_key: str,
    config: { type: 'object' },
    timezone: str,
    weather_resource_id: str,
    logo_asset_id: str
  }, ['name'], 'write', false),
  tool('apply_footer_to_campaign', 'Aplica um rodapé da Biblioteca (footer_id) ou modelo pronto (preset_key) à diagramação de uma campanha/playlist, ajustando automaticamente a zona de rodapé, altura, logo, fuso horário e clima.', {
    campaign_id: str,
    footer_id: str,
    preset_key: str,
    timezone: str,
    weather_resource_id: str,
    logo_asset_id: str,
    height_percent: num,
    confirm: yes
  }, ['campaign_id', 'confirm'], 'write', false),
  tool('unassign_screen_playlist', 'Desvincula a playlist ativa de uma tela específica. Requer confirmação explícita.', {
    screen_id: str,
    confirm: yes
  }, ['screen_id', 'confirm'], 'publish', false),
  // Lote 3 — Templates Editoriais & Compartilhamento Super Admin
  tool('list_content_templates', 'Lista o catálogo de templates visuais prontos (incluindo os 17 templates editoriais dinâmicos conectados a APIs de clima, cotações, campeonatos, loterias e RSS).', {
    category: str,
    dynamic_only: { type: 'boolean' }
  }, [], 'read', true),
  tool('create_content_template', 'Cria um template visual (editorial ao vivo ou clássico) na Biblioteca da empresa e opcionalmente já o insere em uma playlist/campanha.', {
    template_key: str,
    name: str,
    orientation: { type: 'string', enum: ['16:9', '9:16'] },
    duration_seconds: num,
    accent_color: str,
    background_color: str,
    font_style: { type: 'string', enum: ['sans', 'serif', 'condensed', 'mono'] },
    header_align: { type: 'string', enum: ['left', 'center'] },
    fields: { type: 'object' },
    campaign_id: str,
    zone_id: str,
    confirm: yes
  }, ['template_key', 'confirm'], 'write', false),
  tool('list_shared_contents', 'Lista conteúdos compartilhados pela plataforma (modo somente leitura) e, para Super Admin, também as solicitações pendentes de validação.', {
    include_pending_usages: { type: 'boolean' }
  }, [], 'read', true),
  tool('share_platform_content', '[Super Admin] Compartilha uma playlist, campanha, template, mídia ou módulo em modo somente leitura para todas as empresas (ALL) ou para uma empresa específica, com ou sem validação prévia.', {
    source_organization_id: str,
    content_kind: { type: 'string', enum: ['PLAYLIST', 'CAMPAIGN', 'TEMPLATE', 'MEDIA', 'MODULE'] },
    source_id: str,
    target_scope: { type: 'string', enum: ['ALL', 'ORGANIZATION'] },
    target_organization_id: str,
    require_validation: { type: 'boolean' },
    title: str,
    description: str,
    confirm: yes
  }, ['content_kind', 'source_id', 'confirm'], 'write', true),
  tool('validate_shared_content_usage', '[Super Admin] Aprova (APPROVE) ou rejeita (REJECT) uma solicitação de empresa para usar um conteúdo compartilhado em sua playlist.', {
    usage_id: str,
    decision: { type: 'string', enum: ['APPROVE', 'REJECT'] },
    confirm: yes
  }, ['usage_id', 'decision', 'confirm'], 'write', true),
  // Lote 4 — Motor DOOH & Prova de Exibição (PoP)
  tool('list_ad_campaigns', 'Lista campanhas publicitárias DOOH da empresa (com SOV, meta, entregas reportadas, status de aprovação e link PoP). Respeita isolamento comercial de anunciantes e credenciados.', {
    status: str
  }, [], 'read', false),
  tool('get_campaign_pop_report', 'Gera o relatório auditado de Prova de Exibição (Proof-of-Play) de uma campanha DOOH com entrega por tela, por dia e selo criptográfico SHA-256.', {
    campaign_id: str
  }, ['campaign_id'], 'read', false),
  tool('generate_campaign_pop_link', 'Gera/rotaciona (ou revoga) um link público somente leitura de Prova de Exibição (/pop/<token>) para enviar ao anunciante. Requer confirmação explícita.', {
    campaign_id: str,
    revoke: { type: 'boolean' },
    confirm: yes
  }, ['campaign_id', 'confirm'], 'write', false),
  tool('review_ad_material', 'Aprova (APPROVED), solicita ajustes (CHANGES_REQUESTED) ou rejeita (REJECTED) um criativo enviado para uma campanha DOOH. Requer confirmação explícita.', {
    campaign_id: str,
    material_id: str,
    decision: { type: 'string', enum: ['APPROVED', 'CHANGES_REQUESTED', 'REJECTED'] },
    note: str,
    confirm: yes
  }, ['campaign_id', 'material_id', 'decision', 'confirm'], 'write', false)
];

const safeId = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(v) ? v : null);
const fail = (code) => { throw Object.assign(new Error(code), { toolCode: code }); };

async function execute(ctx, name, args, { orgId, actor, user, userCap, scopes, global }) {
  const db = ctx.db;
  const now = Date.now();
  const windowMs = Number(ctx.CONNECTION_WINDOW_MS || 90000);
  const onlineCutoff = new Date(now - windowMs).toISOString();
  const dayAgo = new Date(now - 24 * 3600 * 1000).toISOString();
  const weekAgo = new Date(now - 7 * 24 * 3600 * 1000).toISOString();
  const in30Days = new Date(now + 30 * 24 * 3600 * 1000).toISOString();

  if (name === 'get_whoami') {
    return {
      user: { id: user.id, name: user.name, email: user.email, role: user.role, commercial_profile: user.commercialProfile || null },
      scopes,
      global_access: Boolean(global),
      capabilities: {
        can_read: Boolean(userCap?.canRead),
        can_write: Boolean(userCap?.canWrite),
        can_publish: Boolean(userCap?.canPublish),
        can_manage_orgs: Boolean(userCap?.canManageOrgs),
        can_device_command: Boolean(userCap?.canDeviceCommand)
      },
      organizations: (userCap?.organizations || []).map((o) => ({ id: o.id, name: o.name, role: o.role }))
    };
  }

  if (name === 'get_network_overview') {
    const targetOrgs = orgId
      ? [orgId]
      : (userCap?.organizations || []).map((o) => o.id);
    if (!targetOrgs.length) return { organizations_count: 0, screens: { total: 0, online: 0, offline: 0, unassigned: 0 }, licenses: { total: 0, active: 0, available: 0, expiring_30d: 0 }, playlists_count: 0, playback: { last_24h: 0, last_7d: 0 } };
    const ph = targetOrgs.map(() => '?').join(',');
    const [screens, licenses, playlists, play24, play7] = await Promise.all([
      all(db, `SELECT t.id, t.organization_id, d.last_seen_at,
        (SELECT COUNT(*) FROM terminal_playlist_assignments tpa WHERE tpa.terminal_id=t.id AND tpa.active=1) AS assigned
        FROM terminals t LEFT JOIN devices d ON d.terminal_id=t.id AND d.status='AUTHORIZED'
        WHERE t.organization_id IN (${ph}) AND t.status='ACTIVE'`, targetOrgs),
      all(db, `SELECT l.status, l.valid_until FROM licenses l
        WHERE COALESCE(l.allocated_organization_id, l.owner_organization_id) IN (${ph})`, targetOrgs),
      get(db, `SELECT COUNT(*) AS cnt FROM playlists WHERE organization_id IN (${ph})`, targetOrgs),
      get(db, `SELECT COUNT(*) AS cnt FROM playback_events pe JOIN terminals t ON t.id=pe.terminal_id WHERE t.organization_id IN (${ph}) AND pe.played_at>=?`, [...targetOrgs, dayAgo]),
      get(db, `SELECT COUNT(*) AS cnt FROM playback_events pe JOIN terminals t ON t.id=pe.terminal_id WHERE t.organization_id IN (${ph}) AND pe.played_at>=?`, [...targetOrgs, weekAgo])
    ]);
    let online = 0, offline = 0, unassigned = 0;
    for (const s of screens) {
      if (s.last_seen_at && s.last_seen_at >= onlineCutoff) online += 1; else offline += 1;
      if (!Number(s.assigned || 0)) unassigned += 1;
    }
    const licSummary = { total: licenses.length, active: 0, available: 0, suspended: 0, expired: 0, expiring_30d: 0 };
    const nowIsoStr = nowIso();
    for (const l of licenses) {
      if (l.status === 'ACTIVE') licSummary.active += 1;
      else if (l.status === 'AVAILABLE') licSummary.available += 1;
      else if (l.status === 'SUSPENDED') licSummary.suspended += 1;
      else if (l.status === 'EXPIRED') licSummary.expired += 1;
      if (l.status === 'ACTIVE' && l.valid_until && l.valid_until >= nowIsoStr && l.valid_until <= in30Days) licSummary.expiring_30d += 1;
    }
    return {
      scope: orgId ? 'organization' : 'account_network',
      organizations_count: targetOrgs.length,
      screens: { total: screens.length, online, offline, unassigned },
      licenses: licSummary,
      playlists_count: Number(playlists?.cnt || 0),
      playback: { last_24h: Number(play24?.cnt || 0), last_7d: Number(play7?.cnt || 0) }
    };
  }

  if (name === 'list_operational_alerts') {
    const [screens, licenses, emptyAssigned, failedCmds] = await Promise.all([
      all(db, `SELECT t.id, t.name, d.last_seen_at,
        (SELECT p.name FROM terminal_playlist_assignments tpa JOIN playlists p ON p.id=tpa.playlist_id WHERE tpa.terminal_id=t.id AND tpa.active=1 LIMIT 1) AS playlist_name
        FROM terminals t LEFT JOIN devices d ON d.terminal_id=t.id AND d.status='AUTHORIZED'
        WHERE t.organization_id=? AND t.status='ACTIVE'`, [orgId]),
      all(db, `SELECT l.id, l.license_number AS code, l.status, l.valid_until AS expires_at FROM licenses l
        WHERE COALESCE(l.allocated_organization_id, l.owner_organization_id)=? AND (l.status='EXPIRED' OR (l.status='ACTIVE' AND l.valid_until IS NOT NULL AND l.valid_until<=?))`, [orgId, in30Days]),
      all(db, `SELECT t.id AS screen_id, t.name AS screen_name, p.id AS playlist_id, p.name AS playlist_name
        FROM terminal_playlist_assignments tpa
        JOIN terminals t ON t.id=tpa.terminal_id AND t.status='ACTIVE'
        JOIN playlists p ON p.id=tpa.playlist_id
        WHERE t.organization_id=? AND tpa.active=1
          AND (SELECT COUNT(*) FROM playlist_items pi WHERE pi.playlist_id=p.id)=0`, [orgId]),
      all(db, `SELECT rc.id, rc.terminal_id, rc.command, rc.status, rc.created_at
        FROM remote_device_commands rc JOIN terminals t ON t.id=rc.terminal_id
        WHERE t.organization_id=? AND rc.status IN ('PENDING','FAILED')
        ORDER BY rc.created_at DESC LIMIT 15`, [orgId]).catch(() => [])
    ]);
    const alerts = [];
    for (const s of screens) {
      if (!s.last_seen_at || s.last_seen_at < onlineCutoff) {
        const mins = s.last_seen_at ? Math.max(1, Math.round((now - Date.parse(s.last_seen_at)) / 60000)) : null;
        alerts.push({ severity: 'high', type: 'SCREEN_OFFLINE', screen_id: s.id, screen_name: s.name, last_seen_at: s.last_seen_at || null, offline_minutes: mins });
      }
      if (!s.playlist_name) {
        alerts.push({ severity: 'medium', type: 'SCREEN_WITHOUT_PLAYLIST', screen_id: s.id, screen_name: s.name });
      }
    }
    for (const l of licenses) {
      alerts.push({ severity: l.status === 'EXPIRED' ? 'high' : 'medium', type: l.status === 'EXPIRED' ? 'LICENSE_EXPIRED' : 'LICENSE_EXPIRING', license_id: l.id, code: l.code, expires_at: l.expires_at });
    }
    for (const e of emptyAssigned) {
      alerts.push({ severity: 'high', type: 'EMPTY_PLAYLIST_ASSIGNED', screen_id: e.screen_id, screen_name: e.screen_name, playlist_id: e.playlist_id, playlist_name: e.playlist_name });
    }
    for (const c of failedCmds) {
      alerts.push({ severity: c.status === 'FAILED' ? 'medium' : 'low', type: 'REMOTE_COMMAND_' + c.status, command_id: c.id, screen_id: c.terminal_id, command: c.command, created_at: c.created_at });
    }
    return { organization_id: orgId, total_alerts: alerts.length, alerts };
  }

  if (name === 'get_screen_detail') {
    const screenId = safeId(args.screen_id) || fail('INVALID_ID');
    const t = await get(db, `SELECT t.*, d.device_uuid, d.manufacturer, d.model, d.app_version, d.last_seen_at, d.last_ip_address, d.local_ip_address,
      l.license_number AS license_code, l.status AS license_status, l.valid_until AS license_expires_at
      FROM terminals t
      LEFT JOIN devices d ON d.terminal_id=t.id AND d.status='AUTHORIZED'
      LEFT JOIN licenses l ON l.id=t.license_id
      WHERE t.id=? AND t.organization_id=?`, [screenId, orgId]);
    if (!t) fail('SCREEN_NOT_FOUND');
    const [assignment, lastPlay, diag, commands] = await Promise.all([
      get(db, `SELECT p.id, p.name, p.updated_at FROM terminal_playlist_assignments tpa JOIN playlists p ON p.id=tpa.playlist_id WHERE tpa.terminal_id=? AND tpa.active=1 LIMIT 1`, [screenId]),
      get(db, `SELECT pe.played_at, pe.duration_seconds, ma.id AS media_id, ma.original_filename, ma.media_type
        FROM playback_events pe JOIN media_assets ma ON ma.id=pe.media_asset_id
        WHERE pe.terminal_id=? ORDER BY pe.played_at DESC LIMIT 1`, [screenId]),
      get(db, `SELECT id, terminal_id, telemetry_json, reported_at FROM remote_device_samples WHERE terminal_id=? ORDER BY reported_at DESC LIMIT 1`, [screenId]).catch(() => null),
      all(db, `SELECT id, command, status, created_at, completed_at FROM remote_device_commands WHERE terminal_id=? ORDER BY created_at DESC LIMIT 8`, [screenId]).catch(() => [])
    ]);
    const online = Boolean(t.last_seen_at && t.last_seen_at >= onlineCutoff);
    return {
      screen: { id: t.id, name: t.name, status: t.status, connection: online ? 'ONLINE' : 'OFFLINE', location: t.location_label || null, last_seen_at: t.last_seen_at || null, ip: t.local_ip_address || null, observedIp: t.last_ip_address || null },
      device: { manufacturer: t.manufacturer || null, model: t.model || null, app_version: t.app_version || null },
      license: { code: t.license_code || null, status: t.license_status || null, expires_at: t.license_expires_at || null },
      playlist: assignment || null,
      last_played_media: lastPlay || null,
      latest_diagnostic: diag || null,
      recent_commands: commands
    };
  }

  if (name === 'get_licenses_summary') {
    const rows = await all(db, `SELECT l.id, l.license_number AS code, l.status, l.valid_until AS expires_at, l.created_at, t.id AS terminal_id, t.name AS terminal_name
      FROM licenses l
      LEFT JOIN terminals t ON t.license_id=l.id AND t.status='ACTIVE'
      WHERE COALESCE(l.allocated_organization_id, l.owner_organization_id)=? ORDER BY l.status, l.valid_until`, [orgId]);
    const counts = { total: rows.length, active: 0, available: 0, suspended: 0, expired: 0 };
    for (const r of rows) {
      if (r.status === 'ACTIVE') counts.active += 1;
      else if (r.status === 'AVAILABLE') counts.available += 1;
      else if (r.status === 'SUSPENDED') counts.suspended += 1;
      else if (r.status === 'EXPIRED') counts.expired += 1;
    }
    return { organization_id: orgId, counts, licenses: rows.slice(0, 100) };
  }

  if (name === 'list_footers') {
    const saved = await all(db, `SELECT id, name, config_json, created_at, updated_at FROM techplay_module_resources
      WHERE organization_id=? AND module_key='footer' AND status='ACTIVE' ORDER BY updated_at DESC`, [orgId]);
    return {
      organization_id: orgId,
      saved_footers: saved.map((r) => {
        let cfg = {};
        try { cfg = JSON.parse(r.config_json || '{}'); } catch (_) {}
        return { id: r.id, name: r.name, layout_style: cfg.layoutStyle || 'classic', timezone: cfg.timezone || 'America/Sao_Paulo', weather_resource_id: cfg.weatherResourceId || null, updated_at: r.updated_at };
      }),
      builtin_presets: BUILTIN_FOOTER_PRESETS.map((p) => ({ preset_key: p.key, name: p.name, layout_style: p.layoutStyle }))
    };
  }

  if (name === 'list_templates') {
    const rows = await all(db, `SELECT id, name, resource_type, config_json, updated_at FROM techplay_module_resources
      WHERE organization_id=? AND module_key='template' AND status='ACTIVE' ORDER BY updated_at DESC LIMIT 100`, [orgId]);
    return {
      organization_id: orgId,
      templates: rows.map((r) => {
        let cfg = {};
        try { cfg = JSON.parse(r.config_json || '{}'); } catch (_) {}
        return { id: r.id, name: r.name, template_key: r.resource_type, orientation: cfg.orientation || '16:9', rendered_asset_id: cfg.renderedAssetId || null, updated_at: r.updated_at };
      })
    };
  }

  if (name === 'get_media_usage') {
    const assets = await all(db, `SELECT ma.id, ma.original_filename, ma.media_type, ma.width, ma.height, ma.size_bytes,
      (SELECT COUNT(DISTINCT pi.playlist_id) FROM playlist_items pi WHERE pi.media_asset_id=ma.id) AS playlist_count
      FROM media_assets ma WHERE ma.organization_id=? ORDER BY ma.created_at DESC LIMIT 200`, [orgId]);
    const unused = assets.filter((a) => !Number(a.playlist_count || 0));
    return {
      organization_id: orgId,
      total_media: assets.length,
      in_use_count: assets.length - unused.length,
      unused_count: unused.length,
      unused_media: unused.slice(0, 50).map((a) => ({ id: a.id, name: a.original_filename, media_type: a.media_type, size_bytes: a.size_bytes })),
      media: assets.slice(0, 100).map((a) => ({
        id: a.id, name: a.original_filename, media_type: a.media_type,
        orientation: a.width && a.height ? (a.height > a.width ? 'vertical' : 'horizontal') : 'unknown',
        playlist_count: Number(a.playlist_count || 0)
      }))
    };
  }

  if (name === 'get_commercial_overview') {
    const cp = user?.commercialProfile || null;
    if (cp) {
      const col = cp.profile_type === 'PARTNER' ? 'partner_profile_id' : 'advertiser_profile_id';
      const [proposals, contracts, campaigns] = await Promise.all([
        all(db, `SELECT stage, COUNT(*) AS cnt, COALESCE(SUM(proposed_value_cents),0) AS value_cents, ROUND(COALESCE(SUM(proposed_value_cents),0) / 100.0, 2) AS value FROM commercial_proposals WHERE organization_id=? AND ${col}=? GROUP BY stage`, [orgId, cp.id]).catch(() => []),
        all(db, `SELECT status, COUNT(*) AS cnt FROM commercial_contracts WHERE organization_id=? AND ${col}=? GROUP BY status`, [orgId, cp.id]).catch(() => []),
        all(db, `SELECT id, name, status, start_date, end_date, target_plays FROM ad_campaigns WHERE organization_id=? AND ${col}=? ORDER BY created_at DESC LIMIT 25`, [orgId, cp.id]).catch(() => [])
      ]);
      return { organization_id: orgId, scope: cp.profile_type, profiles: [{ profile_type: cp.profile_type, cnt: 1 }], proposals_by_stage: proposals, contracts_by_status: contracts, recent_ad_campaigns: campaigns };
    }
    const [profiles, proposals, contracts, campaigns] = await Promise.all([
      all(db, `SELECT profile_type, COUNT(*) AS cnt FROM commercial_profiles WHERE organization_id=? AND status='ACTIVE' GROUP BY profile_type`, [orgId]).catch(() => []),
      all(db, `SELECT stage, COUNT(*) AS cnt, COALESCE(SUM(proposed_value_cents),0) AS value_cents, ROUND(COALESCE(SUM(proposed_value_cents),0) / 100.0, 2) AS value FROM commercial_proposals WHERE organization_id=? GROUP BY stage`, [orgId]).catch(() => []),
      all(db, `SELECT status, COUNT(*) AS cnt FROM commercial_contracts WHERE organization_id=? GROUP BY status`, [orgId]).catch(() => []),
      all(db, `SELECT id, name, status, start_date, end_date, target_plays FROM ad_campaigns WHERE organization_id=? ORDER BY created_at DESC LIMIT 25`, [orgId]).catch(() => [])
    ]);
    return { organization_id: orgId, profiles, proposals_by_stage: proposals, contracts_by_status: contracts, recent_ad_campaigns: campaigns };
  }

  if (name === 'list_audit_events') {
    const limit = Math.max(1, Math.min(50, Number(args.limit) || 20));
    const action = typeof args.action === 'string' && args.action.trim() ? args.action.trim() : null;
    const customerId = String(orgId || '').startsWith('customer-') ? String(orgId).slice('customer-'.length) : null;
    const rows = customerId
      ? await all(db, `SELECT id, action, entity_type, entity_id, reason, created_at FROM audit_logs
          WHERE (customer_id=? OR entity_id=?) ${action ? 'AND action=?' : ''} ORDER BY created_at DESC LIMIT ?`, action ? [customerId, orgId, action, limit] : [customerId, orgId, limit])
      : await all(db, `SELECT id, action, entity_type, entity_id, reason, created_at FROM audit_logs
          WHERE entity_id=? ${action ? 'AND action=?' : ''} ORDER BY created_at DESC LIMIT ?`, action ? [orgId, action, limit] : [orgId, limit]);
    return { organization_id: orgId, count: rows.length, events: rows };
  }

  if (name === 'create_footer') {
    const footerName = String(args.name || '').trim().slice(0, 160);
    if (!footerName) fail('INVALID_NAME');
    const preset = args.preset_key ? BUILTIN_FOOTER_PRESETS.find((p) => p.key === args.preset_key) : null;
    if (args.preset_key && !preset) fail('FOOTER_PRESET_NOT_FOUND');
    const rawCfg = {
      ...(preset ? preset.config : {}),
      ...(args.config && typeof args.config === 'object' ? args.config : {}),
      ...(args.timezone ? { timezone: args.timezone } : {}),
      ...(args.weather_resource_id ? { weatherResourceId: args.weather_resource_id } : {}),
      ...(args.logo_asset_id ? { logoAssetId: args.logo_asset_id } : {}),
      enabled: true
    };
    const normalized = ctx.normalizeFrameConfig ? (ctx.normalizeFrameConfig({ layoutKey: 'footer', footer: rawCfg })?.footer || rawCfg) : rawCfg;
    const resourceId = crypto.randomUUID(), stamp = nowIso();
    await run(db, `INSERT INTO techplay_module_resources
      (id,organization_id,module_key,resource_type,name,url,identifier,config_json,status,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`, [resourceId, orgId, 'footer', 'footer', footerName, null, null, JSON.stringify(normalized), 'ACTIVE', stamp, stamp]);
    await ctx.audit(db, actor.id, actor.customerId, 'TECHPLAY_MODULE_RESOURCE', resourceId, 'TECHPLAY_MODULE_RESOURCE_CREATED', null, { organizationId: orgId, moduleKey: 'footer', via: 'mcp' });
    return { footer_id: resourceId, name: footerName, config: normalized };
  }

  if (name === 'apply_footer_to_campaign') {
    if (args.confirm !== true) fail('CONFIRMATION_REQUIRED');
    const campaignId = safeId(args.campaign_id) || fail('INVALID_ID');
    const playlist = await get(db, 'SELECT id, name FROM playlists WHERE id=? AND organization_id=?', [campaignId, orgId]);
    if (!playlist) fail('CAMPAIGN_NOT_FOUND');

    let footerCfg = null;
    let linkedFooterId = '';
    if (args.footer_id) {
      const fId = safeId(args.footer_id) || fail('INVALID_ID');
      const fRow = await get(db, `SELECT config_json FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key='footer' AND status='ACTIVE'`, [fId, orgId]);
      if (!fRow) fail('FOOTER_NOT_FOUND');
      linkedFooterId = fId;
      try { footerCfg = JSON.parse(fRow.config_json || '{}'); } catch (_) { footerCfg = {}; }
    } else if (args.preset_key) {
      const preset = BUILTIN_FOOTER_PRESETS.find((p) => p.key === args.preset_key);
      if (!preset) fail('FOOTER_PRESET_NOT_FOUND');
      footerCfg = { ...preset.config };
    } else {
      fail('FOOTER_SOURCE_REQUIRED');
    }

    const mergedFooter = {
      ...footerCfg,
      enabled: true,
      ...(args.timezone ? { timezone: args.timezone } : {}),
      ...(args.weather_resource_id ? { weatherResourceId: args.weather_resource_id } : {}),
      ...(args.logo_asset_id ? { logoAssetId: args.logo_asset_id } : {})
    };
    const stampNow = nowIso();
    if (!linkedFooterId) {
      linkedFooterId = crypto.randomUUID();
      mergedFooter.footerResourceId = linkedFooterId;
      const libName = `Rodapé · ${String(playlist.name || 'Playlist').slice(0, 120)}`;
      await run(db, `INSERT INTO techplay_module_resources (id,organization_id,module_key,resource_type,name,url,identifier,config_json,status,created_at,updated_at) VALUES(?,?,'footer','footer',?,NULL,NULL,?,'ACTIVE',?,?)`, [linkedFooterId, orgId, libName, JSON.stringify(mergedFooter), stampNow, stampNow]);
    } else {
      mergedFooter.footerResourceId = linkedFooterId;
      await run(db, `UPDATE techplay_module_resources SET config_json=?, updated_at=? WHERE id=? AND organization_id=? AND module_key='footer'`, [JSON.stringify(mergedFooter), stampNow, linkedFooterId, orgId]);
    }
    const style = mergedFooter.layoutStyle || 'classic';
    const idealHeight = Number(args.height_percent)
      ? Math.max(10, Math.min(35, Number(args.height_percent)))
      : (['split-banner', 'ticker-bar', 'canvas'].includes(style) ? 26 : 16);

    let frameRow = await get(db, `SELECT r.id, r.name, r.config_json FROM playlist_techplay_module_resources pmr
      JOIN techplay_module_resources r ON r.id=pmr.resource_id
      WHERE pmr.playlist_id=? AND r.organization_id=? AND r.module_key='frame' AND r.status='ACTIVE' LIMIT 1`, [campaignId, orgId]);
    const stamp = nowIso();
    let frameCfg = { layoutKey: 'custom', orientation: 'landscape', zones: [{ id: 'main', label: 'Tela principal', x: 0, y: 0, width: 100, height: 100 - idealHeight }, { id: 'footer', label: 'Rodapé', x: 0, y: 100 - idealHeight, width: 100, height: idealHeight }], footer: mergedFooter };

    if (frameRow) {
      let existing = {};
      try { existing = JSON.parse(frameRow.config_json || '{}'); } catch (_) {}
      const normExisting = ctx.normalizeFrameConfig ? (ctx.normalizeFrameConfig(existing) || existing) : existing;
      let zones = Array.isArray(normExisting.zones) && normExisting.zones.length
        ? normExisting.zones.map((z) => ({ ...z }))
        : [{ id: 'main', label: 'Tela principal', x: 0, y: 0, width: 100, height: 100 }];
      const oldFooter = zones.find((z) => z.id === 'footer');
      const oldLimit = oldFooter && oldFooter.y > 0 ? oldFooter.y : 100;
      const newLimit = 100 - idealHeight;
      if (!oldFooter) zones.push({ id: 'footer', label: 'Rodapé', x: 0, y: newLimit, width: 100, height: idealHeight });
      zones = zones.map((z) => {
        if (z.id === 'footer') return { ...z, x: 0, y: newLimit, width: 100, height: idealHeight };
        const bottom = z.y + z.height;
        const scaledY = oldLimit > 0 ? (z.y / oldLimit) * newLimit : z.y;
        const scaledBottom = oldLimit > 0 ? (bottom / oldLimit) * newLimit : Math.min(newLimit, bottom);
        return { ...z, y: Number(scaledY.toFixed(1)), height: Number(Math.max(6, scaledBottom - scaledY).toFixed(1)) };
      });
      frameCfg = ctx.normalizeFrameConfig
        ? ctx.normalizeFrameConfig({ ...normExisting, layoutKey: 'custom', zones, footer: mergedFooter })
        : { ...normExisting, layoutKey: 'custom', zones, footer: mergedFooter };
      await run(db, 'UPDATE techplay_module_resources SET config_json=?, updated_at=? WHERE id=? AND organization_id=?', [JSON.stringify(frameCfg), stamp, frameRow.id, orgId]);
    } else {
      const frameId = crypto.randomUUID();
      frameCfg = ctx.normalizeFrameConfig ? ctx.normalizeFrameConfig(frameCfg) : frameCfg;
      await run(db, `INSERT INTO techplay_module_resources
        (id,organization_id,module_key,resource_type,name,url,identifier,config_json,status,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)`, [frameId, orgId, 'frame', 'layout', `Diagramação · ${playlist.name}`, null, null, JSON.stringify(frameCfg), 'ACTIVE', stamp, stamp]);
      await run(db, `INSERT INTO playlist_techplay_module_resources (id,playlist_id,organization_id,resource_id,created_at,updated_at) VALUES(?,?,?,?,?,?)`, [crypto.randomUUID(), campaignId, orgId, frameId, stamp, stamp]);
      frameRow = { id: frameId };
    }
    await run(db, 'UPDATE playlists SET version=version+1, updated_at=? WHERE id=? AND organization_id=?', [stamp, campaignId, orgId]);
    return { campaign_id: campaignId, frame_id: frameRow.id, footer_height_percent: idealHeight, footer: frameCfg.footer };
  }

  if (name === 'unassign_screen_playlist') {
    if (args.confirm !== true) fail('CONFIRMATION_REQUIRED');
    const screenId = safeId(args.screen_id) || fail('INVALID_ID');
    const screen = await get(db, 'SELECT id, name FROM terminals WHERE id=? AND organization_id=? AND status=?', [screenId, orgId, 'ACTIVE']);
    if (!screen) fail('SCREEN_NOT_FOUND');
    await run(db, 'UPDATE terminal_playlist_assignments SET active=0, unassigned_at=? WHERE terminal_id=? AND active=1', [nowIso(), screenId]);
    await ctx.audit(db, actor.id, actor.customerId, 'TERMINAL', screenId, 'TERMINAL_PLAYLIST_UNASSIGNED', null, { organizationId: orgId, via: 'mcp' });
    return { screen_id: screenId, screen_name: screen.name, playlist_assigned: null };
  }

  if (name === 'list_content_templates') {
    const rawCatalog = typeof ctx.getTemplateCatalog === 'function' ? ctx.getTemplateCatalog() : [];
    const catalog = Array.isArray(rawCatalog) ? rawCatalog : (Array.isArray(rawCatalog?.templates) ? rawCatalog.templates : []);
    const catFilter = typeof args.category === 'string' && args.category.trim() ? args.category.trim().toLowerCase() : null;
    const dynamicOnly = args.dynamic_only === true;
    const filtered = catalog.filter((t) => {
      if (catFilter && String(t.category || '').toLowerCase() !== catFilter) return false;
      if (dynamicOnly && !t.dynamic) return false;
      return true;
    });
    return {
      total: filtered.length,
      templates: filtered.map((t) => ({
        key: t.key,
        name: t.name,
        category: t.category,
        dynamic: Boolean(t.dynamic),
        default_orientation: t.defaultOrientation || '16:9',
        default_duration: t.defaultDuration || 15,
        description: t.description,
        fields: (t.fields || []).map((f) => ({ key: f.key, label: f.label, required: Boolean(f.required), placeholder: f.placeholder || '' }))
      }))
    };
  }

  if (name === 'create_content_template') {
    if (args.confirm !== true) fail('CONFIRMATION_REQUIRED');
    if (typeof ctx.createContentTemplate !== 'function') fail('TEMPLATES_UNAVAILABLE');
    const templateKey = typeof args.template_key === 'string' ? args.template_key.trim() : '';
    if (!templateKey) fail('TEMPLATE_INVALID');
    const rawCatalog = typeof ctx.getTemplateCatalog === 'function' ? ctx.getTemplateCatalog() : [];
    const catalog = Array.isArray(rawCatalog) ? rawCatalog : (Array.isArray(rawCatalog?.templates) ? rawCatalog.templates : []);
    const spec = catalog.find((t) => t.key === templateKey);
    if (!spec) fail('TEMPLATE_INVALID');
    const orientation = args.orientation || spec.defaultOrientation || '16:9';
    let capturedStatus = 200;
    let capturedPayload = null;
    const mockReq = {
      body: {
        templateKey,
        name: args.name || `${spec.name} (${orientation})`,
        orientation,
        durationSeconds: args.duration_seconds ?? spec.defaultDuration ?? 15,
        accentColor: args.accent_color || undefined,
        backgroundColor: args.background_color || undefined,
        fontStyle: args.font_style || 'sans',
        headerAlign: args.header_align || 'left',
        useBranding: false,
        fields: args.fields || {},
        playlistId: args.campaign_id ? (safeId(args.campaign_id) || fail('INVALID_ID')) : undefined,
        zoneId: args.zone_id || 'main'
      },
      session: { user: actor }
    };
    const mockRes = {
      status(code) { capturedStatus = code; return this; },
      json(payload) { capturedPayload = payload; return this; }
    };
    await ctx.createContentTemplate(mockReq, mockRes, orgId, '/api/org/media');
    if (capturedStatus >= 400 || capturedPayload?.error) {
      fail(capturedPayload?.error?.code || 'TEMPLATE_CREATE_FAILED');
    }
    const created = capturedPayload?.template || capturedPayload?.data?.template || capturedPayload?.data || {};
    const renderedAssetId = created.rendered_asset_id || created.renderedAssetId || null;
    let attachedCampaignId = null;
    if (args.campaign_id && renderedAssetId) {
      const cId = safeId(args.campaign_id) || fail('INVALID_ID');
      const pl = await get(db, 'SELECT id FROM playlists WHERE id=? AND organization_id=?', [cId, orgId]);
      if (!pl) fail('CAMPAIGN_NOT_FOUND');
      const zoneId = typeof ctx.playlistTargetZoneId === 'function'
        ? await ctx.playlistTargetZoneId(orgId, cId, args.zone_id || 'main')
        : (args.zone_id || 'main');
      const maxOrder = Number((await get(db, 'SELECT COALESCE(MAX(sort_order),-1000) AS value FROM playlist_items WHERE playlist_id=?', [cId]))?.value ?? -1000);
      const stamp = nowIso();
      await run(db, 'INSERT INTO playlist_items(id,playlist_id,media_asset_id,sort_order,duration_seconds,muted,zone_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', [
        crypto.randomUUID(), cId, renderedAssetId, maxOrder + 1000, mockReq.body.durationSeconds, 0, zoneId, stamp, stamp
      ]);
      await run(db, 'UPDATE playlists SET version=version+1, updated_at=? WHERE id=? AND organization_id=?', [stamp, cId, orgId]);
      attachedCampaignId = cId;
    }
    return {
      template_id: created.id || null,
      template_key: templateKey,
      name: created.name || mockReq.body.name,
      orientation,
      duration_seconds: mockReq.body.durationSeconds,
      attached_campaign_id: attachedCampaignId,
      rendered_asset_id: renderedAssetId
    };
  }

  if (name === 'list_shared_contents') {
    const isSuper = user.role === 'SUPER_ADMIN';
    if (isSuper && !orgId) {
      const items = await all(db, `SELECT s.*, o.name AS target_organization_name
        FROM platform_shared_contents s
        LEFT JOIN organizations o ON o.id=s.target_organization_id
        WHERE s.status='ACTIVE' ORDER BY s.updated_at DESC`);
      const pendingUsages = args.include_pending_usages !== false
        ? await all(db, `SELECT u.id, u.shared_content_id, u.organization_id, u.playlist_id, u.zone_id, u.status, u.created_at,
            s.title AS shared_title, s.content_kind, o.name AS organization_name, p.name AS playlist_name
            FROM platform_shared_content_usages u
            JOIN platform_shared_contents s ON s.id=u.shared_content_id
            LEFT JOIN organizations o ON o.id=u.organization_id
            LEFT JOIN playlists p ON p.id=u.playlist_id
            WHERE u.status='PENDING_VALIDATION' ORDER BY u.created_at ASC`)
        : [];
      return {
        scope: 'platform_super_admin',
        items: items.map((r) => ({ id: r.id, title: r.title, content_kind: r.content_kind, source_id: r.source_id, target_scope: r.target_scope, target_organization_id: r.target_organization_id, target_organization_name: r.target_organization_name || null, require_validation: Boolean(r.require_validation), read_only: true })),
        pending_validations: pendingUsages
      };
    }
    const targetOrg = orgId || (userCap?.organizations?.[0]?.id) || fail('ORGANIZATION_REQUIRED');
    const items = await all(db, `SELECT s.*,
      (SELECT u.status FROM platform_shared_content_usages u WHERE u.shared_content_id=s.id AND u.organization_id=? ORDER BY u.updated_at DESC LIMIT 1) AS latest_usage_status
      FROM platform_shared_contents s
      WHERE s.status='ACTIVE' AND (s.target_scope='ALL' OR s.target_organization_id=?)
      ORDER BY s.updated_at DESC`, [targetOrg, targetOrg]);
    return {
      scope: 'organization',
      organization_id: targetOrg,
      items: items.map((r) => ({ id: r.id, title: r.title, content_kind: r.content_kind, require_validation: Boolean(r.require_validation), latest_usage_status: r.latest_usage_status || null, read_only: true }))
    };
  }

  if (name === 'share_platform_content') {
    if (user.role !== 'SUPER_ADMIN') fail('SUPER_ADMIN_REQUIRED');
    if (args.confirm !== true) fail('CONFIRMATION_REQUIRED');
    const contentKind = String(args.content_kind || '').toUpperCase();
    if (!['PLAYLIST', 'CAMPAIGN', 'TEMPLATE', 'MEDIA', 'MODULE'].includes(contentKind)) fail('INVALID_CONTENT_KIND');
    const sourceId = safeId(args.source_id) || fail('INVALID_ID');
    const sourceOrgId = safeId(args.source_organization_id) || orgId || fail('SOURCE_ORGANIZATION_REQUIRED');
    const targetScope = String(args.target_scope || 'ALL').toUpperCase() === 'ORGANIZATION' ? 'ORGANIZATION' : 'ALL';
    const targetOrgId = targetScope === 'ORGANIZATION' ? (safeId(args.target_organization_id) || fail('TARGET_ORGANIZATION_REQUIRED')) : null;
    const requireValidation = args.require_validation ? 1 : 0;

    const meta = typeof ctx.resolveSharedSourceMetadata === 'function'
      ? await ctx.resolveSharedSourceMetadata(sourceOrgId, contentKind, sourceId)
      : null;
    if (!meta) fail('SOURCE_CONTENT_NOT_FOUND');

    const title = (typeof args.title === 'string' && args.title.trim()) ? args.title.trim().slice(0, 140) : meta.title;
    const description = (typeof args.description === 'string' && args.description.trim()) ? args.description.trim().slice(0, 300) : meta.description;
    const stamp = nowIso();
    const sharedId = crypto.randomUUID();
    await run(db, `INSERT INTO platform_shared_contents
      (id,source_organization_id,content_kind,source_id,module_key,title,description,target_scope,target_organization_id,require_validation,status,created_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,'ACTIVE',?,?,?)`, [
      sharedId, sourceOrgId, contentKind, sourceId, meta.module_key, title, description,
      targetScope, targetOrgId, requireValidation, actor.id, stamp, stamp
    ]);
    await ctx.audit(db, actor.id, actor.customerId, 'PLATFORM_SHARED_CONTENT', sharedId, 'PLATFORM_SHARED_CONTENT_CREATED', null, { contentKind, sourceId, targetScope, targetOrgId, requireValidation: Boolean(requireValidation), via: 'mcp' });
    return {
      shared_id: sharedId,
      title,
      content_kind: contentKind,
      target_scope: targetScope,
      target_organization_id: targetOrgId,
      require_validation: Boolean(requireValidation),
      read_only: true
    };
  }

  if (name === 'validate_shared_content_usage') {
    if (user.role !== 'SUPER_ADMIN') fail('SUPER_ADMIN_REQUIRED');
    if (args.confirm !== true) fail('CONFIRMATION_REQUIRED');
    const usageId = safeId(args.usage_id) || fail('INVALID_ID');
    const decision = String(args.decision || '').toUpperCase();
    if (!['APPROVE', 'REJECT'].includes(decision)) fail('INVALID_DECISION');
    const usage = await get(db, 'SELECT * FROM platform_shared_content_usages WHERE id=?', [usageId]);
    if (!usage) fail('USAGE_NOT_FOUND');
    if (usage.status !== 'PENDING_VALIDATION') fail('USAGE_ALREADY_VALIDATED');
    const shared = await get(db, "SELECT * FROM platform_shared_contents WHERE id=? AND status='ACTIVE'", [usage.shared_content_id]);
    if (!shared) fail('SHARED_CONTENT_NOT_FOUND');
    let attachedCount = 0;
    if (decision === 'APPROVE') {
      if (typeof ctx.attachSharedContentToPlaylist !== 'function') fail('SHARED_ATTACH_UNAVAILABLE');
      attachedCount = await ctx.attachSharedContentToPlaylist(shared, usage.organization_id, usage.playlist_id, usage.zone_id);
    }
    const nextStatus = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    const stamp = nowIso();
    await run(db, 'UPDATE platform_shared_content_usages SET status=?,validated_by=?,validated_at=?,updated_at=? WHERE id=?', [nextStatus, actor.id, stamp, stamp, usageId]);
    await ctx.audit(db, actor.id, actor.customerId, 'PLATFORM_SHARED_CONTENT', shared.id, decision === 'APPROVE' ? 'PLATFORM_SHARED_USAGE_APPROVED' : 'PLATFORM_SHARED_USAGE_REJECTED', null, { usageId, organizationId: usage.organization_id, playlistId: usage.playlist_id, attachedCount, via: 'mcp' });
    return { usage_id: usageId, status: nextStatus, attached_count: attachedCount };
  }

  if (name === 'list_ad_campaigns') {
    const cp = user?.commercialProfile || null;
    const statusFilter = typeof args.status === 'string' && args.status.trim() ? args.status.trim().toUpperCase() : null;
    const clauses = ['ac.organization_id=?'];
    const params = [orgId];
    if (statusFilter) { clauses.push('ac.status=?'); params.push(statusFilter); }
    if (cp) {
      const col = cp.profile_type === 'PARTNER' ? 'partner_profile_id' : 'advertiser_profile_id';
      clauses.push(`ac.${col}=?`);
      params.push(cp.id);
    }
    const rows = await all(db, `SELECT ac.id, ac.name, ac.status, ac.start_date, ac.end_date, ac.target_plays,
      COALESCE(ac.sov_percent,0) AS sov_percent, COALESCE(ac.insert_every_n,0) AS insert_every_n,
      ac.pop_share_enabled, ac.pop_share_token, adv.display_name AS advertiser_name,
      (SELECT COUNT(*) FROM playback_events pe WHERE pe.campaign_id=ac.id AND pe.organization_id=ac.organization_id) AS reported_plays,
      (SELECT COUNT(*) FROM ad_campaign_materials m WHERE m.campaign_id=ac.id AND m.status='PENDING_REVIEW') AS pending_materials,
      (SELECT COUNT(*) FROM ad_campaign_materials m WHERE m.campaign_id=ac.id AND m.status='APPROVED') AS approved_materials
      FROM ad_campaigns ac LEFT JOIN commercial_profiles adv ON adv.id=ac.advertiser_profile_id
      WHERE ${clauses.join(' AND ')} ORDER BY ac.updated_at DESC LIMIT 50`, params);
    return {
      organization_id: orgId,
      total: rows.length,
      campaigns: rows.map((r) => ({
        id: r.id, name: r.name, status: r.status, advertiser_name: r.advertiser_name || null,
        start_date: r.start_date || null, end_date: r.end_date || null,
        target_plays: Number(r.target_plays || 0), reported_plays: Number(r.reported_plays || 0),
        sov_percent: Number(r.sov_percent || 0), insert_every_n: Number(r.insert_every_n || 0),
        pending_materials: Number(r.pending_materials || 0), approved_materials: Number(r.approved_materials || 0),
        pop_share_url: r.pop_share_enabled && r.pop_share_token ? `/pop/${r.pop_share_token}` : null
      }))
    };
  }

  if (name === 'get_campaign_pop_report') {
    const campaignId = safeId(args.campaign_id) || fail('INVALID_ID');
    const camp = await get(db, 'SELECT * FROM ad_campaigns WHERE id=? AND organization_id=?', [campaignId, orgId]);
    if (!camp) fail('CAMPAIGN_NOT_FOUND');
    const cp = user?.commercialProfile || null;
    if (cp) {
      const col = cp.profile_type === 'PARTNER' ? 'partner_profile_id' : 'advertiser_profile_id';
      if (camp[col] !== cp.id) fail('CAMPAIGN_FORBIDDEN');
    }
    const commercial = require('./features/ecossistema-comercial')(ctx);
    const report = await commercial.buildCampaignPopReport(orgId, campaignId);
    if (!report) fail('CAMPAIGN_NOT_FOUND');
    return { report };
  }

  if (name === 'generate_campaign_pop_link') {
    if (args.confirm !== true) fail('CONFIRMATION_REQUIRED');
    if (user?.commercialProfile) fail('FORBIDDEN');
    const campaignId = safeId(args.campaign_id) || fail('INVALID_ID');
    const camp = await get(db, 'SELECT id FROM ad_campaigns WHERE id=? AND organization_id=?', [campaignId, orgId]);
    if (!camp) fail('CAMPAIGN_NOT_FOUND');
    const revoke = args.revoke === true;
    const stamp = nowIso();
    if (revoke) {
      await run(db, 'UPDATE ad_campaigns SET pop_share_token=NULL, pop_share_enabled=0, updated_at=? WHERE id=? AND organization_id=?', [stamp, campaignId, orgId]);
      await ctx.audit(db, actor.id, actor.customerId, 'ORGANIZATION', orgId, 'AD_CAMPAIGN_POP_LINK_REVOKED', null, { organizationId: orgId, campaignId, via: 'mcp' });
      return { campaign_id: campaignId, enabled: false, public_url: null };
    }
    const token = crypto.randomBytes(24).toString('hex');
    await run(db, 'UPDATE ad_campaigns SET pop_share_token=?, pop_share_enabled=1, updated_at=? WHERE id=? AND organization_id=?', [token, stamp, campaignId, orgId]);
    await ctx.audit(db, actor.id, actor.customerId, 'ORGANIZATION', orgId, 'AD_CAMPAIGN_POP_LINK_GENERATED', null, { organizationId: orgId, campaignId, via: 'mcp' });
    return { campaign_id: campaignId, enabled: true, token, public_url: `/pop/${token}`, api_url: `/api/public/pop/${token}` };
  }

  if (name === 'review_ad_material') {
    if (args.confirm !== true) fail('CONFIRMATION_REQUIRED');
    if (user?.commercialProfile) fail('FORBIDDEN');
    const campaignId = safeId(args.campaign_id) || fail('INVALID_ID');
    const materialId = safeId(args.material_id) || fail('INVALID_ID');
    const decision = String(args.decision || '').toUpperCase();
    if (!['APPROVED', 'CHANGES_REQUESTED', 'REJECTED'].includes(decision)) fail('INVALID_DECISION');
    const mat = await get(db, 'SELECT * FROM ad_campaign_materials WHERE id=? AND campaign_id=? AND organization_id=?', [materialId, campaignId, orgId]);
    if (!mat) fail('MATERIAL_NOT_FOUND');
    const stamp = nowIso();
    const note = typeof args.note === 'string' ? args.note.trim().slice(0, 300) : null;
    await run(db, 'UPDATE ad_campaign_materials SET status=?, reviewer_user_id=?, review_note=?, updated_at=? WHERE id=?', [decision, actor.id, note, stamp, materialId]);
    await ctx.audit(db, actor.id, actor.customerId, 'ORGANIZATION', orgId, 'AD_MATERIAL_REVIEWED', null, { organizationId: orgId, campaignId, materialId, decision, via: 'mcp' });
    return { campaign_id: campaignId, material_id: materialId, status: decision, note };
  }

  fail('UNKNOWN_TOOL');
}

module.exports = { definitions, execute, BUILTIN_FOOTER_PRESETS };

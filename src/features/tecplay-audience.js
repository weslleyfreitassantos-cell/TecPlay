// TecPlay Audience: fundação opcional de inteligência anônima de audiência (Privacy-by-Design).
// Zero reconhecimento facial, zero PII, zero gravação de vídeo no servidor; apenas métricas agregadas por janela temporal.
// Segue estritamente o contrato de src/features/*.js: não lê propriedades de ctx na criação e exporta apenas funções.
module.exports = function create(ctx) {
  const FORBIDDEN_PII_KEYS = new Set([
    'faceid', 'face_id', 'faceembedding', 'face_embedding', 'biometric', 'biometrics',
    'image', 'frame', 'photo', 'video', 'snapshot', 'personid', 'person_id',
    'visitorid', 'visitor_id', 'trackid', 'track_id', 'cpf', 'name', 'email', 'identity'
  ]);
  const SENSOR_TYPES = new Set(['ANDROID_CAMERA', 'EXTERNAL_USB', 'EDGE_BOX']);

  function containsForbiddenPiiKeys(payload) {
    if (!payload || typeof payload !== 'object') return false;
    for (const key of Object.keys(payload)) {
      if (FORBIDDEN_PII_KEYS.has(String(key).toLowerCase())) return true;
      const val = payload[key];
      if (val && typeof val === 'object' && !Array.isArray(val) && containsForbiddenPiiKeys(val)) return true;
    }
    return false;
  }

  function audienceMethodologyNotice() {
    return {
      privacy_mode: 'AGGREGATED_ANONYMOUS_ONLY',
      facial_recognition: false,
      video_recording_on_server: false,
      cross_venue_tracking: false,
      disclaimer: 'Métricas de presença, oportunidade de visualização (OTS) e atenção visual são estimativas agregadas produzidas localmente na borda. A orientação de cabeça ou olhar não comprova compreensão ou visualização absoluta. Homologação comercial requer hardware autorizado, calibração local e conformidade LGPD no estabelecimento.'
    };
  }

  async function listAudienceSensorConfigs(req, res, orgId) {
    if (req.session.user?.commercialProfile) return ctx.fail(res, 403, 'AUDIENCE_FORBIDDEN', 'Sensores são visíveis apenas para a equipe da empresa.');
    const terminals = await ctx.all(ctx.db, `SELECT t.id AS terminal_id, t.name AS terminal_name, t.location_label, t.status AS terminal_status,
      COALESCE(ascfg.enabled, 0) AS enabled, COALESCE(ascfg.privacy_notice_ack, 0) AS privacy_notice_ack,
      COALESCE(ascfg.sensor_type, 'EDGE_BOX') AS sensor_type, COALESCE(ascfg.retention_days, 30) AS retention_days, ascfg.updated_at
      FROM terminals t
      LEFT JOIN audience_sensor_configs ascfg ON ascfg.terminal_id=t.id AND ascfg.organization_id=t.organization_id
      WHERE t.organization_id=? AND t.status IN ('ACTIVE','SUSPENDED')
      ORDER BY t.name COLLATE NOCASE`, [orgId]);
    return ctx.ok(res, {
      methodology: audienceMethodologyNotice(),
      sensors: terminals.map((row) => ({
        ...row,
        enabled: Number(row.enabled) === 1,
        privacy_notice_ack: Number(row.privacy_notice_ack) === 1
      }))
    });
  }

  async function saveAudienceSensorConfig(req, res, orgId, terminalId) {
    const user = req.session.user;
    if (user.commercialProfile) return ctx.fail(res, 403, 'AUDIENCE_CONFIG_FORBIDDEN', 'Somente administradores podem configurar sensores de audiência.');
    const terminal = await ctx.get(ctx.db, 'SELECT id, name FROM terminals WHERE id=? AND organization_id=?', [terminalId, orgId]);
    if (!terminal) return ctx.fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada nesta empresa.');

    const enabled = Boolean(req.body?.enabled);
    const privacyAck = Boolean(req.body?.privacyNoticeAck ?? req.body?.privacy_notice_ack);
    if (enabled && !privacyAck) {
      return ctx.fail(res, 400, 'PRIVACY_NOTICE_REQUIRED', 'Confirme a ciência de privacidade (sem reconhecimento facial / aviso no local) antes de ativar o sensor.');
    }
    const sensorType = SENSOR_TYPES.has(ctx.clean(req.body?.sensorType || req.body?.sensor_type, 30).toUpperCase())
      ? ctx.clean(req.body?.sensorType || req.body?.sensor_type, 30).toUpperCase()
      : 'EDGE_BOX';
    const retentionDays = Math.max(1, Math.min(365, Math.round(Number(req.body?.retentionDays ?? req.body?.retention_days ?? 30) || 30)));
    const stamp = ctx.nowIso();

    await ctx.run(
      ctx.db,
      `INSERT INTO audience_sensor_configs(terminal_id,organization_id,enabled,privacy_notice_ack,sensor_type,retention_days,updated_by,updated_at)
       VALUES(?,?,?,?,?,?,?,?)
       ON CONFLICT(terminal_id) DO UPDATE SET enabled=excluded.enabled, privacy_notice_ack=excluded.privacy_notice_ack, sensor_type=excluded.sensor_type, retention_days=excluded.retention_days, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
      [terminalId, orgId, enabled ? 1 : 0, privacyAck ? 1 : 0, sensorType, retentionDays, user.id, stamp]
    );
    await ctx.audit(ctx.db, user.id, user.customerId, 'TERMINAL', terminalId, enabled ? 'AUDIENCE_SENSOR_ENABLED' : 'AUDIENCE_SENSOR_DISABLED', null, {
      organizationId: orgId, sensorType, retentionDays
    });
    return ctx.ok(res, {
      sensor: { terminal_id: terminalId, terminal_name: terminal.name, enabled, privacy_notice_ack: privacyAck, sensor_type: sensorType, retention_days: retentionDays, updated_at: stamp }
    });
  }

  async function ingestPlayerAudienceMetrics(req, res) {
    if (containsForbiddenPiiKeys(req.body)) {
      return ctx.fail(res, 400, 'PRIVACY_PII_REJECTED', 'Dados biométricos, imagens ou identificadores pessoais são estritamente proibidos no TecPlay Audience.');
    }
    const deviceUuid = ctx.clean(req.body?.deviceUuid, 100);
    const terminal = await ctx.get(ctx.db, `SELECT d.device_uuid, t.id AS terminal_id, t.organization_id
      FROM devices d JOIN terminals t ON t.id=d.terminal_id
      WHERE d.device_uuid=? AND d.status='AUTHORIZED' AND t.status='ACTIVE'`, [deviceUuid]);
    if (!terminal) return ctx.fail(res, 403, 'PLAYER_NOT_AUTHORIZED', 'Dispositivo não autorizado.');

    const sensor = await ctx.get(ctx.db, 'SELECT enabled FROM audience_sensor_configs WHERE terminal_id=? AND organization_id=?', [terminal.terminal_id, terminal.organization_id]);
    if (!sensor || Number(sensor.enabled) !== 1) {
      return ctx.fail(res, 403, 'AUDIENCE_SENSOR_DISABLED', 'O módulo TecPlay Audience está desativado para esta tela.');
    }

    const bucketStart = req.body.bucketStart || req.body.bucket_start;
    const bucketEnd = req.body.bucketEnd || req.body.bucket_end;
    const sDate = new Date(bucketStart), eDate = new Date(bucketEnd);
    if (Number.isNaN(sDate.getTime()) || Number.isNaN(eDate.getTime()) || eDate.getTime() <= sDate.getTime()) {
      return ctx.fail(res, 400, 'AUDIENCE_BUCKET_INVALID', 'Janela temporal inválida.');
    }
    const presence = Math.max(0, Math.round(Number(req.body.presenceCount ?? req.body.presence_count ?? 0) || 0));
    const ots = Math.max(0, Math.round(Number(req.body.otsCount ?? req.body.ots_count ?? presence) || 0));
    const attention = Math.max(0, Math.min(ots || presence, Math.round(Number(req.body.estimatedAttentionCount ?? req.body.estimated_attention_count ?? 0) || 0)));
    const avgSec = Math.max(0, Math.min(3600, Number(req.body.avgAttentionSeconds ?? req.body.avg_attention_seconds ?? 0) || 0));
    const plays = Math.max(0, Math.round(Number(req.body.playsInBucket ?? req.body.plays_in_bucket ?? 0) || 0));
    const campaignId = ctx.clean(req.body.campaignId || req.body.campaign_id, 100) || null;
    const mediaAssetId = ctx.clean(req.body.mediaAssetId || req.body.media_asset_id, 100) || null;
    const metricId = ctx.id();
    const stamp = ctx.nowIso();

    await ctx.run(
      ctx.db,
      `INSERT INTO audience_metrics_aggregated(id,organization_id,terminal_id,device_uuid,campaign_id,media_asset_id,bucket_start,bucket_end,presence_count,ots_count,estimated_attention_count,avg_attention_seconds,plays_in_bucket,is_synthetic,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,0,?)`,
      [metricId, terminal.organization_id, terminal.terminal_id, deviceUuid, campaignId, mediaAssetId, sDate.toISOString(), eDate.toISOString(), presence, ots, attention, avgSec, plays, stamp]
    );
    return ctx.ok(res, { id: metricId, accepted: true });
  }

  async function simulateAudienceMetrics(req, res, orgId) {
    const user = req.session.user;
    if (user.commercialProfile) return ctx.fail(res, 403, 'AUDIENCE_SIM_FORBIDDEN', 'Somente gestores podem gerar simulação sintética.');
    const terminals = await ctx.all(ctx.db, "SELECT id FROM terminals WHERE organization_id=? AND status='ACTIVE' ORDER BY created_at LIMIT 5", [orgId]);
    if (!terminals.length) return ctx.fail(res, 400, 'NO_ACTIVE_TERMINALS', 'Cadastre ao menos uma tela ativa para simular telemetria sintética de audiência.');
    const campaigns = await ctx.all(ctx.db, "SELECT id FROM ad_campaigns WHERE organization_id=? AND status IN ('ACTIVE','SCHEDULED','COMPLETED') LIMIT 3", [orgId]);
    const days = Math.max(1, Math.min(14, Math.round(Number(req.body?.days || 7) || 7)));
    const stamp = ctx.nowIso();
    let inserted = 0;

    await ctx.withTransaction(ctx.db, async () => {
      // Laboratório sintético: só grava métricas marcadas como sintéticas. Nunca liga sensor nem registra ciência de
      // privacidade; o opt-in de cada tela é uma ação explícita do administrador.
      for (let d = 0; d < days; d++) {
        for (const hour of [9, 12, 15, 18]) {
          const baseDate = new Date(Date.now() - d * 86400_000);
          baseDate.setUTCHours(hour + 3, 0, 0, 0); // America/Sao_Paulo UTC-3
          const bucketStart = baseDate.toISOString();
          const bucketEnd = new Date(baseDate.getTime() + 3600_000).toISOString();
          for (let ti = 0; ti < terminals.length; ti++) {
            const presence = 18 + ((d * 7 + hour * 3 + ti * 11) % 35);
            const ots = Math.round(presence * 0.85);
            const attention = Math.round(ots * (0.42 + ((hour % 5) * 0.05)));
            const avgSec = Math.round((3.4 + ((d + ti) % 4) * 0.9) * 10) / 10;
            const plays = 8 + ((d + ti) % 6);
            const campId = campaigns.length ? campaigns[(d + ti) % campaigns.length].id : null;
            await ctx.run(
              ctx.db,
              `INSERT INTO audience_metrics_aggregated(id,organization_id,terminal_id,device_uuid,campaign_id,media_asset_id,bucket_start,bucket_end,presence_count,ots_count,estimated_attention_count,avg_attention_seconds,plays_in_bucket,is_synthetic,created_at)
               VALUES(?,?,?,NULL,?,NULL,?,?,?,?,?,?,?,1,?)`,
              [ctx.id(), orgId, terminals[ti].id, campId, bucketStart, bucketEnd, presence, ots, attention, avgSec, plays, stamp]
            );
            inserted += 1;
          }
        }
      }
    });
    return ctx.ok(res, { simulated: true, is_synthetic: true, buckets_created: inserted });
  }

  async function audienceSummaryForOrganization(orgId, query = {}, user = null) {
    const clauses = ['am.organization_id=?'];
    const params = [orgId];
    const from = ctx.reportBoundary(query.from);
    const to = ctx.reportBoundary(query.to, true);
    if (from) { clauses.push('am.bucket_start>=?'); params.push(from); }
    if (to) { clauses.push('am.bucket_end<=?'); params.push(to); }
    const terminalId = ctx.clean(query.terminalId, 100);
    if (terminalId) { clauses.push('am.terminal_id=?'); params.push(terminalId); }
    const campaignId = ctx.clean(query.campaignId, 100);
    if (campaignId) { clauses.push('am.campaign_id=?'); params.push(campaignId); }
    const dataMode = ctx.clean(query.dataMode, 20).toLowerCase();
    if (dataMode === 'real') { clauses.push('am.is_synthetic=0'); }
    else if (dataMode === 'synthetic') { clauses.push('am.is_synthetic=1'); }

    if (user?.commercialProfile?.profileType === 'ADVERTISER') {
      clauses.push('am.campaign_id IN (SELECT id FROM ad_campaigns WHERE organization_id=? AND advertiser_profile_id=?)');
      params.push(orgId, user.commercialProfile.id);
    } else if (user?.commercialProfile?.profileType === 'PARTNER') {
      const scopedScreens = Array.isArray(user.commercialProfile.scopeTerminalIds) ? user.commercialProfile.scopeTerminalIds : [];
      clauses.push(`am.terminal_id IN (${scopedScreens.map(() => '?').join(',')})`);
      params.push(...scopedScreens);
    }

    const where = clauses.join(' AND ');
    const agg = await ctx.get(ctx.db, `SELECT
      COUNT(*) AS buckets,
      COALESCE(SUM(am.presence_count), 0) AS total_presence,
      COALESCE(SUM(am.ots_count), 0) AS total_ots,
      COALESCE(SUM(am.estimated_attention_count), 0) AS total_estimated_attention,
      COALESCE(AVG(am.avg_attention_seconds), 0) AS avg_attention_seconds,
      COALESCE(SUM(am.plays_in_bucket), 0) AS total_plays_in_buckets,
      COALESCE(SUM(am.is_synthetic), 0) AS synthetic_buckets
      FROM audience_metrics_aggregated am WHERE ${where}`, params);

    const byTerminal = await ctx.all(ctx.db, `SELECT am.terminal_id, t.name AS terminal_name, t.location_label,
      COALESCE(SUM(am.presence_count), 0) AS presence_count,
      COALESCE(SUM(am.ots_count), 0) AS ots_count,
      COALESCE(SUM(am.estimated_attention_count), 0) AS estimated_attention_count,
      ROUND(COALESCE(AVG(am.avg_attention_seconds), 0), 1) AS avg_attention_seconds,
      COALESCE(SUM(am.plays_in_bucket), 0) AS plays_in_bucket
      FROM audience_metrics_aggregated am JOIN terminals t ON t.id=am.terminal_id
      WHERE ${where} GROUP BY am.terminal_id, t.name, t.location_label ORDER BY estimated_attention_count DESC`, params);

    const byCampaign = await ctx.all(ctx.db, `SELECT am.campaign_id, COALESCE(ac.name, 'Sem campanha vinculada') AS campaign_name,
      COALESCE(SUM(am.presence_count), 0) AS presence_count,
      COALESCE(SUM(am.ots_count), 0) AS ots_count,
      COALESCE(SUM(am.estimated_attention_count), 0) AS estimated_attention_count,
      ROUND(COALESCE(AVG(am.avg_attention_seconds), 0), 1) AS avg_attention_seconds,
      COALESCE(SUM(am.plays_in_bucket), 0) AS plays_in_bucket
      FROM audience_metrics_aggregated am LEFT JOIN ad_campaigns ac ON ac.id=am.campaign_id
      WHERE ${where} GROUP BY am.campaign_id, COALESCE(ac.name, 'Sem campanha vinculada') ORDER BY estimated_attention_count DESC`, params);

    const rawBuckets = await ctx.all(ctx.db, `SELECT am.bucket_start, am.presence_count, am.ots_count, am.estimated_attention_count FROM audience_metrics_aggregated am WHERE ${where}`, params);
    const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' });
    const byHourMap = new Map();
    for (const b of rawBuckets) {
      const dt = new Date(b.bucket_start);
      if (Number.isNaN(dt.getTime())) continue;
      const hr = Number(hourFmt.format(dt));
      const cur = byHourMap.get(hr) || { hour: hr, presence_count: 0, ots_count: 0, estimated_attention_count: 0 };
      cur.presence_count += Number(b.presence_count || 0);
      cur.ots_count += Number(b.ots_count || 0);
      cur.estimated_attention_count += Number(b.estimated_attention_count || 0);
      byHourMap.set(hr, cur);
    }
    const byHour = [...byHourMap.values()].sort((a, b) => a.hour - b.hour);

    // Anunciante não vê sensores; credenciado, só os das telas dele.
    const external = user?.commercialProfile || null;
    const visibleSensors = external?.profileType === 'PARTNER' ? new Set(external.scopeTerminalIds || []) : new Set();
    const allSensorRows = await ctx.all(ctx.db, `SELECT t.id AS terminal_id, t.name AS terminal_name,
      COALESCE(s.enabled, 0) AS enabled, COALESCE(s.sensor_type, 'NONE') AS sensor_type,
      (SELECT MAX(am2.bucket_end) FROM audience_metrics_aggregated am2 WHERE am2.organization_id=t.organization_id AND am2.terminal_id=t.id) AS last_bucket_at,
      (SELECT MAX(am3.bucket_end) FROM audience_metrics_aggregated am3 WHERE am3.organization_id=t.organization_id AND am3.terminal_id=t.id AND am3.is_synthetic=0) AS last_real_bucket_at
      FROM terminals t LEFT JOIN audience_sensor_configs s ON s.terminal_id=t.id
      WHERE t.organization_id=? ORDER BY t.name ASC`, [orgId]);
    const sensorRows = external ? allSensorRows.filter((row) => visibleSensors.has(row.terminal_id)) : allSensorRows;
    const nowMs = Date.now();
    const sensorHealthItems = sensorRows.map((sr) => {
      const enabled = Boolean(sr.enabled);
      const lastMs = sr.last_bucket_at ? Date.parse(sr.last_bucket_at) : NaN;
      const inactiveOver24h = enabled && (!Number.isFinite(lastMs) || (nowMs - lastMs) > 86400_000);
      return {
        terminal_id: sr.terminal_id,
        terminal_name: sr.terminal_name,
        enabled,
        sensor_type: sr.sensor_type,
        last_bucket_at: sr.last_bucket_at || null,
        last_real_bucket_at: sr.last_real_bucket_at || null,
        inactive_over_24h: inactiveOver24h
      };
    });

    const pbClauses = ['organization_id=?'];
    const pbParams = [orgId];
    if (from) { pbClauses.push('played_at>=?'); pbParams.push(from); }
    if (to) { pbClauses.push('played_at<=?'); pbParams.push(to); }
    if (terminalId) { pbClauses.push('terminal_id=?'); pbParams.push(terminalId); }
    if (external?.profileType === 'ADVERTISER') {
      pbClauses.push('campaign_id IN (SELECT id FROM ad_campaigns WHERE organization_id=? AND advertiser_profile_id=?)');
      pbParams.push(orgId, external.id);
    } else if (external) {
      pbClauses.push(`terminal_id IN (${[...visibleSensors].map(() => '?').join(',')})`);
      pbParams.push(...visibleSensors);
    }
    const pbRow = await ctx.get(ctx.db, `SELECT COUNT(*) AS cnt FROM playback_events WHERE ${pbClauses.join(' AND ')}`, pbParams);
    const reportedPlaybackEvents = Number(pbRow?.cnt || 0);

    const totalPlays = Number(agg?.total_plays_in_buckets || 0);
    const totalAttention = Number(agg?.total_estimated_attention || 0);
    const totalOts = Number(agg?.total_ots || 0);
    const buckets = Number(agg?.buckets || 0);
    const syntheticBuckets = Number(agg?.synthetic_buckets || 0);
    return {
      methodology: audienceMethodologyNotice(),
      contains_synthetic_data: syntheticBuckets > 0,
      all_synthetic: buckets > 0 && syntheticBuckets === buckets,
      summary: {
        buckets,
        total_presence: Number(agg?.total_presence || 0),
        total_ots: totalOts,
        total_estimated_attention: totalAttention,
        avg_attention_seconds: Math.round(Number(agg?.avg_attention_seconds || 0) * 10) / 10,
        attention_rate_pct: totalOts > 0 ? Math.round((totalAttention / totalOts) * 1000) / 10 : 0,
        attention_per_play: totalPlays > 0 ? Math.round((totalAttention / totalPlays) * 100) / 100 : 0
      },
      sensor_health: {
        enabled_count: sensorHealthItems.filter((x) => x.enabled).length,
        inactive_over_24h_count: sensorHealthItems.filter((x) => x.inactive_over_24h).length,
        sensors: sensorHealthItems
      },
      playback_correlation: {
        reported_playback_events: reportedPlaybackEvents,
        plays_in_audience_buckets: totalPlays,
        coverage_ratio_pct: reportedPlaybackEvents > 0 ? Math.min(100, Math.round((totalPlays / reportedPlaybackEvents) * 1000) / 10) : 0
      },
      by_terminal: byTerminal,
      by_campaign: byCampaign,
      by_hour: byHour
    };
  }

  return {
    listAudienceSensorConfigs,
    saveAudienceSensorConfig,
    ingestPlayerAudienceMetrics,
    simulateAudienceMetrics,
    audienceSummaryForOrganization
  };
};

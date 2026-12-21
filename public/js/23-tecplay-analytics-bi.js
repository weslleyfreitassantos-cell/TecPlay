/* TecPlay Analytics — Plataforma Integrada de Business Intelligence */
localizedText("Inteligência (BI)", "Intelligence (BI)", "Inteligencia (BI)");
localizedText("TecPlay Analytics — Business Intelligence", "TecPlay Analytics — Business Intelligence", "TecPlay Analytics — Business Intelligence");
localizedText("Painel analítico interativo com seleção cruzada, comparação de períodos e visualizações salváveis.", "Interactive analytics workspace with cross-filtering, period comparison, and saved views.", "Panel analítico interactivo con filtrado cruzado, comparación de períodos y vistas guardadas.");
localizedText("vs. período anterior", "vs. previous period", "vs. período anterior");
localizedText("Disponibilidade da frota", "Fleet availability", "Disponibilidad de la flota");
localizedText("Utilização de licenças", "License utilization", "Uso de licencias");
localizedText("Mapa de calor (Dia × Horário · Brasília)", "Heatmap (Day × Hour · Brasília)", "Mapa de calor (Día × Hora · Brasília)");
localizedText("Clique em uma tela ou campanha para filtrar os demais painéis.", "Click a screen or campaign to cross-filter the other widgets.", "Haga clic en una pantalla o campaña para filtrar los demás paneles.");
localizedText("Ranking de telas", "Top screens", "Ranking de pantallas");
localizedText("Desempenho por região", "Performance by region", "Desempeño por región");
localizedText("Detalhamento das exibições", "Playback drill-down", "Detalle de reproducciones");
localizedText("Salvar visualização", "Save view", "Guardar vista");
localizedText("Visualizações salvas", "Saved views", "Vistas guardadas");
localizedText("Visualização salva.", "View saved.", "Vista guardada.");
localizedText("Configurar widgets", "Customize widgets", "Personalizar widgets");
localizedText("Faixa horária", "Hour range", "Franja horaria");
localizedText("TecPlay Filas (Planejado)", "TecPlay Queues (Planned)", "TecPlay Filas (Planificado)");
localizedText("Filtro cruzado ativo", "Active cross-filter", "Filtro cruzado activo");
localizedText("Executivo", "Executive", "Ejecutivo");
localizedText("Operações", "Operations", "Operaciones");
localizedText("Comercial / Ads", "Commercial / Ads", "Comercial / Ads");
localizedText("Glossário de métricas", "Metrics glossary", "Glosario de métricas");
localizedText("Exportar CSV (filtro)", "Export CSV (filtered)", "Exportar CSV (filtrado)");
localizedText("Fonte de dados", "Data source", "Fuente de datos");
localizedText("Fórmula", "Formula", "Fórmula");
localizedText("Ressalva metodológica", "Methodology note", "Nota metodológica");
localizedText("Fuso", "Timezone", "Zona horaria");
localizedText("Presença", "Presence", "Presencia");
localizedText("Atenção estimada", "Estimated attention", "Atención estimada");
localizedText("Tempo médio", "Avg. time", "Tiempo promedio");
localizedText("Frequência", "Refresh", "Frecuencia");
localizedText("Mover para cima", "Move up", "Subir");
localizedText("Mover para baixo", "Move down", "Bajar");
localizedText("Atendimento — TecPlay Filas", "Service — TecPlay Queues", "Atención — TecPlay Filas");
localizedText("Abrir TecPlay Filas", "Open TecPlay Queues", "Abrir TecPlay Filas");
localizedText("Abrir campanhas", "Open campaigns", "Abrir campañas");
localizedText("Abrir telas", "Open screens", "Abrir pantallas");
localizedText("Atendimento (Filas)", "Queues (Service)", "Atención (Filas)");

let biLastMetricDefinitions = [];
let biUiEpoch = -1;
const BI_DEFAULT_ORDER = ['daily', 'heatmap', 'campaigns', 'rankings', 'regions', 'audience', 'queues'];
let biUiState = {
  preset: 'executive',
  from: '',
  to: '',
  advertiserId: '',
  campaignId: '',
  terminalId: '',
  hourFrom: '',
  hourTo: '',
  widgetOrder: [...BI_DEFAULT_ORDER],
  widgets: { daily: true, heatmap: true, campaigns: true, rankings: true, regions: true, audience: true, queues: true, drilldown: true }
};

const BI_AREA_PRESETS = {
  executive: { daily: true, heatmap: true, campaigns: true, rankings: true, regions: true, audience: true, queues: true, drilldown: true },
  operations: { daily: true, heatmap: true, campaigns: false, rankings: true, regions: true, audience: false, queues: true, drilldown: true },
  commercial: { daily: true, heatmap: false, campaigns: true, rankings: true, regions: true, audience: true, queues: false, drilldown: true }
};

function syncBiUiEpoch() {
  if (biUiEpoch !== accountViewEpoch) {
    biUiEpoch = accountViewEpoch;
    biUiState = {
      preset: 'executive', from: '', to: '', advertiserId: '', campaignId: '', terminalId: '', hourFrom: '', hourTo: '',
      widgetOrder: [...BI_DEFAULT_ORDER],
      widgets: { ...BI_AREA_PRESETS.executive }
    };
  }
}

function biHeatmapSvg(matrix) {
  const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  let max = 1;
  for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) if ((matrix?.[d]?.[h] || 0) > max) max = matrix[d][h];
  const cellW = 24, cellH = 22, left = 44, top = 22;
  const width = left + 24 * cellW + 10;
  const height = top + 7 * cellH + 10;
  let cells = '';
  for (let h = 0; h < 24; h += 2) {
    cells += `<text x="${left + h * cellW + cellW / 2}" y="14" text-anchor="middle" fill="currentColor" opacity="0.7" font-size="10">${String(h).padStart(2, '0')}h</text>`;
  }
  for (let d = 0; d < 7; d++) {
    cells += `<text x="6" y="${top + d * cellH + 15}" fill="currentColor" opacity="0.8" font-size="11">${days[d]}</text>`;
    for (let h = 0; h < 24; h++) {
      const val = Number(matrix?.[d]?.[h] || 0);
      const alpha = val > 0 ? (0.18 + (val / max) * 0.82).toFixed(2) : '0.06';
      cells += `<rect x="${left + h * cellW}" y="${top + d * cellH}" width="${cellW - 3}" height="${cellH - 3}" rx="4" fill="#2B6FD6" fill-opacity="${alpha}"><title>${days[d]} ${String(h).padStart(2, '0')}h: ${val}</title></rect>`;
    }
  }
  return `<svg viewBox="0 0 ${width} ${height}" width="100%" style="max-width:100%;display:block;" role="img" aria-label="Heatmap">${cells}</svg>`;
}

async function loadBiAnalyticsView() {
  syncBiUiEpoch();
  const t = (text) => escapeHtml(translateText(text));
  const role = commercialRoleKind();
  const isAdv = role === 'ADVERTISER';
  const endpoint = state.user?.role === 'SUPER_ADMIN' && !state.organizationId && !state.platformAdminOrganizationId
    ? '/api/admin/analytics/bi'
    : '/api/org/analytics/bi';

  const [data, viewsRes] = await Promise.all([
    request(commercialApiUrl(endpoint, {
      from: biUiState.from,
      to: biUiState.to,
      advertiserId: biUiState.advertiserId,
      campaignId: biUiState.campaignId,
      terminalId: biUiState.terminalId,
      hourFrom: biUiState.hourFrom,
      hourTo: biUiState.hourTo
    })),
    request(commercialApiUrl('/api/org/bi/saved-views', { kind: 'DASHBOARD' })).catch(() => ({ views: [] }))
  ]);

  if (!biUiState.from) biUiState.from = data.period?.from || '';
  if (!biUiState.to) biUiState.to = data.period?.to || '';
  biLastMetricDefinitions = Array.isArray(data.metric_definitions) ? data.metric_definitions : [];

  const k = data.kpis || {};
  const deltaBadge = (val, hasPrevious = true) => !hasPrevious ? `<span class="bi-delta">${t('sem período anterior para comparar')}</span>` : `<span class="bi-delta ${val >= 0 ? 'is-up' : 'is-down'}">${val >= 0 ? '+' : ''}${val}% ${t('vs. período anterior')}</span>`;
  const savedViews = viewsRes.views || [];

  const daily = data.daily_series || [];
  const maxDay = Math.max(1, ...daily.map((d) => Number(d.plays || 0)));
  const labelEvery = Math.max(1, Math.ceil(daily.length / 10));
  const dailyBars = daily.length
    ? `<div class="rpt-chart-area"><div class="rpt-columns" role="img" aria-label="${escapeHtml(translateText('Exibições por dia (Brasília)'))}" style="--cols:${daily.length}">${daily.map((d, i) => {
      const plays = Number(d.plays || 0);
      const day = formatDay(d.day);
      const pct = Math.max(plays ? 4 : 0, Math.round((plays / maxDay) * 100));
      return `<div class="rpt-col" title="${escapeHtml(day)}: ${plays.toLocaleString()}"><span class="rpt-col-val">${daily.length <= 18 ? plays.toLocaleString() : ''}</span><span class="rpt-col-bar-wrap"><span class="rpt-col-bar" style="height:${pct}%"></span></span><span class="rpt-col-lbl">${i % labelEvery === 0 || i === daily.length - 1 ? escapeHtml(day.split('/').slice(0, 2).join('/')) : ''}</span></div>`;
    }).join('')}</div></div>`
    : '';

  const regions = data.rankings?.regions || [];
  const maxRegion = Math.max(1, ...regions.map((r) => Number(r.plays || 0)));
  const regionRows = regions.map((r) => {
    const plays = Number(r.plays || 0);
    const pct = Math.max(4, Math.round((plays / maxRegion) * 100));
    return `<tr><td><strong>${escapeHtml(r.region)}</strong></td><td class="rpt-num">${Number(r.screen_count || 0)}</td><td><div class="rpt-bar-cell"><strong>${plays.toLocaleString()}</strong><span class="rpt-bar-track"><i style="width:${pct}%"></i></span></div></td></tr>`;
  }).join('');

  const campBars = (data.rankings?.campaigns || []).map((c) => {
    const pct = c.attainment_pct != null ? Math.min(100, c.attainment_pct) : 0;
    const selected = biUiState.campaignId === c.id;
    return `<button type="button" class="bi-cross-row ${selected ? 'is-selected' : ''}" data-bi-cross-campaign="${escapeHtml(c.id)}">
      <div class="bi-cross-head"><strong>${escapeHtml(c.name)}</strong><span>${Number(c.reported_plays || 0).toLocaleString()} / ${Number(c.target_plays || 0).toLocaleString()}</span></div>
      <div class="comm-progress-track"><div class="comm-progress-fill" style="width:${pct}%"></div></div>
    </button>`;
  }).join('');

  const termBars = (data.rankings?.terminals || []).map((tr) => {
    const selected = biUiState.terminalId === tr.terminal_id;
    return `<button type="button" class="bi-cross-row ${selected ? 'is-selected' : ''}" data-bi-cross-terminal="${escapeHtml(tr.terminal_id)}">
      <div class="bi-cross-head"><strong>${escapeHtml(tr.name)}</strong><span>${Number(tr.plays || 0).toLocaleString()} ${t('Exibições')}</span></div>
    </button>`;
  }).join('');

  const contentList = (data.rankings?.contents || []).slice(0, 10);
  const maxContentPlays = Math.max(1, ...contentList.map((c) => Number(c.plays || 0)));
  const contentRows = contentList.map((c) => {
    const plays = Number(c.plays || 0);
    const pct = Math.max(4, Math.round((plays / maxContentPlays) * 100));
    return `<tr><td class="report-file-cell"><strong>${escapeHtml(c.name)}</strong></td><td><div class="rpt-bar-cell"><strong>${plays.toLocaleString()}</strong><span class="rpt-bar-track"><i style="width:${pct}%"></i></span></div></td><td class="rpt-num">${escapeHtml(formatReportDuration(c.duration_seconds))}</td></tr>`;
  }).join('');
  const drillRows = (data.drilldown_events || []).map((e) => `<tr><td class="report-time-cell rpt-num">${escapeHtml((() => { const ts = String(reportLocalTimestamp(e.played_at) || ''); return /^\d{4}-\d{2}-\d{2}/.test(ts) ? `${formatDay(ts)} ${ts.slice(11, 16)}` : ts; })())}</td><td class="report-file-cell"><strong>${escapeHtml(e.original_filename)}</strong></td><td>${escapeHtml(e.terminal_name)}</td><td>${escapeHtml(e.playlist_name || '—')}</td></tr>`);

  const activeCrossChips = [
    biUiState.terminalId ? `<button type="button" class="ops-mini-badge is-active" data-bi-clear-key="terminalId">Tela ×</button>` : '',
    biUiState.campaignId ? `<button type="button" class="ops-mini-badge is-active" data-bi-clear-key="campaignId">Campanha ×</button>` : '',
    biUiState.advertiserId ? `<button type="button" class="ops-mini-badge is-active" data-bi-clear-key="advertiserId">Anunciante ×</button>` : ''
  ].filter(Boolean).join(' ');

  const presetButtons = [['executive', 'Executivo'], ...(!isAdv ? [['operations', 'Operações']] : []), ['commercial', 'Comercial / Ads']]
    .map(([key, lbl]) => `<button type="button" class="rpt-pill${biUiState.preset === key ? ' is-active' : ''}" data-bi-preset="${key}" aria-pressed="${biUiState.preset === key}">${t(lbl)}</button>`).join('');

  return `<div class="rpt-page bi-report-page">
    <div class="view-header">
      <div><h2>${t('TecPlay Analytics — Business Intelligence')}</h2><p>${t('Painel analítico interativo com seleção cruzada, comparação de períodos e visualizações salváveis.')}</p></div>
      <div class="actions">
        <button type="button" class="btn btn-ghost" data-bi-glossary>${icon('eye')}${t('Glossário de métricas')}</button>
        <button type="button" class="btn btn-ghost" data-bi-export-csv>${icon('download')}${t('Exportar CSV (filtro)')}</button>
        <button type="button" class="btn btn-ghost" data-bi-customize-widgets>${icon('personalization')}${t('Configurar widgets')}</button>
        <button type="button" class="btn btn-secondary" data-bi-save-view>${icon('save')}${t('Salvar visualização')}</button>
      </div>
    </div>
    <section class="panel rpt-filterbar bi-filter-panel">
      <div class="rpt-filterbar-top">
        <div class="rpt-pills" role="group">${presetButtons}</div>
        <div class="rpt-date-range">
          <label class="rpt-field rpt-field-inline"><span>${t('De')}</span><input type="date" data-bi-filter="from" value="${escapeHtml(biUiState.from)}"></label>
          <label class="rpt-field rpt-field-inline"><span>${t('Até')}</span><input type="date" data-bi-filter="to" value="${escapeHtml(biUiState.to)}"></label>
          <label class="rpt-field rpt-field-hours"><span>${t('Faixa horária')} (h)</span><div class="bi-hour-pair"><input type="number" min="0" max="23" placeholder="0" data-bi-filter="hourFrom" value="${escapeHtml(biUiState.hourFrom)}"><input type="number" min="0" max="23" placeholder="23" data-bi-filter="hourTo" value="${escapeHtml(biUiState.hourTo)}"></div></label>
          <button type="button" class="btn btn-primary" data-bi-apply>${icon('refresh')}${t('Aplicar período')}</button>
        </div>
      </div>
      <div class="rpt-filterbar-bottom">
        ${!isAdv ? `<label class="rpt-field"><span>${t('Anunciante')}</span><select data-bi-filter="advertiserId"><option value="">${t('Todos')}</option>${(data.filter_options?.advertisers || []).map((a) => `<option value="${escapeHtml(a.id)}" ${biUiState.advertiserId === a.id ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('')}</select></label>` : ''}
        <label class="rpt-field"><span>${t('Campanhas publicitárias')}</span><select data-bi-filter="campaignId"><option value="">${t('Todos')}</option>${(data.filter_options?.campaigns || []).map((c) => `<option value="${escapeHtml(c.id)}" ${biUiState.campaignId === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}</select></label>
        <label class="rpt-field"><span>${t('Tela')}</span><select data-bi-filter="terminalId"><option value="">${t('Todos')}</option>${(data.filter_options?.terminals || []).map((tr) => `<option value="${escapeHtml(tr.id)}" ${biUiState.terminalId === tr.id ? 'selected' : ''}>${escapeHtml(tr.name)}</option>`).join('')}</select></label>
        <button type="button" class="btn btn-ghost rpt-clear-btn" data-bi-reset>${t('Limpar filtros')}</button>
      </div>
      ${savedViews.length ? `<div class="bi-saved-strip"><strong>${t('Visualizações salvas')}:</strong>${savedViews.map((v) => `<span class="bi-saved-chip"><button type="button" data-bi-load-view="${escapeHtml(v.id)}" data-bi-view-cfg="${escapeHtml(JSON.stringify(v.config))}">${escapeHtml(v.name)}</button><button type="button" data-bi-del-view="${escapeHtml(v.id)}" aria-label="${t('Excluir')}">×</button></span>`).join('')}</div>` : ''}
      ${activeCrossChips ? `<div class="bi-saved-strip"><strong>${t('Filtro cruzado ativo')}:</strong> ${activeCrossChips}</div>` : ''}
    </section>

    <section class="rpt-kpi-grid ${isAdv ? 'rpt-kpi-grid--3' : 'rpt-kpi-grid--3'}">
      <article class="rpt-kpi rpt-kpi--brand"><div class="rpt-kpi-top"><span class="rpt-kpi-label">${t('Exibições no período')}</span><span class="rpt-kpi-icon" aria-hidden="true">${icon('eye')}</span></div><strong class="rpt-kpi-value">${Number(k.total_plays || 0).toLocaleString()}</strong><small class="rpt-kpi-note">${deltaBadge(Number(k.plays_delta_pct || 0), Number(k.previous_plays || 0) > 0)}</small></article>
      <article class="rpt-kpi rpt-kpi--teal"><div class="rpt-kpi-top"><span class="rpt-kpi-label">${t('Tempo total reportado')}</span><span class="rpt-kpi-icon" aria-hidden="true">${icon('clock')}</span></div><strong class="rpt-kpi-value">${escapeHtml(formatReportDuration(k.total_duration_seconds))}</strong><small class="rpt-kpi-note">${deltaBadge(Number(k.duration_delta_pct || 0), Number(k.previous_plays || 0) > 0)}</small></article>
      <article class="rpt-kpi rpt-kpi--indigo"><div class="rpt-kpi-top"><span class="rpt-kpi-label">${t('Campanhas publicitárias')}</span><span class="rpt-kpi-icon" aria-hidden="true">${icon('playlists')}</span></div><strong class="rpt-kpi-value">${Number(k.active_campaigns || 0)} / ${Number(k.total_campaigns || 0)}</strong></article>
      ${!isAdv ? `<article class="rpt-kpi rpt-kpi--green"><div class="rpt-kpi-top"><span class="rpt-kpi-label">${t('Disponibilidade da frota')}</span><span class="rpt-kpi-icon" aria-hidden="true">${icon('monitor')}</span></div><strong class="rpt-kpi-value">${Number(k.uptime_pct || 0)}%</strong><small class="rpt-kpi-note">${Number(k.online_screens || 0)} / ${Number(k.active_screens || 0)}</small></article>` : ''}
      ${!isAdv ? `<article class="rpt-kpi rpt-kpi--amber"><div class="rpt-kpi-top"><span class="rpt-kpi-label">${t('Utilização de licenças')}</span><span class="rpt-kpi-icon" aria-hidden="true">${icon('licenses')}</span></div><strong class="rpt-kpi-value">${Number(k.license_utilization_pct || 0)}%</strong><small class="rpt-kpi-note">${Number(k.licenses_used || 0)} / ${Number(k.licenses_total || 0)}</small></article>` : ''}
      ${!isAdv ? `<article class="rpt-kpi rpt-kpi--brand"><div class="rpt-kpi-top"><span class="rpt-kpi-label">${t('Anunciantes')}</span><span class="rpt-kpi-icon" aria-hidden="true">${icon('customers')}</span></div><strong class="rpt-kpi-value">${Number(k.active_advertisers || 0).toLocaleString()}</strong></article>` : ''}
    </section>

    <div class="rpt-bi-grid">
      ${(() => {
        const qa = data.queues_analytics;
        const widgetHtml = {
          daily: biUiState.widgets.daily ? `<section class="panel rpt-card rpt-span-full"><div class="panel-header"><div><h3>${t('Exibições por dia (Brasília)')}</h3><small class="muted">${t('Fuso horário: America/Sao_Paulo')}</small></div></div>${dailyBars || `<div class="rpt-empty-state">${icon('chart')}<p>${t('Nenhuma exibição no período e filtros escolhidos.')}</p></div>`}</section>` : '',
          heatmap: biUiState.widgets.heatmap ? `<section class="panel rpt-card rpt-span-full"><div class="panel-header"><div><h3>${t('Mapa de calor (Dia × Horário · Brasília)')}</h3></div></div><div class="rpt-chart-area">${biHeatmapSvg(data.heatmap)}</div></section>` : '',
          campaigns: biUiState.widgets.campaigns ? `<section class="panel rpt-card"><div class="panel-header"><div><h3>${t('Meta vs. Reportado')}</h3><small class="muted">${t('Clique em uma tela ou campanha para filtrar os demais painéis.')}</small></div><button type="button" class="btn btn-ghost ops-chip-btn" data-bi-goto="commercial-campaigns">${t('Abrir campanhas')}</button></div><div class="rpt-card-body"><div class="bi-cross-list">${campBars || `<p class="muted">${t('Nenhuma campanha encontrada.')}</p>`}</div></div></section>` : '',
          rankings: biUiState.widgets.rankings ? `<section class="panel rpt-card"><div class="panel-header"><div><h3>${t('Ranking de telas')}</h3></div>${!isAdv ? `<button type="button" class="btn btn-ghost ops-chip-btn" data-bi-goto="terminals">${t('Abrir telas')}</button>` : ''}</div><div class="rpt-card-body"><div class="bi-cross-list">${termBars || `<p class="muted">—</p>`}</div></div></section><section class="panel rpt-card rpt-span-full"><div class="panel-header"><div><h3>${t('Ranking de conteúdos')}</h3></div><span class="rpt-stat-chip">${escapeHtml(countLabel(contentList.length, 'conteúdo', 'conteúdos'))}</span></div>${contentRows ? `<div class="table-wrap"><table class="report-table"><thead><tr><th>${t('Conteúdo')}</th><th>${t('Exibições')}</th><th class="rpt-num">${t('Tempo exibido')}</th></tr></thead><tbody>${contentRows}</tbody></table></div>` : `<div class="rpt-empty-state"><p>—</p></div>`}</section>` : '',
          regions: biUiState.widgets.regions !== false ? `<section class="panel rpt-card"><div class="panel-header"><div><h3>${t('Desempenho por região')}</h3></div></div>${regionRows ? `<div class="table-wrap"><table class="report-table"><thead><tr><th>${t('Localização')}</th><th class="rpt-num">${t('Telas')}</th><th>${t('Exibições')}</th></tr></thead><tbody>${regionRows}</tbody></table></div>` : `<div class="rpt-empty-state"><p>—</p></div>`}</section>` : '',
          audience: biUiState.widgets.audience && data.audience?.summary?.buckets > 0 ? `<section class="panel rpt-card"><div class="panel-header"><div><h3>${t('Audiência')}</h3></div>${data.audience.contains_synthetic_data ? '<span class="wl-sync-badge is-warn">SINTÉTICO</span>' : ''}</div><div class="rpt-card-body"><div class="bi-mini-kpis"><div><strong>${Number(data.audience.summary.total_presence || 0).toLocaleString()}</strong><small>${t('Presença')}</small></div><div><strong>${Number(data.audience.summary.total_ots || 0).toLocaleString()}</strong><small>OTS</small></div><div><strong>${Number(data.audience.summary.total_estimated_attention || 0).toLocaleString()}</strong><small>${t('Atenção estimada')}</small></div><div><strong>${Number(data.audience.summary.avg_attention_seconds || 0)}s</strong><small>${t('Tempo médio')}</small></div></div><small class="muted">${escapeHtml(data.audience.methodology?.disclaimer || '')}</small></div></section>` : '',
          queues: biUiState.widgets.queues !== false ? (qa?.licensed
            ? `<section class="panel rpt-card"><div class="panel-header"><div><h3>${t('Atendimento — TecPlay Filas')}</h3></div><button type="button" class="btn btn-ghost ops-chip-btn" data-bi-goto="tecplay-filas">${t('Abrir TecPlay Filas')}</button></div><div class="rpt-card-body"><div class="bi-mini-kpis"><div><strong>${qa.summary.issued_count}</strong><small>${t('Senhas emitidas')}</small></div><div><strong>${qa.summary.completed_count}</strong><small>${t('Concluídos')}</small></div><div><strong>${qa.summary.waiting_count}</strong><small>${t('Aguardando na fila')}</small></div><div><strong>${qa.summary.avg_wait_seconds}s</strong><small>TME</small></div></div></div></section>`
            : `<section class="panel rpt-card bi-planned-card"><div class="panel-header"><div><h3>${t('TecPlay Filas')}</h3></div><span class="ops-mini-badge">ASSINATURA SEPARADA</span></div><div class="rpt-card-body"><p class="muted" style="margin:0;">${escapeHtml(data.planned_modules?.tecplay_filas?.note || '')}</p></div></section>`) : ''
        };
        const order = Array.isArray(biUiState.widgetOrder) && biUiState.widgetOrder.length ? biUiState.widgetOrder : BI_DEFAULT_ORDER;
        return order.map((key) => widgetHtml[key] || '').join('');
      })()}
    </div>
    ${biUiState.widgets.drilldown && drillRows.length ? `<section class="panel rpt-card"><div class="panel-header"><div><h3>${t('Detalhamento das exibições')}</h3></div><span class="rpt-stat-chip">${escapeHtml(countLabel(drillRows.length, 'registro', 'registros'))}</span></div>${pagedTableHtml({ id: 'bi-drilldown', tableClass: 'report-table', head: `<th>${t('Horário')}</th><th>${t('Conteúdo')}</th><th>${t('Tela')}</th><th>Playlist</th>`, rows: drillRows })}</section>` : ''}
  </div>`;
}

document.addEventListener('click', async (event) => {
  if (!(event.target instanceof Element)) return;
  if (event.target.closest('[data-bi-apply]')) {
    document.querySelectorAll('[data-bi-filter]').forEach((el) => { biUiState[el.dataset.biFilter] = el.value; });
    await renderView();
    return;
  }
  if (event.target.closest('[data-bi-reset]')) {
    biUiState.advertiserId = ''; biUiState.campaignId = ''; biUiState.terminalId = ''; biUiState.hourFrom = ''; biUiState.hourTo = '';
    await renderView();
    return;
  }
  const clearKey = event.target.closest('[data-bi-clear-key]');
  if (clearKey) { biUiState[clearKey.dataset.biClearKey] = ''; await renderView(); return; }
  const crossCamp = event.target.closest('[data-bi-cross-campaign]');
  if (crossCamp) {
    const id = crossCamp.dataset.biCrossCampaign;
    biUiState.campaignId = biUiState.campaignId === id ? '' : id;
    await renderView();
    return;
  }
  const crossTerm = event.target.closest('[data-bi-cross-terminal]');
  if (crossTerm) {
    const id = crossTerm.dataset.biCrossTerminal;
    biUiState.terminalId = biUiState.terminalId === id ? '' : id;
    await renderView();
    return;
  }
  const biPreset = event.target.closest('[data-bi-preset]');
  if (biPreset) {
    const key = biPreset.dataset.biPreset;
    biUiState.preset = key;
    if (BI_AREA_PRESETS[key]) biUiState.widgets = { ...BI_AREA_PRESETS[key] };
    await renderView();
    return;
  }
  const biGoto = event.target.closest('[data-bi-goto]');
  if (biGoto) { state.view = biGoto.dataset.biGoto; await renderView(); return; }
  const moveWidget = event.target.closest('[data-bi-move-widget]');
  if (moveWidget) {
    const key = moveWidget.dataset.biMoveWidget;
    const dir = Number(moveWidget.dataset.dir || 0);
    const order = [...(biUiState.widgetOrder || BI_DEFAULT_ORDER)];
    const idx = order.indexOf(key);
    if (idx >= 0 && idx + dir >= 0 && idx + dir < order.length) {
      [order[idx], order[idx + dir]] = [order[idx + dir], order[idx]];
      biUiState.widgetOrder = order;
      const modal = document.getElementById('activeModal');
      if (modal) {
        document.getElementById('modalRoot')?.replaceChildren();
        document.querySelector('[data-bi-customize-widgets]')?.click();
      }
    }
    return;
  }
  if (event.target.closest('[data-bi-glossary]')) {
    const t = (text) => escapeHtml(translateText(text));
    const rows = biLastMetricDefinitions.map((m) => `<tr>
      <td><strong>${escapeHtml(m.label)}</strong></td>
      <td><code>${escapeHtml(m.source)}</code></td>
      <td>${escapeHtml(m.formula)}</td>
      <td>${escapeHtml(m.timezone)}</td>
      <td>${escapeHtml(m.refresh_frequency || 'Sob consulta')}</td>
      <td><small class="muted">${escapeHtml(m.caveat)}</small></td>
    </tr>`).join('');
    openModal(translateText('Glossário de métricas'), `<div class="table-wrap"><table><thead><tr><th>${t('Nome')}</th><th>${t('Fonte de dados')}</th><th>${t('Fórmula')}</th><th>${t('Fuso')}</th><th>${t('Frequência')}</th><th>${t('Ressalva metodológica')}</th></tr></thead><tbody>${rows}</tbody></table></div>`, 'Fechar', async () => {}, 'btn-secondary', 'tpl-editor-modal');
    return;
  }
  if (event.target.closest('[data-bi-export-csv]')) {
    const url = commercialApiUrl('/api/org/report-center/export.csv', {
      category: 'playback',
      from: biUiState.from,
      to: biUiState.to,
      terminalId: biUiState.terminalId,
      campaignId: biUiState.campaignId,
      advertiserId: biUiState.advertiserId
    });
    try {
      const res = await fetch(tabUrl(url), { credentials: 'same-origin', headers: tabRequestHeaders() });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.message || 'Falha ao exportar.'); }
      downloadReportBlob(await res.blob(), `tecplay-analytics-${new Date().toISOString().slice(0, 10)}.csv`);
    } catch (err) { toast(err.message, true); }
    return;
  }
  if (event.target.closest('[data-bi-customize-widgets]')) {
    const t = (text) => escapeHtml(translateText(text));
    const w = biUiState.widgets;
    const labels = {
      daily: 'Série diária',
      heatmap: 'Mapa de calor 7×24',
      campaigns: 'Campanhas (Meta vs Reportado)',
      rankings: 'Rankings de telas e conteúdos',
      regions: 'Desempenho por região',
      audience: 'Audiência',
      queues: 'Atendimento (Filas)'
    };
    const order = Array.isArray(biUiState.widgetOrder) && biUiState.widgetOrder.length ? biUiState.widgetOrder : BI_DEFAULT_ORDER;
    const body = `<p class="muted">${t('Marque o que aparece no painel e use as setas para mudar a ordem. Para reutilizar depois, use "Salvar visualização".')}</p><fieldset class="wl-report-sections">
      ${order.map((k, idx) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <label><input type="checkbox" name="${k}" ${w[k] !== false ? 'checked' : ''}> ${t(labels[k] || k)}</label>
        <div class="actions">
          <button type="button" class="btn btn-ghost ops-chip-btn" data-bi-move-widget="${k}" data-dir="-1" ${idx === 0 ? 'disabled' : ''} aria-label="${t('Mover para cima')}">↑</button>
          <button type="button" class="btn btn-ghost ops-chip-btn" data-bi-move-widget="${k}" data-dir="1" ${idx === order.length - 1 ? 'disabled' : ''} aria-label="${t('Mover para baixo')}">↓</button>
        </div>
      </div>`).join('')}
      <label><input type="checkbox" name="drilldown" ${w.drilldown ? 'checked' : ''}> ${t('Tabela de detalhamento')}</label>
    </fieldset>`;
    openModal(translateText('Configurar widgets'), body, translateText('Aplicar personalização'), async (form) => {
      for (const key of Object.keys(biUiState.widgets)) biUiState.widgets[key] = form.get(key) === 'on';
    });
    return;
  }
  if (event.target.closest('[data-bi-save-view]')) {
    openModal(translateText('Salvar visualização'), `<div class="field"><label>Nome</label><input name="name" required maxlength="100" placeholder="Visão Executiva Mensal"></div>`, translateText('Salvar'), async (form) => {
      await request(commercialApiUrl('/api/org/bi/saved-views'), {
        method: 'POST',
        body: JSON.stringify({ kind: 'DASHBOARD', name: String(form.get('name') || '').trim(), config: biUiState })
      });
      toast(translateText('Visualização salva.'));
    });
    return;
  }
  const loadView = event.target.closest('[data-bi-load-view]');
  if (loadView) {
    try {
      const cfg = JSON.parse(loadView.dataset.biViewCfg || '{}');
      Object.assign(biUiState, cfg);
      await renderView();
    } catch (_) {}
    return;
  }
  const delView = event.target.closest('[data-bi-del-view]');
  if (delView) {
    await request(commercialApiUrl(`/api/org/bi/saved-views/${encodeURIComponent(delView.dataset.biDelView)}`), { method: 'DELETE' });
    await renderView();
  }
});

localizedText("sem período anterior para comparar", "no previous period to compare", "sin período anterior para comparar");

localizedText("Marque o que aparece no painel e use as setas para mudar a ordem. Para reutilizar depois, use \"Salvar visualização\".", "Choose what appears on the dashboard and use the arrows to change the order. To reuse it later, use \"Save view\".", "Marque lo que aparece en el panel y use las flechas para cambiar el orden. Para reutilizarlo después, use \"Guardar vista\".");

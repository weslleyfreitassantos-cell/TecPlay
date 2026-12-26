// Relatórios white-label e exportação CSV segura no servidor.
// Segue o contrato de src/features/*.js: não lê propriedades de ctx na inicialização e exporta apenas funções.
module.exports = function create(ctx) {
  function formatReportIsoLocal(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23'
      }).formatToParts(date).map((part) => [part.type, part.value])
    );
    return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
  }

  function escapeCsvCell(value) {
    const text = String(value ?? '');
    const safe = typeof value === 'string' && (/^[\s\u0000-\u001f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text))
      ? `'${text}`
      : text;
    return `"${safe.replaceAll('"', '""')}"`;
  }

  function formatDurationSeconds(seconds) {
    const total = Math.max(0, Math.round(Number(seconds || 0)));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
    if (minutes > 0) return `${minutes}m ${String(secs).padStart(2, '0')}s`;
    return `${secs}s`;
  }

  async function userCanExportPlaybackReport(req) {
    if (req.session?.user?.role === 'SUPER_ADMIN') return true;
    const orgId = ctx.organizationId(req);
    if (!orgId) return false;
    const row = await ctx.get(
      ctx.db,
      'SELECT enabled FROM organization_permissions WHERE organization_id=? AND permission=?',
      [orgId, 'reports.export']
    );
    return Boolean(row?.enabled);
  }

  async function buildPlaybackReportCsv(orgId, query = {}) {
    const mode = String(query.mode || 'summary').toLowerCase() === 'events' ? 'events' : 'summary';
    const exportLimit = mode === 'events' ? Math.min(Math.max(Number(query.limit || 5000), 1), 5000) : 200;
    const report = await ctx.playbackReport(orgId, { ...query, limit: exportLimit });
    const companyName = report.branding?.organization_name || report.branding?.site_title || 'Sistema';
    const customTitle = ctx.clean(query.title, 120) || 'Relatório de Exibição de Conteúdo';
    const customNote = ctx.clean(query.note, 300);
    const generatedAt = formatReportIsoLocal(report.sync_summary?.generated_at || ctx.nowIso());
    const fromLabel = query.from || (report.filters?.from ? formatReportIsoLocal(report.filters.from).slice(0, 10) : 'Início');
    const toLabel = query.to || (report.filters?.to ? formatReportIsoLocal(report.filters.to).slice(0, 10) : 'Hoje');

    const rows = [
      ['Documento', customTitle],
      ['Empresa', companyName],
      ['Período', `${fromLabel} até ${toLabel}`],
      ['Fuso horário', 'America/Sao_Paulo'],
      ['Gerado em', generatedAt],
      ['Total de exibições', report.summary.total_plays],
      ['Tempo total reportado', formatDurationSeconds(report.summary.total_duration_seconds)],
      ['Telas com exibição / Telas ativas', `${report.sync_summary.screens_with_plays} / ${report.sync_summary.total_active_screens}`],
      ['Telas sem sincronizar no período', report.sync_summary.unsynced_screens],
      ['Base de medição', 'Eventos de reprodução concluídos reportados pelo aplicativo Player (não comprova audiência ou estado físico do monitor).']
    ];
    if (customNote) rows.push(['Observação', customNote]);
    if (report.branding?.support_email) rows.push(['Suporte', report.branding.support_email]);
    if (mode === 'events' && report.events_truncated) {
      rows.push(['Aviso de truncamento', `Exportação limitada aos ${report.events_returned} eventos mais recentes de ${report.summary.total_plays} no período.`]);
    }
    rows.push([]);

    if (mode === 'events') {
      rows.push(['Horário (Brasília)', 'Conteúdo', 'Tipo', 'Playlist', 'Tela', 'Dispositivo', 'Duração (s)']);
      for (const item of report.events || []) {
        rows.push([
          formatReportIsoLocal(item.played_at),
          item.original_filename || item.media_asset_id || '',
          item.media_type || '',
          item.playlist_name || '',
          item.terminal_name || '',
          item.device_uuid || '',
          item.duration_seconds != null && Number(item.duration_seconds) > 0 ? Number(item.duration_seconds) : ''
        ]);
      }
    } else {
      rows.push(['Conteúdo', 'Tipo', 'Exibições', 'Duração total (s)', 'Duração formatada', 'Telas', 'Primeira exibição (Brasília)', 'Última exibição (Brasília)', 'Períodos com exibição (horas)']);
      for (const item of report.content || []) {
        rows.push([
          item.original_filename || item.media_asset_id || '',
          item.media_type || '',
          Number(item.play_count || 0),
          Number(item.total_duration_seconds || 0),
          formatDurationSeconds(item.total_duration_seconds),
          Number(item.terminal_count || 0),
          formatReportIsoLocal(item.first_played_at),
          formatReportIsoLocal(item.last_played_at),
          Number(item.period_count || 0)
        ]);
      }
      const dailySeries = (report.day_durations || report.days || []);
      if (dailySeries.length) {
        rows.push([]);
        rows.push(['Dia (Brasília)', 'Exibições', 'Duração total (s)']);
        for (const day of dailySeries) {
          rows.push([day.day, Number(day.play_count || 0), Number(day.total_duration_seconds || 0)]);
        }
      }
      if ((report.fleet_sync || []).length) {
        rows.push([]);
        rows.push(['Tela', 'Status', 'Online', 'Versão Player', 'Último contato (Brasília)', 'Exibições no período', 'Aviso de sincronização']);
        for (const screen of report.fleet_sync) {
          rows.push([
            screen.terminal_name || screen.terminal_id,
            screen.terminal_status || '',
            screen.is_online ? 'Sim' : 'Não',
            screen.app_version || '—',
            screen.last_seen_at ? formatReportIsoLocal(screen.last_seen_at) : 'Nunca conectou',
            Number(screen.play_count_in_period || 0),
            screen.unsynced_warning ? 'Pendente de sincronização' : 'OK'
          ]);
        }
      }
    }

    const csv = '\uFEFF' + rows.map((row) => row.map(escapeCsvCell).join(';')).join('\r\n');
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `relatorio-exibicao-${mode}-${dateStamp}.csv`;
    return { csv, filename, report };
  }

  return { userCanExportPlaybackReport, buildPlaybackReportCsv };
};

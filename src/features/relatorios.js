// Relatórios e indicadores.
// Funções que antes ficavam dentro de createApp. ctx dá acesso às demais variáveis e funções de createApp.
module.exports = function create(ctx) {
  const REPORT_TIME_ZONE = 'America/Sao_Paulo';

  function localBoundary(value, end) {
    const local = new Date(`${value}T${end ? '23:59:59.999' : '00:00:00.000'}Z`);
    if (Number.isNaN(local.getTime())) return null;
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: REPORT_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3, hourCycle: 'h23'
    }).formatToParts(local).map((part) => [part.type, part.value]));
    const displayedUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second), Number(parts.fractionalSecond || 0));
    return new Date(local.getTime() - (displayedUtc - local.getTime())).toISOString();
  }

  function reportBoundary(value, end = false) {
    if (!value) return null;
    const boundary = String(value).length === 10 ? localBoundary(String(value), end) : value;
    if (boundary === null) return null;
    const parsed = new Date(boundary);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  function isCalendarDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }

  function licenseOverlapSeconds(screen, fromAt, toAt) {
    if (screen.license_status !== 'ACTIVE') return 0;
    const start = screen.valid_from ? Date.parse(screen.valid_from) : Number.NEGATIVE_INFINITY;
    const endValues = [screen.valid_until, screen.expires_at].filter(Boolean).map(Date.parse);
    if (Number.isNaN(start) || endValues.some(Number.isNaN)) return 0;
    const end = endValues.length ? Math.min(...endValues) : Number.POSITIVE_INFINITY;
    const overlapMs = Math.min(Date.parse(toAt) + 1, end) - Math.max(Date.parse(fromAt), start);
    return Math.max(0, overlapMs / 1000);
  }

  async function advertisingCapacityForOrganization(orgId, query = {}) {
    const from = String(query.from || ''), to = String(query.to || '');
    if (!isCalendarDate(from) || !isCalendarDate(to)) throw Object.assign(new Error('Informe from e to como datas de calendário válidas no formato AAAA-MM-DD.'), { statusCode: 400, code: 'INVALID_CAPACITY_PERIOD' });
    const fromAt = reportBoundary(from), toAt = reportBoundary(to, true);
    const periodSeconds = Math.floor((new Date(toAt).getTime() - new Date(fromAt).getTime()) / 1000) + 1;
    if (!Number.isFinite(periodSeconds) || periodSeconds <= 0 || periodSeconds > 31 * 86400) throw Object.assign(new Error('O período precisa ser válido e ter no máximo 31 dias.'), { statusCode: 400, code: 'INVALID_CAPACITY_PERIOD' });
    const slotSeconds = Number(query.slotSeconds ?? query.slot_seconds ?? 15);
    if (!Number.isSafeInteger(slotSeconds) || slotSeconds < 1 || slotSeconds > 3600) throw Object.assign(new Error('slotSeconds precisa ser um número inteiro entre 1 e 3600.'), { statusCode: 400, code: 'INVALID_CAPACITY_SLOT' });
    const terminalId = ctx.clean(query.terminalId || query.terminal_id, 100);
    const params = [orgId]; let where = 't.organization_id=?';
    if (terminalId) { where += ' AND t.id=?'; params.push(terminalId); }
    const screens = await ctx.all(ctx.db, `SELECT t.id AS terminal_id,t.name AS terminal_name,t.status,l.status AS license_status,l.valid_from,l.valid_until,l.expires_at,tpa.playlist_id,p.name AS playlist_name
      FROM terminals t LEFT JOIN licenses l ON l.id=t.license_id
      LEFT JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.organization_id=t.organization_id AND tpa.active=1
      LEFT JOIN playlists p ON p.id=tpa.playlist_id AND p.organization_id=t.organization_id WHERE ${where} ORDER BY t.name COLLATE NOCASE`, params);
    if (terminalId && !screens.length) throw Object.assign(new Error('Tela não encontrada.'), { statusCode: 404, code: 'TERMINAL_NOT_FOUND' });
    return {
      period: { from, to, from_at: fromAt, to_at: toAt, seconds: periodSeconds },
      rules: { slot_seconds: slotSeconds, active_screen_only: true, active_license_only: true, uptime: '24h por dia no período; indisponibilidade e audiência real não são medidas nesta estimativa.', calculation: 'estimated_slots = floor(segundos de sobreposição do período com a licença ACTIVE / slot_seconds), para cada tela ACTIVE.', billing: false, actual_playback_events: false },
      screens: screens.map((screen) => {
        const licensedSeconds = licenseOverlapSeconds(screen, fromAt, toAt);
        const eligible = screen.status === 'ACTIVE' && screen.license_status === 'ACTIVE';
        return { terminal_id: screen.terminal_id, terminal_name: screen.terminal_name, status: screen.status, playlist_id: screen.playlist_id || null, playlist_name: screen.playlist_name || null, estimated_slots: eligible ? Math.floor(licensedSeconds / slotSeconds) : 0 };
      })
    };
  }

  async function analyticsForOrganization(orgId = null) {
    const scopeOrganization = orgId ? await ctx.get(ctx.db, 'SELECT parent_organization_id FROM organizations WHERE id=?', [orgId]) : null;
    const licenseScopeColumn = scopeOrganization?.parent_organization_id ? 'allocated_organization_id' : 'owner_organization_id';
    const terminalWhere = orgId ? 'WHERE t.organization_id=?' : 'WHERE 1=1'; const licenseWhere = orgId ? `WHERE l.${licenseScopeColumn}=?` : 'WHERE 1=1';
    const summary = await ctx.get(ctx.db, `SELECT
      (SELECT COUNT(*) FROM playlists p ${orgId ? 'WHERE p.organization_id=?' : ''}) AS playlists,
      (SELECT COUNT(*) FROM terminals t ${terminalWhere}) AS terminals,
      (SELECT COUNT(*) FROM terminals t ${terminalWhere} AND t.status='ACTIVE') AS active_terminals,
      (SELECT COUNT(DISTINCT t.id) FROM terminals t LEFT JOIN devices d ON d.terminal_id=t.id AND d.status='AUTHORIZED' ${terminalWhere} AND t.status='ACTIVE' AND d.last_seen_at > ${orgId ? '?' : "''"}) AS online_terminals,
      (SELECT COUNT(*) FROM terminals t ${terminalWhere} AND t.latitude IS NOT NULL AND t.longitude IS NOT NULL) AS located_terminals,
      (SELECT COUNT(*) FROM licenses l ${licenseWhere}) AS licenses,
      (SELECT COUNT(*) FROM licenses l ${licenseWhere} AND l.status='ACTIVE') AS used_licenses,
      (SELECT COUNT(*) FROM licenses l ${licenseWhere} AND l.status='AVAILABLE') AS available_licenses`, orgId ? [orgId, orgId, orgId, orgId, new Date(Date.now() - ctx.CONNECTION_WINDOW_MS).toISOString(), orgId, orgId, orgId, orgId] : []);
    const organizations = await ctx.all(ctx.db, `WITH RECURSIVE scope(id) AS (
      SELECT id FROM organizations WHERE (? IS NULL AND parent_organization_id IS NULL) OR id=?
      UNION ALL SELECT child.id FROM organizations child JOIN scope parent ON child.parent_organization_id=parent.id
    ) SELECT o.id,o.name,
      COUNT(DISTINCT CASE WHEN l.allocated_organization_id=o.id THEN l.id END) AS licenses,
      COUNT(DISTINCT CASE WHEN l.status='ACTIVE' AND (l.allocated_organization_id=o.id) THEN l.id END) AS used_licenses,
      COUNT(DISTINCT CASE WHEN t.status='ACTIVE' THEN t.id END) AS active_terminals,
      COUNT(DISTINCT CASE WHEN t.status='ACTIVE' AND d.status='AUTHORIZED' AND d.last_seen_at > ? THEN t.id END) AS online_terminals
      FROM organizations o LEFT JOIN licenses l ON l.allocated_organization_id=o.id
      LEFT JOIN terminals t ON t.organization_id=o.id LEFT JOIN devices d ON d.terminal_id=t.id
      WHERE o.type IN ('CUSTOMER','LINKED') AND o.id IN (SELECT id FROM scope) GROUP BY o.id ORDER BY o.name COLLATE NOCASE`, [orgId, orgId, new Date(Date.now() - ctx.CONNECTION_WINDOW_MS).toISOString()]);
    return { summary, organizations };
  }

  return { reportBoundary, analyticsForOrganization, advertisingCapacityForOrganization };
};

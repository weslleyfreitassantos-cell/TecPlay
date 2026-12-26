const { all, get } = require('../db');
const { connectionStatus } = require('../shared/http');

// O escopo é definido pela rota autenticada, nunca pelo corpo da requisição.
async function dashboardAlerts(db, { organizationId = null, screens = true, licenses = true, now = Date.now() } = {}) {
  const screenScope = organizationId ? 'AND t.organization_id=?' : '';
  const screenParams = organizationId ? [organizationId] : [];
  const cutoff = now - require('../shared/http').CONNECTION_WINDOW_MS;
  const rows = screens ? await all(db, `WITH contacts AS (
      SELECT terminal_id, organization_id, MAX(last_seen_at) AS last_seen_at,
        MAX(CASE WHEN status='AUTHORIZED' THEN last_seen_at END) AS authorized_seen_at
      FROM devices WHERE terminal_id IS NOT NULL GROUP BY terminal_id, organization_id
    ) SELECT t.id, t.name, t.status, t.organization_id, o.name AS organization_name,
      c.last_seen_at, c.authorized_seen_at
      FROM terminals t JOIN organizations o ON o.id=t.organization_id
      LEFT JOIN contacts c ON c.terminal_id=t.id AND c.organization_id=t.organization_id
      WHERE t.status IN ('ACTIVE','SUSPENDED') ${screenScope}
      AND (t.status='SUSPENDED' OR c.authorized_seen_at IS NULL OR c.authorized_seen_at < ?)
      ORDER BY CASE WHEN c.last_seen_at IS NULL THEN 0 ELSE 1 END,
        julianday(c.last_seen_at), t.name COLLATE NOCASE, t.id LIMIT 5`,
    [...screenParams, new Date(cutoff).toISOString()]) : [];
  const screenAlerts = rows.map(row => ({
    id: row.id, name: row.name, organizationId: row.organization_id, organizationName: row.organization_name,
    status: row.status, lastSeenAt: row.last_seen_at || null,
    reason: row.status === 'SUSPENDED' ? 'SUSPENDED' : !row.last_seen_at ? 'NEVER' : !row.authorized_seen_at ? 'UNAUTHORIZED' : 'OFFLINE',
    connection: connectionStatus(row.authorized_seen_at, now)
  }));

  const licenseScope = organizationId ? 'AND COALESCE(l.allocated_organization_id,l.owner_organization_id)=?' : '';
  const licenseRows = licenses ? await all(db, `SELECT l.id, l.license_number, l.status, l.valid_until, l.expires_at,
      COALESCE(l.allocated_organization_id,l.owner_organization_id) AS organization_id,
      o.name AS organization_name,
      (SELECT t.name FROM terminals t WHERE t.license_id=l.id AND t.organization_id=COALESCE(l.allocated_organization_id,l.owner_organization_id)
        AND t.status IN ('ACTIVE','SUSPENDED') ORDER BY t.name COLLATE NOCASE LIMIT 1) AS terminal_name
    FROM licenses l LEFT JOIN organizations o ON o.id=COALESCE(l.allocated_organization_id,l.owner_organization_id)
    WHERE l.status IN ('ACTIVE','AVAILABLE','EXPIRED') ${licenseScope}`, organizationId ? [organizationId] : []) : [];
  const horizon = now + 7 * 24 * 60 * 60 * 1000;
  const licenseAlerts = licenseRows.flatMap(row => {
    const dates = [row.valid_until, row.expires_at].filter(Boolean).map(Date.parse).filter(Number.isFinite);
    const end = dates.length ? Math.min(...dates) : null;
    if (row.status !== 'EXPIRED' && (end === null || end > horizon)) return [];
    return [{ id: row.id, number: row.license_number, organizationId: row.organization_id,
      organizationName: row.organization_name, terminalName: row.terminal_name || null,
      expiresAt: end === null ? null : new Date(end).toISOString(),
      reason: row.status === 'EXPIRED' || end <= now ? 'EXPIRED' : 'EXPIRING' }];
  }).sort((a,b) => (a.reason === 'EXPIRED' ? 0 : 1) - (b.reason === 'EXPIRED' ? 0 : 1)
    || (a.expiresAt || '').localeCompare(b.expiresAt || '') || a.number.localeCompare(b.number));

  // Alertas proativos comerciais DOOH (campanhas vencidas/abaixo da meta ou com materiais aguardando aprovação)
  const campScope = organizationId ? 'AND ac.organization_id=?' : '';
  const campRows = await all(db, `SELECT ac.id, ac.name, ac.status, ac.organization_id, o.name AS organization_name,
      ac.start_date, ac.end_date, ac.target_plays,
      (SELECT COUNT(*) FROM ad_campaign_materials m WHERE m.campaign_id=ac.id AND m.status='PENDING_REVIEW') AS pending_materials,
      (SELECT COUNT(*) FROM playback_events pe WHERE pe.campaign_id=ac.id AND pe.organization_id=ac.organization_id) AS reported_plays
    FROM ad_campaigns ac JOIN organizations o ON o.id=ac.organization_id
    WHERE ac.status IN ('ACTIVE','AWAITING_APPROVAL') ${campScope}
    ORDER BY ac.updated_at DESC LIMIT 30`, organizationId ? [organizationId] : []).catch(() => []);
  const todayStr = new Date(now - 3 * 3600_000).toISOString().slice(0, 10);
  const nowDayMs = Date.parse(`${todayStr}T00:00:00Z`);
  const campaignAlerts = [];
  for (const c of campRows) {
    const pending = Number(c.pending_materials || 0);
    const target = Number(c.target_plays || 0);
    const reported = Number(c.reported_plays || 0);
    let reason = null;
    if (pending > 0) reason = 'PENDING_APPROVAL';
    else if (c.status === 'ACTIVE' && c.end_date && c.end_date < todayStr) reason = 'EXPIRED_ACTIVE';
    else if (c.status === 'ACTIVE' && target > 0 && c.start_date && c.end_date) {
      const sMs = Date.parse(`${c.start_date}T00:00:00Z`);
      const eMs = Date.parse(`${c.end_date}T00:00:00Z`);
      if (Number.isFinite(sMs) && Number.isFinite(eMs) && eMs >= sMs) {
        const totalDays = Math.max(1, Math.round((eMs - sMs) / 86400_000) + 1);
        const elapsedDays = Math.max(0, Math.min(totalDays, Math.round((nowDayMs - sMs) / 86400_000) + 1));
        const expectedPct = (elapsedDays / totalDays) * 100;
        const actualPct = (reported / target) * 100;
        if (expectedPct >= 30 && actualPct < expectedPct * 0.5) reason = 'UNDER_DELIVERING';
      }
    }
    if (reason) {
      campaignAlerts.push({
        id: c.id, name: c.name, organizationId: c.organization_id, organizationName: c.organization_name,
        status: c.status, reason, pendingMaterials: pending, targetPlays: target, reportedPlays: reported,
        endDate: c.end_date || null
      });
    }
  }
  return { screens: screenAlerts, licenses: licenseAlerts, campaigns: campaignAlerts.slice(0, 8), permissions: { screens, licenses } };
}

async function dashboardAlertPermissions(db, organizationId) {
  const rows = await all(db, "SELECT permission FROM organization_permissions WHERE organization_id=? AND enabled=1 AND permission IN ('terminals.view','licenses.view')", [organizationId]);
  return { screens: rows.some(row => row.permission === 'terminals.view'), licenses: rows.some(row => row.permission === 'licenses.view') };
}

module.exports = function create() {
  return { dashboardAlerts, dashboardAlertPermissions };
};

// Telas, grupos de telas, localização e licenças de teste.
// Funções que antes ficavam dentro de createApp. ctx dá acesso às demais variáveis e funções de createApp.
module.exports = function create(ctx) {
  async function terminalGroups(orgId) {
    const groups = await ctx.all(ctx.db, `SELECT g.id,g.name,g.playlist_id,p.name AS playlist_name FROM terminal_groups g LEFT JOIN playlists p ON p.id=g.playlist_id WHERE g.organization_id=? ORDER BY g.name`, [orgId]);
    const members = await ctx.all(ctx.db, 'SELECT m.group_id,m.terminal_id FROM terminal_group_members m JOIN terminal_groups g ON g.id=m.group_id WHERE g.organization_id=? ORDER BY m.rowid', [orgId]);
    return groups.map((group) => ({ ...group, terminal_ids: members.filter((member) => member.group_id === group.id).map((member) => member.terminal_id) }));
  }

  async function saveTerminalGroup(req, res, orgId, groupId = null) {
    if (groupId && !(await ctx.get(ctx.db, 'SELECT id FROM terminal_groups WHERE id=? AND organization_id=?', [groupId, orgId]))) return ctx.fail(res, 404, 'GROUP_NOT_FOUND', 'Grupo não encontrado.');
    const name = ctx.clean(req.body.name, 80);
    if (!name) return ctx.fail(res, 400, 'INVALID_GROUP', 'Informe o nome do grupo.');
    const terminalIds = [...new Set((Array.isArray(req.body.terminalIds) ? req.body.terminalIds : []).map((value) => ctx.clean(value, 100)).filter(Boolean))];
    const terminals = [];
    for (const terminalId of terminalIds) {
      const terminal = await ctx.get(ctx.db, "SELECT t.*, c.id AS customer_id FROM terminals t JOIN customers c ON c.id=t.customer_id WHERE t.id=? AND t.organization_id=? AND t.status!='INACTIVE'", [terminalId, orgId]);
      if (!terminal) return ctx.fail(res, 400, 'INVALID_GROUP_TERMINAL', 'Uma das telas escolhidas não está disponível.');
      terminals.push(terminal);
    }
    const playlistId = ctx.clean(req.body.playlistId, 100) || null;
    if (playlistId && !(await ctx.get(ctx.db, "SELECT id FROM playlists WHERE id=? AND organization_id=? AND status='ACTIVE'", [playlistId, orgId]))) return ctx.fail(res, 403, 'PLAYLIST_SCOPE_FORBIDDEN', 'Playlist fora do escopo do grupo.');
    const stamp = ctx.nowIso();
    const savedId = groupId || ctx.id();
    await ctx.withTransaction(ctx.db, async () => {
      if (groupId) await ctx.run(ctx.db, 'UPDATE terminal_groups SET name=?,playlist_id=?,updated_at=? WHERE id=?', [name, playlistId, stamp, savedId]);
      else await ctx.run(ctx.db, 'INSERT INTO terminal_groups(id,organization_id,name,playlist_id,created_at,updated_at) VALUES(?,?,?,?,?,?)', [savedId, orgId, name, playlistId, stamp, stamp]);
      await ctx.run(ctx.db, 'DELETE FROM terminal_group_members WHERE group_id=?', [savedId]);
      for (const terminal of terminals) {
        await ctx.run(ctx.db, 'INSERT OR REPLACE INTO terminal_group_members(terminal_id,group_id) VALUES(?,?)', [terminal.id, savedId]);
        // Sem playlist escolhida, cada tela continua com o que já estava passando.
        if (playlistId) await ctx.assignTerminalPlaylist(req, orgId, terminal, playlistId, stamp);
      }
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'TERMINAL_GROUP', savedId, 'TERMINAL_GROUP_SAVED', null, { organizationId: orgId, terminals: terminals.length, playlistId });
    });
    return ctx.ok(res, { group: (await terminalGroups(orgId)).find((group) => group.id === savedId) });
  }

  async function deleteTerminalGroup(req, res, orgId, groupId) {
    if (!(await ctx.get(ctx.db, 'SELECT id FROM terminal_groups WHERE id=? AND organization_id=?', [groupId, orgId]))) return ctx.fail(res, 404, 'GROUP_NOT_FOUND', 'Grupo não encontrado.');
    await ctx.withTransaction(ctx.db, async () => {
      await ctx.run(ctx.db, 'DELETE FROM terminal_group_members WHERE group_id=?', [groupId]);
      await ctx.run(ctx.db, 'DELETE FROM terminal_groups WHERE id=?', [groupId]);
      await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'TERMINAL_GROUP', groupId, 'TERMINAL_GROUP_DELETED', null, { organizationId: orgId });
    });
    return ctx.ok(res, { deleted: true });
  }

  async function terminalAssignment(req, res, orgId, terminalId) {
    const terminal = await ctx.get(ctx.db, 'SELECT t.*, c.id AS customer_id FROM terminals t JOIN customers c ON c.id=t.customer_id WHERE t.id=? AND t.organization_id=?', [terminalId, orgId]);
    if (!terminal) return ctx.fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
    const playlistId = ctx.clean(req.body.playlistId, 100) || null;
    if (playlistId) {
      const playlist = await ctx.get(ctx.db, 'SELECT id FROM playlists WHERE id=? AND organization_id=? AND status=\'ACTIVE\'', [playlistId, orgId]);
      if (!playlist) return ctx.fail(res, 403, 'PLAYLIST_SCOPE_FORBIDDEN', 'Playlist fora do escopo da tela.');
    }
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => { await ctx.assignTerminalPlaylist(req, orgId, terminal, playlistId, stamp); });
    return ctx.ok(res, { assignment: playlistId ? await ctx.get(ctx.db, `SELECT tpa.*, p.name AS playlist_name FROM terminal_playlist_assignments tpa JOIN playlists p ON p.id=tpa.playlist_id WHERE tpa.terminal_id=? AND tpa.active=1`, [terminalId]) : null });
  }

  async function saveTerminalLocation(req, res, orgId, terminalId) {
    const terminal = await ctx.get(ctx.db, 'SELECT * FROM terminals WHERE id=? AND organization_id=?', [terminalId, orgId]); if (!terminal) return ctx.fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
    const label = ctx.clean(req.body.locationLabel ?? req.body.location_label, 180) || null;
    const latitude = req.body.latitude === null || req.body.latitude === '' || req.body.latitude === undefined ? null : Number(req.body.latitude);
    const longitude = req.body.longitude === null || req.body.longitude === '' || req.body.longitude === undefined ? null : Number(req.body.longitude);
    if ((latitude === null) !== (longitude === null) || (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180))) return ctx.fail(res, 400, 'INVALID_LOCATION', 'Latitude e longitude inválidas.');
    const normalizedLatitude = latitude === null ? null : Number(latitude.toFixed(6));
    const normalizedLongitude = longitude === null ? null : Number(longitude.toFixed(6));
    const stamp = ctx.nowIso(); await ctx.run(ctx.db, 'UPDATE terminals SET location_label=?,latitude=?,longitude=?,location_updated_at=?,location_source=?,device_location_at=NULL,device_location_method=NULL,device_location_accuracy_m=NULL,updated_at=? WHERE id=? AND organization_id=?', [label, normalizedLatitude, normalizedLongitude, normalizedLatitude === null ? null : stamp, normalizedLatitude === null ? null : 'MANUAL', stamp, terminalId, orgId]);
    await ctx.audit(ctx.db, req.session.user.id, terminal.customer_id, 'TERMINAL', terminalId, 'TERMINAL_LOCATION_UPDATED', null, { organizationId: orgId, latitude: normalizedLatitude, longitude: normalizedLongitude, label });
    return ctx.ok(res, { terminal: await ctx.get(ctx.db, 'SELECT * FROM terminals WHERE id=?', [terminalId]) });
  }

  async function renameTerminal(req, res, orgId, terminalId) {
    const name = ctx.clean(req.body.name, 120);
    if (!name) return ctx.fail(res, 400, 'INVALID_TERMINAL_NAME', 'Informe o nome da tela.');
    const terminal = await ctx.get(ctx.db, 'SELECT * FROM terminals WHERE id=? AND organization_id=?', [terminalId, orgId]);
    if (!terminal) return ctx.fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
    await ctx.run(ctx.db, 'UPDATE terminals SET name=?,updated_at=? WHERE id=? AND organization_id=?', [name, ctx.nowIso(), terminalId, orgId]);
    await ctx.audit(ctx.db, req.session.user.id, terminal.customer_id, 'TERMINAL', terminalId, 'TERMINAL_RENAMED', null,
      { organizationId: orgId, previousName: terminal.name, name, licenseId: terminal.license_id });
    return ctx.ok(res, { terminal: { ...terminal, name } });
  }

  async function terminalMapForOrganization(orgId = null) {
    const condition = orgId ? 'AND t.organization_id=?' : ''; const params = orgId ? [orgId] : [];
    const rows = await ctx.all(ctx.db, `SELECT t.id,t.name,t.status,t.location_label,t.latitude,t.longitude,t.device_location_at,t.device_location_method,t.device_location_accuracy_m,t.location_source,d.last_seen_at,l.license_number,
      o.id AS organization_id,o.name AS organization_name,p.name AS playlist_name
      FROM terminals t JOIN licenses l ON l.id=t.license_id JOIN organizations o ON o.id=t.organization_id
      LEFT JOIN devices d ON d.terminal_id=t.id AND d.organization_id=t.organization_id AND d.status='AUTHORIZED'
      LEFT JOIN terminal_playlist_assignments tpa ON tpa.terminal_id=t.id AND tpa.organization_id=t.organization_id AND tpa.active=1
      LEFT JOIN playlists p ON p.id=tpa.playlist_id AND p.organization_id=t.organization_id
      WHERE t.latitude IS NOT NULL AND t.longitude IS NOT NULL AND (t.latitude != 0 OR t.longitude != 0) AND t.latitude BETWEEN -90 AND 90 AND t.longitude BETWEEN -180 AND 180 ${condition} ORDER BY t.name COLLATE NOCASE`, params);
    const { brazilLocationCodes } = require('../shared/brazil-location');
    const locationCodes = row => { const codes = brazilLocationCodes(row.latitude, row.longitude); return { location_state_code: codes.state, location_city_code: codes.city }; };
    return require('../shared/http').addConnectionStatus(rows).map(row => ({
      ...row,
      ...locationCodes(row),
      location_precision: row.location_source === 'MANUAL' ? 'MANUAL'
        : row.device_location_method === 'GPS' && row.device_location_accuracy_m > 0 && row.device_location_accuracy_m <= 50 ? 'GPS' : 'REFERENCE'
    }));
  }

  // Contratação: as licenças de teste deixam de vencer e a TV já ligada segue exibindo.
  async function endTrialLicenses(customerId, validUntil, actorId) {
    const stamp = ctx.nowIso();
    const changed = await ctx.run(ctx.db, `UPDATE licenses SET license_type='STANDARD', valid_until=?, expires_at=NULL, updated_at=?,
      status=CASE WHEN status!='EXPIRED' THEN status WHEN EXISTS(SELECT 1 FROM terminals t WHERE t.license_id=licenses.id AND t.status!='INACTIVE') THEN 'ACTIVE' ELSE 'AVAILABLE' END
      WHERE customer_id=? AND license_type='TRIAL'`, [validUntil, stamp, customerId]);
    if (changed.changes) await ctx.audit(ctx.db, actorId, customerId, 'CUSTOMER', customerId, 'TRIAL_ENDED', null, { licenses: changed.changes });
  }

  return { terminalGroups, saveTerminalGroup, deleteTerminalGroup, terminalAssignment, saveTerminalLocation, renameTerminal, terminalMapForOrganization, endTrialLicenses };
};

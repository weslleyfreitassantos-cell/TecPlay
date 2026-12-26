'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { withStudio, uid, brazilDate, get, run, nowIso } = require('./support/studio-fixture');

const RIVAL = 'peca-do-rival-segredo.png';

async function campaignOnSharedPlaylist(studio, extra = {}) {
  const screen = await studio.screen('TV Loja');
  const rival = await studio.media(RIVAL);
  const playlist = await studio.playlist([rival]);
  await studio.assign(screen, playlist);
  const advertiser = await studio.profile({ profileType: 'ADVERTISER', displayName: 'Padaria' });
  const campaign = await studio.campaign({ advertiserProfileId: advertiser.id, playlistId: playlist.id, terminalIds: [screen.terminalId], targetPlays: 20, ...extra });
  for (let index = 0; index < 20; index += 1) await studio.play({ terminal_id: screen.terminalId, playlist_id: playlist.id, media_asset_id: rival, name: RIVAL });
  return { screen, rival, playlist, advertiser, campaign };
}

test('campanha sem exibição própria informa zero em todas as visões do anunciante', () => withStudio({}, async (studio) => {
  const { campaign, advertiser } = await campaignOnSharedPlaylist(studio);
  const detail = (await studio.admin('GET', `/api/org/commercial/campaigns/${campaign.id}`)).body.campaign;
  assert.equal(detail.reported_plays, 0);
  const proof = (await studio.admin('POST', `/api/org/commercial/campaigns/${campaign.id}/pop-link`, {})).body;
  const report = (await studio.anonymous('GET', proof.api_url)).body.report;
  assert.equal(report.reported_plays, 0);
  assert.deepEqual([report.by_screen, report.by_day, report.by_creative], [[], [], []]);
  const period = `from=${brazilDate()}&to=${brazilDate()}`;
  const views = [`/api/org/analytics/bi?${period}`, `/api/org/report-center/data?category=playback&${period}`, `/api/org/report-center/data?category=campaigns&${period}`];
  for (const path of views) {
    const answer = await advertiser.session('GET', path);
    assert.equal(answer.status, 200, path);
    assert.ok(!answer.text.includes(RIVAL), `${path} revela mídia de outro cliente`);
  }
  const bi = (await advertiser.session('GET', views[0])).body;
  assert.equal(bi.kpis.total_plays, 0);
  assert.equal(bi.rankings.campaigns[0].reported_plays, 0);
}));

test('exibições do material aprovado contam mesmo sem o identificador da campanha', () => withStudio({}, async (studio) => {
  const { campaign, screen, playlist } = await campaignOnSharedPlaylist(studio);
  const own = await studio.media('padaria.png');
  await studio.approvedMaterial(campaign.id, own);
  for (let index = 0; index < 3; index += 1) await studio.play({ terminal_id: screen.terminalId, playlist_id: playlist.id, media_asset_id: own });
  await studio.play({ terminal_id: screen.terminalId, playlist_id: playlist.id, media_asset_id: own, campaign_id: campaign.id });
  assert.equal((await studio.admin('GET', `/api/org/commercial/campaigns/${campaign.id}`)).body.campaign.reported_plays, 4);
}));

test('campanha publicada como playlist dedicada conta a playlist, menos a mídia de outro anunciante', () => withStudio({}, async (studio) => {
  const { campaign, screen, playlist, rival } = await campaignOnSharedPlaylist(studio);
  const own = await studio.media('padaria.png');
  assert.equal((await studio.admin('POST', `/api/org/commercial/campaigns/${campaign.id}/publish`, {})).status, 200);
  const other = await studio.profile({ profileType: 'ADVERTISER', displayName: 'Rival' });
  await studio.approvedMaterial((await studio.campaign({ advertiserProfileId: other.id })).id, rival);
  for (let index = 0; index < 5; index += 1) await studio.play({ terminal_id: screen.terminalId, playlist_id: playlist.id, media_asset_id: own });
  assert.equal((await studio.admin('GET', `/api/org/commercial/campaigns/${campaign.id}`)).body.campaign.reported_plays, 5);
}));

const played = (playlist, item, extra = {}) => ({ eventId: uid(), playlistId: playlist.id, playlistItemId: item.id, mediaAssetId: item.mediaId, durationSeconds: 10, playedAt: new Date().toISOString(), ...extra });
const stored = (studio, event) => get(studio.db, 'SELECT * FROM playback_events WHERE client_event_id=?', [event.eventId]);

async function screenPlaying(studio) {
  const screen = await studio.screen('TV Loja');
  const playlist = await studio.playlist([await studio.media('a.png'), await studio.media('b.png')], 'Grade da manhã');
  await studio.assign(screen, playlist);
  return { screen, playlist };
}

test('exibição dentro da grade não recebe a marca de fora da grade', () => withStudio({}, async (studio) => {
  const { screen, playlist } = await screenPlaying(studio);
  const event = played(playlist, playlist.items[0]);
  await studio.sendPlays(screen, [event]);
  assert.equal((await stored(studio, event)).off_schedule, 0);
}));

test('exibição de item retirado da playlist é gravada', () => withStudio({}, async (studio) => {
  const { screen, playlist } = await screenPlaying(studio);
  const event = played(playlist, playlist.items[0]);
  await run(studio.db, 'DELETE FROM playlist_items WHERE id=?', [playlist.items[0].id]);
  const answer = await studio.sendPlays(screen, [event]);
  assert.deepEqual([answer.processed, answer.accepted_ids], [1, [event.eventId]]);
  const row = await stored(studio, event);
  assert.deepEqual([row.media_original_filename, row.off_schedule], ['a.png', 1]);
}));

test('exibição feita com a playlist antiga depois da troca é gravada', () => withStudio({}, async (studio) => {
  const { screen, playlist } = await screenPlaying(studio);
  await run(studio.db, 'UPDATE terminal_playlist_assignments SET active=0,unassigned_at=? WHERE terminal_id=?', [new Date(Date.now() - 600_000).toISOString(), screen.terminalId]);
  await studio.assign(screen, await studio.playlist([await studio.media('nova.png')]), new Date(Date.now() - 600_000).toISOString());
  const event = played(playlist, playlist.items[1]);
  assert.equal((await studio.sendPlays(screen, [event])).processed, 1);
  const row = await stored(studio, event);
  assert.deepEqual([row.playlist_name, row.off_schedule], ['Grade da manhã', 1]);
}));

test('exibição de playlist e mídia já excluídas é gravada', () => withStudio({}, async (studio) => {
  const { screen, playlist } = await screenPlaying(studio);
  const event = played(playlist, playlist.items[0]);
  assert.equal((await studio.admin('DELETE', `/api/org/playlists/${playlist.id}`)).status, 200);
  assert.equal((await studio.admin('DELETE', `/api/org/media/${playlist.items[0].mediaId}`)).status, 200);
  assert.equal((await studio.sendPlays(screen, [event])).processed, 1);
  assert.equal((await stored(studio, event)).off_schedule, 1);
}));

test('anúncio exibido antes do cancelamento da campanha é gravado para ela', () => withStudio({}, async (studio) => {
  const { screen } = await screenPlaying(studio);
  const campaign = await studio.campaign({ sovPercent: 25, terminalIds: [screen.terminalId] });
  await studio.approvedMaterial(campaign.id, await studio.media('anuncio.png'));
  assert.equal((await studio.setStatus(campaign.id, 'ACTIVE')).status, 200);
  const manifest = await studio.manifest(screen);
  const ad = manifest.items.find((item) => item.is_ad_insertion);
  const event = { eventId: uid(), playlistId: manifest.playlist_id, playlistItemId: ad.playlist_item_id, mediaAssetId: ad.media_id, campaignId: campaign.id, durationSeconds: 15, playedAt: new Date().toISOString() };
  assert.equal((await studio.setStatus(campaign.id, 'CANCELLED')).status, 200);
  assert.equal((await studio.sendPlays(screen, [event])).processed, 1);
  assert.equal((await stored(studio, event)).campaign_id, campaign.id);
}));

test('TV não registra conteúdo de outra empresa, playlist que nunca recebeu nem campanha alheia ao conteúdo', () => withStudio({}, async (studio) => {
  const { screen, playlist } = await screenPlaying(studio);
  await run(studio.db, "INSERT INTO organizations(id,name,type,status,created_at,updated_at) VALUES('outra','Outra','CUSTOMER','ACTIVE',?,?)", [nowIso(), nowIso()]);
  const foreign = played(playlist, { id: 'x', mediaId: await studio.media('alheia.png', 'outra') });
  const never = await studio.playlist([await studio.media('c.png')]);
  const neverAssigned = played(never, never.items[0]);
  const unknown = played({ id: 'inexistente' }, { id: 'y', mediaId: 'inexistente' });
  const answer = await studio.sendPlays(screen, [foreign, neverAssigned, unknown]);
  assert.equal(answer.processed, 0);
  for (const event of [foreign, neverAssigned, unknown]) assert.ok(!(await stored(studio, event)));
  const campaign = await studio.campaign();
  const wrongCampaign = played(playlist, playlist.items[0], { campaignId: campaign.id });
  await studio.sendPlays(screen, [wrongCampaign]);
  assert.equal((await stored(studio, wrongCampaign)).campaign_id, null);
}));

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { withStudio, brazilDate, get, all, run } = require('./support/studio-fixture');

async function screenWithGrid(studio, name = 'TV Loja') {
  const screen = await studio.screen(name);
  await studio.assign(screen, await studio.playlist([await studio.media('1.png'), await studio.media('2.png'), await studio.media('3.png')]));
  return screen;
}
const ads = async (studio, screen) => (await studio.manifest(screen)).items.filter((item) => item.is_ad_insertion);

test('campanha por frequência não é ativada sem arquivo aprovado', () => withStudio({}, async (studio) => {
  const campaign = await studio.campaign({ sovPercent: 20, status: 'SCHEDULED' });
  const refused = await studio.setStatus(campaign.id, 'ACTIVE');
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'CAMPAIGN_MEDIA_REQUIRED');
}));

test('campanha sem frequência e sem playlist não é ativada', () => withStudio({}, async (studio) => {
  const refused = await studio.setStatus((await studio.campaign({ status: 'SCHEDULED' })).id, 'ACTIVE');
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'CAMPAIGN_DELIVERY_REQUIRED');
}));

test('aprovar material de campanha por frequência exige o arquivo, que pode ser escolhido na aprovação', () => withStudio({}, async (studio) => {
  const screen = await screenWithGrid(studio);
  const campaign = await studio.campaign({ sovPercent: 20, terminalIds: [screen.terminalId] });
  const material = (await studio.admin('POST', `/api/org/commercial/campaigns/${campaign.id}/materials`, { title: 'Peça por e-mail' })).body.material;
  const review = `/api/org/commercial/campaigns/${campaign.id}/materials/${material.id}/review`;
  const refused = await studio.admin('POST', review, { status: 'APPROVED' });
  assert.deepEqual([refused.status, refused.body.code], [400, 'MATERIAL_MEDIA_REQUIRED']);
  assert.equal((await studio.admin('POST', review, { status: 'APPROVED', mediaAssetId: 'de-outra-empresa' })).status, 400);
  assert.equal((await studio.admin('POST', review, { status: 'APPROVED', mediaAssetId: await studio.media('anuncio.png') })).status, 200);
  assert.equal((await studio.setStatus(campaign.id, 'ACTIVE')).status, 200);
  assert.equal((await ads(studio, screen)).length, 1);
}));

test('campanha agendada entra no ar sozinha no primeiro dia do período', () => withStudio({}, async (studio) => {
  const screen = await screenWithGrid(studio);
  const scheduled = async (fields) => {
    const campaign = await studio.campaign({ sovPercent: 20, terminalIds: [screen.terminalId], ...fields });
    await studio.approvedMaterial(campaign.id, await studio.media('anuncio.png'));
    return campaign.id;
  };
  const today = await scheduled({});
  const tomorrow = await scheduled({ startDate: brazilDate(1), endDate: brazilDate(5) });
  const over = await scheduled({ startDate: brazilDate(-5), endDate: brazilDate(-1) });
  await studio.runtime.activateDueCampaigns();
  const status = async (id) => (await get(studio.db, 'SELECT status FROM ad_campaigns WHERE id=?', [id])).status;
  assert.deepEqual([await status(today), await status(tomorrow), await status(over)], ['ACTIVE', 'SCHEDULED', 'SCHEDULED']);
  assert.ok((await ads(studio, screen)).every((item) => item.campaign_id === today));
  assert.equal((await ads(studio, screen)).length, 1);
  const history = await all(studio.db, "SELECT * FROM ad_campaign_history WHERE campaign_id=? AND from_status='SCHEDULED' AND to_status='ACTIVE'", [today]);
  assert.equal(history.length, 1);
  await studio.runtime.activateDueCampaigns();
  assert.equal((await all(studio.db, "SELECT id FROM ad_campaign_history WHERE campaign_id=? AND to_status='ACTIVE'", [today])).length, 1, 'não repete a ativação');
}));

test('duplicar e renovar preservam frequência e materiais aprovados', () => withStudio({}, async (studio) => {
  const mediaId = await studio.media('anuncio.png');
  const campaign = await studio.campaign({ sovPercent: 35 });
  await studio.approvedMaterial(campaign.id, mediaId);
  await run(studio.db, 'UPDATE ad_campaigns SET insert_every_n=4, auto_pause_on_goal=0 WHERE id=?', [campaign.id]);
  const base = `/api/org/commercial/campaigns/${campaign.id}`;
  const copies = [
    (await studio.admin('POST', `${base}/duplicate`, {})).body.campaign,
    (await studio.admin('POST', `${base}/renew`, { reuseApprovedMaterials: true })).body.campaign
  ];
  assert.deepEqual(copies.map((copy) => copy.status), ['DRAFT', 'SCHEDULED']);
  for (const copy of copies) {
    const row = await get(studio.db, 'SELECT sov_percent,insert_every_n,auto_pause_on_goal,pop_share_token FROM ad_campaigns WHERE id=?', [copy.id]);
    assert.deepEqual({ ...row }, { sov_percent: 35, insert_every_n: 4, auto_pause_on_goal: 0, pop_share_token: null });
    const materials = await all(studio.db, 'SELECT media_asset_id,status FROM ad_campaign_materials WHERE campaign_id=?', [copy.id]);
    assert.deepEqual(materials.map((row_) => ({ ...row_ })), [{ media_asset_id: mediaId, status: 'APPROVED' }]);
  }
  const fresh = (await studio.admin('POST', `${base}/renew`, {})).body.campaign;
  assert.equal(fresh.status, 'AWAITING_MATERIAL');
  assert.equal((await all(studio.db, 'SELECT id FROM ad_campaign_materials WHERE campaign_id=?', [fresh.id])).length, 0);
}));

test('renovar campanha por frequência sem arquivo aprovado pede material', () => withStudio({}, async (studio) => {
  const campaign = await studio.campaign({ sovPercent: 20 });
  const renewed = await studio.admin('POST', `/api/org/commercial/campaigns/${campaign.id}/renew`, { reuseApprovedMaterials: true });
  assert.equal(renewed.body.campaign.status, 'AWAITING_MATERIAL');
}));

test('tela inválida é recusada em vez de liberar a campanha para todas as telas', () => withStudio({}, async (studio) => {
  const screen = await screenWithGrid(studio);
  const created = await studio.admin('POST', '/api/org/commercial/campaigns', { name: 'X', terminalIds: ['tela-alheia'] });
  assert.deepEqual([created.status, created.body.code], [400, 'CAMPAIGN_SCREENS_INVALID']);
  const campaign = await studio.campaign({ terminalIds: [screen.terminalId] });
  const updated = await studio.admin('PATCH', `/api/org/commercial/campaigns/${campaign.id}`, { terminalIds: ['tela-alheia'] });
  assert.equal(updated.status, 400);
  assert.equal((await get(studio.db, 'SELECT terminal_ids_json FROM ad_campaigns WHERE id=?', [campaign.id])).terminal_ids_json, JSON.stringify([screen.terminalId]));
}));

test('contagem da meta usa índice que cobre campanha e empresa', () => withStudio({}, async (studio) => {
  const plan = await all(studio.db, 'EXPLAIN QUERY PLAN SELECT COUNT(*) AS cnt FROM playback_events WHERE organization_id=? AND campaign_id=?', ['o', 'c']);
  assert.match(plan.map((step) => step.detail).join('\n'), /COVERING INDEX/);
}));

test('campanha criada já com o arquivo nasce agendada e toca no mesmo dia, só nas telas escolhidas', () => withStudio({}, async (studio) => {
  const chosen = await screenWithGrid(studio, 'Escolhida');
  const other = await screenWithGrid(studio, 'Outra');
  const mediaAssetId = await studio.media('anuncio.png');
  const campaign = await studio.campaign({ sovPercent: 10, terminalIds: [chosen.terminalId], mediaAssetId });
  assert.equal(campaign.status, 'SCHEDULED');
  const materials = await all(studio.db, 'SELECT media_asset_id,status,title FROM ad_campaign_materials WHERE campaign_id=?', [campaign.id]);
  assert.deepEqual(materials.map((row) => ({ ...row })), [{ media_asset_id: mediaAssetId, status: 'APPROVED', title: 'anuncio.png' }]);
  await studio.runtime.activateDueCampaigns();
  assert.deepEqual((await ads(studio, chosen)).map((item) => item.media_id), [mediaAssetId]);
  assert.equal((await ads(studio, other)).length, 0);
}));

test('criar campanha com arquivo de outra empresa é recusado sem deixar campanha criada', () => withStudio({}, async (studio) => {
  const refused = await studio.admin('POST', '/api/org/commercial/campaigns', { name: 'Arquivo alheio', sovPercent: 10, mediaAssetId: 'inexistente' });
  assert.deepEqual([refused.status, refused.body.code], [400, 'MEDIA_NOT_FOUND']);
  assert.equal(await get(studio.db, "SELECT id FROM ad_campaigns WHERE name='Arquivo alheio'"), null);
}));

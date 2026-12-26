// Campanhas agendadas entram no ar sozinhas no primeiro dia do período (horário de Brasília).
// Só vale para as que tocam por frequência e têm arquivo aprovado; as de playlist dependem de "Publicar nas telas".
const { randomUUID } = require('node:crypto');
const { all, run, nowIso, withTransaction } = require('../db');

const CHECK_MS = 60_000;

async function activateDueCampaigns(db, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(now);
  const due = await all(db, `SELECT id,organization_id FROM ad_campaigns ac
    WHERE status='SCHEDULED' AND start_date<=? AND (end_date IS NULL OR end_date>=?)
      AND (COALESCE(sov_percent,0)>0 OR COALESCE(insert_every_n,0)>0)
      AND EXISTS (SELECT 1 FROM ad_campaign_materials m JOIN media_assets ma ON ma.id=m.media_asset_id
        WHERE m.campaign_id=ac.id AND m.status='APPROVED')`, [today, today]);
  let activated = 0;
  for (const campaign of due) {
    await withTransaction(db, async () => {
      const stamp = nowIso();
      const changed = await run(db, "UPDATE ad_campaigns SET status='ACTIVE',updated_at=? WHERE id=? AND status='SCHEDULED'", [stamp, campaign.id]);
      if (!changed.changes) return;
      await run(db, `INSERT INTO ad_campaign_history(id,organization_id,campaign_id,actor_user_id,actor_name,action,from_status,to_status,note,created_at)
        VALUES(?,?,?,NULL,'TecPlay','STATUS_CHANGED','SCHEDULED','ACTIVE','Início do período agendado',?)`, [randomUUID(), campaign.organization_id, campaign.id, stamp]);
      activated += 1;
    });
  }
  return { activated };
}

function startCampaignSchedule(db, { automatic = true } = {}) {
  let running = null;
  const check = () => {
    running ||= activateDueCampaigns(db)
      .catch((error) => { console.error('[TechPlay][CAMPAIGN_SCHEDULE]', error); return { activated: 0, failed: true }; })
      .finally(() => { running = null; });
    return running;
  };
  const timer = automatic ? setInterval(check, CHECK_MS) : null;
  timer?.unref?.();
  if (automatic) void check();
  return { check, stop: async () => { if (timer) clearInterval(timer); await running; } };
}

module.exports = { activateDueCampaigns, startCampaignSchedule };

-- Player observability: screen health, sync lifecycle and first-loss diagnostics.

alter table public.screens
  add column if not exists player_state text,
  add column if not exists sync_state text not null default 'IDLE',
  add column if not exists target_revision bigint,
  add column if not exists storage_free_bytes bigint,
  add column if not exists storage_total_bytes bigint,
  add column if not exists last_error_code text,
  add column if not exists last_error_asset_id text,
  add column if not exists last_error_message text,
  add column if not exists last_error_at timestamptz,
  add column if not exists last_sync_at timestamptz;

alter table public.screens
  drop constraint if exists screens_sync_state_check;
alter table public.screens
  add constraint screens_sync_state_check check (
    sync_state in ('IDLE','PENDING','PREPARING','DOWNLOADING','VERIFYING','READY','ACTIVATING','ACTIVE','FAILED','ROLLBACK')
  );

alter table public.screens
  drop constraint if exists screens_storage_free_nonnegative;
alter table public.screens
  add constraint screens_storage_free_nonnegative check (storage_free_bytes is null or storage_free_bytes >= 0);

alter table public.screens
  drop constraint if exists screens_storage_total_nonnegative;
alter table public.screens
  add constraint screens_storage_total_nonnegative check (storage_total_bytes is null or storage_total_bytes >= 0);

alter table public.deployments
  add column if not exists status text not null default 'PENDING',
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists activated_at timestamptz,
  add column if not exists failure_code text,
  add column if not exists failure_asset_id text,
  add column if not exists failure_message text,
  add column if not exists failure_at timestamptz;

alter table public.deployments
  drop constraint if exists deployments_status_check;
alter table public.deployments
  add constraint deployments_status_check check (
    status in ('PENDING','PREPARING','DOWNLOADING','VERIFYING','READY','ACTIVATING','ACTIVE','FAILED','ROLLBACK')
  );

create index if not exists deployments_screen_revision_idx
  on public.deployments(screen_id, revision desc);

-- Backfill deployments already known to be active before telemetry existed.
update public.deployments d
set status = 'ACTIVE',
    updated_at = now(),
    activated_at = coalesce(d.activated_at, s.last_seen_at, d.created_at)
from public.screens s
where s.id = d.screen_id
  and s.current_revision = d.revision
  and s.desired_revision = d.revision;

update public.screens
set sync_state = case
      when current_revision is not null and current_revision = desired_revision and desired_revision > 0 then 'ACTIVE'
      when desired_revision > 0 then 'PENDING'
      else 'IDLE'
    end,
    target_revision = nullif(desired_revision, 0),
    last_sync_at = case
      when current_revision is not null and current_revision = desired_revision and desired_revision > 0
        then coalesce(last_sync_at, last_seen_at)
      else last_sync_at
    end;

-- Immutable player proof-of-play ledger. Events are device-generated UUIDs so
-- retries/offline flushes remain idempotent.

create table if not exists public.playback_events (
  id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  screen_id uuid not null references public.screens(id) on delete cascade,
  revision bigint not null check (revision > 0),
  asset_id text not null check (char_length(asset_id) between 1 and 120),
  event_type text not null check (event_type in ('PLAY_STARTED','PLAY_COMPLETED','PLAY_FAILED')),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  error_code text,
  error_message text,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists playback_events_screen_occurred_idx
  on public.playback_events(screen_id, occurred_at desc);
create index if not exists playback_events_org_occurred_idx
  on public.playback_events(organization_id, occurred_at desc);
create index if not exists playback_events_revision_idx
  on public.playback_events(screen_id, revision, occurred_at desc);

alter table public.playback_events enable row level security;

drop policy if exists playback_events_select_members on public.playback_events;
create policy playback_events_select_members
on public.playback_events
for select
to authenticated
using (private.is_org_member(organization_id));

revoke all on public.playback_events from anon;
grant select on public.playback_events to authenticated;

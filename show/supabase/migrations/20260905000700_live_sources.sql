alter table public.media
  drop constraint if exists media_kind_check;

alter table public.media
  add constraint media_kind_check
  check (kind in ('image', 'video', 'live'));

alter table public.media
  add column if not exists source_url text,
  add column if not exists provider text,
  add column if not exists external_id text,
  add column if not exists stream_status text not null default 'unknown'
    check (stream_status in ('online', 'degraded', 'offline', 'ended', 'unknown')),
  add column if not exists last_checked_at timestamptz,
  add column if not exists source_metadata jsonb not null default '{}'::jsonb;

alter table public.media
  drop constraint if exists media_live_source_shape_check;

alter table public.media
  add constraint media_live_source_shape_check
  check (
    kind <> 'live'
    or (
      provider is not null
      and source_url is not null
      and length(trim(source_url)) > 0
      and public_url is not null
      and length(trim(public_url)) > 0
    )
  );

create index if not exists media_org_kind_idx
  on public.media(organization_id, kind, created_at desc);

create or replace function private.publish_playlist(p_screen_id uuid, p_playlist_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $$
declare
  current_user_id uuid := auth.uid();
  target_organization_id uuid;
  playlist_organization_id uuid;
  next_revision bigint;
  manifest_items jsonb;
  manifest_document jsonb;
begin
  if current_user_id is null then
    raise exception 'authentication required';
  end if;

  select organization_id
  into target_organization_id
  from public.screens
  where id = p_screen_id
    and organization_id is not null;

  if target_organization_id is null
     or not private.is_org_member(target_organization_id) then
    raise exception 'screen not found';
  end if;

  select organization_id
  into playlist_organization_id
  from public.playlists
  where id = p_playlist_id;

  if playlist_organization_id is distinct from target_organization_id then
    raise exception 'playlist and screen must belong to the same organization';
  end if;

  if not exists (
    select 1
    from public.playlist_items item
    where item.playlist_id = p_playlist_id
  ) then
    raise exception 'playlist is empty';
  end if;

  if exists (
    select 1
    from public.playlist_items item
    join public.media asset on asset.id = item.media_id
    where item.playlist_id = p_playlist_id
      and asset.kind <> 'live'
      and (
        asset.sha256 is null
        or length(asset.sha256) <> 64
        or asset.public_url is null
        or asset.public_url = ''
      )
  ) then
    raise exception 'playlist contains static media without sha256 or public url';
  end if;

  if exists (
    select 1
    from public.playlist_items item
    join public.media asset on asset.id = item.media_id
    where item.playlist_id = p_playlist_id
      and asset.kind = 'live'
      and (
        asset.public_url is null
        or asset.public_url = ''
        or item.duration_seconds is null
        or item.duration_seconds <= 0
      )
  ) then
    raise exception 'live items require a playback url and duration';
  end if;

  select coalesce(max(revision), 0) + 1
  into next_revision
  from public.deployments
  where screen_id = p_screen_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', asset.id::text,
        'type', asset.kind,
        'mode', case when asset.kind = 'live' then 'stream' else 'static' end,
        'url', asset.public_url,
        'sha256', case when asset.kind = 'live' then null else lower(asset.sha256) end,
        'durationSeconds', case
          when asset.kind = 'image' then coalesce(item.duration_seconds, 10)
          when asset.kind = 'live' then item.duration_seconds
          else item.duration_seconds
        end,
        'mimeType', case
          when asset.kind = 'live' then coalesce(asset.mime_type, 'application/x-mpegURL')
          else asset.mime_type
        end,
        'sizeBytes', case when asset.kind = 'live' then null else asset.size_bytes end,
        'provider', asset.provider,
        'externalId', asset.external_id
      )
      order by item.position
    ),
    '[]'::jsonb
  )
  into manifest_items
  from public.playlist_items item
  join public.media asset on asset.id = item.media_id
  where item.playlist_id = p_playlist_id;

  manifest_document := jsonb_build_object(
    'schema', 'show.manifest/v2',
    'revision', next_revision,
    'screenId', p_screen_id::text,
    'generatedAt', now(),
    'playlist', manifest_items
  );

  insert into public.deployments(
    organization_id,
    screen_id,
    playlist_id,
    revision,
    manifest,
    manifest_sha256
  ) values (
    target_organization_id,
    p_screen_id,
    p_playlist_id,
    next_revision,
    manifest_document,
    encode(digest(manifest_document::text, 'sha256'), 'hex')
  );

  update public.screens
  set desired_revision = next_revision
  where id = p_screen_id;

  return manifest_document;
end;
$$;

revoke all on function private.publish_playlist(uuid, uuid) from public;
revoke all on function private.publish_playlist(uuid, uuid) from anon;
grant execute on function private.publish_playlist(uuid, uuid) to authenticated;

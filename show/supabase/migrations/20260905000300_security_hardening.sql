create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon;
grant usage on schema private to authenticated;

create or replace function private.is_org_member(target_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.organization_members member
    where member.organization_id = target_organization_id
      and member.user_id = (select auth.uid())
  );
$$;
revoke all on function private.is_org_member(uuid) from public;
revoke all on function private.is_org_member(uuid) from anon;
grant execute on function private.is_org_member(uuid) to authenticated;

create or replace function private.bootstrap_user_organization()
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  current_user_id uuid := auth.uid();
  existing_organization_id uuid;
  new_organization_id uuid;
begin
  if current_user_id is null then
    raise exception 'authentication required';
  end if;

  select member.organization_id
  into existing_organization_id
  from public.organization_members member
  where member.user_id = current_user_id
  order by member.created_at asc
  limit 1;

  if existing_organization_id is not null then
    return existing_organization_id;
  end if;

  insert into public.organizations(name)
  values ('Minha organização')
  returning id into new_organization_id;

  insert into public.organization_members(organization_id, user_id, role)
  values (new_organization_id, current_user_id, 'owner');

  return new_organization_id;
end;
$$;
revoke all on function private.bootstrap_user_organization() from public;
revoke all on function private.bootstrap_user_organization() from anon;
grant execute on function private.bootstrap_user_organization() to authenticated;

create or replace function private.claim_screen(p_code text, p_name text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  current_user_id uuid := auth.uid();
  target_organization_id uuid;
  claimed_screen_id uuid;
begin
  if current_user_id is null then
    raise exception 'authentication required';
  end if;

  target_organization_id := private.bootstrap_user_organization();

  update public.screens
  set organization_id = target_organization_id,
      name = coalesce(nullif(trim(p_name), ''), 'Nova tela'),
      paired_at = now(),
      activation_code = null,
      activation_expires_at = null,
      status = 'unknown'
  where organization_id is null
    and activation_code = regexp_replace(p_code, '\D', '', 'g')
    and activation_expires_at > now()
  returning id into claimed_screen_id;

  if claimed_screen_id is null then
    raise exception 'activation code invalid or expired';
  end if;

  return claimed_screen_id;
end;
$$;
revoke all on function private.claim_screen(text, text) from public;
revoke all on function private.claim_screen(text, text) from anon;
grant execute on function private.claim_screen(text, text) to authenticated;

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
      and (
        asset.sha256 is null
        or length(asset.sha256) <> 64
        or asset.public_url is null
        or asset.public_url = ''
      )
  ) then
    raise exception 'playlist contains media without sha256 or public url';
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
        'url', asset.public_url,
        'sha256', lower(asset.sha256),
        'durationSeconds', case
          when asset.kind = 'image' then coalesce(item.duration_seconds, 10)
          else item.duration_seconds
        end,
        'mimeType', asset.mime_type,
        'sizeBytes', asset.size_bytes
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
    'schema', 'show.manifest/v1',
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

create or replace function public.bootstrap_user_organization()
returns uuid
language sql
volatile
security invoker
set search_path = pg_catalog, public
as $$
  select private.bootstrap_user_organization();
$$;
revoke all on function public.bootstrap_user_organization() from public;
revoke all on function public.bootstrap_user_organization() from anon;
grant execute on function public.bootstrap_user_organization() to authenticated;

create or replace function public.claim_screen(p_code text, p_name text)
returns uuid
language sql
volatile
security invoker
set search_path = pg_catalog, public
as $$
  select private.claim_screen(p_code, p_name);
$$;
revoke all on function public.claim_screen(text, text) from public;
revoke all on function public.claim_screen(text, text) from anon;
grant execute on function public.claim_screen(text, text) to authenticated;

create or replace function public.publish_playlist(p_screen_id uuid, p_playlist_id uuid)
returns jsonb
language sql
volatile
security invoker
set search_path = pg_catalog, public
as $$
  select private.publish_playlist(p_screen_id, p_playlist_id);
$$;
revoke all on function public.publish_playlist(uuid, uuid) from public;
revoke all on function public.publish_playlist(uuid, uuid) from anon;
grant execute on function public.publish_playlist(uuid, uuid) to authenticated;

drop policy if exists organizations_select_member on public.organizations;
create policy organizations_select_member
on public.organizations
for select
to authenticated
using (private.is_org_member(id));

drop policy if exists screens_select_member on public.screens;
create policy screens_select_member
on public.screens
for select
to authenticated
using (organization_id is not null and private.is_org_member(organization_id));

drop policy if exists screens_update_member on public.screens;
create policy screens_update_member
on public.screens
for update
to authenticated
using (organization_id is not null and private.is_org_member(organization_id))
with check (organization_id is not null and private.is_org_member(organization_id));

drop policy if exists media_select_member on public.media;
create policy media_select_member
on public.media
for select
to authenticated
using (private.is_org_member(organization_id));

drop policy if exists media_insert_member on public.media;
create policy media_insert_member
on public.media
for insert
to authenticated
with check (private.is_org_member(organization_id));

drop policy if exists media_update_member on public.media;
create policy media_update_member
on public.media
for update
to authenticated
using (private.is_org_member(organization_id))
with check (private.is_org_member(organization_id));

drop policy if exists media_delete_member on public.media;
create policy media_delete_member
on public.media
for delete
to authenticated
using (private.is_org_member(organization_id));

drop policy if exists playlists_select_member on public.playlists;
create policy playlists_select_member
on public.playlists
for select
to authenticated
using (private.is_org_member(organization_id));

drop policy if exists playlists_insert_member on public.playlists;
create policy playlists_insert_member
on public.playlists
for insert
to authenticated
with check (private.is_org_member(organization_id));

drop policy if exists playlists_update_member on public.playlists;
create policy playlists_update_member
on public.playlists
for update
to authenticated
using (private.is_org_member(organization_id))
with check (private.is_org_member(organization_id));

drop policy if exists playlists_delete_member on public.playlists;
create policy playlists_delete_member
on public.playlists
for delete
to authenticated
using (private.is_org_member(organization_id));

drop policy if exists playlist_items_select_member on public.playlist_items;
create policy playlist_items_select_member
on public.playlist_items
for select
to authenticated
using (
  exists (
    select 1
    from public.playlists playlist
    where playlist.id = playlist_items.playlist_id
      and private.is_org_member(playlist.organization_id)
  )
);

drop policy if exists playlist_items_insert_member on public.playlist_items;
create policy playlist_items_insert_member
on public.playlist_items
for insert
to authenticated
with check (
  exists (
    select 1
    from public.playlists playlist
    where playlist.id = playlist_items.playlist_id
      and private.is_org_member(playlist.organization_id)
  )
);

drop policy if exists playlist_items_update_member on public.playlist_items;
create policy playlist_items_update_member
on public.playlist_items
for update
to authenticated
using (
  exists (
    select 1
    from public.playlists playlist
    where playlist.id = playlist_items.playlist_id
      and private.is_org_member(playlist.organization_id)
  )
)
with check (
  exists (
    select 1
    from public.playlists playlist
    where playlist.id = playlist_items.playlist_id
      and private.is_org_member(playlist.organization_id)
  )
);

drop policy if exists playlist_items_delete_member on public.playlist_items;
create policy playlist_items_delete_member
on public.playlist_items
for delete
to authenticated
using (
  exists (
    select 1
    from public.playlists playlist
    where playlist.id = playlist_items.playlist_id
      and private.is_org_member(playlist.organization_id)
  )
);

drop policy if exists deployments_select_member on public.deployments;
create policy deployments_select_member
on public.deployments
for select
to authenticated
using (private.is_org_member(organization_id));

drop function public.is_org_member(uuid);

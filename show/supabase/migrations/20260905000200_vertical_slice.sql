alter table public.screens
  alter column organization_id drop not null,
  add column if not exists device_id text unique,
  add column if not exists device_secret_hash text,
  add column if not exists activation_expires_at timestamptz,
  add column if not exists paired_at timestamptz,
  add column if not exists desired_revision bigint not null default 0;

alter table public.media
  add column if not exists public_url text;

create table if not exists public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','admin','editor','viewer')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create index if not exists organization_members_user_idx on public.organization_members(user_id);

create or replace function public.is_org_member(target_organization_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_members member
    where member.organization_id = target_organization_id
      and member.user_id = (select auth.uid())
  );
$$;
revoke all on function public.is_org_member(uuid) from public;
grant execute on function public.is_org_member(uuid) to authenticated;

create or replace function public.bootstrap_user_organization()
returns uuid language plpgsql security definer set search_path = public as $$
declare
  current_user_id uuid := auth.uid();
  existing_organization_id uuid;
  new_organization_id uuid;
begin
  if current_user_id is null then raise exception 'authentication required'; end if;
  select member.organization_id into existing_organization_id
  from public.organization_members member
  where member.user_id = current_user_id
  order by member.created_at asc limit 1;
  if existing_organization_id is not null then return existing_organization_id; end if;
  insert into public.organizations(name) values ('Minha organização') returning id into new_organization_id;
  insert into public.organization_members(organization_id,user_id,role) values (new_organization_id,current_user_id,'owner');
  return new_organization_id;
end;
$$;
revoke all on function public.bootstrap_user_organization() from public;
grant execute on function public.bootstrap_user_organization() to authenticated;

create or replace function public.claim_screen(p_code text, p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  current_user_id uuid := auth.uid();
  target_organization_id uuid;
  claimed_screen_id uuid;
begin
  if current_user_id is null then raise exception 'authentication required'; end if;
  target_organization_id := public.bootstrap_user_organization();
  update public.screens
  set organization_id=target_organization_id,
      name=coalesce(nullif(trim(p_name),''),'Nova tela'),
      paired_at=now(), activation_code=null, activation_expires_at=null, status='unknown'
  where organization_id is null
    and activation_code = regexp_replace(p_code,'\D','','g')
    and activation_expires_at > now()
  returning id into claimed_screen_id;
  if claimed_screen_id is null then raise exception 'activation code invalid or expired'; end if;
  return claimed_screen_id;
end;
$$;
revoke all on function public.claim_screen(text,text) from public;
grant execute on function public.claim_screen(text,text) to authenticated;

create or replace function public.publish_playlist(p_screen_id uuid, p_playlist_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  current_user_id uuid := auth.uid();
  target_organization_id uuid;
  playlist_organization_id uuid;
  next_revision bigint;
  manifest_items jsonb;
  manifest_document jsonb;
begin
  if current_user_id is null then raise exception 'authentication required'; end if;
  select organization_id into target_organization_id from public.screens where id=p_screen_id and organization_id is not null;
  if target_organization_id is null or not public.is_org_member(target_organization_id) then raise exception 'screen not found'; end if;
  select organization_id into playlist_organization_id from public.playlists where id=p_playlist_id;
  if playlist_organization_id is distinct from target_organization_id then raise exception 'playlist and screen must belong to the same organization'; end if;
  if not exists(select 1 from public.playlist_items item where item.playlist_id=p_playlist_id) then raise exception 'playlist is empty'; end if;
  if exists(
    select 1 from public.playlist_items item join public.media asset on asset.id=item.media_id
    where item.playlist_id=p_playlist_id and (asset.sha256 is null or length(asset.sha256)<>64 or asset.public_url is null or asset.public_url='')
  ) then raise exception 'playlist contains media without sha256 or public url'; end if;
  select coalesce(max(revision),0)+1 into next_revision from public.deployments where screen_id=p_screen_id;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id',asset.id::text,'type',asset.kind,'url',asset.public_url,'sha256',lower(asset.sha256),
      'durationSeconds',case when asset.kind='image' then coalesce(item.duration_seconds,10) else item.duration_seconds end,
      'mimeType',asset.mime_type,'sizeBytes',asset.size_bytes
    ) order by item.position),'[]'::jsonb)
  into manifest_items
  from public.playlist_items item join public.media asset on asset.id=item.media_id
  where item.playlist_id=p_playlist_id;
  manifest_document := jsonb_build_object('schema','show.manifest/v1','revision',next_revision,'screenId',p_screen_id::text,'generatedAt',now(),'playlist',manifest_items);
  insert into public.deployments(organization_id,screen_id,playlist_id,revision,manifest,manifest_sha256)
  values(target_organization_id,p_screen_id,p_playlist_id,next_revision,manifest_document,encode(digest(manifest_document::text,'sha256'),'hex'));
  update public.screens set desired_revision=next_revision where id=p_screen_id;
  return manifest_document;
end;
$$;
revoke all on function public.publish_playlist(uuid,uuid) from public;
grant execute on function public.publish_playlist(uuid,uuid) to authenticated;

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.screens enable row level security;
alter table public.media enable row level security;
alter table public.playlists enable row level security;
alter table public.playlist_items enable row level security;
alter table public.deployments enable row level security;

drop policy if exists organizations_select_member on public.organizations;
create policy organizations_select_member on public.organizations for select to authenticated using(public.is_org_member(id));
drop policy if exists organization_members_select_self on public.organization_members;
create policy organization_members_select_self on public.organization_members for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists screens_select_member on public.screens;
create policy screens_select_member on public.screens for select to authenticated using(organization_id is not null and public.is_org_member(organization_id));
drop policy if exists screens_update_member on public.screens;
create policy screens_update_member on public.screens for update to authenticated using(organization_id is not null and public.is_org_member(organization_id)) with check(organization_id is not null and public.is_org_member(organization_id));
drop policy if exists media_select_member on public.media;
create policy media_select_member on public.media for select to authenticated using(public.is_org_member(organization_id));
drop policy if exists media_insert_member on public.media;
create policy media_insert_member on public.media for insert to authenticated with check(public.is_org_member(organization_id));
drop policy if exists media_update_member on public.media;
create policy media_update_member on public.media for update to authenticated using(public.is_org_member(organization_id)) with check(public.is_org_member(organization_id));
drop policy if exists media_delete_member on public.media;
create policy media_delete_member on public.media for delete to authenticated using(public.is_org_member(organization_id));
drop policy if exists playlists_select_member on public.playlists;
create policy playlists_select_member on public.playlists for select to authenticated using(public.is_org_member(organization_id));
drop policy if exists playlists_insert_member on public.playlists;
create policy playlists_insert_member on public.playlists for insert to authenticated with check(public.is_org_member(organization_id));
drop policy if exists playlists_update_member on public.playlists;
create policy playlists_update_member on public.playlists for update to authenticated using(public.is_org_member(organization_id)) with check(public.is_org_member(organization_id));
drop policy if exists playlists_delete_member on public.playlists;
create policy playlists_delete_member on public.playlists for delete to authenticated using(public.is_org_member(organization_id));
drop policy if exists playlist_items_select_member on public.playlist_items;
create policy playlist_items_select_member on public.playlist_items for select to authenticated using(exists(select 1 from public.playlists playlist where playlist.id=playlist_items.playlist_id and public.is_org_member(playlist.organization_id)));
drop policy if exists playlist_items_insert_member on public.playlist_items;
create policy playlist_items_insert_member on public.playlist_items for insert to authenticated with check(exists(select 1 from public.playlists playlist where playlist.id=playlist_items.playlist_id and public.is_org_member(playlist.organization_id)));
drop policy if exists playlist_items_update_member on public.playlist_items;
create policy playlist_items_update_member on public.playlist_items for update to authenticated using(exists(select 1 from public.playlists playlist where playlist.id=playlist_items.playlist_id and public.is_org_member(playlist.organization_id))) with check(exists(select 1 from public.playlists playlist where playlist.id=playlist_items.playlist_id and public.is_org_member(playlist.organization_id)));
drop policy if exists playlist_items_delete_member on public.playlist_items;
create policy playlist_items_delete_member on public.playlist_items for delete to authenticated using(exists(select 1 from public.playlists playlist where playlist.id=playlist_items.playlist_id and public.is_org_member(playlist.organization_id)));
drop policy if exists deployments_select_member on public.deployments;
create policy deployments_select_member on public.deployments for select to authenticated using(public.is_org_member(organization_id));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('media','media',true,1073741824,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm']::text[])
on conflict(id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists media_bucket_select_member on storage.objects;
create policy media_bucket_select_member on storage.objects for select to authenticated using(bucket_id='media' and exists(select 1 from public.organization_members member where member.user_id=(select auth.uid()) and member.organization_id::text=(storage.foldername(name))[1]));
drop policy if exists media_bucket_insert_member on storage.objects;
create policy media_bucket_insert_member on storage.objects for insert to authenticated with check(bucket_id='media' and exists(select 1 from public.organization_members member where member.user_id=(select auth.uid()) and member.organization_id::text=(storage.foldername(name))[1]));
drop policy if exists media_bucket_update_member on storage.objects;
create policy media_bucket_update_member on storage.objects for update to authenticated using(bucket_id='media' and exists(select 1 from public.organization_members member where member.user_id=(select auth.uid()) and member.organization_id::text=(storage.foldername(name))[1])) with check(bucket_id='media' and exists(select 1 from public.organization_members member where member.user_id=(select auth.uid()) and member.organization_id::text=(storage.foldername(name))[1]));
drop policy if exists media_bucket_delete_member on storage.objects;
create policy media_bucket_delete_member on storage.objects for delete to authenticated using(bucket_id='media' and exists(select 1 from public.organization_members member where member.user_id=(select auth.uid()) and member.organization_id::text=(storage.foldername(name))[1]));

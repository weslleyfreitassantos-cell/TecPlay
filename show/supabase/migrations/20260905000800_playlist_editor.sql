create or replace function private.update_playlist(
  p_playlist_id uuid,
  p_name text,
  p_items jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  current_user_id uuid := auth.uid();
  playlist_organization_id uuid;
  normalized_name text := trim(coalesce(p_name, ''));
  item_record record;
  target_media_id uuid;
  target_media_kind text;
  target_duration integer;
begin
  if current_user_id is null then
    raise exception 'authentication required';
  end if;

  select organization_id
  into playlist_organization_id
  from public.playlists
  where id = p_playlist_id;

  if playlist_organization_id is null
     or not private.is_org_member(playlist_organization_id) then
    raise exception 'playlist not found';
  end if;

  if normalized_name = '' then
    raise exception 'playlist name is required';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'playlist requires at least one item';
  end if;

  if jsonb_array_length(p_items) > 500 then
    raise exception 'playlist exceeds 500 items';
  end if;

  update public.playlists
  set name = normalized_name,
      updated_at = now()
  where id = p_playlist_id;

  delete from public.playlist_items
  where playlist_id = p_playlist_id;

  for item_record in
    select value, ordinality
    from jsonb_array_elements(p_items) with ordinality as entry(value, ordinality)
  loop
    target_media_id := nullif(item_record.value ->> 'mediaId', '')::uuid;

    select kind
    into target_media_kind
    from public.media
    where id = target_media_id
      and organization_id = playlist_organization_id;

    if target_media_kind is null then
      raise exception 'media does not belong to playlist organization';
    end if;

    if item_record.value ? 'durationSeconds'
       and jsonb_typeof(item_record.value -> 'durationSeconds') <> 'null' then
      target_duration := (item_record.value ->> 'durationSeconds')::integer;
    else
      target_duration := null;
    end if;

    if target_media_kind = 'image' and target_duration is null then
      target_duration := 10;
    end if;

    if target_media_kind = 'live' and target_duration is null then
      raise exception 'live items require duration';
    end if;

    if target_duration is not null
       and (target_duration < 1 or target_duration > 86400) then
      raise exception 'duration must be between 1 and 86400 seconds';
    end if;

    insert into public.playlist_items(
      playlist_id,
      media_id,
      position,
      duration_seconds
    ) values (
      p_playlist_id,
      target_media_id,
      item_record.ordinality - 1,
      target_duration
    );
  end loop;
end;
$$;

revoke all on function private.update_playlist(uuid, text, jsonb) from public;
revoke all on function private.update_playlist(uuid, text, jsonb) from anon;
grant execute on function private.update_playlist(uuid, text, jsonb) to authenticated;

create or replace function public.update_playlist(
  p_playlist_id uuid,
  p_name text,
  p_items jsonb
)
returns void
language sql
volatile
security invoker
set search_path = pg_catalog, public
as $$
  select private.update_playlist(p_playlist_id, p_name, p_items);
$$;

revoke all on function public.update_playlist(uuid, text, jsonb) from public;
revoke all on function public.update_playlist(uuid, text, jsonb) from anon;
grant execute on function public.update_playlist(uuid, text, jsonb) to authenticated;

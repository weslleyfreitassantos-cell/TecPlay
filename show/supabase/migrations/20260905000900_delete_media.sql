create or replace function public.delete_media(p_media_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_organization_id uuid;
  target_name text;
  target_kind text;
  target_storage_path text;
  blocking_playlists text[];
begin
  select organization_id, name, kind, storage_path
  into target_organization_id, target_name, target_kind, target_storage_path
  from public.media
  where id = p_media_id
  for update;

  if target_organization_id is null
     or not private.is_org_member(target_organization_id) then
    raise exception 'media not found';
  end if;

  select array_agg(distinct playlist.name order by playlist.name)
  into blocking_playlists
  from public.playlist_items item
  join public.playlists playlist on playlist.id = item.playlist_id
  where item.media_id = p_media_id;

  if coalesce(array_length(blocking_playlists, 1), 0) > 0 then
    return jsonb_build_object(
      'ok', false,
      'error', 'media_in_use',
      'playlists', to_jsonb(blocking_playlists)
    );
  end if;

  delete from public.media where id = p_media_id;

  return jsonb_build_object(
    'ok', true,
    'mediaId', p_media_id,
    'name', target_name,
    'kind', target_kind,
    'storagePath', target_storage_path,
    'retainedForPublishedRevisions', true
  );
end;
$$;

revoke all on function public.delete_media(uuid) from public;
revoke all on function public.delete_media(uuid) from anon;
grant execute on function public.delete_media(uuid) to authenticated;

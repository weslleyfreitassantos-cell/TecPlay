create index if not exists deployments_organization_idx
  on public.deployments(organization_id);

create index if not exists deployments_playlist_idx
  on public.deployments(playlist_id);

create index if not exists playlist_items_media_idx
  on public.playlist_items(media_id);

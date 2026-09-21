create extension if not exists pgcrypto;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.screens (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  activation_code text unique,
  status text not null default 'unknown' check (status in ('online','degraded','offline','unknown')),
  player_version text,
  current_revision bigint,
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.media (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('image','video')),
  storage_path text not null,
  mime_type text,
  size_bytes bigint,
  sha256 text,
  created_at timestamptz not null default now()
);

create table public.playlists (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.playlist_items (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references public.playlists(id) on delete cascade,
  media_id uuid not null references public.media(id) on delete cascade,
  position integer not null check (position >= 0),
  duration_seconds integer check (duration_seconds is null or duration_seconds > 0),
  unique (playlist_id, position)
);

create table public.deployments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  screen_id uuid not null references public.screens(id) on delete cascade,
  playlist_id uuid not null references public.playlists(id) on delete restrict,
  revision bigint not null,
  manifest jsonb not null,
  manifest_sha256 text,
  created_at timestamptz not null default now(),
  unique (screen_id, revision)
);

create index screens_org_idx on public.screens(organization_id);
create index media_org_idx on public.media(organization_id);
create index playlists_org_idx on public.playlists(organization_id);
create index deployments_screen_revision_idx on public.deployments(screen_id, revision desc);

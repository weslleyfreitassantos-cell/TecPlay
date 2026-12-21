const fs = require('node:fs');
const path = require('node:path');
const sqlite3 = require('sqlite3').verbose();
const { AsyncLocalStorage } = require('node:async_hooks');
const transactionContext = new AsyncLocalStorage();
const transactionQueues = new WeakMap();

const SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','CANCELLED')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  customer_id TEXT REFERENCES customers(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('SUPER_ADMIN','TENANT_ADMIN')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED')),
  avatar_data TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS google_login_identities (
  subject TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user ON password_reset_tokens(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS company_handoffs (
  code_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('SUPER_ADMIN','TENANT_ADMIN')),
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  hostname TEXT NOT NULL,
  origin TEXT NOT NULL,
  tab_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_company_handoffs_expiry ON company_handoffs(expires_at);

CREATE TABLE IF NOT EXISTS licenses (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  license_number TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE','PENDING','ACTIVE','SUSPENDED','EXPIRED','REVOKED')),
  valid_from TEXT,
  valid_until TEXT,
  activated_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS terminals (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  license_id TEXT NOT NULL REFERENCES licenses(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  description TEXT,
  location_label TEXT,
  latitude REAL,
  longitude REAL,
  location_updated_at TEXT,
  location_source TEXT CHECK (location_source IS NULL OR location_source IN ('MANUAL')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','INACTIVE')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  customer_id TEXT REFERENCES customers(id) ON DELETE RESTRICT,
  terminal_id TEXT REFERENCES terminals(id) ON DELETE SET NULL,
  device_uuid TEXT NOT NULL UNIQUE,
  manufacturer TEXT NOT NULL,
  model TEXT NOT NULL,
  android_version TEXT NOT NULL,
  app_version TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','AUTHORIZED','REVOKED','OFFLINE')),
  last_seen_at TEXT,
  last_ip_address TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS remote_device_settings (
  terminal_id TEXT PRIMARY KEY REFERENCES terminals(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 0,
  telemetry_json TEXT,
  reported_at TEXT
);
CREATE TABLE IF NOT EXISTS remote_device_commands (
  id TEXT PRIMARY KEY,
  terminal_id TEXT NOT NULL REFERENCES terminals(id) ON DELETE CASCADE,
  command TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  result_json TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  dispatched_at TEXT,
  completed_at TEXT
);
CREATE TABLE IF NOT EXISTS remote_device_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  terminal_id TEXT NOT NULL REFERENCES terminals(id) ON DELETE CASCADE,
  telemetry_json TEXT NOT NULL,
  reported_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_remote_samples_terminal ON remote_device_samples(terminal_id, reported_at DESC);
CREATE INDEX IF NOT EXISTS idx_remote_commands_terminal ON remote_device_commands(terminal_id, created_at DESC);
CREATE TABLE IF NOT EXISTS remote_agent_tokens (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  scopes_json TEXT NOT NULL DEFAULT '["read"]',
  tools_json TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_remote_agent_org ON remote_agent_tokens(organization_id);

CREATE TABLE IF NOT EXISTS activation_requests (
  id TEXT PRIMARY KEY,
  device_uuid TEXT NOT NULL REFERENCES devices(device_uuid) ON DELETE CASCADE,
  activation_code TEXT NOT NULL UNIQUE,
  manufacturer TEXT NOT NULL,
  model TEXT NOT NULL,
  android_version TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACTIVATED','EXPIRED','CANCELLED')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  activated_at TEXT
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  reason TEXT,
  metadata TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  parent_organization_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT,
  type TEXT NOT NULL DEFAULT 'CUSTOMER' CHECK (type IN ('PLATFORM','CUSTOMER','LINKED')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','CANCELLED')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memberships (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('ADMIN','EDITOR','VIEWER')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, organization_id)
);

CREATE TABLE IF NOT EXISTS access_links (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS organization_entitlements (
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  feature TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  PRIMARY KEY (organization_id, feature)
);

CREATE TABLE IF NOT EXISTS organization_permissions (
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  permission TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  PRIMARY KEY (organization_id, permission)
);

CREATE TABLE IF NOT EXISTS media_folders (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES media_folders(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, parent_id, name)
);

CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  folder_id TEXT REFERENCES media_folders(id) ON DELETE SET NULL,
  source_type TEXT NOT NULL DEFAULT 'UPLOAD' CHECK (source_type IN ('UPLOAD','TECH_REDES','GOOGLE_DRIVE','YOUTUBE','RSS','INSTAGRAM','OTHER')),
  media_type TEXT NOT NULL CHECK (media_type IN ('IMAGE','VIDEO','AUDIO','FILE')),
  original_filename TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  duration REAL,
  remote_source_id TEXT,
  remote_file_id TEXT,
  remote_public_token TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS playlists (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  playback_mode TEXT NOT NULL DEFAULT 'LOOP' CHECK (playback_mode IN ('LOOP','RANDOM')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ARCHIVED')),
  version INTEGER NOT NULL DEFAULT 1,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS playlist_items (
  id TEXT PRIMARY KEY,
  playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  media_asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
  drive_folder_instance_id TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  duration_seconds REAL,
  muted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS playlist_google_drive_sources (
  id TEXT PRIMARY KEY,
  playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL,
  source_name TEXT,
  playback_mode TEXT NOT NULL DEFAULT 'ALL' CHECK (playback_mode IN ('ALL','ONE_PER_TURN')),
  items_per_turn INTEGER NOT NULL DEFAULT 0,
  muted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (playlist_id, source_id)
);

CREATE TABLE IF NOT EXISTS playlist_google_drive_instances (
  id TEXT PRIMARY KEY,
  playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL,
  source_name TEXT,
  playback_mode TEXT NOT NULL DEFAULT 'ALL' CHECK (playback_mode IN ('ALL','ONE_PER_TURN')),
  items_per_turn INTEGER NOT NULL DEFAULT 0,
  muted INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS playback_events (
  id TEXT PRIMARY KEY,
  client_event_id TEXT UNIQUE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  terminal_id TEXT NOT NULL REFERENCES terminals(id) ON DELETE CASCADE,
  device_uuid TEXT NOT NULL,
  playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  playlist_item_id TEXT NOT NULL REFERENCES playlist_items(id) ON DELETE CASCADE,
  media_asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
  played_at TEXT NOT NULL,
  duration_seconds REAL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS terminal_playlist_assignments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  terminal_id TEXT NOT NULL REFERENCES terminals(id) ON DELETE CASCADE,
  playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE RESTRICT,
  assigned_at TEXT NOT NULL,
  assigned_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))
);

CREATE TABLE IF NOT EXISTS white_label_profiles (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT 'TecPlay',
  slug TEXT NOT NULL,
  application_id TEXT NOT NULL UNIQUE,
  application_id_locked_at TEXT,
  primary_color TEXT NOT NULL DEFAULT '#E31B23',
  background_color TEXT NOT NULL DEFAULT '#101114',
  version_name TEXT NOT NULL DEFAULT '1.0.0',
  version_code INTEGER NOT NULL DEFAULT 1,
  logo_path TEXT,
  logo_original_path TEXT,
  logo_transparent_path TEXT,
  logo_source TEXT NOT NULL DEFAULT 'ORIGINAL',
  logo_transparency_confidence REAL,
  logo_transparency_status TEXT NOT NULL DEFAULT 'UNKNOWN',
  icon_path TEXT,
  tv_banner_path TEXT,
  splash_path TEXT,
  logo_kind TEXT NOT NULL DEFAULT 'DEFAULT',
  icon_kind TEXT NOT NULL DEFAULT 'DEFAULT',
  tv_banner_kind TEXT NOT NULL DEFAULT 'DEFAULT',
  splash_kind TEXT NOT NULL DEFAULT 'DEFAULT',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS studio_branding_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  login_logo_original_path TEXT,
  login_logo_processed_path TEXT,
  login_logo_active_variant TEXT NOT NULL DEFAULT 'DEFAULT' CHECK (login_logo_active_variant IN ('DEFAULT','ORIGINAL','TRANSPARENT')),
  login_logo_transparency_status TEXT NOT NULL DEFAULT 'UNKNOWN',
  login_logo_transparency_confidence REAL,
  studio_logo_original_path TEXT,
  studio_logo_processed_path TEXT,
  studio_logo_active_variant TEXT NOT NULL DEFAULT 'DEFAULT' CHECK (studio_logo_active_variant IN ('DEFAULT','ORIGINAL','TRANSPARENT')),
  studio_logo_transparency_status TEXT NOT NULL DEFAULT 'UNKNOWN',
  studio_logo_transparency_confidence REAL,
  login_background_mode TEXT NOT NULL DEFAULT 'SOLID' CHECK (login_background_mode IN ('SOLID','IMAGE','IMAGE_GRADIENT')),
  login_background_color TEXT NOT NULL DEFAULT '#0A111E',
  login_background_color2 TEXT NOT NULL DEFAULT '#101114',
  login_background_direction TEXT NOT NULL DEFAULT 'to right',
  login_background_overlay_opacity REAL NOT NULL DEFAULT 0.35,
  login_background_image_original_path TEXT,
  login_background_image_path TEXT,
  login_card_mode TEXT NOT NULL DEFAULT 'TRANSPARENT' CHECK (login_card_mode IN ('TRANSPARENT','SOLID')),
  login_card_color TEXT NOT NULL DEFAULT '#E7EDF3',
  studio_primary_color TEXT NOT NULL DEFAULT '#2B6FD6',
  favicon_path TEXT,
  site_title TEXT,
  logo_color TEXT,
  system_palette_json TEXT,
  updated_at TEXT,
  updated_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS organization_domains (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  hostname TEXT NOT NULL UNIQUE,
  domain_type TEXT NOT NULL DEFAULT 'SUBDOMAIN' CHECK (domain_type IN ('SUBDOMAIN','ROOT')),
  target_host TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','VERIFIED','ERROR')),
  last_error TEXT,
  verified_at TEXT,
  last_checked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_organization_domains_hostname ON organization_domains(hostname COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS organization_branding_settings (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  login_logo_original_path TEXT,
  login_logo_processed_path TEXT,
  login_logo_active_variant TEXT NOT NULL DEFAULT 'DEFAULT' CHECK (login_logo_active_variant IN ('DEFAULT','ORIGINAL','TRANSPARENT')),
  login_logo_transparency_status TEXT NOT NULL DEFAULT 'UNKNOWN',
  login_logo_transparency_confidence REAL,
  studio_logo_original_path TEXT,
  studio_logo_processed_path TEXT,
  studio_logo_active_variant TEXT NOT NULL DEFAULT 'DEFAULT' CHECK (studio_logo_active_variant IN ('DEFAULT','ORIGINAL','TRANSPARENT')),
  studio_logo_transparency_status TEXT NOT NULL DEFAULT 'UNKNOWN',
  studio_logo_transparency_confidence REAL,
  login_background_mode TEXT NOT NULL DEFAULT 'SOLID' CHECK (login_background_mode IN ('SOLID','IMAGE','IMAGE_GRADIENT')),
  login_background_color TEXT NOT NULL DEFAULT '#0A111E',
  login_background_color2 TEXT NOT NULL DEFAULT '#101114',
  login_background_direction TEXT NOT NULL DEFAULT 'to right',
  login_background_overlay_opacity REAL NOT NULL DEFAULT 0.35,
  login_background_image_original_path TEXT,
  login_background_image_path TEXT,
  login_card_mode TEXT NOT NULL DEFAULT 'TRANSPARENT' CHECK (login_card_mode IN ('TRANSPARENT','SOLID')),
  login_card_color TEXT NOT NULL DEFAULT '#E7EDF3',
  studio_primary_color TEXT NOT NULL DEFAULT '#2B6FD6',
  favicon_path TEXT,
  logo_color TEXT,
  system_palette_json TEXT,
  updated_at TEXT,
  updated_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS organization_branding_inheritance (
  organization_id TEXT PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  source_organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  updated_at TEXT NOT NULL,
  updated_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  CHECK (organization_id <> source_organization_id)
);

CREATE TABLE IF NOT EXISTS android_build_jobs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  white_label_profile_id TEXT NOT NULL REFERENCES white_label_profiles(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('QUEUED','BUILDING','SUCCESS','FAILED')),
  application_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  version_name TEXT NOT NULL,
  version_code INTEGER NOT NULL,
  core_version TEXT NOT NULL DEFAULT '0.1.0',
  progress_percent INTEGER NOT NULL DEFAULT 0,
  progress_phase TEXT NOT NULL DEFAULT 'Aguardando início',
  started_at TEXT,
  finished_at TEXT,
  artifact_path TEXT,
  artifact_filename TEXT,
  artifact_size INTEGER,
  artifact_sha256 TEXT,
  build_log_path TEXT,
  error_summary TEXT,
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS external_content_folders (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'RSS' CHECK (content_type IN ('RSS')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, name)
);

CREATE TABLE IF NOT EXISTS external_content_sources (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  folder_id TEXT REFERENCES external_content_folders(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'RSS' CHECK (content_type IN ('RSS')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Recursos dos módulos nativos do TecPlay. A tabela guarda somente a
-- configuração criada pela organização; arquivos e credenciais de serviços
-- externos continuam fora deste banco e não são compartilhados com o TecRedes.
CREATE TABLE IF NOT EXISTS techplay_module_resources (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  module_key TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  name TEXT NOT NULL,
  url TEXT,
  identifier TEXT,
  config_json TEXT,
  schedule_json TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS playlist_techplay_module_resources (
  id TEXT PRIMARY KEY,
  playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  resource_id TEXT NOT NULL REFERENCES techplay_module_resources(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  duration_seconds REAL,
  zone_id TEXT NOT NULL DEFAULT 'main',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (playlist_id, resource_id)
);

CREATE TABLE IF NOT EXISTS playlist_music_resource_items (
  id TEXT PRIMARY KEY,
  playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  resource_id TEXT NOT NULL REFERENCES techplay_module_resources(id) ON DELETE CASCADE,
  playlist_item_id TEXT NOT NULL REFERENCES playlist_items(id) ON DELETE CASCADE,
  UNIQUE (resource_id, playlist_item_id)
);

CREATE TABLE IF NOT EXISTS news_items (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  template_key TEXT NOT NULL DEFAULT 'editorial',
  name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  subtitle TEXT,
  logo_asset_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  background_asset_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  source_id TEXT REFERENCES external_content_sources(id) ON DELETE SET NULL,
  font_family TEXT NOT NULL DEFAULT 'Arial',
  font_size INTEGER NOT NULL DEFAULT 38,
  logo_size INTEGER NOT NULL DEFAULT 64,
  accent_color TEXT NOT NULL DEFAULT '#70B300',
  text_color TEXT NOT NULL DEFAULT '#FFFFFF',
  duration_seconds REAL NOT NULL DEFAULT 10,
  favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1)),
  rendered_asset_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  config_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_customer ON users(customer_id);
CREATE INDEX IF NOT EXISTS idx_licenses_customer_status ON licenses(customer_id, status);
CREATE INDEX IF NOT EXISTS idx_terminals_customer_status ON terminals(customer_id, status);
CREATE INDEX IF NOT EXISTS idx_devices_customer_status ON devices(customer_id, status);
CREATE INDEX IF NOT EXISTS idx_activation_requests_status ON activation_requests(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_audit_customer_created ON audit_logs(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_assets_org_sha ON media_assets(organization_id, sha256);
CREATE INDEX IF NOT EXISTS idx_media_folders_org_parent ON media_folders(organization_id, parent_id, name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_playlists_org_updated ON playlists(organization_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_playlist_items_playlist_order ON playlist_items(playlist_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_playlist_google_drive_sources_org_source ON playlist_google_drive_sources(organization_id, source_id);
CREATE INDEX IF NOT EXISTS idx_playback_events_org_played ON playback_events(organization_id, played_at DESC);
CREATE INDEX IF NOT EXISTS idx_playback_events_asset_played ON playback_events(media_asset_id, played_at DESC);
CREATE INDEX IF NOT EXISTS idx_terminal_playlist_org_active ON terminal_playlist_assignments(organization_id, terminal_id, active);
CREATE UNIQUE INDEX IF NOT EXISTS idx_terminal_one_active_playlist ON terminal_playlist_assignments(terminal_id) WHERE active = 1;
CREATE INDEX IF NOT EXISTS idx_android_build_jobs_org_created ON android_build_jobs(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_external_content_folders_org ON external_content_folders(organization_id, name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_external_content_sources_org ON external_content_sources(organization_id, folder_id, name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_techplay_module_resources_org ON techplay_module_resources(organization_id, module_key, status, name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_playlist_techplay_module_resources_playlist ON playlist_techplay_module_resources(playlist_id, sort_order, created_at);
CREATE INDEX IF NOT EXISTS idx_news_items_org_updated ON news_items(organization_id, updated_at DESC);
`;

function nowIso() {
  return new Date().toISOString();
}

function openDatabase(databasePath) {
  const resolved = databasePath === ':memory:'
    ? databasePath
    : path.resolve(databasePath || './data/techplay.db');
  if (resolved !== ':memory:') fs.mkdirSync(path.dirname(resolved), { recursive: true });

  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(resolved, (error) => {
      if (error) return reject(error);
      db.configure('busyTimeout', 5000);
      db.exec(SCHEMA, async (schemaError) => {
        if (schemaError) return reject(schemaError);
        try { await migrateLegacy(db); resolve(db); } catch (migrationError) { reject(migrationError); }
      });
    });
  });
}

async function migrateLegacy(db) {
  const addColumn = async (table, column, definition) => {
    const columns = await all(db, `PRAGMA table_info(${table})`);
    if (!columns.some((item) => item.name === column)) await run(db, `ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  };
  await run(db, `CREATE TABLE IF NOT EXISTS deleted_memberships (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    role TEXT NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT NOT NULL,
    account_deleted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, organization_id)
  )`);
  for (const table of ['users', 'organizations']) {
    await addColumn(table, 'deleted_at', 'TEXT');
    await addColumn(table, 'status_before_delete', 'TEXT');
  }
  await addColumn('remote_agent_tokens', 'scopes_json', `TEXT NOT NULL DEFAULT '["read"]'`);
  await addColumn('remote_agent_tokens', 'tools_json', 'TEXT');
  await addColumn('licenses', 'owner_organization_id', 'TEXT REFERENCES organizations(id)');
  await addColumn('licenses', 'allocated_organization_id', 'TEXT REFERENCES organizations(id)');
  await addColumn('licenses', 'license_type', "TEXT NOT NULL DEFAULT 'STANDARD'");
  await addColumn('licenses', 'expires_at', 'TEXT');
  await addColumn('users', 'organization_id', 'TEXT REFERENCES organizations(id)');
  await addColumn('users', 'avatar_data', 'TEXT');
  await addColumn('media_folders', 'name_translations', 'TEXT');
  await addColumn('terminals', 'organization_id', 'TEXT REFERENCES organizations(id)');
  await addColumn('devices', 'organization_id', 'TEXT REFERENCES organizations(id)');
  await addColumn('devices', 'secret_hash', 'TEXT');
  await addColumn('devices', 'secret_confirmed_at', 'TEXT');
  await addColumn('devices', 'last_ip_address', 'TEXT');
  await run(db, `CREATE TABLE IF NOT EXISTS mcp_campaign_versions (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    snapshot_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`);
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_mcp_versions_org_playlist ON mcp_campaign_versions(organization_id,playlist_id,created_at)');
  await addColumn('terminals', 'location_label', 'TEXT');
  await addColumn('terminals', 'latitude', 'REAL');
  await addColumn('terminals', 'longitude', 'REAL');
  await addColumn('terminals', 'location_updated_at', 'TEXT');
  await addColumn('terminals', 'location_source', 'TEXT');
  await addColumn('terminals', 'device_location_at', 'TEXT');
  await addColumn('white_label_profiles', 'logo_kind', "TEXT NOT NULL DEFAULT 'DEFAULT'");
  await addColumn('white_label_profiles', 'logo_original_path', 'TEXT');
  await addColumn('white_label_profiles', 'logo_transparent_path', 'TEXT');
  await addColumn('white_label_profiles', 'logo_source', "TEXT NOT NULL DEFAULT 'ORIGINAL'");
  await addColumn('white_label_profiles', 'logo_transparency_confidence', 'REAL');
  await addColumn('white_label_profiles', 'logo_transparency_status', "TEXT NOT NULL DEFAULT 'UNKNOWN'");
  await addColumn('white_label_profiles', 'icon_kind', "TEXT NOT NULL DEFAULT 'DEFAULT'");
  await addColumn('white_label_profiles', 'tv_banner_kind', "TEXT NOT NULL DEFAULT 'DEFAULT'");
  await addColumn('white_label_profiles', 'splash_kind', "TEXT NOT NULL DEFAULT 'DEFAULT'");
  await addColumn('studio_branding_settings', 'login_background_mode', "TEXT NOT NULL DEFAULT 'SOLID'");
  await addColumn('studio_branding_settings', 'login_background_color', "TEXT NOT NULL DEFAULT '#0A111E'");
  await addColumn('studio_branding_settings', 'login_background_color2', "TEXT NOT NULL DEFAULT '#101114'");
  await addColumn('studio_branding_settings', 'login_background_direction', "TEXT NOT NULL DEFAULT 'to right'");
  await addColumn('studio_branding_settings', 'login_background_overlay_opacity', 'REAL NOT NULL DEFAULT 0.35');
  await addColumn('studio_branding_settings', 'login_background_image_original_path', 'TEXT');
  await addColumn('studio_branding_settings', 'login_background_image_path', 'TEXT');
  await addColumn('studio_branding_settings', 'login_card_mode', "TEXT NOT NULL DEFAULT 'TRANSPARENT'");
  await addColumn('studio_branding_settings', 'login_card_color', "TEXT NOT NULL DEFAULT '#E7EDF3'");
  await addColumn('studio_branding_settings', 'studio_primary_color', "TEXT NOT NULL DEFAULT '#2B6FD6'");
  await addColumn('studio_branding_settings', 'favicon_path', 'TEXT');
  await addColumn('studio_branding_settings', 'logo_color', 'TEXT');
  await addColumn('studio_branding_settings', 'system_palette_json', 'TEXT');
  await addColumn('organization_branding_settings', 'login_card_mode', "TEXT NOT NULL DEFAULT 'TRANSPARENT'");
  await addColumn('organization_branding_settings', 'login_card_color', "TEXT NOT NULL DEFAULT '#E7EDF3'");
  await addColumn('organization_branding_settings', 'system_palette_json', 'TEXT');
  await addColumn('organization_branding_settings', 'favicon_path', 'TEXT');
  await addColumn('organization_branding_settings', 'site_title', 'TEXT');
  await addColumn('organization_branding_settings', 'logo_color', 'TEXT');
  await addColumn('organization_branding_settings', 'studio_logo_file_info', 'TEXT');
  await addColumn('organization_branding_settings', 'favicon_file_info', 'TEXT');
  // Textos, formato e ícone da aba na tela de login (plataforma e empresas).
  for (const table of ['studio_branding_settings', 'organization_branding_settings']) {
    await addColumn(table, 'login_layout', "TEXT NOT NULL DEFAULT 'CARD'");
    await addColumn(table, 'card_corner', "TEXT NOT NULL DEFAULT 'round'");
    await addColumn(table, 'logo_size', "TEXT NOT NULL DEFAULT 'medium'");
    await addColumn(table, 'show_login_language_picker', 'INTEGER NOT NULL DEFAULT 1');
    for (const column of ['login_title', 'login_message', 'support_email', 'favicon_data']) await addColumn(table, column, 'TEXT');
  }
  await addColumn('organization_domains', 'domain_type', "TEXT NOT NULL DEFAULT 'SUBDOMAIN' CHECK (domain_type IN ('SUBDOMAIN','ROOT'))");
  await addColumn('news_items', 'font_size', 'INTEGER NOT NULL DEFAULT 38');
  await addColumn('news_items', 'logo_size', 'INTEGER NOT NULL DEFAULT 64');
  await addColumn('news_items', 'name', "TEXT NOT NULL DEFAULT ''");
  await run(db, "UPDATE news_items SET name=title WHERE name IS NULL OR name='' ");
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_news_items_org_name ON news_items(organization_id, name COLLATE NOCASE)');
  await run(db, "UPDATE studio_branding_settings SET login_background_direction='to right' WHERE login_background_direction IS NULL OR login_background_direction='to bottom'");
  await addColumn('android_build_jobs', 'snapshot_json', 'TEXT');
  await addColumn('android_build_jobs', 'build_log_path', 'TEXT');
  await addColumn('android_build_jobs', 'progress_percent', 'INTEGER NOT NULL DEFAULT 0');
  await addColumn('android_build_jobs', 'progress_phase', "TEXT NOT NULL DEFAULT 'Aguardando início'");
  await run(db, `CREATE TABLE IF NOT EXISTS media_folders (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    parent_id TEXT REFERENCES media_folders(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (organization_id, parent_id, name)
  )`);
  await run(db, `CREATE TABLE IF NOT EXISTS media_assets (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    source_type TEXT NOT NULL DEFAULT 'UPLOAD',
    media_type TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    storage_key TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    width INTEGER,
    height INTEGER,
    duration REAL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  await addColumn('media_assets', 'folder_id', 'TEXT REFERENCES media_folders(id) ON DELETE SET NULL');
  await addColumn('media_assets', 'remote_source_id', 'TEXT');
  await addColumn('media_assets', 'remote_file_id', 'TEXT');
  await addColumn('media_assets', 'remote_public_token', 'TEXT');
  await addColumn('media_assets', 'schedule_json', 'TEXT');
  const mediaAssetsSchema = await get(db, "SELECT sql FROM sqlite_master WHERE type='table' AND name='media_assets'");
  if (mediaAssetsSchema?.sql && /CHECK\s*\(\s*media_type\s+IN\s*\(/i.test(mediaAssetsSchema.sql) && !/media_type\s+IN\s*\([^)]*'AUDIO'/i.test(mediaAssetsSchema.sql)) {
    await run(db, 'PRAGMA foreign_keys=OFF');
    try {
      await run(db, 'BEGIN IMMEDIATE');
      await run(db, `CREATE TABLE media_assets_new (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        folder_id TEXT REFERENCES media_folders(id) ON DELETE SET NULL,
        source_type TEXT NOT NULL DEFAULT 'UPLOAD' CHECK (source_type IN ('UPLOAD','TECH_REDES','GOOGLE_DRIVE','YOUTUBE','RSS','INSTAGRAM','OTHER')),
        media_type TEXT NOT NULL CHECK (media_type IN ('IMAGE','VIDEO','AUDIO','FILE')),
        original_filename TEXT NOT NULL,
        storage_key TEXT NOT NULL UNIQUE,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        sha256 TEXT NOT NULL,
        width INTEGER,
        height INTEGER,
        duration REAL,
        remote_source_id TEXT,
        remote_file_id TEXT,
        remote_public_token TEXT,
        schedule_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`);
      await run(db, `INSERT INTO media_assets_new(id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,remote_source_id,remote_file_id,remote_public_token,schedule_json,created_at,updated_at)
        SELECT id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,remote_source_id,remote_file_id,remote_public_token,schedule_json,created_at,updated_at FROM media_assets`);
      await run(db, 'DROP TABLE media_assets');
      await run(db, 'ALTER TABLE media_assets_new RENAME TO media_assets');
      await run(db, 'CREATE INDEX IF NOT EXISTS idx_media_assets_org_sha ON media_assets(organization_id, sha256)');
      await run(db, 'CREATE INDEX IF NOT EXISTS idx_media_assets_org_folder ON media_assets(organization_id, folder_id, created_at DESC)');
      await run(db, 'CREATE INDEX IF NOT EXISTS idx_media_assets_remote_file ON media_assets(organization_id, source_type, remote_source_id, remote_file_id)');
      await run(db, 'COMMIT');
    } catch (error) {
      await run(db, 'ROLLBACK').catch(() => {});
      throw error;
    } finally {
      await run(db, 'PRAGMA foreign_keys=ON');
    }
  }
  await addColumn('media_assets', 'video_metadata_version', 'INTEGER NOT NULL DEFAULT 0');
  await run(db, `CREATE TABLE IF NOT EXISTS playlist_music_resource_items (
    id TEXT PRIMARY KEY,
    playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    resource_id TEXT NOT NULL REFERENCES techplay_module_resources(id) ON DELETE CASCADE,
    playlist_item_id TEXT NOT NULL REFERENCES playlist_items(id) ON DELETE CASCADE,
    UNIQUE (resource_id, playlist_item_id)
  )`);
  await run(db, `CREATE TABLE IF NOT EXISTS playlists (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    playback_mode TEXT NOT NULL DEFAULT 'LOOP',
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    version INTEGER NOT NULL DEFAULT 1,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  await addColumn('playlists', 'playback_mode', "TEXT NOT NULL DEFAULT 'LOOP'");
  await addColumn('playlists', 'zone_fit_json', 'TEXT');
  await addColumn('playlists', 'zone_position_json', 'TEXT');
  await run(db, `CREATE TABLE IF NOT EXISTS playlist_items (
    id TEXT PRIMARY KEY,
    playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    media_asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
    drive_folder_instance_id TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    duration_seconds REAL,
    muted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  await addColumn('playlist_items', 'drive_folder_instance_id', 'TEXT');
  await addColumn('playlist_items', 'muted', 'INTEGER NOT NULL DEFAULT 0');
  await addColumn('playlist_items', 'zone_id', "TEXT NOT NULL DEFAULT 'main'");
  await addColumn('playlist_items', 'schedule_json', 'TEXT');
  await addColumn('playlist_google_drive_instances', 'schedule_json', 'TEXT');
  await addColumn('playlist_techplay_module_resources', 'schedule_json', 'TEXT');
  await addColumn('playlist_techplay_module_resources', 'zone_id', "TEXT NOT NULL DEFAULT 'main'");
  await run(db, `CREATE TABLE IF NOT EXISTS playlist_google_drive_sources (
    id TEXT PRIMARY KEY,
    playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    source_id TEXT NOT NULL,
    source_name TEXT,
    playback_mode TEXT NOT NULL DEFAULT 'ALL',
    items_per_turn INTEGER NOT NULL DEFAULT 0,
    muted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (playlist_id, source_id)
  )`);
  await addColumn('playlist_google_drive_sources', 'playback_mode', "TEXT NOT NULL DEFAULT 'ALL'");
  await addColumn('playlist_google_drive_sources', 'source_name', 'TEXT');
  await addColumn('playlist_google_drive_sources', 'items_per_turn', 'INTEGER NOT NULL DEFAULT 0');
  await addColumn('playlist_google_drive_sources', 'muted', 'INTEGER NOT NULL DEFAULT 0');
  await run(db, `CREATE TABLE IF NOT EXISTS playlist_google_drive_instances (
    id TEXT PRIMARY KEY,
    playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    source_id TEXT NOT NULL,
    source_name TEXT,
    playback_mode TEXT NOT NULL DEFAULT 'ALL',
    items_per_turn INTEGER NOT NULL DEFAULT 0,
    muted INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  await addColumn('playlist_google_drive_instances', 'source_name', 'TEXT');
  await addColumn('playlist_google_drive_instances', 'playback_mode', "TEXT NOT NULL DEFAULT 'ALL'");
  await addColumn('playlist_google_drive_instances', 'items_per_turn', 'INTEGER NOT NULL DEFAULT 0');
  await addColumn('playlist_google_drive_instances', 'muted', 'INTEGER NOT NULL DEFAULT 0');
  await addColumn('playlist_google_drive_instances', 'sort_order', 'INTEGER NOT NULL DEFAULT 0');
  await addColumn('playlist_google_drive_instances', 'duration_seconds', 'REAL NOT NULL DEFAULT 0');
  await run(db, `CREATE TABLE IF NOT EXISTS playlist_groupings (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    default_duration_seconds REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (organization_id, name)
  )`);
  await run(db, `CREATE TABLE IF NOT EXISTS playlist_grouping_items (
    grouping_id TEXT NOT NULL REFERENCES playlist_groupings(id) ON DELETE CASCADE,
    media_asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    duration_seconds REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (grouping_id, media_asset_id)
  )`);
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_playlist_groupings_org_name ON playlist_groupings(organization_id, name COLLATE NOCASE)');
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_playlist_grouping_items_media ON playlist_grouping_items(media_asset_id)');
  await run(db, `INSERT OR IGNORE INTO playlist_google_drive_instances(id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,sort_order,created_at,updated_at)
    SELECT id,playlist_id,organization_id,source_id,source_name,playback_mode,items_per_turn,muted,0,created_at,updated_at
    FROM playlist_google_drive_sources`);
  await run(db, `UPDATE playlist_items
    SET drive_folder_instance_id=(
      SELECT pgi.id
      FROM media_assets ma JOIN playlist_google_drive_instances pgi
        ON pgi.playlist_id=playlist_items.playlist_id
       AND pgi.organization_id=ma.organization_id
       AND pgi.source_id=ma.remote_source_id
      WHERE ma.id=playlist_items.media_asset_id
      ORDER BY pgi.created_at
      LIMIT 1
    )
    WHERE drive_folder_instance_id IS NULL
      AND media_asset_id IN (SELECT id FROM media_assets WHERE source_type='GOOGLE_DRIVE')`);
  await run(db, `CREATE TABLE IF NOT EXISTS techplay_module_resources (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    module_key TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    name TEXT NOT NULL,
    url TEXT,
    identifier TEXT,
    config_json TEXT,
    schedule_json TEXT,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  await addColumn('techplay_module_resources', 'schedule_json', 'TEXT');
  await run(db, `CREATE TABLE IF NOT EXISTS playlist_techplay_module_resources (
    id TEXT PRIMARY KEY,
    playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    resource_id TEXT NOT NULL REFERENCES techplay_module_resources(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    duration_seconds REAL,
    zone_id TEXT NOT NULL DEFAULT 'main',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (playlist_id, resource_id)
  )`);
  await run(db, `CREATE TABLE IF NOT EXISTS playback_events (
    id TEXT PRIMARY KEY,
    client_event_id TEXT UNIQUE,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    terminal_id TEXT NOT NULL REFERENCES terminals(id) ON DELETE CASCADE,
    device_uuid TEXT NOT NULL,
    playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    playlist_item_id TEXT NOT NULL REFERENCES playlist_items(id) ON DELETE CASCADE,
    media_asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
    played_at TEXT NOT NULL,
    duration_seconds REAL,
    created_at TEXT NOT NULL
  )`);
  await run(db, `CREATE TABLE IF NOT EXISTS terminal_playlist_assignments (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    terminal_id TEXT NOT NULL REFERENCES terminals(id) ON DELETE CASCADE,
    playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE RESTRICT,
    assigned_at TEXT NOT NULL,
    assigned_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    active INTEGER NOT NULL DEFAULT 1
  )`);
  // Grupos de telas: publicar uma playlist em várias TVs de uma vez. Uma tela fica em um grupo só.
  await run(db, `CREATE TABLE IF NOT EXISTS terminal_groups (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    playlist_id TEXT REFERENCES playlists(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  await run(db, `CREATE TABLE IF NOT EXISTS terminal_group_members (
    terminal_id TEXT PRIMARY KEY REFERENCES terminals(id) ON DELETE CASCADE,
    group_id TEXT NOT NULL REFERENCES terminal_groups(id) ON DELETE CASCADE
  )`);
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_terminals_location ON terminals(organization_id, latitude, longitude)');
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_media_assets_org_sha ON media_assets(organization_id, sha256)');
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_media_folders_org_parent ON media_folders(organization_id, parent_id, name COLLATE NOCASE)');
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_media_assets_org_folder ON media_assets(organization_id, folder_id, created_at DESC)');
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_media_assets_remote_file ON media_assets(organization_id, source_type, remote_source_id, remote_file_id)');
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_playlists_org_updated ON playlists(organization_id, updated_at DESC)');
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_playlist_items_playlist_order ON playlist_items(playlist_id, sort_order)');
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_playlist_google_drive_sources_org_source ON playlist_google_drive_sources(organization_id, source_id)');
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_playlist_google_drive_instances_playlist ON playlist_google_drive_instances(playlist_id, created_at)');
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_playlist_items_drive_instance ON playlist_items(playlist_id, drive_folder_instance_id, sort_order)');
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_techplay_module_resources_org ON techplay_module_resources(organization_id, module_key, status, name COLLATE NOCASE)');
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_playlist_techplay_module_resources_playlist ON playlist_techplay_module_resources(playlist_id, sort_order, created_at)');
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_playback_events_org_played ON playback_events(organization_id, played_at DESC)');
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_playback_events_asset_played ON playback_events(media_asset_id, played_at DESC)');
  await run(db, 'CREATE INDEX IF NOT EXISTS idx_terminal_playlist_org_active ON terminal_playlist_assignments(organization_id, terminal_id, active)');
  await run(db, 'CREATE UNIQUE INDEX IF NOT EXISTS idx_terminal_one_active_playlist ON terminal_playlist_assignments(terminal_id) WHERE active = 1');
  const customers = await all(db, 'SELECT id, name, status, created_at, updated_at FROM customers');
  for (const customer of customers) {
    const organizationId = `customer-${customer.id}`;
    await run(db, `INSERT OR IGNORE INTO organizations (id,name,parent_organization_id,type,status,created_at,updated_at) VALUES (?,?,NULL,'CUSTOMER',?,?,?)`, [organizationId, customer.name, customer.status, customer.created_at, customer.updated_at]);
    await run(db, 'UPDATE licenses SET owner_organization_id = COALESCE(owner_organization_id, ?), allocated_organization_id = COALESCE(allocated_organization_id, ?) WHERE customer_id = ?', [organizationId, organizationId, customer.id]);
    await run(db, 'UPDATE terminals SET organization_id = COALESCE(organization_id, ?) WHERE customer_id = ?', [organizationId, customer.id]);
    await run(db, 'UPDATE devices SET organization_id = COALESCE(organization_id, ?) WHERE customer_id = ?', [organizationId, customer.id]);
    // Import only legacy accounts without an organization. Existing accounts may
    // have had their membership explicitly removed after the initial migration.
    const users = await all(db, 'SELECT id, role, created_at FROM users WHERE customer_id = ? AND organization_id IS NULL', [customer.id]);
    for (const user of users) {
      await run(db, 'UPDATE users SET organization_id = ? WHERE id = ? AND organization_id IS NULL', [organizationId, user.id]);
      await run(db, `INSERT OR IGNORE INTO memberships (user_id,organization_id,role,created_at) VALUES (?,?,?,?)`, [user.id, organizationId, user.role === 'TENANT_ADMIN' ? 'ADMIN' : 'EDITOR', user.created_at]);
    }
    for (const feature of ['image','video','instagram','youtube','google_drive','tiktok','rss','reports']) await run(db, 'INSERT OR IGNORE INTO organization_entitlements (organization_id,feature,enabled) VALUES (?,?,1)', [organizationId, feature]);
    for (const permission of ['content.view','content.create','content.edit','content.delete','youtube.view','youtube.create','youtube.edit','youtube.delete','instagram.view','instagram.create','instagram.edit','instagram.delete','drive.view','drive.create','drive.edit','drive.delete','reports.view','reports.export','users.view','users.create','users.edit','users.delete','licenses.view','players.view','terminals.view','playlists.view','playlists.manage']) await run(db, 'INSERT OR IGNORE INTO organization_permissions (organization_id,permission,enabled) VALUES (?,?,1)', [organizationId, permission]);
  }
  await run(db, "UPDATE memberships SET role='EDITOR' WHERE role='VIEWER'");
  await run(db, `CREATE UNIQUE INDEX IF NOT EXISTS idx_activation_one_pending_device ON activation_requests(device_uuid) WHERE status = 'PENDING'`);
}

function run(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(error) {
      if (error) return reject(error);
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function get(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => error ? reject(error) : resolve(row || null));
  });
}

function all(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (error, rows) => error ? reject(error) : resolve(rows || []));
  });
}

// sqlite3 serializes statements, not async transaction callbacks. Queue transactions
// per connection so another request cannot issue BEGIN before COMMIT/ROLLBACK.
async function withTransaction(db, callback) {
  const current = transactionContext.getStore();
  if (current?.db === db && current.active) {
    throw Object.assign(new Error('SQLITE_ERROR: cannot start a transaction within a transaction'), { code: 'SQLITE_ERROR' });
  }
  const previous = transactionQueues.get(db) || Promise.resolve();
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  transactionQueues.set(db, pending);
  await previous;
  const context = { db, active: true };
  try {
    return await transactionContext.run(context, async () => {
      await run(db, 'BEGIN IMMEDIATE');
      try {
        const result = await callback();
        await run(db, 'COMMIT');
        return result;
      } catch (error) {
        try { await run(db, 'ROLLBACK'); } catch (_) { /* preserve the original error */ }
        throw error;
      }
    });
  } finally {
    context.active = false;
    if (transactionQueues.get(db) === pending) transactionQueues.delete(db);
    release();
  }
}

function closeDatabase(db) {
  return new Promise((resolve, reject) => db.close((error) => error ? reject(error) : resolve()));
}

module.exports = { all, closeDatabase, get, nowIso, openDatabase, run, withTransaction };

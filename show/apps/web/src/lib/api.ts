import { supabase } from './supabase'
import type {
  DeploymentTelemetry,
  MediaRecord,
  PlaylistRecord,
  ScreenRecord,
  ScreenStatus,
  SyncState,
  WorkspaceData,
} from '../types'

function client() {
  if (!supabase) {
    throw new Error('Supabase não está configurado.')
  }
  return supabase
}

function asNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function effectiveStatus(
  lastSeenAt: string | null,
  syncState: SyncState,
  currentRevision: number | null,
  desiredRevision: number | null,
): ScreenStatus {
  if (!lastSeenAt) return 'unknown'
  const seenAt = new Date(lastSeenAt).getTime()
  if (!Number.isFinite(seenAt)) return 'unknown'
  const age = Math.max(0, Date.now() - seenAt)
  if (age > 90_000) return 'offline'
  const revisionBehind = (desiredRevision ?? 0) > 0 && currentRevision !== desiredRevision
  if (age > 45_000 || syncState === 'FAILED' || revisionBehind) return 'degraded'
  return 'online'
}

export async function bootstrapOrganization(): Promise<string> {
  const { data, error } = await client().rpc('bootstrap_user_organization')
  if (error) throw error
  if (!data) throw new Error('Não foi possível localizar a organização.')
  return String(data)
}

export async function fetchWorkspace(organizationId: string): Promise<WorkspaceData> {
  const db = client()

  const [screensResult, mediaResult, playlistsResult, deploymentsResult] = await Promise.all([
    db
      .from('screens')
      .select('id,name,player_version,player_state,sync_state,current_revision,desired_revision,target_revision,last_seen_at,last_sync_at,storage_free_bytes,storage_total_bytes,last_error_code,last_error_asset_id,last_error_message,last_error_at')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: true }),
    db
      .from('media')
      .select('id,name,kind,public_url,mime_type,size_bytes,sha256,created_at,source_url,provider,external_id,stream_status')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false }),
    db
      .from('playlists')
      .select('id,name')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false }),
    db
      .from('deployments')
      .select('screen_id,revision,status,updated_at,activated_at,failure_code,failure_asset_id,failure_message,failure_at')
      .eq('organization_id', organizationId)
      .order('revision', { ascending: false }),
  ])

  if (screensResult.error) throw screensResult.error
  if (mediaResult.error) throw mediaResult.error
  if (playlistsResult.error) throw playlistsResult.error
  if (deploymentsResult.error) throw deploymentsResult.error

  const latestDeploymentByScreen = new Map<string, DeploymentTelemetry>()
  for (const row of deploymentsResult.data ?? []) {
    const screenId = String(row.screen_id)
    if (latestDeploymentByScreen.has(screenId)) continue
    latestDeploymentByScreen.set(screenId, {
      revision: Number(row.revision),
      status: String(row.status ?? 'PENDING') as DeploymentTelemetry['status'],
      updatedAt: String(row.updated_at),
      activatedAt: row.activated_at ? String(row.activated_at) : null,
      failureCode: row.failure_code ? String(row.failure_code) : null,
      failureAssetId: row.failure_asset_id ? String(row.failure_asset_id) : null,
      failureMessage: row.failure_message ? String(row.failure_message) : null,
      failureAt: row.failure_at ? String(row.failure_at) : null,
    })
  }

  const playlistIds = (playlistsResult.data ?? []).map((row) => String(row.id))
  let playlistItems: Array<{
    id: string
    playlist_id: string
    media_id: string
    position: number
    duration_seconds: number | null
  }> = []

  if (playlistIds.length > 0) {
    const { data, error } = await db
      .from('playlist_items')
      .select('id,playlist_id,media_id,position,duration_seconds')
      .in('playlist_id', playlistIds)
      .order('position', { ascending: true })
    if (error) throw error
    playlistItems = (data ?? []).map((row) => ({
      id: String(row.id),
      playlist_id: String(row.playlist_id),
      media_id: String(row.media_id),
      position: Number(row.position),
      duration_seconds: asNumber(row.duration_seconds),
    }))
  }

  const screens: ScreenRecord[] = (screensResult.data ?? []).map((row) => {
    const syncState = String(row.sync_state ?? 'IDLE') as SyncState
    const currentRevision = asNumber(row.current_revision)
    const desiredRevision = asNumber(row.desired_revision)
    const lastSeenAt = row.last_seen_at ? String(row.last_seen_at) : null
    const id = String(row.id)
    return {
      id,
      name: String(row.name),
      status: effectiveStatus(lastSeenAt, syncState, currentRevision, desiredRevision),
      playerVersion: row.player_version ? String(row.player_version) : null,
      playerState: row.player_state ? String(row.player_state) : null,
      syncState,
      currentRevision,
      desiredRevision,
      targetRevision: asNumber(row.target_revision),
      lastSeenAt,
      lastSyncAt: row.last_sync_at ? String(row.last_sync_at) : null,
      storageFreeBytes: asNumber(row.storage_free_bytes),
      storageTotalBytes: asNumber(row.storage_total_bytes),
      lastErrorCode: row.last_error_code ? String(row.last_error_code) : null,
      lastErrorAssetId: row.last_error_asset_id ? String(row.last_error_asset_id) : null,
      lastErrorMessage: row.last_error_message ? String(row.last_error_message) : null,
      lastErrorAt: row.last_error_at ? String(row.last_error_at) : null,
      latestDeployment: latestDeploymentByScreen.get(id) ?? null,
    }
  })

  const media: MediaRecord[] = (mediaResult.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    kind: row.kind as MediaRecord['kind'],
    publicUrl: String(row.public_url ?? ''),
    mimeType: row.mime_type ? String(row.mime_type) : null,
    sizeBytes: asNumber(row.size_bytes),
    sha256: String(row.sha256 ?? ''),
    createdAt: String(row.created_at),
    sourceUrl: row.source_url ? String(row.source_url) : null,
    provider: row.provider ? String(row.provider) : null,
    externalId: row.external_id ? String(row.external_id) : null,
    streamStatus: row.stream_status ? String(row.stream_status) : null,
  }))

  const playlists: PlaylistRecord[] = (playlistsResult.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    items: playlistItems
      .filter((item) => item.playlist_id === String(row.id))
      .map((item) => ({
        id: item.id,
        mediaId: item.media_id,
        position: item.position,
        durationSeconds: item.duration_seconds,
      })),
  }))

  return { screens, media, playlists }
}

export async function uploadMedia(organizationId: string, file: File): Promise<void> {
  const db = client()
  const kind = file.type.startsWith('image/')
    ? 'image'
    : file.type.startsWith('video/')
      ? 'video'
      : null

  if (!kind) {
    throw new Error('Formato não suportado. Envie uma imagem ou vídeo.')
  }

  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  const sha256 = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
  const objectPath = `${organizationId}/${crypto.randomUUID()}/${safeName}`

  const { error: uploadError } = await db.storage
    .from('media')
    .upload(objectPath, file, {
      cacheControl: '31536000',
      upsert: false,
      contentType: file.type || undefined,
    })
  if (uploadError) throw uploadError

  const { data: publicData } = db.storage.from('media').getPublicUrl(objectPath)

  const { error: insertError } = await db.from('media').insert({
    organization_id: organizationId,
    name: file.name,
    kind,
    storage_path: objectPath,
    public_url: publicData.publicUrl,
    mime_type: file.type || null,
    size_bytes: file.size,
    sha256,
  })

  if (insertError) {
    await db.storage.from('media').remove([objectPath])
    throw insertError
  }
}

export async function createPlaylist(
  organizationId: string,
  name: string,
  media: MediaRecord[],
): Promise<void> {
  if (!name.trim()) throw new Error('Dê um nome à playlist.')
  if (media.length === 0) throw new Error('Adicione pelo menos uma mídia.')

  const db = client()
  const { data: playlist, error } = await db
    .from('playlists')
    .insert({ organization_id: organizationId, name: name.trim() })
    .select('id')
    .single()
  if (error) throw error

  const items = media.map((item, position) => ({
    playlist_id: playlist.id,
    media_id: item.id,
    position,
    duration_seconds: item.kind === 'image' ? 10 : item.kind === 'live' ? 300 : null,
  }))

  const { error: itemsError } = await db.from('playlist_items').insert(items)
  if (itemsError) throw itemsError
}

export async function claimScreen(code: string, name: string): Promise<string> {
  const normalized = code.replace(/\D/g, '')
  if (normalized.length !== 6) throw new Error('O código precisa ter 6 dígitos.')
  const { data, error } = await client().rpc('claim_screen', {
    p_code: normalized,
    p_name: name.trim() || 'Nova tela',
  })
  if (error) throw error
  return String(data)
}

export async function publishPlaylist(screenId: string, playlistId: string): Promise<number> {
  const { data, error } = await client().rpc('publish_playlist', {
    p_screen_id: screenId,
    p_playlist_id: playlistId,
  })
  if (error) throw error
  const manifest = data as { revision?: number } | null
  if (!manifest?.revision) throw new Error('Publicação concluída sem revision válida.')
  return Number(manifest.revision)
}

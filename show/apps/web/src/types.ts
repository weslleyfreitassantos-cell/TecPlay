export type ScreenStatus = 'online' | 'degraded' | 'offline' | 'unknown'
export type MediaKind = 'image' | 'video' | 'live'
export type SyncState =
  | 'IDLE'
  | 'PENDING'
  | 'PREPARING'
  | 'DOWNLOADING'
  | 'VERIFYING'
  | 'READY'
  | 'ACTIVATING'
  | 'ACTIVE'
  | 'FAILED'
  | 'ROLLBACK'
export type DeploymentStatus = Exclude<SyncState, 'IDLE'>

export interface DeploymentTelemetry {
  revision: number
  status: DeploymentStatus
  updatedAt: string
  activatedAt: string | null
  failureCode: string | null
  failureAssetId: string | null
  failureMessage: string | null
  failureAt: string | null
}

export interface ScreenRecord {
  id: string
  name: string
  status: ScreenStatus
  playerVersion: string | null
  playerState: string | null
  syncState: SyncState
  currentRevision: number | null
  desiredRevision: number | null
  targetRevision: number | null
  lastSeenAt: string | null
  lastSyncAt: string | null
  storageFreeBytes: number | null
  storageTotalBytes: number | null
  lastErrorCode: string | null
  lastErrorAssetId: string | null
  lastErrorMessage: string | null
  lastErrorAt: string | null
  latestDeployment: DeploymentTelemetry | null
}

export interface MediaRecord {
  id: string
  name: string
  kind: MediaKind
  publicUrl: string
  mimeType: string | null
  sizeBytes: number | null
  sha256: string
  createdAt: string
  sourceUrl?: string | null
  provider?: string | null
  externalId?: string | null
  streamStatus?: string | null
}

export interface PlaylistItemRecord {
  id: string
  mediaId: string
  position: number
  durationSeconds: number | null
}

export interface PlaylistRecord {
  id: string
  name: string
  items: PlaylistItemRecord[]
}

export interface WorkspaceData {
  screens: ScreenRecord[]
  media: MediaRecord[]
  playlists: PlaylistRecord[]
}

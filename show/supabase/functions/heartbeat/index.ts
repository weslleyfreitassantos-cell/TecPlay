import { adminClient } from '../_shared/client.ts'
import { authenticateDevice } from '../_shared/device.ts'
import { corsHeaders, json } from '../_shared/http.ts'

const syncStates = new Set([
  'IDLE',
  'PENDING',
  'PREPARING',
  'DOWNLOADING',
  'VERIFYING',
  'READY',
  'ACTIVATING',
  'ACTIVE',
  'FAILED',
  'ROLLBACK',
])
const deploymentStates = new Set([
  'PENDING',
  'PREPARING',
  'DOWNLOADING',
  'VERIFYING',
  'READY',
  'ACTIVATING',
  'ACTIVE',
  'FAILED',
  'ROLLBACK',
])

function positiveInteger(value: unknown): number | null {
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null
}

function nonNegativeInteger(value: unknown): number | null {
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null
}

function short(value: unknown, limit: number): string | null {
  const normalized = String(value ?? '').trim()
  return normalized ? normalized.slice(0, limit) : null
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  try {
    const body = await request.json()
    const deviceId = String(body.deviceId ?? '')
    const deviceSecret = String(body.deviceSecret ?? '')
    const supabase = adminClient()
    const screen = await authenticateDevice(supabase, deviceId, deviceSecret)
    if (!screen) return json({ error: 'device_auth_failed' }, 401)

    const now = new Date().toISOString()
    const currentRevision = positiveInteger(body.currentRevision)
    const targetRevision = positiveInteger(body.targetRevision) ?? currentRevision
    const requestedSyncState = String(body.syncState ?? '').toUpperCase()
    const syncState = syncStates.has(requestedSyncState)
      ? requestedSyncState
      : currentRevision
        ? 'ACTIVE'
        : 'IDLE'
    const playerState = short(body.playerState, 40) ?? (currentRevision ? 'PLAYING' : 'WAITING')
    const failureCode = short(body.errorCode, 80)
    const failureAssetId = short(body.errorAssetId, 120)
    const failureMessage = short(body.errorMessage, 500)
    const failed = syncState === 'FAILED'

    const screenUpdate: Record<string, unknown> = {
      status: failed ? 'degraded' : 'online',
      player_version: short(body.playerVersion, 40) ?? 'unknown',
      current_revision: currentRevision,
      target_revision: targetRevision,
      player_state: playerState,
      sync_state: syncState,
      storage_free_bytes: nonNegativeInteger(body.storageFreeBytes),
      storage_total_bytes: nonNegativeInteger(body.storageTotalBytes),
      last_seen_at: now,
      last_error_code: failed ? (failureCode ?? 'SYNC_FAILED') : null,
      last_error_asset_id: failed ? failureAssetId : null,
      last_error_message: failed ? failureMessage : null,
      last_error_at: failed ? now : null,
    }
    if (syncState === 'ACTIVE') screenUpdate.last_sync_at = now

    const { error: screenError } = await supabase
      .from('screens')
      .update(screenUpdate)
      .eq('id', screen.id)
    if (screenError) throw screenError

    if (targetRevision && deploymentStates.has(syncState)) {
      const deploymentUpdate: Record<string, unknown> = {
        status: syncState,
        updated_at: now,
        failure_code: failed ? (failureCode ?? 'SYNC_FAILED') : null,
        failure_asset_id: failed ? failureAssetId : null,
        failure_message: failed ? failureMessage : null,
        failure_at: failed ? now : null,
      }
      if (syncState === 'ACTIVE') deploymentUpdate.activated_at = now

      const { error: deploymentError } = await supabase
        .from('deployments')
        .update(deploymentUpdate)
        .eq('screen_id', screen.id)
        .eq('revision', targetRevision)
      if (deploymentError) throw deploymentError
    }

    return json({ ok: true, syncState })
  } catch (error) {
    console.error(error)
    return json({ error: 'heartbeat_failed' }, 500)
  }
})

import { adminClient } from '../_shared/client.ts'
import { authenticateDevice } from '../_shared/device.ts'
import { corsHeaders, json } from '../_shared/http.ts'

const eventTypes = new Set(['PLAY_STARTED', 'PLAY_COMPLETED', 'PLAY_FAILED'])
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function text(value: unknown, limit: number): string | null {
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
    const events = Array.isArray(body.events) ? body.events : []
    if (events.length < 1 || events.length > 100) {
      return json({ error: 'invalid_event_batch' }, 400)
    }

    const supabase = adminClient()
    const screen = await authenticateDevice(supabase, deviceId, deviceSecret)
    if (!screen?.organization_id) return json({ error: 'device_auth_failed' }, 401)

    const revisions = [...new Set(events.map((event) => Number(event?.revision)))]
    if (revisions.some((revision) => !Number.isSafeInteger(revision) || revision <= 0)) {
      return json({ error: 'invalid_revision' }, 400)
    }

    const { data: deployments, error: deploymentError } = await supabase
      .from('deployments')
      .select('revision,manifest')
      .eq('screen_id', screen.id)
      .in('revision', revisions)
    if (deploymentError) throw deploymentError

    const assetsByRevision = new Map<number, Set<string>>()
    for (const deployment of deployments ?? []) {
      const playlist = Array.isArray(deployment.manifest?.playlist) ? deployment.manifest.playlist : []
      assetsByRevision.set(
        Number(deployment.revision),
        new Set(playlist.map((item: { id?: unknown }) => String(item?.id ?? '')).filter(Boolean)),
      )
    }

    const now = Date.now()
    const rows: Array<Record<string, unknown>> = []
    for (const event of events) {
      const id = String(event?.id ?? '')
      const revision = Number(event?.revision)
      const assetId = text(event?.assetId, 120)
      const eventType = String(event?.eventType ?? '').toUpperCase()
      const occurredAt = new Date(String(event?.occurredAt ?? ''))

      if (!uuidPattern.test(id)) return json({ error: 'invalid_event_id' }, 400)
      if (!eventTypes.has(eventType)) return json({ error: 'invalid_event_type' }, 400)
      if (!assetId || !assetsByRevision.get(revision)?.has(assetId)) {
        return json({ error: 'asset_not_in_revision', revision, assetId }, 400)
      }
      if (!Number.isFinite(occurredAt.getTime()) || occurredAt.getTime() > now + 5 * 60_000) {
        return json({ error: 'invalid_occurred_at' }, 400)
      }

      rows.push({
        id,
        organization_id: screen.organization_id,
        screen_id: screen.id,
        revision,
        asset_id: assetId,
        event_type: eventType,
        occurred_at: occurredAt.toISOString(),
        error_code: eventType === 'PLAY_FAILED' ? text(event?.errorCode, 80) : null,
        error_message: eventType === 'PLAY_FAILED' ? text(event?.errorMessage, 500) : null,
        metadata: {
          playerVersion: text(body.playerVersion, 40),
        },
      })
    }

    const { error } = await supabase
      .from('playback_events')
      .upsert(rows, { onConflict: 'id', ignoreDuplicates: true })
    if (error) throw error

    return json({ ok: true, accepted: rows.length })
  } catch (error) {
    console.error(error)
    return json({ error: 'playback_events_failed' }, 500)
  }
})

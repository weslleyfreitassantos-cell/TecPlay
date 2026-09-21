import { adminClient } from '../_shared/client.ts'
import { authenticateDevice } from '../_shared/device.ts'
import { corsHeaders, json } from '../_shared/http.ts'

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
    if (!screen.organization_id) return json({ status: 'unpaired', manifest: null })

    const { data: deployment, error } = await supabase
      .from('deployments')
      .select('revision,manifest')
      .eq('screen_id', screen.id)
      .order('revision', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) throw error

    // Manifest polling proves connectivity, but heartbeat owns health/sync state so a
    // FAILED/DEGRADED report is not accidentally overwritten by the next poll.
    await supabase
      .from('screens')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('id', screen.id)

    return json({ status: 'paired', screenId: screen.id, manifest: deployment?.manifest ?? null })
  } catch (error) {
    console.error(error)
    return json({ error: 'manifest_failed' }, 500)
  }
})

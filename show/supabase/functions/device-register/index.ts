import { adminClient } from '../_shared/client.ts'
import { corsHeaders, json } from '../_shared/http.ts'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  try {
    const body = await request.json()
    const deviceId = String(body.deviceId ?? '').trim()
    const activationCode = String(body.activationCode ?? '').replace(/\D/g, '')
    const deviceSecretHash = String(body.deviceSecretHash ?? '').trim().toLowerCase()

    if (!/^[a-zA-Z0-9-]{16,80}$/.test(deviceId)) {
      return json({ error: 'invalid_device_id' }, 400)
    }
    if (!/^\d{6}$/.test(activationCode)) {
      return json({ error: 'invalid_activation_code' }, 400)
    }
    if (!/^[a-f0-9]{64}$/.test(deviceSecretHash)) {
      return json({ error: 'invalid_device_secret_hash' }, 400)
    }

    const supabase = adminClient()
    const { data: existing, error: selectError } = await supabase
      .from('screens')
      .select('id,organization_id,paired_at')
      .eq('device_id', deviceId)
      .maybeSingle()
    if (selectError) throw selectError

    if (existing) {
      const update: Record<string, unknown> = {
        device_secret_hash: deviceSecretHash,
      }
      if (!existing.organization_id) {
        update.activation_code = activationCode
        update.activation_expires_at = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      }

      const { error } = await supabase
        .from('screens')
        .update(update)
        .eq('id', existing.id)
      if (error) throw error

      return json({
        status: existing.organization_id ? 'paired' : 'unpaired',
        activationCode: existing.organization_id ? null : activationCode,
      })
    }

    const { error } = await supabase.from('screens').insert({
      organization_id: null,
      name: 'Tela aguardando pareamento',
      device_id: deviceId,
      device_secret_hash: deviceSecretHash,
      activation_code: activationCode,
      activation_expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      status: 'unknown',
    })
    if (error) throw error

    return json({ status: 'unpaired', activationCode }, 201)
  } catch (error) {
    console.error(error)
    return json({ error: 'registration_failed' }, 500)
  }
})

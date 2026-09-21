import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2.112.2'

export async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export async function authenticateDevice(
  supabase: SupabaseClient,
  deviceId: string,
  deviceSecret: string,
) {
  const { data: screen, error } = await supabase
    .from('screens')
    .select('id,organization_id,device_id,device_secret_hash,paired_at,current_revision,desired_revision')
    .eq('device_id', deviceId)
    .maybeSingle()

  if (error) throw error
  if (!screen?.device_secret_hash) return null

  const actualHash = await sha256(deviceSecret)
  if (actualHash !== screen.device_secret_hash) return null
  return screen
}

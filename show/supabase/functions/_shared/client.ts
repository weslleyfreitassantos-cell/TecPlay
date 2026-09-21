import { createClient } from 'jsr:@supabase/supabase-js@2.112.2'

function secretKey() {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (legacy) return legacy

  const raw = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (!raw) throw new Error('Supabase secret key is not available.')

  const parsed = JSON.parse(raw) as Record<string, string>
  const key = parsed.default ?? Object.values(parsed)[0]
  if (!key) throw new Error('Supabase secret key is empty.')
  return key
}

export function adminClient() {
  const url = Deno.env.get('SUPABASE_URL')
  if (!url) throw new Error('SUPABASE_URL is not available.')
  return createClient(url, secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

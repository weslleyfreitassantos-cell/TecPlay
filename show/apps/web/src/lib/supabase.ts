import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const DEFAULT_SUPABASE_URL = 'https://zdtcrrduwsjqsbyodpsn.supabase.co'
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_UaCVj-Kg9fFVLJIMdoOS7A_lWDOsm6t'

const url = import.meta.env.VITE_SUPABASE_URL?.trim() || DEFAULT_SUPABASE_URL
const key = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  import.meta.env.VITE_SUPABASE_ANON_KEY
)?.trim() || DEFAULT_SUPABASE_PUBLISHABLE_KEY

export const hasSupabaseConfig = Boolean(url && key)

const configuredClient: SupabaseClient | null = hasSupabaseConfig
  ? createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null

// The checked-in defaults are public client configuration, not privileged
// credentials. Environment variables can override them for preview/staging.
export const supabase = configuredClient as SupabaseClient

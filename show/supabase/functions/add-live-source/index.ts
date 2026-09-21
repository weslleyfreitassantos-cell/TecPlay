import { adminClient } from '../_shared/client.ts'
import { corsHeaders, json } from '../_shared/http.ts'

const TECLIVE_HOST = 'livemonitor.vps-kinghost.net'
const TECLIVE_TOKEN_PATH = /^\/neonews\/t\/([0-9A-Za-z_-]{16,128})\.m3u8$/
const SHOW_STREAM_TOKEN_PATH = /^\/stream\/t\/([0-9A-Za-z_-]{16,128})\.m3u8$/
const PLAYER_USER_AGENT = 'ShowPlayer Android/0.5.0 NeoNews ExoMedia'

function normalizedHttpsUrl(raw: unknown): URL | null {
  try {
    const parsed = new URL(String(raw ?? '').trim())
    if (parsed.protocol !== 'https:') return null
    parsed.hash = ''
    return parsed
  } catch {
    return null
  }
}

function configuredShowStreamOrigin(): string | null {
  try {
    const gatewayUrl = String(Deno.env.get('SHOW_STREAM_GATEWAY_URL') ?? '').trim()
    if (!gatewayUrl) return null
    const parsed = new URL(gatewayUrl)
    return parsed.protocol === 'https:' ? parsed.origin : null
  } catch {
    return null
  }
}

function directPlayback(raw: unknown): {
  sourceUrl: string
  playbackUrl: string
  provider: 'show-stream' | 'teclive'
  token: string
} | null {
  const parsed = normalizedHttpsUrl(raw)
  if (!parsed) return null

  const showMatch = parsed.pathname.match(SHOW_STREAM_TOKEN_PATH)
  const showOrigin = configuredShowStreamOrigin()
  if (showMatch && showOrigin && parsed.origin === showOrigin) {
    return {
      sourceUrl: parsed.toString(),
      playbackUrl: parsed.toString(),
      provider: 'show-stream',
      token: showMatch[1],
    }
  }

  if (parsed.hostname.toLowerCase() === TECLIVE_HOST) {
    const tecMatch = parsed.pathname.match(TECLIVE_TOKEN_PATH)
    if (tecMatch) {
      const sourceUrl = parsed.toString()
      parsed.searchParams.set('segmentProxy', '1')
      return {
        sourceUrl,
        playbackUrl: parsed.toString(),
        provider: 'teclive',
        token: tecMatch[1],
      }
    }
  }

  return null
}

async function registerWithShowStream(sourceUrl: string, name?: string): Promise<{
  sourceUrl: string
  playbackUrl: string
  provider: 'show-stream'
  token: string
  sourceKind: string
}> {
  const gatewayUrl = String(Deno.env.get('SHOW_STREAM_GATEWAY_URL') ?? '').replace(/\/$/, '')
  const gatewayToken = String(Deno.env.get('SHOW_STREAM_GATEWAY_TOKEN') ?? '')
  if (!gatewayUrl || !gatewayToken) throw new Error('SHOW_STREAM_NOT_CONFIGURED')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 40_000)
  try {
    const response = await fetch(`${gatewayUrl}/v1/sources`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${gatewayToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ inputUrl: sourceUrl, name }),
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => ({})) as {
      error?: string
      message?: string
      source?: { token?: string; playbackUrl?: string; kind?: string; inputUrl?: string }
    }
    if (!response.ok || !payload.source?.token || !payload.source?.playbackUrl) {
      throw new Error(payload.message || payload.error || `Show Stream respondeu HTTP ${response.status}`)
    }
    const returnedPlayback = normalizedHttpsUrl(payload.source.playbackUrl)
    const expectedOrigin = configuredShowStreamOrigin()
    if (!returnedPlayback || !expectedOrigin || returnedPlayback.origin !== expectedOrigin || !SHOW_STREAM_TOKEN_PATH.test(returnedPlayback.pathname)) {
      throw new Error('Show Stream retornou um playback URL fora do contrato esperado')
    }
    return {
      sourceUrl: payload.source.inputUrl || sourceUrl,
      playbackUrl: returnedPlayback.toString(),
      provider: 'show-stream',
      token: payload.source.token,
      sourceKind: payload.source.kind || 'hls',
    }
  } finally {
    clearTimeout(timeout)
  }
}

async function probeHls(playbackUrl: string): Promise<string> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20_000)
  try {
    const response = await fetch(playbackUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.apple.mpegurl,application/x-mpegURL,text/plain;q=0.8,*/*;q=0.5',
        'User-Agent': PLAYER_USER_AGENT,
        'Cache-Control': 'no-cache',
      },
      redirect: 'follow',
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`Playback HLS respondeu HTTP ${response.status}`)
    const manifest = await response.text()
    if (!manifest.trimStart().startsWith('#EXTM3U')) throw new Error('Playback não retornou um manifest HLS válido')
    return manifest
  } finally {
    clearTimeout(timeout)
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  try {
    const authorization = request.headers.get('Authorization') ?? ''
    const accessToken = authorization.replace(/^Bearer\s+/i, '').trim()
    if (!accessToken) return json({ error: 'authentication_required' }, 401)

    const body = await request.json()
    const organizationId = String(body.organizationId ?? '').trim()
    const rawSourceUrl = String(body.sourceUrl ?? body.hlsUrl ?? '').trim()
    const requestedName = String(body.name ?? '').trim()
    const parsedSource = normalizedHttpsUrl(rawSourceUrl)
    if (!organizationId) return json({ error: 'organization_required' }, 400)
    if (!parsedSource) return json({ error: 'stream_source_url_invalid' }, 400)

    const supabase = adminClient()
    const { data: userData, error: userError } = await supabase.auth.getUser(accessToken)
    if (userError || !userData.user) return json({ error: 'authentication_invalid' }, 401)

    const { data: membership, error: membershipError } = await supabase
      .from('organization_members')
      .select('role')
      .eq('organization_id', organizationId)
      .eq('user_id', userData.user.id)
      .maybeSingle()
    if (membershipError) throw membershipError
    if (!membership) return json({ error: 'organization_forbidden' }, 403)

    const direct = directPlayback(rawSourceUrl)
    const registered = direct
      ? { ...direct, sourceKind: 'hls' }
      : await registerWithShowStream(rawSourceUrl, requestedName || undefined)

    const manifest = await probeHls(registered.playbackUrl)
    const mediaId = crypto.randomUUID()
    const name = requestedName || (registered.provider === 'show-stream' ? `Show Stream ${registered.token.slice(0, 8)}` : `TecLive ${registered.token.slice(0, 8)}`)
    const now = new Date().toISOString()

    const { data: media, error: insertError } = await supabase
      .from('media')
      .insert({
        id: mediaId,
        organization_id: organizationId,
        name: name.slice(0, 180),
        kind: 'live',
        storage_path: `live/${mediaId}`,
        public_url: registered.playbackUrl,
        mime_type: 'application/x-mpegURL',
        size_bytes: null,
        sha256: null,
        source_url: registered.sourceUrl,
        provider: registered.provider,
        external_id: registered.token,
        stream_status: 'online',
        last_checked_at: now,
        source_metadata: {
          bridge: registered.provider,
          source: registered.sourceKind,
          legacyTecLive: registered.provider === 'teclive',
          verifiedAt: now,
          manifestKind: manifest.includes('#EXT-X-STREAM-INF') ? 'master' : 'media',
        },
      })
      .select('id,name,kind,public_url,mime_type,source_url,provider,external_id,stream_status,created_at')
      .single()
    if (insertError) throw insertError

    return json({ ok: true, media })
  } catch (error) {
    console.error(error)
    if (error instanceof DOMException && error.name === 'AbortError') {
      return json({ error: 'stream_gateway_timeout', message: 'O serviço de streaming demorou demais para responder.' }, 504)
    }
    const message = error instanceof Error ? error.message : String(error)
    if (message === 'SHOW_STREAM_NOT_CONFIGURED') {
      return json({
        error: 'show_stream_not_configured',
        message: 'O Show Stream Gateway ainda não foi configurado no backend. Links TecLive tokenizados continuam aceitos durante a migração.',
      }, 503)
    }
    return json({ error: 'add_live_source_failed', message }, 500)
  }
})

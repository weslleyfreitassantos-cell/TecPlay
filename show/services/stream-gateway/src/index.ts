import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import express, { type NextFunction, type Request, type Response } from 'express'
import { isHlsManifest, isLiveManifest, rewriteHlsManifest } from './hls.js'
import { assertPublicHttps } from './security.js'

const execFileAsync = promisify(execFile)

const PORT = Number(process.env.PORT || 3010)
const ADMIN_TOKEN = String(process.env.SHOW_STREAM_ADMIN_TOKEN || '')
const SIGNING_SECRET = String(process.env.SHOW_STREAM_SIGNING_SECRET || '')
const PUBLIC_BASE_URL = String(process.env.SHOW_STREAM_PUBLIC_BASE_URL || '').replace(/\/$/, '')
const DATA_FILE = path.resolve(process.env.SHOW_STREAM_DATA_FILE || './data/sources.json')
const YT_DLP_BIN = String(process.env.YT_DLP_BIN || 'yt-dlp')
const YTDLP_COOKIES_FILE = String(process.env.YTDLP_COOKIES_FILE || '')
const UPSTREAM_TIMEOUT_MS = Number(process.env.SHOW_STREAM_UPSTREAM_TIMEOUT_MS || 15_000)
const YOUTUBE_REFRESH_MS = Number(process.env.SHOW_STREAM_YOUTUBE_REFRESH_MS || 8 * 60_000)
const STUCK_MANIFEST_MS = Number(process.env.SHOW_STREAM_STUCK_MANIFEST_MS || 45_000)
const USER_AGENT = String(process.env.SHOW_STREAM_UPSTREAM_USER_AGENT || 'ShowStreamGateway/0.1')

if (ADMIN_TOKEN.length < 32) throw new Error('SHOW_STREAM_ADMIN_TOKEN must contain at least 32 characters')
if (SIGNING_SECRET.length < 32) throw new Error('SHOW_STREAM_SIGNING_SECRET must contain at least 32 characters')

type SourceKind = 'youtube' | 'hls'

type SourceRecord = {
  token: string
  name: string
  inputUrl: string
  kind: SourceKind
  upstreamUrl: string
  httpHeaders: Record<string, string>
  createdAt: string
  updatedAt: string
  resolvedAt: string
  refreshCount: number
  consecutiveFailures: number
  lastRequestAt?: string
  lastSuccessAt?: string
  lastError?: string
}

type RegistryFile = { version: 1; sources: SourceRecord[] }

type ManifestWatch = {
  fingerprint: string
  changedAt: number
  refreshedAt: number
}

const sources = new Map<string, SourceRecord>()
const manifestWatch = new Map<string, ManifestWatch>()
const refreshLocks = new Map<string, Promise<SourceRecord>>()
let saveChain = Promise.resolve()

function nowIso(): string {
  return new Date().toISOString()
}

function isYouTubeUrl(raw: string): boolean {
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:') return false
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    return host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be'
  } catch {
    return false
  }
}

function sanitizeHeaders(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {}
  const allowed = new Set(['user-agent', 'referer', 'origin', 'accept', 'accept-language'])
  const result: Record<string, string> = {}
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!allowed.has(key.toLowerCase()) || typeof raw !== 'string' || !raw.trim()) continue
    result[key] = raw
  }
  return result
}

async function loadRegistry(): Promise<void> {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8')
    const parsed = JSON.parse(raw) as RegistryFile
    if (parsed.version !== 1 || !Array.isArray(parsed.sources)) throw new Error('unsupported registry format')
    for (const source of parsed.sources) sources.set(source.token, source)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== 'ENOENT') throw error
  }
}

function persistRegistry(): Promise<void> {
  saveChain = saveChain.then(async () => {
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true })
    const temp = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`
    const body: RegistryFile = { version: 1, sources: [...sources.values()] }
    await fs.writeFile(temp, `${JSON.stringify(body, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
    await fs.rename(temp, DATA_FILE)
    await fs.chmod(DATA_FILE, 0o600).catch(() => undefined)
  })
  return saveChain
}

async function resolveYouTube(inputUrl: string): Promise<{ upstreamUrl: string; httpHeaders: Record<string, string> }> {
  const args = [
    '--dump-single-json',
    '--no-playlist',
    '--no-warnings',
    '--format',
    'best[protocol^=m3u8]/best',
  ]
  if (YTDLP_COOKIES_FILE) args.push('--cookies', YTDLP_COOKIES_FILE)
  args.push(inputUrl)

  const { stdout } = await execFileAsync(YT_DLP_BIN, args, {
    timeout: 35_000,
    maxBuffer: 12 * 1024 * 1024,
    windowsHide: true,
  })
  const info = JSON.parse(stdout) as Record<string, unknown>
  const formats = Array.isArray(info.formats) ? (info.formats as Array<Record<string, unknown>>) : []
  const candidates = [info.manifest_url, info.url, ...formats.map((format) => format.manifest_url), ...formats.map((format) => format.url)]
  const upstreamUrl = candidates.find((candidate) => typeof candidate === 'string' && candidate.includes('.m3u8'))
  if (typeof upstreamUrl !== 'string') throw new Error('yt-dlp did not return an HLS stream')
  await assertPublicHttps(upstreamUrl)
  return { upstreamUrl, httpHeaders: sanitizeHeaders(info.http_headers) }
}

async function resolveInput(inputUrl: string): Promise<{ kind: SourceKind; upstreamUrl: string; httpHeaders: Record<string, string> }> {
  if (isYouTubeUrl(inputUrl)) {
    const resolved = await resolveYouTube(inputUrl)
    return { kind: 'youtube', ...resolved }
  }

  await assertPublicHttps(inputUrl)
  const probe = await safeFetch(inputUrl, {
    headers: { Accept: 'application/vnd.apple.mpegurl,application/x-mpegURL,text/plain;q=0.8,*/*;q=0.5', 'User-Agent': USER_AGENT },
  })
  if (!probe.ok) throw new Error(`HLS source returned HTTP ${probe.status}`)
  const body = await probe.text()
  if (!isHlsManifest(body)) throw new Error('URL is not an HLS manifest')
  return { kind: 'hls', upstreamUrl: inputUrl, httpHeaders: {} }
}

async function refreshSource(source: SourceRecord, reason: string): Promise<SourceRecord> {
  const existing = refreshLocks.get(source.token)
  if (existing) return existing

  const promise = (async () => {
    if (source.kind === 'youtube') {
      const resolved = await resolveYouTube(source.inputUrl)
      source.upstreamUrl = resolved.upstreamUrl
      source.httpHeaders = resolved.httpHeaders
    } else {
      await assertPublicHttps(source.inputUrl)
      source.upstreamUrl = source.inputUrl
    }
    source.resolvedAt = nowIso()
    source.updatedAt = source.resolvedAt
    source.refreshCount += 1
    source.consecutiveFailures = 0
    source.lastError = undefined
    manifestWatch.clear()
    await persistRegistry()
    console.info(JSON.stringify({ event: 'source_refreshed', token: source.token, kind: source.kind, reason }))
    return source
  })().finally(() => refreshLocks.delete(source.token))

  refreshLocks.set(source.token, promise)
  return promise
}

async function ensureFresh(source: SourceRecord): Promise<SourceRecord> {
  if (source.kind !== 'youtube') return source
  const age = Date.now() - Date.parse(source.resolvedAt)
  return age >= YOUTUBE_REFRESH_MS ? refreshSource(source, 'scheduled_refresh') : source
}

async function safeFetch(rawUrl: string, init: RequestInit = {}): Promise<globalThis.Response> {
  let url = (await assertPublicHttps(rawUrl)).toString()
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS)
    try {
      const response = await fetch(url, { ...init, redirect: 'manual', signal: controller.signal })
      if (![301, 302, 303, 307, 308].includes(response.status)) return response
      const location = response.headers.get('location')
      if (!location) return response
      url = (await assertPublicHttps(new URL(location, url).toString())).toString()
    } finally {
      clearTimeout(timer)
    }
  }
  throw new Error('Too many upstream redirects')
}

function signProxy(token: string, url: string): string {
  return crypto.createHmac('sha256', SIGNING_SECRET).update(`${token}\n${url}`).digest('base64url')
}

function proxyPath(source: SourceRecord, url: string): string {
  const encoded = Buffer.from(url, 'utf8').toString('base64url')
  const signature = signProxy(source.token, url)
  return `/stream/t/${source.token}/p/${encoded}?sig=${encodeURIComponent(signature)}`
}

function verifyProxySignature(source: SourceRecord, url: string, signature: string): boolean {
  const expected = Buffer.from(signProxy(source.token, url))
  const actual = Buffer.from(signature)
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual)
}

function sourceHeaders(source: SourceRecord, range?: string): Record<string, string> {
  return {
    ...source.httpHeaders,
    Accept: '*/*',
    'User-Agent': source.httpHeaders['User-Agent'] || source.httpHeaders['user-agent'] || USER_AGENT,
    ...(range ? { Range: range } : {}),
  }
}

function noteFailure(source: SourceRecord, error: unknown): void {
  source.consecutiveFailures += 1
  source.lastError = error instanceof Error ? error.message : String(error)
}

function noteSuccess(source: SourceRecord): void {
  source.consecutiveFailures = 0
  source.lastError = undefined
  source.lastSuccessAt = nowIso()
}

function checkStuckManifest(source: SourceRecord, url: string, body: string): boolean {
  if (!isLiveManifest(body)) return false
  const fingerprint = crypto.createHash('sha256').update(body).digest('hex')
  const key = `${source.token}:${url}`
  const current = manifestWatch.get(key)
  const now = Date.now()
  if (!current || current.fingerprint !== fingerprint) {
    manifestWatch.set(key, { fingerprint, changedAt: now, refreshedAt: current?.refreshedAt || 0 })
    return false
  }
  if (now - current.changedAt < STUCK_MANIFEST_MS || now - current.refreshedAt < STUCK_MANIFEST_MS) return false
  current.refreshedAt = now
  return true
}

async function fetchManifest(source: SourceRecord, url: string): Promise<{ body: string; finalSource: SourceRecord }> {
  let current = await ensureFresh(source)
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await safeFetch(attempt === 0 ? url : current.upstreamUrl, {
        headers: { ...sourceHeaders(current), Accept: 'application/vnd.apple.mpegurl,application/x-mpegURL,text/plain;q=0.8,*/*;q=0.5' },
      })
      if ([401, 403, 404, 410].includes(response.status) && current.kind === 'youtube' && attempt === 0) {
        current = await refreshSource(current, `upstream_http_${response.status}`)
        continue
      }
      if (!response.ok) throw new Error(`Upstream manifest returned HTTP ${response.status}`)
      const body = await response.text()
      if (!isHlsManifest(body)) throw new Error('Upstream response is not HLS')
      noteSuccess(current)
      return { body, finalSource: current }
    } catch (error) {
      noteFailure(current, error)
      if (current.kind === 'youtube' && attempt === 0) {
        current = await refreshSource(current, 'upstream_fetch_failed')
        continue
      }
      throw error
    }
  }
  throw new Error('Unable to load upstream manifest')
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const supplied = (req.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  const expected = Buffer.from(ADMIN_TOKEN)
  const actual = Buffer.from(supplied)
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    res.status(401).json({ error: 'unauthorized' })
    return
  }
  next()
}

function publicBase(req: Request): string {
  if (PUBLIC_BASE_URL) return PUBLIC_BASE_URL
  return `${req.protocol}://${req.get('host')}`
}

function publicSource(source: SourceRecord, req: Request) {
  return {
    token: source.token,
    name: source.name,
    kind: source.kind,
    inputUrl: source.inputUrl,
    playbackUrl: `${publicBase(req)}/stream/t/${source.token}.m3u8`,
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
    resolvedAt: source.resolvedAt,
    refreshCount: source.refreshCount,
    health: {
      consecutiveFailures: source.consecutiveFailures,
      lastRequestAt: source.lastRequestAt || null,
      lastSuccessAt: source.lastSuccessAt || null,
      lastError: source.lastError || null,
    },
  }
}

await loadRegistry()

const app = express()
app.set('trust proxy', true)
app.disable('x-powered-by')
app.use(express.json({ limit: '64kb' }))

app.get('/healthz', (_req, res) => {
  res.json({ ok: true, service: 'show-stream-gateway', version: '0.1.0', sources: sources.size })
})

app.get('/v1/sources', requireAdmin, (req, res) => {
  res.json({ sources: [...sources.values()].map((source) => publicSource(source, req)) })
})

app.post('/v1/sources', requireAdmin, async (req, res, next) => {
  try {
    const inputUrl = String(req.body?.inputUrl || '').trim()
    const name = String(req.body?.name || '').trim().slice(0, 180)
    if (!inputUrl) return res.status(400).json({ error: 'input_url_required' })

    const duplicate = [...sources.values()].find((source) => source.inputUrl === inputUrl)
    if (duplicate && req.body?.forceNew !== true) return res.json({ ok: true, reused: true, source: publicSource(duplicate, req) })

    const resolved = await resolveInput(inputUrl)
    const timestamp = nowIso()
    const source: SourceRecord = {
      token: crypto.randomBytes(24).toString('base64url'),
      name: name || (resolved.kind === 'youtube' ? 'YouTube Live' : 'HLS Live'),
      inputUrl,
      kind: resolved.kind,
      upstreamUrl: resolved.upstreamUrl,
      httpHeaders: resolved.httpHeaders,
      createdAt: timestamp,
      updatedAt: timestamp,
      resolvedAt: timestamp,
      refreshCount: 0,
      consecutiveFailures: 0,
    }
    sources.set(source.token, source)
    await persistRegistry()
    res.status(201).json({ ok: true, reused: false, source: publicSource(source, req) })
  } catch (error) {
    next(error)
  }
})

app.post('/v1/sources/:token/refresh', requireAdmin, async (req, res, next) => {
  try {
    const source = sources.get(String(req.params.token))
    if (!source) return res.status(404).json({ error: 'source_not_found' })
    await refreshSource(source, 'manual')
    res.json({ ok: true, source: publicSource(source, req) })
  } catch (error) {
    next(error)
  }
})

app.delete('/v1/sources/:token', requireAdmin, async (req, res, next) => {
  try {
    const token = String(req.params.token)
    if (!sources.delete(token)) return res.status(404).json({ error: 'source_not_found' })
    await persistRegistry()
    res.status(204).end()
  } catch (error) {
    next(error)
  }
})

app.get('/stream/t/:token.m3u8', async (req, res, next) => {
  try {
    const source = sources.get(String(req.params.token))
    if (!source) return res.status(404).send('stream_not_found')
    source.lastRequestAt = nowIso()
    const current = await ensureFresh(source)
    const { body, finalSource } = await fetchManifest(current, current.upstreamUrl)
    if (checkStuckManifest(finalSource, current.upstreamUrl, body) && finalSource.kind === 'youtube') {
      await refreshSource(finalSource, 'manifest_stuck')
      return res.status(409).set('Retry-After', '1').send('stream_refreshing')
    }
    const rewritten = rewriteHlsManifest(body, current.upstreamUrl, (url) => proxyPath(finalSource, url))
    res.set({
      'Content-Type': 'application/vnd.apple.mpegurl',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'Access-Control-Allow-Origin': '*',
    }).send(rewritten)
  } catch (error) {
    next(error)
  }
})

app.get('/stream/t/:token/p/:encoded', async (req, res, next) => {
  try {
    const source = sources.get(String(req.params.token))
    if (!source) return res.status(404).send('stream_not_found')
    const encoded = String(req.params.encoded)
    const targetUrl = Buffer.from(encoded, 'base64url').toString('utf8')
    const signature = String(req.query.sig || '')
    if (!signature || !verifyProxySignature(source, targetUrl, signature)) return res.status(403).send('invalid_proxy_signature')
    await assertPublicHttps(targetUrl)
    source.lastRequestAt = nowIso()

    let response = await safeFetch(targetUrl, { headers: sourceHeaders(source, req.get('range')) })
    if ([401, 403, 404, 410].includes(response.status) && source.kind === 'youtube') {
      await refreshSource(source, `nested_http_${response.status}`)
      return res.status(410).set('Retry-After', '1').send('stream_source_refreshed')
    }

    const contentType = response.headers.get('content-type') || ''
    const looksLikeManifest = /mpegurl|application\/vnd\.apple\.mpegurl/i.test(contentType) || targetUrl.includes('.m3u8')
    if (looksLikeManifest) {
      const body = await response.text()
      if (!isHlsManifest(body)) throw new Error('Nested playlist is not HLS')
      if (checkStuckManifest(source, targetUrl, body) && source.kind === 'youtube') {
        await refreshSource(source, 'nested_manifest_stuck')
        return res.status(410).set('Retry-After', '1').send('stream_source_refreshed')
      }
      noteSuccess(source)
      const rewritten = rewriteHlsManifest(body, targetUrl, (url) => proxyPath(source, url))
      return res.set({
        'Content-Type': 'application/vnd.apple.mpegurl',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'Access-Control-Allow-Origin': '*',
      }).send(rewritten)
    }

    if (!response.ok && response.status !== 206) throw new Error(`Upstream resource returned HTTP ${response.status}`)
    noteSuccess(source)
    res.status(response.status)
    const passthroughHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']
    for (const header of passthroughHeaders) {
      const value = response.headers.get(header)
      if (value) res.setHeader(header, value)
    }
    res.setHeader('Cache-Control', 'public, max-age=30')
    res.setHeader('Access-Control-Allow-Origin', '*')
    if (!response.body) return res.end()
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      if (!res.write(chunk)) await new Promise<void>((resolve) => res.once('drain', resolve))
    }
    res.end()
  } catch (error) {
    next(error)
  }
})

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const message = error instanceof Error ? error.message : String(error)
  console.error(JSON.stringify({ event: 'request_failed', message }))
  const status = /private|HTTPS|not HLS|HLS manifest|input/i.test(message) ? 422 : 502
  res.status(status).json({ error: 'stream_gateway_error', message })
})

app.listen(PORT, '0.0.0.0', () => {
  console.info(JSON.stringify({ event: 'stream_gateway_started', port: PORT, sources: sources.size }))
})

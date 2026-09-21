import { useEffect, useState, type FormEvent } from 'react'
import { AlertTriangle, LoaderCircle, Radio, X } from 'lucide-react'
import { bootstrapOrganization } from './lib/api'
import { supabase } from './lib/supabase'
import './live-source.css'

function normalizeStreamSourceUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim())
    if (parsed.protocol !== 'https:') return null
    parsed.hash = ''
    return parsed.toString()
  } catch {
    return null
  }
}

function liveErrorMessage(code: string | null, detail?: string | null): string {
  switch (code) {
    case 'stream_source_url_invalid':
      return 'Use uma URL HTTPS válida do YouTube ou de uma transmissão HLS.'
    case 'show_stream_not_configured':
      return detail || 'O Show Stream Gateway ainda não está configurado no backend.'
    case 'stream_gateway_timeout':
      return detail || 'O serviço de streaming demorou demais para responder. Tente novamente.'
    case 'authentication_required':
    case 'authentication_invalid':
      return 'Sua sessão expirou. Entre novamente no Show Studio.'
    case 'organization_forbidden':
      return 'Sua conta não tem acesso a esta organização.'
    default:
      return detail || 'Não foi possível adicionar a transmissão.'
  }
}

async function edgeFunctionError(error: unknown): Promise<string> {
  const fallback = error instanceof Error ? error.message : null
  if (!error || typeof error !== 'object' || !('context' in error)) return liveErrorMessage(null, fallback)
  const context = (error as { context?: unknown }).context
  if (!(context instanceof Response)) return liveErrorMessage(null, fallback)
  try {
    const payload = await context.clone().json() as { error?: string; message?: string }
    return liveErrorMessage(payload.error ?? null, payload.message ?? fallback)
  } catch {
    return liveErrorMessage(null, fallback)
  }
}

export default function InlineLiveSource({ onAdded }: { onAdded: () => Promise<void> | void }) {
  const [open, setOpen] = useState(false)
  const [sourceUrl, setSourceUrl] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const normalizedUrl = normalizeStreamSourceUrl(sourceUrl)
  const invalidTypedUrl = sourceUrl.trim().length > 0 && !normalizedUrl

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, busy])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    const validSourceUrl = normalizeStreamSourceUrl(sourceUrl)
    if (!validSourceUrl) {
      setMessage('Cole uma URL HTTPS válida do YouTube ou de uma transmissão HLS.')
      return
    }

    setBusy(true)
    setMessage(null)
    try {
      const organizationId = await bootstrapOrganization()
      const { data, error } = await supabase.functions.invoke('add-live-source', {
        body: {
          organizationId,
          sourceUrl: validSourceUrl,
          name: name.trim() || undefined,
        },
      })
      if (error) throw error
      if (!data?.ok) throw new Error(liveErrorMessage(data?.error ?? null, data?.message ?? null))
      setSourceUrl('')
      setName('')
      await onAdded()
      setOpen(false)
    } catch (error) {
      setMessage(await edgeFunctionError(error))
    } finally {
      setBusy(false)
    }
  }

  return <>
    <button className="live-inline-button" onClick={() => { setOpen(true); setMessage(null) }}><Radio size={16}/> Adicionar transmissão</button>
    {open ? <div className="live-inline-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setOpen(false) }}>
      <section className="live-inline-dialog" role="dialog" aria-modal="true" aria-label="Adicionar transmissão">
        <div className="live-inline-head">
          <div>
            <span className="eyebrow">TRANSMISSÃO</span>
            <h2>Show Stream</h2>
            <p>Cole a origem da transmissão. O Show Stream transforma YouTube ou HLS externo em um endereço estável para os players.</p>
          </div>
          <button className="live-inline-close" disabled={busy} onClick={() => setOpen(false)} aria-label="Fechar"><X size={18}/></button>
        </div>
        <form className="live-inline-form" onSubmit={(event) => void submit(event)}>
          <label>URL da transmissão
            <input
              type="url"
              required
              autoFocus
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={invalidTypedUrl}
              placeholder="https://youtube.com/watch?v=... ou https://.../live.m3u8"
              value={sourceUrl}
              onChange={(event) => { setSourceUrl(event.target.value); setMessage(null) }}
            />
          </label>
          {invalidTypedUrl ? <div className="live-inline-validation"><AlertTriangle size={15}/><span>A origem precisa usar HTTPS.</span></div> : null}
          <label>Nome opcional<input placeholder="Ex.: Jornal ao vivo" value={name} onChange={(event) => setName(event.target.value)} /></label>
          <div className="live-inline-note"><strong>Fluxo nativo:</strong> origem → Show Stream → HLS tokenizado do Show → Show Player. Links TecLive antigos continuam aceitos durante a migração.</div>
          <button className="live-inline-submit" disabled={busy || !normalizedUrl}>{busy ? <LoaderCircle className="live-inline-spin" size={17}/> : <Radio size={17}/>} {busy ? 'Preparando transmissão…' : 'Adicionar à biblioteca'}</button>
          {message ? <div className="live-inline-message" role="alert">{message}</div> : null}
        </form>
      </section>
    </div> : null}
  </>
}

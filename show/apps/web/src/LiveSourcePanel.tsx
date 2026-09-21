import { useEffect, useState, type FormEvent } from 'react'
import { LoaderCircle, Radio, X } from 'lucide-react'
import { bootstrapOrganization } from './lib/api'
import { hasSupabaseConfig, supabase } from './lib/supabase'

export default function LiveSourcePanel() {
  const [authenticated, setAuthenticated] = useState(false)
  const [open, setOpen] = useState(false)
  const [youtubeUrl, setYoutubeUrl] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!hasSupabaseConfig || !supabase) return
    const client = supabase
    void client.auth.getSession().then(({ data }) => setAuthenticated(Boolean(data.session)))
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      setAuthenticated(Boolean(session))
      if (!session) setOpen(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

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
    setBusy(true)
    setMessage(null)
    try {
      const organizationId = await bootstrapOrganization()
      const { data, error } = await supabase.functions.invoke('add-live-source', {
        body: {
          organizationId,
          youtubeUrl: youtubeUrl.trim(),
          name: name.trim() || undefined,
        },
      })
      if (error) throw error
      if (!data?.ok) throw new Error(data?.message || data?.error || 'A transmissão não pôde ser adicionada.')
      setMessage('Transmissão adicionada. Ela já pode ser usada em playlists; o tempo padrão é 5 minutos.')
      setYoutubeUrl('')
      setName('')
      window.dispatchEvent(new CustomEvent('show:workspace-refresh'))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Falha ao adicionar transmissão.')
    } finally {
      setBusy(false)
    }
  }

  if (!hasSupabaseConfig || !authenticated) return null

  return <>
    <style>{`
      .live-trigger{position:fixed;right:20px;bottom:72px;z-index:90;border:1px solid #7b2833;background:#2a0f14;color:#ffdbe0;border-radius:999px;min-height:44px;padding:0 16px;display:flex;gap:8px;align-items:center;font:700 13px Inter,system-ui,sans-serif;box-shadow:0 16px 45px #0007;cursor:pointer}
      .live-trigger:hover{background:#35141a}.live-backdrop{position:fixed;inset:0;z-index:140;background:#020509c7;backdrop-filter:blur(9px);display:grid;place-items:center;padding:20px}
      .live-dialog{width:min(560px,96vw);max-height:min(760px,calc(100dvh - 40px));overflow:auto;background:#0b1016;border:1px solid #283440;border-radius:20px;padding:24px;color:#edf2f7;font-family:Inter,system-ui,sans-serif;box-shadow:0 35px 100px #000b}.live-head{display:flex;justify-content:space-between;gap:20px;align-items:flex-start}.live-head h2{margin:4px 0 5px;font-size:24px}.live-head p{margin:0;color:#8492a5;font-size:13px;line-height:1.5}.live-close{flex:0 0 auto;background:#131b24;border:1px solid #263240;color:#c4cfdb;width:40px;height:40px;border-radius:12px;display:grid;place-items:center;cursor:pointer}.live-form{display:grid;gap:15px;margin-top:22px}.live-form label{display:grid;gap:7px;color:#aab6c5;font-size:12px;font-weight:600}.live-form input{width:100%;min-height:46px;background:#080d12;border:1px solid #2a3745;color:#eef4fa;border-radius:11px;padding:12px 13px;outline:none;font:500 14px Inter,system-ui,sans-serif}.live-form input:focus{border-color:#7589a1}.live-submit{min-height:46px;border:0;background:#eef3f8;color:#0b1118;border-radius:11px;padding:0 15px;font-weight:800;display:flex;justify-content:center;align-items:center;gap:8px;cursor:pointer}.live-submit:disabled{opacity:.55;cursor:default}.live-note{background:#101821;border:1px solid #202d3a;border-radius:13px;padding:12px 14px;color:#8f9dae;font-size:12px;line-height:1.55}.live-message{font-size:12px;color:#b8c6d5;line-height:1.5}.live-spin{animation:live-spin .8s linear infinite}@keyframes live-spin{to{transform:rotate(360deg)}}
      @media(max-width:720px){.live-trigger{right:12px;bottom:142px;z-index:110;min-height:42px;padding:0 13px;font-size:11px}.live-backdrop{align-items:end;padding:12px 12px calc(84px + env(safe-area-inset-bottom))}.live-dialog{width:100%;max-height:calc(100dvh - 112px);border-radius:18px;padding:20px}.live-head h2{font-size:22px}.live-head p{font-size:12px}.live-form{margin-top:18px}}
      @media(max-width:430px){.live-trigger{width:44px;padding:0;justify-content:center}.live-trigger svg{margin:0}.live-trigger{font-size:0}.live-dialog{padding:18px 16px}.live-head{gap:12px}}
    `}</style>

    <button className="live-trigger" onClick={() => { setOpen(true); setMessage(null) }}><Radio size={16}/> Adicionar transmissão</button>

    {open ? <div className="live-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setOpen(false) }}>
      <section className="live-dialog" role="dialog" aria-modal="true" aria-label="Adicionar transmissão">
        <div className="live-head">
          <div><span>TRANSMISSÃO</span><h2>YouTube Live</h2><p>O Show usa o TecLive para transformar a live em HLS estável para o player.</p></div>
          <button className="live-close" disabled={busy} onClick={() => setOpen(false)} aria-label="Fechar"><X size={18}/></button>
        </div>
        <form className="live-form" onSubmit={(event) => void submit(event)}>
          <label>URL do YouTube<input type="url" required placeholder="https://www.youtube.com/watch?v=..." value={youtubeUrl} onChange={(event) => setYoutubeUrl(event.target.value)} /></label>
          <label>Nome opcional<input placeholder="Ex.: Jornal ao vivo" value={name} onChange={(event) => setName(event.target.value)} /></label>
          <div className="live-note">A transmissão entra na biblioteca como <strong>Live</strong>. Em uma playlist nova, ela recebe 300 segundos por padrão. Se a rede estiver indisponível no player, a live é ignorada e a reprodução local continua.</div>
          <button className="live-submit" disabled={busy}>{busy ? <LoaderCircle className="live-spin" size={17}/> : <Radio size={17}/>} {busy ? 'Preparando transmissão…' : 'Adicionar à biblioteca'}</button>
          {message ? <div className="live-message">{message}</div> : null}
        </form>
      </section>
    </div> : null}
  </>
}

import { useEffect, useMemo, useState } from 'react'
import {
  Clock3,
  Image as ImageIcon,
  LoaderCircle,
  Radio,
  Save,
  Video,
  X,
} from 'lucide-react'
import { bootstrapOrganization } from './lib/api'
import { hasSupabaseConfig, supabase } from './lib/supabase'

type TimingMedia = {
  id: string
  name: string
  kind: 'image' | 'video' | 'live'
}

type TimingPlaylist = {
  id: string
  name: string
}

type TimingItem = {
  id: string
  playlistId: string
  mediaId: string
  position: number
  durationSeconds: number | null
}

function parseDuration(kind: TimingMedia['kind'], raw: string): number | null {
  const value = raw.trim()
  if (!value) {
    if (kind === 'image') return 10
    if (kind === 'live') throw new Error('Transmissões ao vivo precisam de uma duração em segundos.')
    return null
  }
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 86_400) {
    throw new Error('A duração deve ser um número inteiro entre 1 e 86400 segundos.')
  }
  return parsed
}

function mediaLabel(kind: TimingMedia['kind']) {
  if (kind === 'live') return 'Transmissão ao vivo'
  if (kind === 'video') return 'Vídeo'
  return 'Imagem'
}

export default function PlaylistTimingPanel() {
  const [authenticated, setAuthenticated] = useState(false)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [playlists, setPlaylists] = useState<TimingPlaylist[]>([])
  const [media, setMedia] = useState<TimingMedia[]>([])
  const [items, setItems] = useState<TimingItem[]>([])
  const [durations, setDurations] = useState<Record<string, string>>({})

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
      if (event.key === 'Escape' && !saving) setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, saving])

  const mediaById = useMemo(() => new Map(media.map((item) => [item.id, item])), [media])
  const itemsByPlaylist = useMemo(() => {
    const grouped = new Map<string, TimingItem[]>()
    for (const item of items) {
      const current = grouped.get(item.playlistId) ?? []
      current.push(item)
      grouped.set(item.playlistId, current)
    }
    for (const current of grouped.values()) current.sort((a, b) => a.position - b.position)
    return grouped
  }, [items])

  async function load() {
    if (!supabase) return
    setLoading(true)
    setMessage(null)
    try {
      const organizationId = await bootstrapOrganization()
      const [playlistResult, mediaResult] = await Promise.all([
        supabase.from('playlists').select('id,name').eq('organization_id', organizationId).order('created_at', { ascending: false }),
        supabase.from('media').select('id,name,kind').eq('organization_id', organizationId).order('created_at', { ascending: false }),
      ])
      if (playlistResult.error) throw playlistResult.error
      if (mediaResult.error) throw mediaResult.error

      const nextPlaylists = (playlistResult.data ?? []).map((row) => ({ id: String(row.id), name: String(row.name) }))
      const nextMedia = (mediaResult.data ?? []).map((row) => ({
        id: String(row.id),
        name: String(row.name),
        kind: row.kind as TimingMedia['kind'],
      }))
      const playlistIds = nextPlaylists.map((playlist) => playlist.id)
      let nextItems: TimingItem[] = []

      if (playlistIds.length > 0) {
        const itemResult = await supabase
          .from('playlist_items')
          .select('id,playlist_id,media_id,position,duration_seconds')
          .in('playlist_id', playlistIds)
          .order('position', { ascending: true })
        if (itemResult.error) throw itemResult.error
        nextItems = (itemResult.data ?? []).map((row) => ({
          id: String(row.id),
          playlistId: String(row.playlist_id),
          mediaId: String(row.media_id),
          position: Number(row.position),
          durationSeconds: row.duration_seconds === null ? null : Number(row.duration_seconds),
        }))
      }

      const nextMediaById = new Map(nextMedia.map((item) => [item.id, item]))
      const nextDurations: Record<string, string> = {}
      for (const item of nextItems) {
        const asset = nextMediaById.get(item.mediaId)
        nextDurations[item.id] = item.durationSeconds === null
          ? asset?.kind === 'image' ? '10' : asset?.kind === 'live' ? '300' : ''
          : String(item.durationSeconds)
      }

      setPlaylists(nextPlaylists)
      setMedia(nextMedia)
      setItems(nextItems)
      setDurations(nextDurations)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível carregar os tempos.')
    } finally {
      setLoading(false)
    }
  }

  async function showPanel() {
    setOpen(true)
    await load()
  }

  async function save() {
    if (!supabase) return
    setSaving(true)
    setMessage(null)
    try {
      for (const item of items) {
        const asset = mediaById.get(item.mediaId)
        if (!asset) continue
        const durationSeconds = parseDuration(asset.kind, durations[item.id] ?? '')
        const { error } = await supabase
          .from('playlist_items')
          .update({ duration_seconds: durationSeconds })
          .eq('id', item.id)
        if (error) throw error
      }
      setMessage('Tempos salvos. Republique a playlist na tela para gerar uma nova revision.')
      await load()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível salvar os tempos.')
    } finally {
      setSaving(false)
    }
  }

  if (!hasSupabaseConfig || !authenticated) return null

  return <>
    <style>{`
      .timing-trigger{position:fixed;right:20px;bottom:20px;z-index:90;border:1px solid #273444;background:#f4f7fb;color:#111822;border-radius:999px;min-height:44px;padding:0 16px;display:flex;gap:8px;align-items:center;font:700 13px Inter,system-ui,sans-serif;box-shadow:0 16px 45px #0007;cursor:pointer}
      .timing-backdrop{position:fixed;inset:0;z-index:130;background:#020509b8;backdrop-filter:blur(8px);display:flex;justify-content:flex-end}.timing-panel{width:min(620px,94vw);height:100%;overflow:auto;background:#0b1016;border-left:1px solid #202b38;padding:26px;color:#edf2f7;font-family:Inter,system-ui,sans-serif;box-shadow:-30px 0 70px #0008}
      .timing-head{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;margin-bottom:22px}.timing-head h2{font-size:24px;margin:4px 0 5px}.timing-head p{margin:0;color:#8492a5;font-size:13px;line-height:1.5}.timing-close{flex:0 0 auto;background:#131b24;border:1px solid #263240;color:#c4cfdb;width:40px;height:40px;border-radius:12px;display:grid;place-items:center;cursor:pointer}
      .timing-help{background:#101821;border:1px solid #202d3a;border-radius:14px;padding:13px 15px;color:#9aa8b9;font-size:12px;line-height:1.55;margin-bottom:18px}.timing-help strong{color:#eef4fa}
      .timing-playlist{border:1px solid #1f2a36;border-radius:16px;background:#0e151d;margin-bottom:14px;overflow:hidden}.timing-playlist-title{padding:14px 16px;border-bottom:1px solid #1d2833;display:flex;justify-content:space-between;gap:16px;align-items:center}.timing-playlist-title strong{font-size:14px}.timing-playlist-title span{font-size:11px;color:#758397}
      .timing-item{display:grid;grid-template-columns:minmax(0,1fr) 130px;gap:14px;align-items:center;padding:13px 16px;border-bottom:1px solid #18222d}.timing-item:last-child{border-bottom:0}.timing-asset{display:flex;gap:10px;min-width:0;align-items:center}.timing-asset svg{flex:0 0 auto;color:#8d9caf}.timing-asset div{min-width:0}.timing-asset strong{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px}.timing-asset small{display:block;color:#69778a;font-size:11px;margin-top:3px}.timing-duration{display:flex;align-items:center;gap:7px}.timing-duration input{width:85px;min-height:42px;background:#080d12;border:1px solid #2a3745;color:#eef4fa;border-radius:10px;padding:9px 10px;outline:none}.timing-duration input:focus{border-color:#71839a}.timing-duration span{font-size:11px;color:#718094}
      .timing-actions{position:sticky;bottom:-26px;margin:20px -26px -26px;padding:16px 26px;background:#0b1016f2;border-top:1px solid #202a35;display:flex;gap:12px;align-items:center}.timing-save{min-height:44px;border:0;background:#eef3f8;color:#0b1118;border-radius:11px;padding:0 15px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:8px;cursor:pointer}.timing-save:disabled{opacity:.55;cursor:default}.timing-message{font-size:12px;color:#9cabbc;line-height:1.4}.timing-empty{border:1px dashed #293644;border-radius:16px;padding:30px;text-align:center;color:#7e8b9d}.timing-spin{animation:timing-spin .8s linear infinite}@keyframes timing-spin{to{transform:rotate(360deg)}}
      @media(max-width:720px){.timing-trigger{right:12px;bottom:92px;z-index:110;min-height:42px;padding:0 13px;font-size:11px}.timing-backdrop{align-items:flex-end;padding-bottom:72px}.timing-panel{width:100%;height:min(82dvh,760px);border-left:0;border-top:1px solid #202b38;border-radius:18px 18px 0 0;padding:20px}.timing-item{grid-template-columns:minmax(0,1fr) 112px;padding:12px}.timing-actions{bottom:-20px;margin:18px -20px -20px;padding:14px 20px}.timing-help{font-size:11px}}
      @media(max-width:520px){.timing-trigger{width:44px;padding:0;justify-content:center;font-size:0}.timing-panel{height:calc(100dvh - 84px)}.timing-head{gap:12px}.timing-head h2{font-size:22px}.timing-head p{font-size:12px}.timing-item{grid-template-columns:1fr;gap:10px}.timing-duration input{width:100%}.timing-actions{flex-direction:column;align-items:stretch}.timing-message{text-align:center}.timing-playlist-title{align-items:flex-start;flex-direction:column;gap:5px}}
    `}</style>

    <button className="timing-trigger" onClick={() => void showPanel()}><Clock3 size={16}/> Tempos das mídias</button>

    {open ? <div className="timing-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setOpen(false) }}>
      <aside className="timing-panel" role="dialog" aria-modal="true" aria-label="Tempos das mídias">
        <div className="timing-head">
          <div><span>PLAYLISTS</span><h2>Tempo por mídia</h2><p>Defina por quanto tempo cada item permanece na tela.</p></div>
          <button className="timing-close" disabled={saving} onClick={() => setOpen(false)} aria-label="Fechar"><X size={18}/></button>
        </div>

        <div className="timing-help"><strong>Imagem:</strong> padrão de 10 s. <strong>Vídeo:</strong> deixe vazio para tocar uma vez até o fim; informe segundos para limitar ou repetir. <strong>Live:</strong> a duração é obrigatória; padrão de 300 s.</div>

        {loading ? <div className="timing-empty"><LoaderCircle className="timing-spin" size={22}/><p>Carregando playlists…</p></div> : playlists.length === 0 ? <div className="timing-empty">Nenhuma playlist criada.</div> : playlists.map((playlist) => {
          const playlistItems = itemsByPlaylist.get(playlist.id) ?? []
          return <section className="timing-playlist" key={playlist.id}>
            <div className="timing-playlist-title"><strong>{playlist.name}</strong><span>{playlistItems.length} itens</span></div>
            {playlistItems.length === 0 ? <div className="timing-item"><span>Playlist vazia</span></div> : playlistItems.map((item) => {
              const asset = mediaById.get(item.mediaId)
              if (!asset) return null
              return <div className="timing-item" key={item.id}>
                <div className="timing-asset">
                  {asset.kind === 'live' ? <Radio size={17}/> : asset.kind === 'video' ? <Video size={17}/> : <ImageIcon size={17}/>}<div><strong>{asset.name}</strong><small>{mediaLabel(asset.kind)} · posição {item.position + 1}</small></div>
                </div>
                <label className="timing-duration">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={86400}
                    placeholder={asset.kind === 'video' ? 'Até o fim' : asset.kind === 'live' ? '300' : '10'}
                    value={durations[item.id] ?? ''}
                    onChange={(event) => setDurations((current) => ({ ...current, [item.id]: event.target.value }))}
                    aria-label={`Duração de ${asset.name} em segundos`}
                  />
                  <span>seg</span>
                </label>
              </div>
            })}
          </section>
        })}

        <div className="timing-actions">
          <button className="timing-save" disabled={saving || loading || items.length === 0} onClick={() => void save()}>{saving ? <LoaderCircle className="timing-spin" size={16}/> : <Save size={16}/>} Salvar tempos</button>
          {message ? <span className="timing-message">{message}</span> : <span className="timing-message">Depois de alterar, publique novamente a playlist na tela.</span>}
        </div>
      </aside>
    </div> : null}
  </>
}

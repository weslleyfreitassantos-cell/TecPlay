import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CirclePlay,
  Clock3,
  Cloud,
  CloudOff,
  HardDrive,
  Image as ImageIcon,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Monitor,
  Plus,
  RefreshCw,
  Send,
  Upload,
  Video,
  Wifi,
} from 'lucide-react'
import { type Session } from '@supabase/supabase-js'
import {
  bootstrapOrganization,
  claimScreen,
  createPlaylist,
  fetchWorkspace,
  publishPlaylist,
  uploadMedia,
} from './lib/api'
import { hasSupabaseConfig, supabase } from './lib/supabase'
import type { MediaRecord, PlaylistRecord, ScreenRecord, WorkspaceData } from './types'

type Page = 'dashboard' | 'media' | 'playlists' | 'screens' | 'schedule'

const nav: Array<{ id: Page; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Visão geral', icon: LayoutDashboard },
  { id: 'media', label: 'Mídias', icon: ImageIcon },
  { id: 'playlists', label: 'Playlists', icon: CirclePlay },
  { id: 'screens', label: 'Telas', icon: Monitor },
  { id: 'schedule', label: 'Programação', icon: Clock3 },
]

const demoMedia: MediaRecord[] = [
  {
    id: 'media-demo-1',
    name: 'Boas-vindas.png',
    kind: 'image',
    publicUrl: '',
    mimeType: 'image/png',
    sizeBytes: 1_420_000,
    sha256: '0'.repeat(64),
    createdAt: new Date().toISOString(),
  },
  {
    id: 'media-demo-2',
    name: 'Institucional.mp4',
    kind: 'video',
    publicUrl: '',
    mimeType: 'video/mp4',
    sizeBytes: 42_000_000,
    sha256: '1'.repeat(64),
    createdAt: new Date().toISOString(),
  },
]

const demoScreen: ScreenRecord = {
  id: 'screen-demo-1',
  name: 'Recepção',
  status: 'online',
  playerVersion: '0.3.0-debug',
  playerState: 'PLAYING',
  syncState: 'ACTIVE',
  currentRevision: 3,
  desiredRevision: 3,
  targetRevision: 3,
  lastSeenAt: new Date().toISOString(),
  lastSyncAt: new Date().toISOString(),
  storageFreeBytes: 6_400_000_000,
  storageTotalBytes: 16_000_000_000,
  lastErrorCode: null,
  lastErrorAssetId: null,
  lastErrorMessage: null,
  lastErrorAt: null,
  latestDeployment: {
    revision: 3,
    status: 'ACTIVE',
    updatedAt: new Date().toISOString(),
    activatedAt: new Date().toISOString(),
    failureCode: null,
    failureAssetId: null,
    failureMessage: null,
    failureAt: null,
  },
}

const demoData: WorkspaceData = {
  media: demoMedia,
  playlists: [{
    id: 'playlist-demo-1',
    name: 'Recepção principal',
    items: [
      { id: 'item-demo-1', mediaId: 'media-demo-1', position: 0, durationSeconds: 10 },
      { id: 'item-demo-2', mediaId: 'media-demo-2', position: 1, durationSeconds: null },
    ],
  }],
  screens: [demoScreen],
}

function timeAgo(value: string | null) {
  if (!value) return 'sem contato'
  const timestamp = new Date(value).getTime()
  if (!Number.isFinite(timestamp)) return 'data inválida'
  const delta = Math.max(0, Date.now() - timestamp)
  if (delta < 20_000) return 'agora'
  if (delta < 60_000) return `há ${Math.floor(delta / 1000)}s`
  if (delta < 3_600_000) return `há ${Math.floor(delta / 60_000)} min`
  if (delta < 86_400_000) return `há ${Math.floor(delta / 3_600_000)} h`
  return `há ${Math.floor(delta / 86_400_000)} d`
}

function humanBytes(value: number | null) {
  if (value === null || value < 0) return '—'
  if (value === 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let size = value
  let unit = 0
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit += 1
  }
  return `${size >= 10 || unit === 0 ? size.toFixed(0) : size.toFixed(1)} ${units[unit]}`
}

function statusLabel(status: ScreenRecord['status']) {
  return {
    online: 'Online',
    degraded: 'Degradada',
    offline: 'Offline',
    unknown: 'Desconhecida',
  }[status]
}

function syncLabel(screen: ScreenRecord) {
  if (screen.syncState === 'ACTIVE') return 'Sincronizado'
  if (screen.syncState === 'FAILED') return 'Falhou'
  if (screen.syncState === 'IDLE') return 'Aguardando'
  return screen.syncState.charAt(0) + screen.syncState.slice(1).toLowerCase()
}

function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setMessage(null)
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      } else {
        const { error } = await supabase.auth.signUp({ email, password })
        if (error) throw error
        setMessage('Conta criada. Se a confirmação por e-mail estiver ativa, confirme antes de entrar.')
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Falha na autenticação.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="auth-shell"><div className="auth-card">
    <div className="brand auth-brand"><div className="brand-mark">S</div><div><strong>Show</strong><span>Studio</span></div></div>
    <p className="eyebrow">CONTROLE DE TELAS</p>
    <h1>{mode === 'login' ? 'Entre no Studio' : 'Crie sua conta'}</h1>
    <p className="muted">A mesma conta administra mídias, playlists e players.</p>
    <form onSubmit={submit} className="form-stack">
      <label>E-mail<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
      <label>Senha<input type="password" minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
      <button className="primary wide" disabled={busy}>
        {busy ? <LoaderCircle className="spin" size={18} /> : null}
        {mode === 'login' ? 'Entrar' : 'Criar conta'}
      </button>
    </form>
    {message ? <div className="notice">{message}</div> : null}
    <button className="text-button" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
      {mode === 'login' ? 'Ainda não tenho conta' : 'Já tenho uma conta'}
    </button>
  </div></div>
}

function Dashboard({ data, onNavigate }: { data: WorkspaceData; onNavigate: (page: Page) => void }) {
  const online = data.screens.filter((screen) => screen.status === 'online').length
  const attention = data.screens.filter((screen) => screen.status === 'degraded' || screen.status === 'offline').length
  const synced = data.screens.filter((screen) => screen.currentRevision === screen.desiredRevision && screen.syncState === 'ACTIVE').length
  const syncPercent = data.screens.length ? Math.round((synced / data.screens.length) * 100) : 0
  const totalBytes = data.media.reduce((sum, item) => sum + (item.sizeBytes ?? 0), 0)

  return <>
    <header className="page-header">
      <div><p className="eyebrow">REDE</p><h1>Visão geral</h1><p>Saúde da frota, sincronização e publicação em tempo real.</p></div>
      <button className="primary" onClick={() => onNavigate('screens')}><Plus size={18} /> Conectar tela</button>
    </header>
    <section className="metrics">
      <article><span>Telas</span><strong>{data.screens.length}</strong><small>{online} online · {attention} atenção</small></article>
      <article><span>Mídias</span><strong>{data.media.length}</strong><small>{humanBytes(totalBytes)} armazenados</small></article>
      <article><span>Playlists</span><strong>{data.playlists.length}</strong><small>prontas para publicar</small></article>
      <article><span>Sincronização</span><strong>{syncPercent}%</strong><small>{synced} de {data.screens.length} ativas</small></article>
    </section>
    <section className="panel">
      <div className="panel-title"><div><p className="eyebrow">DISPOSITIVOS</p><h2>Telas</h2></div><button className="ghost" onClick={() => onNavigate('screens')}>Ver todas</button></div>
      {data.screens.length === 0
        ? <div className="compact-empty"><Monitor size={22} /><span>Nenhuma tela conectada.</span></div>
        : <div className="screen-list">{data.screens.slice(0, 5).map((screen) => <div className="screen-row" key={screen.id}>
          <div className="screen-icon"><Monitor size={20} /></div>
          <div className="grow"><strong>{screen.name}</strong><span>{syncLabel(screen)} · revision {screen.currentRevision ?? '—'} · {timeAgo(screen.lastSeenAt)}</span></div>
          <span className={`status ${screen.status}`}>{statusLabel(screen.status)}</span>
        </div>)}</div>}
    </section>
  </>
}

function MediaPage({ media, onUpload, busy }: { media: MediaRecord[]; onUpload: (file: File) => void; busy: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null)
  return <>
    <header className="page-header">
      <div><p className="eyebrow">CONTEÚDO</p><h1>Mídias</h1><p>Envie uma vez e reutilize em quantas playlists quiser.</p></div>
      <button className="primary" disabled={busy} onClick={() => inputRef.current?.click()}>{busy ? <LoaderCircle className="spin" size={18} /> : <Upload size={18} />} Enviar mídia</button>
      <input ref={inputRef} hidden type="file" accept="image/*,video/*" onChange={(event) => { const file = event.target.files?.[0]; if (file) onUpload(file); event.currentTarget.value = '' }} />
    </header>
    {media.length === 0
      ? <section className="empty"><Upload size={28}/><h2>Sua biblioteca está vazia</h2><p>Envie JPG, PNG, WebP ou MP4 para começar.</p></section>
      : <section className="media-grid">{media.map((item) => <article className="media-card" key={item.id}>
        <div className="media-thumb">{item.publicUrl && item.kind === 'image' ? <img src={item.publicUrl} alt="" /> : item.kind === 'video' ? <Video size={34}/> : <ImageIcon size={30}/>}</div>
        <strong title={item.name}>{item.name}</strong><span>{item.kind === 'image' ? 'Imagem' : 'Vídeo'} · {humanBytes(item.sizeBytes)}</span><code>{item.sha256.slice(0, 10)}…</code>
      </article>)}</section>}
  </>
}

function PlaylistPage({ playlists, media, busy, onCreate }: { playlists: PlaylistRecord[]; media: MediaRecord[]; busy: boolean; onCreate: (name: string, mediaIds: string[]) => void }) {
  const [name, setName] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  function submit(event: FormEvent) {
    event.preventDefault()
    onCreate(name, selected)
    setName('')
    setSelected([])
  }

  return <>
    <header className="page-header"><div><p className="eyebrow">SEQUÊNCIA</p><h1>Playlists</h1><p>Monte a ordem de reprodução. Imagens usam 10 segundos por padrão.</p></div></header>
    <div className="two-column">
      <section className="panel"><div className="panel-title"><div><p className="eyebrow">CRIAR</p><h2>Nova playlist</h2></div></div>
        <form className="form-stack" onSubmit={submit}>
          <label>Nome<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Recepção principal" /></label>
          <div><span className="field-label">Mídias</span><div className="check-list">
            {media.length === 0 ? <p className="muted">Envie uma mídia primeiro.</p> : media.map((item) => <label className="check-row" key={item.id}>
              <input type="checkbox" checked={selected.includes(item.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))}/>
              {item.kind === 'video' ? <Video size={16}/> : <ImageIcon size={16}/>}<span>{item.name}</span>
            </label>)}
          </div></div>
          <button className="primary" disabled={busy || media.length === 0}>{busy ? <LoaderCircle className="spin" size={18}/> : <Plus size={18}/>} Criar playlist</button>
        </form>
      </section>
      <section className="panel"><div className="panel-title"><div><p className="eyebrow">BIBLIOTECA</p><h2>Playlists prontas</h2></div></div>
        <div className="playlist-list">{playlists.length === 0 ? <div className="compact-empty"><CirclePlay size={22}/><span>Nenhuma playlist.</span></div> : playlists.map((playlist) => <article className="playlist-row" key={playlist.id}>
          <div><strong>{playlist.name}</strong><span>{playlist.items.length} itens</span></div>
          <div className="mini-stack">{playlist.items.slice(0, 4).map((item) => { const asset = media.find((candidate) => candidate.id === item.mediaId); return <span key={item.id}>{asset?.name ?? 'Mídia removida'}</span> })}</div>
        </article>)}</div>
      </section>
    </div>
  </>
}

function ScreensPage({ screens, playlists, busy, onClaim, onPublish }: { screens: ScreenRecord[]; playlists: PlaylistRecord[]; busy: boolean; onClaim: (code: string, name: string) => void; onPublish: (screenId: string, playlistId: string) => void }) {
  const [code, setCode] = useState('')
  const [name, setName] = useState('Recepção')
  const [selection, setSelection] = useState<Record<string, string>>({})
  function submit(event: FormEvent) {
    event.preventDefault()
    onClaim(code, name)
    setCode('')
  }

  return <>
    <header className="page-header"><div><p className="eyebrow">PLAYERS</p><h1>Telas</h1><p>Status derivado do heartbeat, progresso da revision e FIRST_LOSS quando algo falha.</p></div></header>
    <section className="panel claim-panel">
      <div><p className="eyebrow">PAREAMENTO</p><h2>Conectar uma nova tela</h2><p className="muted">Abra o Show Player no Android. Ele exibirá um código de 6 dígitos.</p></div>
      <form className="inline-form" onSubmit={submit}><input value={code} inputMode="numeric" maxLength={7} onChange={(event) => setCode(event.target.value)} placeholder="384291"/><input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nome da tela"/><button className="primary" disabled={busy}><Plus size={18}/> Conectar</button></form>
    </section>
    <section className="device-grid">
      {screens.length === 0 ? <div className="empty wide-card"><Monitor size={28}/><h2>Nenhum player pareado</h2><p>Use o código exibido no APK para conectar o primeiro.</p></div> : screens.map((screen) => {
        const deployment = screen.latestDeployment
        const storageText = screen.storageFreeBytes === null ? '—' : `${humanBytes(screen.storageFreeBytes)} livres`
        return <article className={`device-card ${screen.lastErrorCode ? 'has-error' : ''}`} key={screen.id}>
          <div className="device-card-head"><div className="screen-icon"><Monitor size={20}/></div><span className={`status ${screen.status}`}>{statusLabel(screen.status)}</span></div>
          <h3>{screen.name}</h3>
          <div className="telemetry-strip"><span><Activity size={14}/>{syncLabel(screen)}</span><span>{screen.playerState ?? 'SEM ESTADO'}</span></div>
          <div className="device-meta">
            <span><b>Player</b>{screen.playerVersion ?? '—'}</span>
            <span><b>Contato</b>{timeAgo(screen.lastSeenAt)}</span>
            <span><b>Revision</b>{screen.currentRevision ?? '—'} / {screen.desiredRevision ?? '—'}</span>
            <span><b>Último sync</b>{timeAgo(screen.lastSyncAt)}</span>
            <span><b>Armazenamento</b><span className="meta-inline"><HardDrive size={12}/>{storageText}</span></span>
            <span><b>Deployment</b>{deployment ? `r${deployment.revision} · ${deployment.status}` : '—'}</span>
          </div>
          {screen.lastErrorCode ? <div className="first-loss">
            <div className="first-loss-title"><AlertTriangle size={16}/><strong>FIRST_LOSS · {screen.lastErrorCode}</strong></div>
            <span>revision {screen.targetRevision ?? screen.desiredRevision ?? '—'} · asset {screen.lastErrorAssetId ?? '—'}</span>
            {screen.lastErrorMessage ? <p>{screen.lastErrorMessage}</p> : null}
            <small>{timeAgo(screen.lastErrorAt)}</small>
          </div> : null}
          <div className="publish-row">
            <select value={selection[screen.id] ?? ''} onChange={(event) => setSelection((current) => ({ ...current, [screen.id]: event.target.value }))}><option value="">Escolha a playlist</option>{playlists.map((playlist) => <option key={playlist.id} value={playlist.id}>{playlist.name}</option>)}</select>
            <button className="primary" disabled={busy || !selection[screen.id]} onClick={() => onPublish(screen.id, selection[screen.id])}><Send size={17}/> Publicar</button>
          </div>
        </article>
      })}
    </section>
  </>
}

function SchedulePage() {
  return <><header className="page-header"><div><p className="eyebrow">PRÓXIMA FATIA</p><h1>Programação</h1><p>Agendamento entra depois da observabilidade do player estar consolidada.</p></div></header><section className="empty"><Clock3 size={28}/><h2>Sequência intencional</h2><p>Primeiro tornamos a frota diagnosticável. Depois entram datas, horários e recorrência.</p></section></>
}

function Studio({ session }: { session: Session | null }) {
  const isDemo = !hasSupabaseConfig
  const [page, setPage] = useState<Page>('dashboard')
  const [organizationId, setOrganizationId] = useState<string | null>(null)
  const [data, setData] = useState<WorkspaceData>(demoData)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(!isDemo)
  const [toast, setToast] = useState<string | null>(null)
  const onlineCount = useMemo(() => data.screens.filter((screen) => screen.status === 'online').length, [data.screens])

  async function refresh(orgId = organizationId) {
    if (isDemo || !orgId) return
    setData(await fetchWorkspace(orgId))
  }

  useEffect(() => {
    if (isDemo || !session) return
    let cancelled = false
    void (async () => {
      try {
        const orgId = await bootstrapOrganization()
        if (cancelled) return
        setOrganizationId(orgId)
        setData(await fetchWorkspace(orgId))
      } catch (error) {
        if (!cancelled) setToast(error instanceof Error ? error.message : 'Falha ao carregar o Studio.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [isDemo, session])

  useEffect(() => {
    if (isDemo || !organizationId) return
    const timer = window.setInterval(() => {
      void fetchWorkspace(organizationId).then(setData).catch(() => undefined)
    }, 15_000)
    return () => window.clearInterval(timer)
  }, [isDemo, organizationId])

  async function run(action: () => Promise<void>, success: string) {
    setBusy(true)
    setToast(null)
    try {
      await action()
      await refresh()
      setToast(success)
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'A operação falhou.')
    } finally {
      setBusy(false)
    }
  }

  function handleUpload(file: File) {
    if (isDemo) {
      const kind = file.type.startsWith('video/') ? 'video' : 'image'
      const item: MediaRecord = { id: crypto.randomUUID(), name: file.name, kind, publicUrl: kind === 'image' ? URL.createObjectURL(file) : '', mimeType: file.type, sizeBytes: file.size, sha256: 'd'.repeat(64), createdAt: new Date().toISOString() }
      setData((current) => ({ ...current, media: [item, ...current.media] }))
      setToast('Mídia adicionada no modo demonstração.')
      return
    }
    if (organizationId) void run(() => uploadMedia(organizationId, file), 'Mídia enviada e hash SHA-256 calculado.')
  }

  function handleCreatePlaylist(name: string, mediaIds: string[]) {
    const selected = mediaIds.map((id) => data.media.find((item) => item.id === id)).filter((item): item is MediaRecord => Boolean(item))
    if (isDemo) {
      if (!name.trim() || selected.length === 0) { setToast('Informe um nome e selecione pelo menos uma mídia.'); return }
      const playlist: PlaylistRecord = { id: crypto.randomUUID(), name: name.trim(), items: selected.map((item, position) => ({ id: crypto.randomUUID(), mediaId: item.id, position, durationSeconds: item.kind === 'image' ? 10 : null })) }
      setData((current) => ({ ...current, playlists: [playlist, ...current.playlists] }))
      setToast('Playlist criada no modo demonstração.')
      return
    }
    if (organizationId) void run(() => createPlaylist(organizationId, name, selected), 'Playlist criada.')
  }

  function handleClaim(code: string, name: string) {
    if (isDemo) {
      const screen: ScreenRecord = {
        ...demoScreen,
        id: crypto.randomUUID(),
        name: name.trim() || 'Nova tela',
        status: 'unknown',
        playerVersion: null,
        playerState: null,
        syncState: 'IDLE',
        currentRevision: null,
        desiredRevision: null,
        targetRevision: null,
        lastSeenAt: null,
        lastSyncAt: null,
        latestDeployment: null,
      }
      setData((current) => ({ ...current, screens: [...current.screens, screen] }))
      setToast(`Código ${code || 'demo'} conectado no modo demonstração.`)
      return
    }
    void run(async () => { await claimScreen(code, name) }, 'Tela conectada.')
  }

  function handlePublish(screenId: string, playlistId: string) {
    if (isDemo) {
      const revision = Math.max(0, ...data.screens.map((screen) => screen.desiredRevision ?? 0)) + 1
      setData((current) => ({ ...current, screens: current.screens.map((screen) => screen.id === screenId ? { ...screen, desiredRevision: revision, targetRevision: revision, syncState: 'PENDING', status: 'degraded' } : screen) }))
      setToast(`Revision ${revision} publicada no modo demonstração.`)
      return
    }
    void run(async () => { await publishPlaylist(screenId, playlistId) }, 'Publicação concluída.')
  }

  if (loading) return <div className="loading-screen"><LoaderCircle className="spin" size={30}/><span>Carregando Studio…</span></div>

  return <div className="app-shell">
    <aside>
      <div className="brand"><div className="brand-mark">S</div><div><strong>Show</strong><span>Studio</span></div></div>
      <nav>{nav.map(({ id, label, icon: Icon }) => <button key={id} className={page === id ? 'active' : ''} onClick={() => setPage(id)}><Icon size={19}/>{label}</button>)}</nav>
      <div className="aside-bottom">
        <div className="environment-pill">{isDemo ? <CloudOff size={15}/> : <Cloud size={15}/>}<span>{isDemo ? 'Modo demonstração' : 'Supabase conectado'}</span></div>
        <div className="device-pill"><span className="pulse"/><div><strong>{onlineCount} telas online</strong><small>{data.screens.length} cadastradas</small></div></div>
        {!isDemo && supabase ? <button className="logout" onClick={() => void supabase.auth.signOut()}><LogOut size={16}/> Sair</button> : null}
      </div>
    </aside>
    <main>
      <div className="top-actions"><button className="icon-button" title="Atualizar" disabled={busy || isDemo} onClick={() => void run(async () => refresh(), 'Dados atualizados.')}><RefreshCw size={17}/></button><span className="connection-state">{isDemo ? <><CloudOff size={15}/> sem backend</> : <><Wifi size={15}/> atualização automática</>}</span></div>
      {page === 'dashboard' ? <Dashboard data={data} onNavigate={setPage}/> : null}
      {page === 'media' ? <MediaPage media={data.media} onUpload={handleUpload} busy={busy}/> : null}
      {page === 'playlists' ? <PlaylistPage playlists={data.playlists} media={data.media} busy={busy} onCreate={handleCreatePlaylist}/> : null}
      {page === 'screens' ? <ScreensPage screens={data.screens} playlists={data.playlists} busy={busy} onClaim={handleClaim} onPublish={handlePublish}/> : null}
      {page === 'schedule' ? <SchedulePage/> : null}
    </main>
    {toast ? <button className="toast" onClick={() => setToast(null)}><CheckCircle2 size={18}/><span>{toast}</span></button> : null}
  </div>
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(!hasSupabaseConfig)
  useEffect(() => {
    if (!supabase) return
    const client = supabase
    void client.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true) })
    const { data } = client.auth.onAuthStateChange((_event, nextSession) => { setSession(nextSession); setAuthReady(true) })
    return () => data.subscription.unsubscribe()
  }, [])
  if (!authReady) return <div className="loading-screen"><LoaderCircle className="spin" size={30}/><span>Validando sessão…</span></div>
  if (hasSupabaseConfig && !session) return <AuthScreen/>
  return <Studio session={session}/>
}

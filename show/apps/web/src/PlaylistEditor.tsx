import { useEffect, useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  GripVertical,
  Image as ImageIcon,
  LoaderCircle,
  Plus,
  Radio,
  Save,
  Trash2,
  Video,
  X,
} from 'lucide-react'
import type { MediaRecord, PlaylistRecord } from './types'
import type { PlaylistEditorItemInput } from './lib/playlistEditorApi'
import './playlist-editor.css'

type DraftItem = PlaylistEditorItemInput & { key: string }

type Props = {
  playlist: PlaylistRecord
  media: MediaRecord[]
  saving: boolean
  onClose: () => void
  onSave: (name: string, items: PlaylistEditorItemInput[]) => Promise<void> | void
}

function defaultDuration(item: MediaRecord): number | null {
  if (item.kind === 'image') return 10
  if (item.kind === 'live') return 300
  return null
}

function mediaIcon(kind: MediaRecord['kind']) {
  if (kind === 'live') return <Radio size={17}/>
  if (kind === 'video') return <Video size={17}/>
  return <ImageIcon size={17}/>
}

function mediaLabel(kind: MediaRecord['kind']) {
  if (kind === 'live') return 'Live'
  if (kind === 'video') return 'Vídeo'
  return 'Imagem'
}

export default function PlaylistEditor({ playlist, media, saving, onClose, onSave }: Props) {
  const [name, setName] = useState(playlist.name)
  const [items, setItems] = useState<DraftItem[]>([])
  const [message, setMessage] = useState<string | null>(null)

  const mediaById = useMemo(() => new Map(media.map((item) => [item.id, item])), [media])

  useEffect(() => {
    setName(playlist.name)
    setItems(playlist.items
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((item) => ({
        key: item.id || crypto.randomUUID(),
        mediaId: item.mediaId,
        durationSeconds: item.durationSeconds,
      })))
    setMessage(null)
  }, [playlist])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, saving])

  function addMedia(asset: MediaRecord) {
    setItems((current) => [...current, {
      key: crypto.randomUUID(),
      mediaId: asset.id,
      durationSeconds: defaultDuration(asset),
    }])
  }

  function removeItem(index: number) {
    setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))
  }

  function move(index: number, direction: -1 | 1) {
    const nextIndex = index + direction
    if (nextIndex < 0 || nextIndex >= items.length) return
    setItems((current) => {
      const next = [...current]
      const [item] = next.splice(index, 1)
      next.splice(nextIndex, 0, item)
      return next
    })
  }

  function setDuration(index: number, raw: string) {
    const asset = mediaById.get(items[index].mediaId)
    if (!asset) return
    if (!raw.trim()) {
      setItems((current) => current.map((item, itemIndex) => itemIndex === index
        ? { ...item, durationSeconds: asset.kind === 'image' ? 10 : asset.kind === 'live' ? 300 : null }
        : item))
      return
    }
    const parsed = Number(raw)
    setItems((current) => current.map((item, itemIndex) => itemIndex === index
      ? { ...item, durationSeconds: Number.isFinite(parsed) ? Math.floor(parsed) : item.durationSeconds }
      : item))
  }

  async function save() {
    setMessage(null)
    const normalizedName = name.trim()
    if (!normalizedName) {
      setMessage('Informe um nome para a playlist.')
      return
    }
    if (items.length === 0) {
      setMessage('A playlist precisa ter pelo menos uma mídia.')
      return
    }

    for (const item of items) {
      const asset = mediaById.get(item.mediaId)
      if (!asset) {
        setMessage('Existe uma mídia removida nesta playlist. Remova o item antes de salvar.')
        return
      }
      if (asset.kind === 'live' && item.durationSeconds === null) {
        setMessage('Transmissões ao vivo precisam de uma duração.')
        return
      }
      if (item.durationSeconds !== null && (item.durationSeconds < 1 || item.durationSeconds > 86400)) {
        setMessage('As durações devem ficar entre 1 e 86400 segundos.')
        return
      }
    }

    await onSave(normalizedName, items.map(({ mediaId, durationSeconds }) => ({ mediaId, durationSeconds })))
  }

  return <div className="playlist-editor-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose() }}>
    <section className="playlist-editor" role="dialog" aria-modal="true" aria-label={`Editar playlist ${playlist.name}`}>
      <header className="playlist-editor-head">
        <div>
          <p className="eyebrow">EDITAR PLAYLIST</p>
          <h2>{playlist.name}</h2>
          <p>Nome, ordem, conteúdo e duração ficam todos dentro desta playlist.</p>
        </div>
        <button className="playlist-editor-close" disabled={saving} onClick={onClose} aria-label="Fechar"><X size={19}/></button>
      </header>

      <div className="playlist-editor-grid">
        <section className="playlist-editor-main">
          <label className="playlist-editor-name">Nome da playlist
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={120}/>
          </label>

          <div className="playlist-editor-section-title">
            <div><strong>Sequência</strong><span>{items.length} {items.length === 1 ? 'item' : 'itens'}</span></div>
            <small>Use as setas para reorganizar.</small>
          </div>

          <div className="playlist-editor-items">
            {items.length === 0 ? <div className="playlist-editor-empty">Adicione uma mídia pela biblioteca ao lado.</div> : items.map((item, index) => {
              const asset = mediaById.get(item.mediaId)
              return <article className="playlist-editor-item" key={item.key}>
                <div className="playlist-editor-order"><GripVertical size={16}/><span>{index + 1}</span></div>
                <div className="playlist-editor-asset">
                  <div className={`playlist-editor-icon ${asset?.kind ?? 'missing'}`}>{asset ? mediaIcon(asset.kind) : <X size={17}/>}</div>
                  <div><strong>{asset?.name ?? 'Mídia removida'}</strong><span>{asset ? mediaLabel(asset.kind) : 'Indisponível'}</span></div>
                </div>
                <label className="playlist-editor-duration">
                  <span>Duração</span>
                  <div><input
                    type="number"
                    min={1}
                    max={86400}
                    inputMode="numeric"
                    placeholder={asset?.kind === 'video' ? 'Até o fim' : asset?.kind === 'live' ? '300' : '10'}
                    value={item.durationSeconds ?? ''}
                    onChange={(event) => setDuration(index, event.target.value)}
                  /><small>seg</small></div>
                </label>
                <div className="playlist-editor-actions">
                  <button className="editor-icon-button" disabled={index === 0} onClick={() => move(index, -1)} title="Mover para cima"><ChevronUp size={16}/></button>
                  <button className="editor-icon-button" disabled={index === items.length - 1} onClick={() => move(index, 1)} title="Mover para baixo"><ChevronDown size={16}/></button>
                  <button className="editor-icon-button danger" onClick={() => removeItem(index)} title="Remover da playlist"><Trash2 size={16}/></button>
                </div>
              </article>
            })}
          </div>
        </section>

        <aside className="playlist-editor-library">
          <div className="playlist-editor-section-title">
            <div><strong>Biblioteca</strong><span>Adicionar à sequência</span></div>
          </div>
          <div className="playlist-editor-library-list">
            {media.length === 0 ? <div className="playlist-editor-empty">Nenhuma mídia disponível.</div> : media.map((asset) => <button className="playlist-editor-media-option" key={asset.id} onClick={() => addMedia(asset)}>
              <div className={`playlist-editor-icon ${asset.kind}`}>{mediaIcon(asset.kind)}</div>
              <div><strong>{asset.name}</strong><span>{mediaLabel(asset.kind)}{asset.kind === 'live' ? ' · 300 s padrão' : asset.kind === 'image' ? ' · 10 s padrão' : ' · até o fim'}</span></div>
              <Plus size={17}/>
            </button>)}
          </div>
        </aside>
      </div>

      <footer className="playlist-editor-footer">
        <div>
          {message ? <span className="playlist-editor-message error">{message}</span> : <span className="playlist-editor-message">Depois de salvar, republique a playlist nas telas que precisam receber a alteração.</span>}
        </div>
        <div className="playlist-editor-footer-actions">
          <button className="ghost" disabled={saving} onClick={onClose}>Cancelar</button>
          <button className="primary" disabled={saving} onClick={() => void save()}>{saving ? <LoaderCircle className="spin" size={17}/> : <Save size={17}/>} Salvar playlist</button>
        </div>
      </footer>
    </section>
  </div>
}

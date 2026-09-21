import { supabase } from './supabase'

export type DeleteMediaResult = {
  ok: boolean
  error?: string
  playlists?: string[]
  mediaId?: string
  name?: string
  kind?: string
  storagePath?: string
  retainedForPublishedRevisions?: boolean
}

export async function deleteMedia(mediaId: string): Promise<DeleteMediaResult> {
  if (!supabase) throw new Error('Supabase não está configurado.')

  const { data, error } = await supabase.rpc('delete_media', { p_media_id: mediaId })
  if (error) throw error

  const result = (data ?? {}) as DeleteMediaResult
  if (!result.ok) {
    if (result.error === 'media_in_use') {
      const names = result.playlists?.filter(Boolean) ?? []
      const suffix = names.length ? `: ${names.join(', ')}` : ''
      throw new Error(`Remova esta mídia das playlists antes de excluí-la${suffix}.`)
    }
    throw new Error('Não foi possível remover a mídia.')
  }

  return result
}

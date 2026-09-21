import { supabase } from './supabase'

export type PlaylistEditorItemInput = {
  mediaId: string
  durationSeconds: number | null
}

export async function updatePlaylist(
  playlistId: string,
  name: string,
  items: PlaylistEditorItemInput[],
): Promise<void> {
  if (!supabase) throw new Error('Supabase não está configurado.')
  const normalizedName = name.trim()
  if (!normalizedName) throw new Error('Dê um nome à playlist.')
  if (items.length === 0) throw new Error('A playlist precisa ter pelo menos uma mídia.')

  const { error } = await supabase.rpc('update_playlist', {
    p_playlist_id: playlistId,
    p_name: normalizedName,
    p_items: items.map((item) => ({
      mediaId: item.mediaId,
      durationSeconds: item.durationSeconds,
    })),
  })
  if (error) throw error
}

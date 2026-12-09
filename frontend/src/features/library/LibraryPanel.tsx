import { useMemo } from 'react'
import { useCitedSources } from '@/features/chat/chatStore'
import { usePlayerStore } from '@/features/player/playerStore'
import { Library } from './Library'
import { useLibraryStore } from './libraryStore'

/** Container: the library, marking what the chat cited and what is playing. */
export function LibraryPanel() {
  const library = useLibraryStore((state) => state.library)
  const playingVideoId = usePlayerStore((state) => state.moment?.videoId ?? null)
  const playVideo = usePlayerStore((state) => state.playVideo)
  const citedSources = useCitedSources()

  const citedVideoIds = useMemo(() => {
    const videoIds = new Set<string>()
    for (const citedSource of citedSources) {
      videoIds.add(citedSource.chunk.video_id)
    }
    return videoIds
  }, [citedSources])

  return <Library library={library} citedVideoIds={citedVideoIds} playingVideoId={playingVideoId} onPlay={playVideo} />
}

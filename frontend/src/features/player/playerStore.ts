import { create } from 'zustand'
import { useMobilePanelStore } from '@/features/layout/mobilePanelStore'
import type { Chunk, Creator, Video } from '@/lib/schemas'

/** What the player shows: a cited excerpt, or a whole video picked in the library. */
export interface Moment {
  /** Changes on every click, so pressing the same moment again restarts it. */
  playCount: number
  videoId: string
  url: string
  title: string
  creatorName: string
  startSec: number
  chapter: string | null
  excerpt: string | null
  sourceId: string | null
}

/** What a timestamp button calls: play this cited excerpt. Shared by every component that shows one. */
export type PlaySourceHandler = (chunk: Chunk, sourceId: string) => void

interface PlayerState {
  moment: Moment | null
  playSource: PlaySourceHandler
  playVideo: (creator: Creator, video: Video) => void
  stop: () => void
}

let playCount = 0

export const usePlayerStore = create<PlayerState>()((set) => {
  function play(moment: Omit<Moment, 'playCount'>) {
    playCount += 1
    set({ moment: { ...moment, playCount } })
    useMobilePanelStore.getState().showPlayer()
  }

  return {
    moment: null,

    playSource(chunk, sourceId) {
      play({
        videoId: chunk.video_id,
        url: chunk.url,
        title: chunk.title,
        creatorName: chunk.creator_name,
        startSec: chunk.start_sec,
        chapter: chunk.chapter,
        excerpt: chunk.text,
        sourceId,
      })
    },

    playVideo(creator, video) {
      play({
        videoId: video.id,
        url: video.url,
        title: video.title,
        creatorName: creator.name,
        startSec: 0,
        chapter: null,
        excerpt: null,
        sourceId: null,
      })
    },

    stop() {
      set({ moment: null })
    },
  }
})

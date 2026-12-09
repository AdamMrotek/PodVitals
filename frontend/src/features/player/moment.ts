import type { Chunk } from '@/lib/schemas'

/** What the player shows: a cited excerpt, or a whole video picked in the library. */
export interface Moment {
  key: number // changes on every click, so the same moment can be replayed
  url: string
  title: string
  creatorName: string
  startSec: number
  chapter?: string | null
  excerpt?: string
  sid?: string
}

export function momentFromChunk(chunk: Chunk, sid?: string): Omit<Moment, 'key'> {
  return {
    url: chunk.url,
    title: chunk.title,
    creatorName: chunk.creator_name,
    startSec: chunk.start_sec,
    chapter: chunk.chapter,
    excerpt: chunk.text,
    sid,
  }
}

/** The YouTube video id of what's playing, to highlight it in the library. */
export function videoOf(m: Moment): string | null {
  return new URL(m.url).searchParams.get('v')
}

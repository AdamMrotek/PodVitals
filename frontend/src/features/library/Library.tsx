import { ChevronRight } from 'lucide-react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Skeleton } from '@/components/ui/skeleton'
import { clock, shortCreatorName, shortDate } from '@/lib/format'
import type { Creator, Video } from '@/lib/schemas'
import { cn } from 'cn'
import type { Library as LibraryData } from './libraryStore'

export interface LibraryProps {
  library: LibraryData
  /** Videos cited anywhere in this chat: marked with a dot and counted per channel. */
  citedVideoIds: Set<string>
  /** The video in the player, highlighted. */
  playingVideoId: string | null
  onPlay: (creator: Creator, video: Video) => void
}

/** The channels and their videos, each one playable from the start. */
export function Library({ library, citedVideoIds, playingVideoId, onPlay }: LibraryProps) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-4 pt-5 pb-4">
        <h2 className="text-sm font-semibold">Library</h2>
        <p className="text-muted-foreground text-xs">{librarySummary(library)}</p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {library.status === 'failed' && <p className="text-destructive px-2 text-sm">{library.error}</p>}
        {library.status === 'loading' && (
          <div className="space-y-2 px-2">
            {[0, 1, 2, 3].map((position) => (
              <Skeleton key={position} className="h-8 w-full" />
            ))}
          </div>
        )}
        {library.status === 'ready' &&
          library.creators.map((creator) => (
            <CreatorSection
              key={creator.id}
              creator={creator}
              citedVideoIds={citedVideoIds}
              playingVideoId={playingVideoId}
              onPlay={onPlay}
            />
          ))}
      </div>
    </div>
  )
}

/** "60 videos from 4 channels", or the loading state. */
function librarySummary(library: LibraryData): string {
  if (library.status === 'loading') return 'Loading…'
  if (library.status === 'failed') return 'Unavailable'
  let videoCount = 0
  for (const creator of library.creators) {
    videoCount += creator.videos.length
  }
  return `${videoCount} videos from ${library.creators.length} channels`
}

interface CreatorSectionProps {
  creator: Creator
  citedVideoIds: Set<string>
  playingVideoId: string | null
  onPlay: (creator: Creator, video: Video) => void
}

/** One channel: a header that opens to show its videos. */
function CreatorSection({ creator, citedVideoIds, playingVideoId, onPlay }: CreatorSectionProps) {
  let citedCount = 0
  for (const video of creator.videos) {
    if (citedVideoIds.has(video.id)) citedCount += 1
  }

  return (
    <Collapsible className="group/creator">
      <CollapsibleTrigger className="hover:bg-muted focus-visible:ring-ring/50 flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm outline-none focus-visible:ring-3">
        <ChevronRight className="text-muted-foreground size-4 shrink-0 transition-transform group-data-[state=open]/creator:rotate-90" />
        <span className="flex-1 truncate font-medium" title={creator.name}>
          {shortCreatorName(creator.name)}
        </span>
        {citedCount > 0 && (
          <span className="bg-foreground text-background rounded-full px-1.5 text-[11px] font-medium tabular-nums">{citedCount} cited</span>
        )}
        <span className="text-muted-foreground text-xs tabular-nums">{creator.videos.length}</span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mb-2 ml-4 border-l pl-2">
          {creator.videos.map((video) => (
            <li key={video.id}>
              <button
                type="button"
                onClick={() => onPlay(creator, video)}
                className={cn(
                  'hover:bg-muted focus-visible:ring-ring/50 flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left outline-none focus-visible:ring-3',
                  playingVideoId === video.id && 'bg-muted',
                )}
              >
                <span className="line-clamp-2 text-[13px] leading-snug">
                  {citedVideoIds.has(video.id) && (
                    <span className="bg-foreground mr-1.5 inline-block size-1.5 -translate-y-0.5 rounded-full" aria-label="Cited in this chat" />
                  )}
                  {video.title}
                </span>
                <span className="text-muted-foreground text-[11px] tabular-nums">
                  {shortDate(video.published_at)}
                  {video.duration_sec ? ` · ${clock(video.duration_sec)}` : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

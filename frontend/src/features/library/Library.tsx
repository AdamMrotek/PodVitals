import { ChevronRight } from 'lucide-react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Skeleton } from '@/components/ui/skeleton'
import { clock, shortDate } from '@/lib/format'
import type { Creator, Video } from '@/lib/schemas'
import type { Library as LibraryData } from './libraryStore'
import { cn } from 'cn'

interface Props {
  library: LibraryData
  citedVideoIds: Set<string>
  playingVideoId: string | null
  onPlay: (creator: Creator, video: Video) => void
}

export function Library({ library, citedVideoIds, playingVideoId, onPlay }: Props) {
  const creators = library.status === 'ready' ? library.creators : null
  const error = library.status === 'failed' ? library.error : null
  const total = creators?.reduce((n, c) => n + c.videos.length, 0) ?? 0
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-4 pt-5 pb-4">
        <h2 className="text-sm font-semibold">Library</h2>
        <p className="text-muted-foreground text-xs">
          {creators ? `${total} videos from ${creators.length} channels` : error ? 'Unavailable' : 'Loading…'}
        </p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {error && <p className="text-destructive px-2 text-sm">{error}</p>}
        {!creators && !error && (
          <div className="space-y-2 px-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        )}
        {creators?.map((c) => {
          const cited = c.videos.filter((v) => citedVideoIds.has(v.id)).length
          return (
            <Collapsible key={c.id} className="group/creator">
              <CollapsibleTrigger className="hover:bg-muted focus-visible:ring-ring/50 flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm outline-none focus-visible:ring-3">
                <ChevronRight className="text-muted-foreground size-4 shrink-0 transition-transform group-data-[state=open]/creator:rotate-90" />
                <span className="flex-1 truncate font-medium" title={c.name}>
                  {c.name.replace(/\s*\(.*\)$/, '')}
                </span>
                {cited > 0 && (
                  <span className="bg-foreground text-background rounded-full px-1.5 text-[11px] font-medium tabular-nums">
                    {cited} cited
                  </span>
                )}
                <span className="text-muted-foreground text-xs tabular-nums">{c.videos.length}</span>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <ul className="mb-2 ml-4 border-l pl-2">
                  {c.videos.map((v) => (
                    <li key={v.id}>
                      <button
                        type="button"
                        onClick={() => onPlay(c, v)}
                        className={cn(
                          'hover:bg-muted focus-visible:ring-ring/50 flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left outline-none focus-visible:ring-3',
                          playingVideoId === v.id && 'bg-muted',
                        )}
                      >
                        <span className="line-clamp-2 text-[13px] leading-snug">
                          {citedVideoIds.has(v.id) && (
                            <span className="bg-foreground mr-1.5 inline-block size-1.5 -translate-y-0.5 rounded-full" aria-label="Cited in this chat" />
                          )}
                          {v.title}
                        </span>
                        <span className="text-muted-foreground text-[11px] tabular-nums">
                          {shortDate(v.published_at)}
                          {v.duration_sec ? ` · ${clock(v.duration_sec)}` : ''}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </CollapsibleContent>
            </Collapsible>
          )
        })}
      </div>
    </div>
  )
}

import { ExternalLink, Play, TvMinimalPlay } from 'lucide-react'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import type { CitedSource } from '@/features/chat/chatStore'
import { clock } from '@/lib/format'
import type { Chunk } from '@/lib/schemas'
import type { Moment } from './playerStore'
import { cn } from 'cn'

interface Props {
  moment: Moment | null
  citedSources: CitedSource[]
  onPlay: (chunk: Chunk, sid: string) => void
}

export function Player({ moment, citedSources, onPlay }: Props) {
  return (
    <div className="h-full min-h-0 overflow-y-auto">
      {moment ? (
        <div className="space-y-3 p-4">
          <div className="bg-muted aspect-video overflow-hidden rounded-lg">
            <iframe
              key={moment.playCount}
              className="size-full"
              src={`https://www.youtube-nocookie.com/embed/${moment.videoId}?start=${Math.floor(moment.startSec)}&autoplay=1&rel=0`}
              title={moment.title}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
            />
          </div>
          <div>
            <h2 className="text-sm leading-snug font-semibold text-balance">{moment.title}</h2>
            <p className="text-muted-foreground mt-0.5 text-xs">
              {moment.creatorName}
              {moment.chapter ? ` · ${moment.chapter}` : ''}
              {' · '}
              <span className="tabular-nums">{clock(moment.startSec)}</span>
            </p>
          </div>
          {moment.excerpt && (
            <figure className="bg-muted/60 rounded-lg p-3">
              <figcaption className="text-muted-foreground mb-1 text-xs font-medium">
                Transcript excerpt{moment.sourceId ? ` ${moment.sourceId}` : ''}
              </figcaption>
              <blockquote className="max-h-40 overflow-y-auto text-[13px] leading-relaxed">{moment.excerpt}</blockquote>
            </figure>
          )}
          <a
            href={`${moment.url}&t=${Math.floor(moment.startSec)}s`}
            target="_blank"
            rel="noreferrer"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline"
          >
            Open on YouTube <ExternalLink className="size-3" />
          </a>
        </div>
      ) : (
        <Empty className="flex-none border-0 py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TvMinimalPlay />
            </EmptyMedia>
            <EmptyTitle className="text-sm">Nothing playing</EmptyTitle>
            <EmptyDescription className="text-xs">
              Press a timestamp in an answer to watch the moment it was said.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      {citedSources.length > 0 && (
        <div className="border-t px-2 py-3">
          <h3 className="text-muted-foreground px-2 pb-2 text-xs font-medium">Cited in this chat</h3>
          <ul>
            {citedSources.map(({ sourceId, chunk }) => {
              const active = moment?.sourceId === sourceId
              return (
                <li key={sourceId}>
                  <button
                    type="button"
                    onClick={() => onPlay(chunk, sourceId)}
                    className={cn(
                      'hover:bg-muted focus-visible:ring-ring/50 grid w-full grid-cols-[auto_1fr_auto] items-start gap-2 rounded-md px-2 py-1.5 text-left outline-none focus-visible:ring-3',
                      active && 'bg-muted',
                    )}
                  >
                    <Play className="text-muted-foreground mt-0.5 size-3.5" />
                    <span className="min-w-0">
                      <span className="line-clamp-1 text-[13px]">{chunk.title}</span>
                      <span className="text-muted-foreground block text-[11px]">{chunk.creator_name}</span>
                    </span>
                    <span className="text-muted-foreground text-xs tabular-nums">{clock(chunk.start_sec)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}

import { ExternalLink, Play, TvMinimalPlay } from 'lucide-react'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import type { CitedSource } from '@/features/chat/chatStore'
import { clock } from '@/lib/format'
import { cn } from 'cn'
import type { Moment, PlaySourceHandler } from './playerStore'

export interface PlayerProps {
  /** What's playing, or null before anything was pressed. */
  moment: Moment | null
  /** Everything the chat has cited, listed under the video to jump between. */
  citedSources: CitedSource[]
  onPlay: PlaySourceHandler
}

/** The embedded video at the cited moment, its transcript excerpt, and the chat's other citations. */
export function Player({ moment, citedSources, onPlay }: PlayerProps) {
  return (
    <div className="h-full min-h-0 overflow-y-auto">
      {moment ? <NowPlaying moment={moment} /> : <NothingPlaying />}
      {citedSources.length > 0 && (
        <CitedList citedSources={citedSources} playingSourceId={moment?.sourceId ?? null} onPlay={onPlay} />
      )}
    </div>
  )
}

function NowPlaying({ moment }: { moment: Moment }) {
  const startSecond = Math.floor(moment.startSec)
  const embedUrl = `https://www.youtube-nocookie.com/embed/${moment.videoId}?start=${startSecond}&autoplay=1&rel=0`
  const youtubeUrl = `${moment.url}&t=${startSecond}s`

  return (
    <div className="space-y-3 p-4">
      <div className="bg-muted aspect-video overflow-hidden rounded-lg">
        {/* A new key on every press reloads the iframe, so the same moment can be replayed. */}
        <iframe
          key={moment.playCount}
          className="size-full"
          src={embedUrl}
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
        href={youtubeUrl}
        target="_blank"
        rel="noreferrer"
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline"
      >
        Open on YouTube <ExternalLink className="size-3" />
      </a>
    </div>
  )
}

function NothingPlaying() {
  return (
    <Empty className="flex-none border-0 py-10">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <TvMinimalPlay />
        </EmptyMedia>
        <EmptyTitle className="text-sm">Nothing playing</EmptyTitle>
        <EmptyDescription className="text-xs">Press a timestamp in an answer to watch the moment it was said.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

interface CitedListProps {
  citedSources: CitedSource[]
  playingSourceId: string | null
  onPlay: PlaySourceHandler
}

function CitedList({ citedSources, playingSourceId, onPlay }: CitedListProps) {
  return (
    <div className="border-t px-2 py-3">
      <h3 className="text-muted-foreground px-2 pb-2 text-xs font-medium">Cited in this chat</h3>
      <ul>
        {citedSources.map(({ sourceId, chunk }) => (
          <li key={sourceId}>
            <button
              type="button"
              onClick={() => onPlay(chunk, sourceId)}
              className={cn(
                'hover:bg-muted focus-visible:ring-ring/50 grid w-full grid-cols-[auto_1fr_auto] items-start gap-2 rounded-md px-2 py-1.5 text-left outline-none focus-visible:ring-3',
                sourceId === playingSourceId && 'bg-muted',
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
        ))}
      </ul>
    </div>
  )
}

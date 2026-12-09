import { AlertCircle, Info, Play, RotateCcw, SearchX } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { PlaySourceHandler } from '@/features/player/playerStore'
import { clock } from '@/lib/format'
import type { ChatResponse, Chunk, Doctor, Overview, Stance, Stats } from '@/lib/schemas'
import { cn } from 'cn'
import { WhyPanel } from './WhyPanel'

const STANCE_STYLE: Record<Stance, { label: string; textColor: string; background: string }> = {
  supports: { label: 'Supports', textColor: 'text-supports', background: 'bg-supports' },
  mixed: { label: 'Mixed', textColor: 'text-mixed', background: 'bg-mixed' },
  against: { label: 'Against', textColor: 'text-against', background: 'bg-against' },
}

/** The model is told not to write source IDs like "(S3, S4)" in its text; drop any that slip through. */
function removeSourceIds(text: string): string {
  return text.replace(/\s*[[(]S\d+(?:\s*,\s*S\d+)*[\])]/g, '')
}

function nameOf(creatorId: string, creatorNames: Record<string, string>): string {
  return creatorNames[creatorId] ?? creatorId
}

export interface AnswerProps {
  response: ChatResponse
  creatorNames: Record<string, string>
  onPlay: PlaySourceHandler
  onRetry: () => void
}

/** The server's reply: an overview of the doctors, a short message, or why there's no answer. */
export function Answer({ response, creatorNames, onPlay, onRetry }: AnswerProps) {
  const { answer, debug } = response

  if (answer.type === 'overview') {
    return (
      <div className="space-y-3">
        <OverviewCard overview={answer} stats={response.stats} sources={response.sources} creatorNames={creatorNames} onPlay={onPlay} />
        <WhyPanel debug={debug} citedSources={response.sources} creatorNames={creatorNames} onPlay={onPlay} />
      </div>
    )
  }

  // A question that didn't count: the library doesn't cover it, or the LLM call failed.
  if (!response.turn) {
    const failed = debug.error !== null
    return (
      <div className="space-y-3">
        <Alert variant={failed ? 'destructive' : 'default'}>
          {failed ? <AlertCircle /> : <SearchX />}
          <AlertTitle>{failed ? 'No answer this time' : 'Not in the library'}</AlertTitle>
          <AlertDescription>
            {answer.text}
            {!failed && ' Try another topic, or browse the library to see what’s covered.'}
          </AlertDescription>
          {failed && (
            <Button size="sm" variant="outline" className="col-start-2 mt-2 w-fit" onClick={onRetry}>
              <RotateCcw /> Try again
            </Button>
          )}
        </Alert>
        {debug.hits.length > 0 && <WhyPanel debug={debug} citedSources={{}} creatorNames={creatorNames} onPlay={onPlay} />}
      </div>
    )
  }

  const citedSourceIds = answer.sources.filter((sourceId) => sourceId in response.sources)
  return (
    <div className="space-y-3">
      <Card className="gap-0 py-3 text-[15px] leading-relaxed">
        <CardContent>
          <p className="text-pretty whitespace-pre-line">{removeSourceIds(answer.text)}</p>
          {citedSourceIds.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {citedSourceIds.map((sourceId) => (
                <SourceButton key={sourceId} sourceId={sourceId} chunk={response.sources[sourceId]} onPlay={onPlay} showTitle />
              ))}
            </div>
          )}
          <div className="mt-3">
            <Disclaimer />
          </div>
        </CardContent>
      </Card>
      <WhyPanel debug={debug} citedSources={response.sources} creatorNames={creatorNames} onPlay={onPlay} />
    </div>
  )
}

interface OverviewCardProps {
  overview: Overview
  stats: Stats | null
  sources: Record<string, Chunk>
  creatorNames: Record<string, string>
  onPlay: PlaySourceHandler
}

function OverviewCard({ overview, stats, sources, creatorNames, onPlay }: OverviewCardProps) {
  return (
    <Card className="gap-0 py-0">
      <CardContent className="space-y-4 p-4 sm:p-5">
        <p className="max-w-[68ch] text-[15px] leading-relaxed text-pretty">{removeSourceIds(overview.overview)}</p>
        {stats && <Confidence stats={stats} doctors={overview.doctors} creatorNames={creatorNames} />}
      </CardContent>
      {overview.doctors.length > 0 && (
        <ul className="divide-y border-t">
          {overview.doctors.map((doctor) => (
            <DoctorRow
              key={doctor.creator_id}
              doctor={doctor}
              name={nameOf(doctor.creator_id, creatorNames)}
              sources={sources}
              onPlay={onPlay}
            />
          ))}
        </ul>
      )}
      <CardFooter className="bg-transparent px-4 py-2.5 sm:px-5">
        <Disclaimer />
      </CardFooter>
    </Card>
  )
}

interface ConfidenceProps {
  stats: Stats
  doctors: Doctor[]
  creatorNames: Record<string, string>
}

/** Computed in code by the backend, never by the model (design doc §4). */
function Confidence({ stats, doctors, creatorNames }: ConfidenceProps) {
  const stanceCounts: Record<Stance, number> = { supports: 0, mixed: 0, against: 0 }
  for (const doctor of doctors) {
    stanceCounts[doctor.stance] += 1
  }
  const agreementLabel = `${stanceCounts.supports} supports, ${stanceCounts.mixed} mixed, ${stanceCounts.against} against`

  return (
    <div className="bg-muted/50 grid gap-3 rounded-lg p-3 text-sm sm:grid-cols-2 sm:gap-6">
      <div className="space-y-1.5">
        <div className="text-muted-foreground flex items-center gap-1 text-xs font-medium">
          Mentioned by
          <ConfidenceHelp />
        </div>
        <div className="flex items-center gap-2">
          <span className="flex gap-1" aria-hidden>
            {Array.from({ length: stats.of }, (_, position) => (
              <span
                key={position}
                className={cn('size-2.5 rounded-full', position < stats.doctors ? 'bg-foreground' : 'ring-foreground/25 ring-1 ring-inset')}
              />
            ))}
          </span>
          <span>
            <span className="font-medium tabular-nums">
              {stats.doctors} of {stats.of}
            </span>{' '}
            doctors
          </span>
        </div>
        <p className="text-muted-foreground text-xs tabular-nums">
          {stats.clips} {stats.clips === 1 ? 'clip' : 'clips'} from {stats.videos} {stats.videos === 1 ? 'video' : 'videos'}
        </p>
      </div>
      <div className="space-y-1.5">
        <div className="text-muted-foreground text-xs font-medium">Agreement</div>
        <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={agreementLabel}>
          {doctors.map((doctor) => (
            <Tooltip key={doctor.creator_id}>
              <TooltipTrigger asChild>
                <span className={cn('flex-1', STANCE_STYLE[doctor.stance].background)} />
              </TooltipTrigger>
              <TooltipContent>
                {nameOf(doctor.creator_id, creatorNames)}: {STANCE_STYLE[doctor.stance].label.toLowerCase()}
              </TooltipContent>
            </Tooltip>
          ))}
        </div>
        <p className="font-medium">{stats.agreement === 'One doctor' ? 'Only one doctor' : stats.agreement}</p>
      </div>
    </div>
  )
}

function ConfidenceHelp() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className="text-muted-foreground hover:text-foreground rounded-full" aria-label="About these numbers">
          <Info className="size-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        How much your doctors discuss this and whether they agree. Not whether it’s medically true. Counted from the cited clips, not by the AI.
      </TooltipContent>
    </Tooltip>
  )
}

interface DoctorRowProps {
  doctor: Doctor
  name: string
  sources: Record<string, Chunk>
  onPlay: PlaySourceHandler
}

/** One doctor's stance, summary, quote, and the clips behind them. */
function DoctorRow({ doctor, name, sources, onPlay }: DoctorRowProps) {
  const stanceStyle = STANCE_STYLE[doctor.stance]
  const quoteSourceId = doctor.quote && doctor.quote_source && doctor.quote_source in sources ? doctor.quote_source : null
  // The quote already has its own button; list the other clips after it.
  const otherSourceIds = doctor.sources.filter((sourceId) => sourceId !== quoteSourceId && sourceId in sources)

  return (
    <li className="grid gap-x-4 gap-y-1.5 px-4 py-3.5 sm:grid-cols-[11rem_1fr] sm:px-5">
      <div>
        <p className="text-sm font-medium">{name}</p>
        <p className={cn('flex items-center gap-1.5 text-xs font-medium', stanceStyle.textColor)}>
          <span className={cn('size-1.5 rounded-full', stanceStyle.background)} />
          {stanceStyle.label}
        </p>
      </div>
      <div className="min-w-0 space-y-2">
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">{removeSourceIds(doctor.summary)}</p>
        {doctor.quote && quoteSourceId && (
          <blockquote className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
            <span className="italic">“{doctor.quote}”</span>
            <SourceButton sourceId={quoteSourceId} chunk={sources[quoteSourceId]} onPlay={onPlay} />
          </blockquote>
        )}
        {otherSourceIds.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {otherSourceIds.map((sourceId) => (
              <SourceButton key={sourceId} sourceId={sourceId} chunk={sources[sourceId]} onPlay={onPlay} showTitle />
            ))}
          </div>
        )}
      </div>
    </li>
  )
}

export interface SourceButtonProps {
  sourceId: string
  chunk: Chunk
  onPlay: PlaySourceHandler
  /** Show the video title next to the timestamp. */
  showTitle?: boolean
}

/** A timestamp that plays the cited moment. */
export function SourceButton({ sourceId, chunk, onPlay, showTitle = false }: SourceButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="outline" size="xs" className="max-w-full tabular-nums" onClick={() => onPlay(chunk, sourceId)}>
          <Play className="fill-current" />
          {clock(chunk.start_sec)}
          {showTitle && <span className="text-muted-foreground max-w-56 truncate font-normal">{chunk.title}</span>}
        </Button>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">
        {chunk.creator_name} · {chunk.title}
      </TooltipContent>
    </Tooltip>
  )
}

function Disclaimer() {
  return (
    <p className="text-muted-foreground mt-0 flex items-center gap-1.5 text-xs">
      <Info className="size-3.5 shrink-0" />
      Summarizes what these creators said. Not medical advice.
    </p>
  )
}

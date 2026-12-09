import { AlertCircle, Info, Play, RotateCcw, SearchX } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { clock } from '@/lib/format'
import type { ChatResponse, Chunk, Doctor, Overview, Stance, Stats } from '@/lib/schemas'
import { cn } from 'cn'
import { WhyPanel } from './WhyPanel'

type PlayFn = (chunk: Chunk, sid: string) => void

const STANCE: Record<Stance, { label: string; text: string; bg: string }> = {
  supports: { label: 'Supports', text: 'text-supports', bg: 'bg-supports' },
  mixed: { label: 'Mixed', text: 'text-mixed', bg: 'bg-mixed' },
  against: { label: 'Against', text: 'text-against', bg: 'bg-against' },
}

/** The model is told not to write IDs in its text; drop any that slip through. */
const clean = (text: string) => text.replace(/\s*[[(]S\d+(?:\s*,\s*S\d+)*[\])]/g, '')

export function Answer({
  response,
  names,
  onPlay,
  onRetry,
}: {
  response: ChatResponse
  names: Record<string, string>
  onPlay: PlayFn
  onRetry: () => void
}) {
  const { answer, debug } = response

  if (answer.type === 'overview') {
    return (
      <div className="space-y-3">
        <OverviewCard overview={answer} stats={response.stats} sources={response.sources} names={names} onPlay={onPlay} />
        <WhyPanel debug={debug} cited={response.sources} names={names} onPlay={onPlay} />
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
        {debug.hits.length > 0 && <WhyPanel debug={debug} cited={{}} names={names} onPlay={onPlay} />}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="bg-card ring-foreground/10 rounded-xl px-4 py-3 text-[15px] leading-relaxed ring-1">
        <p className="text-pretty whitespace-pre-line">{clean(answer.text)}</p>
        {answer.sources.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {answer.sources.map((sid) =>
              response.sources[sid] ? <SourceButton key={sid} sid={sid} chunk={response.sources[sid]} onPlay={onPlay} showTitle /> : null,
            )}
          </div>
        )}
        <div className="mt-3">
          <Disclaimer />
        </div>
      </div>
      <WhyPanel debug={debug} cited={response.sources} names={names} onPlay={onPlay} />
    </div>
  )
}

function OverviewCard({
  overview,
  stats,
  sources,
  names,
  onPlay,
}: {
  overview: Overview
  stats: Stats | null
  sources: Record<string, Chunk>
  names: Record<string, string>
  onPlay: PlayFn
}) {
  return (
    <article className="bg-card ring-foreground/10 overflow-hidden rounded-xl ring-1">
      <div className="space-y-4 p-4 sm:p-5">
        <p className="max-w-[68ch] text-[15px] leading-relaxed text-pretty">{clean(overview.overview)}</p>
        {stats && <Confidence stats={stats} doctors={overview.doctors} names={names} />}
      </div>
      {overview.doctors.length > 0 && (
        <ul className="divide-y border-t">
          {overview.doctors.map((d) => (
            <DoctorRow key={d.creator_id} doctor={d} name={names[d.creator_id] ?? d.creator_id} sources={sources} onPlay={onPlay} />
          ))}
        </ul>
      )}
      <div className="border-t px-4 py-2.5 sm:px-5">
        <Disclaimer />
      </div>
    </article>
  )
}

/** Computed in code by the backend, never by the model (design doc §4). */
function Confidence({ stats, doctors, names }: { stats: Stats; doctors: Doctor[]; names: Record<string, string> }) {
  const counts = { supports: 0, mixed: 0, against: 0 }
  doctors.forEach((d) => counts[d.stance]++)
  return (
    <div className="bg-muted/50 grid gap-3 rounded-lg p-3 text-sm sm:grid-cols-2 sm:gap-6">
      <div className="space-y-1.5">
        <div className="text-muted-foreground flex items-center gap-1 text-xs font-medium">
          Mentioned by
          <ConfidenceHelp />
        </div>
        <div className="flex items-center gap-2">
          <span className="flex gap-1" aria-hidden>
            {Array.from({ length: stats.of }, (_, i) => (
              <span key={i} className={cn('size-2.5 rounded-full', i < stats.doctors ? 'bg-foreground' : 'ring-foreground/25 ring-1 ring-inset')} />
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
        <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`${counts.supports} supports, ${counts.mixed} mixed, ${counts.against} against`}>
          {doctors.map((d) => (
            <Tooltip key={d.creator_id}>
              <TooltipTrigger asChild>
                <span className={cn('flex-1', STANCE[d.stance].bg)} />
              </TooltipTrigger>
              <TooltipContent>
                {names[d.creator_id] ?? d.creator_id}: {STANCE[d.stance].label.toLowerCase()}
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

function DoctorRow({ doctor, name, sources, onPlay }: { doctor: Doctor; name: string; sources: Record<string, Chunk>; onPlay: PlayFn }) {
  const s = STANCE[doctor.stance]
  const quoteChunk = doctor.quote_source ? sources[doctor.quote_source] : undefined
  const others = doctor.sources.filter((sid) => sid !== doctor.quote_source && sources[sid])
  return (
    <li className="grid gap-x-4 gap-y-1.5 px-4 py-3.5 sm:grid-cols-[11rem_1fr] sm:px-5">
      <div>
        <p className="text-sm font-medium">{name}</p>
        <p className={cn('flex items-center gap-1.5 text-xs font-medium', s.text)}>
          <span className={cn('size-1.5 rounded-full', s.bg)} />
          {s.label}
        </p>
      </div>
      <div className="min-w-0 space-y-2">
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">{clean(doctor.summary)}</p>
        {doctor.quote && quoteChunk && (
          <blockquote className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
            <span className="italic">“{doctor.quote}”</span>
            <SourceButton sid={doctor.quote_source!} chunk={quoteChunk} onPlay={onPlay} />
          </blockquote>
        )}
        {(others.length > 0 || (!doctor.quote && doctor.sources.length > 0)) && (
          <div className="flex flex-wrap gap-1.5">
            {(doctor.quote ? others : doctor.sources.filter((sid) => sources[sid])).map((sid) => (
              <SourceButton key={sid} sid={sid} chunk={sources[sid]} onPlay={onPlay} showTitle />
            ))}
          </div>
        )}
      </div>
    </li>
  )
}

export function SourceButton({ sid, chunk, onPlay, showTitle }: { sid: string; chunk: Chunk; onPlay: PlayFn; showTitle?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="outline" size="xs" className="max-w-full tabular-nums" onClick={() => onPlay(chunk, sid)}>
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

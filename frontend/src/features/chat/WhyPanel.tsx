import { ChevronRight } from 'lucide-react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { PlaySourceHandler } from '@/features/player/playerStore'
import { clock } from '@/lib/format'
import type { Chunk, Debug, LlmCall } from '@/lib/schemas'

function seconds(milliseconds: number): string {
  return `${(milliseconds / 1000).toFixed(1)} s`
}

/** "openai/gpt-oss-120b · 2.1 s · 1830 in (1024 cached) · 412 out" */
function describeLlmCall(llmCall: LlmCall): string {
  const tokensIn = llmCall.prompt_tokens ?? '?'
  const cached = llmCall.cached_tokens ? ` (${llmCall.cached_tokens} cached)` : ''
  const tokensOut = llmCall.completion_tokens ?? '?'
  return `${llmCall.model} · ${seconds(llmCall.ms)} · ${tokensIn} in${cached} · ${tokensOut} out`
}

export interface WhyPanelProps {
  debug: Debug
  /** The excerpts the answer cites, by source ID: marked "Cited" in the table. */
  citedSources: Record<string, Chunk>
  creatorNames: Record<string, string>
  onPlay: PlaySourceHandler
}

/** "Why this answer?": what was searched, what came back and how close, and what the checks dropped. */
export function WhyPanel({ debug, citedSources, creatorNames, onPlay }: WhyPanelProps) {
  let channels = 'All channels'
  if (debug.doctors.length > 0) {
    channels = debug.doctors.map((creatorId) => creatorNames[creatorId] ?? creatorId).join(', ')
  }
  let totalMilliseconds = 0
  for (const llmCall of debug.llm_calls) {
    totalMilliseconds += llmCall.ms
  }

  return (
    <Collapsible className="group/why">
      <CollapsibleTrigger className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex items-center gap-1 rounded-md px-1 text-xs font-medium outline-none focus-visible:ring-3">
        <ChevronRight className="size-3.5 transition-transform group-data-[state=open]/why:rotate-90" />
        Why this answer?
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mt-2 space-y-4 rounded-lg border p-3 text-xs sm:p-4">
          <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1.5">
            <dt className="text-muted-foreground">Searched for</dt>
            <dd className="font-medium">{debug.search_phrase ? `“${debug.search_phrase}”` : '—'}</dd>
            <dt className="text-muted-foreground">Channels</dt>
            <dd>{channels}</dd>
            {debug.llm_calls.length > 0 && (
              <>
                <dt className="text-muted-foreground">AI calls</dt>
                <dd className="tabular-nums">
                  {debug.llm_calls.map((llmCall, position) => (
                    <span key={position} className="block">
                      {describeLlmCall(llmCall)}
                    </span>
                  ))}
                  <span className="text-muted-foreground block">{seconds(totalMilliseconds)} in total</span>
                </dd>
              </>
            )}
            {debug.error && (
              <>
                <dt className="text-muted-foreground">Error</dt>
                <dd className="text-destructive">{debug.error}</dd>
              </>
            )}
          </dl>

          {debug.hits.length > 0 && (
            <div>
              <p className="text-muted-foreground mb-1.5">
                Excerpts found, closest first. Distance: 0 means the same meaning; over 0.33 counts as not covered.
              </p>
              <Table className="min-w-[30rem] table-fixed text-xs">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="text-muted-foreground h-8 w-10">ID</TableHead>
                    <TableHead className="text-muted-foreground h-8">Channel · video</TableHead>
                    <TableHead className="text-muted-foreground h-8 w-16 text-right">At</TableHead>
                    <TableHead className="text-muted-foreground h-8 w-20 text-right">Distance</TableHead>
                    <TableHead className="text-muted-foreground h-8 w-14">Used</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {debug.hits.map((hit) => {
                    const cited = hit.sid in citedSources
                    return (
                      <TableRow key={hit.sid}>
                        <TableCell className="tabular-nums">{hit.sid}</TableCell>
                        <TableCell>
                          <button
                            type="button"
                            className="hover:text-foreground block w-full truncate text-left underline-offset-2 hover:underline"
                            onClick={() => onPlay(hit.chunk, hit.sid)}
                            title={hit.chunk.title}
                          >
                            <span className="text-muted-foreground">{hit.chunk.creator_name} · </span>
                            {hit.chunk.title}
                          </button>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{clock(hit.chunk.start_sec)}</TableCell>
                        <TableCell className="text-right tabular-nums">{hit.distance.toFixed(3)}</TableCell>
                        <TableCell className={cited ? 'font-medium' : 'text-muted-foreground'}>{cited ? 'Cited' : '—'}</TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {debug.problems.length > 0 && (
            <div>
              <p className="text-muted-foreground mb-1">Removed by the checks</p>
              <ul className="list-disc space-y-0.5 pl-4">
                {debug.problems.map((problem, position) => (
                  <li key={position}>{problem}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

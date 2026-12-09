import { ChevronRight } from 'lucide-react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { clock } from '@/lib/format'
import type { Chunk, Debug } from '@/lib/schemas'
import { cn } from 'cn'

/** "Why this answer?": what was searched, what came back and how close, and what the checks dropped. */
export function WhyPanel({
  debug,
  cited,
  names,
  onPlay,
}: {
  debug: Debug
  cited: Record<string, Chunk>
  names: Record<string, string>
  onPlay: (chunk: Chunk, sid: string) => void
}) {
  const filter = debug.doctors.length ? debug.doctors.map((d) => names[d] ?? d).join(', ') : 'All channels'
  const ms = debug.llm_calls.reduce((n, c) => n + (typeof c.ms === 'number' ? c.ms : 0), 0)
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
            <dd>{filter}</dd>
            {debug.llm_calls.length > 0 && (
              <>
                <dt className="text-muted-foreground">AI calls</dt>
                <dd className="tabular-nums">
                  {debug.llm_calls.map((c, i) => (
                    <span key={i} className="block">
                      {String(c.model)} · {(Number(c.ms) / 1000).toFixed(1)} s · {String(c.prompt_tokens ?? '?')} in
                      {c.cached_tokens ? ` (${String(c.cached_tokens)} cached)` : ''} · {String(c.completion_tokens ?? '?')} out
                    </span>
                  ))}
                  <span className="text-muted-foreground block">{(ms / 1000).toFixed(1)} s in total</span>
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
              <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] table-fixed text-left">
                  <thead className="text-muted-foreground">
                    <tr className="border-b">
                      <th className="w-10 py-1.5 pr-2 font-medium">ID</th>
                      <th className="py-1.5 pr-2 font-medium">Channel · video</th>
                      <th className="w-14 py-1.5 pr-2 text-right font-medium">At</th>
                      <th className="w-18 py-1.5 pr-2 text-right font-medium">Distance</th>
                      <th className="w-12 py-1.5 font-medium">Used</th>
                    </tr>
                  </thead>
                  <tbody>
                    {debug.hits.map((h) => (
                      <tr key={h.sid} className="border-b last:border-0">
                        <td className="py-1.5 pr-2 tabular-nums">{h.sid}</td>
                        <td className="py-1.5 pr-2">
                          <button
                            type="button"
                            className="hover:text-foreground block w-full truncate text-left underline-offset-2 hover:underline"
                            onClick={() => onPlay(h.chunk, h.sid)}
                            title={h.chunk.title}
                          >
                            <span className="text-muted-foreground">{h.chunk.creator_name} · </span>
                            {h.chunk.title}
                          </button>
                        </td>
                        <td className="py-1.5 pr-2 text-right tabular-nums">{clock(h.chunk.start_sec)}</td>
                        <td className="py-1.5 pr-2 text-right tabular-nums">{h.distance.toFixed(3)}</td>
                        <td className={cn('py-1.5', cited[h.sid] ? 'font-medium' : 'text-muted-foreground')}>
                          {cited[h.sid] ? 'Cited' : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {debug.problems.length > 0 && (
            <div>
              <p className="text-muted-foreground mb-1">Removed by the checks</p>
              <ul className="list-disc space-y-0.5 pl-4">
                {debug.problems.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

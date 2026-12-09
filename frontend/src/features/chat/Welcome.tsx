import { Button } from '@/components/ui/button'
import type { Creator } from '@/lib/schemas'

const EXAMPLES = [
  'Do they agree on the fastest way to lower LDL cholesterol?',
  'What do they say about creatine, even without working out?',
  'Are seed oils bad for you?',
  'Which supplements are worth taking?',
]

/** The empty chat: what PodVitals does, and a few questions the library can answer. */
export function Welcome({ creators, onAsk }: { creators: Creator[] | null; onAsk: (q: string) => void }) {
  const names = creators?.map((c) => c.name.replace(/\s*\(.*\)$/, ''))
  const videos = creators?.reduce((n, c) => n + c.videos.length, 0)
  return (
    <div className="flex min-h-[55vh] flex-col justify-end gap-6 pb-4">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">What did your doctors say?</h1>
        <p className="text-muted-foreground max-w-[60ch] text-[15px] leading-relaxed text-pretty">
          Ask about a health topic. PodVitals searches {videos ?? 'recent'} videos
          {names ? ` from ${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : ''}, shows where each channel stands and whether they
          agree, and links every quote to the moment it was said.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {EXAMPLES.map((q) => (
          <Button key={q} variant="outline" className="h-auto justify-start py-2.5 text-left whitespace-normal" onClick={() => onAsk(q)}>
            {q}
          </Button>
        ))}
      </div>
    </div>
  )
}

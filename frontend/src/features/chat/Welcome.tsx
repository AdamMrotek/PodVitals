import { Button } from '@/components/ui/button'
import { shortCreatorName } from '@/lib/format'
import type { Creator } from '@/lib/schemas'

const EXAMPLE_QUESTIONS = [
  'Do they agree on the fastest way to lower LDL cholesterol?',
  'What do they say about creatine, even without working out?',
  'Are seed oils bad for you?',
  'Which supplements are worth taking?',
]

/** "A, B, C and D" */
function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

export interface WelcomeProps {
  /** Null while the library is loading or if it failed: the text then stays general. */
  creators: Creator[] | null
  onAsk: (question: string) => void
}

/** The empty chat: what PodVitals does, and a few questions the library can answer. */
export function Welcome({ creators, onAsk }: WelcomeProps) {
  let videoCount: number | null = null
  const creatorNames: string[] = []
  if (creators) {
    videoCount = 0
    for (const creator of creators) {
      videoCount += creator.videos.length
      creatorNames.push(shortCreatorName(creator.name))
    }
  }

  return (
    <div className="flex min-h-[55vh] flex-col justify-end gap-6 pb-4">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">What did your doctors say?</h1>
        <p className="text-muted-foreground max-w-[60ch] text-[15px] leading-relaxed text-pretty">
          Ask about a health topic. PodVitals searches {videoCount ?? 'recent'} videos
          {creatorNames.length > 0 ? ` from ${joinNames(creatorNames)}` : ''}, shows where each channel stands and whether they
          agree, and links every quote to the moment it was said.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {EXAMPLE_QUESTIONS.map((question) => (
          <Button
            key={question}
            variant="outline"
            className="h-auto justify-start py-2.5 text-left whitespace-normal"
            onClick={() => onAsk(question)}
          >
            {question}
          </Button>
        ))}
      </div>
    </div>
  )
}

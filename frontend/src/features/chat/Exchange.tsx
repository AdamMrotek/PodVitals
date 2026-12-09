import { AlertCircle, RotateCcw } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import type { PlaySourceHandler } from '@/features/player/playerStore'
import { Answer } from './Answer'
import type { Exchange as ExchangeData } from './chatStore'

export interface ExchangeProps {
  exchange: ExchangeData
  creatorNames: Record<string, string>
  onPlay: PlaySourceHandler
  onRetry: () => void
}

/** One question and, depending on its status, its answer, its error, or a loading state. */
export function Exchange({ exchange, creatorNames, onPlay, onRetry }: ExchangeProps) {
  return (
    <>
      <h2 className="text-lg leading-snug font-semibold tracking-tight text-balance">{exchange.question}</h2>
      {exchange.status === 'waiting' && <Thinking />}
      {exchange.status === 'answered' && (
        <Answer response={exchange.response} creatorNames={creatorNames} onPlay={onPlay} onRetry={onRetry} />
      )}
      {exchange.status === 'failed' && (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>No answer this time</AlertTitle>
          <AlertDescription>{exchange.error}</AlertDescription>
          <Button size="sm" variant="outline" className="col-start-2 mt-2 w-fit" onClick={onRetry}>
            <RotateCcw /> Try again
          </Button>
        </Alert>
      )}
    </>
  )
}

function Thinking() {
  return (
    <div className="space-y-3" role="status">
      <p className="text-muted-foreground text-sm">
        <span className="animate-pulse">Searching the transcripts and writing an answer…</span> This usually takes 5–15 seconds.
      </p>
      <Card className="gap-3 p-5">
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="mt-4 h-16 w-full" />
      </Card>
    </div>
  )
}

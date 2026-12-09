import { useEffect, useRef } from 'react'
import { creatorsOf, useLibraryStore } from '@/features/library/libraryStore'
import { usePlayerStore } from '@/features/player/playerStore'
import { useChatStore, useCreatorNames } from './chatStore'
import { Exchange } from './Exchange'
import { Welcome } from './Welcome'

/** Container: the questions and answers so far, or the welcome screen when the chat is empty. */
export function ChatThread() {
  const exchanges = useChatStore((state) => state.exchanges)
  const send = useChatStore((state) => state.send)
  const retry = useChatStore((state) => state.retry)
  const creators = useLibraryStore((state) => creatorsOf(state.library))
  const playSource = usePlayerStore((state) => state.playSource)
  const creatorNames = useCreatorNames()
  const latestExchangeRef = useRef<HTMLDivElement>(null)

  // Bring the newest question to the top of the chat when it's asked and when its answer lands.
  const latestExchange = exchanges.at(-1)
  useEffect(() => {
    latestExchangeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [latestExchange?.id, latestExchange?.status])

  if (exchanges.length === 0) {
    return <Welcome creators={creators} onAsk={(question) => void send(question)} />
  }

  return (
    <div className="space-y-10 pb-[40vh]">
      {exchanges.map((exchange) => (
        <div key={exchange.id} ref={exchange === latestExchange ? latestExchangeRef : undefined} className="scroll-mt-6 space-y-4">
          <Exchange exchange={exchange} creatorNames={creatorNames} onPlay={playSource} onRetry={() => retry(exchange.id)} />
        </div>
      ))}
    </div>
  )
}

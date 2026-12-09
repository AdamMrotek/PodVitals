import { useMemo } from 'react'
import { create } from 'zustand'
import { useLibraryStore, type Library } from '@/features/library/libraryStore'
import { usePlayerStore } from '@/features/player/playerStore'
import { ApiError, ask, MAX_FOLLOW_UPS } from '@/lib/api'
import type { ChatResponse, Chunk, Turn } from '@/lib/schemas'

/** One question and where it stands. Each status carries only the fields it has, so "answered and failed" can't happen. */
export type Exchange =
  | { id: number; question: string; status: 'waiting' }
  | { id: number; question: string; status: 'answered'; response: ChatResponse }
  | { id: number; question: string; status: 'failed'; error: string }

/** An excerpt the chat has cited, with its ID (S1, S2, …). */
export interface CitedSource {
  sourceId: string
  chunk: Chunk
}

interface ChatState {
  exchanges: Exchange[]
  /** The questions that counted. The server is stateless and gets this with every question. */
  history: Turn[]
  waiting: boolean
  send: (question: string) => Promise<void>
  retry: (exchangeId: number) => void
  reset: () => void
}

// Kept outside the state because the screen never shows them.
let nextExchangeId = 1
let activeRequest: AbortController | null = null

export const useChatStore = create<ChatState>()((set, get) => {
  function replaceExchange(updated: Exchange) {
    set((state) => ({
      exchanges: state.exchanges.map((exchange) => (exchange.id === updated.id ? updated : exchange)),
    }))
  }

  return {
    exchanges: [],
    history: [],
    waiting: false,

    async send(question) {
      const trimmedQuestion = question.trim()
      const { waiting, history } = get()
      if (!trimmedQuestion || waiting || isChatFull(history)) return

      const exchangeId = nextExchangeId++
      set((state) => ({
        exchanges: [...state.exchanges, { id: exchangeId, question: trimmedQuestion, status: 'waiting' }],
        waiting: true,
      }))
      const request = new AbortController()
      activeRequest = request

      try {
        const response = await ask(trimmedQuestion, history, request.signal)
        // The chat was reset while this was on its way: drop the reply.
        if (activeRequest !== request) return
        replaceExchange({ id: exchangeId, question: trimmedQuestion, status: 'answered', response })
        // A question that didn't count (not covered, an error) isn't added to the history.
        const turn = response.turn
        if (turn) {
          set((state) => ({ history: [...state.history, turn] }))
        }
      } catch (error) {
        if (activeRequest !== request) return
        const message = error instanceof ApiError ? error.message : 'Something went wrong. Please try again.'
        replaceExchange({ id: exchangeId, question: trimmedQuestion, status: 'failed', error: message })
      } finally {
        if (activeRequest === request) {
          activeRequest = null
          set({ waiting: false })
        }
      }
    },

    /** Ask a failed question again, in place of the failed attempt. */
    retry(exchangeId) {
      const { exchanges, waiting, send } = get()
      const failedExchange = exchanges.find((exchange) => exchange.id === exchangeId)
      if (!failedExchange || waiting) return
      set({ exchanges: exchanges.filter((exchange) => exchange.id !== exchangeId) })
      void send(failedExchange.question)
    },

    reset() {
      activeRequest?.abort()
      activeRequest = null
      set({ exchanges: [], history: [], waiting: false })
    },
  }
})

/** After the first question and MAX_FOLLOW_UPS follow-ups, the chat takes no more questions. */
export function isChatFull(history: Turn[]): boolean {
  return history.length > MAX_FOLLOW_UPS
}

/** Every excerpt the chat has cited, in the order first cited. Source IDs never change within a chat. */
export function citedSourcesOf(exchanges: Exchange[]): CitedSource[] {
  const chunksBySourceId = new Map<string, Chunk>()
  for (const exchange of exchanges) {
    if (exchange.status !== 'answered') continue
    for (const [sourceId, chunk] of Object.entries(exchange.response.sources)) {
      chunksBySourceId.set(sourceId, chunk)
    }
  }
  const citedSources: CitedSource[] = []
  for (const [sourceId, chunk] of chunksBySourceId) {
    citedSources.push({ sourceId, chunk })
  }
  return citedSources
}

/** The cited sources, worked out again only when the exchanges change. */
export function useCitedSources(): CitedSource[] {
  const exchanges = useChatStore((state) => state.exchanges)
  return useMemo(() => citedSourcesOf(exchanges), [exchanges])
}

/** Clears the chat and the player: what the "New chat" buttons do. */
export function startNewChat(): void {
  useChatStore.getState().reset()
  usePlayerStore.getState().stop()
}

/** Creator id to display name: from the library, or from the cited excerpts if the library didn't load. */
export function creatorNamesOf(library: Library, exchanges: Exchange[]): Record<string, string> {
  const names: Record<string, string> = {}
  if (library.status === 'ready') {
    for (const creator of library.creators) {
      names[creator.id] = creator.name
    }
  }
  for (const exchange of exchanges) {
    if (exchange.status !== 'answered') continue
    for (const chunk of Object.values(exchange.response.sources)) {
      if (!(chunk.creator_id in names)) {
        names[chunk.creator_id] = chunk.creator_name
      }
    }
  }
  return names
}

export function useCreatorNames(): Record<string, string> {
  const library = useLibraryStore((state) => state.library)
  const exchanges = useChatStore((state) => state.exchanges)
  return useMemo(() => creatorNamesOf(library, exchanges), [library, exchanges])
}

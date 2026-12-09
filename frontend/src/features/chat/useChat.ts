import { useCallback, useRef, useState } from 'react'
import { ApiError, ask, MAX_FOLLOW_UPS } from '@/lib/api'
import type { ChatResponse, Turn } from '@/lib/schemas'

export interface Exchange {
  id: number
  question: string
  response?: ChatResponse
  error?: string
}

/** The chat lives here, in the browser: the server is stateless and gets `history` with every question. */
export function useChat() {
  const [exchanges, setExchanges] = useState<Exchange[]>([])
  const [history, setHistory] = useState<Turn[]>([])
  const [pending, setPending] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const nextId = useRef(1)

  const full = history.length > MAX_FOLLOW_UPS

  const send = useCallback(
    async (question: string) => {
      const q = question.trim()
      if (!q || pending || full) return
      const id = nextId.current++
      setExchanges((xs) => [...xs, { id, question: q }])
      setPending(true)
      const ctrl = new AbortController()
      controller.current = ctrl
      try {
        const response = await ask(q, history, ctrl.signal)
        setExchanges((xs) => xs.map((x) => (x.id === id ? { ...x, response } : x)))
        // A question that didn't count (not covered, an error) isn't added to the history.
        if (response.turn) setHistory((h) => [...h, response.turn!])
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
        const error = e instanceof ApiError ? e.message : 'Something went wrong. Please try again.'
        setExchanges((xs) => xs.map((x) => (x.id === id ? { ...x, error } : x)))
      } finally {
        if (controller.current === ctrl) {
          controller.current = null
          setPending(false)
        }
      }
    },
    [history, pending, full],
  )

  /** Ask a failed question again, in place of the failed attempt. */
  const retry = useCallback(
    (id: number) => {
      const x = exchanges.find((e) => e.id === id)
      if (!x || pending) return
      setExchanges((xs) => xs.filter((e) => e.id !== id))
      void send(x.question)
    },
    [exchanges, pending, send],
  )

  const reset = useCallback(() => {
    controller.current?.abort()
    controller.current = null
    setPending(false)
    setExchanges([])
    setHistory([])
  }, [])

  return { exchanges, history, pending, full, send, retry, reset }
}

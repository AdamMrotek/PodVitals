import type { ChatResponse, Creator, Turn } from './types'

export const MAX_QUESTION = 1000
export const MAX_FOLLOW_UPS = 2

export class ApiError extends Error {}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    throw new ApiError(
      res.status === 422
        ? 'That question couldn’t be sent. Keep it under 1,000 characters.'
        : 'The server didn’t answer. Check that it’s running and try again.',
    )
  }
  return res.json() as Promise<T>
}

export async function getLibrary(): Promise<Creator[]> {
  return json(await fetch('/api/library'))
}

export async function ask(question: string, history: Turn[], signal?: AbortSignal): Promise<ChatResponse> {
  let res: Response
  try {
    res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, history }),
      signal,
    })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new ApiError('Couldn’t reach PodVitals. Check your connection and try again.')
  }
  return json(res)
}

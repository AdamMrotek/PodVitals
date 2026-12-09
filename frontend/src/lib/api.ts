import type { z } from 'zod'
import { ChatResponseSchema, LibrarySchema, type ChatResponse, type Creator, type Turn } from './schemas'

export const MAX_QUESTION = 1000
export const MAX_FOLLOW_UPS = 2

/** An error with a message that can be shown to the user as it is. */
export class ApiError extends Error {}

/** Checks the status, then checks the body against the schema. */
async function readBody<Schema extends z.ZodType>(response: Response, schema: Schema): Promise<z.infer<Schema>> {
  if (!response.ok) {
    if (response.status === 422) {
      throw new ApiError('That question couldn’t be sent. Keep it under 1,000 characters.')
    }
    throw new ApiError('The server didn’t answer. Check that it’s running and try again.')
  }
  const result = schema.safeParse(await response.json())
  if (!result.success) {
    console.error(`${response.url} sent an unexpected shape (lib/schemas.ts and backend/models.py differ?)`, result.error.issues)
    throw new ApiError('The server sent a reply this page can’t read. Reload the page and try again.')
  }
  return result.data
}

export async function getLibrary(signal?: AbortSignal): Promise<Creator[]> {
  return readBody(await fetch('/api/library', { signal }), LibrarySchema)
}

export async function ask(question: string, history: Turn[], signal?: AbortSignal): Promise<ChatResponse> {
  let response: Response
  try {
    response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, history }),
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError('Couldn’t reach PodVitals. Check your connection and try again.')
  }
  return readBody(response, ChatResponseSchema)
}

import { create } from 'zustand'
import { ApiError, getLibrary } from '@/lib/api'
import type { Creator } from '@/lib/schemas'

/** The channels and their videos, loaded once when the page opens. */
export type Library =
  | { status: 'loading' }
  | { status: 'failed'; error: string }
  | { status: 'ready'; creators: Creator[] }

interface LibraryState {
  library: Library
  load: () => Promise<void>
}

export const useLibraryStore = create<LibraryState>()((set) => ({
  library: { status: 'loading' },

  async load() {
    set({ library: { status: 'loading' } })
    try {
      const creators = await getLibrary()
      set({ library: { status: 'ready', creators } })
    } catch (error) {
      const message = error instanceof ApiError ? error.message : 'The library couldn’t be loaded.'
      set({ library: { status: 'failed', error: message } })
    }
  },
}))

/** The creators once loaded, or null while loading or after a failure. */
export function creatorsOf(library: Library): Creator[] | null {
  return library.status === 'ready' ? library.creators : null
}

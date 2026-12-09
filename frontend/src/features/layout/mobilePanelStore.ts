import { create } from 'zustand'

/** On small screens the library and the player slide in as panels; on large screens both are always shown. */
export type MobilePanel = 'library' | 'player'

interface MobilePanelState {
  openPanel: MobilePanel | null
  open: (panel: MobilePanel) => void
  close: () => void
  /** Called when something starts playing: brings the player into view on small screens. */
  showPlayer: () => void
}

// Must match Tailwind's `lg:` breakpoint, where App shows all three columns.
const largeScreen = window.matchMedia('(min-width: 1024px)')

export const useMobilePanelStore = create<MobilePanelState>()((set) => ({
  openPanel: null,

  open(panel) {
    set({ openPanel: panel })
  },

  close() {
    set({ openPanel: null })
  },

  showPlayer() {
    if (!largeScreen.matches) {
      set({ openPanel: 'player' })
    }
  },
}))

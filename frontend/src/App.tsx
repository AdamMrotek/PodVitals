import { ChatThread } from '@/features/chat/ChatThread'
import { ComposerBar } from '@/features/chat/ComposerBar'
import { Header } from '@/features/layout/Header'
import { MobileSheets } from '@/features/layout/MobileSheets'
import { LibraryPanel } from '@/features/library/LibraryPanel'
import { PlayerPanel } from '@/features/player/PlayerPanel'

/** The page layout only. Each panel reads what it needs from the stores. */
export default function App() {
  return (
    <div className="flex h-dvh flex-col">
      <Header />

      <div className="grid min-h-0 flex-1 lg:grid-cols-[17rem_minmax(0,1fr)_22rem] xl:grid-cols-[18rem_minmax(0,1fr)_26rem]">
        <aside className="bg-sidebar hidden min-h-0 border-r lg:block" aria-label="Library">
          <LibraryPanel />
        </aside>

        <main className="flex min-h-0 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
              <ChatThread />
            </div>
          </div>
          <div className="mx-auto w-full max-w-3xl px-4 pt-2 pb-4 sm:px-6">
            <ComposerBar />
          </div>
        </main>

        <aside className="hidden min-h-0 border-l lg:block" aria-label="Video player">
          <PlayerPanel />
        </aside>
      </div>

      <MobileSheets />
    </div>
  )
}

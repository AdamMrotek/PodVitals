import { Library as LibraryIcon, SquarePen, TvMinimalPlay } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Composer } from '@/features/chat/Composer'
import { Exchange } from '@/features/chat/Exchange'
import { citedSourcesOf, isChatFull, useChatStore } from '@/features/chat/chatStore'
import { Welcome } from '@/features/chat/Welcome'
import { useMobilePanelStore } from '@/features/layout/mobilePanelStore'
import { Library } from '@/features/library/Library'
import { creatorsOf, useLibraryStore } from '@/features/library/libraryStore'
import { Player } from '@/features/player/Player'
import { usePlayerStore } from '@/features/player/playerStore'

export default function App() {
  const libraryData = useLibraryStore((state) => state.library)
  const creators = creatorsOf(libraryData)
  const { moment, playSource, playVideo, stop } = usePlayerStore()
  const { openPanel, open, close } = useMobilePanelStore()
  const chat = useChatStore()
  const lastRef = useRef<HTMLDivElement>(null)

  // Bring the newest question to the top of the chat when it's asked and when its answer lands.
  const last = chat.exchanges.at(-1)
  useEffect(() => {
    lastRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [last?.id, last?.status])

  const names = useMemo(() => {
    const map: Record<string, string> = {}
    creators?.forEach((c) => (map[c.id] = c.name))
    chat.exchanges.forEach((x) => x.status === 'answered' && Object.values(x.response.sources).forEach((c) => (map[c.creator_id] ??= c.creator_name)))
    return map
  }, [creators, chat.exchanges])

  // Every excerpt the chat has cited, in order: S# never change within a chat.
  const cited = useMemo(() => citedSourcesOf(chat.exchanges), [chat.exchanges])
  const citedVideos = useMemo(() => new Set(cited.map((c) => c.chunk.video_id)), [cited])
  const playChunk = playSource

  const newChat = () => {
    chat.reset()
    stop()
  }

  const library = (
    <Library library={libraryData} citedVideos={citedVideos} playingVideo={moment ? moment.videoId : null} onPlay={playVideo} />
  )
  const player = <Player moment={moment} citedSources={cited} onPlay={playChunk} />

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-3 lg:px-4">
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => open('library')} aria-label="Open library">
          <LibraryIcon />
        </Button>
        <a href="/" className="flex items-center gap-2 font-semibold tracking-tight" onClick={(e) => (e.preventDefault(), newChat())}>
          <img src="/favicon.svg" alt="" className="size-6" />
          PodVitals
        </a>
        <div className="ml-auto flex items-center gap-1">
          {chat.exchanges.length > 0 && (
            <Button variant="outline" size="sm" onClick={newChat}>
              <SquarePen /> New chat
            </Button>
          )}
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => open('player')} aria-label="Open player">
            <TvMinimalPlay />
          </Button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[17rem_minmax(0,1fr)_22rem] xl:grid-cols-[18rem_minmax(0,1fr)_26rem]">
        <aside className="bg-sidebar hidden min-h-0 border-r lg:block" aria-label="Library">
          {library}
        </aside>

        <main className="flex min-h-0 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
              {chat.exchanges.length === 0 ? (
                <Welcome creators={creators} onAsk={(question) => void chat.send(question)} />
              ) : (
                <div className="space-y-10 pb-[40vh]">
                  {chat.exchanges.map((x, i) => (
                    <div key={x.id} ref={i === chat.exchanges.length - 1 ? lastRef : undefined} className="scroll-mt-6 space-y-4">
                      <Exchange exchange={x} names={names} onPlay={playChunk} onRetry={() => chat.retry(x.id)} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="mx-auto w-full max-w-3xl px-4 pt-2 pb-4 sm:px-6">
            <Composer turns={chat.history.length} full={isChatFull(chat.history)} pending={chat.waiting} onSend={(question) => void chat.send(question)} onNewChat={newChat} />
          </div>
        </main>

        <aside className="hidden min-h-0 border-l lg:block" aria-label="Video player">
          {player}
        </aside>
      </div>

      <Sheet open={openPanel === 'library'} onOpenChange={(isOpen) => (isOpen ? open('library') : close())}>
        <SheetContent side="left" className="w-[85vw] max-w-sm gap-0 p-0">
          <SheetHeader className="sr-only">
            <SheetTitle>Library</SheetTitle>
            <SheetDescription>Channels and videos in PodVitals</SheetDescription>
          </SheetHeader>
          {library}
        </SheetContent>
      </Sheet>
      <Sheet open={openPanel === 'player'} onOpenChange={(isOpen) => (isOpen ? open('player') : close())}>
        <SheetContent side="right" className="w-full gap-0 p-0 pt-10 sm:max-w-md">
          <SheetHeader className="sr-only">
            <SheetTitle>Player</SheetTitle>
            <SheetDescription>The cited moment in the video</SheetDescription>
          </SheetHeader>
          {player}
        </SheetContent>
      </Sheet>
    </div>
  )
}

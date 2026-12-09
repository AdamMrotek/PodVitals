import { Library as LibraryIcon, SquarePen, TvMinimalPlay } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Composer } from '@/features/chat/Composer'
import { Exchange } from '@/features/chat/Exchange'
import { useChat } from '@/features/chat/useChat'
import { Welcome } from '@/features/chat/Welcome'
import { Library } from '@/features/library/Library'
import { momentFromChunk, videoOf, type Moment } from '@/features/player/moment'
import { Player } from '@/features/player/Player'
import { getLibrary } from '@/lib/api'
import type { Chunk, Creator, Video } from '@/lib/schemas'

const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches

export default function App() {
  const [creators, setCreators] = useState<Creator[] | null>(null)
  const [libraryError, setLibraryError] = useState<string | null>(null)
  const [moment, setMoment] = useState<Moment | null>(null)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [playerOpen, setPlayerOpen] = useState(false)
  const chat = useChat()
  const lastRef = useRef<HTMLDivElement>(null)
  const playKey = useRef(0)

  useEffect(() => {
    getLibrary().then(setCreators, (e: Error) => setLibraryError(e.message))
  }, [])

  // Bring the newest question to the top of the chat when it's asked and when its answer lands.
  const last = chat.exchanges.at(-1)
  useEffect(() => {
    lastRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [last?.id, last?.response, last?.error])

  const names = useMemo(() => {
    const map: Record<string, string> = {}
    creators?.forEach((c) => (map[c.id] = c.name))
    chat.exchanges.forEach((x) => Object.values(x.response?.sources ?? {}).forEach((c) => (map[c.creator_id] ??= c.creator_name)))
    return map
  }, [creators, chat.exchanges])

  // Every excerpt the chat has cited, in order: S# never change within a chat.
  const cited = useMemo(() => {
    const seen = new Map<string, Chunk>()
    chat.exchanges.forEach((x) => Object.entries(x.response?.sources ?? {}).forEach(([sid, c]) => seen.set(sid, c)))
    return [...seen].map(([sid, chunk]) => ({ sid, chunk }))
  }, [chat.exchanges])
  const citedVideos = useMemo(() => new Set(cited.map((c) => c.chunk.video_id)), [cited])

  const show = useCallback((m: Omit<Moment, 'key'>) => {
    setMoment({ ...m, key: ++playKey.current })
    if (!isDesktop()) {
      setLibraryOpen(false)
      setPlayerOpen(true)
    }
  }, [])
  const playChunk = useCallback((chunk: Chunk, sid: string) => show(momentFromChunk(chunk, sid)), [show])
  const playVideo = useCallback(
    (c: Creator, v: Video) => show({ url: v.url, title: v.title, creatorName: c.name, startSec: 0 }),
    [show],
  )

  const newChat = () => {
    chat.reset()
    setMoment(null)
  }

  const library = (
    <Library creators={creators} error={libraryError} citedVideos={citedVideos} playingVideo={moment ? videoOf(moment) : null} onPlay={playVideo} />
  )
  const player = <Player moment={moment} moments={cited} onPlay={playChunk} />

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-3 lg:px-4">
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setLibraryOpen(true)} aria-label="Open library">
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
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setPlayerOpen(true)} aria-label="Open player">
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
                <Welcome creators={creators} onAsk={chat.send} />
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
            <Composer turns={chat.history.length} full={chat.full} pending={chat.pending} onSend={chat.send} onNewChat={newChat} />
          </div>
        </main>

        <aside className="hidden min-h-0 border-l lg:block" aria-label="Video player">
          {player}
        </aside>
      </div>

      <Sheet open={libraryOpen} onOpenChange={setLibraryOpen}>
        <SheetContent side="left" className="w-[85vw] max-w-sm gap-0 p-0">
          <SheetHeader className="sr-only">
            <SheetTitle>Library</SheetTitle>
            <SheetDescription>Channels and videos in PodVitals</SheetDescription>
          </SheetHeader>
          {library}
        </SheetContent>
      </Sheet>
      <Sheet open={playerOpen} onOpenChange={setPlayerOpen}>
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

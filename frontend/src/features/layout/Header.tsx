import { Library as LibraryIcon, SquarePen, TvMinimalPlay } from 'lucide-react'
import type { MouseEvent } from 'react'
import { Button } from '@/components/ui/button'
import { startNewChat, useChatStore } from '@/features/chat/chatStore'
import { useMobilePanelStore } from './mobilePanelStore'

/** The top bar: logo (starts a new chat), "New chat", and on small screens the library and player buttons. */
export function Header() {
  const chatStarted = useChatStore((state) => state.exchanges.length > 0)
  const openPanel = useMobilePanelStore((state) => state.open)

  function handleLogoClick(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault()
    startNewChat()
  }

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b px-3 lg:px-4">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => openPanel('library')} aria-label="Open library">
        <LibraryIcon />
      </Button>
      <a href="/" className="flex items-center gap-2 font-semibold tracking-tight" onClick={handleLogoClick}>
        <img src="/favicon.svg" alt="" className="size-6" />
        PodVitals
      </a>
      <div className="ml-auto flex items-center gap-1">
        {chatStarted && (
          <Button variant="outline" size="sm" onClick={startNewChat}>
            <SquarePen /> New chat
          </Button>
        )}
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => openPanel('player')} aria-label="Open player">
          <TvMinimalPlay />
        </Button>
      </div>
    </header>
  )
}

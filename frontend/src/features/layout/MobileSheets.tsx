import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { LibraryPanel } from '@/features/library/LibraryPanel'
import { PlayerPanel } from '@/features/player/PlayerPanel'
import { useMobilePanelStore, type MobilePanel } from './mobilePanelStore'

/** On small screens, the library slides in from the left and the player from the right. */
export function MobileSheets() {
  const openPanel = useMobilePanelStore((state) => state.openPanel)
  const open = useMobilePanelStore((state) => state.open)
  const close = useMobilePanelStore((state) => state.close)

  function openOrClose(panel: MobilePanel, isOpen: boolean) {
    if (isOpen) {
      open(panel)
    } else {
      close()
    }
  }

  return (
    <>
      <Sheet open={openPanel === 'library'} onOpenChange={(isOpen) => openOrClose('library', isOpen)}>
        <SheetContent side="left" className="w-[85vw] max-w-sm gap-0 p-0">
          <SheetHeader className="sr-only">
            <SheetTitle>Library</SheetTitle>
            <SheetDescription>Channels and videos in PodVitals</SheetDescription>
          </SheetHeader>
          <LibraryPanel />
        </SheetContent>
      </Sheet>
      <Sheet open={openPanel === 'player'} onOpenChange={(isOpen) => openOrClose('player', isOpen)}>
        <SheetContent side="right" className="w-full gap-0 p-0 pt-10 sm:max-w-md">
          <SheetHeader className="sr-only">
            <SheetTitle>Player</SheetTitle>
            <SheetDescription>The cited moment in the video</SheetDescription>
          </SheetHeader>
          <PlayerPanel />
        </SheetContent>
      </Sheet>
    </>
  )
}

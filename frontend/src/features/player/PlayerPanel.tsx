import { useCitedSources } from '@/features/chat/chatStore'
import { Player } from './Player'
import { usePlayerStore } from './playerStore'

/** Container: the player, with the list of everything cited in this chat. */
export function PlayerPanel() {
  const moment = usePlayerStore((state) => state.moment)
  const playSource = usePlayerStore((state) => state.playSource)
  const citedSources = useCitedSources()

  return <Player moment={moment} citedSources={citedSources} onPlay={playSource} />
}

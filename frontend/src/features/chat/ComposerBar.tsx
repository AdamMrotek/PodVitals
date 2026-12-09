import { isChatFull, startNewChat, useChatStore } from './chatStore'
import { Composer } from './Composer'

/** Container: the question box, wired to the chat. */
export function ComposerBar() {
  const questionsCounted = useChatStore((state) => state.history.length)
  const chatFull = useChatStore((state) => isChatFull(state.history))
  const waiting = useChatStore((state) => state.waiting)
  const send = useChatStore((state) => state.send)

  return (
    <Composer
      questionsCounted={questionsCounted}
      chatFull={chatFull}
      waiting={waiting}
      onSend={(question) => void send(question)}
      onNewChat={startNewChat}
    />
  )
}

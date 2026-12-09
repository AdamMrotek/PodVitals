import { ArrowUp, SquarePen } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Textarea } from '@/components/ui/textarea'
import { MAX_FOLLOW_UPS, MAX_QUESTION } from '@/lib/api'
import { cn } from 'cn'

interface Props {
  questionsCounted: number
  chatFull: boolean
  waiting: boolean
  onSend: (q: string) => void
  onNewChat: () => void
}

export function Composer({ questionsCounted, chatFull, waiting, onSend, onNewChat }: Props) {
  const [text, setText] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  const over = text.length > MAX_QUESTION
  const canSend = text.trim().length > 0 && !over && !waiting

  useEffect(() => {
    if (!waiting) ref.current?.focus()
  }, [waiting])

  if (chatFull) {
    return (
      <div className="bg-muted/60 flex flex-col items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm sm:flex-row">
        <p>That’s the end of this chat. Start a new chat to ask about something else.</p>
        <Button onClick={onNewChat}>
          <SquarePen /> New chat
        </Button>
      </div>
    )
  }

  const submit = () => {
    if (!canSend) return
    onSend(text)
    setText('')
  }

  const left = MAX_FOLLOW_UPS + 1 - questionsCounted
  const placeholder =
    questionsCounted === 0 ? 'Ask what the doctors said about a health topic…' : `Ask a follow-up (${left} left in this chat)…`

  return (
    <form
      className="bg-background focus-within:ring-ring/50 focus-within:border-ring rounded-xl border shadow-sm transition-shadow focus-within:ring-3"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <label htmlFor="question" className="sr-only">
        Your question
      </label>
      <Textarea
        id="question"
        ref={ref}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            submit()
          }
        }}
        placeholder={placeholder}
        rows={1}
        aria-invalid={over || undefined}
        className="max-h-48 min-h-12 resize-none border-0 bg-transparent px-4 pt-3 text-[15px] shadow-none focus-visible:ring-0 dark:bg-transparent"
      />
      <div className="flex items-center justify-between gap-2 px-3 pb-2.5">
        <p className="text-muted-foreground hidden items-center gap-1 text-xs sm:flex">
          <Kbd>Enter</Kbd> to ask · <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd> for a new line
        </p>
        <div className="ml-auto flex items-center gap-3">
          {text.length > MAX_QUESTION * 0.8 && (
            <span className={cn('text-xs tabular-nums', over ? 'text-destructive' : 'text-muted-foreground')}>
              {text.length.toLocaleString()} / {MAX_QUESTION.toLocaleString()}
            </span>
          )}
          <Button type="submit" size="icon" disabled={!canSend} aria-label="Ask">
            <ArrowUp />
          </Button>
        </div>
      </div>
    </form>
  )
}

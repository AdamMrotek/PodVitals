import { ArrowUp, SquarePen } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupText, InputGroupTextarea } from '@/components/ui/input-group'
import { Kbd } from '@/components/ui/kbd'
import { MAX_FOLLOW_UPS, MAX_QUESTION } from '@/lib/api'
import { cn } from 'cn'

export interface ComposerProps {
  /** Questions that counted so far in this chat. */
  questionsCounted: number
  /** No more follow-ups allowed: show "Start a new chat" instead of the box. */
  chatFull: boolean
  /** An answer is on its way: sending is off until it lands. */
  waiting: boolean
  onSend: (question: string) => void
  onNewChat: () => void
}

/** The question box. Holds only the text being typed; everything else comes in as props. */
export function Composer({ questionsCounted, chatFull, waiting, onSend, onNewChat }: ComposerProps) {
  const [text, setText] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const tooLong = text.length > MAX_QUESTION
  const canSend = text.trim().length > 0 && !tooLong && !waiting

  // Put the cursor back in the box once the answer lands.
  useEffect(() => {
    if (!waiting) textareaRef.current?.focus()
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

  function submit() {
    if (!canSend) return
    onSend(text)
    setText('')
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submit()
  }

  // Enter asks; Shift+Enter makes a new line; Enter while an input method is composing (e.g. Japanese) is left alone.
  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      submit()
    }
  }

  const followUpsLeft = MAX_FOLLOW_UPS + 1 - questionsCounted
  const placeholder =
    questionsCounted === 0 ? 'Ask what the doctors said about a health topic…' : `Ask a follow-up (${followUpsLeft} left in this chat)…`
  const showCharacterCount = text.length > MAX_QUESTION * 0.8

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="question" className="sr-only">
        Your question
      </label>
      <InputGroup className="bg-background rounded-xl shadow-sm dark:bg-background">
        <InputGroupTextarea
          id="question"
          ref={textareaRef}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={1}
          aria-invalid={tooLong || undefined}
          className="max-h-48 min-h-12 px-4 pt-3 text-[15px] md:text-[15px]"
        />
        <InputGroupAddon align="block-end" className="px-3 pb-2.5">
          <InputGroupText className="hidden gap-1 text-xs font-normal sm:flex">
            <Kbd>Enter</Kbd> to ask · <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd> for a new line
          </InputGroupText>
          <div className="ml-auto flex items-center gap-3">
            {showCharacterCount && (
              <span className={cn('text-xs font-normal tabular-nums', tooLong ? 'text-destructive' : 'text-muted-foreground')}>
                {text.length.toLocaleString()} / {MAX_QUESTION.toLocaleString()}
              </span>
            )}
            {/* aria-disabled, not disabled: InputGroup fades the whole box when any control in it is disabled.
                submit() already refuses when there's nothing to send. */}
            <InputGroupButton
              type="submit"
              variant="default"
              size="icon-sm"
              aria-disabled={!canSend}
              className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              aria-label="Ask"
            >
              <ArrowUp />
            </InputGroupButton>
          </div>
        </InputGroupAddon>
      </InputGroup>
    </form>
  )
}

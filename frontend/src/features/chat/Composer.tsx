import { useState, type FormEvent, type KeyboardEvent } from 'react'

import { Icon } from '@/components/icons/Icon'

export interface ComposerText {
  label: string
  placeholder: string
  answering: string
  send: string
  stop: string
  note: string
}

const ENGLISH: ComposerText = {
  label: 'Message BYTAN',
  placeholder: 'Ask about your courses',
  answering: 'BYTAN is answering…',
  send: 'Send message',
  stop: 'Stop answer',
  note: 'BYTAN never registers for you. Rules decide eligibility, the assistant explains',
}

interface ComposerProps {
  streaming: boolean
  onSend: (text: string) => void
  onStop: () => void
  text?: ComposerText
  /** Nothing can be sent yet; the text says why, next to the box. */
  disabled?: string
}

export function Composer({
  streaming,
  onSend,
  onStop,
  text: words = ENGLISH,
  disabled,
}: ComposerProps) {
  const [text, setText] = useState('')

  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    const value = text.trim()
    if (!value || streaming || disabled) return
    onSend(value)
    setText('')
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends; Shift+Enter is a newline; Enter that confirms an IME composition is not a send.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  return (
    <div className="mx-auto w-full max-w-[800px] px-4 pb-5 sm:px-8">
      <form
        data-tour="composer"
        onSubmit={submit}
        className="flex items-end gap-2 rounded-2xl border border-line-strong bg-surface p-1.5 pl-4 shadow-sm"
      >
        <label htmlFor="ask" className="sr-only">
          {words.label}
        </label>
        <textarea
          id="ask"
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={streaming ? words.answering : (disabled ?? words.placeholder)}
          className="max-h-40 min-h-10 flex-1 resize-none bg-transparent py-2.5 text-[16px] outline-none placeholder:text-fg-faint"
        />
        {streaming ? (
          <button
            key="stop"
            type="button"
            aria-label={words.stop}
            onClick={onStop}
            className="anim-swap press flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-line-strong bg-surface"
          >
            <span aria-hidden="true" className="h-3 w-3 rounded-[3px] bg-ink" />
          </button>
        ) : (
          <button
            key="send"
            type="submit"
            aria-label={words.send}
            disabled={!text.trim() || !!disabled}
            className="anim-swap press flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] bg-ink text-ink-fg disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon name="send" size={18} />
          </button>
        )}
      </form>
      <p className="mt-2 text-center text-xs text-fg-subtle">{words.note}</p>
    </div>
  )
}

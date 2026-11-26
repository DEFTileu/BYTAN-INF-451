import { useEffect, useRef } from 'react'

import type { Message, SendMessage } from '@/api/types'
import { AssistantTurn } from './AssistantTurn'
import { Composer } from './Composer'
import { EmptyState } from './EmptyState'
import type { LiveTurn } from './useChatStream'

export interface ChatViewProps {
  messages: Message[]
  live: LiveTurn | null
  streaming: boolean
  plan: string[]
  limit: number
  courses: number
  credits: number
  disabled?: string
  onSuggest: (text: string) => void
  onSend: (payload: SendMessage) => void
  onStop: () => void
  onRetry: () => void
}

/** The conversation and its composer. The parent owns the stream; this only shows it. */
export function ChatView({
  messages,
  live,
  streaming,
  plan,
  limit,
  courses,
  credits,
  disabled,
  onSuggest,
  onSend,
  onStop,
  onRetry,
}: ChatViewProps) {
  const bottom = useRef<HTMLDivElement>(null)
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant')?.id
  const actions = { plan, limit, onSend: (text: string) => onSend({ text }) }
  // After a failed stream the chat is refetched, so the persisted user message is already shown.
  const last = messages[messages.length - 1]
  const echoed = last?.role === 'user' && last.text === live?.payload.text

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [messages.length, live?.text.length, live?.tools.length, live?.cards.length])

  const empty = messages.length === 0 && !live
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-[800px] flex-col gap-7 px-4 py-8 sm:px-8">
          {empty && (
            <EmptyState
              courses={courses}
              credits={credits}
              onSuggest={onSuggest}
              disabled={streaming || !!disabled}
            />
          )}
          {messages.map((m) =>
            m.role === 'user' ? (
              <div
                key={m.id}
                className="ml-auto max-w-[80%] rounded-2xl rounded-br-sm bg-muted px-4 py-3 whitespace-pre-wrap md:max-w-[72%]"
              >
                {m.text}
              </div>
            ) : (
              <AssistantTurn
                key={m.id}
                text={m.text}
                tools={m.tools}
                cards={m.cards}
                question={m.id === lastAssistant ? m.question : null}
                onAnswer={onSend}
                {...actions}
              />
            ),
          )}
          {live && (
            <>
              {!echoed && (
                <div className="ml-auto max-w-[80%] rounded-2xl rounded-br-sm bg-muted px-4 py-3 whitespace-pre-wrap md:max-w-[72%]">
                  {live.payload.text}
                </div>
              )}
              <AssistantTurn
                text={live.text}
                tools={live.tools}
                cards={live.cards}
                question={live.question}
                streaming={streaming}
                failed={live.status === 'error'}
                onRetry={onRetry}
                onAnswer={onSend}
                {...actions}
              />
            </>
          )}
          <div ref={bottom} />
        </div>
      </div>
      <Composer
        streaming={streaming}
        disabled={disabled}
        onSend={(text) => onSend({ text })}
        onStop={onStop}
      />
    </div>
  )
}
